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
  AgentLlmProviderChoice,
  AgentThreadDetailResponse,
  AgentThreadSummary,
  AlertScreenResponse,
  AnalyticalBundleResponse,
  AssayFeedbackImportResponse,
  BenchBufferRecipeResponse,
  BenchPresetsResponse,
  BenchStockRecipeResponse,
  BenchTitrationResponse,
  BenchCalibrationResponse,
  BenchKineticsResponse,
  BricsHopResponse,
  BioisostereResponse,
  DmtaParityResponse,
  HplcScoutResponse,
  HrmsWatchlistResponse,
  LeadLabHistoryResponse,
  LeadTriageResponse,
  AdmeAssayRequest,
  AdmeAssayResponse,
  EnvFateAssayRequest,
  EnvFateAssayResponse,
  FormulationRequest,
  FormulationResponse,
  PlatePotencyAssayRequest,
  PlatePotencyAssayResponse,
  RGroupSarItemInput,
  RGroupSarPreset,
  RGroupSarResponse,
  WetlabAssayPresetsResponse,
  StructureSearchRequest,
  StructureSearchResponse,
  CacheClearResponse,
  CachedPanelsResponse,
  CacheStatsResponse,
  CalibratedTriageResponse,
  CellGemmaPerturbationResponse,
  ChemistryPulseResponse,
  ChemistryPulseSourcesResponse,
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  CompareResponse,
  CompoundExperimentalEvidenceResponse,
  CompoundProfileResponse,
  CompoundRecord,
  ConformersResponse,
  CropHazardDatasetsResponse,
  CropSelectivityResponse,
  CustomAlertRecord,
  CustomDatasetPreviewResponse,
  CustomDatasetRecord,
  CustomDatasetSearchResponse,
  CustomDatasetsListResponse,
  DeepResearchJobResponse,
  DiscoveryRunSummary,
  DockingBatchResponse,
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
  ExperimentalQsarExtractResponse,
  ExplainResponse,
  FeaturizerBenchmarkResponse,
  FeaturizersStatusResponse,
  FormulationTankMixResponse,
  GisBenchmarkSitePreset,
  GisFieldSiteResult,
  GisFieldTrialRequest,
  GisFieldTrialResponse,
  GisSiteProbeRequest,
  KinomeKinaseRequest,
  KinomeKinaseResponse,
  KinomePresetsResponse,
  KinomeProteinRequest,
  KinomeProteinResponse,
  FukuiMatchResponse,
  FunctionalGroupsResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  HazardDatasetsStatusResponse,
  InstrumentAnalysisResponse,
  IuclidDossierSummary,
  IuclidImportResponse,
  IuclidStudyRecord,
  LeadOptLoopResponse,
  LiteratureDossierResponse,
  LiteratureRerankRequest,
  LiteratureRerankResponse,
  MedChemCopilotResponse,
  MemoryReindexResponse,
  MemorySearchResponse,
  MemoryStatusResponse,
  MetabolitesResponse,
  MoaDeepResponse,
  MoaGroupItem,
  MysteryCheckResponse,
  MysteryPuzzleItem,
  NotebookEntryRecord,
  NotebookMetricItem,
  NotebookMoleculeAttachment,
  OecdAssessResponse,
  OecdDegradateGenotoxResponse,
  OecdGroupingResponse,
  OecdQsarApplyResponse,
  OecdQsarListResponse,
  OecdToolboxStatusResponse,
  OecdWorkflowRunResponse,
  PbpkOverlayResponse,
  PbpkResponse,
  PharmaPopulationsResponse,
  PharmaTranslationResponse,
  PharmacophoreExtractResponse,
  PharmacophoreFeatureItem,
  PharmacophoreScreenResponse,
  PhysOrgOverviewResponse,
  PhysOrgPresetItem,
  MdEngineStatusResponse,
  PoseStabilityResponse,
  PlantBiokineticsOverlayResponse,
  PlantBiokineticsResponse,
  PlantTranslationBenchmarkItem,
  PlantTranslationDiagnoseResponse,
  PlantTranslationGapResponse,
  PocketDetectResponse,
  PoseSanityResponse,
  ProMaskEnumResponse,
  ProjectRecord,
  QsarActivityCliffsResponse,
  QsarAuditDatasetResponse,
  ActiveLearningBatchResponse,
  NmrImpuritiesResponse,
  QnmrPurityResponse,
  NmrRankCandidatesResponse,
  TlcSimulateResponse,
  QsarBatchPredictResponse,
  QsarModelDetailResponse,
  QsarModelSummary,
  QuantumIrResponse,
  QuantumOrbitalsResponse,
  QuantumProfileResponse,
  ReactionPresetItem,
  ReactionQuizCheckResponse,
  ReactionQuizItem,
  ReactionReagentItem,
  ReactionSimulateResponse,
  ReactionTemplateMeta,
  ReadAcrossResponse,
  ResistanceDurabilityResponse,
  ResolveNameResponse,
  RetrosynthesisResponse,
  SelectivityPanelResponse,
  SketchGraphResponse,
  SoilLeachingResponse,
  SpectraPresetsResponse,
  StarterDeckItem,
  StarterDeckResponse,
  StructureOcrResponse,
  StructureOcrStatusResponse,
  TargetSelectivityResponse,
  TorsionScanResponse,
  TxGemmaConsensusResponse,
  WideNetScreenResponse,
  ZenodoInspectResponse,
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
  {
    id: "pharma_cns",
    shortLabel: "Pharma CNS",
    label: "Pharma · CNS / BBB",
    defaultObjective:
      "Maximize Pfizer CNS MPO (>= 4.5) and BBB brain penetration (TPSA <= 75, low P-gp efflux) while clearing hERG/DILI safety",
  },
  {
    id: "pharma_oncology",
    shortLabel: "Oncology",
    label: "Pharma · Oncology / bRo5",
    defaultObjective:
      "Optimize kinase/targeted-oncology potency envelope (bRo5 MW <= 650, TPSA <= 150), oral absorption, and mutant resistance durability while lowering hERG/DILI liability",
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
    name: "Donepezil",
    smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
    tag: "CNS AChE / Alzheimer's",
  },
  {
    name: "Vorinostat",
    smiles: "O=C(CCCCCCC(=O)Nc1ccccc1)NO",
    tag: "HDAC2 / Oncology",
  },
  {
    name: "Trimethoprim",
    smiles: "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC",
    tag: "Bacterial DHFR / AMR",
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
    compounds: {
      name?: string;
      smiles: string;
      measured_value?: number | null;
      measured_unit?: string | null;
      measured_label?: string | null;
    }[];
    reference_index?: number;
    include_admet?: boolean;
    include_pbpk?: boolean;
    dose_mg?: number;
    route?: string;
    domain_profile?: DomainProfileId;
    qsar_model_id?: number | null;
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

  runDockingBatch: (payload: {
    items: { smiles: string; name?: string }[];
    pdb_id: string;
    conformer_count?: number;
    box_size?: number;
    force?: boolean;
  }) =>
    request<DockingBatchResponse>("/api/mollab/docking/batch", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  detectProteinPockets: (payload: {
    pdb_id?: string;
    pdb_text?: string;
    max_pockets?: number;
    min_spheres?: number;
  }) =>
    request<PocketDetectResponse>("/api/mollab/docking/pockets/detect", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  extractPharmacophore: (payload: {
    smiles?: string;
    name?: string;
    molblock?: string;
  }) =>
    request<PharmacophoreExtractResponse>("/api/mollab/pharmacophore/extract", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  screenPharmacophore: (payload: {
    query_smiles: string;
    features: PharmacophoreFeatureItem[];
    pool_source?: string;
    custom_items?: { name?: string; smiles: string }[];
    tolerance_a?: number;
    max_hits?: number;
    project_id?: number;
  }) =>
    request<PharmacophoreScreenResponse>("/api/mollab/pharmacophore/screen", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  getMdEngineStatus: () =>
    request<MdEngineStatusResponse>("/api/mollab/docking/md-status"),

  computeQuantumProfile: (payload: {
    smiles: string;
    name?: string;
    solvent?: string;
    force?: boolean;
  }) =>
    request<QuantumProfileResponse>("/api/mollab/quantum", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  runPoseStabilityMd: (payload: {
    smiles: string;
    pdb_id: string;
    ligand_molblock?: string | null;
    ligand_name?: string;
    mutation?: string | null;
    duration_ps?: number;
    temperature_k?: number;
    n_frames?: number;
    pocket_radius_a?: number;
    center?: number[] | null;
    pdb_text?: string | null;
  }) =>
    request<PoseStabilityResponse>("/api/mollab/docking/md-stability", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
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
    qsar_model_id?: number | null;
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

  getLeadTriage: (smiles: string, name = "", domainProfile = "agro_herbicide") => {
    const qs = new URLSearchParams({
      smiles,
      name,
      domain_profile: domainProfile,
    });
    return request<LeadTriageResponse>(`/api/mollab/lead-opt/triage?${qs.toString()}`);
  },

  generateBioisosteres: (payload: {
    smiles: string;
    name?: string;
    domain_profile?: string;
    max_variants?: number;
  }) =>
    request<BioisostereResponse>("/api/mollab/lead-opt/bioisosteres", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getLeadLabHistory: (limit = 12) =>
    request<LeadLabHistoryResponse>(`/api/mollab/lead-opt/history?limit=${limit}`),

  planRetrosynthesis: (payload: {
    smiles: string;
    name?: string;
    max_steps?: number;
    use_deep_reasoning?: boolean;
    mode?: "ai" | "brics";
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

  simulateCropSelectivity: (payload: {
    smiles: string;
    name?: string;
    crop_id?: string;
    weed_id?: string;
    safener_id?: string;
    enzyme_ic50_nm?: number;
    crop_target_ic50_fold?: number;
    target_compartment?: string;
    target_tissue?: string;
    substrate_km_ratio?: number;
    application_mode?: string;
    spray_rate_g_ha?: number;
    adjuvant?: string;
  }) =>
    request<CropSelectivityResponse>("/api/mollab/plant/selectivity", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60_000,
    }),

  enumerateProMasks: (payload: {
    smiles: string;
    name?: string;
    enzyme_ic50_nm?: number;
    target_compartment?: string;
    target_tissue?: string;
    substrate_km_ratio?: number;
    application_mode?: string;
    spray_rate_g_ha?: number;
    adjuvant?: string;
  }) =>
    request<ProMaskEnumResponse>("/api/mollab/plant/pro-masks", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  downloadDownstreamPack: async (payload: {
    pack_type: "synthesis" | "cadd_physics" | "regulatory";
    compounds: { name?: string; smiles: string }[];
    pdb_id?: string;
    domain_profile?: string;
    application_rate_g_ha?: number;
  }): Promise<void> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180_000);
    try {
      const resp = await fetch("/api/mollab/exports/pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!resp.ok) {
        let detail = `Downstream export failed (${resp.status})`;
        try {
          const j = await resp.json();
          if (j?.detail) detail = String(j.detail);
        } catch {
          // ignore parse failure
        }
        throw new Error(detail);
      }
      const disp = resp.headers.get("Content-Disposition") || "";
      const m = /filename="?([^";]+)"?/i.exec(disp);
      const fname = m?.[1] || `mollab_${payload.pack_type}_pack.zip`;
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new Error("Downstream pack export timed out");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },

  // ── OECD QSAR Toolbox Local WebAPI ──────────────────────────────────────

  getOecdStatus: (baseUrl?: string) =>
    request<OecdToolboxStatusResponse>(
      baseUrl
        ? `/api/mollab/oecd/status?base_url=${encodeURIComponent(baseUrl)}`
        : "/api/mollab/oecd/status"
    ),

  startOecdWebApi: (port = 16384) =>
    request<OecdToolboxStatusResponse>("/api/mollab/oecd/webapi/start", {
      method: "POST",
      body: JSON.stringify({ port }),
      timeoutMs: 30_000,
    }),

  stopOecdWebApi: () =>
    request<OecdToolboxStatusResponse>("/api/mollab/oecd/webapi/stop", {
      method: "POST",
    }),

  assessOecdToolbox: (payload: {
    smiles: string;
    name?: string;
    include_metabolism?: boolean;
    simulator_guids?: string[];
    include_experimental_data?: boolean;
    include_calculators?: boolean;
    force?: boolean;
    base_url?: string;
  }) =>
    request<OecdAssessResponse>("/api/mollab/oecd/assess", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  runOecdWorkflow: (payload: { smiles: string; workflow_guid: string; base_url?: string }) =>
    request<OecdWorkflowRunResponse>("/api/mollab/oecd/workflows/run", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  downloadOecdWorkflowReportPdf: (
    chemId: string,
    workflowGuid: string,
    comments = "Generated via MolLab"
  ): Promise<void> =>
    downloadBinaryUrl(
      `/api/mollab/oecd/report/workflow/${encodeURIComponent(chemId)}/${encodeURIComponent(workflowGuid)}?comments=${encodeURIComponent(comments)}`,
      `oecd_qprf_${chemId.slice(0, 8)}.pdf`,
      "OECD PDF report"
    ),

  screenDegradatesOecdGenotox: (payload: {
    parent_smiles: string;
    parent_name?: string;
    degradates: { name?: string; smiles: string; pathway?: string }[];
    include_rat_s9?: boolean;
    base_url?: string;
  }) =>
    request<OecdDegradateGenotoxResponse>("/api/mollab/oecd/degradates/genotox", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 180_000,
    }),

  runOecdGrouping: (payload: {
    smiles: string;
    profiler_guid?: string;
    database_guids?: string[];
    top_k?: number;
    base_url?: string;
  }) =>
    request<OecdGroupingResponse>("/api/mollab/oecd/grouping", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  listOecdQsarModels: (positionQuery = "", baseUrl?: string) => {
    const qs = new URLSearchParams();
    if (positionQuery) qs.set("position_query", positionQuery);
    if (baseUrl) qs.set("base_url", baseUrl);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<OecdQsarListResponse>(`/api/mollab/oecd/qsars${suffix}`);
  },

  applyOecdQsarModel: (payload: { smiles: string; qsar_guid: string; base_url?: string }) =>
    request<OecdQsarApplyResponse>("/api/mollab/oecd/qsars/apply", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  downloadOecdQsarReportPdf: (
    chemId: string,
    qsarGuid: string,
    comments = "Generated via MolLab"
  ): Promise<void> =>
    downloadBinaryUrl(
      `/api/mollab/oecd/report/qsar/${encodeURIComponent(chemId)}/${encodeURIComponent(qsarGuid)}?comments=${encodeURIComponent(comments)}`,
      `oecd_qsar_qprf_${chemId.slice(0, 8)}.pdf`,
      "OECD QPRF report"
    ),

  downloadOecdQmrfPdf: (qsarGuid: string): Promise<void> =>
    downloadBinaryUrl(
      `/api/mollab/oecd/report/qmrf/${encodeURIComponent(qsarGuid)}`,
      `oecd_qmrf_${qsarGuid.slice(0, 8)}.pdf`,
      "OECD QMRF report"
    ),

  // ── IUCLID 6 (.i6z) Dossier Ingestion & Unified Experimental Evidence ─────

  importIuclidDossier: (file: File, smilesOverride = "") => {
    const fd = new FormData();
    fd.append("file", file);
    if (smilesOverride.trim()) fd.append("smiles_override", smilesOverride.trim());
    return request<IuclidImportResponse>("/api/mollab/iuclid/import", {
      method: "POST",
      body: fd,
      timeoutMs: 180_000,
    });
  },

  importSampleIuclidDossier: () =>
    request<IuclidImportResponse>("/api/mollab/iuclid/import-sample", {
      method: "POST",
      timeoutMs: 60_000,
    }),

  listIuclidDossiers: () =>
    request<IuclidDossierSummary[]>("/api/mollab/iuclid/dossiers"),

  listIuclidStudies: (params?: {
    dossier_id?: number;
    smiles?: string;
    inchikey?: string;
    cas?: string;
    section?: string;
    experimental_only?: boolean;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.dossier_id != null) qs.set("dossier_id", String(params.dossier_id));
    if (params?.smiles) qs.set("smiles", params.smiles);
    if (params?.inchikey) qs.set("inchikey", params.inchikey);
    if (params?.cas) qs.set("cas", params.cas);
    if (params?.section) qs.set("section", params.section);
    if (params?.experimental_only) qs.set("experimental_only", "true");
    if (params?.limit != null) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<IuclidStudyRecord[]>(`/api/mollab/iuclid/studies${suffix}`);
  },

  deleteIuclidDossier: (dossierId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/mollab/iuclid/dossiers/${dossierId}`, {
      method: "DELETE",
    }),

  getExperimentalEvidence: (smiles: string, cas?: string, includeLiveOecd = false) => {
    const qs = new URLSearchParams({ smiles });
    if (cas) qs.set("cas", cas);
    if (includeLiveOecd) qs.set("include_live_oecd", "true");
    return request<CompoundExperimentalEvidenceResponse>(
      `/api/mollab/experimental-evidence?${qs.toString()}`,
      { timeoutMs: includeLiveOecd ? 120_000 : 30_000 }
    );
  },

  extractExperimentalQsarDataset: (params: {
    endpoint_key?: string;
    max_klimisch?: number | null;
    include_oecd?: boolean;
    include_wetlab?: boolean;
    custom_query?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.endpoint_key) qs.set("endpoint_key", params.endpoint_key);
    if (params.max_klimisch != null) qs.set("max_klimisch", String(params.max_klimisch));
    if (params.include_oecd === false) qs.set("include_oecd", "false");
    if (params.include_wetlab === false) qs.set("include_wetlab", "false");
    if (params.custom_query) qs.set("custom_query", params.custom_query);
    return request<ExperimentalQsarExtractResponse>(
      `/api/mollab/qsar/experimental-extract?${qs.toString()}`
    );
  },

  speakTts: async (payload: {
    text: string;
    voice?: string;
    style?: string;
    model?: string;
  }): Promise<Blob> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const resp = await fetch("/api/mollab/tts/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!resp.ok) {
        let detail = `TTS synthesis failed (${resp.status})`;
        try {
          const j = await resp.json();
          if (j?.detail) detail = String(j.detail);
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      return await resp.blob();
    } finally {
      clearTimeout(timer);
    }
  },

  optimizeFormulationTankMix: (payload: {
    smiles: string;
    formulation_type?: string;
    adjuvant?: string;
    water_hardness_ppm?: number;
    tank_ph?: number;
    tank_partner?: string;
    application_volume_l_ha?: number;
  }) =>
    IS_STANDALONE
      ? localMolLabApi.optimizeFormulationTankMix()
      : request<FormulationTankMixResponse>("/api/mollab/field/formulation", {
          method: "POST",
          body: JSON.stringify(payload),
        }),

  simulateResistanceDurability: (payload: {
    smiles: string;
    moa_group?: string;
    strategy?: string;
    partner_moa_group?: string;
    weed_pressure?: string;
    ntsr_baseline_pct?: number;
    years?: number;
  }) =>
    IS_STANDALONE
      ? localMolLabApi.simulateResistanceDurability()
      : request<ResistanceDurabilityResponse>("/api/mollab/field/resistance", {
          method: "POST",
          body: JSON.stringify(payload),
        }),

  simulateSoilColumnLeaching: (payload: {
    smiles: string;
    soil_texture?: string;
    soil_ph?: number;
    rainfall_regime?: string;
    buffer_width_m?: number;
    water_table_depth_cm?: number;
    nozzle_drift_class?: string;
  }) =>
    IS_STANDALONE
      ? localMolLabApi.simulateSoilColumnLeaching()
      : request<SoilLeachingResponse>("/api/mollab/field/soil-leaching", {
          method: "POST",
          body: JSON.stringify(payload),
        }),

  getGisPresets: () =>
    IS_STANDALONE
      ? localMolLabApi.getGisPresets()
      : request<GisBenchmarkSitePreset[]>("/api/mollab/field/gis/presets"),

  simulateGisFieldTrials: (payload: GisFieldTrialRequest) =>
    IS_STANDALONE
      ? localMolLabApi.simulateGisFieldTrials(payload)
      : request<GisFieldTrialResponse>("/api/mollab/field/gis/simulate", {
          method: "POST",
          body: JSON.stringify(payload),
          timeoutMs: 90_000,
        }),

  listKinomePresets: () =>
    IS_STANDALONE
      ? localMolLabApi.listKinomePresets()
      : request<KinomePresetsResponse>("/api/mollab/kinome/presets"),

  queryKinomeKinase: (payload: KinomeKinaseRequest) =>
    IS_STANDALONE
      ? localMolLabApi.queryKinomeKinase(payload)
      : request<KinomeKinaseResponse>("/api/mollab/kinome/kinase", {
          method: "POST",
          body: JSON.stringify(payload),
          timeoutMs: 45_000,
        }),

  queryKinomeProtein: (payload: KinomeProteinRequest) =>
    IS_STANDALONE
      ? localMolLabApi.queryKinomeProtein(payload)
      : request<KinomeProteinResponse>("/api/mollab/kinome/protein", {
          method: "POST",
          body: JSON.stringify(payload),
          timeoutMs: 45_000,
        }),

  probeGisFieldSite: (payload: GisSiteProbeRequest) =>
    IS_STANDALONE
      ? localMolLabApi.probeGisFieldSite(payload)
      : request<GisFieldSiteResult>("/api/mollab/field/gis/probe", {
          method: "POST",
          body: JSON.stringify(payload),
          timeoutMs: 30_000,
        }),

  listNotebookEntries: (params?: {
    q?: string;
    category?: string;
    status?: string;
    project_id?: number | null;
    smiles?: string;
    pinned_only?: boolean;
    limit?: number;
  }) => {
    if (IS_STANDALONE) {
      return localMolLabApi.listNotebookEntries(params);
    }
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    if (params?.category?.trim() && params.category !== "all") qs.set("category", params.category.trim());
    if (params?.status?.trim() && params.status !== "all") qs.set("status", params.status.trim());
    if (params?.project_id != null) qs.set("project_id", String(params.project_id));
    if (params?.smiles?.trim()) qs.set("smiles", params.smiles.trim());
    if (params?.pinned_only) qs.set("pinned_only", "true");
    if (params?.limit) qs.set("limit", String(params.limit));
    const qstr = qs.toString();
    return request<NotebookEntryRecord[]>(`/api/mollab/notebook${qstr ? `?${qstr}` : ""}`);
  },

  createNotebookEntry: (payload: {
    title: string;
    content: string;
    category?: string;
    status?: string;
    prompt?: string;
    active_smiles?: string;
    active_name?: string;
    model?: string;
    tags?: string[];
    molecules?: NotebookMoleculeAttachment[];
    metrics?: NotebookMetricItem[];
    pinned?: boolean;
    project_id?: number | null;
  }) =>
    IS_STANDALONE
      ? localMolLabApi.createNotebookEntry(payload)
      : request<NotebookEntryRecord>("/api/mollab/notebook", {
          method: "POST",
          body: JSON.stringify(payload),
        }),

  updateNotebookEntry: (
    entryId: number,
    payload: {
      title?: string;
      content?: string;
      category?: string;
      status?: string;
      active_smiles?: string;
      active_name?: string;
      tags?: string[];
      molecules?: NotebookMoleculeAttachment[];
      metrics?: NotebookMetricItem[];
      pinned?: boolean;
      project_id?: number | null;
    }
  ) =>
    IS_STANDALONE
      ? localMolLabApi.updateNotebookEntry(entryId, payload)
      : request<NotebookEntryRecord>(`/api/mollab/notebook/${entryId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        }),

  deleteNotebookEntry: (entryId: number) =>
    IS_STANDALONE
      ? localMolLabApi.deleteNotebookEntry(entryId)
      : request<{ deleted: boolean; id: number }>(`/api/mollab/notebook/${entryId}`, {
          method: "DELETE",
        }),

  listPublicHarvestPresets: () =>
    request<import("./types").PublicHarvestPresetsResponse>("/api/mollab/harvest/presets"),

  runPublicHarvest: (payload: {
    preset_id?: string | null;
    query?: string;
    source?: string;
    limit?: number;
    min_mw?: number | null;
    max_mw?: number | null;
    offset?: number;
    force_refresh?: boolean;
  }) =>
    request<import("./types").PublicHarvestResponse>("/api/mollab/harvest/run", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 90_000,
    }),

  importPublicHarvest: (payload: {
    target: "project" | "custom_dataset" | "both";
    project_id?: number | null;
    new_project_name?: string;
    dataset_name?: string;
    tags?: string[];
    items: { name: string; smiles: string; source?: string; external_id?: string }[];
  }) =>
    request<import("./types").PublicHarvestImportResponse>("/api/mollab/harvest/import", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    }),

  browseStarterDeck: (params?: {
    source?: string;
    q?: string;
    limit?: number;
    randomize?: boolean;
    include_svg?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.source) qs.set("source", params.source);
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    if (params?.limit != null) qs.set("limit", String(params.limit));
    if (params?.randomize) qs.set("randomize", "true");
    if (params?.include_svg === false) qs.set("include_svg", "false");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<import("./types").StarterDeckResponse>(`/api/mollab/starter-deck${suffix}`);
  },

  getRandomStarter: (source = "all") =>
    request<StarterDeckItem>(
      `/api/mollab/starter-deck/random?source=${encodeURIComponent(source)}`
    ),

  getStructureOcrStatus: () =>
    request<StructureOcrStatusResponse>("/api/mollab/ocr/status"),

  recognizeStructureImage: (
    file: File,
    opts?: {
      engine?: "auto" | "molscribe" | "gemini_vision";
      allowGeminiFallback?: boolean;
      force?: boolean;
    }
  ) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("engine", opts?.engine || "auto");
    fd.append(
      "allow_gemini_fallback",
      opts?.allowGeminiFallback === false ? "false" : "true"
    );
    fd.append("force", opts?.force ? "true" : "false");
    return request<StructureOcrResponse>("/api/mollab/ocr/structure", {
      method: "POST",
      body: fd,
      timeoutMs: 120_000,
    });
  },

  analyzeSpectra: (smiles: string, name = "") =>
    request<AnalyticalBundleResponse>("/api/mollab/spectra/analyze", {
      method: "POST",
      body: JSON.stringify({ smiles, name }),
    }),

  getSpectraHighlightSvg: (smiles: string, atom_indices: number[], color = "cyan") =>
    request<{ svg: string }>("/api/mollab/spectra/highlight-svg", {
      method: "POST",
      body: JSON.stringify({ smiles, atom_indices, color }),
    }),

  getCachedQuantumIr: (smiles: string) =>
    request<{ cached: boolean; result: QuantumIrResponse | null }>(
      `/api/mollab/spectra/quantum-ir/cached?smiles=${encodeURIComponent(smiles)}`
    ),

  runQuantumIr: (smiles: string, force = false, signal?: AbortSignal) =>
    request<QuantumIrResponse>("/api/mollab/spectra/quantum-ir", {
      method: "POST",
      body: JSON.stringify({ smiles, force }),
      timeoutMs: 140_000,
      signal,
    }),

  getSpectraPresets: () =>
    request<SpectraPresetsResponse>("/api/mollab/spectra/presets"),

  loadSampleInstrumentDataset: (payload: {
    dataset_id: string;
    baseline_correct?: boolean;
    prominence_pct?: number;
    compare_smiles?: string | null;
  }) =>
    request<InstrumentAnalysisResponse>("/api/mollab/spectra/sample-dataset", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  uploadInstrumentFile: (
    file: File,
    opts?: {
      modalityHint?: string;
      baselineCorrect?: boolean;
      prominencePct?: number;
      compareSmiles?: string;
    }
  ) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("modality_hint", opts?.modalityHint || "auto");
    fd.append("baseline_correct", opts?.baselineCorrect === false ? "false" : "true");
    fd.append("prominence_pct", String(opts?.prominencePct ?? 5.0));
    fd.append("compare_smiles", opts?.compareSmiles || "");
    return request<InstrumentAnalysisResponse>("/api/mollab/spectra/upload", {
      method: "POST",
      body: fd,
      timeoutMs: 60_000,
    });
  },

  getMysteryPuzzles: () =>
    request<{ puzzles: MysteryPuzzleItem[] }>("/api/mollab/spectra/mystery"),

  checkMysteryPuzzle: (puzzle_id: string, guess: string) =>
    request<MysteryCheckResponse>("/api/mollab/spectra/mystery/check", {
      method: "POST",
      body: JSON.stringify({ puzzle_id, guess }),
    }),

  getPhysOrgPresets: () =>
    request<{ presets: PhysOrgPresetItem[] }>("/api/mollab/physorg/presets"),

  getPhysOrgOverview: (smiles: string, name = "") =>
    request<PhysOrgOverviewResponse>("/api/mollab/physorg/overview", {
      method: "POST",
      body: JSON.stringify({ smiles, name }),
    }),

  getCachedQuantumOrbitals: (smiles: string) =>
    request<{ cached: boolean; result: QuantumOrbitalsResponse | null }>(
      `/api/mollab/physorg/orbitals/cached?smiles=${encodeURIComponent(smiles)}`
    ),

  runQuantumOrbitals: (smiles: string, force = false, signal?: AbortSignal) =>
    request<QuantumOrbitalsResponse>("/api/mollab/physorg/orbitals", {
      method: "POST",
      body: JSON.stringify({ smiles, force }),
      timeoutMs: 120_000,
      signal,
    }),

  runTorsionScan: (
    payload: {
      smiles: string;
      dihedral_atoms: number[];
      refine_xtb?: boolean;
      force?: boolean;
    },
    signal?: AbortSignal
  ) =>
    request<TorsionScanResponse>("/api/mollab/physorg/torsion", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 140_000,
      signal,
    }),

  attachCompoundExperimental: (payload: {
    project_id?: number | null;
    smiles: string;
    name?: string;
    experimental: Record<string, unknown>;
    tags?: string[];
    notes?: string;
  }) =>
    request<CompoundRecord>("/api/mollab/compounds/attach-experimental", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getReactionPresets: () =>
    request<{
      presets: ReactionPresetItem[];
      reagents: ReactionReagentItem[];
      templates: ReactionTemplateMeta[];
    }>("/api/mollab/reactions/presets"),

  analyzeFunctionalGroups: (smiles: string, name = "") =>
    request<FunctionalGroupsResponse>("/api/mollab/reactions/functional-groups", {
      method: "POST",
      body: JSON.stringify({ smiles, name }),
    }),

  simulateReaction: (payload: {
    reactant_a: string;
    reactant_b?: string;
    name_a?: string;
    name_b?: string;
    reaction_id?: string;
  }) =>
    request<ReactionSimulateResponse>("/api/mollab/reactions/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  matchFukuiReactivity: (
    payload: { smiles_a: string; smiles_b: string; name_a?: string; name_b?: string },
    signal?: AbortSignal
  ) =>
    request<FukuiMatchResponse>("/api/mollab/reactions/fukui-match", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
      signal,
    }),

  getReactionQuizzes: () =>
    request<{ quizzes: ReactionQuizItem[] }>("/api/mollab/reactions/quiz"),

  checkReactionQuiz: (quiz_id: string, guess: string) =>
    request<ReactionQuizCheckResponse>("/api/mollab/reactions/quiz/check", {
      method: "POST",
      body: JSON.stringify({ quiz_id, guess }),
    }),

  getBenchPresets: () => request<BenchPresetsResponse>("/api/mollab/bench/presets"),

  runBenchTitration: (payload: {
    smiles: string;
    name?: string;
    target_ph?: number;
    override_pka?: number[];
  }) =>
    request<BenchTitrationResponse>("/api/mollab/bench/titration", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  fitBenchCalibration: (payload: {
    csv_text: string;
    weighting?: "none" | "1/x" | "1/x2";
    conc_unit?: string;
    signal_unit?: string;
    unknown_signals?: number[];
  }) =>
    request<BenchCalibrationResponse>("/api/mollab/bench/calibration", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  fitBenchKinetics: (payload: {
    model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
    csv_text: string;
    x_unit?: string;
    y_unit?: string;
  }) =>
    request<BenchKineticsResponse>("/api/mollab/bench/kinetics", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  computeBenchRecipe: (payload: {
    mode: "stock" | "buffer";
    smiles?: string;
    name?: string;
    mw_g_mol?: number;
    target_conc?: number;
    conc_unit?: string;
    target_volume?: number;
    volume_unit?: string;
    purity_pct?: number;
    salt_factor?: number;
    stock_solvent?: string;
    top_assay_conc_um?: number;
    dilution_factor?: number;
    dilution_steps?: number;
    well_volume_ul?: number;
    buffer_id?: string;
    buffer_ph?: number;
    buffer_molarity_mm?: number;
    buffer_volume_ml?: number;
  }) =>
    request<BenchStockRecipeResponse | BenchBufferRecipeResponse>("/api/mollab/bench/recipe", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  searchByStructure: (payload: StructureSearchRequest) =>
    request<StructureSearchResponse>("/api/mollab/compounds/structure-search", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 30_000,
    }),

  analyzeFormulation: (payload: FormulationRequest) =>
    request<FormulationResponse>("/api/mollab/bench/formulation", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getWetlabAssayPresets: () =>
    request<WetlabAssayPresetsResponse>("/api/mollab/bench/assays/presets"),

  fitAdmeAssay: (payload: AdmeAssayRequest) =>
    request<AdmeAssayResponse>("/api/mollab/bench/adme", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  fitPlatePotencyAssay: (payload: PlatePotencyAssayRequest) =>
    request<PlatePotencyAssayResponse>("/api/mollab/bench/plate-potency", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  fitEnvFateAssay: (payload: EnvFateAssayRequest) =>
    request<EnvFateAssayResponse>("/api/mollab/bench/env-fate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getDmtaParity: (opts?: {
    projectId?: number | "";
    endpoint?: string;
    useDemoBenchmark?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (opts?.projectId) qs.set("project_id", String(opts.projectId));
    if (opts?.endpoint) qs.set("endpoint", opts.endpoint);
    if (opts?.useDemoBenchmark) qs.set("use_demo_benchmark", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<DmtaParityResponse>(`/api/mollab/qsar/dmta-parity${suffix}`);
  },

  getRGroupSarPresets: () =>
    request<RGroupSarPreset[]>("/api/mollab/compare/rgroup-sar/presets"),

  computeRGroupSarMatrix: (payload: {
    items: RGroupSarItemInput[];
    core_smarts?: string;
    domain_profile?: string;
  }) =>
    request<RGroupSarResponse>("/api/mollab/compare/rgroup-sar", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  computeHrmsWatchlist: (payload: {
    smiles: string;
    name?: string;
    domain_profile?: string;
    observed_mz?: number | null;
    polarity?: "pos" | "neg" | "both";
    ppm_tol?: number;
  }) =>
    request<HrmsWatchlistResponse>("/api/mollab/spectra/hrms-watchlist", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  computeHplcMethodScout: (payload: {
    smiles: string;
    name?: string;
    domain_profile?: string;
  }) =>
    request<HplcScoutResponse>("/api/mollab/spectra/hplc-scout", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  checkPoseSanity: (payload: {
    molblock: string;
    pdb_id?: string | null;
    expected_smiles?: string | null;
    strain_kcal_mol?: number | null;
  }) =>
    request<PoseSanityResponse>("/api/mollab/docking/pose-sanity", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  auditQsarDataset: (payload: {
    csv_text?: string;
    rows?: Record<string, unknown>[];
    smiles_col?: string;
    target_col?: string;
    name_col?: string;
  }) =>
    request<QsarAuditDatasetResponse>("/api/mollab/qsar/audit-dataset", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  pickActiveLearningBatch: (payload: {
    model_id: number;
    candidates: { name?: string; smiles: string }[];
    batch_size?: number;
    explore_weight?: number;
    diversity_weight?: number;
    goal?: "maximize" | "minimize";
  }) =>
    request<ActiveLearningBatchResponse>("/api/mollab/qsar/active-learning-batch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  flagNmrImpurities: (payload: {
    peaks_ppm: number[];
    solvent?: string;
    nucleus?: "1H" | "13C";
    tolerance_ppm?: number;
  }) =>
    request<NmrImpuritiesResponse>("/api/mollab/spectra/nmr-impurities", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  computeQnmrPurity: (payload: {
    analyte_integral: number;
    std_integral: number;
    analyte_protons: number;
    std_protons: number;
    analyte_mw?: number | null;
    analyte_smiles?: string | null;
    std_mw: number;
    analyte_mass_mg: number;
    std_mass_mg: number;
    std_purity_pct?: number;
  }) =>
    request<QnmrPurityResponse>("/api/mollab/spectra/qnmr-purity", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  rankNmrCandidates: (payload: {
    exp_h_ppm: number[];
    exp_c_ppm: number[];
    candidates: { name?: string; smiles: string }[];
    solvent?: string;
  }) =>
    request<NmrRankCandidatesResponse>("/api/mollab/spectra/nmr-rank-candidates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  simulateTlcPlate: (payload: {
    compounds: { name?: string; smiles: string }[];
    eluent_system?: string;
    polar_pct?: number;
    modifier?: string;
  }) =>
    request<TlcSimulateResponse>("/api/mollab/bench/tlc-simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

async function downloadBinaryUrl(
  urlPath: string,
  filename: string,
  label: string
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const resp = await fetch(urlPath, { signal: controller.signal });
    if (!resp.ok) {
      let detail = `${label} failed (${resp.status})`;
      try {
        const j = await resp.json();
        if (j?.detail) detail = String(j.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(`${label} download timed out`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const mollabApi: typeof serverMolLabApi = IS_STANDALONE ? localMolLabApi : serverMolLabApi;

const LOCAL_SYNONYMS_BY_NAME: Record<string, string[]> = {
  mesotrione: ["Mesotrione", "Callisto", "ZA1296", "Tenacity"],
  "2,4-d": ["2,4-D", "2,4-Dichlorophenoxyacetic acid", "Weedone", "Hedonal"],
  azoxystrobin: ["Azoxystrobin", "Amistar", "Heritage", "Quadris"],
  fluxapyroxad: ["Fluxapyroxad", "Xemium", "Priaxor active"],
  chlorantraniliprole: ["Chlorantraniliprole", "Rynaxypyr", "Coragen", "Prevathon"],
  glyphosate: ["Glyphosate", "Roundup", "N-(Phosphonomethyl)glycine"],
  caffeine: ["Caffeine", "1,3,7-Trimethylxanthine", "Guaranine"],
  ibuprofen: ["Ibuprofen", "Advil", "Motrin"],
  celecoxib: ["Celecoxib", "Celebrex"],
};

export async function getCompoundSynonyms(
  smiles: string,
  nameHint?: string
): Promise<{ synonyms: string[]; source: string }> {
  if (IS_STANDALONE) {
    const low = (nameHint || "").trim().toLowerCase();
    for (const [key, list] of Object.entries(LOCAL_SYNONYMS_BY_NAME)) {
      if (low.includes(key)) {
        return { synonyms: list, source: "curated" };
      }
    }
    return { synonyms: [], source: "standalone" };
  }
  return request<{ synonyms: string[]; source: string }>(
    `/api/mollab/synonyms?smiles=${encodeURIComponent(smiles)}`
  );
}

export { getPortablePackInfo };

export async function fetchDossierPackHtml(projectId?: number | ""): Promise<string> {
  if (IS_STANDALONE) {
    return renderLocalDossierHtml();
  }
  const qs = typeof projectId === "number" ? `?project_id=${projectId}` : "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const resp = await fetch(`/api/mollab/export/dossier-pack${qs}`, {
      signal: controller.signal,
    });
    if (!resp.ok) {
      let detail = `Dossier export failed (${resp.status})`;
      try {
        const j = await resp.json();
        if (j?.detail) detail = String(j.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return await resp.text();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Dossier generation timed out");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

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
