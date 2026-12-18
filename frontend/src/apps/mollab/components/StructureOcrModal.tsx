import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Box,
  Cpu,
  FlaskConical,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../api";
import type {
  StructureOcrCandidate,
  StructureOcrResponse,
  StructureOcrStatusResponse,
} from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onAddToCompare?: (smiles: string, name: string) => void;
  onInsertIntoDoc2Mol?: (cand: StructureOcrCandidate) => Promise<void> | void;
}

type OcrEngineChoice = "auto" | "molscribe" | "gemini_vision";

export const StructureOcrModal: React.FC<Props> = ({
  open,
  onClose,
  initialFile,
  onClearInitialFile,
  onOpenProfiler,
  onOpenDocking,
  onAddToCompare,
  onInsertIntoDoc2Mol,
}) => {
  const [status, setStatus] = useState<StructureOcrStatusResponse | null>(null);
  const [engine, setEngine] = useState<OcrEngineChoice>("auto");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<StructureOcrResponse | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [insertingCanon, setInsertingCanon] = useState<string | null>(null);
  const [insertedCanons, setInsertedCanons] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanSeqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    mollabApi.getStructureOcrStatus().then(setStatus).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const runScan = useCallback(
    async (file: File, chosenEngine: OcrEngineChoice, force = false) => {
      const seq = ++scanSeqRef.current;
      setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.recognizeStructureImage(file, {
          engine: chosenEngine,
          allowGeminiFallback: chosenEngine !== "molscribe",
          force,
        });
        if (scanSeqRef.current === seq) {
          setResult(res);
          setInsertedCanons({});
        }
      } catch (e) {
        if (scanSeqRef.current === seq) {
          setResult(null);
          setErr(e instanceof Error ? e.message : "Structure OCR failed");
        }
      } finally {
        if (scanSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    []
  );

  const acceptFile = useCallback(
    (file: File | null | undefined, chosenEngine: OcrEngineChoice = engine) => {
      if (!file) return;
      if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name)) {
        setErr("Please choose a PNG, JPG, or WEBP chemical structure image.");
        return;
      }
      setImageFile(file);
      setResult(null);
      setErr(null);
      void runScan(file, chosenEngine, false);
    },
    [engine, runScan]
  );

  useEffect(() => {
    if (!open || !initialFile) return;
    acceptFile(initialFile, engine);
    onClearInitialFile?.();
  }, [open, initialFile, acceptFile, engine, onClearInitialFile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            acceptFile(
              new File([blob], `clipboard-${Date.now()}.png`, {
                type: blob.type || "image/png",
              })
            );
            break;
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [open, onClose, acceptFile]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Structure Image to SMILES OCR"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] bg-[#0d1424] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#0b1120]">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Image → SMILES Structure Reader
              </h2>
              <p className="text-[10.5px] text-slate-400">
                Paste (<kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-200">Ctrl+V</kbd>), drop, or upload a 2D chemical drawing or patent snippet
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status && (
              <span
                title={status.setup_command || status.mode}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-medium ${
                  status.molscribe_installed
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : status.gemini_vision_available
                    ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                    : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                }`}
              >
                <Cpu className="w-3 h-3 shrink-0" />
                <span>{status.mode}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Image to SMILES modal"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Engine Selector Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px]">
            {(
              [
                { id: "auto", label: "Auto (MolScribe GPU → Vision)" },
                { id: "molscribe", label: "Local MolScribe GPU Only" },
                { id: "gemini_vision", label: "Gemini Vision (Multi-Structure)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setEngine(opt.id);
                  if (imageFile) {
                    void runScan(imageFile, opt.id, false);
                  }
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition whitespace-nowrap ${
                  engine === opt.id
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                acceptFile(f);
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              Choose Image
            </button>
            {imageFile && !loading && (
              <button
                type="button"
                onClick={() => void runScan(imageFile, engine, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Re-scan
              </button>
            )}
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {IS_STANDALONE && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Structure Image OCR requires the live MolLab backend server (MolScribe GPU / Gemini Vision).
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Dropzone / Source Preview */}
            <div className="lg:col-span-5 space-y-2">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  acceptFile(e.dataTransfer.files?.[0]);
                }}
                className={`min-h-[240px] border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition ${
                  dragActive
                    ? "border-cyan-400 bg-cyan-500/10"
                    : "border-slate-700 hover:border-cyan-500/60 bg-slate-900/50"
                }`}
              >
                {previewUrl ? (
                  <>
                    <img
                      src={previewUrl}
                      alt={imageFile?.name || "Uploaded chemical structure"}
                      className="max-h-56 w-auto rounded-lg border border-slate-700 bg-white p-1.5 object-contain"
                    />
                    <div className="text-[11px] text-slate-300 font-medium truncate max-w-full">
                      {imageFile?.name} ({((imageFile?.size || 0) / 1024).toFixed(1)} KB)
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Click, drop another image, or press Ctrl+V to replace
                    </div>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-8 h-8 text-cyan-400/80" />
                    <div className="font-semibold text-slate-200">
                      Drop structure screenshot here or press Ctrl+V
                    </div>
                    <div className="text-[10.5px] text-slate-400 max-w-xs">
                      Works with single cropped 2D structures (ChemDraw, PubChem, papers) or multi-structure patent figures.
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Recognized RDKit Results */}
            <div className="lg:col-span-7 space-y-3">
              {loading && (
                <div className="p-6 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-center gap-2.5 text-cyan-200">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Reading chemical graph and validating via RDKit...
                  </span>
                </div>
              )}

              {err && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Structure OCR Error
                  </div>
                  <div className="text-[11px] text-rose-200/90 break-words">{err}</div>
                </div>
              )}

              {result && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px]">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="font-semibold text-slate-100">
                        {result.structures.length}{" "}
                        {result.structures.length === 1 ? "Structure" : "Structures"} Extracted
                      </span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px]">
                        {result.engine_used} · {result.device}
                      </span>
                    </div>
                    <span className="text-slate-400 tabular-nums">
                      {result.cached ? "Cached" : `${result.runtime_ms ?? "—"} ms`}
                    </span>
                  </div>

                  {result.warnings.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10.5px] text-amber-200 space-y-0.5">
                      {result.warnings.map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {result.structures.map((cand) => {
                      const inserted = Boolean(insertedCanons[cand.canonical_smiles]);
                      return (
                        <div
                          key={cand.canonical_smiles}
                          className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                            <div
                              className="sm:col-span-4 h-28 rounded-lg mol-svg-dark border border-slate-700 p-1.5 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                              dangerouslySetInnerHTML={{ __html: cand.svg }}
                            />
                            <div className="sm:col-span-8 space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-slate-100 truncate">
                                  {cand.name}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[10px] font-semibold tabular-nums">
                                  {Math.round(cand.confidence * 100)}% conf · {cand.resolution_method}
                                </span>
                              </div>
                              <div className="px-2 py-1 rounded bg-slate-950 border border-slate-800 font-mono text-[10.5px] text-emerald-200 break-all select-all">
                                {cand.canonical_smiles}
                              </div>
                              <div className="text-[10.5px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                                <span>{cand.formula}</span>
                                <span>MW {cand.mw}</span>
                                <span>cLogP {cand.clogp}</span>
                                <span>TPSA {cand.tpsa}</span>
                                <span>QED {cand.qed}</span>
                              </div>
                              {cand.notes && (
                                <div className="text-[10.5px] text-slate-400">{cand.notes}</div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenProfiler(cand.canonical_smiles, cand.name);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap"
                            >
                              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                              Open in Profiler
                            </button>
                            {onOpenDocking && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenDocking(cand.canonical_smiles, cand.name);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 font-semibold whitespace-nowrap"
                              >
                                <Box className="w-3.5 h-3.5 shrink-0" />
                                Dock 3D
                              </button>
                            )}
                            {onAddToCompare && (
                              <button
                                type="button"
                                onClick={() => onAddToCompare(cand.canonical_smiles, cand.name)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-semibold whitespace-nowrap"
                              >
                                <GitCompare className="w-3.5 h-3.5 shrink-0" />
                                + Compare Tray
                              </button>
                            )}
                            {onInsertIntoDoc2Mol && (
                              <button
                                type="button"
                                disabled={inserted || insertingCanon === cand.canonical_smiles}
                                onClick={async () => {
                                  setInsertingCanon(cand.canonical_smiles);
                                  try {
                                    await onInsertIntoDoc2Mol(cand);
                                    setInsertedCanons((prev) => ({
                                      ...prev,
                                      [cand.canonical_smiles]: true,
                                    }));
                                  } finally {
                                    setInsertingCanon(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold whitespace-nowrap disabled:opacity-60"
                              >
                                <Layers className="w-3.5 h-3.5 shrink-0" />
                                {inserted
                                  ? "Added to Doc2Mol"
                                  : insertingCanon === cand.canonical_smiles
                                  ? "Adding..."
                                  : "Add to Doc2Mol Series"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!loading && !err && !result && (
                <div className="p-6 rounded-xl bg-slate-900/40 border border-slate-800 text-slate-400 text-center">
                  Upload or paste a 2D chemical structure image to extract canonical SMILES, verify valence in RDKit, and launch into Profiler, 3D Docking, or Doc2Mol.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
