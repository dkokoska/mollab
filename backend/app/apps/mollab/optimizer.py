from datetime import datetime, timezone
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    call_gemini_json,
    get_active_gemini_model,
    require_gemini_key,
)
from .admet import predict_admet, predict_admet_batch
from .agro import compute_agro_profile, normalize_domain_profile
from .chem import compute_full_rdkit_profile
from .db import load_cache, save_cache
from .docking import dock_ligand_cached
from .pbpk import simulate_pbpk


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

        tice_key = f"tice_{dom.replace('agro_', '')}_pass"
        passes_tice = bool(agro_blk.get(tice_key, True))
        mam = agro_blk.get("mammalian_safety_score")
        passes_mam = True if mam is None else float(mam) >= 65.0
        passes_all = passes_tice and passes_mam and len(alerts) == 0
        return round(float(final_score), 1), {
            "passes_herg": passes_mam,
            "passes_dili": passes_tice,
            "passes_f": agro_blk["leaching_risk"] != "High" and agro_blk["aquatic_bioaccum_risk"] != "High",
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
        "passes_all": flags["passes_all"],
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
) -> Dict[str, Any]:
    dom = normalize_domain_profile(domain_profile)
    parent_prof = compute_full_rdkit_profile(smiles, name=name, conn=conn, domain_profile=dom)
    parent_prof.pop("mol", None)
    parent_canon = parent_prof["canonical_smiles"]
    clean_obj = (objective or "Balanced drug-like optimization").strip()
    n_gens = max(1, min(5, int(generations)))
    n_cands = max(4, min(12, int(candidates_per_gen)))
    clean_pdb = (docking_pdb_id or "3LN1").strip().upper()
    active_model = CARBON_GEMINI_MODEL if use_deep_reasoning else get_active_gemini_model()

    cache_key = (
        f"lead_opt:v1:{parent_canon}:{clean_obj.lower()[:60]}:{n_gens}:{n_cands}:"
        f"{int(include_docking)}:{clean_pdb}:{target_herg_max}:{target_dili_max}:{target_f_min}:{target_cns_mpo_min}"
        + (f":{dom}" if dom != "pharma" else "")
        + (":carbon" if use_deep_reasoning else "")
    )
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("generations"):
            return {**cached, "cached": True}

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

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
    )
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
            for e in top_elites
        )
        fail_txt = "\n".join(prior_failures[-5:]) if prior_failures else "None yet."

        domain_note = (
            f"Crop-protection discovery domain: {dom} (prioritize Tice agrochemical envelope, Briggs phloem/xylem plant mobility, low soil leaching/aquatic BCF, and high mammalian safety)."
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
                )
                rec = _candidate_record(gen_idx, c_name, mod, rat, c_prof, a_blk, pb_nca, d_aff, sc, flags)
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
