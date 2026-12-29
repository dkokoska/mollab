import hashlib
import logging
import math
import os
from pathlib import Path
from typing import (
    Any,
    Dict,
    List,
    Optional,
)
import uuid

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import (
    HTMLResponse,
    Response,
)
from rdkit import (
    Chem,
    DataStructs,
)
from rdkit.Chem import AllChem

from ..admet import (
    get_engine_status,
    predict_admet,
    predict_admet_batch,
)
from ..agro import compute_agro_profile
from ..ai_copilot import generate_medchem_optimization
from ..alerts import evaluate_structural_alerts
from ..bioisosteres import (
    diagnose_lead_liabilities,
    generate_bioisostere_swaps,
)
from ..chem import (
    compute_full_rdkit_profile,
    compute_morgan_and_maccs,
    render_svg,
    standardize_smiles,
)
from ....core import llm as core_llm
from ....core.database import get_connection
from .. import db as mollab_db
from ..db import (
    get_mollab_connection,
    load_cache,
)
from ..dossier_pack import (
    build_portable_pack_data,
    render_dossier_pack_html,
)
from ..downstream_exports import build_downstream_export_zip
from ..explain import compute_atom_attribution
from ..external import (
    lookup_compound_synonyms,
    resolve_compound_name,
    run_read_across,
)
from ..gpu_models import (
    get_local_gpu_engines_status,
    run_cellgemma_perturbation,
    run_txgemma_consensus,
    unload_loaded_hf_model,
)
from ..hazard_datasets import screen_crop_hazard_summary_batch
from ..metabolism import predict_metabolites
from ..mmp import (
    ENUMERATION_TEMPLATES,
    R_GROUP_LIBRARY,
    discover_mmps,
    enumerate_r_groups,
)
from ..moa_ml import predict_moa_deep
from ..models import (
    BioisostereRequest,
    BioisostereResponse,
    CalibratedTriageRequest,
    CalibratedTriageResponse,
    CellGemmaPerturbationRequest,
    CellGemmaPerturbationResponse,
    CompareRequest,
    CompareResponse,
    CompoundProfileRequest,
    CompoundProfileResponse,
    ConformersRequest,
    ConformersResponse,
    DownstreamExportPackRequest,
    EngineStatusResponse,
    EnumerateRequest,
    EnumerateResponse,
    ExplainRequest,
    ExplainResponse,
    GpuEnginesStatusResponse,
    GpuUnloadResponse,
    LeadLabHistoryResponse,
    LeadOptLoopRequest,
    LeadOptLoopResponse,
    LeadTriageResponse,
    MedChemCopilotRequest,
    MedChemCopilotResponse,
    MetabolitesRequest,
    MetabolitesResponse,
    MoaDeepRequest,
    MoaDeepResponse,
    QuantumProfileRequest,
    QuantumProfileResponse,
    RGroupSarRequest,
    RGroupSarResponse,
    ReadAcrossRequest,
    ReadAcrossResponse,
    ResolveNameResponse,
    RetrosynthesisRequest,
    RetrosynthesisResponse,
    SdfExportRequest,
    SketchGraphRequest,
    SketchGraphResponse,
    SketchMutationRequest,
    SynonymsResponse,
    StructureOcrResponse,
    StructureOcrStatusResponse,
    TargetSelectivityRequest,
    TargetSelectivityResponse,
    TtsSpeakRequest,
    TxGemmaConsensusRequest,
    TxGemmaConsensusResponse,
)
from ..sar_rgroup import (
    RGROUP_SAR_PRESETS,
    compute_rgroup_sar_matrix,
)
from ..optimizer import run_lead_optimization_loop
from ..quantum import compute_quantum_profile
from ..pbpk import simulate_pbpk
from ..qsar import (
    get_qsar_model_detail,
    predict_with_qsar,
)
from ..retrosynthesis import (
    list_leadlab_history,
    plan_retrosynthesis,
)
from ..sketch import (
    apply_sketch_mutation,
    get_2d_graph,
)
from ..structure3d import generate_conformers
from ..structure_ocr import (
    get_structure_ocr_status,
    recognize_structure_image,
)
from ..target_selectivity import lookup_cross_species_selectivity
from ..triage import triage_analogs_calibrated

router = APIRouter()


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


@router.get("/ocr/status", response_model=StructureOcrStatusResponse)
def read_structure_ocr_status():
    return get_structure_ocr_status()


@router.post("/ocr/structure", response_model=StructureOcrResponse)
async def ocr_structure_image(
    file: UploadFile = File(...),
    engine: str = Form("auto"),
    allow_gemini_fallback: bool = Form(True),
    force: bool = Form(False),
):
    raw_bytes = await file.read(15 * 1024 * 1024 + 1)
    if len(raw_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Uploaded structure image exceeds 15 MB limit.")
    filename = file.filename or "structure.png"
    mime_type = file.content_type or "image/png"

    def _work():
        conn = get_mollab_connection()
        try:
            return recognize_structure_image(
                conn,
                raw_bytes,
                filename=filename,
                mime_type=mime_type,
                engine=engine,
                allow_gemini_fallback=allow_gemini_fallback,
                force=force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_work)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/synonyms", response_model=SynonymsResponse)
async def get_compound_synonyms(
    smiles: str = Query(..., min_length=1),
    limit: int = Query(default=8, ge=1, le=20),
):
    def _work():
        conn = get_mollab_connection()
        try:
            return lookup_compound_synonyms(conn, smiles, limit=limit)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_work)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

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
                m_val = item.measured_value
                m_unit = (item.measured_unit or "").strip() or None
                m_pchembl: Optional[float] = None
                if m_val is not None:
                    try:
                        fv = float(m_val)
                        u_low = (m_unit or "").lower()
                        if u_low == "nm" and fv > 0:
                            m_pchembl = round(9.0 - math.log10(fv), 2)
                        elif u_low in ("um", "µm") and fv > 0:
                            m_pchembl = round(6.0 - math.log10(fv), 2)
                        elif u_low == "mm" and fv > 0:
                            m_pchembl = round(3.0 - math.log10(fv), 2)
                        elif u_low in ("pchembl", "pic50", "pki", "pec50"):
                            m_pchembl = round(fv, 2)
                        elif fv > 0:
                            if fv > 15.0:
                                m_pchembl = round(9.0 - math.log10(fv), 2)
                                if not m_unit:
                                    m_unit = "nM"
                            else:
                                m_pchembl = round(fv, 2)
                                if not m_unit:
                                    m_unit = "pChEMBL"
                    except (TypeError, ValueError):
                        m_pchembl = None
                parsed_entries.append({
                    "index": idx,
                    "profile": p,
                    "measured_value": m_val,
                    "measured_unit": m_unit,
                    "measured_pchembl": m_pchembl,
                })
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
                    "measured_value": e.get("measured_value"),
                    "measured_unit": e.get("measured_unit"),
                    "measured_pchembl": e.get("measured_pchembl"),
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

@router.get("/enumerate/presets", response_model=Dict[str, Any])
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


@router.get("/compare/rgroup-sar/presets", response_model=List[Dict[str, Any]])
def get_rgroup_sar_presets():
    return RGROUP_SAR_PRESETS


@router.post("/compare/rgroup-sar", response_model=RGroupSarResponse)
async def run_rgroup_sar_matrix(payload: RGroupSarRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return compute_rgroup_sar_matrix(
                [item.model_dump() for item in payload.items],
                core_smarts=payload.core_smarts,
                domain_profile=payload.domain_profile,
                conn=conn,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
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

@router.get("/lead-opt/triage", response_model=LeadTriageResponse)
def get_lead_triage(
    smiles: str = Query(...),
    name: str = Query(""),
    domain_profile: str = Query("agro_herbicide"),
):
    conn = get_mollab_connection()
    try:
        return diagnose_lead_liabilities(
            smiles=smiles,
            name=name,
            domain_profile=domain_profile,
            conn=conn,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/lead-opt/bioisosteres", response_model=BioisostereResponse)
async def run_bioisostere_swaps(payload: BioisostereRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return generate_bioisostere_swaps(
                smiles=payload.smiles,
                name=payload.name,
                domain_profile=payload.domain_profile,
                max_variants=payload.max_variants,
                conn=conn,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/lead-opt/history", response_model=LeadLabHistoryResponse)
def get_leadlab_history(limit: int = Query(12, ge=1, le=30)):
    conn = get_mollab_connection()
    try:
        return list_leadlab_history(conn, limit=limit)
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
            mode=payload.mode,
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

@router.get("/gpu-engines/status", response_model=GpuEnginesStatusResponse)
def read_gpu_engines_status():
    return get_local_gpu_engines_status()

@router.post("/gpu-engines/unload", response_model=GpuUnloadResponse)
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
    except Exception as exc:
        logging.getLogger(__name__).exception("Deep MoA prediction failed")
        raise HTTPException(status_code=500, detail=f"Deep MoA prediction failed: {exc}") from exc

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
    except Exception as exc:
        logging.getLogger(__name__).exception("Cross-species selectivity lookup failed")
        raise HTTPException(status_code=500, detail=f"Cross-species selectivity lookup failed: {exc}") from exc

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


@router.post("/tts/speak")
async def tts_speak_endpoint(payload: TtsSpeakRequest):
    clean_text = (payload.text or "").strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="TTS text cannot be empty.")

    eff_voice = (
        payload.voice
        if payload.voice in core_llm.GEMINI_TTS_VOICES
        else core_llm.GEMINI_TTS_VOICES[0]
    )
    eff_model = (
        payload.model
        if payload.model in core_llm.VALID_GEMINI_TTS_MODELS
        else core_llm.DEFAULT_GEMINI_TTS_MODEL
    )
    clean_style = (payload.style or "").strip()
    cache_key = hashlib.sha256(
        f"{eff_model}|{eff_voice}|{clean_style}|{clean_text}".encode("utf-8")
    ).hexdigest()[:24]

    def _worker():
        cache_dir = Path(mollab_db.MOLLAB_DATA_DIR) / "tts_cache"
        cache_path = cache_dir / f"{cache_key}.wav"
        if cache_path.exists() and cache_path.stat().st_size > 44:
            return cache_path.read_bytes(), "audio/wav", "hit"

        core_conn = get_connection()
        try:
            api_key = core_llm.require_gemini_key(core_conn)
        finally:
            core_conn.close()

        audio_bytes, mime_type = core_llm.synthesize_gemini_tts(
            api_key=api_key,
            text=clean_text,
            voice=eff_voice,
            style=clean_style,
            model=eff_model,
        )
        if mime_type == "audio/wav":
            cache_dir.mkdir(parents=True, exist_ok=True)
            tmp_path = cache_dir / f".{cache_key}.{uuid.uuid4().hex[:8]}.tmp"
            tmp_path.write_bytes(audio_bytes)
            os.replace(tmp_path, cache_path)
        return audio_bytes, mime_type, "miss"

    try:
        audio_bytes, mime_type, cache_status = await run_in_threadpool(_worker)
        return Response(
            content=audio_bytes,
            media_type=mime_type,
            headers={
                "X-TTS-Cache": cache_status,
                "X-TTS-Voice": eff_voice,
                "X-TTS-Model": eff_model,
            },
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/quantum", response_model=QuantumProfileResponse)
async def quantum_electronics_endpoint(payload: QuantumProfileRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return compute_quantum_profile(
                conn,
                smiles=payload.smiles,
                name=payload.name,
                solvent=payload.solvent,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logging.getLogger(__name__).exception("Quantum profile failed")
        raise HTTPException(status_code=500, detail=f"Quantum calculation failed: {exc}") from exc
