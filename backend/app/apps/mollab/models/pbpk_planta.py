from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from .core import CompareItemInput


class PbpkRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"  # "oral" | "iv_bolus" | "iv_infusion" | "sc_depot" | "im_depot"
    infusion_hours: float = Field(1.0, gt=0.0, le=48.0)
    interval_hours: float = Field(24.0, gt=0.5, le=168.0)
    num_doses: int = Field(1, ge=1, le=28)
    sim_hours: float = Field(24.0, gt=0.5, le=336.0)
    body_weight_kg: float = Field(70.0, ge=20.0, le=200.0)
    use_admet_priors: bool = True
    fup: Optional[float] = Field(None, ge=0.001, le=1.0)
    cl_int_ul_min_mg: Optional[float] = Field(None, ge=0.05, le=2000.0)
    ka_per_hr: Optional[float] = Field(None, ge=0.02, le=10.0)
    fa: Optional[float] = Field(None, ge=0.01, le=1.0)
    rbp: Optional[float] = Field(None, ge=0.4, le=3.0)
    pka: Optional[float] = Field(None, ge=0.0, le=14.0)
    ionization_type: Optional[str] = None
    renal_gfr_scale: float = Field(1.0, ge=0.0, le=2.0)
    ddi_mode: str = "none"
    hepatic_impairment: str = "normal"
    renal_impairment: str = "normal"
    food_state: str = "fasted"
    mec_ng_ml: Optional[float] = Field(None, ge=0.0)
    mtc_ng_ml: Optional[float] = Field(None, ge=0.0)
    save_run: bool = False
    compound_id: Optional[int] = None


class PbpkTissueKp(BaseModel):
    tissue: str
    volume_l: float
    blood_flow_l_hr: float
    kp: float
    cmax_ng_ml: float
    auc_ng_hr_ml: float
    tissue_to_plasma_auc: float


class PbpkNcaMetrics(BaseModel):
    cmax_ng_ml: float
    cmax_uM: float
    tmax_hr: float
    auc_0_t_ng_hr_ml: float
    auc_0_inf_ng_hr_ml: float
    half_life_hr: Optional[float] = None
    vss_l_kg: float
    cl_ml_min_kg: float
    cl_hepatic_l_hr: float
    cl_renal_l_hr: float
    extraction_ratio: float
    bioavailability_pct: float


class TherapeuticWindowMetrics(BaseModel):
    mec_ng_ml: Optional[float] = None
    mtc_ng_ml: Optional[float] = None
    hours_in_window: float
    pct_in_window: float
    hours_above_mtc: float
    hours_below_mec: float


class BaselinePbpkComparison(BaseModel):
    scenario_tags: List[str] = Field(default_factory=list)
    baseline_cmax_ng_ml: float
    baseline_auc_0_t: float
    cmax_fold_change: float
    auc_fold_change: float
    baseline_plasma_ng_ml: List[float] = Field(default_factory=list)
    baseline_plasma_uM: List[float] = Field(default_factory=list)


class PbpkResponse(BaseModel):
    name: str
    canonical_smiles: str
    mw: float
    route: str
    dose_mg: float
    sim_hours: float
    inputs_used: Dict[str, Any] = Field(default_factory=dict)
    nca: PbpkNcaMetrics
    kp_table: List[PbpkTissueKp] = Field(default_factory=list)
    time_hr: List[float] = Field(default_factory=list)
    plasma_ng_ml: List[float] = Field(default_factory=list)
    plasma_uM: List[float] = Field(default_factory=list)
    organ_ng_ml: Dict[str, List[float]] = Field(default_factory=dict)
    therapeutic_window: Optional[TherapeuticWindowMetrics] = None
    baseline_comparison: Optional[BaselinePbpkComparison] = None
    run_id: Optional[int] = None


class PbpkOverlayItemInput(BaseModel):
    smiles: str
    name: Optional[str] = None


class PbpkOverlayRequest(BaseModel):
    compounds: List[PbpkOverlayItemInput] = Field(..., min_length=1, max_length=5)
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"
    infusion_hours: float = Field(1.0, gt=0.0, le=48.0)
    interval_hours: float = Field(24.0, gt=0.5, le=168.0)
    num_doses: int = Field(1, ge=1, le=28)
    sim_hours: float = Field(24.0, gt=0.5, le=336.0)
    body_weight_kg: float = Field(70.0, ge=20.0, le=200.0)
    use_admet_priors: bool = True


class PbpkOverlaySeries(BaseModel):
    name: str
    canonical_smiles: str
    mw: float
    nca: PbpkNcaMetrics
    plasma_ng_ml: List[float] = Field(default_factory=list)
    plasma_uM: List[float] = Field(default_factory=list)
    inputs_used: Dict[str, Any] = Field(default_factory=dict)


class PbpkOverlayResponse(BaseModel):
    route: str
    dose_mg: float
    sim_hours: float
    time_hr: List[float] = Field(default_factory=list)
    series: List[PbpkOverlaySeries] = Field(default_factory=list)


class PlantBiokineticsRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    application_mode: str = "foliar_spray"
    rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"
    rain_at_hr: Optional[float] = Field(None, ge=0.0, le=168.0)
    sim_hours: float = Field(72.0, ge=12.0, le=168.0)
    plant_metabolic_k_hr: Optional[float] = Field(default=None, ge=0.001, le=2.0)


class PlantBiokineticsKpis(BaseModel):
    systemicity_class: str
    foliar_uptake_24h_pct: float
    rainfastness_pct: float
    tscf: float
    kleier_phloem_index: float
    phloem_to_xylem_ratio: float
    cmax_phloem_ug_g: float
    tmax_phloem_hr: float
    cmax_xylem_ug_g: float
    plant_half_life_hr: float


class PlantBiokineticsSeries(BaseModel):
    surface_pct: List[float] = Field(default_factory=list)
    cuticle_pct: List[float] = Field(default_factory=list)
    mesophyll_ug_g: List[float] = Field(default_factory=list)
    xylem_ug_g: List[float] = Field(default_factory=list)
    phloem_sink_ug_g: List[float] = Field(default_factory=list)


class PlantBiokineticsResponse(BaseModel):
    canonical_smiles: str
    name: str
    application_mode: str
    rate_g_ha: float
    adjuvant: str
    rain_at_hr: Optional[float] = None
    time_hr: List[float] = Field(default_factory=list)
    series: PlantBiokineticsSeries
    kpis: PlantBiokineticsKpis
    notes: List[str] = Field(default_factory=list)


class PlantBiokineticsOverlayRequest(BaseModel):
    compounds: List[CompareItemInput] = Field(..., min_length=1, max_length=5)
    application_mode: str = "foliar_spray"
    rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"
    rain_at_hr: Optional[float] = Field(None, ge=0.0, le=168.0)
    sim_hours: float = Field(72.0, ge=12.0, le=168.0)


class PlantBiokineticsOverlayItem(BaseModel):
    name: str
    canonical_smiles: str
    systemicity_class: str
    tscf: float
    kleier_phloem_index: float
    foliar_uptake_24h_pct: float
    cmax_phloem_ug_g: float
    cmax_xylem_ug_g: float
    phloem_sink_ug_g: List[float] = Field(default_factory=list)
    xylem_ug_g: List[float] = Field(default_factory=list)


class PlantBiokineticsOverlayResponse(BaseModel):
    application_mode: str
    rate_g_ha: float
    adjuvant: str
    rain_at_hr: Optional[float] = None
    time_hr: List[float] = Field(default_factory=list)
    compounds: List[PlantBiokineticsOverlayItem] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class PlantTranslationDiagnoseRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    enzyme_ic50_nm: float = Field(25.0, ge=0.05, le=100000.0)
    target_compartment: str = "chloroplast_stroma"
    target_tissue: str = "meristem_systemic"
    substrate_km_ratio: float = Field(5.0, ge=0.0, le=100.0)
    application_mode: str = "foliar_spray"
    spray_rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"
    rain_event_hr: Optional[float] = Field(None, ge=0.0, le=168.0)
    include_pro_ester_comparison: bool = True


class PlantTranslationBarrierItem(BaseModel):
    id: str
    plain_title: str
    chemist_title: str
    score: float
    retention_fraction: float
    status: str
    plain_english: str
    chemist_detail: str
    fix_hint: str


class PlantTranslationWaterfallStep(BaseModel):
    step: str
    short_label: str
    remaining_pct: float
    barrier_score: Optional[float] = None
    status: str


class PlantSubcellularCompartmentItem(BaseModel):
    id: str
    label: str
    plain_label: str
    ph: float
    enrichment_vs_apoplast: float
    cell_mass_pct: float
    is_target: bool
    is_trap_sink: bool
    status: str


class PlantSubcellularPartitioningResult(BaseModel):
    target_compartment: str
    target_compartment_label: str
    target_enrichment_ratio: float
    vacuole_sink_pct: float
    target_mass_pct: float
    vacuolar_trapping_alert: bool
    chloroplast_accumulation_bonus: bool
    compartments: List[PlantSubcellularCompartmentItem] = Field(default_factory=list)
    plain_english: str
    chemist_note: str


class PlantMetabolismSoftSpotItem(BaseModel):
    id: str
    enzyme_family: str
    name: str
    severity: str
    count: int
    k_contrib_hr: float
    plain_english: str
    chemist_note: str
    fix_hint: str


class PlantProHerbicideInfo(BaseModel):
    detected: bool
    ester_type: str
    cleaved_acid_smiles: Optional[str] = None
    plain_english: str
    chemist_note: str


class PlantMetabolismAssessmentResult(BaseModel):
    canonical_smiles: str
    k_met_plant_hr: float
    plant_half_life_hr: float
    ntsr_risk_level: str
    soft_spots: List[PlantMetabolismSoftSpotItem] = Field(default_factory=list)
    pro_herbicide: PlantProHerbicideInfo
    summary_plain: str
    summary_chemist: str


class PlantProEsterComparisonResult(BaseModel):
    ester_smiles: str
    active_acid_smiles: str
    ester_cuticle_score: float
    acid_cuticle_score: float
    ester_occupancy_margin: float
    acid_occupancy_margin: float
    delivery_gain_fold: float
    plain_english: str


class PlantTranslationOccupancyMetrics(BaseModel):
    ic50_eff_nm: float
    c_free_organelle_nm: float
    occupancy_margin: float
    fu_cell: float


class PlantTranslationLaypersonStory(BaseModel):
    headline: str
    what_happens_summary: str
    biggest_blocker_analogy: str
    next_step_plain: str


class PlantTranslationRemediationItem(BaseModel):
    title: str
    detail: str


class PlantTranslationDiagnoseResponse(BaseModel):
    canonical_smiles: str
    name: str
    target_compartment: str
    target_compartment_label: str
    target_tissue: str
    target_tissue_label: str
    enzyme_ic50_nm: float
    substrate_km_ratio: float
    application_mode: str
    spray_rate_g_ha: float
    adjuvant: str
    rain_event_hr: Optional[float] = None
    overall_translation_score: float
    verdict: str
    verdict_label: str
    primary_bottleneck_id: str
    primary_bottleneck_label: str
    primary_bottleneck_plain: str
    barriers: List[PlantTranslationBarrierItem] = Field(default_factory=list)
    waterfall_steps: List[PlantTranslationWaterfallStep] = Field(default_factory=list)
    subcellular: PlantSubcellularPartitioningResult
    plant_metabolism: PlantMetabolismAssessmentResult
    pro_herbicide_spray: PlantProHerbicideInfo
    pro_ester_comparison: Optional[PlantProEsterComparisonResult] = None
    occupancy_metrics: PlantTranslationOccupancyMetrics
    layperson_story: PlantTranslationLaypersonStory
    chemist_summary: str
    remediation_actions: List[PlantTranslationRemediationItem] = Field(default_factory=list)
    lead_lab_objective: str


class PlantTranslationBenchmarkItem(BaseModel):
    name: str
    smiles: str
    enzyme_pic50: float
    plant_ped50: float
    mechanism_tag: str
    target_compartment: str
    lesson_plain: str


class PlantTranslationGapRowInput(BaseModel):
    name: Optional[str] = None
    smiles: str
    enzyme_pic50: float = Field(..., ge=1.0, le=14.0)
    plant_ped50: float = Field(..., ge=1.0, le=14.0)


class PlantTranslationGapRequest(BaseModel):
    rows: List[PlantTranslationGapRowInput] = Field(..., min_length=3, max_length=60)
    target_compartment: str = "chloroplast_stroma"
    target_tissue: str = "meristem_systemic"
    application_mode: str = "foliar_spray"


class PlantTranslationCorrelationItem(BaseModel):
    barrier_id: str
    label: str
    plain_label: str
    pearson_r: float
    mean_score: float
    interpretation: str


class PlantTranslationGapRowResult(BaseModel):
    name: str
    canonical_smiles: str
    enzyme_pic50: float
    plant_ped50: float
    dropoff_delta: float
    overall_translation_score: float
    verdict: str
    primary_bottleneck_id: str
    primary_bottleneck_label: str
    primary_bottleneck_plain: str
    clogp: float
    plant_half_life_hr: float
    vacuole_sink_pct: float
    pro_herbicide_detected: bool
    barrier_scores: Dict[str, float] = Field(default_factory=dict)


class PlantTranslationGapResponse(BaseModel):
    n_compounds: int
    target_compartment: str
    mean_dropoff_delta: float
    top_driver_id: str
    top_driver_label: str
    plain_english_finding: str
    chemist_finding: str
    barrier_correlations: List[PlantTranslationCorrelationItem] = Field(default_factory=list)
    rows: List[PlantTranslationGapRowResult] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class CropSelectivityRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    crop_id: str = "corn"
    weed_id: str = "palmer_amaranth"
    safener_id: str = "none"
    enzyme_ic50_nm: float = Field(15.0, ge=0.05, le=100000.0)
    crop_target_ic50_fold: float = Field(1.0, ge=1.0, le=500.0)
    target_compartment: str = "chloroplast_stroma"
    target_tissue: str = "meristem_systemic"
    substrate_km_ratio: float = Field(5.0, ge=0.0, le=100.0)
    application_mode: str = "foliar_spray"
    spray_rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"


class CropSelectivitySpeciesMetrics(BaseModel):
    k_met_hr: float
    half_life_hr: float
    exposure_margin: float
    cyp_relative: float
    gst_relative: float
    ugt_relative: float
    half_life_unsafened_hr: Optional[float] = None
    exposure_margin_unsafened: Optional[float] = None


class CropSelectivityRatePoint(BaseModel):
    rate_multiplier: float
    rate_g_ha: float
    weed_control_pct: float
    crop_injury_pct: float
    crop_injury_unsafened_pct: float


class CropSelectivityStory(BaseModel):
    headline: str
    why_crop_survives: str
    safener_note: str
    recommendation_plain: str


class CropSelectivityResponse(BaseModel):
    canonical_smiles: str
    name: str
    crop_id: str
    crop_label: str
    weed_id: str
    weed_label: str
    safener_id: str
    safener_label: str
    safener_matched_to_crop: bool
    crop_target_ic50_fold: float
    spray_rate_g_ha: float
    selectivity_index: float
    selectivity_index_unsafened: float
    weed_control_pct: float
    crop_injury_pct: float
    crop_injury_unsafened_pct: float
    verdict: str
    verdict_label: str
    dominant_driver: str
    recommended_safener_id: Optional[str] = None
    recommended_safener_name: Optional[str] = None
    crop_metrics: CropSelectivitySpeciesMetrics
    weed_metrics: CropSelectivitySpeciesMetrics
    rate_curve: List[CropSelectivityRatePoint] = Field(default_factory=list)
    layperson_story: CropSelectivityStory
    chemist_summary: str


class ProMaskEnumRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    enzyme_ic50_nm: float = Field(15.0, ge=0.05, le=100000.0)
    target_compartment: str = "chloroplast_stroma"
    target_tissue: str = "meristem_systemic"
    substrate_km_ratio: float = Field(5.0, ge=0.0, le=100.0)
    application_mode: str = "foliar_spray"
    spray_rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"


class ProMaskCandidateItem(BaseModel):
    id: str
    label: str
    mask_group: str
    smiles: str
    mw: float
    clogp: float
    tpsa: float
    overall_translation_score: float
    cuticle_score: float
    occupancy_margin: float
    margin_fold_vs_parent: float
    est_vapor_pressure_mpa: float
    drift_risk_level: str
    drift_plain_note: str
    verdict_tag: str
    plain_note: str
    composite_rank_score: float


class ProMaskEnumResponse(BaseModel):
    input_smiles: str
    detected_handle: str
    re_masked_from_ester: bool
    parent: ProMaskCandidateItem
    candidates: List[ProMaskCandidateItem] = Field(default_factory=list)
    best_candidate: Optional[ProMaskCandidateItem] = None
    layperson_takeaway: str
    chemist_takeaway: str


class FormulationTankMixRequest(BaseModel):
    smiles: str
    formulation_type: str = Field(default="auto")
    adjuvant: str = Field(default="none")
    water_hardness_ppm: float = Field(default=150.0, ge=0.0, le=2000.0)
    tank_ph: float = Field(default=7.0, ge=3.0, le=10.5)
    tank_partner: str = Field(default="none")
    application_volume_l_ha: float = Field(default=140.0, ge=20.0, le=600.0)


class FormulationComparisonItem(BaseModel):
    formulation_type: str
    label: str
    effective_delivery_pct: float
    spray_retention_pct: float
    cuticle_penetration_pct: float
    hard_water_loss_pct: float
    ph_stability_loss_pct: float
    partner_antagonism_loss_pct: float
    ph_issue: str
    partner_issue: str


class FormulationLossStageItem(BaseModel):
    stage: str
    loss_pct: float


class FormulationTankMixResponse(BaseModel):
    canonical_smiles: str
    selected_formulation: str
    recommended_formulation: str
    recommended_adjuvant: str
    recommended_adjuvant_delivery_pct: float
    verdict: str
    verdict_label: str
    effective_delivery_pct: float
    spray_retention_pct: float
    cuticle_penetration_pct: float
    hard_water_loss_pct: float
    ph_stability_loss_pct: float
    partner_antagonism_loss_pct: float
    formulation_comparison: List[FormulationComparisonItem] = Field(default_factory=list)
    loss_breakdown: List[FormulationLossStageItem] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    layperson_summary: str
    chemist_summary: str


class ResistanceDurabilityRequest(BaseModel):
    smiles: str
    moa_group: str = Field(default="auto")
    strategy: str = Field(default="solo")
    partner_moa_group: str = Field(default="HRAC 14 (PPO)")
    weed_pressure: str = Field(default="high")
    ntsr_baseline_pct: float = Field(default=2.0, ge=0.0, le=50.0)
    years: int = Field(default=15, ge=5, le=25)


class ResistanceTrajectoryPoint(BaseModel):
    year: int
    susceptible_pct: float
    tsr_pct: float
    ntsr_pct: float
    total_resistant_pct: float
    weed_control_pct: float


class ResistanceStrategyComparisonItem(BaseModel):
    strategy: str
    label: str
    years_to_50pct_resistance: int
    final_control_pct: float
    final_resistant_pct: float
    dominant_mode: str
    same_moa_warning: bool


class ResistanceDurabilityResponse(BaseModel):
    canonical_smiles: str
    detected_moa_group: str
    strategy: str
    partner_moa_group: str
    metabolic_risk_score: float
    metabolic_ntsr_multiplier: float
    years_to_50pct_resistance: int
    durability_gain_years: int
    final_control_pct: float
    dominant_failure_mode: str
    verdict: str
    verdict_label: str
    trajectory: List[ResistanceTrajectoryPoint] = Field(default_factory=list)
    strategy_comparison: List[ResistanceStrategyComparisonItem] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    layperson_summary: str
    chemist_summary: str


class SoilLeachingRequest(BaseModel):
    smiles: str
    soil_texture: str = Field(default="loam")
    soil_ph: float = Field(default=6.5, ge=4.0, le=8.5)
    rainfall_regime: str = Field(default="normal")
    buffer_width_m: float = Field(default=5.0, ge=0.0, le=30.0)
    water_table_depth_cm: float = Field(default=120.0, ge=30.0, le=300.0)
    nozzle_drift_class: str = Field(default="standard")


class NozzleDriftOption(BaseModel):
    nozzle_class: str
    label: str
    reduction_pct: float
    drift_pct: float


class SoilPhSweepPoint(BaseModel):
    soil_ph: float
    log_koc: float
    gus_score: float
    gus_class: str
    retardation_factor: float
    parent_max_depth_cm: float


class SoilDepthPoint(BaseModel):
    depth_cm: int
    parent_residue_pct: float
    tfa_degradate_pct: float


class SoilLeachingResponse(BaseModel):
    canonical_smiles: str
    soil_texture: str
    soil_ph: float
    rainfall_regime: str
    buffer_width_m: float
    water_table_depth_cm: float
    soil_dt50_days: float
    log_koc_at_ph: float
    gus_score: float
    gus_class: str
    persistence_class: str
    retardation_factor: float
    parent_max_depth_cm: float
    groundwater_reach_pct: float
    tfa_warning: bool
    tfa_max_depth_cm: float
    tfa_groundwater_reach_pct: float
    runoff_edge_of_field_pct: float
    recommended_min_buffer_m: float
    risk_tier: str
    verdict: str
    verdict_label: str
    depth_profile: List[SoilDepthPoint] = Field(default_factory=list)
    nozzle_drift_class: str = "standard"
    nozzle_drift_reduction_pct: float = 0.0
    baseline_drift_pct: float = 0.0
    mitigated_drift_pct: float = 0.0
    nozzle_comparison: List[NozzleDriftOption] = Field(default_factory=list)
    ph_sensitivity_sweep: List[SoilPhSweepPoint] = Field(default_factory=list)
    ph_sensitivity_delta_gus: float = 0.0
    ionizable_ph_warning: bool = False
    warnings: List[str] = Field(default_factory=list)
    layperson_summary: str
    chemist_summary: str


class PharmaTranslationRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    ic50_nm: float = Field(50.0, gt=0.0, le=50000.0)
    target_organ: str = "plasma"  # "plasma" | "brain" | "liver" | "lung"
    regimen: str = "qd"  # "qd" | "bid"
    route: str = "oral"  # "oral" | "sc_depot" | "im_depot" | "iv_bolus"
    target_occupancy_pct: float = Field(80.0, ge=25.0, le=95.0)
    herg_ic50_um: Optional[float] = Field(None, gt=0.0, le=1000.0)
    rat_noael_mg_kg: float = Field(30.0, gt=0.0, le=1000.0)
    safety_factor: float = Field(10.0, ge=1.0, le=100.0)
    use_admet_priors: bool = True
    fup: Optional[float] = Field(None, ge=0.001, le=1.0)
    cl_int_ul_min_mg: Optional[float] = Field(None, ge=0.05, le=2000.0)
    fa: Optional[float] = Field(None, ge=0.01, le=1.0)


class PharmaPopulationsRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"  # "oral" | "iv_bolus" | "iv_infusion" | "sc_depot" | "im_depot"
    regimen: str = "single"  # "single" | "qd" | "bid"
    sim_hours: float = Field(24.0, gt=1.0, le=240.0)
    cohort_size: int = Field(100, ge=25, le=250)
    mec_ng_ml: Optional[float] = Field(None, ge=0.0)
    mtc_ng_ml: Optional[float] = Field(None, ge=0.0)
    use_admet_priors: bool = True
    fup: Optional[float] = Field(None, ge=0.001, le=1.0)
    cl_int_ul_min_mg: Optional[float] = Field(None, ge=0.05, le=2000.0)


class GisSiteInput(BaseModel):
    site_id: Optional[str] = None
    name: Optional[str] = None
    region: Optional[str] = None
    crop_system: Optional[str] = None
    lat: float = Field(..., ge=-85.0, le=85.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    water_table_cm: Optional[float] = Field(None, ge=30.0, le=300.0)
    soil_ph: Optional[float] = Field(None, ge=4.0, le=8.8)
    f_oc: Optional[float] = Field(None, ge=0.002, le=0.18)


class GisBenchmarkSitePreset(BaseModel):
    site_id: str
    name: str
    region: str
    crop_system: str
    lat: float
    lon: float
    soil_texture_label: str
    sand_pct: float
    silt_pct: float
    clay_pct: float
    f_oc: float
    soil_ph: float
    rho_b: float
    rain_30d_mm: float
    max_daily_rain_mm: float
    soil_temp_c: float
    slope_pct: float
    elevation_m: float
    water_table_cm: float
    spray_window_status: str
    spray_window_note: str
    next_48h_rain_mm: float
    next_48h_max_wind_kmh: float
    agronomic_note: str = ""


class GisFieldSiteResult(BaseModel):
    site_id: str
    name: str
    region: str
    crop_system: str
    is_benchmark: bool = False
    lat: float
    lon: float
    data_source: str
    soil_texture_label: str
    sand_pct: float
    silt_pct: float
    clay_pct: float
    f_oc: float
    soil_ph: float
    rho_b: float
    rain_30d_mm: float
    max_daily_rain_mm: float
    soil_temp_c: float
    slope_pct: float
    elevation_m: float
    water_table_cm: float
    spray_window_status: str
    spray_window_note: str
    next_48h_rain_mm: float
    next_48h_max_wind_kmh: float
    agronomic_note: str = ""
    dt50_20c_days: float
    dt50_site_days: float
    persistence_class: str
    carryover_risk: str
    log_koc_at_ph: float
    retardation_factor: float
    gus_score: float
    gus_class: str
    parent_max_depth_cm: float
    groundwater_reach_pct: float
    tfa_warning: bool
    tfa_max_depth_cm: float
    tfa_groundwater_reach_pct: float
    runoff_edge_of_field_pct: float
    recommended_min_buffer_m: float
    risk_tier: str
    verdict: str
    verdict_label: str
    warnings: List[str] = Field(default_factory=list)
    layperson_summary: str
    chemist_summary: str


class GisFieldTrialRequest(BaseModel):
    smiles: str
    buffer_width_m: float = Field(5.0, ge=0.0, le=30.0)
    include_benchmarks: bool = True
    use_live_gis: bool = False
    sites: List[GisSiteInput] = Field(default_factory=list)


class GisFieldTrialResponse(BaseModel):
    canonical_smiles: str
    dt50_20c_days: float
    buffer_width_m: float
    use_live_gis: bool
    total_sites: int
    go_count: int
    caution_count: int
    stop_count: int
    best_site_name: str
    worst_site_name: str
    layperson_summary: str
    chemist_summary: str
    sites: List[GisFieldSiteResult] = Field(default_factory=list)


class GisSiteProbeRequest(BaseModel):
    smiles: str
    lat: float = Field(..., ge=-85.0, le=85.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    site_id: Optional[str] = None
    name: Optional[str] = None
    region: Optional[str] = None
    crop_system: Optional[str] = None
    buffer_width_m: float = Field(5.0, ge=0.0, le=30.0)
    water_table_cm: Optional[float] = Field(None, ge=30.0, le=300.0)
    use_live_gis: bool = True
