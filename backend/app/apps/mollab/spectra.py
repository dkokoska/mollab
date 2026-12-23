"""Analytical Chemistry & Spectroscopy Engine (IR, GFN2-xTB Quantum Vibrations, MS, NMR, Mystery Lab)."""

from __future__ import annotations

import logging
import math
import re
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors

from .chem import compute_morgan_and_maccs, render_svg, standardize_smiles
from .db import load_cache, save_cache
from .opsin import resolve_iupac_via_opsin
from .quantum import find_xtb_executable

logger = logging.getLogger(__name__)

_QUANTUM_IR_CACHE_VER = "v2"
_QUANTUM_MAX_HEAVY_ATOMS = 45
_HARMONIC_SCALE_FACTOR = 0.96

_HALOGEN_COLOR_HEX: Dict[str, Tuple[float, float, float]] = {
    "cyan": (0.13, 0.83, 0.93),
    "amber": (0.96, 0.62, 0.04),
    "emerald": (0.06, 0.73, 0.51),
    "rose": (0.96, 0.25, 0.37),
}

# Exact natural isotope abundances (fraction of total element)
_ISOTOPE_TABLES: Dict[str, List[Tuple[int, float]]] = {
    # (mass_offset_from_monoisotopic, abundance)
    "C": [(0, 0.9893), (1, 0.0107)],
    "H": [(0, 0.999885), (1, 0.000115)],
    "N": [(0, 0.99632), (1, 0.00368)],
    "O": [(0, 0.99757), (1, 0.00038), (2, 0.00205)],
    "S": [(0, 0.9493), (1, 0.0076), (2, 0.0429)],
    "Cl": [(0, 0.7576), (2, 0.2424)],
    "Br": [(0, 0.5069), (2, 0.4931)],
    "F": [(0, 1.0)],
    "P": [(0, 1.0)],
    "I": [(0, 1.0)],
    "Si": [(0, 0.9222), (1, 0.0468), (2, 0.0309)],
}

# Classic functional group IR table:
# (id, smarts, wavenumber, intensity_0_100, width_cm1, band_name, vib_type, strength, plain, chemist)
_IR_RULES_RAW: List[Tuple[str, str, float, float, float, str, str, str, str, str]] = [
    (
        "oh_acid",
        "[OX2H1]C(=O)",
        3020.0,
        74.0,
        240.0,
        "Carboxylic Acid O–H Stretch",
        "O–H stretch (H-bonded dimer)",
        "Very Broad",
        "A huge, wide 'bowl-shaped' absorption from strong hydrogen bonding between carboxylic acid groups.",
        "ν(O–H) broad 2500–3300 cm⁻¹ diagnostic of dimeric R-COOH intermolecular hydrogen bonding.",
    ),
    (
        "oh_alcohol_phenol",
        "[OX2H1;!$(OC=O)]",
        3360.0,
        76.0,
        150.0,
        "Alcohol / Phenol O–H Stretch",
        "O–H stretch",
        "Strong & Broad",
        "Smooth, rounded peak near 3350 cm⁻¹ caused by hydrogen-bonded -OH groups.",
        "ν(O–H) H-bonded stretch ~3200–3550 cm⁻¹; broad FWHM reflects dynamic H-bond ensemble.",
    ),
    (
        "nh2_primary",
        "[NX3H2]",
        3380.0,
        58.0,
        55.0,
        "Primary Amine / Amide N–H2 Stretch",
        "N–H asym/sym stretch",
        "Medium (Doublet)",
        "A 'two-tooth' peak from asymmetric and symmetric stretching of the two hydrogens on -NH2.",
        "ν_asym/ν_sym(NH2) doublet around 3450 / 3350 cm⁻¹.",
    ),
    (
        "nh_secondary",
        "[NX3H1]",
        3320.0,
        55.0,
        50.0,
        "Amide / Amine N–H Stretch",
        "N–H stretch",
        "Medium",
        "Single sharp-to-medium peak showing one hydrogen attached to a nitrogen.",
        "ν(N–H) single band 3280–3450 cm⁻¹ distinguishing secondary N-H from primary NH2 doublets.",
    ),
    (
        "sp_ch",
        "[CX2H1]#[CX2]",
        3300.0,
        62.0,
        24.0,
        "Terminal Alkyne ≡C–H Stretch",
        "sp C–H stretch",
        "Strong & Sharp",
        "Noticeably sharp spike at 3300 cm⁻¹ from a stiff terminal triple-bond hydrogen.",
        "ν(≡C–H) sharp band ~3300 cm⁻¹; higher force constant than sp² or sp³ C–H.",
    ),
    (
        "sp2_ch",
        "[cH1,CX3H1,CX3H2]",
        3065.0,
        34.0,
        38.0,
        "Aromatic / Alkene =C–H Stretch",
        "sp² C–H stretch",
        "Weak–Medium",
        "Weak peaks just above 3000 cm⁻¹ indicating hydrogens on flat double-bond or aromatic carbons.",
        "ν(=C–H) 3010–3100 cm⁻¹ sitting above the 3000 cm⁻¹ sp²/sp³ demarcation line.",
    ),
    (
        "sp3_ch",
        "[CX4H3,CX4H2,CX4H1]",
        2945.0,
        56.0,
        55.0,
        "Aliphatic C–H Stretch",
        "sp³ C–H stretch",
        "Medium–Strong",
        "Cluster of peaks just below 3000 cm⁻¹ from saturated CH3/CH2/CH chains.",
        "ν(C–H) 2850–2980 cm⁻¹ (CH3/CH2 asymmetric and symmetric modes).",
    ),
    (
        "aldehyde_ch",
        "[CX3H1](=O)[#6]",
        2750.0,
        38.0,
        40.0,
        "Aldehyde C–H Fermi Doublet",
        "C–H aldehydic stretch",
        "Weak–Medium",
        "Distinct pair of twin bumps around 2720 and 2820 cm⁻¹—a classic aldehyde fingerprint.",
        "Aldehydic ν(C–H) Fermi resonance doublet (2720 / 2820 cm⁻¹).",
    ),
    (
        "nitrile",
        "[CX2]#[NX1]",
        2235.0,
        66.0,
        22.0,
        "Nitrile C≡N Stretch",
        "C≡N stretch",
        "Medium & Sharp",
        "Clean, unmistakable sharp needle in the quiet 2200–2260 cm⁻¹ window.",
        "ν(C≡N) 2215–2260 cm⁻¹; conjugated aryl nitriles shift ~15–20 cm⁻¹ lower than aliphatic.",
    ),
    (
        "alkyne_cc",
        "[CX2]#[CX2]",
        2140.0,
        36.0,
        24.0,
        "Alkyne C≡C Stretch",
        "C≡C stretch",
        "Weak–Medium",
        "Sharp peak in the 2100–2250 cm⁻¹ triple-bond region.",
        "ν(C≡C) 2100–2260 cm⁻¹ (stronger if unsymmetrically substituted).",
    ),
    (
        "ester_co",
        "[CX3](=O)[OX2][#6]",
        1740.0,
        94.0,
        26.0,
        "Ester C=O Stretch",
        "C=O carbonyl stretch",
        "Very Strong",
        "Tall, intense peak near 1740 cm⁻¹—the electronegative oxygen pulls electron density and stiffens the C=O bond.",
        "ν(C=O) ester 1735–1750 cm⁻¹ (1750–1770 cm⁻¹ for phenolic/vinyl esters like aspirin).",
    ),
    (
        "aldehyde_co",
        "[CX3H1](=O)[#6]",
        1725.0,
        92.0,
        26.0,
        "Aldehyde C=O Stretch",
        "C=O carbonyl stretch",
        "Very Strong",
        "Intense sharp peak around 1725 cm⁻¹ from the aldehyde carbonyl.",
        "ν(C=O) aldehyde ~1720–1735 cm⁻¹ (~1700 cm⁻¹ when conjugated to an aryl ring).",
    ),
    (
        "ketone_co",
        "[#6][CX3](=O)[#6]",
        1710.0,
        92.0,
        26.0,
        "Ketone C=O Stretch",
        "C=O carbonyl stretch",
        "Very Strong",
        "Deep, intense carbonyl spike near 1710 cm⁻¹ (drops closer to 1685 cm⁻¹ when conjugated to benzene).",
        "ν(C=O) ketone 1705–1720 cm⁻¹ (aromatic conjugation lowers ν to ~1685 cm⁻¹).",
    ),
    (
        "acid_co",
        "[CX3](=O)[OX2H1]",
        1705.0,
        92.0,
        30.0,
        "Carboxylic Acid C=O Stretch",
        "C=O carbonyl stretch",
        "Very Strong",
        "Intense peak around 1705 cm⁻¹ pairing with the broad O–H bowl above 2500 cm⁻¹.",
        "ν(C=O) dimeric R-COOH 1700–1720 cm⁻¹.",
    ),
    (
        "amide_co",
        "[CX3](=O)[NX3]",
        1665.0,
        90.0,
        32.0,
        "Amide I C=O Stretch",
        "C=O amide resonance stretch",
        "Very Strong",
        "Lower-frequency carbonyl peak (~1665 cm⁻¹) because nitrogen resonance gives C=O partial single-bond character.",
        "Amide I ν(C=O) 1640–1685 cm⁻¹ lowered by n(N)→π*(C=O) amide delocalization.",
    ),
    (
        "alkene_cc",
        "[CX3]=[CX3]",
        1645.0,
        45.0,
        28.0,
        "Alkene C=C Stretch",
        "C=C double-bond stretch",
        "Medium",
        "Crisp double-bond peak around 1645 cm⁻¹.",
        "ν(C=C) unconjugated ~1640–1665 cm⁻¹; drops ~25 cm⁻¹ upon conjugation.",
    ),
    (
        "aromatic_cc_1",
        "c1ccccc1",
        1600.0,
        52.0,
        26.0,
        "Aromatic Ring C=C Stretch (1600)",
        "Ring skeletal quadrant stretch",
        "Medium",
        "Sharp skeletal vibration showing a benzene or heteroaromatic ring.",
        "Aromatic quadrant ring stretch ν(C=C)_ar ~1585–1610 cm⁻¹.",
    ),
    (
        "aromatic_cc_2",
        "c1ccccc1",
        1500.0,
        56.0,
        26.0,
        "Aromatic Ring C=C Stretch (1500)",
        "Ring semicircle stretch",
        "Medium–Strong",
        "Partner ring peak near 1500 cm⁻¹ that confirms an aromatic ring alongside 1600 cm⁻¹.",
        "Aromatic semicircle breathing ν(C=C)_ar ~1480–1515 cm⁻¹.",
    ),
    (
        "nitro_asym",
        "[$([NX3](=O)=O),$([NX3+](=O)[O-])]",
        1525.0,
        84.0,
        28.0,
        "Nitro (–NO2) Asymmetric Stretch",
        "N–O asym stretch",
        "Very Strong",
        "Strong twin band pair at ~1525 and ~1350 cm⁻¹ caused by a nitro group.",
        "ν_asym(NO2) 1515–1555 cm⁻¹ (paired with ν_sym at ~1345 cm⁻¹).",
    ),
    (
        "nitro_sym",
        "[$([NX3](=O)=O),$([NX3+](=O)[O-])]",
        1350.0,
        78.0,
        28.0,
        "Nitro (–NO2) Symmetric Stretch",
        "N–O sym stretch",
        "Strong",
        "Lower partner of the nitro pair near 1350 cm⁻¹.",
        "ν_sym(NO2) 1335–1365 cm⁻¹.",
    ),
    (
        "sulfone_asym",
        "[SX4](=O)(=O)",
        1320.0,
        80.0,
        28.0,
        "Sulfone / Sulfonamide S=O Asym",
        "S=O asym stretch",
        "Strong",
        "Strong band around 1320 cm⁻¹ characteristic of SO2 sulfones or sulfonamides.",
        "ν_asym(SO2) 1300–1355 cm⁻¹ (paired with ν_sym ~1140–1165 cm⁻¹).",
    ),
    (
        "sulfone_sym",
        "[SX4](=O)(=O)",
        1150.0,
        78.0,
        26.0,
        "Sulfone / Sulfonamide S=O Sym",
        "S=O sym stretch",
        "Strong",
        "Companion SO2 symmetric stretch around 1150 cm⁻¹.",
        "ν_sym(SO2) 1140–1170 cm⁻¹.",
    ),
    (
        "co_ester_acyl",
        "[CX3](=O)[OX2]",
        1225.0,
        78.0,
        36.0,
        "Ester / Acid C–O Stretch",
        "C(=O)–O stretch",
        "Strong",
        "Strong single-bond C–O stretch in the fingerprint region pairing with the C=O peak.",
        "ν(C(=O)–O) 1180–1260 cm⁻¹ diagnostic ester/aryl carboxylate band.",
    ),
    (
        "co_ether",
        "[#6][OX2][#6,OX2H1]",
        1095.0,
        68.0,
        42.0,
        "Ether / Alcohol C–O Stretch",
        "C–O stretch",
        "Medium–Strong",
        "Broad fingerprint band around 1050–1150 cm⁻¹ from C–O single bonds.",
        "ν(C–O) alkoxy / aryl-alkyl ether asymmetric stretch (1030–1250 cm⁻¹).",
    ),
    (
        "cf_stretch",
        "[#6][F]",
        1160.0,
        74.0,
        36.0,
        "Organofluorine C–F Stretch",
        "C–F stretch",
        "Strong",
        "Very strong band around 1000–1350 cm⁻¹ from highly polar C–F bonds.",
        "ν(C–F) 1050–1350 cm⁻¹ with high dipole transition moment.",
    ),
    (
        "ccl_stretch",
        "[#6][Cl]",
        745.0,
        62.0,
        30.0,
        "Organochlorine C–Cl Stretch",
        "C–Cl stretch",
        "Medium–Strong",
        "Low-frequency peak (650–830 cm⁻¹) caused by stretching against the heavy chlorine atom.",
        "ν(C–Cl) 650–850 cm⁻¹ (higher ~820–850 cm⁻¹ for aryl chlorides vs alkyl).",
    ),
    (
        "cbr_stretch",
        "[#6][Br]",
        615.0,
        58.0,
        28.0,
        "Organobromine C–Br Stretch",
        "C–Br stretch",
        "Medium",
        "Very low-frequency stretch (520–680 cm⁻¹) due to bromine's large atomic mass.",
        "ν(C–Br) 515–680 cm⁻¹ reduced-mass shifted toward far-IR boundary.",
    ),
]

_COMPILED_IR_RULES: List[Tuple[str, Chem.Mol, float, float, float, str, str, str, str, str]] = []
for row in _IR_RULES_RAW:
    pat = Chem.MolFromSmarts(row[1])
    if pat is not None:
        _COMPILED_IR_RULES.append((row[0], pat, row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9]))


def _compute_ihd(mol: Chem.Mol) -> float:
    c_cnt = 0
    h_cnt = 0
    n_cnt = 0
    x_cnt = 0
    mol_h = Chem.AddHs(mol)
    for atom in mol_h.GetAtoms():
        sym = atom.GetSymbol()
        if sym == "C":
            c_cnt += 1
        elif sym == "H":
            h_cnt += 1
        elif sym == "N":
            n_cnt += 1
        elif sym in ("F", "Cl", "Br", "I"):
            x_cnt += 1
    return round(c_cnt - (h_cnt / 2.0) - (x_cnt / 2.0) + (n_cnt / 2.0) + 1.0, 1)


def _element_counts(mol: Chem.Mol) -> Dict[str, int]:
    mol_h = Chem.AddHs(mol)
    counts: Dict[str, int] = {}
    for atom in mol_h.GetAtoms():
        s = atom.GetSymbol()
        counts[s] = counts.get(s, 0) + 1
    return counts


def _compute_isotope_envelope(counts: Dict[str, int], monoisotopic_mass: float, max_offset: int = 5) -> List[Dict[str, Any]]:
    dist = np.zeros(max_offset + 1, dtype=np.float64)
    dist[0] = 1.0

    for elem, n in counts.items():
        if n <= 0:
            continue
        table = _ISOTOPE_TABLES.get(elem)
        if not table or len(table) <= 1:
            continue
        # Polynomial expansion (truncated to max_offset) raised via repeated squaring
        base = np.zeros(max_offset + 1, dtype=np.float64)
        for off, p in table:
            if off <= max_offset:
                base[off] += p

        # Fast exponentiation of polynomial
        res = np.zeros(max_offset + 1, dtype=np.float64)
        res[0] = 1.0
        power = n
        cur = base.copy()
        while power > 0:
            if power & 1:
                conv = np.convolve(res, cur)[: max_offset + 1]
                res = conv
            power >>= 1
            if power > 0:
                cur = np.convolve(cur, cur)[: max_offset + 1]
        dist = np.convolve(dist, res)[: max_offset + 1]

    max_p = float(np.max(dist)) if np.max(dist) > 0 else 1.0
    peaks: List[Dict[str, Any]] = []
    for off in range(max_offset + 1):
        rel = (dist[off] / max_p) * 100.0
        if rel < 0.15 and off > 2:
            continue
        mz = round(monoisotopic_mass + off * 1.00335 if off == 1 else monoisotopic_mass + off * 0.9985, 4)
        if off == 0:
            mz = round(monoisotopic_mass, 4)
        label = "M" if off == 0 else f"M+{off}"
        peaks.append({
            "offset": off,
            "label": label,
            "mz": mz,
            "relative_intensity": round(float(rel), 2),
        })
    return peaks


def _synthesize_ir_curve(bands: List[Dict[str, Any]], x_min: int = 400, x_max: int = 4000, step: int = 10) -> List[Dict[str, float]]:
    grid = np.arange(x_max, x_min - 1, -step, dtype=np.float64)
    absorb = np.zeros_like(grid)
    for b in bands:
        x0 = float(b["wavenumber_cm1"])
        amp = float(b["intensity"]) / 100.0
        gamma = max(10.0, float(b.get("width_cm1", 28.0)) * 0.5)
        absorb += amp * (gamma * gamma) / ((grid - x0) ** 2 + gamma * gamma)
    max_a = float(np.max(absorb))
    if max_a > 1.0:
        absorb = absorb / max_a
    # Include both absorbance and %Transmittance
    return [
        {
            "wavenumber": int(x),
            "absorbance": round(float(a), 4),
            "transmittance": round(float(max(2.0, 100.0 * (1.0 - 0.90 * min(1.0, a)))), 2),
        }
        for x, a in zip(grid, absorb)
    ]


def _predict_ir_bands(mol: Chem.Mol) -> Tuple[List[Dict[str, Any]], List[Dict[str, float]]]:
    bands: List[Dict[str, Any]] = []
    # Conjugated C=O adjustment
    conj_ketone = Chem.MolFromSmarts("[c][CX3](=O)[#6]")
    conj_ketone_atoms = set()
    if conj_ketone is not None:
        for m in mol.GetSubstructMatches(conj_ketone):
            conj_ketone_atoms.update(m)

    for rule_id, pat, wn, inten, width, name, vib_type, strength, plain, chem in _COMPILED_IR_RULES:
        matches = mol.GetSubstructMatches(pat)
        if not matches:
            continue
        atom_set: List[int] = sorted({idx for tup in matches for idx in tup})
        eff_wn = wn
        eff_inten = min(100.0, inten + min(8.0, max(0, len(matches) - 1) * 4.0))
        if rule_id in ("ketone_co", "aldehyde_co", "acid_co") and conj_ketone_atoms.intersection(atom_set):
            eff_wn = round(wn - 22.0, 1)
        bands.append({
            "id": rule_id,
            "band_name": name,
            "wavenumber_cm1": round(eff_wn, 1),
            "intensity": round(eff_inten, 1),
            "width_cm1": width,
            "vibration_type": vib_type,
            "strength": strength,
            "match_count": len(matches),
            "atom_indices": atom_set,
            "plain_english": plain,
            "chemist_detail": chem,
        })

    bands.sort(key=lambda b: float(b["wavenumber_cm1"]), reverse=True)
    curve = _synthesize_ir_curve(bands)
    return bands, curve


def _predict_ms_data(mol: Chem.Mol, exact_mass: float, counts: Dict[str, int]) -> Dict[str, Any]:
    adducts = {
        "pos": [
            {"label": "[M+H]+", "mz": round(exact_mass + 1.007276, 4), "note": "Standard protonated molecular ion (ESI+)"},
            {"label": "[M+NH4]+", "mz": round(exact_mass + 18.033823, 4), "note": "Ammonium adduct (common for esters/ketones/ethers)"},
            {"label": "[M+Na]+", "mz": round(exact_mass + 22.989218, 4), "note": "Sodiated adduct (nearly ubiquitous in LC-MS)"},
            {"label": "[M+K]+", "mz": round(exact_mass + 38.963158, 4), "note": "Potassiated adduct (+38.963 Da)"},
            {"label": "[2M+H]+", "mz": round(2.0 * exact_mass + 1.007276, 4), "note": "Gas-phase dimer at high concentration"},
        ],
        "neg": [
            {"label": "[M-H]-", "mz": round(exact_mass - 1.007276, 4), "note": "Deprotonated anion (ESI- for acids/phenols/sulfonamides)"},
            {"label": "[M+Cl]-", "mz": round(exact_mass + 34.969402, 4), "note": "Chloride adduct in negative mode"},
            {"label": "[M+HCOO]-", "mz": round(exact_mass + 44.998201, 4), "note": "Formate adduct (0.1% formic acid mobile phase)"},
        ],
    }

    iso_peaks = _compute_isotope_envelope(counts, exact_mass)
    n_cnt = counts.get("N", 0)
    cl_cnt = counts.get("Cl", 0)
    br_cnt = counts.get("Br", 0)
    s_cnt = counts.get("S", 0)
    nominal_mass = round(exact_mass)

    callouts: List[str] = []
    if cl_cnt > 0:
        callouts.append(
            f"{cl_cnt} Chlorine atom(s): look for a strong M+2 satellite peak ({'~3:1 ratio' if cl_cnt == 1 else '~3:2 M:M+2 envelope'}) from ³⁷Cl."
        )
    if br_cnt > 0:
        callouts.append(
            f"{br_cnt} Bromine atom(s): unmistakable ~1:1 twin M and M+2 doublet separated by 2 Da from ⁷⁹Br/⁸¹Br."
        )
    if s_cnt > 0:
        callouts.append(f"{s_cnt} Sulfur atom(s): boosts M+2 by ~4.4% per S atom (³⁴S).")
    if n_cnt > 0:
        callouts.append(
            f"Nitrogen Rule: {n_cnt} N atom(s) → nominal mass {nominal_mass} is {'ODD' if nominal_mass % 2 == 1 else 'EVEN'}."
        )
    else:
        callouts.append(f"Nitrogen Rule: 0 N atoms → even nominal mass ({nominal_mass}).")

    # Detect key EI/CID fragmentation pathways
    fragments: List[Dict[str, Any]] = [
        {
            "mz": round(exact_mass, 2),
            "relative_intensity": 65.0,
            "formula_loss": "0 (M⁺•)",
            "fragment_label": "Molecular Ion [M]⁺•",
            "atom_indices": list(range(mol.GetNumAtoms())),
            "plain_english": "Intact molecule carrying a single positive charge before breaking apart.",
            "chemist_detail": "Odd-electron radical cation M⁺• in EI-MS (compare [M+H]⁺ in ESI-MS).",
        }
    ]

    frag_rules = [
        (
            "oh_loss",
            "[OX2H1][CX4,c]",
            exact_mass - 18.0106,
            45.0,
            "-H2O (-18)",
            "[M - H2O]⁺•",
            "Loses a water molecule (-18 Da), very common for alcohols and some carboxylic acids.",
            "Dehydration neutral loss (Δm = 18.0106 Da) leaving an unsaturated fragment ion.",
        ),
        (
            "cooh_loss",
            "C(=O)[OX2H1]",
            exact_mass - 44.9977,
            72.0,
            "-COOH (-45)",
            "[M - COOH]⁺",
            "Carboxylic acid cleaves off the –COOH headgroup (-45 Da) or loses CO2 (-44 Da).",
            "α-Cleavage adjacent to carboxylic acid (-45 Da) alongside McLafferty/decarboxylation (-44 Da).",
        ),
        (
            "acetyl_loss",
            "[#6][CX3](=O)[CH3]",
            exact_mass - 15.0235,
            88.0,
            "-CH3• (-15)",
            "[M - CH3]⁺ (Acylium)",
            "Methyl ketone snaps off the methyl group (-15 Da) to leave a resonance-stabilized acylium ion.",
            "Facile α-cleavage of methyl ketone generating Ar–C≡O⁺ / R–C≡O⁺ acylium cation (Δm = 15.0235 Da).",
        ),
        (
            "ketone_co_loss",
            "[c][CX3](=O)[CH3]",
            exact_mass - 43.0184,
            95.0,
            "-COCH3• (-43)",
            "[Ar]⁺ / [M - 43]⁺",
            "Also drops the entire acetyl group (CH3–C=O, -43 Da), leaving a strong base peak at M-43 (and acetylium at m/z 43).",
            "Loss of CH3CO• radical (Δm = 43.0184 Da) producing substituted aryl cation paired with m/z 43.",
        ),
        (
            "ester_alkoxy_loss",
            "C(=O)[OX2][CH3,CH2]",
            exact_mass - 31.0184 if mol.HasSubstructMatch(Chem.MolFromSmarts("C(=O)[OX2][CH3]")) else exact_mass - 45.0340,
            74.0,
            "-OR• (-31/-45)",
            "Acylium [R–C≡O]⁺",
            "Ester drops its –OCH3 (-31 Da) or –OCH2CH3 (-45 Da) alcohol tail to form a sharp acylium peak.",
            "α-Cleavage of ester C(=O)–OR bond yielding R–C≡O⁺.",
        ),
        (
            "cl_loss",
            "[#6][Cl]",
            exact_mass - 34.9689,
            52.0,
            "-Cl• (-35)",
            "[M - Cl]⁺",
            "Cleaves off a chlorine atom (-35 Da); notice the M+2 Cl pattern disappears in this fragment!",
            "Loss of Cl• radical (Δm = 34.9689 Da); eliminates the 3:1 ³⁷Cl satellite when single Cl is lost.",
        ),
        (
            "br_loss",
            "[#6][Br]",
            exact_mass - 78.9183,
            68.0,
            "-Br• (-79)",
            "[M - Br]⁺",
            "Cleaves off bromine (-79 Da), collapsing the 1:1 bromine doublet into a single daughter peak.",
            "C–Br homolysis (Δm = 78.9183 Da); removes the characteristic ⁷⁹Br/⁸¹Br M+2 isotope signature.",
        ),
        (
            "benzyl_tropylium",
            "c1ccccc1[CH2,CH1]",
            91.0548,
            100.0,
            "C7H7+ Base",
            "Tropylium Ion (m/z 91)",
            "Classic aromatic m/z 91 landmark! A benzyl group expands into a super-stable 7-membered aromatic ring.",
            "Benzylic cleavage rearranging to the aromatic 6π tropylium cation C₇H₇⁺ (m/z 91.0548).",
        ),
        (
            "phenyl_ion",
            "c1ccccc1",
            77.0391,
            42.0,
            "C6H5+",
            "Phenyl Cation (m/z 77)",
            "Diagnostic m/z 77 peak from an unsubstituted benzene ring breaking free.",
            "Aromatic phenyl cation C₆H₅⁺ (m/z 77.0391), often accompanied by acetylene loss to m/z 51.",
        ),
        (
            "methoxy_loss",
            "c[OX2][CH3]",
            exact_mass - 15.0235,
            48.0,
            "-CH3• (-15)",
            "Quinone Methide / [M-15]⁺",
            "Anisole/aryl-ether drops a methyl (-15 Da) or CO (-28 Da) from the methoxy ring substituent.",
            "Ar–OCH₃ demethylation (Δm = 15.0235 Da) followed by CO extrusion (Δm = 28 Da).",
        ),
        (
            "ethyl_acetate_mclafferty",
            "[#6][CX3](=O)[OX2][CH2][CH3]",
            43.0184,
            100.0,
            "CH3C≡O+",
            "Acetylium Base Peak (m/z 43)",
            "Dominant m/z 43 peak from cleavage right next to the acetyl C=O group.",
            "Acylium CH₃C≡O⁺ (m/z 43.0184) base peak + McLafferty ethylene loss (-28 Da → m/z 60/61).",
        ),
    ]

    seen_mz: set[int] = {round(exact_mass)}
    for _rid, sma, mz_val, rel_i, f_loss, f_lbl, plain, chem in frag_rules:
        pat = Chem.MolFromSmarts(sma)
        if pat is None:
            continue
        matches = mol.GetSubstructMatches(pat)
        if not matches or mz_val <= 14.0:
            continue
        mz_round = round(mz_val)
        if mz_round in seen_mz:
            continue
        seen_mz.add(mz_round)
        fragments.append({
            "mz": round(float(mz_val), 2),
            "relative_intensity": rel_i,
            "formula_loss": f_loss,
            "fragment_label": f_lbl,
            "atom_indices": sorted({idx for t in matches for idx in t}),
            "plain_english": plain,
            "chemist_detail": chem,
        })

    # Add isotope envelope peaks to stick trace if Cl/Br present
    if cl_cnt > 0 or br_cnt > 0:
        for ip in iso_peaks:
            if ip["offset"] in (2,) and ip["relative_intensity"] > 20.0:
                fragments.append({
                    "mz": round(float(ip["mz"]), 2),
                    "relative_intensity": round(ip["relative_intensity"] * 0.65, 1),
                    "formula_loss": f"{ip['label']} Isotope",
                    "fragment_label": f"Molecular Ion {ip['label']} Isotope",
                    "atom_indices": list(range(mol.GetNumAtoms())),
                    "plain_english": f"{ip['label']} heavy-isotope peak generated naturally by Cl/Br isotopes.",
                    "chemist_detail": f"Isotopologue peak at {ip['mz']:.2f} ({ip['relative_intensity']:.1f}% of M).",
                })

    fragments.sort(key=lambda f: float(f["mz"]))
    return {
        "exact_mass": round(exact_mass, 4),
        "nominal_mass": nominal_mass,
        "adducts": adducts,
        "isotope_envelope": iso_peaks,
        "fragments": fragments,
        "diagnostic_callouts": callouts,
    }


def _estimate_proton_shift(mol: Chem.Mol, atom: Chem.Atom) -> Tuple[float, str, bool]:
    """Heuristic 1H chemical shift (ppm), environment label, and exchangeable flag."""
    sym = atom.GetSymbol()
    if sym == "O":
        # Carboxylic acid OH vs Phenol OH vs Alcohol OH
        for nb in atom.GetNeighbors():
            if nb.GetSymbol() == "C":
                has_co = any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() == "O" for b in nb.GetBonds())
                if has_co:
                    return 11.4, "Carboxylic Acid (–COOH)", True
                if nb.GetIsAromatic():
                    return 6.2, "Phenolic O–H", True
        return 3.8, "Alcohol O–H", True

    if sym == "N":
        for nb in atom.GetNeighbors():
            if nb.GetSymbol() == "C":
                has_co = any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() == "O" for b in nb.GetBonds())
                if has_co:
                    return 7.85, "Amide N–H", True
                if nb.GetIsAromatic():
                    return 4.3, "Aniline N–H", True
        return 2.1, "Amine N–H", True

    # Carbon-bound H
    if atom.GetIsAromatic():
        shift = 7.30
        n_ewg = 0
        n_edg = 0
        # Ortho/meta/para substituent checks (1-2 hops)
        for nb in atom.GetNeighbors():
            if not nb.GetIsAromatic():
                ns = nb.GetSymbol()
                if ns in ("N", "O"):
                    has_double = any(b.GetBondTypeAsDouble() >= 1.9 for b in nb.GetBonds())
                    if has_double:
                        n_ewg += 1
                    else:
                        n_edg += 1
                elif ns == "C" and any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() in ("O", "N") for b in nb.GetBonds()):
                    n_ewg += 1
                elif ns in ("Cl", "Br", "F"):
                    shift += 0.08
            else:
                for nb2 in nb.GetNeighbors():
                    if nb2.GetIdx() == atom.GetIdx() or nb2.GetIsAromatic():
                        continue
                    ns2 = nb2.GetSymbol()
                    if ns2 == "C" and any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb2).GetSymbol() in ("O", "N") for b in nb2.GetBonds()):
                        shift += 0.35
                    elif ns2 == "N" and any(b.GetBondTypeAsDouble() >= 1.9 for b in nb2.GetBonds()):
                        shift += 0.55
                    elif ns2 in ("O", "N"):
                        shift -= 0.35
        shift += 0.38 * n_ewg - 0.30 * n_edg
        return round(min(8.8, max(6.4, shift)), 2), "Aromatic C–H", False

    # Check carbonyl aldehyde
    if atom.GetHybridization() == Chem.HybridizationType.SP2:
        has_co = any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(atom).GetSymbol() == "O" for b in atom.GetBonds())
        if has_co:
            return 9.85, "Aldehyde (–CHO)", False
        return 5.45, "Alkene (=C–H)", False

    if atom.GetHybridization() == Chem.HybridizationType.SP:
        return 2.85, "Terminal Alkyne (≡C–H)", False

    # sp3 Carbon
    shift = 0.92 if atom.GetTotalNumHs() == 3 else (1.32 if atom.GetTotalNumHs() == 2 else 1.75)
    alpha_notes: List[str] = []
    for nb in atom.GetNeighbors():
        ns = nb.GetSymbol()
        if ns == "O":
            has_acyl = any(b.GetOtherAtom(nb).GetSymbol() == "C" and any(b2.GetBondTypeAsDouble() >= 1.9 and b2.GetOtherAtom(b.GetOtherAtom(nb)).GetSymbol() == "O" for b2 in b.GetOtherAtom(nb).GetBonds()) for b in nb.GetBonds() if b.GetOtherAtomIdx(nb.GetIdx()) != atom.GetIdx())
            shift += 2.65 if has_acyl else 2.25
            alpha_notes.append("α-O")
        elif ns == "N":
            has_amide = any(b.GetOtherAtom(nb).GetSymbol() == "C" and any(b2.GetBondTypeAsDouble() >= 1.9 and b2.GetOtherAtom(b.GetOtherAtom(nb)).GetSymbol() == "O" for b2 in b.GetOtherAtom(nb).GetBonds()) for b in nb.GetBonds() if b.GetOtherAtomIdx(nb.GetIdx()) != atom.GetIdx())
            shift += 1.85 if has_amide else 1.45
            alpha_notes.append("α-N")
        elif ns in ("Cl", "Br"):
            shift += 2.15
            alpha_notes.append(f"α-{ns}")
        elif ns == "C":
            if nb.GetIsAromatic():
                shift += 1.38
                alpha_notes.append("Benzylic")
            elif any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() == "O" for b in nb.GetBonds()):
                shift += 1.25
                alpha_notes.append("α-Carbonyl")
            elif nb.GetHybridization() == Chem.HybridizationType.SP2:
                shift += 0.90
                alpha_notes.append("Allylic")
    env = f"Aliphatic ({', '.join(alpha_notes)})" if alpha_notes else f"Aliphatic C–H{atom.GetTotalNumHs()}"
    return round(min(5.9, max(0.8, shift)), 2), env, False


def _estimate_carbon_shift(atom: Chem.Atom) -> Tuple[float, str, str]:
    n_h = atom.GetTotalNumHs()
    c_type = "Cq" if n_h == 0 else ("CH" if n_h == 1 else ("CH2" if n_h == 2 else "CH3"))
    # Carbonyls
    has_co = any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(atom).GetSymbol() == "O" for b in atom.GetBonds())
    if has_co:
        nbs = [b.GetOtherAtom(atom).GetSymbol() for b in atom.GetBonds()]
        if "O" in [x for x in nbs if x == "O"] and nbs.count("O") >= 2:
            return 171.5, c_type, "Carboxylic Acid / Ester C=O"
        if "N" in nbs:
            return 167.0, c_type, "Amide / Lactam C=O"
        if n_h == 1:
            return 194.0, c_type, "Aldehyde C=O"
        return 199.0, c_type, "Ketone C=O"

    if atom.GetIsAromatic():
        shift = 128.5
        if n_h == 0:
            shift += 6.0
        for nb in atom.GetNeighbors():
            if not nb.GetIsAromatic():
                ns = nb.GetSymbol()
                if ns == "O":
                    shift += 26.0
                elif ns == "N":
                    shift += 16.0
                elif ns == "F":
                    shift += 32.0
                elif ns == "Cl":
                    shift += 5.5
                elif ns == "Br":
                    shift -= 5.0
                elif ns == "C":
                    shift += 5.0
        return round(min(168.0, max(108.0, shift)), 1), c_type, "Aromatic Carbon"

    if atom.GetHybridization() == Chem.HybridizationType.SP2:
        return (131.0 if n_h == 1 else 124.0), c_type, "Alkene Carbon"
    if atom.GetHybridization() == Chem.HybridizationType.SP:
        if any(b.GetOtherAtom(atom).GetSymbol() == "N" and b.GetBondTypeAsDouble() >= 2.9 for b in atom.GetBonds()):
            return 117.5, c_type, "Nitrile C≡N"
        return 78.0, c_type, "Alkyne Carbon"

    shift = 15.0 if n_h == 3 else (27.0 if n_h == 2 else (36.0 if n_h == 1 else 42.0))
    for nb in atom.GetNeighbors():
        ns = nb.GetSymbol()
        if ns == "O":
            shift += 36.0
        elif ns == "N":
            shift += 24.0
        elif ns in ("Cl", "Br"):
            shift += 18.0
        elif ns == "C" and any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() == "O" for b in nb.GetBonds()):
            shift += 13.0
        elif nb.GetIsAromatic():
            shift += 8.0
    return round(min(82.0, shift), 1), c_type, f"Aliphatic {c_type}"


def _multiplicity_from_vicinal(n_vicinal: int, exchangeable: bool) -> Tuple[str, str, float]:
    if exchangeable:
        return "br s", "Broad Singlet", 0.0
    if n_vicinal == 0:
        return "s", "Singlet (0 neighbors)", 0.0
    if n_vicinal == 1:
        return "d", "Doublet (n+1 = 2)", 7.2
    if n_vicinal == 2:
        return "t", "Triplet (n+1 = 3)", 7.1
    if n_vicinal == 3:
        return "q", "Quartet (n+1 = 4)", 7.1
    if n_vicinal == 4:
        return "quin", "Quintet (n+1 = 5)", 6.8
    return "m", f"Multiplet ({n_vicinal} vicinal H)", 6.8


def _synthesize_1h_nmr_curve(signals: List[Dict[str, Any]]) -> List[Dict[str, float]]:
    grid = np.linspace(12.5, 0.0, 501)
    y = np.zeros_like(grid)
    pascal_weights = {
        "s": [1.0],
        "br s": [1.0],
        "d": [0.5, 0.5],
        "t": [0.25, 0.5, 0.25],
        "q": [0.125, 0.375, 0.375, 0.125],
        "quin": [0.0625, 0.25, 0.375, 0.25, 0.0625],
        "m": [0.1, 0.25, 0.3, 0.25, 0.1],
    }
    for sig in signals:
        center = float(sig["ppm"])
        integ = float(sig["integration_h"])
        mult = str(sig["multiplicity"])
        j_ppm = max(0.015, float(sig.get("j_hz", 7.0)) / 400.0) if mult not in ("s", "br s") else 0.0
        gamma = 0.12 if mult == "br s" else 0.025
        weights = pascal_weights.get(mult, [1.0])
        k_n = len(weights)
        for j, w in enumerate(weights):
            offset = (j - (k_n - 1) / 2.0) * j_ppm
            peak_pos = center + offset
            y += (integ * w) * (gamma * gamma) / ((grid - peak_pos) ** 2 + gamma * gamma)
    max_y = float(np.max(y))
    if max_y > 0:
        y = (y / max_y) * 100.0
    return [{"ppm": round(float(x), 3), "intensity": round(float(val), 2)} for x, val in zip(grid, y)]


def _predict_nmr_maps(mol: Chem.Mol) -> Tuple[List[Dict[str, Any]], List[Dict[str, float]], List[Dict[str, Any]]]:
    ranks = list(Chem.CanonicalRankAtoms(mol, breakTies=False))
    # Group proton-bearing heavy atoms by symmetry rank
    h_groups: Dict[int, List[int]] = {}
    c_groups: Dict[int, List[int]] = {}

    for idx, atom in enumerate(mol.GetAtoms()):
        r = ranks[idx]
        if atom.GetSymbol() == "C":
            c_groups.setdefault(r, []).append(idx)
        if atom.GetTotalNumHs() > 0:
            h_groups.setdefault(r, []).append(idx)

    h_signals: List[Dict[str, Any]] = []
    for _rank, a_idxs in h_groups.items():
        rep = mol.GetAtomWithIdx(a_idxs[0])
        total_h = sum(mol.GetAtomWithIdx(i).GetTotalNumHs() for i in a_idxs)
        ppm, env, exchangeable = _estimate_proton_shift(mol, rep)
        vicinal_h = 0
        if not exchangeable and rep.GetSymbol() == "C":
            for nb in rep.GetNeighbors():
                if nb.GetSymbol() == "C" and ranks[nb.GetIdx()] != ranks[rep.GetIdx()]:
                    vicinal_h += nb.GetTotalNumHs()
        mult, mult_label, j_hz = _multiplicity_from_vicinal(vicinal_h, exchangeable)
        h_signals.append({
            "ppm": ppm,
            "integration_h": int(total_h),
            "multiplicity": mult,
            "multiplicity_label": mult_label,
            "j_hz": j_hz,
            "environment": env,
            "atom_indices": a_idxs,
            "plain_english": f"{total_h} equivalent hydrogen(s) in a {env} spot, split into a {mult_label.lower()}.",
            "chemist_detail": f"δ {ppm:.2f} ppm ({mult}, {total_h}H, {env}; topological symmetry group size {len(a_idxs)}).",
        })
    h_signals.sort(key=lambda s: float(s["ppm"]), reverse=True)
    h_curve = _synthesize_1h_nmr_curve(h_signals)

    c_signals: List[Dict[str, Any]] = []
    for _rank, a_idxs in c_groups.items():
        rep = mol.GetAtomWithIdx(a_idxs[0])
        ppm, c_type, env = _estimate_carbon_shift(rep)
        c_signals.append({
            "ppm": ppm,
            "carbon_type": c_type,
            "count": len(a_idxs),
            "environment": env,
            "atom_indices": a_idxs,
            "plain_english": f"{len(a_idxs)} equivalent {c_type} carbon(s) ({env}).",
            "chemist_detail": f"¹³C δ {ppm:.1f} ppm ({c_type}, count={len(a_idxs)}, {env}).",
        })
    c_signals.sort(key=lambda s: float(s["ppm"]), reverse=True)
    return h_signals, h_curve, c_signals


def render_highlighted_mol_svg(smiles: str, atom_indices: Optional[List[int]] = None, color: str = "cyan") -> str:
    mol, _, _, _ = standardize_smiles(smiles)
    rgb = _HALOGEN_COLOR_HEX.get((color or "cyan").lower(), (0.13, 0.83, 0.93))
    idxs = [i for i in (atom_indices or []) if 0 <= i < mol.GetNumAtoms()]
    colors = {i: rgb for i in idxs}
    return render_svg(mol, highlight_atoms=idxs, highlight_atom_colors=colors, width=420, height=270)


def compute_analytical_bundle(smiles: str, name: str = "") -> Dict[str, Any]:
    """Compute instant IR, MS (adducts, isotopes, fragments), and 1H/13C NMR intuition map."""
    mol, canon, inchikey, formula = standardize_smiles(smiles)
    exact_mass = float(Descriptors.ExactMolWt(mol))
    mol_wt = float(Descriptors.MolWt(mol))
    ihd = _compute_ihd(mol)
    counts = _element_counts(mol)

    ir_bands, ir_curve = _predict_ir_bands(mol)
    ms_data = _predict_ms_data(mol, exact_mass, counts)
    nmr_1h, nmr_1h_curve, nmr_13c = _predict_nmr_maps(mol)
    svg = render_svg(mol, width=420, height=270)

    return {
        "name": (name or "").strip() or formula,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "formula": formula,
        "exact_mass": round(exact_mass, 4),
        "molecular_weight": round(mol_wt, 2),
        "ihd_unsaturation": ihd,
        "heavy_atom_count": mol.GetNumHeavyAtoms(),
        "element_counts": counts,
        "svg": svg,
        "ir": {
            "bands": ir_bands,
            "curve": ir_curve,
            "engine": "RDKit SMARTS + Lorentzian Synthesizer",
        },
        "ms": ms_data,
        "nmr": {
            "proton_signals": nmr_1h,
            "proton_curve": nmr_1h_curve,
            "carbon_signals": nmr_13c,
            "unique_proton_signals": len(nmr_1h),
            "unique_carbon_signals": len(nmr_13c),
        },
    }


def _describe_ir_mode(freq_cm1: float, mol_h: Chem.Mol, vecs: List[List[float]]) -> Tuple[str, str, str]:
    norms = [math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) for v in vecs]
    top_idxs = sorted(range(len(norms)), key=lambda i: norms[i], reverse=True)[:4]
    elems = [mol_h.GetAtomWithIdx(i).GetSymbol() for i in top_idxs if i < mol_h.GetNumAtoms()]

    if freq_cm1 > 3150 and "H" in elems and any(e in ("O", "N") for e in elems):
        return (
            "O–H / N–H Stretch",
            "Hydrogen bond stretching sharply on an oxygen or nitrogen atom.",
            f"High-frequency X–H stretch ({freq_cm1:.0f} cm⁻¹) dominated by polar H motion.",
        )
    if freq_cm1 > 2800 and "H" in elems:
        return (
            "C–H Stretch",
            "Fast C–H bond stretching along the molecular frame.",
            f"sp²/sp³ C–H stretching normal mode at {freq_cm1:.0f} cm⁻¹.",
        )
    if 1950 <= freq_cm1 <= 2350:
        return (
            "Triple Bond (C≡N / C≡C) Stretch",
            "Stiff triple-bond stretching in the quiet 2000–2300 cm⁻¹ window.",
            f"Triple-bond normal mode ({freq_cm1:.0f} cm⁻¹).",
        )
    if 1620 <= freq_cm1 <= 1850 and "O" in elems and "C" in elems:
        return (
            "Carbonyl C=O Stretch",
            "Strong C=O double bond pulling back and forth—usually the tallest peak in an IR spectrum.",
            f"ν(C=O) carbonyl stretching normal mode at {freq_cm1:.0f} cm⁻¹.",
        )
    if 1380 <= freq_cm1 < 1620:
        return (
            "Ring / C=C / Bending Mode",
            "In-plane ring breathing or C–H scissoring across multiple atoms.",
            f"Skeletal C=C / H-bending coupled mode ({freq_cm1:.0f} cm⁻¹).",
        )
    if freq_cm1 >= 950:
        return (
            "Fingerprint C–O / C–N / C–C Stretch",
            "Coupled single-bond stretching unique to this molecule's backbone.",
            f"Fingerprint coupled skeletal vibration ({freq_cm1:.0f} cm⁻¹).",
        )
    return (
        "Low-Freq Bend / C–Halogen / Torsion",
        "Slow out-of-plane ring wagging or heavy atom (Cl/Br) stretching.",
        f"Low-frequency bending/halogen mode ({freq_cm1:.0f} cm⁻¹).",
    )


def _parse_g98_modes(g98_text: str, n_atoms: int) -> List[Dict[str, Any]]:
    lines = g98_text.splitlines()
    modes: List[Dict[str, Any]] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.strip().startswith("Frequencies --"):
            freqs = [float(x) for x in re.findall(r"[-+]?\d+\.\d+", line)]
            n_cols = len(freqs)
            red_masses: List[float] = [1.0] * n_cols
            intensities: List[float] = [0.0] * n_cols
            vecs: List[List[List[float]]] = [[] for _ in range(n_cols)]

            j = i + 1
            while j < len(lines) and j < i + 12:
                lj = lines[j].strip()
                if lj.startswith("Red. masses"):
                    vals = [float(x) for x in re.findall(r"[-+]?\d+\.\d+", lj)]
                    if len(vals) == n_cols:
                        red_masses = vals
                elif lj.startswith("IR Inten"):
                    vals = [float(x) for x in re.findall(r"[-+]?\d+\.\d+", lj)]
                    if len(vals) == n_cols:
                        intensities = vals
                elif lj.startswith("Atom AN"):
                    k = j + 1
                    while k < len(lines) and len(vecs[0]) < n_atoms:
                        row = lines[k].strip()
                        parts = row.split()
                        if len(parts) < 2 + 3 * n_cols:
                            break
                        try:
                            for col in range(n_cols):
                                dx = float(parts[2 + 3 * col])
                                dy = float(parts[3 + 3 * col])
                                dz = float(parts[4 + 3 * col])
                                vecs[col].append([round(dx, 4), round(dy, 4), round(dz, 4)])
                        except Exception:
                            break
                        k += 1
                    j = k - 1
                    break
                j += 1

            for col in range(n_cols):
                if len(vecs[col]) == n_atoms:
                    modes.append({
                        "raw_cm1": round(freqs[col], 2),
                        "intensity_km_mol": round(intensities[col], 3),
                        "reduced_mass": round(red_masses[col], 3),
                        "vectors": vecs[col],
                    })
            i = j
        i += 1
    return modes


def get_cached_quantum_ir(conn, smiles: str) -> Optional[Dict[str, Any]]:
    try:
        _, canon, _, _ = standardize_smiles(smiles)
    except Exception:
        return None
    key = f"spec_ir:{_QUANTUM_IR_CACHE_VER}:xtb68:{canon}"
    cached = load_cache(conn, key, ttl_seconds=0)
    if isinstance(cached, dict) and cached.get("modes"):
        return {**cached, "cached": True}
    return None


def compute_quantum_ir(conn, smiles: str, force: bool = False) -> Dict[str, Any]:
    """Run GFN2-xTB --ohess geometry optimization + analytical/numerical Hessian IR modes & 3D vectors."""
    t0 = time.perf_counter()
    mol, canon, _, _ = standardize_smiles(smiles)
    n_heavy = mol.GetNumHeavyAtoms()
    if n_heavy > _QUANTUM_MAX_HEAVY_ATOMS:
        raise ValueError(
            f"GFN2-xTB Hessian IR is capped at {_QUANTUM_MAX_HEAVY_ATOMS} heavy atoms for interactive speed (this molecule has {n_heavy})."
        )

    xtb_bin = find_xtb_executable()
    if not xtb_bin:
        raise RuntimeError("GFN2-xTB binary not found. Install xtb on PATH (e.g. apt install xtb) or place the xtb binary under backend/mollab_data/bin/xtb/.")

    cache_key = f"spec_ir:{_QUANTUM_IR_CACHE_VER}:xtb68:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached, dict) and cached.get("modes"):
            return {**cached, "cached": True}

    mol_h = Chem.AddHs(mol)
    AllChem.EmbedMolecule(mol_h, AllChem.ETKDGv3())
    try:
        AllChem.MMFFOptimizeMolecule(mol_h, maxIters=200)
    except Exception:
        pass
    net_charge = Chem.GetFormalCharge(mol)
    xyz_in = Chem.MolToXYZBlock(mol_h)
    n_total = mol_h.GetNumAtoms()

    cmd = [xtb_bin, "mol.xyz", "--gfn", "2", "--ohess"]
    if net_charge != 0:
        cmd.extend(["--chrg", str(net_charge)])

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        (td_path / "mol.xyz").write_text(xyz_in, encoding="utf-8")
        proc = subprocess.run(cmd, cwd=td, capture_output=True, timeout=120)
        g98_path = td_path / "g98.out"
        opt_xyz_path = td_path / "xtbopt.xyz"
        if proc.returncode != 0 or not g98_path.exists():
            stderr_txt = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
            stdout_tail = (proc.stdout or b"").decode("utf-8", errors="replace")[-400:]
            if "optimizer.f90" in stderr_txt or "Missing comma between descriptors" in stderr_txt:
                hess_cmd = [xtb_bin, "mol.xyz", "--gfn", "2", "--hess"]
                if net_charge != 0:
                    hess_cmd.extend(["--chrg", str(net_charge)])
                proc = subprocess.run(hess_cmd, cwd=td, capture_output=True, timeout=120)
                if proc.returncode != 0 or not g98_path.exists():
                    stderr_txt = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
                    stdout_tail = (proc.stdout or b"").decode("utf-8", errors="replace")[-400:]
                    raise RuntimeError(f"GFN2-xTB --ohess failed (rc={proc.returncode}): {stderr_txt or stdout_tail}")
            else:
                raise RuntimeError(f"GFN2-xTB --ohess failed (rc={proc.returncode}): {stderr_txt or stdout_tail}")

        g98_txt = g98_path.read_text(encoding="utf-8", errors="replace")
        opt_xyz = opt_xyz_path.read_text(encoding="utf-8", errors="replace") if opt_xyz_path.exists() else xyz_in

    raw_modes = _parse_g98_modes(g98_txt, n_total)
    real_modes = [m for m in raw_modes if float(m["raw_cm1"]) > 35.0]
    if not real_modes:
        raise RuntimeError("GFN2-xTB did not produce positive vibrational normal modes.")

    max_inten = max(max(float(m["intensity_km_mol"]) for m in real_modes), 1.0)
    formatted_modes: List[Dict[str, Any]] = []
    synth_bands: List[Dict[str, Any]] = []

    for idx, m in enumerate(real_modes):
        raw_freq = float(m["raw_cm1"])
        scaled = round(raw_freq * _HARMONIC_SCALE_FACTOR, 1)
        inten_km = float(m["intensity_km_mol"])
        rel_inten = round(min(100.0, (inten_km / max_inten) * 100.0), 1)
        vecs: List[List[float]] = m["vectors"]

        # Map top displacing atoms (including H -> parent heavy atom) to 2D SVG indices
        norms = [math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) for v in vecs]
        ranked_atoms = sorted(range(len(norms)), key=lambda a_i: norms[a_i], reverse=True)
        heavy_set: List[int] = []
        for a_i in ranked_atoms[:6]:
            if a_i >= mol_h.GetNumAtoms() or norms[a_i] < 0.08:
                continue
            atom = mol_h.GetAtomWithIdx(a_i)
            if atom.GetSymbol() == "H":
                for nb in atom.GetNeighbors():
                    if nb.GetIdx() < n_heavy and nb.GetIdx() not in heavy_set:
                        heavy_set.append(nb.GetIdx())
            elif a_i < n_heavy and a_i not in heavy_set:
                heavy_set.append(a_i)

        lbl, plain, chem = _describe_ir_mode(scaled, mol_h, vecs)
        formatted_modes.append({
            "mode_index": idx + 1,
            "raw_cm1": round(raw_freq, 1),
            "scaled_cm1": scaled,
            "intensity_km_mol": round(inten_km, 2),
            "relative_intensity": rel_inten,
            "reduced_mass": m["reduced_mass"],
            "dominant_atom_indices": heavy_set[:6],
            "vectors": vecs,
            "label": lbl,
            "plain_english": plain,
            "chemist_detail": chem,
        })
        if 400.0 <= scaled <= 4000.0:
            synth_bands.append({"wavenumber_cm1": scaled, "intensity": max(2.0, rel_inten), "width_cm1": 26.0})

    # Strongest / highest modes first for easy browsing alongside spectrum
    curve = _synthesize_ir_curve(synth_bands)
    runtime_ms = int((time.perf_counter() - t0) * 1000)

    payload = {
        "canonical_smiles": canon,
        "engine_label": f"GFN2-xTB 6.8 --ohess (scale {_HARMONIC_SCALE_FACTOR})",
        "harmonic_scale_factor": _HARMONIC_SCALE_FACTOR,
        "optimized_xyz": opt_xyz,
        "mode_count": len(formatted_modes),
        "modes": formatted_modes,
        "curve": curve,
        "runtime_ms": runtime_ms,
        "cached": False,
    }
    save_cache(conn, cache_key, payload)
    return payload


SPECTRA_PRESETS: List[Dict[str, str]] = [
    {
        "name": "4-Chloroacetophenone",
        "smiles": "CC(=O)c1ccc(Cl)cc1",
        "tag": "Textbook MS + NMR",
        "highlight": "3:1 Cl isotope M/M+2 (m/z 154/156), 2 clean aromatic doublets, sharp C=O at 1688 cm⁻¹",
    },
    {
        "name": "Aspirin",
        "smiles": "CC(=O)Oc1ccccc1C(=O)O",
        "tag": "Dual C=O IR",
        "highlight": "Two distinct C=O bands (ester ~1740 + acid ~1690 cm⁻¹) + broad O–H + salicyloyl loss",
    },
    {
        "name": "Caffeine",
        "smiles": "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
        "tag": "Even N-Rule (4 N)",
        "highlight": "4 Nitrogens → even mass (194.08), three distinct N–CH3 singlets, dual amide C=O bands",
    },
    {
        "name": "Vanillin",
        "smiles": "COc1cc(C=O)ccc1O",
        "tag": "Aldehyde + Phenol",
        "highlight": "Aldehyde 9.8 ppm proton + 2750 cm⁻¹ Fermi doublet + phenolic O–H",
    },
    {
        "name": "Ibuprofen",
        "smiles": "CC(C)Cc1ccc([C@@H](C)C(=O)O)cc1",
        "tag": "Acid + Isobutyl Splitting",
        "highlight": "Quartet/doublet α-methyl motif, isopropyl doublet (6H), para aromatic pair, –COOH 11.4 ppm",
    },
    {
        "name": "Acetone",
        "smiles": "CC(=O)C",
        "tag": "Fast Quantum IR Demo",
        "highlight": "Runs GFN2-xTB --ohess in ~1.5s to animate the 1715 cm⁻¹ ketone C=O stretch live in 3D!",
    },
    {
        "name": "2,4-D",
        "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
        "tag": "Dichloro Herbicide",
        "highlight": "Double-chlorine 9:6:1 M / M+2 / M+4 MS envelope + phenoxyacetic CH2 singlet",
    },
    {
        "name": "(R)-Limonene",
        "smiles": "CC1=CCC(C(=C)C)CC1",
        "tag": "Citrus Terpene",
        "highlight": "Two distinct alkene environments + allylic methyls + zero carbonyls",
    },
]


_MYSTERY_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "id": "mys_acetone",
        "title": "Mystery #1 · Volatile Lab Solvent",
        "difficulty": "Beginner",
        "smiles": "CC(=O)C",
        "name": "Acetone",
        "choices": [
            {"name": "Acetone", "smiles": "CC(=O)C"},
            {"name": "Propanal", "smiles": "CCC=O"},
            {"name": "Methyl Acetate", "smiles": "CC(=O)OC"},
            {"name": "2-Propanol", "smiles": "CC(C)O"},
        ],
        "hints": [
            "Look at IHD = 1 and the intense IR peak near 1710 cm⁻¹ with NO broad O–H stretch.",
            "In ¹H NMR, there is only ONE sharp singlet integrating to 6H (total symmetry!).",
            "An aldehyde would show a proton near 9.8 ppm; here 13C shows a ~199 ppm ketone C=O and one CH3 signal.",
        ],
        "explanation_plain": "One strong carbonyl IR stretch (~1710 cm⁻¹) plus a single 6H singlet in ¹H NMR means both methyl groups are chemically identical—classic Acetone.",
        "explanation_chemist": "C₃H₆O (IHD = 1), exact mass 58.0419, ν(C=O) 1710 cm⁻¹, symmetric singlet δ 2.17 ppm (6H) and δ 199 ppm (Cq=O) + m/z 43 acetylium base peak.",
    },
    {
        "id": "mys_ethyl_acetate",
        "title": "Mystery #2 · Fruity Nail-Polish Solvent",
        "difficulty": "Beginner",
        "smiles": "CCOC(C)=O",
        "name": "Ethyl Acetate",
        "choices": [
            {"name": "Ethyl Acetate", "smiles": "CCOC(C)=O"},
            {"name": "Methyl Propanoate", "smiles": "CCC(=O)OC"},
            {"name": "Butanoic Acid", "smiles": "CCCC(=O)O"},
            {"name": "2-Butanone", "smiles": "CCC(C)=O"},
        ],
        "hints": [
            "Formula C4H8O2 (IHD = 1) has an intense ester IR carbonyl at ~1740 cm⁻¹ (no broad O–H).",
            "¹H NMR shows the textbook 'ethyl' splitting pair: a 2H quartet (~4.1 ppm) and a 3H triplet (~1.2 ppm), plus a 3H singlet!",
            "Because the CH2 quartet is at ~4.1 ppm (attached to O, not C=O), it's the -OCH2CH3 ester.",
        ],
        "explanation_plain": "An ester carbonyl at 1740 cm⁻¹ plus the signature quartet + triplet ethyl pattern attached to oxygen identifies Ethyl Acetate.",
        "explanation_chemist": "ν(C=O) 1740 cm⁻¹ + ν(C–O) 1225 cm⁻¹; ¹H quartet (2H, -OCH2-) & triplet (3H) + singlet (3H, CH3C=O); m/z 43 CH3C≡O⁺ base peak.",
    },
    {
        "id": "mys_ethanol",
        "title": "Mystery #3 · Classic Fermentation Alcohol",
        "difficulty": "Beginner",
        "smiles": "CCO",
        "name": "Ethanol",
        "choices": [
            {"name": "Ethanol", "smiles": "CCO"},
            {"name": "Dimethyl Ether", "smiles": "COC"},
            {"name": "Acetic Acid", "smiles": "CC(=O)O"},
            {"name": "Ethylamine", "smiles": "CCN"},
        ],
        "hints": [
            "Formula C2H6O has IHD = 0 (fully saturated, no double bonds or rings).",
            "IR has a broad rounded O–H bowl around 3360 cm⁻¹ and NO carbonyl peak.",
            "¹H NMR splits into a 2H quartet near 3.6 ppm, a 3H triplet near 1.2 ppm, and a broad 1H O–H.",
        ],
        "explanation_plain": "Zero unsaturation + a broad O–H IR band + an oxygen-shifted CH2 quartet & CH3 triplet unambiguously point to Ethanol.",
        "explanation_chemist": "C₂H₆O (IHD = 0), ν(O–H) 3360 cm⁻¹, m/z 46 M⁺• (loss of H2O to m/z 28), diagnostic ethyl quartet/triplet spin system.",
    },
    {
        "id": "mys_cl_acetophenone",
        "title": "Mystery #4 · Halogenated Aromatic Ketone",
        "difficulty": "Intermediate",
        "smiles": "CC(=O)c1ccc(Cl)cc1",
        "name": "4-Chloroacetophenone",
        "choices": [
            {"name": "4-Chloroacetophenone", "smiles": "CC(=O)c1ccc(Cl)cc1"},
            {"name": "4-Bromoacetophenone", "smiles": "CC(=O)c1ccc(Br)cc1"},
            {"name": "4-Chlorobenzaldehyde", "smiles": "O=Cc1ccc(Cl)cc1"},
            {"name": "Methyl 4-Chlorobenzoate", "smiles": "COC(=O)c1ccc(Cl)cc1"},
        ],
        "hints": [
            "Check the MS Isotope Envelope first: a clean ~3:1 M : M+2 ratio proves ONE Chlorine (not Bromine!).",
            "Look at MS loss of -15 (M-15) and -43 (M-43): that flags a methyl ketone, not an aldehyde.",
            "¹H NMR has two 2H aromatic doublets (para-disubstituted ring) and one 3H singlet around 2.55 ppm.",
        ],
        "explanation_plain": "The 3:1 Cl isotope signature rules out Br, para aromatic symmetry confirms 1,4-substitution, and the 3H methyl singlet + M-15/M-43 losses lock in 4-Chloroacetophenone.",
        "explanation_chemist": "M/M+2 ~3:1 (³⁵Cl/³⁷Cl), IHD = 5 (aryl + C=O), conjugated ν(C=O) ~1688 cm⁻¹, para AA'BB' doublets + CH3 singlet.",
    },
    {
        "id": "mys_bromoanisole",
        "title": "Mystery #5 · Heavy-Halogen Aromatic Ether",
        "difficulty": "Intermediate",
        "smiles": "COc1ccc(Br)cc1",
        "name": "4-Bromoanisole",
        "choices": [
            {"name": "4-Bromoanisole", "smiles": "COc1ccc(Br)cc1"},
            {"name": "4-Chloroanisole", "smiles": "COc1ccc(Cl)cc1"},
            {"name": "4-Bromophenol", "smiles": "Oc1ccc(Br)cc1"},
            {"name": "Benzyl Bromide", "smiles": "BrCc1ccccc1"},
        ],
        "hints": [
            "Look at the MS M and M+2 peaks: they are nearly equal in height (~1:1 doublet)!",
            "IR has NO O–H stretch and NO C=O stretch—just aromatic C=C and an ether C–O stretch around 1095 cm⁻¹.",
            "¹H NMR has two clean 2H aromatic signals (para ring) and a sharp 3H singlet near 3.7–3.8 ppm (-OCH3).",
        ],
        "explanation_plain": "A 1:1 twin peak at M and M+2 is the unmistakable fingerprint of Bromine; paired with no O–H, a para ring, and an –OCH3 singlet, this is 4-Bromoanisole.",
        "explanation_chemist": "⁷⁹Br/⁸¹Br ~1:1 M/M+2 isotopologue envelope, C–Br ~615 cm⁻¹, aryl C–O ~1095/1250 cm⁻¹, para-disubstituted ¹H pair + Ar-OCH3 singlet.",
    },
    {
        "id": "mys_vanillin",
        "title": "Mystery #6 · Warm Bean Aroma Molecule",
        "difficulty": "Intermediate",
        "smiles": "COc1cc(C=O)ccc1O",
        "name": "Vanillin",
        "choices": [
            {"name": "Vanillin", "smiles": "COc1cc(C=O)ccc1O"},
            {"name": "Eugenol", "smiles": "C=CCc1ccc(O)c(OC)c1"},
            {"name": "Salicylic Acid", "smiles": "O=C(O)c1ccccc1O"},
            {"name": "4-Methoxyacetophenone", "smiles": "COc1ccc(C(C)=O)cc1"},
        ],
        "hints": [
            "IR combines three standout clues: a phenolic O–H (~3360 cm⁻¹), aldehyde C–H Fermi bumps (~2750 cm⁻¹), and conjugated C=O (~1703 cm⁻¹).",
            "¹H NMR reveals a far-downfield 1H aldehyde singlet near 9.85 ppm!",
            "Add a 3H methoxy singlet (~3.8 ppm) and three non-equivalent aromatic protons (trisubstituted benzene).",
        ],
        "explanation_plain": "Seeing an aldehyde proton near 9.85 ppm plus an O–H alcohol/phenol band and a methoxy singlet identifies the classic vanilla molecule, Vanillin.",
        "explanation_chemist": "C₈H₈O₃ (IHD = 5), ν(O–H) + aldehydic C–H 2750 cm⁻¹ + conjugated CHO (δ 9.85, ¹³C ~194 ppm) + Ar-OCH3.",
    },
    {
        "id": "mys_aspirin",
        "title": "Mystery #7 · Classic Pain Reliever",
        "difficulty": "Advanced",
        "smiles": "CC(=O)Oc1ccccc1C(=O)O",
        "name": "Aspirin",
        "choices": [
            {"name": "Aspirin", "smiles": "CC(=O)Oc1ccccc1C(=O)O"},
            {"name": "Methyl Salicylate", "smiles": "COC(=O)c1ccccc1O"},
            {"name": "Acetaminophen", "smiles": "CC(=O)Nc1ccc(O)cc1"},
            {"name": "Benzoic Acid", "smiles": "O=C(O)c1ccccc1"},
        ],
        "hints": [
            "Notice TWO strong carbonyl bands in IR (~1740 cm⁻¹ ester AND ~1685–1705 cm⁻¹ acid) plus the very broad acid O–H bowl!",
            "Exact mass 180.0423 (C9H8O4, IHD = 6) with zero Nitrogen atoms.",
            "¹H NMR shows a carboxylic acid proton (~11.4 ppm), four distinct ortho-ring protons, and one sharp 3H acetate methyl singlet.",
        ],
        "explanation_plain": "Having both a carboxylic acid (broad O–H + 11.4 ppm H) AND an ester carbonyl (1740 cm⁻¹ + 3H methyl singlet) on an ortho benzene ring defines Aspirin.",
        "explanation_chemist": "Dual ν(C=O) ester/acid + broad dimeric ν(O–H), C₉H₈O₄ (IHD = 6), 1,2-disubstituted aryl 4×CH + δ 11.4 ppm COOH + δ ~2.3 ppm OAc.",
    },
    {
        "id": "mys_caffeine",
        "title": "Mystery #8 · Morning Alkaloid",
        "difficulty": "Advanced",
        "smiles": "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
        "name": "Caffeine",
        "choices": [
            {"name": "Caffeine", "smiles": "Cn1cnc2c1c(=O)n(C)c(=O)n2C"},
            {"name": "Theobromine", "smiles": "Cn1cnc2[nH]c(=O)[nH]c(=O)c21"},
            {"name": "Acetaminophen", "smiles": "CC(=O)Nc1ccc(O)cc1"},
            {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
        ],
        "hints": [
            "Formula C8H10N4O2 has 4 Nitrogens → even nominal mass 194 and high IHD = 6!",
            "IR has strong amide-region carbonyls (~1665 cm⁻¹) and ZERO O–H or N–H stretches above 3200 cm⁻¹.",
            "¹H NMR has four pure singlets: three distinct N–CH3 groups (3H each) and one lone aromatic =CH proton (1H).",
        ],
        "explanation_plain": "Four nitrogens, no O–H/N–H peak, three separate N-methyl singlets, and one lone ring proton uniquely solve as Caffeine (unlike Theobromine which has an N–H).",
        "explanation_chemist": "C₈H₁₀N₄O₂ (even M=194.0804, IHD=6), absence of ν(N–H)/ν(O–H) rules out theobromine, 3× N-CH3 singlets + 1× C8-H singlet.",
    },
]


def list_mystery_puzzles() -> List[Dict[str, Any]]:
    """Return mystery elucidation puzzles without leaking the answer identity."""
    puzzles: List[Dict[str, Any]] = []
    for item in _MYSTERY_DEFINITIONS:
        bundle = compute_analytical_bundle(item["smiles"], name="Unknown Sample")
        choices_rendered = []
        for ch in item["choices"]:
            ch_mol, ch_canon, _, _ = standardize_smiles(ch["smiles"])
            choices_rendered.append({
                "name": ch["name"],
                "smiles": ch_canon,
                "svg": render_svg(ch_mol, width=260, height=170),
            })
        puzzles.append({
            "id": item["id"],
            "title": item["title"],
            "difficulty": item["difficulty"],
            "hints": item["hints"],
            "choices": choices_rendered,
            "clues": {
                "formula": bundle["formula"],
                "exact_mass": bundle["exact_mass"],
                "nominal_mass": bundle["ms"]["nominal_mass"],
                "ihd_unsaturation": bundle["ihd_unsaturation"],
                "ir": bundle["ir"],
                "ms": {
                    "isotope_envelope": bundle["ms"]["isotope_envelope"],
                    "fragments": bundle["ms"]["fragments"],
                    "diagnostic_callouts": bundle["ms"]["diagnostic_callouts"],
                },
                "nmr": bundle["nmr"],
            },
        })
    return puzzles


def check_mystery_answer(conn, puzzle_id: str, guess: str) -> Dict[str, Any]:
    target = next((p for p in _MYSTERY_DEFINITIONS if p["id"] == puzzle_id), None)
    if not target:
        raise LookupError(f"Unknown mystery puzzle '{puzzle_id}'.")

    t_mol, target_canon, _, target_formula = standardize_smiles(target["smiles"])
    raw_guess = (guess or "").strip()
    if not raw_guess:
        raise ValueError("Select a structure, draw a molecule, or enter a SMILES / IUPAC guess.")

    # Resolve SMILES or name / IUPAC via OPSIN fallback
    guess_canon = ""
    mol_guess = Chem.MolFromSmiles(raw_guess)
    if mol_guess is not None:
        _, guess_canon, _, _ = standardize_smiles(raw_guess)
    else:
        if raw_guess.lower() == target["name"].lower():
            guess_canon = target_canon
        else:
            opsin_res = resolve_iupac_via_opsin(conn, raw_guess)
            if opsin_res and opsin_res.get("canonical_smiles"):
                guess_canon = str(opsin_res["canonical_smiles"])
            else:
                # Check against known choice names
                for ch in target["choices"]:
                    if ch["name"].lower() == raw_guess.lower():
                        _, guess_canon, _, _ = standardize_smiles(ch["smiles"])
                        break

    # Compare connectivity (strip stereo if identical skeleton like limonene)
    correct = bool(guess_canon and guess_canon == target_canon)
    m_g = Chem.MolFromSmiles(guess_canon) if guess_canon else None
    if not correct and m_g is not None and t_mol is not None:
        correct = (
            Chem.MolToSmiles(m_g, isomericSmiles=False)
            == Chem.MolToSmiles(t_mol, isomericSmiles=False)
        )

    guess_formula = ""
    formula_match = False
    similarity_pct = 100.0 if correct else 0.0
    if m_g is not None and t_mol is not None:
        guess_formula = str(rdMolDescriptors.CalcMolFormula(m_g))
        formula_match = guess_formula == target_formula
        if not correct:
            fp_g, _ = compute_morgan_and_maccs(m_g)
            fp_t, _ = compute_morgan_and_maccs(t_mol)
            similarity_pct = round(float(DataStructs.TanimotoSimilarity(fp_g, fp_t)) * 100.0, 1)

    if correct:
        feedback_hint = "Exact structural match! Your elucidation nails the IR, MS, and NMR clues."
    elif not guess_canon:
        feedback_hint = (
            f"Could not parse '{raw_guess}' as a valid structure or name. "
            f"Try drawing it or entering valid SMILES (target formula {target_formula})."
        )
    elif formula_match:
        feedback_hint = (
            f"Constitutional isomer! Right molecular formula ({guess_formula}) with "
            f"{similarity_pct:.0f}% structural similarity — check the NMR symmetry & substitution pattern."
        )
    elif similarity_pct >= 60.0:
        feedback_hint = (
            f"Close ({similarity_pct:.0f}% structural match; your formula {guess_formula} vs "
            f"target {target_formula}) — check heteroatoms or functional group placement."
        )
    else:
        feedback_hint = (
            f"{similarity_pct:.0f}% structural similarity (your formula {guess_formula} vs "
            f"target {target_formula}). Re-check IHD and diagnostic IR/NMR bands."
        )

    return {
        "puzzle_id": target["id"],
        "correct": correct,
        "message": (
            f"Solved! It is {target['name']}."
            if correct
            else f"Not quite — {similarity_pct:.0f}% structural similarity. Iterate your drawing or reveal the answer."
        ),
        "similarity_pct": similarity_pct,
        "formula_match": formula_match,
        "guess_formula": guess_formula,
        "guess_smiles": guess_canon,
        "feedback_hint": feedback_hint,
        "reveal_name": target["name"],
        "reveal_smiles": target_canon,
        "reveal_svg": render_svg(t_mol, width=360, height=230),
        "explanation_plain": target["explanation_plain"],
        "explanation_chemist": target["explanation_chemist"],
    }
