"""Fast, zero-LLM deterministic lead liability triage & bioisostere soft-spot swap engine."""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem

from .agro import compute_agro_profile, compute_endocrine_disruption
from .chem import compute_full_rdkit_profile, render_svg
from .db import load_cache
from .env_fate import compute_environmental_fate_summary

# Curated MedChem & Agrochemical SMARTS bioisostere / soft-spot transforms
# (id, label, category, reaction_smarts, rationale, domain_hint)
_RAW_BIOISOSTERE_RULES: List[Tuple[str, str, str, str, str, str]] = [
    # Metabolic Soft-Spot Blocking
    ("ar_h_to_f", "Ar-H → Ar-F", "Soft-Spot Block", "[cH:1]>>[c:1]F", "Blocks aromatic CYP hydroxylation with minimal steric penalty.", "both"),
    ("ar_me_to_cf3", "Ar-Me → Ar-CF3", "Soft-Spot Block", "[c:1][CH3]>>[c:1]C(F)(F)F", "Blocks benzylic oxidation and raises lipophilicity/permeability.", "pharma"),
    ("ar_me_to_cl", "Ar-Me → Ar-Cl", "Soft-Spot Block", "[c:1][CH3]>>[c:1]Cl", "Replaces benzylic oxidative soft spot with halogen.", "both"),
    ("ar_ome_to_ocf3", "Ar-OMe → Ar-OCF3", "Soft-Spot Block", "[c:1]O[CH3]>>[c:1]OC(F)(F)F", "Blocks O-demethylation while retaining H-bond acceptor dipole.", "pharma"),
    ("aliph_me_to_cpr", "Me → Cyclopropyl", "Soft-Spot Block", "[#6;!a:1][CH3]>>[#6;!a:1]C1CC1", "Rigidifies aliphatic soft spot and lowers metabolic turnover.", "both"),
    # Ring / Scaffold Bioisosteres
    ("ph_to_2pyr", "Phenyl → 2-Pyridyl", "Ring Isostere", "[*:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1>>[*:1][c:2]1[n:3][cH:4][cH:5][cH:6][cH:7]1", "Drops cLogP ~1.2 units and adds polar H-bond acceptor.", "both"),
    ("ph_to_3pyr", "Phenyl → 3-Pyridyl", "Ring Isostere", "[*:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1>>[*:1][c:2]1[cH:3][n:4][cH:5][cH:6][cH:7]1", "Classic solubility boost while preserving aromatic vector.", "both"),
    ("ph_to_4pyr", "Phenyl → 4-Pyridyl", "Ring Isostere", "[*:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1>>[*:1][c:2]1[cH:3][cH:4][n:5][cH:6][cH:7]1", "Lowers lipophilicity and hERG basicity risk at para vector.", "both"),
    ("ph_to_pyrim", "Phenyl → Pyrimidine", "Ring Isostere", "[*:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1>>[*:1][c:2]1[n:3][cH:4][n:5][cH:6][cH:7]1", "Sharp cLogP reduction and improved aqueous solubility.", "both"),
    ("ph_to_thioph", "Phenyl → Thiophene", "Ring Isostere", "[*:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1>>[*:1][c:2]1[s:3][cH:4][cH:5][cH:6]1", "5-membered aromatic bioisostere reducing MW slightly.", "both"),
    # Acid / Polar Bioisosteres
    ("acid_to_tetrazole", "COOH → Tetrazole", "Acid / Polar", "[#6:1]C(=O)[OH]>>[#6:1]c1nn[nH]n1", "Classic pKa-matched acid isostere improving membrane permeation.", "both"),
    ("acid_to_amide", "COOH → Primary Amide", "Acid / Polar", "[#6:1]C(=O)[OH]>>[#6:1]C(=O)N", "Neutralizes anion to improve passive CNS/cuticle permeation.", "both"),
    ("acid_to_hydroxamic", "COOH → Hydroxamic Acid", "Acid / Polar", "[#6:1]C(=O)[OH]>>[#6:1]C(=O)NO", "Metal-chelating polar warhead bioisostere (HDAC/HPPD motif).", "both"),
    ("ester_to_amide", "Ester → Amide", "Acid / Polar", "[#6:1]C(=O)O[#6:2]>>[#6:1]C(=O)N[#6:2]", "Stabilizes labile ester against esterase hydrolysis.", "both"),
    ("amide_to_sulfonamide", "Amide → Sulfonamide", "Acid / Polar", "[#6:1]C(=O)[NX3:2]>>[#6:1]S(=O)(=O)[NX3:2]", "Adds tetrahedral H-bond geometry and raises TPSA/polarity.", "both"),
    # Polarity & Solubility Tuning
    ("ar_cl_to_cn", "Ar-Cl → Ar-CN", "Polarity / Sol", "[c:1]Cl>>[c:1]C#N", "Replaces halogen with compact polar electron-withdrawing group.", "both"),
    ("ar_cl_to_f", "Ar-Cl → Ar-F", "Polarity / Sol", "[c:1]Cl>>[c:1]F", "Lowers MW/cLogP while keeping electron-withdrawing electronics.", "both"),
    ("ar_h_to_oh", "Ar-H → Ar-OH", "Polarity / Sol", "[cH:1]>>[c:1]O", "Adds H-bond donor to increase water solubility and reduce LogP.", "both"),
    ("ar_h_to_ome", "Ar-H → Ar-OMe", "Polarity / Sol", "[cH:1]>>[c:1]OC", "Fine-tunes electronics and raises polar surface area gently.", "both"),
    ("pip_to_morph", "Piperidine → Morpholine", "Polarity / Sol", "C1CC[NX3:1]CC1>>C1COCC[NX3:1]1", "Classic hERG & cLogP lowering swap via distal ring oxygen.", "pharma"),
    ("aldehyde_to_acid", "Aldehyde → COOH", "Polarity / Sol", "[#6:1][CH]=O>>[#6:1]C(=O)O", "Removes reactive aldehyde alert and improves water solubility.", "both"),
    ("aldehyde_to_alcohol", "Aldehyde → Primary Alcohol", "Polarity / Sol", "[#6:1][CH]=O>>[#6:1]CO", "Removes electrophilic aldehyde alert cleanly.", "both"),
    # Agro Regulatory De-Risking
    ("cf3_to_cl", "Ar-CF3 → Ar-Cl (De-TFA)", "Agro De-Risk", "[c:1]C(F)(F)F>>[c:1]Cl", "Eliminates TFA/PFAS degradate precursor risk while keeping lipophilicity.", "agro"),
    ("cf3_to_cn", "Ar-CF3 → Ar-CN (De-TFA)", "Agro De-Risk", "[c:1]C(F)(F)F>>[c:1]C#N", "Removes persistent CF3/TFA flag and lowers soil sorption/BCF.", "agro"),
    ("cf3_to_so2me", "Ar-CF3 → Ar-SO2Me (De-TFA)", "Agro De-Risk", "[c:1]C(F)(F)F>>[c:1]S(=O)(=O)C", "Removes TFA precursor and boosts phloem/xylem mobility.", "agro"),
    ("no2_to_cn", "Ar-NO2 → Ar-CN (De-Alert)", "Agro De-Risk", "[c:1][N+](=O)[O-]>>[c:1]C#N", "Removes Ames/mutagenicity nitroaromatic alert while keeping EWG character.", "both"),
    ("no2_to_so2me", "Ar-NO2 → Ar-SO2Me (De-Alert)", "Agro De-Risk", "[c:1][N+](=O)[O-]>>[c:1]S(=O)(=O)C", "Replaces nitroaromatic alert with clean sulfone EWG (mesotrione-like).", "agro"),
]

_COMPILED_RULES: List[Dict[str, Any]] = []
for _rid, _lbl, _cat, _rxn_sma, _rat, _dom in _RAW_BIOISOSTERE_RULES:
    try:
        rxn = AllChem.ReactionFromSmarts(_rxn_sma)
        if rxn is not None:
            _COMPILED_RULES.append(
                {
                    "id": _rid,
                    "label": _lbl,
                    "category": _cat,
                    "rxn": rxn,
                    "rationale": _rat,
                    "domain_hint": _dom,
                }
            )
    except Exception:
        continue


def _peek_cached_admet(conn: Optional[sqlite3.Connection], canon_smiles: str) -> Dict[str, Any]:
    """Read cached ADMET-AI raw predictions without triggering slow GPU inference."""
    if conn is None or not canon_smiles:
        return {}
    for key in (f"admet:v1:{canon_smiles}", f"admet:v2:{canon_smiles}"):
        try:
            payload = load_cache(conn, key, ttl_seconds=604800)
            if isinstance(payload, dict):
                raw = payload.get("raw")
                if isinstance(raw, dict) and raw:
                    return raw
        except Exception:
            continue
    return {}


def _extract_agro_score(agro_blk: Dict[str, Any], domain_profile: str) -> float:
    if domain_profile == "agro_fungicide":
        return float(agro_blk.get("fungicide_score", 0.0))
    if domain_profile == "agro_insecticide":
        return float(agro_blk.get("insecticide_score", 0.0))
    return float(agro_blk.get("herbicide_score", 0.0))


def diagnose_lead_liabilities(
    smiles: str,
    name: str = "",
    domain_profile: str = "agro_herbicide",
    conn: Optional[sqlite3.Connection] = None,
) -> Dict[str, Any]:
    """Inspect active molecule immediately (zero LLM) and propose 1-click remediation objectives."""
    prof = compute_full_rdkit_profile(smiles, name=name or None, conn=conn, domain_profile=domain_profile)
    mol = prof["mol"]
    canon = prof["canonical_smiles"]
    desc = prof["descriptors"]
    sol = prof["solubility"]
    ion = prof["ionization"]
    alerts = prof.get("alerts") or []
    is_agro = domain_profile.startswith("agro_")

    admet_raw = _peek_cached_admet(conn, canon)
    ed_blk = compute_endocrine_disruption(admet_raw)
    agro_blk = compute_agro_profile(prof, admet_raw)
    fate = compute_environmental_fate_summary(
        mol, desc, ion, alerts, admet_raw=admet_raw, endocrine_blk=ed_blk, canon_smiles=canon
    )

    mw = float(desc["mw"])
    clogp = float(desc["clogp"])
    tpsa = float(desc["tpsa"])
    qed = float(desc["qed"])
    sa = float(desc["sa_score"])
    cns_mpo = float(desc["cns_mpo"])
    esol_logs = float(sol["esol_logs"])
    agro_score = _extract_agro_score(agro_blk, domain_profile)
    gus = float(fate.get("gus_score") or 0.0)
    log_koc = float(agro_blk.get("log_koc") or fate.get("log_koc") or 0.0)
    pmt_status = str(fate.get("pmt_status") or "Low")
    tfa_flag = bool(fate.get("tfa_precursor") or fate.get("triazole_precursor"))

    herg_val = float(admet_raw["hERG"]) if isinstance(admet_raw.get("hERG"), (int, float)) else None
    dili_val = float(admet_raw["DILI"]) if isinstance(admet_raw.get("DILI"), (int, float)) else None

    liabilities: List[Dict[str, str]] = []
    quick_objectives: List[Dict[str, str]] = []

    if is_agro:
        if tfa_flag:
            liabilities.append(
                {
                    "key": "tfa_triazole",
                    "label": "TFA / Triazole Precursor",
                    "severity": "high",
                    "value_str": "Flagged",
                    "fix_objective": "Replace -CF3/TFA and 1,2,4-triazole motifs with degradable polar EWGs (Cl, CN, SO2Me) while maintaining Agro fit and crop safety",
                }
            )
        if "PMT" in pmt_status or "vPvM" in pmt_status:
            liabilities.append(
                {
                    "key": "pmt",
                    "label": "PMT / vPvM Risk",
                    "severity": "high",
                    "value_str": pmt_status,
                    "fix_objective": "Eliminate persistent/mobile PMT flags by introducing metabolizable sites and raising soil sorption (log Koc >= 2.0)",
                }
            )
        if gus > 2.8:
            liabilities.append(
                {
                    "key": "gus",
                    "label": "Groundwater Leacher (GUS)",
                    "severity": "high" if gus > 3.2 else "medium",
                    "value_str": f"GUS {gus:.2f}",
                    "fix_objective": f"Lower Gustafson GUS below 2.5 (currently {gus:.2f}) by balancing log Koc >= 2.0 and shorter soil DT50",
                }
            )
        if agro_score < 60:
            liabilities.append(
                {
                    "key": "agro_fit",
                    "label": "Tice Agro Envelope",
                    "severity": "medium",
                    "value_str": f"{agro_score:.0f}/100",
                    "fix_objective": "Optimize Tice agrochemical properties (MW 200-450, cLogP 1.5-4.0, TPSA < 95) and phloem/xylem plant mobility",
                }
            )
        if log_koc < 1.5:
            liabilities.append(
                {
                    "key": "log_koc",
                    "label": "Low Soil Sorption",
                    "severity": "medium",
                    "value_str": f"log Koc {log_koc:.2f}",
                    "fix_objective": "Increase soil sorption (log Koc >= 1.8) without pushing aquatic BCF above regulatory limits",
                }
            )
        quick_objectives.extend(
            [
                {
                    "label": "Reg-Safe & Low GUS",
                    "tag": "Agro",
                    "objective": "Optimize phloem/xylem plant systemicity and Tice agro envelope while keeping GUS <= 2.5, low aquatic BCF, and zero TFA/PMT flags",
                },
                {
                    "label": "De-Risk Persistence & Safety",
                    "tag": "EU/EPA",
                    "objective": "Introduce biodegradable soft spots to lower soil DT50, remove structural/mutagenicity alerts, and maximize mammalian safety margin",
                },
            ]
        )
    else:
        if herg_val is not None and herg_val > 0.35:
            liabilities.append(
                {
                    "key": "herg",
                    "label": "hERG Cardiotox Risk",
                    "severity": "high" if herg_val > 0.6 else "medium",
                    "value_str": f"{herg_val:.2f}",
                    "fix_objective": f"Reduce hERG probability below 0.30 (currently {herg_val:.2f}) by lowering cLogP, attenuating basic pKa, or swapping aryl rings for pyridyl/morpholine",
                }
            )
        if dili_val is not None and dili_val > 0.45:
            liabilities.append(
                {
                    "key": "dili",
                    "label": "DILI Hepatotox Risk",
                    "severity": "high" if dili_val > 0.7 else "medium",
                    "value_str": f"{dili_val:.2f}",
                    "fix_objective": f"Reduce DILI hepatotoxicity risk below 0.35 (currently {dili_val:.2f}) by removing reactive motifs and moderating lipophilic daily dose burden",
                }
            )
        if clogp > 4.0:
            liabilities.append(
                {
                    "key": "clogp",
                    "label": "High Lipophilicity (cLogP)",
                    "severity": "medium",
                    "value_str": f"{clogp:.2f}",
                    "fix_objective": f"Lower cLogP from {clogp:.2f} into the 1.5–3.2 sweet spot to improve solubility, clearance, and hERG safety",
                }
            )
        if esol_logs < -4.5:
            liabilities.append(
                {
                    "key": "logs",
                    "label": "Poor Solubility (LogS)",
                    "severity": "medium",
                    "value_str": f"{esol_logs:.2f}",
                    "fix_objective": "Improve aqueous solubility (ESOL LogS > -3.5) with heteroaromatic ring swaps or polar solubilizing groups while maintaining oral F%",
                }
            )
        if mw > 500:
            liabilities.append(
                {
                    "key": "mw",
                    "label": "Heavy MW (> 500 Da)",
                    "severity": "medium",
                    "value_str": f"{mw:.0f} Da",
                    "fix_objective": "Reduce molecular weight below 460 Da while preserving key binding pharmacophores and QED >= 0.65",
                }
            )
        if qed < 0.50:
            liabilities.append(
                {
                    "key": "qed",
                    "label": "Low Drug-Likeness (QED)",
                    "severity": "medium",
                    "value_str": f"{qed:.2f}",
                    "fix_objective": "Raise QED >= 0.65 by streamlining rotatable bonds, moderating TPSA, and improving oral drug-likeness",
                }
            )
        quick_objectives.extend(
            [
                {
                    "label": "Fix hERG & DILI Safety",
                    "tag": "Safety",
                    "objective": "Lower hERG <= 0.25 and DILI <= 0.35 by reducing cLogP, introducing polar heteroaryls, and eliminating reactive structural alerts while preserving oral F%",
                },
                {
                    "label": "Boost Solubility & Oral F%",
                    "tag": "ADME",
                    "objective": "Increase ESOL aqueous solubility above -3.5 and achieve oral bioavailability F% >= 60% with clean metabolic stability",
                },
                {
                    "label": "Optimize CNS MPO ≥ 4.5",
                    "tag": "CNS",
                    "objective": "Optimize BBB permeation (CNS MPO >= 4.5, TPSA 45–75 Å², cLogP 2.0–3.5, HBD <= 1) while maintaining low hERG liability",
                },
            ]
        )

    if len(alerts) > 0:
        liabilities.append(
            {
                "key": "alerts",
                "label": "Structural Alerts",
                "severity": "high",
                "value_str": f"{len(alerts)} alert(s)",
                "fix_objective": "Eliminate all PAINS, Brenk, and reactive/mutagenic structural alerts (e.g., aldehyde, nitro, Michael acceptor) with clean bioisosteres",
            }
        )
    if sa > 4.5:
        liabilities.append(
            {
                "key": "sa",
                "label": "High Synthetic Burden",
                "severity": "medium",
                "value_str": f"SA {sa:.1f}/10",
                "fix_objective": "Simplify scaffold complexity to lower Synthetic Accessibility (SA score <= 3.5) and cut chiral/step burden",
            }
        )
    if not liabilities:
        liabilities.append(
            {
                "key": "clean",
                "label": "Baseline Looks Clean",
                "severity": "ok",
                "value_str": f"SA {sa:.1f} · QED {qed:.2f}",
                "fix_objective": "Explore nearby bioisosteres to improve potency, metabolic stability, and novelty without introducing new alerts",
            }
        )

    flagged = [l for l in liabilities if l["severity"] in ("high", "medium")]
    plain = (
        f"Starting hit {prof['name']} has {len(flagged)} flagged liability area(s): "
        + (", ".join(f"{l['label']} ({l['value_str']})" for l in flagged[:4]) if flagged else "no major physicochemical red flags detected.")
        + " Click any chip below to pre-fill your optimization goal."
    )
    detail = (
        f"MW={mw:.1f} · cLogP={clogp:.2f} · TPSA={tpsa:.1f} · QED={qed:.2f} · SA={sa:.2f} · "
        f"ESOL={esol_logs:.2f} · CNS_MPO={cns_mpo:.2f} · Agro={agro_score:.1f} · GUS={gus:.2f} · logKoc={log_koc:.2f}"
        + (f" · hERG={herg_val:.2f}" if herg_val is not None else "")
        + (f" · DILI={dili_val:.2f}" if dili_val is not None else "")
    )

    return {
        "canonical_smiles": canon,
        "name": prof["name"],
        "svg": prof["svg"],
        "formula": prof["formula"],
        "mw": round(mw, 1),
        "clogp": round(clogp, 2),
        "tpsa": round(tpsa, 1),
        "qed": round(qed, 2),
        "sa_score": round(sa, 2),
        "cns_mpo": round(cns_mpo, 2),
        "esol_logs": round(esol_logs, 2),
        "agro_score": round(agro_score, 1),
        "gus_score": round(gus, 2),
        "log_koc": round(log_koc, 2),
        "pmt_status": pmt_status,
        "tfa_precursor": tfa_flag,
        "alerts_count": len(alerts),
        "liabilities": liabilities,
        "quick_objectives": quick_objectives,
        "plain_summary": plain,
        "chemist_detail": detail,
    }


def generate_bioisostere_swaps(
    smiles: str,
    name: str = "",
    domain_profile: str = "agro_herbicide",
    max_variants: int = 18,
    conn: Optional[sqlite3.Connection] = None,
) -> Dict[str, Any]:
    """Apply curated MedChem/Agro SMARTS transforms deterministically (zero LLM) and rank vs. parent."""
    parent_prof = compute_full_rdkit_profile(smiles, name=name or None, conn=conn, domain_profile=domain_profile)
    p_mol = parent_prof["mol"]
    p_canon = parent_prof["canonical_smiles"]
    p_desc = parent_prof["descriptors"]
    p_sol = parent_prof["solubility"]
    p_alerts = parent_prof.get("alerts") or []
    p_agro_blk = compute_agro_profile(parent_prof, {})
    p_fate = compute_environmental_fate_summary(
        p_mol, p_desc, parent_prof["ionization"], p_alerts, admet_raw={}, endocrine_blk={}, canon_smiles=p_canon
    )
    p_agro = _extract_agro_score(p_agro_blk, domain_profile)
    p_gus = float(p_fate.get("gus_score") or 0.0)
    p_koc = float(p_agro_blk.get("log_koc") or p_fate.get("log_koc") or 0.0)
    p_tfa = bool(p_fate.get("tfa_precursor") or p_fate.get("triazole_precursor"))
    is_agro = domain_profile.startswith("agro_")

    seen: set[str] = {p_canon}
    candidates: List[Dict[str, Any]] = []
    cap_per_rule = 2

    # Prioritize domain-aligned rules first
    ordered_rules = sorted(
        _COMPILED_RULES,
        key=lambda r: 0 if r["domain_hint"] == ("agro" if is_agro else "pharma") else 1 if r["domain_hint"] == "both" else 2,
    )

    for rule in ordered_rules:
        try:
            ps_list = rule["rxn"].RunReactants((p_mol,))
        except Exception:
            continue
        added_this_rule = 0
        for prod_tuple in ps_list:
            if added_this_rule >= cap_per_rule:
                break
            if not prod_tuple:
                continue
            prod = prod_tuple[0]
            try:
                Chem.SanitizeMol(prod)
                c_smi = Chem.MolToSmiles(prod, isomericSmiles=False, canonical=True)
            except Exception:
                continue
            if not c_smi or "." in c_smi or c_smi in seen:
                continue
            # Guard against extreme fragmentation or runaway MW
            if prod.GetNumHeavyAtoms() < 4 or prod.GetNumHeavyAtoms() > p_mol.GetNumHeavyAtoms() + 10:
                continue
            seen.add(c_smi)
            try:
                v_prof = compute_full_rdkit_profile(
                    c_smi,
                    name=f"{parent_prof['name']} ({rule['label']})",
                    domain_profile=domain_profile,
                )
            except Exception:
                continue
            v_desc = v_prof["descriptors"]
            v_sol = v_prof["solubility"]
            v_alerts = v_prof.get("alerts") or []
            v_agro_blk = compute_agro_profile(v_prof, {})
            v_fate = compute_environmental_fate_summary(
                v_prof["mol"],
                v_desc,
                v_prof["ionization"],
                v_alerts,
                admet_raw={},
                endocrine_blk={},
                canon_smiles=v_prof["canonical_smiles"],
            )
            v_agro = _extract_agro_score(v_agro_blk, domain_profile)
            v_gus = float(v_fate.get("gus_score") or 0.0)
            v_koc = float(v_agro_blk.get("log_koc") or v_fate.get("log_koc") or 0.0)
            v_tfa = bool(v_fate.get("tfa_precursor") or v_fate.get("triazole_precursor"))

            d_clogp = float(v_desc["clogp"]) - float(p_desc["clogp"])
            d_tpsa = float(v_desc["tpsa"]) - float(p_desc["tpsa"])
            d_qed = float(v_desc["qed"]) - float(p_desc["qed"])
            d_esol = float(v_sol["esol_logs"]) - float(p_sol["esol_logs"])
            d_agro = v_agro - p_agro
            d_gus = v_gus - p_gus
            d_alerts = len(v_alerts) - len(p_alerts)

            tags: List[str] = []
            if p_tfa and not v_tfa:
                tags.append("TFA Removed")
            if d_alerts < 0:
                tags.append(f"{d_alerts} Alert(s)")
            if d_clogp <= -0.4:
                tags.append("↓ cLogP")
            if d_esol >= 0.4:
                tags.append("+Solubility")
            if d_qed >= 0.04:
                tags.append("+QED")
            if is_agro and d_agro >= 3.0:
                tags.append("+Agro Fit")
            if is_agro and d_gus <= -0.25:
                tags.append("↓ GUS")
            if float(v_desc["sa_score"]) <= float(p_desc["sa_score"]) - 0.25:
                tags.append("Easier Synth")

            if is_agro:
                rank_score = (
                    (d_agro * 1.4)
                    - (d_gus * 8.0)
                    + (18.0 if (p_tfa and not v_tfa) else 0.0)
                    - (d_alerts * 12.0)
                    + (d_qed * 15.0)
                )
            else:
                rank_score = (
                    (d_qed * 45.0)
                    + (d_esol * 6.0)
                    - (max(0.0, float(v_desc["clogp"]) - 3.5) * 4.0)
                    + (max(0.0, float(p_desc["clogp"]) - float(v_desc["clogp"])) * 3.0 if float(p_desc["clogp"]) > 3.5 else 0.0)
                    - (d_alerts * 15.0)
                    - ((float(v_desc["sa_score"]) - float(p_desc["sa_score"])) * 3.0)
                )

            candidates.append(
                {
                    "name": f"{rule['label']}" + (f" #{added_this_rule + 1}" if added_this_rule > 0 else ""),
                    "transform_label": rule["label"],
                    "category": rule["category"],
                    "rationale": rule["rationale"],
                    "canonical_smiles": v_prof["canonical_smiles"],
                    "svg": render_svg(v_prof["mol"], width=220, height=130),
                    "mw": round(float(v_desc["mw"]), 1),
                    "clogp": round(float(v_desc["clogp"]), 2),
                    "tpsa": round(float(v_desc["tpsa"]), 1),
                    "qed": round(float(v_desc["qed"]), 2),
                    "sa_score": round(float(v_desc["sa_score"]), 2),
                    "cns_mpo": round(float(v_desc["cns_mpo"]), 2),
                    "esol_logs": round(float(v_sol["esol_logs"]), 2),
                    "agro_score": round(v_agro, 1),
                    "gus_score": round(v_gus, 2),
                    "log_koc": round(v_koc, 2),
                    "tfa_precursor": v_tfa,
                    "alerts_count": len(v_alerts),
                    "delta_clogp": round(d_clogp, 2),
                    "delta_tpsa": round(d_tpsa, 1),
                    "delta_qed": round(d_qed, 2),
                    "delta_esol": round(d_esol, 2),
                    "delta_agro": round(d_agro, 1),
                    "delta_gus": round(d_gus, 2),
                    "improvement_tags": tags[:4],
                    "rank_score": round(rank_score, 2),
                }
            )
            added_this_rule += 1

    candidates.sort(key=lambda c: c["rank_score"], reverse=True)
    capped = candidates[: max(4, min(36, int(max_variants)))]

    parent_summary = {
        "name": parent_prof["name"],
        "canonical_smiles": p_canon,
        "svg": render_svg(p_mol, width=220, height=130),
        "mw": round(float(p_desc["mw"]), 1),
        "clogp": round(float(p_desc["clogp"]), 2),
        "tpsa": round(float(p_desc["tpsa"]), 1),
        "qed": round(float(p_desc["qed"]), 2),
        "sa_score": round(float(p_desc["sa_score"]), 2),
        "esol_logs": round(float(p_sol["esol_logs"]), 2),
        "agro_score": round(p_agro, 1),
        "gus_score": round(p_gus, 2),
        "log_koc": round(p_koc, 2),
        "alerts_count": len(p_alerts),
        "tfa_precursor": p_tfa,
    }

    plain = (
        f"Generated {len(capped)} instant RDKit bioisostere & soft-spot swaps for {parent_prof['name']} (zero LLM cost). "
        + (f"Top ranked: {capped[0]['transform_label']} ({', '.join(capped[0]['improvement_tags']) or 'balanced analog'})." if capped else "No SMARTS rules matched this scaffold.")
    )
    detail = f"Compiled {len(_COMPILED_RULES)} SMARTS rules · Total unique hits={len(candidates)} · Returned={len(capped)} · Domain={domain_profile}."

    return {
        "parent": parent_summary,
        "total_generated": len(candidates),
        "variants": capped,
        "plain_summary": plain,
        "chemist_detail": detail,
    }
