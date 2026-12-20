import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bookmark,
  BookOpen,
  Bot,
  Box,
  ChevronDown,
  Download,
  FlaskConical,
  GitCompare,
  Globe,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { IS_STANDALONE } from "../../api";
import type { CompoundProfileResponse } from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";

interface ProfilerCommandBarProps {
  omniboxInput: string;
  onChangeOmnibox: (v: string) => void;
  onSubmitOmnibox: (e: React.FormEvent) => void;
  resolving: boolean;
  loading: boolean;
  profileElapsed: number;
  profile: CompoundProfileResponse | null;
  onSaveToLibrary: () => void;
  onOpenInPbpk: (smiles: string, name: string) => void;
  onOpenInDocking: (smiles: string, name: string) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onOpenInAgent: (smiles: string, name: string) => void;
  onOpenInLiterature?: (smiles: string, name: string, tab?: "dossier" | "deep") => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onDownloadSdf: () => void;
  onDownloadPack?: (packType: "synthesis" | "cadd_physics" | "regulatory") => void;
  onPrintDossier: () => void;
  onRerunGpuAdmet: () => void;
  onOpenStructureOcr?: (file?: File | null) => void;
  resolveNotice?: string | null;
  err: string | null;
  saveMsg: string | null;
}

export const ProfilerCommandBar: React.FC<ProfilerCommandBarProps> = ({
  omniboxInput,
  onChangeOmnibox,
  onSubmitOmnibox,
  resolving,
  loading,
  profileElapsed,
  profile,
  onSaveToLibrary,
  onOpenInPbpk,
  onOpenInDocking,
  onOpenInLeadLab,
  onOpenInAgent,
  onOpenInLiterature,
  onAddToCompare,
  onDownloadSdf,
  onDownloadPack,
  onPrintDossier,
  onRerunGpuAdmet,
  onOpenStructureOcr,
  resolveNotice,
  err,
  saveMsg,
}) => {
  const busy = resolving || loading;
  const [openMenu, setOpenMenu] = useState<"send" | "export" | null>(null);
  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [openMenu]);

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-3.5 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <form onSubmit={onSubmitOmnibox} className="flex-1 min-w-[280px] flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={omniboxInput}
              onChange={(e) => onChangeOmnibox(e.target.value)}
              onPaste={(e) => {
                if (IS_STANDALONE || !onOpenStructureOcr) return;
                const items = e.clipboardData?.items;
                if (!items) return;
                for (const item of Array.from(items)) {
                  if (item.type.startsWith("image/")) {
                    const blob = item.getAsFile();
                    if (blob) {
                      e.preventDefault();
                      onOpenStructureOcr(
                        new File([blob], `pasted-structure-${Date.now()}.png`, {
                          type: blob.type || "image/png",
                        })
                      );
                      break;
                    }
                  }
                }
              }}
              placeholder={
                IS_STANDALONE
                  ? "Paste SMILES to profile locally (e.g. O=C(O)COc1ccc(Cl)cc1Cl)..."
                  : "Name, IUPAC (2-(4-isobutylphenyl)propanoic acid), CID, ChEMBL, SMILES, or paste image..."
              }
              className="w-full pl-8 pr-8 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11.5px] text-emerald-200 placeholder:text-slate-500 placeholder:font-sans focus:outline-none focus:border-emerald-500/60"
            />
            {omniboxInput && (
              <button
                type="button"
                aria-label="Clear query"
                title="Clear query"
                onClick={() => onChangeOmnibox("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[28px] min-h-[28px] rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || !omniboxInput.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold shrink-0 disabled:opacity-50"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {resolving
              ? "Resolving..."
              : loading
              ? `Predicting... (${formatElapsed(profileElapsed)})`
              : "Profile"}
          </button>
          {!IS_STANDALONE && onOpenStructureOcr && (
            <button
              type="button"
              onClick={() => onOpenStructureOcr(null)}
              title="Paste, drop, or upload a 2D chemical structure image to extract SMILES"
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold shrink-0 whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              Image → SMILES
            </button>
          )}
        </form>

        {profile && (
          <div ref={menusRef} className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSaveToLibrary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Save
            </button>

            {!IS_STANDALONE && onOpenInLiterature && (
              <button
                type="button"
                onClick={() => onOpenInLiterature(profile.canonical_smiles, profile.name, "dossier")}
                title={`Search PubMed & OpenAlex prior art with ADMET cross-reference for ${profile.name}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 font-semibold whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                Lit / Prior Art
              </button>
            )}

            {/* Send to Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === "send" ? null : "send"))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border font-semibold transition ${
                  openMenu === "send"
                    ? "bg-cyan-500/25 border-cyan-500/60 text-cyan-100"
                    : "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-cyan-200"
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send to</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === "send" && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl py-1.5 z-30 text-[11px]">
                  <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                    Downstream Analysis
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenInPbpk(profile.canonical_smiles, profile.name);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-cyan-200 hover:bg-slate-800/80"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    PBPK &amp; Plant Biokinetics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenInDocking(profile.canonical_smiles, profile.name);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-violet-200 hover:bg-slate-800/80"
                  >
                    <Box className="w-3.5 h-3.5" />
                    3D Pocket Docking
                  </button>
                  {!IS_STANDALONE && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenInLeadLab(profile.canonical_smiles, profile.name);
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-amber-200 hover:bg-slate-800/80"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Lead Lab Optimization
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenInAgent(profile.canonical_smiles, profile.name);
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-teal-200 hover:bg-slate-800/80"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        Ask MedChem Agent
                      </button>
                      {onOpenInLiterature && (
                        <div className="border-t border-slate-800 mt-1 pt-1">
                          <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                            Literature &amp; Prior Art
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onOpenInLiterature(profile.canonical_smiles, profile.name, "dossier");
                            }}
                            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800/80"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            Literature Search (PubMed + OpenAlex)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onOpenInLiterature(profile.canonical_smiles, profile.name, "deep");
                            }}
                            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-violet-200 hover:bg-slate-800/80"
                          >
                            <Globe className="w-3.5 h-3.5 shrink-0" />
                            Deep Research Report
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <div className="border-t border-slate-800 mt-1 pt-1">
                    <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                      Cohort
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onAddToCompare(profile.canonical_smiles, profile.name);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                    >
                      <GitCompare className="w-3.5 h-3.5 text-cyan-300" />
                      + Add to Working Set / Compare
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Export & Compute Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === "export" ? null : "export"))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border font-medium transition ${
                  openMenu === "export"
                    ? "bg-slate-700 border-slate-600 text-white"
                    : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === "export" && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl py-1.5 z-30 text-[11px]">
                  <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                    Dossier &amp; Structures
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrintDossier();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-400" />
                    Print Dossier (HTML / PDF)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadSdf();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                    Download 3D SDF
                  </button>

                  {!IS_STANDALONE && onDownloadPack && (
                    <div className="border-t border-slate-800 mt-1 pt-1">
                      <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                        Downstream Handoff Packs (.zip)
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onDownloadPack("synthesis");
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-amber-200 hover:bg-slate-800/80"
                      >
                        <Download className="w-3.5 h-3.5 text-amber-400" />
                        CRO / Synthesis Pack (.zip)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onDownloadPack("cadd_physics");
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-violet-200 hover:bg-slate-800/80"
                      >
                        <Download className="w-3.5 h-3.5 text-violet-400" />
                        CADD / Boltz-2 / RBFE (.zip)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onDownloadPack("regulatory");
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-emerald-200 hover:bg-slate-800/80"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        Regulatory FOCUS / EPA (.zip)
                      </button>
                    </div>
                  )}

                  <div className="border-t border-slate-800 mt-1 pt-1">
                    <div className="px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                      Compute
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onRerunGpuAdmet();
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-cyan-200 hover:bg-slate-800/80"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                      Re-run GPU ADMET
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {err && (
        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
          {err}
        </div>
      )}
      {resolveNotice && (
        <div className="text-[11px] text-cyan-300">{resolveNotice}</div>
      )}
      {saveMsg && <div className="text-xs text-emerald-300">{saveMsg}</div>}
    </div>
  );
};
