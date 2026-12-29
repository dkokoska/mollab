import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookMarked,
  BookOpen,
  Bot,
  Box,
  Brain,
  Database,
  FlaskConical,
  GitCompare,
  GraduationCap,
  Home,
  Lock,
  Orbit,
  Radar,
  Scale,
  Sparkles,
  Waves,
  Zap,
} from "lucide-react";
import { IS_STANDALONE } from "./apps/mollab/api";
import { MolLabApp } from "./apps/mollab/MolLabApp";
import pkg from "../package.json";
import { Sidebar } from "./core/components/Sidebar";
import { parseSettingsTabFromHash } from "./core/pages/settings/shared";
import type { AppNavItem } from "./core/types";

const SettingsPage = lazy(() =>
  import("./core/pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

const MOLLAB_NAV_ITEMS: AppNavItem[] = [
  { id: "mollab_home", label: "Home", hash: "#/mollab/home", icon: <Home className="w-4 h-4" /> },
  { id: "mollab_learn", label: "Learning Center", hash: "#/mollab/learn", icon: <GraduationCap className="w-4 h-4" />, group: "LEARN" },

  { id: "mollab_spectra", label: "Analytical & Spectra", hash: "#/mollab/spectra", icon: <Waves className="w-4 h-4" />, group: "EXPLORE" },
  { id: "mollab_physorg", label: "3D Physical Organic", hash: "#/mollab/physorg", icon: <Orbit className="w-4 h-4" />, group: "EXPLORE" },
  { id: "mollab_reactions", label: "Reactions & Reactivity", hash: "#/mollab/reactions", icon: <Zap className="w-4 h-4" />, group: "EXPLORE" },
  { id: "mollab_bench", label: "Bench & Equilibria", hash: "#/mollab/bench", icon: <Scale className="w-4 h-4" />, group: "EXPLORE" },

  { id: "mollab_literature", label: "Literature & Patents", hash: "#/mollab/literature", icon: <BookOpen className="w-4 h-4" />, group: "DISCOVER" },
  { id: "mollab_discovery", label: "Hit Discovery", hash: "#/mollab/discovery", icon: <Radar className="w-4 h-4" />, group: "DISCOVER" },

  { id: "mollab_profiler", label: "Profiler & Safety", hash: "#/mollab/profiler", icon: <FlaskConical className="w-4 h-4" />, group: "PROFILE" },
  { id: "mollab_docking", label: "Docking & Co-Fold", hash: "#/mollab/docking", icon: <Box className="w-4 h-4" />, group: "PROFILE" },
  { id: "mollab_pbpk", label: "PBPK & Biokinetics", hash: "#/mollab/pbpk", icon: <Activity className="w-4 h-4" />, group: "PROFILE" },

  { id: "mollab_compare", label: "Analog Matrix", hash: "#/mollab/compare", icon: <GitCompare className="w-4 h-4" />, group: "OPTIMIZE" },
  { id: "mollab_qsar", label: "QSAR & ML Models", hash: "#/mollab/qsar", icon: <Brain className="w-4 h-4" />, group: "OPTIMIZE" },
  { id: "mollab_leadlab", label: "Lead Lab & Synthesis", hash: "#/mollab/leadlab", icon: <Sparkles className="w-4 h-4" />, group: "OPTIMIZE" },

  { id: "mollab_library", label: "Library & Datasets", hash: "#/mollab/library", icon: <Database className="w-4 h-4" />, group: "WORKSPACE" },
  { id: "mollab_notebook", label: "Lab Notebook", hash: "#/mollab/notebook", icon: <BookMarked className="w-4 h-4" />, group: "WORKSPACE" },
  { id: "mollab_agent", label: "Discovery Agent", hash: "#/mollab/agent", icon: <Bot className="w-4 h-4" />, group: "WORKSPACE" },
];

const STANDALONE_TABS = new Set([
  "mollab_home",
  "mollab_learn",
  "mollab_spectra",
  "mollab_physorg",
  "mollab_reactions",
  "mollab_bench",
  "mollab_discovery",
  "mollab_profiler",
  "mollab_docking",
  "mollab_pbpk",
  "mollab_compare",
  "mollab_qsar",
  "mollab_leadlab",
  "mollab_library",
  "mollab_notebook",
]);

function resolveRoute(hash: string, visibleNavItems: AppNavItem[]): { isSettings: boolean; tab: string } {
  const clean = (hash || "").split("?")[0].trim().replace(/\/+$/, "");
  if (!IS_STANDALONE && (clean === "#/settings" || clean === "#/system")) {
    return { isSettings: true, tab: "settings" };
  }
  if (clean === "" || clean === "#" || clean === "#/mollab") {
    return { isSettings: false, tab: "mollab_home" };
  }
  if (clean === "#/mollab/doc2mol" || clean === "#/doc2mol") {
    return { isSettings: false, tab: IS_STANDALONE ? "mollab_home" : "mollab_literature" };
  }
  const exact = visibleNavItems.find((n) => n.hash === clean);
  if (exact) {
    return { isSettings: false, tab: exact.id };
  }
  const suffix = clean.replace(/^#\//, "");
  const alias = visibleNavItems.find((n) => n.hash === `#/mollab/${suffix}`);
  return { isSettings: false, tab: alias ? alias.id : "mollab_home" };
}

const LEARNING_MODE_STORAGE_KEY = "mollab_learning_mode_v1";

export function App() {
  const [hash, setHash] = useState<string>(() => window.location.hash || "");
  const [accessState, setAccessState] = useState<{
    checked: boolean;
    protected: boolean;
    unlocked: boolean;
  }>(() => ({
    checked: IS_STANDALONE,
    protected: false,
    unlocked: true,
  }));
  const [accessTokenInput, setAccessTokenInput] = useState<string>("");
  const [accessError, setAccessError] = useState<string>("");
  const [accessSubmitting, setAccessSubmitting] = useState<boolean>(false);
  const [learningMode, setLearningMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(LEARNING_MODE_STORAGE_KEY);
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });

  const toggleLearningMode = useCallback(() => {
    setLearningMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LEARNING_MODE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const visibleNavItems = useMemo(
    () =>
      IS_STANDALONE
        ? MOLLAB_NAV_ITEMS.filter((item) => STANDALONE_TABS.has(item.id))
        : MOLLAB_NAV_ITEMS,
    []
  );

  useEffect(() => {
    if (IS_STANDALONE) return;
    let cancelled = false;
    fetch("/api/system/access-status", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && typeof data.protected === "boolean") {
          setAccessState({
            checked: true,
            protected: Boolean(data.protected),
            unlocked: Boolean(data.unlocked),
          });
        } else {
          setAccessState({ checked: true, protected: false, unlocked: true });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccessState({ checked: true, protected: false, unlocked: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUnlockSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const token = accessTokenInput.trim();
      if (!token) {
        setAccessError("Enter the MolLab access token.");
        return;
      }
      setAccessSubmitting(true);
      setAccessError("");
      try {
        const res = await fetch("/api/system/access-unlock", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        if (!res.ok) {
          setAccessError("Invalid access token.");
          return;
        }
        setAccessTokenInput("");
        setAccessState({ checked: true, protected: true, unlocked: true });
      } catch {
        setAccessError("Could not reach MolLab server.");
      } finally {
        setAccessSubmitting(false);
      }
    },
    [accessTokenInput]
  );

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash || "");
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [hash]);

  const route = useMemo(() => resolveRoute(hash, visibleNavItems), [hash, visibleNavItems]);

  const navigateHash = useCallback((targetHash: string) => {
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setHash(targetHash);
    }
  }, []);

  useEffect(() => {
    document.title = route.isSettings
      ? "Settings — Molecule Learning Center (MolLab)"
      : "Molecule Learning Center — MolLab (Educational Sandbox)";
  }, [route.isSettings]);

  if (!IS_STANDALONE && !accessState.checked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b1120] text-slate-400 text-xs">
        Checking MolLab access...
      </div>
    );
  }

  if (!IS_STANDALONE && accessState.protected && !accessState.unlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b1120] text-slate-100 p-4">
        <form
          onSubmit={handleUnlockSubmit}
          className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#0d1424] p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-100">MolLab Access Token</h1>
              <p className="text-[11px] text-slate-400">Enter token to unlock this instance.</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <input
              type="password"
              value={accessTokenInput}
              onChange={(e) => setAccessTokenInput(e.target.value)}
              placeholder="Access token"
              autoFocus
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            {accessError && (
              <p className="text-[11px] text-rose-400">{accessError}</p>
            )}
          </div>
          <button
            type="submit"
            disabled={accessSubmitting}
            className="w-full rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 px-3 py-2 text-xs font-semibold text-white transition"
          >
            {accessSubmitting ? "Unlocking..." : "Unlock MolLab"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0b1120] text-slate-100">
      {IS_STANDALONE ? (
        <header
          data-testid="live-browser-demo-banner"
          className="sticky top-0 z-40 min-h-[38px] bg-gradient-to-r from-[#091224] via-[#0e1f36] to-[#091224] border-b border-cyan-500/35 px-3 lg:px-5 py-1.5 text-[11px] text-cyan-100/95 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {typeof window !== "undefined" && window.location.pathname.startsWith("/demo") && (
              <a
                href="/"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-200 transition shrink-0"
                title="Back to MolLab home page"
              >
                &larr; Home
              </a>
            )}
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-bold tracking-wide text-[10px] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
              MOLLAB DEMO
            </span>
            <span className="truncate text-slate-200/95">
              All {visibleNavItems.length} workbenches run in-browser (
              <code className="px-1 py-0.5 rounded bg-slate-900/80 text-cyan-200 text-[10px]">localStorage</code>
              ) · Self-host{" "}
              <a
                href="https://github.com/dkokoska/mollab"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-cyan-300 underline decoration-cyan-400/60 hover:text-white transition"
              >
                dkokoska/mollab
              </a>{" "}
              for RDKit, GFN2-xTB, OpenMM MD &amp; Docking.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLearningMode}
              title="Toggle plain-English chemistry takeaways across Profiler, PBPK, Docking & Discovery"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10.5px] font-semibold transition ${
                learningMode
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : "bg-slate-900/90 border-slate-700 text-slate-400 hover:text-slate-200"
              }`}
            >
              <GraduationCap className="w-3 h-3" />
              <span>Learning Mode: {learningMode ? "ON" : "OFF"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  window.localStorage.removeItem("mollab_portable_state_v1");
                  window.localStorage.removeItem("mollab_portable_notebook_v1");
                  window.localStorage.removeItem("mollab_learn_progress_v1");
                } catch {
                  // ignore storage errors
                }
                window.location.reload();
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-200 transition shrink-0 text-[10.5px] font-semibold"
              title="Clear saved browser demo state and reload defaults"
            >
              Reset Demo
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-40 min-h-[36px] bg-gradient-to-r from-[#091224] via-[#0f1d32] to-[#091224] border-b border-amber-500/30 px-3 lg:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-bold tracking-wide text-amber-200">
              Molecule Learning Center
            </span>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-semibold">
              Non-Commercial Educational Sandbox
            </span>
            <span className="text-slate-400 hidden sm:inline">
              Personal open-source learning environment — not a commercial product.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-[10.5px] text-slate-400 hidden xl:inline">
              For learning &amp; exploratory modeling only · Not for regulatory or clinical decisions
            </span>
            <button
              type="button"
              onClick={toggleLearningMode}
              title="Toggle plain-English chemistry takeaways across Profiler, PBPK, Docking & Discovery"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10.5px] font-semibold transition ${
                learningMode
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : "bg-slate-900/90 border-slate-700 text-slate-400 hover:text-slate-200"
              }`}
            >
              <GraduationCap className="w-3 h-3" />
              <span>Learning Mode: {learningMode ? "ON" : "OFF"}</span>
            </button>
          </div>
        </header>
      )}

      <div className="flex-1 flex min-w-0">
        <Sidebar
          navItems={visibleNavItems}
          activeTab={route.tab}
          isSettingsActive={route.isSettings}
          activeSettingsTab={
            route.isSettings ? parseSettingsTabFromHash(hash) ?? "ai" : null
          }
          isStandalone={IS_STANDALONE}
          onNavigateHash={navigateHash}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 flex flex-col min-w-0">
            {route.isSettings ? (
              <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
                <Suspense
                  fallback={
                    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                      Loading settings...
                    </div>
                  }
                >
                  <SettingsPage hash={hash} onNavigateHash={navigateHash} />
                </Suspense>
              </main>
            ) : (
              <MolLabApp
                activeTab={route.tab}
                hash={hash}
                onNavigateHash={navigateHash}
                learningMode={learningMode}
                onToggleLearningMode={toggleLearningMode}
              />
            )}
          </div>

          <footer className="mt-auto border-t border-slate-800/80 bg-[#090f1d] px-4 lg:px-6 py-2.5 text-[10.5px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>MolLab.org · Powered by open-source MolLab</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[10px] text-slate-400">
                v{pkg.version}
              </span>
              <span>· Apache 2.0 educational sandbox only.</span>
            </span>
            <div className="flex flex-wrap items-center gap-3.5">
              <a href="https://cogworks.live" target="_blank" rel="noopener noreferrer" className="hover:text-slate-200 transition-colors">
                CogWorks
              </a>
              <a href="https://mollab.org" className="hover:text-slate-200 transition-colors">
                MolLab
              </a>
              <a href="https://intelbriefs.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-200 transition-colors">
                IntelBriefs
              </a>
              <a href="https://alphasportal.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-200 transition-colors">
                AlphasPortal
              </a>
              <a href="https://thedude.page" target="_blank" rel="noopener noreferrer" className="hover:text-slate-200 transition-colors">
                The Dude Page
              </a>
              <a href="https://github.com/dkokoska/mollab" target="_blank" rel="noopener noreferrer" className="hover:text-slate-200 transition-colors">
                GitHub
              </a>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default App;
