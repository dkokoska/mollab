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

from rdkit.Chem import Crippen, Descriptors, QED, rdMolDescriptors

from ..admet import predict_admet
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
    render_svg,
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
    get_mollab_connection,
    load_cache,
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
    NotebookEntryCreateRequest,
    NotebookEntryRecord,
    NotebookEntryUpdateRequest,
    ProjectCreateRequest,
    ProjectRecord,
    ZenodoImportRequest,
    ZenodoInspectResponse,
)
from ..pbpk import simulate_pbpk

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

        return {
            "canonical_smiles": canon,
            "read_across": ra_payload,
            "copilot": ai_payload,
            "metabolites": metab_payload,
            "txgemma": tx_payload,
            "cellgemma": cg_payload,
            "env_fate": env_payload,
            "moa_deep": moa_deep_payload,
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
    ("read_across", "Read-Across Consensus", ("ra:",)),
    ("resolve", "PubChem / ChEMBL Lookups", ("resolve:", "chembl_selectivity:")),
    ("ghs", "PubChem GHS Hazards", ("ghs:",)),
    ("literature", "PubMed / OpenAlex / Dossiers", ("pubmed:", "openalex:", "lit_dossier:")),
    ("gpu", "TxGemma & CellGemma", ("txgemma:", "cellgemma:")),
    ("env_fate", "Environmental Fate & Degradates", ("env_fate:",)),
    ("moa", "ML / 3D MoA & USRCAT Index", ("moa_deep:", "moa_usrcat_ref_index:")),
    ("oecd", "OECD QSAR Toolbox Cache", ("oecd:",)),
    ("docking", "Docking, TSR Scans, Metabolites & Lead Lab", ("dock:", "dock_tsr:", "metab:", "lead_opt:", "retro:", "copilot:")),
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

        return {
            "db_path": db_file,
            "db_size_kb": size_kb,
            "total_cache_entries": total_entries,
            "categories": categories,
            "table_counts": table_counts,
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


_NOTEBOOK_STATUSES = {"draft", "active_hypothesis", "validated", "refuted", "decision"}


def _clean_notebook_status(raw: Optional[str]) -> str:
    val = (raw or "draft").strip().lower()
    return val if val in _NOTEBOOK_STATUSES else "draft"


def _hydrate_notebook_molecules(
    molecules_raw: Optional[List[Dict[str, Any]]],
    active_smiles: str = "",
    active_name: str = "",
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
        try:
            mol, canonical, _, formula = standardize_smiles(raw_smi)
            dedup_key = f"{role}:{canonical}"
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            svg = str(item.get("svg") or "")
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


@router.delete("/notebook/{entry_id}")
def delete_notebook_entry(entry_id: int):
    conn = get_mollab_connection()
    try:
        cur = conn.execute("DELETE FROM mollab_notebook_entries WHERE id = ?", (entry_id,))
        conn.commit()
        return {"deleted": cur.rowcount > 0, "id": entry_id}
    finally:
        conn.close()
