"""Normal-phase silica TLC plate simulator (Rf prediction, tailing risk, ΔRf separation & stains)."""

from __future__ import annotations

import math
from typing import Any, Dict, List

from rdkit import Chem
from rdkit.Chem import Crippen, Descriptors, rdMolDescriptors

from .chem import render_svg, standardize_smiles

ELUENT_SYSTEMS: Dict[str, Dict[str, Any]] = {
    "hexane_etoac": {
        "label": "Hexane / EtOAc",
        "eps_base": 0.01,
        "eps_polar": 0.58,
        "nonpolar": "Hexane",
        "polar": "EtOAc",
    },
    "dcm_meoh": {
        "label": "DCM / MeOH",
        "eps_base": 0.42,
        "eps_polar": 0.95,
        "nonpolar": "DCM",
        "polar": "MeOH",
    },
    "hexane_acetone": {
        "label": "Hexane / Acetone",
        "eps_base": 0.01,
        "eps_polar": 0.56,
        "nonpolar": "Hexane",
        "polar": "Acetone",
    },
    "toluene_etoac": {
        "label": "Toluene / EtOAc",
        "eps_base": 0.29,
        "eps_polar": 0.58,
        "nonpolar": "Toluene",
        "polar": "EtOAc",
    },
}

_SMARTS_BASIC_AMINE = Chem.MolFromSmarts("[NX3;H2,H1,H0;!$(NC=O);!$(NS=O);!$(Nc)]")
_SMARTS_CARBOXYL = Chem.MolFromSmarts("C(=O)[OH]")
_SMARTS_PHENOL = Chem.MolFromSmarts("c[OH]")
_SMARTS_ALKENE = Chem.MolFromSmarts("[C;X3]=[C;X3]")
_SMARTS_ALKYNE = Chem.MolFromSmarts("[C]#[C]")
_SMARTS_ALCOHOL = Chem.MolFromSmarts("[CX4][OH]")
_SMARTS_ALDEHYDE = Chem.MolFromSmarts("[CX3H1](=O)[#6]")


def _predict_single_rf(
    mol: Chem.Mol,
    eps_mix: float,
    modifier: str,
) -> Dict[str, Any]:
    tpsa = float(rdMolDescriptors.CalcTPSA(mol))
    hbd = int(rdMolDescriptors.CalcNumHBD(mol))
    hba = int(rdMolDescriptors.CalcNumHBA(mol))
    clogp = float(Crippen.MolLogP(mol))
    mw = float(Descriptors.MolWt(mol))

    has_amine = mol.HasSubstructMatch(_SMARTS_BASIC_AMINE) if _SMARTS_BASIC_AMINE else False
    has_acid = mol.HasSubstructMatch(_SMARTS_CARBOXYL) if _SMARTS_CARBOXYL else False
    has_phenol = mol.HasSubstructMatch(_SMARTS_PHENOL) if _SMARTS_PHENOL else False
    arom_atoms = sum(1 for a in mol.GetAtoms() if a.GetIsAromatic())
    has_unsat = bool(
        (_SMARTS_ALKENE and mol.HasSubstructMatch(_SMARTS_ALKENE))
        or (_SMARTS_ALKYNE and mol.HasSubstructMatch(_SMARTS_ALKYNE))
    )
    has_alc_ald = bool(
        (_SMARTS_ALCOHOL and mol.HasSubstructMatch(_SMARTS_ALCOHOL))
        or (_SMARTS_ALDEHYDE and mol.HasSubstructMatch(_SMARTS_ALDEHYDE))
    )

    # Normal-phase silica retention affinity (higher = sticks tighter to polar silica)
    polarity_index = 0.032 * tpsa + 0.55 * hbd + 0.22 * hba - 0.30 * clogp + 0.002 * mw
    tailing_risk = "Low"
    tailing_note = "Clean round spot expected."

    mod = (modifier or "none").strip().lower()
    if has_amine:
        if "et3n" in mod or "tea" in mod:
            polarity_index -= 0.45
            tailing_note = "1% Et₃N neutralizes silica silanols — sharp amine spot."
        else:
            polarity_index += 0.90
            tailing_risk = "High"
            tailing_note = "Basic amine streaks on bare silica; add 1% Et₃N modifier."
    elif has_acid:
        if "acoh" in mod or "acid" in mod:
            polarity_index -= 0.45
            tailing_note = "1% AcOH suppresses carboxylate ionization — tight acid spot."
        else:
            polarity_index += 0.95
            tailing_risk = "High"
            tailing_note = "Carboxylic acid tails badly without 1% AcOH modifier."

    # Effective migration logit driven by solvent strength (eps_mix) vs polarity_index
    logit = 4.6 * (eps_mix - 0.12) - 0.95 * (polarity_index - 1.15)
    rf = 1.0 / (1.0 + math.exp(-max(-10.0, min(10.0, logit))))
    rf = round(max(0.01, min(0.98, rf)), 2)

    stains = {
        "uv254": arom_atoms >= 4 or any(b.GetIsConjugated() for b in mol.GetBonds()),
        "kmno4": has_unsat or has_alc_ald or has_phenol or has_amine,
        "ninhydrin": has_amine,
        "iodine": arom_atoms > 0 or has_unsat or any(a.GetSymbol() in ("N", "S", "O") for a in mol.GetAtoms()),
        "anisaldehyde": has_phenol or has_alc_ald or has_unsat or arom_atoms >= 6,
    }
    return {
        "rf": rf,
        "tpsa": round(tpsa, 1),
        "clogp": round(clogp, 2),
        "hbd": hbd,
        "hba": hba,
        "tailing_risk": tailing_risk,
        "tailing_note": tailing_note,
        "polarity_index": round(polarity_index, 2),
        "stains": stains,
    }


def simulate_tlc_plate(
    compounds: List[Dict[str, str]],
    eluent_system: str = "hexane_etoac",
    polar_pct: float = 30.0,
    modifier: str = "none",
) -> Dict[str, Any]:
    """Simulate a normal-phase silica TLC plate for up to 8 compounds with ΔRf separation & stains."""
    if not compounds:
        raise ValueError("Provide at least 1 compound SMILES to spot on the TLC plate.")

    sys_key = eluent_system if eluent_system in ELUENT_SYSTEMS else "hexane_etoac"
    sys_meta = ELUENT_SYSTEMS[sys_key]
    pct = max(0.0, min(100.0, float(polar_pct)))
    # Non-linear Snyder-like effective eluent strength (small polar % boosts strongly)
    frac = pct / 100.0
    eps_mix = sys_meta["eps_base"] + (sys_meta["eps_polar"] - sys_meta["eps_base"]) * (frac ** 0.65)

    lanes: List[Dict[str, Any]] = []
    for idx, item in enumerate(compounds[:8], start=1):
        raw_smi = str(item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        try:
            mol, canon, _, _ = standardize_smiles(raw_smi)
        except ValueError:
            continue
        pred = _predict_single_rf(mol, eps_mix, modifier)
        name = str(item.get("name") or f"Lane {idx}").strip()
        lanes.append(
            {
                "lane": idx,
                "name": name,
                "canonical_smiles": canon,
                "svg": render_svg(mol, width=200, height=120),
                **pred,
            }
        )

    if not lanes:
        raise ValueError("No valid compound SMILES found for TLC simulation.")

    # Pairwise ΔRf separation
    pairs: List[Dict[str, Any]] = []
    min_drf: Optional[float] = None
    for i in range(len(lanes)):
        for j in range(i + 1, len(lanes)):
            drf = round(abs(lanes[i]["rf"] - lanes[j]["rf"]), 2)
            if min_drf is None or drf < min_drf:
                min_drf = drf
            pairs.append(
                {
                    "a": lanes[i]["name"],
                    "b": lanes[j]["name"],
                    "delta_rf": drf,
                    "status": "Baseline" if drf >= 0.20 else ("Close" if drf >= 0.10 else "Co-eluting"),
                }
            )

    # Recommend flash column % targeting mean Rf ~ 0.30
    best_pct = int(round(pct))
    best_dist = 999.0
    for test_pct in range(0, 101, 5):
        t_eps = sys_meta["eps_base"] + (sys_meta["eps_polar"] - sys_meta["eps_base"]) * ((test_pct / 100.0) ** 0.65)
        avg_rf = sum(
            1.0 / (1.0 + math.exp(-max(-10.0, min(10.0, 4.6 * (t_eps - 0.12) - 0.95 * (ln["polarity_index"] - 1.15)))))
            for ln in lanes
        ) / float(len(lanes))
        dist = abs(avg_rf - 0.30)
        if dist < best_dist:
            best_dist = dist
            best_pct = test_pct

    # Check if modifier helps any tailing compound
    rec_mod = modifier
    if any(ln["tailing_risk"] == "High" for ln in lanes):
        if any("Et₃N" in ln["tailing_note"] for ln in lanes):
            rec_mod = "1% Et3N"
        elif any("AcOH" in ln["tailing_note"] for ln in lanes):
            rec_mod = "1% AcOH"

    sep_verdict = (
        "Single Lane"
        if min_drf is None
        else ("Well Separated (ΔRf ≥ 0.20)" if min_drf >= 0.20 else ("Tight Separation (0.10–0.19)" if min_drf >= 0.10 else "Co-eluting (< 0.10)"))
    )
    return {
        "eluent_system": sys_key,
        "eluent_label": f"{int(round(pct))}% {sys_meta['polar']} / {sys_meta['nonpolar']}" + (f" (+ {modifier})" if modifier and modifier != "none" else ""),
        "polar_pct": pct,
        "modifier": modifier,
        "effective_epsilon": round(eps_mix, 3),
        "separation_verdict": sep_verdict,
        "min_delta_rf": min_drf,
        "recommended_flash_pct": best_pct,
        "recommended_modifier": rec_mod,
        "lanes": lanes,
        "pairs": pairs,
        "plain_summary": (
            f"At {int(round(pct))}% {sys_meta['polar']} in {sys_meta['nonpolar']}, spots span Rf "
            f"{min(l['rf'] for l in lanes):.2f}–{max(l['rf'] for l in lanes):.2f} ({sep_verdict}). "
            f"Flash column target (Rf ≈ 0.30): ~{best_pct}% {sys_meta['polar']}."
        ),
        "chemist_summary": (
            f"SiO₂ TLC ({sys_meta['label']} {int(round(pct))}% polar, ε⁰={eps_mix:.2f}, mod={modifier}): "
            f"min ΔRf={min_drf if min_drf is not None else 'n/a'}, flash target={best_pct}% {sys_meta['polar']}."
        ),
    }
