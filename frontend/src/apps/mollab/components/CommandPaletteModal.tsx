import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Beaker,
  BookMarked,
  BookOpen,
  Bot,
  Box,
  Brain,
  Database,
  Eye,
  FlaskConical,
  FolderOpen,
  GitCompare,
  GraduationCap,
  Grid3X3,
  Orbit,
  PenTool,
  Radar,
  Scale,
  Search,
  Settings,
  Sparkles,
  Target,
  Tractor,
  Wand2,
  Waves,
  X,
  Zap,
} from "lucide-react";
import { EXAMPLE_AGRO_ACTIVES, EXAMPLE_DRUGS, IS_STANDALONE } from "../api";
import { setGlobalAudience, useAudienceMode } from "../useAudienceMode";
import type { FateSubTab, SafetySubTab, StoryLensId } from "../pages/profiler/shared";
import type { DomainProfileId, ProjectRecord } from "../types";

export type CommandDeepLink =
  | { type: "route"; hash: string }
  | { type: "bench"; tab: string; plateSubMode?: string; recipeMode?: "stock" | "stoich" }
  | { type: "spectra"; tab: "ir" | "ms" | "nmr" | "lcms" | "instrument" | "mystery" }
  | { type: "qsar"; subTab: "studio" | "wetlab" | "parity" }
  | { type: "compare"; lens: "matrix" | "pareto" | "mmp" | "rgroup" | "all" }
  | { type: "leadlab"; tab: "optimizer" | "bioisosteres" | "retro" }
  | { type: "docking"; mode: string }
  | { type: "pbpk"; mode: "plant" | "translation" | "field" | "human" | "pharma_translation" | "pharma_pop" }
  | { type: "profiler_tab"; tab: StoryLensId; safetySubTab?: SafetySubTab; fateSubTab?: FateSubTab }
  | { type: "domain"; profile: DomainProfileId }
  | { type: "audience"; mode: "dual" | "plain" | "chemist" }
  | { type: "draw" }
  | { type: "molecule"; smiles: string; name: string }
  | { type: "project"; id: number };

interface CommandEntry {
  id: string;
  group: "Workbenches & Deep Tools" | "Quick Actions" | "Flagship Molecules" | "Saved Projects";
  title: string;
  subtitle: string;
  keywords: string;
  icon: React.ReactNode;
  action: CommandDeepLink;
  liveOnly?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  projects: ProjectRecord[];
  domainProfile: DomainProfileId;
  onExecute: (cmd: CommandDeepLink) => void;
}

export const CommandPaletteModal: React.FC<Props> = ({
  open,
  onClose,
  projects,
  domainProfile,
  onExecute,
}) => {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [audience] = useAudienceMode();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const entries = useMemo<CommandEntry[]>(() => {
    const base: CommandEntry[] = [
      // Deep Tool Jumps & Workbenches
      { id: "home", group: "Workbenches & Deep Tools", title: "Home & Persona Quick-Starts", subtitle: "Dashboard, molecule launcher & role cards", keywords: "home start dashboard", icon: <Sparkles className="w-4 h-4 text-emerald-400" />, action: { type: "route", hash: "#/mollab/home" } },
      { id: "learn", group: "Workbenches & Deep Tools", title: "Learning Center", subtitle: "Connection atlas, pathways, guided labs & glossary", keywords: "learn guide tutorial glossary pathways", icon: <GraduationCap className="w-4 h-4 text-amber-300" />, action: { type: "route", hash: "#/mollab/learn" } },
      { id: "bench_synergy", group: "Workbenches & Deep Tools", title: "Bench → Combo Synergy (Bliss / Loewe / HSA)", subtitle: "Drug combo synergy, tank-mix antagonism & safener rescue", keywords: "synergy bliss loewe hsa antagonism tank mix safener plate", icon: <Sparkles className="w-4 h-4 text-emerald-300" />, action: { type: "bench", tab: "plate_potency", plateSubMode: "synergy" } },
      { id: "bench_adme", group: "Workbenches & Deep Tools", title: "Bench → ADME Assays", subtitle: "Microsomal CLint, Caco-2/MDCK permeability & PPB fup", keywords: "adme microsomal clint caco2 mdck ppb fup pampa bench", icon: <Scale className="w-4 h-4 text-cyan-300" />, action: { type: "bench", tab: "adme" } },
      { id: "bench_env", group: "Workbenches & Deep Tools", title: "Bench → Env-Fate Assays (OECD 307/106/111)", subtitle: "FOCUS DT50 SFO/FOMC/DFOP, Freundlich Koc, pH hydrolysis", keywords: "oecd 307 106 111 dt50 koc hydrolysis bench fate", icon: <Tractor className="w-4 h-4 text-emerald-300" />, action: { type: "bench", tab: "env_fate" } },
      { id: "bench_form", group: "Workbenches & Deep Tools", title: "Bench → Formulation (Salt/BCS & Spray Tank)", subtitle: "Salt selection, solubility, hard-water chelation & adjuvants", keywords: "formulation salt bcs spray tank adjuvant bench", icon: <Beaker className="w-4 h-4 text-amber-300" />, action: { type: "bench", tab: "formulation" } },
      { id: "bench_plate", group: "Workbenches & Deep Tools", title: "Bench → Plate QC, Paired 4PL & Ki/Morrison", subtitle: "Z'-factor plate QC, SI/RF curves, Cheng-Prusoff & DSF ΔTm", keywords: "plate z prime ic50 ki morrison dsf tm selectivity resistance", icon: <Grid3X3 className="w-4 h-4 text-sky-300" />, action: { type: "bench", tab: "plate_potency", plateSubMode: "plate_qc" } },
  { id: "bench_cal", group: "Workbenches & Deep Tools", title: "Bench → Calibration, Titration & Recipes", subtitle: "LOD/LOQ curve, pH Henderson-Hasselbalch, kinetics & buffers", keywords: "calibration lod loq titration pka kinetics buffer recipe", icon: <Scale className="w-4 h-4 text-slate-300" />, action: { type: "bench", tab: "calibration" } },
  { id: "bench_stoich", group: "Workbenches & Deep Tools", title: "Bench → Reaction Stoichiometry & Yield Table", subtitle: "Limiting reagent, purity/density scaling, yield, AE & PMI", keywords: "stoichiometry yield limiting reagent scale pmi mol bench recipe", icon: <Beaker className="w-4 h-4 text-amber-300" />, action: { type: "bench", tab: "recipes", recipeMode: "stoich" } },
  { id: "spectra_lcms", group: "Workbenches & Deep Tools", title: "Spectra → HRMS Δppm & HPLC Method Scout", subtitle: "Parent + metabolite/degradate m/z matcher & LC method", keywords: "hrms ppm exact mass hplc lcms hilic quechers ich q3a spectra", icon: <Waves className="w-4 h-4 text-cyan-300" />, action: { type: "spectra", tab: "lcms" } },
      { id: "qsar_parity", group: "Workbenches & Deep Tools", title: "QSAR → DMTA Parity Dashboard", subtitle: "Predicted vs. measured scatter plot, residuals & outliers", keywords: "dmta parity scatter residual outlier predicted measured", icon: <Target className="w-4 h-4 text-emerald-400" />, action: { type: "qsar", subTab: "parity" } },
      { id: "qsar_studio", group: "Workbenches & Deep Tools", title: "QSAR → QSAR Studio & Scaffold CV", subtitle: "Train conformal QSAR models & analyze activity cliffs", keywords: "qsar ml train scaffold cv conformal cliffs", icon: <Brain className="w-4 h-4 text-violet-300" />, action: { type: "qsar", subTab: "studio" }, liveOnly: true },
      { id: "qsar_wetlab", group: "Workbenches & Deep Tools", title: "QSAR → Wet-Lab Feedback Loop", subtitle: "Ingest plate CSV measurements & retrain QSAR", keywords: "wetlab csv feedback import retrain", icon: <FlaskConical className="w-4 h-4 text-cyan-300" />, action: { type: "qsar", subTab: "wetlab" }, liveOnly: true },
      { id: "cmp_rgroup", group: "Workbenches & Deep Tools", title: "Compare → R-Group SAR Grid (R1 × R2)", subtitle: "RDKit RGroupDecompose heatmap & Free-Wilson gap hints", keywords: "rgroup r-group sar matrix grid free wilson heatmap compare", icon: <Grid3X3 className="w-4 h-4 text-cyan-400" />, action: { type: "compare", lens: "rgroup" } },
      { id: "cmp_pareto", group: "Workbenches & Deep Tools", title: "Compare → Pareto Frontier & BOILED-Egg", subtitle: "Multi-objective trade-offs & permeation plot", keywords: "pareto boiled egg permeation compare", icon: <GitCompare className="w-4 h-4 text-emerald-300" />, action: { type: "compare", lens: "pareto" } },
      { id: "cmp_matrix", group: "Workbenches & Deep Tools", title: "Compare → Analog Matrix & MMP Cliffs", subtitle: "Side-by-side table, enumerator & calibrated triage", keywords: "compare analog matrix mmp enumerate", icon: <GitCompare className="w-4 h-4 text-slate-300" />, action: { type: "compare", lens: "matrix" } },
      { id: "ll_bio", group: "Workbenches & Deep Tools", title: "Lead Lab → Bioisostere Swaps (Zero-LLM)", subtitle: "27 instant RDKit SMARTS soft-spot & De-TFA transforms", keywords: "bioisostere soft spot swap detfa tfa lead lab", icon: <Wand2 className="w-4 h-4 text-cyan-300" />, action: { type: "leadlab", tab: "bioisosteres" } },
      { id: "ll_retro", group: "Workbenches & Deep Tools", title: "Lead Lab → Retrosynthesis (BRICS & AI)", subtitle: "Offline BRICS disconnection, AI route & Atom Economy/ICH M7", keywords: "retrosynthesis synthesis brics ich m7 cog atom economy", icon: <Beaker className="w-4 h-4 text-emerald-300" />, action: { type: "leadlab", tab: "retro" } },
      { id: "ll_opt", group: "Workbenches & Deep Tools", title: "Lead Lab → Lead Optimizer & Hit Triage", subtitle: "Liability diagnosis, 1-click goals & multi-gen MPO loop", keywords: "lead optimizer mpo triage evolution", icon: <Sparkles className="w-4 h-4 text-violet-300" />, action: { type: "leadlab", tab: "optimizer" } },
      { id: "dock_cofold", group: "Workbenches & Deep Tools", title: "Docking → Co-Folding (Boltz-2 / AF3)", subtitle: "16 target vs. off-target selectivity pairs & ΔipTM", keywords: "cofold co-fold boltz alphafold af3 selectivity iptm", icon: <Box className="w-4 h-4 text-indigo-300" />, action: { type: "docking", mode: "cofolding" } },
      { id: "dock_kinome", group: "Workbenches & Deep Tools", title: "Docking → Kinome (Ser/Thr Profiling)", subtitle: "AlphaFold Kinome upstream kinase & phosphosite mapping", keywords: "kinome kinase ser thr phosphosite", icon: <Box className="w-4 h-4 text-violet-300" />, action: { type: "docking", mode: "kinome" } },
      { id: "dock_md", group: "Workbenches & Deep Tools", title: "Docking → Pose Stability (OpenMM MD)", subtitle: "GPU molecular dynamics RMSD & H-bond occupancy", keywords: "openmm md pose stability rmsd dynamics", icon: <Box className="w-4 h-4 text-cyan-300" />, action: { type: "docking", mode: "stability" } },
      { id: "dock_main", group: "Workbenches & Deep Tools", title: "Docking → 3D Pocket Docking & TSR ΔΔG", subtitle: "32 PDB targets, 3D-CNN rescore & resistance scanner", keywords: "docking pdb vina cnn tsr mutant resistance pocket", icon: <Box className="w-4 h-4 text-emerald-300" />, action: { type: "docking", mode: "docking" } },
      { id: "pbpk_field", group: "Workbenches & Deep Tools", title: "PBPK → Field Lab (Nozzle Drift / Soil pH / GIS)", subtitle: "JKI drift nozzles, pH 4.5–8.5 sweep & Leaflet trial map", keywords: "field lab gis leaflet nozzle drift soil ph agro pbpk", icon: <Tractor className="w-4 h-4 text-emerald-300" />, action: { type: "pbpk", mode: "field" } },
      { id: "pbpk_pharma", group: "Workbenches & Deep Tools", title: "PBPK → Pharma Clinical Translation & PopPK", subtitle: "6-barrier human PK, Redfern hERG margin & PGx cohorts", keywords: "pbpk clinical pharma human redfern poppk cyp2d6", icon: <Activity className="w-4 h-4 text-cyan-300" />, action: { type: "pbpk", mode: "pharma_translation" } },
      { id: "pbpk_plant", group: "Workbenches & Deep Tools", title: "PBPK → Plant Translocation & In Planta", subtitle: "Briggs/Bromilow phloem-xylem uptake & safener rescue", keywords: "plant translocation xylem phloem safener", icon: <Activity className="w-4 h-4 text-amber-300" />, action: { type: "pbpk", mode: "translation" } },
      { id: "bench_tlc", group: "Workbenches & Deep Tools", title: "Bench → Virtual Silica TLC Plate", subtitle: "Predict Rf, co-spot retention & mobile-phase polarity", keywords: "tlc rf silica plate bench chromatography", icon: <Scale className="w-4 h-4 text-emerald-300" />, action: { type: "bench", tab: "tlc" } },
      { id: "prof_comptox", group: "Workbenches & Deep Tools", title: "Profiler → EPA CompTox / CTX API", subtitle: "ToxCast/Tox21 AC50, ToxValDB PODs, Cancer/Genetox, PFAS lists & OPERA", keywords: "comptox ctx epa dtxsid toxcast tox21 toxval toxref pfas edsp fifra tsca opera", icon: <Database className="w-4 h-4 text-cyan-300" />, action: { type: "profiler_tab", tab: "safety", safetySubTab: "comptox" } },
      { id: "prof_ecotox", group: "Workbenches & Deep Tools", title: "Profiler → Ecotox & Wildlife (ECOTOX · Bees · EFSA)", subtitle: "US EPA ECOTOX 12k multi-taxa, ApisTox pollinators & EFSA watchlist", keywords: "ecotox fish daphnia algae bird worm apistox bee pollinator efsa openfoodtox wildlife", icon: <FlaskConical className="w-4 h-4 text-emerald-300" />, action: { type: "profiler_tab", tab: "safety", safetySubTab: "ecotox" } },
      { id: "prof_alerts", group: "Workbenches & Deep Tools", title: "Profiler → Structural Alerts & PubChem GHS", subtitle: "PAINS, Brenk, ICH M7, Reactive/DILI, Ecotox SMARTS & GHS pictograms", keywords: "alerts pains brenk ich m7 ghs hazard pictogram signal word smarts", icon: <FlaskConical className="w-4 h-4 text-amber-300" />, action: { type: "profiler_tab", tab: "safety", safetySubTab: "alerts" } },
      { id: "prof_admet", group: "Workbenches & Deep Tools", title: "Profiler → ADMET-AI (44) & TxGemma / CellGemma", subtitle: "GPU ADMET scorecard, consensus toxicity & cellular perturbation", keywords: "admet herg dili ames txgemma cellgemma bio models", icon: <FlaskConical className="w-4 h-4 text-violet-300" />, action: { type: "profiler_tab", tab: "safety", safetySubTab: "admet" } },
      { id: "prof_evidence", group: "Workbenches & Deep Tools", title: "Profiler → Lab & OECD Evidence (IUCLID · Toolbox)", subtitle: "IUCLID 6 .i6z experimental dossiers & OECD QSAR Toolbox 4.9 profilers", keywords: "iuclid oecd toolbox i6z klimisch experimental evidence lab dossier", icon: <FlaskConical className="w-4 h-4 text-emerald-400" />, action: { type: "profiler_tab", tab: "safety", safetySubTab: "evidence" } },
      { id: "prof_quantum", group: "Workbenches & Deep Tools", title: "Profiler → Quantum & 3D ESP (GFN2-xTB)", subtitle: "HOMO/LUMO gap, ALPB solvation, electrostatic surface & Fukui hotspots", keywords: "quantum xtb homo lumo esp fukui orbitals", icon: <Orbit className="w-4 h-4 text-violet-300" />, action: { type: "profiler_tab", tab: "quantum" } },
      { id: "prof_moa", group: "Workbenches & Deep Tools", title: "Profiler → MoA & Read-Across Analogs", subtitle: "HRAC/FRAC/IRAC ML + 3D USRCAT MoA, selectivity & analogs", keywords: "moa hrac frac irac analogs read across usrcat selectivity", icon: <Target className="w-4 h-4 text-cyan-300" />, action: { type: "profiler_tab", tab: "mechanism" } },
      { id: "prof_fate", group: "Workbenches & Deep Tools", title: "Profiler → Env Fate, EMA 2024 ERA & Reg", subtitle: "EU/US/Brazil scorecards, EMA PEC_sw, PMT/TFA & degradates", keywords: "profiler fate ema era pec reg eu epa brazil pmt tfa gus degradate", icon: <FlaskConical className="w-4 h-4 text-emerald-300" />, action: { type: "profiler_tab", tab: "fate_reg" } },
      { id: "prof_main", group: "Workbenches & Deep Tools", title: "Profiler & Safety Overview", subtitle: "Envelope, physchem descriptors, solubility & 2D sketch", keywords: "profiler overview physchem envelope boiled egg solubility", icon: <FlaskConical className="w-4 h-4 text-emerald-400" />, action: { type: "route", hash: "#/mollab/profiler" } },
      { id: "spectra", group: "Workbenches & Deep Tools", title: "Analytical & Spectra (IR / MS / NMR / HPLC)", subtitle: "GFN2-xTB vibrations, ESI adducts, JCAMP-DX/mzML", keywords: "spectra analytical ir ms nmr hplc mzml jcamp xtb", icon: <Waves className="w-4 h-4 text-cyan-300" />, action: { type: "route", hash: "#/mollab/spectra" } },
      { id: "reactions", group: "Workbenches & Deep Tools", title: "Reactions & Reactivity (Mix & Fukui)", subtitle: "Functional groups, reagent simulation & reactivity quiz", keywords: "reactions reactivity fukui ifg mix", icon: <Zap className="w-4 h-4 text-amber-300" />, action: { type: "route", hash: "#/mollab/reactions" } },
      { id: "physorg", group: "Workbenches & Deep Tools", title: "3D Physical Organic (Orbitals & Torsion)", subtitle: "HOMO/LUMO ESP, dihedral PES scans, chirality & UV-Vis", keywords: "physorg orbitals homo lumo esp torsion chirality uvvis", icon: <Orbit className="w-4 h-4 text-violet-300" />, action: { type: "route", hash: "#/mollab/physorg" } },
      { id: "lit", group: "Workbenches & Deep Tools", title: "Literature & Patents", subtitle: "PubMed/OpenAlex dossier, Chemistry Pulse & Doc2Mol", keywords: "literature patents pubmed openalex doc2mol pulse", icon: <BookOpen className="w-4 h-4 text-cyan-300" />, action: { type: "route", hash: "#/mollab/literature" }, liveOnly: true },
      { id: "disc", group: "Workbenches & Deep Tools", title: "Hit Discovery (Wide-Net & Novel-MoA)", subtitle: "Public harvest, 38-class ML OOD & scaffold hops", keywords: "discovery screen harvest ood novel moa brics hop", icon: <Radar className="w-4 h-4 text-cyan-400" />, action: { type: "route", hash: "#/mollab/discovery" } },
      { id: "lib", group: "Workbenches & Deep Tools", title: "Library & Datasets", subtitle: "Projects, custom SMARTS alerts, Zenodo & Biomed memory", keywords: "library datasets projects smarts zenodo memory", icon: <Database className="w-4 h-4 text-emerald-300" />, action: { type: "route", hash: "#/mollab/library" } },
      { id: "eln", group: "Workbenches & Deep Tools", title: "Lab Notebook (ELN)", subtitle: "Experiments, snapshots, templates & Markdown export", keywords: "notebook eln notes export", icon: <BookMarked className="w-4 h-4 text-amber-300" />, action: { type: "route", hash: "#/mollab/notebook" } },
      { id: "agent", group: "Workbenches & Deep Tools", title: "Discovery Agent (38 Tools)", subtitle: "Cloud Gemini or Local Ollama scientific copilot", keywords: "agent copilot chat ai tools", icon: <Bot className="w-4 h-4 text-violet-300" />, action: { type: "route", hash: "#/mollab/agent" }, liveOnly: true },
      { id: "settings", group: "Workbenches & Deep Tools", title: "Settings & Compute / GPU", subtitle: "API keys, local LLMs, server restart & diagnostics", keywords: "settings gpu ollama gemini keys server", icon: <Settings className="w-4 h-4 text-slate-300" />, action: { type: "route", hash: "#/settings" }, liveOnly: true },

      // Quick Actions
      { id: "act_draw", group: "Quick Actions", title: "Open 2D Structure Sketcher / Image → SMILES", subtitle: "Draw offline with OpenChemLib or OCR a chemical image", keywords: "draw sketch ocr image smiles", icon: <PenTool className="w-4 h-4 text-emerald-400" />, action: { type: "draw" } },
      { id: "dom_pharma", group: "Quick Actions", title: "Switch Lens: Pharma (Oral MedChem)", subtitle: domainProfile === "pharma" ? "Currently active" : "Prioritize hERG/DILI, CYP, clinical PBPK & EMA ERA", keywords: "lens pharma medchem drug", icon: <FlaskConical className="w-4 h-4 text-cyan-300" />, action: { type: "domain", profile: "pharma" } },
      { id: "dom_herb", group: "Quick Actions", title: "Switch Lens: Herbicide (Agro)", subtitle: domainProfile === "agro_herbicide" ? "Currently active" : "Prioritize Tice herbicide, GUS leaching, HRAC & Field Lab", keywords: "lens agro herbicide hrac", icon: <Tractor className="w-4 h-4 text-emerald-300" />, action: { type: "domain", profile: "agro_herbicide" } },
      { id: "dom_fung", group: "Quick Actions", title: "Switch Lens: Fungicide (Agro)", subtitle: domainProfile === "agro_fungicide" ? "Currently active" : "Prioritize FRAC targets, foliar uptake & aquatic safety", keywords: "lens agro fungicide frac", icon: <Tractor className="w-4 h-4 text-emerald-300" />, action: { type: "domain", profile: "agro_fungicide" } },
      { id: "dom_ins", group: "Quick Actions", title: "Switch Lens: Insecticide (Agro)", subtitle: domainProfile === "agro_insecticide" ? "Currently active" : "Prioritize IRAC targets, bee tox (ApisTox) & exposure", keywords: "lens agro insecticide irac", icon: <Tractor className="w-4 h-4 text-emerald-300" />, action: { type: "domain", profile: "agro_insecticide" } },
      { id: "aud_dual", group: "Quick Actions", title: "Reading Mode: Dual View (All Pages)", subtitle: audience === "dual" ? "Currently active" : "Show both Plain English and Chemist Detail everywhere", keywords: "audience mode dual view plain chemist", icon: <Eye className="w-4 h-4 text-emerald-300" />, action: { type: "audience", mode: "dual" } },
      { id: "aud_plain", group: "Quick Actions", title: "Reading Mode: Plain English (All Pages)", subtitle: audience === "plain" ? "Currently active" : "Simplify technical readouts across all workbenches", keywords: "audience mode plain english simple", icon: <Eye className="w-4 h-4 text-emerald-300" />, action: { type: "audience", mode: "plain" } },
      { id: "aud_chem", group: "Quick Actions", title: "Reading Mode: Chemist Detail (All Pages)", subtitle: audience === "chemist" ? "Currently active" : "Full quantitative equations & metrics everywhere", keywords: "audience mode chemist detail technical", icon: <Eye className="w-4 h-4 text-emerald-300" />, action: { type: "audience", mode: "chemist" } },
    ];

    const molecules: CommandEntry[] = [
      ...EXAMPLE_DRUGS.slice(0, 6).map((m) => ({
        id: `mol_p_${m.name}`,
        group: "Flagship Molecules" as const,
        title: `Load ${m.name}`,
        subtitle: `Pharma preset · ${m.smiles.slice(0, 38)}`,
        keywords: `molecule load ${m.name} pharma drug`,
        icon: <FlaskConical className="w-4 h-4 text-cyan-400" />,
        action: { type: "molecule" as const, smiles: m.smiles, name: m.name },
      })),
      ...EXAMPLE_AGRO_ACTIVES.slice(0, 6).map((m) => ({
        id: `mol_a_${m.name}`,
        group: "Flagship Molecules" as const,
        title: `Load ${m.name}`,
        subtitle: `Agro preset · ${m.smiles.slice(0, 38)}`,
        keywords: `molecule load ${m.name} agro pesticide herbicide`,
        icon: <Tractor className="w-4 h-4 text-emerald-400" />,
        action: { type: "molecule" as const, smiles: m.smiles, name: m.name },
      })),
    ];

    const projEntries: CommandEntry[] = projects.slice(0, 12).map((p) => ({
      id: `proj_${p.id}`,
      group: "Saved Projects" as const,
      title: `Project: ${p.name}`,
      subtitle: `${p.compound_count} compound(s)`,
      keywords: `project ${p.name}`,
      icon: <FolderOpen className="w-4 h-4 text-amber-300" />,
      action: { type: "project" as const, id: p.id },
    }));

    return [...base, ...molecules, ...projEntries].filter((e) => !(IS_STANDALONE && e.liveOnly));
  }, [projects, domainProfile, audience]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    const tokens = q.split(/\s+/).filter(Boolean);
    return entries.filter((e) => {
      const hay = `${e.title} ${e.subtitle} ${e.group} ${e.keywords}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [entries, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIdx]) {
        e.preventDefault();
        const cmd = filtered[activeIdx].action;
        if (cmd.type === "audience") setGlobalAudience(cmd.mode);
        onExecute(cmd);
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIdx, onClose, onExecute]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-cmd-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  if (!open) return null;

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="MolLab Quick Jump Command Palette"
    >
      <div className="w-full max-w-2xl bg-[#0d1424] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[74vh]">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-emerald-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any tool, sub-tab, lens, mode, molecule, or project..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-900 border border-slate-700 text-slate-400">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200"
            aria-label="Close quick jump"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="overflow-y-auto p-2 space-y-0.5 flex-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No matching tools, molecules, or actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showHdr = item.group !== lastGroup;
              lastGroup = item.group;
              const isAct = idx === activeIdx;
              return (
                <React.Fragment key={item.id}>
                  {showHdr && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-cmd-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      if (item.action.type === "audience") setGlobalAudience(item.action.mode);
                      onExecute(item.action);
                      onClose();
                    }}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                      isAct
                        ? "bg-emerald-500/15 border border-emerald-500/40 text-slate-100"
                        : "border border-transparent text-slate-300 hover:bg-slate-900"
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[10.5px] text-slate-400 truncate">{item.subtitle}</div>
                    </div>
                    {isAct && (
                      <span className="text-[10px] font-mono text-emerald-300 shrink-0">Enter ↵</span>
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-[10px] text-slate-500">
          <span>↑↓ Navigate · Enter Select · Ctrl+K Toggle</span>
          <span>{filtered.length} result{filtered.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  );
};
