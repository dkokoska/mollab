import math
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem

from .chem import compute_full_rdkit_profile
from .plant_translation import assess_plant_metabolism, diagnose_in_vitro_to_plant


_ACID_MASKS: List[Dict[str, str]] = [
    {
        "id": "methyl_ester",
        "label": "Methyl Ester (-COOMe)",
        "mask_group": "Alkyl Ester (Short)",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OC",
        "plain_note": "Smallest ester cap: enters leaf wax fast, but high vapor volatility risks off-target drift.",
    },
    {
        "id": "ethyl_ester",
        "label": "Ethyl Ester (-COOEt)",
        "mask_group": "Alkyl Ester (Short)",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OCC",
        "plain_note": "Classic laboratory pro-herbicide ester with strong cuticle uptake and moderate volatility.",
    },
    {
        "id": "isopropyl_ester",
        "label": "Isopropyl Ester (-COOiPr)",
        "mask_group": "Branched Ester",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OC(C)C",
        "plain_note": "Branched isopropyl ester balances leaf permeation and slower aqueous spray hydrolysis.",
    },
    {
        "id": "butyl_ester",
        "label": "n-Butyl Ester (-COOBu)",
        "mask_group": "Medium Ester",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OCCCC",
        "plain_note": "Heavier butyl ester reduces vapor drift relative to methyl/ethyl while boosting cuticle partition.",
    },
    {
        "id": "butoxyethyl_ester",
        "label": "2-Butoxyethyl Ester (Low-Drift Standard)",
        "mask_group": "Glycol Ether Ester",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OCCOCCCC",
        "plain_note": "Extra ether oxygen + heavy chain anchors low vapor drift while staying rainfast and cleaving cleanly inside the leaf.",
    },
    {
        "id": "ethylhexyl_ester",
        "label": "2-Ethylhexyl Ester (Low-Volatility Field)",
        "mask_group": "Heavy Branched Ester",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OCC(CC)CCCC",
        "plain_note": "Commercial low-volatility pro-herbicide cap (like 2,4-D 2-EHE) designed to prevent neighbor crop vapor drift.",
    },
    {
        "id": "acetoxymethyl_ester",
        "label": "Acetoxymethyl Ester (POM / Fast Release)",
        "mask_group": "Acyloxyalkyl Pro-Ester",
        "smarts": "[C:1](=[O:2])[OX2H1]>>[C:1](=[O:2])OCOC(=O)C",
        "plain_note": "Polar esterase trigger releases the free acid ultra-fast inside cells while adding extra H-bond acceptors that suppress volatility.",
    },
]

_PHENOL_MASKS: List[Dict[str, str]] = [
    {
        "id": "phenol_acetate",
        "label": "Phenolic Acetate (-OAc)",
        "mask_group": "Ester Mask",
        "smarts": "[c:1][OX2H1]>>[c:1]OC(=O)C",
        "plain_note": "Temporarily shields the reactive phenol -OH from instant plant UGT sugar-tagging until inside target cells.",
    },
    {
        "id": "phenol_pivalate",
        "label": "Phenolic Pivalate (-OPiv)",
        "mask_group": "Hindered Ester Mask",
        "smarts": "[c:1][OX2H1]>>[c:1]OC(=O)C(C)(C)C",
        "plain_note": "Bulky pivaloyl shield slows premature tank/surface breakdown while raising cuticle uptake.",
    },
    {
        "id": "phenol_ethyl_carbonate",
        "label": "Ethyl Carbonate Pro-Mask (-OCOOEt)",
        "mask_group": "Carbonate Pro-Drug",
        "smarts": "[c:1][OX2H1]>>[c:1]OC(=O)OCC",
        "plain_note": "Carbonate mask lowers H-bond donors for cleaner wax passage and cleanly releases phenol + CO2 in planta.",
    },
    {
        "id": "phenol_dimethyl_carbamate",
        "label": "Dimethyl Carbamate (-OCONMe2)",
        "mask_group": "Carbamate Slow Release",
        "smarts": "[c:1][OX2H1]>>[c:1]OC(=O)N(C)C",
        "plain_note": "Blocks UGT conjugation longest; slows cleavage for prolonged foliar residual control.",
    },
]

_ANILINE_MASKS: List[Dict[str, str]] = [
    {
        "id": "aniline_acetamide",
        "label": "N-Acetamide Mask (-NHAc)",
        "mask_group": "Amide Pro-Form",
        "smarts": "[c:1][NX3H2]>>[c:1]NC(=O)C",
        "plain_note": "Shields free aniline from fast plant N-glucosylation while keeping volatility low.",
    },
    {
        "id": "aniline_methyl_carbamate",
        "label": "Methyl Carbamate (-NHCOOMe)",
        "mask_group": "Carbamate Pro-Form",
        "smarts": "[c:1][NX3H2]>>[c:1]NC(=O)OC",
        "plain_note": "Reduces aniline polarity & basicity for cleaner cuticle transit before amidase activation.",
    },
    {
        "id": "aniline_ethyl_carbamate",
        "label": "Ethyl Carbamate (-NHCOOEt)",
        "mask_group": "Carbamate Pro-Form",
        "smarts": "[c:1][NX3H2]>>[c:1]NC(=O)OCC",
        "plain_note": "Balances lipophilic cuticular entry and low-drift molecular weight.",
    },
]


def estimate_vapor_drift(profile: Dict[str, Any]) -> Dict[str, Any]:
    """Estimate foliar vapor pressure (mPa) and off-target volatility drift hazard."""
    desc = profile.get("descriptors") or {}
    ion = profile.get("ionization") or {}

    mw = float(desc.get("mw", 260.0))
    tpsa = float(desc.get("tpsa", 45.0))
    hbd = int(desc.get("hbd", 0))
    rotb = int(desc.get("rotb", 3))
    ion_type = str(ion.get("ionization_type") or "neutral").lower()

    if ion_type in {"acid", "zwitterion"}:
        # Ionizable salts/acids have very low ambient vapor volatility compared to neutral esters
        log10_vp = max(-5.0, min(-0.6, 1.4 - 0.012 * mw - 0.03 * tpsa))
    else:
        log10_vp = 6.9 - 0.0175 * mw - 0.028 * tpsa - 0.75 * hbd - 0.05 * rotb
        log10_vp = max(-5.0, min(4.5, log10_vp))

    vp_mpa = 10.0 ** log10_vp
    if vp_mpa >= 15.0:
        risk = "High"
        plain = f"High Vapor Drift Warning (~{vp_mpa:.1f} mPa): light ester evaporates easily on warm days and can drift onto neighboring sensitive crops."
    elif vp_mpa >= 2.0:
        risk = "Moderate"
        plain = f"Moderate Volatility (~{vp_mpa:.2f} mPa): avoid spraying in high midday heat or temperature inversions."
    else:
        risk = "Low"
        plain = f"Low Vapor Drift (~{vp_mpa:.2f} mPa): stays put on the treated leaf without meaningful off-target vapor movement."

    chemist = f"Est. VP ~ {vp_mpa:.3g} mPa (MW={mw:.1f}, TPSA={tpsa:.1f}, HBD={hbd}, ion='{ion_type}') -> {risk} drift risk."
    return {
        "est_vapor_pressure_mpa": round(float(vp_mpa), 3),
        "drift_risk_level": risk,
        "drift_plain_note": plain,
        "drift_chemist_note": chemist,
    }


def _apply_mask_smarts(mol: Chem.Mol, smarts: str) -> Optional[str]:
    try:
        rxn = AllChem.ReactionFromSmarts(smarts)
        prods = rxn.RunReactants((mol,))
        for tup in prods:
            if not tup:
                continue
            cand = Chem.Mol(tup[0])
            Chem.SanitizeMol(cand)
            return Chem.MolToSmiles(cand, isomericSmiles=True)
    except Exception:
        return None
    return None


def _barrier_score(diag: Dict[str, Any], barrier_id: str) -> float:
    for b in diag.get("barriers") or []:
        if b.get("id") == barrier_id:
            return float(b.get("score") or 50.0)
    return 50.0


def enumerate_pro_masks(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Generate cleavable pro-herbicide / pro-drug masks and rank translation vs. vapor drift risk."""
    raw_smiles = str(payload.get("smiles") or "").strip()
    raw_name = str(payload.get("name") or "").strip()
    if not raw_smiles:
        raise ValueError("SMILES is required.")

    met_in = assess_plant_metabolism(raw_smiles)
    pro_in = met_in["pro_herbicide"]
    re_masked_from_ester = bool(pro_in.get("detected") and pro_in.get("cleaved_acid_smiles"))

    # If user passed an existing pro-ester (e.g. 2,4-D Ethyl Ester), unmask to parent acid so we can optimize all esters!
    parent_smiles = str(pro_in["cleaved_acid_smiles"]) if re_masked_from_ester else met_in["canonical_smiles"]
    parent_mol = Chem.MolFromSmiles(parent_smiles)
    if parent_mol is None:
        raise ValueError(f"Could not parse parent SMILES: {parent_smiles}")

    parent_prof = compute_full_rdkit_profile(parent_smiles, name=raw_name or None, domain_profile="agro_herbicide")
    parent_name = (
        f"{raw_name} (Unmasked Active Acid)"
        if re_masked_from_ester and raw_name
        else (raw_name or parent_prof.get("name") or parent_smiles[:24])
    )

    acid_pat = Chem.MolFromSmarts("C(=O)[OX2H1]")
    phenol_pat = Chem.MolFromSmarts("[c][OX2H1]")
    aniline_pat = Chem.MolFromSmarts("[c][NX3H2]")

    mask_specs: List[Tuple[str, Dict[str, str]]] = []
    handles: List[str] = []
    if acid_pat is not None and parent_mol.HasSubstructMatch(acid_pat):
        handles.append("carboxylic_acid")
        mask_specs.extend([("carboxylic_acid", m) for m in _ACID_MASKS])
    elif phenol_pat is not None and parent_mol.HasSubstructMatch(phenol_pat):
        handles.append("phenol")
        mask_specs.extend([("phenol", m) for m in _PHENOL_MASKS])
    elif aniline_pat is not None and parent_mol.HasSubstructMatch(aniline_pat):
        handles.append("aniline")
        mask_specs.extend([("aniline", m) for m in _ANILINE_MASKS])

    diag_base_params = {
        "enzyme_ic50_nm": float(payload.get("enzyme_ic50_nm") or 15.0),
        "target_compartment": payload.get("target_compartment", "chloroplast_stroma"),
        "target_tissue": payload.get("target_tissue", "meristem_systemic"),
        "substrate_km_ratio": float(payload.get("substrate_km_ratio") if payload.get("substrate_km_ratio") is not None else 5.0),
        "application_mode": payload.get("application_mode", "foliar_spray"),
        "spray_rate_g_ha": float(payload.get("spray_rate_g_ha") or 100.0),
        "adjuvant": payload.get("adjuvant", "none"),
        "include_pro_ester_comparison": False,
    }

    parent_diag = diagnose_in_vitro_to_plant({**diag_base_params, "smiles": parent_smiles, "name": parent_name})
    parent_drift = estimate_vapor_drift(parent_prof)
    parent_margin = max(0.02, float(parent_diag["occupancy_metrics"]["occupancy_margin"]))
    parent_cuticle = _barrier_score(parent_diag, "cuticle_entry")

    parent_summary = {
        "id": "parent_unmasked",
        "label": "Unmasked Parent Active",
        "mask_group": "Free Active",
        "smiles": parent_diag["canonical_smiles"],
        "mw": parent_prof["descriptors"]["mw"],
        "clogp": parent_prof["descriptors"]["clogp"],
        "tpsa": parent_prof["descriptors"]["tpsa"],
        "overall_translation_score": parent_diag["overall_translation_score"],
        "cuticle_score": parent_cuticle,
        "occupancy_margin": parent_margin,
        "margin_fold_vs_parent": 1.0,
        "est_vapor_pressure_mpa": parent_drift["est_vapor_pressure_mpa"],
        "drift_risk_level": parent_drift["drift_risk_level"],
        "drift_plain_note": parent_drift["drift_plain_note"],
        "verdict_tag": "Unmasked Baseline",
        "plain_note": "Direct unmasked active molecule before pro-form optimization.",
        "composite_rank_score": parent_diag["overall_translation_score"],
    }

    seen_smiles = {parent_diag["canonical_smiles"]}
    candidates: List[Dict[str, Any]] = []

    for _handle, spec in mask_specs:
        cand_smi = _apply_mask_smarts(parent_mol, spec["smarts"])
        if not cand_smi or cand_smi in seen_smiles:
            continue
        seen_smiles.add(cand_smi)

        c_prof = compute_full_rdkit_profile(cand_smi, name=spec["label"], domain_profile="agro_herbicide")
        c_diag = diagnose_in_vitro_to_plant({**diag_base_params, "smiles": cand_smi, "name": spec["label"]})
        c_drift = estimate_vapor_drift(c_prof)

        c_margin = float(c_diag["occupancy_metrics"]["occupancy_margin"])
        c_cuticle = _barrier_score(c_diag, "cuticle_entry")
        c_clogp = float(c_prof["descriptors"]["clogp"])
        fold_vs_parent = round(c_margin / parent_margin, 2)

        drift_adj = 6.0 if c_drift["drift_risk_level"] == "Low" else (-9.0 if c_drift["drift_risk_level"] == "Moderate" else -24.0)
        wax_pen = -14.0 if c_clogp > 5.0 else (-6.0 if c_clogp > 4.4 else 0.0)
        rank_score = round(
            float(c_diag["overall_translation_score"])
            + 0.25 * c_cuticle
            + min(18.0, 10.0 * math.log10(max(0.2, fold_vs_parent) * 2.0))
            + drift_adj
            + wax_pen,
            1,
        )

        if c_drift["drift_risk_level"] == "High":
            tag = "High Drift Warning"
        elif c_clogp > 4.8:
            tag = "Wax Lock-Up Risk"
        elif c_drift["drift_risk_level"] == "Moderate":
            tag = "Moderate Volatility"
        else:
            tag = "Low-Drift Candidate"

        candidates.append(
            {
                "id": spec["id"],
                "label": spec["label"],
                "mask_group": spec["mask_group"],
                "smiles": c_diag["canonical_smiles"],
                "mw": c_prof["descriptors"]["mw"],
                "clogp": c_clogp,
                "tpsa": c_prof["descriptors"]["tpsa"],
                "overall_translation_score": c_diag["overall_translation_score"],
                "cuticle_score": c_cuticle,
                "occupancy_margin": round(c_margin, 2),
                "margin_fold_vs_parent": fold_vs_parent,
                "est_vapor_pressure_mpa": c_drift["est_vapor_pressure_mpa"],
                "drift_risk_level": c_drift["drift_risk_level"],
                "drift_plain_note": c_drift["drift_plain_note"],
                "verdict_tag": tag,
                "plain_note": spec["plain_note"],
                "composite_rank_score": rank_score,
            }
        )

    candidates.sort(key=lambda x: x["composite_rank_score"], reverse=True)
    if candidates and candidates[0]["drift_risk_level"] == "Low":
        candidates[0]["verdict_tag"] = "Best Overall (Low Drift)"
    elif candidates:
        candidates[0]["verdict_tag"] = f"Top Ranked ({candidates[0]['drift_risk_level']} Drift)"

    best = candidates[0] if candidates else None
    detected_handle = handles[0] if handles else "none"

    if best:
        layperson = (
            f"Adding a '{best['label']}' cap raises cuticle entry score from {parent_cuticle:.0f} to {best['cuticle_score']:.0f}/100 "
            f"and boosts effective internal target delivery ~{best['margin_fold_vs_parent']:.1f}x while keeping Vapor Drift {best['drift_risk_level'].upper()}."
        )
        chemist = (
            f"Detected handle '{detected_handle}' -> generated {len(candidates)} pro-forms. "
            f"Top balanced candidate: {best['label']} (cLogP={best['clogp']}, cuticle={best['cuticle_score']}/100, "
            f"VP={best['est_vapor_pressure_mpa']} mPa [{best['drift_risk_level']}], {best['margin_fold_vs_parent']}x margin vs. parent)."
        )
    else:
        layperson = (
            "No classic ester/phenol/aniline handle (-COOH, phenolic -OH, or aromatic -NH2) was found to attach a standard removable cap. "
            "Try methylated seed oil (MSO) formulation or check if Barrier 2 already passes cleanly."
        )
        chemist = "No -COOH, phenolic -OH, or primary aniline handle detected for standard ester/carbamate masking."

    return {
        "input_smiles": met_in["canonical_smiles"],
        "detected_handle": detected_handle,
        "re_masked_from_ester": re_masked_from_ester,
        "parent": parent_summary,
        "candidates": candidates,
        "best_candidate": best,
        "layperson_takeaway": layperson,
        "chemist_takeaway": chemist,
    }
