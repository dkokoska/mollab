"""Tool declarations, molecule card builders, and executors for the MolLab Discovery Agent."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import sqlite3
from typing import Any, Dict, List, Optional

from .admet import predict_admet, predict_admet_batch
from .agro import compute_agro_profile, normalize_domain_profile
from .bench import compute_bench_recipe, compute_ph_titration
from .chem import compute_full_rdkit_profile, morgan_fp_bytes
from .docking import dock_ligand_cached, run_mutant_resistance_docking, run_selectivity_panel
from .explain import compute_atom_attribution
from .external import resolve_compound_name, run_read_across
from .field_agronomy import (
    optimize_formulation_tank_mix,
    simulate_resistance_durability,
    simulate_soil_column_leaching,
)
from .gis_trials import simulate_gis_field_trials
from .kinome import query_kinome_kinase_substrates, query_kinome_protein_sites
from .iuclid import get_compound_experimental_evidence
from .formulation import compute_formulation_profile
from .literature import build_literature_dossier, start_mollab_deep_research
from .md_stability import run_pose_stability_md
from .memory import search_lab_memory
from .metabolism import predict_metabolites
from .mmp import discover_mmps
from .oecd_toolbox import assess_with_oecd_toolbox
from .epa_ctx import fetch_epa_ctx_profile
from .pbpk import simulate_pbpk
from .pharma_pk import diagnose_pharma_clinical_translation, simulate_pharma_populations
from .plant_biokinetics import simulate_plant_biokinetics
from .plant_selectivity import simulate_crop_weed_selectivity
from .plant_translation import diagnose_in_vitro_to_plant
from .pocket_finder import detect_protein_pockets
from .pulse import fetch_chemistry_pulse
from .quantum import compute_quantum_profile
from .physorg import compute_physorg_overview
from .reactions import analyze_functional_groups, simulate_reaction
from .retrosynthesis import plan_retrosynthesis
from .spectra import compute_analytical_bundle
from .triage import triage_analogs_calibrated
from .wetlab_assays import fit_adme_assay, fit_env_fate_assay, fit_plate_potency_assay



MAX_MOLECULE_CARDS = 12


AGENT_TOOL_DECLARATIONS: List[Dict[str, Any]] = [
    {
        "name": "resolve_drug_name",
        "description": "Resolve a drug, generic compound name, systematic IUPAC name (via OPSIN), PubChem CID, or ChEMBL ID into its canonical SMILES structure.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "query": {"type": "STRING", "description": "Drug name, systematic IUPAC name (e.g. '2-(4-isobutylphenyl)propanoic acid'), synonym, PubChem CID, or ChEMBL ID (e.g. 'Atorvastatin', 'CHEMBL1487')."},
            },
            "required": ["query"],
        },
    },
    {
        "name": "profile_molecule",
        "description": "Compute exact RDKit physicochemical descriptors, Lipinski/Veber/BBB rules, ESOL solubility, pH 7.4 ionization, PAINS/Brenk alerts, and Local GPU ADMET-AI probabilities for any SMILES string.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Valid SMILES string (no E/Z backslashes preferred)."},
                "name": {"type": "STRING", "description": "Optional short display label for the molecule."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "explain_liability_atoms",
        "description": "Identify which specific atoms/functional groups drive a property or toxicity prediction using Crippen maps or GPU ADMET-AI atom occlusion.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Molecule SMILES."},
                "mode": {"type": "STRING", "description": "Explanation mode: 'admet', 'clogp', 'tpsa', or 'alerts'."},
                "endpoint": {"type": "STRING", "description": "ADMET endpoint when mode='admet': e.g. 'hERG', 'DILI', 'AMES', 'CYP3A4_Veith', 'ClinTox', 'HIA_Hou', 'BBB_Martins'."},
            },
            "required": ["smiles", "mode"],
        },
    },
    {
        "name": "predict_phase1_metabolites",
        "description": "Predict human CYP3A4/CYP2D6/CYP2C9 and Phase I metabolites, soft-spot lability, reactive metabolite alerts, and metabolite DILI/hERG toxicity shifts.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Parent molecule SMILES."},
                "max_metabolites": {"type": "INTEGER", "description": "Max metabolites to evaluate (1-8)."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "simulate_human_pbpk",
        "description": "Run whole-body human Rodgers-Rowland PBPK ODE pharmacokinetic simulation (oral, iv_bolus, iv_infusion; QD/BID/TID; clinical DDI, hepatic impairment, renal CKD, food effect, and therapeutic MEC/MTC window).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Molecule SMILES."},
                "name": {"type": "STRING", "description": "Optional compound name."},
                "dose_mg": {"type": "NUMBER", "description": "Dose in mg (default 100)."},
                "route": {"type": "STRING", "description": "'oral', 'iv_bolus', or 'iv_infusion'."},
                "num_doses": {"type": "INTEGER", "description": "Number of doses (default 1)."},
                "interval_hours": {"type": "NUMBER", "description": "Dosing interval in hours (default 24)."},
                "sim_hours": {"type": "NUMBER", "description": "Simulation duration in hours (default 24)."},
                "ddi_mode": {"type": "STRING", "description": "'none', 'cyp_strong_inhibitor', 'cyp_moderate_inhibitor', or 'cyp_inducer'."},
                "hepatic_impairment": {"type": "STRING", "description": "'normal', 'child_pugh_a', 'child_pugh_b', or 'child_pugh_c'."},
                "renal_impairment": {"type": "STRING", "description": "'normal', 'mild', 'moderate', or 'severe'."},
                "food_state": {"type": "STRING", "description": "'fasted' or 'fed_high_fat'."},
                "mec_ng_ml": {"type": "NUMBER", "description": "Optional Minimum Effective Concentration (ng/mL)."},
                "mtc_ng_ml": {"type": "NUMBER", "description": "Optional Minimum Toxic Concentration (ng/mL)."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "compare_analogs_batch",
        "description": "Validate, score, and rank a list of candidate analogs alongside a parent compound using RDKit, GPU ADMET-AI, 100 mg oral PBPK bioavailability, and Matched Molecular Pair (MMP) analysis.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "compounds": {
                    "type": "ARRAY",
                    "description": "List of {name, smiles} objects (put parent first at index 0).",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "name": {"type": "STRING"},
                            "smiles": {"type": "STRING"},
                        },
                        "required": ["name", "smiles"],
                    },
                },
                "dose_mg": {"type": "NUMBER", "description": "Oral dose in mg for PBPK comparison (default 100)."},
            },
            "required": ["compounds"],
        },
    },
    {
        "name": "dock_molecule_3d",
        "description": "Run PyTorch GPU 3D Vina docking into a crystal structure PDB pocket (e.g. '3LN1' COX-2, '1M17' EGFR, '1UDT' PDE5A, '2RH1' beta2-AR, '6LU7' Mpro, '5VA2' hERG off-target, '1TQN' CYP3A4) and return binding affinity & protein-ligand interactions.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Ligand SMILES."},
                "pdb_id": {"type": "STRING", "description": "4-character PDB ID (default '3LN1')."},
                "num_poses": {"type": "INTEGER", "description": "Number of poses (default 3)."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "run_selectivity_sweep",
        "description": "Dock a ligand across MolLab's 8-target panel including hERG (5VA2) and CYP3A4 (1TQN) off-targets to flag selectivity liabilities.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Ligand SMILES."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "search_chembl_read_across",
        "description": "Find nearest known experimental drugs/bioactives in ChEMBL & MolLab Library by Morgan Tanimoto similarity with pChEMBL target bioactivities.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Query SMILES."},
                "limit": {"type": "INTEGER", "description": "Max analogs (default 6)."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "plan_synthesis_route",
        "description": "Design an RDKit-validated multi-step forward lab synthesis route from commercial building blocks and screen all intermediates for ICH M7 mutagenic / Brenk alerts.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Target molecule SMILES."},
                "name": {"type": "STRING", "description": "Optional target name."},
                "max_steps": {"type": "INTEGER", "description": "Max synthesis steps (2-6, default 4)."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "search_literature_dossier",
        "description": "Query PubMed and OpenAlex for peer-reviewed papers on a drug, scaffold, or biological target and synthesize class liabilities.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "query": {"type": "STRING", "description": "Literature search query (e.g. 'COX-2 cardiovascular risk', 'EGFR T790M')."},
                "smiles": {"type": "STRING", "description": "Optional active compound SMILES to cross-check ADMET flags."},
            },
            "required": ["query"],
        },
    },
    {
        "name": "fetch_chemistry_pulse",
        "description": (
            "Fetch live Chemistry Pulse articles from curated journals and chemistry news feeds "
            "(C&EN, Derek Lowe's In the Pipeline, Chemistry World, J. Med. Chem., NRDD, J. Agric. Food Chem., "
            "Pest Manag. Sci., OPRD, J. Cheminf.) with mentioned flagship molecules and offline fallback."
        ),
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "category": {
                    "type": "STRING",
                    "description": "Filter category: 'all', 'industry', 'pharma', 'agro', or 'process_edu'. Default 'all'.",
                },
                "query": {"type": "STRING", "description": "Optional keyword filter (e.g. 'KRAS', 'PROTAC', 'fungicide')."},
                "limit": {"type": "INTEGER", "description": "Maximum items to return (1-30, default 10)."},
            },
        },
    },
    {
        "name": "simulate_pharma_clinical_pk",
        "description": (
            "Run Pharma clinical PK translation (6-barrier oral/CNS diagnostic, target-occupancy human dose, "
            "hERG Redfern 30x margin, DILI Rule of Two, and FIH allometric scaling) OR virtual patient cohort "
            "Monte Carlo + 7-phenotype Special Populations & PGx matrix."
        ),
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Compound SMILES."},
                "mode": {"type": "STRING", "description": "'translation' (default) or 'populations'."},
                "name": {"type": "STRING", "description": "Optional compound name."},
                "ic50_nm": {"type": "NUMBER", "description": "Target IC50/Ki in nM (default 50)."},
                "target_organ": {"type": "STRING", "description": "'plasma', 'brain', 'liver', or 'lung'."},
                "dose_mg": {"type": "NUMBER", "description": "Dose in mg for populations mode (default 100)."},
                "route": {"type": "STRING", "description": "'oral', 'sc_depot', 'im_depot', or 'iv_bolus'."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "analyze_formulation_salt_bcs",
        "description": (
            "Evaluate salt selection (ΔpKa rule across 14 pharma/agro counterions), Yalkowsky GSE + ESOL "
            "pH-solubility & LogD(pH) curves, Pharma BCS Class I–IV mapping, and Agro spray-tank / hard-water / adjuvant compatibility."
        ),
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "smiles": {"type": "STRING", "description": "Compound SMILES."},
                "name": {"type": "STRING", "description": "Optional compound name."},
                "lens": {"type": "STRING", "description": "'pharma' (default) or 'agro'."},
                "dose_mg": {"type": "NUMBER", "description": "Oral dose in mg (default 100)."},
                "salt_id": {"type": "STRING", "description": "Counterion ID (e.g. 'free', 'hcl', 'mesylate', 'sodium', 'ipa', 'choline')."},
                "spray_ph": {"type": "NUMBER", "description": "Agro spray-tank pH (default 6.5)."},
                "water_hardness_ppm": {"type": "NUMBER", "description": "Water hardness in ppm CaCO3 (default 150)."},
                "adjuvant_id": {"type": "STRING", "description": "'none', 'ams', 'mso', 'nis', or 'coc'."},
            },
            "required": ["smiles"],
        },
    },
    {
        "name": "library_action",
        "description": "Read or write saved discovery projects and compounds in mollab.db.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "action": {"type": "STRING", "description": "'list_projects', 'list_compounds', or 'save_compound'."},
                "project_id": {"type": "INTEGER", "description": "Target project ID."},
                "query": {"type": "STRING", "description": "Optional text filter for list_compounds."},
                "smiles": {"type": "STRING", "description": "SMILES to save when action='save_compound'."},
                "name": {"type": "STRING", "description": "Compound name when action='save_compound'."},
                    "notes": {"type": "STRING", "description": "Optional medchem notes when saving."},
                    "tags": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Optional tags when saving."},
                },
                "required": ["action"],
            },
        },
        {
            "name": "search_lab_memory",
            "description": "Search MolLab's semantic lab memory (local Ollama embeddinggemma-biomed or Cloud gemini-embedding-2) across saved compounds, Lab Notebook entries, and Deep Research dossiers by text concept and/or SMILES structure. Use mode='scaffold_hop' to find compounds with high biomedical similarity and low RDKit chemical Tanimoto similarity.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "query": {"type": "STRING", "description": "Semantic search query (e.g. 'low hERG orally bioavailable kinase inhibitor')."},
                    "smiles": {"type": "STRING", "description": "Optional query/anchor molecule SMILES for multimodal similarity or bio scaffold-hopping."},
                    "limit": {"type": "INTEGER", "description": "Max hits to return (default 6)."},
                    "mode": {"type": "STRING", "description": "'semantic' (default) or 'scaffold_hop' (high bio similarity + low chemical Tanimoto)."},
                },
                "required": ["query"],
            },
        },
        {
            "name": "triage_analogs_calibrated",
            "description": "Run zero-output-token calibrated probability triage (gemini-decision-1) across candidate analogs to score synthesis readiness, tractability, desirability, and risk class.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "compounds": {
                        "type": "ARRAY",
                        "description": "List of {name, smiles} candidates to triage.",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "name": {"type": "STRING"},
                                "smiles": {"type": "STRING"},
                            },
                            "required": ["name", "smiles"],
                        },
                    },
                    "objective": {"type": "STRING", "description": "Discovery target / medchem objective."},
                },
                "required": ["compounds"],
            },
        },
        {
            "name": "start_deep_research_dossier",
            "description": "Start a background autonomous Gemini Deep Research investigation (deep-research-preview-04-2026) on a target, scaffold, or safety question; returns a job ID trackable in Literature -> Deep Research.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "query": {"type": "STRING", "description": "Research topic or target question."},
                    "smiles": {"type": "STRING", "description": "Optional active compound SMILES to cross-reference."},
                    "mode": {"type": "STRING", "description": "'standard' or 'max'."},
                },
                "required": ["query"],
            },
        },
        {
            "name": "get_experimental_evidence",
            "description": "Retrieve authoritative experimental study records (IUCLID .i6z OHT studies with Klimisch 1-4 & GLP, OECD Toolbox Experimental DB hits, Wet-Lab plate measurements, and Predicted vs. Measured comparisons) with explicit EXPERIMENTAL vs. IN SILICO provenance.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Compound SMILES."},
                    "include_live_oecd": {"type": "BOOLEAN", "description": "Whether to query the live local OECD Toolbox WebAPI if not yet cached (default false)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "query_epa_ctx",
            "description": "Query US EPA CompTox / CTX API (cached 30 days in SQLite) for DSSTox DTXSID identity, ToxCast/Tox21 active bioassays & AC50 values, endocrine receptor flags, ToxValDB NOAEL/LOAEL/RfD/LD50 PODs, ToxRefDB study counts, cancer & genetox summaries, PFAS/EDSP/FIFRA/TSCA regulatory lists, and OPERA predicted properties.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Compound SMILES."},
                    "dtxsid": {"type": "STRING", "description": "Optional known DSSTox DTXSID (e.g. DTXSID0020442)."},
                    "force": {"type": "BOOLEAN", "description": "Bypass 30-day SQLite cache and fetch fresh EPA CTX data (default false)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "assess_oecd_toolbox",
            "description": "Run or inspect cached OECD QSAR Toolbox 4.9 mechanistic profilers (Cramer/TTC, Verhaar Aquatic MoA, DNA/Protein binding, ISS Ames, BIOWIN 4), active alerts, simulated Rat S9/microbial metabolites, and experimental DB corpus counts.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Compound SMILES."},
                    "name": {"type": "STRING", "description": "Optional compound label."},
                    "include_metabolism": {"type": "BOOLEAN", "description": "Include Rat S9 & microbial metabolite simulation (default true)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "simulate_plant_biokinetics",
            "description": "Simulate agrochemical foliar/soil/seed uptake, rainfastness, Briggs TSCF xylem translocation, and Kleier weak-acid phloem mobility envelope.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Agrochemical SMILES."},
                    "name": {"type": "STRING", "description": "Optional compound label."},
                    "application_mode": {"type": "STRING", "description": "'foliar_spray', 'soil_drench', or 'seed_coating' (default 'foliar_spray')."},
                    "rate_g_ha": {"type": "NUMBER", "description": "Application rate in g/ha (default 100)."},
                    "adjuvant": {"type": "STRING", "description": "'none', 'crop_oil', or 'nonionic_surfactant'."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "diagnose_plant_translation",
            "description": "Diagnose the 6 biophysical and metabolic barriers separating in vitro enzyme potency from whole-plant in planta efficacy (crystal dissolution, cuticle entry, xylem/phloem delivery, vacuolar trapping vs chloroplast stroma, plant CYP/GST detox, pro-ester unmasking, and target occupancy).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Candidate agrochemical SMILES."},
                    "name": {"type": "STRING", "description": "Optional compound label."},
                    "enzyme_pic50": {"type": "NUMBER", "description": "In vitro purified enzyme pIC50 (default 7.8)."},
                    "target_compartment": {"type": "STRING", "description": "'chloroplast_stroma', 'cytosol', or 'mitochondria' (default 'chloroplast_stroma')."},
                    "target_tissue": {"type": "STRING", "description": "'treated_leaf', 'new_shoot_meristem', or 'root_meristem' (default 'treated_leaf')."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "simulate_crop_selectivity",
            "description": "Compare cash crop safety vs target weed control using differential CYP/GST detoxification, target resistance traits, and optional herbicide safeners (isoxadifen-ethyl, benoxacor, cloquintocet-mexyl, cyprosulfamide).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Herbicide candidate SMILES."},
                    "name": {"type": "STRING", "description": "Optional compound label."},
                    "crop_id": {"type": "STRING", "description": "'corn', 'soybean', 'wheat', or 'rice' (default 'corn')."},
                    "weed_id": {"type": "STRING", "description": "'palmer_amaranth', 'giant_foxtail', 'waterhemp', or 'blackgrass' (default 'palmer_amaranth')."},
                    "safener_id": {"type": "STRING", "description": "'none', 'isoxadifen_ethyl', 'benoxacor', 'cloquintocet_mexyl', or 'cyprosulfamide' (default 'none')."},
                    "spray_rate_g_ha": {"type": "NUMBER", "description": "Nominal spray rate in g/ha (default 100)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "run_field_agronomy_tool",
            "description": "Run Field Lab simulations across three agronomic modules: 'formulation' (EC/SL/SC/WG formulations, hard water Ca/Mg chelation, AMS/NIS/MSO adjuvants, tank pH), 'resistance' (multi-season TSR vs metabolic NTSR weed resistance durability & partner rotations), or 'soil_leaching' (1D soil retardation, GUS plume, -CF3 TFA breakthrough, and buffer width sizing).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "module": {"type": "STRING", "description": "'formulation', 'resistance', or 'soil_leaching'."},
                    "smiles": {"type": "STRING", "description": "Agrochemical SMILES."},
                    "adjuvant": {"type": "STRING", "description": "For formulation: 'none', 'AMS', 'NIS', 'MSO', 'COC'."},
                    "water_hardness_ppm": {"type": "NUMBER", "description": "For formulation: Ca2+/Mg2+ water hardness ppm (default 180)."},
                    "strategy": {"type": "STRING", "description": "For resistance: 'solo', 'tank_mix', or 'rotation'."},
                    "soil_texture": {"type": "STRING", "description": "For soil_leaching: 'sand', 'sandy_loam', 'loam', 'clay_loam', or 'clay'."},
                },
                "required": ["module", "smiles"],
            },
        },
        {
            "name": "simulate_gis_field_trials",
            "description": "Evaluate a molecule across 8 global agronomic benchmark field sites (US Corn Belt, CA, FL, TX, EU FOCUS Hamburg, Rothamsted UK, Mato Grosso Brazil, Saskatoon Canada) or a custom lat/lon coordinate using live/cached SoilGrids v2 soil properties, Open-Meteo rainfall/temperature/elevation slope, EFSA FOCUS Q10 temperature-adjusted DT50, leaching plume, TFA breakthrough, vegetative buffer runoff, and 48h spray window.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Agrochemical SMILES."},
                    "custom_lat": {"type": "NUMBER", "description": "Optional custom trial latitude (-85 to 85)."},
                    "custom_lon": {"type": "NUMBER", "description": "Optional custom trial longitude (-180 to 180)."},
                    "site_name": {"type": "STRING", "description": "Optional label for custom coordinate."},
                    "buffer_width_m": {"type": "NUMBER", "description": "Vegetative buffer strip width in meters (0-30, default 5)."},
                    "use_live_gis": {"type": "BOOLEAN", "description": "If true, fetch live SoilGrids v2 + Open-Meteo weather/slope (default false for fast benchmark sweep)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "query_alphafold_kinome",
            "description": "Query AlphaFold Kinome (Google DeepMind / EMBL-EBI, CC BY-NC 4.0) for precomputed Ser/Thr (pSer/pThr) kinase-substrate predictions and ETD@10 confidence tiers. Use mode='kinase' to list top downstream substrates/biomarkers for a Ser/Thr kinase (e.g. P24941/CDK2, P15056/BRAF, P49841/GSK3B, P50750/CDK9), or mode='protein' to profile upstream Ser/Thr kinases for a substrate protein/phosphosite (e.g. P10636/MAPT S396, O00267/SUPT5H T775). Excludes Tyrosine (pTyr) kinases.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "mode": {"type": "STRING", "description": "'kinase' (downstream substrates) or 'protein' (upstream kinases for a substrate/site)."},
                    "accession": {"type": "STRING", "description": "UniProtKB accession or curated gene symbol (e.g. 'P24941', 'CDK2', 'P10636', 'MAPT', 'O00267')."},
                    "site": {"type": "STRING", "description": "Optional 1-indexed pSer/pThr site for mode='protein' (e.g. 'S396', 'T775'). Never pass pTyr."},
                    "min_tier": {"type": "STRING", "description": "Optional minimum ETD@10 tier: 'very low', 'low', 'medium', 'high', or 'very high' (default 'low')."},
                    "exclude_cis": {"type": "BOOLEAN", "description": "For mode='kinase', exclude self/cis autophosphorylation sites (default false)."},
                    "top_k": {"type": "INTEGER", "description": "Max hits to return (default 15 for kinase, 5 upstream kinases per site for protein)."},
                },
                "required": ["mode", "accession"],
            },
        },
        {
            "name": "run_tsr_resistance_scan",
            "description": "Dock a compound into Wild-Type vs in-silico Target-Site-Resistance (TSR) field mutant receptor pockets (e.g. 6J63 HPPD, 1YHY ALS, 1YBH ALS, 1SEZ PPO, 1G6S EPSPS, 2FBW SDHI) to quantify ΔΔG binding loss and fold-resistance risk.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Ligand SMILES."},
                    "pdb_id": {"type": "STRING", "description": "4-letter target PDB ID (default '6J63')."},
                },
                "required": ["smiles", "pdb_id"],
            },
        },
        {
            "name": "search_lab_notebook",
            "description": "Search the user's Electronic Lab Notebook entries (decisions, hypotheses, saved agent findings, docked poses, and attached molecules/metrics) by keyword, scientific status, or SMILES.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "query": {"type": "STRING", "description": "Keyword, compound name, or topic (empty string lists recent entries)."},
                    "status": {"type": "STRING", "description": "Optional status filter: 'draft', 'active_hypothesis', 'validated', 'refuted', or 'decision'."},
                    "smiles": {"type": "STRING", "description": "Optional SMILES to match linked molecules."},
                },
            },
        },
        {
            "name": "analyze_quantum_reactivity",
            "description": "Run semi-empirical GFN2-xTB quantum mechanics (with EHT-QM fallback) to compute HOMO/LUMO gap, photostability, dipole moment, ALPB water solvation energy, ESP partial charges, and Fukui reactivity hotspots (CYP oxidative f- vs. hydrolysis f+ sites).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Molecule SMILES."},
                    "name": {"type": "STRING", "description": "Optional compound name."},
                    "solvent": {"type": "STRING", "description": "'water' (ALPB implicit solvation, default) or 'gas'."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "run_pose_stability_md",
            "description": "Run GPU OpenMM molecular dynamics pose-stability simulation (default 10 ps) on a ligand docked into a target PDB pocket (wild-type or mutant) to verify whether the pose stays locked in or washes out under thermal motion.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Ligand SMILES."},
                    "pdb_id": {"type": "STRING", "description": "4-letter target PDB ID (e.g. '6J63', '2P1Q', '1YBH', '1SQB', '3LN1')."},
                    "mutation": {"type": "STRING", "description": "Optional field resistance mutation (e.g. 'G143A', 'Pro197Ser')."},
                    "duration_ps": {"type": "NUMBER", "description": "Production MD duration in picoseconds (5-20, default 10)."},
                },
                "required": ["smiles", "pdb_id"],
            },
        },
        {
            "name": "detect_binding_pockets",
            "description": "Run Voronoi alpha-sphere blind pocket detection on a target PDB protein to locate primary active sites (with metal/native ligand overlap) and unmutated allosteric/cryptic pockets that avoid TSR resistance mutations.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "pdb_id": {"type": "STRING", "description": "4-letter RCSB PDB ID (e.g. '6J63', '1YBH', '1SQB')."},
                    "max_pockets": {"type": "INTEGER", "description": "Maximum pockets to return (1-6, default 5)."},
                },
                "required": ["pdb_id"],
            },
        },
        {
            "name": "predict_molecular_spectra",
            "description": "Compute instant analytical spectroscopy profile (exact monoisotopic mass, ESI+/ESI- adducts, Cl/Br MS isotope envelope, key fragmentation losses, functional-group IR bands, and 1H/13C NMR symmetry signals) for any SMILES.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Molecule SMILES."},
                    "name": {"type": "STRING", "description": "Optional display name."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "analyze_stereochem_and_chromophore",
            "description": "Inspect CIP (R/S, E/Z) stereocenters, meso vs chiral mirror-image superposition, rotatable bonds, and conjugated UV-Vis chromophore lambda_max / perceived color.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Molecule SMILES."},
                    "name": {"type": "STRING", "description": "Optional display name."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "analyze_functional_groups_and_reactions",
            "description": "Run Ertl IFG functional group decomposition on a SMILES string, and optionally mix with a second reactant SMILES to simulate feasible organic reactions and Atom Economy %.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles_a": {"type": "STRING", "description": "Primary molecule / Reactant A SMILES."},
                    "smiles_b": {"type": "STRING", "description": "Optional partner Reactant B SMILES for two-component coupling simulation."},
                },
                "required": ["smiles_a"],
            },
        },
        {
            "name": "analyze_ph_speciation_and_bench",
            "description": "Compute Henderson-Hasselbalch microspecies pH 0-14 titration curves, dominant ionization state, LogD(pH), isoelectric point pI, solubility factor, and MW-aware 10 mM stock preparation mass for any SMILES.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "smiles": {"type": "STRING", "description": "Canonical or input SMILES string."},
                    "target_ph": {"type": "NUMBER", "description": "Target pH between 0 and 14 (default 7.4)."},
                    "stock_conc_mm": {"type": "NUMBER", "description": "Desired stock concentration in mM (default 10.0)."},
                    "stock_vol_ml": {"type": "NUMBER", "description": "Desired stock volume in mL (default 1.0)."},
                },
                "required": ["smiles"],
            },
        },
        {
            "name": "fit_adme_assay",
            "description": "Fit wet-lab ADME assays: microsomal stability (t1/2, CLint, Eh), Caco-2/MDCK-MDR1/PAMPA permeability (Papp, Efflux Ratio, P-gp flag, fa), or RED plasma protein binding (fup with dilution correction).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "assay_type": {"type": "STRING", "description": "'microsomal', 'permeability', or 'ppb'."},
                    "csv_text": {"type": "STRING", "description": "Optional CSV data (time_min,area for microsomal; direction,c0,ca,cd for permeability; c_buf,c_plasma,c_t0 for ppb)."},
                    "species": {"type": "STRING", "description": "'human' or 'rat' (for microsomal)."},
                    "protein_mg_ml": {"type": "NUMBER", "description": "Microsomal protein concentration in mg/mL (default 0.5)."},
                    "assay_format": {"type": "STRING", "description": "'caco2', 'mdck_mdr1', or 'pampa' (for permeability)."},
                    "c0_donor": {"type": "NUMBER", "description": "Initial donor concentration (for permeability)."},
                    "c_acceptor_ab": {"type": "NUMBER", "description": "A->B acceptor concentration."},
                    "c_acceptor_ba": {"type": "NUMBER", "description": "B->A acceptor concentration."},
                    "c_buffer": {"type": "NUMBER", "description": "RED buffer chamber concentration."},
                    "c_plasma": {"type": "NUMBER", "description": "RED plasma chamber concentration."},
                    "dilution_factor": {"type": "NUMBER", "description": "Plasma dilution factor (default 1.0)."},
                },
                "required": ["assay_type"],
            },
        },
        {
            "name": "fit_plate_potency_assay",
            "description": "Analyze wet-lab HTS/potency assays: 96-well plate QC (Z'-factor, S/B, edge effect, hits), paired 4PL dose-response (Selectivity Index or Resistance Factor RF), Cheng-Prusoff Ki & Morrison tight-binding, DSF thermal shift (ΔTm), or combination synergy/antagonism matrix (Bliss / Loewe / HSA).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "assay_type": {"type": "STRING", "description": "'plate_qc', 'paired_dr', 'enzymology', 'dsf', or 'synergy'."},
                    "csv_text": {"type": "STRING", "description": "Assay CSV matrix or curve points."},
                    "comparison_mode": {"type": "STRING", "description": "'selectivity' or 'resistance' (for paired_dr)."},
                    "ic50_nm": {"type": "NUMBER", "description": "Measured IC50 in nM (for enzymology)."},
                    "substrate_um": {"type": "NUMBER", "description": "Substrate [S] in µM (for enzymology)."},
                    "km_um": {"type": "NUMBER", "description": "Substrate Km in µM (for enzymology)."},
                    "mechanism": {"type": "STRING", "description": "'competitive', 'noncompetitive', or 'uncompetitive'."},
                    "enzyme_conc_nm": {"type": "NUMBER", "description": "Enzyme concentration [E] in nM for Morrison tight-binding fit."},
                    "drug_a_name": {"type": "STRING", "description": "Agent A label (for synergy matrix)."},
                    "drug_b_name": {"type": "STRING", "description": "Agent B label (for synergy matrix)."},
                    "synergy_goal": {"type": "STRING", "description": "'efficacy' (higher Bliss = better) or 'safener' (negative Bliss reduces crop injury)."},
                },
                "required": ["assay_type"],
            },
        },
        {
            "name": "fit_env_fate_assay",
            "description": "Fit OECD environmental fate wet-lab studies: OECD 307/308 FOCUS kinetics (SFO, FOMC, DFOP DT50/DT90 with chi2 error %), OECD 106 Freundlich soil sorption isotherm (Kf, 1/n, log Koc), or OECD 111 pH 4/7/9 hydrolysis.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "assay_type": {"type": "STRING", "description": "'focus_dt50', 'freundlich_koc', or 'hydrolysis_ph'."},
                    "csv_text": {"type": "STRING", "description": "Assay CSV timepoints or isotherm points."},
                    "oc_pct": {"type": "NUMBER", "description": "Soil organic carbon % for OECD 106 (default 2.0)."},
                    "smiles": {"type": "STRING", "description": "Optional SMILES to compare measured vs predicted log Koc."},
                },
                "required": ["assay_type", "csv_text"],
            },
        },
        {
            "name": "check_pose_sanity",
            "description": "Run a PoseBusters-inspired 10-check 3D physical plausibility audit (bond lengths, angles, aromatic planarity, stereochemistry, internal strain, steric clashes, pocket burial) on a docked or co-folded ligand MolBlock.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "molblock": {"type": "STRING", "description": "3D SDF/MolBlock of the ligand pose."},
                    "pdb_id": {"type": "STRING", "description": "Optional receptor PDB ID to check protein clashes and burial."},
                    "expected_smiles": {"type": "STRING", "description": "Optional reference SMILES to verify formula and stereochemistry."},
                },
                "required": ["molblock"],
            },
        },
        {
            "name": "audit_qsar_dataset",
            "description": "Run a ChemLint-inspired 8-point QSAR dataset hygiene and leakage audit (invalid SMILES, salts, conflicting duplicates, stereoisomer split leakage, scaffold diversity, activity cliffs, PAINS, outliers) and return a cleaned CSV.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "csv_text": {"type": "STRING", "description": "CSV/TSV dataset text with SMILES and optional target/name columns."},
                    "smiles_col": {"type": "STRING", "description": "Optional SMILES column name."},
                    "target_col": {"type": "STRING", "description": "Optional target column name."},
                },
                "required": ["csv_text"],
            },
        },
        {
            "name": "flag_nmr_solvent_impurities",
            "description": "Flag observed 1H or 13C NMR peaks against Fulmer et al. (2010) residual solvent and common lab impurity shifts (CDCl3, DMSO-d6, CD3OD, D2O, Acetone-d6, CD3CN, C6D6).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "peaks_ppm": {"type": "ARRAY", "items": {"type": "NUMBER"}, "description": "List of observed chemical shifts in ppm."},
                    "solvent": {"type": "STRING", "description": "Deuterated solvent (e.g. 'CDCl3', 'DMSO-d6')."},
                    "nucleus": {"type": "STRING", "description": "'1H' or '13C'."},
                },
                "required": ["peaks_ppm"],
            },
        },
        {
            "name": "simulate_tlc_plate",
            "description": "Simulate a normal-phase silica TLC plate for 1-8 SMILES (predicted Rf, tailing risk, modifier recommendation, pairwise delta-Rf separation, flash column eluent target, and stain reactivity).",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "compounds": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "name": {"type": "STRING"},
                                "smiles": {"type": "STRING"},
                            },
                            "required": ["smiles"],
                        },
                        "description": "Compounds to spot on the TLC plate.",
                    },
                    "eluent_system": {"type": "STRING", "description": "'hexane_etoac', 'dcm_meoh', 'hexane_acetone', or 'toluene_etoac'."},
                    "polar_pct": {"type": "NUMBER", "description": "Percent polar solvent (0-100, default 30)."},
                    "modifier": {"type": "STRING", "description": "'none', '1% Et3N', or '1% AcOH'."},
                },
                "required": ["compounds"],
            },
        },
]


def _upsert_card(cards: Dict[str, Dict[str, Any]], new_card: Dict[str, Any]) -> None:
    canon = new_card.get("canonical_smiles")
    if not canon:
        return
    if canon in cards:
        existing = cards[canon]
        for k, v in new_card.items():
            if v is not None and v != "":
                existing[k] = v
    else:
        cards[canon] = new_card


def _card_from_profile(
    prof: Dict[str, Any],
    admet_blk: Optional[Dict[str, Any]] = None,
    badge: str = "",
    pbpk_f: Optional[float] = None,
    dock_aff: Optional[float] = None,
) -> Dict[str, Any]:
    d = prof["descriptors"]
    raw = (admet_blk or {}).get("raw") or {}
    return {
        "name": prof["name"],
        "canonical_smiles": prof["canonical_smiles"],
        "svg": prof.get("svg") or "",
        "badge": badge,
        "mw": d.get("mw"),
        "clogp": d.get("clogp"),
        "tpsa": d.get("tpsa"),
        "qed": d.get("qed"),
        "herg_prob": round(float(raw["hERG"]), 3) if "hERG" in raw else None,
        "dili_prob": round(float(raw["DILI"]), 3) if "DILI" in raw else None,
        "pbpk_bioavail_pct": float(pbpk_f) if pbpk_f is not None else None,
        "docking_affinity_kcal": float(dock_aff) if dock_aff is not None else None,
    }


def _execute_agent_tool(
    conn: sqlite3.Connection,
    tool_name: str,
    args: Dict[str, Any],
    cards: Dict[str, Dict[str, Any]],
) -> tuple[Dict[str, Any], str]:
    if tool_name == "resolve_drug_name":
        q = str(args.get("query") or "").strip()
        res = resolve_compound_name(conn, q)
        return res, f"Resolved '{q}' -> {res['name']} ({res['canonical_smiles'][:28]})"

    if tool_name == "profile_molecule":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip() or None
        prof = compute_full_rdkit_profile(smi, name=nm)
        prof.pop("mol", None)
        admet_blk = predict_admet(conn, prof["canonical_smiles"], prof, force=False)
        _upsert_card(cards, _card_from_profile(prof, admet_blk, badge="Profiled"))
        raw = admet_blk.get("raw") or {}
        agro_blk = compute_agro_profile(prof, raw)
        flagged = [
            {"endpoint": ep["label"], "value": ep["value"], "units": ep["units"], "status": ep["status"]}
            for ep in (admet_blk.get("endpoints") or [])
            if ep.get("status") in ("caution", "moderate")
        ]
        summary_obj = {
            "name": prof["name"],
            "canonical_smiles": prof["canonical_smiles"],
            "formula": prof["formula"],
            "descriptors": prof["descriptors"],
            "rules": prof["rules"],
            "agro": agro_blk,
            "ionization": prof["ionization"],
            "solubility": prof["solubility"],
            "boiled_egg": prof["boiled_egg"],
            "alerts": [f"{a['catalog']}: {a['description']}" for a in (prof.get("alerts") or [])],
            "key_admet": {
                k: raw[k]
                for k in (
                    "HIA_Hou",
                    "Bioavailability_Ma",
                    "Caco2_Wang",
                    "Pgp_Broccatelli",
                    "Solubility_AqSolDB",
                    "BBB_Martins",
                    "PPBR_AZ",
                    "CYP3A4_Veith",
                    "Clearance_Hepatocyte_AZ",
                    "hERG",
                    "DILI",
                    "AMES",
                    "ClinTox",
                )
                if k in raw
            },
            "flagged_admet": flagged[:8],
            "admet_available": bool(admet_blk.get("available")),
        }
        return summary_obj, f"Profiled {prof['name']} (QED={prof['descriptors']['qed']}, hERG={raw.get('hERG', '—')}, DILI={raw.get('DILI', '—')})"

    if tool_name == "explain_liability_atoms":
        smi = str(args.get("smiles") or "").strip()
        mode = str(args.get("mode") or "admet").strip()
        endpoint = str(args.get("endpoint") or "hERG").strip()
        res = compute_atom_attribution(conn, smi, mode=mode, endpoint=endpoint)
        return {
            "canonical_smiles": res["canonical_smiles"],
            "mode": res["mode"],
            "endpoint": res["endpoint"],
            "baseline_value": res["baseline_value"],
            "summary": res["summary"],
            "top_atoms": res["top_atoms"][:6],
        }, f"Attributed {res['endpoint']} atoms (baseline={res['baseline_value']})"

    if tool_name == "predict_phase1_metabolites":
        smi = str(args.get("smiles") or "").strip()
        max_m = int(args.get("max_metabolites") or 6)
        res = predict_metabolites(conn, smi, include_admet=True, max_metabolites=max_m, force=False)
        for m in (res.get("metabolites") or [])[:4]:
            _upsert_card(
                cards,
                {
                    "name": f"Metab: {m['pathway']}",
                    "canonical_smiles": m["canonical_smiles"],
                    "svg": m.get("svg") or "",
                    "badge": "Reactive Alert" if m.get("reactive_alert") else m["enzyme"],
                    "mw": m.get("mw"),
                    "clogp": m.get("clogp"),
                    "tpsa": m.get("tpsa"),
                    "qed": m.get("qed"),
                    "herg_prob": m.get("herg_prob"),
                    "dili_prob": m.get("dili_prob"),
                },
            )
        compact = [
            {
                "pathway": m["pathway"],
                "enzyme": m["enzyme"],
                "lability": m["lability"],
                "reactive_alert": m["reactive_alert"],
                "canonical_smiles": m["canonical_smiles"],
                "dili_prob": m.get("dili_prob"),
                "delta_dili": m.get("delta_dili"),
                "herg_prob": m.get("herg_prob"),
                "delta_herg": m.get("delta_herg"),
            }
            for m in (res.get("metabolites") or [])
        ]
        return {"soft_spot_count": res["soft_spot_count"], "metabolites": compact}, f"Found {res['soft_spot_count']} soft spots, {len(compact)} Phase I metabolites"

    if tool_name == "simulate_human_pbpk":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip() or None
        prof = compute_full_rdkit_profile(smi, name=nm)
        prof.pop("mol", None)
        admet_blk = predict_admet(conn, prof["canonical_smiles"], prof, force=False)
        params = {
            "dose_mg": float(args.get("dose_mg") or 100.0),
            "route": str(args.get("route") or "oral"),
            "num_doses": int(args.get("num_doses") or 1),
            "interval_hours": float(args.get("interval_hours") or 24.0),
            "sim_hours": float(args.get("sim_hours") or 24.0),
            "ddi_mode": str(args.get("ddi_mode") or "none"),
            "hepatic_impairment": str(args.get("hepatic_impairment") or "normal"),
            "renal_impairment": str(args.get("renal_impairment") or "normal"),
            "food_state": str(args.get("food_state") or "fasted"),
            "mec_ng_ml": args.get("mec_ng_ml"),
            "mtc_ng_ml": args.get("mtc_ng_ml"),
            "use_admet_priors": True,
        }
        pk = simulate_pbpk(params, prof, admet_blk.get("pbpk_priors"))
        nca = {k: float(v) if isinstance(v, (int, float)) else v for k, v in (pk.get("nca") or {}).items()}
        # Handle numpy scalars safely via json roundtrip
        nca = json.loads(json.dumps(pk["nca"], default=float))
        base_cmp = pk.get("baseline_comparison")
        if isinstance(base_cmp, dict):
            base_cmp = {
                "auc_fold_change": base_cmp.get("auc_fold_change"),
                "cmax_fold_change": base_cmp.get("cmax_fold_change"),
                "half_life_fold_change": base_cmp.get("half_life_fold_change"),
            }
        _upsert_card(
            cards,
            _card_from_profile(prof, admet_blk, badge="PBPK Simulated", pbpk_f=nca.get("bioavailability_pct")),
        )
        return {
            "name": prof["name"],
            "canonical_smiles": prof["canonical_smiles"],
            "scenario_tags": pk.get("scenario_tags") or [],
            "nca": nca,
            "baseline_comparison": base_cmp,
            "therapeutic_window": pk.get("therapeutic_window"),
        }, f"Simulated PBPK for {prof['name']} (Cmax={nca.get('cmax_ng_ml')} ng/mL, F={nca.get('bioavailability_pct')}%, t1/2={nca.get('half_life_hr')}h)"

    if tool_name == "compare_analogs_batch":
        raw_items = args.get("compounds") or []
        if not isinstance(raw_items, list) or not raw_items:
            raise ValueError("Provide a non-empty list of {name, smiles} compounds.")
        dose_mg = float(args.get("dose_mg") or 100.0)
        parsed = []
        canon_list = []
        invalid_notes = []
        for idx, item in enumerate(raw_items[:15]):
            if not isinstance(item, dict):
                continue
            try:
                p = compute_full_rdkit_profile(str(item.get("smiles") or ""), name=str(item.get("name") or f"Analog-{idx}"))
                p.pop("mol", None)
                parsed.append(p)
                canon_list.append(p["canonical_smiles"])
            except ValueError as exc:
                invalid_notes.append(f"{item.get('name', idx)}: {exc}")
        if not parsed:
            raise ValueError(f"All supplied SMILES were invalid: {'; '.join(invalid_notes)}")

        prof_map = {p["canonical_smiles"]: p for p in parsed}
        admet_map = predict_admet_batch(conn, canon_list, profiles_by_smiles=prof_map)
        rows = []
        for idx, p in enumerate(parsed):
            cs = p["canonical_smiles"]
            d = p["descriptors"]
            ablk = admet_map.get(cs) or {}
            raw = ablk.get("raw") or {}
            pk_nca = simulate_pbpk({"dose_mg": dose_mg, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True}, p, ablk.get("pbpk_priors"))["nca"]
            bio_pct = float(pk_nca["bioavailability_pct"]) if pk_nca.get("bioavailability_pct") is not None else None
            _upsert_card(
                cards,
                _card_from_profile(p, ablk, badge="Parent" if idx == 0 else "Analog", pbpk_f=bio_pct),
            )
            rows.append(
                {
                    "name": p["name"],
                    "canonical_smiles": cs,
                    "mw": d["mw"],
                    "clogp": d["clogp"],
                    "tpsa": d["tpsa"],
                    "qed": d["qed"],
                    "sa_score": d["sa_score"],
                    "cns_mpo": d["cns_mpo"],
                    "lipinski_pass": p["rules"]["lipinski_pass"],
                    "alerts_count": len(p.get("alerts") or []),
                    "herg_prob": raw.get("hERG"),
                    "dili_prob": raw.get("DILI"),
                    "ames_prob": raw.get("AMES"),
                    "hia_prob": raw.get("HIA_Hou"),
                    "pbpk_bioavail_pct": bio_pct,
                    "pbpk_cmax_ng_ml": float(pk_nca["cmax_ng_ml"]) if pk_nca.get("cmax_ng_ml") is not None else None,
                    "pbpk_half_life_hr": float(pk_nca["half_life_hr"]) if pk_nca.get("half_life_hr") is not None else None,
                }
            )
        mmps = discover_mmps(rows)
        return {
            "rows": rows,
            "mmps": mmps[:10],
            "invalid_smiles": invalid_notes,
        }, f"Screened {len(rows)} validated analogs & found {len(mmps)} MMP transforms"

    if tool_name == "dock_molecule_3d":
        smi = str(args.get("smiles") or "").strip()
        pdb_id = str(args.get("pdb_id") or "3LN1").strip().upper()
        n_poses = int(args.get("num_poses") or 3)
        res = dock_ligand_cached(conn, smiles=smi, pdb_id=pdb_id, num_poses=n_poses, conformer_count=8)
        top = (res.get("poses") or [None])[0]
        aff = float(top["affinity_kcal_mol"]) if top else None
        cnn_pct = int(round(float(top.get("cnn_pose_score") or 0.0) * 100)) if top and top.get("cnn_pose_score") is not None else None
        prof = compute_full_rdkit_profile(res["ligand_smiles"])
        prof.pop("mol", None)
        _upsert_card(cards, _card_from_profile(prof, badge=f"Dock {res['pdb_id']}", dock_aff=aff))
        return {
            "pdb_id": res["pdb_id"],
            "target_name": res["target_name"],
            "ligand_smiles": res["ligand_smiles"],
            "cnn_engine": res.get("cnn_engine"),
            "vina_cnn_agreement": res.get("vina_cnn_agreement"),
            "consensus_top_pose_rank": res.get("consensus_top_pose_rank"),
            "best_affinity_kcal": aff,
            "best_pose": {
                "affinity_kcal_mol": top["affinity_kcal_mol"],
                "ligand_efficiency": top["ligand_efficiency"],
                "strain_kcal_mol": top["strain_kcal_mol"],
                "hbond_count": top["hbond_count"],
                "cnn_pose_score": top.get("cnn_pose_score"),
                "cnn_affinity_pkd": top.get("cnn_affinity_pkd"),
                "cnn_verdict": top.get("cnn_verdict"),
                "consensus_score": top.get("consensus_score"),
                "cnn_channels": top.get("cnn_channels"),
                "interactions": top["interactions"][:8],
            } if top else None,
        }, (
            f"Docked into {res['pdb_id']} ({res['target_name']}): best {aff} kcal/mol"
            + (f" · 3D-CNN {cnn_pct}% (pKd {top.get('cnn_affinity_pkd')}, Cons {top.get('consensus_score')}/100)" if cnn_pct is not None and top else "")
        )

    if tool_name == "run_selectivity_sweep":
        smi = str(args.get("smiles") or "").strip()
        res = run_selectivity_panel(conn, smiles=smi, conformer_count=6)
        compact = [
            {
                "pdb_id": r["pdb_id"],
                "target_name": r["target_name"],
                "best_affinity_kcal_mol": r.get("best_affinity_kcal_mol"),
                "hbond_count": r.get("hbond_count"),
                "is_off_target": r.get("is_off_target"),
            }
            for r in (res.get("results") or [])
        ]
        return {"ligand_smiles": res["ligand_smiles"], "panel": compact}, f"Completed 8-target selectivity sweep for {res['ligand_smiles'][:24]}"

    if tool_name == "search_chembl_read_across":
        smi = str(args.get("smiles") or "").strip()
        lim = max(1, min(10, int(args.get("limit") or 6)))
        res = run_read_across(conn, smi, limit=lim, include_chembl=True)
        compact = [
            {
                "source": a["source"],
                "external_id": a["external_id"],
                "name": a["name"],
                "canonical_smiles": a["canonical_smiles"],
                "morgan_tanimoto": a["morgan_tanimoto"],
                "max_phase": a.get("max_phase"),
                "activities": (a.get("activities") or [])[:4],
            }
            for a in (res.get("analogs") or [])
        ]
        return {"confidence": res.get("confidence"), "analogs": compact}, f"ChEMBL Read-Across ({res.get('confidence')} confidence, {len(compact)} neighbors)"

    if tool_name == "plan_synthesis_route":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip() or None
        steps = int(args.get("max_steps") or 4)
        res = plan_retrosynthesis(conn, smi, name=nm, max_steps=steps)
        return {
            "target_smiles": res["target_smiles"],
            "strategy_summary": res["strategy_summary"],
            "estimated_difficulty": res["estimated_difficulty"],
            "overall_yield_est": res["overall_yield_est"],
            "target_match": res["target_match"],
            "key_risks": res["key_risks"],
            "starting_materials": [
                {"name": m["name"], "smiles": m["smiles"], "commercial_availability": m["commercial_availability"], "safety_alerts": m["safety_alerts"]}
                for m in (res.get("starting_materials") or [])
            ],
            "steps": [
                {
                    "step_number": s["step_number"],
                    "reaction_name": s["reaction_name"],
                    "reagents": s["reagents"],
                    "solvent": s["solvent"],
                    "expected_yield": s["expected_yield"],
                    "safety_alerts": s["safety_alerts"],
                }
                for s in (res.get("steps") or [])
            ],
        }, f"Planned {len(res.get('steps') or [])}-step route ({res['overall_yield_est']} est. yield, target_match={res['target_match']})"

    if tool_name == "search_literature_dossier":
        q = str(args.get("query") or "").strip()
        smi = str(args.get("smiles") or "").strip() or None
        res = build_literature_dossier(conn, query=q, smiles=smi)
        return {
            "executive_brief": res.get("executive_brief"),
            "mechanism_and_indications": res.get("mechanism_and_indications"),
            "known_class_liabilities": res.get("known_class_liabilities"),
            "candidate_cross_check": res.get("candidate_cross_check"),
            "pubmed_papers": [{"paper_id": p["paper_id"], "year": p["year"], "title": p["title"]} for p in (res.get("pubmed_papers") or [])[:4]],
            "openalex_works": [{"paper_id": p["paper_id"], "year": p["year"], "title": p["title"]} for p in (res.get("openalex_works") or [])[:4]],
        }, f"Retrieved {len(res.get('pubmed_papers') or [])} PubMed & {len(res.get('openalex_works') or [])} OpenAlex papers"

    if tool_name == "fetch_chemistry_pulse":
        cat = str(args.get("category") or "all").strip() or "all"
        q = str(args.get("query") or "").strip()
        lim = int(args.get("limit") or 10)
        res = fetch_chemistry_pulse(conn, category=cat, query=q, limit=max(1, min(lim, 30)))
        return {
            "category": res.get("category"),
            "count": res.get("count"),
            "offline_fallback": res.get("offline_fallback"),
            "items": [
                {
                    "title": it.get("title"),
                    "source_name": it.get("source_name"),
                    "published": it.get("published"),
                    "url": it.get("url"),
                    "mentioned_molecules": [m.get("name") for m in (it.get("mentioned_molecules") or [])],
                }
                for it in (res.get("items") or [])[:lim]
            ],
        }, f"Retrieved {res.get('count', 0)} Chemistry Pulse items (offline_fallback={res.get('offline_fallback')})"

    if tool_name == "simulate_pharma_clinical_pk":
        smi = str(args.get("smiles") or "").strip()
        mode = str(args.get("mode") or "translation").strip().lower()
        name = str(args.get("name") or "").strip() or None
        prof = compute_full_rdkit_profile(smi, name=name)
        prof.pop("mol", None)
        admet_blk = predict_admet(conn, prof["canonical_smiles"], prof, force=False) if conn is not None else None
        if mode == "populations":
            res = simulate_pharma_populations(prof, admet_blk, {
                "dose_mg": float(args.get("dose_mg") or 100.0),
                "route": str(args.get("route") or "oral"),
            })
            return {
                "pct_in_window": res["pct_in_window"],
                "auc_cv_pct": res["auc_cv_pct"],
                "plain_summary": res["plain_summary"],
                "chemist_summary": res["chemist_summary"],
                "populations": [
                    {"label": r["label"], "auc_fold": r["auc_fold"], "risk_flag": r["risk_flag"], "dose_guidance": r["dose_guidance"]}
                    for r in res["populations"]
                ],
            }, f"Simulated {res['cohort_size']} virtual patients ({res['pct_in_window']}% in window)"
        res = diagnose_pharma_clinical_translation(prof, admet_blk, {
            "ic50_nm": float(args.get("ic50_nm") or 50.0),
            "target_organ": str(args.get("target_organ") or "plasma"),
            "route": str(args.get("route") or "oral"),
        })
        return {
            "predicted_dose_mg": res["predicted_dose_mg"],
            "weakest_barrier": res["weakest_barrier"],
            "herg_margin_fold": res["herg_margin_fold"],
            "dili_rule_of_two_flag": res["dili_rule_of_two_flag"],
            "fih": res["fih"],
            "plain_summary": res["plain_summary"],
            "chemist_summary": res["chemist_summary"],
        }, f"Predicted {res['predicted_dose_mg']} mg {res['regimen'].upper()} ({res['weakest_barrier']} bottleneck)"

    if tool_name == "analyze_formulation_salt_bcs":
        smi = str(args.get("smiles") or "").strip()
        res = compute_formulation_profile(
            smiles=smi,
            name=str(args.get("name") or "").strip(),
            lens=str(args.get("lens") or "pharma"),
            dose_mg=float(args.get("dose_mg") or 100.0),
            salt_id=str(args.get("salt_id") or "free"),
            spray_ph=float(args.get("spray_ph") if args.get("spray_ph") is not None else 6.5),
            water_hardness_ppm=float(args.get("water_hardness_ppm") if args.get("water_hardness_ppm") is not None else 150.0),
            adjuvant_id=str(args.get("adjuvant_id") or "none"),
        )
        return {
            "decision_badge": res["decision_badge"],
            "s0_intrinsic_mg_ml": res["s0_intrinsic_mg_ml"],
            "melting_point_c": res["melting_point_c"],
            "dominant_type": res["dominant_type"],
            "salt_name": res["salt_name"],
            "bcs_class_free": res["pharma_bcs"]["bcs_class_free"],
            "bcs_class_salt": res["pharma_bcs"]["bcs_class_salt"],
            "hard_water_risk": res["agro_tank"]["hard_water_risk"],
            "recommended_formulation": res["agro_tank"]["recommended_formulation"],
            "plain_summary": res["plain_summary"],
            "chemist_summary": res["chemist_summary"],
        }, f"Formulation analysis complete: {res['decision_badge']}"

    if tool_name == "library_action":
        act = str(args.get("action") or "").strip().lower()
        if act == "list_projects":
            rows = conn.execute(
                "SELECT p.id, p.name, p.target_name, COUNT(c.id) AS compound_count FROM mollab_projects p LEFT JOIN mollab_compounds c ON c.project_id = p.id GROUP BY p.id ORDER BY p.id ASC"
            ).fetchall()
            out = [dict(r) for r in rows]
            return {"projects": out}, f"Listed {len(out)} Library projects"

        if act == "list_compounds":
            pid = args.get("project_id")
            q = str(args.get("query") or "").strip().lower()
            sql = "SELECT id, project_id, name, canonical_smiles, mw, clogp, tpsa, qed, sa_score, notes, tags_json, pbpk_summary_json FROM mollab_compounds"
            clauses, params = [], []
            if pid is not None:
                clauses.append("project_id = ?")
                params.append(int(pid))
            if q:
                clauses.append("(LOWER(name) LIKE ? OR LOWER(canonical_smiles) LIKE ? OR LOWER(notes) LIKE ?)")
                params.extend([f"%{q}%", f"%{q}%", f"%{q}%"])
            if clauses:
                sql += " WHERE " + " AND ".join(clauses)
            sql += " ORDER BY updated_at DESC LIMIT 20"
            rows = conn.execute(sql, params).fetchall()
            out = []
            for r in rows:
                pb = json.loads(r["pbpk_summary_json"] or "{}")
                out.append(
                    {
                        "id": r["id"],
                        "project_id": r["project_id"],
                        "name": r["name"],
                        "canonical_smiles": r["canonical_smiles"],
                        "mw": r["mw"],
                        "clogp": r["clogp"],
                        "tpsa": r["tpsa"],
                        "qed": r["qed"],
                        "pbpk_bioavail_pct": pb.get("bioavailability_pct"),
                        "notes": r["notes"],
                    }
                )
            return {"compounds": out}, f"Loaded {len(out)} saved compounds from Library"

        if act == "save_compound":
            smi = str(args.get("smiles") or "").strip()
            nm = str(args.get("name") or "").strip() or None
            notes = str(args.get("notes") or "").strip()
            tags = [str(t).strip() for t in (args.get("tags") or []) if str(t).strip()]
            pid = args.get("project_id")
            if pid is None:
                first = conn.execute("SELECT id FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
                pid = int(first["id"])
            else:
                exists = conn.execute("SELECT 1 FROM mollab_projects WHERE id = ?", (int(pid),)).fetchone()
                if not exists:
                    raise ValueError("Target project not found.")
                pid = int(pid)
            prof = compute_full_rdkit_profile(smi, name=nm)
            mol = prof.pop("mol")
            fp_blob = morgan_fp_bytes(mol)
            admet_blk = predict_admet(conn, prof["canonical_smiles"], prof, force=False)
            pb_nca = simulate_pbpk({"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True}, prof, admet_blk.get("pbpk_priors"))["nca"]
            pb_nca = json.loads(json.dumps(pb_nca, default=float))
            d = prof["descriptors"]
            pains_cnt = sum(1 for a in prof["alerts"] if a["catalog"] == "PAINS")
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT INTO mollab_compounds (
                    project_id, name, smiles, canonical_smiles, inchikey, formula,
                    mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                    profile_json, admet_json, pbpk_summary_json, experimental_json,
                    notes, tags_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?)
                ON CONFLICT(project_id, canonical_smiles) DO UPDATE SET
                    name = excluded.name,
                    profile_json = excluded.profile_json,
                    admet_json = excluded.admet_json,
                    pbpk_summary_json = excluded.pbpk_summary_json,
                    notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE mollab_compounds.notes END,
                    tags_json = CASE WHEN excluded.tags_json != '[]' THEN excluded.tags_json ELSE mollab_compounds.tags_json END,
                    updated_at = excluded.updated_at
                """,
                (
                    pid,
                    prof["name"],
                    smi,
                    prof["canonical_smiles"],
                    prof["inchikey"],
                    prof["formula"],
                    d["mw"],
                    d["clogp"],
                    d["tpsa"],
                    d["qed"],
                    d["sa_score"],
                    pains_cnt,
                    fp_blob,
                    json.dumps(prof),
                    json.dumps(admet_blk),
                    json.dumps(pb_nca),
                    notes,
                    json.dumps(tags),
                    now,
                    now,
                ),
            )
            conn.commit()
            _upsert_card(cards, _card_from_profile(prof, admet_blk, badge="Saved to Library", pbpk_f=pb_nca.get("bioavailability_pct")))
            return {"saved": True, "name": prof["name"], "project_id": pid, "canonical_smiles": prof["canonical_smiles"]}, f"Saved '{prof['name']}' to Library project #{pid}"

        raise ValueError(f"Unsupported library_action '{act}'.")

    if tool_name == "search_lab_memory":
        q = str(args.get("query") or "").strip()
        smi = str(args.get("smiles") or "").strip() or None
        lim = int(args.get("limit") or 6)
        mode = str(args.get("mode") or "semantic").strip().lower()
        res = search_lab_memory(conn, query=q, smiles=smi, limit=lim, auto_index=True, mode=mode)
        for h in (res.get("hits") or [])[:4]:
            if h.get("entity_type") == "compound" and h.get("canonical_smiles"):
                try:
                    prof = compute_full_rdkit_profile(h["canonical_smiles"], name=h["title"])
                    prof.pop("mol", None)
                    _upsert_card(cards, _card_from_profile(prof, badge=f"Sim {int(h['similarity']*100)}%"))
                except Exception:
                    pass
        compact = [
            {
                "entity_type": h["entity_type"],
                "title": h["title"],
                "canonical_smiles": h["canonical_smiles"],
                "similarity": h["similarity"],
                "snippet": h["snippet"],
            }
            for h in (res.get("hits") or [])
        ]
        return {"total_indexed": res["total_indexed"], "hits": compact}, f"Found {len(compact)} semantic Lab Memory hits ({res['total_indexed']} indexed)"

    if tool_name == "triage_analogs_calibrated":
        cmpds = args.get("compounds") or []
        obj = str(args.get("objective") or "Balanced oral lead discovery").strip()
        res = triage_analogs_calibrated(conn, compounds=cmpds, objective=obj)
        for it in (res.get("items") or [])[:6]:
            _upsert_card(
                cards,
                {
                    "name": it["name"],
                    "canonical_smiles": it["canonical_smiles"],
                    "svg": it.get("svg") or "",
                    "badge": f"Rank #{it['rank']} · P(Adv) {int(it['advance_prob']*100)}%",
                },
            )
        compact = [
            {
                "rank": it["rank"],
                "name": it["name"],
                "canonical_smiles": it["canonical_smiles"],
                "advance_prob": it["advance_prob"],
                "desirability_score": it["desirability_score"],
                "tractability_score": it["tractability_score"],
                "risk_class": it["risk_class"],
            }
            for it in (res.get("items") or [])
        ]
        return {"model": res["model"], "ranked": compact}, f"Calibrated triage ranked {len(compact)} analogs (0 output tokens)"

    if tool_name == "start_deep_research_dossier":
        q = str(args.get("query") or "").strip()
        smi = str(args.get("smiles") or "").strip() or None
        md = str(args.get("mode") or "standard").strip()
        job = start_mollab_deep_research(conn, query=q, smiles=smi, mode=md)
        return {
            "job_id": job["id"],
            "interaction_id": job["interaction_id"],
            "status": job["status"],
            "agent": job["agent"],
            "note": "Poll or view the full cited report in MolLab -> Literature -> Deep Research Agent.",
        }, f"Launched Deep Research job #{job['id']} ({job['status']})"

    if tool_name == "get_experimental_evidence":
        smi = str(args.get("smiles") or "").strip()
        inc_live = bool(args.get("include_live_oecd", False))
        ev = get_compound_experimental_evidence(conn, smi, include_live_oecd=inc_live)
        prof = compute_full_rdkit_profile(ev["canonical_smiles"], conn=conn)
        prof.pop("mol", None)
        _upsert_card(
            cards,
            _card_from_profile(
                prof,
                badge=f"{ev['experimental_count']} Exp Records",
            ),
        )
        return {
            "canonical_smiles": ev["canonical_smiles"],
            "cas": ev.get("cas"),
            "experimental_count": ev["experimental_count"],
            "in_silico_dossier_count": ev["in_silico_dossier_count"],
            "iuclid_count": ev["iuclid_count"],
            "oecd_experimental_count": ev["oecd_experimental_count"],
            "oecd_total_corpus_count": ev["oecd_total_corpus_count"],
            "wetlab_count": ev["wetlab_count"],
            "predicted_vs_measured": ev["predicted_vs_measured"],
            "top_records": (ev.get("records") or [])[:15],
        }, (
            f"Found {ev['experimental_count']} experimental & {ev['in_silico_dossier_count']} QSAR study records "
            f"(IUCLID {ev['iuclid_count']}, OECD {ev['oecd_experimental_count']}, Wet-Lab {ev['wetlab_count']})"
        )

    if tool_name == "query_epa_ctx":
        smi = str(args.get("smiles") or "").strip()
        dtx = str(args.get("dtxsid") or "").strip() or None
        force_q = bool(args.get("force", False))
        res = fetch_epa_ctx_profile(conn, smi, dtxsid=dtx, force=force_q)
        summary_msg = (
            f"EPA CompTox ({res.get('dtxsid') or 'unlisted'}): {res.get('overall_signal', '')}"
            + (
                f" · ToxCast {res.get('active_mc')}/{res.get('total_mc')} ({res.get('hit_rate_pct')}%)"
                if res.get("total_mc")
                else ""
            )
            + (f" · ToxValDB {res.get('toxval_total_records', 0)} records" if res.get("found") else "")
        )
        return {
            "configured": res.get("configured"),
            "found": res.get("found"),
            "dtxsid": res.get("dtxsid"),
            "preferred_name": res.get("preferred_name"),
            "casrn": res.get("casrn"),
            "overall_signal": res.get("overall_signal"),
            "plain_summary": res.get("plain_summary"),
            "active_mc": res.get("active_mc"),
            "total_mc": res.get("total_mc"),
            "hit_rate_pct": res.get("hit_rate_pct"),
            "endocrine_flags": res.get("endocrine_flags") or [],
            "toxcast_hits": (res.get("toxcast_hits") or [])[:8],
            "toxval_total_records": res.get("toxval_total_records", 0),
            "toxval_items": (res.get("toxval_items") or [])[:8],
            "cancer_calls": res.get("cancer_calls") or [],
            "genetox": res.get("genetox"),
            "pfas_list_flag": res.get("pfas_list_flag", False),
            "edsp_list_flag": res.get("edsp_list_flag", False),
            "fifra_list_flag": res.get("fifra_list_flag", False),
            "regulatory_lists_total": res.get("regulatory_lists_total", 0),
            "opera_properties": (res.get("opera_properties") or [])[:8],
            "cached": res.get("cached", False),
        }, summary_msg

    if tool_name == "assess_oecd_toolbox":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip() or None
        inc_met = bool(args.get("include_metabolism", True))
        res = assess_with_oecd_toolbox(
            conn,
            smi,
            name=nm,
            include_metabolism=inc_met,
            include_experimental_data=True,
            force=False,
        )
        top_alerts = [
            {"profiler": p["profiler_name"], "categories": p["categories"]}
            for p in (res.get("profilers") or [])
            if p.get("is_alert")
        ][:12]
        return {
            "canonical_smiles": res["canonical_smiles"],
            "source": res["source"],
            "toolbox_version": res.get("toolbox_version", ""),
            "cas": res.get("cas"),
            "headline": res.get("headline"),
            "active_alert_count": res.get("active_alert_count", 0),
            "total_profilers": res.get("total_profilers", 0),
            "top_alerts": top_alerts,
            "metabolites": (res.get("metabolites") or [])[:6],
            "experimental_total_count": res.get("experimental_total_count", 0),
        }, (
            f"OECD Toolbox ({res['source']}): {res['headline'].get('cramer_class', '')} · "
            f"{res.get('active_alert_count', 0)}/{res.get('total_profilers', 0)} alerts · "
            f"{res.get('experimental_total_count', 0)} exp DB records"
        )

    if tool_name == "simulate_plant_biokinetics":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip()
        app_mode = str(args.get("application_mode") or "foliar_spray").strip()
        rate = float(args.get("rate_g_ha") or 100.0)
        adj = str(args.get("adjuvant") or "none").strip()
        res = simulate_plant_biokinetics(
            {
                "smiles": smi,
                "name": nm,
                "application_mode": app_mode,
                "rate_g_ha": rate,
                "adjuvant": adj,
            }
        )
        summ = res.get("summary") or {}
        drv = res.get("drivers") or {}
        tclass = summ.get("translocation_class") or res.get("translocation_class") or "Evaluated"
        return {
            "canonical_smiles": res.get("canonical_smiles", smi),
            "translocation_class": tclass,
            "drivers": drv,
            "summary": summ,
            "notes": res.get("notes", []),
        }, (
            f"Plant Biokinetics ({app_mode}): {tclass} "
            f"(TSCF {drv.get('tscf', '—')}, Kleier {drv.get('kleier_phloem_index', '—')})"
        )

    if tool_name == "diagnose_plant_translation":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip()
        pic50 = float(args.get("enzyme_pic50") or 7.8)
        comp = str(args.get("target_compartment") or "chloroplast_stroma").strip()
        tiss = str(args.get("target_tissue") or "treated_leaf").strip()
        res = diagnose_in_vitro_to_plant(
            {
                "smiles": smi,
                "name": nm,
                "enzyme_pic50": pic50,
                "target_compartment": comp,
                "target_tissue": tiss,
            }
        )
        prof = compute_full_rdkit_profile(res["canonical_smiles"], conn=conn)
        prof.pop("mol", None)
        _upsert_card(
            cards,
            _card_from_profile(
                prof,
                badge=f"Translation {res['overall_translation_score']}/100",
            ),
        )
        return {
            "canonical_smiles": res["canonical_smiles"],
            "overall_translation_score": res["overall_translation_score"],
            "verdict_label": res["verdict_label"],
            "primary_bottleneck_label": res["primary_bottleneck_label"],
            "primary_bottleneck_plain": res["primary_bottleneck_plain"],
            "barriers": res.get("barriers", []),
            "subcellular": res.get("subcellular", {}),
            "plant_metabolism": res.get("plant_metabolism", {}),
            "occupancy_metrics": res.get("occupancy_metrics", {}),
            "pro_herbicide_spray": res.get("pro_herbicide_spray", {}),
            "lead_lab_objective": res.get("lead_lab_objective", ""),
        }, (
            f"Plant Translation: {res['overall_translation_score']}/100 ({res['verdict_label']}) · "
            f"Bottleneck: {res['primary_bottleneck_label']}"
        )

    if tool_name == "simulate_crop_selectivity":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip()
        crop_id = str(args.get("crop_id") or "corn").strip()
        weed_id = str(args.get("weed_id") or "palmer_amaranth").strip()
        safener_id = str(args.get("safener_id") or "none").strip()
        rate = float(args.get("spray_rate_g_ha") or 100.0)
        res = simulate_crop_weed_selectivity(
            {
                "smiles": smi,
                "name": nm,
                "crop_id": crop_id,
                "weed_id": weed_id,
                "safener_id": safener_id,
                "spray_rate_g_ha": rate,
            }
        )
        return {
            "canonical_smiles": res.get("canonical_smiles", smi),
            "crop_label": res.get("crop_label"),
            "weed_label": res.get("weed_label"),
            "safener_label": res.get("safener_label"),
            "selectivity_index": res.get("selectivity_index"),
            "weed_control_pct": res.get("weed_control_pct"),
            "crop_injury_pct": res.get("crop_injury_pct"),
            "verdict_label": res.get("verdict_label"),
            "primary_driver": res.get("primary_driver"),
            "layperson_summary": res.get("layperson_summary"),
            "chemist_summary": res.get("chemist_summary"),
        }, (
            f"Crop Selectivity ({res.get('crop_label')} vs {res.get('weed_label')}): "
            f"SI={res.get('selectivity_index')}x, Weed {res.get('weed_control_pct')}%, Crop Injury {res.get('crop_injury_pct')}%"
        )

    if tool_name == "run_field_agronomy_tool":
        mod = str(args.get("module") or "formulation").strip().lower()
        smi = str(args.get("smiles") or "").strip()
        if mod == "resistance":
            res = simulate_resistance_durability(
                {
                    "smiles": smi,
                    "strategy": str(args.get("strategy") or "solo"),
                }
            )
            return res, (
                f"Resistance Durability ({res.get('strategy')}): "
                f"{res.get('years_to_50pct_resistance')} yr to 50% R · {res.get('verdict_label')}"
            )
        if mod == "soil_leaching":
            res = simulate_soil_column_leaching(
                {
                    "smiles": smi,
                    "soil_texture": str(args.get("soil_texture") or "loam"),
                }
            )
            return res, (
                f"Soil Leaching ({res.get('soil_texture')}): "
                f"GUS {res.get('gus_score')} · Buffer {res.get('recommended_min_buffer_m')}m · {res.get('verdict_label')}"
            )
        res = optimize_formulation_tank_mix(
            {
                "smiles": smi,
                "adjuvant": str(args.get("adjuvant") or "none"),
                "water_hardness_ppm": float(args.get("water_hardness_ppm") or 180.0),
            }
        )
        return res, (
            f"Tank Mix ({res.get('selected_formulation')} + {res.get('selected_adjuvant')}): "
            f"{res.get('effective_delivery_pct')}% delivery (best: {res.get('recommended_formulation')} + {res.get('recommended_adjuvant')})"
        )

    if tool_name == "simulate_gis_field_trials":
        smi = str(args.get("smiles") or "").strip()
        sites = []
        if args.get("custom_lat") is not None and args.get("custom_lon") is not None:
            sites.append(
                {
                    "lat": float(args["custom_lat"]),
                    "lon": float(args["custom_lon"]),
                    "name": str(args.get("site_name") or "").strip() or None,
                }
            )
        res = simulate_gis_field_trials(
            conn,
            {
                "smiles": smi,
                "buffer_width_m": float(args.get("buffer_width_m") or 5.0),
                "include_benchmarks": True if not sites else False,
                "use_live_gis": bool(args.get("use_live_gis", False)),
                "sites": sites,
            },
        )
        return res, (
            f"GIS Field Trials ({res.get('total_sites')} sites): "
            f"{res.get('go_count')} Go · {res.get('caution_count')} Caution · {res.get('stop_count')} Stop | "
            f"Best: {res.get('best_site_name')} · Worst: {res.get('worst_site_name')}"
        )

    if tool_name == "query_alphafold_kinome":
        mode = str(args.get("mode") or "kinase").strip().lower()
        acc = str(args.get("accession") or "").strip()
        min_tier = str(args.get("min_tier") or "low").strip().lower()
        if mode == "protein":
            site_arg = str(args.get("site") or "").strip() or None
            top_k = int(args.get("top_k") or 5)
            res = query_kinome_protein_sites(conn, acc, site=site_arg, min_tier=min_tier, top_k=top_k, max_sites=20)
            s0 = (res.get("sites") or [None])[0]
            top_k_label = ""
            if s0 and s0.get("top_kinases"):
                tk0 = s0["top_kinases"][0]
                top_k_label = f" | top1 {tk0['kinase_gene']} (P={tk0['prob']:.3f}, {s0['confidence_tier']})"
            return res, f"AlphaFold Kinome {res.get('uniprot_id')}{(' ' + site_arg) if site_arg else ''}: {res.get('returned_sites_count')} site(s){top_k_label}"
        else:
            exclude_cis = bool(args.get("exclude_cis", False))
            top_k = int(args.get("top_k") or 15)
            res = query_kinome_kinase_substrates(conn, acc, min_tier=min_tier, exclude_cis=exclude_cis, top_k=top_k)
            s0 = (res.get("substrates") or [None])[0]
            top_s_label = f" | top {s0['substrate_accession']} {s0['site_1idx']} (P={s0['prob']:.3f}, {s0['confidence_tier']})" if s0 else ""
            return res, f"AlphaFold Kinome {res.get('kinase_gene')} ({res.get('kinase_uniprot')}): {res.get('returned_sites_count')} Ser/Thr site(s){top_s_label}"

    if tool_name == "run_tsr_resistance_scan":
        smi = str(args.get("smiles") or "").strip()
        pdb_id = str(args.get("pdb_id") or "6J63").strip().upper()
        res = run_mutant_resistance_docking(
            conn,
            smiles=smi,
            pdb_id=pdb_id,
            conformer_count=6,
            box_size=22.0,
            force=False,
        )
        return res, (
            f"TSR Scan {pdb_id}: Resilience {res.get('tsr_resilience_score')}/100 · {res.get('summary_verdict')}"
        )

    if tool_name == "search_lab_notebook":
        q = str(args.get("query") or "").strip()
        st = str(args.get("status") or "").strip().lower()
        smi = str(args.get("smiles") or "").strip()
        clauses: List[str] = []
        params: List[Any] = []
        if q:
            like = f"%{q}%"
            clauses.append("(title LIKE ? OR content LIKE ? OR active_name LIKE ? OR tags_json LIKE ? OR molecules_json LIKE ?)")
            params.extend([like, like, like, like, like])
        if st:
            clauses.append("status = ?")
            params.append(st)
        if smi:
            clauses.append("(active_smiles = ? OR molecules_json LIKE ?)")
            params.extend([smi, f"%{smi}%"])
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = conn.execute(
            f"SELECT * FROM mollab_notebook_entries {where_sql} ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT 10",
            params,
        ).fetchall()
        hits: List[Dict[str, Any]] = []
        for r in rows:
            mols_raw = json.loads(r["molecules_json"] or "[]") if "molecules_json" in r.keys() else []
            metrics_raw = json.loads(r["metrics_json"] or "[]") if "metrics_json" in r.keys() else []
            hits.append(
                {
                    "id": int(r["id"]),
                    "title": str(r["title"]),
                    "status": str(r["status"]) if "status" in r.keys() else "draft",
                    "category": str(r["category"]),
                    "tags": json.loads(r["tags_json"] or "[]"),
                    "molecules": [
                        {"name": m.get("name"), "role": m.get("role"), "smiles": m.get("canonical_smiles") or m.get("smiles")}
                        for m in (mols_raw if isinstance(mols_raw, list) else [])[:5]
                    ],
                    "metrics": metrics_raw if isinstance(metrics_raw, list) else [],
                    "excerpt": str(r["content"])[:500],
                    "updated_at": str(r["updated_at"]),
                }
            )
        return {"count": len(hits), "entries": hits}, f"Found {len(hits)} Lab Notebook entry/entries"

    if tool_name == "analyze_quantum_reactivity":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip() or None
        solv = str(args.get("solvent") or "water").strip().lower()
        res = compute_quantum_profile(conn, smiles=smi, name=nm, solvent=solv, force=False)
        prof = compute_full_rdkit_profile(res["canonical_smiles"], name=nm or res.get("name"))
        prof.pop("mol", None)
        _upsert_card(cards, _card_from_profile(prof, badge=f"{res['engine']} ΔE {res['gap_ev']} eV"))
        heavy_atoms = [a for a in (res.get("atoms") or []) if a.get("is_heavy")]
        top_cyp = sorted(heavy_atoms, key=lambda a: float(a.get("f_minus") or 0.0), reverse=True)[:3]
        top_nuc = sorted(heavy_atoms, key=lambda a: float(a.get("f_plus") or 0.0), reverse=True)[:3]
        return {
            "canonical_smiles": res["canonical_smiles"],
            "engine": res["engine_label"],
            "solvent": res["solvent"],
            "homo_ev": res["homo_ev"],
            "lumo_ev": res["lumo_ev"],
            "gap_ev": res["gap_ev"],
            "dipole_debye": res["dipole_debye"],
            "solvation_kcal_mol": res.get("solvation_kcal_mol"),
            "min_charge_e": res["min_charge_e"],
            "max_charge_e": res["max_charge_e"],
            "photostability_band": res["photostability_band"],
            "photostability_note": res["photostability_note"],
            "top_cyp_f_minus_atoms": [{"atom": f"#{a['idx']+1}{a['symbol']}", "f_minus": a["f_minus"], "charge": a["partial_charge"]} for a in top_cyp],
            "top_hydrolysis_f_plus_atoms": [{"atom": f"#{a['idx']+1}{a['symbol']}", "f_plus": a["f_plus"], "charge": a["partial_charge"]} for a in top_nuc],
            "plain_summary": res["plain_summary"],
            "chemist_summary": res["chemist_summary"],
        }, f"Quantum {res['engine']}: ΔE={res['gap_ev']} eV ({res['photostability_band']}), μ={res['dipole_debye']} D"

    if tool_name == "run_pose_stability_md":
        smi = str(args.get("smiles") or "").strip()
        pdb_id = str(args.get("pdb_id") or "6J63").strip().upper()
        mut = str(args.get("mutation") or "").strip() or None
        dur = max(5.0, min(20.0, float(args.get("duration_ps") or 10.0)))
        res = run_pose_stability_md(
            conn,
            smiles=smi,
            pdb_id=pdb_id,
            mutation=mut,
            duration_ps=dur,
            n_frames=10,
        )
        return {
            "pdb_id": res["pdb_id"],
            "target_name": res["target_name"],
            "mutation": res.get("mutation"),
            "platform": res["platform"],
            "verdict": res["verdict"],
            "stability_score": res["stability_score"],
            "mean_rmsd_a": res["mean_rmsd_a"],
            "max_rmsd_a": res["max_rmsd_a"],
            "settle_shift_a": res["settle_shift_a"],
            "thermal_fluctuation_a": res["thermal_fluctuation_a"],
            "hbond_persistence_pct": res["hbond_persistence_pct"],
            "top_contacts": res.get("contact_occupancy", [])[:6],
            "layperson_summary": res.get("layperson_summary"),
            "chemist_summary": res.get("chemist_summary"),
        }, f"MD Stability ({res['pdb_id']}{f' {mut}' if mut else ''}): {res['verdict']} ({res['stability_score']}/100, RMSD {res['mean_rmsd_a']} Å)"

    if tool_name == "detect_binding_pockets":
        pdb_id = str(args.get("pdb_id") or "6J63").strip().upper()
        max_pk = max(1, min(6, int(args.get("max_pockets") or 5)))
        res = detect_protein_pockets(pdb_id=pdb_id, max_pockets=max_pk)
        compact_pockets = [
            {
                "pocket_id": p["pocket_id"],
                "site_type": p["site_type"],
                "druggability_score": p["druggability_score"],
                "volume_a3": p["volume_a3"],
                "enclosure_ratio": p["enclosure_ratio"],
                "center": p["center"],
                "avoids_tsr_mutations": p["avoids_tsr_mutations"],
                "lining_residues": p.get("lining_residues", [])[:8],
            }
            for p in (res.get("pockets") or [])
        ]
        return {
            "pdb_id": res["pdb_id"],
            "target_name": res.get("target_name"),
            "pockets": compact_pockets,
            "layperson_summary": res.get("layperson_summary"),
            "chemist_summary": res.get("chemist_summary"),
        }, f"Pocket Finder ({res['pdb_id']}): found {len(compact_pockets)} pockets (top {compact_pockets[0]['site_type']} score {compact_pockets[0]['druggability_score']}/100)" if compact_pockets else f"Pocket Finder ({res['pdb_id']}): 0 pockets detected"

    if tool_name == "predict_molecular_spectra":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip()
        spec = compute_analytical_bundle(smi, name=nm)
        prof = compute_full_rdkit_profile(spec["canonical_smiles"], name=nm or spec["name"])
        prof.pop("mol", None)
        _upsert_card(cards, _card_from_profile(prof, badge=f"M={spec['exact_mass']}"))
        return {
            "name": spec["name"],
            "canonical_smiles": spec["canonical_smiles"],
            "formula": spec["formula"],
            "exact_mass": spec["exact_mass"],
            "ihd_unsaturation": spec["ihd_unsaturation"],
            "esi_pos_adducts": spec["ms"]["adducts"]["pos"][:3],
            "isotope_envelope": spec["ms"]["isotope_envelope"][:4],
            "ms_callouts": spec["ms"]["diagnostic_callouts"],
            "key_fragments": [
                {"mz": f["mz"], "label": f["fragment_label"], "loss": f["formula_loss"]}
                for f in spec["ms"]["fragments"][:6]
            ],
            "ir_bands": [
                {"cm1": b["wavenumber_cm1"], "band": b["band_name"], "strength": b["strength"]}
                for b in spec["ir"]["bands"][:8]
            ],
            "nmr_1h_signals": [
                {"ppm": s["ppm"], "H": s["integration_h"], "mult": s["multiplicity"], "env": s["environment"]}
                for s in spec["nmr"]["proton_signals"][:8]
            ],
            "nmr_13c_count": spec["nmr"]["unique_carbon_signals"],
        }, f"Spectra ({spec['formula']}, M={spec['exact_mass']}): {len(spec['ir']['bands'])} IR bands, {spec['nmr']['unique_proton_signals']} ¹H NMR signals"

    if tool_name == "analyze_stereochem_and_chromophore":
        smi = str(args.get("smiles") or "").strip()
        nm = str(args.get("name") or "").strip()
        po = compute_physorg_overview(smi, name=nm)
        st = po["stereochemistry"]
        uv = po["uvvis"]
        return {
            "name": po["name"],
            "canonical_smiles": po["canonical_smiles"],
            "stereochem_classification": st["classification"],
            "superimposable_on_mirror": st["superimposable"],
            "mirror_rmsd_a": st["mirror_rmsd_a"],
            "chiral_centers": [{"atom": c["atom_label"], "cip": c["cip_label"], "priority": c["priority_order"]} for c in st["chiral_centers"]],
            "double_bonds": st["double_bonds"],
            "rotatable_bond_count": len(po["rotatable_bonds"]),
            "uvvis_lambda_max_nm": uv["lambda_max_nm"],
            "perceived_color": uv["perceived_color_name"],
            "absorbed_band": uv["absorbed_band_name"],
            "chromophore_motif": uv["chromophore_motif"],
        }, f"PhysOrg ({po['name']}): {st['classification']} | UV-Vis {uv['lambda_max_nm']} nm ({uv['perceived_color_name']})"

    if tool_name == "analyze_functional_groups_and_reactions":
        smi_a = str(args.get("smiles_a") or "").strip()
        smi_b = str(args.get("smiles_b") or "").strip()
        fg = analyze_functional_groups(smi_a)
        rxn_out = simulate_reaction(conn, reactant_a=smi_a, reactant_b=smi_b) if smi_b else None
        return {
            "name": fg["name"],
            "canonical_smiles": fg["canonical_smiles"],
            "functional_groups": [{"group": g["group_name"], "role": g["electronic_role"], "pka": g["pka_note"]} for g in fg["groups"]],
            "protecting_group_warnings": fg["protecting_group_warnings"],
            "simulated_reactions": [
                {
                    "reaction": r["name"],
                    "atom_economy_pct": r["atom_economy_pct"],
                    "conditions": r["conditions"],
                    "major_product": r["products"][0]["canonical_smiles"] if r["products"] else None,
                }
                for r in (rxn_out["matched_reactions"][:4] if rxn_out else [])
            ],
        }, f"Reactions/IFG ({fg['name']}): {len(fg['groups'])} groups" + (f", {rxn_out['matched_count']} matched rxns" if rxn_out else "")

    if tool_name == "analyze_ph_speciation_and_bench":
        smi = str(args.get("smiles") or "").strip()
        target_ph = float(args.get("target_ph") if args.get("target_ph") is not None else 7.4)
        conc_mm = float(args.get("stock_conc_mm") if args.get("stock_conc_mm") is not None else 10.0)
        vol_ml = float(args.get("stock_vol_ml") if args.get("stock_vol_ml") is not None else 1.0)
        tit = compute_ph_titration(smi, target_ph=target_ph)
        rec = compute_bench_recipe(
            mode="stock",
            smiles=smi,
            target_conc=conc_mm,
            conc_unit="mM",
            target_volume=vol_ml,
            volume_unit="mL",
        )
        return {
            "name": tit["name"],
            "canonical_smiles": tit["canonical_smiles"],
            "target_ph": tit["target_ph"],
            "isoelectric_pi": tit["isoelectric_pi"],
            "sites": [{"label": s["label"], "kind": s["kind"], "pka": s["pka"]} for s in tit["sites"]],
            "target_summary": tit["target_summary"],
            "stock_recipe": {
                "conc_mm": conc_mm,
                "volume_ml": vol_ml,
                "mass_mg": rec["mass_mg"],
                "mw": rec["mw"],
            },
        }, (
            f"Bench/Equilibria ({tit['name']} @ pH {tit['target_ph']}): "
            f"{tit['target_summary']['dominant_label']} ({tit['target_summary']['dominant_pct']}%), "
            f"LogD={tit['target_summary']['logd']}, {conc_mm:g} mM ({vol_ml:g} mL)={rec['mass_mg']} mg"
        )

    if tool_name == "fit_adme_assay":
        res = fit_adme_assay(
            str(args.get("assay_type") or "microsomal"),
            csv_text=str(args.get("csv_text") or ""),
            species=str(args.get("species") or "human"),
            protein_mg_ml=float(args.get("protein_mg_ml") or 0.5),
            assay_format=str(args.get("assay_format") or "caco2"),
            c0_donor=float(args.get("c0_donor") or 10.0),
            c_acceptor_ab=float(args.get("c_acceptor_ab") or 0.0),
            c_acceptor_ba=float(args.get("c_acceptor_ba") or 0.0),
            c_buffer=float(args.get("c_buffer") or 0.0),
            c_plasma=float(args.get("c_plasma") or 0.0),
            dilution_factor=float(args.get("dilution_factor") or 1.0),
        )
        return res, f"ADME Assay ({res['assay_type']}): {res['decision_badge']}"

    if tool_name == "fit_plate_potency_assay":
        res = fit_plate_potency_assay(
            str(args.get("assay_type") or "plate_qc"),
            csv_text=str(args.get("csv_text") or ""),
            comparison_mode=str(args.get("comparison_mode") or "selectivity"),
            ic50_nm=float(args.get("ic50_nm") or 50.0),
            substrate_um=float(args.get("substrate_um") or 50.0),
            km_um=float(args.get("km_um") or 10.0),
            mechanism=str(args.get("mechanism") or "competitive"),
            enzyme_conc_nm=float(args.get("enzyme_conc_nm") or 0.0),
            drug_a_name=str(args.get("drug_a_name") or "Agent A"),
            drug_b_name=str(args.get("drug_b_name") or "Agent B"),
            synergy_goal=str(args.get("synergy_goal") or "efficacy"),
        )
        return res, f"Plate & Potency ({res['assay_type']}): {res['decision_badge']}"

    if tool_name == "fit_env_fate_assay":
        res = fit_env_fate_assay(
            str(args.get("assay_type") or "focus_dt50"),
            csv_text=str(args.get("csv_text") or ""),
            oc_pct=float(args.get("oc_pct") or 2.0),
            smiles=str(args.get("smiles") or ""),
        )
        return res, f"Env-Fate Assay ({res['assay_type']}): {res['decision_badge']}"

    if tool_name == "check_pose_sanity":
        from .docking import parse_pdb_pocket
        from .docking_targets import fetch_pdb_text
        from .pose_sanity import evaluate_pose_sanity

        pdb_id = str(args.get("pdb_id") or "").strip().upper() or None
        receptor_atoms = None
        if pdb_id:
            try:
                receptor_atoms = parse_pdb_pocket(fetch_pdb_text(pdb_id)).get("pocket_atoms")
            except Exception:
                receptor_atoms = None
        res = evaluate_pose_sanity(
            molblock=str(args.get("molblock") or ""),
            receptor_atoms=receptor_atoms,
            expected_smiles=str(args.get("expected_smiles") or "").strip() or None,
        )
        return res, res["plain_summary"]

    if tool_name == "audit_qsar_dataset":
        from .qsar_hygiene import audit_qsar_dataset

        res = audit_qsar_dataset(
            csv_text=str(args.get("csv_text") or ""),
            smiles_col=str(args.get("smiles_col") or ""),
            target_col=str(args.get("target_col") or ""),
        )
        return res, res["plain_summary"]

    if tool_name == "flag_nmr_solvent_impurities":
        from .nmr_tools import flag_nmr_impurities

        peaks = [float(x) for x in (args.get("peaks_ppm") or [])]
        res = flag_nmr_impurities(
            peaks_ppm=peaks,
            solvent=str(args.get("solvent") or "CDCl3"),
            nucleus=str(args.get("nucleus") or "1H"),
        )
        return res, res["plain_summary"]

    if tool_name == "simulate_tlc_plate":
        from .tlc_sim import simulate_tlc_plate

        res = simulate_tlc_plate(
            compounds=list(args.get("compounds") or []),
            eluent_system=str(args.get("eluent_system") or "hexane_etoac"),
            polar_pct=float(args.get("polar_pct") if args.get("polar_pct") is not None else 30.0),
            modifier=str(args.get("modifier") or "none"),
        )
        return res, res["plain_summary"]

    raise ValueError(f"Unknown agent tool '{tool_name}'.")

