import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, RefreshCw, Sparkles, Square } from "lucide-react";
import { mollabApi } from "../../api";
import { Viewer3D } from "../../components/Viewer3D";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type { QuantumOrbitalsResponse } from "../../types";

interface Props {
  activeSmiles: string;
  audience: "dual" | "plain" | "chemist";
  orbitals: QuantumOrbitalsResponse | null;
  onOrbitalsLoaded: (res: QuantumOrbitalsResponse | null) => void;
}

export const OrbitalsTab: React.FC<Props> = ({
  activeSmiles,
  audience,
  orbitals,
  onOrbitalsLoaded,
}) => {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("HOMO");
  const [isoval, setIsoval] = useState<number>(0.035);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsedSeconds(loading);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setErr(null);
    const clean = activeSmiles.trim();
    if (!clean) return;
    let active = true;
    mollabApi
      .getCachedQuantumOrbitals(clean)
      .then((res) => {
        if (!active) return;
        if (res.cached && res.result) {
          onOrbitalsLoaded(res.result);
        } else {
          onOrbitalsLoaded(null);
        }
      })
      .catch(() => {
        if (active) onOrbitalsLoaded(null);
      });
    return () => {
      active = false;
    };
  }, [activeSmiles, onOrbitalsLoaded]);

  const handleRun = async (force = false) => {
    const clean = activeSmiles.trim();
    if (!clean) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.runQuantumOrbitals(clean, force, ctrl.signal);
      onOrbitalsLoaded(res);
      setSelectedId("HOMO");
    } catch (e) {
      if (ctrl.signal.aborted) {
        setErr("3D orbital calculation cancelled.");
      } else {
        setErr(e instanceof Error ? e.message : "Failed to compute 3D orbitals.");
      }
    } finally {
      if (abortRef.current === ctrl) {
        setLoading(false);
        abortRef.current = null;
      }
    }
  };

  const selectedOrb = useMemo(() => {
    if (!orbitals?.orbitals?.length) return null;
    return (
      orbitals.orbitals.find((o) => o.id === selectedId) ??
      orbitals.orbitals.find((o) => o.id === "HOMO") ??
      orbitals.orbitals[0]
    );
  }, [orbitals, selectedId]);

  return (
    <div className="space-y-4">
      {/* Control Banner */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-100">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <span>GFN2-xTB 3D Frontier Molecular Orbitals (HOMO / LUMO Phase Lobes)</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Evaluates GFN2-xTB molecular orbital wavefunctions onto a 3D volumetric Gaussian cube grid so you can inspect cyan (+) and rose (-) orbital lobes directly around the molecule.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {loading ? (
            <>
              <span className="text-[11px] font-mono text-cyan-300">
                Evaluating Orbitals ({formatElapsed(elapsed)})
              </span>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  abortRef.current = null;
                  setLoading(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3" /> Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun(Boolean(orbitals))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
            >
              {orbitals ? <RefreshCw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{orbitals ? "Recompute 3D Orbitals" : "Run GFN2-xTB 3D Orbitals"}</span>
            </button>
          )}
        </div>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
          {err}
        </div>
      )}

      {!orbitals && !loading && !err && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-cyan-300 mx-auto" />
          <div className="text-sm font-bold text-slate-100">Ready to Compute 3D Quantum Orbitals</div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <strong>Run GFN2-xTB 3D Orbitals</strong> above (runs in ~1–3s on molecules like <strong>1,3-Butadiene</strong> or <strong>Acetone</strong> and caches in SQLite).
          </p>
        </div>
      )}

      {orbitals && selectedOrb && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: MO Ladder + Controls */}
          <div className="xl:col-span-5 space-y-3">
            {/* Orbital Selector */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-100">Select Frontier Orbital</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono text-[10.5px]">
                  Gap ΔE = {orbitals.gap_ev} eV
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {orbitals.orbitals.map((orb) => {
                  const active = orb.id === selectedOrb.id;
                  const isOcc = orb.occupancy >= 0.5;
                  return (
                    <button
                      key={orb.id}
                      type="button"
                      onClick={() => setSelectedId(orb.id)}
                      className={`text-left rounded-lg border p-2.5 transition space-y-0.5 ${
                        active
                          ? "bg-cyan-500/18 border-cyan-400 text-slate-100"
                          : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-xs">{orb.id}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            isOcc
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {isOcc ? "Filled (2e⁻)" : "Empty (0e⁻)"}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-cyan-300">{orb.energy_ev} eV</div>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>Isosurface Cutoff (ψ):</span>
                  <span className="font-mono text-cyan-300">±{isoval.toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  min={0.015}
                  max={0.08}
                  step={0.005}
                  value={isoval}
                  onChange={(e) => setIsoval(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Larger diffuse cloud</span>
                  <span>Tighter core lobes</span>
                </div>
              </div>

              {/* Dual-Audience Explanation */}
              <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-3 space-y-1.5">
                <div className="font-bold text-xs text-cyan-200">{selectedOrb.label}</div>
                {audience !== "chemist" && (
                  <p className="text-[11px] text-slate-200 leading-relaxed">
                    <strong className="text-emerald-300">Plain English: </strong>
                    {selectedOrb.plain_english}
                  </p>
                )}
                {audience !== "plain" && (
                  <p className="text-[10.5px] font-mono text-slate-300 leading-relaxed">
                    <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
                    {selectedOrb.chemist_detail} (E = {selectedOrb.energy_ev} eV)
                  </p>
                )}
              </div>
            </div>

            {/* MO Energy Ladder */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="font-bold text-xs text-slate-100">Molecular Orbital Energy Ladder</div>
              <div className="space-y-1.5">
                {orbitals.energy_ladder
                  .slice()
                  .reverse()
                  .map((lvl) => {
                    const isActive = lvl.tag === selectedOrb.id;
                    return (
                      <div
                        key={lvl.tag}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                          isActive
                            ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-100"
                            : "bg-slate-900/60 border-slate-800/80 text-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold w-16">{lvl.tag}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded ${
                              lvl.occupied
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-rose-500/15 text-rose-300"
                            }`}
                          >
                            {lvl.occupied ? "↑↓ Filled" : "Empty"}
                          </span>
                        </div>
                        <span className="font-mono text-slate-200">{lvl.energy_ev} eV</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* Right: 3D Volumetric Lobe Viewer */}
          <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-100">
                3D Wavefunction Lobes — {selectedOrb.label}
              </span>
              <div className="flex items-center gap-3 text-[10.5px]">
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> + Phase (+ψ)
                </span>
                <span className="inline-flex items-center gap-1 text-rose-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> − Phase (−ψ)
                </span>
              </div>
            </div>

            <Viewer3D
              height={420}
              ligandMolblock={orbitals.molblock_3d}
              orbitalCube={{
                cubeData: selectedOrb.cube_data,
                isoval,
                posColor: "#38bdf8",
                negColor: "#f43f5e",
              }}
            />

            <div className="text-[10.5px] text-slate-400 flex flex-wrap justify-between gap-2">
              <span>{orbitals.engine_label}</span>
              <span>Drag to rotate · Scroll to zoom · {orbitals.runtime_ms} ms {orbitals.cached ? "(cached)" : ""}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
