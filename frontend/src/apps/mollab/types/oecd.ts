// ---- OECD QSAR Toolbox Local WebAPI Integration ----

export interface OecdSimulatorItem {
  guid: string;
  caption: string;
  is_observed: boolean;
  product_name: string;
}

export interface OecdWorkflowItem {
  guid: string;
  caption: string;
  endpoint?: string | null;
  rigid_path?: string | null;
}

export interface OecdCatalogOptionItem {
  guid: string;
  caption: string;
  extra: string;
}

export interface OecdToolboxStatusResponse {
  installed: boolean;
  binary_path: string;
  base_url: string;
  reachable: boolean;
  managed_running: boolean;
  pid?: number | null;
  toolbox_version: string;
  webapi_version: string;
  profiler_count: number;
  simulator_count: number;
  workflow_count: number;
  calculator_count: number;
  simulators: OecdSimulatorItem[];
  workflows: OecdWorkflowItem[];
  profilers: OecdCatalogOptionItem[];
  databases: OecdCatalogOptionItem[];
  message: string;
  error: string;
}

export interface OecdFallbackSummary {
  cramer_class: string;
  ttc_ug_kg_day: number;
  verhaar_class: string;
  rationale: string[];
}

export interface OecdProfilerFinding {
  profiler_guid: string;
  profiler_name: string;
  profiler_type: string;
  domain: "genotox_carc" | "ecotox_aquatic" | "cramer_ttc" | "reactivity_sens" | "endocrine_dart" | "other" | string;
  categories: string[];
  is_alert: boolean;
}

export interface OecdMetaboliteItem {
  simulator: string;
  smiles: string;
  inchikey: string;
  mw: number;
  clogp: number;
  alert_count: number;
  top_alert: string;
}

export interface OecdExperimentalRecord {
  database: string;
  endpoint: string;
  position: string;
  section?: string;
  value: string;
  unit: string;
  species: string;
  duration?: string;
  effect?: string;
  guideline?: string;
  klimisch?: string;
  glp?: string;
  purpose_flag?: string;
  study_result_type?: string;
  data_origin?: string;
  year?: string;
  reference?: string;
  iuclid_id?: string;
}

export interface OecdCalculatorValue {
  calculator: string;
  value: string;
  units: string;
}

export interface OecdAssessResponse {
  canonical_smiles: string;
  name: string;
  inchikey: string;
  source: "live_webapi" | "offline_fallback" | string;
  toolbox_online: boolean;
  toolbox_version: string;
  cached: boolean;
  chem_id?: string | null;
  cas?: string | null;
  ec_number?: string | null;
  registered_names: string[];
  open_fallback: OecdFallbackSummary;
  headline: Record<string, string>;
  total_profilers: number;
  active_alert_count: number;
  profilers: OecdProfilerFinding[];
  metabolites: OecdMetaboliteItem[];
  experimental_data: OecdExperimentalRecord[];
  experimental_total_count?: number;
  experimental_databases?: Record<string, number>;
  calculators: OecdCalculatorValue[];
  notes: string[];
}

export interface OecdWorkflowRunResponse {
  canonical_smiles: string;
  chem_id: string;
  workflow_guid: string;
  result: unknown;
  report_pdf_url: string;
}

export interface OecdDegradateGenotoxRow {
  name: string;
  canonical_smiles: string;
  pathway: string;
  cramer_class: string;
  ttc_ug_kg_day: number;
  dna_alerts: string;
  ames_alerts: string;
  s9_metabolite_alerts: string;
  genotox_verdict: "Genotox Alert" | "No Alert Found" | string;
  eu_gw_relevance: string;
}

export interface OecdDegradateGenotoxResponse {
  parent_name: string;
  canonical_parent_smiles: string;
  source: "live_webapi" | "offline_fallback" | string;
  toolbox_online: boolean;
  toolbox_version: string;
  total_screened: number;
  alert_count: number;
  rows: OecdDegradateGenotoxRow[];
  notes: string[];
}

export interface OecdGroupedAnalogItem {
  chem_id: string;
  name: string;
  cas?: string | null;
  ec_number?: string | null;
  canonical_smiles: string;
  tanimoto: number;
  mw: number;
  clogp: number;
  svg: string;
}

export interface OecdGroupingResponse {
  canonical_smiles: string;
  chem_id: string;
  toolbox_version: string;
  profiler_guid: string;
  profiler_name: string;
  target_categories: string[];
  databases_used: string[];
  total_category_members: number;
  analogs: OecdGroupedAnalogItem[];
}

export interface OecdQsarModelItem {
  guid: string;
  caption: string;
  position: string;
  donator: string;
}

export interface OecdQsarListResponse {
  models: OecdQsarModelItem[];
}

export interface OecdQsarApplyResponse {
  canonical_smiles: string;
  chem_id: string;
  qsar_guid: string;
  prediction: unknown;
  domain_status: string;
  qprf_pdf_url: string;
  qmrf_pdf_url: string;
}

// ── IUCLID 6 (.i6z) Dossier Ingestion & Unified Experimental Evidence ────────

export interface IuclidStudyRecord {
  id: number;
  dossier_id: number;
  dossier_filename: string;
  is_sample: boolean;
  substance_name: string;
  cas: string;
  canonical_smiles: string;
  inchikey: string;
  oht_template: string;
  section: string;
  endpoint: string;
  qualifier: string;
  numeric_value?: number | null;
  value_text: string;
  unit: string;
  species: string;
  duration: string;
  guideline: string;
  klimisch_score?: number | null;
  klimisch_label: string;
  glp_compliant: string;
  purpose_flag: string;
  study_result_type: string;
  data_origin: "experimental_iuclid" | "in_silico_iuclid_qsar" | string;
  reference_year: string;
  notes: string;
  created_at: string;
}

export interface IuclidDossierSummary {
  id: number;
  filename: string;
  dossier_uuid: string;
  substance_name: string;
  cas: string;
  ec_number: string;
  iupac_name: string;
  canonical_smiles: string;
  inchikey: string;
  study_count: number;
  experimental_count: number;
  in_silico_count: number;
  is_sample: boolean;
  imported_at: string;
}

export interface IuclidImportResponse {
  dossier: IuclidDossierSummary;
  studies: IuclidStudyRecord[];
  notes: string[];
}

export interface ExperimentalEvidenceRecord {
  source_kind: "iuclid" | "oecd" | "wetlab" | string;
  source_label: string;
  is_experimental: boolean;
  evidence_badge: string;
  section: string;
  endpoint: string;
  value: string;
  unit: string;
  species: string;
  duration: string;
  guideline: string;
  klimisch: string;
  glp: string;
  purpose_flag: string;
  year: string;
  reference: string;
  iuclid_id: string;
}

export interface PredictedVsMeasuredItem {
  property: string;
  predicted_value: string;
  predicted_source: string;
  measured_value: string;
  measured_source: string;
  evidence_badge: string;
  klimisch: string;
}

export interface CompoundExperimentalEvidenceResponse {
  canonical_smiles: string;
  inchikey: string;
  cas?: string | null;
  experimental_count: number;
  in_silico_dossier_count: number;
  iuclid_count: number;
  oecd_experimental_count: number;
  oecd_total_corpus_count: number;
  wetlab_count: number;
  records: ExperimentalEvidenceRecord[];
  predicted_vs_measured: PredictedVsMeasuredItem[];
}

export interface ExperimentalQsarRow {
  name: string;
  canonical_smiles: string;
  value: number;
  unit: string;
  source_badge: string;
  klimisch: string;
  endpoint: string;
}

export interface ExperimentalQsarExtractResponse {
  endpoint_key: string;
  endpoint_label: string;
  units: string;
  row_count: number;
  iuclid_rows: number;
  oecd_rows: number;
  wetlab_rows: number;
  labeled_text: string;
  rows: ExperimentalQsarRow[];
}

export type AgentLlmProviderChoice = "auto" | "gemini" | "local_openai";

export type NotebookStatus =
  | "draft"
  | "active_hypothesis"
  | "validated"
  | "refuted"
  | "decision";

export interface NotebookMoleculeAttachment {
  smiles: string;
  name?: string;
  role?: "Lead" | "Parent" | "Analog" | "Reference" | string;
  canonical_smiles?: string;
  svg?: string;
  formula?: string;
  mw?: number | null;
  clogp?: number | null;
  tpsa?: number | null;
  qed?: number | null;
}

export interface NotebookMetricItem {
  label: string;
  value: string;
  tone?: "emerald" | "amber" | "rose" | "cyan" | "slate" | string;
}

export interface NotebookEntryRecord {
  id: number;
  project_id?: number | null;
  title: string;
  category: "agent_answer" | "lab_note" | "hypothesis" | string;
  status: NotebookStatus | string;
  prompt: string;
  content: string;
  active_smiles: string;
  active_name: string;
  model: string;
  tags: string[];
  molecules: NotebookMoleculeAttachment[];
  metrics: NotebookMetricItem[];
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface PocketSphereItem {
  x: number;
  y: number;
  z: number;
  r: number;
  apolar: boolean;
}

export interface DetectedPocketItem {
  rank: number;
  pocket_id: string;
  color: string;
  center: number[];
  radius_a: number;
  volume_a3: number;
  alpha_sphere_count: number;
  hydrophobicity_pct: number;
  enclosure_score: number;
  druggability_score: number;
  druggability_tier: "High" | "Moderate" | "Low" | string;
  site_classification: string;
  overlaps_native_ligand: boolean;
  metal_present?: string | null;
  lining_residues: string[];
  tsr_hotspots: string[];
  avoids_known_tsr: boolean;
  spheres: PocketSphereItem[];
}

export interface PocketDetectResponse {
  pdb_id: string;
  target_name: string;
  receptor_pdb: string;
  native_ligand_pdb?: string | null;
  pockets: DetectedPocketItem[];
  plain_summary: string;
  chemist_summary: string;
  runtime_ms: number;
}

export interface PharmacophoreFeatureItem {
  id: string;
  family: string;
  label: string;
  color: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  atom_indices: number[];
  enabled: boolean;
}

export interface PharmacophoreExtractResponse {
  name: string;
  smiles: string;
  svg: string;
  molblock: string;
  source: string;
  features: PharmacophoreFeatureItem[];
  feature_counts: Record<string, number>;
  plain_summary: string;
  chemist_summary: string;
  runtime_ms: number;
}

export interface PharmacophoreHitItem {
  name: string;
  smiles: string;
  svg: string;
  aligned_molblock: string;
  matched_count: number;
  total_features: number;
  match_pct: number;
  rmsd_angstrom: number;
  pharmacophore_score: number;
  tanimoto_2d: number;
  scaffold_hop_index: number;
  is_scaffold_hop: boolean;
  matched_families: string[];
  mw: number;
  clogp: number;
  tpsa: number;
}

export interface PharmacophoreScreenResponse {
  query_smiles: string;
  pool_source: string;
  evaluated_count: number;
  scaffold_hop_count: number;
  hits: PharmacophoreHitItem[];
  plain_summary: string;
  chemist_summary: string;
  runtime_ms: number;
}

export interface MdEngineStatusResponse {
  available: boolean;
  openmm_version?: string | null;
  active_platform?: string | null;
  available_platforms: string[];
  device_name?: string | null;
  note: string;
}

export interface PoseStabilityFrameMetric {
  frame: number;
  time_ps: number;
  ligand_rmsd_a: number;
  potential_kcal_mol: number;
  active_contacts: number;
  min_metal_dist_a?: number | null;
}

export interface PoseStabilityContactOccupancy {
  residue: string;
  contact_type: string;
  occupancy_pct: number;
  mean_distance_a: number;
  is_tsr_site: boolean;
  frame_hits?: string[];
}

export interface PoseStabilityResponse {
  pdb_id: string;
  target_name: string;
  canonical_smiles: string;
  ligand_name: string;
  mutation?: string | null;
  platform: string;
  device_name: string;
  duration_ps: number;
  temperature_k: number;
  n_frames: number;
  pocket_atom_count: number;
  mean_rmsd_a: number;
  max_rmsd_a: number;
  final_rmsd_a: number;
  settle_shift_a?: number;
  thermal_fluctuation_a?: number;
  stability_score: number;
  verdict: string;
  receptor_snapshot_pdb: string;
  initial_pose_molblock: string;
  trajectory_molblocks: string[];
  frames: PoseStabilityFrameMetric[];
  contact_occupancy: PoseStabilityContactOccupancy[];
  plain_summary: string;
  chemist_summary: string;
  runtime_ms: number;
}

export interface QuantumAtomItem {
  idx: number;
  symbol: string;
  is_heavy: boolean;
  x: number;
  y: number;
  z: number;
  partial_charge: number;
  f_minus: number;
  f_plus: number;
  f_zero: number;
  role_tag: string;
}

export interface QuantumProfileResponse {
  canonical_smiles: string;
  name: string;
  solvent: string;
  net_charge: number;
  engine: string;
  engine_label: string;
  homo_ev: number;
  lumo_ev: number;
  gap_ev: number;
  dipole_debye: number;
  dipole_vector: number[];
  total_energy_eh: number;
  solvation_kcal_mol?: number | null;
  min_charge_e: number;
  max_charge_e: number;
  photostability_band: string;
  photostability_note: string;
  molblock_3d: string;
  reactivity_svg: string;
  atoms: QuantumAtomItem[];
  plain_summary: string;
  chemist_summary: string;
  runtime_ms: number;
}

export interface PublicHarvestPresetItem {
  id: string;
  label: string;
  category: "agro" | "pharma" | "diversity" | string;
  description: string;
  source_hint: string;
  default_limit: number;
  tags: string[];
}

export interface PublicHarvestPresetsResponse {
  presets: PublicHarvestPresetItem[];
}

export interface PublicHarvestItem {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  source: string;
  external_id: string;
  max_phase?: number | null;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  svg: string;
  already_in_library: boolean;
}

export interface PublicHarvestResponse {
  label: string;
  source_summary: string;
  query_used: string;
  preset_id?: string | null;
  offset: number;
  next_offset: number;
  total_returned: number;
  cached: boolean;
  warnings: string[];
  items: PublicHarvestItem[];
}

export interface PublicHarvestImportResponse {
  project_id?: number | null;
  project_name?: string | null;
  compounds_saved: number;
  compounds_skipped: number;
  dataset_id?: number | null;
  dataset_name?: string | null;
  saved_compounds: { id: number; name: string; canonical_smiles: string }[];
}

export interface StarterDeckItem {
  name: string;
  canonical_smiles: string;
  source: string;
  source_label: string;
  tag: string;
  subtitle: string;
  mw?: number | null;
  clogp?: number | null;
  svg: string;
}

export interface StarterDeckResponse {
  total_available: number;
  pool_counts: Record<string, number>;
  source: string;
  query: string;
  randomized: boolean;
  items: StarterDeckItem[];
}

export interface OpsinStatusBlock {
  ready: boolean;
  local_ready: boolean;
  java_available: boolean;
  py2opsin_installed: boolean;
  mode: string;
  setup_command: string;
}

export interface StructureOcrStatusResponse {
  opsin: OpsinStatusBlock;
  molscribe_installed: boolean;
  molscribe_python?: string | null;
  checkpoint_cached: boolean;
  checkpoint_path?: string | null;
  cuda_available: boolean;
  gemini_vision_available: boolean;
  ready: boolean;
  mode: string;
  setup_command: string;
}

export interface StructureOcrCandidate {
  name: string;
  smiles: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  svg: string;
  confidence: number;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  notes: string;
  resolution_method: string;
}

export interface StructureOcrResponse {
  engine_used: string;
  device: string;
  cached: boolean;
  runtime_ms?: number | null;
  warnings: string[];
  structures: StructureOcrCandidate[];
}

export interface IrBand {
  id: string;
  band_name: string;
  wavenumber_cm1: number;
  intensity: number;
  width_cm1: number;
  vibration_type: string;
  strength: string;
  match_count: number;
  atom_indices: number[];
  plain_english: string;
  chemist_detail: string;
}

export interface IrCurvePoint {
  wavenumber: number;
  absorbance: number;
  transmittance: number;
}

export interface MsAdductItem {
  label: string;
  mz: number;
  note: string;
}

export interface MsIsotopePeak {
  offset: number;
  label: string;
  mz: number;
  relative_intensity: number;
}

export interface MsFragmentPeak {
  mz: number;
  relative_intensity: number;
  formula_loss: string;
  fragment_label: string;
  atom_indices: number[];
  plain_english: string;
  chemist_detail: string;
}

export interface NmrProtonSignal {
  ppm: number;
  integration_h: number;
  multiplicity: string;
  multiplicity_label: string;
  j_hz: number;
  environment: string;
  atom_indices: number[];
  plain_english: string;
  chemist_detail: string;
}

export interface NmrCarbonSignal {
  ppm: number;
  carbon_type: string;
  count: number;
  environment: string;
  atom_indices: number[];
  plain_english: string;
  chemist_detail: string;
}

export interface AnalyticalBundleResponse {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  exact_mass: number;
  molecular_weight: number;
  ihd_unsaturation: number;
  heavy_atom_count: number;
  element_counts: Record<string, number>;
  svg: string;
  ir: {
    bands: IrBand[];
    curve: IrCurvePoint[];
    engine: string;
  };
  ms: {
    exact_mass: number;
    nominal_mass: number;
    adducts: {
      pos: MsAdductItem[];
      neg: MsAdductItem[];
    };
    isotope_envelope: MsIsotopePeak[];
    fragments: MsFragmentPeak[];
    diagnostic_callouts: string[];
  };
  nmr: {
    proton_signals: NmrProtonSignal[];
    proton_curve: { ppm: number; intensity: number }[];
    carbon_signals: NmrCarbonSignal[];
    unique_proton_signals: number;
    unique_carbon_signals: number;
  };
}

export interface QuantumIrMode {
  mode_index: number;
  raw_cm1: number;
  scaled_cm1: number;
  intensity_km_mol: number;
  relative_intensity: number;
  reduced_mass: number;
  dominant_atom_indices: number[];
  vectors: number[][];
  label: string;
  plain_english: string;
  chemist_detail: string;
}

export interface QuantumIrResponse {
  canonical_smiles: string;
  engine_label: string;
  harmonic_scale_factor: number;
  optimized_xyz: string;
  mode_count: number;
  modes: QuantumIrMode[];
  curve: IrCurvePoint[];
  runtime_ms: number;
  cached: boolean;
}

export interface InstrumentTracePoint {
  x: number;
  y: number;
  y_raw: number;
  baseline: number;
  y_norm: number;
}

export interface InstrumentPeakItem {
  peak_index: number;
  position: number;
  height: number;
  rel_height_pct: number;
  area: number;
  area_pct: number;
  width_half: number;
  theoretical_plates?: number | null;
  resolution_prev?: number | null;
}

export interface InstrumentOverlayComparison {
  target_name: string;
  canonical_smiles: string;
  modality: string;
  cosine_similarity_pct: number;
  overlay_curve: { x: number; predicted_y: number }[];
  summary: string;
}

export interface InstrumentAnalysisResponse {
  title: string;
  format: string;
  modality: string;
  x_label: string;
  y_label: string;
  point_count: number;
  peak_count: number;
  baseline_corrected: boolean;
  trace: InstrumentTracePoint[];
  peaks: InstrumentPeakItem[];
  comparison?: InstrumentOverlayComparison | null;
  meta: Record<string, unknown>;
}

export interface SpectraPresetItem {
  name: string;
  smiles: string;
  tag: string;
  highlight: string;
}

export interface SampleInstrumentDatasetMeta {
  id: string;
  label: string;
  modality: string;
  compare_smiles: string;
  description: string;
}

export interface SpectraPresetsResponse {
  presets: SpectraPresetItem[];
  sample_datasets: SampleInstrumentDatasetMeta[];
}

export interface MysteryChoiceItem {
  name: string;
  smiles: string;
  svg: string;
}

export interface MysteryPuzzleItem {
  id: string;
  title: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced" | string;
  hints: string[];
  choices: MysteryChoiceItem[];
  clues: {
    formula: string;
    exact_mass: number;
    nominal_mass: number;
    ihd_unsaturation: number;
    ir: AnalyticalBundleResponse["ir"];
    ms: {
      isotope_envelope: MsIsotopePeak[];
      fragments: MsFragmentPeak[];
      diagnostic_callouts: string[];
    };
    nmr: AnalyticalBundleResponse["nmr"];
  };
}

export interface MysteryCheckResponse {
  puzzle_id: string;
  correct: boolean;
  message: string;
  similarity_pct?: number;
  formula_match?: boolean;
  guess_formula?: string;
  guess_smiles?: string;
  feedback_hint?: string;
  reveal_name: string;
  reveal_smiles: string;
  reveal_svg: string;
  explanation_plain: string;
  explanation_chemist: string;
}

export interface BenchTitrationSite {
  atom_idx: number;
  symbol: string;
  kind: "acid" | "base";
  label: string;
  pka: number;
  overridden?: boolean;
}

export interface BenchTitrationSpecies {
  index: number;
  key: string;
  label: string;
  charge: number;
  is_zwitterion: boolean;
  canonical_smiles: string;
  formula: string;
  svg: string;
  fraction_at_target_pct: number;
  is_dominant_at_target: boolean;
}

export interface BenchTitrationResponse {
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  clogp: number;
  esol_s0_mg_ml: number;
  target_ph: number;
  target_summary: {
    dominant_index: number;
    dominant_label: string;
    dominant_pct: number;
    net_charge: number;
    logd: number;
    sol_factor: number;
    sol_mg_ml: number;
  };
  isoelectric_pi: number | null;
  sites: BenchTitrationSite[];
  species: BenchTitrationSpecies[];
  curve: Record<string, number>[];
  compartments: {
    id: string;
    label: string;
    ph: number;
    dominant_label: string;
    dominant_pct: number;
    net_charge: number;
  }[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchCalibrationResponse {
  weighting: string;
  conc_unit: string;
  signal_unit: string;
  n_points: number;
  slope: number;
  slope_se: number;
  intercept: number;
  intercept_se: number;
  r_squared: number;
  adj_r_squared: number;
  s_yx: number;
  sigma_source: string;
  lod: number;
  loq: number;
  uloq: number;
  points: {
    label: string;
    conc: number;
    signal: number;
    y_fit: number;
    residual: number;
    recovery_pct: number | null;
  }[];
  curve_points: {
    x: number;
    y_fit: number;
    ci_low: number;
    ci_high: number;
  }[];
  unknowns: {
    sample: string;
    signal: number;
    calc_conc: number;
    ci_95: number;
    status: string;
  }[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchKineticsResponse {
  model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
  x_unit: string;
  y_unit: string;
  n_points: number;
  r_squared: number;
  rmse: number;
  params: Record<string, number | null>;
  secondary_label: string;
  points: Record<string, number>[];
  curve_points: Record<string, number>[];
  lineweaver_burk?: { inv_s: number; inv_v: number; fit_inv_v: number }[];
  warnings: string[];
  library_writeback: { ic50_nm?: number | null; pic50?: number | null; hill_slope?: number; km_um?: number; vmax?: number } | null;
  plain_english: string;
  chemist_detail: string;
}

export interface BenchStockRecipeResponse {
  mode: "stock";
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  exact_mw: number | null;
  effective_mw: number;
  purity_pct: number;
  salt_factor: number;
  target_conc: number;
  conc_unit: string;
  target_volume: number;
  volume_unit: string;
  stock_solvent: string;
  moles_mmol: number;
  mass_mg: number;
  mass_g: number;
  top_dmso_pct: number;
  serial_dilutions: {
    step: number;
    label: string;
    conc_um: number;
    source: string;
    final_well_ul: number;
  }[];
  warnings: string[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchBufferSystem {
  id: string;
  name: string;
  pka: number;
  recommended_range: number[];
  acid_name: string;
  acid_mw: number;
  base_name: string;
  base_mw: number;
  notes: string;
}

export interface BenchBufferRecipeResponse {
  mode: "buffer";
  buffer: BenchBufferSystem;
  target_ph: number;
  molarity_mm: number;
  volume_ml: number;
  ratio_base_to_acid: number;
  frac_acid_pct: number;
  frac_base_pct: number;
  acid_grams: number;
  acid_mg: number;
  base_grams: number;
  base_mg: number;
  buffer_capacity_mm: number;
  in_optimal_range: boolean;
  warning: string;
  plain_english: string;
  chemist_detail: string;
}

export interface BenchPresetsResponse {
  titration: { id: string; name: string; smiles: string; note: string; default_pka_overrides?: number[] }[];
  calibration: {
    id: string;
    name: string;
    conc_unit: string;
    signal_unit: string;
    weighting: "none" | "1/x" | "1/x2";
    unknown_signals: number[];
    csv_text: string;
  }[];
  kinetics: {
    id: string;
    name: string;
    model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
    x_unit: string;
    y_unit: string;
    compound_hint: string;
    csv_text: string;
  }[];
  buffers: BenchBufferSystem[];
}

export interface StereochemCenter {
  atom_idx: number;
  atom_label: string;
  cip_label: string;
  priority_order: string;
  plain_english: string;
  chemist_detail: string;
}

export interface StereochemDoubleBond {
  begin_idx: number;
  end_idx: number;
  stereo: string;
  label: string;
}

export interface StereochemBlock {
  classification: string;
  superimposable: boolean;
  mirror_rmsd_a: number;
  chiral_atom_indices: number[];
  chiral_centers: StereochemCenter[];
  double_bonds: StereochemDoubleBond[];
  original_molblock: string;
  mirror_molblock: string;
  aligned_mirror_molblock: string;
  plain_summary: string;
  chemist_summary: string;
}

export interface RotatableBondItem {
  bond_id: string;
  label: string;
  dihedral_atoms: number[];
  highlight_atoms: number[];
  current_angle_deg: number;
  is_biaryl: boolean;
}

export interface UvVisData {
  lambda_max_nm: number;
  secondary_nm?: number | null;
  perceived_color_name: string;
  perceived_hex: string;
  absorbed_band_name: string;
  is_colored: boolean;
  chromophore_motif: string;
  pi_atom_count: number;
  conjugated_pi_bonds: number;
  auxochrome_count: number;
  chromophore_atom_indices: number[];
  curve: { nm: number; absorbance: number }[];
  plain_english: string;
  chemist_detail: string;
}

export interface PhysOrgOverviewResponse {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  heavy_atom_count: number;
  svg: string;
  stereochemistry: StereochemBlock;
  rotatable_bonds: RotatableBondItem[];
  uvvis: UvVisData;
}

export interface QuantumOrbitalCube {
  id: string;
  label: string;
  energy_ev: number;
  occupancy: number;
  default_isoval: number;
  cube_data: string;
  plain_english: string;
  chemist_detail: string;
}

export interface QuantumOrbitalsResponse {
  canonical_smiles: string;
  engine_label: string;
  homo_ev: number;
  lumo_ev: number;
  gap_ev: number;
  molblock_3d: string;
  energy_ladder: {
    tag: string;
    energy_ev: number;
    occupancy: number;
    occupied: boolean;
  }[];
  orbitals: QuantumOrbitalCube[];
  runtime_ms: number;
  cached: boolean;
}

export interface TorsionScanPoint {
  angle_deg: number;
  rel_energy_kcal: number;
  molblock: string;
}

export interface TorsionScanResponse {
  canonical_smiles: string;
  dihedral_atoms: number[];
  bond_label: string;
  engine_label: string;
  barrier_kcal_mol: number;
  min_angle_deg: number;
  max_angle_deg: number;
  barrier_class: string;
  plain_summary: string;
  chemist_summary: string;
  points: TorsionScanPoint[];
  runtime_ms: number;
  cached: boolean;
}

export interface PhysOrgPresetItem {
  name: string;
  smiles: string;
  tag: string;
  highlight: string;
}

export interface FunctionalGroupItem {
  group_name: string;
  ifg_smiles: string;
  electronic_role: string;
  pka_note: string;
  atom_indices: number[];
  plain_english: string;
  chemist_detail: string;
}

export interface FunctionalGroupsResponse {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  svg: string;
  ifg_count: number;
  groups: FunctionalGroupItem[];
  primary_roles: string[];
  protecting_group_warnings: string[];
}

export interface ReactionProductItem {
  canonical_smiles: string;
  formula: string;
  mw: number;
  heavy_atoms: number;
  svg: string;
}

export interface ReactionMatchItem {
  reaction_id: string;
  name: string;
  category: string;
  arity: number;
  conditions: string;
  atom_economy_pct: number;
  green_grade: string;
  byproduct_label: string;
  selectivity_warning?: string | null;
  products: ReactionProductItem[];
  plain_english: string;
  chemist_detail: string;
}

export interface ReactionSimulateResponse {
  reactant_a: {
    name: string;
    canonical_smiles: string;
    formula: string;
    mw: number;
    svg: string;
  };
  reactant_b?: {
    name: string;
    canonical_smiles: string;
    formula: string;
    mw: number;
    svg: string;
  } | null;
  matched_count: number;
  matched_reactions: ReactionMatchItem[];
  unmatched_note?: string | null;
}

export interface FukuiMatchParticipant {
  name: string;
  canonical_smiles: string;
  homo_ev: number;
  lumo_ev: number;
  svg: string;
  hotspots: {
    atom: string;
    f_minus?: number;
    f_plus?: number;
    charge: number;
  }[];
}

export interface FukuiMatchResponse {
  engine_label: string;
  favored_direction: string;
  favored_gap_ev: number;
  reverse_gap_ev: number;
  nucleophile: FukuiMatchParticipant;
  electrophile: FukuiMatchParticipant;
  plain_summary: string;
  chemist_summary: string;
}

export interface ReactionPresetItem {
  title: string;
  category?: string;
  reactant_a: string;
  name_a: string;
  reactant_b: string;
  name_b: string;
  highlight: string;
}

export interface ReactionReagentItem {
  name: string;
  smiles: string;
  role: string;
}

export interface ReactionTemplateMeta {
  id: string;
  name: string;
  category: string;
  arity: number;
  conditions: string;
  byproduct_label: string;
  plain_english: string;
  chemist_detail: string;
  example_a?: string;
  example_name_a?: string;
  example_b?: string;
  example_name_b?: string;
}

export interface ReactionQuizItem {
  id: string;
  title: string;
  difficulty: string;
  reactant_a: { name: string; smiles: string; svg: string };
  reactant_b: { name: string; smiles: string; svg: string };
  conditions: string;
  hints: string[];
  choices: { name: string; smiles: string; svg: string }[];
}

export interface ReactionQuizCheckResponse {
  quiz_id: string;
  correct: boolean;
  message: string;
  reveal_name: string;
  reveal_smiles: string;
  reveal_svg: string;
  explanation_plain: string;
  explanation_chemist: string;
}

export interface BenchTitrationSite {
  atom_idx: number;
  symbol: string;
  kind: "acid" | "base";
  label: string;
  pka: number;
  overridden?: boolean;
}

export interface BenchTitrationSpecies {
  index: number;
  key: string;
  label: string;
  charge: number;
  is_zwitterion: boolean;
  canonical_smiles: string;
  formula: string;
  svg: string;
  fraction_at_target_pct: number;
  is_dominant_at_target: boolean;
}

export interface BenchTitrationResponse {
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  clogp: number;
  esol_s0_mg_ml: number;
  target_ph: number;
  target_summary: {
    dominant_index: number;
    dominant_label: string;
    dominant_pct: number;
    net_charge: number;
    logd: number;
    sol_factor: number;
    sol_mg_ml: number;
  };
  isoelectric_pi: number | null;
  sites: BenchTitrationSite[];
  species: BenchTitrationSpecies[];
  curve: Record<string, number>[];
  compartments: {
    id: string;
    label: string;
    ph: number;
    dominant_label: string;
    dominant_pct: number;
    net_charge: number;
  }[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchCalibrationResponse {
  weighting: string;
  conc_unit: string;
  signal_unit: string;
  n_points: number;
  slope: number;
  slope_se: number;
  intercept: number;
  intercept_se: number;
  r_squared: number;
  adj_r_squared: number;
  s_yx: number;
  sigma_source: string;
  lod: number;
  loq: number;
  uloq: number;
  points: {
    label: string;
    conc: number;
    signal: number;
    y_fit: number;
    residual: number;
    recovery_pct: number | null;
  }[];
  curve_points: {
    x: number;
    y_fit: number;
    ci_low: number;
    ci_high: number;
  }[];
  unknowns: {
    sample: string;
    signal: number;
    calc_conc: number;
    ci_95: number;
    status: string;
  }[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchKineticsResponse {
  model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
  x_unit: string;
  y_unit: string;
  n_points: number;
  r_squared: number;
  rmse: number;
  params: Record<string, number | null>;
  secondary_label: string;
  points: Record<string, number>[];
  curve_points: Record<string, number>[];
  lineweaver_burk?: { inv_s: number; inv_v: number; fit_inv_v: number }[];
  warnings: string[];
  library_writeback: { ic50_nm?: number | null; pic50?: number | null; hill_slope?: number; km_um?: number; vmax?: number } | null;
  plain_english: string;
  chemist_detail: string;
}

export interface BenchStockRecipeResponse {
  mode: "stock";
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  exact_mw: number | null;
  effective_mw: number;
  purity_pct: number;
  salt_factor: number;
  target_conc: number;
  conc_unit: string;
  target_volume: number;
  volume_unit: string;
  stock_solvent: string;
  moles_mmol: number;
  mass_mg: number;
  mass_g: number;
  top_dmso_pct: number;
  serial_dilutions: {
    step: number;
    label: string;
    conc_um: number;
    source: string;
    final_well_ul: number;
  }[];
  warnings: string[];
  plain_english: string;
  chemist_detail: string;
}

export interface BenchBufferSystem {
  id: string;
  name: string;
  pka: number;
  recommended_range: number[];
  acid_name: string;
  acid_mw: number;
  base_name: string;
  base_mw: number;
  notes: string;
}

export interface BenchBufferRecipeResponse {
  mode: "buffer";
  buffer: BenchBufferSystem;
  target_ph: number;
  molarity_mm: number;
  volume_ml: number;
  ratio_base_to_acid: number;
  frac_acid_pct: number;
  frac_base_pct: number;
  acid_grams: number;
  acid_mg: number;
  base_grams: number;
  base_mg: number;
  buffer_capacity_mm: number;
  in_optimal_range: boolean;
  warning: string;
  plain_english: string;
  chemist_detail: string;
}

export interface BenchPresetsResponse {
  titration: { id: string; name: string; smiles: string; note: string; default_pka_overrides?: number[] }[];
  calibration: {
    id: string;
    name: string;
    conc_unit: string;
    signal_unit: string;
    weighting: "none" | "1/x" | "1/x2";
    unknown_signals: number[];
    csv_text: string;
  }[];
  kinetics: {
    id: string;
    name: string;
    model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
    x_unit: string;
    y_unit: string;
    compound_hint: string;
    csv_text: string;
  }[];
  buffers: BenchBufferSystem[];
}

export interface StructureSearchRequest {
  query_smiles: string;
  mode: "substructure" | "similarity";
  source: "library" | "pubchem";
  threshold?: number;
  limit?: number;
  project_id?: number | null;
}

export interface StructureSearchHit {
  name: string;
  smiles: string;
  inchikey: string;
  formula: string;
  mw: number;
  clogp: number;
  similarity_pct: number;
  matched_atoms: number[];
  source_label: string;
  project_name: string;
  moa_group: string;
  pubchem_cid: number | null;
  svg: string;
}

export interface StructureSearchResponse {
  query_smiles: string;
  mode: string;
  source: string;
  total_searched: number;
  hit_count: number;
  cached: boolean;
  warnings: string[];
  hits: StructureSearchHit[];
}

export interface SaltCandidateRow {
  id: string;
  name: string;
  formula_ion: string;
  kind: "free" | "acid_counterion" | "base_counterion";
  counterion_pka: number | null;
  counterion_mw: number;
  delta_pka: number | null;
  verdict: "Free Form" | "Salt" | "Co-crystal / Borderline" | "Not Ionizable";
  salt_factor: number;
  solubility_boost: number;
  s_gastric_mg_ml: number;
  s_fassif_mg_ml: number;
  risk_notes: string;
}

export interface FormulationCurvePoint {
  ph: number;
  s_free_mg_ml: number;
  s_salt_mg_ml: number;
  logd: number;
  fraction_neutral: number;
}

export interface AgroAdjuvantRow {
  id: string;
  name: string;
  category: string;
  solubility_effect: string;
  penetration_gain: string;
  compatibility_score: number;
  verdict: string;
  note: string;
}

export interface FormulationRequest {
  smiles: string;
  name?: string;
  lens?: "pharma" | "agro";
  dose_mg?: number;
  salt_id?: string;
  melting_point_c?: number | null;
  spray_ph?: number;
  water_hardness_ppm?: number;
  adjuvant_id?: string;
}

export interface FormulationResponse {
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  clogp: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotb: number;
  aromatic_rings: number;
  lens: "pharma" | "agro";
  salt_id: string;
  salt_name: string;
  salt_factor: number;
  melting_point_c: number;
  melting_point_estimated: boolean;
  s0_intrinsic_mg_ml: number;
  s0_esol_mg_ml: number;
  s0_gse_mg_ml: number;
  acid_pkas: number[];
  base_pkas: number[];
  dominant_type: string;
  curve: FormulationCurvePoint[];
  salt_matrix: SaltCandidateRow[];
  pharma_bcs: {
    dose_mg: number;
    peff_cm_s_e4: number;
    high_permeability: boolean;
    d0_free: number;
    d0_salt: number;
    log10_d0_free: number;
    log10_d0_salt: number;
    s_min_gi_free_mg_ml: number;
    s_min_gi_salt_mg_ml: number;
    bcs_class_free: string;
    bcs_class_salt: string;
    gi_check: { compartment: string; ph: number; s_free_mg_ml: number; s_salt_mg_ml: number; d0_free: number; d0_salt: number }[];
    strategies: string[];
  };
  agro_tank: {
    spray_ph: number;
    water_hardness_ppm: number;
    tank_conc_mg_ml: number;
    s_spray_free_mg_ml: number;
    s_spray_salt_mg_ml: number;
    soluble_in_tank_free: boolean;
    soluble_in_tank_salt: boolean;
    hard_water_risk: "Low" | "Moderate" | "High";
    hard_water_note: string;
    recommended_formulation: string;
    formulation_rationale: string;
    adjuvant_id: string;
    adjuvants: AgroAdjuvantRow[];
  };
  decision_badge: string;
  plain_summary: string;
  chemist_summary: string;
}

// ── AlphaFold Kinome Ser/Thr Signaling Explorer ──────────────────────────────

export interface KinomeKinasePreset {
  uniprot_id: string;
  gene: string;
  name: string;
  group: string;
  family: string;
  therapeutic_area: string;
  pdb_id: string;
  ref_inhibitor_name: string;
  ref_inhibitor_smiles: string;
  note: string;
}

export interface KinomeSubstratePreset {
  uniprot_id: string;
  gene: string;
  name: string;
  biology: string;
  example_sites: string[];
  note: string;
}

export interface KinomeOrganismMeta {
  id: string;
  label: string;
  taxid: number;
  cutoffs: number[];
}

export interface KinomePresetsResponse {
  kinases: KinomeKinasePreset[];
  substrates: KinomeSubstratePreset[];
  organisms: KinomeOrganismMeta[];
  confidence_tiers: string[];
  license_notice: string;
  terms_url: string;
}

export interface KinomeKinaseRequest {
  accession: string;
  min_tier?: string;
  min_prob?: number;
  exclude_cis?: boolean;
  top_k?: number;
  force?: boolean;
}

export interface KinomeSubstrateHit {
  substrate_accession: string;
  substrate_description?: string | null;
  site_1idx: string;
  residue: string;
  pos_1idx: number;
  prob: number;
  etd10: number;
  confidence_tier: string;
  is_cis_autophosphorylation: boolean;
}

export interface KinomeKinaseResponse {
  kinase_uniprot: string;
  kinase_gene: string;
  kinase_family: string;
  kinase_group: string;
  kinase_description?: string | null;
  organism: string;
  min_tier?: string | null;
  exclude_cis: boolean;
  data_source: string;
  offline_fallback: boolean;
  cached: boolean;
  api_total_proteins: number;
  api_fetched_proteins: number;
  api_page_truncated: boolean;
  total_sites_passing: number;
  returned_sites_count: number;
  tier_cutoffs: number[];
  docking_pdb_id?: string | null;
  docking_inhibitor_name?: string | null;
  docking_inhibitor_smiles?: string | null;
  substrates: KinomeSubstrateHit[];
  warnings: string[];
  plain_summary: string;
  chemist_summary: string;
  license_notice: string;
  terms_url: string;
  runtime_ms: number;
}

export interface KinomeProteinRequest {
  accession: string;
  site?: string | null;
  min_tier?: string;
  top_k?: number;
  max_sites?: number;
  force?: boolean;
}

export interface KinomeUpstreamKinase {
  rank_1idx: number;
  kinase_uniprot: string;
  kinase_gene: string;
  kinase_family: string;
  kinase_group: string;
  prob: number;
  is_cis_autophosphorylation: boolean;
}

export interface KinomeSiteEntry {
  site_1idx: string;
  residue: string;
  pos_1idx: number;
  etd10: number;
  confidence_tier: string;
  p_top1: number;
  p_top2?: number | null;
  separation?: number | null;
  abstention_flag: boolean;
  ambiguous_flag: boolean;
  top_kinases: KinomeUpstreamKinase[];
}

export interface KinomeProteinResponse {
  uniprot_id: string;
  substrate_description?: string | null;
  organism: string;
  queried_site?: string | null;
  min_tier?: string | null;
  data_source: string;
  offline_fallback: boolean;
  cached: boolean;
  total_matching_sites: number;
  returned_sites_count: number;
  tier_cutoffs: number[];
  tier_counts: Record<string, number>;
  sites: KinomeSiteEntry[];
  warnings: string[];
  plain_summary: string;
  chemist_summary: string;
  license_notice: string;
  terms_url: string;
  runtime_ms: number;
}

