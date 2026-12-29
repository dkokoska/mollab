from datetime import datetime, timezone
import json
import math
import re
import sqlite3
import threading
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import Descriptors, rdMolDescriptors
from scipy.stats import spearmanr
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, RidgeCV
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, roc_auc_score
from sklearn.model_selection import GroupKFold, KFold, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .agro import normalize_domain_profile
from .chem import compute_morgan_and_maccs, standardize_smiles
from .custom_datasets import (
    _analyze_tabular_header,
    _infer_columns_and_kind,
    _iter_sdf_records,
    _mol_to_svg,
    _open_input_text_and_mode,
    _parse_target_number,
    _split_row,
    load_labeled_pairs_from_custom_dataset,
)
from .doc2mol import get_doc2mol_extraction, parse_pchembl_from_assay
from .featurizers import RDKIT_2D_RICH_NAMES, _murcko_scaffold_groups, featurize_smiles_batch
from .mmp import discover_activity_cliff_mmps

_QSAR_LOCK = threading.Lock()
_QSAR_CACHE: Dict[Tuple[int, str], Dict[str, Any]] = {}
_MAX_QSAR_CACHE_ENTRIES = 12


def _put_qsar_cache(key: Tuple[int, str], bundle: Dict[str, Any]) -> None:
    _QSAR_CACHE.pop(key, None)
    while len(_QSAR_CACHE) >= _MAX_QSAR_CACHE_ENTRIES:
        _QSAR_CACHE.pop(next(iter(_QSAR_CACHE)), None)
    _QSAR_CACHE[key] = bundle


def _featurize_smiles(smiles: str) -> Optional[np.ndarray]:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return None
    fp, _ = compute_morgan_and_maccs(mol)
    arr = np.zeros((fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, arr)
    # Compact 1024 folded + 6 physicochemical descriptors
    folded = np.maximum(arr[:1024], arr[1024:])
    physchem = np.array(
        [
            float(Descriptors.MolWt(mol)) / 500.0,
            float(Descriptors.MolLogP(mol)) / 5.0,
            float(rdMolDescriptors.CalcTPSA(mol)) / 140.0,
            float(Descriptors.NumHDonors(mol)) / 5.0,
            float(Descriptors.NumHAcceptors(mol)) / 10.0,
            float(Descriptors.NumRotatableBonds(mol)) / 10.0,
        ],
        dtype=np.float32,
    )
    return np.concatenate([folded, physchem])


_LOWER_IS_BETTER_RE = re.compile(
    r"(?<![a-z])(ic50|ec50|ki|kd|lc50|ld50|toxic|herg|dili|gus)(?![a-z])"
)


def _infer_higher_is_better(
    target_name: str = "",
    target_units: str = "",
    explicit: Optional[bool] = None,
) -> bool:
    if explicit is not None:
        return bool(explicit)
    combined = f"{target_name} {target_units}".lower()
    if _LOWER_IS_BETTER_RE.search(combined):
        return False
    return True


def _make_ridge_regressor(featurizer_key: str) -> Any:
    est = RidgeCV(alphas=np.array([0.1, 1.0, 10.0, 50.0, 200.0]))
    if featurizer_key == "morgan_physchem":
        return est
    return make_pipeline(StandardScaler(), est)


def _extract_ridge_alpha(est: Any) -> Optional[float]:
    try:
        if hasattr(est, "named_steps") and "ridgecv" in est.named_steps:
            return round(float(est.named_steps["ridgecv"].alpha_), 3)
        if hasattr(est, "alpha_"):
            return round(float(est.alpha_), 3)
    except Exception:
        pass
    return None


def _label_feature_index(featurizer_key: str, idx: int) -> str:
    if featurizer_key == "rdkit_2d_rich":
        return RDKIT_2D_RICH_NAMES[idx] if idx < len(RDKIT_2D_RICH_NAMES) else f"Desc #{idx}"
    if featurizer_key in ("morgan_physchem", "morgan_maccs_physchem", "morgan_pharm2d", "morgan_usrcat_3d") or featurizer_key.startswith("distilled:"):
        if idx < 1024:
            return f"Morgan Bit #{idx}"
        rem = idx - 1024
        if featurizer_key == "morgan_maccs_physchem":
            if rem < 167:
                return f"MACCS Key #{rem}"
            phy = ["MolWt", "MolLogP", "TPSA", "HBD", "HBA", "RotB", "AromRings", "AliphRings", "Fsp3", "Heteroatoms", "MolMR", "QED"]
            p_i = rem - 167
            return phy[p_i] if p_i < len(phy) else f"Physchem #{p_i}"
        if featurizer_key == "morgan_pharm2d":
            if rem < 256:
                return f"Pharm2D #{rem}"
            phy = ["MolWt", "MolLogP", "TPSA", "HBD", "HBA", "RotB", "AromRings", "Fsp3"]
            p_i = rem - 256
            return phy[p_i] if p_i < len(phy) else f"Physchem #{p_i}"
        if featurizer_key == "morgan_usrcat_3d":
            if rem < 60:
                return f"USRCAT Moment #{rem + 1}"
            phy = ["MolWt", "MolLogP", "TPSA", "HBD", "HBA", "RotB"]
            p_i = rem - 60
            return phy[p_i] if p_i < len(phy) else f"Physchem #{p_i}"
        phy6 = ["MolWt", "MolLogP", "TPSA", "HBD", "HBA", "RotB"]
        if featurizer_key.startswith("distilled:"):
            return phy6[rem] if rem < len(phy6) else f"Distilled Latent #{rem - len(phy6) + 1}"
        return phy6[rem] if rem < len(phy6) else f"Physchem #{rem}"
    if featurizer_key.startswith("latent_only:"):
        return f"Latent PCA #{idx + 1}"
    return f"Feature #{idx}"


def _extract_top_feature_drivers(rf_model: Any, featurizer_key: str, top_k: int = 8) -> List[Dict[str, Any]]:
    try:
        imp = np.asarray(rf_model.feature_importances_, dtype=np.float64)
        if imp.size == 0 or float(imp.sum()) <= 0.0:
            return []
        order = np.argsort(imp)[::-1][:top_k]
        out: List[Dict[str, Any]] = []
        for idx_np in order:
            idx = int(idx_np)
            val = float(imp[idx])
            if val <= 0.0:
                continue
            out.append(
                {
                    "feature_index": idx,
                    "label": _label_feature_index(featurizer_key, idx),
                    "importance": round(val, 4),
                }
            )
        return out
    except Exception:
        return []


def _fit_qsar_bundle(
    conn: sqlite3.Connection,
    training_pairs: List[Dict[str, Any]],
    featurizer_key: str = "morgan_physchem",
    task_type: str = "auto",
    target_units: str = "",
    higher_is_better: Optional[bool] = None,
) -> Dict[str, Any]:
    eff_fkey = (featurizer_key or "morgan_physchem").strip()
    all_smiles = [str(item.get("canonical_smiles") or "") for item in training_pairs]
    X, valid_indices = featurize_smiles_batch(conn, eff_fkey, all_smiles)
    if X.shape[0] < 6:
        raise ValueError(f"Need at least 6 featurizable compounds for '{eff_fkey}' (got {X.shape[0]}).")

    ys: List[float] = []
    train_fps: List[Any] = []
    train_meta: List[Dict[str, Any]] = []
    valid_smiles: List[str] = []
    for idx in valid_indices:
        item = training_pairs[idx]
        smi = str(item.get("canonical_smiles") or "")
        obs = float(item["pchembl"])
        ys.append(obs)
        valid_smiles.append(smi)
        train_meta.append(
            {
                "name": str(item.get("name") or smi[:20]),
                "canonical_smiles": smi,
                "observed": round(obs, 3),
            }
        )
        mol = Chem.MolFromSmiles(smi)
        if mol is not None:
            fp, _ = compute_morgan_and_maccs(mol)
            train_fps.append(fp)

    y = np.array(ys, dtype=np.float32)
    req_task = (task_type or "auto").strip().lower()
    uniq_vals = set(np.unique(np.round(y, 6)).tolist())
    is_binary = uniq_vals.issubset({0.0, 1.0}) and len(uniq_vals) == 2

    if req_task == "classification":
        if not is_binary:
            raise ValueError("Binary classification requires 0/1 or active/inactive target labels.")
        eff_task = "classification"
    elif req_task == "regression":
        eff_task = "regression"
    else:
        min_cls_auto = min(int(np.sum(y == 0)), int(np.sum(y == 1))) if is_binary else 0
        eff_task = "classification" if (is_binary and min_cls_auto >= 2) else "regression"

    groups = _murcko_scaffold_groups(valid_smiles)
    n_scaffolds = int(len(set(groups.tolist())))

    r2_cv: Optional[float] = None
    rmse_cv: Optional[float] = None
    mae_cv: Optional[float] = None
    spearman_val: Optional[float] = None
    r2_scaffold_cv: Optional[float] = None
    rmse_scaffold_cv: Optional[float] = None
    roc_auc_cv: Optional[float] = None
    roc_auc_scaffold_cv: Optional[float] = None
    f1_cv: Optional[float] = None
    accuracy_cv: Optional[float] = None
    best_ridge_alpha: Optional[float] = None
    conformal_q90 = 0.65
    conformal_q80 = 0.45
    oof = np.zeros_like(y)

    if eff_task == "classification":
        y_bin = y.astype(int)
        min_cls = min(int(np.sum(y_bin == 0)), int(np.sum(y_bin == 1)))
        if min_cls < 2:
            raise ValueError("Binary classification requires at least 2 samples in each class.")

        n_splits = max(2, min(5, min_cls))
        skf = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
        oof_unc = np.zeros_like(y)
        for tr_idx, va_idx in skf.split(X, y_bin):
            lr_cv = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, C=1.0, class_weight="balanced"))
            lr_cv.fit(X[tr_idx], y_bin[tr_idx])
            rf_cv = RandomForestClassifier(n_estimators=40, max_depth=8, random_state=42, class_weight="balanced", n_jobs=1)
            rf_cv.fit(X[tr_idx], y_bin[tr_idx])
            p_lr = lr_cv.predict_proba(X[va_idx])[:, 1]
            tree_probs = np.vstack([t.predict_proba(X[va_idx])[:, 1] for t in rf_cv.estimators_])
            p_rf = np.mean(tree_probs, axis=0)
            p_std = np.std(tree_probs, axis=0)
            oof[va_idx] = 0.5 * p_lr + 0.5 * p_rf
            oof_unc[va_idx] = 0.5 * np.abs(p_lr - p_rf) + 0.5 * p_std

        roc_auc_cv = round(float(roc_auc_score(y_bin, oof)), 3)
        preds_bin = (oof >= 0.5).astype(int)
        f1_cv = round(float(f1_score(y_bin, preds_bin, zero_division=0)), 3)
        accuracy_cv = round(float(accuracy_score(y_bin, preds_bin)), 3)

        n_cal = len(y_bin)
        nonconf = np.sort(np.abs(y - oof) / np.maximum(0.15, oof_unc + 0.15))
        idx_90 = min(n_cal - 1, max(0, int(math.ceil((n_cal + 1) * 0.90)) - 1))
        idx_80 = min(n_cal - 1, max(0, int(math.ceil((n_cal + 1) * 0.80)) - 1))
        conformal_q90 = round(float(nonconf[idx_90]), 3)
        conformal_q80 = round(float(nonconf[idx_80]), 3)

        if n_scaffolds >= 3:
            gkf = GroupKFold(n_splits=min(5, n_scaffolds))
            scaf_oof = np.zeros_like(y)
            for tr_idx, va_idx in gkf.split(X, y_bin, groups):
                if len(set(y_bin[tr_idx].tolist())) < 2:
                    scaf_oof[va_idx] = float(np.mean(y_bin[tr_idx]))
                    continue
                lr_s = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, C=1.0, class_weight="balanced"))
                lr_s.fit(X[tr_idx], y_bin[tr_idx])
                rf_s = RandomForestClassifier(n_estimators=40, max_depth=8, random_state=42, class_weight="balanced", n_jobs=1)
                rf_s.fit(X[tr_idx], y_bin[tr_idx])
                scaf_oof[va_idx] = 0.5 * lr_s.predict_proba(X[va_idx])[:, 1] + 0.5 * rf_s.predict_proba(X[va_idx])[:, 1]
            if len(set(y_bin.tolist())) == 2:
                roc_auc_scaffold_cv = round(float(roc_auc_score(y_bin, scaf_oof)), 3)

        linear_model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, C=1.0, class_weight="balanced"))
        linear_model.fit(X, y_bin)
        rf = RandomForestClassifier(n_estimators=60, max_depth=8, random_state=42, class_weight="balanced", n_jobs=1)
        rf.fit(X, y_bin)
    else:
        n_splits = min(5, len(X))
        oof_unc = np.zeros_like(y)
        if n_splits >= 3:
            kf = KFold(n_splits=n_splits, shuffle=True, random_state=42)
            for tr_idx, va_idx in kf.split(X):
                r_cv = _make_ridge_regressor(eff_fkey).fit(X[tr_idx], y[tr_idx])
                f_cv = RandomForestRegressor(n_estimators=40, max_depth=8, random_state=42, n_jobs=1).fit(
                    X[tr_idx], y[tr_idx]
                )
                pr_va = r_cv.predict(X[va_idx])
                tree_va = np.vstack([t.predict(X[va_idx]) for t in f_cv.estimators_])
                pf_va = np.mean(tree_va, axis=0)
                pfs_va = np.std(tree_va, axis=0)
                oof[va_idx] = 0.5 * pr_va + 0.5 * pf_va
                oof_unc[va_idx] = 0.5 * np.abs(pr_va - pf_va) + 0.5 * pfs_va
            mse = float(np.mean((y - oof) ** 2))
            rmse_cv = round(math.sqrt(mse), 3)
            mae_cv = round(float(mean_absolute_error(y, oof)), 3)
            var = float(np.var(y))
            r2_cv = round(1.0 - mse / var, 3) if var > 1e-8 else 0.0
            sp_r, _ = spearmanr(y, oof)
            spearman_val = round(float(sp_r), 3) if sp_r is not None and math.isfinite(float(sp_r)) else None

            n_cal = len(y)
            nonconf = np.sort(np.abs(y - oof) / np.maximum(0.15, oof_unc + 0.15))
            idx_90 = min(n_cal - 1, max(0, int(math.ceil((n_cal + 1) * 0.90)) - 1))
            idx_80 = min(n_cal - 1, max(0, int(math.ceil((n_cal + 1) * 0.80)) - 1))
            conformal_q90 = round(float(nonconf[idx_90]), 3)
            conformal_q80 = round(float(nonconf[idx_80]), 3)

        if n_scaffolds >= 3:
            gkf = GroupKFold(n_splits=min(5, n_scaffolds))
            scaf_oof = np.zeros_like(y)
            for tr_idx, va_idx in gkf.split(X, y, groups):
                r_s = _make_ridge_regressor(eff_fkey).fit(X[tr_idx], y[tr_idx])
                f_s = RandomForestRegressor(n_estimators=40, max_depth=8, random_state=42, n_jobs=1).fit(
                    X[tr_idx], y[tr_idx]
                )
                scaf_oof[va_idx] = 0.5 * r_s.predict(X[va_idx]) + 0.5 * f_s.predict(X[va_idx])
            s_mse = float(np.mean((y - scaf_oof) ** 2))
            rmse_scaffold_cv = round(math.sqrt(s_mse), 3)
            var = float(np.var(y))
            r2_scaffold_cv = round(1.0 - s_mse / var, 3) if var > 1e-8 else 0.0

        linear_model = _make_ridge_regressor(eff_fkey)
        linear_model.fit(X, y)
        best_ridge_alpha = _extract_ridge_alpha(linear_model)
        rf = RandomForestRegressor(n_estimators=60, max_depth=8, random_state=42, n_jobs=1)
        rf.fit(X, y)

    oof_records: List[Dict[str, Any]] = []
    for i in range(min(400, len(y))):
        obs_v = round(float(y[i]), 3)
        pred_v = round(float(oof[i]), 3)
        res_v = round(obs_v - pred_v, 3)
        oof_records.append(
            {
                "name": train_meta[i]["name"],
                "canonical_smiles": train_meta[i]["canonical_smiles"],
                "observed": obs_v,
                "oof_pred": pred_v,
                "residual": res_v,
                "abs_error": round(abs(res_v), 3),
                "scaffold": str(groups[i]),
            }
        )

    outliers = sorted(oof_records, key=lambda rec: rec["abs_error"], reverse=True)[:6]
    top_features = _extract_top_feature_drivers(rf, eff_fkey, top_k=8)
    target_min = round(float(np.min(y)), 3)
    target_max = round(float(np.max(y)), 3)
    is_pchembl_scale = bool(eff_task == "regression" and target_min >= 1.0 and target_max <= 14.0)

    return {
        "ridge": linear_model,
        "rf": rf,
        "task_type": eff_task,
        "target_units": (target_units or "").strip(),
        "higher_is_better": True if higher_is_better is None else bool(higher_is_better),
        "featurizer_key": eff_fkey,
        "is_pchembl_scale": is_pchembl_scale,
        "target_min": target_min,
        "target_max": target_max,
        "n_scaffolds": n_scaffolds,
        "r2_cv": r2_cv,
        "rmse_cv": rmse_cv,
        "mae_cv": mae_cv,
        "spearman_r": spearman_val,
        "r2_scaffold_cv": r2_scaffold_cv,
        "rmse_scaffold_cv": rmse_scaffold_cv,
        "roc_auc_cv": roc_auc_cv,
        "roc_auc_scaffold_cv": roc_auc_scaffold_cv,
        "f1_cv": f1_cv,
        "accuracy_cv": accuracy_cv,
        "best_ridge_alpha": best_ridge_alpha,
        "conformal_q90": conformal_q90,
        "conformal_q80": conformal_q80,
        "train_fps": train_fps,
        "train_meta": train_meta,
        "oof_records": oof_records,
        "outliers": outliers,
        "top_features": top_features,
        "n_train": len(X),
    }


def _parse_qsar_file_upload(
    raw_file_text: str,
    raw_file_name: str = "",
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
) -> List[Tuple[str, float, str]]:
    """Parse uploaded CSV/TSV/SMI/SDF text into (canonical_smiles, target_float, name) tuples."""
    stream, eff_name, mode = _open_input_text_and_mode(
        None,
        filename=raw_file_name or "qsar_upload.csv",
        raw_text=raw_file_text,
    )
    rows_out: List[Tuple[str, float, str]] = []
    if mode == "sdf":
        records = list(_iter_sdf_records(stream))
        if not records:
            return []
        cols = list(dict.fromkeys(k for r in records[:25] for k in r.keys()))
        sample_dicts = [{c: str(r.get(c, "")) for c in cols} for r in records[:15]]
        inferred = _infer_columns_and_kind(cols, sample_dicts)
        s_col = smiles_col or inferred["suggested_smiles_col"] or "smiles"
        n_col = name_col if name_col != "" else inferred["suggested_name_col"]
        t_col = target_col if target_col != "" else inferred["suggested_target_col"]
        if not t_col:
            raise ValueError("Could not detect target property column in uploaded SDF. Specify Target Column.")
        for idx, rec in enumerate(records, start=1):
            smi = str(rec.get(s_col, "")).strip()
            tval = _parse_target_number(str(rec.get(t_col, "")))
            if not smi or tval is None:
                continue
            try:
                _, canon, _, _ = standardize_smiles(smi)
            except Exception:
                continue
            nm = str(rec.get(n_col, "")).strip() if n_col else f"SDF-{idx}"
            rows_out.append((canon, float(tval), nm or f"SDF-{idx}"))
        return rows_out

    lines = [ln for ln in stream.read().splitlines() if ln.strip()]
    if not lines:
        return []
    delim, cols, skip_n = _analyze_tabular_header(lines[:25], filename=eff_name)
    col_to_idx = {c: i for i, c in enumerate(cols)}
    sample_dicts: List[Dict[str, str]] = []
    for ln in lines[skip_n:skip_n + 15]:
        parts = _split_row(ln, delim)
        sample_dicts.append({c: (parts[i].strip() if i < len(parts) else "") for i, c in enumerate(cols)})
    inferred = _infer_columns_and_kind(cols, sample_dicts)
    s_col = smiles_col if smiles_col in col_to_idx else inferred["suggested_smiles_col"]
    n_col = name_col if name_col in col_to_idx else (inferred["suggested_name_col"] if name_col == "" else "")
    t_col = target_col if target_col in col_to_idx else (inferred["suggested_target_col"] if target_col == "" else "")
    if not s_col or s_col not in col_to_idx:
        raise ValueError("Could not identify SMILES column in uploaded QSAR file.")
    if not t_col or t_col not in col_to_idx:
        raise ValueError("Could not identify Target column in uploaded QSAR file. Select Target Column manually.")

    s_i = col_to_idx[s_col]
    n_i = col_to_idx[n_col] if n_col and n_col in col_to_idx else -1
    t_i = col_to_idx[t_col]

    for idx, ln in enumerate(lines[skip_n:], start=1):
        parts = _split_row(ln, delim)
        if s_i >= len(parts) or t_i >= len(parts):
            continue
        raw_smi = parts[s_i].strip()
        tval = _parse_target_number(parts[t_i])
        if not raw_smi or tval is None:
            continue
        try:
            _, canon, _, _ = standardize_smiles(raw_smi)
        except Exception:
            continue
        nm = parts[n_i].strip() if 0 <= n_i < len(parts) and parts[n_i].strip() else f"Row-{idx}"
        rows_out.append((canon, float(tval), nm))
    return rows_out


def _qsar_row_to_summary(row: sqlite3.Row) -> Dict[str, Any]:
    raw_meta = {}
    if "metadata_json" in row.keys() and row["metadata_json"]:
        try:
            raw_meta = json.loads(row["metadata_json"])
        except Exception:
            raw_meta = {}
    eff_fkey = str(row["featurizer_key"] or "morgan_physchem") if "featurizer_key" in row.keys() else "morgan_physchem"
    return {
        "id": int(row["id"]),
        "name": str(row["name"]),
        "target_name": str(row["target_name"] or ""),
        "domain_profile": str(row["domain_profile"] or "agro_herbicide"),
        "source_summary": str(row["source_summary"] or ""),
        "n_train": int(row["n_train"]),
        "r2_cv": row["r2_cv"],
        "rmse_cv": row["rmse_cv"],
        "featurizer_key": eff_fkey,
        "task_type": str(raw_meta.get("task_type") or "regression"),
        "target_units": str(raw_meta.get("target_units") or ""),
        "higher_is_better": bool(raw_meta.get("higher_is_better", True)),
        "n_scaffolds": raw_meta.get("n_scaffolds"),
        "r2_scaffold_cv": raw_meta.get("r2_scaffold_cv"),
        "rmse_scaffold_cv": raw_meta.get("rmse_scaffold_cv"),
        "mae_cv": raw_meta.get("mae_cv"),
        "spearman_r": raw_meta.get("spearman_r"),
        "roc_auc_cv": raw_meta.get("roc_auc_cv"),
        "roc_auc_scaffold_cv": raw_meta.get("roc_auc_scaffold_cv"),
        "f1_cv": raw_meta.get("f1_cv"),
        "accuracy_cv": raw_meta.get("accuracy_cv"),
        "best_ridge_alpha": raw_meta.get("best_ridge_alpha"),
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


def train_local_qsar(
    conn: sqlite3.Connection,
    *,
    name: str,
    target_name: str = "",
    domain_profile: str = "agro_herbicide",
    doc2mol_extraction_ids: Optional[List[int]] = None,
    project_id: Optional[int] = None,
    custom_dataset_id: Optional[int] = None,
    labeled_text: str = "",
    featurizer_key: str = "morgan_physchem",
    task_type: str = "auto",
    target_units: str = "",
    higher_is_better: Optional[bool] = None,
    raw_file_text: str = "",
    raw_file_name: str = "",
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
) -> Dict[str, Any]:
    """Train a local QSAR regressor/classifier (RidgeCV/LogReg + RandomForest + Conformal CI + Scaffold CV)."""
    clean_name = (name or "").strip()
    if not clean_name:
        raise ValueError("Provide a QSAR model name.")

    eff_fkey = (featurizer_key or "morgan_physchem").strip()
    eff_higher = _infer_higher_is_better(target_name, target_units, higher_is_better)
    pairs_by_smiles: Dict[str, float] = {}
    names_by_smiles: Dict[str, str] = {}
    sources: List[str] = []

    if custom_dataset_id is not None:
        ds_rec, ds_pairs = load_labeled_pairs_from_custom_dataset(conn, int(custom_dataset_id), max_rows=2000)
        ds_tag = f"{ds_rec['name']} ({ds_rec['doi']})" if ds_rec.get("doi") else ds_rec["name"]
        sources.append(ds_tag)
        for p in ds_pairs:
            pairs_by_smiles[p["canonical_smiles"]] = float(p["target"])
            if p.get("name"):
                names_by_smiles[p["canonical_smiles"]] = str(p["name"])

    if (raw_file_text or "").strip():
        parsed_rows = _parse_qsar_file_upload(
            raw_file_text,
            raw_file_name=raw_file_name,
            smiles_col=smiles_col,
            name_col=name_col,
            target_col=target_col,
        )
        if parsed_rows:
            sources.append(f"Uploaded File ({raw_file_name or 'tabular'})")
        for canon, val, nm in parsed_rows:
            pairs_by_smiles[canon] = val
            if nm:
                names_by_smiles[canon] = nm

    for ext_id in doc2mol_extraction_ids or []:
        ext = get_doc2mol_extraction(conn, int(ext_id))
        if not ext:
            continue
        sources.append(f"Doc2Mol #{ext_id}")
        for c in ext.get("compounds") or []:
            p = c.get("pchembl_est")
            if p is None:
                p = parse_pchembl_from_assay(c.get("assay_value", ""), c.get("assay_units", ""), c.get("assay_type", ""))
            if p is not None and c.get("canonical_smiles"):
                pairs_by_smiles[c["canonical_smiles"]] = float(p)
                if c.get("name"):
                    names_by_smiles[c["canonical_smiles"]] = str(c["name"])

    if project_id is not None:
        rows = conn.execute(
            "SELECT name, canonical_smiles, experimental_json FROM mollab_compounds WHERE project_id = ?",
            (int(project_id),),
        ).fetchall()
        if rows:
            sources.append(f"Project #{project_id}")
        for r in rows:
            try:
                exp = json.loads(r["experimental_json"] or "{}")
            except Exception:
                exp = {}
            p_val: Optional[float] = None
            for k in ("pchembl", "pChEMBL", "pic50", "pIC50"):
                if k in exp and exp[k] is not None:
                    p_val = parse_pchembl_from_assay(str(exp[k]), "pchembl", "pchembl")
                    break
            if p_val is None:
                for k in ("ic50_nm", "ic50", "ki_nm", "ec50_nm"):
                    if k in exp and exp[k]:
                        p_val = parse_pchembl_from_assay(str(exp[k]), "nM" if "nm" in k else "")
                        if p_val is not None:
                            break
            if p_val is not None:
                pairs_by_smiles[r["canonical_smiles"]] = p_val
                if r["name"]:
                    names_by_smiles[r["canonical_smiles"]] = str(r["name"])

    if (labeled_text or "").strip():
        sources.append("Pasted Assay Rows")
        for idx_ln, ln in enumerate(labeled_text.strip().splitlines(), start=1):
            clean_ln = ln.strip()
            if not clean_ln:
                continue
            parts = [p.strip() for p in clean_ln.replace("\t", ",").split(",") if p.strip()]
            if len(parts) < 2:
                parts = clean_ln.split()
            if len(parts) < 2:
                continue
            p_num = _parse_target_number(parts[1])
            if p_num is None:
                # Skip possible header row like `smiles,target,name`
                continue
            try:
                _, canon, _, _ = standardize_smiles(parts[0])
            except Exception:
                continue
            pairs_by_smiles[canon] = round(float(p_num), 4)
            if len(parts) >= 3 and parts[2]:
                names_by_smiles[canon] = str(parts[2])
            elif canon not in names_by_smiles:
                names_by_smiles[canon] = f"Train-{idx_ln}"

    training_pairs = [
        {"canonical_smiles": s, "pchembl": round(v, 4), "name": names_by_smiles.get(s, s[:20])}
        for s, v in pairs_by_smiles.items()
    ]
    if len(training_pairs) < 6:
        raise ValueError(
            f"Need at least 6 valid SMILES + target compounds to train a QSAR model (found {len(training_pairs)})."
        )

    bundle = _fit_qsar_bundle(
        conn,
        training_pairs,
        featurizer_key=eff_fkey,
        task_type=task_type,
        target_units=target_units,
        higher_is_better=eff_higher,
    )
    now = datetime.now(timezone.utc).isoformat()
    dom = normalize_domain_profile(domain_profile)
    src_summary = ", ".join(sources) if sources else "Manual Dataset"

    persisted_meta = {
        "task_type": bundle["task_type"],
        "target_units": bundle["target_units"],
        "higher_is_better": bundle["higher_is_better"],
        "is_pchembl_scale": bundle["is_pchembl_scale"],
        "target_min": bundle["target_min"],
        "target_max": bundle["target_max"],
        "n_scaffolds": bundle["n_scaffolds"],
        "r2_scaffold_cv": bundle["r2_scaffold_cv"],
        "rmse_scaffold_cv": bundle["rmse_scaffold_cv"],
        "mae_cv": bundle["mae_cv"],
        "spearman_r": bundle["spearman_r"],
        "roc_auc_cv": bundle["roc_auc_cv"],
        "roc_auc_scaffold_cv": bundle["roc_auc_scaffold_cv"],
        "f1_cv": bundle["f1_cv"],
        "accuracy_cv": bundle["accuracy_cv"],
        "best_ridge_alpha": bundle["best_ridge_alpha"],
        "oof_records": bundle["oof_records"],
        "outliers": bundle["outliers"],
        "top_features": bundle["top_features"],
    }
    stored_r2 = bundle["r2_cv"] if bundle["task_type"] == "regression" else bundle["roc_auc_cv"]

    cur = conn.execute(
        """
        INSERT INTO mollab_qsar_models (
            name, target_name, domain_profile, source_summary,
            n_train, r2_cv, rmse_cv, training_data_json, featurizer_key, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            clean_name,
            (target_name or "").strip(),
            dom,
            src_summary,
            bundle["n_train"],
            stored_r2,
            bundle["rmse_cv"],
            json.dumps(training_pairs),
            eff_fkey,
            json.dumps(persisted_meta),
            now,
            now,
        ),
    )
    conn.commit()
    model_id = int(cur.lastrowid)
    with _QSAR_LOCK:
        _put_qsar_cache((model_id, now), bundle)

    row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (model_id,)).fetchone()
    return _qsar_row_to_summary(row)


def list_qsar_models(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, name, target_name, domain_profile, source_summary,
               n_train, r2_cv, rmse_cv, featurizer_key, metadata_json, created_at, updated_at
        FROM mollab_qsar_models
        ORDER BY updated_at DESC, id DESC
        LIMIT 40
        """
    ).fetchall()
    return [_qsar_row_to_summary(r) for r in rows]


def delete_qsar_model(conn: sqlite3.Connection, model_id: int) -> bool:
    cur = conn.execute("DELETE FROM mollab_qsar_models WHERE id = ?", (int(model_id),))
    conn.commit()
    with _QSAR_LOCK:
        for k in [key for key in _QSAR_CACHE if key[0] == int(model_id)]:
            _QSAR_CACHE.pop(k, None)
    return cur.rowcount > 0


def _ensure_qsar_bundle(conn: sqlite3.Connection, row: sqlite3.Row) -> Dict[str, Any]:
    eff_fkey = str(row["featurizer_key"] or "morgan_physchem") if "featurizer_key" in row.keys() else "morgan_physchem"
    raw_meta = {}
    if "metadata_json" in row.keys() and row["metadata_json"]:
        try:
            raw_meta = json.loads(row["metadata_json"])
        except Exception:
            raw_meta = {}

    cache_key = (int(row["id"]), str(row["updated_at"]))
    with _QSAR_LOCK:
        bundle = _QSAR_CACHE.get(cache_key)
    if bundle is None:
        training_pairs = json.loads(row["training_data_json"])
        bundle = _fit_qsar_bundle(
            conn,
            training_pairs,
            featurizer_key=eff_fkey,
            task_type=str(raw_meta.get("task_type") or "auto"),
            target_units=str(raw_meta.get("target_units") or ""),
            higher_is_better=raw_meta.get("higher_is_better"),
        )
        with _QSAR_LOCK:
            _put_qsar_cache(cache_key, bundle)
    return bundle


def get_qsar_model_detail(conn: sqlite3.Connection, model_id: int) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(model_id),)).fetchone()
    if not row:
        raise KeyError(f"QSAR model #{model_id} not found.")
    summary = _qsar_row_to_summary(row)
    raw_meta = {}
    if "metadata_json" in row.keys() and row["metadata_json"]:
        try:
            raw_meta = json.loads(row["metadata_json"])
        except Exception:
            raw_meta = {}

    if not raw_meta.get("oof_records"):
        bundle = _ensure_qsar_bundle(conn, row)
        summary.update(
            {
                "task_type": bundle["task_type"],
                "target_units": bundle["target_units"],
                "higher_is_better": bundle["higher_is_better"],
                "n_scaffolds": bundle["n_scaffolds"],
                "r2_scaffold_cv": bundle["r2_scaffold_cv"],
                "rmse_scaffold_cv": bundle["rmse_scaffold_cv"],
                "mae_cv": bundle["mae_cv"],
                "spearman_r": bundle["spearman_r"],
                "roc_auc_cv": bundle["roc_auc_cv"],
                "roc_auc_scaffold_cv": bundle["roc_auc_scaffold_cv"],
                "f1_cv": bundle["f1_cv"],
                "accuracy_cv": bundle["accuracy_cv"],
                "best_ridge_alpha": bundle["best_ridge_alpha"],
            }
        )
        raw_meta = bundle

    return {
        **summary,
        "target_min": raw_meta.get("target_min"),
        "target_max": raw_meta.get("target_max"),
        "oof_records": raw_meta.get("oof_records") or [],
        "outliers": raw_meta.get("outliers") or [],
        "top_features": raw_meta.get("top_features") or [],
    }


def predict_with_qsar(
    conn: sqlite3.Connection,
    model_id: int,
    smiles_list: List[str],
) -> Dict[str, Dict[str, Any]]:
    """Predict target score/probability, 90% split-conformal prediction intervals, and Applicability Domain."""
    row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(model_id),)).fetchone()
    if not row:
        raise KeyError(f"QSAR model #{model_id} not found.")

    bundle = _ensure_qsar_bundle(conn, row)
    eff_fkey = bundle["featurizer_key"]
    eff_task = bundle.get("task_type", "regression")
    linear_model = bundle["ridge"]
    rf = bundle["rf"]
    q90 = float(bundle.get("conformal_q90") or 0.65)
    is_pchembl_scale = bool(bundle.get("is_pchembl_scale", True))
    train_fps: List[Any] = bundle.get("train_fps") or []
    train_meta: List[Dict[str, Any]] = bundle.get("train_meta") or []
    preds: Dict[str, Dict[str, Any]] = {}

    X, valid_indices = featurize_smiles_batch(conn, eff_fkey, smiles_list)
    if not valid_indices:
        return preds

    valid_smiles: List[str] = []
    valid_fps: List[Optional[Any]] = []
    for idx in valid_indices:
        smi = smiles_list[idx]
        valid_smiles.append(smi)
        mol = Chem.MolFromSmiles(smi)
        if mol is not None:
            qfp, _ = compute_morgan_and_maccs(mol)
            valid_fps.append(qfp)
        else:
            valid_fps.append(None)

    if eff_task == "classification":
        p_lin = linear_model.predict_proba(X)[:, 1]
        tree_preds = np.vstack([t.predict_proba(X)[:, 1] for t in rf.estimators_])
    else:
        p_lin = linear_model.predict(X)
        tree_preds = np.vstack([t.predict(X) for t in rf.estimators_])

    p_rf = np.mean(tree_preds, axis=0)
    p_rf_std = np.std(tree_preds, axis=0)

    for idx, smi in enumerate(valid_smiles):
        ens = 0.5 * float(p_lin[idx]) + 0.5 * float(p_rf[idx])
        unc = 0.5 * abs(float(p_lin[idx]) - float(p_rf[idx])) + 0.5 * float(p_rf_std[idx])

        max_sim = 0.0
        nearest_meta: Optional[Dict[str, Any]] = None
        qfp = valid_fps[idx]
        if qfp is not None and train_fps:
            sims = DataStructs.BulkTanimotoSimilarity(qfp, train_fps)
            if sims:
                best_j = int(np.argmax(sims))
                max_sim = round(float(sims[best_j]), 3)
                if best_j < len(train_meta):
                    nearest_meta = train_meta[best_j]

        if max_sim >= 0.45:
            ad_status = "In-Domain"
        elif max_sim >= 0.30:
            ad_status = "Borderline"
        else:
            ad_status = "Out-of-Domain"

        ad_scale = 1.0 if ad_status == "In-Domain" else 1.25 if ad_status == "Borderline" else 1.65
        hw = round(max(0.05 if eff_task == "classification" else 0.15, q90 * max(0.15, unc + 0.15) * ad_scale), 3 if eff_task == "classification" else 2)
        if eff_task == "classification":
            ens = max(0.0, min(1.0, ens))
            ci_low = round(max(0.0, ens - hw), 3)
            ci_high = round(min(1.0, ens + hw), 3)
            pred_val = round(ens, 3)
            pred_label = "Positive (1)" if ens >= 0.5 else "Negative (0)"
        elif is_pchembl_scale:
            ci_low = round(max(1.0, ens - hw), 2)
            ci_high = round(min(14.0, ens + hw), 2)
            pred_val = round(ens, 2)
            pred_label = None
        else:
            ci_low = round(ens - hw, 2)
            ci_high = round(ens + hw, 2)
            pred_val = round(ens, 2)
            pred_label = None

        preds[smi] = {
            "predicted_pchembl": pred_val,
            "predicted_value": pred_val,
            "predicted_label": pred_label,
            "uncertainty": round(unc, 3 if eff_task == "classification" else 2),
            "conformal_half_width": hw,
            "ci_low": ci_low,
            "ci_high": ci_high,
            "qsar_train_sim": max_sim,
            "qsar_ad_status": ad_status,
            "nearest_train_name": nearest_meta["name"] if nearest_meta else None,
            "nearest_train_smiles": nearest_meta["canonical_smiles"] if nearest_meta else None,
            "nearest_train_observed": nearest_meta["observed"] if nearest_meta else None,
        }
    return preds


def predict_qsar_endpoint_batch(
    conn: sqlite3.Connection,
    model_id: int,
    items: List[Dict[str, str]],
    *,
    render_svg: bool = True,
) -> Dict[str, Any]:
    """Score a batch of SMILES against any saved QSAR model with 90% CI & nearest-neighbor attribution."""
    row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(model_id),)).fetchone()
    if not row:
        raise KeyError(f"QSAR model #{model_id} not found.")
    summary = _qsar_row_to_summary(row)

    parsed: List[Dict[str, Any]] = []
    errors: List[str] = []
    canon_list: List[str] = []
    for idx, item in enumerate(items[:200], start=1):
        raw_smi = str(item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        try:
            mol, canon, inchi, _ = standardize_smiles(raw_smi)
        except Exception as exc:
            errors.append(f"Row {idx}: {exc}")
            continue
        nm = str(item.get("name") or "").strip() or f"Query-{idx}"
        parsed.append({"name": nm, "canonical_smiles": canon, "inchikey": inchi, "mol": mol})
        canon_list.append(canon)

    if not parsed:
        raise ValueError(errors[0] if errors else "No valid SMILES supplied.")

    pred_map = predict_with_qsar(conn, int(model_id), canon_list)
    rows_out: List[Dict[str, Any]] = []
    for idx, p in enumerate(parsed):
        canon = p["canonical_smiles"]
        q = pred_map.get(canon) or {}
        svg = _mol_to_svg(p["mol"], width=220, height=135) if (render_svg and idx < 24) else ""
        rows_out.append(
            {
                "name": p["name"],
                "canonical_smiles": canon,
                "inchikey": p["inchikey"],
                "svg": svg,
                "predicted_value": float(q.get("predicted_value", 0.0)),
                "predicted_label": q.get("predicted_label"),
                "uncertainty": float(q.get("uncertainty", 0.0)),
                "ci_low": float(q.get("ci_low", 0.0)),
                "ci_high": float(q.get("ci_high", 0.0)),
                "qsar_train_sim": float(q.get("qsar_train_sim", 0.0)),
                "qsar_ad_status": str(q.get("qsar_ad_status") or "Out-of-Domain"),
                "nearest_train_name": q.get("nearest_train_name"),
                "nearest_train_smiles": q.get("nearest_train_smiles"),
                "nearest_train_observed": q.get("nearest_train_observed"),
            }
        )

    return {"model": summary, "predictions": rows_out, "errors": errors}


def analyze_qsar_activity_cliffs(
    conn: sqlite3.Connection,
    model_id: int,
    cliff_threshold: float = 0.8,
) -> Dict[str, Any]:
    """Mine MMP R-group potency transforms and steepest activity cliffs from a trained QSAR series."""
    row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(model_id),)).fetchone()
    if not row:
        raise KeyError(f"QSAR model #{model_id} not found.")
    training_pairs = json.loads(row["training_data_json"] or "[]")
    mined = discover_activity_cliff_mmps(training_pairs, cliff_threshold=cliff_threshold)
    return {
        "model_id": int(row["id"]),
        "model_name": str(row["name"]),
        "target_name": str(row["target_name"] or ""),
        "n_train": int(row["n_train"]),
        "r2_cv": row["r2_cv"],
        "rmse_cv": row["rmse_cv"],
        "cliff_threshold": float(cliff_threshold),
        "transforms": mined["transforms"],
        "activity_cliffs": mined["activity_cliffs"],
    }

