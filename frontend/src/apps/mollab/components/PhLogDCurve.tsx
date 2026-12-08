import React, { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { InfoTooltip } from "./InfoTooltip";

interface Props {
  clogp: number;
  acidicPka?: number | null;
  basicPka?: number | null;
  ionizationType: string;
}

function calcAtPh(
  ph: number,
  clogp: number,
  acidPka?: number | null,
  basePka?: number | null
): { logd: number; pctNeutral: number; pctAnion: number; pctCation: number } {
  const aTerm = acidPka != null && ph - acidPka > -4 ? Math.pow(10, ph - acidPka) : 0;
  const bTerm = basePka != null && basePka - ph > -4 ? Math.pow(10, basePka - ph) : 0;
  const denom = 1 + aTerm + bTerm;
  const logd = clogp - Math.log10(Math.max(1, denom));
  return {
    logd: Number(logd.toFixed(2)),
    pctNeutral: Math.round((100 * 1) / denom),
    pctAnion: Math.round((100 * aTerm) / denom),
    pctCation: Math.round((100 * bTerm) / denom),
  };
}

const COMPARTMENTS = [
  { label: "Stomach", ph: 1.5 },
  { label: "Lysosome", ph: 5.5 },
  { label: "Intestine", ph: 6.5 },
  { label: "Blood", ph: 7.4 },
];

export const PhLogDCurve: React.FC<Props> = ({
  clogp,
  acidicPka,
  basicPka,
  ionizationType,
}) => {
  const [selectedPh, setSelectedPh] = useState<number>(7.4);

  const series = useMemo(() => {
    const pts: { ph: number; logd: number; pctIonized: number }[] = [];
    for (let ph = 1.0; ph <= 11.01; ph += 0.5) {
      const r = calcAtPh(ph, clogp, acidicPka, basicPka);
      pts.push({
        ph: Number(ph.toFixed(1)),
        logd: r.logd,
        pctIonized: 100 - r.pctNeutral,
      });
    }
    return pts;
  }, [clogp, acidicPka, basicPka]);

  const active = useMemo(
    () => calcAtPh(selectedPh, clogp, acidicPka, basicPka),
    [selectedPh, clogp, acidicPka, basicPka]
  );

  const ionLower = ionizationType.toLowerCase();
  const intuition =
    ionLower === "neutral"
      ? "Neutral across pH 1–11: lipophilicity (LogD = cLogP) is pH-independent."
      : ionLower === "acid"
      ? "Weak acid: unionized (membrane-permeable) in stomach acid, negatively charged (more water-soluble) in gut & blood."
      : ionLower === "base"
      ? "Weak base: protonated/charged in stomach acid (dissolves easily), shifting more neutral & membrane-permeable at gut/blood pH."
      : "Zwitterion: carries both +/- charges near physiological pH, lowering LogD around blood pH 7.4.";

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <InfoTooltip term="ph_logd_curve" showIcon>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Physiological pH–LogD &amp; Microspecies Explorer
            </h3>
          </InfoTooltip>
          <p className="text-[11px] text-slate-400">{intuition}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COMPARTMENTS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => setSelectedPh(c.ph)}
              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition ${
                Math.abs(selectedPh - c.ph) < 0.15
                  ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {c.label} ({c.ph})
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-8 h-[155px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 12, bottom: 2, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                type="number"
                domain={[1, 11]}
                dataKey="ph"
                stroke="#94a3b8"
                fontSize={10}
                tickFormatter={(v) => `pH ${v}`}
              />
              <YAxis stroke="#94a3b8" fontSize={10} />
              <Tooltip
                contentStyle={{ backgroundColor: "#0b1120", borderColor: "#334155", fontSize: "11px" }}
                formatter={(val: any, name: any) => [
                  name === "logd" ? `${val}` : `${val}%`,
                  name === "logd" ? "LogD(pH)" : "% Ionized",
                ]}
              />
              <ReferenceLine x={1.5} stroke="#475569" strokeDasharray="3 3" />
              <ReferenceLine x={6.5} stroke="#475569" strokeDasharray="3 3" />
              <ReferenceLine x={7.4} stroke="#475569" strokeDasharray="3 3" />
              <ReferenceLine x={Number(selectedPh.toFixed(1))} stroke="#22d3ee" strokeWidth={2} />
              <Line type="monotone" dataKey="logd" stroke="#34d399" strokeWidth={2.2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-4 space-y-2.5 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Probe pH: <strong className="text-cyan-300">{selectedPh.toFixed(1)}</strong>
            </span>
            <span className="font-mono font-bold text-emerald-300">LogD {active.logd}</span>
          </div>
          <input
            type="range"
            min={1.0}
            max={11.0}
            step={0.1}
            value={selectedPh}
            onChange={(e) => setSelectedPh(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
          <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] tabular-nums">
            <div className="rounded bg-slate-950 border border-slate-800 py-1">
              <div className="text-slate-500">Neutral</div>
              <div className="font-bold text-emerald-300">{active.pctNeutral}%</div>
            </div>
            <div className="rounded bg-slate-950 border border-slate-800 py-1">
              <div className="text-slate-500">Cation (+)</div>
              <div className="font-bold text-cyan-300">{active.pctCation}%</div>
            </div>
            <div className="rounded bg-slate-950 border border-slate-800 py-1">
              <div className="text-slate-500">Anion (−)</div>
              <div className="font-bold text-amber-300">{active.pctAnion}%</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
