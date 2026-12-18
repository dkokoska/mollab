"""OPSIN systematic IUPAC name parser (Local py2opsin/Java when available + OPSIN Web API + SQLite cache)."""

from __future__ import annotations

import importlib.util
import re
import shutil
import sqlite3
from typing import Any, Dict, Optional
from urllib.parse import quote

import requests

from .chem import standardize_smiles
from .db import load_cache, save_cache

OPSIN_WEB_API = "https://opsin.ch.cam.ac.uk/opsin"
OPSIN_HTTP_TIMEOUT = 8
_OPSIN_HEADERS = {
    "User-Agent": "MolLab/2.6 (Educational Sandbox; IUPAC Resolution)",
    "Accept": "application/json",
}
_OPSIN_CACHE_TTL_SECONDS = 30 * 24 * 3600

_LOCANT_HYPHEN_RE = re.compile(r"(?:^|[\s(\[])(?:\d+(?:,\d+)*|[NOS]|cis|trans|rac|rel|alpha|beta|gamma)-[A-Za-z]")
_STEREO_PREFIX_RE = re.compile(r"\((?:\d*[RSZE]|[RSZE](?:,\d*[RSZE])+)\)-", re.IGNORECASE)
_CHEM_ID_RE = re.compile(r"^(?:cid\s*\d+|chembl\d+|dtxsid\d+|\d{2,7}-\d{2}-\d|\d+)$", re.IGNORECASE)
_IUPAC_SUFFIX_OR_ROOT_RE = re.compile(
    r"(?:oic\s+acid|acetic\s+acid|propanoic|butanoic|pentanoic|hexanoic|benzoic|"
    r"amide|amine|aniline|phenol|benzene|pyridine|pyrimidine|pyrazole|triazole|"
    r"tetrazole|oxazole|thiazole|imidazole|furan|thiophene|indole|quinoline|"
    r"morpholine|piperidine|piperazine|cyclohexane|cyclopentane|naphthalene|"
    r"sulfonyl|sulfonamide|phenoxy|phenyl|benzyl|methoxy|ethoxy|chloro|fluoro|"
    r"bromo|trifluoromethyl|carboxylate|benzoate|acetate|nitrile|ketone)\b",
    re.IGNORECASE,
)


def get_opsin_status() -> Dict[str, Any]:
    """Report OPSIN local Java/py2opsin vs Web API + SQLite cache readiness."""
    java_path = shutil.which("java")
    py2opsin_installed = importlib.util.find_spec("py2opsin") is not None
    local_ready = bool(java_path and py2opsin_installed)
    return {
        "ready": True,
        "local_ready": local_ready,
        "java_available": bool(java_path),
        "py2opsin_installed": py2opsin_installed,
        "mode": "Local py2opsin (Offline)" if local_ready else "OPSIN Web API + SQLite Cache",
        "setup_command": "" if local_ready else "Install Java JRE and run: pip install py2opsin",
    }


def looks_like_systematic_iupac(query: str) -> bool:
    """Return True if query resembles a systematic IUPAC chemical name rather than a SMILES or DB ID."""
    clean = " ".join((query or "").split()).strip()
    if len(clean) < 5 or _CHEM_ID_RE.match(clean):
        return False

    # Already a valid SMILES string -> let SMILES fast path handle it
    if " " not in clean:
        try:
            standardize_smiles(clean)
            return False
        except ValueError:
            pass

    if _LOCANT_HYPHEN_RE.search(clean) or _STEREO_PREFIX_RE.search(clean):
        return True
    if " " in clean and _IUPAC_SUFFIX_OR_ROOT_RE.search(clean):
        return True
    if re.search(r"(?:di|tri|tetra|bis|tris)\([^)]+\)", clean, re.IGNORECASE):
        return True
    return False


def _build_opsin_result(
    query: str,
    raw_smi: str,
    *,
    source: str,
    inchi: Optional[str] = None,
    cached: bool = False,
) -> Dict[str, Any]:
    _, canon, inchikey, _ = standardize_smiles(raw_smi)
    out: Dict[str, Any] = {
        "query": query,
        "name": query,
        "smiles": raw_smi,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "cid": None,
        "chembl_id": None,
        "source": source,
        "cached": cached,
    }
    if inchi:
        out["inchi"] = inchi
    return out


def resolve_iupac_via_opsin(
    conn: Optional[sqlite3.Connection],
    query: str,
    *,
    allow_web: bool = True,
) -> Optional[Dict[str, Any]]:
    """Resolve a systematic IUPAC name via local py2opsin (if ready) or OPSIN Web API, with SQLite cache."""
    clean_q = " ".join((query or "").split()).strip()
    if not clean_q:
        return None

    cache_key = f"opsin:v1:{clean_q.lower()}"
    if conn is not None:
        cached = load_cache(conn, cache_key, ttl_seconds=_OPSIN_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("canonical_smiles"):
            return {**cached, "cached": True}

    status = get_opsin_status()
    if status["local_ready"]:
        try:
            from py2opsin import py2opsin  # type: ignore

            raw_smi = py2opsin(clean_q)
            if isinstance(raw_smi, str) and raw_smi.strip():
                res = _build_opsin_result(clean_q, raw_smi.strip(), source="OPSIN (Local)")
                if conn is not None:
                    save_cache(conn, cache_key, res)
                return res
        except Exception:
            pass

    if not allow_web:
        return None

    try:
        resp = requests.get(
            f"{OPSIN_WEB_API}/{quote(clean_q, safe='')}.json",
            headers=_OPSIN_HEADERS,
            timeout=OPSIN_HTTP_TIMEOUT,
        )
        if resp.status_code == 200:
            data = resp.json() or {}
            if str(data.get("status") or "").upper() == "SUCCESS":
                raw_smi = str(data.get("smiles") or "").strip()
                if raw_smi:
                    res = _build_opsin_result(
                        clean_q,
                        raw_smi,
                        source="OPSIN (Web API)",
                        inchi=str(data.get("stdinchi") or "").strip() or None,
                    )
                    if conn is not None:
                        save_cache(conn, cache_key, res)
                    return res
    except (requests.RequestException, ValueError):
        pass

    return None
