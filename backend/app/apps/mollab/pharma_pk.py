"""Pharma Clinical PK Translation (In Vitro -> Human Dose) & Virtual Populations Engine."""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

import numpy as np

from .pbpk import simulate_pbpk


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(val)))


def _status_from_score(score: float) -> str:
    if score >= 70.0:
        return "Pass"
    if score >= 45.0:
        return "Watch"
    return "Bottleneck"


def _extract_admet_prob(admet_res: Optional[Dict[str, Any]], key: str, default: float) -> float:
    if not isinstance(admet_res, dict):
        return default
    endpoints = admet_res.get("endpoints")
    if isinstance(endpoints, list):
        for ep in endpoints:
            if isinstance(ep, dict) and str(ep.get("key") or ep.get("id") or "") == key:
                try:
                    return float(ep.get("raw_value", default))
                except (TypeError, ValueError):
                    return default
    preds = admet_res.get("predictions")
    if isinstance(preds, dict) and key in preds:
        try:
            return float(preds[key])
        except (TypeError, ValueError):
            return default
    return default


def _estimate_kpuu_brain(
    clogp: float,
    tpsa: float,
    hbd: int,
    pgp_prob: float,
    bbb_prob: float,
) -> float:
    """Heuristic unbound brain-to-plasma ratio Kp,uu,brain."""
    # Strong CNS compounds typically have TPSA < 75, HBD <= 2, low P-gp efflux
    base = 0.85 * (0.35 + 0.65 * bbb_prob)
    if tpsa > 75:
        base *= math.exp(-0.022 * (tpsa - 75.0))
    if hbd >= 2:
        base *= 0.72 ** (hbd - 1)
    if pgp_prob > 0.45:
        base *= max(0.12, 1.0 - 0.85 * (pgp_prob - 0.35))
    if clogp > 5.0:
        base *= 0.8
    return round(_clamp(base, 0.02, 1.35), 3)


def diagnose_pharma_clinical_translation(
    chem_profile: Dict[str, Any],
    admet_res: Optional[Dict[str, Any]] = None,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """6-barrier oral/CNS translation diagnostic, unbound target-occupancy human dose, and FIH allometry."""
    p = params or {}
    desc = chem_profile["descriptors"]
    mw = max(50.0, float(desc.get("mw", 350.0)))
    clogp = float(desc.get("clogp", 2.5))
    tpsa = float(desc.get("tpsa", 65.0))
    hbd = int(desc.get("hbd", 1))

    priors = (admet_res or {}).get("pbpk_priors") if isinstance(admet_res, dict) else None
    if not isinstance(priors, dict):
        priors = {}

    fup = _clamp(float(p.get("fup") or priors.get("fup", 0.25)), 0.002, 1.0)
    cl_int = _clamp(float(p.get("cl_int_ul_min_mg") or priors.get("cl_int_ul_min_mg", 14.0)), 0.05, 1500.0)
    fa = _clamp(float(p.get("fa") or priors.get("fa", 0.82)), 0.05, 1.0)

    pgp_prob = _clamp(_extract_admet_prob(admet_res, "Pgp_Broccatelli", 0.30 if tpsa > 80 or hbd >= 3 else 0.18), 0.01, 0.99)
    bbb_prob = _clamp(_extract_admet_prob(admet_res, "BBB_Martins", 0.82 if tpsa < 70 and hbd <= 2 else 0.28), 0.01, 0.99)
    herg_prob = _clamp(_extract_admet_prob(admet_res, "hERG", 0.20), 0.01, 0.99)
    kp_uu_brain = _estimate_kpuu_brain(clogp, tpsa, hbd, pgp_prob, bbb_prob)

    ic50_nm = _clamp(float(p.get("ic50_nm", 50.0)), 0.1, 50_000.0)
    target_organ = str(p.get("target_organ") or "plasma").strip().lower()
    if target_organ not in ("plasma", "brain", "liver", "lung"):
        target_organ = "plasma"
    regimen = str(p.get("regimen") or "qd").strip().lower()
    if regimen not in ("qd", "bid"):
        regimen = "qd"
    route = str(p.get("route") or "oral").strip().lower()
    if route not in ("oral", "sc_depot", "im_depot", "iv_bolus"):
        route = "oral"
    target_occ_pct = _clamp(float(p.get("target_occupancy_pct", 80.0)), 25.0, 95.0)
    rat_noael_mg_kg = _clamp(float(p.get("rat_noael_mg_kg", 30.0)), 0.5, 1000.0)
    safety_factor = _clamp(float(p.get("safety_factor", 10.0)), 1.0, 100.0)

    # ── 1. Steady-state reference PBPK (100 mg) to derive exact unbound exposure ──
    interval_hr = 24.0 if regimen == "qd" else 12.0
    n_doses = 5 if regimen == "qd" else 8
    sim_hours = interval_hr * n_doses
    ref_dose = 100.0
    base_res = simulate_pbpk(
        {
            "dose_mg": ref_dose,
            "route": route,
            "interval_hours": interval_hr,
            "num_doses": n_doses,
            "sim_hours": sim_hours,
            "use_admet_priors": True,
            "fup": fup,
            "cl_int_ul_min_mg": cl_int,
            "fa": fa,
        },
        chem_profile,
        priors,
    )

    er = float(base_res["nca"]["extraction_ratio"])
    cl_l_hr = max(0.05, float(base_res["nca"]["cl_hepatic_l_hr"]) + float(base_res["nca"]["cl_renal_l_hr"]))
    vss_l = max(1.0, float(base_res["nca"]["vss_l_kg"]) * 70.0)
    t_half_hr = float(base_res["nca"]["half_life_hr"] or (0.693 * vss_l / cl_l_hr))
    f_pct = float(base_res["nca"]["bioavailability_pct"])

    # Isolate final steady-state dosing interval
    t_all = np.asarray(base_res["time_hr"], dtype=float)
    last_start = sim_hours - interval_hr
    mask = t_all >= (last_start - 1e-6)
    t_ss = t_all[mask] - last_start
    if target_organ == "plasma":
        conc_ng_ml = np.asarray(base_res["plasma_ng_ml"], dtype=float)[mask]
        cu_factor = fup
    elif target_organ == "brain":
        conc_ng_ml = np.asarray(base_res["plasma_ng_ml"], dtype=float)[mask]
        cu_factor = fup * kp_uu_brain
    else:
        conc_ng_ml = np.asarray(base_res["organ_ng_ml"][target_organ], dtype=float)[mask]
        # Free fraction adjusted conservatively for high-lipid organ partitioning
        kp_org = next((row["kp"] for row in base_res["kp_table"] if row["tissue"] == target_organ), 1.0)
        cu_factor = fup / max(0.5, float(kp_org) ** 0.35)

    # Convert ng/mL -> nM: (ng/mL) * 1000 / mw
    cu_nm_ref = conc_ng_ml * cu_factor * 1000.0 / mw
    target_cu_trough = ic50_nm * (target_occ_pct / max(1.0, 100.0 - target_occ_pct))
    ref_ctrough = max(0.05, float(np.min(cu_nm_ref)) if cu_nm_ref.size else 1.0)
    raw_dose_mg = ref_dose * (target_cu_trough / ref_ctrough)
    predicted_dose_mg = round(_clamp(raw_dose_mg, 1.0, 2000.0), 1)
    daily_dose_mg = predicted_dose_mg * (2.0 if regimen == "bid" else 1.0)

    scale = predicted_dose_mg / ref_dose
    cu_nm = cu_nm_ref * scale
    occ_pct = 100.0 * cu_nm / (cu_nm + ic50_nm)
    cmax_free_nm = float(np.max(cu_nm)) if cu_nm.size else 0.0
    ctrough_free_nm = float(np.min(cu_nm)) if cu_nm.size else 0.0

    # Time above IC50 and IC90 during one steady-state interval
    dt = np.diff(t_ss) if t_ss.size > 1 else np.asarray([0.0])
    cu_mid = 0.5 * (cu_nm[:-1] + cu_nm[1:]) if cu_nm.size > 1 else np.asarray([0.0])
    ic90_nm = 9.0 * ic50_nm
    time_above_ic50 = float(np.sum(dt[cu_mid >= ic50_nm])) if dt.size else 0.0
    time_above_ic90 = float(np.sum(dt[cu_mid >= ic90_nm])) if dt.size else 0.0

    # hERG Redfern 30x margin (user IC50 or conservative heuristic from hERG probability)
    herg_ic50_um_in = p.get("herg_ic50_um")
    if herg_ic50_um_in is not None and float(herg_ic50_um_in) > 0:
        herg_ic50_nm = float(herg_ic50_um_in) * 1000.0
        herg_source = "User IC50"
    else:
        herg_ic50_nm = 1000.0 if herg_prob >= 0.7 else 4500.0 if herg_prob >= 0.45 else 18_000.0
        herg_source = "ADMET-AI Est."
    plasma_cmax_free_nm = float(np.max(np.asarray(base_res["plasma_ng_ml"], dtype=float)[mask])) * scale * fup * 1000.0 / mw
    herg_margin = round(herg_ic50_nm / max(0.01, plasma_cmax_free_nm), 1)
    dili_flag = bool(daily_dose_mg >= 100.0 and clogp >= 3.0)

    # ── 2. 6-Barrier Oral / CNS Translation Diagnostic ──
    bcs_score = _clamp(95.0 - max(0.0, clogp - 2.2) * 18.0 - max(0.0, mw - 420.0) * 0.08, 12.0, 96.0)
    perm_score = _clamp(fa * 100.0 - max(0.0, tpsa - 90.0) * 0.55 - max(0.0, hbd - 2) * 9.0, 10.0, 98.0)
    pgp_score = _clamp((1.0 - pgp_prob) * 100.0, 8.0, 96.0)
    first_pass_score = _clamp((1.0 - er) * 100.0, 8.0, 96.0)
    fup_score = _clamp(20.0 + 78.0 * min(1.0, math.log10(fup * 1000.0) / 3.0), 10.0, 96.0)
    cns_score = _clamp(kp_uu_brain * 115.0, 8.0, 96.0)

    barriers: List[Dict[str, Any]] = [
        {
            "id": "bcs_solubility",
            "label": "BCS Solubility & Dissolution",
            "score": round(bcs_score, 1),
            "status": _status_from_score(bcs_score),
            "metric": f"cLogP {clogp:.2f} · MW {mw:.0f}",
            "plain": "Measures whether a pill dissolves fast enough in gut fluid to enter the bloodstream.",
            "chemist": "Lipophilicity > 3.5 or MW > 450 raises lattice/dissolution risk (BCS Class II/IV); consider solubilizers or polarity.",
        },
        {
            "id": "gut_permeability",
            "label": "Gut Membrane Permeability",
            "score": round(perm_score, 1),
            "status": _status_from_score(perm_score),
            "metric": f"fa {fa:.2f} · TPSA {tpsa:.0f} · HBD {hbd}",
            "plain": "Checks how easily the molecule crosses the intestinal wall into portal blood.",
            "chemist": "HBD ≤ 3 and TPSA < 90 Å² favor passive transcellular permeation; high PSA limits oral absorption.",
        },
        {
            "id": "pgp_efflux",
            "label": "P-gp Active Efflux Pump",
            "score": round(pgp_score, 1),
            "status": _status_from_score(pgp_score),
            "metric": f"P(P-gp) {pgp_prob * 100:.0f}%",
            "plain": "Flags whether cellular pumps kick the drug back out of the gut or brain barrier.",
            "chemist": "High P-gp substrate likelihood restricts gut absorption and suppresses CNS brain free concentration.",
        },
        {
            "id": "first_pass_hepatic",
            "label": "First-Pass Liver Extraction",
            "score": round(first_pass_score, 1),
            "status": _status_from_score(first_pass_score),
            "metric": f"ER {er * 100:.1f}% · F {f_pct:.0f}%",
            "plain": "Estimates how much of an oral dose survives its first trip through the liver.",
            "chemist": "Well-stirred hepatic ER > 50% severely erodes oral F%; SC/IM depot bypasses portal first-pass extraction.",
        },
        {
            "id": "free_fraction_fup",
            "label": "Plasma Protein Binding (fup)",
            "score": round(fup_score, 1),
            "status": _status_from_score(fup_score),
            "metric": f"fup {fup:.3f}",
            "plain": "Only unbound (free) drug can engage the target protein; protein-bound drug rides silently.",
            "chemist": "Very low fup (< 0.01) compresses free Cmax/Ctrough and magnifies dose required to hit IC50.",
        },
        {
            "id": "cns_bbb_kpuu",
            "label": "CNS Barrier (BBB Kp,uu)",
            "score": round(cns_score, 1),
            "status": _status_from_score(cns_score),
            "metric": f"Kp,uu {kp_uu_brain:.2f}",
            "plain": "Compares free drug level inside brain tissue versus blood plasma.",
            "chemist": "Target Kp,uu ≥ 0.30 for CNS programs; values < 0.15 reflect tight-junction polarity or active efflux.",
        },
    ]

    weakest = min(barriers, key=lambda b: b["score"])
    plain_summary = (
        f"Estimated {regimen.upper()} {route.replace('_', ' ').upper()} dose is {predicted_dose_mg:.0f} mg "
        f"to keep {target_organ} target occupancy ≥ {target_occ_pct:.0f}% at trough. "
        f"Top bottleneck: {weakest['label']} ({weakest['status']})."
    )
    chemist_summary = (
        f"Steady-state {target_organ} free Cmax {cmax_free_nm:.1f} nM / Ctrough {ctrough_free_nm:.1f} nM "
        f"(T>IC50 {time_above_ic50:.1f} h / {interval_hr:.0f} h), hERG margin {herg_margin:.1f}x ({herg_source}), "
        f"DILI Rule-of-2: {'FLAG' if dili_flag else 'Pass'}."
    )

    # ── 3. Preclinical -> FIH Allometric Scaling (CL ∝ W^0.75, Vss ∝ W^1.0) ──
    species_specs = [
        ("Mouse", 0.02, 12.3),
        ("Rat", 0.25, 6.2),
        ("Dog", 10.0, 1.8),
        ("Human", 70.0, 1.0),
    ]
    allometry: List[Dict[str, Any]] = []
    for sp_name, wt_kg, bsa_km_ratio in species_specs:
        wt_ratio = wt_kg / 70.0
        cl_sp = cl_l_hr * (wt_ratio ** 0.75)
        vss_sp = vss_l * wt_ratio
        th_sp = 0.693 * vss_sp / max(1e-5, cl_sp)
        allometry.append({
            "species": sp_name,
            "weight_kg": wt_kg,
            "cl_l_hr": round(cl_sp, 4 if wt_kg < 1 else 2),
            "cl_ml_min_kg": round((cl_sp * 1000.0 / 60.0) / wt_kg, 2),
            "vss_l": round(vss_sp, 3 if wt_kg < 1 else 1),
            "half_life_hr": round(th_sp, 2),
            "hed_factor": round(1.0 / bsa_km_ratio, 3),
        })

    # FDA Guidance for Industry: Rat NOAEL -> HED = NOAEL * (6 / 37)
    hed_mg_kg = rat_noael_mg_kg * (6.0 / 37.0)
    mrsd_mg = (hed_mg_kg * 70.0) / safety_factor

    return {
        "name": chem_profile["name"],
        "canonical_smiles": chem_profile["canonical_smiles"],
        "route": route,
        "regimen": regimen,
        "target_organ": target_organ,
        "ic50_nm": round(ic50_nm, 2),
        "target_occupancy_pct": round(target_occ_pct, 1),
        "kp_uu_brain": kp_uu_brain,
        "fup_used": round(fup, 4),
        "bioavailability_pct": round(f_pct, 1),
        "predicted_dose_mg": predicted_dose_mg,
        "daily_dose_mg": round(daily_dose_mg, 1),
        "cmax_free_nm": round(cmax_free_nm, 2),
        "ctrough_free_nm": round(ctrough_free_nm, 2),
        "time_above_ic50_hr": round(time_above_ic50, 2),
        "time_above_ic90_hr": round(time_above_ic90, 2),
        "interval_hours": interval_hr,
        "herg_ic50_nm": round(herg_ic50_nm, 0),
        "herg_source": herg_source,
        "herg_margin_fold": herg_margin,
        "herg_redfern_pass": bool(herg_margin >= 30.0),
        "dili_rule_of_two_flag": dili_flag,
        "weakest_barrier": weakest["label"],
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "barriers": barriers,
        "curve": [
            {
                "time_hr": round(float(t_ss[i]), 2),
                "cu_nm": round(float(cu_nm[i]), 2),
                "occupancy_pct": round(float(occ_pct[i]), 1),
            }
            for i in range(len(t_ss))
        ],
        "allometry": allometry,
        "fih": {
            "rat_noael_mg_kg": round(rat_noael_mg_kg, 2),
            "safety_factor": round(safety_factor, 1),
            "hed_mg_kg": round(hed_mg_kg, 2),
            "mrsd_mg": round(mrsd_mg, 1),
            "human_half_life_hr": round(t_half_hr, 2),
            "mrsd_to_eff_ratio": round(mrsd_mg / max(0.1, predicted_dose_mg), 2),
        },
    }


def simulate_pharma_populations(
    chem_profile: Dict[str, Any],
    admet_res: Optional[Dict[str, Any]] = None,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Monte Carlo virtual patient cohort (N=100) + 7-phenotype Special Populations & PGx matrix."""
    p = params or {}
    priors = (admet_res or {}).get("pbpk_priors") if isinstance(admet_res, dict) else None
    if not isinstance(priors, dict):
        priors = {}

    dose_mg = _clamp(float(p.get("dose_mg", 100.0)), 1.0, 5000.0)
    route = str(p.get("route") or "oral").strip().lower()
    if route not in ("oral", "iv_bolus", "iv_infusion", "sc_depot", "im_depot"):
        route = "oral"
    regimen = str(p.get("regimen") or "single").strip().lower()
    if regimen not in ("single", "qd", "bid"):
        regimen = "single"
    if regimen == "single":
        interval_hr, num_doses, sim_hr = 24.0, 1, _clamp(float(p.get("sim_hours", 24.0)), 6.0, 168.0)
    elif regimen == "qd":
        interval_hr, num_doses, sim_hr = 24.0, 5, _clamp(float(p.get("sim_hours", 120.0)), 24.0, 240.0)
    else:
        interval_hr, num_doses, sim_hr = 12.0, 6, _clamp(float(p.get("sim_hours", 72.0)), 24.0, 168.0)

    n_virtual = max(25, min(250, int(p.get("cohort_size", 100))))

    base_params: Dict[str, Any] = {
        "dose_mg": dose_mg,
        "route": route,
        "interval_hours": interval_hr,
        "num_doses": num_doses,
        "sim_hours": sim_hr,
        "body_weight_kg": 70.0,
        "use_admet_priors": True,
        "ddi_mode": "none",
        "hepatic_impairment": "normal",
        "renal_impairment": "normal",
        "food_state": "fasted",
        "_skip_baseline": True,
    }
    if p.get("fup") is not None:
        base_params["fup"] = float(p["fup"])
    if p.get("cl_int_ul_min_mg") is not None:
        base_params["cl_int_ul_min_mg"] = float(p["cl_int_ul_min_mg"])

    base_res = simulate_pbpk(base_params, chem_profile, priors)
    base_cmax = max(1e-3, float(base_res["nca"]["cmax_ng_ml"]))
    base_auc = max(1e-3, float(base_res["nca"]["auc_0_t_ng_hr_ml"]))
    base_t = np.asarray(base_res["time_hr"], dtype=float)
    base_c = np.asarray(base_res["plasma_ng_ml"], dtype=float)

    # ── 1. Vectorized Virtual Patient Cohort (N=100) anchored to exact PBPK baseline ──
    t_grid = np.linspace(0.0, sim_hr, 90)
    c_anchor = np.interp(t_grid, base_t, base_c)
    rng = np.random.default_rng(42)
    f_eff = np.exp(rng.normal(0.0, 0.15, n_virtual))
    cl_eff = np.exp(rng.normal(0.0, 0.34, n_virtual))
    vss_eff = np.exp(rng.normal(0.0, 0.22, n_virtual))
    bw_eff = np.exp(rng.normal(0.0, 0.16, n_virtual))

    # Scale exposure & rate shape per virtual patient deterministically
    scale_amp = (f_eff / (vss_eff * bw_eff))[:, None]
    time_stretch = (cl_eff / vss_eff)
    c_mat = np.zeros((n_virtual, len(t_grid)), dtype=float)
    for i in range(n_virtual):
        warped_t = t_grid * time_stretch[i]
        c_mat[i] = np.interp(warped_t, base_t, base_c, right=base_c[-1] * math.exp(-0.08 * max(0.0, warped_t[-1] - base_t[-1]))) * (f_eff[i] / (vss_eff[i] * bw_eff[i]))

    # Re-normalize median exactly to baseline curve so percentile bands center on PBPK truth
    med_raw = np.median(c_mat, axis=0)
    ratio = np.where(med_raw > 1e-6, c_anchor / np.maximum(med_raw, 1e-6), 1.0)
    c_mat = np.maximum(0.0, c_mat * ratio[None, :])

    p5 = np.percentile(c_mat, 5, axis=0)
    p25 = np.percentile(c_mat, 25, axis=0)
    p50 = np.percentile(c_mat, 50, axis=0)
    p75 = np.percentile(c_mat, 75, axis=0)
    p95 = np.percentile(c_mat, 95, axis=0)

    cmax_arr = np.max(c_mat, axis=1)
    auc_arr = np.trapezoid(c_mat, t_grid, axis=1) if hasattr(np, "trapezoid") else np.trapz(c_mat, t_grid, axis=1)
    cmax_cv = float(100.0 * np.std(cmax_arr) / max(1e-6, np.mean(cmax_arr)))
    auc_cv = float(100.0 * np.std(auc_arr) / max(1e-6, np.mean(auc_arr)))

    mec_in = p.get("mec_ng_ml")
    mtc_in = p.get("mtc_ng_ml")
    mec_ng_ml = float(mec_in) if (mec_in is not None and float(mec_in) > 0) else round(base_cmax * 0.20, 1)
    mtc_ng_ml = float(mtc_in) if (mtc_in is not None and float(mtc_in) > 0) else round(base_cmax * 1.45, 1)

    # Cohort therapeutic-window attainment across steady-state/peak-to-trough average
    c_avg_arr = auc_arr / max(1e-6, sim_hr)
    in_win = np.sum((c_avg_arr >= mec_ng_ml) & (cmax_arr <= mtc_ng_ml))
    sub = np.sum(c_avg_arr < mec_ng_ml)
    supra = np.sum(cmax_arr > mtc_ng_ml)

    # ── 2. 7-Phenotype Special Populations & PGx Matrix (exact simulate_pbpk runs) ──
    pop_specs = [
        ("healthy", "Healthy Adult (70 kg)", "Reference", {}),
        ("pediatric", "Pediatric (~7 yr, 25 kg)", "Age", {"body_weight_kg": 25.0}),
        ("elderly", "Elderly (75 yr)", "Age", {"body_weight_kg": 66.0, "renal_impairment": "mild", "cl_int_ul_min_mg": base_res["inputs_used"]["cl_int_ul_min_mg"] * 0.80}),
        ("obese", "Obese (110 kg)", "Body Size", {"body_weight_kg": 110.0}),
        ("cyp_pm", "CYP2D6 / 3A4 Poor Metabolizer", "Pharmacogenomics", {"ddi_mode": "cyp_strong_inhibitor"}),
        ("child_pugh_b", "Child-Pugh B (Mod. Hepatic)", "Organ Impairment", {"hepatic_impairment": "child_pugh_b"}),
        ("ckd_3_4", "CKD Stage 3–4 (Mod.–Sev. Renal)", "Organ Impairment", {"renal_impairment": "severe"}),
    ]

    matrix: List[Dict[str, Any]] = []
    for pop_id, pop_label, cat, overrides in pop_specs:
        sim_p = dict(base_params)
        sim_p.update(overrides)
        r = base_res if not overrides else simulate_pbpk(sim_p, chem_profile, priors)
        cmax_v = float(r["nca"]["cmax_ng_ml"])
        auc_v = float(r["nca"]["auc_0_t_ng_hr_ml"])
        auc_fold = auc_v / base_auc
        cmax_fold = cmax_v / base_cmax
        if pop_id == "healthy":
            risk, guidance = "Normal", "Standard labeled dose"
        elif auc_fold >= 2.0 or cmax_fold >= 2.0:
            adj_mg = round(dose_mg / max(1.5, auc_fold), 0)
            risk = "High Exposure"
            guidance = f"Reduce dose ~{adj_mg:.0f} mg or extend interval"
        elif auc_fold >= 1.35:
            adj_mg = round(dose_mg / auc_fold, 0)
            risk = "Caution"
            guidance = f"Monitor toxicity; consider ~{adj_mg:.0f} mg"
        elif auc_fold <= 0.65:
            adj_mg = round(dose_mg / max(0.35, auc_fold), 0)
            risk = "Low Exposure"
            guidance = f"May under-expose; evaluate ~{adj_mg:.0f} mg"
        else:
            risk = "Normal"
            guidance = "No major adjustment expected"

        matrix.append({
            "id": pop_id,
            "label": pop_label,
            "category": cat,
            "cmax_ng_ml": round(cmax_v, 1),
            "auc_ng_hr_ml": round(auc_v, 1),
            "t_half_hr": r["nca"]["half_life_hr"],
            "auc_fold": round(auc_fold, 2),
            "cmax_fold": round(cmax_fold, 2),
            "risk_flag": risk,
            "dose_guidance": guidance,
        })

    return {
        "name": chem_profile["name"],
        "canonical_smiles": chem_profile["canonical_smiles"],
        "route": route,
        "regimen": regimen,
        "dose_mg": round(dose_mg, 1),
        "sim_hours": round(sim_hr, 1),
        "cohort_size": n_virtual,
        "cmax_cv_pct": round(cmax_cv, 1),
        "auc_cv_pct": round(auc_cv, 1),
        "mec_ng_ml": round(mec_ng_ml, 1),
        "mtc_ng_ml": round(mtc_ng_ml, 1),
        "pct_in_window": round(100.0 * float(in_win) / n_virtual, 1),
        "pct_subtherapeutic": round(100.0 * float(sub) / n_virtual, 1),
        "pct_supratherapeutic": round(100.0 * float(supra) / n_virtual, 1),
        "cohort_curve": [
            {
                "time_hr": round(float(t_grid[i]), 2),
                "p5": round(float(p5[i]), 2),
                "p25": round(float(p25[i]), 2),
                "p50": round(float(p50[i]), 2),
                "p75": round(float(p75[i]), 2),
                "p95": round(float(p95[i]), 2),
            }
            for i in range(len(t_grid))
        ],
        "populations": matrix,
        "plain_summary": (
            f"Across {n_virtual} simulated patients at {dose_mg:.0f} mg {route.replace('_', ' ').upper()}, "
            f"{round(100.0 * float(in_win) / n_virtual, 1)}% stay within the target therapeutic band "
            f"({mec_ng_ml:.1f}–{mtc_ng_ml:.1f} ng/mL)."
        ),
        "chemist_summary": (
            f"Inter-individual variability: AUC CV {auc_cv:.1f}%, Cmax CV {cmax_cv:.1f}%. "
            f"Highest exposure shift: {max(matrix, key=lambda r: r['auc_fold'])['label']} "
            f"({max(matrix, key=lambda r: r['auc_fold'])['auc_fold']}× AUC)."
        ),
    }
