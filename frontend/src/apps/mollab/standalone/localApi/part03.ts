import type {
  AssayFeedbackImportResponse,
  CompoundExperimentalEvidenceResponse,
  CropSelectivityResponse,
  CustomDatasetPreviewResponse,
  CustomDatasetRecord,
  CustomDatasetSearchResponse,
  CustomDatasetsListResponse,
  DockingResistanceScanResponse,
  ExperimentalQsarExtractResponse,
  FeaturizerBenchmarkResponse,
  FeaturizersStatusResponse,
  FormulationTankMixResponse,
  GisBenchmarkSitePreset,
  GisFieldSiteResult,
  GisFieldTrialRequest,
  GisFieldTrialResponse,
  GisSiteProbeRequest,
  IuclidDossierSummary,
  IuclidImportResponse,
  IuclidStudyRecord,
  KinomeKinaseRequest,
  KinomeKinaseResponse,
  KinomePresetsResponse,
  KinomeProteinRequest,
  KinomeProteinResponse,
  MdEngineStatusResponse,
  MoaDeepResponse,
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
  PharmaPopulationsResponse,
  PharmaTranslationResponse,
  PharmacophoreExtractResponse,
  PharmacophoreScreenResponse,
  PlantBiokineticsOverlayResponse,
  PlantBiokineticsResponse,
  PlantTranslationBenchmarkItem,
  PlantTranslationDiagnoseResponse,
  PlantTranslationGapResponse,
  PocketDetectResponse,
  PoseStabilityResponse,
  ProMaskEnumResponse,
  QuantumProfileResponse,
  ResistanceDurabilityResponse,
  SoilLeachingResponse,
  TargetSelectivityResponse,
  ZenodoInspectResponse,
} from "../../types";
import {
  OFFLINE_GIS_BENCHMARK_SITES,
  diagnosePharmaTranslationLocal,
  embedded,
  getDefaultDemoNotebookEntries,
  listKinomePresetsOffline,
  probeGisFieldSiteOffline,
  queryKinomeKinaseOffline,
  queryKinomeProteinOffline,
  requireLiveServer,
  requirePackedProfile,
  resolveCanonicalFromPack,
  simulateGisFieldTrialsOffline,
  simulatePharmaPopulationsLocal,
} from "./core";

export const localApiPart03 = {
  predictMoaDeep: async (payload: { smiles: string }): Promise<MoaDeepResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.moa_deep : null;
    if (cached) return cached;
    requireLiveServer("Deep ML / 3D USRCAT MoA Classification");
  },

  lookupMoaSelectivity: async (): Promise<TargetSelectivityResponse> =>
    requireLiveServer("ChEMBL Cross-Species Target Selectivity"),

  runDockingResistanceScan: async (): Promise<DockingResistanceScanResponse> =>
    requireLiveServer("WT vs. Resistant-Mutant TSR Docking Scan"),

  listCustomDatasets: async (): Promise<CustomDatasetsListResponse> => ({
    datasets: [],
    catalog: [],
  }),

  previewCustomDataset: async (): Promise<CustomDatasetPreviewResponse> =>
    requireLiveServer("Custom Dataset Preview & Schema Inference"),

  importCustomDataset: async (): Promise<CustomDatasetRecord> =>
    requireLiveServer("Custom Dataset Ingestion & Indexing"),

  inspectZenodoRecord: async (): Promise<ZenodoInspectResponse> =>
    requireLiveServer("Zenodo DOI Inspection"),

  importZenodoDataset: async (): Promise<CustomDatasetRecord> =>
    requireLiveServer("Zenodo Dataset Download & Sync"),

  syncCatalogDataset: async (): Promise<CustomDatasetRecord> =>
    requireLiveServer("Curated Zenodo Catalog Sync"),

  searchCustomDataset: async (): Promise<CustomDatasetSearchResponse> =>
    requireLiveServer("Custom Dataset Vector Search"),

  deleteCustomDataset: async (): Promise<{ deleted: boolean; id: number }> =>
    requireLiveServer("Delete Custom Dataset"),

  listFeaturizers: async (): Promise<FeaturizersStatusResponse> => ({
    featurizers: [],
    benchmark_presets: [],
  }),

  benchmarkFeaturizers: async (): Promise<FeaturizerBenchmarkResponse> =>
    requireLiveServer("Pluggable Featurizer CV Benchmark"),

  importAssayFeedback: async (): Promise<AssayFeedbackImportResponse> =>
    requireLiveServer("Wet-Lab Assay CSV Ingestion & QSAR Retrain"),

  simulatePlantBiokinetics: async (): Promise<PlantBiokineticsResponse> =>
    requireLiveServer("Agro Plant Phloem/Xylem Biokinetics"),

  diagnosePharmaTranslation: async (payload: {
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
  }): Promise<PharmaTranslationResponse> => {
    const prof = requirePackedProfile(payload.smiles, payload.name);
    return diagnosePharmaTranslationLocal(prof, payload);
  },

  simulatePharmaPopulations: async (payload: {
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
  }): Promise<PharmaPopulationsResponse> => {
    const prof = requirePackedProfile(payload.smiles, payload.name);
    return simulatePharmaPopulationsLocal(prof, payload);
  },

  simulatePlantBiokineticsOverlay: async (): Promise<PlantBiokineticsOverlayResponse> =>
    requireLiveServer("Agro Plant Biokinetics Cohort Overlay"),

  diagnosePlantTranslation: async (): Promise<PlantTranslationDiagnoseResponse> =>
    requireLiveServer("In Vitro to In Planta 6-Barrier Diagnostic"),

  getPlantTranslationBenchmarks: async (): Promise<PlantTranslationBenchmarkItem[]> => [
    {
      name: "2,4-D Ethyl Ester (Pro-Herbicide)",
      smiles: "CCOC(=O)COc1ccc(Cl)cc1Cl",
      enzyme_pic50: 5.8,
      plant_ped50: 7.4,
      mechanism_tag: "Pro-Ester Bioactivation",
      target_compartment: "cytosol",
      lesson_plain: "Weak in a test tube before the ester cap comes off, but slips straight through waxy leaves and unlocks 2,4-D acid inside.",
    },
    {
      name: "2,4-D (Free Weak Acid)",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      enzyme_pic50: 7.6,
      plant_ped50: 7.1,
      mechanism_tag: "Acid-Trapped Systemic",
      target_compartment: "cytosol",
      lesson_plain: "Slightly slower leaf entry than the ester, then rides the phloem highway to growing roots cleanly.",
    },
    {
      name: "Mesotrione (HPPD Triketone)",
      smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      enzyme_pic50: 8.2,
      plant_ped50: 7.7,
      mechanism_tag: "Chloroplast Stroma Acid",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "Balances leaf uptake with weak-acid concentration inside the chloroplast where HPPD lives.",
    },
    {
      name: "Quizalofop-P-ethyl (ACCase Ester)",
      smiles: "CCOC(=O)C(C)Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1",
      enzyme_pic50: 6.1,
      plant_ped50: 7.8,
      mechanism_tag: "Pro-Ester Bioactivation",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "Classic grass pro-herbicide: foliar ester penetrates rapidly, then plant carboxylesterases liberate the potent plastidic ACCase inhibitor.",
    },
    {
      name: "Bentazon (Weak Acid PSII)",
      smiles: "CC(C)N1S(=O)(=O)Nc2ccccc2C1=O",
      enzyme_pic50: 7.8,
      plant_ped50: 7.3,
      mechanism_tag: "Balanced Contact Acid",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "Clean metabolic stability and compact polarity allow efficient chloroplast translation.",
    },
    {
      name: "Basic Amine Target Analog (Vacuole Trap)",
      smiles: "CN(C)CCOc1ccc(-c2nc3ccccc3[nH]2)cc1",
      enzyme_pic50: 8.1,
      plant_ped50: 5.2,
      mechanism_tag: "Vacuolar Base Trap",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "Potent on purified enzyme, but its basic amine tail locks >80% inside the acidic plant vacuole waste sac away from the chloroplast.",
    },
    {
      name: "High-LogP Wax-Locked Inhibitor",
      smiles: "CCCCCCCCOc1ccc(Oc2ccc(C(F)(F)F)cc2Cl)cc1",
      enzyme_pic50: 8.3,
      plant_ped50: 5.1,
      mechanism_tag: "Cuticular Wax Lock-Up",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "So greasy (cLogP > 6) that it dissolves permanently into the outer leaf wax and barely enters watery plant cells.",
    },
    {
      name: "GST/UGT-Labile Chloro-Phenol Analog",
      smiles: "Oc1ccc(Cl)c(NC(=O)CCl)c1",
      enzyme_pic50: 7.9,
      plant_ped50: 5.0,
      mechanism_tag: "Rapid Plant Detox (GST+UGT)",
      target_compartment: "chloroplast_stroma",
      lesson_plain: "Unmasked phenol + reactive chloroacetamide trigger both sugar-tagging (UGT) and glutathione (GST) cleanup in <2 hours.",
    },
  ],

  analyzePlantTranslationGap: async (): Promise<PlantTranslationGapResponse> =>
    requireLiveServer("Paired Enzyme vs. Plant Drop-Off Analyzer"),

  simulateCropSelectivity: async (): Promise<CropSelectivityResponse> =>
    requireLiveServer("Crop vs. Weed Selectivity & Safener Simulator"),

  enumerateProMasks: async (): Promise<ProMaskEnumResponse> =>
    requireLiveServer("Pro-Herbicide Masking & Vapor Drift Guard"),

  downloadDownstreamPack: async (): Promise<void> =>
    requireLiveServer("Downstream CRO / CADD / Regulatory ZIP Pack Export"),

  getOecdStatus: async (): Promise<OecdToolboxStatusResponse> => ({
    installed: false,
    binary_path: "",
    base_url: "http://127.0.0.1:16384",
    reachable: false,
    managed_running: false,
    toolbox_version: "",
    webapi_version: "",
    profiler_count: 0,
    simulator_count: 0,
    workflow_count: 0,
    calculator_count: 0,
    simulators: [],
    workflows: [],
    profilers: [],
    databases: [],
    message: "Portable standalone mode uses built-in open Cramer/Verhaar rules.",
    error: "",
  }),

  startOecdWebApi: async (): Promise<OecdToolboxStatusResponse> =>
    requireLiveServer("OECD QSAR Toolbox WebAPI Lifecycle"),

  stopOecdWebApi: async (): Promise<OecdToolboxStatusResponse> =>
    requireLiveServer("OECD QSAR Toolbox WebAPI Lifecycle"),

  assessOecdToolbox: async (): Promise<OecdAssessResponse> =>
    requireLiveServer("OECD QSAR Toolbox Assessment"),

  runOecdWorkflow: async (): Promise<OecdWorkflowRunResponse> =>
    requireLiveServer("OECD QSAR Toolbox Automated Workflow"),

  downloadOecdWorkflowReportPdf: async (): Promise<void> =>
    requireLiveServer("OECD QPRF PDF Report"),

  screenDegradatesOecdGenotox: async (): Promise<OecdDegradateGenotoxResponse> =>
    requireLiveServer("OECD Degradate Genotoxicity Screen"),

  runOecdGrouping: async (): Promise<OecdGroupingResponse> =>
    requireLiveServer("OECD Mechanistic Category Grouping"),

  listOecdQsarModels: async (): Promise<OecdQsarListResponse> => ({ models: [] }),

  applyOecdQsarModel: async (): Promise<OecdQsarApplyResponse> =>
    requireLiveServer("OECD / EPISUITE / ECOSAR QSAR Model"),

  downloadOecdQsarReportPdf: async (): Promise<void> =>
    requireLiveServer("OECD QPRF PDF Report"),

  downloadOecdQmrfPdf: async (): Promise<void> =>
    requireLiveServer("OECD QMRF PDF Report"),

  importIuclidDossier: async (): Promise<IuclidImportResponse> =>
    requireLiveServer("IUCLID .i6z Dossier Ingestion"),

  importSampleIuclidDossier: async (): Promise<IuclidImportResponse> =>
    requireLiveServer("IUCLID .i6z Sample Dossier Import"),

  listIuclidDossiers: async (): Promise<IuclidDossierSummary[]> => [],

  listIuclidStudies: async (): Promise<IuclidStudyRecord[]> => [],

  deleteIuclidDossier: async (): Promise<{ deleted: boolean; id: number }> =>
    requireLiveServer("Delete IUCLID Dossier"),

  getExperimentalEvidence: async (smiles: string): Promise<CompoundExperimentalEvidenceResponse> => ({
    canonical_smiles: smiles,
    inchikey: "",
    cas: null,
    experimental_count: 0,
    in_silico_dossier_count: 0,
    iuclid_count: 0,
    oecd_experimental_count: 0,
    oecd_total_corpus_count: 0,
    wetlab_count: 0,
    records: [],
    predicted_vs_measured: [],
  }),

  extractExperimentalQsarDataset: async (params?: {
    endpoint_key?: string;
  }): Promise<ExperimentalQsarExtractResponse> => ({
    endpoint_key: params?.endpoint_key || "log_kow",
    endpoint_label: "Experimental Log Kow",
    units: "",
    row_count: 0,
    iuclid_rows: 0,
    oecd_rows: 0,
    wetlab_rows: 0,
    labeled_text: "",
    rows: [],
  }),

  speakTts: async (): Promise<Blob> =>
    requireLiveServer("Gemini Studio Voice Narration"),

  optimizeFormulationTankMix: async (): Promise<FormulationTankMixResponse> =>
    requireLiveServer("Formulation & Tank-Mix Optimizer"),

  simulateResistanceDurability: async (): Promise<ResistanceDurabilityResponse> =>
    requireLiveServer("Multi-Season Resistance Durability Simulator"),

  simulateSoilColumnLeaching: async (): Promise<SoilLeachingResponse> =>
    requireLiveServer("Soil Column Leaching & Buffer Simulator"),

  getGisPresets: async (): Promise<GisBenchmarkSitePreset[]> =>
    OFFLINE_GIS_BENCHMARK_SITES,

  simulateGisFieldTrials: async (payload: GisFieldTrialRequest): Promise<GisFieldTrialResponse> =>
    simulateGisFieldTrialsOffline(payload),

  probeGisFieldSite: async (payload: GisSiteProbeRequest): Promise<GisFieldSiteResult> =>
    probeGisFieldSiteOffline(payload),

  listKinomePresets: async (): Promise<KinomePresetsResponse> =>
    listKinomePresetsOffline(),

  queryKinomeKinase: async (payload: KinomeKinaseRequest): Promise<KinomeKinaseResponse> =>
    queryKinomeKinaseOffline(payload),

  queryKinomeProtein: async (payload: KinomeProteinRequest): Promise<KinomeProteinResponse> =>
    queryKinomeProteinOffline(payload),

  listNotebookEntries: async (params?: {
    q?: string;
    category?: string;
    status?: string;
    project_id?: number | null;
    smiles?: string;
    pinned_only?: boolean;
    limit?: number;
  }): Promise<NotebookEntryRecord[]> => {
    const raw = window.localStorage.getItem("mollab_portable_notebook_v1");
    let list: NotebookEntryRecord[] = [];
    if (raw === null) {
      list = getDefaultDemoNotebookEntries();
      try {
        window.localStorage.setItem("mollab_portable_notebook_v1", JSON.stringify(list));
      } catch {
        // ignore storage quota errors
      }
    } else {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    const q = (params?.q || "").trim().toLowerCase();
    const cat = (params?.category || "").trim();
    const stFilter = (params?.status || "").trim();
    const smi = (params?.smiles || "").trim();
    return list
      .filter((item) => {
        if (cat && cat !== "all" && item.category !== cat) return false;
        if (stFilter && stFilter !== "all" && (item.status || "draft") !== stFilter) return false;
        if (params?.project_id != null && item.project_id !== params.project_id) return false;
        if (smi && item.active_smiles !== smi && !(item.molecules || []).some((m) => m.smiles === smi)) return false;
        if (params?.pinned_only && !item.pinned) return false;
        if (q) {
          const molHay = (item.molecules || []).map((m) => `${m.name || ""} ${m.smiles}`).join(" ");
          const hay = `${item.title} ${item.content} ${item.prompt} ${item.active_name} ${item.tags.join(" ")} ${molHay}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
      .slice(0, params?.limit ?? 100);
  },

  createNotebookEntry: async (payload: {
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
  }): Promise<NotebookEntryRecord> => {
    const raw = window.localStorage.getItem("mollab_portable_notebook_v1");
    let list: NotebookEntryRecord[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    const now = new Date().toISOString();
    const nextId = list.reduce((mx, x) => Math.max(mx, x.id), 0) + 1;
    const rawMols: NotebookMoleculeAttachment[] =
      payload.molecules && payload.molecules.length > 0
        ? payload.molecules.map((m) => {
            const prof = embedded.profiles?.[m.smiles] || embedded.profiles?.[resolveCanonicalFromPack(m.smiles) || ""];
            return {
              ...m,
              canonical_smiles: m.canonical_smiles || prof?.canonical_smiles || m.smiles,
              svg: m.svg || prof?.svg || "",
              formula: m.formula || prof?.formula || "",
              mw: m.mw ?? prof?.descriptors?.mw ?? null,
              clogp: m.clogp ?? prof?.descriptors?.clogp ?? null,
              tpsa: m.tpsa ?? prof?.descriptors?.tpsa ?? null,
              qed: m.qed ?? prof?.descriptors?.qed ?? null,
            };
          })
        : payload.active_smiles
        ? [
            {
              smiles: payload.active_smiles,
              name: payload.active_name || payload.active_smiles.slice(0, 24),
              role: "Lead",
              canonical_smiles: payload.active_smiles,
              svg: embedded.profiles?.[payload.active_smiles]?.svg || "",
            },
          ]
        : [];
    const rec: NotebookEntryRecord = {
      id: nextId,
      project_id: payload.project_id ?? null,
      title: payload.title.trim(),
      category: payload.category || "agent_answer",
      status: payload.status || "draft",
      prompt: payload.prompt || "",
      content: payload.content.trim(),
      active_smiles: payload.active_smiles || rawMols[0]?.smiles || "",
      active_name: payload.active_name || rawMols[0]?.name || "",
      model: payload.model || "",
      tags: payload.tags || [],
      molecules: rawMols,
      metrics: payload.metrics || [],
      pinned: Boolean(payload.pinned),
      created_at: now,
      updated_at: now,
    };
    window.localStorage.setItem("mollab_portable_notebook_v1", JSON.stringify([rec, ...list]));
    return rec;
  },

  updateNotebookEntry: async (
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
  ): Promise<NotebookEntryRecord> => {
    const raw = window.localStorage.getItem("mollab_portable_notebook_v1");
    let list: NotebookEntryRecord[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    const idx = list.findIndex((x) => x.id === entryId);
    if (idx < 0) throw new Error("Notebook entry not found");
    const cur = list[idx];
    const updated: NotebookEntryRecord = {
      ...cur,
      title: payload.title !== undefined ? payload.title.trim() : cur.title,
      content: payload.content !== undefined ? payload.content.trim() : cur.content,
      category: payload.category !== undefined ? payload.category : cur.category,
      status: payload.status !== undefined ? payload.status : cur.status || "draft",
      active_smiles: payload.active_smiles !== undefined ? payload.active_smiles : cur.active_smiles,
      active_name: payload.active_name !== undefined ? payload.active_name : cur.active_name,
      tags: payload.tags !== undefined ? payload.tags : cur.tags,
      molecules: payload.molecules !== undefined ? payload.molecules : cur.molecules || [],
      metrics: payload.metrics !== undefined ? payload.metrics : cur.metrics || [],
      pinned: payload.pinned !== undefined ? payload.pinned : cur.pinned,
      project_id: payload.project_id !== undefined ? payload.project_id : cur.project_id,
      updated_at: new Date().toISOString(),
    };
    list[idx] = updated;
    window.localStorage.setItem("mollab_portable_notebook_v1", JSON.stringify(list));
    return updated;
  },

  deleteNotebookEntry: async (entryId: number): Promise<{ deleted: boolean; id: number }> => {
    const raw = window.localStorage.getItem("mollab_portable_notebook_v1");
    let list: NotebookEntryRecord[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    const next = list.filter((x) => x.id !== entryId);
    window.localStorage.setItem("mollab_portable_notebook_v1", JSON.stringify(next));
    return { deleted: next.length < list.length, id: entryId };
  },

  detectProteinPockets: async (): Promise<PocketDetectResponse> =>
    requireLiveServer("Voronoi Blind Pocket Finder"),

  extractPharmacophore: async (): Promise<PharmacophoreExtractResponse> =>
    requireLiveServer("3D Pharmacophore Extractor"),

  screenPharmacophore: async (): Promise<PharmacophoreScreenResponse> =>
    requireLiveServer("3D Pharmacophore & Scaffold-Hop Screener"),

  getMdEngineStatus: async (): Promise<MdEngineStatusResponse> => ({
    available: false,
    openmm_version: null,
    active_platform: null,
    available_platforms: [],
    device_name: null,
    note: "OpenMM GPU Pose-Stability MD requires the live local MolLab server.",
  }),

  runPoseStabilityMd: async (): Promise<PoseStabilityResponse> =>
    requireLiveServer("OpenMM GPU Pose-Stability MD"),

  computeQuantumProfile: async (): Promise<QuantumProfileResponse> =>
    requireLiveServer("Quantum Electronics & 3D ESP"),
};
