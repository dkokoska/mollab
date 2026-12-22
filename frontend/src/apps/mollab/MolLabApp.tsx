import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Bookmark, Bot, Check, ChevronDown, Cpu, Dices, Download, FileText, FolderOpen, FolderPlus, GitCompare, Globe, Layers, Loader2, PenTool, Pencil, Printer, RotateCcw, ScanLine, Search, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import type { AppShellProps } from "../../core/types";
import {
  DOMAIN_PROFILES,
  EXAMPLE_AGRO_ACTIVES,
  EXAMPLE_DRUGS,
  IS_STANDALONE,
  downloadWorkspaceSnapshot,
  fetchDossierPackHtml,
  getCompoundSynonyms,
  getPortablePackInfo,
  importWorkspaceSnapshot,
  mollabApi,
  restorePortablePack,
  startCleanPortableWorkspace,
} from "./api";
import type {
  CompoundRecord,
  DmtaStatus,
  Doc2MolExtractResponse,
  DomainProfileId,
  EngineStatusResponse,
  LiteratureDossierResponse,
  ProjectRecord,
  WorkingSetItem,
} from "./types";
import { CommandPaletteModal, type CommandDeepLink } from "./components/CommandPaletteModal";
import { useActiveComputeJobs } from "./computeTracker";
import { formatElapsed } from "./useElapsedSeconds";
import { LiveWalkthroughPlayer, type WalkthroughStepSpec } from "./components/LiveWalkthroughPlayer";
import { MiniAgentDrawer } from "./components/MiniAgentDrawer";
import { NotebookCaptureProvider, useNotebookCapture } from "./components/NotebookCaptureContext";
import { VideoPipProvider } from "./components/VideoPipContext";
import { StarterDeckModal } from "./components/StarterDeckModal";
import { StructureOcrModal } from "./components/StructureOcrModal";
import { looksLikeSmiles, type FateSubTab, type SafetySubTab, type StoryLensId } from "./pages/profiler/shared";

const ComparePage = lazy(() => import("./pages/ComparePage").then((m) => ({ default: m.ComparePage })));
const DiscoveryPage = lazy(() => import("./pages/DiscoveryPage").then((m) => ({ default: m.DiscoveryPage })));
const DockingPage = lazy(() => import("./pages/DockingPage").then((m) => ({ default: m.DockingPage })));
const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const LeadLabPage = lazy(() => import("./pages/LeadLabPage").then((m) => ({ default: m.LeadLabPage })));
const LearnPage = lazy(() => import("./pages/LearnPage").then((m) => ({ default: m.LearnPage })));
const LibraryPage = lazy(() => import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage })));
const LiteraturePage = lazy(() => import("./pages/LiteraturePage").then((m) => ({ default: m.LiteraturePage })));
const NotebookPage = lazy(() => import("./pages/NotebookPage").then((m) => ({ default: m.NotebookPage })));
const PbpkPage = lazy(() => import("./pages/PbpkPage").then((m) => ({ default: m.PbpkPage })));
const PhysOrgPage = lazy(() => import("./pages/PhysOrgPage").then((m) => ({ default: m.PhysOrgPage })));
const ProfilerPage = lazy(() => import("./pages/ProfilerPage").then((m) => ({ default: m.ProfilerPage })));
const QsarPage = lazy(() => import("./pages/QsarPage").then((m) => ({ default: m.QsarPage })));
const ReactionsPage = lazy(() => import("./pages/ReactionsPage").then((m) => ({ default: m.ReactionsPage })));
const SpectraPage = lazy(() => import("./pages/SpectraPage").then((m) => ({ default: m.SpectraPage })));
const AgentPage = lazy(() => import("./pages/AgentPage").then((m) => ({ default: m.AgentPage })));
const BenchPage = lazy(() => import("./pages/BenchPage").then((m) => ({ default: m.BenchPage })));

const COMPOUND_TABS = new Set([
  "mollab_spectra",
  "mollab_physorg",
  "mollab_reactions",
  "mollab_bench",
  "mollab_profiler",
  "mollab_docking",
  "mollab_pbpk",
  "mollab_compare",
  "mollab_leadlab",
  "mollab_agent",
]);

const TOP_PILL_BASE =
  "inline-flex items-center gap-1 h-8 px-2 rounded-lg border text-[11px] font-medium leading-none transition whitespace-nowrap";
const TOP_PILL_IDLE =
  "bg-slate-900/90 hover:bg-slate-800/90 border-slate-700/80 hover:border-slate-600 text-slate-200 hover:text-white";
const TOP_PILL_ACTIVE = "bg-slate-800 border-cyan-500/55 text-white";
const TOP_CONTEXT_IDLE =
  "bg-transparent hover:bg-slate-800/75 border-transparent hover:border-slate-700/70 text-slate-300 hover:text-white";

const LENS_DESCRIPTIONS: Record<DomainProfileId, string> = {
  agro_herbicide: "Weed control · Plant cuticle/phloem uptake, bee & soil fate",
  agro_fungicide: "Fungal control · Foliar/xylem delivery, aquatic & soil fate",
  agro_insecticide: "Pest control · Pollinator/bee safety, aquatic & neuro cut-offs",
  pharma: "Human medicine · Oral Lipinski rules, BBB & liver/heart PBPK",
  pharma_cns: "CNS / BBB · Pfizer CNS MPO, low P-gp efflux & AChE/MAO-B docking",
  pharma_oncology: "Oncology / bRo5 · Kinase/HDAC/PARP space & clinical mutant resistance",
};

const WORKSPACE_SECTION_LABELS: Record<string, string> = {
  mollab_home: "Workspace Home",
  mollab_learn: "Learning Center",
  mollab_literature: "Literature & Patents",
  mollab_discovery: "Wide-Net Hit Discovery",
  mollab_qsar: "QSAR & ML Models",
  mollab_library: "Library & Datasets",
  mollab_notebook: "Lab Notebook",
};

const WORKSPACE_STORAGE_KEY = "mollab_workspace_v1";

interface PersistedWorkspaceState {
  activeSmiles?: string;
  activeName?: string;
  domainProfile?: DomainProfileId;
  domainProfileExplicit?: boolean;
  activeProjectId?: number | "";
  recentCompounds?: { name: string; smiles: string }[];
  workingSet?: WorkingSetItem[];
}

function loadWorkspaceState(): PersistedWorkspaceState {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const TopBarExportMenu: React.FC<{
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  menuRef: React.RefObject<HTMLDivElement>;
  showSaveNote: boolean;
  dossierBusy: boolean;
  activeName: string;
  onOpenDossierPack: () => void;
  isStandalone: boolean;
  onExportJson: () => void;
  onImportJson: () => void;
  onRestorePack: () => void;
  onStartClean: () => void;
}> = ({
  open,
  setOpen,
  menuRef,
  showSaveNote,
  dossierBusy,
  activeName,
  onOpenDossierPack,
  isStandalone,
  onExportJson,
  onImportJson,
  onRestorePack,
  onStartClean,
}) => {
  const capture = useNotebookCapture();
  const canSaveNote = showSaveNote && Boolean(capture);
  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        data-tour="dossier-btn"
        disabled={dossierBusy}
        onClick={() => setOpen((v) => !v)}
        title={`Save note to Lab Notebook, export Executive Dossier PDF for ${activeName}${
          isStandalone ? ", or manage local workspace JSON" : ""
        }`}
        className={`${TOP_PILL_BASE} ${open ? TOP_PILL_ACTIVE : TOP_PILL_IDLE} disabled:opacity-50`}
      >
        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span>{dossierBusy ? "Building..." : canSaveNote ? "Save / PDF" : "Dossier PDF"}</span>
        <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-1.5 z-40 space-y-0.5 text-[11px]">
          {canSaveNote && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                capture?.openCapture();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-100 flex items-start gap-2 transition"
            >
              <Bookmark className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold">Save Note to Lab Notebook</div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  Capture snapshot under your active Project
                </div>
              </div>
            </button>
          )}
          <button
            type="button"
            disabled={dossierBusy}
            onClick={() => {
              setOpen(false);
              onOpenDossierPack();
            }}
            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-100 flex items-start gap-2 transition disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold">Executive Dossier PDF</div>
              <div className="text-[10px] text-slate-400 leading-snug truncate">
                Printable HTML / PDF for {activeName}
              </div>
            </div>
          </button>

          {isStandalone && (
            <div className="pt-1.5 mt-1 border-t border-slate-800 space-y-0.5">
              <div className="px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                Portable Workspace
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onExportJson();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2 transition"
              >
                <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Export Workspace JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onImportJson();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2 transition"
              >
                <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Import Workspace JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onRestorePack();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-emerald-300 flex items-center gap-2 transition"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Restore Demo Pack</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onStartClean();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center gap-2 transition"
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Start Clean Workspace</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const CompareTrayCohortNoteButton: React.FC<{
  workingSet: WorkingSetItem[];
  onCloseTray: () => void;
}> = ({ workingSet, onCloseTray }) => {
  const capture = useNotebookCapture();
  if (!capture) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onCloseTray();
        capture.openCapture({
          title: `Cohort Snapshot (${workingSet.length} compounds)`,
          category: "lab_note",
          status: "active_hypothesis",
          tags: ["cohort", "compare-tray"],
          molecules: workingSet.map((w) => ({
            smiles: w.smiles,
            name: w.name,
            role: w.dmtaStatus || "Candidate",
          })),
          content: `## Cohort Snapshot (${workingSet.length} compounds)\n\n${workingSet
            .map(
              (w) =>
                `- **${w.name}** (\`${w.smiles}\`)${w.dmtaStatus ? ` · [${w.dmtaStatus}]` : ""}${
                  w.dmtaNote ? ` — ${w.dmtaNote}` : ""
                }`
            )
            .join("\n")}`,
        });
      }}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-200 font-semibold"
    >
      <Bookmark className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Log Cohort Note</span>
    </button>
  );
};

export const MolLabApp: React.FC<AppShellProps> = ({
  activeTab,
  hash,
  onNavigateHash,
  learningMode = true,
  onToggleLearningMode: _onToggleLearningMode,
}) => {
  const [initialWorkspace] = useState<PersistedWorkspaceState>(() => loadWorkspaceState());
  const [status, setStatus] = useState<EngineStatusResponse | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [domainProfileExplicit, setDomainProfileExplicit] = useState<boolean>(
    () => initialWorkspace.domainProfileExplicit === true
  );
  const [domainProfile, setDomainProfile] = useState<DomainProfileId>(() => {
    const dp = initialWorkspace.domainProfile;
    if (
      initialWorkspace.domainProfileExplicit === true &&
      dp &&
      DOMAIN_PROFILES.some((p) => p.id === dp)
    ) {
      return dp;
    }
    return "agro_herbicide";
  });
  const [activeSmiles, setActiveSmiles] = useState<string>(
    () => (initialWorkspace.activeSmiles || "").trim() || EXAMPLE_AGRO_ACTIVES[0].smiles
  );
  const [activeName, setActiveName] = useState<string>(
    () => (initialWorkspace.activeName || "").trim() || EXAMPLE_AGRO_ACTIVES[0].name
  );
  const [activeProjectId, setActiveProjectId] = useState<number | "">(() =>
    typeof initialWorkspace.activeProjectId === "number" ? initialWorkspace.activeProjectId : ""
  );
  const [projectSyncNonce, setProjectSyncNonce] = useState(0);
  const [recentCompounds, setRecentCompounds] = useState<{ name: string; smiles: string }[]>(() =>
    Array.isArray(initialWorkspace.recentCompounds) ? initialWorkspace.recentCompounds.slice(0, 8) : []
  );
  const [workingSet, setWorkingSet] = useState<WorkingSetItem[]>(() =>
    Array.isArray(initialWorkspace.workingSet) ? initialWorkspace.workingSet.slice(0, 30) : []
  );
  const [litExtractRes, setLitExtractRes] = useState<Doc2MolExtractResponse | null>(null);
  const [litDossierRes, setLitDossierRes] = useState<LiteratureDossierResponse | null>(null);
  const [pendingDoc2MolUrl, setPendingDoc2MolUrl] = useState<string | null>(null);
  const [pendingLiteratureHandoff, setPendingLiteratureHandoff] = useState<{
    tab: "dossier" | "deep";
    query: string;
    smiles: string;
    name: string;
    autoRun?: boolean;
    seq: number;
  } | null>(null);
  const [pendingDiscoveryHandOff, setPendingDiscoveryHandOff] = useState<{
    qsarExtractionId?: number;
    excludeExtractionId?: number;
  } | null>(null);
  const [pendingLeadLabHandoff, setPendingLeadLabHandoff] = useState<{
    smiles: string;
    name: string;
    objective: string;
    sourceLabel: string;
  } | null>(null);
  const [pendingLibrarySubView, setPendingLibrarySubView] = useState<
    "library" | "harvest" | "alerts" | "datasets" | "iuclid" | null
  >(null);
  const [pendingQsarSubTab, setPendingQsarSubTab] = useState<"studio" | "wetlab" | "parity" | null>(null);
  const [pendingQsarDoc2MolId, setPendingQsarDoc2MolId] = useState<number | null>(null);
  const [pendingQsarPastedCsv, setPendingQsarPastedCsv] = useState<{
    csv: string;
    name: string;
    seq: number;
  } | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [requestedCompareLens, setRequestedCompareLens] = useState<{ lens: "matrix" | "pareto" | "mmp" | "rgroup" | "all"; seq: number } | null>(null);
  const [requestedLeadLabTab, setRequestedLeadLabTab] = useState<{ tab: "optimizer" | "bioisosteres" | "retro"; seq: number } | null>(null);
  const { jobs: activeComputeJobs, nowMs: computeNowMs } = useActiveComputeJobs();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [starterDeckOpen, setStarterDeckOpen] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [ocrInitialFile, setOcrInitialFile] = useState<File | null>(null);
  const [ocrInitialMode, setOcrInitialMode] = useState<"draw" | "scan">("draw");
  const [quickResolveInput, setQuickResolveInput] = useState("");
  const [quickResolving, setQuickResolving] = useState(false);
  const [quickResolveErr, setQuickResolveErr] = useState<string | null>(null);
  const [requestedProfilerLens, setRequestedProfilerLens] = useState<{
    lens: StoryLensId;
    safetySubTab?: SafetySubTab;
    fateSubTab?: FateSubTab;
    seq: number;
  } | null>(null);
  const [requestedPbpkEngineMode, setRequestedPbpkEngineMode] = useState<{
    mode: "plant" | "translation" | "field" | "human" | "pharma_translation" | "pharma_pop";
    seq: number;
  } | null>(null);
  const [requestedBenchTab, setRequestedBenchTab] = useState<{
    tab:
      | "titration"
      | "calibration"
      | "kinetics"
      | "recipes"
      | "formulation"
      | "adme"
      | "plate_potency"
      | "env_fate";
    plateSubMode?: "plate_qc" | "paired_dr" | "enzymology" | "dsf" | "synergy";
    recipeMode?: "stock" | "stoich";
    stoichHandoff?: import("./types").StoichiometryHandoff;
    seq: number;
  } | null>(null);
  const [requestedSpectraSubTab, setRequestedSpectraSubTab] = useState<{
    tab: "ir" | "ms" | "nmr" | "lcms" | "instrument" | "mystery";
    seq: number;
  } | null>(null);
  const [requestedPbpkOverrides, setRequestedPbpkOverrides] = useState<{
    cl_int_ul_min_mg?: number;
    fup?: number;
    fa?: number;
    sourceLabel?: string;
    seq: number;
  } | null>(null);
  const litDossierSeqRef = useRef(0);
  const activeNameRef = useRef(activeName);
  activeNameRef.current = activeName;
  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const seedsMenuRef = useRef<HTMLDivElement | null>(null);
  const workingMenuRef = useRef<HTMLDivElement | null>(null);
  const lensMenuRef = useRef<HTMLDivElement | null>(null);
  const [seedsMenuOpen, setSeedsMenuOpen] = useState(false);
  const [workingMenuOpen, setWorkingMenuOpen] = useState(false);
  const [lensMenuOpen, setLensMenuOpen] = useState(false);
  const [workingBusy, setWorkingBusy] = useState<string | null>(null);
  const [workingNotice, setWorkingNotice] = useState<string | null>(null);
  const [portableNotice, setPortableNotice] = useState<string>("");
  const [dossierBusy, setDossierBusy] = useState(false);
  const [dossierHtml, setDossierHtml] = useState<string | null>(null);
  const [dossierErr, setDossierErr] = useState<string | null>(null);
  const dossierIframeRef = useRef<HTMLIFrameElement>(null);
  const synonymsCacheRef = useRef<Record<string, string[]>>({});
  const [activeSynonyms, setActiveSynonyms] = useState<string[]>([]);
  const [synonymsLoading, setSynonymsLoading] = useState(false);
  const [savedMenuCompounds, setSavedMenuCompounds] = useState<CompoundRecord[]>([]);

  useEffect(() => {
    if (!seedsMenuOpen) return;
    let cancelled = false;
    void mollabApi
      .listCompounds(typeof activeProjectId === "number" ? activeProjectId : null)
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) {
          setSavedMenuCompounds(rows.slice(0, 12));
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [seedsMenuOpen, activeProjectId]);

  useEffect(() => {
    if (!seedsMenuOpen || !activeSmiles.trim()) return;
    const cached = synonymsCacheRef.current[activeSmiles];
    if (cached) {
      setActiveSynonyms(cached);
      return;
    }
    let cancelled = false;
    setSynonymsLoading(true);
    void getCompoundSynonyms(activeSmiles, activeName)
      .then((res) => {
        const list = Array.isArray(res.synonyms) ? res.synonyms : [];
        synonymsCacheRef.current[activeSmiles] = list;
        if (!cancelled) setActiveSynonyms(list);
      })
      .catch(() => {
        if (!cancelled) setActiveSynonyms([]);
      })
      .finally(() => {
        if (!cancelled) setSynonymsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seedsMenuOpen, activeSmiles, activeName]);

  const handleOpenDossierPack = async () => {
    setDossierBusy(true);
    setDossierErr(null);
    try {
      const htmlStr = await fetchDossierPackHtml(activeProjectId);
      setDossierHtml(htmlStr);
    } catch (e) {
      setDossierErr(e instanceof Error ? e.message : "Failed to generate Dossier PDF");
    } finally {
      setDossierBusy(false);
    }
  };

  const handleDownloadDossierHtml = () => {
    if (!dossierHtml) return;
    const blob = new Blob([dossierHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mollab-project-dossier-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const [editingActiveName, setEditingActiveName] = useState(false);
  const [activeNameDraft, setActiveNameDraft] = useState("");
  const [pendingDockingMode, setPendingDockingMode] = useState<"batch" | "kinome" | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectBusy, setNewProjectBusy] = useState(false);
  const newProjectRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      !seedsMenuOpen &&
      !workingMenuOpen &&
      !lensMenuOpen &&
      !newProjectOpen &&
      !projectMenuOpen &&
      !exportMenuOpen
    ) {
      return;
    }
    const onDocClick = (e: MouseEvent) => {
      if (seedsMenuOpen && seedsMenuRef.current && !seedsMenuRef.current.contains(e.target as Node)) {
        setSeedsMenuOpen(false);
      }
      if (workingMenuOpen && workingMenuRef.current && !workingMenuRef.current.contains(e.target as Node)) {
        setWorkingMenuOpen(false);
      }
      if (
        (newProjectOpen || projectMenuOpen) &&
        newProjectRef.current &&
        !newProjectRef.current.contains(e.target as Node)
      ) {
        setNewProjectOpen(false);
        setProjectMenuOpen(false);
      }
      if (lensMenuOpen && lensMenuRef.current && !lensMenuRef.current.contains(e.target as Node)) {
        setLensMenuOpen(false);
      }
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSeedsMenuOpen(false);
        setWorkingMenuOpen(false);
        setLensMenuOpen(false);
        setNewProjectOpen(false);
        setProjectMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [seedsMenuOpen, workingMenuOpen, lensMenuOpen, newProjectOpen, projectMenuOpen, exportMenuOpen]);
  const portablePack = IS_STANDALONE ? getPortablePackInfo() : null;
  const [compareSeeds, setCompareSeeds] = useState<{ name: string; smiles: string }[]>(() => {
    if (IS_STANDALONE) {
      const picks = getPortablePackInfo().quickPicks;
      if (picks.length > 0) {
        return picks.slice(0, 5).map((p) => ({ name: p.name, smiles: p.smiles }));
      }
    }
    return domainProfile.startsWith("agro_")
      ? [
          { name: EXAMPLE_AGRO_ACTIVES[0].name, smiles: EXAMPLE_AGRO_ACTIVES[0].smiles },
          { name: EXAMPLE_AGRO_ACTIVES[1].name, smiles: EXAMPLE_AGRO_ACTIVES[1].smiles },
          { name: EXAMPLE_AGRO_ACTIVES[2].name, smiles: EXAMPLE_AGRO_ACTIVES[2].smiles },
        ]
      : [
          { name: "Caffeine", smiles: EXAMPLE_DRUGS[0].smiles },
          { name: "Ibuprofen", smiles: EXAMPLE_DRUGS[1].smiles },
          { name: "Metoprolol", smiles: EXAMPLE_DRUGS[2].smiles },
        ];
  });
  const [pbpkOverlaySeeds, setPbpkOverlaySeeds] = useState<{ name: string; smiles: string }[]>([]);
  const [pendingAgentPrompt, setPendingAgentPrompt] = useState<string | null>(null);
  const [miniAgentOpen, setMiniAgentOpen] = useState(false);
  const [miniAgentPendingPrompt, setMiniAgentPendingPrompt] = useState<string | null>(null);

  const refreshProjects = useCallback(async () => {
    try {
      const list = await mollabApi.listProjects();
      setProjects(list);
      setActiveProjectId((prev) => {
        if (typeof prev === "number" && list.some((p) => p.id === prev)) {
          return prev;
        }
        return list[0]?.id ?? "";
      });
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    mollabApi
      .getStatus()
      .then(setStatus)
      .catch(() => {
        // non-fatal
      });
    void refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        WORKSPACE_STORAGE_KEY,
        JSON.stringify({
          activeSmiles,
          activeName,
          domainProfile,
          domainProfileExplicit,
          activeProjectId,
          recentCompounds,
          workingSet,
        })
      );
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }, [activeSmiles, activeName, domainProfile, domainProfileExplicit, activeProjectId, recentCompounds, workingSet]);

  useEffect(() => {
    setLitDossierRes(null);
    const clean = activeSmiles.trim();
    if (!clean) return;
    const seq = ++litDossierSeqRef.current;
    mollabApi
      .getLatestLiteratureDossier(clean, activeNameRef.current)
      .then((res) => {
        if (seq === litDossierSeqRef.current) {
          setLitDossierRes(res);
        }
      })
      .catch(() => {
        // non-fatal
      });
  }, [activeSmiles]);

  const handleSelectDomainProfile = useCallback((next: DomainProfileId) => {
    setDomainProfile(next);
    setDomainProfileExplicit(true);
  }, []);

  const resolveDisplayName = useCallback(
    (smiles: string, candidate?: string | null): string => {
      const cleanSmi = (smiles || "").trim();
      const cand = (candidate || "").trim();
      const looksRaw =
        !cand ||
        cand === cleanSmi ||
        (cleanSmi.length >= 12 && cand.startsWith(cleanSmi.slice(0, 12)));
      if (!looksRaw) return cand;

      const allKnown = [
        ...(portablePack?.quickPicks ?? []),
        ...EXAMPLE_AGRO_ACTIVES,
        ...EXAMPLE_DRUGS,
        ...recentCompounds,
      ];
      const match = allKnown.find(
        (x) =>
          x.smiles.trim() === cleanSmi &&
          x.name.trim() &&
          x.name.trim() !== cleanSmi &&
          !x.name.startsWith(cleanSmi.slice(0, 12))
      );
      return match?.name.trim() || cand || cleanSmi.slice(0, 24);
    },
    [portablePack, recentCompounds]
  );

  const pushRecent = useCallback((smiles: string, name: string) => {
    setRecentCompounds((prev) => {
      const filtered = prev.filter((item) => item.smiles !== smiles);
      return [{ name: name || smiles.slice(0, 18), smiles }, ...filtered].slice(0, 8);
    });
  }, []);

  const updateActiveCompound = useCallback(
    (smiles: string, candidateName?: string | null) => {
      const displayName = resolveDisplayName(smiles, candidateName);
      setActiveSmiles(smiles);
      setActiveName(displayName);
      setEditingActiveName(false);
      pushRecent(smiles, displayName);
    },
    [pushRecent, resolveDisplayName]
  );

  const handleSelectCompound = (
    smiles: string,
    name: string,
    targetTab:
      | "profiler"
      | "pbpk"
      | "pbpk_translation"
      | "pbpk_field"
      | "docking"
      | "docking_kinome"
      | "leadlab"
      | "agent"
      | "spectra"
      | "physorg"
      | "reactions"
      | "bench" = "profiler"
  ) => {
    updateActiveCompound(smiles, name);
    if (targetTab === "pbpk_translation") {
      setRequestedPbpkEngineMode((prev) => ({
        mode: "translation",
        seq: (prev?.seq ?? 0) + 1,
      }));
      onNavigateHash("#/mollab/pbpk");
    } else if (targetTab === "pbpk_field") {
      setRequestedPbpkEngineMode((prev) => ({
        mode: "field",
        seq: (prev?.seq ?? 0) + 1,
      }));
      onNavigateHash("#/mollab/pbpk");
    } else if (targetTab === "pbpk") {
      onNavigateHash("#/mollab/pbpk");
    } else if (targetTab === "docking_kinome") {
      setPendingDockingMode("kinome");
      onNavigateHash("#/mollab/docking");
    } else if (targetTab === "docking") {
      onNavigateHash("#/mollab/docking");
    } else if (targetTab === "leadlab") {
      onNavigateHash("#/mollab/leadlab");
    } else if (targetTab === "agent") {
      onNavigateHash("#/mollab/agent");
    } else if (targetTab === "spectra") {
      onNavigateHash("#/mollab/spectra");
    } else if (targetTab === "physorg") {
      onNavigateHash("#/mollab/physorg");
    } else if (targetTab === "reactions") {
      onNavigateHash("#/mollab/reactions");
    } else if (targetTab === "bench") {
      onNavigateHash("#/mollab/bench");
    } else {
      onNavigateHash("#/mollab/profiler");
    }
  };

  const addToWorkingSet = useCallback((items: { name: string; smiles: string }[]) => {
    if (!items.length) return;
    setWorkingSet((prev) => {
      const next = [...prev];
      const seen = new Set(prev.map((x) => x.smiles));
      for (const item of items) {
        const s = (item.smiles || "").trim();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        next.push({ name: item.name || s.slice(0, 18), smiles: s });
      }
      return next.slice(0, 30);
    });
  }, []);

  const handleAddToCompare = (smiles: string, name: string) => {
    setCompareSeeds((prev) => {
      if (prev.some((c) => c.smiles === smiles)) return prev;
      return [...prev, { name, smiles }];
    });
    addToWorkingSet([{ name, smiles }]);
  };

  const updateWorkingSetMeta = useCallback(
    (smiles: string, patch: { dmtaStatus?: DmtaStatus | ""; dmtaNote?: string }) => {
      setWorkingSet((prev) =>
        prev.map((item) => {
          if (item.smiles !== smiles) return item;
          const next: WorkingSetItem = { ...item };
          if (patch.dmtaStatus !== undefined) {
            if (patch.dmtaStatus) {
              next.dmtaStatus = patch.dmtaStatus;
            } else {
              delete next.dmtaStatus;
            }
          }
          if (patch.dmtaNote !== undefined) {
            next.dmtaNote = patch.dmtaNote;
          }
          return next;
        })
      );
    },
    []
  );

  const handleSaveWorkingSetToProject = async () => {
    if (workingSet.length === 0) return;
    setWorkingBusy("save");
    setWorkingNotice(null);
    let savedCount = 0;
    const dmtaLabelMap: Record<DmtaStatus, string> = {
      lead: "Lead",
      followup: "Follow-up",
      synthesize: "Synthesize",
      dropped: "Dropped",
    };
    try {
      for (const item of workingSet) {
        try {
          const statusTag = item.dmtaStatus ? `DMTA:${item.dmtaStatus}` : null;
          const statusPrefix = item.dmtaStatus ? `[DMTA: ${dmtaLabelMap[item.dmtaStatus]}] ` : "";
          const formattedNotes = `${statusPrefix}${(item.dmtaNote || "").trim()}`.trim();
          await mollabApi.saveCompound({
            project_id: activeProjectId === "" ? null : Number(activeProjectId),
            name: item.name,
            smiles: item.smiles,
            notes: formattedNotes || undefined,
            tags: statusTag ? [statusTag] : undefined,
            include_admet: false,
          });
          savedCount += 1;
        } catch {
          // skip duplicate or invalid row
        }
      }
      await refreshProjects();
      setWorkingNotice(`Saved ${savedCount}/${workingSet.length} compounds (with DMTA rationale) to project.`);
    } finally {
      setWorkingBusy(null);
    }
  };

  const handleDownloadWorkingPack = async (
    packType: "synthesis" | "cadd_physics" | "regulatory"
  ) => {
    if (workingSet.length === 0) return;
    setWorkingBusy(packType);
    setWorkingNotice(null);
    try {
      await mollabApi.downloadDownstreamPack({
        pack_type: packType,
        compounds: workingSet,
        domain_profile: domainProfile,
        pdb_id:
          domainProfile === "pharma_cns"
            ? "4EY7"
            : domainProfile === "pharma_oncology"
            ? "1IEP"
            : domainProfile === "pharma"
            ? "3LN1"
            : "6J63",
      });
      setWorkingNotice(`Downloaded ${packType} ZIP bundle (${workingSet.length} compounds).`);
    } catch (e) {
      setWorkingNotice(e instanceof Error ? e.message : "Export failed");
    } finally {
      setWorkingBusy(null);
    }
  };

  const handleOpenPbpkOverlay = (compounds: { name: string; smiles: string }[]) => {
    setPbpkOverlaySeeds(compounds.slice(0, 5));
    onNavigateHash("#/mollab/pbpk");
  };

  const handleOpenAgentPrompt = (prompt: string, smiles?: string, name?: string) => {
    if (smiles) {
      setActiveSmiles(smiles);
      setActiveName(name || smiles.slice(0, 20));
      pushRecent(smiles, name || smiles.slice(0, 20));
    }
    if (activeTab === "mollab_agent") {
      setPendingAgentPrompt(prompt);
      return;
    }
    setMiniAgentPendingPrompt(prompt);
    setMiniAgentOpen(true);
  };

  const handleOpenInLiterature = (
    smiles: string,
    name: string,
    targetTab: "dossier" | "deep" = "dossier"
  ) => {
    const cleanName = (name || "").trim();
    const cleanSmiles = (smiles || "").trim();
    updateActiveCompound(cleanSmiles, cleanName || cleanSmiles.slice(0, 20));
    const query =
      targetTab === "dossier"
        ? cleanName || cleanSmiles
        : domainProfile.startsWith("agro_")
        ? `${cleanName || cleanSmiles} herbicide/agrochemical mode of action, plant phloem/xylem SAR, environmental fate, and patent landscape`
        : `${cleanName || cleanSmiles} SAR, selectivity liabilities, CYP metabolism, and competitive patent landscape`;
    setPendingLiteratureHandoff({
      tab: targetTab,
      query,
      smiles: cleanSmiles,
      name: cleanName || cleanSmiles,
      autoRun: targetTab === "dossier",
      seq: Date.now(),
    });
    onNavigateHash("#/mollab/literature");
  };

  const learnSubTab: "connection" | "capabilities" | "cases" | "pathways" | "labs" | "playground" | "atlas" = (() => {
    const qIdx = (hash || "").indexOf("?");
    if (qIdx >= 0) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const t = params.get("tab");
      if (t === "overview") return "capabilities";
      if (t === "connection" || t === "capabilities" || t === "cases" || t === "pathways" || t === "playground" || t === "atlas" || t === "labs") return t;
    }
    return "connection";
  })();

  const isCompoundWorkbench = COMPOUND_TABS.has(activeTab);
  const isDoc2MolHash = (hash || "").toLowerCase().includes("/doc2mol");

  const handleWalkthroughStep = useCallback(
    (step: WalkthroughStepSpec) => {
      if (step.ensureSeed) {
        const seed = EXAMPLE_AGRO_ACTIVES[1] ?? EXAMPLE_AGRO_ACTIVES[0];
        if (seed) {
          updateActiveCompound(seed.smiles, seed.name);
        }
        setDomainProfile("agro_herbicide");
        setDomainProfileExplicit(true);
      }
      if (step.librarySubView) {
        if (step.librarySubView === "qsar") {
          setPendingQsarSubTab("studio");
          onNavigateHash("#/mollab/qsar");
          return;
        }
        if (step.librarySubView === "assays") {
          setPendingQsarSubTab("wetlab");
          onNavigateHash("#/mollab/qsar");
          return;
        }
        setPendingLibrarySubView(step.librarySubView);
      }
      if (step.pbpkEngineMode) {
        setRequestedPbpkEngineMode((prev) => ({
          mode: step.pbpkEngineMode!,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
      if (step.profilerLens) {
        setRequestedProfilerLens({
          lens: step.profilerLens.lens,
          safetySubTab: step.profilerLens.safetySubTab,
          fateSubTab: step.profilerLens.fateSubTab,
          seq: Date.now() + Math.random(),
        });
      }
      onNavigateHash(step.hash);
    },
    [onNavigateHash, updateActiveCompound]
  );

  return (
    <VideoPipProvider>
    <NotebookCaptureProvider
      projects={projects}
      activeProjectId={activeProjectId}
      activeSmiles={activeSmiles}
      activeName={activeName}
      activeTab={activeTab}
      onChangeProjectId={setActiveProjectId}
      onRefreshProjects={refreshProjects}
      onOpenNotebook={() => onNavigateHash("#/mollab/notebook")}
    >
    <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-5">
      {/* Single-Line Workspace Bar: Context-Aware Left Slot, Campaign Controls on Right */}
      <div
        data-tour="global-header"
        className={`rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border ${
          isCompoundWorkbench
            ? "bg-gradient-to-r from-emerald-950/50 via-[#101c33] to-cyan-950/40 border-emerald-500/35 shadow-sm"
            : "bg-[#0d1424] border-slate-800"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {!isCompoundWorkbench ? (
            <div className="inline-flex items-center gap-2 px-1 py-0.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
              <span className="text-[13px] font-semibold text-slate-100 tracking-tight">
                {WORKSPACE_SECTION_LABELS[activeTab] || "MolLab Workbench"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOcrInitialFile(null);
                  setOcrInitialMode("draw");
                  setOcrModalOpen(true);
                }}
                title={
                  IS_STANDALONE
                    ? "Draw a 2D chemical structure offline with OpenChemLib"
                    : "Draw a 2D chemical structure or paste/upload a structure image into SMILES"
                }
                className={`${TOP_PILL_BASE} ${TOP_CONTEXT_IDLE} ml-1`}
              >
                <PenTool className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{IS_STANDALONE ? "Draw" : "Draw / Scan"}</span>
              </button>
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
              {editingActiveName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = activeNameDraft.trim();
                    if (trimmed) {
                      setActiveName(trimmed);
                      pushRecent(activeSmiles, trimmed);
                    }
                    setEditingActiveName(false);
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={activeNameDraft}
                    onChange={(e) => setActiveNameDraft(e.target.value)}
                    placeholder="Molecule name"
                    className="px-2 py-0.5 rounded-lg bg-slate-900 border border-emerald-500/60 text-xs font-semibold text-emerald-200 w-44 focus:outline-none"
                  />
                  <button
                    type="submit"
                    title="Apply molecule name"
                    className="p-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Cancel rename"
                    onClick={() => setEditingActiveName(false)}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </form>
              ) : (
              <div className="relative" ref={seedsMenuRef}>
                <div
                  className={`inline-flex items-center h-8 rounded-lg border transition max-w-[340px] 2xl:max-w-[430px] overflow-hidden ${
                    seedsMenuOpen
                      ? "bg-slate-800 border-emerald-400/70"
                      : "bg-slate-900/90 border-emerald-500/40 hover:border-emerald-400/65"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSeedsMenuOpen((v) => !v)}
                    title={`Switch molecule, rename, view synonyms, or starter seeds (${activeName} — ${activeSmiles})`}
                    className="inline-flex items-center gap-1.5 h-full pl-2.5 pr-2 text-left min-w-0 flex-1 leading-none max-w-[230px] 2xl:max-w-[320px]"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0" />
                    <span className="text-[12px] font-bold text-white tracking-tight truncate">
                      {activeName}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 text-emerald-300/85" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSeedsMenuOpen(false);
                      setOcrInitialFile(null);
                      setOcrInitialMode("draw");
                      setOcrModalOpen(true);
                    }}
                    title={
                      IS_STANDALONE
                        ? "Draw a 2D chemical structure offline with OpenChemLib"
                        : "Draw a 2D chemical structure or paste/upload a structure image into SMILES"
                    }
                    className="h-full px-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/15 hover:text-white shrink-0 border-l border-slate-700/80 whitespace-nowrap transition"
                  >
                    <PenTool className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{IS_STANDALONE ? "Draw" : "Draw / Scan"}</span>
                  </button>
                </div>

                {seedsMenuOpen && (
                  <div className="absolute left-0 mt-1.5 w-80 sm:w-96 max-h-[75vh] overflow-y-auto rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-3 z-40 space-y-3 text-[11px]">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Active Molecule
                        </div>
                        <div className="text-[11.5px] font-semibold text-white truncate">
                          {activeName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSeedsMenuOpen(false);
                          setActiveNameDraft(activeName);
                          setEditingActiveName(true);
                        }}
                        title="Assign a custom lab code or display name (e.g. ML-204)"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-emerald-200 text-[10.5px] font-semibold shrink-0 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Rename</span>
                      </button>
                    </div>
                    {!IS_STANDALONE && (
                      <div className="space-y-1.5 pb-2.5 border-b border-slate-800/80">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          <span>Resolve Name / IUPAC / SMILES</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSeedsMenuOpen(false);
                              setOcrInitialFile(null);
                              setOcrInitialMode("scan");
                              setOcrModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 hover:text-cyan-200 normal-case"
                          >
                            <ScanLine className="w-3 h-3" />
                            Image → SMILES
                          </button>
                        </div>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const raw = quickResolveInput.trim();
                            if (!raw || quickResolving) return;
                            setQuickResolveErr(null);
                            if (looksLikeSmiles(raw)) {
                              updateActiveCompound(raw, raw.slice(0, 24));
                              setQuickResolveInput("");
                              setSeedsMenuOpen(false);
                              return;
                            }
                            setQuickResolving(true);
                            try {
                              const res = await mollabApi.resolveName(raw);
                              updateActiveCompound(res.canonical_smiles, res.name || raw);
                              setQuickResolveInput("");
                              setSeedsMenuOpen(false);
                            } catch (err2) {
                              setQuickResolveErr(
                                err2 instanceof Error ? err2.message : "Could not resolve molecule."
                              );
                            } finally {
                              setQuickResolving(false);
                            }
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={quickResolveInput}
                            onChange={(e) => setQuickResolveInput(e.target.value)}
                            placeholder="IUPAC, name, CID, ChEMBL, or SMILES..."
                            className="flex-1 min-w-0 px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                          />
                          <button
                            type="submit"
                            disabled={quickResolving || !quickResolveInput.trim()}
                            className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap"
                          >
                            {quickResolving ? "..." : "Load"}
                          </button>
                        </form>
                        {quickResolveErr && (
                          <div className="text-[10px] text-rose-300">{quickResolveErr}</div>
                        )}
                      </div>
                    )}
                    {(synonymsLoading || activeSynonyms.length > 0) && (
                      <div className="space-y-1.5 pb-2 border-b border-slate-800/80">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                          <span>Known Synonyms</span>
                          <span className="text-slate-500 font-normal normal-case">
                            {synonymsLoading ? "Looking up..." : "Click to switch display name"}
                          </span>
                        </div>
                        {activeSynonyms.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeSynonyms.map((syn) => {
                              const isCurrent = syn.toLowerCase() === activeName.trim().toLowerCase();
                              return (
                                <button
                                  key={syn}
                                  type="button"
                                  onClick={() => {
                                    setActiveName(syn);
                                    pushRecent(activeSmiles, syn);
                                    setSeedsMenuOpen(false);
                                  }}
                                  className={`px-2 py-0.5 rounded-md border text-[10.5px] transition ${
                                    isCurrent
                                      ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-100 font-semibold"
                                      : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white"
                                  }`}
                                >
                                  {syn}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        <span>
                          {IS_STANDALONE && portablePack && portablePack.quickPicks.length > 0
                            ? `Pack Compounds (${portablePack.quickPicks.length})`
                            : domainProfile.startsWith("agro_")
                            ? "Starter Crop Actives"
                            : "Starter Reference Drugs"}
                        </span>
                        <span className="text-slate-500 font-normal normal-case">Click to load</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {IS_STANDALONE && portablePack && portablePack.quickPicks.length > 0 ? (
                          portablePack.quickPicks.map((pk) => {
                            const isCurr = pk.smiles === activeSmiles;
                            return (
                              <button
                                key={pk.smiles}
                                type="button"
                                onClick={() => {
                                  updateActiveCompound(pk.smiles, pk.name);
                                  setSeedsMenuOpen(false);
                                }}
                                className={`px-2 py-1 rounded-md border transition text-left ${
                                  isCurr
                                    ? "bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold"
                                    : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                                }`}
                              >
                                {pk.name}
                              </button>
                            );
                          })
                        ) : domainProfile.startsWith("agro_") ? (
                          EXAMPLE_AGRO_ACTIVES.map((ag) => (
                            <button
                              key={ag.name}
                              type="button"
                              onClick={() => {
                                updateActiveCompound(ag.smiles, ag.name);
                                setSeedsMenuOpen(false);
                              }}
                              className={`px-2 py-1 rounded-md border transition text-left ${
                                activeSmiles === ag.smiles
                                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200 font-semibold"
                                  : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                              }`}
                            >
                              {ag.name} <span className="text-slate-500">({ag.tag})</span>
                            </button>
                          ))
                        ) : (
                          EXAMPLE_DRUGS.map((dr) => (
                            <button
                              key={dr.name}
                              type="button"
                              onClick={() => {
                                updateActiveCompound(dr.smiles, dr.name);
                                setSeedsMenuOpen(false);
                              }}
                              className={`px-2 py-1 rounded-md border transition text-left ${
                                activeSmiles === dr.smiles
                                  ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200 font-semibold"
                                  : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                              }`}
                            >
                              {dr.name} <span className="text-slate-500">({dr.tag})</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {savedMenuCompounds.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                          <span>Your Saved Library ({savedMenuCompounds.length})</span>
                          <span className="text-slate-500 font-normal normal-case">From Library DB</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {savedMenuCompounds.map((sc) => {
                            const isCurr = sc.canonical_smiles === activeSmiles;
                            return (
                              <button
                                key={`${sc.id}-${sc.canonical_smiles}`}
                                type="button"
                                onClick={() => {
                                  updateActiveCompound(sc.canonical_smiles, sc.name);
                                  setSeedsMenuOpen(false);
                                }}
                                className={`px-2 py-1 rounded-md border transition text-left ${
                                  isCurr
                                    ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-100 font-semibold"
                                    : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white"
                                }`}
                              >
                                {sc.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {recentCompounds.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Session Trail ({recentCompounds.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {recentCompounds.map((rc) => {
                            const isCurr = rc.smiles === activeSmiles;
                            return (
                              <button
                                key={rc.smiles}
                                type="button"
                                onClick={() => {
                                  if (COMPOUND_TABS.has(activeTab)) {
                                    updateActiveCompound(rc.smiles, rc.name);
                                  } else {
                                    handleSelectCompound(rc.smiles, rc.name, "profiler");
                                  }
                                  setSeedsMenuOpen(false);
                                }}
                                className={`px-2 py-1 rounded-md border transition ${
                                  isCurr
                                    ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200 font-semibold"
                                    : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white"
                                }`}
                              >
                                {rc.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSeedsMenuOpen(false);
                            setStarterDeckOpen(true);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold transition"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          Browse Local Deck
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSeedsMenuOpen(false);
                            void mollabApi.getRandomStarter("all").then((picked) => {
                              if (COMPOUND_TABS.has(activeTab)) {
                                updateActiveCompound(picked.canonical_smiles, picked.name);
                              } else {
                                handleSelectCompound(picked.canonical_smiles, picked.name, "profiler");
                              }
                            }).catch(() => {});
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold transition"
                        >
                          <Dices className="w-3.5 h-3.5" />
                          Surprise Me
                        </button>
                      </div>
                      {!IS_STANDALONE && (
                        <button
                          type="button"
                          onClick={() => {
                            setSeedsMenuOpen(false);
                            setPendingLibrarySubView("harvest");
                            onNavigateHash("#/mollab/library");
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold transition"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          + Harvest New Molecules (ChEMBL / PubChem)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {IS_STANDALONE && (
            <input
              ref={workspaceFileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  await importWorkspaceSnapshot(file);
                  await refreshProjects();
                  setPortableNotice(`Imported ${file.name}`);
                } catch (err) {
                  setPortableNotice(err instanceof Error ? err.message : "Import failed");
                }
              }}
            />
          )}
          {!isDoc2MolHash && (
            <div className="relative" ref={lensMenuRef}>
              <button
                type="button"
                onClick={() => setLensMenuOpen((v) => !v)}
                title="Switch the scoring rulebook between Crop Protection (Herbicide/Fungicide/Insecticide) and Pharma"
                className={`${TOP_PILL_BASE} ${lensMenuOpen ? TOP_PILL_ACTIVE : TOP_CONTEXT_IDLE}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="hidden 2xl:inline text-slate-400">Lens:</span>
                <span className="font-semibold text-slate-100">
                  {DOMAIN_PROFILES.find((p) => p.id === domainProfile)?.shortLabel || "Herbicide"}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>

              {lensMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-72 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-2 z-40 space-y-1 text-[11px]">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Scoring &amp; Biology Rulebook
                  </div>
                  {DOMAIN_PROFILES.map((dp) => {
                    const active = domainProfile === dp.id;
                    return (
                      <button
                        key={dp.id}
                        type="button"
                        onClick={() => {
                          handleSelectDomainProfile(dp.id);
                          setLensMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border transition ${
                          active
                            ? dp.id.startsWith("pharma")
                              ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-100"
                              : "bg-emerald-500/15 border-emerald-500/45 text-emerald-100"
                            : "bg-slate-900/60 hover:bg-slate-800 border-transparent text-slate-200"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{dp.shortLabel}</span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          {LENS_DESCRIPTIONS[dp.id]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {(projects.length > 0 || !IS_STANDALONE) && (
            <div className="relative" ref={newProjectRef}>
              <button
                type="button"
                onClick={() => {
                  if (projects.length > 0) {
                    setProjectMenuOpen((v) => !v);
                    setNewProjectOpen(false);
                  } else {
                    setNewProjectOpen((v) => !v);
                  }
                }}
                title="Active Project folder — organizes saved Library compounds and sets the default Project for Save to Notebook"
                className={`${TOP_PILL_BASE} ${
                  projectMenuOpen || newProjectOpen ? TOP_PILL_ACTIVE : TOP_CONTEXT_IDLE
                }`}
              >
                {projects.length > 0 ? (
                  <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  <FolderPlus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                )}
                {projects.length > 0 ? (
                  <>
                    <span className="hidden 2xl:inline text-slate-400 font-medium shrink-0">Project:</span>
                    <span className="font-semibold text-slate-100 truncate max-w-[120px] 2xl:max-w-[160px]">
                      {projects.find((p) => p.id === activeProjectId)?.name || "Select Project"}
                    </span>
                    <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                  </>
                ) : (
                  <span className="font-semibold text-slate-200">+ New Project</span>
                )}
              </button>
              {projectMenuOpen && projects.length > 0 && (
                <div className="absolute right-0 top-full mt-1.5 w-64 max-h-80 overflow-y-auto rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-1.5 z-40 space-y-0.5 text-[11px]">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Active Project Folder
                  </div>
                  {projects.map((p) => {
                    const active = p.id === activeProjectId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setActiveProjectId(p.id);
                          setProjectSyncNonce((n) => n + 1);
                          setProjectMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition ${
                          active
                            ? "bg-emerald-500/15 text-emerald-100 font-semibold"
                            : "text-slate-200 hover:bg-slate-800"
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        {active && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                      </button>
                    );
                  })}
                  {!IS_STANDALONE && (
                    <div className="border-t border-slate-800 pt-1.5 mt-1.5">
                      {!newProjectOpen ? (
                        <button
                          type="button"
                          onClick={() => setNewProjectOpen(true)}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-cyan-300 hover:bg-slate-800 font-semibold transition"
                        >
                          <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>New Project Folder</span>
                        </button>
                      ) : (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const clean = newProjectName.trim();
                            if (!clean || newProjectBusy) return;
                            setNewProjectBusy(true);
                            try {
                              const created = await mollabApi.createProject({ name: clean });
                              await refreshProjects();
                              setActiveProjectId(created.id);
                              setNewProjectName("");
                              setNewProjectOpen(false);
                              setProjectMenuOpen(false);
                            } finally {
                              setNewProjectBusy(false);
                            }
                          }}
                          className="flex items-center gap-1.5 px-1 py-0.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={newProjectName}
                            onChange={(e) => setNewProjectName(e.target.value)}
                            placeholder="New project name..."
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500/60"
                          />
                          <button
                            type="submit"
                            disabled={newProjectBusy || !newProjectName.trim()}
                            className="px-2 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50 shrink-0"
                          >
                            {newProjectBusy ? "..." : "Create"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}
              {newProjectOpen && projects.length === 0 && !IS_STANDALONE && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const clean = newProjectName.trim();
                    if (!clean || newProjectBusy) return;
                    setNewProjectBusy(true);
                    try {
                      const created = await mollabApi.createProject({ name: clean });
                      await refreshProjects();
                      setActiveProjectId(created.id);
                      setNewProjectName("");
                      setNewProjectOpen(false);
                    } finally {
                      setNewProjectBusy(false);
                    }
                  }}
                  className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-2.5 z-40 flex items-center gap-1.5 text-[11px]"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="New project name..."
                    className="flex-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500/60"
                  />
                  <button
                    type="submit"
                    disabled={newProjectBusy || !newProjectName.trim()}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
                  >
                    {newProjectBusy ? "..." : "Create"}
                  </button>
                </form>
              )}
            </div>
          )}
          <span className="hidden sm:block h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            title="Quick Jump to any tool, sub-tab, lens, or molecule (Ctrl+K)"
            className={`${TOP_PILL_BASE} ${TOP_PILL_IDLE}`}
          >
            <Search className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="hidden 2xl:inline">Jump</span>
            <kbd className="px-1 py-0 text-[9px] font-mono rounded bg-slate-950 border border-slate-700 text-slate-400">
              Ctrl+K
            </kbd>
          </button>
          <span className="hidden sm:block h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
          {activeComputeJobs.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateHash(activeComputeJobs[0].routeHash)}
              title={`Active job: ${activeComputeJobs.map((j) => j.label).join(", ")} — click to jump back`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/55 text-[11px] font-semibold text-indigo-100 whitespace-nowrap animate-pulse"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300 shrink-0" />
              <span className="max-w-[125px] truncate">{activeComputeJobs[0].label}</span>
              <span className="font-mono text-[10px] text-indigo-200 tabular-nums">
                {formatElapsed(Math.max(0, Math.floor((computeNowMs - activeComputeJobs[0].startedAt) / 1000)))}
              </span>
            </button>
          )}
          <div className="relative" ref={workingMenuRef}>
            <button
              type="button"
              onClick={() => {
                setWorkingMenuOpen((v) => !v);
                setWorkingNotice(null);
              }}
              className={`${TOP_PILL_BASE} ${
                workingMenuOpen
                  ? TOP_PILL_ACTIVE
                  : workingSet.length > 0
                  ? "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/45 text-cyan-100"
                  : TOP_CONTEXT_IDLE
              }`}
              title={
                workingSet.length > 0
                  ? `Compare Tray (${workingSet.length} pinned) — compare, overlay, or export together`
                  : "Compare Tray (empty) — pin molecules to compare, overlay, or export together"
              }
            >
              <Layers
                className={`w-3.5 h-3.5 shrink-0 ${
                  workingSet.length > 0 ? "text-cyan-300" : "text-slate-400"
                }`}
              />
              {workingSet.length > 0 && <span>Tray</span>}
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${
                  workingSet.length > 0
                    ? "bg-cyan-500/20 border-cyan-400/45 text-cyan-100 font-semibold"
                    : "bg-slate-800/80 border-slate-700 text-slate-400"
                }`}
              >
                {workingSet.length}
              </span>
              {workingSet.length > 0 && <ChevronDown className="w-3 h-3 text-cyan-300 shrink-0" />}
            </button>

            {workingMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-80 sm:w-96 max-h-[78vh] overflow-y-auto rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-3 z-40 space-y-3 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                      Compare Tray ({workingSet.length}/30)
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Temporary cart to compare, overlay curves, or save into a Project folder
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => addToWorkingSet([{ name: activeName, smiles: activeSmiles }])}
                      className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold whitespace-nowrap"
                    >
                      + Pin {activeName.length > 14 ? `${activeName.slice(0, 14)}…` : activeName}
                    </button>
                    {workingSet.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkingSet([]);
                          setWorkingNotice(null);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-rose-500/20 border border-slate-700 text-slate-400 hover:text-rose-200 whitespace-nowrap"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {workingSet.length === 0 ? (
                  <div className="text-slate-400 bg-slate-900/60 border border-slate-800 rounded-lg p-2.5">
                    Pin active compounds or click <strong>+ Compare</strong> / <strong>Send Hits</strong> anywhere in MolLab to assemble a working cohort.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                    {workingSet.map((item) => (
                      <div
                        key={item.smiles}
                        className="px-2 py-1.5 rounded bg-slate-900/80 border border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectCompound(item.smiles, item.name, "profiler");
                              setWorkingMenuOpen(false);
                            }}
                            className="text-left min-w-0 flex-1 hover:text-cyan-200 truncate"
                            title={item.smiles}
                          >
                            <span className="font-semibold text-slate-200">{item.name}</span>{" "}
                            <span className="font-mono text-[10px] text-slate-500">{item.smiles.slice(0, 18)}</span>
                          </button>
                          <select
                            aria-label={`DMTA status for ${item.name}`}
                            value={item.dmtaStatus || ""}
                            onChange={(e) =>
                              updateWorkingSetMeta(item.smiles, {
                                dmtaStatus: e.target.value as DmtaStatus | "",
                              })
                            }
                            className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${
                              item.dmtaStatus === "lead"
                                ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                                : item.dmtaStatus === "followup"
                                ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-200"
                                : item.dmtaStatus === "synthesize"
                                ? "bg-violet-500/15 border-violet-500/45 text-violet-200"
                                : item.dmtaStatus === "dropped"
                                ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                : "bg-slate-950 border-slate-700 text-slate-400"
                            }`}
                          >
                            <option value="">Tag...</option>
                            <option value="lead">Lead</option>
                            <option value="followup">Follow-up</option>
                            <option value="synthesize">Synthesize</option>
                            <option value="dropped">Dropped</option>
                          </select>
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() =>
                              setWorkingSet((prev) => prev.filter((x) => x.smiles !== item.smiles))
                            }
                            className="p-0.5 rounded text-slate-500 hover:text-rose-300"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={item.dmtaNote || ""}
                          onChange={(e) =>
                            updateWorkingSetMeta(item.smiles, { dmtaNote: e.target.value })
                          }
                          placeholder="DMTA rationale (e.g. Swap -Cl to lower DT50)..."
                          className="w-full px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {workingNotice && <div className="text-emerald-300 font-medium">{workingNotice}</div>}

                {workingSet.length > 0 && (() => {
                  const activeProjName =
                    projects.find((p) => p.id === activeProjectId)?.name || "Project";
                  return (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Cohort Handoffs
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCompareSeeds(workingSet);
                          setWorkingMenuOpen(false);
                          onNavigateHash("#/mollab/compare");
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold"
                      >
                        <GitCompare className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Analog Matrix</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPbpkOverlaySeeds(workingSet.slice(0, 5));
                          setWorkingMenuOpen(false);
                          onNavigateHash("#/mollab/pbpk");
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-200 font-semibold"
                      >
                        <Cpu className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Overlay Top 5 PK</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCompareSeeds(workingSet);
                          setPendingDockingMode("batch");
                          setWorkingMenuOpen(false);
                          onNavigateHash("#/mollab/docking");
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-violet-200 font-semibold"
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Batch Dock</span>
                      </button>
                      <CompareTrayCohortNoteButton
                        workingSet={workingSet}
                        onCloseTray={() => setWorkingMenuOpen(false)}
                      />
                      <button
                        type="button"
                        disabled={workingBusy === "save"}
                        onClick={() => void handleSaveWorkingSetToProject()}
                        title={`Save all tray compounds into Project Library: ${activeProjName}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-100 font-semibold disabled:opacity-50 min-w-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate">
                          {workingBusy === "save" ? "Saving..." : `Save to ${activeProjName}`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void mollabApi.downloadSdf(workingSet)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Export 3D SDF</span>
                      </button>
                    </div>
                    {!IS_STANDALONE && (
                      <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Downstream Handoff Packs (.zip)
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            disabled={Boolean(workingBusy)}
                            onClick={() => void handleDownloadWorkingPack("synthesis")}
                            className="px-2 py-1.5 rounded bg-slate-900 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/40 text-amber-200 font-semibold text-[10px] disabled:opacity-50"
                            title="3D SDF + Synthesis Manifest CSV + BRICS Retrosynthesis Markdown"
                          >
                            {workingBusy === "synthesis" ? "..." : "CRO / Synth"}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(workingBusy)}
                            onClick={() => void handleDownloadWorkingPack("cadd_physics")}
                            className="px-2 py-1.5 rounded bg-slate-900 hover:bg-violet-500/20 border border-slate-700 hover:border-violet-500/40 text-violet-200 font-semibold text-[10px] disabled:opacity-50"
                            title="Boltz-2 YAMLs + AlphaFold 3 JSONs + OpenFE RBFE Star Network + OpenMM Runner"
                          >
                            {workingBusy === "cadd_physics" ? "..." : "CADD / RBFE"}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(workingBusy)}
                            onClick={() => void handleDownloadWorkingPack("regulatory")}
                            className="px-2 py-1.5 rounded bg-slate-900 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-emerald-200 font-semibold text-[10px] disabled:opacity-50"
                            title="FOCUS PEARL/SWASH + US EPA PWC/BeeREX + Multi-Jurisdiction Verdicts CSVs"
                          >
                            {workingBusy === "regulatory" ? "..." : "FOCUS / EPA"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })()}
              </div>
            )}
          </div>
          {!IS_STANDALONE && activeTab !== "mollab_agent" && (
            <button
              type="button"
              onClick={() => setMiniAgentOpen((prev) => !prev)}
              title="Open mini Ask Agent popout over your current workbench"
              className={`${TOP_PILL_BASE} ${
                miniAgentOpen
                  ? "bg-slate-800 border-emerald-400/70 text-emerald-100"
                  : TOP_PILL_IDLE
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Ask Agent</span>
            </button>
          )}
          <TopBarExportMenu
            open={exportMenuOpen}
            setOpen={setExportMenuOpen}
            menuRef={exportMenuRef}
            showSaveNote={activeTab !== "mollab_notebook"}
            dossierBusy={dossierBusy}
            activeName={activeName}
            onOpenDossierPack={() => void handleOpenDossierPack()}
            isStandalone={IS_STANDALONE}
            onExportJson={downloadWorkspaceSnapshot}
            onImportJson={() => workspaceFileInputRef.current?.click()}
            onRestorePack={() => {
              restorePortablePack();
              void refreshProjects();
              setPortableNotice("Sample campaign restored.");
            }}
            onStartClean={() => {
              startCleanPortableWorkspace();
              void refreshProjects();
              setPortableNotice("Started clean workspace.");
            }}
          />
          {IS_STANDALONE && portableNotice && (
            <span className="text-[11px] text-emerald-300 font-medium">{portableNotice}</span>
          )}
        </div>
      </div>

      {dossierErr && (
        <div className="mb-3 flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
          <span>Dossier preview failed: {dossierErr}</span>
          <button
            type="button"
            onClick={() => setDossierErr(null)}
            className="p-0.5 rounded hover:bg-rose-500/20 text-rose-300"
            aria-label="Dismiss dossier error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {dossierHtml !== null && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm p-3 sm:p-6 flex flex-col">
          <div className="bg-[#0d1424] border border-slate-700 rounded-t-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Project Executive Dossier &amp; Series Pack &mdash; {activeName}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => dossierIframeRef.current?.contentWindow?.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-200 transition"
              >
                <Printer className="w-3.5 h-3.5" /> Print / Save PDF
              </button>
              <button
                type="button"
                onClick={handleDownloadDossierHtml}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition"
              >
                <Download className="w-3.5 h-3.5" /> Download HTML
              </button>
              <button
                type="button"
                onClick={() => setDossierHtml(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 transition"
              >
                <X className="w-3.5 h-3.5" /> Close
              </button>
            </div>
          </div>
          <iframe
            ref={dossierIframeRef}
            srcDoc={dossierHtml}
            title="MolLab Project Executive Dossier"
            className="w-full flex-1 bg-white rounded-b-xl border border-t-0 border-slate-700"
          />
        </div>
      )}

      <Suspense
        fallback={
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
            Loading workbench tab...
          </div>
        }
      >

      {activeTab === "mollab_home" && (
        <HomePage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          onChangeDomainProfile={handleSelectDomainProfile}
          projects={projects}
          recentCompounds={recentCompounds}
          onOpenMolecule={handleSelectCompound}
          onStartWalkthrough={() => setWalkthroughOpen(true)}
          onOpenStarterDeck={() => setStarterDeckOpen(true)}
          onSurpriseMe={() => {
            void mollabApi
              .getRandomStarter("all")
              .then((picked) => handleSelectCompound(picked.canonical_smiles, picked.name, "profiler"))
              .catch(() => {});
          }}
          onOpenPublicHarvest={() => {
            setPendingLibrarySubView("harvest");
            onNavigateHash("#/mollab/library");
          }}
          onOpenStructureOcr={(file) => {
            setOcrInitialFile(file ?? null);
            setOcrInitialMode("scan");
            setOcrModalOpen(true);
          }}
          onOpenCommandPalette={() => setCommandOpen(true)}
          onNavigateHash={onNavigateHash}
        />
      )}

      {activeTab === "mollab_learn" && (
        <LearnPage
          initialSubTab={learnSubTab}
          domainProfile={domainProfile}
          onChangeDomainProfile={handleSelectDomainProfile}
          onOpenMolecule={handleSelectCompound}
          onSendToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
          onOpenAgentPrompt={handleOpenAgentPrompt}
          onOpenLibraryTab={(subView) => {
            if (subView === "qsar") {
              setPendingQsarSubTab("studio");
              onNavigateHash("#/mollab/qsar");
            } else if (subView === "assays") {
              setPendingQsarSubTab("wetlab");
              onNavigateHash("#/mollab/qsar");
            } else if (subView === "notebook") {
              onNavigateHash("#/mollab/notebook");
            } else {
              setPendingLibrarySubView(subView);
              onNavigateHash("#/mollab/library");
            }
          }}
          onStartWalkthrough={() => setWalkthroughOpen(true)}
          onOpenStructureOcr={() => {
            setOcrInitialFile(null);
            setOcrInitialMode("scan");
            setOcrModalOpen(true);
          }}
          onOpenStarterDeck={() => setStarterDeckOpen(true)}
          onNavigateHash={onNavigateHash}
        />
      )}

      {activeTab === "mollab_spectra" && (
        <SpectraPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          requestedSubTab={requestedSpectraSubTab}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenBenchCalibration={() => {
            setRequestedBenchTab((prev) => ({
              tab: "calibration",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/bench");
          }}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_physorg" && (
        <PhysOrgPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
        />
      )}

      {activeTab === "mollab_reactions" && (
        <ReactionsPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenInSpectra={(s, n) => handleSelectCompound(s, n, "spectra")}
          onOpenInPhysOrg={(s, n) => handleSelectCompound(s, n, "physorg")}
          onOpenInProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onSendToStoichiometry={(handoff) => {
            const seq = Date.now();
            setRequestedBenchTab({
              tab: "recipes",
              recipeMode: "stoich",
              stoichHandoff: { ...handoff, seq },
              seq,
            });
            onNavigateHash("#/mollab/bench");
          }}
          onOpenInLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_bench" && (
        <BenchPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          requestedSubTab={requestedBenchTab}
          onOpenFieldLab={() => {
            setRequestedPbpkEngineMode((prev) => ({
              mode: "field",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/pbpk");
          }}
          onSendToPbpk={(handoff) => {
            setRequestedPbpkOverrides((prev) => ({
              ...handoff,
              seq: (prev?.seq ?? 0) + 1,
            }));
            setRequestedPbpkEngineMode((prev) => ({
              mode: "human",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/pbpk");
          }}
          onAnchorEnvFate={(s, n) => {
            updateActiveCompound(s, n);
            setRequestedProfilerLens((prev) => ({
              lens: "fate_reg",
              fateSubTab: "fate",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/profiler");
          }}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenInProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenInSpectra={(s, n) => handleSelectCompound(s, n, "spectra")}
          onOpenInReactions={(s, n) => handleSelectCompound(s, n, "reactions")}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_profiler" && (
        <ProfilerPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          projects={projects}
          activeProjectId={activeProjectId}
          onChangeProjectId={setActiveProjectId}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenInPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenGisFieldMap={(s, n) => handleSelectCompound(s, n, "pbpk_field")}
          onOpenInDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenInLeadLab={(s, n, objectiveOverride, sourceLabel) => {
            if (objectiveOverride) {
              setPendingLeadLabHandoff({
                smiles: s,
                name: n,
                objective: objectiveOverride,
                sourceLabel: sourceLabel || "Profiler Liability Remediation",
              });
            }
            handleSelectCompound(s, n, "leadlab");
          }}
          onOpenInAgent={(s, n) => handleSelectCompound(s, n, "agent")}
          onOpenInLiterature={handleOpenInLiterature}
          onExplainInAgent={handleOpenAgentPrompt}
          onAddToCompare={handleAddToCompare}
          onSendSeriesToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
          onLibraryChanged={refreshProjects}
          onOpenStructureOcr={(file) => {
            setOcrInitialFile(file ?? null);
            setOcrInitialMode("scan");
            setOcrModalOpen(true);
          }}
          requestedLens={requestedProfilerLens}
        />
      )}

      {activeTab === "mollab_docking" && (
        <DockingPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          workingSet={workingSet.length > 0 ? workingSet : compareSeeds}
          initialMode={pendingDockingMode}
          onClearInitialMode={() => setPendingDockingMode(null)}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenInTranslation={(s, n) => handleSelectCompound(s, n, "pbpk_translation")}
          onExplainInAgent={handleOpenAgentPrompt}
        />
      )}

      {activeTab === "mollab_pbpk" && (
        <PbpkPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          initialOverlay={pbpkOverlaySeeds}
          requestedEngineMode={requestedPbpkEngineMode}
          requestedOverrides={requestedPbpkOverrides}
          onClearInitialOverlay={() => setPbpkOverlaySeeds([])}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenInLeadLab={(s, n, objectiveOverride, sourceLabel) => {
            if (objectiveOverride) {
              setPendingLeadLabHandoff({
                smiles: s,
                name: n,
                objective: objectiveOverride,
                sourceLabel: sourceLabel || "Plant Translation Remediation",
              });
            }
            handleSelectCompound(s, n, "leadlab");
          }}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenBenchFormulation={() => {
            setRequestedBenchTab((prev) => ({
              tab: "formulation",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/bench");
          }}
        />
      )}

      {activeTab === "mollab_compare" && (
        <ComparePage
          initialCompounds={compareSeeds}
          workingSet={workingSet}
          onUpdateWorkingSetMeta={updateWorkingSetMeta}
          domainProfile={domainProfile}
          projects={projects}
          activeProjectId={activeProjectId}
          requestedLens={requestedCompareLens}
          onUpdateSeeds={setCompareSeeds}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
          onBatchDock={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            setPendingDockingMode("batch");
            onNavigateHash("#/mollab/docking");
          }}
          onTrainQsar={(csv, name) => {
            setPendingQsarPastedCsv({ csv, name, seq: Date.now() });
            setPendingQsarSubTab("studio");
            onNavigateHash("#/mollab/qsar");
          }}
        />
      )}

      {activeTab === "mollab_discovery" && (
        <DiscoveryPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          workingSet={workingSet}
          onChangeDomainProfile={handleSelectDomainProfile}
          projects={projects}
          activeProjectId={activeProjectId}
          incomingHandOff={pendingDiscoveryHandOff}
          onClearIncomingHandOff={() => setPendingDiscoveryHandOff(null)}
          onOpenQsarStudio={() => {
            setPendingQsarSubTab("studio");
            onNavigateHash("#/mollab/qsar");
          }}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenInLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenInPlanta={(s, n) => handleSelectCompound(s, n, "pbpk_translation")}
          onBatchDockHits={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            setPendingDockingMode("batch");
            onNavigateHash("#/mollab/docking");
          }}
          onSendHitsToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_leadlab" && (
        <LeadLabPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          activeProjectId={activeProjectId}
          requestedTab={requestedLeadLabTab}
          incomingHandoff={pendingLeadLabHandoff}
          onClearIncomingHandoff={() => setPendingLeadLabHandoff(null)}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onAddToCompare={handleAddToCompare}
          onSendToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
          onSendToStoichiometry={(handoff) => {
            const seq = Date.now();
            setRequestedBenchTab({
              tab: "recipes",
              recipeMode: "stoich",
              stoichHandoff: { ...handoff, seq },
              seq,
            });
            onNavigateHash("#/mollab/bench");
          }}
          onOpenBenchFormulation={(s, n) => {
            updateActiveCompound(s, n);
            setRequestedBenchTab((prev) => ({
              tab: "formulation",
              seq: (prev?.seq ?? 0) + 1,
            }));
            onNavigateHash("#/mollab/bench");
          }}
          onLibraryChanged={refreshProjects}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
        />
      )}

      {activeTab === "mollab_agent" && (
        <AgentPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          globalLearningMode={learningMode}
          pendingPrompt={pendingAgentPrompt}
          onClearPendingPrompt={() => setPendingAgentPrompt(null)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
          onAddToCompare={handleAddToCompare}
          onOpenNotebook={() => onNavigateHash("#/mollab/notebook")}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_literature" && (
        <LiteraturePage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          dossierRes={litDossierRes}
          onDossierResChange={setLitDossierRes}
          onExtractInDoc2Mol={(url) => setPendingDoc2MolUrl(url)}
          incomingHandoff={pendingLiteratureHandoff}
          onClearIncomingHandoff={() => setPendingLiteratureHandoff(null)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenNotebook={() => onNavigateHash("#/mollab/notebook")}
          initialSubTab={
            pendingLiteratureHandoff
              ? pendingLiteratureHandoff.tab
              : isDoc2MolHash || pendingDoc2MolUrl
              ? "doc2mol"
              : undefined
          }
          doc2molProps={{
            extractRes: litExtractRes,
            onExtractResChange: setLitExtractRes,
            incomingUrl: pendingDoc2MolUrl,
            onClearIncomingUrl: () => setPendingDoc2MolUrl(null),
            activeProjectId,
            onSendToDiscovery: (opts) => {
              if (opts.qsarExtractionId && !opts.excludeExtractionId) {
                setPendingQsarDoc2MolId(opts.qsarExtractionId);
                setPendingQsarSubTab("studio");
                onNavigateHash("#/mollab/qsar");
              } else {
                setPendingDiscoveryHandOff(opts);
                onNavigateHash("#/mollab/discovery");
              }
            },
            onOpenProfiler: (s, n) => handleSelectCompound(s, n, "profiler"),
            onSendSeriesToCompare: (items) => {
              setCompareSeeds(items);
              addToWorkingSet(items);
              onNavigateHash("#/mollab/compare");
            },
            onOpenStructureOcr: (file) => {
              setOcrInitialFile(file ?? null);
              setOcrInitialMode("scan");
              setOcrModalOpen(true);
            },
            onLibraryChanged: refreshProjects,
          }}
        />
      )}

      {activeTab === "mollab_qsar" && (
        <QsarPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          projects={projects}
          activeProjectId={activeProjectId}
          initialSubTab={pendingQsarSubTab}
          incomingDoc2MolId={pendingQsarDoc2MolId}
          incomingPastedCsv={pendingQsarPastedCsv}
          onClearIncoming={() => {
            setPendingQsarSubTab(null);
            setPendingQsarDoc2MolId(null);
          }}
          onClearIncomingPastedCsv={() => setPendingQsarPastedCsv(null)}
          onProjectsChanged={refreshProjects}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenDiscovery={() => onNavigateHash("#/mollab/discovery")}
        />
      )}

      {activeTab === "mollab_notebook" && (
        <NotebookPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          projects={projects}
          workingSet={compareSeeds}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenTranslation={(s, n) => handleSelectCompound(s, n, "pbpk_translation")}
          onOpenSpectra={(s, n) => handleSelectCompound(s, n, "spectra")}
          onOpenPhysOrg={(s, n) => handleSelectCompound(s, n, "physorg")}
          onOpenReactions={(s, n) => handleSelectCompound(s, n, "reactions")}
          onOpenBench={(s, n) => handleSelectCompound(s, n, "bench")}
          onExplainInAgent={handleOpenAgentPrompt}
        />
      )}

      {activeTab === "mollab_library" && (
        <LibraryPage
          projects={projects}
          activeProjectId={activeProjectId}
          projectSyncNonce={projectSyncNonce}
          domainProfile={domainProfile}
          initialSubView={pendingLibrarySubView}
          onClearIncomingTab={() => {
            setPendingLibrarySubView(null);
          }}
          onProjectsChanged={refreshProjects}
          onSelectProjectId={(pid) => setActiveProjectId(pid)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenSpectra={(s, n) => handleSelectCompound(s, n, "spectra")}
          onOpenPhysOrg={(s, n) => handleSelectCompound(s, n, "physorg")}
          onOpenReactions={(s, n) => handleSelectCompound(s, n, "reactions")}
          onOpenBench={(s, n) => handleSelectCompound(s, n, "bench")}
          onSendProjectToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
        />
      )}
      </Suspense>

      <CommandPaletteModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        projects={projects}
        domainProfile={domainProfile}
        onExecute={(cmd: CommandDeepLink) => {
          const seq = Date.now();
          if (cmd.type === "route") {
            onNavigateHash(cmd.hash);
          } else if (cmd.type === "bench") {
            setRequestedBenchTab({
              tab: cmd.tab as any,
              plateSubMode: cmd.plateSubMode as any,
              recipeMode: cmd.recipeMode,
              seq,
            });
            onNavigateHash("#/mollab/bench");
          } else if (cmd.type === "spectra") {
            setRequestedSpectraSubTab({ tab: cmd.tab, seq });
            onNavigateHash("#/mollab/spectra");
          } else if (cmd.type === "qsar") {
            setPendingQsarSubTab(cmd.subTab);
            onNavigateHash("#/mollab/qsar");
          } else if (cmd.type === "compare") {
            setRequestedCompareLens({ lens: cmd.lens, seq });
            onNavigateHash("#/mollab/compare");
          } else if (cmd.type === "leadlab") {
            setRequestedLeadLabTab({ tab: cmd.tab, seq });
            onNavigateHash("#/mollab/leadlab");
          } else if (cmd.type === "docking") {
            setPendingDockingMode(cmd.mode as any);
            onNavigateHash("#/mollab/docking");
          } else if (cmd.type === "pbpk") {
            setRequestedPbpkEngineMode({ mode: cmd.mode, seq });
            onNavigateHash("#/mollab/pbpk");
          } else if (cmd.type === "profiler_tab") {
            setRequestedProfilerLens({ lens: cmd.tab as StoryLensId, seq });
            onNavigateHash("#/mollab/profiler");
          } else if (cmd.type === "domain") {
            handleSelectDomainProfile(cmd.profile);
          } else if (cmd.type === "draw") {
            setOcrInitialFile(null);
            setOcrInitialMode("draw");
            setOcrModalOpen(true);
          } else if (cmd.type === "molecule") {
            handleSelectCompound(cmd.smiles, cmd.name, "profiler");
          } else if (cmd.type === "project") {
            setActiveProjectId(cmd.id);
            onNavigateHash("#/mollab/library");
          }
        }}
      />

      <LiveWalkthroughPlayer
        open={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
        onNavigateStep={handleWalkthroughStep}
      />

      <StarterDeckModal
        open={starterDeckOpen}
        onClose={() => setStarterDeckOpen(false)}
        onOpenMolecule={(s, n, tab) => handleSelectCompound(s, n, tab)}
        onAddToCompare={(it) => handleAddToCompare(it.smiles, it.name)}
      />

      <StructureOcrModal
        open={ocrModalOpen}
        onClose={() => setOcrModalOpen(false)}
        initialMode={ocrInitialMode}
        initialFile={ocrInitialFile}
        onClearInitialFile={() => setOcrInitialFile(null)}
        activeSmiles={activeSmiles}
        activeName={activeName}
        onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
        onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
        onAddToCompare={handleAddToCompare}
        onInsertIntoDoc2Mol={
          activeTab === "mollab_literature" && litExtractRes?.id
            ? async (cand) => {
                const updated = await mollabApi.repairDoc2MolExtraction(litExtractRes.id!, {
                  action: "upsert",
                  compound_id: `OCR-${litExtractRes.compounds.length + 1}`,
                  name: cand.name,
                  smiles: cand.canonical_smiles,
                  notes: `Structure OCR (${cand.resolution_method})`,
                });
                setLitExtractRes(updated);
              }
            : undefined
        }
      />

      {!IS_STANDALONE && (
        <MiniAgentDrawer
          open={miniAgentOpen}
          onClose={() => setMiniAgentOpen(false)}
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeTab={activeTab}
          domainProfile={domainProfile}
          learningMode={learningMode}
          pendingPrompt={miniAgentPendingPrompt}
          onClearPendingPrompt={() => setMiniAgentPendingPrompt(null)}
          onOpenFullAgent={(handoffPrompt) => {
            setMiniAgentOpen(false);
            if (handoffPrompt) setPendingAgentPrompt(handoffPrompt);
            onNavigateHash("#/mollab/agent");
          }}
          onOpenNotebook={() => {
            setMiniAgentOpen(false);
            onNavigateHash("#/mollab/notebook");
          }}
          onOpenProfiler={(s, n) => {
            setMiniAgentOpen(false);
            handleSelectCompound(s, n, "profiler");
          }}
          onAddToCompare={handleAddToCompare}
        />
      )}
    </main>
    </NotebookCaptureProvider>
    </VideoPipProvider>
  );
};
