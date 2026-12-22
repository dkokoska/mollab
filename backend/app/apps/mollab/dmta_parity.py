"""Predicted vs. Measured DMTA Parity diagnostics across saved workspace compounds."""

from __future__ import annotations

import json
import math
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from .chem import compute_full_rdkit_profile, standardize_smiles
from .env_fate import compute_log_koc_at_ph, estimate_soil_dt50

ENDPOINT_SPECS: List[Dict[str, Any]] = [
    {
        "key": "logs",
        "label": "Aqueous Solubility (LogS)",
        "short_label": "LogS",
        "domain": "both",
        "unit": "log10(mol/L)",
        "scale": "linear",
        "pred_source": "RDKit ESOL (Delaney)",
        "tol_label": "±0.7 log",
        "tol_band": 0.70,
    },
    {
        "key": "clint",
        "label": "Microsomal CLint",
        "short_label": "CLint",
        "domain": "pharma",
        "unit": "µL/min/mg",
        "scale": "log10",
        "pred_source": "ADMET-AI Clearance / PBPK prior",
        "tol_label": "3-fold (±0.48 log10)",
        "tol_band": 0.48,
    },
    {
        "key": "fup",
        "label": "Unbound Fraction (fup)",
        "short_label": "fup",
        "domain": "pharma",
        "unit": "fraction",
        "scale": "linear",
        "pred_source": "ADMET-AI PPBR (1 - PPB%/100)",
        "tol_label": "±0.15",
        "tol_band": 0.15,
    },
    {
        "key": "papp_ab",
        "label": "Permeability Papp (A→B)",
        "short_label": "Papp A→B",
        "domain": "pharma",
        "unit": "10⁻⁶ cm/s",
        "scale": "log10",
        "pred_source": "ADMET-AI Caco-2 (Wang)",
        "tol_label": "3-fold (±0.48 log10)",
        "tol_band": 0.48,
    },
    {
        "key": "soil_dt50",
        "label": "Soil Aerobic DT50",
        "short_label": "Soil DT50",
        "domain": "agro",
        "unit": "days",
        "scale": "log10",
        "pred_source": "MolLab Env-Fate SMARTS estimator",
        "tol_label": "3-fold (±0.48 log10)",
        "tol_band": 0.48,
    },
    {
        "key": "log_koc",
        "label": "Soil Sorption log Koc",
        "short_label": "log Koc",
        "domain": "agro",
        "unit": "log(L/kg)",
        "scale": "linear",
        "pred_source": "Briggs / pH-ionizable Koc model",
        "tol_label": "±0.6 log",
        "tol_band": 0.60,
    },
]

ENDPOINT_MAP: Dict[str, Dict[str, Any]] = {s["key"]: s for s in ENDPOINT_SPECS}

# Realistic 12-compound Pharma + Agro benchmark parity dataset for immediate demo exploration.
DEMO_BENCHMARK_COMPOUNDS: List[Dict[str, Any]] = [
    {
        "id": -101,
        "name": "Caffeine",
        "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
        "measured": {"logs": -0.95, "clint": 11.5, "fup": 0.64, "papp_ab": 32.0},
        "predicted": {"logs": -1.35, "clint": 14.0, "fup": 0.72, "papp_ab": 26.5},
    },
    {
        "id": -102,
        "name": "Ibuprofen",
        "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
        "measured": {"logs": -3.62, "clint": 16.0, "fup": 0.015, "papp_ab": 28.0},
        "predicted": {"logs": -3.18, "clint": 21.5, "fup": 0.032, "papp_ab": 22.0},
    },
    {
        "id": -103,
        "name": "Propranolol",
        "smiles": "CC(C)NCC(O)COc1cccc2ccccc12",
        "measured": {"logs": -2.41, "clint": 46.0, "fup": 0.11, "papp_ab": 26.2},
        "predicted": {"logs": -2.95, "clint": 38.0, "fup": 0.16, "papp_ab": 21.4},
    },
    {
        "id": -104,
        "name": "Verapamil",
        "smiles": "COc1ccc(CCN(C)CCCC(C#N)(c2ccc(OC)c(OC)c2)C(C)C)cc1OC",
        "measured": {"logs": -4.02, "clint": 135.0, "fup": 0.10, "papp_ab": 18.5},
        "predicted": {"logs": -3.88, "clint": 64.0, "fup": 0.14, "papp_ab": 15.2},
    },
    {
        "id": -105,
        "name": "Warfarin",
        "smiles": "CC(=O)CC(c1ccccc1)c1c(O)c2ccccc2oc1=O",
        "measured": {"logs": -4.25, "clint": 4.2, "fup": 0.012, "papp_ab": 19.0},
        "predicted": {"logs": -3.65, "clint": 6.8, "fup": 0.035, "papp_ab": 14.5},
    },
    {
        "id": -106,
        "name": "Imatinib",
        "smiles": "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
        "measured": {"logs": -4.82, "clint": 19.0, "fup": 0.05, "papp_ab": 8.4},
        "predicted": {"logs": -5.10, "clint": 31.0, "fup": 0.08, "papp_ab": 9.8},
    },
    {
        "id": -107,
        "name": "Sunitinib",
        "smiles": "CCN(CC)CCNC(=O)c1c(C)[nH]c(/C=C2/C(=O)Nc3ccc(F)cc32)c1C",
        "measured": {"logs": -4.45, "clint": 82.0, "fup": 0.06, "papp_ab": 5.2},
        "predicted": {"logs": -3.55, "clint": 42.0, "fup": 0.24, "papp_ab": 14.8},
    },
    {
        "id": -108,
        "name": "Gefitinib",
        "smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
        "measured": {"logs": -4.91, "clint": 54.0, "fup": 0.09, "papp_ab": 11.2},
        "predicted": {"logs": -4.48, "clint": 48.0, "fup": 0.12, "papp_ab": 10.1},
    },
    {
        "id": -109,
        "name": "Mesotrione",
        "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        "measured": {"logs": -3.33, "soil_dt50": 14.2, "log_koc": 1.82},
        "predicted": {"logs": -2.74, "soil_dt50": 18.5, "log_koc": 1.95},
    },
    {
        "id": -110,
        "name": "Atrazine",
        "smiles": "CCNc1nc(NC(C)C)nc(Cl)n1",
        "measured": {"logs": -3.82, "soil_dt50": 60.0, "log_koc": 2.04},
        "predicted": {"logs": -3.45, "soil_dt50": 38.0, "log_koc": 2.68},
    },
    {
        "id": -111,
        "name": "2,4-D",
        "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
        "measured": {"logs": -2.41, "soil_dt50": 10.0, "log_koc": 1.62},
        "predicted": {"logs": -2.62, "soil_dt50": 13.5, "log_koc": 1.48},
    },
    {
        "id": -112,
        "name": "Azoxystrobin",
        "smiles": "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
        "measured": {"logs": -4.82, "soil_dt50": 78.0, "log_koc": 2.72},
        "predicted": {"logs": -4.22, "soil_dt50": 24.0, "log_koc": 3.45},
    },
]


def _safe_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
        return f if math.isfinite(f) else None
    except Exception:
        return None


def _safe_json(raw: Any) -> Dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    try:
        parsed = json.loads(str(raw))
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _extract_admet_raw(admet_json: Dict[str, Any]) -> Dict[str, float]:
    out: Dict[str, float] = {}
    if not admet_json:
        return out
    for k, v in admet_json.items():
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            out[k] = float(v)
    raw = admet_json.get("raw")
    if isinstance(raw, dict):
        for k, v in raw.items():
            f = _safe_float(v)
            if f is not None:
                out[k] = f
    endpoints = admet_json.get("endpoints")
    if isinstance(endpoints, list):
        for ep in endpoints:
            if isinstance(ep, dict):
                key = ep.get("key") or ep.get("endpoint")
                f = _safe_float(ep.get("value"))
                if key and f is not None:
                    out[str(key)] = f
    return out


def _evaluate_endpoint_stats(spec: Dict[str, Any], raw_pairs: List[Dict[str, Any]]) -> Dict[str, Any]:
    scale = spec["scale"]
    tol_band = float(spec["tol_band"])
    points: List[Dict[str, Any]] = []

    for pair in raw_pairs:
        meas = _safe_float(pair.get("measured"))
        pred = _safe_float(pair.get("predicted"))
        if meas is None or pred is None:
            continue
        if scale == "log10" and (meas <= 0 or pred <= 0):
            continue
        plot_x = math.log10(pred) if scale == "log10" else pred
        plot_y = math.log10(meas) if scale == "log10" else meas
        residual = plot_y - plot_x
        abs_err = abs(residual)
        fold_error: Optional[float] = None
        if scale == "log10" or spec["key"] in ("logs", "log_koc"):
            fold_error = round(10.0 ** min(abs_err, 6.0), 2)
        within_band = abs_err <= tol_band
        is_outlier = abs_err > (tol_band * 1.6)
        points.append(
            {
                "id": int(pair["id"]),
                "name": str(pair["name"]),
                "smiles": str(pair["smiles"]),
                "measured": round(meas, 4),
                "predicted": round(pred, 4),
                "plot_x": round(plot_x, 3),
                "plot_y": round(plot_y, 3),
                "residual": round(residual, 3),
                "abs_err": round(abs_err, 3),
                "fold_error": fold_error,
                "within_band": bool(within_band),
                "is_outlier": bool(is_outlier),
            }
        )

    n = len(points)
    if n == 0:
        return {
            **{k: spec[k] for k in ("key", "label", "short_label", "domain", "unit", "scale", "pred_source", "tol_label", "tol_band")},
            "n": 0,
            "r2": None,
            "mae": None,
            "rmse": None,
            "bias": None,
            "pct_within_band": None,
            "outlier_count": 0,
            "verdict": "insufficient",
            "calibration_hint": "No paired wet-lab vs. predicted records yet. Log measurements in Bench or Wet-Lab Feedback Loop.",
            "points": [],
        }

    xs = [p["plot_x"] for p in points]
    ys = [p["plot_y"] for p in points]
    resids = [p["residual"] for p in points]
    mae = sum(abs(r) for r in resids) / n
    rmse = math.sqrt(sum(r * r for r in resids) / n)
    bias = sum(resids) / n
    pct_within = 100.0 * sum(1 for p in points if p["within_band"]) / n
    outlier_count = sum(1 for p in points if p["is_outlier"])

    r2: Optional[float] = None
    if n >= 2:
        mean_y = sum(ys) / n
        ss_tot = sum((y - mean_y) ** 2 for y in ys)
        ss_res = sum((y - x) ** 2 for x, y in zip(xs, ys))
        if ss_tot > 1e-12:
            r2 = round(max(-5.0, 1.0 - (ss_res / ss_tot)), 3)

    if n < 3:
        verdict = "insufficient"
        hint = f"Only {n} paired compound(s) logged. Add ≥ 5 measurements to evaluate calibration or train a local QSAR model."
    elif pct_within >= 75.0 and (r2 is None or r2 >= 0.65):
        verdict = "go"
        hint = f"Well-calibrated baseline ({pct_within:.0f}% within {spec['tol_label']}). Safe for rank-ordering new analogs."
    elif pct_within >= 50.0 and (r2 is None or r2 >= 0.35):
        verdict = "caution"
        dir_txt = "under-predicts" if bias > 0.15 else "over-predicts" if bias < -0.15 else "shows moderate scatter against"
        hint = (
            f"In silico model {dir_txt} measured {spec['short_label']} "
            f"(bias {bias:+.2f}, {outlier_count} outlier(s)). Consider recalibrating via local QSAR."
        )
    else:
        verdict = "stop"
        dir_txt = "under-predicts" if bias > 0.15 else "over-predicts" if bias < -0.15 else "diverges sharply from"
        hint = (
            f"Systematic mismatch: predictor {dir_txt} your chemotype ({pct_within:.0f}% within {spec['tol_label']}). "
            "Train a project-specific QSAR model in QSAR Studio."
        )

    return {
        **{k: spec[k] for k in ("key", "label", "short_label", "domain", "unit", "scale", "pred_source", "tol_label", "tol_band")},
        "n": n,
        "r2": r2,
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "bias": round(bias, 3),
        "pct_within_band": round(pct_within, 1),
        "outlier_count": int(outlier_count),
        "verdict": verdict,
        "calibration_hint": hint,
        "points": sorted(points, key=lambda p: p["abs_err"], reverse=True),
    }


def _collect_live_pairs(
    conn: sqlite3.Connection,
    project_id: Optional[int],
) -> Tuple[int, Dict[str, List[Dict[str, Any]]]]:
    if project_id is not None:
        rows = conn.execute(
            """
            SELECT id, name, canonical_smiles, profile_json, admet_json, pbpk_summary_json, experimental_json
            FROM mollab_compounds
            WHERE project_id = ?
            ORDER BY updated_at DESC
            """,
            (int(project_id),),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT id, name, canonical_smiles, profile_json, admet_json, pbpk_summary_json, experimental_json
            FROM mollab_compounds
            ORDER BY updated_at DESC
            LIMIT 500
            """
        ).fetchall()

    buckets: Dict[str, List[Dict[str, Any]]] = {s["key"]: [] for s in ENDPOINT_SPECS}
    for row in rows:
        cid = int(row["id"])
        name = str(row["name"] or row["canonical_smiles"])
        smiles = str(row["canonical_smiles"] or "")
        exp = _safe_json(row["experimental_json"])
        if not exp:
            continue

        prof = _safe_json(row["profile_json"])
        admet = _extract_admet_raw(_safe_json(row["admet_json"]))
        pbpk = _safe_json(row["pbpk_summary_json"])

        need_rdkit = False
        has_logs_meas = _safe_float(exp.get("measured_logs")) is not None or (
            (_safe_float(exp.get("sol_um")) or 0.0) > 0
        )
        has_dt50_meas = (_safe_float(exp.get("soil_dt50")) or 0.0) > 0
        has_koc_meas = _safe_float(exp.get("log_koc")) is not None

        if has_logs_meas and not (prof.get("solubility") or {}).get("esol_logs"):
            need_rdkit = True
        if (has_dt50_meas or has_koc_meas) and not prof.get("descriptors"):
            need_rdkit = True

        mol_obj = None
        if need_rdkit and smiles:
            try:
                prof = compute_full_rdkit_profile(smiles, name=name)
                mol_obj, _, _, _ = standardize_smiles(smiles)
            except Exception:
                pass
        elif has_dt50_meas and smiles:
            try:
                mol_obj, _, _, _ = standardize_smiles(smiles)
            except Exception:
                mol_obj = None

        # 1. LogS
        meas_logs = _safe_float(exp.get("measured_logs"))
        if meas_logs is None:
            sol_um = _safe_float(exp.get("sol_um"))
            if sol_um is not None and sol_um > 0:
                meas_logs = math.log10(sol_um * 1e-6)
        pred_logs = _safe_float((prof.get("solubility") or {}).get("esol_logs"))
        if meas_logs is not None and pred_logs is not None:
            buckets["logs"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_logs, "predicted": pred_logs})

        # 2. CLint
        meas_clint = _safe_float(exp.get("clint"))
        pred_clint = (
            _safe_float(admet.get("Clearance_Microsome_AZ"))
            or _safe_float(admet.get("Clearance_Hepatocyte_AZ"))
            or _safe_float(pbpk.get("cl_int_ul_min_mg"))
        )
        if meas_clint is not None and meas_clint > 0 and pred_clint is not None and pred_clint > 0:
            buckets["clint"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_clint, "predicted": pred_clint})

        # 3. fup
        meas_fup = _safe_float(exp.get("fup"))
        pred_fup = _safe_float(pbpk.get("fup"))
        if pred_fup is None:
            ppbr = _safe_float(admet.get("PPBR_AZ"))
            if ppbr is not None:
                pred_fup = max(0.005, min(1.0, 1.0 - (ppbr / 100.0)))
        if meas_fup is not None and pred_fup is not None:
            buckets["fup"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_fup, "predicted": pred_fup})

        # 4. Papp A->B
        meas_papp = _safe_float(exp.get("papp_ab"))
        caco2 = _safe_float(admet.get("Caco2_Wang"))
        pred_papp = (10.0 ** caco2) * 1e6 if caco2 is not None and -9.0 <= caco2 <= -2.0 else None
        if meas_papp is not None and meas_papp > 0 and pred_papp is not None and pred_papp > 0:
            buckets["papp_ab"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_papp, "predicted": pred_papp})

        # 5. Soil DT50
        meas_dt50 = _safe_float(exp.get("soil_dt50"))
        if meas_dt50 is not None and meas_dt50 > 0:
            desc = prof.get("descriptors") or {}
            pred_dt50 = _safe_float((prof.get("agro") or {}).get("soil_dt50_days"))
            if pred_dt50 is None and mol_obj is not None:
                try:
                    pred_dt50 = estimate_soil_dt50(mol_obj, desc, smiles)
                except Exception:
                    pred_dt50 = None
            if pred_dt50 is not None and pred_dt50 > 0:
                buckets["soil_dt50"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_dt50, "predicted": pred_dt50})

        # 6. log Koc
        meas_koc = _safe_float(exp.get("log_koc"))
        if meas_koc is not None:
            pred_koc = _safe_float((prof.get("agro") or {}).get("log_koc"))
            if pred_koc is None:
                desc = prof.get("descriptors") or {}
                ion = prof.get("ionization") or {}
                clogp = _safe_float(desc.get("clogp"))
                if clogp is not None:
                    pred_koc = compute_log_koc_at_ph(
                        clogp,
                        _safe_float(ion.get("acidic_pka")),
                        _safe_float(ion.get("basic_pka")),
                        6.5,
                        smiles,
                    )
            if pred_koc is not None:
                buckets["log_koc"].append({"id": cid, "name": name, "smiles": smiles, "measured": meas_koc, "predicted": pred_koc})

    return len(rows), buckets


def compute_dmta_parity(
    conn: Optional[sqlite3.Connection],
    project_id: Optional[int] = None,
    endpoint: str = "all",
    use_demo_benchmark: bool = False,
) -> Dict[str, Any]:
    """Compare measured wet-lab properties vs. in silico predictions across a project or demo set."""
    mode = "demo_benchmark" if use_demo_benchmark else "project_live"
    buckets: Dict[str, List[Dict[str, Any]]] = {s["key"]: [] for s in ENDPOINT_SPECS}
    scanned = 0

    if use_demo_benchmark or conn is None:
        scanned = len(DEMO_BENCHMARK_COMPOUNDS)
        for item in DEMO_BENCHMARK_COMPOUNDS:
            meas_map = item["measured"]
            pred_map = item["predicted"]
            for key, m_val in meas_map.items():
                if key in pred_map and key in buckets:
                    buckets[key].append(
                        {
                            "id": item["id"],
                            "name": item["name"],
                            "smiles": item["smiles"],
                            "measured": m_val,
                            "predicted": pred_map[key],
                        }
                    )
    else:
        scanned, buckets = _collect_live_pairs(conn, project_id)

    selected_specs = (
        [ENDPOINT_MAP[endpoint]]
        if endpoint and endpoint != "all" and endpoint in ENDPOINT_MAP
        else ENDPOINT_SPECS
    )
    summaries = [_evaluate_endpoint_stats(spec, buckets[spec["key"]]) for spec in selected_specs]
    total_pairs = sum(s["n"] for s in summaries)

    # Pick recommended active endpoint (most populated, prioritizing non-insufficient)
    ranked = sorted(summaries, key=lambda s: (s["n"] >= 3, s["n"]), reverse=True)
    rec = ranked[0]["key"] if ranked else "logs"
    best = next((s for s in summaries if s["key"] == rec), summaries[0] if summaries else None)

    live_demo_available = (not use_demo_benchmark) and total_pairs < 3

    if total_pairs == 0:
        plain = (
            "No paired wet-lab vs. predicted records found in this scope yet. "
            "Switch to Demo Benchmark (12 Compounds) to inspect parity diagnostics, or log bench results in Bench / Wet-Lab Feedback Loop."
        )
        detail = f"Scanned {scanned} compounds in mollab_compounds (project_id={project_id}); 0 measured/predicted pairs matched."
    else:
        outliers_total = sum(s["outlier_count"] for s in summaries)
        plain = (
            f"Audited {total_pairs} measured vs. predicted pair(s) across {sum(1 for s in summaries if s['n'] > 0)} endpoint(s) "
            f"({outliers_total} flagged outlier(s)). "
            + (best["calibration_hint"] if best else "")
        )
        ep_bits = [
            f"{s['short_label']}(n={s['n']}, R²={s['r2'] if s['r2'] is not None else '—'}, MAE={s['mae']})"
            for s in summaries
            if s["n"] > 0
        ]
        detail = f"Mode={mode} · Scanned={scanned} · " + " | ".join(ep_bits)

    return {
        "mode": mode,
        "project_id": project_id,
        "total_compounds_scanned": scanned,
        "total_paired_points": total_pairs,
        "demo_available": live_demo_available,
        "recommended_endpoint": rec,
        "endpoints": summaries,
        "plain_summary": plain,
        "chemist_detail": detail,
    }
