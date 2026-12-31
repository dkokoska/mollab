import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { IS_STANDALONE } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { CompoundProfileResponse, EpaCtxProfileResponse } from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import type { ProfilerAudienceMode } from "./shared";

interface EpaCtxPanelProps {
  profile: CompoundProfileResponse;
  audience?: ProfilerAudienceMode;
  knownDtxsid?: string | null;
  ctxData: EpaCtxProfileResponse | null;
  ctxLoading: boolean;
  ctxErr: string | null;
  ctxElapsed: number;
  onRunCtx: (force?: boolean) => void;
}

const SIGNAL_BADGE: Record<string, string> = {
  "High Concern": "bg-rose-500/20 border-rose-500/45 text-rose-200",
  Watch: "bg-amber-500/20 border-amber-500/45 text-amber-200",
  Baseline: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
  "Not Listed": "bg-slate-800 border-slate-700 text-slate-300",
  "Not Configured": "bg-slate-800 border-slate-700 text-amber-200",
  Unavailable: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

export const EpaCtxPanel: React.FC<EpaCtxPanelProps> = ({
  profile,
  audience = "dual",
  knownDtxsid,
  ctxData,
  ctxLoading,
  ctxErr,
  ctxElapsed,
  onRunCtx,
}) => {
  const [showAssays, setShowAssays] = useState(false);
  const [showLists, setShowLists] = useState(false);
  const [showOpera, setShowOpera] = useState(false);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  const flagChips: { label: string; active: boolean; warn?: boolean }[] = ctxData?.found
    ? [
        { label: "PFAS", active: ctxData.pfas_list_flag, warn: true },
        { label: "EDSP", active: ctxData.edsp_list_flag, warn: true },
        { label: "FIFRA", active: ctxData.fifra_list_flag },
        { label: "TSCA", active: ctxData.tsca_list_flag },
      ]
    : [];

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-semibold text-cyan-300 uppercase text-[10.5px] tracking-wider">
            EPA CompTox / CTX API (ToxCast · ToxValDB · Cancer/Genetox · Lists · OPERA)
          </span>
          {ctxData?.cached && (
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9.5px] text-slate-300">
              Cached 30d
            </span>
          )}
          {ctxData?.overall_signal && (
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                SIGNAL_BADGE[ctxData.overall_signal] ?? "bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              {ctxData.overall_signal}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ctxData?.found && ctxData.comptox_url && (
            <a
              href={ctxData.comptox_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 text-[10px] font-semibold whitespace-nowrap"
            >
              <span>{ctxData.dtxsid}</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
          )}
          {ctxData?.found && ctxData.genra_url && (
            <a
              href={ctxData.genra_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/40 text-violet-200 hover:bg-violet-500/25 text-[10px] font-semibold whitespace-nowrap"
            >
              <span>GenRA</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
          )}
          {ctxData?.found && (
            <SaveToNotebookButton
              entryKey={`epa-ctx-${profile.canonical_smiles}-${ctxData.dtxsid || "na"}`}
              buildPayload={() => ({
                entry_type: "note",
                title: `EPA CompTox / CTX — ${profile.name} (${ctxData.dtxsid || "unlisted"})`,
                smiles: profile.canonical_smiles,
                content: [
                  `## EPA CompTox / CTX Regulatory Profile — ${profile.name}`,
                  `- **DTXSID:** ${ctxData.dtxsid || "—"} · **CASRN:** ${ctxData.casrn || "—"} · **Signal:** ${ctxData.overall_signal}`,
                  `- **ToxCast MC:** ${ctxData.active_mc ?? "—"}/${ctxData.total_mc ?? "—"} (${ctxData.hit_rate_pct ?? "—"}%) · **Cytotox Median:** ${ctxData.cytotox_median_um != null ? `${ctxData.cytotox_median_um} µM` : "—"}`,
                  `- **ToxValDB:** ${ctxData.toxval_total_records.toLocaleString()} records · **ToxRefDB:** ${ctxData.toxref_study_count} studies`,
                  `- **Lists:** ${ctxData.regulatory_lists_total} total (PFAS=${ctxData.pfas_list_flag}, EDSP=${ctxData.edsp_list_flag}, FIFRA=${ctxData.fifra_list_flag}, TSCA=${ctxData.tsca_list_flag})`,
                  ctxData.endocrine_flags.length > 0 ? `- **Endocrine Flags:** ${ctxData.endocrine_flags.join(", ")}` : "",
                  ctxData.cancer_calls.length > 0 ? `- **Cancer Call:** ${ctxData.cancer_calls[0].cancer_call}` : "",
                  ctxData.genetox?.genetox_call ? `- **Genetox:** ${ctxData.genetox.genetox_call} (Ames: ${ctxData.genetox.ames || "—"})` : "",
                  "",
                  ctxData.plain_summary,
                ]
                  .filter(Boolean)
                  .join("\n"),
              })}
            />
          )}
          <button
            type="button"
            disabled={ctxLoading || IS_STANDALONE}
            onClick={() => onRunCtx(Boolean(ctxData))}
            title={
              IS_STANDALONE
                ? "Requires local MolLab server with CTX_API_KEY"
                : ctxData
                ? "Refresh EPA CompTox data from comptox.epa.gov/ctx-api"
                : "Query live EPA CompTox / CTX API (cached 30 days in SQLite)"
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-100 text-[10.5px] font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 shrink-0 ${ctxLoading ? "animate-spin" : ""}`} />
            {ctxLoading
              ? `Querying EPA (${formatElapsed(ctxElapsed)})...`
              : ctxData
              ? "Refresh"
              : "Fetch EPA CompTox"}
          </button>
        </div>
      </div>

      {ctxErr && (
        <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {ctxErr}
          </span>
          <button
            type="button"
            onClick={() => onRunCtx(true)}
            className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-100 text-[10px] font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {!ctxData && !ctxLoading && !ctxErr && (
        <div className="text-[11px] text-slate-400">
          {IS_STANDALONE ? (
            <>Live EPA CompTox / CTX API enrichment requires the self-hosted MolLab server with <code>CTX_API_KEY</code>.</>
          ) : (
            <>
              Click <strong>Fetch EPA CompTox</strong> to pull live ToxCast/Tox21 bioactivity, ToxValDB PODs, cancer &amp; genetox calls, PFAS/FIFRA/TSCA regulatory lists, and OPERA fate predictions
              {knownDtxsid ? (
                <> for <code className="text-cyan-300">{knownDtxsid}</code></>
              ) : null}
              . Results are cached locally in SQLite for 30 days and auto-restore on revisit.
            </>
          )}
        </div>
      )}

      {ctxData && !ctxData.found && (
        <div className="p-2.5 rounded bg-slate-950/70 border border-slate-800 space-y-1 text-[11px] text-slate-300">
          <div>{showPlain ? ctxData.plain_summary : ctxData.chemist_detail}</div>
          {ctxData.error && <div className="text-[10.5px] text-amber-300">{ctxData.error}</div>}
        </div>
      )}

      {ctxData && ctxData.found && (
        <div className="space-y-2.5">
          {/* Narrative & List Flags */}
          <div className="bg-slate-950/70 border border-slate-800 rounded p-2.5 space-y-2">
            {showPlain && (
              <div className="text-[11px] text-slate-200 leading-relaxed">{ctxData.plain_summary}</div>
            )}
            {showChemist && (
              <div className="text-[10.5px] text-slate-400 font-mono leading-relaxed">
                {ctxData.chemist_detail}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {flagChips.map((fc) => (
                <span
                  key={fc.label}
                  className={`px-2 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                    fc.active
                      ? fc.warn
                        ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                        : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                      : "bg-slate-900 border-slate-800 text-slate-500"
                  }`}
                >
                  {fc.label}: {fc.active ? "Listed" : "No"}
                </span>
              ))}
              {ctxData.casrn && (
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9.5px] text-slate-300 font-mono">
                  CAS {ctxData.casrn}
                </span>
              )}
              {ctxData.functional_uses.length > 0 && (
                <span className="text-[10px] text-slate-400">
                  Uses: <span className="text-slate-200">{ctxData.functional_uses.slice(0, 4).join(", ")}</span>
                </span>
              )}
            </div>
          </div>

          {/* 5-Pillar Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 text-[10.5px]">
            <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1 text-slate-400 uppercase text-[9.5px] font-semibold">
                <Activity className="w-3 h-3 text-cyan-400" />
                ToxCast / Tox21
              </div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">
                {ctxData.active_mc ?? "—"} / {ctxData.total_mc ?? "—"}
                {ctxData.hit_rate_pct != null && (
                  <span className="ml-1.5 text-[11px] font-semibold text-cyan-300">
                    ({ctxData.hit_rate_pct}%)
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400">
                SC: {ctxData.active_sc ?? "—"}/{ctxData.total_sc ?? "—"} · Cytotox:{" "}
                {ctxData.cytotox_median_um != null ? `${ctxData.cytotox_median_um} µM` : "—"}
              </div>
              {ctxData.endocrine_flags.length > 0 && (
                <div className="text-[10px] text-amber-300">
                  ED: {ctxData.endocrine_flags.slice(0, 2).join(", ")}
                </div>
              )}
            </div>

            <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase text-[9.5px] font-semibold">
                ToxValDB &amp; ToxRefDB
              </div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">
                {ctxData.toxval_total_records.toLocaleString()} records
              </div>
              <div className="text-[10px] text-slate-400">
                {ctxData.toxref_study_count} guideline ToxRefDB studies
              </div>
            </div>

            <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase text-[9.5px] font-semibold">
                Cancer &amp; Genetox
              </div>
              <div className="text-[10.5px] font-semibold text-slate-100 leading-snug">
                {ctxData.cancer_calls.length > 0 ? ctxData.cancer_calls[0].cancer_call : "No cancer call listed"}
              </div>
              <div className="text-[10px] text-slate-400">
                Genetox:{" "}
                <span className="text-slate-200">{ctxData.genetox?.genetox_call || "—"}</span>
                {ctxData.genetox?.ames ? ` · Ames: ${ctxData.genetox.ames}` : ""}
                {ctxData.genetox
                  ? ` (${ctxData.genetox.reports_positive}+ / ${ctxData.genetox.reports_negative}−)`
                  : ""}
              </div>
            </div>

            <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1 text-slate-400 uppercase text-[9.5px] font-semibold">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                Lists &amp; OPERA Fate
              </div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">
                {ctxData.regulatory_lists_total} lists
              </div>
              <div className="text-[10px] text-slate-400">
                {ctxData.opera_properties.length} curated OPERA/TEST endpoints
              </div>
            </div>
          </div>

          {/* ToxValDB POD Table */}
          {ctxData.toxval_items.length > 0 && (
            <div className="overflow-x-auto rounded border border-slate-800">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead className="bg-slate-950/90 text-slate-400 uppercase text-[9.5px]">
                  <tr>
                    <th className="px-2 py-1.5">POD Type</th>
                    <th className="px-2 py-1.5">Value</th>
                    <th className="px-2 py-1.5">Species</th>
                    <th className="px-2 py-1.5">Route</th>
                    <th className="px-2 py-1.5">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950/40">
                  {ctxData.toxval_items.slice(0, 8).map((tv, idx) => (
                    <tr key={`${tv.toxval_type}-${tv.value}-${idx}`}>
                      <td className="px-2 py-1 font-semibold text-cyan-200 whitespace-nowrap">{tv.toxval_type}</td>
                      <td className="px-2 py-1 font-mono text-slate-100 whitespace-nowrap">
                        {tv.value != null ? (Math.abs(tv.value) < 0.01 ? tv.value.toExponential(2) : tv.value) : "—"}{" "}
                        <span className="text-slate-400">{tv.units}</span>
                      </td>
                      <td className="px-2 py-1 text-slate-300">{tv.species || "—"}</td>
                      <td className="px-2 py-1 text-slate-400">{tv.route || "—"}</td>
                      <td className="px-2 py-1 text-slate-400">{tv.source || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Expandable Detail Drawers */}
          <div className="flex flex-wrap gap-2">
            {ctxData.toxcast_hits.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAssays((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[10px] font-semibold text-slate-200 hover:border-cyan-500/40"
              >
                {showAssays ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                Top Active ToxCast Assays ({ctxData.toxcast_hits.length})
              </button>
            )}
            {ctxData.regulatory_lists.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLists((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[10px] font-semibold text-slate-200 hover:border-cyan-500/40"
              >
                {showLists ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                Priority Regulatory Lists ({ctxData.regulatory_lists.length}/{ctxData.regulatory_lists_total})
              </button>
            )}
            {ctxData.opera_properties.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOpera((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[10px] font-semibold text-slate-200 hover:border-cyan-500/40"
              >
                {showOpera ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                OPERA / TEST Properties ({ctxData.opera_properties.length})
              </button>
            )}
          </div>

          {showAssays && ctxData.toxcast_hits.length > 0 && (
            <div className="overflow-x-auto rounded border border-slate-800">
              <table className="w-full text-left border-collapse text-[10px]">
                <thead className="bg-slate-950/90 text-slate-400 uppercase text-[9px]">
                  <tr>
                    <th className="px-2 py-1">Assay Endpoint</th>
                    <th className="px-2 py-1">Target Family</th>
                    <th className="px-2 py-1">AC50 (µM)</th>
                    <th className="px-2 py-1">Hit Call</th>
                    <th className="px-2 py-1">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950/40">
                  {ctxData.toxcast_hits.map((a) => (
                    <tr key={a.aeid}>
                      <td className="px-2 py-1 font-mono text-slate-100">{a.assay_name}</td>
                      <td className="px-2 py-1 text-slate-300">
                        {a.target_family || "—"}
                        {a.gene_symbol ? ` (${a.gene_symbol})` : ""}
                      </td>
                      <td className="px-2 py-1 font-mono text-cyan-200 whitespace-nowrap">
                        {a.ac50_um != null ? a.ac50_um : "—"}
                      </td>
                      <td className="px-2 py-1 font-mono text-slate-300">{a.hitc ?? "—"}</td>
                      <td className="px-2 py-1 text-slate-400">{a.source || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {showLists && ctxData.regulatory_lists.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[10px]">
              {ctxData.regulatory_lists.map((l) => (
                <div key={l.list_name} className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-0.5">
                  <div className="font-semibold text-slate-200">{l.label || l.list_name}</div>
                  <div className="text-slate-400 leading-snug">{l.short_description || l.type || l.list_name}</div>
                </div>
              ))}
            </div>
          )}

          {showOpera && ctxData.opera_properties.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1.5 text-[10px]">
              {ctxData.opera_properties.map((p, idx) => (
                <div key={`${p.prop_name}-${idx}`} className="p-2 rounded bg-slate-950/70 border border-slate-800">
                  <div className="text-slate-400">{p.prop_name}</div>
                  <div className="font-mono font-semibold text-slate-100">
                    {p.value != null ? (Math.abs(p.value) < 0.001 && p.value !== 0 ? p.value.toExponential(2) : p.value) : "—"}{" "}
                    <span className="text-slate-400 font-normal">{p.units}</span>
                  </div>
                  <div className="text-[9px] text-slate-500">{p.model_name}</div>
                </div>
              ))}
            </div>
          )}

          {ctxData.warnings.length > 0 && (
            <div className="text-[10px] text-amber-300/90">
              Partial notes: {ctxData.warnings.join(" · ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
