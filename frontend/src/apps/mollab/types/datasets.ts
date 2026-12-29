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

