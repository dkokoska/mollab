import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RefreshCw, RotateCw, Square } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { Viewer3D } from "../../components/Viewer3D";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type { RotatableBondItem, TorsionScanResponse } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  baseSvg: string;
  rotatableBonds: RotatableBondItem[];
  audience: "dual" | "plain" | "chemist";
}

export const TorsionTab: React.FC<Props> = ({
  activeSmiles,
  baseSvg,
  rotatableBonds,
  audience,
}) => {
  const [selectedBondId, setSelectedBondId] = useState<string>("");
  const [bondSvg, setBondSvg] = useState<string>(baseSvg);
  const [refineXtb, setRefineXtb] = useState<boolean>(false);
  const [scan, setScan] = useState<TorsionScanResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const [frameIdx, setFrameIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsedSeconds(loading);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setScan(null);
    setLoading(false);
    setErr(null);
    setPlaying(false);
    setFrameIdx(0);
    setBondSvg(baseSvg);
    if (rotatableBonds.length > 0) {
      setSelectedBondId(rotatableBonds[0].bond_id);
    } else {
      setSelectedBondId("");
    }
  }, [activeSmiles, baseSvg, rotatableBonds]);

  const activeBond = useMemo(
    () => rotatableBonds.find((b) => b.bond_id === selectedBondId) ?? rotatableBonds[0] ?? null,
    [rotatableBonds, selectedBondId]
  );

  // Highlight selected rotatable bond atoms in 2D canvas
  useEffect(() => {
    if (!activeBond || !activeSmiles) {
      setBondSvg(baseSvg);
      return;
    }
    let active = true;
    mollabApi
      .getSpectraHighlightSvg(activeSmiles, activeBond.highlight_atoms, "amber")
      .then((res) => {
        if (active) setBondSvg(res.svg);
      })
      .catch(() => {
        if (active) setBondSvg(baseSvg);
      });
    return () => {
      active = false;
    };
  }, [activeBond, activeSmiles, baseSvg]);

  // Play animation timer
  useEffect(() => {
    if (!playing || !scan || scan.points.length === 0) return;
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % scan.points.length);
    }, 150);
    return () => window.clearInterval(id);
  }, [playing, scan]);

  const handleRunScan = async (force = false) => {
    if (!activeBond) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setErr(null);
    setPlaying(false);
    try {
      const res = await mollabApi.runTorsionScan(
        {
          smiles: activeSmiles,
          dihedral_atoms: activeBond.dihedral_atoms,
          refine_xtb: refineXtb,
          force,
        },
        ctrl.signal
      );
      setScan(res);
      const minI = res.points.findIndex((p) => p.angle_deg === res.min_angle_deg);
      setFrameIdx(minI >= 0 ? minI : 0);
    } catch (e) {
      if (ctrl.signal.aborted) {
        setErr("Torsion scan cancelled.");
      } else {
        setErr(e instanceof Error ? e.message : "Torsion scan failed.");
      }
    } finally {
      if (abortRef.current === ctrl) {
        setLoading(false);
        abortRef.current = null;
      }
    }
  };

  const trajectoryFrames = useMemo(
    () => (scan ? scan.points.map((p) => p.molblock) : null),
    [scan]
  );

  const curPoint = scan?.points[frameIdx] ?? null;

  if (rotatableBonds.length === 0) {
    return (
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-2">
        <RotateCw className="w-8 h-8 text-slate-500 mx-auto" />
        <div className="text-sm font-bold text-slate-100">Rigid Molecule — No Rotatable Single Bonds</div>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          This structure has no unrestricted acyclic single bonds to twist cleanly. Switch to <strong>Butane</strong>, <strong>2,2&apos;-Dichlorobiphenyl</strong>, or <strong>(S)-Ibuprofen</strong> to explore 0°–360° conformational energy barriers!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Bond Selector + Scan Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-8 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-xs text-slate-100">
              1 · Pick a Rotatable Bond ({rotatableBonds.length} available)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={refineXtb}
                onChange={(e) => setRefineXtb(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-400"
              />
              <span>GFN2-xTB Energy Refinement (~4–10s)</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {rotatableBonds.map((b) => {
              const active = b.bond_id === activeBond?.bond_id;
              return (
                <button
                  key={b.bond_id}
                  type="button"
                  onClick={() => {
                    setSelectedBondId(b.bond_id);
                    setScan(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-amber-500/20 border-amber-400 text-amber-100 font-bold"
                      : "bg-slate-900/75 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {loading ? (
              <>
                <span className="text-[11px] font-mono text-amber-300">
                  Scanning 24 angles ({formatElapsed(elapsed)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    abortRef.current = null;
                    setLoading(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold text-[11px]"
                >
                  <Square className="w-3 h-3" /> Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleRunScan(Boolean(scan))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-200 font-bold text-xs whitespace-nowrap shrink-0"
              >
                {scan ? <RefreshCw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{scan ? "Re-run 0–360° Scan" : "Run 0–360° Torsion Scan"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-4">
          <SafeSvg
            className="mol-svg-dark rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center p-1 [&>svg]:w-full [&>svg]:max-h-[160px]"
            svg={bondSvg}
          />
        </div>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
          {err}
        </div>
      )}

      {scan && trajectoryFrames && curPoint && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* PES Chart & Dual Summary */}
          <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-xs text-slate-100">
                  Potential Energy Surface (PES) — {scan.bond_label}
                </div>
                <div className="text-[11px] text-slate-400">{scan.engine_label}</div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                  scan.barrier_kcal_mol >= 18
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : scan.barrier_kcal_mol >= 5
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                }`}
              >
                Barrier: {scan.barrier_kcal_mol} kcal/mol · {scan.barrier_class}
              </span>
            </div>

            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={scan.points}
                  margin={{ top: 10, right: 16, left: 0, bottom: 18 }}
                  onClick={(state) => {
                    if (state && typeof state.activeTooltipIndex === "number") {
                      setFrameIdx(state.activeTooltipIndex);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="angle_deg"
                    stroke="#94a3b8"
                    tick={{ fontSize: 10 }}
                    label={{ value: "Dihedral Angle (°)", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94a3b8"
                    tick={{ fontSize: 10 }}
                    label={{ value: "ΔE (kcal/mol)", angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 11 }}
                  />
                  <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                  <Area
                    type="monotone"
                    dataKey="rel_energy_kcal"
                    name="Relative Energy (kcal/mol)"
                    stroke="#f59e0b"
                    fill="#f59e0b"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                  <ReferenceDot
                    x={curPoint.angle_deg}
                    y={curPoint.rel_energy_kcal}
                    r={6}
                    fill="#22d3ee"
                    stroke="#0b1426"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-3 space-y-1">
              {audience !== "chemist" && (
                <p className="text-[11px] text-slate-200 leading-relaxed">
                  <strong className="text-emerald-300">Plain English: </strong>
                  {scan.plain_summary}
                </p>
              )}
              {audience !== "plain" && (
                <p className="text-[10.5px] font-mono text-slate-300 leading-relaxed">
                  <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
                  {scan.chemist_summary}
                </p>
              )}
            </div>
          </div>

          {/* 3D Interactive Conformer Slider */}
          <div className="xl:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs font-bold text-cyan-300">
                Angle: {curPoint.angle_deg}° · ΔE: +{curPoint.rel_energy_kcal} kcal/mol
              </div>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0"
              >
                {playing ? <Pause className="w-3 h-3 text-amber-300" /> : <Play className="w-3 h-3 text-emerald-300" />}
                <span>{playing ? "Pause" : "Spin 360°"}</span>
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={scan.points.length - 1}
              step={1}
              value={frameIdx}
              onChange={(e) => {
                setPlaying(false);
                setFrameIdx(Number(e.target.value));
              }}
              className="w-full accent-amber-400"
            />

            <Viewer3D
              height={320}
              trajectoryFrames={trajectoryFrames}
              activeFrameIndex={frameIdx}
            />

            <div className="flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Global Min: {scan.min_angle_deg}°</span>
              <span>Highest Clash: {scan.max_angle_deg}°</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
