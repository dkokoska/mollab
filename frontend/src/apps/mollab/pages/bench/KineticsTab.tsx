import React, { useCallback, useEffect, useState } from "react";
import { Activity, Check, Database, Play, Upload } from "lucide-react";
import {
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
import type { BenchKineticsResponse, BenchPresetsResponse } from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  audience: AudienceMode;
  presets: BenchPresetsResponse["kinetics"];
  onLibraryChanged?: () => void;
}

export const KineticsTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  audience,
  presets,
  onLibraryChanged,
}) => {
  const [modelType, setModelType] = useState<"ic50_4pl" | "michaelis_menten" | "arrhenius">("ic50_4pl");
  const [xUnit, setXUnit] = useState("nM");
  const [yUnit, setYUnit] = useState("% Activity");
  const [csvText, setCsvText] = useState(
    "conc,response\n0.1,99.1\n0.3,97.4\n1.0,93.2\n3.0,81.5\n10.0,58.0\n30.0,31.2\n100.0,14.8\n300.0,7.1\n1000.0,4.8"
  );
  const [secondaryView, setSecondaryView] = useState(false);
  const [res, setRes] = useState<BenchKineticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savingLib, setSavingLib] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);

  const runFit = useCallback(
    async (mt: "ic50_4pl" | "michaelis_menten" | "arrhenius", csvStr: string, xu: string, yu: string) => {
      setLoading(true);
      setErr(null);
      setSavedMsg(null);
      try {
        const data = await mollabApi.fitBenchKinetics({
          model_type: mt,
          csv_text: csvStr,
          x_unit: xu,
          y_unit: yu,
        });
        setRes(data);
        setSecondaryView(false);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Curve fit failed.");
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
      setModelType(p0.model_type);
      setXUnit(p0.x_unit);
      setYUnit(p0.y_unit);
      setCsvText(p0.csv_text);
      setSeeded(true);
      void runFit(p0.model_type, p0.csv_text, p0.x_unit, p0.y_unit);
    } else {
      setSeeded(true);
      void runFit(modelType, csvText, xUnit, yUnit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets]);

  const handleWriteBack = async () => {
    if (!res?.library_writeback || savingLib) return;
    setSavingLib(true);
    setSavedMsg(null);
    setErr(null);
    try {
      const wb = res.library_writeback;
      await mollabApi.attachCompoundExperimental({
        project_id: typeof activeProjectId === "number" ? activeProjectId : null,
        smiles: activeSmiles,
        name: activeName,
        experimental: {
          ...(wb.ic50_nm != null ? { ic50_nm: wb.ic50_nm } : {}),
          ...(wb.pic50 != null ? { pic50: wb.pic50 } : {}),
          ...(wb.km_um != null ? { km_um: wb.km_um } : {}),
        },
        tags: [res.model_type === "ic50_4pl" ? "bench-ic50" : "bench-kinetics"],
        notes: res.chemist_detail,
      });
      setSavedMsg(
        wb.ic50_nm != null
          ? `Wrote measured IC50 = ${wb.ic50_nm} nM to Project Library card (${activeName}).`
          : `Wrote measured Km = ${wb.km_um} µM to Project Library card (${activeName}).`
      );
      onLibraryChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save kinetic potency to library.");
    } finally {
      setSavingLib(false);
    }
  };

  const renderChart = () => {
    if (!res) return null;
    if (res.model_type === "ic50_4pl") {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={res.curve_points} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              type="number"
              dataKey="log_x"
              domain={["dataMin", "dataMax"]}
              stroke="#94a3b8"
              tick={{ fontSize: 11 }}
              tickFormatter={(v: number) => {
                const raw = 10 ** v;
                return raw >= 1 ? raw.toFixed(0) : raw.toPrecision(1);
              }}
              label={{ value: `Conc (${res.x_unit}, log scale)`, position: "insideBottom", offset: -5, fill: "#94a3b8", fontSize: 11 }}
            />
            <YAxis
              stroke="#94a3b8"
              tick={{ fontSize: 11 }}
              label={{ value: res.y_unit, angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px", borderRadius: "8px" }}
              labelFormatter={(v) => `Conc ≈ ${(10 ** Number(v)).toPrecision(3)} ${res.x_unit}`}
            />
            <Line type="monotone" dataKey="y_fit" stroke="#f59e0b" strokeWidth={2.3} dot={false} name="4PL Fit" />
            <Scatter data={res.points} dataKey="y" fill="#38bdf8" name="Measured Response" />
          </ComposedChart>
        </ResponsiveContainer>
      );
    }
    if (res.model_type === "michaelis_menten" && secondaryView && res.lineweaver_burk) {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={res.lineweaver_burk} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              type="number"
              dataKey="inv_s"
              stroke="#94a3b8"
              tick={{ fontSize: 11 }}
              label={{ value: `1 / [S] (1/${res.x_unit})`, position: "insideBottom", offset: -5, fill: "#94a3b8", fontSize: 11 }}
            />
            <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px", borderRadius: "8px" }} />
            <Line type="linear" dataKey="fit_inv_v" stroke="#a78bfa" strokeWidth={2} dot={false} name="Lineweaver-Burk Fit" />
            <Scatter data={res.lineweaver_burk} dataKey="inv_v" fill="#38bdf8" name="1 / v Observed" />
          </ComposedChart>
        </ResponsiveContainer>
      );
    }
    if (res.model_type === "arrhenius" && secondaryView) {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={res.curve_points} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              type="number"
              dataKey="inv_t_1000"
              domain={["dataMin", "dataMax"]}
              stroke="#94a3b8"
              tick={{ fontSize: 11 }}
              label={{ value: "1000 / T (K⁻¹)", position: "insideBottom", offset: -5, fill: "#94a3b8", fontSize: 11 }}
            />
            <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px", borderRadius: "8px" }} />
            <Line type="linear" dataKey="fit_ln_k" stroke="#f43f5e" strokeWidth={2} dot={false} name="ln(k) Linear Fit" />
            <Scatter data={res.points} dataKey="ln_k" fill="#38bdf8" name="ln(k) Observed" />
          </ComposedChart>
        </ResponsiveContainer>
      );
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={res.curve_points} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis
            type="number"
            dataKey="x"
            domain={["dataMin", "dataMax"]}
            stroke="#94a3b8"
            tick={{ fontSize: 11 }}
            label={{ value: res.x_unit, position: "insideBottom", offset: -5, fill: "#94a3b8", fontSize: 11 }}
          />
          <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px", borderRadius: "8px" }} />
          <Line type="monotone" dataKey="y_fit" stroke="#34d399" strokeWidth={2.2} dot={false} name="Fitted Curve" />
          <Scatter data={res.points} dataKey="y" fill="#38bdf8" name="Observed" />
        </ComposedChart>
      </ResponsiveContainer>
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Activity className="w-4 h-4 text-amber-400" />
            <span>Nonlinear Kinetics &amp; Dose–Response Curve Fitter (SciPy TRF)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setModelType(p.model_type);
                  setXUnit(p.x_unit);
                  setYUnit(p.y_unit);
                  setCsvText(p.csv_text);
                  void runFit(p.model_type, p.csv_text, p.x_unit, p.y_unit);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11px] transition ${
                  modelType === p.model_type
                    ? "bg-amber-500/15 border-amber-400/50 text-amber-200 font-semibold"
                    : "bg-slate-900 border-slate-700 text-slate-200 hover:border-amber-500/40"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Assay Data (`x, y` CSV / TSV)</span>
              <label className="inline-flex items-center gap-1 cursor-pointer text-amber-300 hover:text-amber-200">
                <Upload className="w-3 h-3" />
                <span>Upload CSV</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    const text = await f.text();
                    setCsvText(text);
                    void runFit(modelType, text, xUnit, yUnit);
                  }}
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
                <label className="text-[10.5px] text-slate-400 block mb-1">Kinetic Model</label>
                <select
                  value={modelType}
                  onChange={(e) => setModelType(e.target.value as "ic50_4pl" | "michaelis_menten" | "arrhenius")}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                >
                  <option value="ic50_4pl">4PL Dose-Response IC50</option>
                  <option value="michaelis_menten">Michaelis-Menten</option>
                  <option value="arrhenius">Arrhenius Stability</option>
                </select>
              </div>
              <div>
                <label className="text-[10.5px] text-slate-400 block mb-1">X Unit</label>
                <input
                  type="text"
                  value={xUnit}
                  onChange={(e) => setXUnit(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-slate-400 block mb-1">Y Unit</label>
                <input
                  type="text"
                  value={yUnit}
                  onChange={(e) => setYUnit(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
              {res?.library_writeback && (
                <button
                  type="button"
                  disabled={savingLib}
                  onClick={() => void handleWriteBack()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-xs font-semibold disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    {savingLib
                      ? "Saving..."
                      : res.model_type === "ic50_4pl"
                      ? "Write IC50 to Project Library"
                      : "Write Km to Project Library"}
                  </span>
                </button>
              )}
              {res && (
                <SaveToNotebookButton
                  entryKey={`bench-kinetics-${res.model_type}-${res.r_squared}`}
                  buildPayload={() => ({
                    title: `${res.secondary_label} (${activeName}) · R² ${res.r_squared}`,
                    content: `${res.plain_english}\n\n${res.chemist_detail}`,
                    category: "lab_note",
                    status: res.r_squared >= 0.95 ? "validated" : "active_hypothesis",
                    active_smiles: activeSmiles,
                    active_name: activeName,
                    project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                    tags: ["bench-kinetics", res.model_type],
                    metrics: Object.entries(res.params)
                      .slice(0, 4)
                      .map(([k, v]) => ({ label: k, value: String(v ?? "n/a") })),
                  })}
                />
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void runFit(modelType, csvText, xUnit, yUnit)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{loading ? "Fitting..." : "Fit Nonlinear Model"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{err}</div>
      )}
      {savedMsg && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/35 rounded-xl px-3 py-2">
          <Check className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      {res && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {Object.entries(res.params).map(([k, v]) => (
              <div key={k} className="bg-[#0d1424] border border-slate-800 rounded-xl p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">{k.replace(/_/g, " ")}</div>
                <div className="text-sm font-bold font-mono text-amber-300">{v != null ? String(v) : "n/a"}</div>
              </div>
            ))}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">R² / RMSE</div>
              <div className="text-sm font-bold font-mono text-emerald-300">
                {res.r_squared} / {res.rmse}
              </div>
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
            {(audience === "dual" || audience === "plain") && (
              <p className="text-xs text-slate-200 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-amber-300 font-semibold mr-1.5">Plain English:</span>
                {res.plain_english}
              </p>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <p className="text-[11px] font-mono text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-cyan-300 font-semibold mr-1.5">Chemist Detail:</span>
                {res.chemist_detail}
              </p>
            )}
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                {res.secondary_label}
              </h3>
              {(res.model_type === "michaelis_menten" || res.model_type === "arrhenius") && (
                <button
                  type="button"
                  onClick={() => setSecondaryView((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-200 font-semibold"
                >
                  {secondaryView
                    ? "Show Direct Nonlinear Plot"
                    : res.model_type === "michaelis_menten"
                    ? "Toggle Lineweaver-Burk (1/v vs 1/[S])"
                    : "Toggle Arrhenius Plot (ln k vs 1000/T)"}
                </button>
              )}
            </div>
            <div className="h-[280px] w-full">{renderChart()}</div>
          </div>
        </>
      )}
    </div>
  );
};
