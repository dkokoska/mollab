"""Formulation & Solid-Form Sandbox: Salt Selection (delta-pKa), Yalkowsky GSE, pH-Solubility, BCS I-IV & Agro Spray-Tank."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

from rdkit import Chem
from rdkit.Chem import Crippen, Descriptors, rdMolDescriptors

from .bench import compute_ph_titration
from .chem import compute_esol, standardize_smiles

# Curated pharmaceutical & agrochemical salt counterions (14 total including free form).
# kind='acid_counterion' forms salts with basic APIs/actives.
# kind='base_counterion' forms salts with acidic APIs/actives.
SALT_COUNTERIONS: List[Dict[str, Any]] = [
    {
        "id": "free",
        "name": "Free Form (Neutral)",
        "formula_ion": "—",
        "kind": "free",
        "pka": None,
        "mw": 0.0,
        "boost_max": 1.0,
        "risk": "Baseline crystalline solubility; no counterion mass penalty.",
    },
    # 7 Acidic counterions (for basic drugs/actives)
    {
        "id": "hcl",
        "name": "Hydrochloride (HCl)",
        "formula_ion": "Cl⁻",
        "kind": "acid_counterion",
        "pka": -6.3,
        "mw": 36.46,
        "boost_max": 12.0,
        "risk": "Common-ion suppression in gastric fluid (0.1 M HCl); mild hygroscopicity risk.",
    },
    {
        "id": "mesylate",
        "name": "Mesylate (CH₃SO₃⁻)",
        "formula_ion": "CH₃SO₃⁻",
        "kind": "acid_counterion",
        "pka": -1.9,
        "mw": 96.11,
        "boost_max": 20.0,
        "risk": "Excellent dissolution boost; monitor trace alcohols for genotoxic alkyl mesylate formation.",
    },
    {
        "id": "tosylate",
        "name": "Tosylate (TsO⁻)",
        "formula_ion": "C₇H₇SO₃⁻",
        "kind": "acid_counterion",
        "pka": -2.8,
        "mw": 172.20,
        "boost_max": 10.0,
        "risk": "Higher crystallinity & lower hygroscopicity; heavier counterion lowers drug load.",
    },
    {
        "id": "maleate",
        "name": "Maleate",
        "formula_ion": "C₄H₃O₄⁻",
        "kind": "acid_counterion",
        "pka": 1.9,
        "mw": 116.07,
        "boost_max": 8.0,
        "risk": "Good solid-state stability; check stereochemical isomerization & low-solubility disproportionate salts.",
    },
    {
        "id": "fumarate",
        "name": "Fumarate",
        "formula_ion": "C₄H₃O₄⁻",
        "kind": "acid_counterion",
        "pka": 3.0,
        "mw": 116.07,
        "boost_max": 6.0,
        "risk": "Low hygroscopicity & favorable tabletability; weaker acid may give borderline ΔpKa.",
    },
    {
        "id": "tartrate",
        "name": "L-Tartrate",
        "formula_ion": "C₄H₅O₆⁻",
        "kind": "acid_counterion",
        "pka": 3.0,
        "mw": 150.09,
        "boost_max": 7.0,
        "risk": "Biocompatible chiral counterion; moderate hygroscopicity and polymorph screening advised.",
    },
    {
        "id": "citrate",
        "name": "Citrate",
        "formula_ion": "C₆H₇O₇⁻",
        "kind": "acid_counterion",
        "pka": 3.1,
        "mw": 192.12,
        "boost_max": 6.0,
        "risk": "High counterion MW reduces potency/g; self-buffering in acidic GI micro-environment.",
    },
    # 7 Basic counterions (for acidic drugs/herbicides)
    {
        "id": "sodium",
        "name": "Sodium (Na⁺)",
        "formula_ion": "Na⁺",
        "kind": "base_counterion",
        "pka": 14.0,
        "mw": 22.99,
        "boost_max": 18.0,
        "risk": "Strong solubility lift & tiny MW penalty; watch hygroscopicity & hydrate formation.",
    },
    {
        "id": "potassium",
        "name": "Potassium (K⁺)",
        "formula_ion": "K⁺",
        "kind": "base_counterion",
        "pka": 14.0,
        "mw": 39.10,
        "boost_max": 16.0,
        "risk": "Very soluble; often slightly less hygroscopic than Na⁺ (common for agro sulfonylureas/acids).",
    },
    {
        "id": "calcium",
        "name": "Calcium (½ Ca²⁺)",
        "formula_ion": "½Ca²⁺",
        "kind": "base_counterion",
        "pka": 12.6,
        "mw": 20.04,
        "boost_max": 4.0,
        "risk": "Divalent lattice lowers aqueous solubility relative to Na⁺/K⁺; can mimic hard-water precipitation.",
    },
    {
        "id": "tromethamine",
        "name": "Tromethamine (TRIS)",
        "formula_ion": "C₄H₁₂NO₃⁺",
        "kind": "base_counterion",
        "pka": 8.1,
        "mw": 121.14,
        "boost_max": 12.0,
        "risk": "Non-metal organic counterion with strong dissolution rate gain; moderate hygroscopicity.",
    },
    {
        "id": "meglumine",
        "name": "Meglumine",
        "formula_ion": "C₇H₁₈NO₅⁺",
        "kind": "base_counterion",
        "pka": 9.5,
        "mw": 195.21,
        "boost_max": 15.0,
        "risk": "High solubilization for poorly soluble acids; high MW lowers active dose loading.",
    },
    {
        "id": "ipa",
        "name": "Isopropylamine (IPA)",
        "formula_ion": "(CH₃)₂CHNH₃⁺",
        "kind": "base_counterion",
        "pka": 10.6,
        "mw": 59.11,
        "boost_max": 18.0,
        "risk": "Classic agrochemical herbicide salt (e.g., glyphosate/2,4-D SL formulations); check spray-tank volatility.",
    },
    {
        "id": "choline",
        "name": "Choline",
        "formula_ion": "C₅H₁₄NO⁺",
        "kind": "base_counterion",
        "pka": 13.9,
        "mw": 104.17,
        "boost_max": 14.0,
        "risk": "Low-volatility agro & pharma salt (used in modern low-drift 2,4-D choline formulations).",
    },
]

AGRO_ADJUVANTS: List[Dict[str, Any]] = [
    {
        "id": "none",
        "name": "No Adjuvant (Water Only)",
        "category": "Baseline",
        "solubility_effect": "None",
        "penetration_gain": "1.0×",
        "note": "Baseline spray tank without surfactant or water conditioner.",
    },
    {
        "id": "ams",
        "name": "Ammonium Sulfate (AMS)",
        "category": "Water Conditioner",
        "solubility_effect": "Sequesters Ca²⁺/Mg²⁺",
        "penetration_gain": "1.3× (weak acids)",
        "note": "Binds hard-water cations so weak-acid herbicides remain in active ammonium form.",
    },
    {
        "id": "mso",
        "name": "Methylated Seed Oil (MSO)",
        "category": "Lipid Ester",
        "solubility_effect": "Solubilizes lipophilic a.i.",
        "penetration_gain": "2.4×",
        "note": "Softens waxy leaf cuticle strongly; best for LogP > 2.5 actives (monitor crop burn).",
    },
    {
        "id": "nis",
        "name": "Non-Ionic Surfactant (NIS)",
        "category": "Spreader / Wetter",
        "solubility_effect": "Lowers surface tension",
        "penetration_gain": "1.6×",
        "note": "Gentle universal wetting agent for polar & moderately lipophilic SL/SC/WG sprays.",
    },
    {
        "id": "coc",
        "name": "Crop Oil Concentrate (COC)",
        "category": "Paraffinic Oil + Emulsifier",
        "solubility_effect": "Moderate oil solubilization",
        "penetration_gain": "2.0×",
        "note": "Balanced droplet retention & cuticle penetration for mid-to-high LogP herbicides.",
    },
]

_MAX_SOL_CAP = 500.0


def _estimate_melting_point_c(mol: Chem.Mol, mw: float, hbd: int, aro_rings: int, rotb: int) -> float:
    amide_pat = Chem.MolFromSmarts("[NX3][CX3](=[OX1])")
    urea_pat = Chem.MolFromSmarts("[NX3][CX3](=[OX1])[NX3]")
    n_amide = len(mol.GetSubstructMatches(amide_pat)) if amide_pat else 0
    n_urea = len(mol.GetSubstructMatches(urea_pat)) if urea_pat else 0
    est = 52.0 + 0.19 * mw + 16.0 * aro_rings + 12.0 * hbd + 14.0 * n_amide + 22.0 * n_urea - 4.2 * rotb
    return round(max(40.0, min(300.0, est)), 1)


def _hh_solubility_mg_ml(s0_mg_ml: float, ph: float, acid_pkas: List[float], base_pkas: List[float]) -> tuple[float, float, float]:
    """Return (solubility_mg_ml, fraction_neutral, log_ion_ratio)."""
    acid_term = sum(math.pow(10.0, max(-10.0, min(10.0, ph - pka))) for pka in acid_pkas)
    base_term = sum(math.pow(10.0, max(-10.0, min(10.0, pka - ph))) for pka in base_pkas)
    ratio = 1.0 + acid_term + base_term
    f_neutral = 1.0 / ratio
    s_ph = min(_MAX_SOL_CAP, max(1e-6, s0_mg_ml * ratio))
    return s_ph, f_neutral, math.log10(max(1.0, ratio))


def _estimate_peff_e4(tpsa: float, hbd: int, mw: float, logd_65: float) -> float:
    """Empirical jejunal permeability estimate (x10^-4 cm/s; >=1.5 = BCS high permeability, ~metoprolol)."""
    # Peak around LogD 1-3; penalized by TPSA, HBD, MW.
    lip_penalty = 0.0
    if logd_65 < -1.0:
        lip_penalty = (-1.0 - logd_65) * 0.45
    elif logd_65 > 4.2:
        lip_penalty = (logd_65 - 4.2) * 0.35
    log_peff = 0.92 - 0.011 * tpsa - 0.14 * hbd - 0.0012 * max(0.0, mw - 300.0) - lip_penalty
    peff = math.pow(10.0, max(-2.2, min(1.3, log_peff)))
    return round(peff, 2)


def _bcs_class_label(d0: float, high_perm: bool) -> str:
    high_sol = d0 <= 1.0
    if high_sol and high_perm:
        return "Class I"
    if not high_sol and high_perm:
        return "Class II"
    if high_sol and not high_perm:
        return "Class III"
    return "Class IV"


def compute_formulation_profile(
    smiles: str,
    name: str = "",
    lens: str = "pharma",
    dose_mg: float = 100.0,
    salt_id: str = "free",
    melting_point_c: Optional[float] = None,
    spray_ph: float = 6.5,
    water_hardness_ppm: float = 150.0,
    adjuvant_id: str = "none",
) -> Dict[str, Any]:
    mol, canon, _ik, formula = standardize_smiles(smiles)
    display_name = (name or "").strip() or formula
    clean_lens = "agro" if (lens or "").strip().lower() == "agro" else "pharma"
    clean_dose = max(0.1, min(5000.0, float(dose_mg or 100.0)))
    clean_spray_ph = max(2.0, min(11.0, float(spray_ph if spray_ph is not None else 6.5)))
    clean_hardness = max(0.0, min(600.0, float(water_hardness_ppm if water_hardness_ppm is not None else 150.0)))

    mw = round(float(Descriptors.MolWt(mol)), 2)
    clogp = round(float(Crippen.MolLogP(mol)), 2)
    tpsa = round(float(rdMolDescriptors.CalcTPSA(mol)), 2)
    hbd = int(rdMolDescriptors.CalcNumHBD(mol))
    hba = int(rdMolDescriptors.CalcNumHBA(mol))
    rotb = int(rdMolDescriptors.CalcNumRotatableBonds(mol))
    aro_rings = int(rdMolDescriptors.CalcNumAromaticRings(mol))

    esol = compute_esol(mol, mw, clogp, rotb)
    s0_esol = max(1e-5, float(esol.get("mg_per_ml") or 0.05))

    mp_estimated = melting_point_c is None
    tm_c = _estimate_melting_point_c(mol, mw, hbd, aro_rings, rotb) if mp_estimated else round(max(0.0, min(400.0, float(melting_point_c))), 1)

    # Yalkowsky General Solubility Equation (GSE): log10 S0(M) = 0.5 - 0.01*(Tm - 25) - cLogP
    log10_s0_m = 0.5 - 0.01 * (tm_c - 25.0) - clogp
    s0_gse = max(1e-5, min(_MAX_SOL_CAP, math.pow(10.0, log10_s0_m) * mw))

    # Geometric blend of ESOL and GSE for robust intrinsic solubility
    s0_intrinsic = max(1e-5, min(_MAX_SOL_CAP, math.sqrt(s0_esol * s0_gse)))

    titration = compute_ph_titration(canon, name=display_name, target_ph=7.4)
    sites = titration.get("sites") or []
    acid_pkas = sorted([round(float(s["pka"]), 2) for s in sites if s.get("kind") == "acid"])
    base_pkas = sorted([round(float(s["pka"]), 2) for s in sites if s.get("kind") == "base"], reverse=True)

    if acid_pkas and base_pkas:
        dominant_type = "Zwitterion / Amphoteric"
    elif acid_pkas:
        dominant_type = "Weak Acid"
    elif base_pkas:
        dominant_type = "Weak Base"
    else:
        dominant_type = "Neutral (Non-Ionizable)"

    # Evaluate all 14+1 counterions via ΔpKa rule
    salt_matrix: List[Dict[str, Any]] = []
    salt_lookup: Dict[str, Dict[str, Any]] = {}

    for ci in SALT_COUNTERIONS:
        cid = ci["id"]
        kind = ci["kind"]
        ci_pka = ci["pka"]
        ci_mw = float(ci["mw"])
        delta_pka: Optional[float] = None
        verdict = "Free Form"
        boost = 1.0
        salt_factor = 1.0

        if kind == "acid_counterion":
            if base_pkas:
                delta_pka = round(base_pkas[0] - float(ci_pka), 2)
                if delta_pka >= 3.0:
                    verdict = "Salt"
                    boost = float(ci["boost_max"])
                    salt_factor = round((mw + ci_mw) / mw, 3)
                elif delta_pka >= 0.0:
                    verdict = "Co-crystal / Borderline"
                    boost = round(1.0 + (float(ci["boost_max"]) - 1.0) * 0.28, 2)
                    salt_factor = round((mw + ci_mw) / mw, 3)
                else:
                    verdict = "Not Ionizable"
            else:
                verdict = "Not Ionizable"
        elif kind == "base_counterion":
            if acid_pkas:
                delta_pka = round(float(ci_pka) - acid_pkas[0], 2)
                if delta_pka >= 3.0:
                    verdict = "Salt"
                    boost = float(ci["boost_max"])
                    salt_factor = round((mw + ci_mw) / mw, 3)
                elif delta_pka >= 0.0:
                    verdict = "Co-crystal / Borderline"
                    boost = round(1.0 + (float(ci["boost_max"]) - 1.0) * 0.28, 2)
                    salt_factor = round((mw + ci_mw) / mw, 3)
                else:
                    verdict = "Not Ionizable"
            else:
                verdict = "Not Ionizable"

        s_gast_free, _, _ = _hh_solubility_mg_ml(s0_intrinsic, 1.2, acid_pkas, base_pkas)
        s_fass_free, _, _ = _hh_solubility_mg_ml(s0_intrinsic, 6.5, acid_pkas, base_pkas)
        # Apply kinetic dissolution boost in the counterion-favorable window (capped cleanly)
        s_gast_salt = min(_MAX_SOL_CAP, s_gast_free * (boost if kind == "acid_counterion" else 1.0))
        s_fass_salt = min(_MAX_SOL_CAP, s_fass_free * (boost if kind == "base_counterion" else max(1.0, boost * 0.35)))
        if cid == "hcl" and verdict == "Salt":
            # Mild gastric common-ion suppression for HCl salt at pH 1.2
            s_gast_salt = min(_MAX_SOL_CAP, s_gast_free * max(2.5, boost * 0.55))

        row = {
            "id": cid,
            "name": ci["name"],
            "formula_ion": ci["formula_ion"],
            "kind": kind,
            "counterion_pka": ci_pka,
            "counterion_mw": ci_mw,
            "delta_pka": delta_pka,
            "verdict": verdict,
            "salt_factor": salt_factor,
            "solubility_boost": round(boost, 2),
            "s_gastric_mg_ml": round(s_gast_salt, 4),
            "s_fassif_mg_ml": round(s_fass_salt, 4),
            "risk_notes": ci["risk"],
        }
        salt_matrix.append(row)
        salt_lookup[cid] = row

    selected_salt = salt_lookup.get((salt_id or "free").strip().lower()) or salt_lookup["free"]
    sel_boost = float(selected_salt["solubility_boost"])
    sel_kind = selected_salt["kind"]

    # pH 1.0 - 12.0 curve (step 0.5)
    curve: List[Dict[str, Any]] = []
    ph_val = 1.0
    while ph_val <= 12.01:
        ph_r = round(ph_val, 1)
        s_free, f_neut, _ = _hh_solubility_mg_ml(s0_intrinsic, ph_r, acid_pkas, base_pkas)
        if sel_kind == "acid_counterion" and sel_boost > 1.0:
            mult = sel_boost if ph_r <= 6.8 else max(1.0, sel_boost * 0.3)
            if selected_salt["id"] == "hcl" and ph_r <= 2.0:
                mult = max(2.5, sel_boost * 0.55)
        elif sel_kind == "base_counterion" and sel_boost > 1.0:
            mult = sel_boost if ph_r >= 4.5 else max(1.0, sel_boost * 0.25)
        else:
            mult = 1.0
        s_salt = min(_MAX_SOL_CAP, s_free * mult)
        logd = round(clogp + math.log10(max(1e-6, f_neut)), 2)
        curve.append({
            "ph": ph_r,
            "s_free_mg_ml": round(s_free, 4),
            "s_salt_mg_ml": round(s_salt, 4),
            "logd": logd,
            "fraction_neutral": round(f_neut, 4),
        })
        ph_val += 0.5

    # Pharma BCS I-IV
    gi_specs = [
        ("Stomach (Fasted)", 1.2),
        ("FeSSIF (Fed)", 5.0),
        ("FaSSIF (Fasted)", 6.5),
        ("Colon", 7.4),
    ]
    gi_check: List[Dict[str, Any]] = []
    min_s_free = _MAX_SOL_CAP
    min_s_salt = _MAX_SOL_CAP
    for comp_name, comp_ph in gi_specs:
        s_f, _, _ = _hh_solubility_mg_ml(s0_intrinsic, comp_ph, acid_pkas, base_pkas)
        if sel_kind == "acid_counterion" and sel_boost > 1.0:
            mult = sel_boost if comp_ph <= 6.8 else max(1.0, sel_boost * 0.3)
            if selected_salt["id"] == "hcl" and comp_ph <= 2.0:
                mult = max(2.5, sel_boost * 0.55)
        elif sel_kind == "base_counterion" and sel_boost > 1.0:
            mult = sel_boost if comp_ph >= 4.5 else max(1.0, sel_boost * 0.25)
        else:
            mult = 1.0
        s_s = min(_MAX_SOL_CAP, s_f * mult)
        min_s_free = min(min_s_free, s_f)
        min_s_salt = min(min_s_salt, s_s)
        gi_check.append({
            "compartment": comp_name,
            "ph": comp_ph,
            "s_free_mg_ml": round(s_f, 4),
            "s_salt_mg_ml": round(s_s, 4),
            "d0_free": round(clean_dose / (250.0 * max(1e-6, s_f)), 2),
            "d0_salt": round(clean_dose / (250.0 * max(1e-6, s_s)), 2),
        })

    _, f_neut_65, _ = _hh_solubility_mg_ml(s0_intrinsic, 6.5, acid_pkas, base_pkas)
    logd_65 = clogp + math.log10(max(1e-6, f_neut_65))
    peff_e4 = _estimate_peff_e4(tpsa, hbd, mw, logd_65)
    high_perm = peff_e4 >= 1.5

    d0_free = round(clean_dose / (250.0 * max(1e-6, min_s_free)), 2)
    d0_salt = round(clean_dose / (250.0 * max(1e-6, min_s_salt)), 2)
    bcs_free = _bcs_class_label(d0_free, high_perm)
    bcs_salt = _bcs_class_label(d0_salt, high_perm)

    strategies: List[str] = []
    if bcs_salt == "Class I":
        strategies.append("Standard Immediate-Release (IR) Tablet — straightforward dissolution & absorption.")
    elif bcs_salt == "Class II":
        strategies.append("Amorphous Solid Dispersion (ASD / Spray-Dried Dispersion) to boost kinetic solubility.")
        if clogp >= 3.0:
            strategies.append("Lipid / SEDDS softgel formulation leverages high lipophilicity in fed state.")
        if any(r["verdict"] == "Salt" for r in salt_matrix):
            strategies.append("Evaluate high-boost Salt / Co-Crystal (e.g., Mesylate or Na⁺/TRIS) + particle size reduction (micronization/nanosuspension).")
    elif bcs_salt == "Class III":
        strategies.append("Permeability-limited: explore permeation enhancers, prodrug esterification, or lowering TPSA/HBD.")
        strategies.append("Standard IR tablet dissolves rapidly; absorption window depends on GI transit time.")
    else:
        strategies.append("BCS Class IV (dual hurdle): combine ASD/nanosuspension or lipid carrier with permeation enhancement / prodrug redesign.")

    # Agro Spray-Tank & Adjuvant Sandbox (100 g a.i./ha in 200 L/ha = 0.5 mg/mL tank conc)
    tank_conc = 0.5
    s_spray_free, _, _ = _hh_solubility_mg_ml(s0_intrinsic, clean_spray_ph, acid_pkas, base_pkas)
    spray_mult = sel_boost if (sel_kind == "base_counterion" and clean_spray_ph >= 4.5) else (sel_boost if (sel_kind == "acid_counterion" and clean_spray_ph <= 6.5) else 1.0)
    s_spray_salt = min(_MAX_SOL_CAP, s_spray_free * spray_mult)
    weak_acid_active = bool(acid_pkas and acid_pkas[0] < clean_spray_ph)
    clean_adj = (adjuvant_id or "none").strip().lower()

    if weak_acid_active and clean_hardness >= 150.0:
        if clean_adj == "ams":
            hard_water_risk = "Low"
            hard_water_note = f"AMS water conditioner sequesters Ca²⁺/Mg²⁺ ({clean_hardness:.0f} ppm CaCO₃), protecting weak-acid potency."
        elif clean_hardness >= 300.0:
            hard_water_risk = "High"
            hard_water_note = f"High water hardness ({clean_hardness:.0f} ppm CaCO₃) chelates ionized weak acids (pKa {acid_pkas[0]}). Add AMS before mixing!"
        else:
            hard_water_risk = "Moderate"
            hard_water_note = f"Moderate hardness ({clean_hardness:.0f} ppm CaCO₃) can partially antagonize weak acids (pKa {acid_pkas[0]}). Consider AMS."
    else:
        hard_water_risk = "Low"
        hard_water_note = "Low Ca²⁺/Mg²⁺ chelation antagonism risk at current spray-tank pH and hardness."

    if s_spray_salt >= tank_conc * 2.0:
        rec_form = "SL (Soluble Liquid)"
        form_rat = f"Tank solubility ({s_spray_salt:.2f} mg/mL) comfortably exceeds 0.50 mg/mL target."
    elif clogp >= 3.0 and tm_c < 110.0:
        rec_form = "EC (Emulsifiable Concentrate)"
        form_rat = f"Low melting point ({tm_c:.0f} °C) & lipophilic (cLogP {clogp}) suit aromatic/ester solvent emulsion."
    elif tm_c >= 120.0:
        rec_form = "SC (Suspension Concentrate) or WG"
        form_rat = f"High melting point ({tm_c:.0f} °C) & low water solubility favor milled crystalline aqueous suspension (SC) or dry granules (WG)."
    else:
        rec_form = "WG (Water-Dispersible Granule) / EW"
        form_rat = f"Balanced solid properties (Tm {tm_c:.0f} °C, cLogP {clogp}) fit WG or oil-in-water emulsion."

    adjuvant_rows: List[Dict[str, Any]] = []
    for adj in AGRO_ADJUVANTS:
        score = 60
        if adj["id"] == "ams":
            score = 94 if (weak_acid_active and clean_hardness >= 150) else 65
        elif adj["id"] == "mso":
            score = 92 if clogp >= 2.5 else 68
        elif adj["id"] == "coc":
            score = 86 if (1.5 <= clogp <= 4.0) else 72
        elif adj["id"] == "nis":
            score = 84 if clogp < 2.8 else 70
        elif adj["id"] == "none":
            score = 52 if (weak_acid_active and clean_hardness >= 150) else 66
        verdict_adj = "Top Match" if score >= 88 else ("Good" if score >= 75 else "Neutral / Caution")
        adjuvant_rows.append({
            **adj,
            "compatibility_score": score,
            "verdict": verdict_adj,
        })

    if clean_lens == "pharma":
        badge = f"BCS {bcs_salt} ({selected_salt['name']})"
        plain = (
            f"{display_name} behaves as a {dominant_type.lower()} with intrinsic water solubility around "
            f"{s0_intrinsic:.3f} mg/mL. At a {clean_dose:.0f} mg oral dose, the free form lands in BCS {bcs_free} "
            f"and {selected_salt['name']} lands in BCS {bcs_salt} (Dose Number D₀ = {d0_salt:.2f}). "
            f"{'Salt selection lifts solubility enough to shift or improve absorption!' if d0_salt < d0_free * 0.8 else 'Consider solid-dispersion or lipid delivery if D₀ stays above 1.0.'}"
        )
        chemist = (
            f"S0_int={s0_intrinsic:.4f} mg/mL (ESOL={s0_esol:.4f}, GSE={s0_gse:.4f}, Tm={tm_c:.1f} °C{' est.' if mp_estimated else ''}) | "
            f"pKa_acid={acid_pkas or 'none'}, pKa_base={base_pkas or 'none'} | "
            f"Peff={peff_e4:.2f}×10⁻⁴ cm/s ({'High' if high_perm else 'Low'}) | "
            f"D0_free={d0_free:.2f} → D0_salt={d0_salt:.2f} (SF={selected_salt['salt_factor']})"
        )
    else:
        badge = f"{rec_form} · Hard Water: {hard_water_risk}"
        plain = (
            f"At spray-tank pH {clean_spray_ph:.1f} (100 g a.i./ha in 200 L/ha = 0.50 mg/mL), "
            f"{display_name} as {selected_salt['name']} reaches {s_spray_salt:.3f} mg/mL solubility. "
            f"Best formulation architecture: {rec_form}. Hard-water risk is {hard_water_risk}."
        )
        chemist = (
            f"S(pH {clean_spray_ph:.1f}): free={s_spray_free:.4f} → salt={s_spray_salt:.4f} mg/mL (tank=0.50 mg/mL) | "
            f"Tm={tm_c:.1f} °C, cLogP={clogp} | CaCO3={clean_hardness:.0f} ppm | {hard_water_note}"
        )

    return {
        "name": display_name,
        "canonical_smiles": canon,
        "formula": formula,
        "mw": mw,
        "clogp": clogp,
        "tpsa": tpsa,
        "hbd": hbd,
        "hba": hba,
        "rotb": rotb,
        "aromatic_rings": aro_rings,
        "lens": clean_lens,
        "salt_id": selected_salt["id"],
        "salt_name": selected_salt["name"],
        "salt_factor": selected_salt["salt_factor"],
        "melting_point_c": tm_c,
        "melting_point_estimated": mp_estimated,
        "s0_intrinsic_mg_ml": round(s0_intrinsic, 5),
        "s0_esol_mg_ml": round(s0_esol, 5),
        "s0_gse_mg_ml": round(s0_gse, 5),
        "acid_pkas": acid_pkas,
        "base_pkas": base_pkas,
        "dominant_type": dominant_type,
        "curve": curve,
        "salt_matrix": salt_matrix,
        "pharma_bcs": {
            "dose_mg": clean_dose,
            "peff_cm_s_e4": peff_e4,
            "high_permeability": high_perm,
            "d0_free": d0_free,
            "d0_salt": d0_salt,
            "log10_d0_free": round(math.log10(max(1e-3, d0_free)), 2),
            "log10_d0_salt": round(math.log10(max(1e-3, d0_salt)), 2),
            "s_min_gi_free_mg_ml": round(min_s_free, 5),
            "s_min_gi_salt_mg_ml": round(min_s_salt, 5),
            "bcs_class_free": bcs_free,
            "bcs_class_salt": bcs_salt,
            "gi_check": gi_check,
            "strategies": strategies,
        },
        "agro_tank": {
            "spray_ph": clean_spray_ph,
            "water_hardness_ppm": clean_hardness,
            "tank_conc_mg_ml": tank_conc,
            "s_spray_free_mg_ml": round(s_spray_free, 4),
            "s_spray_salt_mg_ml": round(s_spray_salt, 4),
            "soluble_in_tank_free": s_spray_free >= tank_conc,
            "soluble_in_tank_salt": s_spray_salt >= tank_conc,
            "hard_water_risk": hard_water_risk,
            "hard_water_note": hard_water_note,
            "recommended_formulation": rec_form,
            "formulation_rationale": form_rat,
            "adjuvant_id": clean_adj,
            "adjuvants": adjuvant_rows,
        },
        "decision_badge": badge,
        "plain_summary": plain,
        "chemist_summary": chemist,
    }
