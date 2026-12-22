import React from "react";
import { AlertTriangle, CheckCircle2, Compass, Cpu, FlaskConical, ShieldAlert } from "lucide-react";

export interface DecisionMetricItem {
  label: string;
  value: string;
  tone?: "emerald" | "amber" | "rose" | "cyan" | "slate";
}

export interface WorkbenchDecisionStripProps {
  verdict: "go" | "caution" | "stop" | "info";
  verdictLabel: string;
  summary: string;
  metrics: DecisionMetricItem[];
  provenance: {
    kind: "experimental" | "mixed" | "insilico";
    label: string;
    detail?: string;
  };
  action?: {
    label: string;
    onClick: () => void;
    tone?: "emerald" | "amber" | "cyan";
  };
}

const VERDICT_STYLES = {
  go: {
    border: "border-emerald-500/40 border-l-4 border-l-emerald-400",
    pill: "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
    Icon: CheckCircle2,
  },
  caution: {
    border: "border-amber-500/40 border-l-4 border-l-amber-400",
    pill: "bg-amber-500/20 border-amber-500/45 text-amber-200",
    Icon: AlertTriangle,
  },
  stop: {
    border: "border-rose-500/45 border-l-4 border-l-rose-400",
    pill: "bg-rose-500/20 border-rose-500/50 text-rose-200",
    Icon: ShieldAlert,
  },
  info: {
    border: "border-cyan-500/35 border-l-4 border-l-cyan-400",
    pill: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
    Icon: Compass,
  },
} as const;

const METRIC_TONES = {
  emerald: "text-emerald-300",
  amber: "text-amber-200",
  rose: "text-rose-300",
  cyan: "text-cyan-300",
  slate: "text-slate-100",
} as const;

export const WorkbenchDecisionStrip: React.FC<WorkbenchDecisionStripProps> = ({
  verdict,
  verdictLabel,
  summary,
  metrics,
  provenance,
  action,
}) => {
  const vStyle = VERDICT_STYLES[verdict];
  const VIcon = vStyle.Icon;

  const provStyle =
    provenance.kind === "experimental"
      ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
      : provenance.kind === "mixed"
      ? "bg-cyan-500/15 border-cyan-400/45 text-cyan-200"
      : "bg-slate-900 border-slate-700 text-slate-300";

  const actionTone =
    action?.tone === "amber"
      ? "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/45 text-amber-200"
      : action?.tone === "cyan"
      ? "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/45 text-cyan-200"
      : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-200";

  return (
    <div
      className={`bg-[#0d1424] border rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${vStyle.border}`}
    >
      <div className="flex items-center gap-2.5 min-w-[200px] flex-1 overflow-hidden">
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold text-[11px] whitespace-nowrap shrink-0 ${vStyle.pill}`}
        >
          <VIcon className="w-3.5 h-3.5" />
          {verdictLabel}
        </span>
        <span className="text-[11.5px] text-slate-300 truncate" title={summary}>
          {summary}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {metrics.slice(0, 4).map((m) => (
          <div
            key={m.label}
            className="px-2 py-1 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center gap-1.5"
          >
            <span className="text-[10px] text-slate-400 uppercase tracking-wide">{m.label}</span>
            <span className={`font-bold tabular-nums text-[11px] ${METRIC_TONES[m.tone || "slate"]}`}>
              {m.value}
            </span>
          </div>
        ))}

        <span
          title={provenance.detail || provenance.label}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-wider shrink-0 ${provStyle}`}
        >
          {provenance.kind === "insilico" ? (
            <Cpu className="w-3 h-3" />
          ) : (
            <FlaskConical className="w-3 h-3" />
          )}
          {provenance.label}
        </span>

        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition shrink-0 ${actionTone}`}
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
};
