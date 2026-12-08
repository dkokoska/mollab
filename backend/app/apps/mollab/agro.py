from typing import Any, Dict, List, Optional

VALID_DOMAIN_PROFILES = (
    "pharma",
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


def compute_mammalian_safety_score(admet_raw: Optional[Dict[str, Any]]) -> Optional[float]:
    """Compute 0-100 mammalian safety score (higher = safer) from GPU ADMET-AI raw endpoints."""
    if not isinstance(admet_raw, dict) or not admet_raw:
        return None
    penalties: List[float] = []
    weights: List[float] = []

    for key, wt in (("AMES", 0.25), ("DILI", 0.25), ("ClinTox", 0.20), ("hERG", 0.15)):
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
            penalties.append(ld_pen * 0.15)
            weights.append(0.15)
        except Exception:
            pass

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

    # Environmental fate & ecotox surrogates (Briggs soil Koc & Mackay/Veith BCF)
    acid_shift = 0.8 if (acidic_pka_val is not None and acidic_pka_val <= 5.5) else 0.0
    log_koc = round(max(0.0, 0.54 * clogp + 1.37 - acid_shift), 2)
    if log_koc < 1.5:
        leaching_risk = "High"
    elif log_koc < 2.5:
        leaching_risk = "Moderate"
    else:
        leaching_risk = "Low"

    log_bcf = round(max(0.5, 0.76 * clogp - 0.23), 2) if clogp > 1.0 else 0.5
    if clogp > 4.5 or log_bcf >= 3.0:
        aquatic_risk = "High"
    elif clogp > 3.5 or log_bcf >= 2.3:
        aquatic_risk = "Moderate"
    else:
        aquatic_risk = "Low"

    mam_safety = compute_mammalian_safety_score(admet_raw)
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
        "leaching_risk": leaching_risk,
        "log_bcf": log_bcf,
        "aquatic_bioaccum_risk": aquatic_risk,
        "mammalian_safety_score": mam_safety,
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

    blk = agro_blk or compute_agro_profile(prof, admet_raw)
    if dom == "agro_herbicide":
        return float(blk["herbicide_score"])
    if dom == "agro_fungicide":
        return float(blk["fungicide_score"])
    return float(blk["insecticide_score"])
