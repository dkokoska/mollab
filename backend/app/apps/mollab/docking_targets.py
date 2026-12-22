import os
import tempfile
import urllib.error
import urllib.request
from typing import Any, Dict, List

from . import db as mollab_db

OFF_TARGET_PDBS = {"5VA2", "1TQN"}

REFERENCE_BENCHMARKS_KCAL: Dict[str, float] = {
    "6J63": -9.1,
    "1YBH": -8.9,
    "2P1Q": -7.8,
    "1G6S": -7.5,
    "3K8X": -8.8,
    "5N56": -8.6,
    "1EA1": -8.4,
    "2C9G": -8.1,
    "1D0I": -8.0,
    "3LN1": -9.3,
    "1M17": -8.7,
    "1UDT": -9.0,
    "2RH1": -8.4,
    "1TQN": -7.9,
    "5VA2": -7.6,
    "1DWC": -8.5,
    "6LU7": -8.2,
    "1IEP": -9.4,
    "4LXZ": -8.3,
    "4UND": -9.1,
    "4EY7": -8.8,
    "2V5Z": -8.6,
    "1HWK": -8.9,
    "1X70": -8.5,
    "2W9H": -8.2,
    "1HSG": -9.0,
    "1HCK": -8.6,
    "4MNE": -9.2,
    "1Q5K": -8.4,
    "3BLQ": -8.8,
}

DOCKING_TARGETS: List[Dict[str, Any]] = [
    {
        "pdb_id": "3LN1",
        "name": "COX-2 (Cyclooxygenase-2)",
        "family": "Oxidoreductase / NSAID Target",
        "domain": "pharma",
        "therapeutic_area": "Inflammation",
        "moa_code": "Pharma · COX-2",
        "moa_group": "Selective COX-2 NSAID anti-inflammatory inhibitors",
        "resistance_sites": [
            {
                "residue": "VAL523",
                "mutation": "Val523Ile",
                "risk": "High",
                "note": "Reverts COX-2 to COX-1 steric gatekeeper (Ile523), closing the sulfonamide side pocket used by coxibs.",
            },
            {
                "residue": "ARG513",
                "mutation": "Arg513His",
                "risk": "Moderate",
                "note": "Side-pocket polar anchor stabilizing sulfonamide/methylsulfone warheads.",
            },
        ],
        "description": "Co-crystallized with celecoxib; classic benchmark pocket for NSAIDs & coxibs.",
        "ligand_resname": "CEL",
        "default_center": [30.5, -22.2, -16.8],
    },
    {
        "pdb_id": "1M17",
        "name": "EGFR Tyrosine Kinase",
        "family": "Kinase / Oncology Target",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · EGFR",
        "moa_group": "Epidermal growth factor receptor tyrosine kinase inhibitors",
        "resistance_sites": [
            {
                "residue": "THR766",
                "mutation": "Thr766Met",
                "risk": "High",
                "note": "Clinical EGFR T790M gatekeeper mutation (Thr766 in 1M17 numbering) causing steric clash with 1st-gen TKIs & higher ATP affinity.",
            },
            {
                "residue": "CYS773",
                "mutation": "Cys773Ser",
                "risk": "High",
                "note": "C797S active-site substitution eliminating covalent warhead anchoring for 3rd-gen EGFR inhibitors.",
            },
        ],
        "description": "Epidermal growth factor receptor kinase domain bound to erlotinib.",
        "ligand_resname": "AQ4",
        "default_center": [22.0, 0.3, 52.8],
    },
    {
        "pdb_id": "1IEP",
        "name": "BCR-ABL1 Tyrosine Kinase",
        "family": "Kinase / Oncology (DFG-Out)",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · ABL1",
        "moa_group": "Type-II DFG-out kinase inhibitors (Imatinib / Nilotinib)",
        "resistance_sites": [
            {
                "residue": "THR315",
                "mutation": "Thr315Ile",
                "risk": "High",
                "note": "BCR-ABL1 T315I gatekeeper mutation removes the critical hinge H-bond & blocks Type-II Imatinib entry.",
            },
            {
                "residue": "TYR253",
                "mutation": "Tyr253His",
                "risk": "Moderate",
                "note": "P-loop mutation destabilizing inactive DFG-out imatinib binding conformation.",
            },
            {
                "residue": "GLU255",
                "mutation": "Glu255Lys",
                "risk": "Moderate",
                "note": "P-loop charge reversal impairing imatinib/dasatinib affinity.",
            },
        ],
        "description": "ABL1 kinase in inactive DFG-out conformation co-crystallized with Imatinib (STI-571).",
        "ligand_resname": "STI",
        "default_center": [15.6, 53.4, 15.5],
    },
    {
        "pdb_id": "4LXZ",
        "name": "Human HDAC2 (Histone Deacetylase 2)",
        "family": "Epigenetic Zn²⁺ Metalloenzyme / Oncology",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · HDAC2",
        "moa_group": "Zn2+-chelating histone deacetylase epigenetic inhibitors (Vorinostat)",
        "resistance_sites": [
            {
                "residue": "TYR308",
                "mutation": "Tyr308Phe",
                "risk": "High",
                "note": "Catalytic oxyanion Tyr308 stabilizing hydroxamate Zn²⁺ coordination.",
            },
            {
                "residue": "HIS145",
                "mutation": "His145Ala",
                "risk": "Moderate",
                "note": "Catalytic general-base histidine inside the tubular acetyl-lysine channel.",
            },
        ],
        "description": "Zn²⁺ catalytic tunnel bound to Vorinostat (SAHA); classic metalloenzyme hydroxamate/benzamide pocket.",
        "ligand_resname": "SHH",
        "default_center": [23.8, -16.8, 1.5],
    },
    {
        "pdb_id": "4UND",
        "name": "Human PARP1 Catalytic Domain",
        "family": "DNA Damage Repair / Synthetic Lethality",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · PARP1",
        "moa_group": "NAD+-competitive PARP1/2 trapping inhibitors (Olaparib / Talazoparib)",
        "resistance_sites": [
            {
                "residue": "TYR907",
                "mutation": "Tyr907Ala",
                "risk": "High",
                "note": "Nicotinamide π-stacking floor residue anchoring benzamide/phthalazinone warheads.",
            },
            {
                "residue": "GLY863",
                "mutation": "Gly863Ala",
                "risk": "High",
                "note": "Hinge backbone H-bond donor/acceptor cleft for NAD+ mimics.",
            },
        ],
        "description": "Human PARP1 catalytic NAD+ pocket co-crystallized with talazoparib-class inhibitor.",
        "ligand_resname": "09L",
        "default_center": [18.5, 42.0, 29.5],
    },
    {
        "pdb_id": "4EY7",
        "name": "Human Acetylcholinesterase (hAChE)",
        "family": "Serine Hydrolase / CNS Alzheimer's",
        "domain": "pharma",
        "therapeutic_area": "CNS",
        "moa_code": "Pharma · hAChE",
        "moa_group": "CNS reversible AChE inhibitors (Donepezil / Rivastigmine)",
        "resistance_sites": [
            {
                "residue": "TRP86",
                "mutation": "Trp86Ala",
                "risk": "High",
                "note": "Choline cation-π site anchoring protonated piperidines/tertiary amines.",
            },
            {
                "residue": "TRP286",
                "mutation": "Trp286Ala",
                "risk": "Moderate",
                "note": "Peripheral anionic site (PAS) π-stacking indanone rings like donepezil.",
            },
        ],
        "description": "Human brain AChE aromatic gorge bound to Donepezil; contrast against Drosophila IRAC 1A/1B AChE (1QON).",
        "ligand_resname": "E20",
        "default_center": [-14.0, -43.8, 27.6],
    },
    {
        "pdb_id": "2V5Z",
        "name": "Human Monoamine Oxidase B (MAO-B)",
        "family": "FAD Flavoenzyme / CNS Parkinson's",
        "domain": "pharma",
        "therapeutic_area": "CNS",
        "moa_code": "Pharma · MAO-B",
        "moa_group": "Selective reversible/irreversible MAO-B neuroprotective inhibitors",
        "resistance_sites": [
            {
                "residue": "ILE199",
                "mutation": "Ile199Ala",
                "risk": "High",
                "note": "Isoform-selectivity gate residue distinguishing MAO-B vs MAO-A entrance cavity.",
            },
            {
                "residue": "TYR326",
                "mutation": "Tyr326Ile",
                "risk": "Moderate",
                "note": "Aromatic clamp separating entrance and FAD substrate cavities.",
            },
        ],
        "description": "Bipartite hydrophobic CNS pocket co-crystallized with safinamide near the FAD cofactor.",
        "ligand_resname": "SAG",
        "default_center": [52.0, 156.0, 28.5],
    },
    {
        "pdb_id": "1HWK",
        "name": "Human HMG-CoA Reductase (Statins)",
        "family": "Oxidoreductase / Cardiometabolic",
        "domain": "pharma",
        "therapeutic_area": "Cardiometabolic",
        "moa_code": "Pharma · HMGCR",
        "moa_group": "3,5-Dihydroxyheptanoate mevalonate transition-state mimics (Statins)",
        "resistance_sites": [
            {
                "residue": "GLU559",
                "mutation": "Glu559Ala",
                "risk": "High",
                "note": "Catalytic acidic clamp coordinating statin β-hydroxy acid headgroup.",
            },
            {
                "residue": "ARG590",
                "mutation": "Arg590Ala",
                "risk": "High",
                "note": "Positively charged carboxylate salt-bridge anchor in the HMG pocket.",
            },
        ],
        "description": "Cholesterol biosynthesis rate-limiting dimer interface co-crystallized with Atorvastatin.",
        "ligand_resname": "117",
        "default_center": [18.5, 9.2, 13.8],
    },
    {
        "pdb_id": "1X70",
        "name": "Human DPP-4 (Dipeptidyl Peptidase IV)",
        "family": "Serine Protease / Type-2 Diabetes",
        "domain": "pharma",
        "therapeutic_area": "Cardiometabolic",
        "moa_code": "Pharma · DPP-4",
        "moa_group": "Incretin-preserving gliptin DPP-4 inhibitors (Sitagliptin)",
        "resistance_sites": [
            {
                "residue": "GLU205",
                "mutation": "Glu205Ala",
                "risk": "High",
                "note": "Glu205/Glu206 twin glutamate dyad locking the primary β-amine of gliptins.",
            },
            {
                "residue": "PHE357",
                "mutation": "Phe357Ala",
                "risk": "Moderate",
                "note": "S2-extensive aromatic shelf boosting sitagliptin potency vs. DPP-8/9.",
            },
        ],
        "description": "DPP-4 S1/S2 pocket co-crystallized with Sitagliptin β-aminoamide inhibitor.",
        "ligand_resname": "715",
        "default_center": [40.8, 50.5, 35.5],
    },
    {
        "pdb_id": "1UDT",
        "name": "PDE5A (Phosphodiesterase-5)",
        "family": "Hydrolase / Cardiovascular",
        "domain": "pharma",
        "therapeutic_area": "Cardiometabolic",
        "moa_code": "Pharma · PDE5A",
        "moa_group": "cGMP-selective phosphodiesterase-5 inhibitors (Sildenafil / Tadalafil)",
        "description": "Catalytic pocket of PDE5 co-crystallized with sildenafil.",
        "ligand_resname": "VIA",
        "default_center": [10.4, 21.8, 39.2],
    },
    {
        "pdb_id": "2RH1",
        "name": "β2-Adrenergic Receptor",
        "family": "GPCR / Autonomic",
        "domain": "pharma",
        "therapeutic_area": "CNS",
        "moa_code": "Pharma · β2-AR",
        "moa_group": "Class A GPCR bronchodilators & β-blockers",
        "description": "Class A GPCR transmembrane orthosteric binding site with carazolol.",
        "ligand_resname": "CAU",
        "default_center": [-35.2, 6.2, 7.8],
    },
    {
        "pdb_id": "1DWC",
        "name": "Human α-Thrombin",
        "family": "Serine Protease / Coagulation",
        "domain": "pharma",
        "therapeutic_area": "Cardiometabolic",
        "moa_code": "Pharma · Thrombin",
        "moa_group": "Direct Factor IIa anticoagulants (Dabigatran / Argatroban)",
        "description": "S1 specificity pocket with Asp189 salt-bridge site (MIT inhibitor).",
        "ligand_resname": "MIT",
        "default_center": [27.0, 12.0, 18.0],
    },
    {
        "pdb_id": "2W9H",
        "name": "Bacterial DHFR (S. aureus)",
        "family": "Oxidoreductase / Antibacterial AMR",
        "domain": "pharma",
        "therapeutic_area": "Anti-Infective",
        "moa_code": "Pharma · DHFR",
        "moa_group": "Bacterial dihydrofolate reductase folate-antagonist antibiotics",
        "resistance_sites": [
            {
                "residue": "PHE98",
                "mutation": "Phe98Tyr",
                "risk": "High",
                "note": "Clinical MRSA trimethoprim-resistance mutation adding a steric/H-bond phenol clash.",
            },
            {
                "residue": "ILE50",
                "mutation": "Ile50Leu",
                "risk": "Moderate",
                "note": "Hydrophobic folate-tail pocket modulation impacting diaminopyrimidines.",
            },
        ],
        "description": "Staphylococcus aureus DHFR active site bound to Trimethoprim + NADPH.",
        "ligand_resname": "TOP",
        "default_center": [14.5, 29.0, 40.5],
    },
    {
        "pdb_id": "1HSG",
        "name": "HIV-1 Protease",
        "family": "Aspartyl Protease / Antiviral",
        "domain": "pharma",
        "therapeutic_area": "Anti-Infective",
        "moa_code": "Pharma · HIV-PR",
        "moa_group": "Asp25 catalytic-dyad HIV protease transition-state inhibitors",
        "resistance_sites": [
            {
                "residue": "VAL82",
                "mutation": "Val82Ala",
                "risk": "High",
                "note": "Classic primary clinical resistance mutation widening S1/S1' subpockets.",
            },
            {
                "residue": "ILE84",
                "mutation": "Ile84Val",
                "risk": "High",
                "note": "Multi-PI cross-resistance mutation attenuating hydrophobic van der Waals packing.",
            },
        ],
        "description": "Homodimeric Asp25/Asp25' catalytic cleft co-crystallized with Indinavir (MK1).",
        "ligand_resname": "MK1",
        "default_center": [13.0, 22.5, 5.5],
    },
    {
        "pdb_id": "6LU7",
        "name": "SARS-CoV-2 Main Protease (Mpro)",
        "family": "Viral Cysteine Protease",
        "domain": "pharma",
        "therapeutic_area": "Anti-Infective",
        "moa_code": "Pharma · Mpro",
        "moa_group": "Coronavirus 3CLpro covalent/non-covalent inhibitors (Nirmatrelvir)",
        "description": "Cys145-His41 catalytic cleft co-crystallized with peptidomimetic N3.",
        "ligand_resname": "N3",
        "default_center": [-10.7, 12.5, 68.8],
    },
    {
        "pdb_id": "1HCK",
        "name": "CDK2 (Cyclin-Dependent Kinase 2 · Ser/Thr)",
        "family": "Ser/Thr Kinase / Cell Cycle (CMGC)",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · CDK2",
        "moa_group": "Ser/Thr cell-cycle CDK2 ATP-site inhibitors (Roscovitine / Dinaciclib)",
        "resistance_sites": [
            {
                "residue": "PHE80",
                "mutation": "Phe80Leu/Gly",
                "risk": "High",
                "note": "ATP-pocket gatekeeper residue controlling hydrophobic back-pocket access.",
            },
            {
                "residue": "LEU83",
                "mutation": "Leu83 hinge",
                "risk": "Catalytic",
                "note": "Conserved hinge backbone donor/acceptor anchoring adenine & purine inhibitors.",
            },
            {
                "residue": "ASP145",
                "mutation": "Asp145 (DFG)",
                "risk": "Catalytic",
                "note": "Mg²⁺-coordinating DFG catalytic triad residue.",
            },
        ],
        "description": "Human CDK2 Ser/Thr kinase ATP pocket matched to AlphaFold Kinome (P24941).",
        "ligand_resname": "ATP",
        "default_center": [10.0, 26.5, 10.5],
    },
    {
        "pdb_id": "4MNE",
        "name": "BRAF Ser/Thr Kinase (V600E Oncogene)",
        "family": "Ser/Thr Kinase / MAPK (TKL)",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · BRAF",
        "moa_group": "MAPK/RAF Ser/Thr kinase inhibitors (Vemurafenib / Dabrafenib)",
        "resistance_sites": [
            {
                "residue": "THR529",
                "mutation": "Thr529Asn/Ile",
                "risk": "High",
                "note": "Gatekeeper substitution blocking sulfonamide & ureaRAF inhibitors.",
            },
            {
                "residue": "CYS532",
                "mutation": "Cys532 hinge",
                "risk": "Catalytic",
                "note": "Hinge H-bond anchor stabilizing azaindole / pyrimidine core.",
            },
            {
                "residue": "ASP594",
                "mutation": "Asp594 (DFG)",
                "risk": "Catalytic",
                "note": "DFG-in/out activation loop catalytic aspartate.",
            },
        ],
        "description": "Human BRAF V600E Ser/Thr kinase pocket matched to AlphaFold Kinome (P15056).",
        "ligand_resname": "032",
        "default_center": [17.5, -18.0, 20.5],
    },
    {
        "pdb_id": "1Q5K",
        "name": "GSK3β (Glycogen Synthase Kinase-3 Beta · Ser/Thr)",
        "family": "Ser/Thr Kinase / Tau Signaling (CMGC)",
        "domain": "pharma",
        "therapeutic_area": "CNS / Alzheimer's",
        "moa_code": "Pharma · GSK3B",
        "moa_group": "CNS Tau-kinase GSK3β inhibitors (Tideglusib / CHIR-99021)",
        "resistance_sites": [
            {
                "residue": "LEU132",
                "mutation": "Leu132 gatekeeper",
                "risk": "Moderate",
                "note": "Bulky hydrophobic gatekeeper shaping selectivity over CDK2/ERK2.",
            },
            {
                "residue": "VAL135",
                "mutation": "Val135 hinge",
                "risk": "Catalytic",
                "note": "Backbone hinge H-bond anchor for ATP-competitive scaffolds.",
            },
            {
                "residue": "ASP200",
                "mutation": "Asp200 (DFG)",
                "risk": "Catalytic",
                "note": "DFG activation-loop aspartate critical for Mg²⁺/ATP binding.",
            },
        ],
        "description": "Human GSK3β Ser/Thr kinase ATP site matched to AlphaFold Kinome (P49841).",
        "ligand_resname": "TMU",
        "default_center": [23.8, 22.4, 9.8],
    },
    {
        "pdb_id": "3BLQ",
        "name": "CDK9 / P-TEFb (Transcriptional Ser/Thr Kinase)",
        "family": "Ser/Thr Kinase / Transcription (CMGC)",
        "domain": "pharma",
        "therapeutic_area": "Oncology",
        "moa_code": "Pharma · CDK9",
        "moa_group": "P-TEFb transcriptional elongation CDK9 inhibitors (Flavopiridol / AZD4573)",
        "resistance_sites": [
            {
                "residue": "PHE103",
                "mutation": "Phe103 gatekeeper",
                "risk": "Moderate",
                "note": "ATP-cleft gatekeeper modulating CDK9 vs. CDK2 selectivity.",
            },
            {
                "residue": "CYS106",
                "mutation": "Cys106 hinge",
                "risk": "Catalytic",
                "note": "Hinge backbone H-bond anchor for chromone & pyrimidine scaffolds.",
            },
            {
                "residue": "ASP167",
                "mutation": "Asp167 (DFG)",
                "risk": "Catalytic",
                "note": "Conserved DFG catalytic triad residue.",
            },
        ],
        "description": "Human CDK9/Cyclin T1 Ser/Thr kinase pocket matched to AlphaFold Kinome (P50750).",
        "ligand_resname": "FVP",
        "default_center": [31.2, 27.6, 51.4],
    },
    {
        "pdb_id": "1TQN",
        "name": "CYP3A4 Cytochrome P450",
        "family": "Metabolic Enzyme",
        "domain": "pharma",
        "therapeutic_area": "Safety / ADME",
        "moa_code": "Off-Target · CYP3A4",
        "moa_group": "Hepatic drug-metabolizing CYP3A4 DDI & oxidative clearance",
        "description": "Human liver CYP3A4 heme active site driving Phase I clearance & DDI.",
        "ligand_resname": "HEM",
        "default_center": [-18.5, -23.0, -12.0],
    },
    {
        "pdb_id": "5VA2",
        "name": "hERG K+ Channel (Kv11.1)",
        "family": "Ion Channel / Cardiotoxicity Off-Target",
        "domain": "pharma",
        "therapeutic_area": "Safety / Cardiac",
        "moa_code": "Off-Target · hERG",
        "moa_group": "Cardiac IKr potassium channel QT-prolongation liability pocket",
        "description": "Central inner cavity behind Y652/F656 mediating drug-induced QT prolongation.",
        "ligand_resname": None,
        "default_center": [74.0, 74.0, 71.0],
    },
    {
        "pdb_id": "6J63",
        "name": "HPPD (4-Hydroxyphenylpyruvate Dioxygenase · HRAC 27)",
        "family": "Herbicide Target / Bleacher (Arabidopsis)",
        "domain": "agro",
        "moa_code": "HRAC 27",
        "moa_group": "4-Hydroxyphenylpyruvate dioxygenase inhibitors (triketones, pyrazolones, isoxazoles)",
        "resistance_sites": [
            {
                "residue": "HIS226",
                "mutation": "His226 / His308 / Glu394 triad",
                "risk": "Catalytic",
                "note": "Fe(II)-coordinating catalytic triad essential for bidentate chelator binding.",
            },
            {
                "residue": "PHE381",
                "mutation": "Phe381 / Phe424 pi-clamp",
                "risk": "Moderate",
                "note": "Aromatic sandwich stabilizing benzoyl/triketone ring; field resistance is predominantly metabolic CYP.",
            },
            {
                "residue": "GLN307",
                "mutation": "Gln307 / Asn423 entrance",
                "risk": "Low",
                "note": "Pocket-mouth polar cap controlling foliar-analog steric tolerance.",
            },
        ],
        "description": "Plant HPPD non-heme iron active site co-crystallized with NTBC (mesotrione class).",
        "ligand_resname": "NTD",
        "default_center": [22.9, 1.7, 24.5],
    },
    {
        "pdb_id": "1YHY",
        "name": "ALS / AHAS (Acetohydroxyacid Synthase · HRAC 2)",
        "family": "Herbicide Target / Branched-Chain AA (Arabidopsis)",
        "domain": "agro",
        "moa_code": "HRAC 2",
        "moa_group": "Acetolactate synthase inhibitors (sulfonylureas, imidazolinones, triazolopyrimidines)",
        "resistance_sites": [
            {
                "residue": "PRO197",
                "mutation": "Pro197Ser/Thr/Ala/Leu",
                "risk": "High",
                "note": "Most frequent global field TSR mutation (~40+ weed species); confers strong sulfonylurea resistance.",
            },
            {
                "residue": "TRP574",
                "mutation": "Trp574Leu",
                "risk": "High",
                "note": "Broad cross-resistance across sulfonylureas, imidazolinones, and triazolopyrimidines.",
            },
            {
                "residue": "ALA122",
                "mutation": "Ala122Thr/Tyr",
                "risk": "Moderate",
                "note": "Imidazolinone-selective resistance pocket substitution.",
            },
            {
                "residue": "ASP376",
                "mutation": "Asp376Glu",
                "risk": "High",
                "note": "Cross-resistance anchor in the substrate access funnel.",
            },
            {
                "residue": "SER653",
                "mutation": "Ser653Asn/Thr",
                "risk": "Moderate",
                "note": "Tail-end resistance site affecting imidazolinones and pyrimidinyl-thiobenzoates.",
            },
        ],
        "description": "Plant acetohydroxyacid synthase herbicide pocket bound to sulfonylurea inhibitor.",
        "ligand_resname": "1MM",
        "default_center": [54.1, 55.1, 46.5],
    },
    {
        "pdb_id": "1SEZ",
        "name": "PPO (Protoporphyrinogen IX Oxidase · HRAC 14)",
        "family": "Herbicide Target / Chlorophyll Biosynthesis (Tobacco)",
        "domain": "agro",
        "moa_code": "HRAC 14",
        "moa_group": "Protoporphyrinogen oxidase inhibitors (diphenylethers, N-phenylphthalimides, pyrimidindiones)",
        "resistance_sites": [
            {
                "residue": "ARG98",
                "mutation": "Arg98Leu/Gly (Amaranthus Arg128)",
                "risk": "High",
                "note": "Key propionate salt-bridge residue; Arg128 substitution drives broad Amaranthus PPO resistance.",
            },
            {
                "residue": "GLY210",
                "mutation": "Delta-Gly210 codon deletion",
                "risk": "High",
                "note": "Signature waterhemp/Palmer amaranth deletion enlarging PPO2 helix turn and dropping affinity.",
            },
            {
                "residue": "GLY399",
                "mutation": "Gly399Ala",
                "risk": "High",
                "note": "Introduces methyl steric clash against fomesafen & flumioxazin rings.",
            },
            {
                "residue": "PHE392",
                "mutation": "Phe392 aromatic gate",
                "risk": "Moderate",
                "note": "FAD-adjacent pi-stacking gatekeeper stabilizing planar heterocyclic cores.",
            },
        ],
        "description": "Plant mitochondrial/plastid PPO FAD-binding site with diphenylether/phenylpyrazole pocket.",
        "ligand_resname": "OMN",
        "default_center": [-43.2, 14.4, 46.9],
    },
    {
        "pdb_id": "1G6S",
        "name": "EPSP Synthase (HRAC 9 · Shikimate Pathway)",
        "family": "Herbicide Target / Amino Acid Synthesis",
        "domain": "agro",
        "moa_code": "HRAC 9",
        "moa_group": "5-enolpyruvylshikimate-3-phosphate synthase inhibitors (glycine / phosphonate mimics)",
        "resistance_sites": [
            {
                "residue": "PRO101",
                "mutation": "Pro106Ser/Thr/Ala (plant) / E. coli Pro101",
                "risk": "High",
                "note": "Shifts active-site loop, reducing glyphosate affinity (TIPS allele component).",
            },
            {
                "residue": "THR97",
                "mutation": "Thr102Ile (plant) / E. coli Thr97",
                "risk": "High",
                "note": "Paired with P106S in double-mutant TIPS high-level glyphosate resistance.",
            },
            {
                "residue": "GLY96",
                "mutation": "Gly96Ala / CP4 insensitivity",
                "risk": "High",
                "note": "Blocks phosphonate coordination without preventing PEP catalysis.",
            },
        ],
        "description": "5-enolpyruvylshikimate-3-phosphate synthase ternary complex with glyphosate & S3P.",
        "ligand_resname": "GPJ",
        "default_center": [60.4, 8.8, 29.2],
    },
    {
        "pdb_id": "2FBW",
        "name": "SDHI / Complex II (Succinate Dehydrogenase · FRAC 7)",
        "family": "Fungicide Target / Mitochondrial Respiration",
        "domain": "agro",
        "moa_code": "FRAC 7",
        "moa_group": "Succinate dehydrogenase inhibitors (carboxamides, pyrazole-4-carboxamides, pyridinyl-ethyl-benzamides)",
        "resistance_sites": [
            {
                "residue": "HIS207",
                "mutation": "SdhB His272Tyr/Arg/Leu",
                "risk": "High",
                "note": "Primary field SDHI target-site resistance mutation in Botrytis and Zymoseptoria.",
            },
            {
                "residue": "PRO220",
                "mutation": "SdhB Pro225Phe/Leu",
                "risk": "High",
                "note": "Broad cross-resistance mutation across boscalid and fluxapyroxad carboxamides.",
            },
            {
                "residue": "TRP164",
                "mutation": "SdhB Trp / SdhC Thr79Asn wall",
                "risk": "Moderate",
                "note": "Ubiquinone Q-site hydrophobic entrance modulating amide linker angle.",
            },
        ],
        "description": "Ubiquinone-binding Q-site of Complex II co-crystallized with carboxin.",
        "ligand_resname": "CBE",
        "default_center": [29.6, 0.1, 7.1],
    },
    {
        "pdb_id": "2P1N",
        "name": "TIR1 Auxin Receptor (HRAC 4 · Synthetic Auxins)",
        "family": "Herbicide Target / Auxin Mimic (Arabidopsis)",
        "domain": "agro",
        "moa_code": "HRAC 4",
        "moa_group": "Auxin mimics (phenoxy-carboxylates, benzoates, pyridines, picolinates)",
        "resistance_sites": [
            {
                "residue": "PHE82",
                "mutation": "Phe82Ala",
                "risk": "High",
                "note": "Aromatic wall stabilizing the 2,4-D/picloram aryl ring and Aux/IAA degron stacking.",
            },
            {
                "residue": "ARG403",
                "mutation": "Arg403Lys",
                "risk": "Catalytic",
                "note": "Primary carboxylate salt-bridge anchor in the TIR1-IP6 binding funnel.",
            },
            {
                "residue": "SER438",
                "mutation": "Ser438Gly",
                "risk": "Moderate",
                "note": "Auxin pocket floor residue tuning H-bonding around heterocyclic acid cores.",
            },
        ],
        "description": "TIR1-ASK1-Aux/IAA auxin receptor pocket co-crystallized with 2,4-D.",
        "ligand_resname": "CFA",
        "default_center": [6.5, 48.2, 22.8],
    },
    {
        "pdb_id": "1UYR",
        "name": "ACCase CT Domain (HRAC 1 · FOP/DIM Graminicides)",
        "family": "Herbicide Target / Lipid Biosynthesis",
        "domain": "agro",
        "moa_code": "HRAC 1",
        "moa_group": "Acetyl-CoA carboxylase inhibitors (aryloxyphenoxypropionates, cyclohexanediones, phenylpyrazolines)",
        "resistance_sites": [
            {
                "residue": "LEU1705",
                "mutation": "Leu1705Ile",
                "risk": "High",
                "note": "Yeast CT equivalent of grass-weed Ile1781Leu (#1 global field ACCase TSR allele).",
            },
            {
                "residue": "TRP1924",
                "mutation": "Trp1924Cys",
                "risk": "High",
                "note": "Conserved aromatic gate equivalent to grass-weed Trp2027Cys conferring FOP resistance.",
            },
            {
                "residue": "GLY1998",
                "mutation": "Gly1998Ala",
                "risk": "High",
                "note": "Equivalent to Gly2096Ala; methyl substitution clashes with haloxyfop/diclofop ether linkage.",
            },
        ],
        "description": "ACCase carboxyltransferase dimer active site co-crystallized with diclofop.",
        "ligand_resname": "D1L",
        "default_center": [42.0, 20.5, 11.2],
    },
    {
        "pdb_id": "1SQB",
        "name": "Cytochrome bc1 Qo Site (FRAC 11 · QoI Strobilurins)",
        "family": "Fungicide Target / Mitochondrial Complex III",
        "domain": "agro",
        "moa_code": "FRAC 11",
        "moa_group": "Quinone outside inhibitors (strobilurins, oxazolidinediones, dihydro-dioxazines)",
        "resistance_sites": [
            {
                "residue": "GLY142",
                "mutation": "Gly142Ala",
                "risk": "High",
                "note": "Canonical QoI field resistance site (fungal Gly143Ala) introducing complete methoxyacrylate steric clash.",
            },
            {
                "residue": "PHE128",
                "mutation": "Phe128Leu",
                "risk": "High",
                "note": "Hydrophobic Qo pocket gatekeeper (fungal Phe129Leu) conferring moderate-to-high QoI shift.",
            },
            {
                "residue": "GLY136",
                "mutation": "Gly136Arg",
                "risk": "Moderate",
                "note": "Qo cleft wall substitution (fungal Gly137Arg) perturbing beta-methoxyacrylate fit.",
            },
        ],
        "description": "Cytochrome bc1 Qo ubiquinol oxidation site co-crystallized with azoxystrobin.",
        "ligand_resname": "AZO",
        "default_center": [12.8, 36.4, 21.5],
    },
    {
        "pdb_id": "4WMZ",
        "name": "CYP51 Sterol 14α-Demethylase (FRAC 3 · DMI Azoles)",
        "family": "Fungicide Target / Ergosterol Biosynthesis",
        "domain": "agro",
        "moa_code": "FRAC 3",
        "moa_group": "Sterol demethylation inhibitors (triazoles, imidazoles, triazolinthiones)",
        "resistance_sites": [
            {
                "residue": "TYR140",
                "mutation": "Tyr140Phe",
                "risk": "High",
                "note": "Heme-cavity hydroxyl donor (Zymoseptoria Tyr137Phe) whose loss reduces triazole H-bonding.",
            },
            {
                "residue": "ILE381",
                "mutation": "Ile381Val",
                "risk": "Moderate",
                "note": "Hydrophobic pocket residue (Zymoseptoria Ile381Val) driving multi-azole EC50 shifts.",
            },
            {
                "residue": "GLY464",
                "mutation": "Gly464Ser",
                "risk": "High",
                "note": "Heme-loop glycine substitution (CYP51 Gly464Ser) altering azole nitrogen Fe coordination.",
            },
        ],
        "description": "Fungal CYP51 heme active site co-crystallized with fluconazole.",
        "ligand_resname": "TPF",
        "default_center": [24.2, -11.5, 16.4],
    },
    {
        "pdb_id": "3C79",
        "name": "AChBP / nAChR Surrogate (IRAC 4A · Neonicotinoids)",
        "family": "Insecticide Target / Nicotinic Acetylcholine Receptor",
        "domain": "agro",
        "moa_code": "IRAC 4A",
        "moa_group": "Nicotinic acetylcholine receptor competitive modulators (neonicotinoids, butenolides, sulfoximines)",
        "resistance_sites": [
            {
                "residue": "TYR188",
                "mutation": "Tyr188Ser",
                "risk": "High",
                "note": "Loop-C aromatic cage residue (insect Tyr151Ser); mutation disrupts nitroguanidine affinity.",
            },
            {
                "residue": "ARG55",
                "mutation": "Arg55Thr",
                "risk": "High",
                "note": "Loop-D basic anchor (peach aphid Arg81Thr) mediating high field neonicotinoid resistance.",
            },
            {
                "residue": "TRP147",
                "mutation": "Trp147Ala",
                "risk": "Catalytic",
                "note": "Principal Loop-B cation-pi indole stabilizing protonated/polarized agonist heads.",
            },
        ],
        "description": "Molluscan AChBP agonist pocket co-crystallized with imidacloprid.",
        "ligand_resname": "IMI",
        "default_center": [78.4, 27.6, -5.2],
    },
    {
        "pdb_id": "1QON",
        "name": "Insect AChE (Drosophila Acetylcholinesterase · IRAC 1A/1B)",
        "family": "Insecticide Target / Cholinergic Synapse",
        "domain": "agro",
        "moa_code": "IRAC 1A/1B",
        "moa_group": "Acetylcholinesterase inhibitors (carbamates & organophosphates)",
        "resistance_sites": [
            {
                "residue": "GLY151",
                "mutation": "Gly151Ser",
                "risk": "High",
                "note": "Oxyanion-hole glycine (mosquito ace-1 Gly119Ser) conferring carbamate & OP resistance.",
            },
            {
                "residue": "PHE330",
                "mutation": "Phe330Tyr",
                "risk": "High",
                "note": "Aromatic gorge choline-site gatekeeper modulating insecticide entrance & carbamylation.",
            },
            {
                "residue": "TYR71",
                "mutation": "Tyr71Ala",
                "risk": "Moderate",
                "note": "Peripheral anionic gorge wall altering reversible inhibitor selectivity.",
            },
        ],
        "description": "Drosophila melanogaster AChE catalytic gorge co-crystallized with tacrine-iodobenzyl inhibitor.",
        "ligand_resname": "I40",
        "default_center": [31.5, 68.0, 12.0],
    },
]

_TARGET_BY_ID = {t["pdb_id"]: t for t in DOCKING_TARGETS}

_VDW_RADII = {
    "C": 1.90,
    "N": 1.75,
    "O": 1.65,
    "S": 2.00,
    "P": 2.10,
    "F": 1.55,
    "CL": 1.95,
    "BR": 2.10,
    "I": 2.25,
    "FE": 1.50,
    "ZN": 1.40,
}

_HYDROPHOBIC_RES = {"ALA", "VAL", "LEU", "ILE", "PHE", "TRP", "MET", "PRO"}
_POS_RES = {"ARG", "LYS", "HIS"}
_NEG_RES = {"ASP", "GLU"}
_NON_LIGAND_HET = {"HOH", "DOD", "SO4", "PO4", "CL", "NA", "MG", "CA", "ZN", "K", "EDO", "GOL", "DMS", "ACT", "PEG"}


def get_docking_targets() -> List[Dict[str, Any]]:
    return [dict(t) for t in DOCKING_TARGETS]


def fetch_pdb_text(pdb_id: str) -> str:
    clean_id = (pdb_id or "").strip().upper()
    if len(clean_id) != 4 or not clean_id.isalnum():
        raise ValueError("PDB ID must be a 4-character alphanumeric code (e.g., 3LN1, 1M17).")

    cache_dir = mollab_db.MOLLAB_DATA_DIR / "pdb_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f"{clean_id}.pdb"
    if cache_file.exists() and cache_file.stat().st_size > 200:
        return cache_file.read_text(encoding="utf-8", errors="ignore")

    url = f"https://files.rcsb.org/download/{clean_id}.pdb"
    req = urllib.request.Request(url, headers={"User-Agent": "MolLab/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            text = resp.read().decode("utf-8", errors="ignore")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ValueError(f"Could not download PDB {clean_id} from RCSB ({exc}).") from exc

    if "ATOM" not in text:
        raise ValueError(f"Downloaded PDB {clean_id} contains no protein ATOM coordinates.")

    tmp_fd, tmp_name = tempfile.mkstemp(dir=str(cache_dir), prefix=f"{clean_id}_", suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp_name, cache_file)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return text

