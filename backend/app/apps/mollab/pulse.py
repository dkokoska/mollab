"""Chemistry Pulse — live journals, industry news, and chem-blog feed for MolLab."""
from __future__ import annotations

import html
import logging
import re
import sqlite3
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import requests

from .db import load_cache, save_cache

log = logging.getLogger(__name__)

_HEADERS = {
    "User-Agent": "MolLab/2.7 (Chemistry Learning Center; mailto:mollab@example.org)",
    "Accept": "application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9",
}
_OPENALEX_BASE = "https://api.openalex.org/works"
_PULSE_CACHE_TTL = 3600  # 1 hour

PULSE_CATEGORIES: list[dict[str, str]] = [
    {"id": "all", "label": "All Feeds"},
    {"id": "industry", "label": "Industry & Blogs"},
    {"id": "pharma", "label": "Pharma & MedChem"},
    {"id": "agro", "label": "Agro & Crop"},
    {"id": "process_edu", "label": "Process & Cheminformatics"},
]

PULSE_SOURCES: list[dict[str, Any]] = [
    {
        "id": "cen_news",
        "name": "C&EN Latest News",
        "category": "industry",
        "kind": "rss",
        "url": "https://cen.acs.org/rss/latestnews.xml",
        "homepage": "https://cen.acs.org/",
        "tagline": "ACS Chemical & Engineering News headlines across pharma, agro, materials & policy.",
    },
    {
        "id": "in_the_pipeline",
        "name": "In the Pipeline (Derek Lowe)",
        "category": "industry",
        "kind": "rss",
        "url": "https://www.science.org/blogs/pipeline/feed",
        "homepage": "https://www.science.org/blogs/pipeline",
        "tagline": "Medicinal chemistry, drug discovery realism, clinical readouts, and synthetic craft.",
    },
    {
        "id": "chemistry_world",
        "name": "Chemistry World",
        "category": "industry",
        "kind": "rss",
        "url": "https://www.chemistryworld.com/422.rss",
        "homepage": "https://www.chemistryworld.com/",
        "tagline": "RSC news on catalysis, spectroscopy, sustainability, and molecular biology.",
    },
    {
        "id": "j_med_chem",
        "name": "J. Med. Chem. (ACS)",
        "category": "pharma",
        "kind": "openalex",
        "issn": "0022-2623",
        "homepage": "https://pubs.acs.org/journal/jmcmar",
        "tagline": "Peer-reviewed medicinal chemistry SAR, PROTACs, kinase & GPCR ligand optimization.",
    },
    {
        "id": "nat_rev_drug_disc",
        "name": "Nature Reviews Drug Discovery",
        "category": "pharma",
        "kind": "openalex",
        "issn": "1474-1776",
        "homepage": "https://www.nature.com/nrd/",
        "tagline": "Flagship drug discovery perspectives, modality trends, and target biology.",
    },
    {
        "id": "drug_hunter",
        "name": "ACS Pharmacol. Transl. Sci.",
        "category": "pharma",
        "kind": "openalex",
        "issn": "2575-9108",
        "homepage": "https://pubs.acs.org/journal/aptsfn",
        "tagline": "Translational pharmacology, biased agonism, and target engagement studies.",
    },
    {
        "id": "j_ag_food_chem",
        "name": "J. Agric. Food Chem. (ACS)",
        "category": "agro",
        "kind": "openalex",
        "issn": "0021-8561",
        "homepage": "https://pubs.acs.org/journal/jafcau",
        "tagline": "Crop protection active ingredients, residue metabolism, and natural pesticides.",
    },
    {
        "id": "pest_manag_sci",
        "name": "Pest Management Science",
        "category": "agro",
        "kind": "openalex",
        "issn": "1526-498X",
        "homepage": "https://scijournals.onlinelibrary.wiley.com/journal/15264998",
        "tagline": "HRAC/FRAC/IRAC resistance mutations, foliar uptake, and crop-safe design.",
    },
    {
        "id": "oprd",
        "name": "Org. Process Res. Dev. (OPRD)",
        "category": "process_edu",
        "kind": "openalex",
        "issn": "1083-6160",
        "homepage": "https://pubs.acs.org/journal/oprdfk",
        "tagline": "Route scouting, telescoping, crystallization, and green process scale-up.",
    },
    {
        "id": "j_cheminf",
        "name": "Journal of Cheminformatics",
        "category": "process_edu",
        "kind": "openalex",
        "issn": "1758-2946",
        "homepage": "https://jcheminf.biomedcentral.com/",
        "tagline": "Open-source QSAR, generative design, RDKit workflows, and OCSR tools.",
    },
]

# ~45 flagship pharma, agro, and probe molecules that MolLab can immediately profile or explore
FLAGSHIP_MOLECULES: list[dict[str, str]] = [
    {"name": "Imatinib", "smiles": "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1", "domain": "pharma"},
    {"name": "Osimertinib", "smiles": "C=CC(=O)Nc1cc(Nc2nccc(-c3cn(C)c4ccccc34)n2)c(OC)cc1N(C)CCN(C)C", "domain": "pharma"},
    {"name": "Sotorasib", "smiles": "C=CC(=O)N1CCN(c2nc(=O)n(-c3c(C)ccnc3C(C)C)c3nc(C(C)(C)O)c(F)cc23)CC1C", "domain": "pharma"},
    {"name": "Nirmatrelvir", "smiles": "CC1(C)[C@@H]2[C@H]1[C@H](N(C2)C(=O)[C@@H](NC(=O)C(F)(F)F)C(C)(C)C)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N", "domain": "pharma"},
    {"name": "Lenacapavir", "smiles": "CS(=O)(=O)Cc1ccc2c(c1)N(CC(F)(F)F)C(=O)c1cc(C3CC3)nn1-c1ccc(F)cc1-2", "domain": "pharma"},
    {"name": "Semaglutide", "smiles": "CC(=O)NCC(=O)O", "domain": "pharma"},
    {"name": "Venetoclax", "smiles": "CC1(C)CCC(CN2CCN(c3ccc(C(=O)NS(=O)(=O)c4ccc(NCC5CCOCC5)c([N+](=O)[O-])c4)c(Oc4cnc5[nH]ccc5c4)c3)CC2)=C(c2ccc(Cl)cc2)C1", "domain": "pharma"},
    {"name": "Atorvastatin", "smiles": "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O", "domain": "pharma"},
    {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "domain": "pharma"},
    {"name": "Aspirin", "smiles": "CC(=O)Oc1ccccc1C(=O)O", "domain": "pharma"},
    {"name": "Caffeine", "smiles": "Cn1cnc2c1c(=O)n(C)c(=O)n2C", "domain": "pharma"},
    {"name": "Sildenafil", "smiles": "CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12", "domain": "pharma"},
    {"name": "Rivaroxaban", "smiles": "O=C1OCC(CNc2ccc(N3CCOCC3=O)cc2)N1c1ccc(S(=O)(=O)C)cc1", "domain": "pharma"},
    {"name": "Apixaban", "smiles": "COc1ccc(-n2nc(C(N)=O)c3c2C(=O)N(c2ccc(N4CCCCC4=O)cc2)CC3)cc1", "domain": "pharma"},
    {"name": "Dabrafenib", "smiles": "CC(C)(C)c1nc(-c2cccc(NS(=O)(=O)c3c(F)cccc3F)c2F)c(-c2ccnc(N)n2)s1", "domain": "pharma"},
    {"name": "Trametinib", "smiles": "CC(=O)Nc1cccc(-n2c(=O)n(C3CC3)c(=O)c3c(Nc4ccc(I)cc4F)c(C)c(=O)n(C)c32)c1", "domain": "pharma"},
    {"name": "Gefitinib", "smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1", "domain": "pharma"},
    {"name": "Erlotinib", "smiles": "C#Cc1cccc(Nc2ncnc3cc(OCCOC)c(OCCOC)cc23)c1", "domain": "pharma"},
    {"name": "Vemurafenib", "smiles": "CCCS(=O)(=O)Nc1ccc(F)c(C(=O)c2c[nH]c3ncc(-c4ccc(Cl)cc4)cc23)c1F", "domain": "pharma"},
    {"name": "Paclitaxel", "smiles": "CC(=O)O[C@H]1C(=O)[C@]2(C)[C@@H](O)C[C@H]3OC[C@@]3(OC(C)=O)[C@H]2[C@H](OC(=O)c2ccccc2)[C@]2(O)C[C@H](OC(=O)[C@H](O)[C@@H](NC(=O)c3ccccc3)c3ccccc3)C(C)=C1C2(C)C", "domain": "pharma"},
    {"name": "Sorafenib", "smiles": "CNC(=O)c1cc(Oc2ccc(NC(=O)Nc3ccc(Cl)c(C(F)(F)F)c3)cc2)ccn1", "domain": "pharma"},
    {"name": "Tofacitinib", "smiles": "C[C@@H]1CCN(C(=O)CC#N)C[C@@H]1N(C)c1ncnc2[nH]ccc12", "domain": "pharma"},
    {"name": "Baricitinib", "smiles": "CCS(=O)(=O)N1CC(CC#N)(n2cc(-c3ncnc4[nH]ccc34)cn2)C1", "domain": "pharma"},
    {"name": "Lenalidomide", "smiles": "Nc1cccc2c1CN(C1CCC(=O)NC1=O)C2=O", "domain": "pharma"},
    {"name": "Thalidomide", "smiles": "O=C1CCC(N2C(=O)c3ccccc3C2=O)C(=O)N1", "domain": "pharma"},
    {"name": "Ibrutinib", "smiles": "C=CC(=O)N1CCC[C@@H](n2nc(-c3ccc(Oc4ccccc4)cc3)c3c(N)ncnc32)C1", "domain": "pharma"},
    {"name": "Ruxolitinib", "smiles": "N#CC[C@H](C1CCCC1)n1cc(-c2ncnc3[nH]ccc23)cn1", "domain": "pharma"},
    {"name": "Doxorubicin", "smiles": "COc1cccc2c1C(=O)c1c(O)c3c(c(O)c1C2=O)C[C@@](O)(C(=O)CO)C[C@@H]3O[C@H]1C[C@H](N)[C@H](O)[C@H](C)O1", "domain": "pharma"},
    {"name": "Metformin", "smiles": "CN(C)C(=N)NC(=N)N", "domain": "pharma"},
    {"name": "Warfarin", "smiles": "CC(=O)CC(c1ccccc1)c1c(O)c2ccccc2oc1=O", "domain": "pharma"},
    {"name": "Donepezil", "smiles": "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2", "domain": "pharma"},
    {"name": "Haloperidol", "smiles": "O=C(CCCN1CCC(O)(c2ccc(Cl)cc2)CC1)c1ccc(F)cc1", "domain": "pharma"},
    {"name": "Fluoxetine", "smiles": "CNCCC(Oc1ccc(C(F)(F)F)cc1)c1ccccc1", "domain": "pharma"},
    {"name": "Carbamazepine", "smiles": "NC(=O)N1c2ccccc2C=Cc2ccccc21", "domain": "pharma"},
    # Agro & crop protection flagships
    {"name": "Atrazine", "smiles": "CCNc1nc(Cl)nc(NC(C)C)n1", "domain": "agro"},
    {"name": "Glyphosate", "smiles": "O=C(O)CNCP(=O)(O)O", "domain": "agro"},
    {"name": "Azoxystrobin", "smiles": "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC", "domain": "agro"},
    {"name": "Tebuconazole", "smiles": "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", "domain": "agro"},
    {"name": "Imidacloprid", "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1", "domain": "agro"},
    {"name": "Chlorantraniliprole", "smiles": "Cc1cc(C(=O)Nc2c(C)cc(Cl)cc2C(=O)NC)nn1-c1ncccc1Cl", "domain": "agro"},
    {"name": "Mesotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", "domain": "agro"},
    {"name": "Boscalid", "smiles": "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl", "domain": "agro"},
    {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "domain": "agro"},
    {"name": "Pyroxasulfone", "smiles": "Cc1nn(C)c(CF)c1CS(=O)(=O)C1=NOCC1(C)C", "domain": "agro"},
    {"name": "Flupyradifurone", "smiles": "O=C1OCC=C1NCCc1ccc(Cl)nc1", "domain": "agro"},
]

_MOLECULE_PATTERNS: list[tuple[re.Pattern[str], dict[str, str]]] = [
    (re.compile(rf"\b{re.escape(m['name'])}\b", re.IGNORECASE), m)
    for m in FLAGSHIP_MOLECULES
]

_OFFLINE_CURATED_PULSE: list[dict[str, Any]] = [
    {
        "id": "curated-covalent-kras",
        "source_id": "j_med_chem",
        "source_name": "J. Med. Chem. (ACS)",
        "category": "pharma",
        "title": "Structure-Guided Covalent Targeting of KRAS G12C Switch-II Pocket with Sotorasib Analogs",
        "summary": (
            "Comparative structure-activity relationships of acrylamide warheads engaging Cys12 in the "
            "KRAS G12C switch-II pocket, highlighting atropisomeric stability and metabolic clearance tradeoffs."
        ),
        "url": "https://doi.org/10.1021/acs.jmedchem.0c01511",
        "doi": "10.1021/acs.jmedchem.0c01511",
        "published": "Curated Classic",
        "authors": "Canon J., Lanman B. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[2]],
        "is_curated": True,
    },
    {
        "id": "curated-osimertinib-t790m",
        "source_id": "j_med_chem",
        "source_name": "J. Med. Chem. (ACS)",
        "category": "pharma",
        "title": "Overcoming EGFR T790M Gatekeeper Resistance with Third-Generation Covalent Osimertinib",
        "summary": (
            "How an irreversible Michael acceptor tuned to Cys797 restores nanomolar potency over T790M "
            "mutants while preserving selectivity over wild-type EGFR compared to Gefitinib."
        ),
        "url": "https://doi.org/10.1021/jm5004404",
        "doi": "10.1021/jm5004404",
        "published": "Curated Classic",
        "authors": "Finlay M. R. V. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[1], FLAGSHIP_MOLECULES[16]],
        "is_curated": True,
    },
    {
        "id": "curated-bcl2-venetoclax",
        "source_id": "nat_rev_drug_disc",
        "source_name": "Nature Reviews Drug Discovery",
        "category": "pharma",
        "title": "Protein-Protein Interaction Antagonists Beyond Rule of 5: Lessons from Venetoclax",
        "summary": (
            "Fragment-based NMR discovery and acylsulfonamide optimization transformed a shallow BCL-2 "
            "BH3 groove into an orally bioavailable oncology drug despite MW > 850."
        ),
        "url": "https://doi.org/10.1038/nrd.2016.29",
        "doi": "10.1038/nrd.2016.29",
        "published": "Curated Classic",
        "authors": "Souers A. J. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[6]],
        "is_curated": True,
    },
    {
        "id": "curated-nirmatrelvir-mpro",
        "source_id": "in_the_pipeline",
        "source_name": "In the Pipeline (Derek Lowe)",
        "category": "industry",
        "title": "From Intravenous Peptidomimetic to Oral Nirmatrelvir: Trifluoroacetamide & Nitrile Strategy",
        "summary": (
            "Swapping a hydroxymethylketone for a reversible covalent nitrile warhead and rigidifying the "
            "P2 bicyclic proline lowered hydrogen-bond donor count to unlock oral SARS-CoV-2 Mpro therapy."
        ),
        "url": "https://doi.org/10.1126/science.abl4784",
        "doi": "10.1126/science.abl4784",
        "published": "Curated Classic",
        "authors": "Owen D. R. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[3]],
        "is_curated": True,
    },
    {
        "id": "curated-qoi-azoxystrobin",
        "source_id": "pest_manag_sci",
        "source_name": "Pest Management Science",
        "category": "agro",
        "title": "Cytochrome bc1 Qo Site Resistance (G143A) and Strobilurin Design from Azoxystrobin",
        "summary": (
            "Structural analysis of fungal Complex III Qo-site resistance mutations and how methoxyacrylate "
            "torsion angles govern systemic xylem translocation and photostability."
        ),
        "url": "https://doi.org/10.1002/ps.526",
        "doi": "10.1002/ps.526",
        "published": "Curated Classic",
        "authors": "Bartlett D. W. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[36]],
        "is_curated": True,
    },
    {
        "id": "curated-hppd-mesotrione",
        "source_id": "j_ag_food_chem",
        "source_name": "J. Agric. Food Chem. (ACS)",
        "category": "agro",
        "title": "Bidentate Fe(II) Chelation and Maize CYP Selectivity in Triketone Mesotrione",
        "summary": (
            "Beta-triketone enolates chelate the non-heme iron cofactor of plant HPPD to bleach broadleaf "
            "weeds while crop CYP hydroxylation protects maize."
        ),
        "url": "https://doi.org/10.1021/jf010539i",
        "doi": "10.1021/jf010539i",
        "published": "Curated Classic",
        "authors": "Mitchell G. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[40]],
        "is_curated": True,
    },
    {
        "id": "curated-ryr-chlorantraniliprole",
        "source_id": "pest_manag_sci",
        "source_name": "Pest Management Science",
        "category": "agro",
        "title": "Diamide Selectivity at the Insect Ryanodine Receptor: Chlorantraniliprole vs. Mammalian RyR1",
        "summary": (
            "Sub-nanomolar activation of lepidopteran Ca2+ release channels with >350-fold selectivity "
            "over mammalian cardiac and skeletal isoforms."
        ),
        "url": "https://doi.org/10.1002/ps.1583",
        "doi": "10.1002/ps.1583",
        "published": "Curated Classic",
        "authors": "Lahm G. P. et al.",
        "mentioned_molecules": [FLAGSHIP_MOLECULES[39]],
        "is_curated": True,
    },
    {
        "id": "curated-jcheminf-doc2mol",
        "source_id": "j_cheminf",
        "source_name": "Journal of Cheminformatics",
        "category": "process_edu",
        "title": "Automated Structure Extraction from Chemical Literature and Patents with RDKit & OCSR",
        "summary": (
            "Best practices for optical chemical structure recognition (MolScribe) and IUPAC parsing "
            "(OPSIN) when curating Markush patent examples into validated SMILES tables."
        ),
        "url": "https://doi.org/10.1186/s13321-023-00717-3",
        "doi": "10.1186/s13321-023-00717-3",
        "published": "Curated Classic",
        "authors": "Rajan K., Brinkhaus H. O. et al.",
        "mentioned_molecules": [],
        "is_curated": True,
    },
]


def list_pulse_sources() -> dict[str, Any]:
    """Return all curated Chemistry Pulse categories and feed sources."""
    return {
        "categories": PULSE_CATEGORIES,
        "sources": PULSE_SOURCES,
    }


def detect_mentioned_molecules(text: str) -> list[dict[str, str]]:
    """Spot known flagship pharma/agro molecules inside a title or abstract."""
    if not text:
        return []
    found: list[dict[str, str]] = []
    seen: set[str] = set()
    for pat, mol in _MOLECULE_PATTERNS:
        if mol["name"] in seen:
            continue
        if pat.search(text):
            found.append({"name": mol["name"], "smiles": mol["smiles"], "domain": mol["domain"]})
            seen.add(mol["name"])
            if len(found) >= 4:
                break
    return found


def _clean_html_text(raw: str, max_len: int = 420) -> str:
    if not raw:
        return ""
    text = html.unescape(raw)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= max_len:
        return text
    cut = text[:max_len].rsplit(" ", 1)[0].strip()
    return (cut or text[:max_len]).rstrip(",;:") + "..."


def _normalize_date(raw: str) -> tuple[str, float]:
    """Normalize ISO or RFC-2822 dates into YYYY-MM-DD + unix timestamp for sorting."""
    if not raw:
        return "", 0.0
    s = raw.strip()
    if len(s) >= 10 and re.match(r"^\d{4}-\d{2}-\d{2}", s):
        try:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.strftime("%Y-%m-%d"), dt.timestamp()
        except ValueError:
            return s[:10], 0.0
    try:
        dt = parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.strftime("%Y-%m-%d"), dt.timestamp()
    except Exception:
        return s[:16], 0.0


def _reconstruct_openalex_abstract(inv_index: dict[str, list[int]] | None) -> str:
    """Rebuild abstract text from OpenAlex abstract_inverted_index."""
    if not isinstance(inv_index, dict) or not inv_index:
        return ""
    positions: list[tuple[int, str]] = []
    for word, idxs in inv_index.items():
        if not isinstance(idxs, list):
            continue
        for idx in idxs:
            if isinstance(idx, int):
                positions.append((idx, word))
    if not positions:
        return ""
    positions.sort(key=lambda pair: pair[0])
    return _clean_html_text(" ".join(w for _, w in positions), max_len=420)


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def _find_child_text(elem: ET.Element, *names: str) -> str:
    targets = set(names)
    for child in elem:
        if _strip_ns(child.tag) in targets:
            text = "".join(child.itertext()).strip()
            if text:
                return text
    return ""


def _parse_rss_or_atom(xml_text: str, source: dict[str, Any], limit: int = 8) -> list[dict[str, Any]]:
    """Parse an RSS 2.0 or Atom XML payload into normalized Pulse item dicts."""
    if not xml_text or not xml_text.strip():
        return []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        log.warning("Pulse XML parse error for %s: %s", source["id"], exc)
        return []

    root_name = _strip_ns(root.tag).lower()
    items: list[dict[str, Any]] = []

    if root_name == "feed":
        entries = [el for el in root if _strip_ns(el.tag).lower() == "entry"]
        for entry in entries[:limit]:
            title = _clean_html_text(_find_child_text(entry, "title"), max_len=200)
            summary = _clean_html_text(
                _find_child_text(entry, "summary", "content"),
                max_len=400,
            )
            link = ""
            for child in entry:
                if _strip_ns(child.tag).lower() == "link":
                    rel = child.attrib.get("rel", "alternate")
                    href = (child.attrib.get("href") or "").strip()
                    if href and (rel == "alternate" or not link):
                        link = href
            if not link:
                link = _find_child_text(entry, "id")
            raw_date = _find_child_text(entry, "published", "updated")
            pub_str, ts = _normalize_date(raw_date)
            author = ""
            for child in entry:
                if _strip_ns(child.tag).lower() == "author":
                    author = _find_child_text(child, "name")
                    if author:
                        break
            if not title:
                continue
            molecules = detect_mentioned_molecules(f"{title} {summary}")
            items.append({
                "id": f"{source['id']}:{hash(link or title) & 0xFFFFFFFF:08x}",
                "source_id": source["id"],
                "source_name": source["name"],
                "category": source["category"],
                "title": title,
                "summary": summary or source["tagline"],
                "url": link or source["homepage"],
                "doi": "",
                "published": pub_str or "Recent",
                "_sort_ts": ts,
                "authors": author or source["name"],
                "mentioned_molecules": molecules,
                "is_curated": False,
            })
        return items

    # RSS 2.0 or RDF
    channel_items: list[ET.Element] = []
    for el in root.iter():
        if _strip_ns(el.tag).lower() == "item":
            channel_items.append(el)

    for item in channel_items[:limit]:
        title = _clean_html_text(_find_child_text(item, "title"), max_len=200)
        summary = _clean_html_text(
            _find_child_text(item, "description", "encoded", "summary"),
            max_len=400,
        )
        link = _find_child_text(item, "link", "guid")
        raw_date = _find_child_text(item, "pubDate", "date", "published", "updated")
        pub_str, ts = _normalize_date(raw_date)
        author = _find_child_text(item, "creator", "author")
        if not title:
            continue
        molecules = detect_mentioned_molecules(f"{title} {summary}")
        items.append({
            "id": f"{source['id']}:{hash(link or title) & 0xFFFFFFFF:08x}",
            "source_id": source["id"],
            "source_name": source["name"],
            "category": source["category"],
            "title": title,
            "summary": summary or source["tagline"],
            "url": link or source["homepage"],
            "doi": "",
            "published": pub_str or "Recent",
            "_sort_ts": ts,
            "authors": _clean_html_text(author, max_len=90) or source["name"],
            "mentioned_molecules": molecules,
            "is_curated": False,
        })
    return items


def _fetch_rss_source(source: dict[str, Any], per_source: int = 8) -> tuple[list[dict[str, Any]], str | None]:
    try:
        resp = requests.get(source["url"], headers=_HEADERS, timeout=8)
        resp.raise_for_status()
        text = resp.content.decode("utf-8", errors="replace")
        items = _parse_rss_or_atom(text, source, limit=per_source)
        return items, None
    except Exception as exc:
        return [], f"{source['name']}: {exc}"


def _fetch_openalex_journal(source: dict[str, Any], per_source: int = 6) -> tuple[list[dict[str, Any]], str | None]:
    issn = source.get("issn", "")
    params = {
        "filter": f"primary_location.source.issn:{issn},type:article",
        "sort": "publication_date:desc",
        "per-page": str(per_source),
        "select": "id,doi,title,publication_date,abstract_inverted_index,authorships,primary_location",
    }
    try:
        resp = requests.get(_OPENALEX_BASE, params=params, headers=_HEADERS, timeout=8)
        resp.raise_for_status()
        data = resp.json()
        results = data.get("results") or []
        items: list[dict[str, Any]] = []
        for work in results[:per_source]:
            title = _clean_html_text(work.get("title") or "", max_len=200)
            if not title:
                continue
            abstract = _reconstruct_openalex_abstract(work.get("abstract_inverted_index"))
            raw_doi = (work.get("doi") or "").strip()
            doi = raw_doi.replace("https://doi.org/", "").replace("http://doi.org/", "")
            landing = ((work.get("primary_location") or {}).get("landing_page_url")) or ""
            url = raw_doi or landing or work.get("id") or source["homepage"]
            pub_str, ts = _normalize_date(work.get("publication_date") or "")
            authorships = work.get("authorships") or []
            author_names = [
                (a.get("author") or {}).get("display_name")
                for a in authorships[:3]
                if isinstance(a, dict)
            ]
            author_str = ", ".join(n for n in author_names if n)
            if len(authorships) > 3 and author_str:
                author_str += " et al."
            molecules = detect_mentioned_molecules(f"{title} {abstract}")
            items.append({
                "id": f"{source['id']}:{doi or hash(title) & 0xFFFFFFFF}",
                "source_id": source["id"],
                "source_name": source["name"],
                "category": source["category"],
                "title": title,
                "summary": abstract or source["tagline"],
                "url": url,
                "doi": doi,
                "published": pub_str or "Recent",
                "_sort_ts": ts,
                "authors": author_str or source["name"],
                "mentioned_molecules": molecules,
                "is_curated": False,
            })
        return items, None
    except Exception as exc:
        return [], f"{source['name']}: {exc}"


def _fetch_single_source(source: dict[str, Any], per_source: int = 6) -> tuple[list[dict[str, Any]], str | None]:
    if source.get("kind") == "rss":
        return _fetch_rss_source(source, per_source=per_source)
    return _fetch_openalex_journal(source, per_source=per_source)


def _filter_items(
    items: list[dict[str, Any]],
    category: str,
    source_id: str,
    query: str,
    limit: int,
) -> list[dict[str, Any]]:
    q = (query or "").strip().lower()
    cat = (category or "all").strip().lower()
    sid = (source_id or "").strip().lower()

    out: list[dict[str, Any]] = []
    for item in items:
        if cat and cat != "all" and item.get("category") != cat:
            continue
        if sid and item.get("source_id") != sid:
            continue
        if q:
            haystack = " ".join([
                item.get("title", ""),
                item.get("summary", ""),
                item.get("source_name", ""),
                item.get("authors", ""),
                " ".join(m.get("name", "") for m in item.get("mentioned_molecules", [])),
            ]).lower()
            if q not in haystack:
                continue
        clean = {k: v for k, v in item.items() if not k.startswith("_")}
        out.append(clean)
        if len(out) >= limit:
            break
    return out


def fetch_chemistry_pulse(
    conn: sqlite3.Connection | None,
    category: str = "all",
    source_id: str = "",
    query: str = "",
    limit: int = 24,
    force: bool = False,
) -> dict[str, Any]:
    """Fetch live Chemistry Pulse articles with SQLite caching and curated offline fallback."""
    cat = (category or "all").strip().lower() or "all"
    sid = (source_id or "").strip().lower()
    limit = max(1, min(int(limit or 24), 60))

    cache_key = f"pulse:all:v1"
    payload: dict[str, Any] | None = None
    cache_hit = False

    if conn is not None and not force:
        cached = load_cache(conn, cache_key, ttl_seconds=_PULSE_CACHE_TTL)
        if isinstance(cached, dict) and cached.get("items"):
            payload = cached
            cache_hit = True

    if payload is None:
        all_items: list[dict[str, Any]] = []
        source_errors: list[str] = []
        sources_succeeded = 0

        with ThreadPoolExecutor(max_workers=min(6, len(PULSE_SOURCES))) as pool:
            futs = {pool.submit(_fetch_single_source, src, 6): src for src in PULSE_SOURCES}
            for fut in as_completed(futs):
                items, err = fut.result()
                if items:
                    all_items.extend(items)
                    sources_succeeded += 1
                elif err:
                    source_errors.append(err)

        # Deduplicate by URL / normalized title and sort newest first
        seen_keys: set[str] = set()
        deduped: list[dict[str, Any]] = []
        for item in sorted(all_items, key=lambda x: x.get("_sort_ts", 0.0), reverse=True):
            key = (item.get("doi") or item.get("url") or item.get("title") or "").strip().lower()
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            deduped.append(item)

        offline_fallback = False
        if not deduped:
            offline_fallback = True
            deduped = list(_OFFLINE_CURATED_PULSE)

        payload = {
            "items": deduped,
            "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "sources_succeeded": sources_succeeded,
            "sources_total": len(PULSE_SOURCES),
            "source_errors": source_errors[:6],
            "offline_fallback": offline_fallback,
        }
        if conn is not None and not offline_fallback:
            save_cache(conn, cache_key, payload)

    filtered = _filter_items(
        payload.get("items") or [],
        category=cat,
        source_id=sid,
        query=query,
        limit=limit,
    )
    if not filtered and payload.get("offline_fallback"):
        # Ensure filtered curated items are never accidentally starved when offline
        filtered = _filter_items(
            _OFFLINE_CURATED_PULSE,
            category=cat,
            source_id=sid,
            query=query,
            limit=limit,
        )

    return {
        "category": cat,
        "source_id": sid,
        "query": query,
        "total_cached": len(payload.get("items") or []),
        "count": len(filtered),
        "items": filtered,
        "sources": PULSE_SOURCES,
        "categories": PULSE_CATEGORIES,
        "fetched_at": payload.get("fetched_at", ""),
        "cache_hit": cache_hit,
        "offline_fallback": bool(payload.get("offline_fallback")),
        "sources_succeeded": payload.get("sources_succeeded", 0),
        "sources_total": payload.get("sources_total", len(PULSE_SOURCES)),
        "source_errors": payload.get("source_errors", []),
    }
