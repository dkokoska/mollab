import React from "react";
import { Activity, Box, GitCompare, Sparkles } from "lucide-react";
import { IS_STANDALONE } from "../../api";
import { AgentMarkdown } from "../../components/AgentMarkdown";
import { InfoTooltip } from "../../components/InfoTooltip";
import type { CompoundProfileResponse, MedChemCopilotResponse } from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import { SafeSvg } from "../../components/SafeSvg";

interface CopilotOptimizeLensProps {
  profile: CompoundProfileResponse;
  aiObjective: string;
  setAiObjective: (v: string) => void;
  aiDeepReasoning: boolean;
  setAiDeepReasoning: (v: boolean) => void;
  aiLoading: boolean;
  aiErr: string | null;
  aiElapsed: number;
  aiData: MedChemCopilotResponse | null;
  onRunCopilot: (force: boolean) => void;
  onRunProfile: (smiles: string, name?: string, forceAdmet?: boolean) => void;
  onOpenPbpkOverlay: (compounds: { name: string; smiles: string }[]) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onOpenInDocking: (smiles: string, name: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
}

export const CopilotOptimizeLens: React.FC<CopilotOptimizeLensProps> = ({
  profile,
  aiObjective,
  setAiObjective,
  aiDeepReasoning,
  setAiDeepReasoning,
  aiLoading,
  aiErr,
  aiElapsed,
  aiData,
  onRunCopilot,
  onRunProfile,
  onOpenPbpkOverlay,
  onOpenInLeadLab,
  onOpenInDocking,
  onAddToCompare,
}) => {
  return (
    <div className="space-y-4">
      {/* Compact Next-Step Workbench Bridges */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-400">
          Take <strong className="text-slate-200">{profile.name}</strong> into downstream optimization workbenches:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {!IS_STANDALONE && (
            <button
              type="button"
              onClick={() => onOpenInLeadLab(profile.canonical_smiles, profile.name)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold text-[11px]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Open in Lead Lab
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenInDocking(profile.canonical_smiles, profile.name)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 font-semibold text-[11px]"
          >
            <Box className="w-3.5 h-3.5" />
            3D Dock
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenPbpkOverlay([{ name: profile.name, smiles: profile.canonical_smiles }])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px]"
          >
            <Activity className="w-3.5 h-3.5" />
            Simulate PBPK
          </button>
          <button
            type="button"
            onClick={() => onAddToCompare(profile.canonical_smiles, profile.name)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px]"
          >
            <GitCompare className="w-3.5 h-3.5 text-cyan-300" />
            + Add to Compare
          </button>
        </div>
      </div>

      {/* Gemini MedChem Optimization Copilot */}
      <div className="bg-[#0d1424] border border-violet-500/30 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-400" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Gemini MedChem Optimization Copilot
                </h3>
                {aiData?.cached && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                    Cached
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Generates RDKit-validated R-group &amp; bioisostere modifications tuned to your parent ADME/PBPK profile
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={aiObjective}
              onChange={(e) => setAiObjective(e.target.value)}
              className="flex-1 min-w-[260px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              placeholder="Optimization goal (e.g. lower hERG & cLogP while preserving CNS MPO)"
            />
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => onRunCopilot(Boolean(aiData))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading
                ? `Designing Analogs... (${formatElapsed(aiElapsed)})`
                : aiData
                ? "Regenerate Ideas"
                : "Suggest Analogs"}
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] text-violet-200 cursor-pointer">
            <input
              type="checkbox"
              checked={aiDeepReasoning}
              onChange={(e) => setAiDeepReasoning(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950"
            />
            <span>Escalate to Gemini 4 Carbon (High Thinking)</span>
          </label>
        </div>

        {aiErr && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
            {aiErr}
          </div>
        )}

        {aiData && (
          <div className="space-y-3">
            <AgentMarkdown content={aiData.executive_summary} compact />
            {aiData.key_liabilities.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {aiData.key_liabilities.map((liab, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200"
                  >
                    {liab}
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {aiData.proposals.map((prop, idx) => (
                <div
                  key={`${prop.canonical_smiles}-${idx}`}
                  className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-2">
                    <div>
                      <div className="font-semibold text-violet-200">{prop.name}</div>
                      <div className="text-[10px] text-slate-400">{prop.modification}</div>
                    </div>
                    <SafeSvg
                      className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden"
                      svg={prop.svg}
                    />
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <InfoTooltip term="clogp">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          ΔcLogP {prop.delta_clogp > 0 ? `+${prop.delta_clogp}` : prop.delta_clogp}
                        </span>
                      </InfoTooltip>
                      <InfoTooltip term="tpsa">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          ΔTPSA {prop.delta_tpsa > 0 ? `+${prop.delta_tpsa}` : prop.delta_tpsa}
                        </span>
                      </InfoTooltip>
                      <InfoTooltip term="qed">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
                          QED {prop.qed}
                        </span>
                      </InfoTooltip>
                    </div>
                    {(prop.herg_prob != null || prop.dili_prob != null || prop.pbpk_bioavail_pct != null) && (
                      <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                        {prop.herg_prob != null && (
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              (prop.delta_herg ?? 0) < -0.02
                                ? "bg-emerald-500/20 text-emerald-200"
                                : (prop.delta_herg ?? 0) > 0.02
                                ? "bg-rose-500/20 text-rose-200"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            hERG {prop.herg_prob.toFixed(2)}
                            {prop.delta_herg != null
                              ? ` (${prop.delta_herg > 0 ? "+" : ""}${prop.delta_herg.toFixed(2)})`
                              : ""}
                          </span>
                        )}
                        {prop.dili_prob != null && (
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              (prop.delta_dili ?? 0) < -0.02
                                ? "bg-emerald-500/20 text-emerald-200"
                                : (prop.delta_dili ?? 0) > 0.02
                                ? "bg-rose-500/20 text-rose-200"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            DILI {prop.dili_prob.toFixed(2)}
                            {prop.delta_dili != null
                              ? ` (${prop.delta_dili > 0 ? "+" : ""}${prop.delta_dili.toFixed(2)})`
                              : ""}
                          </span>
                        )}
                        {prop.pbpk_bioavail_pct != null && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200">
                            F {prop.pbpk_bioavail_pct}%
                            {prop.delta_bioavail_pct != null
                              ? ` (${prop.delta_bioavail_pct > 0 ? "+" : ""}${prop.delta_bioavail_pct}%)`
                              : ""}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-300 leading-snug">{prop.rationale}</p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onRunProfile(prop.canonical_smiles, prop.name, false)}
                      className="flex-1 px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                    >
                      Profile
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPbpkOverlay([
                          { name: profile.name, smiles: profile.canonical_smiles },
                          { name: prop.name, smiles: prop.canonical_smiles },
                        ])
                      }
                      className="flex-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold"
                    >
                      PBPK vs Parent
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
