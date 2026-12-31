import csv
from datetime import datetime, timezone
import io
import itertools
import json
import math
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import requests
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, BRICS, Descriptors, rdMolDescriptors
from rdkit.Chem.Scaffolds import MurckoScaffold

from .admet import predict_admet_batch
from .agro import (
    compute_agro_profile,
    compute_endocrine_disruption,
    normalize_domain_profile,
    score_for_domain_profile,
)
from .alerts import evaluate_structural_alerts
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, standardize_smiles
from .custom_datasets import (
    _analyze_tabular_header,
    _infer_columns_and_kind,
    _iter_sdf_records,
    _mol_to_svg,
    _open_input_text_and_mode,
    _parse_target_number,
    _split_row,
    load_labeled_pairs_from_custom_dataset,
    retrieve_custom_dataset_candidates,
)
from .db import load_cache, save_cache
from .doc2mol import get_doc2mol_extraction, parse_pchembl_from_assay
from .env_fate import (
    build_jurisdiction_scorecard,
    compute_ema_era_assessment,
    compute_environmental_fate_summary,
    compute_tier1_exposure_and_risk,
)
from .featurizers import RDKIT_2D_RICH_NAMES, _murcko_scaffold_groups, featurize_smiles_batch
from .hazard_datasets import screen_crop_hazard_summary_batch
from .mmp import discover_activity_cliff_mmps
from .moa_datasets import (
    CHEMBL_MOA_TARGET_HINTS,
    get_moa_group_smiles,
    parse_moa_code_spec,
    predict_moa_batch,
)

_HEADERS = {"User-Agent": "MolLab/1.0 (Crop Protection & MedChem Discovery)"}

# Curated diverse Agrochemical + Natural-Product-Inspired discovery pool (offline-ready)
AGRO_NP_STARTER_LIBRARY: List[Dict[str, str]] = [
    {"name": "Mesotrione (HPPD Triketone)", "source": "Agro Starter", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"},
    {"name": "Sulcotrione (HPPD Triketone)", "source": "Agro Starter", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1"},
    {"name": "Tembotrione (HPPD)", "source": "Agro Starter", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1OCC(F)(F)F"},
    {"name": "2,4-D (Auxin Herbicide)", "source": "Agro Starter", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
    {"name": "Dicamba (Benzoic Auxin)", "source": "Agro Starter", "smiles": "COc1c(Cl)ccc(Cl)c1C(=O)O"},
    {"name": "Triclopyr (Pyridine Auxin)", "source": "Agro Starter", "smiles": "O=C(O)COc1nc(Cl)c(Cl)cc1Cl"},
    {"name": "Fluroxypyr (Pyridyloxy Acid)", "source": "Agro Starter", "smiles": "Nc1nc(F)c(Cl)c(OCC(=O)O)c1Cl"},
    {"name": "Chlorsulfuron (ALS Sulfonylurea)", "source": "Agro Starter", "smiles": "COc1nc(C)nc(NC(=O)NS(=O)(=O)c2ccccc2Cl)n1"},
    {"name": "Nicosulfuron (ALS Acid)", "source": "Agro Starter", "smiles": "COc1nc(OC)nc(NC(=O)NS(=O)(=O)c2cccnc2C(=O)N(C)C)n1"},
    {"name": "Atrazine (PSII Triazine)", "source": "Agro Starter", "smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"},
    {"name": "Metribuzin (PSII Triazinone)", "source": "Agro Starter", "smiles": "CSc1nnc(C(C)(C)C)c(=O)n1N"},
    {"name": "Clomazone (DOXP Isoxazolidinone)", "source": "Agro Starter", "smiles": "CC1(C)CON(Cc2ccccc2Cl)C1=O"},
    {"name": "Boscalid (SDHI Carboxamide)", "source": "Agro Starter", "smiles": "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl"},
    {"name": "Fluxapyroxad (SDHI Pyrazole)", "source": "Agro Starter", "smiles": "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1"},
    {"name": "Azoxystrobin (QoI Strobilurin)", "source": "Agro Starter", "smiles": "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1"},
    {"name": "Pyraclostrobin (QoI)", "source": "Agro Starter", "smiles": "COC(=O)N(OC)c1ccccc1COc1ccn(-c2ccc(Cl)cc2)n1"},
    {"name": "Tebuconazole (DMI Triazole)", "source": "Agro Starter", "smiles": "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1"},
    {"name": "Cyprodinil (Anilinopyrimidine)", "source": "Agro Starter", "smiles": "Cc1cc(C)nc(Nc2ccccc2)n1"},
    {"name": "Fludioxonil (Phenylpyrrole)", "source": "Agro Starter", "smiles": "N#Cc1c(-c2ccc3c(c2)OC(F)(F)O3)c[nH]c1"},
    {"name": "Chlorantraniliprole (RyR Diamide)", "source": "Agro Starter", "smiles": "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl"},
    {"name": "Imidacloprid (nAChR Neonic)", "source": "Agro Starter", "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"},
    {"name": "Flupyradifurone (Butenolide)", "source": "Agro Starter", "smiles": "O=C1OCC=C1NCC(F)F"},
    {"name": "DIBOA (Natural Benzoxazinone)", "source": "Natural Product", "smiles": "O=C1COc2ccccc2N1O"},
    {"name": "DIMBOA (Natural Allelochemical)", "source": "Natural Product", "smiles": "COc1ccc2c(c1)OCC(=O)N2O"},
    {"name": "Umbelliferone (Natural Coumarin)", "source": "Natural Product", "smiles": "O=c1ccc2ccc(O)cc2o1"},
    {"name": "Scopoletin (Natural Coumarin)", "source": "Natural Product", "smiles": "COc1cc2ccc(=O)oc2cc1O"},
    {"name": "Harmine (Beta-Carboline NP)", "source": "Natural Product", "smiles": "COc1ccc2c(c1)[nH]c1c(C)nccc21"},
    {"name": "Quercetin (Flavonoid NP)", "source": "Natural Product", "smiles": "O=c1c(O)c(-c2ccc(O)c(O)c2)oc2cc(O)cc(O)c12"},
    {"name": "Honokiol (Neolignan NP)", "source": "Natural Product", "smiles": "C=CCc1cc(-c2ccc(O)c(CC=C)c2)ccc1O"},
    {"name": "Cinnamic Acid (Allelochemical)", "source": "Natural Product", "smiles": "O=C(O)C=Cc1ccccc1"},
]

# Curated diverse Pharma discovery pool across Oral, CNS, Oncology/bRo5, and AMR/Anti-infective classes
PHARMA_STARTER_LIBRARY: List[Dict[str, str]] = [
    {"name": "Ibuprofen (NSAID · Oral)", "source": "Pharma Starter", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
    {"name": "Naproxen (NSAID · Oral)", "source": "Pharma Starter", "smiles": "COc1ccc2cc(C(C)C(=O)O)ccc2c1"},
    {"name": "Celecoxib (COX-2 · Oral)", "source": "Pharma Starter", "smiles": "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1"},
    {"name": "Atorvastatin (Statin · Oral)", "source": "Pharma Starter", "smiles": "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CCC(O)CC(O)CC(=O)O"},
    {"name": "Losartan (ARB · Oral)", "source": "Pharma Starter", "smiles": "CCCCc1nc(Cl)c(CO)n1Cc1ccc(-c2ccccc2-c2nnn[nH]2)cc1"},
    {"name": "Metformin (Biguanide · Oral)", "source": "Pharma Starter", "smiles": "CN(C)C(=N)NC(=N)N"},
    {"name": "Sitagliptin (DPP-4 · Oral)", "source": "Pharma Starter", "smiles": "NC(CC(=O)N1CCn2c(nnc2C(F)(F)F)C1)Cc1cc(F)c(F)cc1F"},
    {"name": "Apixaban (FXa · Oral)", "source": "Pharma Starter", "smiles": "COc1ccc(-n2nc(C(N)=O)c3c2C(=O)N(c2ccc(N4CCCCC4=O)cc2)CC3)cc1"},
    {"name": "Caffeine (Xanthine · CNS)", "source": "Pharma Starter", "smiles": "Cn1c(=O)c2c(ncn2C)n(C)c1=O"},
    {"name": "Donepezil (AChE · CNS)", "source": "Pharma Starter", "smiles": "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2"},
    {"name": "Fluoxetine (SSRI · CNS)", "source": "Pharma Starter", "smiles": "CNCCC(Oc1ccc(C(F)(F)F)cc1)c1ccccc1"},
    {"name": "Sertraline (SSRI · CNS)", "source": "Pharma Starter", "smiles": "CNC1CCC(c2ccc(Cl)c(Cl)c2)c2ccccc21"},
    {"name": "Carbamazepine (NaV · CNS)", "source": "Pharma Starter", "smiles": "NC(=O)N1c2ccccc2C=Cc2ccccc21"},
    {"name": "Lamotrigine (NaV · CNS)", "source": "Pharma Starter", "smiles": "Nc1nnc(-c2cccc(Cl)c2Cl)c(N)n1"},
    {"name": "Risperidone (D2/5HT2A · CNS)", "source": "Pharma Starter", "smiles": "Cc1nc2n(c(=O)c1CCN1CCC(c3noc4cc(F)ccc34)CC1)CCCC2"},
    {"name": "Zolpidem (GABA-A · CNS)", "source": "Pharma Starter", "smiles": "Cc1ccc(-c2nc3ccc(C)cn3c2CC(=O)N(C)C)cc1"},
    {"name": "Imatinib (BCR-ABL1 · Oncology)", "source": "Pharma Starter", "smiles": "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1"},
    {"name": "Erlotinib (EGFR · Oncology)", "source": "Pharma Starter", "smiles": "C#Cc1cccc(Nc2ncnc3cc(OCCOC)c(OCCOC)cc23)c1"},
    {"name": "Osimertinib (EGFR T790M · Oncology)", "source": "Pharma Starter", "smiles": "C=CC(=O)Nc1cc(Nc2nccc(-c3cn(C)c4ccccc34)n2)c(OC)cc1N(C)CCN(C)C"},
    {"name": "Gefitinib (EGFR · Oncology)", "source": "Pharma Starter", "smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1"},
    {"name": "Vorinostat (HDAC · Oncology)", "source": "Pharma Starter", "smiles": "O=C(CCCCCCC(=O)Nc1ccccc1)NO"},
    {"name": "Ruxolitinib (JAK1/2 · Oncology)", "source": "Pharma Starter", "smiles": "N#CCC(C1CCCC1)n1cc(-c2ncnc3[nH]ccc23)cn1"},
    {"name": "Palbociclib (CDK4/6 · Oncology)", "source": "Pharma Starter", "smiles": "CC(=O)c1c(C)c2cnc(Nc3ccc(N4CCNCC4)cn3)nc2n(C2CCCC2)c1=O"},
    {"name": "Olaparib (PARP · Oncology)", "source": "Pharma Starter", "smiles": "O=C(c1cc(Cc2n[nH]c(=O)c3ccccc23)ccc1F)N1CCN(C(=O)C2CC2)CC1"},
    {"name": "Ciprofloxacin (Fluoroquinolone · AMR)", "source": "Pharma Starter", "smiles": "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O"},
    {"name": "Linezolid (Oxazolidinone · AMR)", "source": "Pharma Starter", "smiles": "CC(=O)NCC1CN(c2ccc(N3CCOCC3)c(F)c2)C(=O)O1"},
    {"name": "Trimethoprim (DHFR · AMR)", "source": "Pharma Starter", "smiles": "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC"},
    {"name": "Sulfamethoxazole (DHPS · AMR)", "source": "Pharma Starter", "smiles": "Cc1cc(NS(=O)(=O)c2ccc(N)cc2)no1"},
    {"name": "Fluconazole (CYP51 Triazole · Antifungal)", "source": "Pharma Starter", "smiles": "OC(Cn1cncn1)(Cn1cncn1)c1ccc(F)cc1F"},
    {"name": "Metronidazole (Nitroimidazole · AMR)", "source": "Pharma Starter", "smiles": "Cc1ncc([N+](=O)[O-])n1CCO"},
]

from .qsar import (  # noqa: F401
    _QSAR_CACHE,
    _QSAR_LOCK,
    _ensure_qsar_bundle,
    analyze_qsar_activity_cliffs,
    delete_qsar_model,
    get_qsar_model_detail,
    list_qsar_models,
    predict_qsar_endpoint_batch,
    predict_with_qsar,
    train_local_qsar,
)


def parse_uploaded_library(
    file_bytes: Optional[bytes],
    filename: str = "",
    raw_text: str = "",
    max_entries: int = 2500,
) -> Tuple[List[Dict[str, str]], int]:
    """Parse SDF, CSV/TSV, or newline SMILES text into candidate dicts and return parse failure count."""
    items: List[Dict[str, str]] = []
    parse_failures = 0
    fname = (filename or "").lower()

    if file_bytes:
        if fname.endswith(".sdf") or b"$$$$" in file_bytes[:4096]:
            suppl = Chem.ForwardSDMolSupplier(io.BytesIO(file_bytes), sanitize=True, removeHs=True)
            for idx, mol in enumerate(suppl):
                if len(items) >= max_entries:
                    break
                if mol is None:
                    parse_failures += 1
                    continue
                smi = Chem.MolToSmiles(mol, isomericSmiles=True)
                nm = ""
                if mol.HasProp("_Name"):
                    nm = str(mol.GetProp("_Name") or "").strip()
                if not nm and mol.HasProp("Name"):
                    nm = str(mol.GetProp("Name") or "").strip()
                items.append({"name": nm or f"SDF-{idx + 1}", "smiles": smi, "source": filename or "Uploaded SDF"})
        else:
            text_data = file_bytes.decode("utf-8", errors="ignore")
            delim = "\t" if "\t" in (text_data.splitlines()[0] if text_data else "") else ","
            lines = [ln for ln in text_data.splitlines() if ln.strip()]
            if lines:
                first_lower = lines[0].lower()
                if "smiles" in first_lower:
                    reader = csv.DictReader(io.StringIO("\n".join(lines)), delimiter=delim)
                    smi_col = next((c for c in (reader.fieldnames or []) if "smiles" in c.lower()), None)
                    name_col = next(
                        (c for c in (reader.fieldnames or []) if c.lower() in ("name", "compound_id", "id", "title")),
                        None,
                    )
                    if smi_col:
                        for idx, row in enumerate(reader):
                            if len(items) >= max_entries:
                                break
                            s = str(row.get(smi_col) or "").strip()
                            if not s:
                                continue
                            nm = str(row.get(name_col) or "").strip() if name_col else ""
                            items.append({"name": nm or f"Row-{idx + 1}", "smiles": s, "source": filename or "Uploaded CSV"})
                else:
                    for idx, ln in enumerate(lines):
                        if len(items) >= max_entries:
                            break
                        parts = ln.replace(",", " ").replace("\t", " ").split()
                        if not parts:
                            continue
                        items.append(
                            {
                                "name": parts[1] if len(parts) > 1 else f"Line-{idx + 1}",
                                "smiles": parts[0],
                                "source": filename or "Uploaded List",
                            }
                        )

    if (raw_text or "").strip():
        for idx, raw_ln in enumerate(raw_text.strip().splitlines()):
            if len(items) >= max_entries:
                break
            ln = raw_ln.strip()
            if not ln or ln.lower().startswith("smiles"):
                continue
            parts = ln.replace(",", " ").replace("\t", " ").split()
            if not parts:
                continue
            items.append(
                {
                    "name": parts[1] if len(parts) > 1 else f"Pasted-{idx + 1}",
                    "smiles": parts[0],
                    "source": "Pasted List",
                }
            )

    return items, parse_failures


def _http_get_with_retry(
    url: str,
    *,
    params: Optional[Dict[str, Any]] = None,
    timeout: Tuple[int, int] | int = (6, 22),
    retries: int = 1,
    backoff_sec: float = 0.8,
) -> requests.Response:
    last_exc: Optional[Exception] = None
    for attempt in range(max(1, int(retries) + 1)):
        try:
            resp = requests.get(url, params=params, headers=_HEADERS, timeout=timeout)
            if resp.status_code in (429, 502, 503, 504) and attempt < retries:
                time.sleep(backoff_sec * (attempt + 1))
                continue
            return resp
        except (requests.Timeout, requests.ConnectionError) as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(backoff_sec * (attempt + 1))
                continue
            raise
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("HTTP GET failed unexpectedly")


def harvest_public_candidates(
    query: str,
    limit: int = 80,
    conn: Optional[sqlite3.Connection] = None,
) -> Tuple[List[Dict[str, str]], List[str]]:
    """Query ChEMBL molecule search + PubChem fallback with retry & SQLite cache."""
    clean_q = (query or "").strip()
    if not clean_q:
        return [], []

    cap = max(5, min(150, int(limit)))
    cache_key = f"public_harvest::{clean_q.lower()}|{cap}"
    if conn is not None:
        cached = load_cache(conn, cache_key)
        if isinstance(cached, dict) and isinstance(cached.get("candidates"), list) and cached["candidates"]:
            return list(cached["candidates"])[:cap], []

    collected: List[Dict[str, str]] = []
    warnings: List[str] = []
    seen: set[str] = set()
    chembl_err: Optional[str] = None

    # 1. ChEMBL molecule search (tolerant read timeout + single retry on transient failure)
    try:
        r = _http_get_with_retry(
            "https://www.ebi.ac.uk/chembl/api/data/molecule/search.json",
            params={"q": clean_q, "limit": min(cap, 60)},
            timeout=(6, 22),
            retries=1,
        )
        if r.status_code == 200:
            mols = (r.json() or {}).get("molecules") or []
            for m in mols:
                structs = m.get("molecule_structures") or {}
                smi = (structs.get("canonical_smiles") or "").strip()
                if not smi or smi in seen:
                    continue
                seen.add(smi)
                nm = str(m.get("pref_name") or m.get("molecule_chembl_id") or "").strip()
                collected.append(
                    {"name": nm or m.get("molecule_chembl_id", "ChEMBL Hit"), "smiles": smi, "source": "ChEMBL"}
                )
        else:
            chembl_err = f"returned HTTP {r.status_code}"
    except requests.Timeout:
        chembl_err = "timed out"
    except Exception as exc:
        chembl_err = f"unavailable ({exc.__class__.__name__})"

    # 2. ChEMBL target bioactivity sweep when molecule search succeeded cleanly with sparse results
    if len(collected) < cap // 2 and chembl_err is None:
        try:
            rt = _http_get_with_retry(
                "https://www.ebi.ac.uk/chembl/api/data/target/search.json",
                params={"q": clean_q, "limit": 2},
                timeout=(6, 18),
                retries=0,
            )
            if rt.status_code == 200:
                targets = (rt.json() or {}).get("targets") or []
                for t in targets[:1]:
                    tid = t.get("target_chembl_id")
                    if not tid:
                        continue
                    ra = _http_get_with_retry(
                        "https://www.ebi.ac.uk/chembl/api/data/activity.json",
                        params={"target_chembl_id": tid, "pchembl_value__gte": 5.0, "limit": min(40, cap)},
                        timeout=(6, 18),
                        retries=0,
                    )
                    if ra.status_code == 200:
                        for act in (ra.json() or {}).get("activities") or []:
                            smi = str(act.get("canonical_smiles") or "").strip()
                            if not smi or smi in seen:
                                continue
                            seen.add(smi)
                            cid = str(act.get("molecule_chembl_id") or "ChEMBL-Act").strip()
                            collected.append({"name": cid, "smiles": smi, "source": f"ChEMBL:{tid}"})
        except Exception:
            pass

    # 3. PubChem PUG-REST fallback when ChEMBL returned few/no hits or timed out
    pubchem_added = 0
    if len(collected) < max(5, cap // 4):
        fallback_started = time.monotonic()
        candidate_names: List[str] = [clean_q]
        seen_names: set[str] = {clean_q.lower()}
        try:
            ac_resp = requests.get(
                f"https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/{quote(clean_q)}/json",
                params={"limit": 20},
                headers=_HEADERS,
                timeout=(5, 8),
            )
            if ac_resp.status_code == 200:
                terms = ((ac_resp.json() or {}).get("dictionary_terms") or {}).get("compound") or []
                for term in terms:
                    nm = str(term or "").strip()
                    if nm and nm.lower() not in seen_names:
                        seen_names.add(nm.lower())
                        candidate_names.append(nm)
        except Exception:
            pass

        for nm in candidate_names[: min(12, cap)]:
            if len(collected) >= cap or (time.monotonic() - fallback_started) > 12.0:
                break
            try:
                pr = requests.get(
                    f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{quote(nm)}/property/CanonicalSMILES,ConnectivitySMILES/JSON",
                    headers=_HEADERS,
                    timeout=(4, 6),
                )
                if pr.status_code != 200:
                    continue
                props = ((pr.json() or {}).get("PropertyTable") or {}).get("Properties") or []
                for p in props[:1]:
                    smi = str(
                        p.get("CanonicalSMILES") or p.get("ConnectivitySMILES") or p.get("SMILES") or ""
                    ).strip()
                    if smi and smi not in seen:
                        seen.add(smi)
                        collected.append({"name": nm, "smiles": smi, "source": "PubChem"})
                        pubchem_added += 1
            except Exception:
                continue

    if chembl_err:
        if pubchem_added > 0:
            warnings.append(f"ChEMBL {chembl_err}; used PubChem fallback ({pubchem_added} candidates).")
        else:
            warnings.append(f"ChEMBL {chembl_err}; continuing with local & BRICS pools.")

    final_list = collected[:cap]
    if conn is not None and final_list:
        save_cache(conn, cache_key, {"candidates": final_list})

    return final_list, warnings


def generate_brics_scaffold_hops(
    seed_smiles_list: List[str],
    max_generated: int = 80,
    min_mw: float = 140.0,
    max_mw: float = 540.0,
) -> Dict[str, Any]:
    """Fragment seed compounds with BRICS and recombine into novel non-seed scaffolds."""
    seed_canons: set[str] = set()
    all_frags: set[str] = set()

    for raw in seed_smiles_list[:20]:
        if not raw or not raw.strip():
            continue
        try:
            mol, canon, _, _ = standardize_smiles(raw)
        except ValueError:
            continue
        seed_canons.add(canon)
        try:
            frags = BRICS.BRICSDecompose(mol, minFragmentSize=3, returnMols=False)
            for f in frags:
                if f:
                    all_frags.add(f)
        except Exception:
            continue

    if len(all_frags) < 2:
        raise ValueError("Need valid seed structures that decompose into at least 2 BRICS fragments.")

    frag_mols = [Chem.MolFromSmiles(f) for f in sorted(all_frags) if Chem.MolFromSmiles(f) is not None]
    if len(frag_mols) < 2:
        raise ValueError("Could not parse BRICS fragments.")

    cap = max(5, min(200, int(max_generated)))
    results: List[Dict[str, str]] = []
    seen_out: set[str] = set(seed_canons)

    builder = BRICS.BRICSBuild(frag_mols[:30], onlyCompleteMols=True)
    t0 = time.perf_counter()
    for prod in itertools.islice(builder, cap * 8):
        if time.perf_counter() - t0 > 3.5 or len(results) >= cap:
            break
        if prod is None:
            continue
        try:
            Chem.SanitizeMol(prod)
            mw = float(Descriptors.MolWt(prod))
            if not (min_mw <= mw <= max_mw):
                continue
            smi = Chem.MolToSmiles(prod, isomericSmiles=True)
            if "*" in smi:
                continue
            _, canon, _, _ = standardize_smiles(smi)
            if canon in seen_out:
                continue
            seen_out.add(canon)
            results.append(
                {
                    "name": f"BRICS-Hop-{len(results) + 1}",
                    "smiles": canon,
                    "source": "BRICS Scaffold Hop",
                }
            )
        except Exception:
            continue

    return {
        "seed_count": len(seed_canons),
        "fragment_count": len(frag_mols),
        "generated_count": len(results),
        "candidates": results,
    }


def compute_usrcat_vector(smiles: str) -> Optional[List[float]]:
    """Compute a 60D RDKit 3D USRCAT shape + pharmacophore descriptor vector from a fast ETKDGv3 conformer."""
    try:
        mol, _, _, _ = standardize_smiles(smiles)
        mol3d = Chem.AddHs(mol)
        params = AllChem.ETKDGv3()
        params.randomSeed = 42
        params.useSmallRingTorsions = True
        cid = AllChem.EmbedMolecule(mol3d, params)
        if cid < 0:
            cid = AllChem.EmbedMolecule(mol3d, randomSeed=42, useRandomCoords=True)
        if cid < 0:
            return None
        vec = list(rdMolDescriptors.GetUSRCAT(mol3d, confId=cid))
        return [float(x) if math.isfinite(x) else 0.0 for x in vec]
    except Exception:
        return None


def usrcat_similarity(v1: Optional[List[float]], v2: Optional[List[float]]) -> Optional[float]:
    """Compute normalized USRCAT similarity in (0, 1] using inverse mean Manhattan distance."""
    if not v1 or not v2 or len(v1) != len(v2):
        return None
    dist = sum(abs(a - b) for a, b in zip(v1, v2)) / float(len(v1))
    return round(1.0 / (1.0 + dist), 3)



def _load_patent_exclusion_fps(
    conn: sqlite3.Connection,
    exclude_doc2mol_ids: Optional[List[int]] = None,
    exclude_smiles: Optional[List[str]] = None,
) -> List[Tuple[str, Any]]:
    fps: List[Tuple[str, Any]] = []
    seen_canon: set[str] = set()

    for ext_id in exclude_doc2mol_ids or []:
        ext = get_doc2mol_extraction(conn, int(ext_id))
        if not ext:
            continue
        for c in ext.get("compounds") or []:
            smi = c.get("canonical_smiles") or ""
            if not smi or smi in seen_canon:
                continue
            mol = Chem.MolFromSmiles(smi)
            if mol is not None:
                seen_canon.add(smi)
                fp, _ = compute_morgan_and_maccs(mol)
                fps.append((f"{ext['document_title'][:22]}:{c.get('compound_id', '')}", fp))

    for raw in exclude_smiles or []:
        if not raw or not raw.strip():
            continue
        try:
            mol, canon, _, _ = standardize_smiles(raw)
        except ValueError:
            continue
        if canon in seen_canon:
            continue
        seen_canon.add(canon)
        fp, _ = compute_morgan_and_maccs(mol)
        fps.append((f"Ref:{canon[:16]}", fp))

    return fps


def _collect_local_agro_pool(conn: sqlite3.Connection, dom: str, limit: int = 250) -> List[Dict[str, str]]:
    """Sample balanced SMILES across synced local HRAC/FRAC/IRAC MoA, ApisTox, and EFSA/EU tables."""
    pool: List[Dict[str, str]] = []
    seen: set[str] = set()

    preferred_sys = (
        "HRAC" if dom == "agro_herbicide" else "FRAC" if dom == "agro_fungicide" else "IRAC" if dom == "agro_insecticide" else ""
    )
    moa_order = f"ORDER BY CASE WHEN system = '{preferred_sys}' THEN 0 ELSE 1 END, id ASC" if preferred_sys else "ORDER BY id ASC"
    moa_sql = f"SELECT active_name, system, group_code, canonical_smiles FROM mollab_agro_moa WHERE canonical_smiles != '' {moa_order} LIMIT ?"
    apis_sql = "SELECT name, agro_class, canonical_smiles FROM mollab_apistox WHERE canonical_smiles != '' ORDER BY id ASC LIMIT ?"
    efsa_sql = "SELECT substance_name, canonical_smiles FROM mollab_efsa_hazards WHERE canonical_smiles != '' ORDER BY id ASC LIMIT ?"

    moa_quota = max(1, int(limit * 0.64))
    apis_quota = max(1, int(limit * 0.26))
    efsa_quota = max(1, limit - moa_quota - apis_quota)

    def _extend_from_rows(rows: List[sqlite3.Row], builder: Any, cap: int) -> None:
        added = 0
        for r in rows:
            if len(pool) >= limit or added >= cap:
                break
            smi = r["canonical_smiles"]
            if not smi or smi in seen:
                continue
            seen.add(smi)
            pool.append(builder(r, smi))
            added += 1

    moa_builder = lambda r, smi: {"name": r["active_name"], "smiles": smi, "source": f"{r['system']} {r['group_code']}"}
    apis_builder = lambda r, smi: {"name": r["name"] or "ApisTox-Cmpd", "smiles": smi, "source": f"ApisTox ({r['agro_class'] or 'Agro'})"}
    efsa_builder = lambda r, smi: {"name": r["substance_name"] or "EFSA-Cmpd", "smiles": smi, "source": "EFSA OpenFoodTox"}

    # Pass 1: Draw balanced quotas from each synced dataset
    _extend_from_rows(conn.execute(moa_sql, (moa_quota,)).fetchall(), moa_builder, moa_quota)
    _extend_from_rows(conn.execute(apis_sql, (apis_quota,)).fetchall(), apis_builder, apis_quota)
    _extend_from_rows(conn.execute(efsa_sql, (efsa_quota,)).fetchall(), efsa_builder, efsa_quota)

    # Pass 2: Top up from remaining rows if any table had fewer entries than its quota
    if len(pool) < limit:
        _extend_from_rows(conn.execute(moa_sql, (limit,)).fetchall(), moa_builder, limit - len(pool))
    if len(pool) < limit:
        _extend_from_rows(conn.execute(apis_sql, (limit,)).fetchall(), apis_builder, limit - len(pool))
    if len(pool) < limit:
        _extend_from_rows(conn.execute(efsa_sql, (limit,)).fetchall(), efsa_builder, limit - len(pool))

    return pool[:limit]


def _murcko_core(smiles: str) -> str:
    try:
        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            return smiles
        core = MurckoScaffold.MurckoScaffoldSmiles(mol=mol)
        return core or smiles
    except Exception:
        return smiles


def run_wide_net_screen(
    conn: sqlite3.Connection,
    *,
    run_name: str = "",
    domain_profile: str = "agro_herbicide",
    include_starter_library: bool = True,
    include_local_agro_pool: bool = False,
    source_project_id: Optional[int] = None,
    custom_dataset_ids: Optional[List[int]] = None,
    custom_dataset_limit: int = 150,
    moa_group_code: str = "",
    uploaded_candidates: Optional[List[Dict[str, str]]] = None,
    working_set_candidates: Optional[List[Dict[str, str]]] = None,
    public_query: str = "",
    public_limit: int = 60,
    brics_seed_smiles: Optional[List[str]] = None,
    brics_max_generated: int = 60,
    reference_smiles: str = "",
    use_3d_usrcat: bool = True,
    exclude_doc2mol_ids: Optional[List[int]] = None,
    exclude_smiles: Optional[List[str]] = None,
    filter_patent_overlaps: bool = False,
    patent_tanimoto_cutoff: float = 0.60,
    qsar_model_id: Optional[int] = None,
    run_admet: bool = True,
    top_n: int = 30,
    alert_suites: Optional[List[str]] = None,
    prune_high_alerts: bool = False,
    prune_ecotox_hazards: bool = False,
    prune_pmt_vpvm: bool = False,
    prune_tfa_triazole: bool = False,
    prune_eu_non_approvable: bool = False,
    max_per_scaffold: int = 0,
    reward_scaffold_hops: bool = False,
    skip_moa_public_harvest: bool = False,
    required_smarts: str = "",
    custom_mw_min: Optional[float] = None,
    custom_mw_max: Optional[float] = None,
    custom_clogp_min: Optional[float] = None,
    custom_clogp_max: Optional[float] = None,
    custom_tpsa_max: Optional[float] = None,
    prune_in_planta_bottlenecks: bool = False,
    prune_high_herg: bool = False,
    prune_high_dili_ames: bool = False,
    require_cns_mpo_4: bool = False,
    prune_ema_era_risk: bool = False,
    ranking_mode: str = "composite",
    al_strategy: str = "balanced",
    enrich_ctx_top_hits: bool = False,
    ctx_top_n: int = 15,
) -> Dict[str, Any]:
    """Execute a 3-tier wide-net discovery funnel (multi-source ingest -> CPU RDKit & novelty -> 3D USRCAT + QSAR + GPU ADMET + MoA/Ecotox/In Planta/Pharma/AL)."""
    dom = normalize_domain_profile(domain_profile)
    is_agro_dom = dom.startswith("agro_")
    eff_ranking_mode = (ranking_mode or "composite").strip().lower()
    if eff_ranking_mode not in {"composite", "active_learning"}:
        eff_ranking_mode = "composite"
    eff_al_strategy = (al_strategy or "balanced").strip().lower()
    if eff_al_strategy not in {"exploit", "balanced", "explore"}:
        eff_al_strategy = "balanced"
    warnings: List[str] = []
    pool: List[Dict[str, str]] = []

    req_smarts = (required_smarts or "").strip()
    req_smarts_pat = None
    if req_smarts:
        req_smarts_pat = Chem.MolFromSmarts(req_smarts)
        if req_smarts_pat is None:
            raise ValueError(f"Invalid required SMARTS pattern: {req_smarts}")

    parsed_moa = parse_moa_code_spec(moa_group_code)
    ref_inputs: List[str] = []
    if (reference_smiles or "").strip():
        ref_inputs.append(reference_smiles.strip())
    if parsed_moa:
        for ms in get_moa_group_smiles(conn, moa_group_code, limit=5):
            if ms not in ref_inputs:
                ref_inputs.append(ms)

    if include_starter_library:
        pool.extend(AGRO_NP_STARTER_LIBRARY if is_agro_dom else PHARMA_STARTER_LIBRARY)

    if working_set_candidates:
        for ws in working_set_candidates:
            ws_smi = str(ws.get("smiles") or "").strip()
            if ws_smi:
                pool.append(
                    {
                        "name": str(ws.get("name") or "Working Set Compound").strip(),
                        "smiles": ws_smi,
                        "source": "Working Set",
                    }
                )

    if include_local_agro_pool:
        local_pool = _collect_local_agro_pool(conn, dom, limit=250)
        if local_pool:
            pool.extend(local_pool)
        else:
            warnings.append("Local Agro pool is empty; sync MoA / ApisTox / EFSA in Settings to expand local hits.")

    if source_project_id is not None:
        proj_row = conn.execute(
            "SELECT name FROM mollab_projects WHERE id = ?",
            (int(source_project_id),),
        ).fetchone()
        proj_label = str(proj_row["name"]) if proj_row else f"Project #{source_project_id}"
        proj_rows = conn.execute(
            "SELECT name, canonical_smiles FROM mollab_compounds WHERE project_id = ? AND canonical_smiles != '' ORDER BY id DESC LIMIT 500",
            (int(source_project_id),),
        ).fetchall()
        if proj_rows:
            for r in proj_rows:
                pool.append(
                    {
                        "name": str(r["name"] or "Saved Compound"),
                        "smiles": str(r["canonical_smiles"]),
                        "source": f"Project: {proj_label}",
                    }
                )
        else:
            warnings.append(f"Project '{proj_label}' has no saved compounds yet.")

    if custom_dataset_ids:
        ds_cands, ds_warns = retrieve_custom_dataset_candidates(
            conn,
            custom_dataset_ids,
            reference_smiles=reference_smiles,
            reference_smiles_list=ref_inputs,
            limit_per_dataset=custom_dataset_limit,
            mw_min=custom_mw_min,
            mw_max=custom_mw_max,
            clogp_min=custom_clogp_min,
            clogp_max=custom_clogp_max,
            tpsa_max=custom_tpsa_max,
            required_smarts=req_smarts,
        )
        pool.extend(ds_cands)
        warnings.extend(ds_warns)

    if uploaded_candidates:
        pool.extend(uploaded_candidates)

    eff_public_query = (public_query or "").strip()
    if not eff_public_query and parsed_moa and not skip_moa_public_harvest:
        hint = CHEMBL_MOA_TARGET_HINTS.get(parsed_moa)
        eff_public_query = hint[0] if hint else ""

    if eff_public_query:
        pub_hits, pub_warns = harvest_public_candidates(eff_public_query, limit=public_limit, conn=conn)
        pool.extend(pub_hits)
        warnings.extend(pub_warns)

    clean_seeds = [s.strip() for s in (brics_seed_smiles or []) if s and s.strip()]
    if clean_seeds:
        try:
            brics_res = generate_brics_scaffold_hops(clean_seeds, max_generated=brics_max_generated)
            pool.extend(brics_res["candidates"])
        except Exception as exc:
            warnings.append(f"BRICS scaffold hopping skipped: {exc}")

    if not pool:
        raise ValueError("Enable a starter/local pool, upload SDF/CSV/SMILES, query ChEMBL, or supply BRICS seeds.")

    raw_input_count = len(pool)

    # Deduplicate + RDKit Tier 1
    patent_fps = _load_patent_exclusion_fps(conn, exclude_doc2mol_ids, exclude_smiles)

    ref_canon = ""
    ref_fps: List[Any] = []
    ref_usrcat_vecs: List[List[float]] = []

    for idx_r, r_raw in enumerate(ref_inputs[:6]):
        try:
            r_mol, r_canon, _, _ = standardize_smiles(r_raw)
        except ValueError as exc:
            if idx_r == 0 and (reference_smiles or "").strip():
                raise ValueError(f"Invalid reference SMILES: {exc}") from exc
            continue
        if not ref_canon:
            ref_canon = r_canon
        rf, _ = compute_morgan_and_maccs(r_mol)
        ref_fps.append(rf)
        if use_3d_usrcat:
            uv = compute_usrcat_vector(r_canon)
            if uv is not None:
                ref_usrcat_vecs.append(uv)

    tier1_records: List[Dict[str, Any]] = []
    seen_canon: set[str] = set()
    invalid_count = 0
    patent_filtered_count = 0
    alerts_pruned_count = 0
    smarts_filtered_count = 0

    for item in pool:
        raw_smi = (item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        try:
            prof = compute_full_rdkit_profile(raw_smi, name=item.get("name") or None)
        except ValueError:
            invalid_count += 1
            continue

        canon = prof["canonical_smiles"]
        if canon in seen_canon:
            continue
        seen_canon.add(canon)

        mol = prof.pop("mol")
        if req_smarts_pat is not None and not mol.HasSubstructMatch(req_smarts_pat):
            smarts_filtered_count += 1
            continue
        alerts, _, _ = evaluate_structural_alerts(
            mol,
            conn=conn,
            suites=alert_suites,
            domain_profile=dom,
            include_per_alert_svg=False,
        )
        prof["alerts"] = alerts
        high_alerts_cnt = sum(1 for a in alerts if a.get("severity") == "high")
        if prune_high_alerts and high_alerts_cnt > 0:
            alerts_pruned_count += 1
            continue

        fp, _ = compute_morgan_and_maccs(mol)
        agro_blk = compute_agro_profile(prof, None)

        max_pat_sim = 0.0
        nearest_pat_label = ""
        for p_label, p_fp in patent_fps:
            sim = float(DataStructs.TanimotoSimilarity(fp, p_fp))
            if sim > max_pat_sim:
                max_pat_sim = sim
                nearest_pat_label = p_label
        max_pat_sim = round(max_pat_sim, 3)

        if patent_fps and filter_patent_overlaps and max_pat_sim > float(patent_tanimoto_cutoff):
            patent_filtered_count += 1
            continue

        if not patent_fps:
            novelty_flag = "No Patent Filter"
        elif max_pat_sim < 0.45:
            novelty_flag = "Novel (<0.45)"
        elif max_pat_sim <= float(patent_tanimoto_cutoff):
            novelty_flag = "Scaffold Hop"
        else:
            novelty_flag = f"Overlap ({max_pat_sim:.2f})"

        sim_2d = (
            round(max(float(DataStructs.TanimotoSimilarity(fp, rf)) for rf in ref_fps), 3)
            if ref_fps
            else None
        )
        t1_score = score_for_domain_profile(prof, None, dom, agro_blk=agro_blk)

        tier1_records.append(
            {
                "name": prof["name"],
                "source": item.get("source") or "Library",
                "canonical_smiles": canon,
                "prof": prof,
                "agro": agro_blk,
                "tanimoto_2d": sim_2d,
                "max_patent_tanimoto": max_pat_sim if patent_fps else None,
                "nearest_patent_ref": nearest_pat_label,
                "patent_novelty_flag": novelty_flag,
                "t1_score": t1_score,
                "high_alerts_count": high_alerts_cnt,
                "alert_tags": [f"[{a.get('severity', 'medium').upper()}] {a['catalog']}: {a['description']}" for a in alerts[:3]],
            }
        )

    valid_unique_count = len(seen_canon)
    tier1_survivor_count = len(tier1_records)
    if not tier1_records:
        raise ValueError("No valid candidates survived Tier 1 RDKit / patent filtering.")

    # Pre-rank Tier 1 survivors so Tier 2 GPU ADMET + 3D USRCAT stays responsive (<80 mols)
    tier1_records.sort(
        key=lambda r: (
            r["t1_score"] + (15.0 * (r["tanimoto_2d"] or 0.0)) + (10.0 * (1.0 - (r["max_patent_tanimoto"] or 0.0)))
        ),
        reverse=True,
    )
    cap_hits = max(5, min(80, int(top_n)))
    tier2_pool = tier1_records[: max(cap_hits * 2, 40)]

    t2_smiles = [r["canonical_smiles"] for r in tier2_pool]
    profiles_map = {r["canonical_smiles"]: r["prof"] for r in tier2_pool}

    admet_map: Dict[str, Dict[str, Any]] = {}
    admet_device = ""
    if run_admet and t2_smiles:
        admet_map = predict_admet_batch(conn, t2_smiles, force=False, profiles_by_smiles=profiles_map)
        for blk in admet_map.values():
            if blk.get("available") and blk.get("device"):
                admet_device = str(blk["device"])
                break

    hazard_sum_map = screen_crop_hazard_summary_batch(conn, t2_smiles)
    moa_sum_map = predict_moa_batch(conn, t2_smiles)
    try:
        from .moa_ml import score_moa_ood_batch

        moa_ml_map = score_moa_ood_batch(conn, t2_smiles)
    except Exception:
        moa_ml_map = {}

    qsar_map: Dict[str, Dict[str, Any]] = {}
    qsar_meta_info: Dict[str, Any] = {}
    qsar_target_name = ""
    qsar_target_units = ""
    if qsar_model_id is not None and t2_smiles:
        try:
            q_row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(qsar_model_id),)).fetchone()
            if q_row is not None:
                q_bundle = _ensure_qsar_bundle(conn, q_row)
                q_keys = q_row.keys()
                qsar_target_name = str(
                    (q_row["target_name"] if "target_name" in q_keys and q_row["target_name"] else None)
                    or (q_row["name"] if "name" in q_keys else "")
                    or "QSAR"
                )
                qsar_target_units = str(q_bundle.get("target_units") or "")
                qsar_meta_info = {
                    "task_type": q_bundle.get("task_type", "regression"),
                    "higher_is_better": bool(q_bundle.get("higher_is_better", True)),
                    "is_pchembl_scale": bool(q_bundle.get("is_pchembl_scale", True)),
                    "target_min": float(q_bundle.get("target_min", 4.0)),
                    "target_max": float(q_bundle.get("target_max", 9.0)),
                }
            qsar_map = predict_with_qsar(conn, int(qsar_model_id), t2_smiles)
        except Exception as exc:
            warnings.append(f"QSAR scoring skipped: {exc}")

    hits: List[Dict[str, Any]] = []
    ecotox_pruned_count = 0
    reg_pruned_count = 0
    in_planta_pruned_count = 0
    pharma_pruned_count = 0
    for r in tier2_pool:
        canon = r["canonical_smiles"]
        prof = r["prof"]
        d = prof["descriptors"]
        rules = prof["rules"]
        ad_blk = admet_map.get(canon) or {}
        raw = ad_blk.get("raw") or {}
        agro_blk = compute_agro_profile(prof, raw if raw else None)
        dom_score = score_for_domain_profile(prof, raw if raw else None, dom, agro_blk=agro_blk)

        hz = hazard_sum_map.get(canon) or {}
        moa = moa_sum_map.get(canon) or {}
        moa_ml = moa_ml_map.get(canon) or {}
        nearest_moa_sim = float(moa.get("moa_similarity") or 0.0)
        ood_novel_score: Optional[float] = None
        if moa_ml:
            max_p = float(moa_ml.get("ml_moa_prob") or 0.0)
            h_norm = float(moa_ml.get("ood_entropy_norm") or 1.0)
            ood_novel_score = round(
                max(0.0, min(100.0, 100.0 * (0.45 * (1.0 - nearest_moa_sim) + 0.35 * (1.0 - max_p) + 0.20 * h_norm))),
                1,
            )
        bee_risk = hz.get("bee_tox_risk")
        aq_lvl = hz.get("aquatic_ecotox_level")
        reg_flag = hz.get("regulatory_flag")

        if prune_ecotox_hazards:
            is_reg_ban = bool(reg_flag and any(k in reg_flag.lower() for k in ("non-approved", "banned", "pop")))
            if bee_risk == "High" or aq_lvl == "High" or is_reg_ban:
                ecotox_pruned_count += 1
                continue

        # Tier-2 Pharma metrics & elimination gates
        herg_prob_val = round(float(raw["hERG"]), 3) if "hERG" in raw else None
        dili_prob_val = round(float(raw["DILI"]), 3) if "DILI" in raw else None
        ames_prob_val = round(float(raw["AMES"]), 3) if "AMES" in raw else None
        cns_mpo_val: Optional[float] = (
            round(float(d["cns_mpo"]), 2) if d.get("cns_mpo") is not None else None
        )
        ema_era_pec_ug_l: Optional[float] = None
        ema_era_pbt_triggered: Optional[bool] = None
        ema_era_rq_refined: Optional[float] = None

        if not is_agro_dom:
            try:
                ema_res = compute_ema_era_assessment(
                    clogp=float(d["clogp"]),
                    min_aq_ec50_mg_l=float(hz.get("min_aquatic_mg_l") or 10.0),
                )
                ema_era_pec_ug_l = round(float(ema_res.get("pec_sw_ug_l") or 0.0), 4)
                ema_era_pbt_triggered = bool(ema_res.get("pbt_screen_triggered"))
                ema_era_rq_refined = round(float(ema_res.get("rq_refined") or 0.0), 4)
            except Exception:
                pass

            if prune_high_herg and herg_prob_val is not None and herg_prob_val > 0.50:
                pharma_pruned_count += 1
                continue
            if prune_high_dili_ames and (
                (dili_prob_val is not None and dili_prob_val > 0.50)
                or (ames_prob_val is not None and ames_prob_val > 0.50)
            ):
                pharma_pruned_count += 1
                continue
            if require_cns_mpo_4 and cns_mpo_val is not None and cns_mpo_val < 4.0:
                pharma_pruned_count += 1
                continue
            if prune_ema_era_risk and (
                bool(ema_era_pbt_triggered)
                or (ema_era_rq_refined is not None and ema_era_rq_refined >= 1.0)
            ):
                pharma_pruned_count += 1
                continue

        # Tier-2 Agro In Planta 6-barrier translation scoring
        in_planta_score: Optional[float] = None
        in_planta_verdict: Optional[str] = None
        in_planta_bottleneck: Optional[str] = None
        if is_agro_dom:
            try:
                from .plant_translation import diagnose_in_vitro_to_plant

                ip_res = diagnose_in_vitro_to_plant(
                    {
                        "smiles": canon,
                        "name": r["name"],
                        "include_pro_ester_comparison": False,
                    }
                )
                ip_score_raw = (
                    ip_res.get("overall_translation_score")
                    if ip_res.get("overall_translation_score") is not None
                    else ip_res.get("overall_score")
                )
                in_planta_score = round(float(ip_score_raw or 0.0), 1)
                in_planta_verdict = str(ip_res.get("verdict") or "")
                pb_title = str(
                    ip_res.get("primary_bottleneck_plain")
                    or ip_res.get("primary_bottleneck_label")
                    or ""
                ).strip()
                if not pb_title and isinstance(ip_res.get("barriers"), list) and ip_res["barriers"]:
                    pb = min(ip_res["barriers"], key=lambda b: float(b.get("score") or 0.0))
                    pb_title = str(pb.get("plain_title") or pb.get("title") or "").strip()
                in_planta_bottleneck = pb_title or None
            except Exception:
                pass
            if prune_in_planta_bottlenecks and in_planta_verdict == "translation_bottleneck":
                in_planta_pruned_count += 1
                continue

        # Phase 1 Environmental Fate, PMT/vPvM, TFA/Triazole & EU/US/Brazil Regulatory Screening
        pmt_status: Optional[str] = None
        gus_score_val: Optional[float] = None
        eu_verdict: Optional[str] = None
        us_verdict: Optional[str] = None
        brazil_class: Optional[str] = None
        tfa_or_triazole_flag = False
        aquatic_rq: Optional[float] = None
        bee_rq: Optional[float] = None

        if dom.startswith("agro_") or prune_pmt_vpvm or prune_tfa_triazole or prune_eu_non_approvable:
            mol_c = Chem.MolFromSmiles(canon)
            ed_blk = compute_endocrine_disruption(raw if raw else None)
            alerts_c = prof.get("alerts") or []
            fate_c = compute_environmental_fate_summary(
                mol_c,
                d,
                prof["ionization"],
                alerts_c,
                admet_raw=raw if raw else None,
                endocrine_blk=ed_blk,
                canon_smiles=canon,
            )
            pmt_status = str(fate_c.get("pmt_status") or "Low")
            gus_score_val = round(float(fate_c.get("gus_score") or 0.0), 2)
            tfa_or_triazole_flag = bool(fate_c.get("tfa_precursor") or fate_c.get("triazole_precursor"))
            mini_hz = (
                {"efsa_regulatory": {"banned_or_flagged_proximity": bool(reg_flag and any(k in reg_flag.lower() for k in ("non-approved", "banned", "pop")))}}
                if reg_flag
                else {}
            )
            exp_c = compute_tier1_exposure_and_risk(
                application_rate_g_ha=100.0,
                use_pattern="foliar_spray",
                soil_ph=6.5,
                num_applications=1,
                buffer_zone_m=5.0,
                fate_summary=fate_c,
                desc=d,
                ion=prof["ionization"],
                alerts=alerts_c,
                hazard_ds=mini_hz,
                admet_raw=raw if raw else None,
                canon_smiles=canon,
            )
            aquatic_rq = round(float(exp_c.get("aquatic_rq") or 0.0), 4)
            bee_rq = round(float(exp_c.get("bee_rq_beerex") or 0.0), 3)
            jurs_c, _, _ = build_jurisdiction_scorecard(
                fate_summary=fate_c,
                exposure=exp_c,
                degradates=[],
                alerts=alerts_c,
                admet_raw=raw if raw else None,
                endocrine_blk=ed_blk,
                hazard_ds=mini_hz,
                agro_blk=agro_blk,
            )
            jmap = {j["jurisdiction"]: j["verdict"] for j in jurs_c}
            eu_verdict = jmap.get("EU")
            us_verdict = jmap.get("US")
            brazil_class = jmap.get("Brazil")

            if prune_pmt_vpvm and pmt_status and ("vPvM" in pmt_status or "PMT" in pmt_status):
                reg_pruned_count += 1
                continue
            if prune_tfa_triazole and tfa_or_triazole_flag:
                reg_pruned_count += 1
                continue
            if prune_eu_non_approvable and eu_verdict and "Not Approvable" in eu_verdict:
                reg_pruned_count += 1
                continue

        usrcat_sim_val: Optional[float] = None
        if ref_usrcat_vecs:
            cand_vec = compute_usrcat_vector(canon)
            if cand_vec is not None:
                sims_3d = [s for s in (usrcat_similarity(rv, cand_vec) for rv in ref_usrcat_vecs) if s is not None]
                if sims_3d:
                    usrcat_sim_val = max(sims_3d)

        q_pred = qsar_map.get(canon) or {}
        pred_pchembl = q_pred.get("predicted_pchembl")
        qsar_unc = q_pred.get("uncertainty")
        qsar_ci_low = q_pred.get("ci_low")
        qsar_ci_high = q_pred.get("ci_high")
        qsar_ad_status = q_pred.get("qsar_ad_status")
        qsar_train_sim = q_pred.get("qsar_train_sim")

        # Weighted composite discovery score (0-100)
        comp = 0.55 * dom_score
        if pred_pchembl is not None:
            q_task = qsar_meta_info.get("task_type", "regression")
            q_higher = bool(qsar_meta_info.get("higher_is_better", True))
            q_is_pchembl = bool(qsar_meta_info.get("is_pchembl_scale", True))
            if q_task == "classification":
                norm_q = max(0.0, min(1.0, float(pred_pchembl)))
                if not q_higher:
                    norm_q = 1.0 - norm_q
            elif q_is_pchembl and q_higher:
                norm_q = max(0.0, min(1.0, (float(pred_pchembl) - 4.0) / 5.0))
            else:
                lo = float(qsar_meta_info.get("target_min", 0.0))
                hi = float(qsar_meta_info.get("target_max", 1.0))
                span = max(0.5, hi - lo)
                norm_q = max(0.0, min(1.0, (float(pred_pchembl) - lo) / span))
                if not q_higher:
                    norm_q = 1.0 - norm_q
            pot_pts = norm_q * 100.0
            comp += 0.25 * pot_pts
        elif usrcat_sim_val is not None:
            comp += 0.25 * (float(usrcat_sim_val) * 100.0)
        elif r["tanimoto_2d"] is not None:
            comp += 0.25 * (float(r["tanimoto_2d"]) * 100.0)
        else:
            comp += 0.25 * dom_score

        if r["max_patent_tanimoto"] is not None:
            nov_pts = max(0.0, min(1.0, 1.0 - float(r["max_patent_tanimoto"]))) * 100.0
            comp += 0.20 * nov_pts
        elif r["source"] == "BRICS Scaffold Hop":
            comp += 16.0
        else:
            comp += 0.20 * dom_score

        # Clean-active hazard & regulatory safety adjustments + 3D/2D scaffold-hop bonus
        if bee_risk == "High":
            comp -= 8.0
        if aq_lvl == "High":
            comp -= 8.0
        if reg_flag and any(k in reg_flag.lower() for k in ("non-approved", "banned", "pop")):
            comp -= 12.0
        if agro_blk.get("endocrine_risk_level") == "High":
            comp -= 6.0
        if pmt_status and ("vPvM" in pmt_status or "PMT" in pmt_status):
            comp -= 6.0
        if tfa_or_triazole_flag:
            comp -= 4.0
        if in_planta_verdict == "likely_translates":
            comp += 4.0
        elif in_planta_verdict == "translation_bottleneck":
            comp -= 5.0
        if reward_scaffold_hops and usrcat_sim_val is not None and r["tanimoto_2d"] is not None:
            hop_delta = max(0.0, float(usrcat_sim_val) - float(r["tanimoto_2d"]))
            comp += min(12.0, hop_delta * 25.0)
        comp = max(0.0, min(100.0, comp))

        hits.append(
            {
                "rank": 0,
                "name": r["name"],
                "source": r["source"],
                "canonical_smiles": canon,
                "svg": prof["svg"],
                "composite_score": round(comp, 1),
                "domain_score": dom_score,
                "mw": d["mw"],
                "clogp": d["clogp"],
                "tpsa": d["tpsa"],
                "qed": d["qed"],
                "sa_score": d["sa_score"],
                "lipinski_pass": bool(rules["lipinski_pass"]),
                "alerts_count": len(prof.get("alerts") or []),
                "high_alerts_count": int(r.get("high_alerts_count", 0)),
                "alert_tags": list(r.get("alert_tags") or []),
                "tanimoto_2d": r["tanimoto_2d"],
                "usrcat_sim": usrcat_sim_val,
                "max_patent_tanimoto": r["max_patent_tanimoto"],
                "patent_novelty_flag": r["patent_novelty_flag"],
                "nearest_patent_ref": r["nearest_patent_ref"],
                "predicted_pchembl": pred_pchembl,
                "qsar_uncertainty": qsar_unc,
                "qsar_ci_low": qsar_ci_low,
                "qsar_ci_high": qsar_ci_high,
                "qsar_ad_status": qsar_ad_status,
                "qsar_train_sim": qsar_train_sim,
                "herg_prob": round(float(raw["hERG"]), 3) if "hERG" in raw else None,
                "dili_prob": round(float(raw["DILI"]), 3) if "DILI" in raw else None,
                "ames_prob": round(float(raw["AMES"]), 3) if "AMES" in raw else None,
                "ld50_zhu": round(float(raw["LD50_Zhu"]), 2) if "LD50_Zhu" in raw else None,
                "bioavailability_prob": round(float(raw["Bioavailability_Ma"]), 3) if "Bioavailability_Ma" in raw else None,
                "agro": agro_blk,
                "murcko_scaffold": _murcko_core(canon),
                "scaffold_cluster": "",
                "moa_code": moa.get("moa_code"),
                "moa_label": moa.get("moa_label"),
                "moa_nearest_active": moa.get("moa_nearest_active"),
                "moa_similarity": moa.get("moa_similarity"),
                "moa_resistance_risk": moa.get("moa_resistance_risk"),
                "novel_moa_flag": bool(moa.get("novel_moa_flag", False)),
                "ml_moa_code": moa_ml.get("ml_moa_code"),
                "ml_moa_prob": moa_ml.get("ml_moa_prob"),
                "ood_novel_moa_score": ood_novel_score,
                "bee_tox_risk": bee_risk,
                "bee_tox_prob": hz.get("bee_tox_prob"),
                "aquatic_ecotox_level": aq_lvl,
                "min_aquatic_mg_l": hz.get("min_aquatic_mg_l"),
                "regulatory_flag": reg_flag,
                "dtxsid": hz.get("dtxsid"),
                "pmt_status": pmt_status,
                "gus_score": gus_score_val,
                "eu_verdict": eu_verdict,
                "us_verdict": us_verdict,
                "brazil_class": brazil_class,
                "tfa_or_triazole_flag": tfa_or_triazole_flag,
                "aquatic_rq": aquatic_rq,
                "bee_rq": bee_rq,
                "cns_mpo": cns_mpo_val,
                "in_planta_score": in_planta_score,
                "in_planta_verdict": in_planta_verdict,
                "in_planta_bottleneck": in_planta_bottleneck,
                "ema_era_pec_ug_l": ema_era_pec_ug_l,
                "ema_era_pbt_triggered": ema_era_pbt_triggered,
                "ema_era_rq_refined": ema_era_rq_refined,
                "al_selection_tag": None,
                "al_acquisition_score": None,
                "al_rationale": None,
            }
        )

    al_used = False
    if eff_ranking_mode == "active_learning":
        scored_indices = [i for i, h in enumerate(hits) if h.get("predicted_pchembl") is not None]
        if qsar_model_id is None or not scored_indices:
            warnings.append("Active-Learning ranking requires a QSAR model; fell back to Composite MPO ranking.")
            hits.sort(key=lambda h: h["composite_score"], reverse=True)
        else:
            al_used = True
            strat_beta = {"exploit": 0.20, "balanced": 0.50, "explore": 0.85}[eff_al_strategy]
            div_w = 0.35
            q_higher = bool(qsar_meta_info.get("higher_is_better", True))
            tgt_lbl = qsar_target_name or "QSAR target"

            def _zscore(vals: List[float]) -> List[float]:
                n_v = len(vals)
                if n_v <= 1:
                    return [0.0] * n_v
                mean_v = sum(vals) / n_v
                var_v = sum((v - mean_v) ** 2 for v in vals) / n_v
                sd_v = math.sqrt(var_v)
                if sd_v < 1e-8:
                    return [0.0] * n_v
                return [(v - mean_v) / sd_v for v in vals]

            y_raw = [float(hits[i]["predicted_pchembl"]) for i in scored_indices]
            u_raw = [float(hits[i].get("qsar_uncertainty") or 0.0) for i in scored_indices]
            nov_raw = [1.0 - float(hits[i].get("qsar_train_sim") or 0.0) for i in scored_indices]

            z_y = _zscore(y_raw)
            if not q_higher:
                z_y = [-v for v in z_y]
            z_u = _zscore(u_raw)
            z_nov = _zscore(nov_raw)
            z_exp = [0.65 * z_u[k] + 0.35 * z_nov[k] for k in range(len(scored_indices))]
            base_acq = [
                (1.0 - strat_beta) * z_y[k] + strat_beta * z_exp[k] + 0.15 * (float(hits[scored_indices[k]].get("qed") or 0.5) - 0.5)
                for k in range(len(scored_indices))
            ]
            fp_list: List[Any] = []
            for idx_h in scored_indices:
                hmol = Chem.MolFromSmiles(hits[idx_h]["canonical_smiles"])
                fp_list.append(AllChem.GetMorganFingerprintAsBitVect(hmol, 2, nBits=2048) if hmol else None)

            remaining_k = list(range(len(scored_indices)))
            selected_k: List[int] = []
            ordered_hits: List[Dict[str, Any]] = []
            while remaining_k:
                best_k = remaining_k[0]
                best_eff = -1e9
                for k in remaining_k:
                    if not selected_k or fp_list[k] is None:
                        max_sim = 0.0
                    else:
                        max_sim = max(
                            DataStructs.TanimotoSimilarity(fp_list[k], fp_list[j]) if fp_list[j] is not None else 0.0
                            for j in selected_k
                        )
                    eff = base_acq[k] - div_w * max_sim
                    if eff > best_eff:
                        best_eff = eff
                        best_k = k
                selected_k.append(best_k)
                remaining_k.remove(best_k)
                h_obj = hits[scored_indices[best_k]]
                ex_v = z_y[best_k]
                un_v = z_exp[best_k]
                if ex_v >= un_v + 0.35:
                    tag = "Exploit"
                    rat = f"Strong predicted {tgt_lbl} ({h_obj['predicted_pchembl']:.2f}) with batch diversity."
                elif un_v >= ex_v + 0.35:
                    tag = "Explore"
                    rat = f"High uncertainty (±{float(h_obj.get('qsar_uncertainty') or 0.0):.2f}) / novelty (sim {float(h_obj.get('qsar_train_sim') or 0.0):.2f})."
                else:
                    tag = "Balanced"
                    rat = f"Balances {tgt_lbl} ({h_obj['predicted_pchembl']:.2f}) with uncertainty reduction."
                h_obj["al_selection_tag"] = tag
                h_obj["al_acquisition_score"] = round(float(best_eff), 3)
                h_obj["al_rationale"] = rat
                ordered_hits.append(h_obj)

            unscored_hits = [h for h in hits if h.get("predicted_pchembl") is None]
            unscored_hits.sort(key=lambda h: h["composite_score"], reverse=True)
            hits = ordered_hits + unscored_hits
    else:
        hits.sort(key=lambda h: h["composite_score"], reverse=True)

    # Assign Murcko scaffold cluster IDs (S1, S2, ...) by top-scoring member & optionally cap per core
    core_to_cluster: Dict[str, str] = {}
    core_counts: Dict[str, int] = {}
    diversified_hits: List[Dict[str, Any]] = []
    scaffold_capped_count = 0
    for h in hits:
        core = h["murcko_scaffold"] or h["canonical_smiles"]
        if core not in core_to_cluster:
            core_to_cluster[core] = f"S{len(core_to_cluster) + 1}"
        h["scaffold_cluster"] = core_to_cluster[core]
        if max_per_scaffold > 0 and core_counts.get(core, 0) >= int(max_per_scaffold):
            scaffold_capped_count += 1
            continue
        core_counts[core] = core_counts.get(core, 0) + 1
        diversified_hits.append(h)

    top_hits = diversified_hits[:cap_hits]
    for i, h in enumerate(top_hits, start=1):
        h["rank"] = i

    ctx_enriched_count = 0
    if enrich_ctx_top_hits and top_hits:
        try:
            from .epa_ctx import enrich_discovery_hits_with_ctx

            ctx_res = enrich_discovery_hits_with_ctx(conn, top_hits, max_hits=max(1, min(25, int(ctx_top_n or 15))))
            if not ctx_res.get("configured"):
                warnings.append("EPA CTX enrichment skipped: CTX_API_KEY is not configured in .env.")
            else:
                ctx_enriched_count = int(ctx_res.get("enriched") or 0)
        except Exception as exc:
            warnings.append(f"EPA CTX enrichment encountered an error: {exc}")

    unique_scaffolds_count = len({h["scaffold_cluster"] for h in top_hits})
    source_counts: Dict[str, int] = {}
    for item in pool:
        src_label = str(item.get("source") or "Library").strip() or "Library"
        source_counts[src_label] = source_counts.get(src_label, 0) + 1
    clean_run_name = (run_name or "").strip() or f"{dom} Screen ({len(top_hits)} hits)"
    summary = {
        "raw_input_count": raw_input_count,
        "invalid_count": invalid_count,
        "valid_unique_count": valid_unique_count,
        "patent_filtered_count": patent_filtered_count,
        "smarts_filtered_count": smarts_filtered_count,
        "alerts_pruned_count": alerts_pruned_count,
        "ecotox_pruned_count": ecotox_pruned_count,
        "reg_pruned_count": reg_pruned_count,
        "in_planta_pruned_count": in_planta_pruned_count,
        "pharma_pruned_count": pharma_pruned_count,
        "scaffold_capped_count": scaffold_capped_count,
        "unique_scaffolds_count": unique_scaffolds_count,
        "tier1_survivor_count": tier1_survivor_count,
        "tier2_scored_count": len(tier2_pool),
        "returned_count": len(top_hits),
        "admet_device": admet_device,
        "qsar_model_id": qsar_model_id,
        "qsar_target_name": qsar_target_name or None,
        "qsar_target_units": qsar_target_units or None,
        "ranking_mode": "active_learning" if al_used else "composite",
        "al_strategy": eff_al_strategy if al_used else None,
        "used_usrcat": len(ref_usrcat_vecs) > 0,
        "moa_group_code": moa_group_code or None,
        "reference_count": len(ref_fps),
        "reward_scaffold_hops": bool(reward_scaffold_hops),
        "ctx_enriched_count": ctx_enriched_count,
        "source_counts": source_counts,
    }

    now = datetime.now(timezone.utc).isoformat()
    result_payload = {
        "run_name": clean_run_name,
        "domain_profile": dom,
        "reference_smiles": ref_canon or None,
        "summary": summary,
        "warnings": warnings,
        "hits": top_hits,
        "created_at": now,
    }

    cur = conn.execute(
        """
        INSERT INTO mollab_discovery_runs (
            run_name, domain_profile, input_count, returned_count,
            summary_json, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            clean_run_name,
            dom,
            raw_input_count,
            len(top_hits),
            json.dumps(summary),
            json.dumps(result_payload),
            now,
        ),
    )
    conn.commit()
    result_payload["id"] = int(cur.lastrowid)
    return result_payload


def list_discovery_runs(conn: sqlite3.Connection, limit: int = 30) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, run_name, domain_profile, input_count, returned_count, summary_json, created_at
        FROM mollab_discovery_runs
        ORDER BY created_at DESC, id DESC
        LIMIT ?
        """,
        (max(1, min(100, int(limit))),),
    ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        out.append(
            {
                "id": int(r["id"]),
                "run_name": r["run_name"],
                "domain_profile": r["domain_profile"],
                "input_count": int(r["input_count"]),
                "returned_count": int(r["returned_count"]),
                "summary": json.loads(r["summary_json"] or "{}"),
                "created_at": r["created_at"],
            }
        )
    return out


def get_discovery_run(conn: sqlite3.Connection, run_id: int) -> Optional[Dict[str, Any]]:
    row = conn.execute("SELECT * FROM mollab_discovery_runs WHERE id = ?", (int(run_id),)).fetchone()
    if not row:
        return None
    payload = json.loads(row["payload_json"])
    payload["id"] = int(row["id"])
    payload["created_at"] = row["created_at"]
    return payload


def delete_discovery_run(conn: sqlite3.Connection, run_id: int) -> bool:
    cur = conn.execute("DELETE FROM mollab_discovery_runs WHERE id = ?", (int(run_id),))
    conn.commit()
    return cur.rowcount > 0
