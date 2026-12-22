import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Check, Database, Droplets, Play, ShieldCheck, Upload } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  AdmeAssayResponse,
  DomainProfileId,
  PbpkMeasuredOverrideHandoff,
  WetlabAssayPresetsResponse,
} from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";
type AdmeSubMode = "microsomal" | "permeability" | "ppb";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  audience: AudienceMode;
  presets: WetlabAssayPresetsResponse["adme"];
  onSendToPbpk?: (handoff: Omit<PbpkMeasuredOverrideHandoff, "seq">) => void;
  onLibraryChanged?: () => void;
}

const VERDICT_STYLE: Record<string, string> = {
  go: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  caution: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  stop: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

export const AdmeAssaysTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "pharma",
  audience,
  presets,
  onSendToPbpk,
  onLibraryChanged,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [subMode, setSubMode] = useState<AdmeSubMode>("microsomal");
  const [res, setRes] = useState<AdmeAssayResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Microsomal inputs
  const [micSpecies, setMicSpecies] = useState<"human" | "rat">("human");
  const [micProtein, setMicProtein] = useState(0.5);
  const [micCsv, setMicCsv] = useState(
    "time_min,area\n0,100.0\n5,82.4\n10,68.1\n15,56.3\n30,31.4\n45,17.8\n60,9.9"
  );

  // Permeability inputs
  const [permFormat, setPermFormat] = useState<"caco2" | "mdck_mdr1" | "pampa">("caco2");
  const [c0Donor, setC0Donor] = useState(10.0);
  const [caAb, setCaAb] = useState(1.15);
  const [cdAb, setCdAb] = useState(5.9);
  const [caBa, setCaBa] = useState(1.22);
  const [cdBa, setCdBa] = useState(5.7);
  const [areaCm2, setAreaCm2] = useState(0.33);
  const [volAccMl, setVolAccMl] = useState(0.8);
  const [volDonMl, setVolDonMl] = useState(0.25);
  const [timeSec, setTimeSec] = useState(7200);

  // RED PPB inputs
  const [cBuffer, setCBuffer] = useState(0.052);
  const [cPlasma, setCPlasma] = useState(4.95);
  const [cT0, setCT0] = useState(5.0);
  const [dilutionFactor, setDilutionFactor] = useState(1.0);

  const orderedMicPresets = useMemo(
    () => [...presets.microsomal].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0)),
    [presets.microsomal, isAgro]
  );
  const orderedPermPresets = useMemo(
    () => [...presets.permeability].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0)),
    [presets.permeability, isAgro]
  );
  const orderedPpbPresets = useMemo(
    () => [...presets.ppb].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0)),
    [presets.ppb, isAgro]
  );

  const runFit = useCallback(
    async (mode: AdmeSubMode, overrides?: Record<string, any>) => {
      setLoading(true);
      setErr(null);
      setSavedMsg(null);
      try {
        const data = await mollabApi.fitAdmeAssay(
          mode === "microsomal"
            ? {
                assay_type: "microsomal",
                csv_text: overrides?.csv_text ?? micCsv,
                species: overrides?.species ?? micSpecies,
                protein_mg_ml: overrides?.protein_mg_ml ?? micProtein,
              }
            : mode === "permeability"
            ? {
                assay_type: "permeability",
                assay_format: overrides?.assay_format ?? permFormat,
                c0_donor: overrides?.c0_donor ?? c0Donor,
                c_acceptor_ab: overrides?.c_acceptor_ab ?? caAb,
                c_donor_end_ab: overrides?.c_donor_end_ab ?? cdAb,
                c_acceptor_ba: overrides?.c_acceptor_ba ?? caBa,
                c_donor_end_ba: overrides?.c_donor_end_ba ?? cdBa,
                area_cm2: overrides?.area_cm2 ?? areaCm2,
                vol_acceptor_ml: overrides?.vol_acceptor_ml ?? volAccMl,
                vol_donor_ml: overrides?.vol_donor_ml ?? volDonMl,
                time_sec: overrides?.time_sec ?? timeSec,
              }
            : {
                assay_type: "ppb",
                c_buffer: overrides?.c_buffer ?? cBuffer,
                c_plasma: overrides?.c_plasma ?? cPlasma,
                c_t0: overrides?.c_t0 ?? cT0,
                dilution_factor: overrides?.dilution_factor ?? dilutionFactor,
              }
        );
        setRes(data);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "ADME assay fit failed.");
      } finally {
        setLoading(false);
      }
    },
    [micCsv, micSpecies, micProtein, permFormat, c0Donor, caAb, cdAb, caBa, cdBa, areaCm2, volAccMl, volDonMl, timeSec, cBuffer, cPlasma, cT0, dilutionFactor]
  );

  useEffect(() => {
    void runFit(subMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode]);

  const handleSaveToLibrary = async () => {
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
        tags: [`bench-${res.assay_type}`, "adme-assay"],
        notes: res.chemist_detail,
      });
      setSavedMsg(`Saved measured ${Object.keys(res.library_writeback).join(", ")} to ${activeName || "Library"}.`);
      onLibraryChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save ADME measurement.");
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || "");
      setMicCsv(txt);
      void runFit("microsomal", { csv_text: txt });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const mergedMicData = useMemo(() => {
    if (!res || res.assay_type !== "microsomal") return [];
    const pts: Array<{ time_min: number; fit_pct?: number; obs_pct?: number }> = [];
    for (const c of res.curve_points || []) pts.push({ time_min: c.time_min, fit_pct: c.fit_pct });
    for (const o of res.obs_points || []) pts.push({ time_min: o.time_min, obs_pct: o.obs_pct });
    return pts.sort((a, b) => a.time_min - b.time_min);
  }, [res]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SubTabBar
          ariaLabel="ADME wet-lab assay types"
          activeId={subMode}
          onChange={setSubMode}
          tabs={[
            { id: "microsomal", label: "Microsomal CLint", icon: <Activity className="w-3.5 h-3.5" /> },
            { id: "permeability", label: "Caco-2 / PAMPA", icon: <Droplets className="w-3.5 h-3.5" /> },
            { id: "ppb", label: "RED Binding (fup)", icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          ]}
        />

        {res?.pbpk_override && onSendToPbpk && (
          <button
            type="button"
            onClick={() =>
              onSendToPbpk({
                ...res.pbpk_override,
                sourceLabel: `Bench ${res.assay_type.toUpperCase()} (${res.decision_badge})`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            <span>Send to PBPK Overrides</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Presets & Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Presets:
            </span>
            {subMode === "microsomal" &&
              orderedMicPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    const sp = p.species === "rat" ? "rat" : "human";
                    setMicSpecies(sp);
                    setMicProtein(p.protein_mg_ml);
                    setMicCsv(p.csv_text);
                    void runFit("microsomal", { species: sp, protein_mg_ml: p.protein_mg_ml, csv_text: p.csv_text });
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200 transition"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "permeability" &&
              orderedPermPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setPermFormat(p.assay_format);
                    setC0Donor(p.c0_donor);
                    setCaAb(p.c_acceptor_ab);
                    setCdAb(p.c_donor_end_ab);
                    setCaBa(p.c_acceptor_ba);
                    setCdBa(p.c_donor_end_ba);
                    setAreaCm2(p.area_cm2);
                    setVolAccMl(p.vol_acceptor_ml);
                    setVolDonMl(p.vol_donor_ml);
                    setTimeSec(p.time_sec);
                    void runFit("permeability", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200 transition"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "ppb" &&
              orderedPpbPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setCBuffer(p.c_buffer);
                    setCPlasma(p.c_plasma);
                    setCT0(p.c_t0);
                    setDilutionFactor(p.dilution_factor);
                    void runFit("ppb", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200 transition"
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
                  onClick={() => void handleSaveToLibrary()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  {saving ? "Saving..." : "Save to Library"}
                </button>
                <SaveToNotebookButton
                  entryKey={`wetlab-adme:${subMode}:${activeSmiles}:${res.decision_badge}`}
                  buildPayload={() => ({
                    title: `ADME Assay (${subMode}): ${activeName || activeSmiles} — ${res.decision_badge}`,
                    content: `${res.plain_summary}\n\n${res.chemist_detail}`,
                    category: "lab_note",
                    active_smiles: activeSmiles,
                    active_name: activeName,
                    tags: ["bench", "adme-assay", subMode],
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
              {loading ? "Fitting..." : "Fit Assay"}
            </button>
          </div>
        </div>

        {subMode === "microsomal" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-400">
                  Species
                  <select
                    value={micSpecies}
                    onChange={(e) => setMicSpecies(e.target.value as "human" | "rat")}
                    className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    <option value="human">Human (HLM)</option>
                    <option value="rat">Rat (RLM)</option>
                  </select>
                </label>
                <label className="text-[11px] text-slate-400">
                  Protein (mg/mL)
                  <input
                    type="number"
                    step={0.1}
                    value={micProtein}
                    onChange={(e) => setMicProtein(Number(e.target.value) || 0.5)}
                    className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>CSV (time_min, peak_area_or_pct)</span>
                <label className="inline-flex items-center gap-1 text-cyan-300 cursor-pointer hover:underline">
                  <Upload className="w-3 h-3" /> Upload CSV
                  <input type="file" accept=".csv,.txt,.tsv" className="hidden" onChange={handleFileUpload} />
                </label>
              </div>
              <textarea
                rows={5}
                value={micCsv}
                onChange={(e) => setMicCsv(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100"
              />
            </div>

            <div className="lg:col-span-8 h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mergedMicData} margin={{ top: 22, right: 18, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time_min" type="number" domain={[0, "dataMax"]} stroke="#94a3b8" fontSize={11} unit="m" />
                  <YAxis domain={[0, 105]} stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <ReferenceLine y={50} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: "t½ (50%)", fill: "#fbbf24", fontSize: 10, position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="fit_pct" stroke="#38bdf8" strokeWidth={2} dot={false} name="Log-Linear Fit (%)" />
                  <Scatter dataKey="obs_pct" fill="#34d399" name="Measured (%)" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {subMode === "permeability" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <label className="text-slate-400">
                Format
                <select
                  value={permFormat}
                  onChange={(e) => setPermFormat(e.target.value as "caco2" | "mdck_mdr1" | "pampa")}
                  className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                >
                  <option value="caco2">Caco-2</option>
                  <option value="mdck_mdr1">MDCK-MDR1</option>
                  <option value="pampa">PAMPA</option>
                </select>
              </label>
              <label className="text-slate-400">
                C₀ Donor (µM)
                <input type="number" step={0.5} value={c0Donor} onChange={(e) => setC0Donor(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_acc A→B (µM)
                <input type="number" step={0.05} value={caAb} onChange={(e) => setCaAb(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_acc B→A (µM)
                <input type="number" step={0.05} value={caBa} onChange={(e) => setCaBa(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_don End A→B
                <input type="number" step={0.1} value={cdAb} onChange={(e) => setCdAb(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_don End B→A
                <input type="number" step={0.1} value={cdBa} onChange={(e) => setCdBa(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                Area (cm²)
                <input type="number" step={0.01} value={areaCm2} onChange={(e) => setAreaCm2(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                Time (sec)
                <input type="number" step={300} value={timeSec} onChange={(e) => setTimeSec(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
            </div>
            <div className="lg:col-span-5 h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={res?.assay_type === "permeability" ? res.curve_points || [] : []} margin={{ top: 22, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="direction" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <ReferenceLine y={10} stroke="#10b981" strokeDasharray="3 3" label={{ value: "High (10)", fill: "#6ee7b7", fontSize: 10, position: "insideTopRight" }} />
                  <Bar dataKey="papp" radius={[6, 6, 0, 0]} name="Papp (×10⁻⁶ cm/s)">
                    {(res?.curve_points || []).map((_, idx) => (
                      <Cell key={idx} fill={idx === 0 ? "#38bdf8" : "#f59e0b"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {subMode === "ppb" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <label className="text-slate-400">
                C_buffer (µM)
                <input type="number" step={0.01} value={cBuffer} onChange={(e) => setCBuffer(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_plasma (µM)
                <input type="number" step={0.1} value={cPlasma} onChange={(e) => setCPlasma(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                C_T0 (µM, QC)
                <input type="number" step={0.1} value={cT0} onChange={(e) => setCT0(Number(e.target.value))} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
              <label className="text-slate-400">
                Dilution (D)
                <input type="number" min={1} step={1} value={dilutionFactor} onChange={(e) => setDilutionFactor(Number(e.target.value) || 1)} className="mt-1 w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100" />
              </label>
            </div>
            <div className="lg:col-span-6 h-[170px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={res?.assay_type === "ppb" ? res.curve_points || [] : []} layout="vertical" margin={{ top: 10, right: 20, left: 20, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" domain={[0, 100]} stroke="#94a3b8" fontSize={10} unit="%" />
                  <YAxis type="category" dataKey="fraction" stroke="#94a3b8" fontSize={10} width={100} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <Bar dataKey="pct" radius={[0, 6, 6, 0]}>
                    {(res?.curve_points || []).map((_, idx) => (
                      <Cell key={idx} fill={idx === 0 ? "#10b981" : "#64748b"} />
                    ))}
                  </Bar>
                </BarChart>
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

      {/* Results Summary */}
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
