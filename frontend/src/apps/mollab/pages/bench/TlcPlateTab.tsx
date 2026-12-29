import React, { useEffect, useState } from "react";
import { AlertTriangle, FlaskConical, Loader2, Sparkles } from "lucide-react";
import { mollabApi } from "../../api";
import type { TlcSimulateResponse } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  activeName: string;
  audience?: "dual" | "plain" | "chemist";
}

type StainMode = "uv254" | "kmno4" | "ninhydrin" | "iodine" | "anisaldehyde";

const STAIN_COLORS: Record<StainMode, { bg: string; spot: string; label: string }> = {
  uv254: { bg: "#0d2b22", spot: "#101820", label: "UV 254 nm" },
  kmno4: { bg: "#4a224d", spot: "#eab308", label: "KMnO₄" },
  ninhydrin: { bg: "#29201d", spot: "#a855f7", label: "Ninhydrin" },
  iodine: { bg: "#241d12", spot: "#b45309", label: "I₂ Chamber" },
  anisaldehyde: { bg: "#231c29", spot: "#ec4899", label: "Anisaldehyde" },
};

export const TlcPlateTab: React.FC<Props> = ({ activeSmiles, activeName, audience = "dual" }) => {
  const [lanesText, setLanesText] = useState(
    `${activeName || "Active"},${activeSmiles || "O=C(O)COc1ccc(Cl)cc1Cl"}\nBiphenyl,c1ccc(-c2ccccc2)cc1\nBenzyl alcohol,OCc1ccccc1\nAniline,Nc1ccccc1`
  );
  const [system, setSystem] = useState("hexane_etoac");
  const [polarPct, setPolarPct] = useState(30);
  const [modifier, setModifier] = useState("none");
  const [stain, setStain] = useState<StainMode>("uv254");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<TlcSimulateResponse | null>(null);

  const runSim = async (sys = system, pct = polarPct, mod = modifier) => {
    const compounds = lanesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) => {
        const p = l.split(/[,\t]/);
        return p.length >= 2 ? { name: p[0].trim(), smiles: p[1].trim() } : { name: `Lane ${i + 1}`, smiles: p[0].trim() };
      });
    if (!compounds.length) return;
    setBusy(true);
    setErr(null);
    try {
      const out = await mollabApi.simulateTlcPlate({
        compounds,
        eluent_system: sys,
        polar_pct: pct,
        modifier: mod,
      });
      setRes(out);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "TLC simulation failed.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void runSim(system, polarPct, modifier);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, polarPct, modifier]);

  const stainMeta = STAIN_COLORS[stain];
  const plateW = 460;
  const plateH = 260;
  const topLine = 28;
  const baseLine = 228;
  const span = baseLine - topLine;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
      {/* Controls & Plate */}
      <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <FlaskConical className="w-4 h-4 text-cyan-400" />
            Virtual Silica TLC Plate
          </h3>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runSim()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
          >
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            Re-spot
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1 text-[10.5px] text-slate-400">
            <span>Eluent System</span>
            <select
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-slate-100"
            >
              <option value="hexane_etoac">Hexane / EtOAc</option>
              <option value="dcm_meoh">DCM / MeOH</option>
              <option value="hexane_acetone">Hexane / Acetone</option>
              <option value="toluene_etoac">Toluene / EtOAc</option>
            </select>
          </label>
          <label className="space-y-1 text-[10.5px] text-slate-400">
            <span>Silica Modifier</span>
            <select
              value={modifier}
              onChange={(e) => setModifier(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-slate-100"
            >
              <option value="none">None (bare SiO₂)</option>
              <option value="1% Et3N">+ 1% Et₃N (basic amines)</option>
              <option value="1% AcOH">+ 1% AcOH (acids)</option>
            </select>
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Polar Solvent %</span>
            <span className="font-mono font-bold text-cyan-300">
              {polarPct}% {res ? `(ε⁰ = ${res.effective_epsilon})` : ""}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={polarPct}
            onChange={(e) => setPolarPct(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
        </div>

        <textarea
          rows={4}
          value={lanesText}
          onChange={(e) => setLanesText(e.target.value)}
          placeholder="One compound per line: Name,SMILES"
          className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-200"
        />

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(STAIN_COLORS) as StainMode[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setStain(k)}
              className={`px-2 py-1 rounded text-[10.5px] font-semibold border transition ${
                stain === k
                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                  : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
              }`}
            >
              {STAIN_COLORS[k].label}
            </button>
          ))}
        </div>

        {/* SVG Silica Plate */}
        <div className="rounded-xl border border-slate-700 overflow-hidden bg-slate-950 p-2">
          <svg viewBox={`0 0 ${plateW} ${plateH}`} className="w-full h-auto block rounded-lg">
            <rect x={0} y={0} width={plateW} height={plateH} fill={stainMeta.bg} rx={8} />
            <line x1={22} y1={topLine} x2={plateW - 14} y2={topLine} stroke="#94a3b8" strokeDasharray="5 4" strokeWidth={1.2} />
            <text x={plateW - 18} y={topLine - 8} fill="#cbd5e1" fontSize={10} textAnchor="end">
              Solvent Front (Rf = 1.00)
            </text>
            <line x1={22} y1={baseLine} x2={plateW - 14} y2={baseLine} stroke="#94a3b8" strokeWidth={1.2} />
            <text x={plateW - 18} y={baseLine + 20} fill="#cbd5e1" fontSize={10} textAnchor="end">
              Baseline (Rf = 0.00)
            </text>
            {(res?.lanes || []).map((ln, idx, arr) => {
              const x = 60 + (idx * (plateW - 120)) / Math.max(1, arr.length - 1 || 1);
              const cx = arr.length === 1 ? plateW / 2 : x;
              const cy = baseLine - ln.rf * span;
              const visible = ln.stains[stain];
              const isTail = ln.tailing_risk === "High";
              return (
                <g key={`${ln.name}-${idx}`}>
                  <line x1={cx} y1={baseLine - 3} x2={cx} y2={baseLine + 3} stroke="#e2e8f0" strokeWidth={1.2} />
                  {visible ? (
                    isTail ? (
                      <ellipse cx={cx} cy={cy + 8} rx={10} ry={22} fill={stainMeta.spot} opacity={0.85} />
                    ) : (
                      <circle cx={cx} cy={cy} r={11} fill={stainMeta.spot} opacity={0.9} />
                    )
                  ) : (
                    <circle cx={cx} cy={cy} r={10} fill="none" stroke="#94a3b8" strokeDasharray="2 2" opacity={0.45} />
                  )}
                  <text x={cx} y={cy - 15} fill="#f8fafc" fontSize={9.5} textAnchor="middle" fontWeight="bold">
                    {ln.rf.toFixed(2)}
                  </text>
                  <text x={cx} y={baseLine + 14} fill="#cbd5e1" fontSize={9.5} textAnchor="middle">
                    {ln.name.slice(0, 12)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Results & Flash Column Guidance */}
      <div className="lg:col-span-7 space-y-3">
        {err && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200">{err}</div>}
        {res && (
          <>
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-100">{res.eluent_label}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    (res.min_delta_rf ?? 1) >= 0.2
                      ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                      : (res.min_delta_rf ?? 1) >= 0.1
                      ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                      : "bg-rose-500/20 border-rose-500/40 text-rose-200"
                  }`}
                >
                  {res.separation_verdict}
                </span>
              </div>
              {(audience === "dual" || audience === "plain") && <div className="text-[11px] text-slate-200">{res.plain_summary}</div>}
              {(audience === "dual" || audience === "chemist") && <div className="text-[10.5px] font-mono text-cyan-300">{res.chemist_summary}</div>}
              <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                  Flash target (Rf ≈ 0.30): <strong className="text-emerald-300">{res.recommended_flash_pct}% polar</strong>
                </span>
                {res.recommended_modifier !== "none" && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                    Recommended modifier: <strong>{res.recommended_modifier}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {res.lanes.map((ln) => (
                <div key={ln.lane} className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-100 truncate">
                      L{ln.lane}: {ln.name}
                    </span>
                    <span className="font-mono font-bold text-cyan-300">Rf {ln.rf.toFixed(2)}</span>
                  </div>
                  {ln.svg && (
                    <SafeSvg
                      className="mol-svg-dark rounded-lg border border-slate-800/80 p-1"
                      svg={ln.svg}
                    />
                  )}
                  <div className="text-[10.5px] font-mono text-slate-400">
                    TPSA {ln.tpsa} · cLogP {ln.clogp} · HBD {ln.hbd} / HBA {ln.hba}
                  </div>
                  <div className={`text-[10.5px] flex items-center gap-1 ${ln.tailing_risk === "High" ? "text-amber-300" : "text-emerald-300"}`}>
                    {ln.tailing_risk === "High" && <AlertTriangle className="w-3 h-3 shrink-0" />}
                    <span>{ln.tailing_note}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(["uv254", "kmno4", "ninhydrin", "iodine", "anisaldehyde"] as StainMode[]).map((st) => (
                      <span
                        key={st}
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                          ln.stains[st]
                            ? "bg-emerald-500/15 text-emerald-200 border border-emerald-500/35"
                            : "bg-slate-900 text-slate-500 border border-slate-800"
                        }`}
                      >
                        {STAIN_COLORS[st].label} {ln.stains[st] ? "+" : "−"}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
