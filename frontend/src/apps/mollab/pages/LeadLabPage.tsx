import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Beaker,
  Check,
  CheckCircle2,
  Database,
  FlaskConical,
  GitCompare,
  History,
  Play,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DOMAIN_PROFILES, IS_STANDALONE, mollabApi } from "../api";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { InfoTooltip } from "../components/InfoTooltip";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { BioisosterePanel } from "./leadlab/BioisosterePanel";
import { LeadTriageStrip } from "./leadlab/LeadTriageStrip";
import { RetroScorecardStrip } from "./leadlab/RetroScorecardStrip";
import { useTrackComputeJob } from "../computeTracker";
import { useAudienceMode } from "../useAudienceMode";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  BioisostereResponse,
  CofoldingSelectivityPairResponse,
  DockingTargetItem,
  DomainProfileId,
  LeadLabHistoryResponse,
  LeadOptLoopResponse,
  LeadTriageResponse,
  QsarModelSummary,
  RetrosynthesisResponse,
  StoichiometryHandoff,
} from "../types";

type AudienceMode = "dual" | "plain" | "chemist";
const LEADLAB_AUD_KEY = "mollab_leadlab_audience_v1";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  activeProjectId?: number | "";
  requestedTab?: { tab: "optimizer" | "bioisosteres" | "retro"; seq: number } | null;
  incomingHandoff?: {
    smiles: string;
    name: string;
    objective: string;
    sourceLabel: string;
  } | null;
  onClearIncomingHandoff?: () => void;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onSendToCompare?: (items: { name: string; smiles: string }[]) => void;
  onSendToStoichiometry?: (handoff: Omit<StoichiometryHandoff, "seq">) => void;
  onOpenBenchFormulation?: (smiles: string, name: string) => void;
  onLibraryChanged?: () => void;
  onOpenPbpkOverlay: (compounds: { name: string; smiles: string }[]) => void;
}

export const LeadLabPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  activeProjectId,
  requestedTab = null,
  incomingHandoff,
  onClearIncomingHandoff,
  onChangeActive,
  onOpenProfiler,
  onAddToCompare,
  onSendToCompare,
  onSendToStoichiometry,
  onOpenBenchFormulation,
  onLibraryChanged,
  onOpenPbpkOverlay,
}) => {
  const [tab, setTab] = useState<"optimizer" | "bioisosteres" | "retro">(requestedTab?.tab ?? "optimizer");
  useEffect(() => {
    if (requestedTab?.tab) setTab(requestedTab.tab);
  }, [requestedTab]);
  const [audience, setAudience] = useAudienceMode();
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [nameInput, setNameInput] = useState(activeName);
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);

  // Starting triage, Bioisosteres & History (all zero-LLM!)
  const [triage, setTriage] = useState<LeadTriageResponse | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [bioRes, setBioRes] = useState<BioisostereResponse | null>(null);
  const [bioLoading, setBioLoading] = useState(false);
  const [bioErr, setBioErr] = useState<string | null>(null);
  const [history, setHistory] = useState<LeadLabHistoryResponse | null>(null);
  const [saveWinnersBusy, setSaveWinnersBusy] = useState(false);
  const [saveWinnersMsg, setSaveWinnersMsg] = useState<string | null>(null);

  // Lead Optimization Loop state
  const [objective, setObjective] = useState(
    () =>
      DOMAIN_PROFILES.find((d) => d.id === domainProfile)?.defaultObjective ||
      DOMAIN_PROFILES[0].defaultObjective
  );
  const [generations, setGenerations] = useState(3);
  const [candidatesPerGen, setCandidatesPerGen] = useState(8);
  const [targetHerg, setTargetHerg] = useState(0.3);
  const [targetDili, setTargetDili] = useState(0.4);
  const [targetF, setTargetF] = useState(50);
  const [useCnsTarget, setUseCnsTarget] = useState(false);
  const [targetCns, setTargetCns] = useState(4.0);
  const [includeDocking, setIncludeDocking] = useState(false);
  const [dockingPdb, setDockingPdb] = useState(
    domainProfile.startsWith("agro_") ? "6J63" : "3LN1"
  );
  const [useDeepReasoning, setUseDeepReasoning] = useState(false);
  const isAgro = domainProfile.startsWith("agro_");
  const [dockingTargets, setDockingTargets] = useState<DockingTargetItem[]>([]);
  const [enforceRegSafeGates, setEnforceRegSafeGates] = useState(() => domainProfile.startsWith("agro_"));
  const [avoidPmtVpvm, setAvoidPmtVpvm] = useState(true);
  const [avoidTfaTriazole, setAvoidTfaTriazole] = useState(true);
  const [maxGus, setMaxGus] = useState(2.8);
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [cofoldValBySmiles, setCofoldValBySmiles] = useState<Record<string, CofoldingSelectivityPairResponse>>({});
  const [cofoldValBusySmiles, setCofoldValBusySmiles] = useState<string | null>(null);
  const [cofoldValErr, setCofoldValErr] = useState<string | null>(null);

  const [optRes, setOptRes] = useState<LeadOptLoopResponse | null>(null);
  const [optLoading, setOptLoading] = useState(false);
  const [optErr, setOptErr] = useState<string | null>(null);
  const [activeGenTab, setActiveGenTab] = useState<number>(1);

  // Retrosynthesis state
  const [maxSteps, setMaxSteps] = useState(4);
  const [retroRes, setRetroRes] = useState<RetrosynthesisResponse | null>(null);
  const [retroLoading, setRetroLoading] = useState(false);
  const [retroErr, setRetroErr] = useState<string | null>(null);
  const optElapsed = useElapsedSeconds(optLoading);
  const retroElapsed = useElapsedSeconds(retroLoading);
  const cofoldValElapsed = useElapsedSeconds(Boolean(cofoldValBusySmiles));
  useTrackComputeJob(optLoading, "leadlab-opt", "Lead Opt Loop", "#/mollab/leadlab");
  useTrackComputeJob(retroLoading, "leadlab-retro", "Retrosynthesis", "#/mollab/leadlab");
  useTrackComputeJob(Boolean(cofoldValBusySmiles), "leadlab-cofold", "Boltz-2 Selectivity", "#/mollab/leadlab");

  const optSeqRef = useRef(0);
  const retroSeqRef = useRef(0);
  const syncedOptSmilesRef = useRef<string | null>(null);
  const lastOptInputRef = useRef<string>("");
  const lastRetroInputRef = useRef<string>("");

  const loadHistory = useCallback(() => {
    mollabApi
      .getLeadLabHistory(10)
      .then(setHistory)
      .catch(() => {});
  }, []);

  const hydrateLatest = useCallback(async (smi: string) => {
    const clean = smi.trim();
    if (!clean) return;
    const oSeq = ++optSeqRef.current;
    const rSeq = ++retroSeqRef.current;
    setTriageLoading(true);
    const [rOpt, rRet, rTri] = await Promise.allSettled([
      mollabApi.getLatestLeadOpt(clean),
      mollabApi.getLatestRetrosynthesis(clean),
      mollabApi.getLeadTriage(clean, activeName, domainProfile),
    ]);
    if (oSeq === optSeqRef.current) {
      setTriageLoading(false);
      if (rTri.status === "fulfilled" && rTri.value) setTriage(rTri.value);
      if (rOpt.status === "fulfilled" && rOpt.value) {
        setOptRes(rOpt.value);
        lastOptInputRef.current = rOpt.value.parent_smiles;
        if (rOpt.value.generations.length > 1) {
          setActiveGenTab(rOpt.value.generations[rOpt.value.generations.length - 1].generation);
        }
      }
    }
    if (rSeq === retroSeqRef.current && rRet.status === "fulfilled" && rRet.value) {
      setRetroRes(rRet.value);
      lastRetroInputRef.current = rRet.value.target_smiles;
    }
  }, [activeName, domainProfile]);

  useEffect(() => {
    setSmilesInput(activeSmiles);
    setNameInput(activeName);
    if (syncedOptSmilesRef.current === activeSmiles) {
      syncedOptSmilesRef.current = null;
      return;
    }
    setOptRes(null);
    setRetroRes(null);
    setBioRes(null);
    setBioErr(null);
    setOptErr(null);
    setRetroErr(null);
    setSaveWinnersMsg(null);
    void hydrateLatest(activeSmiles);
  }, [activeSmiles, activeName, hydrateLatest]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    mollabApi
      .listQsarModels()
      .then(setQsarModels)
      .catch(() => {
        // non-fatal
      });
    mollabApi
      .listDockingTargets()
      .then(setDockingTargets)
      .catch(() => {
        // non-fatal
      });
  }, []);

  const orderedTargetGroups = useMemo(() => {
    const agro = dockingTargets.filter((t) => t.domain === "agro");
    const pharma = dockingTargets.filter((t) => t.domain !== "agro");
    return isAgro
      ? [
          { label: `Agro / Crop Protection (${agro.length})`, items: agro },
          { label: `Pharma / Human Targets (${pharma.length})`, items: pharma },
        ]
      : [
          { label: `Pharma / Human Targets (${pharma.length})`, items: pharma },
          { label: `Agro / Crop Protection (${agro.length})`, items: agro },
        ];
  }, [dockingTargets, isAgro]);

  const handoffObjectiveRef = useRef(false);
  useEffect(() => {
    if (!incomingHandoff) return;
    setTab("optimizer");
    if (incomingHandoff.smiles) setSmilesInput(incomingHandoff.smiles);
    if (incomingHandoff.name) setNameInput(incomingHandoff.name);
    if (incomingHandoff.objective) {
      handoffObjectiveRef.current = true;
      setObjective(incomingHandoff.objective);
    }
    setHandoffBanner(incomingHandoff.sourceLabel || "Profiler Liability Remediation");
    onClearIncomingHandoff?.();
  }, [incomingHandoff, onClearIncomingHandoff]);

  useEffect(() => {
    const match = DOMAIN_PROFILES.find((d) => d.id === domainProfile);
    if (match && !handoffObjectiveRef.current) {
      setObjective((prev) => {
        const isDefault = DOMAIN_PROFILES.some((d) => d.defaultObjective === prev);
        return isDefault ? match.defaultObjective : prev;
      });
    }
    handoffObjectiveRef.current = false;
    setEnforceRegSafeGates(domainProfile.startsWith("agro_"));
    setDockingPdb((prev) => {
      if (domainProfile.startsWith("agro_") && (prev === "3LN1" || prev === "1IEP" || prev === "4EY7")) return "6J63";
      if (domainProfile === "pharma_cns" && prev === "6J63") return "4EY7";
      if (domainProfile === "pharma_oncology" && prev === "6J63") return "1IEP";
      if (!domainProfile.startsWith("agro_") && prev === "6J63") return "3LN1";
      return prev;
    });
  }, [domainProfile]);

  const handleRunOptimizer = async (force = false) => {
    const clean = smilesInput.trim();
    if (!clean) return;
    const seq = ++optSeqRef.current;
    setOptLoading(true);
    setOptErr(null);
    try {
      const res = await mollabApi.runLeadOptLoop({
        smiles: clean,
        name: nameInput.trim() || undefined,
        domain_profile: domainProfile,
        objective,
        generations,
        candidates_per_gen: candidatesPerGen,
        include_docking: includeDocking,
        docking_pdb_id: dockingPdb,
        target_herg_max: targetHerg,
        target_dili_max: targetDili,
        target_f_min: targetF,
        target_cns_mpo_min: useCnsTarget ? targetCns : null,
        use_deep_reasoning: useDeepReasoning,
        enforce_reg_safe_gates: isAgro && enforceRegSafeGates,
        avoid_pmt_vpvm: isAgro && enforceRegSafeGates ? avoidPmtVpvm : false,
        avoid_tfa_triazole: isAgro && enforceRegSafeGates ? avoidTfaTriazole : false,
        max_gus: isAgro && enforceRegSafeGates ? maxGus : 10,
        qsar_model_id: selectedQsarId === "" ? null : Number(selectedQsarId),
        force,
      });
      if (seq !== optSeqRef.current) return;
      setOptRes(res);
      lastOptInputRef.current = clean;
      setActiveGenTab(res.generations.length > 1 ? res.generations[1].generation : 0);
      syncedOptSmilesRef.current = res.parent_smiles;
      onChangeActive(res.parent_smiles, res.parent_name);
      loadHistory();
    } catch (e) {
      if (seq === optSeqRef.current) {
        setOptErr(e instanceof Error ? e.message : "Lead optimization loop failed");
      }
    } finally {
      if (seq === optSeqRef.current) {
        setOptLoading(false);
      }
    }
  };

  const handleRunBioisosteres = async () => {
    const clean = smilesInput.trim();
    if (!clean) return;
    setBioLoading(true);
    setBioErr(null);
    try {
      const res = await mollabApi.generateBioisosteres({
        smiles: clean,
        name: nameInput.trim(),
        domain_profile: domainProfile,
        max_variants: 18,
      });
      setBioRes(res);
    } catch (e) {
      setBioErr(e instanceof Error ? e.message : "Bioisostere swap generation failed.");
    } finally {
      setBioLoading(false);
    }
  };

  const handleSaveWinnersToProject = async () => {
    if (!optRes || !optRes.top_winners.length || saveWinnersBusy) return;
    if (!activeProjectId) {
      setSaveWinnersMsg("Select an active project in the top bar first.");
      return;
    }
    setSaveWinnersBusy(true);
    setSaveWinnersMsg(null);
    try {
      let ok = 0;
      for (const c of optRes.top_winners.slice(0, 6)) {
        try {
          await mollabApi.saveCompound({
            project_id: Number(activeProjectId),
            name: c.name,
            smiles: c.canonical_smiles,
            tags: ["lead-opt", `gen-${c.generation}`],
            notes: `MPO ${c.mpo_score}/100 | ${c.modification} | ${c.rationale}`,
          });
          ok++;
        } catch {
          // ignore dupes
        }
      }
      setSaveWinnersMsg(`Saved ${ok}/${Math.min(6, optRes.top_winners.length)} evolved winners to active project.`);
      onLibraryChanged?.();
    } finally {
      setSaveWinnersBusy(false);
    }
  };

  const handleRunRetro = async (
    smiOverride?: string,
    nameOverride?: string,
    force = false,
    mode: "ai" | "brics" = "ai"
  ) => {
    const clean = (smiOverride ?? smilesInput).trim();
    const nm = (nameOverride ?? nameInput).trim();
    if (!clean) return;
    const seq = ++retroSeqRef.current;
    if (smiOverride) {
      setSmilesInput(clean);
      if (nm) setNameInput(nm);
      setTab("retro");
    }
    setRetroLoading(true);
    setRetroErr(null);
    try {
      const res = await mollabApi.planRetrosynthesis({
        smiles: clean,
        name: nm || undefined,
        max_steps: maxSteps,
        use_deep_reasoning: useDeepReasoning,
        mode,
        force,
      });
      if (seq !== retroSeqRef.current) return;
      setRetroRes(res);
      lastRetroInputRef.current = clean;
      loadHistory();
    } catch (e) {
      if (seq === retroSeqRef.current) {
        setRetroErr(e instanceof Error ? e.message : "Retrosynthesis route generation failed");
      }
    } finally {
      if (seq === retroSeqRef.current) {
        setRetroLoading(false);
      }
    }
  };

  const trajectoryData = (optRes?.generations ?? []).map((g) => ({
    label: g.generation === 0 ? "Gen 0 (Parent)" : `Gen ${g.generation}`,
    best: g.best_score,
    mean: g.mean_score,
  }));

  const currentGenObj =
    optRes?.generations.find((g) => g.generation === activeGenTab) ??
    optRes?.generations[0] ??
    null;

  return (
    <div className="space-y-4">
      {IS_STANDALONE && (
        <div className="px-3.5 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-[11px] text-cyan-100/90">
          <strong className="text-cyan-200">Browser Demo:</strong> Browse curated lead optimization &amp; bioisostere examples. Live RDKit R-group enumeration, SMARTS hopping &amp; retrosynthesis require a self-hosted MolLab server.
        </div>
      )}
      <PageTabBar
        ariaLabel="Lead optimization and retrosynthesis"
        activeId={tab}
        onChange={setTab}
        tabs={[
          {
            id: "optimizer",
            label: "Lead Optimizer",
            icon: <Sparkles className="w-3.5 h-3.5" />,
            badge: optRes ? `${optRes.generations.length} gen` : null,
          },
          {
            id: "bioisosteres",
            label: "Bioisostere Swaps",
            icon: <Wand2 className="w-3.5 h-3.5" />,
            badge: bioRes ? bioRes.variants.length : null,
          },
          {
            id: "retro",
            label: "Retrosynthesis",
            icon: <Beaker className="w-3.5 h-3.5" />,
            badge: retroRes?.steps?.length ?? null,
          },
        ]}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]"
              role="group"
              aria-label="Lead Lab explanation mode"
            >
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
            <InfoTooltip
              term={tab === "optimizer" ? "evolutionary_opt" : tab === "bioisosteres" ? "bioisostere_swaps" : "retrosynthesis"}
              showIcon
            >
              <span className="text-[11px] text-slate-400 hidden xl:inline">
                {tab === "optimizer"
                  ? "Closed-loop AI design + GPU multi-gen MPO"
                  : tab === "bioisosteres"
                  ? "27 instant zero-LLM SMARTS soft-spot swaps"
                  : "Offline BRICS + AI synthesis & ICH M7 / CoG scorecard"}
              </span>
            </InfoTooltip>
          </div>
        }
      />

      {/* Starting Hit Liability Triage Strip (zero LLM) */}
      {tab === "optimizer" && (
        <LeadTriageStrip
          triage={triage}
          loading={triageLoading}
          domainProfile={domainProfile}
          audience={audience}
          onApplyObjective={(obj, lbl) => {
            setObjective(obj);
            setHandoffBanner(`Triage Chip: ${lbl}`);
          }}
          onOpenBioisosteres={() => {
            setTab("bioisosteres");
            if (!bioRes && !bioLoading) void handleRunBioisosteres();
          }}
        />
      )}

      {/* Top Mode Switcher & Compound Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Compound Name"
            className="lg:col-span-3 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
          />
          <input
            type="text"
            value={smilesInput}
            onChange={(e) => setSmilesInput(e.target.value)}
            placeholder="Starting or Target SMILES"
            className="lg:col-span-9 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
          />
        </div>

        {tab === "bioisosteres" ? (
          <div className="pt-1 text-[11px] text-slate-400">
            Instant deterministic transforms run directly on the active compound above — no API key required.
          </div>
        ) : tab === "optimizer" ? (
          <div className="space-y-3 pt-1">
            {handoffBanner && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/40 text-[11px] text-cyan-200">
                <span>
                  <strong>Targeted Liability Handoff:</strong> Objective pre-loaded from{" "}
                  <span className="font-semibold text-white">{handoffBanner}</span> — review constraints and run optimization.
                </span>
                <button
                  type="button"
                  onClick={() => setHandoffBanner(null)}
                  className="p-0.5 rounded text-slate-400 hover:text-white"
                  aria-label="Dismiss handoff banner"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-start gap-2">
              <textarea
                rows={2}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Optimization goal (e.g. lower hERG below 0.25 while preserving CNS penetration)"
                className="flex-1 min-w-[280px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 leading-snug resize-y"
              />
              <button
                type="button"
                disabled={optLoading}
                onClick={() =>
                  void handleRunOptimizer(
                    Boolean(
                      optRes &&
                        (smilesInput.trim() === optRes.parent_smiles ||
                          smilesInput.trim() === lastOptInputRef.current)
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50 shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {optLoading
                  ? `Evolving (${generations} gens)... (${formatElapsed(optElapsed)})`
                  : optRes &&
                    (smilesInput.trim() === optRes.parent_smiles ||
                      smilesInput.trim() === lastOptInputRef.current)
                  ? "Re-run Evolution"
                  : "Launch Optimization Loop"}
              </button>
            </div>

            <div
              className={`grid gap-2.5 pt-1 border-t border-slate-800/80 ${
                isAgro ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-6"
              }`}
            >
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Generations (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={generations}
                  onChange={(e) => setGenerations(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Analogs / Gen (4–12)</label>
                <input
                  type="number"
                  min={4}
                  max={12}
                  value={candidatesPerGen}
                  onChange={(e) => setCandidatesPerGen(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              {!isAgro && (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Max hERG Prob</label>
                  <input
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={0.9}
                    value={targetHerg}
                    onChange={(e) => setTargetHerg(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  />
                </div>
              )}
              {isAgro ? (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Max GUS Leaching</label>
                  <input
                    type="number"
                    step={0.2}
                    min={1.0}
                    max={6.0}
                    value={maxGus}
                    onChange={(e) => setMaxGus(Number(e.target.value) || 2.8)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-200"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Max DILI Prob</label>
                  <input
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={0.9}
                    value={targetDili}
                    onChange={(e) => setTargetDili(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  />
                </div>
              )}
              {!isAgro && (
                <>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Min Oral F%</label>
                    <input
                      type="number"
                      min={10}
                      max={95}
                      value={targetF}
                      onChange={(e) => setTargetF(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useCnsTarget}
                        onChange={(e) => setUseCnsTarget(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Target CNS MPO ≥</span>
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      max={6}
                      disabled={!useCnsTarget}
                      value={targetCns}
                      onChange={(e) => setTargetCns(Number(e.target.value))}
                      className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-40"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDocking}
                  onChange={(e) => setIncludeDocking(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Include GPU 3D Docking in MPO Loop (slower, scores pocket fit)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-violet-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useDeepReasoning}
                  onChange={(e) => setUseDeepReasoning(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Deep Reasoning (gemini-4-carbon · High Thinking)</span>
              </label>
              {includeDocking && (
                <select
                  value={dockingPdb}
                  onChange={(e) => setDockingPdb(e.target.value)}
                  className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-cyan-200 max-w-[300px]"
                >
                  {dockingTargets.length > 0 ? (
                    orderedTargetGroups
                      .filter((g) => g.items.length > 0)
                      .map((g) => (
                        <optgroup key={g.label} label={g.label}>
                          {g.items.map((t) => (
                            <option key={t.pdb_id} value={t.pdb_id}>
                              {t.pdb_id} · {t.name}
                              {t.moa_code ? ` (${t.moa_code})` : ""}
                            </option>
                          ))}
                        </optgroup>
                      ))
                  ) : (
                    <option value={dockingPdb}>{dockingPdb}</option>
                  )}
                </select>
              )}
              {qsarModels.length > 0 && (
                <select
                  value={selectedQsarId}
                  onChange={(e) => setSelectedQsarId(e.target.value ? Number(e.target.value) : "")}
                  className="px-2.5 py-1 rounded bg-slate-900 border border-violet-500/40 text-violet-200 max-w-[260px]"
                >
                  <option value="">Co-Optimize Saved QSAR: None</option>
                  {qsarModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.target_units ? ` (${m.target_units})` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {domainProfile.startsWith("agro_") && (
              <div className="flex flex-wrap items-center gap-3 pt-1.5 border-t border-slate-800/70 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-emerald-200 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enforceRegSafeGates}
                    onChange={(e) => setEnforceRegSafeGates(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Enforce Regulatory-Safe Agro Gates</span>
                </label>
                {enforceRegSafeGates && (
                  <>
                    <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={avoidPmtVpvm}
                        onChange={(e) => setAvoidPmtVpvm(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Penalize PMT/vPvM</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={avoidTfaTriazole}
                        onChange={(e) => setAvoidTfaTriazole(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Penalize CF3/Triazole</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-slate-300">
                      <span>Max GUS:</span>
                      <input
                        type="number"
                        step={0.2}
                        min={1.0}
                        max={6.0}
                        value={maxGus}
                        onChange={(e) => setMaxGus(Number(e.target.value) || 2.8)}
                        className="w-14 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-200"
                      />
                    </label>
                  </>
                )}
              </div>
            )}

            {optErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {optErr}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span>Max Steps:</span>
                <input
                  type="number"
                  min={2}
                  max={6}
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-[11px] text-violet-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useDeepReasoning}
                  onChange={(e) => setUseDeepReasoning(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Deep Reasoning (gemini-4-carbon · High Thinking)</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={retroLoading}
                onClick={() => void handleRunRetro(undefined, undefined, false, "brics")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {retroLoading ? `Disconnecting... (${formatElapsed(retroElapsed)})` : "Instant BRICS (Offline · Free)"}
              </button>
              <button
                type="button"
                disabled={retroLoading}
                onClick={() =>
                  void handleRunRetro(
                    undefined,
                    undefined,
                    Boolean(
                      retroRes &&
                        !retroRes.model.includes("BRICS") &&
                        (smilesInput.trim() === retroRes.target_smiles ||
                          smilesInput.trim() === lastRetroInputRef.current)
                    ),
                    "ai"
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Beaker className="w-3.5 h-3.5" />
                {retroLoading
                  ? `Planning Synthesis... (${formatElapsed(retroElapsed)})`
                  : retroRes &&
                    !retroRes.model.includes("BRICS") &&
                    (smilesInput.trim() === retroRes.target_smiles ||
                      smilesInput.trim() === lastRetroInputRef.current)
                  ? "Regenerate AI Route"
                  : "Plan AI Route (Gemini / Ollama)"}
              </button>
            </div>
          </div>
        )}

        {tab === "retro" && retroErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {retroErr}
          </div>
        )}
      </div>

      {/* BIOISOSTERE SWAPS TAB */}
      {tab === "bioisosteres" && (
        <BioisosterePanel
          smilesInput={smilesInput}
          nameInput={nameInput}
          domainProfile={domainProfile}
          activeProjectId={activeProjectId}
          audience={audience}
          data={bioRes}
          loading={bioLoading}
          err={bioErr}
          onGenerate={() => void handleRunBioisosteres()}
          onOpenProfiler={onOpenProfiler}
          onOpenRetro={(s, n) => void handleRunRetro(s, n, false, "brics")}
          onAddToCompare={onAddToCompare}
          onSendToCompare={onSendToCompare}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {/* OPTIMIZER RESULTS */}
      {tab === "optimizer" && optRes && (
        <div className="space-y-5">
          {optRes.warnings && optRes.warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                {optRes.warnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            </div>
          )}

          {/* Score Trajectory & Gain Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <InfoTooltip term="mpo_fitness" showIcon>
                  <span className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                    Evolution Summary
                  </span>
                </InfoTooltip>
                {optRes.cached && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                    Cached
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">Parent MPO</div>
                  <div className="text-lg font-bold text-slate-200 tabular-nums">
                    {optRes.parent_score}
                  </div>
                </div>
                <div className="bg-slate-900/80 border border-emerald-500/35 rounded-lg p-2.5">
                  <div className="text-[10px] text-emerald-300">Best Evolved</div>
                  <div className="text-lg font-bold text-emerald-300 tabular-nums">
                    {optRes.best_score}
                  </div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-cyan-300">MPO Gain</div>
                  <div className="text-lg font-bold text-cyan-300 tabular-nums">
                    {optRes.score_gain > 0 ? `+${optRes.score_gain}` : optRes.score_gain}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400">
                Evaluated <strong className="text-slate-200">{optRes.total_evaluated}</strong> RDKit-validated analogs across{" "}
                <strong className="text-slate-200">{optRes.generations.length - 1}</strong> generation(s) using{" "}
                <span className="text-violet-300">{optRes.model}</span> + local GPU ADMET-AI/PBPK.
              </div>
            </div>

            <div className="lg:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
              <div className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                MPO Fitness Trajectory (Gen 0 → Gen {optRes.generations.length - 1})
              </div>
              <div className="h-[170px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trajectoryData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={10} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1120", borderColor: "#334155", fontSize: "11px" }}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="best" name="Best Candidate MPO" stroke="#34d399" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="mean" name="Generation Mean MPO" stroke="#38bdf8" strokeWidth={1.8} strokeDasharray="4 4" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Top Winners Leaderboard */}
          {optRes.top_winners.length > 0 && (
            <div className="bg-[#0d1424] border border-emerald-500/30 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Top Evolved Lead Candidates ({optRes.top_winners.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {onSendToCompare && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendToCompare([
                          { name: `${optRes.parent_name} (Parent)`, smiles: optRes.parent_smiles },
                          ...optRes.top_winners.map((c) => ({ name: c.name, smiles: c.canonical_smiles })),
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
                    >
                      <GitCompare className="w-3 h-3" />
                      Send Winners → Compare / SAR
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saveWinnersBusy}
                    onClick={() => void handleSaveWinnersToProject()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10.5px] font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    <Database className="w-3 h-3 text-cyan-300" />
                    {saveWinnersBusy ? "Saving..." : "Save Winners to Project"}
                  </button>
                  <SaveToNotebookButton
                    entryKey={`lead-opt-${optRes.parent_smiles}-${optRes.best_score}`}
                    buildPayload={() => ({
                      project_id: activeProjectId ? Number(activeProjectId) : null,
                      category: "lab_note",
                      title: `Lead Opt: ${optRes.parent_name} (${optRes.parent_score} → ${optRes.best_score} MPO)`,
                      content: [
                        `### Evolutionary Optimization — ${optRes.parent_name}`,
                        `- **Objective:** ${optRes.objective}`,
                        `- **Gain:** ${optRes.parent_score} → ${optRes.best_score} (+${optRes.score_gain}) across ${optRes.generations.length} gen (${optRes.total_evaluated} evaluated)`,
                        ...optRes.top_winners.slice(0, 5).map((w) => `- **${w.name}** (MPO ${w.mpo_score}): ${w.modification}`),
                      ].join("\n"),
                      active_smiles: optRes.parent_smiles,
                      active_name: optRes.parent_name,
                      tags: ["lead-opt", "dmta"],
                    })}
                  />
                </div>
              </div>
              {saveWinnersMsg && (
                <div className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                  <Check className="w-3.5 h-3.5" /> {saveWinnersMsg}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {optRes.top_winners.map((cand, idx) => (
                  <div
                    key={`${cand.canonical_smiles}-${idx}`}
                    className="bg-slate-900/75 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-violet-200 truncate">
                            #{idx + 1} · {cand.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Gen {cand.generation} · {cand.modification}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                            cand.passes_all
                              ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                              : "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                          }`}
                        >
                          MPO {cand.mpo_score}
                        </span>
                      </div>

                      <div
                        className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden"
                        dangerouslySetInnerHTML={{ __html: cand.svg }}
                      />

                      <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
                          QED {cand.qed}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            cand.passes_herg ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-200"
                          }`}
                        >
                          hERG {cand.herg_prob ?? "—"}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            cand.passes_dili ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-200"
                          }`}
                        >
                          DILI {cand.dili_prob ?? "—"}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            cand.passes_f ? "bg-cyan-500/15 text-cyan-200" : "bg-amber-500/20 text-amber-200"
                          }`}
                        >
                          F {cand.pbpk_bioavail_pct ?? "—"}%
                        </span>
                        {cand.docking_affinity_kcal != null && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200">
                            {cand.docking_affinity_kcal} kcal
                          </span>
                        )}
                        {cand.qsar_pred != null && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/35 text-violet-200">
                            QSAR {cand.qsar_pred}
                            {cand.qsar_ad_status ? ` (${cand.qsar_ad_status})` : ""}
                          </span>
                        )}
                        {cand.alerts_count > 0 ? (
                          <span
                            title={
                              cand.alert_tags && cand.alert_tags.length > 0
                                ? `Structural alerts: ${cand.alert_tags.join(", ")}`
                                : `${cand.alerts_count} structural alert(s)`
                            }
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border cursor-help ${
                              (cand.high_alerts_count ?? 0) > 0
                                ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                : "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            }`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {cand.high_alerts_count ? `${cand.high_alerts_count} high` : `${cand.alerts_count} alert`}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            0 alerts
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-300 leading-snug">{cand.rationale}</p>

                      {cand.eu_verdict && (
                        <div className="flex flex-wrap gap-1 text-[9.5px]">
                          <span
                            className={`px-1.5 py-0.5 rounded border font-semibold ${
                              cand.eu_verdict.includes("Not Approvable")
                                ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                : cand.eu_verdict.includes("Mitigation")
                                ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                            }`}
                          >
                            EU: {cand.eu_verdict}
                          </span>
                          {cand.pmt_status && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200">
                              PMT: {cand.pmt_status}
                            </span>
                          )}
                          {cand.gus_score != null && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-200 font-mono">
                              GUS {cand.gus_score}
                            </span>
                          )}
                          {cand.degradate_trap_count != null && cand.degradate_trap_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-200 font-semibold">
                              {cand.degradate_trap_count} Deg Trap(s)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className={`grid gap-1 ${onOpenBenchFormulation ? "grid-cols-5" : "grid-cols-4"}`}>
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(cand.canonical_smiles, cand.name)}
                          className="px-1 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold whitespace-nowrap"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRunRetro(cand.canonical_smiles, cand.name, false)}
                          className="px-1 py-1 rounded bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 text-[10px] font-semibold whitespace-nowrap"
                        >
                          Synth
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPbpkOverlay([
                              { name: optRes.parent_name, smiles: optRes.parent_smiles },
                              { name: cand.name, smiles: cand.canonical_smiles },
                            ])
                          }
                          className="px-1 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold whitespace-nowrap"
                        >
                          PBPK
                        </button>
                        {onOpenBenchFormulation && (
                          <button
                            type="button"
                            title="Open in Bench → Formulation"
                            onClick={() => onOpenBenchFormulation(cand.canonical_smiles, cand.name)}
                            className="px-1 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[10px] font-semibold whitespace-nowrap"
                          >
                            Form
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddToCompare(cand.canonical_smiles, cand.name)}
                          className="px-1 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] whitespace-nowrap"
                        >
                          + Comp
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={cofoldValBusySmiles === cand.canonical_smiles}
                        onClick={async () => {
                          setCofoldValBusySmiles(cand.canonical_smiles);
                          setCofoldValErr(null);
                          try {
                            const res = await mollabApi.runCofoldingSelectivityPair({
                              ligand_smiles: cand.canonical_smiles,
                              ligand_name: cand.name,
                              target_pdb_id: dockingPdb || (domainProfile.startsWith("agro_") ? "6J63" : "3LN1"),
                              engine: "boltz2",
                            });
                            setCofoldValBySmiles((prev) => ({ ...prev, [cand.canonical_smiles]: res }));
                          } catch (err) {
                            setCofoldValErr(err instanceof Error ? err.message : "Boltz-2 selectivity check failed.");
                          } finally {
                            setCofoldValBusySmiles(null);
                          }
                        }}
                        className="w-full px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 text-[10px] font-semibold disabled:opacity-50"
                      >
                        {cofoldValBusySmiles === cand.canonical_smiles
                          ? `Running Boltz-2 Target vs. Off-Target... (${formatElapsed(cofoldValElapsed)})`
                          : "Validate Hit (Boltz-2 Selectivity)"}
                      </button>
                      {cofoldValErr && cofoldValBusySmiles === null && (
                        <div className="text-[10px] text-rose-300">{cofoldValErr}</div>
                      )}
                      {cofoldValBySmiles[cand.canonical_smiles] && (
                        <div className="px-2 py-1 rounded bg-slate-950/80 border border-indigo-500/35 text-[10px] text-indigo-100 flex items-center justify-between gap-2">
                          <span>
                            {cofoldValBySmiles[cand.canonical_smiles].target_pdb_id} vs{" "}
                            {cofoldValBySmiles[cand.canonical_smiles].offtarget_pdb_id}:{" "}
                            <strong>{cofoldValBySmiles[cand.canonical_smiles].selectivity_verdict}</strong>
                          </span>
                          {cofoldValBySmiles[cand.canonical_smiles].delta_iptm != null && (
                            <span className="font-mono text-emerald-300">
                              ΔipTM {cofoldValBySmiles[cand.canonical_smiles].delta_iptm! >= 0 ? "+" : ""}
                              {cofoldValBySmiles[cand.canonical_smiles].delta_iptm}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Generation-by-Generation Explorer */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">Generation Explorer</span>
              <div className="flex flex-wrap gap-1">
                {optRes.generations.map((g) => (
                  <button
                    key={g.generation}
                    type="button"
                    onClick={() => setActiveGenTab(g.generation)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                      activeGenTab === g.generation
                        ? "bg-violet-500/20 border-violet-400 text-violet-200"
                        : "bg-slate-900 border-slate-800 text-slate-400"
                    }`}
                  >
                    {g.generation === 0 ? "Gen 0 (Parent)" : `Gen ${g.generation} (${g.valid_count})`}
                  </button>
                ))}
              </div>
            </div>

            {currentGenObj && (
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Candidate</th>
                      <th className="px-3 py-2">Edit</th>
                      <th className="px-3 py-2">MPO</th>
                      <th className="px-3 py-2">cLogP / QED / SA</th>
                      <th className="px-3 py-2">hERG / DILI</th>
                      <th className="px-3 py-2">Oral F%</th>
                      <th className="px-3 py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 tabular-nums">
                    {currentGenObj.candidates.map((c, idx) => (
                      <tr key={`${c.canonical_smiles}-${idx}`} className="hover:bg-slate-900/50">
                        <td className="px-3 py-2 font-semibold text-slate-100">{c.name}</td>
                        <td className="px-3 py-2 text-slate-300 max-w-[240px] truncate">{c.modification}</td>
                        <td className="px-3 py-2 font-bold text-emerald-300">
                          {c.mpo_score}
                          {c.qsar_pred != null && (
                            <div className="text-[10px] font-normal text-violet-300">
                              QSAR {c.qsar_pred}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-300">
                          {c.clogp} / {c.qed} / {c.sa_score}
                        </td>
                        <td className="px-3 py-2">
                          <span className={c.passes_herg ? "text-emerald-300" : "text-rose-300"}>
                            {c.herg_prob ?? "—"}
                          </span>{" "}
                          /{" "}
                          <span className={c.passes_dili ? "text-emerald-300" : "text-rose-300"}>
                            {c.dili_prob ?? "—"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-cyan-300">{c.pbpk_bioavail_pct ?? "—"}%</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenProfiler(c.canonical_smiles, c.name)}
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                            >
                              <FlaskConical className="w-3 h-3 inline mr-0.5" />
                              Profile
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddToCompare(c.canonical_smiles, c.name)}
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px]"
                            >
                              <GitCompare className="w-3 h-3 inline" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RETROSYNTHESIS ROUTE RESULTS */}
      {tab === "retro" && retroRes && (
        <div className="space-y-5">
          {/* Strategy Summary */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-100">
                  Synthesis Route: {retroRes.target_name}
                </h3>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold">
                  Difficulty: {retroRes.estimated_difficulty}
                </span>
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold">
                  Est. Overall Yield: {retroRes.overall_yield_est}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${
                    retroRes.target_match
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                  }`}
                >
                  {retroRes.target_match ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> Final Product Matches Target
                    </>
                  ) : (
                    "Review Final Product SMILES"
                  )}
                </span>
                {retroRes.cached && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                    Cached
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <SaveToNotebookButton
                  entryKey={`retro-${retroRes.target_smiles}-${retroRes.steps.length}-${retroRes.model}`}
                  buildPayload={() => ({
                    project_id: activeProjectId ? Number(activeProjectId) : null,
                    category: "lab_note",
                    title: `Synthesis Route — ${retroRes.target_name} (${retroRes.steps.length} steps)`,
                    content: [
                      `### ${retroRes.target_name} (${retroRes.model})`,
                      `- **Difficulty:** ${retroRes.estimated_difficulty} · **Est. Yield:** ${retroRes.overall_yield_est}`,
                      retroRes.scorecard ? `- **Scorecard:** ${retroRes.scorecard.chemist_detail}` : "",
                      retroRes.strategy_summary,
                      ...retroRes.steps.map((s) => `- **Step ${s.step_number} (${s.reaction_name}):** ${s.reagents} (${s.solvent}) — ${s.expected_yield}`),
                    ].filter(Boolean).join("\n"),
                    active_smiles: retroRes.target_smiles,
                    active_name: retroRes.target_name,
                    tags: ["retrosynthesis", "synthesis", "dmta"],
                  })}
                />
                <button
                  type="button"
                  disabled={retroLoading}
                  onClick={() =>
                    void handleRunRetro(
                      retroRes.target_smiles,
                      retroRes.target_name,
                      true,
                      retroRes.model.includes("BRICS") ? "brics" : "ai"
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
                >
                  <RefreshCw className={`w-3 h-3 ${retroLoading ? "animate-spin" : ""}`} />
                  Re-plan
                </button>
              </div>
            </div>

            <p className="text-slate-200 leading-relaxed">{retroRes.strategy_summary}</p>

            {retroRes.key_risks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {retroRes.key_risks.map((risk, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px]"
                  >
                    <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                    {risk}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Process & Cost-of-Goods Scorecard */}
          {retroRes.scorecard && (
            <RetroScorecardStrip scorecard={retroRes.scorecard} audience={audience} />
          )}

          {/* Starting Materials */}
          {retroRes.starting_materials.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <InfoTooltip term="ich_m7" showIcon>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Commercial Starting Building Blocks &amp; ICH M7 Screen
                  </h4>
                </InfoTooltip>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {retroRes.starting_materials.map((mat, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2"
                  >
                    <div className="font-semibold text-slate-100 truncate">{mat.name}</div>
                    <div className="text-[10px] text-cyan-300">
                      {mat.role} · {mat.commercial_availability}
                    </div>
                    {mat.svg ? (
                      <div
                        className="rounded-lg mol-svg-dark p-1 border border-slate-700 overflow-hidden flex items-center justify-center [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[140px]"
                        dangerouslySetInnerHTML={{ __html: mat.svg }}
                      />
                    ) : (
                      <div className="rounded bg-rose-500/10 border border-rose-500/30 p-2 text-[10px] text-rose-300">
                        Unvalidated SMILES: {mat.smiles}
                      </div>
                    )}
                    {mat.safety_alerts.length > 0 && (
                      <div className="space-y-1">
                        {mat.safety_alerts.map((al, ai) => (
                          <div
                            key={ai}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[9.5px]"
                          >
                            <ShieldAlert className="w-3 h-3 shrink-0" />
                            {al}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Forward Steps */}
          <div className="space-y-3">
            {retroRes.steps.map((st, idx) => (
              <div
                key={`${st.step_number}-${idx}`}
                className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-bold">
                      Step {st.step_number}
                    </span>
                    <span className="text-sm font-semibold text-slate-100">{st.reaction_name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-semibold">
                      Est. Yield: {st.expected_yield}
                    </span>
                    {onSendToStoichiometry && (
                      <button
                        type="button"
                        onClick={() => {
                          const smList = (st.reactants_smiles || "")
                            .split(".")
                            .map((x) => x.trim())
                            .filter(Boolean);
                          const bySmi = new Map(
                            retroRes.starting_materials.map((m) => [m.smiles.trim(), m])
                          );
                          const reagents: StoichiometryHandoff["reagents"] = smList.map((smi, ri) => {
                            const mat = bySmi.get(smi);
                            return {
                              name: mat?.name || `Reactant ${ri + 1}`,
                              smiles: smi,
                              mw: mat?.mw && mat.mw > 0 ? mat.mw : 150,
                              eq: ri === 0 ? 1.0 : 1.15,
                              role: ri === 0 ? "limiting" : "reagent",
                              purityPct: 98,
                            };
                          });
                          if (reagents.length === 0) {
                            reagents.push({
                              name: "Starting Material",
                              smiles: st.reactants_smiles,
                              mw: 150,
                              eq: 1.0,
                              role: "limiting",
                              purityPct: 98,
                            });
                          }
                          const isFinal = idx === retroRes.steps.length - 1;
                          const prodMw =
                            isFinal && triage?.mw && triage.mw > 0
                              ? triage.mw
                              : Math.max(
                                  100,
                                  reagents.reduce((acc, r) => acc + r.mw, 0) * 0.9
                                );
                          onSendToStoichiometry({
                            title: `Step ${st.step_number}: ${st.reaction_name}`,
                            productName: isFinal
                              ? retroRes.target_name || "Target Product"
                              : `Intermediate ${st.step_number}`,
                            productSmiles: st.product_smiles,
                            productMw: Number(prodMw.toFixed(2)),
                            reagents,
                            solvent: st.solvent || undefined,
                          });
                        }}
                        title="Pre-fill this step in Bench → Stoichiometry & Yield"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
                      >
                        <Scale className="w-3 h-3 shrink-0" />
                        <span>Scale in Bench Stoichiometry →</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-11 gap-3 items-center">
                  <div className="lg:col-span-4 space-y-1">
                    <div className="text-[10px] uppercase text-slate-400 font-semibold">Reactants</div>
                    {st.reactants_svg ? (
                      <div
                        className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[170px]"
                        dangerouslySetInnerHTML={{ __html: st.reactants_svg }}
                      />
                    ) : (
                      <div className="p-3 rounded bg-slate-900 border border-rose-500/40 text-rose-300 font-mono text-[10px]">
                        {st.reactants_smiles}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-3 bg-slate-900/75 border border-slate-800 rounded-lg p-3 space-y-1.5 text-center">
                    <ArrowRight className="w-5 h-5 text-emerald-400 mx-auto" />
                    <div className="font-semibold text-emerald-200">{st.reagents || "Standard conditions"}</div>
                    <div className="text-[11px] text-slate-300">{st.solvent}</div>
                    <div className="text-[10px] text-slate-400">{st.conditions}</div>
                  </div>

                  <div className="lg:col-span-4 space-y-1">
                    <div className="text-[10px] uppercase text-slate-400 font-semibold">Product</div>
                    {st.product_svg ? (
                      <div
                        className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[170px]"
                        dangerouslySetInnerHTML={{ __html: st.product_svg }}
                      />
                    ) : (
                      <div className="p-3 rounded bg-slate-900 border border-rose-500/40 text-rose-300 font-mono text-[10px]">
                        {st.product_smiles}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 pt-1">
                  <span>{st.rationale}</span>
                  {st.green_chem_note && (
                    <span className="text-emerald-300/90 text-[10.5px]">
                      Green Chem: {st.green_chem_note}
                    </span>
                  )}
                </div>

                {st.safety_alerts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {st.safety_alerts.map((al, ai) => (
                      <span
                        key={ai}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[10px]"
                      >
                        <ShieldAlert className="w-3 h-3 shrink-0" />
                        {al}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Campaigns & Synthesis Routes Strip */}
      {history && (history.lead_opt.length > 0 || history.retrosynthesis.length > 0) && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
            <History className="w-3.5 h-3.5 text-cyan-400" />
            Recent Campaigns &amp; Routes (Click to Recall)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {history.lead_opt.slice(0, 6).map((h, i) => (
              <button
                key={`lo-${i}`}
                type="button"
                onClick={() => {
                  setTab("optimizer");
                  onChangeActive(h.smiles, h.name);
                }}
                className="px-2.5 py-1 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/35 text-violet-200"
              >
                <strong>{h.name}</strong> · <span className="opacity-80">{h.summary}</span>
              </button>
            ))}
            {history.retrosynthesis.slice(0, 6).map((h, i) => (
              <button
                key={`rt-${i}`}
                type="button"
                onClick={() => {
                  setTab("retro");
                  onChangeActive(h.smiles, h.name);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-200"
              >
                <strong>{h.name}</strong> · <span className="opacity-80">{h.summary}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
