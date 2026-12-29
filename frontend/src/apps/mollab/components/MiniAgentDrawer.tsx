import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Bot,
  Check,
  Clock,
  Cloud,
  Copy,
  Cpu,
  ExternalLink,
  FlaskConical,
  GitCompare,
  Maximize2,
  Pin,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { mollabApi } from "../api";
import type {
  AgentLlmProviderChoice,
  AgentMessageRecord,
  DomainProfileId,
  NotebookEntryRecord,
} from "../types";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import { AgentMarkdown } from "./AgentMarkdown";
import { SafeSvg } from "./SafeSvg";

const PROVIDER_STORAGE_KEY = "mollab_agent_provider_choice_v1";

function loadProviderChoice(): AgentLlmProviderChoice {
  try {
    const v = window.localStorage.getItem(PROVIDER_STORAGE_KEY);
    if (v === "gemini" || v === "local_openai" || v === "auto") return v;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

interface MiniAgentDrawerProps {
  open: boolean;
  onClose: () => void;
  activeSmiles: string;
  activeName: string;
  activeTab: string;
  domainProfile: DomainProfileId;
  learningMode?: boolean;
  pendingPrompt: string | null;
  onClearPendingPrompt: () => void;
  onOpenFullAgent: (handoffPrompt?: string) => void;
  onOpenNotebook: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
}

export const MiniAgentDrawer: React.FC<MiniAgentDrawerProps> = ({
  open,
  onClose,
  activeSmiles,
  activeName,
  activeTab,
  domainProfile,
  learningMode = false,
  pendingPrompt,
  onClearPendingPrompt,
  onOpenFullAgent,
  onOpenNotebook,
  onOpenProfiler,
  onAddToCompare,
}) => {
  const [drawerTab, setDrawerTab] = useState<"chat" | "notes">("chat");
  const [threadId, setThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AgentMessageRecord[]>([]);
  const [draft, setDraft] = useState("");
  const [providerChoice, setProviderChoice] = useState<AgentLlmProviderChoice>(() =>
    loadProviderChoice()
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savedMsgIds, setSavedMsgIds] = useState<Record<number, number>>({});
  const [savingMsgId, setSavingMsgId] = useState<number | null>(null);

  // Notebook drawer view state
  const [notes, setNotes] = useState<NotebookEntryRecord[]>([]);
  const [notesQuery, setNotesQuery] = useState("");
  const [notesLoading, setNotesLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const elapsed = useElapsedSeconds(busy);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const seqRef = useRef(0);

  const isAgro = domainProfile.startsWith("agro_");

  const handleChangeProvider = (next: AgentLlmProviderChoice) => {
    setProviderChoice(next);
    try {
      window.localStorage.setItem(PROVIDER_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const quickPrompts = useMemo(() => {
    const label = activeName || activeSmiles || "this molecule";
    if (activeTab === "mollab_profiler") {
      return isAgro
        ? [
            `Explain ${label}'s main structural alerts, bee/aquatic ecotox flags, and soil leaching traps in plain English.`,
            `What analog tweaks would lower GUS leaching or cut-off flags on ${label} while preserving MoA fit?`,
            `How does ${label} compare against known EU watchlist or IUCLID reference compounds?`,
          ]
        : [
            `Explain ${label}'s ADMET-AI liabilities, structural alerts, and oral/BBB profile in plain English.`,
            `What medicinal chemistry modifications would reduce toxicity or solubility risk on ${label}?`,
            `Compare ${label} to close ChEMBL experimental analogs.`,
          ];
    }
    if (activeTab === "mollab_pbpk") {
      return isAgro
        ? [
            `Why might ${label} fail between enzyme IC50 and whole-plant control, and how do we fix it?`,
            `Check ${label}'s best pro-herbicide mask, tank-mix risks, and foliar rainfastness outlook.`,
            `Suggest a crop-safe partner herbicide or safener pairing for ${label}.`,
          ]
        : [
            `Interpret ${label}'s PBPK Cmax, AUC, bioavailability, and tissue exposure.`,
            `How would CYP inhibition or food effect change dosing for ${label}?`,
            `What analogs could improve clearance or oral bioavailability of ${label}?`,
          ];
    }
    return [
      `Give me a crisp plain-English walkthrough of ${label} (${activeSmiles}).`,
      isAgro
        ? `What are the top environmental fate, resistance, and crop-safety risks for ${label}?`
        : `What are the top safety, ADMET, and synthesis priorities for ${label}?`,
      `Suggest 3 structural ideas to optimize ${label} without breaking core activity.`,
    ];
  }, [activeName, activeSmiles, activeTab, isAgro]);

  const loadNotes = useCallback(async (qStr?: string) => {
    setNotesLoading(true);
    try {
      const rows = await mollabApi.listNotebookEntries({ q: qStr ?? notesQuery, limit: 40 });
      setNotes(rows);
    } catch {
      // non-fatal
    } finally {
      setNotesLoading(false);
    }
  }, [notesQuery]);

  useEffect(() => {
    if (open && drawerTab === "notes") {
      void loadNotes();
    }
  }, [drawerTab, loadNotes, open]);

  useEffect(() => {
    if (scrollRef.current && drawerTab === "chat") {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy, open, drawerTab]);

  // Pre-fill textbox on pendingPrompt without auto-executing so user can review & pick Cloud/Local
  useEffect(() => {
    if (open && pendingPrompt) {
      setDrawerTab("chat");
      setDraft(pendingPrompt);
      onClearPendingPrompt();
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [onClearPendingPrompt, open, pendingPrompt]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const sendMessage = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || busy) return;
      const seq = ++seqRef.current;
      const optimisticUser: AgentMessageRecord = {
        id: -Date.now(),
        thread_id: threadId ?? 0,
        role: "user",
        content: clean,
        tool_steps: [],
        molecules: [],
        model: "user",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
      setDraft("");
      setBusy(true);
      setErr(null);
      try {
        const res = await mollabApi.chatWithAgent({
          message: clean,
          thread_id: threadId,
          active_smiles: activeSmiles || null,
          active_name: activeName || null,
          domain_profile: domainProfile,
          learning_mode: learningMode,
          llm_provider: providerChoice === "auto" ? null : providerChoice,
        });
        if (seq !== seqRef.current) return;
        setThreadId(res.thread.id);
        setMessages((prev) => [...prev, res.message]);
      } catch (e) {
        if (seq !== seqRef.current) return;
        setErr(e instanceof Error ? e.message : "Agent request failed");
      } finally {
        if (seq === seqRef.current) setBusy(false);
      }
    },
    [activeName, activeSmiles, busy, domainProfile, learningMode, providerChoice, threadId]
  );

  const handleSaveToNotebook = async (msg: AgentMessageRecord, msgIndex: number) => {
    if (savingMsgId === msg.id || savedMsgIds[msg.id]) return;
    setSavingMsgId(msg.id);
    try {
      // Find closest preceding user prompt for context
      let promptUsed = "";
      for (let k = msgIndex - 1; k >= 0; k--) {
        if (messages[k].role === "user") {
          promptUsed = messages[k].content;
          break;
        }
      }
      const rawTitle = promptUsed
        ? promptUsed.slice(0, 72) + (promptUsed.length > 72 ? "..." : "")
        : `${activeName || "Compound"} · Agent Finding`;
      const created = await mollabApi.createNotebookEntry({
        title: activeName && !rawTitle.toLowerCase().includes(activeName.toLowerCase())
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
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save note");
    } finally {
      setSavingMsgId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end pointer-events-none">
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px] pointer-events-auto"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Ask MolLab Mini Agent"
        className="relative z-10 w-full max-w-[460px] h-full bg-[#0b1222] border-l border-slate-700/80 shadow-2xl flex flex-col pointer-events-auto"
      >
        {/* Drawer Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-[#0d1629] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>Ask MolLab Agent</span>
                  {activeName && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-medium text-cyan-200 truncate max-w-[130px]">
                      {activeName}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  In-place popout · Full RDKit, fate &amp; ChEMBL tools
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  seqRef.current += 1;
                  setThreadId(null);
                  setMessages([]);
                  setErr(null);
                  setBusy(false);
                }}
                title="Start fresh mini conversation"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300"
              >
                <RotateCcw className="w-3 h-3" />
                New
              </button>
              <button
                type="button"
                onClick={() => onOpenFullAgent(draft.trim() || undefined)}
                title="Open full-screen Discovery Agent"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[10.5px] font-semibold text-cyan-200"
              >
                <Maximize2 className="w-3 h-3" />
                Full
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Ask Agent drawer"
                className="p-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Chat vs. Saved Lab Notes Switcher */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDrawerTab("chat")}
                className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                  drawerTab === "chat"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <Bot className="w-3 h-3" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("notes")}
                className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                  drawerTab === "notes"
                    ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <BookOpen className="w-3 h-3" />
                <span>Lab Notebook</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenNotebook}
              className="inline-flex items-center gap-1 text-[10.5px] text-amber-200 hover:text-amber-100"
            >
              Open Full Notebook <ExternalLink className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>

        {drawerTab === "notes" ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-800 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={notesQuery}
                  onChange={(e) => {
                    const qv = e.target.value;
                    setNotesQuery(qv);
                    void loadNotes(qv);
                  }}
                  placeholder="Search saved answers, molecules, tags..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50"
                />
              </div>
              <button
                type="button"
                onClick={onOpenNotebook}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-semibold text-amber-200 shrink-0"
              >
                + New Note
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {notesLoading && notes.length === 0 && (
                <div className="text-slate-400 text-center py-6">Loading saved notes...</div>
              )}
              {!notesLoading && notes.length === 0 && (
                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 text-center space-y-1.5">
                  <div className="font-semibold text-slate-200">No Lab Notebook entries yet</div>
                  <p className="text-[11px] text-slate-400">
                    Click <strong className="text-amber-200">Save to Notebook</strong> on any agent answer to archive key findings here.
                  </p>
                </div>
              )}
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="bg-[#0f182c] border border-slate-800 rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-xs truncate">{n.title}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-slate-400">
                        {n.active_name && (
                          <button
                            type="button"
                            onClick={() => n.active_smiles && onOpenProfiler(n.active_smiles, n.active_name)}
                            className="text-cyan-300 hover:underline"
                          >
                            {n.active_name}
                          </button>
                        )}
                        {n.model && <span className="font-mono text-slate-500">· {n.model}</span>}
                        <span>· {new Date(n.updated_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await mollabApi.updateNotebookEntry(n.id, {
                            pinned: !n.pinned,
                          });
                          setNotes((prev) => prev.map((x) => (x.id === n.id ? updated : x)));
                        }}
                        title={n.pinned ? "Unpin note" : "Pin note"}
                        className={`p-1 rounded border ${
                          n.pinned
                            ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(n.content);
                          setCopiedId(n.id);
                          window.setTimeout(() => setCopiedId(null), 1500);
                        }}
                        title="Copy answer markdown"
                        className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200"
                      >
                        {copiedId === n.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await mollabApi.deleteNotebookEntry(n.id);
                          setNotes((prev) => prev.filter((x) => x.id !== n.id));
                        }}
                        title="Delete note"
                        className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto pr-1">
                    <AgentMarkdown content={n.content} compact />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Message Feed */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {messages.length === 0 && !busy && (
                <div className="space-y-3">
                  <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Review, Choose Cloud or Local &amp; Run</span>
                    </div>
                    <p className="text-[11.5px] text-slate-300 leading-relaxed">
                      Prompts pre-fill the box below so you can edit them and pick{" "}
                      <strong className="text-sky-200">Cloud (Gemini)</strong> or{" "}
                      <strong className="text-emerald-200">Local (GPU)</strong> before running.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Click to Fill Box
                    </div>
                    {quickPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setDraft(q);
                          inputRef.current?.focus();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-[11.5px] text-slate-200 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, idx) => {
                const isUser = msg.role === "user";
                const isSaved = Boolean(savedMsgIds[msg.id]);
                const isSaving = savingMsgId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3 space-y-2 ${
                      isUser
                        ? "bg-emerald-500/12 border border-emerald-500/30 ml-6 text-emerald-50"
                        : "bg-[#0f182c] border border-slate-800 mr-1 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      <span>{isUser ? "You" : "MolLab Agent"}</span>
                      <div className="flex items-center gap-2">
                        {!isUser && msg.model && (
                          <span className="font-mono text-slate-500">{msg.model}</span>
                        )}
                        {!isUser && msg.id > 0 && (
                          <button
                            type="button"
                            disabled={isSaving || isSaved}
                            onClick={() => void handleSaveToNotebook(msg, idx)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] normal-case tracking-normal font-semibold transition-colors ${
                              isSaved
                                ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                                : "bg-slate-900 hover:bg-amber-500/15 border-slate-700 hover:border-amber-500/40 text-slate-300 hover:text-amber-200"
                            }`}
                          >
                            {isSaved ? (
                              <>
                                <BookmarkCheck className="w-2.5 h-2.5" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="w-2.5 h-2.5" />
                                <span>{isSaving ? "Saving..." : "Save to Notebook"}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {!isUser && msg.tool_steps && msg.tool_steps.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {msg.tool_steps.map((t, i) => (
                          <span
                            key={`${t.tool}-${i}`}
                            title={t.summary}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-cyan-200"
                          >
                            <Wrench className="w-2.5 h-2.5" />
                            {t.tool}
                          </span>
                        ))}
                      </div>
                    )}

                    {isUser ? (
                      <div className="text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    ) : (
                      <AgentMarkdown content={msg.content} compact />
                    )}

                    {!isUser && msg.molecules && msg.molecules.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 pt-1">
                        {msg.molecules.slice(0, 4).map((mol) => (
                          <div
                            key={mol.canonical_smiles}
                            className="bg-slate-950/70 border border-slate-800 rounded-lg p-2 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-100 truncate text-[11px]">
                                {mol.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] text-emerald-300">
                                {mol.badge}
                              </span>
                            </div>
                            {mol.svg && (
                              <SafeSvg
                                className="rounded mol-svg-dark p-1 border border-slate-800 overflow-hidden [&>svg]:max-h-[96px] [&>svg]:mx-auto"
                                svg={mol.svg}
                              />
                            )}
                            <div className="flex items-center justify-between gap-1.5 text-[10px] text-slate-400">
                              <span>
                                {mol.mw != null ? `MW ${mol.mw}` : ""}{" "}
                                {mol.clogp != null ? `· cLogP ${mol.clogp}` : ""}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenProfiler(mol.canonical_smiles, mol.name)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-semibold"
                                >
                                  <FlaskConical className="w-2.5 h-2.5" />
                                  Profile
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAddToCompare(mol.canonical_smiles, mol.name)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                                >
                                  <GitCompare className="w-2.5 h-2.5" />
                                  +Set
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {busy && (
                <div className="bg-[#0f182c] border border-emerald-500/35 rounded-xl p-3 text-slate-300 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[11.5px]">
                    <Bot className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                    <span>
                      Running tools ({providerChoice === "local_openai" ? "Local GPU" : providerChoice === "gemini" ? "Gemini Cloud" : "Default"})...
                    </span>
                  </span>
                  <span className="font-mono text-[10.5px] text-emerald-300">
                    {formatElapsed(elapsed)}
                  </span>
                </div>
              )}

              {err && (
                <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-2.5 text-[11.5px] text-rose-200">
                  {err}
                </div>
              )}
            </div>

            {/* Input Composer with Execution Mode & Time Warning */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(draft);
              }}
              className="p-3 border-t border-slate-800 bg-[#0d1629] space-y-2"
            >
              {/* Per-run Route + Time Warning */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                <div
                  className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5"
                  role="group"
                  aria-label="LLM execution route"
                >
                  {(
                    [
                      { id: "auto", label: "Default", icon: null },
                      { id: "gemini", label: "Cloud", icon: Cloud },
                      { id: "local_openai", label: "Local GPU", icon: Cpu },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = providerChoice === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleChangeProvider(opt.id)}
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

                <span className="inline-flex items-center gap-1 text-[10px] text-amber-300/90">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>Time-intensive (15–60s; slower local)</span>
                </span>
              </div>

              <div className="flex gap-2 items-end">
                <textarea
                  ref={inputRef}
                  rows={3}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage(draft);
                    }
                  }}
                  placeholder={`Ask about ${activeName || "this compound"}... (Edit prompt or pick Cloud / Local GPU, then Run)`}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none focus:border-emerald-500/60"
                />
                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Run
                </button>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Enter to run · Shift+Enter newline · Esc close</span>
                <button
                  type="button"
                  onClick={() => onOpenFullAgent(draft.trim() || undefined)}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                >
                  Full Discovery Agent <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            </form>
          </>
        )}
      </aside>
    </div>
  );
};
