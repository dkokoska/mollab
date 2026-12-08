import React, { useMemo } from "react";
import type { CompoundProfileResponse } from "../types";
import { InfoTooltip } from "./InfoTooltip";

interface Props {
  profile: CompoundProfileResponse;
}

const clamp100 = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export const AdmetScorecard: React.FC<Props> = ({ profile }) => {
  const axes = useMemo(() => {
    const raw = profile.admet?.raw ?? {};
    const d = profile.descriptors;

    const hia = raw.HIA_Hou ?? 0.7;
    const bio = raw.Bioavailability_Ma ?? 0.65;
    const pampa = raw.PAMPA_NCATS ?? 0.65;
    const absorption = clamp100(((hia + bio + pampa) / 3) * 100);

    const bbb = raw.BBB_Martins ?? 0.5;
    const cnsScore = clamp100(((bbb * 0.6) + (Math.min(6, d.cns_mpo) / 6) * 0.4) * 100);

    const cyps = [
      raw.CYP3A4_Veith ?? 0.2,
      raw.CYP2D6_Veith ?? 0.2,
      raw.CYP2C9_Veith ?? 0.2,
      raw.CYP1A2_Veith ?? 0.2,
    ];
    const cypSafety = clamp100((1 - Math.max(...cyps) * 0.6 - (cyps.reduce((a, b) => a + b, 0) / 4) * 0.4) * 100);

    const clHep = raw.Clearance_Hepatocyte_AZ ?? 25;
    const clScore = clamp100(100 - Math.min(90, clHep * 1.1));

    const toxRisks = [
      raw.hERG ?? 0.2,
      raw.DILI ?? 0.2,
      raw.AMES ?? 0.15,
      raw.ClinTox ?? 0.15,
    ];
    const toxSafety = clamp100((1 - Math.max(...toxRisks) * 0.55 - (toxRisks.reduce((a, b) => a + b, 0) / 4) * 0.45) * 100);

    const alertPenalty = Math.min(35, profile.alerts.length * 15);
    const drugLike = clamp100(d.qed * 85 + (profile.rules.lipinski_pass ? 15 : 0) - alertPenalty);

    return [
      { label: "Absorption", score: absorption },
      { label: "CNS / BBB", score: cnsScore },
      { label: "CYP Safety", score: cypSafety },
      { label: "Clearance", score: clScore },
      { label: "Tox Safety", score: toxSafety },
      { label: "Drug-Like", score: drugLike },
    ];
  }, [profile]);

  // Build 6-axis hexagonal SVG radar
  const cx = 85;
  const cy = 85;
  const R = 56;
  const polyPoints = axes
    .map((ax, i) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
      const r = (ax.score / 100) * R;
      return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
      <div className="md:col-span-3 flex items-center justify-center">
        <svg viewBox="0 0 170 170" className="w-36 h-36">
          {[0.33, 0.66, 1.0].map((frac) => {
            const ringPts = axes
              .map((_, i) => {
                const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
                const r = frac * R;
                return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
              })
              .join(" ");
            return (
              <polygon
                key={frac}
                points={ringPts}
                fill="none"
                stroke="#1e293b"
                strokeWidth={1}
              />
            );
          })}
          {axes.map((ax, i) => {
            const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
            const lx = cx + (R + 16) * Math.cos(ang);
            const ly = cy + (R + 13) * Math.sin(ang);
            return (
              <g key={ax.label}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={cx + R * Math.cos(ang)}
                  y2={cy + R * Math.sin(ang)}
                  stroke="#334155"
                  strokeWidth={1}
                />
                <text
                  x={lx}
                  y={ly + 3}
                  textAnchor="middle"
                  fontSize={7.5}
                  fill="#94a3b8"
                  fontWeight="600"
                >
                  {ax.label}
                </text>
              </g>
            );
          })}
          <polygon
            points={polyPoints}
            fill="#10b981"
            fillOpacity={0.28}
            stroke="#34d399"
            strokeWidth={1.8}
          />
        </svg>
      </div>

      <div className="md:col-span-9 space-y-2 text-xs">
        <InfoTooltip term="admet_scorecard" showIcon>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            6-Axis Executive ADMET Scorecard
          </div>
        </InfoTooltip>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {axes.map((ax) => {
            const tone =
              ax.score >= 70
                ? "text-emerald-300 bg-emerald-500"
                : ax.score >= 45
                ? "text-amber-200 bg-amber-400"
                : "text-rose-300 bg-rose-500";
            const [txtCls, barCls] = tone.split(" ");
            return (
              <div
                key={ax.label}
                className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-medium">{ax.label}</span>
                  <span className={`font-bold tabular-nums ${txtCls}`}>{ax.score}/100</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className={`h-full ${barCls}`} style={{ width: `${ax.score}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
