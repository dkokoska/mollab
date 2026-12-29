import type { QsarModelSummary } from "./core";

// ---- Wet-Lab Assay Feedback, Agro Plant Biokinetics & Downstream Export Packs ----

export interface AssayFeedbackRowResult {
  compound_id: number;
  name: string;
  canonical_smiles: string;
  inchikey: string;
  status: "updated" | "created" | string;
  measured_potency?: number | null;
  predicted_qsar?: number | null;
  qsar_ci_low?: number | null;
  qsar_ci_high?: number | null;
  qsar_ad_status?: string | null;
  potency_residual?: number | null;
  outside_ci90: boolean;
  measured_logs?: number | null;
  esol_logs?: number | null;
  logs_residual?: number | null;
}

export interface AssayFeedbackImportResponse {
  project_id: number;
  imported_count: number;
  updated_count: number;
  created_count: number;
  potency_rmse?: number | null;
  potency_mae?: number | null;
  logs_rmse?: number | null;
  outlier_count: number;
  retrained_qsar_model?: QsarModelSummary | null;
  rows: AssayFeedbackRowResult[];
  warnings: string[];
}

export interface PlantBiokineticsKpis {
  systemicity_class: string;
  foliar_uptake_24h_pct: number;
  rainfastness_pct: number;
  tscf: number;
  kleier_phloem_index: number;
  phloem_to_xylem_ratio: number;
  cmax_phloem_ug_g: number;
  tmax_phloem_hr: number;
  cmax_xylem_ug_g: number;
  plant_half_life_hr: number;
}

export interface PlantBiokineticsSeries {
  surface_pct: number[];
  cuticle_pct: number[];
  mesophyll_ug_g: number[];
  xylem_ug_g: number[];
  phloem_sink_ug_g: number[];
}

export interface PlantBiokineticsResponse {
  canonical_smiles: string;
  name: string;
  application_mode: string;
  rate_g_ha: number;
  adjuvant: string;
  rain_at_hr?: number | null;
  time_hr: number[];
  series: PlantBiokineticsSeries;
  kpis: PlantBiokineticsKpis;
  notes: string[];
}

export interface PlantBiokineticsOverlayItem {
  name: string;
  canonical_smiles: string;
  systemicity_class: string;
  tscf: number;
  kleier_phloem_index: number;
  foliar_uptake_24h_pct: number;
  cmax_phloem_ug_g: number;
  cmax_xylem_ug_g: number;
  phloem_sink_ug_g: number[];
  xylem_ug_g: number[];
}

export interface PlantBiokineticsOverlayResponse {
  application_mode: string;
  rate_g_ha: number;
  adjuvant: string;
  rain_at_hr?: number | null;
  time_hr: number[];
  compounds: PlantBiokineticsOverlayItem[];
  errors: string[];
}

export interface PlantTranslationBarrierItem {
  id: string;
  plain_title: string;
  chemist_title: string;
  score: number;
  retention_fraction: number;
  status: "pass" | "caution" | "bottleneck" | string;
  plain_english: string;
  chemist_detail: string;
  fix_hint: string;
}

export interface PlantTranslationWaterfallStep {
  step: string;
  short_label: string;
  remaining_pct: number;
  barrier_score?: number | null;
  status: string;
}

export interface PlantSubcellularCompartmentItem {
  id: string;
  label: string;
  plain_label: string;
  ph: number;
  enrichment_vs_apoplast: number;
  cell_mass_pct: number;
  is_target: boolean;
  is_trap_sink: boolean;
  status: string;
}

export interface PlantSubcellularPartitioningResult {
  target_compartment: string;
  target_compartment_label: string;
  target_enrichment_ratio: number;
  vacuole_sink_pct: number;
  target_mass_pct: number;
  vacuolar_trapping_alert: boolean;
  chloroplast_accumulation_bonus: boolean;
  compartments: PlantSubcellularCompartmentItem[];
  plain_english: string;
  chemist_note: string;
}

export interface PlantMetabolismSoftSpotItem {
  id: string;
  enzyme_family: string;
  name: string;
  severity: "high" | "medium" | "low" | string;
  count: number;
  k_contrib_hr: number;
  plain_english: string;
  chemist_note: string;
  fix_hint: string;
}

export interface PlantProHerbicideInfo {
  detected: boolean;
  ester_type: string;
  cleaved_acid_smiles?: string | null;
  plain_english: string;
  chemist_note: string;
}

export interface PlantMetabolismAssessmentResult {
  canonical_smiles: string;
  k_met_plant_hr: number;
  plant_half_life_hr: number;
  ntsr_risk_level: string;
  soft_spots: PlantMetabolismSoftSpotItem[];
  pro_herbicide: PlantProHerbicideInfo;
  summary_plain: string;
  summary_chemist: string;
}

export interface PlantProEsterComparisonResult {
  ester_smiles: string;
  active_acid_smiles: string;
  ester_cuticle_score: number;
  acid_cuticle_score: number;
  ester_occupancy_margin: number;
  acid_occupancy_margin: number;
  delivery_gain_fold: number;
  plain_english: string;
}

export interface PlantTranslationOccupancyMetrics {
  ic50_eff_nm: number;
  c_free_organelle_nm: number;
  occupancy_margin: number;
  fu_cell: number;
}

export interface PlantTranslationLaypersonStory {
  headline: string;
  what_happens_summary: string;
  biggest_blocker_analogy: string;
  next_step_plain: string;
}

export interface PlantTranslationRemediationItem {
  title: string;
  detail: string;
}

export interface PlantTranslationDiagnoseResponse {
  canonical_smiles: string;
  name: string;
  target_compartment: string;
  target_compartment_label: string;
  target_tissue: string;
  target_tissue_label: string;
  enzyme_ic50_nm: number;
  substrate_km_ratio: number;
  application_mode: string;
  spray_rate_g_ha: number;
  adjuvant: string;
  rain_event_hr?: number | null;
  overall_translation_score: number;
  verdict: "likely_translates" | "borderline" | "translation_bottleneck" | string;
  verdict_label: string;
  primary_bottleneck_id: string;
  primary_bottleneck_label: string;
  primary_bottleneck_plain: string;
  barriers: PlantTranslationBarrierItem[];
  waterfall_steps: PlantTranslationWaterfallStep[];
  subcellular: PlantSubcellularPartitioningResult;
  plant_metabolism: PlantMetabolismAssessmentResult;
  pro_herbicide_spray: PlantProHerbicideInfo;
  pro_ester_comparison?: PlantProEsterComparisonResult | null;
  occupancy_metrics: PlantTranslationOccupancyMetrics;
  layperson_story: PlantTranslationLaypersonStory;
  chemist_summary: string;
  remediation_actions: PlantTranslationRemediationItem[];
  lead_lab_objective: string;
}

export interface PlantTranslationBenchmarkItem {
  name: string;
  smiles: string;
  enzyme_pic50: number;
  plant_ped50: number;
  mechanism_tag: string;
  target_compartment: string;
  lesson_plain: string;
}

export interface PlantTranslationCorrelationItem {
  barrier_id: string;
  label: string;
  plain_label: string;
  pearson_r: number;
  mean_score: number;
  interpretation: string;
}

export interface PlantTranslationGapRowResult {
  name: string;
  canonical_smiles: string;
  enzyme_pic50: number;
  plant_ped50: number;
  dropoff_delta: number;
  overall_translation_score: number;
  verdict: string;
  primary_bottleneck_id: string;
  primary_bottleneck_label: string;
  primary_bottleneck_plain: string;
  clogp: number;
  plant_half_life_hr: number;
  vacuole_sink_pct: number;
  pro_herbicide_detected: boolean;
  barrier_scores: Record<string, number>;
}

export interface PlantTranslationGapResponse {
  n_compounds: number;
  target_compartment: string;
  mean_dropoff_delta: number;
  top_driver_id: string;
  top_driver_label: string;
  plain_english_finding: string;
  chemist_finding: string;
  barrier_correlations: PlantTranslationCorrelationItem[];
  rows: PlantTranslationGapRowResult[];
  errors: string[];
}

export interface CropSelectivitySpeciesMetrics {
  k_met_hr: number;
  half_life_hr: number;
  exposure_margin: number;
  cyp_relative: number;
  gst_relative: number;
  ugt_relative: number;
  half_life_unsafened_hr?: number | null;
  exposure_margin_unsafened?: number | null;
}

export interface CropSelectivityRatePoint {
  rate_multiplier: number;
  rate_g_ha: number;
  weed_control_pct: number;
  crop_injury_pct: number;
  crop_injury_unsafened_pct: number;
}

export interface CropSelectivityStory {
  headline: string;
  why_crop_survives: string;
  safener_note: string;
  recommendation_plain: string;
}

export interface CropSelectivityResponse {
  canonical_smiles: string;
  name: string;
  crop_id: string;
  crop_label: string;
  weed_id: string;
  weed_label: string;
  safener_id: string;
  safener_label: string;
  safener_matched_to_crop: boolean;
  crop_target_ic50_fold: number;
  spray_rate_g_ha: number;
  selectivity_index: number;
  selectivity_index_unsafened: number;
  weed_control_pct: number;
  crop_injury_pct: number;
  crop_injury_unsafened_pct: number;
  verdict: "commercial_window" | "narrow_window" | "unsafe_or_ineffective" | string;
  verdict_label: string;
  dominant_driver: string;
  recommended_safener_id?: string | null;
  recommended_safener_name?: string | null;
  crop_metrics: CropSelectivitySpeciesMetrics;
  weed_metrics: CropSelectivitySpeciesMetrics;
  rate_curve: CropSelectivityRatePoint[];
  layperson_story: CropSelectivityStory;
  chemist_summary: string;
}

export interface ProMaskCandidateItem {
  id: string;
  label: string;
  mask_group: string;
  smiles: string;
  mw: number;
  clogp: number;
  tpsa: number;
  overall_translation_score: number;
  cuticle_score: number;
  occupancy_margin: number;
  margin_fold_vs_parent: number;
  est_vapor_pressure_mpa: number;
  drift_risk_level: "High" | "Moderate" | "Low" | string;
  drift_plain_note: string;
  verdict_tag: string;
  plain_note: string;
  composite_rank_score: number;
}

export interface ProMaskEnumResponse {
  input_smiles: string;
  detected_handle: string;
  re_masked_from_ester: boolean;
  parent: ProMaskCandidateItem;
  candidates: ProMaskCandidateItem[];
  best_candidate?: ProMaskCandidateItem | null;
  layperson_takeaway: string;
  chemist_takeaway: string;
}

export interface FormulationComparisonItem {
  formulation_type: string;
  label: string;
  effective_delivery_pct: number;
  spray_retention_pct: number;
  cuticle_penetration_pct: number;
  hard_water_loss_pct: number;
  ph_stability_loss_pct: number;
  partner_antagonism_loss_pct: number;
  ph_issue: string;
  partner_issue: string;
}

export interface FormulationLossStageItem {
  stage: string;
  loss_pct: number;
}

export interface FormulationTankMixResponse {
  canonical_smiles: string;
  selected_formulation: string;
  recommended_formulation: string;
  recommended_adjuvant: string;
  recommended_adjuvant_delivery_pct: number;
  verdict: "go" | "caution" | "stop" | string;
  verdict_label: string;
  effective_delivery_pct: number;
  spray_retention_pct: number;
  cuticle_penetration_pct: number;
  hard_water_loss_pct: number;
  ph_stability_loss_pct: number;
  partner_antagonism_loss_pct: number;
  formulation_comparison: FormulationComparisonItem[];
  loss_breakdown: FormulationLossStageItem[];
  warnings: string[];
  recommendations: string[];
  layperson_summary: string;
  chemist_summary: string;
}

export interface ResistanceTrajectoryPoint {
  year: number;
  susceptible_pct: number;
  tsr_pct: number;
  ntsr_pct: number;
  total_resistant_pct: number;
  weed_control_pct: number;
}

export interface ResistanceStrategyComparisonItem {
  strategy: string;
  label: string;
  years_to_50pct_resistance: number;
  final_control_pct: number;
  final_resistant_pct: number;
  dominant_mode: string;
  same_moa_warning: boolean;
}

export interface ResistanceDurabilityResponse {
  canonical_smiles: string;
  detected_moa_group: string;
  strategy: string;
  partner_moa_group: string;
  metabolic_risk_score: number;
  metabolic_ntsr_multiplier: number;
  years_to_50pct_resistance: number;
  durability_gain_years: number;
  final_control_pct: number;
  dominant_failure_mode: string;
  verdict: "go" | "caution" | "stop" | string;
  verdict_label: string;
  trajectory: ResistanceTrajectoryPoint[];
  strategy_comparison: ResistanceStrategyComparisonItem[];
  warnings: string[];
  recommendations: string[];
  layperson_summary: string;
  chemist_summary: string;
}

export interface SoilDepthPoint {
  depth_cm: number;
  parent_residue_pct: number;
  tfa_degradate_pct: number;
}

export interface NozzleDriftOption {
  nozzle_class: string;
  label: string;
  reduction_pct: number;
  drift_pct: number;
}

export interface SoilPhSweepPoint {
  soil_ph: number;
  log_koc: number;
  gus_score: number;
  gus_class: string;
  retardation_factor: number;
  parent_max_depth_cm: number;
}

export interface SoilLeachingResponse {
  canonical_smiles: string;
  soil_texture: string;
  soil_ph: number;
  rainfall_regime: string;
  buffer_width_m: number;
  water_table_depth_cm: number;
  soil_dt50_days: number;
  log_koc_at_ph: number;
  gus_score: number;
  gus_class: string;
  persistence_class: string;
  retardation_factor: number;
  parent_max_depth_cm: number;
  groundwater_reach_pct: number;
  tfa_warning: boolean;
  tfa_max_depth_cm: number;
  tfa_groundwater_reach_pct: number;
  runoff_edge_of_field_pct: number;
  recommended_min_buffer_m: number;
  risk_tier: string;
  verdict: "go" | "caution" | "stop" | string;
  verdict_label: string;
  depth_profile: SoilDepthPoint[];
  nozzle_drift_class?: string;
  nozzle_drift_reduction_pct?: number;
  baseline_drift_pct?: number;
  mitigated_drift_pct?: number;
  nozzle_comparison?: NozzleDriftOption[];
  ph_sensitivity_sweep?: SoilPhSweepPoint[];
  ph_sensitivity_delta_gus?: number;
  ionizable_ph_warning?: boolean;
  warnings: string[];
  layperson_summary: string;
  chemist_summary: string;
}

export interface GisSiteInput {
  site_id?: string;
  name?: string;
  region?: string;
  crop_system?: string;
  lat: number;
  lon: number;
  water_table_cm?: number;
  soil_ph?: number;
  f_oc?: number;
}

export interface GisBenchmarkSitePreset {
  site_id: string;
  name: string;
  region: string;
  crop_system: string;
  lat: number;
  lon: number;
  soil_texture_label: string;
  sand_pct: number;
  silt_pct: number;
  clay_pct: number;
  f_oc: number;
  soil_ph: number;
  rho_b: number;
  rain_30d_mm: number;
  max_daily_rain_mm: number;
  soil_temp_c: number;
  slope_pct: number;
  elevation_m: number;
  water_table_cm: number;
  spray_window_status: string;
  spray_window_note: string;
  next_48h_rain_mm: number;
  next_48h_max_wind_kmh: number;
  agronomic_note: string;
}

export interface GisFieldSiteResult extends GisBenchmarkSitePreset {
  is_benchmark: boolean;
  data_source: string;
  dt50_20c_days: number;
  dt50_site_days: number;
  persistence_class: string;
  carryover_risk: string;
  log_koc_at_ph: number;
  retardation_factor: number;
  gus_score: number;
  gus_class: string;
  parent_max_depth_cm: number;
  groundwater_reach_pct: number;
  tfa_warning: boolean;
  tfa_max_depth_cm: number;
  tfa_groundwater_reach_pct: number;
  runoff_edge_of_field_pct: number;
  recommended_min_buffer_m: number;
  risk_tier: string;
  verdict: "go" | "caution" | "stop" | string;
  verdict_label: string;
  warnings: string[];
  layperson_summary: string;
  chemist_summary: string;
}

export interface GisFieldTrialRequest {
  smiles: string;
  buffer_width_m?: number;
  include_benchmarks?: boolean;
  use_live_gis?: boolean;
  sites?: GisSiteInput[];
}

export interface GisFieldTrialResponse {
  canonical_smiles: string;
  dt50_20c_days: number;
  buffer_width_m: number;
  use_live_gis: boolean;
  total_sites: number;
  go_count: number;
  caution_count: number;
  stop_count: number;
  best_site_name: string;
  worst_site_name: string;
  layperson_summary: string;
  chemist_summary: string;
  sites: GisFieldSiteResult[];
}

export interface GisSiteProbeRequest {
  smiles: string;
  lat: number;
  lon: number;
  site_id?: string;
  name?: string;
  region?: string;
  crop_system?: string;
  buffer_width_m?: number;
  water_table_cm?: number;
  use_live_gis?: boolean;
}

