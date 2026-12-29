import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Beaker,
  Brain,
  CheckCircle2,
  FlaskConical,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import { WorkbenchDecisionStrip } from "./WorkbenchDecisionStrip";
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../api";
import { SaveToNotebookButton } from "./SaveToNotebookButton";
import type {
  QsarBatchPredictResponse,
  QsarModelDetailResponse,
  QsarOofRecord,
} from "../types";
import { SafeSvg } from "./SafeSvg";

interface Props {
  modelId: number;
  activeSmiles: string;
  activeName: string;
  audience?: "dual" | "plain" | "chemist";
  onOpenProfiler: (smiles: string, name: string) => void;
  onClose?: () => void;
}

export const QsarInspectorPanel: React.FC<Props> = ({
  modelId,
  activeSmiles,
  activeName,
  audience = "dual",
  onOpenProfiler,
  onClose,
}) => {
  const [detail, setDetail] = useState<QsarModelDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [predictText, setPredictText] = useState(() =>
    activeSmiles ? `${activeName ? `${activeName},` : ""}${activeSmiles}` : ""
  );
  const [predictBusy, setPredictBusy] = useState(false);
  const [predictErr, setPredictErr] = useState<string | null>(null);
  const [predictRes, setPredictRes] = useState<QsarBatchPredictResponse | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr(null);
    setPredictRes(null);
    setPredictErr(null);
    void (async () => {
      try {
        const res = await mollabApi.getQsarModelDetail(modelId);
        if (active) setDetail(res);
      } catch (e) {
        if (active) setErr(e instanceof Error ? e.message : "Failed to load QSAR diagnostics");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [modelId]);

  const parityBounds = useMemo(() => {
    const recs = detail?.oof_records ?? [];
    if (recs.length === 0) return { min: 0, max: 1 };
    let lo = recs[0].observed;
    let hi = recs[0].observed;
    for (const r of recs) {
      lo = Math.min(lo, r.observed, r.oof_pred);
      hi = Math.max(hi, r.observed, r.oof_pred);
    }
    const pad = Math.max(0.25, (hi - lo) * 0.08);
    return {
      min: Number((lo - pad).toFixed(2)),
      max: Number((hi + pad).toFixed(2)),
    };
  }, [detail]);

  const classSummary = useMemo(() => {
    if (!detail || detail.task_type !== "classification") return null;
    const pos = detail.oof_records.filter((r) => r.observed >= 0.5);
    const neg = detail.oof_records.filter((r) => r.observed < 0.5);
    const meanPos = pos.length
      ? pos.reduce((s, r) => s + r.oof_pred, 0) / pos.length
      : null;
    const meanNeg = neg.length
      ? neg.reduce((s, r) => s + r.oof_pred, 0) / neg.length
      : null;
    return {
      posCount: pos.length,
      negCount: neg.length,
      meanPos,
      meanNeg,
    };
  }, [detail]);

  const handlePredict = async () => {
    const lines = predictText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 200);
    if (lines.length === 0) {
      setPredictErr("Enter one or more SMILES (or Name,SMILES lines).");
      return;
    }
    const items = lines.map((line, i) => {
      const comma = line.lastIndexOf(",");
      if (comma > 0) {
        return {
          name: line.slice(0, comma).trim() || `Query-${i + 1}`,
          smiles: line.slice(comma + 1).trim(),
        };
      }
      const tab = line.indexOf("\t");
      if (tab > 0) {
        return {
          name: line.slice(0, tab).trim() || `Query-${i + 1}`,
          smiles: line.slice(tab + 1).trim(),
        };
      }
      return { name: `Query-${i + 1}`, smiles: line };
    });

    setPredictBusy(true);
    setPredictErr(null);
    try {
      const res = await mollabApi.predictWithQsar(modelId, { items, render_svg: true });
      setPredictRes(res);
    } catch (e) {
      setPredictErr(e instanceof Error ? e.message : "Prediction failed");
    } finally {
      setPredictBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-slate-900/80 border border-violet-500/35 rounded-xl p-4 text-xs text-violet-200">
        Loading QSAR model diagnostics & OOF parity records...
      </div>
    );
  }

  if (err || !detail) {
    return (
      <div className="bg-slate-900/80 border border-rose-500/35 rounded-xl p-3.5 text-xs text-rose-300 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{err || "Unable to inspect QSAR model."}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 px-2 py-0.5 rounded bg-slate-950 border border-slate-800"
          >
            Close
          </button>
        )}
      </div>
    );
  }

  const isCls = detail.task_type === "classification";
  const units = detail.target_units ? ` ${detail.target_units}` : "";

  return (
    <div className="bg-slate-900/80 border border-violet-500/40 rounded-xl p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Brain className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-bold text-slate-100">{detail.name}</span>
          {detail.target_name && (
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10.5px] text-cyan-200">
              {detail.target_name}
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold ${
              isCls
                ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                : "bg-violet-500/15 border-violet-500/40 text-violet-200"
            }`}
          >
            {isCls ? "Binary Classification" : "Regression"}
            {detail.target_units ? ` (${detail.target_units})` : ""}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10.5px] text-slate-300">
            n={detail.n_train} · {detail.n_scaffolds ?? "?"} Murcko scaffolds ·{" "}
            {detail.featurizer_key || "morgan_physchem"}
            {detail.best_ridge_alpha != null ? ` · α=${detail.best_ridge_alpha}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <SaveToNotebookButton
            entryKey={`qsar:${detail.id}:${detail.n_train}:${detail.r2_scaffold_cv ?? detail.r2_cv}`}
            buildPayload={() => {
              const scafVal = isCls ? detail.roc_auc_scaffold_cv : detail.r2_scaffold_cv;
              const randVal = isCls ? (detail.roc_auc_cv ?? detail.r2_cv) : detail.r2_cv;
              const topF = detail.top_features?.[0];
              return {
                title: `QSAR Model Snapshot: ${detail.name} (n=${detail.n_train})`,
                category: "lab_note",
                status:
                  (randVal ?? 0) >= 0.65 && (scafVal == null || scafVal >= 0.45)
                    ? "validated"
                    : "active_hypothesis",
                active_smiles: activeSmiles,
                active_name: activeName,
                tags: ["qsar", detail.featurizer_key || "morgan_physchem", detail.task_type || "regression"],
                molecules: activeSmiles ? [{ smiles: activeSmiles, name: activeName || "Active Molecule", role: "Lead" }] : [],
                metrics: [
                  { label: isCls ? "Random AUC" : "Random R²", value: `${randVal ?? "—"}`, tone: (randVal ?? 0) >= 0.65 ? "emerald" : "amber" },
                  { label: isCls ? "Scaffold AUC" : "Scaffold R²", value: `${scafVal ?? "—"}`, tone: (scafVal ?? 0) >= 0.45 ? "emerald" : "amber" },
                  { label: "Training Rows", value: `${detail.n_train} (${detail.n_scaffolds ?? "?"} scaf)`, tone: "cyan" },
                  { label: "Top Driver", value: topF ? `${topF.label} (${Math.round(topF.importance * 100)}%)` : "—", tone: "slate" },
                ],
                content: `## QSAR Validation Summary — ${detail.name}\n\n- **Endpoint:** ${detail.target_name || "Custom"} (${isCls ? "Classification" : "Regression"}${units})\n- **Random CV:** ${randVal ?? "—"} | **Murcko Scaffold CV:** ${scafVal ?? "—"} | **RMSE:** ${detail.rmse_cv ?? "—"}\n- **Top Drivers:** ${
                  (detail.top_features || [])
                    .slice(0, 5)
                    .map((f) => `${f.label} (${(f.importance * 100).toFixed(1)}%)`)
                    .join(", ") || "n/a"
                }`,
              };
            }}
          />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
              Close Inspector
            </button>
          )}
        </div>
      </div>

      {/* Model Quality Verdict & Dual-Audience Brief */}
      {(() => {
        const primary = isCls ? (detail.roc_auc_cv ?? detail.r2_cv ?? 0) : (detail.r2_cv ?? 0);
        const scaf = isCls ? detail.roc_auc_scaffold_cv : detail.r2_scaffold_cv;
        const verdict: "go" | "caution" | "stop" = isCls
          ? primary >= 0.8 && (scaf == null || scaf >= 0.7)
            ? "go"
            : primary >= 0.65
            ? "caution"
            : "stop"
          : primary >= 0.65 && (scaf == null || scaf >= 0.45)
          ? "go"
          : primary >= 0.35
          ? "caution"
          : "stop";
        const verdictLabel =
          verdict === "go"
            ? "Strong Predictor"
            : verdict === "caution"
            ? "Moderate — Watch Outliers"
            : "Early / Low Confidence";

        const topDriver = detail.top_features?.[0];
        const driverPct = topDriver ? Math.round(topDriver.importance * 1000) / 10 : null;
        const smallNNote =
          detail.n_train < 25
            ? `Trained on only ${detail.n_train} compounds across ${detail.n_scaffolds ?? "?"} chemical scaffolds, so predictions on brand-new scaffolds remain exploratory until more measurements are added.`
            : `Trained on ${detail.n_train} compounds across ${detail.n_scaffolds ?? "?"} distinct chemical scaffolds.`;
        const genNote =
          scaf != null
            ? isCls
              ? scaf >= 0.75
                ? `Generalizes cleanly to unseen chemical families (Scaffold ROC-AUC ${scaf}).`
                : `Separates known classes (ROC-AUC ${primary}), though unseen scaffold generalization is weaker (${scaf}).`
              : scaf >= 0.5
              ? `Holds accuracy even when tested on held-out chemical scaffolds (Scaffold R² ${scaf}).`
              : `Scaffold generalization is weak (Scaffold R² ${scaf} vs. Random R² ${primary}) — trust predictions best on close analogs of your training set, and upload more diverse measurements in Wet-Lab Loop.`
            : "";
        const driverNote = topDriver
          ? ` Top learned signal: ${topDriver.label} (${driverPct}% of feature weight).`
          : "";
        const plainBrief = `${smallNNote} ${genNote}${driverNote}`;
        const chemistBrief = `${isCls ? "Classification" : "Regression"} · n=${detail.n_train} (${detail.n_scaffolds ?? "?"} Murcko scaffolds) · ${
          detail.featurizer_key || "morgan_physchem"
        } · Random ${isCls ? `ROC-AUC=${primary}` : `R²=${primary}, RMSE=${detail.rmse_cv ?? "n/a"}${units}`} · Scaffold ${
          isCls ? `ROC-AUC=${scaf ?? "n/a"}` : `R²=${scaf ?? "n/a"}, RMSE=${detail.rmse_scaffold_cv ?? "n/a"}`
        }${detail.best_ridge_alpha != null ? ` · α=${detail.best_ridge_alpha}` : ""}${
          topDriver ? ` · Driver #1=${topDriver.label} (${driverPct}%)` : ""
        }`;

        return (
          <div className="space-y-2.5">
            <WorkbenchDecisionStrip
              verdict={verdict}
              verdictLabel={verdictLabel}
              summary={`${detail.name} (${detail.n_train} rows · ${detail.n_scaffolds ?? "?"} scaffolds)`}
              metrics={[
                {
                  label: isCls ? "Random ROC-AUC" : "Random R² CV",
                  value: String(primary),
                  tone: verdict === "go" ? "emerald" : verdict === "caution" ? "amber" : "rose",
                },
                {
                  label: isCls ? "Scaffold ROC-AUC" : "Scaffold R² CV",
                  value: scaf != null ? String(scaf) : "—",
                  tone: scaf == null ? "slate" : scaf >= (isCls ? 0.7 : 0.45) ? "emerald" : "amber",
                },
                {
                  label: isCls ? "CV Accuracy" : "RMSE CV",
                  value: isCls
                    ? detail.accuracy_cv != null
                      ? `${Math.round(detail.accuracy_cv * 100)}%`
                      : "—"
                    : detail.rmse_cv != null
                    ? `${detail.rmse_cv}${units}`
                    : "—",
                  tone: "cyan",
                },
                {
                  label: "Top Driver",
                  value: topDriver ? `${topDriver.label} (${driverPct}%)` : "—",
                  tone: "slate",
                },
              ]}
              provenance={{
                kind: "insilico",
                label: "CUSTOM QSAR ML",
                detail: `${detail.source_summary || "User dataset"} · Out-of-fold CV + Conformal 90% PI`,
              }}
            />
            <div className={`grid gap-2.5 ${audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
              {(audience === "dual" || audience === "plain") && (
                <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 space-y-1">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Plain English · Model Trust &amp; Drivers
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{plainBrief}</p>
                </div>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-1">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <Beaker className="w-3.5 h-3.5" />
                    Chemist Readout · Validation &amp; Hyperparameters
                  </div>
                  <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                    {chemistBrief}
                  </p>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Dual CV Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="bg-slate-950/75 border border-slate-800 rounded-lg p-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-300 mb-1.5">
            Random K-Fold Out-of-Fold CV
          </div>
          {isCls ? (
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">ROC-AUC</div>
                <div className="text-sm font-bold text-slate-100">
                  {detail.roc_auc_cv ?? detail.r2_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">F1 Score</div>
                <div className="text-sm font-bold text-emerald-300">
                  {detail.f1_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Accuracy</div>
                <div className="text-sm font-bold text-cyan-200">
                  {detail.accuracy_cv != null ? `${Math.round(detail.accuracy_cv * 100)}%` : "—"}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">R² CV</div>
                <div className="text-sm font-bold text-slate-100">{detail.r2_cv ?? "—"}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">RMSE</div>
                <div className="text-sm font-bold text-amber-200">
                  {detail.rmse_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">MAE</div>
                <div className="text-sm font-bold text-slate-200">{detail.mae_cv ?? "—"}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Spearman ρ</div>
                <div className="text-sm font-bold text-emerald-300">
                  {detail.spearman_r ?? "—"}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="bg-slate-950/75 border border-slate-800 rounded-lg p-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-violet-300 mb-1.5">
            Murcko Scaffold GroupKFold CV (Generalization Test)
          </div>
          {isCls ? (
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">Scaffold ROC-AUC</div>
                <div className="text-sm font-bold text-violet-200">
                  {detail.roc_auc_scaffold_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Pos / Neg Split</div>
                <div className="text-sm font-semibold text-slate-200">
                  {classSummary ? `${classSummary.posCount} / ${classSummary.negCount}` : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Mean P(+) / P(-)</div>
                <div className="text-xs font-semibold text-cyan-200 pt-0.5">
                  {classSummary?.meanPos != null && classSummary?.meanNeg != null
                    ? `${classSummary.meanPos.toFixed(2)} / ${classSummary.meanNeg.toFixed(2)}`
                    : "—"}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">Scaffold R²</div>
                <div className="text-sm font-bold text-violet-200">
                  {detail.r2_scaffold_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Scaffold RMSE</div>
                <div className="text-sm font-bold text-amber-200">
                  {detail.rmse_scaffold_cv ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Train Range</div>
                <div className="text-xs font-semibold text-slate-300 pt-0.5">
                  {detail.target_min != null && detail.target_max != null
                    ? `${detail.target_min} → ${detail.target_max}`
                    : "—"}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Parity / Separation Plot + Outliers + Feature Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-6 bg-slate-950/75 border border-slate-800 rounded-lg p-3 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
            {isCls
              ? "OOF Predicted Probability vs. Observed Class (0/1)"
              : "Observed vs. Out-of-Fold Predicted Parity"}
          </div>
          {detail.oof_records.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 14, bottom: 18, left: 0 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="observed"
                    name="Observed"
                    domain={isCls ? [-0.15, 1.15] : [parityBounds.min, parityBounds.max]}
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                    label={{
                      value: `Observed${units}`,
                      position: "insideBottom",
                      offset: -10,
                      fill: "#94a3b8",
                      fontSize: 10,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="oof_pred"
                    name="OOF Predicted"
                    domain={isCls ? [0, 1] : [parityBounds.min, parityBounds.max]}
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                    label={{
                      value: "OOF Pred",
                      angle: -90,
                      position: "insideLeft",
                      fill: "#94a3b8",
                      fontSize: 10,
                    }}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as QsarOofRecord;
                      return (
                        <div className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-[11px] text-slate-200 shadow-xl max-w-[240px]">
                          <div className="font-bold text-cyan-200 truncate">{pt.name}</div>
                          <div>Observed: {pt.observed}{units}</div>
                          <div>OOF Pred: {pt.oof_pred}{units}</div>
                          <div>Residual: {pt.residual > 0 ? `+${pt.residual}` : pt.residual}</div>
                          {pt.scaffold && (
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              Scaffold: {pt.scaffold}
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  {!isCls && (
                    <ReferenceLine
                      segment={[
                        { x: parityBounds.min, y: parityBounds.min },
                        { x: parityBounds.max, y: parityBounds.max },
                      ]}
                      stroke="#64748b"
                      strokeDasharray="4 4"
                    />
                  )}
                  <Scatter
                    data={detail.oof_records}
                    fill="#a78bfa"
                    fillOpacity={0.8}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-40 flex items-center justify-center text-xs text-slate-500">
              No OOF records cached for this model.
            </div>
          )}
        </div>

        {/* Worst Outliers & Top Drivers */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-slate-950/75 border border-slate-800 rounded-lg p-3 space-y-2">
            <div className="text-[11px] font-semibold text-rose-300 uppercase tracking-wider">
              Worst OOF Outliers
            </div>
            {detail.outliers.length === 0 ? (
              <div className="text-xs text-slate-500">No outlier records.</div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {detail.outliers.map((o, idx) => (
                  <button
                    key={`${o.canonical_smiles}-${idx}`}
                    type="button"
                    onClick={() => onOpenProfiler(o.canonical_smiles, o.name)}
                    className="w-full text-left px-2 py-1.5 rounded bg-slate-900/90 hover:bg-slate-800 border border-slate-800 transition text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-200 truncate">{o.name}</span>
                      <span className="text-rose-300 font-mono shrink-0">
                        |Δ|={o.abs_error}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      Obs {o.observed} vs Pred {o.oof_pred}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-950/75 border border-slate-800 rounded-lg p-3 space-y-2">
            <div className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider">
              Top RF Feature Drivers
            </div>
            {detail.top_features.length === 0 ? (
              <div className="text-xs text-slate-500">No feature importance recorded.</div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {detail.top_features.map((f) => {
                  const maxImp = detail.top_features[0]?.importance || 1;
                  const pct = Math.min(100, Math.round((f.importance / maxImp) * 100));
                  return (
                    <div key={`${f.feature_index}-${f.label}`} className="text-[11px]">
                      <div className="flex items-center justify-between gap-1 text-slate-200">
                        <span className="truncate font-mono text-[10.5px]">{f.label}</span>
                        <span className="text-emerald-300 tabular-nums shrink-0">
                          {(f.importance * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded bg-slate-900 overflow-hidden mt-0.5">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Instant Endpoint Predictor */}
      <div className="bg-slate-950/80 border border-cyan-500/30 rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Instant Endpoint Predictor (Single or Batch SMILES + 90% Conformal CI + AD)
          </div>
          {activeSmiles && (
            <button
              type="button"
              onClick={() =>
                setPredictText(`${activeName ? `${activeName},` : ""}${activeSmiles}`)
              }
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-200"
            >
              Use Active Molecule
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 items-stretch">
          <textarea
            rows={2}
            value={predictText}
            onChange={(e) => setPredictText(e.target.value)}
            placeholder={"One SMILES or Name,SMILES per line...\nAspirin,CC(=O)Oc1ccccc1C(=O)O"}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-emerald-200"
          />
          <button
            type="button"
            disabled={predictBusy}
            onClick={() => void handlePredict()}
            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {predictBusy ? "Scoring..." : "Predict"}
          </button>
        </div>

        {predictErr && <div className="text-[11px] text-rose-300">{predictErr}</div>}

        {predictRes && (
          <div className="space-y-2 pt-1">
            {predictRes.errors.length > 0 && (
              <div className="text-[10.5px] text-amber-300">
                Skipped rows: {predictRes.errors.join(" | ")}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {predictRes.predictions.map((p, idx) => (
                <div
                  key={`${p.canonical_smiles}-${idx}`}
                  className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 flex gap-2.5 items-start"
                >
                  {p.svg && (
                    <SafeSvg
                      className="w-24 h-16 rounded mol-svg-dark p-1 shrink-0 overflow-hidden border border-slate-700"
                      svg={p.svg}
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-100 truncate">{p.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border shrink-0 ${
                          p.qsar_ad_status === "In-Domain"
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : p.qsar_ad_status === "Borderline"
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                            : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                        }`}
                      >
                        {p.qsar_ad_status} ({Math.round(p.qsar_train_sim * 100)}%)
                      </span>
                    </div>
                    <div className="font-bold text-cyan-200 tabular-nums">
                      {p.predicted_label
                        ? `${p.predicted_label} (P=${p.predicted_value})`
                        : `${p.predicted_value}${units}`}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                        90% CI [{p.ci_low}, {p.ci_high}]
                      </span>
                    </div>
                    {p.nearest_train_name && (
                      <div className="text-[10px] text-slate-400 truncate">
                        Nearest train: <span className="text-slate-200">{p.nearest_train_name}</span>
                        {p.nearest_train_observed != null ? ` (obs ${p.nearest_train_observed})` : ""}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenProfiler(p.canonical_smiles, p.name)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                    >
                      <FlaskConical className="w-3 h-3" />
                      Open in Profiler
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
