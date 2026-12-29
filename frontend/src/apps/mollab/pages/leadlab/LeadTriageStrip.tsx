import React from "react";
import { AlertTriangle, CheckCircle2, Sparkles, Wand2 } from "lucide-react";
import type { DomainProfileId, LeadTriageResponse } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  triage: LeadTriageResponse | null;
  loading: boolean;
  domainProfile: DomainProfileId;
  audience: AudienceMode;
  onApplyObjective: (obj: string, label: string) => void;
  onOpenBioisosteres: () => void;
}

export const LeadTriageStrip: React.FC<Props> = ({
  triage,
  loading,
  domainProfile,
  audience,
  onApplyObjective,
  onOpenBioisosteres,
}) => {
  const isAgro = domainProfile.startsWith("agro_");

  if (loading && !triage) {
    return (
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 text-[11px] text-slate-400">
        Analyzing starting compound liabilities...
      </div>
    );
  }
  if (!triage) return null;

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
        {/* 2D Structure Preview on dark canvas */}
        <div className="lg:col-span-4 flex items-center gap-3">
          <div className="mol-svg-dark w-[112px] h-[74px] shrink-0 rounded-lg border border-slate-800 flex items-center justify-center overflow-hidden p-1 [&_svg]:w-full [&_svg]:h-full">
            {triage.svg ? (
              <SafeSvg svg={triage.svg} />
            ) : (
              <span className="text-[9px] font-mono text-slate-500 text-center px-1">
                {triage.formula || "2D"}
              </span>
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap">
              Starting Hit Triage
            </div>
            <div className="font-bold text-slate-100 truncate" title={triage.name}>
              {triage.name}
            </div>
            <div className="text-[10px] font-mono text-cyan-200 tabular-nums">
              MW {triage.mw} · cLogP {triage.clogp} · SA {triage.sa_score}
            </div>
            <div className="text-[10px] font-mono text-slate-400 tabular-nums">
              {isAgro
                ? `Agro ${triage.agro_score} · GUS ${triage.gus_score} · Koc ${triage.log_koc}`
                : `QED ${triage.qed} · CNS ${triage.cns_mpo} · LogS ${triage.esol_logs}`}
            </div>
          </div>
        </div>

        {/* Detected Liabilities & Quick Objectives */}
        <div className="lg:col-span-8 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {triage.liabilities.map((liab) => {
                const cls =
                  liab.severity === "high"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200 hover:bg-rose-500/25"
                    : liab.severity === "medium"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200 hover:bg-amber-500/25"
                    : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25";
                return (
                  <button
                    key={liab.key}
                    type="button"
                    onClick={() => onApplyObjective(liab.fix_objective, liab.label)}
                    title={`Click to pre-fill objective: ${liab.fix_objective}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold transition-colors ${cls}`}
                  >
                    {liab.severity === "ok" ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    )}
                    <span>{liab.label}</span>
                    <span className="font-mono opacity-85">({liab.value_str})</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenBioisosteres}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3 h-3" />
              Instant Bioisostere Swaps →
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              1-Click Goals:
            </span>
            {triage.quick_objectives.map((qo, i) => (
              <button
                key={`${qo.label}-${i}`}
                type="button"
                onClick={() => onApplyObjective(qo.objective, qo.label)}
                title={qo.objective}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[10.5px] text-slate-200"
              >
                <Sparkles className="w-2.5 h-2.5 text-violet-300 shrink-0" />
                <span>{qo.label}</span>
                {qo.tag && <span className="text-[9px] text-slate-400">[{qo.tag}]</span>}
              </button>
            ))}
          </div>

          {audience !== "chemist" && (
            <div className="text-[10.5px] text-slate-400 leading-snug">{triage.plain_summary}</div>
          )}
          {audience !== "plain" && (
            <div className="text-[10px] font-mono text-cyan-300/85">{triage.chemist_detail}</div>
          )}
        </div>
      </div>
    </div>
  );
};
