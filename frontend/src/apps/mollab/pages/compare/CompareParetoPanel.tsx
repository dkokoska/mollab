import React from "react";
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BoiledEggChart } from "../../components/BoiledEggChart";
import { InfoTooltip } from "../../components/InfoTooltip";
import type { CompareRow } from "../../types";

export interface ParetoMetricDef {
  key: string;
  label: string;
  higherIsBetter: boolean;
}

export interface ParetoPointItem {
  row: CompareRow;
  name: string;
  x: number;
  y: number;
  isPareto: boolean;
}

interface Props {
  rows: CompareRow[];
  orderedParetoMetrics: ParetoMetricDef[];
  paretoX: string;
  paretoY: string;
  paretoPoints: ParetoPointItem[];
  onChangeParetoX: (key: string) => void;
  onChangeParetoY: (key: string) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
}

export const CompareParetoPanel: React.FC<Props> = ({
  rows,
  orderedParetoMetrics,
  paretoX,
  paretoY,
  paretoPoints,
  onChangeParetoX,
  onChangeParetoY,
  onOpenProfiler,
}) => {
  if (rows.length === 0) return null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div
        className={`${
          rows.length > 1 ? "xl:col-span-5" : "xl:col-span-12"
        } bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3`}
      >
        <InfoTooltip term="boiled_egg" showIcon>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Series BOILED-Egg Overlay
          </h3>
        </InfoTooltip>
        <BoiledEggChart
          points={rows.map((r) => ({
            name: r.name,
            tpsa: r.boiled_egg.tpsa,
            wlogp: r.boiled_egg.wlogp,
            region: r.boiled_egg.region,
          }))}
          height={265}
        />
      </div>

      {rows.length > 1 && (
        <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InfoTooltip term="pareto_frontier" showIcon>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Pareto Frontier Explorer
              </h3>
            </InfoTooltip>
            <div className="flex items-center gap-1.5 text-[10px]">
              <select
                value={paretoX}
                onChange={(e) => onChangeParetoX(e.target.value)}
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200"
              >
                {orderedParetoMetrics.map((m) => (
                  <option key={m.key} value={m.key}>
                    X: {m.label} ({m.higherIsBetter ? "Max" : "Min"})
                  </option>
                ))}
              </select>
              <select
                value={paretoY}
                onChange={(e) => onChangeParetoY(e.target.value)}
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200"
              >
                {orderedParetoMetrics.map((m) => (
                  <option key={m.key} value={m.key}>
                    Y: {m.label} ({m.higherIsBetter ? "Max" : "Min"})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {paretoPoints.length > 0 ? (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 14, bottom: 16, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" dataKey="x" name={paretoX} stroke="#94a3b8" fontSize={10} />
                  <YAxis type="number" dataKey="y" name={paretoY} stroke="#94a3b8" fontSize={10} />
                  <RechartsTooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    contentStyle={{ backgroundColor: "#0b1120", borderColor: "#334155", fontSize: "11px" }}
                    formatter={(val: any, name: any) => [typeof val === "number" ? val.toFixed(2) : val, name]}
                    labelFormatter={(_lbl, payload) => payload?.[0]?.payload?.name ?? ""}
                  />
                  <Scatter
                    data={paretoPoints}
                    onClick={(entry: any) => {
                      const row = entry?.row ?? entry?.payload?.row;
                      if (row) {
                        onOpenProfiler(row.canonical_smiles, row.name);
                      }
                    }}
                  >
                    {paretoPoints.map((pt, i) => (
                      <Cell
                        key={i}
                        fill={pt.isPareto ? "#34d399" : "#38bdf8"}
                        stroke={pt.isPareto ? "#a7f3d0" : "#0f172a"}
                        strokeWidth={pt.isPareto ? 2 : 1}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[250px] flex items-center justify-center text-slate-500">
              Enable GPU ADMET-AI or PBPK columns to plot these Pareto objectives.
            </div>
          )}
          <div className="text-[10px] text-slate-400">
            <span className="text-emerald-300 font-semibold">Emerald dots</span> = Pareto-optimal trade-offs · Click any dot to open in Profiler
          </div>
        </div>
      )}
    </div>
  );
};
