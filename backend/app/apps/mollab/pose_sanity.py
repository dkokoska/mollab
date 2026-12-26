"""PoseBusters-inspired 10-check 3D physical plausibility & steric sanity scorecard."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolDescriptors

_COV_RADII: Dict[str, float] = {
    "H": 0.31,
    "B": 0.84,
    "C": 0.76,
    "N": 0.71,
    "O": 0.66,
    "F": 0.57,
    "SI": 1.11,
    "P": 1.07,
    "S": 1.05,
    "CL": 1.02,
    "BR": 1.20,
    "I": 1.39,
}

_VDW_RADII: Dict[str, float] = {
    "H": 1.20,
    "B": 1.92,
    "C": 1.70,
    "N": 1.55,
    "O": 1.52,
    "F": 1.47,
    "SI": 2.10,
    "P": 1.80,
    "S": 1.80,
    "CL": 1.75,
    "BR": 1.85,
    "I": 1.98,
    "FE": 1.50,
    "MG": 1.45,
    "ZN": 1.39,
    "MN": 1.50,
    "CU": 1.40,
    "CA": 1.70,
}

_METAL_ELEMS = {"FE", "MG", "ZN", "MN", "CU", "CA"}


def _bond_order_shrink(bond: Chem.Bond) -> float:
    bt = bond.GetBondType()
    if bt == Chem.BondType.TRIPLE:
        return -0.22
    if bt == Chem.BondType.DOUBLE:
        return -0.14
    if bt == Chem.BondType.AROMATIC:
        return -0.10
    return 0.0


def _compute_plane_rmsd(pts: np.ndarray) -> float:
    if len(pts) < 4:
        return 0.0
    centered = pts - pts.mean(axis=0)
    try:
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        normal = vt[-1]
        dists = centered @ normal
        return float(np.sqrt(np.mean(dists * dists)))
    except Exception:
        return 0.0


def _estimate_strain_kcal(mol: Chem.Mol) -> Optional[float]:
    if mol.GetNumHeavyAtoms() > 60:
        return None
    try:
        mol_h = Chem.AddHs(mol, addCoords=True)
        if not AllChem.MMFFHasAllMoleculeParams(mol_h):
            return None
        props = AllChem.MMFFGetMoleculeProperties(mol_h)
        ff_pose = AllChem.MMFFGetMoleculeForceField(mol_h, props)
        if ff_pose is None:
            return None
        e_pose = float(ff_pose.CalcEnergy())
        mol_min = Chem.Mol(mol_h)
        AllChem.MMFFOptimizeMolecule(mol_min, maxIters=250)
        ff_min = AllChem.MMFFGetMoleculeForceField(mol_min, props)
        if ff_min is None:
            return None
        e_min = float(ff_min.CalcEnergy())
        return round(max(0.0, e_pose - e_min), 2)
    except Exception:
        return None


def _check(
    check_id: str,
    label: str,
    status: str,
    detail: str,
    measured: str = "",
) -> Dict[str, Any]:
    return {
        "id": check_id,
        "label": label,
        "status": status,  # "pass" | "warn" | "fail" | "skip"
        "detail": detail,
        "measured": measured,
    }


def evaluate_pose_sanity(
    molblock: str,
    receptor_atoms: Optional[List[Dict[str, Any]]] = None,
    expected_smiles: Optional[str] = None,
    strain_kcal_mol: Optional[float] = None,
) -> Dict[str, Any]:
    """Run a 10-check PoseBusters-style physical plausibility audit on a 3D ligand pose."""
    checks: List[Dict[str, Any]] = []

    raw_mol = Chem.MolFromMolBlock(molblock or "", sanitize=False, removeHs=False)
    if raw_mol is None or raw_mol.GetNumAtoms() == 0:
        checks.append(_check("sanitization", "Chemical Sanitization", "fail", "MolBlock could not be parsed into a molecule.", "invalid"))
        return {
            "verdict": "Fail",
            "passed_count": 0,
            "total_checks": 1,
            "pass_rate_pct": 0.0,
            "failed_checks": ["sanitization"],
            "checks": checks,
            "plain_summary": "This 3D pose could not be parsed as a valid chemical structure.",
            "chemist_summary": "PoseBusters audit failed at MolBlock parsing (0/1).",
        }

    # 1. Sanitization
    try:
        mol = Chem.Mol(raw_mol)
        Chem.SanitizeMol(mol)
        mol_no_h = Chem.RemoveHs(mol)
        checks.append(_check("sanitization", "Chemical Sanitization", "pass", "Valence, kekulization, and aromaticity are valid.", "valid"))
    except Exception as exc:
        checks.append(_check("sanitization", "Chemical Sanitization", "fail", f"RDKit sanitization failed: {exc}", "error"))
        return {
            "verdict": "Fail",
            "passed_count": 0,
            "total_checks": 1,
            "pass_rate_pct": 0.0,
            "failed_checks": ["sanitization"],
            "checks": checks,
            "plain_summary": "This 3D pose contains invalid valences or broken bonding.",
            "chemist_summary": f"PoseBusters sanitization failed: {exc}",
        }

    if mol_no_h.GetNumConformers() == 0:
        checks.append(_check("bond_lengths", "Bond Lengths", "fail", "No 3D coordinates present in MolBlock.", "0 conformers"))
        return {
            "verdict": "Fail",
            "passed_count": 1,
            "total_checks": 2,
            "pass_rate_pct": 50.0,
            "failed_checks": ["bond_lengths"],
            "checks": checks,
            "plain_summary": "This structure has no 3D atomic coordinates to validate.",
            "chemist_summary": "PoseBusters audit stopped: missing 3D conformer.",
        }

    # 2. Connectivity & Formula Identity
    frags = Chem.GetMolFrags(mol_no_h)
    exp_mol = None
    if expected_smiles and expected_smiles.strip():
        try:
            exp_mol = Chem.MolFromSmiles(expected_smiles.strip())
        except Exception:
            exp_mol = None

    if len(frags) > 1:
        checks.append(_check("connectivity", "Connectivity & Formula", "fail", f"Pose split into {len(frags)} disconnected fragments.", f"{len(frags)} frags"))
    elif exp_mol is not None:
        f_pose = rdMolDescriptors.CalcMolFormula(mol_no_h)
        f_exp = rdMolDescriptors.CalcMolFormula(exp_mol)
        if f_pose == f_exp:
            checks.append(_check("connectivity", "Connectivity & Formula", "pass", f"Single connected fragment matching formula {f_exp}.", f_pose))
        else:
            checks.append(_check("connectivity", "Connectivity & Formula", "fail", f"Formula mismatch: pose is {f_pose}, expected {f_exp}.", f"{f_pose} ≠ {f_exp}"))
    else:
        checks.append(_check("connectivity", "Connectivity & Formula", "pass", f"Single connected fragment ({mol_no_h.GetNumHeavyAtoms()} heavy atoms).", "1 frag"))

    # 3. Stereochemistry
    if exp_mol is not None:
        try:
            Chem.AssignStereochemistryFrom3D(mol_no_h, replaceExistingTags=True)
            exp_smi_iso = Chem.MolToSmiles(exp_mol, isomericSmiles=True)
            pose_smi_iso = Chem.MolToSmiles(mol_no_h, isomericSmiles=True)
            exp_has_stereo = "@" in exp_smi_iso or "/" in exp_smi_iso or "\\" in exp_smi_iso
            if not exp_has_stereo:
                checks.append(_check("stereochemistry", "Stereochemistry Preserved", "pass", "No specified stereocenters/E-Z bonds required.", "achiral"))
            elif pose_smi_iso == exp_smi_iso:
                checks.append(_check("stereochemistry", "Stereochemistry Preserved", "pass", "3D tetrahedral and double-bond stereochemistry matches input.", "exact match"))
            else:
                checks.append(_check("stereochemistry", "Stereochemistry Preserved", "fail", f"3D stereochemistry differs from expected input ({pose_smi_iso} vs {exp_smi_iso}).", "inverted/mismatch"))
        except Exception as exc:
            checks.append(_check("stereochemistry", "Stereochemistry Preserved", "warn", f"Could not verify stereochemistry: {exc}", "n/a"))
    else:
        checks.append(_check("stereochemistry", "Stereochemistry Preserved", "pass", "No reference SMILES provided; stereochemistry check skipped.", "no ref"))

    conf = mol_no_h.GetConformer()
    coords = np.array([list(conf.GetAtomPosition(i)) for i in range(mol_no_h.GetNumAtoms())], dtype=np.float64)

    # 4. Bond Lengths
    bad_bonds: List[str] = []
    max_dev = 0.0
    for b in mol_no_h.GetBonds():
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        s1 = mol_no_h.GetAtomWithIdx(i).GetSymbol().upper()
        s2 = mol_no_h.GetAtomWithIdx(j).GetSymbol().upper()
        dist = float(np.linalg.norm(coords[i] - coords[j]))
        expected_len = _COV_RADII.get(s1, 0.77) + _COV_RADII.get(s2, 0.77) + _bond_order_shrink(b)
        dev = abs(dist - expected_len)
        max_dev = max(max_dev, dev)
        if dist < 0.85 or dist > 2.60 or dev > 0.25:
            bad_bonds.append(f"{s1}{i}-{s2}{j}={dist:.2f}Å")
    if not bad_bonds:
        checks.append(_check("bond_lengths", "Bond Lengths", "pass", f"All {mol_no_h.GetNumBonds()} heavy-atom bonds within ±0.25 Å.", f"max Δ{max_dev:.2f} Å"))
    else:
        checks.append(_check("bond_lengths", "Bond Lengths", "fail", f"{len(bad_bonds)} stretched/compressed bond(s): {', '.join(bad_bonds[:3])}.", f"max Δ{max_dev:.2f} Å"))

    # 5. Bond Angles
    min_angle = 180.0
    bad_angles = 0
    for atom in mol_no_h.GetAtoms():
        nbs = [n.GetIdx() for n in atom.GetNeighbors()]
        if len(nbs) < 2:
            continue
        p0 = coords[atom.GetIdx()]
        for a in range(len(nbs)):
            for b in range(a + 1, len(nbs)):
                v1 = coords[nbs[a]] - p0
                v2 = coords[nbs[b]] - p0
                n1 = float(np.linalg.norm(v1))
                n2 = float(np.linalg.norm(v2))
                if n1 < 1e-4 or n2 < 1e-4:
                    bad_angles += 1
                    min_angle = 0.0
                    continue
                cos_ang = max(-1.0, min(1.0, float(np.dot(v1, v2) / (n1 * n2))))
                ang = math.degrees(math.acos(cos_ang))
                min_angle = min(min_angle, ang)
                if ang < 50.0:
                    bad_angles += 1
    if bad_angles == 0:
        checks.append(_check("bond_angles", "Bond Angles", "pass", f"All heavy-atom bond angles ≥ 50° (min {min_angle:.1f}°).", f"min {min_angle:.1f}°"))
    else:
        checks.append(_check("bond_angles", "Bond Angles", "fail", f"{bad_angles} collapsed angle(s) < 50° (min {min_angle:.1f}°).", f"min {min_angle:.1f}°"))

    # 6. Aromatic Ring Planarity
    ri = mol_no_h.GetRingInfo()
    max_oop = 0.0
    arom_count = 0
    nonplanar = 0
    for ring in ri.AtomRings():
        if len(ring) not in (5, 6):
            continue
        if all(mol_no_h.GetAtomWithIdx(idx).GetIsAromatic() for idx in ring):
            arom_count += 1
            rmsd = _compute_plane_rmsd(coords[list(ring)])
            max_oop = max(max_oop, rmsd)
            if rmsd > 0.15:
                nonplanar += 1
    if arom_count == 0:
        checks.append(_check("aromatic_planarity", "Aromatic Planarity", "pass", "No 5/6-membered aromatic rings present.", "n/a"))
    elif nonplanar == 0:
        checks.append(_check("aromatic_planarity", "Aromatic Planarity", "pass", f"All {arom_count} aromatic ring(s) planar (max RMSD {max_oop:.3f} Å ≤ 0.15 Å).", f"{max_oop:.3f} Å"))
    else:
        checks.append(_check("aromatic_planarity", "Aromatic Planarity", "fail", f"{nonplanar}/{arom_count} aromatic ring(s) warped (> 0.15 Å out-of-plane).", f"{max_oop:.3f} Å"))

    # 7. Internal Steric Clashes (graph distance >= 3)
    dmat_graph = Chem.GetDistanceMatrix(mol_no_h)
    n_hvy = mol_no_h.GetNumAtoms()
    intra_clashes: List[str] = []
    for i in range(n_hvy):
        vi = _VDW_RADII.get(mol_no_h.GetAtomWithIdx(i).GetSymbol().upper(), 1.70)
        for j in range(i + 1, n_hvy):
            if dmat_graph[i, j] < 3:
                continue
            vj = _VDW_RADII.get(mol_no_h.GetAtomWithIdx(j).GetSymbol().upper(), 1.70)
            dist = float(np.linalg.norm(coords[i] - coords[j]))
            if dist < 0.70 * (vi + vj):
                intra_clashes.append(f"{i}-{j}:{dist:.2f}Å")
    if not intra_clashes:
        checks.append(_check("internal_clash", "Internal Steric Clashes", "pass", "No non-bonded ligand atoms overlap below 0.70×ΣvdW.", "0 clashes"))
    else:
        checks.append(_check("internal_clash", "Internal Steric Clashes", "fail", f"{len(intra_clashes)} intramolecular clash(es): {', '.join(intra_clashes[:3])}.", f"{len(intra_clashes)} clashes"))

    # 8. Internal Strain Energy
    eff_strain = strain_kcal_mol if strain_kcal_mol is not None else _estimate_strain_kcal(mol_no_h)
    if eff_strain is None:
        checks.append(_check("internal_strain", "Conformational Strain", "warn", "MMFF94s strain estimate unavailable for this chemistry/size.", "n/a"))
    elif eff_strain < 15.0:
        checks.append(_check("internal_strain", "Conformational Strain", "pass", f"Relaxed pose strain ({eff_strain:.1f} kcal/mol < 15 kcal/mol).", f"{eff_strain:.1f} kcal/mol"))
    elif eff_strain < 25.0:
        checks.append(_check("internal_strain", "Conformational Strain", "warn", f"Elevated conformer strain ({eff_strain:.1f} kcal/mol; 15–25 caution band).", f"{eff_strain:.1f} kcal/mol"))
    else:
        checks.append(_check("internal_strain", "Conformational Strain", "fail", f"High strain energy ({eff_strain:.1f} kcal/mol ≥ 25 kcal/mol).", f"{eff_strain:.1f} kcal/mol"))

    # 9 & 10. Protein Steric Clash & Pocket Burial
    if receptor_atoms:
        rec_coords = np.array([a["coord"] for a in receptor_atoms], dtype=np.float64)
        rec_elems = [str(a.get("element") or "C").upper() for a in receptor_atoms]
        rec_vdw = np.array([_VDW_RADII.get(e, 1.70) for e in rec_elems], dtype=np.float64)
        lig_elems = [mol_no_h.GetAtomWithIdx(i).GetSymbol().upper() for i in range(n_hvy)]
        lig_vdw = np.array([_VDW_RADII.get(e, 1.70) for e in lig_elems], dtype=np.float64)

        dmat = np.linalg.norm(coords[:, None, :] - rec_coords[None, :, :], axis=2)
        prot_clashes: List[Tuple[str, float]] = []
        for i in range(n_hvy):
            for j in range(len(receptor_atoms)):
                dist = float(dmat[i, j])
                thresh = 0.72 * (float(lig_vdw[i]) + float(rec_vdw[j]))
                if dist < thresh:
                    # Allow genuine metal coordination for polar atoms >= 1.75 Å
                    if rec_elems[j] in _METAL_ELEMS and lig_elems[i] in ("N", "O", "S", "P") and dist >= 1.75:
                        continue
                    res_lbl = str(receptor_atoms[j].get("residue") or "RES")
                    prot_clashes.append((f"{lig_elems[i]}-{res_lbl}", dist))

        if not prot_clashes:
            checks.append(_check("protein_clash", "Protein Steric Clashes", "pass", "No severe ligand-protein overlaps below 0.72×ΣvdW.", "0 clashes"))
        elif len(prot_clashes) <= 2:
            sample = ", ".join(f"{lbl}({d:.2f}Å)" for lbl, d in prot_clashes[:2])
            checks.append(_check("protein_clash", "Protein Steric Clashes", "warn", f"{len(prot_clashes)} minor pocket overlap(s): {sample}.", f"{len(prot_clashes)} overlaps"))
        else:
            sample = ", ".join(f"{lbl}({d:.2f}Å)" for lbl, d in prot_clashes[:3])
            checks.append(_check("protein_clash", "Protein Steric Clashes", "fail", f"{len(prot_clashes)} severe steric clash(es): {sample}.", f"{len(prot_clashes)} clashes"))

        buried = int(np.sum(np.min(dmat, axis=1) <= 5.0))
        burial_frac = buried / float(max(1, n_hvy))
        burial_pct = round(burial_frac * 100.0, 1)
        if burial_frac >= 0.45:
            checks.append(_check("pocket_burial", "Pocket Burial", "pass", f"{buried}/{n_hvy} heavy atoms ({burial_pct}%) sit inside the pocket (≤ 5.0 Å).", f"{burial_pct}%"))
        else:
            checks.append(_check("pocket_burial", "Pocket Burial", "warn", f"Only {buried}/{n_hvy} heavy atoms ({burial_pct}%) contact the pocket (surface-exposed pose).", f"{burial_pct}%"))

    failed = [c["id"] for c in checks if c["status"] == "fail"]
    warned = [c["id"] for c in checks if c["status"] == "warn"]
    passed_count = sum(1 for c in checks if c["status"] == "pass")
    total_checks = len(checks)
    pass_rate = round((passed_count / float(max(1, total_checks))) * 100.0, 1)

    if failed:
        verdict = "Fail"
    elif warned:
        verdict = "Caution"
    else:
        verdict = "Pass"

    plain_summary = (
        f"PoseBusters sanity check: {verdict} ({passed_count}/{total_checks} checks clean)."
        + (f" Issues flagged: {', '.join(failed)}." if failed else (f" Minor cautions: {', '.join(warned)}." if warned else " Geometry and pocket packing look physically realistic."))
    )
    chemist_summary = (
        f"PoseBusters-10 [{verdict}] {passed_count}/{total_checks} ({pass_rate:.0f}%) | "
        f"maxΔbond={max_dev:.2f}Å min∠={min_angle:.1f}° maxOOP={max_oop:.3f}Å "
        f"intra_clash={len(intra_clashes)} strain={eff_strain if eff_strain is not None else 'n/a'}"
    )
    return {
        "verdict": verdict,
        "passed_count": passed_count,
        "total_checks": total_checks,
        "pass_rate_pct": pass_rate,
        "failed_checks": failed,
        "checks": checks,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
    }
