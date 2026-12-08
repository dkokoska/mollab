import importlib.util
import math
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from . import db as mollab_db
from .db import load_cache, save_cache

_ADMET_LOCK = threading.Lock()
_ADMET_MODEL = None
_ADMET_LOAD_ERROR: Optional[str] = None
_ADMET_DEVICE_STR: str = "cpu"

# Direction: "higher_better" | "lower_better" | "neutral"
# Tuple: (key, label, category, units, direction, warn_thresh, caution_thresh, description)
ENDPOINT_CATALOG: List[Tuple[str, str, str, str, str, Optional[float], Optional[float], str]] = [
    # Absorption
    ("HIA_Hou", "Human Intestinal Absorption (HIA)", "Absorption", "prob", "higher_better", 0.70, 0.40, "Probability of human intestinal absorption."),
    ("Bioavailability_Ma", "Oral Bioavailability (F ≥ 20%)", "Absorption", "prob", "higher_better", 0.65, 0.35, "Probability of human oral bioavailability >= 20%."),
    ("Caco2_Wang", "Caco-2 Permeability (log Papp)", "Absorption", "log cm/s", "higher_better", -5.2, -5.8, "Apparent permeability across Caco-2 cell monolayer."),
    ("PAMPA_NCATS", "PAMPA Passive Permeability", "Absorption", "prob", "higher_better", 0.60, 0.35, "Passive artificial membrane permeability (pH 7.4)."),
    ("Pgp_Broccatelli", "P-gp Efflux Inhibition", "Absorption", "prob", "lower_better", 0.50, 0.75, "Probability of inhibiting P-glycoprotein efflux transporter."),
    ("Solubility_AqSolDB", "Aqueous Solubility (AqSolDB)", "Absorption", "log mol/L", "higher_better", -3.5, -5.0, "Predicted aqueous thermodynamic solubility (logS)."),
    # Distribution
    ("BBB_Martins", "Blood-Brain Barrier Penetration", "Distribution", "prob", "neutral", None, None, "Probability of crossing the blood-brain barrier (BBB+)."),
    ("PPBR_AZ", "Plasma Protein Binding Rate", "Distribution", "% bound", "lower_better", 85.0, 95.0, "Percentage bound to plasma proteins (determines unbound fraction fup)."),
    ("VDss_Lombardo", "Volume of Distribution (VDss)", "Distribution", "log L/kg", "neutral", None, None, "Predicted steady-state volume of distribution."),
    ("Lipophilicity_AstraZeneca", "LogD7.4 (AstraZeneca)", "Distribution", "logD", "neutral", None, None, "Octanol/water distribution coefficient at pH 7.4."),
    ("HydrationFreeEnergy_FreeSolv", "Hydration Free Energy", "Distribution", "kcal/mol", "neutral", None, None, "Experimental/predicted solvation free energy in water."),
    # Metabolism
    ("CYP1A2_Veith", "CYP1A2 Inhibition", "Metabolism", "prob", "lower_better", 0.45, 0.70, "Probability of inhibiting CYP1A2 metabolism."),
    ("CYP2C9_Veith", "CYP2C9 Inhibition", "Metabolism", "prob", "lower_better", 0.45, 0.70, "Probability of inhibiting CYP2C9 metabolism."),
    ("CYP2C19_Veith", "CYP2C19 Inhibition", "Metabolism", "prob", "lower_better", 0.45, 0.70, "Probability of inhibiting CYP2C19 metabolism."),
    ("CYP2D6_Veith", "CYP2D6 Inhibition", "Metabolism", "prob", "lower_better", 0.45, 0.70, "Probability of inhibiting CYP2D6 metabolism."),
    ("CYP3A4_Veith", "CYP3A4 Inhibition", "Metabolism", "prob", "lower_better", 0.45, 0.70, "Probability of inhibiting primary drug-metabolizing CYP3A4."),
    ("CYP2C9_Substrate_CarbonMangels", "CYP2C9 Substrate", "Metabolism", "prob", "neutral", None, None, "Likelihood of being a CYP2C9 metabolic substrate."),
    ("CYP2D6_Substrate_CarbonMangels", "CYP2D6 Substrate", "Metabolism", "prob", "neutral", None, None, "Likelihood of being a CYP2D6 metabolic substrate."),
    ("CYP3A4_Substrate_CarbonMangels", "CYP3A4 Substrate", "Metabolism", "prob", "neutral", None, None, "Likelihood of being a CYP3A4 metabolic substrate."),
    # Excretion
    ("Clearance_Hepatocyte_AZ", "Hepatocyte Clearance", "Excretion", "uL/min/10^6", "lower_better", 30.0, 60.0, "Intrinsic clearance in human hepatocytes."),
    ("Clearance_Microsome_AZ", "Microsomal Clearance", "Excretion", "uL/min/mg", "lower_better", 35.0, 75.0, "Intrinsic metabolic clearance in liver microsomes."),
    ("Half_Life_Obach", "Terminal Half-Life (Obach)", "Excretion", "hr", "neutral", None, None, "Predicted human apparent elimination half-life."),
    # Toxicity
    ("hERG", "hERG Cardiotoxicity Risk", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Probability of hERG potassium channel blockade (QT prolongation risk)."),
    ("AMES", "AMES Mutagenicity", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Probability of bacterial mutagenicity in AMES test."),
    ("DILI", "Drug-Induced Liver Injury (DILI)", "Toxicity", "prob", "lower_better", 0.40, 0.65, "Probability of clinical hepatotoxicity."),
    ("ClinTox", "Clinical Trial Toxicity", "Toxicity", "prob", "lower_better", 0.30, 0.55, "Probability of failing clinical trials due to toxicity."),
    ("Carcinogens_Lagunin", "Carcinogenicity Risk", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Predicted rodent carcinogenicity probability."),
    ("Skin_Reaction", "Skin Sensitization", "Toxicity", "prob", "lower_better", 0.40, 0.65, "Probability of allergic contact dermatitis / skin reaction."),
    ("LD50_Zhu", "Acute Oral Toxicity (LD50)", "Toxicity", "log(1/(mol/kg))", "lower_better", 2.8, 3.6, "Acute lethal toxicity potency (-log10 LD50; higher = more toxic)."),
    ("NR-AR", "Tox21 Androgen Receptor (NR-AR)", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Androgen receptor pathway activation risk."),
    ("NR-AR-LBD", "Tox21 AR Ligand Binding", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Androgen receptor LBD agonism/antagonism risk."),
    ("NR-AhR", "Tox21 Aryl Hydrocarbon Receptor", "Toxicity", "prob", "lower_better", 0.35, 0.60, "AhR nuclear receptor stress signaling risk."),
    ("NR-Aromatase", "Tox21 Aromatase Inhibition", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Aromatase endocrine disruption risk."),
    ("NR-ER", "Tox21 Estrogen Receptor (NR-ER)", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Estrogen receptor pathway activation risk."),
    ("NR-ER-LBD", "Tox21 ER Ligand Binding", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Estrogen receptor LBD activation risk."),
    ("NR-PPAR-gamma", "Tox21 PPAR-gamma", "Toxicity", "prob", "lower_better", 0.35, 0.60, "PPAR-gamma nuclear receptor signaling risk."),
    ("SR-ARE", "Tox21 Oxidative Stress (ARE)", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Antioxidant response element oxidative stress risk."),
    ("SR-ATAD5", "Tox21 DNA Damage (ATAD5)", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Genotoxic DNA damage response risk."),
    ("SR-HSE", "Tox21 Heat Shock Response", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Cellular heat-shock proteotoxicity risk."),
    ("SR-MMP", "Tox21 Mitochondrial Membrane", "Toxicity", "prob", "lower_better", 0.35, 0.60, "Mitochondrial membrane potential disruption risk."),
    ("SR-p53", "Tox21 p53 DNA Repair", "Toxicity", "prob", "lower_better", 0.35, 0.60, "p53 cellular stress/genotoxicity pathway risk."),
    # Physicochemical (from ADMET-AI summary)
    ("Lipinski", "Lipinski Rules Satisfied", "Physicochemical", "count/4", "higher_better", 3.5, 2.5, "Number of Lipinski Rule-of-5 criteria passed (0-4)."),
    ("PAINS_alert", "PAINS Structural Alerts", "Physicochemical", "count", "lower_better", 0.5, 1.0, "Count of Pan-Assay Interference substructures."),
    ("BRENK_alert", "Brenk Medicinal Alerts", "Physicochemical", "count", "lower_better", 0.5, 1.5, "Count of undesirable reactive/toxicophore fragments."),
]


def _classify_status(value: float, direction: str, warn_t: Optional[float], caut_t: Optional[float]) -> str:
    if direction == "neutral" or warn_t is None or caut_t is None:
        return "info"
    if direction == "lower_better":
        if value >= caut_t:
            return "caution"
        if value >= warn_t:
            return "moderate"
        return "favorable"
    if value <= caut_t:
        return "caution"
    if value <= warn_t:
        return "moderate"
    return "favorable"


def get_engine_status() -> Dict[str, Any]:
    rdkit_ok = importlib.util.find_spec("rdkit") is not None
    scipy_ok = importlib.util.find_spec("scipy") is not None
    torch_ok = importlib.util.find_spec("torch") is not None
    admet_ok = importlib.util.find_spec("admet_ai") is not None

    cuda_ok = False
    gpu_name: Optional[str] = None
    if torch_ok:
        try:
            import torch

            cuda_ok = bool(torch.cuda.is_available())
            if cuda_ok:
                gpu_name = str(torch.cuda.get_device_name(0))
        except Exception:
            cuda_ok = False

    return {
        "rdkit_available": rdkit_ok,
        "scipy_available": scipy_ok,
        "torch_available": torch_ok,
        "cuda_available": cuda_ok,
        "gpu_name": gpu_name,
        "admet_ai_available": admet_ok,
        "admet_ai_loaded": _ADMET_MODEL is not None,
        "db_path": str(mollab_db.MOLLAB_DB_PATH),
    }


def _get_admet_model():
    global _ADMET_MODEL, _ADMET_LOAD_ERROR, _ADMET_DEVICE_STR
    if _ADMET_MODEL is not None:
        return _ADMET_MODEL
    with _ADMET_LOCK:
        if _ADMET_MODEL is not None:
            return _ADMET_MODEL
        try:
            import torch

            if torch.cuda.is_available():
                torch.set_float32_matmul_precision("high")
                _ADMET_DEVICE_STR = f"cuda ({torch.cuda.get_device_name(0)})"
            else:
                _ADMET_DEVICE_STR = "cpu"
            from admet_ai import ADMETModel

            _ADMET_MODEL = ADMETModel(num_workers=0)
            _ADMET_LOAD_ERROR = None
            return _ADMET_MODEL
        except Exception as exc:
            _ADMET_LOAD_ERROR = str(exc)
            return None


def extract_pbpk_priors(raw_preds: Dict[str, float], chem_profile: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    desc = (chem_profile or {}).get("descriptors") or {}
    clogp = float(desc.get("clogp", 2.0))
    tpsa = float(desc.get("tpsa", 60.0))

    # PPBR_AZ is predicted % bound (0..100)
    ppbr = float(raw_preds.get("PPBR_AZ", 55.0))
    ppbr_clamped = max(1.0, min(99.5, ppbr))
    fup = round(max(0.005, min(0.99, (100.0 - ppbr_clamped) / 100.0)), 4)

    # Clearances: Hepatocyte + Microsomal (raw regression can dip < 0 for super-stable compounds)
    cl_hep_raw = raw_preds.get("Clearance_Hepatocyte_AZ")
    cl_mic_raw = raw_preds.get("Clearance_Microsome_AZ")
    candidates = [max(0.5, float(v)) for v in (cl_hep_raw, cl_mic_raw) if v is not None]
    if candidates:
        cl_int = round(min(400.0, max(1.5, sum(candidates) / len(candidates))), 2)
    else:
        cl_int = round(max(2.0, min(120.0, 6.0 + 4.5 * max(0.0, clogp))), 2)

    # Fraction absorbed (Fa) and absorption rate ka (1/hr)
    hia = float(raw_preds.get("HIA_Hou", 0.88))
    caco2 = float(raw_preds.get("Caco2_Wang", -4.9))
    pgp = float(raw_preds.get("Pgp_Broccatelli", 0.2))
    fa_est = max(0.15, min(0.99, 0.25 + 0.72 * max(0.0, min(1.0, hia)) - 0.12 * max(0.0, min(1.0, pgp))))
    if tpsa > 140.0:
        fa_est = min(fa_est, 0.60)
    ka_est = 1.15 * (10.0 ** max(-1.2, min(0.6, (caco2 + 4.9))))
    ka_est = round(max(0.15, min(3.5, ka_est)), 2)

    return {
        "fup": fup,
        "cl_int_ul_min_mg": cl_int,
        "fa": round(fa_est, 3),
        "ka_per_hr": ka_est,
        "rbp": 1.0,
        "half_life_pred_hr": round(float(raw_preds["Half_Life_Obach"]), 2)
        if "Half_Life_Obach" in raw_preds
        else None,
    }


def _normalize_raw_admet(raw_obj: Any) -> Dict[str, float]:
    clean_raw: Dict[str, float] = {}
    if not isinstance(raw_obj, dict):
        return clean_raw
    for k, v in raw_obj.items():
        if isinstance(v, bool):
            continue
        try:
            fv = float(v)
        except (TypeError, ValueError):
            continue
        if math.isfinite(fv):
            clean_raw[str(k)] = round(fv, 4)
    return clean_raw


def format_admet_block(
    raw_preds: Dict[str, Any],
    device_str: str,
    cached: bool,
    runtime_ms: Optional[float],
    chem_profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    clean_raw = _normalize_raw_admet(raw_preds)

    endpoints: List[Dict[str, Any]] = []
    for key, label, cat, units, direction, warn_t, caut_t, desc in ENDPOINT_CATALOG:
        if key not in clean_raw:
            continue
        val = clean_raw[key]
        pct_key = f"{key}_drugbank_approved_percentile"
        pct = clean_raw.get(pct_key)
        endpoints.append(
            {
                "key": key,
                "label": label,
                "category": cat,
                "value": round(val, 4),
                "units": units,
                "drugbank_percentile": round(pct, 1) if pct is not None else None,
                "status": _classify_status(val, direction, warn_t, caut_t),
                "description": desc,
            }
        )

    priors = extract_pbpk_priors(clean_raw, chem_profile)
    return {
        "available": True,
        "device": device_str,
        "cached": cached,
        "runtime_ms": round(runtime_ms, 1) if runtime_ms is not None else None,
        "endpoints": endpoints,
        "raw": clean_raw,
        "pbpk_priors": priors,
        "error": None,
    }


def predict_admet(
    conn: sqlite3.Connection,
    canonical_smiles: str,
    chem_profile: Optional[Dict[str, Any]] = None,
    force: bool = False,
) -> Dict[str, Any]:
    cache_key = f"admet:v2:{canonical_smiles}"
    if not force:
        cached_raw = load_cache(conn, cache_key, ttl_seconds=0)  # deterministic model output
        if isinstance(cached_raw, dict) and cached_raw.get("raw"):
            return format_admet_block(
                cached_raw["raw"],
                cached_raw.get("device") or _ADMET_DEVICE_STR,
                True,
                0.0,
                chem_profile,
            )

    model = _get_admet_model()
    if model is None:
        return {
            "available": False,
            "device": _ADMET_DEVICE_STR,
            "cached": False,
            "runtime_ms": None,
            "endpoints": [],
            "raw": {},
            "pbpk_priors": extract_pbpk_priors({}, chem_profile),
            "error": _ADMET_LOAD_ERROR or "ADMET-AI model is unavailable.",
        }

    t0 = time.perf_counter()
    try:
        with _ADMET_LOCK:
            raw_out = model.predict(smiles=canonical_smiles)
    except Exception as exc:
        return {
            "available": False,
            "device": _ADMET_DEVICE_STR,
            "cached": False,
            "runtime_ms": None,
            "endpoints": [],
            "raw": {},
            "pbpk_priors": extract_pbpk_priors({}, chem_profile),
            "error": f"ADMET-AI inference error: {exc}",
        }
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    clean_raw = _normalize_raw_admet(raw_out)
    save_cache(conn, cache_key, {"raw": clean_raw, "device": _ADMET_DEVICE_STR})
    return format_admet_block(clean_raw, _ADMET_DEVICE_STR, False, elapsed_ms, chem_profile)


def predict_admet_batch(
    conn: sqlite3.Connection,
    canonical_smiles_list: List[str],
    force: bool = False,
    profiles_by_smiles: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Dict[str, Any]]:
    results: Dict[str, Dict[str, Any]] = {}
    missing: List[str] = []
    prof_map = profiles_by_smiles or {}

    for smi in dict.fromkeys(canonical_smiles_list):
        if not force:
            cached = load_cache(conn, f"admet:v2:{smi}", ttl_seconds=0)
            if isinstance(cached, dict) and cached.get("raw"):
                results[smi] = format_admet_block(
                    cached["raw"],
                    cached.get("device") or _ADMET_DEVICE_STR,
                    True,
                    0.0,
                    prof_map.get(smi),
                )
                continue
        missing.append(smi)

    if not missing:
        return results

    model = _get_admet_model()
    if model is None:
        for smi in missing:
            results[smi] = {
                "available": False,
                "device": _ADMET_DEVICE_STR,
                "cached": False,
                "runtime_ms": None,
                "endpoints": [],
                "raw": {},
                "pbpk_priors": extract_pbpk_priors({}, prof_map.get(smi)),
                "error": _ADMET_LOAD_ERROR or "ADMET-AI unavailable.",
            }
        return results

    # Note: ADMETModel.predict returns dict for a single SMILES or pandas.DataFrame for a list
    t0 = time.perf_counter()
    try:
        with _ADMET_LOCK:
            if len(missing) == 1:
                raw = model.predict(smiles=missing[0])
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                clean = _normalize_raw_admet(raw)
                save_cache(conn, f"admet:v2:{missing[0]}", {"raw": clean, "device": _ADMET_DEVICE_STR})
                results[missing[0]] = format_admet_block(
                    clean, _ADMET_DEVICE_STR, False, elapsed_ms, prof_map.get(missing[0])
                )
            else:
                df = model.predict(smiles=missing)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                if hasattr(df, "to_dict"):
                    records = df.to_dict(orient="records")
                    for smi, row in zip(missing, records):
                        clean = _normalize_raw_admet(row)
                        save_cache(conn, f"admet:v2:{smi}", {"raw": clean, "device": _ADMET_DEVICE_STR})
                        results[smi] = format_admet_block(
                            clean,
                            _ADMET_DEVICE_STR,
                            False,
                            elapsed_ms / max(1, len(missing)),
                            prof_map.get(smi),
                        )
    except Exception as exc:
        for smi in missing:
            if smi not in results:
                results[smi] = {
                    "available": False,
                    "device": _ADMET_DEVICE_STR,
                    "cached": False,
                    "runtime_ms": None,
                    "endpoints": [],
                    "raw": {},
                    "pbpk_priors": extract_pbpk_priors({}, prof_map.get(smi)),
                    "error": f"ADMET-AI inference error: {exc}",
                }
    return results
