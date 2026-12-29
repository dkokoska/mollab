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
} from "../../types";
import {
  computeBenchRecipeLocal,
  fitBenchCalibrationLocal,
  fitBenchKineticsLocal,
  runBenchTitrationLocal,
} from "../benchEngine";
import { computeFormulationOffline } from "../formulationEngine";
import {
  OFFLINE_WETLAB_PRESETS,
  fitAdmeAssayLocal,
  fitEnvFateAssayLocal,
  fitPlatePotencyAssayLocal,
} from "../wetlabAssaysEngine";
import {
  OFFLINE_GIS_BENCHMARK_SITES,
  probeGisFieldSiteOffline,
  simulateGisFieldTrialsOffline,
} from "../gisOfflineEngine";
import {
  listKinomePresetsOffline,
  queryKinomeKinaseOffline,
  queryKinomeProteinOffline,
} from "../kinomeOfflineData";
import { parseInstrumentFileClient } from "../instrumentParser";
import {
  diagnosePharmaTranslationLocal,
  simulatePbpkLocal,
  simulatePbpkOverlayLocal,
  simulatePharmaPopulationsLocal,
} from "../pbpkEngine";

export const STORAGE_KEY = "mollab_portable_state_v1";

export interface SeedCompoundEntry {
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

export interface EmbeddedPackShape {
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

export interface PortableState {
  nextId: number;
  projects: ProjectRecord[];
  compounds: SeedCompoundEntry[];
  custom_alerts: CustomAlertRecord[];
  discovery_runs: WideNetScreenResponse[];
}

export const embedded = embeddedDataRaw as unknown as EmbeddedPackShape;

export function cloneSeedState(): PortableState {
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

export function loadState(): PortableState {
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

export function saveState(state: PortableState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resolveCanonicalFromPack(rawQuery: string): string | null {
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

export function requirePackedProfile(smilesOrName: string, overrideName?: string): CompoundProfileResponse {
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

export function hydrateCompoundRecord(entry: SeedCompoundEntry): CompoundRecord {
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

export function requireLiveServer(featureName: string): never {
  throw new Error(
    `${featureName} requires a self-hosted MolLab backend (not available in the Browser Demo — run dkokoska/mollab locally for live RDKit, GPU & AI compute).`
  );
}

export function escapeHtml(raw: string): string {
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

export function packMoleculeAttachment(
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

export function getDefaultDemoNotebookEntries(): NotebookEntryRecord[] {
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

export {
  computeBenchRecipeLocal,
  fitBenchCalibrationLocal,
  fitBenchKineticsLocal,
  runBenchTitrationLocal,
} from "../benchEngine";
export { computeFormulationOffline } from "../formulationEngine";
export {
  OFFLINE_WETLAB_PRESETS,
  fitAdmeAssayLocal,
  fitEnvFateAssayLocal,
  fitPlatePotencyAssayLocal,
} from "../wetlabAssaysEngine";
export {
  OFFLINE_GIS_BENCHMARK_SITES,
  probeGisFieldSiteOffline,
  simulateGisFieldTrialsOffline,
} from "../gisOfflineEngine";
export {
  listKinomePresetsOffline,
  queryKinomeKinaseOffline,
  queryKinomeProteinOffline,
} from "../kinomeOfflineData";
export { parseInstrumentFileClient } from "../instrumentParser";
export {
  diagnosePharmaTranslationLocal,
  simulatePbpkLocal,
  simulatePbpkOverlayLocal,
  simulatePharmaPopulationsLocal,
} from "../pbpkEngine";
