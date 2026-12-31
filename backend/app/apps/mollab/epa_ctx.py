"""US EPA CompTox / CTX API client, ECOTOX SMILES backfill, and cached 5-pillar enrichment.

Security: CTX_API_KEY is read from the environment (or repo-root .env fallback) and is
never logged, printed, cached, or included in API payloads.
"""

from __future__ import annotations

import json
import math
import os
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .chem import morgan_fp_bytes, standardize_smiles
from .db import load_cache, save_cache

EPA_CTX_BASE_URL = os.environ.get("EPA_CTX_BASE_URL", "https://comptox.epa.gov/ctx-api").rstrip("/")
EPA_CTX_CACHE_TTL_SECONDS = 2592000  # 30 days
EPA_CTX_NOT_FOUND_TTL_SECONDS = 86400  # 24 hours
EPA_CTX_USER_AGENT = "MolLab/2.14 (https://mollab.org)"

_REPO_ROOT = Path(__file__).resolve().parents[4]

_ENDOCRINE_PATTERNS: Tuple[Tuple[str, str], ...] = (
    ("ER", "Estrogen Receptor (ER)"),
    ("ESR1", "Estrogen Receptor alpha (ESR1)"),
    ("ESR2", "Estrogen Receptor beta (ESR2)"),
    ("AR_", "Androgen Receptor (AR)"),
    ("AR ", "Androgen Receptor (AR)"),
    ("TR_", "Thyroid Receptor (TR)"),
    ("THRB", "Thyroid Receptor beta (THRB)"),
    ("THRA", "Thyroid Receptor alpha (THRA)"),
    ("PPAR", "PPAR Nuclear Receptor"),
    ("AHR", "Aryl Hydrocarbon Receptor (AhR)"),
    ("AROMATASE", "Aromatase (CYP19A1)"),
    ("CYP19", "Aromatase (CYP19A1)"),
    ("PXR", "Pregnane X Receptor (PXR)"),
    ("NR1I2", "Pregnane X Receptor (PXR)"),
    ("CAR_", "Constitutive Androstane Receptor (CAR)"),
    ("FXR", "Farnesoid X Receptor (FXR)"),
    ("NR1H4", "Farnesoid X Receptor (FXR)"),
    ("RARA", "Retinoic Acid Receptor (RAR)"),
)

_TOXVAL_PRIORITY_TYPES: Tuple[str, ...] = (
    "RfD",
    "ADI",
    "ARfD",
    "RfC",
    "MRL",
    "NOAEL",
    "LOAEL",
    "BMDL",
    "LD50",
    "LC50",
    "NOEC",
    "LOEC",
    "EC50",
    "NOEL",
    "LOEL",
)

_OPERA_PRIORITY_KEYWORDS: Tuple[str, ...] = (
    "octanol/water",
    "logp",
    "logkow",
    "water solubility",
    "melting point",
    "boiling point",
    "vapor pressure",
    "henry",
    "koc",
    "soil adsorption",
    "bioconcentration",
    "bcf",
    "biodeg",
    "half-life",
    "pka",
    "logd",
    "koA",
    "koa",
    "fathead minnow",
    "ames mutagenicity",
    "developmental toxicity",
    "rat ld50",
)


def _comptox_url(dtxsid: str) -> Optional[str]:
    clean = (dtxsid or "").strip()
    return f"https://comptox.epa.gov/dashboard/chemical/details/{clean}" if clean else None


def _genra_url(dtxsid: str) -> Optional[str]:
    clean = (dtxsid or "").strip()
    return f"https://comptox.epa.gov/genra/?chem_id={clean}" if clean else None


def get_ctx_api_key() -> Optional[str]:
    """Read CTX_API_KEY from env or repo-root .env without logging its value."""
    val = (os.environ.get("CTX_API_KEY") or "").strip()
    if val:
        return val
    env_path = _REPO_ROOT / ".env"
    if not env_path.exists():
        return None
    try:
        raw_lines = env_path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return None
    for line in raw_lines:
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        if k.strip() == "CTX_API_KEY":
            cleaned = v.strip().strip('"').strip("'")
            return cleaned or None
    return None


def _ctx_request(
    path: str,
    method: str = "GET",
    json_body: Any = None,
    timeout: float = 20.0,
) -> Any:
    api_key = get_ctx_api_key()
    if not api_key:
        raise RuntimeError("CTX_API_KEY is not configured in the environment or .env file.")
    url = f"{EPA_CTX_BASE_URL}{path}"
    data: Optional[bytes] = None
    headers = {
        "x-api-key": api_key,
        "accept": "application/json",
        "User-Agent": EPA_CTX_USER_AGENT,
    }
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        headers["content-type"] = "application/json"

    for attempt in range(2):
        req = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace").strip()
                if not raw:
                    return None
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            if exc.code in (400, 404):
                return None
            if exc.code in (401, 403):
                raise RuntimeError(
                    f"EPA CTX API rejected authentication (HTTP {exc.code}). Verify CTX_API_KEY in .env."
                ) from exc
            if exc.code in (429, 502, 503, 504) and attempt == 0:
                time.sleep(1.0)
                continue
            raise RuntimeError(f"EPA CTX API request failed (HTTP {exc.code}) for {path}.") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            if attempt == 0:
                time.sleep(0.8)
                continue
            raise RuntimeError(f"EPA CTX API network error for {path}: {exc}") from exc
    return None


def get_epa_ctx_status(conn: sqlite3.Connection) -> Dict[str, Any]:
    """Return EPA CTX configuration state and ECOTOX SMILES coverage metrics."""
    ecotox_total = 0
    ecotox_with_dtxsid = 0
    ecotox_smiles_linked = 0
    ecotox_missing_smiles = 0
    cached_profiles = 0
    try:
        ecotox_total = int(conn.execute("SELECT COUNT(*) FROM mollab_ecotox").fetchone()[0])
        ecotox_with_dtxsid = int(
            conn.execute(
                "SELECT COUNT(*) FROM mollab_ecotox WHERE dtxsid IS NOT NULL AND dtxsid != ''"
            ).fetchone()[0]
        )
        ecotox_smiles_linked = int(
            conn.execute(
                "SELECT COUNT(*) FROM mollab_ecotox "
                "WHERE canonical_smiles IS NOT NULL AND canonical_smiles != '' AND morgan_fp IS NOT NULL"
            ).fetchone()[0]
        )
        ecotox_missing_smiles = int(
            conn.execute(
                "SELECT COUNT(*) FROM mollab_ecotox "
                "WHERE dtxsid IS NOT NULL AND dtxsid != '' "
                "AND (canonical_smiles IS NULL OR canonical_smiles = '' OR morgan_fp IS NULL)"
            ).fetchone()[0]
        )
    except sqlite3.Error:
        pass
    try:
        cached_profiles = int(
            conn.execute("SELECT COUNT(*) FROM mollab_cache WHERE cache_key LIKE 'epa_ctx:%'").fetchone()[0]
        )
    except sqlite3.Error:
        pass
    return {
        "configured": bool(get_ctx_api_key()),
        "base_url": EPA_CTX_BASE_URL,
        "ecotox_total": ecotox_total,
        "ecotox_with_dtxsid": ecotox_with_dtxsid,
        "ecotox_smiles_linked": ecotox_smiles_linked,
        "ecotox_missing_smiles": ecotox_missing_smiles,
        "cached_profiles": cached_profiles,
    }


def backfill_ecotox_structures_via_ctx(
    conn: sqlite3.Connection,
    batch_size: int = 200,
    max_batches: int = 0,
    progress_cb: Optional[Callable[[int, int, int], None]] = None,
) -> Dict[str, Any]:
    """Batch-resolve missing SMILES/InChIKey/Morgan FPs for mollab_ecotox rows with DTXSIDs."""
    t0 = time.time()
    if not get_ctx_api_key():
        return {
            "configured": False,
            "queried_dtxsids": 0,
            "resolved_smiles": 0,
            "updated_rows": 0,
            "skipped_unparseable": 0,
            "structure_linked_total": 0,
            "remaining_missing": 0,
            "elapsed_s": 0.0,
            "message": "CTX_API_KEY is not configured in /home/david/mollab/.env.",
        }

    rows = conn.execute(
        """
        SELECT id, dtxsid FROM mollab_ecotox
        WHERE dtxsid IS NOT NULL AND dtxsid != ''
          AND (canonical_smiles IS NULL OR canonical_smiles = '' OR morgan_fp IS NULL)
        """
    ).fetchall()

    dtx_to_ids: Dict[str, List[int]] = {}
    for r in rows:
        dtx = str(r["dtxsid"] or "").strip()
        if not dtx:
            continue
        dtx_to_ids.setdefault(dtx, []).append(int(r["id"]))

    unique_dtxs = sorted(dtx_to_ids.keys())
    eff_batch = max(1, min(200, int(batch_size or 200)))
    chunks = [unique_dtxs[i : i + eff_batch] for i in range(0, len(unique_dtxs), eff_batch)]
    if max_batches and max_batches > 0:
        chunks = chunks[: int(max_batches)]

    queried = 0
    resolved = 0
    updated_rows = 0
    skipped = 0

    for idx, chunk in enumerate(chunks, start=1):
        queried += len(chunk)
        data = _ctx_request("/chemical/detail/search/by-dtxsid/", method="POST", json_body=chunk, timeout=30.0)
        updates: List[Tuple[str, str, bytes, int]] = []
        if isinstance(data, list):
            for rec in data:
                if not isinstance(rec, dict):
                    continue
                dtx = str(rec.get("dtxsid") or "").strip()
                raw_smi = str(rec.get("qsarReadySmiles") or rec.get("smiles") or "").strip()
                if not dtx or not raw_smi:
                    continue
                target_ids = dtx_to_ids.get(dtx) or []
                if not target_ids:
                    continue
                # Try qsarReadySmiles first, then raw smiles
                mol = None
                canon = ""
                ik = ""
                for cand_smi in (
                    str(rec.get("smiles") or "").strip(),
                    str(rec.get("qsarReadySmiles") or "").strip(),
                ):
                    if not cand_smi:
                        continue
                    try:
                        mol, canon, ik, _ = standardize_smiles(cand_smi)
                        if mol is not None and canon:
                            break
                    except Exception:
                        mol = None
                if mol is None or not canon:
                    skipped += 1
                    continue
                try:
                    fp_b = morgan_fp_bytes(mol)
                except Exception:
                    skipped += 1
                    continue
                resolved += 1
                for row_id in target_ids:
                    updates.append((canon, ik, fp_b, row_id))

        if updates:
            conn.executemany(
                "UPDATE mollab_ecotox SET canonical_smiles = ?, inchikey = ?, morgan_fp = ? WHERE id = ?",
                updates,
            )
            updated_rows += len(updates)
        if idx % 5 == 0 or idx == len(chunks):
            conn.commit()
        if progress_cb is not None:
            progress_cb(idx, len(chunks), updated_rows)

    linked_total = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_ecotox "
            "WHERE canonical_smiles IS NOT NULL AND canonical_smiles != '' AND morgan_fp IS NOT NULL"
        ).fetchone()[0]
    )
    remaining_missing = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_ecotox "
            "WHERE dtxsid IS NOT NULL AND dtxsid != '' "
            "AND (canonical_smiles IS NULL OR canonical_smiles = '' OR morgan_fp IS NULL)"
        ).fetchone()[0]
    )

    now = datetime.now(timezone.utc).isoformat()
    sync_r = conn.execute(
        "SELECT metadata_json FROM mollab_dataset_syncs WHERE dataset_key = 'epa_ecotox'"
    ).fetchone()
    if sync_r:
        try:
            meta = json.loads(sync_r["metadata_json"] or "{}")
        except Exception:
            meta = {}
        meta["structure_linked_count"] = linked_total
        meta["ctx_backfilled_at"] = now
        meta["ctx_backfilled_added"] = updated_rows
        conn.execute(
            "UPDATE mollab_dataset_syncs SET metadata_json = ? WHERE dataset_key = 'epa_ecotox'",
            (json.dumps(meta),),
        )
    conn.commit()

    # Invalidate hazard_datasets in-memory ECOTOX index cache
    try:
        from .hazard_datasets import _invalidate_cache_for_db, _resolve_db_key

        _invalidate_cache_for_db(_resolve_db_key(conn))
    except Exception:
        pass

    elapsed_s = round(time.time() - t0, 2)
    msg = (
        f"Backfilled {updated_rows:,} EPA ECOTOX rows from {queried:,} DTXSIDs in {elapsed_s:.1f}s "
        f"(total SMILES-linked: {linked_total:,}, remaining without structure: {remaining_missing:,})."
    )
    return {
        "configured": True,
        "queried_dtxsids": queried,
        "resolved_smiles": resolved,
        "updated_rows": updated_rows,
        "skipped_unparseable": skipped,
        "structure_linked_total": linked_total,
        "remaining_missing": remaining_missing,
        "elapsed_s": elapsed_s,
        "message": msg,
    }


def _safe_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        f = float(val)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _resolve_dtxsid(
    conn: sqlite3.Connection,
    canon: str,
    inchikey: str,
    explicit_dtxsid: Optional[str] = None,
) -> Tuple[Optional[str], str]:
    clean_exp = (explicit_dtxsid or "").strip()
    if clean_exp.upper().startswith("DTXSID"):
        return clean_exp.upper(), "provided"

    # 1. Local mollab_ecotox exact match
    try:
        row = conn.execute(
            """
            SELECT dtxsid FROM mollab_ecotox
            WHERE dtxsid IS NOT NULL AND dtxsid != ''
              AND (canonical_smiles = ? OR (inchikey != '' AND inchikey = ?))
            ORDER BY study_count DESC LIMIT 1
            """,
            (canon, inchikey),
        ).fetchone()
        if row and str(row["dtxsid"] or "").strip():
            return str(row["dtxsid"]).strip().upper(), "local_ecotox"
    except sqlite3.Error:
        pass

    # 2. CTX exact search by InChIKey
    if inchikey:
        enc = urllib.parse.quote(inchikey, safe="")
        hits = _ctx_request(f"/chemical/search/equal/{enc}")
        if isinstance(hits, list):
            for h in hits:
                if isinstance(h, dict) and str(h.get("dtxsid") or "").strip():
                    return str(h["dtxsid"]).strip().upper(), "ctx_inchikey"

    # 3. Local CASRN fallback -> CTX search
    cas_candidates: List[str] = []
    for tbl in ("mollab_efsa_hazards", "mollab_apistox"):
        try:
            r = conn.execute(
                f"SELECT cas FROM {tbl} WHERE cas != '' AND (canonical_smiles = ? OR (inchikey != '' AND inchikey = ?)) LIMIT 1",
                (canon, inchikey),
            ).fetchone()
            if r and str(r["cas"] or "").strip():
                cas_candidates.append(str(r["cas"]).strip())
        except sqlite3.Error:
            pass
    for cas in cas_candidates:
        enc = urllib.parse.quote(cas, safe="")
        hits = _ctx_request(f"/chemical/search/equal/{enc}")
        if isinstance(hits, list):
            for h in hits:
                if isinstance(h, dict) and str(h.get("dtxsid") or "").strip():
                    return str(h["dtxsid"]).strip().upper(), "ctx_cas"

    return None, "unresolved"


def _detect_endocrine_flags(assays: List[Dict[str, Any]]) -> List[str]:
    flags: List[str] = []
    seen: set[str] = set()
    for a in assays:
        blob = " ".join(
            [
                str(a.get("assay_name") or ""),
                str(a.get("target_family") or ""),
                str(a.get("bio_process") or ""),
                str(a.get("gene_symbol") or ""),
            ]
        ).upper()
        for pat, label in _ENDOCRINE_PATTERNS:
            if pat in blob and label not in seen:
                seen.add(label)
                flags.append(label)
    return flags


def _extract_gene_symbol(gene_field: Any) -> str:
    if isinstance(gene_field, str):
        return gene_field.strip()
    if isinstance(gene_field, dict):
        return str(gene_field.get("geneSymbol") or gene_field.get("symbol") or "").strip()
    if isinstance(gene_field, list):
        syms = []
        for g in gene_field[:3]:
            if isinstance(g, dict):
                s = str(g.get("geneSymbol") or g.get("symbol") or "").strip()
                if s:
                    syms.append(s)
            elif isinstance(g, str) and g.strip():
                syms.append(g.strip())
        return ", ".join(syms)
    return ""


def _curate_toxval(rows: List[Dict[str, Any]], max_items: int = 15) -> List[Dict[str, Any]]:
    priority_map = {t.lower(): i for i, t in enumerate(_TOXVAL_PRIORITY_TYPES)}
    scored: List[Tuple[int, float, int, Dict[str, Any]]] = []
    seen_keys: set[Tuple[str, str, str, str]] = set()
    for r in rows:
        if not isinstance(r, dict):
            continue
        num = _safe_float(r.get("toxvalNumeric"))
        if num is None or num <= 0:
            continue
        t_type = str(r.get("toxvalType") or "").strip()
        if not t_type:
            continue
        units = str(r.get("toxvalUnits") or "").strip()
        route = str(r.get("exposureRoute") or "").strip()
        species = str(r.get("speciesCommon") or "").strip()
        dedup = (t_type.lower(), f"{num:.4g}", units.lower(), species.lower())
        if dedup in seen_keys:
            continue
        seen_keys.add(dedup)
        prio = priority_map.get(t_type.lower(), 99)
        yr = 0
        try:
            yr = int(r.get("year") or 0)
        except (TypeError, ValueError):
            yr = 0
        item = {
            "toxval_type": t_type,
            "super_category": str(r.get("toxvalTypeSuperCategory") or "").strip(),
            "value": num,
            "units": units,
            "route": route if route != "-" else "",
            "species": species if species != "-" else "",
            "human_eco": str(r.get("humanEco") or "").strip(),
            "source": str(r.get("source") or "").strip(),
            "year": yr or None,
        }
        scored.append((prio, -yr, num, item))
    scored.sort(key=lambda x: (x[0], x[1], x[2]))
    return [x[3] for x in scored[:max_items]]


def _curate_regulatory_lists(
    raw_lists: List[Dict[str, Any]], max_items: int = 15
) -> Tuple[List[Dict[str, Any]], bool, bool, bool, bool]:
    pfas = False
    edsp = False
    fifra = False
    tsca = False
    priority_rows: List[Tuple[int, Dict[str, Any]]] = []
    for rec in raw_lists:
        if not isinstance(rec, dict):
            continue
        lname = str(rec.get("listName") or "").strip()
        label = str(rec.get("label") or lname).strip()
        ltype = str(rec.get("type") or "").strip()
        desc = str(rec.get("shortDescription") or "").strip()
        blob = f"{lname} {label} {desc}".upper()
        prio = 10
        if "PFAS" in blob:
            pfas = True
            prio = min(prio, 0)
        if "EDSP" in blob or "ENDOCRINE" in blob:
            edsp = True
            prio = min(prio, 1)
        if "FIFRA" in blob or "PESTICIDE" in blob or "OPP" in lname.upper():
            fifra = True
            prio = min(prio, 2)
        if "TSCA" in blob:
            tsca = True
            prio = min(prio, 3)
        if any(k in blob for k in ("IRIS", "TOXCAST", "TOX21", "ECHA", "REACH", "IARC", "PROP 65", "CANDIDATE")):
            prio = min(prio, 4)
        priority_rows.append(
            (
                prio,
                {
                    "list_name": lname,
                    "label": label,
                    "type": ltype,
                    "short_description": desc,
                },
            )
        )
    priority_rows.sort(key=lambda x: (x[0], x[1]["label"].lower()))
    return [x[1] for x in priority_rows[:max_items]], pfas, edsp, fifra, tsca


def _curate_opera_properties(raw_props: List[Dict[str, Any]], max_items: int = 14) -> List[Dict[str, Any]]:
    chosen: List[Tuple[int, Dict[str, Any]]] = []
    seen: set[str] = set()
    for rec in raw_props:
        if not isinstance(rec, dict):
            continue
        pname = str(rec.get("propName") or "").strip()
        model = str(rec.get("modelName") or "").strip()
        val = _safe_float(rec.get("propValue"))
        if not pname or val is None:
            continue
        # Prefer OPERA / TEST models and avoid duplicate propName entries
        key = pname.lower()
        is_opera = "opera" in model.lower()
        is_test = "test" in model.lower()
        if key in seen and not is_opera:
            continue
        low_name = key
        prio = 20
        for idx, kw in enumerate(_OPERA_PRIORITY_KEYWORDS):
            if kw.lower() in low_name:
                prio = idx
                break
        if is_opera:
            prio -= 5
        elif not is_test:
            prio += 6
        if key in seen:
            chosen = [c for c in chosen if c[1]["prop_name"].lower() != key]
        seen.add(key)
        chosen.append(
            (
                prio,
                {
                    "prop_name": pname,
                    "value": round(val, 4) if abs(val) >= 0.001 or val == 0 else val,
                    "units": str(rec.get("propUnit") or "").strip(),
                    "model_name": model,
                    "category": str(rec.get("propCategory") or "").strip(),
                },
            )
        )
    chosen.sort(key=lambda x: (x[0], x[1]["prop_name"].lower()))
    return [x[1] for x in chosen[:max_items]]


def fetch_epa_ctx_profile(
    conn: sqlite3.Connection,
    smiles: str,
    dtxsid: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Fetch (or restore from SQLite cache) the 5-pillar EPA CompTox / CTX profile."""
    _, canon, inchikey, _ = standardize_smiles(smiles)
    cache_key = f"epa_ctx:v1:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=EPA_CTX_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("canonical_smiles"):
            return {**cached, "cached": True}

    now = datetime.now(timezone.utc).isoformat()
    if not get_ctx_api_key():
        return {
            "configured": False,
            "found": False,
            "canonical_smiles": canon,
            "inchikey": inchikey,
            "dtxsid": (dtxsid or "").strip() or None,
            "overall_signal": "Not Configured",
            "plain_summary": "EPA CompTox / CTX API key is not configured yet. Add CTX_API_KEY to /home/david/mollab/.env to enable live ToxCast, ToxValDB, Cancer/Genetox, and regulatory list lookups.",
            "chemist_detail": "Missing CTX_API_KEY environment variable (comptox.epa.gov/ctx-api).",
            "cached": False,
            "fetched_at": now,
            "error": "CTX_API_KEY is not configured in /home/david/mollab/.env.",
            "warnings": [],
        }

    warnings: List[str] = []
    try:
        resolved_dtxsid, resolve_source = _resolve_dtxsid(conn, canon, inchikey, dtxsid)
    except RuntimeError as exc:
        return {
            "configured": True,
            "found": False,
            "canonical_smiles": canon,
            "inchikey": inchikey,
            "dtxsid": (dtxsid or "").strip() or None,
            "overall_signal": "Unavailable",
            "plain_summary": "Could not reach the EPA CompTox API right now. Try again shortly.",
            "chemist_detail": str(exc),
            "cached": False,
            "fetched_at": now,
            "error": str(exc),
            "warnings": [],
        }

    if not resolved_dtxsid:
        not_found_payload: Dict[str, Any] = {
            "configured": True,
            "found": False,
            "canonical_smiles": canon,
            "inchikey": inchikey,
            "dtxsid": None,
            "resolve_source": resolve_source,
            "overall_signal": "Not Listed",
            "plain_summary": "No matching EPA CompTox DSSTox record (DTXSID) was found for this structure or InChIKey.",
            "chemist_detail": f"Exact InChIKey ({inchikey or '—'}) and local CASRN lookup returned no DTXSID on comptox.epa.gov/ctx-api.",
            "cached": False,
            "fetched_at": now,
            "error": None,
            "warnings": [],
            "toxcast_hits": [],
            "endocrine_flags": [],
            "toxval_items": [],
            "cancer_calls": [],
            "regulatory_lists": [],
            "opera_properties": [],
            "functional_uses": [],
        }
        save_cache(conn, cache_key, not_found_payload)
        return not_found_payload

    # Pillar 1: Chemical Detail
    detail: Dict[str, Any] = {}
    try:
        raw_det = _ctx_request(f"/chemical/detail/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_det, dict):
            detail = raw_det
    except RuntimeError as exc:
        warnings.append(f"Chemical detail: {exc}")

    # Pillar 2: ToxCast / Tox21 Bioactivity
    active_mc = detail.get("activeAssays")
    total_mc = detail.get("totalAssays")
    active_sc: Optional[int] = None
    total_sc: Optional[int] = None
    cytotox_median_um: Optional[float] = None
    cytotox_lower_um: Optional[float] = None
    toxcast_hits: List[Dict[str, Any]] = []
    try:
        raw_sum = _ctx_request(f"/bioactivity/data/summary/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_sum, list) and raw_sum and isinstance(raw_sum[0], dict):
            s0 = raw_sum[0]
            if s0.get("activeMc") is not None:
                active_mc = int(s0["activeMc"])
            if s0.get("totalMc") is not None:
                total_mc = int(s0["totalMc"])
            if s0.get("activeSc") is not None:
                active_sc = int(s0["activeSc"])
            if s0.get("totalSc") is not None:
                total_sc = int(s0["totalSc"])
            cytotox_median_um = _safe_float(s0.get("cytotoxMedianUm"))
            cytotox_lower_um = _safe_float(s0.get("cytotoxLowerUm"))
    except RuntimeError as exc:
        warnings.append(f"ToxCast summary: {exc}")

    try:
        raw_bio = _ctx_request(f"/bioactivity/data/search/by-dtxsid/{resolved_dtxsid}", timeout=25.0)
        if isinstance(raw_bio, list) and raw_bio:
            active_rows: List[Tuple[float, int, float, float]] = []
            seen_aeids: set[int] = set()
            for b in raw_bio:
                if not isinstance(b, dict):
                    continue
                hitc = _safe_float(b.get("hitc"))
                if hitc is None:
                    mc5 = b.get("mc5Param") or {}
                    hitc = _safe_float(mc5.get("hitcall")) if isinstance(mc5, dict) else None
                if hitc is None or hitc < 0.9:
                    continue
                aeid_raw = b.get("aeid")
                try:
                    aeid = int(aeid_raw)
                except (TypeError, ValueError):
                    continue
                if aeid in seen_aeids:
                    continue
                mc5 = b.get("mc5Param") if isinstance(b.get("mc5Param"), dict) else {}
                ac50 = _safe_float(mc5.get("ac50"))
                top_over = _safe_float(mc5.get("top_over_cutoff")) or 0.0
                sort_ac50 = ac50 if (ac50 is not None and ac50 > 0) else 1e9
                seen_aeids.add(aeid)
                active_rows.append((sort_ac50, aeid, hitc, top_over))
            active_rows.sort(key=lambda x: (x[0], -x[2]))
            top_active = active_rows[:25]
            assay_meta_map: Dict[int, Dict[str, Any]] = {}
            if top_active:
                aeid_list = [x[1] for x in top_active]
                raw_assays = _ctx_request("/bioactivity/assay/search/by-aeid/", method="POST", json_body=aeid_list)
                if isinstance(raw_assays, list):
                    for am in raw_assays:
                        if isinstance(am, dict) and am.get("aeid") is not None:
                            assay_meta_map[int(am["aeid"])] = am
            for sort_ac50, aeid, hitc, top_over in top_active[:15]:
                am = assay_meta_map.get(aeid) or {}
                toxcast_hits.append(
                    {
                        "aeid": aeid,
                        "assay_name": str(
                            am.get("assayComponentEndpointName") or am.get("assayName") or f"AEID {aeid}"
                        ),
                        "target_family": str(am.get("intendedTargetFamily") or "").strip(),
                        "bio_process": str(am.get("biologicalProcessTarget") or "").strip(),
                        "source": str(am.get("assaySourceName") or "").strip(),
                        "gene_symbol": _extract_gene_symbol(am.get("gene")),
                        "ac50_um": round(sort_ac50, 4) if sort_ac50 < 1e8 else None,
                        "hitc": round(hitc, 3),
                        "top_over_cutoff": round(top_over, 2) if top_over else None,
                    }
                )
    except RuntimeError as exc:
        warnings.append(f"ToxCast assays: {exc}")

    endocrine_flags = _detect_endocrine_flags(toxcast_hits)
    hit_rate_pct: Optional[float] = None
    if isinstance(active_mc, int) and isinstance(total_mc, int) and total_mc > 0:
        hit_rate_pct = round(100.0 * active_mc / total_mc, 1)

    # Pillar 3: ToxValDB & ToxRefDB
    toxval_total_records = 0
    toxval_items: List[Dict[str, Any]] = []
    toxref_study_count = 0
    try:
        raw_tv = _ctx_request(f"/hazard/toxval/search/by-dtxsid/{resolved_dtxsid}", timeout=25.0)
        if isinstance(raw_tv, list):
            toxval_total_records = len(raw_tv)
            toxval_items = _curate_toxval(raw_tv, max_items=15)
    except RuntimeError as exc:
        warnings.append(f"ToxValDB: {exc}")

    try:
        raw_tr = _ctx_request(f"/hazard/toxref/summary/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_tr, list):
            toxref_study_count = len(raw_tr)
    except RuntimeError as exc:
        warnings.append(f"ToxRefDB: {exc}")

    # Pillar 4: Cancer & Genetox
    cancer_calls: List[Dict[str, Any]] = []
    try:
        raw_c = _ctx_request(f"/hazard/cancer-summary/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_c, list):
            for c in raw_c[:10]:
                if isinstance(c, dict) and str(c.get("cancerCall") or "").strip():
                    cancer_calls.append(
                        {
                            "source": str(c.get("source") or "").strip(),
                            "exposure_route": str(c.get("exposureRoute") or "").replace("-", "").strip(),
                            "cancer_call": str(c.get("cancerCall") or "").strip(),
                            "url": str(c.get("url") or "").strip() or None,
                        }
                    )
    except RuntimeError as exc:
        warnings.append(f"Cancer summary: {exc}")

    genetox: Optional[Dict[str, Any]] = None
    try:
        raw_g = _ctx_request(f"/hazard/genetox/summary/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_g, list) and raw_g and isinstance(raw_g[0], dict):
            g0 = raw_g[0]
            genetox = {
                "genetox_call": str(g0.get("genetoxCall") or "").strip(),
                "ames": str(g0.get("ames") or "").strip(),
                "micronucleus": str(g0.get("micronucleus") or "").strip(),
                "reports_positive": int(g0.get("reportsPositive") or 0),
                "reports_negative": int(g0.get("reportsNegative") or 0),
                "reports_other": int(g0.get("reportsOther") or 0),
            }
    except RuntimeError as exc:
        warnings.append(f"Genetox summary: {exc}")

    # Pillar 5: Regulatory Lists, OPERA Properties & Functional Uses
    reg_lists_total = 0
    reg_lists: List[Dict[str, Any]] = []
    pfas_flag = edsp_flag = fifra_flag = tsca_flag = False
    try:
        raw_lists = _ctx_request(f"/chemical/list/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_lists, list):
            reg_lists_total = len(raw_lists)
            reg_lists, pfas_flag, edsp_flag, fifra_flag, tsca_flag = _curate_regulatory_lists(raw_lists, max_items=15)
    except RuntimeError as exc:
        warnings.append(f"Regulatory lists: {exc}")

    opera_properties: List[Dict[str, Any]] = []
    try:
        raw_props = _ctx_request(f"/chemical/property/predicted/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_props, list):
            opera_properties = _curate_opera_properties(raw_props, max_items=14)
    except RuntimeError as exc:
        warnings.append(f"OPERA properties: {exc}")

    functional_uses: List[str] = []
    try:
        raw_fu = _ctx_request(f"/exposure/functional-use/search/by-dtxsid/{resolved_dtxsid}")
        if isinstance(raw_fu, list):
            seen_fu: set[str] = set()
            for f_item in raw_fu:
                if not isinstance(f_item, dict):
                    continue
                val = str(f_item.get("functioncategory") or f_item.get("reportedfunction") or "").strip()
                if val and val.lower() not in seen_fu:
                    seen_fu.add(val.lower())
                    functional_uses.append(val)
                if len(functional_uses) >= 8:
                    break
    except RuntimeError as exc:
        warnings.append(f"Functional uses: {exc}")

    # Overall Risk Signal + Dual-Audience Narrative
    cancer_blob = " ".join(c["cancer_call"].lower() for c in cancer_calls)
    high_cancer = any(
        k in cancer_blob
        for k in ("likely to be carcinogenic", "known human carcinogen", "group a", "group b", "group 1", "group 2a")
    )
    genetox_pos = bool(
        genetox and (
            genetox["genetox_call"].lower() == "positive"
            or genetox["ames"].lower() == "positive"
        )
    )
    high_hit_rate = hit_rate_pct is not None and hit_rate_pct >= 12.0
    mod_hit_rate = hit_rate_pct is not None and hit_rate_pct >= 4.0

    if high_cancer or genetox_pos or pfas_flag or high_hit_rate:
        overall_signal = "High Concern"
    elif endocrine_flags or mod_hit_rate or edsp_flag or (genetox and genetox["reports_positive"] > 0):
        overall_signal = "Watch"
    else:
        overall_signal = "Baseline"

    pref_name = str(detail.get("preferredName") or resolved_dtxsid).strip()
    casrn = str(detail.get("casrn") or "").strip()
    plain_parts = [f"EPA CompTox matches this structure to {pref_name} ({resolved_dtxsid})."]
    if isinstance(active_mc, int) and isinstance(total_mc, int) and total_mc > 0:
        plain_parts.append(
            f"In ToxCast lab screening it triggered {active_mc} of {total_mc} multi-concentration assays ({hit_rate_pct}%)."
        )
    if pfas_flag:
        plain_parts.append("Flagged on EPA PFAS chemical lists.")
    if endocrine_flags:
        plain_parts.append(f"Active endocrine-related hits observed ({', '.join(endocrine_flags[:3])}).")
    if cancer_calls:
        plain_parts.append(f"Cancer call: {cancer_calls[0]['cancer_call']}.")
    if genetox and genetox.get("genetox_call"):
        plain_parts.append(
            f"Genotoxicity call: {genetox['genetox_call']} ({genetox['reports_positive']} pos / {genetox['reports_negative']} neg reports)."
        )
    if toxval_total_records > 0:
        plain_parts.append(f"Backed by {toxval_total_records:,} ToxValDB toxicity records and {toxref_study_count} ToxRefDB studies.")

    chemist_detail = (
        f"DSSTox {resolved_dtxsid} (resolved via {resolve_source}"
        f"{f', CAS {casrn}' if casrn else ''}). "
        f"ToxCast MC: {active_mc if active_mc is not None else '—'}/{total_mc if total_mc is not None else '—'} "
        f"({hit_rate_pct if hit_rate_pct is not None else '—'}%), "
        f"SC: {active_sc if active_sc is not None else '—'}/{total_sc if total_sc is not None else '—'}, "
        f"cytotox median: {f'{cytotox_median_um:.1f} µM' if cytotox_median_um is not None else '—'}. "
        f"ToxValDB={toxval_total_records}, ToxRefDB={toxref_study_count}, Lists={reg_lists_total} "
        f"(PFAS={pfas_flag}, EDSP={edsp_flag}, FIFRA={fifra_flag}, TSCA={tsca_flag}), "
        f"OPERA props={len(opera_properties)}."
    )

    payload: Dict[str, Any] = {
        "configured": True,
        "found": True,
        "canonical_smiles": canon,
        "inchikey": str(detail.get("inchikey") or inchikey or "").strip(),
        "dtxsid": resolved_dtxsid,
        "dtxcid": str(detail.get("dtxcid") or "").strip() or None,
        "preferred_name": pref_name,
        "casrn": casrn or None,
        "mol_formula": str(detail.get("molFormula") or "").strip() or None,
        "resolve_source": resolve_source,
        "comptox_url": _comptox_url(resolved_dtxsid),
        "genra_url": _genra_url(resolved_dtxsid),
        "overall_signal": overall_signal,
        "plain_summary": " ".join(plain_parts),
        "chemist_detail": chemist_detail,
        "active_mc": active_mc,
        "total_mc": total_mc,
        "active_sc": active_sc,
        "total_sc": total_sc,
        "hit_rate_pct": hit_rate_pct,
        "cytotox_median_um": round(cytotox_median_um, 2) if cytotox_median_um is not None else None,
        "cytotox_lower_um": round(cytotox_lower_um, 2) if cytotox_lower_um is not None else None,
        "toxcast_hits": toxcast_hits,
        "endocrine_flags": endocrine_flags,
        "toxval_total_records": toxval_total_records,
        "toxref_study_count": toxref_study_count,
        "toxval_items": toxval_items,
        "cancer_calls": cancer_calls,
        "genetox": genetox,
        "regulatory_lists_total": reg_lists_total,
        "pfas_list_flag": pfas_flag,
        "edsp_list_flag": edsp_flag,
        "fifra_list_flag": fifra_flag,
        "tsca_list_flag": tsca_flag,
        "regulatory_lists": reg_lists,
        "opera_properties": opera_properties,
        "functional_uses": functional_uses,
        "warnings": warnings,
        "fetched_at": now,
        "cached": False,
        "error": None,
    }
    save_cache(conn, cache_key, payload)
    return payload


def enrich_discovery_hits_with_ctx(
    conn: sqlite3.Connection,
    hits: List[Dict[str, Any]],
    max_hits: int = 15,
) -> Dict[str, Any]:
    """Optionally enrich top-N Wide-Net Discovery hits via cached/live EPA CTX API."""
    if not get_ctx_api_key():
        return {"configured": False, "attempted": 0, "enriched": 0, "cached_hits": 0}
    cap = max(1, min(25, int(max_hits or 15)))
    attempted = 0
    enriched = 0
    cached_hits = 0
    for h in hits[:cap]:
        canon = str(h.get("canonical_smiles") or "").strip()
        if not canon:
            continue
        attempted += 1
        try:
            prof = fetch_epa_ctx_profile(conn, canon, dtxsid=h.get("dtxsid"), force=False)
        except Exception:
            continue
        if prof.get("cached"):
            cached_hits += 1
        if prof.get("found"):
            enriched += 1
            h["ctx_dtxsid"] = prof.get("dtxsid")
            h["ctx_toxcast_active"] = prof.get("active_mc")
            h["ctx_toxcast_total"] = prof.get("total_mc")
            cancer_list = prof.get("cancer_calls") or []
            h["ctx_cancer_call"] = cancer_list[0]["cancer_call"] if cancer_list else None
            gtx = prof.get("genetox") or {}
            h["ctx_genetox_call"] = gtx.get("genetox_call") or None
            h["ctx_reg_lists_count"] = prof.get("regulatory_lists_total")
            h["ctx_pfas_flag"] = bool(prof.get("pfas_list_flag"))
            h["ctx_signal"] = prof.get("overall_signal")
            if not h.get("dtxsid") and prof.get("dtxsid"):
                h["dtxsid"] = prof.get("dtxsid")
        else:
            h["ctx_signal"] = prof.get("overall_signal") or "Not Listed"
    return {
        "configured": True,
        "attempted": attempted,
        "enriched": enriched,
        "cached_hits": cached_hits,
    }
