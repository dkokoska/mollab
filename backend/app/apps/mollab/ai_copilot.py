from datetime import datetime, timezone
import sqlite3
from typing import Any, Dict, List

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    _str_list,
    call_gemini_json,
    get_active_gemini_model,
    require_gemini_key,
    require_llm_credentials,
)
from .admet import predict_admet, predict_admet_batch
from .chem import compute_full_rdkit_profile
from .db import load_cache, save_cache
from .pbpk import simulate_pbpk


def generate_medchem_optimization(
    conn: sqlite3.Connection,
    smiles: str,
    objective: str = "Improve oral bioavailability, solubility, and safety margin while maintaining drug-likeness",
    use_deep_reasoning: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles)
    canon = prof["canonical_smiles"]
    clean_obj = (objective or "Balanced drug-like optimization").strip()

    core_conn = get_connection()
    try:
        llm_prov, api_key, active_model = require_llm_credentials(core_conn)
    finally:
        core_conn.close()
    if llm_prov == "gemini" and use_deep_reasoning:
        active_model = CARBON_GEMINI_MODEL

    cache_key = (
        f"ai_opt:v2:{canon}:{clean_obj.lower()[:80]}"
        + (f":{active_model}" if llm_prov == "local_openai" else (":carbon" if use_deep_reasoning else ""))
    )

    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("proposals") is not None:
            return {**cached, "cached": True}

    admet_block = predict_admet(conn, canon, prof, force=False)
    priors = admet_block.get("pbpk_priors") or {}
    pbpk_res = simulate_pbpk(
        {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0},
        prof,
        priors,
    )

    desc = prof["descriptors"]
    sol = prof["solubility"]
    alerts = prof["alerts"]
    nca = pbpk_res["nca"]

    cautions = [
        f"{ep['label']}={ep['value']}"
        for ep in (admet_block.get("endpoints") or [])
        if ep.get("status") in ("caution", "moderate")
    ][:10]

    prompt = (
        "You are a senior medicinal chemist and DMPK scientist optimizing a small molecule.\n"
        f"Parent Canonical SMILES: {canon}\n"
        f"Formula: {prof['formula']} | Ionization: {prof['ionization']['ionization_type']} (pKa={prof['ionization'].get('dominant_pka')})\n"
        f"Descriptors: MW={desc['mw']}, cLogP={desc['clogp']}, LogD7.4={desc['logd_74']}, TPSA={desc['tpsa']}, "
        f"HBD={desc['hbd']}, HBA={desc['hba']}, RotB={desc['rotb']}, QED={desc['qed']}, SA={desc['sa_score']}, CNS_MPO={desc['cns_mpo']}\n"
        f"ESOL Solubility: logS={sol['esol_logs']} ({sol['solubility_class']}) | BOILED-Egg: {prof['boiled_egg']['region']}\n"
        f"Structural Alerts: {', '.join(a['catalog'] + ':' + a['description'] for a in alerts) or 'None'}\n"
        f"ADMET-AI Flagged Endpoints: {', '.join(cautions) or 'None major'}\n"
        f"100mg Oral PBPK Summary: F={nca['bioavailability_pct']}%, Cmax={nca['cmax_ng_ml']} ng/mL, "
        f"t1/2={nca['half_life_hr']} hr, Vss={nca['vss_l_kg']} L/kg, CL={nca['cl_ml_min_kg']} mL/min/kg\n\n"
        f"Optimization Objective: {clean_obj}\n\n"
        "Return a valid JSON object with these exact keys:\n"
        '- "executive_summary": crisp 2-3 sentence diagnosis of parent ADME/PBPK profile\n'
        '- "key_liabilities": array of 2-4 specific structural/DMPK liabilities\n'
        '- "proposals": array of 4 concrete structural modification objects, each with VALID chemically sound SMILES:\n'
        '  - "name": short analog name (e.g. "Morpholine solubilizing analog")\n'
        '  - "modification": 3-8 word R-group/scaffold edit summary\n'
        '  - "proposed_smiles": VALID RDKit-parseable SMILES string preserving the core scaffold\n'
        '  - "rationale": 1-2 sentences explaining why this edit fixes the liability\n'
        '  - "expected_impact": concise expected shift in logP/TPSA/clearance/safety\n'
    )

    extra_kwargs = (
        {"model": CARBON_GEMINI_MODEL, "thinking_level": "HIGH"}
        if use_deep_reasoning
        else {}
    )
    parsed = call_gemini_json(
        api_key,
        prompt,
        temperature=0.3,
        timeout=110 if use_deep_reasoning else 45,
        **extra_kwargs,
    )
    validated: List[Dict[str, Any]] = []
    prop_profiles: Dict[str, Dict[str, Any]] = {}
    seen_smiles: set[str] = {canon}

    raw_props = parsed.get("proposals")
    if not isinstance(raw_props, list):
        raw_props = []
    for item in raw_props[:6]:
        if not isinstance(item, dict):
            continue
        raw_smi = str(item.get("proposed_smiles") or "").strip()
        if not raw_smi:
            continue
        try:
            a_prof = compute_full_rdkit_profile(raw_smi, name=str(item.get("name") or "Analog"))
            a_prof.pop("mol", None)
        except ValueError:
            continue
        a_canon = a_prof["canonical_smiles"]
        if a_canon in seen_smiles:
            continue
        seen_smiles.add(a_canon)
        prop_profiles[a_canon] = a_prof
        a_desc = a_prof["descriptors"]
        validated.append(
            {
                "name": str(item.get("name") or "Analog").strip(),
                "modification": str(item.get("modification") or "Structural modification").strip(),
                "proposed_smiles": raw_smi,
                "canonical_smiles": a_canon,
                "svg": a_prof["svg"],
                "rationale": str(item.get("rationale") or "").strip(),
                "expected_impact": str(item.get("expected_impact") or "").strip(),
                "mw": a_desc["mw"],
                "clogp": a_desc["clogp"],
                "tpsa": a_desc["tpsa"],
                "qed": a_desc["qed"],
                "sa_score": a_desc["sa_score"],
                "delta_mw": round(a_desc["mw"] - desc["mw"], 2),
                "delta_clogp": round(a_desc["clogp"] - desc["clogp"], 2),
                "delta_tpsa": round(a_desc["tpsa"] - desc["tpsa"], 2),
                "delta_qed": round(a_desc["qed"] - desc["qed"], 3),
                "delta_sa": round(a_desc["sa_score"] - desc["sa_score"], 2),
            }
        )
        if len(validated) >= 4:
            break

    # Verify every proposed analog through GPU ADMET-AI + fast 100mg oral PBPK
    if validated:
        parent_raw = admet_block.get("raw") or {}
        p_herg = parent_raw.get("hERG")
        p_dili = parent_raw.get("DILI")
        p_f = nca.get("bioavailability_pct")

        admet_map = predict_admet_batch(conn, [v["canonical_smiles"] for v in validated])
        for v in validated:
            c_smi = v["canonical_smiles"]
            a_blk = admet_map.get(c_smi) or {}
            a_raw = a_blk.get("raw") or {}
            if "hERG" in a_raw:
                v["herg_prob"] = round(float(a_raw["hERG"]), 3)
                if p_herg is not None:
                    v["delta_herg"] = round(float(a_raw["hERG"]) - float(p_herg), 3)
            if "DILI" in a_raw:
                v["dili_prob"] = round(float(a_raw["DILI"]), 3)
                if p_dili is not None:
                    v["delta_dili"] = round(float(a_raw["DILI"]) - float(p_dili), 3)
            if "HIA_Hou" in a_raw:
                v["hia_prob"] = round(float(a_raw["HIA_Hou"]), 3)

            try:
                pb_res = simulate_pbpk(
                    {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True},
                    prop_profiles[c_smi],
                    a_blk.get("pbpk_priors"),
                )
                f_val = float(pb_res["nca"]["bioavailability_pct"])
                v["pbpk_bioavail_pct"] = round(f_val, 1)
                if p_f is not None:
                    v["delta_bioavail_pct"] = round(f_val - float(p_f), 1)
            except Exception:
                pass

    now = datetime.now(timezone.utc).isoformat()
    payload = {
        "canonical_smiles": canon,
        "executive_summary": str(parsed.get("executive_summary") or "").strip(),
        "key_liabilities": _str_list(parsed.get("key_liabilities"), 5),
        "proposals": validated,
        "model": active_model,
        "generated_at": now,
    }
    save_cache(conn, cache_key, payload)
    save_cache(conn, f"ai_opt:v2:latest:{canon}", payload)
    return {**payload, "cached": False}
