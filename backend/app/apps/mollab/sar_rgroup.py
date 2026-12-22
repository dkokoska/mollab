"""Interactive R-Group SAR Matrix decomposition (RDKit RGroupDecompose + Free-Wilson hints)."""

from __future__ import annotations

import json
import math
import sqlite3
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import rdFMCS, rdRGroupDecomposition
from rdkit.Chem.Scaffolds import MurckoScaffold

from .agro import compute_agro_profile
from .chem import compute_full_rdkit_profile, render_svg, standardize_smiles

# Clean human-readable labels for common medicinal / agrochemical R-groups
_COMMON_RGROUP_LABELS: Dict[str, str] = {
    "[H]": "-H",
    "C": "-Me",
    "CC": "-Et",
    "C(C)C": "-iPr",
    "C(F)(F)F": "-CF3",
    "F": "-F",
    "Cl": "-Cl",
    "Br": "-Br",
    "I": "-I",
    "O": "-OH",
    "OC": "-OMe",
    "CO": "-OMe",
    "OCC": "-OEt",
    "CCO": "-OEt",
    "OC(F)(F)F": "-OCF3",
    "FC(F)(F)O": "-OCF3",
    "N": "-NH2",
    "NC": "-NHMe",
    "CN": "-NHMe",
    "N(C)C": "-NMe2",
    "C#N": "-CN",
    "N(=O)=O": "-NO2",
    "[N+](=O)[O-]": "-NO2",
    "O=[N+][O-]": "-NO2",
    "C(=O)O": "-COOH",
    "O=CO": "-COOH",
    "C(=O)OC": "-COOMe",
    "C(=O)N": "-CONH2",
    "S(=O)(=O)C": "-SO2Me",
    "C[SH](=O)=O": "-SO2Me",
    "CS(=O)(=O)": "-SO2Me",
    "S(=O)(=O)N": "-SO2NH2",
    "N[SH](=O)=O": "-SO2NH2",
    "CS(=O)(=O)C": "-CH2SO2Me",
    "C1CC1": "-cPr",
    "OCCCN1CCOCC1": "-O(CH2)3-Morph",
    "OCCOC": "-O(CH2)2OMe",
    "COCCO": "-O(CH2)2OMe",
    "C#C": "-C≡CH",
    "c1ccccc1": "-Ph",
}


RGROUP_SAR_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "pharma_quinazoline_kinase",
        "name": "Pharma: 4-Anilinoquinazoline Kinase (3×4)",
        "domain": "pharma",
        "core_smarts": "[*:2]c1cc2c(Nc3cccc([*:1])c3)ncnc2cc1OC",
        "description": "Congeneric EGFR/CDK-style quinazoline series mapping C6-solubilizing group (R2) vs. aniline substituent (R1) potency (IC50 nM).",
        "items": [
            {"name": "QZ-01", "smiles": "COc1cc2ncnc(Nc3ccccc3)c2cc1OC", "measured_ic50_nm": 420.0},
            {"name": "QZ-02", "smiles": "COc1cc2ncnc(Nc3cccc(F)c3)c2cc1OC", "measured_ic50_nm": 185.0},
            {"name": "QZ-03", "smiles": "COc1cc2ncnc(Nc3cccc(Cl)c3)c2cc1OC", "measured_ic50_nm": 95.0},
            {"name": "QZ-04", "smiles": "COc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OC", "measured_ic50_nm": 38.0},
            {"name": "QZ-05", "smiles": "COCCOc1cc2c(Nc3ccccc3)ncnc2cc1OC", "measured_ic50_nm": 210.0},
            {"name": "QZ-06", "smiles": "COCCOc1cc2c(Nc3cccc(F)c3)ncnc2cc1OC", "measured_ic50_nm": 72.0},
            {"name": "QZ-07", "smiles": "COCCOc1cc2c(Nc3cccc(Cl)c3)ncnc2cc1OC", "measured_ic50_nm": 29.0},
            {"name": "QZ-08", "smiles": "COCCOc1cc2c(Nc3cccc(C#C)c3)ncnc2cc1OC", "measured_ic50_nm": 11.5},
            {"name": "QZ-09", "smiles": "COc1cc2ncnc(Nc3ccccc3)c2cc1OCCCN1CCOCC1", "measured_ic50_nm": 140.0},
            {"name": "QZ-10", "smiles": "COc1cc2ncnc(Nc3cccc(F)c3)c2cc1OCCCN1CCOCC1", "measured_ic50_nm": 44.0},
            {"name": "QZ-11", "smiles": "COc1cc2ncnc(Nc3cccc(Cl)c3)c2cc1OCCCN1CCOCC1", "measured_ic50_nm": 14.0},
            {"name": "QZ-12", "smiles": "COc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OCCCN1CCOCC1", "measured_ic50_nm": 4.2},
        ],
    },
    {
        "id": "agro_triketone_hppd",
        "name": "Agro: Benzoylcyclohexanedione HPPD (3×4)",
        "domain": "agro",
        "core_smarts": "O=C1CCCC(=O)C1C(=O)c1c([*:1])cc([*:2])cc1",
        "description": "Mesotrione-like HPPD inhibitor matrix mapping ortho-electron-withdrawing R1 vs. para-R2 groups (pIC50, Agro Score, log Koc).",
        "items": [
            {"name": "TK-01", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccccc1Cl", "measured_ic50_nm": 680.0},
            {"name": "TK-02", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1Cl", "measured_ic50_nm": 310.0},
            {"name": "TK-03", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1Cl", "measured_ic50_nm": 165.0},
            {"name": "TK-04", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1Cl", "measured_ic50_nm": 490.0},
            {"name": "TK-05", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccccc1[N+](=O)[O-]", "measured_ic50_nm": 190.0},
            {"name": "TK-06", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1[N+](=O)[O-]", "measured_ic50_nm": 85.0},
            {"name": "TK-07", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1[N+](=O)[O-]", "measured_ic50_nm": 41.0},
            {"name": "TK-08", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1[N+](=O)[O-]", "measured_ic50_nm": 120.0},
            {"name": "TK-09", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccccc1S(=O)(=O)C", "measured_ic50_nm": 92.0},
            {"name": "TK-10", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1S(=O)(=O)C", "measured_ic50_nm": 34.0},
            {"name": "TK-11", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1S(=O)(=O)C", "measured_ic50_nm": 18.0},
            {"name": "TK-12", "smiles": "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1S(=O)(=O)C", "measured_ic50_nm": 52.0},
        ],
    },
]


def _strip_dummy_label(r_smi: str) -> Tuple[str, str]:
    """Convert '[*:1]OC' or 'OC([*:1])' into a clean canonical fragment key and display label."""
    if not r_smi:
        return "[H]", "-H"
    mol = Chem.MolFromSmiles(r_smi)
    if mol is None:
        return r_smi, r_smi[:14]

    # Replace dummy atoms safely; keep only heavy-atom fragment for canonical label lookup
    rw = Chem.RWMol(mol)
    dummies = [a.GetIdx() for a in rw.GetAtoms() if a.GetAtomicNum() == 0]
    if len(dummies) == rw.GetNumAtoms():
        return "[H]", "-H"
    for idx in sorted(dummies, reverse=True):
        atom = rw.GetAtomWithIdx(idx)
        for nb in list(atom.GetNeighbors()):
            if nb.GetAtomicNum() == 1:
                continue
        rw.RemoveAtom(idx)
    try:
        clean_mol = Chem.RemoveHs(rw.GetMol(), implicitOnly=False)
        Chem.SanitizeMol(clean_mol)
        frag_smi = Chem.MolToSmiles(clean_mol, canonical=True)
    except Exception:
        frag_smi = r_smi

    # Fallback check: remove stray explicit [H] atoms left beside dummy attachment
    if frag_smi in ("[H]", "[HH]", "H", ""):
        return "[H]", "-H"
    if frag_smi in _COMMON_RGROUP_LABELS:
        return frag_smi, _COMMON_RGROUP_LABELS[frag_smi]
    # Also try stripping bracketed H artifact on heteroatoms (e.g. [SH] -> S)
    cleaned_no_h = frag_smi.replace("[SH]", "S").replace("[NH]", "N")
    if cleaned_no_h in _COMMON_RGROUP_LABELS:
        return frag_smi, _COMMON_RGROUP_LABELS[cleaned_no_h]
    label = f"-{frag_smi}" if len(frag_smi) <= 12 else f"-{frag_smi[:10]}…"
    return frag_smi, label


def _render_rgroup_svg(r_smi: str) -> str:
    """Render a compact dark-theme SVG for an R-group substituent."""
    if not r_smi or r_smi == "[H]":
        return ""
    mol = Chem.MolFromSmiles(r_smi)
    if mol is None:
        return ""
    try:
        return render_svg(mol, width=96, height=64)
    except Exception:
        return ""


def _build_core_mol(mols: List[Chem.Mol], core_smarts: str) -> Tuple[Optional[Chem.Mol], str]:
    """Use supplied core SMARTS/SMILES or auto-detect via MCS with Murcko scaffold fallback."""
    if core_smarts and core_smarts.strip():
        raw = core_smarts.strip()
        core = Chem.MolFromSmarts(raw)
        if core is None:
            core = Chem.MolFromSmiles(raw)
        if core is not None:
            return core, raw

    # Auto-detect via FindMCS
    if len(mols) >= 2:
        try:
            mcs = rdFMCS.FindMCS(
                mols[:24],
                ringMatchesRingOnly=True,
                completeRingsOnly=True,
                atomCompare=rdFMCS.AtomCompare.CompareElements,
                bondCompare=rdFMCS.BondCompare.CompareOrderExact,
                timeout=2,
            )
            if mcs and mcs.numAtoms >= 6 and mcs.smartsString:
                core = Chem.MolFromSmarts(mcs.smartsString)
                if core is not None:
                    return core, mcs.smartsString
        except Exception:
            pass

    # Fallback to most common Murcko scaffold
    scaf_counts: Counter[str] = Counter()
    for m in mols:
        try:
            scaf = MurckoScaffold.GetScaffoldForMol(m)
            if scaf and scaf.GetNumHeavyAtoms() >= 5:
                scaf_counts[Chem.MolToSmiles(scaf, canonical=True)] += 1
        except Exception:
            continue
    if scaf_counts:
        top_smi = scaf_counts.most_common(1)[0][0]
        core = Chem.MolFromSmiles(top_smi)
        if core is not None:
            return core, top_smi

    return None, ""


def _lookup_experimental_map(
    conn: Optional[sqlite3.Connection],
    canon_list: List[str],
) -> Dict[str, Dict[str, Any]]:
    if conn is None or not canon_list:
        return {}
    out: Dict[str, Dict[str, Any]] = {}
    unique = list(dict.fromkeys(canon_list))
    try:
        placeholders = ",".join("?" for _ in unique)
        rows = conn.execute(
            f"SELECT canonical_smiles, experimental_json, admet_json FROM mollab_compounds WHERE canonical_smiles IN ({placeholders})",
            unique,
        ).fetchall()
        for r in rows:
            exp = {}
            adm = {}
            try:
                exp = json.loads(r["experimental_json"] or "{}")
            except Exception:
                pass
            try:
                adm = json.loads(r["admet_json"] or "{}")
            except Exception:
                pass
            out[str(r["canonical_smiles"])] = {"exp": exp if isinstance(exp, dict) else {}, "admet": adm if isinstance(adm, dict) else {}}
    except Exception:
        return {}
    return out


def compute_rgroup_sar_matrix(
    items: List[Dict[str, Any]],
    *,
    core_smarts: str = "",
    domain_profile: str = "agro_herbicide",
    conn: Optional[sqlite3.Connection] = None,
) -> Dict[str, Any]:
    """Decompose a congeneric series into an R1 × R2 matrix with RDKit dark-canvas SVGs & Free-Wilson hints."""
    parsed: List[Dict[str, Any]] = []
    for i, item in enumerate(items[:48]):
        smi = str(item.get("smiles") or "").strip()
        if not smi:
            continue
        try:
            mol, canon, _ik, _fm = standardize_smiles(smi)
        except Exception:
            continue
        parsed.append(
            {
                "idx": i,
                "name": str(item.get("name") or f"Analog {i + 1}").strip(),
                "smiles": canon,
                "mol": mol,
                "measured_ic50_nm": item.get("measured_ic50_nm"),
                "qsar_pred": item.get("qsar_pred"),
                "herg_prob": item.get("herg_prob"),
                "dili_prob": item.get("dili_prob"),
            }
        )

    if len(parsed) < 2:
        raise ValueError("Provide at least 2 valid SMILES structures to build an R-Group SAR matrix.")

    mols = [p["mol"] for p in parsed]
    core_mol, used_core_smarts = _build_core_mol(mols, core_smarts)
    if core_mol is None:
        raise ValueError("Could not detect a shared core scaffold. Supply a custom Core SMARTS or load a congeneric series preset.")

    params = rdRGroupDecomposition.RGroupDecompositionParameters()
    params.removeHydrogensPostMatch = True
    params.onlyMatchAtRGroups = bool(core_smarts and "[*:" in core_smarts)

    rows_raw, unmatched_idx = rdRGroupDecomposition.RGroupDecompose([core_mol], mols, asSmiles=True, asRows=True, options=params)
    # RGroupDecompose drops unmatched indices from rows_raw when returning unmatched list
    unmatched_set = set(int(u) for u in (unmatched_idx or []))
    matched_parsed = [p for idx, p in enumerate(parsed) if idx not in unmatched_set]
    unmatched_names = [parsed[idx]["name"] for idx in sorted(unmatched_set) if idx < len(parsed)]

    # Fallback retry if strict onlyMatchAtRGroups returned too few matches
    if len(rows_raw) < 2 and core_smarts:
        core_mol_auto, auto_smarts = _build_core_mol(mols, "")
        if core_mol_auto is not None:
            params_auto = rdRGroupDecomposition.RGroupDecompositionParameters()
            params_auto.removeHydrogensPostMatch = True
            rows_retry, unmatched_retry = rdRGroupDecomposition.RGroupDecompose(
                [core_mol_auto], mols, asSmiles=True, asRows=True, options=params_auto
            )
            if len(rows_retry) > len(rows_raw):
                rows_raw = rows_retry
                unmatched_set = set(int(u) for u in (unmatched_retry or []))
                matched_parsed = [p for idx, p in enumerate(parsed) if idx not in unmatched_set]
                unmatched_names = [parsed[idx]["name"] for idx in sorted(unmatched_set) if idx < len(parsed)]
                core_mol = core_mol_auto
                used_core_smarts = auto_smarts

    if not rows_raw or len(matched_parsed) == 0:
        raise ValueError("No molecules matched the specified core scaffold for R-Group decomposition.")

    # Render core SVG (prefer first row's decomposed Core SMILES with [*:1]/[*:2] labels!)
    core_display_smi = rows_raw[0].get("Core") or used_core_smarts
    core_display_mol = Chem.MolFromSmiles(core_display_smi) if isinstance(core_display_smi, str) else None
    if core_display_mol is None:
        core_display_mol = core_mol
    core_svg = render_svg(core_display_mol, width=260, height=170)

    # Identify all R-group columns and sort by substituent diversity descending
    all_r_cols = sorted({k for r in rows_raw for k in r.keys() if k.startswith("R")})
    col_diversity: List[Tuple[int, str]] = []
    for col in all_r_cols:
        uniq = {_strip_dummy_label(str(r.get(col, "")))[0] for r in rows_raw}
        col_diversity.append((len(uniq), col))
    col_diversity.sort(key=lambda x: (-x[0], x[1]))

    r1_col = col_diversity[0][1] if col_diversity else ""
    r2_col = col_diversity[1][1] if len(col_diversity) >= 2 and col_diversity[1][0] >= 2 else ""

    exp_map = _lookup_experimental_map(conn, [p["smiles"] for p in matched_parsed])

    r1_meta: Dict[str, Dict[str, Any]] = {}
    r2_meta: Dict[str, Dict[str, Any]] = {}
    cells: List[Dict[str, Any]] = []
    seen_slots: set[Tuple[str, str]] = set()

    for p, rdict in zip(matched_parsed, rows_raw):
        r1_raw = str(rdict.get(r1_col, "[H]")) if r1_col else "[H]"
        r1_key, r1_label = _strip_dummy_label(r1_raw)
        if r1_key not in r1_meta:
            r1_meta[r1_key] = {
                "key": r1_key,
                "label": r1_label,
                "smiles": r1_raw,
                "svg": _render_rgroup_svg(r1_raw),
                "count": 0,
            }
        r1_meta[r1_key]["count"] += 1

        if r2_col:
            r2_raw = str(rdict.get(r2_col, "[H]"))
            r2_key, r2_label = _strip_dummy_label(r2_raw)
        else:
            r2_raw, r2_key, r2_label = "[H]", "__1D__", "1D Series"
        if r2_key not in r2_meta:
            r2_meta[r2_key] = {
                "key": r2_key,
                "label": r2_label,
                "smiles": r2_raw,
                "svg": "" if r2_key == "__1D__" else _render_rgroup_svg(r2_raw),
                "count": 0,
            }
        r2_meta[r2_key]["count"] += 1

        # Compute full RDKit + Agro descriptors
        prof = compute_full_rdkit_profile(p["smiles"], name=p["name"], domain_profile=domain_profile)
        agro = compute_agro_profile(prof)
        desc = prof["descriptors"]

        # Resolve measured IC50 / Ki & ADMET fallbacks
        db_entry = exp_map.get(p["smiles"], {})
        db_exp = db_entry.get("exp") or {}
        db_admet = db_entry.get("admet") or {}

        ic50_val = p.get("measured_ic50_nm")
        if ic50_val is None:
            ic50_val = db_exp.get("ic50_nm") or db_exp.get("ki_nm")
        try:
            ic50_float = float(ic50_val) if ic50_val is not None and float(ic50_val) > 0 else None
        except Exception:
            ic50_float = None
        pic50 = round(9.0 - math.log10(ic50_float), 2) if ic50_float is not None else None

        herg_val = p.get("herg_prob")
        if herg_val is None and isinstance(db_admet.get("raw"), dict):
            herg_val = db_admet["raw"].get("hERG")
        dili_val = p.get("dili_prob")
        if dili_val is None and isinstance(db_admet.get("raw"), dict):
            dili_val = db_admet["raw"].get("DILI")

        agro_score = float(agro.get("herbicide_score", 0.0))
        if domain_profile == "agro_fungicide":
            agro_score = float(agro.get("fungicide_score", agro_score))
        elif domain_profile == "agro_insecticide":
            agro_score = float(agro.get("insecticide_score", agro_score))

        seen_slots.add((r1_key, r2_key))
        cells.append(
            {
                "r1_key": r1_key,
                "r2_key": r2_key,
                "name": p["name"],
                "smiles": p["smiles"],
                "svg": prof.get("svg", ""),
                "mw": round(float(desc["mw"]), 1),
                "clogp": round(float(desc["clogp"]), 2),
                "tpsa": round(float(desc["tpsa"]), 1),
                "qed": round(float(desc["qed"]), 2),
                "sa_score": round(float(desc["sa_score"]), 2),
                "agro_score": round(agro_score, 1),
                "log_koc": round(float(agro.get("log_koc", 0.0)), 2) if agro.get("log_koc") is not None else None,
                "herg_prob": round(float(herg_val), 3) if herg_val is not None else None,
                "dili_prob": round(float(dili_val), 3) if dili_val is not None else None,
                "ic50_nm": round(ic50_float, 2) if ic50_float is not None else None,
                "pic50": pic50,
                "qsar_pred": round(float(p["qsar_pred"]), 3) if p.get("qsar_pred") is not None else None,
            }
        )

    r1_groups = list(r1_meta.values())
    r2_groups = list(r2_meta.values())

    # Pick scoring metric for SAR insights & Free-Wilson main-effect suggestions
    has_pic50 = sum(1 for c in cells if c["pic50"] is not None) >= 3
    fw_metric = "pic50" if has_pic50 else ("agro_score" if domain_profile.startswith("agro_") else "qed")
    fw_vals = [float(c[fw_metric]) for c in cells if c.get(fw_metric) is not None]
    insights: List[str] = []
    fw_suggestions: List[Dict[str, Any]] = []

    if fw_vals:
        grand_mean = sum(fw_vals) / len(fw_vals)
        r1_means: Dict[str, float] = {}
        for g in r1_groups:
            vals = [float(c[fw_metric]) for c in cells if c["r1_key"] == g["key"] and c.get(fw_metric) is not None]
            if vals:
                r1_means[g["key"]] = sum(vals) / len(vals)
        r2_means: Dict[str, float] = {}
        for g in r2_groups:
            vals = [float(c[fw_metric]) for c in cells if c["r2_key"] == g["key"] and c.get(fw_metric) is not None]
            if vals:
                r2_means[g["key"]] = sum(vals) / len(vals)

        if r1_means:
            best_r1_k = max(r1_means, key=r1_means.get)  # type: ignore[arg-type]
            insights.append(f"Best {r1_col or 'R1'} group: {r1_meta[best_r1_k]['label']} (mean {fw_metric} = {r1_means[best_r1_k]:.2f}).")
        if r2_col and r2_means:
            best_r2_k = max(r2_means, key=r2_means.get)  # type: ignore[arg-type]
            insights.append(f"Best {r2_col} group: {r2_meta[best_r2_k]['label']} (mean {fw_metric} = {r2_means[best_r2_k]:.2f}).")

        # Additive Free-Wilson predictions for any unexplored (R1, R2) cells
        if r2_col:
            for g1 in r1_groups:
                for g2 in r2_groups:
                    if (g1["key"], g2["key"]) not in seen_slots:
                        if g1["key"] in r1_means and g2["key"] in r2_means:
                            pred = r1_means[g1["key"]] + r2_means[g2["key"]] - grand_mean
                            fw_suggestions.append(
                                {
                                    "r1_key": g1["key"],
                                    "r2_key": g2["key"],
                                    "r1_label": g1["label"],
                                    "r2_label": g2["label"],
                                    "predicted_score": round(pred, 2),
                                    "metric_key": fw_metric,
                                    "rationale": f"Additive Free-Wilson estimate ({g1['label']} + {g2['label']})",
                                }
                            )
            fw_suggestions.sort(key=lambda s: s["predicted_score"], reverse=True)

        # Top pairwise jump within same R1 or R2 row/col
        best_jump = None
        for i in range(len(cells)):
            for j in range(i + 1, len(cells)):
                c1, c2 = cells[i], cells[j]
                v1, v2 = c1.get(fw_metric), c2.get(fw_metric)
                if v1 is None or v2 is None:
                    continue
                if c1["r1_key"] == c2["r1_key"] or c1["r2_key"] == c2["r2_key"]:
                    diff = abs(float(v2) - float(v1))
                    if best_jump is None or diff > best_jump[0]:
                        lo, hi = (c1, c2) if float(v1) <= float(v2) else (c2, c1)
                        best_jump = (diff, lo, hi)
        if best_jump and best_jump[0] > 0:
            diff, lo, hi = best_jump
            insights.append(f"Largest matched-pair jump: {lo['name']} → {hi['name']} (Δ{fw_metric} = +{diff:.2f}).")

    plain = (
        f"Decomposed {len(matched_parsed)}/{len(parsed)} analogs onto a {len(r1_groups)}×{len(r2_groups)} "
        f"{r1_col or 'R1'}×{r2_col or 'Core'} matrix"
        + (f" ({len(fw_suggestions)} unexplored cell(s) scored by Free-Wilson)." if fw_suggestions else " (fully populated grid).")
    )
    detail = (
        f"Core SMARTS: {used_core_smarts} · Matched={len(matched_parsed)}, Unmatched={len(unmatched_names)} · "
        f"Vectors={r1_col or 'R1'}/{r2_col or 'none'} · Primary insight metric={fw_metric}."
    )

    return {
        "core_smiles": core_display_smi if isinstance(core_display_smi, str) else used_core_smarts,
        "core_svg": core_svg,
        "matched_count": len(matched_parsed),
        "unmatched_count": len(unmatched_names),
        "unmatched_names": unmatched_names,
        "r1_label": r1_col or "R1",
        "r2_label": r2_col or "Core (1D)",
        "r1_groups": r1_groups,
        "r2_groups": r2_groups,
        "cells": cells,
        "free_wilson_suggestions": fw_suggestions[:12],
        "insights": insights,
        "plain_summary": plain,
        "chemist_detail": detail,
    }
