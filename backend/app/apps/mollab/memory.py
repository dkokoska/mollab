import base64
import io
import json
import math
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem, DataStructs
from rdkit.Chem import Draw

from ...core.database import get_connection
from ...core.llm import (
    EMBEDDING_GEMINI_MODEL,
    call_gemini_embed,
    call_ollama_embed,
    call_ollama_embed_batch,
    get_active_embedding_config,
    require_gemini_key,
)
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs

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


def _active_embed_context(require_auth: bool = False) -> Dict[str, Any]:
    core_conn = get_connection()
    try:
        cfg = get_active_embedding_config(core_conn)
        provider = cfg["provider"]
        api_key = ""
        if provider == "gemini":
            model_id = EMBEDDING_GEMINI_MODEL
            if require_auth:
                api_key = require_gemini_key(core_conn)
        else:
            model_id = f"ollama:{cfg['local_model']}"
        return {
            "provider": provider,
            "model_id": model_id,
            "local_base_url": cfg["local_base_url"],
            "local_model": cfg["local_model"],
            "api_key": api_key,
        }
    finally:
        core_conn.close()


def _embed_payload(ctx: Dict[str, Any], text: str, b64_png: Optional[str] = None) -> List[float]:
    if ctx["provider"] == "ollama":
        return call_ollama_embed(
            text=text,
            model=ctx["local_model"],
            base_url=ctx["local_base_url"],
            dimensions=EMBED_DIMENSIONS,
        )
    parts: List[Dict[str, Any]] = [{"text": text}]
    if b64_png:
        parts.append({"inlineData": {"mimeType": "image/png", "data": b64_png}})
    return call_gemini_embed(
        ctx["api_key"],
        parts,
        model=EMBEDDING_GEMINI_MODEL,
        output_dimensionality=EMBED_DIMENSIONS,
    )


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
    model_name: str = EMBEDDING_GEMINI_MODEL,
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
            model_name,
            len(vector),
            json.dumps(vector),
            updated_at,
        ),
    )


def index_compound_embedding(conn: sqlite3.Connection, row: sqlite3.Row, ctx_or_key: Any) -> bool:
    ctx = (
        ctx_or_key
        if isinstance(ctx_or_key, dict)
        else {
            "provider": "gemini",
            "model_id": EMBEDDING_GEMINI_MODEL,
            "api_key": str(ctx_or_key or ""),
        }
    )
    text = _build_compound_embedding_text(row)
    b64_png = (
        _render_compound_png_b64(str(row["canonical_smiles"]))
        if ctx["provider"] == "gemini"
        else None
    )
    vec = _embed_payload(ctx, text, b64_png=b64_png)
    snippet = (
        f"MW={row['mw']}, cLogP={row['clogp']}, TPSA={row['tpsa']}, QED={row['qed']}"
        + (f" · {row['notes'][:140]}" if row["notes"] else "")
    )
    meta = {
        "compound_id": int(row["id"]),
        "project_id": int(row["project_id"]),
        "project_name": str(row["project_name"]) if "project_name" in row.keys() else "",
        "multimodal_png": bool(b64_png),
        "provider": ctx["provider"],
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
        model_name=ctx["model_id"],
    )
    return True


def index_deep_research_embedding(conn: sqlite3.Connection, row: sqlite3.Row, ctx_or_key: Any) -> bool:
    ctx = (
        ctx_or_key
        if isinstance(ctx_or_key, dict)
        else {
            "provider": "gemini",
            "model_id": EMBEDDING_GEMINI_MODEL,
            "api_key": str(ctx_or_key or ""),
        }
    )
    report = str(row["report_markdown"] or "").strip()
    if not report:
        return False
    text = (
        f"Deep Research Dossier: {row['query']}\n"
        + (f"Candidate SMILES: {row['canonical_smiles']}\n" if row["canonical_smiles"] else "")
        + report[:6500]
    )
    vec = _embed_payload(ctx, text, b64_png=None)
    meta = {
        "job_id": int(row["id"]),
        "agent": str(row["agent"]),
        "interaction_id": str(row["interaction_id"]),
        "provider": ctx["provider"],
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
        model_name=ctx["model_id"],
    )
    return True


def index_notebook_embedding(conn: sqlite3.Connection, row: sqlite3.Row, ctx: Dict[str, Any]) -> bool:
    content = str(row["content"] or "").strip()
    title = str(row["title"] or "").strip()
    if not content and not title:
        return False
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except Exception:
        tags = []
    text = (
        f"Lab Notebook Entry: {title}\n"
        f"Category: {row['category']} | Status: {row['status']}\n"
        + (f"Active Compound: {row['active_name']} ({row['active_smiles']})\n" if row["active_name"] or row["active_smiles"] else "")
        + (f"Tags: {', '.join(str(t) for t in tags)}\n" if tags else "")
        + content[:4500]
    ).strip()
    vec = _embed_payload(ctx, text, b64_png=None)
    meta = {
        "entry_id": int(row["id"]),
        "category": str(row["category"] or ""),
        "status": str(row["status"] or ""),
        "project_id": int(row["project_id"]) if row["project_id"] is not None else None,
        "provider": ctx["provider"],
    }
    _upsert_embedding(
        conn,
        entity_type="notebook_entry",
        entity_id=str(row["id"]),
        title=title or f"Note #{row['id']}",
        canonical_smiles=str(row["active_smiles"] or ""),
        snippet=content[:260].replace("\n", " "),
        metadata=meta,
        vector=vec,
        updated_at=str(row["updated_at"]),
        model_name=ctx["model_id"],
    )
    return True


def get_memory_status(conn: sqlite3.Connection) -> Dict[str, Any]:
    ctx = _active_embed_context(require_auth=False)
    active_model = ctx["model_id"]

    total_cmpds = int(conn.execute("SELECT COUNT(*) FROM mollab_compounds").fetchone()[0])
    idx_cmpds = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_embeddings WHERE entity_type = 'compound' AND model = ?",
            (active_model,),
        ).fetchone()[0]
    )
    total_reps = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_deep_research_jobs WHERE status = 'completed' AND report_markdown != ''"
        ).fetchone()[0]
    )
    idx_reps = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_embeddings WHERE entity_type = 'deep_research' AND model = ?",
            (active_model,),
        ).fetchone()[0]
    )
    try:
        total_notes = int(conn.execute("SELECT COUNT(*) FROM mollab_notebook_entries").fetchone()[0])
    except sqlite3.Error:
        total_notes = 0
    idx_notes = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_embeddings WHERE entity_type = 'notebook_entry' AND model = ?",
            (active_model,),
        ).fetchone()[0]
    )
    stale_count = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_embeddings WHERE model != ?",
            (active_model,),
        ).fetchone()[0]
    )
    return {
        "indexed_compounds": idx_cmpds,
        "total_compounds": total_cmpds,
        "indexed_reports": idx_reps,
        "total_reports": total_reps,
        "indexed_notes": idx_notes,
        "total_notes": total_notes,
        "provider": ctx["provider"],
        "model": active_model,
        "dimensions": EMBED_DIMENSIONS,
        "stale_model_count": stale_count,
        "needs_reindex": stale_count > 0,
    }


def index_all_lab_memory(
    conn: sqlite3.Connection,
    force: bool = False,
    limit: int = 100,
) -> Dict[str, Any]:
    ctx = _active_embed_context(require_auth=True)
    active_model = ctx["model_id"]

    if force:
        conn.execute("DELETE FROM mollab_embeddings WHERE model != ?", (active_model,))

    existing: Dict[Tuple[str, str], Tuple[str, str]] = {}
    if not force:
        for r in conn.execute("SELECT entity_type, entity_id, updated_at, model FROM mollab_embeddings").fetchall():
            existing[(str(r["entity_type"]), str(r["entity_id"]))] = (str(r["updated_at"]), str(r["model"]))

    indexed_cmpds = 0
    indexed_reps = 0
    indexed_notes = 0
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
        prev = existing.get(key)
        if not force and prev and prev[0] == str(row["updated_at"]) and prev[1] == active_model:
            skipped += 1
            continue
        try:
            if index_compound_embedding(conn, row, ctx):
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
        prev = existing.get(key)
        if not force and prev and prev[0] == str(row["updated_at"]) and prev[1] == active_model:
            skipped += 1
            continue
        try:
            if index_deep_research_embedding(conn, row, ctx):
                indexed_reps += 1
        except Exception as exc:
            errors.append(f"Report #{row['id']}: {exc}")

    try:
        note_rows = conn.execute(
            """
            SELECT * FROM mollab_notebook_entries
            ORDER BY updated_at DESC
            LIMIT 60
            """
        ).fetchall()
    except sqlite3.Error:
        note_rows = []
    for row in note_rows:
        key = ("notebook_entry", str(row["id"]))
        prev = existing.get(key)
        if not force and prev and prev[0] == str(row["updated_at"]) and prev[1] == active_model:
            skipped += 1
            continue
        try:
            if index_notebook_embedding(conn, row, ctx):
                indexed_notes += 1
        except Exception as exc:
            errors.append(f"Note #{row['id']}: {exc}")

    conn.commit()
    st = get_memory_status(conn)
    return {
        **st,
        "newly_indexed_compounds": indexed_cmpds,
        "newly_indexed_reports": indexed_reps,
        "newly_indexed_notes": indexed_notes,
        "skipped_up_to_date": skipped,
        "errors": errors[:8],
    }


def search_lab_memory(
    conn: sqlite3.Connection,
    query: str,
    smiles: Optional[str] = None,
    limit: int = 8,
    auto_index: bool = True,
    mode: str = "semantic",
    entity_types: Optional[List[str]] = None,
    project_id: Optional[int] = None,
) -> Dict[str, Any]:
    clean_q = (query or "").strip()
    clean_smi = (smiles or "").strip()
    clean_mode = (mode or "semantic").strip().lower()
    if clean_mode not in ("semantic", "scaffold_hop"):
        clean_mode = "semantic"
    allowed_types = {
        str(t).strip().lower() for t in (entity_types or []) if str(t).strip()
    }

    if not clean_q and not clean_smi:
        raise ValueError("Provide a semantic search query or a SMILES structure.")

    ctx = _active_embed_context(require_auth=True)
    active_model = ctx["model_id"]

    if auto_index:
        index_all_lab_memory(conn, force=False, limit=30)

    # Resolve anchor molecule (explicit smiles, or query if query parses cleanly as a SMILES)
    anchor_smi_candidate = clean_smi
    if not anchor_smi_candidate and clean_q and (" " not in clean_q):
        if Chem.MolFromSmiles(clean_q) is not None:
            anchor_smi_candidate = clean_q

    q_desc = clean_q
    canon_query_smi = ""
    q_fp = None
    b64_png: Optional[str] = None

    if anchor_smi_candidate:
        try:
            prof = compute_full_rdkit_profile(anchor_smi_candidate)
            prof.pop("mol", None)
            canon_query_smi = prof["canonical_smiles"]
            q_mol = Chem.MolFromSmiles(canon_query_smi)
            if q_mol is not None:
                q_fp, _ = compute_morgan_and_maccs(q_mol)
            d = prof["descriptors"]
            q_desc = (
                (f"{clean_q}\n" if clean_q and clean_q != anchor_smi_candidate else "")
                + f"Query Molecule SMILES: {canon_query_smi} | MW={d['mw']}, cLogP={d['clogp']}, TPSA={d['tpsa']}, QED={d['qed']}"
            )
            if ctx["provider"] == "gemini":
                b64_png = _render_compound_png_b64(canon_query_smi)
        except ValueError:
            pass

    if clean_mode == "scaffold_hop" and q_fp is None:
        raise ValueError("Bio Scaffold-Hop mode requires a valid anchor SMILES structure.")

    q_vec = _embed_payload(ctx, q_desc or clean_smi, b64_png=b64_png)

    # Strictly filter to the active embedding model vector space so spaces never mix
    emb_rows = conn.execute(
        "SELECT * FROM mollab_embeddings WHERE model = ?",
        (active_model,),
    ).fetchall()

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
        hit_smi = str(er["canonical_smiles"] or "")

        if allowed_types and etype.lower() not in allowed_types:
            continue
        if project_id is not None:
            meta_pid = meta.get("project_id")
            if meta_pid is None or int(meta_pid) != int(project_id):
                continue

        chem_tanimoto: Optional[float] = None
        hop_score: Optional[float] = None
        hop_badge = ""

        if q_fp is not None and etype == "compound" and hit_smi:
            h_mol = Chem.MolFromSmiles(hit_smi)
            if h_mol is not None:
                h_fp, _ = compute_morgan_and_maccs(h_mol)
                tani = float(DataStructs.TanimotoSimilarity(q_fp, h_fp))
                chem_tanimoto = round(tani, 4)
                hop_score = round(max(0.0, sim) * (1.0 - tani), 4)
                if hit_smi == canon_query_smi or tani >= 0.98:
                    hop_badge = "Same Structure"
                elif sim >= 0.55 and tani <= 0.35:
                    hop_badge = "Scaffold Hop"
                elif tani >= 0.50:
                    hop_badge = "Close Analog"
                elif sim >= 0.50:
                    hop_badge = "Bio-Related"

        if clean_mode == "scaffold_hop":
            if etype != "compound" or not hit_smi:
                continue
            if hit_smi == canon_query_smi or (chem_tanimoto is not None and chem_tanimoto >= 0.98):
                continue

        scored.append(
            {
                "entity_type": etype,
                "entity_id": eid,
                "title": str(er["title"]),
                "canonical_smiles": hit_smi,
                "similarity": round(sim, 4),
                "chem_tanimoto": chem_tanimoto,
                "scaffold_hop_score": hop_score,
                "hop_badge": hop_badge,
                "snippet": str(er["snippet"] or ""),
                "svg": svg_by_id.get(eid, "") if etype == "compound" else "",
                "metadata": meta,
                "updated_at": str(er["updated_at"]),
            }
        )

    if clean_mode == "scaffold_hop":
        scored.sort(
            key=lambda h: (h.get("scaffold_hop_score") or 0.0, h["similarity"]),
            reverse=True,
        )
    else:
        scored.sort(key=lambda h: h["similarity"], reverse=True)

    lim = max(1, min(25, int(limit)))
    return {
        "query": clean_q or canon_query_smi,
        "canonical_smiles": canon_query_smi or None,
        "provider": ctx["provider"],
        "model": active_model,
        "mode": clean_mode,
        "dimensions": EMBED_DIMENSIONS,
        "total_indexed": len(emb_rows),
        "hits": scored[:lim],
    }


def rerank_literature_papers(
    query: str,
    papers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Semantically rerank fetched PubMed/OpenAlex papers using the active biomedical embedding model."""
    clean_q = (query or "").strip()
    if not clean_q:
        raise ValueError("Enter a rerank query or focus topic.")
    items = (papers or [])[:30]
    if not items:
        raise ValueError("Provide at least one literature paper to rerank.")

    ctx = _active_embed_context(require_auth=True)
    paper_texts: List[str] = []
    for p in items:
        venue = str(p.get("venue") or "").strip()
        year = str(p.get("year") or "").strip()
        authors = str(p.get("authors") or "").strip()
        meta_bits = []
        if venue and year:
            meta_bits.append(f"{venue} ({year})")
        elif venue:
            meta_bits.append(venue)
        elif year:
            meta_bits.append(year)
        if authors:
            meta_bits.append(authors)
        p_text = "\n".join(
            part
            for part in [
                str(p.get("title") or "").strip(),
                " — ".join(meta_bits),
                str(p.get("snippet") or "").strip()[:500],
            ]
            if part
        ) or str(p.get("paper_id") or "")
        paper_texts.append(p_text)

    if ctx["provider"] == "ollama":
        vecs = call_ollama_embed_batch(
            [clean_q, *paper_texts],
            model=ctx["local_model"],
            base_url=ctx["local_base_url"],
            dimensions=EMBED_DIMENSIONS,
        )
        q_vec = vecs[0]
        doc_vecs = vecs[1:]
    else:
        q_vec = _embed_payload(ctx, clean_q)
        doc_vecs = [_embed_payload(ctx, t) for t in paper_texts]

    scores = []
    for p, dv in zip(items, doc_vecs):
        scores.append(
            {
                "paper_id": str(p.get("paper_id") or ""),
                "semantic_score": round(_cosine_similarity(q_vec, dv), 4),
            }
        )
    scores.sort(key=lambda item: item["semantic_score"], reverse=True)

    return {
        "query": clean_q,
        "provider": ctx["provider"],
        "model": ctx["model_id"],
        "dimensions": EMBED_DIMENSIONS,
        "scores": scores,
    }
