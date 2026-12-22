import React, { useState } from "react";
import {
  Box,
  Brain,
  Check,
  Copy,
  ExternalLink,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldAlert,
} from "lucide-react";
import { mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { MoleculeSketcher } from "../../components/MoleculeSketcher";
import { Viewer3D } from "../../components/Viewer3D";
import type {
  CompoundProfileResponse,
  ConformersResponse,
  CropHazardDatasetsResponse,
  DomainProfileId,
  ExplainResponse,
  GhsHazardResponse,
  QsarModelSummary,
  QsarPredictionRow,
} from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import type { FateSubTab, SafetySubTab, StoryLensId, TriageSummary } from "./shared";

interface MoleculeInspectorRailProps {
  profile: CompoundProfileResponse;
  domainProfile: DomainProfileId;
  triageSummary: TriageSummary | null;
  hazardDs: CropHazardDatasetsResponse | null;
  ghsData: GhsHazardResponse | null;
  ghsLoading: boolean;
  qsarModels: QsarModelSummary[];
  selectedQsarId: number | "";
  setSelectedQsarId: (id: number | "") => void;
  qsarPred: QsarPredictionRow | null;
  qsarPredLoading: boolean;
  structureView: "2d" | "explain" | "sketch" | "3d";
  setStructureView: (v: "2d" | "explain" | "sketch" | "3d") => void;
  explainMode: "clogp" | "tpsa" | "alerts" | "admet";
  setExplainMode: (m: "clogp" | "tpsa" | "alerts" | "admet") => void;
  explainEndpoint: string;
  setExplainEndpoint: (ep: string) => void;
  explainData: ExplainResponse | null;
  explainLoading: boolean;
  explainErr: string | null;
  explainElapsed: number;
  confData: ConformersResponse | null;
  confLoading: boolean;
  confErr: string | null;
  confElapsed: number;
  selectedConfIdx: number;
  setSelectedConfIdx: (i: number) => void;
  strictAlerts: boolean;
  setStrictAlerts: (v: boolean) => void;
  highlightAlerts: boolean;
  setHighlightAlerts: React.Dispatch<React.SetStateAction<boolean>>;
  selectedAlertIdx: number | null;
  setSelectedAlertIdx: (idx: number | null) => void;
  onUpdateProfileAlerts: (updated: CompoundProfileResponse) => void;
  onRunProfile: (smiles: string, name?: string, forceAdmet?: boolean) => void;
  onOpenInDocking: (smiles: string, name: string) => void;
  onAddToCompare?: (smiles: string, name: string) => void;
  onJumpToLens: (lens: StoryLensId, sub?: SafetySubTab | FateSubTab) => void;
  railCollapsed: boolean;
  setRailCollapsed: (v: boolean) => void;
  railExpanded: boolean;
  setRailExpanded: (v: boolean) => void;
}

export const MoleculeInspectorRail: React.FC<MoleculeInspectorRailProps> = ({
  profile,
  domainProfile,
  triageSummary,
  hazardDs,
  ghsData,
  ghsLoading,
  qsarModels,
  selectedQsarId,
  setSelectedQsarId,
  qsarPred,
  qsarPredLoading,
  structureView,
  setStructureView,
  explainMode,
  setExplainMode,
  explainEndpoint,
  setExplainEndpoint,
  explainData,
  explainLoading,
  explainErr,
  explainElapsed,
  confData,
  confLoading,
  confErr,
  confElapsed,
  selectedConfIdx,
  setSelectedConfIdx,
  strictAlerts,
  setStrictAlerts,
  highlightAlerts,
  setHighlightAlerts,
  selectedAlertIdx,
  setSelectedAlertIdx,
  onUpdateProfileAlerts,
  onRunProfile,
  onOpenInDocking,
  onAddToCompare,
  onJumpToLens,
  railCollapsed,
  setRailCollapsed,
  railExpanded,
  setRailExpanded,
}) => {
  const [copiedSmiles, setCopiedSmiles] = useState(false);

  const handleCopySmiles = async () => {
    try {
      await navigator.clipboard.writeText(profile.canonical_smiles);
      setCopiedSmiles(true);
      window.setTimeout(() => setCopiedSmiles(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderTriageChips = () => {
    if (!triageSummary) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
        <button
          type="button"
          onClick={() => onJumpToLens("safety", "alerts")}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold uppercase tracking-wide transition hover:brightness-110 ${
            triageSummary.overallVerdict === "High Concern"
              ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
              : triageSummary.overallVerdict === "Caution"
              ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
          }`}
          title="Jump to Hazards, Alerts & ADMET lens"
        >
          <ShieldAlert className="w-3 h-3" />
          <span>{triageSummary.overallVerdict}</span>
        </button>

        {(triageSummary.totalAlerts > 0 || triageSummary.overallVerdict !== "Clean") && (
          <button
            type="button"
            onClick={() => onJumpToLens("safety", "alerts")}
            className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
              triageSummary.highAlertCount > 0
                ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                : triageSummary.totalAlerts > 0
                ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                : "bg-slate-900 border-slate-800 text-emerald-300"
            }`}
          >
            {triageSummary.totalAlerts === 0
              ? "0 Alerts"
              : `${triageSummary.totalAlerts} Alert${triageSummary.totalAlerts > 1 ? "s" : ""}${
                  triageSummary.highAlertCount > 0 ? ` (${triageSummary.highAlertCount} High)` : ""
                }`}
          </button>
        )}

        {domainProfile.startsWith("pharma") ? (
          <>
            {triageSummary.hergProb != null && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "admet")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.hergProb >= 0.65
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.hergProb >= 0.4
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                }`}
                title="ADMET-AI hERG cardiac QT liability probability"
              >
                hERG {Math.round(triageSummary.hergProb * 100)}%
              </button>
            )}
            {triageSummary.diliProb != null && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "admet")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.diliProb >= 0.7
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.diliProb >= 0.45
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                }`}
                title="ADMET-AI Drug-Induced Liver Injury probability"
              >
                DILI {Math.round(triageSummary.diliProb * 100)}%
              </button>
            )}
            {triageSummary.amesProb != null && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "admet")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.amesProb >= 0.7
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.amesProb >= 0.45
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
                title="ADMET-AI AMES mutagenicity probability"
              >
                AMES {Math.round(triageSummary.amesProb * 100)}%
              </button>
            )}
            {triageSummary.cyp3a4Prob != null && triageSummary.cyp3a4Prob >= 0.5 && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "admet")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.cyp3a4Prob >= 0.65
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
                title="ADMET-AI CYP3A4 inhibition / DDI risk"
              >
                CYP3A4 {Math.round(triageSummary.cyp3a4Prob * 100)}%
              </button>
            )}
            {domainProfile === "pharma_cns" && triageSummary.cnsMpo != null && (
              <button
                type="button"
                onClick={() => onJumpToLens("envelope")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.cnsMpo >= 4.0
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                    : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                }`}
                title="Pfizer CNS MPO (≥ 4.0 desirable for brain penetration)"
              >
                CNS MPO {triageSummary.cnsMpo.toFixed(1)}
              </button>
            )}
          </>
        ) : (
          <>
            {(triageSummary.euFlagged || triageSummary.cutoffCount > 0) && (
              <button
                type="button"
                onClick={() =>
                  onJumpToLens("safety", triageSummary.cutoffCount > 0 ? "alerts" : "ecotox")
                }
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.euFlagged || (triageSummary.cutoffCount > 0 && triageSummary.highCutoff)
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                }`}
              >
                {triageSummary.euFlagged
                  ? hazardDs?.efsa_regulatory.exact_match?.regulatory_status || "EU Watchlist"
                  : `${triageSummary.cutoffCount} EU Cut-Off${triageSummary.cutoffCount > 1 ? "s" : ""}`}
              </button>
            )}

            {hazardDs?.bee_toxicity.dataset_synced && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "ecotox")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.beeRisk === "High"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.beeRisk === "Moderate"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                }`}
              >
                Bee {triageSummary.beeRisk}
                {triageSummary.beeProb != null ? ` (${Math.round(triageSummary.beeProb * 100)}%)` : ""}
              </button>
            )}

            {hazardDs?.epa_ecotox?.dataset_synced && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "ecotox")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.aqRisk.includes("High")
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.aqRisk.includes("Moderate")
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : triageSummary.aqRisk.includes("Low")
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
              >
                Aq {triageSummary.aqRisk.replace("Neighbor ", "~")}
                {triageSummary.minAqMgL != null
                  ? ` (${triageSummary.minAqMgL < 0.01 ? triageSummary.minAqMgL.toExponential(1) : triageSummary.minAqMgL.toFixed(2)} mg/L)`
                  : ""}
              </button>
            )}

            {triageSummary.edRisk !== "Unknown" && (
              <button
                type="button"
                onClick={() => onJumpToLens("safety", "alerts")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.edRisk === "High"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.edRisk === "Moderate"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
              >
                ED {triageSummary.edRisk}
              </button>
            )}

            {profile.agro?.mammalian_safety_score != null && (
              <span
                className={`px-2 py-0.5 rounded-md border font-semibold ${
                  profile.agro.mammalian_safety_score >= 65
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                    : profile.agro.mammalian_safety_score >= 45
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-rose-500/15 border-rose-500/45 text-rose-200"
                }`}
                title="ADMET-AI Mammalian Safety composite (0-100, higher is safer)"
              >
                Mam {profile.agro.mammalian_safety_score}/100
              </span>
            )}

            {triageSummary.pmtStatus && triageSummary.pmtStatus !== "Pass" && (
              <button
                type="button"
                onClick={() => onJumpToLens("fate_reg", "fate")}
                className="px-2 py-0.5 rounded-md border font-semibold bg-rose-500/15 border-rose-500/45 text-rose-200 transition hover:brightness-110"
                title="EU CLP PMT / vPvM or degradate flag — view Fate & Regulatory lens"
              >
                {triageSummary.pmtStatus}
              </button>
            )}

            {triageSummary.gusScore != null && (
              <button
                type="button"
                onClick={() => onJumpToLens("fate_reg", "fate")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
                  triageSummary.gusScore > 2.8
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.gusScore >= 1.8
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
                title="Groundwater Ubiquity Score (GUS)"
              >
                GUS {triageSummary.gusScore}
              </button>
            )}

            {triageSummary.trapCount > 0 && (
              <button
                type="button"
                onClick={() => onJumpToLens("fate_reg", "metabolism")}
                className="px-2 py-0.5 rounded-md border font-semibold bg-rose-500/15 border-rose-500/45 text-rose-200 transition hover:brightness-110"
                title="Degradate Killer Traps detected — view Metabolism & Degradates"
              >
                {triageSummary.trapCount} Deg. Trap{triageSummary.trapCount > 1 ? "s" : ""}
              </button>
            )}
          </>
        )}

        {ghsData?.found ? (
          <button
            type="button"
            onClick={() => onJumpToLens("safety", "alerts")}
            className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
              triageSummary.ghsDanger
                ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                : triageSummary.ghsWarning
                ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                : "bg-slate-900 border-slate-800 text-slate-200"
            }`}
          >
            GHS {ghsData.signal_word || `${ghsData.h_statements.length} H-codes`}
          </button>
        ) : (
          ghsLoading && <span className="text-[10px] text-slate-500 px-1">GHS...</span>
        )}

        {hazardDs?.moa_prediction?.dataset_synced && hazardDs.moa_prediction.predicted_code && (
          <button
            type="button"
            onClick={() => onJumpToLens("mechanism")}
            title={hazardDs.moa_prediction.predicted_moa_label || "Predicted Mode of Action"}
            className={`px-2 py-0.5 rounded-md border font-semibold transition hover:brightness-110 ${
              hazardDs.moa_prediction.novel_moa_candidate
                ? "bg-violet-500/15 border-violet-500/45 text-violet-200"
                : "bg-slate-900 border-slate-800 text-cyan-200"
            }`}
          >
            {hazardDs.moa_prediction.novel_moa_candidate
              ? "Novel MoA?"
              : hazardDs.moa_prediction.predicted_code}
          </button>
        )}
      </div>
    );
  };

  if (railCollapsed) {
    return (
      <div className="lg:col-span-12 bg-[#0d1424] border border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div
            className="w-14 h-9 rounded mol-svg-dark p-0.5 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0 [&>svg]:max-h-full [&>svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: profile.svg }}
          />
          <div className="min-w-0">
            <div className="font-bold text-slate-100 truncate max-w-[200px]">{profile.name}</div>
            <div className="text-[10px] text-slate-400 font-mono">
              {profile.formula} · {profile.inchikey.slice(0, 14)}
            </div>
          </div>
          {renderTriageChips()}
          {qsarPred && (
            <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/40 text-violet-100 text-[10.5px] font-semibold tabular-nums">
              QSAR:{" "}
              {qsarPred.predicted_label
                ? `${qsarPred.predicted_label} (P=${qsarPred.predicted_value})`
                : `${qsarPred.predicted_value}`}{" "}
              [{qsarPred.ci_low}, {qsarPred.ci_high}]
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setRailCollapsed(false)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold text-[11px] shrink-0"
        >
          <PanelLeftOpen className="w-3.5 h-3.5" />
          Expand Rail
        </button>
      </div>
    );
  }

  return (
    <aside
      className={`${
        railExpanded
          ? "lg:col-span-12 p-4"
          : "lg:col-span-4 lg:sticky lg:top-4 lg:self-start p-3.5"
      } bg-[#0d1424] border border-slate-800 rounded-xl space-y-3 transition-all`}
    >
      {/* Header: Name + Copy SMILES + Full-Width Extender + Collapse */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-100 truncate">{profile.name}</h2>
          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
            <span>{profile.formula}</span>
            <span>·</span>
            <InfoTooltip term="inchikey">
              <span>
                InChIKey:{" "}
                <span className="font-mono text-slate-300">{profile.inchikey.slice(0, 14)}</span>
              </span>
            </InfoTooltip>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopySmiles()}
            title="Copy canonical SMILES"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300 whitespace-nowrap shrink-0"
          >
            {copiedSmiles ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedSmiles ? "Copied" : "SMILES"}</span>
          </button>
          <button
            type="button"
            onClick={() => setRailExpanded(!railExpanded)}
            title={
              railExpanded
                ? "Return structure panel to compact split rail"
                : "Extend structure & sketcher panel to full width"
            }
            className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] whitespace-nowrap shrink-0 transition-colors ${
              railExpanded
                ? "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-200 font-semibold"
                : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
            }`}
          >
            {railExpanded ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Split</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>Expand</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setRailExpanded(false);
              setRailCollapsed(true);
            }}
            title="Collapse molecule rail for full-width workspace"
            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300 whitespace-nowrap shrink-0"
          >
            <PanelLeftClose className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span>Collapse</span>
          </button>
        </div>
      </div>

      {/* Structure View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[10px]">
          {[
            { id: "sketch", label: "2D Sketch" },
            { id: "2d", label: "2D" },
            { id: "explain", label: "Explain" },
            { id: "3d", label: "3D" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStructureView(tab.id as "2d" | "explain" | "sketch" | "3d")}
              className={`px-2 py-1 rounded font-semibold transition ${
                structureView === tab.id
                  ? "bg-emerald-500/20 text-emerald-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {structureView === "2d" && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const nextStrict = !strictAlerts;
                setStrictAlerts(nextStrict);
                void mollabApi
                  .profileCompound({
                    smiles: profile.canonical_smiles,
                    name: profile.name,
                    include_admet: false,
                    domain_profile: domainProfile,
                    alert_suites: nextStrict
                      ? ["pains", "brenk", "ich_m7", "reactive_dili", "agro_ecotox", "custom", "nih", "chembl"]
                      : undefined,
                  })
                  .then((updated) => {
                    setSelectedAlertIdx(null);
                    onUpdateProfileAlerts(updated);
                  })
                  .catch(() => {});
              }}
              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                strictAlerts
                  ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                  : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
              }`}
            >
              {strictAlerts ? "+NIH/ChEMBL" : "+Strict"}
            </button>
            {profile.alerts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAlertIdx(null);
                  setHighlightAlerts((v) => !v);
                }}
                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                  highlightAlerts || selectedAlertIdx !== null
                    ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}
              >
                {selectedAlertIdx !== null
                  ? "Reset"
                  : highlightAlerts
                  ? "Highlighted"
                  : "Highlight"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Canvas */}
      {structureView === "2d" && (
        <div className="space-y-1">
          {selectedAlertIdx !== null && profile.alerts[selectedAlertIdx] && (
            <div className="flex items-center justify-between text-[10.5px] bg-rose-500/10 border border-rose-500/35 text-rose-200 px-2 py-1 rounded">
              <span className="truncate">
                Focused: <strong>{profile.alerts[selectedAlertIdx].catalog}</strong> —{" "}
                {profile.alerts[selectedAlertIdx].description}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAlertIdx(null)}
                className="text-slate-300 hover:text-white underline ml-2 shrink-0"
              >
                All
              </button>
            </div>
          )}
          <div
            className={`rounded-lg mol-svg-dark p-2 flex items-center justify-center overflow-hidden border border-slate-700 transition-all ${
              railExpanded
                ? "min-h-[440px] max-h-[520px] [&>svg]:!h-[440px] [&>svg]:!w-auto"
                : "max-h-[235px] [&>svg]:max-h-[215px] [&>svg]:w-auto"
            }`}
            dangerouslySetInnerHTML={{
              __html:
                selectedAlertIdx !== null && profile.alerts[selectedAlertIdx]?.svg
                  ? (profile.alerts[selectedAlertIdx].svg as string)
                  : highlightAlerts && profile.alerts.length > 0
                  ? profile.svg_alerts
                  : profile.svg,
            }}
          />
        </div>
      )}

      {structureView === "explain" && (
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: "clogp", label: "LogP Map" },
              { id: "tpsa", label: "TPSA Map" },
              { id: "alerts", label: "Alerts" },
              { id: "admet", label: "GPU Tox" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setExplainMode(m.id as "clogp" | "tpsa" | "alerts" | "admet")}
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                  explainMode === m.id
                    ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400"
                }`}
              >
                {m.label}
              </button>
            ))}
            {explainMode === "admet" && (
              <select
                value={explainEndpoint}
                onChange={(e) => setExplainEndpoint(e.target.value)}
                className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-amber-200"
              >
                <option value="hERG">hERG</option>
                <option value="DILI">DILI</option>
                <option value="AMES">AMES</option>
                <option value="CYP3A4_Veith">CYP3A4</option>
                <option value="ClinTox">ClinTox</option>
                <option value="BBB_Martins">BBB</option>
                <option value="HIA_Hou">HIA</option>
              </select>
            )}
          </div>

          {explainLoading ? (
            <div className="h-[200px] rounded-lg bg-slate-900/70 border border-slate-800 flex items-center justify-center text-cyan-300">
              Computing atom-level attribution... ({formatElapsed(explainElapsed)})
            </div>
          ) : explainErr ? (
            <div className="text-rose-300 text-[11px]">{explainErr}</div>
          ) : (
            explainData && (
              <div className="space-y-1.5">
                <div
                  className={`rounded-lg mol-svg-dark p-2 flex items-center justify-center overflow-hidden border border-slate-700 transition-all ${
                    railExpanded
                      ? "min-h-[420px] max-h-[480px] [&>svg]:!h-[420px] [&>svg]:!w-auto"
                      : "max-h-[215px] [&>svg]:max-h-[195px] [&>svg]:w-auto"
                  }`}
                  dangerouslySetInnerHTML={{ __html: explainData.svg }}
                />
                <div className="text-[10px] text-slate-300">
                  <InfoTooltip term={explainMode === "admet" ? "gpu_occlusion" : "crippen_map"}>
                    <span>{explainData.summary}</span>
                  </InfoTooltip>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[9.5px]">
                  <span className="text-rose-300">{explainData.legend_positive}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-cyan-300">{explainData.legend_negative}</span>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {structureView === "sketch" && (
        <MoleculeSketcher
          smiles={profile.canonical_smiles}
          domainProfile={domainProfile}
          parentName={profile.name}
          onPinToWorkingSet={onAddToCompare}
          expanded={railExpanded}
          onApply={(newSmi) => {
            onRunProfile(newSmi, `${profile.name}-edit`, false);
          }}
        />
      )}

      {structureView === "3d" && (
        <div className="space-y-2 text-xs">
          {confLoading ? (
            <div className="h-[210px] rounded-lg bg-slate-900/70 border border-slate-800 flex items-center justify-center text-cyan-300">
              Generating ETKDGv3 3D conformers... ({formatElapsed(confElapsed)})
            </div>
          ) : confErr ? (
            <div className="h-[210px] rounded-lg bg-rose-500/10 border border-rose-500/35 flex items-center justify-center p-3 text-center text-rose-300">
              {confErr}
            </div>
          ) : confData && confData.conformers.length > 0 ? (
            <>
              <Viewer3D
                key={railExpanded ? "rail-3d-expanded" : "rail-3d-compact"}
                ligandMolblock={confData.conformers[selectedConfIdx]?.molblock}
                height={railExpanded ? 460 : 210}
              />
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                <div className="flex flex-wrap gap-1">
                  {confData.conformers.slice(0, 5).map((c, idx) => (
                    <button
                      key={c.conf_id}
                      type="button"
                      onClick={() => setSelectedConfIdx(idx)}
                      className={`px-1.5 py-0.5 rounded border font-mono ${
                        selectedConfIdx === idx
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                          : "bg-slate-900 border-slate-800 text-slate-400"
                      }`}
                    >
                      #{c.rank}
                    </button>
                  ))}
                </div>
                <InfoTooltip term="pmi_shape">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                    3D: {confData.shape_class} (Rg {confData.radius_of_gyration}Å)
                  </span>
                </InfoTooltip>
              </div>
              <button
                type="button"
                onClick={() => onOpenInDocking(profile.canonical_smiles, profile.name)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold text-xs"
              >
                <Box className="w-3.5 h-3.5" />
                Open in 3D &amp; GPU Docking Studio
              </button>
            </>
          ) : null}
        </div>
      )}

      {/* Verdict & Interactive Triage Chips */}
      {triageSummary && (
        <div
          className={`pt-2.5 border-t space-y-2 ${
            triageSummary.overallVerdict === "High Concern"
              ? "border-rose-500/35"
              : triageSummary.overallVerdict === "Caution"
              ? "border-amber-500/35"
              : "border-slate-800"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Triage Verdict &amp; Deep-Link Signals
          </div>
          {renderTriageChips()}
        </div>
      )}

      {/* Saved QSAR Scorer */}
      {qsarModels.length > 0 && (
        <div className="pt-2.5 border-t border-slate-800 space-y-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 text-violet-300 font-semibold">
            <Brain className="w-3.5 h-3.5" />
            <span>Saved QSAR Scorer</span>
          </div>
          <select
            value={selectedQsarId}
            onChange={(e) => setSelectedQsarId(e.target.value ? Number(e.target.value) : "")}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-violet-200 text-[11px]"
          >
            <option value="">Select QSAR model to score molecule...</option>
            {qsarModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.task_type === "classification" ? `AUC ${m.roc_auc_cv ?? "?"}` : `R² ${m.r2_cv ?? "?"}`})
              </option>
            ))}
          </select>
          {qsarPredLoading && <div className="text-slate-400">Scoring...</div>}
          {qsarPred && (() => {
            const activeModel = qsarModels.find((m) => m.id === Number(selectedQsarId));
            const units = activeModel?.target_units ? ` ${activeModel.target_units}` : "";
            return (
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/40 text-violet-100 font-bold tabular-nums">
                    {qsarPred.predicted_label
                      ? `${qsarPred.predicted_label} (P=${qsarPred.predicted_value})`
                      : `${qsarPred.predicted_value}${units}`}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                      qsarPred.qsar_ad_status === "In-Domain"
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : qsarPred.qsar_ad_status === "Borderline"
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                        : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                    }`}
                  >
                    {qsarPred.qsar_ad_status} ({Math.round(qsarPred.qsar_train_sim * 100)}%)
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums">
                  90% Conformal CI [{qsarPred.ci_low}, {qsarPred.ci_high}]
                </div>
                {qsarPred.nearest_train_name && qsarPred.nearest_train_smiles && (
                  <button
                    type="button"
                    onClick={() =>
                      onRunProfile(qsarPred.nearest_train_smiles!, qsarPred.nearest_train_name || "", false)
                    }
                    className="w-full text-left px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[10px] truncate"
                    title="Open nearest training analog in Profiler"
                  >
                    Nearest train: {qsarPred.nearest_train_name}
                    {qsarPred.nearest_train_observed != null ? ` (${qsarPred.nearest_train_observed})` : ""}
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* External Registries & Canonical SMILES */}
      <div className="pt-2 border-t border-slate-800 space-y-2">
        {(hazardDs?.epa_ecotox?.dtxsid || hazardDs?.epa_ecotox?.genra_url || ghsData?.source_url) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {hazardDs?.epa_ecotox?.dtxsid && hazardDs.epa_ecotox.comptox_url && (
              <a
                href={hazardDs.epa_ecotox.comptox_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold"
              >
                <span>CompTox ({hazardDs.epa_ecotox.dtxsid})</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
            {hazardDs?.epa_ecotox?.genra_url && (
              <a
                href={hazardDs.epa_ecotox.genra_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[10px] font-semibold"
              >
                <span>EPA GenRA</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
            {ghsData?.source_url && (
              <a
                href={ghsData.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]"
              >
                <span>PubChem CID {ghsData.cid}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>
        )}

        <div
          className="text-[10px] font-mono text-slate-400 truncate bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5"
          title={profile.canonical_smiles}
        >
          <InfoTooltip term="smiles">
            <span className="text-slate-500 mr-1.5 font-sans">SMILES:</span>
          </InfoTooltip>
          {profile.canonical_smiles}
        </div>
      </div>
    </aside>
  );
};
