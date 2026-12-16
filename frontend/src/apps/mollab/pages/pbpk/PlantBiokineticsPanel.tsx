import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CloudRain,
  Droplets,
  Layers,
  Leaf,
  Play,
  SlidersHorizontal,
  Sprout,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { IS_STANDALONE, mollabApi } from "../../api";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import type {
  PlantBiokineticsOverlayResponse,
  PlantBiokineticsResponse,
} from "../../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  initialOverlay?: { name: string; smiles: string }[];
  onClearInitialOverlay?: () => void;
}

const DEFAULT_PLANT_OVERLAY = [
  "2,4-D (Phloem-Mobile Acid),O=C(O)COc1ccc(Cl)cc1Cl",
  "Mesotrione (Ambimobile Triketone),CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
  "Azoxystrobin (Xylem-Systemic Strobilurin),CO/C=C(\\C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
  "Bifenthrin (Lipophilic Contact Pyrethroid),Cc1c(C(=O)OCc2cccc(c2)c2ccccc2)cccc1[C@H]1[C@@H](/C=C(/Cl)C(F)(F)F)C1(C)C",
].join("\n");

const OVERLAY_COLORS = ["#10b981", "#38bdf8", "#f59e0b", "#a78bfa", "#fb7185"];

function parseOverlayLines(text: string): { name: string; smiles: string }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((line, idx) => {
      const comma = line.indexOf(",");
      if (comma > 0) {
        return {
          name: line.slice(0, comma).trim() || `Compound ${idx + 1}`,
          smiles: line.slice(comma + 1).trim(),
        };
      }
      const tab = line.indexOf("\t");
      if (tab > 0) {
        return {
          name: line.slice(0, tab).trim() || `Compound ${idx + 1}`,
          smiles: line.slice(tab + 1).trim(),
        };
      }
      return { name: `Compound ${idx + 1}`, smiles: line };
    })
    .filter((x) => x.smiles.length > 0);
}

export const PlantBiokineticsPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  initialOverlay = [],
  onClearInitialOverlay,
}) => {
  const [mode, setMode] = useState<"single" | "overlay">("single");
  const [nameInput, setNameInput] = useState(activeName);
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [overlayText, setOverlayText] = useState(DEFAULT_PLANT_OVERLAY);
  const [applicationMode, setApplicationMode] = useState<
    "foliar_spray" | "soil_drench" | "seed_coating"
  >("foliar_spray");
  const [rateGHa, setRateGHa] = useState(100);
  const [adjuvant, setAdjuvant] = useState<
    "none" | "crop_oil" | "nonionic_surfactant"
  >("none");
  const [rainAtHr, setRainAtHr] = useState<string>("6");
  const [simHours, setSimHours] = useState(72);
  const [overlayCompartment, setOverlayCompartment] = useState<"phloem" | "xylem">("phloem");
  const [showAdvPlantParams, setShowAdvPlantParams] = useState(false);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [singleRes, setSingleRes] = useState<PlantBiokineticsResponse | null>(null);
  const [overlayRes, setOverlayRes] = useState<PlantBiokineticsOverlayResponse | null>(null);
  const seqRef = useRef(0);

  const runSimulation = useCallback(
    async (overrideOpts?: {
      mode?: "single" | "overlay";
      smiles?: string;
      name?: string;
      overlayList?: { name: string; smiles: string }[];
    }) => {
      if (IS_STANDALONE) return;
      const targetMode = overrideOpts?.mode ?? mode;
      const rainParsed = rainAtHr.trim() ? Number(rainAtHr.trim()) : null;
      const validRain =
        rainParsed != null && Number.isFinite(rainParsed) && rainParsed > 0
          ? rainParsed
          : null;

      const seq = ++seqRef.current;
      setLoading(true);
      setErr(null);
      try {
        if (targetMode === "overlay") {
          const list = overrideOpts?.overlayList ?? parseOverlayLines(overlayText);
          if (list.length === 0) {
            throw new Error("Enter 1 to 5 Name,SMILES lines for plant translocation overlay.");
          }
          const res = await mollabApi.simulatePlantBiokineticsOverlay({
            compounds: list,
            application_mode: applicationMode,
            rate_g_ha: rateGHa,
            adjuvant,
            rain_at_hr: validRain,
            sim_hours: simHours,
          });
          if (seq === seqRef.current) {
            setOverlayRes(res);
          }
        } else {
          const smi = (overrideOpts?.smiles ?? smilesInput).trim();
          const nm = (overrideOpts?.name ?? nameInput).trim() || undefined;
          if (!smi) throw new Error("Enter a compound SMILES string.");
          const res = await mollabApi.simulatePlantBiokinetics({
            smiles: smi,
            name: nm,
            application_mode: applicationMode,
            rate_g_ha: rateGHa,
            adjuvant,
            rain_at_hr: validRain,
            sim_hours: simHours,
          });
          if (seq === seqRef.current) {
            setSingleRes(res);
          }
        }
      } catch (e: unknown) {
        if (seq === seqRef.current) {
          setErr(e instanceof Error ? e.message : "Plant biokinetics simulation failed");
        }
      } finally {
        if (seq === seqRef.current) {
          setLoading(false);
        }
      }
    },
    [mode, overlayText, smilesInput, nameInput, applicationMode, rateGHa, adjuvant, rainAtHr, simHours]
  );

  useEffect(() => {
    if (initialOverlay && initialOverlay.length > 0) {
      const sliced = initialOverlay.slice(0, 5);
      setOverlayText(sliced.map((c) => `${c.name},${c.smiles}`).join("\n"));
      setMode("overlay");
      void runSimulation({ mode: "overlay", overlayList: sliced });
      onClearInitialOverlay?.();
    }
  }, [initialOverlay, onClearInitialOverlay]);

  useEffect(() => {
    setSmilesInput(activeSmiles);
    setNameInput(activeName);
    if (activeSmiles && (!initialOverlay || initialOverlay.length === 0)) {
      void runSimulation({ mode: "single", smiles: activeSmiles, name: activeName });
    }
  }, [activeSmiles, activeName]);

  const singleChartData = useMemo(() => {
    if (!singleRes) return [];
    return singleRes.time_hr.map((t, idx) => ({
      time: t,
      surface_pct: singleRes.series.surface_pct[idx] ?? 0,
      cuticle_pct: singleRes.series.cuticle_pct[idx] ?? 0,
      mesophyll_ug_g: singleRes.series.mesophyll_ug_g[idx] ?? 0,
      xylem_ug_g: singleRes.series.xylem_ug_g[idx] ?? 0,
      phloem_sink_ug_g: singleRes.series.phloem_sink_ug_g[idx] ?? 0,
    }));
  }, [singleRes]);

  const overlayChartData = useMemo(() => {
    if (!overlayRes || overlayRes.compounds.length === 0) return [];
    return overlayRes.time_hr.map((t, idx) => {
      const row: Record<string, number> = { time: t };
      overlayRes.compounds.forEach((c, ci) => {
        const arr =
          overlayCompartment === "phloem" ? c.phloem_sink_ug_g : c.xylem_ug_g;
        row[`c${ci}`] = Number((arr[idx] ?? 0).toFixed(4));
      });
      return row;
    });
  }, [overlayRes, overlayCompartment]);

  return (
    <div className="space-y-4">
      <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-emerald-200 inline-flex items-center gap-1.5">
            <Sprout className="w-4 h-4 text-emerald-300" />
            Mechanistic Agro Plant Biokinetics (Briggs TSCF &amp; Kleier Phloem Trapping)
          </span>{" "}
          <span className="text-emerald-100/80">
            — Simulates foliar droplet vs. root uptake, cuticular wax partitioning, rainfastness wash-off events, xylem sap transport, and sink phloem accumulation.
          </span>
        </div>
        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
          2-Leg Scipy ODE
        </span>
      </div>

      {IS_STANDALONE && (
        <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-2.5 text-xs">
          Mechanistic plant translocation ODE simulation requires a live MolLab server. Switch to Human 8-Organ PBPK for bundled offline PK curves.
        </div>
      )}

      {err && (
        <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5 text-xs">
          {err}
        </div>
      )}

      {/* Controls Form */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
                mode === "single"
                  ? "bg-emerald-500/20 text-emerald-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Leaf className="w-3.5 h-3.5" />
              Single Active Compartments
            </button>
            <button
              type="button"
              onClick={() => setMode("overlay")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
                mode === "overlay"
                  ? "bg-cyan-500/20 text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Multi-Compound Translocation Overlay (up to 5)
            </button>
          </div>
        </div>

        {mode === "single" ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Compound name"
              className="sm:col-span-3 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={smilesInput}
              onChange={(e) => setSmilesInput(e.target.value)}
              placeholder="SMILES"
              className="sm:col-span-9 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
            />
          </div>
        ) : (
          <textarea
            rows={4}
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            placeholder="One Name,SMILES per line (up to 5)"
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-emerald-200"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              Field Presets:
            </span>
            {[
              { label: "Post-Emerge Foliar", app: "foliar_spray" as const, rate: 100, adj: "nonionic_surfactant" as const, rain: "6" },
              { label: "Soil Pre-Emerge", app: "soil_drench" as const, rate: 250, adj: "none" as const, rain: "" },
              { label: "2h Storm Wash-Off", app: "foliar_spray" as const, rate: 100, adj: "crop_oil" as const, rain: "2" },
            ].map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => {
                  setApplicationMode(pr.app);
                  setRateGHa(pr.rate);
                  setAdjuvant(pr.adj);
                  setRainAtHr(pr.rain);
                }}
                className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                {pr.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAdvPlantParams((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
          >
            <SlidersHorizontal className="w-3 h-3" />
            {showAdvPlantParams ? "Hide Formulation & Rain" : "Formulation & Horizon"}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Application Mode</label>
            <select
              value={applicationMode}
              onChange={(e) => setApplicationMode(e.target.value as any)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="foliar_spray">Foliar Spray</option>
              <option value="soil_drench">Soil Drench (Root)</option>
              <option value="seed_coating">Seed Coating</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Field Rate (g/ha)</label>
            <input
              type="number"
              min={1}
              max={5000}
              value={rateGHa}
              onChange={(e) => setRateGHa(Number(e.target.value) || 100)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>

          {showAdvPlantParams && (
            <>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Tank Adjuvant</label>
                <select
                  value={adjuvant}
                  onChange={(e) => setAdjuvant(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
                >
                  <option value="none">None (Neat)</option>
                  <option value="nonionic_surfactant">Non-Ionic Surfactant</option>
                  <option value="crop_oil">Crop Oil Concentrate</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1 inline-flex items-center gap-1">
                  <CloudRain className="w-3 h-3 text-sky-300" />
                  Rain Wash-off (hr)
                </label>
                <input
                  type="text"
                  value={rainAtHr}
                  onChange={(e) => setRainAtHr(e.target.value)}
                  placeholder="None (blank)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Horizon (hr)</label>
                <input
                  type="number"
                  min={12}
                  max={168}
                  value={simHours}
                  onChange={(e) => setSimHours(Number(e.target.value) || 72)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
            </>
          )}

          <div className="flex items-end">
            <button
              type="button"
              disabled={loading || IS_STANDALONE}
              onClick={() => void runSimulation()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? "Solving ODE..." : "Simulate Plant PK"}
            </button>
          </div>
        </div>
      </div>

      {/* Single Mode Results */}
      {mode === "single" && singleRes && (
        <div className="space-y-4">
          <WorkbenchDecisionStrip
            verdict={
              singleRes.kpis.systemicity_class.toLowerCase().includes("low")
                ? "caution"
                : "go"
            }
            verdictLabel={singleRes.kpis.systemicity_class}
            summary={`${nameInput || singleRes.name} · Phloem:Xylem ${singleRes.kpis.phloem_to_xylem_ratio.toFixed(2)}x (${applicationMode.replace("_", " ")})`}
            metrics={[
              { label: "Kleier Phloem", value: singleRes.kpis.kleier_phloem_index.toFixed(3), tone: "cyan" },
              { label: "Briggs TSCF", value: singleRes.kpis.tscf.toFixed(3), tone: "emerald" },
              { label: "24h Uptake", value: `${singleRes.kpis.foliar_uptake_24h_pct.toFixed(1)}%`, tone: "amber" },
              { label: "Rainfastness", value: `${singleRes.kpis.rainfastness_pct.toFixed(1)}%`, tone: "slate" },
            ]}
            provenance={{
              kind: "insilico",
              label: "IN SILICO · MECHANISTIC ODE",
              detail: "Briggs TSCF xylem + Kleier weak-acid phloem trapping & foliar penetration ODE",
            }}
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Systemicity Class</div>
              <div className="text-sm font-bold text-emerald-300 mt-0.5">
                {singleRes.kpis.systemicity_class}
              </div>
              <div className="text-[10px] text-slate-400">
                Phloem:Xylem {singleRes.kpis.phloem_to_xylem_ratio.toFixed(2)}x
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Briggs TSCF</div>
              <div className="text-lg font-bold text-cyan-300 mt-0.5">
                {singleRes.kpis.tscf.toFixed(3)}
              </div>
              <div className="text-[10px] text-slate-400">Xylem translocation factor</div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Kleier Phloem Index</div>
              <div className="text-lg font-bold text-purple-300 mt-0.5">
                {singleRes.kpis.kleier_phloem_index.toFixed(3)}
              </div>
              <div className="text-[10px] text-slate-400">Weak-acid apoplast trapping</div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">24h Foliar Uptake</div>
              <div className="text-lg font-bold text-amber-300 mt-0.5">
                {singleRes.kpis.foliar_uptake_24h_pct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-400">
                Rainfastness: {singleRes.kpis.rainfastness_pct.toFixed(1)}%
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Sink Phloem Cmax</div>
              <div className="text-lg font-bold text-emerald-300 mt-0.5">
                {singleRes.kpis.cmax_phloem_ug_g.toFixed(2)} &mu;g/g
              </div>
              <div className="text-[10px] text-slate-400">
                Tmax: {singleRes.kpis.tmax_phloem_hr.toFixed(1)} hr
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Xylem Sap Cmax</div>
              <div className="text-lg font-bold text-sky-300 mt-0.5">
                {singleRes.kpis.cmax_xylem_ug_g.toFixed(2)} &mu;g/g
              </div>
              <div className="text-[10px] text-slate-400">
                Foliar t&frac12;: {singleRes.kpis.plant_half_life_hr.toFixed(1)} hr
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-300" />
                  Internal Tissue Distribution (&mu;g/g)
                </span>
                <span className="text-[10px] text-slate-400">
                  Mesophyll vs. Xylem vs. Phloem Sink
                </span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={singleChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} unit="h" />
                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line
                      type="monotone"
                      dataKey="phloem_sink_ug_g"
                      name="Phloem Sink (ug/g)"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="xylem_ug_g"
                      name="Xylem Sap (ug/g)"
                      stroke="#38bdf8"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="mesophyll_ug_g"
                      name="Mesophyll (ug/g)"
                      stroke="#f59e0b"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-sky-300" />
                  Surface Residue &amp; Cuticular Penetration (% Applied Dose)
                </span>
                {singleRes.rain_at_hr != null && (
                  <span className="text-[10px] text-sky-300">
                    Rain event @ {singleRes.rain_at_hr}h
                  </span>
                )}
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={singleChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} unit="h" />
                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line
                      type="monotone"
                      dataKey="surface_pct"
                      name="Leaf/Soil Surface (%)"
                      stroke="#fb7185"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="cuticle_pct"
                      name="Cuticular Wax Pool (%)"
                      stroke="#a78bfa"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {singleRes.notes.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-300 space-y-1">
              {singleRes.notes.map((n, i) => (
                <div key={i}>&bull; {n}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Overlay Mode Results */}
      {mode === "overlay" && overlayRes && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-xs font-semibold text-slate-200">
                Cohort Plant Translocation Overlay (&mu;g/g · {overlayRes.application_mode.replace("_", " ")})
              </div>
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setOverlayCompartment("phloem")}
                  className={`px-2.5 py-1 rounded ${
                    overlayCompartment === "phloem"
                      ? "bg-emerald-500/20 text-emerald-200 font-semibold"
                      : "text-slate-400"
                  }`}
                >
                  Phloem Sink (Basipetal / Meristem)
                </button>
                <button
                  type="button"
                  onClick={() => setOverlayCompartment("xylem")}
                  className={`px-2.5 py-1 rounded ${
                    overlayCompartment === "xylem"
                      ? "bg-sky-500/20 text-sky-200 font-semibold"
                      : "text-slate-400"
                  }`}
                >
                  Xylem Sap (Acropetal)
                </button>
              </div>
            </div>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={overlayChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} unit="h" />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      fontSize: "11px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {overlayRes.compounds.map((c, idx) => (
                    <Line
                      key={c.canonical_smiles}
                      type="monotone"
                      dataKey={`c${idx}`}
                      name={c.name}
                      stroke={OVERLAY_COLORS[idx % OVERLAY_COLORS.length]}
                      strokeWidth={2.2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden text-xs">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900 text-[10.5px] text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2">Compound</th>
                  <th className="px-3 py-2">Systemicity</th>
                  <th className="px-3 py-2">TSCF</th>
                  <th className="px-3 py-2">Kleier Phloem</th>
                  <th className="px-3 py-2">24h Uptake</th>
                  <th className="px-3 py-2">Phloem Cmax</th>
                  <th className="px-3 py-2">Xylem Cmax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {overlayRes.compounds.map((c, idx) => (
                  <tr key={c.canonical_smiles} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2 font-semibold text-slate-100 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: OVERLAY_COLORS[idx % OVERLAY_COLORS.length] }}
                      />
                      {c.name}
                    </td>
                    <td className="px-3 py-2 text-emerald-300">{c.systemicity_class}</td>
                    <td className="px-3 py-2 font-mono">{c.tscf.toFixed(3)}</td>
                    <td className="px-3 py-2 font-mono text-purple-300">
                      {c.kleier_phloem_index.toFixed(3)}
                    </td>
                    <td className="px-3 py-2 font-mono">{c.foliar_uptake_24h_pct.toFixed(1)}%</td>
                    <td className="px-3 py-2 font-mono text-emerald-300">
                      {c.cmax_phloem_ug_g.toFixed(2)} &mu;g/g
                    </td>
                    <td className="px-3 py-2 font-mono text-sky-300">
                      {c.cmax_xylem_ug_g.toFixed(2)} &mu;g/g
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
