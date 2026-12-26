import React, { useState } from "react";
import { ChevronDown, ChevronUp, ClipboardList, Code2, X } from "lucide-react";

export interface BlueprintSourceItem {
  id: string;
  label: string;
  detail?: string;
  onRemove?: () => void;
}

export interface BlueprintGateItem {
  id: string;
  label: string;
  tone?: "rose" | "amber" | "emerald" | "cyan" | "violet";
  onRemove?: () => void;
}

export interface BlueprintRankingItem {
  id: string;
  label: string;
  tone?: "emerald" | "violet" | "cyan" | "slate";
}

interface Props {
  isAgro: boolean;
  domainLabel: string;
  audience: "dual" | "plain" | "chemist";
  estimatedCandidates: number;
  topN: number;
  sources: BlueprintSourceItem[];
  gates: BlueprintGateItem[];
  ranking: BlueprintRankingItem[];
  rawParams: Record<string, string | number | boolean | null>;
}

const GATE_TONES: Record<NonNullable<BlueprintGateItem["tone"]>, string> = {
  rose: "bg-rose-500/15 border-rose-500/40 text-rose-200",
  amber: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  emerald: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  cyan: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  violet: "bg-violet-500/15 border-violet-500/40 text-violet-200",
};

const RANK_TONES: Record<NonNullable<BlueprintRankingItem["tone"]>, string> = {
  emerald: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  violet: "bg-violet-500/15 border-violet-500/40 text-violet-200",
  cyan: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  slate: "bg-slate-900 border-slate-700 text-slate-200",
};

export const DiscoveryBuilderBlueprint: React.FC<Props> = ({
  isAgro,
  domainLabel,
  audience,
  estimatedCandidates,
  topN,
  sources,
  gates,
  ranking,
  rawParams,
}) => {
  const [showRaw, setShowRaw] = useState(false);

  const sourceSummary =
    sources.length === 0
      ? "no sources selected yet"
      : sources
          .slice(0, 3)
          .map((s) => s.label)
          .join(" + ") + (sources.length > 3 ? ` + ${sources.length - 3} more` : "");

  const gateSummary =
    gates.length === 0
      ? "without knocking out any candidates first (exploratory mode)"
      : `filtering out ${gates
          .slice(0, 3)
          .map((g) => g.label)
          .join(", ")}${gates.length > 3 ? `, and ${gates.length - 3} more` : ""}`;

  const rankSummary =
    ranking.length === 0
      ? "default scoring"
      : ranking
          .slice(0, 3)
          .map((r) => r.label)
          .join(" + ");

  const plainSentence = `Screening ~${estimatedCandidates} ${
    isAgro ? "Crop Protection" : "Human Pharma"
  } candidates from ${sourceSummary}, ${gateSummary}, then keeping the Top ${topN} ranked by ${rankSummary}.`;

  const paramEntries = Object.entries(rawParams).filter(
    ([, v]) => v !== null && v !== "" && v !== false
  );

  return (
    <div
      className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
        isAgro
          ? "bg-slate-950/80 border-emerald-500/30"
          : "bg-slate-950/80 border-violet-500/35"
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${
              isAgro ? "text-emerald-300" : "text-violet-300"
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Discovery Builder · Live Run Blueprint
          </span>
          <span
            className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
              isAgro
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                : "bg-violet-500/15 border-violet-500/40 text-violet-200"
            }`}
          >
            {domainLabel}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200">
            ~{estimatedCandidates} candidates &rarr; {gates.length} gate
            {gates.length === 1 ? "" : "s"} &rarr; Top {topN}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300 transition"
        >
          <Code2 className="w-3 h-3 text-cyan-300" />
          {showRaw ? "Hide Exact Params" : "Exact Params"}
          {showRaw ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {/* Plain-English Run Narrative */}
      {audience !== "chemist" && (
        <p className="text-[11px] text-slate-200 leading-relaxed bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
          {plainSentence}
        </p>
      )}

      {/* 3-Column Live Pill Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[10.5px]">
        {/* 1. Inputs & Pools */}
        <div className="rounded-lg bg-slate-900/55 border border-slate-800 p-2 space-y-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300">
            1. Inputs &amp; Pools ({sources.length})
          </div>
          {sources.length === 0 ? (
            <div className="text-[10.5px] text-rose-300">
              No molecule sources selected — turn on a pool, paste SMILES, or add BRICS seeds.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {sources.map((s) => (
                <span
                  key={s.id}
                  title={s.detail}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/12 border border-cyan-500/35 text-cyan-100"
                >
                  <span className="truncate max-w-[190px]">
                    {s.label}
                    {s.detail ? <span className="text-cyan-300/80 ml-1">({s.detail})</span> : null}
                  </span>
                  {s.onRemove && (
                    <button
                      type="button"
                      onClick={s.onRemove}
                      aria-label={`Remove ${s.label}`}
                      className="text-cyan-300/70 hover:text-white shrink-0"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 2. Filters & Knock-Outs */}
        <div className="rounded-lg bg-slate-900/55 border border-slate-800 p-2 space-y-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-amber-300">
            2. Filters &amp; Knock-Outs ({gates.length})
          </div>
          {gates.length === 0 ? (
            <div className="text-[10.5px] text-slate-400">
              No knock-out filters — exploratory mode (all candidates will be scored).
            </div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {gates.map((g) => (
                <span
                  key={g.id}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                    GATE_TONES[g.tone ?? "amber"]
                  }`}
                >
                  <span className="truncate max-w-[190px]">{g.label}</span>
                  {g.onRemove && (
                    <button
                      type="button"
                      onClick={g.onRemove}
                      aria-label={`Remove ${g.label}`}
                      className="opacity-75 hover:opacity-100 hover:text-white shrink-0"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 3. Scoring & Output */}
        <div className="rounded-lg bg-slate-900/55 border border-slate-800 p-2 space-y-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
            3. Scoring &amp; Output ({ranking.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {ranking.map((r) => (
              <span
                key={r.id}
                className={`inline-flex items-center px-2 py-0.5 rounded-md border ${
                  RANK_TONES[r.tone ?? "slate"]
                }`}
              >
                {r.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Collapsible Exact Parameters Inspector */}
      {showRaw && (
        <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Active Request Parameters (&rarr; POST /api/mollab/discovery/screen)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 font-mono text-[10px]">
            {paramEntries.map(([k, v]) => (
              <div
                key={k}
                className="px-2 py-1 rounded bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2 min-w-0"
              >
                <span className="text-slate-400 truncate">{k}</span>
                <span className="text-cyan-200 font-semibold truncate max-w-[120px]" title={String(v)}>
                  {String(v)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
