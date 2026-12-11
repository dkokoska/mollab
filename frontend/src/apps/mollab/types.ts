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

export type DomainProfileId = "pharma" | "agro_herbicide" | "agro_fungicide" | "agro_insecticide";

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
  example_pairs: string[];
}

export interface CompareResponse {
  reference_name?: string | null;
  reference_smiles?: string | null;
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
  hbond_count: number;
  molblock: string;
  interactions: DockingInteraction[];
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
  ligand_smiles: string;
  cached?: boolean;
  poses: DockingPose[];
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
  model: string;
  dimensions: number;
}

export interface MemoryReindexResponse extends MemoryStatusResponse {
  newly_indexed_compounds: number;
  newly_indexed_reports: number;
  skipped_up_to_date: number;
  errors: string[];
}

export interface MemorySearchHit {
  entity_type: string;
  entity_id: string;
  title: string;
  canonical_smiles: string;
  similarity: number;
  snippet: string;
  svg: string;
  metadata: Record<string, any>;
  updated_at: string;
}

export interface MemorySearchResponse {
  query: string;
  canonical_smiles?: string | null;
  model: string;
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
  created_at: string;
  updated_at: string;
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
    alerts_pruned_count?: number;
    ecotox_pruned_count?: number;
    reg_pruned_count?: number;
    scaffold_capped_count?: number;
    unique_scaffolds_count?: number;
    tier1_survivor_count?: number;
    tier2_scored_count?: number;
    returned_count?: number;
    admet_device?: string;
    qsar_model_id?: number | null;
    used_usrcat?: boolean;
    moa_group_code?: string | null;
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
  jurisdictions: JurisdictionVerdict[];
  higher_tier_studies: HigherTierStudyItem[];
  recommended_mitigations: string[];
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
