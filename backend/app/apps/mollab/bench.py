"""Bench & Equilibria Lab engine: pH 0-14 titration & microspecies, CSV calibration (LOD/LOQ),
nonlinear kinetics / 4PL IC50 / Arrhenius fitting, and MW-aware stock & buffer recipes.
"""

from __future__ import annotations

import csv
import io
import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors
from scipy import stats as scipy_stats
from scipy.optimize import curve_fit

from .chem import compute_esol, render_svg, standardize_smiles

# Ordered ionizable SMARTS: atom index 0 MUST be the ionizable heteroatom (O, N, or S)
_TITRATION_ACID_SMARTS: List[Tuple[str, float, str]] = [
    ("Sulfonic acid (-SO3H)", 1.5, "[OX2H1][SX4](=O)(=O)"),
    ("Phosphonic acid (-PO3H2)", 2.2, "[OX2H1][PX4](=O)"),
    ("Carboxylic acid (-COOH)", 4.2, "[OX2H1][CX3](=O)"),
    ("Acylsulfonamide", 4.8, "[NX3H1]([SX4](=O)=O)[CX3]=O"),
    ("Tetrazole NH", 4.9, "[nX3H1]1nnnc1"),
    ("Enol / β-dicarbonyl", 5.5, "[OX2H1][CX3]=[CX3][CX3]=O"),
    ("Thiol (-SH)", 8.5, "[SX2H1][#6]"),
    ("Sulfonamide (-SO2NH2)", 9.6, "[NX3H1,NX3H2][SX4](=O)(=O)"),
    ("Imide NH", 9.5, "[NX3H1]([CX3]=O)[CX3]=O"),
    ("Phenol (-ArOH)", 9.9, "[OX2H1]c1ccccc1"),
]

_TITRATION_BASE_SMARTS: List[Tuple[str, float, str]] = [
    ("Guanidine N", 12.4, "[NX2;!$(NC=O)]=[CX3]([NX3])[NX3]"),
    ("Amidine N", 11.2, "[NX2;!$(NC=O)]=[CX3]([#6])[NX3]"),
    ("Aliphatic primary amine", 10.3, "[NX3H2;!$(NC=O);!$(NS=O)][CX4]"),
    ("Aliphatic secondary amine", 10.2, "[NX3H1;!$(NC=O);!$(NS=O);!$(N[a])]([CX4])[CX4]"),
    ("Aliphatic tertiary amine", 9.5, "[NX3H0;!$(NC=O);!$(NS=O);!$(N[a]);!$(N=[N,C,S])]([CX4])([CX4])[CX4]"),
    ("Cyclic amine (piperidine/piperazine)", 8.9, "[NX3;H1,H0;r6;!$(NC=O);!$(NS=O);!$(N[a])]"),
    ("Imidazole / Histidine ring N", 6.5, "[nX2r5]:c:[nH]"),
    ("Pyridine / Quinoline N", 5.2, "[nX2;r6;+0]"),
    ("Aniline N", 4.6, "[NX3H2,NX3H1;!$(NC=O);!$(NS=O)][a]"),
]

_COMPILED_ACIDS = [(lbl, pka, Chem.MolFromSmarts(sma)) for lbl, pka, sma in _TITRATION_ACID_SMARTS]
_COMPILED_BASES = [(lbl, pka, Chem.MolFromSmarts(sma)) for lbl, pka, sma in _TITRATION_BASE_SMARTS]

_R_KJ_MOL_K = 8.314462618e-3  # kJ / (mol * K)

_PH_COMPARTMENTS = [
    {"id": "stomach", "label": "Gastric Fluid", "ph": 1.5},
    {"id": "soil", "label": "Rhizosphere / Soil", "ph": 5.5},
    {"id": "intestine", "label": "Small Intestine", "ph": 6.8},
    {"id": "blood", "label": "Blood / Cytosol", "ph": 7.4},
    {"id": "phloem", "label": "Plant Phloem Sap", "ph": 8.0},
]

_BUFFER_SYSTEMS: Dict[str, Dict[str, Any]] = {
    "acetate": {
        "id": "acetate",
        "name": "Sodium Acetate / Acetic Acid",
        "pka": 4.76,
        "recommended_range": [3.8, 5.8],
        "acid_name": "Acetic acid (glacial, CH3COOH)",
        "acid_mw": 60.052,
        "base_name": "Sodium acetate anhydrous (CH3COONa)",
        "base_mw": 82.034,
        "notes": "Standard acidic extraction and enzymatic assays (pH 3.8–5.8).",
    },
    "citrate": {
        "id": "citrate",
        "name": "Citric Acid / Sodium Citrate (pKa2)",
        "pka": 4.76,
        "recommended_range": [3.0, 6.2],
        "acid_name": "Citric acid anhydrous (C6H8O7)",
        "acid_mw": 192.124,
        "base_name": "Trisodium citrate dihydrate (Na3C6H5O7·2H2O)",
        "base_mw": 294.10,
        "notes": "Polyprotic carboxylate buffer covering pH 3.0–6.2; mode uses central pKa2 (4.76).",
    },
    "mes": {
        "id": "mes",
        "name": "MES (2-(N-morpholino)ethanesulfonic acid)",
        "pka": 6.15,
        "recommended_range": [5.5, 6.7],
        "acid_name": "MES free acid hydrate",
        "acid_mw": 195.24,
        "base_name": "MES sodium salt",
        "base_mw": 217.22,
        "notes": "Good's zwitterionic buffer ideal for plant growth media & lysosomal assays.",
    },
    "phosphate": {
        "id": "phosphate",
        "name": "Sodium Phosphate (NaH2PO4 / Na2HPO4)",
        "pka": 7.20,
        "recommended_range": [6.2, 8.2],
        "acid_name": "Sodium phosphate monobasic anhydrous (NaH2PO4)",
        "acid_mw": 119.98,
        "base_name": "Sodium phosphate dibasic anhydrous (Na2HPO4)",
        "base_mw": 141.96,
        "notes": "Classic physiological & HPLC mobile-phase buffer (pKa2 = 7.20 at 25 °C).",
    },
    "mops": {
        "id": "mops",
        "name": "MOPS (3-(N-morpholino)propanesulfonic acid)",
        "pka": 7.20,
        "recommended_range": [6.5, 7.9],
        "acid_name": "MOPS free acid",
        "acid_mw": 209.26,
        "base_name": "MOPS sodium salt",
        "base_mw": 231.25,
        "notes": "Non-coordinating zwitterionic buffer suitable for metal-dependent enzymes.",
    },
    "hepes": {
        "id": "hepes",
        "name": "HEPES (4-(2-hydroxyethyl)piperazine-1-ethanesulfonic acid)",
        "pka": 7.55,
        "recommended_range": [6.8, 8.2],
        "acid_name": "HEPES free acid",
        "acid_mw": 238.30,
        "base_name": "HEPES sodium salt",
        "base_mw": 260.29,
        "notes": "Gold-standard cell culture & biochemical assay buffer at pH 7.4.",
    },
    "tris": {
        "id": "tris",
        "name": "Tris-HCl / Tris Base",
        "pka": 8.07,
        "recommended_range": [7.1, 9.0],
        "acid_name": "Tris hydrochloride (Tris-HCl)",
        "acid_mw": 157.60,
        "base_name": "Tris base (Trizma)",
        "base_mw": 121.14,
        "notes": "Note: Tris pKa depends strongly on temperature (-0.028 pH/°C).",
    },
    "carbonate": {
        "id": "carbonate",
        "name": "Sodium Bicarbonate / Carbonate",
        "pka": 10.33,
        "recommended_range": [9.2, 10.8],
        "acid_name": "Sodium bicarbonate (NaHCO3)",
        "acid_mw": 84.01,
        "base_name": "Sodium carbonate anhydrous (Na2CO3)",
        "base_mw": 105.99,
        "notes": "High-pH alkaline coupling & ELISA coating buffer.",
    },
}

BENCH_PRESETS: Dict[str, Any] = {
    "titration": [
        {
            "id": "ciprofloxacin",
            "name": "Ciprofloxacin",
            "smiles": "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",
            "note": "Zwitterionic fluoroquinolone (carboxylic acid + secondary piperazine NH)",
            "default_pka_overrides": [6.1, 8.7],
        },
        {
            "id": "salicylic_acid",
            "name": "Salicylic Acid",
            "smiles": "O=C(O)c1ccccc1O",
            "note": "Acidic COOH + high-pKa phenolic OH",
        },
        {
            "id": "lidocaine",
            "name": "Lidocaine",
            "smiles": "CCN(CC)CC(=O)Nc1c(C)cccc1C",
            "note": "Monobasic tertiary amine anesthetic",
            "default_pka_overrides": [7.9],
        },
        {
            "id": "glyphosate",
            "name": "Glyphosate",
            "smiles": "O=C(O)CNCP(=O)(O)O",
            "note": "Multiprotic zwitterionic phosphonate herbicide (4 ionizations)",
        },
        {
            "id": "ibuprofen",
            "name": "Ibuprofen",
            "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            "note": "Classic weakly acidic propionic NSAID",
        },
        {
            "id": "histidine",
            "name": "L-Histidine",
            "smiles": "O=C(O)[C@@H](N)Cc1c[nH]cn1",
            "note": "Triprotic amino acid: COOH + imidazole + α-amine",
        },
    ],
    "calibration": [
        {
            "id": "uv_caffeine",
            "name": "HPLC-UV Caffeine Standards (273 nm)",
            "conc_unit": "µM",
            "signal_unit": "mAU·s",
            "weighting": "none",
            "unknown_signals": [38.4, 215.0, 4.1],
            "csv_text": (
                "conc,signal,sample\n"
                "0,0.4,Blank-1\n"
                "0,0.6,Blank-2\n"
                "0,0.5,Blank-3\n"
                "5,12.8,Std-5uM\n"
                "10,25.2,Std-10uM\n"
                "25,63.1,Std-25uM\n"
                "50,126.4,Std-50uM\n"
                "100,251.9,Std-100uM\n"
                "200,502.5,Std-200uM"
            ),
        },
        {
            "id": "lcms_glyphosate",
            "name": "LC-MS/MS Glyphosate Residue (1/x² Weighted)",
            "conc_unit": "ng/mL",
            "signal_unit": "Peak Area Ratio",
            "weighting": "1/x2",
            "unknown_signals": [0.42, 3.85],
            "csv_text": (
                "conc,signal,sample\n"
                "0,0.002,Matrix Blank 1\n"
                "0,0.004,Matrix Blank 2\n"
                "0,0.003,Matrix Blank 3\n"
                "0.5,0.064,Cal-0.5\n"
                "1,0.129,Cal-1\n"
                "5,0.640,Cal-5\n"
                "20,2.58,Cal-20\n"
                "100,12.95,Cal-100"
            ),
        },
        {
            "id": "hplc_aspirin",
            "name": "HPLC Aspirin Assay Linearity",
            "conc_unit": "µg/mL",
            "signal_unit": "mAU",
            "weighting": "1/x",
            "unknown_signals": [48.2, 132.7],
            "csv_text": (
                "conc,signal,sample\n"
                "0,0.2,Blank\n"
                "1,4.3,Cal-1\n"
                "2.5,10.8,Cal-2.5\n"
                "10,42.5,Cal-10\n"
                "25,106.4,Cal-25\n"
                "50,213.1,Cal-50"
            ),
        },
    ],
    "kinetics": [
        {
            "id": "ic50_als_herbicide",
            "name": "ALS Enzyme Inhibition (Chlorsulfuron 4PL IC50)",
            "model_type": "ic50_4pl",
            "x_unit": "nM",
            "y_unit": "% Activity",
            "compound_hint": "Chlorsulfuron",
            "csv_text": (
                "conc,response\n"
                "0.1,99.1\n"
                "0.3,97.4\n"
                "1.0,93.2\n"
                "3.0,81.5\n"
                "10.0,58.0\n"
                "30.0,31.2\n"
                "100.0,14.8\n"
                "300.0,7.1\n"
                "1000.0,4.8"
            ),
        },
        {
            "id": "mm_cyp3a4",
            "name": "CYP3A4 Midazolam 1'-Hydroxylation (Michaelis-Menten)",
            "model_type": "michaelis_menten",
            "x_unit": "µM",
            "y_unit": "pmol/min/mg",
            "compound_hint": "Midazolam Substrate",
            "csv_text": (
                "substrate,velocity\n"
                "0.5,41.0\n"
                "1.0,75.2\n"
                "2.5,146.5\n"
                "5.0,218.0\n"
                "10.0,289.4\n"
                "25.0,355.0\n"
                "50.0,384.2\n"
                "100.0,401.5"
            ),
        },
        {
            "id": "arrhenius_ester",
            "name": "Aspirin Ester Hydrolysis Stability (Arrhenius)",
            "model_type": "arrhenius",
            "x_unit": "°C",
            "y_unit": "min⁻¹",
            "compound_hint": "Aspirin",
            "csv_text": (
                "temp_c,k\n"
                "25,0.00120\n"
                "35,0.00338\n"
                "45,0.00895\n"
                "55,0.02210\n"
                "65,0.05180\n"
                "75,0.11650"
            ),
        },
    ],
    "buffers": [
        {
            "id": b["id"],
            "name": b["name"],
            "pka": b["pka"],
            "recommended_range": b["recommended_range"],
            "acid_name": b["acid_name"],
            "acid_mw": b["acid_mw"],
            "base_name": b["base_name"],
            "base_mw": b["base_mw"],
            "notes": b["notes"],
        }
        for b in _BUFFER_SYSTEMS.values()
    ],
}


def _detect_ionizable_sites(mol: Chem.Mol) -> List[Dict[str, Any]]:
    sites: List[Dict[str, Any]] = []
    seen_atoms: set[int] = set()
    phosphorus_count_by_center: Dict[int, int] = {}

    for label, pka, pat in _COMPILED_ACIDS:
        if pat is None:
            continue
        for match in mol.GetSubstructMatches(pat):
            atom_idx = int(match[0])
            if atom_idx in seen_atoms:
                continue
            seen_atoms.add(atom_idx)
            eff_pka = pka
            eff_label = label
            if "Phosphonic" in label and len(match) >= 2:
                p_idx = int(match[1])
                cnt = phosphorus_count_by_center.get(p_idx, 0) + 1
                phosphorus_count_by_center[p_idx] = cnt
                if cnt >= 2:
                    eff_pka = 6.7
                    eff_label = "Phosphonic acid (2nd -PO3H⁻)"
            atom = mol.GetAtomWithIdx(atom_idx)
            sites.append(
                {
                    "atom_idx": atom_idx,
                    "symbol": atom.GetSymbol(),
                    "kind": "acid",
                    "label": eff_label,
                    "pka": float(eff_pka),
                }
            )

    for label, pka, pat in _COMPILED_BASES:
        if pat is None:
            continue
        for match in mol.GetSubstructMatches(pat):
            atom_idx = int(match[0])
            if atom_idx in seen_atoms:
                continue
            seen_atoms.add(atom_idx)
            atom = mol.GetAtomWithIdx(atom_idx)
            sites.append(
                {
                    "atom_idx": atom_idx,
                    "symbol": atom.GetSymbol(),
                    "kind": "base",
                    "label": label,
                    "pka": float(pka),
                }
            )

    # Sort acidic-to-basic (ascending pKa) and cap at 4 ionizable centers
    sites.sort(key=lambda s: (s["pka"], s["atom_idx"]))
    return sites[:4]


def _build_microspecies_mol(
    base_mol: Chem.Mol,
    sites: List[Dict[str, Any]],
    deprotonated_count: int,
) -> Tuple[Chem.Mol, str, int, List[int], Dict[int, Tuple[float, float, float]]]:
    """Construct the protonation state with the lowest `deprotonated_count` pKa sites deprotonated."""
    rw = Chem.RWMol(base_mol)
    net_charge = 0
    highlight_atoms: List[int] = []
    highlight_colors: Dict[int, Tuple[float, float, float]] = {}

    for idx, site in enumerate(sites):
        atom_idx = int(site["atom_idx"])
        kind = site["kind"]
        atom = rw.GetAtomWithIdx(atom_idx)
        base_h = int(atom.GetTotalNumHs())
        is_deprotonated = idx < deprotonated_count

        if kind == "base":
            if not is_deprotonated:
                # Protonated conjugate acid (+1)
                try:
                    atom.SetFormalCharge(1)
                    atom.SetNumExplicitHs(base_h + 1)
                    atom.SetNoImplicit(True)
                    net_charge += 1
                    highlight_atoms.append(atom_idx)
                    highlight_colors[atom_idx] = (0.22, 0.74, 0.97)  # sky blue cation
                except Exception:
                    pass
        else:
            if is_deprotonated:
                # Deprotonated conjugate base (-1)
                try:
                    atom.SetFormalCharge(-1)
                    atom.SetNumExplicitHs(max(0, base_h - 1))
                    atom.SetNoImplicit(True)
                    net_charge -= 1
                    highlight_atoms.append(atom_idx)
                    highlight_colors[atom_idx] = (0.98, 0.45, 0.35)  # coral anion
                except Exception:
                    pass

    out_mol = rw.GetMol()
    try:
        out_mol.UpdatePropertyCache(strict=False)
        Chem.SanitizeMol(out_mol)
        smi = Chem.MolToSmiles(out_mol, isomericSmiles=True, canonical=True)
    except Exception:
        out_mol = Chem.Mol(base_mol)
        smi = Chem.MolToSmiles(out_mol, isomericSmiles=True, canonical=True)
    return out_mol, smi, net_charge, highlight_atoms, highlight_colors


def _species_name(charge: int, n_pos: int, n_neg: int) -> str:
    if charge == 0:
        if n_pos > 0 and n_neg > 0:
            return "Zwitterion (0)"
        return "Neutral (0)"
    if charge > 0:
        return f"Cation (+{charge})" if charge == 1 else f"Polycation (+{charge})"
    return f"Anion ({charge})" if charge == -1 else f"Polyanion ({charge})"


def _speciation_at_ph(ph: float, pkas: List[float]) -> List[float]:
    if not pkas:
        return [1.0]
    cum = 0.0
    logs = [0.0]
    for pka in pkas:
        cum += float(pka)
        logs.append((len(logs)) * ph - cum)
    m = max(logs)
    weights = [10.0 ** (lw - m) for lw in logs]
    tot = sum(weights) or 1.0
    return [w / tot for w in weights]


def compute_ph_titration(
    smiles: str,
    name: str = "",
    target_ph: float = 7.4,
    override_pka: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Compute Henderson-Hasselbalch speciation (pH 0-14), microspecies structures, LogD(pH), and S(pH)."""
    target_ph_clamped = max(0.0, min(14.0, float(target_ph)))
    mol, canon, _ik, formula = standardize_smiles(smiles)
    display_name = (name or "").strip() or formula
    mw = round(float(Descriptors.MolWt(mol)), 2)
    clogp = round(float(Chem.Crippen.MolLogP(mol)), 2)
    rotb = int(rdMolDescriptors.CalcNumRotatableBonds(mol))
    esol = compute_esol(mol, mw, clogp, rotb)
    s0_mg_ml = float(esol.get("mg_per_ml") or 0.05)

    sites = _detect_ionizable_sites(mol)
    if override_pka:
        clean_ovr = [float(x) for x in override_pka if x is not None and not math.isnan(float(x))]
        for i in range(min(len(sites), len(clean_ovr))):
            sites[i]["pka"] = round(max(0.0, min(14.0, clean_ovr[i])), 2)
            sites[i]["overridden"] = True
        sites.sort(key=lambda s: (s["pka"], s["atom_idx"]))

    pkas = [float(s["pka"]) for s in sites]
    species_list: List[Dict[str, Any]] = []
    n_states = len(sites) + 1
    for k in range(n_states):
        sp_mol, sp_smi, net_charge, hl_atoms, hl_colors = _build_microspecies_mol(mol, sites, k)
        n_pos = sum(1 for i, s in enumerate(sites) if s["kind"] == "base" and i >= k)
        n_neg = sum(1 for i, s in enumerate(sites) if s["kind"] == "acid" and i < k)
        sp_label = _species_name(net_charge, n_pos, n_neg)
        svg = render_svg(
            sp_mol,
            highlight_atoms=hl_atoms,
            highlight_atom_colors=hl_colors,
            width=260,
            height=170,
        )
        species_list.append(
            {
                "index": k,
                "key": f"H{n_states - 1 - k}L" if n_states > 1 else "L",
                "label": sp_label,
                "charge": int(net_charge),
                "is_zwitterion": bool(net_charge == 0 and n_pos > 0 and n_neg > 0),
                "canonical_smiles": sp_smi,
                "formula": rdMolDescriptors.CalcMolFormula(sp_mol),
                "svg": svg,
            }
        )

    neutral_like_idx = [sp["index"] for sp in species_list if sp["charge"] == 0]
    curve: List[Dict[str, Any]] = []
    for step in range(57):  # 0.00 to 14.00 in 0.25 pH units
        ph = round(step * 0.25, 2)
        fracs = _speciation_at_ph(ph, pkas)
        net_q = sum(fracs[i] * species_list[i]["charge"] for i in range(n_states))
        f_neutral = sum(fracs[i] for i in neutral_like_idx) if neutral_like_idx else (1.0 if not pkas else max(1e-4, 1.0 - min(0.9999, abs(net_q))))
        f_neutral_eff = max(1e-4, f_neutral) if neutral_like_idx else 1e-4
        logd = round(clogp + math.log10(f_neutral_eff), 2)
        sol_factor = min(10000.0, 1.0 / f_neutral_eff) if pkas else 1.0
        row: Dict[str, Any] = {
            "ph": ph,
            "net_charge": round(net_q, 3),
            "logd": logd,
            "sol_factor": round(sol_factor, 2),
            "sol_mg_ml": round(s0_mg_ml * sol_factor, 4),
        }
        for i in range(n_states):
            row[f"s{i}"] = round(fracs[i] * 100.0, 1)
        curve.append(row)

    target_fracs = _speciation_at_ph(target_ph_clamped, pkas)
    target_net_q = round(sum(target_fracs[i] * species_list[i]["charge"] for i in range(n_states)), 3)
    target_f_neu = sum(target_fracs[i] for i in neutral_like_idx) if neutral_like_idx else 1e-4
    target_f_neu_eff = max(1e-4, target_f_neu) if neutral_like_idx else 1e-4
    target_logd = round(clogp + math.log10(target_f_neu_eff), 2)
    target_sol_factor = round(min(10000.0, 1.0 / target_f_neu_eff) if pkas else 1.0, 2)
    dominant_idx = int(max(range(n_states), key=lambda i: target_fracs[i]))

    for i, sp in enumerate(species_list):
        sp["fraction_at_target_pct"] = round(target_fracs[i] * 100.0, 1)
        sp["is_dominant_at_target"] = i == dominant_idx

    # Isoelectric point (pI) if an uncharged or zwitterionic macro-state sits between two ionizations
    isoelectric_pi: Optional[float] = None
    for idx in neutral_like_idx:
        if 0 < idx < len(pkas):
            isoelectric_pi = round(0.5 * (pkas[idx - 1] + pkas[idx]), 2)
            break

    compartments: List[Dict[str, Any]] = []
    for comp in _PH_COMPARTMENTS:
        c_fracs = _speciation_at_ph(comp["ph"], pkas)
        dom_i = int(max(range(n_states), key=lambda i: c_fracs[i]))
        c_q = round(sum(c_fracs[i] * species_list[i]["charge"] for i in range(n_states)), 2)
        compartments.append(
            {
                "id": comp["id"],
                "label": comp["label"],
                "ph": comp["ph"],
                "dominant_label": species_list[dom_i]["label"],
                "dominant_pct": round(c_fracs[dom_i] * 100.0, 1),
                "net_charge": c_q,
            }
        )

    dom_sp = species_list[dominant_idx]
    if not sites:
        plain = (
            f"{display_name} has no strongly ionizable acid/base groups detected between pH 0 and 14, "
            f"so it stays neutral (charge 0, LogD {target_logd}) across stomach, soil, blood, and plant sap."
        )
    else:
        pka_str = ", ".join(f"{s['pka']} ({s['label'].split('(')[0].strip()})" for s in sites)
        plain = (
            f"At pH {target_ph_clamped:.2f}, {display_name} is {dom_sp['fraction_at_target_pct']:.1f}% "
            f"in its {dom_sp['label']} state (net charge {target_net_q:+.2f}), lowering effective lipophilicity "
            f"from cLogP {clogp} to LogD {target_logd} and boosting aqueous solubility ~{target_sol_factor:.1f}x."
        )
    chemist = (
        f"Sites ({len(sites)}): {pka_str if sites else 'none'}. Dominant macrostate H{n_states - 1 - dominant_idx}L "
        f"({dom_sp['label']}, {dom_sp['fraction_at_target_pct']:.1f}%) at pH {target_ph_clamped:.2f}"
        + (f"; pI = {isoelectric_pi}" if isoelectric_pi is not None else "")
        + f"; ESOL S0={s0_mg_ml:.3g} mg/mL -> S(pH)≈{round(s0_mg_ml * target_sol_factor, 4)} mg/mL."
    )

    return {
        "name": display_name,
        "canonical_smiles": canon,
        "formula": formula,
        "mw": mw,
        "clogp": clogp,
        "esol_s0_mg_ml": round(s0_mg_ml, 4),
        "target_ph": target_ph_clamped,
        "target_summary": {
            "dominant_index": dominant_idx,
            "dominant_label": dom_sp["label"],
            "dominant_pct": dom_sp["fraction_at_target_pct"],
            "net_charge": target_net_q,
            "logd": target_logd,
            "sol_factor": target_sol_factor,
            "sol_mg_ml": round(s0_mg_ml * target_sol_factor, 4),
        },
        "isoelectric_pi": isoelectric_pi,
        "sites": sites,
        "species": species_list,
        "curve": curve,
        "compartments": compartments,
        "plain_english": plain,
        "chemist_detail": chemist,
    }


def _parse_two_col_csv(csv_text: str) -> List[Tuple[float, float, str]]:
    text = (csv_text or "").strip()
    if not text:
        raise ValueError("Provide CSV data with at least two numeric columns (x, y).")
    lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    delimiter = "\t" if any("\t" in ln for ln in lines[:3]) and not any("," in ln for ln in lines[:3]) else ","
    reader = csv.reader(io.StringIO("\n".join(lines)), delimiter=delimiter)
    rows: List[Tuple[float, float, str]] = []
    for row_idx, raw_row in enumerate(reader):
        cells = [c.strip() for c in raw_row if c is not None]
        if len(cells) < 2:
            continue
        try:
            x_val = float(cells[0])
            y_val = float(cells[1])
        except ValueError:
            if row_idx == 0:
                continue  # skip header
            raise ValueError(f"Non-numeric data at row {row_idx + 1}: {cells[:2]}")
        if not (math.isfinite(x_val) and math.isfinite(y_val)):
            raise ValueError(f"Non-finite number at row {row_idx + 1}.")
        lbl = cells[2] if len(cells) >= 3 and cells[2] else f"Pt-{len(rows) + 1}"
        rows.append((x_val, y_val, lbl))
    if len(rows) < 3:
        raise ValueError("At least 3 numeric (x, y) data points are required.")
    return rows


def fit_calibration_curve(
    csv_text: str,
    weighting: str = "none",
    conc_unit: str = "µM",
    signal_unit: str = "mAU",
    unknown_signals: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Fit weighted or unweighted linear calibration curve and compute ICH Q2(R1) LOD & LOQ."""
    w_mode = (weighting or "none").strip().lower()
    if w_mode not in {"none", "1/x", "1/x2"}:
        raise ValueError("Weighting must be 'none', '1/x', or '1/x2'.")

    rows = _parse_two_col_csv(csv_text)
    x = np.array([r[0] for r in rows], dtype=float)
    y = np.array([r[1] for r in rows], dtype=float)
    labels = [r[2] for r in rows]

    unique_x = np.unique(x)
    if len(unique_x) < 2:
        raise ValueError("Calibration requires at least 2 distinct standard concentrations.")

    pos_x = x[x > 0]
    min_pos = float(np.min(pos_x)) if len(pos_x) > 0 else 1.0
    x_denom = np.where(x > 0, x, 0.1 * min_pos)
    if w_mode == "1/x":
        w = 1.0 / x_denom
    elif w_mode == "1/x2":
        w = 1.0 / (x_denom ** 2)
    else:
        w = np.ones_like(x)
    w = w / np.mean(w)

    n = len(x)
    sw = float(np.sum(w))
    x_bar = float(np.sum(w * x) / sw)
    y_bar = float(np.sum(w * y) / sw)
    dx = x - x_bar
    sxx = float(np.sum(w * dx * dx))
    if sxx <= 0:
        raise ValueError("Zero variance in standard concentrations.")
    slope = float(np.sum(w * dx * (y - y_bar)) / sxx)
    intercept = float(y_bar - slope * x_bar)
    if abs(slope) < 1e-12:
        raise ValueError("Calibration slope is indistinguishable from zero.")

    y_hat = slope * x + intercept
    resid = y - y_hat
    dof = max(1, n - 2)
    s_yx = float(math.sqrt(float(np.sum(w * (resid ** 2))) / dof))
    ss_tot = float(np.sum(w * ((y - y_bar) ** 2)))
    ss_res = float(np.sum(w * (resid ** 2)))
    r2 = max(0.0, min(1.0, 1.0 - (ss_res / ss_tot))) if ss_tot > 0 else 1.0
    adj_r2 = max(0.0, 1.0 - (1.0 - r2) * (n - 1) / dof) if n > 2 else r2

    slope_se = s_yx / math.sqrt(sxx)
    intercept_se = s_yx * math.sqrt((1.0 / sw) + (x_bar ** 2) / sxx)

    # ICH Q2(R1) sigma: blank replicate SD if >= 3 blanks with nonzero spread, else residual s_yx
    blanks = y[np.isclose(x, 0.0, atol=1e-12)]
    blank_sd = float(np.std(blanks, ddof=1)) if len(blanks) >= 3 else 0.0
    sigma = blank_sd if blank_sd > 1e-12 else s_yx
    sigma_source = f"blank replicates (n={len(blanks)})" if blank_sd > 1e-12 else "regression residual SD (Syx)"

    lod = float(3.3 * sigma / abs(slope))
    loq = float(10.0 * sigma / abs(slope))
    x_min = float(np.min(x))
    x_max = float(np.max(x))

    # 95% t critical for pointwise confidence band
    t_crit = float(scipy_stats.t.ppf(0.975, df=dof))
    grid_x = np.linspace(x_min, x_max * 1.05 if x_max > 0 else 1.0, 40)
    curve_points: List[Dict[str, Any]] = []
    for gx in grid_x:
        gy = slope * float(gx) + intercept
        se_fit = s_yx * math.sqrt((1.0 / sw) + ((float(gx) - x_bar) ** 2) / sxx)
        margin = t_crit * se_fit
        curve_points.append(
            {
                "x": round(float(gx), 4),
                "y_fit": round(gy, 4),
                "ci_low": round(gy - margin, 4),
                "ci_high": round(gy + margin, 4),
            }
        )

    point_rows: List[Dict[str, Any]] = []
    for i in range(n):
        back_conc = (float(y[i]) - intercept) / slope
        rec_pct = round((back_conc / float(x[i])) * 100.0, 1) if float(x[i]) > 1e-9 else None
        point_rows.append(
            {
                "label": labels[i],
                "conc": round(float(x[i]), 4),
                "signal": round(float(y[i]), 4),
                "y_fit": round(float(y_hat[i]), 4),
                "residual": round(float(resid[i]), 4),
                "recovery_pct": rec_pct,
            }
        )

    unknowns_out: List[Dict[str, Any]] = []
    for idx_u, sig in enumerate(unknown_signals or []):
        if sig is None or not math.isfinite(float(sig)):
            continue
        s_val = float(sig)
        c_est = (s_val - intercept) / slope
        # Approximate standard error of inverse regression
        c_se = (s_yx / abs(slope)) * math.sqrt(1.0 + (1.0 / sw) + ((c_est - x_bar) ** 2) / sxx)
        c_ci = t_crit * c_se
        if c_est < lod:
            status = "Below LOD"
        elif c_est < loq:
            status = "Below LOQ"
        elif c_est > x_max * 1.05:
            status = "Above ULOQ"
        else:
            status = "Quantifiable (In Range)"
        unknowns_out.append(
            {
                "sample": f"Unknown-{idx_u + 1}",
                "signal": round(s_val, 4),
                "calc_conc": round(c_est, 4),
                "ci_95": round(c_ci, 4),
                "status": status,
            }
        )

    plain = (
        f"Linear fit R² = {r2:.5f} ({w_mode if w_mode != 'none' else 'unweighted'}). "
        f"Smallest reliably detectable amount (LOD) is {lod:.4g} {conc_unit}, "
        f"and lowest quantifiable concentration (LOQ) is {loq:.4g} {conc_unit} (top standard {x_max:g} {conc_unit})."
    )
    chemist = (
        f"y = {slope:.5g}·x + ({intercept:.5g}); SE(slope)={slope_se:.3g}, Syx={s_yx:.4g}, R²={r2:.5f} (adj {adj_r2:.5f}); "
        f"ICH Q2(R1) using {sigma_source}: LOD = 3.3σ/S = {lod:.4g} {conc_unit}, LOQ = 10σ/S = {loq:.4g} {conc_unit}."
    )

    return {
        "weighting": w_mode,
        "conc_unit": conc_unit,
        "signal_unit": signal_unit,
        "n_points": n,
        "slope": round(slope, 6),
        "slope_se": round(slope_se, 6),
        "intercept": round(intercept, 6),
        "intercept_se": round(intercept_se, 6),
        "r_squared": round(r2, 6),
        "adj_r_squared": round(adj_r2, 6),
        "s_yx": round(s_yx, 6),
        "sigma_source": sigma_source,
        "lod": round(lod, 5),
        "loq": round(loq, 5),
        "uloq": round(x_max, 5),
        "points": point_rows,
        "curve_points": curve_points,
        "unknowns": unknowns_out,
        "plain_english": plain,
        "chemist_detail": chemist,
    }


def _conc_to_nm(val: float, unit: str) -> Optional[float]:
    u = (unit or "").strip().lower()
    if u == "nm":
        return val
    if u in {"um", "µm"}:
        return val * 1000.0
    if u == "mm":
        return val * 1e6
    if u == "m":
        return val * 1e9
    return None


def fit_assay_kinetics(
    model_type: str,
    csv_text: str,
    x_unit: str = "",
    y_unit: str = "",
) -> Dict[str, Any]:
    """Fit 4PL dose-response IC50, Michaelis-Menten saturation, or Arrhenius stability kinetics."""
    m_type = (model_type or "").strip().lower()
    if m_type not in {"ic50_4pl", "michaelis_menten", "arrhenius"}:
        raise ValueError("model_type must be 'ic50_4pl', 'michaelis_menten', or 'arrhenius'.")

    rows = _parse_two_col_csv(csv_text)
    x_raw = np.array([r[0] for r in rows], dtype=float)
    y_raw = np.array([r[1] for r in rows], dtype=float)
    n = len(x_raw)

    if m_type == "ic50_4pl":
        eff_xu = x_unit or "nM"
        eff_yu = y_unit or "% Activity"
        mask = x_raw > 0
        if int(np.sum(mask)) < 4:
            raise ValueError("4PL IC50 fit requires at least 4 positive concentration points (x > 0).")
        x = x_raw[mask]
        y = y_raw[mask]
        idx_sort = np.argsort(x)
        x = x[idx_sort]
        y = y[idx_sort]

        def _four_pl(xv: np.ndarray, bottom: float, top: float, ic50: float, hill: float) -> np.ndarray:
            return bottom + (top - bottom) / (1.0 + np.power(np.maximum(xv, 1e-12) / max(ic50, 1e-12), hill))

        y_min, y_max = float(np.min(y)), float(np.max(y))
        span = max(1e-6, y_max - y_min)
        decreasing = float(y[0]) >= float(y[-1])
        top0 = y_max if decreasing else y_min
        bot0 = y_min if decreasing else y_max
        if not decreasing:
            top0, bot0 = y_min, y_max
        med_x = float(np.exp(np.mean(np.log(x))))
        p0 = [y_min if decreasing else y_max, y_max if decreasing else y_min, med_x, 1.0 if decreasing else -1.0]
        bounds = (
            [y_min - span, y_min - span, float(np.min(x)) * 0.01, -5.0],
            [y_max + span, y_max + span, float(np.max(x)) * 100.0, 5.0],
        )
        try:
            popt, pcov = curve_fit(_four_pl, x, y, p0=p0, bounds=bounds, method="trf", maxfev=12000)
        except Exception as exc:
            raise ValueError(f"4PL curve fit did not converge: {exc}") from exc

        bottom, top, ic50, hill = [float(v) for v in popt]
        perr = np.sqrt(np.maximum(0.0, np.diag(pcov))) if pcov is not None else np.zeros(4)
        t_crit = float(scipy_stats.t.ppf(0.975, df=max(1, len(x) - 4)))
        ic50_ci = float(t_crit * perr[2]) if math.isfinite(perr[2]) else 0.0
        y_fit = _four_pl(x, bottom, top, ic50, hill)
        ss_res = float(np.sum((y - y_fit) ** 2))
        ss_tot = float(np.sum((y - np.mean(y)) ** 2))
        r2 = max(0.0, min(1.0, 1.0 - ss_res / ss_tot)) if ss_tot > 0 else 1.0
        rmse = float(math.sqrt(ss_res / len(x)))

        ic50_nm = _conc_to_nm(ic50, eff_xu)
        pic50 = round(9.0 - math.log10(max(1e-6, ic50_nm)), 2) if ic50_nm and ic50_nm > 0 else None

        log_min, log_max = math.log10(float(np.min(x))), math.log10(float(np.max(x)))
        grid_log = np.linspace(log_min - 0.3, log_max + 0.3, 60)
        curve_pts = [
            {
                "x": round(float(10.0 ** lx), 5),
                "log_x": round(float(lx), 4),
                "y_fit": round(float(_four_pl(np.array([10.0 ** lx]), bottom, top, ic50, hill)[0]), 3),
            }
            for lx in grid_log
        ]
        pts = [
            {
                "x": round(float(x[i]), 5),
                "log_x": round(math.log10(float(x[i])), 4),
                "y": round(float(y[i]), 3),
                "y_fit": round(float(y_fit[i]), 3),
            }
            for i in range(len(x))
        ]
        warnings = []
        if r2 < 0.90:
            warnings.append(f"Low 4PL goodness-of-fit R² = {r2:.3f} (< 0.90).")
        if abs(hill) > 2.5:
            warnings.append(f"Steep Hill slope ({hill:.2f}) may indicate aggregation or tight-binding depletion.")

        plain = (
            f"Half-maximal potency (IC50 / EC50) is {ic50:.3g} {eff_xu} "
            + (f"(pIC50 = {pic50}) " if pic50 is not None else "")
            + f"with Hill slope {abs(hill):.2f} and R² = {r2:.4f}."
        )
        chemist = (
            f"4PL fit: IC50 = {ic50:.4g} ± {ic50_ci:.3g} {eff_xu} (95% CI)"
            + (f", pIC50 = {pic50}" if pic50 is not None else "")
            + f", Hill = {hill:.3f}, Top = {top:.2f}, Bottom = {bottom:.2f}, R² = {r2:.4f}, RMSE = {rmse:.3f}."
        )
        return {
            "model_type": "ic50_4pl",
            "x_unit": eff_xu,
            "y_unit": eff_yu,
            "n_points": len(x),
            "r_squared": round(r2, 5),
            "rmse": round(rmse, 4),
            "params": {
                "ic50": round(ic50, 5),
                "ic50_ci95": round(ic50_ci, 5),
                "ic50_nm": round(ic50_nm, 3) if ic50_nm is not None else None,
                "pic50": pic50,
                "hill_slope": round(hill, 3),
                "top": round(top, 3),
                "bottom": round(bottom, 3),
            },
            "secondary_label": "4PL Concentration-Response",
            "points": pts,
            "curve_points": curve_pts,
            "warnings": warnings,
            "library_writeback": {
                "ic50_nm": round(ic50_nm, 2) if ic50_nm is not None else None,
                "pic50": pic50,
                "hill_slope": round(hill, 2),
            },
            "plain_english": plain,
            "chemist_detail": chemist,
        }

    if m_type == "michaelis_menten":
        eff_xu = x_unit or "µM"
        eff_yu = y_unit or "pmol/min/mg"
        mask = (x_raw >= 0) & (y_raw >= 0)
        if int(np.sum(mask)) < 4:
            raise ValueError("Michaelis-Menten fit requires at least 4 non-negative [S], v data pairs.")
        x = x_raw[mask]
        y = y_raw[mask]
        idx_sort = np.argsort(x)
        x = x[idx_sort]
        y = y[idx_sort]

        def _mm(s: np.ndarray, vmax: float, km: float) -> np.ndarray:
            return (vmax * s) / (km + s)

        vmax0 = float(np.max(y)) * 1.15 if np.max(y) > 0 else 100.0
        km0 = float(np.median(x[x > 0])) if np.any(x > 0) else 1.0
        popt, pcov = curve_fit(
            _mm,
            x,
            y,
            p0=[vmax0, km0],
            bounds=([1e-6, 1e-6], [vmax0 * 20.0, max(float(np.max(x)) * 50.0, 1e4)]),
            method="trf",
            maxfev=10000,
        )
        vmax, km = [float(v) for v in popt]
        perr = np.sqrt(np.maximum(0.0, np.diag(pcov))) if pcov is not None else np.zeros(2)
        t_crit = float(scipy_stats.t.ppf(0.975, df=max(1, len(x) - 2)))
        vmax_ci = float(t_crit * perr[0]) if math.isfinite(perr[0]) else 0.0
        km_ci = float(t_crit * perr[1]) if math.isfinite(perr[1]) else 0.0

        y_fit = _mm(x, vmax, km)
        ss_res = float(np.sum((y - y_fit) ** 2))
        ss_tot = float(np.sum((y - np.mean(y)) ** 2))
        r2 = max(0.0, min(1.0, 1.0 - ss_res / ss_tot)) if ss_tot > 0 else 1.0
        rmse = float(math.sqrt(ss_res / len(x)))
        cat_eff = vmax / max(1e-9, km)

        grid_x = np.linspace(0.0, float(np.max(x)) * 1.08, 60)
        curve_pts = [
            {"x": round(float(gx), 4), "y_fit": round(float(_mm(np.array([gx]), vmax, km)[0]), 4)}
            for gx in grid_x
        ]
        pts = [
            {
                "x": round(float(x[i]), 4),
                "y": round(float(y[i]), 4),
                "y_fit": round(float(y_fit[i]), 4),
            }
            for i in range(len(x))
        ]
        lb_pts = [
            {
                "inv_s": round(1.0 / float(x[i]), 5),
                "inv_v": round(1.0 / float(y[i]), 5),
                "fit_inv_v": round((km / vmax) * (1.0 / float(x[i])) + (1.0 / vmax), 5),
            }
            for i in range(len(x))
            if x[i] > 1e-9 and y[i] > 1e-9
        ]
        km_um = _conc_to_nm(km, eff_xu)
        km_um_val = round(km_um / 1000.0, 3) if km_um is not None else round(km, 3)
        warnings = ["Low Michaelis-Menten R² (< 0.90)."] if r2 < 0.90 else []
        plain = (
            f"Enzyme velocity saturates near Vmax = {vmax:.2f} {eff_yu} and reaches half-speed at "
            f"Km = {km:.3g} {eff_xu} (R² = {r2:.4f})."
        )
        chemist = (
            f"Michaelis-Menten fit: Vmax = {vmax:.3g} ± {vmax_ci:.2g} {eff_yu}, Km = {km:.4g} ± {km_ci:.3g} {eff_xu}, "
            f"apparent Vmax/Km = {cat_eff:.3g}, R² = {r2:.5f}, RMSE = {rmse:.3f}."
        )
        return {
            "model_type": "michaelis_menten",
            "x_unit": eff_xu,
            "y_unit": eff_yu,
            "n_points": len(x),
            "r_squared": round(r2, 5),
            "rmse": round(rmse, 4),
            "params": {
                "vmax": round(vmax, 4),
                "vmax_ci95": round(vmax_ci, 4),
                "km": round(km, 4),
                "km_ci95": round(km_ci, 4),
                "km_um": km_um_val,
                "catalytic_efficiency": round(cat_eff, 4),
            },
            "secondary_label": "Lineweaver-Burk (1/v vs 1/[S])",
            "points": pts,
            "curve_points": curve_pts,
            "lineweaver_burk": lb_pts,
            "warnings": warnings,
            "library_writeback": {"km_um": km_um_val, "vmax": round(vmax, 3)},
            "plain_english": plain,
            "chemist_detail": chemist,
        }

    # Arrhenius stability fit: ln(k) = ln(A) - (Ea / R) * (1 / T_K)
    eff_xu = x_unit or "°C"
    eff_yu = y_unit or "min⁻¹"
    mask = x_raw > -200.0
    pos_k = y_raw > 0
    valid = mask & pos_k
    if int(np.sum(valid)) < 3:
        raise ValueError("Arrhenius fit requires at least 3 temperatures with positive rate constants (k > 0).")
    t_in = x_raw[valid]
    k_val = y_raw[valid]
    is_kelvin = "k" in eff_xu.lower() or float(np.min(t_in)) > 150.0
    temp_k = t_in if is_kelvin else (t_in + 273.15)
    temp_c = temp_k - 273.15
    idx_sort = np.argsort(temp_k)
    temp_k = temp_k[idx_sort]
    temp_c = temp_c[idx_sort]
    k_val = k_val[idx_sort]

    inv_t = 1.0 / temp_k
    ln_k = np.log(k_val)
    slope_ln, intercept_ln, r_val, _p_val, std_err = scipy_stats.linregress(inv_t, ln_k)
    ea_kj = float(-slope_ln * _R_KJ_MOL_K)
    t_crit = float(scipy_stats.t.ppf(0.975, df=max(1, len(temp_k) - 2)))
    ea_ci_kj = float(t_crit * abs(std_err) * _R_KJ_MOL_K)
    ea_kcal = ea_kj / 4.184
    pre_exp_a = float(math.exp(intercept_ln)) if intercept_ln < 100.0 else float("inf")

    ln_fit = slope_ln * inv_t + intercept_ln
    k_fit = np.exp(ln_fit)
    ss_res_ln = float(np.sum((ln_k - ln_fit) ** 2))
    ss_tot_ln = float(np.sum((ln_k - np.mean(ln_k)) ** 2))
    r2 = max(0.0, min(1.0, 1.0 - ss_res_ln / ss_tot_ln)) if ss_tot_ln > 0 else 1.0
    rmse_k = float(math.sqrt(float(np.mean((k_val - k_fit) ** 2))))

    def _k_at_temp_c(tc: float) -> float:
        return math.exp(intercept_ln + slope_ln / (tc + 273.15))

    k25 = _k_at_temp_c(25.0)
    k37 = _k_at_temp_c(37.0)
    t_half_25 = math.log(2.0) / k25 if k25 > 1e-18 else None
    t_half_37 = math.log(2.0) / k37 if k37 > 1e-18 else None

    grid_tc = np.linspace(float(np.min(temp_c)), float(np.max(temp_c)), 50)
    curve_pts = []
    for tc in grid_tc:
        tk = float(tc) + 273.15
        ln_f = float(intercept_ln + slope_ln / tk)
        curve_pts.append(
            {
                "x": round(float(tc), 2),
                "y_fit": round(math.exp(ln_f), 6),
                "inv_t_1000": round(1000.0 / tk, 4),
                "fit_ln_k": round(ln_f, 4),
            }
        )
    pts = [
        {
            "x": round(float(temp_c[i]), 2),
            "y": round(float(k_val[i]), 6),
            "y_fit": round(float(k_fit[i]), 6),
            "inv_t_1000": round(1000.0 / float(temp_k[i]), 4),
            "ln_k": round(float(ln_k[i]), 4),
            "fit_ln_k": round(float(ln_fit[i]), 4),
        }
        for i in range(len(temp_k))
    ]
    plain = (
        f"Activation barrier Ea = {ea_kj:.1f} kJ/mol ({ea_kcal:.1f} kcal/mol). "
        f"Predicted half-life at 25 °C is ~{t_half_25:.1f} ({eff_yu.replace('⁻¹', '')} units) "
        f"vs {t_half_37:.1f} at 37 °C (R² = {r2:.4f})."
        if t_half_25 and t_half_37
        else f"Activation barrier Ea = {ea_kj:.1f} kJ/mol (R² = {r2:.4f})."
    )
    chemist = (
        f"Arrhenius regression (ln k vs 1/T): Ea = {ea_kj:.2f} ± {ea_ci_kj:.2f} kJ/mol ({ea_kcal:.2f} kcal/mol), "
        f"ln(A) = {intercept_ln:.3f} (A ≈ {pre_exp_a:.3g} {eff_yu}), R²(ln k) = {r2:.5f}, k(25 °C)={k25:.3g}."
    )
    return {
        "model_type": "arrhenius",
        "x_unit": "°C",
        "y_unit": eff_yu,
        "n_points": len(temp_k),
        "r_squared": round(r2, 5),
        "rmse": round(rmse_k, 6),
        "params": {
            "ea_kj_mol": round(ea_kj, 2),
            "ea_ci95_kj_mol": round(ea_ci_kj, 2),
            "ea_kcal_mol": round(ea_kcal, 2),
            "ln_a": round(float(intercept_ln), 3),
            "k_25c": round(k25, 6),
            "t_half_25c": round(t_half_25, 2) if t_half_25 else None,
            "t_half_37c": round(t_half_37, 2) if t_half_37 else None,
        },
        "secondary_label": "Arrhenius Plot (ln k vs 1000/T [K⁻¹])",
        "points": pts,
        "curve_points": curve_pts,
        "warnings": ["Low Arrhenius linearity R² (< 0.90)."] if r2 < 0.90 else [],
        "library_writeback": None,
        "plain_english": plain,
        "chemist_detail": chemist,
    }


def _conc_to_molar(val: float, unit: str, mw: float) -> Tuple[float, str]:
    u = (unit or "").strip().lower()
    if u == "m":
        return val, "M"
    if u == "mm":
        return val * 1e-3, "mM"
    if u in {"um", "µm"}:
        return val * 1e-6, "µM"
    if u == "nm":
        return val * 1e-9, "nM"
    if u == "mg/ml":
        return (val / max(1e-6, mw)), "mg/mL"
    raise ValueError(f"Unsupported concentration unit '{unit}'. Use M, mM, µM, nM, or mg/mL.")


def _vol_to_liters(val: float, unit: str) -> float:
    u = (unit or "").strip().lower()
    if u == "l":
        return val
    if u == "ml":
        return val * 1e-3
    if u in {"ul", "µl"}:
        return val * 1e-6
    raise ValueError(f"Unsupported volume unit '{unit}'. Use L, mL, or µL.")


def compute_bench_recipe(
    mode: str = "stock",
    smiles: str = "",
    name: str = "",
    mw_g_mol: Optional[float] = None,
    target_conc: float = 10.0,
    conc_unit: str = "mM",
    target_volume: float = 1.0,
    volume_unit: str = "mL",
    purity_pct: float = 100.0,
    salt_factor: float = 1.0,
    stock_solvent: str = "DMSO",
    top_assay_conc_um: float = 100.0,
    dilution_factor: float = 3.0,
    dilution_steps: int = 8,
    well_volume_ul: float = 100.0,
    buffer_id: str = "phosphate",
    buffer_ph: float = 7.4,
    buffer_molarity_mm: float = 50.0,
    buffer_volume_ml: float = 500.0,
) -> Dict[str, Any]:
    """Compute MW-aware stock preparation + serial dilution table, OR Henderson-Hasselbalch buffer recipe."""
    m = (mode or "stock").strip().lower()
    if m == "buffer":
        buf_key = (buffer_id or "phosphate").strip().lower()
        buf = _BUFFER_SYSTEMS.get(buf_key)
        if not buf:
            raise ValueError(f"Unknown buffer system '{buffer_id}'.")
        ph = max(1.0, min(13.0, float(buffer_ph)))
        molarity_m = max(0.001, float(buffer_molarity_mm) * 1e-3)
        vol_l = max(0.001, float(buffer_volume_ml) * 1e-3)
        pka = float(buf["pka"])

        ratio = 10.0 ** (ph - pka)
        frac_base = ratio / (1.0 + ratio)
        frac_acid = 1.0 / (1.0 + ratio)
        total_moles = molarity_m * vol_l
        moles_acid = total_moles * frac_acid
        moles_base = total_moles * frac_base
        grams_acid = moles_acid * float(buf["acid_mw"])
        grams_base = moles_base * float(buf["base_mw"])

        # Van Slyke buffer capacity beta = 2.303 * C_total * alpha_HA * alpha_A- (in mM per pH unit)
        beta_mm = 2.303 * float(buffer_molarity_mm) * frac_acid * frac_base
        in_range = abs(ph - pka) <= 1.0
        warning = (
            ""
            if in_range
            else f"Target pH {ph:.2f} is outside ideal buffering window ({pka - 1.0:.2f}–{pka + 1.0:.2f}); buffering capacity is reduced."
        )
        plain = (
            f"To make {buffer_volume_ml:g} mL of {buffer_molarity_mm:g} mM {buf['name']} at pH {ph:.2f}, "
            f"dissolve {grams_acid:.4f} g of {buf['acid_name']} and {grams_base:.4f} g of {buf['base_name']} "
            f"in ~85% ultrapure water, verify on a calibrated pH meter, and dilute to {buffer_volume_ml:g} mL."
        )
        chemist = (
            f"Henderson-Hasselbalch (pKa={pka:.2f}): [Base]/[Acid] = {ratio:.4f}; "
            f"alpha_acid={frac_acid:.4f}, alpha_base={frac_base:.4f}; "
            f"n_total={total_moles * 1000:.3f} mmol -> acid={grams_acid * 1000:.2f} mg, base={grams_base * 1000:.2f} mg; "
            f"Van Slyke β = {beta_mm:.2f} mM/pH."
        )
        return {
            "mode": "buffer",
            "buffer": buf,
            "target_ph": round(ph, 2),
            "molarity_mm": float(buffer_molarity_mm),
            "volume_ml": float(buffer_volume_ml),
            "ratio_base_to_acid": round(ratio, 4),
            "frac_acid_pct": round(frac_acid * 100.0, 1),
            "frac_base_pct": round(frac_base * 100.0, 1),
            "acid_grams": round(grams_acid, 4),
            "acid_mg": round(grams_acid * 1000.0, 2),
            "base_grams": round(grams_base, 4),
            "base_mg": round(grams_base * 1000.0, 2),
            "buffer_capacity_mm": round(beta_mm, 2),
            "in_optimal_range": in_range,
            "warning": warning,
            "plain_english": plain,
            "chemist_detail": chemist,
        }

    # Stock & serial dilution mode
    canon = ""
    formula = ""
    exact_mw = None
    eff_name = (name or "").strip()
    if (smiles or "").strip():
        mol, canon, _ik, formula = standardize_smiles(smiles)
        mw = float(Descriptors.MolWt(mol))
        exact_mw = round(float(Descriptors.ExactMolWt(mol)), 4)
        if not eff_name:
            eff_name = formula
    elif mw_g_mol is not None and float(mw_g_mol) > 0:
        mw = float(mw_g_mol)
        if not eff_name:
            eff_name = f"Custom ({mw:.2f} g/mol)"
    else:
        raise ValueError("Provide a SMILES string or positive MW (g/mol).")

    eff_purity = max(1.0, min(100.0, float(purity_pct))) / 100.0
    eff_salt = max(0.1, float(salt_factor))
    effective_mw = mw * eff_salt / eff_purity

    conc_m, conc_lbl = _conc_to_molar(max(1e-12, float(target_conc)), conc_unit, mw)
    vol_l = _vol_to_liters(max(1e-9, float(target_volume)), volume_unit)
    moles = conc_m * vol_l
    mass_g = moles * effective_mw
    mass_mg = mass_g * 1000.0
    dmso_uM = conc_m * 1e6

    # Serial dilution schedule starting from top_assay_conc_um
    steps = max(2, min(12, int(dilution_steps)))
    dfac = max(1.2, float(dilution_factor))
    well_ul = max(10.0, float(well_volume_ul))
    top_um = max(0.001, float(top_assay_conc_um))
    prepare_total_ul = well_ul * (dfac / (dfac - 1.0)) * 1.15  # 15% dead volume
    transfer_ul = well_ul / (dfac - 1.0)
    top_dmso_pct = (top_um / max(1e-6, dmso_uM)) * 100.0 if (stock_solvent or "").upper() == "DMSO" else 0.0
    top_stock_spike_ul = prepare_total_ul * (top_um / max(1e-6, dmso_uM))

    serial_rows: List[Dict[str, Any]] = []
    cur_conc = top_um
    for s_idx in range(steps):
        serial_rows.append(
            {
                "step": s_idx + 1,
                "label": f"Pt-{s_idx + 1} (Top)" if s_idx == 0 else f"Pt-{s_idx + 1}",
                "conc_um": round(cur_conc, 5),
                "source": (
                    f"{round(top_stock_spike_ul, 2)} µL stock + {round(max(0.0, prepare_total_ul - top_stock_spike_ul), 2)} µL buffer"
                    if s_idx == 0
                    else f"{round(transfer_ul, 2)} µL from Pt-{s_idx} + {round(prepare_total_ul - transfer_ul, 2)} µL vehicle"
                ),
                "final_well_ul": round(well_ul, 1),
            }
        )
        cur_conc /= dfac

    warnings: List[str] = []
    if top_dmso_pct > 1.0:
        warnings.append(
            f"Top assay well carries {top_dmso_pct:.2f}% {stock_solvent} (> 1% toxicity threshold in many cell/enzyme assays)."
        )
    if mass_mg < 0.5:
        warnings.append(
            f"Calculated mass ({mass_mg:.3f} mg) is below typical analytical balance accuracy (< 0.5 mg); prepare a larger volume or intermediate stock."
        )

    plain = (
        f"Weigh {mass_mg:.3f} mg of {eff_name} and dissolve in {target_volume:g} {volume_unit} of {stock_solvent} "
        f"to prepare a {target_conc:g} {conc_lbl} stock"
        + (f" (top assay well = {top_um:g} µM, {top_dmso_pct:.2f}% {stock_solvent})." if top_dmso_pct > 0 else ".")
    )
    chemist = (
        f"MW={mw:.2f} g/mol, salt={eff_salt:.3f}, purity={eff_purity * 100:.1f}% -> effective MW={effective_mw:.2f} g/mol; "
        f"n={moles * 1000:.4g} mmol -> mass={mass_mg:.4f} mg in {vol_l * 1000:.3g} mL ({conc_m * 1000:.4g} mM)."
    )

    return {
        "mode": "stock",
        "name": eff_name,
        "canonical_smiles": canon,
        "formula": formula,
        "mw": round(mw, 2),
        "exact_mw": exact_mw,
        "effective_mw": round(effective_mw, 2),
        "purity_pct": round(eff_purity * 100.0, 1),
        "salt_factor": round(eff_salt, 3),
        "target_conc": float(target_conc),
        "conc_unit": conc_lbl,
        "target_volume": float(target_volume),
        "volume_unit": volume_unit,
        "stock_solvent": stock_solvent,
        "moles_mmol": round(moles * 1000.0, 5),
        "mass_mg": round(mass_mg, 4),
        "mass_g": round(mass_g, 6),
        "top_dmso_pct": round(top_dmso_pct, 3),
        "serial_dilutions": serial_rows,
        "warnings": warnings,
        "plain_english": plain,
        "chemist_detail": chemist,
    }
