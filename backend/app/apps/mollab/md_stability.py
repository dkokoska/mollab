"""OpenMM pocket-shell molecular dynamics engine for MolLab pose-stability movies."""

from __future__ import annotations

import json
import math
import os
import sqlite3
import subprocess
import sys
import sysconfig
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolTransforms

from .chem import standardize_smiles
from .docking import (
    _apply_point_mutation_to_pocket,
    _determine_element,
    _parse_mutation_spec,
    dock_ligand_cached,
    parse_pdb_pocket,
)
from .docking_targets import _TARGET_BY_ID, fetch_pdb_text

_DLL_DIRS_REGISTERED = False
_OPENMM_CACHE: Optional[Tuple[Any, Any]] = None
_PLATFORM_CACHE: Optional[Tuple[str, List[str], Optional[str], str]] = None

_ATOM_LJ_PARAMS: Dict[str, Tuple[float, float]] = {
    # element: (sigma_nm, epsilon_kj_mol)
    "H": (0.245, 0.065),
    "C": (0.340, 0.360),
    "N": (0.325, 0.710),
    "O": (0.300, 0.840),
    "S": (0.355, 1.050),
    "P": (0.374, 0.840),
    "F": (0.312, 0.255),
    "CL": (0.347, 1.110),
    "BR": (0.370, 1.340),
    "I": (0.395, 1.670),
    "FE": (0.260, 1.250),
    "MG": (0.220, 1.200),
    "ZN": (0.230, 1.200),
    "MN": (0.245, 1.200),
    "CU": (0.240, 1.200),
}

_AA3_MASS_MAP = {
    "H": 1.008,
    "C": 12.011,
    "N": 14.007,
    "O": 15.999,
    "S": 32.06,
    "P": 30.974,
    "FE": 55.845,
    "MG": 24.305,
    "ZN": 65.38,
    "MN": 54.938,
    "CU": 63.546,
}

_METAL_ELEMS = {"FE", "MG", "ZN", "MN", "CU"}


def _register_cuda_dll_directories() -> None:
    global _DLL_DIRS_REGISTERED
    if _DLL_DIRS_REGISTERED:
        return
    _DLL_DIRS_REGISTERED = True
    try:
        site_pkgs = Path(sysconfig.get_path("purelib"))
        candidates = [site_pkgs / "torch" / "lib"]
        nvidia_dir = site_pkgs / "nvidia"
        if nvidia_dir.exists():
            candidates.extend(nvidia_dir.glob("*/bin"))
        for folder in candidates:
            if folder.exists():
                folder_str = str(folder)
                if hasattr(os, "add_dll_directory"):
                    try:
                        os.add_dll_directory(folder_str)
                    except OSError:
                        pass
                cur_path = os.environ.get("PATH", "")
                if folder_str not in cur_path:
                    os.environ["PATH"] = folder_str + os.pathsep + cur_path
    except Exception:
        pass


def _ensure_openmm() -> Tuple[Any, Any]:
    global _OPENMM_CACHE
    if _OPENMM_CACHE is not None:
        return _OPENMM_CACHE
    _register_cuda_dll_directories()
    try:
        import openmm
        from openmm import unit
    except Exception as exc:
        raise RuntimeError(
            f"OpenMM runtime is unavailable in the active Python environment ({exc})."
        ) from exc
    _OPENMM_CACHE = (openmm, unit)
    return _OPENMM_CACHE


def _probe_best_platform() -> Tuple[str, List[str], Optional[str], str]:
    """Probe CUDA -> OpenCL -> CPU in an isolated subprocess to avoid holding a persistent CUDA context."""
    global _PLATFORM_CACHE
    if _PLATFORM_CACHE is not None:
        return _PLATFORM_CACHE
    from ...core.gpu_probe import probe_nvidia_gpu

    probe_code = r"""
import json, openmm
from openmm import unit
working = []
for pname in ("CUDA", "OpenCL", "CPU", "Reference"):
    try:
        plat = openmm.Platform.getPlatformByName(pname)
        sys_omm = openmm.System()
        sys_omm.addParticle(12.0)
        integ = openmm.LangevinMiddleIntegrator(300.0 * unit.kelvin, 1.0 / unit.picosecond, 0.002 * unit.picosecond)
        ctx = openmm.Context(sys_omm, integ, plat)
        ctx.setPositions([openmm.Vec3(0.0, 0.0, 0.0)])
        integ.step(2)
        working.append(pname)
        del ctx, integ, sys_omm
    except Exception:
        continue
print(json.dumps({"working": working, "version": str(openmm.__version__)}))
"""
    working: List[str] = []
    openmm_ver = ""
    try:
        proc = subprocess.run(
            [sys.executable, "-c", probe_code],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            parsed = json.loads(proc.stdout.strip().splitlines()[-1])
            working = [str(x) for x in (parsed.get("working") or [])]
            openmm_ver = str(parsed.get("version") or "")
    except Exception:
        working = []

    if not openmm_ver:
        try:
            openmm, _ = _ensure_openmm()
            openmm_ver = str(openmm.__version__)
        except Exception:
            openmm_ver = ""

    active = "Reference"
    for preferred in ("CUDA", "OpenCL", "CPU"):
        if preferred in working:
            active = preferred
            break

    device_name = "CPU"
    if active == "CUDA":
        gpu_info = probe_nvidia_gpu()
        device_name = str(gpu_info.get("gpu_name") or "NVIDIA CUDA GPU")
    elif active == "OpenCL":
        device_name = "OpenCL GPU"
    elif active == "CPU":
        device_name = f"OpenMM CPU ({os.cpu_count() or 4} threads)"

    note = (
        f"OpenMM {openmm_ver} verified on {active} ({device_name})."
        if working
        else "OpenMM found no runnable compute platform."
    )
    _PLATFORM_CACHE = (active, working, device_name, note)
    return _PLATFORM_CACHE


def get_md_engine_status() -> Dict[str, Any]:
    try:
        openmm, _ = _ensure_openmm()
        active, working, device_name, note = _probe_best_platform()
        return {
            "available": len(working) > 0,
            "openmm_version": str(openmm.__version__),
            "active_platform": active if working else None,
            "available_platforms": working,
            "device_name": device_name,
            "note": note,
        }
    except Exception as exc:
        return {
            "available": False,
            "openmm_version": None,
            "active_platform": None,
            "available_platforms": [],
            "device_name": None,
            "note": str(exc),
        }


def _assign_ligand_charges(mol_h: Chem.Mol) -> List[float]:
    n = mol_h.GetNumAtoms()
    try:
        mp = AllChem.MMFFGetMoleculeProperties(mol_h, mmffVariant="MMFF94s")
        if mp is not None:
            charges = [float(mp.GetMMFFPartialCharge(i)) for i in range(n)]
            if all(math.isfinite(c) for c in charges):
                return charges
    except Exception:
        pass
    try:
        AllChem.ComputeGasteigerCharges(mol_h)
        charges = []
        for atom in mol_h.GetAtoms():
            val = float(atom.GetDoubleProp("_GasteigerCharge")) if atom.HasProp("_GasteigerCharge") else 0.0
            charges.append(val if math.isfinite(val) else 0.0)
        return charges
    except Exception:
        return [0.0] * n


def _estimate_receptor_charge(atom: Dict[str, Any]) -> float:
    elem = str(atom.get("element") or "C").upper()
    if elem in _METAL_ELEMS:
        return 1.2
    if atom.get("pos"):
        return 0.45
    if atom.get("neg"):
        return -0.45
    if atom.get("donor"):
        return 0.25
    if atom.get("acceptor"):
        return -0.25
    return 0.0


def _build_receptor_snapshot_pdb(atoms: List[Dict[str, Any]]) -> str:
    """Serialize selected pocket shell + metals to lightweight PDB for 3D reference."""
    lines: List[str] = []
    for idx, atom in enumerate(atoms[:2500], start=1):
        res_str = str(atom.get("residue") or "UNK1").strip()
        resname = "".join(ch for ch in res_str if ch.isalpha())[:3].upper() or "UNK"
        resseq = "".join(ch for ch in res_str if ch.isdigit())[:4] or "1"
        atom_name = str(atom.get("atom_name") or atom.get("element") or "C")[:4]
        elem = str(atom.get("element") or "C")[:2].upper()
        x, y, z = atom["coord"]
        rec_type = "HETATM" if elem in _METAL_ELEMS else "ATOM  "
        lines.append(
            f"{rec_type}{idx:5d} {atom_name:<4s} {resname:>3s} A{int(resseq):4d}    "
            f"{float(x):8.3f}{float(y):8.3f}{float(z):8.3f}  1.00  0.00          {elem:>2s}"
        )
    lines.append("END")
    return "\n".join(lines) + "\n"


def run_pose_stability_md(
    conn: sqlite3.Connection,
    smiles: str,
    pdb_id: str = "6J63",
    ligand_molblock: Optional[str] = None,
    ligand_name: Optional[str] = None,
    mutation: Optional[str] = None,
    duration_ps: float = 50.0,
    temperature_k: float = 300.0,
    n_frames: int = 40,
    pocket_radius_a: float = 10.0,
    center_override: Optional[List[float]] = None,
    pdb_text: Optional[str] = None,
) -> Dict[str, Any]:
    """Run an OpenMM GPU/CPU pocket-shell MD stability trajectory from a docked pose."""
    t0 = time.perf_counter()
    openmm, unit = _ensure_openmm()

    clean_pdb = (pdb_id or "6J63").strip().upper()
    dur_ps = max(5.0, min(200.0, float(duration_ps)))
    temp_k = max(250.0, min(350.0, float(temperature_k)))
    frames_target = max(8, min(60, int(n_frames)))
    radius_a = max(7.0, min(14.0, float(pocket_radius_a)))

    _, canonical, _, _ = standardize_smiles(smiles)
    target_meta = _TARGET_BY_ID.get(clean_pdb)
    target_name = target_meta["name"] if target_meta else f"RCSB PDB {clean_pdb}"

    # 1. Resolve starting 3D docked ligand pose
    start_mol: Optional[Chem.Mol] = None
    if (ligand_molblock or "").strip():
        parsed = Chem.MolFromMolBlock(ligand_molblock, sanitize=True, removeHs=False)
        if parsed is not None and parsed.GetNumConformers() > 0:
            start_mol = parsed

    if start_mol is None:
        dock_res = dock_ligand_cached(
            conn,
            smiles=canonical,
            pdb_id=clean_pdb,
            num_poses=1,
            conformer_count=8,
            center_override=center_override,
            force=False,
        )
        poses = dock_res.get("poses") or []
        if not poses:
            raise ValueError("Could not obtain a docked starting pose for MD stability.")
        start_mol = Chem.MolFromMolBlock(poses[0]["molblock"], sanitize=True, removeHs=False)

    if start_mol is None or start_mol.GetNumConformers() == 0:
        raise ValueError("Invalid 3D starting ligand coordinates for OpenMM simulation.")

    # Heavy-atom template for crisp lightweight trajectory SDF frames
    heavy_mol = Chem.RemoveHs(Chem.Mol(start_mol))
    n_heavy = heavy_mol.GetNumAtoms()
    mol_h = Chem.AddHs(heavy_mol, addCoords=True)
    n_lig = mol_h.GetNumAtoms()
    lig_conf = mol_h.GetConformer()
    lig_coords_a = np.array(
        [[lig_conf.GetAtomPosition(i).x, lig_conf.GetAtomPosition(i).y, lig_conf.GetAtomPosition(i).z] for i in range(n_lig)],
        dtype=np.float64,
    )
    heavy_coords0_a = lig_coords_a[:n_heavy].copy()

    # 2. Fetch receptor pocket + apply optional TSR point mutation
    raw_pdb = pdb_text if (pdb_text or "").strip() else fetch_pdb_text(clean_pdb)
    pocket = parse_pdb_pocket(
        raw_pdb,
        ligand_resname=target_meta["ligand_resname"] if target_meta else None,
        center_override=center_override,
        box_size=24.0,
        fallback_center=target_meta.get("default_center") if target_meta else None,
    )
    pocket_atoms: List[Dict[str, Any]] = list(pocket["pocket_atoms"])
    metal_atoms: List[Dict[str, Any]] = list(pocket.get("metal_atoms") or [])
    pocket_center = pocket["center"]

    applied_mutation: Optional[str] = None
    if (mutation or "").strip():
        pm = _parse_mutation_spec(mutation)
        if pm is None:
            raise ValueError(f"Could not parse mutation '{mutation}'. Try e.g. 'Trp574Leu' or 'Pro197Thr'.")
        target_res, mut_aa3, mut_label = pm
        pocket_atoms, found_mut = _apply_point_mutation_to_pocket(
            pocket_atoms, pocket_center, target_res, mut_aa3
        )
        if not found_mut:
            raise ValueError(f"Mutation site {target_res} was not found within the {clean_pdb} pocket.")
        applied_mutation = mut_label

    # 3. Filter receptor atoms to an interactive pocket shell around the ligand + keep metals
    shell_atoms: List[Dict[str, Any]] = []
    radius_sq = radius_a * radius_a
    metal_sq = (radius_a + 3.0) ** 2
    for atom in pocket_atoms:
        ax, ay, az = atom["coord"]
        d2 = np.min(
            (heavy_coords0_a[:, 0] - ax) ** 2
            + (heavy_coords0_a[:, 1] - ay) ** 2
            + (heavy_coords0_a[:, 2] - az) ** 2
        )
        if float(d2) <= radius_sq:
            shell_atoms.append(dict(atom))

    for m in metal_atoms:
        mx, my, mz = m["coord"]
        d2 = np.min(
            (heavy_coords0_a[:, 0] - mx) ** 2
            + (heavy_coords0_a[:, 1] - my) ** 2
            + (heavy_coords0_a[:, 2] - mz) ** 2
        )
        if float(d2) <= metal_sq:
            shell_atoms.append(
                {
                    "coord": (float(mx), float(my), float(mz)),
                    "residue": m.get("residue") or m.get("element") or "MET",
                    "atom_name": m.get("element") or "FE",
                    "element": str(m.get("element") or "FE").upper(),
                    "hydrophobic": False,
                    "donor": False,
                    "acceptor": False,
                    "pos": True,
                    "neg": False,
                }
            )

    if len(shell_atoms) < 5:
        raise ValueError("Fewer than 5 pocket shell atoms within range of the starting pose.")

    # 4. Build OpenMM System: bonded ligand + softly tethered receptor + intermolecular CustomNonbondedForce
    system = openmm.System()
    positions_nm: List[Any] = []

    # 4a. Add ligand particles
    lig_charges = _assign_ligand_charges(mol_h)
    for i in range(n_lig):
        atom = mol_h.GetAtomWithIdx(i)
        mass = max(1.008, float(atom.GetMass()))
        system.addParticle(mass * unit.amu)
        x, y, z = lig_coords_a[i]
        positions_nm.append(openmm.Vec3(x * 0.1, y * 0.1, z * 0.1) * unit.nanometers)

    # 4b. Add receptor pocket shell particles
    n_rec = len(shell_atoms)
    for r_atom in shell_atoms:
        elem = str(r_atom.get("element") or "C").upper()
        mass = _AA3_MASS_MAP.get(elem, 14.0)
        system.addParticle(mass * unit.amu)
        rx, ry, rz = r_atom["coord"]
        positions_nm.append(openmm.Vec3(float(rx) * 0.1, float(ry) * 0.1, float(rz) * 0.1) * unit.nanometers)

    # 4c. Ligand bonds, X-H constraints, angles, linear-sp angles, and torsions
    bond_force = openmm.HarmonicBondForce()
    angle_force = openmm.HarmonicAngleForce()
    linear_angle_force = openmm.CustomAngleForce("k_lin * (1.0 + cos(theta))")
    linear_angle_force.addPerAngleParameter("k_lin")
    torsion_force = openmm.PeriodicTorsionForce()
    intra_nb = openmm.NonbondedForce()
    intra_nb.setNonbondedMethod(openmm.NonbondedForce.CutoffNonPeriodic)
    intra_nb.setCutoffDistance(1.2 * unit.nanometers)
    intra_nb.setReactionFieldDielectric(4.0)

    bond_pairs: List[Tuple[int, int]] = []
    for bond in mol_h.GetBonds():
        u = bond.GetBeginAtomIdx()
        v = bond.GetEndAtomIdx()
        bond_pairs.append((u, v))
        r0_nm = float(np.linalg.norm(lig_coords_a[u] - lig_coords_a[v]) * 0.1)
        r0_nm = max(0.085, min(0.24, r0_nm))
        z_u = mol_h.GetAtomWithIdx(u).GetAtomicNum()
        z_v = mol_h.GetAtomWithIdx(v).GetAtomicNum()
        if z_u == 1 or z_v == 1:
            system.addConstraint(u, v, r0_nm * unit.nanometers)
        else:
            btype = bond.GetBondTypeAsDouble()
            k_bond = 3.2e5 if (bond.GetIsAromatic() or btype >= 1.5 or bond.IsInRing()) else 2.2e5
            bond_force.addBond(u, v, r0_nm * unit.nanometers, k_bond * unit.kilojoules_per_mole / (unit.nanometers ** 2))

    # Angles (use singularity-free cos(theta) linear potential for sp / >=165 deg angles)
    seen_angles: set[Tuple[int, int, int]] = set()
    for j in range(n_lig):
        center_atom = mol_h.GetAtomWithIdx(j)
        is_sp = center_atom.GetHybridization() == Chem.HybridizationType.SP
        is_ring_angle = center_atom.IsInRing()
        nbrs = [nb.GetIdx() for nb in center_atom.GetNeighbors()]
        for idx_a in range(len(nbrs)):
            for idx_b in range(idx_a + 1, len(nbrs)):
                i, k = nbrs[idx_a], nbrs[idx_b]
                key = (min(i, k), j, max(i, k))
                if key in seen_angles:
                    continue
                seen_angles.add(key)
                theta_deg = rdMolTransforms.GetAngleDeg(lig_conf, i, j, k)
                if is_sp or theta_deg >= 165.0:
                    linear_angle_force.addAngle(i, j, k, [350.0])
                else:
                    theta_rad = max(0.55, min(math.radians(164.0), math.radians(theta_deg)))
                    k_ang = 550.0 if is_ring_angle else 420.0
                    angle_force.addAngle(
                        i,
                        j,
                        k,
                        theta_rad * unit.radians,
                        k_ang * unit.kilojoules_per_mole / (unit.radians ** 2),
                    )

    # Torsions to preserve aromatic / amide planarity (skip collinear sp / triple bonds)
    for bond in mol_h.GetBonds():
        if bond.GetBondType() == Chem.BondType.TRIPLE:
            continue
        j = bond.GetBeginAtomIdx()
        k = bond.GetEndAtomIdx()
        atom_j = mol_h.GetAtomWithIdx(j)
        atom_k = mol_h.GetAtomWithIdx(k)
        if atom_j.GetAtomicNum() == 1 or atom_k.GetAtomicNum() == 1:
            continue
        if atom_j.GetHybridization() == Chem.HybridizationType.SP or atom_k.GetHybridization() == Chem.HybridizationType.SP:
            continue
        nbrs_j = [a.GetIdx() for a in atom_j.GetNeighbors() if a.GetIdx() != k]
        nbrs_k = [a.GetIdx() for a in atom_k.GetNeighbors() if a.GetIdx() != j]
        if not nbrs_j or not nbrs_k:
            continue
        i = nbrs_j[0]
        l = nbrs_k[0]
        if (
            rdMolTransforms.GetAngleDeg(lig_conf, i, j, k) >= 160.0
            or rdMolTransforms.GetAngleDeg(lig_conf, j, k, l) >= 160.0
        ):
            continue
        rigid = bond.GetIsAromatic() or bond.GetIsConjugated() or bond.GetBondTypeAsDouble() >= 1.5 or bond.IsInRing()
        if rigid:
            torsion_force.addTorsion(i, j, k, l, 2, math.pi * unit.radians, 24.0 * unit.kilojoules_per_mole)
        else:
            torsion_force.addTorsion(i, j, k, l, 3, 0.0 * unit.radians, 1.8 * unit.kilojoules_per_mole)

    # Intramolecular ligand NonbondedForce (receptor atoms zeroed so they only interact via CustomNonbondedForce)
    for i in range(n_lig):
        sym = mol_h.GetAtomWithIdx(i).GetSymbol().upper()
        sig, eps = _ATOM_LJ_PARAMS.get(sym, (0.33, 0.35))
        intra_nb.addParticle(lig_charges[i] * 0.55, sig * unit.nanometers, eps * unit.kilojoules_per_mole)
    for _ in range(n_rec):
        intra_nb.addParticle(0.0, 0.30 * unit.nanometers, 0.0 * unit.kilojoules_per_mole)
    intra_nb.createExceptionsFromBonds(bond_pairs, 0.833333, 0.5)

    # 4d. Soft harmonic tethers on receptor pocket shell (backbone stiffer, sidechains breathe freely)
    restraint = openmm.CustomExternalForce("0.5 * k_pos * ((x - x0)^2 + (y - y0)^2 + (z - z0)^2)")
    restraint.addPerParticleParameter("k_pos")
    restraint.addPerParticleParameter("x0")
    restraint.addPerParticleParameter("y0")
    restraint.addPerParticleParameter("z0")
    for idx_r, r_atom in enumerate(shell_atoms):
        sys_idx = n_lig + idx_r
        aname = str(r_atom.get("atom_name") or "").upper()
        elem = str(r_atom.get("element") or "C").upper()
        k_tether = 2400.0 if (aname in ("N", "CA", "C", "O") or elem in _METAL_ELEMS) else 280.0
        rx, ry, rz = r_atom["coord"]
        restraint.addParticle(sys_idx, [k_tether, float(rx) * 0.1, float(ry) * 0.1, float(rz) * 0.1])

    # 4e. Intermolecular Ligand <-> Receptor physics (soft-capped LJ + screened electrostatics + H-bond + metal chelation)
    inter_expr = (
        "e_lj + e_elec + e_hb + e_metal;"
        "e_lj = 4.0 * eps_ij * (sr6 * sr6 - sr6);"
        "sr6 = sr2 * sr2 * sr2;"
        "sr2 = (sig_ij / r_soft) * (sig_ij / r_soft);"
        "r_soft = sqrt(r*r + 0.0144);"
        "sig_ij = 0.5 * (sigma1 + sigma2);"
        "eps_ij = 1.45 * sqrt(eps1 * eps2);"
        "e_elec = 138.935456 * q1 * q2 / (4.0 * r_elec);"
        "r_elec = sqrt(r*r + 0.0225);"
        "e_hb = -13.5 * is_hb_pair * exp(-30.0 * (r - 0.285)^2);"
        "is_hb_pair = is_polar_lig1 * is_polar_rec2 + is_polar_lig2 * is_polar_rec1;"
        "e_metal = -28.0 * (is_metal1 * is_donor2 + is_metal2 * is_donor1) * exp(-25.0 * (r - 0.22)^2);"
    )
    inter_force = openmm.CustomNonbondedForce(inter_expr)
    inter_force.setNonbondedMethod(openmm.CustomNonbondedForce.CutoffNonPeriodic)
    inter_force.setCutoffDistance(1.2 * unit.nanometers)
    inter_force.addPerParticleParameter("sigma")
    inter_force.addPerParticleParameter("eps")
    inter_force.addPerParticleParameter("q")
    inter_force.addPerParticleParameter("is_metal")
    inter_force.addPerParticleParameter("is_donor")
    inter_force.addPerParticleParameter("is_polar_lig")
    inter_force.addPerParticleParameter("is_polar_rec")

    for i in range(n_lig):
        sym = mol_h.GetAtomWithIdx(i).GetSymbol().upper()
        sig, eps = _ATOM_LJ_PARAMS.get(sym, (0.33, 0.35))
        is_don = 1.0 if sym in ("O", "N", "S") else 0.0
        is_pol_l = 1.0 if sym in ("O", "N") else 0.0
        inter_force.addParticle([sig, eps, lig_charges[i], 0.0, is_don, is_pol_l, 0.0])

    rec_coords_0_a = np.zeros((n_rec, 3), dtype=np.float64)
    for idx_r, r_atom in enumerate(shell_atoms):
        elem = str(r_atom.get("element") or "C").upper()
        sig, eps = _ATOM_LJ_PARAMS.get(elem, (0.34, 0.45))
        q_r = _estimate_receptor_charge(r_atom)
        is_met = 1.0 if elem in _METAL_ELEMS else 0.0
        is_pol_r = 1.0 if (not is_met and (r_atom.get("donor") or r_atom.get("acceptor") or r_atom.get("pos") or r_atom.get("neg"))) else 0.0
        inter_force.addParticle([sig, eps, q_r, is_met, 0.0, 0.0, is_pol_r])
        rec_coords_0_a[idx_r] = r_atom["coord"]

    inter_force.addInteractionGroup(set(range(n_lig)), set(range(n_lig, n_lig + n_rec)))
    for ex_idx in range(intra_nb.getNumExceptions()):
        p1, p2, _, _, _ = intra_nb.getExceptionParameters(ex_idx)
        inter_force.addExclusion(p1, p2)

    system.addForce(bond_force)
    if angle_force.getNumAngles() > 0:
        system.addForce(angle_force)
    if linear_angle_force.getNumAngles() > 0:
        system.addForce(linear_angle_force)
    if torsion_force.getNumTorsions() > 0:
        system.addForce(torsion_force)
    system.addForce(intra_nb)
    system.addForce(restraint)
    system.addForce(inter_force)

    # Prepare contact analysis metadata for receptor shell (ProLIF-style interaction families)
    metal_indices_in_shell = [
        idx_r for idx_r, r_atom in enumerate(shell_atoms) if str(r_atom.get("element") or "").upper() in _METAL_ELEMS
    ]
    rec_residues = [str(r_atom.get("residue") or "UNK") for r_atom in shell_atoms]
    rec_polar = [bool(r_atom.get("donor") or r_atom.get("acceptor") or r_atom.get("pos") or r_atom.get("neg")) for r_atom in shell_atoms]
    rec_charged = [bool(r_atom.get("pos") or r_atom.get("neg") or str(r_atom.get("residue") or "").upper()[:3] in ("ARG", "LYS", "ASP", "GLU")) for r_atom in shell_atoms]
    rec_arom = [str(r_atom.get("residue") or "").upper()[:3] in ("PHE", "TYR", "TRP", "HIS") and str(r_atom.get("element") or "").upper() in ("C", "N") for r_atom in shell_atoms]
    rec_ons = [str(r_atom.get("element") or "").upper() in ("O", "N", "S") for r_atom in shell_atoms]

    lig_polar_heavy = [mol_h.GetAtomWithIdx(i).GetSymbol().upper() in ("O", "N", "S", "P") for i in range(n_heavy)]
    lig_arom_heavy = [bool(mol_h.GetAtomWithIdx(i).GetIsAromatic()) for i in range(n_heavy)]
    lig_hal_heavy = [mol_h.GetAtomWithIdx(i).GetSymbol().upper() in ("CL", "BR", "I") for i in range(n_heavy)]
    lig_charged_heavy = [
        abs(int(mol_h.GetAtomWithIdx(i).GetFormalCharge())) > 0
        or mol_h.GetAtomWithIdx(i).GetSymbol().upper() in ("N", "O")
        for i in range(n_heavy)
    ]
    lig_polar_mask = np.array(lig_polar_heavy, dtype=bool)
    rec_polar_mask = np.array(rec_polar, dtype=bool)
    _FAMILY_CODE = {
        "Metal Anchor": "M",
        "Salt Bridge": "S",
        "H-Bond": "H",
        "Pi-Stacking": "P",
        "Halogen Bond": "X",
        "Hydrophobic": "C",
    }

    tsr_norm_set = set()
    if target_meta and target_meta.get("resistance_sites"):
        for site in target_meta["resistance_sites"]:
            res_key = "".join(ch for ch in str(site.get("residue") or "").upper() if ch.isalnum())
            if res_key:
                tsr_norm_set.add(res_key)

    # 5. Select verified OpenMM compute platform & integrate with 1.0 fs -> 0.5 fs NaN recovery
    active_platform, _, device_name, _ = _probe_best_platform()
    plat_obj = openmm.Platform.getPlatformByName(active_platform)

    def _run_integration(
        dt_fs: float, friction_ps: float, min_iters: int
    ) -> Tuple[List[str], List[Dict[str, Any]], Dict[str, List[Tuple[float, str]]], np.ndarray, Optional[np.ndarray], float]:
        dt_ps = dt_fs * 0.001
        integrator = openmm.LangevinMiddleIntegrator(
            temp_k * unit.kelvin,
            friction_ps / unit.picosecond,
            dt_ps * unit.picosecond,
        )
        integrator.setRandomNumberSeed(42)
        context = openmm.Context(system, integrator, plat_obj)
        try:
            context.setPositions(positions_nm)
            openmm.LocalEnergyMinimizer.minimize(
                context,
                10.0 * unit.kilojoules_per_mole / unit.nanometer,
                min_iters,
            )
            min_state = context.getState(getPositions=True)
            min_heavy_nm = min_state.getPositions(asNumpy=True).value_in_unit(unit.nanometers)[:n_heavy].copy()
            context.setVelocitiesToTemperature(temp_k * unit.kelvin, 42)

            eq_steps = max(1000, int(round(6.0 / dt_ps)))
            integrator.step(eq_steps)

            n_gaps = max(frames_target - 1, 1)
            steps_per_frame = max(1, int(round((dur_ps / dt_ps) / n_gaps)))
            act_dur_ps = round((steps_per_frame * n_gaps) * dt_ps, 2)

            f_molblocks: List[str] = []
            f_metrics: List[Dict[str, Any]] = []
            hit_map: Dict[str, List[Tuple[float, str]]] = {}
            ref_h_nm: Optional[np.ndarray] = None

            def _capture(frame_idx: int, time_ps: float) -> None:
                nonlocal ref_h_nm
                state = context.getState(getPositions=True, getEnergy=True)
                pos_nm = state.getPositions(asNumpy=True).value_in_unit(unit.nanometers)
                if not np.all(np.isfinite(pos_nm)):
                    raise ValueError("Particle coordinate is NaN during OpenMM capture.")
                lig_heavy_nm = pos_nm[:n_heavy]
                rec_nm = pos_nm[n_lig:]

                if ref_h_nm is None:
                    ref_h_nm = lig_heavy_nm.copy()

                diff_a = (lig_heavy_nm - ref_h_nm) * 10.0
                rmsd_a = float(np.sqrt(np.mean(np.sum(diff_a * diff_a, axis=1))))

                pot_kj = float(state.getPotentialEnergy().value_in_unit(unit.kilojoules_per_mole))
                pot_kcal = round(pot_kj / 4.184, 2)

                lig_a = lig_heavy_nm * 10.0
                rec_a = rec_nm * 10.0
                dmat = np.linalg.norm(lig_a[:, None, :] - rec_a[None, :, :], axis=2)

                min_metal_a: Optional[float] = None
                if metal_indices_in_shell and np.any(lig_polar_mask):
                    m_dists = dmat[np.ix_(lig_polar_mask, metal_indices_in_shell)]
                    min_metal_a = round(float(np.min(m_dists)), 2)

                per_res_min: Dict[str, Tuple[float, str]] = {}
                for idx_r in range(n_rec):
                    r_dists = dmat[:, idx_r]
                    best_i = int(np.argmin(r_dists))
                    best_d = float(r_dists[best_i])
                    r_atom = shell_atoms[idx_r]
                    elem = str(r_atom.get("element") or "").upper()
                    ctype = ""
                    cutoff_d = 0.0
                    if elem in _METAL_ELEMS and lig_polar_heavy[best_i] and best_d <= 3.0:
                        ctype = "Metal Anchor"
                        cutoff_d = 3.0
                    elif rec_charged[idx_r] and lig_charged_heavy[best_i] and (r_atom.get("pos") or r_atom.get("neg")) and best_d <= 4.0 and abs(int(mol_h.GetAtomWithIdx(best_i).GetFormalCharge())) > 0:
                        ctype = "Salt Bridge"
                        cutoff_d = 4.0
                    elif rec_polar_mask[idx_r] and lig_polar_heavy[best_i] and best_d <= 3.6:
                        ctype = "H-Bond"
                        cutoff_d = 3.6
                    elif rec_ons[idx_r] and lig_hal_heavy[best_i] and best_d <= 3.6:
                        ctype = "Halogen Bond"
                        cutoff_d = 3.6
                    elif rec_arom[idx_r] and lig_arom_heavy[best_i] and best_d <= 5.0:
                        ctype = "Pi-Stacking"
                        cutoff_d = 5.0
                    elif best_d <= 4.1:
                        ctype = "Hydrophobic"
                        cutoff_d = 4.1
                    else:
                        continue

                    if best_d <= cutoff_d:
                        res_lbl = rec_residues[idx_r]
                        prev = per_res_min.get(res_lbl)
                        if prev is None or best_d < prev[0]:
                            per_res_min[res_lbl] = (best_d, ctype)

                for res_lbl, (bd, ctype) in per_res_min.items():
                    hit_map.setdefault(res_lbl, []).append((frame_idx, bd, ctype))

                f_mol = Chem.Mol(heavy_mol)
                conf = f_mol.GetConformer()
                for idx_h in range(n_heavy):
                    conf.SetAtomPosition(idx_h, (float(lig_a[idx_h, 0]), float(lig_a[idx_h, 1]), float(lig_a[idx_h, 2])))
                f_molblocks.append(Chem.MolToMolBlock(f_mol))

                f_metrics.append(
                    {
                        "frame": frame_idx,
                        "time_ps": round(time_ps, 2),
                        "ligand_rmsd_a": round(rmsd_a, 2),
                        "potential_kcal_mol": pot_kcal,
                        "active_contacts": len(per_res_min),
                        "min_metal_dist_a": min_metal_a,
                    }
                )

            _capture(0, 0.0)
            for fi in range(1, frames_target):
                integrator.step(steps_per_frame)
                _capture(fi, fi * steps_per_frame * dt_ps)

            return f_molblocks, f_metrics, hit_map, min_heavy_nm, ref_h_nm, act_dur_ps
        finally:
            try:
                del context
            except Exception:
                pass
            try:
                del integrator
            except Exception:
                pass

    try:
        frame_molblocks, frames_metrics, res_hit_frames, minimized_heavy_nm, ref_heavy_nm, actual_dur_ps = _run_integration(
            1.0, 2.5, 500
        )
    except Exception as exc:
        if "nan" in str(exc).lower():
            try:
                frame_molblocks, frames_metrics, res_hit_frames, minimized_heavy_nm, ref_heavy_nm, actual_dur_ps = _run_integration(
                    0.5, 4.0, 800
                )
            except Exception as exc2:
                raise ValueError(
                    f"OpenMM dynamics diverged after 0.5 fs relaxation ({exc2}). Try Dock Target first to obtain a clean starting pose."
                ) from exc2
        else:
            raise ValueError(f"OpenMM pose-stability simulation failed: {exc}") from exc

    del system

    rmsds = [m["ligand_rmsd_a"] for m in frames_metrics]
    mean_rmsd = round(float(np.mean(rmsds)), 2)
    max_rmsd = round(float(np.max(rmsds)), 2)
    final_rmsd = rmsds[-1]

    if ref_heavy_nm is not None:
        settle_diff_a = (ref_heavy_nm - minimized_heavy_nm) * 10.0
        settle_shift_a = round(float(np.sqrt(np.mean(np.sum(settle_diff_a * settle_diff_a, axis=1)))), 2)
    else:
        settle_shift_a = 0.0

    half_idx = max(1, len(rmsds) // 2)
    tail_rmsds = rmsds[half_idx:] if len(rmsds) > 1 else rmsds
    thermal_fluctuation_a = round(float(np.std(tail_rmsds)), 2)

    # Contact occupancy summary + ProLIF-style per-frame barcode
    occupancies: List[Dict[str, Any]] = []
    for res_lbl, hits in res_hit_frames.items():
        occ_pct = round((len(hits) / float(frames_target)) * 100.0, 1)
        mean_d = round(float(np.mean([h[1] for h in hits])), 2)
        counts_t: Dict[str, int] = {}
        frame_hits = [""] * frames_target
        for f_i, _, ct in hits:
            counts_t[ct] = counts_t.get(ct, 0) + 1
            if 0 <= f_i < frames_target:
                frame_hits[f_i] = _FAMILY_CODE.get(ct, "C")
        dom_type = max(counts_t.items(), key=lambda kv: kv[1])[0]
        res_norm = "".join(ch for ch in res_lbl.upper() if ch.isalnum())
        is_tsr = any(tsr in res_norm or res_norm in tsr for tsr in tsr_norm_set if len(tsr) >= 4)
        occupancies.append(
            {
                "residue": res_lbl,
                "contact_type": dom_type,
                "occupancy_pct": occ_pct,
                "mean_distance_a": mean_d,
                "is_tsr_site": is_tsr,
                "frame_hits": frame_hits,
            }
        )
    occupancies.sort(key=lambda x: (-x["occupancy_pct"], x["mean_distance_a"]))
    top_occ = occupancies[:12]

    # Verdict & Stability Score (0-100) using post-equilibration wobble vs. settle shift
    contact_bonus = min(15.0, float(np.mean([m["active_contacts"] for m in frames_metrics])) * 2.5)
    raw_score = (
        100.0
        - max(0.0, (mean_rmsd - 0.6) * 18.0)
        - max(0.0, (final_rmsd - 1.5) * 9.0)
        - max(0.0, (thermal_fluctuation_a - 0.2) * 15.0)
        + contact_bonus
        - 10.0
    )
    stability_score = max(0.0, min(100.0, round(raw_score, 1)))

    if mean_rmsd <= 1.5 and final_rmsd <= 2.2:
        verdict = "Locked In"
    elif mean_rmsd <= 2.8 and abs(final_rmsd - mean_rmsd) <= 0.6 and thermal_fluctuation_a <= 0.45:
        verdict = "Settled & Stable"
    elif mean_rmsd <= 3.2:
        verdict = "Breathing"
    else:
        verdict = "Unstable / Drifting"

    disp_name = (ligand_name or "").strip() or canonical
    mut_suffix = f" ({applied_mutation} mutant)" if applied_mutation else " (Wild-Type)"
    plain_summary = (
        f"Over {actual_dur_ps:.0f} ps at {temp_k:.0f} K inside {clean_pdb}{mut_suffix}, "
        f"{disp_name} settled {settle_shift_a:.2f} Å during warm-up and stayed '{verdict}' "
        f"(mean {mean_rmsd:.2f} Å, wobble ±{thermal_fluctuation_a:.2f} Å, stability {stability_score:.0f}/100)."
    )
    top_res_str = (
        ", ".join(f"{o['residue']} ({o['occupancy_pct']:.0f}%)" for o in top_occ[:3])
        if top_occ
        else "no persistent contacts < 4.1 Å"
    )
    chemist_summary = (
        f"OpenMM {active_platform} ({device_name}) LangevinMiddle 2 fs MD ({actual_dur_ps:.0f} ps prod after 6 ps eq, "
        f"{n_rec} pocket shell atoms): eq settle {settle_shift_a:.2f} Å, post-eq mean RMSD {mean_rmsd:.2f} Å "
        f"(wobble ±{thermal_fluctuation_a:.2f} Å, max {max_rmsd:.2f} Å, final {final_rmsd:.2f} Å); top contacts: {top_res_str}."
    )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    return {
        "pdb_id": clean_pdb,
        "target_name": target_name,
        "canonical_smiles": canonical,
        "ligand_name": disp_name,
        "mutation": applied_mutation,
        "platform": active_platform,
        "device_name": device_name,
        "duration_ps": actual_dur_ps,
        "temperature_k": round(temp_k, 1),
        "n_frames": len(frame_molblocks),
        "pocket_atom_count": n_rec,
        "mean_rmsd_a": mean_rmsd,
        "max_rmsd_a": max_rmsd,
        "final_rmsd_a": final_rmsd,
        "settle_shift_a": settle_shift_a,
        "thermal_fluctuation_a": thermal_fluctuation_a,
        "stability_score": stability_score,
        "verdict": verdict,
        "receptor_snapshot_pdb": _build_receptor_snapshot_pdb(shell_atoms),
        "initial_pose_molblock": frame_molblocks[0],
        "trajectory_molblocks": frame_molblocks,
        "frames": frames_metrics,
        "contact_occupancy": top_occ,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "runtime_ms": elapsed_ms,
    }
