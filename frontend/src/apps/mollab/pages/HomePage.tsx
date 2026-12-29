import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Beaker,
  BookOpen,
  Bot,
  Box,
  Brain,
  Database,
  Dices,
  FileUp,
  FlaskConical,
  GitCompare,
  GraduationCap,
  Layers,
  Orbit,
  PlayCircle,
  Radar,
  Scale,
  ScanLine,
  Search,
  Sparkles,
  Sprout,
  Tractor,
  Waves,
  Wrench,
  Zap,
} from "lucide-react";
import { coreApi } from "../../../core/api";
import { PageTabBar, type AlphaTabItem } from "../../../core/components/AlphaTabs";
import type { SystemSettingsResponse } from "../../../core/types";
import {
  IS_STANDALONE,
  EXAMPLE_AGRO_ACTIVES,
  EXAMPLE_DRUGS,
  getPortablePackInfo,
  mollabApi,
} from "../api";
import { looksLikeSmiles } from "./profiler/shared";
import type {
  CompoundRecord,
  DiscoveryRunSummary,
  Doc2MolExtractionSummary,
  DomainProfileId,
  GpuEnginesStatusResponse,
  HazardDatasetStatusItem,
  ProjectRecord,
} from "../types";
import { SafeSvg } from "../components/SafeSvg";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
  onChangeDomainProfile: (profile: DomainProfileId) => void;
  projects: ProjectRecord[];
  recentCompounds: { name: string; smiles: string }[];
  onOpenMolecule: (
    smiles: string,
    name: string,
    targetTab: "profiler" | "pbpk" | "pbpk_translation" | "docking" | "leadlab" | "agent"
  ) => void;
  onStartWalkthrough?: () => void;
  onOpenPublicHarvest?: () => void;
  onOpenStarterDeck?: () => void;
  onSurpriseMe?: () => void;
  onOpenStructureOcr?: (file?: File | null) => void;
  onOpenCommandPalette?: () => void;
  onNavigateHash: (hash: string) => void;
}

const formatCompoundLabel = (name: string): string => {
  const parts = name.split(":").map((p) => p.trim());
  if (parts.length === 2 && parts[0] && parts[0].toLowerCase() === parts[1].toLowerCase()) {
    return parts[0];
  }
  return name;
};

type WorkspaceFeedTab = "saved" | "campaigns" | "patents";

export const HomePage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile,
  onChangeDomainProfile: _onChangeDomainProfile,
  projects,
  recentCompounds,
  onOpenMolecule,
  onStartWalkthrough,
  onOpenPublicHarvest,
  onOpenStarterDeck,
  onSurpriseMe,
  onOpenStructureOcr,
  onOpenCommandPalette,
  onNavigateHash,
}) => {
  const [queryInput, setQueryInput] = useState(() =>
    activeName && !looksLikeSmiles(activeName) ? activeName : activeSmiles
  );
  const [resolving, setResolving] = useState(false);
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  const [feedTab, setFeedTab] = useState<WorkspaceFeedTab>("saved");

  const [savedCompounds, setSavedCompounds] = useState<CompoundRecord[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRunSummary[]>([]);
  const [doc2molRuns, setDoc2molRuns] = useState<Doc2MolExtractionSummary[]>([]);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [datasets, setDatasets] = useState<HazardDatasetStatusItem[]>([]);
  const [sysSettings, setSysSettings] = useState<SystemSettingsResponse | null>(null);

  const portablePack = IS_STANDALONE ? getPortablePackInfo() : null;

  useEffect(() => {
    setQueryInput(activeName && !looksLikeSmiles(activeName) ? activeName : activeSmiles);
  }, [activeName, activeSmiles]);

  useEffect(() => {
    let cancelled = false;
    const tasks = [
      mollabApi.listCompounds(null, "").then((rows) => {
        if (!cancelled) setSavedCompounds(rows.slice(0, 6));
      }),
      mollabApi.listDiscoveryRuns(6).then((rows) => {
        if (!cancelled) setDiscoveryRuns(rows);
      }),
      mollabApi.getGpuEnginesStatus().then((st) => {
        if (!cancelled) setGpuStatus(st);
      }),
      mollabApi.getHazardDatasetsStatus().then((ds) => {
        if (!cancelled) setDatasets(ds.datasets || []);
      }),
      ...(IS_STANDALONE
        ? []
        : [
            mollabApi.listDoc2MolExtractions(6).then((rows) => {
              if (!cancelled) setDoc2molRuns(rows);
            }),
            coreApi.getSystemSettings().then((cfg) => {
              if (!cancelled) setSysSettings(cfg);
            }),
          ]),
    ];
    void Promise.allSettled(tasks);
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLaunchMolecule = async (
    targetTab: "profiler" | "pbpk" | "pbpk_translation" | "docking"
  ) => {
    const clean = queryInput.trim();
    if (!clean) return;
    setLaunchErr(null);

    if (clean === activeSmiles.trim() || (activeName && clean.toLowerCase() === activeName.trim().toLowerCase())) {
      onOpenMolecule(activeSmiles, activeName || clean, targetTab);
      return;
    }

    if (looksLikeSmiles(clean)) {
      const quickMatch = [...EXAMPLE_AGRO_ACTIVES, ...EXAMPLE_DRUGS].find(
        (x) => x.smiles === clean
      );
      onOpenMolecule(clean, quickMatch?.name || clean.slice(0, 24), targetTab);
      return;
    }

    setResolving(true);
    try {
      const resolved = await mollabApi.resolveName(clean);
      onOpenMolecule(resolved.canonical_smiles, resolved.name || clean, targetTab);
    } catch (e) {
      setLaunchErr(e instanceof Error ? e.message : "Could not resolve compound name or SMILES.");
    } finally {
      setResolving(false);
    }
  };

  const isAgro = domainProfile.startsWith("agro_");
  const quickPicks =
    IS_STANDALONE && portablePack && portablePack.quickPicks.length > 0
      ? portablePack.quickPicks.slice(0, 5).map((q) => ({ name: q.name, smiles: q.smiles }))
      : isAgro
      ? EXAMPLE_AGRO_ACTIVES.slice(0, 5).map((a) => ({ name: a.name, smiles: a.smiles }))
      : EXAMPLE_DRUGS.slice(0, 5).map((d) => ({ name: d.name, smiles: d.smiles }));

  const totalDbRows = datasets.reduce((acc, d) => acc + (d.row_count || 0), 0);
  const moaCount = datasets.find((d) => d.dataset_key === "agro_moa")?.row_count ?? 0;
  const activeLlmLabel =
    sysSettings?.llm_provider === "local_openai"
      ? sysSettings.local_llm_model || "llama-server"
      : sysSettings?.gemini_model || "gemini-3.5-flash-lite";

  const feedTabs: AlphaTabItem<WorkspaceFeedTab>[] = [
    {
      id: "saved",
      label: "Saved Compounds",
      icon: <Database className="w-3.5 h-3.5" />,
      badge: savedCompounds.length,
    },
    {
      id: "campaigns",
      label: "Discovery Campaigns",
      icon: <Radar className="w-3.5 h-3.5" />,
      badge: discoveryRuns.length,
    },
    ...(!IS_STANDALONE
      ? [
          {
            id: "patents" as const,
            label: "Patent Extractions",
            icon: <FileUp className="w-3.5 h-3.5" />,
            badge: doc2molRuns.length,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 text-xs">
      {/* 1. Clean Molecule Launchpad */}
      <div className="bg-gradient-to-br from-[#0d1424] via-[#0e1729] to-[#0d1d26] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100 flex flex-wrap items-center gap-2.5">
              <FlaskConical className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>MolLab · Molecule Learning Center</span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10.5px] font-semibold">
                Educational Sandbox
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Explore how crop-protection actives and medicines behave—from leaf uptake and safety to 3D target binding and lead design.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-xs font-semibold transition shrink-0"
            >
              <PlayCircle className="w-4 h-4 text-cyan-300" />
              <span>Live Walkthrough</span>
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLaunchMolecule("profiler");
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onPaste={(e) => {
                if (IS_STANDALONE || !onOpenStructureOcr) return;
                const items = e.clipboardData?.items;
                if (!items) return;
                for (const item of Array.from(items)) {
                  if (item.type.startsWith("image/")) {
                    const blob = item.getAsFile();
                    if (blob) {
                      e.preventDefault();
                      onOpenStructureOcr(
                        new File([blob], `pasted-structure-${Date.now()}.png`, {
                          type: blob.type || "image/png",
                        })
                      );
                      break;
                    }
                  }
                }
              }}
              placeholder={
                IS_STANDALONE
                  ? "Search packed compound name or paste SMILES..."
                  : "Search name, IUPAC (2-(4-isobutylphenyl)propanoic acid), CID, SMILES, or paste image..."
              }
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950/90 border border-slate-700 focus:border-cyan-500 focus:outline-none text-slate-100 text-xs"
            />
          </div>
          {!IS_STANDALONE && onOpenStructureOcr && (
            <button
              type="button"
              disabled={resolving}
              onClick={() => onOpenStructureOcr(null)}
              title="Scan a 2D chemical drawing or screenshot into SMILES (MolScribe GPU / Vision)"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold disabled:opacity-50 transition whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              Scan Image
            </button>
          )}
          <button
            type="submit"
            disabled={resolving}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 transition"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {resolving ? "Resolving..." : "Profile & Safety"}
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleLaunchMolecule(isAgro ? "pbpk_translation" : "pbpk")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50 transition"
          >
            {isAgro ? <Sprout className="w-3.5 h-3.5" /> : <Activity className="w-3.5 h-3.5" />}
            {isAgro ? "Translate In Planta" : "Human PBPK"}
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleLaunchMolecule("docking")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold disabled:opacity-50 transition"
          >
            <Box className="w-3.5 h-3.5 text-cyan-300" />
            3D Dock
          </button>
        </form>

        {launchErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {launchErr}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-1">Starter examples:</span>
          {quickPicks.map((item) => {
            const isActive = item.smiles === activeSmiles;
            return (
              <button
                key={item.smiles}
                type="button"
                onClick={() => {
                  setQueryInput(item.name);
                  onOpenMolecule(item.smiles, item.name, "profiler");
                }}
                className={`px-2.5 py-1 rounded-full border transition ${
                  isActive
                    ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200 font-medium"
                    : "bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-slate-300"
                }`}
              >
                {item.name}
              </button>
            );
          })}
          {onOpenStarterDeck && (
            <button
              type="button"
              onClick={onOpenStarterDeck}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 font-medium transition"
            >
              <Layers className="w-3 h-3" />
              Browse Deck
            </button>
          )}
          {onSurpriseMe && (
            <button
              type="button"
              onClick={onSurpriseMe}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 font-medium transition"
            >
              <Dices className="w-3 h-3" />
              Surprise Me
            </button>
          )}
          {!IS_STANDALONE && onOpenPublicHarvest && (
            <button
              type="button"
              onClick={onOpenPublicHarvest}
              className="px-2.5 py-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 font-medium transition"
            >
              + Harvest New
            </button>
          )}
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-medium transition"
            >
              <Search className="w-3 h-3 text-emerald-400" />
              <span>Jump Anywhere</span>
              <kbd className="px-1 py-0 text-[9px] font-mono rounded bg-slate-950 border border-slate-700 text-slate-400">
                Ctrl+K
              </kbd>
            </button>
          )}
        </div>
      </div>

      {/* 1b. Start by Chemist Role (surfaces Explore + Bench + Analytical + Comp + Env) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
            Start by Chemist Role ({isAgro ? "Agro / Crop Lens" : "Pharma / MedChem Lens"})
          </span>
          <span className="text-[10.5px] text-slate-500 hidden sm:inline">
            Direct jumps across Explore, Profile, Optimize &amp; Field Lab
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Bench / Synthetic */}
          <div className="bg-[#0d1424] border border-slate-800 hover:border-amber-500/35 rounded-xl p-3.5 space-y-2.5 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-100">Bench / Synthetic</span>
              <Beaker className="w-4 h-4 text-amber-300" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {isAgro
                ? "Bioisosteres, BRICS synthesis CoG, spray-tank formulation & safener combos."
                : "Bioisosteres, BRICS/AI routes, ICH M7 checks, salt/BCS & Bliss synergy."}
            </p>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => onNavigateHash("#/mollab/leadlab")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-200 font-medium">
                Lead Lab &amp; Retro
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/bench")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-200">
                Bench &amp; Synergy
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/reactions")} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300">
                <Zap className="w-2.5 h-2.5 text-amber-300" /> Reactions
              </button>
            </div>
          </div>

          {/* Analytical */}
          <div className="bg-[#0d1424] border border-slate-800 hover:border-cyan-500/35 rounded-xl p-3.5 space-y-2.5 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-100">Analytical Chemist</span>
              <Waves className="w-4 h-4 text-cyan-300" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              IR/xTB vibrations, ESI adducts, ¹H/¹³C NMR, HPLC/mzML &amp; calibration LOD/LOQ.
            </p>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => onNavigateHash("#/mollab/spectra")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-200 font-medium">
                IR / MS / NMR
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/physorg")} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-200">
                <Orbit className="w-2.5 h-2.5 text-violet-300" /> 3D Orbitals
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/bench")} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300">
                <Scale className="w-2.5 h-2.5 text-cyan-300" /> Calibration
              </button>
            </div>
          </div>

          {/* Computational */}
          <div className="bg-[#0d1424] border border-slate-800 hover:border-violet-500/35 rounded-xl p-3.5 space-y-2.5 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-100">Computational / CADD</span>
              <Brain className="w-4 h-4 text-violet-300" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              32 PDB targets, Boltz-2 selectivity pairs, OpenMM MD, R-Group SAR &amp; DMTA Parity.
            </p>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => onNavigateHash("#/mollab/docking")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-violet-200 font-medium">
                Dock &amp; Co-Fold
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/compare")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-200">
                R-Group SAR
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/qsar")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300">
                QSAR &amp; Parity
              </button>
            </div>
          </div>

          {/* Environmental / Regulatory */}
          <div className="bg-[#0d1424] border border-slate-800 hover:border-emerald-500/35 rounded-xl p-3.5 space-y-2.5 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-100">Env / Regulatory</span>
              <Tractor className="w-4 h-4 text-emerald-300" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {isAgro
                ? "EU/US/Brazil verdicts, PMT/TFA, nozzle drift, soil pH & GIS field trials."
                : "EMA 2024 ERA PEC_sw, OECD 308 fate, human PopPK & Redfern hERG safety."}
            </p>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => onNavigateHash("#/mollab/profiler")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-emerald-200 font-medium">
                {isAgro ? "Env Fate & Reg" : "EMA ERA & Fate"}
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/pbpk")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-200">
                {isAgro ? "Field Lab & GIS" : "Clinical PBPK"}
              </button>
              <button type="button" onClick={() => onNavigateHash("#/mollab/bench")} className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300">
                OECD Assays
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Four Sidebar-Aligned Workflow Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* 1 · DISCOVER */}
        <div className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                1 · Discover
              </span>
              <Radar className="w-4 h-4 text-cyan-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Find Candidates</h2>
            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Search scientific papers &amp; patents or screen novel analogs against target chemistry.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/literature")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
              >
                <BookOpen className="w-3 h-3 text-cyan-300" />
                <span>Literature &amp; Patents</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/discovery")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold transition"
            >
              <span>Hit Discovery</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 2 · PROFILE */}
        <div className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                2 · Profile
              </span>
              <FlaskConical className="w-4 h-4 text-emerald-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Safety, 3D &amp; Translation</h2>
            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Check structural alerts &amp; regulatory fate, dock into 3D pockets, and model plant uptake.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/profiler")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold transition"
            >
              <span>Profiler</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/docking")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
            >
              <Box className="w-3 h-3 text-cyan-300" />
              <span>Docking</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/pbpk")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
            >
              <Activity className="w-3 h-3 text-amber-300" />
              <span>PBPK</span>
            </button>
          </div>
        </div>

        {/* 3 · OPTIMIZE */}
        <div className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                3 · Optimize
              </span>
              <Sparkles className="w-4 h-4 text-violet-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Compare &amp; Evolve Leads</h2>
            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Benchmark analogs side-by-side, inspect matched molecular pairs, and evolve safer designs.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/compare")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
            >
              <GitCompare className="w-3 h-3 text-cyan-300" />
              <span>Analog Matrix</span>
            </button>
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/qsar")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
              >
                <Brain className="w-3 h-3 text-violet-300" />
                <span>QSAR &amp; ML</span>
              </button>
            )}
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/leadlab")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[11px] font-semibold transition"
              >
                <span>Lead Lab</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* 4 · LEARN & WORKSPACE */}
        <div className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                4 · Learn &amp; Workspace
              </span>
              <GraduationCap className="w-4 h-4 text-amber-300" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Labs, Data &amp; Copilot</h2>
            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Walk through interactive labs, manage datasets &amp; QSAR models, or ask the Discovery Agent.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/learn")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold transition"
            >
              <span>Learning Center</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/library")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
            >
              <Database className="w-3 h-3 text-emerald-300" />
              <span>Library</span>
            </button>
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/notebook")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
              >
                <BookOpen className="w-3 h-3 text-amber-300" />
                <span>Notebook</span>
              </button>
            )}
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/agent")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium transition"
              >
                <Bot className="w-3 h-3 text-cyan-300" />
                <span>Agent</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Unified Alpha-Tabbed Workspace Feed */}
      <div className="space-y-3">
        <PageTabBar
          ariaLabel="Workspace activity feed"
          activeId={feedTab}
          onChange={setFeedTab}
          tabs={feedTabs}
          rightSlot={
            feedTab === "saved" ? (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/library")}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 transition"
              >
                Open Library ({projects.length} project{projects.length === 1 ? "" : "s"}) →
              </button>
            ) : feedTab === "campaigns" ? (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/discovery")}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 transition"
              >
                Open Hit Discovery →
              </button>
            ) : !IS_STANDALONE ? (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/doc2mol")}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 transition"
              >
                Open Patents &amp; Doc2Mol →
              </button>
            ) : null
          }
        />

        {feedTab === "saved" && (
          savedCompounds.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {savedCompounds.map((c) => {
                const display = formatCompoundLabel(c.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenMolecule(c.canonical_smiles, c.name, "profiler")}
                    className="text-left bg-[#0d1424] hover:bg-slate-900/90 border border-slate-800 hover:border-cyan-500/45 rounded-xl p-3 flex items-center gap-3 transition"
                  >
                    {c.svg ? (
                      <SafeSvg
                        className="w-16 h-12 rounded-lg mol-svg-dark p-1 border border-slate-700 shrink-0 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                        svg={c.svg}
                      />
                    ) : (
                      <div className="w-16 h-12 rounded-lg bg-slate-950 border border-slate-800 shrink-0 flex items-center justify-center text-slate-600">
                        <FlaskConical className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-100 truncate" title={c.name}>
                        {looksLikeSmiles(display) ? `Structure · ${display.slice(0, 18)}…` : display}
                      </div>
                      <div className="text-[10.5px] text-slate-400 truncate">
                        {c.project_name || "Workspace"}
                      </div>
                      <div className="text-[10.5px] text-emerald-300 font-mono mt-0.5">
                        MW {c.mw} · cLogP {c.clogp}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : recentCompounds.length > 0 ? (
            <div className="flex flex-wrap gap-2 bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              {recentCompounds.map((rc) => (
                <button
                  key={rc.smiles}
                  type="button"
                  onClick={() => onOpenMolecule(rc.smiles, rc.name, "profiler")}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition"
                >
                  {rc.name}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-slate-400 py-6 text-center bg-[#0d1424] rounded-xl border border-slate-800">
              No saved library compounds yet — profile any molecule above and click{" "}
              <strong className="text-slate-200">Save to Library</strong>.
            </div>
          )
        )}

        {feedTab === "campaigns" && (
          discoveryRuns.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {discoveryRuns.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onNavigateHash("#/mollab/discovery")}
                  className="text-left px-3.5 py-3 rounded-xl bg-[#0d1424] hover:bg-slate-900/90 border border-slate-800 hover:border-cyan-500/45 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">{run.run_name}</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      {run.domain_profile} · {run.returned_count} hits from {run.input_count} inputs
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <div className="text-slate-400 py-6 text-center bg-[#0d1424] rounded-xl border border-slate-800">
              No discovery campaigns saved yet — launch a screen from{" "}
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/discovery")}
                className="text-cyan-300 hover:underline"
              >
                Hit Discovery
              </button>
              .
            </div>
          )
        )}

        {feedTab === "patents" && !IS_STANDALONE && (
          doc2molRuns.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {doc2molRuns.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onNavigateHash("#/mollab/doc2mol")}
                  className="text-left px-3.5 py-3 rounded-xl bg-[#0d1424] hover:bg-slate-900/90 border border-slate-800 hover:border-cyan-500/45 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">{doc.document_title}</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      {doc.source_type} · {doc.validated_count} validated compounds
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <div className="text-slate-400 py-6 text-center bg-[#0d1424] rounded-xl border border-slate-800">
              No patent or literature extractions saved yet — upload a document in{" "}
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/doc2mol")}
                className="text-cyan-300 hover:underline"
              >
                Literature &amp; Patents
              </button>
              .
            </div>
          )
        )}
      </div>

      {/* 4. Quiet Hairline Tech & Dataset Footer (GPU hardware already lives in Sidebar) */}
      <footer className="pt-3 border-t border-slate-800/75 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        {IS_STANDALONE ? (
          <>
            <span>
              Browser Demo · {portablePack?.meta.compound_count ?? 0} bundled compound profiles · Local browser storage
            </span>
            <span className="text-slate-600">Non-Commercial Educational Sandbox</span>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Local RDKit + GPU Sandbox</span>
              <span className="text-slate-700">&middot;</span>
              <span>
                LLM: <span className="text-slate-300 font-mono">{activeLlmLabel}</span>
              </span>
              <span className="text-slate-700">&middot;</span>
              <span>
                Co-Fold:{" "}
                <span className="text-slate-300">
                  Boltz-2 {gpuStatus?.boltz_installed ? "Local CLI" : "YAML Export"}
                </span>
              </span>
              <span className="text-slate-700">&middot;</span>
              <span>
                Local Data:{" "}
                <span className="text-slate-300">
                  {totalDbRows.toLocaleString()} rows &middot; {moaCount.toLocaleString()} MoA
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateHash("#/settings")}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-cyan-300 transition font-medium"
            >
              <Wrench className="w-3 h-3" />
              <span>Configure Models &amp; Data &rarr;</span>
            </button>
          </>
        )}
      </footer>
    </div>
  );
};
