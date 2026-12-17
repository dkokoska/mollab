import React, { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { mollabApi } from "../api";
import type { NotebookMetricItem, NotebookMoleculeAttachment } from "../types";
import { useNotebookCapture } from "./NotebookCaptureContext";

export interface SaveToNotebookPayload {
  title: string;
  content: string;
  category?: "agent_answer" | "lab_note" | "hypothesis" | string;
  status?: "draft" | "active_hypothesis" | "validated" | "refuted" | "decision" | string;
  active_smiles?: string;
  active_name?: string;
  tags?: string[];
  molecules?: NotebookMoleculeAttachment[];
  metrics?: NotebookMetricItem[];
  project_id?: number | null;
}

interface Props {
  entryKey: string;
  buildPayload: () => SaveToNotebookPayload;
  label?: string;
  savedLabel?: string;
  className?: string;
}

export const SaveToNotebookButton: React.FC<Props> = ({
  entryKey,
  buildPayload,
  label = "Save to Notebook",
  savedLabel = "Saved Note",
  className = "",
}) => {
  const capture = useNotebookCapture();
  const [saving, setSaving] = useState(false);
  const [savedForKey, setSavedForKey] = useState<string | null>(null);
  const isSaved = savedForKey === entryKey;

  const handleSave = async () => {
    if (saving) return;
    if (capture) {
      capture.openCapture(buildPayload(), () => setSavedForKey(entryKey));
      return;
    }
    if (isSaved) return;
    setSaving(true);
    try {
      const payload = buildPayload();
      await mollabApi.createNotebookEntry(payload);
      setSavedForKey(entryKey);
    } catch {
      // ignore transient errors cleanly
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      disabled={capture ? saving : saving || isSaved}
      onClick={() => void handleSave()}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
        isSaved
          ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
          : "bg-slate-900 hover:bg-amber-500/15 border-slate-700 text-slate-200 hover:text-amber-200"
      } ${className}`}
    >
      {isSaved ? (
        <>
          <BookmarkCheck className="w-3.5 h-3.5" />
          <span>{savedLabel}</span>
        </>
      ) : (
        <>
          <Bookmark className="w-3.5 h-3.5" />
          <span>{saving ? "Saving..." : label}</span>
        </>
      )}
    </button>
  );
};
