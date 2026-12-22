"""Environmental fate, degradate transformation tree, Tier-1 exposure/RQ, and EU/US/BR regulatory assessment."""

from __future__ import annotations

import math
import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem

from .admet import predict_admet, predict_admet_batch
from .chem import compute_full_rdkit_profile, standardize_smiles
from .db import load_cache, save_cache
from .hazard_datasets import screen_crop_hazard_datasets

_TFA_CANON = "O=C(O)C(F)(F)F"
_TRIAZOLE_CANON = "c1nc[nH]n1"

# Pre-compiled functional-group SMARTS for BIOWIN-inspired aerobic soil DT50 estimation
_DT50_ACCELERATORS: List[Tuple[str, float, Chem.Mol]] = []
for _lbl, _mult, _sma in (
    ("Carboxylic ester", 0.38, "[CX3](=O)[OX2][#6;!$(C=O)]"),
    ("Carbonate / anhydride", 0.35, "[OX2]C(=O)[OX2]"),
    ("Unsubstituted phenol", 0.68, "[OX2H]c1ccccc1"),
    ("Aliphatic alcohol", 0.72, "[CX4][OX2H]"),
    ("Carboxylic acid", 0.65, "C(=O)[OX2H]"),
    ("Aliphatic amide", 0.78, "[CX3](=O)[NX3][CX4]"),
    ("Carbamate", 0.60, "[OX2]C(=O)[NX3]"),
    ("Sulfonylurea", 0.70, "[SX4](=O)(=O)[NX3H1]C(=O)[NX3H1]"),
):
    _pat = Chem.MolFromSmarts(_sma)
    if _pat is not None:
        _DT50_ACCELERATORS.append((_lbl, _mult, _pat))

_PAT_C2F4 = Chem.MolFromSmarts("[CX4](F)(F)[CX4](F)(F)")
_PAT_CF3 = Chem.MolFromSmarts("[c,O,S,N][CX4](F)(F)F")
_PAT_TRIAZOLE = Chem.MolFromSmarts("c1ncnn1")
_PAT_TRIAZOLE_N_SUB = Chem.MolFromSmarts("[#6][n]1cncn1")
_PAT_ARYL_CL_BR = Chem.MolFromSmarts("[c][Cl,Br]")
_PAT_ARYL_F = Chem.MolFromSmarts("[c]F")
_PAT_QUAT_C = Chem.MolFromSmarts("[CX4;H0]([#6])([#6])([#6])[#6]")
_PAT_NITRO_AROM = Chem.MolFromSmarts("[c][N+](=O)[O-]")
_PAT_DIARYL_ETHER = Chem.MolFromSmarts("[c][OX2][c]")


def _safe_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    try:
        out = float(val)
        return None if (math.isnan(out) or math.isinf(out)) else out
    except Exception:
        return None


def _clean_frag_smiles(frag: Chem.Mol) -> Optional[Tuple[Chem.Mol, str]]:
    try:
        copy = Chem.Mol(frag)
        for atom in copy.GetAtoms():
            atom.SetAtomMapNum(0)
        Chem.SanitizeMol(copy)
        smi = Chem.MolToSmiles(copy, isomericSmiles=True, canonical=True)
        std_mol, canon, _, _ = standardize_smiles(smi)
        return std_mol, canon
    except Exception:
        return None


def _count_matches(mol: Chem.Mol, pat: Optional[Chem.Mol]) -> int:
    if mol is None or pat is None:
        return 0
    return len(mol.GetSubstructMatches(pat))


def estimate_soil_dt50(mol: Optional[Chem.Mol], desc: Dict[str, Any], canon_smiles: str = "") -> float:
    """Estimate aerobic soil DT50 (days) using BIOWIN-inspired functional group persistence factors."""
    if canon_smiles == _TFA_CANON:
        return 365.0
    if canon_smiles == _TRIAZOLE_CANON:
        return 190.0
    if mol is None:
        return 20.0

    rings = int(desc.get("rings", 0) or 0)
    dt50 = 14.0 * (1.0 + 0.12 * max(0, rings - 1))

    for _, mult, pat in _DT50_ACCELERATORS:
        if mol.HasSubstructMatch(pat):
            dt50 *= mult

    if _PAT_C2F4 is not None and mol.HasSubstructMatch(_PAT_C2F4):
        dt50 *= 8.5

    cf3_hits = _count_matches(mol, _PAT_CF3)
    if cf3_hits > 0:
        dt50 *= 2.4 ** min(cf3_hits, 2)

    if _PAT_TRIAZOLE is not None and mol.HasSubstructMatch(_PAT_TRIAZOLE):
        dt50 *= 3.0

    clbr_hits = _count_matches(mol, _PAT_ARYL_CL_BR)
    if clbr_hits > 0:
        dt50 *= 1.45 ** min(clbr_hits, 6)

    aryl_f_hits = _count_matches(mol, _PAT_ARYL_F)
    if aryl_f_hits > 0:
        dt50 *= 1.18 ** min(aryl_f_hits, 4)

    if _PAT_QUAT_C is not None and mol.HasSubstructMatch(_PAT_QUAT_C):
        dt50 *= 1.35
    if _PAT_NITRO_AROM is not None and mol.HasSubstructMatch(_PAT_NITRO_AROM):
        dt50 *= 1.55
    if _PAT_DIARYL_ETHER is not None and mol.HasSubstructMatch(_PAT_DIARYL_ETHER):
        dt50 *= 1.40

    if clbr_hits >= 3:
        dt50 = max(dt50, 135.0)

    return round(max(1.0, min(500.0, dt50)), 1)


def compute_log_koc_at_ph(
    clogp: float,
    acidic_pka: Optional[float],
    basic_pka: Optional[float],
    soil_ph: float,
    canon_smiles: str = "",
) -> float:
    """Compute soil organic-carbon sorption coefficient (log Koc) accounting for pH ionization."""
    if canon_smiles == _TFA_CANON:
        return 0.20

    log_koc_n = max(0.2, 0.54 * float(clogp) + 1.37)

    if acidic_pka is not None and (basic_pka is None or acidic_pka <= basic_pka):
        f_neutral = 1.0 / (1.0 + 10.0 ** (float(soil_ph) - float(acidic_pka)))
        log_koc_anion = max(0.0, log_koc_n - 1.35)
        koc_eff = f_neutral * (10.0 ** log_koc_n) + (1.0 - f_neutral) * (10.0 ** log_koc_anion)
        return round(max(0.0, math.log10(max(1e-6, koc_eff))), 2)

    if basic_pka is not None:
        f_cat = 1.0 / (1.0 + 10.0 ** (float(soil_ph) - float(basic_pka)))
        log_koc_cat = min(5.5, log_koc_n + 0.65)
        koc_eff = (1.0 - f_cat) * (10.0 ** log_koc_n) + f_cat * (10.0 ** log_koc_cat)
        return round(max(0.0, math.log10(max(1e-6, koc_eff))), 2)

    return round(log_koc_n, 2)


def compute_gus(dt50_days: float, log_koc: float) -> float:
    """Compute Gustafson Groundwater Ubiquity Score: GUS = log10(DT50) * (4 - log Koc)."""
    return round(math.log10(max(1.0, float(dt50_days))) * (4.0 - float(log_koc)), 2)


def classify_gus(gus: float) -> str:
    if gus > 2.8:
        return "High (Leacher)"
    if gus >= 1.8:
        return "Transition"
    return "Low (Non-Leacher)"


def classify_persistence(dt50_days: float) -> str:
    if dt50_days > 180.0:
        return "Very Persistent (vP)"
    if dt50_days > 120.0:
        return "Persistent (P)"
    if dt50_days > 40.0:
        return "Moderately Persistent"
    return "Non-Persistent"


def compute_environmental_fate_summary(
    mol: Optional[Chem.Mol],
    desc: Dict[str, Any],
    ion: Dict[str, Any],
    alerts: List[Dict[str, Any]],
    admet_raw: Optional[Dict[str, Any]] = None,
    endocrine_blk: Optional[Dict[str, Any]] = None,
    canon_smiles: str = "",
) -> Dict[str, Any]:
    """Compute soil DT50, pH-aware log Koc (5.0/6.5/7.5), GUS leaching index, and EU CLP PMT/PBT."""
    clogp = float(desc.get("clogp", 2.0))
    acidic_pka = _safe_float(ion.get("acidic_pka"))
    basic_pka = _safe_float(ion.get("basic_pka"))

    if not canon_smiles and mol is not None:
        try:
            canon_smiles = Chem.MolToSmiles(mol, isomericSmiles=True, canonical=True)
        except Exception:
            canon_smiles = ""

    dt50 = estimate_soil_dt50(mol, desc, canon_smiles=canon_smiles)
    persistence_class = classify_persistence(dt50)

    log_koc_ph5 = compute_log_koc_at_ph(clogp, acidic_pka, basic_pka, 5.0, canon_smiles)
    log_koc_ph65 = compute_log_koc_at_ph(clogp, acidic_pka, basic_pka, 6.5, canon_smiles)
    log_koc_ph75 = compute_log_koc_at_ph(clogp, acidic_pka, basic_pka, 7.5, canon_smiles)

    gus_score = compute_gus(dt50, log_koc_ph65)
    gus_class = classify_gus(gus_score)

    if gus_score > 2.8 or log_koc_ph65 < 1.5:
        leaching_risk = "High"
    elif gus_score >= 1.8 or log_koc_ph65 < 2.5:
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

    tfa_precursor = bool(
        canon_smiles == _TFA_CANON
        or (mol is not None and ((_PAT_CF3 and mol.HasSubstructMatch(_PAT_CF3)) or (_PAT_C2F4 and mol.HasSubstructMatch(_PAT_C2F4))))
    )
    triazole_precursor = bool(
        canon_smiles == _TRIAZOLE_CANON
        or (mol is not None and _PAT_TRIAZOLE is not None and mol.HasSubstructMatch(_PAT_TRIAZOLE))
    )

    is_vp = dt50 > 180.0
    is_p = dt50 > 120.0
    is_vm = log_koc_ph65 < 2.0
    is_m = log_koc_ph65 < 3.0
    is_vb = log_bcf >= 3.7
    is_b = log_bcf >= 3.3

    raw = admet_raw if isinstance(admet_raw, dict) else {}
    ames = _safe_float(raw.get("AMES"))
    carc = _safe_float(raw.get("Carcinogens_Lagunin"))
    ld50 = _safe_float(raw.get("LD50_Zhu"))
    ed_level = (endocrine_blk or {}).get("endocrine_risk_level") or "Unknown"
    ich_high = any(a.get("catalog") == "ICH M7" and a.get("severity") == "high" for a in (alerts or []))
    is_t = bool(
        ich_high
        or (ames is not None and ames >= 0.60)
        or (carc is not None and carc >= 0.50)
        or (ld50 is not None and ld50 >= 3.6)
        or ed_level == "High"
    )

    if is_vp and is_vm:
        pmt_status = "vPvM"
    elif is_p and is_m and is_t:
        pmt_status = "PMT"
    elif tfa_precursor:
        pmt_status = "vPvM Risk (TFA Degradate)"
    elif (is_p and is_m) or (is_vm and dt50 > 60.0):
        pmt_status = "Persistent / Mobile Watch"
    else:
        pmt_status = "Pass"

    if is_vp and is_vb:
        pbt_status = "vPvB"
    elif is_p and is_b and is_t:
        pbt_status = "PBT"
    elif log_bcf >= 3.0 or (is_p and log_bcf >= 2.3):
        pbt_status = "Bioaccum Watch"
    else:
        pbt_status = "Pass"

    return {
        "soil_dt50_days": dt50,
        "persistence_class": persistence_class,
        "log_koc": log_koc_ph65,
        "log_koc_ph5": log_koc_ph5,
        "log_koc_ph65": log_koc_ph65,
        "log_koc_ph75": log_koc_ph75,
        "gus_score": gus_score,
        "gus_class": gus_class,
        "leaching_risk": leaching_risk,
        "log_bcf": log_bcf,
        "aquatic_bioaccum_risk": aquatic_risk,
        "pmt_status": pmt_status,
        "pbt_status": pbt_status,
        "tfa_precursor": tfa_precursor,
        "triazole_precursor": triazole_precursor,
    }


# ── Environmental Degradate Tree Rules (enviPath / EAWAG-BBD inspired) ────────

# (pathway_id, category, label, description, reaction_smarts, priority)
_ENV_REACTION_SPECS: List[Tuple[str, str, str, str, str, int]] = [
    (
        "nitro_reduction",
        "microbial",
        "Anaerobic Soil Nitro Reduction",
        "Anaerobic sediment/soil nitroreductase reduction to aromatic amine (aniline).",
        "[c:1][N+](=O)[O-]>>[c:1][NH2]",
        10,
    ),
    (
        "phenoxy_ether_cleavage",
        "microbial",
        "Phenoxyalkanoic Ether Cleavage",
        "Microbial oxidative cleavage of phenoxyacetate side chain to chlorophenol.",
        "[c:1][OX2:2][CH2]C(=O)[OX2H]>>[c:1][OH:2]",
        9,
    ),
    (
        "sulfonylurea_cleavage",
        "hydrolysis",
        "Sulfonylurea Bridge Hydrolysis",
        "Acid/neutral hydrolysis of sulfonylurea bridge releasing sulfonamide & heteroarylamine.",
        "[SX4:1](=[O:2])(=[O:3])[NX3H1][CX3](=O)[NX3H1][c:4]>>[SX4:1](=[O:2])(=[O:3])[NH2].[c:4][NH2]",
        9,
    ),
    (
        "ester_hydrolysis",
        "hydrolysis",
        "Aqueous Ester Hydrolysis",
        "Abiotic & esterase cleavage of carboxylate ester to free acid and alcohol.",
        "[CX3:1](=[O:2])[OX2:3][#6;!$(C=O):4]>>[CX3:1](=[O:2])[OH].[#6:4][OH:3]",
        8,
    ),
    (
        "carbamate_hydrolysis",
        "hydrolysis",
        "Carbamate Hydrolysis",
        "Alkaline/microbial carbamate cleavage releasing phenol/oxime.",
        "[#6:1][OX2:2][CX3](=O)[NX3]>>[#6:1][OH:2]",
        8,
    ),
    (
        "phenylurea_hydrolysis",
        "hydrolysis",
        "Phenylurea Hydrolysis",
        "Soil microbial amidase cleavage of phenylurea to aromatic amine.",
        "[c:1][NX3H1][CX3](=O)[NX3]>>[c:1][NH2]",
        8,
    ),
    (
        "op_ester_hydrolysis",
        "hydrolysis",
        "Organophosphate Aryl Hydrolysis",
        "Hydrolytic P-O-aryl cleavage detoxifying organophosphate leaving phenol.",
        "[PX4](=[O,S])([OX2][#6])([OX2][#6])[OX2][c:1]>>[c:1][OH]",
        8,
    ),
    (
        "amide_hydrolysis",
        "hydrolysis",
        "Amide / Anilide Hydrolysis",
        "Microbial amidase hydrolysis yielding carboxylic acid & amine/aniline.",
        "[CX3:1](=[O:2])[NX3H1:3][#6:4]>>[CX3:1](=[O:2])[OH].[#6:4][NH2]",
        7,
    ),
    (
        "nitrile_hydration",
        "hydrolysis",
        "Nitrile Hydration (Soil)",
        "Nitrile hydratase conversion of cyano group to primary carboxamide.",
        "[#6:1][CX2]#[NX1]>>[#6:1]C(=O)N",
        6,
    ),
    (
        "aryl_o_dealkylation",
        "microbial",
        "Aryl O-Dealkylation",
        "Microbial cytochrome P450/monooxygenase O-demethylation/dealkylation to phenol.",
        "[c:1][OX2:2][CX4;H3,H2]>>[c:1][OH:2]",
        6,
    ),
    (
        "n_demethylation",
        "microbial",
        "Soil N-Demethylation",
        "Aerobic bacterial/fungal oxidative N-demethylation.",
        "[NX3;H0,H1;!$(N=*):1][CH3]>>[N:1]",
        6,
    ),
    (
        "sulfide_sulfoxide",
        "microbial",
        "Thioether -> Sulfoxide Oxidation",
        "Environmental oxidation of thioether to mobile sulfoxide degradate.",
        "[SX2:1]([#6:2])[#6:3]>>[SX3:1](=O)([#6:2])[#6:3]",
        7,
    ),
    (
        "sulfoxide_sulfone",
        "microbial",
        "Sulfoxide -> Sulfone Oxidation",
        "Secondary aerobic oxidation to polar persistent sulfone degradate.",
        "[SX3:1](=O)([#6:2])[#6:3]>>[SX4:1](=O)(=O)([#6:2])[#6:3]",
        6,
    ),
    (
        "diaryl_ether_photo",
        "photolysis",
        "Diaryl Ether Photolysis",
        "Aqueous UV photolytic cleavage of diaryl ether linkage.",
        "[c:1][OX2:2][c:3]>>[c:1][OH:2].[c:3][OH]",
        5,
    ),
    (
        "aryl_halide_photo",
        "photolysis",
        "Aryl Halide Photohydrolysis",
        "Sunlight-mediated dehalogenative hydroxylation on aryl ring.",
        "[c:1][Cl,Br]>>[c:1]O",
        4,
    ),
    (
        "aromatic_hydroxylation",
        "microbial",
        "Soil Monooxygenase Hydroxylation",
        "Aerobic soil microbial ring hydroxylation increasing polarity.",
        "[cH1:1]>>[c:1]O",
        3,
    ),
]

_COMPILED_ENV_REACTIONS: List[Tuple[str, str, str, str, Any, int]] = []
for _pid, _cat, _lbl, _desc, _sma, _prio in _ENV_REACTION_SPECS:
    _rxn = AllChem.ReactionFromSmarts(_sma)
    if _rxn is not None:
        _COMPILED_ENV_REACTIONS.append((_pid, _cat, _lbl, _desc, _rxn, _prio))


def _expand_reactions_one_step(
    source_mol: Chem.Mol,
    source_canon: str,
    seen: set[str],
    allow_hydroxylation: bool = True,
) -> List[Dict[str, Any]]:
    raw_hits: List[Dict[str, Any]] = []

    def _add_hit(
        mol_obj: Chem.Mol,
        canon: str,
        pathway_id: str,
        category: str,
        label: str,
        description: str,
        priority: int,
    ) -> None:
        if canon in seen or canon == source_canon:
            return
        heavy = mol_obj.GetNumHeavyAtoms()
        if heavy < 4 and canon not in (_TFA_CANON, _TRIAZOLE_CANON):
            return
        seen.add(canon)
        raw_hits.append(
            {
                "mol": mol_obj,
                "canonical_smiles": canon,
                "pathway_id": pathway_id,
                "pathway_category": category,
                "pathway_label": label,
                "pathway_description": description,
                "priority": priority,
            }
        )

    # Explicit EU regulatory marker cleavage rules: TFA & free 1,2,4-triazole
    if (_PAT_CF3 is not None and source_mol.HasSubstructMatch(_PAT_CF3)) or (
        _PAT_C2F4 is not None and source_mol.HasSubstructMatch(_PAT_C2F4)
    ):
        tfa_mol = Chem.MolFromSmiles(_TFA_CANON)
        if tfa_mol is not None:
            _add_hit(
                tfa_mol,
                _TFA_CANON,
                "tfa_mineralization",
                "photolysis",
                "CF3 Mineralization -> TFA",
                "Terminal oxidative/photolytic degradation of -CF3/-OCF3 motif releasing persistent trifluoroacetic acid (TFA).",
                12,
            )

    if _PAT_TRIAZOLE_N_SUB is not None and source_mol.HasSubstructMatch(_PAT_TRIAZOLE_N_SUB):
        tr_mol = Chem.MolFromSmiles(_TRIAZOLE_CANON)
        if tr_mol is not None:
            _add_hit(
                tr_mol,
                _TRIAZOLE_CANON,
                "triazole_release",
                "microbial",
                "1,2,4-Triazole Cleavage",
                "Microbial dealkylation releasing common triazole metabolite (1,2,4-triazole; EU groundwater/reprotox marker).",
                11,
            )

    for pid, cat, lbl, desc, rxn, prio in _COMPILED_ENV_REACTIONS:
        if pid == "aromatic_hydroxylation" and not allow_hydroxylation:
            continue
        try:
            products = rxn.RunReactants((source_mol,))
        except Exception:
            products = ()

        added_for_rule = 0
        for prod_tuple in products:
            for comp in prod_tuple:
                try:
                    frags = Chem.GetMolFrags(comp, asMols=True, sanitizeFrags=False)
                except Exception:
                    frags = (comp,)
                for frag in frags:
                    cleaned = _clean_frag_smiles(frag)
                    if cleaned is None:
                        continue
                    f_mol, f_canon = cleaned
                    before = len(seen)
                    _add_hit(f_mol, f_canon, pid, cat, lbl, desc, prio)
                    if len(seen) > before:
                        added_for_rule += 1
                    if pid == "aromatic_hydroxylation" and added_for_rule >= 1:
                        break
                if pid == "aromatic_hydroxylation" and added_for_rule >= 1:
                    break
            if pid == "aromatic_hydroxylation" and added_for_rule >= 1:
                break
            if added_for_rule >= 3:
                break

    raw_hits.sort(key=lambda h: h["priority"], reverse=True)
    return raw_hits


def predict_environmental_degradates(
    conn: sqlite3.Connection,
    parent_prof: Dict[str, Any],
    parent_mol: Chem.Mol,
    parent_fate: Dict[str, Any],
    *,
    soil_ph: float = 6.5,
    include_admet: bool = True,
    max_degradates: int = 12,
    domain_profile: str = "agro_herbicide",
) -> Tuple[List[Dict[str, Any]], int]:
    """Generate Gen-1 & Gen-2 soil/water/photolysis degradates and screen them for groundwater & tox traps."""
    from .agro import compute_endocrine_disruption
    from .alerts import evaluate_structural_alerts

    parent_canon = parent_prof["canonical_smiles"]
    parent_raw = (parent_prof.get("admet") or {}).get("raw") or {}
    parent_ames = _safe_float(parent_raw.get("AMES"))
    parent_ich = {
        a.get("description", "")
        for a in (parent_prof.get("alerts") or [])
        if a.get("catalog") == "ICH M7" and a.get("severity") == "high"
    }
    parent_high_alerts = {
        a.get("description", "")
        for a in (parent_prof.get("alerts") or [])
        if a.get("severity") == "high"
    }
    parent_gus = compute_gus(
        float(parent_fate["soil_dt50_days"]),
        compute_log_koc_at_ph(
            float(parent_prof["descriptors"]["clogp"]),
            _safe_float(parent_prof["ionization"].get("acidic_pka")),
            _safe_float(parent_prof["ionization"].get("basic_pka")),
            soil_ph,
            parent_canon,
        ),
    )

    seen: set[str] = {parent_canon}
    gen1_raw = _expand_reactions_one_step(parent_mol, parent_canon, seen, allow_hydroxylation=True)
    gen1_kept = gen1_raw[:8]

    gen2_kept: List[Dict[str, Any]] = []
    gen2_budget = max(0, max_degradates - len(gen1_kept))
    for g1 in gen1_kept[:4]:
        if len(gen2_kept) >= min(4, gen2_budget):
            break
        if g1["canonical_smiles"] in (_TFA_CANON, _TRIAZOLE_CANON):
            continue
        sub_hits = _expand_reactions_one_step(g1["mol"], g1["canonical_smiles"], seen, allow_hydroxylation=False)
        for sh in sub_hits[:2]:
            sh["parent_pathway"] = g1["pathway_label"]
            sh["generation"] = 2
            gen2_kept.append(sh)
            if len(gen2_kept) >= min(4, gen2_budget):
                break

    combined: List[Dict[str, Any]] = []
    for item in gen1_kept:
        item["generation"] = 1
        item["parent_pathway"] = "Parent"
        combined.append(item)
    for item in gen2_kept:
        combined.append(item)
    combined = combined[:max_degradates]

    deg_profiles: Dict[str, Dict[str, Any]] = {}
    deg_alerts: Dict[str, List[Dict[str, Any]]] = {}
    for item in combined:
        c_smi = item["canonical_smiles"]
        prof = compute_full_rdkit_profile(c_smi, conn=conn, domain_profile=domain_profile)
        d_mol = prof.pop("mol")
        al, _, _ = evaluate_structural_alerts(
            d_mol,
            conn=conn,
            domain_profile=domain_profile,
            include_per_alert_svg=False,
        )
        prof["alerts"] = al
        deg_profiles[c_smi] = prof
        deg_alerts[c_smi] = al

    admet_map: Dict[str, Dict[str, Any]] = {}
    if include_admet and combined:
        try:
            admet_map = predict_admet_batch(
                conn,
                [item["canonical_smiles"] for item in combined],
                profiles_by_smiles=deg_profiles,
            )
        except Exception:
            admet_map = {}

    degradates_out: List[Dict[str, Any]] = []
    trap_count = 0

    for item in combined:
        c_smi = item["canonical_smiles"]
        prof = deg_profiles[c_smi]
        desc = prof["descriptors"]
        ion = prof["ionization"]
        al = deg_alerts[c_smi]
        raw_admet = (admet_map.get(c_smi) or {}).get("raw") or {}
        ed_blk = compute_endocrine_disruption(raw_admet)
        mol_obj = item["mol"]

        fate = compute_environmental_fate_summary(
            mol_obj,
            desc,
            ion,
            al,
            admet_raw=raw_admet,
            endocrine_blk=ed_blk,
            canon_smiles=c_smi,
        )
        ph_log_koc = compute_log_koc_at_ph(
            float(desc["clogp"]),
            _safe_float(ion.get("acidic_pka")),
            _safe_float(ion.get("basic_pka")),
            soil_ph,
            c_smi,
        )
        ph_gus = compute_gus(float(fate["soil_dt50_days"]), ph_log_koc)
        ph_gus_class = classify_gus(ph_gus)

        ames_p = _safe_float(raw_admet.get("AMES"))
        dili_p = _safe_float(raw_admet.get("DILI"))
        carc_p = _safe_float(raw_admet.get("Carcinogens_Lagunin"))

        deg_ich = {
            a.get("description", "")
            for a in al
            if a.get("catalog") == "ICH M7" and a.get("severity") == "high"
        }
        deg_high = {a.get("description", "") for a in al if a.get("severity") == "high"}
        new_ich = sorted(deg_ich - parent_ich)
        new_high = sorted(deg_high - parent_high_alerts)

        is_tfa = c_smi == _TFA_CANON
        is_triazole = c_smi == _TRIAZOLE_CANON
        pmt_st = str(fate["pmt_status"])

        gw_rel = bool(ph_gus >= 2.2 or is_tfa or is_triazole)
        tox_rel = bool(
            deg_ich
            or (ames_p is not None and ames_p >= 0.55)
            or (carc_p is not None and carc_p >= 0.45)
            or ed_blk.get("endocrine_risk_level") == "High"
            or pmt_st in ("PMT", "vPvM")
        )

        trap_reasons: List[str] = []
        if new_ich:
            trap_reasons.append(f"New ICH M7 alert: {new_ich[0]}")
        elif new_high:
            trap_reasons.append(f"New high alert: {new_high[0]}")
        if ames_p is not None and ames_p >= 0.50 and (parent_ames is None or ames_p - parent_ames >= 0.15):
            trap_reasons.append(f"Mutagenicity jump (AMES {ames_p:.2f})")
        if is_tfa:
            trap_reasons.append("Persistent mobile TFA (EU vPvM / >0.1 ug/L risk)")
        elif is_triazole:
            trap_reasons.append("Persistent 1,2,4-triazole common metabolite")
        elif pmt_st in ("PMT", "vPvM") and str(parent_fate["pmt_status"]) not in ("PMT", "vPvM"):
            trap_reasons.append(f"Escalates to EU CLP {pmt_st}")
        elif ph_gus >= 2.5 and ph_gus >= parent_gus + 0.6:
            trap_reasons.append(f"Higher leaching mobility (GUS {ph_gus:.2f} vs parent {parent_gus:.2f})")

        worse = len(trap_reasons) > 0
        if worse:
            trap_count += 1

        display_name = (
            "Trifluoroacetic Acid (TFA)"
            if is_tfa
            else ("1,2,4-Triazole" if is_triazole else f"Deg-{len(degradates_out) + 1} ({item['pathway_label']})")
        )

        degradates_out.append(
            {
                "name": display_name,
                "generation": int(item["generation"]),
                "pathway_id": item["pathway_id"],
                "pathway_category": item["pathway_category"],
                "pathway_label": item["pathway_label"],
                "pathway_description": item["pathway_description"],
                "parent_pathway": item.get("parent_pathway", "Parent"),
                "canonical_smiles": c_smi,
                "svg": prof["svg"],
                "mw": float(desc["mw"]),
                "clogp": float(desc["clogp"]),
                "soil_dt50_days": float(fate["soil_dt50_days"]),
                "log_koc": ph_log_koc,
                "gus_score": ph_gus,
                "gus_class": ph_gus_class,
                "pmt_status": pmt_st,
                "pbt_status": str(fate["pbt_status"]),
                "alerts_count": len(al),
                "high_alerts_count": len(deg_high),
                "alert_tags": [f"{a.get('catalog')}: {a.get('description')}" for a in al[:4]],
                "ames_prob": round(ames_p, 3) if ames_p is not None else None,
                "dili_prob": round(dili_p, 3) if dili_p is not None else None,
                "carc_prob": round(carc_p, 3) if carc_p is not None else None,
                "endocrine_risk_level": str(ed_blk.get("endocrine_risk_level") or "Unknown"),
                "groundwater_relevant": gw_rel,
                "toxicologically_relevant": tox_rel,
                "worse_than_parent": worse,
                "trap_reasons": trap_reasons,
            }
        )

    return degradates_out, trap_count


# ── Tier-1 Exposure & Risk Quotient (RQ / TER) Simulator ─────────────────────


def _parse_mg_kg_value(text: str) -> Optional[float]:
    if not text:
        return None
    m = re.search(r"([0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)\s*(mg|ug|µg)\s*/\s*kg", text, flags=re.I)
    if not m:
        m = re.search(r"([0-9]+(?:\.[0-9]+)?)", text)
        if not m:
            return None
        val = _safe_float(m.group(1))
        return val
    val = _safe_float(m.group(1))
    if val is None:
        return None
    unit = (m.group(2) or "mg").lower()
    if unit in ("ug", "µg"):
        return val / 1000.0
    return val


def _interp_spray_drift(buffer_m: float) -> float:
    b = max(0.0, float(buffer_m))
    # Stepwise FOCUS-style surface water spray-drift reduction with buffer distance
    if b <= 1.0:
        return 0.0277
    if b <= 5.0:
        return 0.0277 - (b - 1.0) / 4.0 * (0.0277 - 0.0057)
    if b <= 10.0:
        return 0.0057 - (b - 5.0) / 5.0 * (0.0057 - 0.0029)
    if b <= 20.0:
        return 0.0029 - (b - 10.0) / 10.0 * (0.0029 - 0.0014)
    return max(0.0005, 0.0014 - (b - 20.0) * 0.00004)


def compute_tier1_exposure_and_risk(
    *,
    application_rate_g_ha: float,
    use_pattern: str,
    soil_ph: float,
    num_applications: int,
    buffer_zone_m: float,
    fate_summary: Dict[str, Any],
    desc: Dict[str, Any],
    ion: Dict[str, Any],
    alerts: List[Dict[str, Any]],
    hazard_ds: Dict[str, Any],
    admet_raw: Optional[Dict[str, Any]],
    canon_smiles: str,
    exp_anchors: Optional[Dict[str, Any]] = None,
    measured_anchors_out: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compute Tier-1 PECs, Aquatic TER/RQ, Honeybee HQ/BeeREX RQ, and Operator %AOEL/MoS."""
    rate = max(1.0, float(application_rate_g_ha))
    n_apps = max(1, min(6, int(num_applications)))
    pattern = (use_pattern or "foliar_spray").strip().lower()
    if pattern not in ("foliar_spray", "soil_incorporated", "seed_treatment"):
        pattern = "foliar_spray"

    mw = float(desc.get("mw", 300.0))
    clogp = float(desc.get("clogp", 2.0))
    dt50 = float(fate_summary["soil_dt50_days"])
    log_koc_ph = compute_log_koc_at_ph(
        clogp,
        _safe_float(ion.get("acidic_pka")),
        _safe_float(ion.get("basic_pka")),
        soil_ph,
        canon_smiles,
    )
    koc_delta = float(fate_summary.get("measured_log_koc_delta") or 0.0)
    if koc_delta:
        log_koc_ph = round(max(0.0, min(6.5, log_koc_ph + koc_delta)), 2)
    gus_ph = compute_gus(dt50, log_koc_ph)
    koc_val = max(1.0, 10.0 ** log_koc_ph)

    # Multi-application accumulation factor (~14-day spray interval)
    k_deg = math.log(2.0) / max(1.0, dt50)
    maf = sum(math.exp(-k_deg * 14.0 * i) for i in range(n_apps))
    rate_eff = rate * maf

    if pattern == "foliar_spray":
        drift_frac = _interp_spray_drift(buffer_zone_m)
        soil_interception = 0.65
        bee_exp_factor = 1.0
        op_factor = 1.0
    elif pattern == "seed_treatment":
        drift_frac = 0.0008
        soil_interception = 0.90
        bee_exp_factor = 0.15
        op_factor = 0.35
    else:  # soil_incorporated
        drift_frac = 0.0012
        soil_interception = 1.0
        bee_exp_factor = 0.05
        op_factor = 0.60

    runoff_frac = max(0.0005, min(0.025, 0.015 / (1.0 + koc_val / 350.0)))

    # Standard EU/US Tier-1 pond (10,000 m2 * 0.3 m depth = 3,000 m3 = 3e6 L -> 1 g/ha * 100% = 333.3 ug/L; 1 g = 1e6 ug)
    # 1 ha = 10,000 m2; pond depth 0.3 m -> 3,000,000 L -> (g/ha * 1e6 ug/g) / 3e6 L = g/ha * 0.3333 ug/L
    pec_sw_ug_l = round(rate_eff * (drift_frac + runoff_frac) * 0.3333, 3)

    # Top 5 cm soil layer (bulk density 1.5 kg/L -> 750,000 kg/ha -> 1 g/ha = 0.001333 mg/kg)
    pec_soil_mg_kg = round(rate_eff * soil_interception * 0.001333, 4)

    # Tier-1 groundwater concentration proxy (µg/L) driven by GUS and effective soil dose
    if fate_summary.get("tfa_precursor"):
        gw_factor = max(0.0018, 0.0025 if gus_ph > 2.0 else 0.0018)
    elif gus_ph > 2.8:
        gw_factor = 0.0015 + 0.0012 * min(3.0, gus_ph - 2.8)
    elif gus_ph >= 1.8:
        gw_factor = 0.0003 + 0.0012 * (gus_ph - 1.8)
    else:
        gw_factor = max(0.00002, 0.0003 * max(0.05, gus_ph / 1.8))
    pec_gw_ug_l = round(rate_eff * soil_interception * gw_factor, 4)

    # ── Aquatic Ecotox Anchor ────────────────────────────────────────────────
    ecotox_blk = (hazard_ds or {}).get("epa_ecotox") or {}
    exact_eco = ecotox_blk.get("exact_match")
    min_aq_mg_l: Optional[float] = None
    aq_source = "Narcosis QSAR (cLogP)"
    if isinstance(exact_eco, dict) and _safe_float(exact_eco.get("min_aquatic_mg_l")):
        min_aq_mg_l = float(exact_eco["min_aquatic_mg_l"])
        aq_source = f"EPA ECOTOX Exact ({exact_eco.get('chemical_name') or 'DB'})"
    else:
        for nb in ecotox_blk.get("neighbors") or []:
            if float(nb.get("tanimoto") or 0.0) >= 0.55 and _safe_float(nb.get("min_aquatic_mg_l")):
                min_aq_mg_l = float(nb["min_aquatic_mg_l"])
                aq_source = f"EPA ECOTOX Analog ({nb.get('chemical_name')}, {int(round(float(nb['tanimoto'])*100))}%)"
                break
    if min_aq_mg_l is None:
        qsar_mmol_l = 10.0 ** (-0.85 * clogp + 1.55)
        min_aq_mg_l = round(max(0.001, min(500.0, qsar_mmol_l * mw)), 4)

    aq_anchor = (exp_anchors or {}).get("aquatic_ec50_mg_l")
    if isinstance(aq_anchor, dict) and _safe_float(aq_anchor.get("value")):
        baseline_aq = f"{min_aq_mg_l} mg/L ({aq_source})"
        min_aq_mg_l = float(aq_anchor["value"])
        aq_gl = f" ({aq_anchor['guideline']})" if aq_anchor.get("guideline") else ""
        aq_source = f"{aq_anchor['source_badge']}{aq_gl}"
        if measured_anchors_out is not None:
            measured_anchors_out.append(
                {
                    "parameter": "Aquatic Acute EC50/LC50",
                    "measured_value": f"{min_aq_mg_l} mg/L",
                    "in_silico_value": baseline_aq,
                    "unit": "mg/L",
                    "source_badge": str(aq_anchor.get("source_badge") or "EXPERIMENTAL"),
                    "klimisch": str(aq_anchor.get("klimisch") or ""),
                    "guideline": str(aq_anchor.get("guideline") or ""),
                }
            )

    pec_sw_mg_l = max(pec_sw_ug_l / 1000.0, 1e-9)
    aquatic_ter = round(min(99999.0, float(min_aq_mg_l) / pec_sw_mg_l), 2)
    aquatic_rq = round(pec_sw_mg_l / max(float(min_aq_mg_l), 1e-9), 4)
    if aquatic_ter < 10.0:
        aquatic_status = "High Risk"
    elif aquatic_ter < 100.0 or aquatic_rq >= 0.05:
        aquatic_status = "Mitigation Needed"
    else:
        aquatic_status = "Pass"

    # ── Pollinator Honeybee Contact HQ (EFSA) & BeeREX RQ (EPA) ──────────────
    bee_blk = (hazard_ds or {}).get("bee_toxicity") or {}
    bee_exact = bee_blk.get("exact_match")
    bee_prob = _safe_float(bee_blk.get("ml_toxic_prob"))
    bee_alert_high = any(
        a.get("severity") == "high"
        and any(tok in (a.get("description") or "") for tok in ("Neonicotinoid", "Organophosphate", "Pyrethroid"))
        for a in (alerts or [])
    )
    if isinstance(bee_exact, dict):
        if bee_exact.get("epa_toxic") or bee_exact.get("ppdb_level") == 2:
            bee_ld50 = 0.5
        elif bee_exact.get("ppdb_level") == 1:
            bee_ld50 = 15.0
        else:
            bee_ld50 = 100.0
        bee_source = f"ApisTox Exact ({bee_exact.get('ppdb_label') or 'Experimental'})"
    elif bee_alert_high:
        bee_ld50 = 0.5
        bee_source = "Insecticide / Pollinator SMARTS Alert"
    elif bee_prob is not None:
        if bee_prob >= 0.65:
            bee_ld50 = 1.5
        elif bee_prob >= 0.40:
            bee_ld50 = 18.0
        else:
            bee_ld50 = 80.0
        bee_source = f"ApisTox ML ({int(round(bee_prob * 100))}% toxic prob)"
    else:
        bee_ld50 = 80.0
        bee_source = "Baseline Heuristic"

    bee_anchor = (exp_anchors or {}).get("bee_ld50_ug_bee")
    if isinstance(bee_anchor, dict) and _safe_float(bee_anchor.get("value")):
        baseline_bee = f"{bee_ld50} µg/bee ({bee_source})"
        bee_ld50 = float(bee_anchor["value"])
        bee_gl = f" ({bee_anchor['guideline']})" if bee_anchor.get("guideline") else ""
        bee_source = f"{bee_anchor['source_badge']}{bee_gl}"
        if measured_anchors_out is not None:
            measured_anchors_out.append(
                {
                    "parameter": "Honeybee Acute LD50",
                    "measured_value": f"{bee_ld50} µg/bee",
                    "in_silico_value": baseline_bee,
                    "unit": "µg/bee",
                    "source_badge": str(bee_anchor.get("source_badge") or "EXPERIMENTAL"),
                    "klimisch": str(bee_anchor.get("klimisch") or ""),
                    "guideline": str(bee_anchor.get("guideline") or ""),
                }
            )

    bee_hq = round((rate * bee_exp_factor) / bee_ld50, 2)
    bee_rq_epa = round((rate * 0.000892 * 2.7 * bee_exp_factor) / bee_ld50, 3)
    if bee_hq >= 200.0 or bee_rq_epa >= 0.4:
        bee_status = "High Risk"
    elif bee_hq >= 50.0 or bee_rq_epa >= 0.1:
        bee_status = "Caution"
    else:
        bee_status = "Low Risk"

    # ── Operator Exposure Margin (AOEL / PBPK-linked Dermal Absorption) ──────
    efsa_exact = ((hazard_ds or {}).get("efsa_regulatory") or {}).get("exact_match")
    aoel_mg_kg_day: Optional[float] = None
    aoel_source = "Default Tier-1 Prior (0.05 mg/kg/d)"
    if isinstance(efsa_exact, dict):
        parsed_aoel = _parse_mg_kg_value(str(efsa_exact.get("aoel_text") or ""))
        if parsed_aoel and parsed_aoel > 0:
            aoel_mg_kg_day = parsed_aoel
            aoel_source = f"EFSA AOEL ({efsa_exact.get('aoel_text')})"
        else:
            parsed_adi = _parse_mg_kg_value(str(efsa_exact.get("adi_text") or ""))
            if parsed_adi and parsed_adi > 0:
                aoel_mg_kg_day = parsed_adi
                aoel_source = f"EFSA ADI Proxy ({efsa_exact.get('adi_text')})"

    if aoel_mg_kg_day is None:
        raw = admet_raw if isinstance(admet_raw, dict) else {}
        ld50_zhu = _safe_float(raw.get("LD50_Zhu"))
        if ld50_zhu is not None:
            ld50_mg_kg = (10.0 ** (-ld50_zhu)) * mw * 1000.0
            aoel_mg_kg_day = round(max(0.005, min(1.5, ld50_mg_kg / 5000.0)), 4)
            aoel_source = f"ADMET-AI LD50_Zhu Surrogate (~{ld50_mg_kg:.0f} mg/kg)"
        else:
            aoel_mg_kg_day = 0.05

    dermal_abs = 0.25 if (1.0 <= clogp <= 4.0 and mw <= 500.0) else 0.10
    operator_dose_mg_kg_day = round(rate * 0.00025 * dermal_abs * op_factor, 6)
    operator_pct_aoel = round(100.0 * operator_dose_mg_kg_day / max(aoel_mg_kg_day, 1e-6), 1)
    operator_mos = round(aoel_mg_kg_day / max(operator_dose_mg_kg_day, 1e-9), 2)

    if operator_pct_aoel > 100.0:
        operator_status = "Exceeds AOEL"
    elif operator_pct_aoel > 50.0:
        operator_status = "Marginal (Enhanced PPE)"
    else:
        operator_status = "Pass"

    return {
        "application_rate_g_ha": round(rate, 1),
        "use_pattern": pattern,
        "soil_ph": round(float(soil_ph), 2),
        "num_applications": n_apps,
        "buffer_zone_m": round(float(buffer_zone_m), 1),
        "effective_rate_g_ha": round(rate_eff, 1),
        "soil_dt50_days": dt50,
        "log_koc_at_ph": log_koc_ph,
        "gus_at_ph": gus_ph,
        "gus_class_at_ph": classify_gus(gus_ph),
        "pec_surface_water_ug_l": pec_sw_ug_l,
        "pec_soil_mg_kg": pec_soil_mg_kg,
        "pec_groundwater_ug_l": pec_gw_ug_l,
        "aquatic_ec50_mg_l": round(float(min_aq_mg_l), 4),
        "aquatic_endpoint_source": aq_source,
        "aquatic_ter": aquatic_ter,
        "aquatic_rq": aquatic_rq,
        "aquatic_status": aquatic_status,
        "bee_ld50_ug_bee": bee_ld50,
        "bee_endpoint_source": bee_source,
        "bee_hq_efsa": bee_hq,
        "bee_rq_beerex": bee_rq_epa,
        "bee_status": bee_status,
        "aoel_mg_kg_day": round(float(aoel_mg_kg_day), 4),
        "aoel_source": aoel_source,
        "dermal_absorption_pct": round(dermal_abs * 100.0, 1),
        "operator_dose_mg_kg_day": operator_dose_mg_kg_day,
        "operator_pct_aoel": operator_pct_aoel,
        "operator_mos": operator_mos,
        "operator_status": operator_status,
    }


# ── Multi-Jurisdiction Regulatory Scorecard (EU / US EPA / Brazil) ───────────


def build_jurisdiction_scorecard(
    *,
    fate_summary: Dict[str, Any],
    exposure: Dict[str, Any],
    degradates: List[Dict[str, Any]],
    alerts: List[Dict[str, Any]],
    admet_raw: Optional[Dict[str, Any]],
    endocrine_blk: Dict[str, Any],
    hazard_ds: Dict[str, Any],
    agro_blk: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]], List[str]]:
    raw = admet_raw if isinstance(admet_raw, dict) else {}
    ames = _safe_float(raw.get("AMES"))
    carc = _safe_float(raw.get("Carcinogens_Lagunin"))
    ld50_zhu = _safe_float(raw.get("LD50_Zhu"))
    ed_lvl = str(endocrine_blk.get("endocrine_risk_level") or "Unknown")

    ich_high = any(a.get("catalog") == "ICH M7" and a.get("severity") == "high" for a in alerts)
    mutagen_risk = ich_high or (ames is not None and ames >= 0.60)
    carc_high = carc is not None and carc >= 0.60
    carc_mod = carc is not None and carc >= 0.45
    ed_high = ed_lvl == "High"
    ed_mod = ed_lvl == "Moderate"

    pmt_st = str(fate_summary["pmt_status"])
    pbt_st = str(fate_summary["pbt_status"])
    tfa_prec = bool(fate_summary.get("tfa_precursor"))
    tri_prec = bool(fate_summary.get("triazole_precursor"))
    efsa_banned = bool(((hazard_ds or {}).get("efsa_regulatory") or {}).get("banned_or_flagged_proximity"))

    gw_traps = [d for d in degradates if d.get("worse_than_parent") and d.get("groundwater_relevant")]
    tox_traps = [d for d in degradates if d.get("worse_than_parent") and d.get("toxicologically_relevant")]
    pec_gw = float(exposure["pec_groundwater_ug_l"])

    # 1. European Union (Reg 1107/2009 + CLP 2023 PMT/vPvM)
    eu_triggers: List[str] = []
    eu_kill = False
    eu_mitigate = False
    if efsa_banned:
        eu_triggers.append("EFSA / EU Watchlist Non-Approved or CfS match")
        eu_kill = True
    if mutagen_risk:
        eu_triggers.append("CMR 1A/1B Mutagenicity cut-off signal")
        eu_kill = True
    if carc_high:
        eu_triggers.append(f"CMR Carcinogenicity signal ({carc:.2f})")
        eu_kill = True
    if ed_high:
        eu_triggers.append("Endocrine Disruption cut-off (Tox21 High)")
        eu_kill = True
    if pbt_st in ("PBT", "vPvB"):
        eu_triggers.append(f"EU {pbt_st} persistence/bioaccumulation cut-off")
        eu_kill = True
    if pmt_st in ("PMT", "vPvM", "vPvM Risk (TFA Degradate)"):
        eu_triggers.append(f"CLP 2023 {pmt_st}")
        eu_mitigate = True
        if pmt_st in ("PMT", "vPvM"):
            eu_kill = True
    if pec_gw >= 0.1 or gw_traps:
        eu_triggers.append(f"Groundwater > 0.1 ug/L metabolite/leaching flag (PECgw {pec_gw:.3f} ug/L)")
        eu_mitigate = True
    if tox_traps:
        eu_triggers.append(f"{len(tox_traps)} toxicologically relevant degradate(s)")
        eu_mitigate = True
    if exposure["aquatic_status"] != "Pass" or exposure["bee_status"] != "Low Risk" or exposure["operator_status"] != "Pass":
        eu_triggers.append("Tier-1 Ecotox TER or Operator AOEL mitigation needed")
        eu_mitigate = True
    if ed_mod or carc_mod:
        eu_triggers.append("Moderate ED / Carcinogenicity watch (CfS)")
        eu_mitigate = True

    eu_verdict = "Cut-Off Risk" if eu_kill else ("Mitigate / CfS" if eu_mitigate else "Go")
    eu_summary = (
        "Triggered EU 1107/2009 / CLP exclusion or severe groundwater cut-off criteria."
        if eu_kill
        else ("Approvable with FOCUS buffer zones, PPE, or metabolite justification." if eu_mitigate else "Clear across EU 1107/2009 cut-offs and Tier-1 fate/ecotox screens.")
    )

    # 2. US EPA (FIFRA / Endangered Species Act / BeeREX)
    us_triggers: List[str] = []
    us_high = False
    us_mit = False
    if exposure["aquatic_status"] == "High Risk":
        us_triggers.append(f"ESA Aquatic RQ {exposure['aquatic_rq']} (TER {exposure['aquatic_ter']} < 10)")
        us_high = True
    elif exposure["aquatic_status"] == "Mitigation Needed":
        us_triggers.append(f"ESA Spray-Drift Aquatic Buffer Needed (TER {exposure['aquatic_ter']})")
        us_mit = True
    if float(exposure["bee_rq_beerex"]) >= 0.4 or exposure["bee_status"] == "High Risk":
        us_triggers.append(f"BeeREX RQ {exposure['bee_rq_beerex']} >= 0.4 LOC (Pollinator label restriction)")
        us_high = True
    elif exposure["bee_status"] == "Caution":
        us_triggers.append("Moderate pollinator exposure caution")
        us_mit = True
    if carc_high or (ld50_zhu is not None and ld50_zhu >= 3.6):
        us_triggers.append("Mammalian acute Category I/II or cancer classification risk")
        us_high = True
    if float(exposure["gus_at_ph"]) > 2.8 or tfa_prec:
        us_triggers.append("Groundwater advisory / drinking-water aggregate assessment")
        us_mit = True
    if exposure["operator_status"] == "Exceeds AOEL":
        us_triggers.append(f"Operator MOE/AOEL exceeded ({exposure['operator_pct_aoel']}%) — closed-cab/PPE")
        us_high = True
    elif exposure["operator_status"] != "Pass":
        us_triggers.append("Additional handler PPE recommended")
        us_mit = True

    us_verdict = "High Risk" if us_high else ("Mitigation Likely" if us_mit else "Low Risk")
    us_summary = (
        "EPA FIFRA/ESA risk quotients exceed Levels of Concern; use-pattern/rate or structural redesign needed."
        if us_high
        else ("Manageable under FIFRA with drift buffers, application-timing labels, or PPE." if us_mit else "Passes Tier-1 EPA aquatic, BeeREX pollinator, and handler MoE LOCs.")
    )

    # 3. Brazil (Law 14.785/2023 — ANVISA / IBAMA / MAPA)
    # Estimate IBAMA Environmental Hazard Class I (Highly Hazardous) -> IV (Low Hazard)
    aq_ec50 = float(exposure["aquatic_ec50_mg_l"])
    dt50 = float(fate_summary["soil_dt50_days"])
    log_bcf = float(agro_blk.get("log_bcf", 1.0))
    if aq_ec50 < 0.5 or dt50 > 180.0 or log_bcf >= 3.3 or exposure["bee_status"] == "High Risk":
        ibama_class = "Class I (Highly Hazardous)"
    elif aq_ec50 < 5.0 or dt50 > 90.0 or float(exposure["gus_at_ph"]) > 2.8:
        ibama_class = "Class II (Very Hazardous)"
    elif aq_ec50 < 25.0 or dt50 > 40.0:
        ibama_class = "Class III (Hazardous)"
    else:
        ibama_class = "Class IV (Low Env. Hazard)"

    br_triggers: List[str] = [f"Estimated IBAMA {ibama_class}"]
    br_prohib = False
    br_rest = False
    if mutagen_risk or carc_high or ed_high:
        br_triggers.append("Law 14.785/2023 Art. 3 prohibition hazard (CMR/ED unmanageable risk)")
        br_prohib = True
    elif car_or_ed := (carc_mod or ed_mod):
        br_triggers.append("ANVISA toxicological tier-2 dossier scrutiny (ED/carcinogenicity)")
        br_rest = True
    if ibama_class.startswith("Class I"):
        br_triggers.append("IBAMA Class I non-target / persistence restriction")
        br_rest = True
    elif ibama_class.startswith("Class II"):
        br_triggers.append("IBAMA Class II environmental risk mitigation")
        br_rest = True

    br_verdict = "Prohibition Risk" if br_prohib else ("Restricted (Class I-II)" if br_rest else "Favorable")
    br_summary = (
        "Law 14.785/2023 unacceptable CMR/ED hazard risk likely blocks ANVISA registration unless remediated."
        if br_prohib
        else (f"{ibama_class} profile requires IBAMA environmental risk mitigation." if br_rest else f"Favorable ANVISA/IBAMA profile ({ibama_class}).")
    )

    verdicts = [
        {
            "jurisdiction": "EU",
            "framework": "EU Reg 1107/2009 + CLP 2023",
            "verdict": eu_verdict,
            "triggers": eu_triggers or ["All EU Tier-1 cut-offs and fate checks clear"],
            "summary": eu_summary,
        },
        {
            "jurisdiction": "US",
            "framework": "US EPA FIFRA / ESA / BeeREX",
            "verdict": us_verdict,
            "triggers": us_triggers or ["All EPA aquatic, BeeREX & handler LOCs clear"],
            "summary": us_summary,
        },
        {
            "jurisdiction": "Brazil",
            "framework": "Brazil Law 14.785/2023 (ANVISA / IBAMA)",
            "verdict": br_verdict,
            "triggers": br_triggers,
            "summary": br_summary,
        },
    ]

    studies: List[Dict[str, str]] = []
    if tfa_prec:
        studies.append(
            {
                "study": "Lysimeter / Soil Column TFA Leaching & Groundwater Monitoring",
                "trigger": "-CF3 / PFAS parent generates persistent mobile TFA degradate",
                "impact": "High Cost / Multi-year EU Art. 4 & groundwater relevance dossier required",
            }
        )
    if tri_prec:
        studies.append(
            {
                "study": "Triazole Derivative Metabolite (TDM) Soil & Crop Residue Package",
                "trigger": "1,2,4-Triazole core cleavage releases persistent TDM",
                "impact": "Moderate-High Cost / Cumulative dietary & groundwater TDM modeling",
            }
        )
    if exposure["bee_status"] in ("High Risk", "Caution"):
        studies.append(
            {
                "study": "OECD 237/245 Chronic Larval & Semi-Field Honeybee Tunnel/Brood Study",
                "trigger": f"Bee HQ {exposure['bee_hq_efsa']} / BeeREX RQ {exposure['bee_rq_beerex']}",
                "impact": "High Cost / Flowering-period label restrictions likely",
            }
        )
    if exposure["aquatic_status"] != "Pass":
        studies.append(
            {
                "study": "Higher-Tier Microcosm/Mesocosm & FOCUS Step 3-4 Vegetated Buffer Modeling",
                "trigger": f"Surface-water TER {exposure['aquatic_ter']} < 100",
                "impact": "Moderate Cost / 10-30 m no-spray aquatic buffer zone required",
            }
        )
    if ed_high or ed_mod:
        studies.append(
            {
                "study": "EFSA/ECHA EDSP Tier-2 Endocrine Battery (AMA + Lagomorph/Fish Full Life Cycle)",
                "trigger": f"Tox21 Endocrine signal ({ed_lvl})",
                "impact": "Very High Cost / 18-30 month program; consider removing ED pharmacophore",
            }
        )
    if gw_traps or tox_traps:
        studies.append(
            {
                "study": "EU SANCO/221/2000 Relevant Metabolite Genotoxicity (Ames/Micronucleus on Degradates)",
                "trigger": f"{len(gw_traps) + len(tox_traps)} degradate killer trap(s) detected",
                "impact": "Moderate-High Cost / Synthesis & OECD 471 Ames testing of isolated metabolites",
            }
        )
    if exposure["operator_status"] != "Pass":
        studies.append(
            {
                "study": "Human Skin In-Vitro Franz Diffusion (OECD 428) + Formulation PPE Validation",
                "trigger": f"Operator exposure {exposure['operator_pct_aoel']}% of AOEL",
                "impact": "Low-Moderate Cost / Refine dermal absorption below 25% default",
            }
        )

    mitigations: List[str] = []
    if tfa_prec:
        mitigations.append("Swap aryl/alkyl -CF3 or -OCF3 for -CHF2, -CF2H, -Cl, or -CN to avoid PFAS/TFA groundwater blocks.")
    if tox_traps:
        mitigations.append("Block anaerobic nitro reduction or amide cleavage releasing primary aromatic amines (use N-methyl/heteroaryl isosteres).")
    if exposure["aquatic_status"] != "Pass":
        mitigations.append("Reduce application rate, increase vegetative buffer (>=15 m), or adopt granular/seed-treatment delivery.")
    if float(exposure["gus_at_ph"]) > 2.8:
        mitigations.append("Raise neutral lipophilicity / attenuate strong carboxylic acidity to increase soil log Koc above 1.8.")
    if exposure["operator_status"] != "Pass":
        mitigations.append("Lower dermal flux (increase TPSA/MW or slow-release microencapsulation) and mandate closed-transfer/glove PPE.")
    if not mitigations:
        mitigations.append("Environmental fate, Tier-1 exposure, and multi-jurisdiction regulatory gates are favorable at this use rate.")

    return verdicts, studies, mitigations


def compute_ema_era_assessment(
    *,
    daily_dose_mg: float = 100.0,
    f_pen: float = 0.01,
    clogp: float = 2.0,
    soil_dt50_days: float = 30.0,
    log_koc_ph65: float = 2.0,
    min_aq_ec50_mg_l: float = 10.0,
    ec50_algae_mg_l: Optional[float] = None,
    ec50_daphnia_mg_l: Optional[float] = None,
    lc50_fish_mg_l: Optional[float] = None,
) -> Dict[str, Any]:
    """Compute EMA 2024 Phase I / Phase II Tier-A human pharmaceutical ERA (PEC_surfacewater, multi-trophic PNEC, GW & Sediment)."""
    dose = max(0.1, min(10000.0, float(daily_dose_mg)))
    fp = max(0.0001, min(0.5, float(f_pen)))
    w_inhab = 200.0  # L / inhabitant / day (EMA default)
    dilution = 10.0  # STP effluent dilution factor into surface water
    pec_sw_ug_l = (dose * fp) / (w_inhab * dilution) * 1000.0
    action_limit_ug_l = 0.01
    phase2_triggered = pec_sw_ug_l >= action_limit_ug_l
    pbt_screen_triggered = float(clogp) > 4.5

    # SimpleTreat-inspired STP removal % (sludge sorption from log Koc + biodeg from DT50)
    sorp_rem = max(0.0, min(65.0, (float(log_koc_ph65) - 1.5) * 20.0))
    bio_rem = max(0.0, min(70.0, 70.0 * math.exp(-float(soil_dt50_days) / 40.0)))
    stp_removal_pct = min(92.0, 100.0 * (1.0 - (1.0 - sorp_rem / 100.0) * (1.0 - bio_rem / 100.0)))
    pec_sw_refined_ug_l = pec_sw_ug_l * (1.0 - stp_removal_pct / 100.0)

    # Phase II Tier A multi-trophic PNEC_sw using default acute-to-chronic AF = 1000
    base_mg_l = max(0.000001, float(min_aq_ec50_mg_l))
    alg_mg_l = max(0.000001, float(ec50_algae_mg_l)) if ec50_algae_mg_l else base_mg_l * 1.15
    dap_mg_l = max(0.000001, float(ec50_daphnia_mg_l)) if ec50_daphnia_mg_l else base_mg_l * 1.0
    fsh_mg_l = max(0.000001, float(lc50_fish_mg_l)) if lc50_fish_mg_l else base_mg_l * 1.35

    pnec_algae_ug_l = (alg_mg_l * 1000.0) / 1000.0  # == mg/L numerically since *1000 / 1000
    pnec_daphnia_ug_l = (dap_mg_l * 1000.0) / 1000.0
    pnec_fish_ug_l = (fsh_mg_l * 1000.0) / 1000.0
    trophic_map = [
        ("Algae", pnec_algae_ug_l),
        ("Daphnia", pnec_daphnia_ug_l),
        ("Fish", pnec_fish_ug_l),
    ]
    limiting_trophic_level, pnec_sw_ug_l = min(trophic_map, key=lambda x: x[1])
    rq_phase2 = pec_sw_ug_l / max(pnec_sw_ug_l, 1e-6)
    rq_refined = pec_sw_refined_ug_l / max(pnec_sw_ug_l, 1e-6)

    # Groundwater screening: EMA default PEC_gw = 0.25 * PEC_sw
    pec_gw_ug_l = 0.25 * pec_sw_ug_l
    pnec_gw_ug_l = pnec_daphnia_ug_l
    rq_gw = pec_gw_ug_l / max(pnec_gw_ug_l, 1e-6)

    # Sediment EqP screening (EMA/TGD simplified suspended-matter partitioning)
    koc = 10.0 ** max(-1.0, min(7.0, float(log_koc_ph65)))
    eqp_factor = 0.05 * koc + 1.0
    pec_sed_ug_kg = pec_sw_refined_ug_l * eqp_factor
    pnec_sed_ug_kg = pnec_sw_ug_l * eqp_factor
    rq_sed = pec_sed_ug_kg / max(pnec_sed_ug_kg, 1e-6)
    if float(log_koc_ph65) >= 3.0:
        # EMA EqP factor of 10 applies to lipophilic substances for benthic ingestion route
        rq_sed *= 10.0

    required_oecd_studies: List[str] = []
    if phase2_triggered:
        required_oecd_studies.extend(
            [
                "OECD 201 (Algae Growth)",
                "OECD 211 (Daphnia Reproduction)",
                "OECD 210 (Fish Early-Life Stage)",
                "OECD 106 (Adsorption/Desorption)",
                "OECD 308 (Water/Sediment Fate)",
            ]
        )
    if pbt_screen_triggered:
        required_oecd_studies.append("OECD 305 (Fish Bioconcentration / PBT)")

    if pbt_screen_triggered or rq_phase2 >= 1.0 or rq_sed >= 1.0:
        verdict = "stop"
        if phase2_triggered and pbt_screen_triggered:
            phase_label = "Phase II + PBT Required"
        elif pbt_screen_triggered:
            phase_label = "PBT Screen Triggered (log Kow > 4.5)"
        elif rq_phase2 >= 1.0:
            phase_label = "Phase II Risk (PEC/PNEC ≥ 1)"
        else:
            phase_label = "Sediment Risk (EqP RQ ≥ 1)"
    elif phase2_triggered:
        verdict = "caution"
        phase_label = "Phase II Triggered (PEC_sw ≥ 0.01 µg/L)"
    else:
        verdict = "go"
        phase_label = "Phase I Stop (Below 0.01 µg/L)"

    plain = (
        f"At {dose:g} mg/day and {(fp * 100):.2f}% market penetration, estimated surface-water exposure is "
        f"PEC_sw = {pec_sw_ug_l:.4f} µg/L (EMA Phase I limit: 0.01 µg/L). "
        + (
            f"This triggers Phase II testing (limiting species: {limiting_trophic_level}; refined PEC/PNEC = {rq_refined:.3f}; sediment RQ = {rq_sed:.3f})."
            if phase2_triggered
            else "No Phase II aquatic risk assessment is triggered based on dose alone."
        )
        + (
            f" Note: cLogP ({clogp:.2f} > 4.5) independently triggers a mandatory PBT/vPvB screen."
            if pbt_screen_triggered
            else ""
        )
    )
    chemist = (
        f"EMA 2024 ERA: PEC_sw=({dose:g}×{fp:g})/(200×10)×1000 = {pec_sw_ug_l:.4f} µg/L | "
        f"STP≈{stp_removal_pct:.1f}% → refined PEC_sw={pec_sw_refined_ug_l:.4f} µg/L | "
        f"PNEC_sw={pnec_sw_ug_l:.4f} µg/L ({limiting_trophic_level}, AF=1000) | "
        f"PEC/PNEC={rq_phase2:.3f} (refined {rq_refined:.3f}) | GW={pec_gw_ug_l:.4f} µg/L (RQ {rq_gw:.3f}) | "
        f"Sed EqP RQ={rq_sed:.3f} | PBT={pbt_screen_triggered}."
    )
    return {
        "daily_dose_mg": round(dose, 2),
        "f_pen": round(fp, 5),
        "pec_sw_ug_l": round(pec_sw_ug_l, 5),
        "action_limit_ug_l": action_limit_ug_l,
        "phase2_triggered": phase2_triggered,
        "pbt_screen_triggered": pbt_screen_triggered,
        "stp_removal_pct": round(stp_removal_pct, 1),
        "pec_sw_refined_ug_l": round(pec_sw_refined_ug_l, 5),
        "pnec_sw_ug_l": round(pnec_sw_ug_l, 5),
        "rq_phase2": round(rq_phase2, 4),
        "rq_refined": round(rq_refined, 4),
        "pnec_algae_ug_l": round(pnec_algae_ug_l, 5),
        "pnec_daphnia_ug_l": round(pnec_daphnia_ug_l, 5),
        "pnec_fish_ug_l": round(pnec_fish_ug_l, 5),
        "limiting_trophic_level": limiting_trophic_level,
        "pec_gw_ug_l": round(pec_gw_ug_l, 5),
        "pnec_gw_ug_l": round(pnec_gw_ug_l, 5),
        "rq_gw": round(rq_gw, 4),
        "pec_sed_ug_kg": round(pec_sed_ug_kg, 3),
        "pnec_sed_ug_kg": round(pnec_sed_ug_kg, 3),
        "rq_sed": round(rq_sed, 4),
        "required_oecd_studies": required_oecd_studies,
        "verdict": verdict,
        "phase_label": phase_label,
        "plain_summary": plain,
        "chemist_detail": chemist,
    }


def assess_environmental_fate(
    conn: sqlite3.Connection,
    smiles: str,
    *,
    application_rate_g_ha: float = 100.0,
    use_pattern: str = "foliar_spray",
    soil_ph: float = 6.5,
    num_applications: int = 1,
    buffer_zone_m: float = 5.0,
    domain_profile: str = "agro_herbicide",
    include_admet: bool = True,
    max_degradates: int = 12,
    use_experimental_anchors: bool = True,
    daily_dose_mg: float = 100.0,
    f_pen: float = 0.01,
    force: bool = False,
) -> Dict[str, Any]:
    """Run full Phase 1 Environmental Fate, Degradate Tree, Tier-1 Exposure/RQ, and EU/US/BR Regulatory Assessment."""
    from .agro import compute_agro_profile, compute_endocrine_disruption, normalize_domain_profile
    from .alerts import evaluate_structural_alerts
    from .iuclid import extract_experimental_env_anchors

    dom = normalize_domain_profile(domain_profile)
    rate = max(1.0, min(10000.0, float(application_rate_g_ha)))
    ph = max(4.0, min(9.0, float(soil_ph)))
    apps = max(1, min(6, int(num_applications)))
    buf = max(0.0, min(100.0, float(buffer_zone_m)))
    pat = (use_pattern or "foliar_spray").strip().lower()
    if pat not in ("foliar_spray", "soil_incorporated", "seed_treatment"):
        pat = "foliar_spray"

    prof = compute_full_rdkit_profile(smiles, conn=conn, domain_profile=dom)
    mol = prof.pop("mol")
    canon = prof["canonical_smiles"]

    anchor_bundle: Dict[str, Any] = {"anchors": {}, "anchor_signature": "off"}
    if use_experimental_anchors:
        try:
            anchor_bundle = extract_experimental_env_anchors(conn, canon)
        except Exception:
            anchor_bundle = {"anchors": {}, "anchor_signature": "none"}
    exp_anchors = anchor_bundle.get("anchors") or {}
    anchor_sig = str(anchor_bundle.get("anchor_signature") or "none") if use_experimental_anchors else "off"

    cache_key = (
        f"env_fate:v3:{canon}:{round(rate,1)}:{pat}:{round(ph,2)}:{apps}:{round(buf,1)}:{dom}:{int(include_admet)}:{max_degradates}:{round(float(daily_dose_mg),1)}:{round(float(f_pen),5)}:{anchor_sig}"
    )
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and "degradates" in cached and "jurisdictions" in cached:
            return {**cached, "cached": True}

    alerts, _, _ = evaluate_structural_alerts(
        mol,
        conn=conn,
        domain_profile=dom,
        include_per_alert_svg=False,
    )
    prof["alerts"] = alerts

    admet_block = predict_admet(conn, canon, prof, force=False) if include_admet else None
    raw_admet = (admet_block or {}).get("raw") or {}
    prof["admet"] = admet_block

    agro_blk = compute_agro_profile(prof, raw_admet)
    ed_blk = compute_endocrine_disruption(raw_admet)
    fate_summary = compute_environmental_fate_summary(
        mol,
        prof["descriptors"],
        prof["ionization"],
        alerts,
        admet_raw=raw_admet,
        endocrine_blk=ed_blk,
        canon_smiles=canon,
    )

    measured_anchors_used: List[Dict[str, Any]] = []
    soil_dt50_source = "In Silico (MolLab Env Fate)"
    koc_source = "In Silico (pH-Aware Koc)"

    if use_experimental_anchors and exp_anchors:
        dt_anchor = exp_anchors.get("soil_dt50_days")
        if isinstance(dt_anchor, dict) and _safe_float(dt_anchor.get("value")):
            in_silico_dt50 = fate_summary["soil_dt50_days"]
            fate_summary["soil_dt50_days"] = round(float(dt_anchor["value"]), 2)
            fate_summary["persistence_class"] = classify_persistence(fate_summary["soil_dt50_days"])
            gl = f" ({dt_anchor['guideline']})" if dt_anchor.get("guideline") else ""
            soil_dt50_source = f"{dt_anchor['source_badge']}{gl}"
            measured_anchors_used.append(
                {
                    "parameter": "Soil Aerobic DT50",
                    "measured_value": f"{fate_summary['soil_dt50_days']} d",
                    "in_silico_value": f"{in_silico_dt50} d",
                    "unit": "d",
                    "source_badge": str(dt_anchor.get("source_badge") or "EXPERIMENTAL"),
                    "klimisch": str(dt_anchor.get("klimisch") or ""),
                    "guideline": str(dt_anchor.get("guideline") or ""),
                }
            )

        koc_anchor = exp_anchors.get("log_koc")
        if isinstance(koc_anchor, dict) and _safe_float(koc_anchor.get("value")) is not None:
            in_silico_koc = fate_summary["log_koc_ph65"]
            measured_koc = round(float(koc_anchor["value"]), 2)
            delta_koc = measured_koc - float(in_silico_koc)
            fate_summary["measured_log_koc_delta"] = delta_koc
            for pkey in ("log_koc_ph5", "log_koc_ph65", "log_koc_ph75"):
                fate_summary[pkey] = round(max(0.0, min(6.5, float(fate_summary[pkey]) + delta_koc)), 2)
            fate_summary["log_koc"] = fate_summary["log_koc_ph65"]
            gl = f" ({koc_anchor['guideline']})" if koc_anchor.get("guideline") else ""
            koc_source = f"{koc_anchor['source_badge']}{gl}"
            measured_anchors_used.append(
                {
                    "parameter": "Soil Adsorption (log Koc)",
                    "measured_value": f"{measured_koc}",
                    "in_silico_value": f"{in_silico_koc}",
                    "unit": "log mL/g",
                    "source_badge": str(koc_anchor.get("source_badge") or "EXPERIMENTAL"),
                    "klimisch": str(koc_anchor.get("klimisch") or ""),
                    "guideline": str(koc_anchor.get("guideline") or ""),
                }
            )

        if dt_anchor or koc_anchor:
            eff_dt = float(fate_summary["soil_dt50_days"])
            eff_koc = float(fate_summary["log_koc_ph65"])
            fate_summary["gus_score"] = compute_gus(eff_dt, eff_koc)
            fate_summary["gus_class"] = classify_gus(fate_summary["gus_score"])
            fate_summary["leaching_risk"] = (
                "High"
                if (fate_summary["gus_score"] > 2.8 or eff_koc < 1.5)
                else ("Moderate" if (fate_summary["gus_score"] >= 1.8 or eff_koc < 2.5) else "Low")
            )
            is_vp = eff_dt > 180.0
            is_p = eff_dt > 120.0
            is_vm = eff_koc < 2.0
            is_m = eff_koc < 3.0
            log_bcf = float(fate_summary["log_bcf"])
            is_vb = log_bcf >= 3.7
            is_b = log_bcf >= 3.3
            ames = _safe_float(raw_admet.get("AMES"))
            carc = _safe_float(raw_admet.get("Carcinogens_Lagunin"))
            ld50 = _safe_float(raw_admet.get("LD50_Zhu"))
            ed_level = ed_blk.get("endocrine_risk_level") or "Unknown"
            ich_high = any(a.get("catalog") == "ICH M7" and a.get("severity") == "high" for a in (alerts or []))
            is_t = bool(
                ich_high
                or (ames is not None and ames >= 0.60)
                or (carc is not None and carc >= 0.50)
                or (ld50 is not None and ld50 >= 3.6)
                or ed_level == "High"
            )
            if is_vp and is_vm:
                fate_summary["pmt_status"] = "vPvM"
            elif is_p and is_m and is_t:
                fate_summary["pmt_status"] = "PMT"
            elif fate_summary.get("tfa_precursor"):
                fate_summary["pmt_status"] = "vPvM Risk (TFA Degradate)"
            elif (is_p and is_m) or (is_vm and eff_dt > 60.0):
                fate_summary["pmt_status"] = "Persistent / Mobile Watch"
            else:
                fate_summary["pmt_status"] = "Pass"

            if is_vp and is_vb:
                fate_summary["pbt_status"] = "vPvB"
            elif is_p and is_b and is_t:
                fate_summary["pbt_status"] = "PBT"
            elif log_bcf >= 3.0 or (is_p and log_bcf >= 2.3):
                fate_summary["pbt_status"] = "Bioaccum Watch"
            else:
                fate_summary["pbt_status"] = "Pass"

    hazard_ds = screen_crop_hazard_datasets(conn, canon, top_k=5)

    degradates, trap_count = predict_environmental_degradates(
        conn,
        prof,
        mol,
        fate_summary,
        soil_ph=ph,
        include_admet=include_admet,
        max_degradates=max_degradates,
        domain_profile=dom,
    )

    exposure = compute_tier1_exposure_and_risk(
        application_rate_g_ha=rate,
        use_pattern=pat,
        soil_ph=ph,
        num_applications=apps,
        buffer_zone_m=buf,
        fate_summary=fate_summary,
        desc=prof["descriptors"],
        ion=prof["ionization"],
        alerts=alerts,
        hazard_ds=hazard_ds,
        admet_raw=raw_admet,
        canon_smiles=canon,
        exp_anchors=exp_anchors if use_experimental_anchors else None,
        measured_anchors_out=measured_anchors_used if use_experimental_anchors else None,
    )

    jurisdictions, studies, mitigations = build_jurisdiction_scorecard(
        fate_summary=fate_summary,
        exposure=exposure,
        degradates=degradates,
        alerts=alerts,
        admet_raw=raw_admet,
        endocrine_blk=ed_blk,
        hazard_ds=hazard_ds,
        agro_blk=agro_blk,
    )

    ema_era = compute_ema_era_assessment(
        daily_dose_mg=daily_dose_mg,
        f_pen=f_pen,
        clogp=float(prof["descriptors"].get("clogp") or 0.0),
        soil_dt50_days=float(fate_summary["soil_dt50_days"]),
        log_koc_ph65=float(fate_summary["log_koc_ph65"]),
        min_aq_ec50_mg_l=float(exposure.get("aquatic_ec50_mg_l") or 10.0),
        ec50_algae_mg_l=exposure.get("algae_ec50_mg_l"),
        ec50_daphnia_mg_l=exposure.get("daphnia_ec50_mg_l"),
        lc50_fish_mg_l=exposure.get("fish_lc50_mg_l"),
    )

    payload = {
        "canonical_smiles": canon,
        "inchikey": prof["inchikey"],
        "soil_dt50_days": fate_summary["soil_dt50_days"],
        "persistence_class": fate_summary["persistence_class"],
        "log_koc_ph5": fate_summary["log_koc_ph5"],
        "log_koc_ph65": fate_summary["log_koc_ph65"],
        "log_koc_ph75": fate_summary["log_koc_ph75"],
        "gus_score": fate_summary["gus_score"],
        "gus_class": fate_summary["gus_class"],
        "pmt_status": fate_summary["pmt_status"],
        "pbt_status": fate_summary["pbt_status"],
        "tfa_precursor": fate_summary["tfa_precursor"],
        "triazole_precursor": fate_summary["triazole_precursor"],
        "degradate_trap_count": trap_count,
        "degradates": degradates,
        "exposure": exposure,
        "ema_era": ema_era,
        "jurisdictions": jurisdictions,
        "higher_tier_studies": studies,
        "recommended_mitigations": mitigations,
        "measured_anchored": len(measured_anchors_used) > 0,
        "soil_dt50_source": soil_dt50_source,
        "koc_source": koc_source,
        "measured_anchors": measured_anchors_used,
        "cached": False,
    }
    save_cache(conn, cache_key, payload)
    save_cache(conn, f"env_fate:v1:latest:{canon}", payload)
    return payload
