import csv
from datetime import datetime, timezone
import io
import json
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse, Response
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem

from .admet import get_engine_status, predict_admet, predict_admet_batch
from .agent import delete_agent_thread, get_agent_thread, list_agent_threads, run_agent_chat
from .agro import AGRO_REFERENCE_ACTIVES, DOMAIN_PROFILE_META, compute_agro_profile
from .ai_copilot import generate_medchem_optimization
from .assay_feedback import import_wetlab_assay_feedback
from .downstream_exports import build_downstream_export_zip
from .plant_biokinetics import simulate_plant_biokinetics, simulate_plant_biokinetics_overlay
from .alerts import (
    ALERT_SUITES_META,
    create_custom_alert,
    delete_custom_alert,
    evaluate_structural_alerts,
    list_custom_alerts,
    screen_molecule_alerts,
    update_custom_alert,
)
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, morgan_fp_bytes, render_svg, standardize_smiles
from .cofolding import (
    import_cofolded_complex,
    list_cofolding_jobs,
    list_selectivity_homolog_pairs,
    prepare_cofolding_inputs,
    run_cofolding_job,
    run_cofolding_selectivity_pair,
)
from .custom_datasets import (
    _MAX_UPLOAD_BYTES as _CUSTOM_DS_MAX_UPLOAD_BYTES,
    delete_custom_dataset,
    import_custom_dataset,
    inspect_zenodo_record,
    list_custom_datasets,
    preview_dataset_upload,
    search_custom_dataset,
    sync_catalog_dataset,
    sync_zenodo_dataset,
)
from .db import get_mollab_connection, load_cache
from .discovery import (
    AGRO_NP_STARTER_LIBRARY,
    analyze_qsar_activity_cliffs,
    delete_discovery_run,
    delete_qsar_model,
    generate_brics_scaffold_hops,
    get_discovery_run,
    get_qsar_model_detail,
    list_discovery_runs,
    list_qsar_models,
    parse_uploaded_library,
    predict_qsar_endpoint_batch,
    predict_with_qsar,
    run_wide_net_screen,
    train_local_qsar,
)
from .doc2mol import (
    analyze_doc2mol_series,
    build_doc2mol_csv,
    build_doc2mol_sdf,
    delete_doc2mol_extraction,
    get_doc2mol_extraction,
    list_doc2mol_extractions,
    repair_doc2mol_extraction,
)
from .docking import (
    dock_ligand_cached,
    get_docking_targets,
    run_mutant_resistance_docking,
    run_selectivity_panel,
)
from .dossier_pack import build_portable_pack_data, render_dossier_pack_html
from .env_fate import assess_environmental_fate
from .explain import compute_atom_attribution
from .external import _library_signature, fetch_pubchem_ghs_hazards, resolve_compound_name, run_read_across
from .featurizers import list_available_featurizers, run_featurizer_benchmark
from .gpu_models import get_local_gpu_engines_status, run_cellgemma_perturbation, run_txgemma_consensus, unload_loaded_hf_model
from .iuclid import (
    MAX_IUCLID_ARCHIVE_BYTES,
    build_sample_iuclid_i6z_bytes,
    delete_iuclid_dossier,
    extract_experimental_qsar_dataset,
    get_compound_experimental_evidence,
    import_iuclid_i6z,
    list_iuclid_dossiers,
    list_iuclid_studies,
)
from .hazard_datasets import (
    get_hazard_datasets_status,
    screen_crop_hazard_datasets,
    screen_crop_hazard_summary_batch,
    seed_eu_watchlist,
    sync_apistox_dataset,
    sync_efsa_openfoodtox_dataset,
    sync_epa_ecotox_dataset,
)
from .moa_datasets import list_moa_groups, sync_agro_moa_dataset
from .moa_ml import predict_moa_deep
from .target_selectivity import lookup_cross_species_selectivity
from .literature import (
    _MAX_UPLOAD_BYTES,
    build_literature_dossier,
    extract_sar_from_document,
    get_latest_literature_dossier,
    list_mollab_deep_research_jobs,
    poll_mollab_deep_research_job,
    start_mollab_deep_research,
)
from .memory import get_memory_status, index_all_lab_memory, search_lab_memory
from .metabolism import predict_metabolites
from .mmp import ENUMERATION_TEMPLATES, R_GROUP_LIBRARY, discover_mmps, enumerate_r_groups
from .models import (
    AgentChatRequest,
    AgentChatResponse,
    AgentThreadDetailResponse,
    AgentThreadSummary,
    AlertScreenRequest,
    AlertScreenResponse,
    AssayFeedbackImportRequest,
    AssayFeedbackImportResponse,
    BricsHopRequest,
    BricsHopResponse,
    CacheClearResponse,
    CacheStatsResponse,
    CachedPanelsResponse,
    CalibratedTriageRequest,
    CalibratedTriageResponse,
    CellGemmaPerturbationRequest,
    CellGemmaPerturbationResponse,
    CofoldingJobResponse,
    CofoldingPrepareRequest,
    CofoldingPrepareResponse,
    CofoldingRunRequest,
    CofoldingSelectivityPairPreset,
    CofoldingSelectivityPairRequest,
    CofoldingSelectivityPairResponse,
    CompareRequest,
    CompareResponse,
    CompoundProfileRequest,
    CompoundProfileResponse,
    CompoundRecord,
    CompoundSaveRequest,
    CompoundUpdateRequest,
    ConformersRequest,
    ConformersResponse,
    CropHazardDatasetsResponse,
    CustomAlertCreateRequest,
    CustomAlertRecord,
    CustomAlertUpdateRequest,
    CustomDatasetPreviewResponse,
    CustomDatasetRecord,
    CustomDatasetSearchRequest,
    CustomDatasetSearchResponse,
    CustomDatasetsListResponse,
    DeepResearchJobResponse,
    DeepResearchRequest,
    DiscoveryRunSummary,
    Doc2MolExportRequest,
    Doc2MolExtractJobStatus,
    Doc2MolExtractionSummary,
    Doc2MolExtractResponse,
    Doc2MolRepairRequest,
    Doc2MolSarAnalyticsResponse,
    CompoundExperimentalEvidenceResponse,
    DockingRequest,
    DockingResistanceScanRequest,
    DockingResistanceScanResponse,
    DockingResponse,
    DockingTargetItem,
    DownstreamExportPackRequest,
    EngineStatusResponse,
    EnumerateRequest,
    EnumerateResponse,
    EnvFateAssessmentResponse,
    EnvFateRequest,
    ExperimentalQsarExtractResponse,
    ExplainRequest,
    ExplainResponse,
    FeaturizerBenchmarkRequest,
    FeaturizerBenchmarkResponse,
    FeaturizersStatusResponse,
    GhsHazardResponse,
    GpuEnginesStatusResponse,
    HazardDatasetsStatusResponse,
    IuclidDossierSummary,
    IuclidImportResponse,
    IuclidStudyRecord,
    LeadOptLoopRequest,
    LeadOptLoopResponse,
    LiteratureDossierRequest,
    LiteratureDossierResponse,
    MedChemCopilotRequest,
    MedChemCopilotResponse,
    MemoryReindexResponse,
    MemorySearchRequest,
    MemorySearchResponse,
    MemoryStatusResponse,
    MoaDeepRequest,
    MoaDeepResponse,
    MoaGroupItem,
    MetabolitesRequest,
    MetabolitesResponse,
    OecdAssessRequest,
    OecdAssessResponse,
    OecdDegradateGenotoxRequest,
    OecdDegradateGenotoxResponse,
    OecdGroupingRequest,
    OecdGroupingResponse,
    OecdQsarApplyRequest,
    OecdQsarApplyResponse,
    OecdQsarListResponse,
    OecdToolboxStatusResponse,
    OecdWebApiStartRequest,
    OecdWorkflowRunRequest,
    OecdWorkflowRunResponse,
    PbpkOverlayRequest,
    PbpkOverlayResponse,
    PbpkRequest,
    PbpkResponse,
    PlantBiokineticsOverlayRequest,
    PlantBiokineticsOverlayResponse,
    PlantBiokineticsRequest,
    PlantBiokineticsResponse,
    ProjectCreateRequest,
    ProjectRecord,
    QsarActivityCliffsResponse,
    QsarBatchPredictRequest,
    QsarBatchPredictResponse,
    QsarModelDetailResponse,
    QsarModelSummary,
    QsarTrainRequest,
    ReadAcrossRequest,
    ReadAcrossResponse,
    ResolveNameResponse,
    RetrosynthesisRequest,
    RetrosynthesisResponse,
    SdfExportRequest,
    SelectivityPanelRequest,
    SelectivityPanelResponse,
    SketchGraphRequest,
    SketchGraphResponse,
    SketchMutationRequest,
    TargetSelectivityRequest,
    TargetSelectivityResponse,
    TxGemmaConsensusRequest,
    TxGemmaConsensusResponse,
    WideNetScreenResponse,
    ZenodoImportRequest,
    ZenodoInspectResponse,
)
from .optimizer import run_lead_optimization_loop
from .pbpk import simulate_pbpk, simulate_pbpk_overlay
from .retrosynthesis import plan_retrosynthesis
from .sketch import apply_sketch_mutation, get_2d_graph
from .structure3d import generate_conformers
from .triage import triage_analogs_calibrated

router = APIRouter(prefix="/api/mollab", tags=["mollab"])


def _row_to_project(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "target_name": row["target_name"],
        "description": row["description"],
        "compound_count": int(row["compound_count"]) if "compound_count" in row.keys() else 0,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _safe_json(raw: Optional[str], fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _row_to_compound(row: sqlite3.Row) -> Dict[str, Any]:
    prof = _safe_json(row["profile_json"], {})
    admet = _safe_json(row["admet_json"], {})
    pbpk_sum = _safe_json(row["pbpk_summary_json"], {})
    exp = _safe_json(row["experimental_json"], {})
    tags = _safe_json(row["tags_json"], [])
    return {
        "id": int(row["id"]),
        "project_id": int(row["project_id"]),
        "project_name": row["project_name"] if "project_name" in row.keys() else "",
        "name": row["name"],
        "smiles": row["smiles"],
        "canonical_smiles": row["canonical_smiles"],
        "inchikey": row["inchikey"],
        "formula": row["formula"],
        "svg": prof.get("svg") or "",
        "mw": row["mw"],
        "clogp": row["clogp"],
        "tpsa": row["tpsa"],
        "qed": row["qed"],
        "sa_score": row["sa_score"],
        "pains_count": int(row["pains_count"] or 0),
        "profile": prof,
        "admet": admet,
        "pbpk_summary": pbpk_sum,
        "experimental": exp,
        "notes": row["notes"] or "",
        "tags": tags if isinstance(tags, list) else [],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


@router.get("/status", response_model=EngineStatusResponse)
def read_engine_status():
    return get_engine_status()


@router.get("/resolve", response_model=ResolveNameResponse)
def resolve_name(q: str = Query("")):
    conn = get_mollab_connection()
    try:
        return resolve_compound_name(conn, q)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/profile", response_model=CompoundProfileResponse)
def profile_compound(payload: CompoundProfileRequest):
    conn = get_mollab_connection()
    try:
        prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
        mol = prof.pop("mol")
        alerts, alert_atoms, atom_colors = evaluate_structural_alerts(
            mol,
            conn=conn,
            suites=payload.alert_suites,
            domain_profile=payload.domain_profile,
            include_per_alert_svg=True,
        )
        prof["alerts"] = alerts
        prof["svg_alerts"] = (
            render_svg(mol, highlight_atoms=alert_atoms, highlight_atom_colors=atom_colors)
            if alert_atoms
            else prof["svg"]
        )
        admet_block = (
            predict_admet(conn, prof["canonical_smiles"], prof, force=payload.force_admet)
            if payload.include_admet
            else None
        )
        prof["admet"] = admet_block
        prof["agro"] = compute_agro_profile(prof, (admet_block or {}).get("raw"))
        return prof
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/pbpk", response_model=PbpkResponse)
def run_pbpk(payload: PbpkRequest):
    conn = get_mollab_connection()
    try:
        prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
        prof.pop("mol", None)
        priors: Optional[Dict[str, Any]] = None
        if payload.use_admet_priors:
            admet_res = predict_admet(conn, prof["canonical_smiles"], prof, force=False)
            priors = admet_res.get("pbpk_priors")
        res = simulate_pbpk(payload.model_dump(), prof, priors)

        run_id: Optional[int] = None
        if payload.save_run:
            if payload.compound_id is not None:
                exists_cmpd = conn.execute(
                    "SELECT 1 FROM mollab_compounds WHERE id = ?",
                    (payload.compound_id,),
                ).fetchone()
                if not exists_cmpd:
                    raise HTTPException(status_code=404, detail="Referenced compound not found.")
            now = datetime.now(timezone.utc).isoformat()
            summary = {k: v for k, v in res.items() if k not in ("time_hr", "plasma_ng_ml", "plasma_uM", "organ_ng_ml")}
            try:
                cur = conn.execute(
                    """
                    INSERT INTO mollab_pbpk_runs (compound_id, name, canonical_smiles, params_json, result_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        payload.compound_id,
                        res["name"],
                        res["canonical_smiles"],
                        json.dumps(payload.model_dump()),
                        json.dumps(summary),
                        now,
                    ),
                )
                run_id = int(cur.lastrowid)
                if payload.compound_id is not None:
                    conn.execute(
                        "UPDATE mollab_compounds SET pbpk_summary_json = ?, updated_at = ? WHERE id = ?",
                        (json.dumps(res["nca"]), now, payload.compound_id),
                    )
                conn.commit()
            except sqlite3.IntegrityError as exc:
                raise HTTPException(status_code=400, detail="Could not save PBPK run due to compound reference error.") from exc
        res["run_id"] = run_id
        return res
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/pbpk/overlay", response_model=PbpkOverlayResponse)
def run_pbpk_overlay(payload: PbpkOverlayRequest):
    conn = get_mollab_connection()
    try:
        profs: List[Dict[str, Any]] = []
        canon_list: List[str] = []
        for item in payload.compounds:
            p = compute_full_rdkit_profile(item.smiles, name=item.name)
            p.pop("mol", None)
            profs.append(p)
            canon_list.append(p["canonical_smiles"])

        profiles_map = {p["canonical_smiles"]: p for p in profs}
        admet_map = (
            predict_admet_batch(conn, canon_list, profiles_by_smiles=profiles_map)
            if payload.use_admet_priors
            else {}
        )
        items_with_priors = [
            (p, (admet_map.get(p["canonical_smiles"]) or {}).get("pbpk_priors"))
            for p in profs
        ]
        return simulate_pbpk_overlay(items_with_priors, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/compare", response_model=CompareResponse)
def compare_compounds(payload: CompareRequest):
    conn = get_mollab_connection()
    try:
        parsed_entries: List[Dict[str, Any]] = []
        errors: List[str] = []
        canon_smiles_list: List[str] = []

        for idx, item in enumerate(payload.compounds):
            try:
                p = compute_full_rdkit_profile(
                    item.smiles,
                    name=item.name or f"Cmpd {idx + 1}",
                    conn=conn,
                    domain_profile=payload.domain_profile,
                )
                morgan_fp, _ = compute_morgan_and_maccs(p["mol"])
                p["morgan_fp"] = morgan_fp
                p.pop("mol", None)
                parsed_entries.append({"index": idx, "profile": p})
                canon_smiles_list.append(p["canonical_smiles"])
            except ValueError as exc:
                errors.append(f"Row {idx + 1} ({item.smiles[:24]}): {exc}")

        if not parsed_entries:
            raise HTTPException(status_code=400, detail=errors[0] if errors else "No valid SMILES supplied.")

        ref_entry = next(
            (e for e in parsed_entries if e["index"] == payload.reference_index),
            parsed_entries[0],
        )
        ref_prof = ref_entry["profile"]
        ref_desc = ref_prof["descriptors"]
        ref_fp = ref_prof["morgan_fp"]

        profiles_map = {e["profile"]["canonical_smiles"]: e["profile"] for e in parsed_entries}
        admet_map = (
            predict_admet_batch(conn, canon_smiles_list, profiles_by_smiles=profiles_map)
            if (payload.include_admet or payload.include_pbpk)
            else {}
        )
        hazard_summary_map = screen_crop_hazard_summary_batch(conn, canon_smiles_list)
        qsar_model_meta: Optional[Dict[str, Any]] = None
        qsar_compare_map: Dict[str, Any] = {}
        if payload.qsar_model_id is not None and canon_smiles_list:
            try:
                qsar_model_meta = get_qsar_model_detail(conn, int(payload.qsar_model_id))
                qsar_compare_map = predict_with_qsar(conn, int(payload.qsar_model_id), canon_smiles_list)
            except KeyError as exc:
                raise HTTPException(status_code=404, detail=str(exc)) from exc

        rows: List[Dict[str, Any]] = []
        for e in parsed_entries:
            p = e["profile"]
            d = p["descriptors"]
            c_smi = p["canonical_smiles"]
            sim = round(float(DataStructs.TanimotoSimilarity(ref_fp, p["morgan_fp"])), 3)
            admet_block = admet_map.get(c_smi) or {}
            raw_admet = admet_block.get("raw") or {}

            pbpk_nca: Dict[str, Any] = {}
            if payload.include_pbpk:
                pbpk_res = simulate_pbpk(
                    {"dose_mg": payload.dose_mg, "route": payload.route, "sim_hours": 24.0},
                    p,
                    admet_block.get("pbpk_priors"),
                )
                pbpk_nca = pbpk_res["nca"]

            pains_cnt = sum(1 for a in p["alerts"] if a["catalog"] == "PAINS")
            brenk_cnt = sum(1 for a in p["alerts"] if a["catalog"] == "Brenk")
            high_cnt = sum(1 for a in p["alerts"] if a.get("severity") == "high")
            alert_tags = [f"{a.get('catalog')}: {a.get('description')}" for a in p["alerts"][:8]]
            agro_blk = compute_agro_profile(p, raw_admet)
            hz_sum = hazard_summary_map.get(c_smi) or {}
            rows.append(
                {
                    "index": e["index"],
                    "name": p["name"],
                    "canonical_smiles": c_smi,
                    "inchikey": p["inchikey"],
                    "svg": p["svg"],
                    "mw": d["mw"],
                    "clogp": d["clogp"],
                    "logd_74": d["logd_74"],
                    "tpsa": d["tpsa"],
                    "hbd": d["hbd"],
                    "hba": d["hba"],
                    "rotb": d["rotb"],
                    "fsp3": d["fsp3"],
                    "qed": d["qed"],
                    "sa_score": d["sa_score"],
                    "cns_mpo": d["cns_mpo"],
                    "esol_logs": p["solubility"]["esol_logs"],
                    "boiled_egg": p["boiled_egg"],
                    "lipinski_pass": p["rules"]["lipinski_pass"],
                    "pains_count": pains_cnt,
                    "brenk_count": brenk_cnt,
                    "high_alerts_count": high_cnt,
                    "alert_tags": alert_tags,
                    "similarity_to_ref": sim,
                    "delta_mw": round(d["mw"] - ref_desc["mw"], 2),
                    "delta_clogp": round(d["clogp"] - ref_desc["clogp"], 2),
                    "delta_tpsa": round(d["tpsa"] - ref_desc["tpsa"], 2),
                    "delta_qed": round(d["qed"] - ref_desc["qed"], 3),
                    "hia_prob": raw_admet.get("HIA_Hou") if payload.include_admet else None,
                    "bbb_prob": raw_admet.get("BBB_Martins") if payload.include_admet else None,
                    "herg_prob": raw_admet.get("hERG") if payload.include_admet else None,
                    "ames_prob": raw_admet.get("AMES") if payload.include_admet else None,
                    "dili_prob": raw_admet.get("DILI") if payload.include_admet else None,
                    "ppbr_pct": raw_admet.get("PPBR_AZ") if payload.include_admet else None,
                    "clearance_hep": raw_admet.get("Clearance_Hepatocyte_AZ") if payload.include_admet else None,
                    "cyp3a4_inh": raw_admet.get("CYP3A4_Veith") if payload.include_admet else None,
                    "pbpk_cmax_ng_ml": pbpk_nca.get("cmax_ng_ml"),
                    "pbpk_tmax_hr": pbpk_nca.get("tmax_hr"),
                    "pbpk_auc_inf": pbpk_nca.get("auc_0_inf_ng_hr_ml"),
                    "pbpk_half_life_hr": pbpk_nca.get("half_life_hr"),
                    "pbpk_bioavail_pct": pbpk_nca.get("bioavailability_pct"),
                    "agro": agro_blk,
                    "bee_tox_risk": hz_sum.get("bee_tox_risk"),
                    "bee_tox_prob": hz_sum.get("bee_tox_prob"),
                    "regulatory_flag": hz_sum.get("regulatory_flag"),
                    "regulatory_detail": hz_sum.get("regulatory_detail"),
                    "aquatic_ecotox_level": hz_sum.get("aquatic_ecotox_level"),
                    "min_aquatic_mg_l": hz_sum.get("min_aquatic_mg_l"),
                    "dtxsid": hz_sum.get("dtxsid"),
                    "qsar_pred": (qsar_compare_map.get(c_smi) or {}).get("predicted_value"),
                    "qsar_ci_low": (qsar_compare_map.get(c_smi) or {}).get("ci_low"),
                    "qsar_ci_high": (qsar_compare_map.get(c_smi) or {}).get("ci_high"),
                    "qsar_ad_status": (qsar_compare_map.get(c_smi) or {}).get("qsar_ad_status"),
                    "error": admet_block.get("error") if payload.include_admet else None,
                }
            )

        mmps = discover_mmps(rows)
        return {
            "reference_name": ref_prof["name"],
            "reference_smiles": ref_prof["canonical_smiles"],
            "rows": rows,
            "mmps": mmps,
            "qsar_model": qsar_model_meta,
            "errors": errors,
        }
    finally:
        conn.close()


@router.get("/cached-panels", response_model=CachedPanelsResponse)
def get_cached_panels(smiles: str = Query("")):
    conn = get_mollab_connection()
    try:
        _, canon, _, _ = standardize_smiles(smiles)
        ra_payload: Optional[Dict[str, Any]] = None
        ra_wrap = load_cache(conn, f"ra:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(ra_wrap, dict) and ra_wrap.get("lib_sig") == _library_signature(conn):
            inner = ra_wrap.get("payload")
            if isinstance(inner, dict) and "analogs" in inner:
                ra_payload = {**inner, "cached": True}

        ai_payload: Optional[Dict[str, Any]] = None
        ai_cached = load_cache(conn, f"ai_opt:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(ai_cached, dict) and ai_cached.get("proposals") is not None:
            ai_payload = {**ai_cached, "cached": True}

        metab_payload: Optional[Dict[str, Any]] = None
        metab_cached = load_cache(conn, f"metab:v1:latest:{canon}", ttl_seconds=0)
        if isinstance(metab_cached, dict) and "metabolites" in metab_cached:
            metab_payload = {**metab_cached, "cached": True}

        tx_payload: Optional[Dict[str, Any]] = None
        tx_cached = load_cache(conn, f"txgemma_cons:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(tx_cached, dict) and "comparisons" in tx_cached:
            tx_payload = {**tx_cached, "cached": True}

        cg_payload: Optional[Dict[str, Any]] = None
        cg_cached = load_cache(conn, f"cellgemma:v2:latest:{canon}", ttl_seconds=604800)
        if isinstance(cg_cached, dict) and "pathways" in cg_cached:
            cg_payload = {**cg_cached, "cached": True}

        env_payload: Optional[Dict[str, Any]] = None
        env_cached = load_cache(conn, f"env_fate:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(env_cached, dict) and "degradates" in env_cached:
            env_payload = {**env_cached, "cached": True}

        moa_deep_payload: Optional[Dict[str, Any]] = None
        moa_deep_cached = load_cache(conn, f"moa_deep:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(moa_deep_cached, dict) and "ood_novel_moa_score" in moa_deep_cached:
            moa_deep_payload = {**moa_deep_cached, "cached": True}

        return {
            "canonical_smiles": canon,
            "read_across": ra_payload,
            "copilot": ai_payload,
            "metabolites": metab_payload,
            "txgemma": tx_payload,
            "cellgemma": cg_payload,
            "env_fate": env_payload,
            "moa_deep": moa_deep_payload,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/read-across", response_model=ReadAcrossResponse)
def read_across(payload: ReadAcrossRequest):
    conn = get_mollab_connection()
    try:
        return run_read_across(
            conn,
            smiles=payload.smiles,
            min_similarity=payload.min_similarity,
            limit=payload.limit,
            include_chembl=payload.include_chembl,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/ai/optimize", response_model=MedChemCopilotResponse)
def optimize_compound(payload: MedChemCopilotRequest):
    conn = get_mollab_connection()
    try:
        return generate_medchem_optimization(
            conn,
            smiles=payload.smiles,
            objective=payload.objective,
            use_deep_reasoning=payload.use_deep_reasoning,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/projects", response_model=List[ProjectRecord])
def list_projects():
    conn = get_mollab_connection()
    try:
        rows = conn.execute(
            """
            SELECT p.*, COUNT(c.id) AS compound_count
            FROM mollab_projects p
            LEFT JOIN mollab_compounds c ON c.project_id = p.id
            GROUP BY p.id
            ORDER BY p.id ASC
            """
        ).fetchall()
        return [_row_to_project(r) for r in rows]
    finally:
        conn.close()


@router.post("/projects", response_model=ProjectRecord)
def create_project(payload: ProjectCreateRequest):
    clean_name = (payload.name or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Project name is required.")
    conn = get_mollab_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        try:
            cur = conn.execute(
                """
                INSERT INTO mollab_projects (name, target_name, description, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (clean_name, payload.target_name.strip(), payload.description.strip(), now, now),
            )
            conn.commit()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=400, detail=f"Project '{clean_name}' already exists.") from exc
        row = conn.execute(
            """
            SELECT p.*, 0 AS compound_count
            FROM mollab_projects p
            WHERE p.id = ?
            """,
            (cur.lastrowid,),
        ).fetchone()
        return _row_to_project(row)
    finally:
        conn.close()


@router.delete("/projects/{project_id}")
def delete_project(project_id: int):
    conn = get_mollab_connection()
    try:
        count_row = conn.execute("SELECT COUNT(*) AS cnt FROM mollab_projects").fetchone()
        if count_row and int(count_row["cnt"]) <= 1:
            raise HTTPException(status_code=400, detail="Cannot delete the last remaining MolLab project.")
        cur = conn.execute("DELETE FROM mollab_projects WHERE id = ?", (project_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Project not found.")
        return {"deleted": True, "id": project_id}
    finally:
        conn.close()


@router.get("/compounds", response_model=List[CompoundRecord])
def list_compounds(project_id: Optional[int] = Query(None), q: str = Query("")):
    conn = get_mollab_connection()
    try:
        sql = """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
        """
        args: List[Any] = []
        clauses: List[str] = []
        if project_id is not None:
            clauses.append("c.project_id = ?")
            args.append(project_id)
        clean_q = (q or "").strip().lower()
        if clean_q:
            clauses.append("(LOWER(c.name) LIKE ? OR LOWER(c.canonical_smiles) LIKE ? OR LOWER(c.notes) LIKE ?)")
            like = f"%{clean_q}%"
            args.extend([like, like, like])
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY c.updated_at DESC, c.id DESC"
        rows = conn.execute(sql, args).fetchall()
        return [_row_to_compound(r) for r in rows]
    finally:
        conn.close()


@router.post("/compounds", response_model=CompoundRecord)
def save_compound(payload: CompoundSaveRequest):
    conn = get_mollab_connection()
    try:
        proj_id = payload.project_id
        if proj_id is None:
            first = conn.execute("SELECT id FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
            proj_id = int(first["id"])
        else:
            exists = conn.execute("SELECT 1 FROM mollab_projects WHERE id = ?", (proj_id,)).fetchone()
            if not exists:
                raise HTTPException(status_code=404, detail="Target project not found.")

        prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
        mol = prof.pop("mol")
        fp_blob = morgan_fp_bytes(mol)
        admet_block = (
            predict_admet(conn, prof["canonical_smiles"], prof, force=False)
            if payload.include_admet
            else {}
        )
        pbpk_res = simulate_pbpk(
            {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0},
            prof,
            admet_block.get("pbpk_priors") if isinstance(admet_block, dict) else None,
        )
        pbpk_nca = pbpk_res["nca"]

        d = prof["descriptors"]
        pains_cnt = sum(1 for a in prof["alerts"] if a["catalog"] == "PAINS")
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO mollab_compounds (
                project_id, name, smiles, canonical_smiles, inchikey, formula,
                mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                profile_json, admet_json, pbpk_summary_json, experimental_json,
                notes, tags_json, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id, canonical_smiles) DO UPDATE SET
                name = excluded.name,
                smiles = excluded.smiles,
                mw = excluded.mw,
                clogp = excluded.clogp,
                tpsa = excluded.tpsa,
                qed = excluded.qed,
                sa_score = excluded.sa_score,
                pains_count = excluded.pains_count,
                morgan_fp = excluded.morgan_fp,
                profile_json = excluded.profile_json,
                admet_json = excluded.admet_json,
                pbpk_summary_json = excluded.pbpk_summary_json,
                experimental_json = CASE WHEN excluded.experimental_json != '{}' THEN excluded.experimental_json ELSE mollab_compounds.experimental_json END,
                notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE mollab_compounds.notes END,
                tags_json = CASE WHEN excluded.tags_json != '[]' THEN excluded.tags_json ELSE mollab_compounds.tags_json END,
                updated_at = excluded.updated_at
            """,
            (
                proj_id,
                prof["name"],
                payload.smiles.strip(),
                prof["canonical_smiles"],
                prof["inchikey"],
                prof["formula"],
                d["mw"],
                d["clogp"],
                d["tpsa"],
                d["qed"],
                d["sa_score"],
                pains_cnt,
                fp_blob,
                json.dumps(prof),
                json.dumps(admet_block),
                json.dumps(pbpk_nca),
                json.dumps(payload.experimental or {}),
                payload.notes.strip(),
                json.dumps(payload.tags or []),
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute(
            """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
            WHERE c.project_id = ? AND c.canonical_smiles = ?
            """,
            (proj_id, prof["canonical_smiles"]),
        ).fetchone()
        return _row_to_compound(row)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.patch("/compounds/{compound_id}", response_model=CompoundRecord)
def update_compound(compound_id: int, payload: CompoundUpdateRequest):
    conn = get_mollab_connection()
    try:
        row = conn.execute("SELECT * FROM mollab_compounds WHERE id = ?", (compound_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Compound not found.")
        fields: List[str] = []
        vals: List[Any] = []
        if payload.name is not None and payload.name.strip():
            fields.append("name = ?")
            vals.append(payload.name.strip())
        if payload.project_id is not None:
            proj_exists = conn.execute(
                "SELECT 1 FROM mollab_projects WHERE id = ?",
                (payload.project_id,),
            ).fetchone()
            if not proj_exists:
                raise HTTPException(status_code=404, detail="Target project not found.")
            fields.append("project_id = ?")
            vals.append(payload.project_id)
        if payload.notes is not None:
            fields.append("notes = ?")
            vals.append(payload.notes)
        if payload.tags is not None:
            fields.append("tags_json = ?")
            vals.append(json.dumps(payload.tags))
        if payload.experimental is not None:
            fields.append("experimental_json = ?")
            vals.append(json.dumps(payload.experimental))
        if fields:
            fields.append("updated_at = ?")
            vals.append(datetime.now(timezone.utc).isoformat())
            vals.append(compound_id)
            try:
                conn.execute(f"UPDATE mollab_compounds SET {', '.join(fields)} WHERE id = ?", vals)
                conn.commit()
            except sqlite3.IntegrityError as exc:
                raise HTTPException(
                    status_code=409,
                    detail="Compound already exists in the target project.",
                ) from exc
        updated = conn.execute(
            """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
            WHERE c.id = ?
            """,
            (compound_id,),
        ).fetchone()
        return _row_to_compound(updated)
    finally:
        conn.close()


@router.delete("/compounds/{compound_id}")
def delete_compound(compound_id: int):
    conn = get_mollab_connection()
    try:
        cur = conn.execute("DELETE FROM mollab_compounds WHERE id = ?", (compound_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Compound not found.")
        return {"deleted": True, "id": compound_id}
    finally:
        conn.close()


@router.get("/compounds/export.csv")
def export_compounds_csv(project_id: Optional[int] = Query(None)):
    conn = get_mollab_connection()
    try:
        sql = """
            SELECT c.*, p.name AS project_name
            FROM mollab_compounds c
            JOIN mollab_projects p ON p.id = c.project_id
        """
        args: List[Any] = []
        if project_id is not None:
            sql += " WHERE c.project_id = ?"
            args.append(project_id)
        sql += " ORDER BY c.id ASC"
        rows = conn.execute(sql, args).fetchall()

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "id",
                "project",
                "name",
                "canonical_smiles",
                "inchikey",
                "formula",
                "mw",
                "clogp",
                "tpsa",
                "qed",
                "sa_score",
                "pains_count",
                "hia_prob",
                "bbb_prob",
                "herg_prob",
                "dili_prob",
                "pbpk_100mg_cmax_ng_ml",
                "pbpk_100mg_bioavail_pct",
                "notes",
            ]
        )
        for r in rows:
            item = _row_to_compound(r)
            raw_admet = (item["admet"] or {}).get("raw") or {}
            pbpk = item["pbpk_summary"] or {}
            writer.writerow(
                [
                    item["id"],
                    item["project_name"],
                    item["name"],
                    item["canonical_smiles"],
                    item["inchikey"],
                    item["formula"],
                    item["mw"],
                    item["clogp"],
                    item["tpsa"],
                    item["qed"],
                    item["sa_score"],
                    item["pains_count"],
                    raw_admet.get("HIA_Hou"),
                    raw_admet.get("BBB_Martins"),
                    raw_admet.get("hERG"),
                    raw_admet.get("DILI"),
                    pbpk.get("cmax_ng_ml"),
                    pbpk.get("bioavailability_pct"),
                    item["notes"],
                ]
            )

        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="mollab_compounds.csv"'},
        )
    finally:
        conn.close()


# ── Phase 2 Routes ─────────────────────────────────────────────────────────────


@router.post("/sketch/graph", response_model=SketchGraphResponse)
def sketch_graph(payload: SketchGraphRequest):
    try:
        return get_2d_graph(payload.smiles)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/sketch/mutate", response_model=SketchGraphResponse)
def sketch_mutate(payload: SketchMutationRequest):
    try:
        return apply_sketch_mutation(
            payload.smiles,
            action=payload.action,
            atom_idx=payload.atom_idx,
            target_atom_idx=payload.target_atom_idx,
            value=payload.value,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/explain", response_model=ExplainResponse)
def explain_compound(payload: ExplainRequest):
    conn = get_mollab_connection()
    try:
        return compute_atom_attribution(
            conn,
            smiles=payload.smiles,
            mode=payload.mode,
            endpoint=payload.endpoint,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/metabolites", response_model=MetabolitesResponse)
def analyze_metabolites(payload: MetabolitesRequest):
    conn = get_mollab_connection()
    try:
        return predict_metabolites(
            conn,
            smiles=payload.smiles,
            include_admet=payload.include_admet,
            max_metabolites=payload.max_metabolites,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/conformers", response_model=ConformersResponse)
def build_conformers(payload: ConformersRequest):
    try:
        return generate_conformers(payload.smiles, num_confs=payload.num_confs)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/docking/targets", response_model=List[DockingTargetItem])
def list_docking_targets():
    return get_docking_targets()


@router.post("/docking/run", response_model=DockingResponse)
def run_docking(payload: DockingRequest):
    conn = get_mollab_connection()
    try:
        return dock_ligand_cached(
            conn,
            smiles=payload.smiles,
            pdb_id=payload.pdb_id,
            num_poses=payload.num_poses,
            conformer_count=payload.conformer_count,
            box_size=payload.box_size,
            center_override=payload.center,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/docking/selectivity", response_model=SelectivityPanelResponse)
def docking_selectivity_panel(payload: SelectivityPanelRequest):
    conn = get_mollab_connection()
    try:
        return run_selectivity_panel(
            conn,
            smiles=payload.smiles,
            conformer_count=payload.conformer_count,
            box_size=payload.box_size,
            force=payload.force,
            domain_profile=payload.domain_profile,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/enumerate/presets")
def get_enumeration_presets():
    return {"templates": ENUMERATION_TEMPLATES, "r_groups": R_GROUP_LIBRARY}


@router.post("/enumerate", response_model=EnumerateResponse)
def run_enumeration(payload: EnumerateRequest):
    try:
        return enumerate_r_groups(
            core_smiles=payload.core_smiles,
            r1_groups=payload.r1_groups,
            r2_groups=payload.r2_groups,
            max_compounds=payload.max_compounds,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/export/sdf")
def export_sdf(payload: SdfExportRequest):
    if not payload.compounds:
        raise HTTPException(status_code=400, detail="Supply at least one compound to export.")
    sdf_blocks: List[str] = []
    for idx, item in enumerate(payload.compounds[:50]):
        try:
            mol, canon, inchikey, _ = standardize_smiles(item.smiles)
            out_mol = Chem.AddHs(mol) if payload.include_3d else Chem.Mol(mol)
            if payload.include_3d:
                params = AllChem.ETKDGv3()
                params.randomSeed = 42
                cid = AllChem.EmbedMolecule(out_mol, params)
                if cid >= 0:
                    try:
                        AllChem.MMFFOptimizeMolecule(out_mol, confId=cid, maxIters=200)
                    except Exception:
                        pass
            out_mol.SetProp("_Name", (item.name or canon)[:60])
            out_mol.SetProp("Canonical_SMILES", canon)
            if inchikey:
                out_mol.SetProp("InChIKey", inchikey)
            mb = Chem.MolToMolBlock(out_mol)
            props = f">  <Canonical_SMILES>\n{canon}\n\n>  <Name>\n{(item.name or canon)}\n\n"
            sdf_blocks.append(f"{mb}{props}$$$$\n")
        except Exception as exc:
            if idx == 0 and len(payload.compounds) == 1:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            continue
    if not sdf_blocks:
        raise HTTPException(status_code=400, detail="No valid structures to export.")
    return Response(
        content="".join(sdf_blocks),
        media_type="chemical/x-mdl-sdfile",
        headers={"Content-Disposition": 'attachment; filename="mollab_export.sdf"'},
    )


@router.get("/export/dossier-pack")
async def export_dossier_pack(
    project_id: Optional[int] = Query(None),
    demo_only: bool = Query(False),
    max_compounds: int = Query(24, ge=1, le=60),
):
    def _worker() -> str:
        conn = get_mollab_connection()
        try:
            pack = build_portable_pack_data(
                conn,
                project_id=project_id,
                demo_only=demo_only,
                max_compounds=max_compounds,
                fetch_ghs=False,
            )
            return render_dossier_pack_html(pack)
        finally:
            conn.close()

    html_out = await run_in_threadpool(_worker)
    return HTMLResponse(content=html_out)


# ── Phase 4 Routes (Lead Opt Loop, Retrosynthesis, Doc2Mol & Literature) ─────


@router.post("/optimize/loop", response_model=LeadOptLoopResponse)
def optimize_lead_loop(payload: LeadOptLoopRequest):
    conn = get_mollab_connection()
    try:
        return run_lead_optimization_loop(
            conn,
            smiles=payload.smiles,
            name=payload.name,
            objective=payload.objective,
            generations=payload.generations,
            candidates_per_gen=payload.candidates_per_gen,
            include_docking=payload.include_docking,
            docking_pdb_id=payload.docking_pdb_id,
            target_herg_max=payload.target_herg_max,
            target_dili_max=payload.target_dili_max,
            target_f_min=payload.target_f_min,
            target_cns_mpo_min=payload.target_cns_mpo_min,
            use_deep_reasoning=payload.use_deep_reasoning,
            force=payload.force,
            domain_profile=payload.domain_profile,
            enforce_reg_safe_gates=payload.enforce_reg_safe_gates,
            avoid_pmt_vpvm=payload.avoid_pmt_vpvm,
            avoid_tfa_triazole=payload.avoid_tfa_triazole,
            max_gus=payload.max_gus,
            qsar_model_id=payload.qsar_model_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/optimize/latest", response_model=Optional[LeadOptLoopResponse])
def get_latest_lead_opt(smiles: str = Query("")):
    conn = get_mollab_connection()
    try:
        _, canon, _, _ = standardize_smiles(smiles)
        cached = load_cache(conn, f"lead_opt:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("generations"):
            return {**cached, "cached": True}
        return None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/retrosynthesis", response_model=RetrosynthesisResponse)
def generate_retrosynthesis(payload: RetrosynthesisRequest):
    conn = get_mollab_connection()
    try:
        return plan_retrosynthesis(
            conn,
            smiles=payload.smiles,
            name=payload.name,
            max_steps=payload.max_steps,
            use_deep_reasoning=payload.use_deep_reasoning,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/retrosynthesis/latest", response_model=Optional[RetrosynthesisResponse])
def get_latest_retrosynthesis(smiles: str = Query("")):
    conn = get_mollab_connection()
    try:
        _, canon, _, _ = standardize_smiles(smiles)
        cached = load_cache(conn, f"retro:v1:latest:{canon}", ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("steps") is not None:
            return {**cached, "cached": True}
        return None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/literature/extract", response_model=Doc2MolExtractResponse)
async def extract_literature_sar(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    source_url: str = Form(""),
    patent_number: str = Form(""),
    context_hint: str = Form(""),
    use_deep_reasoning: bool = Form(False),
):
    file_bytes: Optional[bytes] = None
    mime_type: Optional[str] = None
    filename: Optional[str] = None
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds 15 MB limit.")
        mime_type = file.content_type or "application/pdf"
        filename = file.filename

    def _worker():
        conn = get_mollab_connection()
        try:
            return extract_sar_from_document(
                conn,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                raw_text=raw_text,
                source_url=source_url,
                patent_number=patent_number,
                context_hint=context_hint,
                use_deep_reasoning=use_deep_reasoning,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



_DOC2MOL_JOBS: Dict[str, Dict[str, Any]] = {}
_DOC2MOL_JOBS_LOCK = threading.Lock()


@router.post("/doc2mol/extract/start", response_model=Doc2MolExtractJobStatus)
async def start_doc2mol_extract_job(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    source_url: str = Form(""),
    patent_number: str = Form(""),
    context_hint: str = Form(""),
    use_deep_reasoning: bool = Form(False),
):
    file_bytes: Optional[bytes] = None
    mime_type: Optional[str] = None
    filename: Optional[str] = None
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds 15 MB limit.")
        mime_type = file.content_type or "application/pdf"
        filename = file.filename

    if not file_bytes and not raw_text.strip() and not source_url.strip() and not patent_number.strip():
        raise HTTPException(
            status_code=400,
            detail="Upload a paper/patent PDF or image, enter a patent number or URL, or paste raw SAR text.",
        )

    job_id = uuid.uuid4().hex[:12]
    init_state: Dict[str, Any] = {
        "job_id": job_id,
        "status": "running",
        "stage": "fetch",
        "stage_index": 1,
        "total_stages": 3,
        "message": "Queued extraction job...",
        "stages": [
            {"id": "fetch", "label": "Fetch & Parse Source", "status": "running", "detail": "Starting..."},
            {"id": "extract", "label": "AI SAR Extraction", "status": "pending", "detail": ""},
            {"id": "validate", "label": "Resolve & RDKit Validate", "status": "pending", "detail": ""},
        ],
        "compounds_found": 0,
        "resolved_count": 0,
        "validated_count": 0,
        "unparsed_count": 0,
        "result": None,
        "error": None,
    }
    with _DOC2MOL_JOBS_LOCK:
        _DOC2MOL_JOBS[job_id] = init_state
        if len(_DOC2MOL_JOBS) > 50:
            oldest_key = next(iter(_DOC2MOL_JOBS))
            if oldest_key != job_id:
                _DOC2MOL_JOBS.pop(oldest_key, None)

    def _on_progress(update: Dict[str, Any]) -> None:
        with _DOC2MOL_JOBS_LOCK:
            job = _DOC2MOL_JOBS.get(job_id)
            if job is not None and job.get("status") == "running":
                job.update(update)

    def _runner() -> None:
        conn = get_mollab_connection()
        try:
            res = extract_sar_from_document(
                conn,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                raw_text=raw_text,
                source_url=source_url,
                patent_number=patent_number,
                context_hint=context_hint,
                use_deep_reasoning=use_deep_reasoning,
                progress_cb=_on_progress,
            )
            with _DOC2MOL_JOBS_LOCK:
                job = _DOC2MOL_JOBS.get(job_id)
                if job is not None:
                    job["status"] = "completed"
                    job["result"] = res
                    job["validated_count"] = int(res.get("validated_count") or len(res.get("compounds") or []))
                    job["unparsed_count"] = len(res.get("unparsed_items") or res.get("unparsed_entries") or [])
        except Exception as exc:
            with _DOC2MOL_JOBS_LOCK:
                job = _DOC2MOL_JOBS.get(job_id)
                if job is not None:
                    job["status"] = "failed"
                    job["error"] = str(exc)
                    job["message"] = f"Extraction failed: {exc}"
                    for st in job.get("stages") or []:
                        if st.get("status") == "running":
                            st["status"] = "error"
                            st["detail"] = str(exc)[:120]
        finally:
            conn.close()

    t = threading.Thread(target=_runner, daemon=True, name=f"doc2mol-{job_id}")
    t.start()
    return init_state


@router.get("/doc2mol/extract/jobs/{job_id}", response_model=Doc2MolExtractJobStatus)
def get_doc2mol_extract_job(job_id: str):
    with _DOC2MOL_JOBS_LOCK:
        job = _DOC2MOL_JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Doc2Mol extraction job '{job_id}' not found.")
        return json.loads(json.dumps(job, default=str))


# ── Doc2Mol History, Repair, SAR Analytics & Export Routes ───────────────────


@router.get("/doc2mol/extractions", response_model=List[Doc2MolExtractionSummary])
def list_doc2mol_runs(limit: int = Query(30, ge=1, le=100)):
    conn = get_mollab_connection()
    try:
        return list_doc2mol_extractions(conn, limit=limit)
    finally:
        conn.close()


@router.get("/doc2mol/extractions/{extraction_id}", response_model=Doc2MolExtractResponse)
def get_doc2mol_run(extraction_id: int):
    conn = get_mollab_connection()
    try:
        row = get_doc2mol_extraction(conn, extraction_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Extraction #{extraction_id} not found.")
        return row
    finally:
        conn.close()


@router.delete("/doc2mol/extractions/{extraction_id}")
def delete_doc2mol_run(extraction_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_doc2mol_extraction(conn, extraction_id)
        return {"deleted": deleted, "id": extraction_id}
    finally:
        conn.close()


@router.post("/doc2mol/extractions/{extraction_id}/repair", response_model=Doc2MolExtractResponse)
def repair_doc2mol_run(extraction_id: int, payload: Doc2MolRepairRequest):
    conn = get_mollab_connection()
    try:
        return repair_doc2mol_extraction(conn, extraction_id, payload.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/doc2mol/extractions/{extraction_id}/analyze", response_model=Doc2MolSarAnalyticsResponse)
async def analyze_doc2mol_run(extraction_id: int, force_admet: bool = Query(False)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return analyze_doc2mol_series(conn, extraction_id, force_admet=force_admet)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/doc2mol/extractions/{extraction_id}/export")
def export_doc2mol_run(
    extraction_id: int,
    format: str = Query("sdf"),
    include_3d: bool = Query(False),
):
    conn = get_mollab_connection()
    try:
        row = get_doc2mol_extraction(conn, extraction_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Extraction #{extraction_id} not found.")
        compounds = row.get("compounds") or []
        safe_slug = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in (row.get("document_title") or "doc2mol"))[:40].strip("_") or "doc2mol"
        fmt = (format or "sdf").strip().lower()
        if fmt == "csv":
            csv_text = build_doc2mol_csv(compounds)
            return Response(
                content=csv_text,
                media_type="text/csv; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{safe_slug}.csv"'},
            )
        sdf_text = build_doc2mol_sdf(compounds, include_3d=include_3d)
        return Response(
            content=sdf_text,
            media_type="chemical/x-mdl-sdfile",
            headers={"Content-Disposition": f'attachment; filename="{safe_slug}.sdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/doc2mol/export/sdf")
def export_doc2mol_sdf_direct(payload: Doc2MolExportRequest):
    try:
        sdf_text = build_doc2mol_sdf([c.model_dump() for c in payload.compounds], include_3d=payload.include_3d)
        return Response(
            content=sdf_text,
            media_type="chemical/x-mdl-sdfile",
            headers={"Content-Disposition": 'attachment; filename="doc2mol_series.sdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/doc2mol/export/csv")
def export_doc2mol_csv_direct(payload: Doc2MolExportRequest):
    try:
        csv_text = build_doc2mol_csv([c.model_dump() for c in payload.compounds])
        return Response(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="doc2mol_series.csv"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/literature/dossier", response_model=LiteratureDossierResponse)
def generate_literature_dossier(payload: LiteratureDossierRequest):
    conn = get_mollab_connection()
    try:
        return build_literature_dossier(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/literature/dossier/latest", response_model=Optional[LiteratureDossierResponse])
def get_latest_dossier(smiles: str = Query(""), query: str = Query("")):
    conn = get_mollab_connection()
    try:
        return get_latest_literature_dossier(conn, smiles=smiles, query=query)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


# ── MedChem Agent Routes ─────────────────────────────────────────────────────


@router.get("/agent/threads", response_model=List[AgentThreadSummary])
def get_mollab_agent_threads():
    conn = get_mollab_connection()
    try:
        return list_agent_threads(conn)
    finally:
        conn.close()


@router.get("/agent/threads/{thread_id}", response_model=AgentThreadDetailResponse)
def get_mollab_agent_thread(thread_id: int):
    conn = get_mollab_connection()
    try:
        return get_agent_thread(conn, thread_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.delete("/agent/threads/{thread_id}")
def delete_mollab_agent_thread(thread_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_agent_thread(conn, thread_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Agent thread not found.")
        return {"deleted": True, "id": thread_id}
    finally:
        conn.close()


@router.post("/agent/chat", response_model=AgentChatResponse)
def post_mollab_agent_chat(payload: AgentChatRequest):
    conn = get_mollab_connection()
    try:
        return run_agent_chat(
            conn,
            message=payload.message,
            thread_id=payload.thread_id,
            active_smiles=payload.active_smiles,
            active_name=payload.active_name,
            learning_mode=payload.learning_mode,
            domain_profile=payload.domain_profile,
        )
    except ValueError as exc:
        msg = str(exc)
        status_code = 404 if "not found" in msg.lower() else 400
        raise HTTPException(status_code=status_code, detail=msg) from exc
    finally:
        conn.close()


# ── Phase 5 Routes (Deep Research, Decisions API, Embedding 2, GPU Bio-Models & Co-Folding) ──


@router.post("/literature/deep-research", response_model=DeepResearchJobResponse)
def create_deep_research_job(payload: DeepResearchRequest):
    conn = get_mollab_connection()
    try:
        return start_mollab_deep_research(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/literature/deep-research", response_model=List[DeepResearchJobResponse])
def list_deep_research_jobs(limit: int = Query(20, ge=1, le=50)):
    conn = get_mollab_connection()
    try:
        return list_mollab_deep_research_jobs(conn, limit=limit)
    finally:
        conn.close()


@router.get("/literature/deep-research/{job_id}", response_model=DeepResearchJobResponse)
def get_deep_research_job(job_id: int):
    conn = get_mollab_connection()
    try:
        return poll_mollab_deep_research_job(conn, job_id)
    except ValueError as exc:
        msg = str(exc)
        status_code = 404 if "not found" in msg.lower() else 400
        raise HTTPException(status_code=status_code, detail=msg) from exc
    finally:
        conn.close()


@router.post("/triage/calibrated", response_model=CalibratedTriageResponse)
def run_calibrated_triage(payload: CalibratedTriageRequest):
    conn = get_mollab_connection()
    try:
        return triage_analogs_calibrated(
            conn,
            compounds=[c.model_dump() for c in payload.compounds],
            objective=payload.objective,
            reference_smiles=payload.reference_smiles,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/memory/status", response_model=MemoryStatusResponse)
def read_memory_status():
    conn = get_mollab_connection()
    try:
        return get_memory_status(conn)
    finally:
        conn.close()


@router.post("/memory/reindex", response_model=MemoryReindexResponse)
def reindex_lab_memory(force: bool = Query(False)):
    conn = get_mollab_connection()
    try:
        return index_all_lab_memory(conn, force=force)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/memory/search", response_model=MemorySearchResponse)
def search_lab_semantic_memory(payload: MemorySearchRequest):
    conn = get_mollab_connection()
    try:
        return search_lab_memory(
            conn,
            query=payload.query,
            smiles=payload.smiles,
            limit=payload.limit,
            auto_index=payload.auto_index,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/gpu-engines/status", response_model=GpuEnginesStatusResponse)
def read_gpu_engines_status():
    return get_local_gpu_engines_status()


@router.post("/gpu-engines/unload")
def unload_gpu_engines():
    return unload_loaded_hf_model()


@router.post("/txgemma/consensus", response_model=TxGemmaConsensusResponse)
def txgemma_consensus_admet(payload: TxGemmaConsensusRequest):
    conn = get_mollab_connection()
    try:
        return run_txgemma_consensus(
            conn,
            smiles=payload.smiles,
            endpoints=payload.endpoints,
            allow_gemini_second_opinion=payload.allow_gemini_second_opinion,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/cellgemma/perturbation", response_model=CellGemmaPerturbationResponse)
def cellgemma_perturbation(payload: CellGemmaPerturbationRequest):
    conn = get_mollab_connection()
    try:
        return run_cellgemma_perturbation(
            conn,
            smiles=payload.smiles,
            cell_line=payload.cell_line,
            dose_um=payload.dose_um,
            allow_gemini_estimate=payload.allow_gemini_estimate,
            force=payload.force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/cofolding/prepare", response_model=CofoldingPrepareResponse)
def prepare_cofolding(payload: CofoldingPrepareRequest):
    try:
        return prepare_cofolding_inputs(
            pdb_id=payload.pdb_id,
            protein_sequence=payload.protein_sequence,
            ligand_smiles=payload.ligand_smiles,
            ligand_name=payload.ligand_name,
            target_name=payload.target_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/cofolding/run", response_model=CofoldingJobResponse)
def execute_cofolding(payload: CofoldingRunRequest):
    conn = get_mollab_connection()
    try:
        return run_cofolding_job(
            conn,
            pdb_id=payload.pdb_id,
            protein_sequence=payload.protein_sequence,
            ligand_smiles=payload.ligand_smiles,
            ligand_name=payload.ligand_name,
            target_name=payload.target_name,
            engine=payload.engine,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.post("/cofolding/import", response_model=CofoldingJobResponse)
async def import_cofolding_result(
    file: UploadFile = File(...),
    ligand_smiles: str = Form(...),
    target_name: str = Form(""),
    engine: str = Form("boltz2"),
    pdb_id: str = Form(""),
    ligand_name: str = Form(""),
    iptm: Optional[float] = Form(None),
    plddt: Optional[float] = Form(None),
    affinity_pred: Optional[float] = Form(None),
):
    raw_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Complex file exceeds 15 MB limit.")
    complex_text = raw_bytes.decode("utf-8", errors="ignore")
    fname = (file.filename or "").lower()
    fmt = "cif" if fname.endswith(".cif") or fname.endswith(".mmcif") else "pdb"

    def _worker():
        conn = get_mollab_connection()
        try:
            return import_cofolded_complex(
                conn,
                complex_text=complex_text,
                complex_format=fmt,
                ligand_smiles=ligand_smiles,
                target_name=target_name,
                engine=engine,
                pdb_id=pdb_id,
                ligand_name=ligand_name,
                iptm=iptm,
                plddt=plddt,
                affinity_pred=affinity_pred,
                notes=f"Imported {file.filename or 'complex'} into MolLab 3D viewer.",
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/cofolding/jobs", response_model=List[CofoldingJobResponse])
def list_cofolding_history(limit: int = Query(20, ge=1, le=50)):
    conn = get_mollab_connection()
    try:
        return list_cofolding_jobs(conn, limit=limit)
    finally:
        conn.close()


@router.get("/cofolding/selectivity-pairs", response_model=List[CofoldingSelectivityPairPreset])
def get_cofolding_selectivity_pairs():
    return list_selectivity_homolog_pairs()


@router.post("/cofolding/selectivity-pair", response_model=CofoldingSelectivityPairResponse)
async def execute_cofolding_selectivity_pair(payload: CofoldingSelectivityPairRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_cofolding_selectivity_pair(
                conn,
                ligand_smiles=payload.ligand_smiles,
                ligand_name=payload.ligand_name,
                target_pdb_id=payload.target_pdb_id,
                offtarget_pdb_id=payload.offtarget_pdb_id,
                engine=payload.engine,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



# ── Agro Mode & Wide-Net Hit Discovery Funnel Routes ─────────────────────────


@router.get("/discovery/profiles")
def get_discovery_profiles():
    return {
        "profiles": list(DOMAIN_PROFILE_META.values()),
        "agro_reference_actives": AGRO_REFERENCE_ACTIVES,
        "starter_library_count": len(AGRO_NP_STARTER_LIBRARY),
    }


@router.post("/discovery/brics", response_model=BricsHopResponse)
def build_brics_hops(payload: BricsHopRequest):
    try:
        return generate_brics_scaffold_hops(payload.seed_smiles, max_generated=payload.max_generated)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/discovery/qsar/train", response_model=QsarModelSummary)
def train_qsar_endpoint(payload: QsarTrainRequest):
    conn = get_mollab_connection()
    try:
        return train_local_qsar(
            conn,
            name=payload.name,
            target_name=payload.target_name,
            domain_profile=payload.domain_profile,
            doc2mol_extraction_ids=payload.doc2mol_extraction_ids,
            project_id=payload.project_id,
            custom_dataset_id=payload.custom_dataset_id,
            labeled_text=payload.labeled_text,
            featurizer_key=payload.featurizer_key,
            task_type=payload.task_type,
            target_units=payload.target_units,
            higher_is_better=payload.higher_is_better,
            raw_file_text=payload.raw_file_text,
            raw_file_name=payload.raw_file_name,
            smiles_col=payload.smiles_col,
            name_col=payload.name_col,
            target_col=payload.target_col,
        )
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/discovery/qsar/models", response_model=List[QsarModelSummary])
def get_qsar_models():
    conn = get_mollab_connection()
    try:
        return list_qsar_models(conn)
    finally:
        conn.close()


@router.get("/discovery/qsar/models/{model_id}", response_model=QsarModelDetailResponse)
def get_qsar_model_detail_endpoint(model_id: int):
    conn = get_mollab_connection()
    try:
        return get_qsar_model_detail(conn, model_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/discovery/qsar/{model_id}/predict", response_model=QsarBatchPredictResponse)
def predict_qsar_endpoint(model_id: int, payload: QsarBatchPredictRequest):
    conn = get_mollab_connection()
    try:
        return predict_qsar_endpoint_batch(
            conn,
            model_id,
            [{"name": it.name or "", "smiles": it.smiles} for it in payload.items],
            render_svg=payload.render_svg,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.delete("/discovery/qsar/models/{model_id}")
def remove_qsar_model(model_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_qsar_model(conn, model_id), "id": model_id}
    finally:
        conn.close()


@router.get("/discovery/qsar/{model_id}/cliffs", response_model=QsarActivityCliffsResponse)
def get_qsar_activity_cliffs(model_id: int, cliff_threshold: float = Query(0.8, ge=0.2, le=4.0)):
    conn = get_mollab_connection()
    try:
        return analyze_qsar_activity_cliffs(conn, model_id, cliff_threshold=cliff_threshold)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/discovery/moa-groups", response_model=List[MoaGroupItem])
def get_discovery_moa_groups(system: Optional[str] = Query(None)):
    conn = get_mollab_connection()
    try:
        return list_moa_groups(conn, system=system)
    finally:
        conn.close()


@router.post("/discovery/screen", response_model=WideNetScreenResponse)
async def execute_wide_net_screen(
    file: Optional[UploadFile] = File(None),
    run_name: str = Form(""),
    domain_profile: str = Form("agro_herbicide"),
    include_starter_library: bool = Form(True),
    include_local_agro_pool: bool = Form(False),
    custom_dataset_ids: str = Form(""),
    custom_dataset_limit: int = Form(150),
    moa_group_code: str = Form(""),
    raw_smiles_text: str = Form(""),
    public_query: str = Form(""),
    public_limit: int = Form(60),
    brics_seed_smiles: str = Form(""),
    brics_max_generated: int = Form(50),
    reference_smiles: str = Form(""),
    use_3d_usrcat: bool = Form(True),
    exclude_doc2mol_ids: str = Form(""),
    exclude_smiles: str = Form(""),
    filter_patent_overlaps: bool = Form(False),
    patent_tanimoto_cutoff: float = Form(0.60),
    qsar_model_id: Optional[int] = Form(None),
    run_admet: bool = Form(True),
    top_n: int = Form(30),
    alert_suites: str = Form(""),
    prune_high_alerts: bool = Form(False),
    prune_ecotox_hazards: bool = Form(False),
    prune_pmt_vpvm: bool = Form(False),
    prune_tfa_triazole: bool = Form(False),
    prune_eu_non_approvable: bool = Form(False),
    max_per_scaffold: int = Form(0),
    reward_scaffold_hops: bool = Form(False),
):
    file_bytes: Optional[bytes] = None
    filename = ""
    if file is not None and file.filename:
        file_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded library exceeds 15 MB limit.")
        filename = file.filename

    uploaded_cands, _ = parse_uploaded_library(file_bytes, filename, raw_smiles_text)
    seed_list = [s.strip() for s in brics_seed_smiles.replace(",", "\n").splitlines() if s.strip()]
    excl_smi_list = [s.strip() for s in exclude_smiles.replace(",", "\n").splitlines() if s.strip()]
    excl_id_list: List[int] = []
    for tok in exclude_doc2mol_ids.replace(" ", ",").split(","):
        if tok.strip().isdigit():
            excl_id_list.append(int(tok.strip()))
    custom_ds_id_list: List[int] = []
    for tok in custom_dataset_ids.replace(" ", ",").split(","):
        if tok.strip().isdigit():
            custom_ds_id_list.append(int(tok.strip()))
    suite_list = [s.strip() for s in alert_suites.replace(" ", ",").split(",") if s.strip()]

    def _worker():
        conn = get_mollab_connection()
        try:
            return run_wide_net_screen(
                conn,
                run_name=run_name,
                domain_profile=domain_profile,
                include_starter_library=include_starter_library,
                include_local_agro_pool=include_local_agro_pool,
                custom_dataset_ids=custom_ds_id_list or None,
                custom_dataset_limit=custom_dataset_limit,
                moa_group_code=moa_group_code,
                uploaded_candidates=uploaded_cands,
                public_query=public_query,
                public_limit=public_limit,
                brics_seed_smiles=seed_list,
                brics_max_generated=brics_max_generated,
                reference_smiles=reference_smiles,
                use_3d_usrcat=use_3d_usrcat,
                exclude_doc2mol_ids=excl_id_list,
                exclude_smiles=excl_smi_list,
                filter_patent_overlaps=filter_patent_overlaps,
                patent_tanimoto_cutoff=patent_tanimoto_cutoff,
                qsar_model_id=qsar_model_id,
                run_admet=run_admet,
                top_n=top_n,
                alert_suites=suite_list or None,
                prune_high_alerts=prune_high_alerts,
                prune_ecotox_hazards=prune_ecotox_hazards,
                prune_pmt_vpvm=prune_pmt_vpvm,
                prune_tfa_triazole=prune_tfa_triazole,
                prune_eu_non_approvable=prune_eu_non_approvable,
                max_per_scaffold=max_per_scaffold,
                reward_scaffold_hops=reward_scaffold_hops,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/discovery/runs", response_model=List[DiscoveryRunSummary])
def get_discovery_runs_list(limit: int = Query(30, ge=1, le=100)):
    conn = get_mollab_connection()
    try:
        return list_discovery_runs(conn, limit=limit)
    finally:
        conn.close()


@router.get("/discovery/runs/{run_id}", response_model=WideNetScreenResponse)
def get_discovery_run_detail(run_id: int):
    conn = get_mollab_connection()
    try:
        row = get_discovery_run(conn, run_id)
        if row is None:
            raise HTTPException(status_code=404, detail=f"Discovery run #{run_id} not found.")
        return row
    finally:
        conn.close()


@router.delete("/discovery/runs/{run_id}")
def remove_discovery_run(run_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_discovery_run(conn, run_id), "id": run_id}
    finally:
        conn.close()


# ── Structural Alerts & Custom SMARTS Rules Routes ───────────────────────────


@router.get("/alerts/suites")
def get_alert_suites():
    return {"suites": ALERT_SUITES_META}


@router.post("/alerts/screen", response_model=AlertScreenResponse)
def screen_alerts_endpoint(payload: AlertScreenRequest):
    conn = get_mollab_connection()
    try:
        return screen_molecule_alerts(
            conn,
            smiles=payload.smiles,
            suites=payload.suites,
            domain_profile=payload.domain_profile,
            test_smarts=payload.test_smarts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.get("/alerts/custom", response_model=List[CustomAlertRecord])
def get_custom_alerts():
    conn = get_mollab_connection()
    try:
        return list_custom_alerts(conn)
    finally:
        conn.close()


@router.post("/alerts/custom", response_model=CustomAlertRecord)
def add_custom_alert(payload: CustomAlertCreateRequest):
    conn = get_mollab_connection()
    try:
        return create_custom_alert(conn, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.patch("/alerts/custom/{alert_id}", response_model=CustomAlertRecord)
def edit_custom_alert(alert_id: int, payload: CustomAlertUpdateRequest):
    conn = get_mollab_connection()
    try:
        return update_custom_alert(conn, alert_id, payload.model_dump(exclude_unset=True))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        conn.close()


@router.delete("/alerts/custom/{alert_id}")
def remove_custom_alert(alert_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_custom_alert(conn, alert_id), "id": alert_id}
    finally:
        conn.close()


_CACHE_CATEGORY_SPECS = [
    ("admet", "ADMET-AI Predictions", ("admet:",)),
    ("read_across", "Read-Across Consensus", ("ra:",)),
    ("resolve", "PubChem / ChEMBL Lookups", ("resolve:", "chembl_selectivity:")),
    ("ghs", "PubChem GHS Hazards", ("ghs:",)),
    ("literature", "PubMed / OpenAlex / Dossiers", ("pubmed:", "openalex:", "lit_dossier:")),
    ("gpu", "TxGemma & CellGemma", ("txgemma:", "cellgemma:")),
    ("env_fate", "Environmental Fate & Degradates", ("env_fate:",)),
    ("moa", "ML / 3D MoA & USRCAT Index", ("moa_deep:", "moa_usrcat_ref_index:")),
    ("oecd", "OECD QSAR Toolbox Cache", ("oecd:",)),
    ("docking", "Docking, TSR Scans, Metabolites & Lead Lab", ("dock:", "dock_tsr:", "metab:", "lead_opt:", "retro:", "copilot:")),
]


def _classify_cache_key(key: str) -> str:
    low = (key or "").lower()
    for cat, _, prefixes in _CACHE_CATEGORY_SPECS:
        if any(low.startswith(p) for p in prefixes):
            return cat
    return "other"


@router.get("/cache/stats", response_model=CacheStatsResponse)
def get_cache_stats():
    from pathlib import Path

    conn = get_mollab_connection()
    try:
        db_file = str(conn.execute("PRAGMA database_list").fetchone()[2] or "")
        size_kb = 0.0
        if db_file and db_file != ":memory:":
            p = Path(db_file)
            if p.exists():
                size_kb = round(p.stat().st_size / 1024.0, 1)

        counts_by_cat: Dict[str, int] = {c: 0 for c, _, _ in _CACHE_CATEGORY_SPECS}
        counts_by_cat["other"] = 0
        total_entries = 0
        for row in conn.execute("SELECT cache_key FROM mollab_cache").fetchall():
            total_entries += 1
            cat = _classify_cache_key(str(row["cache_key"]))
            counts_by_cat[cat] = counts_by_cat.get(cat, 0) + 1

        categories = [
            {"category": cat, "label": label, "count": counts_by_cat.get(cat, 0)}
            for cat, label, _ in _CACHE_CATEGORY_SPECS
        ]
        if counts_by_cat["other"] > 0:
            categories.append({"category": "other", "label": "Other Cached Payloads", "count": counts_by_cat["other"]})

        table_counts: Dict[str, int] = {}
        for tbl in (
            "mollab_projects",
            "mollab_compounds",
            "mollab_doc2mol_extractions",
            "mollab_discovery_runs",
            "mollab_qsar_models",
            "mollab_custom_alerts",
            "mollab_apistox",
            "mollab_efsa_hazards",
            "mollab_ecotox",
            "mollab_agro_moa",
            "mollab_custom_datasets",
            "mollab_iuclid_dossiers",
            "mollab_iuclid_studies",
        ):
            try:
                table_counts[tbl] = int(conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
            except sqlite3.Error:
                table_counts[tbl] = 0

        return {
            "db_path": db_file,
            "db_size_kb": size_kb,
            "total_cache_entries": total_entries,
            "categories": categories,
            "table_counts": table_counts,
        }
    finally:
        conn.close()


@router.delete("/cache", response_model=CacheClearResponse)
def clear_cache_entries(category: str = Query("all")):
    clean_cat = (category or "all").strip().lower()
    valid_cats = {c for c, _, _ in _CACHE_CATEGORY_SPECS} | {"all", "other"}
    if clean_cat not in valid_cats:
        raise HTTPException(status_code=400, detail=f"Unknown cache category '{clean_cat}'.")

    conn = get_mollab_connection()
    try:
        if clean_cat == "all":
            cur = conn.execute("DELETE FROM mollab_cache")
            deleted = int(cur.rowcount)
        else:
            keys_to_delete = [
                row["cache_key"]
                for row in conn.execute("SELECT cache_key FROM mollab_cache").fetchall()
                if _classify_cache_key(str(row["cache_key"])) == clean_cat
            ]
            deleted = 0
            for k in keys_to_delete:
                cur = conn.execute("DELETE FROM mollab_cache WHERE cache_key = ?", (k,))
                deleted += int(cur.rowcount)
        conn.commit()
        remaining = int(conn.execute("SELECT COUNT(*) FROM mollab_cache").fetchone()[0])
        return {
            "category": clean_cat,
            "deleted_count": deleted,
            "remaining_count": remaining,
        }
    finally:
        conn.close()


@router.get("/hazards/ghs", response_model=GhsHazardResponse)
async def get_ghs_hazards(smiles: str = Query(...), force: bool = Query(False)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return fetch_pubchem_ghs_hazards(conn, smiles, force=force)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/datasets/status", response_model=HazardDatasetsStatusResponse)
def hazard_datasets_status():
    conn = get_mollab_connection()
    try:
        return get_hazard_datasets_status(conn)
    finally:
        conn.close()


@router.post("/datasets/sync", response_model=HazardDatasetsStatusResponse)
async def hazard_datasets_sync(dataset: str = Query("all")):
    clean = (dataset or "all").strip().lower()
    if clean not in ("all", "apistox", "efsa", "watchlist", "ecotox", "moa"):
        raise HTTPException(
            status_code=400,
            detail=f"Unknown dataset '{clean}'. Choose all, apistox, efsa, watchlist, ecotox, or moa.",
        )

    def _worker():
        conn = get_mollab_connection()
        try:
            if clean in ("all", "watchlist"):
                seed_eu_watchlist(conn)
            if clean in ("all", "apistox"):
                sync_apistox_dataset(conn)
            if clean in ("all", "efsa"):
                sync_efsa_openfoodtox_dataset(conn)
            if clean == "ecotox":
                sync_epa_ecotox_dataset(conn)
            if clean == "moa":
                sync_agro_moa_dataset(conn)
            return get_hazard_datasets_status(conn)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/hazards/datasets", response_model=CropHazardDatasetsResponse)
async def screen_hazard_datasets_endpoint(smiles: str = Query(...), top_k: int = Query(5, ge=1, le=12)):
    def _worker():
        conn = get_mollab_connection()
        try:
            return screen_crop_hazard_datasets(conn, smiles=smiles, top_k=top_k)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/qsar/experimental-extract", response_model=ExperimentalQsarExtractResponse)
def extract_experimental_qsar_endpoint(
    endpoint_key: str = Query("log_kow"),
    max_klimisch: Optional[int] = Query(2, ge=1, le=4),
    include_oecd: bool = Query(True),
    include_wetlab: bool = Query(True),
    custom_query: str = Query(""),
):
    conn = get_mollab_connection()
    try:
        return extract_experimental_qsar_dataset(
            conn,
            endpoint_key=endpoint_key,
            max_klimisch=max_klimisch,
            include_oecd=include_oecd,
            include_wetlab=include_wetlab,
            custom_query=custom_query,
        )
    finally:
        conn.close()


@router.post("/env-fate/assess", response_model=EnvFateAssessmentResponse)
async def assess_env_fate_endpoint(payload: EnvFateRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return assess_environmental_fate(
                conn,
                smiles=payload.smiles,
                application_rate_g_ha=payload.application_rate_g_ha,
                use_pattern=payload.use_pattern,
                soil_ph=payload.soil_ph,
                num_applications=payload.num_applications,
                buffer_zone_m=payload.buffer_zone_m,
                domain_profile=payload.domain_profile,
                include_admet=payload.include_admet,
                max_degradates=payload.max_degradates,
                use_experimental_anchors=payload.use_experimental_anchors,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/moa/predict-deep", response_model=MoaDeepResponse)
async def predict_moa_deep_endpoint(payload: MoaDeepRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return predict_moa_deep(
                conn,
                smiles=payload.smiles,
                top_k=payload.top_k,
                include_3d=payload.include_3d,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/moa/selectivity", response_model=TargetSelectivityResponse)
async def lookup_moa_selectivity_endpoint(payload: TargetSelectivityRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return lookup_cross_species_selectivity(
                conn,
                smiles=payload.smiles,
                moa_code=payload.moa_code,
                target_query=payload.target_query,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/docking/resistance-scan", response_model=DockingResistanceScanResponse)
async def docking_resistance_scan_endpoint(payload: DockingResistanceScanRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_mutant_resistance_docking(
                conn,
                smiles=payload.smiles,
                pdb_id=payload.pdb_id,
                mutations=payload.mutations,
                conformer_count=payload.conformer_count,
                box_size=payload.box_size,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



# ---- Custom / External Datasets & Zenodo Connector ----

@router.get("/custom-datasets", response_model=CustomDatasetsListResponse)
def list_custom_datasets_endpoint():
    conn = get_mollab_connection()
    try:
        return list_custom_datasets(conn)
    finally:
        conn.close()


@router.post("/custom-datasets/preview", response_model=CustomDatasetPreviewResponse)
async def preview_custom_dataset_endpoint(
    file: Optional[UploadFile] = File(None),
    raw_text: str = Form(""),
    filename: str = Form(""),
):
    file_bytes: Optional[bytes] = None
    eff_name = filename
    if file is not None and file.filename:
        file_bytes = await file.read(_CUSTOM_DS_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _CUSTOM_DS_MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Dataset exceeds 150 MB direct upload limit.")
        eff_name = file.filename
    try:
        return await run_in_threadpool(
            preview_dataset_upload,
            file_bytes=file_bytes,
            filename=eff_name,
            raw_text=raw_text,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/custom-datasets/import", response_model=CustomDatasetRecord)
async def import_custom_dataset_endpoint(
    file: Optional[UploadFile] = File(None),
    name: str = Form(...),
    slug: str = Form(""),
    kind: str = Form("auto"),
    doi: str = Form(""),
    paper_doi: str = Form(""),
    license_str: str = Form(""),
    description: str = Form(""),
    smiles_col: str = Form(""),
    name_col: str = Form(""),
    target_col: str = Form(""),
    target_units: str = Form(""),
    include_descriptors: bool = Form(True),
    max_rows: int = Form(50000),
    raw_text: str = Form(""),
    filename: str = Form(""),
):
    file_bytes: Optional[bytes] = None
    eff_name = filename
    if file is not None and file.filename:
        file_bytes = await file.read(_CUSTOM_DS_MAX_UPLOAD_BYTES + 1)
        if len(file_bytes) > _CUSTOM_DS_MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Dataset exceeds 150 MB direct upload limit.")
        eff_name = file.filename

    def _worker():
        conn = get_mollab_connection()
        try:
            return import_custom_dataset(
                conn,
                file_bytes=file_bytes,
                filename=eff_name,
                raw_text=raw_text,
                name=name,
                slug=slug,
                kind=kind,
                doi=doi,
                paper_doi=paper_doi,
                license_str=license_str,
                description=description,
                smiles_col=smiles_col,
                name_col=name_col,
                target_col=target_col,
                target_units=target_units,
                include_descriptors=include_descriptors,
                max_rows=max_rows,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.get("/custom-datasets/zenodo/inspect", response_model=ZenodoInspectResponse)
async def inspect_zenodo_endpoint(record: str = Query(...)):
    try:
        return await run_in_threadpool(inspect_zenodo_record, record)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/custom-datasets/zenodo/import", response_model=CustomDatasetRecord)
async def import_zenodo_endpoint(payload: ZenodoImportRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return sync_zenodo_dataset(
                conn,
                record_or_doi=payload.record_or_doi,
                filename=payload.filename,
                name=payload.name,
                slug=payload.slug,
                kind=payload.kind,
                smiles_col=payload.smiles_col,
                name_col=payload.name_col,
                target_col=payload.target_col,
                paper_doi=payload.paper_doi,
                max_rows=payload.max_rows,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/custom-datasets/catalog/{catalog_key}/sync", response_model=CustomDatasetRecord)
async def sync_catalog_dataset_endpoint(catalog_key: str):
    def _worker():
        conn = get_mollab_connection()
        try:
            return sync_catalog_dataset(conn, catalog_key)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/custom-datasets/{dataset_id}/search", response_model=CustomDatasetSearchResponse)
async def search_custom_dataset_endpoint(dataset_id: int, payload: CustomDatasetSearchRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return search_custom_dataset(
                conn,
                dataset_id=dataset_id,
                query_smiles=payload.query_smiles,
                mode=payload.mode,
                top_k=payload.top_k,
                render_svg=True,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.delete("/custom-datasets/{dataset_id}")
def delete_custom_dataset_endpoint(dataset_id: int):
    conn = get_mollab_connection()
    try:
        return {"deleted": delete_custom_dataset(conn, dataset_id), "id": dataset_id}
    finally:
        conn.close()


# ---- Pluggable Featurizer Registry & QSAR Benchmark Studio ----

@router.get("/featurizers", response_model=FeaturizersStatusResponse)
def list_featurizers_endpoint():
    conn = get_mollab_connection()
    try:
        return list_available_featurizers(conn)
    finally:
        conn.close()


@router.post("/featurizers/benchmark", response_model=FeaturizerBenchmarkResponse)
async def benchmark_featurizers_endpoint(payload: FeaturizerBenchmarkRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_featurizer_benchmark(
                conn,
                source_kind=payload.source_kind,
                builtin_key=payload.builtin_key,
                custom_dataset_id=payload.custom_dataset_id,
                qsar_model_id=payload.qsar_model_id,
                doc2mol_extraction_ids=payload.doc2mol_extraction_ids,
                project_id=payload.project_id,
                labeled_text=payload.labeled_text,
                featurizer_keys=payload.featurizer_keys,
                split_mode=payload.split_mode,
                n_splits=payload.n_splits,
                task_type=payload.task_type,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



# ---- Wet-Lab Assay Loop, Agro Plant Biokinetics & Downstream Handoff Packs ----

@router.post("/library/assay-feedback", response_model=AssayFeedbackImportResponse)
async def import_assay_feedback_endpoint(payload: AssayFeedbackImportRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return import_wetlab_assay_feedback(
                conn,
                raw_csv_text=payload.raw_csv_text,
                project_id=payload.project_id,
                qsar_model_id=payload.qsar_model_id,
                auto_retrain_qsar=payload.auto_retrain_qsar,
                retrain_model_name=payload.retrain_model_name,
                target_col_override=payload.target_col_override,
                domain_profile=payload.domain_profile,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/pbpk/plant", response_model=PlantBiokineticsResponse)
async def simulate_plant_biokinetics_endpoint(payload: PlantBiokineticsRequest):
    try:
        return await run_in_threadpool(simulate_plant_biokinetics, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/pbpk/plant/overlay", response_model=PlantBiokineticsOverlayResponse)
async def simulate_plant_biokinetics_overlay_endpoint(payload: PlantBiokineticsOverlayRequest):
    try:
        compounds = [c.model_dump() for c in payload.compounds]
        params = payload.model_dump(exclude={"compounds"})
        return await run_in_threadpool(simulate_plant_biokinetics_overlay, compounds, params)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/exports/pack")
async def export_downstream_pack_endpoint(payload: DownstreamExportPackRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return build_downstream_export_zip(
                conn,
                pack_type=payload.pack_type,
                compounds=[c.model_dump() for c in payload.compounds],
                pdb_id=payload.pdb_id,
                domain_profile=payload.domain_profile,
                application_rate_g_ha=payload.application_rate_g_ha,
            )
        finally:
            conn.close()

    try:
        zip_bytes, fname = await run_in_threadpool(_worker)
        return Response(
            content=zip_bytes,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{fname}"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---- OECD QSAR Toolbox Local WebAPI Integration ----

from .oecd_toolbox import (
    apply_oecd_qsar_model,
    assess_with_oecd_toolbox,
    fetch_oecd_qmrf_pdf,
    fetch_oecd_qsar_report_pdf,
    fetch_oecd_workflow_report_pdf,
    get_oecd_toolbox_status,
    list_oecd_qsar_models,
    run_oecd_mechanistic_grouping,
    run_oecd_workflow,
    screen_degradates_oecd_genotox,
    start_oecd_webapi,
    stop_oecd_webapi,
)


@router.get("/oecd/status", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_status_endpoint(base_url: Optional[str] = None):
    return await run_in_threadpool(get_oecd_toolbox_status, base_url)


@router.post("/oecd/webapi/start", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_start_endpoint(payload: OecdWebApiStartRequest):
    try:
        return await run_in_threadpool(start_oecd_webapi, payload.port)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/oecd/webapi/stop", response_model=OecdToolboxStatusResponse)
async def oecd_toolbox_stop_endpoint():
    return await run_in_threadpool(stop_oecd_webapi)


@router.post("/oecd/assess", response_model=OecdAssessResponse)
async def oecd_toolbox_assess_endpoint(payload: OecdAssessRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return assess_with_oecd_toolbox(
                conn,
                payload.smiles,
                name=payload.name,
                include_metabolism=payload.include_metabolism,
                simulator_guids=payload.simulator_guids,
                include_experimental_data=payload.include_experimental_data,
                include_calculators=payload.include_calculators,
                force=payload.force,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR Toolbox WebAPI error: {exc}") from exc


@router.post("/oecd/workflows/run", response_model=OecdWorkflowRunResponse)
async def oecd_toolbox_workflow_run_endpoint(payload: OecdWorkflowRunRequest):
    try:
        return await run_in_threadpool(
            run_oecd_workflow,
            payload.smiles,
            payload.workflow_guid,
            base_url=payload.base_url,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD workflow error: {exc}") from exc


@router.get("/oecd/report/workflow/{chem_id}/{workflow_guid}")
async def oecd_toolbox_workflow_report_endpoint(
    chem_id: str,
    workflow_guid: str,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
):
    try:
        pdf_bytes = await run_in_threadpool(
            fetch_oecd_workflow_report_pdf,
            chem_id,
            workflow_guid,
            comments=comments,
            base_url=base_url,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qprf_{chem_id[:8]}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD report download error: {exc}") from exc


@router.post("/oecd/degradates/genotox", response_model=OecdDegradateGenotoxResponse)
async def oecd_degradates_genotox_endpoint(payload: OecdDegradateGenotoxRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return screen_degradates_oecd_genotox(
                conn,
                parent_smiles=payload.parent_smiles,
                parent_name=payload.parent_name,
                degradates=[d.model_dump() for d in payload.degradates],
                include_rat_s9=payload.include_rat_s9,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD degradate genotox gate error: {exc}") from exc


@router.post("/oecd/grouping", response_model=OecdGroupingResponse)
async def oecd_mechanistic_grouping_endpoint(payload: OecdGroupingRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_oecd_mechanistic_grouping(
                conn,
                smiles=payload.smiles,
                profiler_guid=payload.profiler_guid,
                database_guids=payload.database_guids,
                top_k=payload.top_k,
                base_url=payload.base_url,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD grouping error: {exc}") from exc


@router.get("/oecd/qsars", response_model=OecdQsarListResponse)
async def oecd_list_qsars_endpoint(position_query: str = "", base_url: Optional[str] = None):
    try:
        models = await run_in_threadpool(list_oecd_qsar_models, position_query, base_url)
        return {"models": models}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR list error: {exc}") from exc


@router.post("/oecd/qsars/apply", response_model=OecdQsarApplyResponse)
async def oecd_apply_qsar_endpoint(payload: OecdQsarApplyRequest):
    try:
        return await run_in_threadpool(
            apply_oecd_qsar_model,
            payload.smiles,
            payload.qsar_guid,
            base_url=payload.base_url,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QSAR prediction error: {exc}") from exc


@router.get("/oecd/report/qsar/{chem_id}/{qsar_guid}")
async def oecd_qsar_report_endpoint(
    chem_id: str,
    qsar_guid: str,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
):
    try:
        pdf_bytes = await run_in_threadpool(
            fetch_oecd_qsar_report_pdf,
            chem_id,
            qsar_guid,
            comments=comments,
            base_url=base_url,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qsar_qprf_{chem_id[:8]}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QPRF download error: {exc}") from exc


@router.get("/oecd/report/qmrf/{qsar_guid}")
async def oecd_qmrf_report_endpoint(qsar_guid: str, base_url: Optional[str] = None):
    try:
        pdf_bytes = await run_in_threadpool(fetch_oecd_qmrf_pdf, qsar_guid, base_url=base_url)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="oecd_qmrf_{qsar_guid[:8]}.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OECD QMRF download error: {exc}") from exc


# ---- IUCLID 6 (.i6z) Dossier Ingestion & Unified Experimental Evidence ----


@router.post("/iuclid/import", response_model=IuclidImportResponse)
async def import_iuclid_dossier_endpoint(
    file: UploadFile = File(...),
    smiles_override: str = Form(""),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Supply a .i6z IUCLID dossier archive.")
    raw_bytes = await file.read(MAX_IUCLID_ARCHIVE_BYTES + 1)
    if len(raw_bytes) > MAX_IUCLID_ARCHIVE_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded .i6z archive exceeds 50 MB limit.")

    def _worker():
        conn = get_mollab_connection()
        try:
            return import_iuclid_i6z(
                conn,
                raw_bytes,
                filename=file.filename or "dossier.i6z",
                smiles_override=smiles_override,
                is_sample=False,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/iuclid/import-sample", response_model=IuclidImportResponse)
async def import_sample_iuclid_dossier_endpoint():
    def _worker():
        conn = get_mollab_connection()
        try:
            raw_bytes, fname = build_sample_iuclid_i6z_bytes()
            return import_iuclid_i6z(
                conn,
                raw_bytes,
                filename=fname,
                is_sample=True,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/iuclid/dossiers", response_model=List[IuclidDossierSummary])
def list_iuclid_dossiers_endpoint():
    conn = get_mollab_connection()
    try:
        return list_iuclid_dossiers(conn)
    finally:
        conn.close()


@router.get("/iuclid/studies", response_model=List[IuclidStudyRecord])
def list_iuclid_studies_endpoint(
    dossier_id: Optional[int] = Query(None),
    smiles: Optional[str] = Query(None),
    inchikey: Optional[str] = Query(None),
    cas: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
    experimental_only: bool = Query(False),
    limit: int = Query(200, ge=1, le=1000),
):
    conn = get_mollab_connection()
    try:
        return list_iuclid_studies(
            conn,
            dossier_id=dossier_id,
            smiles=smiles,
            inchikey=inchikey,
            cas=cas,
            section=section,
            experimental_only=experimental_only,
            limit=limit,
        )
    finally:
        conn.close()


@router.delete("/iuclid/dossiers/{dossier_id}")
def delete_iuclid_dossier_endpoint(dossier_id: int):
    conn = get_mollab_connection()
    try:
        deleted = delete_iuclid_dossier(conn, dossier_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="IUCLID dossier not found.")
        return {"deleted": True, "id": dossier_id}
    finally:
        conn.close()


@router.get("/experimental-evidence", response_model=CompoundExperimentalEvidenceResponse)
async def get_compound_experimental_evidence_endpoint(
    smiles: str = Query(...),
    cas: Optional[str] = Query(None),
    include_live_oecd: bool = Query(False),
):
    def _worker():
        conn = get_mollab_connection()
        try:
            return get_compound_experimental_evidence(
                conn,
                smiles,
                cas=cas,
                include_live_oecd=include_live_oecd,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
