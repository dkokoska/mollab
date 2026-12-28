import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlipHorizontal2,
  Orbit,
  Palette,
  Play,
  RefreshCw,
  RotateCw,
  Sparkles,
  Square,
  Waves,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { IS_STANDALONE, mollabApi } from "../api";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { Viewer3D } from "../components/Viewer3D";
import { WatchReadStrip } from "../components/WatchReadStrip";
import { WATCH_READ_BY_TOPIC } from "../watchReadData";
import { useTrackComputeJob } from "../computeTracker";
import { useAudienceMode } from "../useAudienceMode";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  PhysOrgOverviewResponse,
  PhysOrgPresetItem,
  QuantumIrMode,
  QuantumIrResponse,
  QuantumOrbitalsResponse,
} from "../types";
import { ChiralityTab } from "./physorg/ChiralityTab";
import { ChromophoreTab } from "./physorg/ChromophoreTab";
import { OrbitalsTab } from "./physorg/OrbitalsTab";
import { TorsionTab } from "./physorg/TorsionTab";

type PhysOrgTabId = "orbitals" | "vibrations" | "torsion" | "chirality" | "uvvis";
type AudienceMode = "dual" | "plain" | "chemist";

const PHYSORG_AUDIENCE_KEY = "mollab_physorg_audience_v1";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  onChangeActive: (smiles: string, name: string) => void;
}

export const PhysOrgPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  onChangeActive,
}) => {
  const [subTab, setSubTab] = useState<PhysOrgTabId>("orbitals");
  const [audience, setAudience] = useAudienceMode();

  const [presets, setPresets] = useState<PhysOrgPresetItem[]>([]);
  const [overview, setOverview] = useState<PhysOrgOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastFetchedRef = useRef<string>("");
  const lastFailedRef = useRef<string>("");

  // Lifted orbitals cache for badge + Notebook capture
  const [orbitals, setOrbitals] = useState<QuantumOrbitalsResponse | null>(null);

  // 3D IR Vibrations state (shares SQLite cache with Analytical & Spectra)
  const [qir, setQir] = useState<QuantumIrResponse | null>(null);
  const [qirLoading, setQirLoading] = useState(false);
  const [qirErr, setQirErr] = useState<string | null>(null);
  const [selectedQModeIdx, setSelectedQModeIdx] = useState<number>(0);
  const [vibAmplitude, setVibAmplitude] = useState<number>(0.45);
  const qirAbortRef = useRef<AbortController | null>(null);
  const qirElapsed = useElapsedSeconds(qirLoading);
  useTrackComputeJob(qirLoading, "physorg-qir", "GFN2-xTB 3D IR", "#/mollab/physorg");

  useEffect(() => {
    mollabApi
      .getPhysOrgPresets()
      .then((res) => setPresets(res.presets || []))
      .catch(() => {});
  }, []);

  const fetchOverview = useCallback(async (smi: string, nm: string) => {
    const clean = smi.trim();
    if (!clean) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.getPhysOrgOverview(clean, nm);
      setOverview(res);
      lastFetchedRef.current = `${clean}::${nm}`;
      lastFailedRef.current = "";
    } catch (e) {
      lastFailedRef.current = `${clean}::${nm}`;
      setErr(e instanceof Error ? e.message : "Failed to compute physical organic overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const key = `${activeSmiles.trim()}::${activeName.trim()}`;
    if (!activeSmiles.trim()) return;
    if (lastFetchedRef.current === key || lastFailedRef.current === key) return;
    void fetchOverview(activeSmiles, activeName);
  }, [activeSmiles, activeName, fetchOverview]);

  // Auto-restore cached GFN2-xTB Quantum IR when molecule changes
  useEffect(() => {
    qirAbortRef.current?.abort();
    qirAbortRef.current = null;
    setQir(null);
    setQirLoading(false);
    setQirErr(null);
    setSelectedQModeIdx(0);
    const clean = activeSmiles.trim();
    if (!clean) return;
    let active = true;
    mollabApi
      .getCachedQuantumIr(clean)
      .then((res) => {
        if (!active) return;
        if (res.cached && res.result) {
          setQir(res.result);
          const modes = res.result.modes || [];
          if (modes.length > 0) {
            let bestIdx = 0;
            let bestScore = -1;
            modes.forEach((m, i) => {
              const s = m.scaled_cm1 > 1000 ? m.relative_intensity : m.relative_intensity * 0.3;
              if (s > bestScore) {
                bestScore = s;
                bestIdx = i;
              }
            });
            setSelectedQModeIdx(bestIdx);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeSmiles]);

  const handleRunQuantumIr = async (force = false) => {
    const clean = (overview?.canonical_smiles || activeSmiles).trim();
    if (!clean) return;
    qirAbortRef.current?.abort();
    const ctrl = new AbortController();
    qirAbortRef.current = ctrl;
    setQirLoading(true);
    setQirErr(null);
    try {
      const res = await mollabApi.runQuantumIr(clean, force, ctrl.signal);
      setQir(res);
      const modes = res.modes || [];
      if (modes.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        modes.forEach((m, i) => {
          const s = m.scaled_cm1 > 1000 ? m.relative_intensity : m.relative_intensity * 0.3;
          if (s > bestScore) {
            bestScore = s;
            bestIdx = i;
          }
        });
        setSelectedQModeIdx(bestIdx);
      }
    } catch (e) {
      if (ctrl.signal.aborted) {
        setQirErr("3D IR vibrations run cancelled.");
      } else {
        setQirErr(e instanceof Error ? e.message : "Quantum IR vibrations failed.");
      }
    } finally {
      if (qirAbortRef.current === ctrl) {
        setQirLoading(false);
        qirAbortRef.current = null;
      }
    }
  };

  const selectedQMode: QuantumIrMode | null = useMemo(() => {
    if (!qir || !qir.modes.length) return null;
    return qir.modes[Math.max(0, Math.min(qir.modes.length - 1, selectedQModeIdx))] || null;
  }, [qir, selectedQModeIdx]);

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="px-3.5 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-[11px] text-cyan-100/90">
          <strong className="text-cyan-200">Browser Demo:</strong> Explore pre-baked 3D orbitals, conformers, and torsion scans interactively. Live GFN2-xTB quantum jobs for custom SMILES require a self-hosted MolLab server.
        </div>
      )}
      {/* Header + Presets + Audience Toggle + Save to Notebook */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Orbit className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>3D Physical Organic Playground</span>
              {overview && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-mono">
                  {overview.formula}
                </span>
              )}
            </h1>
            {overview ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                <span className="font-mono text-violet-300 font-semibold">
                  {overview.stereochemistry.classification}
                </span>
                <span className="text-slate-600">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-slate-600 inline-block"
                    style={{ backgroundColor: overview.uvvis.perceived_hex }}
                  />
                  <span>
                    UV-Vis {overview.uvvis.lambda_max_nm} nm ({overview.uvvis.perceived_color_name})
                  </span>
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">
                  {overview.rotatable_bonds.length} rotatable bond(s)
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Explore 3D HOMO/LUMO orbitals, animated GFN2-xTB IR vibrations, 0–360° torsion barriers, mirror-image stereochemistry, and UV-Vis color.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
              {(
                [
                  { id: "dual", label: "Dual View" },
                  { id: "plain", label: "Plain English" },
                  { id: "chemist", label: "Chemist Detail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAudience(m.id)}
                  className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {overview && (
              <SaveToNotebookButton
                entryKey={`physorg:${overview.canonical_smiles}`}
                buildPayload={() => ({
                  title: `3D Physical Organic: ${activeName || overview.name} (${overview.formula})`,
                  category: "lab_note",
                  status: "draft",
                  project_id: activeProjectId ? Number(activeProjectId) : undefined,
                  active_smiles: overview.canonical_smiles,
                  active_name: activeName || overview.name,
                  tags: ["physorg", "orbitals", "chirality", "uvvis"],
                  molecules: [
                    {
                      name: activeName || overview.name,
                      smiles: overview.canonical_smiles,
                      canonical_smiles: overview.canonical_smiles,
                      role: "3D Physical Organic Subject",
                    },
                  ],
                  metrics: [
                    { label: "Chirality", value: overview.stereochemistry.classification },
                    { label: "UV-Vis λmax", value: `${overview.uvvis.lambda_max_nm} nm` },
                    { label: "Color", value: overview.uvvis.perceived_color_name },
                    ...(orbitals ? [{ label: "HOMO-LUMO ΔE", value: `${orbitals.gap_ev} eV` }] : []),
                  ],
                  content: [
                    `### 3D Physical Organic Summary for ${activeName || overview.name}`,
                    `- Stereochemistry: ${overview.stereochemistry.chemist_summary}`,
                    `- UV-Vis Chromophore: ${overview.uvvis.chemist_detail}`,
                    ...(orbitals
                      ? [`- Frontier MOs (GFN2-xTB): HOMO ${orbitals.homo_ev} eV | LUMO ${orbitals.lumo_ev} eV | ΔE ${orbitals.gap_ev} eV`]
                      : []),
                  ].join("\n"),
                })}
              />
            )}
          </div>
        </div>

        {/* 10 Physical Organic Presets */}
        {presets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mr-1">
              Physical Organic Examples:
            </span>
            {presets.map((p) => {
              const active = activeName === p.name || overview?.name === p.name;
              return (
                <button
                  key={p.name}
                  type="button"
                  title={p.highlight}
                  onClick={() => onChangeActive(p.smiles, p.name)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200 font-semibold"
                      : "bg-slate-900/75 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  {p.name}
                  <span className="ml-1 text-[9.5px] text-slate-400">({p.tag})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <WatchReadStrip
        title="Watch & Read: 3D Stereochemistry, Orbitals & xTB Companions"
        items={WATCH_READ_BY_TOPIC.physorg}
        defaultOpen={false}
      />

      {/* Unified Tab Bar */}
      <PageTabBar
        ariaLabel="3D physical organic modules"
        activeId={subTab}
        onChange={setSubTab}
        wrap
        compact
        tabs={[
          {
            id: "orbitals",
            label: "3D Orbitals (HOMO/LUMO)",
            icon: <Sparkles className="w-3.5 h-3.5" />,
            badge: orbitals ? `ΔE ${orbitals.gap_ev} eV` : undefined,
            dot: orbitals ? "emerald" : "cyan",
          },
          {
            id: "vibrations",
            label: "3D IR Vibrations",
            icon: <Waves className="w-3.5 h-3.5" />,
            badge: qir ? `${qir.mode_count}` : undefined,
            dot: qir ? "emerald" : null,
          },
          {
            id: "torsion",
            label: "Torsion Scanner (0–360°)",
            icon: <RotateCw className="w-3.5 h-3.5" />,
            badge: overview ? overview.rotatable_bonds.length : undefined,
          },
          {
            id: "chirality",
            label: "Chirality & Mirror Lab",
            icon: <FlipHorizontal2 className="w-3.5 h-3.5" />,
            badge: overview
              ? overview.stereochemistry.chiral_centers.length > 0
                ? `${overview.stereochemistry.chiral_centers.length} CIP`
                : "Achiral"
              : undefined,
          },
          {
            id: "uvvis",
            label: "UV-Vis & Color",
            icon: <Palette className="w-3.5 h-3.5" />,
            badge: overview ? `${overview.uvvis.lambda_max_nm} nm` : undefined,
            dot: overview?.uvvis.is_colored ? "amber" : null,
          },
        ]}
      />

      {err && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => void fetchOverview(activeSmiles, activeName)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 font-semibold whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* ── MODULE 1: 3D HOMO/LUMO ORBITALS ─────────────────────────────────── */}
      {subTab === "orbitals" && (
        <OrbitalsTab
          activeSmiles={overview?.canonical_smiles || activeSmiles}
          audience={audience}
          orbitals={orbitals}
          onOrbitalsLoaded={setOrbitals}
        />
      )}

      {/* ── MODULE 2: 3D ANIMATED IR VIBRATIONS ─────────────────────────────── */}
      {subTab === "vibrations" && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-100">
                <Waves className="w-4 h-4 text-emerald-300" />
                <span>3D Animated Molecular Vibrations (GFN2-xTB --ohess)</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Watch chemical bonds stretch, scissor, and breathe in 3D. Shares cached GFN2-xTB Hessian runs seamlessly with Analytical &amp; Spectra.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {qirLoading ? (
                <>
                  <span className="text-[11px] font-mono text-emerald-300">
                    Computing Hessian ({formatElapsed(qirElapsed)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      qirAbortRef.current?.abort();
                      qirAbortRef.current = null;
                      setQirLoading(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold text-[11px]"
                  >
                    <Square className="w-3 h-3" /> Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRunQuantumIr(Boolean(qir))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
                >
                  {qir ? <RefreshCw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{qir ? "Re-run GFN2-xTB Vibrations" : "Run GFN2-xTB Vibrations"}</span>
                </button>
              )}
            </div>
          </div>

          {qirErr && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
              {qirErr}
            </div>
          )}

          {!qir && !qirLoading && !qirErr && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Waves className="w-8 h-8 text-emerald-300 mx-auto" />
              <div className="text-sm font-bold text-slate-100">Ready to Animate 3D IR Bonds</div>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Click <strong>Run GFN2-xTB Vibrations</strong> above (runs in ~1.5s on <strong>Acetone</strong> or <strong>1,3-Butadiene</strong>).
              </p>
            </div>
          )}

          {qir && selectedQMode && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-xs text-slate-100">
                    Vibrational Normal Modes ({qir.mode_count})
                  </span>
                  <span className="font-mono text-emerald-300">{qir.engine_label}</span>
                </div>
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {qir.modes
                    .slice()
                    .sort((a, b) => b.relative_intensity - a.relative_intensity)
                    .slice(0, 20)
                    .map((m) => {
                      const origIdx = qir.modes.findIndex((x) => x.mode_index === m.mode_index);
                      const isSel = selectedQMode.mode_index === m.mode_index;
                      return (
                        <button
                          key={m.mode_index}
                          type="button"
                          onClick={() => setSelectedQModeIdx(origIdx)}
                          className={`w-full text-left rounded-lg border px-2.5 py-2 transition flex items-center justify-between gap-2 ${
                            isSel
                              ? "bg-emerald-500/18 border-emerald-400 text-slate-100"
                              : "bg-slate-900/65 hover:bg-slate-800 border-slate-800 text-slate-300"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[11px] truncate">{m.label}</div>
                            <div className="text-[10px] text-slate-400">
                              Mode #{m.mode_index} · Inten {m.relative_intensity}%
                            </div>
                          </div>
                          <span className="font-mono font-bold text-emerald-300 shrink-0">
                            {m.scaled_cm1} cm⁻¹
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-bold text-xs text-emerald-200">
                    Mode #{selectedQMode.mode_index}: {selectedQMode.label} ({selectedQMode.scaled_cm1} cm⁻¹)
                  </span>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-300">
                    <span>Amplitude ({vibAmplitude.toFixed(2)} Å):</span>
                    <input
                      type="range"
                      min={0.2}
                      max={0.85}
                      step={0.05}
                      value={vibAmplitude}
                      onChange={(e) => setVibAmplitude(Number(e.target.value))}
                      className="w-24 accent-emerald-400"
                    />
                  </label>
                </div>

                <Viewer3D
                  height={360}
                  vibrationData={{
                    xyz: qir.optimized_xyz,
                    vectors: selectedQMode.vectors,
                    amplitude: vibAmplitude,
                  }}
                />

                <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-3 space-y-1">
                  {audience !== "chemist" && (
                    <p className="text-[11px] text-slate-200">
                      <strong className="text-emerald-300">Plain English: </strong>
                      {selectedQMode.plain_english}
                    </p>
                  )}
                  {audience !== "plain" && (
                    <p className="text-[10.5px] font-mono text-slate-300">
                      <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
                      {selectedQMode.chemist_detail} | Raw {selectedQMode.raw_cm1} cm⁻¹ → Scaled {selectedQMode.scaled_cm1} cm⁻¹ | Inten {selectedQMode.intensity_km_mol} km/mol
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MODULE 3: INTERACTIVE TORSION SCANNER ───────────────────────────── */}
      {subTab === "torsion" && overview && (
        <TorsionTab
          activeSmiles={overview.canonical_smiles}
          baseSvg={overview.svg}
          rotatableBonds={overview.rotatable_bonds}
          audience={audience}
        />
      )}

      {/* ── MODULE 4: CHIRALITY & 3D MIRROR LAB ─────────────────────────────── */}
      {subTab === "chirality" && overview && (
        <ChiralityTab
          activeSmiles={overview.canonical_smiles}
          baseSvg={overview.svg}
          stereochemistry={overview.stereochemistry}
          audience={audience}
        />
      )}

      {/* ── MODULE 5: UV-VIS CHROMOPHORE & COLOR LAB ────────────────────────── */}
      {subTab === "uvvis" && overview && (
        <ChromophoreTab
          activeSmiles={overview.canonical_smiles}
          baseSvg={overview.svg}
          uvvis={overview.uvvis}
          audience={audience}
        />
      )}

      {loading && (subTab === "torsion" || subTab === "chirality" || subTab === "uvvis") && !overview && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-10 text-center text-xs text-cyan-300">
          Computing 3D stereochemistry, dihedrals &amp; chromophore profile...
        </div>
      )}
    </div>
  );
};
