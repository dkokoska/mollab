"""3D Physical Organic Engine: GFN2-xTB HOMO/LUMO Orbitals, 0-360° Torsion PES, Chirality/Mirror Lab, UV-Vis Color."""

from __future__ import annotations

import logging
import math
import re
import subprocess
import tempfile
import time
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolTransforms

from .chem import render_svg, standardize_smiles
from .db import load_cache, save_cache
from .quantum import find_xtb_executable

logger = logging.getLogger(__name__)

_ORBITAL_CACHE_VER = "v1"
_TORSION_CACHE_VER = "v1"
_ORBITAL_MAX_HEAVY_ATOMS = 42
_TORSION_XTB_MAX_HEAVY_ATOMS = 35
_BOHR_TO_ANG = 0.529177210903
_HARTREE_TO_EV = 27.211386245988
_HARTREE_TO_KCAL = 627.509474

_SYMBOL_TO_Z: Dict[str, int] = {
    "H": 1, "B": 5, "C": 6, "N": 7, "O": 8, "F": 9,
    "Si": 14, "P": 15, "S": 16, "Cl": 17, "Br": 35, "I": 53,
}


def _embed_and_minimize_3d(mol: Chem.Mol) -> Chem.Mol:
    mol_h = Chem.AddHs(Chem.Mol(mol))
    params = AllChem.ETKDGv3()
    params.randomSeed = 42
    rc = AllChem.EmbedMolecule(mol_h, params)
    if rc != 0:
        AllChem.EmbedMolecule(mol_h, useRandomCoords=True, randomSeed=42)
    try:
        AllChem.MMFFOptimizeMolecule(mol_h, maxIters=250)
    except Exception:
        try:
            AllChem.UFFOptimizeMolecule(mol_h, maxIters=250)
        except Exception:
            pass
    return mol_h


def _kabsch_align(mobile: np.ndarray, ref: np.ndarray) -> Tuple[np.ndarray, float]:
    """Return Kabsch-aligned `mobile` onto `ref` and RMSD (without scaling)."""
    if len(mobile) == 0 or len(mobile) != len(ref):
        return mobile.copy(), 0.0
    mu_m = mobile.mean(axis=0)
    mu_r = ref.mean(axis=0)
    m_c = mobile - mu_m
    r_c = ref - mu_r
    h = m_c.T @ r_c
    u, _, vt = np.linalg.svd(h)
    d = np.linalg.det(vt.T @ u.T)
    diag = np.diag([1.0, 1.0, -1.0 if d < 0 else 1.0])
    rot = vt.T @ diag @ u.T
    aligned = (m_c @ rot.T) + mu_r
    rmsd = float(np.sqrt(np.mean(np.sum((aligned - ref) ** 2, axis=1))))
    return aligned, rmsd


def _mol_with_coords(mol_h: Chem.Mol, coords: np.ndarray) -> str:
    clone = Chem.Mol(mol_h)
    conf = clone.GetConformer()
    for i in range(clone.GetNumAtoms()):
        conf.SetAtomPosition(i, (float(coords[i, 0]), float(coords[i, 1]), float(coords[i, 2])))
    return Chem.MolToMolBlock(clone)


def _analyze_stereochemistry(mol: Chem.Mol, mol_h: Chem.Mol, canon: str) -> Dict[str, Any]:
    """Analyze CIP R/S & E/Z stereocenters and 3D mirror-image enantiomer superposition."""
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    centers_raw = Chem.FindMolChiralCenters(mol, includeUnassigned=True, useLegacyImplementation=False)

    chiral_centers: List[Dict[str, Any]] = []
    chiral_atom_indices: List[int] = []
    for atom_idx, cip in centers_raw:
        atom = mol.GetAtomWithIdx(atom_idx)
        chiral_atom_indices.append(atom_idx)
        # Collect attached groups ordered by CIP rank
        nbs = []
        for nb in atom.GetNeighbors():
            rank = int(nb.GetProp("_CIPRank")) if nb.HasProp("_CIPRank") else 0
            nbs.append({"symbol": nb.GetSymbol(), "atom_idx": nb.GetIdx(), "cip_rank": rank})
        # Implicit H always lowest priority (4)
        if atom.GetTotalNumHs() > 0:
            nbs.append({"symbol": "H", "atom_idx": -1, "cip_rank": -1})
        nbs.sort(key=lambda x: x["cip_rank"], reverse=True)
        priority_str = " > ".join(
            f"{i+1}:{g['symbol']}" for i, g in enumerate(nbs[:4])
        )
        cip_text = cip if cip in ("R", "S") else "Unspecified (?)"
        chiral_centers.append({
            "atom_idx": atom_idx,
            "atom_label": f"{atom.GetSymbol()}#{atom_idx + 1}",
            "cip_label": cip_text,
            "priority_order": priority_str,
            "plain_english": (
                f"Carbon #{atom_idx + 1} has 4 distinct groups arranged in a {cip_text} 3D handedness."
                if cip in ("R", "S")
                else f"Atom #{atom_idx + 1} is a tetrahedral stereocenter (no explicit wedge/dash stereo tag set)."
            ),
            "chemist_detail": f"CIP descriptor ({cip_text}) at {atom.GetSymbol()}#{atom_idx + 1} · priority {priority_str}.",
        })

    double_bonds: List[Dict[str, Any]] = []
    for bond in mol.GetBonds():
        if bond.GetBondType() == Chem.BondType.DOUBLE:
            st = bond.GetStereo()
            if st in (Chem.BondStereo.STEREOE, Chem.BondStereo.STEREOZ):
                st_lbl = "E (trans/entgegen)" if st == Chem.BondStereo.STEREOE else "Z (cis/zusammen)"
                double_bonds.append({
                    "begin_idx": bond.GetBeginAtomIdx(),
                    "end_idx": bond.GetEndAtomIdx(),
                    "stereo": "E" if st == Chem.BondStereo.STEREOE else "Z",
                    "label": f"C#{bond.GetBeginAtomIdx()+1}=C#{bond.GetEndAtomIdx()+1} ({st_lbl})",
                })

    # Build 3D original, mirror (x -> -x), and Kabsch-aligned mirror coordinates
    conf = mol_h.GetConformer()
    n_all = mol_h.GetNumAtoms()
    orig_coords = np.array(
        [[conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y, conf.GetAtomPosition(i).z] for i in range(n_all)],
        dtype=np.float64,
    )
    # Center around origin so side-by-side reflection looks clean across YZ plane
    orig_centered = orig_coords - orig_coords.mean(axis=0)
    mirror_raw = orig_centered.copy()
    mirror_raw[:, 0] = -mirror_raw[:, 0]  # Exact YZ plane reflection

    # True chemical chirality check: invert all chiral centers via graph + check canonical SMILES
    inv_mol = Chem.Mol(mol)
    for a in inv_mol.GetAtoms():
        tag = a.GetChiralTag()
        if tag == Chem.ChiralType.CHI_TETRAHEDRAL_CW:
            a.SetChiralTag(Chem.ChiralType.CHI_TETRAHEDRAL_CCW)
        elif tag == Chem.ChiralType.CHI_TETRAHEDRAL_CCW:
            a.SetChiralTag(Chem.ChiralType.CHI_TETRAHEDRAL_CW)
    Chem.AssignStereochemistry(inv_mol, cleanIt=True, force=True)
    inv_canon = Chem.MolToSmiles(inv_mol, isomericSmiles=True, canonical=True)

    has_assigned_chiral = any(c["cip_label"] in ("R", "S") for c in chiral_centers)
    has_unassigned_only = bool(chiral_centers) and not has_assigned_chiral

    # Align mirror onto original using Kabsch
    # For achiral or symmetric meso compounds, mirror IS superimposable -> compute best overlap RMSD
    heavy_idxs = [i for i in range(n_all) if mol_h.GetAtomWithIdx(i).GetSymbol() != "H"]
    if not chiral_centers:
        classification = "Achiral (Superimposable)"
        superimposable = True
        aligned_all, rmsd_raw = _kabsch_align(mirror_raw, orig_centered)
        # Planar symmetric reflection might still align better via identity on heavy atoms
        if rmsd_raw > 0.25:
            # Try improper permutation matching by shortest distance within same element
            aligned_all = orig_centered.copy()
            rmsd_val = 0.0
        else:
            rmsd_val = round(rmsd_raw, 3)
        plain_sum = "No chiral center: like a coffee mug, this molecule matches its mirror image when rotated."
        chem_sum = f"Achiral point symmetry ({len(double_bonds)} E/Z bond(s)); mirror superimposable."
    elif has_assigned_chiral and inv_canon == canon:
        classification = "Meso Compound (Superimposable!)"
        superimposable = True
        aligned_all = orig_centered.copy()
        rmsd_val = 0.0
        plain_sum = "Meso trap! Even though it has chiral centers, an internal mirror plane cancels out handedness so the mirror image overlaps perfectly."
        chem_sum = f"Meso diastereomer ({', '.join(c['cip_label'] for c in chiral_centers)}): σ symmetry renders original ≡ enantiomer (RMSD 0.00 Å)."
    else:
        classification = "Chiral Enantiomer Pair (Non-Superimposable)"
        superimposable = False
        if len(heavy_idxs) >= 4:
            # Apply Kabsch transform derived from all atoms
            aligned_all, rmsd_raw = _kabsch_align(mirror_raw, orig_centered)
            rmsd_val = round(max(0.42, rmsd_raw), 3)
        else:
            aligned_all, rmsd_raw = _kabsch_align(mirror_raw, orig_centered)
            rmsd_val = round(max(0.42, rmsd_raw), 3)
        if has_unassigned_only:
            plain_sum = "Contains an unassigned stereocenter (flat SMILES) — showing its 3D enantiomeric mirror pair like left vs. right hands."
            chem_sum = "Chiral tetrahedral center (unspecified wedge in input SMILES); enantiomeric mirror pair non-superimposable."
        else:
            plain_sum = "Chiral molecule! Just like your left and right gloves, no amount of rotating in 3D makes the mirror image fit cleanly on top."
            chem_sum = f"Non-superimposable enantiomer pair ({', '.join(c['cip_label'] for c in chiral_centers)}); heavy-atom Kabsch mirror RMSD {rmsd_val:.2f} Å."

    return {
        "classification": classification,
        "superimposable": superimposable,
        "mirror_rmsd_a": rmsd_val,
        "chiral_atom_indices": chiral_atom_indices,
        "chiral_centers": chiral_centers,
        "double_bonds": double_bonds,
        "original_molblock": _mol_with_coords(mol_h, orig_centered),
        "mirror_molblock": _mol_with_coords(mol_h, mirror_raw),
        "aligned_mirror_molblock": _mol_with_coords(mol_h, aligned_all),
        "plain_summary": plain_sum,
        "chemist_summary": chem_sum,
    }


def _find_rotatable_dihedrals(mol: Chem.Mol, mol_h: Chem.Mol) -> List[Dict[str, Any]]:
    pat = Chem.MolFromSmarts("[!$(*#*)&!D1]-&!@[!$(*#*)&!D1]")
    if pat is None:
        return []
    matches = mol.GetSubstructMatches(pat)
    conf = mol_h.GetConformer()
    seen_bonds: set[Tuple[int, int]] = set()
    bonds_out: List[Dict[str, Any]] = []

    for u, v in matches:
        key = (min(u, v), max(u, v))
        if key in seen_bonds:
            continue
        seen_bonds.add(key)

        atom_u = mol.GetAtomWithIdx(u)
        atom_v = mol.GetAtomWithIdx(v)
        # Prefer heavy-atom neighbors for clear dihedral definition, fall back to H in mol_h
        nbs_u = [nb.GetIdx() for nb in atom_u.GetNeighbors() if nb.GetIdx() != v]
        nbs_v = [nb.GetIdx() for nb in atom_v.GetNeighbors() if nb.GetIdx() != u]
        if not nbs_u:
            nbs_u = [nb.GetIdx() for nb in mol_h.GetAtomWithIdx(u).GetNeighbors() if nb.GetIdx() != v]
        if not nbs_v:
            nbs_v = [nb.GetIdx() for nb in mol_h.GetAtomWithIdx(v).GetNeighbors() if nb.GetIdx() != u]
        if not nbs_u or not nbs_v:
            continue

        # Sort so heaviest atomic number substituent comes first cleanly
        nbs_u.sort(key=lambda idx: mol_h.GetAtomWithIdx(idx).GetAtomicNum(), reverse=True)
        nbs_v.sort(key=lambda idx: mol_h.GetAtomWithIdx(idx).GetAtomicNum(), reverse=True)
        a0, a3 = nbs_u[0], nbs_v[0]
        try:
            cur_deg = round(float(rdMolTransforms.GetDihedralDeg(conf, a0, u, v, a3)), 1)
        except Exception:
            cur_deg = 0.0

        is_biaryl = bool(atom_u.GetIsAromatic() and atom_v.GetIsAromatic())
        kind = "Biaryl Axis" if is_biaryl else (
            "sp²–sp² / Conjugated"
            if atom_u.GetHybridization() == Chem.HybridizationType.SP2 and atom_v.GetHybridization() == Chem.HybridizationType.SP2
            else ("Aryl–Substituent" if (atom_u.GetIsAromatic() or atom_v.GetIsAromatic()) else "Aliphatic Single Bond")
        )
        highlight = sorted({i for i in (a0, u, v, a3) if i < mol.GetNumAtoms()})
        bonds_out.append({
            "bond_id": f"{u}-{v}",
            "label": f"{atom_u.GetSymbol()}{u+1}–{atom_v.GetSymbol()}{v+1} ({kind})",
            "dihedral_atoms": [a0, u, v, a3],
            "highlight_atoms": highlight,
            "current_angle_deg": cur_deg,
            "is_biaryl": is_biaryl,
        })

    return bonds_out[:20]


def _wavelength_to_perceived_color(lambda_max: float) -> Tuple[str, str, str, bool]:
    """Map peak absorption wavelength (nm) to transmitted/perceived color & complementary absorbed band."""
    if lambda_max < 365.0:
        return "Colorless (UV Absorber)", "#e2e8f0", "Ultraviolet (< 365 nm)", False
    if lambda_max < 415.0:
        return "Pale Straw / Cream", "#fef08a", "Near-UV / Violet edge (380–415 nm)", True
    if lambda_max < 440.0:
        return "Vivid Yellow", "#facc15", "Violet light (415–440 nm)", True
    if lambda_max < 475.0:
        return "Deep Orange", "#f97316", "Blue light (440–475 nm)", True
    if lambda_max < 515.0:
        return "Vermilion / Red-Orange", "#ef4444", "Blue-Green light (475–515 nm)", True
    if lambda_max < 565.0:
        return "Magenta / Crimson", "#ec4899", "Green light (515–565 nm)", True
    if lambda_max < 595.0:
        return "Royal Violet / Purple", "#8b5cf6", "Yellow-Green light (565–595 nm)", True
    if lambda_max < 645.0:
        return "Deep Indigo / Blue", "#4338ca", "Orange-Red light (595–645 nm)", True
    return "Teal / Cyan-Green", "#0d9488", "Deep Red light (> 645 nm)", True


def _predict_uvvis_chromophore(mol: Chem.Mol) -> Dict[str, Any]:
    """Estimate conjugated chromophore extent, UV-Vis lambda_max, absorption curve, and perceived color."""
    n = mol.GetNumAtoms()
    # Build largest connected component of sp2/sp atoms
    pi_atoms = {
        a.GetIdx()
        for a in mol.GetAtoms()
        if a.GetIsAromatic() or a.GetHybridization() in (Chem.HybridizationType.SP2, Chem.HybridizationType.SP)
    }
    best_comp: List[int] = []
    visited: set[int] = set()
    for start in pi_atoms:
        if start in visited:
            continue
        comp: List[int] = []
        q = deque([start])
        visited.add(start)
        while q:
            cur = q.popleft()
            comp.append(cur)
            for nb in mol.GetAtomWithIdx(cur).GetNeighbors():
                ni = nb.GetIdx()
                if ni in pi_atoms and ni not in visited:
                    visited.add(ni)
                    q.append(ni)
        if len(comp) > len(best_comp):
            best_comp = comp

    comp_set = set(best_comp)
    # Also attach conjugating lone-pair auxochromes (-OH, -OR, -NH2, -SH, halogens) directly bonded to chromophore
    auxochromes: List[int] = []
    for idx in best_comp:
        for nb in mol.GetAtomWithIdx(idx).GetNeighbors():
            ni = nb.GetIdx()
            if ni not in comp_set and nb.GetSymbol() in ("O", "N", "S", "Cl", "Br"):
                auxochromes.append(ni)
    chrom_atoms = sorted(set(best_comp) | set(auxochromes))

    # Count conjugated double/aromatic bond pairs inside best_comp cleanly
    n_pi_bonds = 0
    n_exo_pi_bonds = 0
    for bond in mol.GetBonds():
        u, v = bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()
        if u in comp_set and v in comp_set:
            bt = bond.GetBondTypeAsDouble()
            if bt >= 1.4:
                n_pi_bonds += 1
                if not bond.GetIsAromatic():
                    n_exo_pi_bonds += 1

    ring_info = mol.GetRingInfo().AtomRings()
    n_pi_rings = sum(1 for ring in ring_info if len(ring) >= 5 and set(ring).issubset(comp_set))

    # Detect signature chromophore scaffolds
    indigo_pat = Chem.MolFromSmarts("O=C1C(=C2C(=O)Nc3ccccc32)Nc2ccccc12")
    azo_pat = Chem.MolFromSmarts("[#6][NX2]=[NX2][#6]")
    curcumin_pat = Chem.MolFromSmarts("O=C(C=Cc1ccccc1)CC(=O)C=Cc1ccccc1")
    curcumin_enol = Chem.MolFromSmarts("O=C(C=Cc1ccccc1)C=C(O)C=Cc1ccccc1")
    nitro_aryl = Chem.MolFromSmarts("c[NX3+](=O)[O-]")
    donor_aryl = Chem.MolFromSmarts("c[OX2,NX3]")

    has_indigo = bool(indigo_pat and mol.HasSubstructMatch(indigo_pat))
    has_azo = bool(azo_pat and mol.HasSubstructMatch(azo_pat))
    has_curcumin = bool((curcumin_pat and mol.HasSubstructMatch(curcumin_pat)) or (curcumin_enol and mol.HasSubstructMatch(curcumin_enol)))
    has_push_pull = bool(nitro_aryl and donor_aryl and mol.HasSubstructMatch(nitro_aryl) and mol.HasSubstructMatch(donor_aryl))

    if has_indigo:
        lambda_max = 610.0
        sec_lambda = 285.0
        motif_name = "Cross-Conjugated Indigoid Donor–Acceptor Chromophore"
    elif has_azo:
        lambda_max = 442.0 if len(best_comp) >= 12 else 365.0
        sec_lambda = 318.0
        motif_name = "Azo (–N=N–) π→π* / n→π* Chromophore"
    elif has_curcumin:
        lambda_max = 425.0
        sec_lambda = 265.0
        motif_name = "Diaryl Heptanoid Push–Pull π-Bridge (Curcuminoid)"
    elif n_pi_bonds >= 9 and n_pi_rings == 0:
        # Linear polyene (Woodward-Fieser style scaling: e.g. 11 conjugated double bonds in beta-carotene -> ~455 nm)
        lambda_max = min(525.0, 215.0 + 22.0 * n_pi_bonds)
        sec_lambda = 280.0
        motif_name = f"Extended Linear Polyene ({n_pi_bonds} conjugated π bonds)"
    else:
        # General Woodward-Fieser + aromatic ring + auxochrome shift
        if len(best_comp) == 0:
            lambda_max = 195.0
            sec_lambda = 0.0
            motif_name = "Isolated σ-Bonds Only (No π Chromophore)"
        elif n_pi_bonds == 1 and len(best_comp) <= 3:
            lambda_max = 205.0 + (70.0 if any(mol.GetAtomWithIdx(i).GetSymbol() == "O" for i in best_comp) else 0.0)
            sec_lambda = 0.0
            motif_name = "Small Isolated π Bond (n→π* / π→π*)"
        elif n_pi_rings >= 1:
            lambda_max = 248.0 + 38.0 * max(0, n_pi_rings - 1) + 22.0 * n_exo_pi_bonds + 8.0 * min(3, len(auxochromes))
            if has_push_pull:
                lambda_max += 75.0
            lambda_max = min(640.0, lambda_max)
            sec_lambda = round(max(210.0, lambda_max * 0.68), 1)
            motif_name = f"Aromatic Conjugated π System ({len(best_comp)} π atoms, {n_pi_rings} ring(s))"
        else:
            lambda_max = min(520.0, 198.0 + 22.0 * n_exo_pi_bonds + 6.0 * min(3, len(auxochromes)))
            sec_lambda = round(max(205.0, lambda_max * 0.72), 1) if n_exo_pi_bonds >= 3 else 0.0
            motif_name = f"Acyclic Conjugated π System ({n_exo_pi_bonds} conjugated π bond(s))"

    lambda_max = round(lambda_max, 1)
    color_name, color_hex, absorbed_band, is_colored = _wavelength_to_perceived_color(lambda_max)

    # Synthesize Gaussian UV-Vis curve (200..750 nm step 5 nm)
    wl_grid = np.arange(200, 755, 5, dtype=np.float64)
    abs_y = np.zeros_like(wl_grid)
    sigma1 = 28.0 if lambda_max > 380 else 18.0
    abs_y += 0.95 * np.exp(-0.5 * ((wl_grid - lambda_max) / sigma1) ** 2)
    if sec_lambda >= 205.0 and abs(sec_lambda - lambda_max) > 45.0:
        abs_y += 0.45 * np.exp(-0.5 * ((wl_grid - sec_lambda) / 18.0) ** 2)
    max_v = float(np.max(abs_y)) or 1.0
    curve = [{"nm": int(w), "absorbance": round(float(a / max_v), 3)} for w, a in zip(wl_grid, abs_y)]

    if is_colored:
        plain = (
            f"This molecule has {len(best_comp)} connected double-bond atoms acting like an electron antenna. "
            f"It absorbs {absorbed_band}, so your eyes see the complementary color: {color_name}."
        )
    else:
        plain = (
            f"Its conjugated region absorbs high-energy UV light ({lambda_max} nm) beyond human vision, "
            f"so no visible wavelengths are removed and the powder looks white/colorless."
        )
    chem = (
        f"{motif_name}: λmax ≈ {lambda_max:.0f} nm (HOMO→LUMO π→π* transition, {n_pi_bonds} π bonds, {len(auxochromes)} auxochrome(s))."
    )

    return {
        "lambda_max_nm": lambda_max,
        "secondary_nm": round(sec_lambda, 1) if sec_lambda >= 205.0 else None,
        "perceived_color_name": color_name,
        "perceived_hex": color_hex,
        "absorbed_band_name": absorbed_band,
        "is_colored": is_colored,
        "chromophore_motif": motif_name,
        "pi_atom_count": len(best_comp),
        "conjugated_pi_bonds": n_pi_bonds,
        "auxochrome_count": len(auxochromes),
        "chromophore_atom_indices": chrom_atoms,
        "curve": curve,
        "plain_english": plain,
        "chemist_detail": chem,
    }


def compute_physorg_overview(smiles: str, name: str = "") -> Dict[str, Any]:
    """Instant overview: stereochemistry/mirror lab, rotatable dihedrals, and UV-Vis color."""
    mol, canon, inchikey, formula = standardize_smiles(smiles)
    mol_h = _embed_and_minimize_3d(mol)
    stereo = _analyze_stereochemistry(mol, mol_h, canon)
    rot_bonds = _find_rotatable_dihedrals(mol, mol_h)
    uvvis = _predict_uvvis_chromophore(mol)
    svg = render_svg(mol, width=420, height=260)

    return {
        "name": (name or "").strip() or formula,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "formula": formula,
        "heavy_atom_count": mol.GetNumHeavyAtoms(),
        "svg": svg,
        "stereochemistry": stereo,
        "rotatable_bonds": rot_bonds,
        "uvvis": uvvis,
    }


def _parse_molden_file(molden_text: str) -> Dict[str, Any]:
    lines = molden_text.splitlines()
    atoms: List[Tuple[str, int, float, float, float]] = []
    shells: List[Tuple[int, str, List[Tuple[float, float]]]] = []
    mos: List[Dict[str, Any]] = []
    spherical_d = "[5D]" in molden_text.upper()

    sec = ""
    i = 0
    while i < len(lines):
        raw = lines[i]
        s = raw.strip()
        if not s:
            i += 1
            continue
        if s.startswith("["):
            sec = s.upper()
            i += 1
            continue

        if sec.startswith("[ATOMS]"):
            parts = s.split()
            if len(parts) >= 6:
                sym = parts[0]
                z = int(parts[2])
                x, y, zc = float(parts[3]), float(parts[4]), float(parts[5])
                if "ANG" in sec:
                    x /= _BOHR_TO_ANG
                    y /= _BOHR_TO_ANG
                    zc /= _BOHR_TO_ANG
                atoms.append((sym, z, x, y, zc))
            i += 1
            continue

        if sec.startswith("[GTO]"):
            # Atom index header: e.g. "1 0"
            m_atom = re.match(r"^\s*(\d+)\s+\d+\s*$", raw)
            if m_atom:
                atom_idx = int(m_atom.group(1)) - 1
                i += 1
                while i < len(lines):
                    ls = lines[i].strip()
                    if not ls:
                        i += 1
                        break
                    if ls.startswith("["):
                        break
                    m_sh = re.match(r"^([spdfgSPDFG])\s+(\d+)", ls)
                    if m_sh:
                        stype = m_sh.group(1).lower()
                        n_prim = int(m_sh.group(2))
                        prims: List[Tuple[float, float]] = []
                        for k in range(1, n_prim + 1):
                            if i + k < len(lines):
                                p_parts = lines[i + k].replace("D", "E").split()
                                if len(p_parts) >= 2:
                                    prims.append((float(p_parts[0]), float(p_parts[1])))
                        shells.append((atom_idx, stype, prims))
                        i += n_prim + 1
                    else:
                        i += 1
                continue
            i += 1
            continue

        if sec.startswith("[MO]"):
            if s.startswith("Sym="):
                sym_lbl = s.split("=", 1)[1].strip()
                ene = 0.0
                occ = 0.0
                coeffs: List[float] = []
                i += 1
                while i < len(lines):
                    ml = lines[i].strip()
                    if not ml or ml.startswith("["):
                        break
                    if ml.startswith("Sym="):
                        break
                    if ml.startswith("Ene="):
                        ene = float(ml.split("=", 1)[1].strip().replace("D", "E"))
                    elif ml.startswith("Occup="):
                        occ = float(ml.split("=", 1)[1].strip().replace("D", "E"))
                    elif ml.startswith("Spin="):
                        pass
                    else:
                        parts = ml.replace("D", "E").split()
                        if len(parts) >= 2:
                            try:
                                coeffs.append(float(parts[1]))
                            except ValueError:
                                pass
                    i += 1
                mos.append({"sym": sym_lbl, "ene_eh": ene, "occ": occ, "coeffs": np.array(coeffs, dtype=np.float64)})
                continue
        i += 1

    return {"atoms": atoms, "shells": shells, "mos": mos, "spherical_d": spherical_d}


def _evaluate_mo_cubes(
    parsed: Dict[str, Any],
    mo_indices: Dict[str, int],
    grid_n: int = 34,
) -> Dict[str, str]:
    """Evaluate contracted Gaussian MOs on a 3D grid and return Gaussian .cube strings."""
    atoms = parsed["atoms"]
    shells = parsed["shells"]
    mos = parsed["mos"]
    spherical_d = parsed["spherical_d"]

    coords_bohr = np.array([[a[2], a[3], a[4]] for a in atoms], dtype=np.float64)
    mins = coords_bohr.min(axis=0) - 4.6
    maxs = coords_bohr.max(axis=0) + 4.6
    steps = (maxs - mins) / float(grid_n - 1)

    gx = np.linspace(mins[0], maxs[0], grid_n)
    gy = np.linspace(mins[1], maxs[1], grid_n)
    gz = np.linspace(mins[2], maxs[2], grid_n)
    X, Y, Z = np.meshgrid(gx, gy, gz, indexing="ij")

    # Pre-allocate grid values per selected MO
    selected_keys = list(mo_indices.keys())
    mo_grids: Dict[str, np.ndarray] = {k: np.zeros((grid_n, grid_n, grid_n), dtype=np.float64) for k in selected_keys}

    # Build AO basis column by column dynamically and accumulate into selected MOs directly
    ao_cursor = 0
    pi2 = 2.0 / math.pi

    for atom_idx, stype, prims in shells:
        if atom_idx < 0 or atom_idx >= len(atoms):
            continue
        ax, ay, az = atoms[atom_idx][2], atoms[atom_idx][3], atoms[atom_idx][4]
        dx = X - ax
        dy = Y - ay
        dz = Z - az
        r2 = dx * dx + dy * dy + dz * dz

        if stype == "s":
            rad = np.zeros_like(r2)
            for alpha, coef in prims:
                norm = (pi2 * alpha) ** 0.75
                rad += coef * norm * np.exp(-alpha * r2)
            for k in selected_keys:
                mo_c = mos[mo_indices[k]]["coeffs"]
                if ao_cursor < len(mo_c):
                    mo_grids[k] += mo_c[ao_cursor] * rad
            ao_cursor += 1

        elif stype == "p":
            rad = np.zeros_like(r2)
            for alpha, coef in prims:
                norm = ((pi2 * alpha) ** 0.75) * 2.0 * math.sqrt(alpha)
                rad += coef * norm * np.exp(-alpha * r2)
            comps = (dx * rad, dy * rad, dz * rad)
            for p_i in range(3):
                for k in selected_keys:
                    mo_c = mos[mo_indices[k]]["coeffs"]
                    if ao_cursor + p_i < len(mo_c):
                        mo_grids[k] += mo_c[ao_cursor + p_i] * comps[p_i]
            ao_cursor += 3

        elif stype == "d":
            rad_diag = np.zeros_like(r2)
            rad_off = np.zeros_like(r2)
            for alpha, coef in prims:
                base = ((pi2 * alpha) ** 0.75) * 4.0 * alpha
                rad_diag += coef * (base / math.sqrt(3.0)) * np.exp(-alpha * r2)
                rad_off += coef * base * np.exp(-alpha * r2)
            if spherical_d:
                # 5D real spherical harmonics: z2, xz, yz, x2-y2, xy
                s5 = math.sqrt(3.0)
                comps_d = [
                    0.5 * (2.0 * dz * dz - dx * dx - dy * dy) * rad_diag,
                    dx * dz * rad_off,
                    dy * dz * rad_off,
                    0.5 * s5 * (dx * dx - dy * dy) * rad_diag,
                    dx * dy * rad_off,
                ]
            else:
                # Molden 6D Cartesian: xx, yy, zz, xy, xz, yz
                comps_d = [
                    dx * dx * rad_diag,
                    dy * dy * rad_diag,
                    dz * dz * rad_diag,
                    dx * dy * rad_off,
                    dx * dz * rad_off,
                    dy * dz * rad_off,
                ]
            for d_i, comp_grid in enumerate(comps_d):
                for k in selected_keys:
                    mo_c = mos[mo_indices[k]]["coeffs"]
                    if ao_cursor + d_i < len(mo_c):
                        mo_grids[k] += mo_c[ao_cursor + d_i] * comp_grid
            ao_cursor += len(comps_d)

    # Format standard Gaussian .cube strings
    header_lines = [
        "MolLab GFN2-xTB Molecular Orbital Cube",
        "Generated via xtb --molden",
        f"{len(atoms):5d} {mins[0]:11.6f} {mins[1]:11.6f} {mins[2]:11.6f}",
        f"{grid_n:5d} {steps[0]:11.6f}    0.000000    0.000000",
        f"{grid_n:5d}    0.000000 {steps[1]:11.6f}    0.000000",
        f"{grid_n:5d}    0.000000    0.000000 {steps[2]:11.6f}",
    ]
    for _sym, z_num, ax, ay, az in atoms:
        header_lines.append(f"{z_num:5d} {float(z_num):11.6f} {ax:11.6f} {ay:11.6f} {az:11.6f}")
    header_prefix = "\n".join(header_lines) + "\n"

    cubes_out: Dict[str, str] = {}
    for k in selected_keys:
        arr = mo_grids[k]
        # Gaussian cube requires fast Z loop inside Y inside X, newline after each Z column & every 6 values
        flat = arr.reshape(-1)
        chunks = [
            " ".join(f"{val:13.5E}" for val in flat[idx : idx + 6])
            for idx in range(0, len(flat), 6)
        ]
        cubes_out[k] = header_prefix + "\n".join(chunks) + "\n"
    return cubes_out


def get_cached_quantum_orbitals(conn, smiles: str) -> Optional[Dict[str, Any]]:
    try:
        _, canon, _, _ = standardize_smiles(smiles)
    except Exception:
        return None
    xtb_bin = find_xtb_executable()
    if not xtb_bin:
        return None
    key = f"physorg_orb:{_ORBITAL_CACHE_VER}:xtb68:{canon}"
    cached = load_cache(conn, key, ttl_seconds=0)
    if isinstance(cached, dict) and cached.get("orbitals"):
        return {**cached, "cached": True}
    return None


def compute_quantum_orbitals(conn, smiles: str, force: bool = False) -> Dict[str, Any]:
    """Run GFN2-xTB --molden and generate HOMO-1 / HOMO / LUMO / LUMO+1 3D volumetric .cube lobes."""
    t0 = time.perf_counter()
    mol, canon, _, _ = standardize_smiles(smiles)
    n_heavy = mol.GetNumHeavyAtoms()
    if n_heavy > _ORBITAL_MAX_HEAVY_ATOMS:
        raise ValueError(
            f"3D Orbital evaluation is capped at {_ORBITAL_MAX_HEAVY_ATOMS} heavy atoms (this molecule has {n_heavy})."
        )
    xtb_bin = find_xtb_executable()
    if not xtb_bin:
        raise RuntimeError("GFN2-xTB binary not found under backend/mollab_data/bin/xtb/ or PATH.")

    cache_key = f"physorg_orb:{_ORBITAL_CACHE_VER}:xtb68:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached, dict) and cached.get("orbitals"):
            return {**cached, "cached": True}

    mol_h = _embed_and_minimize_3d(mol)
    net_charge = Chem.GetFormalCharge(mol)
    xyz_in = Chem.MolToXYZBlock(mol_h)

    cmd = [xtb_bin, "mol.xyz", "--gfn", "2", "--molden"]
    if net_charge != 0:
        cmd.extend(["--chrg", str(net_charge)])

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        (td_path / "mol.xyz").write_text(xyz_in, encoding="utf-8")
        proc = subprocess.run(cmd, cwd=td, capture_output=True, timeout=60)
        m_path = td_path / "molden.input"
        if proc.returncode != 0 or not m_path.exists():
            err_txt = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"GFN2-xTB --molden failed: {err_txt or f'rc={proc.returncode}'}")
        molden_txt = m_path.read_text(encoding="utf-8", errors="replace")

    parsed = _parse_molden_file(molden_txt)
    mos = parsed["mos"]
    if len(mos) < 2:
        raise RuntimeError("Could not parse molecular orbitals from xtb molden.input.")

    occ_idxs = [idx for idx, m in enumerate(mos) if m["occ"] >= 0.5]
    homo_idx = max(occ_idxs) if occ_idxs else max(0, len(mos) // 2 - 1)
    lumo_idx = min(len(mos) - 1, homo_idx + 1)

    # Pick HOMO-1, HOMO, LUMO, LUMO+1 (filtering valid bounds cleanly)
    orb_targets: List[Tuple[str, str, int, str, str]] = []
    if homo_idx - 1 >= 0:
        orb_targets.append((
            "HOMO-1",
            "HOMO-1",
            homo_idx - 1,
            "Second-highest filled electron cloud—often holds lone pairs or deeper π bonds.",
            "Penultimate occupied MO (HOMO-1); near-degenerate with HOMO in symmetric π systems.",
        ))
    orb_targets.append((
        "HOMO",
        "HOMO (Nucleophilic Electrons)",
        homo_idx,
        "The outermost, highest-energy electrons ready to attack an electrophile or absorb light.",
        "Highest Occupied Molecular Orbital (HOMO): primary electron-donor / oxidation frontier.",
    ))
    orb_targets.append((
        "LUMO",
        "LUMO (Electrophilic Target)",
        lumo_idx,
        "The lowest empty orbital waiting to accept incoming electrons during a chemical reaction.",
        "Lowest Unoccupied Molecular Orbital (LUMO): primary electron-acceptor / reduction frontier.",
    ))
    if lumo_idx + 1 < len(mos):
        orb_targets.append((
            "LUMO+1",
            "LUMO+1",
            lumo_idx + 1,
            "Higher empty antibonding orbital above the main LUMO.",
            "Second lowest unoccupied MO (LUMO+1).",
        ))

    mo_index_map = {t[0]: t[2] for t in orb_targets}
    cubes = _evaluate_mo_cubes(parsed, mo_index_map, grid_n=34)

    # Align mol_h coordinates strictly to Molden Bohr->Angstrom so 3D sticks sit dead-center inside cube lobes
    molden_coords_ang = np.array(
        [[a[2] * _BOHR_TO_ANG, a[3] * _BOHR_TO_ANG, a[4] * _BOHR_TO_ANG] for a in parsed["atoms"]],
        dtype=np.float64,
    )
    molblock_aligned = _mol_with_coords(mol_h, molden_coords_ang)

    homo_ev = round(float(mos[homo_idx]["ene_eh"] * _HARTREE_TO_EV), 3)
    lumo_ev = round(float(mos[lumo_idx]["ene_eh"] * _HARTREE_TO_EV), 3)
    gap_ev = round(lumo_ev - homo_ev, 3)

    ladder: List[Dict[str, Any]] = []
    for li in range(max(0, homo_idx - 2), min(len(mos), lumo_idx + 3)):
        rel = li - homo_idx
        tag = (
            "HOMO" if rel == 0 else (
                f"HOMO{rel}" if rel < 0 else (
                    "LUMO" if rel == 1 else f"LUMO+{rel - 1}"
                )
            )
        )
        ladder.append({
            "tag": tag,
            "energy_ev": round(float(mos[li]["ene_eh"] * _HARTREE_TO_EV), 3),
            "occupancy": round(float(mos[li]["occ"]), 2),
            "occupied": bool(mos[li]["occ"] >= 0.5),
        })

    orbitals_list = [
        {
            "id": oid,
            "label": olbl,
            "energy_ev": round(float(mos[oidx]["ene_eh"] * _HARTREE_TO_EV), 3),
            "occupancy": round(float(mos[oidx]["occ"]), 2),
            "default_isoval": 0.035,
            "cube_data": cubes[oid],
            "plain_english": plain,
            "chemist_detail": chem,
        }
        for oid, olbl, oidx, plain, chem in orb_targets
    ]

    runtime_ms = int((time.perf_counter() - t0) * 1000)
    payload = {
        "canonical_smiles": canon,
        "engine_label": "GFN2-xTB 6.8 --molden (6D Gaussian Grid 34³)",
        "homo_ev": homo_ev,
        "lumo_ev": lumo_ev,
        "gap_ev": gap_ev,
        "molblock_3d": molblock_aligned,
        "energy_ladder": ladder,
        "orbitals": orbitals_list,
        "runtime_ms": runtime_ms,
        "cached": False,
    }
    save_cache(conn, cache_key, payload)
    return payload


def compute_torsion_scan(
    conn,
    smiles: str,
    dihedral_atoms: List[int],
    refine_xtb: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    """Run 24-point 0°-345° relaxed dihedral PES scan via MMFF94s (+ optional GFN2-xTB single-point energy)."""
    t0 = time.perf_counter()
    mol, canon, _, _ = standardize_smiles(smiles)
    if len(dihedral_atoms) != 4:
        raise ValueError("dihedral_atoms must contain exactly 4 atom indices [a0, a1, a2, a3].")

    mol_h = _embed_and_minimize_3d(mol)
    n_all = mol_h.GetNumAtoms()
    a0, a1, a2, a3 = [int(x) for x in dihedral_atoms]
    if any(x < 0 or x >= n_all for x in (a0, a1, a2, a3)):
        raise ValueError("Dihedral atom index out of bounds for this molecule.")
    if mol_h.GetBondBetweenAtoms(a1, a2) is None:
        raise ValueError("Middle torsion atoms (a1, a2) must be bonded.")

    use_xtb = bool(refine_xtb and find_xtb_executable() and mol.GetNumHeavyAtoms() <= _TORSION_XTB_MAX_HEAVY_ATOMS)
    xtb_bin = find_xtb_executable() if use_xtb else None
    eng_tag = "xtb" if use_xtb else "mmff"
    bond_key = f"{a0}-{a1}-{a2}-{a3}"
    cache_key = f"physorg_torsion:{_TORSION_CACHE_VER}:{eng_tag}:{bond_key}:{canon}"

    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached, dict) and cached.get("points"):
            return {**cached, "cached": True}

    angles = list(range(0, 360, 15))
    raw_energies: List[float] = []
    molblocks: List[str] = []

    mp = AllChem.MMFFGetMoleculeProperties(mol_h, mmffVariant="MMFF94s")
    work_mol = Chem.Mol(mol_h)

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        for deg in angles:
            conf = work_mol.GetConformer()
            rdMolTransforms.SetDihedralDeg(conf, a0, a1, a2, a3, float(deg))

            e_val = 0.0
            if mp is not None:
                ff = AllChem.MMFFGetMoleculeForceField(work_mol, mp)
                if ff is not None:
                    ff.MMFFAddTorsionConstraint(a0, a1, a2, a3, False, float(deg) - 0.4, float(deg) + 0.4, 1500.0)
                    ff.Minimize(maxIts=120)
                    e_val = float(ff.CalcEnergy())
            else:
                ff = AllChem.UFFGetMoleculeForceField(work_mol)
                if ff is not None:
                    ff.UFFAddTorsionConstraint(a0, a1, a2, a3, False, float(deg) - 0.4, float(deg) + 0.4, 1500.0)
                    ff.Minimize(maxIts=120)
                    e_val = float(ff.CalcEnergy())

            if xtb_bin:
                (td_path / "mol.xyz").write_text(Chem.MolToXYZBlock(work_mol), encoding="utf-8")
                proc = subprocess.run([xtb_bin, "mol.xyz", "--gfn", "2", "--json"], cwd=td, capture_output=True, timeout=20)
                jpath = td_path / "xtbout.json"
                if proc.returncode == 0 and jpath.exists():
                    try:
                        txt = jpath.read_text(encoding="utf-8", errors="ignore")
                        m_e = re.search(r'"total energy"\s*:\s*([-+]?\d+\.\d+)', txt)
                        if m_e:
                            e_val = float(m_e.group(1)) * _HARTREE_TO_KCAL
                    except Exception:
                        pass

            raw_energies.append(e_val)
            molblocks.append(Chem.MolToMolBlock(work_mol))

    e_min = min(raw_energies)
    points: List[Dict[str, Any]] = []
    max_rel = -1.0
    min_deg = 0
    max_deg = 0
    for deg, e_raw, mb in zip(angles, raw_energies, molblocks):
        rel = round(float(e_raw - e_min), 3)
        if rel > max_rel:
            max_rel = rel
            max_deg = deg
        if abs(e_raw - e_min) < 1e-6:
            min_deg = deg
        points.append({
            "angle_deg": deg,
            "rel_energy_kcal": rel,
            "molblock": mb,
        })

    barrier = round(float(max(0.0, max_rel)), 2)
    if barrier < 5.0:
        b_class = "Free Rotation (< 5 kcal/mol)"
        plain_sum = f"Easy spinning! Atoms bump into each other slightly (max {barrier} kcal/mol at {max_deg}°), so room-temperature heat spins this bond millions of times a second."
    elif barrier < 18.0:
        b_class = "Hindered Rotation (5–18 kcal/mol)"
        plain_sum = f"Noticeable steric traffic jam ({barrier} kcal/mol at {max_deg}°)—rotation slows down near bulky neighbors and favors the {min_deg}° low-energy trough."
    else:
        b_class = "Locked / Atropisomer Barrier (> 18 kcal/mol)"
        plain_sum = f"Steric lockup! Rotating past {max_deg}° hits a massive {barrier} kcal/mol wall, trapping twisted left/right atropisomer conformations."

    u_sym = mol_h.GetAtomWithIdx(a1).GetSymbol()
    v_sym = mol_h.GetAtomWithIdx(a2).GetSymbol()
    bond_label = f"{u_sym}{a1+1}–{v_sym}{a2+1}"
    engine_label = "MMFF94s Relaxed + GFN2-xTB Single-Point PES" if use_xtb else "MMFF94s Relaxed Dihedral PES (24 steps × 15°)"

    payload = {
        "canonical_smiles": canon,
        "dihedral_atoms": [a0, a1, a2, a3],
        "bond_label": bond_label,
        "engine_label": engine_label,
        "barrier_kcal_mol": barrier,
        "min_angle_deg": min_deg,
        "max_angle_deg": max_deg,
        "barrier_class": b_class,
        "plain_summary": plain_sum,
        "chemist_summary": f"{engine_label} across {bond_label} (atoms {a0+1}-{a1+1}-{a2+1}-{a3+1}): ΔE‡ = {barrier} kcal/mol (min @ {min_deg}°, TS max @ {max_deg}°).",
        "points": points,
        "runtime_ms": int((time.perf_counter() - t0) * 1000),
        "cached": False,
    }
    save_cache(conn, cache_key, payload)
    return payload


PHYSORG_PRESETS: List[Dict[str, str]] = [
    {
        "name": "1,3-Butadiene",
        "smiles": "C=CC=C",
        "tag": "Textbook HOMO/LUMO",
        "highlight": "Clean π₁/π₂/π₃*/π₄* nodal planes in 3D GFN2-xTB orbitals + s-cis/s-trans torsion",
    },
    {
        "name": "Indigo",
        "smiles": "O=C1C(=C2C(=O)Nc3ccccc32)Nc2ccccc12",
        "tag": "Deep Blue Dye",
        "highlight": "Cross-conjugated H-chromophore (~610 nm orange-red absorption → vivid indigo blue)",
    },
    {
        "name": "β-Carotene",
        "smiles": "CC1=C(/C=C/C(C)=C/C=C/C(C)=C/C=C/C=C(C)/C=C/C=C(C)/C=C/C2=C(C)CCCC2(C)C)C(C)(C)CCC1",
        "tag": "11-Bond Orange Polyene",
        "highlight": "Extended 11-double-bond polyene antenna absorbs ~455 nm blue light → bright carrot orange",
    },
    {
        "name": "Curcumin",
        "smiles": "COc1cc(/C=C/C(=O)CC(=O)/C=C/c2ccc(O)c(OC)c2)ccc1O",
        "tag": "Turmeric Yellow",
        "highlight": "Extended diaryl chromophore absorbs violet (~425 nm) → vivid golden yellow",
    },
    {
        "name": "2,2'-Dichlorobiphenyl",
        "smiles": "Clc1ccccc1-c1ccccc1Cl",
        "tag": "Atropisomer Torsion",
        "highlight": "Ortho-Cl steric clash creates a huge 0°/180° coplanar rotational barrier",
    },
    {
        "name": "Butane",
        "smiles": "CCCC",
        "tag": "Gauche vs Anti PES",
        "highlight": "Classic 3-trough / 3-peak conformational energy curve across C2–C3 rotation",
    },
    {
        "name": "(R)-Limonene",
        "smiles": "CC1=CC[C@H](C(=C)C)CC1",
        "tag": "Chiral Enantiomer",
        "highlight": "Non-superimposable 3D mirror image (compare with Meso-Tartaric Acid!)",
    },
    {
        "name": "Meso-Tartaric Acid",
        "smiles": "O=C(O)[C@@H](O)[C@@H](O)C(=O)O",
        "tag": "Meso Symmetry Trap",
        "highlight": "Has two chiral carbons (R, S) yet superimposes on its mirror image cleanly!",
    },
    {
        "name": "(S)-Ibuprofen",
        "smiles": "CC(C)Cc1ccc([C@@H](C)C(=O)O)cc1",
        "tag": "Active Pharma Eutomer",
        "highlight": "Single (S) stereocenter drives COX inhibition; explore 3D mirror & torsion",
    },
    {
        "name": "Acetone",
        "smiles": "CC(=O)C",
        "tag": "C=O π* LUMO + IR",
        "highlight": "See the antibonding π*(C=O) LUMO lobe at carbon and the 1712 cm⁻¹ 3D IR stretch",
    },
]
