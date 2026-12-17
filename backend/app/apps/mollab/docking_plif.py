import math
import re
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem

from .docking_targets import _VDW_RADII


def _build_ligand_2d_graph(mol_heavy: Chem.Mol) -> Dict[str, Any]:
    """Compute normalized [0, 1] 2D coordinates preserving aspect ratio for PoseView SVG mapping."""
    m = Chem.Mol(mol_heavy)
    m.RemoveAllConformers()
    try:
        AllChem.Compute2DCoords(m)
    except Exception:
        return {"atoms": [], "bonds": []}
    if m.GetNumConformers() == 0 or m.GetNumAtoms() == 0:
        return {"atoms": [], "bonds": []}

    conf = m.GetConformer(0)
    raw_pts = []
    for atom in m.GetAtoms():
        p = conf.GetAtomPosition(atom.GetIdx())
        raw_pts.append((float(p.x), float(p.y)))

    xs = [p[0] for p in raw_pts]
    ys = [p[1] for p in raw_pts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    span = max(max_x - min_x, max_y - min_y, 1e-4)

    atoms: List[Dict[str, Any]] = []
    for atom in m.GetAtoms():
        idx = int(atom.GetIdx())
        px, py = raw_pts[idx]
        nx = max(0.0, min(1.0, (px - cx) / span + 0.5))
        ny = max(0.0, min(1.0, (cy - py) / span + 0.5))
        sym = atom.GetSymbol()
        atoms.append(
            {
                "idx": idx,
                "label": f"{sym.upper()}{idx + 1}",
                "symbol": sym,
                "x": round(nx, 4),
                "y": round(ny, 4),
                "formal_charge": int(atom.GetFormalCharge()),
                "aromatic": bool(atom.GetIsAromatic()),
            }
        )

    bonds: List[Dict[str, Any]] = [
        {
            "a1": int(bond.GetBeginAtomIdx()),
            "a2": int(bond.GetEndAtomIdx()),
            "order": float(bond.GetBondTypeAsDouble()),
            "aromatic": bool(bond.GetIsAromatic()),
        }
        for bond in m.GetBonds()
    ]
    return {"atoms": atoms, "bonds": bonds}


def _extract_ligand_atom_props(mol_heavy: Chem.Mol) -> List[Dict[str, Any]]:
    props: List[Dict[str, Any]] = []
    for atom in mol_heavy.GetAtoms():
        sym = atom.GetSymbol().upper()
        vdw = _VDW_RADII.get(sym, 1.85)
        has_polar_nbr = any(n.GetAtomicNum() in (7, 8, 16) for n in atom.GetNeighbors())
        is_hydrophobic = (sym == "C" and not has_polar_nbr) or sym in ("F", "CL", "BR", "I")
        is_donor = atom.GetAtomicNum() in (7, 8, 16) and atom.GetTotalNumHs() > 0
        is_acceptor = atom.GetAtomicNum() in (7, 8)
        fc = int(atom.GetFormalCharge())
        props.append(
            {
                "idx": atom.GetIdx(),
                "symbol": sym,
                "vdw": vdw,
                "aromatic": bool(atom.GetIsAromatic()),
                "halogen": sym in ("F", "CL", "BR", "I"),
                "hydrophobic": is_hydrophobic,
                "donor": is_donor,
                "acceptor": is_acceptor,
                "pos": fc > 0 or (atom.GetAtomicNum() == 7 and not atom.GetIsAromatic() and atom.GetTotalNumHs() > 0),
                "neg": fc < 0 or (atom.GetAtomicNum() == 8 and any(n.GetAtomicNum() == 6 and n.GetTotalDegree() == 3 for n in atom.GetNeighbors())),
            }
        )
    return props


def _compute_plif(
    lig_coords: List[Tuple[float, float, float]],
    lig_props: List[Dict[str, Any]],
    pocket_atoms: List[Dict[str, Any]],
    metal_atoms: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    interactions: List[Dict[str, Any]] = []
    seen_res_type: set[Tuple[str, str]] = set()

    if metal_atoms:
        for li, (lx, ly, lz) in enumerate(lig_coords):
            lp = lig_props[li]
            if lp["symbol"] not in ("O", "N", "S", "P"):
                continue
            for ma in metal_atoms:
                mx, my, mz = ma["coord"]
                mdist = math.sqrt((lx - mx) ** 2 + (ly - my) ** 2 + (lz - mz) ** 2)
                if mdist <= 3.2:
                    key = (ma["residue"], "Metal Anchor")
                    if key not in seen_res_type:
                        seen_res_type.add(key)
                        interactions.append(
                            {
                                "residue": ma["residue"],
                                "receptor_atom": ma["element"],
                                "ligand_atom": f"{lp['symbol']}{li + 1}",
                                "interaction_type": "Metal Anchor",
                                "distance_angstrom": round(mdist, 2),
                                "ligand_coord": [round(lx, 3), round(ly, 3), round(lz, 3)],
                                "receptor_coord": [round(mx, 3), round(my, 3), round(mz, 3)],
                            }
                        )

    for li, (lx, ly, lz) in enumerate(lig_coords):
        lp = lig_props[li]
        for ra in pocket_atoms:
            rx, ry, rz = ra["coord"]
            dist = math.sqrt((lx - rx) ** 2 + (ly - ry) ** 2 + (lz - rz) ** 2)
            if dist > 4.5:
                continue

            res_label = ra["residue"]
            if dist < 2.0:
                itype = "Clash"
            elif (lp["pos"] and ra["neg"]) or (lp["neg"] and ra["pos"]):
                itype = "Salt Bridge"
            elif dist <= 3.5 and ((lp["donor"] and ra["acceptor"]) or (lp["acceptor"] and ra["donor"])):
                itype = "H-Bond"
            elif dist <= 4.2 and lp["hydrophobic"] and ra["hydrophobic"]:
                itype = "Hydrophobic"
            else:
                continue

            key = (res_label, itype)
            if key in seen_res_type:
                continue
            seen_res_type.add(key)
            interactions.append(
                {
                    "residue": res_label,
                    "receptor_atom": ra["atom_name"],
                    "ligand_atom": f"{lp['symbol']}{li + 1}",
                    "interaction_type": itype,
                    "distance_angstrom": round(dist, 2),
                    "ligand_coord": [round(lx, 3), round(ly, 3), round(lz, 3)],
                    "receptor_coord": [round(rx, 3), round(ry, 3), round(rz, 3)],
                }
            )

    order = {"Metal Anchor": 0, "H-Bond": 1, "Salt Bridge": 2, "Hydrophobic": 3, "Clash": 4}
    interactions.sort(key=lambda x: (order.get(x["interaction_type"], 9), x["distance_angstrom"]))
    return interactions[:18]


def _match_resistance_residues(
    interactions: List[Dict[str, Any]],
    resistance_sites: Optional[List[Dict[str, Any]]],
) -> List[str]:
    if not resistance_sites:
        return []
    site_keys = []
    for s in resistance_sites:
        raw_res = str(s.get("residue") or "")
        norm_key = re.sub(r"[^A-Z0-9]", "", raw_res.upper())
        if len(norm_key) >= 4:
            site_keys.append((norm_key, str(s.get("mutation") or raw_res)))

    hits: List[str] = []
    seen: set[str] = set()
    for inter in interactions:
        res_norm = re.sub(r"[^A-Z0-9]", "", str(inter.get("residue") or "").upper())
        for key, mut_label in site_keys:
            if key in res_norm or res_norm in key:
                if mut_label not in seen:
                    seen.add(mut_label)
                    hits.append(mut_label)
    return hits
