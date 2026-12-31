import React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { IS_STANDALONE } from "../../api";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { AdmetScorecard } from "../../components/AdmetScorecard";
import { AgentMarkdown } from "../../components/AgentMarkdown";
import { InfoTooltip } from "../../components/InfoTooltip";
import { ExperimentalEvidencePanel } from "./ExperimentalEvidencePanel";
import { EpaCtxPanel } from "./EpaCtxPanel";
import { OecdToolboxPanel } from "./OecdToolboxPanel";
import type {
  AdmetEndpointItem,
  CellGemmaPerturbationResponse,
  CompoundProfileResponse,
  CropHazardDatasetsResponse,
  EpaCtxProfileResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  TxGemmaConsensusResponse,
} from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import {
  ADMET_CATS,
  ADMET_CAT_TERM,
  STATUS_BADGE,
  normalizeSafetySubTab,
  type ProfilerAudienceMode,
  type SafetyGroupTab,
  type SafetySubTab,
} from "./shared";

interface SafetyEcotoxLensProps {
  profile: CompoundProfileResponse;
  audience?: ProfilerAudienceMode;
  safetySubTab: SafetySubTab;
  setSafetySubTab: (sub: SafetySubTab) => void;
  strictAlerts: boolean;
  selectedAlertIdx: number | null;
  onFocusAlert: (idx: number | null) => void;
  ghsData: GhsHazardResponse | null;
  ghsLoading: boolean;
  hazardDs: CropHazardDatasetsResponse | null;
  hazardDsLoading: boolean;
  showHazardAnalogs: boolean;
  setShowHazardAnalogs: React.Dispatch<React.SetStateAction<boolean>>;
  admetCat: string;
  setAdmetCat: (cat: string) => void;
  admetFilter: string;
  setAdmetFilter: React.Dispatch<React.SetStateAction<string>>;
  filteredEndpoints: AdmetEndpointItem[];
  loading: boolean;
  onRunProfile: (smiles: string, name?: string, forceAdmet?: boolean) => void;
  onOpenInLeadLab: (
    smiles: string,
    name: string,
    objectiveOverride?: string,
    sourceLabel?: string
  ) => void;
  gpuStatus: GpuEnginesStatusResponse | null;
  onUnloadGpuModels: () => void;
  txData: TxGemmaConsensusResponse | null;
  txAllowLlm: boolean;
  setTxAllowLlm: (v: boolean) => void;
  txLoading: boolean;
  txErr: string | null;
  txElapsed: number;
  onRunTxConsensus: (force: boolean) => void;
  cellData: CellGemmaPerturbationResponse | null;
  cellLine: string;
  setCellLine: (v: string) => void;
  cellDose: number;
  setCellDose: (v: number) => void;
  cellAllowLlm: boolean;
  setCellAllowLlm: (v: boolean) => void;
  cellLoading: boolean;
  cellErr: string | null;
  cellElapsed: number;
  onRunCellGemma: (force: boolean) => void;
  ctxData: EpaCtxProfileResponse | null;
  ctxLoading: boolean;
  ctxErr: string | null;
  ctxElapsed: number;
  onRunEpaCtx: (force?: boolean) => void;
}

export const SafetyEcotoxLens: React.FC<SafetyEcotoxLensProps> = ({
  profile,
  audience = "dual",
  safetySubTab,
  setSafetySubTab,
  strictAlerts,
  selectedAlertIdx,
  onFocusAlert,
  ghsData,
  ghsLoading,
  hazardDs,
  hazardDsLoading,
  showHazardAnalogs,
  setShowHazardAnalogs,
  admetCat,
  setAdmetCat,
  admetFilter,
  setAdmetFilter,
  filteredEndpoints,
  loading,
  onRunProfile,
  onOpenInLeadLab,
  gpuStatus,
  onUnloadGpuModels,
  txData,
  txAllowLlm,
  setTxAllowLlm,
  txLoading,
  txErr,
  txElapsed,
  onRunTxConsensus,
  cellData,
  cellLine,
  setCellLine,
  cellDose,
  setCellDose,
  cellAllowLlm,
  setCellAllowLlm,
  cellLoading,
  cellErr,
  cellElapsed,
  onRunCellGemma,
  ctxData,
  ctxLoading,
  ctxErr,
  ctxElapsed,
  onRunEpaCtx,
}) => {
  const flaggedAdmetCount = (profile.admet?.endpoints ?? []).filter(
    (ep) => ep.status === "caution" || ep.status === "moderate"
  ).length;
  const activeSafetyGroup: SafetyGroupTab = normalizeSafetySubTab(safetySubTab);

  return (
    <div className="space-y-4 text-xs">
      {/* Level-2 Sub-Tabs (5 Clear Quiet-Dark Sections) */}
      <SubTabBar
        ariaLabel="Safety and ecotox views"
        activeId={activeSafetyGroup}
        onChange={setSafetySubTab}
        tabs={[
          {
            id: "alerts",
            label: "Alerts & GHS",
            badge: profile.alerts.length > 0 ? `${profile.alerts.length}` : "Clean",
            dot: profile.alerts.some((a) => a.severity === "high")
              ? "rose"
              : profile.alerts.length > 0
              ? "amber"
              : "emerald",
          },
          {
            id: "ecotox",
            label: "Ecotox & Wildlife",
            badge: hazardDs?.epa_ecotox?.exact_match
              ? "Exact"
              : hazardDs?.bee_toxicity.risk_level === "High"
              ? "Bee High"
              : null,
            dot:
              hazardDs?.epa_ecotox?.aquatic_risk_level?.includes("High") ||
              hazardDs?.bee_toxicity.risk_level === "High"
                ? "rose"
                : hazardDs?.epa_ecotox?.aquatic_risk_level?.includes("Moderate") ||
                  hazardDs?.bee_toxicity.risk_level === "Moderate"
                ? "amber"
                : hazardDs
                ? "emerald"
                : null,
          },
          {
            id: "comptox",
            label: "EPA CompTox",
            badge: ctxData?.found
              ? ctxData.dtxsid || ctxData.overall_signal
              : hazardDs?.epa_ecotox?.dtxsid
              ? "DTXSID"
              : "CTX",
            dot: ctxData?.found
              ? ctxData.overall_signal === "High Concern"
                ? "rose"
                : ctxData.overall_signal === "Watch"
                ? "amber"
                : "emerald"
              : null,
          },
          {
            id: "admet",
            label: "ADMET & Bio-Models",
            badge: flaggedAdmetCount > 0 ? `${flaggedAdmetCount} flagged` : 44,
          },
          {
            id: "evidence",
            label: "Lab & OECD Evidence",
            badge: "IUCLID · OECD",
          },
        ]}
      />

      {audience === "plain" && (
        <div className="px-3 py-2 rounded-lg bg-[#0f1523] border border-slate-800/80 text-[11.5px] text-slate-300">
          {activeSafetyGroup === "alerts"
            ? "Scanning chemical warning fragments, EU cut-off flags, and PubChem GHS safety labels."
            : activeSafetyGroup === "ecotox"
            ? "Checking multi-species wildlife toxicity: EPA ECOTOX (fish, daphnia, algae, birds, worms), ApisTox honeybees, and EFSA food safety."
            : activeSafetyGroup === "comptox"
            ? "Live US EPA CompTox / CTX data: ToxCast/Tox21 bioactivity assays, ToxValDB safety thresholds, cancer/genetox calls, regulatory lists (PFAS/EDSP/FIFRA/TSCA), and OPERA fate predictions."
            : activeSafetyGroup === "admet"
            ? "Checking deep-learning models that predict liver toxicity, DNA mutagenicity, heart rhythm (hERG), and cell responses."
            : "Comparing real published laboratory dossiers (IUCLID 6) side-by-side with official OECD QSAR regulatory rules."}
        </div>
      )}

      {/* Group 1: Structural Alerts, EU Cut-Offs & PubChem GHS */}
      {activeSafetyGroup === "alerts" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Structural Alerts & Remediation */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Structural Alerts &amp; Liability Remediation
                </h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                  profile.alerts.length === 0
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : profile.alerts.some((a) => a.severity === "high")
                    ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                    : "bg-amber-500/20 border-amber-500/45 text-amber-200"
                }`}
              >
                {profile.alerts.length === 0 ? "0 Alerts" : `${profile.alerts.length} Flagged`}
              </span>
            </div>

            {profile.alerts.length === 0 ? (
              <div className="bg-emerald-500/8 border border-emerald-500/30 rounded-lg p-3 flex items-center gap-2 text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Clean across active PAINS, Brenk, ICH M7, Reactive/DILI, and Agrochemical Ecotox SMARTS suites.
                  {!strictAlerts && " Toggle +Strict on the structure rail to include NIH & ChEMBL filters."}
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-400">
                  Click any alert below to highlight offending atoms in the 2D structure rail.
                </div>
                {profile.alerts.map((al, i) => {
                  const sev = al.severity || "medium";
                  const focused = selectedAlertIdx === i;
                  const cls =
                    sev === "high"
                      ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                      : sev === "info"
                      ? "bg-violet-500/12 border-violet-500/40 text-violet-200"
                      : "bg-amber-500/12 border-amber-500/40 text-amber-200";
                  return (
                    <div
                      key={`${al.catalog}-${al.description}-${i}`}
                      onClick={() => onFocusAlert(focused ? null : i)}
                      className={`cursor-pointer rounded-lg border px-3 py-2 space-y-1 transition ${cls} ${
                        focused ? "ring-1 ring-white/50" : "hover:brightness-110"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-bold uppercase text-[9.5px] px-1.5 py-0.5 rounded bg-slate-950/60">
                            {sev}
                          </span>
                          <span className="truncate font-medium">
                            <strong>{al.catalog}:</strong> {al.description}
                          </span>
                        </div>
                        {!IS_STANDALONE && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const remText = al.remediation ? ` — ${al.remediation}` : "";
                              onOpenInLeadLab(
                                profile.canonical_smiles,
                                profile.name,
                                `Eliminate or mitigate ${al.catalog} alert (${al.description})${remText} while preserving core potency and permeability.`,
                                `Alert: ${al.catalog}`
                              );
                            }}
                            className="shrink-0 text-[10px] px-2 py-0.5 rounded bg-slate-950/75 hover:bg-slate-900 border border-slate-700 text-emerald-300 font-semibold"
                          >
                            Design Around &rarr;
                          </button>
                        )}
                      </div>
                      {al.remediation && (
                        <div className="text-[10.5px] text-slate-300/90 pl-5">
                          Remediation: {al.remediation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* EU 1107/2009 Cut-Offs, Tox21 Endocrine & PubChem GHS */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  EU 1107/2009 Cut-Offs, Endocrine (Tox21) &amp; PubChem GHS
                </h3>
                {!IS_STANDALONE &&
                  profile.agro &&
                  ((profile.agro.cutoff_flags?.length ?? 0) > 0 ||
                    profile.agro.endocrine_risk_level === "High") && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInLeadLab(
                          profile.canonical_smiles,
                          profile.name,
                          `Design analogs clearing EU 1107/2009 cut-off flags (${
                            (profile.agro?.cutoff_flags ?? []).join("; ") || "Endocrine/PBT risk"
                          }) while keeping agrochemical efficacy and plant uptake.`,
                          "EU Cut-Off / Endocrine Liability"
                        )
                      }
                      className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                    >
                      Design around Cut-Off &rarr;
                    </button>
                  )}
              </div>
              {ghsData?.source_url && (
                <a
                  href={ghsData.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                >
                  <span>PubChem CID {ghsData.cid}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-300">
                  EU 1107/2009 Hazard Cut-Off Screen &amp; Tox21 Endocrine
                </span>
                <span className="text-[10px] text-slate-400">
                  Endocrine: <strong className="text-slate-200">{profile.agro?.endocrine_risk_level || "Unknown"}</strong>
                  {profile.agro?.endocrine_flags?.length ? ` (${profile.agro.endocrine_flags.join(", ")})` : ""}
                </span>
              </div>
              {profile.agro?.cutoff_flags && profile.agro.cutoff_flags.length > 0 ? (
                <div className="space-y-1.5">
                  {profile.agro.cutoff_flags.map((cf, idx) => (
                    <div
                      key={`${cf.criterion}-${idx}`}
                      className={`rounded border px-2.5 py-1.5 text-[10.5px] flex items-start justify-between gap-2 ${
                        cf.severity === "high"
                          ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                          : "bg-amber-500/12 border-amber-500/40 text-amber-200"
                      }`}
                    >
                      <div>
                        <span className="font-bold">{cf.criterion}:</span>{" "}
                        <span className="text-slate-200">{cf.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-emerald-300">
                  No PBT, vPvB, CMR, or Tox21 Endocrine Cut-Off flags triggered.
                </div>
              )}
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-300">
                PubChem GHS Classification
              </div>
              {ghsLoading && !ghsData ? (
                <div className="text-[11px] text-slate-400">Checking PubChem GHS classification...</div>
              ) : ghsData?.found ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ghsData.signal_word && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                          ghsData.signal_word === "Danger"
                            ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                            : "bg-amber-500/20 border-amber-500/50 text-amber-200"
                        }`}
                      >
                        Signal: {ghsData.signal_word}
                      </span>
                    )}
                    {ghsData.pictograms.map((pic) => (
                      <span
                        key={pic}
                        className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-200"
                      >
                        {pic}
                      </span>
                    ))}
                  </div>
                  {ghsData.h_statements.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {ghsData.h_statements.slice(0, 12).map((st) => (
                        <span
                          key={st.code}
                          title={`${st.code} (${st.category}): ${st.text}`}
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] cursor-help ${
                            st.severity === "high"
                              ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                              : st.severity === "medium"
                              ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                              : "bg-slate-950 border-slate-700 text-slate-300"
                          }`}
                        >
                          {st.code}
                        </span>
                      ))}
                      {ghsData.h_statements.length > 12 && (
                        <span
                          title={ghsData.h_statements
                            .slice(12)
                            .map((s) => `${s.code}: ${s.text}`)
                            .join("\n")}
                          className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-400 cursor-help"
                        >
                          +{ghsData.h_statements.length - 12} more
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  {ghsData?.error
                    ? `GHS lookup unavailable (${ghsData.error})`
                    : "Not listed in PubChem GHS (novel structure — screened via RDKit SMARTS & ADMET-AI Tox21)."}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Group 2: Ecotox & Wildlife (ApisTox, EFSA OpenFoodTox & US EPA ECOTOX) */}
      {activeSafetyGroup === "ecotox" && (
        <div className="space-y-4">
          <div className="bg-[#0f1523] border border-slate-800/80 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Pollinator (ApisTox), EFSA OpenFoodTox &amp; US EPA ECOTOX Read-Across
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hazardDsLoading && !hazardDs && (
                <span className="text-[11px] text-slate-400">Scanning local hazard databases...</span>
              )}
              {hazardDs && (
                <button
                  type="button"
                  onClick={() => setShowHazardAnalogs((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-300"
                >
                  {showHazardAnalogs ? (
                    <>
                      Hide Analogs <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      Show Analogs <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </button>
              )}
              {hazardDs && !IS_STANDALONE && (!hazardDs.bee_toxicity.dataset_synced || !hazardDs.epa_ecotox?.dataset_synced) && (
                <span className="text-[11px] text-amber-300">
                  Local hazard database(s) pending sync — click Sync in{" "}
                  <a href="#/settings?tab=data" className="underline text-cyan-300 hover:text-cyan-200">
                    Settings
                  </a>
                  .
                </span>
              )}
            </div>
          </div>

          {hazardDs && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* ApisTox Honeybee Column */}
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200 uppercase text-[10.5px] tracking-wider">
                      Honeybee (Apis mellifera) · ApisTox
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                          hazardDs.bee_toxicity.risk_level === "High"
                            ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                            : hazardDs.bee_toxicity.risk_level === "Moderate"
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : hazardDs.bee_toxicity.risk_level === "Low"
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-slate-800 border-slate-700 text-slate-400"
                        }`}
                      >
                        {hazardDs.bee_toxicity.exact_match
                          ? `Exp: ${hazardDs.bee_toxicity.risk_level}`
                          : `Risk: ${hazardDs.bee_toxicity.risk_level}`}
                      </span>
                      {hazardDs.bee_toxicity.ml_toxic_prob != null && (
                        <span
                          title={
                            hazardDs.bee_toxicity.ml_cv_roc_auc != null
                              ? `Morgan LR+RF Ensemble (CV ROC-AUC ${hazardDs.bee_toxicity.ml_cv_roc_auc.toFixed(3)})`
                              : "Morgan LR+RF Ensemble"
                          }
                          className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-cyan-200 cursor-help"
                        >
                          ML {Math.round(hazardDs.bee_toxicity.ml_toxic_prob * 100)}%
                        </span>
                      )}
                    </div>
                  </div>

                  {hazardDs.bee_toxicity.exact_match && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-2 text-[11px] space-y-0.5">
                      <div className="font-semibold text-slate-100">
                        Exact Record: {hazardDs.bee_toxicity.exact_match.name}{" "}
                        {hazardDs.bee_toxicity.exact_match.cas ? `(${hazardDs.bee_toxicity.exact_match.cas})` : ""}
                      </div>
                      <div className="text-[10.5px] text-slate-300">
                        {hazardDs.bee_toxicity.exact_match.ppdb_label} ·{" "}
                        {hazardDs.bee_toxicity.exact_match.toxicity_type || "Acute"} ·{" "}
                        {hazardDs.bee_toxicity.exact_match.agro_class}
                      </div>
                    </div>
                  )}

                  {hazardDs.bee_toxicity.neighbors.length > 0 ? (
                    showHazardAnalogs ? (
                      <div className="space-y-1">
                        <div className="text-[10px] text-slate-400 font-medium">
                          Nearest ApisTox Analogs ({hazardDs.bee_toxicity.dataset_count.toLocaleString()} indexed):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {hazardDs.bee_toxicity.neighbors.map((nb) => (
                            <button
                              key={`${nb.name}-${nb.canonical_smiles}`}
                              type="button"
                              onClick={() => onRunProfile(nb.canonical_smiles, nb.name, false)}
                              title={`${nb.ppdb_label} (${nb.toxicity_type || "Acute"} · ${nb.agro_class})`}
                              className={`px-2 py-1 rounded border text-[10px] text-left transition hover:brightness-110 ${
                                nb.epa_toxic || nb.ppdb_level === 2
                                  ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                  : nb.ppdb_level === 1
                                  ? "bg-amber-500/12 border-amber-500/40 text-amber-200"
                                  : "bg-slate-950/70 border-slate-800 text-slate-300"
                              }`}
                            >
                              <span className="font-semibold">{nb.name}</span>{" "}
                              <span className="font-mono opacity-80">{(nb.tanimoto * 100).toFixed(0)}%</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-500">
                        {hazardDs.bee_toxicity.neighbors.length} ApisTox analog(s) collapsed.
                      </div>
                    )
                  ) : (
                    <div className="text-[10.5px] text-slate-400">
                      {hazardDs.bee_toxicity.dataset_synced
                        ? "No ApisTox analogs >= 0.25 Tanimoto similarity."
                        : "Sync ApisTox in Settings for experimental bee toxicity read-across & ML."}
                    </div>
                  )}
                </div>

                {/* EFSA OpenFoodTox & EU Regulatory Column */}
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-cyan-200 uppercase text-[10.5px] tracking-wider">
                      EFSA OpenFoodTox &amp; EU Regulatory Watchlist
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {hazardDs.efsa_regulatory.dataset_count.toLocaleString()} indexed
                    </span>
                  </div>

                  {hazardDs.efsa_regulatory.banned_or_flagged_proximity && (
                    <div className="bg-rose-500/15 border border-rose-500/45 rounded px-2.5 py-2 text-[11px] text-rose-200 font-medium">
                      {hazardDs.efsa_regulatory.proximity_summary}
                    </div>
                  )}

                  {hazardDs.efsa_regulatory.exact_match && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded p-2.5 text-[10.5px] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-semibold text-slate-100">
                          {hazardDs.efsa_regulatory.exact_match.substance_name}
                        </span>
                        {hazardDs.efsa_regulatory.exact_match.genotoxicity && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] text-slate-200">
                            Genotox: {hazardDs.efsa_regulatory.exact_match.genotoxicity}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] text-slate-300">
                        {hazardDs.efsa_regulatory.exact_match.adi_text && (
                          <div>ADI: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.adi_text}</strong></div>
                        )}
                        {hazardDs.efsa_regulatory.exact_match.arfd_text && (
                          <div>ARfD: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.arfd_text}</strong></div>
                        )}
                        {hazardDs.efsa_regulatory.exact_match.aoel_text && (
                          <div>AOEL: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.aoel_text}</strong></div>
                        )}
                        {hazardDs.efsa_regulatory.exact_match.human_noael_text && (
                          <div className="col-span-2 truncate" title={hazardDs.efsa_regulatory.exact_match.human_noael_text}>
                            Human: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.human_noael_text}</strong>
                          </div>
                        )}
                        {hazardDs.efsa_regulatory.exact_match.ecotox_water_text && (
                          <div className="col-span-2 truncate" title={hazardDs.efsa_regulatory.exact_match.ecotox_water_text}>
                            Water: <strong className="text-cyan-200">{hazardDs.efsa_regulatory.exact_match.ecotox_water_text}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {showHazardAnalogs && hazardDs.efsa_regulatory.neighbors.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-400 font-medium">
                        Nearest EFSA / EU Regulatory Neighbors:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {hazardDs.efsa_regulatory.neighbors.map((en) => {
                          const isBan = /non-approved|banned|substitution|pop/i.test(en.regulatory_status || "");
                          return (
                            <button
                              key={`${en.substance_name}-${en.canonical_smiles}`}
                              type="button"
                              onClick={() => onRunProfile(en.canonical_smiles, en.substance_name, false)}
                              title={[
                                en.regulatory_status,
                                en.regulatory_reason,
                                en.genotoxicity ? `Genotox: ${en.genotoxicity}` : "",
                                en.adi_text ? `ADI: ${en.adi_text}` : "",
                                en.ecotox_water_text ? `Water: ${en.ecotox_water_text}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                              className={`px-2 py-1 rounded border text-[10px] transition hover:brightness-110 ${
                                isBan
                                  ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                  : "bg-slate-950/70 border-slate-800 text-slate-300"
                              }`}
                            >
                              <span className="font-semibold">{en.substance_name}</span>{" "}
                              <span className="font-mono opacity-80">{(en.tanimoto * 100).toFixed(0)}%</span>
                              {isBan && <span className="ml-1 text-[9px] uppercase font-bold">({en.regulatory_status.split(" ")[0]})</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* US EPA ECOTOX Multi-Taxa & CompTox/GenRA */}
              {hazardDs.epa_ecotox && (
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-emerald-300 uppercase text-[10.5px] tracking-wider">
                        US EPA ECOTOX Multi-Taxa (Fish · Daphnia · Algae · Birds · Earthworms)
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {hazardDs.epa_ecotox.total_chemicals.toLocaleString()} chemicals ·{" "}
                        {hazardDs.epa_ecotox.structure_linked_count.toLocaleString()} SMILES-linked
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hazardDs.epa_ecotox.dtxsid && hazardDs.epa_ecotox.comptox_url && (
                        <a
                          href={hazardDs.epa_ecotox.comptox_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 text-[10px] font-semibold"
                        >
                          <span>CompTox ({hazardDs.epa_ecotox.dtxsid})</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {hazardDs.epa_ecotox.genra_url && (
                        <a
                          href={hazardDs.epa_ecotox.genra_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/40 text-violet-200 hover:bg-violet-500/25 text-[10px] font-semibold"
                        >
                          <span>EPA GenRA</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                          hazardDs.epa_ecotox.aquatic_risk_level.includes("High")
                            ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                            : hazardDs.epa_ecotox.aquatic_risk_level.includes("Moderate")
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : hazardDs.epa_ecotox.aquatic_risk_level.includes("Low")
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-slate-800 border-slate-700 text-slate-400"
                        }`}
                      >
                        Aquatic: {hazardDs.epa_ecotox.aquatic_risk_level}
                      </span>
                    </div>
                  </div>

                  {!hazardDs.epa_ecotox.dataset_synced ? (
                    <div className="text-[10.5px] text-slate-400">
                      {IS_STANDALONE ? (
                        <>EPA ECOTOX archive is available in the self-hosted desktop edition.</>
                      ) : (
                        <>
                          EPA ECOTOX archive not synced yet — click <strong>Sync EPA ECOTOX</strong> in{" "}
                          <a href="#/settings?tab=data" className="underline text-cyan-300 hover:text-cyan-200">
                            Settings
                          </a>{" "}
                          to ingest quarterly multi-taxa ecotoxicity &amp; DTXSID mappings into <code>mollab.db</code>.
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      {hazardDs.epa_ecotox.exact_match && (
                        <div className="bg-slate-950/70 border border-slate-800 rounded p-2.5 space-y-1.5 text-[10.5px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-100">
                              Exact Match: {hazardDs.epa_ecotox.exact_match.chemical_name}
                              {hazardDs.epa_ecotox.exact_match.cas ? ` (${hazardDs.epa_ecotox.exact_match.cas})` : ""}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {hazardDs.epa_ecotox.exact_match.study_count.toLocaleString()} ECOTOX test records
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[10px]">
                            <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-slate-400">Fish (Acute)</div>
                              <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.fish_summary || "No numeric endpoint"}>
                                {hazardDs.epa_ecotox.exact_match.fish_summary || "—"}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-slate-400">Invert / Daphnia</div>
                              <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.invert_summary || "No numeric endpoint"}>
                                {hazardDs.epa_ecotox.exact_match.invert_summary || "—"}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-slate-400">Algae / Aquatic Plant</div>
                              <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.algae_summary || "No numeric endpoint"}>
                                {hazardDs.epa_ecotox.exact_match.algae_summary || "—"}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-slate-400">Avian / Bird</div>
                              <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.bird_summary || "No numeric endpoint"}>
                                {hazardDs.epa_ecotox.exact_match.bird_summary || "—"}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-slate-400">Earthworm / Soil</div>
                              <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.worm_summary || "No numeric endpoint"}>
                                {hazardDs.epa_ecotox.exact_match.worm_summary || "—"}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {showHazardAnalogs && hazardDs.epa_ecotox.neighbors.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-medium">
                            Nearest EPA ECOTOX Structural Analogs:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {hazardDs.epa_ecotox.neighbors.map((nb) => {
                              const isHigh = nb.aquatic_hazard_level === "High";
                              const isMod = nb.aquatic_hazard_level === "Moderate";
                              return (
                                <button
                                  key={`${nb.cas}-${nb.canonical_smiles}`}
                                  type="button"
                                  onClick={() => onRunProfile(nb.canonical_smiles, nb.chemical_name, false)}
                                  title={[
                                    nb.dtxsid ? `DTXSID: ${nb.dtxsid}` : "",
                                    nb.min_aquatic_mg_l != null ? `Min Aquatic: ${nb.min_aquatic_mg_l} mg/L (${nb.aquatic_hazard_level})` : "",
                                    nb.fish_summary ? `Fish: ${nb.fish_summary}` : "",
                                    nb.invert_summary ? `Invert: ${nb.invert_summary}` : "",
                                    nb.algae_summary ? `Algae: ${nb.algae_summary}` : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                  className={`px-2 py-1 rounded border text-[10px] transition hover:brightness-110 ${
                                    isHigh
                                      ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                      : isMod
                                      ? "bg-amber-500/12 border-amber-500/40 text-amber-200"
                                      : "bg-slate-950/70 border-slate-800 text-slate-300"
                                  }`}
                                >
                                  <span className="font-semibold">{nb.chemical_name}</span>{" "}
                                  <span className="font-mono opacity-80">{(nb.tanimoto * 100).toFixed(0)}%</span>
                                  {nb.min_aquatic_mg_l != null && (
                                    <span className="ml-1 font-mono text-[9px] opacity-90">
                                      (Aq {nb.min_aquatic_mg_l <= 0.01 ? nb.min_aquatic_mg_l.toExponential(1) : nb.min_aquatic_mg_l.toFixed(2)} mg/L)
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      )}

      {/* Group 3: Dedicated First-Class EPA CompTox / CTX API Panel */}
      {activeSafetyGroup === "comptox" && (
        <div className="space-y-4">
          <EpaCtxPanel
            profile={profile}
            audience={audience}
            knownDtxsid={hazardDs?.epa_ecotox?.dtxsid}
            ctxData={ctxData}
            ctxLoading={ctxLoading}
            ctxErr={ctxErr}
            ctxElapsed={ctxElapsed}
            onRunCtx={onRunEpaCtx}
          />
        </div>
      )}

      {/* Group 2: ADMET-AI Deep Learning Predictions (44 Endpoints) + GPU Bio-Models */}
      {activeSafetyGroup === "admet" && (
        <div className="space-y-4">
          {profile.admet && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                ADMET-AI Deep Learning Predictions ({profile.admet.endpoints.length} Endpoints)
              </h3>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] text-emerald-200 font-semibold">
                {profile.admet.device}
                {profile.admet.cached
                  ? " · Cached"
                  : profile.admet.runtime_ms != null
                  ? ` · ${(profile.admet.runtime_ms / 1000).toFixed(2)}s`
                  : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAdmetFilter((f) => (f === "all" ? "flagged" : "all"))}
                className={`px-2.5 py-1 rounded-lg border font-medium ${
                  admetFilter === "flagged"
                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                {admetFilter === "flagged" ? "Showing Flagged Only" : "Show Flagged Only"}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => onRunProfile(profile.canonical_smiles, profile.name, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                Re-run GPU
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {ADMET_CATS.map((cat) => {
              const termKey = ADMET_CAT_TERM[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAdmetCat(cat)}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                    admetCat === cat
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {termKey ? <InfoTooltip term={termKey}>{cat}</InfoTooltip> : cat}
                </button>
              );
            })}
          </div>

          {profile.admet.error ? (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-3">
              {profile.admet.error}
            </div>
          ) : (
            <div className="space-y-3.5">
              <AdmetScorecard profile={profile} />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {filteredEndpoints.map((ep) => (
                  <div
                    key={ep.key}
                    className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <InfoTooltip
                        title={ep.label}
                        summary={ep.description}
                        why={`Category: ${ep.category}. Status '${ep.status}' indicates relative ADMET desirability.`}
                      >
                        <span className="font-medium text-slate-200 leading-tight">{ep.label}</span>
                      </InfoTooltip>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                          STATUS_BADGE[ep.status] ?? STATUS_BADGE.info
                        }`}
                      >
                        {ep.status}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-xs tabular-nums">
                      <span className="font-mono font-bold text-slate-100">
                        {ep.value.toFixed(ep.units === "prob" ? 3 : 2)}
                        <span className="text-[10px] font-normal text-slate-500 ml-1">{ep.units}</span>
                      </span>
                      {ep.drugbank_percentile != null && (
                        <InfoTooltip term="drugbank_percentile">
                          <span className="text-[10px] text-cyan-300">
                            DrugBank p{ep.drugbank_percentile.toFixed(0)}
                          </span>
                        </InfoTooltip>
                      )}
                    </div>
                    {ep.drugbank_percentile != null && (
                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-cyan-500/80"
                          style={{ width: `${Math.min(100, Math.max(0, ep.drugbank_percentile))}%` }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
            </div>
          )}

          {/* GPU Deep Bio-Models (TxGemma & CellGemma) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
          {/* TxGemma Consensus ADMET */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100">TxGemma Consensus ADMET</h3>
                  {gpuStatus && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                        gpuStatus.engines.find((e) => e.id === "txgemma")?.ready
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {gpuStatus.engines.find((e) => e.id === "txgemma")?.ready
                        ? "Local GPU Ready"
                        : "Local Weights Not Cached"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Cross-checks ADMET-AI GNN predictions against Therapeutics Data Commons (TDC) binary tasks
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {gpuStatus?.loaded_hf_model_id && !IS_STANDALONE && (
                  <button
                    type="button"
                    onClick={onUnloadGpuModels}
                    title={`Release ${gpuStatus.loaded_hf_model_id} from GPU VRAM`}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-300 font-medium"
                  >
                    Free VRAM
                  </button>
                )}
                <button
                  type="button"
                  disabled={txLoading}
                  onClick={() => onRunTxConsensus(Boolean(txData))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                >
                  <Activity className="w-3.5 h-3.5" />
                  {txLoading
                    ? `Evaluating... (${formatElapsed(txElapsed)})`
                    : txData
                    ? "Refresh Consensus"
                    : "Run TxGemma Check"}
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={txAllowLlm}
                onChange={(e) => setTxAllowLlm(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>
                Allow Gemini 4 Carbon TDC Second Opinion when local TxGemma weights are not installed (clearly labeled)
              </span>
            </label>

            {txErr && (
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {txErr}
              </div>
            )}

            {txData && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
                  <span className="text-slate-300">
                    Engine: <strong className="text-cyan-200">{txData.engine_used}</strong>
                  </span>
                  {txData.agreement_pct != null && (
                    <span className="font-bold text-emerald-300">
                      Consensus Agreement: {txData.agreement_pct}%
                    </span>
                  )}
                </div>

                {!txData.local_txgemma_ready && (
                  <div className="text-[10.5px] bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400 font-mono">
                    Setup local GPU TxGemma: <span className="text-slate-200">{txData.setup_command}</span>
                  </div>
                )}

                {txData.warnings && txData.warnings.length > 0 && (
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                    {txData.warnings.join(" ")}
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-2.5 py-2">TDC Task</th>
                        <th className="px-2.5 py-2">ADMET-AI</th>
                        <th className="px-2.5 py-2">2nd Opinion</th>
                        <th className="px-2.5 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 tabular-nums">
                      {txData.comparisons.map((c) => (
                        <tr key={c.key} title={c.rationale} className="hover:bg-slate-900/50">
                          <td className="px-2.5 py-2">
                            <div className="font-medium text-slate-100">{c.label}</div>
                            <div className="text-[10px] text-slate-500">{c.rationale}</div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-slate-200">
                            {c.admet_ai_prob != null ? c.admet_ai_prob.toFixed(2) : "—"}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-cyan-200">
                            {c.secondary_prob != null ? `${c.secondary_prob.toFixed(2)} (${c.secondary_label})` : "—"}
                          </td>
                          <td className="px-2.5 py-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                c.agreement === "Agree"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : c.agreement === "Discordant"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {c.agreement}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* CellGemma Cellular Perturbation */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">CellGemma Cellular Perturbation</h3>
                  {gpuStatus && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                        gpuStatus.engines.find((e) => e.id === "cellgemma")?.ready
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {gpuStatus.engines.find((e) => e.id === "cellgemma")?.ready
                        ? "Local GPU Ready"
                        : "Local Weights Not Cached"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Predicts cell-line transcriptional stress pathways (Nrf2, UPR, p53, mitochondrial, AhR) &amp; marker genes
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {gpuStatus?.loaded_hf_model_id && !IS_STANDALONE && (
                  <button
                    type="button"
                    onClick={onUnloadGpuModels}
                    title={`Release ${gpuStatus.loaded_hf_model_id} from GPU VRAM`}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-300 font-medium"
                  >
                    Free VRAM
                  </button>
                )}
                <button
                  type="button"
                  disabled={cellLoading}
                  onClick={() => onRunCellGemma(Boolean(cellData))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {cellLoading ? `Simulating... (${formatElapsed(cellElapsed)})` : "Predict Response"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <select
                value={cellLine}
                onChange={(e) => setCellLine(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              >
                {["HepG2", "A549", "MCF7", "Primary Hepatocytes", "iPSC Cardiomyocytes"].map((cl) => (
                  <option key={cl} value={cl}>
                    {cl}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-slate-300">
                <span>Dose (µM):</span>
                <input
                  type="number"
                  min={0.1}
                  max={500}
                  step="any"
                  value={cellDose}
                  onChange={(e) => setCellDose(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cellAllowLlm}
                  onChange={(e) => setCellAllowLlm(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Gemini 4 Carbon Estimate if local weights absent</span>
              </label>
            </div>

            {cellErr && (
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {cellErr}
              </div>
            )}

            {cellData && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
                  <span className="text-slate-300">
                    Engine: <strong className="text-cyan-200">{cellData.engine_used}</strong>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      cellData.cytotoxicity_risk === "Low"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : cellData.cytotoxicity_risk === "Elevated"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-amber-500/20 text-amber-200"
                    }`}
                  >
                    Cytotoxicity: {cellData.cytotoxicity_risk}
                  </span>
                </div>

                {!cellData.local_cellgemma_ready && cellData.setup_command && (
                  <div className="text-[10.5px] bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400 font-mono">
                    Setup local GPU CellGemma: <span className="text-slate-200">{cellData.setup_command}</span>
                  </div>
                )}

                {cellData.warnings && cellData.warnings.length > 0 && (
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                    {cellData.warnings.join(" ")}
                  </div>
                )}

                <AgentMarkdown content={cellData.summary} compact />

                {cellData.pathways.length > 0 && (
                  <div className="space-y-1.5">
                    {cellData.pathways.map((pw, idx) => (
                      <div
                        key={idx}
                        className="bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate">{pw.pathway}</div>
                          <div className="text-[10px] text-slate-400 truncate">{pw.mechanism}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px] shrink-0">
                          {pw.direction} ({pw.score > 0 ? `+${pw.score}` : pw.score})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {(cellData.upregulated_genes.length > 0 || cellData.downregulated_genes.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {cellData.upregulated_genes.map((g) => (
                      <span
                        key={`up-${g}`}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono"
                      >
                        ↑ {g}
                      </span>
                    ))}
                    {cellData.downregulated_genes.map((g) => (
                      <span
                        key={`dn-${g}`}
                        className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-300 font-mono"
                      >
                        ↓ {g}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Group 3: Regulatory Evidence (IUCLID Experimental Evidence + OECD QSAR Toolbox 4.9) */}
      {activeSafetyGroup === "evidence" && (
        <div className="space-y-4">
          <ExperimentalEvidencePanel
            smiles={profile.canonical_smiles}
            name={profile.name}
          />
          <OecdToolboxPanel
            smiles={profile.canonical_smiles}
            name={profile.name}
            onOpenProfiler={(s, n) => onRunProfile(s, n, false)}
          />
        </div>
      )}
    </div>
  );
};
