import React, { useMemo, useState } from "react";
import {
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { CheckSquare, Sparkles } from "lucide-react";
import type { WideNetScreenHit } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  hits: WideNetScreenHit[];
  isAgro: boolean;
  qsarTargetLabel: string;
  rankingMode?: string;
  selectedHitSmiles: string[];
  onToggleSelectSmiles: (smiles: string) => void;
  onSelectMultipleSmiles: (smilesList: string[]) => void;
}

type AxisKey =
  | "composite_score"
  | "domain_score"
  | "predicted_pchembl"
  | "usrcat_sim"
  | "tanimoto_2d"
  | "patent_novelty"
  | "ood_novel_moa_score"
  | "sa_ease"
  | "in_planta_score"
  | "cns_mpo"
  | "herg_safety";

interface AxisOption {
  key: AxisKey;
  label: string;
  short: string;
  digits: number;
  getVal: (h: WideNetScreenHit) => number | null;
}

const CORE_PALETTE = [
  "#34d399",
  "#38bdf8",
  "#a78bfa",
  "#fbbf24",
  "#fb7185",
  "#22d3ee",
  "#f472b6",
  "#a3e635",
  "#60a5fa",
  "#f97316",
];

const AL_COLORS: Record<string, string> = {
  Exploit: "#34d399",
  Balanced: "#38bdf8",
  Explore: "#c084fc",
};

interface ScatterDatum {
  x: number;
  y: number;
  smiles: string;
  hit: WideNetScreenHit;
  isFrontier: boolean;
  isSelected: boolean;
  color: string;
}

export const DiscoveryParetoScatter: React.FC<Props> = ({
  hits,
  isAgro,
  qsarTargetLabel,
  rankingMode,
  selectedHitSmiles,
  onToggleSelectSmiles,
  onSelectMultipleSmiles,
}) => {
  const hasQsar = useMemo(() => hits.some((h) => h.predicted_pchembl != null), [hits]);
  const hasUsrcat = useMemo(() => hits.some((h) => h.usrcat_sim != null), [hits]);
  const hasPatent = useMemo(() => hits.some((h) => h.max_patent_tanimoto != null), [hits]);
  const hasOod = useMemo(() => hits.some((h) => h.ood_novel_moa_score != null), [hits]);
  const hasInPlanta = useMemo(() => hits.some((h) => h.in_planta_score != null), [hits]);
  const hasCns = useMemo(() => hits.some((h) => h.cns_mpo != null), [hits]);
  const hasHerg = useMemo(() => hits.some((h) => h.herg_prob != null), [hits]);
  const hasAlTags = useMemo(() => hits.some((h) => Boolean(h.al_selection_tag)), [hits]);

  const axisOptions = useMemo<AxisOption[]>(() => {
    const opts: AxisOption[] = [
      { key: "composite_score", label: "Composite MPO Score (0–100)", short: "Composite", digits: 1, getVal: (h) => h.composite_score },
      { key: "domain_score", label: "Domain Score (0–100)", short: "Domain", digits: 1, getVal: (h) => h.domain_score },
      { key: "sa_ease", label: "Synthetic Ease (10 − SA)", short: "SA Ease", digits: 2, getVal: (h) => Math.max(0, 10 - h.sa_score) },
    ];
    if (hasQsar) {
      opts.push({
        key: "predicted_pchembl",
        label: `Predicted ${qsarTargetLabel}`,
        short: qsarTargetLabel,
        digits: 2,
        getVal: (h) => (h.predicted_pchembl != null ? h.predicted_pchembl : null),
      });
    }
    if (hasUsrcat) {
      opts.push({ key: "usrcat_sim", label: "3D USRCAT Shape Similarity", short: "3D Shape", digits: 3, getVal: (h) => h.usrcat_sim ?? null });
    }
    if (hits.some((h) => h.tanimoto_2d != null)) {
      opts.push({ key: "tanimoto_2d", label: "2D Morgan Similarity", short: "2D Sim", digits: 3, getVal: (h) => h.tanimoto_2d ?? null });
    }
    if (hasPatent) {
      opts.push({
        key: "patent_novelty",
        label: "Patent Novelty (1 − Tanimoto)",
        short: "Patent Novelty",
        digits: 3,
        getVal: (h) => (h.max_patent_tanimoto != null ? Math.max(0, 1 - h.max_patent_tanimoto) : null),
      });
    }
    if (hasOod) {
      opts.push({ key: "ood_novel_moa_score", label: "OOD Novel-MoA Score (0–100)", short: "OOD Novelty", digits: 1, getVal: (h) => h.ood_novel_moa_score ?? null });
    }
    if (isAgro && hasInPlanta) {
      opts.push({ key: "in_planta_score", label: "In Planta Translation (0–100)", short: "In Planta", digits: 1, getVal: (h) => h.in_planta_score ?? null });
    }
    if (!isAgro && hasCns) {
      opts.push({ key: "cns_mpo", label: "CNS MPO Score (0–6)", short: "CNS MPO", digits: 2, getVal: (h) => h.cns_mpo ?? null });
    }
    if (!isAgro && hasHerg) {
      opts.push({
        key: "herg_safety",
        label: "hERG Safety (1 − P(hERG))",
        short: "hERG Safety",
        digits: 3,
        getVal: (h) => (h.herg_prob != null ? Math.max(0, 1 - h.herg_prob) : null),
      });
    }
    return opts;
  }, [hits, hasQsar, hasUsrcat, hasPatent, hasOod, hasInPlanta, hasCns, hasHerg, isAgro, qsarTargetLabel]);

  const defaultX: AxisKey = hasPatent ? "patent_novelty" : isAgro && hasInPlanta ? "in_planta_score" : hasOod ? "ood_novel_moa_score" : "sa_ease";
  const defaultY: AxisKey = hasQsar ? "predicted_pchembl" : hasUsrcat ? "usrcat_sim" : "composite_score";

  const [xKey, setXKey] = useState<AxisKey>(defaultX);
  const [yKey, setYKey] = useState<AxisKey>(defaultY);
  const [colorBy, setColorBy] = useState<"core" | "al">(
    rankingMode === "active_learning" && hasAlTags ? "al" : "core"
  );

  const xOpt = axisOptions.find((o) => o.key === xKey) ?? axisOptions[0];
  const yOpt = axisOptions.find((o) => o.key === yKey) ?? axisOptions[1] ?? axisOptions[0];

  const { points, frontierLine, frontierSmiles } = useMemo(() => {
    const selSet = new Set(selectedHitSmiles);
    const coreColorMap = new Map<string, string>();
    const raw: { x: number; y: number; hit: WideNetScreenHit; color: string }[] = [];

    for (const h of hits) {
      const xv = xOpt.getVal(h);
      const yv = yOpt.getVal(h);
      if (xv == null || yv == null || Number.isNaN(xv) || Number.isNaN(yv)) continue;
      let color = "#38bdf8";
      if (colorBy === "al" && h.al_selection_tag) {
        color = AL_COLORS[h.al_selection_tag] ?? "#38bdf8";
      } else {
        const core = h.scaffold_cluster || h.murcko_scaffold || "S1";
        if (!coreColorMap.has(core)) {
          coreColorMap.set(core, CORE_PALETTE[coreColorMap.size % CORE_PALETTE.length]);
        }
        color = coreColorMap.get(core)!;
      }
      raw.push({ x: Number(xv), y: Number(yv), hit: h, color });
    }

    // Upper-right non-dominated Pareto frontier (maximize both X and Y)
    const sorted = [...raw].sort((a, b) => (b.x !== a.x ? b.x - a.x : b.y - a.y));
    let bestY = -Infinity;
    const fSet = new Set<string>();
    const fPts: { x: number; y: number }[] = [];
    for (const pt of sorted) {
      if (pt.y >= bestY - 1e-9) {
        fSet.add(pt.hit.canonical_smiles);
        fPts.push({ x: pt.x, y: pt.y });
        if (pt.y > bestY) bestY = pt.y;
      }
    }
    fPts.sort((a, b) => a.x - b.x);

    const scatterPts: ScatterDatum[] = raw.map((pt) => ({
      x: pt.x,
      y: pt.y,
      smiles: pt.hit.canonical_smiles,
      hit: pt.hit,
      isFrontier: fSet.has(pt.hit.canonical_smiles),
      isSelected: selSet.has(pt.hit.canonical_smiles),
      color: pt.color,
    }));

    return {
      points: scatterPts,
      frontierLine: fPts,
      frontierSmiles: Array.from(fSet),
    };
  }, [hits, xOpt, yOpt, colorBy, selectedHitSmiles]);

  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
        Not enough numeric values for <strong>{xOpt.short}</strong> vs. <strong>{yOpt.short}</strong>. Try switching axes.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="text-slate-500 font-semibold uppercase text-[10px]">X-Axis</span>
            <select
              value={xOpt.key}
              onChange={(e) => setXKey(e.target.value as AxisKey)}
              className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-100 text-[11px]"
            >
              {axisOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="text-slate-500 font-semibold uppercase text-[10px]">Y-Axis</span>
            <select
              value={yOpt.key}
              onChange={(e) => setYKey(e.target.value as AxisKey)}
              className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-100 text-[11px]"
            >
              {axisOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <div className="inline-flex rounded-md bg-slate-900 border border-slate-700 p-0.5">
            <button
              type="button"
              onClick={() => setColorBy("core")}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                colorBy === "core" ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Murcko Core
            </button>
            <button
              type="button"
              disabled={!hasAlTags}
              onClick={() => setColorBy("al")}
              title={hasAlTags ? "Color by Active-Learning tag" : "Run in Active-Learning mode with a QSAR model to enable"}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold disabled:opacity-40 ${
                colorBy === "al" ? "bg-violet-500/25 text-violet-200" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              AL Tag
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[10.5px] text-amber-200">
            <Sparkles className="w-3.5 h-3.5" />
            Pareto Frontier: <strong>{frontierSmiles.length}</strong> / {points.length}
          </span>
          <button
            type="button"
            onClick={() => onSelectMultipleSmiles(frontierSmiles)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 text-[10.5px] font-semibold"
          >
            <CheckSquare className="w-3 h-3" />
            Select Pareto Frontier ({frontierSmiles.length})
          </button>
        </div>
      </div>

      <div className="w-full h-[380px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart margin={{ top: 22, right: 24, bottom: 28, left: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              type="number"
              dataKey="x"
              name={xOpt.short}
              domain={["auto", "auto"]}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              stroke="#334155"
              label={{
                value: `${xOpt.label}  →  Better`,
                position: "insideBottom",
                offset: -18,
                fill: "#94a3b8",
                fontSize: 11,
              }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={yOpt.short}
              domain={["auto", "auto"]}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              stroke="#334155"
              label={{
                value: yOpt.short,
                angle: -90,
                position: "insideLeft",
                offset: -4,
                fill: "#94a3b8",
                fontSize: 11,
              }}
            />
            <ZAxis range={[75, 180]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3", stroke: "#475569" }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const d = payload.find((p) => p.payload && p.payload.hit)?.payload as ScatterDatum | undefined;
                if (!d) return null;
                const h = d.hit;
                return (
                  <div className="rounded-xl bg-[#0b1220] border border-slate-700 shadow-2xl p-2.5 w-60 space-y-2 text-[11px] pointer-events-none">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">#{h.rank}</span>
                      <span className="font-semibold text-slate-100 truncate flex-1">{h.name}</span>
                      {h.scaffold_cluster && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[9.5px] text-slate-300">
                          {h.scaffold_cluster}
                        </span>
                      )}
                    </div>
                    <SafeSvg
                      className="w-full h-24 rounded-md mol-svg-dark p-1 border border-slate-700 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      svg={h.svg}
                    />
                    <div className="grid grid-cols-2 gap-1 text-[10.5px] tabular-nums">
                      <div className="text-slate-400">
                        {xOpt.short}: <strong className="text-slate-100">{d.x.toFixed(xOpt.digits)}</strong>
                      </div>
                      <div className="text-slate-400">
                        {yOpt.short}: <strong className="text-slate-100">{d.y.toFixed(yOpt.digits)}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 text-[9.5px]">
                      {d.isFrontier && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-200 font-semibold">
                          Pareto Optimal
                        </span>
                      )}
                      {h.al_selection_tag && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/45 text-violet-200 font-semibold">
                          {h.al_selection_tag}
                        </span>
                      )}
                      <span className="text-slate-400 ml-auto">Click dot to {d.isSelected ? "deselect" : "select"}</span>
                    </div>
                  </div>
                );
              }}
            />
            {frontierLine.length > 1 && (
              <Line
                data={frontierLine}
                type="linear"
                dataKey="y"
                stroke="#fbbf24"
                strokeWidth={1.75}
                strokeDasharray="5 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                legendType="none"
              />
            )}
            <Scatter
              data={points}
              isAnimationActive={false}
              onClick={(entry) => {
                const smi = (entry as { smiles?: string; payload?: ScatterDatum })?.smiles ?? (entry as { payload?: ScatterDatum })?.payload?.smiles;
                if (smi) onToggleSelectSmiles(smi);
              }}
            >
              {points.map((pt) => (
                <Cell
                  key={pt.smiles}
                  fill={pt.color}
                  fillOpacity={pt.isSelected ? 1 : pt.isFrontier ? 0.95 : 0.72}
                  stroke={pt.isSelected ? "#22d3ee" : pt.isFrontier ? "#fbbf24" : "#0f172a"}
                  strokeWidth={pt.isSelected ? 3 : pt.isFrontier ? 2.2 : 1}
                  style={{ cursor: "pointer" }}
                />
              ))}
            </Scatter>
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
        <span>
          Click any dot to toggle selection for <strong className="text-slate-200">Compare</strong>,{" "}
          <strong className="text-slate-200">Batch Dock</strong>, <strong className="text-slate-200">Save</strong>, or{" "}
          <strong className="text-slate-200">CSV/SDF</strong>. Amber ring + dashed line = non-dominated upper-right Pareto frontier.
        </span>
        {colorBy === "al" && hasAlTags && (
          <div className="flex items-center gap-2">
            {Object.entries(AL_COLORS).map(([tag, hex]) => (
              <span key={tag} className="inline-flex items-center gap-1 text-slate-300">
                <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: hex }} />
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
