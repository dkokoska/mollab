import { localMolLabApi } from "../standalone/localApi";
import { request } from "../../../core/http";
import { IS_STANDALONE, downloadBinaryUrl } from "./client";
import type {
  CompoundExperimentalEvidenceResponse,
  CropSelectivityResponse,
  ExperimentalQsarExtractResponse,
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
  ProMaskEnumResponse,
  ResistanceDurabilityResponse,
  SoilLeachingResponse,
} from "../types";

export const apiPart04 = {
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
    request<import("../types").PublicHarvestPresetsResponse>("/api/mollab/harvest/presets"),
};
