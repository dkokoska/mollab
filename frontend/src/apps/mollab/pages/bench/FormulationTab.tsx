import React, { useCallback, useEffect, useState } from "react";
import { Beaker, Droplets, Pill, RefreshCw, ShieldAlert, Sprout } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { DomainProfileId, FormulationResponse } from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  onOpenFieldLab?: () => void;
  audience: AudienceMode;
}

const BCS_COLORS: Record<string, string> = {
  "Class I": "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
  "Class II": "bg-amber-500/20 border-amber-500/45 text-amber-200",
  "Class III": "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  "Class IV": "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

function BcsQuadrantPlot({
  log10D0Free,
  log10D0Salt,
  peff,
  saltName,
}: {
  log10D0Free: number;
  log10D0Salt: number;
  peff: number;
  saltName: string;
}) {
  const w = 360;
  const h = 230;
  const padL = 46;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const mapX = (logD0: number) => {
    const clamped = Math.max(-2, Math.min(3, logD0));
    return padL + ((clamped + 2) / 5) * pw;
  };
  const mapY = (p: number) => {
    const lp = Math.log10(Math.max(0.05, Math.min(20, p)));
    const lo = Math.log10(0.05);
    const hi = Math.log10(20);
    return padT + ph - ((lp - lo) / (hi - lo)) * ph;
  };

  const xSplit = mapX(0); // D0 = 1 -> log10(D0) = 0
  const ySplit = mapY(1.5); // Peff = 1.5 x 10^-4 cm/s

  const fx = mapX(log10D0Free);
  const fy = mapY(peff);
  const sx = mapX(log10D0Salt);
  const sy = mapY(peff);
  const moved = Math.abs(sx - fx) > 4;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[230px] rounded-lg bg-[#0b1220] border border-slate-800">
      {/* Quadrant backgrounds */}
      <rect x={padL} y={padT} width={xSplit - padL} height={ySplit - padT} fill="#10b981" fillOpacity={0.12} />
      <rect x={xSplit} y={padT} width={padL + pw - xSplit} height={ySplit - padT} fill="#f59e0b" fillOpacity={0.11} />
      <rect x={padL} y={ySplit} width={xSplit - padL} height={padT + ph - ySplit} fill="#06b6d4" fillOpacity={0.11} />
      <rect x={xSplit} y={ySplit} width={padL + pw - xSplit} height={padT + ph - ySplit} fill="#f43f5e" fillOpacity={0.11} />

      {/* Quadrant dividers */}
      <line x1={xSplit} y1={padT} x2={xSplit} y2={padT + ph} stroke="#475569" strokeDasharray="4 3" strokeWidth={1.2} />
      <line x1={padL} y1={ySplit} x2={padL + pw} y2={ySplit} stroke="#475569" strokeDasharray="4 3" strokeWidth={1.2} />

      {/* Quadrant labels (two crisp short lines so they never collide) */}
      <text x={padL + 8} y={padT + 15} fill="#6ee7b7" fontSize="10.5" fontWeight="700">BCS I</text>
      <text x={padL + 8} y={padT + 27} fill="#6ee7b7" fontSize="8.5" fillOpacity={0.85}>High Sol · High Perm</text>
      <text x={xSplit + 8} y={padT + 15} fill="#fcd34d" fontSize="10.5" fontWeight="700">BCS II</text>
      <text x={xSplit + 8} y={padT + 27} fill="#fcd34d" fontSize="8.5" fillOpacity={0.85}>Low Sol · High Perm</text>
      <text x={padL + 8} y={padT + ph - 19} fill="#67e8f9" fontSize="10.5" fontWeight="700">BCS III</text>
      <text x={padL + 8} y={padT + ph - 7} fill="#67e8f9" fontSize="8.5" fillOpacity={0.85}>High Sol · Low Perm</text>
      <text x={xSplit + 8} y={padT + ph - 19} fill="#fda4af" fontSize="10.5" fontWeight="700">BCS IV</text>
      <text x={xSplit + 8} y={padT + ph - 7} fill="#fda4af" fontSize="8.5" fillOpacity={0.85}>Low Sol · Low Perm</text>

      {/* Border */}
      <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="#334155" strokeWidth={1} />

      {/* Connecting shift arrow */}
      {moved && (
        <line x1={fx} y1={fy} x2={sx} y2={sy} stroke="#38bdf8" strokeWidth={2} strokeDasharray="3 2" />
      )}

      {/* Free form marker */}
      <circle cx={fx} cy={fy} r={6} fill="#94a3b8" stroke="#0f172a" strokeWidth={1.5} />
      <text x={fx} y={fy - 10} fill="#cbd5e1" fontSize="9.5" textAnchor="middle">Free</text>

      {/* Selected salt marker */}
      <circle cx={sx} cy={sy} r={6.5} fill="#22d3ee" stroke="#0f172a" strokeWidth={1.5} />
      {moved && (
        <text x={sx} y={sy + 16} fill="#67e8f9" fontSize="9.5" textAnchor="middle" fontWeight="600">
          {saltName.split(" ")[0]}
        </text>
      )}

      {/* Axis labels */}
      <text x={padL + pw / 2} y={h - 8} fill="#94a3b8" fontSize="10" textAnchor="middle">
        log₁₀(Dose Number D₀)  ← Better Solubility  |  D₀ = 1  |  Solubility-Limited →
      </text>
      <text
        x={14}
        y={padT + ph / 2}
        fill="#94a3b8"
        fontSize="10"
        textAnchor="middle"
        transform={`rotate(-90 14 ${padT + ph / 2})`}
      >
        Peff (×10⁻⁴ cm/s)
      </text>
    </svg>
  );
}

export const FormulationTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "agro_herbicide",
  onOpenFieldLab,
  audience,
}) => {
  const defaultLens: "pharma" | "agro" = domainProfile.startsWith("agro_") ? "agro" : "pharma";
  const [lens, setLens] = useState<"pharma" | "agro">(defaultLens);
  const [saltId, setSaltId] = useState<string>("free");
  const [doseMg, setDoseMg] = useState<number>(100);
  const [mpOverride, setMpOverride] = useState<string>("");
  const [sprayPh, setSprayPh] = useState<number>(6.5);
  const [hardnessPpm, setHardnessPpm] = useState<number>(150);
  const [adjuvantId, setAdjuvantId] = useState<string>("none");
  const [data, setData] = useState<FormulationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);

  const runAnalysis = useCallback(
    async (overrides?: {
      lens?: "pharma" | "agro";
      saltId?: string;
      doseMg?: number;
      mpOverride?: string;
      sprayPh?: number;
      hardnessPpm?: number;
      adjuvantId?: string;
    }) => {
      if (!activeSmiles.trim()) return;
      setLoading(true);
      setErr(null);
      const mpStr = (overrides?.mpOverride ?? mpOverride).trim();
      const parsedMp = mpStr !== "" && Number.isFinite(Number(mpStr)) ? Number(mpStr) : null;
      try {
        const res = await mollabApi.analyzeFormulation({
          smiles: activeSmiles,
          name: activeName,
          lens: overrides?.lens ?? lens,
          salt_id: overrides?.saltId ?? saltId,
          dose_mg: overrides?.doseMg ?? doseMg,
          melting_point_c: parsedMp,
          spray_ph: overrides?.sprayPh ?? sprayPh,
          water_hardness_ppm: overrides?.hardnessPpm ?? hardnessPpm,
          adjuvant_id: overrides?.adjuvantId ?? adjuvantId,
        });
        setData(res);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Formulation analysis failed.");
      } finally {
        setLoading(false);
      }
    },
    [activeSmiles, activeName, lens, saltId, doseMg, mpOverride, sprayPh, hardnessPpm, adjuvantId]
  );

  useEffect(() => {
    const nextLens: "pharma" | "agro" = domainProfile.startsWith("agro_") ? "agro" : "pharma";
    setLens((prev) => {
      if (prev === nextLens) return prev;
      void runAnalysis({ lens: nextLens });
      return nextLens;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domainProfile]);

  useEffect(() => {
    setSaltId("free");
    void runAnalysis({ saltId: "free" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles]);

  if (!activeSmiles.trim()) {
    return (
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-8 text-center text-xs text-slate-400">
        Select or draw a molecule first to explore salt selection, pH-solubility, BCS class, and spray-tank formulation.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setLens("pharma");
                  void runAnalysis({ lens: "pharma" });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold whitespace-nowrap ${
                  lens === "pharma"
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <Pill className="w-3.5 h-3.5 shrink-0" />
                Pharma Oral / BCS
              </button>
              <button
                type="button"
                onClick={() => {
                  setLens("agro");
                  void runAnalysis({ lens: "agro" });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold whitespace-nowrap ${
                  lens === "agro"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <Sprout className="w-3.5 h-3.5 shrink-0" />
                Agro Spray-Tank
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void runAnalysis()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Recalculate
            </button>
            {lens === "agro" && onOpenFieldLab && (
              <button
                type="button"
                onClick={onOpenFieldLab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold whitespace-nowrap"
              >
                <Sprout className="w-3.5 h-3.5 shrink-0" />
                Open Field Lab Tank Mix &amp; GIS →
              </button>
            )}
          </div>

          <SaveToNotebookButton
            entryKey={`formulation:${data?.canonical_smiles || activeSmiles}:${saltId}:${lens}`}
            buildPayload={() => ({
              title: `Formulation & Salt Screen: ${data?.name || activeName || activeSmiles}`,
              content: data
                ? `${data.decision_badge}\n\n${data.plain_summary}\n\nChemist Readout: ${data.chemist_summary}`
                : `Formulation screen for ${activeName || activeSmiles}`,
              category: "lab_note",
              active_smiles: data?.canonical_smiles || activeSmiles,
              active_name: data?.name || activeName,
              tags: ["formulation", "salt-screen", lens],
              project_id: activeProjectId ? Number(activeProjectId) : null,
            })}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-[11px]">
          <div className="md:col-span-4">
            <label className="text-[10.5px] text-slate-400 block mb-1">Active Counterion / Salt Form</label>
            <select
              aria-label="Counterion selector"
              value={saltId}
              onChange={(e) => {
                const next = e.target.value;
                setSaltId(next);
                void runAnalysis({ saltId: next });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
            >
              {(data?.salt_matrix || [{ id: "free", name: "Free Form (Neutral)", verdict: "Free Form" }]).map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} — {row.verdict}
                </option>
              ))}
            </select>
          </div>

          {lens === "pharma" ? (
            <>
              <div className="md:col-span-4">
                <label className="text-[10.5px] text-slate-400 block mb-1">
                  Oral Dose: <strong className="text-slate-100 tabular-nums">{doseMg} mg</strong>
                </label>
                <input
                  type="range"
                  min={5}
                  max={1000}
                  step={5}
                  value={doseMg}
                  onChange={(e) => setDoseMg(Number(e.target.value))}
                  onMouseUp={() => void runAnalysis({ doseMg })}
                  onTouchEnd={() => void runAnalysis({ doseMg })}
                  className="w-full accent-cyan-400"
                />
              </div>
              <div className="md:col-span-4">
                <label className="text-[10.5px] text-slate-400 block mb-1">
                  Melting Point Override (°C, optional)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={mpOverride}
                    onChange={(e) => setMpOverride(e.target.value)}
                    placeholder={data ? `Est. ${data.melting_point_c} °C` : "e.g. 152"}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => void runAnalysis({ mpOverride })}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold whitespace-nowrap"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="md:col-span-3">
                <label className="text-[10.5px] text-slate-400 block mb-1">
                  Spray-Tank pH: <strong className="text-slate-100 tabular-nums">{sprayPh.toFixed(1)}</strong>
                </label>
                <input
                  type="range"
                  min={3}
                  max={10}
                  step={0.5}
                  value={sprayPh}
                  onChange={(e) => setSprayPh(Number(e.target.value))}
                  onMouseUp={() => void runAnalysis({ sprayPh })}
                  onTouchEnd={() => void runAnalysis({ sprayPh })}
                  className="w-full accent-emerald-400"
                />
              </div>
              <div className="md:col-span-3">
                <label className="text-[10.5px] text-slate-400 block mb-1">
                  Water Hardness: <strong className="text-slate-100 tabular-nums">{hardnessPpm} ppm</strong>
                </label>
                <input
                  type="range"
                  min={0}
                  max={600}
                  step={25}
                  value={hardnessPpm}
                  onChange={(e) => setHardnessPpm(Number(e.target.value))}
                  onMouseUp={() => void runAnalysis({ hardnessPpm })}
                  onTouchEnd={() => void runAnalysis({ hardnessPpm })}
                  className="w-full accent-amber-400"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[10.5px] text-slate-400 block mb-1">Adjuvant</label>
                <select
                  aria-label="Adjuvant selector"
                  value={adjuvantId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAdjuvantId(next);
                    void runAnalysis({ adjuvantId: next });
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                >
                  {(data?.agro_tank.adjuvants || [{ id: "none", name: "No Adjuvant" }]).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name.split(" (")[0]}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 flex items-center justify-between gap-2 text-xs text-rose-200">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => void runAnalysis()}
            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {data && (
        <>
          {/* Dual-Audience Summary Banner */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
                  <Beaker className="w-4 h-4 text-cyan-300" />
                  {data.name}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold">
                  {data.decision_badge}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-300">
                  {data.dominant_type}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-slate-300 tabular-nums">
                <span>S₀ {data.s0_intrinsic_mg_ml.toFixed(3)} mg/mL</span>
                <span>·</span>
                <span>Tm {data.melting_point_c} °C{data.melting_point_estimated ? " (est)" : ""}</span>
                <span>·</span>
                <span>SF {data.salt_factor}</span>
              </div>
            </div>
            {audience !== "chemist" && (
              <p className="text-xs text-slate-200 leading-relaxed">
                <strong className="text-emerald-300">Plain English: </strong>
                {data.plain_summary}
              </p>
            )}
            {audience !== "plain" && (
              <p className="text-[11px] font-mono text-cyan-200/90 leading-relaxed">
                <strong className="text-cyan-300 font-sans">Chemist Readout: </strong>
                {data.chemist_summary}
              </p>
            )}
          </div>

          {/* Charts Grid: pH-Solubility / LogD + BCS Quadrant or Agro Tank */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-xs text-slate-100 inline-flex items-center gap-1.5">
                  <Droplets className="w-4 h-4 text-cyan-300" />
                  pH–Solubility (mg/mL) &amp; LogD Profile
                </div>
                <span className="text-[10.5px] text-slate-400">
                  Free form (slate) vs {data.salt_name} (cyan) &middot; LogD (amber)
                </span>
              </div>

              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.curve} margin={{ top: 22, right: 16, left: 4, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="ph" stroke="#94a3b8" tick={{ fontSize: 10 }} label={{ value: "pH", position: "insideBottomRight", offset: -4, fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis yAxisId="sol" stroke="#22d3ee" tick={{ fontSize: 10 }} label={{ value: "mg/mL", angle: -90, position: "insideLeft", fill: "#22d3ee", fontSize: 10 }} />
                    <YAxis yAxisId="logd" orientation="right" stroke="#f59e0b" tick={{ fontSize: 10 }} label={{ value: "LogD", angle: 90, position: "insideRight", fill: "#f59e0b", fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "10.5px" }}
                    />
                    {lens === "pharma" ? (
                      <>
                        <ReferenceLine x={1.2} yAxisId="sol" stroke="#64748b" strokeDasharray="3 3" label={{ value: "pH 1.2", fill: "#94a3b8", fontSize: 9, position: "top" }} />
                        <ReferenceLine x={5.0} yAxisId="sol" stroke="#64748b" strokeDasharray="3 3" label={{ value: "FeSSIF", fill: "#94a3b8", fontSize: 9, position: "top" }} />
                        <ReferenceLine x={6.5} yAxisId="sol" stroke="#38bdf8" strokeDasharray="3 3" label={{ value: "FaSSIF", fill: "#38bdf8", fontSize: 9, position: "top" }} />
                      </>
                    ) : (
                      <ReferenceLine x={data.agro_tank.spray_ph} yAxisId="sol" stroke="#10b981" strokeDasharray="3 3" label={{ value: "Tank pH", fill: "#6ee7b7", fontSize: 9, position: "top" }} />
                    )}
                    <Line yAxisId="sol" type="monotone" dataKey="s_free_mg_ml" name="Free Form (mg/mL)" stroke="#94a3b8" strokeWidth={2} dot={false} />
                    <Line yAxisId="sol" type="monotone" dataKey="s_salt_mg_ml" name={`${data.salt_name} (mg/mL)`} stroke="#22d3ee" strokeWidth={2.5} dot={false} />
                    <Line yAxisId="logd" type="monotone" dataKey="logd" name="LogD(pH)" stroke="#f59e0b" strokeWidth={1.8} strokeDasharray="4 2" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {lens === "pharma" ? (
              <div className="xl:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-xs text-slate-100">
                    BCS Class I–IV Quadrant Map ({data.pharma_bcs.dose_mg} mg dose)
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
                    <span className={`px-2 py-0.5 rounded border ${BCS_COLORS[data.pharma_bcs.bcs_class_free] || "bg-slate-800"}`}>
                      Free: {data.pharma_bcs.bcs_class_free}
                    </span>
                    <span className="text-slate-500">→</span>
                    <span className={`px-2 py-0.5 rounded border ${BCS_COLORS[data.pharma_bcs.bcs_class_salt] || "bg-slate-800"}`}>
                      Salt: {data.pharma_bcs.bcs_class_salt}
                    </span>
                  </div>
                </div>

                <BcsQuadrantPlot
                  log10D0Free={data.pharma_bcs.log10_d0_free}
                  log10D0Salt={data.pharma_bcs.log10_d0_salt}
                  peff={data.pharma_bcs.peff_cm_s_e4}
                  saltName={data.salt_name}
                />

                <div className="space-y-1 text-[11px] text-slate-300">
                  {data.pharma_bcs.strategies.map((st, idx) => (
                    <div key={idx}>• {st}</div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="xl:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-xs text-slate-100 inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-emerald-300" />
                    Agro Spray-Tank &amp; Hard-Water Compatibility
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                      data.agro_tank.hard_water_risk === "High"
                        ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                        : data.agro_tank.hard_water_risk === "Moderate"
                        ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                        : "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                    }`}
                  >
                    Hard-Water Risk: {data.agro_tank.hard_water_risk}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400">Recommended Architecture</div>
                    <div className="font-bold text-emerald-300">{data.agro_tank.recommended_formulation}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{data.agro_tank.formulation_rationale}</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400">Tank Conc vs. Solubility (pH {data.agro_tank.spray_ph})</div>
                    <div className="font-bold text-cyan-200 tabular-nums">
                      {data.agro_tank.s_spray_salt_mg_ml.toFixed(3)} / {data.agro_tank.tank_conc_mg_ml.toFixed(2)} mg/mL
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{data.agro_tank.hard_water_note}</div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[10.5px] border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5 pr-2 font-semibold">Adjuvant</th>
                        <th className="py-1.5 pr-2 font-semibold">Penetration</th>
                        <th className="py-1.5 pr-2 font-semibold">Score</th>
                        <th className="py-1.5 font-semibold">Verdict</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.agro_tank.adjuvants.map((adj) => {
                        const sel = adj.id === adjuvantId;
                        return (
                          <tr
                            key={adj.id}
                            onClick={() => {
                              setAdjuvantId(adj.id);
                              void runAnalysis({ adjuvantId: adj.id });
                            }}
                            className={`border-b border-slate-800/60 cursor-pointer transition ${
                              sel ? "bg-emerald-500/15 text-emerald-100" : "hover:bg-slate-900/60 text-slate-300"
                            }`}
                          >
                            <td className="py-1.5 pr-2 font-semibold">{adj.name}</td>
                            <td className="py-1.5 pr-2 font-mono">{adj.penetration_gain}</td>
                            <td className="py-1.5 pr-2 font-mono tabular-nums">{adj.compatibility_score}</td>
                            <td className="py-1.5">{adj.verdict}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Counterion & Salt Screening Matrix */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-xs text-slate-100">
                Counterion &amp; Salt Screening Matrix ({data.salt_matrix.length} forms — click any row to apply)
              </div>
              <span className="text-[10.5px] text-slate-400">
                &Delta;pKₐ &ge; 3.0 &rarr; Salt &middot; 0.0&ndash;2.9 &rarr; Co-crystal / Borderline
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-semibold">Counterion</th>
                    <th className="py-2 pr-3 font-semibold">Ion</th>
                    <th className="py-2 pr-3 font-semibold">&Delta;pKₐ</th>
                    <th className="py-2 pr-3 font-semibold">Verdict</th>
                    <th className="py-2 pr-3 font-semibold">Salt Factor</th>
                    <th className="py-2 pr-3 font-semibold">Boost</th>
                    <th className="py-2 pr-3 font-semibold">S(pH 1.2)</th>
                    <th className="py-2 pr-3 font-semibold">S(pH 6.5)</th>
                    <th className="py-2 font-semibold">Solid-State / Risk Note</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salt_matrix.map((row) => {
                    const isSel = row.id === saltId;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setSaltId(row.id);
                          void runAnalysis({ saltId: row.id });
                        }}
                        className={`border-b border-slate-800/60 cursor-pointer transition ${
                          isSel
                            ? "bg-cyan-500/15 text-slate-100"
                            : "hover:bg-slate-900/50 text-slate-300"
                        }`}
                      >
                        <td className="py-1.5 pr-3 font-semibold whitespace-nowrap">{row.name}</td>
                        <td className="py-1.5 pr-3 font-mono text-slate-400 whitespace-nowrap">{row.formula_ion}</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums">
                          {row.delta_pka !== null ? row.delta_pka.toFixed(1) : "—"}
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              row.verdict === "Salt"
                                ? "bg-emerald-500/15 border border-emerald-500/40 text-emerald-200"
                                : row.verdict === "Co-crystal / Borderline"
                                ? "bg-amber-500/15 border border-amber-500/40 text-amber-200"
                                : row.verdict === "Free Form"
                                ? "bg-cyan-500/15 border border-cyan-500/40 text-cyan-200"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {row.verdict}
                          </span>
                        </td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums">{row.salt_factor}</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums text-cyan-200">{row.solubility_boost}&times;</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums">{row.s_gastric_mg_ml.toFixed(3)}</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums">{row.s_fassif_mg_ml.toFixed(3)}</td>
                        <td className="py-1.5 text-[10.5px] text-slate-400 min-w-[200px]">{row.risk_notes}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
