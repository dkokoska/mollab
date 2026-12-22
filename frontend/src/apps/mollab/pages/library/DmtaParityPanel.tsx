import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, Sparkles, Target } from "lucide-react";
import {
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { IS_STANDALONE, mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DmtaParityEndpointSummary,
  DmtaParityResponse,
  DomainProfileId,
  ProjectRecord,
} from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  domainProfile: DomainProfileId;
  audience: AudienceMode;
  onOpenProfiler: (smiles: string, name: string) => void;
  onJumpToQsarStudio: () => void;
}

const VERDICT_BADGE: Record<string, { cls: string; label: string }> = {
  go: { cls: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200", label: "Calibrated" },
  caution: { cls: "bg-amber-500/15 border-amber-500/40 text-amber-200", label: "Moderate Drift" },
  stop: { cls: "bg-rose-500/15 border-rose-500/40 text-rose-200", label: "Mismatch" },
  insufficient: { cls: "bg-slate-800 border-slate-700 text-slate-300", label: "Low N" },
};

export const DmtaParityPanel: React.FC<Props> = ({
  projects,
  activeProjectId,
  domainProfile,
  audience,
  onOpenProfiler,
  onJumpToQsarStudio,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [projectId, setProjectId] = useState<number | "">(activeProjectId || "");
  const [useDemo, setUseDemo] = useState<boolean>(IS_STANDALONE);
  const [selectedEndpoint, setSelectedEndpoint] = useState<string>("");
  const [data, setData] = useState<DmtaParityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (activeProjectId !== undefined) setProjectId(activeProjectId || "");
  }, [activeProjectId]);

  const loadParity = useCallback(
    async (demoFlag: boolean, pid: number | "") => {
      setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.getDmtaParity({
          projectId: demoFlag ? "" : pid,
          endpoint: "all",
          useDemoBenchmark: demoFlag,
        });
        setData(res);
        setSelectedEndpoint((prev) => {
          if (prev && res.endpoints.some((e) => e.key === prev && e.n > 0)) return prev;
          const ordered = [...res.endpoints].sort((a, b) => {
            const prefA = a.domain === (isAgro ? "agro" : "pharma") ? 0 : a.domain === "both" ? 1 : 2;
            const prefB = b.domain === (isAgro ? "agro" : "pharma") ? 0 : b.domain === "both" ? 1 : 2;
            if ((b.n > 0 ? 1 : 0) !== (a.n > 0 ? 1 : 0)) return (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0);
            return prefA - prefB;
          });
          return ordered[0]?.key || res.recommended_endpoint || "logs";
        });
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load DMTA parity diagnostics.");
      } finally {
        setLoading(false);
      }
    },
    [isAgro]
  );

  useEffect(() => {
    void loadParity(useDemo, projectId);
  }, [useDemo, projectId, loadParity]);

  const orderedEndpoints = useMemo<DmtaParityEndpointSummary[]>(() => {
    if (!data) return [];
    return [...data.endpoints].sort((a, b) => {
      const rank = (d: string) => (d === (isAgro ? "agro" : "pharma") ? 0 : d === "both" ? 1 : 2);
      return rank(a.domain) - rank(b.domain);
    });
  }, [data, isAgro]);

  const activeEp = useMemo(
    () => orderedEndpoints.find((e) => e.key === selectedEndpoint) || orderedEndpoints[0] || null,
    [orderedEndpoints, selectedEndpoint]
  );

  const axisMeta = useMemo(() => {
    if (!activeEp || activeEp.points.length === 0) {
      return { min: -5, max: 0, diagLine: [] as Array<{ x: number; y: number; upper: number; lower: number }> };
    }
    const vals = activeEp.points.flatMap((p) => [p.plot_x, p.plot_y]);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const span = Math.max(0.5, rawMax - rawMin);
    const pad = Math.max(activeEp.tol_band * 0.6, span * 0.14);
    const min = Number((rawMin - pad).toFixed(2));
    const max = Number((rawMax + pad).toFixed(2));
    return {
      min,
      max,
      diagLine: [
        { x: min, y: min, upper: Number((min + activeEp.tol_band).toFixed(3)), lower: Number((min - activeEp.tol_band).toFixed(3)) },
        { x: max, y: max, upper: Number((max + activeEp.tol_band).toFixed(3)), lower: Number((max - activeEp.tol_band).toFixed(3)) },
      ],
    };
  }, [activeEp]);

  const verdictStyle = VERDICT_BADGE[activeEp?.verdict || "insufficient"] || VERDICT_BADGE.insufficient;

  return (
    <div className="space-y-4 text-xs">
      {/* Top Controls Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-400" />
            <div>
              <InfoTooltip term="dmta_parity_plot" showIcon>
                <h3 className="text-sm font-semibold text-slate-100">
                  DMTA Predicted vs. Measured Parity Dashboard
                </h3>
              </InfoTooltip>
              <p className="text-[11px] text-slate-400">
                Audit every wet-lab measurement against MolLab&apos;s in silico predictions (ESOL, ADMET-AI, Env-Fate) to spot drift and outliers
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setUseDemo(false)}
                className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                  !useDemo
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                Live Workspace
              </button>
              <button
                type="button"
                onClick={() => setUseDemo(true)}
                className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                  useDemo
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                Demo Benchmark (12 Compounds)
              </button>
            </div>

            {!useDemo && projects.length > 0 && (
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : "")}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.compound_count})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadParity(useDemo, projectId)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Endpoint Selector Pills */}
        {orderedEndpoints.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {orderedEndpoints.map((ep) => {
              const active = ep.key === activeEp?.key;
              return (
                <button
                  key={ep.key}
                  type="button"
                  onClick={() => setSelectedEndpoint(ep.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    active
                      ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-100 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <span>{ep.short_label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-mono ${
                      ep.n > 0 ? "bg-slate-800 text-cyan-200" : "bg-slate-900 text-slate-500"
                    }`}
                  >
                    n={ep.n}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}

        {!useDemo && data?.demo_available && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-cyan-950/35 border border-cyan-500/30 text-cyan-100 text-[11px]">
            <span>
              Your live workspace has {data.total_paired_points} paired measurement(s) so far. Log bench results in{" "}
              <strong>Bench</strong> or <strong>Wet-Lab Feedback Loop</strong>, or preview parity diagnostics right away.
            </span>
            <button
              type="button"
              onClick={() => setUseDemo(true)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              Load 12-Compound Benchmark
            </button>
          </div>
        )}
      </div>

      {/* Active Endpoint Analytics */}
      {activeEp && (
        <>
          {/* KPI Strip + Calibration Card */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              { label: "N Paired", value: String(activeEp.n), tone: "text-cyan-200" },
              { label: "R²", value: activeEp.r2 != null ? activeEp.r2.toFixed(2) : "—", tone: (activeEp.r2 ?? 0) >= 0.65 ? "text-emerald-300" : (activeEp.r2 ?? 0) >= 0.35 ? "text-amber-200" : "text-rose-300" },
              { label: "MAE", value: activeEp.mae != null ? activeEp.mae.toFixed(2) : "—", tone: "text-slate-100" },
              { label: "RMSE", value: activeEp.rmse != null ? activeEp.rmse.toFixed(2) : "—", tone: "text-slate-100" },
              { label: "Bias (M−P)", value: activeEp.bias != null ? `${activeEp.bias >= 0 ? "+" : ""}${activeEp.bias.toFixed(2)}` : "—", tone: "text-slate-200" },
              { label: `Within ${activeEp.tol_label}`, value: activeEp.pct_within_band != null ? `${activeEp.pct_within_band.toFixed(0)}%` : "—", tone: (activeEp.pct_within_band ?? 0) >= 75 ? "text-emerald-300" : "text-amber-200" },
              { label: "Outliers", value: String(activeEp.outlier_count), tone: activeEp.outlier_count > 0 ? "text-rose-300" : "text-emerald-300" },
            ].map((k) => (
              <div key={k.label} className="bg-[#0d1424] border border-slate-800 rounded-xl px-3 py-2">
                <div className="text-[10px] text-slate-400 truncate">{k.label}</div>
                <div className={`text-sm font-bold tabular-nums mt-0.5 ${k.tone}`}>{k.value}</div>
              </div>
            ))}
          </div>

          <div className={`border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 ${verdictStyle.cls}`}>
            <div className="space-y-1 flex-1 min-w-[240px]">
              <div className="flex items-center gap-2">
                {activeEp.verdict === "go" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="font-semibold">{activeEp.label}</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-950/50 border border-current/30 text-[10px] font-semibold">
                  {verdictStyle.label}
                </span>
                <span className="text-[10px] opacity-80">
                  {data?.mode === "demo_benchmark" ? "BENCHMARK DEMO" : "LIVE WORKSPACE"}
                </span>
              </div>
              {audience !== "chemist" && (
                <p className="text-[11px] leading-relaxed">{activeEp.calibration_hint}</p>
              )}
              {audience !== "plain" && (
                <p className="text-[10.5px] font-mono opacity-85">
                  Source: {activeEp.pred_source} · Scale: {activeEp.scale} ({activeEp.unit}) · Corridor: {activeEp.tol_label}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onJumpToQsarStudio}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/50 text-violet-100 font-semibold whitespace-nowrap"
              >
                Train / Retrain QSAR
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <SaveToNotebookButton
                entryKey={`dmta-parity-${data?.mode || "live"}-${activeEp.key}`}
                buildPayload={() => ({
                  project_id: projectId ? Number(projectId) : null,
                  category: "lab_note",
                  title: `DMTA Parity Audit — ${activeEp.label} (${data?.mode === "demo_benchmark" ? "Benchmark" : "Live"})`,
                  content: [
                    `### ${activeEp.label} (${activeEp.pred_source})`,
                    `- **Verdict:** ${verdictStyle.label} (n=${activeEp.n}, R²=${activeEp.r2 ?? "—"}, MAE=${activeEp.mae ?? "—"}, RMSE=${activeEp.rmse ?? "—"}, Bias=${activeEp.bias ?? "—"})`,
                    `- **Within ${activeEp.tol_label}:** ${activeEp.pct_within_band ?? "—"}% · **Outliers:** ${activeEp.outlier_count}`,
                    `- **Guidance:** ${activeEp.calibration_hint}`,
                  ].join("\n"),
                  tags: ["dmta", "parity", activeEp.key],
                })}
              />
            </div>
          </div>

          {/* Plot + Residual Audit Table */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Parity Plot — {activeEp.scale === "log10" ? `log10(${activeEp.unit})` : activeEp.unit}
                </h4>
                <span className="text-[10px] text-slate-400">
                  Click any dot to inspect in Profiler
                </span>
              </div>

              {activeEp.points.length === 0 ? (
                <div className="h-[290px] flex flex-col items-center justify-center text-slate-500 gap-2">
                  <span>No paired points for {activeEp.label} in this dataset.</span>
                </div>
              ) : (
                <div className="h-[290px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart margin={{ top: 24, right: 20, bottom: 20, left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        type="number"
                        dataKey="plot_x"
                        domain={[axisMeta.min, axisMeta.max]}
                        name="Predicted"
                        stroke="#94a3b8"
                        fontSize={10}
                        label={{ value: `Predicted (${activeEp.scale === "log10" ? "log10" : activeEp.unit})`, position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 10 }}
                      />
                      <YAxis
                        type="number"
                        dataKey="plot_y"
                        domain={[axisMeta.min, axisMeta.max]}
                        name="Measured"
                        stroke="#94a3b8"
                        fontSize={10}
                        label={{ value: `Measured`, angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 10 }}
                      />
                      <RechartsTooltip
                        cursor={{ strokeDasharray: "3 3" }}
                        contentStyle={{ backgroundColor: "#0b1120", borderColor: "#334155", fontSize: "11px" }}
                        formatter={(val: any, name: any) => [typeof val === "number" ? val.toFixed(3) : val, name]}
                        labelFormatter={(_lbl, payload) => {
                          const p = payload?.find((it) => it?.payload?.name)?.payload;
                          return p ? `${p.name} (Meas ${p.measured} vs Pred ${p.predicted})` : "";
                        }}
                      />
                      <Line
                        data={axisMeta.diagLine}
                        type="linear"
                        dataKey="y"
                        stroke="#94a3b8"
                        strokeDasharray="5 5"
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                        name="y = x (Parity)"
                      />
                      <Line
                        data={axisMeta.diagLine}
                        type="linear"
                        dataKey="upper"
                        stroke="#38bdf8"
                        strokeDasharray="2 4"
                        strokeOpacity={0.55}
                        dot={false}
                        isAnimationActive={false}
                        name={`+${activeEp.tol_label}`}
                      />
                      <Line
                        data={axisMeta.diagLine}
                        type="linear"
                        dataKey="lower"
                        stroke="#38bdf8"
                        strokeDasharray="2 4"
                        strokeOpacity={0.55}
                        dot={false}
                        isAnimationActive={false}
                        name={`−${activeEp.tol_label}`}
                      />
                      <Scatter
                        data={activeEp.points}
                        onClick={(entry: any) => {
                          const pt = entry?.payload ?? entry;
                          if (pt?.smiles) onOpenProfiler(pt.smiles, pt.name);
                        }}
                        name="Compounds"
                      >
                        {activeEp.points.map((pt, i) => (
                          <Cell
                            key={`${pt.id}-${i}`}
                            fill={pt.is_outlier ? "#fb7185" : pt.within_band ? "#34d399" : "#fbbf24"}
                            stroke="#0f172a"
                            strokeWidth={1.2}
                            cursor="pointer"
                          />
                        ))}
                      </Scatter>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Within {activeEp.tol_label}</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" /> Moderate drift</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-400" /> Flagged outlier</span>
              </div>
            </div>

            <div className="xl:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2 overflow-hidden">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Residual &amp; Outlier Audit ({activeEp.points.length})
              </h4>
              <div className="overflow-x-auto max-h-[315px] overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-900 text-slate-400 uppercase text-[9.5px] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">Compound</th>
                      <th className="px-2 py-2 text-right">Measured</th>
                      <th className="px-2 py-2 text-right">Predicted</th>
                      <th className="px-2 py-2 text-right">Residual</th>
                      <th className="px-2 py-2 text-right">Fold Err</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 tabular-nums">
                    {activeEp.points.map((pt, i) => (
                      <tr key={`${pt.id}-${i}`} className="hover:bg-slate-900/60">
                        <td className="px-2.5 py-2 font-medium text-slate-100 whitespace-nowrap">
                          {pt.name}
                        </td>
                        <td className="px-2 py-2 text-right text-cyan-200">{pt.measured}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{pt.predicted}</td>
                        <td className={`px-2 py-2 text-right font-mono ${pt.is_outlier ? "text-rose-300" : pt.within_band ? "text-emerald-300" : "text-amber-200"}`}>
                          {pt.residual >= 0 ? "+" : ""}{pt.residual.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right text-slate-300">
                          {pt.fold_error != null ? `${pt.fold_error.toFixed(2)}×` : "—"}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          {pt.is_outlier ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[9.5px] font-semibold">
                              Outlier
                            </span>
                          ) : pt.within_band ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[9.5px] font-semibold">
                              In Band
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[9.5px] font-semibold">
                              Drift
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenProfiler(pt.smiles, pt.name)}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                          >
                            Profile
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
