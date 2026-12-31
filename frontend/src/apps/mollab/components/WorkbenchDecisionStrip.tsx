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
  rightExtra?: React.ReactNode;
}

const VERDICT_STYLES = {
  go: {
    border: "border-slate-800/80 border-l-4 border-l-emerald-400",
    pill: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
    Icon: CheckCircle2,
  },
  caution: {
    border: "border-slate-800/80 border-l-4 border-l-amber-400",
    pill: "bg-amber-500/15 border-amber-500/35 text-amber-200",
    Icon: AlertTriangle,
  },
  stop: {
    border: "border-slate-800/80 border-l-4 border-l-rose-400",
    pill: "bg-rose-500/15 border-rose-500/40 text-rose-200",
    Icon: ShieldAlert,
  },
  info: {
    border: "border-slate-800/80 border-l-4 border-l-cyan-400",
    pill: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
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
  rightExtra,
}) => {
  const vStyle = VERDICT_STYLES[verdict];
  const VIcon = vStyle.Icon;

  const provStyle =
    provenance.kind === "experimental"
      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
      : provenance.kind === "mixed"
      ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-200"
      : "bg-slate-900/70 border-slate-800 text-slate-400";

  const actionTone =
    action?.tone === "amber"
      ? "bg-amber-500/12 hover:bg-amber-500/20 border-amber-500/35 text-amber-200"
      : action?.tone === "cyan"
      ? "bg-cyan-500/12 hover:bg-cyan-500/20 border-cyan-500/35 text-cyan-200"
      : "bg-emerald-500/12 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-200";

  return (
    <div
      className={`bg-[#0f1523] border rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${vStyle.border}`}
    >
      <div className="flex items-center gap-2 min-w-[180px] flex-1 overflow-hidden">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold text-[10.5px] whitespace-nowrap shrink-0 ${vStyle.pill}`}
        >
          <VIcon className="w-3 h-3" />
          {verdictLabel}
        </span>
        <span className="text-[11px] text-slate-300 truncate" title={summary}>
          {summary}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {metrics.slice(0, 4).map((m) => (
          <div
            key={m.label}
            className="px-2 py-0.5 rounded-md bg-slate-950/60 border border-slate-800/70 flex items-center gap-1"
          >
            <span className="text-[9.5px] text-slate-500 uppercase tracking-wide">{m.label}</span>
            <span className={`font-semibold tabular-nums text-[10.5px] ${METRIC_TONES[m.tone || "slate"]}`}>
              {m.value}
            </span>
          </div>
        ))}

        <span
          title={provenance.detail || provenance.label}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-semibold uppercase tracking-wider shrink-0 ${provStyle}`}
        >
          {provenance.kind === "insilico" ? (
            <Cpu className="w-2.5 h-2.5" />
          ) : (
            <FlaskConical className="w-2.5 h-2.5" />
          )}
          {provenance.label}
        </span>

        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition shrink-0 whitespace-nowrap ${actionTone}`}
          >
            {action.label}
          </button>
        )}

        {rightExtra}
      </div>
    </div>
  );
};
