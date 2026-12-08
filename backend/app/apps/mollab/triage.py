from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import sqlite3
from typing import Any, Dict, List, Optional

from ...core.database import get_connection
from ...core.llm import DECISION_GEMINI_MODEL, call_gemini_decisions, require_gemini_key
from .admet import predict_admet_batch
from .chem import compute_full_rdkit_profile
from .db import load_cache, save_cache
from .pbpk import simulate_pbpk

_DECISION_QUESTIONS: Dict[str, Any] = {
    "advance_to_synthesis": {
        "type": "noul",
        "instructions": "Should this analog advance to wet-lab synthesis and cellular assay testing given the discovery objective?",
        "criteria": {
            "true_description": "Clean or favorable drug-likeness, acceptable ADMET/tox risk, balanced PK/oral bioavailability, and low synthetic complexity.",
            "false_description": "Severe toxicity flags (high hERG/DILI/AMES), structural alerts, very poor PK/bioavailability, or excessive synthetic burden.",
        },
    },
    "synthetic_tractability": {
        "type": "score",
        "instructions": "Rate synthetic tractability & building-block accessibility (0 = intractable, 3 = straightforward).",
        "criteria": [
            "Intractable or high-risk multistep route with unstable motifs or SA > 6.5.",
            "Moderately challenging synthesis requiring specialized protecting groups or SA 4.5-6.5.",
            "Standard 3-5 step medicinal chemistry route using common couplings (SA 3.0-4.5).",
            "Rapid 1-2 step late-stage diversification from commodity monomers (SA < 3.0).",
        ],
    },
    "liability_profile": {
        "type": "choice",
        "instructions": "Classify the primary medicinal chemistry risk profile of this candidate.",
        "criteria": {
            "clean": "Balanced physicochemical properties, zero structural alerts, low hERG/DILI/AMES risk, good oral exposure.",
            "manageable_pk": "Mostly safe, but moderate lipophilicity, solubility, clearance, or TPSA/efflux trade-off to watch.",
            "structural_alert": "Contains PAINS, Brenk, or reactive functional alerts that may compromise assay selectivity or stability.",
            "tox_flag": "High predicted hERG, DILI, AMES, or ClinTox liability requiring structural redesign.",
        },
    },
    "medchem_desirability": {
        "type": "score",
        "instructions": "Score overall medicinal-chemistry lead desirability for this compound relative to the objective (0 = poor, 4 = top lead).",
        "criteria": [
            "Poor: fails key safety/PK criteria or has major alerts.",
            "Suboptimal: multiple property or ADMET liabilities need fixing.",
            "Acceptable backup: viable scaffold with minor PK/safety compromises.",
            "Strong candidate: good property balance, low toxicity risk, solid oral F%.",
            "Exceptional top lead: optimal multi-parameter potency/PK/safety balance and clean synthetic profile.",
        ],
    },
}


def _build_triage_card_text(
    prof: Dict[str, Any],
    admet_blk: Dict[str, Any],
    pbpk_nca: Dict[str, Any],
    objective: str,
    ref_canon: str = "",
) -> str:
    d = prof["descriptors"]
    raw = (admet_blk or {}).get("raw") or {}
    alerts = [f"{a['catalog']}:{a['description']}" for a in (prof.get("alerts") or [])]
    return (
        f"Discovery Objective: {objective}\n"
        + (f"Parent Reference SMILES: {ref_canon}\n" if ref_canon else "")
        + f"Candidate: {prof['name']} | Canonical SMILES: {prof['canonical_smiles']}\n"
        f"Formula: {prof['formula']} | Ionization: {prof['ionization']['ionization_type']}\n"
        f"Physicochemical: MW={d['mw']}, cLogP={d['clogp']}, LogD7.4={d['logd_74']}, TPSA={d['tpsa']}, "
        f"HBD={d['hbd']}, HBA={d['hba']}, RotB={d['rotb']}, Fsp3={d['fsp3']}, "
        f"QED={d['qed']}, SA_Score={d['sa_score']}/10, CNS_MPO={d['cns_mpo']}/6\n"
        f"Solubility & Rules: ESOL_logS={prof['solubility']['esol_logs']} ({prof['solubility']['solubility_class']}), "
        f"Lipinski={'Pass' if prof['rules']['lipinski_pass'] else 'Fail'}, BOILED-Egg={prof['boiled_egg']['region']}\n"
        f"Structural Alerts ({len(alerts)}): {', '.join(alerts[:4]) or 'None'}\n"
        f"ADMET-AI Probabilities: HIA={raw.get('HIA_Hou', 'N/A')}, BBB={raw.get('BBB_Martins', 'N/A')}, "
        f"hERG={raw.get('hERG', 'N/A')}, DILI={raw.get('DILI', 'N/A')}, AMES={raw.get('AMES', 'N/A')}, "
        f"ClinTox={raw.get('ClinTox', 'N/A')}, CYP3A4_inh={raw.get('CYP3A4_Veith', 'N/A')}, "
        f"Clearance_Hep={raw.get('Clearance_Hepatocyte_AZ', 'N/A')}\n"
        f"100mg Oral PBPK: Bioavailability_F%={pbpk_nca.get('bioavailability_pct', 'N/A')}, "
        f"Cmax_ng_ml={pbpk_nca.get('cmax_ng_ml', 'N/A')}, t1_2_hr={pbpk_nca.get('half_life_hr', 'N/A')}"
    )


def _extract_triage_metrics(
    name: str,
    canon: str,
    svg: str,
    resp: Dict[str, Any],
    cached: bool,
) -> Dict[str, Any]:
    ans = resp.get("answers") or {}
    adv = ans.get("advance_to_synthesis") or {}
    trac = ans.get("synthetic_tractability") or {}
    liab = ans.get("liability_profile") or {}
    desir = ans.get("medchem_desirability") or {}

    advance_prob = round(float(adv.get("noul", 0.5)), 3)
    desir_raw = float(desir.get("score", 2.0))
    trac_raw = float(trac.get("score", 1.5))
    desirability_score = round(max(0.0, min(100.0, (desir_raw / 4.0) * 100.0)), 1)
    tractability_score = round(max(0.0, min(100.0, (trac_raw / 3.0) * 100.0)), 1)
    risk_class = str(liab.get("choice") or "manageable_pk")
    risk_confidence = round(float(liab.get("confidence", 0.5)), 3)
    raw_probs = liab.get("probabilities") if isinstance(liab.get("probabilities"), dict) else {}
    risk_probs = {str(k): round(float(v), 3) for k, v in raw_probs.items()}
    priority_index = round(desirability_score * 0.6 + advance_prob * 40.0, 1)

    return {
        "name": name,
        "canonical_smiles": canon,
        "svg": svg,
        "advance_prob": advance_prob,
        "advance_confidence": round(float(adv.get("confidence", advance_prob)), 3),
        "desirability_score": desirability_score,
        "tractability_score": tractability_score,
        "priority_index": priority_index,
        "risk_class": risk_class,
        "risk_confidence": risk_confidence,
        "risk_probabilities": risk_probs,
        "cached": cached,
    }


def triage_analogs_calibrated(
    conn: sqlite3.Connection,
    compounds: List[Dict[str, str]],
    objective: str = "Balanced oral small-molecule lead with clean hERG/DILI safety and good F%",
    reference_smiles: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Run zero-output-token calibrated medchem triage via gemini-decision-1."""
    if not compounds:
        raise ValueError("Supply at least one compound to triage.")

    clean_obj = (objective or "Balanced oral lead discovery").strip()
    obj_hash = hashlib.sha256(clean_obj.lower().encode("utf-8")).hexdigest()[:12]

    parsed: List[Dict[str, Any]] = []
    canon_list: List[str] = []
    seen: set[str] = set()
    for idx, item in enumerate(compounds[:25]):
        smi = str(item.get("smiles") or "").strip()
        nm = str(item.get("name") or f"Cmpd {idx + 1}").strip()
        if not smi:
            continue
        try:
            prof = compute_full_rdkit_profile(smi, name=nm)
            prof.pop("mol", None)
        except ValueError:
            continue
        cs = prof["canonical_smiles"]
        if cs in seen:
            continue
        seen.add(cs)
        parsed.append(prof)
        canon_list.append(cs)

    if not parsed:
        raise ValueError("No valid SMILES structures supplied for calibrated triage.")

    ref_canon = ""
    if reference_smiles and reference_smiles.strip():
        try:
            ref_p = compute_full_rdkit_profile(reference_smiles)
            ref_canon = ref_p["canonical_smiles"]
        except Exception:
            ref_canon = ""

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    prof_map = {p["canonical_smiles"]: p for p in parsed}
    admet_map = predict_admet_batch(conn, canon_list, profiles_by_smiles=prof_map)

    cards_to_eval: List[Dict[str, Any]] = []
    items_out: List[Dict[str, Any]] = []
    total_input_tokens = 0

    for p in parsed:
        cs = p["canonical_smiles"]
        cache_key = f"dec_triage:v1:{obj_hash}:{cs}"
        if not force:
            cached_resp = load_cache(conn, cache_key, ttl_seconds=604800)
            if isinstance(cached_resp, dict) and cached_resp.get("answers"):
                items_out.append(_extract_triage_metrics(p["name"], cs, p["svg"], cached_resp, cached=True))
                continue

        admet_blk = admet_map.get(cs) or {}
        pb_nca = simulate_pbpk(
            {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "_skip_baseline": True},
            p,
            admet_blk.get("pbpk_priors"),
        )["nca"]
        card_text = _build_triage_card_text(p, admet_blk, pb_nca, clean_obj, ref_canon)
        cards_to_eval.append({"prof": p, "canon": cs, "cache_key": cache_key, "card_text": card_text})

    if cards_to_eval:
        def _eval_one(entry: Dict[str, Any]) -> Dict[str, Any]:
            return call_gemini_decisions(
                api_key,
                input_content=entry["card_text"],
                questions=_DECISION_QUESTIONS,
                model=DECISION_GEMINI_MODEL,
                timeout=30,
            )

        with ThreadPoolExecutor(max_workers=min(4, len(cards_to_eval))) as pool:
            resps = list(pool.map(_eval_one, cards_to_eval))

        for entry, resp in zip(cards_to_eval, resps):
            save_cache(conn, entry["cache_key"], resp)
            usage = resp.get("usage") or {}
            total_input_tokens += int(usage.get("total_input_tokens") or 0)
            items_out.append(
                _extract_triage_metrics(
                    entry["prof"]["name"],
                    entry["canon"],
                    entry["prof"]["svg"],
                    resp,
                    cached=False,
                )
            )

    items_out.sort(key=lambda x: x["priority_index"], reverse=True)
    for rank_idx, it in enumerate(items_out, start=1):
        it["rank"] = rank_idx

    return {
        "objective": clean_obj,
        "model": DECISION_GEMINI_MODEL,
        "total_output_tokens": 0,
        "total_input_tokens": total_input_tokens,
        "evaluated_count": len(items_out),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "items": items_out,
    }
