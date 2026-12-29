import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  Bot,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Cpu,
  FlaskConical,
  GitCompare,
  GraduationCap,
  Lightbulb,
  MessageSquarePlus,
  Mic,
  Pencil,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { LiveVoicePanel } from "../../../core/components/LiveVoicePanel";
import { AgentMarkdown } from "../components/AgentMarkdown";
import { mollabApi } from "../api";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AgentLlmProviderChoice,
  AgentMessageRecord,
  AgentThreadSummary,
  DomainProfileId,
} from "../types";
import { SafeSvg } from "../components/SafeSvg";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  globalLearningMode?: boolean;
  pendingPrompt?: string | null;
  onClearPendingPrompt?: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDocking: (smiles: string, name: string) => void;
  onOpenPbpk: (smiles: string, name: string) => void;
  onOpenLeadLab: (smiles: string, name: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onOpenNotebook?: () => void;
  onLibraryChanged: () => void;
}

interface SamplePromptSpec {
  id: string;
  category: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  title: string;
  whatYouLearn: string;
  buildPrompt: (name: string, smiles: string) => string;
}

const SAMPLE_PROMPTS: SamplePromptSpec[] = [
  {
    id: "druglikeness_101",
    category: "Foundations",
    level: "Beginner",
    title: "Drug-Likeness & ADMET 101",
    whatYouLearn: "How MW, cLogP, TPSA, QED, Lipinski, and GPU ADMET-AI predict oral drug behavior.",
    buildPrompt: (name, smiles) =>
      `Walk me step-by-step through ${name || "the active compound"} (${smiles}). Profile its RDKit descriptors and ADMET-AI endpoints, explain in plain English what cLogP, TPSA, QED, and its biggest toxicity or absorption flag mean, and give one practical takeaway.`,
  },
  {
    id: "toxicity_forensics",
    category: "Safety Diagnostics",
    level: "Beginner",
    title: "Pinpoint Toxicity & Metabolite Drivers",
    whatYouLearn: "Using atom-level occlusion + Phase I CYP metabolism to find the exact atoms causing risk.",
    buildPrompt: (name, smiles) =>
      `Diagnose toxicity risks for ${name || "the active compound"} (${smiles}). First profile it to find its worst toxicity endpoint (DILI, hERG, or AMES), run atom attribution on that endpoint to pinpoint the culprit functional group, and check its Phase I CYP metabolites for reactive alerts.`,
  },
  {
    id: "redesign_and_synth",
    category: "Lead Optimization",
    level: "Intermediate",
    title: "Diagnose, Redesign 3 Analogs & Plan Synthesis",
    whatYouLearn: "Closing the DMTA loop: hypothesis -> validated analog batch -> PBPK check -> lab route.",
    buildPrompt: (name, smiles) =>
      `Find the #1 ADMET or PK weakness of ${name || "the active compound"} (${smiles}), propose 3 clean medicinal-chemistry analogs without backslash notation, compare all 3 against the parent with GPU ADMET-AI and 100 mg oral PBPK, and generate an ICH M7-screened synthesis route for the best analog.`,
  },
  {
    id: "clinical_pbpk_ddi",
    category: "Clinical PK",
    level: "Intermediate",
    title: "Clinical PBPK & Drug-Drug Interaction Stress Test",
    whatYouLearn: "How strong CYP inhibitors and Child-Pugh B liver impairment raise AUC, Cmax, and half-life.",
    buildPrompt: (name, smiles) =>
      `Simulate human 100 mg oral PBPK for ${name || "the active compound"} (${smiles}) at baseline, then stress-test it under a Strong CYP Inhibitor (DDI) and separately under Child-Pugh B hepatic impairment. Explain why AUC and Cmax shift and whether a clinical dose adjustment would be needed.`,
  },
  {
    id: "docking_selectivity",
    category: "3D Structure",
    level: "Intermediate",
    title: "3D Pocket Binding & Off-Target Safety Sweep",
    whatYouLearn: "Comparing on-target binding energy vs hERG (5VA2) and CYP3A4 (1TQN) off-target affinity.",
    buildPrompt: (name, smiles) =>
      `Run the 8-target 3D docking selectivity sweep for ${name || "the active compound"} (${smiles}), highlight its strongest binding targets and residue interactions, and check whether it shows concerning affinity to off-target hERG (5VA2) or CYP3A4 (1TQN).`,
  },
  {
    id: "nsaid_masterclass",
    category: "Series Case Study",
    level: "Advanced",
    title: "NSAID vs Coxib Masterclass (Ibuprofen vs Naproxen vs Celecoxib)",
    whatYouLearn: "How medicinal chemists compare a whole drug class across ADMET, PBPK, and PubMed safety literature.",
    buildPrompt: () =>
      `Resolve Ibuprofen, Naproxen, and Celecoxib to canonical SMILES, run a side-by-side ADMET-AI and 200 mg oral PBPK comparison across all three, and pull PubMed literature context on COX-2 selectivity vs cardiovascular/GI liabilities. Summarize the key medchem lessons.`,
  },
  {
    id: "calibrated_triage_memory",
    category: "Decisions & RAG",
    level: "Intermediate",
    title: "Semantic Memory Recall & Calibrated Triage",
    whatYouLearn: "Searching Lab Memory with local offline embeddinggemma-biomed (or Cloud gemini-embedding-2) and ranking candidates via zero-output-token gemini-decision-1.",
    buildPrompt: (name, smiles) =>
      `Search MolLab's semantic Lab Memory for compounds related to ${name || "the active scaffold"} (${smiles}) with favorable oral ADMET properties, then run calibrated triage (gemini-decision-1) comparing ${name || "Active"} against those nearest library hits.`,
  },
  {
    id: "kinome_signaling_biomarkers",
    category: "Signaling & Biomarkers",
    level: "Intermediate",
    title: "AlphaFold Kinome Ser/Thr Biomarker Audit",
    whatYouLearn: "Using AlphaFold Kinome (CC BY-NC 4.0, Ser/Thr only) to find downstream pSer/pThr target-engagement sites and check ETD@10 confidence.",
    buildPrompt: () =>
      `Use query_alphafold_kinome to find the top downstream pSer/pThr substrates for CDK2 (P24941, excluding cis-autophosphorylation) and GSK3B (P49841), then inspect upstream Ser/Thr kinases on Tau (P10636) site S396. Highlight ETD@10 confidence tiers, Δ(p1−p2) separation, and note CC BY-NC 4.0 / pTyr exclusion.`,
  },
  {
    id: "deep_research_brief",
    category: "Deep Research",
    level: "Advanced",
    title: "Launch Autonomous Target Deep Research",
    whatYouLearn: "Kicking off a background deep-research-preview-04-2026 dossier cross-referenced with active ADMET risks.",
    buildPrompt: (name, smiles) =>
      `Launch a background Gemini Deep Research investigation covering target biology, SAR trends, patent landscape, and class toxicity risks relevant to ${name || "the active compound"} (${smiles}), cross-referencing its ADMET-AI liabilities.`,
  },
];

const AGRO_SAMPLE_PROMPTS: SamplePromptSpec[] = [
  {
    id: "agro_translation_gap",
    category: "In Vitro → In Planta",
    level: "Beginner",
    title: "Diagnose Enzyme-to-Plant Translation & Crop Selectivity",
    whatYouLearn: "Finding cuticle, vacuolar acid-trap, or CYP/GST barriers plus testing cash-crop safeners.",
    buildPrompt: (name, smiles) =>
      `Run a 6-barrier In Vitro → In Planta translation diagnosis for ${name || "the active candidate"} (${smiles}), highlight the #1 bottleneck (cuticle, phloem mobility, vacuolar trap, or plant CYP detox), and test Corn vs. Palmer Amaranth selectivity with Isoxadifen-ethyl.`,
  },
  {
    id: "agro_field_agronomy",
    category: "Field Lab & Tank Mix",
    level: "Beginner",
    title: "Hard-Water Tank Mix Rescue & Soil Runoff Buffer Audit",
    whatYouLearn: "Optimizing formulation/AMS conditioning for hard water plus 1D soil leaching & TFA risk.",
    buildPrompt: (name, smiles) =>
      `Evaluate Field Lab behavior for ${name || "the active compound"} (${smiles}): test SL/EC formulation delivery in 600 ppm hard water with vs. without AMS, and check 1D soil column retardation, GUS leaching score, TFA precursor risk, and recommended buffer width.`,
  },
  {
    id: "agro_gis_field_trials",
    category: "GIS Field Trials",
    level: "Intermediate",
    title: "Global 8-Site GIS Field Trial & Q10 Carryover Sweep",
    whatYouLearn: "Simulating SoilGrids v2 topsoil texture, Open-Meteo rainfall/slope, and EFSA FOCUS Q10 temperature-adjusted DT50 across 8 benchmark stations.",
    buildPrompt: (name, smiles) =>
      `Run simulate_gis_field_trials for ${name || "the active compound"} (${smiles}) across the 8 global agronomic benchmark stations (buffer width 5 m). Summarize which sites are Go vs. Caution vs. Stop, explain the worst leaching or cold-soil carryover driver (Q10 DT50), and recommend a site-specific mitigation.`,
  },
  {
    id: "agro_docking_tsr",
    category: "3D Pocket & TSR ΔΔG",
    level: "Intermediate",
    title: "3D Binding Mode, TSR Mutant ΔΔG & Rotation Durability",
    whatYouLearn: "Quantifying catalytic pocket contacts, field mutation ΔΔG fold-loss, and multi-season tank-mix longevity.",
    buildPrompt: (name, smiles) =>
      `Dock ${name || "the active compound"} (${smiles}) into its primary crop enzyme pocket (e.g., 6J63 HPPD or 1YBH ALS), inspect metal/H-bond contacts, run a TSR mutant ΔΔG scan, and model 15-season resistance durability solo vs. PPO/HPPD rotation.`,
  },
  {
    id: "agro_envelope_provenance",
    category: "Safety & Experimental DB",
    level: "Intermediate",
    title: "Tice Envelope, IUCLID/OECD Provenance & Regulatory Check",
    whatYouLearn: "Combining Tice agrochemical compliance, IUCLID/OECD experimental studies, and operator PBPK exposure.",
    buildPrompt: (name, smiles) =>
      `Profile ${name || "the active agrochemical"} (${smiles}) in crop-protection mode, retrieve all cached IUCLID/OECD experimental records, run OECD Toolbox profiling, and simulate 10 mg oral mammalian exposure (Cmax, AUC, t1/2) for operator safety.`,
  },
  {
    id: "agro_notebook_recall",
    category: "ELN Synthesis",
    level: "Beginner",
    title: "Search My Lab Notebook & Recommend Next Experiments",
    whatYouLearn: "Recalling saved hypotheses, docking poses, and decisions from your ELN to plan the next DMTA cycle.",
    buildPrompt: (name, smiles) =>
      `Search my Electronic Lab Notebook (search_lab_notebook) for recent decisions and hypotheses${name ? ` (especially related to ${name} / ${smiles})` : ""}, summarize what is already validated vs. refuted, and recommend our highest-leverage next simulation or synthesis experiments.`,
  },
  {
    id: "agro_redesign_route",
    category: "Crop Lead Optimization",
    level: "Advanced",
    title: "Remediate Bottleneck Analogs & Plan Scalable Synthesis",
    whatYouLearn: "Proposing 3 clean agro analogs, verifying ADMET/translation trade-offs, and checking synthetic routes.",
    buildPrompt: (name, smiles) =>
      `Diagnose the #1 environmental, safety, or plant-translation liability of ${name || "the active agrochemical"} (${smiles}), propose 3 clean analogs (no backslash stereochemistry), compare all 3 against parent with GPU ADMET-AI and plant translation, and outline a scalable synthesis route for the top pick.`,
  },
];

const LEVEL_BADGE: Record<SamplePromptSpec["level"], string> = {
  Beginner: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
  Intermediate: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  Advanced: "bg-violet-500/15 border-violet-500/40 text-violet-200",
};

const AGENT_PROVIDER_KEY = "mollab_agent_provider_choice_v1";

function loadAgentProviderChoice(): AgentLlmProviderChoice {
  try {
    const v = window.localStorage.getItem(AGENT_PROVIDER_KEY);
    if (v === "gemini" || v === "local_openai" || v === "auto") return v;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

export const AgentPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  globalLearningMode,
  pendingPrompt,
  onClearPendingPrompt,
  onOpenProfiler,
  onOpenDocking,
  onOpenPbpk,
  onOpenLeadLab,
  onAddToCompare,
  onOpenNotebook,
  onLibraryChanged,
}) => {
  const [threads, setThreads] = useState<AgentThreadSummary[]>([]);
  const [threadSearch, setThreadSearch] = useState("");
  const [renamingThreadId, setRenamingThreadId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [activeThreadId, setActiveThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AgentMessageRecord[]>([]);
  const [draft, setDraft] = useState("");
  const [learningMode, setLearningMode] = useState(globalLearningMode ?? true);
  const [attachActive, setAttachActive] = useState(true);
  const [showPromptDrawer, setShowPromptDrawer] = useState(false);
  const [showLiveVoice, setShowLiveVoice] = useState(false);

  const [loadingThreads, setLoadingThreads] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sendElapsed = useElapsedSeconds(sending);
  const [expandedTraces, setExpandedTraces] = useState<Record<number, boolean>>({});
  const [providerChoice, setProviderChoice] = useState<AgentLlmProviderChoice>(() =>
    loadAgentProviderChoice()
  );
  const [savedMsgIds, setSavedMsgIds] = useState<Record<number, number>>({});
  const [savingMsgId, setSavingMsgId] = useState<number | null>(null);
  const isAgro = domainProfile.startsWith("agro_");
  const activePrompts = isAgro ? AGRO_SAMPLE_PROMPTS : SAMPLE_PROMPTS;

  const reqSeqRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const refreshThreads = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const list = await mollabApi.listAgentThreads();
      setThreads(list);
    } catch {
      // non-fatal
    } finally {
      setLoadingThreads(false);
    }
  }, []);

  useEffect(() => {
    void refreshThreads();
  }, [refreshThreads]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  useEffect(() => {
    if (globalLearningMode !== undefined) {
      setLearningMode(globalLearningMode);
    }
  }, [globalLearningMode]);

  useEffect(() => {
    if (pendingPrompt) {
      setDraft(pendingPrompt);
      onClearPendingPrompt?.();
    }
  }, [pendingPrompt, onClearPendingPrompt]);

  const handleSelectThread = async (tid: number) => {
    const seq = ++reqSeqRef.current;
    setActiveThreadId(tid);
    setErr(null);
    try {
      const detail = await mollabApi.getAgentThread(tid);
      if (seq === reqSeqRef.current) {
        setMessages(detail.messages);
      }
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(e instanceof Error ? e.message : "Could not load conversation thread");
      }
    }
  };

  const handleNewThread = () => {
    ++reqSeqRef.current;
    setActiveThreadId(null);
    setMessages([]);
    setErr(null);
    setShowPromptDrawer(false);
  };

  const handleDeleteThread = async (tid: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await mollabApi.deleteAgentThread(tid);
      if (activeThreadId === tid) {
        handleNewThread();
      }
      await refreshThreads();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not delete thread");
    }
  };

  const handleRenameThread = async (tid: number) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingThreadId(null);
      return;
    }
    try {
      const updated = await mollabApi.renameAgentThread(tid, clean);
      setThreads((prev) => prev.map((x) => (x.id === tid ? updated : x)));
      setRenamingThreadId(null);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not rename thread");
    }
  };

  const loadIntoComposer = (text: string) => {
    setDraft(text);
    setShowPromptDrawer(false);
    setTimeout(() => composerRef.current?.focus(), 20);
  };

  const filteredThreads = threads.filter((t) => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      (t.active_name || "").toLowerCase().includes(q) ||
      (t.active_smiles || "").toLowerCase().includes(q)
    );
  });

  const sendPrompt = async (overrideText?: string) => {
    const clean = (overrideText ?? draft).trim();
    if (!clean || sending) return;
    const seq = ++reqSeqRef.current;
    setSending(true);
    setErr(null);
    setShowPromptDrawer(false);
    if (!overrideText) {
      setDraft("");
    }

    const optimisticUserMsg: AgentMessageRecord = {
      id: -Date.now(),
      thread_id: activeThreadId ?? 0,
      role: "user",
      content: clean,
      tool_steps: [],
      molecules: [],
      model: "",
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await mollabApi.chatWithAgent({
        message: clean,
        thread_id: activeThreadId,
        active_smiles: attachActive ? activeSmiles : null,
        active_name: attachActive ? activeName : null,
        domain_profile: domainProfile,
        learning_mode: learningMode,
        llm_provider: providerChoice === "auto" ? null : providerChoice,
      });
      if (seq !== reqSeqRef.current) return;
      setActiveThreadId(res.thread.id);
      const detail = await mollabApi.getAgentThread(res.thread.id);
      if (seq !== reqSeqRef.current) return;
      setMessages(detail.messages);
      await refreshThreads();
      if (res.message.tool_steps.some((s) => s.tool === "library_action" && s.status === "ok")) {
        onLibraryChanged();
      }
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(e instanceof Error ? e.message : "Agent request failed");
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setSending(false);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Rail: Sessions & Agent Controls */}
      <aside className="lg:col-span-3 bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-3.5 text-xs">
        <button
          type="button"
          onClick={handleNewThread}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition"
        >
          <MessageSquarePlus className="w-4 h-4" />
          New Research Thread
        </button>

        <div className="space-y-2 bg-slate-900/75 border border-slate-800 rounded-lg p-2.5 text-[11px]">
          <label className="flex items-start gap-2 cursor-pointer text-slate-200">
            <input
              type="checkbox"
              checked={learningMode}
              onChange={(e) => setLearningMode(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950"
            />
            <span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                <GraduationCap className="w-3.5 h-3.5" />
                Learning Mode
              </span>
              <span className="block text-[10px] text-slate-400">
                Explains why descriptors, ADMET risks, and PK numbers matter
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer text-slate-200 pt-1.5 border-t border-slate-800">
            <input
              type="checkbox"
              checked={attachActive}
              onChange={(e) => setAttachActive(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950"
            />
            <span className="min-w-0">
              <span className="font-semibold text-cyan-200 block">Include Active Compound</span>
              <span className="block text-[10px] text-slate-400 truncate">
                {activeName || "Unnamed"} ({activeSmiles.slice(0, 22)})
              </span>
            </span>
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Saved Sessions ({filteredThreads.length}
              {threadSearch.trim() ? `/${threads.length}` : ""})
            </span>
          </div>
          {threads.length > 3 && (
            <div className="relative">
              <Search className="w-3 h-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Filter sessions..."
                className="w-full pl-7 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/40"
              />
            </div>
          )}
          {loadingThreads && threads.length === 0 ? (
            <div className="text-[11px] text-slate-500 px-1">Loading threads...</div>
          ) : filteredThreads.length === 0 ? (
            <div className="text-[11px] text-slate-500 px-1">
              {threads.length === 0
                ? "No saved threads yet. Pick a sample prompt or ask a question."
                : "No sessions match that filter."}
            </div>
          ) : (
            <div className="space-y-1 max-h-[380px] overflow-y-auto pr-0.5">
              {filteredThreads.map((t) => {
                const isSel = t.id === activeThreadId;
                const isRenaming = renamingThreadId === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => {
                      if (!isRenaming) void handleSelectThread(t.id);
                    }}
                    className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer transition ${
                      isSel
                        ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-100"
                        : "bg-slate-900/60 hover:bg-slate-900 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <input
                          autoFocus
                          type="text"
                          value={renameDraft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleRenameThread(t.id);
                            } else if (e.key === "Escape") {
                              setRenamingThreadId(null);
                            }
                          }}
                          className="w-full px-1.5 py-0.5 rounded bg-slate-950 border border-emerald-500/50 text-[11px] text-slate-100 focus:outline-none"
                        />
                      ) : (
                        <>
                          <div className="font-medium truncate text-[11.5px]">{t.title}</div>
                          <div className="text-[9.5px] text-slate-500">
                            {t.active_name ? `${t.active_name} · ` : ""}
                            {t.message_count} msgs
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {isRenaming ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRenameThread(t.id);
                            }}
                            className="p-1 rounded text-emerald-300 hover:bg-slate-800"
                            title="Save title"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingThreadId(null);
                            }}
                            className="p-1 rounded text-slate-400 hover:bg-slate-800"
                            title="Cancel rename"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingThreadId(t.id);
                              setRenameDraft(t.title);
                            }}
                            className="p-1 rounded text-slate-500 hover:text-cyan-300 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Rename thread"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => void handleDeleteThread(t.id, e)}
                            className="p-1 rounded text-slate-500 hover:text-rose-300 opacity-70 group-hover:opacity-100"
                            title="Delete thread"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Agent Conversation & Prompt Library */}
      <section className="lg:col-span-9 bg-[#0d1424] border border-slate-800 rounded-xl flex flex-col h-[calc(100vh-13.5rem)] min-h-[430px] max-h-[760px]">
        {/* Header Bar */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-slate-100">
                {isAgro
                  ? "Crop-Protection & Agrochemical Discovery Agent"
                  : "Autonomous MedChem & DMPK Agent"}
              </div>
              <div className="text-[10.5px] text-slate-400">
                {isAgro
                  ? "Tool-grounded across RDKit, ADMET-AI, Plant Translation, Field Lab, 3D Docking & TSR ΔΔG, OECD/IUCLID & Lab Notebook"
                  : "Tool-grounded across RDKit, Local GPU ADMET-AI, Atom Occlusion, Metabolism, PBPK, 3D Docking, Retrosynthesis & Lab Notebook"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLiveVoice((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                showLiveVoice
                  ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-200"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {showLiveVoice ? "Hide Voice" : "Live Voice (Gemini 4 Live)"}
            </button>
            <button
              type="button"
              onClick={() => setShowPromptDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                showPromptDrawer
                  ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-200"
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Sample Prompts ({activePrompts.length})
            </button>
          </div>
        </div>

        {showLiveVoice && (
          <div className="p-3 bg-slate-950/60 border-b border-slate-800">
            <LiveVoicePanel
              app="mollab"
              smiles={activeSmiles}
              compoundName={activeName}
              onDataMutated={onLibraryChanged}
              onTranscriptSaved={async ({ thread_id }) => {
                await refreshThreads();
                await handleSelectThread(thread_id);
              }}
              onClose={() => setShowLiveVoice(false)}
            />
          </div>
        )}

        {/* Collapsible Sample Prompts Drawer when inside an active conversation */}
        {showPromptDrawer && messages.length > 0 && (
          <div className="p-3 bg-slate-950/90 border-b border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
            {activePrompts.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => loadIntoComposer(sp.buildPrompt(activeName, activeSmiles))}
                className="text-left bg-slate-900/85 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/45 rounded-lg p-2.5 flex flex-col justify-between gap-1.5 transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-slate-400">{sp.category}</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${LEVEL_BADGE[sp.level]}`}>
                      {sp.level}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-100 text-[11.5px]">{sp.title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{sp.whatYouLearn}</div>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 pt-0.5">
                  Load into composer <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Messages / Centered Empty Stage */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col">
          {messages.length === 0 ? (
            <div className="my-auto space-y-3 py-2">
              <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300">
                    <Lightbulb className="w-4 h-4" />
                    {isAgro
                      ? "Crop-Protection Workflows — Click Any Card to Pre-Fill"
                      : "MedChem Workflows — Click Any Card to Pre-Fill"}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-[10px] font-mono text-cyan-200">
                    23 Live Engines · Lab Notebook Recall
                  </span>
                </div>
                <p className="text-slate-400 text-[11px]">
                  Select any card to load a tailored prompt for{" "}
                  <strong className="text-slate-200">{activeName || "your active molecule"}</strong> into the box below, then pick{" "}
                  <strong className="text-sky-200">Cloud (Gemini)</strong> or <strong className="text-emerald-200">Local (GPU)</strong> before sending.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 text-xs">
                {activePrompts.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => loadIntoComposer(sp.buildPrompt(activeName, activeSmiles))}
                    className="group text-left bg-slate-900/65 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/45 rounded-xl p-3.5 flex flex-col justify-between gap-2 transition"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                          {sp.category}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${LEVEL_BADGE[sp.level]}`}>
                          {sp.level}
                        </span>
                      </div>
                      <div className="font-bold text-slate-100 text-[12.5px] group-hover:text-emerald-200 transition-colors">
                        {sp.title}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {sp.whatYouLearn}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-300/90 group-hover:text-emerald-200 pt-1">
                      <span>Load into composer</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg, msgIdx) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 text-xs text-emerald-50 whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="space-y-3 bg-slate-900/65 border border-slate-800 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-slate-400">
                    <span className="font-semibold text-emerald-300">
                      MolLab Discovery Agent {msg.model ? `· ${msg.model}` : ""}
                    </span>
                    {msg.id > 0 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingMsgId === msg.id || Boolean(savedMsgIds[msg.id])}
                          onClick={async () => {
                            setSavingMsgId(msg.id);
                            try {
                              let promptUsed = "";
                              for (let k = msgIdx - 1; k >= 0; k--) {
                                if (messages[k].role === "user") {
                                  promptUsed = messages[k].content;
                                  break;
                                }
                              }
                              const rawTitle = promptUsed
                                ? promptUsed.slice(0, 72) + (promptUsed.length > 72 ? "..." : "")
                                : `${activeName || "Discovery"} · Agent Finding`;
                              const created = await mollabApi.createNotebookEntry({
                                title:
                                  activeName && !rawTitle.toLowerCase().includes(activeName.toLowerCase())
                                    ? `${activeName}: ${rawTitle}`
                                    : rawTitle,
                                content: msg.content,
                                category: "agent_answer",
                                status: "active_hypothesis",
                                prompt: promptUsed,
                                active_smiles: activeSmiles || "",
                                active_name: activeName || "",
                                model: msg.model || "",
                                tags: msg.tool_steps.map((t) => t.tool).slice(0, 5),
                                molecules: activeSmiles
                                  ? [{ smiles: activeSmiles, name: activeName || activeSmiles.slice(0, 24), role: "Lead" }]
                                  : [],
                              });
                              setSavedMsgIds((prev) => ({ ...prev, [msg.id]: created.id }));
                            } catch (e2) {
                              setErr(e2 instanceof Error ? e2.message : "Could not save note");
                            } finally {
                              setSavingMsgId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] normal-case font-semibold transition-colors ${
                            savedMsgIds[msg.id]
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : "bg-slate-950 hover:bg-amber-500/15 border-slate-700 hover:border-amber-500/40 text-slate-300 hover:text-amber-200"
                          }`}
                        >
                          {savedMsgIds[msg.id] ? (
                            <>
                              <BookmarkCheck className="w-3 h-3" />
                              <span>Saved to Notebook</span>
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3 h-3" />
                              <span>{savingMsgId === msg.id ? "Saving..." : "Save to Notebook"}</span>
                            </>
                          )}
                        </button>
                        {savedMsgIds[msg.id] && onOpenNotebook && (
                          <button
                            type="button"
                            onClick={onOpenNotebook}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] normal-case font-semibold text-amber-300"
                          >
                            <BookMarked className="w-3 h-3" />
                            <span>Open</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Expandable Tool Execution Trace */}
                  {msg.tool_steps.length > 0 && (
                    <div className="bg-slate-950/75 border border-slate-800 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="w-full px-3 py-1.5 flex items-center justify-between text-slate-300 hover:text-emerald-200"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                          Executed {msg.tool_steps.length} local MolLab engine call
                          {msg.tool_steps.length === 1 ? "" : "s"}
                        </span>
                        {expandedTraces[msg.id] ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {expandedTraces[msg.id] && (
                        <div className="px-3 pb-2.5 pt-1 border-t border-slate-800 space-y-1.5">
                          {msg.tool_steps.map((st, sIdx) => (
                            <div
                              key={sIdx}
                              className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] bg-slate-900/70 rounded px-2 py-1"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    st.status === "ok"
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-rose-500/20 text-rose-300"
                                  }`}
                                >
                                  {st.status}
                                </span>
                                <code className="text-cyan-200 font-mono">{st.tool}</code>
                                <span className="text-slate-300 truncate">{st.summary}</span>
                              </div>
                              <span className="text-slate-500 tabular-nums">{st.duration_ms} ms</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <AgentMarkdown content={msg.content} />

                  {/* Evaluated Molecule Cards */}
                  {msg.molecules.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-2">
                      <div className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400">
                        Evaluated Structures ({msg.molecules.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {msg.molecules.map((mol, mIdx) => (
                          <div
                            key={`${mol.canonical_smiles}-${mIdx}`}
                            className="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between gap-2 text-xs"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-1.5">
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-100 truncate">{mol.name}</div>
                                  <div className="text-[9.5px] font-mono text-slate-500 truncate">
                                    {mol.canonical_smiles}
                                  </div>
                                </div>
                                {mol.badge && (
                                  <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200 text-[9.5px] font-semibold shrink-0">
                                    {mol.badge}
                                  </span>
                                )}
                              </div>

                              {mol.svg && (
                                <SafeSvg
                                  className="rounded-lg mol-svg-dark p-1 border border-slate-700 overflow-hidden [&>svg]:max-h-[120px] [&>svg]:mx-auto"
                                  svg={mol.svg}
                                />
                              )}

                              <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                                {mol.qed != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
                                    QED {mol.qed}
                                  </span>
                                )}
                                {mol.clogp != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                    cLogP {mol.clogp}
                                  </span>
                                )}
                                {mol.herg_prob != null && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded ${
                                      mol.herg_prob >= 0.5
                                        ? "bg-rose-500/20 text-rose-200"
                                        : "bg-slate-800 text-slate-300"
                                    }`}
                                  >
                                    hERG {mol.herg_prob}
                                  </span>
                                )}
                                {mol.dili_prob != null && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded ${
                                      mol.dili_prob >= 0.5
                                        ? "bg-rose-500/20 text-rose-200"
                                        : "bg-slate-800 text-slate-300"
                                    }`}
                                  >
                                    DILI {mol.dili_prob}
                                  </span>
                                )}
                                {mol.pbpk_bioavail_pct != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200">
                                    F {mol.pbpk_bioavail_pct}%
                                  </span>
                                )}
                                {mol.docking_affinity_kcal != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200">
                                    {mol.docking_affinity_kcal} kcal
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-5 gap-1 pt-1">
                              <button
                                type="button"
                                onClick={() => onOpenProfiler(mol.canonical_smiles, mol.name)}
                                className="px-1 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[9.5px] font-semibold flex items-center justify-center gap-0.5"
                                title="Open in Profiler"
                              >
                                <FlaskConical className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenDocking(mol.canonical_smiles, mol.name)}
                                className="px-1 py-1 rounded bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 text-[9.5px] font-semibold flex items-center justify-center gap-0.5"
                                title="3D Docking"
                              >
                                <Box className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenPbpk(mol.canonical_smiles, mol.name)}
                                className="px-1 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[9.5px] font-semibold flex items-center justify-center gap-0.5"
                                title="Simulate PBPK"
                              >
                                <Activity className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenLeadLab(mol.canonical_smiles, mol.name)}
                                className="px-1 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[9.5px] font-semibold flex items-center justify-center gap-0.5"
                                title="Send to Lead Lab"
                              >
                                <Sparkles className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onAddToCompare(mol.canonical_smiles, mol.name)}
                                className="px-1 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[9.5px] flex items-center justify-center gap-0.5"
                                title="Add to Compare"
                              >
                                <GitCompare className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
            </div>
          )}

          {sending && (
            <div className="bg-slate-900/70 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-200 flex items-center gap-2">
              <Bot className="w-4 h-4 animate-pulse" />
              <span>MedChem Agent is reasoning and running local MolLab compute engines...</span>
            </div>
          )}

          {err && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
              {err}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt();
          }}
          className="p-3 border-t border-slate-800 bg-slate-950/60 rounded-b-xl space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <div
              className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5"
              role="group"
              aria-label="Agent LLM execution route"
            >
              {(
                [
                  { id: "auto", label: "Default Setting", icon: null },
                  { id: "gemini", label: "Cloud (Gemini)", icon: Cloud },
                  { id: "local_openai", label: "Local (GPU)", icon: Cpu },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = providerChoice === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setProviderChoice(opt.id);
                      try {
                        window.localStorage.setItem(AGENT_PROVIDER_KEY, opt.id);
                      } catch {
                        // ignore
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold transition-colors ${
                      active
                        ? opt.id === "local_openai"
                          ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                          : opt.id === "gemini"
                          ? "bg-sky-500/20 text-sky-200 border border-sky-500/40"
                          : "bg-slate-800 text-white border border-slate-600"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    {Icon && <Icon className="w-3 h-3" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="inline-flex items-center gap-1 text-[10.5px] text-amber-300/90">
              <Clock className="w-3 h-3" />
              <span>Note: Deep multi-tool agent queries are time-intensive (15–60s; slower on Local GPU).</span>
            </span>
          </div>
          <div className="flex items-end gap-2">
            <textarea
              ref={composerRef}
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt();
                }
              }}
              placeholder={
                isAgro
                  ? "Ask the Agrochemical Agent to diagnose plant translation, hard-water tank mix, TSR resistance ΔΔG, soil fate, or search your Lab Notebook..."
                  : "Ask the MedChem Agent to analyze, troubleshoot, redesign, dock, simulate PBPK, plan synthesis, or search your Lab Notebook..."
              }
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 resize-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? `Thinking... (${formatElapsed(sendElapsed)})` : "Send"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
