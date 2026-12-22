import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Grid3X3, Play, Sparkles } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DomainProfileId,
  RGroupSarCell,
  RGroupSarItemInput,
  RGroupSarPreset,
  RGroupSarResponse,
} from "../../types";

type ColorMetricKey = "pic50" | "agro_score" | "qed" | "clogp" | "tpsa" | "log_koc" | "herg_prob" | "dili_prob" | "qsar_pred";

const METRIC_META: Record<ColorMetricKey, { label: string; higherBetter: boolean; fmt: (v: number) => string }> = {
  pic50: { label: "Potency pIC50", higherBetter: true, fmt: (v) => v.toFixed(2) },
  agro_score: { label: "Agro Fit Score", higherBetter: true, fmt: (v) => v.toFixed(1) },
  qed: { label: "QED Drug-likeness", higherBetter: true, fmt: (v) => v.toFixed(2) },
  clogp: { label: "cLogP", higherBetter: false, fmt: (v) => v.toFixed(2) },
  tpsa: { label: "TPSA (Å²)", higherBetter: false, fmt: (v) => v.toFixed(1) },
  log_koc: { label: "Soil log Koc", higherBetter: false, fmt: (v) => v.toFixed(2) },
  herg_prob: { label: "hERG Risk", higherBetter: false, fmt: (v) => v.toFixed(2) },
  dili_prob: { label: "DILI Risk", higherBetter: false, fmt: (v) => v.toFixed(2) },
  qsar_pred: { label: "QSAR Pred", higherBetter: true, fmt: (v) => v.toFixed(2) },
};

interface Props {
  activeItems: RGroupSarItemInput[];
  domainProfile: DomainProfileId;
  activeProjectId?: number | "";
  onOpenProfiler: (smiles: string, name: string) => void;
  onLoadPresetBatch?: (items: Array<{ name: string; smiles: string }>) => void;
}

function cellColorClass(val: number | null | undefined, min: number, max: number, higherBetter: boolean): string {
  if (val == null || !Number.isFinite(val)) return "bg-slate-900/80 border-slate-800 text-slate-400";
  const span = Math.max(1e-6, max - min);
  const normRaw = (val - min) / span;
  const norm = higherBetter ? normRaw : 1 - normRaw;
  if (norm >= 0.72) return "bg-emerald-500/25 border-emerald-400/55 text-emerald-100";
  if (norm >= 0.42) return "bg-amber-500/20 border-amber-400/45 text-amber-100";
  return "bg-rose-500/20 border-rose-400/45 text-rose-100";
}

export const RGroupSarMatrixPanel: React.FC<Props> = ({
  activeItems,
  domainProfile,
  activeProjectId,
  onOpenProfiler,
  onLoadPresetBatch,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [presets, setPresets] = useState<RGroupSarPreset[]>([]);
  const [coreSmarts, setCoreSmarts] = useState("");
  const [metricKey, setMetricKey] = useState<ColorMetricKey>(isAgro ? "agro_score" : "pic50");
  const [result, setResult] = useState<RGroupSarResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<RGroupSarCell | null>(null);

  useEffect(() => {
    mollabApi
      .getRGroupSarPresets()
      .then((list) => setPresets(list || []))
      .catch(() => setPresets([]));
  }, []);

  const runDecompose = useCallback(
    async (items: RGroupSarItemInput[], coreOverride?: string) => {
      if (items.length < 2) {
        setErr("Provide at least 2 analogs or click a Pharma / Agro 3×4 preset.");
        return;
      }
      setLoading(true);
      setErr(null);
      setSelectedCell(null);
      try {
        const res = await mollabApi.computeRGroupSarMatrix({
          items,
          core_smarts: (coreOverride ?? coreSmarts).trim(),
          domain_profile: domainProfile,
        });
        setResult(res);
        // Auto-select pIC50 if present and rich, else domain default
        const hasPic50 = res.cells.filter((c) => c.pic50 != null).length >= 3;
        if (hasPic50) setMetricKey("pic50");
        else if (isAgro) setMetricKey("agro_score");
        else setMetricKey("qed");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "R-Group decomposition failed.");
      } finally {
        setLoading(false);
      }
    },
    [coreSmarts, domainProfile, isAgro]
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, RGroupSarCell>();
    for (const c of result?.cells ?? []) {
      map.set(`${c.r1_key}||${c.r2_key}`, c);
    }
    return map;
  }, [result]);

  const fwMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of result?.free_wilson_suggestions ?? []) {
      map.set(`${s.r1_key}||${s.r2_key}`, s.predicted_score);
    }
    return map;
  }, [result]);

  const range = useMemo(() => {
    const vals = (result?.cells ?? [])
      .map((c) => c[metricKey])
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (vals.length === 0) return { min: 0, max: 1 };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }, [result, metricKey]);

  const orderedPresets = useMemo(
    () => [...presets].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0)),
    [presets, isAgro]
  );

  const meta = METRIC_META[metricKey];

  return (
    <div className="space-y-4 text-xs">
      {/* Control Header */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-cyan-400" />
            <div>
              <InfoTooltip term="rgroup_sar_matrix" showIcon>
                <h3 className="text-sm font-semibold text-slate-100">
                  Interactive R-Group SAR Matrix (R1 × R2 Heatmap)
                </h3>
              </InfoTooltip>
              <p className="text-[11px] text-slate-400">
                Auto-detects shared core via RDKit MCS / RGroupDecompose and pivots analogs into a color-coded R1 × R2 grid with Free-Wilson gap hints
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={metricKey}
              onChange={(e) => setMetricKey(e.target.value as ColorMetricKey)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
            >
              {(Object.keys(METRIC_META) as ColorMetricKey[]).map((k) => (
                <option key={k} value={k}>
                  Color: {METRIC_META[k].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runDecompose(activeItems)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? "Decomposing..." : `Decompose Active Series (${activeItems.length})`}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={coreSmarts}
            onChange={(e) => setCoreSmarts(e.target.value)}
            placeholder="Optional Core SMARTS with [*:1] / [*:2] (leave blank for automatic RDKit MCS)"
            className="flex-1 min-w-[260px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-emerald-200 placeholder:text-slate-500"
          />
          {orderedPresets.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={loading}
              onClick={() => {
                setCoreSmarts(p.core_smarts);
                onLoadPresetBatch?.(p.items.map((it) => ({ name: it.name, smiles: it.smiles })));
                void runDecompose(p.items, p.core_smarts);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[11px] font-semibold whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              {p.name}
            </button>
          ))}
        </div>

        {IS_STANDALONE && (
          <div className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-500/35 rounded-lg px-3 py-2">
            Custom RDKit MCS / R-Group decomposition requires a live MolLab server.
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}
      </div>

      {/* Results View */}
      {result && (
        <div className="space-y-4">
          {/* Core Scaffold & SAR Highlights */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-300">
                  Shared Core Scaffold
                </span>
                <span className="text-[10px] font-mono text-emerald-300">
                  {result.matched_count} matched{result.unmatched_count > 0 ? ` · ${result.unmatched_count} skipped` : ""}
                </span>
              </div>
              <div className="mol-svg-dark rounded-lg border border-slate-800 p-2 flex items-center justify-center min-h-[150px] [&_svg]:max-w-full [&_svg]:h-[140px]">
                {result.core_svg ? (
                  <div dangerouslySetInnerHTML={{ __html: result.core_svg }} />
                ) : (
                  <span className="text-slate-500 font-mono text-[10px] break-all">{result.core_smiles}</span>
                )}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate" title={result.core_smiles}>
                {result.core_smiles}
              </div>
            </div>

            <div className="lg:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-300">
                    SAR Insights ({result.r1_label} × {result.r2_label})
                  </span>
                  <SaveToNotebookButton
                    entryKey={`rgroup-sar-${result.core_smiles.slice(0, 24)}-${result.matched_count}`}
                    buildPayload={() => ({
                      project_id: activeProjectId ? Number(activeProjectId) : null,
                      category: "lab_note",
                      title: `R-Group SAR Matrix (${result.r1_groups.length}×${result.r2_groups.length}, n=${result.matched_count})`,
                      content: [
                        `### R-Group SAR Matrix (${result.r1_label} × ${result.r2_label})`,
                        `- **Core:** \`${result.core_smiles}\``,
                        `- ${result.plain_summary}`,
                        ...result.insights.map((s) => `- ${s}`),
                      ].join("\n"),
                      tags: ["sar", "rgroup-matrix", "compare"],
                    })}
                  />
                </div>
                <p className="text-[11.5px] text-slate-200">{result.plain_summary}</p>
                {result.insights.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-emerald-200 list-disc list-inside">
                    {result.insights.map((ins, i) => (
                      <li key={i}>{ins}</li>
                    ))}
                  </ul>
                )}
                {result.unmatched_names.length > 0 && (
                  <div className="text-[10.5px] text-amber-300">
                    Skipped (different core): {result.unmatched_names.join(", ")}
                  </div>
                )}
              </div>

              {selectedCell && (
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-cyan-500/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="mol-svg-dark w-20 h-14 rounded border border-slate-800 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-full">
                      <div dangerouslySetInnerHTML={{ __html: selectedCell.svg }} />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-100">{selectedCell.name}</div>
                      <div className="text-[10.5px] text-slate-300 font-mono">
                        MW {selectedCell.mw} · cLogP {selectedCell.clogp} · TPSA {selectedCell.tpsa} · QED {selectedCell.qed}
                        {selectedCell.ic50_nm != null ? ` · IC50 ${selectedCell.ic50_nm} nM (pIC50 ${selectedCell.pic50})` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProfiler(selectedCell.smiles, selectedCell.name)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold whitespace-nowrap"
                  >
                    Open in Profiler →
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Interactive R1 × R2 Heatmap */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10.5px]">
                {result.r1_label} (Rows) × {result.r2_label} (Columns) — Colored by {meta.label}
              </span>
              <span className="text-[10px] text-slate-400">
                Emerald = favorable · Amber = mid · Rose = weaker · Dashed = unexplored (Free-Wilson est.)
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-center border-collapse">
                <thead>
                  <tr className="bg-slate-900/90 border-b border-slate-800">
                    <th className="sticky left-0 z-10 bg-slate-900 p-2 text-[10px] text-slate-400 border-r border-slate-800 min-w-[130px]">
                      {result.r1_label} \ {result.r2_label}
                    </th>
                    {result.r2_groups.map((g2) => (
                      <th key={g2.key} className="p-2 border-r border-slate-800 last:border-r-0 min-w-[125px]">
                        <div className="flex flex-col items-center gap-1">
                          {g2.svg ? (
                            <div
                              className="mol-svg-dark rounded border border-slate-800 px-1 py-0.5 [&_svg]:h-[48px] [&_svg]:w-[78px]"
                              dangerouslySetInnerHTML={{ __html: g2.svg }}
                            />
                          ) : null}
                          <span className="font-mono text-[10.5px] text-cyan-200">{g2.label}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.r1_groups.map((g1) => (
                    <tr key={g1.key} className="border-b border-slate-800 last:border-b-0">
                      <th className="sticky left-0 z-10 bg-slate-900 p-2 border-r border-slate-800 align-middle">
                        <div className="flex flex-col items-center gap-1">
                          {g1.svg ? (
                            <div
                              className="mol-svg-dark rounded border border-slate-800 px-1 py-0.5 [&_svg]:h-[48px] [&_svg]:w-[78px]"
                              dangerouslySetInnerHTML={{ __html: g1.svg }}
                            />
                          ) : null}
                          <span className="font-mono text-[10.5px] text-violet-200">{g1.label}</span>
                        </div>
                      </th>
                      {result.r2_groups.map((g2) => {
                        const slotKey = `${g1.key}||${g2.key}`;
                        const cell = cellMap.get(slotKey);
                        const fwPred = fwMap.get(slotKey);
                        if (!cell) {
                          return (
                            <td key={g2.key} className="p-2 border-r border-slate-800 last:border-r-0 align-middle">
                              <div className="rounded-lg border border-dashed border-slate-700/80 bg-slate-950/50 px-2 py-3 text-[10px] text-slate-500">
                                <div>Unexplored</div>
                                {fwPred != null && (
                                  <div className="font-mono text-cyan-300/80 mt-0.5">
                                    FW est: {fwPred.toFixed(2)}
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        }
                        const val = cell[metricKey];
                        const colorCls = cellColorClass(val, range.min, range.max, meta.higherBetter);
                        const isSel = selectedCell?.smiles === cell.smiles;
                        return (
                          <td key={g2.key} className="p-1.5 border-r border-slate-800 last:border-r-0 align-middle">
                            <button
                              type="button"
                              onClick={() => setSelectedCell(cell)}
                              onDoubleClick={() => onOpenProfiler(cell.smiles, cell.name)}
                              title={`Click to inspect ${cell.name} · Double-click to open in Profiler`}
                              className={`w-full rounded-lg border px-2 py-2 text-left transition-all ${colorCls} ${
                                isSel ? "ring-2 ring-cyan-400" : "hover:brightness-110"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-semibold text-[10.5px] truncate">{cell.name}</span>
                                <span className="font-mono font-bold text-[12px] shrink-0">
                                  {val != null ? meta.fmt(val) : "—"}
                                </span>
                              </div>
                              <div className="text-[9.5px] opacity-80 font-mono mt-0.5">
                                cLogP {cell.clogp} · MW {Math.round(cell.mw)}
                              </div>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
