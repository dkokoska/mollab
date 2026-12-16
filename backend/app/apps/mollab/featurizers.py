"""Pluggable Featurizer Registry & QSAR Benchmark Studio for MolLab.

Provides:
1. Built-in RDKit featurizers (`morgan_physchem` baseline, `morgan_maccs_physchem`,
   `rdkit_2d_rich`, `morgan_pharm2d`, `morgan_usrcat_3d`).
2. Auto-discovered distilled descriptor-space featurizers (`distilled:<slug>` and
   `latent_only:<slug>`) backed by installed datasets with `student_proj.joblib`.
3. Curated benchmark presets + dynamic synced dataset benchmarks (`synced:apistox`).
4. Leak-free Cross-Validation Benchmark (Murcko Scaffold GroupKFold or Random K-Fold)
   comparing featurizers on R^2/RMSE/Spearman (regression) or ROC-AUC/F1 (classification)
   alongside latency (`ms/mol`) and Promote/Competitive/Below Baseline gating.
"""

from __future__ import annotations

import json
import math
import sqlite3
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, Descriptors, QED, rdMolDescriptors
from rdkit.Chem.Pharm2D import Generate as Pharm2DGenerate
from rdkit.Chem.Pharm2D import Gobbi_Pharm2D
from rdkit.Chem.Scaffolds import MurckoScaffold
from scipy.stats import spearmanr
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold, KFold, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .chem import compute_morgan_and_maccs, standardize_smiles
from .custom_datasets import (
    load_labeled_pairs_from_custom_dataset,
    project_smiles_with_dataset,
)
from .doc2mol import get_doc2mol_extraction, parse_pchembl_from_assay

# Curated aqueous solubility (logS, mol/L) benchmark set across diverse scaffolds
_BUILTIN_SOLUBILITY_ROWS: List[Tuple[str, float, str]] = [
    ("O=C(O)COc1ccc(Cl)cc1Cl", -2.35, "2,4-D"),
    ("CCNc1nc(Cl)nc(NC(C)C)n1", -3.81, "Atrazine"),
    ("CCNc1nc(Cl)nc(NCC)n1", -4.52, "Simazine"),
    ("CN1C=NC2=C1C(=O)N(C(=O)N2C)C", -0.96, "Caffeine"),
    ("CC(=O)Oc1ccccc1C(=O)O", -1.65, "Aspirin"),
    ("CC(C)Cc1ccc(C(C)C(=O)O)cc1", -3.99, "Ibuprofen"),
    ("CC(=O)Nc1ccc(O)cc1", -1.03, "Acetaminophen"),
    ("COc1ccc(C(=O)O)cc1", -2.28, "p-Anisic acid"),
    ("O=C(O)c1ccccc1", -1.55, "Benzoic acid"),
    ("Cc1ccc(O)cc1", -1.72, "p-Cresol"),
    ("c1ccccc1", -1.64, "Benzene"),
    ("c1ccc2ccccc2c1", -3.61, "Naphthalene"),
    ("c1ccc(-c2ccccc2)cc1", -4.34, "Biphenyl"),
    ("CC(C)(C)c1ccc(O)cc1", -2.41, "4-tert-Butylphenol"),
    ("Clc1ccc(Cl)cc1", -3.28, "1,4-Dichlorobenzene"),
    ("O=[N+]([O-])c1ccccc1", -1.80, "Nitrobenzene"),
    ("Nc1ccccc1", -0.41, "Aniline"),
    ("Nc1ccc(Cl)cc1", -1.52, "4-Chloroaniline"),
    ("COc1nc(C)nc(NC(=O)NS(=O)(=O)c2ccccc2Cl)n1", -3.45, "Chlorsulfuron"),
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", -3.33, "Mesotrione"),
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1", -3.12, "Sulcotrione"),
    ("O=C(O)COc1nc(Cl)c(Cl)cc1Cl", -2.76, "Triclopyr"),
    ("O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl", -4.76, "Boscalid"),
    ("COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1", -4.78, "Azoxystrobin"),
    ("CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", -3.93, "Tebuconazole"),
    ("Cc1cc(C)nc(Nc2ccccc2)n1", -4.24, "Cyprodinil"),
    ("N#Cc1c(-c2ccc3c(c2)OC(F)(F)O3)c[nH]c1", -5.13, "Fludioxonil"),
    ("O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1", -2.62, "Imidacloprid"),
    ("CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1", -3.74, "Diuron"),
    ("CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1", -3.52, "Linuron"),
    ("CSc1nnc(C(C)(C)C)c(=O)n1N", -2.29, "Metribuzin"),
    ("Nc1nc(F)c(Cl)c(OCC(=O)O)c1Cl", -2.51, "Fluroxypyr"),
    ("COc1c(Cl)ccc(Cl)c1C(=O)O", -1.69, "Dicamba"),
    ("N#Cc1cc(Br)c(O)c(Br)c1", -3.33, "Bromoxynil"),
    ("CC1(C)CON(Cc2ccccc2Cl)C1=O", -2.34, "Clomazone"),
    ("CC(C)c1ccc(NC(=O)N(C)C)cc1", -3.47, "Isoproturon"),
]

# Curated agrochemical pChEMBL / HPPD-inspired SAR series across cyclic triketone / pyrazole / amide scaffolds
_BUILTIN_HPPD_SAR_ROWS: List[Tuple[str, float, str]] = [
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", 8.10, "Mesotrione"),
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1", 7.85, "Sulcotrione"),
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1OCC(F)(F)F", 8.40, "Tembotrione"),
    ("Cc1c(C(=O)C2C(=O)CCCC2=O)ccc(S(C)(=O)=O)c1OCC1CC1", 8.20, "Cyclopropyl-triketone"),
    ("Cc1cc(C(=O)C2C(=O)CCCC2=O)c(Cl)cc1S(C)(=O)=O", 7.60, "Methyl-chloro-triketone"),
    ("O=C(C1C(=O)CCCC1=O)c1ccc(S(C)(=O)=O)cc1", 6.80, "Core-sulfone-triketone"),
    ("O=C(C1C(=O)CCCC1=O)c1ccccc1[N+](=O)[O-]", 6.35, "Ortho-nitro-triketone"),
    ("O=C(C1C(=O)CCCC1=O)c1ccc(Cl)cc1", 5.90, "Para-chloro-triketone"),
    ("O=C(C1C(=O)CCCC1=O)c1ccccc1", 5.10, "Unsubstituted-triketone"),
    ("Cc1n(C)nc(O)c1C(=O)c1ccc(S(C)(=O)=O)c(Cl)c1", 7.75, "Pyrazolol-analog-1"),
    ("CCn1nc(O)c(C(=O)c2ccc(S(C)(=O)=O)c(C)c2)c1C", 7.95, "Topramezone-like-1"),
    ("Cn1nc(O)c(C(=O)c2ccccc2Cl)c1C", 6.10, "Pyrazolol-chloro"),
    ("Cn1nc(O)c(C(=O)c2ccccc2)c1", 5.25, "Pyrazolol-unsub"),
    ("CC(C)c1onc(C(=O)C(C#N)C2CC2)c1-c1ccc(S(C)(=O)=O)cc1", 7.55, "Isoxaflutole-DKN-1"),
    ("O=C(C1=NOC=C1c1ccc(S(C)(=O)=O)c(C(F)(F)F)c1)C1CC1", 7.45, "Isoxaflutole-core"),
    ("O=C(C1=NOC=C1c1ccccc1)C1CC1", 5.40, "Isoxazole-unsub"),
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CC(C)(C)CC2=O)c(Cl)c1", 7.30, "Gem-dimethyl-triketone"),
    ("O=C1CCCC(=O)C1C(=O)c1ccc(OC(F)(F)F)cc1Cl", 7.15, "Trifluoromethoxy-triketone"),
    ("Cc1ccc(C(=O)C2C(=O)CCCC2=O)c(F)c1S(C)(=O)=O", 8.05, "Fluoro-sulfone-triketone"),
    ("COc1cc(S(C)(=O)=O)ccc1C(=O)C1C(=O)CCCC1=O", 7.20, "Methoxy-sulfone-triketone"),
    ("CS(=O)(=O)c1ccc(C(=O)N2CCCC2)c(Cl)c1", 4.65, "Amide-negative-ctrl-1"),
    ("O=C(c1ccc(Cl)cc1)N1CCOCC1", 4.20, "Morpholine-ctrl"),
    ("CS(=O)(=O)c1ccc(C(=O)O)c(Cl)c1", 4.35, "Acid-fragment-ctrl"),
    ("O=C1CCCC(=O)C1", 4.00, "Dione-fragment-ctrl"),
]


def _featurize_morgan_physchem_mol(mol: Chem.Mol) -> np.ndarray:
    """Exact 1,030-dim baseline (1024 folded Morgan-2 + 6 scaled physchem) matching discovery._featurize_smiles."""
    fp, _ = compute_morgan_and_maccs(mol)
    arr = np.zeros((fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, arr)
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


def _featurize_morgan_maccs_physchem_mol(mol: Chem.Mol) -> np.ndarray:
    """1,203-dim vector: 1024 folded Morgan-2 + 167 MACCS + 12 extended physchem."""
    morgan_fp, maccs_fp = compute_morgan_and_maccs(mol)
    m_arr = np.zeros((morgan_fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(morgan_fp, m_arr)
    folded = np.maximum(m_arr[:1024], m_arr[1024:])

    mac_arr = np.zeros((maccs_fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(maccs_fp, mac_arr)

    ext = np.array(
        [
            float(Descriptors.MolWt(mol)) / 500.0,
            float(Descriptors.MolLogP(mol)) / 5.0,
            float(rdMolDescriptors.CalcTPSA(mol)) / 140.0,
            float(Descriptors.NumHDonors(mol)) / 5.0,
            float(Descriptors.NumHAcceptors(mol)) / 10.0,
            float(Descriptors.NumRotatableBonds(mol)) / 10.0,
            float(rdMolDescriptors.CalcNumAromaticRings(mol)) / 4.0,
            float(rdMolDescriptors.CalcNumAliphaticRings(mol)) / 4.0,
            float(rdMolDescriptors.CalcFractionCSP3(mol)),
            float(rdMolDescriptors.CalcNumHeteroatoms(mol)) / 12.0,
            float(Descriptors.MolMR(mol)) / 150.0,
            float(QED.qed(mol)),
        ],
        dtype=np.float32,
    )
    return np.concatenate([folded, mac_arr, ext])


def _safe_float_val(fn: Any, mol: Chem.Mol, default: float = 0.0) -> float:
    try:
        v = float(fn(mol))
        if not math.isfinite(v):
            return default
        return max(-1e4, min(1e4, v))
    except Exception:
        return default


RDKIT_2D_RICH_NAMES: List[str] = [
    "MolWt", "MolLogP", "TPSA", "HBD", "HBA", "RotBonds", "Fsp3",
    "HeavyAtoms", "Rings", "AromaticRings", "AliphaticRings", "Heteroatoms",
    "FormalCharge", "MolMR", "QED", "BertzCT", "BalabanJ", "HallKierAlpha",
    "Kappa1", "Kappa2", "Kappa3", "Chi0v", "Chi1v", "Chi2v", "Chi3v",
    "LabuteASA", "PEOE_VSA1", "PEOE_VSA6", "SMR_VSA1", "SMR_VSA7",
    "SlogP_VSA2", "SlogP_VSA6", "EState_VSA1", "NOCount", "NHOHCount", "ValenceElectrons",
]


def _featurize_rdkit_2d_rich_mol(mol: Chem.Mol) -> np.ndarray:
    """36-dim continuous & interpretable RDKit 2D physicochemical + VSA + topological descriptor vector."""
    vals = [
        _safe_float_val(Descriptors.MolWt, mol),
        _safe_float_val(Descriptors.MolLogP, mol),
        _safe_float_val(rdMolDescriptors.CalcTPSA, mol),
        _safe_float_val(Descriptors.NumHDonors, mol),
        _safe_float_val(Descriptors.NumHAcceptors, mol),
        _safe_float_val(Descriptors.NumRotatableBonds, mol),
        _safe_float_val(rdMolDescriptors.CalcFractionCSP3, mol),
        _safe_float_val(Descriptors.HeavyAtomCount, mol),
        _safe_float_val(rdMolDescriptors.CalcNumRings, mol),
        _safe_float_val(rdMolDescriptors.CalcNumAromaticRings, mol),
        _safe_float_val(rdMolDescriptors.CalcNumAliphaticRings, mol),
        _safe_float_val(rdMolDescriptors.CalcNumHeteroatoms, mol),
        float(Chem.GetFormalCharge(mol)),
        _safe_float_val(Descriptors.MolMR, mol),
        _safe_float_val(QED.qed, mol),
        _safe_float_val(Descriptors.BertzCT, mol),
        _safe_float_val(Descriptors.BalabanJ, mol),
        _safe_float_val(Descriptors.HallKierAlpha, mol),
        _safe_float_val(Descriptors.Kappa1, mol),
        _safe_float_val(Descriptors.Kappa2, mol),
        _safe_float_val(Descriptors.Kappa3, mol),
        _safe_float_val(Descriptors.Chi0v, mol),
        _safe_float_val(Descriptors.Chi1v, mol),
        _safe_float_val(Descriptors.Chi2v, mol),
        _safe_float_val(Descriptors.Chi3v, mol),
        _safe_float_val(Descriptors.LabuteASA, mol),
        _safe_float_val(Descriptors.PEOE_VSA1, mol),
        _safe_float_val(Descriptors.PEOE_VSA6, mol),
        _safe_float_val(Descriptors.SMR_VSA1, mol),
        _safe_float_val(Descriptors.SMR_VSA7, mol),
        _safe_float_val(Descriptors.SlogP_VSA2, mol),
        _safe_float_val(Descriptors.SlogP_VSA6, mol),
        _safe_float_val(Descriptors.EState_VSA1, mol),
        _safe_float_val(Descriptors.NOCount, mol),
        _safe_float_val(Descriptors.NHOHCount, mol),
        _safe_float_val(Descriptors.NumValenceElectrons, mol),
    ]
    return np.array(vals, dtype=np.float32)


def _featurize_morgan_pharm2d_mol(mol: Chem.Mol) -> np.ndarray:
    """1,288-dim vector: 1024 folded Morgan-2 + 256 folded Gobbi 2D Pharmacophore + 8 physchem."""
    fp, _ = compute_morgan_and_maccs(mol)
    arr = np.zeros((fp.GetNumBits(),), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, arr)
    folded = np.maximum(arr[:1024], arr[1024:])

    pharm = np.zeros((256,), dtype=np.float32)
    try:
        pfp = Pharm2DGenerate.Gen2DFingerprint(mol, Gobbi_Pharm2D.factory)
        for bit in pfp.GetOnBits():
            pharm[int(bit) % 256] = 1.0
    except Exception:
        pass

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
    return np.concatenate([folded, pharm, physchem])


def _compute_usrcat_60(mol: Chem.Mol) -> np.ndarray:
    try:
        m3d = Chem.AddHs(mol)
        params = AllChem.ETKDGv3()
        params.randomSeed = 42
        params.numThreads = 1
        rc = AllChem.EmbedMolecule(m3d, params)
        if rc != 0:
            params.useRandomCoords = True
            rc = AllChem.EmbedMolecule(m3d, params)
        if rc == 0:
            vec = rdMolDescriptors.GetUSRCAT(m3d)
            arr = np.array([float(x) for x in vec], dtype=np.float32)
            arr = np.where(np.isfinite(arr), arr, 0.0)
            if arr.shape[0] == 60:
                return arr
    except Exception:
        pass
    return np.zeros((60,), dtype=np.float32)


def _featurize_morgan_usrcat_3d_mol(mol: Chem.Mol) -> np.ndarray:
    """1,090-dim vector: 1024 folded Morgan-2 + 60 3D USRCAT moments + 6 physchem."""
    base = _featurize_morgan_physchem_mol(mol)
    usr = _compute_usrcat_60(mol)
    return np.concatenate([base[:1024], usr, base[1024:]])


BUILTIN_FEATURIZERS: List[Dict[str, Any]] = [
    {
        "key": "morgan_physchem",
        "label": "Morgan-2 + Physchem (Baseline)",
        "dims": 1030,
        "kind": "builtin",
        "description": "Default 1024 folded ECFP4 + 6 scaled RDKit physicochemical descriptors.",
        "is_baseline": True,
        "default_selected": True,
    },
    {
        "key": "morgan_maccs_physchem",
        "label": "Morgan-2 + MACCS + Physchem+",
        "dims": 1203,
        "kind": "builtin",
        "description": "1024 Morgan-2 + 167 MACCS structural keys + 12 extended topological/QED descriptors.",
        "is_baseline": False,
        "default_selected": True,
    },
    {
        "key": "rdkit_2d_rich",
        "label": "RDKit 2D Rich (36 Physchem/VSA/Chi)",
        "dims": 36,
        "kind": "builtin",
        "description": "Compact 36 continuous VSA, Chi, Kappa, BertzCT, and physicochemical descriptors (fast, low-dim).",
        "is_baseline": False,
        "default_selected": True,
    },
    {
        "key": "morgan_pharm2d",
        "label": "Morgan-2 + Gobbi 2D Pharmacophore",
        "dims": 1288,
        "kind": "builtin",
        "description": "Adds 256 folded Gobbi 2D pharmacophore triangle features for scaffold-hopping.",
        "is_baseline": False,
        "default_selected": True,
    },
    {
        "key": "morgan_usrcat_3d",
        "label": "Morgan-2 + 3D USRCAT Shape",
        "dims": 1090,
        "kind": "builtin",
        "description": "Adds 60 ETKDGv3 3D USRCAT shape/pharmacophore moments (slower conformer embedding).",
        "is_baseline": False,
        "default_selected": False,
    },
]


def list_available_featurizers(conn: sqlite3.Connection) -> Dict[str, Any]:
    """List built-in featurizers, auto-discovered distilled descriptor featurizers, and benchmark presets."""
    items: List[Dict[str, Any]] = [dict(f) for f in BUILTIN_FEATURIZERS]

    rows = conn.execute(
        "SELECT id, slug, name, doi, row_count, descriptor_count, metadata_json FROM mollab_custom_datasets ORDER BY updated_at DESC"
    ).fetchall()
    for r in rows:
        try:
            meta = json.loads(r["metadata_json"] or "{}")
        except Exception:
            meta = {}
        if meta.get("has_student_projector"):
            k_dim = int(meta.get("pca_n_components") or 32)
            r2_stu = meta.get("student_r2_cv")
            r2_note = f" · student R²={r2_stu}" if r2_stu is not None else ""
            doi_note = f" ({r['doi']})" if r["doi"] else ""
            items.append(
                {
                    "key": f"distilled:{r['slug']}",
                    "label": f"Morgan-2 + Distilled {r['name']} ({k_dim}D)",
                    "dims": 1030 + k_dim,
                    "kind": "distilled",
                    "description": (
                        f"Baseline 1,030-D Morgan+Physchem augmented with {k_dim} distilled PCA coords "
                        f"from {r['descriptor_count']} descriptors across {r['row_count']:,} molecules{doi_note}{r2_note}."
                    ),
                    "is_baseline": False,
                    "default_selected": True,
                    "source_dataset_slug": r["slug"],
                    "doi": r["doi"],
                }
            )
            items.append(
                {
                    "key": f"latent_only:{r['slug']}",
                    "label": f"Distilled Latent Only: {r['name']} ({k_dim}D)",
                    "dims": k_dim,
                    "kind": "distilled_ablation",
                    "description": f"Pure {k_dim}-D distilled PCA descriptor projection (ablation without Morgan bits).",
                    "is_baseline": False,
                    "default_selected": False,
                    "source_dataset_slug": r["slug"],
                    "doi": r["doi"],
                }
            )

    presets: List[Dict[str, Any]] = [
        {
            "source_kind": "builtin",
            "key": "agro_solubility_demo",
            "label": "Built-in: Agro & Small-Molecule logS Solubility (n=36, Regression)",
            "task_type": "regression",
            "n_samples": len(_BUILTIN_SOLUBILITY_ROWS),
        },
        {
            "source_kind": "builtin",
            "key": "agro_hppd_sar_demo",
            "label": "Built-in: Agro HPPD Triketone/Pyrazole pIC50 SAR (n=24, Regression)",
            "task_type": "regression",
            "n_samples": len(_BUILTIN_HPPD_SAR_ROWS),
        },
    ]

    api_cnt_row = conn.execute("SELECT COUNT(*) FROM mollab_apistox").fetchone()
    api_cnt = int(api_cnt_row[0]) if api_cnt_row else 0
    if api_cnt >= 20:
        presets.append(
            {
                "source_kind": "builtin",
                "key": "synced:apistox",
                "label": f"Synced ApisTox Honeybee Toxicity (binary, up to 400 of {api_cnt:,} rows)",
                "task_type": "classification",
                "n_samples": min(400, api_cnt),
            }
        )

    return {"featurizers": items, "benchmark_presets": presets}


def featurize_smiles_batch(
    conn: sqlite3.Connection,
    featurizer_key: str,
    smiles_list: Sequence[str],
) -> Tuple[np.ndarray, List[int]]:
    """Compute feature matrix `(n_valid, D)` and list of valid original indices for a featurizer key."""
    key = (featurizer_key or "morgan_physchem").strip()

    if key.startswith("distilled:") or key.startswith("latent_only:"):
        mode_prefix, slug = key.split(":", 1)
        valid_indices: List[int] = []
        valid_smiles: List[str] = []
        base_vecs: List[np.ndarray] = []
        for idx, smi in enumerate(smiles_list):
            mol = Chem.MolFromSmiles(str(smi or ""))
            if mol is None:
                continue
            valid_indices.append(idx)
            valid_smiles.append(str(smi))
            if mode_prefix == "distilled":
                base_vecs.append(_featurize_morgan_physchem_mol(mol))

        if not valid_indices:
            return np.zeros((0, 1), dtype=np.float32), []
        proj = project_smiles_with_dataset(conn, slug, valid_smiles)
        if proj is None:
            raise ValueError(f"Distilled descriptor projector for dataset '{slug}' is unavailable.")
        if mode_prefix == "latent_only":
            return proj.astype(np.float32, copy=False), valid_indices
        base_mat = np.vstack(base_vecs).astype(np.float32, copy=False)
        return np.hstack([base_mat, proj.astype(np.float32, copy=False)]), valid_indices

    fn_map = {
        "morgan_physchem": _featurize_morgan_physchem_mol,
        "morgan_maccs_physchem": _featurize_morgan_maccs_physchem_mol,
        "rdkit_2d_rich": _featurize_rdkit_2d_rich_mol,
        "morgan_pharm2d": _featurize_morgan_pharm2d_mol,
        "morgan_usrcat_3d": _featurize_morgan_usrcat_3d_mol,
    }
    fn = fn_map.get(key)
    if fn is None:
        raise ValueError(f"Unknown featurizer key '{key}'.")

    vecs: List[np.ndarray] = []
    valid_indices = []
    for idx, smi in enumerate(smiles_list):
        mol = Chem.MolFromSmiles(str(smi or ""))
        if mol is None:
            continue
        vecs.append(fn(mol))
        valid_indices.append(idx)
    if not vecs:
        return np.zeros((0, 1), dtype=np.float32), []
    return np.vstack(vecs).astype(np.float32, copy=False), valid_indices


def _load_benchmark_pairs(
    conn: sqlite3.Connection,
    *,
    source_kind: str,
    builtin_key: str = "agro_solubility_demo",
    custom_dataset_id: Optional[int] = None,
    qsar_model_id: Optional[int] = None,
    doc2mol_extraction_ids: Optional[List[int]] = None,
    project_id: Optional[int] = None,
    labeled_text: str = "",
) -> Tuple[str, List[Dict[str, Any]]]:
    sk = (source_kind or "builtin").strip().lower()
    pairs: List[Dict[str, Any]] = []
    label = ""

    if sk == "builtin":
        bk = (builtin_key or "agro_solubility_demo").strip()
        if bk == "agro_hppd_sar_demo":
            label = "Built-in Agro HPPD SAR (pIC50)"
            raw_rows = _BUILTIN_HPPD_SAR_ROWS
        elif bk == "synced:apistox":
            label = "Synced ApisTox Honeybee Toxicity"
            pos_rows = conn.execute(
                "SELECT canonical_smiles, epa_toxic, name FROM mollab_apistox WHERE epa_toxic = 1 LIMIT 200"
            ).fetchall()
            neg_rows = conn.execute(
                "SELECT canonical_smiles, epa_toxic, name FROM mollab_apistox WHERE epa_toxic = 0 LIMIT 200"
            ).fetchall()
            raw_rows = [
                (str(r["canonical_smiles"]), float(r["epa_toxic"]), str(r["name"] or "ApisTox"))
                for r in list(pos_rows) + list(neg_rows)
            ]
        else:
            label = "Built-in Agro & Small-Molecule Solubility (logS)"
            raw_rows = _BUILTIN_SOLUBILITY_ROWS

        for smi, val, nm in raw_rows:
            try:
                _, canon, _, _ = standardize_smiles(smi)
                pairs.append({"canonical_smiles": canon, "target": float(val), "name": nm})
            except Exception:
                continue

    elif sk == "custom_dataset":
        if custom_dataset_id is None:
            raise ValueError("Select a custom labeled dataset for benchmarking.")
        rec, ds_pairs = load_labeled_pairs_from_custom_dataset(conn, int(custom_dataset_id), max_rows=1500)
        label = f"Custom Dataset: {rec['name']}"
        pairs = ds_pairs

    elif sk == "qsar_model":
        if qsar_model_id is None:
            raise ValueError("Select a QSAR model whose training set to benchmark.")
        row = conn.execute("SELECT name, training_data_json FROM mollab_qsar_models WHERE id = ?", (int(qsar_model_id),)).fetchone()
        if not row:
            raise KeyError(f"QSAR model #{qsar_model_id} not found.")
        label = f"QSAR Training Set: {row['name']}"
        for item in json.loads(row["training_data_json"]):
            pairs.append(
                {
                    "canonical_smiles": item["canonical_smiles"],
                    "target": float(item["pchembl"]),
                    "name": item.get("name", ""),
                }
            )

    elif sk == "doc2mol":
        label = "Doc2Mol Extractions"
        seen = {}
        for ext_id in doc2mol_extraction_ids or []:
            ext = get_doc2mol_extraction(conn, int(ext_id))
            if not ext:
                continue
            for c in ext.get("compounds") or []:
                p = c.get("pchembl_est")
                if p is None:
                    p = parse_pchembl_from_assay(c.get("assay_value", ""), c.get("assay_units", ""), c.get("assay_type", ""))
                if p is not None and c.get("canonical_smiles"):
                    seen[c["canonical_smiles"]] = {"canonical_smiles": c["canonical_smiles"], "target": float(p), "name": c.get("name", "")}
        pairs = list(seen.values())

    elif sk == "project":
        if project_id is None:
            raise ValueError("Select a Library project for benchmarking.")
        label = f"Library Project #{project_id}"
        rows = conn.execute(
            "SELECT name, canonical_smiles, experimental_json FROM mollab_compounds WHERE project_id = ?",
            (int(project_id),),
        ).fetchall()
        for r in rows:
            try:
                exp = json.loads(r["experimental_json"] or "{}")
            except Exception:
                exp = {}
            p_val = None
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
                pairs.append({"canonical_smiles": r["canonical_smiles"], "target": float(p_val), "name": r["name"]})

    elif sk == "pasted":
        label = "Pasted Labeled Rows"
        for idx_ln, ln in enumerate((labeled_text or "").strip().splitlines(), start=1):
            clean = ln.strip()
            if not clean:
                continue
            parts = [p.strip() for p in clean.replace("\t", ",").split(",") if p.strip()]
            if len(parts) < 2:
                parts = clean.split()
            if len(parts) < 2:
                continue
            try:
                _, canon, _, _ = standardize_smiles(parts[0])
                val = float(parts[1])
            except Exception:
                continue
            if math.isfinite(val):
                pairs.append({"canonical_smiles": canon, "target": val, "name": parts[2] if len(parts) >= 3 else f"Row-{idx_ln}"})
    else:
        raise ValueError(f"Unsupported benchmark source_kind '{source_kind}'.")

    if len(pairs) < 8:
        raise ValueError(f"Need at least 8 valid SMILES + target rows to run CV benchmark (found {len(pairs)}).")
    return label, pairs


def _murcko_scaffold_groups(smiles_list: Sequence[str]) -> np.ndarray:
    groups: List[str] = []
    for idx, smi in enumerate(smiles_list):
        mol = Chem.MolFromSmiles(smi)
        scaf = ""
        if mol is not None:
            try:
                scaf = MurckoScaffold.MurckoScaffoldSmiles(mol=mol)
            except Exception:
                scaf = ""
        groups.append(scaf if scaf else f"acyclic_{idx}")
    return np.array(groups, dtype=object)


def run_featurizer_benchmark(
    conn: sqlite3.Connection,
    *,
    source_kind: str = "builtin",
    builtin_key: str = "agro_solubility_demo",
    custom_dataset_id: Optional[int] = None,
    qsar_model_id: Optional[int] = None,
    doc2mol_extraction_ids: Optional[List[int]] = None,
    project_id: Optional[int] = None,
    labeled_text: str = "",
    featurizer_keys: Optional[List[str]] = None,
    split_mode: str = "scaffold",
    n_splits: int = 5,
    task_type: str = "auto",
) -> Dict[str, Any]:
    """Run standardized K-Fold or Murcko-Scaffold GroupKFold CV across multiple featurizers."""
    dataset_label, pairs = _load_benchmark_pairs(
        conn,
        source_kind=source_kind,
        builtin_key=builtin_key,
        custom_dataset_id=custom_dataset_id,
        qsar_model_id=qsar_model_id,
        doc2mol_extraction_ids=doc2mol_extraction_ids,
        project_id=project_id,
        labeled_text=labeled_text,
    )

    smiles_all = [p["canonical_smiles"] for p in pairs]
    y_all = np.array([float(p["target"]) for p in pairs], dtype=np.float32)

    eff_task = (task_type or "auto").lower()
    if eff_task == "auto":
        uniq = set(np.unique(np.round(y_all, 6)).tolist())
        eff_task = "classification" if (uniq.issubset({0.0, 1.0}) and len(uniq) == 2) else "regression"

    eff_split = (split_mode or "scaffold").lower()
    groups = _murcko_scaffold_groups(smiles_all)
    n_scaffolds = int(len(set(groups.tolist())))

    notes: List[str] = []
    if eff_split == "scaffold" and n_scaffolds < 3:
        eff_split = "random"
        notes.append("Fewer than 3 unique Murcko scaffolds found; fell back to Random K-Fold CV.")

    if eff_split == "scaffold":
        k_folds = max(3, min(int(n_splits), n_scaffolds, len(smiles_all)))
        splitter_splits = list(GroupKFold(n_splits=k_folds).split(np.zeros(len(smiles_all)), y_all, groups))
    elif eff_task == "classification":
        min_cls = min(int(np.sum(y_all == 0)), int(np.sum(y_all == 1)))
        k_folds = max(2, min(int(n_splits), min_cls))
        splitter_splits = list(StratifiedKFold(n_splits=k_folds, shuffle=True, random_state=42).split(np.zeros(len(smiles_all)), y_all.astype(int)))
    else:
        k_folds = max(3, min(int(n_splits), len(smiles_all)))
        splitter_splits = list(KFold(n_splits=k_folds, shuffle=True, random_state=42).split(np.zeros(len(smiles_all))))

    avail_meta = {f["key"]: f for f in list_available_featurizers(conn)["featurizers"]}
    requested = list(dict.fromkeys(["morgan_physchem"] + [k for k in (featurizer_keys or []) if k]))

    raw_rows: List[Dict[str, Any]] = []
    baseline_primary: Optional[float] = None

    for fkey in requested:
        if fkey not in avail_meta:
            notes.append(f"Skipped unknown featurizer '{fkey}'.")
            continue

        t0 = time.perf_counter()
        X, valid_idx = featurize_smiles_batch(conn, fkey, smiles_all)
        feat_ms_total = (time.perf_counter() - t0) * 1000.0
        if len(valid_idx) < len(smiles_all):
            notes.append(f"'{fkey}' failed on {len(smiles_all) - len(valid_idx)} molecules.")
        if X.shape[0] < 6:
            continue

        ms_per_mol = round(feat_ms_total / max(1, len(valid_idx)), 2)

        if eff_task == "regression":
            oof = np.zeros(len(y_all), dtype=np.float32)
            for tr_idx, va_idx in splitter_splits:
                r_pipe = make_pipeline(StandardScaler(), Ridge(alpha=10.0))
                r_pipe.fit(X[tr_idx], y_all[tr_idx])
                rf = RandomForestRegressor(n_estimators=50, max_depth=8, random_state=42, n_jobs=1)
                rf.fit(X[tr_idx], y_all[tr_idx])
                oof[va_idx] = 0.5 * r_pipe.predict(X[va_idx]) + 0.5 * rf.predict(X[va_idx])

            mse = float(np.mean((y_all - oof) ** 2))
            var = float(np.var(y_all))
            r2_cv = round(1.0 - mse / var, 3) if var > 1e-8 else 0.0
            rmse_cv = round(math.sqrt(mse), 3)
            mae_cv = round(float(mean_absolute_error(y_all, oof)), 3)
            sp_r, _ = spearmanr(y_all, oof)
            spearman_val = round(float(sp_r), 3) if sp_r is not None and math.isfinite(float(sp_r)) else None
            primary_score = r2_cv

            row_out = {
                "featurizer_key": fkey,
                "label": avail_meta[fkey]["label"],
                "kind": avail_meta[fkey]["kind"],
                "dims": int(X.shape[1]),
                "ms_per_mol": ms_per_mol,
                "primary_metric_name": "R² (OOF)",
                "primary_score": primary_score,
                "r2_cv": r2_cv,
                "rmse_cv": rmse_cv,
                "mae_cv": mae_cv,
                "spearman_r": spearman_val,
                "roc_auc_cv": None,
                "f1_cv": None,
                "accuracy_cv": None,
            }
        else:
            y_bin = y_all.astype(int)
            oof_prob = np.zeros(len(y_bin), dtype=np.float32)
            for tr_idx, va_idx in splitter_splits:
                lr_pipe = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, C=1.0, class_weight="balanced"))
                lr_pipe.fit(X[tr_idx], y_bin[tr_idx])
                rf = RandomForestClassifier(n_estimators=60, max_depth=8, random_state=42, class_weight="balanced", n_jobs=1)
                rf.fit(X[tr_idx], y_bin[tr_idx])
                p_lr = lr_pipe.predict_proba(X[va_idx])[:, 1]
                p_rf = rf.predict_proba(X[va_idx])[:, 1]
                oof_prob[va_idx] = 0.5 * p_lr + 0.5 * p_rf

            auc_cv = round(float(roc_auc_score(y_bin, oof_prob)), 3)
            preds_bin = (oof_prob >= 0.5).astype(int)
            f1_val = round(float(f1_score(y_bin, preds_bin, zero_division=0)), 3)
            acc_val = round(float(accuracy_score(y_bin, preds_bin)), 3)
            primary_score = auc_cv

            row_out = {
                "featurizer_key": fkey,
                "label": avail_meta[fkey]["label"],
                "kind": avail_meta[fkey]["kind"],
                "dims": int(X.shape[1]),
                "ms_per_mol": ms_per_mol,
                "primary_metric_name": "ROC-AUC (OOF)",
                "primary_score": primary_score,
                "r2_cv": None,
                "rmse_cv": None,
                "mae_cv": None,
                "spearman_r": None,
                "roc_auc_cv": auc_cv,
                "f1_cv": f1_val,
                "accuracy_cv": acc_val,
            }

        if fkey == "morgan_physchem":
            baseline_primary = primary_score
        raw_rows.append(row_out)

    if not raw_rows:
        raise ValueError("No featurizers could be benchmarked.")

    if baseline_primary is None:
        baseline_primary = raw_rows[0]["primary_score"]

    # Sort descending by primary score
    raw_rows.sort(key=lambda r: r["primary_score"], reverse=True)
    best_non_base = next((r for r in raw_rows if r["featurizer_key"] != "morgan_physchem"), None)
    best_key = raw_rows[0]["featurizer_key"]

    for r in raw_rows:
        delta = round(float(r["primary_score"] - baseline_primary), 3)
        r["delta_vs_baseline"] = delta
        if r["featurizer_key"] == "morgan_physchem":
            r["recommendation"] = "Baseline"
        elif delta >= 0.015 and r["featurizer_key"] == best_key:
            r["recommendation"] = "Promote"
        elif delta >= -0.015:
            r["recommendation"] = "Competitive"
        else:
            r["recommendation"] = "Below Baseline"

    recommended_key = (
        best_non_base["featurizer_key"]
        if best_non_base and best_non_base["recommendation"] == "Promote"
        else "morgan_physchem"
    )

    return {
        "dataset_label": dataset_label,
        "task_type": eff_task,
        "split_mode": eff_split,
        "n_splits": k_folds,
        "n_samples": len(pairs),
        "n_scaffolds": n_scaffolds,
        "baseline_key": "morgan_physchem",
        "recommended_key": recommended_key,
        "results": raw_rows,
        "notes": notes,
    }
