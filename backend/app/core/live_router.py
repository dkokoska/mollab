import asyncio
from datetime import datetime, timezone
import hmac
import ipaddress
import json
import logging
import os
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
import websockets

from ..apps.mollab.agent import (
    AGENT_TOOL_DECLARATIONS,
    MAX_MOLECULE_CARDS,
    _execute_agent_tool,
)
from ..apps.mollab.db import get_mollab_connection
from .database import get_connection
from .llm import get_active_gemini_live_model, require_gemini_key

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/live", tags=["live"])

LIVE_WS_URL = (
    "wss://generativelanguage.googleapis.com/ws/"
    "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
)
LIVE_VOICES = ("Aoede", "Puck", "Charon", "Kore", "Fenrir")

_MOLLAB_MUTATING_TOOLS = {"save_to_library"}


def _open_upstream_live_ws(api_key: str):
    return websockets.connect(
        LIVE_WS_URL,
        additional_headers={"x-goog-api-key": api_key},
        open_timeout=15,
        max_size=16 * 1024 * 1024,
    )


def _as_non_blocking_declarations(decls: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [{**d, "behavior": "NON_BLOCKING"} for d in decls]


def _build_live_session_spec(
    app_id: str,
    smiles: str,
    compound_name: str,
) -> Tuple[str, List[Dict[str, Any]], Callable[[str, Dict[str, Any]], Tuple[Dict[str, Any], str, bool, Dict[str, Any]]]]:
    clean_app = (app_id or "mollab").strip().lower()
    mol_ctx = ""
    if smiles:
        mol_ctx = f"\nActive Lab Compound: {compound_name or 'Active Compound'} (SMILES: {smiles})."

    sys_inst = (
        "You are MolLab Live Voice Copilot, an expert computational medicinal chemist and DMPK scientist.\n"
        "Speak clearly and concisely for voice conversation—summarize numbers, ADMET liabilities (hERG, DILI, CYP3A4), "
        "PBPK exposure, docking affinity, and synthetic feasibility without reading raw SMILES character-by-character unless asked.\n"
        "Use your tools to compute real RDKit/ADMET-AI profiles, atom attribution, CYP metabolites, PBPK curves, 3D docking, retrosynthesis, and PubMed literature."
        + mol_ctx
    )
    if clean_app != "mollab":
        return sys_inst, [], lambda fn, args: ({"error": f"No tools for app '{clean_app}'"}, "No tools", False, {})

    decls = _as_non_blocking_declarations(AGENT_TOOL_DECLARATIONS)

    def run_mollab_tool(fn: str, args: Dict[str, Any]) -> Tuple[Dict[str, Any], str, bool, Dict[str, Any]]:
        cards: Dict[str, Dict[str, Any]] = {}
        mconn = get_mollab_connection()
        try:
            out_obj, sum_txt = _execute_agent_tool(mconn, fn, dict(args or {}), cards)
            mutated = fn in _MOLLAB_MUTATING_TOOLS
            extras = {"molecule_cards": list(cards.values())[:MAX_MOLECULE_CARDS]}
            return out_obj, sum_txt, mutated, extras
        finally:
            mconn.close()

    return sys_inst, decls, run_mollab_tool


_TAILSCALE_CGNAT = ipaddress.ip_network("100.64.0.0/10")
_LOOPBACK_PEERS = {"127.0.0.1", "::1"}


def _is_ws_origin_allowed(websocket: WebSocket) -> bool:
    origin = (websocket.headers.get("origin") or "").strip()
    if not origin:
        return True
    parsed = urlparse(origin)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.strip().lower().rstrip(".")
    if host in ("localhost", "127.0.0.1", "::1"):
        return True
    try:
        ip = ipaddress.ip_address(host)
        if ip.version == 6 and ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        if ip.is_loopback or ip.is_private:
            return True
        if ip.version == 4 and ip in _TAILSCALE_CGNAT:
            return True
    except ValueError:
        pass
    req_host_hdr = (websocket.headers.get("host") or "").strip()
    if req_host_hdr:
        req_host = (urlparse(f"http://{req_host_hdr}").hostname or "").lower().rstrip(".")
        if req_host and host == req_host:
            return True
    peer = websocket.client.host if websocket.client else ""
    if peer in _LOOPBACK_PEERS:
        fwd_host_hdr = (websocket.headers.get("x-forwarded-host") or "").split(",")[0].strip()
        if fwd_host_hdr:
            fwd_host = (urlparse(f"http://{fwd_host_hdr}").hostname or "").lower().rstrip(".")
            if fwd_host and host == fwd_host:
                return True
    return False


def _is_ws_authorized(websocket: WebSocket) -> bool:
    expected = os.environ.get("MOLLAB_ACCESS_TOKEN", "").strip()
    if not expected:
        return True
    auth = (websocket.headers.get("authorization") or "").strip()
    provided = ""
    if auth.lower().startswith("bearer "):
        provided = auth[7:].strip()
    if not provided:
        provided = (websocket.headers.get("x-mollab-token") or "").strip()
    if not provided:
        provided = (websocket.cookies.get("mollab_access") or "").strip()
    if not provided:
        provided = (websocket.query_params.get("token") or "").strip()
    if not provided:
        return False
    return hmac.compare_digest(provided, expected)


@router.websocket("/ws")
async def gemini_live_websocket(
    websocket: WebSocket,
    app: str = Query("mollab"),
    smiles: str = Query(""),
    name: str = Query(""),
    voice: str = Query("Aoede"),
):
    if not _is_ws_origin_allowed(websocket):
        await websocket.close(code=4403, reason="Invalid origin")
        return
    if not _is_ws_authorized(websocket):
        await websocket.close(code=4401, reason="MolLab access token required")
        return
    await websocket.accept()

    core_conn = get_connection()
    try:
        try:
            api_key = require_gemini_key(core_conn)
        except ValueError as exc:
            await websocket.send_json({"type": "error", "message": str(exc)})
            await websocket.close(code=1008)
            return
    finally:
        core_conn.close()

    live_model = get_active_gemini_live_model()
    clean_voice = voice if voice in LIVE_VOICES else "Aoede"
    sys_inst, decls, tool_runner = _build_live_session_spec(app, smiles.strip(), name.strip())

    gen_cfg: Dict[str, Any] = {
        "responseModalities": ["AUDIO"],
        "speechConfig": {
            "voiceConfig": {
                "prebuiltVoiceConfig": {"voiceName": clean_voice},
            }
        },
    }
    if live_model == "gemini-3.8-live-extended-thinking":
        gen_cfg["thinkingConfig"] = {"thinkingLevel": "low"}

    setup_block: Dict[str, Any] = {
        "model": f"models/{live_model}",
        "generationConfig": gen_cfg,
        "systemInstruction": {"parts": [{"text": sys_inst}]},
        "inputAudioTranscription": {},
        "outputAudioTranscription": {},
        "contextWindowCompression": {"slidingWindow": {}},
    }
    if decls:
        setup_block["tools"] = [{"functionDeclarations": decls}]

    browser_lock = asyncio.Lock()
    upstream_lock = asyncio.Lock()
    bg_tasks: set[asyncio.Task[Any]] = set()

    async def send_browser(payload: Dict[str, Any]) -> None:
        async with browser_lock:
            await websocket.send_json(payload)

    try:
        async with _open_upstream_live_ws(api_key) as upstream:
            async with upstream_lock:
                await upstream.send(json.dumps({"setup": setup_block}))

            raw_first = await asyncio.wait_for(upstream.recv(), timeout=15)
            first_obj = json.loads(raw_first.decode("utf-8") if isinstance(raw_first, bytes) else raw_first)
            if "error" in first_obj:
                await send_browser({"type": "error", "message": str(first_obj["error"])})
                await websocket.close(code=1011)
                return

            await send_browser(
                {
                    "type": "ready",
                    "model": live_model,
                    "voice": clean_voice,
                    "app": app,
                }
            )

            async def _run_and_reply_tool(call_id: str, fn: str, fargs: Dict[str, Any]) -> None:
                try:
                    await send_browser({"type": "tool_start", "call_id": call_id, "tool": fn})
                except Exception:
                    return
                t0 = time.perf_counter()
                try:
                    out_obj, sum_txt, mutated, extras = await asyncio.to_thread(tool_runner, fn, fargs)
                    elapsed = round((time.perf_counter() - t0) * 1000.0, 1)
                    resp_payload = {
                        "toolResponse": {
                            "functionResponses": [
                                {"id": call_id, "name": fn, "response": out_obj}
                            ]
                        }
                    }
                    async with upstream_lock:
                        await upstream.send(json.dumps(resp_payload))
                    await send_browser(
                        {
                            "type": "tool_done",
                            "call_id": call_id,
                            "tool": fn,
                            "status": "ok",
                            "summary": sum_txt,
                            "duration_ms": elapsed,
                            "mutated": mutated,
                            **extras,
                        }
                    )
                except Exception as exc:
                    elapsed = round((time.perf_counter() - t0) * 1000.0, 1)
                    err_resp = {
                        "toolResponse": {
                            "functionResponses": [
                                {"id": call_id, "name": fn, "response": {"error": str(exc)}}
                            ]
                        }
                    }
                    try:
                        async with upstream_lock:
                            await upstream.send(json.dumps(err_resp))
                        await send_browser(
                            {
                                "type": "tool_done",
                                "call_id": call_id,
                                "tool": fn,
                                "status": "error",
                                "summary": f"Error: {exc}",
                                "duration_ms": elapsed,
                                "mutated": False,
                            }
                        )
                    except Exception:
                        pass

            async def browser_to_upstream() -> None:
                try:
                    while True:
                        msg_text = await websocket.receive_text()
                        msg = json.loads(msg_text)
                        mtype = str(msg.get("type") or "")
                        if mtype == "audio" and msg.get("data"):
                            frame = {
                                "realtimeInput": {
                                    "audio": {
                                        "data": str(msg["data"]),
                                        "mimeType": "audio/pcm;rate=16000",
                                    }
                                }
                            }
                            async with upstream_lock:
                                await upstream.send(json.dumps(frame))
                        elif mtype == "audio_end":
                            async with upstream_lock:
                                await upstream.send(json.dumps({"realtimeInput": {"audioStreamEnd": True}}))
                        elif mtype == "text" and str(msg.get("text") or "").strip():
                            frame = {"realtimeInput": {"text": str(msg["text"]).strip()}}
                            async with upstream_lock:
                                await upstream.send(json.dumps(frame))
                        elif mtype == "ping":
                            await send_browser({"type": "pong"})
                except WebSocketDisconnect:
                    return
                except Exception:
                    return

            async def upstream_to_browser() -> None:
                try:
                    async for raw in upstream:
                        text_frame = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
                        data = json.loads(text_frame)

                        if data.get("interactionStatus"):
                            await send_browser({"type": "interaction_status", "status": str(data["interactionStatus"])})

                        sc = data.get("serverContent")
                        if isinstance(sc, dict):
                            mt = sc.get("modelTurn") or {}
                            for part in mt.get("parts") or []:
                                if not isinstance(part, dict):
                                    continue
                                inline = part.get("inlineData")
                                if isinstance(inline, dict) and inline.get("data"):
                                    await send_browser(
                                        {
                                            "type": "audio",
                                            "data": inline["data"],
                                            "mimeType": str(inline.get("mimeType") or "audio/pcm;rate=24000"),
                                        }
                                    )
                                elif part.get("text") and not part.get("thought"):
                                    await send_browser({"type": "output_transcript", "text": str(part["text"])})

                            in_tr = sc.get("inputTranscription")
                            if isinstance(in_tr, dict) and in_tr.get("text"):
                                await send_browser({"type": "input_transcript", "text": str(in_tr["text"])})

                            out_tr = sc.get("outputTranscription")
                            if isinstance(out_tr, dict) and out_tr.get("text"):
                                await send_browser({"type": "output_transcript", "text": str(out_tr["text"])})

                            if sc.get("interrupted") is True:
                                await send_browser({"type": "interrupted"})
                            if sc.get("turnComplete") is True:
                                await send_browser({"type": "turn_complete"})

                        tc = data.get("toolCall")
                        if isinstance(tc, dict):
                            for fc in tc.get("functionCalls") or []:
                                if not isinstance(fc, dict):
                                    continue
                                call_id = str(fc.get("id") or f"call-{int(time.time() * 1000)}")
                                fn = str(fc.get("name") or "")
                                fargs = fc.get("args") if isinstance(fc.get("args"), dict) else {}
                                task = asyncio.create_task(_run_and_reply_tool(call_id, fn, fargs))
                                bg_tasks.add(task)
                                task.add_done_callback(bg_tasks.discard)
                except WebSocketDisconnect:
                    return
                except Exception as exc:
                    try:
                        await send_browser({"type": "error", "message": f"Live stream ended: {exc}"})
                    except Exception:
                        pass

            t_in = asyncio.create_task(browser_to_upstream())
            t_out = asyncio.create_task(upstream_to_browser())
            try:
                done, _ = await asyncio.wait({t_in, t_out}, return_when=asyncio.FIRST_COMPLETED)
                for d in done:
                    if not d.cancelled():
                        d.exception()
            finally:
                for task_item in (t_in, t_out):
                    if not task_item.done():
                        task_item.cancel()
                try:
                    await asyncio.gather(t_in, t_out, return_exceptions=True)
                except asyncio.CancelledError:
                    pass
    except (WebSocketDisconnect, asyncio.CancelledError):
        pass
    except Exception as exc:
        logger.warning("Gemini Live WS session error: %s", exc)
        try:
            await send_browser({"type": "error", "message": f"Could not connect to Gemini Live: {exc}"})
            await websocket.close(code=1011)
        except Exception:
            pass
    finally:
        for t in list(bg_tasks):
            t.cancel()


class LiveTranscriptTurn(BaseModel):
    role: str
    text: str


class SaveLiveTranscriptRequest(BaseModel):
    app: str = "mollab"
    thread_id: Optional[int] = None
    title: str = ""
    model: str = ""
    smiles: str = ""
    compound_name: str = ""
    turns: List[LiveTranscriptTurn] = Field(default_factory=list)
    tool_steps: List[Dict[str, Any]] = Field(default_factory=list)
    molecule_cards: List[Dict[str, Any]] = Field(default_factory=list)
    cards: List[Dict[str, Any]] = Field(default_factory=list)


@router.post("/save-transcript", response_model=Dict[str, Any])
def save_live_transcript(payload: SaveLiveTranscriptRequest):
    clean_app = (payload.app or "mollab").strip().lower()
    if clean_app != "mollab":
        raise HTTPException(status_code=400, detail=f"Transcript saving is not supported for app '{clean_app}'.")

    merged: List[Dict[str, str]] = []
    for t in payload.turns:
        txt = (t.text or "").strip()
        if not txt:
            continue
        role = "assistant" if t.role == "assistant" else "user"
        if merged and merged[-1]["role"] == role:
            merged[-1]["text"] = f"{merged[-1]['text']} {txt}".strip()
        else:
            merged.append({"role": role, "text": txt})

    if not merged:
        raise HTTPException(status_code=400, detail="No transcript content to save.")

    used_model = (payload.model or "").strip() or get_active_gemini_live_model()
    now = datetime.now(timezone.utc).isoformat()
    first_user = next((m["text"] for m in merged if m["role"] == "user"), "Voice session")
    thread_title = (payload.title or "").strip() or f"Voice: {first_user[:52]}"

    asst_indices = [i for i, m in enumerate(merged) if m["role"] == "assistant"]
    if not asst_indices:
        merged.append({"role": "assistant", "text": "(Live voice session completed.)"})
        last_asst_idx = len(merged) - 1
    else:
        last_asst_idx = asst_indices[-1]

    conn = get_mollab_connection()
    try:
        if payload.thread_id is not None:
            row = conn.execute("SELECT id FROM mollab_agent_threads WHERE id = ?", (payload.thread_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="MolLab agent thread not found.")
            tid = int(payload.thread_id)
        else:
            cur = conn.execute(
                "INSERT INTO mollab_agent_threads (title, active_smiles, active_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                (thread_title[:72], payload.smiles.strip(), payload.compound_name.strip(), now, now),
            )
            tid = int(cur.lastrowid)

        last_asst_id = 0
        for idx, m in enumerate(merged):
            is_last_asst = idx == last_asst_idx
            steps_json = json.dumps(payload.tool_steps if is_last_asst else [])
            mols_json = json.dumps(payload.molecule_cards[:MAX_MOLECULE_CARDS] if is_last_asst else [])
            cur_m = conn.execute(
                "INSERT INTO mollab_agent_messages (thread_id, role, content, tool_steps_json, molecules_json, model, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (tid, m["role"], m["text"], steps_json, mols_json, used_model if m["role"] == "assistant" else "", now),
            )
            if is_last_asst:
                last_asst_id = int(cur_m.lastrowid)

        conn.execute("UPDATE mollab_agent_threads SET updated_at = ? WHERE id = ?", (now, tid))
        conn.commit()
        return {"thread_id": tid, "message_id": last_asst_id}
    finally:
        conn.close()
