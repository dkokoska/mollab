from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem, rdDepictor

from .chem import compute_full_rdkit_profile, standardize_smiles

# Presets use [*:1] as the attachment dummy atom
SUBSTITUENT_PRESETS: Dict[str, Tuple[str, str]] = {
    "CH3": ("Methyl (-CH3)", "[*:1]C"),
    "F": ("Fluoro (-F)", "[*:1]F"),
    "Cl": ("Chloro (-Cl)", "[*:1]Cl"),
    "Br": ("Bromo (-Br)", "[*:1]Br"),
    "OH": ("Hydroxyl (-OH)", "[*:1]O"),
    "OCH3": ("Methoxy (-OCH3)", "[*:1]OC"),
    "NH2": ("Amino (-NH2)", "[*:1]N"),
    "NMe2": ("Dimethylamino (-NMe2)", "[*:1]N(C)C"),
    "CF3": ("Trifluoromethyl (-CF3)", "[*:1]C(F)(F)F"),
    "CN": ("Nitrile (-CN)", "[*:1]C#N"),
    "COOH": ("Carboxylic Acid (-COOH)", "[*:1]C(=O)O"),
    "CONH2": ("Amide (-CONH2)", "[*:1]C(=O)N"),
    "Ph": ("Phenyl (-Ph)", "[*:1]c1ccccc1"),
    "cPr": ("Cyclopropyl (-cPr)", "[*:1]C1CC1"),
    "SO2NH2": ("Sulfonamide (-SO2NH2)", "[*:1]S(=O)(=O)N"),
    "Morpholine": ("Morpholine", "[*:1]N1CCOCC1"),
}

ELEMENT_NUMBERS: Dict[str, int] = {
    "C": 6,
    "N": 7,
    "O": 8,
    "F": 9,
    "P": 15,
    "S": 16,
    "Cl": 17,
    "Br": 35,
    "I": 53,
}

_BIOISOSTERE_REACTIONS: Dict[str, Tuple[str, str]] = {
    "phenyl_to_pyridine": ("Phenyl -> Pyridine (CH -> N)", "[cH1:1]([c:2])[c:3]>>[nX2:1]([c:2])[c:3]"),
    "methyl_to_cf3": ("Methyl -> CF3", "[#6:1][CH3]>>[#6:1]C(F)(F)F"),
    "acid_to_tetrazole": ("Carboxylic Acid -> Tetrazole", "[#6:1]C(=O)[OX2H1]>>[#6:1]c1nnn[nH]1"),
    "ester_to_amide": ("Ester -> Amide", "[#6:1]C(=O)O[#6:2]>>[#6:1]C(=O)N[#6:2]"),
    "add_fluoro": ("Aryl C-H -> C-F", "[cH1:1]>>[c:1]F"),
    "oh_to_och3": ("Hydroxyl -> Methoxy", "[#6:1][OX2H1]>>[#6:1]OC"),
}


def get_2d_graph(smiles: str) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles)
    mol = Chem.Mol(prof["mol"])
    prof.pop("mol", None)

    from .agro import compute_agro_profile

    agro_blk = compute_agro_profile(prof)
    alerts_list = prof.get("alerts") or []
    high_alerts_count = sum(1 for a in alerts_list if a.get("severity") == "high")
    dom_pka = (prof.get("ionization") or {}).get("dominant_pka")

    rdDepictor.Compute2DCoords(mol)
    conf = mol.GetConformer()
    n_atoms = mol.GetNumAtoms()

    raw_coords: List[Tuple[float, float]] = []
    for i in range(n_atoms):
        pt = conf.GetAtomPosition(i)
        raw_coords.append((float(pt.x), float(pt.y)))

    xs = [p[0] for p in raw_coords] or [0.0]
    ys = [p[1] for p in raw_coords] or [0.0]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    span_x = max(1e-4, max_x - min_x)
    span_y = max(1e-4, max_y - min_y)

    # Uniform scale into 400x260 viewBox with generous margin
    pad_x, pad_y = 48.0, 36.0
    draw_w = 400.0 - 2.0 * pad_x
    draw_h = 260.0 - 2.0 * pad_y
    scale = min(draw_w / span_x, draw_h / span_y)
    # Clamp single-atom or tiny molecules so bonds aren't gigantic
    scale = min(scale, 42.0)

    cx_mol = 0.5 * (min_x + max_x)
    cy_mol = 0.5 * (min_y + max_y)

    atoms: List[Dict[str, Any]] = []
    for atom in mol.GetAtoms():
        idx = atom.GetIdx()
        px, py = raw_coords[idx]
        sx = 200.0 + (px - cx_mol) * scale
        sy = 130.0 - (py - cy_mol) * scale  # SVG Y points downward
        atoms.append(
            {
                "idx": idx,
                "symbol": atom.GetSymbol(),
                "x": round(sx, 2),
                "y": round(sy, 2),
                "formal_charge": int(atom.GetFormalCharge()),
                "is_aromatic": bool(atom.GetIsAromatic()),
                "in_ring": bool(atom.IsInRing()),
                "implicit_h": int(atom.GetTotalNumHs()),
                "degree": int(atom.GetDegree()),
            }
        )

    bonds: List[Dict[str, Any]] = []
    for bond in mol.GetBonds():
        btype = bond.GetBondType()
        if bond.GetIsAromatic():
            order = 1.5
        elif btype == Chem.BondType.DOUBLE:
            order = 2.0
        elif btype == Chem.BondType.TRIPLE:
            order = 3.0
        else:
            order = 1.0
        bonds.append(
            {
                "idx": bond.GetIdx(),
                "a1": bond.GetBeginAtomIdx(),
                "a2": bond.GetEndAtomIdx(),
                "order": order,
                "is_aromatic": bool(bond.GetIsAromatic()),
            }
        )

    return {
        "canonical_smiles": prof["canonical_smiles"],
        "formula": prof["formula"],
        "atoms": atoms,
        "bonds": bonds,
        "descriptors": prof["descriptors"],
        "boiled_egg": prof["boiled_egg"],
        "solubility": prof["solubility"],
        "alerts_count": len(alerts_list),
        "high_alerts_count": high_alerts_count,
        "dominant_pka": float(dom_pka) if dom_pka is not None else None,
        "agro_herbicide_score": round(float(agro_blk.get("herbicide_score", 0.0)), 1),
        "agro_mobility_class": str(agro_blk.get("mobility_class") or ""),
        "soil_dt50_days": (
            round(float(agro_blk["soil_dt50_days"]), 1)
            if agro_blk.get("soil_dt50_days") is not None
            else None
        ),
    }


def _pick_largest_smiles(mol: Chem.Mol) -> str:
    frags = Chem.GetMolFrags(mol, asMols=True, sanitizeFrags=False)
    if not frags:
        raise ValueError("Edit left no valid atoms.")
    best = max(frags, key=lambda m: m.GetNumHeavyAtoms())
    if best.GetNumHeavyAtoms() < 2:
        raise ValueError("Molecule must retain at least 2 heavy atoms.")
    Chem.SanitizeMol(best)
    _, canon, _, _ = standardize_smiles(Chem.MolToSmiles(best, isomericSmiles=True))
    return canon


def apply_sketch_mutation(
    smiles: str,
    action: str,
    atom_idx: Optional[int] = None,
    target_atom_idx: Optional[int] = None,
    value: Optional[str] = None,
) -> Dict[str, Any]:
    base_mol, base_canon, _, _ = standardize_smiles(smiles)
    base_graph = get_2d_graph(base_canon)
    base_desc = base_graph["descriptors"]

    n_atoms = base_mol.GetNumAtoms()
    act = (action or "").strip().lower()
    change_summary = act

    if act == "replace_element":
        if atom_idx is None or atom_idx < 0 or atom_idx >= n_atoms:
            raise ValueError("Invalid atom index.")
        elem = (value or "").strip()
        z = ELEMENT_NUMBERS.get(elem)
        if z is None:
            raise ValueError(f"Unsupported element '{elem}'.")
        rw = Chem.RWMol(base_mol)
        atom = rw.GetAtomWithIdx(atom_idx)
        atom.SetAtomicNum(z)
        atom.SetFormalCharge(0)
        atom.SetNoImplicit(False)
        atom.SetNumExplicitHs(0)
        try:
            Chem.SanitizeMol(rw)
        except Exception as exc:
            raise ValueError(f"Invalid valence for {elem} at atom #{atom_idx}: {exc}") from exc
        _, new_canon, _, _ = standardize_smiles(Chem.MolToSmiles(rw, isomericSmiles=True))
        change_summary = f"Replaced atom #{atom_idx} with {elem}"

    elif act == "attach_group":
        if atom_idx is None or atom_idx < 0 or atom_idx >= n_atoms:
            raise ValueError("Select an atom to attach the substituent.")
        key = (value or "").strip()
        if key in SUBSTITUENT_PRESETS:
            label, grp_smi = SUBSTITUENT_PRESETS[key]
        else:
            label = key
            grp_smi = key if "*" in key else f"[*:1]{key}"
        grp_mol = Chem.MolFromSmiles(grp_smi)
        if grp_mol is None:
            raise ValueError(f"Could not parse substituent '{key}'.")

        dummy_indices = [a.GetIdx() for a in grp_mol.GetAtoms() if a.GetAtomicNum() == 0]
        if not dummy_indices:
            raise ValueError("Substituent template needs an attachment point (*).")
        d_local = dummy_indices[0]
        neighbors = grp_mol.GetAtomWithIdx(d_local).GetNeighbors()
        if not neighbors:
            raise ValueError("Substituent attachment point is disconnected.")
        nbr_local = neighbors[0].GetIdx()

        combo = Chem.CombineMols(base_mol, grp_mol)
        rw = Chem.RWMol(combo)
        offset = base_mol.GetNumAtoms()
        d_global = offset + d_local
        nbr_global = offset + nbr_local

        rw.GetAtomWithIdx(atom_idx).SetNumExplicitHs(0)
        rw.GetAtomWithIdx(atom_idx).SetNoImplicit(False)
        rw.AddBond(atom_idx, nbr_global, Chem.BondType.SINGLE)
        rw.RemoveAtom(d_global)
        try:
            Chem.SanitizeMol(rw)
        except Exception as exc:
            raise ValueError(f"Cannot attach {label} at atom #{atom_idx} (valence exceeded).") from exc
        _, new_canon, _, _ = standardize_smiles(Chem.MolToSmiles(rw, isomericSmiles=True))
        change_summary = f"Attached {label} at atom #{atom_idx}"

    elif act == "cycle_bond":
        if atom_idx is None or target_atom_idx is None:
            raise ValueError("Specify both endpoints of the bond.")
        if atom_idx < 0 or atom_idx >= n_atoms or target_atom_idx < 0 or target_atom_idx >= n_atoms:
            raise ValueError("Atom index out of range.")
        rw = Chem.RWMol(base_mol)
        bond = rw.GetBondBetweenAtoms(atom_idx, target_atom_idx)
        if bond is None:
            raise ValueError("No bond exists between those atoms.")
        explicit = (value or "").strip().upper()
        order_map = {
            "SINGLE": Chem.BondType.SINGLE,
            "DOUBLE": Chem.BondType.DOUBLE,
            "TRIPLE": Chem.BondType.TRIPLE,
        }
        if explicit in order_map:
            next_type = order_map[explicit]
        else:
            cur = bond.GetBondType()
            if cur == Chem.BondType.SINGLE:
                next_type = Chem.BondType.DOUBLE
            elif cur == Chem.BondType.DOUBLE:
                next_type = Chem.BondType.TRIPLE
            else:
                next_type = Chem.BondType.SINGLE
        bond.SetIsAromatic(False)
        rw.GetAtomWithIdx(atom_idx).SetIsAromatic(False)
        rw.GetAtomWithIdx(target_atom_idx).SetIsAromatic(False)
        bond.SetBondType(next_type)
        try:
            Chem.SanitizeMol(rw)
        except Exception as exc:
            raise ValueError(f"Cannot set bond to {next_type}: {exc}") from exc
        _, new_canon, _, _ = standardize_smiles(Chem.MolToSmiles(rw, isomericSmiles=True))
        change_summary = f"Changed bond {atom_idx}-{target_atom_idx} to {next_type.name}"

    elif act == "add_bond":
        if atom_idx is None or target_atom_idx is None or atom_idx == target_atom_idx:
            raise ValueError("Select two distinct atoms to bond.")
        if atom_idx < 0 or atom_idx >= n_atoms or target_atom_idx < 0 or target_atom_idx >= n_atoms:
            raise ValueError("Atom index out of range.")
        rw = Chem.RWMol(base_mol)
        if rw.GetBondBetweenAtoms(atom_idx, target_atom_idx) is not None:
            raise ValueError("Atoms are already bonded.")
        rw.AddBond(atom_idx, target_atom_idx, Chem.BondType.SINGLE)
        try:
            Chem.SanitizeMol(rw)
        except Exception as exc:
            raise ValueError(f"Invalid ring closure / bond: {exc}") from exc
        _, new_canon, _, _ = standardize_smiles(Chem.MolToSmiles(rw, isomericSmiles=True))
        change_summary = f"Added bond between atom #{atom_idx} and #{target_atom_idx}"

    elif act == "delete_bond":
        if atom_idx is None or target_atom_idx is None:
            raise ValueError("Specify both atoms of the bond to delete.")
        if atom_idx < 0 or atom_idx >= n_atoms or target_atom_idx < 0 or target_atom_idx >= n_atoms:
            raise ValueError("Atom index out of range.")
        rw = Chem.RWMol(base_mol)
        try:
            Chem.Kekulize(rw, clearAromaticFlags=True)
        except Exception:
            pass
        if rw.GetBondBetweenAtoms(atom_idx, target_atom_idx) is None:
            raise ValueError("No bond between selected atoms.")
        rw.RemoveBond(atom_idx, target_atom_idx)
        new_canon = _pick_largest_smiles(rw)
        change_summary = f"Removed bond {atom_idx}-{target_atom_idx}"

    elif act == "delete_atom":
        if atom_idx is None or atom_idx < 0 or atom_idx >= n_atoms:
            raise ValueError("Invalid atom index.")
        if n_atoms <= 2:
            raise ValueError("Cannot delete atom when <= 2 heavy atoms remain.")
        rw = Chem.RWMol(base_mol)
        try:
            Chem.Kekulize(rw, clearAromaticFlags=True)
        except Exception:
            pass
        rw.RemoveAtom(atom_idx)
        new_canon = _pick_largest_smiles(rw)
        change_summary = f"Deleted atom #{atom_idx}"

    elif act == "bioisostere":
        key = (value or "").strip()
        if key not in _BIOISOSTERE_REACTIONS:
            raise ValueError(f"Unknown bioisostere transform '{key}'.")
        desc, sma = _BIOISOSTERE_REACTIONS[key]
        rxn = AllChem.ReactionFromSmarts(sma)
        prods = rxn.RunReactants((base_mol,))
        new_canon = ""
        for tuple_p in prods:
            try:
                cand = Chem.MolToSmiles(tuple_p[0], isomericSmiles=True)
                _, c_smi, _, _ = standardize_smiles(cand)
                if c_smi != base_canon:
                    new_canon = c_smi
                    break
            except Exception:
                continue
        if not new_canon:
            raise ValueError(f"Transform '{desc}' did not match any functional group on this molecule.")
        change_summary = desc

    else:
        raise ValueError(f"Unknown sketch action '{action}'.")

    updated = get_2d_graph(new_canon)
    new_desc = updated["descriptors"]
    updated["deltas"] = {
        "mw": round(new_desc["mw"] - base_desc["mw"], 2),
        "clogp": round(new_desc["clogp"] - base_desc["clogp"], 2),
        "tpsa": round(new_desc["tpsa"] - base_desc["tpsa"], 2),
        "qed": round(new_desc["qed"] - base_desc["qed"], 3),
        "alerts_count": int(updated["alerts_count"] - base_graph["alerts_count"]),
        "agro_herbicide_score": round(
            float(updated["agro_herbicide_score"] - base_graph["agro_herbicide_score"]),
            1,
        ),
    }
    updated["change_summary"] = change_summary
    return updated
