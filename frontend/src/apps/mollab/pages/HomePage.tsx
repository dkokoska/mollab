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
import type { CommandDeepLink } from "../components/CommandPaletteModal";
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
  EpaCtxStatusResponse,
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
  activeProjectId?: number | "";
  recentCompounds: { name: string; smiles: string }[];
  onOpenMolecule: (
    smiles: string,
    name: string,
    targetTab: "profiler" | "pbpk" | "pbpk_translation" | "docking" | "leadlab" | "agent"
  ) => void;
  onExecuteDeepLink?: (cmd: CommandDeepLink) => void;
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
  activeProjectId = "",
  recentCompounds,
  onOpenMolecule,
  onExecuteDeepLink,
  onStartWalkthrough,
  onOpenPublicHarvest,
  onOpenStarterDeck,
  onSurpriseMe,
  onOpenStructureOcr,
  onOpenCommandPalette: _onOpenCommandPalette,
  onNavigateHash,
}) => {
  const [queryInput, setQueryInput] = useState(() =>
    activeName && !looksLikeSmiles(activeName) ? activeName : activeSmiles
  );
  const [resolving, setResolving] = useState(false);
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  const [feedTab, setFeedTab] = useState<WorkspaceFeedTab>("saved");
  const [cardMode, setCardMode] = useState<"role" | "workflow">("role");

  const [savedCompounds, setSavedCompounds] = useState<CompoundRecord[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRunSummary[]>([]);
  const [doc2molRuns, setDoc2molRuns] = useState<Doc2MolExtractionSummary[]>([]);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [datasets, setDatasets] = useState<HazardDatasetStatusItem[]>([]);
  const [epaCtxStatus, setEpaCtxStatus] = useState<EpaCtxStatusResponse | null>(null);
  const [sysSettings, setSysSettings] = useState<SystemSettingsResponse | null>(null);

  const jump = (cmd: CommandDeepLink) => {
    if (onExecuteDeepLink) {
      onExecuteDeepLink(cmd);
    } else if (cmd.type === "route") {
      onNavigateHash(cmd.hash);
    } else {
      onNavigateHash("#/mollab/profiler");
    }
  };

  const portablePack = IS_STANDALONE ? getPortablePackInfo() : null;

  useEffect(() => {
    setQueryInput(activeName && !looksLikeSmiles(activeName) ? activeName : activeSmiles);
  }, [activeName, activeSmiles]);

  useEffect(() => {
    let cancelled = false;
    const projFilter = typeof activeProjectId === "number" ? activeProjectId : null;
    void mollabApi
      .listCompounds(projFilter, "")
      .then((rows) => {
        if (!cancelled) setSavedCompounds(rows.slice(0, 6));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  useEffect(() => {
    let cancelled = false;
    const tasks = [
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
            mollabApi.getEpaCtxStatus().then((st) => {
              if (!cancelled) setEpaCtxStatus(st);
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
    <div className="space-y-5 text-xs">
      {/* 1. Quiet Dark Molecule Launchpad (single emerald primary CTA) */}
      <div className="bg-[#0f1523] border border-slate-800/80 rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-100 flex flex-wrap items-center gap-2">
              <FlaskConical className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>MolLab</span>
              <span className="text-slate-500 font-normal text-sm">&middot; Molecule Learning Center</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Explore how crop-protection actives and medicines behave—from leaf uptake and EPA safety to 3D target binding and lead design.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium transition shrink-0"
            >
              <PlayCircle className="w-3.5 h-3.5 text-slate-400" />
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
                  : "Search name, IUPAC, CID, SMILES, or paste a structure image..."
              }
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 focus:border-slate-600 focus:outline-none text-slate-100 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={resolving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 transition"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {resolving ? "Resolving..." : "Profile & Safety"}
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleLaunchMolecule(isAgro ? "pbpk_translation" : "pbpk")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium disabled:opacity-50 transition"
          >
            {isAgro ? <Sprout className="w-3.5 h-3.5 text-slate-400" /> : <Activity className="w-3.5 h-3.5 text-slate-400" />}
            {isAgro ? "Translate In Planta" : "Human PBPK"}
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleLaunchMolecule("docking")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium disabled:opacity-50 transition"
          >
            <Box className="w-3.5 h-3.5 text-slate-400" />
            3D Dock
          </button>
        </form>

        {launchErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {launchErr}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-0.5">Starters:</span>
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
                className={`px-2.5 py-1 rounded-md border transition ${
                  isActive
                    ? "bg-slate-800 border-slate-600 text-white font-medium"
                    : "bg-slate-950/60 hover:bg-slate-800/80 border-slate-800/80 text-slate-300"
                }`}
              >
                {item.name}
              </button>
            );
          })}
          <span className="h-3.5 w-px bg-slate-800 mx-1" aria-hidden="true" />
          {onOpenStarterDeck && (
            <button
              type="button"
              onClick={onOpenStarterDeck}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white font-medium transition"
            >
              <Layers className="w-3 h-3 text-slate-400" />
              Browse Deck
            </button>
          )}
          {onSurpriseMe && (
            <button
              type="button"
              onClick={onSurpriseMe}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white font-medium transition"
            >
              <Dices className="w-3 h-3 text-slate-400" />
              Surprise Me
            </button>
          )}
          {!IS_STANDALONE && onOpenPublicHarvest && (
            <button
              type="button"
              onClick={onOpenPublicHarvest}
              className="px-2.5 py-1 rounded-md border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white font-medium transition"
            >
              + Harvest New
            </button>
          )}
        </div>
      </div>

      {/* 2. Consolidated 4-Card Launcher (By Role | By Workflow) with working deep-links */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Quick Launch ({isAgro ? "Agro / Crop Lens" : "Pharma / MedChem Lens"})
            </span>
            <div className="inline-flex rounded-md bg-slate-950/70 border border-slate-800 p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setCardMode("role")}
                className={`px-2 py-0.5 rounded font-medium transition ${
                  cardMode === "role" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                By Role
              </button>
              <button
                type="button"
                onClick={() => setCardMode("workflow")}
                className={`px-2 py-0.5 rounded font-medium transition ${
                  cardMode === "workflow" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                By Workflow
              </button>
            </div>
          </div>
          <span className="text-[10.5px] text-slate-500 hidden sm:inline">
            Direct deep-links to exact sub-tabs
          </span>
        </div>

        {cardMode === "role" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 space-y-2.5 transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Bench / Synthetic</span>
                <Beaker className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {isAgro
                  ? "Bioisosteres, BRICS synthesis CoG, spray-tank formulation & safener combos."
                  : "Bioisosteres, BRICS/AI routes, ICH M7 checks, salt/BCS & Bliss synergy."}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => jump({ type: "leadlab", tab: "retro" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-200 font-medium">
                  Lead Lab &amp; Retro
                </button>
                <button type="button" onClick={() => jump({ type: "bench", tab: "plate_potency", plateSubMode: "synergy" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  Bench &amp; Synergy
                </button>
                <button type="button" onClick={() => jump({ type: "route", hash: "#/mollab/reactions" })} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  <Zap className="w-2.5 h-2.5 text-slate-400" /> Reactions
                </button>
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 space-y-2.5 transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Analytical Chemist</span>
                <Waves className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                IR/xTB vibrations, ESI adducts, ¹H/¹³C NMR, HPLC/mzML &amp; calibration LOD/LOQ.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => jump({ type: "route", hash: "#/mollab/spectra" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-200 font-medium">
                  IR / MS / NMR
                </button>
                <button type="button" onClick={() => jump({ type: "route", hash: "#/mollab/physorg" })} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  <Orbit className="w-2.5 h-2.5 text-slate-400" /> 3D Orbitals
                </button>
                <button type="button" onClick={() => jump({ type: "bench", tab: "calibration" })} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  <Scale className="w-2.5 h-2.5 text-slate-400" /> Calibration
                </button>
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 space-y-2.5 transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Computational / CADD</span>
                <Brain className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                32 PDB targets, Boltz-2 selectivity pairs, OpenMM MD, R-Group SAR &amp; DMTA Parity.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => jump({ type: "docking", mode: "cofolding" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-200 font-medium">
                  Dock &amp; Co-Fold
                </button>
                <button type="button" onClick={() => jump({ type: "compare", lens: "rgroup" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  R-Group SAR
                </button>
                <button type="button" onClick={() => jump({ type: "qsar", subTab: "parity" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  QSAR &amp; Parity
                </button>
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 space-y-2.5 transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Env / Regulatory</span>
                <Tractor className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {isAgro
                  ? "EPA CompTox/ECOTOX, EU/US/Brazil verdicts, PMT/TFA & GIS field trials."
                  : "EPA CompTox, EMA 2024 ERA, OECD 308 fate & human PopPK safety."}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => jump({ type: "profiler_tab", tab: "safety", safetySubTab: "comptox" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-200 font-medium">
                  EPA CompTox
                </button>
                <button type="button" onClick={() => jump({ type: "profiler_tab", tab: "fate_reg" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  {isAgro ? "Env Fate & Reg" : "EMA ERA & Fate"}
                </button>
                <button type="button" onClick={() => jump({ type: "pbpk", mode: isAgro ? "field" : "pharma_translation" })} className="px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10.5px] text-slate-300">
                  {isAgro ? "Field Lab & GIS" : "Clinical PBPK"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">1 · Discover</span>
                  <Radar className="w-4 h-4 text-slate-500" />
                </div>
                <h2 className="text-xs font-semibold text-slate-100">Find Candidates</h2>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Search papers &amp; patents or screen novel analogs against target chemistry.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!IS_STANDALONE && (
                  <button type="button" onClick={() => onNavigateHash("#/mollab/literature")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                    <BookOpen className="w-3 h-3 text-slate-400" /> Literature
                  </button>
                )}
                <button type="button" onClick={() => onNavigateHash("#/mollab/discovery")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                  Hit Discovery <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">2 · Profile</span>
                  <FlaskConical className="w-4 h-4 text-slate-500" />
                </div>
                <h2 className="text-xs font-semibold text-slate-100">Safety, 3D &amp; Translation</h2>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Check alerts, EPA CompTox &amp; ECOTOX, dock into 3D pockets, and model uptake.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onNavigateHash("#/mollab/profiler")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                  Profiler <ArrowRight className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => onNavigateHash("#/mollab/docking")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                  <Box className="w-3 h-3 text-slate-400" /> Docking
                </button>
                <button type="button" onClick={() => onNavigateHash("#/mollab/pbpk")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                  <Activity className="w-3 h-3 text-slate-400" /> PBPK
                </button>
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">3 · Optimize</span>
                  <Sparkles className="w-4 h-4 text-slate-500" />
                </div>
                <h2 className="text-xs font-semibold text-slate-100">Compare &amp; Evolve Leads</h2>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Benchmark analogs, inspect MMP cliffs, and evolve safer designs.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onNavigateHash("#/mollab/compare")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                  <GitCompare className="w-3 h-3 text-slate-400" /> Analog Matrix
                </button>
                {!IS_STANDALONE && (
                  <button type="button" onClick={() => onNavigateHash("#/mollab/qsar")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                    <Brain className="w-3 h-3 text-slate-400" /> QSAR
                  </button>
                )}
                {!IS_STANDALONE && (
                  <button type="button" onClick={() => onNavigateHash("#/mollab/leadlab")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                    Lead Lab <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="bg-[#0f1523] border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">4 · Learn &amp; Workspace</span>
                  <GraduationCap className="w-4 h-4 text-slate-500" />
                </div>
                <h2 className="text-xs font-semibold text-slate-100">Labs, Data &amp; Copilot</h2>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Guided labs, datasets &amp; QSAR models, or ask the Discovery Agent.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onNavigateHash("#/mollab/learn")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[10.5px] font-medium">
                  Learn <ArrowRight className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => onNavigateHash("#/mollab/library")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                  <Database className="w-3 h-3 text-slate-400" /> Library
                </button>
                {!IS_STANDALONE && (
                  <button type="button" onClick={() => onNavigateHash("#/mollab/notebook")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                    Notebook
                  </button>
                )}
                {!IS_STANDALONE && (
                  <button type="button" onClick={() => onNavigateHash("#/mollab/agent")} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10.5px]">
                    <Bot className="w-3 h-3 text-slate-400" /> Agent
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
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
                    className="text-left bg-[#0f1523] hover:bg-slate-800/60 border border-slate-800/80 hover:border-slate-700 rounded-xl p-3 flex items-center gap-3 transition"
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
            <div className="text-slate-400 py-6 text-center bg-[#0f1523] rounded-xl border border-slate-800/80">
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
                  className="text-left px-3.5 py-3 rounded-xl bg-[#0f1523] hover:bg-slate-800/60 border border-slate-800/80 hover:border-slate-700 flex items-center justify-between gap-2 transition"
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
            <div className="text-slate-400 py-6 text-center bg-[#0f1523] rounded-xl border border-slate-800/80">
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
                  className="text-left px-3.5 py-3 rounded-xl bg-[#0f1523] hover:bg-slate-800/60 border border-slate-800/80 hover:border-slate-700 flex items-center justify-between gap-2 transition"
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
            <div className="text-slate-400 py-6 text-center bg-[#0f1523] rounded-xl border border-slate-800/80">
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
              {epaCtxStatus && (
                <>
                  <span className="text-slate-700">&middot;</span>
                  <span>
                    EPA CTX:{" "}
                    <span className="text-slate-300">
                      {epaCtxStatus.configured ? "Ready" : "Key unset"} &middot;{" "}
                      {epaCtxStatus.ecotox_smiles_linked.toLocaleString()} ECOTOX linked
                    </span>
                  </span>
                </>
              )}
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
