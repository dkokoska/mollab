import React from "react";
import {
  Activity,
  Box,
  ChevronRight,
  Cpu,
  Download,
  FlaskConical,
  FolderOpen,
  GitCompare,
  LayoutGrid,
  Lightbulb,
  Plus,
  Radar,
  ScatterChart as ScatterChartIcon,
  SlidersHorizontal,
  Sprout,
  Table2,
  Trash2,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DiscoveryRunSummary,
  DomainProfileId,
  ProjectRecord,
  WideNetScreenHit,
  WideNetScreenResponse,
} from "../../types";
import { DiscoveryParetoScatter } from "./DiscoveryParetoScatter";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  runs: DiscoveryRunSummary[];
  screenRes: WideNetScreenResponse | null;
  visibleHits: WideNetScreenHit[];
  selectedHitObjects: WideNetScreenHit[];
  selectedHitSmiles: string[];
  setSelectedHitSmiles: React.Dispatch<React.SetStateAction<string[]>>;
  hitsViewMode: "table" | "grid" | "pareto";
  setHitsViewMode: (mode: "table" | "grid" | "pareto") => void;
  hitFilterText: string;
  setHitFilterText: (v: string) => void;
  hideHighHazardHits: boolean;
  setHideHighHazardHits: (v: boolean) => void;
  novelMoaOnly: boolean;
  setNovelMoaOnly: (v: boolean) => void;
  learningMode: boolean;
  domainProfile: DomainProfileId;
  activeSmiles: string;
  activeName: string;
  activeProject: ProjectRecord | null;
  isAgro: boolean;
  savingHits: boolean;
  saveMsg: string | null;
  setScreenErr: (msg: string | null) => void;
  onShowFunnelConfig: () => void;
  onLoadRun: (id: number) => void;
  onDeleteRun: (id: number) => void;
  onSaveHits: (hits: WideNetScreenHit[]) => void;
  onDownloadCsv: (hits: WideNetScreenHit[]) => void;
  onSendHitsToCompare: (items: { name: string; smiles: string }[]) => void;
  onBatchDockHits?: (items: { name: string; smiles: string }[]) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onOpenInPlanta?: (smiles: string, name: string) => void;
}

const AL_BADGE_STYLE: Record<string, string> = {
  Exploit: "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
  Balanced: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  Explore: "bg-violet-500/20 border-violet-500/45 text-violet-200",
};

export const DiscoveryResultsPanel: React.FC<Props> = ({
  runs,
  screenRes,
  visibleHits,
  selectedHitObjects,
  selectedHitSmiles,
  setSelectedHitSmiles,
  hitsViewMode,
  setHitsViewMode,
  hitFilterText,
  setHitFilterText,
  hideHighHazardHits,
  setHideHighHazardHits,
  novelMoaOnly,
  setNovelMoaOnly,
  learningMode,
  domainProfile,
  activeSmiles,
  activeName,
  activeProject,
  isAgro,
  savingHits,
  saveMsg,
  setScreenErr,
  onShowFunnelConfig,
  onLoadRun,
  onDeleteRun,
  onSaveHits,
  onDownloadCsv,
  onSendHitsToCompare,
  onBatchDockHits,
  onOpenProfiler,
  onOpenInLeadLab,
  onOpenDocking,
  onOpenInPlanta,
}) => {
  const toggleSmiles = (smi: string) => {
    setSelectedHitSmiles((prev) =>
      prev.includes(smi) ? prev.filter((s) => s !== smi) : [...prev, smi]
    );
  };

  return (
    <>
      {(runs.length > 0 || screenRes) && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1 basis-[280px] max-w-lg">
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 uppercase tracking-wider shrink-0">
                  <Radar className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Saved Campaigns ({runs.length})</span>
                </div>
                <select
                  value={screenRes?.id ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) onLoadRun(Number(val));
                  }}
                  className="flex-1 min-w-0 w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-[11.5px]"
                >
                  {runs.length === 0 ? (
                    <option value="">No saved campaigns yet</option>
                  ) : (
                    <>
                      {!screenRes?.id && <option value="">Select a saved campaign...</option>}
                      {runs.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.run_name} — {r.returned_count} hits · {r.domain_profile}
                        </option>
                      ))}
                    </>
                  )}
                </select>
                {screenRes?.id != null && (
                  <button
                    type="button"
                    title="Delete active campaign"
                    onClick={() => onDeleteRun(screenRes.id!)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {screenRes && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onShowFunnelConfig}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] transition"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                  Configure Screen
                </button>
                <button
                  type="button"
                  onClick={onShowFunnelConfig}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Screen
                </button>
              </div>
            )}
          </div>

          {runs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
                Recent:
              </span>
              {runs.slice(0, 6).map((r) => {
                const active = screenRes?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onLoadRun(r.id)}
                    title={`${r.run_name} · ${r.domain_profile} (${r.input_count} -> ${r.returned_count} hits)`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] transition ${
                      active
                        ? "bg-emerald-500/20 border-emerald-500/55 text-emerald-100 font-semibold"
                        : "bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300"
                    }`}
                  >
                    <span className="max-w-[200px] truncate">{r.run_name}</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-slate-950/80 text-emerald-300 font-mono text-[10px]">
                      {r.returned_count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!screenRes && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-3">
          {runs.length > 0 ? (
            <p className="text-sm text-slate-300">Loading saved campaign results...</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-slate-200">No campaigns run yet</p>
              <p className="text-xs text-slate-400">
                Configure your screening funnel in Screen Builder and run your first wide-net screen.
              </p>
              <button
                type="button"
                onClick={onShowFunnelConfig}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
              >
                <Radar className="w-3.5 h-3.5" />
                Open Screen Builder
              </button>
            </>
          )}
        </div>
      )}

      {screenRes && (() => {
        const sum = screenRes.summary ?? {};
        const qsarTargetLabel = sum.qsar_target_name || "pChEMBL";
        const qsarUnits = sum.qsar_target_units ? ` ${sum.qsar_target_units}` : "";
        const rawSourceCounts = sum.source_counts;
        const isFallbackSourceCount = !rawSourceCounts || Object.keys(rawSourceCounts).length === 0;
        const sourceEntries: [string, number][] = !isFallbackSourceCount
          ? Object.entries(rawSourceCounts)
          : Object.entries(
              screenRes.hits.reduce<Record<string, number>>((acc, h) => {
                const k = h.source || "Library";
                acc[k] = (acc[k] || 0) + 1;
                return acc;
              }, {})
            );
        const anchorChip = sum.moa_group_code
          ? `Target: ${sum.moa_group_code}${
              (sum.reference_count ?? 0) > 1 ? ` (${sum.reference_count}-seed ensemble)` : ""
            }`
          : screenRes.reference_smiles
          ? `Ref: ${
              activeSmiles && screenRes.reference_smiles === activeSmiles
                ? activeName || "Active Molecule"
                : "Custom SMILES"
            }`
          : "Anchor: Broad Library (No Single Ref)";
        const scoringChip = [
          sum.ranking_mode === "active_learning"
            ? `Active Learning (${sum.al_strategy || "balanced"})`
            : sum.used_usrcat
            ? "3D USRCAT"
            : "2D Only",
          sum.reward_scaffold_hops ? "Hop-Boost" : null,
          sum.qsar_model_id != null ? `QSAR: ${qsarTargetLabel}` : null,
        ]
          .filter(Boolean)
          .join(" + ");

        return (
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="-mx-4 -mt-4 px-4 py-3 rounded-t-xl bg-gradient-to-r from-emerald-500/15 via-slate-900/80 to-transparent border-b border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[10px] font-semibold uppercase tracking-wider">
                    Viewing Campaign
                  </span>
                  <h3 className="text-[15px] font-bold tracking-tight text-white">{screenRes.run_name}</h3>
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
                    Mode: <strong className="text-emerald-300">{screenRes.domain_profile}</strong>
                  </span>
                  <span
                    title={screenRes.reference_smiles ?? anchorChip}
                    className={`px-2 py-0.5 rounded border font-medium ${
                      sum.moa_group_code
                        ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-200"
                        : screenRes.reference_smiles
                        ? "bg-cyan-500/12 border-cyan-500/35 text-cyan-200"
                        : "bg-slate-900/90 border-slate-800 text-slate-300"
                    }`}
                  >
                    {anchorChip}
                  </span>
                  {sourceEntries.slice(0, 3).map(([src, cnt]) => (
                    <span
                      key={src}
                      title={`${src}: ${cnt}${isFallbackSourceCount ? " hits" : " inputs"}`}
                      className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300 max-w-[230px] truncate"
                    >
                      {src}: <strong className="text-slate-100">{cnt}</strong>
                      {isFallbackSourceCount ? " hits" : ""}
                    </span>
                  ))}
                  {sourceEntries.length > 3 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-400 text-[10px]">
                      +{sourceEntries.length - 3} pools
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-violet-200">
                    {scoringChip}
                  </span>
                  {sum.admet_device && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-cyan-300">
                      <Cpu className="w-3 h-3" /> {sum.admet_device}
                    </span>
                  )}
                </div>
              </div>

              {screenRes.hits.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 12);
                      onSendHitsToCompare(
                        target.map((h) => ({
                          name: `#${h.rank} ${h.name}`.slice(0, 28),
                          smiles: h.canonical_smiles,
                        }))
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    {selectedHitObjects.length > 0
                      ? `Compare Selected (${selectedHitObjects.length})`
                      : "Send Top 12 to Compare"}
                  </button>
                  {onBatchDockHits && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 10);
                        onBatchDockHits(
                          target.slice(0, 10).map((h) => ({
                            name: `#${h.rank} ${h.name}`.slice(0, 28),
                            smiles: h.canonical_smiles,
                          }))
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold"
                    >
                      <Box className="w-3.5 h-3.5" />
                      {selectedHitObjects.length > 0
                        ? `Batch Dock (${Math.min(10, selectedHitObjects.length)})`
                        : "Batch Dock Top 10"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingHits}
                    onClick={() =>
                      onSaveHits(
                        selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 20)
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {savingHits
                      ? "Saving..."
                      : selectedHitObjects.length > 0
                      ? `Save Selected (${selectedHitObjects.length})`
                      : `Save to ${activeProject ? activeProject.name : "Library"}`}
                  </button>
                  <SaveToNotebookButton
                    entryKey={`disc-${screenRes.id}-${screenRes.hits.length}`}
                    label="Save to Notebook"
                    className="py-1.5"
                    buildPayload={() => {
                      const topHits = visibleHits.slice(0, 5);
                      return {
                        title: `Wide-Net Campaign: ${screenRes.run_name} (${screenRes.hits.length} hits)`,
                        category: "lab_note",
                        status: "active_hypothesis",
                        active_smiles: topHits[0]?.canonical_smiles || activeSmiles,
                        active_name: topHits[0]?.name || activeName,
                        tags: ["wide-net", domainProfile],
                        molecules: topHits.map((h, idx) => ({
                          smiles: h.canonical_smiles,
                          name: `#${h.rank} ${h.name}`.slice(0, 32),
                          role: idx === 0 ? "Lead" : "Analog",
                        })),
                        metrics: [
                          { label: "Raw -> Returned", value: `${sum.raw_input_count} -> ${screenRes.hits.length}`, tone: "cyan" },
                          ...(topHits[0]
                            ? [{ label: "Top Score", value: `${topHits[0].composite_score}`, tone: "emerald" }]
                            : []),
                          { label: "Tier-1 Survivors", value: `${sum.tier1_survivor_count ?? screenRes.hits.length}`, tone: "amber" },
                        ],
                        content: `## Wide-Net Hit Discovery — ${screenRes.run_name}\n\n- **Funnel:** Raw ${sum.raw_input_count ?? 0} -> Valid ${sum.valid_unique_count ?? 0} -> Tier-1 Survivors ${sum.tier1_survivor_count ?? screenRes.hits.length} -> Returned ${screenRes.hits.length}\n\n### Top Hits\n${topHits.map((h) => `- **#${h.rank} ${h.name}** (Score ${h.composite_score}${h.moa_code ? ` · ${h.moa_code}` : ""}${h.al_selection_tag ? ` · ${h.al_selection_tag}` : ""}) — \`${h.canonical_smiles}\``).join("\n")}`,
                      };
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onDownloadCsv(selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 30);
                      try {
                        await mollabApi.downloadSdf(
                          target.map((h) => ({ name: h.name, smiles: h.canonical_smiles }))
                        );
                      } catch (e) {
                        setScreenErr(e instanceof Error ? e.message : "SDF export failed");
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SDF
                  </button>
                </div>
              )}
            </div>

            {/* Funnel Strip */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
              <span className="text-slate-300">
                Raw Input: <strong>{sum.raw_input_count}</strong>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-slate-300">
                Valid Unique: <strong>{sum.valid_unique_count}</strong>
              </span>
              {(sum.smarts_filtered_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-cyan-300">
                    SMARTS Pruned: <strong>-{sum.smarts_filtered_count}</strong>
                  </span>
                </>
              )}
              {(sum.patent_filtered_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-amber-300">
                    Patent Pruned: <strong>-{sum.patent_filtered_count}</strong>
                  </span>
                </>
              )}
              {(sum.alerts_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-rose-300">
                    Alerts Pruned: <strong>-{sum.alerts_pruned_count}</strong>
                  </span>
                </>
              )}
              {(sum.ecotox_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-rose-300">
                    Ecotox Pruned: <strong>-{sum.ecotox_pruned_count}</strong>
                  </span>
                </>
              )}
              {(sum.in_planta_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-amber-300">
                    In Planta Pruned: <strong>-{sum.in_planta_pruned_count}</strong>
                  </span>
                </>
              )}
              {(sum.pharma_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-rose-300">
                    Pharma Gates Pruned: <strong>-{sum.pharma_pruned_count}</strong>
                  </span>
                </>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-cyan-300">
                Tier-2 Scored: <strong>{sum.tier2_scored_count}</strong>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-emerald-300 font-semibold">
                Ranked Hits: <strong>{sum.returned_count}</strong>
              </span>
              {sum.unique_scaffolds_count != null && (
                <span className="ml-auto px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-violet-200 font-semibold">
                  {sum.unique_scaffolds_count} Murcko Cores
                </span>
              )}
            </div>

            {learningMode && (
              <div className="rounded-lg bg-slate-950/70 border border-amber-500/30 border-l-2 border-l-amber-400 px-3 py-2 text-[11px] text-slate-300 flex items-center gap-2">
                <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  <strong className="text-amber-200">Funnel Intuition:</strong> Tier-1 fast filters deduplicate &amp; prune hazards before Tier-2 scores 3D shape, QSAR 90% intervals, Active-Learning uncertainty, and In Planta / Pharma safety gates. Switch to <strong>Pareto</strong> to visually pick non-dominated trade-off winners.
                </span>
              </div>
            )}

            {/* Inline Results Filter Bar + View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={hitFilterText}
                  onChange={(e) => setHitFilterText(e.target.value)}
                  placeholder="Filter hits by name, MoA, core (S1)..."
                  className="w-60 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                />
                <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideHighHazardHits}
                    onChange={(e) => setHideHighHazardHits(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Hide High Hazard</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-violet-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={novelMoaOnly}
                    onChange={(e) => setNovelMoaOnly(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Novel MoA Only</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-slate-400">
                  Showing <strong className="text-slate-200">{visibleHits.length}</strong> / {screenRes.hits.length}
                  {selectedHitSmiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedHitSmiles([])}
                      className="ml-2 text-cyan-300 hover:underline"
                    >
                      Clear Selection ({selectedHitSmiles.length})
                    </button>
                  )}
                </div>
                <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setHitsViewMode("table")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                      hitsViewMode === "table"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setHitsViewMode("grid")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                      hitsViewMode === "grid"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setHitsViewMode("pareto")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                      hitsViewMode === "pareto"
                        ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <ScatterChartIcon className="w-3.5 h-3.5" />
                    Pareto
                  </button>
                </div>
              </div>
            </div>

            {saveMsg && <div className="text-emerald-300">{saveMsg}</div>}
            {screenRes.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300">{screenRes.warnings.join(" | ")}</div>
            )}

            {hitsViewMode === "pareto" ? (
              <DiscoveryParetoScatter
                hits={visibleHits}
                isAgro={screenRes.domain_profile.startsWith("agro_")}
                qsarTargetLabel={qsarTargetLabel}
                rankingMode={sum.ranking_mode}
                selectedHitSmiles={selectedHitSmiles}
                onToggleSelectSmiles={toggleSmiles}
                onSelectMultipleSmiles={setSelectedHitSmiles}
              />
            ) : hitsViewMode === "table" ? (
              <div className="overflow-x-auto max-h-[70vh] overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="w-7 px-2 py-2.5">
                        <input
                          type="checkbox"
                          checked={
                            visibleHits.length > 0 &&
                            visibleHits.every((h) => selectedHitSmiles.includes(h.canonical_smiles))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedHitSmiles(visibleHits.map((h) => h.canonical_smiles));
                            } else {
                              setSelectedHitSmiles([]);
                            }
                          }}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                      </th>
                      <th className="w-[118px] px-2 py-2.5">Rank &amp; Structure</th>
                      <th className="min-w-[140px] max-w-[185px] px-2 py-2.5">Hit / Source / SMILES</th>
                      <th className="min-w-[130px] px-2 py-2.5">Score &amp; QSAR</th>
                      <th className="min-w-[130px] px-2 py-2.5">MoA &amp; Scaffold</th>
                      <th className="min-w-[185px] px-2 py-2.5">
                        {screenRes.domain_profile.startsWith("agro_") ? "Mobility, In Planta & Safety" : "Physchem, CNS & Safety"}
                      </th>
                      <th className="w-[104px] min-w-[104px] px-2 py-2.5 border-l border-slate-800 whitespace-nowrap">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 tabular-nums">
                    {visibleHits.map((h) => {
                      const isChecked = selectedHitSmiles.includes(h.canonical_smiles);
                      return (
                        <tr
                          key={`${h.rank}-${h.canonical_smiles}`}
                          className={`hover:bg-slate-900/50 ${isChecked ? "bg-cyan-500/8" : ""}`}
                        >
                          <td className="px-2 py-2.5 align-top">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSmiles(h.canonical_smiles)}
                              className="rounded border-slate-700 bg-slate-950 mt-1"
                            />
                          </td>
                          <td className="px-2 py-2 align-top">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-emerald-300 w-6 shrink-0">#{h.rank}</span>
                              <SafeSvg
                                className="w-20 h-14 rounded-md mol-svg-dark p-0.5 border border-slate-700 overflow-hidden shrink-0 [&>svg]:w-full [&>svg]:h-full"
                                svg={h.svg}
                              />
                            </div>
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[140px] max-w-[185px]">
                            <div className="font-semibold text-slate-100 truncate" title={h.name}>
                              {h.name}
                            </div>
                            <div className="text-[10px] text-cyan-300 truncate">{h.source}</div>
                            <div className="text-[10px] text-slate-500 font-mono truncate" title={h.canonical_smiles}>
                              {h.canonical_smiles}
                            </div>
                            {h.alerts_count > 0 && (
                              <div
                                title={(h.alert_tags || []).join("\n")}
                                className={`text-[10px] font-semibold mt-0.5 ${
                                  (h.high_alerts_count ?? 0) > 0 ? "text-rose-300" : "text-amber-300"
                                }`}
                              >
                                {h.alerts_count} alert{h.alerts_count > 1 ? "s" : ""}
                                {(h.high_alerts_count ?? 0) > 0 ? ` (${h.high_alerts_count} high)` : ""}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[130px] space-y-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-sm font-bold text-emerald-300">{h.composite_score}</span>
                              <span className="text-[10px] text-slate-400">Dom {h.domain_score}</span>
                            </div>
                            {h.al_selection_tag && (
                              <span
                                title={h.al_rationale || undefined}
                                className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-semibold cursor-help ${
                                  AL_BADGE_STYLE[h.al_selection_tag] ?? "bg-slate-900 border-slate-700 text-slate-200"
                                }`}
                              >
                                {h.al_selection_tag}
                                {h.al_acquisition_score != null ? ` · acq ${h.al_acquisition_score}` : ""}
                              </span>
                            )}
                            {h.ctx_signal && (
                              <span
                                title={[
                                  h.ctx_dtxsid ? `DTXSID: ${h.ctx_dtxsid}` : "",
                                  h.ctx_toxcast_total ? `ToxCast: ${h.ctx_toxcast_active}/${h.ctx_toxcast_total}` : "",
                                  h.ctx_cancer_call ? `Cancer: ${h.ctx_cancer_call}` : "",
                                  h.ctx_genetox_call ? `Genetox: ${h.ctx_genetox_call}` : "",
                                  h.ctx_pfas_flag ? "PFAS list flagged" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                                className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                                  h.ctx_signal === "High Concern"
                                    ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                    : h.ctx_signal === "Watch"
                                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                                    : h.ctx_signal === "Baseline"
                                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                    : "bg-slate-900 border-slate-700 text-slate-300"
                                }`}
                              >
                                CTX: {h.ctx_signal}
                                {h.ctx_toxcast_total ? ` · ${h.ctx_toxcast_active}/${h.ctx_toxcast_total}` : ""}
                                {h.ctx_pfas_flag ? " · PFAS" : ""}
                              </span>
                            )}
                            {(h.usrcat_sim != null || h.tanimoto_2d != null) && (
                              <div className="text-[10.5px] text-slate-300">
                                {h.usrcat_sim != null ? `3D ${h.usrcat_sim}` : ""}
                                {h.usrcat_sim != null && h.tanimoto_2d != null ? " · " : ""}
                                {h.tanimoto_2d != null ? `2D ${h.tanimoto_2d}` : ""}
                              </div>
                            )}
                            <div className="text-[10px] text-amber-200">{h.patent_novelty_flag}</div>
                            {h.predicted_pchembl != null && (
                              <div className="space-y-0.5">
                                <div className="text-[10.5px] text-violet-300 font-semibold">
                                  Pred {qsarTargetLabel} {h.predicted_pchembl}{qsarUnits}
                                  {h.qsar_ci_low != null && h.qsar_ci_high != null
                                    ? ` [${h.qsar_ci_low}–${h.qsar_ci_high}]`
                                    : h.qsar_uncertainty != null
                                    ? ` (±${h.qsar_uncertainty})`
                                    : ""}
                                </div>
                                {h.qsar_ad_status && (
                                  <span
                                    className={`inline-block px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                      h.qsar_ad_status === "In-Domain"
                                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                        : h.qsar_ad_status === "Borderline"
                                        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                        : "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                    }`}
                                  >
                                    AD: {h.qsar_ad_status}
                                    {h.qsar_train_sim != null ? ` (${Math.round(h.qsar_train_sim * 100)}%)` : ""}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[130px] space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {h.scaffold_cluster && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[9.5px] text-slate-300">
                                  {h.scaffold_cluster}
                                </span>
                              )}
                              {h.novel_moa_flag ? (
                                <span
                                  title={
                                    h.moa_nearest_active
                                      ? `Closest MoA active: ${h.moa_nearest_active} (${((h.moa_similarity ?? 0) * 100).toFixed(0)}%)`
                                      : "Novel MoA candidate (<35% Tanimoto to HRAC/FRAC/IRAC)"
                                  }
                                  className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/45 text-violet-200 text-[9.5px] font-bold cursor-help"
                                >
                                  Novel MoA
                                </span>
                              ) : h.moa_code ? (
                                <span
                                  title={`${h.moa_label || ""} (nearest: ${h.moa_nearest_active || ""}, ${((h.moa_similarity ?? 0) * 100).toFixed(0)}%)`}
                                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[9.5px] font-semibold cursor-help"
                                >
                                  {h.moa_code}{" "}
                                  {h.moa_similarity != null ? `${Math.round(h.moa_similarity * 100)}%` : ""}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">—</span>
                              )}
                            </div>
                            {h.moa_resistance_risk && (
                              <div className="text-[9.5px] text-slate-400">
                                Res: {h.moa_resistance_risk}
                              </div>
                            )}
                            {(h.ml_moa_code || h.ood_novel_moa_score != null) && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {h.ml_moa_code && (
                                  <span
                                    title={`Multi-Class ML ensemble prediction (${((h.ml_moa_prob ?? 0) * 100).toFixed(0)}%)`}
                                    className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] text-indigo-200 font-mono"
                                  >
                                    ML {h.ml_moa_code} {h.ml_moa_prob != null ? `${Math.round(h.ml_moa_prob * 100)}%` : ""}
                                  </span>
                                )}
                                {h.ood_novel_moa_score != null && (
                                  <span
                                    title="Out-of-Distribution Novel-MoA Score (0-100)"
                                    className={`px-1 py-0.5 rounded border text-[9px] font-mono ${
                                      h.ood_novel_moa_score >= 65
                                        ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                                        : "bg-slate-900 border-slate-700 text-slate-300"
                                    }`}
                                  >
                                    OOD {h.ood_novel_moa_score}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[185px] space-y-1.5">
                            {screenRes.domain_profile.startsWith("agro_") && h.agro ? (
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                                  <span className="text-cyan-200 font-semibold">{h.agro.mobility_class}</span>
                                  {h.agro.mammalian_safety_score != null && (
                                    <span className="font-semibold text-emerald-300 whitespace-nowrap">
                                      Mam {h.agro.mammalian_safety_score}/100
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Koc {h.agro.log_koc} ({h.agro.leaching_risk}) · BCF {h.agro.log_bcf}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="text-slate-200">
                                  MW {h.mw} · cLogP {h.clogp} · TPSA {h.tpsa}
                                </div>
                                <div className="text-[10px] text-emerald-300">
                                  QED {h.qed} · SA {h.sa_score} · {h.lipinski_pass ? "Ro5" : "Ro5 Warn"}
                                  {h.cns_mpo != null ? ` · CNS ${h.cns_mpo}` : ""}
                                </div>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1">
                              {h.in_planta_score != null && (
                                <span
                                  title={h.in_planta_bottleneck ? `Primary bottleneck: ${h.in_planta_bottleneck}` : undefined}
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold cursor-help ${
                                    h.in_planta_verdict === "likely_translates"
                                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                      : h.in_planta_verdict === "borderline"
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                      : "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  }`}
                                >
                                  In Planta {h.in_planta_score}
                                </span>
                              )}
                              {!screenRes.domain_profile.startsWith("agro_") && h.ema_era_pec_ug_l != null && (
                                <span
                                  title={`EMA ERA PEC_sw ${h.ema_era_pec_ug_l} µg/L · Refined RQ ${h.ema_era_rq_refined ?? "—"}`}
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold cursor-help ${
                                    h.ema_era_pbt_triggered || (h.ema_era_rq_refined ?? 0) >= 1.0
                                      ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                  }`}
                                >
                                  ERA {h.ema_era_pbt_triggered ? "PBT Flag" : `RQ ${h.ema_era_rq_refined ?? 0}`}
                                </span>
                              )}
                              {h.bee_tox_risk && h.bee_tox_risk !== "Not Synced" && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.bee_tox_risk === "High"
                                      ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                      : h.bee_tox_risk === "Moderate"
                                      ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                  }`}
                                >
                                  Bee {h.bee_tox_risk}
                                </span>
                              )}
                              {h.eu_verdict && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.eu_verdict.includes("Not Approvable")
                                      ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                      : h.eu_verdict.includes("Mitigation")
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                  }`}
                                >
                                  EU: {h.eu_verdict}
                                </span>
                              )}
                              {h.pmt_status && (
                                <span className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] text-slate-300">
                                  PMT: {h.pmt_status}
                                </span>
                              )}
                              {h.aquatic_ecotox_level && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.aquatic_ecotox_level.includes("High")
                                      ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                      : h.aquatic_ecotox_level.includes("Moderate")
                                      ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                  }`}
                                >
                                  Aq {h.aquatic_ecotox_level.replace("Neighbor ", "~")}
                                </span>
                              )}
                            </div>
                            {h.regulatory_flag && (
                              <div className="text-[9.5px] font-semibold text-rose-300 truncate max-w-[170px]" title={h.regulatory_flag}>
                                {h.regulatory_flag}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top border-l border-slate-800/80">
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] whitespace-nowrap"
                              >
                                <FlaskConical className="w-3 h-3 shrink-0" />
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px] whitespace-nowrap"
                              >
                                <Activity className="w-3 h-3 shrink-0" />
                                Evolve
                              </button>
                              {onOpenDocking && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDocking(h.canonical_smiles, h.name)}
                                  className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[10px] whitespace-nowrap"
                                >
                                  <Box className="w-3 h-3 shrink-0" />
                                  Dock
                                </button>
                              )}
                              {isAgro && onOpenInPlanta && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInPlanta(h.canonical_smiles, h.name)}
                                  className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10px] whitespace-nowrap"
                                >
                                  <Sprout className="w-3 h-3 shrink-0" />
                                  In Planta
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleHits.map((h) => {
                  const isChecked = selectedHitSmiles.includes(h.canonical_smiles);
                  return (
                    <div
                      key={`${h.rank}-${h.canonical_smiles}`}
                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                        isChecked
                          ? "bg-cyan-500/10 border-cyan-500/50"
                          : "bg-slate-900/65 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSmiles(h.canonical_smiles)}
                              className="rounded border-slate-700 bg-slate-950"
                            />
                            <span className="font-bold text-emerald-300 text-xs">#{h.rank}</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            {h.al_selection_tag && (
                              <span
                                title={h.al_rationale || undefined}
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                                  AL_BADGE_STYLE[h.al_selection_tag] ?? "bg-slate-900 border-slate-700 text-slate-200"
                                }`}
                              >
                                {h.al_selection_tag}
                              </span>
                            )}
                            {h.ctx_signal && (
                              <span
                                title={h.ctx_dtxsid ? `${h.ctx_dtxsid}` : "EPA CTX"}
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                                  h.ctx_signal === "High Concern"
                                    ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                    : h.ctx_signal === "Watch"
                                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                                    : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                                }`}
                              >
                                CTX
                              </span>
                            )}
                            {h.novel_moa_flag ? (
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/45 text-violet-200 text-[9.5px] font-bold">
                                Novel MoA
                              </span>
                            ) : h.moa_code ? (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[9.5px] font-semibold">
                                {h.moa_code}
                              </span>
                            ) : null}
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold font-mono text-[10.5px]">
                              {h.composite_score}
                            </span>
                          </div>
                        </div>

                        <SafeSvg
                          className="w-full h-28 rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                          svg={h.svg}
                        />

                        <div>
                          <div className="font-semibold text-slate-100 truncate" title={h.name}>
                            {h.name}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-cyan-300 truncate">{h.source}</span>
                            {h.scaffold_cluster && (
                              <span className="font-mono text-slate-400 shrink-0">{h.scaffold_cluster}</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate" title={h.canonical_smiles}>
                            {h.canonical_smiles}
                          </div>
                        </div>

                        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-2 py-1.5 space-y-1 text-[10.5px]">
                          {screenRes.domain_profile.startsWith("agro_") && h.agro ? (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span className="text-cyan-200 font-semibold truncate" title={h.agro.mobility_class}>
                                {h.agro.mobility_class}
                              </span>
                              <span className="text-slate-400 shrink-0">Koc {h.agro.log_koc}</span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span>MW {h.mw} · cLogP {h.clogp}</span>
                              <span className="text-emerald-300">
                                {h.cns_mpo != null ? `CNS ${h.cns_mpo}` : `QED ${h.qed}`}
                              </span>
                            </div>
                          )}
                          {(h.predicted_pchembl != null || h.usrcat_sim != null) && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              {h.predicted_pchembl != null ? (
                                <span className="text-violet-300 font-semibold">
                                  {qsarTargetLabel} {h.predicted_pchembl}{qsarUnits}
                                </span>
                              ) : (
                                <span className="text-slate-400">{h.patent_novelty_flag}</span>
                              )}
                              {h.usrcat_sim != null && (
                                <span className="text-slate-400">3D {h.usrcat_sim}</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {h.in_planta_score != null && (
                            <span
                              title={h.in_planta_bottleneck ? `Primary bottleneck: ${h.in_planta_bottleneck}` : undefined}
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.in_planta_verdict === "likely_translates"
                                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                  : h.in_planta_verdict === "borderline"
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                  : "bg-rose-500/15 border-rose-500/45 text-rose-200"
                              }`}
                            >
                              In Planta {h.in_planta_score}
                            </span>
                          )}
                          {!screenRes.domain_profile.startsWith("agro_") && h.ema_era_pec_ug_l != null && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.ema_era_pbt_triggered || (h.ema_era_rq_refined ?? 0) >= 1.0
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                              }`}
                            >
                              ERA {h.ema_era_pbt_triggered ? "PBT Flag" : `RQ ${h.ema_era_rq_refined ?? 0}`}
                            </span>
                          )}
                          {h.alerts_count > 0 && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                (h.high_alerts_count ?? 0) > 0
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                              }`}
                            >
                              {h.alerts_count} alert{h.alerts_count > 1 ? "s" : ""}
                            </span>
                          )}
                          {h.ood_novel_moa_score != null && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-mono ${
                                h.ood_novel_moa_score >= 65
                                  ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                                  : "bg-slate-950 border-slate-700 text-slate-300"
                              }`}
                            >
                              OOD {h.ood_novel_moa_score}
                            </span>
                          )}
                          {h.bee_tox_risk && h.bee_tox_risk !== "Not Synced" && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.bee_tox_risk === "High"
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : h.bee_tox_risk === "Moderate"
                                  ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              }`}
                            >
                              Bee {h.bee_tox_risk}
                            </span>
                          )}
                          {h.eu_verdict && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.eu_verdict.includes("Not Approvable")
                                  ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                  : h.eu_verdict.includes("Mitigation")
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                              }`}
                            >
                              EU: {h.eu_verdict}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          <FlaskConical className="w-3 h-3 shrink-0" />
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          <Activity className="w-3 h-3 shrink-0" />
                          Evolve
                        </button>
                        {onOpenDocking && (
                          <button
                            type="button"
                            onClick={() => onOpenDocking(h.canonical_smiles, h.name)}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap"
                          >
                            <Box className="w-3 h-3 shrink-0" />
                            Dock
                          </button>
                        )}
                        {isAgro && onOpenInPlanta && (
                          <button
                            type="button"
                            onClick={() => onOpenInPlanta(h.canonical_smiles, h.name)}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10.5px] font-semibold whitespace-nowrap"
                          >
                            <Sprout className="w-3 h-3 shrink-0" />
                            In Planta
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </>
  );
};
