import base64
from datetime import datetime, timezone
import io
import json
import math
import sqlite3
from typing import Any, Dict, List, Optional

from rdkit import Chem
from rdkit.Chem import Draw

from ...core.database import get_connection
from ...core.llm import EMBEDDING_GEMINI_MODEL, call_gemini_embed, require_gemini_key
from .chem import compute_full_rdkit_profile

EMBED_DIMENSIONS = 768


def _render_compound_png_b64(canonical_smiles: str) -> Optional[str]:
    """Render a 256x256 2D PNG depiction for multimodal gemini-embedding-2 (returns None if PIL absent)."""
    try:
        mol = Chem.MolFromSmiles(canonical_smiles)
        if mol is None:
            return None
        img = Draw.MolToImage(mol, size=(256, 256))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return None


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    denom = math.sqrt(na) * math.sqrt(nb)
    if denom <= 1e-12:
        return 0.0
    return float(dot / denom)


def _build_compound_embedding_text(row: sqlite3.Row) -> str:
    try:
        admet = json.loads(row["admet_json"] or "{}")
    except Exception:
        admet = {}
    try:
        pbpk = json.loads(row["pbpk_summary_json"] or "{}")
    except Exception:
        pbpk = {}
    try:
        exp = json.loads(row["experimental_json"] or "{}")
    except Exception:
        exp = {}
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except Exception:
        tags = []

    raw_admet = admet.get("raw") or {}
    flagged = [
        f"{ep['label']}={ep['value']} ({ep['status']})"
        for ep in (admet.get("endpoints") or [])
        if ep.get("status") in ("caution", "moderate")
    ][:6]

    exp_str = ", ".join(f"{k}={v}" for k, v in exp.items() if v)
    return (
        f"Compound Name: {row['name']}\n"
        + (f"Project: {row['project_name']}\n" if "project_name" in row.keys() and row["project_name"] else "")
        + f"Canonical SMILES: {row['canonical_smiles']} | Formula: {row['formula']}\n"
        f"Descriptors: MW={row['mw']}, cLogP={row['clogp']}, TPSA={row['tpsa']}, "
        f"QED={row['qed']}, SA={row['sa_score']}, PAINS={row['pains_count']}\n"
        f"ADMET-AI Key: hERG={raw_admet.get('hERG', 'N/A')}, DILI={raw_admet.get('DILI', 'N/A')}, "
        f"BBB={raw_admet.get('BBB_Martins', 'N/A')}, HIA={raw_admet.get('HIA_Hou', 'N/A')}\n"
        f"Flagged ADMET Risks: {', '.join(flagged) or 'None'}\n"
        f"100mg PBPK: F={pbpk.get('bioavailability_pct', 'N/A')}%, Cmax={pbpk.get('cmax_ng_ml', 'N/A')} ng/mL\n"
        + (f"Experimental Data: {exp_str}\n" if exp_str else "")
        + (f"Tags: {', '.join(str(t) for t in tags)}\n" if tags else "")
        + (f"MedChem Notes: {row['notes']}" if row["notes"] else "")
    ).strip()


def _upsert_embedding(
    conn: sqlite3.Connection,
    entity_type: str,
    entity_id: str,
    title: str,
    canonical_smiles: str,
    snippet: str,
    metadata: Dict[str, Any],
    vector: List[float],
    updated_at: str,
) -> None:
    conn.execute(
        """
        INSERT INTO mollab_embeddings (
            entity_type, entity_id, title, canonical_smiles, snippet,
            metadata_json, model, dimensions, vector_json, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entity_type, entity_id) DO UPDATE SET
            title = excluded.title,
            canonical_smiles = excluded.canonical_smiles,
            snippet = excluded.snippet,
            metadata_json = excluded.metadata_json,
            model = excluded.model,
            dimensions = excluded.dimensions,
            vector_json = excluded.vector_json,
            updated_at = excluded.updated_at
        """,
        (
            entity_type,
            entity_id,
            title,
            canonical_smiles,
            snippet[:450],
            json.dumps(metadata),
            EMBEDDING_GEMINI_MODEL,
            len(vector),
            json.dumps(vector),
            updated_at,
        ),
    )


def index_compound_embedding(conn: sqlite3.Connection, row: sqlite3.Row, api_key: str) -> bool:
    text = _build_compound_embedding_text(row)
    parts: List[Dict[str, Any]] = [{"text": text}]
    b64_png = _render_compound_png_b64(str(row["canonical_smiles"]))
    if b64_png:
        parts.append({"inlineData": {"mimeType": "image/png", "data": b64_png}})
    vec = call_gemini_embed(api_key, parts, model=EMBEDDING_GEMINI_MODEL, output_dimensionality=EMBED_DIMENSIONS)
    snippet = (
        f"MW={row['mw']}, cLogP={row['clogp']}, TPSA={row['tpsa']}, QED={row['qed']}"
        + (f" · {row['notes'][:140]}" if row["notes"] else "")
    )
    meta = {
        "compound_id": int(row["id"]),
        "project_id": int(row["project_id"]),
        "project_name": str(row["project_name"]) if "project_name" in row.keys() else "",
        "multimodal_png": bool(b64_png),
    }
    _upsert_embedding(
        conn,
        entity_type="compound",
        entity_id=str(row["id"]),
        title=str(row["name"]),
        canonical_smiles=str(row["canonical_smiles"]),
        snippet=snippet,
        metadata=meta,
        vector=vec,
        updated_at=str(row["updated_at"]),
    )
    return True


def index_deep_research_embedding(conn: sqlite3.Connection, row: sqlite3.Row, api_key: str) -> bool:
    report = str(row["report_markdown"] or "").strip()
    if not report:
        return False
    text = (
        f"Deep Research Dossier: {row['query']}\n"
        + (f"Candidate SMILES: {row['canonical_smiles']}\n" if row["canonical_smiles"] else "")
        + report[:6500]
    )
    vec = call_gemini_embed(
        api_key,
        [{"text": text}],
        model=EMBEDDING_GEMINI_MODEL,
        output_dimensionality=EMBED_DIMENSIONS,
    )
    meta = {
        "job_id": int(row["id"]),
        "agent": str(row["agent"]),
        "interaction_id": str(row["interaction_id"]),
    }
    _upsert_embedding(
        conn,
        entity_type="deep_research",
        entity_id=str(row["id"]),
        title=f"Dossier: {row['query']}",
        canonical_smiles=str(row["canonical_smiles"] or ""),
        snippet=report[:260].replace("\n", " "),
        metadata=meta,
        vector=vec,
        updated_at=str(row["updated_at"]),
    )
    return True


def get_memory_status(conn: sqlite3.Connection) -> Dict[str, Any]:
    total_cmpds = int(conn.execute("SELECT COUNT(*) FROM mollab_compounds").fetchone()[0])
    idx_cmpds = int(
        conn.execute("SELECT COUNT(*) FROM mollab_embeddings WHERE entity_type = 'compound'").fetchone()[0]
    )
    total_reps = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_deep_research_jobs WHERE status = 'completed' AND report_markdown != ''"
        ).fetchone()[0]
    )
    idx_reps = int(
        conn.execute("SELECT COUNT(*) FROM mollab_embeddings WHERE entity_type = 'deep_research'").fetchone()[0]
    )
    return {
        "indexed_compounds": idx_cmpds,
        "total_compounds": total_cmpds,
        "indexed_reports": idx_reps,
        "total_reports": total_reps,
        "model": EMBEDDING_GEMINI_MODEL,
        "dimensions": EMBED_DIMENSIONS,
    }


def index_all_lab_memory(
    conn: sqlite3.Connection,
    force: bool = False,
    limit: int = 100,
) -> Dict[str, Any]:
    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    existing: Dict[tuple[str, str], str] = {}
    if not force:
        for r in conn.execute("SELECT entity_type, entity_id, updated_at FROM mollab_embeddings").fetchall():
            existing[(str(r["entity_type"]), str(r["entity_id"]))] = str(r["updated_at"])

    indexed_cmpds = 0
    indexed_reps = 0
    skipped = 0
    errors: List[str] = []

    cmpd_rows = conn.execute(
        """
        SELECT c.*, p.name AS project_name
        FROM mollab_compounds c
        JOIN mollab_projects p ON p.id = c.project_id
        ORDER BY c.updated_at DESC
        LIMIT ?
        """,
        (limit,),
    ).fetchall()
    for row in cmpd_rows:
        key = ("compound", str(row["id"]))
        if not force and existing.get(key) == str(row["updated_at"]):
            skipped += 1
            continue
        try:
            if index_compound_embedding(conn, row, api_key):
                indexed_cmpds += 1
        except Exception as exc:
            errors.append(f"Compound {row['name']}: {exc}")

    rep_rows = conn.execute(
        """
        SELECT * FROM mollab_deep_research_jobs
        WHERE status = 'completed' AND report_markdown != ''
        ORDER BY updated_at DESC
        LIMIT 30
        """
    ).fetchall()
    for row in rep_rows:
        key = ("deep_research", str(row["id"]))
        if not force and existing.get(key) == str(row["updated_at"]):
            skipped += 1
            continue
        try:
            if index_deep_research_embedding(conn, row, api_key):
                indexed_reps += 1
        except Exception as exc:
            errors.append(f"Report #{row['id']}: {exc}")

    conn.commit()
    st = get_memory_status(conn)
    return {
        **st,
        "newly_indexed_compounds": indexed_cmpds,
        "newly_indexed_reports": indexed_reps,
        "skipped_up_to_date": skipped,
        "errors": errors[:8],
    }


def search_lab_memory(
    conn: sqlite3.Connection,
    query: str,
    smiles: Optional[str] = None,
    limit: int = 8,
    auto_index: bool = True,
) -> Dict[str, Any]:
    clean_q = (query or "").strip()
    clean_smi = (smiles or "").strip()
    if not clean_q and not clean_smi:
        raise ValueError("Provide a semantic search query or a SMILES structure.")

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    if auto_index:
        index_all_lab_memory(conn, force=False, limit=30)

    parts: List[Dict[str, Any]] = []
    q_desc = clean_q
    canon_query_smi = ""
    if clean_smi:
        try:
            prof = compute_full_rdkit_profile(clean_smi)
            prof.pop("mol", None)
            canon_query_smi = prof["canonical_smiles"]
            d = prof["descriptors"]
            q_desc = (
                (f"{clean_q}\n" if clean_q else "")
                + f"Query Molecule SMILES: {canon_query_smi} | MW={d['mw']}, cLogP={d['clogp']}, TPSA={d['tpsa']}, QED={d['qed']}"
            )
            b64_png = _render_compound_png_b64(canon_query_smi)
            if b64_png:
                parts.append({"text": q_desc})
                parts.append({"inlineData": {"mimeType": "image/png", "data": b64_png}})
        except ValueError:
            pass

    if not parts:
        parts = [{"text": q_desc or clean_smi}]

    q_vec = call_gemini_embed(
        api_key,
        parts,
        model=EMBEDDING_GEMINI_MODEL,
        output_dimensionality=EMBED_DIMENSIONS,
    )

    emb_rows = conn.execute("SELECT * FROM mollab_embeddings").fetchall()
    svg_by_id: Dict[str, str] = {}
    for cr in conn.execute("SELECT id, profile_json FROM mollab_compounds").fetchall():
        try:
            pjson = json.loads(cr["profile_json"] or "{}")
            svg_by_id[str(cr["id"])] = str(pjson.get("svg") or "")
        except Exception:
            pass

    scored: List[Dict[str, Any]] = []
    for er in emb_rows:
        try:
            vec = json.loads(er["vector_json"])
        except Exception:
            continue
        sim = _cosine_similarity(q_vec, vec)
        try:
            meta = json.loads(er["metadata_json"] or "{}")
        except Exception:
            meta = {}
        etype = str(er["entity_type"])
        eid = str(er["entity_id"])
        scored.append(
            {
                "entity_type": etype,
                "entity_id": eid,
                "title": str(er["title"]),
                "canonical_smiles": str(er["canonical_smiles"] or ""),
                "similarity": round(sim, 4),
                "snippet": str(er["snippet"] or ""),
                "svg": svg_by_id.get(eid, "") if etype == "compound" else "",
                "metadata": meta,
                "updated_at": str(er["updated_at"]),
            }
        )

    scored.sort(key=lambda h: h["similarity"], reverse=True)
    lim = max(1, min(25, int(limit)))
    return {
        "query": clean_q or canon_query_smi,
        "canonical_smiles": canon_query_smi or None,
        "model": EMBEDDING_GEMINI_MODEL,
        "dimensions": EMBED_DIMENSIONS,
        "total_indexed": len(emb_rows),
        "hits": scored[:lim],
    }
