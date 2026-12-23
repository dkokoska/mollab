"""Offline Starter Deck & Surprise-Me sampler across all local MolLab SQLite & dataset pools."""

from __future__ import annotations

import gzip
from pathlib import Path
import random
import sqlite3
import threading
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import Crippen, Descriptors

from .chem import render_svg
from .db import MOLLAB_DATA_DIR
from .discovery import AGRO_NP_STARTER_LIBRARY

_VALID_SOURCES = ("all", "hrac", "frac", "irac", "apistox", "ecotox", "library", "custom")

_CUSTOM_LOCK = threading.Lock()
_CUSTOM_ROWS_CACHE: Dict[int, Tuple[str, List[Tuple[str, str, str]]]] = {}


def _load_custom_dataset_rows(conn: sqlite3.Connection) -> List[Tuple[str, str, str]]:
    """Return cached (name, canonical_smiles, dataset_name) tuples across ready custom datasets."""
    ds_rows = conn.execute(
        "SELECT id, slug, name, storage_dir, updated_at FROM mollab_custom_datasets WHERE status = 'ready' ORDER BY id ASC"
    ).fetchall()
    all_entries: List[Tuple[str, str, str]] = []
    for ds in ds_rows:
        ds_id = int(ds["id"])
        ds_name = str(ds["name"] or f"Dataset #{ds_id}")
        updated_at = str(ds["updated_at"] or "")
        with _CUSTOM_LOCK:
            cached = _CUSTOM_ROWS_CACHE.get(ds_id)
        if cached is not None and cached[0] == updated_at:
            all_entries.extend(cached[1])
            continue

        ds_dir = Path(str(ds["storage_dir"] or ""))
        if (not ds_dir.exists() or not str(ds["storage_dir"] or "")) and ds["slug"]:
            ds_dir = Path(MOLLAB_DATA_DIR) / "custom_datasets" / str(ds["slug"])
        tsv_path = ds_dir / "compounds.tsv.gz"
        loaded: List[Tuple[str, str, str]] = []
        if tsv_path.is_file():
            try:
                with gzip.open(tsv_path, "rt", encoding="utf-8", errors="replace") as gz:
                    header = gz.readline()
                    _ = header
                    for ln in gz:
                        parts = ln.rstrip("\r\n").split("\t")
                        if len(parts) < 3:
                            continue
                        cname = parts[1].strip() or parts[2].strip()[:24]
                        canon = parts[2].strip()
                        if canon:
                            loaded.append((cname, canon, ds_name))
            except Exception:
                loaded = []

        with _CUSTOM_LOCK:
            _CUSTOM_ROWS_CACHE[ds_id] = (updated_at, loaded)
        all_entries.extend(loaded)
    return all_entries


def get_starter_deck_counts(conn: sqlite3.Connection) -> Dict[str, int]:
    """Return available SMILES-linked counts per local dataset pool."""
    hrac = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_agro_moa WHERE canonical_smiles != '' AND system = 'HRAC'"
        ).fetchone()[0]
    )
    frac = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_agro_moa WHERE canonical_smiles != '' AND system = 'FRAC'"
        ).fetchone()[0]
    )
    irac = int(
        conn.execute(
            "SELECT COUNT(*) FROM mollab_agro_moa WHERE canonical_smiles != '' AND system = 'IRAC'"
        ).fetchone()[0]
    )
    apistox = int(
        conn.execute("SELECT COUNT(*) FROM mollab_apistox WHERE canonical_smiles != ''").fetchone()[0]
    )
    ecotox = int(
        conn.execute("SELECT COUNT(*) FROM mollab_ecotox WHERE canonical_smiles != ''").fetchone()[0]
    )
    library = int(
        conn.execute("SELECT COUNT(*) FROM mollab_compounds WHERE canonical_smiles != ''").fetchone()[0]
    )
    custom = int(
        conn.execute(
            "SELECT COALESCE(SUM(row_count), 0) FROM mollab_custom_datasets WHERE status = 'ready'"
        ).fetchone()[0]
    )
    total = hrac + frac + irac + apistox + ecotox + library + custom
    return {
        "hrac": hrac,
        "frac": frac,
        "irac": irac,
        "apistox": apistox,
        "ecotox": ecotox,
        "library": library,
        "custom": custom,
        "total": total,
    }


def _query_moa_pool(
    conn: sqlite3.Connection,
    *,
    system: Optional[str],
    q: str,
    cap: int,
    randomize: bool,
) -> List[Dict[str, str]]:
    clauses = ["canonical_smiles != ''"]
    args: List[Any] = []
    if system:
        clauses.append("system = ?")
        args.append(system)
    if q:
        like = f"%{q.lower()}%"
        clauses.append(
            "(LOWER(active_name) LIKE ? OR LOWER(group_code) LIKE ? OR LOWER(chemical_class) LIKE ? OR LOWER(moa_label) LIKE ? OR LOWER(canonical_smiles) LIKE ?)"
        )
        args.extend([like, like, like, like, like])
    order_sql = "ORDER BY RANDOM()" if randomize else "ORDER BY system ASC, group_code ASC, active_name ASC"
    sql = (
        f"SELECT active_name, system, group_code, chemical_class, moa_label, resistance_risk, canonical_smiles "
        f"FROM mollab_agro_moa WHERE {' AND '.join(clauses)} {order_sql} LIMIT ?"
    )
    args.append(cap)
    out: List[Dict[str, str]] = []
    for r in conn.execute(sql, args).fetchall():
        sys_tag = str(r["system"] or "")
        grp = str(r["group_code"] or "")
        chem_cls = str(r["chemical_class"] or "").strip()
        moa_lbl = str(r["moa_label"] or "").strip()
        subtitle = f"{chem_cls} — {moa_lbl}" if chem_cls and moa_lbl else (chem_cls or moa_lbl or "MoA Active")
        out.append(
            {
                "name": str(r["active_name"] or grp),
                "canonical_smiles": str(r["canonical_smiles"]),
                "source": sys_tag.lower() if sys_tag.lower() in ("hrac", "frac", "irac") else "hrac",
                "source_label": f"{sys_tag} {grp}".strip(),
                "tag": str(r["resistance_risk"] or "MoA").strip(),
                "subtitle": subtitle[:110],
            }
        )
    return out


def _query_apistox_pool(conn: sqlite3.Connection, *, q: str, cap: int, randomize: bool) -> List[Dict[str, str]]:
    clauses = ["canonical_smiles != ''"]
    args: List[Any] = []
    if q:
        like = f"%{q.lower()}%"
        clauses.append("(LOWER(name) LIKE ? OR LOWER(agro_class) LIKE ? OR LOWER(canonical_smiles) LIKE ?)")
        args.extend([like, like, like])
    order_sql = "ORDER BY RANDOM()" if randomize else "ORDER BY id ASC"
    sql = (
        f"SELECT name, agro_class, epa_toxic, ppdb_level, canonical_smiles FROM mollab_apistox "
        f"WHERE {' AND '.join(clauses)} {order_sql} LIMIT ?"
    )
    args.append(cap)
    out: List[Dict[str, str]] = []
    for r in conn.execute(sql, args).fetchall():
        is_toxic = int(r["epa_toxic"] or 0) == 1 or int(r["ppdb_level"] or 0) >= 2
        bee = "Bee-Toxic" if is_toxic else "Bee-Safe"
        agro_cls = str(r["agro_class"] or "Agrochemical").strip()
        out.append(
            {
                "name": str(r["name"] or "ApisTox Compound"),
                "canonical_smiles": str(r["canonical_smiles"]),
                "source": "apistox",
                "source_label": "ApisTox",
                "tag": bee,
                "subtitle": f"{agro_cls} · {bee}",
            }
        )
    return out


def _query_ecotox_pool(conn: sqlite3.Connection, *, q: str, cap: int, randomize: bool) -> List[Dict[str, str]]:
    clauses = ["canonical_smiles != ''"]
    args: List[Any] = []
    if q:
        like = f"%{q.lower()}%"
        clauses.append(
            "(LOWER(chemical_name) LIKE ? OR LOWER(aquatic_hazard_level) LIKE ? OR LOWER(cas_formatted) LIKE ? OR LOWER(canonical_smiles) LIKE ?)"
        )
        args.extend([like, like, like, like])
    order_sql = "ORDER BY RANDOM()" if randomize else "ORDER BY study_count DESC, id ASC"
    sql = (
        f"SELECT chemical_name, aquatic_hazard_level, min_aquatic_mg_l, canonical_smiles "
        f"FROM mollab_ecotox WHERE {' AND '.join(clauses)} {order_sql} LIMIT ?"
    )
    args.append(cap)
    out: List[Dict[str, str]] = []
    for r in conn.execute(sql, args).fetchall():
        haz = str(r["aquatic_hazard_level"] or "Indexed").strip()
        min_aq = r["min_aquatic_mg_l"]
        sub = f"Aquatic: {haz}" + (f" ({min_aq} mg/L)" if min_aq is not None else "")
        out.append(
            {
                "name": str(r["chemical_name"] or "ECOTOX Chemical"),
                "canonical_smiles": str(r["canonical_smiles"]),
                "source": "ecotox",
                "source_label": "EPA ECOTOX",
                "tag": haz,
                "subtitle": sub,
            }
        )
    return out


def _query_library_pool(conn: sqlite3.Connection, *, q: str, cap: int, randomize: bool) -> List[Dict[str, str]]:
    clauses = ["c.canonical_smiles != ''"]
    args: List[Any] = []
    if q:
        like = f"%{q.lower()}%"
        clauses.append(
            "(LOWER(c.name) LIKE ? OR LOWER(p.name) LIKE ? OR LOWER(c.notes) LIKE ? OR LOWER(c.canonical_smiles) LIKE ?)"
        )
        args.extend([like, like, like, like])
    order_sql = "ORDER BY RANDOM()" if randomize else "ORDER BY c.updated_at DESC, c.id DESC"
    sql = (
        f"SELECT c.name, c.canonical_smiles, p.name AS project_name "
        f"FROM mollab_compounds c JOIN mollab_projects p ON p.id = c.project_id "
        f"WHERE {' AND '.join(clauses)} {order_sql} LIMIT ?"
    )
    args.append(cap)
    out: List[Dict[str, str]] = []
    for r in conn.execute(sql, args).fetchall():
        proj = str(r["project_name"] or "Project").strip()
        out.append(
            {
                "name": str(r["name"] or "Saved Compound"),
                "canonical_smiles": str(r["canonical_smiles"]),
                "source": "library",
                "source_label": "Saved Library",
                "tag": proj[:24],
                "subtitle": f"Project: {proj}",
            }
        )
    return out


def _query_custom_pool(conn: sqlite3.Connection, *, q: str, cap: int, randomize: bool) -> List[Dict[str, str]]:
    entries = _load_custom_dataset_rows(conn)
    if not entries:
        return []
    q_low = q.lower()
    if q_low:
        matched = [e for e in entries if q_low in e[0].lower() or q_low in e[1].lower() or q_low in e[2].lower()]
        sample = random.sample(matched, min(cap, len(matched))) if (randomize and len(matched) > cap) else matched[:cap]
    else:
        sample = random.sample(entries, min(cap, len(entries))) if randomize else entries[:cap]
    return [
        {
            "name": nm,
            "canonical_smiles": smi,
            "source": "custom",
            "source_label": "Custom Dataset",
            "tag": ds_name[:22],
            "subtitle": ds_name,
        }
        for nm, smi, ds_name in sample
    ]


def _hydrate_deck_item(raw: Dict[str, str], *, include_svg: bool) -> Optional[Dict[str, Any]]:
    smi = raw.get("canonical_smiles", "").strip()
    if not smi:
        return None
    mw: Optional[float] = None
    clogp: Optional[float] = None
    svg = ""
    if include_svg:
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            return None
        mw = round(float(Descriptors.MolWt(mol)), 2)
        clogp = round(float(Crippen.MolLogP(mol)), 2)
        svg = render_svg(mol, width=210, height=130)
    return {
        "name": raw["name"],
        "canonical_smiles": smi,
        "source": raw["source"],
        "source_label": raw["source_label"],
        "tag": raw["tag"],
        "subtitle": raw["subtitle"],
        "mw": mw,
        "clogp": clogp,
        "svg": svg,
    }


def browse_starter_deck(
    conn: sqlite3.Connection,
    *,
    source: str = "all",
    q: str = "",
    limit: int = 18,
    randomize: bool = False,
    include_svg: bool = True,
) -> Dict[str, Any]:
    """Browse, search, or randomly deal starter molecules across local SQLite & dataset pools."""
    eff_source = (source or "all").strip().lower()
    if eff_source not in _VALID_SOURCES:
        eff_source = "all"
    clean_q = (q or "").strip()
    cap = max(1, min(48, int(limit or 18)))
    counts = get_starter_deck_counts(conn)

    fetch_cap = max(cap * 2, 12)
    raw_candidates: List[Dict[str, str]] = []

    if eff_source == "all":
        if randomize and not clean_q:
            # Balanced random hand across all non-empty local pools
            per_pool = max(3, (cap + 4) // 5)
            raw_candidates.extend(_query_moa_pool(conn, system="HRAC", q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_moa_pool(conn, system="FRAC", q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_moa_pool(conn, system="IRAC", q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_apistox_pool(conn, q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_ecotox_pool(conn, q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_library_pool(conn, q="", cap=per_pool, randomize=True))
            raw_candidates.extend(_query_custom_pool(conn, q="", cap=per_pool, randomize=True))
            random.shuffle(raw_candidates)
        else:
            raw_candidates.extend(_query_library_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize))
            raw_candidates.extend(_query_moa_pool(conn, system=None, q=clean_q, cap=fetch_cap, randomize=randomize))
            raw_candidates.extend(_query_apistox_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize))
            raw_candidates.extend(_query_ecotox_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize))
            raw_candidates.extend(_query_custom_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize))
    elif eff_source in ("hrac", "frac", "irac"):
        raw_candidates = _query_moa_pool(
            conn, system=eff_source.upper(), q=clean_q, cap=fetch_cap, randomize=randomize
        )
    elif eff_source == "apistox":
        raw_candidates = _query_apistox_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize)
    elif eff_source == "ecotox":
        raw_candidates = _query_ecotox_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize)
    elif eff_source == "library":
        raw_candidates = _query_library_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize)
    elif eff_source == "custom":
        raw_candidates = _query_custom_pool(conn, q=clean_q, cap=fetch_cap, randomize=randomize)

    items: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for raw in raw_candidates:
        if len(items) >= cap:
            break
        canon = raw.get("canonical_smiles", "").strip()
        if not canon or canon in seen:
            continue
        hydrated = _hydrate_deck_item(raw, include_svg=include_svg)
        if hydrated is None:
            continue
        seen.add(canon)
        items.append(hydrated)

    return {
        "total_available": counts["total"],
        "pool_counts": counts,
        "source": eff_source,
        "query": clean_q,
        "randomized": bool(randomize),
        "items": items,
    }


def pick_random_starter(conn: sqlite3.Connection, *, source: str = "all") -> Dict[str, Any]:
    """Deal one random molecule from local SQLite pools (or built-in fallback if DB is empty)."""
    res = browse_starter_deck(conn, source=source, q="", limit=1, randomize=True, include_svg=True)
    if res["items"]:
        return res["items"][0]

    fallback = random.choice(AGRO_NP_STARTER_LIBRARY)
    hydrated = _hydrate_deck_item(
        {
            "name": fallback["name"],
            "canonical_smiles": fallback["smiles"],
            "source": "starter",
            "source_label": fallback["source"],
            "tag": "Built-In",
            "subtitle": "Offline Agro & NP Starter",
        },
        include_svg=True,
    )
    assert hydrated is not None
    return hydrated
