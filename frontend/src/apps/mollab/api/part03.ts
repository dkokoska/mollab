import { request } from "../../../core/http";
import type {
  AlertScreenResponse,
  AssayFeedbackImportResponse,
  CacheClearResponse,
  CacheStatsResponse,
  CropHazardDatasetsResponse,
  CustomAlertRecord,
  CustomDatasetPreviewResponse,
  CustomDatasetRecord,
  CustomDatasetSearchResponse,
  CustomDatasetsListResponse,
  DiscoveryRunSummary,
  DockingResistanceScanResponse,
  DomainProfileId,
  EnvFateAssessmentResponse,
  EpaCtxBackfillResponse,
  EpaCtxProfileResponse,
  EpaCtxStatusResponse,
  FeaturizerBenchmarkResponse,
  FeaturizersStatusResponse,
  GhsHazardResponse,
  HazardDatasetsStatusResponse,
  MoaDeepResponse,
  PharmaPopulationsResponse,
  PharmaTranslationResponse,
  PlantBiokineticsOverlayResponse,
  PlantBiokineticsResponse,
  PlantTranslationBenchmarkItem,
  PlantTranslationDiagnoseResponse,
  PlantTranslationGapResponse,
  TargetSelectivityResponse,
  WideNetScreenResponse,
  ZenodoInspectResponse,
} from "../types";

export const apiPart03 = {
  listDiscoveryRuns: (limit = 30) =>
    request<DiscoveryRunSummary[]>(`/api/mollab/discovery/runs?limit=${limit}`),

  getDiscoveryRun: (runId: number) =>
    request<WideNetScreenResponse>(`/api/mollab/discovery/runs/${runId}`),

  deleteDiscoveryRun: (runId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/discovery/runs/${runId}`, {
      method: "DELETE",
    }),

  // ── Structural Alerts & Custom SMARTS Rules ──────────────────────────────

  listCustomAlerts: () =>
    request<CustomAlertRecord[]>("/api/mollab/alerts/custom"),

  createCustomAlert: (payload: {
    name: string;
    smarts: string;
    severity?: string;
    category?: string;
    domain?: string;
    remediation?: string;
    enabled?: boolean;
  }) =>
    request<CustomAlertRecord>("/api/mollab/alerts/custom", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCustomAlert: (
    alertId: number,
    payload: Partial<{
      name: string;
      smarts: string;
      severity: string;
      category: string;
      domain: string;
      remediation: string;
      enabled: boolean;
    }>
  ) =>
    request<CustomAlertRecord>(`/api/mollab/alerts/custom/${alertId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteCustomAlert: (alertId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/alerts/custom/${alertId}`, {
      method: "DELETE",
    }),

  screenAlerts: (payload: {
    smiles: string;
    domain_profile?: DomainProfileId;
    suites?: string[];
    test_smarts?: string;
  }) =>
    request<AlertScreenResponse>("/api/mollab/alerts/screen", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getCacheStats: () => request<CacheStatsResponse>("/api/mollab/cache/stats"),

  clearCache: (category = "all") =>
    request<CacheClearResponse>(`/api/mollab/cache?category=${encodeURIComponent(category)}`, {
      method: "DELETE",
    }),

  getGhsHazards: (smiles: string, force = false) =>
    request<GhsHazardResponse>(
      `/api/mollab/hazards/ghs?smiles=${encodeURIComponent(smiles)}&force=${force ? "true" : "false"}`
    ),

  getHazardDatasetsStatus: () =>
    request<HazardDatasetsStatusResponse>("/api/mollab/datasets/status"),

  syncHazardDatasets: (dataset: "all" | "apistox" | "efsa" | "watchlist" | "ecotox" | "moa" = "all") =>
    request<HazardDatasetsStatusResponse>(
      `/api/mollab/datasets/sync?dataset=${encodeURIComponent(dataset)}`,
      { method: "POST", timeoutMs: dataset === "ecotox" || dataset === "moa" ? 300_000 : 120_000 }
    ),

  getCropHazardDatasets: (smiles: string, topK = 5) =>
    request<CropHazardDatasetsResponse>(
      `/api/mollab/hazards/datasets?smiles=${encodeURIComponent(smiles)}&top_k=${topK}`
    ),

  getEpaCtxStatus: () =>
    request<EpaCtxStatusResponse>("/api/mollab/epa-ctx/status"),

  backfillEcotoxViaCtx: (batchSize = 200) =>
    request<EpaCtxBackfillResponse>(
      `/api/mollab/epa-ctx/backfill-ecotox?batch_size=${encodeURIComponent(String(batchSize))}`,
      { method: "POST", timeoutMs: 300_000 }
    ),

  getEpaCtxProfile: (smiles: string, opts?: { dtxsid?: string | null; force?: boolean }) => {
    const qs = new URLSearchParams({ smiles });
    if (opts?.dtxsid) qs.set("dtxsid", opts.dtxsid);
    if (opts?.force) qs.set("force", "true");
    return request<EpaCtxProfileResponse>(`/api/mollab/epa-ctx/profile?${qs.toString()}`, {
      timeoutMs: 45_000,
    });
  },

  assessEnvironmentalFate: (payload: {
    smiles: string;
    application_rate_g_ha?: number;
    use_pattern?: string;
    soil_ph?: number;
    num_applications?: number;
    buffer_zone_m?: number;
    domain_profile?: DomainProfileId;
    include_admet?: boolean;
    max_degradates?: number;
    use_experimental_anchors?: boolean;
    daily_dose_mg?: number;
    f_pen?: number;
    force?: boolean;
  }) =>
    request<EnvFateAssessmentResponse>("/api/mollab/env-fate/assess", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  predictMoaDeep: (payload: {
    smiles: string;
    top_k?: number;
    include_3d?: boolean;
    force?: boolean;
  }) =>
    request<MoaDeepResponse>("/api/mollab/moa/predict-deep", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  lookupMoaSelectivity: (payload: {
    smiles: string;
    moa_code?: string;
    target_query?: string;
    force?: boolean;
  }) =>
    request<TargetSelectivityResponse>("/api/mollab/moa/selectivity", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  runDockingResistanceScan: (payload: {
    smiles: string;
    pdb_id: string;
    mutations?: string[];
    conformer_count?: number;
    box_size?: number;
    force?: boolean;
  }) =>
    request<DockingResistanceScanResponse>("/api/mollab/docking/resistance-scan", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  // ── External / Custom Datasets & Zenodo Connector ────────────────────────

  listCustomDatasets: () =>
    request<CustomDatasetsListResponse>("/api/mollab/custom-datasets"),

  previewCustomDataset: (payload: { file?: File | null; rawText?: string; filename?: string }) => {
    const fd = new FormData();
    if (payload.file) fd.append("file", payload.file);
    if (payload.rawText) fd.append("raw_text", payload.rawText);
    if (payload.filename) fd.append("filename", payload.filename);
    return request<CustomDatasetPreviewResponse>("/api/mollab/custom-datasets/preview", {
      method: "POST",
      body: fd,
      timeoutMs: 60_000,
    });
  },

  importCustomDataset: (payload: {
    file?: File | null;
    name: string;
    slug?: string;
    kind?: string;
    doi?: string;
    paperDoi?: string;
    licenseStr?: string;
    description?: string;
    smilesCol?: string;
    nameCol?: string;
    targetCol?: string;
    targetUnits?: string;
    includeDescriptors?: boolean;
    maxRows?: number;
    rawText?: string;
    filename?: string;
  }) => {
    const fd = new FormData();
    if (payload.file) fd.append("file", payload.file);
    fd.append("name", payload.name);
    if (payload.slug) fd.append("slug", payload.slug);
    fd.append("kind", payload.kind || "auto");
    if (payload.doi) fd.append("doi", payload.doi);
    if (payload.paperDoi) fd.append("paper_doi", payload.paperDoi);
    if (payload.licenseStr) fd.append("license_str", payload.licenseStr);
    if (payload.description) fd.append("description", payload.description);
    if (payload.smilesCol) fd.append("smiles_col", payload.smilesCol);
    if (payload.nameCol) fd.append("name_col", payload.nameCol);
    if (payload.targetCol) fd.append("target_col", payload.targetCol);
    if (payload.targetUnits) fd.append("target_units", payload.targetUnits);
    fd.append("include_descriptors", payload.includeDescriptors === false ? "false" : "true");
    if (payload.maxRows != null) fd.append("max_rows", String(payload.maxRows));
    if (payload.rawText) fd.append("raw_text", payload.rawText);
    if (payload.filename) fd.append("filename", payload.filename);
    return request<CustomDatasetRecord>("/api/mollab/custom-datasets/import", {
      method: "POST",
      body: fd,
      timeoutMs: 300_000,
    });
  },

  inspectZenodoRecord: (recordOrDoi: string) =>
    request<ZenodoInspectResponse>(
      `/api/mollab/custom-datasets/zenodo/inspect?record=${encodeURIComponent(recordOrDoi)}`
    ),

  importZenodoDataset: (payload: {
    record_or_doi: string;
    filename?: string;
    name?: string;
    slug?: string;
    kind?: string;
    smiles_col?: string;
    name_col?: string;
    target_col?: string;
    paper_doi?: string;
    max_rows?: number;
  }) =>
    request<CustomDatasetRecord>("/api/mollab/custom-datasets/zenodo/import", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 600_000,
    }),

  syncCatalogDataset: (catalogKey: string) =>
    request<CustomDatasetRecord>(
      `/api/mollab/custom-datasets/catalog/${encodeURIComponent(catalogKey)}/sync`,
      {
        method: "POST",
        timeoutMs: 600_000,
      }
    ),

  searchCustomDataset: (
    datasetId: number,
    payload: { query_smiles: string; mode?: string; top_k?: number }
  ) =>
    request<CustomDatasetSearchResponse>(`/api/mollab/custom-datasets/${datasetId}/search`, {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  deleteCustomDataset: (datasetId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/custom-datasets/${datasetId}`, {
      method: "DELETE",
    }),

  // ── Pluggable Featurizer Registry & QSAR Benchmark Studio ────────────────

  listFeaturizers: () =>
    request<FeaturizersStatusResponse>("/api/mollab/featurizers"),

  benchmarkFeaturizers: (payload: {
    source_kind: string;
    builtin_key?: string;
    custom_dataset_id?: number | null;
    qsar_model_id?: number | null;
    doc2mol_extraction_ids?: number[];
    project_id?: number | null;
    labeled_text?: string;
    featurizer_keys?: string[];
    split_mode?: string;
    n_splits?: number;
    task_type?: string;
  }) =>
    request<FeaturizerBenchmarkResponse>("/api/mollab/featurizers/benchmark", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  // ── Wet-Lab Assay Loop, Plant Biokinetics & Downstream ZIP Handoffs ─────

  importAssayFeedback: (payload: {
    raw_csv_text: string;
    project_id?: number | null;
    qsar_model_id?: number | null;
    auto_retrain_qsar?: boolean;
    retrain_model_name?: string;
    target_col_override?: string;
    domain_profile?: string;
  }) =>
    request<AssayFeedbackImportResponse>("/api/mollab/library/assay-feedback", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  simulatePlantBiokinetics: (payload: {
    smiles: string;
    name?: string;
    application_mode?: string;
    rate_g_ha?: number;
    adjuvant?: string;
    rain_at_hr?: number | null;
    sim_hours?: number;
  }) =>
    request<PlantBiokineticsResponse>("/api/mollab/pbpk/plant", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  diagnosePharmaTranslation: (payload: {
    smiles: string;
    name?: string;
    ic50_nm?: number;
    target_organ?: string;
    regimen?: string;
    route?: string;
    target_occupancy_pct?: number;
    herg_ic50_um?: number | null;
    rat_noael_mg_kg?: number;
    safety_factor?: number;
    use_admet_priors?: boolean;
  }) =>
    request<PharmaTranslationResponse>("/api/mollab/pbpk/pharma-translation", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  simulatePharmaPopulations: (payload: {
    smiles: string;
    name?: string;
    dose_mg?: number;
    route?: string;
    regimen?: string;
    sim_hours?: number;
    cohort_size?: number;
    mec_ng_ml?: number | null;
    mtc_ng_ml?: number | null;
    use_admet_priors?: boolean;
  }) =>
    request<PharmaPopulationsResponse>("/api/mollab/pbpk/pharma-populations", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  simulatePlantBiokineticsOverlay: (payload: {
    compounds: { name?: string; smiles: string }[];
    application_mode?: string;
    rate_g_ha?: number;
    adjuvant?: string;
    rain_at_hr?: number | null;
    sim_hours?: number;
  }) =>
    request<PlantBiokineticsOverlayResponse>("/api/mollab/pbpk/plant/overlay", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  diagnosePlantTranslation: (payload: {
    smiles: string;
    name?: string;
    enzyme_ic50_nm?: number;
    target_compartment?: string;
    target_tissue?: string;
    substrate_km_ratio?: number;
    application_mode?: string;
    spray_rate_g_ha?: number;
    adjuvant?: string;
    rain_event_hr?: number | null;
    include_pro_ester_comparison?: boolean;
  }) =>
    request<PlantTranslationDiagnoseResponse>("/api/mollab/plant/translation-diagnose", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  getPlantTranslationBenchmarks: () =>
    request<PlantTranslationBenchmarkItem[]>("/api/mollab/plant/translation-benchmarks", {
      timeoutMs: 20_000,
    }),

  analyzePlantTranslationGap: (payload: {
    rows: { name?: string; smiles: string; enzyme_pic50: number; plant_ped50: number }[];
    target_compartment?: string;
    target_tissue?: string;
    application_mode?: string;
  }) =>
    request<PlantTranslationGapResponse>("/api/mollab/plant/translation-gap", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),
};
