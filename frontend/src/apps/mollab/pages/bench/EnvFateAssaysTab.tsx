import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, CloudRain, Database, Droplets, MapPin, Play, Sprout, Upload } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DomainProfileId,
  EnvFateAssayResponse,
  WetlabAssayPresetsResponse,
} from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";
type FateSubMode = "focus_dt50" | "freundlich_koc" | "hydrolysis_ph";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  audience: AudienceMode;
  presets: WetlabAssayPresetsResponse["env_fate"];
  onAnchorEnvFate?: (smiles: string, name: string) => void;
  onOpenFieldLab?: () => void;
  onLibraryChanged?: () => void;
}

const VERDICT_STYLE: Record<string, string> = {
  go: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  caution: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  stop: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

export const EnvFateAssaysTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "agro_herbicide",
  audience,
  presets,
  onAnchorEnvFate,
  onOpenFieldLab,
  onLibraryChanged,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [subMode, setSubMode] = useState<FateSubMode>("focus_dt50");
  const [res, setRes] = useState<EnvFateAssayResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [dt50Csv, setDt50Csv] = useState(
    "time_d,residue_pct\n0,99.4\n1,89.1\n3,71.2\n7,44.5\n14,19.8\n21,9.1\n30,3.6\n60,0.4"
  );
  const [kocCsv, setKocCsv] = useState(
    "c_aq_mg_l,c_soil_mg_kg\n0.1,0.14\n0.5,0.58\n1.0,1.08\n2.5,2.45\n5.0,4.62\n10.0,8.55"
  );
  const [ocPct, setOcPct] = useState(2.0);
  const [kocLogView, setKocLogView] = useState(true);
  const [hydCsv, setHydCsv] = useState(
    "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n1,99.4,97.6,72.4\n3,98.5,93.1,38.2\n7,96.8,84.5,11.5\n14,94.0,71.4,1.9\n30,88.2,48.9,0.2"
  );

  const sortByDomain = <T extends { domain: "pharma" | "agro" }>(arr: T[]) =>
    [...arr].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0));

  const runFit = useCallback(
    async (mode: FateSubMode, ov?: { csv_text?: string; oc_pct?: number; smiles?: string }) => {
      const csv =
        mode === "focus_dt50"
          ? ov?.csv_text ?? dt50Csv
          : mode === "freundlich_koc"
          ? ov?.csv_text ?? kocCsv
          : ov?.csv_text ?? hydCsv;
      if (!csv.trim()) return;
      setLoading(true);
      setErr(null);
      setSavedMsg(null);
      try {
        const data = await mollabApi.fitEnvFateAssay({
          assay_type: mode,
          csv_text: csv,
          oc_pct: ov?.oc_pct ?? ocPct,
          smiles: ov?.smiles ?? activeSmiles,
        });
        setRes(data);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Env-Fate fit failed.");
      } finally {
        setLoading(false);
      }
    },
    [dt50Csv, kocCsv, hydCsv, ocPct, activeSmiles]
  );

  useEffect(() => {
    void runFit(subMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode]);

  const handleSave = async (jumpTarget?: "profiler" | "gis") => {
    if (!res || saving || !activeSmiles.trim()) return;
    setSaving(true);
    setSavedMsg(null);
    setErr(null);
    try {
      await mollabApi.attachCompoundExperimental({
        project_id: typeof activeProjectId === "number" ? activeProjectId : null,
        smiles: activeSmiles,
        name: activeName,
        experimental: res.library_writeback,
        tags: [`bench-${res.assay_type}`, "oecd-env-fate"],
        notes: res.chemist_detail,
      });
      onLibraryChanged?.();
      setSavedMsg(`Anchored ${Object.keys(res.library_writeback).join(", ")} into Library & Env-Fate anchors.`);
      if (jumpTarget === "profiler" && onAnchorEnvFate) onAnchorEnvFate(activeSmiles, activeName);
      if (jumpTarget === "gis" && onOpenFieldLab) onOpenFieldLab();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save Env-Fate measurement.");
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, mode: FateSubMode) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || "");
      if (mode === "focus_dt50") setDt50Csv(txt);
      else if (mode === "freundlich_koc") setKocCsv(txt);
      else setHydCsv(txt);
      void runFit(mode, { csv_text: txt });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const mergedDt50 = useMemo(() => {
    if (!res || res.assay_type !== "focus_dt50") return [];
    const rows: Array<Record<string, number>> = [];
    for (const c of res.curve_points || []) rows.push({ ...c });
    for (const o of res.obs_points || []) rows.push({ ...o });
    return rows.sort((a, b) => a.time_d - b.time_d);
  }, [res]);

  const mergedKoc = useMemo(() => {
    if (!res || res.assay_type !== "freundlich_koc") return [];
    const rows: Array<Record<string, number>> = [];
    for (const c of res.curve_points || []) rows.push({ ...c });
    for (const o of res.obs_points || []) rows.push({ ...o });
    const k = kocLogView ? "log_cw" : "c_aq";
    return rows.sort((a, b) => a[k] - b[k]);
  }, [res, kocLogView]);

  const mergedHyd = useMemo(() => {
    if (!res || res.assay_type !== "hydrolysis_ph") return [];
    const rows: Array<Record<string, any>> = [];
    for (const c of res.curve_points || []) rows.push({ ...c });
    for (const o of res.obs_points || []) rows.push({ ...o });
    return rows.sort((a, b) => a.time_d - b.time_d);
  }, [res]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SubTabBar
          ariaLabel="OECD environmental fate wet-lab studies"
          activeId={subMode}
          onChange={setSubMode}
          tabs={[
            { id: "focus_dt50", label: "FOCUS DT50 (OECD 307)", icon: <Sprout className="w-3.5 h-3.5" /> },
            { id: "freundlich_koc", label: "Soil Koc (OECD 106)", icon: <CloudRain className="w-3.5 h-3.5" /> },
            { id: "hydrolysis_ph", label: "Hydrolysis pH 4/7/9 (111)", icon: <Droplets className="w-3.5 h-3.5" /> },
          ]}
        />

        {res?.env_anchor && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onAnchorEnvFate && (
              <button
                type="button"
                disabled={saving || !activeSmiles.trim()}
                onClick={() => void handleSave("profiler")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <span>Save &amp; Anchor Env Fate</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {onOpenFieldLab && (
              <button
                type="button"
                disabled={saving || !activeSmiles.trim()}
                onClick={() => void handleSave("gis")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Stress-Test on GIS Map →</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Presets:
            </span>
            {subMode === "focus_dt50" &&
              sortByDomain(presets.focus_dt50).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setDt50Csv(p.csv_text);
                    void runFit("focus_dt50", { csv_text: p.csv_text });
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "freundlich_koc" &&
              sortByDomain(presets.freundlich_koc).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setKocCsv(p.csv_text);
                    setOcPct(p.oc_pct);
                    void runFit("freundlich_koc", { csv_text: p.csv_text, oc_pct: p.oc_pct, smiles: p.smiles || activeSmiles });
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "hydrolysis_ph" &&
              sortByDomain(presets.hydrolysis_ph).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setHydCsv(p.csv_text);
                    void runFit("hydrolysis_ph", { csv_text: p.csv_text });
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {res && (
              <>
                <button
                  type="button"
                  disabled={saving || !activeSmiles.trim()}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  {saving ? "Saving..." : "Save to Library"}
                </button>
                <SaveToNotebookButton
                  entryKey={`wetlab-fate:${subMode}:${activeSmiles}:${res.decision_badge}`}
                  buildPayload={() => ({
                    title: `OECD Env-Fate (${subMode}): ${activeName || activeSmiles} — ${res.decision_badge}`,
                    content: `${res.plain_summary}\n\n${res.chemist_detail}`,
                    category: "lab_note",
                    active_smiles: activeSmiles,
                    active_name: activeName,
                    tags: ["bench", "env-fate", subMode],
                    project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                  })}
                />
              </>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void runFit(subMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? "Fitting..." : "Fit Study"}
            </button>
          </div>
        </div>

        {/* FOCUS DT50 */}
        {subMode === "focus_dt50" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>CSV (time_d, residue_pct)</span>
                <label className="inline-flex items-center gap-1 text-cyan-300 cursor-pointer hover:underline">
                  <Upload className="w-3 h-3" /> Upload
                  <input type="file" accept=".csv,.txt,.tsv" className="hidden" onChange={(e) => handleFileUpload(e, "focus_dt50")} />
                </label>
              </div>
              <textarea rows={7} value={dt50Csv} onChange={(e) => setDt50Csv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
              {res?.models && (
                <table className="w-full text-[10.5px] border border-slate-800 rounded overflow-hidden">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="px-2 py-1 text-left">Model</th>
                      <th className="px-2 py-1 text-right">DT50</th>
                      <th className="px-2 py-1 text-right">DT90</th>
                      <th className="px-2 py-1 text-right">χ² %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.models.map((m) => {
                      const rec = res.metrics?.recommended_model === m.model;
                      return (
                        <tr key={m.model} className={rec ? "bg-emerald-500/10 text-emerald-100 font-semibold" : "text-slate-300 border-t border-slate-800/70"}>
                          <td className="px-2 py-1">{m.model}{rec ? " ★" : ""}</td>
                          <td className="px-2 py-1 text-right font-mono">{m.dt50_days ?? "—"} d</td>
                          <td className="px-2 py-1 text-right font-mono">{m.dt90_days ?? "—"} d</td>
                          <td className="px-2 py-1 text-right font-mono">{m.chi2_err_pct}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="lg:col-span-8 h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mergedDt50} margin={{ top: 22, right: 18, left: 4, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" dataKey="time_d" domain={[0, "dataMax"]} stroke="#94a3b8" fontSize={11} unit="d" />
                  <YAxis domain={[0, 108]} stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <ReferenceLine y={50} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: "DT50", fill: "#fbbf24", fontSize: 10, position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="sfo_pct" stroke="#38bdf8" strokeWidth={2} dot={false} name="SFO" />
                  <Line type="monotone" dataKey="fomc_pct" stroke="#a78bfa" strokeWidth={1.8} strokeDasharray="4 3" dot={false} name="FOMC" />
                  <Line type="monotone" dataKey="dfop_pct" stroke="#34d399" strokeWidth={2} dot={false} name="DFOP" />
                  <Scatter dataKey="obs_pct" fill="#f8fafc" name="Observed (%)" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Freundlich Koc */}
        {subMode === "freundlich_koc" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="text-slate-400 flex items-center gap-2">
                  <span>Soil OC %</span>
                  <input type="number" step={0.1} min={0.1} value={ocPct} onChange={(e) => setOcPct(Number(e.target.value) || 2.0)} className="w-16 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <div className="inline-flex rounded-md bg-slate-950 border border-slate-800 p-0.5">
                  <button type="button" onClick={() => setKocLogView(true)} className={`px-2 py-0.5 rounded font-semibold ${kocLogView ? "bg-sky-500/20 text-sky-200" : "text-slate-400"}`}>Log–Log</button>
                  <button type="button" onClick={() => setKocLogView(false)} className={`px-2 py-0.5 rounded font-semibold ${!kocLogView ? "bg-sky-500/20 text-sky-200" : "text-slate-400"}`}>Linear</button>
                </div>
              </div>
              <textarea rows={6} value={kocCsv} onChange={(e) => setKocCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
              {res?.metrics?.predicted_log_koc != null && (
                <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
                  RDKit Predicted log Koc: <strong className="text-cyan-200">{res.metrics.predicted_log_koc}</strong> · Delta:{" "}
                  <strong className={Math.abs(res.metrics.delta_log_koc) > 0.5 ? "text-amber-300" : "text-emerald-300"}>
                    {res.metrics.delta_log_koc >= 0 ? "+" : ""}{res.metrics.delta_log_koc}
                  </strong>
                </div>
              )}
            </div>
            <div className="lg:col-span-8 h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mergedKoc} margin={{ top: 22, right: 18, left: 6, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" dataKey={kocLogView ? "log_cw" : "c_aq"} stroke="#94a3b8" fontSize={11} domain={["dataMin", "dataMax"]} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <Line type="monotone" dataKey={kocLogView ? "fit_log_cs" : "fit_cs"} stroke="#38bdf8" strokeWidth={2} dot={false} name="Freundlich Fit" />
                  <Scatter dataKey={kocLogView ? "obs_log_cs" : "obs_cs"} fill="#34d399" name="Measured Soil" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Hydrolysis pH */}
        {subMode === "hydrolysis_ph" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>CSV (time_d, ph4, ph7, ph9)</span>
                <label className="inline-flex items-center gap-1 text-cyan-300 cursor-pointer hover:underline">
                  <Upload className="w-3 h-3" /> Upload
                  <input type="file" accept=".csv,.txt,.tsv" className="hidden" onChange={(e) => handleFileUpload(e, "hydrolysis_ph")} />
                </label>
              </div>
              <textarea rows={7} value={hydCsv} onChange={(e) => setHydCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
            </div>
            <div className="lg:col-span-8 h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mergedHyd} margin={{ top: 22, right: 18, left: 4, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" dataKey="time_d" domain={[0, "dataMax"]} stroke="#94a3b8" fontSize={11} unit="d" />
                  <YAxis domain={[0, 108]} stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <ReferenceLine y={50} stroke="#64748b" strokeDasharray="4 4" label={{ value: "t½ (50%)", fill: "#94a3b8", fontSize: 10, position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="ph4_fit" stroke="#fb7185" strokeWidth={2} dot={false} name="pH 4 Fit" />
                  <Line type="monotone" dataKey="ph7_fit" stroke="#38bdf8" strokeWidth={2} dot={false} name="pH 7 Fit" />
                  <Line type="monotone" dataKey="ph9_fit" stroke="#34d399" strokeWidth={2} dot={false} name="pH 9 Fit" />
                  <Scatter dataKey="ph4_obs" fill="#fda4af" name="pH 4 Obs" />
                  <Scatter dataKey="ph7_obs" fill="#7dd3fc" name="pH 7 Obs" />
                  <Scatter dataKey="ph9_obs" fill="#6ee7b7" name="pH 9 Obs" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {err && <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">{err}</div>}
        {savedMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" /> {savedMsg}
          </div>
        )}
      </div>

      {res && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${VERDICT_STYLE[res.verdict] || VERDICT_STYLE.caution}`}>
              {res.decision_badge}
            </span>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {Object.entries(res.metrics)
                .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
                .slice(0, 6)
                .map(([k, v]) => (
                  <span key={k} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300 font-mono">
                    {k}: <strong className="text-white">{String(v)}</strong>
                  </span>
                ))}
            </div>
          </div>
          <div className={`grid grid-cols-1 ${audience === "dual" ? "md:grid-cols-2" : ""} gap-3 text-xs`}>
            {audience !== "chemist" && (
              <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">In Plain English</div>
                {res.plain_summary}
              </div>
            )}
            {audience !== "plain" && (
              <div className="p-3 rounded-lg bg-cyan-500/5 border border-cyan-500/20 text-slate-200 font-mono text-[11px]">
                <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-cyan-300 mb-1">Chemist Detail</div>
                {res.chemist_detail}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
