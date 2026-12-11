import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Box,
  ChevronDown,
  ChevronRight,
  Cpu,
  FlaskConical,
  GitCompare,
  GraduationCap,
  Lightbulb,
  MessageSquarePlus,
  Mic,
  Play,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { LiveVoicePanel } from "../../../core/components/LiveVoicePanel";
import { mollabApi } from "../api";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AgentMessageRecord,
  AgentThreadSummary,
  DomainProfileId,
} from "../types";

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
    whatYouLearn: "Searching Lab Memory with gemini-embedding-2 and ranking candidates via zero-output-token gemini-decision-1.",
    buildPrompt: (name, smiles) =>
      `Search MolLab's semantic Lab Memory for compounds related to ${name || "the active scaffold"} (${smiles}) with favorable oral ADMET properties, then run calibrated triage (gemini-decision-1) comparing ${name || "Active"} against those nearest library hits.`,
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
    id: "agro_envelope_ecotox",
    category: "Agro Envelope",
    level: "Beginner",
    title: "Tice Herbicide Rules & Soil / Aquatic Fate",
    whatYouLearn: "Evaluating Tice agrochemical compliance, xylem/phloem mobility, log Koc leaching, and aquatic BCF.",
    buildPrompt: (name, smiles) =>
      `Profile ${name || "the active herbicide"} (${smiles}) in agrochemical mode. Explain its Tice herbicide score, cuticular vs xylem/phloem translocation class, soil adsorption (log Koc / leaching risk), and aquatic bioaccumulation (log BCF), and flag the biggest environmental liability.`,
  },
  {
    id: "agro_mammalian_safety",
    category: "Operator & Bystander Safety",
    level: "Beginner",
    title: "Mammalian Non-Target Toxicity & PBPK Exposure",
    whatYouLearn: "Assessing hERG, DILI, AMES, and low-dose human systemic clearance for crop-protection margin of safety.",
    buildPrompt: (name, smiles) =>
      `Assess mammalian non-target safety for ${name || "the active agrochemical"} (${smiles}). Profile RDKit reactive/agro alerts and GPU ADMET-AI endpoints (AMES, DILI, hERG, CYP inhibition), run 10 mg oral mammalian PBPK to quantify exposure (Cmax, AUC, t1/2), and summarize operator margin of safety.`,
  },
  {
    id: "agro_crop_docking",
    category: "3D Target Mode-of-Action",
    level: "Intermediate",
    title: "Herbicide Target Selectivity Sweep (HPPD / ALS / PPO)",
    whatYouLearn: "Comparing 3D pocket binding across plant enzymes (6J63 HPPD, 1YHY ALS, 1SEZ PPO) vs human hERG/CYP3A4.",
    buildPrompt: (name, smiles) =>
      `Run the agrochemical 8-target 3D docking selectivity sweep for ${name || "the active compound"} (${smiles}). Compare affinity at crop targets (6J63 HPPD, 1YHY ALS, 1SEZ PPO, 1G6S EPSPS, 2FBW SDHI) against human off-targets (5VA2 hERG, 1TQN CYP3A4, 3LN1 COX-2) and explain key residue interactions.`,
  },
  {
    id: "agro_redesign_route",
    category: "Crop Lead Optimization",
    level: "Intermediate",
    title: "Reduce Soil Leaching / Toxicity & Plan Synthesis",
    whatYouLearn: "Proposing validated agro analogs that preserve foliar uptake while cutting soil leaching and ICH M7 risk.",
    buildPrompt: (name, smiles) =>
      `Diagnose the #1 environmental or mammalian toxicity liability of ${name || "the active agrochemical"} (${smiles}), propose 3 clean analogs that maintain herbicide properties while reducing soil leaching/ecotox alerts, compare all 3 against parent, and plan a scalable synthesis route for the top analog.`,
  },
];

const LEVEL_BADGE: Record<SamplePromptSpec["level"], string> = {
  Beginner: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
  Intermediate: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  Advanced: "bg-violet-500/15 border-violet-500/40 text-violet-200",
};

function renderInlineFormatted(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-100">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700/80 font-mono text-[11px] text-emerald-200 break-all"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedAgentText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
        if (headingMatch) {
          return (
            <div key={idx} className="font-bold text-emerald-200 pt-1 text-[13px]">
              {renderInlineFormatted(headingMatch[2])}
            </div>
          );
        }
        const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-emerald-400 mt-0.5">•</span>
              <span className="flex-1">{renderInlineFormatted(bulletMatch[1])}</span>
            </div>
          );
        }
        const numMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-cyan-300 font-semibold shrink-0">{numMatch[1]}</span>
              <span className="flex-1">{renderInlineFormatted(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatted(line)}</p>;
      })}
    </div>
  );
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
  onLibraryChanged,
}) => {
  const [threads, setThreads] = useState<AgentThreadSummary[]>([]);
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
  const isAgro = domainProfile.startsWith("agro_");
  const activePrompts = isAgro ? AGRO_SAMPLE_PROMPTS : SAMPLE_PROMPTS;

  const reqSeqRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement>(null);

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
          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            Saved Sessions ({threads.length})
          </div>
          {loadingThreads && threads.length === 0 ? (
            <div className="text-[11px] text-slate-500 px-1">Loading threads...</div>
          ) : threads.length === 0 ? (
            <div className="text-[11px] text-slate-500 px-1">
              No saved threads yet. Pick a sample prompt or ask a question.
            </div>
          ) : (
            <div className="space-y-1 max-h-[380px] overflow-y-auto pr-0.5">
              {threads.map((t) => {
                const isSel = t.id === activeThreadId;
                return (
                  <div
                    key={t.id}
                    onClick={() => void handleSelectThread(t.id)}
                    className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer transition ${
                      isSel
                        ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-100"
                        : "bg-slate-900/60 hover:bg-slate-900 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate text-[11.5px]">{t.title}</div>
                      <div className="text-[9.5px] text-slate-500">
                        {t.active_name ? `${t.active_name} · ` : ""}
                        {t.message_count} msgs
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void handleDeleteThread(t.id, e)}
                      className="p-1 rounded text-slate-500 hover:text-rose-300 opacity-70 group-hover:opacity-100"
                      title="Delete thread"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
              <div className="font-bold text-slate-100">Autonomous MedChem &amp; DMPK Agent</div>
              <div className="text-[10.5px] text-slate-400">
                Tool-grounded across RDKit, Local GPU ADMET-AI, Atom Occlusion, Metabolism, PBPK, 3D Docking, Retrosynthesis &amp; PubMed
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
              <div
                key={sp.id}
                className="bg-slate-900/85 border border-slate-800 rounded-lg p-2.5 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-slate-400">{sp.category}</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${LEVEL_BADGE[sp.level]}`}>
                      {sp.level}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-100 text-[11.5px]">{sp.title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{sp.whatYouLearn}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void sendPrompt(sp.buildPrompt(activeName, activeSmiles))}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                  >
                    <Play className="w-3 h-3" />
                    Run
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(sp.buildPrompt(activeName, activeSmiles));
                      setShowPromptDrawer(false);
                    }}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Messages / Empty State */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1 text-xs">
                <div className="flex items-center gap-2 font-semibold text-emerald-300">
                  <Lightbulb className="w-4 h-4" />
                  {isAgro
                    ? "Guided Crop-Protection & Agrochemical Workflows — Start with a Sample Prompt"
                    : "Guided MedChem Workflows — Start with a Sample Prompt"}
                </div>
                <p className="text-slate-400 text-[11px]">
                  Every prompt below triggers live local calculations (RDKit, Local GPU ADMET-AI, PBPK ODEs, PyTorch GPU Docking, Retrosynthesis) tailored to{" "}
                  <strong className="text-slate-200">{activeName || "your active molecule"}</strong>. Turn{" "}
                  <strong className="text-emerald-300">Learning Mode</strong> on in the left sidebar to get plain-English intuition behind every metric.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {activePrompts.map((sp) => (
                  <div
                    key={sp.id}
                    className="bg-slate-900/65 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-xl p-3 flex flex-col justify-between gap-2 transition"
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
                      <div className="font-bold text-slate-100 text-[13px]">{sp.title}</div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        <strong className="text-slate-300">You&apos;ll learn:</strong> {sp.whatYouLearn}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void sendPrompt(sp.buildPrompt(activeName, activeSmiles))}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold text-[11px] disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Run Sample Prompt
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft(sp.buildPrompt(activeName, activeSmiles))}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                      >
                        Load into Box
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 text-xs text-emerald-50 whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="space-y-3 bg-slate-900/65 border border-slate-800 rounded-xl p-4">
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

                  <FormattedAgentText content={msg.content} />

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
                                <div
                                  className="rounded-lg bg-white p-1 border border-slate-700 overflow-hidden [&>svg]:max-h-[120px] [&>svg]:mx-auto"
                                  dangerouslySetInnerHTML={{ __html: mol.svg }}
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
            )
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
          className="p-3 border-t border-slate-800 flex items-end gap-2 bg-slate-950/60 rounded-b-xl"
        >
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt();
              }
            }}
            placeholder="Ask the MedChem Agent to analyze, troubleshoot, redesign, dock, simulate PBPK, or plan synthesis..."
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
        </form>
      </section>
    </div>
  );
};
