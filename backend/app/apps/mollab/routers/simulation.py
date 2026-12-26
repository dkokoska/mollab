import json
import logging
import sqlite3
from datetime import (
    datetime,
    timezone,
)
from typing import (
    Any,
    Dict,
    List,
    Optional,
)

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool

from ..admet import (
    predict_admet,
    predict_admet_batch,
)
from ..chem import compute_full_rdkit_profile
from ..cofolding import (
    import_cofolded_complex,
    list_cofolding_jobs,
    list_selectivity_homolog_pairs,
    prepare_cofolding_inputs,
    run_cofolding_job,
    run_cofolding_selectivity_pair,
)
from ..db import get_mollab_connection
from ..docking import (
    dock_batch_to_pdb,
    dock_ligand_cached,
    get_docking_targets,
    run_mutant_resistance_docking,
    run_selectivity_panel,
)
from ..literature import _MAX_UPLOAD_BYTES
from ..models import (
    CofoldingJobResponse,
    CofoldingPrepareRequest,
    CofoldingPrepareResponse,
    CofoldingRunRequest,
    CofoldingSelectivityPairPreset,
    CofoldingSelectivityPairRequest,
    CofoldingSelectivityPairResponse,
    CropSelectivityRequest,
    CropSelectivityResponse,
    DockingBatchRequest,
    DockingBatchResponse,
    DockingRequest,
    DockingResistanceScanRequest,
    DockingResistanceScanResponse,
    DockingResponse,
    DockingTargetItem,
    FormulationTankMixRequest,
    FormulationTankMixResponse,
    PbpkOverlayRequest,
    PbpkOverlayResponse,
    PbpkRequest,
    PbpkResponse,
    PharmacophoreExtractRequest,
    PharmacophoreExtractResponse,
    PharmacophoreScreenRequest,
    PharmacophoreScreenResponse,
    MdEngineStatusResponse,
    PoseStabilityRequest,
    PoseStabilityResponse,
    PlantBiokineticsOverlayRequest,
    PlantBiokineticsOverlayResponse,
    PlantBiokineticsRequest,
    PlantBiokineticsResponse,
    PlantTranslationBenchmarkItem,
    PlantTranslationDiagnoseRequest,
    PlantTranslationDiagnoseResponse,
    PlantTranslationGapRequest,
    PlantTranslationGapResponse,
    PocketDetectRequest,
    PocketDetectResponse,
    ProMaskEnumRequest,
    ProMaskEnumResponse,
    ResistanceDurabilityRequest,
    ResistanceDurabilityResponse,
    PharmaPopulationsRequest,
    PharmaTranslationRequest,
    SelectivityPanelRequest,
    SelectivityPanelResponse,
    SoilLeachingRequest,
    SoilLeachingResponse,
    GisBenchmarkSitePreset,
    GisFieldSiteResult,
    GisFieldTrialRequest,
    GisFieldTrialResponse,
    GisSiteProbeRequest,
    KinomeKinaseRequest,
    KinomeKinaseResponse,
    KinomePresetsResponse,
    KinomeProteinRequest,
    KinomeProteinResponse,
)
from ..kinome import (
    list_kinome_presets,
    query_kinome_kinase_substrates,
    query_kinome_protein_sites,
)
from ..gis_trials import (
    list_gis_benchmark_sites,
    probe_gis_field_site,
    simulate_gis_field_trials,
)
from ..field_agronomy import (
    optimize_formulation_tank_mix,
    simulate_resistance_durability,
    simulate_soil_column_leaching,
)
from ..pbpk import (
    simulate_pbpk,
    simulate_pbpk_overlay,
)
from ..pharma_pk import (
    diagnose_pharma_clinical_translation,
    simulate_pharma_populations,
)
from ..plant_biokinetics import (
    simulate_plant_biokinetics,
    simulate_plant_biokinetics_overlay,
)
from ..plant_selectivity import simulate_crop_weed_selectivity
from ..plant_translation import (
    analyze_translation_gap_series,
    diagnose_in_vitro_to_plant,
    get_translation_benchmarks,
)
from ..pharmacophore import (
    extract_pharmacophore,
    screen_pharmacophore,
)
from ..pocket_finder import detect_protein_pockets
from ..md_stability import (
    get_md_engine_status,
    run_pose_stability_md,
)
from ..pro_masking import enumerate_pro_masks

router = APIRouter()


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

@router.post("/docking/batch", response_model=DockingBatchResponse)
async def docking_batch_endpoint(payload: DockingBatchRequest):
    def _run():
        conn = get_mollab_connection()
        try:
            return dock_batch_to_pdb(
                conn,
                items=[item.model_dump() for item in payload.items],
                pdb_id=payload.pdb_id,
                conformer_count=payload.conformer_count,
                box_size=payload.box_size,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_run)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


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

@router.post("/pbpk/plant", response_model=PlantBiokineticsResponse)
async def simulate_plant_biokinetics_endpoint(payload: PlantBiokineticsRequest):
    try:
        return await run_in_threadpool(simulate_plant_biokinetics, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/pbpk/pharma-translation", response_model=Dict[str, Any])
async def pharma_clinical_translation_endpoint(payload: PharmaTranslationRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
            prof.pop("mol", None)
            admet_res = (
                predict_admet(conn, prof["canonical_smiles"], prof, force=False)
                if payload.use_admet_priors
                else None
            )
            return diagnose_pharma_clinical_translation(prof, admet_res, payload.model_dump())
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/pbpk/pharma-populations", response_model=Dict[str, Any])
async def pharma_populations_endpoint(payload: PharmaPopulationsRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            prof = compute_full_rdkit_profile(payload.smiles, name=payload.name)
            prof.pop("mol", None)
            admet_res = (
                predict_admet(conn, prof["canonical_smiles"], prof, force=False)
                if payload.use_admet_priors
                else None
            )
            return simulate_pharma_populations(prof, admet_res, payload.model_dump())
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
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


@router.post("/plant/translation-diagnose", response_model=PlantTranslationDiagnoseResponse)
async def diagnose_plant_translation_endpoint(payload: PlantTranslationDiagnoseRequest):
    try:
        return await run_in_threadpool(diagnose_in_vitro_to_plant, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/plant/translation-benchmarks", response_model=List[PlantTranslationBenchmarkItem])
def get_plant_translation_benchmarks_endpoint():
    return get_translation_benchmarks()


@router.post("/plant/translation-gap", response_model=PlantTranslationGapResponse)
async def analyze_plant_translation_gap_endpoint(payload: PlantTranslationGapRequest):
    try:
        return await run_in_threadpool(analyze_translation_gap_series, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/plant/selectivity", response_model=CropSelectivityResponse)
async def simulate_crop_weed_selectivity_endpoint(payload: CropSelectivityRequest):
    try:
        return await run_in_threadpool(simulate_crop_weed_selectivity, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/plant/pro-masks", response_model=ProMaskEnumResponse)
async def enumerate_pro_masks_endpoint(payload: ProMaskEnumRequest):
    try:
        return await run_in_threadpool(enumerate_pro_masks, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/field/formulation", response_model=FormulationTankMixResponse)
async def optimize_formulation_tank_mix_endpoint(payload: FormulationTankMixRequest):
    try:
        return await run_in_threadpool(optimize_formulation_tank_mix, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/field/resistance", response_model=ResistanceDurabilityResponse)
async def simulate_resistance_durability_endpoint(payload: ResistanceDurabilityRequest):
    try:
        return await run_in_threadpool(simulate_resistance_durability, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/field/soil-leaching", response_model=SoilLeachingResponse)
async def simulate_soil_column_leaching_endpoint(payload: SoilLeachingRequest):
    try:
        return await run_in_threadpool(simulate_soil_column_leaching, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/field/gis/presets", response_model=List[GisBenchmarkSitePreset])
def list_gis_presets_endpoint():
    return list_gis_benchmark_sites()


@router.post("/field/gis/simulate", response_model=GisFieldTrialResponse)
async def simulate_gis_field_trials_endpoint(payload: GisFieldTrialRequest):
    def _run():
        conn = get_mollab_connection()
        try:
            return simulate_gis_field_trials(conn, payload.model_dump())
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_run)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/field/gis/probe", response_model=GisFieldSiteResult)
async def probe_gis_field_site_endpoint(payload: GisSiteProbeRequest):
    def _run():
        conn = get_mollab_connection()
        try:
            return probe_gis_field_site(conn, payload.model_dump())
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_run)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/docking/pockets/detect", response_model=PocketDetectResponse)
async def detect_pockets_endpoint(payload: PocketDetectRequest):
    try:
        return await run_in_threadpool(
            detect_protein_pockets,
            pdb_id=payload.pdb_id,
            pdb_text=payload.pdb_text,
            max_pockets=payload.max_pockets,
            min_spheres=payload.min_spheres,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logging.getLogger(__name__).exception("Pocket detection failed")
        raise HTTPException(status_code=500, detail=f"Pocket detection failed: {exc}") from exc


@router.post("/pharmacophore/extract", response_model=PharmacophoreExtractResponse)
async def extract_pharmacophore_endpoint(payload: PharmacophoreExtractRequest):
    try:
        return await run_in_threadpool(
            extract_pharmacophore,
            smiles=payload.smiles,
            name=payload.name,
            molblock=payload.molblock,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logging.getLogger(__name__).exception("Pharmacophore extraction failed")
        raise HTTPException(status_code=500, detail=f"Pharmacophore extraction failed: {exc}") from exc


@router.post("/pharmacophore/screen", response_model=PharmacophoreScreenResponse)
async def screen_pharmacophore_endpoint(payload: PharmacophoreScreenRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return screen_pharmacophore(
                conn,
                query_smiles=payload.query_smiles,
                features=[f.model_dump() for f in payload.features],
                pool_source=payload.pool_source,
                custom_items=(
                    [c.model_dump() for c in payload.custom_items]
                    if payload.custom_items is not None
                    else None
                ),
                tolerance_a=payload.tolerance_a,
                max_hits=payload.max_hits,
                project_id=payload.project_id,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logging.getLogger(__name__).exception("Pharmacophore screening failed")
        raise HTTPException(status_code=500, detail=f"Pharmacophore screening failed: {exc}") from exc


@router.get("/docking/md-status", response_model=MdEngineStatusResponse)
def md_engine_status_endpoint():
    return get_md_engine_status()


@router.get("/kinome/presets", response_model=KinomePresetsResponse)
def list_kinome_presets_endpoint():
    return list_kinome_presets()


@router.post("/kinome/kinase", response_model=KinomeKinaseResponse)
async def query_kinome_kinase_endpoint(payload: KinomeKinaseRequest):
    def _run():
        conn = get_mollab_connection()
        try:
            return query_kinome_kinase_substrates(
                conn,
                payload.accession,
                min_tier=payload.min_tier,
                min_prob=payload.min_prob,
                exclude_cis=payload.exclude_cis,
                top_k=payload.top_k,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_run)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/kinome/protein", response_model=KinomeProteinResponse)
async def query_kinome_protein_endpoint(payload: KinomeProteinRequest):
    def _run():
        conn = get_mollab_connection()
        try:
            return query_kinome_protein_sites(
                conn,
                payload.accession,
                site=payload.site,
                min_tier=payload.min_tier,
                top_k=payload.top_k,
                max_sites=payload.max_sites,
                force=payload.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_run)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/docking/md-stability", response_model=PoseStabilityResponse)
async def pose_stability_md_endpoint(payload: PoseStabilityRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return run_pose_stability_md(
                conn,
                smiles=payload.smiles,
                pdb_id=payload.pdb_id,
                ligand_molblock=payload.ligand_molblock,
                ligand_name=payload.ligand_name,
                mutation=payload.mutation,
                duration_ps=payload.duration_ps,
                temperature_k=payload.temperature_k,
                n_frames=payload.n_frames,
                pocket_radius_a=payload.pocket_radius_a,
                center_override=payload.center,
                pdb_text=payload.pdb_text,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/docking/pose-sanity", response_model=Dict[str, Any])
def pose_sanity_check_endpoint(payload: Dict[str, Any]):
    from ..docking import parse_pdb_pocket
    from ..docking_targets import fetch_pdb_text
    from ..pose_sanity import evaluate_pose_sanity

    molblock = str(payload.get("molblock") or "")
    pdb_id = str(payload.get("pdb_id") or "").strip().upper() or None
    expected_smiles = str(payload.get("expected_smiles") or "").strip() or None
    strain_val = payload.get("strain_kcal_mol")
    receptor_atoms = None
    if pdb_id:
        try:
            pdb_txt = fetch_pdb_text(pdb_id)
            pocket = parse_pdb_pocket(pdb_txt)
            receptor_atoms = pocket.get("pocket_atoms")
        except Exception:
            receptor_atoms = None
    return evaluate_pose_sanity(
        molblock=molblock,
        receptor_atoms=receptor_atoms,
        expected_smiles=expected_smiles,
        strain_kcal_mol=float(strain_val) if strain_val is not None else None,
    )
