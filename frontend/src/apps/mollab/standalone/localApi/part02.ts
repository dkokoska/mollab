import type {
  AgentChatResponse,
  AgentThreadDetailResponse,
  AgentThreadSummary,
  AlertScreenResponse,
  BricsHopResponse,
  CacheClearResponse,
  CacheStatsResponse,
  CalibratedTriageResponse,
  CellGemmaPerturbationResponse,
  ChemistryPulseItem,
  ChemistryPulseResponse,
  ChemistryPulseSource,
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  CropHazardDatasetsResponse,
  CustomAlertRecord,
  DeepResearchJobResponse,
  DiscoveryRunSummary,
  DomainProfileId,
  EnvFateAssessmentResponse,
  EpaCtxBackfillResponse,
  EpaCtxProfileResponse,
  EpaCtxStatusResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  HazardDatasetsStatusResponse,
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
} from "../../types";
import {
  embedded,
  loadState,
  requireLiveServer,
  requirePackedProfile,
  resolveCanonicalFromPack,
  saveState,
} from "./core";
import { localMolLabApi } from "../localApi";

export const localApiPart02 = {
  getChemistryPulse: async (opts?: {
    category?: string;
    source_id?: string;
    q?: string;
    limit?: number;
    force?: boolean;
  }): Promise<ChemistryPulseResponse> => {
    const sourcesResp = await localMolLabApi.getChemistryPulseSources();
    const curated: ChemistryPulseItem[] = [
      {
        id: "curated-covalent-kras",
        source_id: "j_med_chem",
        source_name: "J. Med. Chem. (ACS)",
        category: "pharma",
        title: "Structure-Guided Covalent Targeting of KRAS G12C Switch-II Pocket with Sotorasib Analogs",
        summary: "Comparative SAR of acrylamide warheads engaging Cys12 in KRAS G12C, highlighting atropisomeric stability.",
        url: "https://doi.org/10.1021/acs.jmedchem.0c01511",
        doi: "10.1021/acs.jmedchem.0c01511",
        published: "Curated Classic",
        authors: "Canon J., Lanman B. et al.",
        mentioned_molecules: [{ name: "Sotorasib", smiles: "C=CC(=O)N1CCN(c2nc(=O)n(-c3c(C)ccnc3C(C)C)c3nc(C(C)(C)O)c(F)cc23)CC1C", domain: "pharma" }],
        is_curated: true,
      },
      {
        id: "curated-qoi-azoxystrobin",
        source_id: "pest_manag_sci",
        source_name: "Pest Management Science",
        category: "agro",
        title: "Cytochrome bc1 Qo Site Resistance (G143A) and Strobilurin Design from Azoxystrobin",
        summary: "How methoxyacrylate torsion angles govern systemic xylem translocation and photostability.",
        url: "https://doi.org/10.1002/ps.526",
        doi: "10.1002/ps.526",
        published: "Curated Classic",
        authors: "Bartlett D. W. et al.",
        mentioned_molecules: [{ name: "Azoxystrobin", smiles: "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC", domain: "agro" }],
        is_curated: true,
      },
      {
        id: "curated-nirmatrelvir-mpro",
        source_id: "in_the_pipeline",
        source_name: "In the Pipeline (Derek Lowe)",
        category: "industry",
        title: "From Intravenous Peptidomimetic to Oral Nirmatrelvir: Trifluoroacetamide & Nitrile Strategy",
        summary: "Swapping to a reversible covalent nitrile warhead lowered H-bond donor count to unlock oral SARS-CoV-2 Mpro therapy.",
        url: "https://doi.org/10.1126/science.abl4784",
        doi: "10.1126/science.abl4784",
        published: "Curated Classic",
        authors: "Owen D. R. et al.",
        mentioned_molecules: [{ name: "Nirmatrelvir", smiles: "CC1(C)[C@@H]2[C@H]1[C@H](N(C2)C(=O)[C@@H](NC(=O)C(F)(F)F)C(C)(C)C)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N", domain: "pharma" }],
        is_curated: true,
      },
    ];
    const cat = (opts?.category || "all").toLowerCase();
    const sid = (opts?.source_id || "").toLowerCase();
    const q = (opts?.q || "").trim().toLowerCase();
    const filtered = curated.filter((item) => {
      if (cat !== "all" && item.category !== cat) return false;
      if (sid && item.source_id !== sid) return false;
      if (q && !`${item.title} ${item.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      category: cat,
      source_id: sid,
      query: q,
      total_cached: curated.length,
      count: filtered.length,
      items: filtered,
      sources: sourcesResp.sources as ChemistryPulseSource[],
      categories: sourcesResp.categories,
      fetched_at: new Date().toISOString(),
      cache_hit: false,
      offline_fallback: true,
      sources_succeeded: 0,
      sources_total: sourcesResp.sources.length,
      source_errors: ["Standalone browser demo shows curated offline highlights (live RSS/OpenAlex requires local backend)."],
    };
  },

  listAgentThreads: async (): Promise<AgentThreadSummary[]> => [],

  getAgentThread: async (): Promise<AgentThreadDetailResponse> =>
    requireLiveServer("MedChem Agent Chat"),

  renameAgentThread: async (): Promise<AgentThreadSummary> =>
    requireLiveServer("MedChem Agent Chat"),

  deleteAgentThread: async (): Promise<{ deleted: boolean; id: number }> =>
    requireLiveServer("MedChem Agent Chat"),

  chatWithAgent: async (): Promise<AgentChatResponse> =>
    requireLiveServer("MedChem Agent Chat"),

  startDeepResearch: async (): Promise<DeepResearchJobResponse> =>
    requireLiveServer("Gemini Deep Research"),

  listDeepResearchJobs: async (): Promise<DeepResearchJobResponse[]> => [],

  pollDeepResearchJob: async (): Promise<DeepResearchJobResponse> =>
    requireLiveServer("Gemini Deep Research"),

  runCalibratedTriage: async (): Promise<CalibratedTriageResponse> =>
    requireLiveServer("Calibrated AI Triage"),

  getMemoryStatus: async (): Promise<MemoryStatusResponse> => ({
    indexed_compounds: 0,
    total_compounds: 0,
    indexed_reports: 0,
    total_reports: 0,
    indexed_notes: 0,
    total_notes: 0,
    provider: "ollama",
    model: "offline",
    dimensions: 0,
    stale_model_count: 0,
    needs_reindex: false,
  }),

  reindexMemory: async (): Promise<MemoryReindexResponse> =>
    requireLiveServer("Semantic Memory Indexing"),

  searchMemory: async (): Promise<MemorySearchResponse> =>
    requireLiveServer("Semantic Memory Search"),

  getGpuEnginesStatus: async (): Promise<GpuEnginesStatusResponse> =>
    embedded.gpu_status || {
      cuda_available: false,
      gpu_name: null,
      vram_gb: null,
      vram_free_gb: null,
      loaded_hf_model_id: null,
      torch_version: "offline",
      transformers_installed: false,
      accelerate_installed: false,
      boltz_installed: false,
      hf_token_configured: false,
      boltz_api_configured: false,
      engines: [],
    },

  unloadGpuModels: async (): Promise<{ unloaded_model?: string | null; vram_free_gb?: number | null }> => ({
    unloaded_model: null,
    vram_free_gb: null,
  }),

  runTxGemmaConsensus: async (payload: { smiles: string }): Promise<TxGemmaConsensusResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.txgemma : null;
    if (cached) return cached;
    requireLiveServer("TxGemma Inference");
  },

  runCellGemmaPerturbation: async (payload: {
    smiles: string;
  }): Promise<CellGemmaPerturbationResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.cellgemma : null;
    if (cached) return cached;
    requireLiveServer("CellGemma Perturbation");
  },

  prepareCofolding: async (): Promise<CofoldingPrepareResponse> =>
    requireLiveServer("Boltz-2 / AF3 Co-folding Prep"),

  runCofolding: async (): Promise<CofoldingJobResponse> =>
    requireLiveServer("Boltz-2 Co-folding Execution"),

  importCofoldingResult: async (): Promise<CofoldingJobResponse> =>
    requireLiveServer("Co-folding Result Import"),

  listCofoldingJobs: async (): Promise<CofoldingJobResponse[]> => [],

  listCofoldingSelectivityPairs: async (): Promise<CofoldingSelectivityPairPreset[]> => [
    {
      target_pdb_id: "6J63",
      target_label: "Plant HPPD (HRAC 27)",
      offtarget_pdb_id: "3ISQ",
      offtarget_label: "Human HPPD Homolog (Tyrosinemia Risk)",
      moa_code: "HRAC 27",
      domain: "agro",
    },
    {
      target_pdb_id: "4WMZ",
      target_label: "Fungal CYP51 (FRAC 3)",
      offtarget_pdb_id: "1TQN",
      offtarget_label: "Human CYP3A4 (DDI / Endocrine Risk)",
      moa_code: "FRAC 3",
      domain: "agro",
    },
    {
      target_pdb_id: "1QON",
      target_label: "Insect AChE (IRAC 1A/1B)",
      offtarget_pdb_id: "4EY7",
      offtarget_label: "Human AChE Homolog (Mammalian Neurotox)",
      moa_code: "IRAC 1A/1B",
      domain: "agro",
    },
    {
      target_pdb_id: "3LN1",
      target_label: "COX-2 (Inflammation)",
      offtarget_pdb_id: "1EQG",
      offtarget_label: "COX-1 Constitutive Paralog (GI Ulcer Risk)",
      moa_code: "Pharma · COX-2",
      domain: "pharma",
    },
    {
      target_pdb_id: "2V5Z",
      target_label: "Human MAO-B (Parkinson's CNS)",
      offtarget_pdb_id: "2Z5X",
      offtarget_label: "Human MAO-A Paralog (Cheese-Effect Risk)",
      moa_code: "Pharma · MAO-B",
      domain: "pharma",
    },
    {
      target_pdb_id: "1IEP",
      target_label: "BCR-ABL1 Kinase (Oncology)",
      offtarget_pdb_id: "5VA2",
      offtarget_label: "Human hERG Channel (QT Prolongation Risk)",
      moa_code: "Pharma · ABL1",
      domain: "pharma",
    },
    {
      target_pdb_id: "1M17",
      target_label: "EGFR Kinase (Oncology)",
      offtarget_pdb_id: "1TQN",
      offtarget_label: "Human CYP3A4 (Hepatic DDI Risk)",
      moa_code: "Pharma · EGFR",
      domain: "pharma",
    },
    {
      target_pdb_id: "1HCK",
      target_label: "CDK2 Cell-Cycle Kinase (Ser/Thr)",
      offtarget_pdb_id: "3BLQ",
      offtarget_label: "CDK9 P-TEFb Paralog (Transcriptional Toxicity)",
      moa_code: "Pharma · CDK2/CDK9",
      domain: "pharma",
    },
    {
      target_pdb_id: "4MNE",
      target_label: "BRAF V600E Kinase (Ser/Thr)",
      offtarget_pdb_id: "5VA2",
      offtarget_label: "Human hERG K+ Channel (QT Prolongation Risk)",
      moa_code: "Pharma · BRAF/hERG",
      domain: "pharma",
    },
  ],

  runCofoldingSelectivityPair: async (): Promise<CofoldingSelectivityPairResponse> =>
    requireLiveServer("Boltz-2 Target vs. Off-Target Co-Folding Validation"),

  generateBricsHops: async (): Promise<BricsHopResponse> =>
    requireLiveServer("BRICS Scaffold Hopping"),

  trainQsarModel: async (): Promise<QsarModelSummary> =>
    requireLiveServer("Local QSAR Training"),

  listQsarModels: async (): Promise<QsarModelSummary[]> => [],

  getQsarModelDetail: async (): Promise<QsarModelDetailResponse> =>
    requireLiveServer("QSAR Model Inspector"),

  predictWithQsar: async (): Promise<QsarBatchPredictResponse> =>
    requireLiveServer("QSAR Batch Endpoint Predictor"),

  deleteQsarModel: async (): Promise<{ deleted: boolean; id: number }> =>
    requireLiveServer("Local QSAR Training"),

  getQsarActivityCliffs: async (): Promise<QsarActivityCliffsResponse> =>
    requireLiveServer("QSAR Activity-Cliff MMP Analysis"),

  listMoaGroups: async (system?: string): Promise<MoaGroupItem[]> => {
    const list = embedded.moa_groups || [];
    if (!system) return list;
    const up = system.trim().toUpperCase();
    return list.filter((m) => m.system.toUpperCase() === up);
  },

  runWideNetScreen: async (): Promise<WideNetScreenResponse> =>
    requireLiveServer("Wide-Net Hit Discovery Funnel"),

  listDiscoveryRuns: async (limit = 30): Promise<DiscoveryRunSummary[]> => {
    const st = loadState();
    return st.discovery_runs.slice(0, limit).map((r, idx) => ({
      id: r.id || idx + 1,
      run_name: r.run_name,
      domain_profile: r.domain_profile,
      input_count: r.summary?.raw_input_count ?? r.hits?.length ?? 0,
      returned_count: r.summary?.returned_count ?? r.hits?.length ?? 0,
      summary: r.summary,
      created_at: r.created_at || new Date().toISOString(),
    }));
  },

  getDiscoveryRun: async (runId: number): Promise<WideNetScreenResponse> => {
    const st = loadState();
    const found =
      st.discovery_runs.find((r, idx) => (r.id || idx + 1) === runId) || st.discovery_runs[0];
    if (!found) {
      throw new Error(`Discovery snapshot #${runId} not found.`);
    }
    return found;
  },

  deleteDiscoveryRun: async (runId: number): Promise<{ deleted: boolean; id: number }> => {
    const st = loadState();
    st.discovery_runs = st.discovery_runs.filter((r, idx) => (r.id || idx + 1) !== runId);
    saveState(st);
    return { deleted: true, id: runId };
  },

  listCustomAlerts: async (): Promise<CustomAlertRecord[]> => loadState().custom_alerts,

  createCustomAlert: async (payload: {
    name: string;
    smarts: string;
    severity?: string;
    category?: string;
    domain?: string;
    remediation?: string;
    enabled?: boolean;
  }): Promise<CustomAlertRecord> => {
    const st = loadState();
    const now = new Date().toISOString();
    const rec: CustomAlertRecord = {
      id: st.nextId++,
      name: payload.name,
      smarts: payload.smarts,
      severity: payload.severity || "medium",
      category: payload.category || "Custom",
      domain: payload.domain || "all",
      remediation: payload.remediation || "",
      enabled: payload.enabled !== false,
      created_at: now,
      updated_at: now,
    };
    st.custom_alerts.unshift(rec);
    saveState(st);
    return rec;
  },

  updateCustomAlert: async (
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
  ): Promise<CustomAlertRecord> => {
    const st = loadState();
    const rec = st.custom_alerts.find((a) => a.id === alertId);
    if (!rec) throw new Error(`Custom alert #${alertId} not found.`);
    Object.assign(rec, payload, { updated_at: new Date().toISOString() });
    saveState(st);
    return rec;
  },

  deleteCustomAlert: async (alertId: number): Promise<{ deleted: boolean; id: number }> => {
    const st = loadState();
    st.custom_alerts = st.custom_alerts.filter((a) => a.id !== alertId);
    saveState(st);
    return { deleted: true, id: alertId };
  },

  screenAlerts: async (payload: { smiles: string }): Promise<AlertScreenResponse> => {
    const prof = requirePackedProfile(payload.smiles);
    const counts = { high: 0, medium: 0, info: 0 };
    for (const a of prof.alerts) {
      if (a.severity === "high") counts.high++;
      else if (a.severity === "medium") counts.medium++;
      else counts.info++;
    }
    return {
      canonical_smiles: prof.canonical_smiles,
      svg_clean: prof.svg,
      svg_alerts: prof.svg_alerts,
      alerts: prof.alerts,
      severity_counts: counts,
      test_smarts_match_count: 0,
      test_smarts_svg: null,
    };
  },

  getCacheStats: async (): Promise<CacheStatsResponse> => ({
    db_path: "localStorage (mollab_portable_state_v1)",
    db_size_kb: 0,
    total_cache_entries: Object.keys(embedded.profiles || {}).length,
    categories: [],
    table_counts: {},
  }),

  clearCache: async (): Promise<CacheClearResponse> => ({
    category: "all",
    deleted_count: 0,
    remaining_count: Object.keys(embedded.profiles || {}).length,
  }),

  getGhsHazards: async (smiles: string): Promise<GhsHazardResponse> => {
    const canon = resolveCanonicalFromPack(smiles);
    if (canon && embedded.ghs?.[canon]) {
      return embedded.ghs[canon];
    }
    return {
      found: false,
      inchikey: "",
      cid: null,
      source_url: null,
      signal_word: null,
      pictograms: [],
      h_statements: [],
      high_concern_codes: [],
      cached: true,
      error: null,
    };
  },

  getHazardDatasetsStatus: async (): Promise<HazardDatasetsStatusResponse> =>
    embedded.datasets_status || { datasets: [] },

  syncHazardDatasets: async (): Promise<HazardDatasetsStatusResponse> =>
    requireLiveServer("Hazard Dataset Download & Sync"),

  getCropHazardDatasets: async (smiles: string): Promise<CropHazardDatasetsResponse> => {
    const canon = resolveCanonicalFromPack(smiles);
    if (canon && embedded.crop_hazards?.[canon]) {
      return embedded.crop_hazards[canon];
    }
    return {
      canonical_smiles: canon || smiles,
      inchikey: "",
      bee_toxicity: {
        dataset_synced: false,
        dataset_count: 0,
        risk_level: "Unknown",
        neighbors: [],
      },
      efsa_regulatory: {
        dataset_count: 0,
        banned_or_flagged_proximity: false,
        proximity_summary: "Not cached in pack",
        neighbors: [],
      },
      epa_ecotox: null,
      moa_prediction: null,
    };
  },

  getEpaCtxStatus: async (): Promise<EpaCtxStatusResponse> => ({
    configured: false,
    base_url: "https://comptox.epa.gov/ctx-api",
    ecotox_total: 0,
    ecotox_with_dtxsid: 0,
    ecotox_smiles_linked: 0,
    ecotox_missing_smiles: 0,
    cached_profiles: 0,
  }),

  backfillEcotoxViaCtx: async (): Promise<EpaCtxBackfillResponse> =>
    requireLiveServer("EPA CompTox ECOTOX SMILES Backfill"),

  getEpaCtxProfile: async (smiles: string): Promise<EpaCtxProfileResponse> => {
    const canon = resolveCanonicalFromPack(smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.epa_ctx : null;
    if (cached) return cached;
    requireLiveServer("EPA CompTox / CTX API Enrichment");
  },

  assessEnvironmentalFate: async (payload: {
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
  }): Promise<EnvFateAssessmentResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const base =
      (canon && embedded.env_fate?.[canon]) ||
      (canon ? embedded.cached_panels?.[canon]?.env_fate : null);
    if (!base) {
      requireLiveServer("Environmental Fate & Degradate Assessment");
    }
    const rate = Math.max(1, payload.application_rate_g_ha ?? base.exposure.application_rate_g_ha);
    const usePat = payload.use_pattern ?? base.exposure.use_pattern;
    const soilPh = payload.soil_ph ?? base.exposure.soil_ph;
    const nApps = Math.max(1, payload.num_applications ?? base.exposure.num_applications);
    const bufM = Math.max(0, payload.buffer_zone_m ?? base.exposure.buffer_zone_m);

    const kDeg = Math.LN2 / Math.max(1, base.soil_dt50_days);
    let maf = 0;
    for (let i = 0; i < nApps; i++) {
      maf += Math.exp(-kDeg * 14 * i);
    }
    const rateEff = rate * maf;

    const interpDrift = (b: number) => {
      if (b <= 1) return 0.0277;
      if (b <= 5) return 0.0277 - ((b - 1) / 4) * (0.0277 - 0.0057);
      if (b <= 10) return 0.0057 - ((b - 5) / 5) * (0.0057 - 0.0029);
      if (b <= 20) return 0.0029 - ((b - 10) / 10) * (0.0029 - 0.0014);
      return Math.max(0.0005, 0.0014 - (b - 20) * 0.00004);
    };

    const logKocPh =
      soilPh <= 5.5 ? base.log_koc_ph5 : soilPh >= 7.0 ? base.log_koc_ph75 : base.log_koc_ph65;
    const gusPh = Number((Math.log10(Math.max(1, base.soil_dt50_days)) * (4 - logKocPh)).toFixed(2));
    const kocVal = Math.max(1, 10 ** logKocPh);
    const runoff = Math.max(0.0005, Math.min(0.025, 0.015 / (1 + kocVal / 350)));
    const drift =
      usePat === "seed_treatment" ? 0.0008 : usePat === "soil_incorporated" ? 0.0012 : interpDrift(bufM);
    const soilInterc = usePat === "seed_treatment" ? 0.9 : usePat === "soil_incorporated" ? 1.0 : 0.65;
    const beeFactor = usePat === "seed_treatment" ? 0.15 : usePat === "soil_incorporated" ? 0.05 : 1.0;
    const opFactor = usePat === "seed_treatment" ? 0.35 : usePat === "soil_incorporated" ? 0.6 : 1.0;

    const pecSw = Number((rateEff * (drift + runoff) * 0.3333).toFixed(3));
    const pecSoil = Number((rateEff * soilInterc * 0.001333).toFixed(4));
    const gwFactor = base.tfa_precursor
      ? gusPh > 2.0
        ? 0.0025
        : 0.0018
      : gusPh > 2.8
      ? 0.0015 + 0.0012 * Math.min(3, gusPh - 2.8)
      : gusPh >= 1.8
      ? 0.0003 + 0.0012 * (gusPh - 1.8)
      : Math.max(0.00002, 0.0003 * Math.max(0.05, gusPh / 1.8));
    const pecGw = Number((rateEff * soilInterc * gwFactor).toFixed(4));

    const pecSwMg = Math.max(pecSw / 1000, 1e-9);
    const aqTer = Number(Math.min(99999, base.exposure.aquatic_ec50_mg_l / pecSwMg).toFixed(2));
    const aqRq = Number((pecSwMg / Math.max(base.exposure.aquatic_ec50_mg_l, 1e-9)).toFixed(4));
    const aqStatus = aqTer < 10 ? "High Risk" : aqTer < 100 || aqRq >= 0.05 ? "Mitigation Needed" : "Pass";

    const beeHq = Number(((rate * beeFactor) / base.exposure.bee_ld50_ug_bee).toFixed(2));
    const beeRq = Number(((rate * 0.000892 * 2.7 * beeFactor) / base.exposure.bee_ld50_ug_bee).toFixed(3));
    const beeStatus = beeHq >= 200 || beeRq >= 0.4 ? "High Risk" : beeHq >= 50 || beeRq >= 0.1 ? "Caution" : "Low Risk";

    const opDose = Number((rate * 0.00025 * (base.exposure.dermal_absorption_pct / 100) * opFactor).toFixed(6));
    const opPct = Number(((100 * opDose) / Math.max(base.exposure.aoel_mg_kg_day, 1e-6)).toFixed(1));
    const opMos = Number((base.exposure.aoel_mg_kg_day / Math.max(opDose, 1e-9)).toFixed(2));
    const opStatus = opPct > 100 ? "Exceeds AOEL" : opPct > 50 ? "Marginal (Enhanced PPE)" : "Pass";

    return {
      ...base,
      cached: true,
      exposure: {
        ...base.exposure,
        application_rate_g_ha: Number(rate.toFixed(1)),
        use_pattern: usePat,
        soil_ph: Number(soilPh.toFixed(2)),
        num_applications: nApps,
        buffer_zone_m: Number(bufM.toFixed(1)),
        effective_rate_g_ha: Number(rateEff.toFixed(1)),
        log_koc_at_ph: logKocPh,
        gus_at_ph: gusPh,
        gus_class_at_ph: gusPh > 2.8 ? "High (Leacher)" : gusPh >= 1.8 ? "Transition" : "Low (Non-Leacher)",
        pec_surface_water_ug_l: pecSw,
        pec_soil_mg_kg: pecSoil,
        pec_groundwater_ug_l: pecGw,
        aquatic_ter: aqTer,
        aquatic_rq: aqRq,
        aquatic_status: aqStatus,
        bee_hq_efsa: beeHq,
        bee_rq_beerex: beeRq,
        bee_status: beeStatus,
        operator_dose_mg_kg_day: opDose,
        operator_pct_aoel: opPct,
        operator_mos: opMos,
        operator_status: opStatus,
      },
    };
  },
};
