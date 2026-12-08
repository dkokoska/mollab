from datetime import datetime, timezone
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import FilterCatalog

from .agro import normalize_domain_profile
from .chem import render_svg, standardize_smiles

ALERT_SUITES_META: List[Dict[str, str]] = [
    {"id": "pains", "label": "PAINS (Pan-Assay Interference)", "default": "true"},
    {"id": "brenk", "label": "Brenk Unwanted Functionalities", "default": "true"},
    {"id": "ich_m7", "label": "ICH M7 Genotoxicity / Mutagenicity", "default": "true"},
    {"id": "reactive_dili", "label": "Reactive Metabolite / DILI Toxicophores", "default": "true"},
    {"id": "agro_ecotox", "label": "Agro / PFAS / Persistent Ecotox", "default": "true"},
    {"id": "custom", "label": "Custom User SMARTS Rules", "default": "true"},
    {"id": "nih", "label": "NIH MLSMR Assay Filters (Strict)", "default": "false"},
    {"id": "chembl", "label": "ChEMBL Pharma MedChem Filters (Glaxo/Dundee/BMS)", "default": "false"},
]

DEFAULT_ALERT_SUITES = ("pains", "brenk", "ich_m7", "reactive_dili", "agro_ecotox", "custom")

_SEVERITY_RANK = {"high": 0, "medium": 1, "info": 2}
_SEVERITY_RGB: Dict[str, Tuple[float, float, float]] = {
    "high": (0.94, 0.27, 0.35),
    "medium": (0.96, 0.62, 0.04),
    "info": (0.66, 0.45, 0.96),
}


def _build_catalog(*enum_vals: Any) -> FilterCatalog.FilterCatalog:
    params = FilterCatalog.FilterCatalogParams()
    for val in enum_vals:
        params.AddCatalog(val)
    return FilterCatalog.FilterCatalog(params)


_CATALOGS = {
    "pains": ("PAINS", "info", "Assay Interference", "Avoid pan-assay interference cores or confirm orthogonal biophysical binding (SPR/ITC).", _build_catalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)),
    "brenk": ("Brenk", "medium", "MedChem / Reactive", "Replace reactive or metabolically unstable functional group with an inert bioisostere.", _build_catalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.BRENK)),
    "nih": ("NIH", "info", "Assay Interference", "Evaluate for redox cycling, covalent reactivity, or assay readout quenching.", _build_catalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.NIH)),
    "chembl": (
        "ChEMBL",
        "medium",
        "Pharma MedChem",
        "Check Glaxo/Dundee/BMS medicinal chemistry liabilities and replace exposed reactive/promiscuous motif.",
        _build_catalog(
            FilterCatalog.FilterCatalogParams.FilterCatalogs.CHEMBL_Glaxo,
            FilterCatalog.FilterCatalogParams.FilterCatalogs.CHEMBL_Dundee,
            FilterCatalog.FilterCatalogParams.FilterCatalogs.CHEMBL_BMS,
        ),
    ),
}

_RAW_SMARTS_SUITES: Dict[str, List[Tuple[str, str, str, str, str]]] = {
    "ich_m7": [
        ("ICH M7", "Aromatic Nitro Group", "[c][N+](=O)[O-]", "high", "Replace -NO2 with -CN, -SO2Me, or -CF3 to eliminate nitroreductase mutagenicity."),
        ("ICH M7", "Primary Aromatic Amine (Aniline)", "[c][NX3H2]", "high", "Block para-hydroxylation or replace aniline NH2 with N-acyl, heterocyclic N, or amide."),
        ("ICH M7", "Hydrazine / Hydrazide", "[NX3][NX3]", "high", "Replace N-N bond with amide, reverse amide, or triazole bioisostere."),
        ("ICH M7", "Nitrosamine", "[NX3][NX2]=O", "high", "Remove N-nitroso motif immediately (cohort-of-concern carcinogen)."),
        ("ICH M7", "Epoxide / Oxirane", "C1OC1", "high", "Avoid strained alkylating epoxides in final actives; use cyclic ether or cyclopropyl isostere."),
        ("ICH M7", "Alkyl Halide (Alkylating Agent)", "[CX4;!$(C=O);!$([CX4](F)(F)F)][Cl,Br,I]", "high", "Replace primary/secondary alkyl Cl/Br/I leaving group with non-alkylating alkyl or fluoro."),
        ("ICH M7", "Acyl / Sulfonyl Halide", "[C,S](=O)[Cl,Br]", "high", "Convert reactive halide to corresponding amide or sulfonamide."),
        ("ICH M7", "Organic Azide", "[N-]=[N+]=[N]", "high", "Convert azide via click chemistry to 1,2,3-triazole or replace with -CN/-NHAc."),
        ("ICH M7", "Michael Acceptor (Enone / Vinyl Sulfone)", "[CX3]=[CX3][C,S](=O)", "high", "Unless designing a targeted covalent inhibitor, saturate or sterically shield the beta-carbon."),
    ],
    "reactive_dili": [
        ("Reactive / DILI", "Furan Ring (CYP Epoxidation Risk)", "c1ccoc1", "medium", "Replace furan with oxazole, thiazole, or fluorophenyl to avoid cis-enedial CYP activation."),
        ("Reactive / DILI", "Thiophene Ring (S-Oxidation Risk)", "c1ccsc1", "medium", "Evaluate pyridine, fluorophenyl, or substituted thiazole if DILI/CYP bioactivation is flagged."),
        ("Reactive / DILI", "Catechol (Ortho-Quinone Precursor)", "[OX2H]c1c([OX2H])cccc1", "medium", "Mask as methoxy/dioxole or replace one phenol with -F/-CN to prevent ortho-quinone formation."),
        ("Reactive / DILI", "Hydroquinone (Quinone Risk)", "[OX2H]c1ccc([OX2H])cc1", "medium", "Replace one OH with H, F, or amide to suppress quinone redox cycling."),
        ("Reactive / DILI", "para-Aminophenol (Quinoneimine Precursor)", "[OX2H]c1ccc([NX3H2,NX3H1])cc1", "high", "Block or replace phenolic OH / aniline pair to avoid reactive quinoneimine metabolites."),
        ("Reactive / DILI", "Free Aliphatic / Aromatic Aldehyde", "[CX3H1](=O)[#6]", "medium", "Replace reactive aldehyde with nitrile, ketone, amide, or alcohol prodrug."),
    ],
    "agro_ecotox": [
        ("Agro / Ecotox", "PFAS Perfluoroalkyl Chain (>= C2F4)", "[CX4](F)(F)[CX4](F)(F)", "high", "Replace extended perfluoroalkyl chain with isolated -CF3, -OCF3, or -CHF2 to meet PFAS regulations."),
        ("Agro / Ecotox", "OECD PFAS / TFA-Forming Trifluoromethyl (-CF3 / -OCF3)", "[c,O,S,N][CX4](F)(F)F", "medium", "Falls under OECD 2021 PFAS definition and can mineralize to persistent trifluoroacetic acid (TFA) in groundwater; consider -CHF2, -CH2F, -Cl, or -CN."),
        ("Agro / Ecotox", "Organophosphate AChE Warhead", "[PX4](=[O,S])([OX2,SX2])([OX2,SX2])[OX2,SX2]", "high", "High non-target mammalian and pollinator neurotoxicity risk; avoid OP ester warheads."),
        ("Agro / Ecotox", "Neonicotinoid Nitroguanidine (Pollinator Risk)", "[$([#7]([N+](=O)[O-])=[CX3]([#7])[#6,#7]),$([#7]([N+](=O)[O-])-[CX3](=[#7])[#6,#7])]", "high", "Acute honeybee/pollinator nAChR neurotoxicity (EU outdoor ban class); avoid nitroguanidine warheads."),
        ("Agro / Ecotox", "Neonicotinoid Cyanoamidine (Pollinator Risk)", "[$([#7](C#N)=[CX3]([#7])[#6,#7]),$([#7](C#N)-[CX3](=[#7])[#6,#7])]", "high", "Pollinator nAChR toxicity concern; confirm honeybee contact/oral LD50 selectivity or switch scaffold."),
        ("Agro / Ecotox", "Bipyridylium Redox-Cycler (Paraquat / Diquat Class)", "[$([n+;r6]1ccccc1-c2cc[n+;r6]cc2),$([n+;r6]1ccccc1-c2[n+;r6]cccc2)]", "high", "Severe acute mammalian pulmonary ROS toxicity; EU-banned / heavily restricted globally."),
        ("Agro / Ecotox", "Dinitrophenol / Dinitroaniline Uncoupler", "[$([OX2H,NX3]c1c([N+](=O)[O-])cc([N+](=O)[O-])cc1),$([OX2H,NX3]c1c([N+](=O)[O-])cccc1[N+](=O)[O-])]", "high", "Mitochondrial oxidative phosphorylation uncoupler with severe acute mammalian and aquatic toxicity."),
        ("Agro / Ecotox", "1,2,4-Triazole Conazole (Endocrine & Reprotox)", "c1ncnn1", "medium", "Associated with EU 1107/2009 aromatase/endocrine disruption, developmental toxicity, and persistent 1,2,4-triazole soil metabolite."),
        ("Agro / Ecotox", "Pyrethroid Cyclopropanecarboxylate (Aquatic & Bee Risk)", "C1CC1C(=O)O[#6]", "medium", "High acute fish/Daphnia and honeybee contact toxicity (GHS H400/H410); check drift buffer and aquatic EC50."),
        ("Agro / Ecotox", "Strobilurin QoI Pharmacophore (High Aquatic Tox)", "[$([#6](=[#6][OX2][CH3])[CX3](=O)[OX2][CH3]),$([#6](=[NX2][OX2][CH3])[CX3](=O)[OX2,NX3])]", "medium", "QoI methoxyacrylate/oxime-ether motif carries severe acute aquatic toxicity (GHS H400/H410)."),
        ("Agro / Ecotox", "alpha-Chloroacetamide Alkylator (Groundwater Degradates)", "Cl[CH2]C(=O)[NX3]", "medium", "Electrophilic alkylating motif linked to persistent ESA/OA groundwater degradates (acetochlor/metolachlor class)."),
        ("Agro / Ecotox", "N-Methyl Carbamate Warhead", "[OX2]C(=O)[NX3H1]C", "medium", "Monitor honeybee/mammalian AChE inhibition or switch to selective non-AChE scaffold."),
        ("Agro / Ecotox", "Polyhalogenated Persistent Aromatic", "c1(Cl)c(Cl)c(Cl)ccc1", "medium", "High soil persistence and bioaccumulation risk; trim excess aryl chlorines or add metabolic soft spot."),
        ("Agro / Ecotox", "1,3,5-Trichloro Persistent Aryl", "c1(Cl)cc(Cl)c(Cl)cc1", "medium", "Check soil persistence / aquatic log BCF; swap one Cl for OMe, CN, or F."),
        ("Agro / Ecotox", "Polybrominated Aryl", "c1(Br)c(Br)ccc1", "medium", "Polybrominated motifs raise persistence and phototoxicity/ecotox concerns."),
    ],
}

_COMPILED_SMARTS_SUITES: Dict[str, List[Tuple[str, str, Chem.Mol, str, str]]] = {}
for _suite_key, _entries in _RAW_SMARTS_SUITES.items():
    _compiled: List[Tuple[str, str, Chem.Mol, str, str]] = []
    for _cat_label, _desc, _sma, _sev, _rem in _entries:
        _pat = Chem.MolFromSmarts(_sma)
        if _pat is not None:
            _compiled.append((_cat_label, _desc, _pat, _sev, _rem))
    _COMPILED_SMARTS_SUITES[_suite_key] = _compiled


def _normalize_suites(suites: Optional[List[str]]) -> List[str]:
    if not suites:
        return list(DEFAULT_ALERT_SUITES)
    valid = {m["id"] for m in ALERT_SUITES_META}
    cleaned = [s.strip().lower() for s in suites if s and s.strip().lower() in valid]
    return cleaned or list(DEFAULT_ALERT_SUITES)


def _match_atoms_for_smarts(mol: Chem.Mol, pat: Chem.Mol) -> List[int]:
    atoms: set[int] = set()
    for match in mol.GetSubstructMatches(pat):
        atoms.update(int(i) for i in match)
    return sorted(atoms)


def _custom_row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "smarts": row["smarts"],
        "severity": row["severity"],
        "category": row["category"],
        "domain": row["domain"],
        "remediation": row["remediation"],
        "enabled": bool(row["enabled"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def list_custom_alerts(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM mollab_custom_alerts ORDER BY enabled DESC, id DESC"
    ).fetchall()
    return [_custom_row_to_dict(r) for r in rows]


def create_custom_alert(conn: sqlite3.Connection, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate and save a user-defined SMARTS structural alert into mollab_custom_alerts."""
    name = str(payload.get("name") or "").strip()
    smarts = str(payload.get("smarts") or "").strip()
    if not name:
        raise ValueError("Provide a name for the custom SMARTS rule.")
    if not smarts:
        raise ValueError("Provide a SMARTS pattern.")
    if Chem.MolFromSmarts(smarts) is None:
        raise ValueError(f"Invalid SMARTS pattern: '{smarts}'")

    sev = str(payload.get("severity") or "medium").strip().lower()
    if sev not in _SEVERITY_RANK:
        sev = "medium"
    dom = str(payload.get("domain") or "all").strip().lower()
    if dom not in ("all", "pharma", "agro"):
        dom = "all"
    cat = str(payload.get("category") or "Custom").strip() or "Custom"
    rem = str(payload.get("remediation") or "").strip()
    enabled = 1 if payload.get("enabled", True) else 0
    now = datetime.now(timezone.utc).isoformat()

    cur = conn.execute(
        """
        INSERT INTO mollab_custom_alerts (name, smarts, severity, category, domain, remediation, enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (name, smarts, sev, cat, dom, rem, enabled, now, now),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM mollab_custom_alerts WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _custom_row_to_dict(row)


def update_custom_alert(conn: sqlite3.Connection, alert_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM mollab_custom_alerts WHERE id = ?", (int(alert_id),)).fetchone()
    if not row:
        raise KeyError(f"Custom alert #{alert_id} not found.")

    cur_data = _custom_row_to_dict(row)
    name = str(payload["name"]).strip() if payload.get("name") is not None else cur_data["name"]
    smarts = str(payload["smarts"]).strip() if payload.get("smarts") is not None else cur_data["smarts"]
    if not name:
        raise ValueError("Custom alert name cannot be empty.")
    if Chem.MolFromSmarts(smarts) is None:
        raise ValueError(f"Invalid SMARTS pattern: '{smarts}'")

    sev = str(payload["severity"]).strip().lower() if payload.get("severity") is not None else cur_data["severity"]
    if sev not in _SEVERITY_RANK:
        sev = cur_data["severity"]
    dom = str(payload["domain"]).strip().lower() if payload.get("domain") is not None else cur_data["domain"]
    if dom not in ("all", "pharma", "agro"):
        dom = cur_data["domain"]
    cat = str(payload["category"]).strip() if payload.get("category") is not None else cur_data["category"]
    rem = str(payload["remediation"]).strip() if payload.get("remediation") is not None else cur_data["remediation"]
    enabled = 1 if payload.get("enabled", cur_data["enabled"]) else 0
    now = datetime.now(timezone.utc).isoformat()

    conn.execute(
        """
        UPDATE mollab_custom_alerts
        SET name = ?, smarts = ?, severity = ?, category = ?, domain = ?, remediation = ?, enabled = ?, updated_at = ?
        WHERE id = ?
        """,
        (name, smarts, sev, cat, dom, rem, enabled, now, int(alert_id)),
    )
    conn.commit()
    updated = conn.execute("SELECT * FROM mollab_custom_alerts WHERE id = ?", (int(alert_id),)).fetchone()
    return _custom_row_to_dict(updated)


def delete_custom_alert(conn: sqlite3.Connection, alert_id: int) -> bool:
    cur = conn.execute("DELETE FROM mollab_custom_alerts WHERE id = ?", (int(alert_id),))
    conn.commit()
    return cur.rowcount > 0


def evaluate_structural_alerts(
    mol: Chem.Mol,
    conn: Optional[sqlite3.Connection] = None,
    suites: Optional[List[str]] = None,
    domain_profile: str = "agro_herbicide",
    include_per_alert_svg: bool = False,
) -> Tuple[List[Dict[str, Any]], List[int], Dict[int, Tuple[float, float, float]]]:
    """Evaluate RDKit FilterCatalogs, curated ICH M7 / Reactive / Agro SMARTS, and enabled custom rules."""
    selected = _normalize_suites(suites)
    dom = normalize_domain_profile(domain_profile)
    is_agro = dom.startswith("agro_")

    alerts: List[Dict[str, Any]] = []
    seen_keys: set[Tuple[str, str]] = set()
    atom_colors: Dict[int, Tuple[float, float, float]] = {}
    atom_best_rank: Dict[int, int] = {}

    def _register_alert(
        *,
        catalog: str,
        description: str,
        severity: str,
        category: str,
        remediation: str,
        atom_ids: List[int],
    ) -> None:
        key = (catalog, description)
        if key in seen_keys:
            return
        seen_keys.add(key)
        sev = severity if severity in _SEVERITY_RANK else "medium"
        rank = _SEVERITY_RANK[sev]
        rgb = _SEVERITY_RGB[sev]

        for idx in atom_ids:
            if idx not in atom_best_rank or rank < atom_best_rank[idx]:
                atom_best_rank[idx] = rank
                atom_colors[idx] = rgb

        svg_str: Optional[str] = None
        if include_per_alert_svg and atom_ids:
            svg_str = render_svg(
                mol,
                highlight_atoms=atom_ids,
                highlight_atom_colors={idx: rgb for idx in atom_ids},
            )

        alerts.append(
            {
                "catalog": catalog,
                "description": description,
                "atom_indices": atom_ids,
                "severity": sev,
                "category": category,
                "remediation": remediation,
                "svg": svg_str,
            }
        )

    # 1. RDKit FilterCatalogs
    for suite_id in selected:
        if suite_id in _CATALOGS:
            cat_name, sev, category, rem, catalog = _CATALOGS[suite_id]
            for entry in catalog.GetMatches(mol):
                desc = str(entry.GetDescription() or cat_name).strip()
                atom_ids: List[int] = []
                try:
                    for match in entry.GetFilterMatches(mol):
                        atom_ids.extend(int(idx) for _, idx in match.atomPairs)
                except Exception:
                    pass
                _register_alert(
                    catalog=cat_name,
                    description=desc,
                    severity=sev,
                    category=category,
                    remediation=rem,
                    atom_ids=sorted(set(atom_ids)),
                )

    # 2. Curated SMARTS Suites (ICH M7, Reactive/DILI, Agro/Ecotox)
    for suite_id in selected:
        for cat_label, desc, pat, sev, rem in _COMPILED_SMARTS_SUITES.get(suite_id, []):
            atoms = _match_atoms_for_smarts(mol, pat)
            if atoms:
                _register_alert(
                    catalog=cat_label,
                    description=desc,
                    severity=sev,
                    category=cat_label,
                    remediation=rem,
                    atom_ids=atoms,
                )

    # 3. SQLite Custom User SMARTS Rules
    if "custom" in selected and conn is not None:
        try:
            rows = conn.execute(
                "SELECT * FROM mollab_custom_alerts WHERE enabled = 1 ORDER BY id DESC"
            ).fetchall()
        except sqlite3.Error:
            rows = []
        for r in rows:
            rule_dom = str(r["domain"] or "all").lower()
            if rule_dom == "agro" and not is_agro:
                continue
            if rule_dom == "pharma" and is_agro:
                continue
            pat = Chem.MolFromSmarts(str(r["smarts"]))
            if pat is None:
                continue
            atoms = _match_atoms_for_smarts(mol, pat)
            if atoms:
                _register_alert(
                    catalog="Custom",
                    description=str(r["name"]),
                    severity=str(r["severity"] or "medium").lower(),
                    category=str(r["category"] or "Custom"),
                    remediation=str(r["remediation"] or ""),
                    atom_ids=atoms,
                )

    alerts.sort(key=lambda a: (_SEVERITY_RANK.get(a["severity"], 2), a["catalog"], a["description"]))
    return alerts, sorted(atom_colors.keys()), atom_colors


def screen_molecule_alerts(
    conn: sqlite3.Connection,
    smiles: str,
    suites: Optional[List[str]] = None,
    domain_profile: str = "agro_herbicide",
    test_smarts: Optional[str] = None,
) -> Dict[str, Any]:
    """Screen a SMILES against built-in + custom alert suites and optionally preview a draft SMARTS rule."""
    mol, canon, _, _ = standardize_smiles(smiles)
    alerts, all_atoms, atom_colors = evaluate_structural_alerts(
        mol,
        conn=conn,
        suites=suites,
        domain_profile=domain_profile,
        include_per_alert_svg=True,
    )
    svg_clean = render_svg(mol)
    svg_alerts = render_svg(mol, highlight_atoms=all_atoms, highlight_atom_colors=atom_colors) if all_atoms else svg_clean

    test_match_count = 0
    test_svg: Optional[str] = None
    if test_smarts and test_smarts.strip():
        pat = Chem.MolFromSmarts(test_smarts.strip())
        if pat is None:
            raise ValueError(f"Invalid draft SMARTS pattern: '{test_smarts.strip()}'")
        matches = mol.GetSubstructMatches(pat)
        test_match_count = len(matches)
        flat_atoms = sorted({int(i) for m in matches for i in m})
        test_svg = (
            render_svg(
                mol,
                highlight_atoms=flat_atoms,
                highlight_atom_colors={idx: _SEVERITY_RGB["high"] for idx in flat_atoms},
            )
            if flat_atoms
            else svg_clean
        )

    return {
        "canonical_smiles": canon,
        "svg_clean": svg_clean,
        "svg_alerts": svg_alerts,
        "alerts": alerts,
        "severity_counts": {
            "high": sum(1 for a in alerts if a["severity"] == "high"),
            "medium": sum(1 for a in alerts if a["severity"] == "medium"),
            "info": sum(1 for a in alerts if a["severity"] == "info"),
        },
        "test_smarts_match_count": test_match_count,
        "test_smarts_svg": test_svg,
    }
