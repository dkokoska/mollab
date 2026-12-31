import type {
  CachedPanelsResponse,
  ChemistryPulseSourcesResponse,
  CompareResponse,
  CompareRow,
  CompoundProfileResponse,
  CompoundRecord,
  ConformersResponse,
  Doc2MolExtractJobStatus,
  Doc2MolExtractResponse,
  Doc2MolExtractionSummary,
  Doc2MolRepairRequest,
  Doc2MolSarAnalyticsResponse,
  DockingBatchResponse,
  DockingResponse,
  DockingTargetItem,
  DomainProfileId,
  EngineStatusResponse,
  EnumerateResponse,
  EnumerationPresetsResponse,
  ExplainResponse,
  LeadOptLoopResponse,
  LiteratureDossierResponse,
  LiteratureRerankResponse,
  MedChemCopilotResponse,
  MetabolitesResponse,
  PbpkOverlayResponse,
  PbpkResponse,
  ProjectRecord,
  ReadAcrossResponse,
  ResolveNameResponse,
  RetrosynthesisResponse,
  SelectivityPanelResponse,
  SketchGraphResponse,
} from "../../types";
import type {
  SeedCompoundEntry,
} from "./core";
import {
  embedded,
  hydrateCompoundRecord,
  loadState,
  requireLiveServer,
  requirePackedProfile,
  resolveCanonicalFromPack,
  saveState,
  simulatePbpkLocal,
  simulatePbpkOverlayLocal,
} from "./core";

export const localApiPart01 = {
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
      epa_ctx: null,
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
};
