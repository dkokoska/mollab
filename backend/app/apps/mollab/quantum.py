"""Quantum electronics, ESP partial charges, and Fukui reactivity engine (GFN2-xTB + RDKit EHT-QM)."""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import scipy.linalg
from rdkit import Chem
from rdkit.Chem import AllChem, rdEHTTools

from .chem import render_svg, standardize_smiles
from .db import MOLLAB_DATA_DIR, load_cache, save_cache

_AU_TO_DEBYE = 2.54174645
_ANG_E_TO_DEBYE = 4.80320427
_EH_TO_KCAL = 627.509474

_VALENCE_ORBS: Dict[int, int] = {
    1: 1,   # H: 1s
    5: 4,   # B: 2s 2p
    6: 4,   # C: 2s 2p
    7: 4,   # N: 2s 2p
    8: 4,   # O: 2s 2p
    9: 4,   # F: 2s 2p
    14: 4,  # Si: 3s 3p
    15: 4,  # P: 3s 3p
    16: 4,  # S: 3s 3p
    17: 4,  # Cl: 3s 3p
    35: 4,  # Br: 4s 4p
    53: 4,  # I: 5s 5p
}


def find_xtb_executable() -> Optional[str]:
    """Locate a working xtb binary on PATH or under MolLab local bin directories."""
    on_path = shutil.which("xtb")
    if on_path:
        return on_path
    data_dir = Path(MOLLAB_DATA_DIR)
    is_win = os.name == "nt"
    if is_win:
        candidates = [
            data_dir / "bin" / "xtb" / "stage" / "bin" / "xtb.exe",
            data_dir / "bin" / "xtb" / "bin" / "xtb.exe",
            data_dir / "bin" / "xtb" / "xtb.exe",
            data_dir / "bin" / "xtb" / "stage" / "bin" / "xtb",
            data_dir.parent / ".bin" / "xtb.exe",
        ]
    else:
        candidates = [
            data_dir / "bin" / "xtb" / "stage" / "bin" / "xtb",
            data_dir / "bin" / "xtb" / "bin" / "xtb",
            data_dir / "bin" / "xtb" / "xtb",
            data_dir.parent / ".bin" / "xtb",
        ]
    for cand in candidates:
        if cand.exists() and cand.is_file() and (is_win or os.access(cand, os.X_OK)):
            return str(cand)
    xtb_root = data_dir / "bin" / "xtb"
    if xtb_root.exists():
        for found in xtb_root.rglob("xtb*"):
            if not found.is_file():
                continue
            if is_win:
                if found.name.lower() in ("xtb.exe", "xtb"):
                    return str(found)
            elif found.name == "xtb" and os.access(found, os.X_OK):
                return str(found)
    return None


def _parse_xtb_json(raw_text: str) -> Dict[str, Any]:
    # Windows xtb writes unescaped backslashes into "program call"
    sanitized = re.sub(r'("program call"\s*:\s*)"[^"]*"', r'\1"xtb"', raw_text)
    sanitized = re.sub(r'\\(?!["\\/bfnrtu])', r"\\\\", sanitized)
    return json.loads(sanitized)


def _parse_xtb_stdout(stdout: Optional[str], n_atoms: int) -> Tuple[Optional[float], Optional[float], Optional[float], Optional[List[Tuple[float, float, float]]]]:
    homo_ev: Optional[float] = None
    lumo_ev: Optional[float] = None
    solv_kcal: Optional[float] = None
    fukui: List[Tuple[float, float, float]] = [(0.0, 0.0, 0.0)] * n_atoms
    found_fukui = False

    lines = (stdout or "").splitlines()
    for i, line in enumerate(lines):
        if "(HOMO)" in line:
            m = re.search(r"([-+]?\d+\.\d+)\s+\(HOMO\)", line)
            if m:
                homo_ev = float(m.group(1))
        elif "(LUMO)" in line:
            m = re.search(r"([-+]?\d+\.\d+)\s+\(LUMO\)", line)
            if m:
                lumo_ev = float(m.group(1))
        elif "-> Gsolv" in line:
            m = re.search(r"->\s*Gsolv\s+([-+]?\d+\.\d+)\s+Eh", line)
            if m:
                solv_kcal = round(float(m.group(1)) * _EH_TO_KCAL, 2)
        elif line.strip().startswith("Fukui functions:"):
            # Read subsequent atom rows
            for row in lines[i + 2 : i + 2 + n_atoms + 4]:
                rm = re.match(
                    r"^\s*(\d+)[A-Za-z]+\s+([-+]?\d+\.\d+)\s+([-+]?\d+\.\d+)\s+([-+]?\d+\.\d+)",
                    row,
                )
                if rm:
                    a_idx = int(rm.group(1)) - 1
                    if 0 <= a_idx < n_atoms:
                        fukui[a_idx] = (float(rm.group(2)), float(rm.group(3)), float(rm.group(4)))
                        found_fukui = True
                elif row.strip() == "" and found_fukui:
                    break

    return homo_ev, lumo_ev, solv_kcal, (fukui if found_fukui else None)


def _run_xtb_engine(
    mol_h: Chem.Mol,
    net_charge: int,
    solvent: str,
) -> Optional[Dict[str, Any]]:
    xtb_bin = find_xtb_executable()
    if not xtb_bin:
        return None
    xyz = Chem.MolToXYZBlock(mol_h)
    n_atoms = mol_h.GetNumAtoms()

    cmd = [xtb_bin, "mol.xyz", "--gfn", "2", "--json", "--vfukui"]
    if net_charge != 0:
        cmd.extend(["--chrg", str(net_charge)])
    if solvent == "water":
        cmd.extend(["--alpb", "water"])

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        (td_path / "mol.xyz").write_text(xyz, encoding="utf-8")
        try:
            proc = subprocess.run(
                cmd,
                cwd=td,
                capture_output=True,
                timeout=30,
            )
        except Exception:
            return None

        jpath = td_path / "xtbout.json"
        if proc.returncode != 0 or not jpath.exists():
            return None

        try:
            jdata = _parse_xtb_json(jpath.read_text(encoding="utf-8", errors="ignore"))
        except Exception:
            return None

        charges = [float(c) for c in (jdata.get("partial charges") or [])]
        if len(charges) != n_atoms:
            return None

        dip_au = jdata.get("dipole / a.u.") or [0.0, 0.0, 0.0]
        dip_debye_vec = [round(float(v) * _AU_TO_DEBYE, 3) for v in dip_au[:3]]
        dip_mag = round(math.sqrt(sum(v * v for v in dip_debye_vec)), 3)

        stdout_text = (proc.stdout or b"").decode("utf-8", errors="replace")
        gap_ev = jdata.get("HOMO-LUMO gap / eV")
        homo_ev, lumo_ev, solv_kcal, fukui_rows = _parse_xtb_stdout(stdout_text, n_atoms)

        if (homo_ev is None or lumo_ev is None) and jdata.get("orbital energies / eV"):
            orb_e = [float(x) for x in jdata["orbital energies / eV"]]
            occ = [float(x) for x in (jdata.get("fractional occupation") or [])]
            if len(orb_e) == len(occ) and any(o > 0.5 for o in occ):
                h_idx = max(i for i, o in enumerate(occ) if o > 0.5)
                l_idx = min(len(orb_e) - 1, h_idx + 1)
                homo_ev = orb_e[h_idx]
                lumo_ev = orb_e[l_idx]

        if homo_ev is None or lumo_ev is None:
            return None
        eff_gap = float(gap_ev) if gap_ev is not None else float(lumo_ev - homo_ev)

        if fukui_rows is None:
            fukui_rows = [(0.0, 0.0, 0.0)] * n_atoms

        return {
            "engine": "GFN2-xTB",
            "engine_label": f"GFN2-xTB ({str(jdata.get('xtb version') or '6.8').split()[0]})",
            "homo_ev": round(float(homo_ev), 3),
            "lumo_ev": round(float(lumo_ev), 3),
            "gap_ev": round(eff_gap, 3),
            "dipole_debye": dip_mag,
            "dipole_vector": dip_debye_vec,
            "total_energy_eh": round(float(jdata.get("total energy", 0.0)), 4),
            "solvation_kcal_mol": solv_kcal,
            "charges": charges,
            "f_plus": [r[0] for r in fukui_rows],
            "f_minus": [r[1] for r in fukui_rows],
            "f_zero": [r[2] for r in fukui_rows],
        }


def _compute_mmff_charges(mol_h: Chem.Mol) -> List[float]:
    n = mol_h.GetNumAtoms()
    try:
        mp = AllChem.MMFFGetMoleculeProperties(mol_h, mmffVariant="MMFF94s")
        if mp is not None:
            qs = [float(mp.GetMMFFPartialCharge(i)) for i in range(n)]
            if all(math.isfinite(q) for q in qs):
                return qs
    except Exception:
        pass
    try:
        AllChem.ComputeGasteigerCharges(mol_h)
        qs = []
        for a in mol_h.GetAtoms():
            q = float(a.GetDoubleProp("_GasteigerCharge")) if a.HasProp("_GasteigerCharge") else 0.0
            qs.append(q if math.isfinite(q) else 0.0)
        return qs
    except Exception:
        return [0.0] * n


def _run_eht_fallback(mol_h: Chem.Mol) -> Dict[str, Any]:
    n_atoms = mol_h.GetNumAtoms()
    ok, res = rdEHTTools.RunMol(mol_h, keepOverlapAndHamiltonianMatrices=True)
    if not ok:
        raise ValueError("RDKit Extended Hückel calculation failed on 3D geometry.")

    evs = list(res.GetOrbitalEnergies())
    n_elec = int(res.numElectrons)
    n_orbs = int(res.numOrbitals)
    homo_idx = max(0, min(len(evs) - 2, n_elec // 2 - 1))
    lumo_idx = min(len(evs) - 1, homo_idx + 1)
    homo_ev = float(evs[homo_idx])
    lumo_ev = float(evs[lumo_idx])
    gap_ev = max(0.05, lumo_ev - homo_ev)

    # Solve H c = E S c to get Mulliken frontier orbital populations per atom
    f_minus = [0.0] * n_atoms
    f_plus = [0.0] * n_atoms
    try:
        H_raw = np.asarray(res.GetHamiltonian(), dtype=np.float64)
        S_raw = np.asarray(res.GetOverlapMatrix(), dtype=np.float64)
        H = np.triu(H_raw) + np.triu(H_raw, 1).T
        S = np.triu(S_raw) + np.triu(S_raw, 1).T
        _, vecs = scipy.linalg.eigh(H, S)

        def _atom_pop(orb_k: int) -> np.ndarray:
            c = vecs[:, orb_k]
            w_orb = c * (S @ c)
            counts = [_VALENCE_ORBS.get(mol_h.GetAtomWithIdx(i).GetAtomicNum(), 4) for i in range(n_atoms)]
            if sum(counts) != n_orbs:
                # Safe proportional slice if element has extra d-orbitals
                pops = np.zeros(n_atoms, dtype=np.float64)
                chunk = max(1, n_orbs // max(1, n_atoms))
                for idx_a in range(n_atoms):
                    s0 = min(n_orbs, idx_a * chunk)
                    s1 = n_orbs if idx_a == n_atoms - 1 else min(n_orbs, (idx_a + 1) * chunk)
                    pops[idx_a] = max(0.0, float(np.sum(w_orb[s0:s1])))
                tot = float(np.sum(pops))
                return pops / tot if tot > 1e-8 else pops
            pops = np.zeros(n_atoms, dtype=np.float64)
            offset = 0
            for idx_a, nb in enumerate(counts):
                pops[idx_a] = max(0.0, float(np.sum(w_orb[offset : offset + nb])))
                offset += nb
            tot = float(np.sum(pops))
            return pops / tot if tot > 1e-8 else pops

        f_minus = [round(float(x), 4) for x in _atom_pop(homo_idx)]
        f_plus = [round(float(x), 4) for x in _atom_pop(lumo_idx)]
    except Exception:
        pass

    f_zero = [round(0.5 * (fp + fm), 4) for fp, fm in zip(f_plus, f_minus)]
    charges = _compute_mmff_charges(mol_h)
    conf = mol_h.GetConformer()
    coords = np.array(
        [[conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y, conf.GetAtomPosition(i).z] for i in range(n_atoms)],
        dtype=np.float64,
    )
    center = np.mean(coords, axis=0)
    dip_raw = np.sum(np.array(charges)[:, None] * (coords - center), axis=0) * _ANG_E_TO_DEBYE
    dip_vec = [round(float(v), 3) for v in dip_raw]
    dip_mag = round(float(np.linalg.norm(dip_raw)), 3)

    return {
        "engine": "RDKit EHT-QM",
        "engine_label": "RDKit Extended Hückel QM",
        "homo_ev": round(homo_ev, 3),
        "lumo_ev": round(lumo_ev, 3),
        "gap_ev": round(gap_ev, 3),
        "dipole_debye": dip_mag,
        "dipole_vector": dip_vec,
        "total_energy_eh": round(float(res.totalEnergy) / 27.2114, 4),
        "solvation_kcal_mol": None,
        "charges": charges,
        "f_plus": f_plus,
        "f_minus": f_minus,
        "f_zero": f_zero,
    }


def _classify_photostability(engine: str, gap_ev: float) -> Tuple[str, str]:
    if engine == "GFN2-xTB":
        if gap_ev >= 3.8:
            return (
                "High Photostability",
                "Wide HOMO–LUMO gap (≥ 3.8 eV) resists solar UV excitation and photodegradation.",
            )
        if gap_ev >= 2.2:
            return (
                "Moderate UV Absorption",
                "Mid-range HOMO–LUMO gap (2.2–3.8 eV); monitor UV-A/B photolysis under field light.",
            )
        return (
            "UV / Redox Sensitive",
            "Narrow HOMO–LUMO gap (< 2.2 eV) favors low-energy electron transfer or UV photolysis hotspots.",
        )
    # EHT-QM scale
    if gap_ev >= 2.6:
        return (
            "High Photostability",
            "Wide frontier orbital gap indicates strong electronic UV stability.",
        )
    if gap_ev >= 1.6:
        return (
            "Moderate UV Absorption",
            "Moderate frontier gap; conjugated chromophores may absorb near-UV light.",
        )
    return (
        "UV / Redox Sensitive",
        "Narrow frontier gap flags facile photo-excitation or redox cycling.",
    )


def compute_quantum_profile(
    conn: sqlite3.Connection,
    smiles: str,
    name: Optional[str] = None,
    solvent: str = "water",
    force: bool = False,
) -> Dict[str, Any]:
    """Compute semi-empirical quantum descriptors, ESP charges, and Fukui reactivity hotspots."""
    t0 = time.perf_counter()
    _, canonical, _, _ = standardize_smiles(smiles)
    clean_solv = "gas" if (solvent or "").strip().lower() == "gas" else "water"
    xtb_present = find_xtb_executable() is not None
    engine_ver = "xtb68" if xtb_present else "eht1"

    cache_key = f"qm:v1:{engine_ver}:{clean_solv}:{canonical}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached, dict) and cached.get("atoms"):
            return cached

    base_mol = Chem.MolFromSmiles(canonical)
    if base_mol is None:
        raise ValueError("Invalid SMILES for quantum calculation.")

    net_charge = int(Chem.GetFormalCharge(base_mol))
    heavy_mol = Chem.RemoveHs(Chem.Mol(base_mol))
    n_heavy = heavy_mol.GetNumAtoms()
    mol_h = Chem.AddHs(heavy_mol, addCoords=True)

    ec = AllChem.EmbedMolecule(mol_h, AllChem.ETKDGv3())
    if ec != 0:
        ec = AllChem.EmbedMolecule(mol_h, useRandomCoords=True, randomSeed=42)
    if ec != 0 or mol_h.GetNumConformers() == 0:
        raise ValueError("Could not embed 3D conformer for quantum calculation.")
    try:
        AllChem.MMFFOptimizeMolecule(mol_h, maxIters=250)
    except Exception:
        try:
            AllChem.UFFOptimizeMolecule(mol_h, maxIters=250)
        except Exception:
            pass

    qm = _run_xtb_engine(mol_h, net_charge, clean_solv)
    if qm is None:
        qm = _run_eht_fallback(mol_h)

    conf = mol_h.GetConformer()
    n_atoms = mol_h.GetNumAtoms()
    heavy_charges = [qm["charges"][i] for i in range(n_heavy)]

    # Identify top heavy-atom reactive sites for coloring & 2D SVG highlight
    heavy_indices = list(range(n_heavy))
    top_fm = sorted(heavy_indices, key=lambda idx: qm["f_minus"][idx], reverse=True)[:2]
    top_fp = sorted(heavy_indices, key=lambda idx: qm["f_plus"][idx], reverse=True)[:2]
    top_f0 = sorted(heavy_indices, key=lambda idx: qm["f_zero"][idx], reverse=True)[:2]

    fm_set = {i for i in top_fm if qm["f_minus"][i] > 0.04}
    fp_set = {i for i in top_fp if qm["f_plus"][i] > 0.04}
    f0_set = {i for i in top_f0 if qm["f_zero"][i] > 0.04}

    atoms_out: List[Dict[str, Any]] = []
    for idx in range(n_atoms):
        atom = mol_h.GetAtomWithIdx(idx)
        pos = conf.GetAtomPosition(idx)
        is_heavy = idx < n_heavy
        tags: List[str] = []
        if is_heavy:
            if idx in fm_set:
                tags.append("CYP / e⁻ Donor (f⁻)")
            if idx in fp_set:
                tags.append("Nucleophile Target (f⁺)")
            if idx in f0_set and not tags:
                tags.append("UV / Radical (f⁰)")
            if qm["charges"][idx] <= -0.35:
                tags.append("Electron-Rich")
            elif qm["charges"][idx] >= 0.35:
                tags.append("Electron-Poor")
        atoms_out.append(
            {
                "idx": idx,
                "symbol": atom.GetSymbol(),
                "is_heavy": is_heavy,
                "x": round(float(pos.x), 3),
                "y": round(float(pos.y), 3),
                "z": round(float(pos.z), 3),
                "partial_charge": round(float(qm["charges"][idx]), 3),
                "f_minus": round(float(qm["f_minus"][idx]), 3),
                "f_plus": round(float(qm["f_plus"][idx]), 3),
                "f_zero": round(float(qm["f_zero"][idx]), 3),
                "role_tag": ", ".join(tags),
            }
        )

    # Render 2D reactivity highlight SVG on heavy_mol
    hl_atoms: List[int] = []
    hl_colors: Dict[int, Tuple[float, float, float]] = {}
    for idx in sorted(fm_set):
        hl_atoms.append(idx)
        hl_colors[idx] = (0.96, 0.25, 0.37)  # rose for f- (CYP/oxidative)
    for idx in sorted(fp_set):
        if idx not in hl_colors:
            hl_atoms.append(idx)
            hl_colors[idx] = (0.13, 0.83, 0.93)  # cyan for f+ (nucleophilic/hydrolysis)
        else:
            hl_colors[idx] = (0.98, 0.65, 0.15)  # dual reactive amber
    for idx in sorted(f0_set):
        if idx not in hl_colors:
            hl_atoms.append(idx)
            hl_colors[idx] = (0.98, 0.75, 0.14)  # amber for f0 (radical/UV)

    reactivity_svg = render_svg(
        heavy_mol,
        highlight_atoms=hl_atoms or None,
        highlight_atom_colors=hl_colors or None,
        width=380,
        height=230,
    )

    photo_band, photo_note = _classify_photostability(qm["engine"], qm["gap_ev"])
    min_q = round(min(qm["charges"]), 3)
    max_q = round(max(qm["charges"]), 3)
    disp_name = (name or "").strip() or canonical

    lead_fm = heavy_mol.GetAtomWithIdx(top_fm[0]) if top_fm else None
    lead_fp = heavy_mol.GetAtomWithIdx(top_fp[0]) if top_fp else None
    plain_summary = (
        f"Computed real 3D electron map for {disp_name} ({qm['engine']}). "
        f"Dipole moment is {qm['dipole_debye']:.2f} D and UV stability is rated '{photo_band}'. "
        + (
            f"CYP450 / oxidative attack favors #{top_fm[0] + 1}{lead_fm.GetSymbol()} while chemical hydrolysis favors #{top_fp[0] + 1}{lead_fp.GetSymbol()}."
            if lead_fm and lead_fp
            else ""
        )
    )
    max_fm = qm["f_minus"][top_fm[0]] if top_fm else 0.0
    max_fp = qm["f_plus"][top_fp[0]] if top_fp else 0.0
    chemist_summary = (
        f"{qm['engine']} ({'ALPB water' if clean_solv == 'water' else 'gas'}): "
        f"HOMO {qm['homo_ev']:.2f} eV, LUMO {qm['lumo_ev']:.2f} eV, ΔE = {qm['gap_ev']:.2f} eV ({photo_band}); "
        f"|μ| = {qm['dipole_debye']:.2f} D, q_ESP ∈ [{min_q:+.2f}, {max_q:+.2f}] e; "
        f"max f⁻={max_fm:.3f} (#{top_fm[0]+1 if top_fm else 1}), "
        f"max f⁺={max_fp:.3f} (#{top_fp[0]+1 if top_fp else 1})."
    )

    payload = {
        "canonical_smiles": canonical,
        "name": disp_name,
        "solvent": clean_solv,
        "net_charge": net_charge,
        "engine": qm["engine"],
        "engine_label": qm["engine_label"],
        "homo_ev": qm["homo_ev"],
        "lumo_ev": qm["lumo_ev"],
        "gap_ev": qm["gap_ev"],
        "dipole_debye": qm["dipole_debye"],
        "dipole_vector": qm["dipole_vector"],
        "total_energy_eh": qm["total_energy_eh"],
        "solvation_kcal_mol": qm["solvation_kcal_mol"],
        "min_charge_e": min_q,
        "max_charge_e": max_q,
        "photostability_band": photo_band,
        "photostability_note": photo_note,
        "molblock_3d": Chem.MolToMolBlock(mol_h),
        "reactivity_svg": reactivity_svg,
        "atoms": atoms_out,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
    }
    save_cache(conn, cache_key, payload)
    return payload
