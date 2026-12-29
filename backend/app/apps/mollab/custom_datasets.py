"""External & Custom Dataset Registry, Importer, and Zenodo Connector for MolLab.

Supports:
1. Column preview & schema mapping for CSV/TSV/TXT/SMI/SDF uploads (including .gz/.tgz).
2. Zenodo DOI/record inspection and safe streaming download & ingestion.
3. Curated catalog entries (starting with Farcaș & Jäntschi 2026 SMPI-nog 33k ChemDiv).
4. Packed 2048-bit Morgan-2 fingerprints + IncrementalPCA latent space + distilled RDKit->PCA student projector.
5. Fast vectorized Tanimoto + Descriptor-Space + Hybrid similarity search for Hit Discovery & QSAR.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import gzip
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tarfile
import tempfile
import threading
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple
from urllib.parse import urlparse

import joblib
import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import Descriptors, rdMolDescriptors
from rdkit.Chem.Draw import rdMolDraw2D
import requests
from sklearn.decomposition import IncrementalPCA, PCA
from sklearn.linear_model import Ridge
from sklearn.model_selection import KFold

from . import db as mollab_db
from .chem import compute_morgan_and_maccs, standardize_smiles

_HEADERS = {"User-Agent": "MolLab/2.1 (Educational Cheminformatics Sandbox)"}
_MAX_UPLOAD_BYTES = 150 * 1024 * 1024
_MAX_ZENODO_BYTES = 600 * 1024 * 1024
_DEFAULT_MAX_INGEST_ROWS = 50_000
_PCA_MAX_COMPONENTS = 32
_STUDENT_MAX_SAMPLES = 6_000

_DATASET_LOCK = threading.Lock()
_DATASET_CACHE: Dict[Tuple[int, str], Dict[str, Any]] = {}
_STUDENT_PROJ_CACHE: Dict[Tuple[str, str], Dict[str, Any]] = {}
_MAX_DATASET_CACHE_ENTRIES = 12


def _put_bounded(cache: Dict[Any, Any], key: Any, value: Any) -> None:
    cache.pop(key, None)
    while len(cache) >= _MAX_DATASET_CACHE_ENTRIES:
        cache.pop(next(iter(cache)), None)
    cache[key] = value

_POPCOUNT_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint16)

_ZENODO_ID_RE = re.compile(
    r"(?:10\.5281/zenodo\.|zenodo\.org/records?/|zenodo\.org/api/records/)(\d+)",
    re.IGNORECASE,
)

CURATED_EXTERNAL_CATALOG: Dict[str, Dict[str, Any]] = {
    "smpi_nog_chemdiv_33k": {
        "catalog_key": "smpi_nog_chemdiv_33k",
        "slug": "smpi_nog_chemdiv_33k",
        "name": "ChemDiv 33k SMPI-nog Descriptor Space (Scientific Data 2026)",
        "kind": "descriptor_space",
        "paper_doi": "10.1038/s41597-026-07863-3",
        "doi": "10.5281/zenodo.21103707",
        "zenodo_record_id": "21103707",
        "license": "Open Access (Unrestricted Academic & Commercial Use; cite DOIs)",
        "source_url": "https://zenodo.org/records/21103707",
        "paper_url": "https://doi.org/10.1038/s41597-026-07863-3",
        "preferred_filename": "smpi1008nog33715mols1.tgz",
        "description": (
            "33,715 ChemDiv small molecules with 1,008 operator-based 3D/topological SMPI-nog descriptors "
            "(Farcaș & Jäntschi, Scientific Data 2026). Indexed locally as packed Morgan-2 fingerprints + "
            "32-D PCA latent space + distilled RDKit-to-SMPI-nog student projector."
        ),
    }
}

_SMILES_COL_NAMES = ("canonical_smiles", "canon_smiles", "smiles", "smi", "structure", "mol_smiles")
_NAME_COL_NAMES = ("name", "compound_name", "title", "molecule_name", "id", "compound_id", "mol_id", "chembl_id")
_TARGET_COL_NAMES = (
    "pchembl",
    "pic50",
    "pec50",
    "pki",
    "ic50",
    "ec50",
    "ki",
    "activity",
    "target",
    "label",
    "y",
    "epa_toxic",
    "toxic",
    "logs",
    "solubility",
    "value",
    "score",
    "endpoint",
)

_BINARY_TRUE_TOKENS = {"1", "1.0", "true", "yes", "y", "active", "toxic", "pos", "positive", "mutagen", "blocker"}
_BINARY_FALSE_TOKENS = {"0", "0.0", "false", "no", "n", "inactive", "non-toxic", "nontoxic", "neg", "negative", "safe"}


def _custom_datasets_root() -> Path:
    root = mollab_db.MOLLAB_DATA_DIR / "custom_datasets"
    root.mkdir(parents=True, exist_ok=True)
    return root


def _safe_slug(text: str, fallback: str = "dataset") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", (text or "").strip().lower()).strip("_-")
    if not cleaned:
        cleaned = fallback
    return cleaned[:64]


def _mol_to_svg(mol: Optional[Chem.Mol], width: int = 240, height: int = 150) -> str:
    if mol is None:
        return ""
    try:
        drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
        opts = drawer.drawOptions()
        opts.clearBackground = False
        drawer.DrawMolecule(mol)
        drawer.FinishDrawing()
        return drawer.GetDrawingText()
    except Exception:
        return ""


def _parse_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        f = float(val)
        return f if math.isfinite(f) else None
    s = str(val).strip()
    if not s or s.lower() in ("nan", "na", "null", "none", "inf", "-inf", "."):
        return None
    try:
        f = float(s)
        return f if math.isfinite(f) else None
    except Exception:
        return None


def _parse_target_number(raw: str) -> Optional[float]:
    s = (raw or "").strip()
    if not s:
        return None
    f = _parse_float(s)
    if f is not None:
        return f
    low = s.lower()
    if low in _BINARY_TRUE_TOKENS:
        return 1.0
    if low in _BINARY_FALSE_TOKENS:
        return 0.0
    return None


def _featurize_student_2d_mol(mol: Chem.Mol) -> np.ndarray:
    """Fast 1,199-dim RDKit 2D vector (1024 folded Morgan-2 + 167 MACCS + 8 physchem) for distillation."""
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


def featurize_student_2d_smiles(smiles_list: Sequence[str]) -> Tuple[np.ndarray, List[int]]:
    vecs: List[np.ndarray] = []
    valid_indices: List[int] = []
    for idx, smi in enumerate(smiles_list):
        mol = Chem.MolFromSmiles(str(smi or ""))
        if mol is None:
            continue
        vecs.append(_featurize_student_2d_mol(mol))
        valid_indices.append(idx)
    if not vecs:
        return np.zeros((0, 1199), dtype=np.float32), []
    return np.vstack(vecs).astype(np.float32, copy=False), valid_indices


def _detect_delimiter(sample_lines: List[str], filename: str = "") -> str:
    low = (filename or "").lower()
    if low.endswith(".tsv"):
        return "\t"
    if low.endswith(".csv"):
        return ","
    non_empty = [ln for ln in sample_lines if ln.strip()]
    if not non_empty:
        return ","
    head = non_empty[0]
    tabs = head.count("\t")
    commas = head.count(",")
    if tabs >= 1 and tabs >= commas:
        return "\t"
    if commas >= 1:
        return ","
    if low.endswith(".smi") or low.endswith(".txt"):
        # whitespace-delimited SMILES or tab
        return "\t" if "\t" in head else "whitespace"
    return ","


def _split_row(line: str, delimiter: str) -> List[str]:
    if delimiter == "whitespace":
        return line.strip().split()
    return next(csv.reader([line], delimiter=delimiter))


def _looks_like_smiles(text: str) -> bool:
    s = (text or "").strip()
    if not s or len(s) > 400:
        return False
    # Reject bare numbers
    if _parse_float(s) is not None:
        return False
    return Chem.MolFromSmiles(s) is not None


def _open_input_text_and_mode(
    file_bytes: Optional[bytes],
    filename: str = "",
    raw_text: str = "",
) -> Tuple[io.TextIOBase, str, str]:
    """Return (text_stream, effective_filename, mode 'tabular'|'sdf') for bytes or raw text."""
    low = (filename or "").lower().strip()
    if file_bytes is not None:
        if low.endswith(".tgz") or low.endswith(".tar.gz"):
            tar = tarfile.open(fileobj=io.BytesIO(file_bytes), mode="r:gz")
            best_member: Optional[tarfile.TarInfo] = None
            for m in tar.getmembers():
                if not m.isfile():
                    continue
                mlow = m.name.lower()
                if mlow.endswith((".txt", ".tsv", ".csv", ".sdf", ".smi")):
                    if best_member is None or m.size > best_member.size:
                        best_member = m
            if best_member is None:
                tar.close()
                raise ValueError("Archive does not contain any .txt, .tsv, .csv, .sdf, or .smi files.")
            member_bin = tar.extractfile(best_member)
            if member_bin is None:
                tar.close()
                raise ValueError(f"Could not extract {best_member.name} from archive.")
            raw_inner = member_bin.read()
            tar.close()
            eff_name = Path(best_member.name).name
            mode = "sdf" if eff_name.lower().endswith(".sdf") else "tabular"
            return io.StringIO(raw_inner.decode("utf-8", errors="replace")), eff_name, mode

        if low.endswith(".gz"):
            raw_inner = gzip.decompress(file_bytes)
            eff_name = filename[:-3]
            mode = "sdf" if eff_name.lower().endswith(".sdf") else "tabular"
            return io.StringIO(raw_inner.decode("utf-8", errors="replace")), eff_name, mode

        mode = "sdf" if low.endswith(".sdf") else "tabular"
        return io.StringIO(file_bytes.decode("utf-8", errors="replace")), filename or "upload.csv", mode

    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Provide a file upload or paste tabular/SMILES rows.")
    if "$$$$" in text and "M  END" in text:
        return io.StringIO(text), "pasted.sdf", "sdf"
    return io.StringIO(text), filename or "pasted.csv", "tabular"


def _analyze_tabular_header(
    first_lines: List[str],
    filename: str = "",
) -> Tuple[str, List[str], int]:
    """Return (delimiter, columns, skip_header_lines)."""
    clean_lines = [ln for ln in first_lines if ln.strip()]
    if not clean_lines:
        raise ValueError("Dataset contains no non-empty rows.")
    delim = _detect_delimiter(clean_lines, filename=filename)
    row0 = [c.strip() for c in _split_row(clean_lines[0], delim)]
    row1 = [c.strip() for c in _split_row(clean_lines[1], delim)] if len(clean_lines) >= 2 else []

    # Case 1: Headerless SMILES list or first line already starts with valid SMILES
    if row0 and _looks_like_smiles(row0[0]) and row0[0].lower() not in _SMILES_COL_NAMES:
        cols = ["smiles"]
        if len(row0) >= 2:
            if _parse_target_number(row0[1]) is not None:
                cols.append("target")
            else:
                cols.append("name")
        for idx in range(2, len(row0)):
            cols.append(f"col_{idx}")
        return delim, cols, 0

    # Case 2: R/PHP matrix export quirk where row0 (descriptor header) has 1 fewer column than data row1
    if row1 and len(row1) == len(row0) + 1 and _looks_like_smiles(row1[0]):
        cols = ["smiles"] + [c or f"desc_{i}" for i, c in enumerate(row0, start=1)]
        return delim, cols, 1

    # Standard header row
    cols: List[str] = []
    seen: Dict[str, int] = {}
    for idx, col in enumerate(row0):
        base = col.strip()
        if not base:
            if idx == 0 and row1 and _looks_like_smiles(row1[0]):
                base = "smiles"
            else:
                base = f"col_{idx}"
        if base in seen:
            seen[base] += 1
            base = f"{base}_{seen[base]}"
        else:
            seen[base] = 1
        cols.append(base)
    return delim, cols, 1


def _infer_columns_and_kind(
    columns: List[str],
    sample_rows: List[Dict[str, str]],
) -> Dict[str, Any]:
    low_map = {c.lower(): c for c in columns}

    suggested_smiles = ""
    for cand in _SMILES_COL_NAMES:
        if cand in low_map:
            suggested_smiles = low_map[cand]
            break
    if not suggested_smiles and sample_rows:
        best_col = ""
        best_hits = 0
        for c in columns[:15]:
            hits = sum(1 for r in sample_rows[:10] if _looks_like_smiles(r.get(c, "")))
            if hits > best_hits:
                best_hits = hits
                best_col = c
        if best_hits >= 1:
            suggested_smiles = best_col
    if not suggested_smiles and columns:
        suggested_smiles = columns[0]

    suggested_name = ""
    for cand in _NAME_COL_NAMES:
        if cand in low_map and low_map[cand] != suggested_smiles:
            suggested_name = low_map[cand]
            break

    suggested_target = ""
    for cand in _TARGET_COL_NAMES:
        for col in columns:
            if col == suggested_smiles or col == suggested_name:
                continue
            if cand == col.lower() or cand in col.lower():
                suggested_target = col
                break
        if suggested_target:
            break

    numeric_descriptor_cols: List[str] = []
    for col in columns:
        if col in (suggested_smiles, suggested_name, suggested_target):
            continue
        vals = [r.get(col, "") for r in sample_rows[:10] if str(r.get(col, "")).strip() != ""]
        if vals and sum(1 for v in vals if _parse_float(v) is not None) >= max(1, int(0.8 * len(vals))):
            numeric_descriptor_cols.append(col)

    if len(numeric_descriptor_cols) >= 10:
        suggested_kind = "descriptor_space"
    elif suggested_target:
        suggested_kind = "labeled_endpoint"
    else:
        suggested_kind = "screening_library"

    return {
        "suggested_smiles_col": suggested_smiles,
        "suggested_name_col": suggested_name,
        "suggested_target_col": suggested_target,
        "numeric_descriptor_cols": numeric_descriptor_cols,
        "suggested_kind": suggested_kind,
    }


def preview_dataset_upload(
    file_bytes: Optional[bytes] = None,
    filename: str = "",
    raw_text: str = "",
) -> Dict[str, Any]:
    """Inspect columns and first rows of an uploaded/pasted CSV, TSV, SMI, SDF, or .tgz dataset."""
    stream, eff_name, mode = _open_input_text_and_mode(file_bytes, filename=filename, raw_text=raw_text)
    if mode == "sdf":
        content = stream.read()
        suppl = Chem.SDMolSupplier()
        suppl.SetData(content)
        prop_names: List[str] = []
        seen_props = set()
        sample_rows: List[Dict[str, str]] = []
        est_count = 0
        for mol in suppl:
            if mol is None:
                continue
            est_count += 1
            if len(sample_rows) < 12:
                smi = Chem.MolToSmiles(mol, isomericSmiles=True)
                nm = mol.GetProp("_Name").strip() if mol.HasProp("_Name") else ""
                row_d: Dict[str, str] = {"smiles": smi, "name": nm}
                for p in mol.GetPropNames():
                    if p not in seen_props:
                        seen_props.add(p)
                        prop_names.append(p)
                    row_d[p] = str(mol.GetProp(p))
                sample_rows.append(row_d)
        columns = ["smiles", "name"] + prop_names
        inferred = _infer_columns_and_kind(columns, sample_rows)
        return {
            "filename": eff_name,
            "format": "sdf",
            "delimiter": "sdf",
            "columns": columns[:60],
            "total_columns": len(columns),
            "estimated_rows": est_count,
            "sample_rows": [{k: row.get(k, "") for k in columns[:16]} for row in sample_rows[:8]],
            "numeric_descriptor_count": len(inferred["numeric_descriptor_cols"]),
            "numeric_descriptor_sample": inferred["numeric_descriptor_cols"][:12],
            "suggested_smiles_col": "smiles",
            "suggested_name_col": "name",
            "suggested_target_col": inferred["suggested_target_col"],
            "suggested_kind": inferred["suggested_kind"],
        }

    head_lines: List[str] = []
    total_non_empty = 0
    for ln in stream:
        if ln.strip():
            total_non_empty += 1
            if len(head_lines) < 25:
                head_lines.append(ln)

    delim, columns, skip_n = _analyze_tabular_header(head_lines, filename=eff_name)
    data_lines = head_lines[skip_n:]
    sample_rows: List[Dict[str, str]] = []
    for ln in data_lines[:15]:
        vals = _split_row(ln, delim)
        row_d: Dict[str, str] = {}
        for idx, col in enumerate(columns):
            row_d[col] = vals[idx].strip() if idx < len(vals) else ""
        sample_rows.append(row_d)

    inferred = _infer_columns_and_kind(columns, sample_rows)
    return {
        "filename": eff_name,
        "format": "tabular",
        "delimiter": "\\t" if delim == "\t" else delim,
        "columns": columns[:60],
        "total_columns": len(columns),
        "estimated_rows": max(0, total_non_empty - skip_n),
        "sample_rows": [{k: row.get(k, "") for k in columns[:14]} for row in sample_rows[:8]],
        "numeric_descriptor_count": len(inferred["numeric_descriptor_cols"]),
        "numeric_descriptor_sample": inferred["numeric_descriptor_cols"][:12],
        "suggested_smiles_col": inferred["suggested_smiles_col"],
        "suggested_name_col": inferred["suggested_name_col"],
        "suggested_target_col": inferred["suggested_target_col"],
        "suggested_kind": inferred["suggested_kind"],
    }


def _record_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    try:
        meta = json.loads(d.pop("metadata_json", "{}") or "{}")
    except Exception:
        meta = {}
    d["metadata"] = meta
    d["has_descriptor_space"] = bool(meta.get("has_descriptor_space"))
    d["has_student_projector"] = bool(meta.get("has_student_projector"))
    return d


def list_custom_datasets(conn: sqlite3.Connection) -> Dict[str, Any]:
    rows = conn.execute(
        "SELECT * FROM mollab_custom_datasets ORDER BY updated_at DESC, id DESC"
    ).fetchall()
    installed = [_record_to_dict(r) for r in rows]
    installed_by_slug = {r["slug"]: r for r in installed}

    catalog: List[Dict[str, Any]] = []
    for key, spec in CURATED_EXTERNAL_CATALOG.items():
        match = installed_by_slug.get(spec["slug"])
        catalog.append(
            {
                **spec,
                "installed": match is not None,
                "dataset_id": match["id"] if match else None,
                "row_count": match["row_count"] if match else 0,
                "descriptor_count": match["descriptor_count"] if match else 0,
                "updated_at": match["updated_at"] if match else None,
                "metadata": match["metadata"] if match else {},
            }
        )
    return {"datasets": installed, "catalog": catalog}


def _fit_descriptor_pca_and_student(
    *,
    desc_memmap: np.memmap,
    n_rows: int,
    n_desc: int,
    desc_cols: List[str],
    canon_smiles_list: List[str],
    ds_dir: Path,
    slug: str,
    name: str,
    doi: str,
) -> Dict[str, Any]:
    """Compute column standardization, IncrementalPCA coordinates, and RDKit->PCA student Ridge projector."""
    # Compute finite column statistics in chunks
    col_sum = np.zeros(n_desc, dtype=np.float64)
    col_count = np.zeros(n_desc, dtype=np.float64)
    chunk_sz = 2048
    for start in range(0, n_rows, chunk_sz):
        end = min(n_rows, start + chunk_sz)
        blk = np.array(desc_memmap[start:end, :], dtype=np.float64)
        mask = np.isfinite(blk)
        col_sum += np.where(mask, blk, 0.0).sum(axis=0)
        col_count += mask.sum(axis=0)

    col_mean = np.divide(col_sum, np.maximum(1.0, col_count))

    col_sq = np.zeros(n_desc, dtype=np.float64)
    for start in range(0, n_rows, chunk_sz):
        end = min(n_rows, start + chunk_sz)
        blk = np.array(desc_memmap[start:end, :], dtype=np.float64)
        mask = np.isfinite(blk)
        diff = np.where(mask, blk - col_mean, 0.0)
        col_sq += (diff * diff).sum(axis=0)

    col_std = np.sqrt(np.divide(col_sq, np.maximum(1.0, col_count)))
    active_mask = col_std > 1e-8
    if int(active_mask.sum()) == 0:
        return {
            "has_descriptor_space": False,
            "has_student_projector": False,
            "descriptor_note": "All descriptor columns are constant.",
        }

    mean_active = col_mean[active_mask].astype(np.float32)
    std_active = col_std[active_mask].astype(np.float32)
    d_active = int(active_mask.sum())
    n_components = min(_PCA_MAX_COMPONENTS, d_active, max(1, n_rows - 1))

    if n_rows <= 4096 or n_rows < n_components * 2:
        blk = np.array(desc_memmap[:n_rows, :][:, active_mask], dtype=np.float32)
        nan_mask = ~np.isfinite(blk)
        if nan_mask.any():
            blk[nan_mask] = np.take(mean_active, np.where(nan_mask)[1])
        blk = np.clip((blk - mean_active) / std_active, -10.0, 10.0)
        pca = PCA(n_components=n_components, random_state=42)
        pca_coords = pca.fit_transform(blk).astype(np.float32)
        explained = np.asarray(pca.explained_variance_ratio_, dtype=np.float32)
    else:
        batch_sz = max(512, min(4096, n_components * 16))
        # Ensure last batch is not smaller than n_components when possible
        ipca = IncrementalPCA(n_components=n_components, batch_size=batch_sz)
        pos = 0
        while pos < n_rows:
            rem = n_rows - pos
            if rem <= batch_sz:
                end = n_rows
            elif rem - batch_sz < n_components:
                end = n_rows
            else:
                end = pos + batch_sz
            blk = np.array(desc_memmap[pos:end, :][:, active_mask], dtype=np.float32)
            nan_mask = ~np.isfinite(blk)
            if nan_mask.any():
                blk[nan_mask] = np.take(mean_active, np.where(nan_mask)[1])
            blk = np.clip((blk - mean_active) / std_active, -10.0, 10.0)
            ipca.partial_fit(blk)
            pos = end

        pca_coords = np.zeros((n_rows, n_components), dtype=np.float32)
        for start in range(0, n_rows, batch_sz):
            end = min(n_rows, start + batch_sz)
            blk = np.array(desc_memmap[start:end, :][:, active_mask], dtype=np.float32)
            nan_mask = ~np.isfinite(blk)
            if nan_mask.any():
                blk[nan_mask] = np.take(mean_active, np.where(nan_mask)[1])
            blk = np.clip((blk - mean_active) / std_active, -10.0, 10.0)
            pca_coords[start:end] = ipca.transform(blk).astype(np.float32)
        explained = np.asarray(ipca.explained_variance_ratio_, dtype=np.float32)

    np.savez_compressed(
        ds_dir / "descriptors_pca.npz",
        pca_coords=pca_coords,
        explained_variance_ratio=explained,
        descriptor_count=np.int32(n_desc),
        active_descriptor_count=np.int32(d_active),
        n_components=np.int32(n_components),
        sample_descriptor_names=np.array(desc_cols[:32], dtype=object),
    )

    # Distill RDKit 2D -> PCA student projector on stratified subset
    sample_n = min(n_rows, _STUDENT_MAX_SAMPLES)
    if sample_n == n_rows:
        sample_indices = np.arange(n_rows, dtype=np.int64)
    else:
        sample_indices = np.linspace(0, n_rows - 1, num=sample_n, dtype=np.int64)

    sample_smiles = [canon_smiles_list[int(i)] for i in sample_indices]
    X_stu, valid_rel = featurize_student_2d_smiles(sample_smiles)
    student_r2_cv: Optional[float] = None
    has_student = False

    if len(valid_rel) >= 6:
        Y_stu = pca_coords[sample_indices[np.array(valid_rel, dtype=np.int64)]]
        n_splits = min(3, len(valid_rel))
        if n_splits >= 3:
            kf = KFold(n_splits=n_splits, shuffle=True, random_state=42)
            oof = np.zeros_like(Y_stu)
            for tr_idx, va_idx in kf.split(X_stu):
                mdl_cv = Ridge(alpha=50.0)
                mdl_cv.fit(X_stu[tr_idx], Y_stu[tr_idx])
                oof[va_idx] = mdl_cv.predict(X_stu[va_idx])
            # Variance-weighted R^2 across PCA dimensions
            ss_res = float(np.sum((Y_stu - oof) ** 2))
            ss_tot = float(np.sum((Y_stu - np.mean(Y_stu, axis=0)) ** 2))
            if ss_tot > 1e-8:
                student_r2_cv = round(1.0 - ss_res / ss_tot, 3)

        ridge_full = Ridge(alpha=50.0)
        ridge_full.fit(X_stu, Y_stu)
        joblib.dump(
            {
                "ridge": ridge_full,
                "n_components": int(n_components),
                "student_r2_cv": student_r2_cv,
                "slug": slug,
                "name": name,
                "doi": doi,
            },
            ds_dir / "student_proj.joblib",
            compress=3,
        )
        has_student = True

    return {
        "has_descriptor_space": True,
        "has_student_projector": has_student,
        "pca_n_components": int(n_components),
        "active_descriptor_count": int(d_active),
        "pca_explained_variance_sum": round(float(explained.sum()), 4),
        "student_r2_cv": student_r2_cv,
        "student_sample_n": len(valid_rel),
        "sample_descriptor_names": desc_cols[:16],
    }


def _iter_sdf_records(stream: io.TextIOBase) -> Iterable[Dict[str, Any]]:
    content = stream.read()
    suppl = Chem.SDMolSupplier()
    suppl.SetData(content)
    for mol in suppl:
        if mol is None:
            continue
        smi = Chem.MolToSmiles(mol, isomericSmiles=True)
        nm = mol.GetProp("_Name").strip() if mol.HasProp("_Name") else ""
        props: Dict[str, str] = {"smiles": smi, "name": nm}
        for p in mol.GetPropNames():
            props[p] = str(mol.GetProp(p))
        yield props


def ingest_dataset_stream(
    conn: sqlite3.Connection,
    *,
    stream: io.TextIOBase,
    filename: str,
    mode: str,
    name: str,
    slug: str = "",
    kind: str = "auto",
    source_type: str = "upload",
    source_url: str = "",
    doi: str = "",
    paper_doi: str = "",
    license_str: str = "",
    description: str = "",
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
    target_units: str = "",
    include_descriptors: bool = True,
    max_rows: int = _DEFAULT_MAX_INGEST_ROWS,
) -> Dict[str, Any]:
    """Stream-ingest tabular or SDF structures + optional target + optional high-dim descriptors."""
    clean_name = (name or "").strip()
    if not clean_name:
        raise ValueError("Provide a dataset name.")
    eff_slug = _safe_slug(slug or clean_name)

    ds_dir = _custom_datasets_root() / eff_slug
    ds_dir.mkdir(parents=True, exist_ok=True)

    # First pass / streaming setup
    max_rows = max(6, min(100_000, int(max_rows)))
    canon_seen: set[str] = set()
    rows_meta: List[Tuple[str, str, str, str]] = []  # (name, canonical_smiles, inchikey, target_value)
    fp_packed_rows: List[np.ndarray] = []

    desc_cols: List[str] = []
    desc_col_indices: List[int] = []
    desc_memmap: Optional[np.memmap] = None
    tmp_dir_obj: Optional[tempfile.TemporaryDirectory[str]] = None

    skipped_invalid = 0
    skipped_duplicate = 0
    raw_seen = 0

    try:
        if mode == "sdf":
            sdf_records = list(_iter_sdf_records(stream))
            if not sdf_records:
                raise ValueError("No valid molecules found in SDF file.")
            columns = list(dict.fromkeys(k for r in sdf_records[:25] for k in r.keys()))
            sample_dicts = [{c: str(r.get(c, "")) for c in columns} for r in sdf_records[:15]]
            inferred = _infer_columns_and_kind(columns, sample_dicts)

            eff_smiles_col = smiles_col or inferred["suggested_smiles_col"] or "smiles"
            eff_name_col = name_col if name_col != "" else inferred["suggested_name_col"]
            eff_target_col = target_col if target_col != "" else inferred["suggested_target_col"]
            if include_descriptors:
                desc_cols = [
                    c for c in inferred["numeric_descriptor_cols"]
                    if c not in (eff_smiles_col, eff_name_col, eff_target_col)
                ]
            if kind == "auto":
                if len(desc_cols) >= 10:
                    eff_kind = "descriptor_space"
                elif eff_target_col:
                    eff_kind = "labeled_endpoint"
                else:
                    eff_kind = "screening_library"
            else:
                eff_kind = kind

            if desc_cols:
                tmp_dir_obj = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
                mm_path = Path(tmp_dir_obj.name) / "desc_matrix.bin"
                desc_memmap = np.memmap(mm_path, dtype=np.float32, mode="w+", shape=(max_rows, len(desc_cols)))

            for rec in sdf_records:
                if len(rows_meta) >= max_rows:
                    break
                raw_seen += 1
                smi = str(rec.get(eff_smiles_col, "")).strip()
                if not smi:
                    skipped_invalid += 1
                    continue
                try:
                    mol, canon, inchi, _ = standardize_smiles(smi)
                except Exception:
                    skipped_invalid += 1
                    continue
                if canon in canon_seen:
                    skipped_duplicate += 1
                    continue
                canon_seen.add(canon)

                rname = str(rec.get(eff_name_col, "")).strip() if eff_name_col else ""
                if not rname:
                    rname = f"{eff_slug}_{len(rows_meta) + 1}"
                tval = str(rec.get(eff_target_col, "")).strip() if eff_target_col else ""

                fp, _ = compute_morgan_and_maccs(mol)
                arr = np.zeros((fp.GetNumBits(),), dtype=np.uint8)
                DataStructs.ConvertToNumpyArray(fp, arr)
                fp_packed_rows.append(np.packbits(arr))

                if desc_memmap is not None:
                    row_idx = len(rows_meta)
                    vec = np.array(
                        [(_parse_float(rec.get(c)) if _parse_float(rec.get(c)) is not None else np.nan) for c in desc_cols],
                        dtype=np.float32,
                    )
                    desc_memmap[row_idx, :] = vec
                rows_meta.append((rname, canon, inchi, tval))
        else:
            # Buffer initial lines for reliable delimiter & column inference while keeping rest streaming
            head_lines: List[str] = []
            for ln in stream:
                if ln.strip():
                    head_lines.append(ln)
                    if len(head_lines) >= 25:
                        break
            if not head_lines:
                raise ValueError("Dataset contains no non-empty rows.")

            delim, columns, skip_n = _analyze_tabular_header(head_lines, filename=filename)
            col_to_idx = {c: i for i, c in enumerate(columns)}

            sample_dicts: List[Dict[str, str]] = []
            for ln in head_lines[skip_n:skip_n + 15]:
                parts = _split_row(ln, delim)
                sample_dicts.append({c: (parts[i].strip() if i < len(parts) else "") for i, c in enumerate(columns)})
            inferred = _infer_columns_and_kind(columns, sample_dicts)

            eff_smiles_col = smiles_col if smiles_col in col_to_idx else inferred["suggested_smiles_col"]
            if eff_smiles_col not in col_to_idx:
                raise ValueError(f"SMILES column '{smiles_col}' not found in columns: {columns[:10]}")
            smi_idx = col_to_idx[eff_smiles_col]

            eff_name_col = name_col if name_col in col_to_idx else (inferred["suggested_name_col"] if name_col == "" else "")
            name_idx = col_to_idx[eff_name_col] if eff_name_col and eff_name_col in col_to_idx else -1

            eff_target_col = (
                target_col
                if target_col in col_to_idx
                else (inferred["suggested_target_col"] if target_col == "" else "")
            )
            target_idx = col_to_idx[eff_target_col] if eff_target_col and eff_target_col in col_to_idx else -1

            if include_descriptors:
                desc_cols = [
                    c for c in inferred["numeric_descriptor_cols"]
                    if c not in (eff_smiles_col, eff_name_col, eff_target_col)
                ]
                desc_col_indices = [col_to_idx[c] for c in desc_cols]

            if kind == "auto":
                if len(desc_cols) >= 10:
                    eff_kind = "descriptor_space"
                elif eff_target_col:
                    eff_kind = "labeled_endpoint"
                else:
                    eff_kind = "screening_library"
            else:
                eff_kind = kind

            if desc_cols:
                tmp_dir_obj = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
                mm_path = Path(tmp_dir_obj.name) / "desc_matrix.bin"
                desc_memmap = np.memmap(mm_path, dtype=np.float32, mode="w+", shape=(max_rows, len(desc_cols)))

            def _process_line(ln: str) -> None:
                nonlocal raw_seen, skipped_invalid, skipped_duplicate
                if len(rows_meta) >= max_rows:
                    return
                if not ln.strip():
                    return
                raw_seen += 1
                if delim == "\t":
                    parts = ln.rstrip("\r\n").split("\t")
                elif delim == "whitespace":
                    parts = ln.strip().split()
                else:
                    parts = next(csv.reader([ln], delimiter=delim))

                if smi_idx >= len(parts):
                    skipped_invalid += 1
                    return
                raw_smi = parts[smi_idx].strip()
                if not raw_smi:
                    skipped_invalid += 1
                    return
                try:
                    mol, canon, inchi, _ = standardize_smiles(raw_smi)
                except Exception:
                    skipped_invalid += 1
                    return
                if canon in canon_seen:
                    skipped_duplicate += 1
                    return
                canon_seen.add(canon)

                rname = parts[name_idx].strip() if 0 <= name_idx < len(parts) else ""
                if not rname:
                    rname = f"{eff_slug}_{len(rows_meta) + 1}"
                tval = parts[target_idx].strip() if 0 <= target_idx < len(parts) else ""

                fp, _ = compute_morgan_and_maccs(mol)
                arr = np.zeros((fp.GetNumBits(),), dtype=np.uint8)
                DataStructs.ConvertToNumpyArray(fp, arr)
                fp_packed_rows.append(np.packbits(arr))

                if desc_memmap is not None and desc_col_indices:
                    row_idx = len(rows_meta)
                    n_parts = len(parts)
                    vec = np.empty(len(desc_col_indices), dtype=np.float32)
                    for j, cidx in enumerate(desc_col_indices):
                        if cidx < n_parts:
                            try:
                                v = float(parts[cidx])
                                vec[j] = v if math.isfinite(v) else np.nan
                            except Exception:
                                vec[j] = np.nan
                        else:
                            vec[j] = np.nan
                    desc_memmap[row_idx, :] = vec

                rows_meta.append((rname, canon, inchi, tval))

            for ln in head_lines[skip_n:]:
                _process_line(ln)
            for ln in stream:
                if len(rows_meta) >= max_rows:
                    break
                _process_line(ln)

        if not rows_meta:
            raise ValueError("No valid RDKit-parseable SMILES rows found in dataset.")

        n_rows = len(rows_meta)
        canon_list = [r[1] for r in rows_meta]

        # Persist compounds index + packed fingerprints
        with gzip.open(ds_dir / "compounds.tsv.gz", "wt", encoding="utf-8", newline="") as gz:
            gz.write("row_idx\tname\tcanonical_smiles\tinchikey\ttarget_value\n")
            for idx, (rname, canon, inchi, tval) in enumerate(rows_meta):
                clean_rn = rname.replace("\t", " ").replace("\n", " ")
                clean_tv = tval.replace("\t", " ").replace("\n", " ")
                gz.write(f"{idx}\t{clean_rn}\t{canon}\t{inchi}\t{clean_tv}\n")

        fp_matrix = np.vstack(fp_packed_rows).astype(np.uint8, copy=False)
        np.save(ds_dir / "morgan_fps.npy", fp_matrix)

        desc_meta: Dict[str, Any] = {
            "has_descriptor_space": False,
            "has_student_projector": False,
        }
        if desc_memmap is not None and len(desc_cols) >= 4 and n_rows >= 6:
            desc_memmap.flush()
            desc_meta = _fit_descriptor_pca_and_student(
                desc_memmap=desc_memmap,
                n_rows=n_rows,
                n_desc=len(desc_cols),
                desc_cols=desc_cols,
                canon_smiles_list=canon_list,
                ds_dir=ds_dir,
                slug=eff_slug,
                name=clean_name,
                doi=doi.strip(),
            )
    finally:
        if desc_memmap is not None:
            try:
                if getattr(desc_memmap, "_mmap", None) is not None:
                    desc_memmap._mmap.close()
            except Exception:
                pass
            del desc_memmap
        if tmp_dir_obj is not None:
            tmp_dir_obj.cleanup()

    target_parsed_count = sum(1 for r in rows_meta if _parse_target_number(r[3]) is not None)
    metadata = {
        **desc_meta,
        "paper_doi": paper_doi.strip(),
        "raw_rows_seen": raw_seen,
        "skipped_invalid": skipped_invalid,
        "skipped_duplicate": skipped_duplicate,
        "target_numeric_count": target_parsed_count,
        "source_filename": Path(filename).name if filename else "",
    }
    (ds_dir / "manifest.json").write_text(
        json.dumps(
            {
                "slug": eff_slug,
                "name": clean_name,
                "kind": eff_kind,
                "doi": doi.strip(),
                "paper_doi": paper_doi.strip(),
                "license": license_str.strip(),
                "row_count": n_rows,
                "descriptor_count": len(desc_cols),
                "metadata": metadata,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO mollab_custom_datasets (
            slug, name, kind, source_type, source_url, doi, license, description,
            smiles_col, name_col, target_col, target_units, descriptor_count,
            row_count, storage_dir, status, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
            name = excluded.name,
            kind = excluded.kind,
            source_type = excluded.source_type,
            source_url = excluded.source_url,
            doi = excluded.doi,
            license = excluded.license,
            description = excluded.description,
            smiles_col = excluded.smiles_col,
            name_col = excluded.name_col,
            target_col = excluded.target_col,
            target_units = excluded.target_units,
            descriptor_count = excluded.descriptor_count,
            row_count = excluded.row_count,
            storage_dir = excluded.storage_dir,
            status = 'ready',
            metadata_json = excluded.metadata_json,
            updated_at = excluded.updated_at
        """,
        (
            eff_slug,
            clean_name,
            eff_kind,
            source_type,
            source_url.strip(),
            doi.strip(),
            license_str.strip(),
            description.strip(),
            eff_smiles_col,
            eff_name_col,
            eff_target_col,
            target_units.strip(),
            len(desc_cols),
            n_rows,
            str(ds_dir),
            json.dumps(metadata),
            now,
            now,
        ),
    )
    conn.commit()

    # Clear cached index for this slug if updated
    with _DATASET_LOCK:
        for k in [key for key in _DATASET_CACHE]:
            _DATASET_CACHE.pop(k, None)
        for k in [key for key in _STUDENT_PROJ_CACHE if key[0] == eff_slug]:
            _STUDENT_PROJ_CACHE.pop(k, None)

    row = conn.execute("SELECT * FROM mollab_custom_datasets WHERE slug = ?", (eff_slug,)).fetchone()
    return _record_to_dict(row)


def import_custom_dataset(
    conn: sqlite3.Connection,
    *,
    file_bytes: Optional[bytes] = None,
    filename: str = "",
    raw_text: str = "",
    name: str,
    slug: str = "",
    kind: str = "auto",
    doi: str = "",
    paper_doi: str = "",
    license_str: str = "",
    description: str = "",
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
    target_units: str = "",
    include_descriptors: bool = True,
    max_rows: int = _DEFAULT_MAX_INGEST_ROWS,
) -> Dict[str, Any]:
    if file_bytes is not None and len(file_bytes) > _MAX_UPLOAD_BYTES:
        raise ValueError("Uploaded dataset exceeds 150 MB direct upload limit; use Zenodo DOI sync for larger archives.")
    stream, eff_name, mode = _open_input_text_and_mode(file_bytes, filename=filename, raw_text=raw_text)
    return ingest_dataset_stream(
        conn,
        stream=stream,
        filename=eff_name,
        mode=mode,
        name=name,
        slug=slug,
        kind=kind,
        source_type="upload",
        doi=doi,
        paper_doi=paper_doi,
        license_str=license_str,
        description=description,
        smiles_col=smiles_col,
        name_col=name_col,
        target_col=target_col,
        target_units=target_units,
        include_descriptors=include_descriptors,
        max_rows=max_rows,
    )


def parse_zenodo_record_id(record_or_doi: str) -> str:
    txt = (record_or_doi or "").strip()
    if not txt:
        raise ValueError("Provide a Zenodo record ID, URL, or DOI (e.g. 10.5281/zenodo.21103707).")
    if txt.isdigit():
        return txt
    m = _ZENODO_ID_RE.search(txt)
    if m:
        return m.group(1)
    raise ValueError(f"Could not extract Zenodo numeric record ID from '{txt}'.")


def _validate_zenodo_download_url(url: str) -> None:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not (host == "zenodo.org" or host.endswith(".zenodo.org")):
        raise ValueError(f"Blocked non-Zenodo download host '{host}'.")


def inspect_zenodo_record(record_or_doi: str) -> Dict[str, Any]:
    """Fetch metadata and available downloadable files for a Zenodo DOI or record ID."""
    rec_id = parse_zenodo_record_id(record_or_doi)
    api_url = f"https://zenodo.org/api/records/{rec_id}"
    resp = requests.get(api_url, headers=_HEADERS, timeout=30)
    if resp.status_code != 200:
        raise ValueError(f"Zenodo API returned HTTP {resp.status_code} for record {rec_id}.")
    data = resp.json()
    meta = data.get("metadata") or {}
    creators = [str(c.get("name") or "") for c in (meta.get("creators") or []) if c.get("name")]
    lic = meta.get("license") or {}
    license_id = str(lic.get("id") or meta.get("access_right") or "")

    files_out: List[Dict[str, Any]] = []
    for f in data.get("files") or []:
        key = str(f.get("key") or "")
        links = f.get("links") or {}
        dl_url = str(links.get("self") or f"https://zenodo.org/api/records/{rec_id}/files/{key}/content")
        files_out.append(
            {
                "filename": key,
                "size_bytes": int(f.get("size") or 0),
                "checksum": str(f.get("checksum") or ""),
                "download_url": dl_url,
            }
        )

    return {
        "record_id": rec_id,
        "title": str(meta.get("title") or f"Zenodo Record {rec_id}"),
        "doi": str(data.get("doi") or f"10.5281/zenodo.{rec_id}"),
        "license": license_id,
        "creators": creators[:10],
        "source_url": str((data.get("links") or {}).get("self_html") or f"https://zenodo.org/records/{rec_id}"),
        "files": files_out,
    }


def _pick_zenodo_file(files: List[Dict[str, Any]], preferred_filename: str = "") -> Dict[str, Any]:
    if not files:
        raise ValueError("Zenodo record has no downloadable files.")
    if preferred_filename:
        for f in files:
            if f["filename"].lower() == preferred_filename.lower():
                return f
    for f in files:
        if f["filename"].lower().endswith((".tgz", ".tar.gz", ".csv", ".tsv", ".sdf", ".smi", ".txt", ".gz")):
            return f
    return files[0]


def _ingest_local_archive_or_file(
    conn: sqlite3.Connection,
    *,
    local_path: Path,
    orig_filename: str,
    name: str,
    slug: str,
    kind: str,
    source_type: str,
    source_url: str,
    doi: str,
    paper_doi: str,
    license_str: str,
    description: str,
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
    max_rows: int = _DEFAULT_MAX_INGEST_ROWS,
) -> Dict[str, Any]:
    low = orig_filename.lower()
    if low.endswith((".tgz", ".tar.gz")):
        with tarfile.open(local_path, mode="r:gz") as tar:
            best_member: Optional[tarfile.TarInfo] = None
            for m in tar.getmembers():
                if not m.isfile():
                    continue
                if m.name.lower().endswith((".txt", ".tsv", ".csv", ".sdf", ".smi")):
                    if best_member is None or m.size > best_member.size:
                        best_member = m
            if best_member is None:
                raise ValueError(f"No .txt/.tsv/.csv/.sdf/.smi file found inside {orig_filename}.")
            bin_stream = tar.extractfile(best_member)
            if bin_stream is None:
                raise ValueError(f"Could not extract {best_member.name} from {orig_filename}.")
            eff_name = Path(best_member.name).name
            mode = "sdf" if eff_name.lower().endswith(".sdf") else "tabular"
            text_stream = io.TextIOWrapper(bin_stream, encoding="utf-8", errors="replace", newline="")
            try:
                return ingest_dataset_stream(
                    conn,
                    stream=text_stream,
                    filename=eff_name,
                    mode=mode,
                    name=name,
                    slug=slug,
                    kind=kind,
                    source_type=source_type,
                    source_url=source_url,
                    doi=doi,
                    paper_doi=paper_doi,
                    license_str=license_str,
                    description=description,
                    smiles_col=smiles_col,
                    name_col=name_col,
                    target_col=target_col,
                    max_rows=max_rows,
                )
            finally:
                text_stream.detach()
                bin_stream.close()

    if low.endswith(".gz"):
        eff_name = orig_filename[:-3]
        mode = "sdf" if eff_name.lower().endswith(".sdf") else "tabular"
        with gzip.open(local_path, mode="rt", encoding="utf-8", errors="replace", newline="") as text_stream:
            return ingest_dataset_stream(
                conn,
                stream=text_stream,
                filename=eff_name,
                mode=mode,
                name=name,
                slug=slug,
                kind=kind,
                source_type=source_type,
                source_url=source_url,
                doi=doi,
                paper_doi=paper_doi,
                license_str=license_str,
                description=description,
                smiles_col=smiles_col,
                name_col=name_col,
                target_col=target_col,
                max_rows=max_rows,
            )

    mode = "sdf" if low.endswith(".sdf") else "tabular"
    with open(local_path, mode="rt", encoding="utf-8", errors="replace", newline="") as text_stream:
        return ingest_dataset_stream(
            conn,
            stream=text_stream,
            filename=orig_filename,
            mode=mode,
            name=name,
            slug=slug,
            kind=kind,
            source_type=source_type,
            source_url=source_url,
            doi=doi,
            paper_doi=paper_doi,
            license_str=license_str,
            description=description,
            smiles_col=smiles_col,
            name_col=name_col,
            target_col=target_col,
            max_rows=max_rows,
        )


def sync_zenodo_dataset(
    conn: sqlite3.Connection,
    *,
    record_or_doi: str,
    filename: str = "",
    name: str = "",
    slug: str = "",
    kind: str = "auto",
    smiles_col: str = "",
    name_col: str = "",
    target_col: str = "",
    paper_doi: str = "",
    license_override: str = "",
    description_override: str = "",
    max_rows: int = _DEFAULT_MAX_INGEST_ROWS,
) -> Dict[str, Any]:
    """Download a Zenodo dataset file safely under backend/mollab_data and ingest it."""
    rec = inspect_zenodo_record(record_or_doi)
    chosen = _pick_zenodo_file(rec["files"], preferred_filename=filename)
    dl_url = chosen["download_url"]
    _validate_zenodo_download_url(dl_url)

    eff_name = (name or "").strip() or rec["title"]
    eff_slug = _safe_slug(slug or f"zenodo_{rec['record_id']}")
    eff_license = (license_override or "").strip() or rec["license"]
    eff_desc = (description_override or "").strip() or f"Imported from Zenodo record {rec['record_id']}."

    raw_dir = _custom_datasets_root() / eff_slug / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    safe_fname = Path(chosen["filename"]).name or "dataset.dat"
    raw_path = raw_dir / safe_fname

    total_bytes = 0
    with requests.get(dl_url, headers=_HEADERS, stream=True, timeout=180) as r:
        if r.status_code != 200:
            raise ValueError(f"Zenodo file download failed (HTTP {r.status_code}) for {safe_fname}.")
        with open(raw_path, "wb") as out_f:
            for chunk in r.iter_content(chunk_size=1024 * 256):
                if not chunk:
                    continue
                total_bytes += len(chunk)
                if total_bytes > _MAX_ZENODO_BYTES:
                    raise ValueError("Zenodo file exceeds 600 MB safety download cap.")
                out_f.write(chunk)

    return _ingest_local_archive_or_file(
        conn,
        local_path=raw_path,
        orig_filename=safe_fname,
        name=eff_name,
        slug=eff_slug,
        kind=kind,
        source_type="zenodo",
        source_url=rec["source_url"],
        doi=rec["doi"],
        paper_doi=paper_doi,
        license_str=eff_license,
        description=eff_desc,
        smiles_col=smiles_col,
        name_col=name_col,
        target_col=target_col,
        max_rows=max_rows,
    )


def sync_catalog_dataset(conn: sqlite3.Connection, catalog_key: str) -> Dict[str, Any]:
    spec = CURATED_EXTERNAL_CATALOG.get(catalog_key)
    if not spec:
        raise ValueError(f"Unknown curated catalog key '{catalog_key}'.")
    return sync_zenodo_dataset(
        conn,
        record_or_doi=spec["zenodo_record_id"],
        filename=spec.get("preferred_filename", ""),
        name=spec["name"],
        slug=spec["slug"],
        kind=spec["kind"],
        paper_doi=spec.get("paper_doi", ""),
        license_override=spec.get("license", ""),
        description_override=spec.get("description", ""),
    )


def _load_dataset_runtime(conn: sqlite3.Connection, dataset_id: int) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM mollab_custom_datasets WHERE id = ?", (int(dataset_id),)).fetchone()
    if not row:
        raise KeyError(f"Custom dataset #{dataset_id} not found.")
    rec = _record_to_dict(row)
    cache_key = (int(row["id"]), str(row["updated_at"]))
    with _DATASET_LOCK:
        cached = _DATASET_CACHE.get(cache_key)
    if cached is not None:
        return cached

    ds_dir = Path(str(row["storage_dir"]))
    if not ds_dir.exists():
        ds_dir = _custom_datasets_root() / str(row["slug"])
    if not (ds_dir / "compounds.tsv.gz").exists() or not (ds_dir / "morgan_fps.npy").exists():
        raise FileNotFoundError(f"Dataset files missing for '{row['name']}' under {ds_dir}.")

    compounds: List[Dict[str, str]] = []
    with gzip.open(ds_dir / "compounds.tsv.gz", "rt", encoding="utf-8") as gz:
        header = gz.readline()
        for ln in gz:
            parts = ln.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            compounds.append(
                {
                    "name": parts[1],
                    "canonical_smiles": parts[2],
                    "inchikey": parts[3],
                    "target_value": parts[4] if len(parts) > 4 else "",
                }
            )

    fps = np.load(ds_dir / "morgan_fps.npy").astype(np.uint8, copy=False)
    popcounts = _POPCOUNT_LUT[fps].sum(axis=1).astype(np.int32)

    pca_norm: Optional[np.ndarray] = None
    pca_path = ds_dir / "descriptors_pca.npz"
    if pca_path.exists():
        npz = np.load(pca_path, allow_pickle=True)
        coords = np.asarray(npz["pca_coords"], dtype=np.float32)
        norms = np.linalg.norm(coords, axis=1, keepdims=True)
        pca_norm = coords / np.maximum(1e-8, norms)

    bundle = {
        "record": rec,
        "ds_dir": ds_dir,
        "compounds": compounds,
        "fps": fps,
        "popcounts": popcounts,
        "pca_norm": pca_norm,
    }
    with _DATASET_LOCK:
        _put_bounded(_DATASET_CACHE, cache_key, bundle)
    return bundle


def _load_student_projector(ds_dir: Path, slug: str, updated_at: str) -> Optional[Dict[str, Any]]:
    proj_path = ds_dir / "student_proj.joblib"
    if not proj_path.exists():
        return None
    ck = (slug, updated_at)
    with _DATASET_LOCK:
        cached = _STUDENT_PROJ_CACHE.get(ck)
    if cached is not None:
        return cached
    loaded = joblib.load(proj_path)
    with _DATASET_LOCK:
        _put_bounded(_STUDENT_PROJ_CACHE, ck, loaded)
    return loaded


def project_smiles_with_dataset(
    conn: sqlite3.Connection,
    slug_or_id: Any,
    smiles_list: Sequence[str],
) -> Optional[np.ndarray]:
    """Project arbitrary SMILES into a dataset's K-dim distilled PCA descriptor space."""
    if isinstance(slug_or_id, int) or str(slug_or_id).isdigit():
        row = conn.execute(
            "SELECT slug, storage_dir, updated_at FROM mollab_custom_datasets WHERE id = ?",
            (int(slug_or_id),),
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT slug, storage_dir, updated_at FROM mollab_custom_datasets WHERE slug = ?",
            (str(slug_or_id),),
        ).fetchone()
    if not row:
        return None
    ds_dir = Path(str(row["storage_dir"]))
    if not ds_dir.exists():
        ds_dir = _custom_datasets_root() / str(row["slug"])
    proj = _load_student_projector(ds_dir, str(row["slug"]), str(row["updated_at"]))
    if proj is None:
        return None
    ridge = proj["ridge"]
    k_dim = int(proj["n_components"])
    out = np.zeros((len(smiles_list), k_dim), dtype=np.float32)
    X_stu, valid_idx = featurize_student_2d_smiles(smiles_list)
    if valid_idx:
        preds = np.asarray(ridge.predict(X_stu), dtype=np.float32)
        if preds.ndim == 1:
            preds = preds.reshape(-1, 1)
        out[np.array(valid_idx, dtype=np.int64)] = preds
    return out


def search_custom_dataset(
    conn: sqlite3.Connection,
    *,
    dataset_id: int,
    query_smiles: str,
    mode: str = "hybrid",
    top_k: int = 20,
    render_svg: bool = True,
) -> Dict[str, Any]:
    """Fast vectorized Tanimoto and/or distilled-descriptor-space similarity search."""
    mol, canon_q, _, _ = standardize_smiles(query_smiles)
    bundle = _load_dataset_runtime(conn, dataset_id)
    rec = bundle["record"]
    compounds: List[Dict[str, str]] = bundle["compounds"]
    fps: np.ndarray = bundle["fps"]
    popcounts: np.ndarray = bundle["popcounts"]
    pca_norm: Optional[np.ndarray] = bundle["pca_norm"]

    qfp, _ = compute_morgan_and_maccs(mol)
    qarr = np.zeros((qfp.GetNumBits(),), dtype=np.uint8)
    DataStructs.ConvertToNumpyArray(qfp, qarr)
    q_packed = np.packbits(qarr)
    q_pop = int(_POPCOUNT_LUT[q_packed].sum())

    inter = _POPCOUNT_LUT[np.bitwise_and(fps, q_packed)].sum(axis=1).astype(np.float32)
    tan_scores = inter / np.maximum(1.0, (popcounts + q_pop - inter).astype(np.float32))

    desc_scores: Optional[np.ndarray] = None
    eff_mode = (mode or "hybrid").lower()
    if eff_mode in ("hybrid", "descriptor_space") and pca_norm is not None:
        proj = _load_student_projector(bundle["ds_dir"], rec["slug"], rec["updated_at"])
        if proj is not None:
            q_vec_2d, valid_idx = featurize_student_2d_smiles([canon_q])
            if valid_idx:
                q_lat = np.asarray(proj["ridge"].predict(q_vec_2d), dtype=np.float32).reshape(-1)
                q_norm = float(np.linalg.norm(q_lat))
                if q_norm > 1e-8:
                    q_unit = q_lat / q_norm
                    cos = np.clip(pca_norm @ q_unit, -1.0, 1.0)
                    desc_scores = (cos + 1.0) * 0.5  # map [-1, 1] -> [0, 1]

    if eff_mode == "descriptor_space" and desc_scores is not None:
        combined = desc_scores
    elif eff_mode == "hybrid" and desc_scores is not None:
        combined = 0.65 * tan_scores + 0.35 * desc_scores
    else:
        combined = tan_scores

    k = max(1, min(200, int(top_k), len(compounds)))
    if len(compounds) > k:
        cand_idx = np.argpartition(combined, -k)[-k:]
        top_idx = cand_idx[np.argsort(combined[cand_idx])[::-1]]
    else:
        top_idx = np.argsort(combined)[::-1]

    hits: List[Dict[str, Any]] = []
    for idx_np in top_idx:
        idx = int(idx_np)
        c = compounds[idx]
        svg = ""
        if render_svg:
            hmol = Chem.MolFromSmiles(c["canonical_smiles"])
            svg = _mol_to_svg(hmol)
        hits.append(
            {
                "name": c["name"],
                "canonical_smiles": c["canonical_smiles"],
                "inchikey": c["inchikey"],
                "target_value": c["target_value"],
                "tanimoto": round(float(tan_scores[idx]), 3),
                "descriptor_sim": round(float(desc_scores[idx]), 3) if desc_scores is not None else None,
                "combined_score": round(float(combined[idx]), 3),
                "svg": svg,
                "provenance": f"{rec['name']} ({rec['doi']})" if rec.get("doi") else rec["name"],
            }
        )

    return {
        "dataset_id": rec["id"],
        "dataset_name": rec["name"],
        "doi": rec.get("doi", ""),
        "query_canonical_smiles": canon_q,
        "mode_used": eff_mode if (desc_scores is not None or eff_mode == "tanimoto") else "tanimoto",
        "searched_rows": len(compounds),
        "hits": hits,
    }


def _ensure_dataset_physchem(ds_dir: Path, compounds: List[Dict[str, str]]) -> np.ndarray:
    """Load or lazily compute cached [MW, cLogP, TPSA] float32 array for a custom dataset."""
    cache_path = ds_dir / "physchem_mw_clogp_tpsa.npy"
    n = len(compounds)
    if cache_path.exists():
        try:
            arr = np.load(cache_path)
            if isinstance(arr, np.ndarray) and arr.shape == (n, 3):
                return arr.astype(np.float32, copy=False)
        except Exception:
            pass

    arr = np.full((n, 3), np.nan, dtype=np.float32)
    for idx, c in enumerate(compounds):
        smi = c.get("canonical_smiles") or ""
        if not smi:
            continue
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            continue
        arr[idx, 0] = float(Descriptors.MolWt(mol))
        arr[idx, 1] = float(Descriptors.MolLogP(mol))
        arr[idx, 2] = float(rdMolDescriptors.CalcTPSA(mol))

    try:
        ds_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = ds_dir / f".physchem_{os.getpid()}.tmp"
        with open(tmp_path, "wb") as fh:
            np.save(fh, arr)
        os.replace(tmp_path, cache_path)
    except Exception:
        pass
    return arr


def retrieve_custom_dataset_candidates(
    conn: sqlite3.Connection,
    dataset_ids: Sequence[int],
    *,
    reference_smiles: str = "",
    reference_smiles_list: Optional[Sequence[str]] = None,
    limit_per_dataset: int = 150,
    mw_min: Optional[float] = None,
    mw_max: Optional[float] = None,
    clogp_min: Optional[float] = None,
    clogp_max: Optional[float] = None,
    tpsa_max: Optional[float] = None,
    required_smarts: str = "",
) -> Tuple[List[Dict[str, str]], List[str]]:
    """Retrieve diverse or reference/MoA-ensemble similar candidates from selected custom datasets for Hit Discovery."""
    candidates: List[Dict[str, str]] = []
    warnings: List[str] = []
    cap = max(10, min(500, int(limit_per_dataset)))

    req_smarts = (required_smarts or "").strip()
    req_pat = None
    if req_smarts:
        req_pat = Chem.MolFromSmarts(req_smarts)
        if req_pat is None:
            raise ValueError("Invalid required SMARTS pattern.")

    has_physchem_filter = any(v is not None for v in (mw_min, mw_max, clogp_min, clogp_max, tpsa_max))
    has_any_filter = has_physchem_filter or (req_pat is not None)

    raw_refs: List[str] = []
    if reference_smiles_list:
        raw_refs.extend(str(s or "").strip() for s in reference_smiles_list)
    if (reference_smiles or "").strip():
        raw_refs.append(reference_smiles.strip())

    valid_refs: List[str] = []
    seen_ref_canon: set = set()
    for r_raw in raw_refs:
        if not r_raw:
            continue
        try:
            _, r_canon, _, _ = standardize_smiles(r_raw)
        except Exception:
            continue
        if r_canon not in seen_ref_canon:
            seen_ref_canon.add(r_canon)
            valid_refs.append(r_canon)
        if len(valid_refs) >= 6:
            break

    def _matches_row_filters(csmi: str, phy_row: Optional[np.ndarray]) -> bool:
        if has_physchem_filter and phy_row is not None:
            mw_v, lp_v, tpsa_v = float(phy_row[0]), float(phy_row[1]), float(phy_row[2])
            if np.isnan(mw_v):
                return False
            if mw_min is not None and mw_v < float(mw_min):
                return False
            if mw_max is not None and mw_v > float(mw_max):
                return False
            if clogp_min is not None and lp_v < float(clogp_min):
                return False
            if clogp_max is not None and lp_v > float(clogp_max):
                return False
            if tpsa_max is not None and tpsa_v > float(tpsa_max):
                return False
        if req_pat is not None:
            hmol = Chem.MolFromSmiles(csmi)
            if hmol is None or not hmol.HasSubstructMatch(req_pat):
                return False
        return True

    for ds_id in dataset_ids:
        try:
            bundle = _load_dataset_runtime(conn, int(ds_id))
        except Exception as exc:
            warnings.append(f"Skipped custom dataset #{ds_id}: {exc}")
            continue
        rec = bundle["record"]
        source_tag = f"{rec['name']} ({rec['doi']})" if rec.get("doi") else rec["name"]
        compounds = bundle["compounds"]
        if not compounds:
            continue

        phy_arr: Optional[np.ndarray] = None
        if has_physchem_filter:
            phy_arr = bundle.get("physchem")
            if phy_arr is None or len(phy_arr) != len(compounds):
                phy_arr = _ensure_dataset_physchem(bundle["ds_dir"], compounds)
                bundle["physchem"] = phy_arr

        # Fast index lookup when reference hits return canonical_smiles
        smi_to_idx: Optional[Dict[str, int]] = None
        if has_physchem_filter and valid_refs:
            smi_to_idx = {c["canonical_smiles"]: i for i, c in enumerate(compounds)}

        ds_added = 0
        if len(valid_refs) > 1:
            pull_k = min(len(compounds), max(cap * 4, 600)) if has_any_filter else cap
            per_ref_k = max(30, min(pull_k, int(pull_k / len(valid_refs)) + 35))
            best_by_smi: Dict[str, Tuple[float, Dict[str, str]]] = {}
            for ref_smi in valid_refs:
                res = search_custom_dataset(
                    conn,
                    dataset_id=int(ds_id),
                    query_smiles=ref_smi,
                    mode="hybrid",
                    top_k=per_ref_k,
                    render_svg=False,
                )
                for h in res["hits"]:
                    csmi = h["canonical_smiles"]
                    sc = float(h.get("combined_score") or 0.0)
                    prev = best_by_smi.get(csmi)
                    if prev is None or sc > prev[0]:
                        best_by_smi[csmi] = (
                            sc,
                            {
                                "name": h["name"],
                                "smiles": csmi,
                                "source": source_tag,
                            },
                        )
            merged = sorted(best_by_smi.values(), key=lambda x: x[0], reverse=True)
            for _, row in merged:
                if ds_added >= cap:
                    break
                if has_any_filter:
                    p_row = phy_arr[smi_to_idx[row["smiles"]]] if (phy_arr is not None and smi_to_idx and row["smiles"] in smi_to_idx) else None
                    if not _matches_row_filters(row["smiles"], p_row):
                        continue
                candidates.append(row)
                ds_added += 1
        elif len(valid_refs) == 1:
            pull_k = min(len(compounds), max(cap * 4, 600)) if has_any_filter else cap
            res = search_custom_dataset(
                conn,
                dataset_id=int(ds_id),
                query_smiles=valid_refs[0],
                mode="hybrid",
                top_k=pull_k,
                render_svg=False,
            )
            for h in res["hits"]:
                if ds_added >= cap:
                    break
                csmi = h["canonical_smiles"]
                if has_any_filter:
                    p_row = phy_arr[smi_to_idx[csmi]] if (phy_arr is not None and smi_to_idx and csmi in smi_to_idx) else None
                    if not _matches_row_filters(csmi, p_row):
                        continue
                candidates.append(
                    {
                        "name": h["name"],
                        "smiles": csmi,
                        "source": source_tag,
                    }
                )
                ds_added += 1
        else:
            if has_physchem_filter and phy_arr is not None:
                mask = np.isfinite(phy_arr[:, 0])
                if mw_min is not None:
                    mask &= phy_arr[:, 0] >= float(mw_min)
                if mw_max is not None:
                    mask &= phy_arr[:, 0] <= float(mw_max)
                if clogp_min is not None:
                    mask &= phy_arr[:, 1] >= float(clogp_min)
                if clogp_max is not None:
                    mask &= phy_arr[:, 1] <= float(clogp_max)
                if tpsa_max is not None:
                    mask &= phy_arr[:, 2] <= float(tpsa_max)
                eligible = np.flatnonzero(mask)
            else:
                eligible = np.arange(len(compounds), dtype=np.int64)

            if len(eligible) > 0:
                if req_pat is not None:
                    scan_limit = min(len(eligible), 6000)
                    if len(eligible) > scan_limit:
                        step = max(1, len(eligible) // scan_limit)
                        scan_idxs = eligible[::step][:scan_limit]
                    else:
                        scan_idxs = eligible
                    for idx_np in scan_idxs:
                        c = compounds[int(idx_np)]
                        hmol = Chem.MolFromSmiles(c["canonical_smiles"])
                        if hmol is None or not hmol.HasSubstructMatch(req_pat):
                            continue
                        candidates.append(
                            {
                                "name": c["name"],
                                "smiles": c["canonical_smiles"],
                                "source": source_tag,
                            }
                        )
                        ds_added += 1
                        if ds_added >= cap:
                            break
                else:
                    step = max(1, len(eligible) // cap)
                    for idx_np in eligible[::step][:cap]:
                        c = compounds[int(idx_np)]
                        candidates.append(
                            {
                                "name": c["name"],
                                "smiles": c["canonical_smiles"],
                                "source": source_tag,
                            }
                        )
                        ds_added += 1

        if has_any_filter and ds_added == 0:
            warnings.append(f"Pre-filters eliminated all rows from custom dataset '{rec['name']}'.")

    return candidates, warnings


def load_labeled_pairs_from_custom_dataset(
    conn: sqlite3.Connection,
    dataset_id: int,
    *,
    max_rows: int = 2000,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Load SMILES + numeric/binary target pairs from a custom dataset for QSAR / benchmarking."""
    bundle = _load_dataset_runtime(conn, int(dataset_id))
    rec = bundle["record"]
    compounds = bundle["compounds"]
    pairs: List[Dict[str, Any]] = []
    for c in compounds:
        val = _parse_target_number(c.get("target_value", ""))
        if val is None:
            continue
        pairs.append(
            {
                "canonical_smiles": c["canonical_smiles"],
                "target": val,
                "name": c["name"],
            }
        )
        if len(pairs) >= max_rows:
            break
    if len(pairs) < 6:
        raise ValueError(
            f"Dataset '{rec['name']}' has fewer than 6 numeric/binary target values ({len(pairs)} found)."
        )
    return rec, pairs


def delete_custom_dataset(conn: sqlite3.Connection, dataset_id: int) -> bool:
    row = conn.execute(
        "SELECT id, slug, storage_dir FROM mollab_custom_datasets WHERE id = ?",
        (int(dataset_id),),
    ).fetchone()
    if not row:
        return False
    ds_dir = Path(str(row["storage_dir"])) if row["storage_dir"] else (_custom_datasets_root() / str(row["slug"]))
    cur = conn.execute("DELETE FROM mollab_custom_datasets WHERE id = ?", (int(dataset_id),))
    conn.commit()
    with _DATASET_LOCK:
        for k in [key for key in _DATASET_CACHE if key[0] == int(dataset_id)]:
            _DATASET_CACHE.pop(k, None)
        for k in [key for key in _STUDENT_PROJ_CACHE if key[0] == str(row["slug"])]:
            _STUDENT_PROJ_CACHE.pop(k, None)
    if ds_dir.exists() and _custom_datasets_root() in ds_dir.parents:
        shutil.rmtree(ds_dir, ignore_errors=True)
    return cur.rowcount > 0
