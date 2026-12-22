import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { InfoTooltip } from "../../components/InfoTooltip";
import type { RetroScorecard } from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  scorecard: RetroScorecard;
  audience: AudienceMode;
}

const VERDICT_META: Record<string, { cls: string; label: string }> = {
  go: { cls: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200", label: "Scalable Route" },
  caution: { cls: "bg-amber-500/15 border-amber-500/40 text-amber-200", label: "Moderate CoG / Risk" },
  stop: { cls: "bg-rose-500/15 border-rose-500/40 text-rose-200", label: "High Synthesis Burden" },
};

export const RetroScorecardStrip: React.FC<Props> = ({ scorecard, audience }) => {
  const meta = VERDICT_META[scorecard.agro_scalability_verdict] || VERDICT_META.caution;

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InfoTooltip term="route_atom_economy" showIcon>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Process Chemistry &amp; Cost-of-Goods Scorecard
          </h4>
        </InfoTooltip>
        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10.5px] font-semibold ${meta.cls}`}>
          {scorecard.agro_scalability_verdict === "go" ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertTriangle className="w-3 h-3" />
          )}
          {meta.label}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 tabular-nums">
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Longest Linear Steps</div>
          <div className="text-sm font-bold text-slate-100 mt-0.5">{scorecard.longest_linear_steps}</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Atom Economy</div>
          <div className={`text-sm font-bold mt-0.5 ${scorecard.atom_economy_pct >= 50 ? "text-emerald-300" : scorecard.atom_economy_pct >= 35 ? "text-amber-200" : "text-rose-300"}`}>
            {scorecard.atom_economy_pct.toFixed(1)}%
          </div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">ICH M7 Alerts</div>
          <div className={`text-sm font-bold mt-0.5 inline-flex items-center gap-1 ${scorecard.ich_m7_alert_count === 0 ? "text-emerald-300" : "text-rose-300"}`}>
            {scorecard.ich_m7_alert_count > 0 && <ShieldAlert className="w-3.5 h-3.5" />}
            {scorecard.ich_m7_alert_count}
          </div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Chiral Centers</div>
          <div className={`text-sm font-bold mt-0.5 ${scorecard.chiral_centers === 0 ? "text-emerald-300" : "text-amber-200"}`}>
            {scorecard.chiral_centers}
          </div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">SA Score</div>
          <div className="text-sm font-bold text-cyan-200 mt-0.5">{scorecard.sa_score}/10</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">CoG Tier</div>
          <div className="text-[11px] font-semibold text-violet-200 mt-1 truncate" title={scorecard.cog_tier}>
            {scorecard.cog_tier}
          </div>
        </div>
      </div>

      {audience !== "chemist" && (
        <ul className="space-y-1 text-[11px] text-slate-300 list-disc list-inside">
          {scorecard.process_notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      {audience !== "plain" && (
        <div className="text-[10.5px] font-mono text-cyan-300/90">{scorecard.chemist_detail}</div>
      )}
    </div>
  );
};
