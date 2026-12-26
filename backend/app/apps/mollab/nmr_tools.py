"""NMR residual solvent impurity flagger (Fulmer et al., JOC 2010), qNMR purity, and regioisomer ranker."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import Descriptors

from .chem import render_svg
from .spectra import compute_analytical_bundle

# Curated Fulmer et al. (J. Org. Chem. 2010, 75, 4399) shifts: (name, shift_ppm, mult)
_SOLVENT_IMPURITIES_1H: Dict[str, List[Tuple[str, float, str]]] = {
    "CDCl3": [
        ("CDCl3 (residual)", 7.26, "s"),
        ("H2O (trace)", 1.56, "s"),
        ("DCM", 5.30, "s"),
        ("EtOAc (CH2)", 4.12, "q"),
        ("EtOAc (Ac)", 2.05, "s"),
        ("EtOAc (Me)", 1.26, "t"),
        ("Acetone", 2.17, "s"),
        ("MeOH (Me)", 3.49, "s"),
        ("EtOH (CH2)", 3.72, "q"),
        ("EtOH (Me)", 1.25, "t"),
        ("Et2O (CH2)", 3.48, "q"),
        ("Et2O (Me)", 1.21, "t"),
        ("THF (α)", 3.76, "m"),
        ("THF (β)", 1.85, "m"),
        ("DMF (CHO)", 8.02, "s"),
        ("DMF (Me)", 2.96, "s"),
        ("DMF (Me)", 2.88, "s"),
        ("DMSO", 2.62, "s"),
        ("MeCN", 2.10, "s"),
        ("Hexane (CH2)", 1.26, "m"),
        ("Hexane (Me)", 0.88, "t"),
        ("Toluene (Ar)", 7.17, "m"),
        ("Toluene (Me)", 2.36, "s"),
        ("Silicone grease", 0.07, "s"),
        ("TMS", 0.00, "s"),
    ],
    "DMSO-d6": [
        ("DMSO-d6 (residual)", 2.50, "p"),
        ("H2O", 3.33, "s"),
        ("DCM", 5.76, "s"),
        ("EtOAc (CH2)", 4.03, "q"),
        ("EtOAc (Ac)", 1.99, "s"),
        ("EtOAc (Me)", 1.17, "t"),
        ("Acetone", 2.09, "s"),
        ("MeOH (Me)", 3.16, "d"),
        ("EtOH (CH2)", 3.44, "m"),
        ("EtOH (Me)", 1.06, "t"),
        ("Et2O (CH2)", 3.38, "q"),
        ("Et2O (Me)", 1.09, "t"),
        ("THF (α)", 3.60, "m"),
        ("THF (β)", 1.76, "m"),
        ("DMF (CHO)", 7.95, "s"),
        ("DMF (Me)", 2.89, "s"),
        ("DMF (Me)", 2.73, "s"),
        ("MeCN", 2.07, "s"),
        ("CHCl3", 8.32, "s"),
        ("Toluene (Me)", 2.30, "s"),
        ("TMS", 0.00, "s"),
    ],
    "CD3OD": [
        ("CD3OD (residual)", 3.31, "p"),
        ("H2O / HOD", 4.87, "s"),
        ("DCM", 5.49, "s"),
        ("EtOAc (CH2)", 4.09, "q"),
        ("EtOAc (Ac)", 2.01, "s"),
        ("EtOAc (Me)", 1.24, "t"),
        ("Acetone", 2.15, "s"),
        ("THF (α)", 3.71, "m"),
        ("THF (β)", 1.87, "m"),
        ("DMF (CHO)", 7.97, "s"),
        ("DMSO", 2.65, "s"),
        ("MeCN", 2.03, "s"),
        ("CHCl3", 7.90, "s"),
        ("TMS", 0.00, "s"),
    ],
    "D2O": [
        ("HOD (residual)", 4.79, "s"),
        ("Acetone", 2.22, "s"),
        ("MeOH", 3.34, "s"),
        ("EtOH (CH2)", 3.65, "q"),
        ("EtOH (Me)", 1.17, "t"),
        ("DMSO", 2.71, "s"),
        ("MeCN", 2.06, "s"),
        ("DMF (CHO)", 7.92, "s"),
        ("THF (α)", 3.74, "m"),
    ],
    "Acetone-d6": [
        ("Acetone-d6 (residual)", 2.05, "p"),
        ("H2O", 2.84, "s"),
        ("DCM", 5.63, "s"),
        ("EtOAc (CH2)", 4.05, "q"),
        ("EtOAc (Ac)", 1.97, "s"),
        ("EtOAc (Me)", 1.20, "t"),
        ("MeOH (Me)", 3.31, "s"),
        ("DMSO", 2.54, "s"),
        ("MeCN", 2.05, "s"),
        ("CHCl3", 8.02, "s"),
        ("TMS", 0.00, "s"),
    ],
    "CD3CN": [
        ("CD3CN (residual)", 1.94, "p"),
        ("H2O", 2.13, "s"),
        ("DCM", 5.44, "s"),
        ("EtOAc (CH2)", 4.06, "q"),
        ("EtOAc (Ac)", 1.97, "s"),
        ("EtOAc (Me)", 1.20, "t"),
        ("Acetone", 2.08, "s"),
        ("MeOH", 3.28, "s"),
        ("DMSO", 2.50, "s"),
        ("CHCl3", 7.58, "s"),
        ("TMS", 0.00, "s"),
    ],
    "C6D6": [
        ("C6D6 (residual)", 7.16, "s"),
        ("H2O", 0.40, "s"),
        ("DCM", 4.27, "s"),
        ("EtOAc (CH2)", 3.89, "q"),
        ("EtOAc (Ac)", 1.65, "s"),
        ("EtOAc (Me)", 0.92, "t"),
        ("Acetone", 1.55, "s"),
        ("THF (α)", 3.57, "m"),
        ("THF (β)", 1.40, "m"),
        ("Toluene (Me)", 2.11, "s"),
        ("Silicone grease", 0.29, "s"),
        ("TMS", 0.00, "s"),
    ],
}

_SOLVENT_IMPURITIES_13C: Dict[str, List[Tuple[str, float, str]]] = {
    "CDCl3": [
        ("CDCl3 (triplet)", 77.16, "t"),
        ("DCM", 53.52, "s"),
        ("EtOAc (C=O)", 171.36, "s"),
        ("EtOAc (CH2)", 60.49, "s"),
        ("EtOAc (Ac)", 21.04, "s"),
        ("EtOAc (Me)", 14.19, "s"),
        ("Acetone (C=O)", 207.07, "s"),
        ("Acetone (Me)", 30.92, "s"),
        ("MeOH", 50.41, "s"),
        ("Et2O (CH2)", 65.91, "s"),
        ("Et2O (Me)", 15.20, "s"),
        ("THF (α)", 67.97, "s"),
        ("THF (β)", 25.62, "s"),
        ("DMSO", 40.76, "s"),
        ("MeCN (CN)", 116.43, "s"),
        ("MeCN (Me)", 1.89, "s"),
        ("Silicone grease", 1.04, "s"),
        ("TMS", 0.00, "s"),
    ],
    "DMSO-d6": [
        ("DMSO-d6 (septet)", 39.52, "m"),
        ("DCM", 54.84, "s"),
        ("EtOAc (C=O)", 170.31, "s"),
        ("EtOAc (CH2)", 59.74, "s"),
        ("EtOAc (Ac)", 20.68, "s"),
        ("EtOAc (Me)", 14.40, "s"),
        ("Acetone (C=O)", 206.31, "s"),
        ("Acetone (Me)", 30.56, "s"),
        ("MeOH", 48.59, "s"),
        ("THF (α)", 67.03, "s"),
        ("THF (β)", 25.14, "s"),
        ("MeCN (Me)", 1.03, "s"),
        ("CHCl3", 79.16, "s"),
        ("TMS", 0.00, "s"),
    ],
}

SUPPORTED_NMR_SOLVENTS = list(_SOLVENT_IMPURITIES_1H.keys())


def _normalize_solvent(solvent: str) -> str:
    clean = (solvent or "CDCl3").strip()
    for s in SUPPORTED_NMR_SOLVENTS:
        if s.lower() == clean.lower():
            return s
    return "CDCl3"


def flag_nmr_impurities(
    peaks_ppm: List[float],
    solvent: str = "CDCl3",
    nucleus: str = "1H",
    tolerance_ppm: Optional[float] = None,
) -> Dict[str, Any]:
    """Match observed 1H or 13C peaks against Fulmer et al. (2010) residual solvent & lab impurities."""
    solv = _normalize_solvent(solvent)
    nuc = "13C" if (nucleus or "1H").strip().upper() == "13C" else "1H"
    tol = float(tolerance_ppm) if tolerance_ppm is not None else (0.06 if nuc == "1H" else 0.8)

    if nuc == "13C":
        ref_list = _SOLVENT_IMPURITIES_13C.get(solv, _SOLVENT_IMPURITIES_13C["CDCl3"])
    else:
        ref_list = _SOLVENT_IMPURITIES_1H.get(solv, _SOLVENT_IMPURITIES_1H["CDCl3"])

    flagged: List[Dict[str, Any]] = []
    clean_peaks: List[float] = []
    seen_impurities: Dict[str, List[float]] = {}

    for pk in peaks_ppm:
        try:
            val = float(pk)
        except (TypeError, ValueError):
            continue
        best: Optional[Tuple[str, float, str, float]] = None
        for r_name, r_ppm, r_mult in ref_list:
            d = abs(val - r_ppm)
            if d <= tol and (best is None or d < best[3]):
                best = (r_name, r_ppm, r_mult, d)
        if best is not None:
            r_name, r_ppm, r_mult, d = best
            flagged.append(
                {
                    "observed_ppm": round(val, 3),
                    "impurity": r_name,
                    "reference_ppm": r_ppm,
                    "multiplicity": r_mult,
                    "delta_ppm": round(val - r_ppm, 3),
                }
            )
            seen_impurities.setdefault(r_name, []).append(round(val, 3))
        else:
            clean_peaks.append(round(val, 3))

    imp_summary = [
        {"impurity": k, "matched_peaks_ppm": v}
        for k, v in seen_impurities.items()
    ]
    return {
        "solvent": solv,
        "nucleus": nuc,
        "tolerance_ppm": tol,
        "input_count": len(clean_peaks) + len(flagged),
        "clean_peaks": clean_peaks,
        "flagged_peaks": flagged,
        "impurity_summary": imp_summary,
        "supported_solvents": SUPPORTED_NMR_SOLVENTS,
        "plain_summary": (
            f"Checked {len(clean_peaks) + len(flagged)} {nuc} peak(s) in {solv}: "
            f"{len(flagged)} matched common lab solvent/water impurities, leaving {len(clean_peaks)} clean analyte peak(s)."
        ),
        "chemist_summary": (
            f"Fulmer-2010 {nuc} ({solv}, ±{tol} ppm): {len(flagged)} flagged "
            + (f"({', '.join(seen_impurities.keys())})" if seen_impurities else "(none)")
            + f", {len(clean_peaks)} unassigned analyte signals."
        ),
    }


def compute_qnmr_purity(
    analyte_integral: float,
    std_integral: float,
    analyte_protons: float,
    std_protons: float,
    analyte_mw: Optional[float],
    std_mw: float,
    analyte_mass_mg: float,
    std_mass_mg: float,
    std_purity_pct: float = 99.5,
    analyte_smiles: Optional[str] = None,
) -> Dict[str, Any]:
    """Calculate absolute quantitative NMR (% w/w) potency against an internal standard."""
    mw_a = float(analyte_mw) if (analyte_mw is not None and analyte_mw > 0) else 0.0
    if mw_a <= 0 and analyte_smiles and analyte_smiles.strip():
        mol = Chem.MolFromSmiles(analyte_smiles.strip())
        if mol is not None:
            mw_a = round(float(Descriptors.MolWt(mol)), 3)
    if mw_a <= 0:
        raise ValueError("Provide a positive analyte MW or a valid analyte SMILES.")
    if std_integral <= 0 or analyte_protons <= 0 or std_protons <= 0 or std_mw <= 0 or analyte_mass_mg <= 0 or std_mass_mg <= 0:
        raise ValueError("All integrals, proton counts, MWs, and masses must be positive numbers.")

    moles_std = (float(std_mass_mg) / 1000.0) * (float(std_purity_pct) / 100.0) / float(std_mw)
    molar_ratio = (float(analyte_integral) / float(analyte_protons)) / (float(std_integral) / float(std_protons))
    moles_analyte = moles_std * molar_ratio
    mass_analyte_mg = moles_analyte * mw_a * 1000.0
    purity_pct = (mass_analyte_mg / float(analyte_mass_mg)) * 100.0

    if purity_pct >= 95.0:
        grade = "High Purity (≥95%)"
    elif purity_pct >= 90.0:
        grade = "Acceptable (90–95%)"
    else:
        grade = "Impure (<90%)"

    return {
        "purity_pct": round(purity_pct, 2),
        "grade": grade,
        "analyte_mw": round(mw_a, 3),
        "analyte_mass_found_mg": round(mass_analyte_mg, 3),
        "molar_ratio": round(molar_ratio, 4),
        "std_purity_pct": round(float(std_purity_pct), 2),
        "plain_summary": (
            f"Sample purity is {purity_pct:.1f}% w/w ({grade}) — {mass_analyte_mg:.2f} mg of active compound inside your {analyte_mass_mg:.2f} mg weighed sample."
        ),
        "chemist_summary": (
            f"qNMR w/w = (I_a/N_a)/(I_s/N_s) × (MW_a/MW_s) × (m_s/m_a) × P_s = {purity_pct:.2f}% "
            f"(n_a/n_s={molar_ratio:.4f}, MW_a={mw_a:.2f} Da)."
        ),
    }


def _match_shift_lists(exp_peaks: List[float], pred_peaks: List[float], tol_ppm: float) -> Tuple[Optional[float], float, List[Dict[str, Any]]]:
    if not exp_peaks or not pred_peaks:
        return None, 0.0, []
    used = set()
    errs: List[float] = []
    pairs: List[Dict[str, Any]] = []
    matched = 0
    for ep in exp_peaks:
        best_j = None
        best_d = 1e9
        for j, pp in enumerate(pred_peaks):
            if j in used:
                continue
            d = abs(ep - pp)
            if d < best_d:
                best_d = d
                best_j = j
        if best_j is None:
            best_j = int(min(range(len(pred_peaks)), key=lambda j: abs(ep - pred_peaks[j])))
            best_d = abs(ep - pred_peaks[best_j])
        else:
            used.add(best_j)
        errs.append(best_d)
        ok = best_d <= tol_ppm
        if ok:
            matched += 1
        pairs.append(
            {
                "exp_ppm": round(ep, 2),
                "pred_ppm": round(pred_peaks[best_j], 2),
                "abs_err_ppm": round(best_d, 2),
                "within_tol": ok,
            }
        )
    mae = round(sum(errs) / float(len(errs)), 3)
    pct = round((matched / float(len(exp_peaks))) * 100.0, 1)
    return mae, pct, pairs


def rank_nmr_candidates(
    exp_h_ppm: List[float],
    exp_c_ppm: List[float],
    candidates: List[Dict[str, str]],
    solvent: str = "CDCl3",
) -> Dict[str, Any]:
    """Rank candidate structures (e.g. regioisomers) against experimental 1H/13C peak lists."""
    if not candidates:
        raise ValueError("Provide at least 1 candidate structure.")
    if not exp_h_ppm and not exp_c_ppm:
        raise ValueError("Enter at least one experimental 1H or 13C chemical shift.")

    h_audit = flag_nmr_impurities(exp_h_ppm, solvent=solvent, nucleus="1H") if exp_h_ppm else {"clean_peaks": [], "flagged_peaks": []}
    c_audit = flag_nmr_impurities(exp_c_ppm, solvent=solvent, nucleus="13C") if exp_c_ppm else {"clean_peaks": [], "flagged_peaks": []}

    clean_h = h_audit["clean_peaks"]
    clean_c = c_audit["clean_peaks"]

    ranked: List[Dict[str, Any]] = []
    for idx, cand in enumerate(candidates, start=1):
        smi = str(cand.get("smiles") or "").strip()
        name = str(cand.get("name") or f"Candidate {idx}").strip()
        if not smi:
            continue
        try:
            bundle = compute_analytical_bundle(smi, name=name)
        except Exception:
            continue

        nmr = bundle.get("nmr") or {}
        pred_h = [float(s.get("shift_ppm", s.get("ppm", 0.0))) for s in (nmr.get("proton_signals") or [])]
        pred_c = [float(s.get("shift_ppm", s.get("ppm", 0.0))) for s in (nmr.get("carbon_signals") or [])]

        h_mae, h_pct, h_pairs = _match_shift_lists(clean_h, pred_h, tol_ppm=0.55)
        c_mae, c_pct, c_pairs = _match_shift_lists(clean_c, pred_c, tol_ppm=7.0)

        # Combine into 0-100 match score
        parts = []
        weights = []
        if h_mae is not None:
            h_sc = max(0.0, 100.0 * (1.0 - min(h_mae, 2.0) / 2.0))
            parts.append(h_sc)
            weights.append(0.6)
        if c_mae is not None:
            c_sc = max(0.0, 100.0 * (1.0 - min(c_mae, 20.0) / 20.0))
            parts.append(c_sc)
            weights.append(0.4)
        score = round(sum(p * w for p, w in zip(parts, weights)) / max(1e-6, sum(weights)), 1) if parts else 0.0

        # Penalize severe unique-signal count mismatch slightly
        if clean_h and pred_h:
            diff_n = abs(len(clean_h) - len(pred_h))
            score = max(0.0, round(score - min(15.0, diff_n * 2.0), 1))

        ranked.append(
            {
                "name": name,
                "canonical_smiles": bundle["canonical_smiles"],
                "svg": bundle.get("svg") or (render_svg(Chem.MolFromSmiles(bundle["canonical_smiles"]), width=220, height=130) if Chem.MolFromSmiles(bundle["canonical_smiles"]) else ""),
                "match_score": score,
                "h_mae_ppm": h_mae,
                "c_mae_ppm": c_mae,
                "h_matched_pct": h_pct,
                "c_matched_pct": c_pct,
                "pred_h_count": len(pred_h),
                "pred_c_count": len(pred_c),
                "h_pairs": h_pairs[:16],
                "c_pairs": c_pairs[:16],
            }
        )

    ranked.sort(key=lambda r: -r["match_score"])
    for r_i, item in enumerate(ranked, start=1):
        item["rank"] = r_i

    top = ranked[0] if ranked else None
    return {
        "solvent": _normalize_solvent(solvent),
        "clean_h_peaks": clean_h,
        "clean_c_peaks": clean_c,
        "masked_h_impurities": h_audit["flagged_peaks"],
        "masked_c_impurities": c_audit["flagged_peaks"],
        "candidates": ranked,
        "plain_summary": (
            f"Best fit: {top['name']} ({top['match_score']:.0f}/100 match) across {len(ranked)} candidate(s) after masking "
            f"{len(h_audit['flagged_peaks']) + len(c_audit['flagged_peaks'])} solvent/water peak(s)."
            if top
            else "No valid candidates could be scored."
        ),
        "chemist_summary": (
            f"NMR ranker ({_normalize_solvent(solvent)}): #1 {top['name']} score={top['match_score']:.1f} "
            f"(¹H MAE={top['h_mae_ppm']}, ¹³C MAE={top['c_mae_ppm']} ppm)."
            if top
            else "NMR ranker produced 0 valid candidates."
        ),
    }
