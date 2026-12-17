import math
import os
import re
import sqlite3
import tempfile
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, Lipinski

from . import db as mollab_db
from .chem import render_svg, standardize_smiles
from .db import load_cache, save_cache
from .structure3d import embed_conformer_ensemble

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
}

DOCKING_TARGETS: List[Dict[str, Any]] = [
    {
        "pdb_id": "3LN1",
        "name": "COX-2 (Cyclooxygenase-2)",
        "family": "Oxidoreductase / NSAID Target",
        "domain": "pharma",
        "description": "Co-crystallized with celecoxib; classic benchmark pocket for NSAIDs & coxibs.",
        "ligand_resname": "CEL",
        "default_center": [30.5, -22.2, -16.8],
    },
    {
        "pdb_id": "1M17",
        "name": "EGFR Tyrosine Kinase",
        "family": "Kinase / Oncology Target",
        "domain": "pharma",
        "description": "Epidermal growth factor receptor kinase domain bound to erlotinib.",
        "ligand_resname": "AQ4",
        "default_center": [22.0, 0.3, 52.8],
    },
    {
        "pdb_id": "1UDT",
        "name": "PDE5A (Phosphodiesterase-5)",
        "family": "Hydrolase / Cardiovascular",
        "domain": "pharma",
        "description": "Catalytic pocket of PDE5 co-crystallized with sildenafil.",
        "ligand_resname": "VIA",
        "default_center": [10.4, 21.8, 39.2],
    },
    {
        "pdb_id": "2RH1",
        "name": "β2-Adrenergic Receptor",
        "family": "GPCR / Autonomic",
        "domain": "pharma",
        "description": "Class A GPCR transmembrane orthosteric binding site with carazolol.",
        "ligand_resname": "CAU",
        "default_center": [-35.2, 6.2, 7.8],
    },
    {
        "pdb_id": "1TQN",
        "name": "CYP3A4 Cytochrome P450",
        "family": "Metabolic Enzyme",
        "domain": "pharma",
        "description": "Human liver CYP3A4 heme active site driving Phase I clearance & DDI.",
        "ligand_resname": "HEM",
        "default_center": [-18.5, -23.0, -12.0],
    },
    {
        "pdb_id": "5VA2",
        "name": "hERG K+ Channel (Kv11.1)",
        "family": "Ion Channel / Cardiotoxicity Off-Target",
        "domain": "pharma",
        "description": "Central inner cavity behind Y652/F656 mediating drug-induced QT prolongation.",
        "ligand_resname": None,
        "default_center": [74.0, 74.0, 71.0],
    },
    {
        "pdb_id": "1DWC",
        "name": "Human α-Thrombin",
        "family": "Serine Protease / Coagulation",
        "domain": "pharma",
        "description": "S1 specificity pocket with Asp189 salt-bridge site (MIT inhibitor).",
        "ligand_resname": "MIT",
        "default_center": [27.0, 12.0, 18.0],
    },
    {
        "pdb_id": "6LU7",
        "name": "SARS-CoV-2 Main Protease (Mpro)",
        "family": "Viral Cysteine Protease",
        "domain": "pharma",
        "description": "Cys145-His41 catalytic cleft co-crystallized with peptidomimetic N3.",
        "ligand_resname": "N3",
        "default_center": [-10.7, 12.5, 68.8],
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


def _determine_element(atom_name: str, elem_col: str) -> str:
    e = elem_col.strip().upper()
    if e:
        return e
    stripped = atom_name.strip().upper().lstrip("0123456789")
    for cand in ("CL", "BR", "FE", "ZN", "MG"):
        if stripped.startswith(cand):
            return cand
    return stripped[:1] if stripped else "C"


def parse_pdb_pocket(
    pdb_text: str,
    ligand_resname: Optional[str] = None,
    center_override: Optional[List[float]] = None,
    box_size: float = 22.0,
    fallback_center: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Extract primary chain receptor PDB + pocket center + typed receptor pocket atoms + native reference ligand & metals."""
    atom_lines_by_chain: Dict[str, List[str]] = {}
    het_groups: Dict[Tuple[str, str, str], List[Tuple[float, float, float]]] = {}
    het_lines_by_group: Dict[Tuple[str, str, str], List[str]] = {}
    raw_metals: List[Dict[str, Any]] = []
    all_protein_coords: List[Tuple[float, float, float]] = []

    for line in pdb_text.splitlines():
        rec = line[:6].strip()
        if rec == "ATOM" and len(line) >= 54:
            chain = (line[21] if len(line) > 21 else "A").strip() or "A"
            atom_name = line[12:16].strip()
            elem = _determine_element(atom_name, line[76:78] if len(line) >= 78 else "")
            if elem == "H":
                continue
            try:
                x = float(line[30:38])
                y = float(line[38:46])
                z = float(line[46:54])
            except ValueError:
                continue
            atom_lines_by_chain.setdefault(chain, []).append(line)
            all_protein_coords.append((x, y, z))
        elif rec == "HETATM" and len(line) >= 54:
            resname = line[17:20].strip().upper()
            atom_name = line[12:16].strip()
            elem = _determine_element(atom_name, line[76:78] if len(line) >= 78 else "")
            chain = (line[21] if len(line) > 21 else "A").strip() or "A"
            resseq = line[22:26].strip()
            try:
                x = float(line[30:38])
                y = float(line[38:46])
                z = float(line[46:54])
            except ValueError:
                continue
            if elem in ("FE", "MG", "MN", "ZN", "CU") or resname in ("FE", "FE2", "MG", "MN", "ZN", "CU"):
                m_elem = elem if elem in ("FE", "MG", "MN", "ZN", "CU") else resname.rstrip("2+")
                raw_metals.append(
                    {
                        "coord": (x, y, z),
                        "element": m_elem,
                        "residue": f"{resname}{resseq}",
                        "chain": chain,
                    }
                )
            if resname in _NON_LIGAND_HET:
                continue
            grp_key = (resname, chain, resseq)
            het_groups.setdefault(grp_key, []).append((x, y, z))
            het_lines_by_group.setdefault(grp_key, []).append(line)

    if not atom_lines_by_chain:
        raise ValueError("PDB structure contains no heavy protein ATOM records.")

    # Pick preferred chain (largest atom count, or ligand's chain when ligand matches a protein chain)
    chosen_chain = max(atom_lines_by_chain.keys(), key=lambda ch: len(atom_lines_by_chain[ch]))

    # Resolve binding pocket center & native co-crystallized reference ligand
    center: Optional[List[float]] = None
    native_group_key: Optional[Tuple[str, str, str]] = None
    if center_override and len(center_override) == 3:
        center = [float(c) for c in center_override]
    elif ligand_resname:
        target_res = ligand_resname.strip().upper()
        matched = [(k, pts) for k, pts in het_groups.items() if k[0] == target_res]
        if matched:
            best_k, pts = max(matched, key=lambda kv: len(kv[1]))
            if best_k[1] in atom_lines_by_chain:
                chosen_chain = best_k[1]
            n = float(len(pts))
            center = [sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n, sum(p[2] for p in pts) / n]
            if best_k[0] != "HEM":
                native_group_key = best_k

    if center is None and fallback_center and len(fallback_center) == 3:
        center = [float(c) for c in fallback_center]

    if center is None and het_groups:
        # Largest organic HETATM on chosen chain, falling back to any valid protein chain
        chain_hets = [(k, pts) for k, pts in het_groups.items() if k[1] == chosen_chain]
        pool_hets = chain_hets if chain_hets else list(het_groups.items())
        best_k, pts = max(pool_hets, key=lambda kv: len(kv[1]))
        if len(pts) >= 7:
            if best_k[1] in atom_lines_by_chain:
                chosen_chain = best_k[1]
            n = float(len(pts))
            center = [sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n, sum(p[2] for p in pts) / n]
            if best_k[0] != "HEM":
                native_group_key = best_k

    receptor_lines = atom_lines_by_chain[chosen_chain]

    if center is None:
        n = float(len(all_protein_coords))
        center = [
            sum(p[0] for p in all_protein_coords) / n,
            sum(p[1] for p in all_protein_coords) / n,
            sum(p[2] for p in all_protein_coords) / n,
        ]

    cutoff = box_size * 0.5 + 7.5
    cutoff_sq = cutoff * cutoff
    cx, cy, cz = center

    pocket_atoms: List[Dict[str, Any]] = []
    for line in receptor_lines:
        x = float(line[30:38])
        y = float(line[38:46])
        z = float(line[46:54])
        dx, dy, dz = x - cx, y - cy, z - cz
        if dx * dx + dy * dy + dz * dz > cutoff_sq:
            continue

        atom_name = line[12:16].strip()
        resname = line[17:20].strip().upper()
        resseq = line[22:26].strip()
        elem = _determine_element(atom_name, line[76:78] if len(line) >= 78 else "")
        vdw = _VDW_RADII.get(elem, 1.80)

        is_hydrophobic = elem == "C" and (resname in _HYDROPHOBIC_RES or atom_name not in ("CA", "C"))
        is_donor = elem in ("N", "S") and atom_name not in ("NE2",)
        if resname in ("SER", "THR", "TYR") and atom_name.startswith("O"):
            is_donor = True
        is_acceptor = elem in ("O", "N")
        is_pos = resname in _POS_RES and elem == "N" and atom_name != "N"
        is_neg = resname in _NEG_RES and elem == "O" and atom_name not in ("O",)

        pocket_atoms.append(
            {
                "coord": (x, y, z),
                "residue": f"{resname}{resseq}",
                "atom_name": atom_name,
                "element": elem,
                "vdw": vdw,
                "hydrophobic": is_hydrophobic,
                "donor": is_donor,
                "acceptor": is_acceptor,
                "pos": is_pos,
                "neg": is_neg,
            }
        )

    if len(pocket_atoms) < 5:
        raise ValueError(
            f"Fewer than 5 receptor atoms found near pocket center ({cx:.1f}, {cy:.1f}, {cz:.1f})."
        )

    receptor_pdb = "\n".join(receptor_lines[:6500]) + "\nEND\n"
    native_ligand_pdb = None
    native_ligand_resname = None
    native_contact_residues: List[str] = []
    if native_group_key and native_group_key in het_lines_by_group:
        native_ligand_resname = native_group_key[0]
        native_ligand_pdb = "\n".join(het_lines_by_group[native_group_key]) + "\nEND\n"
        nat_pts = het_groups[native_group_key]
        nat_res_set: set[str] = set()
        for ra in pocket_atoms:
            rx, ry, rz = ra["coord"]
            for nx, ny, nz in nat_pts:
                if (rx - nx) ** 2 + (ry - ny) ** 2 + (rz - nz) ** 2 <= 4.2 * 4.2:
                    nat_res_set.add(ra["residue"])
                    break
        native_contact_residues = sorted(nat_res_set)

    pocket_metals = [
        m
        for m in raw_metals
        if (m["coord"][0] - cx) ** 2 + (m["coord"][1] - cy) ** 2 + (m["coord"][2] - cz) ** 2 <= cutoff_sq
    ]

    return {
        "center": [round(cx, 3), round(cy, 3), round(cz, 3)],
        "pocket_atoms": pocket_atoms,
        "receptor_pdb": receptor_pdb,
        "native_ligand_pdb": native_ligand_pdb,
        "native_ligand_resname": native_ligand_resname,
        "native_contact_residues": native_contact_residues,
        "metal_atoms": pocket_metals,
    }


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


def _try_import_torch() -> Optional[Any]:
    try:
        import torch

        return torch
    except ImportError:
        return None


def _detect_docking_device() -> str:
    torch = _try_import_torch()
    if torch is None:
        return "cpu (numpy)"
    if torch.cuda.is_available():
        return f"cuda ({torch.cuda.get_device_name(0)})"
    return "cpu"


def _dock_with_torch(
    torch: Any,
    conf_arrays: List[np.ndarray],
    pocket_center: List[float],
    box_size: float,
    pocket_atoms: List[Dict[str, Any]],
    lig_props: List[Dict[str, Any]],
) -> Tuple[str, str, List[Tuple[int, float, np.ndarray]]]:
    n_atoms = len(lig_props)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    device_str = f"cuda ({torch.cuda.get_device_name(0)})" if device.type == "cuda" else "cpu"

    confs_t = torch.stack([torch.tensor(arr, dtype=torch.float32, device=device) for arr in conf_arrays], dim=0)  # [C, L, 3]
    num_c = confs_t.shape[0]

    # Receptor tensors [R, ...]
    rec_xyz = torch.tensor([a["coord"] for a in pocket_atoms], dtype=torch.float32, device=device)
    rec_vdw = torch.tensor([a["vdw"] for a in pocket_atoms], dtype=torch.float32, device=device)
    rec_hyd = torch.tensor([1.0 if a["hydrophobic"] else 0.0 for a in pocket_atoms], dtype=torch.float32, device=device)
    rec_don = torch.tensor([1.0 if a["donor"] else 0.0 for a in pocket_atoms], dtype=torch.float32, device=device)
    rec_acc = torch.tensor([1.0 if a["acceptor"] else 0.0 for a in pocket_atoms], dtype=torch.float32, device=device)

    lig_vdw = torch.tensor([p["vdw"] for p in lig_props], dtype=torch.float32, device=device)
    lig_hyd = torch.tensor([1.0 if p["hydrophobic"] else 0.0 for p in lig_props], dtype=torch.float32, device=device)
    lig_don = torch.tensor([1.0 if p["donor"] else 0.0 for p in lig_props], dtype=torch.float32, device=device)
    lig_acc = torch.tensor([1.0 if p["acceptor"] else 0.0 for p in lig_props], dtype=torch.float32, device=device)

    vdw_sum = lig_vdw.view(1, n_atoms, 1) + rec_vdw.view(1, 1, len(pocket_atoms))
    hyd_mask = lig_hyd.view(1, n_atoms, 1) * rec_hyd.view(1, 1, len(pocket_atoms))
    hb_mask = ((lig_don.view(1, n_atoms, 1) * rec_acc.view(1, 1, len(pocket_atoms))) +
               (lig_acc.view(1, n_atoms, 1) * rec_don.view(1, 1, len(pocket_atoms)))).clamp(max=1.0)

    def quat_to_mat(q: Any) -> Any:
        qn = q / (torch.norm(q, dim=-1, keepdim=True) + 1e-8)
        w, x, y, z = qn[:, 0], qn[:, 1], qn[:, 2], qn[:, 3]
        r00 = 1 - 2 * (y * y + z * z)
        r01 = 2 * (x * y - z * w)
        r02 = 2 * (x * z + y * w)
        r10 = 2 * (x * y + z * w)
        r11 = 1 - 2 * (x * x + z * z)
        r12 = 2 * (y * z - x * w)
        r20 = 2 * (x * z - y * w)
        r21 = 2 * (y * z + x * w)
        r22 = 1 - 2 * (x * x + y * y)
        return torch.stack(
            [
                torch.stack([r00, r01, r02], dim=-1),
                torch.stack([r10, r11, r12], dim=-1),
                torch.stack([r20, r21, r22], dim=-1),
            ],
            dim=-2,
        )

    def score_batch(lig_coords: Any) -> Any:
        # lig_coords: [B, L, 3]
        dists = torch.cdist(lig_coords, rec_xyz.unsqueeze(0).expand(lig_coords.shape[0], -1, -1))
        d = dists - vdw_sum
        cutoff_mask = (dists < 8.0).float()

        gauss1 = torch.exp(-((d / 0.5) ** 2))
        gauss2 = torch.exp(-(((d - 3.0) / 2.0) ** 2))
        repulsion = torch.clamp(-d, min=0.0) ** 2
        hydrophobic = torch.clamp((1.5 - d) / 1.0, min=0.0, max=1.0) * hyd_mask
        hbond = torch.clamp(-d / 0.7, min=0.0, max=1.0) * hb_mask

        pair_e = (
            -0.035579 * gauss1
            - 0.005156 * gauss2
            + 0.840245 * repulsion
            - 0.035069 * hydrophobic
            - 0.587439 * hbond
        ) * cutoff_mask
        return pair_e.sum(dim=(1, 2))

    # Stage 1: Global parallel Monte Carlo search in GPU batches
    gen = torch.Generator(device=device)
    gen.manual_seed(42)
    n_samples = 1536 if device.type == "cuda" else 512
    center_t = torch.tensor(pocket_center, dtype=torch.float32, device=device)
    half_box = box_size * 0.40

    conf_assign = torch.arange(n_samples, device=device) % num_c
    trans_init = center_t.unsqueeze(0) + (torch.rand((n_samples, 3), generator=gen, device=device) * 2.0 - 1.0) * half_box
    quat_init = torch.randn((n_samples, 4), generator=gen, device=device)

    all_scores: List[Any] = []
    chunk = 256
    with torch.no_grad():
        for start in range(0, n_samples, chunk):
            end = min(n_samples, start + chunk)
            rmats = quat_to_mat(quat_init[start:end])
            base = confs_t[conf_assign[start:end]]
            posed = torch.bmm(base, rmats.transpose(1, 2)) + trans_init[start:end].unsqueeze(1)
            all_scores.append(score_batch(posed))
    scores_1 = torch.cat(all_scores, dim=0)

    # Stage 2: Gradient-based continuous 6-DOF Adam refinement on top seeds
    n_top = min(24, n_samples)
    top_idx = torch.topk(scores_1, k=n_top, largest=False).indices
    top_base = confs_t[conf_assign[top_idx]].detach()
    top_conf_ids = conf_assign[top_idx].tolist()

    trans_opt = trans_init[top_idx].clone().detach().requires_grad_(True)
    quat_opt = quat_init[top_idx].clone().detach().requires_grad_(True)
    opt = torch.optim.Adam([trans_opt, quat_opt], lr=0.14)

    for _ in range(45):
        opt.zero_grad()
        rmats = quat_to_mat(quat_opt)
        posed = torch.bmm(top_base, rmats.transpose(1, 2)) + trans_opt.unsqueeze(1)
        box_penalty = (torch.clamp(torch.abs(trans_opt - center_t.unsqueeze(0)) - half_box, min=0.0) ** 2).sum(dim=1) * 4.0
        loss = (score_batch(posed) + box_penalty).sum()
        loss.backward()
        opt.step()

    with torch.no_grad():
        rmats = quat_to_mat(quat_opt)
        final_coords = torch.bmm(top_base, rmats.transpose(1, 2)) + trans_opt.unsqueeze(1)
        final_raw_scores = score_batch(final_coords)

    order_idx = torch.argsort(final_raw_scores).tolist()
    final_coords_np = final_coords.detach().cpu().numpy().astype(np.float64)
    final_scores_list = final_raw_scores.detach().cpu().tolist()
    ranked_candidates = [
        (int(top_conf_ids[idx_k]), float(final_scores_list[idx_k]), final_coords_np[idx_k])
        for idx_k in order_idx
    ]
    return "PyTorch-Vina (ETKDGv3 + 6-DOF Adam)", device_str, ranked_candidates


def _dock_with_numpy(
    conf_arrays: List[np.ndarray],
    pocket_center: List[float],
    box_size: float,
    pocket_atoms: List[Dict[str, Any]],
    lig_props: List[Dict[str, Any]],
) -> Tuple[str, str, List[Tuple[int, float, np.ndarray]]]:
    """Pure NumPy/SciPy fallback for Vina-style 6-DOF Monte Carlo + Nelder-Mead docking."""
    from scipy.optimize import minimize

    confs_np = np.stack(conf_arrays, axis=0).astype(np.float64)  # [C, L, 3]
    num_c = confs_np.shape[0]

    rec_xyz = np.asarray([a["coord"] for a in pocket_atoms], dtype=np.float64)  # [R, 3]
    rec_vdw = np.asarray([a["vdw"] for a in pocket_atoms], dtype=np.float64)
    rec_hyd = np.asarray([1.0 if a["hydrophobic"] else 0.0 for a in pocket_atoms], dtype=np.float64)
    rec_don = np.asarray([1.0 if a["donor"] else 0.0 for a in pocket_atoms], dtype=np.float64)
    rec_acc = np.asarray([1.0 if a["acceptor"] else 0.0 for a in pocket_atoms], dtype=np.float64)

    lig_vdw = np.asarray([p["vdw"] for p in lig_props], dtype=np.float64)
    lig_hyd = np.asarray([1.0 if p["hydrophobic"] else 0.0 for p in lig_props], dtype=np.float64)
    lig_don = np.asarray([1.0 if p["donor"] else 0.0 for p in lig_props], dtype=np.float64)
    lig_acc = np.asarray([1.0 if p["acceptor"] else 0.0 for p in lig_props], dtype=np.float64)

    vdw_sum_2d = lig_vdw[:, None] + rec_vdw[None, :]
    hyd_mask_2d = lig_hyd[:, None] * rec_hyd[None, :]
    hb_mask_2d = np.clip(
        (lig_don[:, None] * rec_acc[None, :]) + (lig_acc[:, None] * rec_don[None, :]),
        0.0,
        1.0,
    )

    def quat_to_mat_np(q: np.ndarray) -> np.ndarray:
        qn = q / (np.linalg.norm(q, axis=-1, keepdims=True) + 1e-8)
        w, x, y, z = qn[:, 0], qn[:, 1], qn[:, 2], qn[:, 3]
        r00 = 1.0 - 2.0 * (y * y + z * z)
        r01 = 2.0 * (x * y - z * w)
        r02 = 2.0 * (x * z + y * w)
        r10 = 2.0 * (x * y + z * w)
        r11 = 1.0 - 2.0 * (x * x + z * z)
        r12 = 2.0 * (y * z - x * w)
        r20 = 2.0 * (x * z - y * w)
        r21 = 2.0 * (y * z + x * w)
        r22 = 1.0 - 2.0 * (x * x + y * y)
        return np.stack(
            [
                np.stack([r00, r01, r02], axis=-1),
                np.stack([r10, r11, r12], axis=-1),
                np.stack([r20, r21, r22], axis=-1),
            ],
            axis=-2,
        )

    def score_batch_np(lig_coords: np.ndarray) -> np.ndarray:
        diff = lig_coords[:, :, None, :] - rec_xyz[None, None, :, :]
        dists = np.sqrt(np.sum(diff * diff, axis=-1))
        d = dists - vdw_sum_2d[None, :, :]
        cutoff_mask = (dists < 8.0).astype(np.float64)

        gauss1 = np.exp(-((d / 0.5) ** 2))
        gauss2 = np.exp(-(((d - 3.0) / 2.0) ** 2))
        repulsion = np.maximum(-d, 0.0) ** 2
        hydrophobic = np.clip((1.5 - d) / 1.0, 0.0, 1.0) * hyd_mask_2d[None, :, :]
        hbond = np.clip(-d / 0.7, 0.0, 1.0) * hb_mask_2d[None, :, :]

        pair_e = (
            -0.035579 * gauss1
            - 0.005156 * gauss2
            + 0.840245 * repulsion
            - 0.035069 * hydrophobic
            - 0.587439 * hbond
        ) * cutoff_mask
        return pair_e.sum(axis=(1, 2))

    # Stage 1: Global Monte Carlo search in NumPy batches
    rng = np.random.default_rng(42)
    n_samples = 512
    center_np = np.asarray(pocket_center, dtype=np.float64)
    half_box = box_size * 0.40

    conf_assign = np.arange(n_samples) % num_c
    trans_init = center_np[None, :] + (rng.random((n_samples, 3)) * 2.0 - 1.0) * half_box
    quat_init = rng.standard_normal((n_samples, 4))

    score_chunks: List[np.ndarray] = []
    chunk = 64
    for start in range(0, n_samples, chunk):
        end = min(n_samples, start + chunk)
        rmats = quat_to_mat_np(quat_init[start:end])
        base = confs_np[conf_assign[start:end]]
        posed = np.matmul(base, np.swapaxes(rmats, 1, 2)) + trans_init[start:end, None, :]
        score_chunks.append(score_batch_np(posed))
    scores_1 = np.concatenate(score_chunks, axis=0)

    # Stage 2: Continuous 6-DOF Nelder-Mead refinement on top seeds
    n_top = min(16, n_samples)
    top_idx = np.argsort(scores_1)[:n_top]
    ranked_candidates: List[Tuple[int, float, np.ndarray]] = []

    for idx in top_idx:
        conf_idx = int(conf_assign[idx])
        base_pose = confs_np[conf_idx]
        x0 = np.concatenate([trans_init[idx], quat_init[idx]])

        def _objective(x: np.ndarray, bp: np.ndarray = base_pose) -> float:
            t = x[:3]
            rmat = quat_to_mat_np(x[3:][None, :])[0]
            posed_single = bp @ rmat.T + t[None, :]
            box_pen = float((np.maximum(np.abs(t - center_np) - half_box, 0.0) ** 2).sum() * 4.0)
            return float(score_batch_np(posed_single[None, :, :])[0]) + box_pen

        res = minimize(
            _objective,
            x0,
            method="Nelder-Mead",
            options={"maxfev": 75, "xatol": 1e-2, "fatol": 1e-2},
        )
        x_opt = np.asarray(res.x, dtype=np.float64)
        rmat_opt = quat_to_mat_np(x_opt[3:][None, :])[0]
        posed_final = base_pose @ rmat_opt.T + x_opt[:3][None, :]
        raw_score = float(score_batch_np(posed_final[None, :, :])[0])
        ranked_candidates.append((conf_idx, raw_score, posed_final))

    ranked_candidates.sort(key=lambda item: item[1])
    return "NumPy-Vina (ETKDGv3 + 6-DOF Nelder-Mead)", "cpu (numpy)", ranked_candidates


def dock_ligand_to_pdb(
    smiles: str,
    pdb_id: str,
    num_poses: int = 5,
    conformer_count: int = 12,
    box_size: float = 22.0,
    center_override: Optional[List[float]] = None,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    clean_pdb = (pdb_id or "").strip().upper()
    target_meta = _TARGET_BY_ID.get(clean_pdb)

    pdb_text = fetch_pdb_text(clean_pdb)
    pocket = parse_pdb_pocket(
        pdb_text,
        ligand_resname=target_meta["ligand_resname"] if target_meta else None,
        center_override=center_override,
        box_size=box_size,
        fallback_center=target_meta.get("default_center") if target_meta else None,
    )

    mol3d_full, canonical, energies = embed_conformer_ensemble(smiles, num_confs=conformer_count)
    min_e = energies[0][1]
    mol_heavy = Chem.RemoveHs(mol3d_full)
    n_rot = int(Lipinski.NumRotatableBonds(mol_heavy))
    n_atoms = max(1, mol_heavy.GetNumAtoms())
    n_heavy = max(1, mol_heavy.GetNumHeavyAtoms())
    pocket_atoms = pocket["pocket_atoms"]
    lig_props = _extract_ligand_atom_props(mol_heavy)

    # Build centered conformer coordinate stack [C, L, 3]
    conf_arrays: List[np.ndarray] = []
    conf_strains: List[float] = []
    for cid, e_kcal in energies:
        conf = mol_heavy.GetConformer(cid)
        pts = np.asarray(
            [[conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y, conf.GetAtomPosition(i).z] for i in range(n_atoms)],
            dtype=np.float64,
        )
        pts = pts - pts.mean(axis=0, keepdims=True)
        conf_arrays.append(pts)
        conf_strains.append(round(max(0.0, e_kcal - min_e), 2))

    torch = _try_import_torch()
    if torch is not None:
        engine_str, device_str, ranked_candidates = _dock_with_torch(
            torch=torch,
            conf_arrays=conf_arrays,
            pocket_center=pocket["center"],
            box_size=box_size,
            pocket_atoms=pocket_atoms,
            lig_props=lig_props,
        )
    else:
        engine_str, device_str, ranked_candidates = _dock_with_numpy(
            conf_arrays=conf_arrays,
            pocket_center=pocket["center"],
            box_size=box_size,
            pocket_atoms=pocket_atoms,
            lig_props=lig_props,
        )

    torsion_denom = 1.0 + 0.05846 * n_rot
    poses: List[Dict[str, Any]] = []
    kept_coords: List[np.ndarray] = []

    for conf_list_idx, raw_e, coords_np in ranked_candidates:
        if len(poses) >= max(1, min(10, num_poses)):
            break
        if not math.isfinite(raw_e) or not bool(np.isfinite(coords_np).all()):
            continue
        # RMSD deduplication >= 1.5 A
        too_close = False
        for prev_np in kept_coords:
            rmsd = float(np.sqrt(((coords_np - prev_np) ** 2).sum(axis=-1).mean()))
            if not math.isfinite(rmsd) or rmsd < 1.5:
                too_close = True
                break
        if too_close:
            continue

        kept_coords.append(coords_np)
        affinity = round(max(-15.5, min(5.0, raw_e / torsion_denom)), 2)
        le = round(max(-1.0, -affinity / n_heavy), 3)

        # Write 3D coordinates into a clean copy of mol_heavy to export V2000 SDF molblock
        c_list = coords_np.tolist()
        pose_mol = Chem.Mol(mol_heavy)
        pose_mol.RemoveAllConformers()
        new_conf = Chem.Conformer(n_atoms)
        for ai, (x, y, z) in enumerate(c_list):
            new_conf.SetAtomPosition(ai, (float(x), float(y), float(z)))
        pose_mol.AddConformer(new_conf, assignId=True)
        molblock = Chem.MolToMolBlock(pose_mol)

        plif = _compute_plif(
            [(float(p[0]), float(p[1]), float(p[2])) for p in c_list],
            lig_props,
            pocket_atoms,
            metal_atoms=pocket.get("metal_atoms"),
        )
        strain_val = conf_strains[conf_list_idx]
        strain_status = (
            "Clean (<3 kcal/mol)"
            if strain_val < 3.0
            else "Moderate (3–5 kcal/mol)"
            if strain_val <= 5.0
            else "High Strain (>5 kcal/mol)"
        )
        est_ki_nm = round(max(0.05, min(1_000_000.0, math.exp(affinity / 0.592) * 1e9)), 1)
        nat_res = pocket.get("native_contact_residues") or []
        if nat_res:
            pose_res = {i["residue"] for i in plif if i["interaction_type"] != "Clash"}
            overlap_pct = round(100.0 * len(pose_res & set(nat_res)) / float(len(nat_res)), 1)
        else:
            overlap_pct = None

        metal_atoms = pocket.get("metal_atoms") or []
        metal_dist: Optional[float] = None
        metal_status: Optional[str] = None
        if metal_atoms:
            best_m = 999.0
            for li, (lx, ly, lz) in enumerate(c_list):
                if lig_props[li]["symbol"] in ("O", "N", "S", "P"):
                    for ma in metal_atoms:
                        mx, my, mz = ma["coord"]
                        d_m = math.sqrt((lx - mx) ** 2 + (ly - my) ** 2 + (lz - mz) ** 2)
                        if d_m < best_m:
                            best_m = d_m
            if best_m < 900.0:
                metal_dist = round(best_m, 2)
                if metal_dist <= 2.8:
                    metal_status = "Coordinated (<=2.8 A)"
                elif metal_dist <= 4.0:
                    metal_status = "Near Metal (2.8–4.0 A)"
                else:
                    metal_status = "Not Coordinated (>4.0 A)"

        poses.append(
            {
                "pose_rank": len(poses) + 1,
                "affinity_kcal_mol": affinity,
                "ligand_efficiency": le,
                "strain_kcal_mol": strain_val,
                "strain_status": strain_status,
                "estimated_ki_nm": est_ki_nm,
                "native_contact_overlap_pct": overlap_pct,
                "metal_anchor_distance_a": metal_dist,
                "metal_anchor_status": metal_status,
                "hbond_count": sum(1 for i in plif if i["interaction_type"] == "H-Bond"),
                "molblock": molblock,
                "interactions": plif,
            }
        )

    runtime_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    ref_kcal = REFERENCE_BENCHMARKS_KCAL.get(clean_pdb)
    top_pose = poses[0] if poses else None
    delta_ref = (
        round(float(top_pose["affinity_kcal_mol"]) - float(ref_kcal), 2)
        if top_pose is not None and ref_kcal is not None
        else None
    )
    metal_label = None
    if pocket.get("metal_atoms"):
        elems = sorted({str(m["element"]) for m in pocket["metal_atoms"]})
        metal_label = ", ".join(elems)

    tgt_name = target_meta["name"] if target_meta else f"RCSB PDB {clean_pdb}"
    if top_pose is not None:
        aff = float(top_pose["affinity_kcal_mol"])
        ki_val = top_pose["estimated_ki_nm"]
        ki_str = f"{ki_val:.0f} nM" if ki_val and ki_val < 1000 else f"{(ki_val or 0)/1000:.2f} uM"
        fit_word = "tightly" if aff <= -8.5 else "moderately" if aff <= -6.5 else "loosely"
        ref_sentence = ""
        if ref_kcal is not None and delta_ref is not None:
            comp = (
                "matches or beats the reference commercial inhibitor"
                if delta_ref <= 0.3
                else f"trails the reference inhibitor ({ref_kcal} kcal/mol) by {delta_ref:+.1f} kcal/mol"
            )
            ref_sentence = f" Compared to the pocket benchmark, it {comp}."
        strain_sentence = (
            " The molecule bends excessively to fit (>5 kcal/mol internal strain), so that binding score may be an artifact."
            if float(top_pose["strain_kcal_mol"]) > 5.0
            else " Its bound 3D shape is relaxed and physically realistic."
        )
        metal_sentence = (
            f" It coordinates cleanly with the active-site {metal_label} metal ion ({top_pose['metal_anchor_distance_a']} A)."
            if (top_pose.get("metal_anchor_status") or "").startswith("Coordinated")
            else (
                f" Note: this enzyme has an active-site {metal_label} ion that this pose does not tightly chelate ({top_pose['metal_anchor_distance_a']} A)."
                if metal_label and top_pose.get("metal_anchor_distance_a") is not None
                else ""
            )
        )
        layperson_summary = (
            f"This molecule fits {fit_word} into the {tgt_name} enzyme pocket (estimated potency Ki ~ {ki_str}, {top_pose['hbond_count']} anchoring H-bonds).{ref_sentence}{metal_sentence}{strain_sentence}"
        )
        overlap_txt = (
            f"{top_pose['native_contact_overlap_pct']}%"
            if top_pose["native_contact_overlap_pct"] is not None
            else "n/a"
        )
        metal_txt = (
            f" ({top_pose['metal_anchor_distance_a']} A)"
            if top_pose.get("metal_anchor_distance_a") is not None
            else ""
        )
        ref_txt = f"{delta_ref:+.2f}" if delta_ref is not None else "n/a"
        chemist_summary = (
            f"PDB={clean_pdb} | dG={aff:.2f} kcal/mol (est. Ki~{ki_str}) | LE={top_pose['ligand_efficiency']} | "
            f"RefBench={ref_kcal if ref_kcal is not None else 'n/a'} (dRef={ref_txt}) | "
            f"MMFF_Strain={top_pose['strain_kcal_mol']} kcal/mol [{top_pose['strain_status']}] | "
            f"NativeOverlap={overlap_txt} | Metal={metal_label or 'None'}{metal_txt} | HB={top_pose['hbond_count']}."
        )
    else:
        layperson_summary = f"No non-clashing pose could be placed inside {tgt_name}."
        chemist_summary = f"PDB={clean_pdb} | No valid poses within box_size={box_size} A."

    ligand_2d = _build_ligand_2d_graph(mol_heavy)

    return {
        "pdb_id": clean_pdb,
        "target_name": tgt_name,
        "engine": engine_str,
        "device": device_str,
        "runtime_ms": runtime_ms,
        "pocket_center": pocket["center"],
        "box_size": round(float(box_size), 1),
        "receptor_pdb": pocket["receptor_pdb"],
        "native_ligand_pdb": pocket.get("native_ligand_pdb"),
        "native_ligand_resname": pocket.get("native_ligand_resname"),
        "reference_benchmark_kcal_mol": ref_kcal,
        "delta_vs_reference_kcal_mol": delta_ref,
        "metal_present": metal_label,
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
        "ligand_smiles": canonical,
        "ligand_2d": ligand_2d,
        "cached": False,
        "poses": poses,
    }


def dock_ligand_cached(
    conn: sqlite3.Connection,
    smiles: str,
    pdb_id: str,
    num_poses: int = 5,
    conformer_count: int = 12,
    box_size: float = 22.0,
    center_override: Optional[List[float]] = None,
    force: bool = False,
) -> Dict[str, Any]:
    clean_pdb = (pdb_id or "").strip().upper()
    _, canonical, _, _ = standardize_smiles(smiles)
    target_meta = _TARGET_BY_ID.get(clean_pdb)

    cache_key = f"dock:v2:{clean_pdb}:{round(float(box_size), 1)}:{int(conformer_count)}:{int(num_poses)}:{canonical}"
    if center_override is None and not force:
        cached_val = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached_val, dict) and cached_val.get("poses"):
            pdb_text = fetch_pdb_text(clean_pdb)
            pocket = parse_pdb_pocket(
                pdb_text,
                ligand_resname=target_meta["ligand_resname"] if target_meta else None,
                center_override=None,
                box_size=box_size,
                fallback_center=target_meta.get("default_center") if target_meta else None,
            )
            out_cached = {
                **cached_val,
                "receptor_pdb": pocket["receptor_pdb"],
                "native_ligand_pdb": pocket.get("native_ligand_pdb"),
                "runtime_ms": 0.0,
                "cached": True,
            }
            if not out_cached.get("ligand_2d"):
                mol_tmp = Chem.MolFromSmiles(canonical)
                if mol_tmp is not None:
                    out_cached["ligand_2d"] = _build_ligand_2d_graph(mol_tmp)
            return out_cached

    res = dock_ligand_to_pdb(
        smiles=canonical,
        pdb_id=clean_pdb,
        num_poses=num_poses,
        conformer_count=conformer_count,
        box_size=box_size,
        center_override=center_override,
    )
    if center_override is None:
        to_store = {k: v for k, v in res.items() if k not in ("receptor_pdb", "native_ligand_pdb")}
        save_cache(conn, cache_key, to_store)
    return res


def run_selectivity_panel(
    conn: sqlite3.Connection,
    smiles: str,
    conformer_count: int = 8,
    box_size: float = 22.0,
    force: bool = False,
    domain_profile: Optional[str] = None,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    _, canonical, _, _ = standardize_smiles(smiles)
    device_str = _detect_docking_device()

    dom = (domain_profile or "").strip().lower()
    if dom.startswith("agro_"):
        if dom == "agro_fungicide":
            agro_order = ["2FBW", "1SQB", "4WMZ", "6J63", "1YHY"]
        elif dom == "agro_insecticide":
            agro_order = ["3C79", "1QON", "4WMZ", "6J63", "1YHY"]
        else:
            agro_order = ["6J63", "1YHY", "1SEZ", "1G6S", "2FBW"]
        agro_primary = [_TARGET_BY_ID[pid] for pid in agro_order if pid in _TARGET_BY_ID]
        pharma_off = [_TARGET_BY_ID[pid] for pid in ("3LN1", "1TQN", "5VA2") if pid in _TARGET_BY_ID]
        panel_targets = agro_primary + pharma_off
    else:
        panel_targets = [t for t in DOCKING_TARGETS if t.get("domain") == "pharma"]

    results: List[Dict[str, Any]] = []
    for tgt in panel_targets:
        pid = tgt["pdb_id"]
        is_off = pid in OFF_TARGET_PDBS
        try:
            res = dock_ligand_cached(
                conn,
                smiles=canonical,
                pdb_id=pid,
                num_poses=3,
                conformer_count=conformer_count,
                box_size=box_size,
                center_override=None,
                force=force,
            )
            device_str = res.get("device") or device_str
            top_pose = (res.get("poses") or [None])[0]
            if top_pose:
                seen_res: List[str] = []
                for inter in top_pose.get("interactions") or []:
                    rname = str(inter.get("residue") or "")
                    if rname and rname not in seen_res:
                        seen_res.append(rname)
                    if len(seen_res) >= 3:
                        break
                results.append(
                    {
                        "pdb_id": pid,
                        "target_name": tgt["name"],
                        "family": tgt["family"],
                        "moa_code": tgt.get("moa_code"),
                        "is_off_target": is_off,
                        "best_affinity_kcal_mol": top_pose["affinity_kcal_mol"],
                        "ligand_efficiency": top_pose["ligand_efficiency"],
                        "hbond_count": top_pose["hbond_count"],
                        "top_residues": seen_res,
                        "cached": bool(res.get("cached", False)),
                        "error": None,
                    }
                )
            else:
                results.append(
                    {
                        "pdb_id": pid,
                        "target_name": tgt["name"],
                        "family": tgt["family"],
                        "moa_code": tgt.get("moa_code"),
                        "is_off_target": is_off,
                        "error": "No valid non-clashing pose returned.",
                    }
                )
        except Exception as exc:
            results.append(
                {
                    "pdb_id": pid,
                    "target_name": tgt["name"],
                    "family": tgt["family"],
                    "moa_code": tgt.get("moa_code"),
                    "is_off_target": is_off,
                    "error": str(exc),
                }
            )

    results.sort(
        key=lambda r: (
            1 if r.get("best_affinity_kcal_mol") is None else 0,
            r.get("best_affinity_kcal_mol") if r.get("best_affinity_kcal_mol") is not None else 999.0,
        )
    )
    return {
        "ligand_smiles": canonical,
        "device": device_str,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "results": results,
    }


_AA1_TO_3: Dict[str, str] = {
    "A": "ALA", "R": "ARG", "N": "ASN", "D": "ASP", "C": "CYS",
    "E": "GLU", "Q": "GLN", "G": "GLY", "H": "HIS", "I": "ILE",
    "L": "LEU", "K": "LYS", "M": "MET", "F": "PHE", "P": "PRO",
    "S": "SER", "T": "THR", "W": "TRP", "Y": "TYR", "V": "VAL",
}
_AA3_SET = set(_AA1_TO_3.values())
_BACKBONE_ATOMS = {"N", "CA", "C", "O", "OXT"}

# Relative local offsets along the Cα -> Cβ axis (bond_len Å along axis, perp_offset Å orthogonal)
_SIDECHAIN_TEMPLATE: Dict[str, List[Tuple[str, str, float, float, bool, bool, bool, bool, bool]]] = {
    # (atom_name, elem, axial_A, ortho_A, hydrophobic, donor, acceptor, pos, neg)
    "GLY": [],
    "ALA": [("CB", "C", 1.53, 0.0, True, False, False, False, False)],
    "SER": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("OG", "O", 2.45, 0.85, False, True, True, False, False),
    ],
    "CYS": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("SG", "S", 2.65, 1.05, False, True, False, False, False),
    ],
    "THR": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("OG1", "O", 2.42, 0.90, False, True, True, False, False),
        ("CG2", "C", 2.45, -0.95, True, False, False, False, False),
    ],
    "VAL": [
        ("CB", "C", 1.54, 0.0, True, False, False, False, False),
        ("CG1", "C", 2.48, 0.90, True, False, False, False, False),
        ("CG2", "C", 2.48, -0.90, True, False, False, False, False),
    ],
    "LEU": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.65, 0.45, True, False, False, False, False),
        ("CD1", "C", 3.65, 1.15, True, False, False, False, False),
        ("CD2", "C", 3.65, -0.45, True, False, False, False, False),
    ],
    "ILE": [
        ("CB", "C", 1.54, 0.0, True, False, False, False, False),
        ("CG1", "C", 2.55, 0.85, True, False, False, False, False),
        ("CG2", "C", 2.35, -0.95, True, False, False, False, False),
        ("CD1", "C", 3.70, 0.65, True, False, False, False, False),
    ],
    "MET": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.65, 0.35, True, False, False, False, False),
        ("SD", "S", 3.90, 0.70, False, False, False, False, False),
        ("CE", "C", 4.75, -0.25, True, False, False, False, False),
    ],
    "PRO": [
        ("CB", "C", 1.52, 0.25, True, False, False, False, False),
        ("CG", "C", 2.15, 1.05, True, False, False, False, False),
        ("CD", "C", 1.65, 1.35, True, False, False, False, False),
    ],
    "PHE": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.75, 0.15, True, False, False, False, False),
        ("CD1", "C", 3.45, 1.15, True, False, False, False, False),
        ("CD2", "C", 3.45, -0.85, True, False, False, False, False),
        ("CE1", "C", 4.65, 1.15, True, False, False, False, False),
        ("CE2", "C", 4.65, -0.85, True, False, False, False, False),
        ("CZ", "C", 5.25, 0.15, True, False, False, False, False),
    ],
    "TYR": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.75, 0.15, True, False, False, False, False),
        ("CD1", "C", 3.45, 1.15, True, False, False, False, False),
        ("CD2", "C", 3.45, -0.85, True, False, False, False, False),
        ("CE1", "C", 4.65, 1.15, True, False, False, False, False),
        ("CE2", "C", 4.65, -0.85, True, False, False, False, False),
        ("CZ", "C", 5.25, 0.15, False, False, False, False, False),
        ("OH", "O", 6.45, 0.15, False, True, True, False, False),
    ],
    "TRP": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.75, 0.10, True, False, False, False, False),
        ("CD1", "C", 3.55, 1.05, True, False, False, False, False),
        ("NE1", "N", 4.75, 0.70, False, True, True, False, False),
        ("CE2", "C", 4.75, -0.55, True, False, False, False, False),
        ("CD2", "C", 3.55, -0.95, True, False, False, False, False),
        ("CZ2", "C", 5.85, -1.25, True, False, False, False, False),
        ("CH2", "C", 5.85, -2.35, True, False, False, False, False),
        ("CZ3", "C", 4.75, -2.65, True, False, False, False, False),
        ("CE3", "C", 3.65, -2.00, True, False, False, False, False),
    ],
    "HIS": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("CG", "C", 2.72, 0.10, False, False, False, False, False),
        ("ND1", "N", 3.55, 1.05, False, True, True, True, False),
        ("CE1", "C", 4.65, 0.65, False, False, False, False, False),
        ("NE2", "N", 4.55, -0.60, False, True, True, True, False),
        ("CD2", "C", 3.45, -0.95, True, False, False, False, False),
    ],
    "ASP": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("CG", "C", 2.70, 0.10, False, False, False, False, False),
        ("OD1", "O", 3.55, 0.95, False, False, True, False, True),
        ("OD2", "O", 3.55, -0.80, False, False, True, False, True),
    ],
    "GLU": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("CG", "C", 2.65, 0.20, False, False, False, False, False),
        ("CD", "C", 3.80, 0.10, False, False, False, False, False),
        ("OE1", "O", 4.65, 0.95, False, False, True, False, True),
        ("OE2", "O", 4.65, -0.80, False, False, True, False, True),
    ],
    "ASN": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("CG", "C", 2.70, 0.10, False, False, False, False, False),
        ("OD1", "O", 3.55, 0.95, False, False, True, False, False),
        ("ND2", "N", 3.55, -0.85, False, True, True, False, False),
    ],
    "GLN": [
        ("CB", "C", 1.53, 0.0, False, False, False, False, False),
        ("CG", "C", 2.65, 0.20, False, False, False, False, False),
        ("CD", "C", 3.80, 0.10, False, False, False, False, False),
        ("OE1", "O", 4.65, 0.95, False, False, True, False, False),
        ("NE2", "N", 4.65, -0.85, False, True, True, False, False),
    ],
    "LYS": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.68, 0.20, True, False, False, False, False),
        ("CD", "C", 3.85, -0.10, True, False, False, False, False),
        ("CE", "C", 5.00, 0.15, False, False, False, False, False),
        ("NZ", "N", 6.15, 0.05, False, True, False, True, False),
    ],
    "ARG": [
        ("CB", "C", 1.53, 0.0, True, False, False, False, False),
        ("CG", "C", 2.68, 0.20, True, False, False, False, False),
        ("CD", "C", 3.85, -0.10, False, False, False, False, False),
        ("NE", "N", 4.95, 0.15, False, True, False, True, False),
        ("CZ", "C", 6.10, 0.0, False, False, False, True, False),
        ("NH1", "N", 6.90, 0.95, False, True, False, True, False),
        ("NH2", "N", 6.90, -0.95, False, True, False, True, False),
    ],
}


def _parse_mutation_spec(spec: str, fallback_residue: str = "") -> Optional[Tuple[str, str, str]]:
    """Parse mutation strings like 'Pro197Ser', 'G143A', or 'PRO197->SER' into (wt_res_key, mut_aa3, label)."""
    clean = (spec or "").strip()
    if not clean:
        return None
    # Pick first alternative before '/' when curated labels say 'Pro197Ser/Thr/Ala'
    primary = clean.split("/")[0].split("(")[0].strip()

    m3 = re.search(r"\b([A-Za-z]{3})\s*[-:]?\s*(\d+)\s*(?:->|>|to)?\s*([A-Za-z]{3})\b", primary, re.IGNORECASE)
    if m3:
        wt3 = m3.group(1).upper()
        num = m3.group(2)
        mut3 = m3.group(3).upper()
        if mut3 in _AA3_SET:
            target_res = (fallback_residue or f"{wt3}{num}").strip().upper()
            return target_res, mut3, f"{wt3.title()}{num}{mut3.title()}"

    m1 = re.search(r"\b([ARNDCEQGHILKMFPSTWYV])(\d+)([ARNDCEQGHILKMFPSTWYV])\b", primary, re.IGNORECASE)
    if m1:
        wt1 = m1.group(1).upper()
        num = m1.group(2)
        mut1 = m1.group(3).upper()
        wt3 = _AA1_TO_3.get(wt1, "UNK")
        mut3 = _AA1_TO_3.get(mut1)
        if mut3:
            target_res = (fallback_residue or f"{wt3}{num}").strip().upper()
            return target_res, mut3, f"{wt3.title()}{num}{mut3.title()}"

    return None


def _normalize_vec(v: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(v))
    if n < 1e-6:
        return np.array([1.0, 0.0, 0.0], dtype=np.float64)
    return v / n


def _apply_point_mutation_to_pocket(
    pocket_atoms: List[Dict[str, Any]],
    pocket_center: List[float],
    target_residue: str,
    mutant_aa3: str,
) -> Tuple[List[Dict[str, Any]], bool]:
    """Substitute side-chain heavy atoms for target_residue along Cα->Cβ direction. Returns (mutated_atoms, found_in_pocket)."""
    target_norm = re.sub(r"[^A-Z0-9]", "", target_residue.upper())
    num_m = re.search(r"(\d+)$", target_norm)
    target_num = num_m.group(1) if num_m else ""

    matched_indices: List[int] = []
    for idx, atom in enumerate(pocket_atoms):
        res_u = re.sub(r"[^A-Z0-9]", "", str(atom.get("residue") or "").upper())
        if res_u == target_norm:
            matched_indices.append(idx)

    # Fallback by residue number if exact 3-letter prefix differed slightly across PDB homologs
    if not matched_indices and target_num:
        for idx, atom in enumerate(pocket_atoms):
            res_u = re.sub(r"[^A-Z0-9]", "", str(atom.get("residue") or "").upper())
            if res_u.endswith(target_num) and res_u[:3] in _AA3_SET:
                matched_indices.append(idx)

    if not matched_indices:
        return [dict(a) for a in pocket_atoms], False

    matched_set = set(matched_indices)
    matched_atoms = [pocket_atoms[i] for i in matched_indices]
    ca_atom = next((a for a in matched_atoms if a["atom_name"] == "CA"), matched_atoms[0])
    cb_atom = next((a for a in matched_atoms if a["atom_name"] == "CB"), None)
    ca_xyz = np.asarray(ca_atom["coord"], dtype=np.float64)

    if cb_atom is not None:
        axis = _normalize_vec(np.asarray(cb_atom["coord"], dtype=np.float64) - ca_xyz)
    else:
        axis = _normalize_vec(np.asarray(pocket_center, dtype=np.float64) - ca_xyz)

    # Orthogonal unit vector for branched/ring side chains
    up = np.array([0.0, 0.0, 1.0], dtype=np.float64)
    if abs(float(np.dot(axis, up))) > 0.9:
        up = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    ortho = _normalize_vec(np.cross(axis, up))

    mut_res_label = f"{mutant_aa3}{target_num}" if target_num else mutant_aa3
    kept: List[Dict[str, Any]] = []
    for idx, atom in enumerate(pocket_atoms):
        if idx not in matched_set:
            kept.append(dict(atom))
        elif atom["atom_name"] in _BACKBONE_ATOMS:
            cloned = dict(atom)
            cloned["residue"] = mut_res_label
            kept.append(cloned)

    template = _SIDECHAIN_TEMPLATE.get(mutant_aa3.upper(), _SIDECHAIN_TEMPLATE["ALA"])
    for atom_name, elem, axial_a, ortho_a, is_hyd, is_don, is_acc, is_pos, is_neg in template:
        pos_xyz = ca_xyz + axis * axial_a + ortho * ortho_a
        kept.append(
            {
                "coord": (float(pos_xyz[0]), float(pos_xyz[1]), float(pos_xyz[2])),
                "residue": mut_res_label,
                "atom_name": atom_name,
                "element": elem,
                "vdw": _VDW_RADII.get(elem, 1.80),
                "hydrophobic": is_hyd,
                "donor": is_don,
                "acceptor": is_acc,
                "pos": is_pos,
                "neg": is_neg,
            }
        )
    return kept, True


def run_mutant_resistance_docking(
    conn: sqlite3.Connection,
    smiles: str,
    pdb_id: str,
    mutations: Optional[List[str]] = None,
    conformer_count: int = 8,
    box_size: float = 22.0,
    force: bool = False,
) -> Dict[str, Any]:
    """Dock ligand into Wild-Type vs. in-silico Target-Site-Resistance (TSR) mutant pockets to quantify ΔΔG."""
    t0 = time.perf_counter()
    clean_pdb = (pdb_id or "").strip().upper()
    target_meta = _TARGET_BY_ID.get(clean_pdb)
    _, canonical, _, _ = standardize_smiles(smiles)

    # Resolve mutation list from curated resistance_sites if caller did not supply custom mutations
    parsed_muts: List[Tuple[str, str, str, str, str]] = []  # (target_res, mut_aa3, label, risk, note)
    if mutations:
        for raw_m in mutations[:8]:
            pm = _parse_mutation_spec(raw_m)
            if pm:
                parsed_muts.append((pm[0], pm[1], pm[2], "Custom", "User-specified in-silico point mutation."))
    elif target_meta and target_meta.get("resistance_sites"):
        for site in target_meta["resistance_sites"]:
            pm = _parse_mutation_spec(site.get("mutation", ""), fallback_residue=site.get("residue", ""))
            if pm:
                parsed_muts.append(
                    (
                        pm[0],
                        pm[1],
                        pm[2],
                        str(site.get("risk") or "Moderate"),
                        str(site.get("note") or ""),
                    )
                )

    mut_sig = ",".join(m[2] for m in parsed_muts) or "none"
    cache_key = f"dock_tsr:v1:{clean_pdb}:{round(float(box_size), 1)}:{int(conformer_count)}:{mut_sig}:{canonical}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("pdb_id") == clean_pdb:
            return {**cached, "runtime_ms": 0.0, "cached": True}

    pdb_text = fetch_pdb_text(clean_pdb)
    pocket = parse_pdb_pocket(
        pdb_text,
        ligand_resname=target_meta["ligand_resname"] if target_meta else None,
        center_override=None,
        box_size=box_size,
        fallback_center=target_meta.get("default_center") if target_meta else None,
    )

    mol3d_full, _, energies = embed_conformer_ensemble(canonical, num_confs=conformer_count)
    mol_heavy = Chem.RemoveHs(mol3d_full)
    n_rot = int(Lipinski.NumRotatableBonds(mol_heavy))
    n_atoms = max(1, mol_heavy.GetNumAtoms())
    lig_props = _extract_ligand_atom_props(mol_heavy)
    torsion_denom = 1.0 + 0.05846 * n_rot

    conf_arrays: List[np.ndarray] = []
    for cid, _ in energies:
        conf = mol_heavy.GetConformer(cid)
        pts = np.asarray(
            [[conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y, conf.GetAtomPosition(i).z] for i in range(n_atoms)],
            dtype=np.float64,
        )
        pts = pts - pts.mean(axis=0, keepdims=True)
        conf_arrays.append(pts)

    torch_mod = _try_import_torch()

    def _run_pocket_best(p_atoms: List[Dict[str, Any]]) -> Tuple[str, str, Optional[float], List[Dict[str, Any]]]:
        if torch_mod is not None:
            eng, dev, ranked = _dock_with_torch(
                torch=torch_mod,
                conf_arrays=conf_arrays,
                pocket_center=pocket["center"],
                box_size=box_size,
                pocket_atoms=p_atoms,
                lig_props=lig_props,
            )
        else:
            eng, dev, ranked = _dock_with_numpy(
                conf_arrays=conf_arrays,
                pocket_center=pocket["center"],
                box_size=box_size,
                pocket_atoms=p_atoms,
                lig_props=lig_props,
            )
        for _, raw_e, coords_np in ranked:
            if not math.isfinite(raw_e) or not bool(np.isfinite(coords_np).all()):
                continue
            aff = round(max(-15.5, min(5.0, raw_e / torsion_denom)), 2)
            plif = _compute_plif(
                [(float(p[0]), float(p[1]), float(p[2])) for p in coords_np.tolist()],
                lig_props,
                p_atoms,
            )
            return eng, dev, aff, plif
        return eng, dev, None, []

    engine_str, device_str, wt_aff, wt_plif = _run_pocket_best(pocket["pocket_atoms"])
    if wt_aff is None:
        raise ValueError("Wild-type docking failed to return a valid ligand pose.")

    wt_contact_residues = {
        re.sub(r"[^A-Z0-9]", "", str(inter.get("residue") or "").upper()): inter
        for inter in wt_plif
    }
    wt_num_to_inter = {}
    for inter in wt_plif:
        mnum = re.search(r"(\d+)$", str(inter.get("residue") or ""))
        if mnum:
            wt_num_to_inter.setdefault(mnum.group(1), inter)

    mutant_rows: List[Dict[str, Any]] = []
    worst_ddg = 0.0
    for target_res, mut_aa3, mut_label, risk, note in parsed_muts:
        mut_atoms, found_in_pocket = _apply_point_mutation_to_pocket(
            pocket["pocket_atoms"],
            pocket["center"],
            target_res,
            mut_aa3,
        )
        t_norm = re.sub(r"[^A-Z0-9]", "", target_res.upper())
        mnum = re.search(r"(\d+)$", t_norm)
        wt_contact_present = (t_norm in wt_contact_residues) or bool(
            mnum and mnum.group(1) in wt_num_to_inter
        )

        if not found_in_pocket:
            mutant_rows.append(
                {
                    "mutation": mut_label,
                    "residue": target_res,
                    "risk": risk,
                    "in_pocket": False,
                    "wt_contact_present": False,
                    "wt_affinity_kcal_mol": wt_aff,
                    "mutant_affinity_kcal_mol": wt_aff,
                    "delta_delta_g": 0.0,
                    "estimated_fold_loss": 1.0,
                    "verdict": "Outside Pocket Box",
                    "note": note or f"{target_res} lies outside the {box_size:.0f} Å docking box around the pocket center.",
                }
            )
            continue

        _, _, mut_aff, mut_plif = _run_pocket_best(mut_atoms)
        if mut_aff is None:
            mut_aff = round(wt_aff + 3.0, 2)
        ddg = round(float(mut_aff) - float(wt_aff), 2)
        if ddg > worst_ddg:
            worst_ddg = ddg
        fold_loss = round(math.exp(max(0.0, ddg) / 0.592), 1)
        if ddg <= 0.5:
            verdict = "Resistance-Breaking"
        elif ddg <= 1.5:
            verdict = "Moderate Shift"
        else:
            verdict = "Resistance-Vulnerable"

        mutant_rows.append(
            {
                "mutation": mut_label,
                "residue": target_res,
                "risk": risk,
                "in_pocket": True,
                "wt_contact_present": wt_contact_present,
                "wt_affinity_kcal_mol": wt_aff,
                "mutant_affinity_kcal_mol": mut_aff,
                "delta_delta_g": ddg,
                "estimated_fold_loss": min(9999.0, fold_loss),
                "verdict": verdict,
                "mut_hbonds": sum(1 for i in mut_plif if i["interaction_type"] == "H-Bond"),
                "mut_clashes": sum(1 for i in mut_plif if i["interaction_type"] == "Clash"),
                "note": note,
            }
        )

    evaluated = [m for m in mutant_rows if m["in_pocket"]]
    if evaluated:
        avg_pos_ddg = sum(max(0.0, float(m["delta_delta_g"])) for m in evaluated) / float(len(evaluated))
        resilience = round(max(0.0, min(100.0, 100.0 - avg_pos_ddg * 38.0 - max(0.0, worst_ddg - 0.5) * 15.0)), 1)
        vulnerable_cnt = sum(1 for m in evaluated if m["verdict"] == "Resistance-Vulnerable")
        if vulnerable_cnt == 0:
            summary_verdict = f"High TSR Resilience ({len(evaluated)}/{len(evaluated)} pocket mutants tolerated)"
        elif vulnerable_cnt < len(evaluated):
            summary_verdict = f"Mixed TSR Profile ({vulnerable_cnt} vulnerable mutant site(s))"
        else:
            summary_verdict = f"TSR-Vulnerable ({vulnerable_cnt}/{len(evaluated)} mutants show ΔΔG > +1.5 kcal/mol)"
    else:
        resilience = 50.0
        summary_verdict = "No curated TSR sites mapped inside the docking box."

    out = {
        "pdb_id": clean_pdb,
        "target_name": target_meta["name"] if target_meta else f"RCSB PDB {clean_pdb}",
        "moa_code": target_meta.get("moa_code") if target_meta else None,
        "ligand_smiles": canonical,
        "engine": engine_str,
        "device": device_str,
        "wt_affinity_kcal_mol": wt_aff,
        "wt_hbond_count": sum(1 for i in wt_plif if i["interaction_type"] == "H-Bond"),
        "wt_top_residues": [i["residue"] for i in wt_plif[:6]],
        "tsr_resilience_score": resilience,
        "summary_verdict": summary_verdict,
        "mutants": mutant_rows,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "cached": False,
    }
    save_cache(conn, cache_key, out)
    return out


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


def dock_batch_to_pdb(
    conn: sqlite3.Connection,
    items: List[Dict[str, Any]],
    pdb_id: str,
    conformer_count: int = 8,
    box_size: float = 22.0,
    force: bool = False,
) -> Dict[str, Any]:
    """Dock up to 10 analogs into the same receptor pocket and rank by relaxed affinity & contacts."""
    t0 = time.perf_counter()
    clean_pdb = (pdb_id or "").strip().upper()
    if not clean_pdb:
        raise ValueError("Target PDB ID is required for batch docking.")

    cleaned_items: List[Tuple[str, str]] = []
    seen_smiles: set[str] = set()
    for idx, item in enumerate(items or []):
        raw_smi = str(item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        raw_name = str(item.get("name") or "").strip() or f"Analog {idx + 1}"
        if raw_smi in seen_smiles:
            continue
        seen_smiles.add(raw_smi)
        cleaned_items.append((raw_name, raw_smi))
        if len(cleaned_items) >= 10:
            break

    if not cleaned_items:
        raise ValueError("Provide at least 1 valid ligand SMILES to batch dock.")

    target_meta = _TARGET_BY_ID.get(clean_pdb)
    tgt_name = target_meta["name"] if target_meta else f"RCSB PDB {clean_pdb}"
    ref_kcal = REFERENCE_BENCHMARKS_KCAL.get(clean_pdb)
    resistance_sites = target_meta.get("resistance_sites") if target_meta else []
    metal_present: Optional[str] = None
    device_str = _detect_docking_device()

    rows: List[Dict[str, Any]] = []
    for name, raw_smi in cleaned_items:
        try:
            mol, canonical, _, _ = standardize_smiles(raw_smi)
            svg = render_svg(mol, width=220, height=130)
            res = dock_ligand_cached(
                conn,
                smiles=canonical,
                pdb_id=clean_pdb,
                num_poses=3,
                conformer_count=conformer_count,
                box_size=box_size,
                force=force,
            )
            device_str = res.get("device") or device_str
            if not metal_present and res.get("metal_present"):
                metal_present = res.get("metal_present")
            top_pose = (res.get("poses") or [None])[0]
            if top_pose is None:
                rows.append(
                    {
                        "rank": 0,
                        "name": name,
                        "smiles": canonical,
                        "svg": svg,
                        "affinity_kcal_mol": None,
                        "estimated_ki_nm": None,
                        "ligand_efficiency": None,
                        "strain_kcal_mol": None,
                        "strain_status": None,
                        "hbond_count": 0,
                        "native_contact_overlap_pct": None,
                        "metal_anchor_distance_a": None,
                        "metal_anchor_status": None,
                        "clash_count": 0,
                        "tsr_hotspot_contacts": [],
                        "top_contacts": [],
                        "delta_vs_reference_kcal_mol": None,
                        "delta_vs_best_kcal_mol": None,
                        "cached": bool(res.get("cached")),
                        "error": "No valid non-clashing pose found in pocket box.",
                    }
                )
                continue

            interactions = top_pose.get("interactions") or []
            aff = float(top_pose["affinity_kcal_mol"])
            clash_count = sum(1 for i in interactions if i.get("interaction_type") == "Clash")
            tsr_hits = _match_resistance_residues(interactions, resistance_sites)
            top_contacts = [
                f"{i['residue']} {i['interaction_type']} ({i['distance_angstrom']} Å)"
                for i in interactions[:4]
            ]
            delta_ref = round(aff - float(ref_kcal), 2) if ref_kcal is not None else None
            rows.append(
                {
                    "rank": 0,
                    "name": name,
                    "smiles": canonical,
                    "svg": svg,
                    "affinity_kcal_mol": round(aff, 2),
                    "estimated_ki_nm": top_pose.get("estimated_ki_nm"),
                    "ligand_efficiency": top_pose.get("ligand_efficiency"),
                    "strain_kcal_mol": top_pose.get("strain_kcal_mol"),
                    "strain_status": top_pose.get("strain_status"),
                    "hbond_count": int(top_pose.get("hbond_count") or 0),
                    "native_contact_overlap_pct": top_pose.get("native_contact_overlap_pct"),
                    "metal_anchor_distance_a": top_pose.get("metal_anchor_distance_a"),
                    "metal_anchor_status": top_pose.get("metal_anchor_status"),
                    "clash_count": clash_count,
                    "tsr_hotspot_contacts": tsr_hits,
                    "top_contacts": top_contacts,
                    "delta_vs_reference_kcal_mol": delta_ref,
                    "delta_vs_best_kcal_mol": None,
                    "cached": bool(res.get("cached")),
                    "error": None,
                }
            )
        except Exception as exc:
            rows.append(
                {
                    "rank": 0,
                    "name": name,
                    "smiles": raw_smi,
                    "svg": "",
                    "affinity_kcal_mol": None,
                    "estimated_ki_nm": None,
                    "ligand_efficiency": None,
                    "strain_kcal_mol": None,
                    "strain_status": None,
                    "hbond_count": 0,
                    "native_contact_overlap_pct": None,
                    "metal_anchor_distance_a": None,
                    "metal_anchor_status": None,
                    "clash_count": 0,
                    "tsr_hotspot_contacts": [],
                    "top_contacts": [],
                    "delta_vs_reference_kcal_mol": None,
                    "delta_vs_best_kcal_mol": None,
                    "cached": False,
                    "error": str(exc),
                }
            )

    def _sort_key(r: Dict[str, Any]) -> Tuple[int, float]:
        if r.get("affinity_kcal_mol") is None or r.get("error"):
            return (2, 999.0)
        strain = float(r.get("strain_kcal_mol") or 0.0)
        return (0 if strain <= 5.0 else 1, float(r["affinity_kcal_mol"]))

    rows.sort(key=_sort_key)

    valid_rows = [r for r in rows if r.get("affinity_kcal_mol") is not None and not r.get("error")]
    best_aff = float(valid_rows[0]["affinity_kcal_mol"]) if valid_rows else None
    for idx, r in enumerate(rows):
        r["rank"] = idx + 1
        if best_aff is not None and r.get("affinity_kcal_mol") is not None and not r.get("error"):
            r["delta_vs_best_kcal_mol"] = round(float(r["affinity_kcal_mol"]) - best_aff, 2)

    relaxed_count = sum(1 for r in valid_rows if float(r.get("strain_kcal_mol") or 0.0) <= 5.0)
    high_strain_names = [r["name"] for r in valid_rows if float(r.get("strain_kcal_mol") or 0.0) > 5.0]
    tsr_touch_names = [r["name"] for r in valid_rows if r.get("tsr_hotspot_contacts")]

    if valid_rows:
        winner = valid_rows[0]
        w_aff = float(winner["affinity_kcal_mol"])
        w_ki = winner.get("estimated_ki_nm")
        ki_str = f"{w_ki:.0f} nM" if w_ki is not None and w_ki < 1000 else f"{(w_ki or 0) / 1000:.2f} µM"
        ref_txt = ""
        if ref_kcal is not None and winner.get("delta_vs_reference_kcal_mol") is not None:
            dref = float(winner["delta_vs_reference_kcal_mol"])
            ref_txt = (
                f" It matches/beats the {ref_kcal} kcal/mol pocket benchmark ({dref:+.1f} kcal/mol)."
                if dref <= 0.3
                else f" It sits {dref:+.1f} kcal/mol behind the {ref_kcal} kcal/mol pocket benchmark."
            )
        strain_note = (
            f" Note: {len(high_strain_names)} analog(s) ({', '.join(high_strain_names[:3])}) require >5 kcal/mol internal bending strain and were penalized."
            if high_strain_names
            else f" All {relaxed_count} ranked analogs adopt low-strain bound conformations."
        )
        layperson_summary = (
            f"Across {len(valid_rows)} analogs docked into {tgt_name}, {winner['name']} ranks #1 ({w_aff:.2f} kcal/mol, est. Ki ~{ki_str})."
            f"{ref_txt}{strain_note}"
        )
        tsr_note = (
            f"TSR hotspot overlap on {len(tsr_touch_names)} analog(s) ({', '.join(tsr_touch_names[:3])})"
            if tsr_touch_names
            else "No TSR hotspot collisions flagged"
        )
        ref_chem = f" | Ref={ref_kcal:.2f} (dRef={winner.get('delta_vs_reference_kcal_mol'):+.2f})" if ref_kcal is not None and winner.get("delta_vs_reference_kcal_mol") is not None else ""
        chemist_summary = (
            f"PDB={clean_pdb} | N={len(valid_rows)}/{len(rows)} valid ({relaxed_count} relaxed <=5 kcal/mol) | "
            f"#1 {winner['name']}: dG={w_aff:.2f} kcal/mol, LE={winner.get('ligand_efficiency')}, "
            f"Strain=+{winner.get('strain_kcal_mol')} kcal/mol{ref_chem} | {tsr_note}."
        )
    else:
        layperson_summary = f"None of the {len(rows)} submitted ligands produced a non-clashing pose inside {tgt_name}."
        chemist_summary = f"PDB={clean_pdb} | 0/{len(rows)} valid docked poses within box_size={box_size} A."

    return {
        "pdb_id": clean_pdb,
        "target_name": tgt_name,
        "reference_benchmark_kcal_mol": ref_kcal,
        "metal_present": metal_present,
        "device": device_str,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
        "rows": rows,
    }

