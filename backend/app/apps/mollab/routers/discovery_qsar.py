import json
import threading
import uuid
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

from ..agent import (
    delete_agent_thread,
    get_agent_thread,
    list_agent_threads,
    rename_agent_thread,
    run_agent_chat,
)
from ..agro import (
    AGRO_REFERENCE_ACTIVES,
    DOMAIN_PROFILE_META,
)
from ..db import get_mollab_connection
from ..discovery import (
    AGRO_NP_STARTER_LIBRARY,
    PHARMA_STARTER_LIBRARY,
    delete_discovery_run,
    generate_brics_scaffold_hops,
    get_discovery_run,
    list_discovery_runs,
    parse_uploaded_library,
    run_wide_net_screen,
)
from ..dmta_parity import compute_dmta_parity
from ..doc2mol import (
    analyze_doc2mol_series,
    build_doc2mol_csv,
    build_doc2mol_sdf,
    delete_doc2mol_extraction,
    get_doc2mol_extraction,
    list_doc2mol_extractions,
    repair_doc2mol_extraction,
)
from ..featurizers import (
    list_available_featurizers,
    run_featurizer_benchmark,
)
from ..iuclid import extract_experimental_qsar_dataset
from ..literature import (
    _MAX_UPLOAD_BYTES,
    build_literature_dossier,
    extract_sar_from_document,
    get_latest_literature_dossier,
    list_mollab_deep_research_jobs,
    poll_mollab_deep_research_job,
    start_mollab_deep_research,
)
from ..memory import rerank_literature_papers
from ..moa_datasets import list_moa_groups
from ..pulse import fetch_chemistry_pulse, list_pulse_sources
from ..models import (
    AgentChatRequest,
    AgentChatResponse,
    AgentThreadDetailResponse,
    AgentThreadRenameRequest,
    AgentThreadSummary,
    BricsHopRequest,
    BricsHopResponse,
    DeepResearchJobResponse,
    DeepResearchRequest,
    DeleteResultResponse,
    DiscoveryRunSummary,
    DmtaParityResponse,
    Doc2MolExportRequest,
    Doc2MolExtractJobStatus,
    Doc2MolExtractResponse,
    Doc2MolExtractionSummary,
    Doc2MolRepairRequest,
    Doc2MolSarAnalyticsResponse,
    ExperimentalQsarExtractResponse,
    FeaturizerBenchmarkRequest,
    FeaturizerBenchmarkResponse,
    FeaturizersStatusResponse,
    LiteratureDossierRequest,
    LiteratureDossierResponse,
    LiteratureRerankRequest,
    LiteratureRerankResponse,
    MoaGroupItem,
    QsarActivityCliffsResponse,
    QsarBatchPredictRequest,
    QsarBatchPredictResponse,
    QsarModelDetailResponse,
    QsarModelSummary,
    QsarTrainRequest,
    WideNetScreenResponse,
)
from ..qsar import (
    analyze_qsar_activity_cliffs,
    delete_qsar_model,
    get_qsar_model_detail,
    list_qsar_models,
    predict_qsar_endpoint_batch,
    train_local_qsar,
)

router = APIRouter()


@router.post("/literature/extract", response_model=Doc2MolExtractResponse)
async def extract_literature_sar(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    source_url: str = Form(""),
    patent_number: str = Form(""),
    context_hint: str = Form(""),
    use_deep_reasoning: bool = Form(False),
):
    file_bytes: Optional[bytes] = None
    mime_type: Optional[str] = None
    filename: Optional[str] = None
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds 15 MB limit.")
        mime_type = file.content_type or "application/pdf"
        filename = file.filename

    def _worker():
        conn = get_mollab_connection()
        try:
            return extract_sar_from_document(
                conn,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                raw_text=raw_text,
                source_url=source_url,
                patent_number=patent_number,
                context_hint=context_hint,
                use_deep_reasoning=use_deep_reasoning,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

_DOC2MOL_JOBS: Dict[str, Dict[str, Any]] = {}

_DOC2MOL_JOBS_LOCK = threading.Lock()

@router.post("/doc2mol/extract/start", response_model=Doc2MolExtractJobStatus)
async def start_doc2mol_extract_job(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    source_url: str = Form(""),
    patent_number: str = Form(""),
    context_hint: str = Form(""),
    use_deep_reasoning: bool = Form(False),
):
    file_bytes: Optional[bytes] = None
    mime_type: Optional[str] = None
    filename: Optional[str] = None
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds 15 MB limit.")
        mime_type = file.content_type or "application/pdf"
        filename = file.filename

    if not file_bytes and not raw_text.strip() and not source_url.strip() and not patent_number.strip():
        raise HTTPException(
            status_code=400,
            detail="Upload a paper/patent PDF or image, enter a patent number or URL, or paste raw SAR text.",
        )

    job_id = uuid.uuid4().hex[:12]
    init_state: Dict[str, Any] = {
        "job_id": job_id,
        "status": "running",
        "stage": "fetch",
        "stage_index": 1,
        "total_stages": 3,
        "message": "Queued extraction job...",
        "stages": [
            {"id": "fetch", "label": "Fetch & Parse Source", "status": "running", "detail": "Starting..."},
            {"id": "extract", "label": "AI SAR Extraction", "status": "pending", "detail": ""},
            {"id": "validate", "label": "Resolve & RDKit Validate", "status": "pending", "detail": ""},
        ],
        "compounds_found": 0,
        "resolved_count": 0,
        "validated_count": 0,
        "unparsed_count": 0,
        "result": None,
        "error": None,
    }
    with _DOC2MOL_JOBS_LOCK:
        _DOC2MOL_JOBS[job_id] = init_state
        if len(_DOC2MOL_JOBS) > 50:
            oldest_key = next(iter(_DOC2MOL_JOBS))
            if oldest_key != job_id:
                _DOC2MOL_JOBS.pop(oldest_key, None)

    def _on_progress(update: Dict[str, Any]) -> None:
        with _DOC2MOL_JOBS_LOCK:
            job = _DOC2MOL_JOBS.get(job_id)
            if job is not None and job.get("status") == "running":
                job.update(update)

    def _runner() -> None:
        conn = get_mollab_connection()
        try:
            res = extract_sar_from_document(
                conn,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                raw_text=raw_text,
                source_url=source_url,
                patent_number=patent_number,
                context_hint=context_hint,
                use_deep_reasoning=use_deep_reasoning,
                progress_cb=_on_progress,
            )
            with _DOC2MOL_JOBS_LOCK:
                job = _DOC2MOL_JOBS.get(job_id)
                if job is not None:
                    job["status"] = "completed"
                    job["result"] = res
                    job["validated_count"] = int(res.get("validated_count") or len(res.get("compounds") or []))
                    job["unparsed_count"] = len(res.get("unparsed_items") or res.get("unparsed_entries") or [])
        except Exception as exc:
            with _DOC2MOL_JOBS_LOCK:
                job = _DOC2MOL_JOBS.get(job_id)
                if job is not None:
                    job["status"] = "failed"
                    job["error"] = str(exc)
                    job["message"] = f"Extraction failed: {exc}"
                    for st in job.get("stages") or []:
                        if st.get("status") == "running":
                            st["status"] = "error"
                            st["detail"] = str(exc)[:120]
        finally:
            conn.close()

    t = threading.Thread(target=_runner, daemon=True, name=f"doc2mol-{job_id}")
    t.start()
    return init_state

@router.get("/doc2mol/extract/jobs/{job_id}", response_model=Doc2MolExtractJobStatus)
def get_doc2mol_extract_job(job_id: str):
    with _DOC2MOL_JOBS_LOCK:
        job = _DOC2MOL_JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Doc2Mol extraction job '{job_id}' not found.")
        return json.loads(json.dumps(job, default=str))

@router.get("/doc2mol/extractions", response_model=List[Doc2MolExtractionSummary])
def list_doc2mol_runs(limit: int = Query(30, ge=1, le=100)):
    conn = get_mollab_connection()
    try:
        return list_doc2mol_extractions(conn, limit=limit)
    finally:
        conn.close()

@router.get("/doc2mol/extractions/{extraction_id}", response_model=Doc2MolExtractResponse)
def get_doc2mol_run(extraction_id: int):
    conn = get_mollab_connection()
    try:
        row = get_doc2mol_extraction(conn, extraction_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Extraction #{extraction_id} not found.")
        return row
    finally:
        conn.close()

@router.delete("/doc2mol/extractions/{extraction_id}", response_model=DeleteResultResponse)
def delete_doc2mol_run(extraction_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_doc2mol_extraction(conn, extraction_id)
        return {"deleted": deleted, "id": extraction_id}
    finally:
        conn.close()

@router.post("/doc2mol/extractions/{extraction_id}/repair", response_model=Doc2MolExtractResponse)
def repair_doc2mol_run(extraction_id: int, payload: Doc2MolRepairRequest):
    conn = get_mollab_connection()
    try:
        return repair_doc2mol_extraction(conn, extraction_id, payload.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.post("/doc2mol/extractions/{extraction_id}/analyze", response_model=Doc2MolSarAnalyticsResponse)
async def analyze_doc2mol_run(extraction_id: int, force_admet: bool = Query(False)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return analyze_doc2mol_series(conn, extraction_id, force_admet=force_admet)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/doc2mol/extractions/{extraction_id}/export")
def export_doc2mol_run(
    extraction_id: int,
    format: str = Query("sdf"),
    include_3d: bool = Query(False),
):
    conn = get_mollab_connection()
    try:
        row = get_doc2mol_extraction(conn, extraction_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Extraction #{extraction_id} not found.")
        compounds = row.get("compounds") or []
        safe_slug = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in (row.get("document_title") or "doc2mol"))[:40].strip("_") or "doc2mol"
        fmt = (format or "sdf").strip().lower()
        if fmt == "csv":
            csv_text = build_doc2mol_csv(compounds)
            return Response(
                content=csv_text,
                media_type="text/csv; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{safe_slug}.csv"'},
            )
        sdf_text = build_doc2mol_sdf(compounds, include_3d=include_3d)
        return Response(
            content=sdf_text,
            media_type="chemical/x-mdl-sdfile",
            headers={"Content-Disposition": f'attachment; filename="{safe_slug}.sdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.post("/doc2mol/export/sdf")
def export_doc2mol_sdf_direct(payload: Doc2MolExportRequest):
    try:
        sdf_text = build_doc2mol_sdf([c.model_dump() for c in payload.compounds], include_3d=payload.include_3d)
        return Response(
            content=sdf_text,
            media_type="chemical/x-mdl-sdfile",
            headers={"Content-Disposition": 'attachment; filename="doc2mol_series.sdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/doc2mol/export/csv")
def export_doc2mol_csv_direct(payload: Doc2MolExportRequest):
    try:
        csv_text = build_doc2mol_csv([c.model_dump() for c in payload.compounds])
        return Response(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="doc2mol_series.csv"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/literature/dossier", response_model=LiteratureDossierResponse)
def generate_literature_dossier(payload: LiteratureDossierRequest):
    conn = get_mollab_connection()
    try:
        return build_literature_dossier(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/literature/rerank", response_model=LiteratureRerankResponse)
def rerank_literature_endpoint(payload: LiteratureRerankRequest):
    try:
        return rerank_literature_papers(
            query=payload.query,
            papers=[p.model_dump() for p in payload.papers],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/literature/dossier/latest", response_model=Optional[LiteratureDossierResponse])
def get_latest_dossier(smiles: str = Query(""), query: str = Query("")):
    conn = get_mollab_connection()
    try:
        return get_latest_literature_dossier(conn, smiles=smiles, query=query)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/literature/pulse/sources", response_model=Dict[str, Any])
def get_chemistry_pulse_sources():
    return list_pulse_sources()


@router.get("/literature/pulse", response_model=Dict[str, Any])
def get_chemistry_pulse(
    category: str = Query("all"),
    source_id: str = Query(""),
    q: str = Query(""),
    limit: int = Query(24, ge=1, le=60),
    force: bool = Query(False),
):
    conn = get_mollab_connection()
    try:
        return fetch_chemistry_pulse(
            conn,
            category=category,
            source_id=source_id,
            query=q,
            limit=limit,
            force=force,
        )
    finally:
        conn.close()

@router.get("/agent/threads", response_model=List[AgentThreadSummary])
def get_mollab_agent_threads():
    conn = get_mollab_connection()
    try:
        return list_agent_threads(conn)
    finally:
        conn.close()

@router.get("/agent/threads/{thread_id}", response_model=AgentThreadDetailResponse)
def get_mollab_agent_thread(thread_id: int):
    conn = get_mollab_connection()
    try:
        return get_agent_thread(conn, thread_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()

@router.patch("/agent/threads/{thread_id}", response_model=AgentThreadSummary)
def patch_mollab_agent_thread(thread_id: int, payload: AgentThreadRenameRequest):
    conn = get_mollab_connection()
    try:
        return rename_agent_thread(conn, thread_id, payload.title)
    except ValueError as exc:
        msg = str(exc)
        status = 404 if "not found" in msg.lower() else 400
        raise HTTPException(status_code=status, detail=msg) from exc
    finally:
        conn.close()


@router.delete("/agent/threads/{thread_id}", response_model=DeleteResultResponse)
def delete_mollab_agent_thread(thread_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_agent_thread(conn, thread_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Agent thread not found.")
        return {"deleted": True, "id": thread_id}
    finally:
        conn.close()

@router.post("/agent/chat", response_model=AgentChatResponse)
def post_mollab_agent_chat(payload: AgentChatRequest):
    conn = get_mollab_connection()
    try:
        return run_agent_chat(
            conn,
            message=payload.message,
            thread_id=payload.thread_id,
            active_smiles=payload.active_smiles,
            active_name=payload.active_name,
            learning_mode=payload.learning_mode,
            domain_profile=payload.domain_profile,
            llm_provider=payload.llm_provider,
        )
    except ValueError as exc:
        msg = str(exc)
        status_code = 404 if "not found" in msg.lower() else 400
        raise HTTPException(status_code=status_code, detail=msg) from exc
    finally:
        conn.close()

@router.post("/literature/deep-research", response_model=DeepResearchJobResponse)
def create_deep_research_job(payload: DeepResearchRequest):
    conn = get_mollab_connection()
    try:
        return start_mollab_deep_research(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.get("/literature/deep-research", response_model=List[DeepResearchJobResponse])
def list_deep_research_jobs(limit: int = Query(20, ge=1, le=50)):
    conn = get_mollab_connection()
    try:
        return list_mollab_deep_research_jobs(conn, limit=limit)
    finally:
        conn.close()

@router.get("/literature/deep-research/{job_id}", response_model=DeepResearchJobResponse)
def get_deep_research_job(job_id: int):
    conn = get_mollab_connection()
    try:
        return poll_mollab_deep_research_job(conn, job_id)
    except ValueError as exc:
        msg = str(exc)
        status_code = 404 if "not found" in msg.lower() else 400
        raise HTTPException(status_code=status_code, detail=msg) from exc
    finally:
        conn.close()

@router.get("/discovery/profiles", response_model=Dict[str, Any])
def get_discovery_profiles():
    return {
        "profiles": list(DOMAIN_PROFILE_META.values()),
        "agro_reference_actives": AGRO_REFERENCE_ACTIVES,
        "starter_library_count": len(AGRO_NP_STARTER_LIBRARY),
        "pharma_starter_library_count": len(PHARMA_STARTER_LIBRARY),
    }

@router.post("/discovery/brics", response_model=BricsHopResponse)
def build_brics_hops(payload: BricsHopRequest):
    try:
        return generate_brics_scaffold_hops(payload.seed_smiles, max_generated=payload.max_generated)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.post("/discovery/qsar/train", response_model=QsarModelSummary)
def train_qsar_endpoint(payload: QsarTrainRequest):
    conn = get_mollab_connection()
    try:
        return train_local_qsar(
            conn,
            name=payload.name,
            target_name=payload.target_name,
            domain_profile=payload.domain_profile,
            doc2mol_extraction_ids=payload.doc2mol_extraction_ids,
            project_id=payload.project_id,
            custom_dataset_id=payload.custom_dataset_id,
            labeled_text=payload.labeled_text,
            featurizer_key=payload.featurizer_key,
            task_type=payload.task_type,
            target_units=payload.target_units,
            higher_is_better=payload.higher_is_better,
            raw_file_text=payload.raw_file_text,
            raw_file_name=payload.raw_file_name,
            smiles_col=payload.smiles_col,
            name_col=payload.name_col,
            target_col=payload.target_col,
        )
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()

@router.get("/discovery/qsar/models", response_model=List[QsarModelSummary])
def get_qsar_models():
    conn = get_mollab_connection()
    try:
        return list_qsar_models(conn)
    finally:
        conn.close()

@router.get("/discovery/qsar/models/{model_id}", response_model=QsarModelDetailResponse)
def get_qsar_model_detail_endpoint(model_id: int):
    conn = get_mollab_connection()
    try:
        return get_qsar_model_detail(conn, model_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()

@router.post("/discovery/qsar/{model_id}/predict", response_model=QsarBatchPredictResponse)
def predict_qsar_endpoint(model_id: int, payload: QsarBatchPredictRequest):
    conn = get_mollab_connection()
    try:
        return predict_qsar_endpoint_batch(
            conn,
            model_id,
            [{"name": it.name or "", "smiles": it.smiles} for it in payload.items],
            render_svg=payload.render_svg,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()

@router.delete("/discovery/qsar/models/{model_id}", response_model=DeleteResultResponse)
def remove_qsar_model(model_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_qsar_model(conn, model_id), "id": model_id}
    finally:
        conn.close()

@router.get("/discovery/qsar/{model_id}/cliffs", response_model=QsarActivityCliffsResponse)
def get_qsar_activity_cliffs(model_id: int, cliff_threshold: float = Query(0.8, ge=0.2, le=4.0)):
    conn = get_mollab_connection()
    try:
        return analyze_qsar_activity_cliffs(conn, model_id, cliff_threshold=cliff_threshold)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()

@router.get("/discovery/moa-groups", response_model=List[MoaGroupItem])
def get_discovery_moa_groups(system: Optional[str] = Query(None)):
    conn = get_mollab_connection()
    try:
        return list_moa_groups(conn, system=system)
    finally:
        conn.close()

@router.post("/discovery/screen", response_model=WideNetScreenResponse)
async def execute_wide_net_screen(
    file: Optional[UploadFile] = File(None),
    run_name: str = Form(""),
    domain_profile: str = Form("agro_herbicide"),
    include_starter_library: bool = Form(True),
    include_local_agro_pool: bool = Form(False),
    source_project_id: Optional[int] = Form(None),
    custom_dataset_ids: str = Form(""),
    custom_dataset_limit: int = Form(150),
    moa_group_code: str = Form(""),
    raw_smiles_text: str = Form(""),
    public_query: str = Form(""),
    public_limit: int = Form(60),
    brics_seed_smiles: str = Form(""),
    brics_max_generated: int = Form(50),
    reference_smiles: str = Form(""),
    use_3d_usrcat: bool = Form(True),
    exclude_doc2mol_ids: str = Form(""),
    exclude_smiles: str = Form(""),
    filter_patent_overlaps: bool = Form(False),
    patent_tanimoto_cutoff: float = Form(0.60),
    qsar_model_id: Optional[int] = Form(None),
    run_admet: bool = Form(True),
    top_n: int = Form(30),
    alert_suites: str = Form(""),
    prune_high_alerts: bool = Form(False),
    prune_ecotox_hazards: bool = Form(False),
    prune_pmt_vpvm: bool = Form(False),
    prune_tfa_triazole: bool = Form(False),
    prune_eu_non_approvable: bool = Form(False),
    max_per_scaffold: int = Form(0),
    reward_scaffold_hops: bool = Form(False),
    skip_moa_public_harvest: bool = Form(False),
    working_set_json: str = Form(""),
    required_smarts: str = Form(""),
    custom_mw_min: Optional[float] = Form(None),
    custom_mw_max: Optional[float] = Form(None),
    custom_clogp_min: Optional[float] = Form(None),
    custom_clogp_max: Optional[float] = Form(None),
    custom_tpsa_max: Optional[float] = Form(None),
    prune_in_planta_bottlenecks: bool = Form(False),
    prune_high_herg: bool = Form(False),
    prune_high_dili_ames: bool = Form(False),
    require_cns_mpo_4: bool = Form(False),
    prune_ema_era_risk: bool = Form(False),
    ranking_mode: str = Form("composite"),
    al_strategy: str = Form("balanced"),
    enrich_ctx_top_hits: bool = Form(False),
    ctx_top_n: int = Form(15),
):
    file_bytes: Optional[bytes] = None
    filename = ""
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded library exceeds 15 MB limit.")
        filename = file.filename

    uploaded_cands, _ = parse_uploaded_library(file_bytes, filename, raw_smiles_text)
    seed_list = [s.strip() for s in brics_seed_smiles.replace(",", "\n").splitlines() if s.strip()]
    excl_smi_list = [s.strip() for s in exclude_smiles.replace(",", "\n").splitlines() if s.strip()]
    excl_id_list: List[int] = []
    for tok in exclude_doc2mol_ids.replace(" ", ",").split(","):
        if tok.strip().isdigit():
            excl_id_list.append(int(tok.strip()))
    custom_ds_id_list: List[int] = []
    for tok in custom_dataset_ids.replace(" ", ",").split(","):
        if tok.strip().isdigit():
            custom_ds_id_list.append(int(tok.strip()))
    suite_list = [s.strip() for s in alert_suites.replace(" ", ",").split(",") if s.strip()]
    ws_cands: List[Dict[str, str]] = []
    if (working_set_json or "").strip():
        try:
            raw_ws = json.loads(working_set_json)
            if isinstance(raw_ws, list):
                for idx, it in enumerate(raw_ws):
                    if isinstance(it, dict) and str(it.get("smiles") or "").strip():
                        ws_cands.append(
                            {
                                "name": str(it.get("name") or f"Working Set #{idx + 1}").strip(),
                                "smiles": str(it.get("smiles")).strip(),
                                "source": "Working Set",
                            }
                        )
        except Exception:
            pass

    def _worker():
        conn = get_mollab_connection()
        try:
            return run_wide_net_screen(
                conn,
                run_name=run_name,
                domain_profile=domain_profile,
                include_starter_library=include_starter_library,
                include_local_agro_pool=include_local_agro_pool,
                source_project_id=source_project_id,
                custom_dataset_ids=custom_ds_id_list or None,
                custom_dataset_limit=custom_dataset_limit,
                moa_group_code=moa_group_code,
                uploaded_candidates=uploaded_cands,
                working_set_candidates=ws_cands or None,
                public_query=public_query,
                public_limit=public_limit,
                skip_moa_public_harvest=skip_moa_public_harvest,
                brics_seed_smiles=seed_list,
                brics_max_generated=brics_max_generated,
                reference_smiles=reference_smiles,
                use_3d_usrcat=use_3d_usrcat,
                exclude_doc2mol_ids=excl_id_list,
                exclude_smiles=excl_smi_list,
                filter_patent_overlaps=filter_patent_overlaps,
                patent_tanimoto_cutoff=patent_tanimoto_cutoff,
                qsar_model_id=qsar_model_id,
                run_admet=run_admet,
                top_n=top_n,
                alert_suites=suite_list or None,
                prune_high_alerts=prune_high_alerts,
                prune_ecotox_hazards=prune_ecotox_hazards,
                prune_pmt_vpvm=prune_pmt_vpvm,
                prune_tfa_triazole=prune_tfa_triazole,
                prune_eu_non_approvable=prune_eu_non_approvable,
                max_per_scaffold=max_per_scaffold,
                reward_scaffold_hops=reward_scaffold_hops,
                required_smarts=required_smarts,
                custom_mw_min=custom_mw_min,
                custom_mw_max=custom_mw_max,
                custom_clogp_min=custom_clogp_min,
                custom_clogp_max=custom_clogp_max,
                custom_tpsa_max=custom_tpsa_max,
                prune_in_planta_bottlenecks=prune_in_planta_bottlenecks,
                prune_high_herg=prune_high_herg,
                prune_high_dili_ames=prune_high_dili_ames,
                require_cns_mpo_4=require_cns_mpo_4,
                prune_ema_era_risk=prune_ema_era_risk,
                ranking_mode=ranking_mode,
                al_strategy=al_strategy,
                enrich_ctx_top_hits=enrich_ctx_top_hits,
                ctx_top_n=ctx_top_n,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.get("/discovery/runs", response_model=List[DiscoveryRunSummary])
def get_discovery_runs_list(limit: int = Query(30, ge=1, le=100)):
    conn = get_mollab_connection()
    try:
        return list_discovery_runs(conn, limit=limit)
    finally:
        conn.close()

@router.get("/discovery/runs/{run_id}", response_model=WideNetScreenResponse)
def get_discovery_run_detail(run_id: int):
    conn = get_mollab_connection()
    try:
        row = get_discovery_run(conn, run_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Discovery run #{run_id} not found.")
        return row
    finally:
        conn.close()

@router.delete("/discovery/runs/{run_id}", response_model=DeleteResultResponse)
def remove_discovery_run(run_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_discovery_run(conn, run_id), "id": run_id}
    finally:
        conn.close()

@router.get("/qsar/experimental-extract", response_model=ExperimentalQsarExtractResponse)
def extract_experimental_qsar_endpoint(
    endpoint_key: str = Query("log_kow"),
    max_klimisch: Optional[int] = Query(2, ge=1, le=4),
    include_oecd: bool = Query(True),
    include_wetlab: bool = Query(True),
    custom_query: str = Query(""),
):
    conn = get_mollab_connection()
    try:
        return extract_experimental_qsar_dataset(
            conn,
            endpoint_key=endpoint_key,
            max_klimisch=max_klimisch,
            include_oecd=include_oecd,
            include_wetlab=include_wetlab,
            custom_query=custom_query,
        )
    finally:
        conn.close()

@router.get("/qsar/dmta-parity", response_model=DmtaParityResponse)
def get_dmta_parity_endpoint(
    project_id: Optional[int] = Query(None),
    endpoint: str = Query("all"),
    use_demo_benchmark: bool = Query(False),
):
    conn = get_mollab_connection()
    try:
        return compute_dmta_parity(
            conn,
            project_id=project_id,
            endpoint=endpoint,
            use_demo_benchmark=use_demo_benchmark,
        )
    finally:
        conn.close()


@router.get("/featurizers", response_model=FeaturizersStatusResponse)
def list_featurizers_endpoint():
    conn = get_mollab_connection()
    try:
        return list_available_featurizers(conn)
    finally:
        conn.close()

@router.post("/featurizers/benchmark", response_model=FeaturizerBenchmarkResponse)
async def benchmark_featurizers_endpoint(payload: FeaturizerBenchmarkRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_featurizer_benchmark(
                conn,
                source_kind=payload.source_kind,
                builtin_key=payload.builtin_key,
                custom_dataset_id=payload.custom_dataset_id,
                qsar_model_id=payload.qsar_model_id,
                doc2mol_extraction_ids=payload.doc2mol_extraction_ids,
                project_id=payload.project_id,
                labeled_text=payload.labeled_text,
                featurizer_keys=payload.featurizer_keys,
                split_mode=payload.split_mode,
                n_splits=payload.n_splits,
                task_type=payload.task_type,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/qsar/audit-dataset", response_model=Dict[str, Any])
def audit_qsar_dataset_endpoint(payload: Dict[str, Any]):
    from ..qsar_hygiene import audit_qsar_dataset

    try:
        return audit_qsar_dataset(
            csv_text=payload.get("csv_text"),
            rows=payload.get("rows"),
            smiles_col=str(payload.get("smiles_col") or ""),
            target_col=str(payload.get("target_col") or ""),
            name_col=str(payload.get("name_col") or ""),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/qsar/active-learning-batch", response_model=Dict[str, Any])
def active_learning_batch_endpoint(payload: Dict[str, Any]):
    from ..qsar_hygiene import pick_active_learning_batch

    conn = get_mollab_connection()
    try:
        model_id = int(payload.get("model_id") or 0)
        if model_id <= 0:
            raise ValueError("Select a valid trained QSAR model.")
        candidates = payload.get("candidates") or []
        return pick_active_learning_batch(
            conn,
            model_id=model_id,
            candidates=candidates,
            batch_size=int(payload.get("batch_size") or 6),
            explore_weight=float(payload.get("explore_weight") if payload.get("explore_weight") is not None else 0.5),
            diversity_weight=float(payload.get("diversity_weight") if payload.get("diversity_weight") is not None else 0.35),
            goal=str(payload.get("goal") or "maximize"),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()
