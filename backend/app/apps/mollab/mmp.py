from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import rdMMPA

from .chem import render_svg, standardize_smiles

ENUMERATION_TEMPLATES: List[Dict[str, str]] = [
    {
        "id": "phenyl_amide",
        "name": "Benzamide Scaffold",
        "core_smiles": "O=C(Nc1ccc([*:1])cc1)c1ccccc1",
        "description": "Classic kinase/enzyme hinge-binder benzamide with para-R1 vector",
    },
    {
        "id": "ibuprofen_acid",
        "name": "Propionic Acid NSAID Core",
        "core_smiles": "CC(C(=O)O)c1ccc([*:1])cc1",
        "description": "NSAID aryl-propionic core exploring lipophilic/polar tail at R1",
    },
    {
        "id": "indole_amine",
        "name": "Amino-Indole Core",
        "core_smiles": "c1ccc2[nH]cc([*:1])c2c1",
        "description": "GPCR / serotonin-like indole scaffold with C3 vector",
    },
    {
        "id": "biphenyl_dual",
        "name": "Dual-Vector Biphenyl Core (R1 & R2)",
        "core_smiles": "[*:1]c1ccc(-c2ccc([*:2])cc2)cc1",
        "description": "Explore 2D matrix combinations across opposite para vectors",
    },
]

R_GROUP_LIBRARY: List[Dict[str, str]] = [
    {"label": "H (Cap)", "smiles": "[*:1][H]"},
    {"label": "Me", "smiles": "[*:1]C"},
    {"label": "Et", "smiles": "[*:1]CC"},
    {"label": "iPr", "smiles": "[*:1]C(C)C"},
    {"label": "cPr", "smiles": "[*:1]C1CC1"},
    {"label": "F", "smiles": "[*:1]F"},
    {"label": "Cl", "smiles": "[*:1]Cl"},
    {"label": "CF3", "smiles": "[*:1]C(F)(F)F"},
    {"label": "OH", "smiles": "[*:1]O"},
    {"label": "OMe", "smiles": "[*:1]OC"},
    {"label": "OCF3", "smiles": "[*:1]OC(F)(F)F"},
    {"label": "CN", "smiles": "[*:1]C#N"},
    {"label": "NH2", "smiles": "[*:1]N"},
    {"label": "CONH2", "smiles": "[*:1]C(=O)N"},
    {"label": "SO2NH2", "smiles": "[*:1]S(=O)(=O)N"},
    {"label": "Morpholine", "smiles": "[*:1]N1CCOCC1"},
]


def _normalize_dummy_maps(core_mol: Chem.Mol) -> Chem.Mol:
    rw = Chem.RWMol(core_mol)
    next_map = 1
    for atom in rw.GetAtoms():
        if atom.GetAtomicNum() == 0 and atom.GetAtomMapNum() == 0:
            atom.SetAtomMapNum(next_map)
            next_map += 1
    return rw.GetMol()


def _attach_substituent(core_mol: Chem.Mol, map_num: int, r_smiles: str) -> Chem.Mol:
    raw_r = (r_smiles or "").strip()
    if not raw_r:
        raise ValueError("Empty R-group SMILES.")
    r_str = raw_r if "*" in raw_r else f"[*:1]{raw_r}"
    r_mol = Chem.MolFromSmiles(r_str)
    if r_mol is None:
        raise ValueError(f"Invalid R-group SMILES: {raw_r}")

    core_dummies = [a.GetIdx() for a in core_mol.GetAtoms() if a.GetAtomicNum() == 0 and a.GetAtomMapNum() == map_num]
    if not core_dummies:
        core_dummies = [a.GetIdx() for a in core_mol.GetAtoms() if a.GetAtomicNum() == 0]
    if not core_dummies:
        raise ValueError(f"No attachment point [*: {map_num}] found in core.")

    c_d_idx = core_dummies[0]
    c_nbrs = core_mol.GetAtomWithIdx(c_d_idx).GetNeighbors()
    if not c_nbrs:
        raise ValueError("Core attachment dummy atom has no neighbor.")
    c_nbr_idx = c_nbrs[0].GetIdx()

    r_dummies = [a.GetIdx() for a in r_mol.GetAtoms() if a.GetAtomicNum() == 0]
    if not r_dummies:
        raise ValueError(f"R-group '{raw_r}' needs an attachment point (*).")
    r_d_idx = r_dummies[0]
    r_nbrs = r_mol.GetAtomWithIdx(r_d_idx).GetNeighbors()
    if not r_nbrs:
        raise ValueError(f"R-group '{raw_r}' attachment point is isolated.")
    r_nbr_idx = r_nbrs[0].GetIdx()

    r_nbr_atom = r_mol.GetAtomWithIdx(r_nbr_idx)
    if r_nbr_atom.GetAtomicNum() == 1:
        # Hydrogen capping: just delete dummy atom on core!
        rw = Chem.RWMol(core_mol)
        rw.RemoveAtom(c_d_idx)
        Chem.SanitizeMol(rw)
        return rw.GetMol()

    combo = Chem.CombineMols(core_mol, r_mol)
    rw = Chem.RWMol(combo)
    offset = core_mol.GetNumAtoms()
    rw.AddBond(c_nbr_idx, offset + r_nbr_idx, Chem.BondType.SINGLE)
    # Remove higher index first so lower index stays valid
    for d_i in sorted([c_d_idx, offset + r_d_idx], reverse=True):
        rw.RemoveAtom(d_i)
    Chem.SanitizeMol(rw)
    return rw.GetMol()


def enumerate_r_groups(
    core_smiles: str,
    r1_groups: List[str],
    r2_groups: Optional[List[str]] = None,
    max_compounds: int = 50,
) -> Dict[str, Any]:
    raw_core = (core_smiles or "").strip()
    if not raw_core:
        raise ValueError("Core scaffold SMILES is required.")
    core_mol = Chem.MolFromSmiles(raw_core)
    if core_mol is None:
        raise ValueError("Invalid core SMILES syntax.")
    core_mol = _normalize_dummy_maps(core_mol)

    dummy_maps = sorted({a.GetAtomMapNum() for a in core_mol.GetAtoms() if a.GetAtomicNum() == 0})
    if not dummy_maps:
        raise ValueError("Core scaffold must contain at least one attachment vector such as [*:1] or *.")

    r1_clean = [g.strip() for g in r1_groups if g and g.strip()]
    if not r1_clean:
        raise ValueError("Select at least one R1 substituent.")

    has_r2 = 2 in dummy_maps and bool(r2_groups and [g for g in r2_groups if g.strip()])
    r2_clean = [g.strip() for g in (r2_groups or []) if g and g.strip()] if has_r2 else [""]

    cap = max(1, min(50, int(max_compounds)))
    label_lookup = {item["smiles"]: item["label"] for item in R_GROUP_LIBRARY}

    results: List[Dict[str, str]] = []
    seen_canon: set[str] = set()
    for g1 in r1_clean:
        for g2 in r2_clean:
            if len(results) >= cap:
                break
            try:
                mol_1 = _attach_substituent(core_mol, dummy_maps[0], g1)
                if has_r2 and g2:
                    mol_final = _attach_substituent(mol_1, 2, g2)
                else:
                    # Cap any remaining unused dummy atoms with H
                    rw = Chem.RWMol(mol_1)
                    rem = sorted([a.GetIdx() for a in rw.GetAtoms() if a.GetAtomicNum() == 0], reverse=True)
                    for idx in rem:
                        rw.RemoveAtom(idx)
                    Chem.SanitizeMol(rw)
                    mol_final = rw.GetMol()

                raw_prod = Chem.MolToSmiles(mol_final, isomericSmiles=True)
                _, canon, _, _ = standardize_smiles(raw_prod)
                if canon in seen_canon:
                    continue
                seen_canon.add(canon)
                l1 = label_lookup.get(g1, g1.replace("[*:1]", ""))
                l2 = label_lookup.get(g2, g2.replace("[*:1]", "")) if (has_r2 and g2) else ""
                name = f"R1={l1}" + (f" · R2={l2}" if l2 else "")
                results.append({"name": name, "smiles": canon, "r1": l1, "r2": l2})
            except Exception:
                continue
        if len(results) >= cap:
            break

    if not results:
        raise ValueError("No valid chemical structures generated from core + substituents.")

    return {
        "core_smiles": raw_core,
        "count": len(results),
        "compounds": results,
    }


def _clean_frag_label(frag_smi: str) -> str:
    return frag_smi.replace("[*:1]", "*").replace("[1*]", "*")


def discover_mmps(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Discover 1-cut Matched Molecular Pairs across screened analogs and aggregate mean deltas."""
    core_buckets: Dict[str, List[Tuple[str, Dict[str, Any]]]] = defaultdict(list)

    for row in rows:
        smi = row.get("canonical_smiles")
        if not smi:
            continue
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            continue
        try:
            frags = rdMMPA.FragmentMol(mol, maxCuts=1, resultsAsMols=False)
        except Exception:
            continue

        seen_for_row: set[Tuple[str, str]] = set()
        for f1, f2 in frags:
            if f1 and f2:
                pieces = [f1, f2]
            elif f2 and "." in f2:
                pieces = f2.split(".")
            elif f1 and "." in f1:
                pieces = f1.split(".")
            else:
                continue
            if len(pieces) != 2 or not pieces[0] or not pieces[1]:
                continue
            parts = sorted(pieces, key=lambda s: len(s))
            sidechain, core = parts[0], parts[1]
            if (core, sidechain) in seen_for_row:
                continue
            seen_for_row.add((core, sidechain))
            core_buckets[core].append((_clean_frag_label(sidechain), row))

    transforms: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    seen_pairs: set[Tuple[str, str, str]] = set()

    for _core, entries in core_buckets.items():
        if len(entries) < 2:
            continue
        for i in range(len(entries)):
            r_a, row_a = entries[i]
            for j in range(len(entries)):
                if i == j:
                    continue
                r_b, row_b = entries[j]
                if r_a == r_b or row_a["canonical_smiles"] == row_b["canonical_smiles"]:
                    continue
                # Order pair canonically so every unique transform gets positive pair orientation too,
                # keeping QED-improving or unique unordered pairs? Keep directed transforms from A -> B,
                # deduplicating identical (cmpd_a, cmpd_b, transform)
                t_key = f"{r_a} >> {r_b}"
                pair_id = (row_a["canonical_smiles"], row_b["canonical_smiles"], t_key)
                if pair_id in seen_pairs:
                    continue
                seen_pairs.add(pair_id)

                d_herg = (
                    round(float(row_b["herg_prob"]) - float(row_a["herg_prob"]), 3)
                    if row_a.get("herg_prob") is not None and row_b.get("herg_prob") is not None
                    else None
                )
                d_dili = (
                    round(float(row_b["dili_prob"]) - float(row_a["dili_prob"]), 3)
                    if row_a.get("dili_prob") is not None and row_b.get("dili_prob") is not None
                    else None
                )
                d_f = (
                    round(float(row_b["pbpk_bioavail_pct"]) - float(row_a["pbpk_bioavail_pct"]), 1)
                    if row_a.get("pbpk_bioavail_pct") is not None and row_b.get("pbpk_bioavail_pct") is not None
                    else None
                )
                d_pchembl = (
                    round(float(row_b["measured_pchembl"]) - float(row_a["measured_pchembl"]), 2)
                    if row_a.get("measured_pchembl") is not None and row_b.get("measured_pchembl") is not None
                    else None
                )
                transforms[t_key].append(
                    {
                        "pair_label": f"{row_a['name']} -> {row_b['name']}",
                        "from_name": str(row_a.get("name") or ""),
                        "to_name": str(row_b.get("name") or ""),
                        "from_smiles": str(row_a.get("canonical_smiles") or ""),
                        "to_smiles": str(row_b.get("canonical_smiles") or ""),
                        "delta_clogp": float(row_b["clogp"]) - float(row_a["clogp"]),
                        "delta_tpsa": float(row_b["tpsa"]) - float(row_a["tpsa"]),
                        "delta_qed": float(row_b["qed"]) - float(row_a["qed"]),
                        "delta_herg": d_herg,
                        "delta_dili": d_dili,
                        "delta_bioavail_pct": d_f,
                        "delta_pchembl": d_pchembl,
                    }
                )

    svg_cache: Dict[str, str] = {}

    def _get_thumb_svg(smi: str) -> Optional[str]:
        if not smi:
            return None
        if smi in svg_cache:
            return svg_cache[smi]
        m = Chem.MolFromSmiles(smi)
        if m is None:
            svg_cache[smi] = ""
            return None
        svg_str = render_svg(m, width=110, height=70)
        svg_cache[smi] = svg_str
        return svg_str

    def _mean(items: List[Optional[float]], ndigits: int) -> Optional[float]:
        vals = [x for x in items if x is not None]
        if not vals:
            return None
        return round(sum(vals) / len(vals), ndigits)

    summarized: List[Dict[str, Any]] = []
    for t_key, p_list in transforms.items():
        r_from, r_to = t_key.split(" >> ", 1)
        ex0 = p_list[0]
        from_smi = ex0.get("from_smiles") or ""
        to_smi = ex0.get("to_smiles") or ""
        summarized.append(
            {
                "transform": t_key,
                "from_group": r_from,
                "to_group": r_to,
                "pair_count": len(p_list),
                "mean_delta_clogp": round(sum(p["delta_clogp"] for p in p_list) / len(p_list), 2),
                "mean_delta_tpsa": round(sum(p["delta_tpsa"] for p in p_list) / len(p_list), 2),
                "mean_delta_qed": round(sum(p["delta_qed"] for p in p_list) / len(p_list), 3),
                "mean_delta_herg": _mean([p["delta_herg"] for p in p_list], 3),
                "mean_delta_dili": _mean([p["delta_dili"] for p in p_list], 3),
                "mean_delta_bioavail_pct": _mean([p["delta_bioavail_pct"] for p in p_list], 1),
                "mean_delta_pchembl": _mean([p["delta_pchembl"] for p in p_list], 2),
                "example_pairs": [p["pair_label"] for p in p_list[:2]],
                "example_from_name": ex0.get("from_name") or None,
                "example_to_name": ex0.get("to_name") or None,
                "example_from_smiles": from_smi or None,
                "example_to_smiles": to_smi or None,
                "example_from_svg": _get_thumb_svg(from_smi),
                "example_to_svg": _get_thumb_svg(to_smi),
            }
        )

    # Prefer transforms that appear often or improve QED cleanly
    summarized.sort(
        key=lambda x: (-x["pair_count"], -x["mean_delta_qed"], -abs(x["mean_delta_clogp"]))
    )
    return summarized[:24]


def discover_activity_cliff_mmps(
    labeled_rows: List[Dict[str, Any]],
    cliff_threshold: float = 0.8,
) -> Dict[str, Any]:
    """Mine 1-cut R-group MMP potency shifts and activity cliffs across a labeled pChEMBL dataset."""
    core_buckets: Dict[str, List[Tuple[str, Dict[str, Any]]]] = defaultdict(list)

    for row in labeled_rows:
        smi = str(row.get("canonical_smiles") or "").strip()
        p_val = row.get("pchembl")
        if not smi or p_val is None:
            continue
        try:
            p_float = float(p_val)
        except (TypeError, ValueError):
            continue
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            continue
        try:
            frags = rdMMPA.FragmentMol(mol, maxCuts=1, resultsAsMols=False)
        except Exception:
            continue

        row_clean = {
            "name": str(row.get("name") or smi[:20]),
            "canonical_smiles": smi,
            "pchembl": p_float,
        }
        seen_for_row: set[Tuple[str, str]] = set()
        for f1, f2 in frags:
            if f1 and f2:
                pieces = [f1, f2]
            elif f2 and "." in f2:
                pieces = f2.split(".")
            elif f1 and "." in f1:
                pieces = f1.split(".")
            else:
                continue
            if len(pieces) != 2 or not pieces[0] or not pieces[1]:
                continue
            parts = sorted(pieces, key=lambda s: len(s))
            sidechain, core = parts[0], parts[1]
            if (core, sidechain) in seen_for_row:
                continue
            seen_for_row.add((core, sidechain))
            core_buckets[core].append((_clean_frag_label(sidechain), row_clean))

    transforms: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    cliffs: List[Dict[str, Any]] = []
    seen_pairs: set[Tuple[str, str, str]] = set()
    seen_cliff_pairs: set[Tuple[str, str]] = set()

    for core, entries in core_buckets.items():
        if len(entries) < 2:
            continue
        for i in range(len(entries)):
            r_a, row_a = entries[i]
            for j in range(len(entries)):
                if i == j:
                    continue
                r_b, row_b = entries[j]
                if r_a == r_b or row_a["canonical_smiles"] == row_b["canonical_smiles"]:
                    continue
                delta_p = round(row_b["pchembl"] - row_a["pchembl"], 3)
                t_key = f"{r_a} >> {r_b}"
                pid = (row_a["canonical_smiles"], row_b["canonical_smiles"], t_key)
                if pid in seen_pairs:
                    continue
                seen_pairs.add(pid)
                pair_label = f"{row_a['name']} ({row_a['pchembl']:.2f}) -> {row_b['name']} ({row_b['pchembl']:.2f})"
                transforms[t_key].append(
                    {
                        "pair_label": pair_label,
                        "delta_pchembl": delta_p,
                    }
                )
                if delta_p >= float(cliff_threshold):
                    cp = (row_a["canonical_smiles"], row_b["canonical_smiles"])
                    if cp not in seen_cliff_pairs:
                        seen_cliff_pairs.add(cp)
                        cliffs.append(
                            {
                                "transform": t_key,
                                "core_scaffold": _clean_frag_label(core),
                                "compound_a_name": row_a["name"],
                                "compound_a_smiles": row_a["canonical_smiles"],
                                "pchembl_a": round(row_a["pchembl"], 2),
                                "compound_b_name": row_b["name"],
                                "compound_b_smiles": row_b["canonical_smiles"],
                                "pchembl_b": round(row_b["pchembl"], 2),
                                "delta_pchembl": round(delta_p, 2),
                            }
                        )

    summarized_transforms: List[Dict[str, Any]] = []
    for t_key, p_list in transforms.items():
        r_from, r_to = t_key.split(" >> ", 1)
        deltas = [p["delta_pchembl"] for p in p_list]
        mean_d = round(sum(deltas) / len(deltas), 3)
        if mean_d <= 0:
            continue
        summarized_transforms.append(
            {
                "transform": t_key,
                "from_group": r_from,
                "to_group": r_to,
                "pair_count": len(p_list),
                "mean_delta_pchembl": mean_d,
                "max_delta_pchembl": round(max(deltas), 2),
                "cliff_count": sum(1 for d in deltas if d >= float(cliff_threshold)),
                "example_pairs": [p["pair_label"] for p in p_list[:2]],
            }
        )

    summarized_transforms.sort(key=lambda x: (-x["cliff_count"], -x["mean_delta_pchembl"], -x["pair_count"]))
    cliffs.sort(key=lambda x: -x["delta_pchembl"])
    return {
        "transforms": summarized_transforms[:20],
        "activity_cliffs": cliffs[:15],
    }
