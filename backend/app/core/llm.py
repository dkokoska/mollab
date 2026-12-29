import base64
import io
import ipaddress
import json
import math
import os
import re
import sqlite3
import time
import wave
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import requests

from .database import get_connection, get_core_settings

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GEMINI_LIVE_MODEL = "gemini-4-live"
CARBON_GEMINI_MODEL = "gemini-4-carbon"
DECISION_GEMINI_MODEL = "gemini-decision-1"
EMBEDDING_GEMINI_MODEL = "gemini-embedding-2"
DEEP_RESEARCH_AGENT = "deep-research-preview-04-2026"
DEEP_RESEARCH_MAX_AGENT = "deep-research-max-preview-04-2026"
INTERACTIONS_API_REVISION = "2026-05-20"
DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts"
FAST_GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts"
VALID_GEMINI_TTS_MODELS = {DEFAULT_GEMINI_TTS_MODEL, FAST_GEMINI_TTS_MODEL}
GEMINI_TTS_VOICES: List[str] = [
    "Sadaltager",
    "Sulafat",
    "Charon",
    "Kore",
    "Zephyr",
    "Aoede",
    "Puck",
    "Erinome",
]

AVAILABLE_GEMINI_MODELS: List[Dict[str, str]] = [
    {
        "id": "gemini-3.5-flash-lite",
        "label": "Gemini 3.5 Flash-Lite",
        "tier": "Free / Budget",
        "description": "Fastest & cheapest ($0.30/$2.50 per 1M tokens) — great default for batch jobs & quick chats",
    },
    {
        "id": "gemini-3.8-flash",
        "label": "Gemini 3.8 Flash",
        "tier": "Balanced",
        "description": "Fast general-purpose Flash with strong tool calling",
    },
    {
        "id": "gemini-4-hydrogen",
        "label": "Gemini 4 Hydrogen",
        "tier": "Free / Fast G4",
        "description": "Fast everyday Gemini 4 upgrade ($1.50/$7.50 per 1M tokens)",
    },
    {
        "id": "gemini-helium",
        "label": "Gemini Helium",
        "tier": "Free / High-Efficiency",
        "description": "High-efficiency multimodal & agentic Gemini model with 1M context ($1.50/$7.50 per 1M tokens)",
    },
    {
        "id": "gemini-4-neon",
        "label": "Gemini 4 Neon",
        "tier": "Paid / Frontier",
        "description": "Frontier-level Gemini 4 intelligence ($3.00/$15.00 per 1M tokens)",
    },
    {
        "id": "gemini-4-argon",
        "label": "Gemini 4 Argon",
        "tier": "Paid / Fast Pro",
        "description": "Fast sibling to flagship reasoning ($4.00/$20.00 per 1M tokens)",
    },
    {
        "id": "gemini-4-carbon",
        "label": "Gemini 4 Carbon",
        "tier": "Paid / Deep Science",
        "description": "Deep reasoning for agentic science, chemistry & complex analysis ($4.00/$20.00 per 1M tokens)",
    },
]

AVAILABLE_GEMINI_LIVE_MODELS: List[Dict[str, str]] = [
    {
        "id": "gemini-4-live",
        "label": "Gemini 4 Live",
        "tier": "Default Voice",
        "description": "Latest real-time voice + async non-blocking tools (~0.3s TTFA)",
    },
    {
        "id": "gemini-3.8-live",
        "label": "Gemini 3.8 Live",
        "tier": "Low-Latency Voice",
        "description": "Fast bidirectional voice dialogue with async tools",
    },
    {
        "id": "gemini-3.8-live-extended-thinking",
        "label": "Gemini 3.8 Live Extended Thinking",
        "tier": "Deep Reasoning Voice",
        "description": "Background extended thinking with spoken fillers while running tools",
    },
]

VALID_GEMINI_MODEL_IDS = {m["id"] for m in AVAILABLE_GEMINI_MODELS}
VALID_GEMINI_LIVE_MODEL_IDS = {m["id"] for m in AVAILABLE_GEMINI_LIVE_MODELS}
VALID_LLM_PROVIDERS = {"gemini", "local_openai"}
LOCAL_LLM_SENTINEL = "__LOCAL_LLM__"
DEFAULT_LOCAL_LLM_BASE_URL = "http://127.0.0.1:11434/v1"
DEFAULT_LOCAL_LLM_MODEL = "gemma4:latest"
DEFAULT_LOCAL_EMBEDDING_BASE_URL = "http://127.0.0.1:11434"
DEFAULT_LOCAL_EMBEDDING_MODEL = "embeddinggemma-biomed"
VALID_EMBEDDING_PROVIDERS = {"gemini", "ollama"}


def get_active_gemini_model() -> str:
    try:
        conn = get_connection()
        try:
            cfg = get_core_settings(conn)
            val = str(cfg.get("gemini_model") or "").strip()
            if val in VALID_GEMINI_MODEL_IDS:
                return val
        finally:
            conn.close()
    except Exception:
        pass
    return DEFAULT_GEMINI_MODEL


def get_active_gemini_live_model() -> str:
    try:
        conn = get_connection()
        try:
            cfg = get_core_settings(conn)
            val = str(cfg.get("gemini_live_model") or "").strip()
            if val in VALID_GEMINI_LIVE_MODEL_IDS:
                return val
        finally:
            conn.close()
    except Exception:
        pass
    return DEFAULT_GEMINI_LIVE_MODEL


def require_gemini_key(conn: sqlite3.Connection) -> str:
    core_cfg = get_core_settings(conn)
    key = str(core_cfg.get("gemini_api_key") or "").strip()
    if key:
        return key

    # Backward compatibility check for legacy settings table
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = 'gemini_api_key'").fetchone()
        if row is not None:
            legacy_val = str(json.loads(row["value"]) or "").strip()
            if legacy_val:
                return legacy_val
    except Exception:
        pass

    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    raise ValueError("Gemini API key not configured. Add it in System Settings -> AI Credentials (Gemini API).")


_require_gemini_key = require_gemini_key


def get_active_llm_config(conn: Optional[sqlite3.Connection] = None) -> Dict[str, str]:
    close_after = conn is None
    if conn is None:
        conn = get_connection()
    try:
        cfg = get_core_settings(conn)
    except Exception:
        cfg = {}
    finally:
        if close_after:
            try:
                conn.close()
            except Exception:
                pass
    prov = str(cfg.get("llm_provider") or "gemini").strip().lower()
    if prov not in VALID_LLM_PROVIDERS:
        prov = "gemini"
    gem_model = str(cfg.get("gemini_model") or "").strip()
    if gem_model not in VALID_GEMINI_MODEL_IDS:
        gem_model = DEFAULT_GEMINI_MODEL
    base_url = str(cfg.get("local_llm_base_url") or DEFAULT_LOCAL_LLM_BASE_URL).strip() or DEFAULT_LOCAL_LLM_BASE_URL
    local_model = str(cfg.get("local_llm_model") or DEFAULT_LOCAL_LLM_MODEL).strip() or DEFAULT_LOCAL_LLM_MODEL
    local_api_key = str(cfg.get("local_llm_api_key") or "").strip()
    return {
        "provider": prov,
        "gemini_model": gem_model,
        "local_base_url": base_url.rstrip("/"),
        "local_model": local_model,
        "local_api_key": local_api_key,
    }


def require_llm_credentials(conn: sqlite3.Connection) -> tuple[str, str, str]:
    """Return (provider, credential_or_sentinel, model_label) supporting both Gemini Cloud and Local OpenAI-compatible servers."""
    cfg = get_active_llm_config(conn)
    if cfg["provider"] == "local_openai":
        return "local_openai", LOCAL_LLM_SENTINEL, f"local:{cfg['local_model']}"
    return "gemini", require_gemini_key(conn), cfg["gemini_model"]


_TAILSCALE_CGNAT = ipaddress.ip_network("100.64.0.0/10")


def validate_local_llm_base_url(url: str) -> str:
    """Validate an internal/loopback/LAN/Tailscale HTTP(S) URL for local LLM servers (rejects public/metadata hosts)."""
    cleaned = (url or "").strip().rstrip("/")
    if not cleaned:
        raise ValueError("Local LLM server URL cannot be empty.")

    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise ValueError("Only http:// and https:// URLs are allowed for local LLM servers.")
    if parsed.username or parsed.password:
        raise ValueError("Credentials in local LLM server URLs are not allowed.")

    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise ValueError("Local LLM server URL must include a valid hostname or IP.")

    if host in ("localhost", "localhost.localdomain") or host.endswith((".localhost", ".local")):
        return cleaned

    try:
        ip_obj = ipaddress.ip_address(host)
    except ValueError as exc:
        raise ValueError(
            "Local LLM server URL must use localhost, a private LAN IP (10.x / 172.16-31.x / 192.168.x), Tailscale (100.64.0.0/10), or a .local hostname."
        ) from exc

    if ip_obj.version == 6 and ip_obj.ipv4_mapped is not None:
        ip_obj = ip_obj.ipv4_mapped
    if ip_obj.is_link_local or ip_obj.is_multicast or ip_obj.is_unspecified:
        raise ValueError("Link-local, multicast, or unspecified IP addresses are not allowed.")
    if ip_obj.is_loopback or ip_obj.is_private:
        return cleaned
    if ip_obj.version == 4 and ip_obj in _TAILSCALE_CGNAT:
        return cleaned
    raise ValueError("Public IP addresses are not allowed for Local LLM servers.")


def _normalize_openai_base(base_url: str) -> str:
    """Normalize an OpenAI-compatible base URL so endpoints hit /v1/... without doubling /v1/v1."""
    cleaned = (base_url or "").strip().rstrip("/")
    if not cleaned:
        return DEFAULT_LOCAL_LLM_BASE_URL
    parsed = urlparse(cleaned)
    path = (parsed.path or "").rstrip("/")
    if not path:
        return f"{cleaned}/v1"
    return cleaned


def _strip_think_tags(raw_text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", raw_text or "", flags=re.DOTALL | re.IGNORECASE).strip()


def _parse_vram_gb(mem_val: Any) -> Optional[float]:
    if isinstance(mem_val, (int, float)) and mem_val > 0:
        return round(float(mem_val) / (1024 ** 3) if mem_val > 1e6 else float(mem_val), 2)
    if isinstance(mem_val, dict):
        for k in ("vram_gb", "gpu_gb"):
            if isinstance(mem_val.get(k), (int, float)):
                return round(float(mem_val[k]), 2)
        for k in ("vram_bytes", "bytes", "total_bytes", "size_bytes"):
            if isinstance(mem_val.get(k), (int, float)) and mem_val[k] > 0:
                return round(float(mem_val[k]) / (1024 ** 3), 2)
        for k in ("vram_mb", "mb"):
            if isinstance(mem_val.get(k), (int, float)) and mem_val[k] > 0:
                return round(float(mem_val[k]) / 1024.0, 2)
    return None


def _extract_model_meta_list(raw_list: Any) -> List[Dict[str, Any]]:
    models: List[Dict[str, Any]] = []
    seen: set[str] = set()
    if not isinstance(raw_list, list):
        return models
    for item in raw_list:
        if isinstance(item, dict):
            mid = str(item.get("id") or item.get("name") or item.get("model") or "").strip()
            if not mid or mid in seen:
                continue
            seen.add(mid)
            raw_status = item.get("status")
            if isinstance(raw_status, dict):
                status = str(raw_status.get("value") or "available").strip().lower()
            elif isinstance(raw_status, str) and raw_status.strip():
                status = raw_status.strip().lower()
            else:
                status = "available"
            arch = item.get("architecture") if isinstance(item.get("architecture"), dict) else {}
            mods_raw = arch.get("input_modalities") if isinstance(arch.get("input_modalities"), list) else ["text"]
            modalities = [str(m).strip().lower() for m in mods_raw if str(m).strip()] or ["text"]
            meta = item.get("meta") if isinstance(item.get("meta"), dict) else {}
            ctx_raw = meta.get("n_ctx") or item.get("context_length")
            try:
                context_length = int(ctx_raw) if ctx_raw is not None else None
            except (TypeError, ValueError):
                context_length = None
            models.append(
                {
                    "id": mid,
                    "status": status,
                    "modalities": modalities,
                    "context_length": context_length,
                    "vram_gb": _parse_vram_gb(item.get("memory")),
                }
            )
        elif isinstance(item, str) and item.strip():
            mid = item.strip()
            if mid not in seen:
                seen.add(mid)
                models.append(
                    {
                        "id": mid,
                        "status": "available",
                        "modalities": ["text"],
                        "context_length": None,
                        "vram_gb": None,
                    }
                )
    return models


def list_local_llm_models(base_url: Optional[str] = None, api_key: Optional[str] = None) -> Dict[str, Any]:
    cfg = get_active_llm_config()
    raw_base = (base_url or cfg["local_base_url"] or DEFAULT_LOCAL_LLM_BASE_URL).strip()
    target_base = validate_local_llm_base_url(raw_base)
    tok = api_key if api_key is not None else cfg["local_api_key"]
    headers = {"Content-Type": "application/json"}
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
    models_url = f"{_normalize_openai_base(target_base)}/models"
    try:
        resp = requests.get(models_url, headers=headers, timeout=4)
        if resp.status_code != 200:
            return {
                "reachable": False,
                "base_url": target_base,
                "models": [],
                "error": f"HTTP {resp.status_code} from {models_url}",
            }
        data = resp.json() if resp.content else {}
        raw_list = data.get("data") or data.get("models") or []
        names = [m["id"] for m in _extract_model_meta_list(raw_list)]
        return {
            "reachable": True,
            "base_url": target_base,
            "models": names,
            "error": None,
        }
    except requests.RequestException as exc:
        return {
            "reachable": False,
            "base_url": target_base,
            "models": [],
            "error": str(exc),
        }


def probe_local_llm(
    base_url: Optional[str] = None,
    model: Optional[str] = None,
    api_key: Optional[str] = None,
    run_test: bool = False,
) -> Dict[str, Any]:
    cfg = get_active_llm_config()
    raw_base = (base_url if base_url is not None else cfg["local_base_url"] or DEFAULT_LOCAL_LLM_BASE_URL).strip()
    target_base = validate_local_llm_base_url(raw_base)
    openai_base = _normalize_openai_base(target_base)
    tok = api_key if api_key is not None else cfg["local_api_key"]
    headers = {"Content-Type": "application/json"}
    if tok:
        headers["Authorization"] = f"Bearer {tok}"

    models_url = f"{openai_base}/models"
    try:
        resp = requests.get(models_url, headers=headers, timeout=5)
        if resp.status_code != 200:
            return {
                "reachable": False,
                "base_url": target_base,
                "models": [],
                "loaded_model": "",
                "selected_model": (model or "").strip(),
                "test_ok": False if run_test else None,
                "test_latency_ms": None,
                "tokens_per_sec": None,
                "test_reply": "",
                "error": f"HTTP {resp.status_code} from {models_url}: {resp.text[:200]}",
            }
        data = resp.json() if resp.content else {}
        raw_list = data.get("data") or data.get("models") or []
        models = _extract_model_meta_list(raw_list)
    except requests.RequestException as exc:
        return {
            "reachable": False,
            "base_url": target_base,
            "models": [],
            "loaded_model": "",
            "selected_model": (model or "").strip(),
            "test_ok": False if run_test else None,
            "test_latency_ms": None,
            "tokens_per_sec": None,
            "test_reply": "",
            "error": str(exc),
        }
    except (ValueError, json.JSONDecodeError) as exc:
        return {
            "reachable": False,
            "base_url": target_base,
            "models": [],
            "loaded_model": "",
            "selected_model": (model or "").strip(),
            "test_ok": False if run_test else None,
            "test_latency_ms": None,
            "tokens_per_sec": None,
            "test_reply": "",
            "error": f"Invalid JSON from {models_url}: {exc}",
        }

    chat_models = [m for m in models if "embed" not in m["id"].lower()] or models
    loaded_model = ""
    for m in chat_models:
        if m.get("status") == "loaded":
            loaded_model = m["id"]
            break
    cfg_local_model = (cfg.get("local_model") or "").strip()
    model_ids = {m["id"] for m in models}
    if not loaded_model:
        if cfg_local_model and cfg_local_model in model_ids:
            loaded_model = cfg_local_model
        elif chat_models:
            loaded_model = chat_models[0]["id"]

    selected_model = (model or "").strip() or cfg_local_model or loaded_model
    res: Dict[str, Any] = {
        "reachable": True,
        "base_url": target_base,
        "models": models,
        "loaded_model": loaded_model,
        "selected_model": selected_model,
        "test_ok": None,
        "test_latency_ms": None,
        "tokens_per_sec": None,
        "test_reply": "",
        "error": "",
    }

    if run_test:
        if not selected_model:
            res["test_ok"] = False
            res["error"] = "Server is reachable, but no model was returned by /models."
            return res
        t0 = time.perf_counter()
        try:
            chat_url = f"{openai_base}/chat/completions"
            payload: Dict[str, Any] = {
                "model": selected_model,
                "temperature": 0.1,
                "max_tokens": 256,
                "response_format": {"type": "json_object"},
                "messages": [
                    {
                        "role": "user",
                        "content": 'Return a JSON object with key "status" equal to "ok".',
                    }
                ],
            }
            chat_resp = requests.post(chat_url, headers=headers, json=payload, timeout=(10, 60))
            if chat_resp.status_code in (400, 422):
                payload.pop("response_format", None)
                chat_resp = requests.post(chat_url, headers=headers, json=payload, timeout=(10, 60))
            elapsed_s = max(time.perf_counter() - t0, 1e-4)
            res["test_latency_ms"] = round(elapsed_s * 1000.0, 1)
            if chat_resp.status_code != 200:
                res["test_ok"] = False
                res["error"] = f"Local LLM chat test returned HTTP {chat_resp.status_code}: {chat_resp.text[:200]}"
                return res
            body = chat_resp.json()
            choices = body.get("choices") if isinstance(body, dict) else None
            msg = (choices[0].get("message") if isinstance(choices, list) and choices else {}) or {}
            raw_text = _strip_think_tags(str(msg.get("content") or ""))
            parsed = _parse_gemini_json_text(raw_text)
            timings = body.get("timings") if isinstance(body.get("timings"), dict) else {}
            tps_raw = timings.get("predicted_per_second")
            if tps_raw is not None:
                try:
                    res["tokens_per_sec"] = round(float(tps_raw), 1)
                except (TypeError, ValueError):
                    pass
            if res["tokens_per_sec"] is None:
                usage = body.get("usage") if isinstance(body.get("usage"), dict) else {}
                comp_toks = usage.get("completion_tokens")
                if isinstance(comp_toks, (int, float)) and comp_toks > 0:
                    res["tokens_per_sec"] = round(float(comp_toks) / elapsed_s, 1)
            res["test_ok"] = True
            res["test_reply"] = json.dumps(parsed)
        except Exception as exc:
            res["test_latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
            res["test_ok"] = False
            res["error"] = str(exc)

    return res


def _convert_gemini_schema_to_openai(schema: Any) -> Any:
    if isinstance(schema, dict):
        out: Dict[str, Any] = {}
        for k, v in schema.items():
            if k == "type" and isinstance(v, str):
                out[k] = v.lower()
            elif k == "properties" and isinstance(v, dict):
                out[k] = {pk: _convert_gemini_schema_to_openai(pv) for pk, pv in v.items()}
            elif k == "items":
                out[k] = _convert_gemini_schema_to_openai(v)
            else:
                out[k] = v
        return out
    return schema


def _post_local_openai_chat(
    messages: List[Dict[str, Any]],
    *,
    temperature: float = 0.25,
    timeout: int = 90,
    tools: Optional[List[Dict[str, Any]]] = None,
    json_mode: bool = False,
) -> Dict[str, Any]:
    cfg = get_active_llm_config()
    url = f"{_normalize_openai_base(cfg['local_base_url'])}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if cfg["local_api_key"]:
        headers["Authorization"] = f"Bearer {cfg['local_api_key']}"

    body: Dict[str, Any] = {
        "model": cfg["local_model"],
        "messages": messages,
        "temperature": temperature,
    }
    if tools:
        body["tools"] = tools
    if json_mode:
        body["response_format"] = {"type": "json_object"}

    try:
        resp = requests.post(url, headers=headers, json=body, timeout=(10, max(60, int(timeout))))
        # Retry once without response_format if the local server doesn't support OpenAI json_object mode
        if json_mode and resp.status_code in (400, 422):
            body.pop("response_format", None)
            resp = requests.post(url, headers=headers, json=body, timeout=(10, max(60, int(timeout))))
    except requests.RequestException as exc:
        raise ValueError(f"Local LLM error ({cfg['local_base_url']}): {exc}") from exc

    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, f"Local LLM error ({cfg['local_model']})"))

    try:
        return resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Local LLM returned invalid JSON response: {exc}") from exc


def _post_local_openai_json(
    prompt: str,
    temperature: float = 0.2,
    timeout: int = 90,
) -> Dict[str, Any]:
    messages = [
        {"role": "system", "content": "You are a precise scientific assistant. Output valid JSON only."},
        {"role": "user", "content": prompt},
    ]
    data = _post_local_openai_chat(messages, temperature=temperature, timeout=timeout, json_mode=True)
    choices = data.get("choices") or []
    msg = (choices[0].get("message") or {}) if choices else {}
    raw_text = _strip_think_tags(str(msg.get("content") or ""))
    return _parse_gemini_json_text(raw_text)


def _post_local_openai_tool_turn(
    contents: List[Dict[str, Any]],
    function_declarations: List[Dict[str, Any]],
    system_instruction: str = "",
    temperature: float = 0.25,
    timeout: int = 90,
) -> Dict[str, Any]:
    oai_messages: List[Dict[str, Any]] = []
    if system_instruction.strip():
        oai_messages.append({"role": "system", "content": system_instruction.strip()})

    tool_call_seq = 0
    for turn in contents:
        role = str(turn.get("role") or "user")
        parts = turn.get("parts") or []
        if role == "model":
            txt_parts = [str(p.get("text") or "") for p in parts if isinstance(p, dict) and p.get("text")]
            fcalls = [p["functionCall"] for p in parts if isinstance(p, dict) and isinstance(p.get("functionCall"), dict)]
            msg_obj: Dict[str, Any] = {"role": "assistant", "content": "\n".join(txt_parts).strip() or None}
            if fcalls:
                oai_calls = []
                for fc in fcalls:
                    cid = str(fc.get("id") or f"call_{tool_call_seq}")
                    tool_call_seq += 1
                    oai_calls.append(
                        {
                            "id": cid,
                            "type": "function",
                            "function": {
                                "name": str(fc.get("name") or ""),
                                "arguments": json.dumps(fc.get("args") or {}),
                            },
                        }
                    )
                msg_obj["tool_calls"] = oai_calls
            oai_messages.append(msg_obj)
        else:
            fresps = [p["functionResponse"] for p in parts if isinstance(p, dict) and isinstance(p.get("functionResponse"), dict)]
            if fresps:
                for idx_f, fr in enumerate(fresps):
                    oai_messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": str(fr.get("id") or f"call_{max(0, tool_call_seq - len(fresps) + idx_f)}"),
                            "name": str(fr.get("name") or ""),
                            "content": json.dumps(fr.get("response") or {}),
                        }
                    )
            else:
                txt = "\n".join(str(p.get("text") or "") for p in parts if isinstance(p, dict) and p.get("text")).strip()
                oai_messages.append({"role": "user", "content": txt})

    oai_tools = [
        {
            "type": "function",
            "function": {
                "name": str(fd.get("name") or ""),
                "description": str(fd.get("description") or ""),
                "parameters": _convert_gemini_schema_to_openai(fd.get("parameters") or {"type": "object", "properties": {}}),
            },
        }
        for fd in function_declarations
    ] if function_declarations else None

    data = _post_local_openai_chat(
        oai_messages,
        temperature=temperature,
        timeout=timeout,
        tools=oai_tools,
        json_mode=False,
    )
    choices = data.get("choices") or []
    msg = (choices[0].get("message") or {}) if choices else {}
    text_out = str(msg.get("content") or "").strip()
    tool_calls = msg.get("tool_calls") or []

    gem_parts: List[Dict[str, Any]] = []
    fn_calls_out: List[Dict[str, Any]] = []
    if text_out:
        gem_parts.append({"text": text_out})
    for tc in tool_calls:
        fn = tc.get("function") or {}
        fn_name = str(fn.get("name") or "")
        raw_args = fn.get("arguments")
        if isinstance(raw_args, str):
            try:
                parsed_args = json.loads(raw_args) if raw_args.strip() else {}
            except Exception:
                parsed_args = {}
        elif isinstance(raw_args, dict):
            parsed_args = raw_args
        else:
            parsed_args = {}
        if fn_name:
            fn_calls_out.append({"name": fn_name, "args": parsed_args})
            gem_parts.append({"functionCall": {"name": fn_name, "args": parsed_args}})

    return {
        "content": {"role": "model", "parts": gem_parts},
        "function_calls": fn_calls_out,
        "text": text_out,
    }


def _parse_gemini_json_text(raw_text: str) -> Dict[str, Any]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE).strip()

    parsed: Any = None
    last_exc: Optional[Exception] = None
    candidates: List[str] = [
        text,
        re.sub(r'\\(?!["\\/bfnrtu])', r"\\\\", text),
    ]
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and start < end:
        sub = text[start : end + 1]
        candidates.append(sub)
        candidates.append(re.sub(r'\\(?!["\\/bfnrtu])', r"\\\\", sub))

    for cand in candidates:
        try:
            parsed = json.loads(cand)
            last_exc = None
            break
        except (ValueError, json.JSONDecodeError) as exc:
            last_exc = exc

    if last_exc is not None:
        raise ValueError(f"Gemini API returned invalid JSON: {last_exc}") from last_exc

    if isinstance(parsed, dict):
        return parsed
    if isinstance(parsed, list):
        return {"proposals": parsed, "items": parsed}
    raise ValueError("Gemini API returned unexpected JSON structure.")


def _post_gemini_raw(
    api_key: str,
    payload_body: Dict[str, Any],
    timeout: int = 45,
    model: Optional[str] = None,
    prefer_ai_studio: bool = False,
) -> Dict[str, Any]:
    active_model = (model or get_active_gemini_model()).strip() or DEFAULT_GEMINI_MODEL
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    ai_studio_url = f"https://generativelanguage.googleapis.com/v1beta/models/{active_model}:generateContent"
    vertex_url = f"https://aiplatform.googleapis.com/v1/publishers/google/models/{active_model}:generateContent"
    if prefer_ai_studio:
        endpoints = [ai_studio_url]
    else:
        endpoints = [vertex_url, ai_studio_url] if api_key.startswith("AQ.") else [ai_studio_url]

    resp = None
    try:
        for idx, endpoint in enumerate(endpoints):
            for attempt in range(2):
                resp = requests.post(
                    endpoint,
                    headers=headers,
                    json=payload_body,
                    timeout=(20, timeout),
                )
                if resp.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                    time.sleep(1.5)
                    continue
                break
            if resp.status_code == 200:
                break
            if resp.status_code not in (400, 401, 403) or idx == len(endpoints) - 1:
                break
    except requests.exceptions.Timeout as exc:
        raise ValueError(
            f"Gemini API timed out after {timeout}s (model={active_model}). "
            "Try unchecking Gemini 4 Carbon (High Thinking) for faster Flash vision, or upload a cropped single-table image/shorter PDF."
        ) from exc
    except requests.RequestException as exc:
        raise ValueError(f"Gemini API network error: {exc}") from exc

    assert resp is not None
    if resp.status_code != 200:
        err_msg = ""
        try:
            err_json = resp.json()
            if isinstance(err_json, dict):
                err_msg = str((err_json.get("error") or {}).get("message") or "")
        except Exception:
            pass
        detail = err_msg or resp.text[:300]
        raise ValueError(f"Gemini API error ({resp.status_code}): {detail}")

    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Gemini API returned invalid JSON: {exc}") from exc
    if not isinstance(body, dict):
        raise ValueError("Gemini API returned unexpected response format.")
    candidates = body.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini API returned no response candidates.")
    return body


def _post_gemini_json(
    api_key: str,
    parts_payload: List[Dict[str, Any]],
    temperature: float = 0.2,
    timeout: int = 45,
    model: Optional[str] = None,
    thinking_level: Optional[str] = None,
    url_context: bool = False,
) -> Dict[str, Any]:
    gen_cfg: Dict[str, Any] = {
        "temperature": temperature,
    }
    if not url_context:
        gen_cfg["responseMimeType"] = "application/json"

    prefer_ai_studio = False
    if thinking_level:
        lvl = str(thinking_level).strip().upper()
        if lvl in ("LOW", "MEDIUM", "HIGH"):
            gen_cfg["thinkingConfig"] = {"thinkingLevel": lvl}
            prefer_ai_studio = True

    payload_body: Dict[str, Any] = {
        "contents": [{"parts": parts_payload}],
        "generationConfig": gen_cfg,
    }
    if url_context:
        payload_body["tools"] = [{"url_context": {}}]
        prefer_ai_studio = True

    body = _post_gemini_raw(
        api_key,
        payload_body,
        timeout=timeout,
        model=model,
        prefer_ai_studio=prefer_ai_studio,
    )
    candidates = body.get("candidates") or []
    parts = (candidates[0].get("content") or {}).get("parts") or []
    raw_text = "".join(
        str(p.get("text") or "")
        for p in parts
        if isinstance(p, dict) and not p.get("thought")
    ).strip()
    return _parse_gemini_json_text(raw_text)


def call_gemini_tool_turn(
    api_key: str,
    contents: List[Dict[str, Any]],
    function_declarations: List[Dict[str, Any]],
    system_instruction: str = "",
    temperature: float = 0.25,
    timeout: int = 60,
) -> Dict[str, Any]:
    if api_key == LOCAL_LLM_SENTINEL:
        return _post_local_openai_tool_turn(
            contents=contents,
            function_declarations=function_declarations,
            system_instruction=system_instruction,
            temperature=temperature,
            timeout=max(timeout, 90),
        )
    payload_body: Dict[str, Any] = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
        },
    }
    if function_declarations:
        payload_body["tools"] = [{"functionDeclarations": function_declarations}]
    if system_instruction.strip():
        payload_body["systemInstruction"] = {"parts": [{"text": system_instruction.strip()}]}

    body = _post_gemini_raw(api_key, payload_body, timeout=timeout)
    cand = (body.get("candidates") or [{}])[0]
    content = cand.get("content") or {"role": "model", "parts": []}
    parts = content.get("parts") or []
    if not isinstance(parts, list):
        parts = []

    function_calls: List[Dict[str, Any]] = []
    text_chunks: List[str] = []
    for p in parts:
        if not isinstance(p, dict):
            continue
        if isinstance(p.get("functionCall"), dict):
            fc = p["functionCall"]
            function_calls.append(
                {
                    "name": str(fc.get("name") or ""),
                    "args": fc.get("args") if isinstance(fc.get("args"), dict) else {},
                }
            )
        elif p.get("text") and not p.get("thought"):
            text_chunks.append(str(p["text"]))

    return {
        "content": {"role": str(content.get("role") or "model"), "parts": parts},
        "function_calls": function_calls,
        "text": "".join(text_chunks).strip(),
    }


def call_gemini_json(
    api_key: str,
    prompt: str,
    temperature: float = 0.2,
    timeout: int = 45,
    model: Optional[str] = None,
    thinking_level: Optional[str] = None,
    url_context: bool = False,
) -> Dict[str, Any]:
    if api_key == LOCAL_LLM_SENTINEL:
        return _post_local_openai_json(prompt, temperature=temperature, timeout=max(timeout, 90))
    return _post_gemini_json(
        api_key,
        [{"text": prompt}],
        temperature=temperature,
        timeout=timeout,
        model=model,
        thinking_level=thinking_level,
        url_context=url_context,
    )


def call_gemini_multimodal_json(
    api_key: str,
    prompt: str,
    mime_type: str,
    file_bytes: bytes,
    temperature: float = 0.1,
    timeout: int = 60,
    model: Optional[str] = None,
    thinking_level: Optional[str] = None,
) -> Dict[str, Any]:
    b64 = base64.b64encode(file_bytes).decode("ascii")
    return _post_gemini_json(
        api_key,
        [
            {"text": prompt},
            {"inlineData": {"mimeType": mime_type, "data": b64}},
        ],
        temperature=temperature,
        timeout=timeout,
        model=model,
        thinking_level=thinking_level,
    )


def call_gemini_grounded_json(
    api_key: str,
    prompt: str,
    temperature: float = 0.15,
    timeout: int = 45,
) -> Dict[str, Any]:
    payload_body: Dict[str, Any] = {
        "contents": [{"parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {
            "temperature": temperature,
        },
    }
    body = _post_gemini_raw(api_key, payload_body, timeout=timeout)
    cand = (body.get("candidates") or [{}])[0]
    parts = (cand.get("content") or {}).get("parts") or []
    raw_text = "".join(
        str(p.get("text") or "")
        for p in parts
        if isinstance(p, dict) and not p.get("thought")
    ).strip()
    parsed = _parse_gemini_json_text(raw_text)

    grounding_urls: List[Dict[str, str]] = []
    chunks = (cand.get("groundingMetadata") or {}).get("groundingChunks") or []
    for ch in chunks:
        if not isinstance(ch, dict):
            continue
        web = ch.get("web")
        if isinstance(web, dict) and web.get("uri"):
            grounding_urls.append(
                {
                    "uri": str(web["uri"]),
                    "title": str(web.get("title") or ""),
                }
            )
    parsed["_grounding_urls"] = grounding_urls
    return parsed


def _str_list(val: Any, limit: Optional[int] = None) -> List[str]:
    if not isinstance(val, list):
        return []
    out = [str(x).strip() for x in val if str(x).strip()]
    return out[:limit] if limit is not None else out


def _extract_http_error(resp: requests.Response, prefix: str = "Gemini API error") -> str:
    err_msg = ""
    try:
        err_json = resp.json()
        if isinstance(err_json, dict):
            err_msg = str((err_json.get("error") or {}).get("message") or "")
    except Exception:
        pass
    detail = err_msg or resp.text[:300]
    return f"{prefix} ({resp.status_code}): {detail}"


def call_gemini_decisions(
    api_key: str,
    input_content: Any,
    questions: Dict[str, Any],
    model: str = DECISION_GEMINI_MODEL,
    timeout: int = 30,
) -> Dict[str, Any]:
    """Call Gemini Decisions API (v1beta/decisions) for calibrated noul/choice/score evaluation."""
    url = "https://generativelanguage.googleapis.com/v1beta/decisions"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    payload = {
        "model": model,
        "input": input_content,
        "questions": questions,
    }
    resp = None
    try:
        for attempt in range(2):
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if resp.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                time.sleep(1.2)
                continue
            break
    except requests.RequestException as exc:
        raise ValueError(f"Gemini Decisions API network error: {exc}") from exc

    assert resp is not None
    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, "Gemini Decisions API error"))
    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Gemini Decisions API returned invalid JSON: {exc}") from exc
    if not isinstance(body, dict) or not isinstance(body.get("answers"), dict):
        raise ValueError("Gemini Decisions API returned unexpected response format.")
    return body


def call_gemini_embed(
    api_key: str,
    parts: List[Dict[str, Any]],
    model: str = EMBEDDING_GEMINI_MODEL,
    output_dimensionality: int = 768,
    timeout: int = 30,
) -> List[float]:
    """Generate multimodal or text embeddings using gemini-embedding-2."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    payload = {
        "model": f"models/{model}",
        "content": {"parts": parts},
        "outputDimensionality": int(output_dimensionality),
    }
    resp = None
    try:
        for attempt in range(2):
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if resp.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                time.sleep(1.0)
                continue
            break
    except requests.RequestException as exc:
        raise ValueError(f"Gemini Embedding API network error: {exc}") from exc

    assert resp is not None
    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, "Gemini Embedding API error"))
    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Gemini Embedding API returned invalid JSON: {exc}") from exc
    values = (body.get("embedding") or {}).get("values") if isinstance(body, dict) else None
    if not isinstance(values, list) or not values:
        raise ValueError("Gemini Embedding API returned no embedding vector.")
    return [float(x) for x in values]


def _normalize_ollama_root(base_url: str) -> str:
    validated = validate_local_llm_base_url(base_url or DEFAULT_LOCAL_EMBEDDING_BASE_URL)
    root = validated.rstrip("/")
    if root.lower().endswith("/v1"):
        root = root[:-3].rstrip("/")
    return root


def _l2_normalize(vec: List[float]) -> List[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 1e-12:
        return vec
    return [v / norm for v in vec]


def get_active_embedding_config(conn: Optional[sqlite3.Connection] = None) -> Dict[str, str]:
    close_after = False
    if conn is None:
        conn = get_connection()
        close_after = True
    try:
        cfg = get_core_settings(conn)
        prov = str(cfg.get("embedding_provider") or "gemini").strip().lower()
        if prov not in VALID_EMBEDDING_PROVIDERS:
            prov = "gemini"
        base_url = str(cfg.get("local_embedding_base_url") or DEFAULT_LOCAL_EMBEDDING_BASE_URL).strip() or DEFAULT_LOCAL_EMBEDDING_BASE_URL
        model = str(cfg.get("local_embedding_model") or DEFAULT_LOCAL_EMBEDDING_MODEL).strip() or DEFAULT_LOCAL_EMBEDDING_MODEL
        return {
            "provider": prov,
            "gemini_model": EMBEDDING_GEMINI_MODEL,
            "local_base_url": base_url,
            "local_model": model,
        }
    finally:
        if close_after:
            conn.close()


def call_ollama_embed(
    text: str,
    model: str = DEFAULT_LOCAL_EMBEDDING_MODEL,
    base_url: str = DEFAULT_LOCAL_EMBEDDING_BASE_URL,
    dimensions: int = 768,
    timeout: int = 45,
) -> List[float]:
    """Generate L2-normalized local embeddings via Ollama /api/embed (with /api/embeddings fallback)."""
    root = _normalize_ollama_root(base_url)
    clean_model = (model or DEFAULT_LOCAL_EMBEDDING_MODEL).strip() or DEFAULT_LOCAL_EMBEDDING_MODEL
    embed_url = f"{root}/api/embed"
    payload: Dict[str, Any] = {"model": clean_model, "input": text}
    if dimensions and dimensions > 0:
        payload["dimensions"] = int(dimensions)

    try:
        resp = requests.post(embed_url, json=payload, timeout=timeout)
    except requests.RequestException as exc:
        raise ValueError(
            f"Ollama embedding server unreachable at {root}: {exc}. Ensure Ollama is running."
        ) from exc

    # Retry without dimensions if older Ollama rejects the parameter
    if resp.status_code == 400 and "dimension" in (resp.text or "").lower():
        try:
            resp = requests.post(embed_url, json={"model": clean_model, "input": text}, timeout=timeout)
        except requests.RequestException as exc:
            raise ValueError(f"Ollama embedding retry failed: {exc}") from exc

    # Legacy Ollama fallback (/api/embeddings)
    if resp.status_code == 404:
        legacy_url = f"{root}/api/embeddings"
        try:
            resp = requests.post(legacy_url, json={"model": clean_model, "prompt": text}, timeout=timeout)
        except requests.RequestException as exc:
            raise ValueError(f"Ollama legacy embedding call failed at {legacy_url}: {exc}") from exc

    if resp.status_code != 200:
        detail = _extract_http_error(resp, f"Ollama embedding error ({resp.status_code})")
        if "not found" in detail.lower() or "pull" in detail.lower() or resp.status_code == 404:
            raise ValueError(
                f"Ollama model '{clean_model}' is not available. Run: ollama pull {clean_model}"
            )
        raise ValueError(detail)

    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Ollama returned invalid JSON: {exc}") from exc

    raw_vec: Any = None
    if isinstance(body, dict):
        embs = body.get("embeddings")
        if isinstance(embs, list) and embs and isinstance(embs[0], list):
            raw_vec = embs[0]
        elif isinstance(body.get("embedding"), list):
            raw_vec = body["embedding"]

    if not isinstance(raw_vec, list) or not raw_vec:
        raise ValueError(f"Ollama returned no embedding vector for model '{clean_model}'.")

    return _l2_normalize([float(x) for x in raw_vec])


def call_ollama_embed_batch(
    texts: List[str],
    model: str = DEFAULT_LOCAL_EMBEDDING_MODEL,
    base_url: str = DEFAULT_LOCAL_EMBEDDING_BASE_URL,
    dimensions: int = 768,
    timeout: int = 60,
) -> List[List[float]]:
    """Generate L2-normalized local embeddings in a single Ollama /api/embed batch request."""
    if not texts:
        return []
    root = _normalize_ollama_root(base_url)
    clean_model = (model or DEFAULT_LOCAL_EMBEDDING_MODEL).strip() or DEFAULT_LOCAL_EMBEDDING_MODEL
    embed_url = f"{root}/api/embed"
    payload: Dict[str, Any] = {"model": clean_model, "input": texts}
    if dimensions and dimensions > 0:
        payload["dimensions"] = int(dimensions)

    try:
        resp = requests.post(embed_url, json=payload, timeout=timeout)
    except requests.RequestException as exc:
        raise ValueError(
            f"Ollama embedding server unreachable at {root}: {exc}. Ensure Ollama is running."
        ) from exc

    # Retry without dimensions if older Ollama rejects the parameter
    if resp.status_code == 400 and "dimension" in (resp.text or "").lower():
        try:
            resp = requests.post(embed_url, json={"model": clean_model, "input": texts}, timeout=timeout)
        except requests.RequestException as exc:
            raise ValueError(f"Ollama batch embedding retry failed: {exc}") from exc

    # Legacy Ollama fallback (/api/embeddings handles one prompt per request)
    if resp.status_code == 404:
        return [
            call_ollama_embed(
                t,
                model=clean_model,
                base_url=base_url,
                dimensions=dimensions,
                timeout=timeout,
            )
            for t in texts
        ]

    if resp.status_code != 200:
        detail = _extract_http_error(resp, f"Ollama embedding error ({resp.status_code})")
        if "not found" in detail.lower() or "pull" in detail.lower():
            raise ValueError(
                f"Ollama model '{clean_model}' is not available. Run: ollama pull {clean_model}"
            )
        raise ValueError(detail)

    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Ollama returned invalid JSON: {exc}") from exc

    embs = body.get("embeddings") if isinstance(body, dict) else None
    if isinstance(embs, list) and len(embs) == len(texts):
        return [_l2_normalize([float(x) for x in v]) for v in embs]

    # Fallback to sequential calls if vector count did not match
    return [
        call_ollama_embed(
            t,
            model=clean_model,
            base_url=base_url,
            dimensions=dimensions,
            timeout=timeout,
        )
        for t in texts
    ]


def probe_local_embedding(
    base_url: Optional[str] = None,
    model: Optional[str] = None,
) -> Dict[str, Any]:
    cfg = get_active_embedding_config()
    raw_base = (base_url if base_url is not None else cfg["local_base_url"]).strip() or DEFAULT_LOCAL_EMBEDDING_BASE_URL
    root = _normalize_ollama_root(raw_base)
    target_model = (model if model is not None else cfg["local_model"]).strip() or DEFAULT_LOCAL_EMBEDDING_MODEL

    installed_models: List[str] = []
    try:
        tags_resp = requests.get(f"{root}/api/tags", timeout=4)
        if tags_resp.status_code == 200:
            tjson = tags_resp.json()
            for item in (tjson.get("models") or []):
                nm = str(item.get("name") or item.get("model") or "").strip()
                if nm:
                    installed_models.append(nm)
    except Exception as exc:
        return {
            "reachable": False,
            "base_url": root,
            "model": target_model,
            "model_installed": False,
            "dimensions": 0,
            "latency_ms": None,
            "installed_models": [],
            "error": f"Ollama unreachable at {root}: {exc}",
        }

    model_installed = any(
        m == target_model or m.split(":", 1)[0] == target_model.split(":", 1)[0]
        for m in installed_models
    )

    t0 = time.perf_counter()
    try:
        vec = call_ollama_embed(
            "Ibuprofen COX-2 NSAID anti-inflammatory",
            model=target_model,
            base_url=root,
            dimensions=768,
            timeout=30,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        return {
            "reachable": True,
            "base_url": root,
            "model": target_model,
            "model_installed": True,
            "dimensions": len(vec),
            "latency_ms": latency_ms,
            "installed_models": installed_models,
            "error": "",
        }
    except ValueError as exc:
        return {
            "reachable": True,
            "base_url": root,
            "model": target_model,
            "model_installed": model_installed,
            "dimensions": 0,
            "latency_ms": None,
            "installed_models": installed_models,
            "error": str(exc),
        }


def start_deep_research(
    api_key: str,
    prompt: str,
    agent: str = DEEP_RESEARCH_AGENT,
    timeout: int = 30,
) -> Dict[str, Any]:
    """Launch a background Deep Research interaction via Interactions API."""
    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "Api-Revision": INTERACTIONS_API_REVISION,
    }
    payload = {
        "input": prompt,
        "agent": agent,
        "agent_config": {
            "type": "deep-research",
            "thinking_summaries": "auto",
            "visualization": "auto",
            "collaborative_planning": False,
        },
        "background": True,
    }
    try:
        resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
    except requests.RequestException as exc:
        raise ValueError(f"Deep Research API network error: {exc}") from exc

    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, "Deep Research API error"))
    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Deep Research API returned invalid JSON: {exc}") from exc
    if not isinstance(body, dict) or not body.get("id"):
        raise ValueError("Deep Research API did not return an interaction id.")
    return body


def get_deep_research_status(
    api_key: str,
    interaction_id: str,
    timeout: int = 30,
) -> Dict[str, Any]:
    """Poll a background Deep Research interaction by interaction_id."""
    clean_id = (interaction_id or "").strip()
    if not clean_id:
        raise ValueError("interaction_id is required.")
    url = f"https://generativelanguage.googleapis.com/v1beta/interactions/{clean_id}"
    headers = {
        "x-goog-api-key": api_key,
        "Api-Revision": INTERACTIONS_API_REVISION,
    }
    try:
        resp = requests.get(url, headers=headers, timeout=timeout)
    except requests.RequestException as exc:
        raise ValueError(f"Deep Research polling network error: {exc}") from exc

    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, "Deep Research polling error"))
    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Deep Research polling returned invalid JSON: {exc}") from exc
    if not isinstance(body, dict):
        raise ValueError("Deep Research polling returned unexpected response format.")
    return body


def extract_interaction_report(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize Deep Research interaction JSON into status, markdown, thoughts, and citations."""
    status = str(raw.get("status") or "in_progress").strip().lower()
    text_chunks: List[str] = []
    thinking_summaries: List[str] = []
    citations: List[Dict[str, str]] = []
    seen_urls: set[str] = set()

    if isinstance(raw.get("output_text"), str) and raw["output_text"].strip():
        text_chunks.append(raw["output_text"].strip())

    def _walk_content(items: Any, is_thought: bool = False) -> None:
        if not isinstance(items, list):
            return
        for c in items:
            if not isinstance(c, dict):
                continue
            ctype = str(c.get("type") or "").lower()
            txt = str(c.get("text") or c.get("summary") or "").strip()
            if ctype in ("thought", "thinking") or is_thought:
                if txt and txt not in thinking_summaries:
                    thinking_summaries.append(txt[:400])
            elif txt and not text_chunks:
                # collect model output text
                pass
            if txt and ctype == "text" and not is_thought:
                text_chunks.append(txt)
            # Extract URL annotations if provided
            for ann in c.get("annotations") or []:
                if isinstance(ann, dict):
                    uri = str(ann.get("url") or ann.get("uri") or "").strip()
                    if uri and uri not in seen_urls:
                        seen_urls.add(uri)
                        citations.append({"uri": uri, "title": str(ann.get("title") or uri)})

    # Walk outputs array (Interactions API) or steps array
    outputs = raw.get("outputs")
    if isinstance(outputs, list):
        _walk_content(outputs, is_thought=False)

    steps = raw.get("steps")
    if isinstance(steps, list):
        for st in steps:
            if not isinstance(st, dict):
                continue
            stype = str(st.get("type") or "").lower()
            if stype in ("thought", "thinking", "reasoning"):
                _walk_content(st.get("content") or [], is_thought=True)
            elif stype == "model_output":
                _walk_content(st.get("content") or [], is_thought=False)

    # Extract URLs from markdown links if none extracted from structured annotations
    report_md = "\n\n".join(dict.fromkeys(ch for ch in text_chunks if ch)).strip()
    if report_md and not citations:
        for m in re.finditer(r"\[([^\]]{2,140})\]\((https?://[^)\s]+)\)", report_md):
            title, uri = m.group(1).strip(), m.group(2).strip()
            if uri not in seen_urls:
                seen_urls.add(uri)
                citations.append({"uri": uri, "title": title})

    err_val = raw.get("error") or raw.get("errors")
    err_str = ""
    if isinstance(err_val, dict):
        err_str = str(err_val.get("message") or json.dumps(err_val))
    elif isinstance(err_val, list) and err_val:
        err_str = "; ".join(str(x) for x in err_val)
    elif err_val:
        err_str = str(err_val)

    return {
        "status": status,
        "report_markdown": report_md,
        "thinking_summaries": thinking_summaries[:12],
        "citations": citations[:30],
        "error": err_str,
    }


def _parse_sample_rate_from_mime(mime_type: str, default: int = 24000) -> int:
    m = re.search(r"rate\s*=\s*(\d+)", mime_type or "", flags=re.IGNORECASE)
    if m:
        rate = int(m.group(1))
        if 8000 <= rate <= 96000:
            return rate
    return default


def _wrap_pcm_as_wav(pcm_bytes: bytes, sample_rate: int = 24000) -> bytes:
    """Wrap raw 16-bit signed mono PCM audio bytes into a standard RIFF WAV container."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def synthesize_gemini_tts(
    api_key: str,
    text: str,
    voice: str = "Sadaltager",
    style: str = "Clear, warm, natural scientific narration at a steady pace.",
    model: str = DEFAULT_GEMINI_TTS_MODEL,
    timeout: int = 45,
) -> tuple[bytes, str]:
    """Synthesize speech audio via Gemini 3.8 TTS Interactions API, returning (audio_bytes, mime_type)."""
    clean_text = (text or "").strip()
    if not clean_text:
        raise ValueError("TTS text cannot be empty.")

    eff_model = model if model in VALID_GEMINI_TTS_MODELS else DEFAULT_GEMINI_TTS_MODEL
    eff_voice = voice if voice in GEMINI_TTS_VOICES else GEMINI_TTS_VOICES[0]
    clean_style = (style or "").strip()

    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "Api-Revision": INTERACTIONS_API_REVISION,
    }
    content_item: Dict[str, Any] = {"type": "text", "text": clean_text}
    if clean_style:
        content_item["annotations"] = [{"type": "speech_metadata", "style": clean_style}]

    payload: Dict[str, Any] = {
        "model": eff_model,
        "input": [{"type": "user_input", "content": [content_item]}],
        "response_format": {"type": "audio"},
        "generation_config": {
            "speech_config": [{"voice": eff_voice}],
        },
    }

    try:
        resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
    except requests.RequestException as exc:
        raise ValueError(f"Gemini TTS network error: {exc}") from exc

    if resp.status_code != 200:
        raise ValueError(_extract_http_error(resp, "Gemini TTS API error"))

    try:
        body = resp.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise ValueError(f"Gemini TTS API returned invalid JSON: {exc}") from exc

    audio_b64: Optional[str] = None
    mime_type = ""

    def _pick_audio_item(items: Any) -> Optional[tuple[str, str]]:
        if not isinstance(items, list):
            return None
        for item in items:
            if not isinstance(item, dict):
                continue
            if str(item.get("type") or "").lower() == "audio" and isinstance(item.get("data"), str):
                return item["data"], str(item.get("mime_type") or "")
        return None

    if isinstance(body, dict):
        steps = body.get("steps")
        if isinstance(steps, list):
            for st in steps:
                if not isinstance(st, dict):
                    continue
                if str(st.get("type") or "").lower() == "model_output":
                    found = _pick_audio_item(st.get("content"))
                    if found:
                        audio_b64, mime_type = found
                        break
        if not audio_b64:
            found = _pick_audio_item(body.get("outputs"))
            if found:
                audio_b64, mime_type = found
        if not audio_b64 and isinstance(body.get("output_audio"), dict):
            oa = body["output_audio"]
            if isinstance(oa.get("data"), str):
                audio_b64 = oa["data"]
                mime_type = str(oa.get("mime_type") or "")

    if not audio_b64:
        raise ValueError("Gemini TTS API returned no audio data.")

    try:
        raw_bytes = base64.b64decode(audio_b64)
    except Exception as exc:
        raise ValueError(f"Gemini TTS audio base64 decode failed: {exc}") from exc

    if raw_bytes[:4] == b"RIFF":
        return raw_bytes, "audio/wav"

    lower_mime = mime_type.lower().split(";")[0].strip()
    if lower_mime in ("audio/mpeg", "audio/mp3", "audio/ogg"):
        return raw_bytes, lower_mime

    sample_rate = _parse_sample_rate_from_mime(mime_type, default=24000)
    return _wrap_pcm_as_wav(raw_bytes, sample_rate=sample_rate), "audio/wav"
