from concurrent.futures import ThreadPoolExecutor
import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from rdkit import DataStructs
import requests

from .admet import predict_admet, predict_admet_batch
from .chem import (
    compute_full_rdkit_profile,
    compute_morgan_and_maccs,
    render_mcs_diff_svg,
    standardize_smiles,
    tanimoto_from_bytes,
)
from .db import load_cache, save_cache
from .opsin import looks_like_systematic_iupac, resolve_iupac_via_opsin

PUBCHEM_BASE = "https://pubchem.ncbi.nlm.nih.gov/rest/pug"
PUBCHEM_PUG_VIEW = "https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound"
CHEMBL_BASE = "https://www.ebi.ac.uk/chembl/api/data"
HTTP_TIMEOUT = 10
_HEADERS = {"User-Agent": "MolLab/1.0 (Crop Protection & MedChem Discovery)"}
_INCHIKEY_RE = re.compile(r"^[A-Z]{14}-[A-Z]{10}-[A-Z]$")
_H_CODE_RE = re.compile(r"\b(H\d{3}[a-zA-Z]*)\b[:\s-]*(.*)$")
_HIGH_CONCERN_H_CODES = {
    "H300", "H301", "H310", "H330", "H340", "H341",
    "H350", "H351", "H360", "H361", "H370", "H372",
    "H400", "H410",
}
_MED_CONCERN_H_CODES = {
    "H302", "H312", "H315", "H317", "H318", "H319",
    "H332", "H371", "H373", "H411", "H412",
}


def resolve_compound_name(conn: sqlite3.Connection, query: str) -> Dict[str, Any]:
    clean_q = (query or "").strip()
    if not clean_q:
        raise ValueError("Enter a compound name, CID, ChEMBL ID, or SMILES string.")

    # Check if user already pasted a valid SMILES
    try:
        _, canon, inchikey, _ = standardize_smiles(clean_q)
        return {
            "query": clean_q,
            "name": clean_q,
            "smiles": canon,
            "canonical_smiles": canon,
            "inchikey": inchikey,
            "cid": None,
            "chembl_id": None,
            "source": "SMILES",
        }
    except ValueError:
        pass

    cache_key = f"resolve:{clean_q.lower()}"
    cached = load_cache(conn, cache_key, ttl_seconds=604800)
    if isinstance(cached, dict) and cached.get("canonical_smiles"):
        return cached

    # If ChEMBL ID provided directly
    if clean_q.upper().startswith("CHEMBL"):
        chem_id = clean_q.upper()
        try:
            r = requests.get(f"{CHEMBL_BASE}/molecule/{quote(chem_id, safe='')}.json", headers=_HEADERS, timeout=HTTP_TIMEOUT)
            if r.status_code == 200:
                data = r.json()
                structs = data.get("molecule_structures") or {}
                smi = structs.get("canonical_smiles")
                if smi:
                    _, canon, inchikey, _ = standardize_smiles(smi)
                    res = {
                        "query": clean_q,
                        "name": data.get("pref_name") or chem_id,
                        "smiles": smi,
                        "canonical_smiles": canon,
                        "inchikey": inchikey,
                        "cid": None,
                        "chembl_id": chem_id,
                        "source": "ChEMBL",
                    }
                    save_cache(conn, cache_key, res)
                    return res
        except (requests.RequestException, ValueError):
            pass

    # Systematic IUPAC names -> try OPSIN first so grammar-exact parsing beats fuzzy text search
    opsin_attempted = False
    if looks_like_systematic_iupac(clean_q):
        opsin_attempted = True
        opsin_res = resolve_iupac_via_opsin(conn, clean_q)
        if opsin_res and opsin_res.get("canonical_smiles"):
            save_cache(conn, cache_key, opsin_res)
            return opsin_res

    # Try PubChem PUG REST by name or CID
    endpoint = (
        f"{PUBCHEM_BASE}/compound/cid/{quote(clean_q, safe='')}/property/ConnectivitySMILES,IsomericSMILES,Title/JSON"
        if clean_q.isdigit()
        else f"{PUBCHEM_BASE}/compound/name/{quote(clean_q, safe='')}/property/ConnectivitySMILES,IsomericSMILES,Title/JSON"
    )
    try:
        r = requests.get(endpoint, headers=_HEADERS, timeout=HTTP_TIMEOUT)
        if r.status_code == 200:
            props = ((r.json() or {}).get("PropertyTable") or {}).get("Properties") or []
            if props:
                row = props[0]
                raw_smi = row.get("IsomericSMILES") or row.get("ConnectivitySMILES") or row.get("SMILES")
                if raw_smi:
                    _, canon, inchikey, _ = standardize_smiles(raw_smi)
                    res = {
                        "query": clean_q,
                        "name": str(row.get("Title") or clean_q),
                        "smiles": raw_smi,
                        "canonical_smiles": canon,
                        "inchikey": inchikey,
                        "cid": int(row["CID"]) if row.get("CID") else None,
                        "chembl_id": None,
                        "source": "PubChem",
                    }
                    save_cache(conn, cache_key, res)
                    return res
    except requests.RequestException:
        pass

    # Fallback: OPSIN systematic IUPAC parser (if not already tried above)
    if not opsin_attempted:
        opsin_res = resolve_iupac_via_opsin(conn, clean_q)
        if opsin_res and opsin_res.get("canonical_smiles"):
            save_cache(conn, cache_key, opsin_res)
            return opsin_res

    # Fallback: ChEMBL molecule search
    try:
        r2 = requests.get(
            f"{CHEMBL_BASE}/molecule/search.json",
            params={"q": clean_q, "limit": 3},
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
        if r2.status_code == 200:
            mols = r2.json().get("molecules") or []
            for m in mols:
                smi = (m.get("molecule_structures") or {}).get("canonical_smiles")
                if not smi:
                    continue
                try:
                    _, canon, inchikey, _ = standardize_smiles(smi)
                except ValueError:
                    continue
                res = {
                    "query": clean_q,
                    "name": m.get("pref_name") or clean_q,
                    "smiles": smi,
                    "canonical_smiles": canon,
                    "inchikey": inchikey,
                    "cid": None,
                    "chembl_id": m.get("molecule_chembl_id"),
                    "source": "ChEMBL",
                }
                save_cache(conn, cache_key, res)
                return res
    except requests.RequestException:
        pass

    raise LookupError(f"Could not find a structure in OPSIN, PubChem, or ChEMBL for '{clean_q}'.")


def _fetch_chembl_activities_for_id(chembl_id: str) -> List[Dict[str, Any]]:
    try:
        r = requests.get(
            f"{CHEMBL_BASE}/activity.json",
            params={"molecule_chembl_id": chembl_id, "limit": 12},
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
        if r.status_code != 200:
            return []
        acts = (r.json() or {}).get("activities") or []
        cleaned: List[Dict[str, Any]] = []
        seen: set[Tuple[str, str]] = set()
        for a in acts:
            tname = str(a.get("target_pref_name") or "").strip()
            stype = str(a.get("standard_type") or "").strip()
            if not tname or not stype:
                continue
            val = a.get("standard_value")
            pchembl = a.get("pchembl_value")
            try:
                fval = float(val) if val is not None else None
            except Exception:
                fval = None
            try:
                fpch = float(pchembl) if pchembl is not None else None
            except Exception:
                fpch = None
            if fval is None and fpch is None:
                continue
            key = (tname, stype)
            if key in seen:
                continue
            seen.add(key)
            cleaned.append(
                {
                    "target_name": tname,
                    "target_chembl_id": a.get("target_chembl_id"),
                    "assay_type": a.get("assay_type"),
                    "standard_type": stype,
                    "standard_value": fval,
                    "standard_units": a.get("standard_units"),
                    "pchembl_value": fpch,
                }
            )
            if len(cleaned) >= 5:
                break
        return cleaned
    except Exception:
        return []


def _library_signature(conn: sqlite3.Connection) -> str:
    row = conn.execute(
        "SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), '') AS max_ts FROM mollab_compounds"
    ).fetchone()
    if not row:
        return "0:"
    return f"{int(row['cnt'])}:{row['max_ts']}"


def fetch_chembl_similar_and_activities(
    conn: sqlite3.Connection,
    canonical_smiles: str,
    min_sim_pct: int = 45,
    limit: int = 10,
    force: bool = False,
) -> Tuple[List[Dict[str, Any]], List[str]]:
    sim_pct = max(40, min(95, int(min_sim_pct)))
    cache_key = f"chembl_sim:{sim_pct}:{limit}:{canonical_smiles}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=86400 * 7)
        if isinstance(cached, list):
            return cached[:limit], []

    warnings: List[str] = []
    encoded = quote(canonical_smiles, safe="")
    try:
        r = requests.get(
            f"{CHEMBL_BASE}/similarity/{encoded}/{sim_pct}.json",
            params={"limit": min(20, limit + 5)},
            headers=_HEADERS,
            timeout=12,
        )
        if r.status_code != 200:
            warnings.append(f"ChEMBL similarity returned HTTP {r.status_code}")
            return [], warnings
        mols = (r.json() or {}).get("molecules") or []
    except requests.RequestException as exc:
        warnings.append(f"ChEMBL similarity unavailable: {exc}")
        return [], warnings

    candidates: List[Dict[str, Any]] = []
    for m in mols:
        cid = str(m.get("molecule_chembl_id") or "").strip()
        smi = str((m.get("molecule_structures") or {}).get("canonical_smiles") or "").strip()
        if not cid or not smi:
            continue
        max_phase_val: Optional[int] = None
        if m.get("max_phase") is not None:
            try:
                max_phase_val = int(float(m["max_phase"]))
            except (TypeError, ValueError):
                max_phase_val = None
        candidates.append(
            {
                "chembl_id": cid,
                "name": str(m.get("pref_name") or cid),
                "smiles": smi,
                "max_phase": max_phase_val,
            }
        )
        if len(candidates) >= limit:
            break

    if candidates:
        with ThreadPoolExecutor(max_workers=min(5, len(candidates))) as pool:
            act_lists = list(pool.map(_fetch_chembl_activities_for_id, [c["chembl_id"] for c in candidates]))
        for c, acts in zip(candidates, act_lists):
            c["activities"] = acts

    save_cache(conn, cache_key, candidates)
    return candidates, warnings


def run_read_across(
    conn: sqlite3.Connection,
    smiles: str,
    min_similarity: float = 0.45,
    limit: int = 10,
    include_chembl: bool = True,
    force: bool = False,
) -> Dict[str, Any]:
    target_prof = compute_full_rdkit_profile(smiles)
    t_mol = target_prof["mol"]
    t_canon = target_prof["canonical_smiles"]
    lib_sig = _library_signature(conn)
    ra_cache_key = f"ra:v1:{t_canon}:{round(float(min_similarity), 2)}:{int(limit)}:{int(include_chembl)}:{lib_sig}"
    if not force:
        cached_ra = load_cache(conn, ra_cache_key, ttl_seconds=604800)
        if isinstance(cached_ra, dict) and "analogs" in cached_ra:
            return {**cached_ra, "cached": True}

    t_desc = target_prof["descriptors"]
    t_ion = target_prof["ionization"]["ionization_type"]
    t_alerts = {(a["catalog"], a["description"]) for a in target_prof["alerts"]}
    t_morgan, t_maccs = compute_morgan_and_maccs(t_mol)
    t_fp_bytes = t_morgan.ToBitString().encode("ascii")

    warnings: List[str] = []
    raw_sources: List[Dict[str, Any]] = []
    seen_canon: set[str] = {t_canon}

    # 1. Local saved compounds in mollab.db
    rows = conn.execute(
        "SELECT id, name, canonical_smiles, morgan_fp, experimental_json FROM mollab_compounds WHERE morgan_fp IS NOT NULL"
    ).fetchall()
    for r in rows:
        c_smi = str(r["canonical_smiles"] or "")
        if not c_smi or c_smi in seen_canon:
            continue
        fp_blob = r["morgan_fp"]
        if not fp_blob:
            continue
        sim = tanimoto_from_bytes(t_fp_bytes, bytes(fp_blob))
        if sim < min_similarity:
            continue
        seen_canon.add(c_smi)
        raw_sources.append(
            {
                "source": "Library",
                "external_id": f"ML-{r['id']}",
                "name": str(r["name"] or c_smi[:20]),
                "smiles": c_smi,
                "max_phase": None,
                "activities": [],
                "morgan_hint": sim,
            }
        )

    # 2. ChEMBL nearest experimental analogs
    if include_chembl:
        chembl_hits, w = fetch_chembl_similar_and_activities(
            conn,
            t_canon,
            min_sim_pct=int(round(min_similarity * 100)),
            limit=limit,
            force=force,
        )
        warnings.extend(w)
        for ch in chembl_hits:
            try:
                _, c_smi, _, _ = standardize_smiles(ch["smiles"])
            except ValueError:
                continue
            if c_smi in seen_canon:
                continue
            seen_canon.add(c_smi)
            raw_sources.append(
                {
                    "source": "ChEMBL",
                    "external_id": ch["chembl_id"],
                    "name": ch["name"],
                    "smiles": c_smi,
                    "max_phase": ch.get("max_phase"),
                    "activities": ch.get("activities") or [],
                    "morgan_hint": None,
                }
            )

    analogs: List[Dict[str, Any]] = []
    for src in raw_sources:
        try:
            a_prof = compute_full_rdkit_profile(src["smiles"], name=src["name"])
        except ValueError:
            continue
        a_mol = a_prof["mol"]
        a_morgan, a_maccs = compute_morgan_and_maccs(a_mol)
        m_sim = round(float(DataStructs.TanimotoSimilarity(t_morgan, a_morgan)), 4)
        k_sim = round(float(DataStructs.TanimotoSimilarity(t_maccs, a_maccs)), 4)
        if m_sim < min_similarity and k_sim < min_similarity + 0.12:
            continue

        mcs_svg, mcs_atoms = render_mcs_diff_svg(t_mol, a_mol)
        a_desc = a_prof["descriptors"]
        a_ion = a_prof["ionization"]["ionization_type"]
        a_alerts = {(al["catalog"], al["description"]) for al in a_prof["alerts"]}
        if not t_alerts and not a_alerts:
            alert_conc = "Clean (no alerts)"
        elif t_alerts == a_alerts:
            alert_conc = "Exact alert match"
        elif t_alerts.intersection(a_alerts):
            alert_conc = "Partial alert overlap"
        else:
            alert_conc = f"Differs ({len(a_alerts)} analog alerts)"

        analogs.append(
            {
                "source": src["source"],
                "external_id": src["external_id"],
                "name": src["name"],
                "canonical_smiles": a_prof["canonical_smiles"],
                "max_phase": src.get("max_phase"),
                "morgan_tanimoto": m_sim,
                "maccs_tanimoto": k_sim,
                "mcs_atom_count": mcs_atoms,
                "mcs_diff_svg": mcs_svg,
                "mw": a_desc["mw"],
                "clogp": a_desc["clogp"],
                "tpsa": a_desc["tpsa"],
                "delta_mw": round(a_desc["mw"] - t_desc["mw"], 2),
                "delta_clogp": round(a_desc["clogp"] - t_desc["clogp"], 2),
                "delta_tpsa": round(a_desc["tpsa"] - t_desc["tpsa"], 2),
                "ionization_match": a_ion == t_ion,
                "alert_concordance": alert_conc,
                "activities": src.get("activities") or [],
                "admet_summary": {},
            }
        )

    analogs.sort(key=lambda a: (a["morgan_tanimoto"], a["maccs_tanimoto"]), reverse=True)
    analogs = analogs[:limit]

    # Run ADMET-AI on target + top analogs (for consensus comparison)
    admet_map = predict_admet_batch(
        conn,
        [t_canon] + [a["canonical_smiles"] for a in analogs[:6]],
    )
    target_raw = (admet_map.get(t_canon) or {}).get("raw") or {}
    for a in analogs:
        a_raw = (admet_map.get(a["canonical_smiles"]) or {}).get("raw") or {}
        if a_raw:
            a["admet_summary"] = {
                k: round(float(a_raw[k]), 3)
                for k in ("HIA_Hou", "BBB_Martins", "hERG", "DILI", "PPBR_AZ")
                if k in a_raw
            }

    # Similarity-weighted Read-Across consensus items
    consensus: List[Dict[str, Any]] = []

    # 1. Experimental ChEMBL pChEMBL / Potency across top targets
    pch_pairs: List[Tuple[float, float, str]] = []
    herg_exp: List[Tuple[float, float]] = []
    for a in analogs:
        w_sim = max(0.05, float(a["morgan_tanimoto"]))
        for act in a["activities"]:
            if act.get("pchembl_value") is not None:
                pch_pairs.append((float(act["pchembl_value"]), w_sim, act["target_name"]))
            if "herg" in act["target_name"].lower() and act.get("pchembl_value") is not None:
                herg_exp.append((float(act["pchembl_value"]), w_sim))

    if pch_pairs:
        w_sum = sum(w for _, w, _ in pch_pairs)
        w_est = sum(v * w for v, w, _ in pch_pairs) / max(1e-6, w_sum)
        vals = [v for v, _, _ in pch_pairs]
        top_targets = list(dict.fromkeys(t for _, _, t in pch_pairs))[:3]
        consensus.append(
            {
                "metric": "Primary Target Potency (pChEMBL)",
                "source": "ChEMBL Experimental Assays",
                "n_analogs": len(pch_pairs),
                "weighted_estimate": f"{w_est:.2f} (pChEMBL)",
                "range_summary": f"{min(vals):.2f} – {max(vals):.2f}",
                "admet_ai_value": None,
                "notes": f"Top assayed targets: {', '.join(top_targets)}",
            }
        )

    if herg_exp:
        w_sum = sum(w for _, w in herg_exp)
        w_est = sum(v * w for v, w in herg_exp) / max(1e-6, w_sum)
        vals = [v for v, _ in herg_exp]
        consensus.append(
            {
                "metric": "Experimental hERG Assay (pChEMBL)",
                "source": "ChEMBL Functional Assay",
                "n_analogs": len(herg_exp),
                "weighted_estimate": f"{w_est:.2f}",
                "range_summary": f"{min(vals):.2f} – {max(vals):.2f}",
                "admet_ai_value": f"p={target_raw['hERG']:.2f}" if "hERG" in target_raw else None,
                "notes": "pChEMBL >= 5.0 (<10 uM) indicates measurable hERG blockade in analogs.",
            }
        )

    # 2. Clinical phase & ADMET analog concordance
    phased = [a for a in analogs if a.get("max_phase") is not None and a["max_phase"] >= 1]
    if phased:
        max_ph = max(a["max_phase"] for a in phased if a["max_phase"] is not None)
        n_approved = sum(1 for a in phased if a["max_phase"] == 4)
        consensus.append(
            {
                "metric": "Clinical Maturity of Nearest Analogs",
                "source": "ChEMBL Clinical Pipeline",
                "n_analogs": len(phased),
                "weighted_estimate": f"Max Phase {max_ph} ({n_approved} Approved)",
                "range_summary": ", ".join(f"{a['name']} (Ph{a['max_phase']})" for a in phased[:3]),
                "admet_ai_value": f"ClinTox p={target_raw['ClinTox']:.2f}" if "ClinTox" in target_raw else None,
                "notes": "Higher clinical progression in close scaffolds supports scaffold tractability.",
            }
        )

    # 3. Similarity-weighted Read-Across estimates for core ADMET endpoints alongside ADMET-AI
    for key, label, unit_fmt in (
        ("BBB_Martins", "BBB Penetration (Analog Consensus)", lambda v: f"p={v:.2f}"),
        ("HIA_Hou", "GI Absorption (Analog Consensus)", lambda v: f"p={v:.2f}"),
        ("PPBR_AZ", "Plasma Protein Binding (Analog Consensus)", lambda v: f"{v:.1f}%"),
        ("hERG", "hERG Liability (Analog Consensus)", lambda v: f"p={v:.2f}"),
    ):
        pairs = [
            (float(a["admet_summary"][key]), max(0.05, float(a["morgan_tanimoto"])))
            for a in analogs
            if key in (a.get("admet_summary") or {})
        ]
        if pairs:
            w_sum = sum(w for _, w in pairs)
            w_est = sum(v * w for v, w in pairs) / max(1e-6, w_sum)
            vals = [v for v, _ in pairs]
            consensus.append(
                {
                    "metric": label,
                    "source": "Neighbor Read-Across Consensus",
                    "n_analogs": len(pairs),
                    "weighted_estimate": unit_fmt(w_est),
                    "range_summary": f"{unit_fmt(min(vals))} – {unit_fmt(max(vals))}",
                    "admet_ai_value": unit_fmt(float(target_raw[key])) if key in target_raw else None,
                    "notes": "Similarity-weighted average across closest source analogs.",
                }
            )

    # Applicability Domain confidence
    top_sim = analogs[0]["morgan_tanimoto"] if analogs else 0.0
    n_strong = sum(1 for a in analogs if a["morgan_tanimoto"] >= 0.60)
    if top_sim >= 0.72 and len(analogs) >= 3:
        conf = "High"
        reason = f"{len(analogs)} close structural analogs found (max Morgan Tanimoto {top_sim:.2f})."
    elif top_sim >= 0.52 and len(analogs) >= 2:
        conf = "Moderate"
        reason = f"{len(analogs)} moderate-similarity analogs found (max Tanimoto {top_sim:.2f}, {n_strong} >= 0.60)."
    else:
        conf = "Low"
        reason = (
            f"Sparse chemical neighborhood (max Tanimoto {top_sim:.2f}); treat read-across estimates as exploratory."
            if analogs
            else "No experimental source analogs met the similarity threshold."
        )

    result = {
        "target_canonical_smiles": t_canon,
        "target_svg": target_prof["svg"],
        "applicability_confidence": conf,
        "confidence_reason": reason,
        "analogs": analogs,
        "consensus": consensus,
        "warnings": warnings,
        "cached": False,
    }
    save_cache(conn, ra_cache_key, result)
    save_cache(conn, f"ra:v1:latest:{t_canon}", {"lib_sig": lib_sig, "payload": result})
    return result


def _classify_ghs_h_code(base_code: str) -> Tuple[str, str]:
    num_m = re.match(r"^H(\d{3})", base_code)
    num = int(num_m.group(1)) if num_m else 0
    if 340 <= num <= 362:
        cat = "CMR"
    elif 400 <= num <= 420:
        cat = "Aquatic"
    elif 370 <= num <= 373:
        cat = "Organ"
    elif 300 <= num <= 335:
        cat = "Acute"
    elif 200 <= num <= 299:
        cat = "Physical"
    else:
        cat = "Other"

    if base_code in _HIGH_CONCERN_H_CODES:
        sev = "high"
    elif base_code in _MED_CONCERN_H_CODES:
        sev = "medium"
    else:
        sev = "info"
    return cat, sev


def _walk_pugview_sections(node: Any, out_signals: List[str], out_pics: List[str], out_stmts: List[str]) -> None:
    if isinstance(node, list):
        for item in node:
            _walk_pugview_sections(item, out_signals, out_pics, out_stmts)
        return
    if not isinstance(node, dict):
        return

    for info in node.get("Information") or []:
        if not isinstance(info, dict):
            continue
        iname = str(info.get("Name") or "").strip().lower()
        val = info.get("Value") or {}
        if not isinstance(val, dict):
            continue
        swm_list = val.get("StringWithMarkup") or []
        for swm in swm_list:
            if not isinstance(swm, dict):
                continue
            txt = str(swm.get("String") or "").strip()
            if "signal" in iname and txt:
                out_signals.append(txt)
            elif "hazard statement" in iname and txt:
                out_stmts.append(txt)
            for mk in swm.get("Markup") or []:
                if isinstance(mk, dict) and mk.get("Type") == "Icon":
                    pic = str(mk.get("Extra") or "").strip()
                    if pic:
                        out_pics.append(pic)

    for sec in node.get("Section") or []:
        _walk_pugview_sections(sec, out_signals, out_pics, out_stmts)


def fetch_pubchem_ghs_hazards(
    conn: sqlite3.Connection,
    smiles_or_inchikey: str,
    force: bool = False,
) -> Dict[str, Any]:
    """Fetch official PubChem GHS Signal Word, Pictograms, and H-statements by SMILES or InChIKey (7d SQLite cache)."""
    raw = (smiles_or_inchikey or "").strip()
    if not raw:
        raise ValueError("Provide a valid SMILES or InChIKey for GHS lookup.")

    if _INCHIKEY_RE.match(raw.upper()):
        inchikey = raw.upper()
    else:
        _, _, inchikey, _ = standardize_smiles(raw)

    cache_key = f"ghs:v1:{inchikey}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and "inchikey" in cached:
            return {**cached, "cached": True}

    cid: Optional[int] = None
    try:
        r_cid = requests.get(
            f"{PUBCHEM_BASE}/compound/inchikey/{quote(inchikey, safe='')}/cids/JSON",
            headers=_HEADERS,
            timeout=8,
        )
        if r_cid.status_code == 200:
            cids = ((r_cid.json() or {}).get("IdentifierList") or {}).get("CID") or []
            if cids:
                cid = int(cids[0])
        elif r_cid.status_code != 404:
            return {
                "found": False,
                "inchikey": inchikey,
                "cid": None,
                "signal_word": None,
                "pictograms": [],
                "h_statements": [],
                "high_concern_codes": [],
                "source_url": None,
                "cached": False,
                "error": f"PubChem CID lookup HTTP {r_cid.status_code}",
            }
    except requests.RequestException as exc:
        return {
            "found": False,
            "inchikey": inchikey,
            "cid": None,
            "signal_word": None,
            "pictograms": [],
            "h_statements": [],
            "high_concern_codes": [],
            "source_url": None,
            "cached": False,
            "error": f"PubChem GHS network error: {exc}",
        }

    if cid is None:
        empty_res = {
            "found": False,
            "inchikey": inchikey,
            "cid": None,
            "signal_word": None,
            "pictograms": [],
            "h_statements": [],
            "high_concern_codes": [],
            "source_url": None,
            "cached": False,
            "error": None,
        }
        save_cache(conn, cache_key, empty_res)
        return empty_res

    source_url = f"https://pubchem.ncbi.nlm.nih.gov/compound/{cid}#section=GHS-Classification"
    raw_signals: List[str] = []
    raw_pics: List[str] = []
    raw_stmts: List[str] = []
    try:
        r_ghs = requests.get(
            f"{PUBCHEM_PUG_VIEW}/{cid}/JSON",
            params={"heading": "GHS Classification"},
            headers=_HEADERS,
            timeout=HTTP_TIMEOUT,
        )
        if r_ghs.status_code == 200:
            rec = (r_ghs.json() or {}).get("Record") or {}
            _walk_pugview_sections(rec, raw_signals, raw_pics, raw_stmts)
        elif r_ghs.status_code != 404:
            return {
                "found": False,
                "inchikey": inchikey,
                "cid": cid,
                "signal_word": None,
                "pictograms": [],
                "h_statements": [],
                "high_concern_codes": [],
                "source_url": source_url,
                "cached": False,
                "error": f"PubChem PUG-View HTTP {r_ghs.status_code}",
            }
    except requests.RequestException as exc:
        return {
            "found": False,
            "inchikey": inchikey,
            "cid": cid,
            "signal_word": None,
            "pictograms": [],
            "h_statements": [],
            "high_concern_codes": [],
            "source_url": source_url,
            "cached": False,
            "error": f"PubChem PUG-View network error: {exc}",
        }

    signal_word: Optional[str] = None
    for s in raw_signals:
        if "danger" in s.lower():
            signal_word = "Danger"
            break
        if "warning" in s.lower() and signal_word is None:
            signal_word = "Warning"

    pictograms = list(dict.fromkeys(raw_pics))
    stmt_by_code: Dict[str, Dict[str, str]] = {}
    for line in raw_stmts:
        m = _H_CODE_RE.search(line)
        if not m:
            continue
        code = m.group(1).strip()
        text = re.sub(r"\s*\[[^\]]*\]\s*$", "", m.group(2).strip()).strip(" :-")
        base_m = re.match(r"^(H\d{3})", code)
        base_code = base_m.group(1) if base_m else code
        cat, sev = _classify_ghs_h_code(base_code)
        prev = stmt_by_code.get(code)
        if prev is None or len(text) > len(prev["text"]):
            stmt_by_code[code] = {
                "code": code,
                "text": text or line.strip(),
                "category": cat,
                "severity": sev,
            }

    sev_rank = {"high": 0, "medium": 1, "info": 2}
    h_statements = sorted(
        stmt_by_code.values(),
        key=lambda item: (sev_rank.get(item["severity"], 2), item["code"]),
    )
    high_concern_codes = [
        item["code"] for item in h_statements if item["severity"] == "high"
    ]
    found = bool(signal_word or pictograms or h_statements)
    payload = {
        "found": found,
        "inchikey": inchikey,
        "cid": cid,
        "signal_word": signal_word,
        "pictograms": pictograms,
        "h_statements": h_statements,
        "high_concern_codes": high_concern_codes,
        "source_url": source_url,
        "cached": False,
        "error": None,
    }
    save_cache(conn, cache_key, payload)
    return payload


_CURATED_SYNONYMS_RAW: List[Tuple[str, List[str]]] = [
    ("CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", ["Mesotrione", "Callisto", "ZA1296", "Tenacity"]),
    ("O=C(O)COc1ccc(Cl)cc1Cl", ["2,4-D", "2,4-Dichlorophenoxyacetic acid", "Weedone", "Hedonal"]),
    ("CCCCOCCOC(=O)COc1ccc(Cl)cc1Cl", ["2,4-D Butoxyethyl Ester", "2,4-D BEE", "Weedone LV4"]),
    ("O=C(O)CNCP(=O)(O)O", ["Glyphosate", "Roundup", "N-(Phosphonomethyl)glycine"]),
    ("COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1", ["Azoxystrobin", "Amistar", "Heritage", "Quadris"]),
    ("Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1", ["Fluxapyroxad", "Xemium", "Priaxor active"]),
    ("CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl", ["Chlorantraniliprole", "Rynaxypyr", "Coragen", "Prevathon"]),
    ("CCNc1nc(Cl)nc(NC(C)C)n1", ["Atrazine", "Gesaprim", "AAtrex"]),
    ("CP(=O)(O)CCC(N)C(=O)O", ["Glufosinate", "Liberty", "Basta", "Phosphinothricin"]),
    ("CCOC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(Cl)cc(OC)n1", ["Chlorimuron-ethyl", "Classic"]),
    ("C#CCN1C(=O)COc2cc(N3C(=O)C4=C(CCCC4)C3=O)c(F)cc21", ["Flumioxazin", "Valor", "Chateau"]),
    ("CCOC(=O)C(C)Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1", ["Quizalofop-P-ethyl", "Assure II", "Targa"]),
    ("CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", ["Tebuconazole", "Folicur"]),
    ("O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1", ["Imidacloprid", "Admire", "Gaucho", "Confidor"]),
    ("Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1", ["Celecoxib", "Celebrex"]),
    ("CC(C)Cc1ccc(C(C)C(=O)O)cc1", ["Ibuprofen", "Advil", "Motrin"]),
    ("CN1C=NC2=C1C(=O)N(C(=O)N2C)C", ["Caffeine", "1,3,7-Trimethylxanthine", "Guaranine"]),
]
_CURATED_SYNONYMS_BY_CONN: Optional[Dict[str, List[str]]] = None
_SYN_NOISE_RE = re.compile(
    r"^(?:SCHEMBL|DTXSID|CHEMBL|AKOS|ZINC|UNII-|NCGC|MLS|CAS-|MFCD|EINECS|BRN|CCG|KS-|HMS|STK|BCP|EN300|SY|DB-?)\d*|^\d[\d-]+$"
)


def _get_curated_synonyms_map() -> Dict[str, List[str]]:
    global _CURATED_SYNONYMS_BY_CONN
    if _CURATED_SYNONYMS_BY_CONN is None:
        built: Dict[str, List[str]] = {}
        for raw_smi, names in _CURATED_SYNONYMS_RAW:
            try:
                _, _, ik, _ = standardize_smiles(raw_smi)
                if ik:
                    built[ik[:14]] = names
            except ValueError:
                continue
        _CURATED_SYNONYMS_BY_CONN = built
    return _CURATED_SYNONYMS_BY_CONN


def lookup_compound_synonyms(
    conn: sqlite3.Connection,
    smiles: str,
    limit: int = 8,
) -> Dict[str, Any]:
    """Return curated trade/common names plus cached PubChem synonyms for a SMILES string."""
    _, canon, inchikey, _ = standardize_smiles(smiles)
    cache_key = f"synonyms:v1:{inchikey}"
    cached = load_cache(conn, cache_key, ttl_seconds=2592000)
    if isinstance(cached, dict) and isinstance(cached.get("synonyms"), list):
        return {
            "smiles": smiles,
            "canonical_smiles": canon,
            "inchikey": inchikey,
            "synonyms": cached["synonyms"][:limit],
            "source": cached.get("source") or "cache",
        }

    conn_block = inchikey[:14] if inchikey else ""
    curated = list(_get_curated_synonyms_map().get(conn_block, []))
    merged: List[str] = []
    seen_lower = set()

    def _add_name(raw_name: str) -> None:
        clean = raw_name.strip()
        if not clean or len(clean) > 48 or ";" in clean or _SYN_NOISE_RE.match(clean.upper()):
            return
        low = clean.lower()
        if low in seen_lower:
            return
        seen_lower.add(low)
        merged.append(clean)

    for nm in curated:
        _add_name(nm)

    source = "curated" if merged else "none"
    if len(merged) < 3:
        try:
            r = requests.post(
                f"{PUBCHEM_BASE}/compound/smiles/synonyms/JSON",
                data={"smiles": canon},
                headers=_HEADERS,
                timeout=4.0,
            )
            if r.status_code == 200:
                info_list = ((r.json() or {}).get("InformationList") or {}).get("Information") or []
                for block in info_list:
                    for syn in block.get("Synonym") or []:
                        _add_name(str(syn))
                        if len(merged) >= max(limit, 10):
                            break
                if merged:
                    source = "curated+pubchem" if curated else "pubchem"
        except (requests.RequestException, ValueError):
            pass

    payload = {
        "smiles": smiles,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "synonyms": merged[:limit],
        "source": source,
    }
    save_cache(conn, cache_key, payload)
    return payload
