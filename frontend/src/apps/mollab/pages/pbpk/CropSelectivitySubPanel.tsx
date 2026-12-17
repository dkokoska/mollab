import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, Shield, Sparkles, Sprout } from "lucide-react";
import {
  CartesianGrid,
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
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { useElapsedSeconds } from "../../useElapsedSeconds";
import type { CropSelectivityResponse } from "../../types";

interface Props {
  smiles: string;
  name: string;
  enzymeIc50Nm: number;
  targetCompartment: string;
  targetTissue: string;
  kmRatio: number;
  audience: "dual" | "plain" | "chemist";
  onChangeSmilesName: (smiles: string, name: string) => void;
  onChangeActive: (smiles: string, name: string) => void;
}

const SELECTIVITY_PRESETS: {
  label: string;
  smiles: string;
  name: string;
  cropId: string;
  weedId: string;
  safenerId: string;
  cropFold: number;
  ic50Nm: number;
  sprayRate: number;
}[] = [
  {
    label: "Mesotrione: Corn (+Isoxadifen) vs. Palmer Amaranth",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    name: "Mesotrione",
    cropId: "corn",
    weedId: "palmer_amaranth",
    safenerId: "isoxadifen_ethyl",
    cropFold: 1,
    ic50Nm: 8,
    sprayRate: 100,
  },
  {
    label: "Acetochlor: Corn (+Benoxacor) vs. Giant Foxtail",
    smiles: "CCc1cccc(C)c1N(COCC)C(=O)CCl",
    name: "Acetochlor",
    cropId: "corn",
    weedId: "giant_foxtail",
    safenerId: "benoxacor",
    cropFold: 1,
    ic50Nm: 4,
    sprayRate: 1200,
  },
  {
    label: "Quizalofop-P-ethyl: Soybean (25x ACCase Trait) vs. Foxtail",
    smiles: "CCOC(=O)C(C)Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1",
    name: "Quizalofop-P-ethyl",
    cropId: "soybean",
    weedId: "giant_foxtail",
    safenerId: "none",
    cropFold: 25,
    ic50Nm: 10,
    sprayRate: 100,
  },
  {
    label: "Mesotrione: Corn vs. Blackgrass (NTSR Super-Detox)",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    name: "Mesotrione",
    cropId: "corn",
    weedId: "blackgrass_ntsr",
    safenerId: "isoxadifen_ethyl",
    cropFold: 1,
    ic50Nm: 8,
    sprayRate: 100,
  },
];

export const CropSelectivitySubPanel: React.FC<Props> = ({
  smiles,
  name,
  enzymeIc50Nm,
  targetCompartment,
  targetTissue,
  kmRatio,
  audience,
  onChangeSmilesName,
  onChangeActive,
}) => {
  const [cropId, setCropId] = useState("corn");
  const [weedId, setWeedId] = useState("palmer_amaranth");
  const [safenerId, setSafenerId] = useState("none");
  const [cropTargetFold, setCropTargetFold] = useState(1);
  const [sprayRate, setSprayRate] = useState(100);

  const [res, setRes] = useState<CropSelectivityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seqRef = useRef(0);
  const elapsed = useElapsedSeconds(loading);

  const runSim = useCallback(
    async (overrides?: {
      smiles?: string;
      name?: string;
      crop_id?: string;
      weed_id?: string;
      safener_id?: string;
      crop_target_ic50_fold?: number;
      enzyme_ic50_nm?: number;
      spray_rate_g_ha?: number;
    }) => {
      const targetSmi = (overrides?.smiles ?? smiles).trim();
      if (!targetSmi) return;
      const seq = ++seqRef.current;
      setLoading(true);
      setErr(null);
      try {
        const out = await mollabApi.simulateCropSelectivity({
          smiles: targetSmi,
          name: (overrides?.name ?? name).trim() || "Active",
          crop_id: overrides?.crop_id ?? cropId,
          weed_id: overrides?.weed_id ?? weedId,
          safener_id: overrides?.safener_id ?? safenerId,
          enzyme_ic50_nm: overrides?.enzyme_ic50_nm ?? enzymeIc50Nm,
          crop_target_ic50_fold: overrides?.crop_target_ic50_fold ?? cropTargetFold,
          target_compartment: targetCompartment,
          target_tissue: targetTissue,
          substrate_km_ratio: kmRatio,
          spray_rate_g_ha: overrides?.spray_rate_g_ha ?? sprayRate,
        });
        if (seq === seqRef.current) setRes(out);
      } catch (e) {
        if (seq === seqRef.current) {
          setErr(e instanceof Error ? e.message : "Selectivity simulation failed");
        }
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [smiles, name, cropId, weedId, safenerId, enzymeIc50Nm, cropTargetFold, targetCompartment, targetTissue, kmRatio, sprayRate]
  );

  useEffect(() => {
    if (smiles.trim() && !res && !loading) {
      void runSim();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  const verdictTone: "go" | "caution" | "stop" = useMemo(() => {
    if (!res) return "caution";
    if (res.verdict === "commercial_window") return "go";
    if (res.verdict === "narrow_window") return "caution";
    return "stop";
  }, [res]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-100 text-[13px] flex flex-wrap items-center gap-2">
              <Shield className="w-4 h-4 text-cyan-400" />
              <span>Crop vs. Weed Selectivity &amp; Herbicide Safener Simulator</span>
              <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10.5px] font-semibold text-emerald-300">
                Active: {name || "Candidate"}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Compares plant detoxification speed, cuticle entry, and enzyme tolerance between your cash crop and target weeds across spray rates.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runSim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? `Simulating (${elapsed}s)` : "Simulate Crop vs. Weed"}
          </button>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Presets:
          </span>
          {SELECTIVITY_PRESETS.map((p) => {
            const isSel =
              smiles === p.smiles &&
              cropId === p.cropId &&
              weedId === p.weedId &&
              safenerId === p.safenerId;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setCropId(p.cropId);
                  setWeedId(p.weedId);
                  setSafenerId(p.safenerId);
                  setCropTargetFold(p.cropFold);
                  setSprayRate(p.sprayRate);
                  onChangeSmilesName(p.smiles, p.name);
                  onChangeActive(p.smiles, p.name);
                  void runSim({
                    smiles: p.smiles,
                    name: p.name,
                    crop_id: p.cropId,
                    weed_id: p.weedId,
                    safener_id: p.safenerId,
                    crop_target_ic50_fold: p.cropFold,
                    enzyme_ic50_nm: p.ic50Nm,
                    spray_rate_g_ha: p.sprayRate,
                  });
                }}
                className={`px-2.5 py-1 rounded-full border text-[11px] transition ${
                  isSel
                    ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200 font-semibold"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Protect This Crop</label>
            <select
              value={cropId}
              onChange={(e) => {
                const next = e.target.value;
                setCropId(next);
                void runSim({ crop_id: next });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value="corn">Corn / Maize</option>
              <option value="wheat">Wheat / Cereals</option>
              <option value="soybean">Soybean</option>
              <option value="rice">Rice</option>
              <option value="canola">Canola</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Kill This Weed</label>
            <select
              value={weedId}
              onChange={(e) => {
                const next = e.target.value;
                setWeedId(next);
                void runSim({ weed_id: next });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value="palmer_amaranth">Palmer Amaranth (Susceptible)</option>
              <option value="giant_foxtail">Giant Foxtail (Susceptible Grass)</option>
              <option value="waterhemp">Common Waterhemp</option>
              <option value="palmer_ntsr">Palmer Amaranth (NTSR Resistant)</option>
              <option value="blackgrass_ntsr">Blackgrass (Multi-NTSR Resistant)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Co-Formulated Safener</label>
            <select
              value={safenerId}
              onChange={(e) => {
                const next = e.target.value;
                setSafenerId(next);
                void runSim({ safener_id: next });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value="none">None (Unsafened)</option>
              <option value="isoxadifen_ethyl">Isoxadifen-ethyl (Corn / Rice CYP)</option>
              <option value="benoxacor">Benoxacor (Corn GST)</option>
              <option value="cloquintocet_mexyl">Cloquintocet-mexyl (Wheat CYP/GST)</option>
              <option value="mefenpyr_diethyl">Mefenpyr-diethyl (Wheat / Corn)</option>
              <option value="fenclorim">Fenclorim (Rice GST/CYP)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Crop Enzyme Tolerance</label>
            <select
              value={cropTargetFold}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCropTargetFold(next);
                void runSim({ crop_target_ic50_fold: next });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value={1}>1x (Same Enzyme Sensitivity)</option>
              <option value={5}>5x (Partial Isoform Tolerance)</option>
              <option value={25}>25x (Broadleaf / GMO Trait)</option>
              <option value={100}>100x (Highly Tolerant Trait)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Nominal Spray Rate (g/ha)</label>
            <input
              type="number"
              min={1}
              max={5000}
              value={sprayRate}
              onChange={(e) => setSprayRate(Math.max(1, Number(e.target.value) || 100))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}
      </div>

      {res && (
        <>
          <WorkbenchDecisionStrip
            verdict={verdictTone}
            verdictLabel={res.verdict_label}
            summary={res.layperson_story.headline}
            metrics={[
              {
                label: "Selectivity Index",
                value: `${res.selectivity_index}x`,
                tone: res.selectivity_index >= 3.5 ? "emerald" : res.selectivity_index >= 1.7 ? "amber" : "rose",
              },
              {
                label: "Weed Kill",
                value: `${res.weed_control_pct}%`,
                tone: res.weed_control_pct >= 75 ? "emerald" : "rose",
              },
              {
                label: "Crop Injury",
                value: `${res.crop_injury_pct}%`,
                tone: res.crop_injury_pct <= 18 ? "emerald" : res.crop_injury_pct <= 35 ? "amber" : "rose",
              },
              {
                label: "Driver",
                value: res.dominant_driver,
                tone: "cyan",
              },
            ]}
            provenance={{
              kind: "insilico",
              label: res.safener_id !== "none" ? `Safener: ${res.safener_label.split(" ")[0]}` : "Unsafened Profile",
              detail: res.chemist_summary,
            }}
            action={
              res.recommended_safener_id
                ? {
                    label: `Apply ${res.recommended_safener_name?.split(" ")[0]} Safener →`,
                    onClick: () => {
                      const rec = res.recommended_safener_id!;
                      setSafenerId(rec);
                      void runSim({ safener_id: rec });
                    },
                    tone: "amber",
                  }
                : undefined
            }
          />

          {showPlain && (
            <div className="bg-[#0d1424] border border-cyan-500/30 rounded-xl p-4 space-y-2">
              <div className="font-bold text-[12.5px] text-slate-100 flex items-center gap-2">
                <Sprout className="w-4 h-4 text-emerald-400" />
                <span>In Plain English &mdash; Why {res.crop_label} Survives While {res.weed_label} Dies</span>
              </div>
              <p className="text-[11.5px] text-slate-200 leading-relaxed">
                {res.layperson_story.why_crop_survives}{" "}
                <span className="text-cyan-200">{res.layperson_story.safener_note}</span>
              </p>
              <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-emerald-300">
                <strong>Recommendation:</strong> {res.layperson_story.recommendation_plain}
              </div>
            </div>
          )}

          {showChemist && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 text-[11px] font-mono text-cyan-200">
              {res.chemist_summary}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Spray Rate-Response Curve */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div>
                <h4 className="font-bold text-slate-100 text-[12.5px]">
                  Spray Rate Selectivity Window (0.25&times; to 4&times; Dose)
                </h4>
                <p className="text-[10.5px] text-slate-400">
                  Ideal herbicides hit &gt;80% weed control (green) well before crop injury (cyan/rose) rises above the 15% threshold
                </p>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={res.rate_curve} margin={{ top: 10, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="rate_g_ha"
                      stroke="#94a3b8"
                      tick={{ fill: "#cbd5e1", fontSize: 10 }}
                      unit=" g"
                    />
                    <YAxis
                      domain={[0, 100]}
                      stroke="#94a3b8"
                      tick={{ fill: "#cbd5e1", fontSize: 10 }}
                      unit="%"
                    />
                    <ReferenceLine y={15} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: "15% Max Crop Injury", fill: "#fbbf24", fontSize: 9, position: "insideTopLeft" }} />
                    <ReferenceLine x={res.spray_rate_g_ha} stroke="#64748b" strokeDasharray="3 3" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: 8,
                        fontSize: 11,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="weed_control_pct"
                      name={`${res.weed_label} Kill %`}
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="crop_injury_pct"
                      name={`${res.crop_label} Injury % (Active Setup)`}
                      stroke="#38bdf8"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    {res.safener_id !== "none" && (
                      <Line
                        type="monotone"
                        dataKey="crop_injury_unsafened_pct"
                        name={`${res.crop_label} Injury % (No Safener)`}
                        stroke="#f43f5e"
                        strokeDasharray="5 4"
                        strokeWidth={2}
                        dot={false}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Side-by-side Crop vs Weed Breakdown */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="font-bold text-slate-100 text-[12.5px]">
                Crop vs. Weed Detox &amp; Exposure Breakdown
              </h4>
              <div className="space-y-2.5">
                <div className="p-3 rounded-lg bg-slate-900/70 border border-cyan-500/35 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-200">{res.crop_label} (Protected Crop)</span>
                    <span className="text-[10.5px] font-mono text-slate-300">t1/2 = {res.crop_metrics.half_life_hr}h</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px] text-slate-300 pt-1">
                    <div>CYP: <strong>{res.crop_metrics.cyp_relative}x</strong></div>
                    <div>GST: <strong>{res.crop_metrics.gst_relative}x</strong></div>
                    <div>UGT: <strong>{res.crop_metrics.ugt_relative}x</strong></div>
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    Internal target margin: <strong className="text-slate-100">{res.crop_metrics.exposure_margin}x</strong>
                    {res.safener_id !== "none" && res.crop_metrics.half_life_unsafened_hr != null && (
                      <span> (unsafened t1/2 was {res.crop_metrics.half_life_unsafened_hr}h)</span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-900/70 border border-emerald-500/35 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-200">{res.weed_label} (Target Weed)</span>
                    <span className="text-[10.5px] font-mono text-slate-300">t1/2 = {res.weed_metrics.half_life_hr}h</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px] text-slate-300 pt-1">
                    <div>CYP: <strong>{res.weed_metrics.cyp_relative}x</strong></div>
                    <div>GST: <strong>{res.weed_metrics.gst_relative}x</strong></div>
                    <div>UGT: <strong>{res.weed_metrics.ugt_relative}x</strong></div>
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    Internal target margin: <strong className="text-emerald-300">{res.weed_metrics.exposure_margin}x</strong>
                  </div>
                </div>

                {!res.safener_matched_to_crop && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Selected safener does not match <strong>{res.crop_label}</strong>; safener induction is weak in broadleaf crops like Soybean/Canola.
                    </span>
                  </div>
                )}

                {res.verdict === "commercial_window" && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-[11px] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Clear dose separation: Selectivity Index = {res.selectivity_index}x.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
