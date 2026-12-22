"""Zero-LLM Analytical Chemistry tools: HRMS exact-mass Δppm watchlist & HPLC/LC-MS Method Scout."""

from __future__ import annotations

import sqlite3
from typing import Any, Dict, List, Optional

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors

from .agro import compute_agro_profile, compute_endocrine_disruption
from .chem import compute_full_rdkit_profile, render_svg, standardize_smiles
from .env_fate import compute_environmental_fate_summary, predict_environmental_degradates
from .metabolism import predict_metabolites

# Exact IUPAC monoisotopic adduct mass shifts (Da)
_PROTON_MASS = 1.007276467
_NA_ION = 22.989218
_NH4_ION = 18.033823
_FORMATE_MINUS_H = 44.998201  # [HCOO-]
_CL_ION = 34.969402


def _compute_adducts(exact_mass: float, polarity: str = "both") -> List[Dict[str, Any]]:
    pos = [
        {"label": "[M+H]+", "polarity": "pos", "mz": round(exact_mass + _PROTON_MASS, 5)},
        {"label": "[M+Na]+", "polarity": "pos", "mz": round(exact_mass + _NA_ION, 5)},
        {"label": "[M+NH4]+", "polarity": "pos", "mz": round(exact_mass + _NH4_ION, 5)},
        {"label": "[2M+H]+", "polarity": "pos", "mz": round(2.0 * exact_mass + _PROTON_MASS, 5)},
    ]
    neg = [
        {"label": "[M-H]-", "polarity": "neg", "mz": round(exact_mass - _PROTON_MASS, 5)},
        {"label": "[M+FA-H]-", "polarity": "neg", "mz": round(exact_mass + _FORMATE_MINUS_H, 5)},
        {"label": "[M+Cl]-", "polarity": "neg", "mz": round(exact_mass + _CL_ION, 5)},
        {"label": "[2M-H]-", "polarity": "neg", "mz": round(2.0 * exact_mass - _PROTON_MASS, 5)},
    ]
    pol = (polarity or "pos").strip().lower()
    if pol == "neg":
        return neg
    if pol == "both":
        return pos + neg
    return pos


def compute_hrms_watchlist(
    conn: Optional[sqlite3.Connection],
    smiles: str,
    *,
    name: str = "",
    domain_profile: str = "agro_herbicide",
    observed_mz: Optional[float] = None,
    polarity: str = "pos",
    ppm_tol: float = 10.0,
) -> Dict[str, Any]:
    """Build Parent + Metabolite/Degradate HRMS exact-mass watchlist and match observed m/z with Δppm."""
    prof = compute_full_rdkit_profile(smiles, name=name or None, conn=conn, domain_profile=domain_profile)
    p_mol = prof["mol"]
    p_canon = prof["canonical_smiles"]
    p_exact = float(Descriptors.ExactMolWt(p_mol))
    p_formula = str(prof["formula"])
    is_agro = domain_profile.startswith("agro_")
    pol = (polarity or "pos").strip().lower()
    if pol not in ("pos", "neg", "both"):
        pol = "pos"
    tol = max(0.5, min(250.0, float(ppm_tol or 10.0)))

    watchlist: List[Dict[str, Any]] = []
    seen: set[str] = {p_canon}

    watchlist.append(
        {
            "name": prof["name"],
            "kind": "parent",
            "transform": "Parent Compound",
            "formula": p_formula,
            "exact_mass": round(p_exact, 5),
            "smiles": p_canon,
            "svg": render_svg(p_mol, width=160, height=100),
            "adducts": _compute_adducts(p_exact, pol),
        }
    )

    metab_items: List[Dict[str, Any]] = []
    deg_items: List[Dict[str, Any]] = []

    if conn is not None:
        try:
            met_res = predict_metabolites(conn, p_canon, include_admet=False, max_metabolites=6)
            for m in (met_res.get("metabolites") or [])[:6]:
                c_smi = str(m.get("canonical_smiles") or "").strip()
                if not c_smi or c_smi in seen:
                    continue
                try:
                    m_obj, canon_m, _, m_form = standardize_smiles(c_smi)
                except Exception:
                    continue
                if canon_m in seen:
                    continue
                seen.add(canon_m)
                em = float(Descriptors.ExactMolWt(m_obj))
                metab_items.append(
                    {
                        "name": str(m.get("reaction") or m.get("name") or "CYP Metabolite"),
                        "kind": "metabolite",
                        "transform": str(m.get("reaction") or m.get("mass_shift") or "Phase I CYP"),
                        "formula": m_form,
                        "exact_mass": round(em, 5),
                        "smiles": canon_m,
                        "svg": render_svg(m_obj, width=160, height=100),
                        "adducts": _compute_adducts(em, pol),
                    }
                )
        except Exception:
            pass

        try:
            ed_blk = compute_endocrine_disruption({})
            fate = compute_environmental_fate_summary(
                p_mol, prof["descriptors"], prof["ionization"], prof.get("alerts") or [], admet_raw={}, endocrine_blk=ed_blk, canon_smiles=p_canon
            )
            degs, _ = predict_environmental_degradates(
                conn,
                {**prof, "admet": {}},
                p_mol,
                fate,
                soil_ph=6.5,
                include_admet=False,
                max_degradates=6,
                domain_profile=domain_profile,
            )
            for d in degs[:6]:
                c_smi = str(d.get("canonical_smiles") or "").strip()
                if not c_smi or c_smi in seen:
                    continue
                try:
                    d_obj, canon_d, _, d_form = standardize_smiles(c_smi)
                except Exception:
                    continue
                if canon_d in seen:
                    continue
                seen.add(canon_d)
                em = float(Descriptors.ExactMolWt(d_obj))
                deg_items.append(
                    {
                        "name": str(d.get("name") or d.get("pathway") or "Soil Degradate"),
                        "kind": "degradate",
                        "transform": str(d.get("pathway") or d.get("reaction") or "Env. Transformation"),
                        "formula": d_form,
                        "exact_mass": round(em, 5),
                        "smiles": canon_d,
                        "svg": render_svg(d_obj, width=160, height=100),
                        "adducts": _compute_adducts(em, pol),
                    }
                )
        except Exception:
            pass

    if is_agro:
        watchlist.extend(deg_items + metab_items)
    else:
        watchlist.extend(metab_items + deg_items)

    matches: List[Dict[str, Any]] = []
    if observed_mz is not None and float(observed_mz) > 0:
        obs = float(observed_mz)
        for sp in watchlist:
            for ad in sp["adducts"]:
                calc_mz = float(ad["mz"])
                delta_da = obs - calc_mz
                delta_ppm = (delta_da / max(1e-6, calc_mz)) * 1e6
                abs_ppm = abs(delta_ppm)
                if abs_ppm < 3.0:
                    grade = "Exact (<3 ppm)"
                elif abs_ppm <= tol:
                    grade = f"Match (≤{tol:g} ppm)"
                elif abs_ppm <= 25.0:
                    grade = "Close (<25 ppm)"
                else:
                    grade = "Outside"
                matches.append(
                    {
                        "species_name": sp["name"],
                        "kind": sp["kind"],
                        "smiles": sp["smiles"],
                        "formula": sp["formula"],
                        "adduct": ad["label"],
                        "polarity": ad["polarity"],
                        "calc_mz": round(calc_mz, 5),
                        "observed_mz": round(obs, 5),
                        "delta_da": round(delta_da, 5),
                        "delta_ppm": round(delta_ppm, 2),
                        "within_tol": bool(abs_ppm <= tol),
                        "match_grade": grade,
                    }
                )
        matches.sort(key=lambda m: abs(m["delta_ppm"]))
        matches = matches[:12]

    in_tol = [m for m in matches if m["within_tol"]]
    if observed_mz is not None and float(observed_mz) > 0:
        if in_tol:
            top = in_tol[0]
            plain = (
                f"Observed m/z {float(observed_mz):.4f} matches {top['species_name']} ({top['adduct']}, {top['formula']}) "
                f"with Δppm = {top['delta_ppm']:+.2f} ppm ({top['match_grade']})."
            )
        elif matches:
            top = matches[0]
            plain = (
                f"No species within ±{tol:g} ppm of m/z {float(observed_mz):.4f}. "
                f"Closest: {top['species_name']} {top['adduct']} at {top['calc_mz']:.4f} (Δ {top['delta_ppm']:+.1f} ppm)."
            )
        else:
            plain = f"No adduct matches generated for m/z {float(observed_mz):.4f}."
    else:
        plain = (
            f"Prepared HRMS exact-mass watchlist for {prof['name']} ({len(watchlist)} species: "
            f"parent + {len(metab_items)} CYP metabolite(s) + {len(deg_items)} env degradate(s)). "
            "Paste an observed Q-TOF/Orbitrap m/z above to compute Δppm matches."
        )

    detail = (
        f"Parent {p_formula} exact mass={p_exact:.5f} Da · Polarity={pol.upper()} · Tolerance=±{tol:g} ppm · "
        f"Watchlist={len(watchlist)} (metab={len(metab_items)}, degradate={len(deg_items)}) · Hits={len(in_tol)}."
    )

    return {
        "parent_name": prof["name"],
        "parent_formula": p_formula,
        "parent_exact_mass": round(p_exact, 5),
        "domain_profile": domain_profile,
        "polarity": pol,
        "ppm_tol": tol,
        "observed_mz": round(float(observed_mz), 5) if observed_mz and float(observed_mz) > 0 else None,
        "watchlist": watchlist,
        "matches": matches,
        "plain_summary": plain,
        "chemist_detail": detail,
    }


def compute_hplc_method_scout(
    smiles: str,
    *,
    name: str = "",
    domain_profile: str = "agro_herbicide",
) -> Dict[str, Any]:
    """Recommend practical HPLC/LC-MS column, pH buffer, gradient, polarity & UV settings from RDKit descriptors."""
    prof = compute_full_rdkit_profile(smiles, name=name or None, domain_profile=domain_profile)
    desc = prof["descriptors"]
    ion = prof["ionization"]
    is_agro = domain_profile.startswith("agro_")

    clogp = float(desc["clogp"])
    tpsa = float(desc["tpsa"])
    arom = int(desc.get("aromatic_rings") or 0)
    acid_pka = ion.get("acidic_pka")
    base_pka = ion.get("basic_pka")
    has_acid = acid_pka is not None and float(acid_pka) <= 9.0
    has_base = base_pka is not None and float(base_pka) >= 4.0

    # Column & Mode
    if clogp < 0.0 or tpsa > 130.0:
        mode = "HILIC"
        column = "HILIC Amide (2.1 × 100 mm, 1.7 µm)"
        ret_class = "Very Polar (Poor RP-C18 Retention)"
        mp_a = "H2O + 10 mM Ammonium Formate (pH 3.0)"
        mp_b = "95% MeCN / 5% H2O + 10 mM NH4FA"
        g_start, g_end, g_time = 95, 50, 8.0
        rec_ph = "pH 3.0 (HILIC aqueous phase)"
    elif clogp < 1.8:
        mode = "RP-HPLC"
        column = "Polar-Embedded C18 / HSS T3 (2.1 × 100 mm, 1.8 µm)"
        ret_class = "Polar-to-Moderate"
        mp_a = "H2O + 0.1% Formic Acid"
        mp_b = "MeCN + 0.1% Formic Acid"
        g_start, g_end, g_time = 5, 75, 7.0
        rec_ph = "pH 2.7 (0.1% Formic Acid)"
    elif clogp <= 4.5:
        mode = "RP-HPLC"
        column = "C18 BEH (2.1 × 100 mm, 1.7 µm)"
        ret_class = "Standard Reversed-Phase"
        mp_a = "H2O + 0.1% Formic Acid"
        mp_b = "MeCN + 0.1% Formic Acid"
        g_start, g_end, g_time = 15, 95, 7.5
        rec_ph = "pH 2.7 (0.1% Formic Acid)"
    else:
        mode = "RP-HPLC"
        column = "C8 or C18 High-Organic (2.1 × 50 mm, 1.7 µm)"
        ret_class = "Lipophilic (Strong Retention)"
        mp_a = "H2O + 0.1% Formic Acid"
        mp_b = "MeCN / MeOH (0.1% Formic Acid)"
        g_start, g_end, g_time = 40, 100, 7.0
        rec_ph = "pH 2.7 (high-%B wash prevents carryover)"

    # Ionization / pH Refinement
    if has_acid and not has_base:
        polarity = "ESI-"
        ph_note = f"Acidic pKa ≈ {float(acid_pka):.1f}: keep mobile phase at pH 2.7 (neutralizes acid for sharp RP peak shape); try neutral pH 6.8 + ammonium acetate if maximizing ESI- signal."
        if mode == "RP-HPLC":
            rec_ph = f"pH 2.7 (suppresses ionization; pKa ≈ {float(acid_pka):.1f})"
    elif has_base and not has_acid:
        polarity = "ESI+"
        ph_note = f"Basic pKa ≈ {float(base_pka):.1f}: pH 2.7 maximizes ESI+ sensitivity; switch to pH 9.5–10 (10 mM NH4HCO3 on BEH C18) if peak tailing or low retention occurs."
        if mode == "RP-HPLC" and clogp < 2.2:
            rec_ph = f"pH 2.7 (ESI+) or pH 9.8 (NH4HCO3 for neutral retention)"
    elif has_acid and has_base:
        polarity = "ESI+ / ESI- Dual"
        ph_note = f"Zwitterionic/amphoteric (pKa acid ≈ {float(acid_pka):.1f}, base ≈ {float(base_pka):.1f}): use HILIC or HSS T3 with polarity switching."
    else:
        polarity = "ESI+"
        ph_note = "Neutral analyte: retention is pH-independent across pH 2–10; 0.1% formic acid is ideal for clean LC-MS."

    # UV detection
    if arom >= 2:
        uv_nm = "254 nm / 280 nm (Strong Aromatic Chromophore)"
    elif arom == 1:
        uv_nm = "254 nm / 220 nm (Moderate Aromatic UV)"
    else:
        uv_nm = "210 nm or CAD / ELSD (Weak UV Chromophore — prefer LC-MS/CAD)"

    # Gradient curve for Recharts
    hold = 0.8
    ramp_end = round(g_time - 1.5, 1)
    re_eq = round(g_time + 1.5, 1)
    gradient_points = [
        {"time_min": 0.0, "pct_b": g_start, "phase": "Initial Hold"},
        {"time_min": hold, "pct_b": g_start, "phase": "Gradient Start"},
        {"time_min": ramp_end, "pct_b": g_end, "phase": "High-B Ramp"},
        {"time_min": g_time, "pct_b": g_end, "phase": "Wash Hold"},
        {"time_min": round(g_time + 0.3, 1), "pct_b": g_start, "phase": "Drop"},
        {"time_min": re_eq, "pct_b": g_start, "phase": "Re-equilibrate"},
    ]

    if is_agro:
        qc_title = "Agro Residue & Formulation QC (QuEChERS / EU MRL)"
        qc_notes = [
            f"Target EU MRL default LOQ: 0.01 mg/kg in matrix (verify S/N ≥ 10 for quantifier & qualifier MRM transitions in {polarity}).",
            "QuEChERS (EN 15662 / AOAC 2007.01): "
            + ("use acidified MeCN (1% formic/acetic acid) to prevent acidic analyte loss during MgSO4 partitioning." if has_acid else "standard buffered MeCN extraction with PSA + C18 dSPE clean-up."),
            "Use matrix-matched calibration standards (5–7 levels) to compensate for ESI ion suppression in crop/soil extracts.",
        ]
    else:
        qc_title = "Pharma Purity & Stability QC (ICH Q3A/Q3B)"
        qc_notes = [
            "ICH Q3A/Q3B reporting threshold: quantify impurities down to 0.05%–0.10% relative area by UV/CAD alongside active API.",
            "Verify RRT resolution (Rs ≥ 1.5–2.0) against forced-degradation products (acid, base, peroxide, thermal, photolysis).",
            f"Detection check: {uv_nm}. Confirm response factor stability across lot-release calibration range.",
        ]

    plain = (
        f"Recommended {mode} method on {column}: start at {g_start}% B → {g_end}% B over {g_time:g} min, "
        f"{polarity} ionization, {uv_nm.split('(')[0].strip()}."
    )
    detail = f"cLogP={clogp:.2f} · TPSA={tpsa:.1f} · AromRings={arom} · {ph_note}"

    return {
        "name": prof["name"],
        "canonical_smiles": prof["canonical_smiles"],
        "column": column,
        "mode": mode,
        "mobile_phase_a": mp_a,
        "mobile_phase_b": mp_b,
        "recommended_ph": rec_ph,
        "gradient_start_b_pct": g_start,
        "gradient_end_b_pct": g_end,
        "gradient_time_min": g_time,
        "ionization_polarity": polarity,
        "uv_wavelength_nm": uv_nm,
        "retention_class": ret_class,
        "domain_qc_title": qc_title,
        "domain_qc_notes": qc_notes,
        "gradient_points": gradient_points,
        "plain_summary": plain,
        "chemist_detail": detail,
    }
