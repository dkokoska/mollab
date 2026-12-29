import { request } from "../../../core/http";
import type {
  ActiveLearningBatchResponse,
  AdmeAssayRequest,
  AdmeAssayResponse,
  AnalyticalBundleResponse,
  BenchBufferRecipeResponse,
  BenchCalibrationResponse,
  BenchKineticsResponse,
  BenchPresetsResponse,
  BenchStockRecipeResponse,
  BenchTitrationResponse,
  CompoundRecord,
  DmtaParityResponse,
  EnvFateAssayRequest,
  EnvFateAssayResponse,
  FormulationRequest,
  FormulationResponse,
  FukuiMatchResponse,
  FunctionalGroupsResponse,
  HplcScoutResponse,
  HrmsWatchlistResponse,
  InstrumentAnalysisResponse,
  MysteryCheckResponse,
  MysteryPuzzleItem,
  NmrImpuritiesResponse,
  NmrRankCandidatesResponse,
  PhysOrgOverviewResponse,
  PhysOrgPresetItem,
  PlatePotencyAssayRequest,
  PlatePotencyAssayResponse,
  PoseSanityResponse,
  QnmrPurityResponse,
  QsarAuditDatasetResponse,
  QuantumIrResponse,
  QuantumOrbitalsResponse,
  RGroupSarItemInput,
  RGroupSarPreset,
  RGroupSarResponse,
  ReactionPresetItem,
  ReactionQuizCheckResponse,
  ReactionQuizItem,
  ReactionReagentItem,
  ReactionSimulateResponse,
  ReactionTemplateMeta,
  SpectraPresetsResponse,
  StarterDeckItem,
  StarterDeckResponse,
  StructureOcrResponse,
  StructureOcrStatusResponse,
  StructureSearchRequest,
  StructureSearchResponse,
  TlcSimulateResponse,
  TorsionScanResponse,
  WetlabAssayPresetsResponse,
} from "../types";

export const apiPart05 = {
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
    request<import("../types").PublicHarvestResponse>("/api/mollab/harvest/run", {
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
    request<import("../types").PublicHarvestImportResponse>("/api/mollab/harvest/import", {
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
    return request<import("../types").StarterDeckResponse>(`/api/mollab/starter-deck${suffix}`);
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
