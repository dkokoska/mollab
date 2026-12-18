import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Play, ShieldAlert } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { PharmaTranslationResponse } from "../../types";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";

interface Props {
  activeSmiles: string;
  activeName: string;
  onChangeActive?: (smiles: string, name: string) => void;
}

type AudienceMode = "dual" | "plain" | "chemist";

export const PharmaTranslationPanel: React.FC<Props> = ({ activeSmiles, activeName }) => {
  const [audience, setAudience] = useState<AudienceMode>("dual");
  const [ic50Nm, setIc50Nm] = useState<number>(50);
  const [targetOrgan, setTargetOrgan] = useState<string>("plasma");
  const [regimen, setRegimen] = useState<string>("qd");
  const [route, setRoute] = useState<string>("oral");
  const [targetOccPct, setTargetOccPct] = useState<number>(80);
  const [ratNoael, setRatNoael] = useState<number>(30);
  const [hergIc50Um, setHergIc50Um] = useState<string>("");

  const [res, setRes] = useState<PharmaTranslationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsedSeconds(loading);
  const didRunRef = useRef<string | null>(null);

  const runTranslation = useCallback(async () => {
    if (!activeSmiles.trim()) return;
    setLoading(true);
    setErr(null);
    try {
      const parsedHerg = hergIc50Um.trim() ? Number(hergIc50Um) : null;
      const out = await mollabApi.diagnosePharmaTranslation({
        smiles: activeSmiles,
        name: activeName,
        ic50_nm: ic50Nm,
        target_organ: targetOrgan,
        regimen,
        route,
        target_occupancy_pct: targetOccPct,
        rat_noael_mg_kg: ratNoael,
        herg_ic50_um: parsedHerg && Number.isFinite(parsedHerg) && parsedHerg > 0 ? parsedHerg : null,
      });
      setRes(out);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not run In Vitro → Clinical translation.");
    } finally {
      setLoading(false);
    }
  }, [activeSmiles, activeName, ic50Nm, targetOrgan, regimen, route, targetOccPct, ratNoael, hergIc50Um]);

  useEffect(() => {
    if (!activeSmiles.trim()) return;
    if (didRunRef.current === activeSmiles) return;
    didRunRef.current = activeSmiles;
    void runTranslation();
  }, [activeSmiles, runTranslation]);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  return (
    <div className="space-y-4 text-xs">
      {/* Controls Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-300" />
              <InfoTooltip term="pharma_fih_dose" showIcon>
                <span>In Vitro → Clinical Dose Translator</span>
              </InfoTooltip>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              6-barrier oral/CNS diagnostic, unbound target-occupancy human dose, hERG/DILI margins &amp; FDA FIH allometry for <strong className="text-emerald-300">{activeName}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]">
              {(
                [
                  { id: "dual", label: "Dual View" },
                  { id: "plain", label: "Plain English" },
                  { id: "chemist", label: "Chemist Detail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAudience(m.id)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {res && (
              <SaveToNotebookButton
                entryKey={`pharma-trans:${res.canonical_smiles}:${res.predicted_dose_mg}:${res.route}`}
                label="Save Note"
                savedLabel="Saved"
                buildPayload={() => ({
                  title: `Clinical Dose Translation: ${res.name} (${res.predicted_dose_mg} mg ${res.regimen.toUpperCase()})`,
                  content: [
                    res.plain_summary,
                    "",
                    res.chemist_summary,
                    "",
                    `FIH MRSD: ${res.fih.mrsd_mg} mg (HED ${res.fih.hed_mg_kg} mg/kg from Rat NOAEL ${res.fih.rat_noael_mg_kg} mg/kg)`,
                  ].join("\n"),
                  category: "lab_note",
                  status: "draft",
                  active_smiles: res.canonical_smiles,
                  active_name: res.name,
                  tags: ["pharma-pbpk", "fih-dose", res.route],
                })}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 items-end">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Target IC50 (nM)</label>
            <input
              type="number"
              min={0.1}
              step={5}
              value={ic50Nm}
              onChange={(e) => setIc50Nm(Math.max(0.1, Number(e.target.value) || 50))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Target Organ</label>
            <select
              value={targetOrgan}
              onChange={(e) => setTargetOrgan(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="plasma">Plasma (Free)</option>
              <option value="brain">Brain (CNS Kp,uu)</option>
              <option value="liver">Liver</option>
              <option value="lung">Lung</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Route</label>
            <select
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="oral">Oral (PO)</option>
              <option value="sc_depot">SC Depot</option>
              <option value="im_depot">IM Depot</option>
              <option value="iv_bolus">IV Bolus</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Regimen</label>
            <select
              value={regimen}
              onChange={(e) => setRegimen(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="qd">QD (24h)</option>
              <option value="bid">BID (12h)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Trough Occ. (%)</label>
            <select
              value={targetOccPct}
              onChange={(e) => setTargetOccPct(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value={50}>50% (1× IC50)</option>
              <option value={80}>80% (4× IC50)</option>
              <option value={90}>90% (9× IC50)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Rat NOAEL (mg/kg)</label>
            <input
              type="number"
              min={0.5}
              step={5}
              value={ratNoael}
              onChange={(e) => setRatNoael(Math.max(0.5, Number(e.target.value) || 30))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={hergIc50Um}
              onChange={(e) => setHergIc50Um(e.target.value)}
              placeholder="hERG µM"
              title="Optional measured hERG IC50 in µM (defaults to ADMET-AI estimate)"
              className="w-20 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 placeholder:text-slate-500 text-[11px]"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void runTranslation()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{loading ? `${elapsed}s` : "Run"}</span>
            </button>
          </div>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => void runTranslation()}
            className="px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-rose-100 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {res && (
        <>
          {/* Summaries */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-1.5">
            {showPlain && (
              <p className="text-slate-200 leading-relaxed">
                {audience === "dual" && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300 mr-1.5">
                    Plain English:
                  </span>
                )}
                {res.plain_summary}
              </p>
            )}
            {showChemist && (
              <p className="text-slate-300 leading-relaxed">
                {audience === "dual" && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-300 mr-1.5">
                    Chemist Detail:
                  </span>
                )}
                {res.chemist_summary}
              </p>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-[#0d1424] border border-emerald-500/35 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Est. Human Dose</div>
              <div className="text-lg font-bold text-emerald-300 tabular-nums mt-0.5">
                {res.predicted_dose_mg} mg
              </div>
              <div className="text-[10.5px] text-slate-400">
                {res.regimen.toUpperCase()} · {res.daily_dose_mg} mg/day · F {res.bioavailability_pct}%
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Time &gt; IC50 / IC90</div>
              <div className="text-lg font-bold text-cyan-300 tabular-nums mt-0.5">
                {res.time_above_ic50_hr} / {res.time_above_ic90_hr} h
              </div>
              <div className="text-[10.5px] text-slate-400">
                per {res.interval_hours}h interval ({res.target_organ})
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">hERG Redfern (≥30×)</div>
              <div
                className={`text-lg font-bold tabular-nums mt-0.5 ${
                  res.herg_redfern_pass ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {res.herg_margin_fold}×
              </div>
              <div className="text-[10.5px] text-slate-400">
                {res.herg_redfern_pass ? "Pass" : "Caution"} · {res.herg_source}
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">DILI Rule of Two</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  res.dili_rule_of_two_flag ? "text-amber-300" : "text-emerald-300"
                }`}
              >
                {res.dili_rule_of_two_flag ? "FLAG" : "Pass"}
              </div>
              <div className="text-[10.5px] text-slate-400">
                ≥100 mg/day &amp; cLogP ≥ 3
              </div>
            </div>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">FIH Starting Dose (MRSD)</div>
              <div className="text-lg font-bold text-violet-300 tabular-nums mt-0.5">
                {res.fih.mrsd_mg} mg
              </div>
              <div className="text-[10.5px] text-slate-400">
                HED {res.fih.hed_mg_kg} mg/kg · SF {res.fih.safety_factor}×
              </div>
            </div>
          </div>

          {/* Steady-State Unbound Target Occupancy Chart */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-200">
                Steady-State Unbound {res.target_organ.toUpperCase()} Exposure &amp; Target Occupancy ({res.predicted_dose_mg} mg {res.regimen.toUpperCase()})
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                Free Cmax {res.cmax_free_nm} nM · Ctrough {res.ctrough_free_nm} nM · fup {res.fup_used} · Brain Kp,uu {res.kp_uu_brain}
              </span>
            </div>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={res.curve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="time_hr"
                    stroke="#64748b"
                    fontSize={11}
                    tickFormatter={(v) => `${v}h`}
                  />
                  <YAxis
                    yAxisId="conc"
                    stroke="#38bdf8"
                    fontSize={11}
                    label={{ value: "Free Cu (nM)", angle: -90, position: "insideLeft", fill: "#38bdf8", fontSize: 10 }}
                  />
                  <YAxis
                    yAxisId="occ"
                    orientation="right"
                    domain={[0, 100]}
                    stroke="#34d399"
                    fontSize={11}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <ReferenceLine
                    yAxisId="conc"
                    y={res.ic50_nm}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    label={{ value: `IC50 ${res.ic50_nm} nM`, fill: "#fbbf24", fontSize: 10, position: "insideTopRight" }}
                  />
                  <Line
                    yAxisId="conc"
                    type="monotone"
                    dataKey="cu_nm"
                    name="Unbound Cu (nM)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    yAxisId="occ"
                    type="monotone"
                    dataKey="occupancy_pct"
                    name="Target Occupancy (%)"
                    stroke="#34d399"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 6-Barrier Oral / CNS Diagnostic */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wide">
              6-Barrier Oral &amp; CNS Translation Diagnostic
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {res.barriers.map((b) => {
                const isPass = b.status === "Pass";
                const isWatch = b.status === "Watch";
                const badgeCls = isPass
                  ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                  : isWatch
                  ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                  : "bg-rose-500/15 border-rose-500/40 text-rose-200";
                const barCls = isPass ? "bg-emerald-400" : isWatch ? "bg-amber-400" : "bg-rose-400";
                return (
                  <div
                    key={b.id}
                    className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-100">{b.label}</div>
                        <div className="text-[10.5px] font-mono text-slate-400 mt-0.5">{b.metric}</div>
                      </div>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${badgeCls}`}>
                        {isPass ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : isWatch ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <ShieldAlert className="w-3 h-3" />
                        )}
                        {b.status} · {Math.round(b.score)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div className={`h-full ${barCls}`} style={{ width: `${Math.min(100, b.score)}%` }} />
                    </div>
                    {showPlain && <p className="text-[11px] text-slate-300 leading-relaxed">{b.plain}</p>}
                    {showChemist && <p className="text-[11px] text-cyan-200/85 leading-relaxed">{b.chemist}</p>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Preclinical -> FIH Allometry Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-200">
                Preclinical → Human Allometric Scaling (CL ∝ W^0.75, Vss ∝ W^1.0)
              </h3>
              <span className="text-[10.5px] text-slate-400">
                MRSD / Predicted Dose Ratio: <strong className="text-slate-100">{res.fih.mrsd_to_eff_ratio}×</strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/80 text-[10.5px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2">Species</th>
                    <th className="px-4 py-2">Body Weight (kg)</th>
                    <th className="px-4 py-2">CL (L/hr)</th>
                    <th className="px-4 py-2">CL (mL/min/kg)</th>
                    <th className="px-4 py-2">Vss (L)</th>
                    <th className="px-4 py-2">t½ (hr)</th>
                    <th className="px-4 py-2">FDA BSA Factor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 tabular-nums">
                  {res.allometry.map((row) => (
                    <tr
                      key={row.species}
                      className={row.species === "Human" ? "bg-emerald-500/8 text-emerald-100 font-semibold" : "text-slate-200"}
                    >
                      <td className="px-4 py-2">{row.species}</td>
                      <td className="px-4 py-2">{row.weight_kg}</td>
                      <td className="px-4 py-2">{row.cl_l_hr}</td>
                      <td className="px-4 py-2">{row.cl_ml_min_kg}</td>
                      <td className="px-4 py-2">{row.vss_l}</td>
                      <td className="px-4 py-2">{row.half_life_hr}</td>
                      <td className="px-4 py-2">{row.hed_factor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
