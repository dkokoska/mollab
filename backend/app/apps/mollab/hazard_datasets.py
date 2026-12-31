import csv
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import re
import sqlite3
import threading
from typing import Any, Dict, List, Optional, Tuple
import zipfile

import joblib
import numpy as np
import openpyxl
from rdkit import DataStructs
import requests
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold

from .chem import compute_morgan_and_maccs, morgan_fp_bytes, standardize_smiles
from .db import MOLLAB_DATA_DIR, MOLLAB_DB_PATH
from .moa_datasets import predict_moa_for_smiles

APISTOX_CSV_URL = "https://raw.githubusercontent.com/j-adamczyk/ApisTox_dataset/master/outputs/dataset_final.csv"
EFSA_ZENODO_BASE = "https://zenodo.org/api/records/8120114/files"
EFSA_FILES = (
    "SubstanceCharacterisation_KJ_2023.xlsx",
    "ReferenceValues_KJ_2023.xlsx",
    "Genotoxicity_KJ_2023.xlsx",
    "ReferencePoints_KJ_2023.xlsx",
)
EPA_ECOTOX_DIR_URL = "https://gaftp.epa.gov/ecotox/"
EPA_ECOTOX_ZIP_RE = re.compile(r"ecotox_ascii_(\d{2})_(\d{2})_(\d{4})\.zip", re.IGNORECASE)

_HEADERS = {"User-Agent": "MolLab/1.0 (Crop Protection Discovery)"}
_EXCEL_HEX_RE = re.compile(r"_x([0-9A-Fa-f]{4})_")
_CACHE_LOCK = threading.Lock()
_INDEX_CACHE: Dict[Tuple[str, str], Tuple[str, List[Any], List[Dict[str, Any]]]] = {}
_BEE_MODEL_CACHE: Dict[str, Tuple[str, Any]] = {}


def _decode_efsa_str(val: Any) -> str:
    if val is None:
        return ""
    s = str(val)
    if "_x" in s:
        s = _EXCEL_HEX_RE.sub(lambda m: chr(int(m.group(1), 16)), s)
    return s.strip()


# Tuple: (substance_name, cas, smiles, regulatory_status, regulatory_reason)
EU_REGULATORY_WATCHLIST: List[Tuple[str, str, str, str, str]] = [
    ("Atrazine", "1912-24-9", "CCNc1nc(Cl)nc(NC(C)C)n1", "EU Non-Approved", "Groundwater contamination & endocrine disruption concern"),
    ("Simazine", "122-34-9", "CCNc1nc(Cl)nc(NCC)n1", "EU Non-Approved", "Groundwater leaching & triazine metabolite persistence"),
    ("Paraquat", "4685-14-7", "C[n+]1ccc(-c2cc[n+](C)cc2)cc1", "EU Non-Approved", "Severe acute mammalian pulmonary & operator toxicity"),
    ("Diquat", "2764-72-9", "c1cc[n+]2c(c1)-c1cccc[n+]1CC2", "EU Non-Approved", "Operator neurotoxicity / avian risk; withdrawn in EU"),
    ("Chlorpyrifos", "2921-88-2", "CCOP(=S)(OCC)Oc1nc(Cl)c(Cl)cc1Cl", "EU Non-Approved", "Developmental neurotoxicity & genotoxicity concerns"),
    ("Chlorpyrifos-methyl", "5598-13-0", "COP(=S)(OC)Oc1nc(Cl)c(Cl)cc1Cl", "EU Non-Approved", "Developmental neurotoxicity; EU non-renewal"),
    ("Imidacloprid", "138261-41-3", "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1", "EU Non-Approved", "Acute honeybee / pollinator nAChR toxicity (outdoor ban)"),
    ("Clothianidin", "210880-92-5", "CNC(=N[N+](=O)[O-])NCc1cnc(Cl)s1", "EU Non-Approved", "Acute honeybee / pollinator risk (neonicotinoid)"),
    ("Thiamethoxam", "153719-23-4", "CN1COCN(Cc2cnc(Cl)s2)C1=N[N+](=O)[O-]", "EU Non-Approved", "Acute honeybee / pollinator risk (neonicotinoid)"),
    ("Thiacloprid", "111988-49-9", "N#CN=C1SCCN1Cc1ccc(Cl)nc1", "EU Non-Approved", "Endocrine disruption, reprotoxicity & groundwater metabolites"),
    ("Fipronil", "120068-37-3", "N#Cc1nn(-c2c(Cl)cc(C(F)(F)F)cc2Cl)c(N)c1S(=O)C(F)(F)F", "EU Non-Approved", "High acute honeybee & aquatic organism toxicity"),
    ("Carbofuran", "1563-66-2", "CNC(=O)Oc1cccc2c1OC(C)(C)C2", "EU Non-Approved", "Severe acute avian, mammalian & pollinator AChE toxicity"),
    ("Aldicarb", "116-06-3", "CNC(=O)ON=CC(C)(C)SC", "EU Non-Approved", "WHO Ia extremely hazardous carbamate & groundwater leacher"),
    ("Oxamyl", "23135-22-0", "CNC(=O)ON=C(SC)C(=O)N(C)C", "EU Non-Approved", "Acute mammalian oral/dermal toxicity; EU non-renewal"),
    ("Methomyl", "16752-77-5", "CNC(=O)ON=C(C)SC", "EU Non-Approved", "High acute mammalian, aquatic & pollinator risk"),
    ("Chlorothalonil", "1897-45-6", "N#Cc1c(Cl)c(C#N)c(Cl)c(Cl)c1Cl", "EU Non-Approved", "Aquatic toxicity & persistent groundwater sulfonate metabolites"),
    ("Linuron", "330-55-2", "CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1", "EU Non-Approved", "CMR reproductive toxicity (Cat. 1B) & endocrine concern"),
    ("Diuron", "330-54-1", "CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1", "EU Non-Approved", "Carcinogenicity / aquatic toxicity concern; EU non-approved"),
    ("Isoproturon", "34123-59-6", "CC(C)c1ccc(NC(=O)N(C)C)cc1", "EU Non-Approved", "Reproductive toxicity & groundwater contamination"),
    ("Epoxiconazole", "133855-98-8", "Fc1ccc(C2(OC2c2ccccc2Cl)Cn2cncn2)cc1", "EU Non-Approved", "Reprotoxicity Cat. 1B & endocrine disruption concern"),
    ("Propiconazole", "60207-90-1", "CCC1COC(Cn2cncn2)(c2ccc(Cl)cc2Cl)O1", "EU Non-Approved", "Reprotoxicity Cat. 1B & persistent triazole soil metabolite"),
    ("Cyproconazole", "94361-06-5", "CC(C1CC1)(O)C(C)c1ccc(Cl)cc1", "EU Non-Approved", "Reprotoxicity Cat. 1B; EU non-renewal"),
    ("Alachlor", "15972-60-8", "CCc1cccc(CC)c1N(COC)C(=O)CCl", "EU Non-Approved", "Carcinogenicity Cat. 2 & ESA/OA groundwater degradates"),
    ("Acetochlor", "34256-82-1", "CCc1cccc(C)c1N(COCC)C(=O)CCl", "EU Non-Approved", "Groundwater contamination & reprotoxicity/carcinogenicity flags"),
    ("S-Metolachlor", "87392-12-9", "CCc1cccc(C)c1N(C(=O)CCl)[C@@H](C)COC", "EU Non-Approved", "Groundwater ESA/OA metabolites above EFSA parametric limits"),
    ("Trifluralin", "1582-09-8", "CCCN(CCC)c1c([N+](=O)[O-])cc(C(F)(F)F)cc1[N+](=O)[O-]", "EU Non-Approved", "PBT / vPvB aquatic toxicity & carcinogenicity concern"),
    ("Glufosinate", "51276-47-2", "CP(=O)(O)CCC(N)C(=O)O", "EU Non-Approved", "Reproductive toxicity Cat. 1B cut-off criterion"),
    ("Carbendazim", "10605-21-7", "COC(=O)Nc1nc2ccccc2[nH]1", "EU Non-Approved", "Germ-cell mutagenicity (Muta. 1B) & reprotoxicity (Repr. 1B)"),
    ("Iprodione", "36734-19-7", "CC(C)NC(=O)N1CC(=O)N(c2cc(Cl)cc(Cl)c2)C1=O", "EU Non-Approved", "Carcinogenicity Cat. 2, reprotoxicity & groundwater metabolites"),
    ("Bifenthrin", "82657-04-3", "Cc1c(COC(=O)[C@@H]2[C@@H](/C=C(\\Cl)C(F)(F)F)C2(C)C)cccc1-c1ccccc1", "EU Non-Approved", "High aquatic bioaccumulation (PBT) & mammalian neurotoxicity"),
    ("Permethrin", "52645-53-1", "CC1(C)C(C=C(Cl)Cl)C1C(=O)OCc1cccc(Oc2ccccc2)c1", "EU Non-Approved", "Severe acute aquatic & honeybee toxicity"),
    ("Diazinon", "333-41-5", "CCOP(=S)(OCC)Oc1cc(C)nc(C(C)C)n1", "EU Non-Approved", "Acute organophosphate neurotoxicity & avian/aquatic hazard"),
    ("Parathion", "56-38-2", "CCOP(=S)(OCC)Oc1ccc([N+](=O)[O-])cc1", "EU Non-Approved", "WHO Ia extremely hazardous organophosphate"),
    ("Dimethoate", "60-51-5", "CNC(=O)CSP(=S)(OC)OC", "EU Non-Approved", "Genotoxicity concern & high honeybee toxicity"),
    ("Bromoxynil", "1689-84-5", "N#Cc1cc(Br)c(O)c(Br)c1", "EU Non-Approved", "Developmental/reprotoxicity & endocrine disruption risk"),
    ("Indoxacarb", "173584-44-6", "COC(=O)N(c1ccc(OC(F)(F)F)cc1)C(=O)N1CO[C@]2(C(=O)OC)Cc3cc(Cl)ccc3C2=N1", "EU Non-Approved", "High mammalian neurotoxicity & honeybee/avian risk"),
    ("Flufenacet", "142459-58-3", "CC(C)N(C(=O)COc1nnc(C(F)(F)F)s1)c1ccc(F)cc1", "EU Non-Approved", "Persistent TFA groundwater metabolite & endocrine concern (EU 2024)"),
    ("Pendimethalin", "40487-42-1", "CCC(CC)Nc1c([N+](=O)[O-])cc(C)c(C)c1[N+](=O)[O-]", "Candidate for Substitution", "PBT properties (persistent in soil/sediment & bioaccumulative)"),
    ("Diflufenican", "83164-33-4", "O=C(Nc1ccc(F)cc1F)c1cccnc1Oc1cccc(C(F)(F)F)c1", "Candidate for Substitution", "Persistent soil/TFA profile; CfS aquatic & persistence criteria"),
    ("Tebuconazole", "107534-96-3", "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", "Candidate for Substitution", "Reprotoxicity Cat. 2 & persistence (CfS; EFSA Repr. reassessment)"),
    ("Metconazole", "125116-23-6", "CC1(C)CCC(O)(Cn2cncn2)C1Cc1ccc(Cl)cc1", "Candidate for Substitution", "Reprotoxicity Cat. 2 & high soil persistence (CfS)"),
    ("Cypermethrin", "52315-07-8", "CC1(C)C(C=C(Cl)Cl)C1C(=O)OC(C#N)c1cccc(Oc2ccccc2)c1", "Candidate for Substitution", "Severe aquatic & pollinator acute toxicity (low NOEC/EC50)"),
    ("Esfenvalerate", "66230-04-4", "CC(C)C(C(=O)OC(C#N)c1cccc(Oc2ccccc2)c1)c1ccc(Cl)cc1", "Candidate for Substitution", "High BCF / aquatic toxicity & persistence (CfS)"),
    ("Pirimicarb", "23103-98-2", "Cc1nc(N(C)C)nc(OC(=O)N(C)C)c1C", "Candidate for Substitution", "High persistence / carcinogenicity Cat. 2 CfS flags"),
    ("Metribuzin", "21087-64-9", "Cc1nnc(C(C)(C)C)c(=O)n1N", "EU Non-Approved", "Endocrine disruption & groundwater leaching risk (2024 non-renewal)"),
    ("Aclonifen", "74070-46-5", "Nc1c(Cl)cc(Oc2ccccc2)cc1[N+](=O)[O-]", "Candidate for Substitution", "Persistence & carcinogenicity Cat. 2 / aquatic toxicity (CfS)"),
    ("Endosulfan", "115-29-7", "O=S1OCC2C(CO1)C1(Cl)C(Cl)=C(Cl)C2(Cl)C1(Cl)Cl", "Stockholm POP / Banned", "Persistent Organic Pollutant (endocrine & neurotoxic organochlorine)"),
    ("Lindane", "58-89-9", "ClC1C(Cl)C(Cl)C(Cl)C(Cl)C1Cl", "Stockholm POP / Banned", "Persistent Organic Pollutant; bioaccumulative & neurotoxic"),
    ("DDT", "50-29-3", "Clc1ccc(C(c2ccc(Cl)cc2)C(Cl)(Cl)Cl)cc1", "Stockholm POP / Banned", "Persistent Organic Pollutant; extreme BCF & endocrine disruption"),
    ("Pentachlorophenol", "87-86-5", "Oc1c(Cl)c(Cl)c(Cl)c(Cl)c1Cl", "Stockholm POP / Banned", "Persistent Organic Pollutant; uncoupler & dioxin impurity risk"),
]


def _resolve_db_key(conn: sqlite3.Connection) -> str:
    try:
        rows = conn.execute("PRAGMA database_list").fetchall()
        for r in rows:
            if len(r) >= 3 and r[1] == "main":
                p = str(r[2] or "").strip()
                return str(Path(p).resolve()) if p and p != ":memory:" else ":memory:"
    except Exception:
        pass
    return str(MOLLAB_DB_PATH.resolve())


def _model_path_for_db(db_key: str) -> Optional[Path]:
    if not db_key or db_key == ":memory:":
        return None
    if db_key == str(MOLLAB_DB_PATH.resolve()):
        MOLLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)
        return MOLLAB_DATA_DIR / "apistox_bee_model.joblib"
    p = Path(db_key).parent
    p.mkdir(parents=True, exist_ok=True)
    return p / f"{Path(db_key).stem}_apistox_bee_model.joblib"


def _invalidate_cache_for_db(db_key: str) -> None:
    with _CACHE_LOCK:
        for tbl in ("apistox", "efsa", "ecotox"):
            _INDEX_CACHE.pop((db_key, tbl), None)


def _normalize_cas(cas: Any) -> str:
    if cas is None:
        return ""
    digits = re.sub(r"[^0-9]", "", str(cas))
    return digits.lstrip("0")


def _format_cas(cas_norm: str) -> str:
    if not cas_norm:
        return ""
    if len(cas_norm) >= 4:
        return f"{cas_norm[:-3]}-{cas_norm[-3:-1]}-{cas_norm[-1]}"
    return cas_norm


def _comptox_url(dtxsid: str) -> Optional[str]:
    clean = (dtxsid or "").strip()
    return f"https://comptox.epa.gov/dashboard/chemical/details/{clean}" if clean else None


def _genra_url(dtxsid: str) -> Optional[str]:
    clean = (dtxsid or "").strip()
    return f"https://comptox.epa.gov/genra/?chem_id={clean}" if clean else None


def _build_cas_structure_map(conn: sqlite3.Connection) -> Dict[str, Tuple[str, str, bytes]]:
    _ensure_watchlist_seeded(conn)
    cas_map: Dict[str, Tuple[str, str, bytes]] = {}
    for tbl in ("mollab_efsa_hazards", "mollab_apistox"):
        rows = conn.execute(
            f"SELECT cas, canonical_smiles, inchikey, morgan_fp FROM {tbl} "
            "WHERE cas != '' AND canonical_smiles != '' AND morgan_fp IS NOT NULL"
        ).fetchall()
        for r in rows:
            cn = _normalize_cas(r["cas"])
            if cn and cn not in cas_map:
                cas_map[cn] = (r["canonical_smiles"], r["inchikey"], bytes(r["morgan_fp"]))
    return cas_map


def _backfill_ecotox_structures(conn: sqlite3.Connection) -> int:
    """Link existing mollab_ecotox rows without structures against known ApisTox / EFSA CAS->SMILES."""
    has_ecotox = conn.execute("SELECT 1 FROM mollab_ecotox LIMIT 1").fetchone()
    if not has_ecotox:
        return 0
    cas_map = _build_cas_structure_map(conn)
    if not cas_map:
        return 0
    rows = conn.execute(
        "SELECT id, cas_norm FROM mollab_ecotox WHERE canonical_smiles = '' OR morgan_fp IS NULL"
    ).fetchall()
    updates: List[Tuple[str, str, bytes, int]] = []
    for r in rows:
        hit = cas_map.get(r["cas_norm"])
        if hit:
            updates.append((hit[0], hit[1], hit[2], int(r["id"])))
    if updates:
        conn.executemany(
            "UPDATE mollab_ecotox SET canonical_smiles = ?, inchikey = ?, morgan_fp = ? WHERE id = ?",
            updates,
        )
        linked_total = int(
            conn.execute("SELECT COUNT(*) FROM mollab_ecotox WHERE canonical_smiles != ''").fetchone()[0]
        )
        sync_r = conn.execute(
            "SELECT metadata_json FROM mollab_dataset_syncs WHERE dataset_key = 'epa_ecotox'"
        ).fetchone()
        if sync_r:
            try:
                meta = json.loads(sync_r["metadata_json"] or "{}")
            except Exception:
                meta = {}
            meta["structure_linked_count"] = linked_total
            conn.execute(
                "UPDATE mollab_dataset_syncs SET metadata_json = ? WHERE dataset_key = 'epa_ecotox'",
                (json.dumps(meta),),
            )
        conn.commit()
        _invalidate_cache_for_db(_resolve_db_key(conn))
    return len(updates)


def _upsert_sync_meta(
    conn: sqlite3.Connection,
    dataset_key: str,
    label: str,
    status: str,
    row_count: int,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO mollab_dataset_syncs (dataset_key, label, status, row_count, metadata_json, synced_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(dataset_key) DO UPDATE SET
            label = excluded.label,
            status = excluded.status,
            row_count = excluded.row_count,
            metadata_json = excluded.metadata_json,
            synced_at = excluded.synced_at
        """,
        (dataset_key, label, status, int(row_count), json.dumps(metadata or {}), now),
    )


def seed_eu_watchlist(conn: sqlite3.Connection) -> int:
    """Idempotently seed curated EU Non-Approved / Candidates for Substitution / Stockholm POPs into mollab_efsa_hazards."""
    count = 0
    for name, cas, raw_smi, reg_status, reg_reason in EU_REGULATORY_WATCHLIST:
        try:
            mol, canon, ik, _ = standardize_smiles(raw_smi)
            fp_b = morgan_fp_bytes(mol)
        except Exception:
            continue
        conn.execute(
            """
            INSERT INTO mollab_efsa_hazards (
                substance_name, cas, canonical_smiles, inchikey,
                regulatory_status, regulatory_reason, source, morgan_fp
            )
            VALUES (?, ?, ?, ?, ?, ?, 'EU Regulatory Watchlist', ?)
            ON CONFLICT(canonical_smiles) DO UPDATE SET
                substance_name = CASE
                    WHEN mollab_efsa_hazards.substance_name = '' THEN excluded.substance_name
                    ELSE mollab_efsa_hazards.substance_name
                END,
                cas = CASE
                    WHEN mollab_efsa_hazards.cas = '' THEN excluded.cas
                    ELSE mollab_efsa_hazards.cas
                END,
                regulatory_status = excluded.regulatory_status,
                regulatory_reason = excluded.regulatory_reason,
                source = CASE
                    WHEN mollab_efsa_hazards.source LIKE '%EFSA%' AND mollab_efsa_hazards.source NOT LIKE '%Watchlist%'
                        THEN mollab_efsa_hazards.source || ' + EU Watchlist'
                    WHEN mollab_efsa_hazards.source = '' THEN 'EU Regulatory Watchlist'
                    ELSE mollab_efsa_hazards.source
                END,
                morgan_fp = COALESCE(mollab_efsa_hazards.morgan_fp, excluded.morgan_fp)
            """,
            (name, cas, canon, ik, reg_status, reg_reason, fp_b),
        )
        count += 1

    _upsert_sync_meta(
        conn,
        "eu_watchlist",
        "EU Non-Approved / CfS / Stockholm POPs Watchlist",
        "ready",
        count,
        {"curated_count": count},
    )
    conn.commit()
    _invalidate_cache_for_db(_resolve_db_key(conn))
    return count


def _ensure_watchlist_seeded(conn: sqlite3.Connection) -> None:
    row = conn.execute(
        "SELECT row_count FROM mollab_dataset_syncs WHERE dataset_key = 'eu_watchlist'"
    ).fetchone()
    if row and int(row["row_count"] or 0) > 0:
        has_rows = conn.execute(
            "SELECT 1 FROM mollab_efsa_hazards WHERE regulatory_status != '' LIMIT 1"
        ).fetchone()
        if has_rows:
            return
    seed_eu_watchlist(conn)


def _fp_to_numpy(fp: Any) -> np.ndarray:
    arr = np.zeros((2048,), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, arr)
    return arr


def _train_and_save_bee_model(
    conn: sqlite3.Connection,
    X_rows: List[np.ndarray],
    y_vals: List[int],
) -> Dict[str, Any]:
    n_total = len(X_rows)
    n_pos = sum(1 for y in y_vals if y == 1)
    n_neg = n_total - n_pos
    if n_total < 16 or n_pos < 5 or n_neg < 5:
        return {"trained": False, "cv_roc_auc": None, "n_train": n_total}

    X = np.vstack(X_rows)
    y = np.asarray(y_vals, dtype=np.int32)

    n_splits = 5 if min(n_pos, n_neg) >= 10 else 3
    cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
    oof = np.zeros(n_total, dtype=np.float64)
    for tr_idx, va_idx in cv.split(X, y):
        lr_cv = LogisticRegression(max_iter=500, class_weight="balanced", C=0.5, solver="lbfgs")
        rf_cv = RandomForestClassifier(
            n_estimators=120,
            class_weight="balanced_subsample",
            random_state=42,
            n_jobs=-1,
        )
        lr_cv.fit(X[tr_idx], y[tr_idx])
        rf_cv.fit(X[tr_idx], y[tr_idx])
        p_lr = lr_cv.predict_proba(X[va_idx])[:, 1]
        p_rf = rf_cv.predict_proba(X[va_idx])[:, 1]
        oof[va_idx] = 0.45 * p_lr + 0.55 * p_rf

    cv_auc = round(float(roc_auc_score(y, oof)), 4)

    lr_full = LogisticRegression(max_iter=600, class_weight="balanced", C=0.5, solver="lbfgs")
    rf_full = RandomForestClassifier(
        n_estimators=160,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )
    lr_full.fit(X, y)
    rf_full.fit(X, y)

    bundle = {
        "lr": lr_full,
        "rf": rf_full,
        "cv_roc_auc": cv_auc,
        "n_train": int(n_total),
        "n_toxic": int(n_pos),
    }

    db_key = _resolve_db_key(conn)
    sig = f"{n_total}:{n_pos}"
    with _CACHE_LOCK:
        _BEE_MODEL_CACHE[db_key] = (sig, bundle)

    mpath = _model_path_for_db(db_key)
    if mpath is not None:
        try:
            joblib.dump(bundle, mpath)
        except Exception:
            pass

    return {"trained": True, "cv_roc_auc": cv_auc, "n_train": n_total}


def _load_bee_model(conn: sqlite3.Connection) -> Optional[Dict[str, Any]]:
    db_key = _resolve_db_key(conn)
    with _CACHE_LOCK:
        entry = _BEE_MODEL_CACHE.get(db_key)
        if entry is not None:
            return entry[1]

    mpath = _model_path_for_db(db_key)
    if mpath is not None and mpath.exists():
        try:
            bundle = joblib.load(mpath)
            if isinstance(bundle, dict) and "lr" in bundle and "rf" in bundle:
                sig = f"{bundle.get('n_train', 0)}:{bundle.get('n_toxic', 0)}"
                with _CACHE_LOCK:
                    _BEE_MODEL_CACHE[db_key] = (sig, bundle)
                return bundle
        except Exception:
            pass

    # Fallback: train on the fly from DB rows if present (e.g. cold restart with missing joblib)
    rows = conn.execute(
        "SELECT epa_toxic, morgan_fp FROM mollab_apistox WHERE morgan_fp IS NOT NULL"
    ).fetchall()
    if len(rows) >= 16:
        X_rows: List[np.ndarray] = []
        y_vals: List[int] = []
        for r in rows:
            try:
                fp = DataStructs.CreateFromBitString(r["morgan_fp"].decode("ascii"))
                X_rows.append(_fp_to_numpy(fp))
                y_vals.append(int(r["epa_toxic"]))
            except Exception:
                continue
        if len(X_rows) >= 16:
            _train_and_save_bee_model(conn, X_rows, y_vals)
            with _CACHE_LOCK:
                entry2 = _BEE_MODEL_CACHE.get(db_key)
                if entry2 is not None:
                    return entry2[1]
    return None


def _predict_bee_prob(bundle: Optional[Dict[str, Any]], fp: Any) -> Optional[float]:
    if not bundle:
        return None
    try:
        x = _fp_to_numpy(fp).reshape(1, -1)
        p_lr = float(bundle["lr"].predict_proba(x)[0, 1])
        p_rf = float(bundle["rf"].predict_proba(x)[0, 1])
        return round(0.45 * p_lr + 0.55 * p_rf, 3)
    except Exception:
        return None


def sync_apistox_dataset(conn: sqlite3.Connection, csv_text: Optional[str] = None) -> Dict[str, Any]:
    """Download/ingest ApisTox (honeybee toxicity) dataset into mollab_apistox and train local ML ensemble."""
    if csv_text is None:
        resp = requests.get(APISTOX_CSV_URL, headers=_HEADERS, timeout=30)
        if resp.status_code != 200:
            raise ValueError(f"Failed to download ApisTox dataset (HTTP {resp.status_code}).")
        csv_text = resp.text

    reader = csv.DictReader(io.StringIO(csv_text))
    records: List[Tuple[Any, ...]] = []
    seen_canon: set[str] = set()
    X_rows: List[np.ndarray] = []
    y_vals: List[int] = []
    toxic_count = 0

    for row in reader:
        raw_smi = (row.get("SMILES") or "").strip()
        if not raw_smi:
            continue
        try:
            mol, canon, ik, _ = standardize_smiles(raw_smi)
        except Exception:
            continue
        if canon in seen_canon:
            continue
        seen_canon.add(canon)

        fp, _ = compute_morgan_and_maccs(mol)
        fp_b = fp.ToBitString().encode("ascii")

        classes = []
        if str(row.get("herbicide") or "0") == "1":
            classes.append("Herbicide")
        if str(row.get("fungicide") or "0") == "1":
            classes.append("Fungicide")
        if str(row.get("insecticide") or "0") == "1":
            classes.append("Insecticide")
        if str(row.get("other_agrochemical") or "0") == "1" and not classes:
            classes.append("Other Agrochemical")
        agro_cls = ", ".join(classes) if classes else "Agrochemical / Organic"

        try:
            label = 1 if int(float(row.get("label") or 0)) == 1 else 0
        except Exception:
            label = 0
        try:
            ppdb_lvl = int(float(row.get("ppdb_level") or 0))
        except Exception:
            ppdb_lvl = 0
        try:
            yr = int(float(row["year"])) if row.get("year") else None
        except Exception:
            yr = None

        if label == 1:
            toxic_count += 1
        X_rows.append(_fp_to_numpy(fp))
        y_vals.append(label)

        records.append(
            (
                str(row.get("name") or "").strip(),
                str(row.get("CID") or "").strip(),
                str(row.get("CAS") or "").strip(),
                canon,
                ik,
                str(row.get("source") or "").strip(),
                yr,
                str(row.get("toxicity_type") or "").strip(),
                agro_cls,
                label,
                ppdb_lvl,
                fp_b,
            )
        )

    conn.execute("DELETE FROM mollab_apistox")
    conn.executemany(
        """
        INSERT INTO mollab_apistox (
            name, cid, cas, canonical_smiles, inchikey, source, year,
            toxicity_type, agro_class, epa_toxic, ppdb_level, morgan_fp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        records,
    )
    ml_info = _train_and_save_bee_model(conn, X_rows, y_vals)
    _upsert_sync_meta(
        conn,
        "apistox",
        "ApisTox Honeybee (Apis mellifera) Acute Toxicity",
        "ready",
        len(records),
        {
            "toxic_count": toxic_count,
            "non_toxic_count": len(records) - toxic_count,
            "cv_roc_auc": ml_info.get("cv_roc_auc"),
            "ml_trained": bool(ml_info.get("trained")),
            "source_url": APISTOX_CSV_URL,
        },
    )
    conn.commit()
    _invalidate_cache_for_db(_resolve_db_key(conn))
    _backfill_ecotox_structures(conn)
    return {"row_count": len(records), "toxic_count": toxic_count, **ml_info}


def _genotox_severity_rank(val: str) -> int:
    low = val.lower()
    if "positive" in low:
        return 4
    if "ambiguous" in low or "equivocal" in low:
        return 3
    if "negative" in low:
        return 2
    if low and low not in ("no data", "not determined", "not applicable"):
        return 1
    return 0


def sync_efsa_openfoodtox_dataset(
    conn: sqlite3.Connection,
    file_blobs: Optional[Dict[str, bytes]] = None,
) -> Dict[str, Any]:
    """Download/ingest EFSA OpenFoodTox 2023 workbooks from Zenodo (8120114) and merge with EU Watchlist."""
    blobs: Dict[str, bytes] = {}
    for fname in EFSA_FILES:
        if file_blobs and fname in file_blobs:
            blobs[fname] = file_blobs[fname]
        else:
            r = requests.get(f"{EFSA_ZENODO_BASE}/{fname}/content", headers=_HEADERS, timeout=45)
            if r.status_code != 200:
                raise ValueError(f"Failed to download EFSA OpenFoodTox file '{fname}' (HTTP {r.status_code}).")
            blobs[fname] = r.content

    def _iter_sheet_rows(raw_bytes: bytes):
        wb = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        header = next(it, None)
        if header is not None:
            cols = [str(c or "").strip() for c in header]
            for row in it:
                yield cols, row
        wb.close()

    # 1. Genotoxicity per substance
    genotox_map: Dict[str, str] = {}
    for cols, row in _iter_sheet_rows(blobs["Genotoxicity_KJ_2023.xlsx"]):
        row_d = dict(zip(cols, row))
        sub = _decode_efsa_str(row_d.get("Substance")).lower()
        val = _decode_efsa_str(row_d.get("Genotoxicity"))
        if not sub or not val:
            continue
        prev = genotox_map.get(sub, "")
        if _genotox_severity_rank(val) > _genotox_severity_rank(prev):
            genotox_map[sub] = val

    # 2. Reference Values (ADI / ARfD / AOEL) keeping lowest numeric value per category
    ref_vals: Dict[str, Dict[str, Tuple[float, str]]] = {}
    for cols, row in _iter_sheet_rows(blobs["ReferenceValues_KJ_2023.xlsx"]):
        row_d = dict(zip(cols, row))
        sub = _decode_efsa_str(row_d.get("Substance")).lower()
        assess = _decode_efsa_str(row_d.get("Assessment")).upper()
        val_raw = row_d.get("value")
        unit = _decode_efsa_str(row_d.get("unit"))
        if not sub or assess not in ("ADI", "ARFD", "AOEL"):
            continue
        try:
            num = float(str(val_raw).replace(",", "."))
        except Exception:
            continue
        bucket = ref_vals.setdefault(sub, {})
        key = "ARfD" if assess == "ARFD" else assess
        prev = bucket.get(key)
        txt = f"{num:g} {unit}".strip()
        if prev is None or num < prev[0]:
            bucket[key] = (num, txt)

    # 3. Reference Points (Human health NOAEL/LOAEL, Water Ecotox, Soil Ecotox)
    ref_pts: Dict[str, Dict[str, Tuple[float, str]]] = {}
    for cols, row in _iter_sheet_rows(blobs["ReferencePoints_KJ_2023.xlsx"]):
        row_d = dict(zip(cols, row))
        sub = _decode_efsa_str(row_d.get("Substance")).lower()
        study = _decode_efsa_str(row_d.get("Study")).lower()
        ep = _decode_efsa_str(row_d.get("Endpoint"))
        species = _decode_efsa_str(row_d.get("Species"))
        val_raw = row_d.get("value")
        unit = _decode_efsa_str(row_d.get("unit"))
        if not sub or val_raw is None:
            continue
        try:
            num = float(str(val_raw).replace(",", "."))
        except Exception:
            continue

        if "human" in study and ep.upper() in ("NOAEL", "LOAEL", "LD50", "BMDL"):
            slot = "human_noael"
        elif "water compartment" in study:
            slot = "ecotox_water"
        elif "soil compartment" in study:
            slot = "ecotox_soil"
        else:
            continue

        txt = f"{ep} {num:g} {unit}".strip() + (f" ({species})" if species else "")
        bucket = ref_pts.setdefault(sub, {})
        prev = bucket.get(slot)
        if prev is None or num < prev[0]:
            bucket[slot] = (num, txt)

    # 4. Join with SubstanceCharacterisation SMILES and standardize with RDKit
    sub_records: Dict[str, Tuple[Any, ...]] = {}
    for cols, row in _iter_sheet_rows(blobs["SubstanceCharacterisation_KJ_2023.xlsx"]):
        row_d = dict(zip(cols, row))
        raw_smi = _decode_efsa_str(row_d.get("smiles"))
        if not raw_smi:
            continue
        sub_display = _decode_efsa_str(row_d.get("Substance") or row_d.get("Component"))
        sub_key = sub_display.lower()
        cas = _decode_efsa_str(row_d.get("CASNumber"))
        try:
            mol, canon, ik, _ = standardize_smiles(raw_smi)
        except Exception:
            continue
        if canon in sub_records:
            continue

        fp_b = morgan_fp_bytes(mol)
        geno = genotox_map.get(sub_key, "")
        rvals = ref_vals.get(sub_key, {})
        rpts = ref_pts.get(sub_key, {})

        sub_records[canon] = (
            sub_display,
            cas,
            canon,
            ik,
            geno,
            rvals.get("ADI", (0.0, ""))[1],
            rvals.get("ARfD", (0.0, ""))[1],
            rvals.get("AOEL", (0.0, ""))[1],
            rpts.get("human_noael", (0.0, ""))[1],
            rpts.get("ecotox_water", (0.0, ""))[1],
            rpts.get("ecotox_soil", (0.0, ""))[1],
            "EFSA OpenFoodTox Evaluated",
            "",
            "EFSA OpenFoodTox 2023",
            fp_b,
        )

    rows_list = list(sub_records.values())
    conn.execute("DELETE FROM mollab_efsa_hazards")
    conn.executemany(
        """
        INSERT INTO mollab_efsa_hazards (
            substance_name, cas, canonical_smiles, inchikey,
            genotoxicity, adi_text, arfd_text, aoel_text,
            human_noael_text, ecotox_water_text, ecotox_soil_text,
            regulatory_status, regulatory_reason, source, morgan_fp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows_list,
    )
    watchlist_count = seed_eu_watchlist(conn)
    _upsert_sync_meta(
        conn,
        "efsa_openfoodtox",
        "EFSA OpenFoodTox 2023 (Zenodo 8120114)",
        "ready",
        len(rows_list),
        {
            "efsa_count": len(rows_list),
            "watchlist_merged": watchlist_count,
            "source_url": f"{EFSA_ZENODO_BASE}",
        },
    )
    conn.commit()
    _invalidate_cache_for_db(_resolve_db_key(conn))
    _backfill_ecotox_structures(conn)
    return {"row_count": len(rows_list), "watchlist_merged": watchlist_count}


def _discover_latest_ecotox_zip_url() -> Tuple[str, str]:
    resp = requests.get(EPA_ECOTOX_DIR_URL, headers=_HEADERS, timeout=30)
    if resp.status_code != 200:
        raise ValueError(f"Failed to list EPA ECOTOX directory (HTTP {resp.status_code}).")
    matches = EPA_ECOTOX_ZIP_RE.findall(resp.text)
    if not matches:
        raise ValueError("No ecotox_ascii_MM_DD_YYYY.zip archive found on EPA ECOTOX server.")
    ranked = sorted(
        matches,
        key=lambda m: (int(m[2]), int(m[0]), int(m[1])),
        reverse=True,
    )
    mm, dd, yyyy = ranked[0]
    filename = f"ecotox_ascii_{mm}_{dd}_{yyyy}.zip"
    return f"{EPA_ECOTOX_DIR_URL}{filename}", filename


def _convert_aquatic_to_mg_l(val: float, unit: str) -> Optional[float]:
    if val <= 0:
        return None
    u = re.sub(r"\s+", " ", (unit or "").strip().lower())
    for prefix in ("ai ", "ae ", "active ingredient "):
        if u.startswith(prefix):
            u = u[len(prefix):].strip()
    if u in ("mg/l", "mg/dm3", "ppm", "ug/ml", "mg/l water", "g/m3"):
        return val
    if u in ("ug/l", "µg/l", "ppb", "ng/ml"):
        return val / 1000.0
    if u in ("ng/l", "pg/ml", "ppt"):
        return val / 1_000_000.0
    if u in ("g/l", "mg/ml"):
        return val * 1000.0
    return None


def _convert_terrestrial_to_mg_kg(val: float, unit: str) -> Optional[float]:
    if val <= 0:
        return None
    u = re.sub(r"\s+", " ", (unit or "").strip().lower())
    for prefix in ("ai ", "ae ", "active ingredient "):
        if u.startswith(prefix):
            u = u[len(prefix):].strip()
    if u in ("mg/kg", "mg/kg bdwt", "mg/kg bw", "mg/kg diet", "mg/kg soil", "mg/kg dw", "mg/kg ww", "ug/g", "ppm"):
        return val
    if u in ("ug/kg", "µg/kg", "ppb"):
        return val / 1000.0
    if u in ("g/kg", "mg/g"):
        return val * 1000.0
    return None


def _classify_aquatic_hazard(min_mg_l: Optional[float]) -> str:
    if min_mg_l is None:
        return ""
    if min_mg_l <= 1.0:
        return "High"
    if min_mg_l <= 100.0:
        return "Moderate"
    return "Low"


def _classify_ecotox_species(ecotox_group: str, tax_class: str, latin: str, common: str) -> Optional[Tuple[str, str]]:
    grp = (ecotox_group or "").lower()
    cls = (tax_class or "").lower()
    lat = (latin or "").lower()
    com = (common or "").lower()
    display = common.strip() or latin.strip() or "Species"

    if "fish" in grp or cls in ("actinopterygii", "osteichthyes", "chondrichthyes"):
        return "fish", display
    if "bird" in grp or cls == "aves":
        return "bird", display
    if "worm" in grp or "eisenia" in lat or "lumbricus" in lat:
        return "worm", display
    if (
        "algae" in grp
        or "moss" in grp
        or ("plant" in grp and ("lemna" in lat or "duckweed" in com or "aquatic" in grp or "macrophyte" in grp))
    ):
        return "algae", display
    if (
        "crustacean" in grp
        or "mollusc" in grp
        or "invertebrate" in grp
        or "daphnia" in lat
        or "ceriodaphnia" in lat
        or "hyalella" in lat
        or "ameri" in lat and "mysid" in com
    ):
        return "invert", display
    return None


def sync_epa_ecotox_dataset(
    conn: sqlite3.Connection,
    zip_bytes: Optional[bytes] = None,
    version_label: Optional[str] = None,
) -> Dict[str, Any]:
    """Download/ingest US EPA ECOTOX bulk ASCII knowledgebase into mollab_ecotox."""
    cas_struct_map = _build_cas_structure_map(conn)

    tmp_zip_path: Optional[Path] = None
    try:
        if zip_bytes is not None:
            zf = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
            archive_name = version_label or "offline_bundle.zip"
        else:
            zip_url, filename = _discover_latest_ecotox_zip_url()
            archive_name = version_label or filename
            MOLLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)
            tmp_zip_path = MOLLAB_DATA_DIR / "ecotox_download_tmp.zip"
            with requests.get(zip_url, headers=_HEADERS, stream=True, timeout=(25, 240)) as r:
                if r.status_code != 200:
                    raise ValueError(f"Failed to download EPA ECOTOX archive {filename} (HTTP {r.status_code}).")
                with open(tmp_zip_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            f.write(chunk)
            zf = zipfile.ZipFile(tmp_zip_path, "r")

        with zf:
            names_lower = {n.replace("\\", "/").lower(): n for n in zf.namelist()}

            def _find_member(suffix: str) -> str:
                s = suffix.lower()
                for low_n, orig_n in names_lower.items():
                    if low_n.endswith(s):
                        return orig_n
                raise ValueError(f"EPA ECOTOX archive missing expected member '{suffix}'.")

            chem_member = _find_member("validation/chemicals.txt")
            species_member = _find_member("validation/species.txt")
            tests_member = _find_member("tests.txt")
            results_member = _find_member("results.txt")

            # 1. Chemicals lookup (cas_norm -> (chemical_name, dtxsid))
            chem_map: Dict[str, Tuple[str, str]] = {}
            with zf.open(chem_member, "r") as bf:
                txt = io.TextIOWrapper(bf, encoding="utf-8", errors="replace", newline="")
                header_line = txt.readline()
                if header_line:
                    cols = [c.strip().strip('"').lower() for c in header_line.rstrip("\r\n").split("|")]
                    idx_cas = cols.index("cas_number")
                    idx_name = cols.index("chemical_name")
                    idx_dtx = cols.index("dtxsid")
                    for line in txt:
                        parts = line.rstrip("\r\n").split("|")
                        if len(parts) <= max(idx_cas, idx_name, idx_dtx):
                            continue
                        cn = _normalize_cas(parts[idx_cas])
                        if not cn:
                            continue
                        cname = parts[idx_name].strip().strip('"')
                        dtx = parts[idx_dtx].strip().strip('"')
                        chem_map[cn] = (cname, dtx)

            # 2. Species lookup (species_number -> (bucket, display_name))
            species_map: Dict[str, Tuple[str, str]] = {}
            with zf.open(species_member, "r") as bf:
                txt = io.TextIOWrapper(bf, encoding="utf-8", errors="replace", newline="")
                header_line = txt.readline()
                if header_line:
                    cols = [c.strip().strip('"').lower() for c in header_line.rstrip("\r\n").split("|")]
                    idx_num = cols.index("species_number")
                    idx_com = cols.index("common_name")
                    idx_lat = cols.index("latin_name")
                    idx_cls = cols.index("class")
                    idx_grp = cols.index("ecotox_group")
                    for line in txt:
                        parts = line.rstrip("\r\n").split("|")
                        if len(parts) <= max(idx_num, idx_grp):
                            continue
                        sp_num = parts[idx_num].strip().strip('"')
                        if not sp_num:
                            continue
                        classified = _classify_ecotox_species(
                            parts[idx_grp].strip(),
                            parts[idx_cls].strip() if idx_cls < len(parts) else "",
                            parts[idx_lat].strip() if idx_lat < len(parts) else "",
                            parts[idx_com].strip() if idx_com < len(parts) else "",
                        )
                        if classified:
                            species_map[sp_num] = classified

            # 3. Tests mapping (test_id -> (cas_norm, bucket, species_display)) + study counts
            study_counts: Dict[str, int] = {}
            test_map: Dict[str, Tuple[str, str, str]] = {}
            with zf.open(tests_member, "r") as bf:
                txt = io.TextIOWrapper(bf, encoding="utf-8", errors="replace", newline="")
                header_line = txt.readline()
                if header_line:
                    cols = [c.strip().strip('"').lower() for c in header_line.rstrip("\r\n").split("|")]
                    idx_tid = cols.index("test_id")
                    idx_tcas = cols.index("test_cas")
                    idx_sp = cols.index("species_number")
                    idx_hab = cols.index("organism_habitat") if "organism_habitat" in cols else -1
                    req_len = max(idx_tid, idx_tcas, idx_sp, idx_hab)
                    for line in txt:
                        parts = line.rstrip("\r\n").split("|")
                        if len(parts) <= req_len:
                            continue
                        cn = _normalize_cas(parts[idx_tcas])
                        if not cn:
                            continue
                        study_counts[cn] = study_counts.get(cn, 0) + 1
                        sp_info = species_map.get(parts[idx_sp].strip().strip('"'))
                        if not sp_info:
                            continue
                        bucket, sp_disp = sp_info
                        if idx_hab >= 0 and bucket in ("invert", "algae"):
                            hab = parts[idx_hab].strip().lower()
                            if "terrestrial" in hab or hab == "soil":
                                continue
                        tid = parts[idx_tid].strip().strip('"')
                        if tid:
                            test_map[tid] = (cn, bucket, sp_disp)

            # 4. Results stream: aggregate lowest acute LC50/EC50/IC50/LD50 per (cas_norm, bucket)
            best_endpoints: Dict[str, Dict[str, Tuple[float, str]]] = {}
            with zf.open(results_member, "r") as bf:
                txt = io.TextIOWrapper(bf, encoding="utf-8", errors="replace", newline="")
                header_line = txt.readline()
                if header_line:
                    cols = [c.strip().strip('"').lower() for c in header_line.rstrip("\r\n").split("|")]
                    idx_tid = cols.index("test_id")
                    idx_ep = cols.index("endpoint")
                    idx_op = cols.index("conc1_mean_op")
                    idx_val = cols.index("conc1_mean")
                    idx_unit = cols.index("conc1_unit")
                    idx_dur = cols.index("obs_duration_mean") if "obs_duration_mean" in cols else -1
                    idx_duru = cols.index("obs_duration_unit") if "obs_duration_unit" in cols else -1
                    req_len = max(idx_tid, idx_ep, idx_op, idx_val, idx_unit)
                    for line in txt:
                        parts = line.rstrip("\r\n").split("|")
                        if len(parts) <= req_len:
                            continue
                        tinfo = test_map.get(parts[idx_tid].strip().strip('"'))
                        if not tinfo:
                            continue
                        op = parts[idx_op].strip().strip('"')
                        if ">" in op:
                            # Skip right-censored limit tests (e.g. > solubility)
                            continue
                        ep_raw = parts[idx_ep].strip().strip('"').rstrip("*").upper()
                        cn, bucket, sp_disp = tinfo
                        if bucket in ("fish", "invert", "algae"):
                            if not ep_raw.startswith(("LC50", "EC50", "IC50")):
                                continue
                        elif bucket == "bird":
                            if not ep_raw.startswith(("LD50", "LC50")):
                                continue
                        elif bucket == "worm":
                            if not ep_raw.startswith(("LC50", "EC50")):
                                continue

                        val_str = parts[idx_val].strip().strip('"').rstrip("*")
                        if not val_str:
                            continue
                        try:
                            num = float(val_str)
                        except ValueError:
                            continue
                        if not np.isfinite(num) or num <= 0:
                            continue

                        unit_raw = parts[idx_unit].strip().strip('"')
                        if bucket in ("fish", "invert", "algae"):
                            std_val = _convert_aquatic_to_mg_l(num, unit_raw)
                            std_unit = "mg/L"
                        else:
                            std_val = _convert_terrestrial_to_mg_kg(num, unit_raw)
                            std_unit = "mg/kg"
                        if std_val is None:
                            continue

                        dur_txt = ""
                        if idx_dur >= 0 and idx_dur < len(parts):
                            dv = parts[idx_dur].strip().strip('"').rstrip("*")
                            du = parts[idx_duru].strip().strip('"') if idx_duru >= 0 and idx_duru < len(parts) else ""
                            if dv and dv.upper() not in ("NR", "NC"):
                                try:
                                    dnum = float(dv)
                                    dur_txt = f" {dnum:g}{du}" if du else f" {dnum:g}"
                                except ValueError:
                                    pass

                        ep_short = ep_raw[:4]
                        summary_txt = f"{ep_short} {std_val:g} {std_unit} ({sp_disp}{dur_txt})"
                        cas_buckets = best_endpoints.setdefault(cn, {})
                        prev = cas_buckets.get(bucket)
                        if prev is None or std_val < prev[0]:
                            cas_buckets[bucket] = (round(std_val, 6), summary_txt)
    finally:
        if tmp_zip_path is not None and tmp_zip_path.exists():
            try:
                tmp_zip_path.unlink()
            except Exception:
                pass

    records: List[Tuple[Any, ...]] = []
    linked_count = 0
    endpoints_count = 0
    high_aquatic_count = 0

    all_cas = set(chem_map.keys()) | set(study_counts.keys())
    for cn in all_cas:
        cname, dtx = chem_map.get(cn, ("", ""))
        scount = int(study_counts.get(cn, 0))
        eps = best_endpoints.get(cn, {})
        struct = cas_struct_map.get(cn)
        if scount == 0 and not dtx and not struct:
            continue

        canon_smi = struct[0] if struct else ""
        ik = struct[1] if struct else ""
        fp_b = struct[2] if struct else None
        if canon_smi:
            linked_count += 1

        fish = eps.get("fish")
        invert = eps.get("invert")
        algae = eps.get("algae")
        bird = eps.get("bird")
        worm = eps.get("worm")
        aq_vals = [x[0] for x in (fish, invert, algae) if x is not None]
        min_aq = min(aq_vals) if aq_vals else None
        aq_lvl = _classify_aquatic_hazard(min_aq)

        if eps:
            endpoints_count += 1
        if aq_lvl == "High":
            high_aquatic_count += 1

        records.append(
            (
                cn,
                _format_cas(cn),
                cname or _format_cas(cn),
                dtx,
                canon_smi,
                ik,
                fish[0] if fish else None,
                fish[1] if fish else "",
                invert[0] if invert else None,
                invert[1] if invert else "",
                algae[0] if algae else None,
                algae[1] if algae else "",
                bird[0] if bird else None,
                bird[1] if bird else "",
                worm[0] if worm else None,
                worm[1] if worm else "",
                min_aq,
                aq_lvl,
                scount,
                fp_b,
            )
        )

    conn.execute("DELETE FROM mollab_ecotox")
    conn.executemany(
        """
        INSERT INTO mollab_ecotox (
            cas_norm, cas_formatted, chemical_name, dtxsid,
            canonical_smiles, inchikey,
            fish_acute_mg_l, fish_summary,
            invert_acute_mg_l, invert_summary,
            algae_acute_mg_l, algae_summary,
            bird_acute_mg_kg, bird_summary,
            worm_acute_mg_kg, worm_summary,
            min_aquatic_mg_l, aquatic_hazard_level, study_count, morgan_fp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        records,
    )
    _upsert_sync_meta(
        conn,
        "epa_ecotox",
        "US EPA ECOTOX Knowledgebase (Multi-Taxa)",
        "ready",
        len(records),
        {
            "archive": archive_name,
            "structure_linked_count": linked_count,
            "with_endpoints_count": endpoints_count,
            "high_aquatic_count": high_aquatic_count,
            "source_url": EPA_ECOTOX_DIR_URL,
        },
    )
    conn.commit()
    _invalidate_cache_for_db(_resolve_db_key(conn))
    ctx_backfill_added = 0
    try:
        from .epa_ctx import backfill_ecotox_structures_via_ctx, get_ctx_api_key

        if get_ctx_api_key():
            bf = backfill_ecotox_structures_via_ctx(conn, batch_size=200)
            ctx_backfill_added = int(bf.get("updated_rows") or 0)
            linked_count = int(bf.get("structure_linked_total") or linked_count)
    except Exception:
        pass
    return {
        "row_count": len(records),
        "archive": archive_name,
        "structure_linked_count": linked_count,
        "ctx_backfill_added": ctx_backfill_added,
        "with_endpoints_count": endpoints_count,
        "high_aquatic_count": high_aquatic_count,
    }


def _load_apistox_index(conn: sqlite3.Connection) -> Tuple[List[Any], List[Dict[str, Any]]]:
    db_key = _resolve_db_key(conn)
    row_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_apistox").fetchone()[0])
    sync_r = conn.execute(
        "SELECT synced_at FROM mollab_dataset_syncs WHERE dataset_key = 'apistox'"
    ).fetchone()
    sig = f"{row_cnt}:{sync_r['synced_at'] if sync_r else ''}"

    with _CACHE_LOCK:
        cached = _INDEX_CACHE.get((db_key, "apistox"))
        if cached is not None and cached[0] == sig:
            return cached[1], cached[2]

    fps: List[Any] = []
    meta: List[Dict[str, Any]] = []
    for r in conn.execute(
        "SELECT name, cas, canonical_smiles, inchikey, source, toxicity_type, agro_class, epa_toxic, ppdb_level, morgan_fp FROM mollab_apistox"
    ).fetchall():
        if not r["morgan_fp"]:
            continue
        try:
            fp = DataStructs.CreateFromBitString(r["morgan_fp"].decode("ascii"))
        except Exception:
            continue
        fps.append(fp)
        meta.append(
            {
                "name": r["name"],
                "cas": r["cas"],
                "canonical_smiles": r["canonical_smiles"],
                "inchikey": r["inchikey"],
                "source": r["source"],
                "toxicity_type": r["toxicity_type"],
                "agro_class": r["agro_class"],
                "epa_toxic": int(r["epa_toxic"] or 0),
                "ppdb_level": int(r["ppdb_level"] or 0),
            }
        )

    with _CACHE_LOCK:
        _INDEX_CACHE[(db_key, "apistox")] = (sig, fps, meta)
    return fps, meta


def _load_efsa_index(conn: sqlite3.Connection) -> Tuple[List[Any], List[Dict[str, Any]]]:
    _ensure_watchlist_seeded(conn)
    db_key = _resolve_db_key(conn)
    row_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_efsa_hazards").fetchone()[0])
    sync_r = conn.execute(
        "SELECT MAX(synced_at) FROM mollab_dataset_syncs WHERE dataset_key IN ('efsa_openfoodtox', 'eu_watchlist')"
    ).fetchone()
    sig = f"{row_cnt}:{sync_r[0] if sync_r and sync_r[0] else ''}"

    with _CACHE_LOCK:
        cached = _INDEX_CACHE.get((db_key, "efsa"))
        if cached is not None and cached[0] == sig:
            return cached[1], cached[2]

    fps: List[Any] = []
    meta: List[Dict[str, Any]] = []
    for r in conn.execute(
        """
        SELECT substance_name, cas, canonical_smiles, inchikey, genotoxicity,
               adi_text, arfd_text, aoel_text, human_noael_text,
               ecotox_water_text, ecotox_soil_text, regulatory_status,
               regulatory_reason, source, morgan_fp
        FROM mollab_efsa_hazards
        """
    ).fetchall():
        if not r["morgan_fp"]:
            continue
        try:
            fp = DataStructs.CreateFromBitString(r["morgan_fp"].decode("ascii"))
        except Exception:
            continue
        fps.append(fp)
        meta.append(
            {
                "substance_name": r["substance_name"],
                "cas": r["cas"],
                "canonical_smiles": r["canonical_smiles"],
                "inchikey": r["inchikey"],
                "genotoxicity": r["genotoxicity"],
                "adi_text": r["adi_text"],
                "arfd_text": r["arfd_text"],
                "aoel_text": r["aoel_text"],
                "human_noael_text": r["human_noael_text"],
                "ecotox_water_text": r["ecotox_water_text"],
                "ecotox_soil_text": r["ecotox_soil_text"],
                "regulatory_status": r["regulatory_status"],
                "regulatory_reason": r["regulatory_reason"],
                "source": r["source"],
            }
        )

    with _CACHE_LOCK:
        _INDEX_CACHE[(db_key, "efsa")] = (sig, fps, meta)
    return fps, meta


def _load_ecotox_index(conn: sqlite3.Connection) -> Tuple[List[Any], List[Dict[str, Any]]]:
    db_key = _resolve_db_key(conn)
    row_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_ecotox WHERE morgan_fp IS NOT NULL").fetchone()[0])
    sync_r = conn.execute(
        "SELECT synced_at FROM mollab_dataset_syncs WHERE dataset_key = 'epa_ecotox'"
    ).fetchone()
    sig = f"{row_cnt}:{sync_r['synced_at'] if sync_r else ''}"

    with _CACHE_LOCK:
        cached = _INDEX_CACHE.get((db_key, "ecotox"))
        if cached is not None and cached[0] == sig:
            return cached[1], cached[2]

    fps: List[Any] = []
    meta: List[Dict[str, Any]] = []
    for r in conn.execute(
        """
        SELECT cas_norm, cas_formatted, chemical_name, dtxsid, canonical_smiles, inchikey,
               fish_acute_mg_l, fish_summary, invert_acute_mg_l, invert_summary,
               algae_acute_mg_l, algae_summary, bird_summary, worm_summary,
               min_aquatic_mg_l, aquatic_hazard_level, study_count, morgan_fp
        FROM mollab_ecotox
        WHERE morgan_fp IS NOT NULL AND canonical_smiles != ''
        """
    ).fetchall():
        try:
            fp = DataStructs.CreateFromBitString(r["morgan_fp"].decode("ascii"))
        except Exception:
            continue
        fps.append(fp)
        meta.append(
            {
                "cas_norm": r["cas_norm"],
                "cas": r["cas_formatted"],
                "chemical_name": r["chemical_name"],
                "dtxsid": r["dtxsid"],
                "canonical_smiles": r["canonical_smiles"],
                "inchikey": r["inchikey"],
                "fish_acute_mg_l": r["fish_acute_mg_l"],
                "fish_summary": r["fish_summary"],
                "invert_acute_mg_l": r["invert_acute_mg_l"],
                "invert_summary": r["invert_summary"],
                "algae_acute_mg_l": r["algae_acute_mg_l"],
                "algae_summary": r["algae_summary"],
                "bird_summary": r["bird_summary"],
                "worm_summary": r["worm_summary"],
                "min_aquatic_mg_l": r["min_aquatic_mg_l"],
                "aquatic_hazard_level": r["aquatic_hazard_level"],
                "study_count": int(r["study_count"] or 0),
            }
        )

    with _CACHE_LOCK:
        _INDEX_CACHE[(db_key, "ecotox")] = (sig, fps, meta)
    return fps, meta


def _ecotox_row_to_out(m: Dict[str, Any], sim: float) -> Dict[str, Any]:
    dtx = str(m.get("dtxsid") or "").strip()
    return {
        "chemical_name": m["chemical_name"],
        "cas": m.get("cas") or m.get("cas_formatted") or "",
        "dtxsid": dtx,
        "canonical_smiles": m.get("canonical_smiles") or "",
        "tanimoto": round(float(sim), 3),
        "fish_acute_mg_l": m.get("fish_acute_mg_l"),
        "fish_summary": m.get("fish_summary") or "",
        "invert_acute_mg_l": m.get("invert_acute_mg_l"),
        "invert_summary": m.get("invert_summary") or "",
        "algae_acute_mg_l": m.get("algae_acute_mg_l"),
        "algae_summary": m.get("algae_summary") or "",
        "bird_summary": m.get("bird_summary") or "",
        "worm_summary": m.get("worm_summary") or "",
        "min_aquatic_mg_l": m.get("min_aquatic_mg_l"),
        "aquatic_hazard_level": m.get("aquatic_hazard_level") or "",
        "study_count": int(m.get("study_count") or 0),
        "comptox_url": _comptox_url(dtx),
        "genra_url": _genra_url(dtx),
    }


def _lookup_ecotox_by_cas(conn: sqlite3.Connection, cas_candidates: List[str]) -> Optional[Dict[str, Any]]:
    for raw_cas in cas_candidates:
        cn = _normalize_cas(raw_cas)
        if not cn:
            continue
        r = conn.execute(
            """
            SELECT cas_norm, cas_formatted, chemical_name, dtxsid, canonical_smiles, inchikey,
                   fish_acute_mg_l, fish_summary, invert_acute_mg_l, invert_summary,
                   algae_acute_mg_l, algae_summary, bird_summary, worm_summary,
                   min_aquatic_mg_l, aquatic_hazard_level, study_count
            FROM mollab_ecotox
            WHERE cas_norm = ?
            LIMIT 1
            """,
            (cn,),
        ).fetchone()
        if r:
            return dict(r)
    return None


def get_hazard_datasets_status(conn: sqlite3.Connection) -> Dict[str, Any]:
    _ensure_watchlist_seeded(conn)
    rows = {
        r["dataset_key"]: r
        for r in conn.execute("SELECT * FROM mollab_dataset_syncs").fetchall()
    }
    apistox_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_apistox").fetchone()[0])
    efsa_total = int(conn.execute("SELECT COUNT(*) FROM mollab_efsa_hazards").fetchone()[0])
    watchlist_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_efsa_hazards WHERE regulatory_status IN ('EU Non-Approved', 'Candidate for Substitution', 'Stockholm POP / Banned')"
        ).fetchone()[0]
    )
    ecotox_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_ecotox").fetchone()[0])
    moa_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_agro_moa").fetchone()[0])

    def _item(key: str, default_label: str, live_count: int) -> Dict[str, Any]:
        rec = rows.get(key)
        meta = {}
        if rec and rec["metadata_json"]:
            try:
                meta = json.loads(rec["metadata_json"])
            except Exception:
                meta = {}
        return {
            "dataset_key": key,
            "label": rec["label"] if rec else default_label,
            "status": (rec["status"] if rec and live_count > 0 else ("ready" if live_count > 0 else "not_synced")),
            "row_count": live_count,
            "synced_at": rec["synced_at"] if rec else None,
            "metadata": meta,
        }

    return {
        "datasets": [
            _item("apistox", "ApisTox Honeybee (Apis mellifera) Acute Toxicity", apistox_cnt),
            _item("efsa_openfoodtox", "EFSA OpenFoodTox 2023 (Zenodo 8120114)", max(0, efsa_total)),
            _item("eu_watchlist", "EU Non-Approved / CfS / Stockholm POPs Watchlist", watchlist_cnt),
            _item("epa_ecotox", "US EPA ECOTOX Knowledgebase (Multi-Taxa)", ecotox_cnt),
            _item("agro_moa", "HRAC / FRAC / IRAC Mode of Action Catalog", moa_cnt),
        ]
    }


def _ppdb_label(level: int) -> str:
    if level == 2:
        return "High Bee Toxicity (LD50 < 1 ug/bee)"
    if level == 1:
        return "Moderate Bee Toxicity (1-100 ug/bee)"
    return "Low / Non-Toxic (> 100 ug/bee)"


def _is_flagged_reg(reg_status: str, genotox: str) -> bool:
    low = (reg_status or "").lower()
    if any(k in low for k in ("non-approved", "banned", "substitution", "pop")):
        return True
    if "positive" in (genotox or "").lower():
        return True
    return False


def screen_crop_hazard_datasets(
    conn: sqlite3.Connection,
    smiles: str,
    top_k: int = 5,
) -> Dict[str, Any]:
    """Screen a molecule against local ApisTox bee toxicity (exact + ML + neighbors) and EFSA/EU watchlist."""
    mol, canon, ik, _ = standardize_smiles(smiles)
    q_fp, _ = compute_morgan_and_maccs(mol)

    # ── 1. ApisTox Bee Toxicity ──
    api_fps, api_meta = _load_apistox_index(conn)
    bundle = _load_bee_model(conn)
    bee_prob = _predict_bee_prob(bundle, q_fp)

    api_exact: Optional[Dict[str, Any]] = None
    api_neighbors: List[Dict[str, Any]] = []
    if api_fps:
        sims = DataStructs.BulkTanimotoSimilarity(q_fp, api_fps)
        scored = []
        for idx, sim in enumerate(sims):
            m = api_meta[idx]
            is_exact = (m["canonical_smiles"] == canon) or (m["inchikey"] == ik)
            if is_exact and api_exact is None:
                api_exact = m
            elif sim >= 0.25:
                scored.append((float(sim), m))
        scored.sort(key=lambda item: item[0], reverse=True)
        for sim, m in scored[:top_k]:
            api_neighbors.append(
                {
                    "name": m["name"],
                    "cas": m["cas"],
                    "canonical_smiles": m["canonical_smiles"],
                    "tanimoto": round(sim, 3),
                    "epa_toxic": bool(m["epa_toxic"]),
                    "ppdb_level": m["ppdb_level"],
                    "ppdb_label": _ppdb_label(m["ppdb_level"]),
                    "toxicity_type": m["toxicity_type"],
                    "agro_class": m["agro_class"],
                    "source": m["source"],
                }
            )

    if not api_fps and bee_prob is None:
        bee_risk = "Not Synced"
    elif api_exact is not None:
        if api_exact["epa_toxic"] == 1 or api_exact["ppdb_level"] == 2:
            bee_risk = "High"
        elif api_exact["ppdb_level"] == 1:
            bee_risk = "Moderate"
        else:
            bee_risk = "Low"
    else:
        toxic_close = any(n["tanimoto"] >= 0.60 and (n["epa_toxic"] or n["ppdb_level"] >= 1) for n in api_neighbors)
        if bee_prob is not None and bee_prob >= 0.60:
            bee_risk = "High"
        elif (bee_prob is not None and bee_prob >= 0.35) or toxic_close:
            bee_risk = "Moderate"
        else:
            bee_risk = "Low"

    bee_block = {
        "dataset_synced": len(api_fps) > 0,
        "dataset_count": len(api_fps),
        "exact_match": (
            {
                "name": api_exact["name"],
                "cas": api_exact["cas"],
                "canonical_smiles": api_exact["canonical_smiles"],
                "tanimoto": 1.0,
                "epa_toxic": bool(api_exact["epa_toxic"]),
                "ppdb_level": api_exact["ppdb_level"],
                "ppdb_label": _ppdb_label(api_exact["ppdb_level"]),
                "toxicity_type": api_exact["toxicity_type"],
                "agro_class": api_exact["agro_class"],
                "source": api_exact["source"],
            }
            if api_exact
            else None
        ),
        "ml_toxic_prob": bee_prob,
        "ml_cv_roc_auc": bundle.get("cv_roc_auc") if bundle else None,
        "risk_level": bee_risk,
        "neighbors": api_neighbors,
    }

    # ── 2. EFSA OpenFoodTox & EU Regulatory Watchlist ──
    efsa_fps, efsa_meta = _load_efsa_index(conn)
    efsa_exact: Optional[Dict[str, Any]] = None
    efsa_neighbors: List[Dict[str, Any]] = []
    if efsa_fps:
        sims = DataStructs.BulkTanimotoSimilarity(q_fp, efsa_fps)
        scored_e = []
        for idx, sim in enumerate(sims):
            m = efsa_meta[idx]
            is_exact = (m["canonical_smiles"] == canon) or (m["inchikey"] == ik)
            if is_exact and efsa_exact is None:
                efsa_exact = m
            elif sim >= 0.30:
                scored_e.append((float(sim), m))
        scored_e.sort(key=lambda item: item[0], reverse=True)
        for sim, m in scored_e[:top_k]:
            efsa_neighbors.append(
                {
                    "substance_name": m["substance_name"],
                    "cas": m["cas"],
                    "canonical_smiles": m["canonical_smiles"],
                    "tanimoto": round(sim, 3),
                    "genotoxicity": m["genotoxicity"],
                    "adi_text": m["adi_text"],
                    "arfd_text": m["arfd_text"],
                    "aoel_text": m["aoel_text"],
                    "human_noael_text": m["human_noael_text"],
                    "ecotox_water_text": m["ecotox_water_text"],
                    "ecotox_soil_text": m["ecotox_soil_text"],
                    "regulatory_status": m["regulatory_status"],
                    "regulatory_reason": m["regulatory_reason"],
                    "source": m["source"],
                }
            )

    banned_prox = False
    prox_summary = ""
    if efsa_exact and _is_flagged_reg(efsa_exact["regulatory_status"], efsa_exact["genotoxicity"]):
        banned_prox = True
        flag_lbl = efsa_exact["regulatory_status"] or f"EFSA Genotoxicity: {efsa_exact['genotoxicity']}"
        reason_part = f" — {efsa_exact['regulatory_reason']}" if efsa_exact["regulatory_reason"] else ""
        prox_summary = f"Exact Match: {efsa_exact['substance_name']} ({flag_lbl}){reason_part}"
    else:
        for nb in efsa_neighbors:
            if nb["tanimoto"] >= 0.55 and _is_flagged_reg(nb["regulatory_status"], nb["genotoxicity"]):
                banned_prox = True
                flag_lbl = nb["regulatory_status"] or f"EFSA Genotoxicity: {nb['genotoxicity']}"
                reason_part = f" — {nb['regulatory_reason']}" if nb["regulatory_reason"] else ""
                prox_summary = f"{nb['tanimoto']:.2f} Tanimoto to {nb['substance_name']} ({flag_lbl}){reason_part}"
                break

    efsa_exact_out = (
        {
            "substance_name": efsa_exact["substance_name"],
            "cas": efsa_exact["cas"],
            "canonical_smiles": efsa_exact["canonical_smiles"],
            "tanimoto": 1.0,
            "genotoxicity": efsa_exact["genotoxicity"],
            "adi_text": efsa_exact["adi_text"],
            "arfd_text": efsa_exact["arfd_text"],
            "aoel_text": efsa_exact["aoel_text"],
            "human_noael_text": efsa_exact["human_noael_text"],
            "ecotox_water_text": efsa_exact["ecotox_water_text"],
            "ecotox_soil_text": efsa_exact["ecotox_soil_text"],
            "regulatory_status": efsa_exact["regulatory_status"],
            "regulatory_reason": efsa_exact["regulatory_reason"],
            "source": efsa_exact["source"],
        }
        if efsa_exact
        else None
    )

    efsa_block = {
        "dataset_count": len(efsa_fps),
        "exact_match": efsa_exact_out,
        "banned_or_flagged_proximity": banned_prox,
        "proximity_summary": prox_summary,
        "neighbors": efsa_neighbors,
    }

    # ── 3. US EPA ECOTOX Knowledgebase Multi-Taxa Read-Across & CompTox/GenRA ──
    ecotox_total = int(conn.execute("SELECT COUNT(*) FROM mollab_ecotox").fetchone()[0])
    eco_fps, eco_meta = _load_ecotox_index(conn)
    eco_exact: Optional[Dict[str, Any]] = None
    eco_neighbors: List[Dict[str, Any]] = []
    if eco_fps:
        sims_ec = DataStructs.BulkTanimotoSimilarity(q_fp, eco_fps)
        scored_ec: List[Tuple[float, Dict[str, Any]]] = []
        for idx, sim in enumerate(sims_ec):
            m = eco_meta[idx]
            is_exact = (m["canonical_smiles"] == canon) or (m["inchikey"] == ik)
            if is_exact and eco_exact is None:
                eco_exact = m
            elif float(sim) >= 0.30:
                scored_ec.append((float(sim), m))
        scored_ec.sort(key=lambda item: item[0], reverse=True)
        for sim, m in scored_ec[:top_k]:
            eco_neighbors.append(_ecotox_row_to_out(m, sim))

    if eco_exact is None and ecotox_total > 0:
        cas_cands = []
        if efsa_exact and efsa_exact.get("cas"):
            cas_cands.append(str(efsa_exact["cas"]))
        if api_exact and api_exact.get("cas"):
            cas_cands.append(str(api_exact["cas"]))
        if cas_cands:
            eco_exact = _lookup_ecotox_by_cas(conn, cas_cands)

    if ecotox_total == 0:
        aq_risk = "Not Synced"
    elif eco_exact is not None:
        aq_risk = eco_exact.get("aquatic_hazard_level") or "No Data"
    else:
        aq_risk = "No Data"
        for nb in eco_neighbors:
            if nb["tanimoto"] >= 0.55 and nb.get("aquatic_hazard_level"):
                aq_risk = f"Neighbor {nb['aquatic_hazard_level']}"
                break

    exact_dtxsid = str(eco_exact.get("dtxsid") or "").strip() if eco_exact else ""
    ecotox_block = {
        "dataset_synced": ecotox_total > 0,
        "total_chemicals": ecotox_total,
        "structure_linked_count": len(eco_fps),
        "exact_match": _ecotox_row_to_out(eco_exact, 1.0) if eco_exact else None,
        "aquatic_risk_level": aq_risk,
        "dtxsid": exact_dtxsid or None,
        "comptox_url": _comptox_url(exact_dtxsid),
        "genra_url": _genra_url(exact_dtxsid),
        "neighbors": eco_neighbors,
    }

    moa_block = predict_moa_for_smiles(conn, canon, top_k=top_k)

    return {
        "canonical_smiles": canon,
        "inchikey": ik,
        "bee_toxicity": bee_block,
        "efsa_regulatory": efsa_block,
        "epa_ecotox": ecotox_block,
        "moa_prediction": moa_block,
    }


def screen_crop_hazard_summary_batch(
    conn: sqlite3.Connection,
    smiles_list: List[str],
) -> Dict[str, Dict[str, Any]]:
    """Fast batch lookup returning compact bee_tox_risk/prob and regulatory_flag/detail per canonical SMILES."""
    out: Dict[str, Dict[str, Any]] = {}
    if not smiles_list:
        return out

    api_fps, api_meta = _load_apistox_index(conn)
    efsa_fps, efsa_meta = _load_efsa_index(conn)
    eco_fps, eco_meta = _load_ecotox_index(conn)
    bundle = _load_bee_model(conn)

    for raw in smiles_list:
        try:
            mol, canon, ik, _ = standardize_smiles(raw)
        except Exception:
            continue
        if canon in out:
            continue
        q_fp, _ = compute_morgan_and_maccs(mol)
        bee_prob = _predict_bee_prob(bundle, q_fp)

        exact_api = None
        bee_risk: Optional[str] = None
        if api_fps:
            sims = DataStructs.BulkTanimotoSimilarity(q_fp, api_fps)
            best_toxic_sim = 0.0
            for idx, sim in enumerate(sims):
                m = api_meta[idx]
                if (m["canonical_smiles"] == canon or m["inchikey"] == ik) and exact_api is None:
                    exact_api = m
                if (m["epa_toxic"] == 1 or m["ppdb_level"] >= 1) and sim > best_toxic_sim:
                    best_toxic_sim = float(sim)
            if exact_api is not None:
                if exact_api["epa_toxic"] == 1 or exact_api["ppdb_level"] == 2:
                    bee_risk = "High"
                elif exact_api["ppdb_level"] == 1:
                    bee_risk = "Moderate"
                else:
                    bee_risk = "Low"
            elif bee_prob is not None and bee_prob >= 0.60:
                bee_risk = "High"
            elif (bee_prob is not None and bee_prob >= 0.35) or best_toxic_sim >= 0.60:
                bee_risk = "Moderate"
            else:
                bee_risk = "Low"

        exact_e = None
        reg_flag: Optional[str] = None
        reg_detail: Optional[str] = None
        if efsa_fps:
            esims = DataStructs.BulkTanimotoSimilarity(q_fp, efsa_fps)
            best_flag: Optional[Tuple[float, Dict[str, Any]]] = None
            for idx, sim in enumerate(esims):
                m = efsa_meta[idx]
                if (m["canonical_smiles"] == canon or m["inchikey"] == ik) and exact_e is None:
                    exact_e = m
                if float(sim) >= 0.55 and _is_flagged_reg(m["regulatory_status"], m["genotoxicity"]):
                    if best_flag is None or float(sim) > best_flag[0]:
                        best_flag = (float(sim), m)
            if exact_e and _is_flagged_reg(exact_e["regulatory_status"], exact_e["genotoxicity"]):
                reg_flag = exact_e["regulatory_status"] or "EFSA Genotox+"
                reg_detail = f"Exact: {exact_e['substance_name']} — {exact_e['regulatory_reason'] or exact_e['genotoxicity']}"
            elif best_flag is not None:
                sim_v, fm = best_flag
                reg_flag = f"Near {fm['regulatory_status'] or 'EFSA Flag'}"
                reg_detail = f"{sim_v:.2f} sim to {fm['substance_name']} ({fm['regulatory_status'] or fm['genotoxicity']})"

        aq_level: Optional[str] = None
        min_aq_mg_l: Optional[float] = None
        dtxsid_val: Optional[str] = None
        exact_eco: Optional[Dict[str, Any]] = None
        if eco_fps:
            ec_sims = DataStructs.BulkTanimotoSimilarity(q_fp, eco_fps)
            best_nb: Optional[Tuple[float, Dict[str, Any]]] = None
            for idx, sim in enumerate(ec_sims):
                m = eco_meta[idx]
                if (m["canonical_smiles"] == canon or m["inchikey"] == ik) and exact_eco is None:
                    exact_eco = m
                if float(sim) >= 0.55 and m.get("aquatic_hazard_level"):
                    if best_nb is None or float(sim) > best_nb[0]:
                        best_nb = (float(sim), m)
            if exact_eco is None:
                cas_cands = []
                if exact_e and exact_e.get("cas"):
                    cas_cands.append(str(exact_e["cas"]))
                if exact_api and exact_api.get("cas"):
                    cas_cands.append(str(exact_api["cas"]))
                if cas_cands:
                    exact_eco = _lookup_ecotox_by_cas(conn, cas_cands)

            if exact_eco is not None:
                aq_level = exact_eco.get("aquatic_hazard_level") or None
                min_aq_mg_l = exact_eco.get("min_aquatic_mg_l")
                dtxsid_val = (exact_eco.get("dtxsid") or "").strip() or None
            elif best_nb is not None:
                aq_level = f"Near {best_nb[1]['aquatic_hazard_level']}"
                min_aq_mg_l = best_nb[1].get("min_aquatic_mg_l")

        out[canon] = {
            "bee_tox_risk": bee_risk,
            "bee_tox_prob": bee_prob,
            "regulatory_flag": reg_flag,
            "regulatory_detail": reg_detail,
            "aquatic_ecotox_level": aq_level,
            "min_aquatic_mg_l": min_aq_mg_l,
            "dtxsid": dtxsid_val,
        }
    return out
