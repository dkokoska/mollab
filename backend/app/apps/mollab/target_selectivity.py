import math
import sqlite3
import statistics
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import requests

from .chem import standardize_smiles
from .db import load_cache, save_cache
from .moa_datasets import parse_moa_code_spec, predict_moa_for_smiles

CHEMBL_BASE = "https://www.ebi.ac.uk/chembl/api/data"
HTTP_TIMEOUT = 10
_HEADERS = {"User-Agent": "MolLab/1.0 (Agrochemical & MedChem Selectivity)"}

CROSS_SPECIES_HOMOLOG_MAP: Dict[Tuple[str, str], Dict[str, Any]] = {
    ("HRAC", "27"): {
        "target_family": "HPPD (4-Hydroxyphenylpyruvate dioxygenase)",
        "pest_query": "4-hydroxyphenylpyruvate dioxygenase",
        "pest_keywords": ("arabidopsis", "zea", "oryza", "plant", "ammi", "brassica"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Plant HPPD vs. mammalian hepatic HPPD selectivity governs mammalian tyrosinemia & ocular toxicity margins (e.g., mesotrione/tembotrione vs. nitisinone).",
    },
    ("HRAC", "2"): {
        "target_family": "ALS / AHAS (Acetolactate synthase)",
        "pest_query": "acetolactate synthase",
        "pest_keywords": ("arabidopsis", "saccharomyces", "brassica", "zea", "escherichia", "plant"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Acetolactate synthase has no direct human orthologue (branched-chain amino acid pathway absent in mammals), yielding inherently high intrinsic target selectivity.",
    },
    ("HRAC", "14"): {
        "target_family": "PPO (Protoporphyrinogen IX oxidase)",
        "pest_query": "protoporphyrinogen oxidase",
        "pest_keywords": ("nicotiana", "arabidopsis", "amaranthus", "plant", "zea"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Over-inhibition of mammalian mitochondrial PPOX causes protoporphyrin accumulation and porphyria/developmental toxicity; high plant-vs-human IC50 selectivity is critical.",
    },
    ("HRAC", "1"): {
        "target_family": "ACCase (Acetyl-CoA carboxylase)",
        "pest_query": "acetyl-CoA carboxylase",
        "pest_keywords": ("triticum", "saccharomyces", "zea", "lolium", "plant"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Grass plastidic homomeric ACCase vs. human cytosolic/mitochondrial ACC1/ACC2 determines metabolic & developmental safety margins.",
    },
    ("HRAC", "4"): {
        "target_family": "TIR1 / AFB Auxin Co-Receptor",
        "pest_query": "auxin receptor",
        "pest_keywords": ("arabidopsis", "plant", "oryza"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "TIR1 F-box auxin co-receptors are plant-specific; mammalian safety is governed instead by PPAR/thyroid or renal organic anion transporter clearance.",
    },
    ("HRAC", "9"): {
        "target_family": "EPSP Synthase",
        "pest_query": "3-phosphoshikimate 1-carboxyvinyltransferase",
        "pest_keywords": ("escherichia", "arabidopsis", "agrobacterium", "plant"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Shikimate pathway is absent in mammals; selectivity vs. human phosphatases/metal-chelators drives mammalian safety.",
    },
    ("FRAC", "3"): {
        "target_family": "CYP51 (Sterol 14α-demethylase)",
        "pest_query": "lanosterol 14-alpha demethylase",
        "pest_keywords": ("candida", "aspergillus", "zymoseptoria", "saccharomyces", "mycobacterium", "trypanosoma"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Fungal CYP51 vs. human CYP51/CYP19 (aromatase)/CYP3A4 determines EU ED (endocrine disruptor) & hepatotoxicity clearance.",
    },
    ("FRAC", "7"): {
        "target_family": "SDHI / Complex II (Succinate dehydrogenase)",
        "pest_query": "succinate dehydrogenase",
        "pest_keywords": ("botrytis", "zymoseptoria", "escherichia", "saccharomyces", "paracoccus"),
        "offtarget_keywords": ("homo sapiens", "rattus", "bos taurus", "sus scrofa"),
        "safety_context": "Fungal vs. mammalian/pollinator mitochondrial Complex II Q-site selectivity governs acute cytotoxicity and non-target mitochondrial hazard.",
    },
    ("FRAC", "11"): {
        "target_family": "Cytochrome bc1 (Complex III Qo site)",
        "pest_query": "cytochrome bc1",
        "pest_keywords": ("plasmodium", "saccharomyces", "zymoseptoria", "botrytis"),
        "offtarget_keywords": ("homo sapiens", "bos taurus", "rattus", "mus musculus"),
        "safety_context": "Qo-site inhibition of mammalian/fish mitochondrial Complex III accounts for the classic acute fish & Daphnia toxicity of strobilurins.",
    },
    ("IRAC", "1A"): {
        "target_family": "Acetylcholinesterase (AChE · Carbamates)",
        "pest_query": "acetylcholinesterase",
        "pest_keywords": ("drosophila", "anopheles", "musca", "aedes", "spodoptera", "torpedo"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus", "apis mellifera"),
        "safety_context": "Insect vs. mammalian & honeybee AChE selectivity directly dictates acute mammalian neurotoxicity (LD50) and pollinator BeeREX risk.",
    },
    ("IRAC", "1B"): {
        "target_family": "Acetylcholinesterase (AChE · Organophosphates)",
        "pest_query": "acetylcholinesterase",
        "pest_keywords": ("drosophila", "anopheles", "musca", "aedes", "spodoptera"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus", "apis mellifera"),
        "safety_context": "Insect vs. mammalian/avian/bee AChE Ki ratio governs OP neurotoxicity & EU non-approval flags.",
    },
    ("IRAC", "4A"): {
        "target_family": "nAChR (Nicotinic Acetylcholine Receptor)",
        "pest_query": "nicotinic acetylcholine",
        "pest_keywords": ("drosophila", "myzus", "nilaparvata", "apis", "lymnaea"),
        "offtarget_keywords": ("homo sapiens", "rattus", "mus musculus"),
        "safety_context": "Insect vs. mammalian α4β2 nAChR selectivity gives mammalian safety, while honeybee α-subunit sensitivity drives ApisTox risk.",
    },
    ("IRAC", "28"): {
        "target_family": "Ryanodine Receptor (RyR Diamides)",
        "pest_query": "ryanodine receptor",
        "pest_keywords": ("spodoptera", "plutella", "drosophila", "chilo"),
        "offtarget_keywords": ("homo sapiens", "oryctolagus", "rattus"),
        "safety_context": "Lepidopteran RyR vs. mammalian RyR1/RyR2 selectivity explains the ~1000x mammalian margin of chlorantraniliprole.",
    },
}

_POLLINATOR_ORG_KEYS = ("apis", "bombus", "honey", "bee")
_MAMMAL_ORG_KEYS = ("homo sapiens", "rattus", "mus musculus", "bos taurus", "oryctolagus", "sus scrofa", "human", "rat", "mouse")
_INSECT_ORG_KEYS = ("drosophila", "anopheles", "aedes", "spodoptera", "myzus", "plutella", "musca", "tribolium")
_FUNGAL_ORG_KEYS = ("candida", "aspergillus", "saccharomyces", "zymoseptoria", "botrytis", "fusarium", "penicillium", "cryptococcus")
_PLANT_ORG_KEYS = ("arabidopsis", "nicotiana", "zea", "oryza", "triticum", "brassica", "amaranthus", "glycine", "chlamydomonas")


def _classify_organism_group(organism: str, pest_keywords: Tuple[str, ...]) -> str:
    low = (organism or "").strip().lower()
    if any(k in low for k in _POLLINATOR_ORG_KEYS):
        return "Pollinator / Bee"
    if any(k in low for k in _MAMMAL_ORG_KEYS):
        return "Mammalian / Human"
    if pest_keywords and any(k in low for k in pest_keywords):
        return "Target Pest / Plant"
    if any(k in low for k in _PLANT_ORG_KEYS + _FUNGAL_ORG_KEYS + _INSECT_ORG_KEYS):
        return "Target Pest / Plant"
    return "Other / Model"


def _activity_to_ic50_nm(act: Dict[str, Any]) -> Optional[float]:
    pchem = act.get("pchembl_value")
    if pchem is not None:
        try:
            pv = float(pchem)
            if 1.0 <= pv <= 14.0:
                return (10.0 ** (9.0 - pv))
        except (TypeError, ValueError):
            pass
    val = act.get("standard_value")
    units = str(act.get("standard_units") or "").strip().lower()
    if val is not None:
        try:
            v = float(val)
        except (TypeError, ValueError):
            return None
        if v <= 0:
            return None
        if units == "nm":
            return v
        if units in ("um", "µm"):
            return v * 1000.0
        if units == "mm":
            return v * 1_000_000.0
    return None


def _summarize_homolog_activities(
    target_meta: Dict[str, Any],
    pest_keywords: Tuple[str, ...],
    analog_map: Optional[Dict[str, Tuple[str, float]]] = None,
) -> Optional[Dict[str, Any]]:
    tid = str(target_meta.get("target_chembl_id") or "").strip()
    org = str(target_meta.get("organism") or "Unknown").strip()
    tname = str(target_meta.get("pref_name") or tid).strip()
    if not tid:
        return None

    try:
        r = requests.get(
            f"{CHEMBL_BASE}/activity.json",
            params={
                "target_chembl_id": tid,
                "standard_type__in": "IC50,Ki,EC50",
                "limit": 40,
            },
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
    except requests.RequestException:
        return None

    if r.status_code != 200:
        return None

    acts = (r.json() or {}).get("activities") or []
    ic50_vals: List[float] = []
    analog_vals: List[float] = []
    best_analog_name = ""
    best_analog_sim = 0.0

    for a in acts:
        nm = _activity_to_ic50_nm(a)
        if nm is None:
            continue
        ic50_vals.append(nm)
        mcid = str(a.get("molecule_chembl_id") or "")
        if analog_map and mcid in analog_map:
            analog_vals.append(nm)
            aname, asim = analog_map[mcid]
            if asim >= best_analog_sim:
                best_analog_sim = asim
                best_analog_name = aname or mcid

    chosen_vals = analog_vals if analog_vals else ic50_vals
    if not chosen_vals:
        return None

    med_nm = float(statistics.median(chosen_vals))
    med_pchembl = round(9.0 - math.log10(max(1e-3, med_nm)), 2) if med_nm > 0 else None
    grp = _classify_organism_group(org, pest_keywords)

    return {
        "species_group": grp,
        "organism": org,
        "target_chembl_id": tid,
        "target_name": tname,
        "assay_count": len(chosen_vals),
        "median_ic50_nm": round(med_nm, 2),
        "median_pchembl": med_pchembl,
        "data_scope": "Query Analog Match" if analog_vals else "ChEMBL Target Benchmark",
        "best_analog_name": best_analog_name or None,
        "best_analog_tanimoto": round(best_analog_sim, 2) if best_analog_name else None,
    }


def lookup_cross_species_selectivity(
    conn: sqlite3.Connection,
    smiles: str,
    moa_code: Optional[str] = None,
    target_query: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Query ChEMBL for pest/plant/fungal target vs. mammalian/human/pollinator off-target IC50/Ki homolog selectivity."""
    t0 = time.perf_counter()
    _, canon, _, _ = standardize_smiles(smiles)

    resolved_moa = (moa_code or "").strip()
    if not resolved_moa and not (target_query or "").strip():
        try:
            moa_pred = predict_moa_for_smiles(conn, canon, top_k=3)
            p_code = str(moa_pred.get("predicted_code") or "")
            if parse_moa_code_spec(p_code):
                resolved_moa = p_code
            elif moa_pred.get("neighbors"):
                resolved_moa = str(moa_pred["neighbors"][0].get("code_display") or "")
        except Exception:
            resolved_moa = ""

    parsed_moa = parse_moa_code_spec(resolved_moa) if resolved_moa else None
    hint = CROSS_SPECIES_HOMOLOG_MAP.get(parsed_moa) if parsed_moa else None

    eff_query = (
        (target_query or "").strip()
        or (hint["pest_query"] if hint else "")
        or "acetylcholinesterase"
    )
    target_family = (
        hint["target_family"]
        if hint
        else (f"{resolved_moa} Target" if resolved_moa else eff_query.title())
    )
    safety_context = (
        hint["safety_context"]
        if hint
        else "Cross-species potency margin compares target organism homologs vs. human/mammalian and pollinator receptors in ChEMBL."
    )
    pest_keywords = tuple(hint["pest_keywords"]) if hint else _PLANT_ORG_KEYS + _FUNGAL_ORG_KEYS + _INSECT_ORG_KEYS

    cache_key = f"chembl_selectivity:v1:{canon}:{eff_query.lower()[:50]}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("canonical_smiles") == canon:
            return {**cached, "runtime_ms": 0.0, "cached": True}

    warnings: List[str] = []
    analog_map: Dict[str, Tuple[str, float]] = {}

    # 1. Check ChEMBL similarity (>=65%) to anchor bioactive molecules related to query
    try:
        r_sim = requests.get(
            f"{CHEMBL_BASE}/similarity/{quote(canon, safe='')}/65.json",
            params={"limit": 10},
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
        if r_sim.status_code == 200:
            for m in (r_sim.json() or {}).get("molecules") or []:
                mcid = str(m.get("molecule_chembl_id") or "")
                if not mcid:
                    continue
                sim_val = float(m.get("similarity") or 65.0) / 100.0
                aname = str(m.get("pref_name") or mcid)
                analog_map[mcid] = (aname, sim_val)
    except requests.RequestException as exc:
        warnings.append(f"ChEMBL compound similarity search unavailable: {exc}")

    # 2. Search ChEMBL targets across organisms for target_query
    targets_pool: List[Dict[str, Any]] = []
    try:
        rt = requests.get(
            f"{CHEMBL_BASE}/target/search.json",
            params={"q": eff_query, "limit": 16},
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
        if rt.status_code == 200:
            targets_pool = [
                t for t in ((rt.json() or {}).get("targets") or [])
                if t.get("target_chembl_id") and t.get("organism")
            ]
        else:
            warnings.append(f"ChEMBL target search returned HTTP {rt.status_code}")
    except requests.RequestException as exc:
        warnings.append(f"ChEMBL target search unavailable: {exc}")

    # Pick balanced organisms (up to 3 pest/plant/fungal, 3 mammalian/human, 2 pollinator)
    selected_targets: List[Dict[str, Any]] = []
    group_counts: Dict[str, int] = {}
    for t in targets_pool:
        grp = _classify_organism_group(str(t.get("organism") or ""), pest_keywords)
        cap = 3 if grp in ("Target Pest / Plant", "Mammalian / Human") else 2
        if group_counts.get(grp, 0) < cap:
            selected_targets.append(t)
            group_counts[grp] = group_counts.get(grp, 0) + 1
        if len(selected_targets) >= 8:
            break

    species_rows: List[Dict[str, Any]] = []
    for t in selected_targets:
        row = _summarize_homolog_activities(t, pest_keywords, analog_map=analog_map)
        if row is not None:
            species_rows.append(row)

    # Sort Target Pest first, then Pollinator, then Mammalian
    order_grp = {"Target Pest / Plant": 0, "Pollinator / Bee": 1, "Mammalian / Human": 2, "Other / Model": 3}
    species_rows.sort(key=lambda r: (order_grp.get(r["species_group"], 9), r["median_ic50_nm"] or 1e9))

    pest_ics = [r["median_ic50_nm"] for r in species_rows if r["species_group"] == "Target Pest / Plant" and r.get("median_ic50_nm")]
    off_ics = [r["median_ic50_nm"] for r in species_rows if r["species_group"] in ("Mammalian / Human", "Pollinator / Bee") and r.get("median_ic50_nm")]

    selectivity_ratio: Optional[float] = None
    selectivity_band = "Insufficient ChEMBL Homolog Data"
    if pest_ics and off_ics:
        pest_med = min(pest_ics)
        off_med = min(off_ics)
        if pest_med > 0:
            selectivity_ratio = round(off_med / pest_med, 2)
            if selectivity_ratio >= 100.0:
                selectivity_band = f"Favorable (>={selectivity_ratio:.0f}x pest selectivity)"
            elif selectivity_ratio >= 10.0:
                selectivity_band = f"Moderate ({selectivity_ratio:.1f}x selectivity)"
            else:
                selectivity_band = f"Narrow ({selectivity_ratio:.2f}x — monitor off-target margin)"
    elif species_rows:
        has_mamm = any(r["species_group"] == "Mammalian / Human" for r in species_rows)
        has_pest = any(r["species_group"] == "Target Pest / Plant" for r in species_rows)
        if has_pest and not has_mamm:
            selectivity_band = "Pest/Plant Target Active (No Human Homolog Hits)"
        elif has_mamm and not has_pest:
            selectivity_band = "Mammalian Off-Target Homolog Found Only"
        else:
            selectivity_band = "ChEMBL Reference Homologs Found"

    out: Dict[str, Any] = {
        "canonical_smiles": canon,
        "moa_code": resolved_moa or None,
        "target_family": target_family,
        "target_query": eff_query,
        "safety_context": safety_context,
        "selectivity_ratio": selectivity_ratio,
        "selectivity_band": selectivity_band,
        "matched_analogs_count": len(analog_map),
        "species_rows": species_rows,
        "warnings": warnings,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "cached": False,
    }
    if species_rows and not warnings:
        save_cache(conn, cache_key, out)
    return out
