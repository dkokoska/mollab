"""Analytical Chemistry & Spectroscopy Router (IR, Quantum Vibrations, MS, NMR, Instrument Upload, Mystery Game)."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool

from ..analytical_tools import (
    compute_hplc_method_scout,
    compute_hrms_watchlist,
)
from ..db import get_mollab_connection
from ..instrument_io import (
    SAMPLE_INSTRUMENT_DATASETS,
    load_sample_instrument_dataset,
    parse_and_analyze_upload,
)
from ..models import (
    CachedPayloadResponse,
    HighlightSvgResponse,
    HplcScoutRequest,
    HplcScoutResponse,
    HrmsWatchlistRequest,
    HrmsWatchlistResponse,
    MysteryCheckRequest,
    NmrImpuritiesRequest,
    NmrRankCandidatesRequest,
    QnmrPurityRequest,
    QuantumIrRequest,
    SampleDatasetRequest,
    SpectraAnalyzeRequest,
    SpectraHighlightRequest,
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


@router.post("/analyze", response_model=Dict[str, Any])
def analyze_spectra(req: SpectraAnalyzeRequest):
    try:
        return compute_analytical_bundle(req.smiles, name=req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/highlight-svg", response_model=HighlightSvgResponse)
def highlight_spectra_svg(req: SpectraHighlightRequest):
    try:
        svg = render_highlighted_mol_svg(req.smiles, atom_indices=req.atom_indices, color=req.color)
        return {"svg": svg}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/quantum-ir/cached", response_model=CachedPayloadResponse)
def read_cached_quantum_ir(smiles: str = Query(...)):
    conn = get_mollab_connection()
    try:
        res = get_cached_quantum_ir(conn, smiles)
        return {"cached": bool(res is not None), "result": res}
    finally:
        conn.close()


@router.post("/quantum-ir", response_model=Dict[str, Any])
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


@router.post("/hrms-watchlist", response_model=HrmsWatchlistResponse)
def run_hrms_watchlist(req: HrmsWatchlistRequest):
    conn = get_mollab_connection()
    try:
        return compute_hrms_watchlist(
            conn,
            req.smiles,
            name=req.name,
            domain_profile=req.domain_profile,
            observed_mz=req.observed_mz,
            polarity=req.polarity,
            ppm_tol=req.ppm_tol,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/hplc-scout", response_model=HplcScoutResponse)
def run_hplc_scout(req: HplcScoutRequest):
    try:
        return compute_hplc_method_scout(
            req.smiles,
            name=req.name,
            domain_profile=req.domain_profile,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/presets", response_model=Dict[str, Any])
def read_spectra_presets():
    return {
        "presets": SPECTRA_PRESETS,
        "sample_datasets": SAMPLE_INSTRUMENT_DATASETS,
    }


@router.post("/sample-dataset", response_model=Dict[str, Any])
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


@router.post("/upload", response_model=Dict[str, Any])
async def upload_instrument_trace(
    file: UploadFile = File(...),
    modality_hint: str = Form("auto"),
    baseline_correct: bool = Form(True),
    prominence_pct: float = Form(5.0),
    compare_smiles: str = Form(""),
):
    raw = await file.read(25 * 1024 * 1024 + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Instrument file exceeds 25 MB limit.")

    try:
        return await run_in_threadpool(
            parse_and_analyze_upload,
            filename=file.filename or "instrument_data",
            raw_bytes=raw,
            modality_hint=modality_hint,
            baseline_correct=baseline_correct,
            prominence_pct=prominence_pct,
            compare_smiles=compare_smiles.strip() or None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/mystery", response_model=Dict[str, Any])
def read_mystery_puzzles():
    return {"puzzles": list_mystery_puzzles()}


@router.post("/mystery/check", response_model=Dict[str, Any])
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


@router.post("/nmr-impurities", response_model=Dict[str, Any])
def flag_nmr_impurities_endpoint(req: NmrImpuritiesRequest):
    from ..nmr_tools import flag_nmr_impurities

    return flag_nmr_impurities(
        peaks_ppm=req.peaks_ppm,
        solvent=req.solvent,
        nucleus=req.nucleus,
        tolerance_ppm=req.tolerance_ppm,
    )


@router.post("/qnmr-purity", response_model=Dict[str, Any])
def qnmr_purity_endpoint(req: QnmrPurityRequest):
    from ..nmr_tools import compute_qnmr_purity

    try:
        return compute_qnmr_purity(
            analyte_integral=req.analyte_integral,
            std_integral=req.std_integral,
            analyte_protons=req.analyte_protons,
            std_protons=req.std_protons,
            analyte_mw=req.analyte_mw,
            std_mw=req.std_mw,
            analyte_mass_mg=req.analyte_mass_mg,
            std_mass_mg=req.std_mass_mg,
            std_purity_pct=req.std_purity_pct,
            analyte_smiles=req.analyte_smiles,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/nmr-rank-candidates", response_model=Dict[str, Any])
def rank_nmr_candidates_endpoint(req: NmrRankCandidatesRequest):
    from ..nmr_tools import rank_nmr_candidates

    try:
        return rank_nmr_candidates(
            exp_h_ppm=req.exp_h_ppm,
            exp_c_ppm=req.exp_c_ppm,
            candidates=[{"name": c.name, "smiles": c.smiles} for c in req.candidates],
            solvent=req.solvent,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
