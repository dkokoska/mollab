import { request } from "../../../core/http";
import type {
  AgentChatResponse,
  AgentLlmProviderChoice,
  AgentThreadDetailResponse,
  AgentThreadSummary,
  BricsHopResponse,
  CalibratedTriageResponse,
  CellGemmaPerturbationResponse,
  ChemistryPulseResponse,
  ChemistryPulseSourcesResponse,
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  DeepResearchJobResponse,
  Doc2MolExtractJobStatus,
  Doc2MolExtractResponse,
  Doc2MolExtractionSummary,
  Doc2MolRepairRequest,
  Doc2MolSarAnalyticsResponse,
  DomainProfileId,
  GpuEnginesStatusResponse,
  LiteratureDossierResponse,
  LiteratureRerankRequest,
  LiteratureRerankResponse,
  MemoryReindexResponse,
  MemorySearchResponse,
  MemoryStatusResponse,
  MoaGroupItem,
  QsarActivityCliffsResponse,
  QsarBatchPredictResponse,
  QsarModelDetailResponse,
  QsarModelSummary,
  TxGemmaConsensusResponse,
  WideNetScreenResponse,
} from "../types";

export const apiPart02 = {
  startSarDocumentExtract: (payload: {
    file?: File | null;
    rawText?: string;
    sourceUrl?: string;
    patentNumber?: string;
    contextHint?: string;
    useDeepReasoning?: boolean;
  }) => {
    const fd = new FormData();
    if (payload.file) fd.append("file", payload.file);
    if (payload.rawText) fd.append("raw_text", payload.rawText);
    if (payload.sourceUrl) fd.append("source_url", payload.sourceUrl);
    if (payload.patentNumber) fd.append("patent_number", payload.patentNumber);
    if (payload.contextHint) fd.append("context_hint", payload.contextHint);
    if (payload.useDeepReasoning) fd.append("use_deep_reasoning", "true");
    return request<Doc2MolExtractJobStatus>("/api/mollab/doc2mol/extract/start", {
      method: "POST",
      body: fd,
      timeoutMs: 30_000,
    });
  },

  getSarExtractJob: (jobId: string) =>
    request<Doc2MolExtractJobStatus>(`/api/mollab/doc2mol/extract/jobs/${jobId}`),

  listDoc2MolExtractions: (limit = 30) =>
    request<Doc2MolExtractionSummary[]>(`/api/mollab/doc2mol/extractions?limit=${limit}`),

  getDoc2MolExtraction: (extractionId: number) =>
    request<Doc2MolExtractResponse>(`/api/mollab/doc2mol/extractions/${extractionId}`),

  deleteDoc2MolExtraction: (extractionId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/doc2mol/extractions/${extractionId}`, {
      method: "DELETE",
    }),

  repairDoc2MolExtraction: (extractionId: number, payload: Doc2MolRepairRequest) =>
    request<Doc2MolExtractResponse>(`/api/mollab/doc2mol/extractions/${extractionId}/repair`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  analyzeDoc2MolExtraction: (extractionId: number, forceAdmet = false) =>
    request<Doc2MolSarAnalyticsResponse>(
      `/api/mollab/doc2mol/extractions/${extractionId}/analyze?force_admet=${forceAdmet ? "true" : "false"}`,
      {
        method: "POST",
        timeoutMs: 120_000,
      }
    ),

  downloadDoc2MolExport: async (
    extractionId: number,
    format: "sdf" | "csv",
    include3d = false,
    filenameBase = "doc2mol_series"
  ) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const resp = await fetch(
        `/api/mollab/doc2mol/extractions/${extractionId}/export?format=${format}&include_3d=${include3d ? "true" : "false"}`,
        { signal: controller.signal }
      );
      if (!resp.ok) {
        let detail = `Export failed (${resp.status})`;
        try {
          const data = await resp.json();
          if (typeof data.detail === "string" && data.detail) detail = data.detail;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      const text = await resp.text();
      const mime = format === "csv" ? "text/csv;charset=utf-8" : "chemical/x-mdl-sdfile";
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "doc2mol_series";
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      clearTimeout(timer);
    }
  },

  buildLiteratureDossier: (payload: { query: string; smiles?: string; force?: boolean }) =>
    request<LiteratureDossierResponse>("/api/mollab/literature/dossier", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  rerankLiterature: (payload: LiteratureRerankRequest) =>
    request<LiteratureRerankResponse>("/api/mollab/literature/rerank", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  getLatestLiteratureDossier: (smiles: string, query?: string) => {
    const params = new URLSearchParams();
    if (smiles.trim()) params.set("smiles", smiles.trim());
    if (query?.trim()) params.set("query", query.trim());
    return request<LiteratureDossierResponse | null>(
      `/api/mollab/literature/dossier/latest?${params.toString()}`
    );
  },

  getChemistryPulseSources: () =>
    request<ChemistryPulseSourcesResponse>("/api/mollab/literature/pulse/sources"),

  getChemistryPulse: (opts?: {
    category?: string;
    source_id?: string;
    q?: string;
    limit?: number;
    force?: boolean;
  }) => {
    const params = new URLSearchParams();
    if (opts?.category) params.set("category", opts.category);
    if (opts?.source_id) params.set("source_id", opts.source_id);
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.limit) params.set("limit", String(opts.limit));
    if (opts?.force) params.set("force", "true");
    return request<ChemistryPulseResponse>(
      `/api/mollab/literature/pulse?${params.toString()}`,
      { timeoutMs: 30_000 }
    );
  },

  // ── MedChem Agent Endpoints ────────────────────────────────────────────────

  listAgentThreads: () =>
    request<AgentThreadSummary[]>("/api/mollab/agent/threads"),

  getAgentThread: (threadId: number) =>
    request<AgentThreadDetailResponse>(`/api/mollab/agent/threads/${threadId}`),

  renameAgentThread: (threadId: number, title: string) =>
    request<AgentThreadSummary>(`/api/mollab/agent/threads/${threadId}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),

  deleteAgentThread: (threadId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/agent/threads/${threadId}`, {
      method: "DELETE",
    }),

  chatWithAgent: (payload: {
    message: string;
    thread_id?: number | null;
    active_smiles?: string | null;
    active_name?: string | null;
    domain_profile?: DomainProfileId;
    learning_mode?: boolean;
    llm_provider?: AgentLlmProviderChoice | null;
  }) =>
    request<AgentChatResponse>("/api/mollab/agent/chat", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 240_000,
    }),

  // ── Phase 5 Endpoints (Deep Research, Decisions, Embedding 2, RTX 5090 Engines & Co-Folding) ──

  startDeepResearch: (payload: { query: string; smiles?: string; mode?: "standard" | "max" }) =>
    request<DeepResearchJobResponse>("/api/mollab/literature/deep-research", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 45_000,
    }),

  listDeepResearchJobs: (limit = 20) =>
    request<DeepResearchJobResponse[]>(`/api/mollab/literature/deep-research?limit=${limit}`),

  pollDeepResearchJob: (jobId: number) =>
    request<DeepResearchJobResponse>(`/api/mollab/literature/deep-research/${jobId}`),

  runCalibratedTriage: (payload: {
    compounds: { name?: string; smiles: string }[];
    objective?: string;
    reference_smiles?: string;
    force?: boolean;
  }) =>
    request<CalibratedTriageResponse>("/api/mollab/triage/calibrated", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  getMemoryStatus: () => request<MemoryStatusResponse>("/api/mollab/memory/status"),

  reindexMemory: (force = false) =>
    request<MemoryReindexResponse>(`/api/mollab/memory/reindex?force=${force ? "true" : "false"}`, {
      method: "POST",
      timeoutMs: 180_000,
    }),

  searchMemory: (payload: {
    query?: string;
    smiles?: string;
    limit?: number;
    auto_index?: boolean;
    mode?: "semantic" | "scaffold_hop";
    entity_types?: string[];
    project_id?: number | null;
  }) =>
    request<MemorySearchResponse>("/api/mollab/memory/search", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  getGpuEnginesStatus: () =>
    request<GpuEnginesStatusResponse>("/api/mollab/gpu-engines/status"),

  unloadGpuModels: () =>
    request<{ unloaded_model?: string | null; vram_free_gb?: number | null }>("/api/mollab/gpu-engines/unload", {
      method: "POST",
    }),

  runTxGemmaConsensus: (payload: {
    smiles: string;
    endpoints?: string[];
    allow_gemini_second_opinion?: boolean;
    force?: boolean;
  }) =>
    request<TxGemmaConsensusResponse>("/api/mollab/txgemma/consensus", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 240_000,
    }),

  runCellGemmaPerturbation: (payload: {
    smiles: string;
    cell_line?: string;
    dose_um?: number;
    allow_gemini_estimate?: boolean;
    force?: boolean;
  }) =>
    request<CellGemmaPerturbationResponse>("/api/mollab/cellgemma/perturbation", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 240_000,
    }),

  prepareCofolding: (payload: {
    pdb_id?: string;
    protein_sequence?: string;
    ligand_smiles: string;
    ligand_name?: string;
    target_name?: string;
  }) =>
    request<CofoldingPrepareResponse>("/api/mollab/cofolding/prepare", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 45_000,
    }),

  runCofolding: (payload: {
    pdb_id?: string;
    protein_sequence?: string;
    ligand_smiles: string;
    ligand_name?: string;
    target_name?: string;
    engine?: string;
  }) =>
    request<CofoldingJobResponse>("/api/mollab/cofolding/run", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 300_000,
    }),

  importCofoldingResult: (payload: {
    file: File;
    ligandSmiles: string;
    targetName?: string;
    engine?: string;
    pdbId?: string;
    ligandName?: string;
    iptm?: number | null;
    plddt?: number | null;
    affinityPred?: number | null;
  }) => {
    const fd = new FormData();
    fd.append("file", payload.file);
    fd.append("ligand_smiles", payload.ligandSmiles);
    if (payload.targetName) fd.append("target_name", payload.targetName);
    if (payload.engine) fd.append("engine", payload.engine);
    if (payload.pdbId) fd.append("pdb_id", payload.pdbId);
    if (payload.ligandName) fd.append("ligand_name", payload.ligandName);
    if (payload.iptm != null) fd.append("iptm", String(payload.iptm));
    if (payload.plddt != null) fd.append("plddt", String(payload.plddt));
    if (payload.affinityPred != null) fd.append("affinity_pred", String(payload.affinityPred));
    return request<CofoldingJobResponse>("/api/mollab/cofolding/import", {
      method: "POST",
      body: fd,
      timeoutMs: 120_000,
    });
  },

  listCofoldingJobs: (limit = 20) =>
    request<CofoldingJobResponse[]>(`/api/mollab/cofolding/jobs?limit=${limit}`),

  listCofoldingSelectivityPairs: () =>
    request<CofoldingSelectivityPairPreset[]>("/api/mollab/cofolding/selectivity-pairs"),

  runCofoldingSelectivityPair: (payload: {
    ligand_smiles: string;
    ligand_name?: string;
    target_pdb_id: string;
    offtarget_pdb_id?: string;
    engine?: string;
  }) =>
    request<CofoldingSelectivityPairResponse>("/api/mollab/cofolding/selectivity-pair", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 600_000,
    }),

  // ── Wide-Net Hit Discovery, BRICS, 3D USRCAT & Local QSAR ──────────────────

  generateBricsHops: (payload: { seed_smiles: string[]; max_generated?: number }) =>
    request<BricsHopResponse>("/api/mollab/discovery/brics", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  trainQsarModel: (payload: {
    name: string;
    target_name?: string;
    domain_profile?: DomainProfileId;
    doc2mol_extraction_ids?: number[];
    project_id?: number | null;
    custom_dataset_id?: number | null;
    labeled_text?: string;
    featurizer_key?: string;
    task_type?: string;
    target_units?: string;
    higher_is_better?: boolean | null;
    raw_file_text?: string;
    raw_file_name?: string;
    smiles_col?: string;
    name_col?: string;
    target_col?: string;
  }) =>
    request<QsarModelSummary>("/api/mollab/discovery/qsar/train", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  listQsarModels: () =>
    request<QsarModelSummary[]>("/api/mollab/discovery/qsar/models"),

  getQsarModelDetail: (modelId: number) =>
    request<QsarModelDetailResponse>(`/api/mollab/discovery/qsar/models/${modelId}`),

  predictWithQsar: (
    modelId: number,
    payload: { items: { name?: string; smiles: string }[]; render_svg?: boolean }
  ) =>
    request<QsarBatchPredictResponse>(`/api/mollab/discovery/qsar/${modelId}/predict`, {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  deleteQsarModel: (modelId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/discovery/qsar/models/${modelId}`, {
      method: "DELETE",
    }),

  getQsarActivityCliffs: (modelId: number, cliffThreshold = 0.8) =>
    request<QsarActivityCliffsResponse>(
      `/api/mollab/discovery/qsar/${modelId}/cliffs?cliff_threshold=${cliffThreshold}`
    ),

  listMoaGroups: (system?: string) =>
    request<MoaGroupItem[]>(
      `/api/mollab/discovery/moa-groups${system ? `?system=${encodeURIComponent(system)}` : ""}`
    ),

  runWideNetScreen: (payload: {
    file?: File | null;
    runName?: string;
    domainProfile?: DomainProfileId;
    includeStarterLibrary?: boolean;
    includeLocalAgroPool?: boolean;
    sourceProjectId?: number | null;
    customDatasetIds?: number[];
    customDatasetLimit?: number;
    moaGroupCode?: string;
    rawSmilesText?: string;
    publicQuery?: string;
    publicLimit?: number;
    bricsSeedSmiles?: string[];
    bricsMaxGenerated?: number;
    referenceSmiles?: string;
    use3dUsrcat?: boolean;
    excludeDoc2molIds?: number[];
    excludeSmiles?: string[];
    filterPatentOverlaps?: boolean;
    patentTanimotoCutoff?: number;
    qsarModelId?: number | null;
    runAdmet?: boolean;
    topN?: number;
    alertSuites?: string[];
    pruneHighAlerts?: boolean;
    pruneEcotoxHazards?: boolean;
    prunePmtVpvm?: boolean;
    pruneTfaTriazole?: boolean;
    pruneEuNonApprovable?: boolean;
    maxPerScaffold?: number;
    rewardScaffoldHops?: boolean;
    skipMoaPublicHarvest?: boolean;
    workingSetItems?: { name: string; smiles: string }[];
    requiredSmarts?: string;
    customMwMin?: number | null;
    customMwMax?: number | null;
    customClogpMin?: number | null;
    customClogpMax?: number | null;
    customTpsaMax?: number | null;
    pruneInPlantaBottlenecks?: boolean;
    pruneHighHerg?: boolean;
    pruneHighDiliAmes?: boolean;
    requireCnsMpo4?: boolean;
    pruneEmaEraRisk?: boolean;
    rankingMode?: "composite" | "active_learning";
    alStrategy?: "exploit" | "balanced" | "explore";
    enrichCtxTopHits?: boolean;
    ctxTopN?: number;
  }) => {
    const fd = new FormData();
    if (payload.file) fd.append("file", payload.file);
    if (payload.runName) fd.append("run_name", payload.runName);
    fd.append("domain_profile", payload.domainProfile || "agro_herbicide");
    fd.append("include_starter_library", payload.includeStarterLibrary === false ? "false" : "true");
    fd.append("include_local_agro_pool", payload.includeLocalAgroPool ? "true" : "false");
    if (payload.sourceProjectId != null) {
      fd.append("source_project_id", String(payload.sourceProjectId));
    }
    if (payload.customDatasetIds && payload.customDatasetIds.length > 0) {
      fd.append("custom_dataset_ids", payload.customDatasetIds.join(","));
    }
    if (payload.customDatasetLimit != null) {
      fd.append("custom_dataset_limit", String(payload.customDatasetLimit));
    }
    if (payload.moaGroupCode) fd.append("moa_group_code", payload.moaGroupCode);
    if (payload.rawSmilesText) fd.append("raw_smiles_text", payload.rawSmilesText);
    if (payload.publicQuery) fd.append("public_query", payload.publicQuery);
    if (payload.publicLimit != null) fd.append("public_limit", String(payload.publicLimit));
    if (payload.bricsSeedSmiles && payload.bricsSeedSmiles.length > 0) {
      fd.append("brics_seed_smiles", payload.bricsSeedSmiles.join("\n"));
    }
    if (payload.bricsMaxGenerated != null) {
      fd.append("brics_max_generated", String(payload.bricsMaxGenerated));
    }
    if (payload.referenceSmiles) fd.append("reference_smiles", payload.referenceSmiles);
    fd.append("use_3d_usrcat", payload.use3dUsrcat === false ? "false" : "true");
    if (payload.excludeDoc2molIds && payload.excludeDoc2molIds.length > 0) {
      fd.append("exclude_doc2mol_ids", payload.excludeDoc2molIds.join(","));
    }
    if (payload.excludeSmiles && payload.excludeSmiles.length > 0) {
      fd.append("exclude_smiles", payload.excludeSmiles.join("\n"));
    }
    fd.append("filter_patent_overlaps", payload.filterPatentOverlaps ? "true" : "false");
    if (payload.patentTanimotoCutoff != null) {
      fd.append("patent_tanimoto_cutoff", String(payload.patentTanimotoCutoff));
    }
    if (payload.qsarModelId != null) {
      fd.append("qsar_model_id", String(payload.qsarModelId));
    }
    fd.append("run_admet", payload.runAdmet === false ? "false" : "true");
    if (payload.topN != null) fd.append("top_n", String(payload.topN));
    if (payload.alertSuites && payload.alertSuites.length > 0) {
      fd.append("alert_suites", payload.alertSuites.join(","));
    }
    fd.append("prune_high_alerts", payload.pruneHighAlerts ? "true" : "false");
    fd.append("prune_ecotox_hazards", payload.pruneEcotoxHazards ? "true" : "false");
    fd.append("prune_pmt_vpvm", payload.prunePmtVpvm ? "true" : "false");
    fd.append("prune_tfa_triazole", payload.pruneTfaTriazole ? "true" : "false");
    fd.append("prune_eu_non_approvable", payload.pruneEuNonApprovable ? "true" : "false");
    if (payload.maxPerScaffold != null) fd.append("max_per_scaffold", String(payload.maxPerScaffold));
    fd.append("reward_scaffold_hops", payload.rewardScaffoldHops ? "true" : "false");
    if (payload.skipMoaPublicHarvest != null) {
      fd.append("skip_moa_public_harvest", payload.skipMoaPublicHarvest ? "true" : "false");
    }
    if (payload.workingSetItems && payload.workingSetItems.length > 0) {
      fd.append("working_set_json", JSON.stringify(payload.workingSetItems));
    }
    if (payload.requiredSmarts && payload.requiredSmarts.trim()) {
      fd.append("required_smarts", payload.requiredSmarts.trim());
    }
    if (payload.customMwMin != null && !Number.isNaN(payload.customMwMin)) {
      fd.append("custom_mw_min", String(payload.customMwMin));
    }
    if (payload.customMwMax != null && !Number.isNaN(payload.customMwMax)) {
      fd.append("custom_mw_max", String(payload.customMwMax));
    }
    if (payload.customClogpMin != null && !Number.isNaN(payload.customClogpMin)) {
      fd.append("custom_clogp_min", String(payload.customClogpMin));
    }
    if (payload.customClogpMax != null && !Number.isNaN(payload.customClogpMax)) {
      fd.append("custom_clogp_max", String(payload.customClogpMax));
    }
    if (payload.customTpsaMax != null && !Number.isNaN(payload.customTpsaMax)) {
      fd.append("custom_tpsa_max", String(payload.customTpsaMax));
    }
    fd.append("prune_in_planta_bottlenecks", payload.pruneInPlantaBottlenecks ? "true" : "false");
    fd.append("prune_high_herg", payload.pruneHighHerg ? "true" : "false");
    fd.append("prune_high_dili_ames", payload.pruneHighDiliAmes ? "true" : "false");
    fd.append("require_cns_mpo_4", payload.requireCnsMpo4 ? "true" : "false");
    fd.append("prune_ema_era_risk", payload.pruneEmaEraRisk ? "true" : "false");
    if (payload.rankingMode) fd.append("ranking_mode", payload.rankingMode);
    if (payload.alStrategy) fd.append("al_strategy", payload.alStrategy);
    if (payload.enrichCtxTopHits) fd.append("enrich_ctx_top_hits", "true");
    if (payload.ctxTopN != null) fd.append("ctx_top_n", String(payload.ctxTopN));
    return request<WideNetScreenResponse>("/api/mollab/discovery/screen", {
      method: "POST",
      body: fd,
      timeoutMs: 180_000,
    });
  },
};
