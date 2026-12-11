import { request } from "../../core/http";
import {
  exportPortableWorkspaceJson,
  getPortablePackInfo,
  importPortableWorkspaceJson,
  localMolLabApi,
  renderLocalDossierHtml,
  restoreSamplePack,
  startCleanWorkspace,
} from "./standalone/localApi";
import type {
  AgentChatResponse,
  AgentThreadDetailResponse,
  AgentThreadSummary,
  AlertScreenResponse,
  BricsHopResponse,
  CacheClearResponse,
  CachedPanelsResponse,
  CacheStatsResponse,
  CalibratedTriageResponse,
  CellGemmaPerturbationResponse,
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  CompareResponse,
  CompoundProfileResponse,
  CompoundRecord,
  ConformersResponse,
  CropHazardDatasetsResponse,
  CustomAlertRecord,
  DeepResearchJobResponse,
  DiscoveryRunSummary,
  DockingResistanceScanResponse,
  DockingResponse,
  DockingTargetItem,
  Doc2MolExtractJobStatus,
  Doc2MolExtractResponse,
  Doc2MolExtractionSummary,
  Doc2MolRepairRequest,
  Doc2MolSarAnalyticsResponse,
  DomainProfileId,
  EngineStatusResponse,
  EnumerateResponse,
  EnumerationPresetsResponse,
  EnvFateAssessmentResponse,
  ExplainResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  HazardDatasetsStatusResponse,
  LeadOptLoopResponse,
  LiteratureDossierResponse,
  MedChemCopilotResponse,
  MemoryReindexResponse,
  MemorySearchResponse,
  MemoryStatusResponse,
  MetabolitesResponse,
  MoaDeepResponse,
  MoaGroupItem,
  PbpkOverlayResponse,
  PbpkResponse,
  ProjectRecord,
  QsarActivityCliffsResponse,
  QsarModelSummary,
  ReadAcrossResponse,
  ResolveNameResponse,
  RetrosynthesisResponse,
  SelectivityPanelResponse,
  SketchGraphResponse,
  TargetSelectivityResponse,
  TxGemmaConsensusResponse,
  WideNetScreenResponse,
} from "./types";

export const DOMAIN_PROFILES: {
  id: DomainProfileId;
  shortLabel: string;
  label: string;
  defaultObjective: string;
}[] = [
  {
    id: "agro_herbicide",
    shortLabel: "Herbicide",
    label: "Crop · Herbicide",
    defaultObjective:
      "Optimize phloem/xylem plant systemicity and Tice herbicide window while keeping low soil leaching (log Koc >= 1.8) and high mammalian safety",
  },
  {
    id: "agro_fungicide",
    shortLabel: "Fungicide",
    label: "Crop · Fungicide",
    defaultObjective:
      "Optimize Tice fungicide compliance and translaminar/xylem mobility while avoiding mammalian toxicity (AMES/DILI/LD50) and high aquatic BCF",
  },
  {
    id: "agro_insecticide",
    shortLabel: "Insecticide",
    label: "Crop · Insecticide",
    defaultObjective:
      "Optimize Tice insecticide cuticular permeation and potency window while maximizing mammalian safety margin and limiting aquatic bioaccumulation",
  },
  {
    id: "pharma",
    shortLabel: "Pharma",
    label: "Pharma (Human Oral)",
    defaultObjective: "Improve oral bioavailability, reduce hERG & DILI toxicity risk, and maintain balanced QED/SA",
  },
];

export const EXAMPLE_AGRO_ACTIVES: {
  name: string;
  smiles: string;
  tag: string;
  domainProfile: DomainProfileId;
}[] = [
  {
    name: "Mesotrione",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    tag: "Herbicide · HPPD",
    domainProfile: "agro_herbicide",
  },
  {
    name: "2,4-D",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    tag: "Herbicide · Phloem Acid",
    domainProfile: "agro_herbicide",
  },
  {
    name: "Azoxystrobin",
    smiles: "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
    tag: "Fungicide · QoI",
    domainProfile: "agro_fungicide",
  },
  {
    name: "Fluxapyroxad",
    smiles: "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1",
    tag: "Fungicide · SDHI",
    domainProfile: "agro_fungicide",
  },
  {
    name: "Chlorantraniliprole",
    smiles: "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl",
    tag: "Insecticide · RyR",
    domainProfile: "agro_insecticide",
  },
];

export const EXAMPLE_DRUGS: { name: string; smiles: string; tag: string }[] = [
  {
    name: "Caffeine",
    smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
    tag: "CNS / Neutral",
  },
  {
    name: "Ibuprofen",
    smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    tag: "NSAID / Acid",
  },
  {
    name: "Metoprolol",
    smiles: "COCCc1ccc(OCC(O)CNC(C)C)cc1",
    tag: "Beta-Blocker / Base",
  },
  {
    name: "Atorvastatin",
    smiles: "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O",
    tag: "Statin / Acid",
  },
  {
    name: "Imatinib",
    smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    tag: "Kinase Inhibitor / Base",
  },
  {
    name: "Sildenafil",
    smiles: "CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12",
    tag: "PDE5 / Basic",
  },
  {
    name: "Aspirin",
    smiles: "CC(=O)Oc1ccccc1C(=O)O",
    tag: "Salicylate / Acid",
  },
];

export const IS_STANDALONE =
  import.meta.env.VITE_STANDALONE === "true" ||
  (typeof window !== "undefined" && window.location.protocol === "file:");

export const serverMolLabApi = {
  getStatus: () => request<EngineStatusResponse>("/api/mollab/status"),

  resolveName: (q: string) =>
    request<ResolveNameResponse>(`/api/mollab/resolve?q=${encodeURIComponent(q)}`),

  profileCompound: (payload: {
    smiles: string;
    name?: string;
    include_admet?: boolean;
    force_admet?: boolean;
    domain_profile?: DomainProfileId;
    alert_suites?: string[];
  }) =>
    request<CompoundProfileResponse>("/api/mollab/profile", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  runPbpk: (payload: {
    smiles: string;
    name?: string;
    dose_mg?: number;
    route?: string;
    infusion_hours?: number;
    interval_hours?: number;
    num_doses?: number;
    sim_hours?: number;
    body_weight_kg?: number;
    use_admet_priors?: boolean;
    fup?: number | null;
    cl_int_ul_min_mg?: number | null;
    ka_per_hr?: number | null;
    fa?: number | null;
    rbp?: number | null;
    pka?: number | null;
    ionization_type?: string | null;
    renal_gfr_scale?: number;
    ddi_mode?: string;
    hepatic_impairment?: string;
    renal_impairment?: string;
    food_state?: string;
    mec_ng_ml?: number | null;
    mtc_ng_ml?: number | null;
    save_run?: boolean;
    compound_id?: number | null;
  }) =>
    request<PbpkResponse>("/api/mollab/pbpk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  runPbpkOverlay: (payload: {
    compounds: { smiles: string; name?: string }[];
    dose_mg?: number;
    route?: string;
    infusion_hours?: number;
    interval_hours?: number;
    num_doses?: number;
    sim_hours?: number;
    body_weight_kg?: number;
    use_admet_priors?: boolean;
  }) =>
    request<PbpkOverlayResponse>("/api/mollab/pbpk/overlay", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  compare: (payload: {
    compounds: { name?: string; smiles: string }[];
    reference_index?: number;
    include_admet?: boolean;
    include_pbpk?: boolean;
    dose_mg?: number;
    route?: string;
    domain_profile?: DomainProfileId;
  }) =>
    request<CompareResponse>("/api/mollab/compare", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  getCachedPanels: (smiles: string) =>
    request<CachedPanelsResponse>(`/api/mollab/cached-panels?smiles=${encodeURIComponent(smiles)}`),

  readAcross: (payload: {
    smiles: string;
    min_similarity?: number;
    limit?: number;
    include_chembl?: boolean;
    force?: boolean;
  }) =>
    request<ReadAcrossResponse>("/api/mollab/read-across", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  optimizeWithAi: (payload: {
    smiles: string;
    objective?: string;
    use_deep_reasoning?: boolean;
    force?: boolean;
  }) =>
    request<MedChemCopilotResponse>("/api/mollab/ai/optimize", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: payload.use_deep_reasoning ? 150_000 : 60_000,
    }),

  listProjects: () => request<ProjectRecord[]>("/api/mollab/projects"),

  createProject: (payload: { name: string; target_name?: string; description?: string }) =>
    request<ProjectRecord>("/api/mollab/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/projects/${projectId}`, {
      method: "DELETE",
    }),

  listCompounds: (projectId?: number | null, q = "") => {
    const qs = new URLSearchParams();
    if (projectId != null) qs.set("project_id", String(projectId));
    if (q.trim()) qs.set("q", q.trim());
    return request<CompoundRecord[]>(`/api/mollab/compounds?${qs.toString()}`);
  },

  saveCompound: (payload: {
    project_id?: number | null;
    name?: string;
    smiles: string;
    notes?: string;
    tags?: string[];
    experimental?: Record<string, any>;
    include_admet?: boolean;
  }) =>
    request<CompoundRecord>("/api/mollab/compounds", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCompound: (
    compoundId: number,
    payload: {
      name?: string;
      project_id?: number;
      notes?: string;
      tags?: string[];
      experimental?: Record<string, any>;
    }
  ) =>
    request<CompoundRecord>(`/api/mollab/compounds/${compoundId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteCompound: (compoundId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/compounds/${compoundId}`, {
      method: "DELETE",
    }),

  // ── Phase 2 Endpoints ──────────────────────────────────────────────────────

  getSketchGraph: (smiles: string) =>
    request<SketchGraphResponse>("/api/mollab/sketch/graph", {
      method: "POST",
      body: JSON.stringify({ smiles }),
    }),

  mutateSketch: (payload: {
    smiles: string;
    action: string;
    atom_idx?: number;
    target_atom_idx?: number;
    value?: string;
  }) =>
    request<SketchGraphResponse>("/api/mollab/sketch/mutate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  explainCompound: (payload: { smiles: string; mode: string; endpoint?: string }) =>
    request<ExplainResponse>("/api/mollab/explain", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  predictMetabolites: (payload: {
    smiles: string;
    include_admet?: boolean;
    max_metabolites?: number;
    force?: boolean;
  }) =>
    request<MetabolitesResponse>("/api/mollab/metabolites", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateConformers: (payload: { smiles: string; num_confs?: number }) =>
    request<ConformersResponse>("/api/mollab/conformers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listDockingTargets: () =>
    request<DockingTargetItem[]>("/api/mollab/docking/targets"),

  runDocking: (payload: {
    smiles: string;
    pdb_id: string;
    num_poses?: number;
    conformer_count?: number;
    box_size?: number;
    center?: number[];
    force?: boolean;
  }) =>
    request<DockingResponse>("/api/mollab/docking/run", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  runSelectivityPanel: (payload: {
    smiles: string;
    conformer_count?: number;
    box_size?: number;
    force?: boolean;
    domain_profile?: DomainProfileId;
  }) =>
    request<SelectivityPanelResponse>("/api/mollab/docking/selectivity", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  getEnumerationPresets: () =>
    request<EnumerationPresetsResponse>("/api/mollab/enumerate/presets"),

  enumerateRGroups: (payload: {
    core_smiles: string;
    r1_groups: string[];
    r2_groups?: string[];
    max_compounds?: number;
  }) =>
    request<EnumerateResponse>("/api/mollab/enumerate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  downloadSdf: async (compounds: { name?: string; smiles: string }[], include3d = true) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const resp = await fetch("/api/mollab/export/sdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ compounds, include_3d: include3d }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        let detail = `SDF export failed (${resp.status})`;
        try {
          const data = await resp.json();
          if (typeof data.detail === "string" && data.detail) detail = data.detail;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      const text = await resp.text();
      const blob = new Blob([text], { type: "chemical/x-mdl-sdfile" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "mollab_structures.sdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new Error("SDF export timed out");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },

  // ── Phase 4 Endpoints ──────────────────────────────────────────────────────

  runLeadOptLoop: (payload: {
    smiles: string;
    name?: string;
    domain_profile?: DomainProfileId;
    objective?: string;
    generations?: number;
    candidates_per_gen?: number;
    include_docking?: boolean;
    docking_pdb_id?: string;
    target_herg_max?: number;
    target_dili_max?: number;
    target_f_min?: number;
    target_cns_mpo_min?: number | null;
    use_deep_reasoning?: boolean;
    enforce_reg_safe_gates?: boolean;
    avoid_pmt_vpvm?: boolean;
    avoid_tfa_triazole?: boolean;
    max_gus?: number;
    force?: boolean;
  }) =>
    request<LeadOptLoopResponse>("/api/mollab/optimize/loop", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: payload.use_deep_reasoning ? 300_000 : 240_000,
    }),

  getLatestLeadOpt: (smiles: string) =>
    request<LeadOptLoopResponse | null>(
      `/api/mollab/optimize/latest?smiles=${encodeURIComponent(smiles)}`
    ),

  planRetrosynthesis: (payload: {
    smiles: string;
    name?: string;
    max_steps?: number;
    use_deep_reasoning?: boolean;
    force?: boolean;
  }) =>
    request<RetrosynthesisResponse>("/api/mollab/retrosynthesis", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: payload.use_deep_reasoning ? 150_000 : 120_000,
    }),

  getLatestRetrosynthesis: (smiles: string) =>
    request<RetrosynthesisResponse | null>(
      `/api/mollab/retrosynthesis/latest?smiles=${encodeURIComponent(smiles)}`
    ),

  extractSarDocument: (payload: {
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
    return request<Doc2MolExtractResponse>("/api/mollab/literature/extract", {
      method: "POST",
      body: fd,
      timeoutMs: payload.useDeepReasoning ? 330_000 : 180_000,
    });
  },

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

  getLatestLiteratureDossier: (smiles: string, query?: string) => {
    const params = new URLSearchParams();
    if (smiles.trim()) params.set("smiles", smiles.trim());
    if (query?.trim()) params.set("query", query.trim());
    return request<LiteratureDossierResponse | null>(
      `/api/mollab/literature/dossier/latest?${params.toString()}`
    );
  },

  // ── MedChem Agent Endpoints ────────────────────────────────────────────────

  listAgentThreads: () =>
    request<AgentThreadSummary[]>("/api/mollab/agent/threads"),

  getAgentThread: (threadId: number) =>
    request<AgentThreadDetailResponse>(`/api/mollab/agent/threads/${threadId}`),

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

  searchMemory: (payload: { query?: string; smiles?: string; limit?: number; auto_index?: boolean }) =>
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
    labeled_text?: string;
  }) =>
    request<QsarModelSummary>("/api/mollab/discovery/qsar/train", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  listQsarModels: () =>
    request<QsarModelSummary[]>("/api/mollab/discovery/qsar/models"),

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
  }) => {
    const fd = new FormData();
    if (payload.file) fd.append("file", payload.file);
    if (payload.runName) fd.append("run_name", payload.runName);
    fd.append("domain_profile", payload.domainProfile || "agro_herbicide");
    fd.append("include_starter_library", payload.includeStarterLibrary === false ? "false" : "true");
    fd.append("include_local_agro_pool", payload.includeLocalAgroPool ? "true" : "false");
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
    return request<WideNetScreenResponse>("/api/mollab/discovery/screen", {
      method: "POST",
      body: fd,
      timeoutMs: 180_000,
    });
  },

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
};

export const mollabApi: typeof serverMolLabApi = IS_STANDALONE ? localMolLabApi : serverMolLabApi;

export { getPortablePackInfo };

export function openDossierPack(projectId?: number | ""): void {
  if (IS_STANDALONE) {
    const htmlStr = renderLocalDossierHtml();
    const win = window.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(htmlStr);
      win.document.close();
    }
    return;
  }
  const qs = typeof projectId === "number" ? `?project_id=${projectId}` : "";
  window.open(`/api/mollab/export/dossier-pack${qs}`, "_blank", "noopener");
}

export function downloadWorkspaceSnapshot(): void {
  const jsonText = exportPortableWorkspaceJson();
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mollab-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importWorkspaceSnapshot(file: File): Promise<void> {
  const text = await file.text();
  importPortableWorkspaceJson(text);
}

export function restorePortablePack(): void {
  restoreSamplePack();
}

export function startCleanPortableWorkspace(): void {
  startCleanWorkspace();
}
