import React, { useCallback, useEffect, useState } from "react";
import { LineChart as LineChartIcon, Play, Upload } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { BenchCalibrationResponse, BenchPresetsResponse } from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  audience: AudienceMode;
  presets: BenchPresetsResponse["calibration"];
}

export const CalibrationTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  audience,
  presets,
}) => {
  const [csvText, setCsvText] = useState<string>(
    "conc,signal,sample\n0,0.4,Blank-1\n0,0.6,Blank-2\n0,0.5,Blank-3\n5,12.8,Std-5uM\n10,25.2,Std-10uM\n25,63.1,Std-25uM\n50,126.4,Std-50uM\n100,251.9,Std-100uM"
  );
  const [weighting, setWeighting] = useState<"none" | "1/x" | "1/x2">("none");
  const [concUnit, setConcUnit] = useState("µM");
  const [signalUnit, setSignalUnit] = useState("mAU·s");
  const [unknownText, setUnknownText] = useState("38.4, 215.0, 4.1");
  const [res, setRes] = useState<BenchCalibrationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);

  const runFit = useCallback(
    async (
      csvStr: string,
      w: "none" | "1/x" | "1/x2",
      cu: string,
      su: string,
      unkStr: string
    ) => {
      setLoading(true);
      setErr(null);
      const unknown_signals = unkStr
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
      try {
        const data = await mollabApi.fitBenchCalibration({
          csv_text: csvStr,
          weighting: w,
          conc_unit: cu,
          signal_unit: su,
          unknown_signals,
        });
        setRes(data);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to fit calibration curve.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (seeded) return;
    if (presets.length > 0) {
      const p0 = presets[0];
      setCsvText(p0.csv_text);
      setWeighting(p0.weighting);
      setConcUnit(p0.conc_unit);
      setSignalUnit(p0.signal_unit);
      const unk = (p0.unknown_signals || []).join(", ");
      setUnknownText(unk);
      setSeeded(true);
      void runFit(p0.csv_text, p0.weighting, p0.conc_unit, p0.signal_unit, unk);
    } else {
      setSeeded(true);
      void runFit(csvText, weighting, concUnit, signalUnit, unknownText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets]);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    void runFit(text, weighting, concUnit, signalUnit, unknownText);
  };

  const chartData = res
    ? [
        ...res.curve_points.map((cp) => ({
          x: cp.x,
          y_fit: cp.y_fit,
          ci_band: [cp.ci_low, cp.ci_high],
        })),
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <LineChartIcon className="w-4 h-4 text-emerald-400" />
            <span>Analytical Calibration Standards &amp; ICH Q2(R1) LOD / LOQ</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  const unk = (p.unknown_signals || []).join(", ");
                  setCsvText(p.csv_text);
                  setWeighting(p.weighting);
                  setConcUnit(p.conc_unit);
                  setSignalUnit(p.signal_unit);
                  setUnknownText(unk);
                  void runFit(p.csv_text, p.weighting, p.conc_unit, p.signal_unit, unk);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-700 hover:border-emerald-500/40 text-[11px] text-slate-200"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Standards CSV / TSV (`conc, signal, sample`)</span>
              <label className="inline-flex items-center gap-1 cursor-pointer text-cyan-300 hover:text-cyan-200">
                <Upload className="w-3 h-3" />
                <span>Upload CSV</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-mono text-slate-100"
            />
          </div>

          <div className="lg:col-span-6 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10.5px] text-slate-400 block mb-1">Regression Weighting</label>
                <select
                  value={weighting}
                  onChange={(e) => setWeighting(e.target.value as "none" | "1/x" | "1/x2")}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                >
                  <option value="none">Unweighted (OLS)</option>
                  <option value="1/x">1 / x Weighted</option>
                  <option value="1/x2">1 / x² Weighted (LC-MS)</option>
                </select>
              </div>
              <div>
                <label className="text-[10.5px] text-slate-400 block mb-1">Conc Unit</label>
                <input
                  type="text"
                  value={concUnit}
                  onChange={(e) => setConcUnit(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-slate-400 block mb-1">Signal Unit</label>
                <input
                  type="text"
                  value={signalUnit}
                  onChange={(e) => setSignalUnit(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="text-[10.5px] text-slate-400 block mb-1">
                Unknown Sample Signals to Back-Calculate (comma-separated)
              </label>
              <input
                type="text"
                value={unknownText}
                onChange={(e) => setUnknownText(e.target.value)}
                placeholder="e.g. 38.4, 215.0, 4.1"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {res && (
                <SaveToNotebookButton
                  entryKey={`bench-cal-${res.r_squared}-${res.lod}`}
                  buildPayload={() => ({
                    title: `Analytical Calibration (${res.weighting}): R² ${res.r_squared} · LOD ${res.lod} ${res.conc_unit}`,
                    content: `${res.plain_english}\n\n${res.chemist_detail}`,
                    category: "lab_note",
                    status: res.r_squared >= 0.99 ? "validated" : "active_hypothesis",
                    active_smiles: activeSmiles,
                    active_name: activeName,
                    project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                    tags: ["calibration", "lod-loq", "ich-q2"],
                    metrics: [
                      { label: "R²", value: String(res.r_squared) },
                      { label: "LOD", value: `${res.lod} ${res.conc_unit}` },
                      { label: "LOQ", value: `${res.loq} ${res.conc_unit}` },
                    ],
                  })}
                />
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void runFit(csvText, weighting, concUnit, signalUnit, unknownText)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{loading ? "Fitting..." : "Fit Standard Curve"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">
          {err}
        </div>
      )}

      {res && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Goodness (R²)</div>
              <div className="text-lg font-bold font-mono text-emerald-300">{res.r_squared.toFixed(5)}</div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Slope (Sensitivity)</div>
              <div className="text-sm font-bold font-mono text-slate-100">{res.slope.toPrecision(4)}</div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">ICH LOD (3.3σ/S)</div>
              <div className="text-sm font-bold font-mono text-sky-300">
                {res.lod.toPrecision(4)} {res.conc_unit}
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">ICH LOQ (10σ/S)</div>
              <div className="text-sm font-bold font-mono text-amber-300">
                {res.loq.toPrecision(4)} {res.conc_unit}
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Sigma Basis</div>
              <div className="text-[11px] font-medium text-slate-200 leading-snug">{res.sigma_source}</div>
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            {(audience === "dual" || audience === "plain") && (
              <p className="text-xs text-slate-200 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-emerald-300 font-semibold mr-1.5">Plain English:</span>
                {res.plain_english}
              </p>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <p className="text-[11px] font-mono text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-amber-300 font-semibold mr-1.5">Chemist Detail:</span>
                {res.chemist_detail}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Standard Curve &amp; 95% Confidence Band
              </h3>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      label={{ value: `Conc (${res.conc_unit})`, position: "insideBottom", offset: -4, fill: "#94a3b8", fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      label={{ value: res.signal_unit, angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b1426",
                        borderColor: "#334155",
                        fontSize: "11px",
                        borderRadius: "8px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="ci_band"
                      stroke="none"
                      fill="#10b981"
                      fillOpacity={0.14}
                      name="95% CI Band"
                    />
                    <Line
                      type="monotone"
                      dataKey="y_fit"
                      stroke="#10b981"
                      strokeWidth={2}
                      dot={false}
                      name="Fitted Line"
                    />
                    <Scatter
                      data={res.points.map((p) => ({ x: p.conc, y: p.signal, name: p.label }))}
                      dataKey="y"
                      fill="#38bdf8"
                      name="Standards"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-5 space-y-4">
              {res.unknowns.length > 0 && (
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Unknown Sample Quantitation
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-1 pr-2">Sample</th>
                          <th className="py-1 pr-2">Signal</th>
                          <th className="py-1 pr-2">Calc ({res.conc_unit})</th>
                          <th className="py-1">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {res.unknowns.map((u) => (
                          <tr key={u.sample} className="border-b border-slate-900 text-slate-200">
                            <td className="py-1.5 pr-2 font-semibold">{u.sample}</td>
                            <td className="py-1.5 pr-2 font-mono">{u.signal}</td>
                            <td className="py-1.5 pr-2 font-mono text-sky-300">
                              {u.calc_conc.toPrecision(4)} ± {u.ci_95.toPrecision(2)}
                            </td>
                            <td className="py-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  u.status.startsWith("Quantifiable")
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-amber-500/15 text-amber-300"
                                }`}
                              >
                                {u.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Standard Residuals &amp; % Recovery
                </h3>
                <div className="max-h-[200px] overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1 pr-2">Standard</th>
                        <th className="py-1 pr-2">Nom</th>
                        <th className="py-1 pr-2">Obs</th>
                        <th className="py-1">Rec %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {res.points.map((pt, i) => (
                        <tr key={`${pt.label}-${i}`} className="border-b border-slate-900 text-slate-300">
                          <td className="py-1 pr-2 truncate max-w-[110px]">{pt.label}</td>
                          <td className="py-1 pr-2 font-mono">{pt.conc}</td>
                          <td className="py-1 pr-2 font-mono">{pt.signal}</td>
                          <td className="py-1 font-mono text-emerald-300">
                            {pt.recovery_pct != null ? `${pt.recovery_pct}%` : "Blank"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
