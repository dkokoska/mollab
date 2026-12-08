from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html
import io
import json
from pathlib import Path
import re
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import openpyxl
import requests
from rdkit import DataStructs

from .chem import compute_morgan_and_maccs, morgan_fp_bytes, standardize_smiles
from .db import MOLLAB_DB_PATH, load_cache, save_cache

HRAC_2026_PAGE_URL = "https://hracglobal.com/tools/2026-hrac-global-herbicide-moa-classification"
HRAC_2026_FALLBACK_XLSX_URL = (
    "https://hracglobal.com/getdoc.php?file="
    "HRAC-Global-Herbicide-MoA-Classification-Master-List-WITH-Molecular-Structures_07-08-2026.xlsx&fname="
)
IRAC_ONLINE_URL = "https://irac-online.org/mode-of-action/"

_HEADERS = {"User-Agent": "MolLab/1.0 (Crop Protection Discovery)"}
_MOA_CACHE_LOCK = threading.Lock()
_MOA_INDEX_CACHE: Dict[str, Tuple[str, List[Any], List[Dict[str, Any]]]] = {}

# Curated ChEMBL target hints & Target-Site Resistance (TSR) context by (system, group_code)
CHEMBL_MOA_TARGET_HINTS: Dict[Tuple[str, str], Tuple[str, str]] = {
    ("HRAC", "1"): ("acetyl-CoA carboxylase", "ACCase CT domain Ile1781Leu / Ile2041Asn / Asp2078Gly confer FOP/DIM/DEN resistance."),
    ("HRAC", "2"): ("acetolactate synthase", "Pro197Ser/Thr & Trp574Leu drive broad ALS sulfonylurea/imidazolinone cross-resistance."),
    ("HRAC", "3"): ("tubulin alpha", "Thr239Ile & Met268Thr alpha-tubulin mutations confer dinitroaniline resistance."),
    ("HRAC", "4"): ("TIR1 auxin", "Aux/IAA degron & TIR1 receptor mutations + enhanced 2,4-D ring hydroxylation."),
    ("HRAC", "5"): ("photosystem II D1", "psbA Ser264Gly severely impairs triazine/triazinone binding in D1 Qb niche."),
    ("HRAC", "6"): ("photosystem II", "D1 His215 / Ser264 mutations modulate nitrile/benzothiadiazinone binding."),
    ("HRAC", "9"): ("5-enolpyruvylshikimate-3-phosphate synthase", "EPSPS Thr102Ile + Pro106Ser (TIPS) & EPSPS gene amplification."),
    ("HRAC", "10"): ("glutamine synthetase", "GS2 Ser59Gly & enhanced metabolic N-acetylation/detoxification."),
    ("HRAC", "12"): ("phytoene desaturase", "PDS Arg304Ser/Cys/His point mutations reduce bleaching efficacy."),
    ("HRAC", "13"): ("DOXP synthase", "DXS pocket mutations & CYP450-mediated isoxazolidinone hydroxylation."),
    ("HRAC", "14"): ("protoporphyrinogen oxidase", "Arg98/128 salt-bridge, Delta-Gly210, & Gly399Ala confer Amaranthus PPO resistance."),
    ("HRAC", "15"): ("very long chain fatty acid elongase", "Enhanced GST conjugation & VLCFAE metabolic clearance."),
    ("HRAC", "22"): ("photosystem I", "Vacuolar sequestration & paraquat polyamine-transporter downregulation."),
    ("HRAC", "27"): ("4-hydroxyphenylpyruvate dioxygenase", "Fe(II) triad His226/His308 + Phe381/Phe424 clamp; CYP81A metabolism is primary risk."),
    ("HRAC", "28"): ("dihydroorotate dehydrogenase", "Low documented field TSR; novel pyrimidine plant-selective DHODH inhibitor."),
    ("HRAC", "32"): ("solanesyl diphosphate synthase", "Plastoquinone/solanesyl diphosphate pathway; rare documented field TSR."),
    ("FRAC", "1"): ("beta-tubulin", "E198A/K & F200Y beta-tubulin mutations confer high MBC benzimidazole resistance."),
    ("FRAC", "2"): ("osmosensing histidine kinase", "I365N/S in Bos1/Os1 histidine kinase causes dicarboximide resistance."),
    ("FRAC", "3"): ("sterol 14-alpha demethylase CYP51", "CYP51 Y136F/Y137F, I381V, & promoter inserts drive gradual DMI shifting."),
    ("FRAC", "4"): ("RNA polymerase I", "Rapid single-gene resistance in oomycetes (metalaxyl / phenylamides)."),
    ("FRAC", "7"): ("succinate dehydrogenase", "SdhB H272Y/R, SdhC H152R, SdhD mutations drive SDHI cross-resistance."),
    ("FRAC", "9"): ("methionine biosynthesis", "Anilinopyrimidine resistance linked to mitochondrial Mdl1 / Cgl1 alleles."),
    ("FRAC", "11"): ("cytochrome bc1 Qo", "Cytochrome b G143A causes sudden complete loss of QoI strobilurin activity."),
    ("FRAC", "21"): ("cytochrome bc1 Qi", "Qi site cytochrome b L198F/G37V mutations confer selective QiI resistance."),
    ("FRAC", "40"): ("cellulose synthase CesA3", "CesA3 G1105S/V confers CAA resistance in downy mildews / Phytophthora."),
    ("FRAC", "49"): ("oxysterol binding protein", "OSBP binding-pocket mutations (G770V/N837I) reduce oxathiapiprolin potency."),
    ("IRAC", "1A"): ("acetylcholinesterase", "Ace1 G119S & F290V active-site substitutions drive carbamate TSR."),
    ("IRAC", "1B"): ("acetylcholinesterase", "Ace1 G119S & elevated carboxylesterase sequestration drive OP resistance."),
    ("IRAC", "2B"): ("GABA-gated chloride channel", "Rdl A301S/G M2 pore mutation confers cyclodiene/fiprole cross-resistance."),
    ("IRAC", "3A"): ("voltage-gated sodium channel", "kdr L1014F & super-kdr M918T in VGSC domain II cause pyrethroid resistance."),
    ("IRAC", "4A"): ("nicotinic acetylcholine receptor", "nAChR R81T loop D mutation & CYP6ER1/CYP6CM1 overexpression in sucking pests."),
    ("IRAC", "5"): ("nicotinic acetylcholine receptor", "nAChR alpha6 G275E allosteric pocket mutation affects spinosyn binding."),
    ("IRAC", "6"): ("glutamate-gated chloride channel", "GluCl G323D & P-gp efflux modulate avermectin/milbemycin resistance."),
    ("IRAC", "15"): ("chitin synthase 1", "CHS1 I1042M/L mutation confers benzoylurea IGR resistance."),
    ("IRAC", "22A"): ("voltage-gated sodium channel", "VGSC F1845Y / V1848I mutations affect oxadiazine Na+ channel blockers."),
    ("IRAC", "28"): ("ryanodine receptor", "RyR G4946E & I4790M C-terminal pore mutations confer diamide resistance."),
}

# Tuple: (group_code, moa_label, chemical_class, resistance_risk, [active_names...])
FRAC_2026_CATALOG: List[Tuple[str, str, str, str, List[str]]] = [
    ("1", "B1: Beta-tubulin assembly in mitosis", "Benzimidazoles & Thiophanates (MBC)", "High", [
        "benomyl", "carbendazim", "fuberidazole", "thiabendazole", "thiophanate", "thiophanate-methyl",
    ]),
    ("2", "E3: MAP/histidine-kinase in osmotic signal transduction", "Dicarboximides", "Medium-High", [
        "chlozolinate", "dimethachlone", "iprodione", "procymidone", "vinclozolin",
    ]),
    ("3", "G1: C14-demethylase in sterol biosynthesis (erg11/cyp51)", "DMI Triazoles / Imidazoles / Pyrimidines", "Medium", [
        "azaconazole", "bitertanol", "bromuconazole", "cyproconazole", "difenoconazole", "diniconazole",
        "epoxiconazole", "etaconazole", "fenbuconazole", "fluquinconazole", "flusilazole", "flutriafol",
        "hexaconazole", "imazalil", "imibenconazole", "ipconazole", "mefentrifluconazole", "metconazole",
        "myclobutanil", "oxpoconazole", "penconazole", "prochloraz", "propiconazole", "prothioconazole",
        "simeconazole", "tebuconazole", "tetraconazole", "triadimefon", "triadimenol", "triflumizole",
        "triticonazole", "fenarimol", "nuarimol", "pyrifenox", "triforine",
    ]),
    ("4", "A1: RNA polymerase I", "Phenylamides (PA)", "High", [
        "benalaxyl", "benalaxyl-M", "furalaxyl", "metalaxyl", "metalaxyl-M", "oxadixyl", "ofurace",
    ]),
    ("5", "G2: Delta14-reductase & delta8->delta7-isomerase", "Morpholines / Piperidines / Spiroketalamines", "Low-Medium", [
        "aldimorph", "dodemorph", "fenpropimorph", "tridemorph", "fenpropidin", "piperalin", "spiroxamine",
    ]),
    ("7", "C2: Complex II: succinate dehydrogenase (SDHI)", "Pyridine/Pyrazole/Thiophene Carboxamides", "Medium-High", [
        "benodanil", "benzovindiflupyr", "bixafen", "boscalid", "carboxin", "cyclobutrifluram",
        "fenfuram", "fluindapyr", "fluopyram", "flutolanil", "fluxapyroxad", "furametpyr",
        "inpyrfluxam", "isofetamid", "isoflucypram", "isopyrazam", "mepronil", "oxycarboxin",
        "penflufen", "penthiopyrad", "pydiflumetofen", "pyraziflumid", "sedaxane", "thifluzamide",
    ]),
    ("9", "D1: Methionine biosynthesis (CGS gene)", "Anilinopyrimidines (AP)", "Medium", [
        "cyprodinil", "mepanipyrim", "pyrimethanil",
    ]),
    ("11", "C3: Complex III: cytochrome bc1 (ubiquinol oxidase) Qo site", "QoI Strobilurins & Oxazolidinediones", "High", [
        "azoxystrobin", "coumoxystrobin", "dimoxystrobin", "enoxastrobin", "famoxadone", "fenamidone",
        "fenaminstrobin", "flufenoxystrobin", "fluoxastrobin", "kresoxim-methyl", "mandestrobin",
        "metominostrobin", "metyltetraprole", "orysastrobin", "picoxystrobin", "pyraclostrobin",
        "pyrametostrobin", "pyraoxystrobin", "pyribencarb", "triclopyricarb", "trifloxystrobin",
    ]),
    ("12", "E2: MAP/histidine-kinase in osmotic signal transduction", "Phenylpyrroles (PP)", "Low-Medium", [
        "fenpiclonil", "fludioxonil",
    ]),
    ("13", "E1: Signal transduction (azanaftalenes)", "Azanaphthalenes", "Medium", [
        "proquinazid", "quinoxyfen",
    ]),
    ("14", "F3: Cell peroxidation / Lipid peroxidation", "Aromatic Hydrocarbons & Heteroaromatics", "Low-Medium", [
        "biphenyl", "chloroneb", "dicloran", "etridiazole", "quintozene", "tecnazene", "tolclofos-methyl",
    ]),
    ("17", "G3: 3-keto reductase, C4-demethylation (erg27)", "Hydroxyanilides & Amino-pyrazolinones (KRI)", "Low-Medium", [
        "fenhexamid", "fenpyrazamine",
    ]),
    ("19", "H4: Chitin synthase", "Polyoxins", "Medium", ["polyoxin"]),
    ("21", "C4: Complex III: cytochrome bc1 (ubiquinone reductase) Qi site", "QiI Fungicides", "Medium-High", [
        "amisulbrom", "cyazofamid", "fenpicoxamid", "florylpicoxamid", "metarylpicoxamid",
    ]),
    ("22", "B3: Beta-tubulin assembly in mitosis", "Benzamides / Thiazole Carboxamides", "Low-Medium", [
        "ethaboxam", "zoxamide",
    ]),
    ("27", "U: Unknown mode of action", "Cyanoacetamide-oximes", "Low-Medium", ["cymoxanil"]),
    ("28", "F4: Cell membrane permeability, fatty acids", "Carbamates", "Low-Medium", ["iodocarb", "propamocarb", "prothiocarb"]),
    ("29", "C5: Uncouplers of oxidative phosphorylation", "Dinitrophenyl crotonates & Pyridinamines", "Low", [
        "binapacryl", "dinocap", "fluazinam", "meptyldinocap",
    ]),
    ("33", "P07: Host plant defence / Phosphonates", "Phosphonates", "Low", ["fosetyl-Al", "phosphorous acid"]),
    ("40", "H5: Cellulose synthase", "Carboxylic Acid Amides (CAA)", "Low-Medium", [
        "benthiavalicarb", "dimethomorph", "flumorph", "iprovalicarb", "mandipropamid", "pyrimorph", "valifenalate",
    ]),
    ("43", "B5: Delocalisation of spectrin-like proteins", "Benzamides (Picolinamide/Pyridinylmethyl)", "Medium", ["fluopicolide", "fluopimomide"]),
    ("45", "C8: Complex III: Qo site stigmatellin binding sub-site", "Triazolo-pyrimidylamine (QoSI)", "Medium-High", ["ametoctradin"]),
    ("49", "F9: Lipid homeostasis & transfer (OSBPI)", "Piperidinyl thiazole isoxazolines", "Medium-High", ["fluoxapiprolin", "oxathiapiprolin"]),
    ("50", "B6: Actin/myosin/fimbrin function", "Aryl-phenyl-ketones", "Medium", ["metrafenone", "pyriofenone"]),
    ("51", "F8: Ergosterol binding / disruption", "Polyene macrolides", "Low", ["natamycin"]),
    ("52", "C7: DHODH (Pyrimidine biosynthesis)", "Phenyl-pyridinamines / DHODH Inhibitors", "Medium", ["ipflufenoquin", "quinofumelin"]),
    ("M03", "M03: Multi-site contact activity", "Dithiocarbamates", "Low", [
        "ferbam", "mancozeb", "maneb", "metiram", "propineb", "thiram", "zineb", "ziram",
    ]),
    ("M04", "M04: Multi-site contact activity", "Phthalimides", "Low", ["captafol", "captan", "folpet"]),
    ("M05", "M05: Multi-site contact activity", "Chloronitriles", "Low", ["chlorothalonil"]),
    ("M07", "M07: Multi-site contact activity", "Guanidines", "Low-Medium", ["dodine", "guazatine", "iminoctadine"]),
    ("P01", "P01: Salicylate-related host plant defence induction", "Benzothiadiazoles (BTH)", "Low", ["acibenzolar-S-methyl"]),
    ("P03", "P03: Host plant defence induction", "Benzisothiazoles", "Low", ["isotianil", "probenazole", "tiadinil"]),
]

_HRAC_HIGH_RISK_GROUPS = {"1", "2", "5", "9", "14", "22"}
_HRAC_MED_RISK_GROUPS = {"3", "4", "6", "7", "10", "15", "27"}

_IRAC_HIGH_RISK_PREFIXES = ("1", "2", "3", "4", "5", "6", "15", "28")


def _resolve_db_key(conn: sqlite3.Connection) -> str:
    try:
        rows = conn.execute("PRAGMA database_list").fetchall()
        for r in rows:
            if len(r) >= 3 and r[1] == "main":
                p = str(r[2] or "").strip()
                return str(Path(p).resolve()) if p and p != ":memory:" else ":memory:"
    except Exception:
        pass
    return str(MOLLAB_DB_PATH.resolve())


def _invalidate_moa_cache(db_key: str) -> None:
    with _MOA_CACHE_LOCK:
        _MOA_INDEX_CACHE.pop(db_key, None)


def _norm_name(val: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(val or "").lower())


def _hrac_risk(group_code: str) -> str:
    base = re.sub(r"[^0-9]", "", str(group_code or ""))
    if base in _HRAC_HIGH_RISK_GROUPS:
        return "High"
    if base in _HRAC_MED_RISK_GROUPS:
        return "Medium"
    return "Low"


def _irac_risk(group_code: str) -> str:
    g = str(group_code or "").upper()
    if any(g.startswith(p) and (len(g) == len(p) or not g[len(p)].isdigit()) for p in _IRAC_HIGH_RISK_PREFIXES):
        return "High"
    return "Medium"


def _fetch_hrac_2026_rows(xlsx_bytes: Optional[bytes] = None) -> List[Dict[str, str]]:
    if xlsx_bytes is None:
        xlsx_url = HRAC_2026_FALLBACK_XLSX_URL
        try:
            r_page = requests.get(HRAC_2026_PAGE_URL, headers=_HEADERS, timeout=20)
            if r_page.status_code == 200:
                m = re.search(
                    r'href="\s*(/getdoc\.php\?file=[^"]*WITH[^"]*\.xlsx[^"]*)"',
                    r_page.text,
                    re.I,
                )
                if m:
                    xlsx_url = "https://hracglobal.com" + m.group(1).strip().replace("&amp;", "&")
        except Exception:
            pass
        rx = requests.get(xlsx_url, headers=_HEADERS, timeout=30)
        if rx.status_code != 200 or rx.content[:2] != b"PK":
            raise ValueError(f"Failed to download HRAC Global Master List Excel (HTTP {rx.status_code}).")
        xlsx_bytes = rx.content

    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes), read_only=True, data_only=True)
    out: List[Dict[str, str]] = []
    seen: set[Tuple[str, str]] = set()
    try:
        for sname in wb.sheetnames:
            ws = wb[sname]
            it = ws.iter_rows(values_only=True)
            header = next(it, None)
            if not header:
                continue
            cols = [str(c or "").strip().lower() for c in header]
            if "active" not in cols or "hrac" not in cols:
                continue
            idx_act = cols.index("active")
            idx_hrac = cols.index("hrac")
            idx_moa = cols.index("mode of action") if "mode of action" in cols else -1
            idx_cls = cols.index("chemical class") if "chemical class" in cols else -1
            idx_iupac = cols.index("iupac") if "iupac" in cols else -1

            for row in it:
                if not row or len(row) <= max(idx_act, idx_hrac):
                    continue
                act = str(row[idx_act] or "").strip()
                grp = str(row[idx_hrac] or "").strip()
                if not act or not grp:
                    continue
                key = (grp, act.lower())
                if key in seen:
                    continue
                seen.add(key)
                out.append(
                    {
                        "system": "HRAC",
                        "group_code": grp,
                        "moa_label": str(row[idx_moa] or "").strip() if idx_moa >= 0 and idx_moa < len(row) else "",
                        "chemical_class": str(row[idx_cls] or "").strip() if idx_cls >= 0 and idx_cls < len(row) else "",
                        "active_name": act,
                        "iupac_name": str(row[idx_iupac] or "").strip() if idx_iupac >= 0 and idx_iupac < len(row) else "",
                        "resistance_risk": _hrac_risk(grp),
                        "source": "HRAC Global 2026 Master List",
                    }
                )
    finally:
        wb.close()
    return out


def _fetch_irac_rows(html_text: Optional[str] = None) -> List[Dict[str, str]]:
    if html_text is None:
        r = requests.get(IRAC_ONLINE_URL, headers=_HEADERS, timeout=25)
        if r.status_code != 200:
            raise ValueError(f"Failed to fetch IRAC Mode of Action catalog (HTTP {r.status_code}).")
        html_text = r.text

    pattern = re.compile(
        r'id="irac-moa-group-([^"]+)"\s+data-moa-active="([^"]+)"\s+data-search="([^"]+)"',
        re.IGNORECASE,
    )
    out: List[Dict[str, str]] = []
    seen: set[Tuple[str, str]] = set()
    for slug, _active_slug, data_search in pattern.findall(html_text):
        raw_search = html.unescape(data_search).strip()
        # Extract code from slug e.g. insecticides-1-class-a-active-aldicarb -> 1A, insecticides-4-class-a -> 4A, insecticides-28 -> 28
        m_grp = re.search(r"insecticides-(\d+)(?:-class-([a-z0-9]+))?-active-(.+)$", slug, re.I)
        if m_grp:
            num = m_grp.group(1)
            sub = (m_grp.group(2) or "").upper()
            grp = f"{num}{sub}"
        else:
            m_alt = re.search(r"\b(\d{1,2}\s?[A-Z]?|UN[A-Z]*)\b", raw_search)
            grp = re.sub(r"\s+", "", m_alt.group(1).upper()) if m_alt else "UN"

        # Parse Active name, MoA label, Chemical class from data-search
        # Example: "Aldicarb aldicarb 1 A 1A Acetylcholinesterase (AChE) inhibitors Carbamates"
        act_name = ""
        moa_label = ""
        chem_class = ""
        m_parts = re.match(
            r"^(.+?)\s+[a-z0-9\-']+\s+\d{1,2}(?:\s+[A-Z0-9]+)?\s+\d{1,2}[A-Z0-9]*\s+(.+)$",
            raw_search,
        )
        if m_parts:
            act_name = m_parts.group(1).strip()
            moa_tail = m_parts.group(2).strip()
            moa_label = moa_tail[:110]
        else:
            tokens = raw_search.split()
            act_name = tokens[0] if tokens else _active_slug
            moa_label = raw_search[:110]

        if not act_name:
            continue
        key = (grp, act_name.lower())
        if key in seen:
            continue
        seen.add(key)
        out.append(
            {
                "system": "IRAC",
                "group_code": grp,
                "moa_label": moa_label,
                "chemical_class": chem_class,
                "active_name": act_name,
                "iupac_name": "",
                "resistance_risk": _irac_risk(grp),
                "source": "IRAC Online MoA Classification",
            }
        )
    return out


def _build_frac_rows() -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for grp, moa_lbl, chem_cls, risk, actives in FRAC_2026_CATALOG:
        for act in actives:
            out.append(
                {
                    "system": "FRAC",
                    "group_code": grp,
                    "moa_label": moa_lbl,
                    "chemical_class": chem_cls,
                    "active_name": act,
                    "iupac_name": "",
                    "resistance_risk": risk,
                    "source": "FRAC Code List 2026",
                }
            )
    return out


def _lookup_pubchem_smiles_by_name(name: str) -> str:
    clean = re.sub(r"\s*\([^)]*\)", "", (name or "").strip())
    if not clean or len(clean) < 2:
        return ""
    url = (
        f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{quote(clean)}"
        "/property/ConnectivitySMILES,CanonicalSMILES,IsomericSMILES/JSON"
    )
    try:
        r = requests.get(url, headers=_HEADERS, timeout=10)
        if r.status_code == 200:
            props = (r.json() or {}).get("PropertyTable", {}).get("Properties") or []
            if props:
                p = props[0]
                return str(
                    p.get("IsomericSMILES")
                    or p.get("CanonicalSMILES")
                    or p.get("ConnectivitySMILES")
                    or ""
                ).strip()
    except Exception:
        pass
    return ""


def _resolve_moa_smiles_map(
    conn: sqlite3.Connection,
    entries: List[Dict[str, str]],
    resolve_pubchem: bool = True,
) -> Dict[str, Tuple[str, str, bytes]]:
    """Resolve active_name -> (canonical_smiles, inchikey, morgan_fp_bytes) via local SQLite first, then PubChem."""
    local_raw: Dict[str, str] = {}
    for sql in (
        "SELECT substance_name AS nm, canonical_smiles AS smi FROM mollab_efsa_hazards WHERE canonical_smiles != ''",
        "SELECT name AS nm, canonical_smiles AS smi FROM mollab_apistox WHERE canonical_smiles != ''",
        "SELECT chemical_name AS nm, canonical_smiles AS smi FROM mollab_ecotox WHERE canonical_smiles != ''",
        "SELECT name AS nm, canonical_smiles AS smi FROM mollab_compounds WHERE canonical_smiles != ''",
    ):
        try:
            for r in conn.execute(sql).fetchall():
                nk = _norm_name(r["nm"])
                if nk and nk not in local_raw:
                    local_raw[nk] = r["smi"]
        except sqlite3.Error:
            continue

    resolved: Dict[str, Tuple[str, str, bytes]] = {}
    to_fetch: Dict[str, str] = {}

    for ent in entries:
        nm = ent["active_name"]
        nk = _norm_name(nm)
        if not nk or nk in resolved:
            continue
        smi_candidate = local_raw.get(nk)
        if not smi_candidate:
            cached = load_cache(conn, f"moa_smi:{nk}", ttl_seconds=0)
            if isinstance(cached, dict):
                smi_candidate = str(cached.get("smiles") or "")
        if smi_candidate:
            try:
                mol, canon, ik, _ = standardize_smiles(smi_candidate)
                resolved[nk] = (canon, ik, morgan_fp_bytes(mol))
                continue
            except Exception:
                pass
        if resolve_pubchem and nk not in to_fetch and cached_miss_not_recorded(conn, nk):
            to_fetch[nk] = nm

    if resolve_pubchem and to_fetch:
        def _worker(item: Tuple[str, str]) -> Tuple[str, str]:
            k, orig_name = item
            return k, _lookup_pubchem_smiles_by_name(orig_name)

        items = list(to_fetch.items())
        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = [ex.submit(_worker, it) for it in items]
            for fut in as_completed(futs):
                nk, raw_smi = fut.result()
                if raw_smi:
                    try:
                        mol, canon, ik, _ = standardize_smiles(raw_smi)
                        resolved[nk] = (canon, ik, morgan_fp_bytes(mol))
                        save_cache(conn, f"moa_smi:{nk}", {"smiles": canon})
                    except Exception:
                        save_cache(conn, f"moa_smi:{nk}", {"smiles": ""})
                else:
                    save_cache(conn, f"moa_smi:{nk}", {"smiles": ""})

    return resolved


def cached_miss_not_recorded(conn: sqlite3.Connection, nk: str) -> bool:
    cached = load_cache(conn, f"moa_smi:{nk}", ttl_seconds=0)
    return not isinstance(cached, dict)


def sync_agro_moa_dataset(
    conn: sqlite3.Connection,
    *,
    resolve_pubchem: bool = True,
    hrac_xlsx_bytes: Optional[bytes] = None,
    irac_html: Optional[str] = None,
) -> Dict[str, Any]:
    """Ingest HRAC 2026 + IRAC Online + FRAC 2026 Mode of Action catalogs into mollab_agro_moa."""
    hrac_rows = _fetch_hrac_2026_rows(xlsx_bytes=hrac_xlsx_bytes)
    irac_rows = _fetch_irac_rows(html_text=irac_html)
    frac_rows = _build_frac_rows()
    all_rows = hrac_rows + irac_rows + frac_rows

    smi_map = _resolve_moa_smiles_map(conn, all_rows, resolve_pubchem=resolve_pubchem)

    db_records: List[Tuple[Any, ...]] = []
    linked_count = 0
    for ent in all_rows:
        nk = _norm_name(ent["active_name"])
        hit = smi_map.get(nk)
        canon = hit[0] if hit else ""
        ik = hit[1] if hit else ""
        fp_b = hit[2] if hit else None
        if canon:
            linked_count += 1
        db_records.append(
            (
                ent["system"],
                ent["group_code"],
                ent["moa_label"],
                ent["chemical_class"],
                ent["active_name"],
                ent["iupac_name"],
                ent["resistance_risk"],
                canon,
                ik,
                ent["source"],
                fp_b,
            )
        )

    conn.execute("DELETE FROM mollab_agro_moa")
    conn.executemany(
        """
        INSERT INTO mollab_agro_moa (
            system, group_code, moa_label, chemical_class, active_name,
            iupac_name, resistance_risk, canonical_smiles, inchikey, source, morgan_fp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        db_records,
    )

    now = datetime.now(timezone.utc).isoformat()
    meta = {
        "hrac_count": len(hrac_rows),
        "irac_count": len(irac_rows),
        "frac_count": len(frac_rows),
        "structure_linked_count": linked_count,
        "source_url": HRAC_2026_PAGE_URL,
    }
    conn.execute(
        """
        INSERT INTO mollab_dataset_syncs (dataset_key, label, status, row_count, metadata_json, synced_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(dataset_key) DO UPDATE SET
            label = excluded.label,
            status = excluded.status,
            row_count = excluded.row_count,
            metadata_json = excluded.metadata_json,
            synced_at = excluded.synced_at
        """,
        (
            "agro_moa",
            "HRAC / FRAC / IRAC Mode of Action Catalog",
            "ready",
            len(db_records),
            json.dumps(meta),
            now,
        ),
    )
    conn.commit()
    _invalidate_moa_cache(_resolve_db_key(conn))
    return {
        "row_count": len(db_records),
        **meta,
    }


def _load_moa_index(conn: sqlite3.Connection) -> Tuple[List[Any], List[Dict[str, Any]]]:
    db_key = _resolve_db_key(conn)
    row_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_agro_moa WHERE morgan_fp IS NOT NULL").fetchone()[0])
    sync_r = conn.execute(
        "SELECT synced_at FROM mollab_dataset_syncs WHERE dataset_key = 'agro_moa'"
    ).fetchone()
    sig = f"{row_cnt}:{sync_r['synced_at'] if sync_r else ''}"

    with _MOA_CACHE_LOCK:
        cached = _MOA_INDEX_CACHE.get(db_key)
        if cached is not None and cached[0] == sig:
            return cached[1], cached[2]

    fps: List[Any] = []
    meta: List[Dict[str, Any]] = []
    for r in conn.execute(
        """
        SELECT system, group_code, moa_label, chemical_class, active_name,
               resistance_risk, canonical_smiles, inchikey, source, morgan_fp
        FROM mollab_agro_moa
        WHERE morgan_fp IS NOT NULL AND canonical_smiles != ''
        """
    ).fetchall():
        try:
            fp = DataStructs.CreateFromBitString(r["morgan_fp"].decode("ascii"))
        except Exception:
            continue
        fps.append(fp)
        meta.append(
            {
                "system": r["system"],
                "group_code": r["group_code"],
                "code_display": f"{r['system']} {r['group_code']}",
                "moa_label": r["moa_label"],
                "chemical_class": r["chemical_class"],
                "active_name": r["active_name"],
                "resistance_risk": r["resistance_risk"],
                "canonical_smiles": r["canonical_smiles"],
                "inchikey": r["inchikey"],
                "source": r["source"],
            }
        )

    with _MOA_CACHE_LOCK:
        _MOA_INDEX_CACHE[db_key] = (sig, fps, meta)
    return fps, meta


def _group_sort_key(system: str, group_code: str) -> Tuple[int, int, str]:
    sys_ord = {"HRAC": 0, "FRAC": 1, "IRAC": 2}.get(system, 3)
    m = re.match(r"^(\d+)", str(group_code or ""))
    num = int(m.group(1)) if m else 999
    return (sys_ord, num, str(group_code or ""))


def list_moa_groups(conn: sqlite3.Connection, system: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = """
        SELECT system, group_code, moa_label, resistance_risk, active_name, canonical_smiles
        FROM mollab_agro_moa
    """
    args: List[Any] = []
    if system and system.strip().upper() in ("HRAC", "FRAC", "IRAC"):
        sql += " WHERE system = ?"
        args.append(system.strip().upper())

    buckets: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for r in conn.execute(sql, args).fetchall():
        key = (r["system"], r["group_code"])
        blk = buckets.get(key)
        if blk is None:
            hint = CHEMBL_MOA_TARGET_HINTS.get(key)
            blk = {
                "system": r["system"],
                "group_code": r["group_code"],
                "code_display": f"{r['system']} {r['group_code']}",
                "moa_label": r["moa_label"] or "",
                "resistance_risk": r["resistance_risk"] or "",
                "active_count": 0,
                "linked_count": 0,
                "chembl_query": hint[0] if hint else (r["moa_label"][:45] if r["moa_label"] else f"{r['system']} {r['group_code']}"),
                "tsr_note": hint[1] if hint else "",
                "sample_actives": [],
            }
            buckets[key] = blk
        if len(r["moa_label"] or "") > len(blk["moa_label"]):
            blk["moa_label"] = r["moa_label"]
        blk["active_count"] += 1
        if r["canonical_smiles"]:
            blk["linked_count"] += 1
            if len(blk["sample_actives"]) < 8:
                blk["sample_actives"].append(
                    {"name": r["active_name"], "canonical_smiles": r["canonical_smiles"]}
                )

    items = list(buckets.values())
    items.sort(key=lambda x: _group_sort_key(x["system"], x["group_code"]))
    return items


def parse_moa_code_spec(code_spec: str) -> Optional[Tuple[str, str]]:
    clean = (code_spec or "").strip()
    if not clean:
        return None
    m = re.match(r"^(HRAC|FRAC|IRAC)\s*[:\-\s]\s*([A-Za-z0-9\-]+)$", clean, re.IGNORECASE)
    if not m:
        return None
    return m.group(1).upper(), m.group(2)


def get_moa_group_smiles(conn: sqlite3.Connection, code_spec: str, limit: int = 8) -> List[str]:
    parsed = parse_moa_code_spec(code_spec)
    if not parsed:
        return []
    sys_name, grp = parsed
    rows = conn.execute(
        """
        SELECT DISTINCT canonical_smiles
        FROM mollab_agro_moa
        WHERE system = ? AND UPPER(group_code) = UPPER(?) AND canonical_smiles != ''
        LIMIT ?
        """,
        (sys_name, grp, max(1, min(30, int(limit)))),
    ).fetchall()
    return [r["canonical_smiles"] for r in rows if r["canonical_smiles"]]


def _moa_row_to_out(m: Dict[str, Any], sim: float) -> Dict[str, Any]:
    return {
        "system": m["system"],
        "group_code": m["group_code"],
        "code_display": m["code_display"],
        "moa_label": m["moa_label"],
        "chemical_class": m["chemical_class"],
        "active_name": m["active_name"],
        "resistance_risk": m["resistance_risk"],
        "canonical_smiles": m["canonical_smiles"],
        "tanimoto": round(float(sim), 3),
        "source": m["source"],
    }


def predict_moa_for_smiles(conn: sqlite3.Connection, smiles: str, top_k: int = 5) -> Dict[str, Any]:
    mol, canon, ik, _ = standardize_smiles(smiles)
    q_fp, _ = compute_morgan_and_maccs(mol)

    total_actives = int(conn.execute("SELECT COUNT(*) FROM mollab_agro_moa").fetchone()[0])
    moa_fps, moa_meta = _load_moa_index(conn)

    if total_actives == 0:
        return {
            "dataset_synced": False,
            "total_actives": 0,
            "structure_linked_count": 0,
            "exact_match": None,
            "predicted_code": None,
            "predicted_moa_label": None,
            "predicted_chemical_class": None,
            "resistance_risk": None,
            "nearest_active": None,
            "nearest_tanimoto": None,
            "novel_moa_candidate": False,
            "neighbors": [],
        }

    exact: Optional[Dict[str, Any]] = None
    neighbors: List[Dict[str, Any]] = []
    best_sim = 0.0
    best_meta: Optional[Dict[str, Any]] = None

    if moa_fps:
        sims = DataStructs.BulkTanimotoSimilarity(q_fp, moa_fps)
        scored: List[Tuple[float, Dict[str, Any]]] = []
        for idx, sim in enumerate(sims):
            fsim = float(sim)
            m = moa_meta[idx]
            if (m["canonical_smiles"] == canon or m["inchikey"] == ik) and exact is None:
                exact = m
            else:
                scored.append((fsim, m))
            if fsim > best_sim:
                best_sim = fsim
                best_meta = m
        scored.sort(key=lambda x: x[0], reverse=True)
        for fsim, m in scored[:top_k]:
            if fsim >= 0.20:
                neighbors.append(_moa_row_to_out(m, fsim))

    top_ref = exact or (best_meta if best_sim >= 0.35 else None)
    novel = exact is None and best_sim < 0.35
    return {
        "dataset_synced": True,
        "total_actives": total_actives,
        "structure_linked_count": len(moa_fps),
        "exact_match": _moa_row_to_out(exact, 1.0) if exact else None,
        "predicted_code": top_ref["code_display"] if top_ref else "Novel / Unclassified MoA",
        "predicted_moa_label": top_ref["moa_label"] if top_ref else "Low Tanimoto (<35%) to indexed HRAC/FRAC/IRAC actives",
        "predicted_chemical_class": top_ref["chemical_class"] if top_ref else None,
        "resistance_risk": top_ref["resistance_risk"] if top_ref else None,
        "nearest_active": (exact or best_meta)["active_name"] if (exact or best_meta) else None,
        "nearest_tanimoto": 1.0 if exact else round(best_sim, 3),
        "novel_moa_candidate": novel,
        "neighbors": neighbors,
    }


def predict_moa_batch(conn: sqlite3.Connection, smiles_list: List[str]) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    if not smiles_list:
        return out
    moa_fps, moa_meta = _load_moa_index(conn)
    if not moa_fps:
        return out

    for raw in smiles_list:
        try:
            mol, canon, ik, _ = standardize_smiles(raw)
        except Exception:
            continue
        if canon in out:
            continue
        q_fp, _ = compute_morgan_and_maccs(mol)
        sims = DataStructs.BulkTanimotoSimilarity(q_fp, moa_fps)
        exact = None
        best_sim = 0.0
        best_m: Optional[Dict[str, Any]] = None
        for idx, sim in enumerate(sims):
            fsim = float(sim)
            m = moa_meta[idx]
            if (m["canonical_smiles"] == canon or m["inchikey"] == ik) and exact is None:
                exact = m
            if fsim > best_sim:
                best_sim = fsim
                best_m = m
        ref = exact or (best_m if best_sim >= 0.35 else None)
        novel = exact is None and best_sim < 0.35
        out[canon] = {
            "moa_code": ref["code_display"] if ref else None,
            "moa_label": ref["moa_label"] if ref else None,
            "moa_nearest_active": (exact or best_m)["active_name"] if (exact or best_m) else None,
            "moa_similarity": 1.0 if exact else round(best_sim, 3),
            "moa_resistance_risk": ref["resistance_risk"] if ref else None,
            "novel_moa_flag": novel,
        }
    return out
