"""2D Substructure & Tanimoto Similarity Search across Local Library, Reference Deck & PubChem."""

from __future__ import annotations

import json
import sqlite3
import urllib.parse
import urllib.request
from typing import Any, Dict, List

from rdkit import Chem, DataStructs
from rdkit.Chem import Crippen, Descriptors, rdMolDescriptors

from .chem import compute_morgan_and_maccs, render_svg
from .db import get_mollab_connection, load_cache, save_cache
from .models import StructureSearchRequest


def run_structure_search(payload: StructureSearchRequest) -> Dict[str, Any]:
    raw_q = (payload.query_smiles or "").strip()
    mode = (payload.mode or "substructure").strip().lower()
    if mode not in ("substructure", "similarity"):
        raise ValueError(f"Unsupported search mode '{mode}'. Use 'substructure' or 'similarity'.")
    source = (payload.source or "library").strip().lower()
    if source not in ("library", "pubchem"):
        raise ValueError(f"Unsupported search source '{source}'. Use 'library' or 'pubchem'.")

    q_mol = Chem.MolFromSmiles(raw_q)
    q_smarts = None
    if q_mol is None and mode == "substructure":
        q_smarts = Chem.MolFromSmarts(raw_q)
    if q_mol is None and q_smarts is None:
        raise ValueError(f"Invalid query SMILES/SMARTS: '{raw_q}'.")

    canon_q = Chem.MolToSmiles(q_mol) if q_mol is not None else raw_q
    q_pattern = q_mol if q_mol is not None else q_smarts
    q_fp = compute_morgan_and_maccs(q_mol)[0] if q_mol is not None else None
    highlight_color = (0.13, 0.83, 0.93)

    limit = max(1, min(int(payload.limit), 50))
    threshold = max(0.05, min(float(payload.threshold), 1.0))
    warnings: List[str] = []

    if source == "pubchem":
        if q_mol is None:
            raise ValueError("PubChem live search requires a valid SMILES structure (not raw SMARTS).")
        conn = get_mollab_connection()
        try:
            cache_key = f"structsearch:{mode}:{canon_q}:{int(round(threshold * 100))}:{limit}"
            cached_payload = load_cache(conn, cache_key, ttl_seconds=86400)
            if isinstance(cached_payload, dict):
                cached_payload["cached"] = True
                return cached_payload

            encoded = urllib.parse.quote(canon_q, safe="")
            if mode == "substructure":
                cid_url = f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/fastsubstructure/smiles/{encoded}/cids/JSON?MaxRecords={min(limit, 15)}"
            else:
                pct = max(50, min(99, int(round(threshold * 100))))
                cid_url = f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/fastsimilarity_2d/smiles/{encoded}/cids/JSON?Threshold={pct}&MaxRecords={min(limit, 15)}"

            cids: List[int] = []
            try:
                req = urllib.request.Request(cid_url, headers={"User-Agent": "MolLab/2.10 (educational)"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read().decode("utf-8", errors="replace"))
                    cids = [int(c) for c in (data.get("IdentifierList", {}).get("CID") or []) if c][: min(limit, 12)]
            except Exception as exc:
                warnings.append(f"PubChem lookup unavailable ({exc}). Try 'My Library' search offline.")
                return {
                    "query_smiles": canon_q,
                    "mode": mode,
                    "source": source,
                    "total_searched": 0,
                    "hit_count": 0,
                    "cached": False,
                    "warnings": warnings,
                    "hits": [],
                }

            hits: List[Dict[str, Any]] = []
            if cids:
                cid_str = ",".join(str(c) for c in cids)
                prop_url = (
                    f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/{cid_str}"
                    "/property/Title,CanonicalSMILES,IsomericSMILES,MolecularFormula,MolecularWeight,XLogP/JSON"
                )
                try:
                    req2 = urllib.request.Request(prop_url, headers={"User-Agent": "MolLab/2.10 (educational)"})
                    with urllib.request.urlopen(req2, timeout=10) as resp2:
                        pdata = json.loads(resp2.read().decode("utf-8", errors="replace"))
                        props = pdata.get("PropertyTable", {}).get("Properties") or []
                except Exception as exc:
                    warnings.append(f"Could not fetch PubChem properties ({exc}).")
                    props = []

                for p in props:
                    cid = int(p.get("CID") or 0)
                    smi = str(p.get("IsomericSMILES") or p.get("CanonicalSMILES") or p.get("ConnectivitySMILES") or "").strip()
                    if not smi:
                        continue
                    mol = Chem.MolFromSmiles(smi)
                    if mol is None:
                        continue
                    matched_atoms: List[int] = []
                    if mode == "substructure" and q_pattern is not None:
                        match = mol.GetSubstructMatch(q_pattern)
                        if match:
                            matched_atoms = list(match)
                    sim_pct = 0.0
                    if q_fp is not None:
                        fp = compute_morgan_and_maccs(mol)[0]
                        sim_pct = round(float(DataStructs.TanimotoSimilarity(q_fp, fp)) * 100.0, 1)
                    if matched_atoms:
                        svg = render_svg(
                            mol,
                            highlight_atoms=matched_atoms,
                            highlight_atom_colors={a: highlight_color for a in matched_atoms},
                            width=240,
                            height=150,
                        )
                    else:
                        svg = render_svg(mol, width=240, height=150)
                    hits.append({
                        "name": str(p.get("Title") or f"CID {cid}"),
                        "smiles": Chem.MolToSmiles(mol),
                        "inchikey": "",
                        "formula": str(p.get("MolecularFormula") or rdMolDescriptors.CalcMolFormula(mol)),
                        "mw": round(float(p.get("MolecularWeight") or Descriptors.MolWt(mol)), 2),
                        "clogp": round(float(p.get("XLogP") if p.get("XLogP") is not None else Crippen.MolLogP(mol)), 2),
                        "similarity_pct": sim_pct,
                        "matched_atoms": matched_atoms,
                        "source_label": "PubChem Live",
                        "project_name": "",
                        "moa_group": "",
                        "pubchem_cid": cid,
                        "svg": svg,
                    })

            hits.sort(key=lambda h: (-float(h["similarity_pct"]), h["name"].lower()))
            result = {
                "query_smiles": canon_q,
                "mode": mode,
                "source": source,
                "total_searched": len(cids),
                "hit_count": len(hits),
                "cached": False,
                "warnings": warnings,
                "hits": hits[:limit],
            }
            if hits:
                save_cache(conn, cache_key, result)
            return result
        finally:
            conn.close()

    # Local Library + Reference Deck search
    conn = get_mollab_connection()
    try:
        candidates: List[Dict[str, Any]] = []
        seen_keys: set[str] = set()

        if payload.project_id is not None:
            comp_rows = conn.execute(
                """
                SELECT c.name, c.canonical_smiles, c.inchikey,
                       COALESCE(p.name, '') AS project_name
                FROM mollab_compounds c
                LEFT JOIN mollab_projects p ON p.id = c.project_id
                WHERE c.project_id = ?
                """,
                (int(payload.project_id),),
            ).fetchall()
        else:
            comp_rows = conn.execute(
                """
                SELECT c.name, c.canonical_smiles, c.inchikey,
                       COALESCE(p.name, '') AS project_name
                FROM mollab_compounds c
                LEFT JOIN mollab_projects p ON p.id = c.project_id
                """
            ).fetchall()

        for row in comp_rows:
            smi = str(row["canonical_smiles"] or "").strip()
            if not smi or smi in seen_keys:
                continue
            seen_keys.add(smi)
            candidates.append({
                "name": str(row["name"] or smi),
                "smiles": smi,
                "inchikey": str(row["inchikey"] or ""),
                "moa_group": "",
                "project_name": str(row["project_name"] or ""),
                "source_label": "Saved Library",
                "priority": 0,
            })

        if payload.project_id is None:
            try:
                moa_rows = conn.execute(
                    """
                    SELECT active_name, canonical_smiles, inchikey, system, group_code
                    FROM mollab_agro_moa
                    WHERE canonical_smiles != ''
                    LIMIT 1200
                    """
                ).fetchall()
                for row in moa_rows:
                    smi = str(row["canonical_smiles"] or "").strip()
                    if not smi or smi in seen_keys:
                        continue
                    seen_keys.add(smi)
                    mg = f"{row['system'] or ''} {row['group_code'] or ''}".strip()
                    candidates.append({
                        "name": str(row["active_name"] or smi),
                        "smiles": smi,
                        "inchikey": str(row["inchikey"] or ""),
                        "moa_group": mg,
                        "project_name": "",
                        "source_label": "Reference Deck",
                        "priority": 1,
                    })
            except sqlite3.Error:
                pass

        total_searched = len(candidates)
        scored: List[tuple[int, float, Dict[str, Any], Any, List[int]]] = []
        for cand in candidates:
            mol = Chem.MolFromSmiles(cand["smiles"])
            if mol is None:
                continue
            matched_atoms: List[int] = []
            sim_pct = 0.0
            if q_fp is not None:
                fp = compute_morgan_and_maccs(mol)[0]
                sim_pct = round(float(DataStructs.TanimotoSimilarity(q_fp, fp)) * 100.0, 1)

            if mode == "substructure":
                if q_pattern is None:
                    continue
                match = mol.GetSubstructMatch(q_pattern)
                if not match:
                    continue
                matched_atoms = list(match)
            else:
                if (sim_pct / 100.0) < threshold:
                    continue
            scored.append((int(cand["priority"]), -sim_pct, cand, mol, matched_atoms))

        scored.sort(key=lambda item: (item[0], item[1], item[2]["name"].lower()))
        hits_out: List[Dict[str, Any]] = []
        for _, neg_sim, cand, mol, matched_atoms in scored[:limit]:
            if matched_atoms:
                svg = render_svg(
                    mol,
                    highlight_atoms=matched_atoms,
                    highlight_atom_colors={a: highlight_color for a in matched_atoms},
                    width=240,
                    height=150,
                )
            else:
                svg = render_svg(mol, width=240, height=150)
            hits_out.append({
                "name": cand["name"],
                "smiles": cand["smiles"],
                "inchikey": cand["inchikey"],
                "formula": str(rdMolDescriptors.CalcMolFormula(mol)),
                "mw": round(float(Descriptors.MolWt(mol)), 2),
                "clogp": round(float(Crippen.MolLogP(mol)), 2),
                "similarity_pct": round(-neg_sim, 1),
                "matched_atoms": matched_atoms,
                "source_label": cand["source_label"],
                "project_name": cand["project_name"],
                "moa_group": cand["moa_group"],
                "pubchem_cid": None,
                "svg": svg,
            })

        return {
            "query_smiles": canon_q,
            "mode": mode,
            "source": source,
            "total_searched": total_searched,
            "hit_count": len(scored),
            "cached": False,
            "warnings": warnings,
            "hits": hits_out,
        }
    finally:
        conn.close()


_run_structure_search_sync = run_structure_search
