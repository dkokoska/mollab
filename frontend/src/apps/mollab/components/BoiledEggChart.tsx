import React from "react";
import { InfoTooltip } from "./InfoTooltip";

export interface BoiledEggPoint {
  name: string;
  tpsa: number;
  wlogp: number;
  region?: string;
  color?: string;
}

interface Props {
  points: BoiledEggPoint[];
  height?: number;
}

const DEFAULT_COLORS = [
  "#34d399",
  "#38bdf8",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
];

export const BoiledEggChart: React.FC<Props> = ({ points, height = 220 }) => {
  // SVG coordinate system: TPSA in [0, 180], WLOGP in [-2, 8]
  const W = 360;
  const H = height;
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xScale = (tpsa: number) =>
    padL + (Math.max(0, Math.min(180, tpsa)) / 180) * plotW;
  const yScale = (wlogp: number) =>
    padT + ((8 - Math.max(-2, Math.min(8, wlogp))) / 10) * plotH;

  // HIA ellipse: cx=71.051, cy=2.288, rx=71.0405, ry=4.370
  const hiaCx = xScale(71.051);
  const hiaCy = yScale(2.288);
  const hiaRx = (71.0405 / 180) * plotW;
  const hiaRy = (4.37 / 10) * plotH;

  // BBB yolk ellipse: cx=38.117, cy=3.177, rx=41.0305, ry=2.7785
  const bbbCx = xScale(38.117);
  const bbbCy = yScale(3.177);
  const bbbRx = (41.0305 / 180) * plotW;
  const bbbRy = (2.7785 / 10) * plotH;

  return (
    <div className="space-y-1.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded-lg bg-slate-950/90 border border-slate-800">
        {/* Grid lines */}
        {[0, 40, 80, 120, 160].map((tx) => (
          <g key={`x-${tx}`}>
            <line
              x1={xScale(tx)}
              y1={padT}
              x2={xScale(tx)}
              y2={H - padB}
              stroke="#1e293b"
              strokeWidth={1}
            />
            <text
              x={xScale(tx)}
              y={H - 10}
              fill="#64748b"
              fontSize={9}
              textAnchor="middle"
            >
              {tx}
            </text>
          </g>
        ))}
        {[-2, 0, 2, 4, 6, 8].map((wy) => (
          <g key={`y-${wy}`}>
            <line
              x1={padL}
              y1={yScale(wy)}
              x2={W - padR}
              y2={yScale(wy)}
              stroke="#1e293b"
              strokeWidth={1}
            />
            <text
              x={padL - 6}
              y={yScale(wy) + 3}
              fill="#64748b"
              fontSize={9}
              textAnchor="end"
            >
              {wy}
            </text>
          </g>
        ))}

        {/* Egg White (HIA+) */}
        <ellipse
          cx={hiaCx}
          cy={hiaCy}
          rx={hiaRx}
          ry={hiaRy}
          fill="#e2e8f0"
          fillOpacity={0.14}
          stroke="#cbd5e1"
          strokeOpacity={0.55}
          strokeWidth={1.25}
        />

        {/* Egg Yolk (BBB+) */}
        <ellipse
          cx={bbbCx}
          cy={bbbCy}
          rx={bbbRx}
          ry={bbbRy}
          fill="#fbbf24"
          fillOpacity={0.28}
          stroke="#f59e0b"
          strokeOpacity={0.8}
          strokeWidth={1.25}
        />

        {/* Axis labels */}
        <text x={padL + plotW / 2} y={H - 1} fill="#94a3b8" fontSize={9} textAnchor="middle">
          TPSA (Å²)
        </text>
        <text
          x={10}
          y={padT + plotH / 2}
          fill="#94a3b8"
          fontSize={9}
          textAnchor="middle"
          transform={`rotate(-90 10 ${padT + plotH / 2})`}
        >
          WLOGP
        </text>

        {/* Compound Points */}
        {points.map((pt, idx) => {
          const cx = xScale(pt.tpsa);
          const cy = yScale(pt.wlogp);
          const col = pt.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
          return (
            <g key={`${pt.name}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={5.5}
                fill={col}
                stroke="#0f172a"
                strokeWidth={1.5}
              />
              <text
                x={Math.min(W - 45, cx + 8)}
                y={cy + 3}
                fill="#e2e8f0"
                fontSize={9.5}
                fontWeight="600"
              >
                {pt.name.slice(0, 14)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400 px-1">
        <InfoTooltip term="bbb_yolk">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400/50 border border-amber-400" />
            Yolk = BBB Penetrant
          </span>
        </InfoTooltip>
        <InfoTooltip term="hia_white">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300/30 border border-slate-300" />
            White = GI Absorbed (HIA+)
          </span>
        </InfoTooltip>
      </div>
    </div>
  );
};
