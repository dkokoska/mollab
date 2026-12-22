from datetime import datetime, timezone
import json
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import BRICS, Descriptors

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    _str_list,
    call_gemini_json,
    get_active_gemini_model,
    require_llm_credentials,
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

# Human-readable labels for common BRICS bond environments
_BRICS_BOND_LABELS: Dict[Tuple[str, str], Tuple[str, str, str]] = {
    ("1", "6"): ("Amide Coupling (C–N)", "EDC / HATU, DIPEA", "DMF or 2-MeTHF"),
    ("6", "1"): ("Amide Coupling (C–N)", "EDC / HATU, DIPEA", "DMF or 2-MeTHF"),
    ("1", "4"): ("Amide / Acylation", "Acyl chloride, Et3N", "DCM or EtOAc"),
    ("4", "1"): ("Amide / Acylation", "Acyl chloride, Et3N", "DCM or EtOAc"),
    ("3", "16"): ("Aryl Ether (SNAr / Ullmann)", "K2CO3 or Cs2CO3", "MeCN or DMF"),
    ("16", "3"): ("Aryl Ether (SNAr / Ullmann)", "K2CO3 or Cs2CO3", "MeCN or DMF"),
    ("3", "4"): ("Williamson Ether / Ester", "K2CO3 or NaH", "DMF or THF"),
    ("4", "3"): ("Williamson Ether / Ester", "K2CO3 or NaH", "DMF or THF"),
    ("16", "16"): ("Suzuki-Miyaura Biaryl (C–C)", "Pd(dppf)Cl2, K2CO3", "Dioxane / H2O"),
    ("14", "16"): ("Heteroaryl Cross-Coupling", "Pd(PPh3)4, Cs2CO3", "1,4-Dioxane / H2O"),
    ("16", "14"): ("Heteroaryl Cross-Coupling", "Pd(PPh3)4, Cs2CO3", "1,4-Dioxane / H2O"),
    ("12", "5"): ("Sulfonamide Formation (S–N)", "Pyridine or Et3N", "DCM or EtOAc"),
    ("5", "12"): ("Sulfonamide Formation (S–N)", "Pyridine or Et3N", "DCM or EtOAc"),
    ("5", "16"): ("Buchwald-Hartwig Amination (C–N)", "Pd2(dba)3, XPhos, NaOtBu", "Toluene or 2-MeTHF"),
    ("16", "5"): ("Buchwald-Hartwig Amination (C–N)", "Pd2(dba)3, XPhos, NaOtBu", "Toluene or 2-MeTHF"),
    ("5", "4"): ("N-Alkylation / Reductive Amination", "NaBH(OAc)3 or K2CO3", "EtOAc or MeCN"),
    ("4", "5"): ("N-Alkylation / Reductive Amination", "NaBH(OAc)3 or K2CO3", "EtOAc or MeCN"),
}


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


def _compute_route_scorecard(
    target_mw: float,
    sa_score: float,
    chiral_centers: int,
    materials: List[Dict[str, Any]],
    steps: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Deterministic process-chemistry & Cost-of-Goods scorecard for any synthesis route."""
    n_steps = len(steps)
    mat_mws = [float(m["mw"]) for m in materials if m.get("mw") and float(m["mw"]) > 0]
    if mat_mws:
        ae_raw = (float(target_mw) / max(1.0, sum(mat_mws))) * 100.0
    else:
        ae_raw = 72.0 - n_steps * 8.0
    atom_economy = round(max(10.0, min(100.0, ae_raw)), 1)

    unique_alerts: set[str] = set()
    for m in materials:
        for al in m.get("safety_alerts") or []:
            if "ICH M7" in al:
                unique_alerts.add(al)
    for st in steps:
        for al in st.get("safety_alerts") or []:
            if "ICH M7" in al:
                unique_alerts.add(al)
    ich_count = len(unique_alerts)

    specialty_count = sum(
        1
        for m in materials
        if "specialty" in str(m.get("commercial_availability") or "").lower()
    )

    if n_steps <= 3 and sa_score <= 3.5 and chiral_centers == 0 and specialty_count == 0:
        cog_tier = "Low ($/kg Commodity)"
    elif n_steps <= 4 and sa_score <= 4.8 and chiral_centers <= 1 and specialty_count <= 1:
        cog_tier = "Moderate (Fine Chem)"
    else:
        cog_tier = "High (Specialty / Multi-Step)"

    if n_steps <= 4 and sa_score <= 4.2 and atom_economy >= 42.0 and specialty_count <= 1:
        verdict = "go"
    elif n_steps >= 6 or sa_score > 5.5 or (atom_economy < 28.0 and n_steps >= 4):
        verdict = "stop"
    else:
        verdict = "caution"

    notes: List[str] = []
    if ich_count > 0:
        notes.append(f"{ich_count} ICH M7 structural alert(s) flagged — plan purge-factor verification or alternate reagent.")
    else:
        notes.append("No ICH M7 mutagenic reagent alerts detected in validated intermediates.")
    if chiral_centers > 0:
        notes.append(f"{chiral_centers} stereocenter(s) increase API/AI cost — evaluate asymmetric catalysis vs. resolution.")
    if atom_economy >= 65:
        notes.append(f"High atom economy ({atom_economy:.0f}%) supports green, low-E-factor scale-up.")
    elif atom_economy < 40:
        notes.append(f"Low atom economy ({atom_economy:.0f}%) indicates heavy byproduct waste — consider convergent couplings.")

    plain = (
        f"{n_steps}-step route with {atom_economy:.0f}% atom economy · {cog_tier} · "
        f"{'Clean ICH M7 profile' if ich_count == 0 else f'{ich_count} ICH M7 alert(s) to manage'}."
    )
    detail = (
        f"LLS={n_steps} · AE={atom_economy:.1f}% · SA={sa_score:.2f} · Chiral={chiral_centers} · "
        f"ICH_M7={ich_count} · SpecialtyBB={specialty_count} · CoG={cog_tier}"
    )

    return {
        "longest_linear_steps": n_steps,
        "atom_economy_pct": atom_economy,
        "ich_m7_alert_count": ich_count,
        "chiral_centers": chiral_centers,
        "sa_score": round(float(sa_score), 2),
        "cog_tier": cog_tier,
        "agro_scalability_verdict": verdict,
        "process_notes": notes[:4],
        "plain_summary": plain,
        "chemist_detail": detail,
    }


def _cap_brics_fragment(frag_smi: str) -> Optional[str]:
    """Replace BRICS dummy attachment isotopes ([1*], [16*], etc.) with hydrogens for valid building-block SMILES."""
    mol = Chem.MolFromSmiles(frag_smi)
    if mol is None:
        return None
    rw = Chem.RWMol(mol)
    for atom in rw.GetAtoms():
        if atom.GetAtomicNum() == 0:
            atom.SetAtomicNum(1)
            atom.SetIsotope(0)
            atom.SetNumExplicitHs(0)
    try:
        out = Chem.RemoveHs(rw.GetMol())
        Chem.SanitizeMol(out)
        if out.GetNumHeavyAtoms() < 2:
            return None
        return Chem.MolToSmiles(out, isomericSmiles=False, canonical=True)
    except Exception:
        return None


def plan_brics_disconnection(
    conn: sqlite3.Connection,
    smiles: str,
    name: Optional[str] = None,
    max_steps: int = 4,
) -> Dict[str, Any]:
    """Instant, zero-LLM deterministic retrosynthetic disconnection via RDKit BRICS bonds."""
    prof = compute_full_rdkit_profile(smiles, name=name)
    mol = prof["mol"]
    canon = prof["canonical_smiles"]
    d = prof["descriptors"]
    chiral_count = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
    n_steps = max(1, min(6, int(max_steps)))

    raw_bonds = list(BRICS.FindBRICSBonds(mol))
    materials_out: List[Dict[str, Any]] = []
    steps_out: List[Dict[str, Any]] = []
    seen_bb: set[str] = set()

    if raw_bonds:
        # Pick up to 3 diverse strategic bond disconnections
        bond_indices: List[int] = []
        bond_meta: List[Tuple[str, str, str]] = []
        for (a1, a2), (t1, t2) in raw_bonds:
            b = mol.GetBondBetweenAtoms(a1, a2)
            if b is None or b.GetIdx() in bond_indices:
                continue
            bond_indices.append(b.GetIdx())
            meta = _BRICS_BOND_LABELS.get(
                (str(t1), str(t2)),
                ("Strategic Retrosynthetic Bond (C–X / C–C)", "Standard coupling / substitution", "EtOAc or 2-MeTHF"),
            )
            bond_meta.append(meta)
            if len(bond_indices) >= min(3, n_steps):
                break

        # Build sequential fragment tree from the most central disconnection first
        try:
            frag_mol = Chem.FragmentOnBonds(mol, bond_indices, addDummies=True)
            frags = Chem.GetMolFrags(frag_mol, asMols=True, sanitizeFrags=False)
            capped_bbs: List[str] = []
            for f in frags:
                c_smi = _cap_brics_fragment(Chem.MolToSmiles(f))
                if c_smi and c_smi not in seen_bb:
                    seen_bb.add(c_smi)
                    capped_bbs.append(c_smi)
        except Exception:
            capped_bbs = []

        for idx, bb_smi in enumerate(capped_bbs[:6], start=1):
            val = _validate_reaction_smiles_group(bb_smi)
            if not val["valid"]:
                continue
            mw = val["mw"] or 0.0
            avail = "Commodity ($10-50/g)" if mw < 160 else "Standard Catalog" if mw < 280 else "Specialty"
            materials_out.append(
                {
                    "name": f"BRICS Building Block {idx}",
                    "smiles": val["canonical_smiles"],
                    "svg": val["svg"],
                    "mw": val["mw"],
                    "role": "Core Scaffold" if idx == 1 else "Coupling Partner",
                    "commercial_availability": avail,
                    "valid_smiles": True,
                    "safety_alerts": val["safety_alerts"],
                }
            )

        # Construct forward coupling step(s) leading to the exact target
        if len(capped_bbs) >= 2:
            rxn_name, reagents, solvent = bond_meta[0]
            react_pair = ".".join(capped_bbs[:2])
            r_val = _validate_reaction_smiles_group(react_pair)
            p_val = _validate_reaction_smiles_group(canon)
            steps_out.append(
                {
                    "step_number": 1,
                    "reaction_name": f"{rxn_name} [BRICS]",
                    "reactants_smiles": r_val["canonical_smiles"],
                    "reactants_svg": r_val["svg"],
                    "product_smiles": canon,
                    "product_svg": p_val["svg"],
                    "reagents": reagents,
                    "solvent": solvent,
                    "conditions": "25–90 °C, 4–16 h (literature baseline)",
                    "expected_yield": "70–85% (est.)",
                    "rationale": f"Disconnection of {len(bond_indices)} BRICS strategic bond(s) yields {len(materials_out)} smaller fragment(s) suitable for parallel analog synthesis.",
                    "green_chem_note": "Prefer 2-MeTHF or EtOAc over DMF/DCM where solubility permits.",
                    "reactants_valid": r_val["valid"],
                    "product_valid": True,
                    "safety_alerts": list(dict.fromkeys(r_val["safety_alerts"] + p_val["safety_alerts"])),
                }
            )
            # Add extra steps cleanly if 3+ distinct fragments exist
            for k in range(2, min(len(capped_bbs), n_steps + 1)):
                meta_k = bond_meta[min(k - 1, len(bond_meta) - 1)]
                r_k = _validate_reaction_smiles_group(capped_bbs[k])
                steps_out.append(
                    {
                        "step_number": k,
                        "reaction_name": f"Fragment Functionalization — {meta_k[0]}",
                        "reactants_smiles": r_k["canonical_smiles"],
                        "reactants_svg": r_k["svg"],
                        "product_smiles": canon,
                        "product_svg": p_val["svg"],
                        "reagents": meta_k[1],
                        "solvent": meta_k[2],
                        "conditions": "25–100 °C, 2–12 h",
                        "expected_yield": "65–80% (est.)",
                        "rationale": "Secondary BRICS fragment incorporation into final target core.",
                        "green_chem_note": "Minimize protecting-group swaps on convergent assembly.",
                        "reactants_valid": r_k["valid"],
                        "product_valid": True,
                        "safety_alerts": r_k["safety_alerts"],
                    }
                )

    if not steps_out:
        # Compact single-ring / feedstock molecule fallback
        t_val = _validate_reaction_smiles_group(canon)
        materials_out = [
            {
                "name": prof["name"],
                "smiles": canon,
                "svg": t_val["svg"],
                "mw": t_val["mw"],
                "role": "Commodity / Direct Feedstock",
                "commercial_availability": "Commodity ($10-50/g)",
                "valid_smiles": True,
                "safety_alerts": t_val["safety_alerts"],
            }
        ]
        steps_out = [
            {
                "step_number": 1,
                "reaction_name": "Direct Procurement / Late-Stage Functionalization",
                "reactants_smiles": canon,
                "reactants_svg": t_val["svg"],
                "product_smiles": canon,
                "product_svg": t_val["svg"],
                "reagents": "No BRICS disconnection bonds found",
                "solvent": "N/A",
                "conditions": "Core building block (use AI Route for de novo synthesis)",
                "expected_yield": "100% (stock)",
                "rationale": "Compact scaffold with no standard BRICS retrosynthetic cuts; ideal as a starting fragment or scaffold-hopping core.",
                "green_chem_note": "Source directly rather than synthesizing de novo.",
                "reactants_valid": True,
                "product_valid": True,
                "safety_alerts": t_val["safety_alerts"],
            }
        ]

    scorecard = _compute_route_scorecard(
        float(d["mw"]), float(d["sa_score"]), chiral_count, materials_out, steps_out
    )
    est_diff = "Easy" if d["sa_score"] <= 3.0 and len(steps_out) <= 2 else "Moderate" if d["sa_score"] <= 4.5 else "Challenging"
    result = {
        "target_smiles": canon,
        "target_name": prof["name"],
        "target_svg": prof["svg"],
        "sa_score": d["sa_score"],
        "strategy_summary": (
            f"Offline RDKit BRICS retrosynthetic analysis identified {len(raw_bonds)} strategic bond(s) "
            f"and decomposed {prof['name']} into {len(materials_out)} synthetic building block(s). "
            "Use 'Plan AI Route' for full named-reaction conditions and reagent stoichiometry."
        ),
        "estimated_difficulty": est_diff,
        "overall_yield_est": f"~{max(25, int(round(0.78 ** max(1, len(steps_out)) * 100)))}%",
        "key_risks": scorecard["process_notes"][:3],
        "target_match": True,
        "invalid_smiles_count": 0,
        "model": "RDKit BRICS (Offline Deterministic)",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
        "starting_materials": materials_out,
        "steps": steps_out,
        "scorecard": scorecard,
    }
    save_cache(conn, f"retro:brics:{n_steps}:{canon}", result)
    save_cache(conn, f"retro:v1:latest:{canon}", result)
    return result


def list_leadlab_history(conn: sqlite3.Connection, limit: int = 12) -> Dict[str, Any]:
    """Return recent cached Lead Optimization runs and Retrosynthesis routes for quick recall."""
    lim = max(1, min(30, int(limit)))
    lead_opt_items: List[Dict[str, Any]] = []
    retro_items: List[Dict[str, Any]] = []

    try:
        rows = conn.execute(
            """
            SELECT cache_key, payload_json, updated_at
            FROM mollab_cache
            WHERE cache_key LIKE 'leadopt:%' OR cache_key LIKE 'retro:%'
            ORDER BY updated_at DESC
            LIMIT 80
            """
        ).fetchall()
    except Exception:
        return {"lead_opt": [], "retrosynthesis": []}

    seen_opt: set[str] = set()
    seen_retro: set[str] = set()
    for r in rows:
        key = str(r["cache_key"])
        if ":latest:" in key:
            continue
        try:
            payload = json.loads(r["payload_json"] or "{}")
        except Exception:
            continue
        if not isinstance(payload, dict):
            continue

        if key.startswith("leadopt:") and len(lead_opt_items) < lim:
            smi = str(payload.get("parent_smiles") or "")
            if not smi or smi in seen_opt:
                continue
            seen_opt.add(smi)
            lead_opt_items.append(
                {
                    "kind": "lead_opt",
                    "smiles": smi,
                    "name": str(payload.get("parent_name") or smi[:20]),
                    "summary": f"{len(payload.get('generations') or [])} gen · Gain {float(payload.get('score_gain') or 0):+.1f} MPO",
                    "score": float(payload.get("best_score") or 0),
                    "model": str(payload.get("model") or ""),
                    "generated_at": str(payload.get("generated_at") or r["updated_at"]),
                }
            )
        elif key.startswith("retro:") and len(retro_items) < lim:
            smi = str(payload.get("target_smiles") or "")
            tag = f"{smi}|{'brics' if 'BRICS' in str(payload.get('model') or '') else 'ai'}"
            if not smi or tag in seen_retro:
                continue
            seen_retro.add(tag)
            sc = payload.get("scorecard") or {}
            steps_n = len(payload.get("steps") or [])
            retro_items.append(
                {
                    "kind": "retrosynthesis",
                    "smiles": smi,
                    "name": str(payload.get("target_name") or smi[:20]),
                    "summary": f"{steps_n} step(s) · {payload.get('estimated_difficulty') or 'Moderate'}"
                    + (f" · AE {sc['atom_economy_pct']}%" if sc.get("atom_economy_pct") is not None else ""),
                    "score": float(payload.get("sa_score") or 0),
                    "model": str(payload.get("model") or ""),
                    "generated_at": str(payload.get("generated_at") or r["updated_at"]),
                }
            )

    return {"lead_opt": lead_opt_items, "retrosynthesis": retro_items}


def plan_retrosynthesis(
    conn: sqlite3.Connection,
    smiles: str,
    name: Optional[str] = None,
    max_steps: int = 4,
    use_deep_reasoning: bool = False,
    mode: str = "ai",
    force: bool = False,
) -> Dict[str, Any]:
    if (mode or "ai").strip().lower() == "brics":
        return plan_brics_disconnection(conn, smiles=smiles, name=name, max_steps=max_steps)

    prof = compute_full_rdkit_profile(smiles, name=name)
    mol = prof["mol"]
    canon = prof["canonical_smiles"]
    n_steps = max(2, min(6, int(max_steps)))
    active_model = CARBON_GEMINI_MODEL if use_deep_reasoning else get_active_gemini_model()
    cache_key = f"retro:v1:{n_steps}:{canon}" + (":carbon" if use_deep_reasoning else "")

    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("steps") is not None:
            if not cached.get("scorecard"):
                d_c = prof["descriptors"]
                ch_c = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
                cached["scorecard"] = _compute_route_scorecard(
                    float(d_c["mw"]),
                    float(d_c["sa_score"]),
                    ch_c,
                    cached.get("starting_materials") or [],
                    cached.get("steps") or [],
                )
            return {**cached, "cached": True}

    core_conn = get_connection()
    try:
        api_key, provider_name, provider_model = require_llm_credentials(core_conn)
    except ValueError as exc:
        raise ValueError(
            f"{exc} Tip: Use 'Instant BRICS Disconnection (Offline)' for zero-API-key retrosynthesis."
        ) from exc
    finally:
        core_conn.close()

    model_label = active_model if provider_name == "gemini" else f"{provider_name}:{provider_model}"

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
        if use_deep_reasoning and provider_name == "gemini"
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

    scorecard = _compute_route_scorecard(
        float(d["mw"]), float(d["sa_score"]), chiral_count, materials_out, steps_out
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
        "model": model_label,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
        "starting_materials": materials_out,
        "steps": steps_out,
        "scorecard": scorecard,
    }
    save_cache(conn, cache_key, result)
    save_cache(conn, f"retro:v1:latest:{canon}", result)
    return result
