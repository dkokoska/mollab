import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Box,
  Check,
  Copy,
  Cpu,
  Eraser,
  FlaskConical,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Loader2,
  Moon,
  PenTool,
  RefreshCw,
  ScanLine,
  Sparkles,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../api";
import { OpenChemLibEditor, type OpenChemLibEditorChange } from "./OpenChemLibEditor";
import type {
  StructureOcrCandidate,
  StructureOcrResponse,
  StructureOcrStatusResponse,
} from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  initialMode?: "draw" | "scan";
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  activeSmiles?: string;
  activeName?: string;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onAddToCompare?: (smiles: string, name: string) => void;
  onInsertIntoDoc2Mol?: (cand: StructureOcrCandidate) => Promise<void> | void;
}

type OcrEngineChoice = "auto" | "molscribe" | "gemini_vision";
type StudioMode = "draw" | "scan";

const DRAW_TEMPLATES: { label: string; name: string; smiles: string }[] = [
  { label: "Benzene", name: "Benzene", smiles: "c1ccccc1" },
  { label: "Pyridine", name: "Pyridine", smiles: "c1ccncc1" },
  { label: "Indole", name: "Indole", smiles: "c1ccc2[nH]ccc2c1" },
  { label: "Aspirin", name: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { label: "Caffeine", name: "Caffeine", smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C" },
];

export const StructureOcrModal: React.FC<Props> = ({
  open,
  onClose,
  initialMode,
  initialFile,
  onClearInitialFile,
  activeSmiles,
  activeName,
  onOpenProfiler,
  onOpenDocking,
  onAddToCompare,
  onInsertIntoDoc2Mol,
}) => {
  const [mode, setMode] = useState<StudioMode>("draw");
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
  const [drawSeedSmiles, setDrawSeedSmiles] = useState("");
  const [drawLoadSeq, setDrawLoadSeq] = useState(0);
  const [drawSmiles, setDrawSmiles] = useState("");
  const [drawSmilesInput, setDrawSmilesInput] = useState("");
  const [drawName, setDrawName] = useState("");
  const [drawFormula, setDrawFormula] = useState("");
  const [drawMw, setDrawMw] = useState<number | null>(null);
  const [drawAtomCount, setDrawAtomCount] = useState(0);
  const [drawErr, setDrawErr] = useState<string | null>(null);
  const [darkCanvas, setDarkCanvas] = useState(true);
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [drawInserted, setDrawInserted] = useState(false);
  const [drawInserting, setDrawInserting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanSeqRef = useRef(0);
  const wasOpenRef = useRef(false);

  const loadIntoDrawer = useCallback((nextSmiles: string, nextName?: string) => {
    const trimmed = nextSmiles.trim();
    setDrawSeedSmiles(trimmed);
    setDrawSmiles(trimmed);
    setDrawSmilesInput(trimmed);
    if (nextName !== undefined) {
      setDrawName(nextName);
    }
    setDrawErr(null);
    setDrawInserted(false);
    setDrawLoadSeq((n) => n + 1);
  }, []);

  const handleEditorChange = useCallback((info: OpenChemLibEditorChange) => {
    setDrawErr(info.error || null);
    setDrawAtomCount(info.atomCount);
    setDrawFormula(info.formula);
    setDrawMw(info.mw);
    if (!info.error) {
      setDrawSmiles(info.smiles);
      setDrawSmilesInput(info.smiles);
      setDrawInserted(false);
    }
  }, []);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (initialFile) {
        setMode("scan");
      } else if (initialMode) {
        setMode(initialMode);
      } else {
        setMode("draw");
      }
    }
    wasOpenRef.current = open;
  }, [open, initialFile, initialMode]);

  useEffect(() => {
    if (!open || IS_STANDALONE) return;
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
    setMode("scan");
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
            setMode("scan");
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

  const resolvedDrawName = drawName.trim() || "Drawn Structure";

  const handleCopySmiles = () => {
    if (!drawSmiles.trim()) return;
    navigator.clipboard?.writeText(drawSmiles.trim()).catch(() => {});
    setCopiedSmiles(true);
    window.setTimeout(() => setCopiedSmiles(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={IS_STANDALONE ? "2D Structure Drawer" : "Draw & Scan Structure Studio"}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90vh] bg-[#0d1424] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#0b1120]">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              {mode === "draw" ? (
                <PenTool className="w-4 h-4 text-emerald-400" />
              ) : (
                <ScanLine className="w-4 h-4 text-cyan-400" />
              )}
              <div>
                <h2 className="text-sm font-bold text-slate-100">
                  {IS_STANDALONE ? "2D Structure Drawer" : "Draw & Scan Structure Studio"}
                </h2>
                <p className="text-[10.5px] text-slate-400">
                  {mode === "draw"
                    ? "Sketch freehand with OpenChemLib — rings, chains, charges & R/S stereo — works 100% offline"
                    : "Paste (Ctrl+V), drop, or upload a 2D chemical drawing or patent snippet"}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMode("draw")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                  mode === "draw"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <PenTool className="w-3 h-3 shrink-0" />
                Draw 2D
              </button>
              <button
                type="button"
                onClick={() => setMode("scan")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                  mode === "scan"
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <ScanLine className="w-3 h-3 shrink-0" />
                Image → SMILES
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mode === "scan" && status && (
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
              aria-label="Close Draw & Scan Structure Studio"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {mode === "draw" ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {/* Template & Theme Quick Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-semibold text-slate-400 mr-1">Templates:</span>
                {DRAW_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => loadIntoDrawer(tpl.smiles, tpl.name)}
                    className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-emerald-200 font-medium text-[11px] whitespace-nowrap"
                  >
                    {tpl.label}
                  </button>
                ))}
                {activeSmiles && activeSmiles.trim() && (
                  <button
                    type="button"
                    onClick={() => loadIntoDrawer(activeSmiles, activeName || "Active Compound")}
                    title={activeName ? `Load ${activeName}` : "Load current active compound"}
                    className="px-2.5 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px] whitespace-nowrap"
                  >
                    Active Compound
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadIntoDrawer("", "")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 font-medium text-[11px] whitespace-nowrap"
                >
                  <Eraser className="w-3 h-3 shrink-0" />
                  Clear
                </button>
              </div>

              <div className="inline-flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setDarkCanvas(true)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                    darkCanvas ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Moon className="w-3 h-3 shrink-0" />
                  Dark
                </button>
                <button
                  type="button"
                  onClick={() => setDarkCanvas(false)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                    !darkCanvas ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Sun className="w-3 h-3 shrink-0" />
                  Light
                </button>
              </div>
            </div>

            {/* Editable Name + SMILES Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                value={drawName}
                onChange={(e) => setDrawName(e.target.value)}
                placeholder="Compound name (optional)"
                aria-label="Compound name"
                className="md:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-500/60 focus:outline-none text-slate-100 placeholder:text-slate-500 text-[11.5px]"
              />
              <div className="md:col-span-9 flex items-center gap-1.5">
                <input
                  type="text"
                  value={drawSmilesInput}
                  onChange={(e) => setDrawSmilesInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const same = drawSmilesInput.trim() === drawSmiles.trim();
                      loadIntoDrawer(drawSmilesInput, same ? undefined : "");
                    }
                  }}
                  placeholder="Type or paste SMILES and press Enter (e.g. c1ccc(O)cc1)"
                  aria-label="SMILES input"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-500/60 focus:outline-none font-mono text-[11.5px] text-emerald-200 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const same = drawSmilesInput.trim() === drawSmiles.trim();
                    loadIntoDrawer(drawSmilesInput, same ? undefined : "");
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold whitespace-nowrap"
                >
                  Load SMILES
                </button>
                <button
                  type="button"
                  disabled={!drawSmiles.trim()}
                  onClick={handleCopySmiles}
                  title="Copy SMILES to clipboard"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium whitespace-nowrap disabled:opacity-50"
                >
                  {copiedSmiles ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {copiedSmiles ? "Copied" : "Copy SMILES"}
                </button>
              </div>
            </div>

            {drawErr && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 text-[11px] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{drawErr}</span>
              </div>
            )}

            {/* OpenChemLib Freehand Canvas */}
            <OpenChemLibEditor
              smiles={drawSeedSmiles}
              loadSeq={drawLoadSeq}
              darkCanvas={darkCanvas}
              onChange={handleEditorChange}
            />

            {/* Live Formula/MW Strip & Keyboard Tips */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[10.5px]">
              <div className="flex flex-wrap items-center gap-3 tabular-nums text-slate-200">
                <span className="font-semibold text-emerald-300">
                  {drawFormula || "Empty canvas"}
                </span>
                {drawMw !== null && <span>MW {drawMw}</span>}
                {drawAtomCount > 0 && <span>{drawAtomCount} atoms</span>}
              </div>
              <span className="text-slate-400">
                Hover an atom + press <kbd className="px-1 rounded bg-slate-800 text-slate-200">N</kbd> /{" "}
                <kbd className="px-1 rounded bg-slate-800 text-slate-200">O</kbd> /{" "}
                <kbd className="px-1 rounded bg-slate-800 text-slate-200">F</kbd> /{" "}
                <kbd className="px-1 rounded bg-slate-800 text-slate-200">Cl</kbd> /{" "}
                <kbd className="px-1 rounded bg-slate-800 text-slate-200">S</kbd> · Click bonds for double/triple · Use wedge/dash for R/S stereo
              </span>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={!drawSmiles.trim()}
                onClick={() => {
                  onOpenProfiler(drawSmiles.trim(), resolvedDrawName);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                Open in Profiler
              </button>
              {onOpenDocking && (
                <button
                  type="button"
                  disabled={!drawSmiles.trim()}
                  onClick={() => {
                    onOpenDocking(drawSmiles.trim(), resolvedDrawName);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 font-semibold whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Box className="w-3.5 h-3.5 shrink-0" />
                  Dock 3D
                </button>
              )}
              {onAddToCompare && (
                <button
                  type="button"
                  disabled={!drawSmiles.trim()}
                  onClick={() => onAddToCompare(drawSmiles.trim(), resolvedDrawName)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-semibold whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <GitCompare className="w-3.5 h-3.5 shrink-0" />
                  + Compare Tray
                </button>
              )}
              {onInsertIntoDoc2Mol && (
                <button
                  type="button"
                  disabled={!drawSmiles.trim() || drawInserted || drawInserting}
                  onClick={async () => {
                    const smi = drawSmiles.trim();
                    if (!smi) return;
                    setDrawInserting(true);
                    try {
                      await onInsertIntoDoc2Mol({
                        name: resolvedDrawName,
                        smiles: smi,
                        canonical_smiles: smi,
                        inchikey: "",
                        formula: drawFormula,
                        svg: "",
                        confidence: 1,
                        mw: drawMw ?? 0,
                        clogp: 0,
                        tpsa: 0,
                        qed: 0,
                        notes: "Drawn in OpenChemLib 2D Structure Drawer",
                        resolution_method: "openchemlib_2d",
                      });
                      setDrawInserted(true);
                    } finally {
                      setDrawInserting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  {drawInserted
                    ? "Added to Doc2Mol"
                    : drawInserting
                    ? "Adding..."
                    : "Add to Doc2Mol Series"}
                </button>
              )}
            </div>
          </div>
        ) : (
        <>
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
                                loadIntoDrawer(cand.canonical_smiles, cand.name);
                                setMode("draw");
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-emerald-200 font-semibold whitespace-nowrap"
                            >
                              <PenTool className="w-3.5 h-3.5 shrink-0" />
                              Edit in 2D
                            </button>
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
        </>
        )}
      </div>
    </div>
  );
};
