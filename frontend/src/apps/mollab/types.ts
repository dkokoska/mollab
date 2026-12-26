export type DmtaStatus = "lead" | "followup" | "synthesize" | "dropped";

export interface WorkingSetItem {
  name: string;
  smiles: string;
  dmtaStatus?: DmtaStatus;
  dmtaNote?: string;
}

export interface EngineStatusResponse {
  rdkit_available: boolean;
  scipy_available: boolean;
  torch_available: boolean;
  cuda_available: boolean;
  gpu_name?: string | null;
  admet_ai_available: boolean;
  admet_ai_loaded: boolean;
  db_path: string;
}

export interface ResolveNameResponse {
  query: string;
  name: string;
  smiles: string;
  canonical_smiles: string;
  inchikey: string;
  cid?: number | null;
  chembl_id?: string | null;
  source: string;
}

export interface AlertItem {
  catalog: string;
  description: string;
  atom_indices: number[];
  severity?: "high" | "medium" | "info" | string;
  category?: string;
  remediation?: string;
  svg?: string | null;
}

export interface DescriptorsBlock {
  mw: number;
  exact_mw: number;
  clogp: number;
  logd_74: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotb: number;
  fsp3: number;
  heavy_atoms: number;
  rings: number;
  aromatic_rings: number;
  aliphatic_rings: number;
  molar_refractivity: number;
  formal_charge: number;
  qed: number;
  sa_score: number;
  cns_mpo: number;
}

export interface SolubilityBlock {
  esol_logs: number;
  esol_mg_ml: number;
  solubility_class: string;
}

export interface BoiledEggBlock {
  wlogp: number;
  tpsa: number;
  hia_in_egg: boolean;
  bbb_in_yolk: boolean;
  region: string;
}

export interface IonizationBlock {
  ionization_type: string;
  acidic_pka?: number | null;
  basic_pka?: number | null;
  dominant_pka?: number | null;
}

export interface RulesBlock {
  lipinski_violations: number;
  lipinski_pass: boolean;
  veber_pass: boolean;
  egan_pass: boolean;
  ghose_pass: boolean;
}

export interface AdmetEndpointItem {
  key: string;
  label: string;
  category: string;
  value: number;
  units: string;
  drugbank_percentile?: number | null;
  status: "favorable" | "moderate" | "caution" | "info" | string;
  description: string;
}

export interface AdmetPredictionBlock {
  available: boolean;
  device: string;
  cached: boolean;
  runtime_ms?: number | null;
  endpoints: AdmetEndpointItem[];
  raw: Record<string, number>;
  pbpk_priors: Record<string, any>;
  error?: string | null;
}

export type DomainProfileId =
  | "pharma"
  | "pharma_cns"
  | "pharma_oncology"
  | "agro_herbicide"
  | "agro_fungicide"
  | "agro_insecticide";

export interface RegulatoryCutoffFlag {
  criterion: string;
  severity: "high" | "medium" | string;
  detail: string;
}

export interface AgroProfileBlock {
  tice_herbicide_pass: boolean;
  tice_herbicide_violations: number;
  tice_fungicide_pass: boolean;
  tice_fungicide_violations: number;
  tice_insecticide_pass: boolean;
  tice_insecticide_violations: number;
  phloem_mobile: boolean;
  xylem_mobile: boolean;
  cuticular_penetration: boolean;
  mobility_class: string;
  log_koc: number;
  log_koc_ph5?: number | null;
  log_koc_ph75?: number | null;
  soil_dt50_days?: number | null;
  persistence_class?: string | null;
  gus_score?: number | null;
  gus_class?: string | null;
  pmt_status?: string | null;
  pbt_status?: string | null;
  tfa_precursor?: boolean;
  leaching_risk: string;
  log_bcf: number;
  aquatic_bioaccum_risk: string;
  mammalian_safety_score?: number | null;
  endocrine_risk_score?: number | null;
  endocrine_risk_level?: string;
  endocrine_flags?: string[];
  cutoff_flags?: RegulatoryCutoffFlag[];
  hazard_summary?: string;
  herbicide_score: number;
  fungicide_score: number;
  insecticide_score: number;
}

export interface CompoundProfileResponse {
  name: string;
  input_smiles: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  svg: string;
  svg_alerts: string;
  descriptors: DescriptorsBlock;
  solubility: SolubilityBlock;
  boiled_egg: BoiledEggBlock;
  ionization: IonizationBlock;
  rules: RulesBlock;
  alerts: AlertItem[];
  admet?: AdmetPredictionBlock | null;
  agro?: AgroProfileBlock | null;
}

export interface PbpkTissueKp {
  tissue: string;
  volume_l: number;
  blood_flow_l_hr: number;
  kp: number;
  cmax_ng_ml: number;
  auc_ng_hr_ml: number;
  tissue_to_plasma_auc: number;
}

export interface PbpkNcaMetrics {
  cmax_ng_ml: number;
  cmax_uM: number;
  tmax_hr: number;
  auc_0_t_ng_hr_ml: number;
  auc_0_inf_ng_hr_ml: number;
  half_life_hr?: number | null;
  vss_l_kg: number;
  cl_ml_min_kg: number;
  cl_hepatic_l_hr: number;
  cl_renal_l_hr: number;
  extraction_ratio: number;
  bioavailability_pct: number;
}

export interface TherapeuticWindowMetrics {
  mec_ng_ml?: number | null;
  mtc_ng_ml?: number | null;
  hours_in_window: number;
  pct_in_window: number;
  hours_above_mtc: number;
  hours_below_mec: number;
}

export interface BaselinePbpkComparison {
  scenario_tags: string[];
  baseline_cmax_ng_ml: number;
  baseline_auc_0_t: number;
  cmax_fold_change: number;
  auc_fold_change: number;
  baseline_plasma_ng_ml: number[];
  baseline_plasma_uM: number[];
}

export interface PbpkResponse {
  name: string;
  canonical_smiles: string;
  mw: number;
  route: string;
  dose_mg: number;
  sim_hours: number;
  inputs_used: Record<string, any>;
  nca: PbpkNcaMetrics;
  kp_table: PbpkTissueKp[];
  time_hr: number[];
  plasma_ng_ml: number[];
  plasma_uM: number[];
  organ_ng_ml: Record<string, number[]>;
  therapeutic_window?: TherapeuticWindowMetrics | null;
  baseline_comparison?: BaselinePbpkComparison | null;
  run_id?: number | null;
}

export interface PharmaBarrierItem {
  id: string;
  label: string;
  score: number;
  status: "Pass" | "Watch" | "Bottleneck" | string;
  metric: string;
  plain: string;
  chemist: string;
}

export interface PharmaTranslationCurvePoint {
  time_hr: number;
  cu_nm: number;
  occupancy_pct: number;
}

export interface PharmaAllometryRow {
  species: string;
  weight_kg: number;
  cl_l_hr: number;
  cl_ml_min_kg: number;
  vss_l: number;
  half_life_hr: number;
  hed_factor: number;
}

export interface PharmaTranslationResponse {
  name: string;
  canonical_smiles: string;
  route: string;
  regimen: string;
  target_organ: string;
  ic50_nm: number;
  target_occupancy_pct: number;
  kp_uu_brain: number;
  fup_used: number;
  bioavailability_pct: number;
  predicted_dose_mg: number;
  daily_dose_mg: number;
  cmax_free_nm: number;
  ctrough_free_nm: number;
  time_above_ic50_hr: number;
  time_above_ic90_hr: number;
  interval_hours: number;
  herg_ic50_nm: number;
  herg_source: string;
  herg_margin_fold: number;
  herg_redfern_pass: boolean;
  dili_rule_of_two_flag: boolean;
  weakest_barrier: string;
  plain_summary: string;
  chemist_summary: string;
  barriers: PharmaBarrierItem[];
  curve: PharmaTranslationCurvePoint[];
  allometry: PharmaAllometryRow[];
  fih: {
    rat_noael_mg_kg: number;
    safety_factor: number;
    hed_mg_kg: number;
    mrsd_mg: number;
    human_half_life_hr: number;
    mrsd_to_eff_ratio: number;
  };
}

export interface PharmaPopulationCohortPoint {
  time_hr: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export interface PharmaSpecialPopulationRow {
  id: string;
  label: string;
  category: string;
  cmax_ng_ml: number;
  auc_ng_hr_ml: number;
  t_half_hr?: number | null;
  auc_fold: number;
  cmax_fold: number;
  risk_flag: "Normal" | "Caution" | "High Exposure" | "Low Exposure" | string;
  dose_guidance: string;
}

export interface PharmaPopulationsResponse {
  name: string;
  canonical_smiles: string;
  route: string;
  regimen: string;
  dose_mg: number;
  sim_hours: number;
  cohort_size: number;
  cmax_cv_pct: number;
  auc_cv_pct: number;
  mec_ng_ml: number;
  mtc_ng_ml: number;
  pct_in_window: number;
  pct_subtherapeutic: number;
  pct_supratherapeutic: number;
  cohort_curve: PharmaPopulationCohortPoint[];
  populations: PharmaSpecialPopulationRow[];
  plain_summary: string;
  chemist_summary: string;
}

export interface PbpkOverlaySeries {
  name: string;
  canonical_smiles: string;
  mw: number;
  nca: PbpkNcaMetrics;
  plasma_ng_ml: number[];
  plasma_uM: number[];
  inputs_used: Record<string, any>;
}

export interface PbpkOverlayResponse {
  route: string;
  dose_mg: number;
  sim_hours: number;
  time_hr: number[];
  series: PbpkOverlaySeries[];
}

export interface CompareRow {
  index: number;
  name: string;
  canonical_smiles: string;
  inchikey: string;
  svg: string;
  mw: number;
  clogp: number;
  logd_74: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotb: number;
  fsp3: number;
  qed: number;
  sa_score: number;
  cns_mpo: number;
  esol_logs: number;
  boiled_egg: BoiledEggBlock;
  lipinski_pass: boolean;
  pains_count: number;
  brenk_count: number;
  high_alerts_count?: number;
  alert_tags?: string[];
  similarity_to_ref: number;
  delta_mw?: number | null;
  delta_clogp?: number | null;
  delta_tpsa?: number | null;
  delta_qed?: number | null;
  hia_prob?: number | null;
  bbb_prob?: number | null;
  herg_prob?: number | null;
  ames_prob?: number | null;
  dili_prob?: number | null;
  ppbr_pct?: number | null;
  clearance_hep?: number | null;
  cyp3a4_inh?: number | null;
  pbpk_cmax_ng_ml?: number | null;
  pbpk_tmax_hr?: number | null;
  pbpk_auc_inf?: number | null;
  pbpk_half_life_hr?: number | null;
  pbpk_bioavail_pct?: number | null;
  agro?: AgroProfileBlock | null;
  bee_tox_risk?: string | null;
  bee_tox_prob?: number | null;
  regulatory_flag?: string | null;
  regulatory_detail?: string | null;
  aquatic_ecotox_level?: string | null;
  min_aquatic_mg_l?: number | null;
  dtxsid?: string | null;
  qsar_pred?: number | null;
  qsar_ci_low?: number | null;
  qsar_ci_high?: number | null;
  qsar_ad_status?: string | null;
  measured_value?: number | null;
  measured_unit?: string | null;
  measured_pchembl?: number | null;
  error?: string | null;
}

export interface MmpTransformItem {
  transform: string;
  from_group: string;
  to_group: string;
  pair_count: number;
  mean_delta_clogp: number;
  mean_delta_tpsa: number;
  mean_delta_qed: number;
  mean_delta_herg?: number | null;
  mean_delta_dili?: number | null;
  mean_delta_bioavail_pct?: number | null;
  mean_delta_pchembl?: number | null;
  example_pairs: string[];
  example_from_name?: string | null;
  example_to_name?: string | null;
  example_from_smiles?: string | null;
  example_to_smiles?: string | null;
  example_from_svg?: string | null;
  example_to_svg?: string | null;
}

export interface CompareResponse {
  reference_name?: string | null;
  reference_smiles?: string | null;
  qsar_model?: QsarModelSummary | null;
  rows: CompareRow[];
  mmps?: MmpTransformItem[];
  errors: string[];
}

export interface ReadAcrossActivity {
  target_name: string;
  target_chembl_id?: string | null;
  assay_type?: string | null;
  standard_type?: string | null;
  standard_value?: number | null;
  standard_units?: string | null;
  pchembl_value?: number | null;
}

export interface ReadAcrossAnalog {
  source: string;
  external_id: string;
  name: string;
  canonical_smiles: string;
  max_phase?: number | null;
  morgan_tanimoto: number;
  maccs_tanimoto: number;
  mcs_atom_count: number;
  mcs_diff_svg: string;
  mw: number;
  clogp: number;
  tpsa: number;
  delta_mw: number;
  delta_clogp: number;
  delta_tpsa: number;
  ionization_match: boolean;
  alert_concordance: string;
  activities: ReadAcrossActivity[];
  admet_summary: Record<string, number>;
}

export interface ReadAcrossConsensusItem {
  metric: string;
  source: string;
  n_analogs: number;
  weighted_estimate: string;
  range_summary: string;
  admet_ai_value?: string | null;
  notes: string;
}

export interface ReadAcrossResponse {
  target_canonical_smiles: string;
  target_svg: string;
  applicability_confidence: "High" | "Moderate" | "Low" | string;
  confidence_reason: string;
  analogs: ReadAcrossAnalog[];
  consensus: ReadAcrossConsensusItem[];
  warnings: string[];
  cached?: boolean;
}

export interface MedChemProposal {
  name: string;
  modification: string;
  proposed_smiles: string;
  canonical_smiles: string;
  svg: string;
  rationale: string;
  expected_impact: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  delta_mw: number;
  delta_clogp: number;
  delta_tpsa: number;
  delta_qed: number;
  delta_sa: number;
  herg_prob?: number | null;
  delta_herg?: number | null;
  dili_prob?: number | null;
  delta_dili?: number | null;
  hia_prob?: number | null;
  pbpk_bioavail_pct?: number | null;
  delta_bioavail_pct?: number | null;
}

export interface MedChemCopilotResponse {
  canonical_smiles: string;
  executive_summary: string;
  key_liabilities: string[];
  proposals: MedChemProposal[];
  model: string;
  generated_at: string;
  cached: boolean;
}

export interface ProjectRecord {
  id: number;
  name: string;
  target_name: string;
  description: string;
  compound_count: number;
  created_at: string;
  updated_at: string;
}

export interface CompoundRecord {
  id: number;
  project_id: number;
  project_name: string;
  name: string;
  smiles: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  svg: string;
  mw?: number | null;
  clogp?: number | null;
  tpsa?: number | null;
  qed?: number | null;
  sa_score?: number | null;
  pains_count: number;
  profile: Record<string, any>;
  admet: Record<string, any>;
  pbpk_summary: Record<string, any>;
  experimental: Record<string, any>;
  notes: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

// ── Phase 2 Types ────────────────────────────────────────────────────────────

export interface SketchAtom {
  idx: number;
  symbol: string;
  x: number;
  y: number;
  formal_charge: number;
  is_aromatic: boolean;
  in_ring: boolean;
  implicit_h: number;
  degree: number;
}

export interface SketchBond {
  idx: number;
  a1: number;
  a2: number;
  order: number;
  is_aromatic: boolean;
}

export interface SketchGraphResponse {
  canonical_smiles: string;
  formula: string;
  atoms: SketchAtom[];
  bonds: SketchBond[];
  descriptors: DescriptorsBlock;
  boiled_egg: BoiledEggBlock;
  solubility: SolubilityBlock;
  alerts_count?: number;
  high_alerts_count?: number;
  dominant_pka?: number | null;
  agro_herbicide_score?: number | null;
  agro_mobility_class?: string | null;
  soil_dt50_days?: number | null;
  deltas?: Record<string, number> | null;
  change_summary?: string | null;
}

export interface AtomContributionItem {
  atom_idx: number;
  symbol: string;
  contribution: number;
  note: string;
}

export interface ExplainResponse {
  canonical_smiles: string;
  mode: string;
  endpoint: string;
  baseline_value: number;
  svg: string;
  legend_positive: string;
  legend_negative: string;
  summary: string;
  top_atoms: AtomContributionItem[];
}

export interface MetaboliteCandidate {
  pathway: string;
  enzyme: string;
  lability: string;
  reactive_alert: boolean;
  canonical_smiles: string;
  svg: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  delta_clogp: number;
  delta_tpsa: number;
  alerts_count: number;
  high_alerts_count?: number;
  alert_tags?: string[];
  herg_prob?: number | null;
  dili_prob?: number | null;
  ames_prob?: number | null;
  delta_dili?: number | null;
  delta_herg?: number | null;
}

export interface MetabolitesResponse {
  canonical_smiles: string;
  parent_som_svg: string;
  soft_spot_count: number;
  cached?: boolean;
  metabolites: MetaboliteCandidate[];
}

export interface CachedPanelsResponse {
  canonical_smiles: string;
  read_across?: ReadAcrossResponse | null;
  copilot?: MedChemCopilotResponse | null;
  metabolites?: MetabolitesResponse | null;
  txgemma?: TxGemmaConsensusResponse | null;
  cellgemma?: CellGemmaPerturbationResponse | null;
  env_fate?: EnvFateAssessmentResponse | null;
  moa_deep?: MoaDeepResponse | null;
  quantum?: QuantumProfileResponse | null;
}

export interface ConformerEntry {
  conf_id: number;
  rank: number;
  energy_kcal: number;
  rel_energy_kcal: number;
  molblock: string;
}

export interface ConformersResponse {
  canonical_smiles: string;
  conformer_count: number;
  npr1: number;
  npr2: number;
  shape_class: "Rod" | "Disc" | "Sphere" | string;
  radius_of_gyration: number;
  asphericity: number;
  spherocity: number;
  mol_volume_3d: number;
  intramol_hbonds: number;
  fsp3: number;
  rotatable_bonds: number;
  conformers: ConformerEntry[];
}

export interface ResistanceSiteItem {
  residue: string;
  mutation: string;
  risk: string;
  note: string;
}

export interface DockingTargetItem {
  pdb_id: string;
  name: string;
  family: string;
  domain?: string;
  therapeutic_area?: string;
  moa_code?: string | null;
  moa_group?: string | null;
  resistance_sites?: ResistanceSiteItem[];
  description: string;
  ligand_resname?: string | null;
  default_center: number[];
}

export interface DockingInteraction {
  residue: string;
  receptor_atom: string;
  ligand_atom: string;
  interaction_type: "H-Bond" | "Salt Bridge" | "Hydrophobic" | "Clash" | string;
  distance_angstrom: number;
  ligand_coord: number[];
  receptor_coord: number[];
}

export interface DockingPose {
  pose_rank: number;
  affinity_kcal_mol: number;
  ligand_efficiency: number;
  strain_kcal_mol: number;
  strain_status?: string;
  estimated_ki_nm?: number | null;
  native_contact_overlap_pct?: number | null;
  metal_anchor_distance_a?: number | null;
  metal_anchor_status?: string | null;
  hbond_count: number;
  molblock: string;
  interactions: DockingInteraction[];
  pose_sanity?: PoseSanityResponse | null;
  cnn_pose_score?: number | null;
  cnn_affinity_pkd?: number | null;
  cnn_affinity_kcal?: number | null;
  cnn_verdict?: string;
  cnn_rank?: number | null;
  consensus_score?: number | null;
  consensus_rank?: number | null;
  cnn_channels?: Record<string, number>;
}

export interface Ligand2DAtom {
  idx: number;
  label: string;
  symbol: string;
  x: number;
  y: number;
  formal_charge?: number;
  aromatic?: boolean;
}

export interface Ligand2DBond {
  a1: number;
  a2: number;
  order: number;
  aromatic?: boolean;
}

export interface Ligand2DGraph {
  atoms: Ligand2DAtom[];
  bonds: Ligand2DBond[];
}

export interface DockingResponse {
  pdb_id: string;
  target_name: string;
  engine: string;
  device: string;
  runtime_ms: number;
  pocket_center: number[];
  box_size: number;
  receptor_pdb: string;
  native_ligand_pdb?: string | null;
  native_ligand_resname?: string | null;
  reference_benchmark_kcal_mol?: number | null;
  delta_vs_reference_kcal_mol?: number | null;
  metal_present?: string | null;
  layperson_summary?: string;
  chemist_summary?: string;
  ligand_smiles: string;
  ligand_2d?: Ligand2DGraph | null;
  cnn_engine?: string;
  vina_cnn_agreement?: string;
  consensus_top_pose_rank?: number | null;
  cached?: boolean;
  poses: DockingPose[];
}

export interface DockingBatchItemInput {
  smiles: string;
  name?: string;
}

export interface DockingBatchRow {
  rank: number;
  name: string;
  smiles: string;
  svg: string;
  affinity_kcal_mol?: number | null;
  estimated_ki_nm?: number | null;
  ligand_efficiency?: number | null;
  strain_kcal_mol?: number | null;
  strain_status?: string | null;
  hbond_count: number;
  native_contact_overlap_pct?: number | null;
  metal_anchor_distance_a?: number | null;
  metal_anchor_status?: string | null;
  clash_count: number;
  tsr_hotspot_contacts: string[];
  top_contacts: string[];
  delta_vs_reference_kcal_mol?: number | null;
  delta_vs_best_kcal_mol?: number | null;
  cnn_pose_score?: number | null;
  cnn_affinity_pkd?: number | null;
  consensus_score?: number | null;
  cnn_verdict?: string | null;
  cached: boolean;
  error?: string | null;
}

export interface DockingBatchResponse {
  pdb_id: string;
  target_name: string;
  reference_benchmark_kcal_mol?: number | null;
  metal_present?: string | null;
  device: string;
  runtime_ms: number;
  layperson_summary: string;
  chemist_summary: string;
  rows: DockingBatchRow[];
}

export interface SelectivityTargetResult {
  pdb_id: string;
  target_name: string;
  family: string;
  moa_code?: string | null;
  is_off_target: boolean;
  best_affinity_kcal_mol?: number | null;
  ligand_efficiency?: number | null;
  hbond_count: number;
  top_residues: string[];
  cached: boolean;
  error?: string | null;
}

export interface SelectivityPanelResponse {
  ligand_smiles: string;
  device: string;
  runtime_ms: number;
  results: SelectivityTargetResult[];
}

export interface EnumerationPresetsResponse {
  templates: { id: string; name: string; core_smiles: string; description: string }[];
  r_groups: { label: string; smiles: string }[];
}

export interface EnumerateResponse {
  core_smiles: string;
  count: number;
  compounds: { name: string; smiles: string; r1: string; r2: string }[];
}

// ── Phase 4 Types ────────────────────────────────────────────────────────────

export interface LeadOptCandidate {
  generation: number;
  name: string;
  modification: string;
  rationale: string;
  canonical_smiles: string;
  svg: string;
  mpo_score: number;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  cns_mpo: number;
  alerts_count: number;
  high_alerts_count?: number;
  alert_tags?: string[];
  herg_prob?: number | null;
  dili_prob?: number | null;
  ames_prob?: number | null;
  hia_prob?: number | null;
  pbpk_bioavail_pct?: number | null;
  pbpk_cmax_ng_ml?: number | null;
  docking_affinity_kcal?: number | null;
  passes_herg: boolean;
  passes_dili: boolean;
  passes_f: boolean;
  passes_reg_safe?: boolean | null;
  passes_all: boolean;
  eu_verdict?: string | null;
  us_verdict?: string | null;
  brazil_class?: string | null;
  pmt_status?: string | null;
  gus_score?: number | null;
  tfa_or_triazole_flag?: boolean | null;
  degradate_trap_count?: number | null;
  aquatic_rq?: number | null;
  bee_rq?: number | null;
  qsar_pred?: number | null;
  qsar_ad_status?: string | null;
}

export interface LeadOptGeneration {
  generation: number;
  best_score: number;
  mean_score: number;
  valid_count: number;
  best_candidate_name: string;
  candidates: LeadOptCandidate[];
}

export interface LeadOptLoopResponse {
  parent_smiles: string;
  parent_name: string;
  objective: string;
  include_docking: boolean;
  docking_pdb_id?: string | null;
  qsar_model_name?: string | null;
  parent_score: number;
  best_score: number;
  score_gain: number;
  total_evaluated: number;
  model: string;
  generated_at: string;
  cached: boolean;
  warnings?: string[];
  parent_record: LeadOptCandidate;
  top_winners: LeadOptCandidate[];
  generations: LeadOptGeneration[];
}

export interface RetroMaterial {
  name: string;
  smiles: string;
  svg: string;
  mw?: number | null;
  role: string;
  commercial_availability: string;
  valid_smiles: boolean;
  safety_alerts: string[];
}

export interface RetroStep {
  step_number: number;
  reaction_name: string;
  reactants_smiles: string;
  reactants_svg: string;
  product_smiles: string;
  product_svg: string;
  reagents: string;
  solvent: string;
  conditions: string;
  expected_yield: string;
  rationale: string;
  green_chem_note: string;
  reactants_valid: boolean;
  product_valid: boolean;
  safety_alerts: string[];
}

export interface RetrosynthesisResponse {
  target_smiles: string;
  target_name: string;
  target_svg: string;
  sa_score: number;
  strategy_summary: string;
  estimated_difficulty: string;
  overall_yield_est: string;
  key_risks: string[];
  target_match: boolean;
  invalid_smiles_count: number;
  model: string;
  generated_at: string;
  cached: boolean;
  starting_materials: RetroMaterial[];
  steps: RetroStep[];
  scorecard?: RetroScorecard | null;
}

export interface RetroScorecard {
  longest_linear_steps: number;
  atom_economy_pct: number;
  ich_m7_alert_count: number;
  chiral_centers: number;
  sa_score: number;
  cog_tier: string;
  agro_scalability_verdict: "go" | "caution" | "stop" | string;
  process_notes: string[];
  plain_summary: string;
  chemist_detail: string;
}

export interface LeadLiabilityItem {
  key: string;
  label: string;
  severity: "high" | "medium" | "ok" | string;
  value_str: string;
  fix_objective: string;
}

export interface LeadQuickObjective {
  label: string;
  tag: string;
  objective: string;
}

export interface LeadTriageResponse {
  canonical_smiles: string;
  name: string;
  svg: string;
  formula: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  cns_mpo: number;
  esol_logs: number;
  agro_score: number;
  gus_score: number;
  log_koc: number;
  pmt_status: string;
  tfa_precursor: boolean;
  alerts_count: number;
  liabilities: LeadLiabilityItem[];
  quick_objectives: LeadQuickObjective[];
  plain_summary: string;
  chemist_detail: string;
}

export interface BioisostereVariant {
  name: string;
  transform_label: string;
  category: string;
  rationale: string;
  canonical_smiles: string;
  svg: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  cns_mpo: number;
  esol_logs: number;
  agro_score: number;
  gus_score: number;
  log_koc: number;
  tfa_precursor: boolean;
  alerts_count: number;
  delta_clogp: number;
  delta_tpsa: number;
  delta_qed: number;
  delta_esol: number;
  delta_agro: number;
  delta_gus: number;
  improvement_tags: string[];
  rank_score: number;
}

export interface BioisostereResponse {
  parent: Record<string, any>;
  total_generated: number;
  variants: BioisostereVariant[];
  plain_summary: string;
  chemist_detail: string;
}

export interface LeadLabHistoryItem {
  kind: "lead_opt" | "retrosynthesis" | string;
  smiles: string;
  name: string;
  summary: string;
  score: number;
  model: string;
  generated_at: string;
}

export interface LeadLabHistoryResponse {
  lead_opt: LeadLabHistoryItem[];
  retrosynthesis: LeadLabHistoryItem[];
}

// ── Wave B: HRMS Watchlist, HPLC Method Scout & Stoichiometry Handoff ────────

export interface HrmsAdductItem {
  label: string;
  polarity: "pos" | "neg" | string;
  mz: number;
}

export interface HrmsWatchlistSpecies {
  name: string;
  kind: "parent" | "metabolite" | "degradate" | string;
  transform: string;
  formula: string;
  exact_mass: number;
  smiles: string;
  svg: string;
  adducts: HrmsAdductItem[];
}

export interface HrmsMatchItem {
  species_name: string;
  kind: string;
  smiles: string;
  formula: string;
  adduct: string;
  polarity: string;
  calc_mz: number;
  observed_mz: number;
  delta_da: number;
  delta_ppm: number;
  within_tol: boolean;
  match_grade: string;
}

export interface HrmsWatchlistResponse {
  parent_name: string;
  parent_formula: string;
  parent_exact_mass: number;
  domain_profile: string;
  polarity: string;
  ppm_tol: number;
  observed_mz?: number | null;
  watchlist: HrmsWatchlistSpecies[];
  matches: HrmsMatchItem[];
  plain_summary: string;
  chemist_detail: string;
}

export interface HplcGradientPoint {
  time_min: number;
  pct_b: number;
  phase: string;
}

export interface HplcScoutResponse {
  name: string;
  canonical_smiles: string;
  column: string;
  mode: "RP-HPLC" | "HILIC" | string;
  mobile_phase_a: string;
  mobile_phase_b: string;
  recommended_ph: string;
  gradient_start_b_pct: number;
  gradient_end_b_pct: number;
  gradient_time_min: number;
  ionization_polarity: string;
  uv_wavelength_nm: string;
  retention_class: string;
  domain_qc_title: string;
  domain_qc_notes: string[];
  gradient_points: HplcGradientPoint[];
  plain_summary: string;
  chemist_detail: string;
}

export interface StoichiometryReagentRow {
  name: string;
  smiles?: string;
  mw: number;
  eq: number;
  role: "limiting" | "reagent" | "catalyst" | "solvent";
  purityPct?: number;
  density?: number;
}

export interface StoichiometryHandoff {
  title: string;
  productName: string;
  productSmiles: string;
  productMw?: number;
  reagents: StoichiometryReagentRow[];
  solvent?: string;
  expectedYieldPct?: number;
  seq: number;
}

export interface Doc2MolCompound {
  compound_id: string;
  name: string;
  canonical_smiles: string;
  svg: string;
  r_group_label: string;
  assay_type: string;
  assay_value: string;
  assay_units: string;
  pchembl_est?: number | null;
  lle?: number | null;
  notes: string;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  lipinski_pass: boolean;
  alerts_count: number;
  herg_prob?: number | null;
  dili_prob?: number | null;
  ames_prob?: number | null;
  bbb_prob?: number | null;
  bioavailability_prob?: number | null;
  solubility_log_s?: number | null;
}

export interface Doc2MolUnparsedItem {
  compound_id: string;
  name: string;
  raw_smiles: string;
  r_group_label: string;
  assay_type: string;
  assay_value: string;
  assay_units: string;
  notes: string;
  reason: string;
}

export interface Doc2MolExtractResponse {
  id?: number | null;
  document_title: string;
  source_type: string;
  source_ref?: string;
  target_name: string;
  assay_summary: string;
  markush_core_smiles: string;
  markush_core_svg?: string;
  validated_count: number;
  compounds: Doc2MolCompound[];
  unparsed_entries: string[];
  unparsed_items?: Doc2MolUnparsedItem[];
  model?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Doc2MolStageStatus {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "error" | string;
  detail: string;
}

export interface Doc2MolExtractJobStatus {
  job_id: string;
  status: "running" | "completed" | "failed" | string;
  stage: string;
  stage_index: number;
  total_stages: number;
  message: string;
  stages: Doc2MolStageStatus[];
  compounds_found: number;
  resolved_count: number;
  validated_count: number;
  unparsed_count: number;
  result?: Doc2MolExtractResponse | null;
  error?: string | null;
}

export interface Doc2MolExtractionSummary {
  id: number;
  document_title: string;
  source_type: string;
  source_ref: string;
  target_name: string;
  validated_count: number;
  unparsed_count: number;
  model: string;
  created_at: string;
  updated_at: string;
}

export interface Doc2MolRepairRequest {
  action?: "upsert" | "attach_markush" | "remove_compound" | "dismiss_unparsed" | "update_core";
  compound_id?: string;
  name?: string;
  smiles?: string;
  markush_core_smiles?: string | null;
  r_group_smiles?: string;
  r_group_label?: string;
  assay_type?: string;
  assay_value?: string;
  assay_units?: string;
  pchembl_est?: number | null;
  notes?: string;
  replace_canonical_smiles?: string | null;
  unparsed_index?: number | null;
}

export interface Doc2MolActivityCliff {
  compound_a_id: string;
  compound_a_name: string;
  compound_a_smiles: string;
  pchembl_a: number;
  compound_b_id: string;
  compound_b_name: string;
  compound_b_smiles: string;
  pchembl_b: number;
  tanimoto: number;
  delta_pchembl: number;
  sali: number;
}

export interface Doc2MolSarAnalyticsResponse {
  extraction_id: number;
  admet_device: string;
  admet_available: boolean;
  compounds: Doc2MolCompound[];
  activity_cliffs: Doc2MolActivityCliff[];
  mmps: MmpTransformItem[];
  summary: {
    total_compounds?: number;
    with_potency?: number;
    median_pchembl?: number | null;
    best_pchembl?: number | null;
    best_lle?: number | null;
    lipinski_pass_pct?: number;
    safe_admet_count?: number;
    activity_cliff_count?: number;
    mmp_count?: number;
  };
}

export interface LiteraturePaperItem {
  source: string;
  paper_id: string;
  title: string;
  authors: string;
  venue: string;
  year: string;
  cited_by_count?: number | null;
  url: string;
  oa_pdf_url?: string | null;
}

export interface LiteratureDossierResponse {
  query: string;
  canonical_smiles?: string | null;
  executive_brief: string;
  mechanism_and_indications: string;
  known_class_liabilities: string[];
  clinical_precedent_highlights: string[];
  candidate_cross_check: string;
  pubmed_papers: LiteraturePaperItem[];
  openalex_works: LiteraturePaperItem[];
  warnings: string[];
  model: string;
  generated_at: string;
  cached: boolean;
}

export interface LiteratureRerankItem {
  paper_id: string;
  title: string;
  venue?: string;
  authors?: string;
  year?: string;
  snippet?: string;
}

export interface LiteratureRerankRequest {
  query: string;
  papers: LiteratureRerankItem[];
}

export interface LiteratureRerankScore {
  paper_id: string;
  semantic_score: number;
}

export interface LiteratureRerankResponse {
  query: string;
  provider: string;
  model: string;
  dimensions: number;
  scores: LiteratureRerankScore[];
}

export interface ChemistryPulseSource {
  id: string;
  name: string;
  category: "industry" | "pharma" | "agro" | "process_edu" | string;
  kind: "rss" | "openalex" | string;
  url?: string;
  issn?: string;
  homepage: string;
  tagline: string;
}

export interface ChemistryPulseCategory {
  id: string;
  label: string;
}

export interface ChemistryPulseMoleculeRef {
  name: string;
  smiles: string;
  domain: "pharma" | "agro" | string;
}

export interface ChemistryPulseItem {
  id: string;
  source_id: string;
  source_name: string;
  category: string;
  title: string;
  summary: string;
  url: string;
  doi: string;
  published: string;
  authors: string;
  mentioned_molecules: ChemistryPulseMoleculeRef[];
  is_curated: boolean;
}

export interface ChemistryPulseSourcesResponse {
  categories: ChemistryPulseCategory[];
  sources: ChemistryPulseSource[];
}

export interface ChemistryPulseResponse {
  category: string;
  source_id: string;
  query: string;
  total_cached: number;
  count: number;
  items: ChemistryPulseItem[];
  sources: ChemistryPulseSource[];
  categories: ChemistryPulseCategory[];
  fetched_at: string;
  cache_hit: boolean;
  offline_fallback: boolean;
  sources_succeeded: number;
  sources_total: number;
  source_errors: string[];
}

export interface AgentToolStep {
  tool: string;
  status: string;
  summary: string;
  duration_ms: number;
  args_preview: string;
}

export interface AgentMoleculeCard {
  name: string;
  canonical_smiles: string;
  svg: string;
  badge: string;
  mw?: number | null;
  clogp?: number | null;
  tpsa?: number | null;
  qed?: number | null;
  herg_prob?: number | null;
  dili_prob?: number | null;
  pbpk_bioavail_pct?: number | null;
  docking_affinity_kcal?: number | null;
}

export interface AgentMessageRecord {
  id: number;
  thread_id: number;
  role: string;
  content: string;
  tool_steps: AgentToolStep[];
  molecules: AgentMoleculeCard[];
  model: string;
  created_at: string;
}

export interface AgentThreadSummary {
  id: number;
  title: string;
  active_smiles: string;
  active_name: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface AgentThreadDetailResponse {
  thread: AgentThreadSummary;
  messages: AgentMessageRecord[];
}

export interface AgentChatResponse {
  thread: AgentThreadSummary;
  message: AgentMessageRecord;
}

// ── Phase 5 Types (Deep Research, Decisions API, Embedding 2, GPU Bio-Models & Co-Folding) ──

export interface DeepResearchJobResponse {
  id: number;
  interaction_id: string;
  query: string;
  canonical_smiles: string;
  agent: string;
  status: string;
  report_markdown: string;
  thinking_summaries: string[];
  citations: { uri: string; title: string }[];
  error: string;
  created_at: string;
  updated_at: string;
}

export interface CalibratedTriageItem {
  rank: number;
  name: string;
  canonical_smiles: string;
  svg: string;
  advance_prob: number;
  advance_confidence: number;
  desirability_score: number;
  tractability_score: number;
  priority_index: number;
  risk_class: string;
  risk_confidence: number;
  risk_probabilities: Record<string, number>;
  cached: boolean;
}

export interface CalibratedTriageResponse {
  objective: string;
  model: string;
  total_output_tokens: number;
  total_input_tokens: number;
  evaluated_count: number;
  generated_at: string;
  items: CalibratedTriageItem[];
}

export interface MemoryStatusResponse {
  indexed_compounds: number;
  total_compounds: number;
  indexed_reports: number;
  total_reports: number;
  indexed_notes?: number;
  total_notes?: number;
  provider?: "gemini" | "ollama" | string;
  model: string;
  dimensions: number;
  stale_model_count?: number;
  needs_reindex?: boolean;
}

export interface MemoryReindexResponse extends MemoryStatusResponse {
  newly_indexed_compounds: number;
  newly_indexed_reports: number;
  newly_indexed_notes?: number;
  skipped_up_to_date: number;
  errors: string[];
}

export interface MemorySearchHit {
  entity_type: string;
  entity_id: string;
  title: string;
  canonical_smiles: string;
  similarity: number;
  chem_tanimoto?: number | null;
  scaffold_hop_score?: number | null;
  hop_badge?: string;
  snippet: string;
  svg: string;
  metadata: Record<string, any>;
  updated_at: string;
}

export interface MemorySearchResponse {
  query: string;
  canonical_smiles?: string | null;
  provider?: "gemini" | "ollama" | string;
  model: string;
  mode?: "semantic" | "scaffold_hop" | string;
  dimensions: number;
  total_indexed: number;
  hits: MemorySearchHit[];
}

export interface GpuEngineItem {
  id: string;
  name: string;
  category: string;
  ready: boolean;
  mode: string;
  license: string;
  model_ref: string;
  reason: string;
  setup_command: string;
}

export interface GpuEnginesStatusResponse {
  cuda_available: boolean;
  gpu_name?: string | null;
  vram_gb?: number | null;
  vram_free_gb?: number | null;
  loaded_hf_model_id?: string | null;
  torch_version: string;
  transformers_installed: boolean;
  accelerate_installed: boolean;
  boltz_installed: boolean;
  hf_token_configured: boolean;
  boltz_api_configured: boolean;
  engines: GpuEngineItem[];
}

export interface TxGemmaEndpointComparison {
  key: string;
  label: string;
  admet_ai_prob?: number | null;
  secondary_prob?: number | null;
  secondary_label: string;
  agreement: string;
  tdc_prompt: string;
  rationale: string;
}

export interface TxGemmaConsensusResponse {
  canonical_smiles: string;
  local_txgemma_ready: boolean;
  engine_used: string;
  is_llm_second_opinion: boolean;
  agreement_pct?: number | null;
  setup_command: string;
  warnings: string[];
  comparisons: TxGemmaEndpointComparison[];
  cached: boolean;
}

export interface CellGemmaPathwayItem {
  pathway: string;
  direction: string;
  score: number;
  mechanism: string;
}

export interface CellGemmaPerturbationResponse {
  canonical_smiles: string;
  cell_line: string;
  dose_um: number;
  local_cellgemma_ready: boolean;
  engine_used: string;
  is_llm_estimate: boolean;
  cytotoxicity_risk: string;
  summary: string;
  upregulated_genes: string[];
  downregulated_genes: string[];
  pathways: CellGemmaPathwayItem[];
  setup_command: string;
  warnings: string[];
  cached: boolean;
}

export interface CofoldingPrepareResponse {
  pdb_id: string;
  target_name: string;
  protein_sequence: string;
  sequence_length: number;
  ligand_smiles: string;
  ligand_name: string;
  boltz_yaml: string;
  af3_json: string;
  engine_licenses: Record<string, string>;
}

export interface CofoldingJobResponse {
  id: number;
  engine: string;
  license_notice: string;
  pdb_id: string;
  target_name: string;
  protein_sequence: string;
  ligand_smiles: string;
  ligand_name: string;
  status: string;
  iptm?: number | null;
  plddt?: number | null;
  affinity_pred?: number | null;
  complex_format: string;
  complex_text: string;
  ligand_molblock: string;
  pocket_center: number[];
  plif: DockingInteraction[];
  boltz_yaml: string;
  af3_json: string;
  notes: string;
  created_at: string;
}

export interface QsarModelSummary {
  id: number;
  name: string;
  target_name: string;
  domain_profile: DomainProfileId | string;
  source_summary: string;
  n_train: number;
  r2_cv?: number | null;
  rmse_cv?: number | null;
  featurizer_key?: string;
  task_type?: string;
  target_units?: string;
  higher_is_better?: boolean;
  n_scaffolds?: number | null;
  r2_scaffold_cv?: number | null;
  rmse_scaffold_cv?: number | null;
  mae_cv?: number | null;
  spearman_r?: number | null;
  roc_auc_cv?: number | null;
  roc_auc_scaffold_cv?: number | null;
  f1_cv?: number | null;
  accuracy_cv?: number | null;
  best_ridge_alpha?: number | null;
  created_at: string;
  updated_at: string;
}

export interface QsarOofRecord {
  name: string;
  canonical_smiles: string;
  observed: number;
  oof_pred: number;
  residual: number;
  abs_error: number;
  scaffold: string;
}

export interface QsarFeatureDriver {
  feature_index: number;
  label: string;
  importance: number;
}

export interface QsarModelDetailResponse extends QsarModelSummary {
  target_min?: number | null;
  target_max?: number | null;
  oof_records: QsarOofRecord[];
  outliers: QsarOofRecord[];
  top_features: QsarFeatureDriver[];
}

export interface QsarPredictionRow {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  svg: string;
  predicted_value: number;
  predicted_label?: string | null;
  uncertainty: number;
  ci_low: number;
  ci_high: number;
  qsar_train_sim: number;
  qsar_ad_status: string;
  nearest_train_name?: string | null;
  nearest_train_smiles?: string | null;
  nearest_train_observed?: number | null;
}

export interface QsarBatchPredictResponse {
  model: QsarModelSummary;
  predictions: QsarPredictionRow[];
  errors: string[];
}

export interface BricsHopResponse {
  seed_count: number;
  fragment_count: number;
  generated_count: number;
  candidates: { name: string; smiles: string; source: string }[];
}

export interface WideNetScreenHit {
  rank: number;
  name: string;
  source: string;
  canonical_smiles: string;
  svg: string;
  composite_score: number;
  domain_score: number;
  mw: number;
  clogp: number;
  tpsa: number;
  qed: number;
  sa_score: number;
  lipinski_pass: boolean;
  alerts_count: number;
  high_alerts_count?: number;
  alert_tags?: string[];
  tanimoto_2d?: number | null;
  usrcat_sim?: number | null;
  max_patent_tanimoto?: number | null;
  patent_novelty_flag: string;
  nearest_patent_ref: string;
  predicted_pchembl?: number | null;
  qsar_uncertainty?: number | null;
  qsar_ci_low?: number | null;
  qsar_ci_high?: number | null;
  qsar_ad_status?: string | null;
  qsar_train_sim?: number | null;
  herg_prob?: number | null;
  dili_prob?: number | null;
  ames_prob?: number | null;
  ld50_zhu?: number | null;
  bioavailability_prob?: number | null;
  agro?: AgroProfileBlock | null;
  murcko_scaffold?: string;
  scaffold_cluster?: string;
  moa_code?: string | null;
  moa_label?: string | null;
  moa_nearest_active?: string | null;
  moa_similarity?: number | null;
  moa_resistance_risk?: string | null;
  novel_moa_flag?: boolean;
  ml_moa_code?: string | null;
  ml_moa_prob?: number | null;
  ood_novel_moa_score?: number | null;
  bee_tox_risk?: string | null;
  bee_tox_prob?: number | null;
  aquatic_ecotox_level?: string | null;
  min_aquatic_mg_l?: number | null;
  regulatory_flag?: string | null;
  dtxsid?: string | null;
  pmt_status?: string | null;
  gus_score?: number | null;
  eu_verdict?: string | null;
  us_verdict?: string | null;
  brazil_class?: string | null;
  tfa_or_triazole_flag?: boolean | null;
  aquatic_rq?: number | null;
  bee_rq?: number | null;
  cns_mpo?: number | null;
  in_planta_score?: number | null;
  in_planta_verdict?: string | null;
  in_planta_bottleneck?: string | null;
  ema_era_pec_ug_l?: number | null;
  ema_era_pbt_triggered?: boolean | null;
  ema_era_rq_refined?: number | null;
  al_selection_tag?: "Exploit" | "Balanced" | "Explore" | string | null;
  al_acquisition_score?: number | null;
  al_rationale?: string | null;
}

export interface WideNetScreenResponse {
  id?: number | null;
  run_name: string;
  domain_profile: DomainProfileId | string;
  reference_smiles?: string | null;
  summary: {
    raw_input_count?: number;
    invalid_count?: number;
    valid_unique_count?: number;
    patent_filtered_count?: number;
    smarts_filtered_count?: number;
    alerts_pruned_count?: number;
    ecotox_pruned_count?: number;
    reg_pruned_count?: number;
    in_planta_pruned_count?: number;
    pharma_pruned_count?: number;
    scaffold_capped_count?: number;
    unique_scaffolds_count?: number;
    tier1_survivor_count?: number;
    tier2_scored_count?: number;
    returned_count?: number;
    admet_device?: string;
    qsar_model_id?: number | null;
    qsar_target_name?: string | null;
    qsar_target_units?: string | null;
    ranking_mode?: "composite" | "active_learning" | string;
    al_strategy?: "exploit" | "balanced" | "explore" | string | null;
    used_usrcat?: boolean;
    moa_group_code?: string | null;
    reference_count?: number;
    reward_scaffold_hops?: boolean;
    source_counts?: Record<string, number>;
  };
  warnings: string[];
  hits: WideNetScreenHit[];
  created_at: string;
}

export interface DiscoveryRunSummary {
  id: number;
  run_name: string;
  domain_profile: DomainProfileId | string;
  input_count: number;
  returned_count: number;
  summary: Record<string, any>;
  created_at: string;
}

export interface CustomAlertRecord {
  id: number;
  name: string;
  smarts: string;
  severity: "high" | "medium" | "info" | string;
  category: string;
  domain: "all" | "pharma" | "agro" | string;
  remediation: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AlertScreenResponse {
  canonical_smiles: string;
  svg_clean: string;
  svg_alerts: string;
  alerts: AlertItem[];
  severity_counts: { high?: number; medium?: number; info?: number };
  test_smarts_match_count: number;
  test_smarts_svg?: string | null;
}

export interface CacheStatsResponse {
  db_path: string;
  db_size_kb: number;
  total_cache_entries: number;
  categories: { category: string; label: string; count: number }[];
  table_counts: Record<string, number>;
  disk_caches?: { id: string; label: string; status: string; detail: string; count: number; size_mb: number }[];
}

export interface CacheClearResponse {
  category: string;
  deleted_count: number;
  remaining_count: number;
}

export interface GhsHazardStatement {
  code: string;
  text: string;
  category: string;
  severity: "high" | "medium" | "info" | string;
}

export interface GhsHazardResponse {
  found: boolean;
  inchikey: string;
  cid?: number | null;
  signal_word?: string | null;
  pictograms: string[];
  h_statements: GhsHazardStatement[];
  high_concern_codes: string[];
  source_url?: string | null;
  cached?: boolean;
  error?: string | null;
}

export interface HazardDatasetStatusItem {
  dataset_key: string;
  label: string;
  status: string;
  row_count: number;
  synced_at?: string | null;
  metadata: Record<string, any>;
}

export interface HazardDatasetsStatusResponse {
  datasets: HazardDatasetStatusItem[];
}

export interface BeeToxNeighbor {
  name: string;
  cas: string;
  canonical_smiles: string;
  tanimoto: number;
  epa_toxic: boolean;
  ppdb_level: number;
  ppdb_label: string;
  toxicity_type: string;
  agro_class: string;
  source: string;
}

export interface BeeToxAssessment {
  dataset_synced: boolean;
  dataset_count: number;
  exact_match?: BeeToxNeighbor | null;
  ml_toxic_prob?: number | null;
  ml_cv_roc_auc?: number | null;
  risk_level: string;
  neighbors: BeeToxNeighbor[];
}

export interface EfsaHazardNeighbor {
  substance_name: string;
  cas: string;
  canonical_smiles: string;
  tanimoto: number;
  genotoxicity: string;
  adi_text: string;
  arfd_text: string;
  aoel_text: string;
  human_noael_text: string;
  ecotox_water_text: string;
  ecotox_soil_text: string;
  regulatory_status: string;
  regulatory_reason: string;
  source: string;
}

export interface EfsaRegulatoryAssessment {
  dataset_count: number;
  exact_match?: EfsaHazardNeighbor | null;
  banned_or_flagged_proximity: boolean;
  proximity_summary: string;
  neighbors: EfsaHazardNeighbor[];
}

export interface EcotoxNeighbor {
  chemical_name: string;
  cas: string;
  dtxsid: string;
  canonical_smiles: string;
  tanimoto: number;
  fish_acute_mg_l?: number | null;
  fish_summary: string;
  invert_acute_mg_l?: number | null;
  invert_summary: string;
  algae_acute_mg_l?: number | null;
  algae_summary: string;
  bird_summary: string;
  worm_summary: string;
  min_aquatic_mg_l?: number | null;
  aquatic_hazard_level: string;
  study_count: number;
  comptox_url?: string | null;
  genra_url?: string | null;
}

export interface EpaEcotoxAssessment {
  dataset_synced: boolean;
  total_chemicals: number;
  structure_linked_count: number;
  exact_match?: EcotoxNeighbor | null;
  aquatic_risk_level: string;
  dtxsid?: string | null;
  comptox_url?: string | null;
  genra_url?: string | null;
  neighbors: EcotoxNeighbor[];
}

export interface MoaNeighbor {
  system: string;
  group_code: string;
  code_display: string;
  moa_label: string;
  chemical_class: string;
  active_name: string;
  resistance_risk: string;
  canonical_smiles: string;
  tanimoto: number;
  source: string;
}

export interface MoaPredictionAssessment {
  dataset_synced: boolean;
  total_actives: number;
  structure_linked_count: number;
  exact_match?: MoaNeighbor | null;
  predicted_code?: string | null;
  predicted_moa_label?: string | null;
  predicted_chemical_class?: string | null;
  resistance_risk?: string | null;
  nearest_active?: string | null;
  nearest_tanimoto?: number | null;
  novel_moa_candidate: boolean;
  neighbors: MoaNeighbor[];
}

export interface MoaGroupItem {
  system: string;
  group_code: string;
  code_display: string;
  moa_label: string;
  resistance_risk: string;
  active_count: number;
  linked_count: number;
  chembl_query: string;
  tsr_note: string;
  sample_actives: { name: string; canonical_smiles: string }[];
}

export interface CropHazardDatasetsResponse {
  canonical_smiles: string;
  inchikey: string;
  bee_toxicity: BeeToxAssessment;
  efsa_regulatory: EfsaRegulatoryAssessment;
  epa_ecotox?: EpaEcotoxAssessment | null;
  moa_prediction?: MoaPredictionAssessment | null;
}

export interface EnvDegradateItem {
  name: string;
  generation: number;
  pathway_id: string;
  pathway_category: "hydrolysis" | "microbial" | "photolysis" | string;
  pathway_label: string;
  pathway_description: string;
  parent_pathway: string;
  canonical_smiles: string;
  svg: string;
  mw: number;
  clogp: number;
  soil_dt50_days: number;
  log_koc: number;
  gus_score: number;
  gus_class: string;
  pmt_status: string;
  pbt_status: string;
  alerts_count: number;
  high_alerts_count: number;
  alert_tags: string[];
  ames_prob?: number | null;
  dili_prob?: number | null;
  carc_prob?: number | null;
  endocrine_risk_level: string;
  groundwater_relevant: boolean;
  toxicologically_relevant: boolean;
  worse_than_parent: boolean;
  trap_reasons: string[];
}

export interface ExposureRiskBlock {
  application_rate_g_ha: number;
  use_pattern: "foliar_spray" | "soil_incorporated" | "seed_treatment" | string;
  soil_ph: number;
  num_applications: number;
  buffer_zone_m: number;
  effective_rate_g_ha: number;
  soil_dt50_days: number;
  log_koc_at_ph: number;
  gus_at_ph: number;
  gus_class_at_ph: string;
  pec_surface_water_ug_l: number;
  pec_soil_mg_kg: number;
  pec_groundwater_ug_l: number;
  aquatic_ec50_mg_l: number;
  aquatic_endpoint_source: string;
  aquatic_ter: number;
  aquatic_rq: number;
  aquatic_status: string;
  bee_ld50_ug_bee: number;
  bee_endpoint_source: string;
  bee_hq_efsa: number;
  bee_rq_beerex: number;
  bee_status: string;
  aoel_mg_kg_day: number;
  aoel_source: string;
  dermal_absorption_pct: number;
  operator_dose_mg_kg_day: number;
  operator_pct_aoel: number;
  operator_mos: number;
  operator_status: string;
}

export interface JurisdictionVerdict {
  jurisdiction: string;
  framework: string;
  verdict: string;
  triggers: string[];
  summary: string;
}

export interface HigherTierStudyItem {
  study: string;
  trigger: string;
  impact: string;
}

export interface EnvMeasuredAnchorItem {
  parameter: string;
  measured_value: string;
  in_silico_value: string;
  unit: string;
  source_badge: string;
  klimisch: string;
  guideline: string;
}

export interface EmaEraBlock {
  daily_dose_mg: number;
  f_pen: number;
  pec_sw_ug_l: number;
  action_limit_ug_l: number;
  phase2_triggered: boolean;
  pbt_screen_triggered: boolean;
  stp_removal_pct: number;
  pec_sw_refined_ug_l: number;
  pnec_sw_ug_l: number;
  rq_phase2: number;
  rq_refined: number;
  pnec_algae_ug_l?: number | null;
  pnec_daphnia_ug_l?: number | null;
  pnec_fish_ug_l?: number | null;
  limiting_trophic_level?: string | null;
  pec_gw_ug_l?: number | null;
  pnec_gw_ug_l?: number | null;
  rq_gw?: number | null;
  pec_sed_ug_kg?: number | null;
  pnec_sed_ug_kg?: number | null;
  rq_sed?: number | null;
  required_oecd_studies?: string[];
  verdict: "go" | "caution" | "stop" | string;
  phase_label: string;
  plain_summary: string;
  chemist_detail: string;
}

export interface EnvFateAssessmentResponse {
  canonical_smiles: string;
  inchikey: string;
  soil_dt50_days: number;
  persistence_class: string;
  log_koc_ph5: number;
  log_koc_ph65: number;
  log_koc_ph75: number;
  gus_score: number;
  gus_class: string;
  pmt_status: string;
  pbt_status: string;
  tfa_precursor: boolean;
  triazole_precursor: boolean;
  degradate_trap_count: number;
  degradates: EnvDegradateItem[];
  exposure: ExposureRiskBlock;
  ema_era?: EmaEraBlock | null;
  jurisdictions: JurisdictionVerdict[];
  higher_tier_studies: HigherTierStudyItem[];
  recommended_mitigations: string[];
  measured_anchored?: boolean;
  soil_dt50_source?: string;
  koc_source?: string;
  measured_anchors?: EnvMeasuredAnchorItem[];
  cached?: boolean;
}

export interface MoaMlClassProb {
  system: string;
  group_code: string;
  code_display: string;
  moa_label: string;
  resistance_risk: string;
  probability: number;
}

export interface Moa3DMatchItem {
  system: string;
  group_code: string;
  code_display: string;
  moa_label: string;
  active_name: string;
  canonical_smiles: string;
  usrcat_sim: number;
  pharm2d_sim: number;
  tanimoto_2d: number;
  combined_3d_score: number;
  scaffold_hop: boolean;
}

export interface MoaDeepResponse extends MoaPredictionAssessment {
  canonical_smiles: string;
  ml_available: boolean;
  ml_classes_count: number;
  ml_trained_actives: number;
  ml_cv_macro_f1?: number | null;
  ml_cv_accuracy?: number | null;
  top_k_ml_predictions: MoaMlClassProb[];
  ood_novel_moa_score: number;
  novelty_tier: string;
  best_usrcat_sim?: number | null;
  scaffold_hop_detected: boolean;
  pharmacophore_3d_matches: Moa3DMatchItem[];
  interpretation: string;
  runtime_ms: number;
  cached?: boolean;
}

export interface MutantDockingResultItem {
  mutation: string;
  residue: string;
  risk: string;
  in_pocket: boolean;
  wt_contact_present: boolean;
  wt_affinity_kcal_mol: number;
  mutant_affinity_kcal_mol: number;
  delta_delta_g: number;
  estimated_fold_loss: number;
  verdict: string;
  mut_hbonds?: number;
  mut_clashes?: number;
  note: string;
}

export interface DockingResistanceScanResponse {
  pdb_id: string;
  target_name: string;
  moa_code?: string | null;
  ligand_smiles: string;
  engine: string;
  device: string;
  wt_affinity_kcal_mol: number;
  wt_hbond_count: number;
  wt_top_residues: string[];
  tsr_resilience_score: number;
  summary_verdict: string;
  mutants: MutantDockingResultItem[];
  runtime_ms: number;
  cached: boolean;
}

export interface SpeciesSelectivityRow {
  species_group: string;
  organism: string;
  target_chembl_id: string;
  target_name: string;
  assay_count: number;
  median_ic50_nm: number;
  median_pchembl?: number | null;
  data_scope: string;
  best_analog_name?: string | null;
  best_analog_tanimoto?: number | null;
}

export interface TargetSelectivityResponse {
  canonical_smiles: string;
  moa_code?: string | null;
  target_family: string;
  target_query: string;
  safety_context: string;
  selectivity_ratio?: number | null;
  selectivity_band: string;
  matched_analogs_count: number;
  species_rows: SpeciesSelectivityRow[];
  warnings: string[];
  runtime_ms: number;
  cached: boolean;
}

export interface QsarMmpTransformItem {
  transform: string;
  from_group: string;
  to_group: string;
  pair_count: number;
  mean_delta_pchembl: number;
  max_delta_pchembl: number;
  cliff_count: number;
  example_pairs: string[];
}

export interface QsarActivityCliffItem {
  transform: string;
  core_scaffold: string;
  compound_a_name: string;
  compound_a_smiles: string;
  pchembl_a: number;
  compound_b_name: string;
  compound_b_smiles: string;
  pchembl_b: number;
  delta_pchembl: number;
}

export interface QsarActivityCliffsResponse {
  model_id: number;
  model_name: string;
  target_name: string;
  n_train: number;
  r2_cv?: number | null;
  rmse_cv?: number | null;
  cliff_threshold: number;
  transforms: QsarMmpTransformItem[];
  activity_cliffs: QsarActivityCliffItem[];
}

export interface CofoldingSelectivityPairPreset {
  target_pdb_id: string;
  target_label: string;
  offtarget_pdb_id: string;
  offtarget_label: string;
  moa_code: string;
  domain?: "agro" | "pharma" | string;
}

export interface CofoldingSelectivityPairResponse {
  ligand_smiles: string;
  ligand_name: string;
  target_pdb_id: string;
  offtarget_pdb_id: string;
  delta_iptm?: number | null;
  delta_affinity_pred?: number | null;
  selectivity_verdict: string;
  target_job: CofoldingJobResponse;
  offtarget_job: CofoldingJobResponse;
}

// ---- External / Custom Datasets & Zenodo Connector ----

export interface CuratedCatalogItem {
  catalog_key: string;
  slug: string;
  name: string;
  kind: string;
  paper_doi: string;
  doi: string;
  zenodo_record_id: string;
  license: string;
  source_url: string;
  paper_url: string;
  preferred_filename: string;
  description: string;
  installed: boolean;
  dataset_id?: number | null;
  row_count: number;
  descriptor_count: number;
  updated_at?: string | null;
  metadata: Record<string, any>;
}

export interface CustomDatasetRecord {
  id: number;
  slug: string;
  name: string;
  kind: string;
  source_type: string;
  source_url: string;
  doi: string;
  license: string;
  description: string;
  smiles_col: string;
  name_col: string;
  target_col: string;
  target_units: string;
  descriptor_count: number;
  row_count: number;
  storage_dir: string;
  status: string;
  has_descriptor_space: boolean;
  has_student_projector: boolean;
  metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface CustomDatasetsListResponse {
  datasets: CustomDatasetRecord[];
  catalog: CuratedCatalogItem[];
}

export interface CustomDatasetPreviewResponse {
  filename: string;
  format: string;
  delimiter: string;
  columns: string[];
  total_columns: number;
  estimated_rows: number;
  sample_rows: Record<string, string>[];
  numeric_descriptor_count: number;
  numeric_descriptor_sample: string[];
  suggested_smiles_col: string;
  suggested_name_col: string;
  suggested_target_col: string;
  suggested_kind: string;
}

export interface CustomDatasetSearchHit {
  name: string;
  canonical_smiles: string;
  inchikey: string;
  target_value: string;
  tanimoto: number;
  descriptor_sim?: number | null;
  combined_score: number;
  svg: string;
  provenance: string;
}

export interface CustomDatasetSearchResponse {
  dataset_id: number;
  dataset_name: string;
  doi: string;
  query_canonical_smiles: string;
  mode_used: string;
  searched_rows: number;
  hits: CustomDatasetSearchHit[];
}

export interface ZenodoFileItem {
  filename: string;
  size_bytes: number;
  checksum: string;
  download_url: string;
}

export interface ZenodoInspectResponse {
  record_id: string;
  title: string;
  doi: string;
  license: string;
  creators: string[];
  source_url: string;
  files: ZenodoFileItem[];
}

// ---- Pluggable Featurizer Registry & QSAR Benchmark Studio ----

export interface FeaturizerInfoItem {
  key: string;
  label: string;
  dims: number;
  kind: string;
  description: string;
  is_baseline: boolean;
  default_selected: boolean;
  source_dataset_slug?: string | null;
  doi?: string | null;
}

export interface BenchmarkSourcePreset {
  source_kind: string;
  key: string;
  label: string;
  task_type: string;
  n_samples: number;
}

export interface FeaturizersStatusResponse {
  featurizers: FeaturizerInfoItem[];
  benchmark_presets: BenchmarkSourcePreset[];
}

export interface FeaturizerBenchmarkRow {
  featurizer_key: string;
  label: string;
  kind: string;
  dims: number;
  ms_per_mol: number;
  primary_metric_name: string;
  primary_score: number;
  delta_vs_baseline: number;
  recommendation: "Promote" | "Competitive" | "Baseline" | "Below Baseline" | string;
  r2_cv?: number | null;
  rmse_cv?: number | null;
  mae_cv?: number | null;
  spearman_r?: number | null;
  roc_auc_cv?: number | null;
  f1_cv?: number | null;
  accuracy_cv?: number | null;
}

export interface FeaturizerBenchmarkResponse {
  dataset_label: string;
  task_type: string;
  split_mode: string;
  n_splits: number;
  n_samples: number;
  n_scaffolds: number;
  baseline_key: string;
  recommended_key: string;
  results: FeaturizerBenchmarkRow[];
  notes: string[];
}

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
