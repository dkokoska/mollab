import hashlib
import hmac
import math
import os
import pickle
import secrets
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import Descriptors, MACCSkeys, rdMolDescriptors
from rdkit.Chem.Pharm2D import Generate as Pharm2DGenerate
from rdkit.Chem.Pharm2D import Gobbi_Pharm2D
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold

from . import db as mollab_db
from .chem import compute_morgan_and_maccs, standardize_smiles
from .db import load_cache, save_cache
from .discovery import compute_usrcat_vector, usrcat_similarity
from .moa_datasets import (
    CHEMBL_MOA_TARGET_HINTS,
    predict_moa_for_smiles,
)

_ML_LOCK = threading.Lock()
_ML_BUNDLE_CACHE: Dict[str, Tuple[Tuple[int, int, str], Dict[str, Any]]] = {}
_BUNDLE_MAGIC = b"MLHMAC1\x00"
_BUNDLE_SIG_LEN = 32


def _get_or_create_bundle_hmac_key() -> bytes:
    mollab_db.MOLLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)
    key_path = mollab_db.MOLLAB_DATA_DIR / ".moa_cache_hmac.key"
    if key_path.is_file():
        data = key_path.read_bytes()
        if len(data) >= 32:
            return data
    new_key = secrets.token_bytes(32)
    tmp = key_path.with_suffix(".tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, new_key)
    finally:
        os.close(fd)
    tmp.replace(key_path)
    return new_key


def _serialize_signed_bundle(obj: Dict[str, Any]) -> bytes:
    key = _get_or_create_bundle_hmac_key()
    payload = pickle.dumps(obj, protocol=pickle.HIGHEST_PROTOCOL)
    mac = hmac.new(key, payload, hashlib.sha256).digest()
    return _BUNDLE_MAGIC + mac + payload


def _deserialize_verified_bundle(raw: bytes) -> Optional[Dict[str, Any]]:
    header_len = len(_BUNDLE_MAGIC) + _BUNDLE_SIG_LEN
    if len(raw) <= header_len or raw[: len(_BUNDLE_MAGIC)] != _BUNDLE_MAGIC:
        return None
    sig = raw[len(_BUNDLE_MAGIC) : header_len]
    payload = raw[header_len:]
    key = _get_or_create_bundle_hmac_key()
    expected = hmac.new(key, payload, hashlib.sha256).digest()
    if not hmac.compare_digest(sig, expected):
        return None
    obj = pickle.loads(payload)
    return obj if isinstance(obj, dict) else None

_USRCAT_REF_LOCK = threading.Lock()
_USRCAT_REF_CACHE: Dict[str, Tuple[Tuple[int, int, str], List[Dict[str, Any]]]] = {}


def _moa_table_signature(conn: sqlite3.Connection) -> Tuple[int, int, str]:
    row = conn.execute(
        "SELECT COUNT(*) AS cnt, COALESCE(MAX(id), 0) AS max_id FROM mollab_agro_moa WHERE length(canonical_smiles) > 0"
    ).fetchone()
    sync_r = conn.execute(
        "SELECT synced_at FROM mollab_dataset_syncs WHERE dataset_key = 'agro_moa'"
    ).fetchone()
    return (
        int(row["cnt"]) if row else 0,
        int(row["max_id"]) if row else 0,
        str(sync_r["synced_at"]) if sync_r and sync_r["synced_at"] else "",
    )


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(val)))


def _featurize_moa_mol(mol: Chem.Mol) -> np.ndarray:
    """1024 folded Morgan-2 + 167 MACCS + 8 normalized physicochemical descriptors = 1199 dims."""
    morgan_fp, maccs_fp = compute_morgan_and_maccs(mol)
    m_arr = np.zeros((morgan_fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(morgan_fp, m_arr)
    folded_morgan = np.maximum(m_arr[:1024], m_arr[1024:])

    mac_arr = np.zeros((maccs_fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(maccs_fp, mac_arr)

    physchem = np.array(
        [
            float(Descriptors.MolWt(mol)) / 500.0,
            float(Descriptors.MolLogP(mol)) / 5.0,
            float(rdMolDescriptors.CalcTPSA(mol)) / 140.0,
            float(Descriptors.NumHDonors(mol)) / 5.0,
            float(Descriptors.NumHAcceptors(mol)) / 10.0,
            float(Descriptors.NumRotatableBonds(mol)) / 10.0,
            float(rdMolDescriptors.CalcNumAromaticRings(mol)) / 4.0,
            float(rdMolDescriptors.CalcFractionCSP3(mol)),
        ],
        dtype=np.float32,
    )
    return np.concatenate([folded_morgan, mac_arr, physchem])


def _gobbi_pharm_bits(mol: Chem.Mol) -> List[int]:
    try:
        fp = Pharm2DGenerate.Gen2DFingerprint(mol, Gobbi_Pharm2D.factory)
        return [int(b) for b in fp.GetOnBits()]
    except Exception:
        return []


def _bit_set_tanimoto(bits_a: Set[int], bits_b: Set[int]) -> float:
    if not bits_a and not bits_b:
        return 0.0
    union = len(bits_a | bits_b)
    if union == 0:
        return 0.0
    return float(len(bits_a & bits_b)) / float(union)


def _train_moa_ml_bundle(conn: sqlite3.Connection) -> Dict[str, Any]:
    rows = conn.execute(
        """
        SELECT id, system, group_code, moa_label, resistance_risk, canonical_smiles
        FROM mollab_agro_moa
        WHERE length(canonical_smiles) > 0
        ORDER BY id ASC
        """
    ).fetchall()

    by_class: Dict[str, List[Tuple[str, str, str, str]]] = {}
    class_meta: Dict[str, Dict[str, str]] = {}

    for r in rows:
        code_display = f"{r['system']} {r['group_code']}"
        smi = str(r["canonical_smiles"] or "").strip()
        if not smi:
            continue
        by_class.setdefault(code_display, []).append(
            (r["system"], r["group_code"], r["moa_label"] or "", r["resistance_risk"] or "")
        )
        if code_display not in class_meta:
            class_meta[code_display] = {
                "system": str(r["system"]),
                "group_code": str(r["group_code"]),
                "code_display": code_display,
                "moa_label": str(r["moa_label"] or ""),
                "resistance_risk": str(r["resistance_risk"] or ""),
            }
        elif len(str(r["moa_label"] or "")) > len(class_meta[code_display]["moa_label"]):
            class_meta[code_display]["moa_label"] = str(r["moa_label"] or "")

    eligible_classes = sorted([c for c, items in by_class.items() if len(items) >= 3])
    if len(eligible_classes) < 2:
        return {
            "ml_available": False,
            "reason": "Need at least 2 HRAC/FRAC/IRAC MoA classes with >= 3 structure-linked actives.",
            "classes_count": len(eligible_classes),
            "trained_actives": sum(len(by_class[c]) for c in eligible_classes),
        }

    eligible_set = set(eligible_classes)
    class_to_idx = {c: i for i, c in enumerate(eligible_classes)}

    xs: List[np.ndarray] = []
    ys: List[int] = []
    for r in rows:
        code_display = f"{r['system']} {r['group_code']}"
        if code_display not in eligible_set:
            continue
        mol = Chem.MolFromSmiles(str(r["canonical_smiles"] or ""))
        if mol is None:
            continue
        xs.append(_featurize_moa_mol(mol))
        ys.append(class_to_idx[code_display])

    if len(xs) < 6 or len(set(ys)) < 2:
        return {
            "ml_available": False,
            "reason": "Insufficient valid molecular features to fit multi-class MoA classifier.",
            "classes_count": len(set(ys)),
            "trained_actives": len(xs),
        }

    X = np.vstack(xs)
    y = np.asarray(ys, dtype=np.int32)

    lr = LogisticRegression(C=2.0, max_iter=500, class_weight="balanced", random_state=42)
    rf = RandomForestClassifier(
        n_estimators=120,
        max_depth=14,
        class_weight="balanced",
        random_state=42,
        n_jobs=1,
    )

    cv_macro_f1: Optional[float] = None
    cv_accuracy: Optional[float] = None
    min_per_cls = int(min(np.bincount(y)))
    n_splits = min(3, min_per_cls)
    if n_splits >= 2 and len(xs) >= 12:
        try:
            skf = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
            oof_probs = np.zeros((len(y), len(eligible_classes)), dtype=np.float32)
            for tr_idx, va_idx in skf.split(X, y):
                lr_cv = LogisticRegression(C=2.0, max_iter=400, class_weight="balanced", random_state=42)
                rf_cv = RandomForestClassifier(
                    n_estimators=60, max_depth=14, class_weight="balanced", random_state=42, n_jobs=1
                )
                lr_cv.fit(X[tr_idx], y[tr_idx])
                rf_cv.fit(X[tr_idx], y[tr_idx])
                oof_probs[va_idx] = 0.6 * lr_cv.predict_proba(X[va_idx]) + 0.4 * rf_cv.predict_proba(X[va_idx])
            y_pred = np.argmax(oof_probs, axis=1)
            cv_macro_f1 = round(float(f1_score(y, y_pred, average="macro", zero_division=0)), 3)
            cv_accuracy = round(float(accuracy_score(y, y_pred)), 3)
        except Exception:
            cv_macro_f1 = None
            cv_accuracy = None

    lr.fit(X, y)
    rf.fit(X, y)

    # Class centroids for distance / OOD telemetry
    centroids: Dict[str, np.ndarray] = {}
    for cls_name, idx_c in class_to_idx.items():
        mask = y == idx_c
        if np.any(mask):
            centroids[cls_name] = np.mean(X[mask], axis=0)

    return {
        "ml_available": True,
        "classes": eligible_classes,
        "class_meta": class_meta,
        "lr": lr,
        "rf": rf,
        "centroids": centroids,
        "cv_macro_f1": cv_macro_f1,
        "cv_accuracy": cv_accuracy,
        "classes_count": len(eligible_classes),
        "trained_actives": int(len(X)),
    }


def _get_or_train_moa_bundle(conn: sqlite3.Connection, force: bool = False) -> Dict[str, Any]:
    db_row = conn.execute("PRAGMA database_list").fetchone()
    db_key = str(db_row[2] or ":memory:")
    sig = _moa_table_signature(conn)

    if not force:
        with _ML_LOCK:
            cached = _ML_BUNDLE_CACHE.get(db_key)
            if cached is not None and cached[0] == sig:
                return cached[1]

    # Persist to disk only when using the main file DB (skip :memory:/temp test DBs to keep clean isolation)
    bundle_file = None
    if db_key and db_key != ":memory:":
        try:
            mollab_db.MOLLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)
            bundle_file = mollab_db.MOLLAB_DATA_DIR / "moa_ml_bundle_v1.pkl"
        except Exception:
            bundle_file = None

    if not force and bundle_file is not None and bundle_file.exists():
        try:
            disk_obj = _deserialize_verified_bundle(bundle_file.read_bytes())
            if isinstance(disk_obj, dict) and disk_obj.get("sig") == sig and disk_obj.get("db_key") == db_key:
                bundle = disk_obj["bundle"]
                with _ML_LOCK:
                    _ML_BUNDLE_CACHE[db_key] = (sig, bundle)
                return bundle
        except Exception:
            pass

    bundle = _train_moa_ml_bundle(conn)
    with _ML_LOCK:
        _ML_BUNDLE_CACHE[db_key] = (sig, bundle)

    if bundle_file is not None and bundle.get("ml_available"):
        try:
            signed_bytes = _serialize_signed_bundle({"sig": sig, "db_key": db_key, "bundle": bundle})
            tmp_path = bundle_file.with_suffix(".tmp")
            fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            try:
                os.write(fd, signed_bytes)
            finally:
                os.close(fd)
            tmp_path.replace(bundle_file)
        except Exception:
            pass

    return bundle


def _load_or_build_3d_moa_refs(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    db_row = conn.execute("PRAGMA database_list").fetchone()
    db_key = str(db_row[2] or ":memory:")
    sig = _moa_table_signature(conn)

    with _USRCAT_REF_LOCK:
        cached = _USRCAT_REF_CACHE.get(db_key)
        if cached is not None and cached[0] == sig:
            return cached[1]

    cache_key = f"moa_usrcat_ref_index:v1:{sig[0]}:{sig[1]}"
    stored = load_cache(conn, cache_key, ttl_seconds=604800)
    if isinstance(stored, list) and stored:
        with _USRCAT_REF_LOCK:
            _USRCAT_REF_CACHE[db_key] = (sig, stored)
        return stored

    rows = conn.execute(
        """
        SELECT system, group_code, moa_label, chemical_class, active_name,
               resistance_risk, canonical_smiles
        FROM mollab_agro_moa
        WHERE length(canonical_smiles) > 0
        ORDER BY id ASC
        """
    ).fetchall()

    # Select up to 3 diverse representative actives per MoA class (max ~125 total for fast latency)
    picked_per_group: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
    hint_groups = set(CHEMBL_MOA_TARGET_HINTS.keys())

    # Sort rows so curated hint groups appear first
    sorted_rows = sorted(
        rows,
        key=lambda r: (0 if (r["system"], r["group_code"]) in hint_groups else 1, str(r["system"]), str(r["group_code"])),
    )
    refs: List[Dict[str, Any]] = []
    seen_smiles: Set[str] = set()

    for r in sorted_rows:
        if len(refs) >= 125:
            break
        key = (str(r["system"]), str(r["group_code"]))
        bucket = picked_per_group.setdefault(key, [])
        if len(bucket) >= 3:
            continue
        smi = str(r["canonical_smiles"] or "").strip()
        if not smi or smi in seen_smiles:
            continue
        mol = Chem.MolFromSmiles(smi)
        if mol is None or mol.GetNumHeavyAtoms() > 55:
            continue
        vec = compute_usrcat_vector(smi)
        if vec is None:
            continue
        pharm_bits = _gobbi_pharm_bits(mol)
        entry = {
            "system": str(r["system"]),
            "group_code": str(r["group_code"]),
            "code_display": f"{r['system']} {r['group_code']}",
            "moa_label": str(r["moa_label"] or ""),
            "chemical_class": str(r["chemical_class"] or ""),
            "active_name": str(r["active_name"] or ""),
            "resistance_risk": str(r["resistance_risk"] or ""),
            "canonical_smiles": smi,
            "usrcat": [round(float(v), 5) for v in vec],
            "pharm_bits": pharm_bits,
        }
        seen_smiles.add(smi)
        bucket.append(entry)
        refs.append(entry)

    if refs:
        save_cache(conn, cache_key, refs)

    with _USRCAT_REF_LOCK:
        _USRCAT_REF_CACHE[db_key] = (sig, refs)
    return refs


def predict_moa_deep(
    conn: sqlite3.Connection,
    smiles: str,
    top_k: int = 5,
    include_3d: bool = True,
    force: bool = False,
) -> Dict[str, Any]:
    """Deep MoA prediction combining 2D Morgan baseline, Multi-Class ML ensemble, OOD Novelty Score, and 3D USRCAT/Gobbi matching."""
    mol, canon, _, _ = standardize_smiles(smiles)
    sig = _moa_table_signature(conn)
    cache_key = f"moa_deep:v1:{sig[0]}:{sig[1]}:{int(include_3d)}:{int(top_k)}:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("canonical_smiles") == canon:
            return {**cached, "cached": True}

    t0 = time.perf_counter()
    base = predict_moa_for_smiles(conn, canon, top_k=top_k)

    # Multi-class ML MoA prediction
    bundle = _get_or_train_moa_bundle(conn, force=force)
    top_ml: List[Dict[str, Any]] = []
    max_ml_prob = 0.0
    entropy_norm = 1.0

    if bundle.get("ml_available"):
        feat = _featurize_moa_mol(mol).reshape(1, -1)
        probs = 0.6 * bundle["lr"].predict_proba(feat)[0] + 0.4 * bundle["rf"].predict_proba(feat)[0]
        probs = np.clip(probs, 1e-9, 1.0)
        probs = probs / float(np.sum(probs))

        classes: List[str] = bundle["classes"]
        meta_map: Dict[str, Dict[str, str]] = bundle["class_meta"]
        order = np.argsort(probs)[::-1]
        max_ml_prob = float(probs[order[0]])
        n_cls = max(2, len(classes))
        entropy = -float(np.sum(probs * np.log(probs)))
        entropy_norm = _clamp(entropy / math.log(float(n_cls)), 0.0, 1.0)

        for idx_c in order[: max(1, min(6, int(top_k)))]:
            cls_name = classes[int(idx_c)]
            cm = meta_map.get(cls_name, {})
            top_ml.append(
                {
                    "system": cm.get("system", cls_name.split(" ")[0]),
                    "group_code": cm.get("group_code", ""),
                    "code_display": cls_name,
                    "moa_label": cm.get("moa_label", ""),
                    "resistance_risk": cm.get("resistance_risk", ""),
                    "probability": round(float(probs[int(idx_c)]), 3),
                }
            )

    # 3D USRCAT + 2D Gobbi Pharmacophore Matching
    matches_3d: List[Dict[str, Any]] = []
    best_usrcat = 0.0
    scaffold_hop_detected = False
    if include_3d and base.get("dataset_synced"):
        q_usrcat = compute_usrcat_vector(canon)
        q_pharm = set(_gobbi_pharm_bits(mol))
        q_fp, _ = compute_morgan_and_maccs(mol)
        refs = _load_or_build_3d_moa_refs(conn)
        if q_usrcat is not None and refs:
            scored_3d: List[Tuple[float, Dict[str, Any]]] = []
            for ref in refs:
                ref_smi = ref.get("canonical_smiles") or ""
                if not ref_smi or ref_smi == canon:
                    continue
                u_sim = usrcat_similarity(q_usrcat, ref.get("usrcat"))
                if u_sim is None:
                    continue
                p_sim = round(_bit_set_tanimoto(q_pharm, set(ref.get("pharm_bits") or [])), 3)
                ref_mol = Chem.MolFromSmiles(ref_smi)
                tan_2d = 0.0
                if ref_mol is not None:
                    r_fp, _ = compute_morgan_and_maccs(ref_mol)
                    tan_2d = round(float(DataStructs.TanimotoSimilarity(q_fp, r_fp)), 3)
                comb = round(0.65 * float(u_sim) + 0.35 * float(p_sim), 3)
                is_hop = bool(u_sim >= 0.72 and tan_2d < 0.35)
                if float(u_sim) > best_usrcat:
                    best_usrcat = float(u_sim)
                scored_3d.append(
                    (
                        comb,
                        {
                            "system": ref["system"],
                            "group_code": ref["group_code"],
                            "code_display": ref["code_display"],
                            "moa_label": ref["moa_label"],
                            "active_name": ref["active_name"],
                            "canonical_smiles": ref_smi,
                            "usrcat_sim": round(float(u_sim), 3),
                            "pharm2d_sim": p_sim,
                            "tanimoto_2d": tan_2d,
                            "combined_3d_score": comb,
                            "scaffold_hop": is_hop,
                        },
                    )
                )
            scored_3d.sort(key=lambda x: x[0], reverse=True)
            matches_3d = [item for _, item in scored_3d[:6]]
            scaffold_hop_detected = any(m["scaffold_hop"] for m in matches_3d)

    nearest_tan = float(base.get("nearest_tanimoto") or 0.0)
    ood_raw = 100.0 * (
        0.45 * (1.0 - _clamp(nearest_tan, 0.0, 1.0))
        + 0.35 * (1.0 - _clamp(max_ml_prob, 0.0, 1.0))
        + 0.20 * _clamp(entropy_norm, 0.0, 1.0)
    )
    ood_score = round(_clamp(ood_raw, 0.0, 100.0), 1)

    if base.get("exact_match") is not None or nearest_tan >= 0.55:
        novelty_tier = "Known Active / Established MoA"
        interp = (
            f"Strong 2D identity (Tanimoto {nearest_tan:.2f}) matching {base.get('predicted_code')}; "
            "resistance management follows the established FRAC/HRAC/IRAC group."
        )
    elif scaffold_hop_detected or (best_usrcat >= 0.72 and nearest_tan < 0.35):
        novelty_tier = "3D Scaffold-Hop Candidate"
        top3d = matches_3d[0] if matches_3d else None
        interp = (
            f"Low 2D fingerprint overlap ({nearest_tan:.2f}) paired with high 3D USRCAT shape/pharmacophore similarity "
            f"({best_usrcat:.2f}"
            + (f" to {top3d['active_name']} · {top3d['code_display']}" if top3d else "")
            + ") — strong non-obvious scaffold-hop lead."
        )
    elif ood_score >= 65.0 and nearest_tan < 0.35:
        novelty_tier = "Novel-MoA Candidate"
        interp = (
            f"High Out-of-Distribution score ({ood_score:.0f}/100) with weak 2D ({nearest_tan:.2f}) and 3D ({best_usrcat:.2f}) "
            "similarity across indexed HRAC/FRAC/IRAC classes — strong candidate for a novel mode of action or distinct binding pocket."
        )
    else:
        novelty_tier = "Predicted Known MoA"
        top_code = (top_ml[0]["code_display"] if top_ml else base.get("predicted_code")) or "Indexed MoA"
        interp = (
            f"ML ensemble + 2D features align toward {top_code} (top ML probability {max_ml_prob:.0%}, OOD {ood_score:.0f}/100)."
        )

    payload: Dict[str, Any] = {
        **base,
        "canonical_smiles": canon,
        "ml_available": bool(bundle.get("ml_available", False)),
        "ml_classes_count": int(bundle.get("classes_count", 0)),
        "ml_trained_actives": int(bundle.get("trained_actives", 0)),
        "ml_cv_macro_f1": bundle.get("cv_macro_f1"),
        "ml_cv_accuracy": bundle.get("cv_accuracy"),
        "top_k_ml_predictions": top_ml,
        "ood_novel_moa_score": ood_score,
        "novelty_tier": novelty_tier,
        "best_usrcat_sim": round(best_usrcat, 3) if best_usrcat > 0 else None,
        "scaffold_hop_detected": scaffold_hop_detected,
        "pharmacophore_3d_matches": matches_3d,
        "interpretation": interp,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "cached": False,
    }
    save_cache(conn, cache_key, payload)
    save_cache(conn, f"moa_deep:v1:latest:{canon}", payload)
    return payload


def score_moa_ood_batch(conn: sqlite3.Connection, smiles_list: List[str]) -> Dict[str, Dict[str, Any]]:
    """Fast batch ML MoA + OOD Novel-MoA scoring for Wide-Net Discovery hits (no per-hit 3D conformer generation)."""
    out: Dict[str, Dict[str, Any]] = {}
    if not smiles_list:
        return out
    bundle = _get_or_train_moa_bundle(conn)
    if not bundle.get("ml_available"):
        return out

    classes: List[str] = bundle["classes"]
    n_cls = max(2, len(classes))
    log_n = math.log(float(n_cls))

    mols: List[Chem.Mol] = []
    canons: List[str] = []
    feats: List[np.ndarray] = []
    seen: Set[str] = set()
    for raw in smiles_list:
        try:
            mol, canon, _, _ = standardize_smiles(raw)
        except Exception:
            continue
        if canon in seen:
            continue
        seen.add(canon)
        mols.append(mol)
        canons.append(canon)
        feats.append(_featurize_moa_mol(mol))

    if not feats:
        return out

    X = np.vstack(feats)
    probs_all = 0.6 * bundle["lr"].predict_proba(X) + 0.4 * bundle["rf"].predict_proba(X)

    for i, canon in enumerate(canons):
        p = np.clip(probs_all[i], 1e-9, 1.0)
        p = p / float(np.sum(p))
        top_idx = int(np.argmax(p))
        max_p = float(p[top_idx])
        ent = -float(np.sum(p * np.log(p)))
        h_norm = _clamp(ent / log_n, 0.0, 1.0)
        out[canon] = {
            "ml_moa_code": classes[top_idx],
            "ml_moa_prob": round(max_p, 3),
            "ood_entropy_norm": round(h_norm, 3),
        }
    return out
