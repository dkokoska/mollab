import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Play, Sparkles, Wind } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { useElapsedSeconds } from "../../useElapsedSeconds";
import type { ProMaskCandidateItem, ProMaskEnumResponse } from "../../types";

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
  onDiagnoseCandidate: (smiles: string, name: string) => void;
  onOpenInLeadLab?: (
    smiles: string,
    name: string,
    objective?: string,
    sourceLabel?: string
  ) => void;
}

const PRO_MASK_PRESETS: { label: string; smiles: string; name: string; ic50Nm: number }[] = [
  { label: "2,4-D Free Acid", smiles: "O=C(O)COc1ccc(Cl)cc1Cl", name: "2,4-D", ic50Nm: 15 },
  { label: "Dicamba Acid", smiles: "COc1c(Cl)ccc(Cl)c1C(=O)O", name: "Dicamba", ic50Nm: 20 },
  {
    label: "Quizalofop Free Acid",
    smiles: "CC(Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1)C(=O)O",
    name: "Quizalofop Acid",
    ic50Nm: 10,
  },
  {
    label: "GST/UGT-Labile Phenol Hit",
    smiles: "Oc1ccc(Cl)c(NC(=O)CCl)c1",
    name: "Chloro-Phenol Hit",
    ic50Nm: 12,
  },
];

const DRIFT_BADGE: Record<string, string> = {
  Low: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  Moderate: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  High: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

const DRIFT_COLOR: Record<string, string> = {
  Low: "#10b981",
  Moderate: "#f59e0b",
  High: "#f43f5e",
};

export const ProHerbicideMaskSubPanel: React.FC<Props> = ({
  smiles,
  name,
  enzymeIc50Nm,
  targetCompartment,
  targetTissue,
  kmRatio,
  audience,
  onChangeSmilesName,
  onChangeActive,
  onDiagnoseCandidate,
  onOpenInLeadLab,
}) => {
  const [res, setRes] = useState<ProMaskEnumResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seqRef = useRef(0);
  const elapsed = useElapsedSeconds(loading);

  const runEnum = useCallback(
    async (overrides?: { smiles?: string; name?: string; enzyme_ic50_nm?: number }) => {
      const targetSmi = (overrides?.smiles ?? smiles).trim();
      if (!targetSmi) return;
      const seq = ++seqRef.current;
      setLoading(true);
      setErr(null);
      try {
        const out = await mollabApi.enumerateProMasks({
          smiles: targetSmi,
          name: (overrides?.name ?? name).trim() || "Parent",
          enzyme_ic50_nm: overrides?.enzyme_ic50_nm ?? enzymeIc50Nm,
          target_compartment: targetCompartment,
          target_tissue: targetTissue,
          substrate_km_ratio: kmRatio,
        });
        if (seq === seqRef.current) setRes(out);
      } catch (e) {
        if (seq === seqRef.current) {
          setErr(e instanceof Error ? e.message : "Pro-mask enumeration failed");
        }
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [smiles, name, enzymeIc50Nm, targetCompartment, targetTissue, kmRatio]
  );

  useEffect(() => {
    if (smiles.trim() && !res && !loading) {
      void runEnum();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  const chartRows = useMemo(() => {
    if (!res) return [];
    const list: ProMaskCandidateItem[] = [res.parent, ...res.candidates];
    return list.map((item) => ({
      shortLabel: item.id === "parent_unmasked" ? "Parent (Unmasked)" : item.label.replace(/\s*\(.+?\)/g, ""),
      cuticle_score: item.cuticle_score,
      overall_translation_score: item.overall_translation_score,
      drift_risk_level: item.drift_risk_level,
      est_vapor_pressure_mpa: item.est_vapor_pressure_mpa,
    }));
  }, [res]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-100 text-[13px] flex items-center gap-2">
              <Wind className="w-4 h-4 text-amber-300" />
              <span>Automated Pro-Herbicide Masking &amp; Vapor Drift Guard</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Generates removable ester, ether-ester, carbonate, and carbamate caps on polar acids/phenols/anilines and flags volatile esters that risk off-target vapor drift.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runEnum()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? `Enumerating (${elapsed}s)` : "Generate Pro-Forms"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Polar / Labile Presets:
          </span>
          {PRO_MASK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                onChangeSmilesName(p.smiles, p.name);
                onChangeActive(p.smiles, p.name);
                void runEnum({ smiles: p.smiles, name: p.name, enzyme_ic50_nm: p.ic50Nm });
              }}
              className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] transition"
            >
              {p.label}
            </button>
          ))}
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
            verdict={
              res.best_candidate
                ? res.best_candidate.drift_risk_level === "Low"
                  ? "go"
                  : "caution"
                : "info"
            }
            verdictLabel={res.best_candidate ? res.best_candidate.verdict_tag : "No Maskable Handle"}
            summary={showPlain ? res.layperson_takeaway : res.chemist_takeaway}
            metrics={[
              {
                label: "Handle",
                value: res.detected_handle.replace("_", " "),
                tone: "cyan",
              },
              {
                label: "Best Cuticle",
                value: res.best_candidate ? `${res.best_candidate.cuticle_score}/100` : `${res.parent.cuticle_score}/100`,
                tone: "emerald",
              },
              {
                label: "Margin Gain",
                value: res.best_candidate ? `${res.best_candidate.margin_fold_vs_parent}x` : "1.0x",
                tone: "amber",
              },
              {
                label: "Best Drift Risk",
                value: res.best_candidate ? res.best_candidate.drift_risk_level : res.parent.drift_risk_level,
                tone: res.best_candidate?.drift_risk_level === "Low" ? "emerald" : "rose",
              },
            ]}
            provenance={{
              kind: "insilico",
              label: res.re_masked_from_ester ? "Unmasked & Re-Capped" : "RDKit Pro-Form Screen",
              detail: res.chemist_takeaway,
            }}
            action={
              res.best_candidate && onOpenInLeadLab
                ? {
                    label: "Optimize Best Pro-Form in Lead Lab →",
                    onClick: () =>
                      onOpenInLeadLab(
                        res.best_candidate!.smiles,
                        `${name} (${res.best_candidate!.label})`,
                        "Preserve low vapor drift (VP < 2 mPa) and cLogP 2.0-3.8 while improving enzyme affinity",
                        `Pro-Mask Winner (${res.best_candidate!.label})`
                      ),
                    tone: "emerald",
                  }
                : undefined
            }
          />

          {showPlain && (
            <div className="bg-[#0d1424] border border-amber-500/30 rounded-xl p-4 space-y-1.5">
              <div className="font-bold text-[12.5px] text-amber-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>In Plain English &mdash; Picking a Leaf-Friendly Cap That Won&apos;t Evaporate</span>
              </div>
              <p className="text-[11.5px] text-slate-200 leading-relaxed">{res.layperson_takeaway}</p>
            </div>
          )}

          {showChemist && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 text-[11px] font-mono text-cyan-200">
              {res.chemist_takeaway}
            </div>
          )}

          {res.candidates.length > 0 && (
            <>
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                <div>
                  <h4 className="font-bold text-slate-100 text-[12px]">
                    Cuticle Penetration Score Color-Coded by Vapor Drift Safety
                  </h4>
                  <p className="text-[10.5px] text-slate-400">
                    Green = Low off-target vapor drift (&lt;2 mPa) &middot; Amber = Moderate volatility &middot; Rose = High vapor drift hazard (&ge;15 mPa)
                  </p>
                </div>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} margin={{ top: 10, right: 16, left: 0, bottom: 26 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="shortLabel"
                        stroke="#94a3b8"
                        tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        angle={-15}
                        textAnchor="end"
                        interval={0}
                        height={45}
                      />
                      <YAxis
                        domain={[0, 100]}
                        stroke="#94a3b8"
                        tick={{ fill: "#cbd5e1", fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          borderColor: "#334155",
                          borderRadius: 8,
                          fontSize: 11,
                        }}
                        formatter={(val: number, _name: string, props: { payload?: { drift_risk_level?: string; est_vapor_pressure_mpa?: number } }) => [
                          `${val}/100 (Drift: ${props.payload?.drift_risk_level}, ~${props.payload?.est_vapor_pressure_mpa} mPa)`,
                          "Cuticle Score",
                        ]}
                      />
                      <Bar dataKey="cuticle_score" radius={[6, 6, 0, 0]}>
                        {chartRows.map((entry) => (
                          <Cell
                            key={entry.shortLabel}
                            fill={DRIFT_COLOR[entry.drift_risk_level] || "#38bdf8"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Ranked Comparison Table */}
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Pro-Form</th>
                      <th className="py-2 px-2">MW</th>
                      <th className="py-2 px-2">cLogP</th>
                      <th className="py-2 px-2">Cuticle</th>
                      <th className="py-2 px-2">Margin Gain</th>
                      <th className="py-2 px-2">Est. VP (mPa)</th>
                      <th className="py-2 px-2">Vapor Drift</th>
                      <th className="py-2 px-2">Verdict</th>
                      <th className="py-2 pl-2 text-right">Diagnose</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[res.parent, ...res.candidates].map((row) => (
                      <tr
                        key={row.id}
                        className={`border-b border-slate-800/60 hover:bg-slate-900/50 ${
                          row.id === res.best_candidate?.id ? "bg-emerald-500/8" : ""
                        }`}
                      >
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-slate-100">{row.label}</div>
                          {showPlain && (
                            <div className="text-[10px] text-slate-400 max-w-xs">{row.plain_note}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-300">{row.mw}</td>
                        <td className="py-2 px-2 font-mono text-slate-300">{row.clogp}</td>
                        <td className="py-2 px-2 font-mono text-slate-200">{row.cuticle_score}/100</td>
                        <td className="py-2 px-2 font-mono font-bold text-emerald-300">
                          {row.margin_fold_vs_parent}x
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-300">{row.est_vapor_pressure_mpa}</td>
                        <td className="py-2 px-2">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                              DRIFT_BADGE[row.drift_risk_level] || "bg-slate-800 border-slate-700 text-slate-200"
                            }`}
                          >
                            {row.drift_risk_level}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-slate-200 font-medium">{row.verdict_tag}</td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDiagnoseCandidate(row.smiles, `${name} (${row.label})`)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                          >
                            6-Barrier <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
