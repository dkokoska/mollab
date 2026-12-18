import csv
from datetime import datetime, timezone
import io
import json
import math
import re
import sqlite3
import statistics
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem

from .admet import predict_admet_batch
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, render_svg, standardize_smiles
from .external import resolve_compound_name
from .mmp import _attach_substituent, _normalize_dummy_maps, discover_mmps
from .opsin import looks_like_systematic_iupac

_UNIT_MOLAR_MULT = {
    "pm": 1e-12,
    "nm": 1e-9,
    "um": 1e-6,
    "µm": 1e-6,
    "μm": 1e-6,
    "mm": 1e-3,
    "m": 1.0,
}

_NUM_RE = re.compile(r"([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)")
_PATENT_CLEAN_RE = re.compile(r"[^A-Za-z0-9]")
_GENERIC_COMPOUND_ID_RE = re.compile(
    r"^(compound|cmpd|example|ex|analog|analogue|entry|derivative|inhibitor|herbicide|fungicide|insecticide|mol|item|no\.?|table)[\s\-_#]*[0-9a-zA-Z]+$",
    re.IGNORECASE,
)
_SHORT_ALNUM_CODE_RE = re.compile(r"^[A-Za-z]{0,3}[-_]?[0-9]+[A-Za-z]{0,3}$")


def _is_resolvable_chemical_name(term: str) -> bool:
    """Return True only when term looks like a real chemical/trivial/IUPAC name rather than a broken SMILES or table ID."""
    clean = (term or "").strip()
    if len(clean) < 3:
        return False
    if looks_like_systematic_iupac(clean):
        return True
    if " " not in clean:
        if any(ch in clean for ch in "=#()[]@\\/*_"):
            return False
        if (
            re.match(r"^[A-Za-z0-9+\-.=%]+$", clean)
            and any(ch.isdigit() for ch in clean)
            and re.search(r"[cnopsCNOPS][0-9]", clean)
        ):
            return False
    if _GENERIC_COMPOUND_ID_RE.match(clean) or _SHORT_ALNUM_CODE_RE.match(clean):
        return False
    return True


def normalize_patent_url(patent_number: str) -> Tuple[str, str]:
    """Normalize a patent identifier (US/WO/EP/CN/JP/KR...) into a Google Patents URL."""
    cleaned = _PATENT_CLEAN_RE.sub("", (patent_number or "").strip()).upper()
    if len(cleaned) < 6 or len(cleaned) > 20 or not any(ch.isdigit() for ch in cleaned):
        raise ValueError("Enter a valid patent number (e.g. US11234567B2, WO2024012345A1, EP3901122B1).")
    return cleaned, f"https://patents.google.com/patent/{cleaned}/en"


def parse_pchembl_from_assay(
    assay_value: str,
    assay_units: str = "",
    assay_type: str = "",
) -> Optional[float]:
    """Estimate pChEMBL (-log10 M) from textual bioassay measurements (IC50, Ki, Kd, EC50, pIC50)."""
    val_str = (assay_value or "").strip()
    if not val_str:
        return None
    m = _NUM_RE.search(val_str.replace(",", ""))
    if not m:
        return None
    try:
        num = float(m.group(1))
    except ValueError:
        return None

    clean_type = (assay_type or "").strip().lower()
    clean_units = (assay_units or "").strip().lower()
    if not clean_units:
        for u_tok in ("pm", "nm", "um", "µm", "μm", "mm", "m"):
            if val_str.lower().endswith(u_tok):
                clean_units = u_tok
                break

    if clean_type in {"pic50", "pki", "pkd", "pec50", "pchembl"} or clean_units in {"log", "pchembl"}:
        if 2.0 <= num <= 14.0:
            return round(num, 2)
        return None

    mult = _UNIT_MOLAR_MULT.get(clean_units)
    if mult is None or num <= 0:
        return None

    molar = num * mult
    if molar <= 0:
        return None
    pchem = -math.log10(molar)
    if not (1.0 <= pchem <= 14.0):
        return None
    return round(pchem, 2)


def render_markush_svg(core_smiles: str) -> str:
    """Render a 2D SVG for a Markush scaffold core SMILES (including [*:1] vectors)."""
    raw = (core_smiles or "").strip()
    if not raw:
        return ""
    try:
        mol = Chem.MolFromSmiles(raw)
        if mol is None:
            return ""
        return render_svg(mol, width=300, height=170)
    except Exception:
        return ""


def _compute_lle(pchembl_est: Optional[float], clogp: float) -> Optional[float]:
    if pchembl_est is None:
        return None
    try:
        return round(float(pchembl_est) - float(clogp), 2)
    except Exception:
        return None


def build_validated_doc2mol_compound(
    conn: sqlite3.Connection,
    *,
    compound_id: str,
    name: str,
    smiles: str,
    r_group_label: str = "",
    assay_type: str = "",
    assay_value: str = "",
    assay_units: str = "",
    pchembl_est: Optional[float] = None,
    notes: str = "",
    allow_external_lookup: bool = True,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Validate SMILES (with PubChem name fallback) and build a curated Doc2Mol compound record."""
    cid = (compound_id or "").strip() or "Cmpd"
    cname = (name or cid).strip()
    raw_smi = (smiles or "").strip()

    prof = None
    if raw_smi:
        try:
            prof = compute_full_rdkit_profile(raw_smi, name=f"{cid}: {cname}" if cid != cname else cname)
        except ValueError:
            prof = None

    if prof is None and allow_external_lookup:
        lookup_term = cname if len(cname) >= 3 and (cname != cid or not raw_smi) else raw_smi
        if lookup_term and _is_resolvable_chemical_name(lookup_term):
            try:
                resolved = resolve_compound_name(conn, lookup_term)
                prof = compute_full_rdkit_profile(resolved["canonical_smiles"], name=cname)
            except Exception:
                prof = None

    if prof is None and allow_external_lookup and raw_smi and raw_smi != cname and _is_resolvable_chemical_name(raw_smi):
        try:
            resolved = resolve_compound_name(conn, raw_smi)
            prof = compute_full_rdkit_profile(resolved["canonical_smiles"], name=cname)
        except Exception:
            prof = None

    if prof is None:
        return None, f"Invalid or unresolved SMILES '{raw_smi[:40]}'"

    prof.pop("mol", None)
    canon = prof["canonical_smiles"]
    d = prof["descriptors"]

    f_pchem: Optional[float] = None
    if pchembl_est is not None:
        try:
            f_pchem = round(float(pchembl_est), 2)
        except Exception:
            f_pchem = None
    if f_pchem is None:
        f_pchem = parse_pchembl_from_assay(assay_value, assay_units, assay_type)

    return {
        "compound_id": cid,
        "name": cname,
        "canonical_smiles": canon,
        "svg": prof["svg"],
        "r_group_label": (r_group_label or "").strip(),
        "assay_type": (assay_type or "").strip(),
        "assay_value": (assay_value or "").strip(),
        "assay_units": (assay_units or "").strip(),
        "pchembl_est": f_pchem,
        "lle": _compute_lle(f_pchem, float(d["clogp"])),
        "notes": (notes or "").strip(),
        "mw": d["mw"],
        "clogp": d["clogp"],
        "tpsa": d["tpsa"],
        "qed": d["qed"],
        "sa_score": d["sa_score"],
        "lipinski_pass": bool(prof["rules"]["lipinski_pass"]),
        "alerts_count": len(prof.get("alerts") or []),
    }, None


def _row_to_extraction_payload(row: sqlite3.Row) -> Dict[str, Any]:
    payload = json.loads(row["payload_json"])
    payload["id"] = int(row["id"])
    payload["source_ref"] = row["source_ref"] or payload.get("source_ref") or ""
    payload["markush_core_smiles"] = payload.get("markush_core_smiles") or ""
    if payload["markush_core_smiles"] and not payload.get("markush_core_svg"):
        payload["markush_core_svg"] = render_markush_svg(payload["markush_core_smiles"])
    else:
        payload.setdefault("markush_core_svg", "")
    payload.setdefault("unparsed_entries", [])
    payload.setdefault("unparsed_items", [])
    payload["validated_count"] = len(payload.get("compounds") or [])
    payload["created_at"] = row["created_at"]
    payload["updated_at"] = row["updated_at"]
    return payload


def save_doc2mol_extraction(
    conn: sqlite3.Connection,
    payload: Dict[str, Any],
    source_ref: str = "",
) -> Dict[str, Any]:
    """Persist a Doc2Mol extraction to SQLite and return the stored payload with id."""
    now = datetime.now(timezone.utc).isoformat()
    clean_payload = dict(payload)
    clean_payload["source_ref"] = source_ref or clean_payload.get("source_ref") or ""
    clean_payload["validated_count"] = len(clean_payload.get("compounds") or [])
    unparsed_count = len(clean_payload.get("unparsed_items") or clean_payload.get("unparsed_entries") or [])

    cur = conn.execute(
        """
        INSERT INTO mollab_doc2mol_extractions (
            document_title, source_type, source_ref, target_name, assay_summary,
            markush_core_smiles, validated_count, unparsed_count, model,
            payload_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            clean_payload.get("document_title") or "Extracted Document",
            clean_payload.get("source_type") or "",
            clean_payload["source_ref"],
            clean_payload.get("target_name") or "",
            clean_payload.get("assay_summary") or "",
            clean_payload.get("markush_core_smiles") or "",
            clean_payload["validated_count"],
            unparsed_count,
            clean_payload.get("model") or "",
            json.dumps(clean_payload),
            now,
            now,
        ),
    )
    conn.commit()
    ext_id = int(cur.lastrowid)
    clean_payload["id"] = ext_id
    clean_payload["created_at"] = now
    clean_payload["updated_at"] = now
    return clean_payload


def list_doc2mol_extractions(conn: sqlite3.Connection, limit: int = 30) -> List[Dict[str, Any]]:
    """List saved Doc2Mol extraction summaries most recently updated first."""
    rows = conn.execute(
        """
        SELECT id, document_title, source_type, source_ref, target_name,
               validated_count, unparsed_count, model, created_at, updated_at
        FROM mollab_doc2mol_extractions
        ORDER BY updated_at DESC, id DESC
        LIMIT ?
        """,
        (max(1, min(100, int(limit))),),
    ).fetchall()
    return [dict(r) for r in rows]


def get_doc2mol_extraction(conn: sqlite3.Connection, extraction_id: int) -> Optional[Dict[str, Any]]:
    """Fetch a full saved Doc2Mol extraction payload by ID."""
    row = conn.execute(
        "SELECT * FROM mollab_doc2mol_extractions WHERE id = ?",
        (int(extraction_id),),
    ).fetchone()
    if not row:
        return None
    return _row_to_extraction_payload(row)


def delete_doc2mol_extraction(conn: sqlite3.Connection, extraction_id: int) -> bool:
    """Delete a saved Doc2Mol extraction by ID."""
    cur = conn.execute("DELETE FROM mollab_doc2mol_extractions WHERE id = ?", (int(extraction_id),))
    conn.commit()
    return cur.rowcount > 0


def _persist_updated_extraction(
    conn: sqlite3.Connection,
    extraction_id: int,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    payload["validated_count"] = len(payload.get("compounds") or [])
    unparsed_items = payload.get("unparsed_items") or []
    unparsed_entries = payload.get("unparsed_entries") or []
    unparsed_count = max(len(unparsed_items), len(unparsed_entries))
    payload["updated_at"] = now

    conn.execute(
        """
        UPDATE mollab_doc2mol_extractions
        SET markush_core_smiles = ?,
            validated_count = ?,
            unparsed_count = ?,
            payload_json = ?,
            updated_at = ?
        WHERE id = ?
        """,
        (
            payload.get("markush_core_smiles") or "",
            payload["validated_count"],
            unparsed_count,
            json.dumps(payload),
            now,
            int(extraction_id),
        ),
    )
    conn.commit()
    return get_doc2mol_extraction(conn, extraction_id) or payload


def _drop_unparsed_at_index(payload: Dict[str, Any], idx: Optional[int]) -> None:
    if idx is None or idx < 0:
        return
    items = list(payload.get("unparsed_items") or [])
    entries = list(payload.get("unparsed_entries") or [])
    if idx < len(items):
        items.pop(idx)
        payload["unparsed_items"] = items
    if idx < len(entries):
        entries.pop(idx)
        payload["unparsed_entries"] = entries


def repair_doc2mol_extraction(
    conn: sqlite3.Connection,
    extraction_id: int,
    req: Dict[str, Any],
) -> Dict[str, Any]:
    """Apply an inline compound repair, Markush R-group attachment, core update, or unparsed dismissal."""
    payload = get_doc2mol_extraction(conn, extraction_id)
    if payload is None:
        raise KeyError(f"Extraction #{extraction_id} not found.")

    action = (req.get("action") or "upsert").strip().lower()
    compounds: List[Dict[str, Any]] = list(payload.get("compounds") or [])

    if action == "update_core":
        new_core = (req.get("markush_core_smiles") or "").strip()
        if new_core:
            core_mol = Chem.MolFromSmiles(new_core)
            if core_mol is None:
                raise ValueError("Invalid Markush core SMILES syntax.")
            payload["markush_core_smiles"] = new_core
            payload["markush_core_svg"] = render_markush_svg(new_core)
        else:
            payload["markush_core_smiles"] = ""
            payload["markush_core_svg"] = ""
        return _persist_updated_extraction(conn, extraction_id, payload)

    if action == "dismiss_unparsed":
        _drop_unparsed_at_index(payload, req.get("unparsed_index"))
        return _persist_updated_extraction(conn, extraction_id, payload)

    if action == "remove_compound":
        target_canon = (req.get("replace_canonical_smiles") or req.get("smiles") or "").strip()
        target_cid = (req.get("compound_id") or "").strip()
        payload["compounds"] = [
            c
            for c in compounds
            if not (
                (target_canon and c.get("canonical_smiles") == target_canon)
                or (not target_canon and target_cid and c.get("compound_id") == target_cid)
            )
        ]
        return _persist_updated_extraction(conn, extraction_id, payload)

    target_smiles = (req.get("smiles") or "").strip()
    if action == "attach_markush":
        core_smi = (req.get("markush_core_smiles") or payload.get("markush_core_smiles") or "").strip()
        r_smi = (req.get("r_group_smiles") or "").strip()
        if not core_smi:
            raise ValueError("Provide a Markush core SMILES with an attachment point such as [*:1].")
        if not r_smi:
            raise ValueError("Provide an R-group SMILES substituent to attach.")
        core_mol = Chem.MolFromSmiles(core_smi)
        if core_mol is None:
            raise ValueError("Invalid Markush core SMILES syntax.")
        core_mol = _normalize_dummy_maps(core_mol)
        if not any(a.GetAtomicNum() == 0 for a in core_mol.GetAtoms()):
            raise ValueError("Markush core must contain an attachment dummy atom ([*:1] or *).")
        attached_mol = _attach_substituent(core_mol, 1, r_smi)
        target_smiles = Chem.MolToSmiles(attached_mol, isomericSmiles=True)
        payload["markush_core_smiles"] = core_smi
        payload["markush_core_svg"] = render_markush_svg(core_smi)

    cid = (req.get("compound_id") or "").strip() or f"Cmpd-{len(compounds) + 1}"
    cname = (req.get("name") or cid).strip()
    rebuilt, err = build_validated_doc2mol_compound(
        conn,
        compound_id=cid,
        name=cname,
        smiles=target_smiles,
        r_group_label=req.get("r_group_label") or "",
        assay_type=req.get("assay_type") or "",
        assay_value=req.get("assay_value") or "",
        assay_units=req.get("assay_units") or "",
        pchembl_est=req.get("pchembl_est"),
        notes=req.get("notes") or "",
    )
    if rebuilt is None:
        raise ValueError(err or "Could not parse or resolve repaired structure.")

    replace_canon = (req.get("replace_canonical_smiles") or "").strip()
    replaced = False
    next_compounds: List[Dict[str, Any]] = []
    for existing in compounds:
        if replace_canon and existing.get("canonical_smiles") == replace_canon:
            next_compounds.append(rebuilt)
            replaced = True
            continue
        if existing.get("canonical_smiles") == rebuilt["canonical_smiles"]:
            if not replaced:
                next_compounds.append(rebuilt)
                replaced = True
            continue
        next_compounds.append(existing)
    if not replaced:
        next_compounds.append(rebuilt)

    payload["compounds"] = next_compounds
    _drop_unparsed_at_index(payload, req.get("unparsed_index"))
    return _persist_updated_extraction(conn, extraction_id, payload)


def analyze_doc2mol_series(
    conn: sqlite3.Connection,
    extraction_id: int,
    force_admet: bool = False,
) -> Dict[str, Any]:
    """Run batch ADMET-AI screening, LLE scoring, pairwise activity cliffs, and 1-cut MMPs on an extracted series."""
    payload = get_doc2mol_extraction(conn, extraction_id)
    if payload is None:
        raise KeyError(f"Extraction #{extraction_id} not found.")

    compounds: List[Dict[str, Any]] = [dict(c) for c in (payload.get("compounds") or [])]
    smiles_list = [c["canonical_smiles"] for c in compounds if c.get("canonical_smiles")]
    admet_map = predict_admet_batch(conn, smiles_list, force=force_admet) if smiles_list else {}

    admet_device = ""
    admet_available = False
    enriched: List[Dict[str, Any]] = []
    mmp_rows: List[Dict[str, Any]] = []

    for c in compounds:
        canon = c.get("canonical_smiles", "")
        if c.get("pchembl_est") is None:
            c["pchembl_est"] = parse_pchembl_from_assay(
                c.get("assay_value", ""), c.get("assay_units", ""), c.get("assay_type", "")
            )
        c["lle"] = _compute_lle(c.get("pchembl_est"), float(c.get("clogp") or 0.0))

        ad_blk = admet_map.get(canon) or {}
        if ad_blk.get("available"):
            admet_available = True
            if not admet_device:
                admet_device = str(ad_blk.get("device") or "")
        raw = ad_blk.get("raw") or {}
        if raw:
            c["herg_prob"] = round(float(raw["hERG"]), 3) if "hERG" in raw else c.get("herg_prob")
            c["dili_prob"] = round(float(raw["DILI"]), 3) if "DILI" in raw else c.get("dili_prob")
            c["ames_prob"] = round(float(raw["AMES"]), 3) if "AMES" in raw else c.get("ames_prob")
            c["bbb_prob"] = round(float(raw["BBB_Martins"]), 3) if "BBB_Martins" in raw else c.get("bbb_prob")
            c["bioavailability_prob"] = (
                round(float(raw["Bioavailability_Ma"]), 3)
                if "Bioavailability_Ma" in raw
                else c.get("bioavailability_prob")
            )
            c["solubility_log_s"] = (
                round(float(raw["Solubility_AqSolDB"]), 3)
                if "Solubility_AqSolDB" in raw
                else c.get("solubility_log_s")
            )

        enriched.append(c)
        mmp_rows.append(
            {
                "name": f"{c.get('compound_id', '')}: {c.get('name', '')}".strip(": "),
                "canonical_smiles": canon,
                "qed": float(c.get("qed") or 0.0),
                "clogp": float(c.get("clogp") or 0.0),
                "tpsa": float(c.get("tpsa") or 0.0),
                "herg_prob": c.get("herg_prob"),
                "dili_prob": c.get("dili_prob"),
                "pbpk_bioavail_pct": (
                    round(float(c["bioavailability_prob"]) * 100.0, 1)
                    if c.get("bioavailability_prob") is not None
                    else None
                ),
            }
        )

    payload["compounds"] = enriched
    _persist_updated_extraction(conn, extraction_id, payload)

    # Activity Cliff detection across potent compounds (Morgan Tanimoto >= 0.50 & |delta pChEMBL| >= 0.8)
    potent = [c for c in enriched if c.get("pchembl_est") is not None]
    fps: Dict[str, Any] = {}
    for c in potent:
        mol = Chem.MolFromSmiles(c["canonical_smiles"])
        if mol is not None:
            morgan, _ = compute_morgan_and_maccs(mol)
            fps[c["canonical_smiles"]] = morgan

    cliffs: List[Dict[str, Any]] = []
    for i in range(len(potent)):
        ca = potent[i]
        fpa = fps.get(ca["canonical_smiles"])
        if fpa is None:
            continue
        for j in range(i + 1, len(potent)):
            cb = potent[j]
            fpb = fps.get(cb["canonical_smiles"])
            if fpb is None:
                continue
            sim = float(DataStructs.TanimotoSimilarity(fpa, fpb))
            delta = abs(float(cb["pchembl_est"]) - float(ca["pchembl_est"]))
            if sim >= 0.50 and delta >= 0.8:
                sali = delta / max(0.05, 1.0 - sim + 0.05)
                # Orient cliff from lower potency (A) -> higher potency (B)
                low, high = (ca, cb) if float(ca["pchembl_est"]) <= float(cb["pchembl_est"]) else (cb, ca)
                cliffs.append(
                    {
                        "compound_a_id": low["compound_id"],
                        "compound_a_name": low["name"],
                        "compound_a_smiles": low["canonical_smiles"],
                        "pchembl_a": float(low["pchembl_est"]),
                        "compound_b_id": high["compound_id"],
                        "compound_b_name": high["name"],
                        "compound_b_smiles": high["canonical_smiles"],
                        "pchembl_b": float(high["pchembl_est"]),
                        "tanimoto": round(sim, 3),
                        "delta_pchembl": round(delta, 2),
                        "sali": round(sali, 2),
                    }
                )
    cliffs.sort(key=lambda item: item["sali"], reverse=True)

    mmps = discover_mmps(mmp_rows)[:12]

    pvals = [float(c["pchembl_est"]) for c in potent]
    lvals = [float(c["lle"]) for c in enriched if c.get("lle") is not None]
    lipinski_pct = round(100.0 * sum(1 for c in enriched if c.get("lipinski_pass")) / len(enriched), 1) if enriched else 0.0
    safe_admet_count = sum(
        1
        for c in enriched
        if c.get("herg_prob") is not None
        and c.get("dili_prob") is not None
        and float(c["herg_prob"]) < 0.5
        and float(c["dili_prob"]) < 0.5
    )

    return {
        "extraction_id": int(extraction_id),
        "admet_device": admet_device,
        "admet_available": admet_available,
        "compounds": enriched,
        "activity_cliffs": cliffs[:10],
        "mmps": mmps,
        "summary": {
            "total_compounds": len(enriched),
            "with_potency": len(potent),
            "median_pchembl": round(statistics.median(pvals), 2) if pvals else None,
            "best_pchembl": round(max(pvals), 2) if pvals else None,
            "best_lle": round(max(lvals), 2) if lvals else None,
            "lipinski_pass_pct": lipinski_pct,
            "safe_admet_count": safe_admet_count,
            "activity_cliff_count": len(cliffs),
            "mmp_count": len(mmps),
        },
    }


def build_doc2mol_sdf(compounds: List[Dict[str, Any]], include_3d: bool = False) -> str:
    """Serialize curated Doc2Mol compounds to an SDF string with bioassay and ADMET SD tags."""
    if not compounds:
        raise ValueError("Supply at least one compound to export.")
    blocks: List[str] = []
    for item in compounds[:100]:
        smiles = (item.get("canonical_smiles") or "").strip()
        if not smiles:
            continue
        mol, canon, inchikey, _ = standardize_smiles(smiles)
        out_mol = Chem.AddHs(mol) if include_3d else Chem.Mol(mol)
        if include_3d:
            params = AllChem.ETKDGv3()
            params.randomSeed = 42
            cid = AllChem.EmbedMolecule(out_mol, params)
            if cid >= 0:
                try:
                    AllChem.MMFFOptimizeMolecule(out_mol, confId=cid, maxIters=200)
                except Exception:
                    pass
        title = f"{item.get('compound_id', '')}_{item.get('name', '')}".strip("_") or canon
        out_mol.SetProp("_Name", title[:60])
        mb = Chem.MolToMolBlock(out_mol)

        tag_pairs = [
            ("Compound_ID", item.get("compound_id", "")),
            ("Name", item.get("name", "")),
            ("Canonical_SMILES", canon),
            ("InChIKey", inchikey),
            ("R_Group", item.get("r_group_label", "")),
            ("Assay_Type", item.get("assay_type", "")),
            ("Assay_Value", item.get("assay_value", "")),
            ("Assay_Units", item.get("assay_units", "")),
            ("pChEMBL_Est", item.get("pchembl_est")),
            ("LLE", item.get("lle")),
            ("MW", item.get("mw")),
            ("cLogP", item.get("clogp")),
            ("TPSA", item.get("tpsa")),
            ("QED", item.get("qed")),
            ("SA_Score", item.get("sa_score")),
            ("Lipinski_Pass", item.get("lipinski_pass")),
            ("Alerts_Count", item.get("alerts_count")),
            ("hERG_Prob", item.get("herg_prob")),
            ("DILI_Prob", item.get("dili_prob")),
            ("AMES_Prob", item.get("ames_prob")),
            ("BBB_Prob", item.get("bbb_prob")),
            ("Bioavailability_Prob", item.get("bioavailability_prob")),
            ("Solubility_LogS", item.get("solubility_log_s")),
            ("Notes", item.get("notes", "")),
        ]
        props = "".join(
            f">  <{k}>\n{v}\n\n"
            for k, v in tag_pairs
            if v is not None and str(v).strip() != ""
        )
        blocks.append(f"{mb}{props}$$$$\n")

    if not blocks:
        raise ValueError("No valid structures available for SDF export.")
    return "".join(blocks)


def build_doc2mol_csv(compounds: List[Dict[str, Any]]) -> str:
    """Serialize curated Doc2Mol compounds to CSV including RDKit descriptors, assays, and ADMET columns."""
    if not compounds:
        raise ValueError("Supply at least one compound to export.")
    fieldnames = [
        "compound_id",
        "name",
        "canonical_smiles",
        "r_group_label",
        "assay_type",
        "assay_value",
        "assay_units",
        "pchembl_est",
        "lle",
        "mw",
        "clogp",
        "tpsa",
        "qed",
        "sa_score",
        "lipinski_pass",
        "alerts_count",
        "herg_prob",
        "dili_prob",
        "ames_prob",
        "bbb_prob",
        "bioavailability_prob",
        "solubility_log_s",
        "notes",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for c in compounds[:100]:
        writer.writerow({k: c.get(k, "") if c.get(k) is not None else "" for k in fieldnames})
    return buf.getvalue()
