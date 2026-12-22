import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudRain, Layers, Play } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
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
import type { SoilLeachingResponse } from "../../types";
import type { FieldAudienceMode } from "./FormulationSubPanel";

interface Props {
  activeSmiles: string;
  activeName: string;
  audience: FieldAudienceMode;
  onChangeActive?: (smiles: string, name: string) => void;
}

const PRESETS = [
  {
    label: "2,4-D in Loam (Normal Rain, 5m Buffer)",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D",
    soilTexture: "loam",
    soilPh: 6.5,
    rainfall: "normal",
    bufferM: 5,
    waterTableCm: 120,
  },
  {
    label: "-CF₃ Triketone on Sandy Soil + Heavy Storm (TFA Risk)",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(C(F)(F)F)c1",
    name: "CF3-Triketone Analog",
    soilTexture: "sandy",
    soilPh: 6.8,
    rainfall: "heavy_storm",
    bufferM: 5,
    waterTableCm: 120,
  },
  {
    label: "Clay Loam + Heavy Storm (Surface Runoff vs 15m Buffer)",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D",
    soilTexture: "clay_loam",
    soilPh: 7.2,
    rainfall: "heavy_storm",
    bufferM: 15,
    waterTableCm: 150,
  },
  {
    label: "High Organic Muck Soil (Strong Sorption)",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    name: "Mesotrione",
    soilTexture: "muck_high_om",
    soilPh: 5.8,
    rainfall: "normal",
    bufferM: 10,
    waterTableCm: 140,
  },
];

export const SoilLeachingSubPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  audience,
  onChangeActive,
}) => {
  const [soilTexture, setSoilTexture] = useState("loam");
  const [soilPh, setSoilPh] = useState(6.5);
  const [rainfall, setRainfall] = useState("normal");
  const [bufferM, setBufferM] = useState(5);
  const [waterTableCm, setWaterTableCm] = useState(120);
  const [nozzleClass, setNozzleClass] = useState("standard");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SoilLeachingResponse | null>(null);
  const seqRef = useRef(0);

  const runSimulation = useCallback(
    async (overrides?: {
      smiles?: string;
      soilTexture?: string;
      soilPh?: number;
      rainfall?: string;
      bufferM?: number;
      waterTableCm?: number;
      nozzleClass?: string;
    }) => {
      const targetSmiles = (overrides?.smiles ?? activeSmiles).trim();
      if (!targetSmiles) return;
      const seq = ++seqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await mollabApi.simulateSoilColumnLeaching({
          smiles: targetSmiles,
          soil_texture: overrides?.soilTexture ?? soilTexture,
          soil_ph: overrides?.soilPh ?? soilPh,
          rainfall_regime: overrides?.rainfall ?? rainfall,
          buffer_width_m: overrides?.bufferM ?? bufferM,
          water_table_depth_cm: overrides?.waterTableCm ?? waterTableCm,
          nozzle_drift_class: overrides?.nozzleClass ?? nozzleClass,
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
    [activeSmiles, bufferM, nozzleClass, rainfall, soilPh, soilTexture, waterTableCm]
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
              <CloudRain className="w-4 h-4 text-teal-400" />
              Soil Column Leaching, TFA Groundwater Plume & Buffer-Zone Simulator
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Models 30-day downward leaching depth for{" "}
              <span className="text-slate-200 font-medium">{activeName || activeSmiles}</span>, checks persistent{" "}
              <span className="text-amber-300">-CF₃ → TFA</span> degradate breakthrough, and sizes vegetative runoff buffer strips.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runSimulation()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? "Simulating..." : "Run Soil Column"}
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
                setSoilTexture(p.soilTexture);
                setSoilPh(p.soilPh);
                setRainfall(p.rainfall);
                setBufferM(p.bufferM);
                setWaterTableCm(p.waterTableCm);
                if (onChangeActive) onChangeActive(p.smiles, p.name);
                void runSimulation({
                  smiles: p.smiles,
                  soilTexture: p.soilTexture,
                  soilPh: p.soilPh,
                  rainfall: p.rainfall,
                  bufferM: p.bufferM,
                  waterTableCm: p.waterTableCm,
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
            Soil Texture
            <select
              value={soilTexture}
              onChange={(e) => {
                const v = e.target.value;
                setSoilTexture(v);
                void runSimulation({ soilTexture: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="sandy">Sandy (Low OM, Fast Leaching)</option>
              <option value="loam">Loam (Balanced Ag Soil)</option>
              <option value="clay_loam">Clay Loam (High Runoff)</option>
              <option value="muck_high_om">Muck / High Organic Matter</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Rainfall Regime (30d)
            <select
              value={rainfall}
              onChange={(e) => {
                const v = e.target.value;
                setRainfall(v);
                void runSimulation({ rainfall: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="dry">Dry Post-Spray (3 cm)</option>
              <option value="normal">Normal Season (10 cm)</option>
              <option value="heavy_storm">Heavy Storm Front (22 cm)</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Soil pH
            <input
              type="number"
              min={4.0}
              max={8.5}
              step={0.1}
              value={soilPh}
              onChange={(e) => {
                const v = Number(e.target.value) || 6.5;
                setSoilPh(v);
                void runSimulation({ soilPh: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Vegetative Buffer Strip (m)
            <input
              type="number"
              min={0}
              max={30}
              step={1}
              value={bufferM}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setBufferM(v);
                void runSimulation({ bufferM: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Water Table Depth (cm)
            <input
              type="number"
              min={30}
              max={300}
              step={10}
              value={waterTableCm}
              onChange={(e) => {
                const v = Number(e.target.value) || 120;
                setWaterTableCm(v);
                void runSimulation({ waterTableCm: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Spray Nozzle Class
            <select
              value={nozzleClass}
              onChange={(e) => {
                const v = e.target.value;
                setNozzleClass(v);
                void runSimulation({ nozzleClass: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100"
            >
              <option value="standard">Standard Flat-Fan (0%)</option>
              <option value="air_50">50% Air-Induction (JKI)</option>
              <option value="air_75">75% Low-Drift (JKI)</option>
              <option value="air_90">90% Ultra-Low-Drift (JKI)</option>
            </select>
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
            summary={`Soil DT50=${result.soil_dt50_days}d (${result.persistence_class}) | GUS=${result.gus_score} (${result.gus_class}) | Min buffer=${result.recommended_min_buffer_m} m${result.tfa_warning ? " | -CF3 TFA PRECURSOR ALERT" : ""}.`}
            provenance={{ kind: "insilico", label: "1D Soil Retardation Model" }}
            metrics={[
              {
                label: "Parent Max Depth",
                value: `${result.parent_max_depth_cm.toFixed(0)} cm`,
                tone: result.parent_max_depth_cm >= result.water_table_depth_cm * 0.85 ? "rose" : "emerald",
              },
              {
                label: "Retardation (Rf)",
                value: `${result.retardation_factor.toFixed(1)}x`,
                tone: result.retardation_factor >= 5 ? "emerald" : "amber",
              },
              {
                label: "Edge-Field Runoff",
                value: `${result.runoff_edge_of_field_pct.toFixed(1)}%`,
                tone: result.runoff_edge_of_field_pct >= 6 ? "rose" : "emerald",
              },
              {
                label: "TFA Breakthrough",
                value: result.tfa_warning ? `${result.tfa_groundwater_reach_pct.toFixed(0)}% Reach` : "None",
                tone: result.tfa_warning ? "rose" : "emerald",
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Plain English (Groundwater &amp; Runoff Takeaway)
                  </div>
                  <SaveToNotebookButton
                    entryKey={`soil:${result.canonical_smiles}:${result.gus_score}:${result.recommended_min_buffer_m}`}
                    buildPayload={() => ({
                      title: `${activeName || "Compound"} — Soil Leaching & Buffer (${result.gus_class})`,
                      category: "lab_note",
                      status: result.tfa_warning ? "decision" : "validated",
                      active_smiles: result.canonical_smiles,
                      active_name: activeName || "",
                      tags: ["field-lab", "soil-leaching", result.tfa_warning ? "tfa-watch" : "clean-buffer"],
                      molecules: [{ smiles: result.canonical_smiles, name: activeName || "Compound", role: "Lead" }],
                      metrics: [
                        { label: "Soil DT50", value: `${result.soil_dt50_days}d`, tone: "cyan" },
                        { label: "GUS Score", value: `${result.gus_score}`, tone: result.gus_score > 2.8 ? "rose" : "emerald" },
                        { label: "Min Buffer", value: `${result.recommended_min_buffer_m} m`, tone: "slate" },
                        { label: "TFA Breakthrough", value: result.tfa_warning ? `${result.tfa_groundwater_reach_pct.toFixed(0)}%` : "None", tone: result.tfa_warning ? "rose" : "emerald" },
                      ],
                      content: `## Soil Column Leaching & Buffer Audit — ${activeName || result.canonical_smiles}\n\n- **Persistence & Mobility:** DT50=${result.soil_dt50_days}d (${result.persistence_class}) · GUS=${result.gus_score} (${result.gus_class})\n- **Recommended Buffer Strip:** ${result.recommended_min_buffer_m} m\n- **Plain English:** ${result.layperson_summary}\n- **Chemist Readout:** ${result.chemist_summary}`,
                    })}
                  />
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{result.layperson_summary}</p>
              </div>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  Soil Sorption & Fate Readout
                </div>
                <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                  {result.chemist_summary}
                </p>
              </div>
            )}
          </div>

          {result.warnings.length > 0 && (
            <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Leaching & Regulatory Runoff Alerts
              </div>
              <ul className="space-y-1 text-xs text-amber-100 list-disc pl-4">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
            <div className="text-xs font-semibold text-slate-200 mb-3">
              30-Day Soil Depth Residue Plume (0 → 150 cm)
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.depth_profile} margin={{ top: 8, right: 20, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="depth_cm" stroke="#94a3b8" fontSize={11} unit=" cm" />
                  <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <ReferenceLine
                    x={Math.min(150, result.water_table_depth_cm)}
                    stroke="#38bdf8"
                    strokeDasharray="4 4"
                    label={{ value: "Water Table", fill: "#38bdf8", fontSize: 10 }}
                  />
                  <Line type="monotone" dataKey="parent_residue_pct" name="Parent Herbicide (%)" stroke="#10b981" strokeWidth={2.5} />
                  {result.tfa_warning && (
                    <Line type="monotone" dataKey="tfa_degradate_pct" name="TFA Degradate (-CF₃) (%)" stroke="#f43f5e" strokeWidth={2.5} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Nozzle Drift Mitigation Card */}
            {result.nozzle_comparison && result.nozzle_comparison.length > 0 && (
              <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Spray Nozzle Drift Mitigation ({Math.max(1, result.buffer_width_m)} m)
                  </div>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[10px] font-mono font-bold">
                    {result.mitigated_drift_pct?.toFixed(2)}% Drift
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  FOCUS Ganzelmeier baseline: <strong className="text-slate-200">{result.baseline_drift_pct?.toFixed(2)}%</strong> off-target spray drift. Click any nozzle class to apply:
                </div>
                <div className="space-y-1.5">
                  {result.nozzle_comparison.map((nz) => {
                    const active = nz.nozzle_class === (result.nozzle_drift_class || "standard");
                    const barW = Math.max(4, Math.min(100, (nz.drift_pct / Math.max(0.01, result.baseline_drift_pct || 1)) * 100));
                    return (
                      <button
                        key={nz.nozzle_class}
                        type="button"
                        onClick={() => {
                          setNozzleClass(nz.nozzle_class);
                          void runSimulation({ nozzleClass: nz.nozzle_class });
                        }}
                        className={`w-full text-left p-2 rounded-lg border transition text-[11px] ${
                          active
                            ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-100"
                            : "bg-slate-950/60 hover:bg-slate-900 border-slate-800 text-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold">{nz.label}</span>
                          <span className="font-mono font-bold">{nz.drift_pct.toFixed(2)}%</span>
                        </div>
                        <div className="h-1.5 rounded bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded ${nz.reduction_pct >= 75 ? "bg-emerald-400" : nz.reduction_pct >= 50 ? "bg-cyan-400" : "bg-amber-400"}`}
                            style={{ width: `${barW}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Soil pH 4.5-8.5 Sensitivity Sweep */}
            {result.ph_sensitivity_sweep && result.ph_sensitivity_sweep.length > 0 && (
              <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Soil pH 4.5–8.5 Ionization &amp; Leaching Sensitivity Sweep
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                      result.ionizable_ph_warning
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                        : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    }`}
                  >
                    {result.ionizable_ph_warning
                      ? `pH-Sensitive (ΔGUS ${result.ph_sensitivity_delta_gus?.toFixed(2)})`
                      : `pH-Stable (ΔGUS ${result.ph_sensitivity_delta_gus?.toFixed(2)})`}
                  </span>
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={result.ph_sensitivity_sweep} margin={{ top: 22, right: 20, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="soil_ph" type="number" domain={[4.5, 8.5]} ticks={[4.5, 5.5, 6.5, 7.5, 8.5]} stroke="#94a3b8" fontSize={11} />
                      <YAxis yAxisId="koc" stroke="#38bdf8" fontSize={11} label={{ value: "log Koc", angle: -90, position: "insideLeft", fill: "#38bdf8", fontSize: 10 }} />
                      <YAxis yAxisId="gus" orientation="right" stroke="#f59e0b" fontSize={11} label={{ value: "GUS", angle: 90, position: "insideRight", fill: "#f59e0b", fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <ReferenceLine yAxisId="gus" y={2.8} stroke="#f43f5e" strokeDasharray="4 4" label={{ value: "Leacher (2.8)", fill: "#fda4af", fontSize: 10, position: "insideTopRight" }} />
                      <ReferenceLine yAxisId="gus" x={result.soil_ph} stroke="#10b981" strokeDasharray="3 3" label={{ value: `pH ${result.soil_ph}`, fill: "#6ee7b7", fontSize: 10, position: "top" }} />
                      <Line yAxisId="koc" type="monotone" dataKey="log_koc" name="log Koc" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} />
                      <Line yAxisId="gus" type="monotone" dataKey="gus_score" name="GUS Score" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
