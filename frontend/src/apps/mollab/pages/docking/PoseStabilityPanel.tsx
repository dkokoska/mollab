import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  Ghost,
  GitCompare,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { Viewer3D } from "../../components/Viewer3D";
import { useTrackComputeJob } from "../../computeTracker";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type {
  DockingTargetItem,
  MdEngineStatusResponse,
  PoseStabilityResponse,
} from "../../types";

interface Props {
  targets: DockingTargetItem[];
  selectedPdb: string;
  onChangePdb: (pdbId: string) => void;
  activeSmiles: string;
  activeName: string;
  dockedPoseMolblock: string | null;
  dockedPoseLabel: string | null;
  audience: "dual" | "plain" | "chemist";
  res: PoseStabilityResponse | null;
  onChangeRes: (next: PoseStabilityResponse | null) => void;
  baselineRes?: PoseStabilityResponse | null;
  onChangeBaselineRes?: (next: PoseStabilityResponse | null) => void;
  autoRunSignal?: number;
}

const VERDICT_BADGE: Record<string, string> = {
  "Locked In": "bg-emerald-500/20 border-emerald-500/50 text-emerald-200",
  "Settled & Stable": "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  Breathing: "bg-amber-500/20 border-amber-500/50 text-amber-200",
  "Unstable / Drifting": "bg-rose-500/20 border-rose-500/50 text-rose-200",
};

const CONTACT_COLORS: Record<string, { bar: string; pill: string }> = {
  "Metal Anchor": {
    bar: "bg-amber-400",
    pill: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  },
  "H-Bond": {
    bar: "bg-cyan-400",
    pill: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  },
  Hydrophobic: {
    bar: "bg-slate-400",
    pill: "bg-slate-800 border-slate-700 text-slate-300",
  },
};

export const PoseStabilityPanel: React.FC<Props> = ({
  targets,
  selectedPdb,
  onChangePdb,
  activeSmiles,
  activeName,
  dockedPoseMolblock,
  dockedPoseLabel,
  audience,
  res,
  onChangeRes,
  baselineRes = null,
  onChangeBaselineRes,
  autoRunSignal = 0,
}) => {
  const [engineStatus, setEngineStatus] = useState<MdEngineStatusResponse | null>(null);
  const [durationPs, setDurationPs] = useState<number>(50);
  const [mutation, setMutation] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [comparePhase, setComparePhase] = useState<string | null>(null);
  const [viewTarget, setViewTarget] = useState<"primary" | "baseline">("primary");
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsedSeconds(loading);
  useTrackComputeJob(loading, "docking-openmm-md", "OpenMM Pose MD", "#/mollab/docking");

  // Movie Player Controls
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMult, setSpeedMult] = useState<0.5 | 1 | 2>(1);
  const [showGhost, setShowGhost] = useState(true);
  const [showCartoon, setShowCartoon] = useState(true);
  const [showPocketSticks, setShowPocketSticks] = useState(true);

  const lastAutoSigRef = useRef<number>(autoRunSignal);

  useEffect(() => {
    let active = true;
    mollabApi
      .getMdEngineStatus()
      .then((s) => {
        if (active) setEngineStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeTarget = useMemo(
    () => targets.find((t) => t.pdb_id === selectedPdb),
    [targets, selectedPdb]
  );

  // Reset mutation choice if target switches and doesn't contain it
  useEffect(() => {
    if (!mutation) return;
    const valid = activeTarget?.resistance_sites?.some((s) => s.mutation === mutation);
    if (!valid) setMutation("");
  }, [activeTarget, mutation]);

  const isComparePair = Boolean(baselineRes && res?.mutation);
  const activeDisplayRes = isComparePair && viewTarget === "baseline" ? baselineRes! : res;

  // Playback timer loop
  useEffect(() => {
    const total = activeDisplayRes?.trajectory_molblocks?.length ?? 0;
    if (!playing || total <= 1) return;
    const intervalMs = speedMult === 2 ? 70 : speedMult === 0.5 ? 240 : 130;
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % total);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speedMult, activeDisplayRes]);

  const handleRunMd = async (usePoseOverride?: boolean) => {
    if (!activeSmiles.trim()) {
      setErr("Enter or select an active molecule before running OpenMM stability.");
      return;
    }
    setLoading(true);
    setComparePhase(null);
    setErr(null);
    try {
      const data = await mollabApi.runPoseStabilityMd({
        smiles: activeSmiles.trim(),
        pdb_id: selectedPdb || "6J63",
        ligand_molblock: usePoseOverride !== false ? dockedPoseMolblock : null,
        ligand_name: activeName || activeSmiles.trim(),
        mutation: mutation.trim() || null,
        duration_ps: durationPs,
        temperature_k: 300,
        n_frames: durationPs >= 100 ? 48 : 36,
      });
      if (!mutation.trim()) {
        onChangeBaselineRes?.(null);
      }
      setViewTarget("primary");
      onChangeRes(data);
      setFrameIdx(0);
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "OpenMM pose-stability simulation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleCompareWtVsMutant = async () => {
    if (!activeSmiles.trim()) {
      setErr("Enter or select an active molecule before running OpenMM comparison.");
      return;
    }
    if (!mutation.trim()) {
      setErr("Select a TSR mutation first to compare Wild-Type vs. Mutant.");
      return;
    }
    setLoading(true);
    setErr(null);
    const nFrames = durationPs >= 100 ? 48 : 36;
    const basePayload = {
      smiles: activeSmiles.trim(),
      pdb_id: selectedPdb || "6J63",
      ligand_molblock: dockedPoseMolblock,
      ligand_name: activeName || activeSmiles.trim(),
      duration_ps: durationPs,
      temperature_k: 300,
      n_frames: nFrames,
    };
    try {
      setComparePhase("1/2 Wild-Type...");
      const wtData = await mollabApi.runPoseStabilityMd({
        ...basePayload,
        mutation: null,
      });
      setComparePhase(`2/2 ${mutation.trim()}...`);
      const mutData = await mollabApi.runPoseStabilityMd({
        ...basePayload,
        mutation: mutation.trim(),
      });
      onChangeBaselineRes?.(wtData);
      onChangeRes(mutData);
      setViewTarget("primary");
      setFrameIdx(0);
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "WT vs. Mutant OpenMM comparison failed.");
    } finally {
      setComparePhase(null);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoRunSignal > 0 && autoRunSignal !== lastAutoSigRef.current) {
      lastAutoSigRef.current = autoRunSignal;
      void handleRunMd(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunSignal]);

  const totalFrames = activeDisplayRes?.trajectory_molblocks?.length ?? 0;
  const clampedFrame = Math.max(0, Math.min(Math.max(0, totalFrames - 1), frameIdx));
  const activeMetric = activeDisplayRes?.frames?.[clampedFrame] ?? null;

  const chartData = useMemo(() => {
    if (!res) return [];
    return res.frames.map((f, idx) => ({
      ...f,
      wt_rmsd_a:
        isComparePair && baselineRes?.frames?.[idx]
          ? baselineRes.frames[idx].ligand_rmsd_a
          : undefined,
    }));
  }, [res, baselineRes, isComparePair]);

  return (
    <div className="space-y-4 text-xs">
      {/* Control Header */}
      <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
                <Activity className="w-4 h-4 text-emerald-300" />
                Live GPU Pose-Stability Movies (OpenMM MD)
              </span>
              {engineStatus?.available ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold">
                  <Cpu className="w-3 h-3" />
                  OpenMM {engineStatus.openmm_version} · {engineStatus.active_platform}
                  {engineStatus.device_name ? ` (${engineStatus.device_name})` : ""}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[10px]">
                  {engineStatus ? engineStatus.note : "Probing OpenMM GPU..."}
                </span>
              )}
              {dockedPoseLabel && (
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-semibold">
                  Seeded from {dockedPoseLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed max-w-4xl">
              Turns a frozen docking snapshot into a real thermal physics movie inside a flexible pocket shell — showing whether contacts hold under 300 K motion or get kicked out by a Target-Site Resistance mutation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mutation.trim() && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleCompareWtVsMutant()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-100 font-bold text-xs transition disabled:opacity-50"
              >
                <GitCompare className="w-3.5 h-3.5" />
                {comparePhase ? comparePhase : "Compare WT vs. Mutant"}
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRunMd(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading && !comparePhase
                ? `Simulating (${formatElapsed(elapsed)})...`
                : comparePhase
                ? `Running (${formatElapsed(elapsed)})`
                : "Run Pose-Stability MD"}
            </button>
          </div>
        </div>

        {/* Simulation Controls Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-800/80 items-center">
          <div className="md:col-span-5">
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Target Protein Pocket
            </label>
            <select
              value={selectedPdb}
              onChange={(e) => onChangePdb(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 text-[11.5px]"
            >
              {targets.map((t) => (
                <option key={t.pdb_id} value={t.pdb_id}>
                  {t.pdb_id} — {t.name}
                  {t.moa_code ? ` (${t.moa_code})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Receptor State (WT vs. TSR Mutant)
            </label>
            <select
              value={mutation}
              onChange={(e) => setMutation(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 text-[11.5px]"
            >
              <option value="">Wild-Type Pocket ({selectedPdb})</option>
              {(activeTarget?.resistance_sites ?? []).map((site) => (
                <option key={site.residue} value={site.mutation}>
                  TSR Mutant: {site.mutation} ({site.risk} risk)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Trajectory Duration (300 K)
            </label>
            <div className="inline-flex items-center w-full rounded-lg bg-slate-950 border border-slate-800 p-0.5">
              {[25, 50, 100, 200].map((ps) => (
                <button
                  key={ps}
                  type="button"
                  onClick={() => setDurationPs(ps)}
                  className={`flex-1 py-1 rounded-md text-[10.5px] font-semibold transition ${
                    durationPs === ps
                      ? "bg-cyan-500/20 border border-cyan-500/45 text-cyan-100"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {ps} ps
                </button>
              ))}
            </div>
          </div>
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
            {err}
          </div>
        )}
      </div>

      {/* Dual Audience Explanation */}
      <div
        className={`grid gap-3 ${
          audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {(audience === "dual" || audience === "plain") && (
          <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              In Plain English · Why Wobble Matters
            </div>
            <p className="text-[11.5px] text-slate-200 leading-relaxed">
              {res
                ? res.plain_summary
                : "Docking freezes the molecule like a photograph. This heat test jiggles every atom at room temperature to see if the key stays locked inside the pocket (< 1.6 Å wobble) or shakes loose."}
            </p>
          </div>
        )}
        {(audience === "dual" || audience === "chemist") && (
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-cyan-300">
              Chemist Physics · OpenMM Pocket-Shell MD
            </div>
            <p className="text-[11px] font-mono text-slate-200 leading-relaxed">
              {res
                ? res.chemist_summary
                : "2 fs LangevinMiddle dynamics (MMFF94s ligand charges + harmonic bond/angle/planar dihedrals + soft-capped LJ, screened electrostatics & metal chelation) inside a 10 Å tethered receptor pocket shell."}
            </p>
          </div>
        )}
      </div>

      {/* Results & Interactive 3D Trajectory Movie */}
      {res && activeDisplayRes ? (
        <div className="space-y-4">
          {/* WT vs Mutant Delta Banner */}
          {isComparePair && baselineRes && (
            <div className="bg-cyan-950/20 border border-cyan-500/35 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                <GitCompare className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="font-bold text-cyan-100">WT vs. {res.mutation} Comparison:</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-mono text-[10.5px]">
                  WT {baselineRes.mean_rmsd_a.toFixed(2)} Å ({baselineRes.stability_score.toFixed(0)}/100)
                </span>
                <span className="text-slate-500">vs.</span>
                <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-200 font-mono text-[10.5px]">
                  {res.mutation} {res.mean_rmsd_a.toFixed(2)} Å ({res.stability_score.toFixed(0)}/100)
                </span>
                <span className="font-mono text-[10.5px] text-slate-200">
                  Δ RMSD:{" "}
                  <strong
                    className={
                      res.mean_rmsd_a - baselineRes.mean_rmsd_a > 0.3
                        ? "text-rose-300"
                        : "text-emerald-300"
                    }
                  >
                    {res.mean_rmsd_a - baselineRes.mean_rmsd_a >= 0 ? "+" : ""}
                    {(res.mean_rmsd_a - baselineRes.mean_rmsd_a).toFixed(2)} Å
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setViewTarget("primary")}
                    className={`px-2 py-0.5 rounded font-semibold transition ${
                      viewTarget === "primary"
                        ? "bg-rose-500/20 text-rose-200 border border-rose-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    3D: {res.mutation}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewTarget("baseline")}
                    className={`px-2 py-0.5 rounded font-semibold transition ${
                      viewTarget === "baseline"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    3D: Wild-Type
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeBaselineRes?.(null);
                    setViewTarget("primary");
                  }}
                  className="text-[10.5px] text-slate-400 hover:text-slate-200 underline-offset-2 hover:underline"
                >
                  Clear Compare
                </button>
              </div>
            </div>
          )}

          {/* Verdict + KPI Summary Bar */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                  VERDICT_BADGE[activeDisplayRes.verdict] ?? VERDICT_BADGE.Breathing
                }`}
              >
                {activeDisplayRes.verdict}
              </span>
              <div>
                <div className="text-sm font-bold text-slate-100">
                  {activeDisplayRes.ligand_name} in {activeDisplayRes.pdb_id}
                  {activeDisplayRes.mutation ? ` (${activeDisplayRes.mutation})` : " (Wild-Type)"}
                </div>
                <div className="text-[10.5px] text-slate-400">
                  {activeDisplayRes.platform} · {activeDisplayRes.pocket_atom_count} pocket atoms ·{" "}
                  {activeDisplayRes.n_frames} frames ({(activeDisplayRes.runtime_ms / 1000).toFixed(1)} s)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-center">
                <div className="text-[9.5px] uppercase text-slate-400">Stability</div>
                <div className="text-xs font-bold font-mono text-emerald-300">
                  {activeDisplayRes.stability_score.toFixed(0)}/100
                </div>
              </div>
              <div
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-center"
                title="Initial relaxation distance from docked pose during 6 ps warm-up before production movie"
              >
                <div className="text-[9.5px] uppercase text-slate-400">Settle Shift</div>
                <div className="text-xs font-bold font-mono text-amber-200">
                  {(activeDisplayRes.settle_shift_a ?? 0).toFixed(2)} Å
                </div>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-center">
                <div className="text-[9.5px] uppercase text-slate-400">Post-Eq RMSD</div>
                <div className="text-xs font-bold font-mono text-cyan-200">
                  {activeDisplayRes.mean_rmsd_a.toFixed(2)} Å
                  {activeDisplayRes.thermal_fluctuation_a != null
                    ? ` (±${activeDisplayRes.thermal_fluctuation_a.toFixed(2)})`
                    : ""}
                </div>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-center">
                <div className="text-[9.5px] uppercase text-slate-400">Max / Final</div>
                <div className="text-xs font-bold font-mono text-slate-200">
                  {activeDisplayRes.max_rmsd_a.toFixed(2)} / {activeDisplayRes.final_rmsd_a.toFixed(2)} Å
                </div>
              </div>
              <SaveToNotebookButton
                entryKey={`md:${activeDisplayRes.pdb_id}:${activeDisplayRes.mutation || "WT"}:${activeDisplayRes.canonical_smiles}:${activeDisplayRes.duration_ps}`}
                label="Save Movie Note"
                savedLabel="Saved Note"
                buildPayload={() => ({
                  title: `${activeDisplayRes.ligand_name} ${activeDisplayRes.duration_ps} ps OpenMM MD in ${activeDisplayRes.pdb_id}${
                    activeDisplayRes.mutation ? ` (${activeDisplayRes.mutation})` : " (WT)"
                  } — ${activeDisplayRes.verdict}`,
                  category: "lab_note",
                  status: activeDisplayRes.stability_score >= 70 ? "validated" : "active_hypothesis",
                  active_smiles: activeDisplayRes.canonical_smiles,
                  active_name: activeDisplayRes.ligand_name,
                  tags: ["openmm-md", activeDisplayRes.pdb_id, activeDisplayRes.mutation || "wild-type", activeDisplayRes.verdict.toLowerCase()],
                  molecules: [
                    {
                      smiles: activeDisplayRes.canonical_smiles,
                      name: activeDisplayRes.ligand_name,
                      role: "Lead",
                    },
                  ],
                  metrics: [
                    { label: "MD Verdict", value: `${activeDisplayRes.verdict} (${activeDisplayRes.stability_score}/100)`, tone: activeDisplayRes.stability_score >= 70 ? "emerald" : "amber" },
                    { label: "Post-Eq RMSD", value: `${activeDisplayRes.mean_rmsd_a} Å (settle ${activeDisplayRes.settle_shift_a ?? 0} Å)`, tone: activeDisplayRes.mean_rmsd_a <= 1.6 ? "emerald" : "amber" },
                    { label: "Engine", value: `${activeDisplayRes.platform} · ${activeDisplayRes.duration_ps} ps`, tone: "cyan" },
                  ],
                  content: `## OpenMM Pose-Stability MD — ${activeDisplayRes.target_name} (${activeDisplayRes.pdb_id}${activeDisplayRes.mutation ? ` · ${activeDisplayRes.mutation}` : ""})\n\n- **Verdict:** ${activeDisplayRes.verdict} (**${activeDisplayRes.stability_score}/100**)\n- **Settle Shift:** ${activeDisplayRes.settle_shift_a ?? 0} Å | **Post-Eq RMSD:** Mean ${activeDisplayRes.mean_rmsd_a} Å (±${activeDisplayRes.thermal_fluctuation_a ?? 0} Å), Max ${activeDisplayRes.max_rmsd_a} Å, Final ${activeDisplayRes.final_rmsd_a} Å\n- **Top Persistent Contacts:** ${activeDisplayRes.contact_occupancy.slice(0, 5).map((c) => `${c.residue} (${c.occupancy_pct}% ${c.contact_type}, ${c.mean_distance_a} Å)`).join(", ") || "None"}\n\n${activeDisplayRes.plain_summary}\n\n\`${activeDisplayRes.chemist_summary}\``,
                })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Live 3D Trajectory Movie Player */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono text-[10.5px] font-bold text-emerald-200 tabular-nums">
                    Frame {clampedFrame + 1}/{totalFrames} · t = {activeMetric?.time_ps.toFixed(1) ?? "0.0"} ps
                  </span>
                  <span className="text-[11px] font-mono text-cyan-200 tabular-nums">
                    RMSD {activeMetric?.ligand_rmsd_a.toFixed(2) ?? "0.00"} Å
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: "Cartoon", state: showCartoon, set: setShowCartoon },
                    { label: "Pocket Sticks", state: showPocketSticks, set: setShowPocketSticks },
                  ].map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => t.set((v) => !v)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        t.state
                          ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                          : "bg-slate-900 border-slate-700 text-slate-400"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowGhost((v) => !v)}
                    title="Show initial t=0 starting pose in translucent amber"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${
                      showGhost
                        ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    <Ghost className="w-3 h-3" />
                    t=0 Ghost
                  </button>
                </div>
              </div>

              <Viewer3D
                receptorPdb={activeDisplayRes.receptor_snapshot_pdb}
                trajectoryFrames={activeDisplayRes.trajectory_molblocks}
                activeFrameIndex={clampedFrame}
                initialPoseGhostMolblock={showGhost ? activeDisplayRes.initial_pose_molblock : null}
                height={430}
                cameraFocus="pocket"
                showCartoon={showCartoon}
                showSurface={false}
                showPocketSticks={showPocketSticks}
                showHbonds={false}
              />

              {/* Media Transport Bar */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setFrameIdx(0);
                      }}
                      title="Jump to t = 0"
                      className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setFrameIdx((prev) => Math.max(0, prev - 1));
                      }}
                      title="Previous frame"
                      className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-[11px] transition ${
                        playing
                          ? "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-200"
                          : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                      }`}
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {playing ? "Pause Movie" : "Play Movie"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setFrameIdx((prev) => Math.min(Math.max(0, totalFrames - 1), prev + 1));
                      }}
                      title="Next frame"
                      className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="inline-flex items-center rounded bg-slate-900 border border-slate-800 p-0.5 text-[10px]">
                    {([0.5, 1, 2] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSpeedMult(sp)}
                        className={`px-2 py-0.5 rounded font-mono font-semibold ${
                          speedMult === sp
                            ? "bg-cyan-500/20 text-cyan-200"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, totalFrames - 1)}
                  value={clampedFrame}
                  onChange={(e) => {
                    setPlaying(false);
                    setFrameIdx(Number(e.target.value));
                  }}
                  aria-label="Trajectory frame scrubber"
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>

            {/* Right: Live RMSD Curve + Contact Occupancy */}
            <div className="lg:col-span-5 space-y-3">
              {/* RMSD Plot */}
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    Ligand Heavy-Atom RMSD vs. Time
                  </span>
                  <div className="flex items-center gap-2.5 text-[10px]">
                    {isComparePair && (
                      <>
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
                          WT
                        </span>
                        <span className="inline-flex items-center gap-1 text-rose-300">
                          <span className="w-2.5 h-0.5 bg-rose-400 inline-block" />
                          {res.mutation}
                        </span>
                      </>
                    )}
                    <span className="text-slate-400">Click chart to jump frame</span>
                  </div>
                </div>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 8, right: 10, left: -16, bottom: 0 }}
                      onClick={(state) => {
                        const idx = (state as { activeTooltipIndex?: number })?.activeTooltipIndex;
                        if (typeof idx === "number" && idx >= 0 && idx < chartData.length) {
                          setPlaying(false);
                          setFrameIdx(idx);
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="mdRmsdGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={isComparePair ? "#f43f5e" : "#10b981"} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={isComparePair ? "#f43f5e" : "#10b981"} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="time_ps"
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        tickFormatter={(v) => `${v}p`}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        domain={[0, (max: number) => Math.max(3.0, Math.ceil((max + 0.5) * 2) / 2)]}
                        tickFormatter={(v) => `${v}Å`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#090f1d",
                          border: "1px solid #334155",
                          borderRadius: "8px",
                          fontSize: "11px",
                        }}
                        formatter={(value: unknown, name: unknown) => [
                          `${Number(value).toFixed(2)} Å`,
                          name === "wt_rmsd_a" ? "Wild-Type RMSD" : isComparePair ? `${res.mutation} RMSD` : "RMSD",
                        ]}
                        labelFormatter={(lbl) => `t = ${lbl} ps`}
                      />
                      <ReferenceLine
                        y={2.0}
                        stroke="#f59e0b"
                        strokeDasharray="4 4"
                        strokeOpacity={0.7}
                      />
                      {activeMetric && (
                        <ReferenceLine
                          x={activeMetric.time_ps}
                          stroke="#22d3ee"
                          strokeWidth={2}
                        />
                      )}
                      {isComparePair && (
                        <Area
                          type="monotone"
                          dataKey="wt_rmsd_a"
                          stroke="#10b981"
                          strokeWidth={2}
                          strokeDasharray="5 3"
                          fill="none"
                          isAnimationActive={false}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="ligand_rmsd_a"
                        stroke={isComparePair ? "#f43f5e" : "#10b981"}
                        strokeWidth={2}
                        fill="url(#mdRmsdGrad)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                {activeMetric && (
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[10.5px]">
                    <div className="rounded bg-slate-950/70 border border-slate-800 px-2 py-1">
                      <span className="text-slate-400">Contacts:</span>{" "}
                      <strong className="text-slate-100">{activeMetric.active_contacts}</strong>
                    </div>
                    <div className="rounded bg-slate-950/70 border border-slate-800 px-2 py-1">
                      <span className="text-slate-400">Metal:</span>{" "}
                      <strong className="text-amber-200">
                        {activeMetric.min_metal_dist_a != null
                          ? `${activeMetric.min_metal_dist_a.toFixed(2)} Å`
                          : "—"}
                      </strong>
                    </div>
                    <div className="rounded bg-slate-950/70 border border-slate-800 px-2 py-1 truncate">
                      <span className="text-slate-400">E_pot:</span>{" "}
                      <strong className="text-cyan-200">
                        {activeMetric.potential_kcal_mol.toFixed(0)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Pocket Contact Occupancy */}
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    Persistent Pocket Contacts (% of Trajectory)
                  </span>
                </div>
                {activeDisplayRes.contact_occupancy.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-2">
                    No sustained pocket contacts &lt; 4.1 Å remained across the trajectory.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {activeDisplayRes.contact_occupancy.map((occ) => {
                      const style = CONTACT_COLORS[occ.contact_type] ?? CONTACT_COLORS.Hydrophobic;
                      return (
                        <div key={occ.residue} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-100">
                                {occ.residue}
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded border text-[9.5px] font-semibold ${style.pill}`}
                              >
                                {occ.contact_type}
                              </span>
                              {occ.is_tsr_site && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[9.5px] font-semibold">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  TSR
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-slate-300 tabular-nums">
                              {occ.occupancy_pct.toFixed(0)}% · {occ.mean_distance_a.toFixed(2)} Å
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${style.bar}`}
                              style={{ width: `${Math.min(100, occ.occupancy_pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ProLIF-Style Residue × Frame Interaction Barcode */}
                {activeDisplayRes.contact_occupancy.some((o) => o.frame_hits && o.frame_hits.length > 0) && (
                  <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-semibold text-slate-200">
                        ProLIF-Style Contact Barcode (Click any cell to scrub frame)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-mono">
                        {[
                          { c: "bg-amber-400", l: "M Metal" },
                          { c: "bg-fuchsia-400", l: "S Salt" },
                          { c: "bg-cyan-400", l: "H H-Bond" },
                          { c: "bg-emerald-400", l: "P Pi" },
                          { c: "bg-orange-400", l: "X Hal" },
                          { c: "bg-slate-400", l: "C Hyd" },
                        ].map((k) => (
                          <span key={k.l} className="inline-flex items-center gap-1 text-slate-400">
                            <span className={`w-2 h-2 rounded-sm ${k.c}`} />
                            {k.l}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1 overflow-x-auto pb-1">
                      {activeDisplayRes.contact_occupancy.slice(0, 10).map((occ) => {
                        const hits = occ.frame_hits || [];
                        if (!hits.length) return null;
                        return (
                          <div key={`bc-${occ.residue}`} className="flex items-center gap-2 min-w-[340px]">
                            <span className="w-20 font-mono text-[10px] text-slate-300 truncate shrink-0">
                              {occ.residue}
                            </span>
                            <div className="flex-1 flex gap-px h-3">
                              {hits.map((code, fIdx) => {
                                const cls =
                                  code === "M"
                                    ? "bg-amber-400"
                                    : code === "S"
                                    ? "bg-fuchsia-400"
                                    : code === "H"
                                    ? "bg-cyan-400"
                                    : code === "P"
                                    ? "bg-emerald-400"
                                    : code === "X"
                                    ? "bg-orange-400"
                                    : code === "C"
                                    ? "bg-slate-400/80"
                                    : "bg-slate-900";
                                return (
                                  <button
                                    key={fIdx}
                                    type="button"
                                    title={`${occ.residue} · Frame ${fIdx + 1}: ${code || "none"}`}
                                    onClick={() => {
                                      setPlaying(false);
                                      setFrameIdx(fIdx);
                                    }}
                                    className={`flex-1 h-full rounded-[1px] ${cls} ${
                                      fIdx === clampedFrame ? "ring-1 ring-white z-10" : "hover:opacity-80"
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#0d1424] border border-dashed border-slate-800 rounded-xl p-10 text-center space-y-2.5">
          <Box className="w-8 h-8 text-emerald-400/80 mx-auto" />
          <div className="text-sm font-semibold text-slate-100">
            Ready for GPU Pose-Stability Simulation
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
            Pick any target pocket (and optionally test a TSR resistance mutation), then click{" "}
            <strong className="text-emerald-300">Run Pose-Stability MD</strong> to animate real 3D thermal motion inside the pocket and measure H-bond / metal occupancy.
          </p>
        </div>
      )}
    </div>
  );
};
