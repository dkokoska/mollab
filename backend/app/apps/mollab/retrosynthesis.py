from datetime import datetime, timezone
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    _str_list,
    call_gemini_json,
    get_active_gemini_model,
    require_gemini_key,
)
from .chem import compute_full_rdkit_profile, detect_structural_alerts, render_svg, standardize_smiles
from .db import load_cache, save_cache

# Curated ICH M7 Class 2/3 mutagenic & genotoxic/reactive reagent SMARTS alerts
_ICH_M7_SMARTS: List[Tuple[str, Chem.Mol]] = []
for _label, _sma in (
    ("ICH M7: Alkyl Halide (Alkylating Agent)", "[CX4;!$(C=O);!$([CX4](F)(F)F)][Cl,Br,I]"),
    ("ICH M7: Epoxide / Oxirane", "C1OC1"),
    ("ICH M7: Aromatic Nitro Group", "[c][N+](=O)[O-]"),
    ("ICH M7: Primary Aromatic Amine (Aniline)", "[c][NX3H2]"),
    ("ICH M7: Hydrazine / Hydrazide", "[NX3][NX3]"),
    ("ICH M7: Michael Acceptor", "[CX3]=[CX3][C,S](=[O])"),
    ("ICH M7: Acyl Halide / Sulfonyl Halide", "[C,S](=O)[Cl,Br]"),
    ("ICH M7: Aldehyde", "[CX3H1](=O)[#6]"),
):
    _pat = Chem.MolFromSmarts(_sma)
    if _pat is not None:
        _ICH_M7_SMARTS.append((_label, _pat))


def _screen_material_safety(mol: Chem.Mol) -> List[str]:
    alerts: List[str] = []
    for label, pat in _ICH_M7_SMARTS:
        if mol.HasSubstructMatch(pat):
            alerts.append(label)
    rd_alerts, _ = detect_structural_alerts(mol)
    for al in rd_alerts:
        tag = f"{al['catalog']}: {al['description']}"
        if tag not in alerts:
            alerts.append(tag)
    return alerts[:5]


def _validate_reaction_smiles_group(raw_smiles: str) -> Dict[str, Any]:
    """Validate single or dot-separated reactant/product SMILES and render SVG + safety alerts."""
    raw = (raw_smiles or "").strip()
    if not raw:
        return {"valid": False, "canonical_smiles": "", "svg": "", "mw": None, "safety_alerts": []}

    frag_strs = [s.strip() for s in raw.split(".") if s.strip()]
    if not frag_strs:
        return {"valid": False, "canonical_smiles": raw, "svg": "", "mw": None, "safety_alerts": []}
    parsed_mols: List[Chem.Mol] = []
    canon_parts: List[str] = []
    safety: List[str] = []
    total_mw = 0.0

    for fs in frag_strs:
        m = Chem.MolFromSmiles(fs)
        if m is None:
            return {"valid": False, "canonical_smiles": raw, "svg": "", "mw": None, "safety_alerts": []}
        try:
            Chem.SanitizeMol(m)
            c = Chem.MolToSmiles(m, isomericSmiles=True, canonical=True)
        except Exception:
            return {"valid": False, "canonical_smiles": raw, "svg": "", "mw": None, "safety_alerts": []}
        parsed_mols.append(m)
        canon_parts.append(c)
        total_mw += float(Descriptors.MolWt(m))
        for al in _screen_material_safety(m):
            if al not in safety:
                safety.append(al)

    combo = parsed_mols[0]
    for extra in parsed_mols[1:]:
        combo = Chem.CombineMols(combo, extra)

    return {
        "valid": True,
        "canonical_smiles": ".".join(canon_parts),
        "svg": render_svg(combo, width=320, height=200),
        "mw": round(total_mw, 2),
        "safety_alerts": safety[:5],
    }


def plan_retrosynthesis(
    conn: sqlite3.Connection,
    smiles: str,
    name: Optional[str] = None,
    max_steps: int = 4,
    use_deep_reasoning: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles, name=name)
    mol = prof["mol"]
    canon = prof["canonical_smiles"]
    n_steps = max(2, min(6, int(max_steps)))
    active_model = CARBON_GEMINI_MODEL if use_deep_reasoning else get_active_gemini_model()
    cache_key = f"retro:v1:{n_steps}:{canon}" + (":carbon" if use_deep_reasoning else "")

    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("steps") is not None:
            return {**cached, "cached": True}

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    d = prof["descriptors"]
    chiral_count = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
    prompt = (
        "You are an expert organic process & medicinal chemist designing a practical laboratory synthesis route.\n"
        f"Target Molecule: {prof['name']}\n"
        f"Canonical SMILES: {canon}\n"
        f"Formula: {prof['formula']} | MW={d['mw']} | SA Score={d['sa_score']}/10 | "
        f"Rings={d['rings']} (Arom={d['aromatic_rings']}) | Chiral Centers={chiral_count}\n\n"
        f"Design a concise, chemically valid {n_steps}-step (at most {n_steps} steps) forward synthesis route starting from commercially available building blocks.\n"
        "IMPORTANT: The final step's `product_smiles` MUST equal the target molecule above. Use dot-separated SMILES for multi-reactant couplings.\n"
        "Return a valid JSON object:\n"
        "{\n"
        '  "strategy_summary": "2-sentence retrosynthetic disconnection overview",\n'
        '  "estimated_difficulty": "Easy | Moderate | Challenging",\n'
        '  "overall_yield_est": "e.g. ~38%",\n'
        '  "key_risks": ["1-3 specific regioselectivity/protecting-group/safety risks"],\n'
        '  "starting_materials": [\n'
        '    {"name": "building block name", "smiles": "VALID SMILES", "role": "Core / Coupling Partner", "commercial_availability": "Commodity ($10-50/g) | Standard Catalog | Specialty"}\n'
        "  ],\n"
        '  "steps": [\n'
        '    {"step_number": 1, "reaction_name": "e.g. Suzuki-Miyaura Cross-Coupling", "reactants_smiles": "SMILES_A.SMILES_B", "product_smiles": "VALID_PRODUCT_SMILES", "reagents": "catalyst/base", "solvent": "solvent", "conditions": "temp & time", "expected_yield": "e.g. 82%", "rationale": "why this step works", "green_chem_note": "solvent/atom-economy tip"}\n'
        "  ]\n"
        "}"
    )

    extra_kwargs = (
        {"model": CARBON_GEMINI_MODEL, "thinking_level": "HIGH"}
        if use_deep_reasoning
        else {}
    )
    parsed = call_gemini_json(
        api_key,
        prompt,
        temperature=0.2,
        timeout=110 if use_deep_reasoning else 50,
        **extra_kwargs,
    )

    invalid_count = 0
    materials_out: List[Dict[str, Any]] = []
    raw_materials = parsed.get("starting_materials")
    if not isinstance(raw_materials, list):
        raw_materials = []
    for m_item in raw_materials[:8]:
        if not isinstance(m_item, dict):
            continue
        raw_smi = str(m_item.get("smiles") or "").strip()
        val = _validate_reaction_smiles_group(raw_smi)
        if not val["valid"]:
            invalid_count += 1
        materials_out.append(
            {
                "name": str(m_item.get("name") or "Building Block").strip(),
                "smiles": val["canonical_smiles"] or raw_smi,
                "svg": val["svg"],
                "mw": val["mw"],
                "role": str(m_item.get("role") or "Starting Material").strip(),
                "commercial_availability": str(m_item.get("commercial_availability") or "Catalog").strip(),
                "valid_smiles": val["valid"],
                "safety_alerts": val["safety_alerts"],
            }
        )

    steps_out: List[Dict[str, Any]] = []
    last_valid_prod = ""
    raw_steps = parsed.get("steps")
    if not isinstance(raw_steps, list):
        raw_steps = []
    for idx, st in enumerate(raw_steps[:n_steps], start=1):
        if not isinstance(st, dict):
            continue
        r_raw = str(st.get("reactants_smiles") or "").strip()
        p_raw = str(st.get("product_smiles") or "").strip()
        r_val = _validate_reaction_smiles_group(r_raw)
        p_val = _validate_reaction_smiles_group(p_raw)
        if not r_val["valid"]:
            invalid_count += 1
        if not p_val["valid"]:
            invalid_count += 1
        else:
            try:
                _, p_canon, _, _ = standardize_smiles(p_val["canonical_smiles"])
                last_valid_prod = p_canon
            except Exception:
                last_valid_prod = p_val["canonical_smiles"]

        combined_alerts = list(dict.fromkeys(r_val["safety_alerts"] + p_val["safety_alerts"]))
        raw_num = st.get("step_number")
        try:
            step_num = int(raw_num) if raw_num is not None else idx
        except (TypeError, ValueError):
            step_num = idx
        steps_out.append(
            {
                "step_number": step_num,
                "reaction_name": str(st.get("reaction_name") or f"Step {idx}").strip(),
                "reactants_smiles": r_val["canonical_smiles"] or r_raw,
                "reactants_svg": r_val["svg"],
                "product_smiles": p_val["canonical_smiles"] or p_raw,
                "product_svg": p_val["svg"],
                "reagents": str(st.get("reagents") or "").strip(),
                "solvent": str(st.get("solvent") or "").strip(),
                "conditions": str(st.get("conditions") or "").strip(),
                "expected_yield": str(st.get("expected_yield") or "—").strip(),
                "rationale": str(st.get("rationale") or "").strip(),
                "green_chem_note": str(st.get("green_chem_note") or "").strip(),
                "reactants_valid": r_val["valid"],
                "product_valid": p_val["valid"],
                "safety_alerts": combined_alerts,
            }
        )

    result = {
        "target_smiles": canon,
        "target_name": prof["name"],
        "target_svg": prof["svg"],
        "sa_score": d["sa_score"],
        "strategy_summary": str(parsed.get("strategy_summary") or "").strip(),
        "estimated_difficulty": str(parsed.get("estimated_difficulty") or "Moderate").strip(),
        "overall_yield_est": str(parsed.get("overall_yield_est") or "—").strip(),
        "key_risks": _str_list(parsed.get("key_risks"), 5),
        "target_match": bool(last_valid_prod and last_valid_prod == canon),
        "invalid_smiles_count": invalid_count,
        "model": active_model,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
        "starting_materials": materials_out,
        "steps": steps_out,
    }
    save_cache(conn, cache_key, result)
    save_cache(conn, f"retro:v1:latest:{canon}", result)
    return result
