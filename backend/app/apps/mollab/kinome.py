"""AlphaFold Kinome Ser/Thr Signaling Explorer client & SQLite cache layer.

Queries the public AlphaFold DB REST API (https://alphafold.ebi.ac.uk) for
precomputed Ser/Thr (pSer/pThr) kinase-substrate probabilities and ETD@10
site confidence tiers. Zero local GPU/VRAM required.

Attribution & Scope:
- Source: AlphaFold Kinome (Google DeepMind / EMBL-EBI), licensed under
  CC BY-NC 4.0 (https://alphafold.ebi.ac.uk/terms).
- Covers Serine/Threonine (pSer/pThr) kinases only; explicitly abstains on
  Tyrosine (pTyr) sites and mutant/de novo sequences.
"""

from __future__ import annotations

import json
import math
import re
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from .db import load_cache, save_cache

AFDB_BASE_URL = "https://alphafold.ebi.ac.uk"
TERMS_URL = "https://alphafold.ebi.ac.uk/terms"
LICENSE_NOTICE = (
    "AlphaFold Kinome predictions (Google DeepMind / EMBL-EBI) are provided under "
    "CC BY-NC 4.0 (non-commercial research/educational use only). Covers Ser/Thr "
    "(pSer/pThr) phosphorylation only — excludes Tyrosine (pTyr) kinases and "
    "mutant/de novo sequences."
)

CONFIDENCE_TIERS: Tuple[str, ...] = (
    "very low",
    "low",
    "medium",
    "high",
    "very high",
)
TIER_RANK: Dict[str, int] = {t: i for i, t in enumerate(CONFIDENCE_TIERS)}

ORGANISM_ETD10_CUTOFFS: Dict[str, Tuple[float, float, float, float]] = {
    "human": (1.25, 1.75, 2.25, 2.75),
    "mouse": (0.95, 1.45, 1.95, 2.50),
    "fruit_fly": (0.55, 0.90, 1.25, 1.65),
    "worm": (0.55, 0.90, 1.30, 1.70),
    "byeast": (0.40, 0.65, 1.05, 1.50),
    "fyeast": (0.35, 0.60, 0.95, 1.35),
}

TAXID_TO_ORGANISM: Dict[int, str] = {
    9606: "human",
    10090: "mouse",
    7227: "fruit_fly",
    6239: "worm",
    559292: "byeast",
    284812: "fyeast",
}

ORGANISM_META: List[Dict[str, Any]] = [
    {"id": "human", "label": "Human (H. sapiens)", "taxid": 9606, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["human"])},
    {"id": "mouse", "label": "Mouse (M. musculus)", "taxid": 10090, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["mouse"])},
    {"id": "fruit_fly", "label": "Fruit Fly (D. melanogaster)", "taxid": 7227, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["fruit_fly"])},
    {"id": "worm", "label": "Worm (C. elegans)", "taxid": 6239, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["worm"])},
    {"id": "byeast", "label": "Budding Yeast (S. cerevisiae)", "taxid": 559292, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["byeast"])},
    {"id": "fyeast", "label": "Fission Yeast (S. pombe)", "taxid": 284812, "cutoffs": list(ORGANISM_ETD10_CUTOFFS["fyeast"])},
]

KINOME_KINASE_PRESETS: List[Dict[str, Any]] = [
    {
        "uniprot_id": "P24941",
        "gene": "CDK2",
        "name": "Cyclin-Dependent Kinase 2",
        "group": "CMGC",
        "family": "CDK",
        "therapeutic_area": "Oncology",
        "pdb_id": "1HCK",
        "ref_inhibitor_name": "Roscovitine",
        "ref_inhibitor_smiles": "CC(C)n1cnc2c(NCc3ccccc3)nc(N[C@@H](CC)CO)nc21",
        "note": "G1/S & S-phase cell-cycle driver; phosphorylates RB1, NPM1, and CDC6.",
    },
    {
        "uniprot_id": "P15056",
        "gene": "BRAF",
        "name": "Ser/Thr-Protein Kinase B-Raf",
        "group": "TKL",
        "family": "RAF",
        "therapeutic_area": "Oncology",
        "pdb_id": "4MNE",
        "ref_inhibitor_name": "Vemurafenib",
        "ref_inhibitor_smiles": "CCCS(=O)(=O)Nc1ccc(F)c(C(=O)c2c[nH]c3ncc(-c4ccc(Cl)cc4)cc23)c1F",
        "note": "MAPK/ERK cascade trigger upstream of MEK1/2 (MAP2K1/MAP2K2).",
    },
    {
        "uniprot_id": "P31749",
        "gene": "AKT1",
        "name": "RAC-Alpha Ser/Thr-Protein Kinase",
        "group": "AGC",
        "family": "Akt",
        "therapeutic_area": "Oncology",
        "pdb_id": "3O96",
        "ref_inhibitor_name": "Capivasertib",
        "ref_inhibitor_smiles": "NC1(C(=O)N[C@@H](CCO)c2ccc(Cl)cc2)CCN(c2ncnc3[nH]ccc23)CC1",
        "note": "PI3K/AKT/mTOR survival hub; inhibits GSK3B, FOXO3, and TSC2.",
    },
    {
        "uniprot_id": "P42345",
        "gene": "MTOR",
        "name": "Ser/Thr-Protein Kinase mTOR",
        "group": "Atypical",
        "family": "PIKK",
        "therapeutic_area": "Oncology",
        "pdb_id": "4JT6",
        "ref_inhibitor_name": "Torin 1",
        "ref_inhibitor_smiles": "CCC(=O)N1CCN(c2ccc(-n3c(=O)ccc4cnccc43)cc2C(F)(F)F)CC1",
        "note": "Nutrient & growth master regulator driving S6K1, 4E-BP1, and ULK1.",
    },
    {
        "uniprot_id": "P49841",
        "gene": "GSK3B",
        "name": "Glycogen Synthase Kinase-3 Beta",
        "group": "CMGC",
        "family": "GSK",
        "therapeutic_area": "CNS / Alzheimer's",
        "pdb_id": "1Q5K",
        "ref_inhibitor_name": "Tideglusib",
        "ref_inhibitor_smiles": "O=c1sn(-c2cccc3ccccc23)c(=O)n1Cc1ccccc1",
        "note": "Key Tau (MAPT) & β-catenin kinase implicated in Alzheimer's & Wnt signaling.",
    },
    {
        "uniprot_id": "O14965",
        "gene": "AURKA",
        "name": "Aurora Kinase A",
        "group": "Other",
        "family": "AUR",
        "therapeutic_area": "Oncology",
        "pdb_id": "1MQ4",
        "ref_inhibitor_name": "Alisertib",
        "ref_inhibitor_smiles": "COc1cccc(-c2nc3ccc(Cl)cc3c3nc(Nc4ccc(C(=O)O)cc4OC)ncc23)c1F",
        "note": "Mitotic spindle assembly kinase; phosphorylates TPX2, PLK1, and TACC3.",
    },
    {
        "uniprot_id": "Q16539",
        "gene": "MAPK14",
        "name": "MAP Kinase p38 Alpha",
        "group": "CMGC",
        "family": "MAPK",
        "therapeutic_area": "Inflammation",
        "pdb_id": "1A9U",
        "ref_inhibitor_name": "SB203580",
        "ref_inhibitor_smiles": "CS(=O)c1ccc(-c2nc(-c3ccc(F)cc3)c(-c3ccncc3)[nH]2)cc1",
        "note": "Stress & cytokine signaling kinase driving MK2 (MAPKAPK2) & ATF2.",
    },
    {
        "uniprot_id": "P50750",
        "gene": "CDK9",
        "name": "Cyclin-Dependent Kinase 9",
        "group": "CMGC",
        "family": "CDK",
        "therapeutic_area": "Oncology",
        "pdb_id": "3BLQ",
        "ref_inhibitor_name": "Flavopiridol",
        "ref_inhibitor_smiles": "CN1CC[C@@H](O)[C@H](c2c(O)cc(O)c3c(=O)cc(-c4ccccc4Cl)oc23)C1",
        "note": "P-TEFb transcriptional elongation kinase; phosphorylates SUPT5H (SPT5) T775 & RNAPII CTD.",
    },
]

KINOME_SUBSTRATE_PRESETS: List[Dict[str, Any]] = [
    {
        "uniprot_id": "P10636",
        "gene": "MAPT",
        "name": "Microtubule-Associated Protein Tau",
        "biology": "Alzheimer's Neurodegeneration",
        "example_sites": ["S396", "T231", "S202"],
        "note": "Hyperphosphorylation by GSK3B/CDK5/MAPK detaches Tau from microtubules.",
    },
    {
        "uniprot_id": "O00267",
        "gene": "SUPT5H",
        "name": "Transcription Elongation Factor SPT5",
        "biology": "RNAPII Transcription Elongation",
        "example_sites": ["T775"],
        "note": "Canonical CDK9/P-TEFb KOW/CTR phosphorylation switch releasing paused RNAPII.",
    },
    {
        "uniprot_id": "P06400",
        "gene": "RB1",
        "name": "Retinoblastoma-Associated Protein",
        "biology": "Cell-Cycle G1/S Checkpoint",
        "example_sites": ["S807", "T821"],
        "note": "CDK4/6 and CDK2 phosphorylation releases E2F to drive S-phase entry.",
    },
    {
        "uniprot_id": "P04637",
        "gene": "TP53",
        "name": "Cellular Tumor Antigen p53",
        "biology": "DNA Damage Tumor Suppressor",
        "example_sites": ["S15", "S20"],
        "note": "ATM/ATR/CHEK1/CHEK2 N-terminal phosphorylation stabilizes p53 from MDM2.",
    },
]

_GENE_TO_UNIPROT: Dict[str, str] = {}
for _p in KINOME_KINASE_PRESETS:
    _GENE_TO_UNIPROT[_p["gene"].upper()] = _p["uniprot_id"]
    _GENE_TO_UNIPROT[_p["uniprot_id"].upper()] = _p["uniprot_id"]
for _s in KINOME_SUBSTRATE_PRESETS:
    _GENE_TO_UNIPROT[_s["gene"].upper()] = _s["uniprot_id"]
    _GENE_TO_UNIPROT[_s["uniprot_id"].upper()] = _s["uniprot_id"]
_GENE_TO_UNIPROT.update(
    {
        "TAU": "P10636",
        "SPT5": "O00267",
        "P53": "P04637",
        "P38": "Q16539",
        "P38A": "Q16539",
        "P38ALPHA": "Q16539",
        "RB": "P06400",
    }
)

_KINASE_PRESET_BY_ACC: Dict[str, Dict[str, Any]] = {
    p["uniprot_id"].upper(): p for p in KINOME_KINASE_PRESETS
}

_UNIPROT_RE = re.compile(r"^[A-Z0-9]{6,10}(?:-\d+)?$")
_SITE_RE = re.compile(r"^(?:p)?([A-Za-z]{1,3})?(\d+)$")
_RESIDUE_MAP = {
    "S": "S",
    "SER": "S",
    "T": "T",
    "THR": "T",
    "Y": "Y",
    "TYR": "Y",
}

_CACHE_TTL_SECONDS = 86400  # 24 hours
_API_TIMEOUT_SECONDS = 12


def normalize_base_uniprot(accession: str) -> str:
    acc = (accession or "").strip().upper()
    return re.split(r"(?:-\d+|_+VAR_|\.\d+$)", acc, maxsplit=1)[0]


def validate_uniprot_accession(raw: str) -> str:
    cleaned = (raw or "").strip().upper()
    if not cleaned:
        raise ValueError("Please provide a UniProtKB accession (e.g. P24941) or curated gene symbol (e.g. CDK2).")
    resolved = _GENE_TO_UNIPROT.get(cleaned, cleaned)
    if not _UNIPROT_RE.match(resolved):
        raise ValueError(
            f"Invalid UniProtKB accession '{raw}'. Pass an accession such as P24941 (CDK2) or P10636 (Tau/MAPT)."
        )
    return resolved


def parse_site_token(site: Optional[str]) -> Tuple[Optional[str], Optional[int]]:
    if site is None:
        return None, None
    cleaned = str(site).strip()
    if not cleaned:
        return None, None
    match = _SITE_RE.match(cleaned)
    if not match:
        raise ValueError(
            f"Invalid site format '{site}'. Use a 1-indexed S/T site such as 'S396', 'T775', or integer '396'."
        )
    raw_res, pos_str = match.group(1), match.group(2)
    pos = int(pos_str)
    if pos < 1:
        raise ValueError(
            f"Site position must be 1-indexed (>= 1); got {pos}. Note that 0-indexed table offsets must be +1."
        )
    if not raw_res:
        return None, pos
    expected = _RESIDUE_MAP.get(raw_res.upper(), raw_res.upper())
    if expected == "Y":
        raise ValueError(
            f"Site '{site}' is a Tyrosine (pTyr / Y) site. AlphaFold Kinome models "
            "Serine/Threonine (pSer/pThr) phosphorylation only — abstain on pTyr sites."
        )
    if expected not in ("S", "T"):
        raise ValueError(
            f"Unsupported residue '{raw_res}' in '{site}'. AlphaFold Kinome covers Serine (S) and Threonine (T) sites only."
        )
    return expected, pos


def _normalize_tier(raw_tier: Any) -> str:
    if not isinstance(raw_tier, str):
        return ""
    norm = " ".join(raw_tier.lower().replace("_", " ").replace("-", " ").split())
    return norm if norm in TIER_RANK else ""


def resolve_confidence_tier(etd10: float, raw_tier: Any, organism: str = "human") -> str:
    norm = _normalize_tier(raw_tier)
    if norm:
        return norm
    cutoffs = ORGANISM_ETD10_CUTOFFS.get(organism, ORGANISM_ETD10_CUTOFFS["human"])
    for idx, bound in enumerate(cutoffs):
        if etd10 < bound:
            return CONFIDENCE_TIERS[idx]
    return CONFIDENCE_TIERS[-1]


def _resolve_organism(taxid_val: Any, fallback: str = "human") -> str:
    try:
        tid = int(str(taxid_val).strip())
    except (TypeError, ValueError):
        return fallback
    return TAXID_TO_ORGANISM.get(tid, fallback)


def _passes_min_tier(tier: str, min_tier: Optional[str]) -> bool:
    if not min_tier:
        return True
    mt = _normalize_tier(min_tier)
    if not mt:
        return True
    return TIER_RANK.get(tier, 0) >= TIER_RANK[mt]


def _fetch_afdb_json(path: str) -> Any:
    url = f"{AFDB_BASE_URL}/{path.lstrip('/')}"
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "MolLab/2.10 (educational; non-commercial; https://github.com/dkokoska/mollab)",
        },
    )
    with urllib.request.urlopen(req, timeout=_API_TIMEOUT_SECONDS) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    return json.loads(raw)


def _count_tiers(sites: List[Dict[str, Any]]) -> Dict[str, int]:
    counts = {t: 0 for t in reversed(CONFIDENCE_TIERS)}
    for s in sites:
        t = s.get("confidence_tier", "very low")
        counts[t] = counts.get(t, 0) + 1
    return counts


# ── Curated Offline Benchmark Snapshots (used when AFDB is unreachable) ──────

_OFFLINE_KINASE_SNAPSHOTS: Dict[str, Dict[str, Any]] = {
    "P24941": {
        "kinase_gene": "CDK2",
        "kinase_family": "CDK",
        "kinase_group": "CMGC",
        "kinase_description": "Cyclin-dependent kinase 2",
        "organism": "human",
        "api_total_proteins": 312,
        "substrates": [
            {"substrate_accession": "P06400", "substrate_description": "Retinoblastoma-associated protein (RB1)", "site_1idx": "S807", "residue": "S", "pos_1idx": 807, "prob": 0.9412, "etd10": 3.42, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P06400", "substrate_description": "Retinoblastoma-associated protein (RB1)", "site_1idx": "T821", "residue": "T", "pos_1idx": 821, "prob": 0.9185, "etd10": 3.18, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P24941", "substrate_description": "Cyclin-dependent kinase 2 (self)", "site_1idx": "T160", "residue": "T", "pos_1idx": 160, "prob": 0.8740, "etd10": 3.05, "confidence_tier": "very high", "is_cis_autophosphorylation": True},
            {"substrate_accession": "P06748", "substrate_description": "Nucleophosmin (NPM1)", "site_1idx": "T199", "residue": "T", "pos_1idx": 199, "prob": 0.8610, "etd10": 2.94, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "Q99741", "substrate_description": "Cell division control protein 6 homolog (CDC6)", "site_1idx": "S54", "residue": "S", "pos_1idx": 54, "prob": 0.8235, "etd10": 2.52, "confidence_tier": "high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P10636", "substrate_description": "Microtubule-associated protein tau (MAPT)", "site_1idx": "T231", "residue": "T", "pos_1idx": 231, "prob": 0.6420, "etd10": 2.38, "confidence_tier": "high", "is_cis_autophosphorylation": False},
        ],
    },
    "P15056": {
        "kinase_gene": "BRAF",
        "kinase_family": "RAF",
        "kinase_group": "TKL",
        "kinase_description": "Serine/threonine-protein kinase B-raf",
        "organism": "human",
        "api_total_proteins": 84,
        "substrates": [
            {"substrate_accession": "Q02750", "substrate_description": "Dual specificity mitogen-activated protein kinase kinase 1 (MAP2K1 / MEK1)", "site_1idx": "S218", "residue": "S", "pos_1idx": 218, "prob": 0.9620, "etd10": 3.65, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P36507", "substrate_description": "Dual specificity mitogen-activated protein kinase kinase 2 (MAP2K2 / MEK2)", "site_1idx": "S222", "residue": "S", "pos_1idx": 222, "prob": 0.9510, "etd10": 3.58, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P15056", "substrate_description": "Serine/threonine-protein kinase B-raf (self)", "site_1idx": "T599", "residue": "T", "pos_1idx": 599, "prob": 0.7930, "etd10": 2.61, "confidence_tier": "high", "is_cis_autophosphorylation": True},
            {"substrate_accession": "P04049", "substrate_description": "RAF proto-oncogene serine/threonine-protein kinase (RAF1)", "site_1idx": "S338", "residue": "S", "pos_1idx": 338, "prob": 0.5840, "etd10": 2.11, "confidence_tier": "medium", "is_cis_autophosphorylation": False},
        ],
    },
    "P31749": {
        "kinase_gene": "AKT1",
        "kinase_family": "Akt",
        "kinase_group": "AGC",
        "kinase_description": "RAC-alpha serine/threonine-protein kinase",
        "organism": "human",
        "api_total_proteins": 248,
        "substrates": [
            {"substrate_accession": "P49841", "substrate_description": "Glycogen synthase kinase-3 beta (GSK3B)", "site_1idx": "S9", "residue": "S", "pos_1idx": 9, "prob": 0.9530, "etd10": 3.55, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "O43524", "substrate_description": "Forkhead box protein O3 (FOXO3)", "site_1idx": "T32", "residue": "T", "pos_1idx": 32, "prob": 0.9310, "etd10": 3.31, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P49815", "substrate_description": "Tuberin (TSC2)", "site_1idx": "S939", "residue": "S", "pos_1idx": 939, "prob": 0.9020, "etd10": 3.09, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "Q00987", "substrate_description": "E3 ubiquitin-protein ligase Mdm2 (MDM2)", "site_1idx": "S166", "residue": "S", "pos_1idx": 166, "prob": 0.8580, "etd10": 2.66, "confidence_tier": "high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P31749", "substrate_description": "RAC-alpha serine/threonine-protein kinase (self)", "site_1idx": "T308", "residue": "T", "pos_1idx": 308, "prob": 0.6110, "etd10": 2.28, "confidence_tier": "high", "is_cis_autophosphorylation": True},
        ],
    },
    "P42345": {
        "kinase_gene": "MTOR",
        "kinase_family": "PIKK",
        "kinase_group": "Atypical",
        "kinase_description": "Serine/threonine-protein kinase mTOR",
        "organism": "human",
        "api_total_proteins": 162,
        "substrates": [
            {"substrate_accession": "P23443", "substrate_description": "Ribosomal protein S6 kinase beta-1 (RPS6KB1 / S6K1)", "site_1idx": "T389", "residue": "T", "pos_1idx": 389, "prob": 0.9580, "etd10": 3.62, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "Q13541", "substrate_description": "Eukaryotic translation initiation factor 4E-binding protein 1 (EIF4EBP1)", "site_1idx": "T37", "residue": "T", "pos_1idx": 37, "prob": 0.9240, "etd10": 3.19, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "O75385", "substrate_description": "Serine/threonine-protein kinase ULK1", "site_1idx": "S758", "residue": "S", "pos_1idx": 758, "prob": 0.8790, "etd10": 2.86, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P42345", "substrate_description": "Serine/threonine-protein kinase mTOR (self)", "site_1idx": "S2481", "residue": "S", "pos_1idx": 2481, "prob": 0.8310, "etd10": 2.58, "confidence_tier": "high", "is_cis_autophosphorylation": True},
        ],
    },
    "P49841": {
        "kinase_gene": "GSK3B",
        "kinase_family": "GSK",
        "kinase_group": "CMGC",
        "kinase_description": "Glycogen synthase kinase-3 beta",
        "organism": "human",
        "api_total_proteins": 276,
        "substrates": [
            {"substrate_accession": "P10636", "substrate_description": "Microtubule-associated protein tau (MAPT)", "site_1idx": "S396", "residue": "S", "pos_1idx": 396, "prob": 0.9280, "etd10": 3.34, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P35222", "substrate_description": "Catenin beta-1 (CTNNB1)", "site_1idx": "S37", "residue": "S", "pos_1idx": 37, "prob": 0.9410, "etd10": 3.47, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P13807", "substrate_description": "Glycogen [starch] synthase, muscle (GYS1)", "site_1idx": "S641", "residue": "S", "pos_1idx": 641, "prob": 0.9160, "etd10": 3.21, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P10636", "substrate_description": "Microtubule-associated protein tau (MAPT)", "site_1idx": "S202", "residue": "S", "pos_1idx": 202, "prob": 0.7850, "etd10": 2.49, "confidence_tier": "high", "is_cis_autophosphorylation": False},
        ],
    },
    "O14965": {
        "kinase_gene": "AURKA",
        "kinase_family": "AUR",
        "kinase_group": "Other",
        "kinase_description": "Aurora kinase A",
        "organism": "human",
        "api_total_proteins": 185,
        "substrates": [
            {"substrate_accession": "P53350", "substrate_description": "Serine/threonine-protein kinase PLK1", "site_1idx": "T210", "residue": "T", "pos_1idx": 210, "prob": 0.9270, "etd10": 3.26, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "O14965", "substrate_description": "Aurora kinase A (self)", "site_1idx": "T288", "residue": "T", "pos_1idx": 288, "prob": 0.9120, "etd10": 3.11, "confidence_tier": "very high", "is_cis_autophosphorylation": True},
            {"substrate_accession": "Q9ULW0", "substrate_description": "Targeting protein for Xklp2 (TPX2)", "site_1idx": "S121", "residue": "S", "pos_1idx": 121, "prob": 0.8060, "etd10": 2.54, "confidence_tier": "high", "is_cis_autophosphorylation": False},
        ],
    },
    "Q16539": {
        "kinase_gene": "MAPK14",
        "kinase_family": "MAPK",
        "kinase_group": "CMGC",
        "kinase_description": "Mitogen-activated protein kinase 14 (p38 alpha)",
        "organism": "human",
        "api_total_proteins": 219,
        "substrates": [
            {"substrate_accession": "P49137", "substrate_description": "MAP kinase-activated protein kinase 2 (MAPKAPK2 / MK2)", "site_1idx": "T222", "residue": "T", "pos_1idx": 222, "prob": 0.9460, "etd10": 3.49, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P15336", "substrate_description": "Cyclic AMP-dependent transcription factor ATF-2", "site_1idx": "T69", "residue": "T", "pos_1idx": 69, "prob": 0.8990, "etd10": 2.98, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P10636", "substrate_description": "Microtubule-associated protein tau (MAPT)", "site_1idx": "T231", "residue": "T", "pos_1idx": 231, "prob": 0.6710, "etd10": 2.38, "confidence_tier": "high", "is_cis_autophosphorylation": False},
        ],
    },
    "P50750": {
        "kinase_gene": "CDK9",
        "kinase_family": "CDK",
        "kinase_group": "CMGC",
        "kinase_description": "Cyclin-dependent kinase 9 (P-TEFb)",
        "organism": "human",
        "api_total_proteins": 194,
        "substrates": [
            {"substrate_accession": "O00267", "substrate_description": "Transcription elongation factor SPT5 (SUPT5H)", "site_1idx": "T775", "residue": "T", "pos_1idx": 775, "prob": 0.9380, "etd10": 3.39, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P24928", "substrate_description": "DNA-directed RNA polymerase II subunit RPB1 (POLR2A)", "site_1idx": "S1621", "residue": "S", "pos_1idx": 1621, "prob": 0.8860, "etd10": 2.91, "confidence_tier": "very high", "is_cis_autophosphorylation": False},
            {"substrate_accession": "P50750", "substrate_description": "Cyclin-dependent kinase 9 (self)", "site_1idx": "T186", "residue": "T", "pos_1idx": 186, "prob": 0.8420, "etd10": 2.67, "confidence_tier": "high", "is_cis_autophosphorylation": True},
        ],
    },
}

_OFFLINE_PROTEIN_SNAPSHOTS: Dict[str, Dict[str, Any]] = {
    "P10636": {
        "substrate_description": "Microtubule-associated protein tau (MAPT)",
        "organism": "human",
        "sites": [
            {
                "site_1idx": "S396", "residue": "S", "pos_1idx": 396, "etd10": 3.34, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "P49841", "kinase_gene": "GSK3B", "kinase_family": "GSK", "kinase_group": "CMGC", "prob": 0.928, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "Q00535", "kinase_gene": "CDK5", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.712, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 3, "kinase_uniprot": "P49840", "kinase_gene": "GSK3A", "kinase_family": "GSK", "kinase_group": "CMGC", "prob": 0.654, "is_cis_autophosphorylation": False},
                ],
            },
            {
                "site_1idx": "T231", "residue": "T", "pos_1idx": 231, "etd10": 2.38, "confidence_tier": "high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "Q16539", "kinase_gene": "MAPK14", "kinase_family": "MAPK", "kinase_group": "CMGC", "prob": 0.671, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "P24941", "kinase_gene": "CDK2", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.642, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 3, "kinase_uniprot": "P49841", "kinase_gene": "GSK3B", "kinase_family": "GSK", "kinase_group": "CMGC", "prob": 0.588, "is_cis_autophosphorylation": False},
                ],
            },
            {
                "site_1idx": "S202", "residue": "S", "pos_1idx": 202, "etd10": 2.49, "confidence_tier": "high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "P49841", "kinase_gene": "GSK3B", "kinase_family": "GSK", "kinase_group": "CMGC", "prob": 0.785, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "Q00535", "kinase_gene": "CDK5", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.619, "is_cis_autophosphorylation": False},
                ],
            },
        ],
    },
    "O00267": {
        "substrate_description": "Transcription elongation factor SPT5 (SUPT5H)",
        "organism": "human",
        "sites": [
            {
                "site_1idx": "T775", "residue": "T", "pos_1idx": 775, "etd10": 3.39, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "P50750", "kinase_gene": "CDK9", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.938, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "Q9NYV4", "kinase_gene": "CDK12", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.412, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 3, "kinase_uniprot": "P24941", "kinase_gene": "CDK2", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.289, "is_cis_autophosphorylation": False},
                ],
            },
        ],
    },
    "P06400": {
        "substrate_description": "Retinoblastoma-associated protein (RB1)",
        "organism": "human",
        "sites": [
            {
                "site_1idx": "S807", "residue": "S", "pos_1idx": 807, "etd10": 3.42, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "P24941", "kinase_gene": "CDK2", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.9412, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "P11802", "kinase_gene": "CDK4", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.873, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 3, "kinase_uniprot": "Q00534", "kinase_gene": "CDK6", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.805, "is_cis_autophosphorylation": False},
                ],
            },
            {
                "site_1idx": "T821", "residue": "T", "pos_1idx": 821, "etd10": 3.18, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "P24941", "kinase_gene": "CDK2", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.9185, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "P06493", "kinase_gene": "CDK1", "kinase_family": "CDK", "kinase_group": "CMGC", "prob": 0.764, "is_cis_autophosphorylation": False},
                ],
            },
        ],
    },
    "P04637": {
        "substrate_description": "Cellular tumor antigen p53 (TP53)",
        "organism": "human",
        "sites": [
            {
                "site_1idx": "S15", "residue": "S", "pos_1idx": 15, "etd10": 3.29, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "Q13315", "kinase_gene": "ATM", "kinase_family": "PIKK", "kinase_group": "Atypical", "prob": 0.914, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "Q13535", "kinase_gene": "ATR", "kinase_family": "PIKK", "kinase_group": "Atypical", "prob": 0.832, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 3, "kinase_uniprot": "P78527", "kinase_gene": "PRKDC", "kinase_family": "PIKK", "kinase_group": "Atypical", "prob": 0.695, "is_cis_autophosphorylation": False},
                ],
            },
            {
                "site_1idx": "S20", "residue": "S", "pos_1idx": 20, "etd10": 2.91, "confidence_tier": "very high",
                "top_kinases": [
                    {"rank_1idx": 1, "kinase_uniprot": "O96017", "kinase_gene": "CHEK2", "kinase_family": "RAD53", "kinase_group": "CAMK", "prob": 0.892, "is_cis_autophosphorylation": False},
                    {"rank_1idx": 2, "kinase_uniprot": "O14757", "kinase_gene": "CHEK1", "kinase_family": "CAMK1", "kinase_group": "CAMK", "prob": 0.728, "is_cis_autophosphorylation": False},
                ],
            },
        ],
    },
}


def list_kinome_presets() -> Dict[str, Any]:
    return {
        "kinases": KINOME_KINASE_PRESETS,
        "substrates": KINOME_SUBSTRATE_PRESETS,
        "organisms": ORGANISM_META,
        "confidence_tiers": list(CONFIDENCE_TIERS),
        "license_notice": LICENSE_NOTICE,
        "terms_url": TERMS_URL,
    }


def _enrich_site_dict(raw_site: Dict[str, Any], top_k: int) -> Dict[str, Any]:
    top_kinases = list(raw_site.get("top_kinases") or [])[:top_k]
    p_top1 = float(top_kinases[0]["prob"]) if top_kinases else 0.0
    p_top2 = float(top_kinases[1]["prob"]) if len(top_kinases) >= 2 else None
    separation = round(p_top1 - p_top2, 4) if p_top2 is not None else None
    tier = str(raw_site.get("confidence_tier") or "very low")
    return {
        "site_1idx": raw_site["site_1idx"],
        "residue": raw_site.get("residue") or "",
        "pos_1idx": int(raw_site["pos_1idx"]),
        "etd10": round(float(raw_site["etd10"]), 3),
        "confidence_tier": tier,
        "p_top1": round(p_top1, 4),
        "p_top2": round(p_top2, 4) if p_top2 is not None else None,
        "separation": separation,
        "abstention_flag": tier == "very low",
        "ambiguous_flag": bool(p_top2 is not None and (p_top1 - p_top2) < 0.10),
        "top_kinases": top_kinases,
    }


def _build_kinase_summaries(payload: Dict[str, Any]) -> Tuple[str, str]:
    gene = payload.get("kinase_gene") or payload["kinase_uniprot"]
    subs = payload.get("substrates") or []
    if not subs:
        plain = f"No predicted Ser/Thr downstream sites passed your current filters for {gene}."
        chem = f"{payload['kinase_uniprot']} ({gene}): 0 pSer/pThr sites passed min_tier='{payload.get('min_tier') or 'all'}', exclude_cis={payload.get('exclude_cis')}."
        return plain, chem
    top = subs[0]
    sub_label = top.get("substrate_description") or top["substrate_accession"]
    plain = (
        f"Inhibiting {gene} is predicted to most strongly alter phosphorylation on "
        f"{sub_label} at {top['site_1idx']} (top probability {top['prob']*100:.0f}%, "
        f"{top['confidence_tier']} confidence). Shown are {len(subs)} ranked Ser/Thr sites "
        "to monitor as candidate target-engagement biomarkers."
    )
    chem = (
        f"{payload['kinase_uniprot']} ({gene} · {payload.get('kinase_group', 'Unknown')}/{payload.get('kinase_family', 'Unknown')}): "
        f"top hit {top['substrate_accession']} {top['site_1idx']} with P(k,s)={top['prob']:.3f}, "
        f"ETD@10={top['etd10']:.2f} ({top['confidence_tier']}). Returned {len(subs)} site(s) "
        f"from {payload.get('api_total_proteins', len(subs))} substrate protein(s)."
    )
    return plain, chem


def _build_protein_summaries(payload: Dict[str, Any]) -> Tuple[str, str]:
    acc = payload["uniprot_id"]
    desc = payload.get("substrate_description") or acc
    sites = payload.get("sites") or []
    if not sites:
        plain = f"No predicted Ser/Thr phosphorylation sites matched your filters on {desc}."
        chem = f"{acc}: 0 pSer/pThr sites passed min_tier='{payload.get('min_tier') or 'all'}'."
        return plain, chem
    top = sites[0]
    top_k_list = top.get("top_kinases") or []
    k1 = top_k_list[0] if top_k_list else None
    if k1:
        k_label = k1.get("kinase_gene") or k1["kinase_uniprot"]
        plain = (
            f"For {desc} at {top['site_1idx']}, the leading predicted Ser/Thr kinase is {k_label} "
            f"({top['p_top1']*100:.0f}% probability, {top['confidence_tier']} site confidence)."
        )
        if top.get("abstention_flag"):
            plain += " Caution: this site sits in the 'very low' confidence tier — treat kinase assignment as uncertain."
        elif top.get("ambiguous_flag"):
            plain += " Note: top-2 kinases are closely matched (Δ < 0.10), suggesting possible shared regulation."
        chem = (
            f"{acc} {top['site_1idx']}: ETD@10={top['etd10']:.2f} ({top['confidence_tier']}); "
            f"top1={k1['kinase_uniprot']} ({k_label}, {k1.get('kinase_group')}/{k1.get('kinase_family')}) P={top['p_top1']:.3f}"
            + (f", Δ(p1−p2)={top['separation']:.3f}" if top.get("separation") is not None else "")
            + f". Returned {len(sites)} site(s)."
        )
    else:
        plain = f"Found {len(sites)} predicted Ser/Thr site(s) on {desc}."
        chem = f"{acc}: returned {len(sites)} pSer/pThr site(s) with no scored kinases."
    return plain, chem


def query_kinome_kinase_substrates(
    conn: sqlite3.Connection,
    accession: str,
    *,
    min_tier: Optional[str] = "low",
    min_prob: float = 0.0,
    exclude_cis: bool = False,
    top_k: int = 30,
    force: bool = False,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    acc = validate_uniprot_accession(accession)
    tier_norm = _normalize_tier(min_tier) if min_tier else ""
    top_k = max(1, min(int(top_k), 100))
    min_prob = max(0.0, min(float(min_prob), 1.0))

    cache_key = f"af_kinome:kinase:{acc}:{tier_norm or 'all'}:{int(bool(exclude_cis))}:{top_k}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("kinase_uniprot") == acc:
            if min_prob > 0.0:
                filtered = [s for s in (cached.get("substrates") or []) if float(s.get("prob", 0.0)) >= min_prob]
                out = {**cached, "substrates": filtered, "returned_sites_count": len(filtered), "cached": True}
            else:
                out = {**cached, "cached": True}
            out["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
            return out

    preset = _KINASE_PRESET_BY_ACC.get(acc)
    warnings: List[str] = []
    offline_fallback = False
    data_source = AFDB_BASE_URL
    encoded = urllib.parse.quote(acc, safe="")
    org = "human"
    k_gene = preset["gene"] if preset else acc
    k_family = preset["family"] if preset else "Unknown"
    k_group = preset["group"] if preset else "Unknown"
    k_desc = preset["name"] if preset else None
    total_proteins = 0
    fetched_proteins = 0
    api_truncated = False
    parsed_hits: List[Dict[str, Any]] = []

    try:
        try:
            meta = _fetch_afdb_json(f"api/kinase-summary/{encoded}")
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise LookupError(
                    f"Kinase accession '{acc}' was not found in AlphaFold Kinome. "
                    "Note: AlphaFold Kinome covers Ser/Thr kinases only (excludes Tyrosine kinases)."
                ) from exc
            raise
        if isinstance(meta, dict):
            org = _resolve_organism(meta.get("kinase_taxid"), org)
            k_gene = str(meta.get("kinase_name") or k_gene).strip() or k_gene
            k_family = str(meta.get("kinase_family") or k_family).strip() or k_family
            k_group = str(meta.get("kinase_group") or k_group).strip() or k_group
            if meta.get("kinase_description"):
                k_desc = str(meta["kinase_description"]).strip()

        tier_q = (
            f"&confidence_threshold={urllib.parse.quote(tier_norm, safe='')}"
            if tier_norm and tier_norm != CONFIDENCE_TIERS[0]
            else ""
        )
        try:
            page = _fetch_afdb_json(f"api/kinase-substrates/{encoded}?limit=200{tier_q}")
        except urllib.error.HTTPError as exc:
            if exc.code == 404 and tier_q:
                page = {"total": 0, "results": []}
            elif exc.code == 404:
                raise LookupError(
                    f"No AlphaFold Kinome substrate predictions found for '{acc}'."
                ) from exc
            else:
                raise

        if not isinstance(page, dict) or not isinstance(page.get("results"), list):
            raise RuntimeError(f"Unexpected AFDB kinase-substrates response schema for '{acc}'.")
        total_proteins = int(page.get("total") or 0)
        blocks = page.get("results") or []
        fetched_proteins = len(blocks)
        api_truncated = fetched_proteins < total_proteins

        base_k = normalize_base_uniprot(acc)
        for block in blocks:
            if not isinstance(block, dict):
                continue
            b_org = _resolve_organism(block.get("substrate_taxid"), org)
            sub_acc = str(block.get("substrate_accession") or "").strip()
            sub_desc = str(block.get("substrate_description") or "").strip() or None
            if not sub_acc:
                continue
            is_cis = normalize_base_uniprot(sub_acc) == base_k
            if exclude_cis and is_cis:
                continue
            for s in block.get("sites") or []:
                try:
                    prob = float(s["kinase_score"])
                    etd10 = float(s["site_prediction_confidence"])
                    pos = int(s["residue_number"])
                    res = str(s.get("residue") or "").strip().upper()
                except (KeyError, TypeError, ValueError):
                    continue
                if not (math.isfinite(prob) and math.isfinite(etd10)):
                    continue
                tier = resolve_confidence_tier(etd10, s.get("confidence_classification"), b_org)
                if not _passes_min_tier(tier, tier_norm):
                    continue
                parsed_hits.append(
                    {
                        "substrate_accession": sub_acc,
                        "substrate_description": sub_desc,
                        "site_1idx": f"{res}{pos}" if res else str(pos),
                        "residue": res,
                        "pos_1idx": pos,
                        "prob": round(prob, 4),
                        "etd10": round(etd10, 3),
                        "confidence_tier": tier,
                        "is_cis_autophosphorylation": is_cis,
                    }
                )
        parsed_hits.sort(key=lambda h: (-h["prob"], -h["etd10"], h["substrate_accession"], h["pos_1idx"]))
        if api_truncated:
            warnings.append(
                f"AFDB API returned top {fetched_proteins} of {total_proteins} substrate proteins; raise min confidence tier to focus on strongest hits."
            )
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        snap = _OFFLINE_KINASE_SNAPSHOTS.get(acc)
        if not snap:
            raise RuntimeError(
                f"AlphaFold DB API is currently unreachable ({exc}) and no offline snapshot exists for '{acc}'. "
                "Try one of the 8 curated kinase presets (e.g. CDK2/P24941, BRAF/P15056, GSK3B/P49841)."
            ) from exc
        offline_fallback = True
        data_source = "Curated Offline Snapshot (AFDB unreachable)"
        org = snap["organism"]
        k_gene = snap["kinase_gene"]
        k_family = snap["kinase_family"]
        k_group = snap["kinase_group"]
        k_desc = snap.get("kinase_description") or k_desc
        total_proteins = int(snap.get("api_total_proteins") or len(snap["substrates"]))
        for h in snap["substrates"]:
            if exclude_cis and h.get("is_cis_autophosphorylation"):
                continue
            if not _passes_min_tier(h["confidence_tier"], tier_norm):
                continue
            parsed_hits.append(dict(h))
        parsed_hits.sort(key=lambda h: (-h["prob"], -h["etd10"], h["substrate_accession"], h["pos_1idx"]))
        warnings.append(f"Live AlphaFold DB unreachable ({exc}); showing curated offline benchmark snapshot.")

    sliced = parsed_hits[:top_k]
    if sliced and all(h["confidence_tier"] in ("very low", "low") for h in sliced):
        warnings.append("All returned sites are low or very low ETD@10 confidence — treat downstream targets as hypotheses only.")

    payload: Dict[str, Any] = {
        "kinase_uniprot": acc,
        "kinase_gene": k_gene,
        "kinase_family": k_family,
        "kinase_group": k_group,
        "kinase_description": k_desc,
        "organism": org,
        "min_tier": tier_norm or None,
        "exclude_cis": bool(exclude_cis),
        "data_source": data_source,
        "offline_fallback": offline_fallback,
        "cached": False,
        "api_total_proteins": total_proteins,
        "api_fetched_proteins": fetched_proteins,
        "api_page_truncated": api_truncated,
        "total_sites_passing": len(parsed_hits),
        "returned_sites_count": len(sliced),
        "tier_cutoffs": list(ORGANISM_ETD10_CUTOFFS.get(org, ORGANISM_ETD10_CUTOFFS["human"])),
        "docking_pdb_id": preset["pdb_id"] if preset else None,
        "docking_inhibitor_name": preset["ref_inhibitor_name"] if preset else None,
        "docking_inhibitor_smiles": preset["ref_inhibitor_smiles"] if preset else None,
        "substrates": sliced,
        "warnings": warnings,
        "license_notice": LICENSE_NOTICE,
        "terms_url": TERMS_URL,
    }
    plain, chem = _build_kinase_summaries(payload)
    payload["plain_summary"] = plain
    payload["chemist_summary"] = chem

    if not offline_fallback:
        save_cache(conn, cache_key, payload)

    if min_prob > 0.0:
        filtered = [s for s in sliced if s["prob"] >= min_prob]
        payload = {**payload, "substrates": filtered, "returned_sites_count": len(filtered)}
    payload["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
    return payload


def query_kinome_protein_sites(
    conn: sqlite3.Connection,
    accession: str,
    *,
    site: Optional[str] = None,
    min_tier: Optional[str] = "low",
    top_k: int = 10,
    max_sites: int = 40,
    force: bool = False,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    acc = validate_uniprot_accession(accession)
    expected_res, target_pos = parse_site_token(site)
    site_norm = f"{expected_res or ''}{target_pos}" if target_pos is not None else ""
    tier_norm = _normalize_tier(min_tier) if min_tier else ""
    top_k = max(1, min(int(top_k), 30))
    max_sites = max(1, min(int(max_sites), 100))

    cache_key = f"af_kinome:protein:{acc}:{site_norm or 'all'}:{tier_norm or 'all'}:{top_k}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("uniprot_id") == acc:
            cached_out = {**cached, "cached": True}
            cached_out["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
            return cached_out

    warnings: List[str] = []
    offline_fallback = False
    data_source = AFDB_BASE_URL
    encoded = urllib.parse.quote(acc, safe="")
    org = "human"
    sub_desc: Optional[str] = None
    parsed_sites: List[Dict[str, Any]] = []

    try:
        base_path = f"api/kinase-annotations/{encoded}"
        if target_pos is not None:
            candidate_urls = (f"{base_path}?residue={target_pos}", base_path)
        elif tier_norm and tier_norm != CONFIDENCE_TIERS[0]:
            tier_q = urllib.parse.quote(tier_norm, safe="")
            candidate_urls = (f"{base_path}?confidence_threshold={tier_q}", base_path)
        else:
            candidate_urls = (base_path,)

        results: Optional[List[Any]] = None
        for url in candidate_urls:
            try:
                env = _fetch_afdb_json(url)
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    results = None
                    continue
                raise
            if not isinstance(env, dict) or not isinstance(env.get("results"), list):
                raise RuntimeError(f"Unexpected AFDB kinase-annotations response schema for '{acc}'.")
            if env["results"]:
                results = env["results"]
                break
            results = []

        if results is None:
            raise LookupError(f"UniProt accession '{acc}' was not found in AlphaFold Kinome.")

        base_sub = normalize_base_uniprot(acc)
        for entry in results:
            if not isinstance(entry, dict):
                continue
            if entry.get("substrate_taxid") is not None:
                org = _resolve_organism(entry.get("substrate_taxid"), org)
            if not sub_desc and entry.get("substrate_description"):
                sub_desc = str(entry["substrate_description"]).strip()
            try:
                pos = int(entry["unp_residue_number"])
                etd10 = float(entry["site_prediction_confidence"])
                res = str(entry.get("unp_residue_name") or "").strip().upper()
            except (KeyError, TypeError, ValueError):
                continue
            if target_pos is not None and pos != target_pos:
                continue
            if target_pos is not None and expected_res and res and expected_res != res:
                raise ValueError(
                    f"Residue mismatch on {acc} at position {pos}: requested {expected_res}{pos}, "
                    f"but AlphaFold Kinome lists {res}{pos}. Verify 1-indexed UniProt numbering."
                )
            tier = resolve_confidence_tier(etd10, entry.get("confidence_classification"), org)
            if target_pos is None and not _passes_min_tier(tier, tier_norm):
                continue

            kinases: List[Dict[str, Any]] = []
            for k in entry.get("kinases") or []:
                if not isinstance(k, dict):
                    continue
                k_acc = str(k.get("kinase_accession") or "").strip()
                if not k_acc:
                    continue
                try:
                    sc = float(k["score"])
                except (KeyError, TypeError, ValueError):
                    continue
                if not math.isfinite(sc):
                    continue
                kinases.append(
                    {
                        "kinase_uniprot": k_acc,
                        "kinase_gene": str(k.get("kinase_name") or k_acc).strip() or k_acc,
                        "kinase_family": str(k.get("kinase_family") or "Unknown").strip() or "Unknown",
                        "kinase_group": str(k.get("kinase_group") or "Unknown").strip() or "Unknown",
                        "prob": round(sc, 4),
                        "is_cis_autophosphorylation": normalize_base_uniprot(k_acc) == base_sub,
                    }
                )
            kinases.sort(key=lambda item: (-item["prob"], item["kinase_uniprot"]))
            ranked = [{**k, "rank_1idx": idx + 1} for idx, k in enumerate(kinases[:top_k])]
            parsed_sites.append(
                _enrich_site_dict(
                    {
                        "site_1idx": f"{res}{pos}" if res else str(pos),
                        "residue": res,
                        "pos_1idx": pos,
                        "etd10": etd10,
                        "confidence_tier": tier,
                        "top_kinases": ranked,
                    },
                    top_k=top_k,
                )
            )
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        snap = _OFFLINE_PROTEIN_SNAPSHOTS.get(acc)
        if not snap:
            raise RuntimeError(
                f"AlphaFold DB API is currently unreachable ({exc}) and no offline snapshot exists for '{acc}'. "
                "Try one of the curated substrate presets (Tau/P10636, SUPT5H/O00267, RB1/P06400, TP53/P04637)."
            ) from exc
        offline_fallback = True
        data_source = "Curated Offline Snapshot (AFDB unreachable)"
        org = snap["organism"]
        sub_desc = snap["substrate_description"]
        for raw_s in snap["sites"]:
            if target_pos is not None and int(raw_s["pos_1idx"]) != target_pos:
                continue
            if target_pos is not None and expected_res and raw_s["residue"] != expected_res:
                raise ValueError(
                    f"Residue mismatch on {acc} at position {raw_s['pos_1idx']}: requested {expected_res}{raw_s['pos_1idx']}, "
                    f"but snapshot lists {raw_s['site_1idx']}."
                )
            if target_pos is None and not _passes_min_tier(raw_s["confidence_tier"], tier_norm):
                continue
            parsed_sites.append(_enrich_site_dict(raw_s, top_k=top_k))
        warnings.append(f"Live AlphaFold DB unreachable ({exc}); showing curated offline benchmark snapshot.")

    if target_pos is not None and not parsed_sites:
        raise LookupError(
            f"1-indexed S/T site '{site}' not found on {acc} in AlphaFold Kinome. "
            "Check UniProt numbering or clear the site filter to inspect all predicted sites."
        )

    parsed_sites.sort(key=lambda s: (-s["etd10"], s["pos_1idx"]))
    total_matching = len(parsed_sites)
    sliced = parsed_sites[:max_sites]

    if any(s["abstention_flag"] for s in sliced):
        warnings.append("One or more returned sites fall in the 'very low' ETD@10 confidence tier — abstain from strong kinase attribution.")
    if target_pos is not None and sliced and sliced[0]["ambiguous_flag"]:
        warnings.append("Top-2 kinases are closely scored (Δ < 0.10) — experimental validation is recommended to separate candidates.")

    payload: Dict[str, Any] = {
        "uniprot_id": acc,
        "substrate_description": sub_desc,
        "organism": org,
        "queried_site": site_norm or None,
        "min_tier": tier_norm or None,
        "data_source": data_source,
        "offline_fallback": offline_fallback,
        "cached": False,
        "total_matching_sites": total_matching,
        "returned_sites_count": len(sliced),
        "tier_cutoffs": list(ORGANISM_ETD10_CUTOFFS.get(org, ORGANISM_ETD10_CUTOFFS["human"])),
        "tier_counts": _count_tiers(sliced),
        "sites": sliced,
        "warnings": warnings,
        "license_notice": LICENSE_NOTICE,
        "terms_url": TERMS_URL,
    }
    plain, chem = _build_protein_summaries(payload)
    payload["plain_summary"] = plain
    payload["chemist_summary"] = chem

    if not offline_fallback:
        save_cache(conn, cache_key, payload)

    payload["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
    return payload
