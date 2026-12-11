import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  Box,
  Database,
  FileUp,
  FlaskConical,
  GitCompare,
  Home,
  Radar,
  Sparkles,
} from "lucide-react";
import { IS_STANDALONE } from "./apps/mollab/api";
import { MolLabApp } from "./apps/mollab/MolLabApp";
import { Sidebar } from "./core/components/Sidebar";
import type { AppNavItem } from "./core/types";

const SettingsPage = lazy(() =>
  import("./core/pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

const MOLLAB_NAV_ITEMS: AppNavItem[] = [
  { id: "mollab_home", label: "Home", hash: "#/mollab/home", icon: <Home className="w-4 h-4" /> },

  { id: "mollab_discovery", label: "Hit Discovery", hash: "#/mollab/discovery", icon: <Radar className="w-4 h-4" />, group: "DISCOVER" },
  { id: "mollab_doc2mol", label: "Patents & Doc2Mol", hash: "#/mollab/doc2mol", icon: <FileUp className="w-4 h-4" />, group: "DISCOVER" },
  { id: "mollab_literature", label: "Literature & Research", hash: "#/mollab/literature", icon: <BookOpen className="w-4 h-4" />, group: "DISCOVER" },

  { id: "mollab_profiler", label: "Profiler & Safety", hash: "#/mollab/profiler", icon: <FlaskConical className="w-4 h-4" />, group: "PROFILE" },
  { id: "mollab_docking", label: "Docking & Co-Fold", hash: "#/mollab/docking", icon: <Box className="w-4 h-4" />, group: "PROFILE" },
  { id: "mollab_pbpk", label: "PBPK Simulator", hash: "#/mollab/pbpk", icon: <Activity className="w-4 h-4" />, group: "PROFILE" },

  { id: "mollab_leadlab", label: "Lead Lab & Synthesis", hash: "#/mollab/leadlab", icon: <Sparkles className="w-4 h-4" />, group: "OPTIMIZE" },
  { id: "mollab_compare", label: "Analog Matrix", hash: "#/mollab/compare", icon: <GitCompare className="w-4 h-4" />, group: "OPTIMIZE" },

  { id: "mollab_library", label: "Library & Alerts", hash: "#/mollab/library", icon: <Database className="w-4 h-4" />, group: "WORKSPACE" },
  { id: "mollab_agent", label: "Discovery Agent", hash: "#/mollab/agent", icon: <Bot className="w-4 h-4" />, group: "WORKSPACE" },
];

const STANDALONE_TABS = new Set([
  "mollab_home",
  "mollab_discovery",
  "mollab_profiler",
  "mollab_docking",
  "mollab_pbpk",
  "mollab_compare",
  "mollab_library",
]);

function resolveRoute(hash: string, visibleNavItems: AppNavItem[]): { isSettings: boolean; tab: string } {
  const clean = (hash || "").split("?")[0].trim().replace(/\/+$/, "");
  if (!IS_STANDALONE && (clean === "#/settings" || clean === "#/system")) {
    return { isSettings: true, tab: "settings" };
  }
  if (clean === "" || clean === "#" || clean === "#/mollab") {
    return { isSettings: false, tab: "mollab_home" };
  }
  const exact = visibleNavItems.find((n) => n.hash === clean);
  if (exact) {
    return { isSettings: false, tab: exact.id };
  }
  const suffix = clean.replace(/^#\//, "");
  const alias = visibleNavItems.find((n) => n.hash === `#/mollab/${suffix}`);
  return { isSettings: false, tab: alias ? alias.id : "mollab_home" };
}

export function App() {
  const [hash, setHash] = useState<string>(() => window.location.hash || "");

  const visibleNavItems = useMemo(
    () =>
      IS_STANDALONE
        ? MOLLAB_NAV_ITEMS.filter((item) => STANDALONE_TABS.has(item.id))
        : MOLLAB_NAV_ITEMS,
    []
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
      ? "Settings — MolLab"
      : "MolLab — In Silico Molecule Discovery, ADMET-AI & PBPK";
  }, [route.isSettings]);

  return (
    <div className="min-h-screen flex bg-[#0b1120] text-slate-100">
      <Sidebar
        navItems={visibleNavItems}
        activeTab={route.tab}
        isSettingsActive={route.isSettings}
        isStandalone={IS_STANDALONE}
        onNavigateHash={navigateHash}
      />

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
              <SettingsPage />
            </Suspense>
          </main>
        ) : (
          <MolLabApp activeTab={route.tab} hash={hash} onNavigateHash={navigateHash} />
        )}
      </div>
    </div>
  );
}

export default App;
