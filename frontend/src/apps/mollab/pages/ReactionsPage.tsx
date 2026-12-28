import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  Database,
  FlaskConical,
  Orbit,
  Play,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
  Square,
  Waves,
  Zap,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { IS_STANDALONE, mollabApi } from "../api";
import { useAudienceMode } from "../useAudienceMode";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { WatchReadStrip } from "../components/WatchReadStrip";
import { WATCH_READ_BY_TOPIC } from "../watchReadData";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  CompoundRecord,
  FukuiMatchResponse,
  FunctionalGroupsResponse,
  ReactionPresetItem,
  ReactionReagentItem,
  ReactionSimulateResponse,
  ReactionTemplateMeta,
  StoichiometryHandoff,
} from "../types";
import { ReactionQuizTab } from "./reactions/ReactionQuizTab";

type ReactionsTabId = "mix" | "ifg" | "fukui" | "quiz";
type AudienceMode = "dual" | "plain" | "chemist";

const RXN_AUDIENCE_KEY = "mollab_reactions_audience_v1";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInSpectra: (smiles: string, name: string) => void;
  onOpenInPhysOrg: (smiles: string, name: string) => void;
  onOpenInProfiler: (smiles: string, name: string) => void;
  onSendToStoichiometry?: (handoff: Omit<StoichiometryHandoff, "seq">) => void;
  onOpenInLeadLab?: (smiles: string, name: string) => void;
  onLibraryChanged?: () => void;
}

export const ReactionsPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  onChangeActive,
  onOpenInSpectra,
  onOpenInPhysOrg,
  onOpenInProfiler,
  onSendToStoichiometry,
  onOpenInLeadLab,
  onLibraryChanged,
}) => {
  const [subTab, setSubTab] = useState<ReactionsTabId>("mix");
  const [audience, setAudience] = useAudienceMode();

  const [presets, setPresets] = useState<ReactionPresetItem[]>([]);
  const [reagents, setReagents] = useState<ReactionReagentItem[]>([]);
  const [templates, setTemplates] = useState<ReactionTemplateMeta[]>([]);
  const [presetCatFilter, setPresetCatFilter] = useState<string>("All");
  const [projectCompounds, setProjectCompounds] = useState<CompoundRecord[]>([]);

  // Reactants state
  const [reactantA, setReactantA] = useState<string>(activeSmiles);
  const [nameA, setNameA] = useState<string>(activeName);
  const [reactantB, setReactantB] = useState<string>("CCN");
  const [nameB, setNameB] = useState<string>("Ethylamine");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("auto");

  // Simulation result
  const [simRes, setSimRes] = useState<ReactionSimulateResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simErr, setSimErr] = useState<string | null>(null);
  const [savedProdMsg, setSavedProdMsg] = useState<string | null>(null);

  // Ertl Functional Groups state
  const [ifg, setIfg] = useState<FunctionalGroupsResponse | null>(null);
  const [ifgLoading, setIfgLoading] = useState(false);
  const [ifgSvg, setIfgSvg] = useState<string>("");
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(null);
  const lastIfgKeyRef = useRef<string>("");

  // Quantum Fukui Matchmaker state (Compute-Gated)
  const [fukui, setFukui] = useState<FukuiMatchResponse | null>(null);
  const [fukuiLoading, setFukuiLoading] = useState(false);
  const [fukuiErr, setFukuiErr] = useState<string | null>(null);
  const fukuiAbortRef = useRef<AbortController | null>(null);
  const fukuiElapsed = useElapsedSeconds(fukuiLoading);

  useEffect(() => {
    setReactantA(activeSmiles);
    setNameA(activeName);
  }, [activeSmiles, activeName]);

  useEffect(() => {
    mollabApi
      .getReactionPresets()
      .then((res) => {
        setPresets(res.presets || []);
        setReagents(res.reagents || []);
        setTemplates(res.templates || []);
      })
      .catch(() => {});
  }, []);

  // Sync Active Project Library compounds for Reactant B dropdown
  useEffect(() => {
    const pid = typeof activeProjectId === "number" ? activeProjectId : undefined;
    mollabApi
      .listCompounds(pid)
      .then((rows) => setProjectCompounds(rows.slice(0, 50)))
      .catch(() => setProjectCompounds([]));
  }, [activeProjectId]);

  const fetchIfg = useCallback(async (smi: string, nm: string) => {
    const clean = smi.trim();
    if (!clean) return;
    setIfgLoading(true);
    setSelectedGroupName(null);
    try {
      const res = await mollabApi.analyzeFunctionalGroups(clean, nm);
      setIfg(res);
      setIfgSvg(res.svg);
      lastIfgKeyRef.current = `${clean}::${nm}`;
    } catch {
      // non-fatal
    } finally {
      setIfgLoading(false);
    }
  }, []);

  useEffect(() => {
    const key = `${activeSmiles.trim()}::${activeName.trim()}`;
    if (!activeSmiles.trim() || lastIfgKeyRef.current === key) return;
    void fetchIfg(activeSmiles, activeName);
  }, [activeSmiles, activeName, fetchIfg]);

  const handleSimulate = async (
    a = reactantA,
    b = reactantB,
    na = nameA,
    nb = nameB,
    rxnId = selectedTemplateId
  ) => {
    setSimLoading(true);
    setSimErr(null);
    setSavedProdMsg(null);
    try {
      const res = await mollabApi.simulateReaction({
        reactant_a: a,
        reactant_b: b,
        name_a: na,
        name_b: nb,
        reaction_id: rxnId,
      });
      setSimRes(res);
    } catch (e) {
      setSimErr(e instanceof Error ? e.message : "Reaction simulation failed.");
    } finally {
      setSimLoading(false);
    }
  };

  const applyPreset = (p: ReactionPresetItem) => {
    setReactantA(p.reactant_a);
    setNameA(p.name_a);
    setReactantB(p.reactant_b);
    setNameB(p.name_b);
    setSelectedTemplateId("auto");
    onChangeActive(p.reactant_a, p.name_a);
    void handleSimulate(p.reactant_a, p.reactant_b, p.name_a, p.name_b, "auto");
  };

  const handleSaveProductToLibrary = async (
    prodSmiles: string,
    rxnName: string,
    aePct: number
  ) => {
    setSavedProdMsg(null);
    try {
      const saved = await mollabApi.attachCompoundExperimental({
        project_id: activeProjectId ? Number(activeProjectId) : undefined,
        smiles: prodSmiles,
        name: `${rxnName.split("(")[0].trim()} Product`,
        experimental: {
          atom_economy_pct: aePct,
          synthesis_reaction: rxnName.split("(")[0].trim().slice(0, 28),
        },
        tags: ["synthesized", "explore-reactions"],
        notes: `Simulated from ${nameA || reactantA}${reactantB ? ` + ${nameB || reactantB}` : ""}`,
      });
      setSavedProdMsg(`Saved ${saved.name} (${saved.formula}) to ${saved.project_name}!`);
      onLibraryChanged?.();
      // Refresh local project dropdown too
      const pid = typeof activeProjectId === "number" ? activeProjectId : undefined;
      mollabApi.listCompounds(pid).then((rows) => setProjectCompounds(rows.slice(0, 50))).catch(() => {});
    } catch (e) {
      setSimErr(e instanceof Error ? e.message : "Could not save product to Project Library.");
    }
  };

  const handleHighlightIfg = (groupName: string, atomIndices: number[]) => {
    setSelectedGroupName(groupName);
    if (!ifg?.canonical_smiles) return;
    mollabApi
      .getSpectraHighlightSvg(ifg.canonical_smiles, atomIndices, "amber")
      .then((res) => setIfgSvg(res.svg))
      .catch(() => {});
  };

  const handleRunFukui = async () => {
    if (!reactantA.trim() || !reactantB.trim()) {
      setFukuiErr("Provide both Reactant A and Reactant B SMILES/names to run Quantum Fukui Matchmaker.");
      return;
    }
    fukuiAbortRef.current?.abort();
    const ctrl = new AbortController();
    fukuiAbortRef.current = ctrl;
    setFukuiLoading(true);
    setFukuiErr(null);
    try {
      const res = await mollabApi.matchFukuiReactivity(
        {
          smiles_a: reactantA,
          smiles_b: reactantB,
          name_a: nameA,
          name_b: nameB,
        },
        ctrl.signal
      );
      setFukui(res);
    } catch (e) {
      if (ctrl.signal.aborted) {
        setFukuiErr("Quantum Fukui Matchmaker cancelled.");
      } else {
        setFukuiErr(e instanceof Error ? e.message : "Quantum Fukui Matchmaker failed.");
      }
    } finally {
      if (fukuiAbortRef.current === ctrl) {
        setFukuiLoading(false);
        fukuiAbortRef.current = null;
      }
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="px-3.5 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-[11px] text-cyan-100/90">
          <strong className="text-cyan-200">Browser Demo:</strong> Try all 20 curated reaction demos interactively. Custom SMARTS simulations &amp; Quantum Fukui jobs require a self-hosted MolLab server.
        </div>
      )}
      {/* Header + Presets + Audience Toggle */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Reactions &amp; Reactivity Lab</span>
              {ifg && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-mono">
                  {ifg.groups.length} Functional Group(s)
                </span>
              )}
            </h1>
            <p className="text-[11px] text-slate-400">
              Mix two reactants with Atom Economy scoring, inspect Ertl functional-group anatomy, match GFN2-xTB Fukui Nu:/E+ hotspots, and save products to Library &amp; ELN.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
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
                  onClick={() => setAudience(m.id)}
                  className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {ifg && (
              <SaveToNotebookButton
                entryKey={`reactions:${ifg.canonical_smiles}:${reactantB}`}
                buildPayload={() => {
                  const topRxn = simRes?.matched_reactions[0];
                  const topProd = topRxn?.products[0];
                  return {
                    title: topRxn
                      ? `Reaction: ${topRxn.name.split("(")[0].trim()} (${nameA || reactantA})`
                      : `Functional Group Reactivity: ${activeName || ifg.name}`,
                    category: "lab_note",
                    status: "active_hypothesis",
                    project_id: activeProjectId ? Number(activeProjectId) : undefined,
                    active_smiles: topProd?.canonical_smiles || ifg.canonical_smiles,
                    active_name: topProd ? `${topRxn?.name.split("(")[0].trim()} Product` : activeName || ifg.name,
                    tags: ["reactions", "synthesis", "ertl-ifg"],
                    molecules: [
                      {
                        name: simRes?.reactant_a.name || nameA || ifg.name,
                        smiles: simRes?.reactant_a.canonical_smiles || ifg.canonical_smiles,
                        role: "Reactant A",
                      },
                      ...(simRes?.reactant_b
                        ? [
                            {
                              name: simRes.reactant_b.name,
                              smiles: simRes.reactant_b.canonical_smiles,
                              role: "Reactant B",
                            },
                          ]
                        : []),
                      ...(topProd
                        ? [
                            {
                              name: "Major Product",
                              smiles: topProd.canonical_smiles,
                              role: "Major Product",
                            },
                          ]
                        : []),
                    ],
                    metrics: [
                      { label: "IFG Count", value: String(ifg.groups.length) },
                      ...(topRxn
                        ? [
                            { label: "Atom Economy", value: `${topRxn.atom_economy_pct}%` },
                            { label: "Green Grade", value: topRxn.green_grade.split(" ")[0] },
                          ]
                        : []),
                    ],
                    content: [
                      `### Functional Groups (${activeName || ifg.name})`,
                      ...ifg.groups.map((g) => `- **${g.group_name}** (${g.electronic_role}, ${g.pka_note})`),
                      ...(topRxn
                        ? [
                            `\n### Simulated Reaction: ${topRxn.name}`,
                            `- Conditions: ${topRxn.conditions}`,
                            `- Atom Economy: ${topRxn.atom_economy_pct}% | Byproduct: ${topRxn.byproduct_label}`,
                          ]
                        : []),
                    ].join("\n"),
                  };
                }}
              />
            )}
          </div>
        </div>

        {/* Presets with Category Filter */}
        {presets.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500">
                Reaction Demos ({presets.length} Curated Synthesis Pathways):
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {["All", ...Array.from(new Set(presets.map((p) => p.category || "General")))].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPresetCatFilter(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                      presetCatFilter === cat
                        ? "bg-amber-500/20 border border-amber-400/50 text-amber-200"
                        : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {presets
                .filter((p) => presetCatFilter === "All" || (p.category || "General") === presetCatFilter)
                .map((p) => (
                  <button
                    key={p.title}
                    type="button"
                    title={p.highlight}
                    onClick={() => applyPreset(p)}
                    className="px-2 py-1 rounded-md bg-slate-900/75 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-slate-300 hover:text-amber-100 text-[11px] font-medium transition whitespace-nowrap shrink-0"
                  >
                    {p.title}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      <WatchReadStrip
        title="Watch & Read: Organic Reactivity, SN2/E2 & Functional Group Companions"
        items={WATCH_READ_BY_TOPIC.reactions}
        defaultOpen={false}
      />

      <PageTabBar
        ariaLabel="Reactions and reactivity tabs"
        activeId={subTab}
        onChange={setSubTab}
        wrap
        compact
        tabs={[
          {
            id: "mix",
            label: "Mix Two Reactants",
            icon: <Zap className="w-3.5 h-3.5" />,
            badge: simRes ? simRes.matched_count : undefined,
            dot: "amber",
          },
          {
            id: "ifg",
            label: "Ertl Functional Groups",
            icon: <FlaskConical className="w-3.5 h-3.5" />,
            badge: ifg ? ifg.groups.length : undefined,
          },
          {
            id: "fukui",
            label: "Quantum Fukui Matchmaker",
            icon: <Sparkles className="w-3.5 h-3.5" />,
            dot: fukui ? "emerald" : "cyan",
          },
          {
            id: "quiz",
            label: "Named Reactions & Quiz",
            icon: <Award className="w-3.5 h-3.5" />,
            dot: "emerald",
          },
        ]}
      />

      {/* ── TAB 1: MIX TWO REACTANTS SIMULATOR ─────────────────────────────── */}
      {subTab === "mix" && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-4 space-y-1">
                <label className="text-[10.5px] font-bold text-cyan-300 uppercase tracking-wider">
                  Reactant A (SMILES or IUPAC)
                </label>
                <input
                  type="text"
                  value={reactantA}
                  onChange={(e) => setReactantA(e.target.value)}
                  placeholder="SMILES or systematic IUPAC name"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              <div className="lg:col-span-4 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="text-[10.5px] font-bold text-emerald-300 uppercase tracking-wider whitespace-nowrap">
                    Reactant B
                  </label>
                  <div className="flex items-center gap-1">
                    {reagents.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const chosen = reagents.find((r) => r.smiles === e.target.value);
                          if (chosen) {
                            setReactantB(chosen.smiles);
                            setNameB(chosen.name.split(" (")[0]);
                          }
                        }}
                        className="max-w-[140px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-amber-200 focus:outline-none"
                        aria-label="Pick Building Block Reagent"
                      >
                        <option value="">+ Reagent Shelf...</option>
                        {reagents.map((r) => (
                          <option key={`${r.name}-${r.smiles}`} value={r.smiles}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {projectCompounds.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const chosen = projectCompounds.find(
                            (c) => String(c.id) === e.target.value
                          );
                          if (chosen) {
                            setReactantB(chosen.canonical_smiles);
                            setNameB(chosen.name);
                          }
                        }}
                        className="max-w-[140px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-emerald-200 focus:outline-none"
                        aria-label="Pick Reactant B from Project Library"
                      >
                        <option value="">+ Library...</option>
                        {projectCompounds.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.formula})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={reactantB}
                  onChange={(e) => {
                    setReactantB(e.target.value);
                    setNameB("");
                  }}
                  placeholder="Partner SMILES/IUPAC (leave blank for Reduction/Oxidation)"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
                  Reaction Rule
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none"
                >
                  <option value="auto">Auto-Detect Match</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <button
                  type="button"
                  disabled={simLoading || !reactantA.trim()}
                  onClick={() => void handleSimulate()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 border border-amber-500/45 text-amber-200 font-bold text-xs whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{simLoading ? "Simulating..." : "Simulate"}</span>
                </button>
              </div>
            </div>
          </div>

          {simErr && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
              {simErr}
            </div>
          )}

          {savedProdMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/45 px-4 py-2.5 text-xs text-emerald-200 font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-300" />
              <span>{savedProdMsg}</span>
            </div>
          )}

          {!simRes && !simLoading && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Zap className="w-8 h-8 text-amber-300 mx-auto" />
              <div className="text-sm font-bold text-slate-100">Ready to Mix Two Molecules</div>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Click a Reaction Demo above (like <strong>Aspirin Synthesis</strong> or <strong>Diels–Alder</strong>) or enter any Reactant A &amp; B and hit <strong>Simulate</strong>.
              </p>
            </div>
          )}

          {simRes && (
            <div className="space-y-4">
              {simRes.unmatched_note && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 text-xs text-amber-200">
                  {simRes.unmatched_note}
                </div>
              )}

              {simRes.matched_reactions.map((rxn) => (
                <div
                  key={rxn.reaction_id}
                  className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                        {rxn.category}
                      </span>
                      <span className="text-sm font-bold text-slate-100">{rxn.name}</span>
                      <span className="text-[11px] font-mono text-cyan-300">{rxn.conditions}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded border font-mono text-[10.5px] font-bold ${
                          rxn.atom_economy_pct >= 85
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                            : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                        }`}
                      >
                        Atom Economy: {rxn.atom_economy_pct}% · {rxn.green_grade}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300">
                        Byproduct: {rxn.byproduct_label}
                      </span>
                    </div>
                  </div>

                  {rxn.selectivity_warning && (
                    <div className="rounded-lg bg-amber-500/12 border border-amber-500/35 px-3 py-1.5 text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{rxn.selectivity_warning}</span>
                    </div>
                  )}

                  {/* Scheme Row: Reactants -> Product */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-3 space-y-1">
                      <div className="text-[10.5px] font-semibold text-cyan-200 truncate">
                        {simRes.reactant_a.name} ({simRes.reactant_a.formula})
                      </div>
                      <div
                        className="mol-svg-dark rounded-lg border border-slate-800 flex items-center justify-center [&>svg]:max-h-[130px] [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: simRes.reactant_a.svg }}
                      />
                    </div>

                    {simRes.reactant_b && (
                      <div className="md:col-span-3 space-y-1">
                        <div className="text-[10.5px] font-semibold text-emerald-200 truncate">
                          + {simRes.reactant_b.name} ({simRes.reactant_b.formula})
                        </div>
                        <div
                          className="mol-svg-dark rounded-lg border border-slate-800 flex items-center justify-center [&>svg]:max-h-[130px] [&>svg]:w-full"
                          dangerouslySetInnerHTML={{ __html: simRes.reactant_b.svg }}
                        />
                      </div>
                    )}

                    <div className="md:col-span-1 flex justify-center">
                      <ArrowRight className="w-5 h-5 text-amber-300" />
                    </div>

                    <div
                      className={`${
                        simRes.reactant_b ? "md:col-span-5" : "md:col-span-8"
                      } space-y-2`}
                    >
                      {rxn.products.slice(0, 2).map((prod) => (
                        <div
                          key={prod.canonical_smiles}
                          className="rounded-xl bg-slate-900/75 border border-emerald-500/35 p-2.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-emerald-200">
                              Product · {prod.formula} (MW {prod.mw})
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 truncate max-w-[200px]">
                              {prod.canonical_smiles}
                            </span>
                          </div>
                          <div
                            className="mol-svg-dark rounded-lg border border-slate-800 flex items-center justify-center [&>svg]:max-h-[130px] [&>svg]:w-full"
                            dangerouslySetInnerHTML={{ __html: prod.svg }}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveProductToLibrary(
                                  prod.canonical_smiles,
                                  rxn.name,
                                  rxn.atom_economy_pct
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 text-[10.5px] font-bold whitespace-nowrap shrink-0"
                            >
                              <Database className="w-3 h-3 shrink-0" />
                              <span>Save to Project Library</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInSpectra(prod.canonical_smiles, `${rxn.name.split("(")[0].trim()} Product`)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 hover:bg-cyan-500/15 border border-slate-700 text-cyan-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Waves className="w-3 h-3 shrink-0" />
                              <span>Spectra</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInPhysOrg(prod.canonical_smiles, `${rxn.name.split("(")[0].trim()} Product`)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 hover:bg-violet-500/15 border border-slate-700 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Orbit className="w-3 h-3 shrink-0" />
                              <span>3D Lab</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInProfiler(prod.canonical_smiles, `${rxn.name.split("(")[0].trim()} Product`)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 hover:bg-emerald-500/15 border border-slate-700 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <FlaskConical className="w-3 h-3 shrink-0" />
                              <span>Profiler</span>
                            </button>
                            {onSendToStoichiometry && (
                              <button
                                type="button"
                                onClick={() => {
                                  const prodTitle = `${rxn.name.split("(")[0].trim()} Product`;
                                  const reagents: StoichiometryHandoff["reagents"] = [
                                    {
                                      name: simRes.reactant_a.name || "Reactant A",
                                      smiles: simRes.reactant_a.canonical_smiles,
                                      mw: simRes.reactant_a.mw || 150,
                                      eq: 1.0,
                                      role: "limiting",
                                      purityPct: 98,
                                    },
                                  ];
                                  if (simRes.reactant_b) {
                                    reagents.push({
                                      name: simRes.reactant_b.name || "Reactant B",
                                      smiles: simRes.reactant_b.canonical_smiles,
                                      mw: simRes.reactant_b.mw || 120,
                                      eq: 1.15,
                                      role: "reagent",
                                      purityPct: 98,
                                    });
                                  }
                                  onSendToStoichiometry({
                                    title: rxn.name,
                                    productName: prodTitle,
                                    productSmiles: prod.canonical_smiles,
                                    productMw: prod.mw,
                                    reagents,
                                    solvent: rxn.conditions || undefined,
                                  });
                                }}
                                title="Scale this reaction in Bench → Stoichiometry & Yield"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                              >
                                <Scale className="w-3 h-3 shrink-0" />
                                <span>Stoichiometry →</span>
                              </button>
                            )}
                            {onOpenInLeadLab && (
                              <button
                                type="button"
                                onClick={() => onOpenInLeadLab(prod.canonical_smiles, `${rxn.name.split("(")[0].trim()} Product`)}
                                title="Open product in Lead Lab"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 hover:bg-indigo-500/15 border border-slate-700 text-indigo-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                              >
                                <Sparkles className="w-3 h-3 shrink-0" />
                                <span>Lead Lab</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 space-y-1 text-[11px]">
                    {audience !== "chemist" && (
                      <p className="text-slate-200">
                        <strong className="text-emerald-300">Plain English: </strong>
                        {rxn.plain_english}
                      </p>
                    )}
                    {audience !== "plain" && (
                      <p className="text-slate-300 font-mono text-[10.5px]">
                        <strong className="text-cyan-300 font-sans">Chemist Mechanism: </strong>
                        {rxn.chemist_detail}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: ERTL FUNCTIONAL GROUP ANATOMY ────────────────────────────── */}
      {subTab === "ifg" && ifg && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-xs text-slate-100">
                  Ertl IFG Functional Group Anatomy ({ifg.groups.length} reactive motifs)
                </div>
                <div className="text-[11px] text-slate-400">
                  Click any functional group card to highlight its atoms on the 2D structure
                </div>
              </div>
              {ifgLoading && <span className="text-[11px] text-cyan-300">Refreshing...</span>}
            </div>

            {ifg.protecting_group_warnings.length > 0 && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/40 p-3 space-y-1 text-[11px] text-amber-200">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Protecting-Group / Selectivity Advisory
                </div>
                {ifg.protecting_group_warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {ifg.groups.map((g, idx) => {
                const isSel = selectedGroupName === `${g.group_name}-${idx}`;
                return (
                  <button
                    key={`${g.group_name}-${idx}`}
                    type="button"
                    onClick={() => handleHighlightIfg(`${g.group_name}-${idx}`, g.atom_indices)}
                    className={`w-full text-left rounded-xl border p-3 transition space-y-1 ${
                      isSel
                        ? "bg-amber-500/15 border-amber-400 text-slate-100"
                        : "bg-slate-900/65 hover:bg-slate-800 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-100">{g.group_name}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-bold">
                          {g.electronic_role}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-amber-200">
                          {g.pka_note}
                        </span>
                      </div>
                    </div>
                    {audience !== "chemist" && (
                      <p className="text-[11px] text-slate-200">{g.plain_english}</p>
                    )}
                    {audience !== "plain" && (
                      <p className="text-[10.5px] font-mono text-slate-400">
                        IFG Token: {g.ifg_smiles} · {g.chemist_detail}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="xl:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-100">
                2D Ertl Group Map — {activeName || ifg.name}
              </span>
              {selectedGroupName && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGroupName(null);
                    setIfgSvg(ifg.svg);
                  }}
                  className="text-[10.5px] text-slate-400 hover:text-slate-200 underline"
                >
                  Clear Highlight
                </button>
              )}
            </div>
            <div
              className="mol-svg-dark rounded-xl border border-slate-800 flex items-center justify-center p-1 [&>svg]:w-full [&>svg]:max-h-[260px]"
              dangerouslySetInnerHTML={{ __html: ifgSvg || ifg.svg }}
            />
          </div>
        </div>
      )}

      {/* ── TAB 3: QUANTUM FUKUI MATCHMAKER ─────────────────────────────────── */}
      {subTab === "fukui" && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-100">
                <Sparkles className="w-4 h-4 text-emerald-300" />
                <span>Quantum Fukui Nucleophile / Electrophile Matchmaker (GFN2-xTB)</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Compares frontier orbitals across <strong>{nameA || reactantA}</strong> and{" "}
                <strong>{nameB || reactantB || "(enter Reactant B in Tab 1)"}</strong> to predict which molecule attacks which — and pinpoints exact reactive atoms via Fukui f⁻ and f⁺.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {fukuiLoading ? (
                <>
                  <span className="text-[11px] font-mono text-emerald-300">
                    Running GFN2-xTB Pair ({formatElapsed(fukuiElapsed)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      fukuiAbortRef.current?.abort();
                      fukuiAbortRef.current = null;
                      setFukuiLoading(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] font-semibold"
                  >
                    <Square className="w-3 h-3" /> Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRunFukui()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {fukui ? <RefreshCw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{fukui ? "Re-run Matchmaker" : "Run GFN2-xTB Fukui Matchmaker"}</span>
                </button>
              )}
            </div>
          </div>

          {fukuiErr && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
              {fukuiErr}
            </div>
          )}

          {fukui && (
            <div className="space-y-4">
              <div className="bg-[#0d1424] border border-emerald-500/40 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm text-emerald-200">
                    Favored Electron Flow: {fukui.favored_direction}
                  </span>
                  <span className="px-2.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-cyan-200">
                    Frontier Gap ΔE = {fukui.favored_gap_ev} eV (vs {fukui.reverse_gap_ev} eV reverse)
                  </span>
                </div>
                {audience !== "chemist" && (
                  <p className="text-[11.5px] text-slate-200">{fukui.plain_summary}</p>
                )}
                {audience !== "plain" && (
                  <p className="text-[10.5px] font-mono text-slate-300">{fukui.chemist_summary}</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#0d1424] border border-emerald-500/35 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-emerald-300">
                      NUCLEOPHILE (Donor): {fukui.nucleophile.name}
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      HOMO {fukui.nucleophile.homo_ev} eV
                    </span>
                  </div>
                  <div
                    className="mol-svg-dark rounded-xl border border-slate-800 flex items-center justify-center p-1 [&>svg]:max-h-[190px] [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: fukui.nucleophile.svg }}
                  />
                  <div className="text-[11px] text-slate-300 space-y-1">
                    <div className="font-semibold text-emerald-200">Top Nucleophilic Atoms (f⁻):</div>
                    {fukui.nucleophile.hotspots.map((h) => (
                      <div key={h.atom} className="font-mono text-[10.5px]">
                        • {h.atom}: f⁻ = {h.f_minus} (charge {h.charge})
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#0d1424] border border-rose-500/35 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-rose-300">
                      ELECTROPHILE (Acceptor): {fukui.electrophile.name}
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      LUMO {fukui.electrophile.lumo_ev} eV
                    </span>
                  </div>
                  <div
                    className="mol-svg-dark rounded-xl border border-slate-800 flex items-center justify-center p-1 [&>svg]:max-h-[190px] [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: fukui.electrophile.svg }}
                  />
                  <div className="text-[11px] text-slate-300 space-y-1">
                    <div className="font-semibold text-rose-200">Top Electrophilic Targets (f⁺):</div>
                    {fukui.electrophile.hotspots.map((h) => (
                      <div key={h.atom} className="font-mono text-[10.5px]">
                        • {h.atom}: f⁺ = {h.f_plus} (charge {h.charge})
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: NAMED REACTIONS & QUIZ ───────────────────────────────────── */}
      {subTab === "quiz" && (
        <ReactionQuizTab
          audience={audience}
          templates={templates}
          onLoadTemplateInSim={(tpl) => {
            setSelectedTemplateId(tpl.id);
            if (tpl.example_a) {
              setReactantA(tpl.example_a);
              setNameA(tpl.example_name_a || "");
              setReactantB(tpl.example_b || "");
              setNameB(tpl.example_name_b || "");
              onChangeActive(tpl.example_a, tpl.example_name_a || "");
              setSubTab("mix");
              void handleSimulate(
                tpl.example_a,
                tpl.example_b || "",
                tpl.example_name_a || "",
                tpl.example_name_b || "",
                tpl.id
              );
            } else {
              setSubTab("mix");
            }
          }}
        />
      )}
    </div>
  );
};
