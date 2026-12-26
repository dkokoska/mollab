"""QSAR pre-flight data hygiene, leakage auditing, and active-learning next-batch picker."""

from __future__ import annotations

import csv
import io
import math
import sqlite3
import statistics
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, FilterCatalog, QED
from rdkit.Chem.SaltRemover import SaltRemover
from rdkit.Chem.Scaffolds import MurckoScaffold

from .chem import render_svg
from .qsar import predict_qsar_endpoint_batch

_PAINS_PARAMS = FilterCatalog.FilterCatalogParams()
_PAINS_PARAMS.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)
_PAINS_CATALOG = FilterCatalog.FilterCatalog(_PAINS_PARAMS)
_SALT_REMOVER = SaltRemover()


def _detect_delimiter(text: str) -> str:
    first = text.splitlines()[0] if text.splitlines() else ""
    if first.count("\t") > first.count(","):
        return "\t"
    if first.count(";") > first.count(","):
        return ";"
    return ","


def _auto_pick_col(headers: Sequence[str], candidates: Sequence[str]) -> str:
    lowered = {h.strip().lower(): h for h in headers}
    for cand in candidates:
        if cand in lowered:
            return lowered[cand]
    for h in headers:
        hl = h.strip().lower()
        if any(cand in hl for cand in candidates):
            return h
    return ""


def _parse_rows_from_csv(
    csv_text: str,
    smiles_col: str = "",
    target_col: str = "",
    name_col: str = "",
) -> Tuple[List[Dict[str, Any]], str, str, str]:
    clean_text = (csv_text or "").strip()
    if not clean_text:
        return [], "", "", ""
    delim = _detect_delimiter(clean_text)
    reader = csv.DictReader(io.StringIO(clean_text), delimiter=delim)
    headers = list(reader.fieldnames or [])
    if not headers:
        return [], "", "", ""

    s_col = smiles_col if smiles_col in headers else _auto_pick_col(headers, ("canonical_smiles", "smiles", "smi", "structure"))
    t_col = target_col if target_col in headers else _auto_pick_col(headers, ("target", "pic50", "pchembl", "ic50", "ki", "ec50", "activity", "value", "label", "class", "y"))
    n_col = name_col if name_col in headers else _auto_pick_col(headers, ("name", "compound", "id", "title", "chembl_id"))

    if not s_col:
        s_col = headers[0]
    if not t_col and len(headers) >= 2:
        for h in headers:
            if h not in (s_col, n_col):
                t_col = h
                break

    parsed: List[Dict[str, Any]] = []
    for raw in reader:
        parsed.append(
            {
                "smiles": str(raw.get(s_col) or "").strip(),
                "target": raw.get(t_col) if t_col else "",
                "name": str(raw.get(n_col) or "").strip() if n_col else "",
            }
        )
    return parsed, s_col, t_col, n_col


def _shannon_and_gini(counts: Sequence[int]) -> Tuple[float, float]:
    total = sum(counts)
    n = len(counts)
    if total <= 0 or n <= 1:
        return 0.0, 0.0
    probs = [c / float(total) for c in counts if c > 0]
    ent = -sum(p * math.log(p) for p in probs)
    norm_ent = ent / math.log(n)
    sorted_c = sorted(counts)
    cum = sum((i + 1) * c for i, c in enumerate(sorted_c))
    gini = (2.0 * cum) / (n * total) - (n + 1.0) / n
    return round(norm_ent, 3), round(max(0.0, min(1.0, gini)), 3)


def audit_qsar_dataset(
    csv_text: Optional[str] = None,
    rows: Optional[List[Dict[str, Any]]] = None,
    smiles_col: str = "",
    target_col: str = "",
    name_col: str = "",
) -> Dict[str, Any]:
    """Run ChemLint-inspired 8-point QSAR dataset hygiene & leakage audit + emit cleaned CSV."""
    if rows is not None:
        raw_rows = [
            {
                "smiles": str(r.get(smiles_col or "smiles") or r.get("canonical_smiles") or "").strip(),
                "target": r.get(target_col or "target"),
                "name": str(r.get(name_col or "name") or "").strip(),
            }
            for r in rows
        ]
        s_col = smiles_col or "smiles"
        t_col = target_col or "target"
        n_col = name_col or "name"
    else:
        raw_rows, s_col, t_col, n_col = _parse_rows_from_csv(csv_text or "", smiles_col, target_col, name_col)

    if not raw_rows:
        raise ValueError("No rows found in dataset. Provide CSV/TSV text with at least a SMILES column.")

    invalid_rows: List[int] = []
    salt_rows: List[int] = []
    pains_count = 0
    valid_records: List[Dict[str, Any]] = []
    by_canon: Dict[str, List[Dict[str, Any]]] = {}
    flat_to_isos: Dict[str, set] = {}
    scaf_counts: Dict[str, int] = {}

    for idx, rr in enumerate(raw_rows, start=1):
        raw_smi = rr["smiles"]
        if not raw_smi:
            invalid_rows.append(idx)
            continue
        if "." in raw_smi:
            salt_rows.append(idx)
        mol = Chem.MolFromSmiles(raw_smi)
        if mol is None:
            invalid_rows.append(idx)
            continue
        # Salt strip keeping largest fragment
        stripped = _SALT_REMOVER.StripMol(mol, dontRemoveEverything=True)
        frags = Chem.GetMolFrags(stripped, asMols=True, sanitizeFrags=False)
        if len(frags) > 1:
            stripped = max(frags, key=lambda m: m.GetNumHeavyAtoms())
        try:
            Chem.SanitizeMol(stripped)
        except Exception:
            invalid_rows.append(idx)
            continue

        canon = Chem.MolToSmiles(stripped, isomericSmiles=True)
        ik = Chem.MolToInchiKey(stripped)
        flat_ik = ik[:14] if ik else canon
        flat_to_isos.setdefault(flat_ik, set()).add(canon)

        try:
            scaf = MurckoScaffold.MurckoScaffoldSmiles(mol=stripped, includeChirality=False) or "[acyclic]"
        except Exception:
            scaf = "[acyclic]"
        scaf_counts[scaf] = scaf_counts.get(scaf, 0) + 1

        if _PAINS_CATALOG.HasMatch(stripped):
            pains_count += 1

        raw_t = rr["target"]
        num_t: Optional[float] = None
        if raw_t is not None and str(raw_t).strip() != "":
            try:
                num_t = float(str(raw_t).strip())
                if not math.isfinite(num_t):
                    num_t = None
            except ValueError:
                num_t = None

        rec = {
            "row": idx,
            "name": rr["name"] or f"Compound_{idx}",
            "canonical_smiles": canon,
            "inchikey": ik,
            "target": num_t,
            "raw_target": "" if raw_t is None else str(raw_t).strip(),
            "scaffold": scaf,
            "fp": AllChem.GetMorganFingerprintAsBitVect(stripped, 2, nBits=2048),
        }
        valid_records.append(rec)
        by_canon.setdefault(canon, []).append(rec)

    n_total = len(raw_rows)
    n_valid = len(valid_records)
    has_numeric = [r for r in valid_records if r["target"] is not None]
    uniq_vals = sorted(set(r["target"] for r in has_numeric if r["target"] is not None))
    is_binary = bool(len(uniq_vals) == 2 and all(v in (0.0, 1.0) for v in uniq_vals))

    # Deduplication & conflicts
    dup_groups = 0
    conflict_groups = 0
    cleaned_rows: List[Dict[str, Any]] = []
    for canon, grp in by_canon.items():
        if len(grp) > 1:
            dup_groups += 1
        vals = [g["target"] for g in grp if g["target"] is not None]
        agg_val: Any = ""
        if vals:
            if is_binary:
                if len(set(vals)) > 1:
                    conflict_groups += 1
                ones = sum(1 for v in vals if v >= 0.5)
                agg_val = 1 if ones * 2 >= len(vals) else 0
            else:
                spread = max(vals) - min(vals)
                if spread > 0.5:
                    conflict_groups += 1
                agg_val = round(float(statistics.median(vals)), 4)
        cleaned_rows.append(
            {
                "name": grp[0]["name"],
                "canonical_smiles": canon,
                "target": agg_val,
                "fp": grp[0]["fp"],
            }
        )

    # Stereoisomer leakage groups
    stereo_leak_groups = sum(1 for s in flat_to_isos.values() if len(s) > 1)

    # Scaffold diversity
    n_scafs = len(scaf_counts)
    top_scaf_pct = round((max(scaf_counts.values()) / float(max(1, n_valid))) * 100.0, 1) if scaf_counts else 0.0
    norm_ent, gini = _shannon_and_gini(list(scaf_counts.values()))

    # Activity cliffs (sample capped to 250 unique compounds for interactive speed)
    cliff_count = 0
    cliff_examples: List[Dict[str, Any]] = []
    if not is_binary and len(cleaned_rows) >= 2:
        numeric_clean = [r for r in cleaned_rows if r["target"] != ""][:250]
        y_vals = [float(r["target"]) for r in numeric_clean]
        if len(y_vals) >= 4:
            q1, q3 = float(np.percentile(y_vals, 25)), float(np.percentile(y_vals, 75))
            iqr = max(0.5, q3 - q1)
            delta_cut = max(1.0, 1.5 * iqr)
        else:
            delta_cut = 1.0
        for i in range(len(numeric_clean)):
            for j in range(i + 1, len(numeric_clean)):
                sim = DataStructs.TanimotoSimilarity(numeric_clean[i]["fp"], numeric_clean[j]["fp"])
                if sim >= 0.70:
                    dy = abs(float(numeric_clean[i]["target"]) - float(numeric_clean[j]["target"]))
                    if dy >= delta_cut:
                        cliff_count += 1
                        if len(cliff_examples) < 4:
                            cliff_examples.append(
                                {
                                    "a": numeric_clean[i]["name"],
                                    "b": numeric_clean[j]["name"],
                                    "tanimoto": round(float(sim), 3),
                                    "delta_y": round(float(dy), 3),
                                }
                            )

    # Target balance / outliers
    outlier_count = 0
    min_class_pct: Optional[float] = None
    if is_binary and has_numeric:
        ones = sum(1 for r in has_numeric if r["target"] == 1.0)
        zeros = len(has_numeric) - ones
        min_class_pct = round((min(ones, zeros) / float(max(1, len(has_numeric)))) * 100.0, 1)
    elif len(has_numeric) >= 5:
        arr = np.array([float(r["target"]) for r in has_numeric], dtype=np.float64)
        std = float(np.std(arr))
        if std > 1e-8:
            z = np.abs((arr - float(np.mean(arr))) / std)
            outlier_count = int(np.sum(z > 3.5))

    pains_pct = round((pains_count / float(max(1, n_valid))) * 100.0, 1)

    checks = [
        {
            "id": "invalid_smiles",
            "label": "SMILES Validity",
            "status": "pass" if not invalid_rows else ("warn" if len(invalid_rows) <= max(1, int(0.05 * n_total)) else "fail"),
            "metric": f"{len(invalid_rows)} invalid",
            "detail": f"{n_valid}/{n_total} rows parsed cleanly." if not invalid_rows else f"{len(invalid_rows)} unparseable row(s) excluded from cleaned CSV (rows {invalid_rows[:5]}).",
        },
        {
            "id": "salts_mixtures",
            "label": "Salts & Multi-Fragment Rows",
            "status": "pass" if not salt_rows else "warn",
            "metric": f"{len(salt_rows)} multi-frag",
            "detail": "All structures are single parent fragments." if not salt_rows else f"Auto-stripped counter-ions/salts keeping largest fragment on {len(salt_rows)} row(s).",
        },
        {
            "id": "duplicate_conflicts",
            "label": "Duplicate & Conflict Detection",
            "status": "pass" if (dup_groups == 0 and conflict_groups == 0) else ("fail" if conflict_groups > 0 else "warn"),
            "metric": f"{dup_groups} dup / {conflict_groups} conflict",
            "detail": "No duplicate canonical SMILES." if dup_groups == 0 else f"{dup_groups} duplicated structure(s) aggregated (median / majority); {conflict_groups} had conflicting values.",
        },
        {
            "id": "stereoisomer_leakage",
            "label": "Stereoisomer Split-Leakage Risk",
            "status": "pass" if stereo_leak_groups == 0 else "warn",
            "metric": f"{stereo_leak_groups} stereo groups",
            "detail": "No stereoisomer pairs sharing the same flat InChIKey." if stereo_leak_groups == 0 else f"{stereo_leak_groups} flat InChIKey group(s) contain multiple stereoisomers—group by flat scaffold/InChIKey before splitting!",
        },
        {
            "id": "scaffold_diversity",
            "label": "Bemis-Murcko Scaffold Diversity",
            "status": "pass" if (n_scafs >= 3 and top_scaf_pct < 50.0) else "warn",
            "metric": f"{n_scafs} scaffolds (H={norm_ent:.2f})",
            "detail": f"Top scaffold covers {top_scaf_pct}% of series (entropy {norm_ent:.2f}, Gini {gini:.2f}). Use Scaffold CV if top share > 30%.",
        },
        {
            "id": "activity_cliffs",
            "label": "Activity Cliff Density",
            "status": "pass" if cliff_count == 0 else "warn",
            "metric": f"{cliff_count} cliff pairs",
            "detail": "No steep similarity cliffs detected (Tanimoto ≥ 0.70)." if cliff_count == 0 else f"{cliff_count} similar pair(s) exhibit large target jumps; expect higher local QSAR residuals.",
        },
        {
            "id": "structural_alerts",
            "label": "PAINS Alert Prevalence",
            "status": "pass" if pains_pct < 10.0 else "warn",
            "metric": f"{pains_count} ({pains_pct}%)",
            "detail": "Low assay-interference motif prevalence." if pains_pct < 10.0 else f"{pains_pct}% of structures trigger PAINS filters—verify hits orthogonally.",
        },
        {
            "id": "target_balance_outliers",
            "label": "Class Balance / Target Outliers",
            "status": "pass" if ((min_class_pct is None or min_class_pct >= 15.0) and outlier_count == 0) else "warn",
            "metric": (f"min class {min_class_pct}%" if min_class_pct is not None else f"{outlier_count} outliers (|z|>3.5)"),
            "detail": (
                f"Minority class represents {min_class_pct}% of labeled compounds."
                if min_class_pct is not None
                else (f"Target distribution looks well-behaved ({len(has_numeric)} numeric rows)." if outlier_count == 0 else f"{outlier_count} extreme target outlier(s) detected (|z| > 3.5).")
            ),
        },
    ]

    fails = sum(1 for c in checks if c["status"] == "fail")
    warns = sum(1 for c in checks if c["status"] == "warn")
    if fails == 0 and warns <= 1:
        grade = "A"
    elif fails == 0 and warns <= 3:
        grade = "B"
    elif fails <= 1:
        grade = "C"
    else:
        grade = "D"

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["name", "canonical_smiles", t_col or "target"])
    for r in cleaned_rows:
        writer.writerow([r["name"], r["canonical_smiles"], r["target"]])
    cleaned_csv = buf.getvalue()

    plain_summary = (
        f"Dataset Hygiene Grade {grade}: {len(cleaned_rows)} unique clean molecules from {n_total} raw rows "
        f"({len(invalid_rows)} invalid, {len(salt_rows)} salts stripped, {conflict_groups} conflicting duplicates, {stereo_leak_groups} stereoisomer-leakage groups)."
    )
    chemist_summary = (
        f"Audit Grade {grade} | raw={n_total} valid={n_valid} clean_unique={len(cleaned_rows)} "
        f"scaffolds={n_scafs} H_norm={norm_ent:.2f} Gini={gini:.2f} cliffs={cliff_count} PAINS={pains_pct}%."
    )
    return {
        "grade": grade,
        "raw_row_count": n_total,
        "valid_row_count": n_valid,
        "unique_clean_count": len(cleaned_rows),
        "invalid_count": len(invalid_rows),
        "salt_stripped_count": len(salt_rows),
        "duplicate_groups": dup_groups,
        "conflict_groups": conflict_groups,
        "stereoisomer_leakage_groups": stereo_leak_groups,
        "unique_scaffolds": n_scafs,
        "top_scaffold_pct": top_scaf_pct,
        "shannon_entropy": norm_ent,
        "gini_coefficient": gini,
        "activity_cliff_count": cliff_count,
        "cliff_examples": cliff_examples,
        "pains_count": pains_count,
        "pains_pct": pains_pct,
        "is_binary": is_binary,
        "columns_detected": {"smiles": s_col, "target": t_col, "name": n_col},
        "checks": checks,
        "cleaned_csv": cleaned_csv,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
    }


def pick_active_learning_batch(
    conn: sqlite3.Connection,
    model_id: int,
    candidates: List[Dict[str, str]],
    batch_size: int = 6,
    explore_weight: float = 0.5,
    diversity_weight: float = 0.35,
    goal: str = "maximize",
) -> Dict[str, Any]:
    """BoFire-inspired multi-objective active-learning batch selector with MaxMin Tanimoto diversity."""
    if not candidates:
        raise ValueError("Provide at least 1 candidate molecule.")

    res = predict_qsar_endpoint_batch(conn, int(model_id), candidates, render_svg=True)
    preds = res.get("predictions") or []
    if not preds:
        raise ValueError("No valid candidate predictions were returned by the QSAR model.")

    model_info = res.get("model") or {}
    y_vals = np.array([float(p.get("predicted_value", 0.0)) for p in preds], dtype=np.float64)
    unc_vals = np.array([float(p.get("uncertainty", 0.0)) for p in preds], dtype=np.float64)
    nov_vals = np.array([1.0 - float(p.get("qsar_train_sim", 0.0)) for p in preds], dtype=np.float64)

    def _z(arr: np.ndarray) -> np.ndarray:
        if len(arr) <= 1:
            return np.zeros_like(arr)
        sd = float(np.std(arr))
        if sd < 1e-8:
            return np.zeros_like(arr)
        return (arr - float(np.mean(arr))) / sd

    z_pred = _z(y_vals)
    if (goal or "maximize").strip().lower() == "minimize":
        z_pred = -z_pred
    z_unc = _z(unc_vals)
    z_nov = _z(nov_vals)
    explore_score = 0.65 * z_unc + 0.35 * z_nov

    ew = max(0.0, min(1.0, float(explore_weight)))
    dw = max(0.0, min(1.0, float(diversity_weight)))
    fps = []
    qeds = []
    svgs = []
    for p in preds:
        mol = Chem.MolFromSmiles(p["canonical_smiles"])
        fps.append(AllChem.GetMorganFingerprintAsBitVect(mol, 2, nBits=2048) if mol else None)
        qeds.append(round(float(QED.qed(mol)), 3) if mol else 0.5)
        svgs.append(p.get("svg") or (render_svg(mol, width=220, height=135) if mol else ""))

    base_acq = (1.0 - ew) * z_pred + ew * explore_score + 0.15 * (np.array(qeds) - 0.5)

    k = min(max(1, int(batch_size)), len(preds))
    remaining = list(range(len(preds)))
    selected: List[int] = []
    batch_rows: List[Dict[str, Any]] = []

    for rank in range(1, k + 1):
        best_idx = remaining[0]
        best_eff = -1e9
        best_max_sim = 0.0
        for i in remaining:
            if not selected or fps[i] is None:
                max_sim = 0.0
            else:
                max_sim = max(
                    DataStructs.TanimotoSimilarity(fps[i], fps[j]) if fps[j] is not None else 0.0
                    for j in selected
                )
            eff = float(base_acq[i]) - dw * max_sim
            if eff > best_eff:
                best_eff = eff
                best_idx = i
                best_max_sim = max_sim

        selected.append(best_idx)
        remaining.remove(best_idx)
        p = preds[best_idx]

        # Classify selection rationale
        ex_v = float(z_pred[best_idx])
        un_v = float(explore_score[best_idx])
        if ex_v >= un_v + 0.35:
            tag = "Exploit"
        elif un_v >= ex_v + 0.35:
            tag = "Explore"
        else:
            tag = "Balanced"

        batch_rows.append(
            {
                "rank": rank,
                "name": p["name"],
                "canonical_smiles": p["canonical_smiles"],
                "svg": svgs[best_idx],
                "predicted_value": round(float(p.get("predicted_value", 0.0)), 3),
                "uncertainty": round(float(p.get("uncertainty", 0.0)), 3),
                "ci_low": round(float(p.get("ci_low", 0.0)), 3),
                "ci_high": round(float(p.get("ci_high", 0.0)), 3),
                "qsar_ad_status": p.get("qsar_ad_status") or "Out-of-Domain",
                "qsar_train_sim": round(float(p.get("qsar_train_sim", 0.0)), 3),
                "qed": qeds[best_idx],
                "acquisition_score": round(best_eff, 3),
                "exploit_z": round(ex_v, 3),
                "explore_z": round(un_v, 3),
                "max_batch_similarity": round(best_max_sim, 3),
                "selection_tag": tag,
                "rationale": (
                    f"High predicted {model_info.get('target_name') or 'potency'} ({p['predicted_value']:.2f}) inside batch diversity budget."
                    if tag == "Exploit"
                    else (
                        f"High model uncertainty (±{p['uncertainty']:.2f}) / novelty (sim {p['qsar_train_sim']:.2f}) maximizes next-round learning."
                        if tag == "Explore"
                        else f"Balances predicted value ({p['predicted_value']:.2f}) with uncertainty reduction (±{p['uncertainty']:.2f})."
                    )
                ),
            }
        )

    counts = {t: sum(1 for r in batch_rows if r["selection_tag"] == t) for t in ("Exploit", "Balanced", "Explore")}
    return {
        "model_id": int(model_id),
        "model_name": str(model_info.get("name") or f"Model #{model_id}"),
        "target_name": str(model_info.get("target_name") or ""),
        "pool_size": len(preds),
        "batch_size": len(batch_rows),
        "explore_weight": ew,
        "diversity_weight": dw,
        "goal": (goal or "maximize").strip().lower(),
        "selection_counts": counts,
        "batch": batch_rows,
        "errors": res.get("errors") or [],
        "plain_summary": (
            f"Selected {len(batch_rows)} diverse compounds from {len(preds)} candidates "
            f"({counts['Exploit']} Exploit · {counts['Balanced']} Balanced · {counts['Explore']} Explore) for the next DMTA cycle."
        ),
        "chemist_summary": (
            f"MaxMin-UCB Active Learning (β={ew:.2f}, λ_div={dw:.2f}, goal={goal}) on "
            f"'{model_info.get('name', model_id)}' ({len(preds)} scored → {len(batch_rows)} picked)."
        ),
    }
