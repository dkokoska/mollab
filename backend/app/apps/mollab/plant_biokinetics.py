import math
from typing import Any, Dict, List, Optional

import numpy as np
from scipy.integrate import solve_ivp

from .chem import compute_full_rdkit_profile


def _compute_plant_drivers(profile: Dict[str, Any]) -> Dict[str, Any]:
    desc = profile.get("descriptors") or {}
    ion = profile.get("ionization") or {}

    mw = float(desc.get("mw", 280.0))
    clogp = float(desc.get("clogp", 2.0))
    tpsa = float(desc.get("tpsa", 55.0))
    ion_type = str(ion.get("ionization_type") or "neutral").lower()
    acidic_pka = ion.get("acidic_pka")
    basic_pka = ion.get("basic_pka")

    # Briggs empirical Transpiration Stream Concentration Factor (xylem translocation optimum near logP ~ 1.8)
    tscf = round(max(0.02, 0.784 * math.exp(-((clogp - 1.78) ** 2) / 2.44)), 3)

    # Kleier weak-acid ion trapping factor (leaf apoplast pH 5.5 -> sieve-tube phloem pH 8.0)
    ph_apo = 5.5
    ph_phloem = 8.0
    kleier_index = 0.0
    if ion_type in {"acid", "zwitterion"} and acidic_pka is not None:
        try:
            pka = float(acidic_pka)
            frac_neutral_apo = 1.0 / (1.0 + 10.0 ** max(-6.0, min(6.0, ph_apo - pka)))
            frac_neutral_phloem = 1.0 / (1.0 + 10.0 ** max(-6.0, min(6.0, ph_phloem - pka)))
            trap_ratio = frac_neutral_apo / max(1e-4, frac_neutral_phloem)
            # Moderate logP (-0.5..3.8) lets neutral form cross plasmalemma into sieve elements
            perm_window = math.exp(-((clogp - 1.6) ** 2) / 5.5)
            kleier_index = round(min(4.0, math.log10(max(1.0, trap_ratio)) * perm_window), 3)
        except Exception:
            kleier_index = 0.0
    elif ion_type == "base" and basic_pka is not None:
        kleier_index = round(0.08 * math.exp(-((clogp - 1.2) ** 2) / 4.0), 3)
    else:
        kleier_index = round(0.18 * math.exp(-((clogp - 0.8) ** 2) / 3.5), 3)

    return {
        "mw": mw,
        "clogp": clogp,
        "tpsa": tpsa,
        "ion_type": ion_type,
        "acidic_pka": acidic_pka,
        "basic_pka": basic_pka,
        "tscf": tscf,
        "kleier_phloem_index": kleier_index,
    }


def simulate_plant_biokinetics(
    params: Dict[str, Any],
    profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Simulate foliar/soil/seed agrochemical uptake, cuticle rainfastness, and xylem vs. phloem translocation."""
    smiles = str(params.get("smiles") or "").strip()
    name = str(params.get("name") or "").strip()
    prof = profile or compute_full_rdkit_profile(smiles, name=name or None, domain_profile="agro_herbicide")
    canon = prof["canonical_smiles"]
    eff_name = name or prof.get("name") or canon[:20]

    app_mode = str(params.get("application_mode") or "foliar_spray").strip().lower()
    if app_mode not in {"foliar_spray", "soil_drench", "seed_coating"}:
        app_mode = "foliar_spray"
    rate_g_ha = max(1.0, min(5000.0, float(params.get("rate_g_ha") or 100.0)))
    adjuvant = str(params.get("adjuvant") or "none").strip().lower()
    if adjuvant not in {"none", "crop_oil", "nonionic_surfactant"}:
        adjuvant = "none"
    rain_raw = params.get("rain_at_hr")
    rain_at_hr: Optional[float] = float(rain_raw) if rain_raw is not None and float(rain_raw) > 0.0 else None
    sim_hours = max(12.0, min(168.0, float(params.get("sim_hours") or 72.0)))
    if rain_at_hr is not None and rain_at_hr >= sim_hours:
        rain_at_hr = None

    drv = _compute_plant_drivers(prof)
    mw = drv["mw"]
    clogp = drv["clogp"]
    tpsa = drv["tpsa"]
    tscf = drv["tscf"]
    kleier = drv["kleier_phloem_index"]

    adj_boost = 1.65 if adjuvant == "crop_oil" else 1.38 if adjuvant == "nonionic_surfactant" else 1.0
    mw_penalty = max(0.35, min(1.15, (320.0 / max(160.0, mw)) ** 0.7))
    tpsa_penalty = max(0.30, min(1.05, math.exp(-max(0.0, tpsa - 95.0) / 80.0)))
    lip_wax = max(0.25, min(2.2, 0.35 + 0.32 * max(-0.5, clogp)))

    if app_mode == "foliar_spray":
        k_surf_cut = (0.08 + 0.065 * lip_wax) * adj_boost * mw_penalty
        k_surf_vol = 0.008 * max(0.2, 1.4 - 0.1 * tpsa / 50.0)
        k_cut_meso = (0.045 + 0.075 * math.exp(-((clogp - 2.1) ** 2) / 4.2)) * tpsa_penalty * adj_boost ** 0.4
        k_soil_xylem = 0.0
    elif app_mode == "soil_drench":
        # Soil reservoir enters roots/xylem continuously via TSCF
        k_surf_cut = 0.045 * tscf * mw_penalty
        k_surf_vol = 0.014
        k_cut_meso = 0.18 * max(0.25, tscf)
        k_soil_xylem = 0.08 * tscf
    else:  # seed_coating
        k_surf_cut = 0.032 * max(0.3, tscf)
        k_surf_vol = 0.004
        k_cut_meso = 0.10 * max(0.25, tscf)
        k_soil_xylem = 0.05 * tscf

    k_meso_xylem = (0.055 * tscf + k_soil_xylem) * tpsa_penalty
    k_meso_phloem = (0.015 + 0.115 * kleier) * tpsa_penalty * mw_penalty
    k_xylem_clear = 0.028 + 0.008 * max(0.0, clogp)
    k_phloem_met = 0.012 + 0.005 * max(0.0, 2.5 - clogp)
    plant_met_raw = params.get("plant_metabolic_k_hr")
    if plant_met_raw is not None:
        try:
            k_meso_met = max(0.002, min(1.2, float(plant_met_raw)))
        except (TypeError, ValueError):
            k_meso_met = 0.010
    else:
        k_meso_met = 0.010

    def _rhs(_t: float, y: np.ndarray) -> np.ndarray:
        a_surf, a_cut, a_meso, a_xyl, a_phl = y
        d_surf = -(k_surf_cut + k_surf_vol) * a_surf
        d_cut = k_surf_cut * a_surf - k_cut_meso * a_cut
        d_meso = k_cut_meso * a_cut - (k_meso_xylem + k_meso_phloem + k_meso_met) * a_meso
        d_xyl = k_meso_xylem * a_meso - k_xylem_clear * a_xyl
        d_phl = k_meso_phloem * a_meso - k_phloem_met * a_phl
        return np.array([d_surf, d_cut, d_meso, d_xyl, d_phl], dtype=float)

    n_grid = 120
    t_eval = np.linspace(0.0, sim_hours, n_grid)
    y0 = np.array([100.0, 0.0, 0.0, 0.0, 0.0], dtype=float)

    if rain_at_hr is not None:
        t1 = t_eval[t_eval <= rain_at_hr]
        if len(t1) == 0 or t1[-1] < rain_at_hr:
            t1_full = np.append(t1, rain_at_hr)
        else:
            t1_full = t1
        sol1 = solve_ivp(_rhs, (0.0, rain_at_hr), y0, t_eval=t1_full, rtol=1e-5, atol=1e-7)
        y_at_rain = sol1.y[:, -1].copy()
        # Wash off 75% of unabsorbed leaf surface deposit (cuticle + internal pools are rainfast)
        y_at_rain[0] *= 0.25

        t2 = t_eval[t_eval > rain_at_hr]
        if len(t2) > 0:
            sol2 = solve_ivp(_rhs, (rain_at_hr, sim_hours), y_at_rain, t_eval=t2, rtol=1e-5, atol=1e-7)
            y_part1 = sol1.y[:, : len(t1)]
            y_all = np.hstack([y_part1, sol2.y])
        else:
            y_all = sol1.y[:, : len(t1)]
    else:
        sol = solve_ivp(_rhs, (0.0, sim_hours), y0, t_eval=t_eval, rtol=1e-5, atol=1e-7)
        y_all = sol.y

    y_all = np.maximum(0.0, y_all)
    # 100 g a.i./ha into ~20,000 kg/ha canopy biomass => 5 ug/g nominal concentration scale
    ug_g_scale = (rate_g_ha / 100.0) * 0.05

    surf_pct = [round(float(v), 2) for v in y_all[0]]
    cut_pct = [round(float(v), 2) for v in y_all[1]]
    meso_ug = [round(float(v * ug_g_scale), 3) for v in y_all[2]]
    xyl_ug = [round(float(v * ug_g_scale), 3) for v in y_all[3]]
    phl_ug = [round(float(v * ug_g_scale), 3) for v in y_all[4]]
    time_list = [round(float(t), 2) for t in t_eval]

    idx_24 = int(np.argmin(np.abs(t_eval - min(24.0, sim_hours))))
    uptake_24h = round(max(0.0, 100.0 - float(y_all[0, idx_24])), 1)
    rainfast_pct = round(max(0.0, 100.0 - 0.75 * float(y_all[0, idx_24] if rain_at_hr is None else y_all[0, int(np.argmin(np.abs(t_eval - rain_at_hr)))])), 1)

    cmax_phl = max(phl_ug) if phl_ug else 0.0
    tmax_phl = time_list[int(np.argmax(phl_ug))] if phl_ug else 0.0
    cmax_xyl = max(xyl_ug) if xyl_ug else 0.0
    auc_phl = float(np.trapezoid(phl_ug, t_eval)) if hasattr(np, "trapezoid") else float(np.trapz(phl_ug, t_eval))
    auc_xyl = float(np.trapezoid(xyl_ug, t_eval)) if hasattr(np, "trapezoid") else float(np.trapz(xyl_ug, t_eval))
    phl_xyl_ratio = round(auc_phl / max(1e-4, auc_xyl), 2)

    if kleier >= 0.45 and tscf >= 0.30:
        sys_class = "Ambimobile (Phloem + Xylem)"
    elif kleier >= 0.45:
        sys_class = "Phloem-Systemic (Basipetal)"
    elif tscf >= 0.45:
        sys_class = "Xylem-Mobile (Acropetal)"
    elif clogp >= 3.5:
        sys_class = "Translaminar / Contact Wax-Bound"
    else:
        sys_class = "Local Apoplastic / Limited Systemic"

    total_internal = np.sum(y_all[1:], axis=0)
    peak_i = int(np.argmax(total_internal))
    half_val = 0.5 * float(total_internal[peak_i]) if total_internal.size else 0.0
    plant_half_life = sim_hours
    if half_val > 1e-4:
        post = np.where((np.arange(n_grid) > peak_i) & (total_internal <= half_val))[0]
        if len(post) > 0:
            plant_half_life = round(float(t_eval[post[0]] - t_eval[peak_i]), 1)

    notes: List[str] = [
        f"Briggs TSCF = {tscf} (xylem optimum logP ~1.8); Kleier Phloem Index = {kleier}.",
        f"Ionization: {drv['ion_type']}" + (f" (acidic pKa {drv['acidic_pka']})" if drv["acidic_pka"] is not None else "") + ".",
    ]
    if rain_at_hr is not None:
        notes.append(f"Simulated rainfall wash-off at {rain_at_hr}h removed ~75% of remaining unabsorbed leaf surface deposit.")
    if adjuvant != "none":
        notes.append(f"Adjuvant '{adjuvant}' accelerated cuticular partition and surface retention.")

    return {
        "canonical_smiles": canon,
        "name": eff_name,
        "application_mode": app_mode,
        "rate_g_ha": round(rate_g_ha, 1),
        "adjuvant": adjuvant,
        "rain_at_hr": rain_at_hr,
        "time_hr": time_list,
        "series": {
            "surface_pct": surf_pct,
            "cuticle_pct": cut_pct,
            "mesophyll_ug_g": meso_ug,
            "xylem_ug_g": xyl_ug,
            "phloem_sink_ug_g": phl_ug,
        },
        "kpis": {
            "systemicity_class": sys_class,
            "foliar_uptake_24h_pct": uptake_24h,
            "rainfastness_pct": rainfast_pct,
            "tscf": tscf,
            "kleier_phloem_index": kleier,
            "phloem_to_xylem_ratio": phl_xyl_ratio,
            "cmax_phloem_ug_g": round(cmax_phl, 3),
            "tmax_phloem_hr": round(tmax_phl, 1),
            "cmax_xylem_ug_g": round(cmax_xyl, 3),
            "plant_half_life_hr": round(float(plant_half_life), 1),
        },
        "notes": notes,
    }


def simulate_plant_biokinetics_overlay(
    compounds: List[Dict[str, str]],
    params: Dict[str, Any],
) -> Dict[str, Any]:
    """Run multi-compound agro plant translocation overlay for up to 5 molecules."""
    if not compounds:
        raise ValueError("Supply 1 to 5 compounds for Plant Biokinetics overlay.")

    runs: List[Dict[str, Any]] = []
    errors: List[str] = []
    for idx, item in enumerate(compounds[:5], start=1):
        smi = str(item.get("smiles") or "").strip()
        if not smi:
            continue
        try:
            res = simulate_plant_biokinetics({**params, "smiles": smi, "name": item.get("name") or f"Compound {idx}"})
            runs.append(res)
        except Exception as exc:
            errors.append(f"Row {idx}: {exc}")

    if not runs:
        raise ValueError(errors[0] if errors else "No valid compounds to simulate.")

    time_hr = runs[0]["time_hr"]
    compounds_out: List[Dict[str, Any]] = []
    for r in runs:
        compounds_out.append(
            {
                "name": r["name"],
                "canonical_smiles": r["canonical_smiles"],
                "systemicity_class": r["kpis"]["systemicity_class"],
                "tscf": r["kpis"]["tscf"],
                "kleier_phloem_index": r["kpis"]["kleier_phloem_index"],
                "foliar_uptake_24h_pct": r["kpis"]["foliar_uptake_24h_pct"],
                "cmax_phloem_ug_g": r["kpis"]["cmax_phloem_ug_g"],
                "cmax_xylem_ug_g": r["kpis"]["cmax_xylem_ug_g"],
                "phloem_sink_ug_g": r["series"]["phloem_sink_ug_g"],
                "xylem_ug_g": r["series"]["xylem_ug_g"],
            }
        )

    return {
        "application_mode": runs[0]["application_mode"],
        "rate_g_ha": runs[0]["rate_g_ha"],
        "adjuvant": runs[0]["adjuvant"],
        "rain_at_hr": runs[0]["rain_at_hr"],
        "time_hr": time_hr,
        "compounds": compounds_out,
        "errors": errors,
    }
