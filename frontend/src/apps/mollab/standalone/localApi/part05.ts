import { computeFormulationOffline } from "./core";
import type {
  ActiveLearningBatchResponse,
  AdmeAssayRequest,
  AdmeAssayResponse,
  BenchBufferRecipeResponse,
  BenchStockRecipeResponse,
  BioisostereResponse,
  DmtaParityResponse,
  EnvFateAssayRequest,
  EnvFateAssayResponse,
  FormulationRequest,
  FormulationResponse,
  HplcScoutResponse,
  HrmsWatchlistResponse,
  LeadLabHistoryResponse,
  LeadTriageResponse,
  NmrImpuritiesResponse,
  NmrRankCandidatesResponse,
  PlatePotencyAssayRequest,
  PlatePotencyAssayResponse,
  PoseSanityResponse,
  QnmrPurityResponse,
  QsarAuditDatasetResponse,
  RGroupSarItemInput,
  RGroupSarPreset,
  RGroupSarResponse,
  StructureSearchHit,
  StructureSearchRequest,
  StructureSearchResponse,
  TlcSimulateResponse,
  WetlabAssayPresetsResponse,
} from "../../types";
import {
  OFFLINE_WETLAB_PRESETS,
  computeBenchRecipeLocal,
  embedded,
  fitAdmeAssayLocal,
  fitEnvFateAssayLocal,
  fitPlatePotencyAssayLocal,
  requireLiveServer,
  resolveCanonicalFromPack,
} from "./core";

export const localApiPart05 = {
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
