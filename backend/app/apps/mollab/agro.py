from typing import Any, Dict, List, Optional

VALID_DOMAIN_PROFILES = (
    "pharma",
    "pharma_cns",
    "pharma_oncology",
    "agro_herbicide",
    "agro_fungicide",
    "agro_insecticide",
)

DOMAIN_PROFILE_META: Dict[str, Dict[str, str]] = {
    "pharma": {
        "id": "pharma",
        "label": "Pharma (Human Oral)",
        "short_label": "Pharma",
        "description": "Lipinski Ro5, QED, oral PBPK bioavailability, and hERG/DILI/AMES clinical safety.",
        "default_objective": "Improve oral bioavailability, reduce hERG & DILI toxicity risk, and maintain balanced QED/SA",
    },
    "pharma_cns": {
        "id": "pharma_cns",
        "label": "Pharma · CNS / BBB",
        "short_label": "Pharma CNS",
        "description": "Pfizer CNS MPO (>= 4.0), blood-brain barrier permeability, low P-gp efflux, and hERG/DILI safety.",
        "default_objective": "Maximize Pfizer CNS MPO (>= 4.5) and BBB brain penetration (TPSA <= 75, low P-gp efflux) while clearing hERG/DILI safety",
    },
    "pharma_oncology": {
        "id": "pharma_oncology",
        "label": "Pharma · Oncology / bRo5",
        "short_label": "Oncology",
        "description": "Beyond-Rule-of-5 kinase & epigenetic inhibitor space (MW <= 650, TPSA <= 150) balanced against hERG, DILI, and gatekeeper resistance.",
        "default_objective": "Optimize kinase/targeted-oncology potency envelope (bRo5 MW <= 650, TPSA <= 150), oral absorption, and mutant resistance durability while lowering hERG/DILI liability",
    },
    "agro_herbicide": {
        "id": "agro_herbicide",
        "label": "Crop Protection · Herbicide",
        "short_label": "Herbicide",
        "description": "Tice Herbicide rules, Briggs phloem/xylem plant mobility, soil leaching vs persistence, and mammalian safety.",
        "default_objective": "Optimize phloem/xylem plant systemicity and Tice herbicide window while keeping low soil leaching (log Koc >= 1.8) and high mammalian safety",
    },
    "agro_fungicide": {
        "id": "agro_fungicide",
        "label": "Crop Protection · Fungicide",
        "short_label": "Fungicide",
        "description": "Tice Fungicide rules, xylem/translaminar movement, low mammalian & aquatic toxicity, and synthetic accessibility.",
        "default_objective": "Optimize Tice fungicide compliance and translaminar/xylem mobility while avoiding mammalian toxicity (AMES/DILI/LD50) and high aquatic BCF",
    },
    "agro_insecticide": {
        "id": "agro_insecticide",
        "label": "Crop Protection · Insecticide",
        "short_label": "Insecticide",
        "description": "Tice Insecticide envelope, cuticular penetration, low mammalian acute toxicity, and environmental persistence control.",
        "default_objective": "Optimize Tice insecticide cuticular permeation and potency window while maximizing mammalian safety margin and limiting aquatic bioaccumulation",
    },
}

AGRO_REFERENCE_ACTIVES: List[Dict[str, str]] = [
    {
        "name": "Mesotrione",
        "category": "Herbicide · HPPD (Group 27)",
        "domain_profile": "agro_herbicide",
        "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    },
    {
        "name": "2,4-D",
        "category": "Herbicide · Auxin (Group 4)",
        "domain_profile": "agro_herbicide",
        "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
    },
    {
        "name": "Azoxystrobin",
        "category": "Fungicide · QoI Strobilurin (Group 11)",
        "domain_profile": "agro_fungicide",
        "smiles": "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
    },
    {
        "name": "Fluxapyroxad",
        "category": "Fungicide · SDHI (Group 7)",
        "domain_profile": "agro_fungicide",
        "smiles": "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1",
    },
    {
        "name": "Chlorantraniliprole",
        "category": "Insecticide · Ryanodine Receptor (Group 28)",
        "domain_profile": "agro_insecticide",
        "smiles": "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl",
    },
    {
        "name": "Imidacloprid",
        "category": "Insecticide · nAChR (Group 4A)",
        "domain_profile": "agro_insecticide",
        "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1",
    },
]


def normalize_domain_profile(domain_profile: Optional[str]) -> str:
    clean = (domain_profile or "agro_herbicide").strip().lower()
    return clean if clean in VALID_DOMAIN_PROFILES else "agro_herbicide"


def compute_endocrine_disruption(admet_raw: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Summarize Tox21 endocrine/nuclear-receptor risk from ADMET-AI raw outputs."""
    if not isinstance(admet_raw, dict) or not admet_raw:
        return {
            "endocrine_risk_score": None,
            "endocrine_risk_level": "Unknown",
            "endocrine_flags": [],
        }

    ed_endpoints = [
        ("NR-AR", "Androgen Receptor"),
        ("NR-AR-LBD", "AR-LBD"),
        ("NR-ER", "Estrogen Receptor"),
        ("NR-ER-LBD", "ER-LBD"),
        ("NR-Aromatase", "Aromatase"),
        ("NR-AhR", "AhR"),
    ]
    core_vals: List[float] = []
    ahr_val: Optional[float] = None
    flagged: List[tuple[float, str]] = []
    for key, label in ed_endpoints:
        if key not in admet_raw or admet_raw[key] is None:
            continue
        try:
            v = max(0.0, min(1.0, float(admet_raw[key])))
        except Exception:
            continue
        if key == "NR-AhR":
            ahr_val = v
        else:
            core_vals.append(v)
        if v >= 0.35:
            flagged.append((v, f"{label} ({v:.2f})"))

    peak: Optional[float] = None
    if core_vals:
        peak = round(max(core_vals), 3)
    elif ahr_val is not None:
        peak = round(ahr_val, 3)

    if peak is None:
        level = "Unknown"
    elif peak >= 0.60:
        level = "High"
    elif peak >= 0.35:
        level = "Moderate"
    else:
        level = "Low"

    flagged.sort(key=lambda item: item[0], reverse=True)
    return {
        "endocrine_risk_score": peak,
        "endocrine_risk_level": level,
        "endocrine_flags": [txt for _, txt in flagged],
    }


def compute_regulatory_cutoffs(
    alerts: List[Dict[str, Any]],
    admet_raw: Optional[Dict[str, Any]],
    log_koc: float,
    leaching_risk: str,
    log_bcf: float,
    endocrine_blk: Dict[str, Any],
    pmt_status: Optional[str] = None,
    pbt_status: Optional[str] = None,
    gus_score: Optional[float] = None,
    tfa_precursor: bool = False,
) -> tuple[List[Dict[str, str]], str]:
    """Evaluate EU 1107/2009 & CLP regulatory hazard cut-offs (CMR, ED, PBT, PMT/vPvM, Groundwater, Pollinator/Ecotox, Acute)."""
    raw = admet_raw if isinstance(admet_raw, dict) else {}
    flags: List[Dict[str, str]] = []

    def _f(k: str) -> Optional[float]:
        val = raw.get(k)
        if val is None:
            return None
        try:
            return float(val)
        except Exception:
            return None

    ames = _f("AMES")
    atad5 = _f("SR-ATAD5")
    p53 = _f("SR-p53")
    carc = _f("Carcinogens_Lagunin")
    ld50 = _f("LD50_Zhu")
    dili = _f("DILI")
    skin = _f("Skin_Reaction")

    ich_high = [a for a in alerts if a.get("catalog") == "ICH M7" and a.get("severity") == "high"]
    if (ames is not None and ames >= 0.60) or (atad5 is not None and atad5 >= 0.60) or (p53 is not None and p53 >= 0.60) or ich_high:
        parts = []
        if ames is not None and ames >= 0.60:
            parts.append(f"AMES {ames:.2f}")
        if ich_high:
            parts.append(ich_high[0].get("description", "ICH M7 alert"))
        flags.append({
            "criterion": "CMR · Mutagenicity",
            "severity": "high",
            "detail": "; ".join(parts) or "Genotoxic DNA damage / mutagenicity signal",
        })

    if carc is not None and carc >= 0.45:
        flags.append({
            "criterion": "CMR · Carcinogenicity",
            "severity": "high" if carc >= 0.60 else "medium",
            "detail": f"Carcinogenicity prob {carc:.2f}",
        })

    ed_lvl = endocrine_blk.get("endocrine_risk_level")
    if ed_lvl in ("High", "Moderate"):
        ed_list = endocrine_blk.get("endocrine_flags") or []
        flags.append({
            "criterion": "Endocrine Disruption (ED)",
            "severity": "high" if ed_lvl == "High" else "medium",
            "detail": ", ".join(ed_list[:3]) if ed_list else f"Tox21 endocrine risk {ed_lvl}",
        })

    pbt_high_alerts = [
        a for a in alerts
        if a.get("severity") == "high"
        and any(tok in (a.get("description") or "") for tok in ("PFAS Perfluoroalkyl", "Polyhalogenated", "Polybrominated"))
    ]
    pbt_med_alerts = [
        a for a in alerts
        if a.get("severity") != "high"
        and any(tok in (a.get("description") or "") for tok in ("Polyhalogenated", "Trichloro", "Polybrominated"))
    ]
    if log_bcf >= 3.0 or pbt_high_alerts:
        flags.append({
            "criterion": "PBT / vPvB Persistence",
            "severity": "high",
            "detail": pbt_high_alerts[0]["description"] if pbt_high_alerts else f"High bioaccumulation (log BCF {log_bcf})",
        })
    elif log_bcf >= 2.3 or pbt_med_alerts:
        flags.append({
            "criterion": "PBT / Bioaccumulation",
            "severity": "medium",
            "detail": pbt_med_alerts[0]["description"] if pbt_med_alerts else f"Elevated log BCF {log_bcf}",
        })

    gw_alerts = [
        a for a in alerts
        if any(tok in (a.get("description") or "") for tok in ("TFA", "Groundwater"))
    ]
    if pmt_status in ("vPvM", "PMT", "vPvM Risk (TFA Degradate)"):
        flags.append({
            "criterion": "EU CLP PMT / vPvM",
            "severity": "high",
            "detail": f"{pmt_status}" + (f" · GUS {gus_score}" if gus_score is not None else ""),
        })
    elif pmt_status == "Persistent / Mobile Watch":
        flags.append({
            "criterion": "EU CLP PMT / vPvM",
            "severity": "medium",
            "detail": f"{pmt_status}" + (f" · GUS {gus_score}" if gus_score is not None else ""),
        })

    if leaching_risk == "High" or gw_alerts or tfa_precursor:
        flags.append({
            "criterion": "Groundwater / TFA Risk",
            "severity": "medium",
            "detail": gw_alerts[0]["description"] if gw_alerts else f"High leaching potential (log Koc {log_koc}, GUS {gus_score})",
        })

    eco_high = [
        a for a in alerts
        if a.get("severity") == "high"
        and any(tok in (a.get("description") or "") for tok in ("Pollinator", "AChE", "Redox-Cycler", "Uncoupler"))
    ]
    eco_med = [
        a for a in alerts
        if any(tok in (a.get("description") or "") for tok in ("Aquatic", "Pollinator", "Pyrethroid", "Strobilurin", "Carbamate"))
    ]
    if eco_high:
        flags.append({
            "criterion": "Pollinator / Acute Ecotox",
            "severity": "high",
            "detail": eco_high[0]["description"],
        })
    elif eco_med:
        flags.append({
            "criterion": "Pollinator / Aquatic Ecotox",
            "severity": "medium",
            "detail": eco_med[0]["description"],
        })

    if ld50 is not None and ld50 >= 3.6:
        flags.append({
            "criterion": "Acute / Operator Toxicity",
            "severity": "high",
            "detail": f"High acute potency LD50_Zhu {ld50:.2f}",
        })
    elif (skin is not None and skin >= 0.65) or (dili is not None and dili >= 0.65):
        det = []
        if skin is not None and skin >= 0.65:
            det.append(f"Skin Sensitization {skin:.2f}")
        if dili is not None and dili >= 0.65:
            det.append(f"DILI {dili:.2f}")
        flags.append({
            "criterion": "Operator Health / DILI",
            "severity": "medium",
            "detail": ", ".join(det),
        })

    if any(f["severity"] == "high" for f in flags):
        summary = "High"
    elif flags:
        summary = "Moderate"
    else:
        summary = "Low"
    return flags, summary


def compute_mammalian_safety_score(admet_raw: Optional[Dict[str, Any]]) -> Optional[float]:
    """Compute 0-100 mammalian safety score (higher = safer) from GPU ADMET-AI endpoints incl. Tox21 ED & Carcinogenicity."""
    if not isinstance(admet_raw, dict) or not admet_raw:
        return None
    penalties: List[float] = []
    weights: List[float] = []

    for key, wt in (
        ("AMES", 0.20),
        ("DILI", 0.20),
        ("ClinTox", 0.15),
        ("hERG", 0.10),
        ("Carcinogens_Lagunin", 0.12),
    ):
        if key in admet_raw and admet_raw[key] is not None:
            try:
                p = max(0.0, min(1.0, float(admet_raw[key])))
                penalties.append(p * wt)
                weights.append(wt)
            except Exception:
                pass

    # TDC LD50_Zhu is -log10(mol/kg): >3.5 is quite toxic (< ~100 mg/kg), ~1.5 is very benign
    if "LD50_Zhu" in admet_raw and admet_raw["LD50_Zhu"] is not None:
        try:
            ld = float(admet_raw["LD50_Zhu"])
            ld_pen = max(0.0, min(1.0, (ld - 1.5) / 2.5))
            penalties.append(ld_pen * 0.13)
            weights.append(0.13)
        except Exception:
            pass

    ed = compute_endocrine_disruption(admet_raw)
    if ed["endocrine_risk_score"] is not None:
        penalties.append(float(ed["endocrine_risk_score"]) * 0.10)
        weights.append(0.10)

    if not weights:
        return None
    mean_risk = sum(penalties) / sum(weights)
    return round(100.0 * (1.0 - max(0.0, min(1.0, mean_risk))), 1)


def _envelope_violations(checks: List[bool]) -> int:
    return sum(0 if ok else 1 for ok in checks)


def compute_agro_profile(
    prof: Dict[str, Any],
    admet_raw: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Evaluate Tice agrochemical rules, Briggs/Bromilow plant systemicity, environmental fate, and domain fit scores."""
    desc = prof.get("descriptors") or {}
    ion = prof.get("ionization") or {}
    alerts = prof.get("alerts") or []

    mw = float(desc.get("mw", 300.0))
    clogp = float(desc.get("clogp", 2.0))
    tpsa = float(desc.get("tpsa", 60.0))
    hbd = int(desc.get("hbd", 0))
    hba = int(desc.get("hba", 0))
    rotb = int(desc.get("rotb", 0))
    sa = float(desc.get("sa_score", 3.5))
    acidic_pka = ion.get("acidic_pka")
    try:
        acidic_pka_val = float(acidic_pka) if acidic_pka is not None else None
    except Exception:
        acidic_pka_val = None

    # Tice (2001/2002) post-emergence herbicide, fungicide, and insecticide rules
    herb_viol = _envelope_violations(
        [150.0 <= mw <= 500.0, -1.0 <= clogp <= 3.5, hbd <= 3, 2 <= hba <= 12, rotb <= 12]
    )
    fung_viol = _envelope_violations(
        [150.0 <= mw <= 500.0, 0.0 <= clogp <= 5.0, hbd <= 3, 1 <= hba <= 10, rotb <= 12]
    )
    insect_viol = _envelope_violations(
        [150.0 <= mw <= 500.0, 0.0 <= clogp <= 5.0, hbd <= 2, 1 <= hba <= 8, rotb <= 12]
    )

    tice_herbicide_pass = herb_viol == 0
    tice_fungicide_pass = fung_viol == 0
    tice_insecticide_pass = insect_viol == 0

    # Briggs / Bromilow plant systemicity & cuticular uptake
    phloem_mobile = bool(acidic_pka_val is not None and 2.0 <= acidic_pka_val <= 6.5 and -1.0 <= clogp <= 3.2)
    xylem_mobile = bool(0.5 <= clogp <= 3.5 and tpsa <= 125.0)
    cuticular_pen = bool(2.0 <= clogp <= 5.0 and tpsa <= 90.0)

    if phloem_mobile and xylem_mobile:
        mobility_class = "Ambimobile (Phloem + Xylem)"
    elif phloem_mobile:
        mobility_class = "Phloem-Mobile (Acid Trapping)"
    elif xylem_mobile:
        mobility_class = "Xylem-Mobile (Acropetal Systemic)"
    elif cuticular_pen:
        mobility_class = "Contact / Translaminar (Lipophilic)"
    else:
        mobility_class = "Low Plant Mobility"

    from rdkit import Chem
    from .env_fate import compute_environmental_fate_summary

    canon_smiles = str(prof.get("canonical_smiles") or "")
    mol = Chem.MolFromSmiles(canon_smiles) if canon_smiles else None
    mam_safety = compute_mammalian_safety_score(admet_raw)
    endocrine_blk = compute_endocrine_disruption(admet_raw)
    fate = compute_environmental_fate_summary(
        mol=mol,
        desc=desc,
        ion=ion,
        alerts=alerts,
        admet_raw=admet_raw,
        endocrine_blk=endocrine_blk,
        canon_smiles=canon_smiles,
    )
    log_koc = float(fate["log_koc"])
    leaching_risk = str(fate["leaching_risk"])
    log_bcf = float(fate["log_bcf"])
    aquatic_risk = str(fate["aquatic_bioaccum_risk"])

    cutoff_flags, hazard_summary = compute_regulatory_cutoffs(
        alerts=alerts,
        admet_raw=admet_raw,
        log_koc=log_koc,
        leaching_risk=leaching_risk,
        log_bcf=log_bcf,
        endocrine_blk=endocrine_blk,
        pmt_status=str(fate["pmt_status"]),
        pbt_status=str(fate["pbt_status"]),
        gus_score=float(fate["gus_score"]),
        tfa_precursor=bool(fate["tfa_precursor"]),
    )
    mam_pts_norm = (mam_safety / 100.0) if mam_safety is not None else 0.72
    sa_pts_norm = 1.0 if sa <= 4.5 else max(0.0, 1.0 - (sa - 4.5) / 5.5)
    alert_pts_norm = 1.0 if len(alerts) == 0 else max(0.2, 1.0 - 0.25 * len(alerts))

    # Herbicide composite (0-100): Tice (30), mobility (25), mammalian safety (25), env fate (10), SA/alerts (10)
    herb_tice_pts = max(0.0, 30.0 - 7.5 * herb_viol)
    herb_mob_pts = 25.0 if phloem_mobile else (19.0 if xylem_mobile else (10.0 if cuticular_pen else 4.0))
    herb_env_pts = (6.0 if leaching_risk == "Low" else (3.5 if leaching_risk == "Moderate" else 1.0)) + (
        4.0 if aquatic_risk == "Low" else 1.5
    )
    herbicide_score = round(
        herb_tice_pts + herb_mob_pts + 25.0 * mam_pts_norm + herb_env_pts + 5.0 * sa_pts_norm + 5.0 * alert_pts_norm,
        1,
    )

    # Fungicide composite (0-100): Tice (30), xylem/translaminar (22), mam safety (25), aquatic/env (13), SA/alerts (10)
    fung_tice_pts = max(0.0, 30.0 - 7.5 * fung_viol)
    fung_mob_pts = 22.0 if (xylem_mobile or phloem_mobile) else (16.0 if cuticular_pen else 5.0)
    fung_env_pts = (8.0 if aquatic_risk == "Low" else (4.0 if aquatic_risk == "Moderate" else 1.0)) + (
        5.0 if leaching_risk != "High" else 2.0
    )
    fungicide_score = round(
        fung_tice_pts + fung_mob_pts + 25.0 * mam_pts_norm + fung_env_pts + 5.0 * sa_pts_norm + 5.0 * alert_pts_norm,
        1,
    )

    # Insecticide composite (0-100): Tice (30), cuticular/xylem (22), mam safety (28), env/BCF (10), SA/alerts (10)
    ins_tice_pts = max(0.0, 30.0 - 7.5 * insect_viol)
    ins_mob_pts = 22.0 if cuticular_pen else (17.0 if xylem_mobile else 5.0)
    ins_env_pts = 10.0 if aquatic_risk == "Low" else (5.0 if aquatic_risk == "Moderate" else 1.5)
    insecticide_score = round(
        ins_tice_pts + ins_mob_pts + 28.0 * mam_pts_norm + ins_env_pts + 5.0 * sa_pts_norm + 5.0 * alert_pts_norm,
        1,
    )

    return {
        "tice_herbicide_pass": tice_herbicide_pass,
        "tice_herbicide_violations": herb_viol,
        "tice_fungicide_pass": tice_fungicide_pass,
        "tice_fungicide_violations": fung_viol,
        "tice_insecticide_pass": tice_insecticide_pass,
        "tice_insecticide_violations": insect_viol,
        "phloem_mobile": phloem_mobile,
        "xylem_mobile": xylem_mobile,
        "cuticular_penetration": cuticular_pen,
        "mobility_class": mobility_class,
        "log_koc": log_koc,
        "log_koc_ph5": fate["log_koc_ph5"],
        "log_koc_ph75": fate["log_koc_ph75"],
        "soil_dt50_days": fate["soil_dt50_days"],
        "persistence_class": fate["persistence_class"],
        "gus_score": fate["gus_score"],
        "gus_class": fate["gus_class"],
        "pmt_status": fate["pmt_status"],
        "pbt_status": fate["pbt_status"],
        "tfa_precursor": fate["tfa_precursor"],
        "leaching_risk": leaching_risk,
        "log_bcf": log_bcf,
        "aquatic_bioaccum_risk": aquatic_risk,
        "mammalian_safety_score": mam_safety,
        "endocrine_risk_score": endocrine_blk["endocrine_risk_score"],
        "endocrine_risk_level": endocrine_blk["endocrine_risk_level"],
        "endocrine_flags": endocrine_blk["endocrine_flags"],
        "cutoff_flags": cutoff_flags,
        "hazard_summary": hazard_summary,
        "herbicide_score": min(100.0, herbicide_score),
        "fungicide_score": min(100.0, fungicide_score),
        "insecticide_score": min(100.0, insecticide_score),
    }


def score_for_domain_profile(
    prof: Dict[str, Any],
    admet_raw: Optional[Dict[str, Any]],
    domain_profile: Optional[str],
    agro_blk: Optional[Dict[str, Any]] = None,
) -> float:
    """Compute a 0-100 domain-specific desirability score across pharma or agrochemical modes."""
    dom = normalize_domain_profile(domain_profile)
    if dom == "pharma":
        desc = prof.get("descriptors") or {}
        rules = prof.get("rules") or {}
        alerts = prof.get("alerts") or []
        qed = float(desc.get("qed", 0.5))
        sa = float(desc.get("sa_score", 4.0))
        raw = admet_raw or {}
        herg = float(raw.get("hERG", 0.35))
        dili = float(raw.get("DILI", 0.35))
        bioavail = float(raw.get("Bioavailability_Ma", 0.65))
        sa_norm = 1.0 if sa <= 4.5 else max(0.0, 1.0 - (sa - 4.5) / 5.5)
        score = (
            26.0 * min(1.0, max(0.0, qed))
            + 20.0 * max(0.0, 1.0 - herg)
            + 18.0 * max(0.0, 1.0 - dili)
            + 18.0 * min(1.0, max(0.0, bioavail))
            + (8.0 if rules.get("lipinski_pass") else 2.0)
            + (5.0 if len(alerts) == 0 else 1.0)
            + 5.0 * sa_norm
        )
        return round(min(100.0, max(0.0, score)), 1)

    if dom == "pharma_cns":
        desc = prof.get("descriptors") or {}
        alerts = prof.get("alerts") or []
        cns_mpo = float(desc.get("cns_mpo", 3.5))
        sa = float(desc.get("sa_score", 4.0))
        raw = admet_raw or {}
        bbb = float(raw.get("BBB_Martins", 0.60 if float(desc.get("tpsa", 60.0)) <= 75.0 else 0.25))
        pgp = float(raw.get("Pgp_Broccatelli", 0.30))
        herg = float(raw.get("hERG", 0.30))
        dili = float(raw.get("DILI", 0.30))
        sa_norm = 1.0 if sa <= 4.5 else max(0.0, 1.0 - (sa - 4.5) / 5.5)
        score = (
            30.0 * min(1.0, max(0.0, cns_mpo / 6.0))
            + 20.0 * min(1.0, max(0.0, bbb))
            + 15.0 * max(0.0, 1.0 - pgp)
            + 15.0 * max(0.0, 1.0 - herg)
            + 10.0 * max(0.0, 1.0 - dili)
            + (5.0 if len(alerts) == 0 else 1.5)
            + 5.0 * sa_norm
        )
        return round(min(100.0, max(0.0, score)), 1)

    if dom == "pharma_oncology":
        desc = prof.get("descriptors") or {}
        alerts = prof.get("alerts") or []
        mw = float(desc.get("mw", 420.0))
        clogp = float(desc.get("clogp", 3.0))
        tpsa = float(desc.get("tpsa", 85.0))
        hbd = int(desc.get("hbd", 2))
        qed = float(desc.get("qed", 0.45))
        sa = float(desc.get("sa_score", 4.0))
        raw = admet_raw or {}
        herg = float(raw.get("hERG", 0.35))
        dili = float(raw.get("DILI", 0.35))
        ames = float(raw.get("AMES", 0.25))
        bioavail = float(raw.get("Bioavailability_Ma", 0.60))
        bro5_viol = _envelope_violations([220.0 <= mw <= 650.0, 0.0 <= clogp <= 5.5, tpsa <= 150.0, hbd <= 4])
        bro5_pts = max(0.0, 22.0 - 5.5 * bro5_viol)
        sa_norm = 1.0 if sa <= 5.0 else max(0.0, 1.0 - (sa - 5.0) / 5.0)
        score = (
            bro5_pts
            + 18.0 * min(1.0, max(0.0, qed))
            + 18.0 * max(0.0, 1.0 - herg)
            + 16.0 * max(0.0, 1.0 - dili)
            + 14.0 * min(1.0, max(0.0, bioavail))
            + 6.0 * max(0.0, 1.0 - ames)
            + (3.0 if len(alerts) == 0 else 0.5)
            + 3.0 * sa_norm
        )
        return round(min(100.0, max(0.0, score)), 1)

    blk = agro_blk or compute_agro_profile(prof, admet_raw)
    if dom == "agro_herbicide":
        return float(blk["herbicide_score"])
    if dom == "agro_fungicide":
        return float(blk["fungicide_score"])
    return float(blk["insecticide_score"])
