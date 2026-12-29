import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Database, Droplets, Play, RefreshCw, Sliders } from "lucide-react";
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
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { BenchPresetsResponse, BenchTitrationResponse } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

type AudienceMode = "dual" | "plain" | "chemist";

const SPECIES_COLORS = ["#38bdf8", "#34d399", "#f59e0b", "#f472b6", "#a78bfa"];

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  audience: AudienceMode;
  presets: BenchPresetsResponse["titration"];
  onChangeActive: (smiles: string, name: string) => void;
  onLibraryChanged?: () => void;
}

export const TitrationTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  audience,
  presets,
  onChangeActive,
  onLibraryChanged,
}) => {
  const [targetPh, setTargetPh] = useState<number>(7.4);
  const [overrideText, setOverrideText] = useState<string>("");
  const [res, setRes] = useState<BenchTitrationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savingLib, setSavingLib] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const pendingPresetOverrideRef = useRef<string | null>(null);

  const runTitration = useCallback(
    async (smi: string, nm: string, ph: number, ovrStr: string) => {
      const cleanSmi = (smi || "").trim();
      if (!cleanSmi) return;
      const overrides = ovrStr
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 14);
      setLoading(true);
      setErr(null);
      setSavedMsg(null);
      try {
        const data = await mollabApi.runBenchTitration({
          smiles: cleanSmi,
          name: nm,
          target_ph: ph,
          override_pka: overrides.length > 0 ? overrides : undefined,
        });
        setRes(data);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to compute pH titration.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Guarded auto-compute on active molecule change (preserving preset pKa overrides if triggered by a preset click)
  useEffect(() => {
    const ovr = pendingPresetOverrideRef.current ?? "";
    pendingPresetOverrideRef.current = null;
    setOverrideText(ovr);
    void runTitration(activeSmiles, activeName, targetPh, ovr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles]);

  const handleSavePkaToLibrary = async () => {
    if (!res || savingLib) return;
    setSavingLib(true);
    setSavedMsg(null);
    setErr(null);
    try {
      const primaryPka = res.sites.length > 0 ? res.sites[0].pka : undefined;
      await mollabApi.attachCompoundExperimental({
        project_id: typeof activeProjectId === "number" ? activeProjectId : null,
        smiles: res.canonical_smiles,
        name: res.name,
        experimental: {
          ...(primaryPka != null ? { pka_measured: primaryPka } : {}),
          logd_74_bench: res.target_summary.logd,
          dominant_species_ph74: res.target_summary.dominant_label,
        },
        tags: ["bench-titration"],
        notes: `pH ${res.target_ph.toFixed(2)} dominant ${res.target_summary.dominant_label} (${res.target_summary.dominant_pct}%), LogD ${res.target_summary.logd}`,
      });
      setSavedMsg(
        primaryPka != null
          ? `Saved pKa ${primaryPka} & LogD(${res.target_ph.toFixed(1)}) to Project Library.`
          : `Saved ionization summary to Project Library.`
      );
      onLibraryChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save pKa to library.");
    } finally {
      setSavingLib(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Preset & pH Control Strip */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sliders className="w-4 h-4 text-sky-400" />
            <span>pH 0–14 Equilibrium Controls — {res?.name || activeName || "Active Molecule"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  const ovr = (p.default_pka_overrides || []).join(", ");
                  pendingPresetOverrideRef.current = ovr;
                  setOverrideText(ovr);
                  if (p.smiles === activeSmiles) {
                    pendingPresetOverrideRef.current = null;
                    void runTitration(p.smiles, p.name, targetPh, ovr);
                  } else {
                    onChangeActive(p.smiles, p.name);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-sky-500/15 border border-slate-700 hover:border-sky-500/40 text-[11px] text-slate-200 transition"
                title={p.note}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-semibold">
                Target Solution pH:{" "}
                <span className="text-sky-300 font-mono text-sm">{targetPh.toFixed(2)}</span>
              </span>
              <span className="text-slate-400">Drag slider or jump to biological / field compartment</span>
            </div>
            <input
              type="range"
              min={0}
              max={14}
              step={0.25}
              value={targetPh}
              onChange={(e) => {
                const nextPh = Number(e.target.value);
                setTargetPh(nextPh);
                void runTitration(activeSmiles, activeName, nextPh, overrideText);
              }}
              className="w-full accent-sky-400 cursor-pointer"
              aria-label="Target solution pH slider"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Stomach 1.5", ph: 1.5 },
                { label: "Soil 5.5", ph: 5.5 },
                { label: "Intestine 6.8", ph: 6.8 },
                { label: "Blood 7.4", ph: 7.4 },
                { label: "Phloem 8.0", ph: 8.0 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => {
                    setTargetPh(btn.ph);
                    void runTitration(activeSmiles, activeName, btn.ph, overrideText);
                  }}
                  className={`px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                    Math.abs(targetPh - btn.ph) < 0.05
                      ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1">
            <label className="text-[10.5px] text-slate-400 block">
              Measured pKa Override (comma-separated, optional)
            </label>
            <input
              type="text"
              value={overrideText}
              onChange={(e) => setOverrideText(e.target.value)}
              placeholder={res?.sites.map((s) => s.pka).join(", ") || "e.g. 6.1, 8.7"}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runTitration(activeSmiles, activeName, targetPh, overrideText)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
            >
              {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Run pH Curve</span>
            </button>
          </div>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">
          {err}
        </div>
      )}

      {res && (
        <>
          {/* Summary KPIs + Library/ELN Write-back */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200 text-xs font-semibold">
                  {res.target_summary.dominant_label} ({res.target_summary.dominant_pct}%)
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200">
                  Net Charge: {res.target_summary.net_charge >= 0 ? "+" : ""}
                  {res.target_summary.net_charge}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-emerald-300">
                  LogD({res.target_ph.toFixed(1)}): {res.target_summary.logd} (cLogP {res.clogp})
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-amber-300">
                  S(pH): {res.target_summary.sol_mg_ml} mg/mL ({res.target_summary.sol_factor}x)
                </span>
                {res.isoelectric_pi != null && (
                  <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-xs font-mono text-violet-200">
                    pI = {res.isoelectric_pi}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingLib}
                  onClick={() => void handleSavePkaToLibrary()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{savingLib ? "Saving..." : "Save pKa to Project Library"}</span>
                </button>
                <SaveToNotebookButton
                  entryKey={`bench-titration-${res.canonical_smiles}-${res.target_ph}`}
                  buildPayload={() => ({
                    title: `pH Titration Speciation: ${res.name} @ pH ${res.target_ph.toFixed(2)}`,
                    content: `${res.plain_english}\n\n${res.chemist_detail}`,
                    category: "lab_note",
                    status: "validated",
                    active_smiles: res.canonical_smiles,
                    active_name: res.name,
                    project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                    tags: ["bench-equilibria", "titration", "pka"],
                    metrics: [
                      { label: "Dominant @ pH", value: `${res.target_summary.dominant_label} (${res.target_summary.dominant_pct}%)` },
                      { label: "LogD(pH)", value: String(res.target_summary.logd) },
                      { label: "pKa Sites", value: res.sites.map((s) => s.pka).join(", ") || "Neutral" },
                    ],
                  })}
                />
              </div>
            </div>

            {savedMsg && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>{savedMsg}</span>
              </div>
            )}

            {(audience === "dual" || audience === "plain") && (
              <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-sky-300 font-semibold mr-1.5">Plain English:</span>
                {res.plain_english}
              </p>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <p className="text-[11px] font-mono text-slate-300 leading-relaxed bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-amber-300 font-semibold mr-1.5">Chemist Detail:</span>
                {res.chemist_detail}
              </p>
            )}
          </div>

          {/* Speciation Plot + Physiological Compartments */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Microspecies Abundance (% vs pH 0–14) &amp; LogD(pH)
                </h3>
                <span className="text-[10.5px] text-slate-400">
                  Vertical line = selected pH {res.target_ph.toFixed(2)}
                </span>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={res.curve} margin={{ top: 10, right: 18, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="ph"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      label={{ value: "pH", position: "insideBottom", offset: -2, fill: "#94a3b8", fontSize: 11 }}
                    />
                    <YAxis
                      yAxisId="left"
                      domain={[0, 100]}
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      unit="%"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#38bdf8"
                      tick={{ fontSize: 11 }}
                      label={{ value: "LogD", angle: 90, position: "insideRight", fill: "#38bdf8", fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b1426",
                        borderColor: "#334155",
                        fontSize: "11px",
                        borderRadius: "8px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <ReferenceLine yAxisId="left" x={res.target_ph} stroke="#38bdf8" strokeDasharray="4 4" />
                    {res.species.map((sp, i) => (
                      <Line
                        key={sp.key}
                        yAxisId="left"
                        type="monotone"
                        dataKey={`s${sp.index}`}
                        name={`${sp.label}`}
                        stroke={SPECIES_COLORS[i % SPECIES_COLORS.length]}
                        strokeWidth={2.2}
                        dot={false}
                      />
                    ))}
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="logd"
                      name="LogD(pH)"
                      stroke="#e2e8f0"
                      strokeDasharray="5 3"
                      strokeWidth={1.6}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white uppercase tracking-wider">
                <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                <span>Compartment Speciation</span>
              </div>
              <div className="space-y-1.5">
                {res.compartments.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setTargetPh(c.ph);
                      void runTitration(activeSmiles, activeName, c.ph, overrideText);
                    }}
                    className="w-full text-left p-2 rounded-lg bg-slate-950/70 hover:bg-slate-900 border border-slate-800 transition flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-slate-100">
                        {c.label} <span className="text-sky-300 font-mono">(pH {c.ph})</span>
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {c.dominant_label} · {c.dominant_pct}%
                      </div>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                      q = {c.net_charge >= 0 ? "+" : ""}
                      {c.net_charge}
                    </span>
                  </button>
                ))}
              </div>
              {res.sites.length > 0 && (
                <div className="pt-1 border-t border-slate-800 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Detected Ionizable Sites
                  </div>
                  {res.sites.map((s) => (
                    <div key={`${s.atom_idx}-${s.label}`} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 truncate">{s.label}</span>
                      <span className="font-mono text-amber-300 shrink-0">
                        pKa {s.pka} ({s.kind})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2D Microspecies Dark-Canvas Strip */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Protonation Microspecies Structures (Dark-Canvas Morphing @ pH {res.target_ph.toFixed(2)})
              </h3>
              <span className="text-[10.5px] text-slate-400">
                Blue = protonated base (+1) · Coral = deprotonated acid (-1)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              {res.species.map((sp) => (
                <div
                  key={sp.key}
                  className={`rounded-xl p-2.5 border transition ${
                    sp.is_dominant_at_target
                      ? "bg-sky-500/10 border-sky-400/60"
                      : "bg-slate-950/70 border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span className="text-[11px] font-bold text-slate-100 truncate">{sp.label}</span>
                    <span
                      className={`text-[10.5px] font-mono px-1.5 py-0.5 rounded ${
                        sp.is_dominant_at_target
                          ? "bg-sky-400 text-slate-950 font-bold"
                          : "bg-slate-900 text-slate-300 border border-slate-700"
                      }`}
                    >
                      {sp.fraction_at_target_pct}%
                    </span>
                  </div>
                  <SafeSvg
                    className="mol-svg-dark h-[140px] rounded-lg border border-slate-800/80 overflow-hidden flex items-center justify-center p-1"
                    svg={sp.svg}
                  />
                  <div className="mt-1.5 text-[10px] font-mono text-slate-400 truncate" title={sp.canonical_smiles}>
                    {sp.key} · {sp.formula} · q={sp.charge >= 0 ? `+${sp.charge}` : sp.charge}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
