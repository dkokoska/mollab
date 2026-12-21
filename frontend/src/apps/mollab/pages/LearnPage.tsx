import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Bot,
  CheckCircle2,
  Circle,
  Compass,
  FlaskConical,
  GitBranch,
  GitCompare,
  GraduationCap,
  LayoutGrid,
  Lightbulb,
  PlayCircle,
  RotateCcw,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { IS_STANDALONE, mollabApi } from "../api";
import { REAL_WORLD_CASE_STUDIES } from "../caseStudiesData";
import { WatchReadStrip } from "../components/WatchReadStrip";
import { MOLLAB_GLOSSARY } from "../glossary";
import { ATLAS_CATEGORIES, GUIDED_LABS, PLATFORM_CAPABILITY_STAGES, PLAYGROUND_SEEDS } from "../learnData";
import type { LabActionSpec } from "../learnData";
import { PATHWAY_MOA_MAP } from "../pathwayData";
import { getWatchReadForLab } from "../watchReadData";
import { CaseStudiesTab } from "./learn/CaseStudiesTab";
import { DiscoveryConnectionTab } from "./learn/DiscoveryConnectionTab";
import { PathwayMapTab } from "./learn/PathwayMapTab";
import { PlatformMapTab } from "./learn/PlatformMapTab";
import type { LearnAudience } from "./learn/PlatformMapTab";
import type { CompareRow, DomainProfileId } from "../types";

const LEARN_PROGRESS_KEY = "mollab_learn_progress_v1";
const LEARN_AUDIENCE_KEY = "mollab_learn_audience_v1";
const TOTAL_CAPABILITIES = PLATFORM_CAPABILITY_STAGES.reduce((acc, s) => acc + s.items.length, 0);

function loadLearnAudience(): LearnAudience {
  try {
    const v = window.localStorage.getItem(LEARN_AUDIENCE_KEY);
    if (v === "plain" || v === "chemist" || v === "dual") return v;
  } catch {
    // ignore storage errors
  }
  return "dual";
}
const DIFFICULTY_RANK: Record<string, number> = {
  Beginner: 0,
  Intermediate: 1,
  Advanced: 2,
};
const ORDERED_GUIDED_LABS = [...GUIDED_LABS].sort(
  (a, b) => (DIFFICULTY_RANK[a.level] ?? 99) - (DIFFICULTY_RANK[b.level] ?? 99)
);

type LearnSubTab = "connection" | "capabilities" | "cases" | "pathways" | "labs" | "playground" | "atlas";

interface Props {
  initialSubTab?: LearnSubTab;
  domainProfile: DomainProfileId;
  onChangeDomainProfile: (profile: DomainProfileId) => void;
  onOpenMolecule: (
    smiles: string,
    name: string,
    tab:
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
      | "bench"
  ) => void;
  onSendToCompare: (items: { name: string; smiles: string }[]) => void;
  onOpenAgentPrompt: (prompt: string, smiles?: string, name?: string) => void;
  onOpenLibraryTab?: (subView: "library" | "harvest" | "notebook" | "alerts" | "datasets" | "assays" | "iuclid" | "qsar") => void;
  onOpenStructureOcr?: () => void;
  onOpenStarterDeck?: () => void;
  onStartWalkthrough?: () => void;
  onNavigateHash: (hash: string) => void;
}

const LEVEL_STYLES: Record<string, string> = {
  Beginner: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  Intermediate: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  Advanced: "bg-amber-500/15 border-amber-500/40 text-amber-200",
};

function fmtSigned(val: number | null | undefined, digits = 2, suffix = ""): string {
  if (val == null || Number.isNaN(val)) return "—";
  const rounded = Number(val.toFixed(digits));
  const prefix = rounded > 0 ? "+" : "";
  return `${prefix}${rounded}${suffix}`;
}

export const LearnPage: React.FC<Props> = ({
  initialSubTab = "connection",
  domainProfile,
  onChangeDomainProfile,
  onOpenMolecule,
  onSendToCompare,
  onOpenAgentPrompt,
  onOpenLibraryTab,
  onOpenStructureOcr,
  onOpenStarterDeck,
  onStartWalkthrough,
  onNavigateHash,
}) => {
  const [subTab, setSubTab] = useState<LearnSubTab>(initialSubTab);
  const [focusStageId, setFocusStageId] = useState<string | null>(null);
  const [audience, setAudience] = useState<LearnAudience>(() => loadLearnAudience());

  // Sync sub-tab when navigated via URL query (?tab=connection|capabilities|pathways|labs|playground|atlas)
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // ── Tab 1: Guided Labs state ───────────────────────────────────────────────
  const [labTrack, setLabTrack] = useState<"all" | "explore" | "agro" | "pharma" | "ml3d">("all");
  const [activeLabId, setActiveLabId] = useState<string>(ORDERED_GUIDED_LABS[0].id);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(LEARN_PROGRESS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const [expandedTakeaways, setExpandedTakeaways] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify(completedSteps));
    } catch {
      // ignore storage quota errors
    }
  }, [completedSteps]);

  const filteredGuidedLabs = useMemo(() => {
    if (labTrack === "all") return ORDERED_GUIDED_LABS;
    return ORDERED_GUIDED_LABS.filter((lab) => {
      const t = lab.domainTag.toLowerCase();
      if (labTrack === "explore") return t.includes("explore") || t.includes("discover");
      if (labTrack === "agro") return t.includes("crop") || t.includes("agro") || t.includes("field") || t.includes("fate");
      if (labTrack === "pharma")
        return (
          t.includes("safety") ||
          t.includes("fate") ||
          t.includes("pharmacokinetics") ||
          t.includes("discovery") ||
          t.includes("regulatory")
        );
      return t.includes("3d") || t.includes("qsar") || t.includes("workspace");
    });
  }, [labTrack]);

  const activeLab = useMemo(
    () =>
      filteredGuidedLabs.find((l) => l.id === activeLabId) ??
      filteredGuidedLabs[0] ??
      ORDERED_GUIDED_LABS[0],
    [filteredGuidedLabs, activeLabId]
  );

  const totalSteps = useMemo(
    () => GUIDED_LABS.reduce((acc, lab) => acc + lab.steps.length, 0),
    []
  );
  const totalDone = useMemo(
    () => GUIDED_LABS.reduce((acc, lab) => acc + lab.steps.filter((s) => completedSteps[s.id]).length, 0),
    [completedSteps]
  );

  const toggleStepDone = (stepId: string) => {
    setCompletedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  // ── Tab 2: Mutate & Learn Playground state ─────────────────────────────────
  const [seedId, setSeedId] = useState<string>(PLAYGROUND_SEEDS[0].id);
  const activeSeed = useMemo(
    () => PLAYGROUND_SEEDS.find((s) => s.id === seedId) ?? PLAYGROUND_SEEDS[0],
    [seedId]
  );
  const [mutId, setMutId] = useState<string>(PLAYGROUND_SEEDS[0].mutations[0].id);
  const activeMutation = useMemo(
    () =>
      activeSeed.mutations.find((m) => m.id === mutId) ?? activeSeed.mutations[0],
    [activeSeed, mutId]
  );

  const [pgLoading, setPgLoading] = useState(false);
  const [pgNote, setPgNote] = useState<string | null>(null);
  const [pgParentRow, setPgParentRow] = useState<CompareRow | null>(null);
  const [pgMutRow, setPgMutRow] = useState<CompareRow | null>(null);
  const pgSeqRef = useRef(0);

  const evaluateMutation = useCallback(
    async (seed = activeSeed, mut = activeMutation) => {
      const seq = ++pgSeqRef.current;
      setPgLoading(true);
      setPgNote(null);
      try {
        const res = await mollabApi.compare({
          compounds: [
            { name: seed.name, smiles: seed.smiles },
            { name: mut.mutatedName, smiles: mut.mutatedSmiles },
          ],
          reference_index: 0,
          include_admet: !IS_STANDALONE,
          include_pbpk: false,
          domain_profile: seed.domain || domainProfile,
        });
        if (seq !== pgSeqRef.current) return;
        const pRow = res.rows[0] ?? null;
        const mRow = res.rows[1] ?? null;
        setPgParentRow(pRow);
        setPgMutRow(mRow);
        if (IS_STANDALONE && (!pRow || !mRow)) {
          setPgNote(
            "Offline Portable Pack only bundles selected reference structures; the mechanistic explanation card below applies to this swap."
          );
        } else if (res.errors.length > 0 && !mRow) {
          setPgNote(res.errors[0]);
        }
      } catch (e) {
        if (seq !== pgSeqRef.current) return;
        setPgParentRow(null);
        setPgMutRow(null);
        setPgNote(
          IS_STANDALONE
            ? "Offline Portable Pack does not run live RDKit descriptor calculation on unbundled mutations; inspect the chemistry lesson below or run the full local MolLab server for live delta scoring."
            : e instanceof Error
            ? e.message
            : "Could not score mutation live."
        );
      } finally {
        if (seq === pgSeqRef.current) {
          setPgLoading(false);
        }
      }
    },
    [activeSeed, activeMutation, domainProfile]
  );

  useEffect(() => {
    if (subTab === "playground") {
      void evaluateMutation(activeSeed, activeMutation);
    }
  }, [subTab, activeSeed, activeMutation, evaluateMutation]);

  const handleLaunchAction = (action: LabActionSpec, stepId?: string) => {
    if (stepId) {
      setExpandedTakeaways((prev) => ({ ...prev, [stepId]: true }));
    }
    if (action.domain) {
      onChangeDomainProfile(action.domain);
    }
    if (action.type === "playground") {
      if (action.playgroundSeedId) {
        const foundSeed = PLAYGROUND_SEEDS.find((s) => s.id === action.playgroundSeedId);
        if (foundSeed) {
          setSeedId(foundSeed.id);
          const foundMut = foundSeed.mutations.find((m) => m.id === action.playgroundMutId) ?? foundSeed.mutations[0];
          setMutId(foundMut.id);
        }
      }
      setSubTab("playground");
      return;
    }
    if (action.type === "compare" && action.compareItems) {
      onSendToCompare(action.compareItems);
      return;
    }
    if (action.type === "discovery") {
      onNavigateHash("#/mollab/discovery");
      return;
    }
    if (action.type === "hash" && action.hash) {
      onNavigateHash(action.hash);
      return;
    }
    if (action.type === "ocr") {
      onOpenStructureOcr?.();
      return;
    }
    if (action.type === "starter_deck") {
      onOpenStarterDeck?.();
      return;
    }
    if (action.type === "library") {
      if (onOpenLibraryTab) {
        onOpenLibraryTab(action.librarySubView ?? "library");
      } else {
        onNavigateHash("#/mollab/library");
      }
      return;
    }
    if (action.type === "docking_kinome") {
      onOpenMolecule("", "", "docking_kinome");
      return;
    }
    if (action.type === "agent") {
      if (action.agentPrompt) {
        onOpenAgentPrompt(action.agentPrompt, action.smiles, action.name);
      } else if (action.smiles) {
        onOpenMolecule(action.smiles, action.name || "Molecule", "agent");
      }
      return;
    }
    if (action.smiles) {
      const tab =
        action.type === "pbpk_translation"
          ? "pbpk_translation"
          : action.type === "pbpk_field"
          ? "pbpk_field"
          : action.type === "pbpk"
          ? "pbpk"
          : action.type === "docking"
          ? "docking"
          : action.type === "leadlab"
          ? "leadlab"
          : action.type === "spectra"
          ? "spectra"
          : action.type === "physorg"
          ? "physorg"
          : action.type === "reactions"
          ? "reactions"
          : action.type === "bench"
          ? "bench"
          : "profiler";
      onOpenMolecule(action.smiles, action.name || "Molecule", tab);
    }
  };

  // ── Tab 3: Concept Atlas state ─────────────────────────────────────────────
  const [atlasCat, setAtlasCat] = useState<string>("all");
  const [atlasSearch, setAtlasSearch] = useState<string>("");

  const atlasCards = useMemo(() => {
    const q = atlasSearch.trim().toLowerCase();
    const out: {
      key: string;
      categoryLabel: string;
      categoryId: string;
      example?: (typeof ATLAS_CATEGORIES)[number]["example"];
      entry: (typeof MOLLAB_GLOSSARY)[string];
    }[] = [];

    for (const cat of ATLAS_CATEGORIES) {
      if (atlasCat !== "all" && cat.id !== atlasCat) continue;
      for (const key of cat.keys) {
        const entry = MOLLAB_GLOSSARY[key];
        if (!entry) continue;
        if (q) {
          const hay = `${key} ${entry.title} ${entry.summary} ${entry.ideal ?? ""} ${entry.why ?? ""} ${cat.label}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        out.push({
          key,
          categoryLabel: cat.label,
          categoryId: cat.id,
          example: cat.example,
          entry,
        });
      }
    }
    return out;
  }, [atlasCat, atlasSearch]);

  const parentAlerts = pgParentRow ? Math.max(pgParentRow.pains_count + pgParentRow.brenk_count, pgParentRow.high_alerts_count ?? 0) : null;
  const mutAlerts = pgMutRow ? Math.max(pgMutRow.pains_count + pgMutRow.brenk_count, pgMutRow.high_alerts_count ?? 0) : null;

  return (
    <div className="space-y-4 text-xs">
      {/* Learning Center Header & Alpha-Style Page Tabs */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>Molecule Learning Center</span>
            </h1>
            <p className="text-[11px] text-slate-400">
              Hands-on chemistry intuition spanning Spectra, 3D Quantum Orbitals, Reactions, Bench Equilibria, PBPK, Docking, and Regulatory rules.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold transition"
            >
              <PlayCircle className="w-3.5 h-3.5 text-cyan-300" />
              <span>Live Walkthrough</span>
            </button>
          )}
        </div>

        <PageTabBar
          ariaLabel="Learning center sections"
          activeId={subTab}
          onChange={setSubTab}
          wrap
          compact
          tabs={[
            {
              id: "connection",
              label: "Connection",
              title: "How Discovery Connects: 6-step Molecule → Protein → MoA mental model & Agro vs. Pharma differences",
              icon: <Target className="w-3.5 h-3.5" />,
              badge: 6,
              dot: "emerald",
            },
            {
              id: "capabilities",
              label: "Capabilities",
              title: "MolLab Capability Atlas — all 7 stages and 27 workbenches",
              icon: <LayoutGrid className="w-3.5 h-3.5" />,
              badge: TOTAL_CAPABILITIES,
              dot: "cyan",
            },
            {
              id: "cases",
              label: "Case Studies",
              title: "Real-world Pharma, Agro & Classic Chemistry stories with 1-click MolLab launches",
              icon: <BookMarked className="w-3.5 h-3.5" />,
              badge: REAL_WORLD_CASE_STUDIES.length,
              dot: "amber",
            },
            {
              id: "pathways",
              label: "Pathways & Symptoms",
              title: "Reference Pathway & Symptom Map (15 Agro + 17 Pharma MoAs)",
              icon: <GitBranch className="w-3.5 h-3.5" />,
              badge: PATHWAY_MOA_MAP.length,
              dot: "emerald",
            },
            {
              id: "labs",
              label: "Guided Labs",
              title: "Hands-on step-by-step Guided Labs",
              icon: <Compass className="w-3.5 h-3.5" />,
              badge: `${totalDone}/${totalSteps}`,
              dot: totalDone > 0 ? "emerald" : null,
            },
            {
              id: "playground",
              label: "Mutate & Learn",
              title: "Interactive R-group Mutate & Learn Playground",
              icon: <Sparkles className="w-3.5 h-3.5" />,
              badge: PLAYGROUND_SEEDS.length,
            },
            {
              id: "atlas",
              label: "Concept Atlas",
              title: "Plain-English & Chemist Concept Glossary",
              icon: <BookOpen className="w-3.5 h-3.5" />,
              badge: Object.keys(MOLLAB_GLOSSARY).length,
            },
          ]}
          rightSlot={
            subTab === "connection" || subTab === "capabilities" || subTab === "cases" || subTab === "pathways" ? (
              <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#0d1424] border border-slate-800 p-0.5 text-[11px] mb-1">
                {(
                  [
                    { id: "dual", label: "Dual View" },
                    { id: "plain", label: "Plain English" },
                    { id: "chemist", label: "Chemist Detail" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setAudience(m.id);
                      try {
                        window.localStorage.setItem(LEARN_AUDIENCE_KEY, m.id);
                      } catch {
                        // ignore
                      }
                    }}
                    className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                      audience === m.id
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        />
      </div>

      {/* ── TAB 0A: CONNECTION (MOLECULE → PROTEIN → MOA MENTAL MODEL) ────── */}
      {subTab === "connection" && (
        <DiscoveryConnectionTab
          audience={audience}
          domainProfile={domainProfile}
          totalCapabilities={TOTAL_CAPABILITIES}
          onLaunchAction={(action) => handleLaunchAction(action)}
          onJumpToStage={(stageId) => {
            setFocusStageId(stageId);
            setSubTab("capabilities");
          }}
          onOpenCapabilities={() => setSubTab("capabilities")}
          onOpenPathways={() => setSubTab("pathways")}
        />
      )}

      {/* ── TAB 0B: CAPABILITIES (PLATFORM CAPABILITY ATLAS) ──────────────── */}
      {subTab === "capabilities" && (
        <PlatformMapTab
          audience={audience}
          domainProfile={domainProfile}
          focusStageId={focusStageId}
          onClearFocusStage={() => setFocusStageId(null)}
          onLaunchAction={(action) => handleLaunchAction(action)}
          onOpenLab={(labId) => {
            setActiveLabId(labId);
            setSubTab("labs");
          }}
          onStartWalkthrough={onStartWalkthrough}
        />
      )}

      {/* ── TAB 0C: REAL-WORLD CASE STUDIES ───────────────────────────────── */}
      {subTab === "cases" && (
        <CaseStudiesTab
          audience={audience}
          onLaunchAction={(action) => handleLaunchAction(action)}
          onOpenLab={(labId) => {
            setActiveLabId(labId);
            setSubTab("labs");
          }}
          onOpenPulse={!IS_STANDALONE ? () => onNavigateHash("#/mollab/literature") : undefined}
        />
      )}

      {/* ── TAB 0B: PATHWAY & SYMPTOM REFERENCE MAP ─────────────────────── */}
      {subTab === "pathways" && (
        <PathwayMapTab
          audience={audience}
          domainProfile={domainProfile}
          onLaunchAction={(action) => handleLaunchAction(action)}
        />
      )}

      {/* ── TAB 1: GUIDED LABS ────────────────────────────────────────────── */}
      {subTab === "labs" && (
        <div className="space-y-4">
          {/* Progress Bar */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-[240px]">
              <span className="font-semibold text-slate-200 shrink-0">
                Curriculum Progress: <strong className="text-amber-300">{totalDone}</strong> / {totalSteps} steps
              </span>
              <div className="flex-1 max-w-md h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${totalSteps > 0 ? Math.round((totalDone / totalSteps) * 100) : 0}%` }}
                />
              </div>
            </div>
            {totalDone > 0 && (
              <button
                type="button"
                onClick={() => setCompletedSteps({})}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Progress
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All Labs (${ORDERED_GUIDED_LABS.length})` },
                { id: "explore", label: "Explore & Input" },
                { id: "agro", label: "Agro & Field" },
                { id: "pharma", label: "Safety, PBPK & Reg" },
                { id: "ml3d", label: "3D, QSAR & ELN" },
              ] as const
            ).map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setLabTrack(tr.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                  labTrack === tr.id
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {tr.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Lab Selector List */}
            <div className="lg:col-span-4 space-y-2 max-h-[640px] overflow-y-auto pr-1">
              {filteredGuidedLabs.map((lab) => {
                const doneCount = lab.steps.filter((s) => completedSteps[s.id]).length;
                const isSel = lab.id === activeLab.id;
                return (
                  <button
                    key={lab.id}
                    type="button"
                    onClick={() => setActiveLabId(lab.id)}
                    className={`w-full text-left rounded-xl border p-3.5 space-y-1.5 transition ${
                      isSel
                        ? "bg-amber-500/12 border-amber-500/50 text-slate-100"
                        : "bg-[#0d1424] border-slate-800 hover:border-slate-700 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${LEVEL_STYLES[lab.level]}`}>
                        {lab.level}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">
                        {doneCount}/{lab.steps.length} done · {lab.duration}
                      </span>
                    </div>
                    <div className="font-bold text-[13px] text-slate-100 leading-snug">{lab.title}</div>
                    <div className="text-[10.5px] text-cyan-300">{lab.domainTag}</div>
                  </button>
                );
              })}
            </div>

            {/* Active Lab Walkthrough */}
            <div className="lg:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${LEVEL_STYLES[activeLab.level]}`}>
                      {activeLab.level}
                    </span>
                    <span className="text-[11px] text-cyan-300 font-medium">{activeLab.domainTag}</span>
                    <span className="text-[11px] text-slate-500">· {activeLab.duration}</span>
                  </div>
                  <h2 className="text-base font-bold text-slate-100">{activeLab.title}</h2>
                  <p className="text-xs text-slate-300 leading-relaxed">{activeLab.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenMolecule(activeLab.seedSmiles, activeLab.seedName, "profiler")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-semibold shrink-0"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Seed: {activeLab.seedName}
                </button>
              </div>

              <div className="space-y-3">
                {activeLab.steps.map((step, idx) => {
                  const isDone = Boolean(completedSteps[step.id]);
                  const showTakeaway = expandedTakeaways[step.id] ?? isDone;
                  const hideAction = step.action?.type === "agent" && IS_STANDALONE;
                  return (
                    <div
                      key={step.id}
                      className={`rounded-xl border p-4 space-y-2.5 transition ${
                        isDone
                          ? "bg-emerald-500/8 border-emerald-500/35"
                          : "bg-slate-900/60 border-slate-800"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleStepDone(step.id)}
                          className="flex items-start gap-2.5 text-left group flex-1 min-w-[220px]"
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-500 group-hover:text-amber-300 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="font-bold text-slate-100 text-[13px]">
                              Step {idx + 1}: {step.title}
                            </div>
                            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                              {step.instruction}
                            </p>
                          </div>
                        </button>

                        {step.action && !hideAction && (
                          <button
                            type="button"
                            onClick={() => handleLaunchAction(step.action!, step.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold text-[11px] shrink-0"
                          >
                            <span>{step.action.label}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="pl-6">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTakeaways((prev) => ({ ...prev, [step.id]: !showTakeaway }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
                        >
                          <Lightbulb className="w-3.5 h-3.5" />
                          {showTakeaway ? "Hide Key Takeaway" : "Show Key Takeaway"}
                        </button>
                        {showTakeaway && (
                          <div className="mt-2 rounded-lg bg-slate-950/70 border-l-2 border-amber-400 px-3 py-2 text-[11.5px] text-slate-200 leading-relaxed">
                            {step.takeaway}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <WatchReadStrip
                key={`wr-${activeLab.id}`}
                title="Watch & Read Companions for this Lab"
                items={getWatchReadForLab(activeLab.id, activeLab.domainTag)}
                defaultOpen={true}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: MUTATE & LEARN PLAYGROUND ──────────────────────────────── */}
      {subTab === "playground" && (
        <div className="space-y-4">
          {/* Seed & Transform Picker */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400">
                  1 · Choose a Seed Molecule
                </div>
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {PLAYGROUND_SEEDS.map((s) => {
                    const active = s.id === activeSeed.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSeedId(s.id);
                          setMutId(s.mutations[0].id);
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-left transition ${
                          active
                            ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-100"
                            : "bg-slate-900/75 hover:bg-slate-800 border-slate-800 text-slate-300"
                        }`}
                      >
                        <div className="font-bold text-xs">{s.name}</div>
                        <div className="text-[10px] text-slate-400">{s.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80">
              <div className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400 mb-1.5">
                2 · Apply a Chemical Swap &amp; Watch Live Deltas
              </div>
              <div className="flex flex-wrap gap-2">
                {activeSeed.mutations.map((m) => {
                  const active = m.id === activeMutation.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMutId(m.id)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition ${
                        active
                          ? "bg-amber-500/20 border-amber-500/50 text-amber-100 font-semibold"
                          : "bg-slate-900/75 hover:bg-slate-800 border-slate-800 text-slate-300"
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-cyan-300">
                        {m.transformTag}
                      </span>
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {pgNote && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs">
              {pgNote}
            </div>
          )}

          {/* Side-by-Side Comparison + Lesson Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Parent vs Mutated Visuals */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-100 text-sm">
                  Before vs. After ({activeMutation.transformTag})
                </span>
                {pgLoading && (
                  <span className="text-[11px] text-cyan-300">Scoring live via RDKit / ADMET...</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Parent */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      Parent Seed
                    </span>
                    <span className="font-bold text-slate-100">{activeSeed.name}</span>
                  </div>
                  {pgParentRow?.svg ? (
                    <div
                      className="w-full h-36 rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: pgParentRow.svg }}
                    />
                  ) : (
                    <div className="w-full h-36 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500 p-3 text-center font-mono text-[10px]">
                      {activeSeed.smiles}
                    </div>
                  )}
                  <div className="text-[10px] font-mono text-slate-400 truncate" title={activeSeed.smiles}>
                    {activeSeed.smiles}
                  </div>
                  {pgParentRow && (
                    <div className="text-[11px] text-slate-300 space-y-0.5 tabular-nums">
                      <div>MW {pgParentRow.mw} · cLogP {pgParentRow.clogp} · TPSA {pgParentRow.tpsa}</div>
                      <div>ESOL {pgParentRow.esol_logs} · QED {pgParentRow.qed} · {parentAlerts} alerts</div>
                      {pgParentRow.agro && (
                        <div className="text-cyan-200">
                          {pgParentRow.agro.mobility_class} (Koc {pgParentRow.agro.log_koc})
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Mutated */}
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-300">
                      Mutated Analog
                    </span>
                    <span className="font-bold text-emerald-100 truncate">{activeMutation.mutatedName}</span>
                  </div>
                  {pgMutRow?.svg ? (
                    <div
                      className="w-full h-36 rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: pgMutRow.svg }}
                    />
                  ) : (
                    <div className="w-full h-36 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500 p-3 text-center font-mono text-[10px]">
                      {activeMutation.mutatedSmiles}
                    </div>
                  )}
                  <div className="text-[10px] font-mono text-emerald-200/80 truncate" title={activeMutation.mutatedSmiles}>
                    {activeMutation.mutatedSmiles}
                  </div>
                  {pgMutRow && (
                    <div className="text-[11px] text-slate-200 space-y-0.5 tabular-nums">
                      <div>MW {pgMutRow.mw} · cLogP {pgMutRow.clogp} · TPSA {pgMutRow.tpsa}</div>
                      <div>ESOL {pgMutRow.esol_logs} · QED {pgMutRow.qed} · {mutAlerts} alerts</div>
                      {pgMutRow.agro && (
                        <div className="text-cyan-200">
                          {pgMutRow.agro.mobility_class} (Koc {pgMutRow.agro.log_koc})
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Delta Pill Bar */}
              {pgParentRow && pgMutRow && (
                <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-wrap gap-2 text-[11px] tabular-nums">
                  <span className="font-semibold text-slate-400 mr-1">Live Deltas:</span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
                    ΔMW <strong>{fmtSigned(pgMutRow.mw - pgParentRow.mw, 1)}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-200">
                    ΔcLogP <strong>{fmtSigned(pgMutRow.clogp - pgParentRow.clogp)}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-200">
                    ΔTPSA <strong>{fmtSigned(pgMutRow.tpsa - pgParentRow.tpsa, 1, " Å²")}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-200">
                    ΔQED <strong>{fmtSigned(pgMutRow.qed - pgParentRow.qed, 3)}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
                    ΔESOL <strong>{fmtSigned(pgMutRow.esol_logs - pgParentRow.esol_logs)}</strong>
                  </span>
                  {parentAlerts != null && mutAlerts != null && mutAlerts !== parentAlerts && (
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        mutAlerts < parentAlerts
                          ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                          : "bg-rose-500/20 border-rose-500/45 text-rose-200"
                      }`}
                    >
                      Alerts: {parentAlerts} → {mutAlerts}
                    </span>
                  )}
                  {pgParentRow.dili_prob != null && pgMutRow.dili_prob != null && (
                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
                      ΔDILI <strong>{fmtSigned(pgMutRow.dili_prob - pgParentRow.dili_prob)}</strong>
                    </span>
                  )}
                  {pgParentRow.herg_prob != null && pgMutRow.herg_prob != null && (
                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
                      ΔhERG <strong>{fmtSigned(pgMutRow.herg_prob - pgParentRow.herg_prob)}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Why Did That Happen? */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-amber-500/30 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10.5px] font-semibold">
                  <Lightbulb className="w-3.5 h-3.5" />
                  Why Did That Happen?
                </div>
                <h3 className="text-base font-bold text-slate-100 leading-snug">
                  {activeMutation.lessonTitle}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {activeMutation.whyExplanation}
                </p>

                {pgMutRow?.regulatory_flag && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200">
                    <strong>Regulatory Flag Triggered:</strong> {pgMutRow.regulatory_flag}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    onChangeDomainProfile(activeSeed.domain);
                    onOpenMolecule(activeMutation.mutatedSmiles, activeMutation.mutatedName, "profiler");
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Open {activeMutation.mutatedName} in Profiler
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeDomainProfile(activeSeed.domain);
                      onSendToCompare([
                        { name: activeSeed.name, smiles: activeSeed.smiles },
                        { name: activeMutation.mutatedName, smiles: activeMutation.mutatedSmiles },
                      ]);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    Send Both to Matrix
                  </button>
                  {!IS_STANDALONE && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAgentPrompt(
                          `Compare ${activeSeed.name} (${activeSeed.smiles}) against my mutation ${activeMutation.mutatedName} (${activeMutation.mutatedSmiles}). Run both through batch comparison and explain the property, mobility/permeation, and toxicity trade-offs of the ${activeMutation.transformTag} edit in plain English.`,
                          activeMutation.mutatedSmiles,
                          activeMutation.mutatedName
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-semibold"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Ask Agent Why
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: VISUAL CONCEPT ATLAS ───────────────────────────────────── */}
      {subTab === "atlas" && (
        <div className="space-y-4">
          {/* Visual Reference Envelope Scales */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-emerald-300 text-[11px] uppercase tracking-wider">
                Oral / Tice Size &amp; LogP Zone
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden flex">
                <div className="w-1/4 bg-sky-500/60" title="Too polar (<0)" />
                <div className="w-2/4 bg-emerald-500/75" title="Sweet spot (cLogP 1.0–3.5)" />
                <div className="w-1/4 bg-rose-500/65" title="Lipophilic / insolubility risk (>5)" />
              </div>
              <div className="text-[10.5px] text-slate-400">
                Sweet spot: <strong className="text-slate-200">MW ≤ 500</strong> ·{" "}
                <strong className="text-emerald-300">cLogP 1–3.5</strong> ·{" "}
                <strong className="text-slate-200">TPSA ≤ 140 Å²</strong>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-cyan-300 text-[11px] uppercase tracking-wider">
                Gustafson GUS Groundwater Leaching
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden flex">
                <div className="w-2/5 bg-emerald-500/75" title="< 1.8 Low leacher" />
                <div className="w-1/5 bg-amber-500/75" title="1.8–2.8 Transitional" />
                <div className="w-2/5 bg-rose-500/75" title="> 2.8 High leacher" />
              </div>
              <div className="text-[10.5px] text-slate-400">
                <strong className="text-emerald-300">&lt;1.8 Non-leacher</strong> ·{" "}
                <strong className="text-amber-300">1.8–2.8 Borderline</strong> ·{" "}
                <strong className="text-rose-300">&gt;2.8 Leacher</strong>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-violet-300 text-[11px] uppercase tracking-wider">
                Bromilow Plant Mobility Zones
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden flex">
                <div className="w-1/3 bg-violet-500/75" title="Weak acids: Phloem-mobile" />
                <div className="w-1/3 bg-cyan-500/75" title="Balanced: Ambimobile" />
                <div className="w-1/3 bg-amber-500/70" title="Neutral cLogP 1–4: Xylem" />
              </div>
              <div className="text-[10.5px] text-slate-400">
                Acids → <strong className="text-violet-200">Phloem</strong> · Neutrals →{" "}
                <strong className="text-amber-200">Xylem / Contact</strong>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-amber-300 text-[11px] uppercase tracking-wider">
                Vina Docking Energy (ΔG)
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden flex">
                <div className="w-1/3 bg-emerald-500/80" title="< -9.0 kcal/mol (nM fit)" />
                <div className="w-1/3 bg-cyan-500/70" title="-7.0 to -9.0 kcal/mol (µM fit)" />
                <div className="w-1/3 bg-slate-600/70" title="> -7.0 kcal/mol (weak)" />
              </div>
              <div className="text-[10.5px] text-slate-400">
                <strong className="text-emerald-300">&lt; −9.0 nM fit</strong> ·{" "}
                <strong className="text-cyan-200">−7 to −9 µM</strong> · LE ≥ 0.30
              </div>
            </div>
          </div>

          {/* Search + Category Filters */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={atlasSearch}
                onChange={(e) => setAtlasSearch(e.target.value)}
                placeholder="Search concepts (e.g. GUS, TPSA, hERG, PBPK, Vina)..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAtlasCat("all")}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                  atlasCat === "all"
                    ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                All ({Object.keys(MOLLAB_GLOSSARY).length})
              </button>
              {ATLAS_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setAtlasCat(c.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                    atlasCat === c.id
                      ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Atlas Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {atlasCards.map((item) => (
              <div
                key={item.key}
                className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] uppercase tracking-wider font-semibold text-cyan-300">
                      {item.categoryLabel}
                    </span>
                    <span className="font-mono text-[9.5px] text-slate-500">{item.key}</span>
                  </div>
                  <h3 className="font-bold text-slate-100 text-[13px]">{item.entry.title}</h3>
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">{item.entry.summary}</p>
                  {item.entry.ideal && (
                    <div className="text-[10.5px] px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
                      <strong>Target / Range:</strong> {item.entry.ideal}
                    </div>
                  )}
                  {item.entry.why && (
                    <div className="text-[11px] text-slate-400 border-l-2 border-amber-400/60 pl-2">
                      {item.entry.why}
                    </div>
                  )}
                </div>

                {item.example && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenMolecule(item.example!.smiles, item.example!.name, item.example!.target)
                    }
                    className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:underline pt-1"
                  >
                    <span>{item.example.label}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
