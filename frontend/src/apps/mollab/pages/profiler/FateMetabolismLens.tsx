import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Flame, FlaskConical, MapPin, RefreshCw, ShieldCheck } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  CompoundProfileResponse,
  EnvFateAssessmentResponse,
  MetabolitesResponse,
  OecdDegradateGenotoxResponse,
} from "../../types";
import { formatElapsed } from "../../useElapsedSeconds";
import type { FateSubTab } from "./shared";

interface FateMetabolismLensProps {
  profile: CompoundProfileResponse;
  isAgroMode?: boolean;
  fateSubTab: FateSubTab;
  setFateSubTab: (sub: FateSubTab) => void;
  envFateData: EnvFateAssessmentResponse | null;
  envFateLoading: boolean;
  envFateErr: string | null;
  envRateGHa: number;
  setEnvRateGHa: (v: number) => void;
  envUsePattern: "foliar_spray" | "soil_incorporated" | "seed_treatment";
  setEnvUsePattern: (v: "foliar_spray" | "soil_incorporated" | "seed_treatment") => void;
  envSoilPh: number;
  setEnvSoilPh: (v: number) => void;
  envBufferM: number;
  setEnvBufferM: (v: number) => void;
  envNumApps: number;
  setEnvNumApps: (v: number) => void;
  envUseAnchors?: boolean;
  setEnvUseAnchors?: (v: boolean) => void;
  emaDailyDoseMg?: number;
  setEmaDailyDoseMg?: (v: number) => void;
  emaFpen?: number;
  setEmaFpen?: (v: number) => void;
  onRunEnvFate: (
    overrides?: Partial<{
      rate: number;
      usePattern: "foliar_spray" | "soil_incorporated" | "seed_treatment";
      soilPh: number;
      bufferM: number;
      numApps: number;
      useAnchors: boolean;
      dailyDoseMg: number;
      fPen: number;
      force: boolean;
    }>
  ) => void;
  showStudiesPanel: boolean;
  setShowStudiesPanel: React.Dispatch<React.SetStateAction<boolean>>;
  metabSubView: "all" | "env" | "human";
  setMetabSubView: (v: "all" | "env" | "human") => void;
  envDegradateFilter: "all" | "hydrolysis" | "microbial" | "photolysis" | "traps";
  setEnvDegradateFilter: (v: "all" | "hydrolysis" | "microbial" | "photolysis" | "traps") => void;
  metabData: MetabolitesResponse | null;
  metabLoading: boolean;
  metabErr: string | null;
  metabElapsed: number;
  onRunMetabolites: (force: boolean) => void;
  onRunProfile: (smiles: string, name?: string, forceAdmet?: boolean) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onSendSeriesToCompare?: (items: { name: string; smiles: string }[]) => void;
  onOpenInLeadLab?: (
    smiles: string,
    name: string,
    objectiveOverride?: string,
    sourceLabel?: string
  ) => void;
  onOpenGisFieldMap?: (smiles: string, name: string) => void;
}

export const FateMetabolismLens: React.FC<FateMetabolismLensProps> = ({
  profile,
  isAgroMode = true,
  fateSubTab,
  setFateSubTab,
  envFateData,
  envFateLoading,
  envFateErr,
  envRateGHa,
  setEnvRateGHa,
  envUsePattern,
  setEnvUsePattern,
  envSoilPh,
  setEnvSoilPh,
  envBufferM,
  setEnvBufferM,
  envNumApps,
  setEnvNumApps,
  envUseAnchors = true,
  setEnvUseAnchors,
  emaDailyDoseMg = 100,
  setEmaDailyDoseMg,
  emaFpen = 0.01,
  setEmaFpen,
  onRunEnvFate,
  showStudiesPanel,
  setShowStudiesPanel,
  metabSubView,
  setMetabSubView,
  envDegradateFilter,
  setEnvDegradateFilter,
  metabData,
  metabLoading,
  metabErr,
  metabElapsed,
  onRunMetabolites,
  onRunProfile,
  onAddToCompare,
  onSendSeriesToCompare,
  onOpenInLeadLab,
  onOpenGisFieldMap,
}) => {
  const showFate = fateSubTab === "fate" || fateSubTab === "all";
  const showMetab = fateSubTab === "metabolism" || fateSubTab === "all";
  const showReg = fateSubTab === "regulatory" || fateSubTab === "all";

  const [oecdDegLoading, setOecdDegLoading] = useState(false);
  const [oecdDegS9, setOecdDegS9] = useState(true);
  const [oecdDegErr, setOecdDegErr] = useState<string | null>(null);
  const [oecdDegRes, setOecdDegRes] = useState<OecdDegradateGenotoxResponse | null>(null);

  useEffect(() => {
    setOecdDegRes(null);
    setOecdDegErr(null);
  }, [profile.canonical_smiles]);

  const handleScreenDegradatesOecd = async () => {
    if (!envFateData) return;
    setOecdDegLoading(true);
    setOecdDegErr(null);
    try {
      const res = await mollabApi.screenDegradatesOecdGenotox({
        parent_smiles: profile.canonical_smiles,
        parent_name: profile.name,
        degradates: envFateData.degradates.map((d) => ({
          name: d.name,
          smiles: d.canonical_smiles,
          pathway: d.pathway_label || d.pathway_category,
        })),
        include_rat_s9: oecdDegS9,
      });
      setOecdDegRes(res);
    } catch (e) {
      setOecdDegErr(e instanceof Error ? e.message : "OECD degradate screen failed");
    } finally {
      setOecdDegLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Level-2 Sub-Tabs */}
      <SubTabBar
        ariaLabel="Fate and regulatory sections"
        activeId={fateSubTab}
        onChange={setFateSubTab}
        tabs={
          isAgroMode
            ? [
                {
                  id: "fate",
                  label: "Soil/Water Fate",
                  badge: envFateData ? `GUS ${envFateData.exposure.gus_at_ph}` : null,
                },
                {
                  id: "metabolism",
                  label: "Degradates & CYP",
                  badge: envFateData
                    ? envFateData.degradate_trap_count > 0
                      ? `${envFateData.degradate_trap_count} Trap${envFateData.degradate_trap_count > 1 ? "s" : ""}`
                      : envFateData.degradates.length
                    : metabData
                    ? metabData.metabolites.length
                    : null,
                  dot: envFateData && envFateData.degradate_trap_count > 0 ? "rose" : null,
                },
                {
                  id: "regulatory",
                  label: "EU / EPA / ANVISA",
                  badge: envFateData ? envFateData.jurisdictions.length : null,
                },
                {
                  id: "all",
                  label: "Show All",
                },
              ]
            : [
                {
                  id: "metabolism",
                  label: "Phase I CYP & Degradates",
                  badge: metabData
                    ? metabData.metabolites.length
                    : envFateData
                    ? envFateData.degradates.length
                    : null,
                  dot: envFateData && envFateData.degradate_trap_count > 0 ? "rose" : null,
                },
                {
                  id: "fate",
                  label: "Env Fate (EMA ERA)",
                  badge: envFateData ? `GUS ${envFateData.exposure.gus_at_ph}` : null,
                },
                {
                  id: "regulatory",
                  label: "Regulatory",
                  badge: envFateData ? envFateData.jurisdictions.length : null,
                },
                {
                  id: "all",
                  label: "Show All",
                },
              ]
        }
        rightSlot={
          <div className="flex items-center gap-2.5">
            {setEnvUseAnchors && (
              <label
                className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200 cursor-pointer"
                title="Anchor Soil DT50, log Koc, Aquatic EC50 & Bee LD50 with Klimisch 1–2 IUCLID / OECD experimental records when available"
              >
                <input
                  type="checkbox"
                  checked={envUseAnchors}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setEnvUseAnchors(next);
                    onRunEnvFate({ useAnchors: next, force: true });
                  }}
                  className="rounded border-slate-600 bg-slate-900"
                />
                Measured Anchors
              </label>
            )}
            <button
              type="button"
              disabled={envFateLoading}
              onClick={() => onRunEnvFate({ force: true })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${envFateLoading ? "animate-spin" : ""}`} />
              Re-run Fate
            </button>
          </div>
        }
      />

      {/* Section 1: Environmental Fate & Tier-1 Exposure RQ Simulator */}
      {showFate && !isAgroMode && envFateData?.ema_era && (
        <div className="bg-[#0d1424] border border-cyan-500/35 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-300" />
              <InfoTooltip term="ema_era_pec_sw" showIcon>
                <h3 className="text-sm font-semibold text-slate-100">
                  EMA ERA Phase I/II Human Pharmaceutical Risk (PEC_surfacewater)
                </h3>
              </InfoTooltip>
              <span
                className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${
                  envFateData.ema_era.verdict === "stop"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : envFateData.ema_era.verdict === "caution"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                }`}
              >
                {envFateData.ema_era.phase_label}
              </span>
              {envFateData.ema_era.pbt_screen_triggered && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[10px] font-bold">
                  PBT Trigger (cLogP &gt; 4.5)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="flex items-center gap-1.5 text-slate-400">
                <span>Max Dose (mg/d)</span>
                <input
                  type="number"
                  min={0.1}
                  max={10000}
                  step={1}
                  value={emaDailyDoseMg}
                  onChange={(e) => {
                    const v = Math.max(0.1, Number(e.target.value) || 1);
                    setEmaDailyDoseMg?.(v);
                  }}
                  className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-400">
                <span>F_pen</span>
                <input
                  type="number"
                  min={0.0001}
                  max={0.5}
                  step={0.005}
                  value={emaFpen}
                  onChange={(e) => {
                    const v = Math.max(0.0001, Math.min(0.5, Number(e.target.value) || 0.01));
                    setEmaFpen?.(v);
                  }}
                  className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                />
              </label>
              <button
                type="button"
                disabled={envFateLoading}
                onClick={() => onRunEnvFate({ dailyDoseMg: emaDailyDoseMg, fPen: emaFpen, force: false })}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-100 font-semibold disabled:opacity-50"
              >
                Update ERA
              </button>
              <SaveToNotebookButton
                entryKey={`ema-era:${profile.canonical_smiles}:${envFateData.ema_era.pec_sw_ug_l}`}
                buildPayload={() => ({
                  title: `EMA ERA Assessment: ${profile.name} (${envFateData.ema_era?.phase_label})`,
                  content: `${envFateData.ema_era?.plain_summary}\n\n${envFateData.ema_era?.chemist_detail}`,
                  category: "lab_note",
                  active_smiles: profile.canonical_smiles,
                  active_name: profile.name,
                  tags: ["ema-era", "pharma-fate", "pec-sw"],
                })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">Phase I PEC_sw</div>
              <div className={`font-mono font-bold text-sm ${envFateData.ema_era.phase2_triggered ? "text-amber-300" : "text-emerald-300"}`}>
                {envFateData.ema_era.pec_sw_ug_l.toFixed(4)} µg/L
              </div>
              <div className="text-[9.5px] text-slate-500">Limit: 0.01 µg/L</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">STP Removal Est.</div>
              <div className="font-mono font-bold text-sm text-cyan-200">
                {envFateData.ema_era.stp_removal_pct}%
              </div>
              <div className="text-[9.5px] text-slate-500">Sorption + Biodeg</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">Refined PEC_sw</div>
              <div className="font-mono font-bold text-sm text-slate-100">
                {envFateData.ema_era.pec_sw_refined_ug_l.toFixed(4)} µg/L
              </div>
              <div className="text-[9.5px] text-slate-500">Post-STP effluent</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">PNEC_sw (AF=1000)</div>
              <div className="font-mono font-bold text-sm text-slate-100">
                {envFateData.ema_era.pnec_sw_ug_l.toFixed(4)} µg/L
              </div>
              <div className="text-[9.5px] text-slate-500">Acute-to-chronic</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">Phase II PEC/PNEC</div>
              <div className={`font-mono font-bold text-sm ${envFateData.ema_era.rq_phase2 >= 1 ? "text-rose-300" : "text-emerald-300"}`}>
                {envFateData.ema_era.rq_phase2.toFixed(3)}
              </div>
              <div className="text-[9.5px] text-slate-500">Refined: {envFateData.ema_era.rq_refined.toFixed(3)}</div>
            </div>
          </div>

          {(envFateData.ema_era.pnec_algae_ug_l != null ||
            envFateData.ema_era.pec_gw_ug_l != null ||
            (envFateData.ema_era.required_oecd_studies?.length ?? 0) > 0) && (
            <div className="rounded-lg bg-slate-950/60 border border-cyan-500/20 p-2.5 space-y-2 text-[10.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider text-cyan-200">
                  Phase II Tier-A Multi-Trophic &amp; Compartment Screening
                </span>
                {envFateData.ema_era.limiting_trophic_level && (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-semibold">
                    Limiting: {envFateData.ema_era.limiting_trophic_level}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Algae PNEC</div>
                  <div className="font-mono font-semibold text-slate-100">
                    {envFateData.ema_era.pnec_algae_ug_l != null ? `${envFateData.ema_era.pnec_algae_ug_l.toFixed(3)} µg/L` : "—"}
                  </div>
                </div>
                <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Daphnia PNEC</div>
                  <div className="font-mono font-semibold text-slate-100">
                    {envFateData.ema_era.pnec_daphnia_ug_l != null ? `${envFateData.ema_era.pnec_daphnia_ug_l.toFixed(3)} µg/L` : "—"}
                  </div>
                </div>
                <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Fish PNEC</div>
                  <div className="font-mono font-semibold text-slate-100">
                    {envFateData.ema_era.pnec_fish_ug_l != null ? `${envFateData.ema_era.pnec_fish_ug_l.toFixed(3)} µg/L` : "—"}
                  </div>
                </div>
                <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Groundwater (0.25×)</div>
                  <div className={`font-mono font-semibold ${(envFateData.ema_era.rq_gw ?? 0) >= 1 ? "text-rose-300" : "text-emerald-300"}`}>
                    {envFateData.ema_era.pec_gw_ug_l != null ? `${envFateData.ema_era.pec_gw_ug_l.toFixed(4)} µg/L` : "—"}
                  </div>
                  <div className="text-[9px] text-slate-500">
                    RQ {envFateData.ema_era.rq_gw != null ? envFateData.ema_era.rq_gw.toFixed(3) : "—"}
                  </div>
                </div>
                <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Sediment EqP RQ</div>
                  <div className={`font-mono font-semibold ${(envFateData.ema_era.rq_sed ?? 0) >= 1 ? "text-rose-300" : "text-emerald-300"}`}>
                    {envFateData.ema_era.rq_sed != null ? envFateData.ema_era.rq_sed.toFixed(3) : "—"}
                  </div>
                  <div className="text-[9px] text-slate-500">
                    {envFateData.ema_era.pec_sed_ug_kg != null ? `${envFateData.ema_era.pec_sed_ug_kg.toFixed(1)} µg/kg` : "EqP screen"}
                  </div>
                </div>
              </div>
              {(envFateData.ema_era.required_oecd_studies?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[9.5px] text-slate-400 font-semibold mr-1">Triggered OECD Studies:</span>
                  {envFateData.ema_era.required_oecd_studies!.map((st) => (
                    <span
                      key={st}
                      className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[9.5px] font-medium"
                    >
                      {st}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-slate-200">
              <strong className="text-emerald-300">Plain English:</strong> {envFateData.ema_era.plain_summary}
            </div>
            <div className="p-2.5 rounded-lg bg-cyan-500/5 border border-cyan-500/20 text-slate-200 font-mono text-[10.5px]">
              <strong className="font-sans text-cyan-300">EMA 2024 Formula:</strong> {envFateData.ema_era.chemist_detail}
            </div>
          </div>
        </div>
      )}

      {showFate && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Environmental Fate (PMT/GUS) &amp; Tier-1 Exposure RQ Simulator
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {envFateLoading && (
                <span className="text-[11px] text-cyan-300">Simulating environmental fate...</span>
              )}
              {isAgroMode && onOpenGisFieldMap && (
                <button
                  type="button"
                  onClick={() => onOpenGisFieldMap(profile.canonical_smiles, profile.name)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition ${
                    envFateData &&
                    (envFateData.exposure.gus_at_ph > 2.8 ||
                      envFateData.pmt_status !== "Pass" ||
                      envFateData.degradate_trap_count > 0)
                      ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/55 text-amber-100"
                      : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200"
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>Stress-Test on GIS Map →</span>
                </button>
              )}
            </div>
          </div>

          {envFateErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
              {envFateErr}
            </div>
          )}

          {envFateData && (
            <>
              {envFateData.measured_anchored && (envFateData.measured_anchors?.length ?? 0) > 0 && (
                <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Measured-Anchored Mode Active ({envFateData.measured_anchors?.length} Endpoint Overrides)
                    </span>
                    <span className="text-[10px] text-emerald-300/80">
                      IUCLID / OECD experimental endpoints override *in silico* defaults below
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                    {envFateData.measured_anchors?.map((ma, idx) => (
                      <div
                        key={idx}
                        className="px-2 py-1 rounded bg-slate-950/80 border border-emerald-500/35 text-slate-200"
                      >
                        <strong className="text-emerald-200">{ma.parameter}:</strong>{" "}
                        <span className="font-mono font-bold text-white">{ma.measured_value}</span>{" "}
                        <span className="text-slate-400">(vs. {ma.in_silico_value} in silico)</span>{" "}
                        <span className="px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-200 text-[9px] font-semibold">
                          {ma.source_badge}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Strip 1: Persistence, pH-aware Sorption, GUS & CLP PMT/PBT */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                    <span>Soil Aerobic DT50</span>
                    {envFateData.soil_dt50_source && !envFateData.soil_dt50_source.startsWith("In Silico") && (
                      <span className="px-1 rounded bg-emerald-500/20 text-emerald-200 text-[9px] font-bold">
                        EXP
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-100 tabular-nums">
                    {envFateData.soil_dt50_days} days
                  </div>
                  <div className="text-[10px] text-slate-400">{envFateData.persistence_class}</div>
                </div>
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                    <span>pH-Aware log Koc</span>
                    {envFateData.koc_source && !envFateData.koc_source.startsWith("In Silico") && (
                      <span className="px-1 rounded bg-emerald-500/20 text-emerald-200 text-[9px] font-bold">
                        EXP
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-100 tabular-nums">
                    {envFateData.exposure.log_koc_at_ph}{" "}
                    <span className="text-[10px] font-normal text-slate-400">(pH {envFateData.exposure.soil_ph})</span>
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    pH5 {envFateData.log_koc_ph5} · pH7.5 {envFateData.log_koc_ph75}
                  </div>
                </div>
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">GUS Leaching Index</div>
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      envFateData.exposure.gus_at_ph > 2.8
                        ? "text-rose-300"
                        : envFateData.exposure.gus_at_ph >= 1.8
                        ? "text-amber-200"
                        : "text-emerald-300"
                    }`}
                  >
                    {envFateData.exposure.gus_at_ph}
                  </div>
                  <div className="text-[10px] text-slate-400">{envFateData.exposure.gus_class_at_ph}</div>
                </div>
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">EU CLP PMT / vPvM</div>
                  <div
                    className={`text-sm font-bold ${
                      envFateData.pmt_status === "Pass"
                        ? "text-emerald-300"
                        : envFateData.pmt_status.includes("Watch")
                        ? "text-amber-200"
                        : "text-rose-300"
                    }`}
                  >
                    {envFateData.pmt_status}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {envFateData.tfa_precursor
                      ? "TFA / CF3 precursor flagged"
                      : envFateData.triazole_precursor
                      ? "1,2,4-Triazole precursor"
                      : `PBT: ${envFateData.pbt_status}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFateSubTab("metabolism")}
                  className="text-left bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 rounded-lg p-2.5 transition"
                  title="Inspect full Environmental Degradate Tree"
                >
                  <div className="text-[10px] text-slate-400">Degradate Traps →</div>
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      envFateData.degradate_trap_count > 0 ? "text-rose-300" : "text-emerald-300"
                    }`}
                  >
                    {envFateData.degradate_trap_count} / {envFateData.degradates.length}
                  </div>
                  <div className="text-[10px] text-cyan-300">View Gen-1/2 tree</div>
                </button>
              </div>

              {/* Strip 2: Interactive Tier-1 Exposure & Risk Quotient Simulator */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-cyan-200 uppercase text-[10.5px] tracking-wider">
                    Tier-1 Exposure &amp; Risk Quotient (TER / RQ / Operator % AOEL) Simulator
                  </span>
                  {onOpenInLeadLab &&
                    (envFateData.pmt_status !== "Pass" ||
                      envFateData.degradate_trap_count > 0 ||
                      envFateData.soil_dt50_days > 120) && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInLeadLab(
                            profile.canonical_smiles,
                            profile.name,
                            `Reduce Soil DT50 below 60 days, clear CLP PMT/vPvM (${envFateData.pmt_status}) and persistent/toxic degradate traps (${envFateData.degradate_trap_count} flagged) while retaining plant mobility.`,
                            "Environmental Fate / PMT Trap"
                          )
                        }
                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                      >
                        Design around Fate Trap &rarr;
                      </button>
                    )}
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {[10, 50, 100, 500, 1000].map((rPreset) => (
                      <button
                        key={rPreset}
                        type="button"
                        onClick={() => {
                          setEnvRateGHa(rPreset);
                          onRunEnvFate({ rate: rPreset });
                        }}
                        className={`px-2 py-0.5 rounded border font-mono transition ${
                          envRateGHa === rPreset
                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                            : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        {rPreset} g/ha
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Rate (g a.i./ha)</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      step="any"
                      value={envRateGHa}
                      onChange={(e) => setEnvRateGHa(Math.max(1, Number(e.target.value) || 100))}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Use Pattern</span>
                    <select
                      value={envUsePattern}
                      onChange={(e) => {
                        const next = e.target.value as "foliar_spray" | "soil_incorporated" | "seed_treatment";
                        setEnvUsePattern(next);
                        onRunEnvFate({ usePattern: next });
                      }}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    >
                      <option value="foliar_spray">Foliar Spray</option>
                      <option value="soil_incorporated">Soil Incorporated</option>
                      <option value="seed_treatment">Seed Treatment</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Soil pH</span>
                    <select
                      value={envSoilPh}
                      onChange={(e) => {
                        const nextPh = Number(e.target.value);
                        setEnvSoilPh(nextPh);
                        onRunEnvFate({ soilPh: nextPh });
                      }}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                    >
                      <option value={5.0}>5.0 (Acidic)</option>
                      <option value={6.5}>6.5 (Neutral)</option>
                      <option value={7.5}>7.5 (Alkaline)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">No-Spray Buffer (m)</span>
                    <select
                      value={envBufferM}
                      onChange={(e) => {
                        const nextBuf = Number(e.target.value);
                        setEnvBufferM(nextBuf);
                        onRunEnvFate({ bufferM: nextBuf });
                      }}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                    >
                      <option value={0}>0 m (No Buffer)</option>
                      <option value={5}>5 m Buffer</option>
                      <option value={15}>15 m Vegetative</option>
                      <option value={30}>30 m Buffer</option>
                    </select>
                  </label>
                  <div className="flex items-end gap-1.5">
                    <label className="space-y-1 flex-1">
                      <span className="text-[10px] text-slate-400">Apps/Yr</span>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={envNumApps}
                        onChange={(e) => setEnvNumApps(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onRunEnvFate()}
                      disabled={envFateLoading}
                      className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* Exposure PECs & Risk Gauges */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-medium">Aquatic Surface Water Risk</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                          envFateData.exposure.aquatic_status === "High Risk"
                            ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                            : envFateData.exposure.aquatic_status === "Mitigation Needed"
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        }`}
                      >
                        {envFateData.exposure.aquatic_status}
                      </span>
                    </div>
                    <div className="text-slate-100 font-semibold tabular-nums">
                      TER {envFateData.exposure.aquatic_ter} · RQ {envFateData.exposure.aquatic_rq}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      PECsw {envFateData.exposure.pec_surface_water_ug_l} ug/L vs EC50{" "}
                      {envFateData.exposure.aquatic_ec50_mg_l} mg/L ({envFateData.exposure.aquatic_endpoint_source})
                    </div>
                  </div>

                  <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-medium">Pollinator / Honeybee Risk</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                          envFateData.exposure.bee_status === "High Risk"
                            ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                            : envFateData.exposure.bee_status === "Caution"
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        }`}
                      >
                        {envFateData.exposure.bee_status}
                      </span>
                    </div>
                    <div className="text-slate-100 font-semibold tabular-nums">
                      EFSA HQ {envFateData.exposure.bee_hq_efsa} · BeeREX RQ {envFateData.exposure.bee_rq_beerex}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      LD50 anchor {envFateData.exposure.bee_ld50_ug_bee} ug/bee ({envFateData.exposure.bee_endpoint_source})
                    </div>
                  </div>

                  <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-medium">Operator Margin (AOEL)</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                          envFateData.exposure.operator_status === "Exceeds AOEL"
                            ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                            : envFateData.exposure.operator_status.includes("Marginal")
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        }`}
                      >
                        {envFateData.exposure.operator_status}
                      </span>
                    </div>
                    <div className="text-slate-100 font-semibold tabular-nums">
                      {envFateData.exposure.operator_pct_aoel}% AOEL · MoS {envFateData.exposure.operator_mos}x
                    </div>
                    <div className="text-[10px] text-slate-400">
                      PECsoil {envFateData.exposure.pec_soil_mg_kg} mg/kg · PECgw{" "}
                      {envFateData.exposure.pec_groundwater_ug_l} ug/L · Dermal {envFateData.exposure.dermal_absorption_pct}%
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Section 2: Biotransformation (Environmental Degradates & Human Phase I CYP) */}
      {showMetab && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Biotransformation Workspace (Environmental Degradates &amp; Human CYP Soft-Spots)
              </h3>
              <p className="text-[11px] text-slate-400">
                Screen soil/water/photolysis degradates alongside human liver CYP450/esterase metabolites
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
              {(
                [
                  ["all", "Show Both"],
                  ["env", `Environmental Degradates (${envFateData?.degradates.length ?? 0})`],
                  ["human", `Human Phase I CYP (${metabData?.metabolites.length ?? 0})`],
                ] as const
              ).map(([mk, mlbl]) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setMetabSubView(mk)}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                    metabSubView === mk
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {mlbl}
                </button>
              ))}
            </div>
          </div>

          {metabSubView !== "human" && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              {envFateErr && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
                  {envFateErr}
                </div>
              )}
              {envFateLoading && !envFateData ? (
                <div className="text-[11px] text-cyan-300">Generating environmental degradate tree...</div>
              ) : envFateData ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-200">
                        Environmental Degradate &amp; Groundwater Metabolite Tree (Gen-1 / Gen-2)
                      </span>
                      <span className="ml-2 text-[10px] text-slate-400">
                        Click any degradate structure to open its full Profiler view.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {onSendSeriesToCompare && envFateData.degradates.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendSeriesToCompare([
                              { name: profile.name, smiles: profile.canonical_smiles },
                              ...envFateData.degradates.slice(0, 12).map((dg) => ({
                                name: `${profile.name} → ${dg.name}`,
                                smiles: dg.canonical_smiles,
                              })),
                            ])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/45 text-cyan-200 font-semibold whitespace-nowrap shrink-0"
                          title="Send Parent + all predicted environmental degradates to Analog Matrix Compare"
                        >
                          Compare Parent + Degradates →
                        </button>
                      )}
                      {!IS_STANDALONE && envFateData.degradates.length > 0 && (
                        <>
                          <label className="inline-flex items-center gap-1 text-slate-300 cursor-pointer mr-1">
                            <input
                              type="checkbox"
                              checked={oecdDegS9}
                              onChange={(e) => setOecdDegS9(e.target.checked)}
                              className="rounded border-slate-600 bg-slate-900"
                            />
                            Rat S9
                          </label>
                          <button
                            type="button"
                            disabled={oecdDegLoading}
                            onClick={() => void handleScreenDegradatesOecd()}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                            title="Run OECD QSAR Toolbox DNA binding, ISS Ames & Rat Liver S9 genotoxicity screen across parent + degradates"
                          >
                            <ShieldCheck className={`w-3 h-3 ${oecdDegLoading ? "animate-pulse" : ""}`} />
                            {oecdDegLoading ? "Screening OECD..." : "Screen Degradates in OECD Toolbox"}
                          </button>
                        </>
                      )}
                      {(
                        [
                          ["all", `All (${envFateData.degradates.length})`],
                          ["traps", `Killer Traps (${envFateData.degradate_trap_count})`],
                          ["hydrolysis", "Hydrolysis"],
                          ["microbial", "Soil Microbial"],
                          ["photolysis", "Photolysis / TFA"],
                        ] as const
                      ).map(([fk, flbl]) => (
                        <button
                          key={fk}
                          type="button"
                          onClick={() => setEnvDegradateFilter(fk)}
                          className={`px-2 py-0.5 rounded border transition ${
                            envDegradateFilter === fk
                              ? fk === "traps"
                                ? "bg-rose-500/20 border-rose-500/45 text-rose-200 font-semibold"
                                : "bg-cyan-500/20 border-cyan-500/45 text-cyan-200 font-semibold"
                              : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {flbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const shownDegs = envFateData.degradates.filter((dg) => {
                      if (envDegradateFilter === "all") return true;
                      if (envDegradateFilter === "traps") return dg.worse_than_parent;
                      return dg.pathway_category === envDegradateFilter;
                    });
                    if (shownDegs.length === 0) {
                      return (
                        <div className="text-[11px] text-slate-400 bg-slate-900/50 border border-slate-800 rounded-lg p-3">
                          No environmental degradates matched this filter.
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {shownDegs.map((dg) => (
                          <div
                            key={`${dg.generation}-${dg.pathway_id}-${dg.canonical_smiles}`}
                            className={`rounded-lg border p-3 space-y-2 transition ${
                              dg.worse_than_parent
                                ? "bg-rose-500/8 border-rose-500/40"
                                : "bg-slate-900/60 border-slate-800"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[9.5px] text-cyan-300">
                                    Gen-{dg.generation}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9.5px] uppercase text-slate-300">
                                    {dg.pathway_category}
                                  </span>
                                  {dg.worse_than_parent && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-[9.5px] font-bold text-rose-200">
                                      Killer Trap
                                    </span>
                                  )}
                                  {dg.groundwater_relevant && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-[9.5px] font-semibold text-amber-200">
                                      GW Relevant
                                    </span>
                                  )}
                                </div>
                                <div className="font-semibold text-slate-100 text-[11px] truncate mt-1" title={dg.name}>
                                  {dg.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {dg.parent_pathway !== "Parent" ? `Via ${dg.parent_pathway} → ` : ""}
                                  {dg.pathway_label}
                                </div>
                              </div>
                              <div className="flex flex-col gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onRunProfile(dg.canonical_smiles, dg.name, false)}
                                  className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-emerald-300 font-semibold whitespace-nowrap"
                                >
                                  Profile
                                </button>
                                {isAgroMode && onOpenGisFieldMap && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenGisFieldMap(dg.canonical_smiles, dg.name)}
                                    title="Simulate soil leaching & runoff of this degradate on the GIS Field Map"
                                    className="px-2 py-0.5 rounded bg-slate-950 hover:bg-cyan-500/15 border border-cyan-500/40 text-[10px] text-cyan-200 font-semibold whitespace-nowrap"
                                  >
                                    GIS Map
                                  </button>
                                )}
                              </div>
                            </div>

                            <div
                              onClick={() => onRunProfile(dg.canonical_smiles, dg.name, false)}
                              className="cursor-pointer mol-svg-dark border border-slate-700/80 rounded-md p-1.5 h-24 flex items-center justify-center overflow-hidden [&>svg]:max-h-full [&>svg]:max-w-full"
                              dangerouslySetInnerHTML={{ __html: dg.svg }}
                            />

                            <div className="grid grid-cols-4 gap-1 text-[10px] text-center">
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">DT50</div>
                                <div className="font-semibold text-slate-200">{dg.soil_dt50_days}d</div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">log Koc</div>
                                <div className="font-semibold text-slate-200">{dg.log_koc}</div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">GUS</div>
                                <div className={`font-semibold ${dg.gus_score > 2.8 ? "text-rose-300" : "text-slate-200"}`}>
                                  {dg.gus_score}
                                </div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">AMES</div>
                                <div
                                  className={`font-semibold ${
                                    dg.ames_prob != null && dg.ames_prob >= 0.5 ? "text-rose-300" : "text-slate-200"
                                  }`}
                                >
                                  {dg.ames_prob != null
                                    ? dg.ames_prob.toFixed(2)
                                    : dg.alerts_count > 0
                                    ? `${dg.alerts_count} al.`
                                    : "Clean"}
                                </div>
                              </div>
                            </div>

                            {dg.trap_reasons.length > 0 && (
                              <div className="text-[10px] text-rose-200 bg-rose-500/10 border border-rose-500/30 rounded px-2 py-1">
                                {dg.trap_reasons.join(" · ")}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {oecdDegErr && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-200">
                      {oecdDegErr}
                    </div>
                  )}

                  {oecdDegRes && (
                    <div className="mt-3 rounded-xl border border-cyan-500/30 bg-slate-950/70 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-cyan-300" />
                          <span className="font-semibold text-slate-100">
                            OECD Groundwater Degradate Genotoxicity Gate ({oecdDegRes.total_screened} screened)
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                              oecdDegRes.source === "live_webapi"
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                            }`}
                          >
                            {oecdDegRes.source === "live_webapi"
                              ? `Live OECD v${oecdDegRes.toolbox_version || "4.9"}`
                              : "Open Cramer / ICH M7 Fallback"}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                            oecdDegRes.alert_count > 0
                              ? "bg-rose-500/20 text-rose-200 border border-rose-500/40"
                              : "bg-emerald-500/15 text-emerald-200 border border-emerald-500/35"
                          }`}
                        >
                          {oecdDegRes.alert_count > 0
                            ? `${oecdDegRes.alert_count} Degradate Alert(s)`
                            : "All Degradates Genotox Clear"}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-900/80 text-[10px] text-slate-400 uppercase">
                            <tr>
                              <th className="px-2.5 py-1.5">Structure / Role</th>
                              <th className="px-2.5 py-1.5">Cramer (TTC)</th>
                              <th className="px-2.5 py-1.5">DNA Binding</th>
                              <th className="px-2.5 py-1.5">Ames / Carc</th>
                              <th className="px-2.5 py-1.5">Rat S9</th>
                              <th className="px-2.5 py-1.5">EU GW Relevance</th>
                              <th className="px-2.5 py-1.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {oecdDegRes.rows.map((r) => (
                              <tr key={r.canonical_smiles} className="hover:bg-slate-900/40">
                                <td className="px-2.5 py-1.5">
                                  <div className="font-semibold text-slate-100">{r.name}</div>
                                  <div className="text-[10px] text-slate-400">{r.pathway}</div>
                                </td>
                                <td className="px-2.5 py-1.5 text-amber-200">
                                  {r.cramer_class}
                                  <div className="text-[9.5px] text-slate-400">TTC {r.ttc_ug_kg_day} &mu;g/kg/d</div>
                                </td>
                                <td className="px-2.5 py-1.5 text-slate-200">{r.dna_alerts}</td>
                                <td className="px-2.5 py-1.5 text-slate-200">{r.ames_alerts}</td>
                                <td className="px-2.5 py-1.5 text-slate-300">{r.s9_metabolite_alerts}</td>
                                <td className="px-2.5 py-1.5">
                                  {r.genotox_verdict === "Genotox Alert" ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[10px] font-semibold">
                                      <AlertTriangle className="w-3 h-3" />
                                      {r.eu_gw_relevance}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-200 text-[10px]">
                                      <CheckCircle2 className="w-3 h-3" />
                                      {r.eu_gw_relevance}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => onRunProfile(r.canonical_smiles, r.name, false)}
                                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 text-emerald-200 text-[10px] font-semibold"
                                  >
                                    Profile
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {metabSubView !== "env" && (
            <div className="bg-[#0d1424] border border-amber-500/25 rounded-xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <InfoTooltip term="som_metabolism" showIcon>
                      <h3 className="text-sm font-semibold text-slate-100">
                        Human Phase I Metabolic Soft-Spots &amp; Putative Metabolite Explorer
                      </h3>
                    </InfoTooltip>
                    {metabData?.cached && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                        Cached
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Identifies CYP450/esterase transformation sites, screens reactive metabolite alerts, and scores metabolites on GPU ADMET-AI
                  </p>
                </div>
                <button
                  type="button"
                  disabled={metabLoading}
                  onClick={() => onRunMetabolites(Boolean(metabData))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-200 text-xs font-semibold disabled:opacity-50"
                >
                  <Flame className="w-3.5 h-3.5" />
                  {metabLoading
                    ? `Predicting Metabolites... (${formatElapsed(metabElapsed)})`
                    : metabData
                    ? "Re-run Metabolites"
                    : "Predict Metabolites"}
                </button>
              </div>

              {metabErr && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
                  {metabErr}
                </div>
              )}

              {metabData && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-3 space-y-2 text-xs">
                    <div className="text-[11px] font-semibold text-slate-300">
                      Parent Soft Spots ({metabData.soft_spot_count} atoms)
                    </div>
                    <div
                      className="rounded-lg mol-svg-dark p-2 border border-slate-700 overflow-hidden"
                      dangerouslySetInnerHTML={{ __html: metabData.parent_som_svg }}
                    />
                    <div className="text-[10px] text-slate-400">
                      Red = high-lability N/O-dealkylation, benzylic or ester site · Amber = moderate aromatic/aliphatic oxidation
                    </div>
                  </div>

                  <div className="lg:col-span-9">
                    {metabData.metabolites.length === 0 ? (
                      <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                        No common Phase I soft-spot transformations generated ≥5 heavy-atom metabolites.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {metabData.metabolites.map((m) => (
                          <div
                            key={`${m.pathway}-${m.canonical_smiles}`}
                            className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2 text-xs"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-1">
                                <div>
                                  <div className="font-semibold text-amber-200 leading-tight">{m.pathway}</div>
                                  <div className="text-[10px] text-slate-400">{m.enzyme}</div>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                                    m.lability === "High"
                                      ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                                      : "bg-amber-500/20 border-amber-500/40 text-amber-200"
                                  }`}
                                >
                                  {m.lability}
                                </span>
                              </div>

                              {(m.reactive_alert || (m.high_alerts_count ?? 0) > 0) && (
                                <div className="flex flex-wrap gap-1">
                                  <InfoTooltip term="reactive_metabolite">
                                    <span
                                      title={
                                        m.alert_tags && m.alert_tags.length > 0
                                          ? `Metabolite alerts: ${m.alert_tags.join("; ")}`
                                          : "Reactive metabolite structural risk"
                                      }
                                      className="inline-block px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[9.5px] font-semibold cursor-help"
                                    >
                                      {(m.high_alerts_count ?? 0) > 0
                                        ? `${m.high_alerts_count} High Alert Metabolite`
                                        : "Reactive Metabolite Risk"}
                                    </span>
                                  </InfoTooltip>
                                </div>
                              )}

                              <div
                                className="rounded-lg mol-svg-dark p-1 border border-slate-700 overflow-hidden"
                                dangerouslySetInnerHTML={{ __html: m.svg }}
                              />

                              <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                  ΔlogP {m.delta_clogp > 0 ? `+${m.delta_clogp}` : m.delta_clogp}
                                </span>
                                {m.dili_prob != null && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded ${
                                      m.dili_prob >= 0.6
                                        ? "bg-rose-500/20 text-rose-200"
                                        : "bg-slate-800 text-slate-300"
                                    }`}
                                  >
                                    DILI {m.dili_prob.toFixed(2)}
                                  </span>
                                )}
                                {m.herg_prob != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                    hERG {m.herg_prob.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => onRunProfile(m.canonical_smiles, `${profile.name} (${m.pathway})`, false)}
                                className="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                              >
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => onAddToCompare(m.canonical_smiles, `${profile.name}-${m.pathway}`)}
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
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Section 3: Multi-Jurisdiction Regulatory Scorecard & Study Triggers */}
      {showReg && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Multi-Jurisdiction Regulatory Scorecard &amp; Higher-Tier Study Triggers
            </h3>
            {envFateLoading && <span className="text-[11px] text-cyan-300">Evaluating regulatory status...</span>}
          </div>

          {envFateData ? (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {envFateData.jurisdictions.map((jv) => {
                  const isBad = /cut-off|high|prohibition/i.test(jv.verdict);
                  const isMid = /mitigat|restricted|cfs/i.test(jv.verdict);
                  return (
                    <div
                      key={jv.jurisdiction}
                      className={`rounded-lg border p-3 space-y-2 ${
                        isBad
                          ? "bg-rose-500/8 border-rose-500/35"
                          : isMid
                          ? "bg-amber-500/8 border-amber-500/35"
                          : "bg-emerald-500/8 border-emerald-500/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-100 text-xs">{jv.jurisdiction}</div>
                          <div className="text-[10px] text-slate-400">{jv.framework}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                            isBad
                              ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                              : isMid
                              ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                              : "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                          }`}
                        >
                          {jv.verdict}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-200">{jv.summary}</div>
                      <ul className="space-y-0.5 text-[10px] text-slate-300 list-disc pl-4">
                        {jv.triggers.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>

              {(envFateData.higher_tier_studies.length > 0 || envFateData.recommended_mitigations.length > 0) && (
                <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2.5 text-[10.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold uppercase tracking-wider text-slate-300 text-[10.5px]">
                      Higher-Tier Study Impacts ({envFateData.higher_tier_studies.length}) &amp; Mitigation Playbook
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowStudiesPanel((v) => !v)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] text-cyan-300"
                    >
                      {showStudiesPanel ? (
                        <>
                          Collapse <ChevronUp className="w-3 h-3" />
                        </>
                      ) : (
                        <>
                          Expand <ChevronDown className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  </div>
                  {showStudiesPanel && (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                      {envFateData.higher_tier_studies.length > 0 && (
                        <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
                          <div className="font-semibold uppercase tracking-wider text-amber-200 text-[10px]">
                            Triggered Higher-Tier Regulatory Studies
                          </div>
                          <div className="space-y-1.5">
                            {envFateData.higher_tier_studies.map((st, idx) => (
                              <div key={idx} className="bg-slate-900/70 border border-slate-800 rounded px-2.5 py-1.5">
                                <div className="font-semibold text-slate-100">{st.study}</div>
                                <div className="text-slate-400">
                                  {st.trigger} — <span className="text-amber-200">{st.impact}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {envFateData.recommended_mitigations.length > 0 && (
                        <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
                          <div className="font-semibold uppercase tracking-wider text-emerald-300 text-[10px]">
                            Design &amp; Label Mitigation Playbook
                          </div>
                          <ul className="space-y-1 text-slate-200 list-disc pl-4">
                            {envFateData.recommended_mitigations.map((m, idx) => (
                              <li key={idx}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
};
