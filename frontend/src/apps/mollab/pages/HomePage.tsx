import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  Box,
  Cpu,
  Database,
  FileUp,
  FlaskConical,
  GitCompare,
  PlayCircle,
  Radar,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import { coreApi } from "../../../core/api";
import type { SystemSettingsResponse } from "../../../core/types";
import { IS_STANDALONE, EXAMPLE_AGRO_ACTIVES, EXAMPLE_DRUGS, getPortablePackInfo, mollabApi } from "../api";
import { GUIDED_LABS } from "../learnData";
import type {
  CompoundRecord,
  DiscoveryRunSummary,
  Doc2MolExtractionSummary,
  DomainProfileId,
  GpuEnginesStatusResponse,
  HazardDatasetStatusItem,
  ProjectRecord,
} from "../types";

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
    targetTab: "profiler" | "docking" | "pbpk" | "leadlab" | "agent"
  ) => void;
  onStartWalkthrough?: () => void;
  onNavigateHash: (hash: string) => void;
}

function looksLikeSmiles(raw: string): boolean {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^chembl\d+$/i.test(s) || /^\d+$/.test(s)) return false;
  // Common SMILES structural punctuation (parentheses, ring digits, '=', '#', brackets, aromatic atoms)
  if (/[()\[\]=#@\\/]/.test(s) || /\d/.test(s)) return true;
  return /^[BCNOFPSIcbnops]+$/.test(s) && s.length >= 2;
}

const formatCompoundLabel = (name: string): string => {
  const parts = name.split(":").map((p) => p.trim());
  if (parts.length === 2 && parts[0] && parts[0].toLowerCase() === parts[1].toLowerCase()) {
    return parts[0];
  }
  return name;
};

export const HomePage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile,
  onChangeDomainProfile: _onChangeDomainProfile,
  projects,
  recentCompounds,
  onOpenMolecule,
  onStartWalkthrough,
  onNavigateHash,
}) => {
  const [queryInput, setQueryInput] = useState(activeSmiles);
  const [resolving, setResolving] = useState(false);
  const [launchErr, setLaunchErr] = useState<string | null>(null);

  const [savedCompounds, setSavedCompounds] = useState<CompoundRecord[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRunSummary[]>([]);
  const [doc2molRuns, setDoc2molRuns] = useState<Doc2MolExtractionSummary[]>([]);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [datasets, setDatasets] = useState<HazardDatasetStatusItem[]>([]);
  const [sysSettings, setSysSettings] = useState<SystemSettingsResponse | null>(null);

  const portablePack = IS_STANDALONE ? getPortablePackInfo() : null;

  useEffect(() => {
    setQueryInput(activeSmiles);
  }, [activeSmiles]);

  useEffect(() => {
    let cancelled = false;
    const tasks = [
      mollabApi.listCompounds(null, "").then((rows) => {
        if (!cancelled) setSavedCompounds(rows.slice(0, 6));
      }),
      mollabApi.listDiscoveryRuns(5).then((rows) => {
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
            mollabApi.listDoc2MolExtractions(4).then((rows) => {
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

  const handleLaunchMolecule = async (targetTab: "profiler" | "docking" | "leadlab") => {
    const clean = queryInput.trim();
    if (!clean) return;
    setLaunchErr(null);

    if (clean === activeSmiles.trim()) {
      onOpenMolecule(activeSmiles, activeName, targetTab);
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
  const quickPicks = IS_STANDALONE && portablePack && portablePack.quickPicks.length > 0
    ? portablePack.quickPicks.slice(0, 5).map((q) => ({ name: q.name, smiles: q.smiles }))
    : isAgro
    ? EXAMPLE_AGRO_ACTIVES.slice(0, 5).map((a) => ({ name: a.name, smiles: a.smiles }))
    : EXAMPLE_DRUGS.slice(0, 5).map((d) => ({ name: d.name, smiles: d.smiles }));

  const totalDbRows = datasets.reduce((acc, d) => acc + (d.row_count || 0), 0);
  const moaCount = datasets.find((d) => d.dataset_key === "agro_moa")?.row_count ?? 0;

  return (
    <div className="space-y-5 text-xs">
      {/* Hero Launchpad */}
      <div className="bg-gradient-to-br from-[#0d1424] via-[#0e1729] to-[#0d1f26] border border-emerald-500/25 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100 flex flex-wrap items-center gap-2.5">
              <FlaskConical className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>MolLab · Molecule Learning Center</span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full leading-none bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10.5px] font-semibold">
                Educational Sandbox
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Explore how crop-protection and therapeutic molecules work — inspect Modes of Action (HRAC / FRAC / IRAC), target-site resistance mutations, ADMET, PBPK, and regulatory safety concepts in a local sandbox.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/55 text-cyan-100 text-xs font-semibold transition shadow-sm shadow-cyan-950/40 shrink-0"
            >
              <PlayCircle className="w-4 h-4 text-cyan-300" />
              <span>Live Walkthrough</span>
            </button>
          )}
        </div>

        {/* Quick Molecule Input & Jump Buttons */}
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
              placeholder={
                IS_STANDALONE
                  ? "Select a packed compound SMILES..."
                  : "Enter SMILES, compound name (e.g. Mesotrione, 2,4-D), PubChem CID, or ChEMBL ID..."
              }
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950/90 border border-slate-700 focus:border-emerald-500 focus:outline-none text-slate-100 font-mono text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={resolving}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {resolving ? "Resolving..." : "Profile & Safety"}
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleLaunchMolecule("docking")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50"
          >
            <Box className="w-3.5 h-3.5" />
            Dock Target
          </button>
          {!IS_STANDALONE && (
            <button
              type="button"
              disabled={resolving}
              onClick={() => void handleLaunchMolecule("leadlab")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Lead Lab
            </button>
          )}
        </form>

        {launchErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {launchErr}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-1">Quick examples:</span>
          {quickPicks.map((item) => (
            <button
              key={item.smiles}
              type="button"
              onClick={() => {
                setQueryInput(item.smiles);
                onOpenMolecule(item.smiles, item.name, "profiler");
              }}
              className="px-2.5 py-1 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500/45 text-slate-300 hover:text-emerald-200 transition"
            >
              {item.name}
            </button>
          ))}
        </div>

        {/* Learning Center Shortcuts */}
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-amber-300 font-semibold mr-1">Start Learning:</span>
          <button
            type="button"
            onClick={() => onNavigateHash("#/mollab/learn?tab=labs")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold transition"
          >
            <span>Guided Labs ({GUIDED_LABS.length})</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateHash("#/mollab/learn?tab=playground")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold transition"
          >
            <Sparkles className="w-3 h-3" />
            <span>Mutate &amp; Learn Playground</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateHash("#/mollab/learn?tab=atlas")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold transition"
          >
            <BookOpen className="w-3 h-3" />
            <span>Concept Atlas</span>
          </button>
        </div>
      </div>

      {/* 4 R&D Funnel Launch Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-[#0d1424] border border-slate-800 hover:border-emerald-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold uppercase text-emerald-300">
                1 · Discover
              </span>
              <Radar className="w-4 h-4 text-emerald-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Find &amp; Hop New Actives</h2>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Screen BRICS scaffold hops, ChEMBL analogs, and custom libraries with OOD Novel-MoA scoring, Conformal 90% QSAR intervals, R-group cliffs, and PMT/TFA/EU hard gates.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/discovery")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold text-[11px]"
            >
              <span>Hit Discovery</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/doc2mol")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
              >
                <FileUp className="w-3 h-3" />
                <span>Patents &amp; Doc2Mol</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-[#0d1424] border border-slate-800 hover:border-cyan-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-bold uppercase text-cyan-300">
                2 · Profile
              </span>
              <FlaskConical className="w-4 h-4 text-cyan-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">MoA &amp; Regulatory Safety</h2>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Run 38-class ML + 3D USRCAT MoA prediction, ChEMBL cross-species IC50 selectivity, Tier-1 soil/aquatic/bee exposure, degradate trap trees, ADMET-AI, and PBPK.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/profiler")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px]"
            >
              <span>Profiler &amp; Safety</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/pbpk")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
            >
              <Activity className="w-3 h-3" />
              <span>PBPK</span>
            </button>
          </div>
        </div>

        <div className="bg-[#0d1424] border border-slate-800 hover:border-amber-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold uppercase text-amber-300">
                3 · Bind &amp; Resist
              </span>
              <Box className="w-4 h-4 text-amber-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">3D Docking &amp; TSR Resistance</h2>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Dock across 11 herbicide/fungicide/insecticide targets &amp; 8 human off-targets, scan WT vs. TSR mutant pockets (ΔΔG), and validate Boltz-2 selectivity pairs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/docking")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-[11px]"
            >
              <span>Docking &amp; Co-Fold</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/literature")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
              >
                <BookOpen className="w-3 h-3" />
                <span>Literature</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-[#0d1424] border border-slate-800 hover:border-violet-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 transition">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-[10px] font-bold uppercase text-violet-300">
                4 · Optimize
              </span>
              <Sparkles className="w-4 h-4 text-violet-400" />
            </div>
            <h2 className="text-sm font-bold text-slate-100">Lead Lab &amp; Synthesis</h2>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Evolve regulatory-safe analogs with closed-loop MPO, plan retrosynthesis routes, compare SAR series, or run multi-tool workflows via the Discovery Agent.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/leadlab")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-semibold text-[11px]"
              >
                <span>Lead Lab</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/compare")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
            >
              <GitCompare className="w-3 h-3" />
              <span>Analog Matrix</span>
            </button>
            {!IS_STANDALONE && (
              <button
                type="button"
                onClick={() => onNavigateHash("#/mollab/agent")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
              >
                <Bot className="w-3 h-3" />
                <span>Agent</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Resume Recent Work */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <span>
                Saved Library Compounds ({projects.length} project{projects.length === 1 ? "" : "s"})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/library")}
              className="text-[11px] text-cyan-300 hover:underline"
            >
              Open Library &amp; Alerts →
            </button>
          </div>

          {savedCompounds.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {savedCompounds.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenMolecule(c.canonical_smiles, c.name, "profiler")}
                  className="text-left bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/45 rounded-lg p-2.5 flex items-center gap-3 transition"
                >
                  {c.svg ? (
                    <div
                      className="w-16 h-12 rounded bg-white p-1 border border-slate-700 shrink-0 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: c.svg }}
                    />
                  ) : (
                    <div className="w-16 h-12 rounded bg-slate-950 border border-slate-800 shrink-0 flex items-center justify-center text-slate-600">
                      <FlaskConical className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-100 truncate">
                      {formatCompoundLabel(c.name)}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{c.project_name || "Workspace"}</div>
                    <div className="text-[10px] text-emerald-300 font-mono mt-0.5">
                      MW {c.mw} · cLogP {c.clogp}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : recentCompounds.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {recentCompounds.map((rc) => (
                <button
                  key={rc.smiles}
                  type="button"
                  onClick={() => onOpenMolecule(rc.smiles, rc.name, "profiler")}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200"
                >
                  {rc.name}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-slate-400 py-4 text-center bg-slate-900/40 rounded-lg border border-slate-800/70">
              No saved library compounds yet — profile any molecule above and click{" "}
              <strong className="text-slate-200">Save to Library</strong>.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Radar className="w-4 h-4 text-cyan-400" />
              <span>Recent Campaigns &amp; Extractions</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigateHash("#/mollab/discovery")}
              className="text-[11px] text-cyan-300 hover:underline"
            >
              Open Discovery →
            </button>
          </div>

          <div className="space-y-2">
            {discoveryRuns.map((run) => (
              <button
                key={`run-${run.id}`}
                type="button"
                onClick={() => onNavigateHash("#/mollab/discovery")}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 flex items-center justify-between gap-2 transition"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-100 truncate">{run.run_name}</div>
                  <div className="text-[10px] text-slate-400">
                    Discovery · {run.domain_profile} · {run.returned_count} hits from {run.input_count} inputs
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            ))}

            {doc2molRuns.map((doc) => (
              <button
                key={`doc-${doc.id}`}
                type="button"
                onClick={() => onNavigateHash("#/mollab/doc2mol")}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-violet-500/40 flex items-center justify-between gap-2 transition"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-violet-200 truncate">{doc.document_title}</div>
                  <div className="text-[10px] text-slate-400">
                    Doc2Mol ({doc.source_type}) · {doc.validated_count} validated compounds
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            ))}

            {discoveryRuns.length === 0 && doc2molRuns.length === 0 && (
              <div className="text-slate-400 py-4 text-center bg-slate-900/40 rounded-lg border border-slate-800/70">
                No Wide-Net Discovery or Doc2Mol runs saved yet. Launch a screen from{" "}
                <button
                  type="button"
                  onClick={() => onNavigateHash("#/mollab/discovery")}
                  className="text-emerald-300 hover:underline"
                >
                  Hit Discovery
                </button>
                .
              </div>
            )}
          </div>
        </div>
      </div>

      {/* System & Dataset Readiness Strip */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[11px]">
        {IS_STANDALONE ? (
          <div className="flex flex-wrap items-center gap-2 text-slate-300">
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold">
              Portable Offline Pack
            </span>
            <span>
              Includes {portablePack?.meta.compound_count ?? 0} pre-computed compound profile(s), interactive tier-1 exposure simulator, and localStorage workspace persistence.
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                {gpuStatus?.cuda_available
                  ? `${gpuStatus.gpu_name || "GPU"} (${gpuStatus.vram_free_gb ?? gpuStatus.vram_gb ?? "?"} GB free)`
                  : "CPU Mode"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200">
                <Bot className="w-3.5 h-3.5 text-cyan-400" />
                {sysSettings?.llm_provider === "local_openai"
                  ? `Local LLM: ${sysSettings.local_llm_model || "llama-server"}`
                  : `Gemini: ${sysSettings?.gemini_model || "gemini-3.5-flash-lite"}`}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200">
                <Box className="w-3.5 h-3.5 text-violet-400" />
                Boltz-2: {gpuStatus?.boltz_installed ? "Local CLI Ready" : "YAML Export Ready"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200">
                <Database className="w-3.5 h-3.5 text-amber-400" />
                {totalDbRows.toLocaleString()} rows · {moaCount.toLocaleString()} MoA
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateHash("#/settings")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold shrink-0 whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5" />
              Configure Models &amp; Data
            </button>
          </>
        )}
      </div>
    </div>
  );
};
