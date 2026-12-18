import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Users } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { PharmaPopulationsResponse } from "../../types";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";

interface Props {
  activeSmiles: string;
  activeName: string;
}

type AudienceMode = "dual" | "plain" | "chemist";

export const PharmaPopulationsPanel: React.FC<Props> = ({ activeSmiles, activeName }) => {
  const [audience, setAudience] = useState<AudienceMode>("dual");
  const [doseMg, setDoseMg] = useState<number>(100);
  const [route, setRoute] = useState<string>("oral");
  const [regimen, setRegimen] = useState<string>("single");
  const [mecInput, setMecInput] = useState<string>("");
  const [mtcInput, setMtcInput] = useState<string>("");

  const [res, setRes] = useState<PharmaPopulationsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsedSeconds(loading);
  const didRunRef = useRef<string | null>(null);

  const runPopSim = useCallback(async () => {
    if (!activeSmiles.trim()) return;
    setLoading(true);
    setErr(null);
    try {
      const mec = mecInput.trim() ? Number(mecInput) : null;
      const mtc = mtcInput.trim() ? Number(mtcInput) : null;
      const out = await mollabApi.simulatePharmaPopulations({
        smiles: activeSmiles,
        name: activeName,
        dose_mg: doseMg,
        route,
        regimen,
        cohort_size: 100,
        mec_ng_ml: mec && Number.isFinite(mec) && mec > 0 ? mec : null,
        mtc_ng_ml: mtc && Number.isFinite(mtc) && mtc > 0 ? mtc : null,
      });
      setRes(out);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not run population PBPK simulation.");
    } finally {
      setLoading(false);
    }
  }, [activeSmiles, activeName, doseMg, route, regimen, mecInput, mtcInput]);

  useEffect(() => {
    if (!activeSmiles.trim()) return;
    if (didRunRef.current === activeSmiles) return;
    didRunRef.current = activeSmiles;
    void runPopSim();
  }, [activeSmiles, runPopSim]);

  // Convert percentiles into stacked bands for clean Recharts Area ribbons
  const ribbonData = useMemo(() => {
    if (!res) return [];
    return res.cohort_curve.map((pt) => ({
      time_hr: pt.time_hr,
      base_p5: pt.p5,
      band_5_95: Math.max(0, Number((pt.p95 - pt.p5).toFixed(2))),
      base_p25: pt.p25,
      band_25_75: Math.max(0, Number((pt.p75 - pt.p25).toFixed(2))),
      p50: pt.p50,
      p5: pt.p5,
      p95: pt.p95,
    }));
  }, [res]);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  return (
    <div className="space-y-4 text-xs">
      {/* Controls Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-300" />
              <InfoTooltip term="virtual_pop_pk" showIcon>
                <span>Clinical Populations &amp; Inter-Individual Variability</span>
              </InfoTooltip>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Monte Carlo virtual patient cohort (N=100) + 7-phenotype Special Populations &amp; PGx exposure matrix for <strong className="text-emerald-300">{activeName}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]">
              {(
                [
                  { id: "dual", label: "Dual View" },
                  { id: "plain", label: "Plain English" },
                  { id: "chemist", label: "Chemist Detail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAudience(m.id)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {res && (
              <SaveToNotebookButton
                entryKey={`pharma-pop:${res.canonical_smiles}:${res.dose_mg}:${res.route}:${res.regimen}`}
                label="Save Note"
                savedLabel="Saved"
                buildPayload={() => ({
                  title: `Clinical Population PK: ${res.name} (${res.dose_mg} mg ${res.regimen.toUpperCase()})`,
                  content: [
                    res.plain_summary,
                    "",
                    res.chemist_summary,
                    "",
                    ...res.populations.map(
                      (p) => `- **${p.label}:** AUC ${p.auc_fold}×, Cmax ${p.cmax_fold}× — ${p.dose_guidance}`
                    ),
                  ].join("\n"),
                  category: "lab_note",
                  status: "draft",
                  active_smiles: res.canonical_smiles,
                  active_name: res.name,
                  tags: ["pharma-pbpk", "populations", res.route],
                })}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Dose (mg)</label>
            <input
              type="number"
              min={1}
              max={5000}
              value={doseMg}
              onChange={(e) => setDoseMg(Math.max(1, Number(e.target.value) || 100))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Route</label>
            <select
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="oral">Oral (PO)</option>
              <option value="sc_depot">SC Depot</option>
              <option value="im_depot">IM Depot</option>
              <option value="iv_bolus">IV Bolus</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Regimen</label>
            <select
              value={regimen}
              onChange={(e) => setRegimen(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="single">Single Dose (24h)</option>
              <option value="qd">QD Steady (120h)</option>
              <option value="bid">BID Steady (72h)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">MEC (ng/mL)</label>
            <input
              type="text"
              value={mecInput}
              onChange={(e) => setMecInput(e.target.value)}
              placeholder="Auto (20% Cmax)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">MTC (ng/mL)</label>
            <input
              type="text"
              value={mtcInput}
              onChange={(e) => setMtcInput(e.target.value)}
              placeholder="Auto (145% Cmax)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runPopSim()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{loading ? `Running (${formatElapsed(elapsed)})` : "Run Cohort"}</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => void runPopSim()}
            className="px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-rose-100 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {res && (
        <>
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-1.5">
            {showPlain && (
              <p className="text-slate-200 leading-relaxed">
                {audience === "dual" && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300 mr-1.5">
                    Plain English:
                  </span>
                )}
                {res.plain_summary}
              </p>
            )}
            {showChemist && (
              <p className="text-slate-300 leading-relaxed">
                {audience === "dual" && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-300 mr-1.5">
                    Chemist Detail:
                  </span>
                )}
                {res.chemist_summary}
              </p>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#0d1424] border border-emerald-500/35 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">In Therapeutic Window</div>
              <div className="text-lg font-bold text-emerald-300 tabular-nums mt-0.5">{res.pct_in_window}%</div>
              <div className="text-[10.5px] text-slate-400">
                {res.mec_ng_ml} – {res.mtc_ng_ml} ng/mL
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Sub-Therapeutic</div>
              <div className="text-lg font-bold text-amber-300 tabular-nums mt-0.5">{res.pct_subtherapeutic}%</div>
              <div className="text-[10.5px] text-slate-400">Cavg &lt; MEC</div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Supra-Therapeutic</div>
              <div className="text-lg font-bold text-rose-300 tabular-nums mt-0.5">{res.pct_supratherapeutic}%</div>
              <div className="text-[10.5px] text-slate-400">Cmax &gt; MTC</div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Cohort Variability</div>
              <div className="text-lg font-bold text-cyan-300 tabular-nums mt-0.5">CV {res.auc_cv_pct}%</div>
              <div className="text-[10.5px] text-slate-400">
                AUC CV · Cmax CV {res.cmax_cv_pct}%
              </div>
            </div>
          </div>

          {/* Monte Carlo Percentile Ribbon Chart */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-bold text-slate-200">
              Virtual Patient Cohort Ribbon (N = {res.cohort_size} · 5th–95th &amp; 25th–75th Percentiles + Median)
            </h3>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={ribbonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time_hr" stroke="#64748b" fontSize={11} tickFormatter={(v) => `${v}h`} />
                  <YAxis
                    stroke="#64748b"
                    fontSize={11}
                    label={{ value: "Plasma (ng/mL)", angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 10 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                    formatter={(value: any, name: any) => {
                      if (name === "base_p5" || name === "base_p25") return [null, null];
                      return [value, name];
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Area
                    type="monotone"
                    dataKey="base_p5"
                    stackId="outer"
                    stroke="none"
                    fill="transparent"
                    legendType="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="band_5_95"
                    stackId="outer"
                    name="5th–95th %ile"
                    stroke="#38bdf8"
                    strokeOpacity={0.25}
                    fill="#38bdf8"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="base_p25"
                    stackId="inner"
                    stroke="none"
                    fill="transparent"
                    legendType="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="band_25_75"
                    stackId="inner"
                    name="25th–75th %ile"
                    stroke="#34d399"
                    strokeOpacity={0.35}
                    fill="#34d399"
                    fillOpacity={0.22}
                  />
                  <Line
                    type="monotone"
                    dataKey="p50"
                    name="Median (P50)"
                    stroke="#34d399"
                    strokeWidth={2.2}
                    dot={false}
                  />
                  <ReferenceLine
                    y={res.mec_ng_ml}
                    stroke="#fbbf24"
                    strokeDasharray="4 4"
                    label={{ value: `MEC ${res.mec_ng_ml}`, fill: "#fbbf24", fontSize: 10, position: "insideBottomRight" }}
                  />
                  <ReferenceLine
                    y={res.mtc_ng_ml}
                    stroke="#fb7185"
                    strokeDasharray="4 4"
                    label={{ value: `MTC ${res.mtc_ng_ml}`, fill: "#fb7185", fontSize: 10, position: "insideTopRight" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 7-Phenotype Special Populations Matrix */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-200">
                Special Populations &amp; Pharmacogenomics Matrix (Exact PBPK Runs)
              </h3>
              <span className="text-[10.5px] text-slate-400">Fold-change relative to Healthy Adult (70 kg)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/80 text-[10.5px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2">Population</th>
                    <th className="px-4 py-2">Category</th>
                    <th className="px-4 py-2">Cmax (ng/mL)</th>
                    <th className="px-4 py-2">AUC (ng·hr/mL)</th>
                    <th className="px-4 py-2">t½ (hr)</th>
                    <th className="px-4 py-2">AUC Fold</th>
                    <th className="px-4 py-2">Cmax Fold</th>
                    <th className="px-4 py-2">Flag</th>
                    <th className="px-4 py-2">Guidance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 tabular-nums">
                  {res.populations.map((row) => {
                    const cls =
                      row.risk_flag === "High Exposure"
                        ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                        : row.risk_flag === "Caution"
                        ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                        : row.risk_flag === "Low Exposure"
                        ? "bg-sky-500/15 border-sky-500/35 text-sky-200"
                        : "bg-emerald-500/15 border-emerald-500/35 text-emerald-200";
                    return (
                      <tr key={row.id} className={row.id === "healthy" ? "bg-slate-900/45 text-slate-100" : "text-slate-200"}>
                        <td className="px-4 py-2 font-semibold">{row.label}</td>
                        <td className="px-4 py-2 text-slate-400">{row.category}</td>
                        <td className="px-4 py-2">{row.cmax_ng_ml}</td>
                        <td className="px-4 py-2">{row.auc_ng_hr_ml}</td>
                        <td className="px-4 py-2">{row.t_half_hr ?? "—"}</td>
                        <td className="px-4 py-2 font-semibold">{row.auc_fold}×</td>
                        <td className="px-4 py-2">{row.cmax_fold}×</td>
                        <td className="px-4 py-2">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${cls}`}>
                            {row.risk_flag}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-slate-300">{row.dose_guidance}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
