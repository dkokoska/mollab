"""Datasets, Zenodo Connector, Wet-Lab Assay Feedback, Public Harvest & Starter Deck Router."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool

from ..assay_feedback import import_wetlab_assay_feedback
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
from ..db import get_mollab_connection
from ..models import (
    AssayFeedbackImportRequest,
    AssayFeedbackImportResponse,
    CustomDatasetPreviewResponse,
    CustomDatasetRecord,
    CustomDatasetSearchRequest,
    CustomDatasetSearchResponse,
    CustomDatasetsListResponse,
    DeleteResultResponse,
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
from ..public_harvest import (
    import_harvested_compounds,
    list_public_harvest_presets,
    run_public_harvest,
)
from ..starter_deck import browse_starter_deck, pick_random_starter

router = APIRouter()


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


@router.delete("/custom-datasets/{dataset_id}", response_model=DeleteResultResponse)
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
