"""Bench & Equilibria Lab Router (pH Titration, Calibration LOD/LOQ, Kinetics/IC50, Stock & Buffer Recipes)."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..bench import (
    BENCH_PRESETS,
    compute_bench_recipe,
    compute_ph_titration,
    fit_assay_kinetics,
    fit_calibration_curve,
)
from ..formulation import compute_formulation_profile

router = APIRouter(prefix="/bench", tags=["bench"])


class TitrationRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    target_ph: float = 7.4
    override_pka: Optional[List[float]] = None


class CalibrationRequest(BaseModel):
    csv_text: str = Field(..., min_length=3)
    weighting: str = "none"
    conc_unit: str = "µM"
    signal_unit: str = "mAU"
    unknown_signals: Optional[List[float]] = None


class KineticsFitRequest(BaseModel):
    model_type: str = "ic50_4pl"
    csv_text: str = Field(..., min_length=3)
    x_unit: str = ""
    y_unit: str = ""


class BenchRecipeRequest(BaseModel):
    mode: str = "stock"
    smiles: str = ""
    name: str = ""
    mw_g_mol: Optional[float] = None
    target_conc: float = 10.0
    conc_unit: str = "mM"
    target_volume: float = 1.0
    volume_unit: str = "mL"
    purity_pct: float = 100.0
    salt_factor: float = 1.0
    stock_solvent: str = "DMSO"
    top_assay_conc_um: float = 100.0
    dilution_factor: float = 3.0
    dilution_steps: int = 8
    well_volume_ul: float = 100.0
    buffer_id: str = "phosphate"
    buffer_ph: float = 7.4
    buffer_molarity_mm: float = 50.0
    buffer_volume_ml: float = 500.0


class FormulationRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    lens: str = "pharma"
    dose_mg: float = 100.0
    salt_id: str = "free"
    melting_point_c: Optional[float] = None
    spray_ph: float = 6.5
    water_hardness_ppm: float = 150.0
    adjuvant_id: str = "none"


@router.post("/formulation")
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


@router.get("/presets")
def read_bench_presets():
    return BENCH_PRESETS


@router.post("/titration")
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


@router.post("/calibration")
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


@router.post("/kinetics")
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


@router.post("/recipe")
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
