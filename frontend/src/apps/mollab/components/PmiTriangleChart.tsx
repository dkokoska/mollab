import React from "react";

interface Props {
  npr1: number;
  npr2: number;
  shapeClass: string;
  label?: string;
}

export const PmiTriangleChart: React.FC<Props> = ({ npr1, npr2, shapeClass, label }) => {
  const W = 280;
  const H = 200;
  const padL = 34;
  const padR = 20;
  const padT = 22;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xScale = (x: number) => padL + Math.max(0, Math.min(1, x)) * plotW;
  const yScale = (y: number) => padT + ((1 - Math.max(0.5, Math.min(1, y))) / 0.5) * plotH;

  const pRod = `${xScale(0)},${yScale(1)}`;
  const pDisc = `${xScale(0.5)},${yScale(0.5)}`;
  const pSphere = `${xScale(1)},${yScale(1)}`;

  const cx = xScale(npr1);
  const cy = yScale(npr2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded-lg bg-slate-950 border border-slate-800">
      <polygon
        points={`${pRod} ${pDisc} ${pSphere}`}
        fill="#1e293b"
        fillOpacity={0.55}
        stroke="#475569"
        strokeWidth={1.5}
      />
      <text x={xScale(0) + 4} y={yScale(1) - 6} fill="#38bdf8" fontSize={9.5} fontWeight="700">
        Rod (0,1)
      </text>
      <text x={xScale(0.5)} y={yScale(0.5) + 14} fill="#f59e0b" fontSize={9.5} fontWeight="700" textAnchor="middle">
        Disc (0.5,0.5)
      </text>
      <text x={xScale(1) - 4} y={yScale(1) - 6} fill="#34d399" fontSize={9.5} fontWeight="700" textAnchor="end">
        Sphere (1,1)
      </text>

      {/* Midline threshold */}
      <line
        x1={xScale(0.25)}
        y1={yScale(0.75)}
        x2={xScale(0.75)}
        y2={yScale(0.75)}
        stroke="#334155"
        strokeDasharray="3 3"
      />

      <circle cx={cx} cy={cy} r={6} fill="#34d399" stroke="#0f172a" strokeWidth={1.8} />
      <text x={Math.min(W - 55, cx + 9)} y={cy + 3} fill="#e2e8f0" fontSize={9.5} fontWeight="600">
        {label ? `${label.slice(0, 12)} (${shapeClass})` : shapeClass}
      </text>

      <text x={padL + plotW / 2} y={H - 4} fill="#64748b" fontSize={8.5} textAnchor="middle">
        NPR1 (I₁ / I₃)
      </text>
    </svg>
  );
};
