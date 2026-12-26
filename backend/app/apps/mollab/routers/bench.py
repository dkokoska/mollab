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
from ..wetlab_assays import (
    WETLAB_ASSAY_PRESETS,
    fit_adme_assay,
    fit_env_fate_assay,
    fit_plate_potency_assay,
)
from ..models import (
    AdmeAssayRequest,
    BenchRecipeRequest,
    CalibrationRequest,
    EnvFateAssayRequest,
    FormulationRequest,
    KineticsFitRequest,
    PlatePotencyAssayRequest,
    TitrationRequest,
    TlcSimulateRequest,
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


@router.get("/assays/presets", response_model=Dict[str, Any])
def read_wetlab_assay_presets():
    return WETLAB_ASSAY_PRESETS


@router.post("/adme", response_model=Dict[str, Any])
def run_bench_adme_assay(req: AdmeAssayRequest):
    try:
        return fit_adme_assay(
            req.assay_type,
            csv_text=req.csv_text,
            species=req.species,
            protein_mg_ml=req.protein_mg_ml,
            assay_format=req.assay_format,
            c0_donor=req.c0_donor,
            c_acceptor_ab=req.c_acceptor_ab,
            c_donor_end_ab=req.c_donor_end_ab,
            c_acceptor_ba=req.c_acceptor_ba,
            c_donor_end_ba=req.c_donor_end_ba,
            area_cm2=req.area_cm2,
            vol_acceptor_ml=req.vol_acceptor_ml,
            vol_donor_ml=req.vol_donor_ml,
            time_sec=req.time_sec,
            c_buffer=req.c_buffer,
            c_plasma=req.c_plasma,
            c_t0=req.c_t0,
            dilution_factor=req.dilution_factor,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/plate-potency", response_model=Dict[str, Any])
def run_bench_plate_potency_assay(req: PlatePotencyAssayRequest):
    try:
        return fit_plate_potency_assay(
            req.assay_type,
            csv_text=req.csv_text,
            pos_ctrl_col=req.pos_ctrl_col,
            neg_ctrl_col=req.neg_ctrl_col,
            hit_threshold_pct=req.hit_threshold_pct,
            signal_direction=req.signal_direction,
            comparison_mode=req.comparison_mode,
            label_a=req.label_a,
            label_b=req.label_b,
            x_unit=req.x_unit,
            y_unit=req.y_unit,
            ic50_nm=req.ic50_nm,
            substrate_um=req.substrate_um,
            km_um=req.km_um,
            mechanism=req.mechanism,
            alpha=req.alpha,
            enzyme_conc_nm=req.enzyme_conc_nm,
            drug_a_name=req.drug_a_name,
            drug_b_name=req.drug_b_name,
            unit_a=req.unit_a,
            unit_b=req.unit_b,
            synergy_goal=req.synergy_goal,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/env-fate", response_model=Dict[str, Any])
def run_bench_env_fate_assay(req: EnvFateAssayRequest):
    try:
        return fit_env_fate_assay(
            req.assay_type,
            csv_text=req.csv_text,
            oc_pct=req.oc_pct,
            smiles=req.smiles,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/tlc-simulate", response_model=Dict[str, Any])
def run_bench_tlc_simulate(req: TlcSimulateRequest):
    from ..tlc_sim import simulate_tlc_plate

    try:
        return simulate_tlc_plate(
            compounds=[{"name": c.name, "smiles": c.smiles} for c in req.compounds],
            eluent_system=req.eluent_system,
            polar_pct=req.polar_pct,
            modifier=req.modifier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
