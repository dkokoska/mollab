import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  FolderOpen,
  FolderPlus,
  X,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../api";
import type {
  NotebookMetricItem,
  NotebookMoleculeAttachment,
  ProjectRecord,
} from "../types";
import type { SaveToNotebookPayload } from "./SaveToNotebookButton";

interface NotebookCaptureContextValue {
  openCapture: (initial?: Partial<SaveToNotebookPayload>, onSaved?: () => void) => void;
  activeProjectId: number | "";
}

const NotebookCaptureContext = createContext<NotebookCaptureContextValue | null>(null);

export function useNotebookCapture(): NotebookCaptureContextValue | null {
  return useContext(NotebookCaptureContext);
}

interface ProviderProps {
  projects: ProjectRecord[];
  activeProjectId: number | "";
  activeSmiles: string;
  activeName: string;
  activeTab: string;
  onChangeProjectId: (id: number | "") => void;
  onRefreshProjects: () => Promise<void>;
  onOpenNotebook: () => void;
  children: React.ReactNode;
}

const STATUS_OPTIONS = [
  { id: "draft", label: "Draft" },
  { id: "active_hypothesis", label: "Hypothesis" },
  { id: "validated", label: "Validated" },
  { id: "refuted", label: "Refuted" },
  { id: "decision", label: "Decision" },
] as const;

const METRIC_TONE_CLASS: Record<string, string> = {
  emerald: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
  amber: "bg-amber-500/15 border-amber-500/35 text-amber-200",
  rose: "bg-rose-500/15 border-rose-500/35 text-rose-200",
  cyan: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
  slate: "bg-slate-900 border-slate-700 text-slate-200",
};

export const NotebookCaptureProvider: React.FC<ProviderProps> = ({
  projects,
  activeProjectId,
  activeSmiles,
  activeName,
  activeTab,
  onChangeProjectId,
  onRefreshProjects,
  onOpenNotebook,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("lab_note");
  const [status, setStatus] = useState("active_hypothesis");
  const [projectId, setProjectId] = useState<number | "">(activeProjectId);
  const [content, setContent] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [activeSmilesVal, setActiveSmilesVal] = useState("");
  const [activeNameVal, setActiveNameVal] = useState("");
  const [molecules, setMolecules] = useState<NotebookMoleculeAttachment[]>([]);
  const [metrics, setMetrics] = useState<NotebookMetricItem[]>([]);
  const [onSavedCb, setOnSavedCb] = useState<(() => void) | null>(null);

  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [projBusy, setProjBusy] = useState(false);

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<{ projectName: string } | null>(null);

  const openCapture = useCallback(
    (initial?: Partial<SaveToNotebookPayload>, onSaved?: () => void) => {
      const defProject =
        initial?.project_id != null ? initial.project_id : activeProjectId;
      const defSmiles = initial?.active_smiles ?? activeSmiles;
      const defName = initial?.active_name ?? activeName;
      const cleanTab = activeTab.replace(/^mollab_/, "");
      const defTags =
        initial?.tags && initial.tags.length > 0
          ? initial.tags
          : cleanTab && cleanTab !== "home"
          ? [cleanTab]
          : [];
      const defMols =
        initial?.molecules && initial.molecules.length > 0
          ? initial.molecules
          : defSmiles
          ? [
              {
                smiles: defSmiles,
                name: defName || defSmiles.slice(0, 24),
                role: "Lead",
              },
            ]
          : [];

      setProjectId(defProject);
      setTitle(
        initial?.title?.trim() ||
          `${defName || "Workspace"} · ${cleanTab ? `${cleanTab} note` : "Lab Note"}`
      );
      setCategory(initial?.category || "lab_note");
      setStatus(initial?.status || "active_hypothesis");
      setContent(initial?.content || "");
      setTagsText(defTags.join(", "));
      setActiveSmilesVal(defSmiles);
      setActiveNameVal(defName);
      setMolecules(defMols);
      setMetrics(initial?.metrics ?? []);
      setOnSavedCb(() => onSaved ?? null);
      setCreatingProj(false);
      setNewProjName("");
      setErr(null);
      setSavedNotice(null);
      setOpen(true);
    },
    [activeProjectId, activeSmiles, activeName, activeTab]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleCreateInlineProject = async () => {
    const clean = newProjName.trim();
    if (!clean || projBusy || IS_STANDALONE) return;
    setProjBusy(true);
    setErr(null);
    try {
      const created = await mollabApi.createProject({ name: clean });
      await onRefreshProjects();
      setProjectId(created.id);
      onChangeProjectId(created.id);
      setCreatingProj(false);
      setNewProjName("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not create project.");
    } finally {
      setProjBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !title.trim()) return;
    setSaving(true);
    setErr(null);
    try {
      const tags = tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const numericPid = projectId === "" ? null : Number(projectId);
      await mollabApi.createNotebookEntry({
        title: title.trim(),
        content: content.trim() || `Saved from ${activeTab.replace(/^mollab_/, "")}.`,
        category,
        status,
        active_smiles: activeSmilesVal || undefined,
        active_name: activeNameVal || undefined,
        tags,
        molecules,
        metrics,
        project_id: numericPid,
      });
      if (numericPid !== null && numericPid !== activeProjectId) {
        onChangeProjectId(numericPid);
      }
      const projLabel =
        numericPid === null
          ? "Unassigned Notes"
          : projects.find((p) => p.id === numericPid)?.name || `Project #${numericPid}`;
      setSavedNotice({ projectName: projLabel });
      onSavedCb?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save note to notebook.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <NotebookCaptureContext.Provider value={{ openCapture, activeProjectId }}>
      {children}

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-[#0b1322] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-800 bg-[#0d1628] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bookmark className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-sm font-bold text-slate-100">Save to Lab Notebook</span>
                {(activeNameVal || activeSmilesVal) && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10.5px] font-semibold text-emerald-200 truncate max-w-[230px]">
                    {activeNameVal || activeSmilesVal}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                aria-label="Close Save to Notebook"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
              {/* Project Destination Picker */}
              <div className="rounded-xl bg-[#080f1d] border border-slate-800 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                    <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                    Save Under Project Folder
                  </label>
                  {!IS_STANDALONE && (
                    <button
                      type="button"
                      onClick={() => setCreatingProj((v) => !v)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] font-semibold text-cyan-200"
                    >
                      <FolderPlus className="w-3 h-3" />
                      {creatingProj ? "Cancel" : "New Project"}
                    </button>
                  )}
                </div>

                {creatingProj ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder="New project name (e.g. HPPD Allosteric Series)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-cyan-500/45 text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={projBusy || !newProjName.trim()}
                      onClick={() => void handleCreateInlineProject()}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
                    >
                      {projBusy ? "Creating..." : "Create"}
                    </button>
                  </div>
                ) : (
                  <select
                    value={projectId}
                    onChange={(e) =>
                      setProjectId(e.target.value ? Number(e.target.value) : "")
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-100 focus:outline-none focus:border-cyan-500/60"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="">No Project (Unassigned Note)</option>
                  </select>
                )}
              </div>

              {/* Title + Category */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-8 space-y-1">
                  <label className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                    Entry Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Concise title for your lab log..."
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 focus:outline-none"
                  >
                    <option value="lab_note">Lab Note</option>
                    <option value="hypothesis">Hypothesis</option>
                    <option value="agent_answer">Agent Answer</option>
                  </select>
                </div>
              </div>

              {/* Status Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold mr-1">
                  Status:
                </span>
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatus(opt.id)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition ${
                      status === opt.id
                        ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                        : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Attached Metrics & Molecules Preview */}
              {(molecules.length > 0 || metrics.length > 0) && (
                <div className="rounded-lg bg-slate-900/60 border border-slate-800 p-2.5 space-y-2">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Attached Snapshot ({molecules.length} molecule{molecules.length === 1 ? "" : "s"} · {metrics.length} metric{metrics.length === 1 ? "" : "s"})
                  </div>
                  {molecules.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {molecules.map((m, idx) => (
                        <span
                          key={`${m.smiles}-${idx}`}
                          className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10.5px] text-emerald-200"
                        >
                          {m.name || m.smiles.slice(0, 20)}
                          {m.role ? ` (${m.role})` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  {metrics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {metrics.map((mt, idx) => (
                        <span
                          key={`${mt.label}-${idx}`}
                          className={`px-2 py-0.5 rounded border text-[10.5px] font-mono ${
                            METRIC_TONE_CLASS[mt.tone || "slate"] ?? METRIC_TONE_CLASS.slate
                          }`}
                        >
                          {mt.label}: {mt.value}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Notes Body */}
              <div className="space-y-1">
                <label className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                  Notes &amp; Observation (Markdown)
                </label>
                <textarea
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write your observation, takeaway, or next step..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px] leading-relaxed focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              {/* Tags */}
              <div className="space-y-1">
                <label className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="docking, 6J63, resistance-check"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[11px] focus:outline-none"
                />
              </div>

              {err && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {err}
                </div>
              )}

              {/* Footer Actions */}
              {savedNotice ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                    <BookmarkCheck className="w-4 h-4" />
                    Saved to {savedNotice.projectName}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenNotebook();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold"
                    >
                      Open Lab Notebook
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !title.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold disabled:opacity-50"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {saving ? "Saving..." : "Save to Notebook"}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </NotebookCaptureContext.Provider>
  );
};
