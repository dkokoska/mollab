import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Cpu, Database, Download, FileText, RotateCcw, Trash2, Upload } from "lucide-react";
import type { AppShellProps } from "../../core/types";
import {
  DOMAIN_PROFILES,
  EXAMPLE_AGRO_ACTIVES,
  EXAMPLE_DRUGS,
  IS_STANDALONE,
  downloadWorkspaceSnapshot,
  getPortablePackInfo,
  importWorkspaceSnapshot,
  mollabApi,
  openDossierPack,
  restorePortablePack,
  startCleanPortableWorkspace,
} from "./api";
import type {
  Doc2MolExtractResponse,
  DomainProfileId,
  EngineStatusResponse,
  LiteratureDossierResponse,
  ProjectRecord,
} from "./types";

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
  const [litExtractRes, setLitExtractRes] = useState<Doc2MolExtractResponse | null>(null);
  const [litDossierRes, setLitDossierRes] = useState<LiteratureDossierResponse | null>(null);
  const [pendingDoc2MolUrl, setPendingDoc2MolUrl] = useState<string | null>(null);
  const [pendingDiscoveryHandOff, setPendingDiscoveryHandOff] = useState<{
    qsarExtractionId?: number;
    excludeExtractionId?: number;
  } | null>(null);
  const litDossierSeqRef = useRef(0);
  const activeNameRef = useRef(activeName);
  activeNameRef.current = activeName;
  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const [portableNotice, setPortableNotice] = useState<string>("");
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
        })
      );
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }, [activeSmiles, activeName, domainProfile, domainProfileExplicit, activeProjectId, recentCompounds]);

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

  const pushRecent = useCallback((smiles: string, name: string) => {
    setRecentCompounds((prev) => {
      const filtered = prev.filter((item) => item.smiles !== smiles);
      return [{ name: name || smiles.slice(0, 18), smiles }, ...filtered].slice(0, 8);
    });
  }, []);

  const handleSelectCompound = (
    smiles: string,
    name: string,
    targetTab: "profiler" | "pbpk" | "docking" | "leadlab" | "agent" = "profiler"
  ) => {
    setActiveSmiles(smiles);
    setActiveName(name);
    pushRecent(smiles, name);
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

  const handleAddToCompare = (smiles: string, name: string) => {
    setCompareSeeds((prev) => {
      if (prev.some((c) => c.smiles === smiles)) return prev;
      return [...prev, { name, smiles }];
    });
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
  const isDiscoveryTab = activeTab === "mollab_discovery";
  const isCompactWorkspace = isDoc2MolTab || isDiscoveryTab;

  return (
    <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-5">
      {/* Compact Compute & Data Store Telemetry Banner */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-emerald-300">
            {isDoc2MolTab
              ? "MolLab · Doc2Mol & Patent SAR Extractor"
              : isDiscoveryTab
              ? "MolLab · Wide-Net Hit Discovery"
              : "MolLab In Silico Discovery"}
          </span>
          {status && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
                status.cuda_available
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                  : "bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              <Cpu className="w-3 h-3" />
              {status.cuda_available
                ? `${status.gpu_name || "CUDA GPU"} · ADMET-AI Ready`
                : "CPU Mode · RDKit + SciPy PBPK"}
            </span>
          )}
          {!isCompactWorkspace && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
              <Database className="w-3 h-3 text-teal-400" />
              {IS_STANDALONE ? (
                <span className="text-amber-300 font-medium">Portable Offline · localStorage</span>
              ) : (
                <>
                  Dedicated Store: <code className="text-slate-200">mollab.db</code>
                </>
              )}
            </span>
          )}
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
          <button
            type="button"
            onClick={() => openDossierPack(activeProjectId)}
            title="Open printable Executive Dossier & Series Pack (HTML / Save PDF)"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 transition"
          >
            <FileText className="w-3 h-3" /> Dossier PDF
          </button>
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
          {!isCompactWorkspace && (
            <div className="text-[11px] text-slate-400 truncate max-w-md" title={`${activeName}: ${activeSmiles}`}>
              Active: <strong className="text-slate-200">{activeName}</strong>{" "}
              <span className="font-mono text-slate-500">
                ({activeSmiles.length > 24 ? `${activeSmiles.slice(0, 24)}…` : activeSmiles})
              </span>
            </div>
          )}
        </div>

        {!isCompactWorkspace && !IS_STANDALONE && domainProfile.startsWith("agro_") && (
          <div className="w-full pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="text-emerald-300 font-semibold mr-1">Crop Actives:</span>
            {EXAMPLE_AGRO_ACTIVES.map((ag) => (
              <button
                key={ag.name}
                type="button"
                onClick={() => {
                  setActiveSmiles(ag.smiles);
                  setActiveName(ag.name);
                  pushRecent(ag.smiles, ag.name);
                }}
                className={`px-2 py-0.5 rounded-md border transition ${
                  activeSmiles === ag.smiles
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200 font-semibold"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                }`}
              >
                {ag.name} <span className="text-slate-500">({ag.tag})</span>
              </button>
            ))}
          </div>
        )}

        {!isCompactWorkspace && IS_STANDALONE && portablePack && portablePack.quickPicks.length > 0 && (
          <div className="w-full pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="text-amber-300 font-semibold mr-1">
              Pack Compounds ({portablePack.quickPicks.length}):
            </span>
            {portablePack.quickPicks.map((pk) => {
              const isCurr = pk.smiles === activeSmiles;
              return (
                <button
                  key={pk.smiles}
                  type="button"
                  onClick={() => {
                    setActiveSmiles(pk.smiles);
                    setActiveName(pk.name);
                    pushRecent(pk.smiles, pk.name);
                  }}
                  className={`px-2 py-0.5 rounded-md border transition ${
                    isCurr
                      ? "bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  {pk.name}
                </button>
              );
            })}
            {portableNotice && (
              <span className="ml-auto text-emerald-300 font-medium">{portableNotice}</span>
            )}
          </div>
        )}

        {!isCompactWorkspace && recentCompounds.length > 1 && (
          <div className="w-full pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="text-slate-500 font-medium mr-1">Session Trail:</span>
            {recentCompounds.map((rc) => {
              const isCurr = rc.smiles === activeSmiles;
              return (
                <button
                  key={rc.smiles}
                  type="button"
                  onClick={() => {
                    if (COMPOUND_TABS.has(activeTab)) {
                      setActiveSmiles(rc.smiles);
                      setActiveName(rc.name);
                      pushRecent(rc.smiles, rc.name);
                    } else {
                      handleSelectCompound(rc.smiles, rc.name, "profiler");
                    }
                  }}
                  className={`px-2 py-0.5 rounded-md border transition ${
                    isCurr
                      ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200 font-semibold"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {rc.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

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
            onNavigateHash("#/mollab/compare");
          }}
          onOpenAgentPrompt={handleOpenAgentPrompt}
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
          onChangeActive={(s, n) => {
            setActiveSmiles(s);
            setActiveName(n);
            pushRecent(s, n);
          }}
          onOpenInPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenInDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onOpenInLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
          onOpenInAgent={(s, n) => handleSelectCompound(s, n, "agent")}
          onExplainInAgent={handleOpenAgentPrompt}
          onAddToCompare={handleAddToCompare}
          onOpenPbpkOverlay={handleOpenPbpkOverlay}
          onLibraryChanged={refreshProjects}
        />
      )}

      {activeTab === "mollab_docking" && (
        <DockingPage
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          learningMode={learningMode}
          onChangeActive={(s, n) => {
            setActiveSmiles(s);
            setActiveName(n);
            pushRecent(s, n);
          }}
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
          onChangeActive={(s, n) => {
            setActiveSmiles(s);
            setActiveName(n);
            pushRecent(s, n);
          }}
        />
      )}

      {activeTab === "mollab_compare" && (
        <ComparePage
          initialCompounds={compareSeeds}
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
          onChangeDomainProfile={handleSelectDomainProfile}
          projects={projects}
          activeProjectId={activeProjectId}
          incomingHandOff={pendingDiscoveryHandOff}
          onClearIncomingHandOff={() => setPendingDiscoveryHandOff(null)}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenInLeadLab={(s, n) => handleSelectCompound(s, n, "leadlab")}
          onSendHitsToCompare={(items) => {
            setCompareSeeds(items);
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
          onChangeActive={(s, n) => {
            setActiveSmiles(s);
            setActiveName(n);
            pushRecent(s, n);
          }}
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
            setPendingDiscoveryHandOff(opts);
            onNavigateHash("#/mollab/discovery");
          }}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onSendSeriesToCompare={(items) => {
            setCompareSeeds(items);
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
          onProjectsChanged={refreshProjects}
          onOpenProfiler={(s, n) => handleSelectCompound(s, n, "profiler")}
          onOpenPbpk={(s, n) => handleSelectCompound(s, n, "pbpk")}
          onOpenDocking={(s, n) => handleSelectCompound(s, n, "docking")}
          onSendProjectToCompare={(items) => {
            setCompareSeeds(items);
            onNavigateHash("#/mollab/compare");
          }}
        />
      )}
      </Suspense>
    </main>
  );
};
