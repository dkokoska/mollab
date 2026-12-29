import React, { useEffect, useState } from "react";
import { CheckCircle2, GitCompare, Network, ShieldCheck, Sparkles } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import type {
  CropHazardDatasetsResponse,
  MoaDeepResponse,
  OecdGroupingResponse,
  OecdToolboxStatusResponse,
  ReadAcrossResponse,
  TargetSelectivityResponse,
} from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import { CONF_BADGE } from "./shared";
import { SafeSvg } from "../../components/SafeSvg";

interface MechanismAnalogsLensProps {
  activeSmiles: string;
  activeName: string;
  hazardDs: CropHazardDatasetsResponse | null;
  moaDeepData: MoaDeepResponse | null;
  moaDeepLoading: boolean;
  moaDeepErr: string | null;
  moaSelectData: TargetSelectivityResponse | null;
  moaSelectLoading: boolean;
  moaSelectErr: string | null;
  onRunMoaDeep: (force: boolean) => void;
  onRunMoaSelectivity: (force: boolean) => void;
  raData: ReadAcrossResponse | null;
  raLoading: boolean;
  raErr: string | null;
  raElapsed: number;
  onRunReadAcross: (force: boolean) => void;
  onRunProfile: (smiles: string, name?: string, forceAdmet?: boolean) => void;
  onAddToCompare: (smiles: string, name: string) => void;
}

export const MechanismAnalogsLens: React.FC<MechanismAnalogsLensProps> = ({
  activeSmiles,
  activeName,
  hazardDs,
  moaDeepData,
  moaDeepLoading,
  moaDeepErr,
  moaSelectData,
  moaSelectLoading,
  moaSelectErr,
  onRunMoaDeep,
  onRunMoaSelectivity,
  raData,
  raLoading,
  raErr,
  raElapsed,
  onRunReadAcross,
  onRunProfile,
  onAddToCompare,
}) => {
  const moaPred = hazardDs?.moa_prediction;
  const [oecdStatus, setOecdStatus] = useState<OecdToolboxStatusResponse | null>(null);
  const [selectedProfilerGuid, setSelectedProfilerGuid] = useState("");
  const [selectedDbGuid, setSelectedDbGuid] = useState("");
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupErr, setGroupErr] = useState<string | null>(null);
  const [groupRes, setGroupRes] = useState<OecdGroupingResponse | null>(null);

  useEffect(() => {
    setGroupRes(null);
    setGroupErr(null);
  }, [activeSmiles]);

  useEffect(() => {
    if (IS_STANDALONE) return;
    mollabApi
      .getOecdStatus()
      .then((st) => {
        setOecdStatus(st);
        if (!selectedProfilerGuid && st.profilers?.length) {
          const defProf =
            st.profilers.find((p) => p.caption.toLowerCase().includes("aquatic toxicity moa by oasis")) ||
            st.profilers.find((p) => p.caption.toLowerCase().includes("dna binding by oecd")) ||
            st.profilers[0];
          if (defProf) setSelectedProfilerGuid(defProf.guid);
        }
      })
      .catch(() => {
        // non-fatal
      });
  }, []);

  const handleRunGrouping = async () => {
    setGroupLoading(true);
    setGroupErr(null);
    try {
      const res = await mollabApi.runOecdGrouping({
        smiles: activeSmiles,
        profiler_guid: selectedProfilerGuid || undefined,
        database_guids: selectedDbGuid ? [selectedDbGuid] : undefined,
        top_k: 12,
      });
      setGroupRes(res);
    } catch (e) {
      setGroupErr(e instanceof Error ? e.message : "OECD mechanistic grouping failed");
    } finally {
      setGroupLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Mode of Action (HRAC / FRAC / IRAC), ML+3D Novelty & Cross-Species Selectivity */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-violet-300 uppercase text-[11px] tracking-wider">
              Mode of Action (HRAC / FRAC / IRAC)
            </span>
            {moaPred?.dataset_synced && (
              <span className="text-[10px] text-slate-400 font-mono">
                {moaPred.structure_linked_count.toLocaleString()} /{" "}
                {moaPred.total_actives.toLocaleString()} SMILES-linked
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {moaPred?.predicted_code && (
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                  moaPred.novel_moa_candidate
                    ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                    : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                }`}
              >
                {moaPred.predicted_code}
              </span>
            )}
            {moaPred?.resistance_risk && (
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                  moaPred.resistance_risk.includes("High")
                    ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                    : moaPred.resistance_risk.includes("Medium")
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                }`}
              >
                Resistance Risk: {moaPred.resistance_risk}
              </span>
            )}
            {!IS_STANDALONE && (
              <>
                <button
                  type="button"
                  disabled={moaDeepLoading}
                  onClick={() => onRunMoaDeep(Boolean(moaDeepData))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-violet-500/20 hover:bg-violet-500/30 border-violet-500/45 text-[10.5px] font-semibold text-violet-100 disabled:opacity-50"
                >
                  <Sparkles className={`w-3 h-3 ${moaDeepLoading ? "animate-pulse" : ""}`} />
                  {moaDeepLoading ? "Analyzing ML + 3D..." : moaDeepData ? "Refresh ML + 3D" : "Deep MoA (ML + 3D)"}
                </button>
                <button
                  type="button"
                  disabled={moaSelectLoading}
                  onClick={() => onRunMoaSelectivity(Boolean(moaSelectData))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-[10.5px] font-semibold text-cyan-100 disabled:opacity-50"
                >
                  <GitCompare className={`w-3 h-3 ${moaSelectLoading ? "animate-spin" : ""}`} />
                  {moaSelectLoading ? "Querying ChEMBL..." : "Cross-Species Selectivity"}
                </button>
              </>
            )}
          </div>
        </div>

        {moaPred?.dataset_synced ? (
          <>
            <div className="text-[11px] text-slate-200">
              {moaPred.predicted_moa_label}
              {moaPred.predicted_chemical_class ? ` · Class: ${moaPred.predicted_chemical_class}` : ""}
            </div>
            {moaPred.neighbors.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {moaPred.neighbors.map((mn) => (
                  <button
                    key={`${mn.code_display}-${mn.active_name}`}
                    type="button"
                    onClick={() => onRunProfile(mn.canonical_smiles, mn.active_name, false)}
                    title={`${mn.code_display}: ${mn.moa_label}`}
                    className="px-2 py-1 rounded border bg-slate-950/70 border-slate-800 hover:border-cyan-500/45 text-[10px] text-slate-300 transition"
                  >
                    <span className="font-semibold text-cyan-200">{mn.code_display}</span>{" "}
                    <span>{mn.active_name}</span>{" "}
                    <span className="font-mono opacity-80">{(mn.tanimoto * 100).toFixed(0)}%</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="text-[11px] text-slate-400 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
            {IS_STANDALONE ? (
              <>
                Full HRAC/FRAC/IRAC MoA catalog sync is available in the self-hosted edition — run{" "}
                <strong>Cross-Species Selectivity</strong> directly.
              </>
            ) : (
              <>
                HRAC/FRAC/IRAC MoA catalog is not synced yet — sync Agro MoA under{" "}
                <a href="#/settings?tab=data" className="underline text-cyan-300 hover:text-cyan-200">
                  Settings → Data &amp; Caches
                </a>{" "}
                to classify Mode of Action automatically, or run <strong>Cross-Species Selectivity</strong> directly.
              </>
            )}
          </div>
        )}

        {moaDeepErr && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
            {moaDeepErr}
          </div>
        )}

        {moaDeepData && (
          <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                    moaDeepData.novelty_tier.includes("Novel-MoA")
                      ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                      : moaDeepData.novelty_tier.includes("Scaffold-Hop")
                      ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                  }`}
                >
                  {moaDeepData.novelty_tier}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-slate-200">
                  OOD Score: {moaDeepData.ood_novel_moa_score}/100
                </span>
                {moaDeepData.best_usrcat_sim != null && (
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-cyan-200">
                    Max 3D USRCAT: {moaDeepData.best_usrcat_sim}
                  </span>
                )}
              </div>
              {moaDeepData.ml_available && (
                <span className="text-[10px] text-slate-400 font-mono">
                  ML Ensemble ({moaDeepData.ml_classes_count} classes · CV Acc{" "}
                  {moaDeepData.ml_cv_accuracy != null ? `${(moaDeepData.ml_cv_accuracy * 100).toFixed(1)}%` : "—"} · F1{" "}
                  {moaDeepData.ml_cv_macro_f1 ?? "—"})
                </span>
              )}
            </div>

            <div className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5">
              {moaDeepData.interpretation}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {moaDeepData.top_k_ml_predictions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Multi-Class ML MoA Probabilities
                  </div>
                  {moaDeepData.top_k_ml_predictions.slice(0, 4).map((mp) => (
                    <div key={mp.code_display} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold text-slate-200 truncate">
                          {mp.code_display} — <span className="text-slate-400 font-normal">{mp.moa_label}</span>
                        </span>
                        <span className="font-mono text-violet-200 shrink-0 ml-2">
                          {(mp.probability * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className="h-full bg-violet-400"
                          style={{ width: `${Math.min(100, Math.max(3, mp.probability * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {moaDeepData.pharmacophore_3d_matches.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    3D USRCAT &amp; Gobbi Pharmacophore Hits
                  </div>
                  <div className="space-y-1">
                    {moaDeepData.pharmacophore_3d_matches.slice(0, 4).map((m3) => (
                      <button
                        key={`${m3.code_display}-${m3.active_name}`}
                        type="button"
                        onClick={() => onRunProfile(m3.canonical_smiles, m3.active_name, false)}
                        className="w-full text-left px-2 py-1 rounded border bg-slate-950/70 border-slate-800 hover:border-cyan-500/45 flex items-center justify-between gap-2 text-[10.5px]"
                      >
                        <span className="truncate text-slate-200">
                          <span className="font-semibold text-cyan-200">{m3.code_display}</span> {m3.active_name}
                          {m3.scaffold_hop && (
                            <span className="ml-1.5 px-1 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-200 text-[9px] font-bold">
                              3D Hop
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-slate-300 shrink-0">
                          3D {(m3.usrcat_sim * 100).toFixed(0)}% · 2D {(m3.tanimoto_2d * 100).toFixed(0)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {moaSelectErr && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
            {moaSelectErr}
          </div>
        )}

        {moaSelectData && (
          <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10.5px] font-semibold text-cyan-200">
                ChEMBL Cross-Species Target Selectivity: {moaSelectData.target_family}
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-semibold text-emerald-200">
                {moaSelectData.selectivity_band}
              </span>
            </div>
            <div className="text-[10.5px] text-slate-400">{moaSelectData.safety_context}</div>
            {moaSelectData.species_rows.length > 0 ? (
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-[10.5px] text-left">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[9.5px]">
                    <tr>
                      <th className="px-2 py-1">Group</th>
                      <th className="px-2 py-1">Organism</th>
                      <th className="px-2 py-1">Target ID</th>
                      <th className="px-2 py-1">Median IC50/Ki</th>
                      <th className="px-2 py-1">Scope</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {moaSelectData.species_rows.map((sr) => (
                      <tr key={sr.target_chembl_id}>
                        <td className="px-2 py-1 font-semibold text-slate-200">{sr.species_group}</td>
                        <td className="px-2 py-1 italic text-slate-300">{sr.organism}</td>
                        <td className="px-2 py-1 font-mono text-cyan-300">{sr.target_chembl_id}</td>
                        <td className="px-2 py-1 font-mono text-emerald-200">
                          {sr.median_ic50_nm.toLocaleString()} nM ({sr.assay_count})
                        </td>
                        <td className="px-2 py-1 text-slate-400">
                          {sr.best_analog_name ? `Analog: ${sr.best_analog_name}` : sr.data_scope}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-[10.5px] text-slate-400">
                {moaSelectData.warnings.join(" · ") || "No cross-species IC50 records returned for this target query."}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Experimental Read-Across (GenRA / Experimental Neighbor Consensus) */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-cyan-400" />
              <InfoTooltip term="read_across" showIcon>
                <h3 className="text-sm font-semibold text-slate-100">
                  Experimental Read-Across (ChEMBL + Library Source Analogs)
                </h3>
              </InfoTooltip>
              {raData && (
                <>
                  <InfoTooltip term="applicability_confidence">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                        CONF_BADGE[raData.applicability_confidence] ?? CONF_BADGE.Low
                      }`}
                    >
                      {raData.applicability_confidence} Confidence
                    </span>
                  </InfoTooltip>
                  {raData.cached && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                      Cached
                    </span>
                  )}
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Nearest experimental neighbors with Maximum Common Substructure (MCS) diffs, concordance checks, and similarity-weighted estimates
            </p>
          </div>

          <button
            type="button"
            disabled={raLoading}
            onClick={() => onRunReadAcross(Boolean(raData))}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 text-xs font-semibold disabled:opacity-50"
          >
            <Network className="w-3.5 h-3.5" />
            {raLoading
              ? `Searching ChEMBL & Library... (${formatElapsed(raElapsed)})`
              : raData
              ? "Refresh Read-Across"
              : "Run Read-Across"}
          </button>
        </div>

        {raErr && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
            {raErr}
          </div>
        )}

        {raData && (
          <div className="space-y-4">
            <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{raData.confidence_reason}</span>
            </div>

            {raData.consensus.length > 0 && (
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Read-Across Endpoint</th>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2">N</th>
                      <th className="px-3 py-2">
                        <InfoTooltip term="similarity_weighted">Similarity-Weighted</InfoTooltip>
                      </th>
                      <th className="px-3 py-2">Analog Range</th>
                      <th className="px-3 py-2">ADMET-AI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {raData.consensus.map((c, idx) => (
                      <tr key={idx} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2 font-medium text-slate-200">{c.metric}</td>
                        <td className="px-3 py-2 text-slate-400">{c.source}</td>
                        <td className="px-3 py-2 tabular-nums text-slate-300">{c.n_analogs}</td>
                        <td className="px-3 py-2 font-semibold text-cyan-200">{c.weighted_estimate}</td>
                        <td className="px-3 py-2 text-slate-400">{c.range_summary}</td>
                        <td className="px-3 py-2 font-mono text-emerald-300">
                          {c.admet_ai_value || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {raData.analogs.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {raData.analogs.map((an) => (
                  <div
                    key={`${an.source}-${an.external_id}`}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate">{an.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {an.source} · {an.external_id}
                          {an.max_phase != null ? ` · Phase ${an.max_phase}` : ""}
                        </div>
                      </div>
                      <InfoTooltip term="tanimoto">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-mono text-[10px] font-bold shrink-0">
                          {(an.morgan_tanimoto * 100).toFixed(0)}%
                        </span>
                      </InfoTooltip>
                    </div>

                    <div className="space-y-1">
                      <SafeSvg
                        className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden"
                        svg={an.mcs_diff_svg}
                      />
                      <div className="text-[9.5px] text-slate-400">
                        <InfoTooltip term="mcs_diff">
                          <span>MCS {an.mcs_atom_count} atoms (green shared / amber diff)</span>
                        </InfoTooltip>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        ΔMW {an.delta_mw > 0 ? `+${an.delta_mw}` : an.delta_mw}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        ΔlogP {an.delta_clogp > 0 ? `+${an.delta_clogp}` : an.delta_clogp}
                      </span>
                      <InfoTooltip term="ion_concordance">
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            an.ionization_match
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {an.ionization_match ? "Ion Match" : "Ion Diff"}
                        </span>
                      </InfoTooltip>
                    </div>

                    {an.activities.length > 0 && (
                      <div className="space-y-1 border-t border-slate-800 pt-1.5">
                        {an.activities.slice(0, 2).map((act, idx) => (
                          <div key={idx} className="text-[10px] text-slate-300 truncate">
                            {act.pchembl_value != null ? (
                              <InfoTooltip term="pchembl">
                                <span className="text-cyan-300 font-semibold">
                                  pChEMBL {act.pchembl_value.toFixed(1)}
                                </span>
                              </InfoTooltip>
                            ) : (
                              <span className="text-cyan-300 font-semibold">
                                {act.standard_type} {act.standard_value ?? ""}
                                {act.standard_units ?? ""}
                              </span>
                            )}{" "}
                            · {act.target_name}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onRunProfile(an.canonical_smiles, an.name, false)}
                        className="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                      >
                        Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddToCompare(an.canonical_smiles, an.name)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-medium"
                      >
                        + Compare
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* OECD Mechanistic Category Grouping & Read-Across */}
      {!IS_STANDALONE && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-cyan-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                OECD Mechanistic Category Grouping (Read-Across by Alert Bin)
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Retrieves regulatory database analogs sharing the exact mechanistic category bin of {activeName} (unlike pure 2D Tanimoto).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {oecdStatus?.reachable && oecdStatus.profilers.length > 0 && (
                <select
                  value={selectedProfilerGuid}
                  onChange={(e) => setSelectedProfilerGuid(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-100 max-w-[230px]"
                >
                  {oecdStatus.profilers.map((p) => (
                    <option key={p.guid} value={p.guid}>
                      {p.caption}
                    </option>
                  ))}
                </select>
              )}
              {oecdStatus?.reachable && oecdStatus.databases.length > 0 && (
                <select
                  value={selectedDbGuid}
                  onChange={(e) => setSelectedDbGuid(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-100 max-w-[180px]"
                >
                  <option value="">Auto: ECHA REACH + ToxRefDB</option>
                  {oecdStatus.databases.map((db) => (
                    <option key={db.guid} value={db.caption}>
                      {db.caption}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={groupLoading || !oecdStatus?.reachable}
                onClick={() => void handleRunGrouping()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-[11px] font-semibold text-cyan-100 disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {groupLoading
                  ? "Grouping..."
                  : oecdStatus?.reachable
                  ? "Retrieve Mechanistic Category"
                  : "Start OECD WebAPI in Settings"}
              </button>
            </div>
          </div>

          {groupErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-200">
              {groupErr}
            </div>
          )}

          {groupRes && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-slate-400">Profiler:</span>
                <span className="font-semibold text-slate-100">{groupRes.profiler_name}</span>
                <span className="text-slate-400">· Category:</span>
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-semibold">
                  {groupRes.target_categories.join("; ") || "Unclassified"}
                </span>
                <span className="text-slate-400">· Members found:</span>
                <span className="font-mono text-emerald-300">{groupRes.total_category_members}</span>
                <span className="text-slate-500 text-[10px]">
                  ({groupRes.databases_used.join(", ")})
                </span>
              </div>

              {groupRes.analogs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {groupRes.analogs.map((an) => (
                    <div
                      key={an.canonical_smiles}
                      className="rounded-lg bg-slate-900/60 border border-slate-800 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate" title={an.name}>
                            {an.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {an.cas ? `CAS ${an.cas}` : "No CAS"} &middot; MW {an.mw}
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-mono text-[10px] shrink-0">
                          {(an.tanimoto * 100).toFixed(0)}%
                        </span>
                      </div>
                      <SafeSvg
                        onClick={() => onRunProfile(an.canonical_smiles, an.name, false)}
                        className="cursor-pointer mol-svg-dark border border-slate-700/80 rounded-md p-1.5 h-24 flex items-center justify-center overflow-hidden [&>svg]:max-h-full [&>svg]:max-w-full"
                        svg={an.svg}
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onRunProfile(an.canonical_smiles, an.name, false)}
                          className="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToCompare(an.canonical_smiles, an.name)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-medium"
                        >
                          + Compare
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
