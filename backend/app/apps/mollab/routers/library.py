import csv
import io
import json
import sqlite3
from datetime import (
    datetime,
    timezone,
)
from typing import (
    Any,
    Dict,
    List,
    Optional,
)

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field


from ..admet import predict_admet
from ..quantum import find_xtb_executable
from ..alerts import (
    ALERT_SUITES_META,
    create_custom_alert,
    delete_custom_alert,
    list_custom_alerts,
    screen_molecule_alerts,
    update_custom_alert,
)
from ..assay_feedback import import_wetlab_assay_feedback
from ..chem import (
    compute_full_rdkit_profile,
    morgan_fp_bytes,
    standardize_smiles,
)
from ..custom_datasets import (
    _MAX_UPLOAD_BYTES as _CUSTOM_DS_MAX_UPLOAD_BYTES,
    delete_custom_dataset,
    import_custom_dataset,
    inspect_zenodo_record,
    list_custom_datasets,
    preview_dataset_upload,
    search_custom_dataset,
    sync_catalog_dataset,
    sync_zenodo_dataset,
)
from ..db import (
    MOLLAB_DATA_DIR,
    get_mollab_connection,
    load_cache,
    save_cache,
)
from ..external import _library_signature
from ..memory import (
    get_memory_status,
    index_all_lab_memory,
    search_lab_memory,
)
from ..models import (
    AlertScreenRequest,
    AlertScreenResponse,
    AssayFeedbackImportRequest,
    AssayFeedbackImportResponse,
    CacheClearResponse,
    CacheStatsResponse,
    CachedPanelsResponse,
    CompoundRecord,
    CompoundSaveRequest,
    CompoundUpdateRequest,
    CustomAlertCreateRequest,
    CustomAlertRecord,
    CustomAlertUpdateRequest,
    CustomDatasetPreviewResponse,
    CustomDatasetRecord,
    CustomDatasetSearchRequest,
    CustomDatasetSearchResponse,
    CustomDatasetsListResponse,
    MemoryReindexResponse,
    MemorySearchRequest,
    MemorySearchResponse,
    MemoryStatusResponse,
    ProjectCreateRequest,
    ProjectRecord,
    PublicHarvestImportRequest,
    PublicHarvestImportResponse,
    PublicHarvestPresetsResponse,
    PublicHarvestRequest,
    PublicHarvestResponse,
    StarterDeckItem,
    StarterDeckResponse,
    ZenodoImportRequest,
    ZenodoInspectResponse,
)
from ..pbpk import simulate_pbpk
from ..public_harvest import (
    import_harvested_compounds,
    list_public_harvest_presets,
    run_public_harvest,
)
from ..starter_deck import browse_starter_deck, pick_random_starter

router = APIRouter()


def _row_to_project(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "target_name": row["target_name"],
        "description": row["description"],
        "compound_count": int(row["compound_count"]) if "compound_count" in row.keys() else 0,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }

def _safe_json(raw: Optional[str], fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback

def _row_to_compound(row: sqlite3.Row) -> Dict[str, Any]:
    prof = _safe_json(row["profile_json"], {})
    admet = _safe_json(row["admet_json"], {})
    pbpk_sum = _safe_json(row["pbpk_summary_json"], {})
    exp = _safe_json(row["experimental_json"], {})
    tags = _safe_json(row["tags_json"], [])
    return {
        "id": int(row["id"]),
        "project_id": int(row["project_id"]),
        "project_name": row["project_name"] if "project_name" in row.keys() else "",
        "name": row["name"],
        "smiles": row["smiles"],
        "canonical_smiles": row["canonical_smiles"],
        "inchikey": row["inchikey"],
        "formula": row["formula"],
        "svg": prof.get("svg") or "",
        "mw": row["mw"],
        "clogp": row["clogp"],
        "tpsa": row["tpsa"],
        "qed": row["qed"],
        "sa_score": row["sa_score"],
        "pains_count": int(row["pains_count"] or 0),
        "profile": prof,
        "admet": admet,
        "pbpk_summary": pbpk_sum,
        "experimental": exp,
        "notes": row["notes"] or "",
        "tags": tags if isinstance(tags, list) else [],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }

@router.get("/cached-panels", response_model=CachedPanelsResponse)
def get_cached_panels(smiles: str = Query("")):
    conn = get_mollab_connection()
    try:
        _, canon, _, _ = standardize_smiles(smiles)
        ra_payload: Optional[Dict[str, Any]] = None
        ra_wrap = load_cache(conn, f"ra:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(ra_wrap, dict) and ra_wrap.get("lib_sig") == _library_signature(conn):
            inner = ra_wrap.get("payload")
            if isinstance(inner, dict) and "analogs" in inner:
                ra_payload = {**inner, "cached": True}

        ai_payload: Optional[Dict[str, Any]] = None
        ai_cached = load_cache(conn, f"ai_opt:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(ai_cached, dict) and ai_cached.get("proposals") is not None:
            ai_payload = {**ai_cached, "cached": True}

        metab_payload: Optional[Dict[str, Any]] = None
        metab_cached = load_cache(conn, f"metab:v1:latest:{canon}", ttl_seconds=0)
        if isinstance(metab_cached, dict) and "metabolites" in metab_cached:
            metab_payload = {**metab_cached, "cached": True}

        tx_payload: Optional[Dict[str, Any]] = None
        tx_cached = load_cache(conn, f"txgemma_cons:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(tx_cached, dict) and "comparisons" in tx_cached:
            tx_payload = {**tx_cached, "cached": True}

        cg_payload: Optional[Dict[str, Any]] = None
        cg_cached = load_cache(conn, f"cellgemma:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(cg_cached, dict) and "pathways" in cg_cached:
            cg_payload = {**cg_cached, "cached": True}

        env_payload: Optional[Dict[str, Any]] = None
        env_cached = load_cache(conn, f"env_fate:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(env_cached, dict) and "degradates" in env_cached:
            env_payload = {**env_cached, "cached": True}

        moa_deep_payload: Optional[Dict[str, Any]] = None
        moa_deep_cached = load_cache(conn, f"moa_deep:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(moa_deep_cached, dict) and "ood_novel_moa_score" in moa_deep_cached:
            moa_deep_payload = {**moa_deep_cached, "cached": True}

        qm_ver = "xtb68" if find_xtb_executable() is not None else "eht1"
        qm_payload: Optional[Dict[str, Any]] = None
        for solv_opt in ("water", "gas"):
            qm_cached = load_cache(conn, f"qm:v1:{qm_ver}:{solv_opt}:{canon}", ttl_seconds=0)
            if isinstance(qm_cached, dict) and qm_cached.get("atoms"):
                qm_payload = qm_cached
                break

        return {
            "canonical_smiles": canon,
            "read_across": ra_payload,
            "copilot": ai_payload,
            "metabolites": metab_payload,
            "txgemma": tx_payload,
            "cellgemma": cg_payload,
            "env_fate": env_payload,
            "moa_deep": moa_deep_payload,
            "quantum": qm_payload,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.get("/projects", response_model=List[ProjectRecord])
def list_projects():
    conn = get_mollab_connection()
    try:
        rows = conn.execute(
            """
            SELECT p.*, COUNT(c.id) AS compound_count
            FROM mollab_projects p
            LEFT JOIN mollab_compounds c ON c.project_id = p.id
            GROUP BY p.id
            ORDER BY p.id ASC
            """
        ).fetchall()
        return [_row_to_project(r) for r in rows]
    finally:
        conn.close()

@router.post("/projects", response_model=ProjectRecord)
def create_project(payload: ProjectCreateRequest):
    clean_name = (payload.name or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Project name is required.")
    conn = get_mollab_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        try:
            cur = conn.execute(
                """
                INSERT INTO mollab_projects (name, target_name, description, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (clean_name, payload.target_name.strip(), payload.description.strip(), now, now),
            )
            conn.commit()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=400, detail=f"Project '{clean_name}' already exists.") from exc
        row = conn.execute(
            """
            SELECT p.*, 0 AS compound_count
            FROM mollab_projects p
            WHERE p.id = ?
            """,
            (cur.lastrowid,),
        ).fetchone()
        return _row_to_project(row)
    finally:
        conn.close()

@router.delete("/projects/{project_id}")
def delete_project(project_id: int):
    conn = get_mollab_connection()
    try:
        count_row = conn.execute("SELECT COUNT(*) AS cnt FROM mollab_projects").fetchone()
        if count_row and int(count_row["cnt"]) <= 1:
            raise HTTPException(status_code=400, detail="Cannot delete the last remaining MolLab project.")
        cur = conn.execute("DELETE FROM mollab_projects WHERE id = ?", (project_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Project not found.")
        return {"deleted": True, "id": project_id}
    finally:
        conn.close()

@router.get("/compounds", response_model=List[CompoundRecord])
def list_compounds(project_id: Optional[int] = Query(None), q: str = Query("")):
    conn = get_mollab_connection()
    try:
        sql = """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
        """
        args: List[Any] = []
        clauses: List[str] = []
        if project_id is not None:
            clauses.append("c.project_id = ?")
            args.append(project_id)
        clean_q = (q or "").strip().lower()
        if clean_q:
            clauses.append("(LOWER(c.name) LIKE ? OR LOWER(c.canonical_smiles) LIKE ? OR LOWER(c.notes) LIKE ?)")
            like = f"%{clean_q}%"
            args.extend([like, like, like])
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY c.updated_at DESC, c.id DESC"
        rows = conn.execute(sql, args).fetchall()
        return [_row_to_compound(r) for r in rows]
    finally:
        conn.close()

@router.post("/compounds", response_model=CompoundRecord)
def save_compound(payload: CompoundSaveRequest):
    conn = get_mollab_connection()
    try:
        proj_id = payload.project_id
        if proj_id is None:
            first = conn.execute("SELECT id FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
            proj_id = int(first["id"])
        else:
            exists = conn.execute("SELECT 1 FROM mollab_projects WHERE id = ?", (proj_id,)).fetchone()
            if not exists:
                raise HTTPException(status_code=404, detail="Target project not found.")

        prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
        mol = prof.pop("mol")
        fp_blob = morgan_fp_bytes(mol)
        admet_block = (
            predict_admet(conn, prof["canonical_smiles"], prof, force=False)
            if payload.include_admet
            else {}
        )
        pbpk_res = simulate_pbpk(
            {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0},
            prof,
            admet_block.get("pbpk_priors") if isinstance(admet_block, dict) else None,
        )
        pbpk_nca = pbpk_res["nca"]

        d = prof["descriptors"]
        pains_cnt = sum(1 for a in prof["alerts"] if a["catalog"] == "PAINS")
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO mollab_compounds (
                project_id, name, smiles, canonical_smiles, inchikey, formula,
                mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                profile_json, admet_json, pbpk_summary_json, experimental_json,
                notes, tags_json, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id, canonical_smiles) DO UPDATE SET
                name = excluded.name,
                smiles = excluded.smiles,
                mw = excluded.mw,
                clogp = excluded.clogp,
                tpsa = excluded.tpsa,
                qed = excluded.qed,
                sa_score = excluded.sa_score,
                pains_count = excluded.pains_count,
                morgan_fp = excluded.morgan_fp,
                profile_json = excluded.profile_json,
                admet_json = excluded.admet_json,
                pbpk_summary_json = excluded.pbpk_summary_json,
                experimental_json = CASE WHEN excluded.experimental_json != '{}' THEN excluded.experimental_json ELSE mollab_compounds.experimental_json END,
                notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE mollab_compounds.notes END,
                tags_json = CASE WHEN excluded.tags_json != '[]' THEN excluded.tags_json ELSE mollab_compounds.tags_json END,
                updated_at = excluded.updated_at
            """,
            (
                proj_id,
                prof["name"],
                payload.smiles.strip(),
                prof["canonical_smiles"],
                prof["inchikey"],
                prof["formula"],
                d["mw"],
                d["clogp"],
                d["tpsa"],
                d["qed"],
                d["sa_score"],
                pains_cnt,
                fp_blob,
                json.dumps(prof),
                json.dumps(admet_block),
                json.dumps(pbpk_nca),
                json.dumps(payload.experimental or {}),
                payload.notes.strip(),
                json.dumps(payload.tags or []),
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute(
            """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
            WHERE c.project_id = ? AND c.canonical_smiles = ?
            """,
            (proj_id, prof["canonical_smiles"]),
        ).fetchone()
        return _row_to_compound(row)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.patch("/compounds/{compound_id}", response_model=CompoundRecord)
def update_compound(compound_id: int, payload: CompoundUpdateRequest):
    conn = get_mollab_connection()
    try:
        row = conn.execute("SELECT * FROM mollab_compounds WHERE id = ?", (compound_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Compound not found.")
        fields: List[str] = []
        vals: List[Any] = []
        if payload.name is not None and payload.name.strip():
            fields.append("name = ?")
            vals.append(payload.name.strip())
        if payload.project_id is not None:
            proj_exists = conn.execute(
                "SELECT 1 FROM mollab_projects WHERE id = ?",
                (payload.project_id,),
            ).fetchone()
            if not proj_exists:
                raise HTTPException(status_code=404, detail="Target project not found.")
            fields.append("project_id = ?")
            vals.append(payload.project_id)
        if payload.notes is not None:
            fields.append("notes = ?")
            vals.append(payload.notes)
        if payload.tags is not None:
            fields.append("tags_json = ?")
            vals.append(json.dumps(payload.tags))
        if payload.experimental is not None:
            fields.append("experimental_json = ?")
            vals.append(json.dumps(payload.experimental))
        if fields:
            fields.append("updated_at = ?")
            vals.append(datetime.now(timezone.utc).isoformat())
            vals.append(compound_id)
            try:
                conn.execute(f"UPDATE mollab_compounds SET {', '.join(fields)} WHERE id = ?", vals)
                conn.commit()
            except sqlite3.IntegrityError as exc:
                raise HTTPException(
                    status_code=409,
                    detail="Compound already exists in the target project.",
                ) from exc
        updated = conn.execute(
            """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
            WHERE c.id = ?
            """,
            (compound_id,),
        ).fetchone()
        return _row_to_compound(updated)
    finally:
        conn.close()


class AttachExperimentalRequest(BaseModel):
    project_id: Optional[int] = None
    smiles: str = Field(..., min_length=1)
    name: str = ""
    experimental: Dict[str, Any] = Field(default_factory=dict)
    tags: List[str] = Field(default_factory=list)
    notes: str = ""


@router.post("/compounds/attach-experimental", response_model=CompoundRecord)
def attach_compound_experimental(payload: AttachExperimentalRequest):
    """Merge measured/explored metrics into experimental_json (updating or creating the compound in Project Library)."""
    conn = get_mollab_connection()
    try:
        proj_id = payload.project_id
        if proj_id is None:
            first = conn.execute("SELECT id FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
            if not first:
                raise HTTPException(status_code=404, detail="No projects available.")
            proj_id = int(first["id"])
        else:
            exists = conn.execute("SELECT 1 FROM mollab_projects WHERE id = ?", (proj_id,)).fetchone()
            if not exists:
                raise HTTPException(status_code=404, detail="Target project not found.")

        _, canon, _, formula = standardize_smiles(payload.smiles)
        existing = conn.execute(
            "SELECT * FROM mollab_compounds WHERE project_id = ? AND canonical_smiles = ?",
            (proj_id, canon),
        ).fetchone()
        now = datetime.now(timezone.utc).isoformat()

        if existing:
            cur_exp = _safe_json(existing["experimental_json"], {})
            merged_exp = {**cur_exp, **{k: v for k, v in (payload.experimental or {}).items() if v not in (None, "")}}
            cur_tags = _safe_json(existing["tags_json"], [])
            merged_tags = list(dict.fromkeys([*cur_tags, *[t.strip() for t in (payload.tags or []) if t.strip()]]))
            cur_notes = str(existing["notes"] or "")
            new_notes = cur_notes
            if payload.notes.strip():
                new_notes = f"{cur_notes}\n{payload.notes.strip()}".strip() if cur_notes else payload.notes.strip()
            conn.execute(
                "UPDATE mollab_compounds SET experimental_json = ?, tags_json = ?, notes = ?, updated_at = ? WHERE id = ?",
                (json.dumps(merged_exp), json.dumps(merged_tags), new_notes, now, int(existing["id"])),
            )
            conn.commit()
        else:
            prof = compute_full_rdkit_profile(canon, name=(payload.name or "").strip() or None)
            mol = prof.pop("mol")
            fp_blob = morgan_fp_bytes(mol)
            d = prof["descriptors"]
            pains_cnt = sum(1 for a in prof["alerts"] if a["catalog"] == "PAINS")
            clean_tags = [t.strip() for t in (payload.tags or []) if t.strip()]
            clean_exp = {k: v for k, v in (payload.experimental or {}).items() if v not in (None, "")}
            conn.execute(
                """
                INSERT INTO mollab_compounds (
                    project_id, name, smiles, canonical_smiles, inchikey, formula,
                    mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                    profile_json, admet_json, pbpk_summary_json, experimental_json,
                    notes, tags_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    proj_id,
                    prof["name"] or formula,
                    canon,
                    prof["canonical_smiles"],
                    prof["inchikey"],
                    prof["formula"],
                    d["mw"],
                    d["clogp"],
                    d["tpsa"],
                    d["qed"],
                    d["sa_score"],
                    pains_cnt,
                    fp_blob,
                    json.dumps(prof),
                    "{}",
                    "{}",
                    json.dumps(clean_exp),
                    payload.notes.strip(),
                    json.dumps(clean_tags),
                    now,
                    now,
                ),
            )
            conn.commit()

        updated = conn.execute(
            """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
            WHERE c.project_id = ? AND c.canonical_smiles = ?
            """,
            (proj_id, canon),
        ).fetchone()
        return _row_to_compound(updated)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()

@router.delete("/compounds/{compound_id}")
def delete_compound(compound_id: int):
    conn = get_mollab_connection()
    try:
        cur = conn.execute("DELETE FROM mollab_compounds WHERE id = ?", (compound_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Compound not found.")
        return {"deleted": True, "id": compound_id}
    finally:
        conn.close()

@router.get("/compounds/export.csv")
def export_compounds_csv(project_id: Optional[int] = Query(None)):
    conn = get_mollab_connection()
    try:
        sql = """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
        """
        args: List[Any] = []
        if project_id is not None:
            sql += " WHERE c.project_id = ?"
            args.append(project_id)
        sql += " ORDER BY c.id ASC"
        rows = conn.execute(sql, args).fetchall()

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "id",
                "project",
                "name",
                "canonical_smiles",
                "inchikey",
                "formula",
                "mw",
                "clogp",
                "tpsa",
                "qed",
                "sa_score",
                "pains_count",
                "hia_prob",
                "bbb_prob",
                "herg_prob",
                "dili_prob",
                "pbpk_100mg_cmax_ng_ml",
                "pbpk_100mg_bioavail_pct",
                "notes",
            ]
        )
        for r in rows:
            item = _row_to_compound(r)
            raw_admet = (item["admet"] or {}).get("raw") or {}
            pbpk = item["pbpk_summary"] or {}
            writer.writerow(
                [
                    item["id"],
                    item["project_name"],
                    item["name"],
                    item["canonical_smiles"],
                    item["inchikey"],
                    item["formula"],
                    item["mw"],
                    item["clogp"],
                    item["tpsa"],
                    item["qed"],
                    item["sa_score"],
                    item["pains_count"],
                    raw_admet.get("HIA_Hou"),
                    raw_admet.get("BBB_Martins"),
                    raw_admet.get("hERG"),
                    raw_admet.get("DILI"),
                    pbpk.get("cmax_ng_ml"),
                    pbpk.get("bioavailability_pct"),
                    item["notes"],
                ]
            )

        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="mollab_compounds.csv"'},
        )
    finally:
        conn.close()

@router.get("/memory/status", response_model=MemoryStatusResponse)
def read_memory_status():
    conn = get_mollab_connection()
    try:
        return get_memory_status(conn)
    finally:
        conn.close()

@router.post("/memory/reindex", response_model=MemoryReindexResponse)
def reindex_lab_memory(force: bool = Query(False)):
    conn = get_mollab_connection()
    try:
        return index_all_lab_memory(conn, force=force)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.post("/memory/search", response_model=MemorySearchResponse)
def search_lab_semantic_memory(payload: MemorySearchRequest):
    conn = get_mollab_connection()
    try:
        return search_lab_memory(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            limit=payload.limit,
            auto_index=payload.auto_index,
            mode=payload.mode,
            entity_types=payload.entity_types,
            project_id=payload.project_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.get("/alerts/suites")
def get_alert_suites():
    return {"suites": ALERT_SUITES_META}

@router.post("/alerts/screen", response_model=AlertScreenResponse)
def screen_alerts_endpoint(payload: AlertScreenRequest):
    conn = get_mollab_connection()
    try:
        return screen_molecule_alerts(
            conn,
            smiles=payload.smiles,
            suites=payload.suites,
            domain_profile=payload.domain_profile,
            test_smarts=payload.test_smarts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.get("/alerts/custom", response_model=List[CustomAlertRecord])
def get_custom_alerts():
    conn = get_mollab_connection()
    try:
        return list_custom_alerts(conn)
    finally:
        conn.close()

@router.post("/alerts/custom", response_model=CustomAlertRecord)
def add_custom_alert(payload: CustomAlertCreateRequest):
    conn = get_mollab_connection()
    try:
        return create_custom_alert(conn, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.patch("/alerts/custom/{alert_id}", response_model=CustomAlertRecord)
def edit_custom_alert(alert_id: int, payload: CustomAlertUpdateRequest):
    conn = get_mollab_connection()
    try:
        return update_custom_alert(conn, alert_id, payload.model_dump(exclude_unset=True))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.delete("/alerts/custom/{alert_id}")
def remove_custom_alert(alert_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_custom_alert(conn, alert_id), "id": alert_id}
    finally:
        conn.close()

_CACHE_CATEGORY_SPECS = [
    ("admet", "ADMET-AI Predictions", ("admet:",)),
    ("quantum", "Quantum & 3D ESP (GFN2-xTB)", ("qm:",)),
    ("spectra", "Spectroscopy & Quantum IR (GFN2-xTB)", ("spec_ir:", "spec_full:")),
    ("physorg", "3D Physical Organic (Orbitals & Torsion)", ("physorg_orb:", "physorg_torsion:")),
    ("docking", "3D Docking, 3D-CNN, MD & TSR Scans", ("dock:", "dock_tsr:", "md_stab:", "pocket:", "pharma:")),
    ("moa", "ML / 3D MoA, USRCAT & SMILES Index", ("moa_deep:", "moa_usrcat_ref_index:", "moa_smi:")),
    ("read_across", "Read-Across, Triage & Lead Lab", ("ra:", "ai_opt:", "dec_triage:", "copilot:", "metab:", "lead_opt:", "retro:")),
    ("resolve", "PubChem / ChEMBL / OPSIN & Harvest", ("resolve:", "opsin:", "chembl_selectivity:", "chembl_sim:", "synonyms:", "public_harvest:", "structsearch:")),
    ("ocr", "Structure OCR (MolScribe / Vision)", ("ocr:",)),
    ("ghs", "PubChem GHS Hazards", ("ghs:",)),
    ("literature", "PubMed / OpenAlex / Dossiers", ("pubmed:", "openalex:", "lit_dossier:", "pulse:")),
    ("gpu", "TxGemma & CellGemma", ("txgemma:", "txgemma_cons:", "cellgemma:")),
    ("env_fate", "Environmental Fate & Degradates", ("env_fate:",)),
    ("gis", "GIS Field Trial Telemetry (SoilGrids & Open-Meteo)", ("gis_site:",)),
    ("kinome", "AlphaFold Kinome Signaling (AFDB)", ("af_kinome:",)),
    ("oecd", "OECD QSAR Toolbox Cache", ("oecd:",)),
]

def _classify_cache_key(key: str) -> str:
    low = (key or "").lower()
    for cat, _, prefixes in _CACHE_CATEGORY_SPECS:
        if any(low.startswith(p) for p in prefixes):
            return cat
    return "other"

@router.get("/cache/stats", response_model=CacheStatsResponse)
def get_cache_stats():
    from pathlib import Path

    conn = get_mollab_connection()
    try:
        db_file = str(conn.execute("PRAGMA database_list").fetchone()[2] or "")
        size_kb = 0.0
        if db_file and db_file != ":memory:":
            p = Path(db_file)
            if p.exists():
                size_kb = round(p.stat().st_size / 1024.0, 1)

        counts_by_cat: Dict[str, int] = {c: 0 for c, _, _ in _CACHE_CATEGORY_SPECS}
        counts_by_cat["other"] = 0
        total_entries = 0
        for row in conn.execute("SELECT cache_key FROM mollab_cache").fetchall():
            total_entries += 1
            cat = _classify_cache_key(str(row["cache_key"]))
            counts_by_cat[cat] = counts_by_cat.get(cat, 0) + 1

        categories = [
            {"category": cat, "label": label, "count": counts_by_cat.get(cat, 0)}
            for cat, label, _ in _CACHE_CATEGORY_SPECS
        ]
        if counts_by_cat["other"] > 0:
            categories.append({"category": "other", "label": "Other Cached Payloads", "count": counts_by_cat["other"]})

        table_counts: Dict[str, int] = {}
        for tbl in (
            "mollab_projects",
            "mollab_compounds",
            "mollab_notebook_entries",
            "mollab_agent_threads",
            "mollab_doc2mol_extractions",
            "mollab_discovery_runs",
            "mollab_qsar_models",
            "mollab_custom_alerts",
            "mollab_apistox",
            "mollab_efsa_hazards",
            "mollab_ecotox",
            "mollab_agro_moa",
            "mollab_custom_datasets",
            "mollab_iuclid_dossiers",
            "mollab_iuclid_studies",
        ):
            try:
                table_counts[tbl] = int(conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
            except sqlite3.Error:
                table_counts[tbl] = 0

        data_root = Path(MOLLAB_DATA_DIR)
        pdb_dir = data_root / "pdb_cache"
        pdb_files = [f for f in pdb_dir.glob("*") if f.is_file() and f.suffix.lower() in (".pdb", ".cif")] if pdb_dir.exists() else []
        pdb_mb = round(sum(f.stat().st_size for f in pdb_files) / (1024.0 * 1024.0), 2)

        tts_dir = data_root / "tts_cache"
        tts_files = [f for f in tts_dir.glob("*.wav") if f.is_file()] if tts_dir.exists() else []
        tts_mb = round(sum(f.stat().st_size for f in tts_files) / (1024.0 * 1024.0), 2)

        from ..structure_ocr import find_molscribe_checkpoint

        ms_ckpt = find_molscribe_checkpoint()
        ms_mb = 0.0
        if ms_ckpt and ms_ckpt.exists():
            try:
                ms_mb = round(ms_ckpt.stat().st_size / (1024.0 * 1024.0), 1)
            except OSError:
                pass

        xtb_exe = find_xtb_executable()
        xtb_mb = 0.0
        if xtb_exe:
            try:
                xp = Path(xtb_exe)
                if xp.exists():
                    xtb_mb = round(xp.stat().st_size / (1024.0 * 1024.0), 1)
            except OSError:
                pass

        disk_caches = [
            {
                "id": "pdb_cache",
                "label": "RCSB PDB / mmCIF Pocket Cache",
                "status": "Active" if pdb_files else "Empty",
                "detail": f"{len(pdb_files)} crystal structure file(s) · {pdb_mb:.2f} MB",
                "count": len(pdb_files),
                "size_mb": pdb_mb,
            },
            {
                "id": "tts_cache",
                "label": "Studio Voice WAV Cache",
                "status": "Active" if tts_files else "Empty",
                "detail": f"{len(tts_files)} narrated audio clip(s) · {tts_mb:.2f} MB",
                "count": len(tts_files),
                "size_mb": tts_mb,
            },
            {
                "id": "xtb_bin",
                "label": "GFN2-xTB Quantum Binary",
                "status": "Ready" if xtb_exe else "EHT-QM Fallback",
                "detail": f"v6.8.0 local binary ({xtb_mb:.1f} MB)" if xtb_exe else "Using RDKit Extended Hückel fallback",
                "count": 1 if xtb_exe else 0,
                "size_mb": xtb_mb,
            },
            {
                "id": "molscribe_cache",
                "label": "MolScribe OCR Checkpoint Cache",
                "status": "Ready" if ms_ckpt else "On-Demand / Vision",
                "detail": f"{ms_ckpt.name} ({ms_mb:.1f} MB)" if ms_ckpt else "Downloads Swin-Base weights (~420 MB) when .molscribe_venv runs",
                "count": 1 if ms_ckpt else 0,
                "size_mb": ms_mb,
            },
        ]

        return {
            "db_path": db_file,
            "db_size_kb": size_kb,
            "total_cache_entries": total_entries,
            "categories": categories,
            "table_counts": table_counts,
            "disk_caches": disk_caches,
        }
    finally:
        conn.close()

@router.delete("/cache", response_model=CacheClearResponse)
def clear_cache_entries(category: str = Query("all")):
    clean_cat = (category or "all").strip().lower()
    valid_cats = {c for c, _, _ in _CACHE_CATEGORY_SPECS} | {"all", "other"}
    if clean_cat not in valid_cats:
        raise HTTPException(status_code=400, detail=f"Unknown cache category '{clean_cat}'.")

    conn = get_mollab_connection()
    try:
        if clean_cat == "all":
            cur = conn.execute("DELETE FROM mollab_cache")
            deleted = int(cur.rowcount)
        else:
            keys_to_delete = [
                row["cache_key"]
                for row in conn.execute("SELECT cache_key FROM mollab_cache").fetchall()
                if _classify_cache_key(str(row["cache_key"])) == clean_cat
            ]
            deleted = 0
            for k in keys_to_delete:
                cur = conn.execute("DELETE FROM mollab_cache WHERE cache_key = ?", (k,))
                deleted += int(cur.rowcount)
        conn.commit()
        remaining = int(conn.execute("SELECT COUNT(*) FROM mollab_cache").fetchone()[0])
        return {
            "category": clean_cat,
            "deleted_count": deleted,
            "remaining_count": remaining,
        }
    finally:
        conn.close()

@router.get("/custom-datasets", response_model=CustomDatasetsListResponse)
def list_custom_datasets_endpoint():
    conn = get_mollab_connection()
    try:
        return list_custom_datasets(conn)
    finally:
        conn.close()

@router.post("/custom-datasets/preview", response_model=CustomDatasetPreviewResponse)
async def preview_custom_dataset_endpoint(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    filename: str = Form(""),
):
    file_bytes: Optional[bytes] = None
    eff_name = filename
    if file is not None and file.filename:
        file_bytes = await file.read(_CUSTOM_DS_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _CUSTOM_DS_MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Dataset exceeds 150 MB direct upload limit.")
        eff_name = file.filename
    try:
        return await run_in_threadpool(
            preview_dataset_upload,
            file_bytes=file_bytes,
            filename=eff_name,
            raw_text=raw_text,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/custom-datasets/import", response_model=CustomDatasetRecord)
async def import_custom_dataset_endpoint(
    file: Optional[UploadFile] = File(None),
    name: str = Form(...),
    slug: str = Form(""),
    kind: str = Form("auto"),
    doi: str = Form(""),
    paper_doi: str = Form(""),
    license_str: str = Form(""),
    description: str = Form(""),
    smiles_col: str = Form(""),
    name_col: str = Form(""),
    target_col: str = Form(""),
    target_units: str = Form(""),
    include_descriptors: bool = Form(True),
    max_rows: int = Form(50000),
    raw_text: str = Form(""),
    filename: str = Form(""),
):
    file_bytes: Optional[bytes] = None
    eff_name = filename
    if file is not None and file.filename:
        file_bytes = await file.read(_CUSTOM_DS_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _CUSTOM_DS_MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Dataset exceeds 150 MB direct upload limit.")
        eff_name = file.filename

    def _worker():
        conn = get_mollab_connection()
        try:
            return import_custom_dataset(
                conn,
                file_bytes=file_bytes,
                filename=eff_name,
                raw_text=raw_text,
                name=name,
                slug=slug,
                kind=kind,
                doi=doi,
                paper_doi=paper_doi,
                license_str=license_str,
                description=description,
                smiles_col=smiles_col,
                name_col=name_col,
                target_col=target_col,
                target_units=target_units,
                include_descriptors=include_descriptors,
                max_rows=max_rows,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/custom-datasets/zenodo/inspect", response_model=ZenodoInspectResponse)
async def inspect_zenodo_endpoint(record: str = Query(...)):
    try:
        return await run_in_threadpool(inspect_zenodo_record, record)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/custom-datasets/zenodo/import", response_model=CustomDatasetRecord)
async def import_zenodo_endpoint(payload: ZenodoImportRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return sync_zenodo_dataset(
                conn,
                record_or_doi=payload.record_or_doi,
                filename=payload.filename,
                name=payload.name,
                slug=payload.slug,
                kind=payload.kind,
                smiles_col=payload.smiles_col,
                name_col=payload.name_col,
                target_col=payload.target_col,
                paper_doi=payload.paper_doi,
                max_rows=payload.max_rows,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/custom-datasets/catalog/{catalog_key}/sync", response_model=CustomDatasetRecord)
async def sync_catalog_dataset_endpoint(catalog_key: str):
    def _worker():
        conn = get_mollab_connection()
        try:
            return sync_catalog_dataset(conn, catalog_key)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/custom-datasets/{dataset_id}/search", response_model=CustomDatasetSearchResponse)
async def search_custom_dataset_endpoint(dataset_id: int, payload: CustomDatasetSearchRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return search_custom_dataset(
                conn,
                dataset_id=dataset_id,
                query_smiles=payload.query_smiles,
                mode=payload.mode,
                top_k=payload.top_k,
                render_svg=True,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.delete("/custom-datasets/{dataset_id}")
def delete_custom_dataset_endpoint(dataset_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_custom_dataset(conn, dataset_id), "id": dataset_id}
    finally:
        conn.close()

@router.post("/library/assay-feedback", response_model=AssayFeedbackImportResponse)
async def import_assay_feedback_endpoint(payload: AssayFeedbackImportRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return import_wetlab_assay_feedback(
                conn,
                raw_csv_text=payload.raw_csv_text,
                project_id=payload.project_id,
                qsar_model_id=payload.qsar_model_id,
                auto_retrain_qsar=payload.auto_retrain_qsar,
                retrain_model_name=payload.retrain_model_name,
                target_col_override=payload.target_col_override,
                domain_profile=payload.domain_profile,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/harvest/presets", response_model=PublicHarvestPresetsResponse)
def get_public_harvest_presets_endpoint():
    return {"presets": list_public_harvest_presets()}


@router.post("/harvest/run", response_model=PublicHarvestResponse)
async def run_public_harvest_endpoint(payload: PublicHarvestRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_public_harvest(
                conn,
                preset_id=payload.preset_id,
                query=payload.query,
                source=payload.source,
                limit=payload.limit,
                min_mw=payload.min_mw,
                max_mw=payload.max_mw,
                offset=payload.offset,
                force_refresh=payload.force_refresh,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/harvest/import", response_model=PublicHarvestImportResponse)
async def import_public_harvest_endpoint(payload: PublicHarvestImportRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return import_harvested_compounds(
                conn,
                target=payload.target,
                project_id=payload.project_id,
                new_project_name=payload.new_project_name,
                dataset_name=payload.dataset_name,
                tags=payload.tags,
                items=[it.model_dump() for it in payload.items],
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/starter-deck", response_model=StarterDeckResponse)
async def browse_starter_deck_endpoint(
    source: str = Query("all"),
    q: str = Query(""),
    limit: int = Query(18, ge=1, le=48),
    randomize: bool = Query(False),
    include_svg: bool = Query(True),
):
    def _worker():
        conn = get_mollab_connection()
        try:
            return browse_starter_deck(
                conn,
                source=source,
                q=q,
                limit=limit,
                randomize=randomize,
                include_svg=include_svg,
            )
        finally:
            conn.close()

    return await run_in_threadpool(_worker)


@router.get("/starter-deck/random", response_model=StarterDeckItem)
async def random_starter_deck_endpoint(source: str = Query("all")):
    def _worker():
        conn = get_mollab_connection()
        try:
            return pick_random_starter(conn, source=source)
        finally:
            conn.close()

    return await run_in_threadpool(_worker)


class StructureSearchRequest(BaseModel):
    query_smiles: str = Field(..., min_length=1)
    mode: str = Field("substructure", description="'substructure' or 'similarity'")
    source: str = Field("library", description="'library' or 'pubchem'")
    threshold: float = Field(0.35, ge=0.05, le=1.0)
    limit: int = Field(20, ge=1, le=50)
    project_id: Optional[int] = None


class StructureSearchHit(BaseModel):
    name: str
    smiles: str
    inchikey: str = ""
    formula: str = ""
    mw: float = 0.0
    clogp: float = 0.0
    similarity_pct: float = 0.0
    matched_atoms: List[int] = Field(default_factory=list)
    source_label: str = "Saved Library"
    project_name: str = ""
    moa_group: str = ""
    pubchem_cid: Optional[int] = None
    svg: str = ""


class StructureSearchResponse(BaseModel):
    query_smiles: str
    mode: str
    source: str
    total_searched: int = 0
    hit_count: int = 0
    cached: bool = False
    warnings: List[str] = Field(default_factory=list)
    hits: List[StructureSearchHit] = Field(default_factory=list)


def _run_structure_search_sync(payload: StructureSearchRequest) -> Dict[str, Any]:
    import urllib.parse
    import urllib.request

    from rdkit import Chem, DataStructs
    from rdkit.Chem import Crippen, Descriptors, rdMolDescriptors

    from ..chem import compute_morgan_and_maccs, render_svg

    raw_q = (payload.query_smiles or "").strip()
    mode = (payload.mode or "substructure").strip().lower()
    if mode not in ("substructure", "similarity"):
        raise ValueError(f"Unsupported search mode '{mode}'. Use 'substructure' or 'similarity'.")
    source = (payload.source or "library").strip().lower()
    if source not in ("library", "pubchem"):
        raise ValueError(f"Unsupported search source '{source}'. Use 'library' or 'pubchem'.")

    q_mol = Chem.MolFromSmiles(raw_q)
    q_smarts = None
    if q_mol is None and mode == "substructure":
        q_smarts = Chem.MolFromSmarts(raw_q)
    if q_mol is None and q_smarts is None:
        raise ValueError(f"Invalid query SMILES/SMARTS: '{raw_q}'.")

    canon_q = Chem.MolToSmiles(q_mol) if q_mol is not None else raw_q
    q_pattern = q_mol if q_mol is not None else q_smarts
    q_fp = compute_morgan_and_maccs(q_mol)[0] if q_mol is not None else None
    highlight_color = (0.13, 0.83, 0.93)

    limit = max(1, min(int(payload.limit), 50))
    threshold = max(0.05, min(float(payload.threshold), 1.0))
    warnings: List[str] = []

    if source == "pubchem":
        if q_mol is None:
            raise ValueError("PubChem live search requires a valid SMILES structure (not raw SMARTS).")
        conn = get_mollab_connection()
        try:
            cache_key = f"structsearch:{mode}:{canon_q}:{int(round(threshold * 100))}:{limit}"
            cached_payload = load_cache(conn, cache_key, ttl_seconds=86400)
            if isinstance(cached_payload, dict):
                cached_payload["cached"] = True
                return cached_payload

            encoded = urllib.parse.quote(canon_q, safe="")
            if mode == "substructure":
                cid_url = f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/fastsubstructure/smiles/{encoded}/cids/JSON?MaxRecords={min(limit, 15)}"
            else:
                pct = max(50, min(99, int(round(threshold * 100))))
                cid_url = f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/fastsimilarity_2d/smiles/{encoded}/cids/JSON?Threshold={pct}&MaxRecords={min(limit, 15)}"

            cids: List[int] = []
            try:
                req = urllib.request.Request(cid_url, headers={"User-Agent": "MolLab/2.9 (educational)"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read().decode("utf-8", errors="replace"))
                    cids = [int(c) for c in (data.get("IdentifierList", {}).get("CID") or []) if c][: min(limit, 12)]
            except Exception as exc:
                warnings.append(f"PubChem lookup unavailable ({exc}). Try 'My Library' search offline.")
                return {
                    "query_smiles": canon_q,
                    "mode": mode,
                    "source": source,
                    "total_searched": 0,
                    "hit_count": 0,
                    "cached": False,
                    "warnings": warnings,
                    "hits": [],
                }

            hits: List[Dict[str, Any]] = []
            if cids:
                cid_str = ",".join(str(c) for c in cids)
                prop_url = (
                    f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/{cid_str}"
                    "/property/Title,CanonicalSMILES,IsomericSMILES,MolecularFormula,MolecularWeight,XLogP/JSON"
                )
                try:
                    req2 = urllib.request.Request(prop_url, headers={"User-Agent": "MolLab/2.9 (educational)"})
                    with urllib.request.urlopen(req2, timeout=10) as resp2:
                        pdata = json.loads(resp2.read().decode("utf-8", errors="replace"))
                        props = pdata.get("PropertyTable", {}).get("Properties") or []
                except Exception as exc:
                    warnings.append(f"Could not fetch PubChem properties ({exc}).")
                    props = []

                for p in props:
                    cid = int(p.get("CID") or 0)
                    smi = str(p.get("IsomericSMILES") or p.get("CanonicalSMILES") or p.get("ConnectivitySMILES") or "").strip()
                    if not smi:
                        continue
                    mol = Chem.MolFromSmiles(smi)
                    if mol is None:
                        continue
                    matched_atoms: List[int] = []
                    if mode == "substructure" and q_pattern is not None:
                        match = mol.GetSubstructMatch(q_pattern)
                        if match:
                            matched_atoms = list(match)
                    sim_pct = 0.0
                    if q_fp is not None:
                        fp = compute_morgan_and_maccs(mol)[0]
                        sim_pct = round(float(DataStructs.TanimotoSimilarity(q_fp, fp)) * 100.0, 1)
                    if matched_atoms:
                        svg = render_svg(
                            mol,
                            highlight_atoms=matched_atoms,
                            highlight_atom_colors={a: highlight_color for a in matched_atoms},
                            width=240,
                            height=150,
                        )
                    else:
                        svg = render_svg(mol, width=240, height=150)
                    hits.append({
                        "name": str(p.get("Title") or f"CID {cid}"),
                        "smiles": Chem.MolToSmiles(mol),
                        "inchikey": "",
                        "formula": str(p.get("MolecularFormula") or rdMolDescriptors.CalcMolFormula(mol)),
                        "mw": round(float(p.get("MolecularWeight") or Descriptors.MolWt(mol)), 2),
                        "clogp": round(float(p.get("XLogP") if p.get("XLogP") is not None else Crippen.MolLogP(mol)), 2),
                        "similarity_pct": sim_pct,
                        "matched_atoms": matched_atoms,
                        "source_label": "PubChem Live",
                        "project_name": "",
                        "moa_group": "",
                        "pubchem_cid": cid,
                        "svg": svg,
                    })

            hits.sort(key=lambda h: (-float(h["similarity_pct"]), h["name"].lower()))
            result = {
                "query_smiles": canon_q,
                "mode": mode,
                "source": source,
                "total_searched": len(cids),
                "hit_count": len(hits),
                "cached": False,
                "warnings": warnings,
                "hits": hits[:limit],
            }
            if hits:
                save_cache(conn, cache_key, result)
            return result
        finally:
            conn.close()

    # Local Library + Reference Deck search
    conn = get_mollab_connection()
    try:
        candidates: List[Dict[str, Any]] = []
        seen_keys: set[str] = set()

        if payload.project_id is not None:
            comp_rows = conn.execute(
                """
                SELECT c.name, c.canonical_smiles, c.inchikey,
                       COALESCE(p.name, '') AS project_name
                FROM mollab_compounds c
                LEFT JOIN mollab_projects p ON p.id = c.project_id
                WHERE c.project_id = ?
                """,
                (int(payload.project_id),),
            ).fetchall()
        else:
            comp_rows = conn.execute(
                """
                SELECT c.name, c.canonical_smiles, c.inchikey,
                       COALESCE(p.name, '') AS project_name
                FROM mollab_compounds c
                LEFT JOIN mollab_projects p ON p.id = c.project_id
                """
            ).fetchall()

        for row in comp_rows:
            smi = str(row["canonical_smiles"] or "").strip()
            if not smi or smi in seen_keys:
                continue
            seen_keys.add(smi)
            candidates.append({
                "name": str(row["name"] or smi),
                "smiles": smi,
                "inchikey": str(row["inchikey"] or ""),
                "moa_group": "",
                "project_name": str(row["project_name"] or ""),
                "source_label": "Saved Library",
                "priority": 0,
            })

        if payload.project_id is None:
            try:
                moa_rows = conn.execute(
                    """
                    SELECT active_name, canonical_smiles, inchikey, system, group_code
                    FROM mollab_agro_moa
                    WHERE canonical_smiles != ''
                    LIMIT 1200
                    """
                ).fetchall()
                for row in moa_rows:
                    smi = str(row["canonical_smiles"] or "").strip()
                    if not smi or smi in seen_keys:
                        continue
                    seen_keys.add(smi)
                    mg = f"{row['system'] or ''} {row['group_code'] or ''}".strip()
                    candidates.append({
                        "name": str(row["active_name"] or smi),
                        "smiles": smi,
                        "inchikey": str(row["inchikey"] or ""),
                        "moa_group": mg,
                        "project_name": "",
                        "source_label": "Reference Deck",
                        "priority": 1,
                    })
            except sqlite3.Error:
                pass

        total_searched = len(candidates)
        scored: List[tuple[int, float, Dict[str, Any], Any, List[int]]] = []
        for cand in candidates:
            mol = Chem.MolFromSmiles(cand["smiles"])
            if mol is None:
                continue
            matched_atoms: List[int] = []
            sim_pct = 0.0
            if q_fp is not None:
                fp = compute_morgan_and_maccs(mol)[0]
                sim_pct = round(float(DataStructs.TanimotoSimilarity(q_fp, fp)) * 100.0, 1)

            if mode == "substructure":
                if q_pattern is None:
                    continue
                match = mol.GetSubstructMatch(q_pattern)
                if not match:
                    continue
                matched_atoms = list(match)
            else:
                if (sim_pct / 100.0) < threshold:
                    continue
            scored.append((int(cand["priority"]), -sim_pct, cand, mol, matched_atoms))

        scored.sort(key=lambda item: (item[0], item[1], item[2]["name"].lower()))
        hits_out: List[Dict[str, Any]] = []
        for _, neg_sim, cand, mol, matched_atoms in scored[:limit]:
            if matched_atoms:
                svg = render_svg(
                    mol,
                    highlight_atoms=matched_atoms,
                    highlight_atom_colors={a: highlight_color for a in matched_atoms},
                    width=240,
                    height=150,
                )
            else:
                svg = render_svg(mol, width=240, height=150)
            hits_out.append({
                "name": cand["name"],
                "smiles": cand["smiles"],
                "inchikey": cand["inchikey"],
                "formula": str(rdMolDescriptors.CalcMolFormula(mol)),
                "mw": round(float(Descriptors.MolWt(mol)), 2),
                "clogp": round(float(Crippen.MolLogP(mol)), 2),
                "similarity_pct": round(-neg_sim, 1),
                "matched_atoms": matched_atoms,
                "source_label": cand["source_label"],
                "project_name": cand["project_name"],
                "moa_group": cand["moa_group"],
                "pubchem_cid": None,
                "svg": svg,
            })

        return {
            "query_smiles": canon_q,
            "mode": mode,
            "source": source,
            "total_searched": total_searched,
            "hit_count": len(scored),
            "cached": False,
            "warnings": warnings,
            "hits": hits_out,
        }
    finally:
        conn.close()


@router.post("/compounds/structure-search", response_model=StructureSearchResponse)
async def structure_search_endpoint(payload: StructureSearchRequest):
    try:
        return await run_in_threadpool(_run_structure_search_sync, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
