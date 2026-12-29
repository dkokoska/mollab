import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy, FlaskConical, Play, Search, Waves } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DomainProfileId,
  HplcScoutResponse,
  HrmsWatchlistResponse,
} from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile: DomainProfileId;
  audience: AudienceMode;
  onSelectSpecies: (smiles: string, name: string) => void;
}

export const HrmsAndHplcPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile,
  audience,
  onSelectSpecies,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [observedMz, setObservedMz] = useState("");
  const [polarity, setPolarity] = useState<"pos" | "neg" | "both">("pos");
  const [ppmTol, setPpmTol] = useState<number>(10);
  const [hrms, setHrms] = useState<HrmsWatchlistResponse | null>(null);
  const [hplc, setHplc] = useState<HplcScoutResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const runBoth = useCallback(
    async (obsOverride?: number | null, polOverride?: "pos" | "neg" | "both") => {
      const clean = activeSmiles.trim();
      if (!clean) return;
      setLoading(true);
      setErr(null);
      try {
        const obsVal =
          obsOverride !== undefined
            ? obsOverride
            : observedMz.trim()
            ? Number(observedMz)
            : null;
        const [rHrms, rHplc] = await Promise.all([
          mollabApi.computeHrmsWatchlist({
            smiles: clean,
            name: activeName,
            domain_profile: domainProfile,
            observed_mz: obsVal && Number.isFinite(obsVal) && obsVal > 0 ? obsVal : null,
            polarity: polOverride ?? polarity,
            ppm_tol: ppmTol,
          }),
          mollabApi.computeHplcMethodScout({
            smiles: clean,
            name: activeName,
            domain_profile: domainProfile,
          }),
        ]);
        setHrms(rHrms);
        setHplc(rHplc);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to compute HRMS watchlist / HPLC scout.");
      } finally {
        setLoading(false);
      }
    },
    [activeSmiles, activeName, domainProfile, observedMz, polarity, ppmTol]
  );

  useEffect(() => {
    void runBoth(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles, domainProfile]);

  const copyText = (lbl: string, txt: string) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopied(lbl);
    window.setTimeout(() => setCopied(null), 1200);
  };

  const parentAdduct = hrms?.watchlist[0]?.adducts?.[0];
  const metabSpecies = hrms?.watchlist.find((w) => w.kind === (isAgro ? "degradate" : "metabolite")) || hrms?.watchlist[1];

  return (
    <div className="space-y-4 text-xs">
      {/* Domain Context Header */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-cyan-400" />
          <span className="font-semibold text-slate-100">
            HRMS Exact Mass Δppm Watchlist &amp; HPLC / LC-MS Method Scout
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              isAgro
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
            }`}
          >
            {isAgro ? "Agro Lens · QuEChERS / EU MRL 0.01 mg/kg" : "Pharma Lens · ICH Q3A/Q3B / CYP Metabolites"}
          </span>
        </div>

        <SaveToNotebookButton
          entryKey={`lcms-scout-${activeSmiles}-${domainProfile}`}
          buildPayload={() => ({
            project_id: activeProjectId ? Number(activeProjectId) : null,
            category: "lab_note",
            title: `HRMS & HPLC Method Scout — ${activeName || activeSmiles}`,
            content: [
              hrms ? `### HRMS Watchlist (${hrms.parent_formula}, ${hrms.parent_exact_mass} Da)\n${hrms.plain_summary}` : "",
              hplc
                ? `### HPLC Method Scout (${hplc.mode})\n- **Column:** ${hplc.column}\n- **Mobile Phase:** ${hplc.mobile_phase_a} / ${hplc.mobile_phase_b}\n- **Gradient:** ${hplc.gradient_start_b_pct}%→${hplc.gradient_end_b_pct}% B (${hplc.gradient_time_min} min)\n- **Polarity / UV:** ${hplc.ionization_polarity} · ${hplc.uv_wavelength_nm}\n${hplc.domain_qc_notes.map((n) => `- ${n}`).join("\n")}`
                : "",
            ].filter(Boolean).join("\n\n"),
            active_smiles: activeSmiles,
            active_name: activeName,
            tags: ["analytical", "hrms", "hplc", "lc-ms"],
          })}
        />
      </div>

      {err && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT: HRMS Δppm Matcher & Watchlist */}
        <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InfoTooltip term="hrms_ppm_error" showIcon>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                HRMS Exact Mass Δppm Matcher
              </h3>
            </InfoTooltip>
            <div className="flex flex-wrap gap-1">
              {parentAdduct && (
                <button
                  type="button"
                  onClick={() => {
                    const mStr = parentAdduct.mz.toFixed(4);
                    setObservedMz(mStr);
                    void runBoth(Number(mStr));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-cyan-200"
                >
                  Test Parent {parentAdduct.label}
                </button>
              )}
              {metabSpecies?.adducts?.[0] && (
                <button
                  type="button"
                  onClick={() => {
                    const mStr = (metabSpecies.adducts[0].mz + 0.0005).toFixed(4);
                    setObservedMz(mStr);
                    void runBoth(Number(mStr));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-amber-200"
                >
                  Test {metabSpecies.kind === "degradate" ? "Degradate" : "Metabolite"}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <input
                type="number"
                step={0.0001}
                value={observedMz}
                onChange={(e) => setObservedMz(e.target.value)}
                placeholder="Observed m/z (e.g. 340.0491)"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-emerald-200"
              />
            </div>
            <select
              value={polarity}
              onChange={(e) => setPolarity(e.target.value as "pos" | "neg" | "both")}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
            >
              <option value="pos">ESI+ Adducts</option>
              <option value="neg">ESI− Adducts</option>
              <option value="both">Both ESI+/ESI−</option>
            </select>
            <select
              value={ppmTol}
              onChange={(e) => setPpmTol(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
            >
              <option value={5}>±5 ppm</option>
              <option value={10}>±10 ppm</option>
              <option value={25}>±25 ppm</option>
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runBoth()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Match
            </button>
          </div>

          {hrms && audience !== "chemist" && (
            <div className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
              {hrms.plain_summary}
            </div>
          )}
          {hrms && audience !== "plain" && (
            <div className="text-[10px] font-mono text-cyan-300/90">{hrms.chemist_detail}</div>
          )}

          {/* Observed m/z Matches Table */}
          {hrms && hrms.matches.length > 0 && (
            <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-[200px] overflow-y-auto">
              <table className="w-full text-[11px] text-left tabular-nums">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[9.5px] sticky top-0">
                  <tr>
                    <th className="px-2.5 py-1.5">Species</th>
                    <th className="px-2 py-1.5">Adduct</th>
                    <th className="px-2 py-1.5 text-right">Calc m/z</th>
                    <th className="px-2 py-1.5 text-right">Δppm</th>
                    <th className="px-2 py-1.5">Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {hrms.matches.slice(0, 8).map((m, i) => (
                    <tr key={i} className="hover:bg-slate-900/60">
                      <td className="px-2.5 py-1.5">
                        <div className="font-semibold text-slate-100 truncate max-w-[190px]">{m.species_name}</div>
                        <div className="text-[9.5px] text-slate-400 font-mono">{m.kind} · {m.formula}</div>
                      </td>
                      <td className="px-2 py-1.5 font-mono text-cyan-200">{m.adduct}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-200">{m.calc_mz.toFixed(4)}</td>
                      <td className={`px-2 py-1.5 text-right font-mono font-bold ${Math.abs(m.delta_ppm) < 5 ? "text-emerald-300" : Math.abs(m.delta_ppm) <= ppmTol ? "text-amber-200" : "text-rose-300"}`}>
                        {m.delta_ppm >= 0 ? "+" : ""}{m.delta_ppm.toFixed(2)}
                      </td>
                      <td className="px-2 py-1.5 text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded border ${m.within_tol ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200" : "bg-slate-900 border-slate-700 text-slate-400"}`}>
                          {m.match_grade}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Watchlist Species Cards */}
          {hrms && (
            <div className="space-y-2 pt-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Target Watchlist ({hrms.watchlist.length} species — click adduct to copy m/z)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                {hrms.watchlist.map((sp, i) => (
                  <div
                    key={`${sp.smiles}-${i}`}
                    className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5 flex gap-2.5 items-start"
                  >
                    <div className="mol-svg-dark w-[82px] h-[54px] shrink-0 rounded border border-slate-800 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-full">
                      {sp.svg ? (
                        <SafeSvg svg={sp.svg} />
                      ) : (
                        <span className="text-[9px] font-mono text-slate-500">{sp.formula}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-100 truncate text-[10.5px]" title={sp.name}>
                          {sp.name}
                        </span>
                        <span
                          className={`px-1 py-0 rounded text-[8.5px] uppercase font-bold shrink-0 ${
                            sp.kind === "parent"
                              ? "bg-emerald-500/20 text-emerald-200"
                              : sp.kind === "degradate"
                              ? "bg-amber-500/20 text-amber-200"
                              : "bg-violet-500/20 text-violet-200"
                          }`}
                        >
                          {sp.kind}
                        </span>
                      </div>
                      <div className="text-[9.5px] font-mono text-slate-400">
                        {sp.formula} · {sp.exact_mass.toFixed(4)} Da
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {sp.adducts.slice(0, 2).map((ad) => {
                          const cid = `${i}-${ad.label}`;
                          return (
                            <button
                              key={ad.label}
                              type="button"
                              onClick={() => copyText(cid, ad.mz.toFixed(4))}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[9.5px] font-mono text-cyan-200"
                            >
                              {ad.label} {ad.mz.toFixed(4)}
                              {copied === cid ? <Check className="w-2.5 h-2.5 text-emerald-300" /> : <Copy className="w-2.5 h-2.5 opacity-60" />}
                            </button>
                          );
                        })}
                        {sp.kind !== "parent" && (
                          <button
                            type="button"
                            onClick={() => onSelectSpecies(sp.smiles, sp.name)}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9.5px] text-emerald-200"
                          >
                            Load
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: HPLC / LC-MS Method Scout */}
        <div className="xl:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <InfoTooltip term="hplc_method_scout" showIcon>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                HPLC / LC-MS Method Scout
              </h3>
            </InfoTooltip>
            {hplc && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold">
                {hplc.mode} · {hplc.ionization_polarity}
              </span>
            )}
          </div>

          {hplc && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Column</div>
                  <div className="font-semibold text-slate-100 mt-0.5">{hplc.column}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Retention Class</div>
                  <div className="font-semibold text-cyan-200 mt-0.5">{hplc.retention_class}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Mobile Phase A / B</div>
                  <div className="text-[10.5px] text-slate-200 mt-0.5">
                    A: {hplc.mobile_phase_a}<br />B: {hplc.mobile_phase_b}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">UV / Detection &amp; pH</div>
                  <div className="text-[10.5px] text-amber-200 mt-0.5">{hplc.uv_wavelength_nm}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{hplc.recommended_ph}</div>
                </div>
              </div>

              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={hplc.gradient_points} margin={{ top: 18, right: 12, bottom: 12, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="time_min" stroke="#94a3b8" fontSize={10} unit="m" />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={10} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1120", borderColor: "#334155", fontSize: "11px" }}
                      formatter={(val: any) => [`${val}% B`, "Organic"]}
                    />
                    <Area
                      type="linear"
                      dataKey="pct_b"
                      stroke="#22d3ee"
                      fill="#22d3ee"
                      fillOpacity={0.18}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                  <FlaskConical className="w-3.5 h-3.5" />
                  {hplc.domain_qc_title}
                </div>
                <ul className="space-y-1 text-[10.5px] text-slate-300 list-disc list-inside leading-snug">
                  {hplc.domain_qc_notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>

              {audience !== "chemist" && (
                <div className="text-[11px] text-slate-300">{hplc.plain_summary}</div>
              )}
              {audience !== "plain" && (
                <div className="text-[10px] font-mono text-cyan-300/90">{hplc.chemist_detail}</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
