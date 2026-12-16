from datetime import datetime, timezone
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    call_gemini_json,
    get_active_gemini_model,
    require_gemini_key,
    require_llm_credentials,
)
from .admet import predict_admet, predict_admet_batch
from .agro import compute_agro_profile, compute_endocrine_disruption, normalize_domain_profile
from .chem import compute_full_rdkit_profile
from .db import load_cache, save_cache
from .discovery import get_qsar_model_detail, predict_with_qsar
from .docking import dock_ligand_cached
from .env_fate import (
    build_jurisdiction_scorecard,
    compute_environmental_fate_summary,
    compute_tier1_exposure_and_risk,
    predict_environmental_degradates,
)
from .pbpk import simulate_pbpk


def _evaluate_agro_reg_summary(
    conn: Optional[sqlite3.Connection],
    prof: Dict[str, Any],
    admet_blk: Dict[str, Any],
    dom: str,
    max_gus: float = 2.8,
) -> Dict[str, Any]:
    """Fast Phase-1 fate, Gen-1 degradate trap, Tier-1 RQ & EU/US/Brazil verdict summary for evolutionary scoring."""
    canon = prof["canonical_smiles"]
    raw = (admet_blk or {}).get("raw") or {}
    alerts = prof.get("alerts") or []
    mol = Chem.MolFromSmiles(canon)
    ed_blk = compute_endocrine_disruption(raw)
    agro_blk = compute_agro_profile(prof, raw)
    fate = compute_environmental_fate_summary(
        mol,
        prof["descriptors"],
        prof["ionization"],
        alerts,
        admet_raw=raw,
        endocrine_blk=ed_blk,
        canon_smiles=canon,
    )
    degradates: List[Dict[str, Any]] = []
    trap_count = 0
    if conn is not None and mol is not None:
        try:
            prof_copy = {**prof, "admet": admet_blk}
            degradates, trap_count = predict_environmental_degradates(
                conn,
                prof_copy,
                mol,
                fate,
                soil_ph=6.5,
                include_admet=False,
                max_degradates=6,
                domain_profile=dom,
            )
        except Exception:
            degradates, trap_count = [], 0

    exposure = compute_tier1_exposure_and_risk(
        application_rate_g_ha=100.0,
        use_pattern="foliar_spray",
        soil_ph=6.5,
        num_applications=1,
        buffer_zone_m=5.0,
        fate_summary=fate,
        desc=prof["descriptors"],
        ion=prof["ionization"],
        alerts=alerts,
        hazard_ds={},
        admet_raw=raw,
        canon_smiles=canon,
    )
    jurisdictions, _, _ = build_jurisdiction_scorecard(
        fate_summary=fate,
        exposure=exposure,
        degradates=degradates,
        alerts=alerts,
        admet_raw=raw,
        endocrine_blk=ed_blk,
        hazard_ds={},
        agro_blk=agro_blk,
    )
    jur_map = {j["jurisdiction"]: j["verdict"] for j in jurisdictions}
    tfa_or_tri = bool(fate.get("tfa_precursor") or fate.get("triazole_precursor"))
    pmt_st = str(fate.get("pmt_status") or "Low")
    gus_val = float(fate.get("gus_score") or 0.0)
    aq_rq = float(exposure.get("aquatic_rq") or 0.0)
    bee_rq = float(exposure.get("bee_rq_beerex") or 0.0)
    eu_v = jur_map.get("EU", "Unknown")

    passes_reg_safe = (
        ("vPvM" not in pmt_st and "PMT" not in pmt_st)
        and (not tfa_or_tri)
        and trap_count == 0
        and gus_val <= float(max_gus)
        and ("Not Approvable" not in eu_v)
        and aq_rq <= 1.0
        and bee_rq <= 1.0
    )
    return {
        "eu_verdict": eu_v,
        "us_verdict": jur_map.get("US", "Unknown"),
        "brazil_class": jur_map.get("Brazil", "Unknown"),
        "pmt_status": pmt_st,
        "gus_score": round(gus_val, 2),
        "tfa_or_triazole_flag": tfa_or_tri,
        "degradate_trap_count": int(trap_count),
        "aquatic_rq": round(aq_rq, 4),
        "bee_rq": round(bee_rq, 3),
        "passes_reg_safe": passes_reg_safe,
    }


def _score_candidate(
    prof: Dict[str, Any],
    admet_blk: Dict[str, Any],
    pbpk_nca: Dict[str, Any],
    dock_aff: Optional[float],
    target_herg_max: float,
    target_dili_max: float,
    target_f_min: float,
    target_cns_mpo_min: Optional[float],
    include_docking: bool,
    domain_profile: str = "agro_herbicide",
    reg_blk: Optional[Dict[str, Any]] = None,
    enforce_reg_safe_gates: bool = True,
    avoid_pmt_vpvm: bool = True,
    avoid_tfa_triazole: bool = True,
    max_gus: float = 2.8,
) -> Tuple[float, Dict[str, bool]]:
    desc = prof["descriptors"]
    raw = (admet_blk or {}).get("raw") or {}
    alerts = prof.get("alerts") or []
    rules = prof.get("rules") or {}
    dom = normalize_domain_profile(domain_profile)

    herg = float(raw.get("hERG", 0.5))
    dili = float(raw.get("DILI", 0.5))
    bioavail = float(pbpk_nca.get("bioavailability_pct", 0.0))

    if dom.startswith("agro_"):
        agro_blk = compute_agro_profile(prof, raw)
        key_map = {
            "agro_herbicide": "herbicide_score",
            "agro_fungicide": "fungicide_score",
            "agro_insecticide": "insecticide_score",
        }
        base_score = float(agro_blk.get(key_map.get(dom, "herbicide_score"), 50.0))
        if include_docking and dock_aff is not None:
            dock_pts = max(0.0, min(1.0, (-dock_aff - 4.5) / 5.5)) * 100.0
            final_score = 0.80 * base_score + 0.20 * dock_pts
        else:
            final_score = base_score

        if enforce_reg_safe_gates and reg_blk:
            pmt_s = str(reg_blk.get("pmt_status") or "")
            if avoid_pmt_vpvm and ("vPvM" in pmt_s or "PMT" in pmt_s):
                final_score -= 18.0
            if avoid_tfa_triazole and reg_blk.get("tfa_or_triazole_flag"):
                final_score -= 12.0
            if int(reg_blk.get("degradate_trap_count") or 0) > 0:
                final_score -= 10.0
            if "Not Approvable" in str(reg_blk.get("eu_verdict") or ""):
                final_score -= 15.0
            if float(reg_blk.get("gus_score") or 0.0) > float(max_gus):
                final_score -= 8.0
            if float(reg_blk.get("aquatic_rq") or 0.0) > 1.0 or float(reg_blk.get("bee_rq") or 0.0) > 1.0:
                final_score -= 8.0
            final_score = max(0.0, min(100.0, final_score))

        tice_key = f"tice_{dom.replace('agro_', '')}_pass"
        passes_tice = bool(agro_blk.get(tice_key, True))
        mam = agro_blk.get("mammalian_safety_score")
        passes_mam = True if mam is None else float(mam) >= 65.0
        passes_reg = True if (not enforce_reg_safe_gates or not reg_blk) else bool(reg_blk.get("passes_reg_safe", True))
        passes_all = passes_tice and passes_mam and passes_reg and len(alerts) == 0
        return round(float(final_score), 1), {
            "passes_herg": passes_mam,
            "passes_dili": passes_tice,
            "passes_f": agro_blk["leaching_risk"] != "High" and agro_blk["aquatic_bioaccum_risk"] != "High",
            "passes_reg_safe": passes_reg,
            "passes_all": passes_all,
        }

    qed = float(desc.get("qed", 0.0))
    sa = float(desc.get("sa_score", 5.0))
    cns_mpo = float(desc.get("cns_mpo", 0.0))

    ames = float(raw.get("AMES", 0.3))
    clintox = float(raw.get("ClinTox", 0.3))

    qed_pts = min(1.0, max(0.0, qed)) * 20.0
    if herg <= target_herg_max:
        herg_pts = 20.0
    else:
        herg_pts = max(0.0, 20.0 * (1.0 - (herg - target_herg_max) / max(0.25, 1.0 - target_herg_max)))

    if dili <= target_dili_max:
        dili_pts = 16.0
    else:
        dili_pts = max(0.0, 16.0 * (1.0 - (dili - target_dili_max) / max(0.25, 1.0 - target_dili_max)))

    f_pts = 20.0 * min(1.0, max(0.0, bioavail / max(20.0, target_f_min)))

    clean_pts = 0.0
    if rules.get("lipinski_pass"):
        clean_pts += 4.0
    if len(alerts) == 0:
        clean_pts += 4.0
    if sa <= 4.5:
        clean_pts += 4.0
    else:
        clean_pts += max(0.0, 4.0 * (1.0 - (sa - 4.5) / 5.5))

    if target_cns_mpo_min is not None and target_cns_mpo_min > 0:
        extra_pts = 12.0 * min(1.0, max(0.0, cns_mpo / target_cns_mpo_min))
    else:
        extra_pts = 12.0 * max(0.0, 1.0 - 0.5 * (ames + clintox))

    base_score = qed_pts + herg_pts + dili_pts + f_pts + clean_pts + extra_pts

    if include_docking and dock_aff is not None:
        dock_pts = max(0.0, min(1.0, (-dock_aff - 4.5) / 5.5)) * 100.0
        final_score = 0.80 * base_score + 0.20 * dock_pts
    else:
        final_score = base_score

    passes_herg = herg <= target_herg_max
    passes_dili = dili <= target_dili_max
    passes_f = bioavail >= target_f_min
    passes_cns = True if (target_cns_mpo_min is None) else (cns_mpo >= target_cns_mpo_min)
    passes_all = passes_herg and passes_dili and passes_f and passes_cns and len(alerts) == 0

    return round(float(final_score), 1), {
        "passes_herg": passes_herg,
        "passes_dili": passes_dili,
        "passes_f": passes_f,
        "passes_all": passes_all,
    }


def _normalize_qsar_to_100(pred_val: float, qsar_meta: Optional[Dict[str, Any]]) -> float:
    if not qsar_meta:
        return 50.0
    task_t = qsar_meta.get("task_type", "regression")
    higher = bool(qsar_meta.get("higher_is_better", True))
    if task_t == "classification":
        norm = max(0.0, min(1.0, float(pred_val)))
        if not higher:
            norm = 1.0 - norm
        return round(norm * 100.0, 1)
    lo = float(qsar_meta.get("target_min") if qsar_meta.get("target_min") is not None else 4.0)
    hi = float(qsar_meta.get("target_max") if qsar_meta.get("target_max") is not None else 9.0)
    span = max(0.5, hi - lo)
    norm = max(0.0, min(1.0, (float(pred_val) - lo) / span))
    if not higher:
        norm = 1.0 - norm
    return round(norm * 100.0, 1)


def _candidate_record(
    generation: int,
    name: str,
    modification: str,
    rationale: str,
    prof: Dict[str, Any],
    admet_blk: Dict[str, Any],
    pbpk_nca: Dict[str, Any],
    dock_aff: Optional[float],
    mpo_score: float,
    flags: Dict[str, bool],
    reg_blk: Optional[Dict[str, Any]] = None,
    qsar_pred: Optional[float] = None,
    qsar_ad_status: Optional[str] = None,
) -> Dict[str, Any]:
    d = prof["descriptors"]
    raw = (admet_blk or {}).get("raw") or {}
    alerts = prof.get("alerts") or []
    return {
        "generation": generation,
        "name": name,
        "modification": modification,
        "rationale": rationale,
        "canonical_smiles": prof["canonical_smiles"],
        "svg": prof["svg"],
        "mpo_score": mpo_score,
        "mw": d["mw"],
        "clogp": d["clogp"],
        "tpsa": d["tpsa"],
        "qed": d["qed"],
        "sa_score": d["sa_score"],
        "cns_mpo": d["cns_mpo"],
        "alerts_count": len(alerts),
        "high_alerts_count": sum(1 for a in alerts if a.get("severity") == "high"),
        "alert_tags": [f"{a.get('catalog')}: {a.get('description')}" for a in alerts[:6]],
        "herg_prob": round(float(raw["hERG"]), 3) if "hERG" in raw else None,
        "dili_prob": round(float(raw["DILI"]), 3) if "DILI" in raw else None,
        "ames_prob": round(float(raw["AMES"]), 3) if "AMES" in raw else None,
        "hia_prob": round(float(raw["HIA_Hou"]), 3) if "HIA_Hou" in raw else None,
        "pbpk_bioavail_pct": pbpk_nca.get("bioavailability_pct"),
        "pbpk_cmax_ng_ml": pbpk_nca.get("cmax_ng_ml"),
        "docking_affinity_kcal": dock_aff,
        "passes_herg": flags["passes_herg"],
        "passes_dili": flags["passes_dili"],
        "passes_f": flags["passes_f"],
        "passes_reg_safe": flags.get("passes_reg_safe"),
        "passes_all": flags["passes_all"],
        "eu_verdict": reg_blk.get("eu_verdict") if reg_blk else None,
        "us_verdict": reg_blk.get("us_verdict") if reg_blk else None,
        "brazil_class": reg_blk.get("brazil_class") if reg_blk else None,
        "pmt_status": reg_blk.get("pmt_status") if reg_blk else None,
        "gus_score": reg_blk.get("gus_score") if reg_blk else None,
        "tfa_or_triazole_flag": reg_blk.get("tfa_or_triazole_flag") if reg_blk else None,
        "degradate_trap_count": reg_blk.get("degradate_trap_count") if reg_blk else None,
        "aquatic_rq": reg_blk.get("aquatic_rq") if reg_blk else None,
        "bee_rq": reg_blk.get("bee_rq") if reg_blk else None,
        "qsar_pred": qsar_pred,
        "qsar_ad_status": qsar_ad_status,
    }


def run_lead_optimization_loop(
    conn: sqlite3.Connection,
    smiles: str,
    name: Optional[str] = None,
    objective: str = "Improve oral bioavailability, reduce hERG & DILI toxicity risk, and maintain balanced QED/SA",
    generations: int = 3,
    candidates_per_gen: int = 8,
    include_docking: bool = False,
    docking_pdb_id: str = "3LN1",
    target_herg_max: float = 0.30,
    target_dili_max: float = 0.40,
    target_f_min: float = 50.0,
    target_cns_mpo_min: Optional[float] = None,
    use_deep_reasoning: bool = False,
    force: bool = False,
    domain_profile: str = "agro_herbicide",
    enforce_reg_safe_gates: bool = True,
    avoid_pmt_vpvm: bool = True,
    avoid_tfa_triazole: bool = True,
    max_gus: float = 2.8,
    qsar_model_id: Optional[int] = None,
) -> Dict[str, Any]:
    dom = normalize_domain_profile(domain_profile)
    parent_prof = compute_full_rdkit_profile(smiles, name=name, conn=conn, domain_profile=dom)
    parent_prof.pop("mol", None)
    parent_canon = parent_prof["canonical_smiles"]
    clean_obj = (objective or "Balanced drug-like optimization").strip()
    n_gens = max(1, min(5, int(generations)))
    n_cands = max(4, min(12, int(candidates_per_gen)))
    clean_pdb = (docking_pdb_id or "3LN1").strip().upper()

    qsar_meta: Optional[Dict[str, Any]] = None
    if qsar_model_id is not None:
        try:
            qsar_meta = get_qsar_model_detail(conn, int(qsar_model_id))
        except Exception:
            qsar_meta = None

    core_conn = get_connection()
    try:
        llm_prov, api_key, active_model = require_llm_credentials(core_conn)
    finally:
        core_conn.close()
    if llm_prov == "gemini" and use_deep_reasoning:
        active_model = CARBON_GEMINI_MODEL

    reg_sig = f":reg{int(enforce_reg_safe_gates)}{int(avoid_pmt_vpvm)}{int(avoid_tfa_triazole)}{round(float(max_gus), 1)}" if dom.startswith("agro_") else ""
    qsar_sig = f":qsar{int(qsar_model_id)}" if qsar_meta is not None and qsar_model_id is not None else ""
    cache_key = (
        f"lead_opt:v1:{parent_canon}:{clean_obj.lower()[:60]}:{n_gens}:{n_cands}:"
        f"{int(include_docking)}:{clean_pdb}:{target_herg_max}:{target_dili_max}:{target_f_min}:{target_cns_mpo_min}"
        + (f":{dom}" if dom != "pharma" else "")
        + reg_sig
        + qsar_sig
        + (f":{active_model}" if llm_prov == "local_openai" else (":carbon" if use_deep_reasoning else ""))
    )
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("generations"):
            return {**cached, "cached": True}

    # Gen 0: Parent baseline
    p_admet = predict_admet(conn, parent_canon, parent_prof, force=False)
    p_pbpk = simulate_pbpk(
        {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True},
        parent_prof,
        p_admet.get("pbpk_priors"),
    )["nca"]

    p_dock: Optional[float] = None
    if include_docking:
        try:
            d_res = dock_ligand_cached(
                conn,
                smiles=parent_canon,
                pdb_id=clean_pdb,
                num_poses=2,
                conformer_count=6,
            )
            if d_res.get("poses"):
                p_dock = float(d_res["poses"][0]["affinity_kcal_mol"])
        except Exception:
            p_dock = None

    p_reg = (
        _evaluate_agro_reg_summary(conn, parent_prof, p_admet, dom, max_gus=max_gus)
        if dom.startswith("agro_")
        else None
    )
    p_score, p_flags = _score_candidate(
        parent_prof,
        p_admet,
        p_pbpk,
        p_dock,
        target_herg_max,
        target_dili_max,
        target_f_min,
        target_cns_mpo_min,
        include_docking,
        dom,
        reg_blk=p_reg,
        enforce_reg_safe_gates=enforce_reg_safe_gates,
        avoid_pmt_vpvm=avoid_pmt_vpvm,
        avoid_tfa_triazole=avoid_tfa_triazole,
        max_gus=max_gus,
    )
    p_qsar_pred: Optional[float] = None
    p_qsar_ad: Optional[str] = None
    if qsar_meta is not None and qsar_model_id is not None:
        try:
            q_parent = predict_with_qsar(conn, int(qsar_model_id), [parent_canon]).get(parent_canon)
            if q_parent:
                p_qsar_pred = float(q_parent["predicted_value"])
                p_qsar_ad = str(q_parent["qsar_ad_status"])
                p_score = round(0.80 * p_score + 0.20 * _normalize_qsar_to_100(p_qsar_pred, qsar_meta), 1)
        except Exception:
            pass
    parent_rec = _candidate_record(
        0,
        parent_prof["name"],
        "Starting Hit (Parent)",
        "Baseline compound prior to evolutionary optimization.",
        parent_prof,
        p_admet,
        p_pbpk,
        p_dock,
        p_score,
        p_flags,
        reg_blk=p_reg,
        qsar_pred=p_qsar_pred,
        qsar_ad_status=p_qsar_ad,
    )

    seen_smiles: set[str] = {parent_canon}
    elite_pool: List[Dict[str, Any]] = [parent_rec]
    generation_summaries: List[Dict[str, Any]] = [
        {
            "generation": 0,
            "best_score": p_score,
            "mean_score": p_score,
            "valid_count": 1,
            "best_candidate_name": parent_rec["name"],
            "candidates": [parent_rec],
        }
    ]

    prior_failures: List[str] = []
    warnings: List[str] = []
    for gen_idx in range(1, n_gens + 1):
        top_elites = sorted(elite_pool, key=lambda c: c["mpo_score"], reverse=True)[:3]
        elites_txt = "\n".join(
            f"- {e['name']} | SMILES={e['canonical_smiles']} | MPO={e['mpo_score']}/100 | "
            f"cLogP={e['clogp']}, TPSA={e['tpsa']}, QED={e['qed']}, SA={e['sa_score']}, "
            f"hERG={e['herg_prob']} (target<={target_herg_max}), DILI={e['dili_prob']} (target<={target_dili_max}), "
            f"F={e['pbpk_bioavail_pct']}% (target>={target_f_min}%), CNS_MPO={e['cns_mpo']}"
            + (f", Dock({clean_pdb})={e['docking_affinity_kcal']} kcal/mol" if e["docking_affinity_kcal"] is not None else "")
            + (f", QSAR({qsar_meta['name']})={e['qsar_pred']} [{e['qsar_ad_status']}]" if e.get("qsar_pred") is not None and qsar_meta else "")
            for e in top_elites
        )
        fail_txt = "\n".join(prior_failures[-5:]) if prior_failures else "None yet."

        domain_note = (
            f"Crop-protection discovery domain: {dom} (prioritize Tice agrochemical envelope, Briggs phloem/xylem plant mobility, low soil leaching/aquatic BCF, and high mammalian safety"
            + (
                f"; HARD REGULATORY GATES: avoid EU CLP PMT/vPvM, avoid -CF3/TFA & 1,2,4-triazole persistent precursors, keep GUS <= {max_gus}, minimize toxic/groundwater degradate traps, and keep Aquatic/Bee RQ <= 1.0"
                if enforce_reg_safe_gates
                else ""
            )
            + ")."
            if dom.startswith("agro_")
            else f"Target Thresholds: hERG <= {target_herg_max}, DILI <= {target_dili_max}, Oral F% >= {target_f_min}%"
            + (f", CNS MPO >= {target_cns_mpo_min}" if target_cns_mpo_min is not None else "")
        )
        prompt = (
            f"You are an autonomous {'agrochemical' if dom.startswith('agro_') else 'medicinal-chemistry'} optimization engine (Generation {gen_idx} of {n_gens}).\n"
            f"Starting Parent: {parent_prof['name']} ({parent_canon})\n"
            f"Optimization Objective: {clean_obj}\n"
            + domain_note
            + (f", Tight binding to PDB {clean_pdb}" if include_docking else "")
            + f"\n\nCurrent Top Elite Molecules:\n{elites_txt}\n\n"
            f"Key Failure Modes Observed So Far:\n{fail_txt}\n\n"
            f"Already explored SMILES (DO NOT repeat these exact molecules): {', '.join(list(seen_smiles)[:25])}\n\n"
            f"Design {n_cands} diverse, synthetically realistic analogs building upon the best elites above.\n"
            "IMPORTANT: Do NOT use E/Z backslash stereochemistry (\\) in SMILES strings; emit clean canonical SMILES without backslashes.\n"
            "Return valid JSON:\n"
            '{"proposals": [{"name": "short name", "modification": "concise edit", "proposed_smiles": "VALID RDKit SMILES", "rationale": "1 sentence why it fixes remaining liabilities"}]}'
        )

        parsed: Optional[Dict[str, Any]] = None
        last_err: Optional[Exception] = None
        for attempt in range(2):
            try:
                p_text = (
                    prompt
                    if attempt == 0
                    else prompt + "\nReturn strict valid JSON only, escaping any special characters."
                )
                extra_kwargs = (
                    {"model": CARBON_GEMINI_MODEL, "thinking_level": "HIGH"}
                    if use_deep_reasoning
                    else {}
                )
                parsed = call_gemini_json(
                    api_key,
                    p_text,
                    temperature=0.45 if attempt == 0 else 0.2,
                    timeout=110 if use_deep_reasoning else (50 if attempt == 0 else 55),
                    **extra_kwargs,
                )
                break
            except ValueError as exc:
                last_err = exc
                if attempt == 0:
                    time.sleep(1.0)

        if parsed is None:
            if any(c["generation"] > 0 for c in elite_pool):
                warnings.append(
                    f"Generation {gen_idx} stopped early ({last_err}); returning best candidates from prior generation(s)."
                )
                break
            raise ValueError(f"Generation {gen_idx} failed: {last_err}") from last_err

        raw_props = parsed.get("proposals") or parsed.get("candidates") or parsed.get("analogs") or []
        if not isinstance(raw_props, list):
            raw_props = []

        valid_entries: List[Tuple[str, str, str, Dict[str, Any]]] = []
        for item in raw_props:
            if not isinstance(item, dict):
                continue
            raw_smi = str(item.get("proposed_smiles") or "").strip()
            if not raw_smi:
                continue
            c_name = str(item.get("name") or f"Gen{gen_idx}-Analog").strip()
            mod = str(item.get("modification") or "Analog edit").strip()
            rat = str(item.get("rationale") or "").strip()
            try:
                c_prof = compute_full_rdkit_profile(raw_smi, name=c_name, conn=conn, domain_profile=dom)
                c_prof.pop("mol", None)
            except ValueError:
                continue
            c_smi = c_prof["canonical_smiles"]
            if c_smi in seen_smiles:
                continue
            seen_smiles.add(c_smi)
            valid_entries.append((c_name, mod, rat, c_prof))
            if len(valid_entries) >= n_cands:
                break

        gen_candidates: List[Dict[str, Any]] = []
        if valid_entries:
            batch_smiles = [e[3]["canonical_smiles"] for e in valid_entries]
            profiles_map = {e[3]["canonical_smiles"]: e[3] for e in valid_entries}
            admet_map = predict_admet_batch(conn, batch_smiles, profiles_by_smiles=profiles_map)
            qsar_batch_map = (
                predict_with_qsar(conn, int(qsar_model_id), batch_smiles)
                if qsar_meta is not None and qsar_model_id is not None
                else {}
            )
            for c_name, mod, rat, c_prof in valid_entries:
                c_smi = c_prof["canonical_smiles"]
                a_blk = admet_map.get(c_smi) or {}
                try:
                    pb_nca = simulate_pbpk(
                        {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True},
                        c_prof,
                        a_blk.get("pbpk_priors"),
                    )["nca"]
                except Exception:
                    pb_nca = {}

                d_aff: Optional[float] = None
                if include_docking:
                    try:
                        d_res = dock_ligand_cached(
                            conn,
                            smiles=c_smi,
                            pdb_id=clean_pdb,
                            num_poses=2,
                            conformer_count=6,
                        )
                        if d_res.get("poses"):
                            d_aff = float(d_res["poses"][0]["affinity_kcal_mol"])
                    except Exception:
                        d_aff = None

                c_reg = (
                    _evaluate_agro_reg_summary(conn, c_prof, a_blk, dom, max_gus=max_gus)
                    if dom.startswith("agro_")
                    else None
                )
                sc, flags = _score_candidate(
                    c_prof,
                    a_blk,
                    pb_nca,
                    d_aff,
                    target_herg_max,
                    target_dili_max,
                    target_f_min,
                    target_cns_mpo_min,
                    include_docking,
                    dom,
                    reg_blk=c_reg,
                    enforce_reg_safe_gates=enforce_reg_safe_gates,
                    avoid_pmt_vpvm=avoid_pmt_vpvm,
                    avoid_tfa_triazole=avoid_tfa_triazole,
                    max_gus=max_gus,
                )
                q_cand = qsar_batch_map.get(c_smi)
                c_qsar_pred: Optional[float] = None
                c_qsar_ad: Optional[str] = None
                if q_cand and qsar_meta is not None:
                    c_qsar_pred = float(q_cand["predicted_value"])
                    c_qsar_ad = str(q_cand["qsar_ad_status"])
                    sc = round(0.80 * sc + 0.20 * _normalize_qsar_to_100(c_qsar_pred, qsar_meta), 1)
                rec = _candidate_record(
                    gen_idx,
                    c_name,
                    mod,
                    rat,
                    c_prof,
                    a_blk,
                    pb_nca,
                    d_aff,
                    sc,
                    flags,
                    reg_blk=c_reg,
                    qsar_pred=c_qsar_pred,
                    qsar_ad_status=c_qsar_ad,
                )
                gen_candidates.append(rec)
                elite_pool.append(rec)

                # Record specific constraint miss feedback for next Gemini generation
                misses: List[str] = []
                if not flags["passes_herg"]:
                    misses.append(f"hERG={rec['herg_prob']}")
                if not flags["passes_dili"]:
                    misses.append(f"DILI={rec['dili_prob']}")
                if not flags["passes_f"]:
                    misses.append(f"F={rec['pbpk_bioavail_pct']}%")
                if rec["alerts_count"] > 0:
                    misses.append(f"{rec['alerts_count']} structural alert(s)")
                if c_reg and enforce_reg_safe_gates and not c_reg.get("passes_reg_safe"):
                    if "Not Approvable" in str(c_reg.get("eu_verdict") or ""):
                        misses.append(f"EU {c_reg['eu_verdict']}")
                    if c_reg.get("tfa_or_triazole_flag"):
                        misses.append("CF3/triazole persistent precursor")
                    if "PMT" in str(c_reg.get("pmt_status") or "") or "vPvM" in str(c_reg.get("pmt_status") or ""):
                        misses.append(f"CLP {c_reg['pmt_status']}")
                    if float(c_reg.get("gus_score") or 0.0) > float(max_gus):
                        misses.append(f"GUS={c_reg['gus_score']} > {max_gus}")
                    if int(c_reg.get("degradate_trap_count") or 0) > 0:
                        misses.append(f"{c_reg['degradate_trap_count']} degradate trap(s)")
                    if float(c_reg.get("aquatic_rq") or 0.0) > 1.0:
                        misses.append(f"Aquatic RQ={c_reg['aquatic_rq']}")
                if misses:
                    prior_failures.append(f"{c_name} ({mod}) missed: {', '.join(misses)}")

        gen_candidates.sort(key=lambda r: r["mpo_score"], reverse=True)
        best_gen = gen_candidates[0]["mpo_score"] if gen_candidates else generation_summaries[-1]["best_score"]
        mean_gen = (
            round(sum(c["mpo_score"] for c in gen_candidates) / len(gen_candidates), 1)
            if gen_candidates
            else generation_summaries[-1]["mean_score"]
        )
        generation_summaries.append(
            {
                "generation": gen_idx,
                "best_score": best_gen,
                "mean_score": mean_gen,
                "valid_count": len(gen_candidates),
                "best_candidate_name": gen_candidates[0]["name"] if gen_candidates else "None",
                "candidates": gen_candidates,
            }
        )

    non_parent = [c for c in elite_pool if c["generation"] > 0]
    non_parent.sort(key=lambda c: c["mpo_score"], reverse=True)
    top_winners = non_parent[:6]
    best_overall = top_winners[0]["mpo_score"] if top_winners else p_score

    result = {
        "parent_smiles": parent_canon,
        "parent_name": parent_prof["name"],
        "objective": clean_obj,
        "include_docking": include_docking,
        "docking_pdb_id": clean_pdb if include_docking else None,
        "parent_score": p_score,
        "best_score": best_overall,
        "score_gain": round(best_overall - p_score, 1),
        "total_evaluated": len(non_parent),
        "qsar_model_name": qsar_meta["name"] if qsar_meta else None,
        "model": active_model,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
        "warnings": warnings,
        "parent_record": parent_rec,
        "top_winners": top_winners,
        "generations": generation_summaries,
    }
    save_cache(conn, cache_key, result)
    save_cache(conn, f"lead_opt:v1:latest:{parent_canon}", result)
    return result
