"""Analytical Chemistry & Spectroscopy Router (IR, Quantum Vibrations, MS, NMR, Instrument Upload, Mystery Game)."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from ..db import get_mollab_connection
from ..instrument_io import (
    SAMPLE_INSTRUMENT_DATASETS,
    load_sample_instrument_dataset,
    parse_and_analyze_upload,
)
from ..spectra import (
    SPECTRA_PRESETS,
    check_mystery_answer,
    compute_analytical_bundle,
    compute_quantum_ir,
    get_cached_quantum_ir,
    list_mystery_puzzles,
    render_highlighted_mol_svg,
)

router = APIRouter(prefix="/spectra", tags=["spectra"])


class SpectraAnalyzeRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""


class SpectraHighlightRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    atom_indices: List[int] = Field(default_factory=list)
    color: str = "cyan"


class QuantumIrRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    force: bool = False


class SampleDatasetRequest(BaseModel):
    dataset_id: str
    baseline_correct: bool = True
    prominence_pct: float = 5.0
    compare_smiles: Optional[str] = None


class MysteryCheckRequest(BaseModel):
    puzzle_id: str
    guess: str


@router.post("/analyze")
def analyze_spectra(req: SpectraAnalyzeRequest):
    try:
        return compute_analytical_bundle(req.smiles, name=req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/highlight-svg")
def highlight_spectra_svg(req: SpectraHighlightRequest):
    try:
        svg = render_highlighted_mol_svg(req.smiles, atom_indices=req.atom_indices, color=req.color)
        return {"svg": svg}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/quantum-ir/cached")
def read_cached_quantum_ir(smiles: str = Query(...)):
    conn = get_mollab_connection()
    try:
        res = get_cached_quantum_ir(conn, smiles)
        return {"cached": bool(res is not None), "result": res}
    finally:
        conn.close()


@router.post("/quantum-ir")
async def run_quantum_ir(req: QuantumIrRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return compute_quantum_ir(conn, req.smiles, force=req.force)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/presets")
def read_spectra_presets():
    return {
        "presets": SPECTRA_PRESETS,
        "sample_datasets": SAMPLE_INSTRUMENT_DATASETS,
    }


@router.post("/sample-dataset")
def run_sample_dataset(req: SampleDatasetRequest):
    try:
        return load_sample_instrument_dataset(
            req.dataset_id,
            baseline_correct=req.baseline_correct,
            prominence_pct=req.prominence_pct,
            compare_smiles=req.compare_smiles,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/upload")
async def upload_instrument_trace(
    file: UploadFile = File(...),
    modality_hint: str = Form("auto"),
    baseline_correct: bool = Form(True),
    prominence_pct: float = Form(5.0),
    compare_smiles: str = Form(""),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Instrument file exceeds 25 MB limit.")

    try:
        return parse_and_analyze_upload(
            filename=file.filename or "instrument_data",
            raw_bytes=raw,
            modality_hint=modality_hint,
            baseline_correct=baseline_correct,
            prominence_pct=prominence_pct,
            compare_smiles=compare_smiles.strip() or None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/mystery")
def read_mystery_puzzles():
    return {"puzzles": list_mystery_puzzles()}


@router.post("/mystery/check")
def submit_mystery_answer(req: MysteryCheckRequest):
    conn = get_mollab_connection()
    try:
        return check_mystery_answer(conn, req.puzzle_id, req.guess)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()
