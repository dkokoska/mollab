import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, ShieldAlert, TrendingUp } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import type { ResistanceDurabilityResponse } from "../../types";
import type { FieldAudienceMode } from "./FormulationSubPanel";

interface Props {
  activeSmiles: string;
  activeName: string;
  audience: FieldAudienceMode;
  onChangeActive?: (smiles: string, name: string) => void;
}

const MOA_OPTIONS = [
  "auto",
  "HRAC 1 (ACCase)",
  "HRAC 2 (ALS)",
  "HRAC 4 (Auxin)",
  "HRAC 5 (PSII)",
  "HRAC 9 (EPSPS)",
  "HRAC 14 (PPO)",
  "HRAC 15 (VLCFA)",
  "HRAC 27 (HPPD)",
];

const PRESETS = [
  {
    label: "Solo HRAC 2 (ALS) — Rapid TSR Collapse",
    moaGroup: "HRAC 2 (ALS)",
    strategy: "solo",
    partnerMoa: "HRAC 14 (PPO)",
    weedPressure: "extreme_palmer",
    ntsrBaseline: 2.0,
    years: 15,
  },
  {
    label: "2-Way Mix (HRAC 27 + HRAC 15) — Durable Extension",
    moaGroup: "HRAC 27 (HPPD)",
    strategy: "two_way_mix",
    partnerMoa: "HRAC 15 (VLCFA)",
    weedPressure: "high",
    ntsrBaseline: 2.0,
    years: 15,
  },
  {
    label: "2-Way Mix + Cover Crop / Seed Control",
    moaGroup: "HRAC 27 (HPPD)",
    strategy: "mix_plus_cultural",
    partnerMoa: "HRAC 14 (PPO)",
    weedPressure: "extreme_palmer",
    ntsrBaseline: 3.0,
    years: 15,
  },
  {
    label: "High NTSR Soft-Handle Risk (Chloro-Phenol)",
    moaGroup: "auto",
    strategy: "rotation",
    partnerMoa: "HRAC 14 (PPO)",
    weedPressure: "high",
    ntsrBaseline: 5.0,
    years: 15,
  },
];

export const ResistanceDurabilitySubPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  audience,
}) => {
  const [moaGroup, setMoaGroup] = useState("auto");
  const [strategy, setStrategy] = useState("solo");
  const [partnerMoa, setPartnerMoa] = useState("HRAC 14 (PPO)");
  const [weedPressure, setWeedPressure] = useState("high");
  const [ntsrBaseline, setNtsrBaseline] = useState(2.0);
  const [years, setYears] = useState(15);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResistanceDurabilityResponse | null>(null);
  const seqRef = useRef(0);

  const runSimulation = useCallback(
    async (overrides?: {
      smiles?: string;
      moaGroup?: string;
      strategy?: string;
      partnerMoa?: string;
      weedPressure?: string;
      ntsrBaseline?: number;
      years?: number;
    }) => {
      const targetSmiles = (overrides?.smiles ?? activeSmiles).trim();
      if (!targetSmiles) return;
      const seq = ++seqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await mollabApi.simulateResistanceDurability({
          smiles: targetSmiles,
          moa_group: overrides?.moaGroup ?? moaGroup,
          strategy: overrides?.strategy ?? strategy,
          partner_moa_group: overrides?.partnerMoa ?? partnerMoa,
          weed_pressure: overrides?.weedPressure ?? weedPressure,
          ntsr_baseline_pct: overrides?.ntsrBaseline ?? ntsrBaseline,
          years: overrides?.years ?? years,
        });
        if (seq !== seqRef.current) return;
        setResult(res);
      } catch (err) {
        if (seq !== seqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [activeSmiles, moaGroup, ntsrBaseline, partnerMoa, strategy, weedPressure, years]
  );

  useEffect(() => {
    if (activeSmiles.trim()) {
      void runSimulation({ smiles: activeSmiles });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles]);

  const verdictKind =
    result?.verdict === "go" ? "go" : result?.verdict === "stop" ? "stop" : "caution";

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              Multi-Season Weed Resistance Durability Simulator (TSR vs. NTSR)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Forecasts how many cropping seasons{" "}
              <span className="text-slate-200 font-medium">{activeName || activeSmiles}</span> holds before weeds evolve target-site mutations (TSR) or CYP/GST metabolic detoxification (NTSR).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runSimulation()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? "Simulating..." : "Run Resistance Forecast"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
            Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setMoaGroup(p.moaGroup);
                setStrategy(p.strategy);
                setPartnerMoa(p.partnerMoa);
                setWeedPressure(p.weedPressure);
                setNtsrBaseline(p.ntsrBaseline);
                setYears(p.years);
                void runSimulation({
                  moaGroup: p.moaGroup,
                  strategy: p.strategy,
                  partnerMoa: p.partnerMoa,
                  weedPressure: p.weedPressure,
                  ntsrBaseline: p.ntsrBaseline,
                  years: p.years,
                });
              }}
              className="px-2.5 py-1 rounded-md text-[11px] bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-1">
          <label className="block text-[11px] text-slate-400">
            Primary MoA Group
            <select
              value={moaGroup}
              onChange={(e) => {
                const v = e.target.value;
                setMoaGroup(v);
                void runSimulation({ moaGroup: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              {MOA_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m === "auto" ? "Auto-Detect from Structure" : m}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Management Program
            <select
              value={strategy}
              onChange={(e) => {
                const v = e.target.value;
                setStrategy(v);
                void runSimulation({ strategy: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="solo">Solo Active Every Year</option>
              <option value="rotation">Annual MoA Rotation</option>
              <option value="two_way_mix">2-Way Overlapping Mix</option>
              <option value="mix_plus_cultural">2-Way Mix + Cover Crop / Seed Control</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Mix / Rotation Partner MoA
            <select
              value={partnerMoa}
              onChange={(e) => {
                const v = e.target.value;
                setPartnerMoa(v);
                void runSimulation({ partnerMoa: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              {MOA_OPTIONS.filter((x) => x !== "auto").map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Weed Seedbank Pressure
            <select
              value={weedPressure}
              onChange={(e) => {
                const v = e.target.value;
                setWeedPressure(v);
                void runSimulation({ weedPressure: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="moderate">Moderate Field Density</option>
              <option value="high">High Broadleaf/Grass Pressure</option>
              <option value="extreme_palmer">Extreme (Palmer Amaranth / Blackgrass)</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Baseline NTSR (%)
            <input
              type="number"
              min={0.5}
              max={25}
              step={0.5}
              value={ntsrBaseline}
              onChange={(e) => {
                const v = Number(e.target.value) || 2.0;
                setNtsrBaseline(v);
                void runSimulation({ ntsrBaseline: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Horizon (Seasons)
            <input
              type="number"
              min={5}
              max={25}
              step={1}
              value={years}
              onChange={(e) => {
                const v = Math.max(5, Math.min(25, Number(e.target.value) || 15));
                setYears(v);
                void runSimulation({ years: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <>
          <WorkbenchDecisionStrip
            verdict={verdictKind}
            verdictLabel={result.verdict_label}
            summary={`${result.detected_moa_group} | Dominant mode: ${result.dominant_failure_mode} | Metabolic NTSR multiplier=${result.metabolic_ntsr_multiplier.toFixed(2)}x.`}
            provenance={{ kind: "insilico", label: "Population Genetics Model" }}
            metrics={[
              {
                label: "Years to 50% Resist",
                value: result.years_to_50pct_resistance > years ? `>${years} yr` : `${result.years_to_50pct_resistance} yr`,
                tone: result.years_to_50pct_resistance >= 12 ? "emerald" : result.years_to_50pct_resistance >= 8 ? "amber" : "rose",
              },
              {
                label: "Final Weed Control",
                value: `${result.final_control_pct.toFixed(0)}%`,
                tone: result.final_control_pct >= 75 ? "emerald" : result.final_control_pct >= 50 ? "amber" : "rose",
              },
              {
                label: "Durability Gain vs Solo",
                value: `+${result.durability_gain_years} yr`,
                tone: result.durability_gain_years >= 4 ? "emerald" : "slate",
              },
              {
                label: "Metabolic NTSR Risk",
                value: `${result.metabolic_ntsr_multiplier.toFixed(2)}x`,
                tone: result.metabolic_ntsr_multiplier >= 1.15 ? "amber" : "slate",
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Plain English (Field Longevity Story)
                  </div>
                  <SaveToNotebookButton
                    entryKey={`resist:${result.canonical_smiles}:${result.years_to_50pct_resistance}:${result.final_control_pct}`}
                    buildPayload={() => ({
                      title: `${activeName || "Compound"} — Multi-Season Resistance (${result.years_to_50pct_resistance} yr)`,
                      category: "hypothesis",
                      status: result.years_to_50pct_resistance >= 12 ? "validated" : "active_hypothesis",
                      active_smiles: result.canonical_smiles,
                      active_name: activeName || "",
                      tags: ["field-lab", "resistance-durability", result.detected_moa_group],
                      molecules: [{ smiles: result.canonical_smiles, name: activeName || "Compound", role: "Lead" }],
                      metrics: [
                        { label: "Years to 50% Resist", value: `${result.years_to_50pct_resistance} yr`, tone: result.years_to_50pct_resistance >= 12 ? "emerald" : "amber" },
                        { label: "Final Control", value: `${result.final_control_pct.toFixed(0)}%`, tone: result.final_control_pct >= 75 ? "emerald" : "rose" },
                        { label: "Durability Gain", value: `+${result.durability_gain_years} yr`, tone: "cyan" },
                      ],
                      content: `## Multi-Season Resistance Durability — ${activeName || result.canonical_smiles}\n\n- **MoA Group:** ${result.detected_moa_group} · **Dominant Failure Mode:** ${result.dominant_failure_mode}\n- **Years to 50% Resistance:** ${result.years_to_50pct_resistance} yr (Gain vs Solo: +${result.durability_gain_years} yr)\n- **Plain English:** ${result.layperson_summary}\n- **Chemist Readout:** ${result.chemist_summary}`,
                    })}
                  />
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{result.layperson_summary}</p>
              </div>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Chemist & Resistance Evolution Readout
                </div>
                <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                  {result.chemist_summary}
                </p>
              </div>
            )}
          </div>

          {(result.warnings.length > 0 || result.recommendations.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {result.warnings.length > 0 && (
                <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Resistance Warnings
                  </div>
                  <ul className="space-y-1 text-xs text-amber-100 list-disc pl-4">
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.recommendations.length > 0 && (
                <div className="bg-sky-950/20 border border-sky-500/30 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Stewardship Plan
                  </div>
                  <ul className="space-y-1 text-xs text-sky-100 list-disc pl-4">
                    {result.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3">
                Multi-Season Control vs. TSR & NTSR Evolution (%)
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={result.trajectory} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine y={50} stroke="#64748b" strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="weed_control_pct" name="Weed Control (%)" stroke="#10b981" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="tsr_pct" name="TSR Mutant (%)" stroke="#f43f5e" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="ntsr_pct" name="NTSR Detox (%)" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3">
                Seasons Before 50% Failure — Program Comparison
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.strategy_comparison} layout="vertical" margin={{ top: 8, right: 20, left: 30, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" domain={[0, years + 2]} stroke="#94a3b8" fontSize={11} unit=" yr" />
                    <YAxis type="category" dataKey="label" width={165} stroke="#94a3b8" fontSize={10} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }}
                    />
                    <Bar dataKey="years_to_50pct_resistance" name="Years Durable" radius={[0, 4, 4, 0]}>
                      {result.strategy_comparison.map((item) => (
                        <Cell
                          key={item.strategy}
                          fill={item.strategy === result.strategy ? "#38bdf8" : "#10b981"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
