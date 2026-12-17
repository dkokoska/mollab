import math
from typing import Any, Dict, List

from .plant_translation import diagnose_in_vitro_to_plant


CROP_PROFILES: Dict[str, Dict[str, Any]] = {
    "corn": {
        "id": "corn",
        "label": "Corn (Maize)",
        "plain_label": "Corn (Strong natural CYP + GST detox)",
        "cyp_mult": 2.8,
        "gst_mult": 2.6,
        "ugt_mult": 1.4,
        "cuticle_mult": 0.84,
        "safener_bonus_scale": 1.0,
        "default_safener": "isoxadifen_ethyl",
    },
    "wheat": {
        "id": "wheat",
        "label": "Wheat / Cereals",
        "plain_label": "Wheat (High CYP + safener-responsive GST)",
        "cyp_mult": 2.4,
        "gst_mult": 2.3,
        "ugt_mult": 1.3,
        "cuticle_mult": 0.86,
        "safener_bonus_scale": 1.0,
        "default_safener": "cloquintocet_mexyl",
    },
    "soybean": {
        "id": "soybean",
        "label": "Soybean",
        "plain_label": "Soybean (Broadleaf UGT + ACCase tolerance)",
        "cyp_mult": 1.9,
        "gst_mult": 1.5,
        "ugt_mult": 2.5,
        "cuticle_mult": 1.05,
        "safener_bonus_scale": 0.25,
        "default_safener": "none",
    },
    "rice": {
        "id": "rice",
        "label": "Rice",
        "plain_label": "Rice (Strong CYP/GST + fenclorim response)",
        "cyp_mult": 2.6,
        "gst_mult": 2.1,
        "ugt_mult": 1.5,
        "cuticle_mult": 0.88,
        "safener_bonus_scale": 0.95,
        "default_safener": "fenclorim",
    },
    "canola": {
        "id": "canola",
        "label": "Canola / Oilseed Rape",
        "plain_label": "Canola (Waxy leaf cuticle, lower grass CYP)",
        "cyp_mult": 1.5,
        "gst_mult": 1.9,
        "ugt_mult": 2.1,
        "cuticle_mult": 0.78,
        "safener_bonus_scale": 0.30,
        "default_safener": "none",
    },
}

WEED_PROFILES: Dict[str, Dict[str, Any]] = {
    "palmer_amaranth": {
        "id": "palmer_amaranth",
        "label": "Palmer Amaranth (Susceptible Broadleaf)",
        "plain_label": "Palmer Amaranth (Standard Weed)",
        "cyp_mult": 0.55,
        "gst_mult": 0.60,
        "ugt_mult": 0.65,
        "cuticle_mult": 1.15,
    },
    "giant_foxtail": {
        "id": "giant_foxtail",
        "label": "Giant Foxtail (Susceptible Grass)",
        "plain_label": "Giant Foxtail (Standard Grass Weed)",
        "cyp_mult": 0.65,
        "gst_mult": 0.70,
        "ugt_mult": 0.70,
        "cuticle_mult": 0.95,
    },
    "waterhemp": {
        "id": "waterhemp",
        "label": "Common Waterhemp (Mixed Broadleaf)",
        "plain_label": "Waterhemp (Moderate Detox)",
        "cyp_mult": 0.60,
        "gst_mult": 0.85,
        "ugt_mult": 0.75,
        "cuticle_mult": 1.10,
    },
    "palmer_ntsr": {
        "id": "palmer_ntsr",
        "label": "Palmer Amaranth (Metabolic NTSR Resistant)",
        "plain_label": "Palmer Amaranth (Hard-to-Kill Detox Biotype)",
        "cyp_mult": 3.6,
        "gst_mult": 3.2,
        "ugt_mult": 2.4,
        "cuticle_mult": 1.05,
    },
    "blackgrass_ntsr": {
        "id": "blackgrass_ntsr",
        "label": "Blackgrass (Multi-Herbicide NTSR Biotype)",
        "plain_label": "Blackgrass (Super-Detox Resistant Grass)",
        "cyp_mult": 4.5,
        "gst_mult": 4.2,
        "ugt_mult": 2.2,
        "cuticle_mult": 0.90,
    },
}

SAFENER_PROFILES: Dict[str, Dict[str, Any]] = {
    "none": {
        "id": "none",
        "label": "None (Unsafened Spray)",
        "cyp_boost": 1.0,
        "gst_boost": 1.0,
        "ugt_boost": 1.0,
        "supported_crops": [],
    },
    "isoxadifen_ethyl": {
        "id": "isoxadifen_ethyl",
        "label": "Isoxadifen-ethyl (Corn / Rice CYP + UGT Inducer)",
        "cyp_boost": 3.8,
        "gst_boost": 1.5,
        "ugt_boost": 2.0,
        "supported_crops": ["corn", "rice"],
    },
    "benoxacor": {
        "id": "benoxacor",
        "label": "Benoxacor (Corn GST Phi/Tau Inducer)",
        "cyp_boost": 1.8,
        "gst_boost": 3.6,
        "ugt_boost": 1.3,
        "supported_crops": ["corn"],
    },
    "cloquintocet_mexyl": {
        "id": "cloquintocet_mexyl",
        "label": "Cloquintocet-mexyl (Wheat / Cereal Safener)",
        "cyp_boost": 3.6,
        "gst_boost": 2.5,
        "ugt_boost": 1.5,
        "supported_crops": ["wheat"],
    },
    "mefenpyr_diethyl": {
        "id": "mefenpyr_diethyl",
        "label": "Mefenpyr-diethyl (Wheat & Corn CYP/GST Safener)",
        "cyp_boost": 3.2,
        "gst_boost": 2.6,
        "ugt_boost": 1.4,
        "supported_crops": ["wheat", "corn"],
    },
    "fenclorim": {
        "id": "fenclorim",
        "label": "Fenclorim (Rice GST + CYP Safener)",
        "cyp_boost": 2.2,
        "gst_boost": 3.5,
        "ugt_boost": 1.4,
        "supported_crops": ["rice"],
    },
}


def _partition_metabolism_rates(soft_spots: List[Dict[str, Any]]) -> Dict[str, float]:
    k_cyp = 0.0
    k_gst = 0.0
    k_ugt = 0.0
    for spot in soft_spots:
        fam = str(spot.get("enzyme_family") or "").lower()
        k_val = float(spot.get("k_contrib_hr") or 0.0)
        if "gst" in fam:
            k_gst += k_val
        elif "ugt" in fam:
            k_ugt += k_val
        else:
            k_cyp += k_val
    return {"k_cyp": k_cyp, "k_gst": k_gst, "k_ugt": k_ugt}


def _auc48_factor(k_eff: float) -> float:
    """Normalized 48-hour time-averaged exposure fraction (1 - exp(-kt)) / (kt)."""
    kt = max(1e-4, float(k_eff) * 48.0)
    return (1.0 - math.exp(-kt)) / kt


def _species_rate_and_margin(
    base_margin: float,
    base_t12: float,
    rates: Dict[str, float],
    cyp_mult: float,
    gst_mult: float,
    ugt_mult: float,
    cuticle_mult: float,
    target_ic50_fold: float = 1.0,
) -> Dict[str, float]:
    # Include a small constitutive CYP housekeeping floor so even clean scaffolds show species differences
    k_eff = 0.004 + 0.006 * cyp_mult + rates["k_cyp"] * cyp_mult + rates["k_gst"] * gst_mult + rates["k_ugt"] * ugt_mult
    k_eff = max(0.004, min(1.4, k_eff))
    t12 = round(math.log(2.0) / k_eff, 2)

    pers_base = max(0.08, min(1.0, base_t12 / 10.0))
    peak_margin = base_margin / pers_base
    margin = peak_margin * cuticle_mult * _auc48_factor(k_eff) / max(1.0, target_ic50_fold)
    return {
        "k_met_hr": round(k_eff, 4),
        "half_life_hr": t12,
        "exposure_margin": round(max(0.001, margin), 2),
    }


def _hill_weed_pct(margin: float) -> float:
    return round(100.0 * (margin ** 1.8) / (margin ** 1.8 + 20.0 ** 1.8), 1)


def _hill_crop_injury_pct(margin: float) -> float:
    return round(100.0 * (margin ** 1.8) / (margin ** 1.8 + 32.0 ** 1.8), 1)


def simulate_crop_weed_selectivity(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Compare weed control vs. crop safety across species detox profiles, target tolerance, and safeners."""
    crop_id = str(payload.get("crop_id") or "corn").strip().lower()
    if crop_id not in CROP_PROFILES:
        crop_id = "corn"
    weed_id = str(payload.get("weed_id") or "palmer_amaranth").strip().lower()
    if weed_id not in WEED_PROFILES:
        weed_id = "palmer_amaranth"
    safener_id = str(payload.get("safener_id") or "none").strip().lower()
    if safener_id not in SAFENER_PROFILES:
        safener_id = "none"

    crop = CROP_PROFILES[crop_id]
    weed = WEED_PROFILES[weed_id]
    safener = SAFENER_PROFILES[safener_id]

    crop_target_ic50_fold = max(1.0, min(500.0, float(payload.get("crop_target_ic50_fold") or 1.0)))
    spray_rate_g_ha = max(1.0, min(5000.0, float(payload.get("spray_rate_g_ha") or 100.0)))

    diag = diagnose_in_vitro_to_plant(
        {
            "smiles": payload.get("smiles"),
            "name": payload.get("name"),
            "enzyme_ic50_nm": payload.get("enzyme_ic50_nm", 15.0),
            "target_compartment": payload.get("target_compartment", "chloroplast_stroma"),
            "target_tissue": payload.get("target_tissue", "meristem_systemic"),
            "substrate_km_ratio": payload.get("substrate_km_ratio", 5.0),
            "application_mode": payload.get("application_mode", "foliar_spray"),
            "spray_rate_g_ha": spray_rate_g_ha,
            "adjuvant": payload.get("adjuvant", "none"),
            "include_pro_ester_comparison": False,
        }
    )

    met = diag["plant_metabolism"]
    rates = _partition_metabolism_rates(met.get("soft_spots") or [])
    base_margin = float(diag["occupancy_metrics"]["occupancy_margin"])
    base_t12 = float(met["plant_half_life_hr"])

    # Determine safener fold induction (muted if mismatched to crop)
    safener_matched = safener_id == "none" or (crop_id in safener["supported_crops"])
    scale = float(crop["safener_bonus_scale"]) if safener_matched else 0.12
    cyp_saf = 1.0 + (float(safener["cyp_boost"]) - 1.0) * scale
    gst_saf = 1.0 + (float(safener["gst_boost"]) - 1.0) * scale
    ugt_saf = 1.0 + (float(safener["ugt_boost"]) - 1.0) * scale

    weed_res = _species_rate_and_margin(
        base_margin,
        base_t12,
        rates,
        weed["cyp_mult"],
        weed["gst_mult"],
        weed["ugt_mult"],
        weed["cuticle_mult"],
        target_ic50_fold=1.0,
    )
    crop_no_saf = _species_rate_and_margin(
        base_margin,
        base_t12,
        rates,
        crop["cyp_mult"],
        crop["gst_mult"],
        crop["ugt_mult"],
        crop["cuticle_mult"],
        target_ic50_fold=crop_target_ic50_fold,
    )
    crop_with_saf = _species_rate_and_margin(
        base_margin,
        base_t12,
        rates,
        crop["cyp_mult"] * cyp_saf,
        crop["gst_mult"] * gst_saf,
        crop["ugt_mult"] * ugt_saf,
        crop["cuticle_mult"],
        target_ic50_fold=crop_target_ic50_fold,
    )

    weed_ctrl = _hill_weed_pct(weed_res["exposure_margin"])
    crop_inj = _hill_crop_injury_pct(crop_with_saf["exposure_margin"])
    crop_inj_unsafened = _hill_crop_injury_pct(crop_no_saf["exposure_margin"])

    si = round(weed_res["exposure_margin"] / max(0.02, crop_with_saf["exposure_margin"]), 2)
    si_unsafened = round(weed_res["exposure_margin"] / max(0.02, crop_no_saf["exposure_margin"]), 2)

    # Spray rate sweep (0.25x .. 4.0x)
    rate_curve: List[Dict[str, Any]] = []
    for mult in [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0, 4.0]:
        mw = weed_res["exposure_margin"] * mult
        mc = crop_with_saf["exposure_margin"] * mult
        mcu = crop_no_saf["exposure_margin"] * mult
        rate_curve.append(
            {
                "rate_multiplier": mult,
                "rate_g_ha": round(spray_rate_g_ha * mult, 1),
                "weed_control_pct": _hill_weed_pct(mw),
                "crop_injury_pct": _hill_crop_injury_pct(mc),
                "crop_injury_unsafened_pct": _hill_crop_injury_pct(mcu),
            }
        )

    if si >= 3.5 and weed_ctrl >= 75.0 and crop_inj <= 18.0:
        verdict = "commercial_window"
        verdict_label = "Commercial Crop-Safe Window"
    elif si >= 1.7 and weed_ctrl >= 55.0 and crop_inj <= 35.0:
        verdict = "narrow_window"
        verdict_label = "Narrow Window — Needs Safener or Rate Care"
    else:
        verdict = "unsafe_or_ineffective"
        verdict_label = "Poor Selectivity (Crop Risk or Weak Weed Kill)"

    # Dominant selectivity mechanism
    if crop_target_ic50_fold >= 3.0:
        dominant_driver = "Target-Site Crop Tolerance"
    elif si >= 2.0:
        dominant_driver = "Differential Crop CYP/GST/UGT Detox"
    elif crop["cuticle_mult"] < weed["cuticle_mult"] * 0.85:
        dominant_driver = "Cuticular Uptake Difference"
    else:
        dominant_driver = "Insufficient Biochemical Separation"

    rec_safener_id = None
    rec_safener_name = None
    if safener_id == "none" and crop_inj > 18.0 and crop["default_safener"] != "none":
        rec_safener_id = crop["default_safener"]
        rec_safener_name = SAFENER_PROFILES[rec_safener_id]["label"]

    # Plain-English narrative
    if not safener_matched:
        safener_note = (
            f"Heads up: {safener['label']} is mainly active in {', '.join(safener['supported_crops'])}, so it adds minimal protection in {crop['label']}."
        )
    elif safener_id != "none":
        safener_note = (
            f"Safener effect: {safener['label']} shrinks {crop['label']} injury from {crop_inj_unsafened:.0f}% down to {crop_inj:.0f}% (boosting Selectivity Index from {si_unsafened:.1f}x to {si:.1f}x)."
        )
    elif rec_safener_name:
        safener_note = (
            f"Unsafened crop risk is {crop_inj:.0f}%. Adding {rec_safener_name} would rapidly speed up crop detox."
        )
    else:
        safener_note = "No safener applied — selectivity relies purely on natural species differences."

    if verdict == "commercial_window":
        headline = f"Safe field window! Controls ~{weed_ctrl:.0f}% of {weed['label']} while keeping {crop['label']} injury low (~{crop_inj:.0f}%)."
        rec_plain = "Maintain current selectivity drivers; verify across multiple weather/growth-stage trials."
    elif weed_ctrl < 55.0:
        headline = f"Weak weed control (~{weed_ctrl:.0f}%): even susceptible weeds clear or block too much active before reaching the target."
        rec_plain = "First fix upstream delivery/potency in the 6-Barrier Diagnosis or boost spray uptake / pro-ester masking."
    else:
        headline = f"Crop injury risk (~{crop_inj:.0f}%) in {crop['label']}: weed kill ({weed_ctrl:.0f}%) and crop tolerance overlap too closely (SI = {si:.1f}x)."
        rec_plain = (
            f"Pair with {rec_safener_name} OR engineer a crop-metabolizable soft-spot (e.g. aryl methoxy/methyl or GST handle) so {crop['label']} detoxifies it faster than weeds."
            if rec_safener_name
            else "Engineer a metabolic soft-spot that crop CYP/UGTs clear rapidly, or use post-emergence directed/trait selectivity."
        )

    why_crop_survives = (
        f"{crop['label']} clears the active with a ~{crop_with_saf['half_life_hr']:.1f}h plant half-life vs. ~{weed_res['half_life_hr']:.1f}h in {weed['label']}"
        + (f", plus {crop_target_ic50_fold:.0f}x target-site enzyme tolerance." if crop_target_ic50_fold > 1.0 else ".")
    )

    chemist_summary = (
        f"SI={si:.2f}x (unsafened {si_unsafened:.2f}x) | {crop['label']} t1/2={crop_with_saf['half_life_hr']:.1f}h (margin={crop_with_saf['exposure_margin']:.2f}x, injury={crop_inj:.1f}%) "
        f"vs. {weed['label']} t1/2={weed_res['half_life_hr']:.1f}h (margin={weed_res['exposure_margin']:.2f}x, control={weed_ctrl:.1f}%)."
    )

    return {
        "canonical_smiles": diag["canonical_smiles"],
        "name": diag["name"],
        "crop_id": crop_id,
        "crop_label": crop["label"],
        "weed_id": weed_id,
        "weed_label": weed["label"],
        "safener_id": safener_id,
        "safener_label": safener["label"],
        "safener_matched_to_crop": safener_matched,
        "crop_target_ic50_fold": crop_target_ic50_fold,
        "spray_rate_g_ha": round(spray_rate_g_ha, 1),
        "selectivity_index": si,
        "selectivity_index_unsafened": si_unsafened,
        "weed_control_pct": weed_ctrl,
        "crop_injury_pct": crop_inj,
        "crop_injury_unsafened_pct": crop_inj_unsafened,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "dominant_driver": dominant_driver,
        "recommended_safener_id": rec_safener_id,
        "recommended_safener_name": rec_safener_name,
        "crop_metrics": {
            **crop_with_saf,
            "half_life_unsafened_hr": crop_no_saf["half_life_hr"],
            "exposure_margin_unsafened": crop_no_saf["exposure_margin"],
            "cyp_relative": round(crop["cyp_mult"] * cyp_saf, 2),
            "gst_relative": round(crop["gst_mult"] * gst_saf, 2),
            "ugt_relative": round(crop["ugt_mult"] * ugt_saf, 2),
        },
        "weed_metrics": {
            **weed_res,
            "cyp_relative": weed["cyp_mult"],
            "gst_relative": weed["gst_mult"],
            "ugt_relative": weed["ugt_mult"],
        },
        "rate_curve": rate_curve,
        "layperson_story": {
            "headline": headline,
            "why_crop_survives": why_crop_survives,
            "safener_note": safener_note,
            "recommendation_plain": rec_plain,
        },
        "chemist_summary": chemist_summary,
    }
