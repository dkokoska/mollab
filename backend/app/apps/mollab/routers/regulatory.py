import re
from typing import (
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

from ..db import get_mollab_connection
from ..env_fate import assess_environmental_fate
from ..epa_ctx import (
    backfill_ecotox_structures_via_ctx,
    fetch_epa_ctx_profile,
    get_epa_ctx_status,
)
from ..external import fetch_pubchem_ghs_hazards
from ..hazard_datasets import (
    get_hazard_datasets_status,
    screen_crop_hazard_datasets,
    seed_eu_watchlist,
    sync_apistox_dataset,
    sync_efsa_openfoodtox_dataset,
    sync_epa_ecotox_dataset,
)
from ..iuclid import (
    MAX_IUCLID_ARCHIVE_BYTES,
    build_sample_iuclid_i6z_bytes,
    delete_iuclid_dossier,
    get_compound_experimental_evidence,
    import_iuclid_i6z,
    list_iuclid_dossiers,
    list_iuclid_studies,
)
from ..moa_datasets import sync_agro_moa_dataset
from ..models import (
    CompoundExperimentalEvidenceResponse,
    CropHazardDatasetsResponse,
    DeleteResultResponse,
    EnvFateAssessmentResponse,
    EnvFateRequest,
    EpaCtxBackfillResponse,
    EpaCtxProfileResponse,
    EpaCtxStatusResponse,
    GhsHazardResponse,
    HazardDatasetsStatusResponse,
    IuclidDossierSummary,
    IuclidImportResponse,
    IuclidStudyRecord,
    OecdAssessRequest,
    OecdAssessResponse,
    OecdDegradateGenotoxRequest,
    OecdDegradateGenotoxResponse,
    OecdGroupingRequest,
    OecdGroupingResponse,
    OecdQsarApplyRequest,
    OecdQsarApplyResponse,
    OecdQsarListResponse,
    OecdToolboxStatusResponse,
    OecdWebApiStartRequest,
    OecdWorkflowRunRequest,
    OecdWorkflowRunResponse,
)
from ..oecd_toolbox import (
    apply_oecd_qsar_model,
    assess_with_oecd_toolbox,
    fetch_oecd_qmrf_pdf,
    fetch_oecd_qsar_report_pdf,
    fetch_oecd_workflow_report_pdf,
    get_oecd_toolbox_status,
    list_oecd_qsar_models,
    run_oecd_mechanistic_grouping,
    run_oecd_workflow,
    screen_degradates_oecd_genotox,
    start_oecd_webapi,
    stop_oecd_webapi,
)

router = APIRouter()


def _safe_filename_token(raw: str, fallback: str = "report") -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "", (raw or ""))[:16] or fallback


@router.get("/hazards/ghs", response_model=GhsHazardResponse)
async def get_ghs_hazards(smiles: str = Query(...), force: bool = Query(False)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return fetch_pubchem_ghs_hazards(conn, smiles, force=force)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/datasets/status", response_model=HazardDatasetsStatusResponse)
def hazard_datasets_status():
    conn = get_mollab_connection()
    try:
        return get_hazard_datasets_status(conn)
    finally:
        conn.close()

@router.post("/datasets/sync", response_model=HazardDatasetsStatusResponse)
async def hazard_datasets_sync(dataset: str = Query("all")):
    clean = (dataset or "all").strip().lower()
    if clean not in ("all", "apistox", "efsa", "watchlist", "ecotox", "moa"):
        raise HTTPException(
            status_code=400,
            detail=f"Unknown dataset '{clean}'. Choose all, apistox, efsa, watchlist, ecotox, or moa.",
        )

    def _worker():
        conn = get_mollab_connection()
        try:
            if clean in ("all", "watchlist"):
                seed_eu_watchlist(conn)
            if clean in ("all", "apistox"):
                sync_apistox_dataset(conn)
            if clean in ("all", "efsa"):
                sync_efsa_openfoodtox_dataset(conn)
            if clean == "ecotox":
                sync_epa_ecotox_dataset(conn)
            if clean == "moa":
                sync_agro_moa_dataset(conn)
            return get_hazard_datasets_status(conn)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/hazards/datasets", response_model=CropHazardDatasetsResponse)
async def screen_hazard_datasets_endpoint(smiles: str = Query(...), top_k: int = Query(5, ge=1, le=12)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return screen_crop_hazard_datasets(conn, smiles=smiles, top_k=top_k)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/epa-ctx/status", response_model=EpaCtxStatusResponse)
def epa_ctx_status_endpoint():
    conn = get_mollab_connection()
    try:
        return get_epa_ctx_status(conn)
    finally:
        conn.close()


@router.post("/epa-ctx/backfill-ecotox", response_model=EpaCtxBackfillResponse)
async def epa_ctx_backfill_ecotox_endpoint(batch_size: int = Query(200, ge=25, le=200)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return backfill_ecotox_structures_via_ctx(conn, batch_size=batch_size)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/epa-ctx/profile", response_model=EpaCtxProfileResponse)
async def epa_ctx_profile_endpoint(
    smiles: str = Query(...),
    dtxsid: Optional[str] = Query(None),
    force: bool = Query(False),
):
    def _worker():
        conn = get_mollab_connection()
        try:
            return fetch_epa_ctx_profile(conn, smiles=smiles, dtxsid=dtxsid, force=force)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/env-fate/assess", response_model=EnvFateAssessmentResponse)
async def assess_env_fate_endpoint(payload: EnvFateRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return assess_environmental_fate(
                conn,
                smiles=payload.smiles,
                application_rate_g_ha=payload.application_rate_g_ha,
                use_pattern=payload.use_pattern,
                soil_ph=payload.soil_ph,
                num_applications=payload.num_applications,
                buffer_zone_m=payload.buffer_zone_m,
                domain_profile=payload.domain_profile,
                include_admet=payload.include_admet,
                max_degradates=payload.max_degradates,
                use_experimental_anchors=payload.use_experimental_anchors,
                daily_dose_mg=payload.daily_dose_mg,
                f_pen=payload.f_pen,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/oecd/status", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_status_endpoint(base_url: Optional[str] = None):
    try:
        return await run_in_threadpool(get_oecd_toolbox_status, base_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/oecd/webapi/start", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_start_endpoint(payload: OecdWebApiStartRequest):
    try:
        return await run_in_threadpool(start_oecd_webapi, payload.port)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/oecd/webapi/stop", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_stop_endpoint():
    return await run_in_threadpool(stop_oecd_webapi)

@router.post("/oecd/assess", response_model=OecdAssessResponse)
async def oecd_toolbox_assess_endpoint(payload: OecdAssessRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return assess_with_oecd_toolbox(
                conn,
                payload.smiles,
                name=payload.name,
                include_metabolism=payload.include_metabolism,
                simulator_guids=payload.simulator_guids,
                include_experimental_data=payload.include_experimental_data,
                include_calculators=payload.include_calculators,
                force=payload.force,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR Toolbox WebAPI error: {exc}") from exc

@router.post("/oecd/workflows/run", response_model=OecdWorkflowRunResponse)
async def oecd_toolbox_workflow_run_endpoint(payload: OecdWorkflowRunRequest):
    try:
        return await run_in_threadpool(
            run_oecd_workflow,
            payload.smiles,
            payload.workflow_guid,
            base_url=payload.base_url,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD workflow error: {exc}") from exc

@router.get("/oecd/report/workflow/{chem_id}/{workflow_guid}")
async def oecd_toolbox_workflow_report_endpoint(
    chem_id: str,
    workflow_guid: str,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
):
    try:
        pdf_bytes = await run_in_threadpool(
            fetch_oecd_workflow_report_pdf,
            chem_id,
            workflow_guid,
            comments=comments,
            base_url=base_url,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qprf_{_safe_filename_token(chem_id)}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD report download error: {exc}") from exc

@router.post("/oecd/degradates/genotox", response_model=OecdDegradateGenotoxResponse)
async def oecd_degradates_genotox_endpoint(payload: OecdDegradateGenotoxRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return screen_degradates_oecd_genotox(
                conn,
                parent_smiles=payload.parent_smiles,
                parent_name=payload.parent_name,
                degradates=[d.model_dump() for d in payload.degradates],
                include_rat_s9=payload.include_rat_s9,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD degradate genotox gate error: {exc}") from exc

@router.post("/oecd/grouping", response_model=OecdGroupingResponse)
async def oecd_mechanistic_grouping_endpoint(payload: OecdGroupingRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_oecd_mechanistic_grouping(
                conn,
                smiles=payload.smiles,
                profiler_guid=payload.profiler_guid,
                database_guids=payload.database_guids,
                top_k=payload.top_k,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD grouping error: {exc}") from exc

@router.get("/oecd/qsars", response_model=OecdQsarListResponse)
async def oecd_list_qsars_endpoint(position_query: str = "", base_url: Optional[str] = None):
    try:
        models = await run_in_threadpool(list_oecd_qsar_models, position_query, base_url)
        return {"models": models}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR list error: {exc}") from exc

@router.post("/oecd/qsars/apply", response_model=OecdQsarApplyResponse)
async def oecd_apply_qsar_endpoint(payload: OecdQsarApplyRequest):
    try:
        return await run_in_threadpool(
            apply_oecd_qsar_model,
            payload.smiles,
            payload.qsar_guid,
            base_url=payload.base_url,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR prediction error: {exc}") from exc

@router.get("/oecd/report/qsar/{chem_id}/{qsar_guid}")
async def oecd_qsar_report_endpoint(
    chem_id: str,
    qsar_guid: str,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
):
    try:
        pdf_bytes = await run_in_threadpool(
            fetch_oecd_qsar_report_pdf,
            chem_id,
            qsar_guid,
            comments=comments,
            base_url=base_url,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qsar_qprf_{_safe_filename_token(chem_id)}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QPRF download error: {exc}") from exc

@router.get("/oecd/report/qmrf/{qsar_guid}")
async def oecd_qmrf_report_endpoint(qsar_guid: str, base_url: Optional[str] = None):
    try:
        pdf_bytes = await run_in_threadpool(fetch_oecd_qmrf_pdf, qsar_guid, base_url=base_url)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qmrf_{_safe_filename_token(qsar_guid)}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QMRF download error: {exc}") from exc

@router.post("/iuclid/import", response_model=IuclidImportResponse)
async def import_iuclid_dossier_endpoint(
    file: UploadFile = File(...),
    smiles_override: str = Form(""),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Supply a .i6z IUCLID dossier archive.")
    raw_bytes = await file.read(MAX_IUCLID_ARCHIVE_BYTES + 1)
    if len(raw_bytes) > MAX_IUCLID_ARCHIVE_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded .i6z archive exceeds 50 MB limit.")

    def _worker():
        conn = get_mollab_connection()
        try:
            return import_iuclid_i6z(
                conn,
                raw_bytes,
                filename=file.filename or "dossier.i6z",
                smiles_override=smiles_override,
                is_sample=False,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/iuclid/import-sample", response_model=IuclidImportResponse)
async def import_sample_iuclid_dossier_endpoint():
    def _worker():
        conn = get_mollab_connection()
        try:
            raw_bytes, fname = build_sample_iuclid_i6z_bytes()
            return import_iuclid_i6z(
                conn,
                raw_bytes,
                filename=fname,
                is_sample=True,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/iuclid/dossiers", response_model=List[IuclidDossierSummary])
def list_iuclid_dossiers_endpoint():
    conn = get_mollab_connection()
    try:
        return list_iuclid_dossiers(conn)
    finally:
        conn.close()

@router.get("/iuclid/studies", response_model=List[IuclidStudyRecord])
def list_iuclid_studies_endpoint(
    dossier_id: Optional[int] = Query(None),
    smiles: Optional[str] = Query(None),
    inchikey: Optional[str] = Query(None),
    cas: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
    experimental_only: bool = Query(False),
    limit: int = Query(200, ge=1, le=1000),
):
    conn = get_mollab_connection()
    try:
        return list_iuclid_studies(
            conn,
            dossier_id=dossier_id,
            smiles=smiles,
            inchikey=inchikey,
            cas=cas,
            section=section,
            experimental_only=experimental_only,
            limit=limit,
        )
    finally:
        conn.close()

@router.delete("/iuclid/dossiers/{dossier_id}", response_model=DeleteResultResponse)
def delete_iuclid_dossier_endpoint(dossier_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_iuclid_dossier(conn, dossier_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="IUCLID dossier not found.")
        return {"deleted": True, "id": dossier_id}
    finally:
        conn.close()

@router.get("/experimental-evidence", response_model=CompoundExperimentalEvidenceResponse)
async def get_compound_experimental_evidence_endpoint(
    smiles: str = Query(...),
    cas: Optional[str] = Query(None),
    include_live_oecd: bool = Query(False),
):
    def _worker():
        conn = get_mollab_connection()
        try:
            return get_compound_experimental_evidence(
                conn,
                smiles,
                cas=cas,
                include_live_oecd=include_live_oecd,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
