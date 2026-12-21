"""Bench & Equilibria Lab Router (pH Titration, Calibration LOD/LOQ, Kinetics/IC50, Stock & Buffer Recipes)."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, HTTPException

from ..bench import (
    BENCH_PRESETS,
    compute_bench_recipe,
    compute_ph_titration,
    fit_assay_kinetics,
    fit_calibration_curve,
)
from ..formulation import compute_formulation_profile
from ..models import (
    BenchRecipeRequest,
    CalibrationRequest,
    FormulationRequest,
    KineticsFitRequest,
    TitrationRequest,
)

router = APIRouter(prefix="/bench", tags=["bench"])


@router.post("/formulation", response_model=Dict[str, Any])
def run_bench_formulation(req: FormulationRequest):
    try:
        return compute_formulation_profile(
            smiles=req.smiles,
            name=req.name,
            lens=req.lens,
            dose_mg=req.dose_mg,
            salt_id=req.salt_id,
            melting_point_c=req.melting_point_c,
            spray_ph=req.spray_ph,
            water_hardness_ppm=req.water_hardness_ppm,
            adjuvant_id=req.adjuvant_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/presets", response_model=Dict[str, Any])
def read_bench_presets():
    return BENCH_PRESETS


@router.post("/titration", response_model=Dict[str, Any])
def run_bench_titration(req: TitrationRequest):
    try:
        return compute_ph_titration(
            smiles=req.smiles,
            name=req.name,
            target_ph=req.target_ph,
            override_pka=req.override_pka,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/calibration", response_model=Dict[str, Any])
def run_bench_calibration(req: CalibrationRequest):
    try:
        return fit_calibration_curve(
            csv_text=req.csv_text,
            weighting=req.weighting,
            conc_unit=req.conc_unit,
            signal_unit=req.signal_unit,
            unknown_signals=req.unknown_signals,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/kinetics", response_model=Dict[str, Any])
def run_bench_kinetics(req: KineticsFitRequest):
    try:
        return fit_assay_kinetics(
            model_type=req.model_type,
            csv_text=req.csv_text,
            x_unit=req.x_unit,
            y_unit=req.y_unit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/recipe", response_model=Dict[str, Any])
def run_bench_recipe(req: BenchRecipeRequest):
    try:
        return compute_bench_recipe(
            mode=req.mode,
            smiles=req.smiles,
            name=req.name,
            mw_g_mol=req.mw_g_mol,
            target_conc=req.target_conc,
            conc_unit=req.conc_unit,
            target_volume=req.target_volume,
            volume_unit=req.volume_unit,
            purity_pct=req.purity_pct,
            salt_factor=req.salt_factor,
            stock_solvent=req.stock_solvent,
            top_assay_conc_um=req.top_assay_conc_um,
            dilution_factor=req.dilution_factor,
            dilution_steps=req.dilution_steps,
            well_volume_ul=req.well_volume_ul,
            buffer_id=req.buffer_id,
            buffer_ph=req.buffer_ph,
            buffer_molarity_mm=req.buffer_molarity_mm,
            buffer_volume_ml=req.buffer_volume_ml,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
