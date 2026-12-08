import sqlite3
from typing import Any, Dict, List, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem

from .admet import predict_admet_batch
from .chem import compute_full_rdkit_profile, render_svg, standardize_smiles
from .db import load_cache, save_cache

# Tuple: (pathway, enzyme, lability, reactive_alert, highlight_smarts, reaction_smarts)
_CYP_PATHWAYS: List[Tuple[str, str, str, bool, str, str]] = [
    (
        "N-Demethylation",
        "CYP3A4 / CYP2D6",
        "High",
        False,
        "[N;H0,H1;!$(N=*)][CH3]",
        "[N;H0,H1;!$(N=*):1][CH3]>>[N:1]",
    ),
    (
        "O-Demethylation",
        "CYP2D6 / CYP3A4",
        "High",
        False,
        "[#6][O;H0][CH3]",
        "[#6:1][O;H0:2][CH3]>>[#6:1][OH:2]",
    ),
    (
        "Benzylic Hydroxylation",
        "CYP3A4 / CYP2C9",
        "High",
        False,
        "[c][CH3,CH2]",
        "[c:1][CH3,CH2:2]>>[c:1][C:2]O",
    ),
    (
        "Ester Hydrolysis",
        "Carboxylesterase / Plasma",
        "High",
        False,
        "[C](=[O])[O][#6;!$(C=O)]",
        "[C:1](=[O:2])[O:3][#6;!$(C=O)]>>[C:1](=[O:2])[OH:3]",
    ),
    (
        "Alkene / Furan Epoxidation",
        "CYP3A4 (Reactive Risk)",
        "High",
        True,
        "[CX3]=[CX3]",
        "[CX3:1]=[CX3:2]>>[C:1]1O[C:2]1",
    ),
    (
        "S-Oxidation (Sulfoxide)",
        "FMO3 / CYP3A4",
        "Moderate",
        False,
        "[SX2]([#6])[#6]",
        "[SX2:1]([#6:2])[#6:3]>>[SX3:1](=O)([#6:2])[#6:3]",
    ),
    (
        "Tertiary Amine N-Oxidation",
        "FMO / CYP3A4",
        "Moderate",
        False,
        "[NX3;H0;!$(NC=O);!$(N[a])]([CX4])([CX4])[CX4]",
        "[NX3;H0;!$(NC=O);!$(N[a]):1]([CX4:2])([CX4:3])[CX4:4]>>[N+:1]([O-])([CX4:2])([CX4:3])[CX4:4]",
    ),
    (
        "Aromatic Hydroxylation",
        "CYP1A2 / CYP2C9",
        "Moderate",
        False,
        "[cH1]",
        "[cH1:1]>>[c:1]O",
    ),
    (
        "Aliphatic ω-1 Hydroxylation",
        "CYP3A4",
        "Moderate",
        False,
        "[CH2;X4;!R][CH3]",
        "[CH2;X4;!R:1][CH3:2]>>[CH1:1](O)[CH3:2]",
    ),
]

_COMPILED_PATHWAYS: List[Tuple[str, str, str, bool, Any, Any]] = []
for pathway, enzyme, lability, reactive, hl_sma, rxn_sma in _CYP_PATHWAYS:
    hl_pat = Chem.MolFromSmarts(hl_sma)
    rxn = AllChem.ReactionFromSmarts(rxn_sma)
    _COMPILED_PATHWAYS.append((pathway, enzyme, lability, reactive, hl_pat, rxn))


def predict_metabolites(
    conn: sqlite3.Connection,
    smiles: str,
    include_admet: bool = True,
    max_metabolites: int = 8,
    force: bool = False,
) -> Dict[str, Any]:
    parent_prof = compute_full_rdkit_profile(smiles)
    parent_mol = parent_prof["mol"]
    parent_canon = parent_prof["canonical_smiles"]
    cache_key = f"metab:v2:{int(include_admet)}:{int(max_metabolites)}:{parent_canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=0)
        if isinstance(cached, dict) and "metabolites" in cached:
            return {**cached, "cached": True}

    parent_desc = parent_prof["descriptors"]

    high_atoms: set[int] = set()
    mod_atoms: set[int] = set()
    candidates: List[Dict[str, Any]] = []
    seen_canon: set[str] = {parent_canon}

    for pathway, enzyme, lability, reactive, hl_pat, rxn in _COMPILED_PATHWAYS:
        if hl_pat is not None:
            for match in parent_mol.GetSubstructMatches(hl_pat):
                if lability == "High":
                    high_atoms.update(match)
                else:
                    mod_atoms.update(match)

        try:
            products = rxn.RunReactants((parent_mol,))
        except Exception:
            products = ()

        for prod_tuple in products:
            if not prod_tuple:
                continue
            try:
                raw_smi = Chem.MolToSmiles(prod_tuple[0], isomericSmiles=True)
                p_mol, p_canon, _, _ = standardize_smiles(raw_smi)
                if p_canon in seen_canon or p_mol.GetNumHeavyAtoms() < 5:
                    continue
                seen_canon.add(p_canon)
                m_prof = compute_full_rdkit_profile(
                    p_canon,
                    name=pathway,
                    conn=conn,
                    domain_profile="agro_herbicide",
                )
                m_prof.pop("mol", None)
                m_desc = m_prof["descriptors"]
                high_alerts = [a for a in m_prof["alerts"] if a.get("severity") == "high"]
                has_alert = reactive or len(high_alerts) > 0
                candidates.append(
                    {
                        "pathway": pathway,
                        "enzyme": enzyme,
                        "lability": lability,
                        "reactive_alert": bool(has_alert),
                        "canonical_smiles": p_canon,
                        "svg": m_prof["svg"],
                        "mw": m_desc["mw"],
                        "clogp": m_desc["clogp"],
                        "tpsa": m_desc["tpsa"],
                        "qed": m_desc["qed"],
                        "delta_clogp": round(m_desc["clogp"] - parent_desc["clogp"], 2),
                        "delta_tpsa": round(m_desc["tpsa"] - parent_desc["tpsa"], 2),
                        "alerts_count": len(m_prof["alerts"]),
                        "high_alerts_count": len(high_alerts),
                        "alert_tags": [str(a.get("description") or "") for a in m_prof["alerts"][:5] if a.get("description")],
                        "herg_prob": None,
                        "dili_prob": None,
                        "ames_prob": None,
                        "delta_dili": None,
                        "delta_herg": None,
                    }
                )
            except Exception:
                continue

    # Rank High lability first, preserve discovery diversity across pathways
    candidates.sort(key=lambda c: (0 if c["lability"] == "High" else 1, -abs(c["delta_tpsa"]), c["pathway"]))
    selected = candidates[: max(1, min(16, max_metabolites))]

    if include_admet and selected:
        all_smiles = [parent_canon] + [c["canonical_smiles"] for c in selected]
        admet_map = predict_admet_batch(conn, all_smiles)
        parent_raw = (admet_map.get(parent_canon) or {}).get("raw") or {}
        p_dili = parent_raw.get("DILI")
        p_herg = parent_raw.get("hERG")

        for item in selected:
            raw = (admet_map.get(item["canonical_smiles"]) or {}).get("raw") or {}
            if "hERG" in raw:
                item["herg_prob"] = round(float(raw["hERG"]), 3)
                if p_herg is not None:
                    item["delta_herg"] = round(float(raw["hERG"]) - float(p_herg), 3)
            if "DILI" in raw:
                item["dili_prob"] = round(float(raw["DILI"]), 3)
                if p_dili is not None:
                    item["delta_dili"] = round(float(raw["DILI"]) - float(p_dili), 3)
            if "AMES" in raw:
                item["ames_prob"] = round(float(raw["AMES"]), 3)

    hl_colors: Dict[int, Tuple[float, float, float]] = {}
    for idx in mod_atoms:
        hl_colors[idx] = (0.98, 0.68, 0.15)  # amber = moderate SoM
    for idx in high_atoms:
        hl_colors[idx] = (0.95, 0.28, 0.32)  # rose = high-lability SoM
    hl_atoms = sorted(hl_colors.keys())
    parent_som_svg = render_svg(
        parent_mol,
        highlight_atoms=hl_atoms if hl_atoms else None,
        highlight_atom_colors=hl_colors if hl_colors else None,
    )

    result = {
        "canonical_smiles": parent_canon,
        "parent_som_svg": parent_som_svg,
        "soft_spot_count": len(hl_atoms),
        "cached": False,
        "metabolites": selected,
    }
    save_cache(conn, cache_key, result)
    save_cache(conn, f"metab:v1:latest:{parent_canon}", result)
    return result
