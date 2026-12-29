// ---- Wet-Lab Assay Suite (ADME, Plate & Potency, OECD Env-Fate) ----

export interface PbpkMeasuredOverrideHandoff {
  cl_int_ul_min_mg?: number;
  fup?: number;
  fa?: number;
  sourceLabel?: string;
  seq: number;
}

export interface WetlabAssayPresetBase {
  id: string;
  name: string;
  domain: "pharma" | "agro";
  note: string;
  csv_text?: string;
}

export interface WetlabAssayPresetsResponse {
  adme: {
    microsomal: Array<WetlabAssayPresetBase & { species: string; protein_mg_ml: number; csv_text: string }>;
    permeability: Array<
      WetlabAssayPresetBase & {
        assay_format: "caco2" | "mdck_mdr1" | "pampa";
        c0_donor: number;
        c_acceptor_ab: number;
        c_donor_end_ab: number;
        c_acceptor_ba: number;
        c_donor_end_ba: number;
        area_cm2: number;
        vol_acceptor_ml: number;
        vol_donor_ml: number;
        time_sec: number;
      }
    >;
    ppb: Array<
      WetlabAssayPresetBase & {
        c_buffer: number;
        c_plasma: number;
        c_t0: number;
        dilution_factor: number;
      }
    >;
  };
  plate_potency: {
    plate_qc: Array<
      WetlabAssayPresetBase & {
        pos_ctrl_col: number;
        neg_ctrl_col: number;
        hit_threshold_pct: number;
        signal_direction: "inhibition" | "activation";
        csv_text: string;
      }
    >;
    paired_dr: Array<
      WetlabAssayPresetBase & {
        comparison_mode: "selectivity" | "resistance";
        label_a: string;
        label_b: string;
        x_unit: string;
        y_unit: string;
        csv_text: string;
      }
    >;
    enzymology: Array<
      WetlabAssayPresetBase & {
        ic50_nm: number;
        substrate_um: number;
        km_um: number;
        mechanism: "competitive" | "noncompetitive" | "uncompetitive";
        alpha: number;
        enzyme_conc_nm: number;
        csv_text: string;
      }
    >;
    dsf: Array<WetlabAssayPresetBase & { csv_text: string }>;
    synergy: Array<
      WetlabAssayPresetBase & {
        drug_a_name: string;
        drug_b_name: string;
        unit_a: string;
        unit_b: string;
        synergy_goal: "efficacy" | "safener";
        description?: string;
        csv_text: string;
      }
    >;
  };
  env_fate: {
    focus_dt50: Array<WetlabAssayPresetBase & { csv_text: string }>;
    freundlich_koc: Array<
      WetlabAssayPresetBase & { oc_pct: number; smiles?: string; csv_text: string }
    >;
    hydrolysis_ph: Array<WetlabAssayPresetBase & { csv_text: string }>;
  };
}

export interface AdmeAssayRequest {
  assay_type: "microsomal" | "permeability" | "ppb";
  csv_text?: string;
  species?: string;
  protein_mg_ml?: number;
  assay_format?: string;
  c0_donor?: number;
  c_acceptor_ab?: number;
  c_donor_end_ab?: number;
  c_acceptor_ba?: number;
  c_donor_end_ba?: number;
  area_cm2?: number;
  vol_acceptor_ml?: number;
  vol_donor_ml?: number;
  time_sec?: number;
  c_buffer?: number;
  c_plasma?: number;
  c_t0?: number;
  dilution_factor?: number;
}

export interface AdmeAssayResponse {
  assay_type: "microsomal" | "permeability" | "ppb";
  verdict: "go" | "caution" | "stop";
  decision_badge: string;
  metrics: Record<string, any>;
  obs_points?: Array<Record<string, number>>;
  curve_points?: Array<Record<string, any>>;
  plain_summary: string;
  chemist_detail: string;
  pbpk_override?: { cl_int_ul_min_mg?: number; fup?: number; fa?: number };
  library_writeback: Record<string, number>;
}

export interface PlatePotencyAssayRequest {
  assay_type: "plate_qc" | "paired_dr" | "enzymology" | "dsf" | "synergy";
  csv_text?: string;
  pos_ctrl_col?: number;
  neg_ctrl_col?: number;
  hit_threshold_pct?: number;
  signal_direction?: "inhibition" | "activation";
  comparison_mode?: "selectivity" | "resistance";
  label_a?: string;
  label_b?: string;
  x_unit?: string;
  y_unit?: string;
  ic50_nm?: number;
  substrate_um?: number;
  km_um?: number;
  mechanism?: "competitive" | "noncompetitive" | "uncompetitive";
  alpha?: number;
  enzyme_conc_nm?: number;
  drug_a_name?: string;
  drug_b_name?: string;
  unit_a?: string;
  unit_b?: string;
  synergy_goal?: "efficacy" | "safener";
}

export interface SynergyMatrixCell {
  row: number;
  col: number;
  conc_a: number;
  conc_b: number;
  obs_pct: number;
  bliss_expected: number;
  bliss_excess: number;
  hsa_excess: number;
  loewe_excess: number;
  is_monotherapy: boolean;
}

export interface PlateWellItem {
  well: string;
  row: number;
  col: number;
  role: "pos_ctrl" | "neg_ctrl" | "sample";
  raw: number;
  pct_effect: number;
  is_hit: boolean;
}

export interface PlatePotencyAssayResponse {
  assay_type: "plate_qc" | "paired_dr" | "enzymology" | "dsf" | "synergy";
  verdict: "go" | "caution" | "stop";
  decision_badge: string;
  metrics: Record<string, any>;
  wells?: PlateWellItem[];
  hits?: Array<{ well: string; raw: number; pct_effect: number }>;
  obs_points?: Array<Record<string, any>>;
  curve_points?: Array<Record<string, any>>;
  doses_a?: number[];
  doses_b?: number[];
  matrix_cells?: SynergyMatrixCell[];
  plain_summary: string;
  chemist_detail: string;
  library_writeback: Record<string, number>;
}

export interface EnvFateAssayRequest {
  assay_type: "focus_dt50" | "freundlich_koc" | "hydrolysis_ph";
  csv_text: string;
  oc_pct?: number;
  smiles?: string;
}

export interface FocusModelResult {
  model: "SFO" | "FOMC" | "DFOP";
  dt50_days: number | null;
  dt90_days: number | null;
  r2: number;
  chi2_err_pct: number;
  params: Record<string, number>;
}

export interface EnvFateAssayResponse {
  assay_type: "focus_dt50" | "freundlich_koc" | "hydrolysis_ph";
  verdict: "go" | "caution" | "stop";
  decision_badge: string;
  metrics: Record<string, any>;
  models?: FocusModelResult[];
  obs_points?: Array<Record<string, any>>;
  curve_points?: Array<Record<string, any>>;
  plain_summary: string;
  chemist_detail: string;
  library_writeback: Record<string, number>;
  env_anchor?: { soil_dt50?: number; log_koc?: number };
}

// ── Option 3: DMTA Parity & R-Group SAR Matrix ────────────────────────────────

export interface DmtaParityPoint {
  id: number;
  name: string;
  smiles: string;
  measured: number;
  predicted: number;
  plot_x: number;
  plot_y: number;
  residual: number;
  abs_err: number;
  fold_error?: number | null;
  within_band: boolean;
  is_outlier: boolean;
}

export interface DmtaParityEndpointSummary {
  key: string;
  label: string;
  short_label: string;
  domain: "both" | "pharma" | "agro";
  unit: string;
  scale: "linear" | "log10";
  pred_source: string;
  tol_label: string;
  tol_band: number;
  n: number;
  r2?: number | null;
  mae?: number | null;
  rmse?: number | null;
  bias?: number | null;
  pct_within_band?: number | null;
  outlier_count: number;
  verdict: "go" | "caution" | "stop" | "insufficient";
  calibration_hint: string;
  points: DmtaParityPoint[];
}

export interface DmtaParityResponse {
  mode: "project_live" | "demo_benchmark";
  project_id?: number | null;
  total_compounds_scanned: number;
  total_paired_points: number;
  demo_available: boolean;
  recommended_endpoint: string;
  endpoints: DmtaParityEndpointSummary[];
  plain_summary: string;
  chemist_detail: string;
}

export interface RGroupSarItemInput {
  name: string;
  smiles: string;
  measured_ic50_nm?: number | null;
  qsar_pred?: number | null;
  herg_prob?: number | null;
  dili_prob?: number | null;
}

export interface RGroupSarPreset {
  id: string;
  name: string;
  domain: "pharma" | "agro";
  core_smarts: string;
  description: string;
  items: RGroupSarItemInput[];
}

export interface RGroupHeaderItem {
  key: string;
  label: string;
  smiles: string;
  svg: string;
  count: number;
}

export interface RGroupSarCell {
  r1_key: string;
  r2_key: string;
  name: string;
  smiles: string;
  svg: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  agro_score: number;
  log_koc?: number | null;
  herg_prob?: number | null;
  dili_prob?: number | null;
  ic50_nm?: number | null;
  pic50?: number | null;
  qsar_pred?: number | null;
}

export interface FreeWilsonSuggestion {
  r1_key: string;
  r2_key: string;
  r1_label: string;
  r2_label: string;
  predicted_score: number;
  metric_key: string;
  rationale: string;
}

export interface RGroupSarResponse {
  core_smiles: string;
  core_svg: string;
  matched_count: number;
  unmatched_count: number;
  unmatched_names: string[];
  r1_label: string;
  r2_label: string;
  r1_groups: RGroupHeaderItem[];
  r2_groups: RGroupHeaderItem[];
  cells: RGroupSarCell[];
  free_wilson_suggestions: FreeWilsonSuggestion[];
  insights: string[];
  plain_summary: string;
  chemist_detail: string;
}

export interface PoseSanityCheckItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | "skip" | string;
  detail: string;
  measured: string;
}

export interface PoseSanityResponse {
  verdict: "Pass" | "Caution" | "Fail" | string;
  passed_count: number;
  total_checks: number;
  pass_rate_pct: number;
  failed_checks: string[];
  checks: PoseSanityCheckItem[];
  plain_summary: string;
  chemist_summary: string;
}

export interface QsarHygieneCheckItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | string;
  metric: string;
  detail: string;
}

export interface QsarAuditDatasetResponse {
  grade: "A" | "B" | "C" | "D" | string;
  raw_row_count: number;
  valid_row_count: number;
  unique_clean_count: number;
  invalid_count: number;
  salt_stripped_count: number;
  duplicate_groups: number;
  conflict_groups: number;
  stereoisomer_leakage_groups: number;
  unique_scaffolds: number;
  top_scaffold_pct: number;
  shannon_entropy: number;
  gini_coefficient: number;
  activity_cliff_count: number;
  cliff_examples: { a: string; b: string; tanimoto: number; delta_y: number }[];
  pains_count: number;
  pains_pct: number;
  is_binary: boolean;
  columns_detected: { smiles: string; target: string; name: string };
  checks: QsarHygieneCheckItem[];
  cleaned_csv: string;
  plain_summary: string;
  chemist_summary: string;
}

export interface ActiveLearningBatchItem {
  rank: number;
  name: string;
  canonical_smiles: string;
  svg: string;
  predicted_value: number;
  uncertainty: number;
  ci_low: number;
  ci_high: number;
  qsar_ad_status: string;
  qsar_train_sim: number;
  qed: number;
  acquisition_score: number;
  exploit_z: number;
  explore_z: number;
  max_batch_similarity: number;
  selection_tag: "Exploit" | "Balanced" | "Explore" | string;
  rationale: string;
}

export interface ActiveLearningBatchResponse {
  model_id: number;
  model_name: string;
  target_name: string;
  pool_size: number;
  batch_size: number;
  explore_weight: number;
  diversity_weight: number;
  goal: string;
  selection_counts: Record<string, number>;
  batch: ActiveLearningBatchItem[];
  errors: string[];
  plain_summary: string;
  chemist_summary: string;
}

export interface NmrImpuritiesResponse {
  solvent: string;
  nucleus: string;
  tolerance_ppm: number;
  input_count: number;
  clean_peaks: number[];
  flagged_peaks: {
    observed_ppm: number;
    impurity: string;
    reference_ppm: number;
    multiplicity: string;
    delta_ppm: number;
  }[];
  impurity_summary: { impurity: string; matched_peaks_ppm: number[] }[];
  supported_solvents: string[];
  plain_summary: string;
  chemist_summary: string;
}

export interface QnmrPurityResponse {
  purity_pct: number;
  grade: string;
  analyte_mw: number;
  analyte_mass_found_mg: number;
  molar_ratio: number;
  std_purity_pct: number;
  plain_summary: string;
  chemist_summary: string;
}

export interface NmrRankCandidateItem {
  rank: number;
  name: string;
  canonical_smiles: string;
  svg: string;
  match_score: number;
  h_mae_ppm: number | null;
  c_mae_ppm: number | null;
  h_matched_pct: number;
  c_matched_pct: number;
  pred_h_count: number;
  pred_c_count: number;
  h_pairs: { exp_ppm: number; pred_ppm: number; abs_err_ppm: number; within_tol: boolean }[];
  c_pairs: { exp_ppm: number; pred_ppm: number; abs_err_ppm: number; within_tol: boolean }[];
}

export interface NmrRankCandidatesResponse {
  solvent: string;
  clean_h_peaks: number[];
  clean_c_peaks: number[];
  masked_h_impurities: NmrImpuritiesResponse["flagged_peaks"];
  masked_c_impurities: NmrImpuritiesResponse["flagged_peaks"];
  candidates: NmrRankCandidateItem[];
  plain_summary: string;
  chemist_summary: string;
}

export interface TlcLaneItem {
  lane: number;
  name: string;
  canonical_smiles: string;
  svg: string;
  rf: number;
  tpsa: number;
  clogp: number;
  hbd: number;
  hba: number;
  tailing_risk: "Low" | "High" | string;
  tailing_note: string;
  polarity_index: number;
  stains: {
    uv254: boolean;
    kmno4: boolean;
    ninhydrin: boolean;
    iodine: boolean;
    anisaldehyde: boolean;
  };
}

export interface TlcSimulateResponse {
  eluent_system: string;
  eluent_label: string;
  polar_pct: number;
  modifier: string;
  effective_epsilon: number;
  separation_verdict: string;
  min_delta_rf: number | null;
  recommended_flash_pct: number;
  recommended_modifier: string;
  lanes: TlcLaneItem[];
  pairs: { a: string; b: string; delta_rf: number; status: string }[];
  plain_summary: string;
  chemist_summary: string;
}
