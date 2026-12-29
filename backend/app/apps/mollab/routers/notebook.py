from datetime import datetime, timezone
import json
import re
import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from rdkit.Chem import Crippen, Descriptors, QED, rdMolDescriptors

from ..chem import render_svg, standardize_smiles
from ..db import get_mollab_connection
from ..models import (
    DeleteResultResponse,
    NotebookEntryCreateRequest,
    NotebookEntryRecord,
    NotebookEntryUpdateRequest,
)

router = APIRouter()

_NOTEBOOK_STATUSES = {"draft", "active_hypothesis", "validated", "refuted", "decision"}


def _safe_json(raw: Optional[str], fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _clean_notebook_status(raw: Optional[str]) -> str:
    val = (raw or "draft").strip().lower()
    return val if val in _NOTEBOOK_STATUSES else "draft"


def _is_prehydrated_molecule(item: Dict[str, Any]) -> bool:
    """Return True when stored molecule metadata already contains SVG + canonical SMILES + core descriptors."""
    return bool(
        str(item.get("svg") or "").strip()
        and str(item.get("canonical_smiles") or "").strip()
        and item.get("mw") is not None
        and item.get("clogp") is not None
        and item.get("tpsa") is not None
        and item.get("qed") is not None
    )


_SVG_BAD_BLOCK_RE = re.compile(
    r"<(script|foreignobject|iframe|object|embed)\b[^>]*>.*?</\1\s*>",
    re.IGNORECASE | re.DOTALL,
)
_SVG_BAD_TAG_RE = re.compile(
    r"<(script|foreignobject|iframe|object|embed)\b[^>]*/?>",
    re.IGNORECASE,
)
_SVG_EVENT_ATTR_RE = re.compile(r"\s+on[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", re.IGNORECASE)
_SVG_JS_URI_RE = re.compile(r"(javascript|vbscript|data\s*:\s*text/html)\s*:", re.IGNORECASE)


def _sanitize_svg_fallback(svg: str) -> str:
    cleaned = str(svg or "")
    if not cleaned:
        return ""
    cleaned = _SVG_BAD_BLOCK_RE.sub("", cleaned)
    cleaned = _SVG_BAD_TAG_RE.sub("", cleaned)
    cleaned = _SVG_EVENT_ATTR_RE.sub("", cleaned)
    cleaned = _SVG_JS_URI_RE.sub("", cleaned)
    return cleaned


def _hydrate_notebook_molecules(
    molecules_raw: Optional[List[Dict[str, Any]]],
    active_smiles: str = "",
    active_name: str = "",
    *,
    trust_cached_svg: bool = False,
) -> List[Dict[str, Any]]:
    """Standardize attached molecules and compute 2D dark-ready SVGs + RDKit snapshots."""
    seed_items: List[Dict[str, Any]] = []
    if molecules_raw:
        for item in molecules_raw[:8]:
            if isinstance(item, dict) and (item.get("smiles") or "").strip():
                seed_items.append(item)
    elif (active_smiles or "").strip():
        seed_items.append(
            {
                "smiles": active_smiles.strip(),
                "name": (active_name or "").strip() or active_smiles.strip()[:24],
                "role": "Lead",
            }
        )

    hydrated: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()
    for item in seed_items:
        raw_smi = str(item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        role = str(item.get("role") or "Lead").strip() or "Lead"
        label = str(item.get("name") or "").strip()

        # Fast-path for already hydrated DB snapshots: skip RDKit parsing and SVG rendering.
        if trust_cached_svg and _is_prehydrated_molecule(item):
            canonical = str(item.get("canonical_smiles") or raw_smi).strip()
            dedup_key = f"{role}:{canonical}"
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            hydrated.append(
                {
                    "smiles": raw_smi,
                    "name": label or canonical[:24],
                    "role": role,
                    "canonical_smiles": canonical,
                    "svg": _sanitize_svg_fallback(str(item.get("svg") or "")),
                    "formula": str(item.get("formula") or ""),
                    "mw": item.get("mw"),
                    "clogp": item.get("clogp"),
                    "tpsa": item.get("tpsa"),
                    "qed": item.get("qed"),
                }
            )
            continue

        try:
            mol, canonical, _, formula = standardize_smiles(raw_smi)
            dedup_key = f"{role}:{canonical}"
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            svg = _sanitize_svg_fallback(str(item.get("svg") or "")) if trust_cached_svg else ""
            if not svg:
                svg = render_svg(mol, width=220, height=130)
            mw_val = item.get("mw") if item.get("mw") is not None else round(float(Descriptors.MolWt(mol)), 1)
            clogp_val = item.get("clogp") if item.get("clogp") is not None else round(float(Crippen.MolLogP(mol)), 2)
            tpsa_val = item.get("tpsa") if item.get("tpsa") is not None else round(float(rdMolDescriptors.CalcTPSA(mol)), 1)
            qed_val = item.get("qed") if item.get("qed") is not None else round(float(QED.qed(mol)), 2)
            hydrated.append(
                {
                    "smiles": raw_smi,
                    "name": label or canonical[:24],
                    "role": role,
                    "canonical_smiles": canonical,
                    "svg": svg,
                    "formula": str(item.get("formula") or formula),
                    "mw": mw_val,
                    "clogp": clogp_val,
                    "tpsa": tpsa_val,
                    "qed": qed_val,
                }
            )
        except Exception:
            if f"{role}:{raw_smi}" in seen_keys:
                continue
            seen_keys.add(f"{role}:{raw_smi}")
            hydrated.append(
                {
                    "smiles": raw_smi,
                    "name": label or raw_smi[:24],
                    "role": role,
                    "canonical_smiles": raw_smi,
                    "svg": "",
                    "formula": "",
                    "mw": None,
                    "clogp": None,
                    "tpsa": None,
                    "qed": None,
                }
            )
    return hydrated


def _normalize_notebook_metrics(metrics_raw: Optional[List[Dict[str, Any]]]) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for item in (metrics_raw or [])[:8]:
        if not isinstance(item, dict):
            continue
        lbl = str(item.get("label") or "").strip()
        val = str(item.get("value") or "").strip()
        if not lbl or not val:
            continue
        tone = str(item.get("tone") or "slate").strip().lower()
        if tone not in ("emerald", "amber", "rose", "cyan", "slate"):
            tone = "slate"
        out.append({"label": lbl[:36], "value": val[:48], "tone": tone})
    return out


def _row_to_notebook_entry(row: sqlite3.Row) -> Dict[str, Any]:
    tags_raw = _safe_json(row["tags_json"], [])
    tags = [str(t) for t in tags_raw if str(t).strip()] if isinstance(tags_raw, list) else []
    row_keys = set(row.keys())
    raw_status = str(row["status"]) if "status" in row_keys else "draft"
    raw_molecules = _safe_json(row["molecules_json"], []) if "molecules_json" in row_keys else []
    raw_metrics = _safe_json(row["metrics_json"], []) if "metrics_json" in row_keys else []
    active_smi = str(row["active_smiles"])
    active_nm = str(row["active_name"])
    molecules = _hydrate_notebook_molecules(
        raw_molecules if isinstance(raw_molecules, list) else [],
        active_smiles=active_smi,
        active_name=active_nm,
        trust_cached_svg=True,
    )
    metrics = _normalize_notebook_metrics(raw_metrics if isinstance(raw_metrics, list) else [])
    return {
        "id": int(row["id"]),
        "project_id": int(row["project_id"]) if row["project_id"] is not None else None,
        "title": str(row["title"]),
        "category": str(row["category"]),
        "status": _clean_notebook_status(raw_status),
        "prompt": str(row["prompt"]),
        "content": str(row["content"]),
        "active_smiles": active_smi,
        "active_name": active_nm,
        "model": str(row["model"]),
        "tags": tags,
        "molecules": molecules,
        "metrics": metrics,
        "pinned": bool(row["pinned"]),
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


@router.get("/notebook", response_model=List[NotebookEntryRecord])
def list_notebook_entries(
    q: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    project_id: Optional[int] = Query(default=None),
    smiles: Optional[str] = Query(default=None),
    pinned_only: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
):
    conn = get_mollab_connection()
    try:
        clauses: List[str] = []
        params: List[Any] = []
        if q and q.strip():
            like = f"%{q.strip()}%"
            clauses.append(
                "(title LIKE ? OR content LIKE ? OR prompt LIKE ? OR active_name LIKE ? OR active_smiles LIKE ? OR tags_json LIKE ? OR molecules_json LIKE ?)"
            )
            params.extend([like, like, like, like, like, like, like])
        if category and category.strip() and category.strip().lower() != "all":
            clauses.append("category = ?")
            params.append(category.strip())
        if status and status.strip() and status.strip().lower() != "all":
            clauses.append("status = ?")
            params.append(_clean_notebook_status(status))
        if project_id is not None:
            clauses.append("project_id = ?")
            params.append(int(project_id))
        if smiles and smiles.strip():
            clauses.append("(active_smiles = ? OR molecules_json LIKE ?)")
            params.extend([smiles.strip(), f"%{smiles.strip()}%"])
        if pinned_only:
            clauses.append("pinned = 1")
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = conn.execute(
            f"SELECT * FROM mollab_notebook_entries {where_sql} ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT ?",
            [*params, limit],
        ).fetchall()
        return [_row_to_notebook_entry(r) for r in rows]
    finally:
        conn.close()


@router.post("/notebook", response_model=NotebookEntryRecord)
def create_notebook_entry(payload: NotebookEntryCreateRequest):
    title = (payload.title or "").strip()
    content = (payload.content or "").strip()
    if not title or not content:
        raise HTTPException(status_code=400, detail="Notebook entry requires both title and content.")
    now = datetime.now(timezone.utc).isoformat()
    tags = [t.strip() for t in payload.tags if t and t.strip()]
    molecules = _hydrate_notebook_molecules(
        [m.model_dump() for m in payload.molecules],
        active_smiles=(payload.active_smiles or "").strip(),
        active_name=(payload.active_name or "").strip(),
    )
    lead_mol = molecules[0] if molecules else None
    active_smi = (payload.active_smiles or "").strip() or (lead_mol["canonical_smiles"] if lead_mol else "")
    active_nm = (payload.active_name or "").strip() or (lead_mol["name"] if lead_mol else "")
    metrics = _normalize_notebook_metrics([m.model_dump() for m in payload.metrics])
    conn = get_mollab_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO mollab_notebook_entries
                (project_id, title, category, status, prompt, content, active_smiles, active_name, model, tags_json, molecules_json, metrics_json, pinned, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.project_id,
                title,
                (payload.category or "agent_answer").strip() or "agent_answer",
                _clean_notebook_status(payload.status),
                (payload.prompt or "").strip(),
                content,
                active_smi,
                active_nm,
                (payload.model or "").strip(),
                json.dumps(tags),
                json.dumps(molecules),
                json.dumps(metrics),
                1 if payload.pinned else 0,
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM mollab_notebook_entries WHERE id = ?",
            (int(cur.lastrowid),),
        ).fetchone()
        return _row_to_notebook_entry(row)
    finally:
        conn.close()


@router.patch("/notebook/{entry_id}", response_model=NotebookEntryRecord)
def update_notebook_entry(entry_id: int, payload: NotebookEntryUpdateRequest):
    conn = get_mollab_connection()
    try:
        existing = conn.execute(
            "SELECT * FROM mollab_notebook_entries WHERE id = ?",
            (entry_id,),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Notebook entry not found.")
        row_keys = set(existing.keys())
        now = datetime.now(timezone.utc).isoformat()
        next_title = payload.title.strip() if payload.title is not None else str(existing["title"])
        next_content = payload.content.strip() if payload.content is not None else str(existing["content"])
        if not next_title or not next_content:
            raise HTTPException(status_code=400, detail="Title and content cannot be empty.")
        next_category = (
            payload.category.strip() if payload.category is not None else str(existing["category"])
        )
        next_status = (
            _clean_notebook_status(payload.status)
            if payload.status is not None
            else _clean_notebook_status(str(existing["status"]) if "status" in row_keys else "draft")
        )
        next_tags_json = (
            json.dumps([t.strip() for t in payload.tags if t and t.strip()])
            if payload.tags is not None
            else str(existing["tags_json"])
        )
        if payload.molecules is not None:
            hydrated_mols = _hydrate_notebook_molecules(
                [m.model_dump() for m in payload.molecules],
                active_smiles=payload.active_smiles or "",
                active_name=payload.active_name or "",
            )
            next_molecules_json = json.dumps(hydrated_mols)
            next_active_smiles = (
                payload.active_smiles.strip()
                if payload.active_smiles is not None
                else (hydrated_mols[0]["canonical_smiles"] if hydrated_mols else "")
            )
            next_active_name = (
                payload.active_name.strip()
                if payload.active_name is not None
                else (hydrated_mols[0]["name"] if hydrated_mols else "")
            )
        else:
            next_molecules_json = str(existing["molecules_json"]) if "molecules_json" in row_keys else "[]"
            next_active_smiles = (
                payload.active_smiles.strip()
                if payload.active_smiles is not None
                else str(existing["active_smiles"])
            )
            next_active_name = (
                payload.active_name.strip()
                if payload.active_name is not None
                else str(existing["active_name"])
            )
        next_metrics_json = (
            json.dumps(_normalize_notebook_metrics([m.model_dump() for m in payload.metrics]))
            if payload.metrics is not None
            else (str(existing["metrics_json"]) if "metrics_json" in row_keys else "[]")
        )
        next_pinned = (1 if payload.pinned else 0) if payload.pinned is not None else int(existing["pinned"])
        next_project = payload.project_id if payload.project_id is not None else existing["project_id"]
        conn.execute(
            """
            UPDATE mollab_notebook_entries
            SET title = ?, content = ?, category = ?, status = ?, active_smiles = ?, active_name = ?,
                tags_json = ?, molecules_json = ?, metrics_json = ?, pinned = ?, project_id = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                next_title,
                next_content,
                next_category,
                next_status,
                next_active_smiles,
                next_active_name,
                next_tags_json,
                next_molecules_json,
                next_metrics_json,
                next_pinned,
                next_project,
                now,
                entry_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM mollab_notebook_entries WHERE id = ?", (entry_id,)).fetchone()
        return _row_to_notebook_entry(row)
    finally:
        conn.close()


@router.delete("/notebook/{entry_id}", response_model=DeleteResultResponse)
def delete_notebook_entry(entry_id: int):
    conn = get_mollab_connection()
    try:
        cur = conn.execute("DELETE FROM mollab_notebook_entries WHERE id = ?", (entry_id,))
        conn.commit()
        return {"deleted": cur.rowcount > 0, "id": entry_id}
    finally:
        conn.close()
