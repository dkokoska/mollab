import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Bookmark, Check, ChevronDown, Cpu, Download, FileText, GitCompare, Layers, Pencil, Printer, RotateCcw, Trash2, Upload, X } from "lucide-react";
import type { AppShellProps } from "../../core/types";
import {
  DOMAIN_PROFILES,
  EXAMPLE_AGRO_ACTIVES,
  EXAMPLE_DRUGS,
  IS_STANDALONE,
  downloadWorkspaceSnapshot,
  fetchDossierPackHtml,
  getPortablePackInfo,
  importWorkspaceSnapshot,
  mollabApi,
  restorePortablePack,
  startCleanPortableWorkspace,
} from "./api";
import type {
  DmtaStatus,
  Doc2MolExtractResponse,
  DomainProfileId,
  EngineStatusResponse,
  LiteratureDossierResponse,
  ProjectRecord,
  WorkingSetItem,
} from "./types";
import { LiveWalkthroughPlayer, type WalkthroughStepSpec } from "./components/LiveWalkthroughPlayer";
import type { FateSubTab, SafetySubTab, StoryLensId } from "./pages/profiler/shared";

const ComparePage = lazy(() => import("./pages/ComparePage").then((m) => ({ default: m.ComparePage })));
const DiscoveryPage = lazy(() => import("./pages/DiscoveryPage").then((m) => ({ default: m.DiscoveryPage })));
const Doc2MolPage = lazy(() => import("./pages/Doc2MolPage").then((m) => ({ default: m.Doc2MolPage })));
const DockingPage = lazy(() => import("./pages/DockingPage").then((m) => ({ default: m.DockingPage })));
const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const LeadLabPage = lazy(() => import("./pages/LeadLabPage").then((m) => ({ default: m.LeadLabPage })));
const LearnPage = lazy(() => import("./pages/LearnPage").then((m) => ({ default: m.LearnPage })));
const LibraryPage = lazy(() => import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage })));
const LiteraturePage = lazy(() => import("./pages/LiteraturePage").then((m) => ({ default: m.LiteraturePage })));
const PbpkPage = lazy(() => import("./pages/PbpkPage").then((m) => ({ default: m.PbpkPage })));
const ProfilerPage = lazy(() => import("./pages/ProfilerPage").then((m) => ({ default: m.ProfilerPage })));
const AgentPage = lazy(() => import("./pages/AgentPage").then((m) => ({ default: m.AgentPage })));

const COMPOUND_TABS = new Set([
  "mollab_profiler",
  "mollab_docking",
  "mollab_pbpk",
  "mollab_leadlab",
  "mollab_agent",
  "mollab_literature",
]);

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
  const [recentCompounds, setRecentCompounds] = useState<{ name: string; smiles: string }[]>(() =>
    Array.isArray(initialWorkspace.recentCompounds) ? initialWorkspace.recentCompounds.slice(0, 8) : []
  );
  const [workingSet, setWorkingSet] = useState<WorkingSetItem[]>(() =>
    Array.isArray(initialWorkspace.workingSet) ? initialWorkspace.workingSet.slice(0, 30) : []
  );
  const [litExtractRes, setLitExtractRes] = useState<Doc2MolExtractResponse | null>(null);
  const [litDossierRes, setLitDossierRes] = useState<LiteratureDossierResponse | null>(null);
  const [pendingDoc2MolUrl, setPendingDoc2MolUrl] = useState<string | null>(null);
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
    "library" | "alerts" | "datasets" | "assays" | "iuclid" | "qsar" | null
  >(null);
  const [pendingQsarDoc2MolId, setPendingQsarDoc2MolId] = useState<number | null>(null);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [requestedProfilerLens, setRequestedProfilerLens] = useState<{
    lens: StoryLensId;
    safetySubTab?: SafetySubTab;
    fateSubTab?: FateSubTab;
    seq: number;
  } | null>(null);
  const litDossierSeqRef = useRef(0);
  const activeNameRef = useRef(activeName);
  activeNameRef.current = activeName;
  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const seedsMenuRef = useRef<HTMLDivElement | null>(null);
  const workingMenuRef = useRef<HTMLDivElement | null>(null);
  const [seedsMenuOpen, setSeedsMenuOpen] = useState(false);
  const [workingMenuOpen, setWorkingMenuOpen] = useState(false);
  const [workingBusy, setWorkingBusy] = useState<string | null>(null);
  const [workingNotice, setWorkingNotice] = useState<string | null>(null);
  const [portableNotice, setPortableNotice] = useState<string>("");
  const [dossierBusy, setDossierBusy] = useState(false);
  const [dossierHtml, setDossierHtml] = useState<string | null>(null);
  const [dossierErr, setDossierErr] = useState<string | null>(null);
  const dossierIframeRef = useRef<HTMLIFrameElement>(null);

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

  useEffect(() => {
    if (!seedsMenuOpen && !workingMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (seedsMenuOpen && seedsMenuRef.current && !seedsMenuRef.current.contains(e.target as Node)) {
        setSeedsMenuOpen(false);
      }
      if (workingMenuOpen && workingMenuRef.current && !workingMenuRef.current.contains(e.target as Node)) {
        setWorkingMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSeedsMenuOpen(false);
        setWorkingMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [seedsMenuOpen, workingMenuOpen]);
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
    targetTab: "profiler" | "pbpk" | "docking" | "leadlab" | "agent" = "profiler"
  ) => {
    updateActiveCompound(smiles, name);
    if (targetTab === "pbpk") {
      onNavigateHash("#/mollab/pbpk");
    } else if (targetTab === "docking") {
      onNavigateHash("#/mollab/docking");
    } else if (targetTab === "leadlab") {
      onNavigateHash("#/mollab/leadlab");
    } else if (targetTab === "agent") {
      onNavigateHash("#/mollab/agent");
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
        pdb_id: domainProfile === "pharma" ? "3LN1" : "6J63",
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
    setPendingAgentPrompt(prompt);
    onNavigateHash("#/mollab/agent");
  };

  const learnSubTab: "labs" | "playground" | "atlas" = (() => {
    const qIdx = (hash || "").indexOf("?");
    if (qIdx >= 0) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const t = params.get("tab");
      if (t === "playground" || t === "atlas" || t === "labs") return t;
    }
    return "labs";
  })();

  const isDoc2MolTab = activeTab === "mollab_doc2mol";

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
        setPendingLibrarySubView(step.librarySubView);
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
    <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-5">
      {/* Single-Line Workspace Bar: Active Molecule + Seeds/Trail on Left, Campaign Controls on Right */}
      <div
        data-tour="global-header"
        className="bg-gradient-to-r from-emerald-950/60 via-[#101c33] to-cyan-950/50 border border-emerald-500/40 shadow-lg shadow-emerald-950/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/60 shadow-sm shadow-emerald-500/20 max-w-[310px]"
                  title={`${activeName} — ${activeSmiles}`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0" />
                  <span className="text-[10px] uppercase tracking-wider text-emerald-300/85 font-semibold shrink-0">
                    Active:
                  </span>
                  <span className="text-[13px] font-bold text-white tracking-tight truncate">{activeName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNameDraft(activeName);
                      setEditingActiveName(true);
                    }}
                    title="Rename active molecule"
                    className="p-0.5 rounded text-slate-400 hover:text-emerald-200 shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div className="relative" ref={seedsMenuRef}>
                <button
                  type="button"
                  onClick={() => setSeedsMenuOpen((v) => !v)}
                  title="Quick-load starter crop actives, drugs, or session trail"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition ${
                    seedsMenuOpen
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-100"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
                  }`}
                >
                  <span>Seeds &amp; Trail</span>
                  <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
                </button>

                {seedsMenuOpen && (
                  <div className="absolute left-0 mt-1.5 w-80 sm:w-96 max-h-[75vh] overflow-y-auto rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-3 z-40 space-y-3 text-[11px]">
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
                  </div>
                )}
              </div>
            </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {IS_STANDALONE && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={downloadWorkspaceSnapshot}
                title="Export local workspace JSON"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 transition"
              >
                <Download className="w-3 h-3" /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => workspaceFileInputRef.current?.click()}
                title="Import workspace JSON"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 transition"
              >
                <Upload className="w-3 h-3" /> Import JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  restorePortablePack();
                  void refreshProjects();
                  setPortableNotice("Sample campaign restored.");
                }}
                title="Restore embedded pack compounds & projects"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-emerald-300 transition"
              >
                <RotateCcw className="w-3 h-3" /> Restore Pack
              </button>
              <button
                type="button"
                onClick={() => {
                  startCleanPortableWorkspace();
                  void refreshProjects();
                  setPortableNotice("Started clean workspace.");
                }}
                title="Clear seeded library into a blank workspace"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 transition"
              >
                <Trash2 className="w-3 h-3" /> Start Clean
              </button>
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
            </div>
          )}
          {projects.length > 0 && (
            <select
              value={activeProjectId}
              onChange={(e) => setActiveProjectId(e.target.value ? Number(e.target.value) : "")}
              title="Active Project for saving compounds, Doc2Mol series, and Discovery hits"
              className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-cyan-200 max-w-[165px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
            </select>
          )}
          {!isDoc2MolTab && (
            <div className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
              {DOMAIN_PROFILES.map((dp) => {
                const active = domainProfile === dp.id;
                return (
                  <button
                    key={dp.id}
                    type="button"
                    onClick={() => handleSelectDomainProfile(dp.id)}
                    className={`px-2 py-0.5 rounded-md font-semibold transition ${
                      active
                        ? dp.id === "pharma"
                          ? "bg-cyan-500/20 text-cyan-200"
                          : "bg-emerald-500/25 text-emerald-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {dp.shortLabel}
                  </button>
                );
              })}
            </div>
          )}
          <div className="relative" ref={workingMenuRef}>
            <button
              type="button"
              onClick={() => {
                setWorkingMenuOpen((v) => !v);
                setWorkingNotice(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition ${
                workingMenuOpen
                  ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-100"
                  : workingSet.length > 0
                  ? "bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
              }`}
              title="Persistent compound cohort tray carried across all MolLab pages"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>Working Set ({workingSet.length})</span>
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>

            {workingMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-80 sm:w-96 max-h-[78vh] overflow-y-auto rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-3 z-40 space-y-3 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    Active Cohort ({workingSet.length}/30)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addToWorkingSet([{ name: activeName, smiles: activeSmiles }])}
                      className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold"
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
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-rose-500/20 border border-slate-700 text-slate-400 hover:text-rose-200"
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

                {workingSet.length > 0 && (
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
                        <GitCompare className="w-3.5 h-3.5" />
                        Analog Matrix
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
                        <Cpu className="w-3.5 h-3.5" />
                        Overlay Top 5 PK
                      </button>
                      <button
                        type="button"
                        disabled={workingBusy === "save"}
                        onClick={() => void handleSaveWorkingSetToProject()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-200 font-semibold disabled:opacity-50"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        {workingBusy === "save" ? "Saving..." : "Save to Project"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void mollabApi.downloadSdf(workingSet)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export 3D SDF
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
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            data-tour="dossier-btn"
            disabled={dossierBusy}
            onClick={() => void handleOpenDossierPack()}
            title={`Open printable Executive Dossier PDF for ${activeName} (HTML / Save PDF)`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 transition"
          >
            <FileText className="w-3 h-3" />{" "}
            {dossierBusy ? (
              "Building..."
            ) : (
              <>
                <span>Dossier PDF</span>
                <span className="hidden xl:inline text-emerald-300/80 font-normal truncate max-w-[120px]">
                  &middot; {activeName}
                </span>
              </>
            )}
          </button>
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
            setPendingLibrarySubView(subView);
            onNavigateHash("#/mollab/library");
          }}
          onStartWalkthrough={() => setWalkthroughOpen(true)}
          onNavigateHash={onNavigateHash}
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
          onExplainInAgent={handleOpenAgentPrompt}
          onAddToCompare={handleAddToCompare}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
          onLibraryChanged={refreshProjects}
          requestedLens={requestedProfilerLens}
        />
      )}

      {activeTab === "mollab_docking" && (
        <DockingPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
        />
      )}

      {activeTab === "mollab_pbpk" && (
        <PbpkPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          initialOverlay={pbpkOverlaySeeds}
          onClearInitialOverlay={() => setPbpkOverlaySeeds([])}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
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
          onUpdateSeeds={setCompareSeeds}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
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
            setPendingLibrarySubView("qsar");
            onNavigateHash("#/mollab/library");
          }}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenInLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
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
          incomingHandoff={pendingLeadLabHandoff}
          onClearIncomingHandoff={() => setPendingLeadLabHandoff(null)}
          onChangeActive={(s, n) => updateActiveCompound(s, n)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onAddToCompare={handleAddToCompare}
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
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_doc2mol" && (
        <Doc2MolPage
          extractRes={litExtractRes}
          onExtractResChange={setLitExtractRes}
          incomingUrl={pendingDoc2MolUrl}
          onClearIncomingUrl={() => setPendingDoc2MolUrl(null)}
          activeProjectId={activeProjectId}
          onSendToDiscovery={(opts) => {
            if (opts.qsarExtractionId && !opts.excludeExtractionId) {
              setPendingQsarDoc2MolId(opts.qsarExtractionId);
              setPendingLibrarySubView("qsar");
              onNavigateHash("#/mollab/library");
            } else {
              setPendingDiscoveryHandOff(opts);
              onNavigateHash("#/mollab/discovery");
            }
          }}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onSendSeriesToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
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
          onExtractInDoc2Mol={(url) => {
            setPendingDoc2MolUrl(url);
            onNavigateHash("#/mollab/doc2mol");
          }}
        />
      )}

      {activeTab === "mollab_library" && (
        <LibraryPage
          projects={projects}
          activeProjectId={activeProjectId}
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          initialSubView={pendingLibrarySubView}
          incomingQsarDoc2MolId={pendingQsarDoc2MolId}
          onClearIncomingTab={() => {
            setPendingLibrarySubView(null);
            setPendingQsarDoc2MolId(null);
          }}
          onProjectsChanged={refreshProjects}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenDiscovery={() => onNavigateHash("#/mollab/discovery")}
          onSendProjectToCompare={(items) => {
            setCompareSeeds(items);
            addToWorkingSet(items);
            onNavigateHash("#/mollab/compare");
          }}
        />
      )}
      </Suspense>

      <LiveWalkthroughPlayer
        open={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
        onNavigateStep={handleWalkthroughStep}
      />
    </main>
  );
};
