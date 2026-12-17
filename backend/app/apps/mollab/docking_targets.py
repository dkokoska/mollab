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

