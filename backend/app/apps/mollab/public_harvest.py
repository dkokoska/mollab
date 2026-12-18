"""On-demand public chemistry harvesting from ChEMBL & PubChem PUG-REST.

Provides curated agrochemical, natural-product, and pharma preset harvesters plus
free-text / structured ChEMBL filter queries, lightweight RDKit preview cards with
2D SVG depictions, and 1-click bulk import into MolLab Projects or Custom Datasets.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import io
import json
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from rdkit import Chem
from rdkit.Chem import Crippen, Descriptors, QED, rdMolDescriptors
import requests

from .chem import (
    compute_full_rdkit_profile,
    compute_sa_score,
    morgan_fp_bytes,
    render_svg,
    standardize_smiles,
)
from .custom_datasets import _safe_slug, import_custom_dataset
from .db import load_cache, save_cache
from .pbpk import simulate_pbpk

_HEADERS = {"User-Agent": "MolLab/2.6 (Cheminformatics Discovery Sandbox)"}

_BIOHERBICIDE_NAMES: List[str] = [
    "Leptospermone",
    "Juglone",
    "Sorgoleone",
    "Usnic acid",
    "Pelargonic acid",
    "Eucalyptol",
    "Citral",
    "Glufosinate",
    "Parthenin",
    "Ailanthone",
    "Eugenol",
    "Thymol",
    "Carvacrol",
    "Cinnamaldehyde",
    "Camphor",
    "Coumarin",
    "Ferulic acid",
    "Allicin",
    "Azadirachtin",
    "Rotenone",
    "Strigol",
    "Caffeic acid",
    "Berberine",
    "Gallic acid",
]

PUBLIC_HARVEST_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "agro_herbicides",
        "label": "Herbicides (ChEMBL + PubChem)",
        "category": "agro",
        "description": "Commercial and experimental weed-control actives matched via ChEMBL & PubChem.",
        "source_hint": "ChEMBL + PubChem",
        "default_limit": 24,
        "tags": ["agro", "herbicide"],
        "mode": "search",
        "query": "herbicide",
    },
    {
        "id": "agro_fungicides",
        "label": "Fungicides (SDHI / QoI / DMI)",
        "category": "agro",
        "description": "Agricultural fungicides and respiration/ergosterol inhibitors for FRAC exploration.",
        "source_hint": "ChEMBL + PubChem",
        "default_limit": 24,
        "tags": ["agro", "fungicide"],
        "mode": "search",
        "query": "fungicide",
    },
    {
        "id": "agro_insecticides",
        "label": "Insecticides & Acaricides",
        "category": "agro",
        "description": "Insect neural, RyR, and growth-regulator leads for IRAC & bee-selectivity studies.",
        "source_hint": "ChEMBL + PubChem",
        "default_limit": 24,
        "tags": ["agro", "insecticide"],
        "mode": "search",
        "query": "insecticide",
    },
    {
        "id": "natural_bioherbicides",
        "label": "Natural Bioherbicides & Allelochemicals",
        "category": "agro",
        "description": "Botanical phytotoxins (triketone, quinone, terpene, and coumarin leads) via PubChem.",
        "source_hint": "PubChem Natural Phytotoxins",
        "default_limit": 24,
        "tags": ["agro", "natural-product", "bioherbicide"],
        "mode": "names",
        "names": _BIOHERBICIDE_NAMES,
        "query": "natural bioherbicide allelochemical",
    },
    {
        "id": "natural_products",
        "label": "Natural Products (ChEMBL NP)",
        "category": "diversity",
        "description": "Curated ChEMBL small-molecule natural products (MW <= 600) rich in sp3 scaffolds.",
        "source_hint": "ChEMBL Filtered",
        "default_limit": 24,
        "tags": ["natural-product", "diversity"],
        "mode": "chembl_filter",
        "chembl_params": {
            "natural_product": "1",
            "molecule_type": "Small molecule",
            "molecule_properties__mw_freebase__lte": "600",
            "pref_name__isnull": "false",
        },
        "query": "natural products",
    },
    {
        "id": "approved_oral_drugs",
        "label": "Approved Oral Drugs (Phase 4)",
        "category": "pharma",
        "description": "FDA/EMA Phase-4 small-molecule oral drugs with canonical clinical names.",
        "source_hint": "ChEMBL Clinical",
        "default_limit": 24,
        "tags": ["pharma", "approved", "oral"],
        "mode": "chembl_filter",
        "chembl_params": {
            "max_phase": "4",
            "molecule_type": "Small molecule",
            "oral": "1",
            "pref_name__isnull": "false",
        },
        "query": "approved oral drugs",
    },
    {
        "id": "macrocycles_bro5",
        "label": "Beyond-Ro5 & Macrocycles (500–1100 Da)",
        "category": "diversity",
        "description": "High-MW clinical-stage compounds (500–1100 Da) testing solubility and permeability limits.",
        "source_hint": "ChEMBL Filtered",
        "default_limit": 20,
        "tags": ["bro5", "macrocycle", "diversity"],
        "mode": "chembl_filter",
        "chembl_params": {
            "max_phase__gte": "2",
            "molecule_type": "Small molecule",
            "molecule_properties__mw_freebase__gte": "500",
            "molecule_properties__mw_freebase__lte": "1100",
            "pref_name__isnull": "false",
        },
        "query": "beyond rule of 5 macrocycles",
    },
    {
        "id": "ro3_fragments",
        "label": "Rule-of-3 Building Fragments (<=300 Da)",
        "category": "diversity",
        "description": "Compact clinical fragments (MW <= 300, ALogP <= 3) ideal for scaffold hopping & BRICS.",
        "source_hint": "ChEMBL Fragments",
        "default_limit": 24,
        "tags": ["fragment", "ro3"],
        "mode": "chembl_filter",
        "chembl_params": {
            "max_phase__gte": "2",
            "molecule_type": "Small molecule",
            "molecule_properties__mw_freebase__lte": "300",
            "molecule_properties__alogp__lte": "3",
            "pref_name__isnull": "false",
        },
        "query": "rule of 3 fragments",
    },
    {
        "id": "kinase_inhibitors",
        "label": "Targeted Kinase Inhibitors (-nib)",
        "category": "pharma",
        "description": "Phase 2–4 '-nib' small-molecule kinase inhibitors for hinge-binding docking & SAR.",
        "source_hint": "ChEMBL Clinical",
        "default_limit": 24,
        "tags": ["pharma", "kinase"],
        "mode": "chembl_filter",
        "chembl_params": {
            "pref_name__iendswith": "nib",
            "molecule_type": "Small molecule",
            "max_phase__gte": "2",
        },
        "query": "kinase inhibitors",
    },
    {
        "id": "cns_permeable",
        "label": "CNS-Like BBB Candidates (TPSA <= 75)",
        "category": "pharma",
        "description": "Low-TPSA (<= 75 Å²), moderate-logP Phase-4 drugs for CNS MPO & PBPK exploration.",
        "source_hint": "ChEMBL Filtered",
        "default_limit": 24,
        "tags": ["pharma", "cns", "bbb"],
        "mode": "chembl_filter",
        "chembl_params": {
            "max_phase": "4",
            "molecule_type": "Small molecule",
            "molecule_properties__psa__lte": "75",
            "molecule_properties__mw_freebase__lte": "420",
            "molecule_properties__alogp__gte": "1",
            "molecule_properties__alogp__lte": "4",
            "pref_name__isnull": "false",
        },
        "query": "cns bbb permeable",
    },
    {
        "id": "antibiotics_antivirals",
        "label": "Antibiotics & Antivirals (DHFR / Fluoroquinolone / Protease)",
        "category": "pharma",
        "description": "Clinical anti-infective & AMR agents across bacterial DHFR, gyrase, β-lactam, and viral protease targets.",
        "source_hint": "PubChem Clinical Anti-Infectives",
        "default_limit": 24,
        "tags": ["pharma", "anti-infective", "amr"],
        "mode": "names",
        "names": [
            "Ciprofloxacin",
            "Levofloxacin",
            "Trimethoprim",
            "Pyrimethamine",
            "Amoxicillin",
            "Linezolid",
            "Doxycycline",
            "Azithromycin",
            "Metronidazole",
            "Nirmatrelvir",
            "Oseltamivir",
            "Acyclovir",
            "Indinavir",
            "Ritonavir",
            "Efavirenz",
        ],
        "query": "antibiotics antivirals amr",
    },
    {
        "id": "cardiometabolic_drugs",
        "label": "Cardiometabolic (Statins, DPP-4, Anticoagulants & PDE5)",
        "category": "pharma",
        "description": "HMG-CoA reductase statins, DPP-4 gliptins, Factor IIa/Xa anticoagulants, and cardiovascular GPCR/PDE5 drugs.",
        "source_hint": "PubChem Clinical Cardiometabolic",
        "default_limit": 24,
        "tags": ["pharma", "cardiometabolic"],
        "mode": "names",
        "names": [
            "Atorvastatin",
            "Rosuvastatin",
            "Simvastatin",
            "Sitagliptin",
            "Linagliptin",
            "Empagliflozin",
            "Apixaban",
            "Rivaroxaban",
            "Dabigatran",
            "Sildenafil",
            "Tadalafil",
            "Metoprolol",
            "Losartan",
            "Pioglitazone",
            "Celecoxib",
        ],
        "query": "cardiometabolic statin dpp4 anticoagulant",
    },
    {
        "id": "gpcr_neuro_drugs",
        "label": "CNS & Neuropharmacology (AChE, MAO-B & GPCRs)",
        "category": "pharma",
        "description": "BBB-penetrant Alzheimer's AChE inhibitors, Parkinson's MAO-B drugs, SSRIs, and monoamine GPCR ligands.",
        "source_hint": "PubChem CNS Benchmark Drugs",
        "default_limit": 24,
        "tags": ["pharma", "cns", "gpcr"],
        "mode": "names",
        "names": [
            "Donepezil",
            "Rivastigmine",
            "Galantamine",
            "Safinamide",
            "Selegiline",
            "Rasagiline",
            "Fluoxetine",
            "Sertraline",
            "Risperidone",
            "Aripiprazole",
            "Sumatriptan",
            "Diazepam",
            "Carbamazepine",
            "Levodopa",
            "Caffeine",
        ],
        "query": "cns neuropharmacology ache maob gpcr",
    },
]

_PRESET_BY_ID: Dict[str, Dict[str, Any]] = {p["id"]: p for p in PUBLIC_HARVEST_PRESETS}


def list_public_harvest_presets() -> List[Dict[str, Any]]:
    """Return public metadata for curated ChEMBL/PubChem starter harvesters."""
    return [
        {
            "id": p["id"],
            "label": p["label"],
            "category": p["category"],
            "description": p["description"],
            "source_hint": p["source_hint"],
            "default_limit": int(p["default_limit"]),
            "tags": list(p["tags"]),
        }
        for p in PUBLIC_HARVEST_PRESETS
    ]


def _get_json_with_retry(
    url: str,
    *,
    params: Optional[Dict[str, Any]] = None,
    timeout: Tuple[int, int] | int = (6, 20),
    retries: int = 1,
) -> requests.Response:
    last_exc: Optional[Exception] = None
    for attempt in range(max(1, int(retries) + 1)):
        try:
            resp = requests.get(url, params=params, headers=_HEADERS, timeout=timeout)
            if resp.status_code in (429, 502, 503, 504) and attempt < retries:
                time.sleep(0.7 * (attempt + 1))
                continue
            return resp
        except (requests.Timeout, requests.ConnectionError) as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(0.7 * (attempt + 1))
                continue
            raise
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("HTTP GET failed unexpectedly")


def _parse_max_phase(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        return round(float(val), 1)
    except Exception:
        return None


def _build_preview_item(
    *,
    name: str,
    smiles: str,
    source: str,
    external_id: str,
    max_phase: Optional[float],
    min_mw: Optional[float],
    max_mw: Optional[float],
) -> Optional[Dict[str, Any]]:
    try:
        mol, canon, inchikey, formula = standardize_smiles(smiles)
    except Exception:
        return None

    mw = float(Descriptors.MolWt(mol))
    if min_mw is not None and mw < float(min_mw):
        return None
    if max_mw is not None and mw > float(max_mw):
        return None

    clogp = float(Crippen.MolLogP(mol))
    tpsa = float(rdMolDescriptors.CalcTPSA(mol))
    qed_val = float(QED.qed(mol))
    sa_val = compute_sa_score(mol)
    svg = render_svg(mol, width=220, height=140)
    clean_name = (name or "").strip() or (external_id or "").strip() or canon[:24]

    return {
        "name": clean_name,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "formula": formula,
        "source": source,
        "external_id": external_id or "",
        "max_phase": max_phase,
        "mw": round(mw, 2),
        "clogp": round(clogp, 2),
        "tpsa": round(tpsa, 2),
        "qed": round(qed_val, 3),
        "sa_score": round(float(sa_val), 2),
        "svg": svg,
        "already_in_library": False,
    }


def _fetch_chembl_filter(
    params: Dict[str, Any],
    *,
    cap: int,
    offset: int,
) -> Tuple[List[Dict[str, Any]], int, Optional[str]]:
    raw_limit = min(100, max(cap * 2, cap + 12))
    req_params = {**params, "limit": raw_limit, "offset": max(0, int(offset))}
    rows: List[Dict[str, Any]] = []
    try:
        r = _get_json_with_retry(
            "https://www.ebi.ac.uk/chembl/api/data/molecule.json",
            params=req_params,
            timeout=(6, 22),
            retries=1,
        )
        if r.status_code != 200:
            return [], 0, f"ChEMBL returned HTTP {r.status_code}"
        mols = (r.json() or {}).get("molecules") or []
        for m in mols:
            structs = m.get("molecule_structures") or {}
            smi = str(structs.get("canonical_smiles") or "").strip()
            if not smi:
                continue
            cid = str(m.get("molecule_chembl_id") or "").strip()
            nm = str(m.get("pref_name") or cid or "").strip()
            rows.append(
                {
                    "name": nm,
                    "smiles": smi,
                    "source": "ChEMBL",
                    "external_id": cid,
                    "max_phase": _parse_max_phase(m.get("max_phase")),
                }
            )
        return rows, len(mols), None
    except requests.Timeout:
        return [], 0, "ChEMBL timed out"
    except Exception as exc:
        return [], 0, f"ChEMBL unavailable ({exc.__class__.__name__})"


def _fetch_chembl_search(
    query: str,
    *,
    cap: int,
    offset: int,
) -> Tuple[List[Dict[str, Any]], int, Optional[str]]:
    raw_limit = min(80, max(cap * 2, cap + 10))
    rows: List[Dict[str, Any]] = []
    raw_count = 0
    try:
        r = _get_json_with_retry(
            "https://www.ebi.ac.uk/chembl/api/data/molecule/search.json",
            params={"q": query, "limit": raw_limit, "offset": max(0, int(offset))},
            timeout=(6, 22),
            retries=1,
        )
        if r.status_code != 200:
            return [], 0, f"ChEMBL search returned HTTP {r.status_code}"
        mols = (r.json() or {}).get("molecules") or []
        raw_count = len(mols)
        for m in mols:
            structs = m.get("molecule_structures") or {}
            smi = str(structs.get("canonical_smiles") or "").strip()
            if not smi:
                continue
            cid = str(m.get("molecule_chembl_id") or "").strip()
            nm = str(m.get("pref_name") or cid or "").strip()
            rows.append(
                {
                    "name": nm,
                    "smiles": smi,
                    "source": "ChEMBL",
                    "external_id": cid,
                    "max_phase": _parse_max_phase(m.get("max_phase")),
                }
            )
    except requests.Timeout:
        return [], 0, "ChEMBL search timed out"
    except Exception as exc:
        return [], 0, f"ChEMBL unavailable ({exc.__class__.__name__})"

    # If molecule search is sparse on first page, sweep top matching ChEMBL target bioactivities
    if offset == 0 and len(rows) < cap // 2:
        try:
            rt = _get_json_with_retry(
                "https://www.ebi.ac.uk/chembl/api/data/target/search.json",
                params={"q": query, "limit": 2},
                timeout=(6, 16),
                retries=0,
            )
            if rt.status_code == 200:
                targets = (rt.json() or {}).get("targets") or []
                for t in targets[:1]:
                    tid = t.get("target_chembl_id")
                    if not tid:
                        continue
                    ra = _get_json_with_retry(
                        "https://www.ebi.ac.uk/chembl/api/data/activity.json",
                        params={"target_chembl_id": tid, "pchembl_value__gte": 5.0, "limit": min(40, cap)},
                        timeout=(6, 18),
                        retries=0,
                    )
                    if ra.status_code == 200:
                        for act in (ra.json() or {}).get("activities") or []:
                            smi = str(act.get("canonical_smiles") or "").strip()
                            if not smi:
                                continue
                            cid = str(act.get("molecule_chembl_id") or "ChEMBL-Act").strip()
                            rows.append(
                                {
                                    "name": cid,
                                    "smiles": smi,
                                    "source": f"ChEMBL:{tid}",
                                    "external_id": cid,
                                    "max_phase": None,
                                }
                            )
        except Exception:
            pass

    return rows, raw_count, None


def _fetch_pubchem_by_names(
    names: List[str],
    *,
    cap: int,
    source_label: str = "PubChem",
    budget_sec: float = 14.0,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    started = time.monotonic()
    rows: List[Dict[str, Any]] = []
    err_note: Optional[str] = None
    for nm in names:
        if len(rows) >= cap or (time.monotonic() - started) > budget_sec:
            break
        try:
            resp = requests.get(
                f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{quote(nm)}/property/CanonicalSMILES,ConnectivitySMILES/JSON",
                headers=_HEADERS,
                timeout=(4, 7),
            )
            if resp.status_code != 200:
                continue
            props = ((resp.json() or {}).get("PropertyTable") or {}).get("Properties") or []
            if not props:
                continue
            p = props[0]
            smi = str(
                p.get("CanonicalSMILES") or p.get("ConnectivitySMILES") or p.get("SMILES") or ""
            ).strip()
            if not smi:
                continue
            cid = p.get("CID")
            ext = f"CID:{cid}" if cid else ""
            rows.append(
                {
                    "name": nm,
                    "smiles": smi,
                    "source": source_label,
                    "external_id": ext,
                    "max_phase": None,
                }
            )
        except requests.Timeout:
            err_note = "PubChem timed out on some lookups"
        except Exception as exc:
            err_note = f"PubChem lookup warning ({exc.__class__.__name__})"
    return rows, err_note


def _fetch_pubchem_query(query: str, *, cap: int) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    candidate_names: List[str] = [query]
    seen_names: set[str] = {query.lower()}
    try:
        ac = requests.get(
            f"https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/{quote(query)}/json",
            params={"limit": min(40, max(15, cap + 6))},
            headers=_HEADERS,
            timeout=(5, 8),
        )
        if ac.status_code == 200:
            terms = ((ac.json() or {}).get("dictionary_terms") or {}).get("compound") or []
            for term in terms:
                nm = str(term or "").strip()
                if nm and nm.lower() not in seen_names:
                    seen_names.add(nm.lower())
                    candidate_names.append(nm)
    except Exception:
        pass

    return _fetch_pubchem_by_names(candidate_names[: min(30, cap + 6)], cap=cap)


def _annotate_library_membership(conn: sqlite3.Connection, items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    rows = conn.execute("SELECT canonical_smiles FROM mollab_compounds").fetchall()
    lib_canons = {str(r["canonical_smiles"] or "") for r in rows}
    out: List[Dict[str, Any]] = []
    for item in items:
        copy = dict(item)
        copy["already_in_library"] = copy.get("canonical_smiles", "") in lib_canons
        out.append(copy)
    return out


def run_public_harvest(
    conn: sqlite3.Connection,
    *,
    preset_id: Optional[str] = None,
    query: str = "",
    source: str = "auto",
    limit: int = 24,
    min_mw: Optional[float] = None,
    max_mw: Optional[float] = None,
    offset: int = 0,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """Fetch public molecules on demand via preset or custom query and annotate RDKit previews."""
    preset = _PRESET_BY_ID.get((preset_id or "").strip()) if preset_id else None
    if preset_id and preset is None:
        raise ValueError(f"Unknown public harvest preset '{preset_id}'.")

    clean_q = (query or "").strip() or (str(preset["query"]) if preset else "")
    if not clean_q and preset is None:
        raise ValueError("Provide a preset ID or a search keyword/target.")

    eff_source = (source or "auto").strip().lower()
    if eff_source not in ("auto", "chembl", "pubchem"):
        eff_source = "auto"

    cap = max(4, min(60, int(limit or (preset["default_limit"] if preset else 24))))
    eff_offset = max(0, int(offset or 0))
    cache_key = (
        f"public_harvest:v2:{preset['id'] if preset else 'custom'}|"
        f"{clean_q.lower()}|{eff_source}|{cap}|"
        f"{'' if min_mw is None else round(float(min_mw), 2)}|"
        f"{'' if max_mw is None else round(float(max_mw), 2)}|{eff_offset}"
    )

    if not force_refresh:
        cached = load_cache(conn, cache_key)
        if isinstance(cached, dict) and isinstance(cached.get("items"), list) and cached["items"]:
            items = _annotate_library_membership(conn, cached["items"])
            return {
                **cached,
                "items": items,
                "total_returned": len(items),
                "cached": True,
            }

    raw_candidates: List[Dict[str, Any]] = []
    warnings: List[str] = []
    raw_consumed = 0

    mode = str(preset.get("mode")) if preset else "search"
    if eff_source == "pubchem" and mode != "names":
        mode = "pubchem"

    if mode == "names" and preset:
        names_pool = list(preset.get("names") or [])
        name_slice = names_pool[eff_offset : eff_offset + cap + 6]
        raw_consumed = len(name_slice)
        pc_rows, pc_warn = _fetch_pubchem_by_names(name_slice, cap=cap, source_label="PubChem NP")
        raw_candidates.extend(pc_rows)
        if pc_warn:
            warnings.append(pc_warn)
        if not raw_candidates and eff_source != "pubchem":
            ch_rows, ch_cnt, ch_err = _fetch_chembl_search(clean_q, cap=cap, offset=eff_offset)
            raw_candidates.extend(ch_rows)
            raw_consumed = max(raw_consumed, ch_cnt)
            if ch_err:
                warnings.append(ch_err)
    elif mode == "chembl_filter" and preset:
        ch_rows, ch_cnt, ch_err = _fetch_chembl_filter(
            dict(preset.get("chembl_params") or {}),
            cap=cap,
            offset=eff_offset,
        )
        raw_candidates.extend(ch_rows)
        raw_consumed = ch_cnt
        if ch_err:
            warnings.append(ch_err)
        if len(raw_candidates) < max(4, cap // 3) and eff_source == "auto":
            pc_rows, pc_warn = _fetch_pubchem_query(clean_q, cap=cap - len(raw_candidates))
            raw_candidates.extend(pc_rows)
            if pc_warn:
                warnings.append(pc_warn)
    elif mode == "pubchem":
        pc_rows, pc_warn = _fetch_pubchem_query(clean_q, cap=cap)
        raw_candidates.extend(pc_rows)
        raw_consumed = len(pc_rows)
        if pc_warn:
            warnings.append(pc_warn)
    else:
        if eff_source in ("auto", "chembl"):
            ch_rows, ch_cnt, ch_err = _fetch_chembl_search(clean_q, cap=cap, offset=eff_offset)
            raw_candidates.extend(ch_rows)
            raw_consumed = ch_cnt
            if ch_err:
                warnings.append(ch_err)
        if len(raw_candidates) < max(6, cap // 2) and eff_source in ("auto", "pubchem"):
            pc_rows, pc_warn = _fetch_pubchem_query(clean_q, cap=cap)
            raw_candidates.extend(pc_rows)
            if pc_warn:
                warnings.append(pc_warn)

    preview_items: List[Dict[str, Any]] = []
    seen_canons: set[str] = set()
    for cand in raw_candidates:
        if len(preview_items) >= cap:
            break
        item = _build_preview_item(
            name=str(cand.get("name") or ""),
            smiles=str(cand.get("smiles") or ""),
            source=str(cand.get("source") or "Public"),
            external_id=str(cand.get("external_id") or ""),
            max_phase=cand.get("max_phase"),
            min_mw=min_mw,
            max_mw=max_mw,
        )
        if item is None:
            continue
        canon = item["canonical_smiles"]
        if canon in seen_canons:
            continue
        seen_canons.add(canon)
        preview_items.append(item)

    if not preview_items and warnings:
        warnings.append("No parseable structures returned for this query/filter.")

    sources_seen = sorted({it["source"].split(":")[0] for it in preview_items})
    source_summary = " + ".join(sources_seen) if sources_seen else (preset["source_hint"] if preset else eff_source.upper())
    next_offset = eff_offset + max(raw_consumed, len(preview_items)) if preview_items else eff_offset

    payload = {
        "label": str(preset["label"]) if preset else f"Custom Harvest: {clean_q}",
        "source_summary": source_summary,
        "query_used": clean_q,
        "preset_id": preset["id"] if preset else None,
        "offset": eff_offset,
        "next_offset": next_offset,
        "total_returned": len(preview_items),
        "cached": False,
        "warnings": warnings,
        "items": preview_items,
    }
    if preview_items:
        save_cache(conn, cache_key, payload)

    payload["items"] = _annotate_library_membership(conn, preview_items)
    payload["total_returned"] = len(payload["items"])
    return payload


def _resolve_or_create_project(
    conn: sqlite3.Connection,
    project_id: Optional[int],
    new_project_name: str,
) -> Tuple[int, str]:
    clean_new = (new_project_name or "").strip()
    if clean_new:
        existing = conn.execute(
            "SELECT id, name FROM mollab_projects WHERE LOWER(name) = LOWER(?)",
            (clean_new,),
        ).fetchone()
        if existing:
            return int(existing["id"]), str(existing["name"])
        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO mollab_projects (name, target_name, description, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (clean_new, "", "Created via On-Demand Public Harvest", now, now),
        )
        conn.commit()
        return int(cur.lastrowid), clean_new

    if project_id is not None:
        row = conn.execute("SELECT id, name FROM mollab_projects WHERE id = ?", (int(project_id),)).fetchone()
        if not row:
            raise ValueError(f"Target project {project_id} not found.")
        return int(row["id"]), str(row["name"])

    first = conn.execute("SELECT id, name FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
    if not first:
        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            "INSERT INTO mollab_projects (name, target_name, description, created_at, updated_at) VALUES (?, '', '', ?, ?)",
            ("General Discovery", now, now),
        )
        conn.commit()
        return int(cur.lastrowid), "General Discovery"
    return int(first["id"]), str(first["name"])


def import_harvested_compounds(
    conn: sqlite3.Connection,
    *,
    target: str = "project",
    project_id: Optional[int] = None,
    new_project_name: str = "",
    dataset_name: str = "",
    tags: Optional[List[str]] = None,
    items: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Import harvested molecules into a MolLab project library and/or searchable screening dataset."""
    clean_target = (target or "project").strip().lower()
    if clean_target not in ("project", "custom_dataset", "both"):
        raise ValueError("target must be 'project', 'custom_dataset', or 'both'.")

    raw_items = items or []
    if not raw_items:
        raise ValueError("Select at least one harvested molecule to import.")

    valid_items: List[Dict[str, str]] = []
    seen_canons: set[str] = set()
    skipped = 0
    for it in raw_items:
        smi = str(it.get("smiles") or "").strip()
        if not smi:
            skipped += 1
            continue
        try:
            _mol, canon, _inchi, _formula = standardize_smiles(smi)
        except Exception:
            skipped += 1
            continue
        if canon in seen_canons:
            skipped += 1
            continue
        seen_canons.add(canon)
        valid_items.append(
            {
                "name": str(it.get("name") or "").strip() or canon[:24],
                "smiles": canon,
                "source": str(it.get("source") or "Public Harvest").strip(),
                "external_id": str(it.get("external_id") or "").strip(),
            }
        )

    if not valid_items:
        raise ValueError("None of the selected structures could be parsed by RDKit.")

    saved_proj_id: Optional[int] = None
    saved_proj_name: Optional[str] = None
    compounds_saved = 0
    saved_compounds: List[Dict[str, Any]] = []

    base_tags = [str(t).strip() for t in (tags or []) if str(t).strip()][:10]
    if "public_harvest" not in base_tags:
        base_tags.append("public_harvest")

    if clean_target in ("project", "both"):
        saved_proj_id, saved_proj_name = _resolve_or_create_project(conn, project_id, new_project_name)
        now = datetime.now(timezone.utc).isoformat()
        for entry in valid_items:
            prof = compute_full_rdkit_profile(entry["smiles"], name=entry["name"], conn=conn)
            mol = prof.pop("mol")
            fp_blob = morgan_fp_bytes(mol)
            pbpk_res = simulate_pbpk({"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0}, prof, None)
            pbpk_nca = pbpk_res["nca"]
            d = prof["descriptors"]
            pains_cnt = sum(1 for a in prof["alerts"] if a["catalog"] == "PAINS")
            src_note = f"Harvested from {entry['source']}"
            if entry["external_id"]:
                src_note += f" ({entry['external_id']})"
            row_tags = list(dict.fromkeys([*base_tags, entry["source"].split(":")[0].lower()]))[:12]

            conn.execute(
                """
                INSERT INTO mollab_compounds (
                    project_id, name, smiles, canonical_smiles, inchikey, formula,
                    mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                    profile_json, admet_json, pbpk_summary_json, experimental_json,
                    notes, tags_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(project_id, canonical_smiles) DO UPDATE SET
                    name = excluded.name,
                    smiles = excluded.smiles,
                    mw = excluded.mw,
                    clogp = excluded.clogp,
                    tpsa = excluded.tpsa,
                    qed = excluded.qed,
                    sa_score = excluded.sa_score,
                    pains_count = excluded.pains_count,
                    morgan_fp = excluded.morgan_fp,
                    profile_json = excluded.profile_json,
                    pbpk_summary_json = excluded.pbpk_summary_json,
                    notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE mollab_compounds.notes END,
                    tags_json = excluded.tags_json,
                    updated_at = excluded.updated_at
                """,
                (
                    saved_proj_id,
                    prof["name"],
                    entry["smiles"],
                    prof["canonical_smiles"],
                    prof["inchikey"],
                    prof["formula"],
                    d["mw"],
                    d["clogp"],
                    d["tpsa"],
                    d["qed"],
                    d["sa_score"],
                    pains_cnt,
                    fp_blob,
                    json.dumps(prof),
                    json.dumps({}),
                    json.dumps(pbpk_nca),
                    json.dumps({}),
                    src_note,
                    json.dumps(row_tags),
                    now,
                    now,
                ),
            )
            compounds_saved += 1
        conn.commit()

        canons = [v["smiles"] for v in valid_items]
        placeholders = ",".join("?" for _ in canons)
        saved_rows = conn.execute(
            f"""
            SELECT id, name, canonical_smiles
            FROM mollab_compounds
            WHERE project_id = ? AND canonical_smiles IN ({placeholders})
            ORDER BY id DESC
            """,
            [saved_proj_id, *canons],
        ).fetchall()
        saved_compounds = [
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "canonical_smiles": str(r["canonical_smiles"]),
            }
            for r in saved_rows
        ]

    dataset_id: Optional[int] = None
    saved_dataset_name: Optional[str] = None
    if clean_target in ("custom_dataset", "both"):
        eff_ds_name = (dataset_name or "").strip() or (
            f"Public Harvest ({datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')})"
        )
        slug = _safe_slug(eff_ds_name, fallback="public_harvest")
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["name", "smiles", "source", "external_id"])
        for entry in valid_items:
            writer.writerow([entry["name"], entry["smiles"], entry["source"], entry["external_id"]])
        ds_rec = import_custom_dataset(
            conn,
            raw_text=buf.getvalue(),
            filename=f"{slug}.csv",
            name=eff_ds_name,
            slug=slug,
            kind="screening_library",
            description=f"Harvested via MolLab Public Harvest ({len(valid_items)} structures).",
            smiles_col="smiles",
            name_col="name",
            include_descriptors=False,
            max_rows=max(6, len(valid_items)),
        )
        dataset_id = int(ds_rec["id"])
        saved_dataset_name = str(ds_rec["name"])

    return {
        "project_id": saved_proj_id,
        "project_name": saved_proj_name,
        "compounds_saved": compounds_saved,
        "compounds_skipped": skipped,
        "dataset_id": dataset_id,
        "dataset_name": saved_dataset_name,
        "saved_compounds": saved_compounds,
    }
