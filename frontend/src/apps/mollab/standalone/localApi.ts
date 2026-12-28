import embeddedDataRaw from "@mollab-embedded-data";
import type {
  AgentChatResponse,
  AgentThreadDetailResponse,
  AgentThreadSummary,
  AlertScreenResponse,
  AnalyticalBundleResponse,
  AssayFeedbackImportResponse,
  BenchBufferRecipeResponse,
  BenchCalibrationResponse,
  BenchKineticsResponse,
  BenchPresetsResponse,
  BenchStockRecipeResponse,
  BenchTitrationResponse,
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
  StructureSearchHit,
  StructureSearchRequest,
  StructureSearchResponse,
  CacheClearResponse,
  CachedPanelsResponse,
  CacheStatsResponse,
  CalibratedTriageResponse,
  CellGemmaPerturbationResponse,
  ChemistryPulseItem,
  ChemistryPulseResponse,
  ChemistryPulseSource,
  ChemistryPulseSourcesResponse,
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  CompareResponse,
  CompareRow,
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
  LiteratureRerankResponse,
  MdEngineStatusResponse,
  MedChemCopilotResponse,
  MemoryReindexResponse,
  MemorySearchResponse,
  MemoryStatusResponse,
  MetabolitesResponse,
  MmpTransformItem,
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
  PharmacophoreScreenResponse,
  PhysOrgOverviewResponse,
  PhysOrgPresetItem,
  PlantBiokineticsOverlayResponse,
  PlantBiokineticsResponse,
  PlantTranslationBenchmarkItem,
  PlantTranslationDiagnoseResponse,
  PlantTranslationGapResponse,
  PocketDetectResponse,
  PoseSanityResponse,
  PoseStabilityResponse,
  QuantumIrResponse,
  QuantumOrbitalsResponse,
  QuantumProfileResponse,
  ProMaskEnumResponse,
  ProjectRecord,
  PublicHarvestImportResponse,
  PublicHarvestPresetsResponse,
  PublicHarvestResponse,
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
} from "../types";
import {
  computeBenchRecipeLocal,
  fitBenchCalibrationLocal,
  fitBenchKineticsLocal,
  runBenchTitrationLocal,
} from "./benchEngine";
import { computeFormulationOffline } from "./formulationEngine";
import {
  OFFLINE_WETLAB_PRESETS,
  fitAdmeAssayLocal,
  fitEnvFateAssayLocal,
  fitPlatePotencyAssayLocal,
} from "./wetlabAssaysEngine";
import {
  OFFLINE_GIS_BENCHMARK_SITES,
  probeGisFieldSiteOffline,
  simulateGisFieldTrialsOffline,
} from "./gisOfflineEngine";
import {
  listKinomePresetsOffline,
  queryKinomeKinaseOffline,
  queryKinomeProteinOffline,
} from "./kinomeOfflineData";
import { parseInstrumentFileClient } from "./instrumentParser";
import {
  diagnosePharmaTranslationLocal,
  simulatePbpkLocal,
  simulatePbpkOverlayLocal,
  simulatePharmaPopulationsLocal,
} from "./pbpkEngine";

const STORAGE_KEY = "mollab_portable_state_v1";

interface SeedCompoundEntry {
  id: number;
  project_id: number;
  project_name: string;
  name: string;
  smiles: string;
  canonical_smiles: string;
  inchikey: string;
  formula: string;
  mw?: number | null;
  clogp?: number | null;
  tpsa?: number | null;
  qed?: number | null;
  sa_score?: number | null;
  pains_count: number;
  pbpk_summary: Record<string, any>;
  experimental: Record<string, any>;
  notes: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

interface EmbeddedPackShape {
  meta: {
    title: string;
    generated_at: string;
    demo_only: boolean;
    compound_count: number;
    project_count: number;
    discovery_run_count: number;
  };
  engine_status?: EngineStatusResponse;
  gpu_status?: GpuEnginesStatusResponse;
  datasets_status?: HazardDatasetsStatusResponse | null;
  moa_groups?: MoaGroupItem[];
  profiles: Record<string, CompoundProfileResponse>;
  ghs: Record<string, GhsHazardResponse>;
  crop_hazards: Record<string, CropHazardDatasetsResponse>;
  hazard_summaries: Record<string, Record<string, any>>;
  cached_panels: Record<string, CachedPanelsResponse>;
  env_fate?: Record<string, EnvFateAssessmentResponse>;
  conformers: Record<string, ConformersResponse>;
  baseline_pbpk: Record<string, { nca: Record<string, any>; inputs_used: Record<string, any> }>;
  tanimoto_matrix: Record<string, Record<string, number>>;
  mmps?: MmpTransformItem[];
  alias_to_canon: Record<string, string>;
  quick_picks: { name: string; smiles: string; formula: string; domain_profile: DomainProfileId }[];
  explore?: {
    spectra?: {
      presets?: SpectraPresetsResponse["presets"];
      sample_datasets?: SpectraPresetsResponse["sample_datasets"];
      bundles?: Record<string, AnalyticalBundleResponse>;
      sample_analyses?: Record<string, InstrumentAnalysisResponse>;
      mystery_puzzles?: MysteryPuzzleItem[];
      mystery_answers?: Record<
        string,
        {
          name: string;
          canonical_smiles: string;
          svg: string;
          explanation_plain: string;
          explanation_chemist: string;
          choices: { name: string; smiles: string }[];
        }
      >;
      quantum_ir?: Record<string, QuantumIrResponse>;
    };
    physorg?: {
      presets?: PhysOrgPresetItem[];
      overviews?: Record<string, PhysOrgOverviewResponse>;
      torsions?: Record<string, TorsionScanResponse>;
      orbitals?: Record<string, QuantumOrbitalsResponse>;
    };
    reactions?: {
      presets?: ReactionPresetItem[];
      reagents?: ReactionReagentItem[];
      templates?: ReactionTemplateMeta[];
      functional_groups?: Record<string, FunctionalGroupsResponse>;
      simulations?: {
        preset_id: string;
        reactant_a: string;
        reactant_b: string;
        raw_a: string;
        raw_b: string;
        reaction_id: string;
        result: ReactionSimulateResponse;
      }[];
      quizzes?: ReactionQuizItem[];
      quiz_answers?: Record<
        string,
        {
          answer_name: string;
          answer_smiles: string;
          reveal_svg: string;
          explanation_plain: string;
          explanation_chemist: string;
          choices: { name: string; smiles: string }[];
        }
      >;
    };
    bench?: {
      presets?: BenchPresetsResponse;
      titration_seeds?: Record<string, BenchTitrationResponse>;
    };
  } | null;
  seed: {
    projects: ProjectRecord[];
    compounds: SeedCompoundEntry[];
    custom_alerts: CustomAlertRecord[];
    discovery_runs: WideNetScreenResponse[];
  };
}

interface PortableState {
  nextId: number;
  projects: ProjectRecord[];
  compounds: SeedCompoundEntry[];
  custom_alerts: CustomAlertRecord[];
  discovery_runs: WideNetScreenResponse[];
}

const embedded = embeddedDataRaw as unknown as EmbeddedPackShape;

function cloneSeedState(): PortableState {
  const s = JSON.parse(JSON.stringify(embedded.seed || {})) as EmbeddedPackShape["seed"];
  const projects = Array.isArray(s.projects) ? s.projects : [];
  const compounds = Array.isArray(s.compounds) ? s.compounds : [];
  const alerts = Array.isArray(s.custom_alerts) ? s.custom_alerts : [];
  const runs = Array.isArray(s.discovery_runs) ? s.discovery_runs : [];
  const allIds = [
    ...projects.map((p) => p.id),
    ...compounds.map((c) => c.id),
    ...alerts.map((a) => a.id),
    ...runs.map((r) => r.id || 0),
  ];
  return {
    nextId: Math.max(100, ...allIds) + 1,
    projects,
    compounds,
    custom_alerts: alerts,
    discovery_runs: runs,
  };
}

function loadState(): PortableState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = cloneSeedState();
      saveState(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.projects)) {
      return parsed as PortableState;
    }
  } catch {
    // ignore corrupted local storage
  }
  const fresh = cloneSeedState();
  saveState(fresh);
  return fresh;
}

function saveState(state: PortableState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function resolveCanonicalFromPack(rawQuery: string): string | null {
  const q = (rawQuery || "").trim();
  if (!q) return null;
  if (embedded.profiles?.[q]) return q;
  if (embedded.alias_to_canon?.[q]) return embedded.alias_to_canon[q];
  const low = q.toLowerCase();
  if (embedded.alias_to_canon?.[low]) return embedded.alias_to_canon[low];

  for (const [canon, prof] of Object.entries(embedded.profiles || {})) {
    if (
      canon.toLowerCase() === low ||
      prof.name.toLowerCase() === low ||
      (prof.inchikey && prof.inchikey.toLowerCase() === low)
    ) {
      return canon;
    }
  }
  for (const [canon, prof] of Object.entries(embedded.profiles || {})) {
    if (prof.name.toLowerCase().includes(low)) {
      return canon;
    }
  }
  return null;
}

function requirePackedProfile(smilesOrName: string, overrideName?: string): CompoundProfileResponse {
  const canon =
    resolveCanonicalFromPack(smilesOrName) ||
    (overrideName ? resolveCanonicalFromPack(overrideName) : null);
  if (!canon || !embedded.profiles?.[canon]) {
    const sampleNames = (embedded.quick_picks || [])
      .slice(0, 6)
      .map((q) => q.name)
      .join(", ");
    throw new Error(
      `Structure "${smilesOrName.slice(0, 36)}" is not pre-baked in this Portable Pack. Pick a compound from Quick Picks / Library (${sampleNames}) or run the full MolLab backend for arbitrary new SMILES.`
    );
  }
  const prof = embedded.profiles[canon];
  return overrideName?.trim() && overrideName.trim() !== prof.name
    ? { ...prof, name: overrideName.trim() }
    : prof;
}

function hydrateCompoundRecord(entry: SeedCompoundEntry): CompoundRecord {
  const prof = embedded.profiles?.[entry.canonical_smiles];
  return {
    id: entry.id,
    project_id: entry.project_id,
    project_name: entry.project_name,
    name: entry.name,
    smiles: entry.smiles,
    canonical_smiles: entry.canonical_smiles,
    inchikey: entry.inchikey || prof?.inchikey || "",
    formula: entry.formula || prof?.formula || "",
    svg: prof?.svg || "",
    mw: entry.mw ?? prof?.descriptors?.mw ?? null,
    clogp: entry.clogp ?? prof?.descriptors?.clogp ?? null,
    tpsa: entry.tpsa ?? prof?.descriptors?.tpsa ?? null,
    qed: entry.qed ?? prof?.descriptors?.qed ?? null,
    sa_score: entry.sa_score ?? prof?.descriptors?.sa_score ?? null,
    pains_count: entry.pains_count ?? 0,
    profile: (prof as unknown as Record<string, any>) || {},
    admet: (prof?.admet as unknown as Record<string, any>) || {},
    pbpk_summary: entry.pbpk_summary || {},
    experimental: entry.experimental || {},
    notes: entry.notes || "",
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    created_at: entry.created_at,
    updated_at: entry.updated_at,
  };
}

function requireLiveServer(featureName: string): never {
  throw new Error(
    `${featureName} requires a self-hosted MolLab backend (not available in the Browser Demo — run dkokoska/mollab locally for live RDKit, GPU & AI compute).`
  );
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function getPortablePackInfo() {
  return {
    meta: embedded.meta,
    quickPicks: embedded.quick_picks || [],
  };
}

export function exportPortableWorkspaceJson(): string {
  return JSON.stringify(loadState(), null, 2);
}

export function importPortableWorkspaceJson(rawJson: string): void {
  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.projects) || !Array.isArray(parsed.compounds)) {
    throw new Error("Invalid MolLab portable workspace JSON file.");
  }
  saveState(parsed as PortableState);
}

export function restoreSamplePack(): void {
  saveState(cloneSeedState());
}

export function startCleanWorkspace(): void {
  const now = new Date().toISOString();
  saveState({
    nextId: 10,
    projects: [
      {
        id: 1,
        name: "My Clean Workspace",
        target_name: "agro_herbicide",
        description: "Clean portable workspace.",
        compound_count: 0,
        created_at: now,
        updated_at: now,
      },
    ],
    compounds: [],
    custom_alerts: [],
    discovery_runs: [],
  });
}

export function renderLocalDossierHtml(): string {
  const st = loadState();
  const seen = new Set<string>();
  const targetProfiles: CompoundProfileResponse[] = [];
  for (const c of st.compounds) {
    const p = embedded.profiles?.[c.canonical_smiles];
    if (p && !seen.has(c.canonical_smiles)) {
      seen.add(c.canonical_smiles);
      targetProfiles.push(c.name && c.name !== p.name ? { ...p, name: c.name } : p);
    }
  }
  if (targetProfiles.length === 0) {
    targetProfiles.push(...Object.values(embedded.profiles || {}));
  }

  const rowsHtml = targetProfiles
    .map((p) => {
      const d = p.descriptors;
      const hz = embedded.hazard_summaries?.[p.canonical_smiles] || {};
      const pb = embedded.baseline_pbpk?.[p.canonical_smiles]?.nca || {};
      const ticePass = p.agro?.tice_herbicide_pass;
      const ruleBadge =
        ticePass === true
          ? '<span class="badge pass">Tice Pass</span>'
          : ticePass === false
          ? '<span class="badge warn">Tice Flag</span>'
          : `<span class="badge">Lipinski ${4 - (p.rules?.lipinski_violations ?? 0)}/4</span>`;
      const aq = typeof hz.min_aquatic_mg_l === "number" ? `${hz.min_aquatic_mg_l.toFixed(2)} mg/L` : hz.aquatic_ecotox_level || "—";
      const fPct = pb.bioavailability_pct != null ? `${pb.bioavailability_pct}%` : "—";
      const t12 = pb.half_life_hr != null ? `${pb.half_life_hr} h` : "—";
      return `<tr>
        <td class="thumb">${p.svg || ""}</td>
        <td><strong>${escapeHtml(p.name)}</strong><br/><span class="muted mono">${escapeHtml(p.formula)}</span></td>
        <td>${d.mw}</td>
        <td>${d.clogp}</td>
        <td>${d.tpsa}</td>
        <td>${d.qed}</td>
        <td>${ruleBadge}</td>
        <td>${escapeHtml(String(hz.bee_tox_risk || "—"))}</td>
        <td>${escapeHtml(String(aq))}</td>
        <td>${escapeHtml(String(hz.regulatory_flag || "Clean"))}</td>
        <td>${escapeHtml(fPct)} / ${escapeHtml(t12)}</td>
      </tr>`;
    })
    .join("");

  const cardsHtml = targetProfiles
    .map((p) => {
      const d = p.descriptors;
      const hz = embedded.hazard_summaries?.[p.canonical_smiles] || {};
      const pb = embedded.baseline_pbpk?.[p.canonical_smiles]?.nca || {};
      const alertsHtml =
        p.alerts?.length > 0
          ? `<ul class="alert-list">${p.alerts
              .slice(0, 6)
              .map((a) => `<li><strong>${escapeHtml(a.catalog)}:</strong> ${escapeHtml(a.description)}</li>`)
              .join("")}</ul>`
          : `<div class="muted small">No PAINS, Brenk, or agrochemical structural alerts triggered.</div>`;
      return `<div class="card">
        <div class="card-head">
          <div><h3>${escapeHtml(p.name)}</h3><div class="muted small">${escapeHtml(p.formula)} · <code>${escapeHtml(p.inchikey)}</code></div></div>
          <div class="mono smiles-pill">${escapeHtml(p.canonical_smiles)}</div>
        </div>
        <div class="card-grid">
          <div class="svg-box">${p.svg_alerts || p.svg}</div>
          <div>
            <div class="kpi-grid">
              <div class="kpi"><div class="kpi-lbl">MW</div><div class="kpi-val">${d.mw}</div></div>
              <div class="kpi"><div class="kpi-lbl">cLogP / LogD</div><div class="kpi-val">${d.clogp} / ${d.logd_74}</div></div>
              <div class="kpi"><div class="kpi-lbl">TPSA</div><div class="kpi-val">${d.tpsa} Å²</div></div>
              <div class="kpi"><div class="kpi-lbl">QED / SA</div><div class="kpi-val">${d.qed} / ${d.sa_score}</div></div>
              <div class="kpi"><div class="kpi-lbl">Bee ApisTox</div><div class="kpi-val">${escapeHtml(String(hz.bee_tox_risk || "—"))}</div></div>
              <div class="kpi"><div class="kpi-lbl">Regulatory</div><div class="kpi-val">${escapeHtml(String(hz.regulatory_flag || "Clean"))}</div></div>
              <div class="kpi"><div class="kpi-lbl">Oral F%</div><div class="kpi-val">${pb.bioavailability_pct != null ? `${pb.bioavailability_pct}%` : "—"}</div></div>
              <div class="kpi"><div class="kpi-lbl">t½</div><div class="kpi-val">${pb.half_life_hr != null ? `${pb.half_life_hr} h` : "—"}</div></div>
            </div>
            ${alertsHtml}
          </div>
        </div>
      </div>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>${escapeHtml(embedded.meta?.title || "MolLab Portable Dossier")}</title>
<style>
  @page { size: letter; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 22px auto; max-width: 1060px; padding: 0 16px; line-height: 1.45; }
  h1 { font-size: 21px; margin: 0 0 4px; color: #064e3b; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #334155; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin: 22px 0 8px; }
  h3 { font-size: 15px; margin: 0 0 2px; }
  .hero { border: 1px solid #cbd5e1; border-left: 5px solid #059669; border-radius: 8px; padding: 12px 16px; background: #f8fafc; }
  .muted { color: #64748b; }
  .small { font-size: 11px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
  th, td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; vertical-align: middle; }
  th { background: #f1f5f9; font-weight: 600; font-size: 10.5px; text-transform: uppercase; }
  .thumb svg { width: 84px; height: 54px; display: block; }
  .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; border: 1px solid #cbd5e1; }
  .badge.pass { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
  .badge.warn { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 7px; margin-bottom: 9px; }
  .smiles-pill { font-size: 10px; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 3px 6px; border-radius: 4px; max-width: 340px; word-break: break-all; }
  .card-grid { display: grid; grid-template-columns: 220px 1fr; gap: 14px; }
  .svg-box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px; text-align: center; }
  .svg-box svg { max-width: 100%; height: auto; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 6px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 7px; background: #f8fafc; }
  .kpi-lbl { font-size: 9.5px; color: #64748b; text-transform: uppercase; }
  .kpi-val { font-size: 12px; font-weight: 700; }
  .alert-list { margin: 4px 0 0 18px; padding: 0; font-size: 11px; color: #991b1b; }
  @media print { .no-print { display: none; } body { margin: 0; padding: 0; } }
</style></head>
<body>
  <div class="hero">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h1>${escapeHtml(embedded.meta?.title || "MolLab Portable Dossier")}</h1>
      <button class="no-print" onclick="window.print()" style="padding:6px 12px;border-radius:6px;border:1px solid #059669;background:#059669;color:#fff;font-weight:600;cursor:pointer;">Print / Save PDF</button>
    </div>
    <div class="small muted">Browser Demo Snapshot · Compounds included: <strong>${targetProfiles.length}</strong> · Print date: ${escapeHtml(new Date().toLocaleString())}</div>
  </div>
  <h2>Series Triage Matrix</h2>
  <table><thead><tr><th style="width:90px;">Structure</th><th>Compound</th><th>MW</th><th>cLogP</th><th>TPSA</th><th>QED</th><th>Rules</th><th>Bee Risk</th><th>EPA Aquatic</th><th>EU Flag</th><th>PBPK F% / t½</th></tr></thead><tbody>${rowsHtml}</tbody></table>
  <h2>Compound Dossier Cards</h2>
  ${cardsHtml}
</body></html>`;
}

function packMoleculeAttachment(
  smiles: string,
  name: string,
  role: string
): NotebookMoleculeAttachment {
  const canon = resolveCanonicalFromPack(smiles) || resolveCanonicalFromPack(name);
  const prof = canon ? embedded.profiles?.[canon] : undefined;
  return {
    smiles: prof?.canonical_smiles || smiles,
    canonical_smiles: prof?.canonical_smiles || smiles,
    name: prof?.name || name,
    role,
    svg: prof?.svg || "",
    formula: prof?.formula || "",
    mw: prof?.descriptors?.mw ?? null,
    clogp: prof?.descriptors?.clogp ?? null,
    tpsa: prof?.descriptors?.tpsa ?? null,
    qed: prof?.descriptors?.qed ?? null,
  };
}

function getDefaultDemoNotebookEntries(): NotebookEntryRecord[] {
  const now = new Date().toISOString();
  const mesotrioneSmiles = "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1";
  const twoFourDSmiles = "O=C(O)COc1ccc(Cl)cc1Cl";
  const fluxaSmiles = "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1";
  const azoxySmiles = "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1";

  return [
    {
      id: 901,
      project_id: 1,
      title: "Validated: 2,4-D Acid Phloem Mobility & Hard-Water AMS Conditioning",
      category: "hypothesis",
      status: "validated",
      prompt: "Compare phloem systemic routing vs. xylem-only transport and hard-water chelation losses",
      content:
        "### Finding Summary\n- Weak carboxylic acid (`pKa ~2.8`) drives **Kleier phloem trapping**, moving 2,4-D downward to meristems and roots while neutral **Azoxystrobin** stays predominantly xylem-upward.\n- In **600 ppm Ca²⁺/Mg²⁺ hard water**, chelation reduces leaf uptake unless **Ammonium Sulfate (AMS, 1–2% w/v)** is added before the active.\n\n### Action Taken\n- Retained low-volatility ester masking option (`vapor pressure < 2 mPa`) for post-emergent warm-weather broadleaf programs.",
      active_smiles: twoFourDSmiles,
      active_name: "2,4-D",
      model: "Educational Demo",
      tags: ["phloem-trapping", "field-lab", "ams-conditioning"],
      molecules: [
        packMoleculeAttachment(twoFourDSmiles, "2,4-D", "Lead"),
        packMoleculeAttachment(azoxySmiles, "Azoxystrobin", "Reference"),
      ],
      metrics: [
        { label: "Kleier Phloem", value: "Systemic", tone: "emerald" },
        { label: "Hard-Water Rescue", value: "+AMS Required", tone: "amber" },
        { label: "Klimisch Anchor", value: "K1 IUCLID", tone: "cyan" },
      ],
      pinned: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: 902,
      project_id: 1,
      title: "Active Hypothesis: Mesotrione HPPD Fe²⁺ Chelation & Isoxadifen Corn Safening",
      category: "hypothesis",
      status: "active_hypothesis",
      prompt: "Evaluate HPPD 6J63 pocket chelation geometry and corn CYP/GST safener rescue margin",
      content:
        "### Binding & In Planta Notes\n- Triketone β-diketone motif forms a tight bidentate chelate with the active-site **Fe²⁺** catalytic metal in **6J63 (HPPD)**.\n- Co-formulating **Isoxadifen-ethyl** boosts maize CYP/GST detoxification while leaving Palmer amaranth susceptible — widening the selectivity margin without hurting weed control.",
      active_smiles: mesotrioneSmiles,
      active_name: "Mesotrione",
      model: "Educational Demo",
      tags: ["hppd-6j63", "chelation", "safener"],
      molecules: [
        packMoleculeAttachment(mesotrioneSmiles, "Mesotrione", "Lead"),
      ],
      metrics: [
        { label: "Pocket 6J63", value: "Fe²⁺ Anchor", tone: "emerald" },
        { label: "Safener Pair", value: "Isoxadifen", tone: "cyan" },
        { label: "Primary Risk", value: "Aromatic -NO₂", tone: "amber" },
      ],
      pinned: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: 903,
      project_id: 1,
      title: "Decision: Fluxapyroxad SDHI Complex II TSR Mutant Monitoring (2FBW)",
      category: "lab_note",
      status: "decision",
      prompt: "Monitor SDHI C-subunit resistance mutations and soil persistence stewardship",
      content:
        "### Decision Record\n- **Fluxapyroxad** delivers high potency against fungal **SDHI Complex II (2FBW)** with an amide linker and difluoropyrazole core.\n- **Stewardship rule:** Rotate or tank-mix with an orthogonal FRAC MoA (e.g., QoI / Azoxystrobin) to delay single-point Target-Site Resistance (TSR) evolution beyond 10+ seasons.",
      active_smiles: fluxaSmiles,
      active_name: "Fluxapyroxad",
      model: "Educational Demo",
      tags: ["sdhi-2fbw", "tsr-durability", "stewardship"],
      molecules: [
        packMoleculeAttachment(fluxaSmiles, "Fluxapyroxad", "Lead"),
        packMoleculeAttachment(azoxySmiles, "Azoxystrobin", "Analog"),
      ],
      metrics: [
        { label: "Target", value: "FRAC 7 (2FBW)", tone: "cyan" },
        { label: "Mix Strategy", value: "2-Way Rotation", tone: "emerald" },
      ],
      pinned: false,
      created_at: now,
      updated_at: now,
    },
  ];
}

export const localMolLabApi = {
  getStatus: async (): Promise<EngineStatusResponse> => ({
    rdkit_available: true,
    scipy_available: true,
    torch_available: false,
    cuda_available: Boolean(embedded.engine_status?.cuda_available),
    gpu_name: "Browser Demo Pack · Live PBPK + 3Dmol",
    admet_ai_available: true,
    admet_ai_loaded: true,
    db_path: "localStorage (mollab_portable_state_v1)",
  }),

  resolveName: async (q: string): Promise<ResolveNameResponse> => {
    const canon = resolveCanonicalFromPack(q);
    if (!canon) {
      throw new Error(
        `"${q}" was not found in this Browser Demo Pack. Try selecting one of the Quick Picks or Library compounds.`
      );
    }
    const prof = embedded.profiles[canon];
    return {
      query: q,
      name: prof.name,
      smiles: prof.canonical_smiles,
      canonical_smiles: prof.canonical_smiles,
      inchikey: prof.inchikey,
      cid: null,
      chembl_id: null,
      source: "Browser Demo Pack",
    };
  },

  profileCompound: async (payload: {
    smiles: string;
    name?: string;
    include_admet?: boolean;
    force_admet?: boolean;
    domain_profile?: DomainProfileId;
    alert_suites?: string[];
  }): Promise<CompoundProfileResponse> => {
    return requirePackedProfile(payload.smiles, payload.name);
  },

  runPbpk: async (payload: {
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
  }): Promise<PbpkResponse> => {
    const prof = requirePackedProfile(payload.smiles, payload.name);
    return simulatePbpkLocal(payload, prof, prof.admet?.pbpk_priors);
  },

  runPbpkOverlay: async (payload: {
    compounds: { smiles: string; name?: string }[];
    dose_mg?: number;
    route?: string;
    infusion_hours?: number;
    interval_hours?: number;
    num_doses?: number;
    sim_hours?: number;
    body_weight_kg?: number;
    use_admet_priors?: boolean;
  }): Promise<PbpkOverlayResponse> => {
    const items = payload.compounds.map((c) => {
      const prof = requirePackedProfile(c.smiles, c.name);
      return { profile: prof, priors: prof.admet?.pbpk_priors };
    });
    return simulatePbpkOverlayLocal(items, payload);
  },

  compare: async (payload: {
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
  }): Promise<CompareResponse> => {
    const validEntries: {
      idx: number;
      profile: CompoundProfileResponse;
      measured_value?: number | null;
      measured_unit?: string | null;
      measured_pchembl?: number | null;
    }[] = [];
    const errors: string[] = [];

    payload.compounds.forEach((item, idx) => {
      try {
        const prof = requirePackedProfile(item.smiles, item.name);
        let mPchembl: number | null = null;
        let mUnit = (item.measured_unit || "").trim() || null;
        if (item.measured_value != null && Number.isFinite(Number(item.measured_value))) {
          const fv = Number(item.measured_value);
          const uLow = (mUnit || "").toLowerCase();
          if (uLow === "nm" && fv > 0) mPchembl = Number((9 - Math.log10(fv)).toFixed(2));
          else if ((uLow === "um" || uLow === "µm") && fv > 0) mPchembl = Number((6 - Math.log10(fv)).toFixed(2));
          else if (uLow === "mm" && fv > 0) mPchembl = Number((3 - Math.log10(fv)).toFixed(2));
          else if (["pchembl", "pic50", "pki", "pec50"].includes(uLow)) mPchembl = Number(fv.toFixed(2));
          else if (fv > 0) {
            if (fv > 15) {
              mPchembl = Number((9 - Math.log10(fv)).toFixed(2));
              if (!mUnit) mUnit = "nM";
            } else {
              mPchembl = Number(fv.toFixed(2));
              if (!mUnit) mUnit = "pChEMBL";
            }
          }
        }
        validEntries.push({
          idx,
          profile: prof,
          measured_value: item.measured_value ?? null,
          measured_unit: mUnit,
          measured_pchembl: mPchembl,
        });
      } catch (e) {
        errors.push(`Row ${idx + 1} (${item.name || item.smiles.slice(0, 20)}): ${e instanceof Error ? e.message : "Not in portable pack"}`);
      }
    });

    if (validEntries.length === 0) {
      throw new Error(errors[0] || "No compounds from this Compare list are present in the Portable Pack.");
    }

    const refEntry =
      validEntries.find((e) => e.idx === (payload.reference_index ?? 0)) || validEntries[0];
    const refProf = refEntry.profile;
    const refDesc = refProf.descriptors;
    const refCanon = refProf.canonical_smiles;

    const rows: CompareRow[] = validEntries.map((e) => {
      const p = e.profile;
      const d = p.descriptors;
      const cSmi = p.canonical_smiles;
      const sim = embedded.tanimoto_matrix?.[refCanon]?.[cSmi] ?? (refCanon === cSmi ? 1.0 : 0.0);
      const rawAdmet = p.admet?.raw || {};
      const pbpkRes = payload.include_pbpk
        ? simulatePbpkLocal(
            { dose_mg: payload.dose_mg ?? 100, route: payload.route ?? "oral", sim_hours: 24.0 },
            p,
            p.admet?.pbpk_priors
          )
        : null;

      const painsCnt = (p.alerts || []).filter((a) => a.catalog === "PAINS").length;
      const brenkCnt = (p.alerts || []).filter((a) => a.catalog === "Brenk").length;
      const highCnt = (p.alerts || []).filter((a) => a.severity === "high").length;
      const alertTags = (p.alerts || []).slice(0, 8).map((a) => `${a.catalog}: ${a.description}`);
      const hz = embedded.hazard_summaries?.[cSmi] || {};

      return {
        index: e.idx,
        name: p.name,
        canonical_smiles: cSmi,
        inchikey: p.inchikey,
        svg: p.svg,
        mw: d.mw,
        clogp: d.clogp,
        logd_74: d.logd_74,
        tpsa: d.tpsa,
        hbd: d.hbd,
        hba: d.hba,
        rotb: d.rotb,
        fsp3: d.fsp3,
        qed: d.qed,
        sa_score: d.sa_score,
        cns_mpo: d.cns_mpo,
        esol_logs: p.solubility.esol_logs,
        boiled_egg: p.boiled_egg,
        lipinski_pass: p.rules.lipinski_pass,
        pains_count: painsCnt,
        brenk_count: brenkCnt,
        high_alerts_count: highCnt,
        alert_tags: alertTags,
        similarity_to_ref: sim,
        delta_mw: Number((d.mw - refDesc.mw).toFixed(2)),
        delta_clogp: Number((d.clogp - refDesc.clogp).toFixed(2)),
        delta_tpsa: Number((d.tpsa - refDesc.tpsa).toFixed(2)),
        delta_qed: Number((d.qed - refDesc.qed).toFixed(3)),
        hia_prob: payload.include_admet !== false ? rawAdmet.HIA_Hou ?? null : null,
        bbb_prob: payload.include_admet !== false ? rawAdmet.BBB_Martins ?? null : null,
        herg_prob: payload.include_admet !== false ? rawAdmet.hERG ?? null : null,
        ames_prob: payload.include_admet !== false ? rawAdmet.AMES ?? null : null,
        dili_prob: payload.include_admet !== false ? rawAdmet.DILI ?? null : null,
        ppbr_pct: payload.include_admet !== false ? rawAdmet.PPBR_AZ ?? null : null,
        clearance_hep: payload.include_admet !== false ? rawAdmet.Clearance_Hepatocyte_AZ ?? null : null,
        cyp3a4_inh: payload.include_admet !== false ? rawAdmet.CYP3A4_Veith ?? null : null,
        pbpk_cmax_ng_ml: pbpkRes?.nca.cmax_ng_ml ?? null,
        pbpk_tmax_hr: pbpkRes?.nca.tmax_hr ?? null,
        pbpk_auc_inf: pbpkRes?.nca.auc_0_inf_ng_hr_ml ?? null,
        pbpk_half_life_hr: pbpkRes?.nca.half_life_hr ?? null,
        pbpk_bioavail_pct: pbpkRes?.nca.bioavailability_pct ?? null,
        agro: p.agro ?? null,
        bee_tox_risk: hz.bee_tox_risk ?? null,
        bee_tox_prob: hz.bee_tox_prob ?? null,
        regulatory_flag: hz.regulatory_flag ?? null,
        regulatory_detail: hz.regulatory_detail ?? null,
        aquatic_ecotox_level: hz.aquatic_ecotox_level ?? null,
        min_aquatic_mg_l: hz.min_aquatic_mg_l ?? null,
        dtxsid: hz.dtxsid ?? null,
        measured_value: e.measured_value ?? null,
        measured_unit: e.measured_unit ?? null,
        measured_pchembl: e.measured_pchembl ?? null,
        error: null,
      };
    });

    const activeNames = new Set(rows.map((r) => r.name));
    const mmps = (embedded.mmps || []).filter((m) =>
      m.example_pairs.some((pairStr) => {
        const parts = pairStr.split(/->|↔/).map((s) => s.trim());
        return parts.length >= 2 && activeNames.has(parts[0]) && activeNames.has(parts[1]);
      })
    );

    return {
      reference_name: refProf.name,
      reference_smiles: refCanon,
      rows,
      mmps,
      errors,
    };
  },

  getCachedPanels: async (smiles: string): Promise<CachedPanelsResponse> => {
    const canon = resolveCanonicalFromPack(smiles);
    if (canon && embedded.cached_panels?.[canon]) {
      return embedded.cached_panels[canon];
    }
    return {
      canonical_smiles: canon || smiles,
      read_across: null,
      copilot: null,
      metabolites: null,
      txgemma: null,
      cellgemma: null,
      env_fate: null,
    };
  },

  readAcross: async (payload: {
    smiles: string;
    min_similarity?: number;
    limit?: number;
    include_chembl?: boolean;
    force?: boolean;
  }): Promise<ReadAcrossResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.read_across : null;
    if (cached) return cached;
    requireLiveServer("Live ChEMBL / Library Read-Across");
  },

  optimizeWithAi: async (): Promise<MedChemCopilotResponse> =>
    requireLiveServer("MedChem AI Copilot"),

  listProjects: async (): Promise<ProjectRecord[]> => {
    const st = loadState();
    return st.projects.map((p) => ({
      ...p,
      compound_count: st.compounds.filter((c) => c.project_id === p.id).length,
    }));
  },

  createProject: async (payload: {
    name: string;
    target_name?: string;
    description?: string;
  }): Promise<ProjectRecord> => {
    const st = loadState();
    const now = new Date().toISOString();
    const proj: ProjectRecord = {
      id: st.nextId++,
      name: payload.name.trim() || `Project ${st.nextId}`,
      target_name: payload.target_name?.trim() || "",
      description: payload.description?.trim() || "",
      compound_count: 0,
      created_at: now,
      updated_at: now,
    };
    st.projects.push(proj);
    saveState(st);
    return proj;
  },

  deleteProject: async (projectId: number): Promise<{ deleted: boolean; id: number }> => {
    const st = loadState();
    st.projects = st.projects.filter((p) => p.id !== projectId);
    st.compounds = st.compounds.filter((c) => c.project_id !== projectId);
    saveState(st);
    return { deleted: true, id: projectId };
  },

  listCompounds: async (projectId?: number | null, q = ""): Promise<CompoundRecord[]> => {
    const st = loadState();
    const low = q.trim().toLowerCase();
    return st.compounds
      .filter((c) => (projectId != null ? c.project_id === projectId : true))
      .filter((c) =>
        !low
          ? true
          : c.name.toLowerCase().includes(low) ||
            c.canonical_smiles.toLowerCase().includes(low) ||
            c.notes.toLowerCase().includes(low) ||
            c.tags.some((t) => t.toLowerCase().includes(low))
      )
      .map(hydrateCompoundRecord);
  },

  saveCompound: async (payload: {
    project_id?: number | null;
    name?: string;
    smiles: string;
    notes?: string;
    tags?: string[];
    experimental?: Record<string, any>;
    include_admet?: boolean;
  }): Promise<CompoundRecord> => {
    const prof = requirePackedProfile(payload.smiles, payload.name);
    const st = loadState();
    const pid = payload.project_id ?? st.projects[0]?.id ?? 1;
    const proj = st.projects.find((p) => p.id === pid);
    const now = new Date().toISOString();
    const pb = embedded.baseline_pbpk?.[prof.canonical_smiles]?.nca || {};

    const entry: SeedCompoundEntry = {
      id: st.nextId++,
      project_id: pid,
      project_name: proj?.name || "Workspace",
      name: payload.name?.trim() || prof.name,
      smiles: payload.smiles.trim() || prof.canonical_smiles,
      canonical_smiles: prof.canonical_smiles,
      inchikey: prof.inchikey,
      formula: prof.formula,
      mw: prof.descriptors.mw,
      clogp: prof.descriptors.clogp,
      tpsa: prof.descriptors.tpsa,
      qed: prof.descriptors.qed,
      sa_score: prof.descriptors.sa_score,
      pains_count: prof.alerts.filter((a) => a.catalog === "PAINS").length,
      pbpk_summary: {
        cmax_ng_ml: pb.cmax_ng_ml,
        half_life_hr: pb.half_life_hr,
        bioavailability_pct: pb.bioavailability_pct,
      },
      experimental: payload.experimental || {},
      notes: payload.notes || "",
      tags: payload.tags || [],
      created_at: now,
      updated_at: now,
    };
    st.compounds.unshift(entry);
    saveState(st);
    return hydrateCompoundRecord(entry);
  },

  updateCompound: async (
    compoundId: number,
    payload: {
      name?: string;
      project_id?: number;
      notes?: string;
      tags?: string[];
      experimental?: Record<string, any>;
    }
  ): Promise<CompoundRecord> => {
    const st = loadState();
    const target = st.compounds.find((c) => c.id === compoundId);
    if (!target) throw new Error(`Compound #${compoundId} not found.`);
    if (payload.name !== undefined) target.name = payload.name;
    if (payload.project_id !== undefined) {
      target.project_id = payload.project_id;
      const p = st.projects.find((pr) => pr.id === payload.project_id);
      if (p) target.project_name = p.name;
    }
    if (payload.notes !== undefined) target.notes = payload.notes;
    if (payload.tags !== undefined) target.tags = payload.tags;
    if (payload.experimental !== undefined) target.experimental = payload.experimental;
    target.updated_at = new Date().toISOString();
    saveState(st);
    return hydrateCompoundRecord(target);
  },

  deleteCompound: async (compoundId: number): Promise<{ deleted: boolean; id: number }> => {
    const st = loadState();
    st.compounds = st.compounds.filter((c) => c.id !== compoundId);
    saveState(st);
    return { deleted: true, id: compoundId };
  },

  getSketchGraph: async (): Promise<SketchGraphResponse> =>
    requireLiveServer("Interactive 2D Bond Sketcher"),

  mutateSketch: async (): Promise<SketchGraphResponse> =>
    requireLiveServer("Interactive 2D Bond Sketcher"),

  explainCompound: async (): Promise<ExplainResponse> =>
    requireLiveServer("Atom Attribution Explanations"),

  predictMetabolites: async (payload: { smiles: string }): Promise<MetabolitesResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles);
    const cached = canon ? embedded.cached_panels?.[canon]?.metabolites : null;
    if (cached) return cached;
    requireLiveServer("Phase I Metabolite Screening");
  },

  generateConformers: async (payload: { smiles: string }): Promise<ConformersResponse> => {
    const prof = requirePackedProfile(payload.smiles);
    const conf = embedded.conformers?.[prof.canonical_smiles];
    if (!conf) {
      throw new Error(`No pre-computed 3D conformers found for ${prof.name} in this pack.`);
    }
    return conf;
  },

  listDockingTargets: async (): Promise<DockingTargetItem[]> => [],

  runDocking: async (): Promise<DockingResponse> =>
    requireLiveServer("3D Molecular Docking (Vina / smina)"),

  runDockingBatch: async (): Promise<DockingBatchResponse> =>
    requireLiveServer("Pocket Analog Batch Docking"),

  runSelectivityPanel: async (): Promise<SelectivityPanelResponse> =>
    requireLiveServer("Target Selectivity Docking Panel"),

  getEnumerationPresets: async (): Promise<EnumerationPresetsResponse> => ({
    templates: [],
    r_groups: [],
  }),

  enumerateRGroups: async (): Promise<EnumerateResponse> =>
    requireLiveServer("R-Group Combinatorial Enumeration"),

  downloadSdf: async (compounds: { name?: string; smiles: string }[]): Promise<void> => {
    const blocks: string[] = [];
    for (const item of compounds) {
      const canon = resolveCanonicalFromPack(item.smiles) || (item.name ? resolveCanonicalFromPack(item.name) : null);
      if (!canon) continue;
      const conf = embedded.conformers?.[canon];
      const mb = conf?.conformers?.[0]?.molblock;
      if (!mb) continue;
      const label = item.name || embedded.profiles?.[canon]?.name || canon;
      blocks.push(`${mb}>  <Canonical_SMILES>\n${canon}\n\n>  <Name>\n${label}\n\n$$$$\n`);
    }
    if (blocks.length === 0) {
      throw new Error("No pre-baked 3D structures found for these compounds in this Portable Pack.");
    }
    const blob = new Blob([blocks.join("")], { type: "chemical/x-mdl-sdfile" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mollab_structures.sdf";
    a.click();
    URL.revokeObjectURL(url);
  },

  runLeadOptLoop: async (): Promise<LeadOptLoopResponse> =>
    requireLiveServer("Lead Optimization Loop"),

  getLatestLeadOpt: async (): Promise<LeadOptLoopResponse | null> => null,

  planRetrosynthesis: async (): Promise<RetrosynthesisResponse> =>
    requireLiveServer("Retrosynthesis Route Planner"),

  getLatestRetrosynthesis: async (): Promise<RetrosynthesisResponse | null> => null,

  extractSarDocument: async (): Promise<Doc2MolExtractResponse> =>
    requireLiveServer("Doc2Mol Document Extraction"),

  startSarDocumentExtract: async (): Promise<Doc2MolExtractJobStatus> =>
    requireLiveServer("Doc2Mol Document Extraction"),

  getSarExtractJob: async (): Promise<Doc2MolExtractJobStatus> =>
    requireLiveServer("Doc2Mol Document Extraction"),

  listDoc2MolExtractions: async (): Promise<Doc2MolExtractionSummary[]> => [],

  getDoc2MolExtraction: async (): Promise<Doc2MolExtractResponse> =>
    requireLiveServer("Doc2Mol Document Archive"),

  deleteDoc2MolExtraction: async (): Promise<{ deleted: boolean; id: number }> =>
    requireLiveServer("Doc2Mol Document Archive"),

  repairDoc2MolExtraction: async (
    _extractionId: number,
    _payload: Doc2MolRepairRequest
  ): Promise<Doc2MolExtractResponse> => requireLiveServer("Doc2Mol Repair"),

  analyzeDoc2MolExtraction: async (): Promise<Doc2MolSarAnalyticsResponse> =>
    requireLiveServer("Doc2Mol SAR Analytics"),

  downloadDoc2MolExport: async (): Promise<void> =>
    requireLiveServer("Doc2Mol File Export"),

  buildLiteratureDossier: async (): Promise<LiteratureDossierResponse> =>
    requireLiveServer("Literature PubMed/OpenAlex Dossier"),

  rerankLiterature: async (): Promise<LiteratureRerankResponse> =>
    requireLiveServer("Biomedical Literature Semantic Reranking"),

  getLatestLiteratureDossier: async (): Promise<LiteratureDossierResponse | null> => null,

  getChemistryPulseSources: async (): Promise<ChemistryPulseSourcesResponse> => ({
    categories: [
      { id: "all", label: "All Feeds" },
      { id: "industry", label: "Industry & Blogs" },
      { id: "pharma", label: "Pharma & MedChem" },
      { id: "agro", label: "Agro & Crop" },
      { id: "process_edu", label: "Process & Cheminformatics" },
    ],
    sources: [
      { id: "cen_news", name: "C&EN Latest News", category: "industry", kind: "rss", homepage: "https://cen.acs.org/", tagline: "ACS Chemical & Engineering News headlines." },
      { id: "in_the_pipeline", name: "In the Pipeline (Derek Lowe)", category: "industry", kind: "rss", homepage: "https://www.science.org/blogs/pipeline", tagline: "Drug discovery realism & synthetic craft." },
      { id: "j_med_chem", name: "J. Med. Chem. (ACS)", category: "pharma", kind: "openalex", homepage: "https://pubs.acs.org/journal/jmcmar", tagline: "Medicinal chemistry SAR & ligand optimization." },
      { id: "pest_manag_sci", name: "Pest Management Science", category: "agro", kind: "openalex", homepage: "https://scijournals.onlinelibrary.wiley.com/journal/15264998", tagline: "Crop resistance mutations & uptake." },
      { id: "j_cheminf", name: "Journal of Cheminformatics", category: "process_edu", kind: "openalex", homepage: "https://jcheminf.biomedcentral.com/", tagline: "Open-source QSAR & RDKit workflows." },
    ],
  }),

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

  listPublicHarvestPresets: async (): Promise<PublicHarvestPresetsResponse> => ({
    presets: [
      {
        id: "agro_herbicides",
        label: "Herbicides (ChEMBL + PubChem)",
        category: "agro",
        description: "Commercial and experimental weed-control actives matched via ChEMBL & PubChem.",
        source_hint: "ChEMBL + PubChem",
        default_limit: 24,
        tags: ["agro", "herbicide"],
      },
      {
        id: "approved_oral_drugs",
        label: "Approved Oral Drugs (Phase 4)",
        category: "pharma",
        description: "FDA/EMA Phase-4 small-molecule oral drugs with canonical clinical names.",
        source_hint: "ChEMBL Clinical",
        default_limit: 24,
        tags: ["pharma", "approved", "oral"],
      },
      {
        id: "kinase_inhibitors",
        label: "Targeted Kinase Inhibitors (-nib)",
        category: "pharma",
        description: "Phase 2–4 '-nib' small-molecule kinase inhibitors for hinge-binding docking & SAR.",
        source_hint: "ChEMBL Clinical",
        default_limit: 24,
        tags: ["pharma", "kinase"],
      },
      {
        id: "cns_permeable",
        label: "CNS-Like BBB Candidates (TPSA <= 75)",
        category: "pharma",
        description: "Low-TPSA (<= 75 Å²), moderate-logP Phase-4 drugs for CNS MPO & PBPK exploration.",
        source_hint: "ChEMBL Filtered",
        default_limit: 24,
        tags: ["pharma", "cns", "bbb"],
      },
      {
        id: "antibiotics_antivirals",
        label: "Antibiotics & Antivirals (DHFR / Fluoroquinolone / Protease)",
        category: "pharma",
        description: "Clinical anti-infective & AMR agents across bacterial DHFR, gyrase, β-lactam, and viral protease targets.",
        source_hint: "PubChem Clinical Anti-Infectives",
        default_limit: 24,
        tags: ["pharma", "anti-infective", "amr"],
      },
      {
        id: "cardiometabolic_drugs",
        label: "Cardiometabolic (Statins, DPP-4, Anticoagulants & PDE5)",
        category: "pharma",
        description: "HMG-CoA reductase statins, DPP-4 gliptins, Factor IIa/Xa anticoagulants, and cardiovascular GPCR/PDE5 drugs.",
        source_hint: "PubChem Clinical Cardiometabolic",
        default_limit: 24,
        tags: ["pharma", "cardiometabolic"],
      },
      {
        id: "gpcr_neuro_drugs",
        label: "CNS & Neuropharmacology (AChE, MAO-B & GPCRs)",
        category: "pharma",
        description: "BBB-penetrant Alzheimer's AChE inhibitors, Parkinson's MAO-B drugs, SSRIs, and monoamine GPCR ligands.",
        source_hint: "PubChem CNS Benchmark Drugs",
        default_limit: 24,
        tags: ["pharma", "cns", "gpcr"],
      },
      {
        id: "natural_products",
        label: "Natural Products (ChEMBL NP)",
        category: "diversity",
        description: "Curated ChEMBL small-molecule natural products (MW <= 600).",
        source_hint: "ChEMBL Filtered",
        default_limit: 24,
        tags: ["natural-product", "diversity"],
      },
    ],
  }),

  runPublicHarvest: async (): Promise<PublicHarvestResponse> =>
    requireLiveServer("On-Demand Public Harvest (ChEMBL / PubChem)"),

  importPublicHarvest: async (): Promise<PublicHarvestImportResponse> =>
    requireLiveServer("On-Demand Public Harvest Import"),

  browseStarterDeck: async (params?: {
    source?: string;
    q?: string;
    limit?: number;
    randomize?: boolean;
    include_svg?: boolean;
  }): Promise<StarterDeckResponse> => {
    const st = loadState();
    const qLow = (params?.q || "").trim().toLowerCase();
    const cap = Math.max(1, Math.min(48, params?.limit ?? 18));
    const src = (params?.source || "all").toLowerCase();
    const seen = new Set<string>();
    const allItems: StarterDeckItem[] = [];

    for (const c of st.compounds) {
      if (seen.has(c.canonical_smiles)) continue;
      seen.add(c.canonical_smiles);
      const prof = embedded.profiles?.[c.canonical_smiles];
      allItems.push({
        name: c.name,
        canonical_smiles: c.canonical_smiles,
        source: "library",
        source_label: "Saved Library",
        tag: c.project_name || "Pack",
        subtitle: `Project: ${c.project_name || "Pack"}`,
        mw: c.mw ?? prof?.descriptors?.mw ?? null,
        clogp: c.clogp ?? prof?.descriptors?.clogp ?? null,
        svg: params?.include_svg === false ? "" : prof?.svg || "",
      });
    }
    for (const pk of embedded.quick_picks || []) {
      if (seen.has(pk.smiles)) continue;
      seen.add(pk.smiles);
      const prof = embedded.profiles?.[pk.smiles];
      allItems.push({
        name: pk.name,
        canonical_smiles: pk.smiles,
        source: "library",
        source_label: "Pack Quick Pick",
        tag: pk.domain_profile || "Starter",
        subtitle: pk.formula || "Embedded Demo Pack",
        mw: prof?.descriptors?.mw ?? null,
        clogp: prof?.descriptors?.clogp ?? null,
        svg: params?.include_svg === false ? "" : prof?.svg || "",
      });
    }

    let filtered = allItems.filter((it) => {
      if (src !== "all" && it.source !== src) return false;
      if (!qLow) return true;
      return (
        it.name.toLowerCase().includes(qLow) ||
        it.subtitle.toLowerCase().includes(qLow) ||
        it.canonical_smiles.toLowerCase().includes(qLow)
      );
    });
    if (params?.randomize) {
      filtered = [...filtered].sort(() => Math.random() - 0.5);
    }

    return {
      total_available: allItems.length,
      pool_counts: {
        hrac: 0,
        frac: 0,
        irac: 0,
        apistox: 0,
        ecotox: 0,
        library: allItems.length,
        custom: 0,
        total: allItems.length,
      },
      source: src,
      query: params?.q || "",
      randomized: Boolean(params?.randomize),
      items: filtered.slice(0, cap),
    };
  },

  getRandomStarter: async (source = "all"): Promise<StarterDeckItem> => {
    const res = await localMolLabApi.browseStarterDeck({
      source,
      limit: 1,
      randomize: true,
      include_svg: true,
    });
    if (res.items.length > 0) return res.items[0];
    return {
      name: "Mesotrione",
      canonical_smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      source: "starter",
      source_label: "Pack Fallback",
      tag: "HRAC 27",
      subtitle: "Built-in fallback active",
      mw: 339.32,
      clogp: 1.12,
      svg: "",
    };
  },

  getStructureOcrStatus: async (): Promise<StructureOcrStatusResponse> => ({
    opsin: {
      ready: false,
      local_ready: false,
      java_available: false,
      py2opsin_installed: false,
      mode: "Offline Demo (use SMILES or packed names)",
      setup_command: "",
    },
    molscribe_installed: false,
    checkpoint_cached: false,
    cuda_available: false,
    gemini_vision_available: false,
    ready: false,
    mode: "Offline Demo (requires Live Backend for Structure Image OCR)",
    setup_command: "",
  }),

  recognizeStructureImage: async (): Promise<StructureOcrResponse> =>
    requireLiveServer("Structure Image OCR (MolScribe / Gemini Vision)"),

  analyzeSpectra: async (smiles: string, name = ""): Promise<AnalyticalBundleResponse> => {
    const canon = resolveCanonicalFromPack(smiles) || (name ? resolveCanonicalFromPack(name) : null);
    const bundles = embedded.explore?.spectra?.bundles || {};
    if (canon && bundles[canon]) {
      const b = bundles[canon];
      return name.trim() ? { ...b, name: name.trim() } : b;
    }
    const rawMatch = bundles[smiles.trim()];
    if (rawMatch) return rawMatch;
    throw new Error(
      `Structure "${smiles.slice(0, 36)}" is not pre-baked for offline Spectra. Select any of the 8 Spectra Examples or run the local MolLab server for custom SMILES.`
    );
  },

  getSpectraHighlightSvg: async (
    smiles: string,
    _atom_indices: number[] = [],
    _color = "cyan"
  ): Promise<{ svg: string }> => {
    const canon = resolveCanonicalFromPack(smiles) || smiles.trim();
    const bundles = embedded.explore?.spectra?.bundles || {};
    const svg = bundles[canon]?.svg || embedded.profiles?.[canon]?.svg || "";
    if (svg) return { svg };
    return requireLiveServer("Analytical Atom Highlight SVG");
  },

  getCachedQuantumIr: async (smiles: string): Promise<{ cached: boolean; result: QuantumIrResponse | null }> => {
    const canon = resolveCanonicalFromPack(smiles) || smiles.trim();
    const qir = embedded.explore?.spectra?.quantum_ir?.[canon] || null;
    return { cached: Boolean(qir), result: qir };
  },

  runQuantumIr: async (smiles: string): Promise<QuantumIrResponse> => {
    const canon = resolveCanonicalFromPack(smiles) || smiles.trim();
    const qir = embedded.explore?.spectra?.quantum_ir?.[canon];
    if (qir) return { ...qir, cached: true };
    return requireLiveServer("GFN2-xTB Quantum IR Vibrations (embedded demo includes Acetone)");
  },

  getSpectraPresets: async (): Promise<SpectraPresetsResponse> => ({
    presets: embedded.explore?.spectra?.presets || [],
    sample_datasets: embedded.explore?.spectra?.sample_datasets || [],
  }),

  loadSampleInstrumentDataset: async (payload: {
    dataset_id: string;
  }): Promise<InstrumentAnalysisResponse> => {
    const hit = embedded.explore?.spectra?.sample_analyses?.[payload.dataset_id];
    if (hit) return hit;
    return requireLiveServer("Instrument Data & Chromatogram Analyzer");
  },

  uploadInstrumentFile: async (
    file: File,
    opts?: {
      modalityHint?: string;
      baselineCorrect?: boolean;
      prominencePct?: number;
      compareSmiles?: string;
    }
  ): Promise<InstrumentAnalysisResponse> => {
    const ext = file.name.toLowerCase().split(".").pop() || "";
    if (ext === "mzml" || ext === "mgf") {
      return requireLiveServer("mzML / MGF Mass Spec Parsing");
    }
    return parseInstrumentFileClient(file, opts, (smi) => {
      const canon = resolveCanonicalFromPack(smi);
      const bundles = embedded.explore?.spectra?.bundles || {};
      return canon && bundles[canon] ? bundles[canon] : undefined;
    });
  },

  getMysteryPuzzles: async (): Promise<{ puzzles: MysteryPuzzleItem[] }> => ({
    puzzles: embedded.explore?.spectra?.mystery_puzzles || [],
  }),

  checkMysteryPuzzle: async (puzzle_id: string, guess: string): Promise<MysteryCheckResponse> => {
    const ans = embedded.explore?.spectra?.mystery_answers?.[puzzle_id];
    if (!ans) {
      return requireLiveServer("Mystery Molecule Elucidation Challenge");
    }
    const rawGuess = (guess || "").trim();
    if (!rawGuess) throw new Error("Select a structure, draw a molecule, or enter a SMILES / name guess.");
    const gLow = rawGuess.toLowerCase();
    const resolvedGuess =
      resolveCanonicalFromPack(rawGuess) ||
      ans.choices.find((c) => c.name.toLowerCase() === gLow)?.smiles ||
      rawGuess;

    let correct =
      gLow === ans.name.toLowerCase() ||
      resolvedGuess === ans.canonical_smiles ||
      rawGuess === ans.canonical_smiles;
    let similarityPct = correct ? 100 : 0;
    let formulaMatch = correct;
    let guessFormula = "";
    let targetFormula = "";
    let canonicalGuess = resolvedGuess;

    try {
      const OCL = await import("openchemlib");
      const mT = OCL.Molecule.fromSmiles(ans.canonical_smiles);
      targetFormula = mT.getMolecularFormula().formula || "";
      if (correct) {
        guessFormula = targetFormula;
      } else {
        const mG = OCL.Molecule.fromSmiles(resolvedGuess);
        if (mG && mG.getAllAtoms() > 0) {
          canonicalGuess = mG.toIsomericSmiles();
          guessFormula = mG.getMolecularFormula().formula || "";
          formulaMatch = Boolean(targetFormula && guessFormula === targetFormula);
          const idG = OCL.CanonizerUtil.getIDCode(mG, OCL.CanonizerUtil.NOSTEREO);
          const idT = OCL.CanonizerUtil.getIDCode(mT, OCL.CanonizerUtil.NOSTEREO);
          if (idG === idT) {
            correct = true;
            similarityPct = 100;
          } else {
            const sim = OCL.SSSearcherWithIndex.getSimilarityTanimoto(mG.getIndex(), mT.getIndex());
            similarityPct = Number((Math.max(0, Math.min(1, sim)) * 100).toFixed(1));
          }
        }
      }
    } catch {
      // Fall back to exact string comparison when guess is a free-text name
    }

    const feedbackHint = correct
      ? "Exact structural match! Your elucidation nails the IR, MS, and NMR clues."
      : formulaMatch
      ? `Constitutional isomer! Right molecular formula (${guessFormula}) with ${Math.round(similarityPct)}% structural similarity — check the NMR symmetry & substitution pattern.`
      : similarityPct >= 60
      ? `Close (${Math.round(similarityPct)}% structural match; your formula ${guessFormula || "?"} vs target ${targetFormula || "?"}) — check heteroatoms or functional group placement.`
      : guessFormula
      ? `${Math.round(similarityPct)}% structural similarity (your formula ${guessFormula} vs target ${targetFormula || "?"}). Re-check IHD and diagnostic IR/NMR bands.`
      : `Could not parse "${rawGuess}" as a SMILES structure offline. Draw it in the 2D canvas or pick one of the choices.`;

    return {
      puzzle_id,
      correct,
      message: correct
        ? `Solved! It is ${ans.name}.`
        : `Not quite — ${Math.round(similarityPct)}% structural similarity. Iterate your drawing or reveal the answer.`,
      similarity_pct: similarityPct,
      formula_match: formulaMatch,
      guess_formula: guessFormula,
      guess_smiles: canonicalGuess,
      feedback_hint: feedbackHint,
      reveal_name: ans.name,
      reveal_smiles: ans.canonical_smiles,
      reveal_svg: ans.svg,
      explanation_plain: ans.explanation_plain,
      explanation_chemist: ans.explanation_chemist,
    };
  },

  getPhysOrgPresets: async (): Promise<{ presets: PhysOrgPresetItem[] }> => ({
    presets: embedded.explore?.physorg?.presets || [],
  }),

  getPhysOrgOverview: async (smiles: string, name = ""): Promise<PhysOrgOverviewResponse> => {
    const canon = resolveCanonicalFromPack(smiles) || (name ? resolveCanonicalFromPack(name) : null);
    const overviews = embedded.explore?.physorg?.overviews || {};
    if (canon && overviews[canon]) {
      const ov = overviews[canon];
      return name.trim() ? { ...ov, name: name.trim() } : ov;
    }
    const rawMatch = overviews[smiles.trim()];
    if (rawMatch) return rawMatch;
    throw new Error(
      `Structure "${smiles.slice(0, 36)}" is not pre-baked for offline 3D Physical Organic overview. Pick one of the curated Physical Organic examples or run the local MolLab server.`
    );
  },

  getCachedQuantumOrbitals: async (
    smiles: string
  ): Promise<{ cached: boolean; result: QuantumOrbitalsResponse | null }> => {
    const canon = resolveCanonicalFromPack(smiles) || smiles.trim();
    const orb = embedded.explore?.physorg?.orbitals?.[canon] || null;
    return { cached: Boolean(orb), result: orb };
  },

  runQuantumOrbitals: async (smiles: string): Promise<QuantumOrbitalsResponse> => {
    const canon = resolveCanonicalFromPack(smiles) || smiles.trim();
    const orb = embedded.explore?.physorg?.orbitals?.[canon];
    if (orb) return { ...orb, cached: true };
    return requireLiveServer("GFN2-xTB 3D Molecular Orbitals (embedded demo includes 1,3-Butadiene)");
  },

  runTorsionScan: async (payload: { smiles: string }): Promise<TorsionScanResponse> => {
    const canon = resolveCanonicalFromPack(payload.smiles) || payload.smiles.trim();
    const tor = embedded.explore?.physorg?.torsions?.[canon];
    if (tor) return { ...tor, cached: true };
    return requireLiveServer("0–360° Dihedral Torsion Scanner (embedded demo includes Butane & 2,2'-Dichlorobiphenyl)");
  },

  attachCompoundExperimental: async (payload: {
    project_id?: number | null;
    smiles: string;
    name?: string;
    experimental: Record<string, unknown>;
    tags?: string[];
    notes?: string;
  }): Promise<CompoundRecord> => {
    const st = loadState();
    const canon = resolveCanonicalFromPack(payload.smiles) || payload.smiles.trim();
    let entry = st.compounds.find((c) => c.canonical_smiles === canon);
    const nowIso = new Date().toISOString();
    if (!entry) {
      const prof = embedded.profiles?.[canon];
      const proj =
        st.projects.find((p) => p.id === payload.project_id) || st.projects[0] || { id: 1, name: "Demo Workspace" };
      entry = {
        id: st.nextId++,
        project_id: proj.id,
        project_name: proj.name,
        name: payload.name || prof?.name || canon,
        smiles: payload.smiles,
        canonical_smiles: canon,
        inchikey: prof?.inchikey || "",
        formula: prof?.formula || "",
        mw: prof?.descriptors?.mw ?? null,
        clogp: prof?.descriptors?.clogp ?? null,
        tpsa: prof?.descriptors?.tpsa ?? null,
        qed: prof?.descriptors?.qed ?? null,
        sa_score: prof?.descriptors?.sa_score ?? null,
        pains_count: prof ? prof.alerts.filter((a) => a.catalog === "PAINS").length : 0,
        pbpk_summary: {},
        experimental: { ...(payload.experimental as Record<string, any>) },
        notes: payload.notes || "",
        tags: payload.tags || [],
        created_at: nowIso,
        updated_at: nowIso,
      };
      st.compounds.unshift(entry);
      proj.compound_count = st.compounds.filter((c) => c.project_id === proj.id).length;
    } else {
      entry.experimental = { ...(entry.experimental || {}), ...(payload.experimental as Record<string, any>) };
      if (payload.notes) entry.notes = payload.notes;
      if (payload.tags && payload.tags.length > 0) {
        entry.tags = Array.from(new Set([...(entry.tags || []), ...payload.tags]));
      }
      entry.updated_at = nowIso;
    }
    saveState(st);
    return hydrateCompoundRecord(entry);
  },

  getReactionPresets: async (): Promise<{
    presets: ReactionPresetItem[];
    reagents: ReactionReagentItem[];
    templates: ReactionTemplateMeta[];
  }> => ({
    presets: embedded.explore?.reactions?.presets || [],
    reagents: embedded.explore?.reactions?.reagents || [],
    templates: embedded.explore?.reactions?.templates || [],
  }),

  analyzeFunctionalGroups: async (smiles: string, name = ""): Promise<FunctionalGroupsResponse> => {
    const canon = resolveCanonicalFromPack(smiles) || (name ? resolveCanonicalFromPack(name) : null);
    const map = embedded.explore?.reactions?.functional_groups || {};
    if (canon && map[canon]) {
      const hit = map[canon];
      return name.trim() ? { ...hit, name: name.trim() } : hit;
    }
    const rawMatch = map[smiles.trim()];
    if (rawMatch) return rawMatch;
    return requireLiveServer("Ertl Functional Group Anatomy (custom SMILES)");
  },

  simulateReaction: async (payload: {
    reactant_a: string;
    reactant_b?: string;
    name_a?: string;
    name_b?: string;
    reaction_id?: string;
  }): Promise<ReactionSimulateResponse> => {
    const sims = embedded.explore?.reactions?.simulations || [];
    const ca = resolveCanonicalFromPack(payload.reactant_a) || payload.reactant_a.trim();
    const cb = payload.reactant_b ? resolveCanonicalFromPack(payload.reactant_b) || payload.reactant_b.trim() : "";
    const rid = payload.reaction_id || "auto";
    const found = sims.find(
      (s) =>
        (s.reactant_a === ca || s.raw_a === payload.reactant_a.trim()) &&
        (s.reactant_b === cb || s.raw_b === (payload.reactant_b || "").trim()) &&
        (rid === "auto" || s.reaction_id === rid)
    );
    if (found) return found.result;
    return requireLiveServer(
      "Custom Reactant SMARTS Simulation (select any of the 20 curated Reaction Demos above in offline mode)"
    );
  },

  matchFukuiReactivity: async (): Promise<FukuiMatchResponse> =>
    requireLiveServer("Quantum Fukui Matchmaker (requires live GFN2-xTB / RDKit backend)"),

  getReactionQuizzes: async (): Promise<{ quizzes: ReactionQuizItem[] }> => ({
    quizzes: embedded.explore?.reactions?.quizzes || [],
  }),

  checkReactionQuiz: async (quiz_id: string, guess: string): Promise<ReactionQuizCheckResponse> => {
    const ans = embedded.explore?.reactions?.quiz_answers?.[quiz_id];
    if (!ans) {
      return requireLiveServer("Predict the Product Reaction Quiz");
    }
    const rawGuess = (guess || "").trim();
    if (!rawGuess) throw new Error("Pick a product card or enter a SMILES / IUPAC name.");
    const gLow = rawGuess.toLowerCase();
    const resolvedGuess =
      resolveCanonicalFromPack(rawGuess) ||
      ans.choices.find((c) => c.name.toLowerCase() === gLow)?.smiles ||
      "";
    const correct =
      gLow === ans.answer_name.toLowerCase() ||
      (Boolean(resolvedGuess) && resolvedGuess === ans.answer_smiles) ||
      rawGuess === ans.answer_smiles;
    return {
      quiz_id,
      correct,
      message: correct
        ? `Correct! Product is ${ans.answer_name}.`
        : `Not quite — compare the reactive bonds below (major product: ${ans.answer_name}).`,
      reveal_name: ans.answer_name,
      reveal_smiles: ans.answer_smiles,
      reveal_svg: ans.reveal_svg,
      explanation_plain: ans.explanation_plain,
      explanation_chemist: ans.explanation_chemist,
    };
  },

  getBenchPresets: async (): Promise<BenchPresetsResponse> =>
    embedded.explore?.bench?.presets || {
      titration: [],
      calibration: [],
      kinetics: [],
      buffers: [],
    },

  runBenchTitration: async (payload: {
    smiles: string;
    name?: string;
    target_ph?: number;
    override_pka?: number[];
  }): Promise<BenchTitrationResponse> => {
    const seeds = embedded.explore?.bench?.titration_seeds || {};
    const canon =
      resolveCanonicalFromPack(payload.smiles) ||
      (payload.name ? resolveCanonicalFromPack(payload.name) : null) ||
      payload.smiles.trim();
    const seed = seeds[canon];
    if (!seed) {
      throw new Error(
        `Titration seed for "${payload.smiles.slice(0, 32)}" is not pre-baked in this offline demo. Pick one of the 6 Titration Presets or run the local MolLab server for arbitrary SMILES.`
      );
    }
    const namedSeed = payload.name?.trim() ? { ...seed, name: payload.name.trim() } : seed;
    return runBenchTitrationLocal(namedSeed, payload.target_ph ?? 7.4, payload.override_pka);
  },

  fitBenchCalibration: async (payload: {
    csv_text: string;
    weighting?: "none" | "1/x" | "1/x2";
    conc_unit?: string;
    signal_unit?: string;
    unknown_signals?: number[];
  }): Promise<BenchCalibrationResponse> => fitBenchCalibrationLocal(payload),

  fitBenchKinetics: async (payload: {
    model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
    csv_text: string;
    x_unit?: string;
    y_unit?: string;
  }): Promise<BenchKineticsResponse> => fitBenchKineticsLocal(payload),

  computeBenchRecipe: async (payload: {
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
  }): Promise<BenchStockRecipeResponse | BenchBufferRecipeResponse> => {
    const buffers = embedded.explore?.bench?.presets?.buffers || [];
    const canon = payload.smiles
      ? resolveCanonicalFromPack(payload.smiles) || (payload.name ? resolveCanonicalFromPack(payload.name) : null)
      : payload.name
      ? resolveCanonicalFromPack(payload.name)
      : null;
    const prof = canon ? embedded.profiles?.[canon] : undefined;
    const titSeed = canon ? embedded.explore?.bench?.titration_seeds?.[canon] : undefined;
    const resolved = prof
      ? { name: prof.name, canonical_smiles: prof.canonical_smiles, formula: prof.formula, mw: prof.descriptors.mw }
      : titSeed
      ? { name: titSeed.name, canonical_smiles: titSeed.canonical_smiles, formula: titSeed.formula, mw: titSeed.mw }
      : null;
    return computeBenchRecipeLocal(payload, buffers, resolved);
  },

  searchByStructure: async (payload: StructureSearchRequest): Promise<StructureSearchResponse> => {
    if (payload.source === "pubchem") {
      return requireLiveServer("PubChem Live Structure Search");
    }
    const OCL = await import("openchemlib");
    const qRaw = (payload.query_smiles || "").trim();
    if (!qRaw) throw new Error("Enter or draw a query structure first.");
    const qMol = OCL.Molecule.fromSmiles(qRaw);
    if (!qMol || qMol.getAllAtoms() === 0) {
      throw new Error(`Invalid query structure: "${qRaw}".`);
    }
    const canonQ = qMol.toIsomericSmiles();
    const qIndex = qMol.getIndex();
    const threshold = Math.max(0.05, Math.min(1, payload.threshold ?? 0.35));
    const limit = Math.max(1, Math.min(50, payload.limit ?? 20));

    const searcher = new OCL.SSSearcher();
    if (payload.mode === "substructure") {
      qMol.setFragment(true);
      searcher.setFragment(qMol);
    }

    const candidates: { name: string; smiles: string; formula: string; mw: number; clogp: number; sourceLabel: string }[] = [];
    const seen = new Set<string>();
    for (const prof of Object.values(embedded.profiles || {})) {
      const smi = (prof.canonical_smiles || "").trim();
      if (!smi || seen.has(smi)) continue;
      seen.add(smi);
      candidates.push({
        name: prof.name || smi,
        smiles: smi,
        formula: prof.formula || "",
        mw: prof.descriptors?.mw ?? 0,
        clogp: prof.descriptors?.clogp ?? 0,
        sourceLabel: "Demo Library",
      });
    }

    const scored: StructureSearchHit[] = [];
    for (const cand of candidates) {
      let mol;
      try {
        mol = OCL.Molecule.fromSmiles(cand.smiles);
      } catch {
        continue;
      }
      if (!mol || mol.getAllAtoms() === 0) continue;
      const sim = OCL.SSSearcherWithIndex.getSimilarityTanimoto(qIndex, mol.getIndex());
      const simPct = Math.round(Math.max(0, Math.min(1, sim)) * 1000) / 10;
      if (payload.mode === "substructure") {
        searcher.setMolecule(mol);
        if (!searcher.isFragmentInMolecule()) continue;
      } else if (sim < threshold) {
        continue;
      }
      const mf = mol.getMolecularFormula();
      scored.push({
        name: cand.name,
        smiles: cand.smiles,
        inchikey: "",
        formula: cand.formula || mf?.formula || "",
        mw: cand.mw || Math.round((mf?.relativeWeight ?? 0) * 100) / 100,
        clogp: cand.clogp,
        similarity_pct: simPct,
        matched_atoms: [],
        source_label: cand.sourceLabel,
        project_name: "",
        moa_group: "",
        pubchem_cid: null,
        svg: mol.toSVG(240, 150, undefined, { suppressChiralText: true }),
      });
    }
    scored.sort((a, b) => b.similarity_pct - a.similarity_pct || a.name.localeCompare(b.name));
    return {
      query_smiles: canonQ,
      mode: payload.mode,
      source: "library",
      total_searched: candidates.length,
      hit_count: scored.length,
      cached: false,
      warnings: [],
      hits: scored.slice(0, limit),
    };
  },

  analyzeFormulation: async (payload: FormulationRequest): Promise<FormulationResponse> => {
    const canon =
      resolveCanonicalFromPack(payload.smiles) ||
      (payload.name ? resolveCanonicalFromPack(payload.name) : null);
    const prof = canon ? embedded.profiles?.[canon] : undefined;
    const titSeed = canon ? embedded.explore?.bench?.titration_seeds?.[canon] : undefined;
    const sites = titSeed?.sites || [];
    const acidPkas = sites.filter((s) => s.kind === "acid").map((s) => s.pka);
    const basePkas = sites.filter((s) => s.kind === "base").map((s) => s.pka);

    if (prof) {
      return computeFormulationOffline(payload, {
        name: payload.name || prof.name,
        canonical_smiles: prof.canonical_smiles,
        formula: prof.formula,
        mw: prof.descriptors.mw,
        clogp: prof.descriptors.clogp,
        tpsa: prof.descriptors.tpsa,
        hbd: prof.descriptors.hbd,
        hba: prof.descriptors.hba,
        rotb: prof.descriptors.rotb ?? 4,
        aromatic_rings: prof.descriptors.aromatic_rings ?? 1,
        esol_mg_ml: prof.solubility?.esol_mg_ml ?? 0.25,
        acid_pkas: acidPkas,
        base_pkas: basePkas,
      });
    }
    if (titSeed) {
      return computeFormulationOffline(payload, {
        name: payload.name || titSeed.name,
        canonical_smiles: titSeed.canonical_smiles,
        formula: titSeed.formula,
        mw: titSeed.mw,
        clogp: titSeed.clogp ?? 2.0,
        tpsa: 50,
        hbd: acidPkas.length ? 1 : 0,
        hba: 3,
        rotb: 4,
        esol_mg_ml: titSeed.esol_s0_mg_ml ?? 0.25,
        acid_pkas: acidPkas,
        base_pkas: basePkas,
      });
    }
    const OCL = await import("openchemlib");
    const mol = OCL.Molecule.fromSmiles((payload.smiles || "").trim());
    const mf = mol.getMolecularFormula();
    return computeFormulationOffline(payload, {
      name: payload.name || mf.formula || "Molecule",
      canonical_smiles: mol.toIsomericSmiles(),
      formula: mf.formula || "",
      mw: Math.round((mf.relativeWeight || 200) * 100) / 100,
      clogp: 2.0,
      tpsa: 50,
      hbd: 1,
      hba: 3,
      rotb: 4,
      esol_mg_ml: 0.25,
      acid_pkas: [],
      base_pkas: [],
    });
  },

  getWetlabAssayPresets: async (): Promise<WetlabAssayPresetsResponse> => OFFLINE_WETLAB_PRESETS,

  fitAdmeAssay: async (payload: AdmeAssayRequest): Promise<AdmeAssayResponse> =>
    fitAdmeAssayLocal(payload),

  fitPlatePotencyAssay: async (payload: PlatePotencyAssayRequest): Promise<PlatePotencyAssayResponse> =>
    fitPlatePotencyAssayLocal(payload),

  fitEnvFateAssay: async (payload: EnvFateAssayRequest): Promise<EnvFateAssayResponse> =>
    fitEnvFateAssayLocal(payload),

  getDmtaParity: async (opts?: {
    projectId?: number | "";
    endpoint?: string;
    useDemoBenchmark?: boolean;
  }): Promise<DmtaParityResponse> => {
    const specs: Array<{
      key: string; label: string; short_label: string; domain: "both" | "pharma" | "agro";
      unit: string; scale: "linear" | "log10"; pred_source: string; tol_label: string; tol_band: number;
    }> = [
      { key: "logs", label: "Aqueous Solubility (LogS)", short_label: "LogS", domain: "both", unit: "log10(mol/L)", scale: "linear", pred_source: "RDKit ESOL (Delaney)", tol_label: "±0.7 log", tol_band: 0.7 },
      { key: "clint", label: "Microsomal CLint", short_label: "CLint", domain: "pharma", unit: "µL/min/mg", scale: "log10", pred_source: "ADMET-AI Clearance / PBPK prior", tol_label: "3-fold (±0.48 log10)", tol_band: 0.48 },
      { key: "fup", label: "Unbound Fraction (fup)", short_label: "fup", domain: "pharma", unit: "fraction", scale: "linear", pred_source: "ADMET-AI PPBR (1 - PPB%/100)", tol_label: "±0.15", tol_band: 0.15 },
      { key: "papp_ab", label: "Permeability Papp (A→B)", short_label: "Papp A→B", domain: "pharma", unit: "10⁻⁶ cm/s", scale: "log10", pred_source: "ADMET-AI Caco-2 (Wang)", tol_label: "3-fold (±0.48 log10)", tol_band: 0.48 },
      { key: "soil_dt50", label: "Soil Aerobic DT50", short_label: "Soil DT50", domain: "agro", unit: "days", scale: "log10", pred_source: "MolLab Env-Fate SMARTS estimator", tol_label: "3-fold (±0.48 log10)", tol_band: 0.48 },
      { key: "log_koc", label: "Soil Sorption log Koc", short_label: "log Koc", domain: "agro", unit: "log(L/kg)", scale: "linear", pred_source: "Briggs / pH-ionizable Koc model", tol_label: "±0.6 log", tol_band: 0.6 },
    ];
    const demoRows: Array<{ id: number; name: string; smiles: string; m: Record<string, number>; p: Record<string, number> }> = [
      { id: -101, name: "Caffeine", smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", m: { logs: -0.95, clint: 11.5, fup: 0.64, papp_ab: 32.0 }, p: { logs: -1.35, clint: 14.0, fup: 0.72, papp_ab: 26.5 } },
      { id: -102, name: "Ibuprofen", smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1", m: { logs: -3.62, clint: 16.0, fup: 0.015, papp_ab: 28.0 }, p: { logs: -3.18, clint: 21.5, fup: 0.032, papp_ab: 22.0 } },
      { id: -103, name: "Propranolol", smiles: "CC(C)NCC(O)COc1cccc2ccccc12", m: { logs: -2.41, clint: 46.0, fup: 0.11, papp_ab: 26.2 }, p: { logs: -2.95, clint: 38.0, fup: 0.16, papp_ab: 21.4 } },
      { id: -104, name: "Verapamil", smiles: "COc1ccc(CCN(C)CCCC(C#N)(c2ccc(OC)c(OC)c2)C(C)C)cc1OC", m: { logs: -4.02, clint: 135.0, fup: 0.10, papp_ab: 18.5 }, p: { logs: -3.88, clint: 64.0, fup: 0.14, papp_ab: 15.2 } },
      { id: -105, name: "Warfarin", smiles: "CC(=O)CC(c1ccccc1)c1c(O)c2ccccc2oc1=O", m: { logs: -4.25, clint: 4.2, fup: 0.012, papp_ab: 19.0 }, p: { logs: -3.65, clint: 6.8, fup: 0.035, papp_ab: 14.5 } },
      { id: -106, name: "Imatinib", smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1", m: { logs: -4.82, clint: 19.0, fup: 0.05, papp_ab: 8.4 }, p: { logs: -5.10, clint: 31.0, fup: 0.08, papp_ab: 9.8 } },
      { id: -107, name: "Sunitinib", smiles: "CCN(CC)CCNC(=O)c1c(C)[nH]c(/C=C2/C(=O)Nc3ccc(F)cc32)c1C", m: { logs: -4.45, clint: 82.0, fup: 0.06, papp_ab: 5.2 }, p: { logs: -3.55, clint: 42.0, fup: 0.24, papp_ab: 14.8 } },
      { id: -108, name: "Gefitinib", smiles: "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1", m: { logs: -4.91, clint: 54.0, fup: 0.09, papp_ab: 11.2 }, p: { logs: -4.48, clint: 48.0, fup: 0.12, papp_ab: 10.1 } },
      { id: -109, name: "Mesotrione", smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", m: { logs: -3.33, soil_dt50: 14.2, log_koc: 1.82 }, p: { logs: -2.74, soil_dt50: 18.5, log_koc: 1.95 } },
      { id: -110, name: "Atrazine", smiles: "CCNc1nc(NC(C)C)nc(Cl)n1", m: { logs: -3.82, soil_dt50: 60.0, log_koc: 2.04 }, p: { logs: -3.45, soil_dt50: 38.0, log_koc: 2.68 } },
      { id: -111, name: "2,4-D", smiles: "O=C(O)COc1ccc(Cl)cc1Cl", m: { logs: -2.41, soil_dt50: 10.0, log_koc: 1.62 }, p: { logs: -2.62, soil_dt50: 13.5, log_koc: 1.48 } },
      { id: -112, name: "Azoxystrobin", smiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1", m: { logs: -4.82, soil_dt50: 78.0, log_koc: 2.72 }, p: { logs: -4.22, soil_dt50: 24.0, log_koc: 3.45 } },
    ];
    const useDemo = opts?.useDemoBenchmark ?? true;
    const activeSpecs = opts?.endpoint && opts.endpoint !== "all" ? specs.filter((s) => s.key === opts.endpoint) : specs;
    const endpoints = activeSpecs.map((spec) => {
      const pts = !useDemo ? [] : demoRows
        .filter((r) => r.m[spec.key] != null && r.p[spec.key] != null)
        .map((r) => {
          const meas = r.m[spec.key];
          const pred = r.p[spec.key];
          const px = spec.scale === "log10" ? Math.log10(pred) : pred;
          const py = spec.scale === "log10" ? Math.log10(meas) : meas;
          const res = py - px;
          const ae = Math.abs(res);
          return {
            id: r.id,
            name: r.name,
            smiles: r.smiles,
            measured: meas,
            predicted: pred,
            plot_x: Number(px.toFixed(3)),
            plot_y: Number(py.toFixed(3)),
            residual: Number(res.toFixed(3)),
            abs_err: Number(ae.toFixed(3)),
            fold_error: spec.scale === "log10" || spec.key === "logs" || spec.key === "log_koc" ? Number((10 ** ae).toFixed(2)) : null,
            within_band: ae <= spec.tol_band,
            is_outlier: ae > spec.tol_band * 1.6,
          };
        })
        .sort((a, b) => b.abs_err - a.abs_err);
      const n = pts.length;
      if (n === 0) {
        return { ...spec, n: 0, r2: null, mae: null, rmse: null, bias: null, pct_within_band: null, outlier_count: 0, verdict: "insufficient" as const, calibration_hint: "Live workspace parity requires a local MolLab server. Toggle Demo Benchmark to explore.", points: [] };
      }
      const mae = pts.reduce((a, p) => a + p.abs_err, 0) / n;
      const rmse = Math.sqrt(pts.reduce((a, p) => a + p.residual * p.residual, 0) / n);
      const bias = pts.reduce((a, p) => a + p.residual, 0) / n;
      const pct = (100 * pts.filter((p) => p.within_band).length) / n;
      const meanY = pts.reduce((a, p) => a + p.plot_y, 0) / n;
      const ssTot = pts.reduce((a, p) => a + (p.plot_y - meanY) ** 2, 0);
      const ssRes = pts.reduce((a, p) => a + p.residual * p.residual, 0);
      const r2 = ssTot > 1e-12 ? Number(Math.max(-5, 1 - ssRes / ssTot).toFixed(3)) : null;
      const outliers = pts.filter((p) => p.is_outlier).length;
      const verdict: "go" | "caution" | "stop" | "insufficient" =
        n < 3 ? "insufficient" : pct >= 75 && (r2 == null || r2 >= 0.65) ? "go" : pct >= 50 && (r2 == null || r2 >= 0.35) ? "caution" : "stop";
      return {
        ...spec, n, r2,
        mae: Number(mae.toFixed(3)),
        rmse: Number(rmse.toFixed(3)),
        bias: Number(bias.toFixed(3)),
        pct_within_band: Number(pct.toFixed(1)),
        outlier_count: outliers,
        verdict,
        calibration_hint: `${pct.toFixed(0)}% within ${spec.tol_label} (${outliers} outlier${outliers === 1 ? "" : "s"}).`,
        points: pts,
      };
    });
    const total = endpoints.reduce((a, e) => a + e.n, 0);
    return {
      mode: useDemo ? "demo_benchmark" : "project_live",
      project_id: opts?.projectId ? Number(opts.projectId) : null,
      total_compounds_scanned: useDemo ? 12 : 0,
      total_paired_points: total,
      demo_available: !useDemo,
      recommended_endpoint: endpoints[0]?.key || "logs",
      endpoints,
      plain_summary: useDemo
        ? `Demo benchmark parity across 12 Pharma + Agro reference compounds (${total} paired points).`
        : "Live project parity requires a local MolLab server. Switch to Demo Benchmark (12 Compounds).",
      chemist_detail: `Standalone parity engine · mode=${useDemo ? "demo_benchmark" : "project_live"} · paired=${total}.`,
    };
  },

  getRGroupSarPresets: async (): Promise<RGroupSarPreset[]> => [
    {
      id: "pharma_quinazoline_kinase",
      name: "Pharma: 4-Anilinoquinazoline Kinase (3×4)",
      domain: "pharma",
      core_smarts: "[*:2]c1cc2c(Nc3cccc([*:1])c3)ncnc2cc1OC",
      description: "Congeneric EGFR/CDK-style quinazoline series mapping C6-solubilizing group vs. aniline substituent.",
      items: [
        { name: "QZ-01", smiles: "COc1cc2ncnc(Nc3ccccc3)c2cc1OC", measured_ic50_nm: 420 },
        { name: "QZ-02", smiles: "COc1cc2ncnc(Nc3cccc(F)c3)c2cc1OC", measured_ic50_nm: 185 },
        { name: "QZ-03", smiles: "COc1cc2ncnc(Nc3cccc(Cl)c3)c2cc1OC", measured_ic50_nm: 95 },
        { name: "QZ-04", smiles: "COc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OC", measured_ic50_nm: 38 },
        { name: "QZ-05", smiles: "COCCOc1cc2c(Nc3ccccc3)ncnc2cc1OC", measured_ic50_nm: 210 },
        { name: "QZ-06", smiles: "COCCOc1cc2c(Nc3cccc(F)c3)ncnc2cc1OC", measured_ic50_nm: 72 },
        { name: "QZ-07", smiles: "COCCOc1cc2c(Nc3cccc(Cl)c3)ncnc2cc1OC", measured_ic50_nm: 29 },
        { name: "QZ-08", smiles: "COCCOc1cc2c(Nc3cccc(C#C)c3)ncnc2cc1OC", measured_ic50_nm: 11.5 },
        { name: "QZ-09", smiles: "COc1cc2ncnc(Nc3ccccc3)c2cc1OCCCN1CCOCC1", measured_ic50_nm: 140 },
        { name: "QZ-10", smiles: "COc1cc2ncnc(Nc3cccc(F)c3)c2cc1OCCCN1CCOCC1", measured_ic50_nm: 44 },
        { name: "QZ-11", smiles: "COc1cc2ncnc(Nc3cccc(Cl)c3)c2cc1OCCCN1CCOCC1", measured_ic50_nm: 14 },
        { name: "QZ-12", smiles: "COc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OCCCN1CCOCC1", measured_ic50_nm: 4.2 },
      ],
    },
    {
      id: "agro_triketone_hppd",
      name: "Agro: Benzoylcyclohexanedione HPPD (3×4)",
      domain: "agro",
      core_smarts: "O=C1CCCC(=O)C1C(=O)c1c([*:1])cc([*:2])cc1",
      description: "Mesotrione-like HPPD inhibitor matrix mapping ortho-R1 vs. para-R2 groups.",
      items: [
        { name: "TK-01", smiles: "O=C1CCCC(=O)C1C(=O)c1ccccc1Cl", measured_ic50_nm: 680 },
        { name: "TK-02", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1Cl", measured_ic50_nm: 310 },
        { name: "TK-03", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1Cl", measured_ic50_nm: 165 },
        { name: "TK-04", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1Cl", measured_ic50_nm: 490 },
        { name: "TK-05", smiles: "O=C1CCCC(=O)C1C(=O)c1ccccc1[N+](=O)[O-]", measured_ic50_nm: 190 },
        { name: "TK-06", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1[N+](=O)[O-]", measured_ic50_nm: 85 },
        { name: "TK-07", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1[N+](=O)[O-]", measured_ic50_nm: 41 },
        { name: "TK-08", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1[N+](=O)[O-]", measured_ic50_nm: 120 },
        { name: "TK-09", smiles: "O=C1CCCC(=O)C1C(=O)c1ccccc1S(=O)(=O)C", measured_ic50_nm: 92 },
        { name: "TK-10", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1S(=O)(=O)C", measured_ic50_nm: 34 },
        { name: "TK-11", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1S(=O)(=O)C", measured_ic50_nm: 18 },
        { name: "TK-12", smiles: "O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1S(=O)(=O)C", measured_ic50_nm: 52 },
      ],
    },
  ],

  computeRGroupSarMatrix: async (_payload: {
    items: RGroupSarItemInput[];
    core_smarts?: string;
    domain_profile?: string;
  }): Promise<RGroupSarResponse> =>
    requireLiveServer("RDKit MCS & R-Group SAR Matrix decomposition"),

  getLeadTriage: async (
    smiles: string,
    name = "",
    domainProfile = "agro_herbicide"
  ): Promise<LeadTriageResponse> => {
    const isAgro = domainProfile.startsWith("agro_");
    return {
      canonical_smiles: smiles,
      name: name || "Active Molecule",
      svg: "",
      formula: "",
      mw: 300,
      clogp: 2.8,
      tpsa: 62,
      qed: 0.72,
      sa_score: 2.6,
      cns_mpo: 4.4,
      esol_logs: -3.1,
      agro_score: 74,
      gus_score: 2.1,
      log_koc: 2.2,
      pmt_status: "Low",
      tfa_precursor: smiles.includes("C(F)(F)F"),
      alerts_count: 0,
      liabilities: smiles.includes("C(F)(F)F") && isAgro
        ? [{ key: "tfa_triazole", label: "TFA / Triazole Precursor", severity: "high", value_str: "Flagged", fix_objective: "Replace -CF3 with Cl/CN/SO2Me to eliminate TFA risk" }]
        : [{ key: "clean", label: "Offline Preview", severity: "ok", value_str: "Live server adds RDKit", fix_objective: "Optimize potency, solubility, and safety margin" }],
      quick_objectives: isAgro
        ? [{ label: "Reg-Safe & Low GUS", tag: "Agro", objective: "Optimize plant systemicity and Tice agro envelope while keeping GUS <= 2.5" }]
        : [{ label: "Fix hERG & DILI Safety", tag: "Safety", objective: "Lower hERG <= 0.25 and DILI <= 0.35 while preserving oral F%" }],
      plain_summary: "Connect a live MolLab server for full RDKit liability triage & cached ADMET-AI checks.",
      chemist_detail: "Standalone preview mode.",
    };
  },

  generateBioisosteres: async (): Promise<BioisostereResponse> =>
    requireLiveServer("RDKit SMARTS bioisostere enumeration"),

  getLeadLabHistory: async (): Promise<LeadLabHistoryResponse> => ({
    lead_opt: [],
    retrosynthesis: [],
  }),

  computeHrmsWatchlist: async (payload: {
    smiles: string;
    name?: string;
    domain_profile?: string;
    observed_mz?: number | null;
    polarity?: "pos" | "neg" | "both";
    ppm_tol?: number;
  }): Promise<HrmsWatchlistResponse> => {
    const OCL = await import("openchemlib");
    const mol = OCL.Molecule.fromSmiles((payload.smiles || "").trim());
    const mf = mol.getMolecularFormula();
    const em = Number(mf.absoluteWeight || mf.relativeWeight || 200);
    const pol = payload.polarity || "pos";
    const tol = payload.ppm_tol ?? 10;
    const mkAdducts = (m: number) => {
      const pos = [
        { label: "[M+H]+", polarity: "pos", mz: Number((m + 1.007276).toFixed(5)) },
        { label: "[M+Na]+", polarity: "pos", mz: Number((m + 22.989218).toFixed(5)) },
        { label: "[M+NH4]+", polarity: "pos", mz: Number((m + 18.033823).toFixed(5)) },
      ];
      const neg = [
        { label: "[M-H]-", polarity: "neg", mz: Number((m - 1.007276).toFixed(5)) },
        { label: "[M+FA-H]-", polarity: "neg", mz: Number((m + 44.998201).toFixed(5)) },
        { label: "[M+Cl]-", polarity: "neg", mz: Number((m + 34.969402).toFixed(5)) },
      ];
      return pol === "neg" ? neg : pol === "both" ? [...pos, ...neg] : pos;
    };
    const parentAds = mkAdducts(em);
    const plusOAds = mkAdducts(em + 15.994915);
    const watchlist = [
      {
        name: payload.name || mf.formula || "Parent",
        kind: "parent",
        transform: "Parent Compound",
        formula: mf.formula || "",
        exact_mass: Number(em.toFixed(5)),
        smiles: payload.smiles,
        svg: "",
        adducts: parentAds,
      },
      {
        name: "Hydroxylation (+O)",
        kind: (payload.domain_profile || "").startsWith("agro_") ? "degradate" : "metabolite",
        transform: "Predicted +O Mass Shift",
        formula: `${mf.formula || ""}+O`,
        exact_mass: Number((em + 15.994915).toFixed(5)),
        smiles: payload.smiles,
        svg: "",
        adducts: plusOAds,
      },
    ];
    const matches =
      payload.observed_mz && payload.observed_mz > 0
        ? watchlist
            .flatMap((sp) =>
              sp.adducts.map((ad) => {
                const deltaDa = payload.observed_mz! - ad.mz;
                const deltaPpm = (deltaDa / ad.mz) * 1e6;
                return {
                  species_name: sp.name,
                  kind: sp.kind,
                  smiles: sp.smiles,
                  formula: sp.formula,
                  adduct: ad.label,
                  polarity: ad.polarity,
                  calc_mz: ad.mz,
                  observed_mz: payload.observed_mz!,
                  delta_da: Number(deltaDa.toFixed(5)),
                  delta_ppm: Number(deltaPpm.toFixed(2)),
                  within_tol: Math.abs(deltaPpm) <= tol,
                  match_grade: Math.abs(deltaPpm) < 3 ? "Exact (<3 ppm)" : Math.abs(deltaPpm) <= tol ? `Match (≤${tol} ppm)` : "Outside",
                };
              })
            )
            .sort((a, b) => Math.abs(a.delta_ppm) - Math.abs(b.delta_ppm))
        : [];
    return {
      parent_name: payload.name || mf.formula || "Parent",
      parent_formula: mf.formula || "",
      parent_exact_mass: Number(em.toFixed(5)),
      domain_profile: payload.domain_profile || "agro_herbicide",
      polarity: pol,
      ppm_tol: tol,
      observed_mz: payload.observed_mz ?? null,
      watchlist,
      matches,
      plain_summary: "Offline OpenChemLib exact-mass calculation (+O reference shift). Use live server for full CYP metabolite & soil degradate trees.",
      chemist_detail: `Monoisotopic exact mass = ${em.toFixed(5)} Da (${mf.formula}).`,
    };
  },

  computeHplcMethodScout: async (payload: {
    smiles: string;
    name?: string;
    domain_profile?: string;
  }): Promise<HplcScoutResponse> => {
    const isAgro = (payload.domain_profile || "").startsWith("agro_");
    return {
      name: payload.name || "Active Molecule",
      canonical_smiles: payload.smiles,
      column: "C18 BEH (2.1 × 100 mm, 1.7 µm)",
      mode: "RP-HPLC",
      mobile_phase_a: "H2O + 0.1% Formic Acid",
      mobile_phase_b: "MeCN + 0.1% Formic Acid",
      recommended_ph: "pH 2.7 (0.1% Formic Acid)",
      gradient_start_b_pct: 15,
      gradient_end_b_pct: 95,
      gradient_time_min: 7.5,
      ionization_polarity: "ESI+",
      uv_wavelength_nm: "254 nm / 220 nm",
      retention_class: "Standard Reversed-Phase (Offline default)",
      domain_qc_title: isAgro ? "Agro Residue QC (QuEChERS / EU MRL)" : "Pharma Purity QC (ICH Q3A/Q3B)",
      domain_qc_notes: isAgro
        ? ["Target EU MRL default LOQ: 0.01 mg/kg in matrix.", "Use matrix-matched calibration standards."]
        : ["Quantify impurities down to 0.05%–0.10% relative area by UV/CAD."],
      gradient_points: [
        { time_min: 0, pct_b: 15, phase: "Initial Hold" },
        { time_min: 0.8, pct_b: 15, phase: "Gradient Start" },
        { time_min: 6.0, pct_b: 95, phase: "High-B Ramp" },
        { time_min: 7.5, pct_b: 95, phase: "Wash Hold" },
        { time_min: 9.0, pct_b: 15, phase: "Re-equilibrate" },
      ],
      plain_summary: "Offline baseline RP-C18 scouting method (connect live server for full pKa/cLogP-driven HILIC & column selection).",
      chemist_detail: "Offline default method: C18 BEH, 0.1% formic acid, 15→95% MeCN.",
    };
  },

  checkPoseSanity: async (): Promise<PoseSanityResponse> =>
    requireLiveServer("PoseBusters 10-Check 3D Pose Sanity Scorecard"),

  auditQsarDataset: async (): Promise<QsarAuditDatasetResponse> =>
    requireLiveServer("QSAR Dataset Hygiene & Leakage Auditor"),

  pickActiveLearningBatch: async (): Promise<ActiveLearningBatchResponse> =>
    requireLiveServer("Active-Learning Next-Batch Picker"),

  flagNmrImpurities: async (): Promise<NmrImpuritiesResponse> =>
    requireLiveServer("NMR Residual Solvent Impurity Flagger"),

  computeQnmrPurity: async (payload: {
    analyte_integral: number;
    std_integral: number;
    analyte_protons: number;
    std_protons: number;
    analyte_mw?: number | null;
    std_mw: number;
    analyte_mass_mg: number;
    std_mass_mg: number;
    std_purity_pct?: number;
  }): Promise<QnmrPurityResponse> => {
    const mwA = payload.analyte_mw && payload.analyte_mw > 0 ? payload.analyte_mw : 200;
    const stdP = payload.std_purity_pct ?? 99.5;
    const molarRatio = (payload.analyte_integral / payload.analyte_protons) / (payload.std_integral / payload.std_protons);
    const molesStd = (payload.std_mass_mg / 1000) * (stdP / 100) / payload.std_mw;
    const massFound = molesStd * molarRatio * mwA * 1000;
    const purity = (massFound / payload.analyte_mass_mg) * 100;
    const grade = purity >= 95 ? "High Purity (≥95%)" : purity >= 90 ? "Acceptable (90–95%)" : "Impure (<90%)";
    return {
      purity_pct: Number(purity.toFixed(2)),
      grade,
      analyte_mw: mwA,
      analyte_mass_found_mg: Number(massFound.toFixed(3)),
      molar_ratio: Number(molarRatio.toFixed(4)),
      std_purity_pct: stdP,
      plain_summary: `Sample purity is ${purity.toFixed(1)}% w/w (${grade}).`,
      chemist_summary: `Offline qNMR w/w = ${purity.toFixed(2)}% (MW_a=${mwA} Da, n_a/n_s=${molarRatio.toFixed(4)}).`,
    };
  },

  rankNmrCandidates: async (): Promise<NmrRankCandidatesResponse> =>
    requireLiveServer("NMR Regioisomer & Candidate Ranker"),

  simulateTlcPlate: async (): Promise<TlcSimulateResponse> =>
    requireLiveServer("Virtual Normal-Phase Silica TLC Plate Simulator"),
};
