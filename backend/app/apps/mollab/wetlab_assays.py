"""Wet-Lab Assay Suite Engines (ADME, Plate QC & Potency, OECD Env-Fate).

Provides pure-scientific curve fitting and QC analytics that close the DMTA loop
back into MolLab's PBPK, Profiler Env-Fate, GIS Field Trials, and Project Library:
  - ADME Assays: Microsomal t1/2 -> CLint & Eh, Caco-2/PAMPA Papp & Efflux Ratio, RED fup
  - Plate & Potency: 96-well Z'-factor & Edge QC, Paired 4PL (SI / RF), Cheng-Prusoff Ki & Morrison, DSF ΔTm
  - Env-Fate Assays: OECD 307/308 FOCUS (SFO / FOMC / DFOP) DT50, OECD 106 Freundlich Koc, OECD 111 pH 4/7/9 Hydrolysis
"""

from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy.optimize import curve_fit
from scipy.stats import chi2 as chi2_dist

from .chem import compute_full_rdkit_profile
from .env_fate import compute_log_koc_at_ph

# ---------------------------------------------------------------------------
# Realistic Built-In Presets (Pharma & Agro)
# ---------------------------------------------------------------------------


def _build_plate_matrix_csv(
    pos_mean: float,
    neg_mean: float,
    pos_sd: float,
    neg_sd: float,
    hits: List[Tuple[int, int, float]],
    edge_shift_pct: float = 0.0,
    seed: int = 42,
) -> str:
    """Deterministically generate a realistic 8x12 (96-well) assay plate CSV."""
    rng = np.random.default_rng(seed)
    hit_map = {(r, c): val for r, c, val in hits}
    rows_txt = [",".join(["Well"] + [str(c) for c in range(1, 13)])]
    row_labels = "ABCDEFGH"
    for r in range(8):
        vals: List[str] = [row_labels[r]]
        for c in range(12):
            if c == 0:
                v = rng.normal(pos_mean, pos_sd)
            elif c == 11:
                v = rng.normal(neg_mean, neg_sd)
            elif (r, c) in hit_map:
                v = rng.normal(hit_map[(r, c)], pos_sd * 0.9)
            else:
                base = neg_mean
                if edge_shift_pct != 0.0 and (r == 0 or r == 7):
                    base = neg_mean * (1.0 + edge_shift_pct / 100.0)
                v = rng.normal(base, neg_sd)
            vals.append(f"{max(1.0, float(v)):.1f}")
        rows_txt.append(",".join(vals))
    return "\n".join(rows_txt)


WETLAB_ASSAY_PRESETS: Dict[str, Any] = {
    "adme": {
        "microsomal": [
            {
                "id": "verapamil_hlm",
                "name": "Verapamil (High CL · HLM)",
                "domain": "pharma",
                "species": "human",
                "protein_mg_ml": 0.5,
                "csv_text": "time_min,area\n0,100.0\n5,82.4\n10,68.1\n15,56.3\n30,31.4\n45,17.8\n60,9.9",
                "note": "Classic rapid CYP3A4 hepatic turnover benchmark (short t1/2, high Eh).",
            },
            {
                "id": "tolbutamide_hlm",
                "name": "Tolbutamide (Low CL · HLM)",
                "domain": "pharma",
                "species": "human",
                "protein_mg_ml": 0.5,
                "csv_text": "time_min,area\n0,100.0\n5,97.8\n10,96.1\n15,94.2\n30,89.4\n45,84.7\n60,80.3",
                "note": "Metabolically stable oral sulfonylurea benchmark (long t1/2, low Eh).",
            },
            {
                "id": "atrazine_rlm",
                "name": "Atrazine (Mod CL · Agro Safety)",
                "domain": "agro",
                "species": "rat",
                "protein_mg_ml": 0.5,
                "csv_text": "time_min,area\n0,100.0\n5,91.5\n10,84.2\n15,77.6\n30,60.1\n45,46.8\n60,36.2",
                "note": "Representative moderate mammalian microsomal clearance for MoS exposure.",
            },
        ],
        "permeability": [
            {
                "id": "propranolol_caco2",
                "name": "Propranolol (High Perm · No Efflux)",
                "domain": "pharma",
                "assay_format": "caco2",
                "c0_donor": 10.0,
                "c_acceptor_ab": 1.15,
                "c_donor_end_ab": 5.9,
                "c_acceptor_ba": 1.22,
                "c_donor_end_ba": 5.7,
                "area_cm2": 0.33,
                "vol_acceptor_ml": 0.8,
                "vol_donor_ml": 0.25,
                "time_sec": 7200,
                "note": "BCS Class I high-permeability transcellular standard (ER ~ 1.06).",
            },
            {
                "id": "digoxin_mdck",
                "name": "Digoxin (P-gp Substrate · High ER)",
                "domain": "pharma",
                "assay_format": "mdck_mdr1",
                "c0_donor": 10.0,
                "c_acceptor_ab": 0.08,
                "c_donor_end_ab": 9.3,
                "c_acceptor_ba": 0.96,
                "c_donor_end_ba": 6.6,
                "area_cm2": 0.33,
                "vol_acceptor_ml": 0.8,
                "vol_donor_ml": 0.25,
                "time_sec": 7200,
                "note": "Strong P-gp efflux substrate (ER ≈ 12, limited BBB & oral exposure risk).",
            },
            {
                "id": "mesotrione_pampa",
                "name": "Mesotrione (Weak Acid · PAMPA)",
                "domain": "agro",
                "assay_format": "pampa",
                "c0_donor": 10.0,
                "c_acceptor_ab": 0.32,
                "c_donor_end_ab": 8.6,
                "c_acceptor_ba": 0.34,
                "c_donor_end_ba": 8.5,
                "area_cm2": 0.33,
                "vol_acceptor_ml": 0.8,
                "vol_donor_ml": 0.25,
                "time_sec": 7200,
                "note": "Passive permeability at pH 6.5 for weak-acid systemic agrochemical.",
            },
        ],
        "ppb": [
            {
                "id": "warfarin_ppb",
                "name": "Warfarin (High Binding · RED)",
                "domain": "pharma",
                "c_buffer": 0.052,
                "c_plasma": 4.95,
                "c_t0": 5.0,
                "dilution_factor": 1.0,
                "note": "Classic 99% albumin-bound benchmark (fup ≈ 0.01).",
            },
            {
                "id": "caffeine_ppb",
                "name": "Caffeine (Low Binding · RED)",
                "domain": "pharma",
                "c_buffer": 3.35,
                "c_plasma": 4.92,
                "c_t0": 5.0,
                "dilution_factor": 1.0,
                "note": "Low protein binding CNS control (fup ≈ 0.68).",
            },
            {
                "id": "24d_ppb",
                "name": "2,4-D (Acidic Binder · 10% Plasma)",
                "domain": "agro",
                "c_buffer": 1.72,
                "c_plasma": 4.88,
                "c_t0": 6.6,
                "dilution_factor": 10.0,
                "note": "Demonstrates 10× plasma dilution correction yielding true undiluted fup ≈ 0.05.",
            },
        ],
    },
    "plate_potency": {
        "plate_qc": [
            {
                "id": "kinase_hts_96",
                "name": "96-Well Kinase HTS Plate (Z' ≈ 0.78)",
                "domain": "pharma",
                "pos_ctrl_col": 1,
                "neg_ctrl_col": 12,
                "hit_threshold_pct": 50.0,
                "signal_direction": "inhibition",
                "csv_text": _build_plate_matrix_csv(
                    pos_mean=1200.0,
                    neg_mean=10500.0,
                    pos_sd=110.0,
                    neg_sd=490.0,
                    hits=[(1, 3, 2200), (2, 6, 1750), (3, 9, 3400), (4, 4, 2850), (5, 7, 1500)],
                    edge_shift_pct=-6.0,
                    seed=11,
                ),
                "note": "Col 1 = Positive Inhibitor Ctrl, Col 12 = DMSO Neutral Ctrl, 5 confirmed hits.",
            },
            {
                "id": "hppd_agro_96",
                "name": "96-Well Herbicide HPPD Plate (Edge Drift)",
                "domain": "agro",
                "pos_ctrl_col": 1,
                "neg_ctrl_col": 12,
                "hit_threshold_pct": 50.0,
                "signal_direction": "inhibition",
                "csv_text": _build_plate_matrix_csv(
                    pos_mean=950.0,
                    neg_mean=9200.0,
                    pos_sd=140.0,
                    neg_sd=520.0,
                    hits=[(2, 2, 1650), (3, 5, 2900), (4, 8, 1950), (6, 10, 3800)],
                    edge_shift_pct=-26.0,
                    seed=27,
                ),
                "note": "Includes subtle evaporation edge effect on rows A & H to trigger edge QC warning.",
            },
        ],
        "paired_dr": [
            {
                "id": "weed_vs_crop_hppd",
                "name": "Weed vs. Corn Crop HPPD (SI ≈ 38×)",
                "domain": "agro",
                "comparison_mode": "selectivity",
                "label_a": "Weed (Amaranthus)",
                "label_b": "Crop (Zea mays)",
                "x_unit": "g/ha",
                "y_unit": "% Biomass",
                "csv_text": (
                    "conc,weed,crop\n"
                    "0.3,98.2,99.4\n1,94.1,99.1\n3,82.5,98.6\n10,56.4,96.8\n"
                    "30,27.8,92.2\n100,10.5,79.5\n300,4.8,56.0\n1000,2.5,27.4\n3000,1.9,11.2"
                ),
                "note": "Ideal post-emergence crop safety window (crop GR50 >> weed GR50).",
            },
            {
                "id": "als_sens_vs_res",
                "name": "ALS Susceptible vs. Pro197S Resistant (RF ≈ 42×)",
                "domain": "agro",
                "comparison_mode": "resistance",
                "label_a": "Susceptible WT",
                "label_b": "Pro197Ser Resistant",
                "x_unit": "nM",
                "y_unit": "% Activity",
                "csv_text": (
                    "conc,wt,mutant\n"
                    "0.3,97.5,99.2\n1,91.8,98.8\n3,78.2,97.5\n10,52.1,94.2\n"
                    "30,25.4,86.4\n100,9.8,70.5\n300,4.2,48.0\n1000,2.1,21.5\n3000,1.5,8.4"
                ),
                "note": "Target-site resistance shift mirroring Docking TSR ΔΔG penalty.",
            },
            {
                "id": "cox2_vs_cox1",
                "name": "COX-2 vs. COX-1 Clinical Selectivity (SI ≈ 26×)",
                "domain": "pharma",
                "comparison_mode": "selectivity",
                "label_a": "COX-2 (On-Target)",
                "label_b": "COX-1 (GI Off-Target)",
                "x_unit": "nM",
                "y_unit": "% Activity",
                "csv_text": (
                    "conc,cox2,cox1\n"
                    "1,97.8,99.4\n3,92.4,99.0\n10,79.5,98.1\n30,54.2,94.5\n"
                    "100,26.1,85.2\n300,10.2,68.4\n1000,4.1,41.8\n3000,2.3,18.9\n10000,1.4,7.6"
                ),
                "note": "Celecoxib-like therapeutic selectivity sparing constitutive COX-1.",
            },
            {
                "id": "bcrabl_wt_vs_t315i",
                "name": "BCR-ABL1 WT vs. T315I Gatekeeper (RF ≈ 65×)",
                "domain": "pharma",
                "comparison_mode": "resistance",
                "label_a": "BCR-ABL1 WT",
                "label_b": "BCR-ABL1 T315I",
                "x_unit": "nM",
                "y_unit": "% Activity",
                "csv_text": (
                    "conc,wt,t315i\n"
                    "0.3,98.1,99.6\n1,93.4,99.2\n3,80.1,98.5\n10,55.0,96.8\n"
                    "30,27.2,92.4\n100,10.1,81.3\n300,4.4,63.2\n1000,2.2,37.8\n3000,1.2,16.5"
                ),
                "note": "Classic gatekeeper steric clash resistance factor.",
            },
        ],
        "enzymology": [
            {
                "id": "kinase_competitive_morrison",
                "name": "Kinase Inhibitor (Cheng-Prusoff + Morrison)",
                "domain": "pharma",
                "ic50_nm": 18.5,
                "substrate_um": 50.0,
                "km_um": 12.5,
                "mechanism": "competitive",
                "alpha": 1.0,
                "enzyme_conc_nm": 20.0,
                "csv_text": (
                    "conc_nm,frac_activity\n"
                    "0.3,0.985\n1,0.955\n3,0.882\n10,0.684\n20,0.471\n40,0.258\n80,0.124\n200,0.048\n500,0.019"
                ),
                "note": "IC50 ≈ [E]: tight-binding Morrison regime where classical IC50 overestimates Ki.",
            },
            {
                "id": "hppd_tight_chelator",
                "name": "HPPD Tight-Binding Chelator ([E]=50 nM)",
                "domain": "agro",
                "ic50_nm": 36.0,
                "substrate_um": 30.0,
                "km_um": 10.0,
                "mechanism": "competitive",
                "alpha": 1.0,
                "enzyme_conc_nm": 50.0,
                "csv_text": (
                    "conc_nm,frac_activity\n"
                    "1,0.978\n3,0.935\n10,0.805\n25,0.562\n50,0.285\n100,0.105\n250,0.036\n600,0.014"
                ),
                "note": "Enz. depletion shifts apparent IC50 toward [E]/2; Morrison extracts true Ki.",
            },
        ],
        "dsf": [
            {
                "id": "erlotinib_egfr_dsf",
                "name": "Erlotinib + EGFR Kinase (ΔTm ≈ +5.4 °C)",
                "domain": "pharma",
                "csv_text": "\n".join(
                    ["temp_c,apo_rfu,ligand_rfu"]
                    + [
                        f"{t},{0.12 + 0.88 / (1 + math.exp((52.0 - t) / 2.2)) - 0.0005 * max(0, t - 52):.4f},"
                        f"{0.12 + 0.88 / (1 + math.exp((57.4 - t) / 2.1)) - 0.0005 * max(0, t - 57):.4f}"
                        for t in range(30, 82, 2)
                    ]
                ),
                "note": "Strong thermal stabilization confirming direct ATP-site engagement.",
            },
            {
                "id": "mesotrione_hppd_dsf",
                "name": "Mesotrione + Plant HPPD (ΔTm ≈ +3.8 °C)",
                "domain": "agro",
                "csv_text": "\n".join(
                    ["temp_c,apo_rfu,ligand_rfu"]
                    + [
                        f"{t},{0.10 + 0.90 / (1 + math.exp((56.2 - t) / 2.4)) - 0.0004 * max(0, t - 56):.4f},"
                        f"{0.10 + 0.90 / (1 + math.exp((60.0 - t) / 2.3)) - 0.0004 * max(0, t - 60):.4f}"
                        for t in range(34, 86, 2)
                    ]
                ),
                "note": "Label-free orthogonal confirmation of Fe(II) active-site chelation.",
            },
        ],
        "synergy": [
            {
                "id": "pharma_braf_mek_synergy",
                "name": "BRAF + MEK Oncology Synergy (Vemurafenib + Trametinib)",
                "domain": "pharma",
                "drug_a_name": "Vemurafenib",
                "drug_b_name": "Trametinib",
                "unit_a": "nM",
                "unit_b": "nM",
                "synergy_goal": "efficacy",
                "description": "Vertical MAPK pathway blockade showing strong positive Bliss excess (+16 to +26% at intermediate doses).",
                "csv_text": (
                    "conc_a\\conc_b,0,1,5,20,100\n"
                    "0,0,6,18,41,68\n"
                    "10,8,29,48,68,84\n"
                    "50,22,49,69,83,92\n"
                    "250,46,66,81,91,96\n"
                    "1000,72,82,90,96,98"
                ),
            },
            {
                "id": "agro_acc_auxin_antagonism",
                "name": "Quizalofop + 2,4-D Tank-Mix Antagonism",
                "domain": "agro",
                "drug_a_name": "Quizalofop-P",
                "drug_b_name": "2,4-D",
                "unit_a": "g ai/ha",
                "unit_b": "g ai/ha",
                "synergy_goal": "efficacy",
                "description": "Classic grass-herbicide tank-mix antagonism (reduced ACCase translocation when co-applied with synthetic auxin).",
                "csv_text": (
                    "conc_a\\conc_b,0,125,250,500,1000\n"
                    "0,0,4,9,16,24\n"
                    "15,24,14,12,11,14\n"
                    "30,48,29,24,20,22\n"
                    "60,72,49,40,34,35\n"
                    "120,89,69,58,49,46"
                ),
            },
            {
                "id": "agro_herbicide_safener_rescue",
                "name": "Isoxadifen Safener + Foramsulfuron Crop Safety",
                "domain": "agro",
                "drug_a_name": "Foramsulfuron",
                "drug_b_name": "Isoxadifen-ethyl",
                "unit_a": "g ai/ha",
                "unit_b": "g ai/ha",
                "synergy_goal": "safener",
                "description": "Corn % injury matrix: negative Bliss excess indicates effective safener-induced CYP/GST detoxification rescue.",
                "csv_text": (
                    "conc_a\\conc_b,0,10,20,40,80\n"
                    "0,0,0,0,1,2\n"
                    "15,16,8,4,2,2\n"
                    "30,34,17,9,5,3\n"
                    "60,58,29,15,8,5\n"
                    "120,81,46,24,13,8"
                ),
            },
        ],
    },
    "env_fate": {
        "focus_dt50": [
            {
                "id": "rapid_ester_sfo",
                "name": "Rapid Ester Herbicide (SFO DT50 ≈ 6 d)",
                "domain": "agro",
                "csv_text": "time_d,residue_pct\n0,99.4\n1,89.1\n3,71.2\n7,44.5\n14,19.8\n21,9.1\n30,3.6\n60,0.4",
                "note": "Clean first-order aerobic soil degradation (passes EU P check easily).",
            },
            {
                "id": "biphasic_triazole_dfop",
                "name": "Biphasic Triazole Fungicide (DFOP)",
                "domain": "agro",
                "csv_text": "time_d,residue_pct\n0,100.2\n3,76.4\n7,58.1\n14,43.5\n30,31.2\n60,22.8\n90,18.4\n120,15.6\n180,11.9",
                "note": "Fast initial dissipation followed by slow sorbed-phase tail (DFOP beats SFO).",
            },
            {
                "id": "persistent_cf3_vp",
                "name": "Persistent Fluorinated Active (vP > 180 d)",
                "domain": "agro",
                "csv_text": "time_d,residue_pct\n0,99.8\n7,96.4\n14,93.8\n30,89.2\n60,81.0\n90,74.1\n120,67.8\n180,56.5",
                "note": "Very persistent profile flagging EU PMT / vPvM regulatory scrutiny.",
            },
            {
                "id": "pharma_wwtp_sfo",
                "name": "Oral Drug in Sediment-Water (EMA ERA)",
                "domain": "pharma",
                "csv_text": "time_d,residue_pct\n0,99.6\n2,91.8\n5,82.4\n10,69.5\n21,49.8\n42,27.2\n60,16.9\n90,7.8",
                "note": "OECD 308 water-sediment dissipation profile for EMA ERA Phase II.",
            },
        ],
        "freundlich_koc": [
            {
                "id": "mobile_acid_24d",
                "name": "Mobile Acidic Herbicide (2,4-D-like · log Koc ≈ 1.7)",
                "domain": "agro",
                "oc_pct": 2.0,
                "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
                "csv_text": "c_aq_mg_l,c_soil_mg_kg\n0.1,0.14\n0.5,0.58\n1.0,1.08\n2.5,2.45\n5.0,4.62\n10.0,8.55",
                "note": "Weak sorption with high groundwater leaching potential (GUS check recommended).",
            },
            {
                "id": "sorbed_fungicide",
                "name": "Strongly Sorbed Fungicide (log Koc ≈ 3.4)",
                "domain": "agro",
                "oc_pct": 2.0,
                "smiles": "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
                "csv_text": "c_aq_mg_l,c_soil_mg_kg\n0.02,1.25\n0.05,2.78\n0.1,5.15\n0.25,11.6\n0.5,21.2\n1.0,39.4",
                "note": "Strong organic-carbon binding; runoff-bound sediment transport dominates over leaching.",
            },
            {
                "id": "cationic_pharma_koc",
                "name": "Basic Drug in Loam (EMA ERA · log Koc ≈ 2.6)",
                "domain": "pharma",
                "oc_pct": 2.2,
                "smiles": "COCCc1ccc(OCC(O)CNC(C)C)cc1",
                "csv_text": "c_aq_mg_l,c_soil_mg_kg\n0.1,0.95\n0.5,4.15\n1.0,7.80\n2.5,17.9\n5.0,33.2\n10.0,61.5",
                "note": "Moderate sorption driven by protonated amine interaction with soil organic matter.",
            },
        ],
        "hydrolysis_ph": [
            {
                "id": "alkaline_labile_ester",
                "name": "Alkaline-Labile Ester (Fast @ pH 9)",
                "domain": "agro",
                "csv_text": "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n1,99.4,97.6,72.4\n3,98.5,93.1,38.2\n7,96.8,84.5,11.5\n14,94.0,71.4,1.9\n30,88.2,48.9,0.2",
                "note": "Base-catalyzed ester cleavage: stable in acidic spray water, degrades rapidly at pH 9.",
            },
            {
                "id": "acid_labile_su",
                "name": "Acid-Labile Sulfonylurea (Fast @ pH 4)",
                "domain": "agro",
                "csv_text": "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n1,81.5,98.2,99.6\n3,54.2,94.8,99.1\n7,23.8,88.6,98.4\n14,6.2,78.5,97.0\n30,0.6,59.4,94.2",
                "note": "Acid hydrolysis dominates; alkaline soils experience prolonged rotational carryover.",
            },
            {
                "id": "pharma_prodrug_ester",
                "name": "Oral Prodrug Ester (GI / Blood pH Profile)",
                "domain": "pharma",
                "csv_text": "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n0.5,98.6,95.4,61.2\n1,97.2,91.0,37.8\n2,94.8,82.6,14.5\n5,88.1,62.4,1.2\n10,77.5,38.9,0.1",
                "note": "Stability profile across gastric/intestinal/alkaline degradation windows.",
            },
        ],
    },
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _parse_numeric_rows(csv_text: str, min_cols: int = 2) -> List[List[float]]:
    rows: List[List[float]] = []
    for raw in (csv_text or "").strip().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in re.split(r"[,;\t]+", line) if p.strip() != ""]
        if len(parts) < min_cols:
            continue
        vals: List[float] = []
        ok = True
        for p in parts[:min_cols]:
            try:
                vals.append(float(p))
            except ValueError:
                ok = False
                break
        if ok:
            rows.append(vals)
    return rows


def _r2_score(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    ss_res = float(np.sum((y_true - y_pred) ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    if ss_tot <= 1e-12:
        return 1.0 if ss_res <= 1e-12 else 0.0
    return max(-1.0, min(1.0, 1.0 - ss_res / ss_tot))


def _four_pl(x: np.ndarray, bottom: float, top: float, ic50: float, hill: float) -> np.ndarray:
    safe_x = np.maximum(x, 1e-12)
    safe_ic = max(ic50, 1e-12)
    ratio = np.clip((safe_x / safe_ic) ** max(hill, 0.05), 1e-18, 1e18)
    return bottom + (top - bottom) / (1.0 + ratio)


def _fit_4pl_curve(x: np.ndarray, y: np.ndarray) -> Tuple[float, float, float, float, float]:
    order = np.argsort(x)
    x = x[order]
    y = y[order]
    y_min = float(np.min(y))
    y_max = float(np.max(y))
    y_mid = 0.5 * (y_min + y_max)
    ic_guess = float(x[int(np.argmin(np.abs(y - y_mid)))])
    ic_guess = max(float(np.min(x)), min(float(np.max(x)), ic_guess))
    p0 = [max(0.0, y_min), max(y_min + 1.0, y_max), ic_guess, 1.0]
    bounds = (
        [y_min - 20.0, y_mid - 10.0, max(1e-6, float(np.min(x)) * 0.01), 0.2],
        [y_mid + 10.0, y_max + 25.0, float(np.max(x)) * 100.0, 5.0],
    )
    try:
        popt, _ = curve_fit(_four_pl, x, y, p0=p0, bounds=bounds, maxfev=5000)
        b, t, ic, h = [float(v) for v in popt]
    except Exception:
        b, t, ic, h = p0
    pred = _four_pl(x, b, t, ic, h)
    return b, t, ic, h, _r2_score(y, pred)


# ---------------------------------------------------------------------------
# 1. ADME Assays Engine
# ---------------------------------------------------------------------------


def fit_adme_assay(
    assay_type: str,
    *,
    csv_text: str = "",
    species: str = "human",
    protein_mg_ml: float = 0.5,
    assay_format: str = "caco2",
    c0_donor: float = 10.0,
    c_acceptor_ab: float = 0.0,
    c_donor_end_ab: float = 0.0,
    c_acceptor_ba: float = 0.0,
    c_donor_end_ba: float = 0.0,
    area_cm2: float = 0.33,
    vol_acceptor_ml: float = 0.8,
    vol_donor_ml: float = 0.25,
    time_sec: float = 7200.0,
    c_buffer: float = 0.0,
    c_plasma: float = 0.0,
    c_t0: float = 0.0,
    dilution_factor: float = 1.0,
) -> Dict[str, Any]:
    kind = (assay_type or "microsomal").strip().lower()

    if kind == "microsomal":
        pts = _parse_numeric_rows(csv_text, min_cols=2)
        if len(pts) < 3:
            raise ValueError("Provide at least 3 (time_min, area_or_pct) rows.")
        pts.sort(key=lambda r: r[0])
        t = np.array([r[0] for r in pts], dtype=float)
        y_raw = np.array([r[1] for r in pts], dtype=float)
        if np.any(y_raw <= 0):
            raise ValueError("Microsomal response/area values must be positive.")
        y0_ref = float(y_raw[0])
        y_pct = (y_raw / y0_ref) * 100.0
        ln_y = np.log(y_pct)
        slope, intercept = np.polyfit(t, ln_y, 1)
        k_el = max(1e-5, -float(slope))
        pred_pct = np.exp(intercept - k_el * t)
        r2 = _r2_score(y_pct, pred_pct)
        t_half = math.log(2.0) / k_el
        prot = max(0.01, float(protein_mg_ml or 0.5))
        cl_int = (math.log(2.0) / t_half) * (1000.0 / prot)  # uL/min/mg protein

        sp = (species or "human").strip().lower()
        if sp == "rat":
            mppgl, liver_g_kg, qh = 45.0, 40.0, 55.0
        else:
            sp = "human"
            mppgl, liver_g_kg, qh = 45.0, 21.0, 20.7

        cl_int_scaled = cl_int * (mppgl * liver_g_kg) / 1000.0  # mL/min/kg
        cl_h = (qh * cl_int_scaled) / (qh + cl_int_scaled)
        eh = cl_h / qh
        if eh < 0.3:
            cl_class, verdict = "Low Clearance", "go"
        elif eh < 0.7:
            cl_class, verdict = "Moderate Clearance", "caution"
        else:
            cl_class, verdict = "High Clearance", "stop"

        t_grid = np.linspace(0.0, max(float(t[-1]), 60.0), 30)
        fit_curve = [
            {"time_min": round(float(tv), 2), "fit_pct": round(float(np.exp(intercept - k_el * tv)), 2)}
            for tv in t_grid
        ]
        obs_pts = [
            {"time_min": round(float(t[i]), 2), "obs_pct": round(float(y_pct[i]), 2)}
            for i in range(len(t))
        ]
        return {
            "assay_type": "microsomal",
            "verdict": verdict,
            "decision_badge": f"{cl_class} (t½ {t_half:.1f} min · Eh {eh:.2f})",
            "metrics": {
                "t_half_min": round(t_half, 2),
                "k_el_per_min": round(k_el, 5),
                "cl_int_ul_min_mg": round(cl_int, 2),
                "cl_int_scaled_ml_min_kg": round(cl_int_scaled, 2),
                "cl_h_ml_min_kg": round(cl_h, 2),
                "extraction_ratio_eh": round(eh, 3),
                "clearance_class": cl_class,
                "species": sp,
                "protein_mg_ml": prot,
                "r_squared": round(r2, 4),
            },
            "obs_points": obs_pts,
            "curve_points": fit_curve,
            "plain_summary": (
                f"In {sp} liver microsomes, half of the compound disappears every {t_half:.1f} minutes "
                f"(CLint = {cl_int:.1f} µL/min/mg, hepatic extraction ratio Eh = {eh:.2f}). "
                f"This classifies as {cl_class.lower()} — "
                + (
                    "promising metabolic stability for oral dosing."
                    if verdict == "go"
                    else "may require blocking a metabolic soft spot to extend duration."
                    if verdict == "caution"
                    else "rapid first-pass liver breakdown likely limits oral exposure."
                )
            ),
            "chemist_detail": (
                f"Log-linear decay fit (R² = {r2:.4f}, k = {k_el:.5f} min⁻¹, {prot} mg/mL protein). "
                f"Well-stirred scaling ({sp}: MPPGL={mppgl:g}, liver={liver_g_kg:g} g/kg, Qh={qh:g} mL/min/kg) "
                f"gives CLint,scaled = {cl_int_scaled:.1f} mL/min/kg, CLh = {cl_h:.1f} mL/min/kg, Eh = {eh:.3f}."
            ),
            "pbpk_override": {"cl_int_ul_min_mg": round(cl_int, 2)},
            "library_writeback": {"clint": round(cl_int, 2)},
        }

    if kind == "permeability":
        c0 = max(1e-6, float(c0_donor))
        area = max(1e-4, float(area_cm2 or 0.33))
        va = max(1e-4, float(vol_acceptor_ml or 0.8))
        vd = max(1e-4, float(vol_donor_ml or 0.25))
        t_sec = max(1.0, float(time_sec or 7200.0))

        # Allow optional CSV replicate lines: direction,c0_donor,c_acceptor,c_donor_end
        ab_vals: List[Tuple[float, float, float]] = []
        ba_vals: List[Tuple[float, float, float]] = []
        if csv_text.strip():
            for raw in csv_text.strip().splitlines():
                parts = [p.strip() for p in re.split(r"[,;\t]+", raw.strip()) if p.strip()]
                if len(parts) < 3:
                    continue
                d_lbl = parts[0].upper().replace("->", "").replace("→", "").replace("-", "").replace("_", "")
                if d_lbl not in ("AB", "BA"):
                    continue
                try:
                    c0_r = float(parts[1])
                    ca_r = float(parts[2])
                    cd_r = float(parts[3]) if len(parts) >= 4 else 0.0
                except ValueError:
                    continue
                if d_lbl == "AB":
                    ab_vals.append((c0_r, ca_r, cd_r))
                else:
                    ba_vals.append((c0_r, ca_r, cd_r))

        if ab_vals:
            c0_ab = float(np.mean([v[0] for v in ab_vals]))
            ca_ab = float(np.mean([v[1] for v in ab_vals]))
            cd_ab = float(np.mean([v[2] for v in ab_vals]))
        else:
            c0_ab, ca_ab, cd_ab = c0, float(c_acceptor_ab), float(c_donor_end_ab)

        if ba_vals:
            c0_ba = float(np.mean([v[0] for v in ba_vals]))
            ca_ba = float(np.mean([v[1] for v in ba_vals]))
            cd_ba = float(np.mean([v[2] for v in ba_vals]))
        else:
            c0_ba, ca_ba, cd_ba = c0, float(c_acceptor_ba), float(c_donor_end_ba)

        papp_ab = (va / (area * max(1e-6, c0_ab))) * (ca_ab / t_sec) * 1e6
        has_ba = ca_ba > 0
        papp_ba = (vd / (area * max(1e-6, c0_ba))) * (ca_ba / t_sec) * 1e6 if has_ba else None
        # Note: standard symmetric reporting uses acceptor volume V_A; for B->A donor/acceptor swap
        if has_ba and assay_format != "pampa":
            papp_ba = (vd / (area * max(1e-6, c0_ba))) * (ca_ba / t_sec) * 1e6
            # Many plates swap Va=0.25 vs Vb=0.8; keep physically consistent when ba > ab
            if ca_ba > ca_ab * 1.5 and papp_ba < papp_ab:
                papp_ba = (va / (area * max(1e-6, c0_ba))) * (ca_ba / t_sec) * 1e6

        efflux_ratio = (papp_ba / max(1e-4, papp_ab)) if (papp_ba is not None and papp_ab > 0) else 1.0
        rec_ab = ((ca_ab * va + cd_ab * vd) / max(1e-6, c0_ab * vd)) * 100.0 if cd_ab > 0 else None
        rec_ba = ((ca_ba * vd + cd_ba * va) / max(1e-6, c0_ba * va)) * 100.0 if (has_ba and cd_ba > 0) else None
        pgp_flag = assay_format != "pampa" and efflux_ratio >= 2.0

        if papp_ab >= 10.0:
            perm_class = "High Permeability"
        elif papp_ab >= 2.0:
            perm_class = "Moderate Permeability"
        else:
            perm_class = "Low Permeability"

        est_fa = max(0.10, min(0.98, 1.0 - math.exp(-0.22 * max(0.05, papp_ab))))
        if pgp_flag or papp_ab < 2.0:
            verdict = "stop" if (efflux_ratio >= 5.0 or papp_ab < 1.0) else "caution"
        else:
            verdict = "go" if papp_ab >= 8.0 else "caution"

        bars = [{"direction": "A→B (Absorption)", "papp": round(papp_ab, 2)}]
        if papp_ba is not None:
            bars.append({"direction": "B→A (Efflux)", "papp": round(papp_ba, 2)})

        return {
            "assay_type": "permeability",
            "verdict": verdict,
            "decision_badge": (
                f"{perm_class} · ER {efflux_ratio:.2f}"
                + (" (P-gp Flag)" if pgp_flag else "")
            ),
            "metrics": {
                "assay_format": assay_format,
                "papp_ab": round(papp_ab, 2),
                "papp_ba": round(papp_ba, 2) if papp_ba is not None else None,
                "efflux_ratio": round(efflux_ratio, 2),
                "pgp_flag": pgp_flag,
                "recovery_ab_pct": round(rec_ab, 1) if rec_ab is not None else None,
                "recovery_ba_pct": round(rec_ba, 1) if rec_ba is not None else None,
                "bcs_perm_class": perm_class,
                "estimated_fa": round(est_fa, 2),
            },
            "curve_points": bars,
            "plain_summary": (
                f"Forward membrane crossing is {perm_class.lower()} (Papp A→B = {papp_ab:.2f} × 10⁻⁶ cm/s, "
                f"est. oral fraction absorbed fa ≈ {est_fa:.2f}). "
                + (
                    f"Efflux ratio is {efflux_ratio:.2f} (≥ 2.0), indicating active P-gp pumping back out — risky for brain/CNS and oral exposure."
                    if pgp_flag
                    else f"Efflux ratio is {efflux_ratio:.2f} — no significant active efflux flag."
                )
            ),
            "chemist_detail": (
                f"Format={assay_format.upper()}, A={area} cm², t={t_sec:.0f} s. "
                f"Papp(A→B)={papp_ab:.2f}×10⁻⁶ cm/s"
                + (f", Papp(B→A)={papp_ba:.2f}×10⁻⁶ cm/s, ER={efflux_ratio:.2f}" if papp_ba is not None else "")
                + (f", Mass balance A→B={rec_ab:.1f}%" if rec_ab is not None else "")
                + (f", B→A={rec_ba:.1f}%" if rec_ba is not None else "")
                + "."
            ),
            "pbpk_override": {"fa": round(est_fa, 2)},
            "library_writeback": {
                "papp_ab": round(papp_ab, 2),
                "efflux_ratio": round(efflux_ratio, 2),
            },
        }

    if kind == "ppb":
        cb_vals: List[Tuple[float, float, float]] = []
        if csv_text.strip():
            for row in _parse_numeric_rows(csv_text, min_cols=2):
                cb_vals.append((row[0], row[1], row[2] if len(row) >= 3 else 0.0))
        if cb_vals:
            cb = float(np.mean([v[0] for v in cb_vals]))
            cp = float(np.mean([v[1] for v in cb_vals]))
            ct0 = float(np.mean([v[2] for v in cb_vals]))
        else:
            cb, cp, ct0 = float(c_buffer), float(c_plasma), float(c_t0)
        if cp <= 0 or cb < 0:
            raise ValueError("Plasma concentration must be > 0 and buffer concentration ≥ 0.")
        fup_raw = min(1.0, cb / cp)
        d_fac = max(1.0, float(dilution_factor or 1.0))
        if d_fac > 1.0 and 0.0 < fup_raw < 1.0:
            fup = (1.0 / d_fac) / (((1.0 / fup_raw) - 1.0) + (1.0 / d_fac))
        else:
            fup = fup_raw
        fup = max(0.0005, min(1.0, fup))
        pct_bound = (1.0 - fup) * 100.0
        recovery_pct = ((cb + cp) / ct0) * 100.0 if ct0 > 0 else None
        qc_ok = recovery_pct is None or (70.0 <= recovery_pct <= 130.0)
        verdict = "go" if (qc_ok and fup >= 0.05) else ("caution" if qc_ok else "stop")
        return {
            "assay_type": "ppb",
            "verdict": verdict,
            "decision_badge": (
                f"fup = {fup:.4f} ({pct_bound:.1f}% bound)"
                + ("" if qc_ok else " · Recovery QC Fail")
            ),
            "metrics": {
                "fup": round(fup, 4),
                "fup_raw": round(fup_raw, 4),
                "pct_bound": round(pct_bound, 2),
                "dilution_factor": d_fac,
                "recovery_pct": round(recovery_pct, 1) if recovery_pct is not None else None,
                "qc_pass": qc_ok,
            },
            "curve_points": [
                {"fraction": "Free (Unbound)", "pct": round(fup * 100.0, 2)},
                {"fraction": "Protein-Bound", "pct": round(pct_bound, 2)},
            ],
            "plain_summary": (
                f"Only {fup * 100:.2f}% of the molecule circulates free in blood plasma ({pct_bound:.1f}% bound to albumin/AGP). "
                + (
                    "Only unbound drug can reach the target protein or cross the blood-brain barrier."
                    if fup < 0.1
                    else "Good free fraction available for target engagement and tissue distribution."
                )
            ),
            "chemist_detail": (
                f"RED ratio C_buffer/C_plasma = {fup_raw:.4f}; dilution factor D={d_fac:g} → corrected fup={fup:.4f} "
                f"({pct_bound:.2f}% bound)"
                + (f"; mass recovery={recovery_pct:.1f}% ({'QC Pass' if qc_ok else 'Outside 70–130%'})" if recovery_pct is not None else "")
                + "."
            ),
            "pbpk_override": {"fup": round(fup, 4)},
            "library_writeback": {"fup": round(fup, 4)},
        }

    raise ValueError(f"Unsupported ADME assay_type '{assay_type}'.")


# ---------------------------------------------------------------------------
# 2. Plate QC & Potency Engine
# ---------------------------------------------------------------------------


def _parse_plate_matrix(csv_text: str) -> np.ndarray:
    rows: List[List[float]] = []
    for raw in (csv_text or "").strip().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in re.split(r"[,;\t]+", line) if p.strip() != ""]
        if not parts:
            continue
        # Skip leading well/row header label like A..H or "Well"
        first = parts[0]
        if first.lower() == "well" or (len(first) == 1 and first.upper() in "ABCDEFGH"):
            parts = parts[1:]
        nums: List[float] = []
        all_num = True
        for p in parts:
            try:
                nums.append(float(p))
            except ValueError:
                all_num = False
                break
        if all_num and len(nums) >= 4:
            # Skip integer header row 1..12
            if len(rows) == 0 and nums == [float(i) for i in range(1, len(nums) + 1)]:
                continue
            rows.append(nums)
    if len(rows) < 2:
        raise ValueError("Provide a numeric plate matrix CSV (e.g., 8 rows × 12 columns).")
    width = min(len(r) for r in rows)
    mat = np.array([r[:width] for r in rows], dtype=float)
    return mat


def fit_plate_potency_assay(
    assay_type: str,
    *,
    csv_text: str = "",
    pos_ctrl_col: int = 1,
    neg_ctrl_col: int = 12,
    hit_threshold_pct: float = 50.0,
    signal_direction: str = "inhibition",
    comparison_mode: str = "selectivity",
    label_a: str = "On-Target",
    label_b: str = "Off-Target",
    x_unit: str = "nM",
    y_unit: str = "% Activity",
    ic50_nm: float = 50.0,
    substrate_um: float = 50.0,
    km_um: float = 10.0,
    mechanism: str = "competitive",
    alpha: float = 1.0,
    enzyme_conc_nm: float = 0.0,
    drug_a_name: str = "Agent A",
    drug_b_name: str = "Agent B",
    unit_a: str = "nM",
    unit_b: str = "nM",
    synergy_goal: str = "efficacy",
) -> Dict[str, Any]:
    kind = (assay_type or "plate_qc").strip().lower()

    if kind == "plate_qc":
        mat = _parse_plate_matrix(csv_text)
        n_rows, n_cols = mat.shape
        pc_idx = max(0, min(n_cols - 1, int(pos_ctrl_col) - 1))
        nc_idx = max(0, min(n_cols - 1, int(neg_ctrl_col) - 1))
        if pc_idx == nc_idx:
            raise ValueError("Positive and negative control columns must differ.")
        pos = mat[:, pc_idx]
        neg = mat[:, nc_idx]
        mu_p, sd_p = float(np.mean(pos)), float(np.std(pos, ddof=1) if len(pos) > 1 else 0.0)
        mu_n, sd_n = float(np.mean(neg)), float(np.std(neg, ddof=1) if len(neg) > 1 else 0.0)
        denom = abs(mu_p - mu_n)
        if denom <= 1e-9:
            raise ValueError("Positive and negative controls have identical means.")
        z_prime = 1.0 - (3.0 * (sd_p + sd_n)) / denom
        sb_ratio = max(mu_p, mu_n) / max(1e-6, min(mu_p, mu_n))
        cv_pos = (sd_p / max(1e-6, abs(mu_p))) * 100.0
        cv_neg = (sd_n / max(1e-6, abs(mu_n))) * 100.0

        row_labels = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        wells: List[Dict[str, Any]] = []
        edge_effects: List[float] = []
        interior_effects: List[float] = []
        hits: List[Dict[str, Any]] = []

        for r in range(n_rows):
            for c in range(n_cols):
                raw_v = float(mat[r, c])
                pct_eff = ((mu_n - raw_v) / denom) * 100.0 if signal_direction == "inhibition" else ((raw_v - mu_n) / denom) * 100.0
                if signal_direction == "inhibition" and mu_p > mu_n:
                    pct_eff = ((raw_v - mu_n) / denom) * 100.0
                role = "pos_ctrl" if c == pc_idx else ("neg_ctrl" if c == nc_idx else "sample")
                is_hit = role == "sample" and pct_eff >= float(hit_threshold_pct)
                wid = f"{row_labels[r]}{c + 1}"
                wells.append({
                    "well": wid,
                    "row": r,
                    "col": c,
                    "role": role,
                    "raw": round(raw_v, 1),
                    "pct_effect": round(pct_eff, 1),
                    "is_hit": is_hit,
                })
                if role == "sample":
                    if r == 0 or r == n_rows - 1:
                        edge_effects.append(raw_v)
                    else:
                        interior_effects.append(raw_v)
                if is_hit:
                    hits.append({"well": wid, "raw": round(raw_v, 1), "pct_effect": round(pct_eff, 1)})

        hits.sort(key=lambda h: h["pct_effect"], reverse=True)
        edge_delta_pct = 0.0
        if edge_effects and interior_effects:
            m_edge = float(np.mean(edge_effects))
            m_int = float(np.mean(interior_effects))
            edge_delta_pct = ((m_edge - m_int) / max(1e-6, abs(m_int))) * 100.0
        edge_flag = abs(edge_delta_pct) >= 15.0

        if z_prime >= 0.5 and not edge_flag:
            verdict, q_label = "go", "Excellent HTS Plate"
        elif z_prime >= 0.5:
            verdict, q_label = "caution", "Pass Z' · Edge Effect"
        elif z_prime >= 0.0:
            verdict, q_label = "caution", "Marginal Assay Window"
        else:
            verdict, q_label = "stop", "Failed QC (Z' < 0)"

        return {
            "assay_type": "plate_qc",
            "verdict": verdict,
            "decision_badge": f"Z' = {z_prime:.2f} · {q_label} · {len(hits)} Hits",
            "metrics": {
                "z_prime": round(z_prime, 3),
                "sb_ratio": round(sb_ratio, 2),
                "cv_pos_pct": round(cv_pos, 1),
                "cv_neg_pct": round(cv_neg, 1),
                "edge_delta_pct": round(edge_delta_pct, 1),
                "edge_flag": edge_flag,
                "hit_count": len(hits),
                "hit_threshold_pct": float(hit_threshold_pct),
                "n_rows": n_rows,
                "n_cols": n_cols,
            },
            "wells": wells,
            "hits": hits[:24],
            "plain_summary": (
                f"Plate quality Z' = {z_prime:.2f} ({q_label.lower()}; ≥ 0.50 is HTS screening grade) with "
                f"{len(hits)} sample wells exceeding {hit_threshold_pct:.0f}% effect."
                + (
                    f" Edge rows (A & H) shifted {edge_delta_pct:+.1f}% vs. interior — check plate sealing/evaporation."
                    if edge_flag
                    else " No significant row evaporation edge drift detected."
                )
            ),
            "chemist_detail": (
                f"Matrix {n_rows}×{n_cols}: Pos col {pc_idx+1} (µ={mu_p:.1f}, σ={sd_p:.1f}, CV={cv_pos:.1f}%), "
                f"Neg col {nc_idx+1} (µ={mu_n:.1f}, σ={sd_n:.1f}, CV={cv_neg:.1f}%), S/B={sb_ratio:.2f}, "
                f"Z'={z_prime:.3f}, Edge Δ={edge_delta_pct:+.1f}%."
            ),
            "library_writeback": {},
        }

    if kind == "paired_dr":
        pts = _parse_numeric_rows(csv_text, min_cols=3)
        if len(pts) < 4:
            raise ValueError("Provide at least 4 (conc, resp_a, resp_b) rows.")
        pts.sort(key=lambda r: r[0])
        x = np.array([r[0] for r in pts], dtype=float)
        ya = np.array([r[1] for r in pts], dtype=float)
        yb = np.array([r[2] for r in pts], dtype=float)
        if np.any(x <= 0):
            raise ValueError("Concentrations must be positive for 4PL log-dose fitting.")

        ba, ta, ica, ha, r2a = _fit_4pl_curve(x, ya)
        bb, tb, icb, hb, r2b = _fit_4pl_curve(x, yb)
        fold_ratio = icb / max(1e-9, ica)
        log10_ratio = math.log10(max(1e-9, fold_ratio))
        pic50_a = 9.0 - math.log10(max(1e-9, ica)) if x_unit.lower() == "nm" else None

        is_res = comparison_mode == "resistance"
        if is_res:
            if fold_ratio <= 3.0:
                verdict, v_lbl = "go", "Resilient (Low RF)"
            elif fold_ratio <= 10.0:
                verdict, v_lbl = "caution", "Moderate Shift"
            else:
                verdict, v_lbl = "stop", "Strong Resistance"
            badge = f"RF = {fold_ratio:.1f}× ({v_lbl})"
        else:
            if fold_ratio >= 20.0:
                verdict, v_lbl = "go", "Wide Window"
            elif fold_ratio >= 5.0:
                verdict, v_lbl = "caution", "Moderate Margin"
            else:
                verdict, v_lbl = "stop", "Narrow Selectivity"
            badge = f"SI = {fold_ratio:.1f}× ({v_lbl})"

        lx_min = math.log10(float(np.min(x))) - 0.15
        lx_max = math.log10(float(np.max(x))) + 0.15
        x_grid = np.logspace(lx_min, lx_max, 45)
        fit_a = _four_pl(x_grid, ba, ta, ica, ha)
        fit_b = _four_pl(x_grid, bb, tb, icb, hb)
        curve_points = [
            {
                "log_x": round(float(math.log10(x_grid[i])), 4),
                "conc": round(float(x_grid[i]), 4),
                "fit_a": round(float(fit_a[i]), 2),
                "fit_b": round(float(fit_b[i]), 2),
            }
            for i in range(len(x_grid))
        ]
        obs_points = [
            {
                "log_x": round(float(math.log10(x[i])), 4),
                "conc": round(float(x[i]), 4),
                "obs_a": round(float(ya[i]), 2),
                "obs_b": round(float(yb[i]), 2),
            }
            for i in range(len(x))
        ]
        wb: Dict[str, Any] = {}
        if x_unit.lower() == "nm":
            wb["ic50_nm"] = round(ica, 2)
        if is_res:
            wb["resistance_factor"] = round(fold_ratio, 2)
        else:
            wb["selectivity_index"] = round(fold_ratio, 2)
        return {
            "assay_type": "paired_dr",
            "verdict": verdict,
            "decision_badge": badge,
            "metrics": {
                "comparison_mode": comparison_mode,
                "label_a": label_a,
                "label_b": label_b,
                "x_unit": x_unit,
                "y_unit": y_unit,
                "ic50_a": round(ica, 3),
                "ic50_b": round(icb, 3),
                "hill_a": round(ha, 2),
                "hill_b": round(hb, 2),
                "r2_a": round(r2a, 4),
                "r2_b": round(r2b, 4),
                "fold_ratio": round(fold_ratio, 2),
                "log10_ratio": round(log10_ratio, 2),
                "pic50_a": round(pic50_a, 2) if pic50_a is not None else None,
            },
            "obs_points": obs_points,
            "curve_points": curve_points,
            "plain_summary": (
                f"{label_a} hits 50% at {ica:.2f} {x_unit} vs. {label_b} at {icb:.2f} {x_unit} "
                f"({fold_ratio:.1f}× {'resistance shift' if is_res else 'selectivity window'})."
            ),
            "chemist_detail": (
                f"Paired 4PL fit — {label_a}: IC50/GR50={ica:.3g} {x_unit}, Hill={ha:.2f}, R²={r2a:.4f}; "
                f"{label_b}: IC50/GR50={icb:.3g} {x_unit}, Hill={hb:.2f}, R²={r2b:.4f}; "
                f"{'RF' if is_res else 'SI'} = {fold_ratio:.2f}× (Δlog = {log10_ratio:.2f})."
            ),
            "library_writeback": wb,
        }

    if kind == "enzymology":
        ic50 = max(1e-4, float(ic50_nm))
        s_val = max(0.0, float(substrate_um))
        km = max(1e-6, float(km_um))
        mech = (mechanism or "competitive").strip().lower()
        sk = s_val / km
        if mech == "competitive":
            cp_factor = 1.0 + sk
        elif mech == "uncompetitive":
            cp_factor = 1.0 + (km / max(1e-6, s_val))
        else:
            alp = max(0.01, float(alpha or 1.0))
            cp_factor = (sk + 1.0) / (sk / alp + 1.0) if s_val > 0 else 1.0
        ki_cp = ic50 / max(1e-6, cp_factor)
        pki = 9.0 - math.log10(max(1e-9, ki_cp))

        e_nm = max(0.0, float(enzyme_conc_nm or 0.0))
        tight_flag = e_nm > 0 and ic50 < 10.0 * e_nm
        morrison_ki_app: Optional[float] = None
        morrison_ki: Optional[float] = None
        morrison_r2: Optional[float] = None
        curve_points: List[Dict[str, Any]] = []
        obs_points: List[Dict[str, Any]] = []

        if e_nm > 0 and csv_text.strip():
            pts = _parse_numeric_rows(csv_text, min_cols=2)
            if len(pts) >= 4:
                pts.sort(key=lambda r: r[0])
                i_conc = np.array([r[0] for r in pts], dtype=float)
                v_frac = np.array([r[1] for r in pts], dtype=float)
                if float(np.max(v_frac)) > 2.0:
                    v_frac = v_frac / 100.0

                def _morrison(ii: np.ndarray, ki_app: float) -> np.ndarray:
                    b_term = e_nm + ii + ki_app
                    disc = np.maximum(0.0, b_term * b_term - 4.0 * e_nm * ii)
                    return np.clip(1.0 - (b_term - np.sqrt(disc)) / (2.0 * e_nm), 0.0, 1.05)

                try:
                    popt, _ = curve_fit(
                        _morrison,
                        i_conc,
                        v_frac,
                        p0=[max(0.05, ic50 * 0.4)],
                        bounds=([1e-4], [max(1000.0, ic50 * 50.0)]),
                        maxfev=5000,
                    )
                    morrison_ki_app = float(popt[0])
                except Exception:
                    morrison_ki_app = max(0.05, ic50 - 0.5 * e_nm)
                morrison_ki = morrison_ki_app / max(1e-6, cp_factor)
                morrison_r2 = _r2_score(v_frac, _morrison(i_conc, morrison_ki_app))
                lx_min = math.log10(max(1e-3, float(np.min(i_conc)))) - 0.15
                lx_max = math.log10(float(np.max(i_conc))) + 0.15
                xg = np.logspace(lx_min, lx_max, 45)
                yg = _morrison(xg, morrison_ki_app)
                curve_points = [
                    {"log_x": round(float(math.log10(xg[j])), 4), "conc": round(float(xg[j]), 3), "fit_frac": round(float(yg[j]), 4)}
                    for j in range(len(xg))
                ]
                obs_points = [
                    {"log_x": round(float(math.log10(i_conc[j])), 4), "conc": round(float(i_conc[j]), 3), "obs_frac": round(float(v_frac[j]), 4)}
                    for j in range(len(i_conc))
                ]

        best_ki = morrison_ki if morrison_ki is not None else ki_cp
        best_pki = 9.0 - math.log10(max(1e-9, best_ki))
        verdict = "go" if best_ki <= 50.0 else ("caution" if best_ki <= 500.0 else "stop")
        return {
            "assay_type": "enzymology",
            "verdict": verdict,
            "decision_badge": (
                f"Ki = {best_ki:.2f} nM (pKi {best_pki:.2f})"
                + (" · Morrison Tight" if tight_flag else " · Cheng-Prusoff")
            ),
            "metrics": {
                "ic50_nm": round(ic50, 2),
                "substrate_um": s_val,
                "km_um": km,
                "substrate_km_ratio": round(sk, 2),
                "mechanism": mech,
                "cheng_prusoff_ki_nm": round(ki_cp, 3),
                "cheng_prusoff_pki": round(pki, 2),
                "enzyme_conc_nm": e_nm,
                "tight_binding_regime": tight_flag,
                "morrison_ki_app_nm": round(morrison_ki_app, 3) if morrison_ki_app is not None else None,
                "morrison_ki_nm": round(morrison_ki, 3) if morrison_ki is not None else None,
                "morrison_r2": round(morrison_r2, 4) if morrison_r2 is not None else None,
            },
            "obs_points": obs_points,
            "curve_points": curve_points,
            "plain_summary": (
                f"Converting IC50 ({ic50:.1f} nM at [S]/Km = {sk:.2f}) yields true binding Ki = {best_ki:.2f} nM (pKi {best_pki:.2f}). "
                + (
                    f"Because IC50 is close to enzyme concentration ({e_nm:.1f} nM), Morrison tight-binding correction was applied to avoid underestimating potency."
                    if tight_flag and morrison_ki is not None
                    else "Classical Cheng–Prusoff relation accurately removes substrate competition bias."
                )
            ),
            "chemist_detail": (
                f"Mechanism={mech}, [S]={s_val:g} µM, Km={km:g} µM (factor={cp_factor:.2f}) → "
                f"Cheng–Prusoff Ki={ki_cp:.3f} nM (pKi={pki:.2f})"
                + (
                    f"; Morrison [E]={e_nm:g} nM → Ki,app={morrison_ki_app:.3f} nM, Ki={morrison_ki:.3f} nM (R²={morrison_r2:.4f})."
                    if morrison_ki is not None and morrison_ki_app is not None and morrison_r2 is not None
                    else "."
                )
            ),
            "library_writeback": {"ki_nm": round(best_ki, 3)},
        }

    if kind == "dsf":
        pts = _parse_numeric_rows(csv_text, min_cols=3)
        if len(pts) < 6:
            raise ValueError("Provide at least 6 (temp_c, apo_rfu, ligand_rfu) rows.")
        pts.sort(key=lambda r: r[0])
        temp = np.array([r[0] for r in pts], dtype=float)
        apo = np.array([r[1] for r in pts], dtype=float)
        lig = np.array([r[2] for r in pts], dtype=float)

        def _boltz(tt: np.ndarray, lo: float, hi: float, tm: float, slope: float) -> np.ndarray:
            z = np.clip((tm - tt) / max(0.15, slope), -40.0, 40.0)
            return lo + (hi - lo) / (1.0 + np.exp(z))

        def _fit_tm(yy: np.ndarray) -> Tuple[float, float, np.ndarray]:
            lo_g, hi_g = float(np.min(yy)), float(np.max(yy))
            deriv = np.gradient(yy, temp)
            tm_g = float(temp[int(np.argmax(deriv))])
            try:
                popt, _ = curve_fit(
                    _boltz,
                    temp,
                    yy,
                    p0=[lo_g, hi_g, tm_g, 2.2],
                    bounds=([lo_g - 0.5 * abs(hi_g - lo_g), lo_g, float(temp[0]), 0.3], [hi_g, hi_g + 0.5 * abs(hi_g - lo_g), float(temp[-1]), 12.0]),
                    maxfev=5000,
                )
                pred = _boltz(temp, *popt)
                return float(popt[2]), _r2_score(yy, pred), deriv
            except Exception:
                return tm_g, 0.0, deriv

        tm_apo, r2_apo, d_apo = _fit_tm(apo)
        tm_lig, r2_lig, d_lig = _fit_tm(lig)
        delta_tm = tm_lig - tm_apo

        if delta_tm >= 3.0:
            verdict, b_lbl = "go", "Strong Stabilizer (Direct Binder)"
        elif delta_tm >= 1.0:
            verdict, b_lbl = "caution", "Moderate Shift (Confirm)"
        elif delta_tm <= -1.0:
            verdict, b_lbl = "stop", "Destabilizer / Aggregation"
        else:
            verdict, b_lbl = "caution", "No Significant Shift"

        curve_points = [
            {
                "temp_c": round(float(temp[i]), 2),
                "apo_rfu": round(float(apo[i]), 4),
                "ligand_rfu": round(float(lig[i]), 4),
                "apo_deriv": round(float(d_apo[i]), 4),
                "ligand_deriv": round(float(d_lig[i]), 4),
            }
            for i in range(len(temp))
        ]
        return {
            "assay_type": "dsf",
            "verdict": verdict,
            "decision_badge": f"ΔTm = {delta_tm:+.2f} °C ({b_lbl})",
            "metrics": {
                "tm_apo_c": round(tm_apo, 2),
                "tm_ligand_c": round(tm_lig, 2),
                "delta_tm_c": round(delta_tm, 2),
                "r2_apo": round(r2_apo, 4),
                "r2_ligand": round(r2_lig, 4),
                "binding_verdict": b_lbl,
            },
            "curve_points": curve_points,
            "plain_summary": (
                f"Adding the ligand shifts protein melting temperature from {tm_apo:.1f} °C to {tm_lig:.1f} °C "
                f"(ΔTm = {delta_tm:+.2f} °C). "
                + (
                    "Strong thermal stabilization confirms direct physical target engagement."
                    if delta_tm >= 3.0
                    else "Small or weak shift — verify binding orthogonally with ITC/SPR or higher dose."
                )
            ),
            "chemist_detail": (
                f"Boltzmann melt fit — Apo Tm={tm_apo:.2f} °C (R²={r2_apo:.4f}), "
                f"Ligand Tm={tm_lig:.2f} °C (R²={r2_lig:.4f}), ΔTm={delta_tm:+.2f} °C."
            ),
            "library_writeback": {"tm_shift_c": round(delta_tm, 2)},
        }

    if kind == "synergy":
        return _fit_synergy_matrix(
            csv_text=csv_text,
            drug_a_name=drug_a_name,
            drug_b_name=drug_b_name,
            unit_a=unit_a,
            unit_b=unit_b,
            synergy_goal=synergy_goal,
        )

    raise ValueError(f"Unsupported plate/potency assay_type '{assay_type}'.")


def _parse_synergy_matrix(csv_text: str) -> Tuple[List[float], List[float], np.ndarray]:
    lines = [ln.strip() for ln in (csv_text or "").splitlines() if ln.strip()]
    if len(lines) < 3:
        raise ValueError("Provide a combination matrix CSV with header row of Agent B doses and >= 2 Agent A dose rows.")
    sep = "\t" if "\t" in lines[0] else ","
    header_parts = [p.strip() for p in lines[0].split(sep)]
    if len(header_parts) < 3:
        raise ValueError("Header row needs a label column followed by at least 2 Agent B concentrations (e.g. conc_a\\conc_b,0,1,5,20).")
    doses_b: List[float] = []
    for tok in header_parts[1:]:
        try:
            doses_b.append(float(tok))
        except Exception as exc:
            raise ValueError(f"Invalid Agent B concentration '{tok}' in header row.") from exc

    doses_a: List[float] = []
    rows_vals: List[List[float]] = []
    for ln in lines[1:]:
        parts = [p.strip() for p in ln.split(sep)]
        if len(parts) < len(doses_b) + 1:
            continue
        try:
            da = float(parts[0])
            vals = [float(p) for p in parts[1 : 1 + len(doses_b)]]
        except Exception:
            continue
        doses_a.append(da)
        rows_vals.append(vals)

    if len(doses_a) < 2:
        raise ValueError("Need at least 2 valid numeric Agent A rows.")
    return doses_a, doses_b, np.array(rows_vals, dtype=float)


def _mono_conc_for_effect(
    target_eff: float,
    doses: List[float],
    effs: List[float],
    fit_params: Optional[Tuple[float, float, float, float]] = None,
) -> Optional[float]:
    if target_eff <= 0:
        return 0.0
    if fit_params is not None:
        b, t, ic50, hill = fit_params
        if b < target_eff < t and hill > 0.05 and ic50 > 0:
            ratio = (t - target_eff) / max(1e-9, target_eff - b)
            if ratio > 0:
                return float(ic50 * (ratio ** (1.0 / hill)))
    # Piecewise-linear monotone fallback
    pairs = sorted(zip(doses, effs), key=lambda p: p[0])
    for i in range(len(pairs) - 1):
        d1, e1 = pairs[i]
        d2, e2 = pairs[i + 1]
        if (e1 <= target_eff <= e2) or (e2 <= target_eff <= e1):
            if abs(e2 - e1) < 1e-6:
                return 0.5 * (d1 + d2)
            frac = (target_eff - e1) / (e2 - e1)
            return float(max(0.0, d1 + frac * (d2 - d1)))
    return None


def _fit_synergy_matrix(
    *,
    csv_text: str,
    drug_a_name: str,
    drug_b_name: str,
    unit_a: str,
    unit_b: str,
    synergy_goal: str,
) -> Dict[str, Any]:
    doses_a, doses_b, mat = _parse_synergy_matrix(csv_text)
    n_a, n_b = mat.shape
    goal = (synergy_goal or "efficacy").strip().lower()

    # Locate zero-dose baselines if present (default index 0)
    idx_a0 = next((i for i, d in enumerate(doses_a) if abs(d) < 1e-12), 0)
    idx_b0 = next((j for j, d in enumerate(doses_b) if abs(d) < 1e-12), 0)

    # Fit 4PL monotherapy curves for Loewe additivity
    mono_a_d = [doses_a[i] for i in range(n_a) if doses_a[i] > 0]
    mono_a_e = [float(mat[i, idx_b0]) for i in range(n_a) if doses_a[i] > 0]
    mono_b_d = [doses_b[j] for j in range(n_b) if doses_b[j] > 0]
    mono_b_e = [float(mat[idx_a0, j]) for j in range(n_b) if doses_b[j] > 0]

    fit_a: Optional[Tuple[float, float, float, float]] = None
    fit_b: Optional[Tuple[float, float, float, float]] = None
    if len(mono_a_d) >= 4 and max(mono_a_e) - min(mono_a_e) >= 15.0:
        try:
            ba, ta, ica, ha, r2a = _fit_4pl_curve(np.array(mono_a_d), np.array(mono_a_e))
            if r2a >= 0.7:
                fit_a = (ba, ta, ica, ha)
        except Exception:
            fit_a = None
    if len(mono_b_d) >= 4 and max(mono_b_e) - min(mono_b_e) >= 15.0:
        try:
            bb, tb, icb, hb, r2b = _fit_4pl_curve(np.array(mono_b_d), np.array(mono_b_e))
            if r2b >= 0.7:
                fit_b = (bb, tb, icb, hb)
        except Exception:
            fit_b = None

    def _solve_loewe(da: float, db: float, ea_obs: float, eb_obs: float) -> float:
        lo_e = max(ea_obs, eb_obs, 0.0)
        hi_e = min(99.5, max(lo_e + 1.0, max(mono_a_e or [0.0]) + max(mono_b_e or [0.0]), 99.5))
        # Bisect E such that da / IC_E(A) + db / IC_E(B) == 1
        lo, hi = 1.0, 99.0
        for _ in range(28):
            mid = 0.5 * (lo + hi)
            ca = _mono_conc_for_effect(mid, doses_a, list(mat[:, idx_b0]), fit_a)
            cb = _mono_conc_for_effect(mid, doses_b, list(mat[idx_a0, :]), fit_b)
            ci = 0.0
            valid = False
            if ca is not None and ca > 1e-9:
                ci += da / ca
                valid = True
            if cb is not None and cb > 1e-9:
                ci += db / cb
                valid = True
            if not valid:
                break
            if ci > 1.0:
                lo = mid
            else:
                hi = mid
        return float(max(0.0, min(100.0, 0.5 * (lo + hi) if hi >= lo else hi_e)))

    matrix_cells: List[Dict[str, Any]] = []
    bliss_vals: List[float] = []
    hsa_vals: List[float] = []
    loewe_vals: List[float] = []
    best_syn = None
    best_ant = None

    for i in range(n_a):
        for j in range(n_b):
            da = doses_a[i]
            db = doses_b[j]
            obs = float(mat[i, j])
            e_a = float(mat[i, idx_b0])
            e_b = float(mat[idx_a0, j])
            is_mono = (da == 0) or (db == 0)

            fa = max(0.0, min(1.0, e_a / 100.0))
            fb = max(0.0, min(1.0, e_b / 100.0))
            bliss_exp = (fa + fb - fa * fb) * 100.0
            bliss_exc = 0.0 if is_mono else (obs - bliss_exp)
            hsa_exc = 0.0 if is_mono else (obs - max(e_a, e_b))
            loewe_exp = obs if is_mono else _solve_loewe(da, db, e_a, e_b)
            loewe_exc = 0.0 if is_mono else (obs - loewe_exp)

            if not is_mono:
                bliss_vals.append(bliss_exc)
                hsa_vals.append(hsa_exc)
                loewe_vals.append(loewe_exc)
                entry_lbl = f"{da:g} {unit_a} + {db:g} {unit_b} ({bliss_exc:+.1f})"
                if best_syn is None or bliss_exc > best_syn[0]:
                    best_syn = (bliss_exc, entry_lbl)
                if best_ant is None or bliss_exc < best_ant[0]:
                    best_ant = (bliss_exc, entry_lbl)

            matrix_cells.append(
                {
                    "row": i,
                    "col": j,
                    "conc_a": round(da, 4),
                    "conc_b": round(db, 4),
                    "obs_pct": round(obs, 1),
                    "bliss_expected": round(bliss_exp, 1),
                    "bliss_excess": round(bliss_exc, 1),
                    "hsa_excess": round(hsa_exc, 1),
                    "loewe_excess": round(loewe_exc, 1),
                    "is_monotherapy": bool(is_mono),
                }
            )

    mean_bliss = float(np.mean(bliss_vals)) if bliss_vals else 0.0
    max_bliss = float(np.max(bliss_vals)) if bliss_vals else 0.0
    min_bliss = float(np.min(bliss_vals)) if bliss_vals else 0.0
    mean_hsa = float(np.mean(hsa_vals)) if hsa_vals else 0.0
    mean_loewe = float(np.mean(loewe_vals)) if loewe_vals else 0.0

    if goal == "safener":
        if mean_bliss <= -10.0:
            verdict, iclass = "go", "Effective Safening"
        elif mean_bliss >= 10.0:
            verdict, iclass = "stop", "Increased Crop Injury"
        else:
            verdict, iclass = "caution", "Minimal Safening"
        badge = f"Bliss Δ = {mean_bliss:+.1f} · {iclass}"
        plain = (
            f"Co-applying {drug_b_name} with {drug_a_name} shifted crop injury by mean Bliss {mean_bliss:+.1f}% "
            f"(peak rescue {min_bliss:+.1f}%). "
            + (
                "Strong safener protection reduces injury well below expected additivity."
                if verdict == "go"
                else "Check safener rate ratio — injury reduction did not reach the −10% protection threshold."
            )
        )
    else:
        if mean_bliss >= 10.0:
            verdict, iclass = "go", "Synergistic"
        elif mean_bliss <= -10.0:
            verdict, iclass = "stop", "Antagonistic"
        else:
            verdict, iclass = "caution", "Additive"
        badge = f"Bliss = {mean_bliss:+.1f} · {iclass}"
        plain = (
            f"{drug_a_name} + {drug_b_name} yields mean Bliss excess {mean_bliss:+.1f}% "
            f"(HSA {mean_hsa:+.1f}%, Loewe {mean_loewe:+.1f}%), classified as {iclass.lower()}. "
            + (
                f"Peak synergy at {best_syn[1]}." if best_syn and mean_bliss >= 0 else f"Strongest antagonism at {best_ant[1]}." if best_ant else ""
            )
        )

    detail = (
        f"Matrix {n_a}×{n_b} ({len(bliss_vals)} combination wells) · Goal={goal} · "
        f"Bliss mean/min/max={mean_bliss:+.1f}/{min_bliss:+.1f}/{max_bliss:+.1f} · "
        f"HSA mean={mean_hsa:+.1f} · Loewe mean={mean_loewe:+.1f} · "
        f"4PL fits A={'yes' if fit_a else 'fallback'}, B={'yes' if fit_b else 'fallback'}."
    )

    return {
        "assay_type": "synergy",
        "verdict": verdict,
        "decision_badge": badge,
        "metrics": {
            "drug_a_name": drug_a_name,
            "drug_b_name": drug_b_name,
            "unit_a": unit_a,
            "unit_b": unit_b,
            "synergy_goal": goal,
            "interaction_class": iclass,
            "mean_bliss": round(mean_bliss, 2),
            "max_bliss": round(max_bliss, 2),
            "min_bliss": round(min_bliss, 2),
            "mean_hsa": round(mean_hsa, 2),
            "mean_loewe": round(mean_loewe, 2),
            "most_synergistic_pair": best_syn[1] if best_syn else "—",
            "most_antagonistic_pair": best_ant[1] if best_ant else "—",
            "n_combo_wells": len(bliss_vals),
        },
        "doses_a": [round(d, 4) for d in doses_a],
        "doses_b": [round(d, 4) for d in doses_b],
        "matrix_cells": matrix_cells,
        "plain_summary": plain,
        "chemist_detail": detail,
        "library_writeback": {},
    }


# ---------------------------------------------------------------------------
# 3. Env-Fate Assays Engine (OECD 307 / 106 / 111)
# ---------------------------------------------------------------------------


def _focus_chi2_err_pct(obs: np.ndarray, pred: np.ndarray, n_params: int) -> float:
    df = max(1, len(obs) - n_params)
    chi_crit = float(chi2_dist.ppf(0.95, df))
    valid = pred > 1e-6
    if not np.any(valid):
        return 100.0
    stat = float(np.sum(((obs[valid] - pred[valid]) ** 2) / np.maximum(1.0, obs[valid] ** 2)))
    err = math.sqrt(max(0.0, stat / max(1e-6, chi_crit))) * 100.0
    return round(min(100.0, err), 2)


def _solve_decay_time(fn, target_frac: float, m0: float, t_max: float = 5000.0) -> Optional[float]:
    target = m0 * target_frac
    lo, hi = 0.0, 1.0
    while hi < t_max and fn(hi) > target:
        hi *= 2.0
    if fn(hi) > target:
        return None
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        if fn(mid) > target:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def fit_env_fate_assay(
    assay_type: str,
    *,
    csv_text: str = "",
    oc_pct: float = 2.0,
    smiles: str = "",
) -> Dict[str, Any]:
    kind = (assay_type or "focus_dt50").strip().lower()

    if kind == "focus_dt50":
        pts = _parse_numeric_rows(csv_text, min_cols=2)
        if len(pts) < 4:
            raise ValueError("Provide at least 4 (time_d, residue_pct) rows.")
        pts.sort(key=lambda r: r[0])
        t = np.array([r[0] for r in pts], dtype=float)
        y = np.array([r[1] for r in pts], dtype=float)
        m0_guess = float(max(1.0, y[0]))

        # SFO: M0 * exp(-k*t)
        def _sfo(tt: np.ndarray, m0: float, k: float) -> np.ndarray:
            return m0 * np.exp(-k * tt)

        try:
            p_sfo, _ = curve_fit(_sfo, t, y, p0=[m0_guess, 0.05], bounds=([50.0, 1e-5], [130.0, 5.0]), maxfev=5000)
            m0_s, k_s = [float(v) for v in p_sfo]
        except Exception:
            m0_s, k_s = m0_guess, 0.05
        pred_sfo = _sfo(t, m0_s, k_s)
        dt50_sfo = math.log(2.0) / max(1e-6, k_s)
        dt90_sfo = math.log(10.0) / max(1e-6, k_s)
        sfo_info = {
            "model": "SFO",
            "dt50_days": round(dt50_sfo, 1),
            "dt90_days": round(dt90_sfo, 1),
            "r2": round(_r2_score(y, pred_sfo), 4),
            "chi2_err_pct": _focus_chi2_err_pct(y, pred_sfo, 2),
            "params": {"M0": round(m0_s, 1), "k": round(k_s, 5)},
        }

        # FOMC: M0 * (t/beta + 1)^(-alpha)
        def _fomc(tt: np.ndarray, m0: float, alpha_v: float, beta_v: float) -> np.ndarray:
            return m0 * np.power(np.maximum(1e-6, tt / beta_v + 1.0), -alpha_v)

        try:
            p_fomc, _ = curve_fit(
                _fomc,
                t,
                y,
                p0=[m0_guess, 1.5, 25.0],
                bounds=([50.0, 0.05, 0.1], [130.0, 30.0, 2000.0]),
                maxfev=6000,
            )
            m0_f, alp_f, bet_f = [float(v) for v in p_fomc]
        except Exception:
            m0_f, alp_f, bet_f = m0_s, 5.0, max(1.0, 5.0 / max(1e-4, k_s))
        pred_fomc = _fomc(t, m0_f, alp_f, bet_f)
        dt50_fomc = bet_f * (2.0 ** (1.0 / alp_f) - 1.0)
        dt90_fomc = bet_f * (10.0 ** (1.0 / alp_f) - 1.0)
        fomc_info = {
            "model": "FOMC",
            "dt50_days": round(min(2000.0, dt50_fomc), 1),
            "dt90_days": round(min(5000.0, dt90_fomc), 1),
            "r2": round(_r2_score(y, pred_fomc), 4),
            "chi2_err_pct": _focus_chi2_err_pct(y, pred_fomc, 3),
            "params": {"M0": round(m0_f, 1), "alpha": round(alp_f, 3), "beta": round(bet_f, 2)},
        }

        # DFOP: M0 * (g * exp(-k1*t) + (1-g) * exp(-k2*t))
        def _dfop(tt: np.ndarray, m0: float, g: float, k1: float, k2: float) -> np.ndarray:
            return m0 * (g * np.exp(-k1 * tt) + (1.0 - g) * np.exp(-k2 * tt))

        try:
            p_dfop, _ = curve_fit(
                _dfop,
                t,
                y,
                p0=[m0_guess, 0.55, 0.12, 0.008],
                bounds=([50.0, 0.02, 1e-4, 1e-5], [130.0, 0.98, 5.0, 1.0]),
                maxfev=8000,
            )
            m0_d, g_d, k1_d, k2_d = [float(v) for v in p_dfop]
        except Exception:
            m0_d, g_d, k1_d, k2_d = m0_s, 0.5, k_s * 1.3, k_s * 0.7
        pred_dfop = _dfop(t, m0_d, g_d, k1_d, k2_d)
        dt50_dfop = _solve_decay_time(lambda tv: float(_dfop(np.array([tv]), m0_d, g_d, k1_d, k2_d)[0]), 0.5, m0_d)
        dt90_dfop = _solve_decay_time(lambda tv: float(_dfop(np.array([tv]), m0_d, g_d, k1_d, k2_d)[0]), 0.1, m0_d)
        dfop_info = {
            "model": "DFOP",
            "dt50_days": round(dt50_dfop, 1) if dt50_dfop is not None else None,
            "dt90_days": round(dt90_dfop, 1) if dt90_dfop is not None else None,
            "r2": round(_r2_score(y, pred_dfop), 4),
            "chi2_err_pct": _focus_chi2_err_pct(y, pred_dfop, 4),
            "params": {"M0": round(m0_d, 1), "g": round(g_d, 3), "k1": round(k1_d, 5), "k2": round(k2_d, 5)},
        }

        models = [sfo_info, fomc_info, dfop_info]
        best_biphasic = min([fomc_info, dfop_info], key=lambda m: m["chi2_err_pct"])
        if sfo_info["chi2_err_pct"] <= 15.0 and (sfo_info["chi2_err_pct"] - best_biphasic["chi2_err_pct"]) <= 3.0:
            rec = sfo_info
        else:
            rec = min(models, key=lambda m: m["chi2_err_pct"])

        dt50_best = float(rec["dt50_days"] or sfo_info["dt50_days"])
        if dt50_best > 180.0:
            p_class, verdict = "Very Persistent (vP > 180 d)", "stop"
        elif dt50_best > 120.0:
            p_class, verdict = "Persistent (P > 120 d)", "stop"
        elif dt50_best > 40.0:
            p_class, verdict = "Moderately Persistent", "caution"
        else:
            p_class, verdict = "Non-Persistent", "go"

        t_grid = np.linspace(0.0, max(float(t[-1]), 30.0), 40)
        curve_points = [
            {
                "time_d": round(float(tv), 2),
                "sfo_pct": round(float(_sfo(np.array([tv]), m0_s, k_s)[0]), 2),
                "fomc_pct": round(float(_fomc(np.array([tv]), m0_f, alp_f, bet_f)[0]), 2),
                "dfop_pct": round(float(_dfop(np.array([tv]), m0_d, g_d, k1_d, k2_d)[0]), 2),
            }
            for tv in t_grid
        ]
        obs_points = [
            {"time_d": round(float(t[i]), 2), "obs_pct": round(float(y[i]), 2)}
            for i in range(len(t))
        ]
        return {
            "assay_type": "focus_dt50",
            "verdict": verdict,
            "decision_badge": f"{rec['model']} DT50 = {dt50_best:.1f} d · {p_class}",
            "metrics": {
                "recommended_model": rec["model"],
                "dt50_days": round(dt50_best, 1),
                "dt90_days": rec["dt90_days"],
                "persistence_class": p_class,
                "best_chi2_err_pct": rec["chi2_err_pct"],
            },
            "models": models,
            "obs_points": obs_points,
            "curve_points": curve_points,
            "plain_summary": (
                f"Best FOCUS fit is {rec['model']} giving soil half-life DT50 = {dt50_best:.1f} days "
                f"(DT90 = {rec['dt90_days'] if rec['dt90_days'] is not None else '>5000'} days). "
                f"Persistence tier: {p_class}."
            ),
            "chemist_detail": (
                f"SFO DT50={sfo_info['dt50_days']}d (χ²={sfo_info['chi2_err_pct']}%, R²={sfo_info['r2']}); "
                f"FOMC DT50={fomc_info['dt50_days']}d (χ²={fomc_info['chi2_err_pct']}%, R²={fomc_info['r2']}); "
                f"DFOP DT50={dfop_info['dt50_days']}d (χ²={dfop_info['chi2_err_pct']}%, R²={dfop_info['r2']})."
            ),
            "library_writeback": {"soil_dt50": round(dt50_best, 1)},
            "env_anchor": {"soil_dt50": round(dt50_best, 1)},
        }

    if kind == "freundlich_koc":
        pts = _parse_numeric_rows(csv_text, min_cols=2)
        if len(pts) < 3:
            raise ValueError("Provide at least 3 (c_aq_mg_l, c_soil_mg_kg) rows.")
        pts.sort(key=lambda r: r[0])
        cw = np.array([r[0] for r in pts], dtype=float)
        cs = np.array([r[1] for r in pts], dtype=float)
        if np.any(cw <= 0) or np.any(cs <= 0):
            raise ValueError("Aqueous and soil concentrations must be positive.")

        kd_lin = float(np.sum(cw * cs) / np.sum(cw * cw))
        inv_n, log_kf = np.polyfit(np.log10(cw), np.log10(cs), 1)
        kf = float(10.0 ** log_kf)
        pred_log_cs = log_kf + inv_n * np.log10(cw)
        r2_fr = _r2_score(np.log10(cs), pred_log_cs)

        oc = max(0.1, float(oc_pct or 2.0)) / 100.0
        kfoc = kf / oc
        log_koc = max(0.0, math.log10(max(1.0, kfoc)))
        if log_koc < 1.7:
            mob, verdict = "Very High Mobility", "stop"
        elif log_koc < 2.2:
            mob, verdict = "High Mobility", "caution"
        elif log_koc < 2.7:
            mob, verdict = "Moderate Mobility", "caution"
        elif log_koc < 3.3:
            mob, verdict = "Low Mobility", "go"
        else:
            mob, verdict = "Slight / Immobile", "go"

        pred_log_koc: Optional[float] = None
        delta_log_koc: Optional[float] = None
        if smiles.strip():
            try:
                prof = compute_full_rdkit_profile(smiles.strip())
                pred_log_koc = compute_log_koc_at_ph(prof["descriptors"]["clogp"], None, None, 7.0)
                delta_log_koc = round(log_koc - pred_log_koc, 2)
            except Exception:
                pred_log_koc = None

        cw_grid = np.linspace(float(cw[0]) * 0.8, float(cw[-1]) * 1.1, 30)
        curve_points = [
            {
                "c_aq": round(float(c_v), 4),
                "log_cw": round(float(math.log10(c_v)), 3),
                "fit_cs": round(float(kf * (c_v ** inv_n)), 4),
                "fit_log_cs": round(float(log_kf + inv_n * math.log10(c_v)), 3),
            }
            for c_v in cw_grid
        ]
        obs_points = [
            {
                "c_aq": round(float(cw[i]), 4),
                "log_cw": round(float(math.log10(cw[i])), 3),
                "obs_cs": round(float(cs[i]), 4),
                "obs_log_cs": round(float(math.log10(cs[i])), 3),
            }
            for i in range(len(cw))
        ]
        return {
            "assay_type": "freundlich_koc",
            "verdict": verdict,
            "decision_badge": f"log Koc = {log_koc:.2f} · {mob}",
            "metrics": {
                "kf": round(kf, 3),
                "inv_n": round(float(inv_n), 3),
                "kd_linear": round(kd_lin, 3),
                "kfoc": round(kfoc, 1),
                "log_koc": round(log_koc, 2),
                "oc_pct": round(oc * 100.0, 2),
                "mobility_class": mob,
                "r_squared": round(r2_fr, 4),
                "predicted_log_koc": pred_log_koc,
                "delta_log_koc": delta_log_koc,
            },
            "obs_points": obs_points,
            "curve_points": curve_points,
            "plain_summary": (
                f"Freundlich soil sorption yields log Koc = {log_koc:.2f} ({mob.lower()} at {oc*100:.1f}% organic carbon)."
                + (
                    f" Measured vs. RDKit predicted log Koc delta is {delta_log_koc:+.2f} log units."
                    if delta_log_koc is not None
                    else ""
                )
            ),
            "chemist_detail": (
                f"OECD 106 Freundlich fit (R²={r2_fr:.4f}): Kf={kf:.3f}, 1/n={inv_n:.3f}, linear Kd={kd_lin:.3f} L/kg, "
                f"Kfoc={kfoc:.1f} L/kg (log Koc={log_koc:.2f})"
                + (f", pred log Koc={pred_log_koc:.2f} (Δ={delta_log_koc:+.2f})." if pred_log_koc is not None and delta_log_koc is not None else ".")
            ),
            "library_writeback": {"log_koc": round(log_koc, 2)},
            "env_anchor": {"log_koc": round(log_koc, 2)},
        }

    if kind == "hydrolysis_ph":
        rows_raw: List[List[Optional[float]]] = []
        for raw in (csv_text or "").strip().splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in re.split(r"[,;\t]+", line)]
            if len(parts) < 2:
                continue
            try:
                tv = float(parts[0])
            except ValueError:
                continue
            vals: List[Optional[float]] = [tv]
            for idx in range(1, 4):
                if idx < len(parts) and parts[idx] != "":
                    try:
                        vals.append(float(parts[idx]))
                    except ValueError:
                        vals.append(None)
                else:
                    vals.append(None)
            rows_raw.append(vals)
        if len(rows_raw) < 3:
            raise ValueError("Provide at least 3 (time_d, ph4, ph7, ph9) rows.")
        rows_raw.sort(key=lambda r: float(r[0] or 0.0))

        def _fit_ph(col_idx: int) -> Optional[Dict[str, Any]]:
            tx = [(float(r[0]), float(r[col_idx])) for r in rows_raw if r[0] is not None and r[col_idx] is not None and float(r[col_idx]) > 0]
            if len(tx) < 3:
                return None
            tt = np.array([p[0] for p in tx], dtype=float)
            yy = np.array([p[1] for p in tx], dtype=float)
            slope, intercept = np.polyfit(tt, np.log(yy), 1)
            k_h = max(1e-5, -float(slope))
            dt50 = min(1000.0, math.log(2.0) / k_h)
            pred = np.exp(intercept - k_h * tt)
            r2 = _r2_score(yy, pred)
            cls = "Stable (>365 d)" if dt50 > 365 else ("Slow" if dt50 > 30 else ("Moderate" if dt50 > 7 else "Rapid (<7 d)"))
            return {"dt50_days": round(dt50, 1), "k_per_day": round(k_h, 5), "intercept": float(intercept), "r2": round(r2, 4), "stability": cls}

        res_ph4 = _fit_ph(1)
        res_ph7 = _fit_ph(2)
        res_ph9 = _fit_ph(3)

        dt4 = res_ph4["dt50_days"] if res_ph4 else None
        dt7 = res_ph7["dt50_days"] if res_ph7 else None
        dt9 = res_ph9["dt50_days"] if res_ph9 else None
        if dt9 is not None and dt4 is not None and dt9 < dt4 * 0.35:
            mech_lbl = "Base-Catalyzed Hydrolysis (Alkaline-Labile)"
        elif dt4 is not None and dt9 is not None and dt4 < dt9 * 0.35:
            mech_lbl = "Acid-Catalyzed Hydrolysis (Acid-Labile)"
        else:
            mech_lbl = "pH-Independent / Hydrolytically Stable"

        min_dt = min([d for d in (dt4, dt7, dt9) if d is not None], default=365.0)
        verdict = "go" if (dt7 is None or dt7 >= 14.0) and min_dt >= 7.0 else "caution"

        t_max = max(float(r[0] or 0.0) for r in rows_raw)
        t_grid = np.linspace(0.0, max(t_max, 5.0), 32)
        curve_points: List[Dict[str, Any]] = []
        for tv in t_grid:
            pt: Dict[str, Any] = {"time_d": round(float(tv), 2)}
            if res_ph4:
                pt["ph4_fit"] = round(float(math.exp(res_ph4["intercept"] - res_ph4["k_per_day"] * tv)), 2)
            if res_ph7:
                pt["ph7_fit"] = round(float(math.exp(res_ph7["intercept"] - res_ph7["k_per_day"] * tv)), 2)
            if res_ph9:
                pt["ph9_fit"] = round(float(math.exp(res_ph9["intercept"] - res_ph9["k_per_day"] * tv)), 2)
            curve_points.append(pt)

        obs_points = [
            {
                "time_d": round(float(r[0]), 2),
                "ph4_obs": r[1],
                "ph7_obs": r[2],
                "ph9_obs": r[3],
            }
            for r in rows_raw
        ]
        wb: Dict[str, Any] = {}
        if dt7 is not None:
            wb["hydrolysis_dt50_ph7"] = dt7
        return {
            "assay_type": "hydrolysis_ph",
            "verdict": verdict,
            "decision_badge": f"{mech_lbl}" + (f" · pH 7 t½ {dt7:.1f} d" if dt7 is not None else ""),
            "metrics": {
                "mechanism": mech_lbl,
                "ph4_dt50_days": dt4,
                "ph7_dt50_days": dt7,
                "ph9_dt50_days": dt9,
                "ph4": {k: v for k, v in (res_ph4 or {}).items() if k != "intercept"} or None,
                "ph7": {k: v for k, v in (res_ph7 or {}).items() if k != "intercept"} or None,
                "ph9": {k: v for k, v in (res_ph9 or {}).items() if k != "intercept"} or None,
            },
            "obs_points": obs_points,
            "curve_points": curve_points,
            "plain_summary": (
                f"{mech_lbl}: half-lives are "
                f"pH 4 = {dt4 if dt4 is not None else 'n/a'} d, "
                f"pH 7 = {dt7 if dt7 is not None else 'n/a'} d, "
                f"pH 9 = {dt9 if dt9 is not None else 'n/a'} d."
            ),
            "chemist_detail": (
                f"OECD 111 pseudo-first-order fit — "
                + ", ".join(
                    f"pH {lbl}: k={d['k_per_day']:.5f} d⁻¹ / t½={d['dt50_days']} d (R²={d['r2']})"
                    for lbl, d in (("4", res_ph4), ("7", res_ph7), ("9", res_ph9))
                    if d is not None
                )
                + "."
            ),
            "library_writeback": wb,
        }

    raise ValueError(f"Unsupported env-fate assay_type '{assay_type}'.")
