"""Field-scale agronomy, formulation/tank-mix, resistance durability, and soil leaching simulators.

Provides three mechanistic screening engines tailored for both agronomists/lay readers
and formulation/discovery chemists:
1. Formulation & Tank-Mix Optimizer (`optimize_formulation_tank_mix`)
2. Multi-Season Resistance Durability Simulator (`simulate_resistance_durability`)
3. Soil Column Leaching & Buffer-Zone Simulator (`simulate_soil_column_leaching`)
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem

from .chem import compute_full_rdkit_profile
from .env_fate import (
    classify_gus,
    classify_persistence,
    compute_gus,
    compute_log_koc_at_ph,
    estimate_soil_dt50,
)
from .plant_translation import _agro_acid_override, assess_plant_metabolism

# Precompiled SMARTS patterns for formulation, MoA, and degradate detection
_SMARTS_CACHE: Dict[str, Optional[Chem.Mol]] = {}


def _smarts(expr: str) -> Optional[Chem.Mol]:
    if expr not in _SMARTS_CACHE:
        _SMARTS_CACHE[expr] = Chem.MolFromSmarts(expr)
    return _SMARTS_CACHE[expr]


def _has_smarts(mol: Optional[Chem.Mol], expr: str) -> bool:
    if mol is None:
        return False
    pat = _smarts(expr)
    if pat is None:
        return False
    return mol.HasSubstructMatch(pat)


def _is_accase_graminicide(mol: Optional[Chem.Mol], canon_smiles: str, clogp: float) -> bool:
    """Detect common ACCase graminicide motifs (FOPs/DIMs/DENs)."""
    if mol is None:
        return False
    # Aryloxyphenoxypropionates (FOPs like quizalofop, fluazifop, haloxyfop)
    if _has_smarts(mol, "c1(O)ccc(OC(C)C(=O)[#8])cc1") or _has_smarts(mol, "Oc1ccc(OC(C)C(=O)[#8])cc1"):
        return True
    # Cyclohexanedione oximes (DIMs like clethodim, sethoxydim)
    if _has_smarts(mol, "C1(=O)CC(CC(=O)C1=C(N)[#8])") or _has_smarts(mol, "[#6](=NO[#6][#6])[#6][#6]"):
        return True
    return False


def _detect_moa_group(mol: Optional[Chem.Mol], canon_smiles: str, acidic_pka: Optional[float]) -> str:
    """Heuristic HRAC group detector for auto mode in resistance modeling."""
    if mol is None:
        return "HRAC 27 (HPPD)"
    if _is_accase_graminicide(mol, canon_smiles, 4.0):
        return "HRAC 1 (ACCase)"
    # Sulfonylurea or triazolopyrimidine -> HRAC 2 (ALS)
    if _has_smarts(mol, "S(=O)(=O)NC(=O)N") or _has_smarts(mol, "n1cnc2n(nc1)"):
        return "HRAC 2 (ALS)"
    # Phosphonate amine (glyphosate) -> HRAC 9 (EPSPS)
    if _has_smarts(mol, "P(=O)(O)CNC(=O)O") or _has_smarts(mol, "CP(=O)(O)O"):
        return "HRAC 9 (EPSPS)"
    # Triketone or benzoylpyrazole -> HRAC 27 (HPPD)
    if _has_smarts(mol, "C1(=O)CCCC(=O)C1C(=O)c") or _has_smarts(mol, "C(=O)c1ccc(S(=O)(=O)C)"):
        return "HRAC 27 (HPPD)"
    # Phenoxycarboxylic or picolinic / benzoic auxin -> HRAC 4 (Auxin)
    if _has_smarts(mol, "c1ccc(OCC(=O)[OX2])cc1") or _has_smarts(mol, "c1ccc(Cl)c(C(=O)[OX2])c1"):
        return "HRAC 4 (Auxin)"
    # Diphenyl ether or cyclic imide -> HRAC 14 (PPO)
    if _has_smarts(mol, "c1ccc(Oc2ccc([N+](=O)[O-])cc2)cc1") or _has_smarts(mol, "C(=O)N(c)C(=O)"):
        return "HRAC 14 (PPO)"
    # Triazine or phenylurea -> HRAC 5 (PSII)
    if _has_smarts(mol, "c1nc(N)nc(N)n1") or _has_smarts(mol, "c1ccccc1NC(=O)N"):
        return "HRAC 5 (PSII)"
    # Chloroacetamide / oxyacetamide -> HRAC 15 (VLCFA)
    if _has_smarts(mol, "N(C(=O)CCl)") or _has_smarts(mol, "OCC(=O)N(c)"):
        return "HRAC 15 (VLCFA)"
    if acidic_pka is not None and acidic_pka <= 4.8:
        return "HRAC 4 (Auxin)"
    return "HRAC 27 (HPPD)"


# ---------------------------------------------------------------------------
# 1. Formulation & Tank-Mix Optimizer
# ---------------------------------------------------------------------------

_FORMULATION_META: Dict[str, Dict[str, Any]] = {
    "SL": {
        "label": "Soluble Liquid (SL)",
        "base_retention": 76.0,
        "base_penetration": 64.0,
        "best_for": "Water-soluble salts & weak acids (glyphosate, 2,4-D choline/DMA, dicamba)",
    },
    "EC": {
        "label": "Emulsifiable Concentrate (EC)",
        "base_retention": 81.0,
        "base_penetration": 84.0,
        "best_for": "Lipophilic esters & oil-soluble actives (ACCase graminicides, 2,4-D esters)",
    },
    "SC": {
        "label": "Suspension Concentrate (SC)",
        "base_retention": 79.0,
        "base_penetration": 68.0,
        "best_for": "Low-solubility crystalline actives needing rainfast milled particles (triketones, strobilurins)",
    },
    "WDG": {
        "label": "Water-Dispersible Granule (WDG)",
        "base_retention": 74.0,
        "base_penetration": 61.0,
        "best_for": "Hydrolysis-sensitive solids needing dry shelf stability (sulfonylureas, atrazine)",
    },
}

_ADJUVANT_EFFECTS: Dict[str, Dict[str, float]] = {
    "none": {"retention_boost": 0.0, "penetration_boost": 0.0, "hard_water_rescue": 0.0},
    "NIS": {"retention_boost": 11.0, "penetration_boost": 9.0, "hard_water_rescue": 0.05},
    "COC": {"retention_boost": 9.0, "penetration_boost": 16.0, "hard_water_rescue": 0.05},
    "MSO": {"retention_boost": 10.0, "penetration_boost": 22.0, "hard_water_rescue": 0.08},
    "AMS": {"retention_boost": 4.0, "penetration_boost": 7.0, "hard_water_rescue": 0.85},
    "AMS+MSO": {"retention_boost": 12.0, "penetration_boost": 23.0, "hard_water_rescue": 0.88},
}


def _score_single_formulation(
    form_type: str,
    adjuvant: str,
    water_hardness_ppm: float,
    tank_ph: float,
    tank_partner: str,
    application_volume_l_ha: float,
    clogp: float,
    esol_mg_ml: float,
    aromatic_rings: int,
    acidic_pka: Optional[float],
    has_ester: bool,
    has_sulfonylurea: bool,
    has_phosphonate: bool,
    is_accase: bool,
) -> Dict[str, Any]:
    meta = _FORMULATION_META[form_type]
    adj = _ADJUVANT_EFFECTS.get(adjuvant, _ADJUVANT_EFFECTS["none"])

    # Suitability bonus/penalty based on physical chemistry
    phys_fit = 0.0
    if form_type == "SL":
        if esol_mg_ml >= 0.8 or acidic_pka is not None or has_phosphonate:
            phys_fit = 8.0
        elif clogp >= 3.2 or esol_mg_ml < 0.05:
            phys_fit = -22.0
    elif form_type == "EC":
        if clogp >= 2.6 or has_ester:
            phys_fit = 9.0
        elif has_phosphonate or esol_mg_ml > 5.0:
            phys_fit = -18.0
    elif form_type == "SC":
        if esol_mg_ml < 0.5 and not has_phosphonate:
            phys_fit = 8.0
        elif esol_mg_ml > 5.0:
            phys_fit = -10.0
    elif form_type == "WDG":
        if has_sulfonylurea or (aromatic_rings >= 2 and esol_mg_ml < 0.5):
            phys_fit = 7.0
        elif has_ester and clogp >= 3.5:
            phys_fit = -9.0

    # Carrier volume adjustment (100-200 L/ha is sweet spot for contact/systemic balance)
    vol_adj = 0.0
    if application_volume_l_ha < 80:
        vol_adj = -5.0
    elif 100 <= application_volume_l_ha <= 190:
        vol_adj = 3.0
    elif application_volume_l_ha > 280:
        vol_adj = -4.0  # Excess run-off from waxy leaf

    # 1. Hard-water Ca2+/Mg2+ chelation loss
    is_chelatable = has_phosphonate or (acidic_pka is not None and acidic_pka <= 6.2)
    raw_hard_loss = 0.0
    if is_chelatable and water_hardness_ppm > 80.0:
        acid_frac = 1.0 / (1.0 + 10.0 ** ((acidic_pka or 4.0) - tank_ph))
        severity = 1.45 if has_phosphonate else 1.0
        raw_hard_loss = min(52.0, ((water_hardness_ppm - 80.0) / 1000.0) * 46.0 * acid_frac * severity)
        # EC protects oil-partitioned esters partially until hydrolysis
        if form_type == "EC" and has_ester:
            raw_hard_loss *= 0.35
    hard_water_loss = round(raw_hard_loss * (1.0 - adj["hard_water_rescue"]), 1)

    # 2. Tank pH hydrolysis / precipitation loss
    ph_loss = 0.0
    ph_issue = "None"
    if (has_ester or has_sulfonylurea) and tank_ph >= 7.8:
        ph_loss = round(min(42.0, (tank_ph - 7.5) * (16.0 if has_ester else 12.0)), 1)
        ph_issue = "Alkaline hydrolysis risk (cleaves ester/SU bridge in tank)"
    elif acidic_pka is not None and acidic_pka <= 5.5 and tank_ph <= 4.8 and form_type in ("SL", "SC"):
        ph_loss = round(min(28.0, (5.0 - tank_ph) * 14.0), 1)
        ph_issue = "Low-pH acid precipitation risk (crystals drop out in tank)"

    # 3. Tank-mix partner antagonism / incompatibility
    partner_loss = 0.0
    partner_issue = "Compatible"
    if tank_partner in ("2,4-D", "dicamba"):
        if is_accase:
            partner_loss = 29.0 if adjuvant not in ("COC", "MSO", "AMS+MSO") else 18.0
            partner_issue = f"Auxin antagonism ({tank_partner} reduces grass translocation & upregulates CYP detox)"
        elif has_phosphonate:
            partner_loss = 8.0 if "AMS" not in adjuvant else 2.0
            partner_issue = f"Mild acid/salt interaction with {tank_partner}; AMS buffers mixture"
    elif tank_partner == "glyphosate":
        if form_type in ("SC", "WDG"):
            partner_loss = 14.0 if "AMS" not in adjuvant else 5.0
            partner_issue = "Clay/surfactant tie-up with glyphosate in tank; add AMS first"
        elif is_accase:
            partner_loss = 9.0
            partner_issue = "Slight surfactant mismatch unless COC/MSO is added"
    elif tank_partner in ("atrazine", "chlorothalonil") and form_type == "SL":
        partner_loss = 10.0
        partner_issue = "Suspension/solution flocculation risk if jar test skipped"
    elif tank_partner == "glufosinate" and adjuvant not in ("AMS", "AMS+MSO"):
        partner_loss = 11.0
        partner_issue = "Glufosinate glutamine-synthetase activity drops sharply without AMS"

    # Combine retention + penetration + penalties
    retention = max(25.0, min(98.0, meta["base_retention"] + adj["retention_boost"] + vol_adj))
    penetration = max(20.0, min(98.0, meta["base_penetration"] + adj["penetration_boost"] + phys_fit * 0.5))
    gross_delivery = 0.45 * retention + 0.55 * penetration + phys_fit * 0.5
    effective_pct = max(5.0, min(97.0, gross_delivery - hard_water_loss - ph_loss - partner_loss))

    return {
        "formulation_type": form_type,
        "label": meta["label"],
        "effective_delivery_pct": round(effective_pct, 1),
        "spray_retention_pct": round(retention, 1),
        "cuticle_penetration_pct": round(penetration, 1),
        "hard_water_loss_pct": hard_water_loss,
        "ph_stability_loss_pct": ph_loss,
        "partner_antagonism_loss_pct": round(partner_loss, 1),
        "ph_issue": ph_issue,
        "partner_issue": partner_issue,
    }


def optimize_formulation_tank_mix(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Evaluate formulation types, adjuvants, water hardness, tank pH, and partner antagonism."""
    smiles = (payload.get("smiles") or "").strip()
    if not smiles:
        raise ValueError("SMILES is required.")

    formulation_type = (payload.get("formulation_type") or "auto").strip()
    adjuvant = (payload.get("adjuvant") or "none").strip()
    water_hardness_ppm = float(payload.get("water_hardness_ppm", 150.0))
    tank_ph = float(payload.get("tank_ph", 7.0))
    tank_partner = (payload.get("tank_partner") or "none").strip()
    application_volume_l_ha = float(payload.get("application_volume_l_ha", 140.0))

    profile = compute_full_rdkit_profile(smiles, domain_profile="agro_herbicide")
    mol = profile.get("mol")
    if mol is None:
        raise ValueError("Invalid SMILES string.")

    desc = profile["descriptors"]
    sol = profile["solubility"]
    ion = profile["ionization"]
    _, acidic_pka, _ = _agro_acid_override(mol, ion)

    clogp = float(desc.get("clogp") or 2.0)
    esol_mg_ml = float(sol.get("esol_mg_ml") or 0.1)
    aromatic_rings = int(desc.get("aromatic_rings") or 0)

    has_ester = _has_smarts(mol, "[CX3](=[OX1])[OX2][CX4]")
    has_sulfonylurea = _has_smarts(mol, "S(=O)(=O)NC(=O)N")
    has_phosphonate = _has_smarts(mol, "P(=O)(O)O") or _has_smarts(mol, "P(=O)([OX2])[OX2]")
    is_accase = _is_accase_graminicide(mol, profile["canonical_smiles"], clogp)

    # Evaluate all 4 formulations with user's water/partner conditions
    all_forms = [
        _score_single_formulation(
            ft,
            adjuvant,
            water_hardness_ppm,
            tank_ph,
            tank_partner,
            application_volume_l_ha,
            clogp,
            esol_mg_ml,
            aromatic_rings,
            acidic_pka,
            has_ester,
            has_sulfonylurea,
            has_phosphonate,
            is_accase,
        )
        for ft in ("SL", "EC", "SC", "WDG")
    ]
    all_forms_sorted = sorted(all_forms, key=lambda x: x["effective_delivery_pct"], reverse=True)
    recommended_form = all_forms_sorted[0]["formulation_type"]
    active_form = recommended_form if formulation_type == "auto" else formulation_type
    if active_form not in _FORMULATION_META:
        active_form = recommended_form

    selected = next(item for item in all_forms if item["formulation_type"] == active_form)

    # Recommend best adjuvant rescue
    best_adj = adjuvant
    best_adj_score = selected["effective_delivery_pct"]
    for cand_adj in ("AMS+MSO", "MSO", "AMS", "COC", "NIS"):
        cand = _score_single_formulation(
            active_form,
            cand_adj,
            water_hardness_ppm,
            tank_ph,
            tank_partner,
            application_volume_l_ha,
            clogp,
            esol_mg_ml,
            aromatic_rings,
            acidic_pka,
            has_ester,
            has_sulfonylurea,
            has_phosphonate,
            is_accase,
        )
        if cand["effective_delivery_pct"] > best_adj_score + 1.5:
            best_adj = cand_adj
            best_adj_score = cand["effective_delivery_pct"]

    warnings: List[str] = []
    recommendations: List[str] = []

    if selected["hard_water_loss_pct"] >= 8.0:
        warnings.append(
            f"Hard water tie-up: {water_hardness_ppm:.0f} ppm Ca2+/Mg2+ chelates {selected['hard_water_loss_pct']:.1f}% of the weak-acid/ionic active before leaf entry."
        )
        recommendations.append("Add Ammonium Sulfate (AMS, 1–2% w/v) to the tank BEFORE the herbicide to sequester Ca2+/Mg2+.")
    if selected["ph_stability_loss_pct"] >= 8.0:
        warnings.append(f"Tank pH alert ({tank_ph:.1f}): {selected['ph_issue']} (~{selected['ph_stability_loss_pct']:.1f}% potency loss).")
        if tank_ph >= 7.8:
            recommendations.append("Buffer spray water down to pH 5.5–6.5 or spray immediately (do not leave mixed overnight).")
        else:
            recommendations.append("Raise tank water above pH 5.8 with a compatibility buffer so the weak acid stays dissolved.")
    if selected["partner_antagonism_loss_pct"] >= 10.0:
        warnings.append(f"Tank-mix antagonism: {selected['partner_issue']} (~{selected['partner_antagonism_loss_pct']:.1f}% loss).")
        recommendations.append(
            f"Split applications by 3–7 days instead of mixing with {tank_partner}, or increase adjuvant rate (MSO/COC)."
        )
    if best_adj != adjuvant:
        recommendations.append(
            f"Switching adjuvant from '{adjuvant}' to '{best_adj}' raises effective field delivery from {selected['effective_delivery_pct']:.1f}% to {best_adj_score:.1f}%."
        )
    if active_form != recommended_form:
        recommendations.append(
            f"Consider '{recommended_form}' ({_FORMULATION_META[recommended_form]['label']}) instead of '{active_form}' for better physicochemical fit."
        )

    eff = selected["effective_delivery_pct"]
    if eff >= 75.0 and len(warnings) == 0:
        verdict = "go"
        verdict_label = "Optimal Tank Mix — Ready to Spray"
    elif eff >= 55.0:
        verdict = "caution"
        verdict_label = "Sub-Optimal Delivery — Adjust Adjuvant or Water"
    else:
        verdict = "stop"
        verdict_label = "Severe Tank Loss / Antagonism Risk"

    layperson_parts = [
        f"With {active_form} formulation and {adjuvant if adjuvant != 'none' else 'no adjuvant'} in {water_hardness_ppm:.0f} ppm water (pH {tank_ph:.1f}), an estimated {eff:.0f}% of the sprayed active successfully enters the weed."
    ]
    if selected["hard_water_loss_pct"] >= 5.0:
        layperson_parts.append(
            f"Hard-water minerals (calcium & magnesium) lock up {selected['hard_water_loss_pct']:.0f}% of the spray—adding AMS water conditioner rescues most of this loss."
        )
    if selected["ph_stability_loss_pct"] >= 5.0:
        layperson_parts.append(
            f"Spray water pH ({tank_ph:.1f}) is damaging or precipitating {selected['ph_stability_loss_pct']:.0f}% of the active in the tank."
        )
    if selected["partner_antagonism_loss_pct"] >= 5.0:
        layperson_parts.append(
            f"Mixing with {tank_partner} causes biological antagonism ({selected['partner_antagonism_loss_pct']:.0f}% loss); spraying separately avoids this clash."
        )

    chemist_summary = (
        f"Canonical SMILES={profile['canonical_smiles']} | cLogP={clogp:.2f} | ESOL={esol_mg_ml:.3g} mg/mL | "
        f"acidic_pKa={acidic_pka if acidic_pka is not None else 'none'} | Form={active_form} (opt={recommended_form}) | "
        f"Retention={selected['spray_retention_pct']:.1f}% | CuticleEntry={selected['cuticle_penetration_pct']:.1f}% | "
        f"Losses(HardWater={selected['hard_water_loss_pct']:.1f}%, pH={selected['ph_stability_loss_pct']:.1f}%, "
        f"Partner={selected['partner_antagonism_loss_pct']:.1f}%) | Effective={eff:.1f}%."
    )

    return {
        "canonical_smiles": profile["canonical_smiles"],
        "selected_formulation": active_form,
        "recommended_formulation": recommended_form,
        "recommended_adjuvant": best_adj,
        "recommended_adjuvant_delivery_pct": round(best_adj_score, 1),
        "verdict": verdict,
        "verdict_label": verdict_label,
        "effective_delivery_pct": selected["effective_delivery_pct"],
        "spray_retention_pct": selected["spray_retention_pct"],
        "cuticle_penetration_pct": selected["cuticle_penetration_pct"],
        "hard_water_loss_pct": selected["hard_water_loss_pct"],
        "ph_stability_loss_pct": selected["ph_stability_loss_pct"],
        "partner_antagonism_loss_pct": selected["partner_antagonism_loss_pct"],
        "formulation_comparison": all_forms,
        "loss_breakdown": [
            {"stage": "Hard-Water Chelation", "loss_pct": selected["hard_water_loss_pct"]},
            {"stage": "Tank pH Instability", "loss_pct": selected["ph_stability_loss_pct"]},
            {"stage": "Partner Antagonism", "loss_pct": selected["partner_antagonism_loss_pct"]},
        ],
        "warnings": warnings,
        "recommendations": recommendations,
        "layperson_summary": " ".join(layperson_parts),
        "chemist_summary": chemist_summary,
    }


# ---------------------------------------------------------------------------
# 2. Multi-Season Resistance Durability Simulator
# ---------------------------------------------------------------------------

_MOA_EVOLUTION_PARAMS: Dict[str, Dict[str, float]] = {
    "HRAC 1 (ACCase)": {"tsr_rate": 0.42, "ntsr_rate": 0.34, "fitness_penalty": 0.04, "init_tsr_pct": 0.6},
    "HRAC 2 (ALS)": {"tsr_rate": 0.48, "ntsr_rate": 0.28, "fitness_penalty": 0.03, "init_tsr_pct": 0.8},
    "HRAC 4 (Auxin)": {"tsr_rate": 0.16, "ntsr_rate": 0.22, "fitness_penalty": 0.12, "init_tsr_pct": 0.15},
    "HRAC 5 (PSII)": {"tsr_rate": 0.26, "ntsr_rate": 0.25, "fitness_penalty": 0.14, "init_tsr_pct": 0.3},
    "HRAC 9 (EPSPS)": {"tsr_rate": 0.30, "ntsr_rate": 0.20, "fitness_penalty": 0.05, "init_tsr_pct": 0.35},
    "HRAC 14 (PPO)": {"tsr_rate": 0.29, "ntsr_rate": 0.26, "fitness_penalty": 0.07, "init_tsr_pct": 0.25},
    "HRAC 15 (VLCFA)": {"tsr_rate": 0.14, "ntsr_rate": 0.27, "fitness_penalty": 0.10, "init_tsr_pct": 0.12},
    "HRAC 27 (HPPD)": {"tsr_rate": 0.22, "ntsr_rate": 0.32, "fitness_penalty": 0.06, "init_tsr_pct": 0.2},
}

_WEED_PRESSURE_MULT: Dict[str, float] = {
    "moderate": 0.85,
    "high": 1.0,
    "extreme_palmer": 1.32,
}

_STRATEGY_META: Dict[str, Dict[str, Any]] = {
    "solo": {"label": "Solo Active (Every Year)", "tsr_mult": 1.0, "ntsr_mult": 1.0, "cultural_drain": 0.0},
    "rotation": {"label": "Annual MoA Rotation", "tsr_mult": 0.56, "ntsr_mult": 0.72, "cultural_drain": 0.02},
    "two_way_mix": {"label": "2-Way Overlapping MoA Tank Mix", "tsr_mult": 0.28, "ntsr_mult": 0.44, "cultural_drain": 0.03},
    "mix_plus_cultural": {"label": "2-Way Mix + Cover Crop / Seed Control", "tsr_mult": 0.14, "ntsr_mult": 0.24, "cultural_drain": 0.10},
}


def _run_resistance_curve(
    moa_group: str,
    strategy: str,
    weed_pressure: str,
    ntsr_baseline_pct: float,
    metabolic_vuln_factor: float,
    years: int,
) -> Tuple[List[Dict[str, Any]], int, str]:
    params = _MOA_EVOLUTION_PARAMS.get(moa_group, _MOA_EVOLUTION_PARAMS["HRAC 27 (HPPD)"])
    smeta = _STRATEGY_META.get(strategy, _STRATEGY_META["solo"])
    p_mult = _WEED_PRESSURE_MULT.get(weed_pressure, 1.0)

    tsr = max(0.05, params["init_tsr_pct"])
    ntsr = max(0.1, float(ntsr_baseline_pct))
    susc = max(0.1, 100.0 - tsr - ntsr)

    trajectory: List[Dict[str, Any]] = []
    years_to_50 = years + 1

    # Logistic-style multi-locus population competition over N seasons
    for yr in range(0, years + 1):
        total_res = min(99.5, tsr + ntsr)
        control = max(2.0, min(99.0, 97.5 - 0.94 * total_res))
        trajectory.append(
            {
                "year": yr,
                "susceptible_pct": round(susc, 1),
                "tsr_pct": round(tsr, 1),
                "ntsr_pct": round(ntsr, 1),
                "total_resistant_pct": round(total_res, 1),
                "weed_control_pct": round(control, 1),
            }
        )
        if total_res >= 50.0 and years_to_50 > years:
            years_to_50 = yr

        # Update next season frequencies (susc suppressed, TSR & NTSR expand per selection pressure)
        r_tsr = params["tsr_rate"] * smeta["tsr_mult"] * p_mult
        r_ntsr = params["ntsr_rate"] * smeta["ntsr_mult"] * p_mult * metabolic_vuln_factor
        # Natural fitness penalty + cultural seedbank drain restrain resistant alleles when selection eased
        drag = params["fitness_penalty"] * (0.4 if strategy == "solo" else 1.0) + smeta["cultural_drain"]

        susc_frac = susc / 100.0
        tsr_next = tsr * math.exp(max(-0.25, (r_tsr * susc_frac * 2.1) - drag))
        ntsr_next = ntsr * math.exp(max(-0.25, (r_ntsr * susc_frac * 1.9) - drag * 0.8))

        cap = 99.0
        if tsr_next + ntsr_next > cap:
            scale = cap / (tsr_next + ntsr_next)
            tsr_next *= scale
            ntsr_next *= scale
        tsr = tsr_next
        ntsr = ntsr_next
        susc = max(0.5, 100.0 - tsr - ntsr)

    end_point = trajectory[-1]
    if end_point["total_resistant_pct"] < 25.0:
        dominant_mode = "Controlled (<25% Resistant)"
    elif end_point["tsr_pct"] >= end_point["ntsr_pct"] * 1.15:
        dominant_mode = "TSR (Target-Site Mutation)"
    elif end_point["ntsr_pct"] >= end_point["tsr_pct"] * 1.15:
        dominant_mode = "NTSR (Metabolic Detoxification)"
    else:
        dominant_mode = "Mixed TSR + NTSR"

    return trajectory, years_to_50, dominant_mode


def simulate_resistance_durability(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Simulate multi-season TSR vs. NTSR weed resistance durability across field programs."""
    smiles = (payload.get("smiles") or "").strip()
    if not smiles:
        raise ValueError("SMILES is required.")

    moa_group_in = (payload.get("moa_group") or "auto").strip()
    strategy = (payload.get("strategy") or "solo").strip()
    partner_moa_group = (payload.get("partner_moa_group") or "HRAC 14 (PPO)").strip()
    weed_pressure = (payload.get("weed_pressure") or "high").strip()
    ntsr_baseline_pct = float(payload.get("ntsr_baseline_pct", 2.0))
    years = max(5, min(25, int(payload.get("years", 15))))

    profile = compute_full_rdkit_profile(smiles, domain_profile="agro_herbicide")
    mol = profile.get("mol")
    if mol is None:
        raise ValueError("Invalid SMILES string.")

    _, acidic_pka, _ = _agro_acid_override(mol, profile["ionization"])
    moa_group = (
        _detect_moa_group(mol, profile["canonical_smiles"], acidic_pka)
        if moa_group_in == "auto" or moa_group_in not in _MOA_EVOLUTION_PARAMS
        else moa_group_in
    )

    # Pull metabolic detoxification score from plant_translation to modulate NTSR pressure
    met = assess_plant_metabolism(smiles)
    met_score = float(met.get("metabolism_risk_score") or 30.0)
    # 0 -> 0.72x, 50 -> 1.05x, 90 -> 1.38x NTSR pressure
    metabolic_vuln_factor = round(0.72 + (met_score / 100.0) * 0.73, 2)

    trajectory, years_to_50, dominant_mode = _run_resistance_curve(
        moa_group, strategy, weed_pressure, ntsr_baseline_pct, metabolic_vuln_factor, years
    )

    # Compare all 4 strategies side-by-side
    strategy_comparison: List[Dict[str, Any]] = []
    for skey, smeta in _STRATEGY_META.items():
        # Guard against useless same-MoA mix
        effective_skey = skey
        traj_s, yr50_s, mode_s = _run_resistance_curve(
            moa_group, effective_skey, weed_pressure, ntsr_baseline_pct, metabolic_vuln_factor, years
        )
        same_moa_penalty = (
            skey in ("rotation", "two_way_mix", "mix_plus_cultural") and partner_moa_group == moa_group
        )
        if same_moa_penalty:
            # Mixing the exact same MoA gives zero cross-protection
            traj_s, yr50_s, mode_s = _run_resistance_curve(
                moa_group, "solo", weed_pressure, ntsr_baseline_pct, metabolic_vuln_factor, years
            )
        strategy_comparison.append(
            {
                "strategy": skey,
                "label": smeta["label"],
                "years_to_50pct_resistance": yr50_s,
                "final_control_pct": traj_s[-1]["weed_control_pct"],
                "final_resistant_pct": traj_s[-1]["total_resistant_pct"],
                "dominant_mode": mode_s,
                "same_moa_warning": same_moa_penalty,
            }
        )

    solo_yr = next(item["years_to_50pct_resistance"] for item in strategy_comparison if item["strategy"] == "solo")
    if strategy in ("rotation", "two_way_mix", "mix_plus_cultural") and partner_moa_group == moa_group:
        years_to_50 = solo_yr
        trajectory, years_to_50, dominant_mode = _run_resistance_curve(
            moa_group, "solo", weed_pressure, ntsr_baseline_pct, metabolic_vuln_factor, years
        )

    durability_gain_years = max(0, years_to_50 - solo_yr)
    final_control = trajectory[-1]["weed_control_pct"]

    if years_to_50 > years and final_control >= 75.0:
        verdict = "go"
        verdict_label = f"Durable >{years} Seasons ({final_control:.0f}% Final Control)"
    elif years_to_50 >= 8:
        verdict = "caution"
        verdict_label = f"Moderate Durability (~{years_to_50} Years Before Failure)"
    else:
        verdict = "stop"
        verdict_label = f"Rapid Resistance Breakdown (~{years_to_50} Years)"

    warnings: List[str] = []
    recommendations: List[str] = []
    if partner_moa_group == moa_group and strategy != "solo":
        warnings.append(
            f"Redundant MoA alert: partner '{partner_moa_group}' shares the exact same site of action as '{moa_group}' — zero resistance delay!"
        )
        recommendations.append("Select a partner herbicide from a genuinely different HRAC MoA group.")
    if metabolic_vuln_factor >= 1.15:
        warnings.append(
            f"High metabolic NTSR vulnerability ({metabolic_vuln_factor:.2f}x): soft CYP/GST/UGT handles let weeds evolve multi-herbicide detox faster."
        )
        recommendations.append("Pair with a non-CYP-cleared pre-emergent partner (e.g., HRAC 15) and cultural seedbank control.")
    if strategy == "solo":
        mix_yr = next(
            item["years_to_50pct_resistance"] for item in strategy_comparison if item["strategy"] == "two_way_mix"
        )
        recommendations.append(
            f"Switching from solo spraying to a 2-way MoA tank mix extends durability from {solo_yr} yr to {min(years, mix_yr)}+ yr."
        )

    yr_text = f">{years} seasons" if years_to_50 > years else f"about {years_to_50} seasons"
    layperson_summary = (
        f"Under '{_STRATEGY_META[strategy]['label']}' against {weed_pressure.replace('_', ' ')} weeds, {moa_group} lasts {yr_text} before weeds reach 50% resistance ({final_control:.0f}% control remaining at Year {years}). "
        f"Failure is driven primarily by {dominant_mode}."
    )
    chemist_summary = (
        f"MoA={moa_group} | Strategy={strategy} | Partner={partner_moa_group} | "
        f"MetabolicRisk={met_score:.0f}/100 (NTSR_factor={metabolic_vuln_factor:.2f}x) | "
        f"Yr50={yr_text} (+{durability_gain_years} yr vs solo) | "
        f"Yr{years}(TSR={trajectory[-1]['tsr_pct']}%, NTSR={trajectory[-1]['ntsr_pct']}%, Control={final_control}%)."
    )

    return {
        "canonical_smiles": profile["canonical_smiles"],
        "detected_moa_group": moa_group,
        "strategy": strategy,
        "partner_moa_group": partner_moa_group,
        "metabolic_risk_score": round(met_score, 1),
        "metabolic_ntsr_multiplier": metabolic_vuln_factor,
        "years_to_50pct_resistance": years_to_50,
        "durability_gain_years": durability_gain_years,
        "final_control_pct": final_control,
        "dominant_failure_mode": dominant_mode,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "trajectory": trajectory,
        "strategy_comparison": strategy_comparison,
        "warnings": warnings,
        "recommendations": recommendations,
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
    }


# ---------------------------------------------------------------------------
# 3. Soil Column Leaching & Buffer-Zone Simulator
# ---------------------------------------------------------------------------

_SOIL_TEXTURES: Dict[str, Dict[str, float]] = {
    "sandy": {"f_oc": 0.006, "rho_b": 1.55, "theta_v": 0.22, "runoff_base": 0.04, "label": "Sandy (Coarse, Low OM)"},
    "loam": {"f_oc": 0.018, "rho_b": 1.35, "theta_v": 0.30, "runoff_base": 0.10, "label": "Loam (Balanced Ag Soil)"},
    "clay_loam": {"f_oc": 0.025, "rho_b": 1.28, "theta_v": 0.36, "runoff_base": 0.24, "label": "Clay Loam (High Runoff)"},
    "muck_high_om": {"f_oc": 0.120, "rho_b": 0.85, "theta_v": 0.45, "runoff_base": 0.08, "label": "Muck / High Organic Matter"},
}

_RAINFALL_REGIMES: Dict[str, Dict[str, float]] = {
    "dry": {"infil_cm": 12.0, "runoff_mult": 0.35, "label": "Dry Post-Spray (3 cm rain / 30d)"},
    "normal": {"infil_cm": 32.0, "runoff_mult": 1.0, "label": "Normal Season (10 cm rain / 30d)"},
    "heavy_storm": {"infil_cm": 68.0, "runoff_mult": 2.4, "label": "Heavy Storm Front (22 cm rain / 30d)"},
}


def simulate_soil_column_leaching(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Simulate 1D soil retardation, 30-day depth plume, TFA metabolite leaching, and buffer sizing."""
    smiles = (payload.get("smiles") or "").strip()
    if not smiles:
        raise ValueError("SMILES is required.")

    soil_texture = (payload.get("soil_texture") or "loam").strip()
    soil_ph = max(4.0, min(8.5, float(payload.get("soil_ph", 6.5))))
    rainfall_regime = (payload.get("rainfall_regime") or "normal").strip()
    buffer_width_m = max(0.0, min(30.0, float(payload.get("buffer_width_m", 5.0))))
    water_table_depth_cm = max(30.0, min(300.0, float(payload.get("water_table_depth_cm", 120.0))))
    nozzle_drift_class = str(payload.get("nozzle_drift_class") or "standard").strip().lower()
    nozzle_specs = [
        ("standard", "Standard Flat-Fan (0%)", 0.0),
        ("air_50", "50% Air-Induction (JKI)", 50.0),
        ("air_75", "75% Low-Drift (JKI)", 75.0),
        ("air_90", "90% Ultra-Low-Drift (JKI)", 90.0),
    ]
    nozzle_map = {k: red for k, _, red in nozzle_specs}
    if nozzle_drift_class not in nozzle_map:
        nozzle_drift_class = "standard"
    nozzle_reduction_pct = nozzle_map[nozzle_drift_class]

    profile = compute_full_rdkit_profile(smiles, domain_profile="agro_herbicide")
    mol = profile.get("mol")
    if mol is None:
        raise ValueError("Invalid SMILES string.")

    desc = profile["descriptors"]
    canon = profile["canonical_smiles"]
    ion = profile["ionization"]
    _, acidic_pka, basic_pka = _agro_acid_override(mol, ion)
    clogp = float(desc.get("clogp") or 2.0)

    dt50_days = float(estimate_soil_dt50(mol, desc, canon))
    log_koc = float(compute_log_koc_at_ph(clogp, acidic_pka, basic_pka, soil_ph, canon))
    koc = 10.0 ** log_koc
    gus = float(compute_gus(dt50_days, log_koc))
    gus_class = classify_gus(gus)
    persistence_class = classify_persistence(dt50_days)

    soil = _SOIL_TEXTURES.get(soil_texture, _SOIL_TEXTURES["loam"])
    rain = _RAINFALL_REGIMES.get(rainfall_regime, _RAINFALL_REGIMES["normal"])

    # Retardation factor Rf = 1 + (rho_b * Kd / theta_v)
    kd = koc * soil["f_oc"]
    rf_parent = max(1.02, 1.0 + (soil["rho_b"] * kd) / soil["theta_v"])

    # Effective pore water velocity -> 30-day solute wetting depth = (infiltration / theta_v) / Rf
    pore_front_cm = rain["infil_cm"] / soil["theta_v"]
    decay_30d = math.exp(-math.log(2.0) * 30.0 / max(1.0, dt50_days))
    parent_peak_depth_cm = min(220.0, (pore_front_cm / rf_parent) * 0.85)
    parent_max_depth_cm = min(240.0, parent_peak_depth_cm * 1.9 + 6.0)

    # -CF3 -> Trifluoroacetic acid (TFA) persistent mobile groundwater tracer
    has_cf3 = _has_smarts(mol, "[CX4](F)(F)F")
    has_cf2 = _has_smarts(mol, "[CX4](F)(F)")
    tfa_warning = bool(has_cf3 or ("C(F)(F)F" in canon))
    tfa_rf = max(1.02, 1.0 + (soil["rho_b"] * (2.5 * soil["f_oc"])) / soil["theta_v"]) if tfa_warning else None
    tfa_max_depth_cm = min(250.0, (pore_front_cm / (tfa_rf or 1.05)) * 1.65 + 10.0) if tfa_warning else 0.0

    # Depth profile across 0..150 cm
    depths = [0, 15, 30, 45, 60, 75, 90, 120, 150]
    depth_profile: List[Dict[str, Any]] = []
    sigma_parent = max(8.0, 0.38 * parent_max_depth_cm)
    raw_p: List[float] = []
    raw_tfa: List[float] = []
    for d in depths:
        val_p = math.exp(-0.5 * ((d - parent_peak_depth_cm) / sigma_parent) ** 2)
        raw_p.append(val_p)
        if tfa_warning:
            tfa_peak = min(145.0, pore_front_cm / (tfa_rf or 1.05) * 0.95)
            sigma_tfa = max(14.0, 0.42 * tfa_max_depth_cm)
            raw_tfa.append(math.exp(-0.5 * ((d - tfa_peak) / sigma_tfa) ** 2))
        else:
            raw_tfa.append(0.0)

    sum_p = max(1e-6, sum(raw_p))
    sum_tfa = max(1e-6, sum(raw_tfa))
    for idx, d in enumerate(depths):
        p_mass_pct = round(100.0 * (raw_p[idx] / sum_p) * decay_30d, 1)
        tfa_mass_pct = round(100.0 * (raw_tfa[idx] / sum_tfa) * 0.35, 1) if tfa_warning else 0.0
        depth_profile.append(
            {
                "depth_cm": d,
                "parent_residue_pct": p_mass_pct,
                "tfa_degradate_pct": tfa_mass_pct,
            }
        )

    # Groundwater reach fraction at user water_table_depth_cm
    gw_parent_pct = round(min(95.0, max(0.1, 100.0 * decay_30d * math.exp(-max(0.0, (water_table_depth_cm - parent_peak_depth_cm) / (sigma_parent * 1.4))))), 1)
    if parent_max_depth_cm < water_table_depth_cm * 0.65:
        gw_parent_pct = round(min(gw_parent_pct, 2.5), 1)
    gw_tfa_pct = (
        round(min(95.0, max(5.0, 35.0 * (pore_front_cm / max(40.0, water_table_depth_cm)))), 1)
        if tfa_warning
        else 0.0
    )

    # Vegetative buffer strip mitigation for surface runoff
    raw_runoff = soil["runoff_base"] * rain["runoff_mult"] * (1.15 if koc < 150 else 0.9)
    buffer_filter_efficiency = 1.0 - math.exp(-0.14 * buffer_width_m)
    runoff_edge_of_field_pct = round(min(35.0, max(0.2, 100.0 * raw_runoff * (1.0 - 0.78 * buffer_filter_efficiency))), 1)

    recommended_min_buffer_m = 5.0
    if runoff_edge_of_field_pct > 8.0 or gw_parent_pct > 10.0:
        recommended_min_buffer_m = 15.0
    elif runoff_edge_of_field_pct > 4.0 or tfa_warning:
        recommended_min_buffer_m = 10.0

    # FOCUS Ganzelmeier field-crop spray drift % at buffer distance & nozzle reduction
    baseline_drift_pct = round(min(2.77, 2.77 * (max(1.0, buffer_width_m) ** -0.97)), 3)
    mitigated_drift_pct = round(baseline_drift_pct * (1.0 - nozzle_reduction_pct / 100.0), 3)
    nozzle_comparison = [
        {
            "nozzle_class": k,
            "label": lbl,
            "reduction_pct": red,
            "drift_pct": round(baseline_drift_pct * (1.0 - red / 100.0), 3),
        }
        for k, lbl, red in nozzle_specs
    ]

    # Soil pH 4.5 -> 8.5 ionization / sorption / GUS sensitivity sweep
    ph_sensitivity_sweep: List[Dict[str, Any]] = []
    for ph_pt in (4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5):
        lk_pt = float(compute_log_koc_at_ph(clogp, acidic_pka, basic_pka, ph_pt, canon))
        koc_pt = 10.0 ** lk_pt
        kd_pt = koc_pt * soil["f_oc"]
        rf_pt = max(1.02, 1.0 + (soil["rho_b"] * kd_pt) / soil["theta_v"])
        gus_pt = float(compute_gus(dt50_days, lk_pt))
        peak_pt = min(220.0, (pore_front_cm / rf_pt) * 0.85)
        max_depth_pt = min(240.0, peak_pt * 1.9 + 6.0)
        ph_sensitivity_sweep.append(
            {
                "soil_ph": ph_pt,
                "log_koc": round(lk_pt, 2),
                "gus_score": round(gus_pt, 2),
                "gus_class": classify_gus(gus_pt),
                "retardation_factor": round(rf_pt, 2),
                "parent_max_depth_cm": round(max_depth_pt, 0),
            }
        )
    gus_vals = [p["gus_score"] for p in ph_sensitivity_sweep]
    ph_sensitivity_delta_gus = round(max(gus_vals) - min(gus_vals), 2) if gus_vals else 0.0
    ionizable_ph_warning = ph_sensitivity_delta_gus >= 0.6

    warnings: List[str] = []
    if baseline_drift_pct > 0.5 and nozzle_drift_class == "standard":
        warnings.append(
            f"Off-target spray drift at {max(1.0, buffer_width_m):.0f} m is {baseline_drift_pct:.2f}% with a standard nozzle — switching to 75–90% air-induction nozzles drops drift to {baseline_drift_pct * 0.25:.2f}–{baseline_drift_pct * 0.10:.2f}%."
        )
    if ionizable_ph_warning:
        warnings.append(
            f"High pH-dependent leaching swing (ΔGUS = {ph_sensitivity_delta_gus:.2f} across soil pH 4.5–8.5): verify local field soil pH before extrapolating mobility."
        )
    if tfa_warning:
        warnings.append(
            "PFAS/TFA precursor (-CF3 group detected): parent breakdown forms Trifluoroacetic Acid (TFA), a non-degrading mobile anion that bypasses clay/OM sorption and reaches groundwater."
        )
    elif has_cf2:
        warnings.append("Difluoromethyl (-CF2-) motif flagged for fluorinated persistence check.")
    if parent_max_depth_cm >= water_table_depth_cm * 0.85:
        warnings.append(
            f"Deep parent leaching alert: estimated 30-day plume front ({parent_max_depth_cm:.0f} cm) approaches or reaches the {water_table_depth_cm:.0f} cm water table."
        )
    if runoff_edge_of_field_pct >= 6.0:
        warnings.append(
            f"Surface runoff risk ({runoff_edge_of_field_pct:.1f}%): widen vegetative buffer strip from {buffer_width_m:.0f} m to >= {recommended_min_buffer_m:.0f} m."
        )

    if tfa_warning or parent_max_depth_cm >= water_table_depth_cm or gw_parent_pct >= 18.0:
        risk_tier = "High"
        verdict = "stop"
        verdict_label = "High Groundwater / Runoff Exposure Risk"
    elif gw_parent_pct >= 6.0 or runoff_edge_of_field_pct >= 5.0 or gus >= 2.2:
        risk_tier = "Moderate"
        verdict = "caution"
        verdict_label = "Moderate Mobility — Buffer & Rate Controls Needed"
    else:
        risk_tier = "Low"
        verdict = "go"
        verdict_label = "Retained in Root Zone — Low Leaching Risk"

    layperson_summary = (
        f"In {_SOIL_TEXTURES[soil_texture]['label'].lower()} at pH {soil_ph:.1f} under {rainfall_regime.replace('_', ' ')} rainfall, the active stays mainly in the top {parent_max_depth_cm:.0f} cm of soil (~{gw_parent_pct:.1f}% reaches the {water_table_depth_cm:.0f} cm water table after 30 days). "
        + (
            f"WARNING: because the molecule carries a -CF3 group, it forms persistent TFA that can migrate down to {tfa_max_depth_cm:.0f} cm."
            if tfa_warning
            else f"A {buffer_width_m:.0f} m grass buffer strip keeps edge-of-field runoff to {runoff_edge_of_field_pct:.1f}%."
        )
    )
    chemist_summary = (
        f"DT50_soil={dt50_days:.1f} d ({persistence_class}) | logKoc(pH {soil_ph:.1f})={log_koc:.2f} (Koc={koc:.0f}) | "
        f"GUS={gus:.2f} ({gus_class}) | Kd={kd:.2f} | Rf={rf_parent:.2f} | "
        f"PlumeMax={parent_max_depth_cm:.0f} cm | GW_reach={gw_parent_pct:.1f}% | "
        f"TFA_warning={tfa_warning} | Runoff={runoff_edge_of_field_pct:.1f}%."
    )

    return {
        "canonical_smiles": canon,
        "soil_texture": soil_texture,
        "soil_ph": soil_ph,
        "rainfall_regime": rainfall_regime,
        "buffer_width_m": buffer_width_m,
        "water_table_depth_cm": water_table_depth_cm,
        "soil_dt50_days": round(dt50_days, 1),
        "log_koc_at_ph": round(log_koc, 2),
        "gus_score": round(gus, 2),
        "gus_class": gus_class,
        "persistence_class": persistence_class,
        "retardation_factor": round(rf_parent, 2),
        "parent_max_depth_cm": round(parent_max_depth_cm, 0),
        "groundwater_reach_pct": gw_parent_pct,
        "tfa_warning": tfa_warning,
        "tfa_max_depth_cm": round(tfa_max_depth_cm, 0),
        "tfa_groundwater_reach_pct": gw_tfa_pct,
        "runoff_edge_of_field_pct": runoff_edge_of_field_pct,
        "recommended_min_buffer_m": recommended_min_buffer_m,
        "risk_tier": risk_tier,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "depth_profile": depth_profile,
        "nozzle_drift_class": nozzle_drift_class,
        "nozzle_drift_reduction_pct": nozzle_reduction_pct,
        "baseline_drift_pct": baseline_drift_pct,
        "mitigated_drift_pct": mitigated_drift_pct,
        "nozzle_comparison": nozzle_comparison,
        "ph_sensitivity_sweep": ph_sensitivity_sweep,
        "ph_sensitivity_delta_gus": ph_sensitivity_delta_gus,
        "ionizable_ph_warning": ionizable_ph_warning,
        "warnings": warnings,
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
    }
