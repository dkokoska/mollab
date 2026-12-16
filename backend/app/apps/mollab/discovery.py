import csv
from datetime import datetime, timezone
import io
import itertools
import json
import math
import re
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import requests
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, BRICS, Descriptors, rdMolDescriptors
from rdkit.Chem.Scaffolds import MurckoScaffold
from scipy.stats import spearmanr
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge, RidgeCV
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, roc_auc_score
from sklearn.model_selection import GroupKFold, KFold, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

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
from .doc2mol import get_doc2mol_extraction, parse_pchembl_from_assay
from .env_fate import (
    build_jurisdiction_scorecard,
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

_QSAR_LOCK = threading.Lock()
_QSAR_CACHE: Dict[Tuple[int, str], Dict[str, Any]] = {}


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


def harvest_public_candidates(query: str, limit: int = 80) -> Tuple[List[Dict[str, str]], List[str]]:
    """Query ChEMBL molecule search + PubChem fallback for broad discovery candidates."""
    clean_q = (query or "").strip()
    if not clean_q:
        return [], []

    cap = max(5, min(150, int(limit)))
    collected: List[Dict[str, str]] = []
    warnings: List[str] = []
    seen: set[str] = set()

    # 1. ChEMBL molecule search
    try:
        r = requests.get(
            "https://www.ebi.ac.uk/chembl/api/data/molecule/search.json",
            params={"q": clean_q, "limit": min(cap, 60)},
            headers=_HEADERS,
            timeout=10,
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
                collected.append({"name": nm or m.get("molecule_chembl_id", "ChEMBL Hit"), "smiles": smi, "source": "ChEMBL"})
        else:
            warnings.append(f"ChEMBL search HTTP {r.status_code}")
    except Exception as exc:
        warnings.append(f"ChEMBL search skipped: {exc}")

    # 2. ChEMBL target bioactivity sweep when molecule text returns sparse results
    if len(collected) < cap // 2:
        try:
            rt = requests.get(
                "https://www.ebi.ac.uk/chembl/api/data/target/search.json",
                params={"q": clean_q, "limit": 2},
                headers=_HEADERS,
                timeout=10,
            )
            if rt.status_code == 200:
                targets = (rt.json() or {}).get("targets") or []
                for t in targets[:1]:
                    tid = t.get("target_chembl_id")
                    if not tid:
                        continue
                    ra = requests.get(
                        "https://www.ebi.ac.uk/chembl/api/data/activity.json",
                        params={"target_chembl_id": tid, "pchembl_value__gte": 5.0, "limit": min(40, cap)},
                        headers=_HEADERS,
                        timeout=10,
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

    return collected[:cap], warnings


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
        _QSAR_CACHE[(model_id, now)] = bundle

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
            _QSAR_CACHE[cache_key] = bundle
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
    """Sample diverse SMILES from synced local HRAC/FRAC/IRAC MoA, ApisTox, and EFSA/EU hazard tables."""
    pool: List[Dict[str, str]] = []
    seen: set[str] = set()

    preferred_sys = (
        "HRAC" if dom == "agro_herbicide" else "FRAC" if dom == "agro_fungicide" else "IRAC" if dom == "agro_insecticide" else ""
    )
    moa_sql = (
        "SELECT active_name, system, group_code, canonical_smiles FROM mollab_agro_moa WHERE canonical_smiles != '' "
        + (f"ORDER BY CASE WHEN system = '{preferred_sys}' THEN 0 ELSE 1 END, id ASC LIMIT ?" if preferred_sys else "LIMIT ?")
    )
    for r in conn.execute(moa_sql, (limit,)).fetchall():
        smi = r["canonical_smiles"]
        if smi in seen:
            continue
        seen.add(smi)
        pool.append(
            {
                "name": r["active_name"],
                "smiles": smi,
                "source": f"{r['system']} {r['group_code']}",
            }
        )

    if len(pool) < limit:
        for r in conn.execute(
            "SELECT name, agro_class, canonical_smiles FROM mollab_apistox WHERE canonical_smiles != '' LIMIT ?",
            (limit - len(pool),),
        ).fetchall():
            smi = r["canonical_smiles"]
            if smi in seen:
                continue
            seen.add(smi)
            pool.append({"name": r["name"] or "ApisTox-Cmpd", "smiles": smi, "source": f"ApisTox ({r['agro_class'] or 'Agro'})"})

    if len(pool) < limit:
        for r in conn.execute(
            "SELECT substance_name, canonical_smiles FROM mollab_efsa_hazards WHERE canonical_smiles != '' LIMIT ?",
            (limit - len(pool),),
        ).fetchall():
            smi = r["canonical_smiles"]
            if smi in seen:
                continue
            seen.add(smi)
            pool.append({"name": r["substance_name"] or "EFSA-Cmpd", "smiles": smi, "source": "EFSA OpenFoodTox"})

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
    custom_dataset_ids: Optional[List[int]] = None,
    custom_dataset_limit: int = 150,
    moa_group_code: str = "",
    uploaded_candidates: Optional[List[Dict[str, str]]] = None,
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
) -> Dict[str, Any]:
    """Execute a 3-tier wide-net discovery funnel (multi-source ingest -> CPU RDKit & novelty -> 3D USRCAT + QSAR + GPU ADMET + MoA/Ecotox)."""
    dom = normalize_domain_profile(domain_profile)
    warnings: List[str] = []
    pool: List[Dict[str, str]] = []

    if include_starter_library:
        pool.extend(AGRO_NP_STARTER_LIBRARY)

    if include_local_agro_pool:
        local_pool = _collect_local_agro_pool(conn, dom, limit=250)
        if local_pool:
            pool.extend(local_pool)
        else:
            warnings.append("Local Agro pool is empty; sync MoA / ApisTox / EFSA in Settings to expand local hits.")

    if custom_dataset_ids:
        ds_cands, ds_warns = retrieve_custom_dataset_candidates(
            conn,
            custom_dataset_ids,
            reference_smiles=reference_smiles,
            limit_per_dataset=custom_dataset_limit,
        )
        pool.extend(ds_cands)
        warnings.extend(ds_warns)

    if uploaded_candidates:
        pool.extend(uploaded_candidates)

    eff_public_query = (public_query or "").strip()
    parsed_moa = parse_moa_code_spec(moa_group_code)
    if not eff_public_query and parsed_moa:
        hint = CHEMBL_MOA_TARGET_HINTS.get(parsed_moa)
        eff_public_query = hint[0] if hint else ""

    if eff_public_query:
        pub_hits, pub_warns = harvest_public_candidates(eff_public_query, limit=public_limit)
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

    ref_inputs: List[str] = []
    if (reference_smiles or "").strip():
        ref_inputs.append(reference_smiles.strip())
    if parsed_moa:
        for ms in get_moa_group_smiles(conn, moa_group_code, limit=5):
            if ms not in ref_inputs:
                ref_inputs.append(ms)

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
    if qsar_model_id is not None and t2_smiles:
        try:
            q_row = conn.execute("SELECT * FROM mollab_qsar_models WHERE id = ?", (int(qsar_model_id),)).fetchone()
            if q_row is not None:
                q_bundle = _ensure_qsar_bundle(conn, q_row)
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
            }
        )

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

    unique_scaffolds_count = len({h["scaffold_cluster"] for h in top_hits})
    clean_run_name = (run_name or "").strip() or f"{dom} Screen ({len(top_hits)} hits)"
    summary = {
        "raw_input_count": raw_input_count,
        "invalid_count": invalid_count,
        "valid_unique_count": valid_unique_count,
        "patent_filtered_count": patent_filtered_count,
        "alerts_pruned_count": alerts_pruned_count,
        "ecotox_pruned_count": ecotox_pruned_count,
        "reg_pruned_count": reg_pruned_count,
        "scaffold_capped_count": scaffold_capped_count,
        "unique_scaffolds_count": unique_scaffolds_count,
        "tier1_survivor_count": tier1_survivor_count,
        "tier2_scored_count": len(tier2_pool),
        "returned_count": len(top_hits),
        "admet_device": admet_device,
        "qsar_model_id": qsar_model_id,
        "used_usrcat": len(ref_usrcat_vecs) > 0,
        "moa_group_code": moa_group_code or None,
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
