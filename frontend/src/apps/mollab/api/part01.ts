import { request } from "../../../core/http";
import type {
  BioisostereResponse,
  CachedPanelsResponse,
  CompareResponse,
  CompoundProfileResponse,
  CompoundRecord,
  ConformersResponse,
  Doc2MolExtractResponse,
  DockingBatchResponse,
  DockingResponse,
  DockingTargetItem,
  DomainProfileId,
  EngineStatusResponse,
  EnumerateResponse,
  EnumerationPresetsResponse,
  ExplainResponse,
  LeadLabHistoryResponse,
  LeadOptLoopResponse,
  LeadTriageResponse,
  MdEngineStatusResponse,
  MedChemCopilotResponse,
  MetabolitesResponse,
  PbpkOverlayResponse,
  PbpkResponse,
  PharmacophoreExtractResponse,
  PharmacophoreFeatureItem,
  PharmacophoreScreenResponse,
  PocketDetectResponse,
  PoseStabilityResponse,
  ProjectRecord,
  QuantumProfileResponse,
  ReadAcrossResponse,
  ResolveNameResponse,
  RetrosynthesisResponse,
  SelectivityPanelResponse,
  SketchGraphResponse,
} from "../types";

export const apiPart01 = {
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
};
