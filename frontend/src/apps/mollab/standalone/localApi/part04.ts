import { parseInstrumentFileClient } from "./core";
import type {
  AnalyticalBundleResponse,
  BenchCalibrationResponse,
  BenchKineticsResponse,
  BenchPresetsResponse,
  BenchTitrationResponse,
  CompoundRecord,
  FukuiMatchResponse,
  FunctionalGroupsResponse,
  InstrumentAnalysisResponse,
  MysteryCheckResponse,
  MysteryPuzzleItem,
  PhysOrgOverviewResponse,
  PhysOrgPresetItem,
  PublicHarvestImportResponse,
  PublicHarvestPresetsResponse,
  PublicHarvestResponse,
  QuantumIrResponse,
  QuantumOrbitalsResponse,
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
  TorsionScanResponse,
} from "../../types";
import {
  embedded,
  fitBenchCalibrationLocal,
  fitBenchKineticsLocal,
  hydrateCompoundRecord,
  loadState,
  requireLiveServer,
  resolveCanonicalFromPack,
  runBenchTitrationLocal,
  saveState,
} from "./core";
import { localMolLabApi } from "../localApi";

export const localApiPart04 = {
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
};
