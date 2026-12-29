import React from "react";
import { Bookmark, ChevronDown, Download, FileText, RotateCcw, Trash2, Upload } from "lucide-react";
import type { WorkingSetItem } from "../types";
import { TOP_PILL_ACTIVE, TOP_PILL_BASE, TOP_PILL_IDLE } from "../workspaceConstants";
import { useNotebookCapture } from "./NotebookCaptureContext";

export const TopBarExportMenu: React.FC<{
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  menuRef: React.RefObject<HTMLDivElement>;
  showSaveNote: boolean;
  dossierBusy: boolean;
  activeName: string;
  onOpenDossierPack: () => void;
  isStandalone: boolean;
  onExportJson: () => void;
  onImportJson: () => void;
  onRestorePack: () => void;
  onStartClean: () => void;
}> = ({
  open,
  setOpen,
  menuRef,
  showSaveNote,
  dossierBusy,
  activeName,
  onOpenDossierPack,
  isStandalone,
  onExportJson,
  onImportJson,
  onRestorePack,
  onStartClean,
}) => {
  const capture = useNotebookCapture();
  const canSaveNote = showSaveNote && Boolean(capture);
  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        data-tour="dossier-btn"
        disabled={dossierBusy}
        onClick={() => setOpen((v) => !v)}
        title={`Save note to Lab Notebook, export Executive Dossier PDF for ${activeName}${
          isStandalone ? ", or manage local workspace JSON" : ""
        }`}
        className={`${TOP_PILL_BASE} ${open ? TOP_PILL_ACTIVE : TOP_PILL_IDLE} disabled:opacity-50`}
      >
        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span>{dossierBusy ? "Building..." : canSaveNote ? "Save / PDF" : "Dossier PDF"}</span>
        <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl p-1.5 z-40 space-y-0.5 text-[11px]">
          {canSaveNote && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                capture?.openCapture();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-100 flex items-start gap-2 transition"
            >
              <Bookmark className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold">Save Note to Lab Notebook</div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  Capture snapshot under your active Project
                </div>
              </div>
            </button>
          )}
          <button
            type="button"
            disabled={dossierBusy}
            onClick={() => {
              setOpen(false);
              onOpenDossierPack();
            }}
            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-100 flex items-start gap-2 transition disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold">Executive Dossier PDF</div>
              <div className="text-[10px] text-slate-400 leading-snug truncate">
                Printable HTML / PDF for {activeName}
              </div>
            </div>
          </button>

          {isStandalone && (
            <div className="pt-1.5 mt-1 border-t border-slate-800 space-y-0.5">
              <div className="px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                Portable Workspace
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onExportJson();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2 transition"
              >
                <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Export Workspace JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onImportJson();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2 transition"
              >
                <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Import Workspace JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onRestorePack();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-emerald-300 flex items-center gap-2 transition"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Restore Demo Pack</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onStartClean();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center gap-2 transition"
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Start Clean Workspace</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CompareTrayCohortNoteButton: React.FC<{
  workingSet: WorkingSetItem[];
  onCloseTray: () => void;
}> = ({ workingSet, onCloseTray }) => {
  const capture = useNotebookCapture();
  if (!capture) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onCloseTray();
        capture.openCapture({
          title: `Cohort Snapshot (${workingSet.length} compounds)`,
          category: "lab_note",
          status: "active_hypothesis",
          tags: ["cohort", "compare-tray"],
          molecules: workingSet.map((w) => ({
            smiles: w.smiles,
            name: w.name,
            role: w.dmtaStatus || "Candidate",
          })),
          content: `## Cohort Snapshot (${workingSet.length} compounds)\n\n${workingSet
            .map(
              (w) =>
                `- **${w.name}** (\`${w.smiles}\`)${w.dmtaStatus ? ` · [${w.dmtaStatus}]` : ""}${
                  w.dmtaNote ? ` — ${w.dmtaNote}` : ""
                }`
            )
            .join("\n")}`,
        });
      }}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-200 font-semibold"
    >
      <Bookmark className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Log Cohort Note</span>
    </button>
  );
};
