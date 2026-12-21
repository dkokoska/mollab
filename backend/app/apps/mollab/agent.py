"""MolLab Discovery Agent thread persistence and multi-step tool-calling loop."""

from datetime import datetime, timezone
import json
import sqlite3
import time
from typing import Any, Dict, List, Optional

from ...core.database import get_connection
from ...core.llm import (
    DEFAULT_GEMINI_MODEL,
    LOCAL_LLM_SENTINEL,
    call_gemini_tool_turn,
    get_active_gemini_model,
    get_active_llm_config,
    require_gemini_key,
    require_llm_credentials,
)
from .agent_tools import (
    AGENT_TOOL_DECLARATIONS,
    MAX_MOLECULE_CARDS,
    _card_from_profile,
    _execute_agent_tool,
    _upsert_card,
)
from .agro import normalize_domain_profile

MAX_AGENT_TOOL_STEPS = 8

def _row_to_thread(r: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(r["id"]),
        "title": str(r["title"]),
        "active_smiles": str(r["active_smiles"] or ""),
        "active_name": str(r["active_name"] or ""),
        "message_count": int(r["message_count"]) if "message_count" in r.keys() else 0,
        "created_at": str(r["created_at"]),
        "updated_at": str(r["updated_at"]),
    }


def _row_to_message(r: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(r["id"]),
        "thread_id": int(r["thread_id"]),
        "role": str(r["role"]),
        "content": str(r["content"]),
        "tool_steps": json.loads(r["tool_steps_json"] or "[]"),
        "molecules": json.loads(r["molecules_json"] or "[]"),
        "model": str(r["model"] or ""),
        "created_at": str(r["created_at"]),
    }


def list_agent_threads(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT t.*, COUNT(m.id) AS message_count
        FROM mollab_agent_threads t
        LEFT JOIN mollab_agent_messages m ON m.thread_id = t.id
        GROUP BY t.id
        ORDER BY t.updated_at DESC, t.id DESC
        LIMIT 40
        """
    ).fetchall()
    return [_row_to_thread(r) for r in rows]


def get_agent_thread(conn: sqlite3.Connection, thread_id: int) -> Dict[str, Any]:
    row = conn.execute(
        """
        SELECT t.*, COUNT(m.id) AS message_count
        FROM mollab_agent_threads t
        LEFT JOIN mollab_agent_messages m ON m.thread_id = t.id
        WHERE t.id = ?
        GROUP BY t.id
        """,
        (thread_id,),
    ).fetchone()
    if not row:
        raise ValueError("Agent thread not found.")
    msgs = conn.execute(
        "SELECT * FROM mollab_agent_messages WHERE thread_id = ? ORDER BY id ASC",
        (thread_id,),
    ).fetchall()
    return {
        "thread": _row_to_thread(row),
        "messages": [_row_to_message(m) for m in msgs],
    }


def delete_agent_thread(conn: sqlite3.Connection, thread_id: int) -> bool:
    cur = conn.execute("DELETE FROM mollab_agent_threads WHERE id = ?", (thread_id,))
    conn.commit()
    return cur.rowcount > 0


def rename_agent_thread(conn: sqlite3.Connection, thread_id: int, title: str) -> Dict[str, Any]:
    clean = (title or "").strip()
    if not clean:
        raise ValueError("Thread title cannot be empty.")
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        "UPDATE mollab_agent_threads SET title = ?, updated_at = ? WHERE id = ?",
        (clean[:140], now, thread_id),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise ValueError("Agent thread not found.")
    row = conn.execute(
        """
        SELECT t.*, COUNT(m.id) AS message_count
        FROM mollab_agent_threads t
        LEFT JOIN mollab_agent_messages m ON m.thread_id = t.id
        WHERE t.id = ?
        GROUP BY t.id
        """,
        (thread_id,),
    ).fetchone()
    return _row_to_thread(row)


def run_agent_chat(
    conn: sqlite3.Connection,
    message: str,
    thread_id: Optional[int] = None,
    active_smiles: Optional[str] = None,
    active_name: Optional[str] = None,
    learning_mode: bool = True,
    domain_profile: str = "agro_herbicide",
    llm_provider: Optional[str] = None,
) -> Dict[str, Any]:
    clean_msg = (message or "").strip()
    if not clean_msg:
        raise ValueError("Message cannot be empty.")

    prov_override = (llm_provider or "").strip().lower()
    core_conn = get_connection()
    try:
        if prov_override == "local_openai":
            cfg = get_active_llm_config(core_conn)
            api_key = LOCAL_LLM_SENTINEL
            active_agent_model = f"local:{cfg['local_model']}"
        elif prov_override == "gemini":
            cfg = get_active_llm_config(core_conn)
            api_key = require_gemini_key(core_conn)
            active_agent_model = cfg["gemini_model"]
        else:
            _llm_prov, api_key, active_agent_model = require_llm_credentials(core_conn)
    finally:
        core_conn.close()

    now = datetime.now(timezone.utc).isoformat()
    clean_smi = (active_smiles or "").strip()
    clean_nm = (active_name or "").strip()

    if thread_id is None:
        title = clean_msg[:64] + ("..." if len(clean_msg) > 64 else "")
        cur = conn.execute(
            """
            INSERT INTO mollab_agent_threads (title, active_smiles, active_name, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (title, clean_smi, clean_nm, now, now),
        )
        conn.commit()
        tid = int(cur.lastrowid)
        history_rows: List[sqlite3.Row] = []
    else:
        exists = conn.execute("SELECT id FROM mollab_agent_threads WHERE id = ?", (thread_id,)).fetchone()
        if not exists:
            raise ValueError("Agent thread not found.")
        tid = int(thread_id)
        history_rows = conn.execute(
            "SELECT * FROM mollab_agent_messages WHERE thread_id = ? ORDER BY id DESC LIMIT 10",
            (tid,),
        ).fetchall()
        history_rows.reverse()

    # Build conversation history for Gemini
    contents: List[Dict[str, Any]] = []
    for hr in history_rows:
        role = "user" if hr["role"] == "user" else "model"
        m_text = str(hr["content"] or "")
        # Append compact molecule context from prior assistant turns so follow-ups retain exact SMILES
        if role == "model":
            mols = json.loads(hr["molecules_json"] or "[]")
            if mols:
                mol_lines = ", ".join(f"{m['name']}={m['canonical_smiles']}" for m in mols[:6])
                m_text += f"\n[Evaluated structures in prior turn: {mol_lines}]"
        contents.append({"role": role, "parts": [{"text": m_text}]})

    dom = normalize_domain_profile(domain_profile)
    context_prefix = ""
    if clean_smi or dom != "pharma":
        context_prefix = (
            f"[Workspace Active Compound: {clean_nm or 'Active'} | SMILES: {clean_smi} | Discovery Mode: {dom}]\n\n"
        )
    contents.append({"role": "user", "parts": [{"text": context_prefix + clean_msg}]})

    domain_guidance = (
        f"\n6. ACTIVE DOMAIN MODE IS '{dom}': prioritize crop-protection criteria returned in `profile_molecule.agro` "
        "(Tice Herbicide/Fungicide/Insecticide rules, Briggs phloem/xylem plant translocation mobility, soil log Koc leaching vs persistence, aquatic log BCF, and mammalian safety via LD50_Zhu/AMES/DILI/hERG) instead of human oral drug-likeness rules."
        if dom.startswith("agro_")
        else (
            f"\n6. ACTIVE DOMAIN MODE IS '{dom}': prioritize CNS drug criteria (Pfizer CNS MPO >= 4.0, BBB_Martins permeability, low Pgp_Broccatelli efflux, TPSA <= 75-90, and hERG/DILI cardiac/hepatic safety)."
            if dom == "pharma_cns"
            else (
                f"\n6. ACTIVE DOMAIN MODE IS '{dom}': evaluate targeted oncology beyond-Rule-of-5 space (MW <= 650, TPSA <= 150, HBD <= 4), clinical gatekeeper resistance (1IEP T315I / 1M17 T790M), and hERG/CYP3A4 therapeutic index."
                if dom == "pharma_oncology"
                else ""
            )
        )
    )
    teaching_note = (
        "The user is learning medicinal chemistry & DMPK: briefly explain *why* key metrics (like TPSA, cLogP, hERG, DILI, F%, CLint, Vss, or ICH M7 alerts) matter in 1 short sentence alongside the exact numbers."
        if learning_mode
        else "Keep explanations crisp and technical for an experienced medicinal chemist."
    )
    system_instruction = (
        "You are MolLab's autonomous Medicinal Chemistry & DMPK Research Agent.\n"
        "You have direct tool access to local RDKit, Local GPU ADMET-AI, Atom Attribution, Phase I Metabolites, Rodgers-Rowland PBPK, Agro Plant Biokinetics, In Vitro→In Planta 6-Barrier Translation, Crop-vs-Weed Safener Selectivity, Field Lab (Formulation/Resistance/Soil Leaching), PyTorch CUDA Vina Docking & TSR Mutant ΔΔG Scans, ChEMBL Read-Across, Retrosynthesis, PubMed/OpenAlex Literature, IUCLID .i6z Experimental Evidence, OECD QSAR Toolbox 4.9, SQLite Library, and the user's Electronic Lab Notebook (`search_lab_notebook`).\n"
        "Rules:\n"
        "1. NEVER invent or guess molecular descriptors, ADMET probabilities, PBPK numbers, docking scores, experimental study results, or citations — always invoke tools and cite only verified tool outputs.\n"
        "2. Always distinguish authoritative experimental measurements (`[EXPERIMENTAL · IUCLID]`, `[EXPERIMENTAL · OECD DB]`, `[EXPERIMENTAL · Wet-Lab]`) from computational estimates (`[IN SILICO]`) when citing endpoints or regulatory verdicts.\n"
        "3. Whenever you propose new analogs, ALWAYS run them through `compare_analogs_batch` or `profile_molecule` before recommending them, so every analog SMILES is RDKit-validated and scored.\n"
        "4. Avoid E/Z backslash stereochemistry (\\) when generating SMILES strings.\n"
        "5. Chain multiple tools logically when diagnosing or diagnosing/redesigning a lead, then synthesize a clear, well-structured final recommendation.\n"
        "6. Format your final answer as a crisp executive scientific brief: use clear ## section headings, concise bullet points with **bold lead-ins**, Markdown tables when comparing 2+ compounds or endpoints, and end with a single-sentence '> **Bottom Line:** ...' callout.\n"
        f"7. {teaching_note}"
        + domain_guidance
    )

    tool_steps: List[Dict[str, Any]] = []
    cards: Dict[str, Dict[str, Any]] = {}
    final_text = ""

    for _step in range(MAX_AGENT_TOOL_STEPS):
        turn = call_gemini_tool_turn(
            api_key,
            contents=contents,
            function_declarations=AGENT_TOOL_DECLARATIONS,
            system_instruction=system_instruction,
            temperature=0.25,
            timeout=65,
        )
        fcalls = turn["function_calls"]
        if not fcalls:
            final_text = turn["text"] or "Completed analysis."
            break

        contents.append(turn["content"])
        response_parts: List[Dict[str, Any]] = []
        for fc in fcalls:
            fn_name = fc["name"]
            fn_args = fc.get("args") or {}
            t0 = time.perf_counter()
            args_preview = json.dumps(fn_args)[:140]
            try:
                out_obj, summary_txt = _execute_agent_tool(conn, fn_name, fn_args, cards)
                elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                tool_steps.append(
                    {
                        "tool": fn_name,
                        "status": "ok",
                        "summary": summary_txt,
                        "duration_ms": elapsed_ms,
                        "args_preview": args_preview,
                    }
                )
                response_parts.append(
                    {
                        "functionResponse": {
                            "name": fn_name,
                            "response": out_obj,
                        }
                    }
                )
            except Exception as exc:
                elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                tool_steps.append(
                    {
                        "tool": fn_name,
                        "status": "error",
                        "summary": f"Error: {exc}",
                        "duration_ms": elapsed_ms,
                        "args_preview": args_preview,
                    }
                )
                response_parts.append(
                    {
                        "functionResponse": {
                            "name": fn_name,
                            "response": {"error": str(exc)},
                        }
                    }
                )
        contents.append({"role": "user", "parts": response_parts})

    if not final_text:
        synth = call_gemini_tool_turn(
            api_key,
            contents=contents + [{"role": "user", "parts": [{"text": "Summarize your findings clearly based on the tool outputs above."}]}],
            function_declarations=[],
            system_instruction=system_instruction,
            temperature=0.2,
            timeout=45,
        )
        final_text = synth["text"] or "Completed tool workflow."

    mol_list = list(cards.values())[:MAX_MOLECULE_CARDS]
    msg_ts = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO mollab_agent_messages (thread_id, role, content, tool_steps_json, molecules_json, model, created_at)
        VALUES (?, 'user', ?, '[]', '[]', '', ?)
        """,
        (tid, clean_msg, msg_ts),
    )
    cur_asst = conn.execute(
        """
        INSERT INTO mollab_agent_messages (thread_id, role, content, tool_steps_json, molecules_json, model, created_at)
        VALUES (?, 'assistant', ?, ?, ?, ?, ?)
        """,
        (
            tid,
            final_text,
            json.dumps(tool_steps),
            json.dumps(mol_list),
            active_agent_model,
            msg_ts,
        ),
    )
    asst_id = int(cur_asst.lastrowid)
    conn.execute(
        """
        UPDATE mollab_agent_threads
        SET active_smiles = CASE WHEN ? != '' THEN ? ELSE active_smiles END,
            active_name = CASE WHEN ? != '' THEN ? ELSE active_name END,
            updated_at = ?
        WHERE id = ?
        """,
        (clean_smi, clean_smi, clean_nm, clean_nm, msg_ts, tid),
    )
    conn.commit()

    detail = get_agent_thread(conn, tid)
    asst_msg = next((m for m in detail["messages"] if m["id"] == asst_id), detail["messages"][-1])
    return {
        "thread": detail["thread"],
        "message": asst_msg,
    }
