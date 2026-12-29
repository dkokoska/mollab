import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Atom,
  Award,
  Check,
  Copy,
  FileSpreadsheet,
  FlaskConical,
  Play,
  RefreshCw,
  Scale,
  Sparkles,
  Square,
  Target,
  Waves,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageTabBar, SubTabBar } from "../../../core/components/AlphaTabs";
import { IS_STANDALONE, mollabApi } from "../api";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { NmrLabToolsSubPanel } from "./spectra/NmrLabToolsSubPanel";
import { Viewer3D } from "../components/Viewer3D";
import { WatchReadStrip } from "../components/WatchReadStrip";
import { WATCH_READ_BY_TOPIC } from "../watchReadData";
import { useTrackComputeJob } from "../computeTracker";
import { useAudienceMode } from "../useAudienceMode";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AnalyticalBundleResponse,
  DomainProfileId,
  IrBand,
  MsFragmentPeak,
  NmrCarbonSignal,
  NmrProtonSignal,
  QuantumIrMode,
  QuantumIrResponse,
  SampleInstrumentDatasetMeta,
  SpectraPresetItem,
} from "../types";
import { HrmsAndHplcPanel } from "./spectra/HrmsAndHplcPanel";
import { InstrumentTab } from "./spectra/InstrumentTab";
import { MysteryGameTab } from "./spectra/MysteryGameTab";
import { SafeSvg } from "../components/SafeSvg";

export type SpectraTabId = "ir" | "ms" | "nmr" | "lcms" | "instrument" | "mystery";
type AudienceMode = "dual" | "plain" | "chemist";

const SPECTRA_AUDIENCE_KEY = "mollab_spectra_audience_v1";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  requestedSubTab?: { tab: SpectraTabId; seq: number } | null;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenProfiler?: (smiles: string, name: string) => void;
  onOpenBenchCalibration?: () => void;
  onLibraryChanged?: () => void;
}

interface HighlightSelection {
  title: string;
  plain: string;
  chemist: string;
  atoms: number[];
  color: "cyan" | "amber" | "emerald" | "rose";
}

export const SpectraPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "pharma",
  requestedSubTab = null,
  onChangeActive,
  onOpenProfiler,
  onOpenBenchCalibration,
  onLibraryChanged,
}) => {
  const [subTab, setSubTab] = useState<SpectraTabId>(requestedSubTab?.tab ?? "ir");
  useEffect(() => {
    if (requestedSubTab?.tab) setSubTab(requestedSubTab.tab);
  }, [requestedSubTab]);
  const [audience, setAudience] = useAudienceMode();

  const [bundle, setBundle] = useState<AnalyticalBundleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastFetchedRef = useRef<string>("");
  const lastFailedRef = useRef<string>("");

  const [presets, setPresets] = useState<SpectraPresetItem[]>([]);
  const [sampleDatasets, setSampleDatasets] = useState<SampleInstrumentDatasetMeta[]>([]);

  // Highlighted 2D SVG state
  const [highlightSvg, setHighlightSvg] = useState<string>("");
  const [selection, setSelection] = useState<HighlightSelection | null>(null);

  // Quantum IR (Compute-Gated + SQLite Cache Auto-Restore)
  const [qir, setQir] = useState<QuantumIrResponse | null>(null);
  const [qirLoading, setQirLoading] = useState(false);
  const [qirErr, setQirErr] = useState<string | null>(null);
  const [selectedQModeIdx, setSelectedQModeIdx] = useState<number>(0);
  const qirAbortRef = useRef<AbortController | null>(null);
  const qirElapsed = useElapsedSeconds(qirLoading);
  useTrackComputeJob(qirLoading, "spectra-qir", "GFN2-xTB Quantum IR", "#/mollab/spectra");

  // MS sub-state
  const [adductMode, setAdductMode] = useState<"pos" | "neg">("pos");
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  // NMR sub-state
  const [nmrNucleus, setNmrNucleus] = useState<"1h" | "13c">("1h");
  const [nmrSubMode, setNmrSubMode] = useState<"shifts" | "flagger" | "ranker">("shifts");

  useEffect(() => {
    mollabApi
      .getSpectraPresets()
      .then((res) => {
        setPresets(res.presets || []);
        setSampleDatasets(res.sample_datasets || []);
      })
      .catch(() => {});
  }, []);

  const fetchBundle = useCallback(
    async (smi: string, nm: string) => {
      const clean = smi.trim();
      if (!clean) return;
      setLoading(true);
      setErr(null);
      setSelection(null);
      setHighlightSvg("");
      try {
        const res = await mollabApi.analyzeSpectra(clean, nm);
        setBundle(res);
        setHighlightSvg(res.svg);
        lastFetchedRef.current = `${clean}::${nm}`;
        lastFailedRef.current = "";
      } catch (e) {
        lastFailedRef.current = `${clean}::${nm}`;
        setErr(e instanceof Error ? e.message : "Failed to compute spectra.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Instant analysis on active molecule change (guarded against error loops)
  useEffect(() => {
    const key = `${activeSmiles.trim()}::${activeName.trim()}`;
    if (!activeSmiles.trim()) return;
    if (lastFetchedRef.current === key || lastFailedRef.current === key) return;
    void fetchBundle(activeSmiles, activeName);
  }, [activeSmiles, activeName, fetchBundle]);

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
          // Preselect strongest high-frequency mode (like C=O or O-H)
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

  const highlightAtoms = async (sel: HighlightSelection) => {
    setSelection(sel);
    if (!bundle?.canonical_smiles) return;
    try {
      const res = await mollabApi.getSpectraHighlightSvg(
        bundle.canonical_smiles,
        sel.atoms,
        sel.color
      );
      setHighlightSvg(res.svg);
    } catch {
      // keep existing SVG if request fails
    }
  };

  const handleRunQuantumIr = async (force = false) => {
    const clean = (bundle?.canonical_smiles || activeSmiles).trim();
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
        setQirErr("GFN2-xTB Quantum IR cancelled.");
      } else {
        setQirErr(e instanceof Error ? e.message : "Quantum IR calculation failed.");
      }
    } finally {
      if (qirAbortRef.current === ctrl) {
        setQirLoading(false);
        qirAbortRef.current = null;
      }
    }
  };

  const cancelQuantumIr = () => {
    qirAbortRef.current?.abort();
    qirAbortRef.current = null;
    setQirLoading(false);
  };

  const selectedQMode: QuantumIrMode | null = useMemo(() => {
    if (!qir || !qir.modes.length) return null;
    return qir.modes[Math.max(0, Math.min(qir.modes.length - 1, selectedQModeIdx))] || null;
  }, [qir, selectedQModeIdx]);

  const qirChartData = useMemo(() => {
    const baseCurve = bundle?.ir.curve || [];
    if (!qir || !qir.curve.length) {
      return baseCurve.map((p) => ({ wavenumber: p.wavenumber, rule_abs: Math.round(p.absorbance * 100), qm_abs: undefined }));
    }
    const qMap = new Map<number, number>();
    for (const q of qir.curve) qMap.set(q.wavenumber, Math.round(q.absorbance * 100));
    return baseCurve.map((p) => ({
      wavenumber: p.wavenumber,
      rule_abs: Math.round(p.absorbance * 100),
      qm_abs: qMap.get(p.wavenumber) ?? 0,
    }));
  }, [bundle, qir]);

  const carbonStickData = useMemo(() => {
    if (!bundle) return [];
    // Synthesize sharp 13C bins at exact predicted chemical shifts
    return bundle.nmr.carbon_signals.map((c) => ({
      ppm: c.ppm,
      height: c.carbon_type === "Cq" ? 42 : 75 + Math.min(25, c.count * 10),
      label: `${c.carbon_type} (${c.environment})`,
      signal: c,
    }));
  }, [bundle]);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedLabel(key);
    window.setTimeout(() => setCopiedLabel(null), 1400);
  };

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="px-3.5 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-[11px] text-cyan-100/90">
          <strong className="text-cyan-200">Browser Demo:</strong> All curated spectra examples run interactively in-browser. Custom SMILES prediction, GFN2-xTB IR, and mzML/MGF parsing require a self-hosted MolLab server.
        </div>
      )}
      {/* Header + Presets + Audience Toggle */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Waves className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>Analytical &amp; Spectra Workbench</span>
              {bundle && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-mono">
                  {bundle.formula}
                </span>
              )}
            </h1>
            {bundle ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 font-mono">
                <span>
                  Exact Mass: <strong className="text-emerald-300">{bundle.exact_mass} Da</strong>
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  MW: <strong>{bundle.molecular_weight}</strong>
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  IHD / Unsaturation: <strong className="text-amber-300">{bundle.ihd_unsaturation}</strong>
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">
                  {bundle.ir.bands.length} IR bands · {bundle.nmr.unique_proton_signals} ¹H · {bundle.nmr.unique_carbon_signals} ¹³C groups
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Interactive IR, GFN2-xTB 3D normal-mode vibrations, Mass Spec isotopes/fragments, ¹H/¹³C NMR mapping, and JCAMP-DX/mzML/MGF/HPLC analysis.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dual View | Plain English | Chemist Detail */}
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

            {onOpenProfiler && (
              <button
                type="button"
                onClick={() => onOpenProfiler(bundle?.canonical_smiles || activeSmiles, activeName || bundle?.name || "")}
                title="Open active compound in Profiler"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-700 text-emerald-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
              >
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                <span>Profiler</span>
              </button>
            )}
            {onOpenBenchCalibration && (
              <button
                type="button"
                onClick={onOpenBenchCalibration}
                title="Jump to Bench Calibration & Standard Curves"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-500/15 border border-slate-700 text-amber-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Bench Cal</span>
              </button>
            )}

            {bundle && (
              <SaveToNotebookButton
                entryKey={`spectra:${bundle.canonical_smiles}`}
                buildPayload={() => ({
                  title: `Spectral Profile: ${activeName || bundle.name} (${bundle.formula})`,
                  category: "lab_note",
                  status: "draft",
                  project_id: activeProjectId ? Number(activeProjectId) : undefined,
                  active_smiles: bundle.canonical_smiles,
                  active_name: activeName || bundle.name,
                  tags: ["spectra", "ir", "ms", "nmr"],
                  molecules: [
                    {
                      name: activeName || bundle.name,
                      smiles: bundle.canonical_smiles,
                      canonical_smiles: bundle.canonical_smiles,
                      role: "Analyzed Structure",
                    },
                  ],
                  metrics: [
                    { label: "Exact Mass", value: `${bundle.exact_mass} Da` },
                    { label: "Formula", value: bundle.formula },
                    { label: "IHD", value: String(bundle.ihd_unsaturation) },
                    { label: "[M+H]+", value: String(bundle.ms.adducts.pos[0]?.mz ?? "—") },
                  ],
                  content: [
                    `### Analytical Summary for ${activeName || bundle.name}`,
                    `- Formula: ${bundle.formula} | Exact Mass: ${bundle.exact_mass} Da | IHD: ${bundle.ihd_unsaturation}`,
                    `- MS Diagnostic: ${(bundle.ms.diagnostic_callouts || []).join(" ")}`,
                    `- IR Bands (${bundle.ir.bands.length}): ${bundle.ir.bands
                      .slice(0, 5)
                      .map((b) => `${b.wavenumber_cm1} cm⁻¹ (${b.band_name})`)
                      .join(", ")}`,
                    `- ¹H NMR (${bundle.nmr.unique_proton_signals} resonances): ${bundle.nmr.proton_signals
                      .slice(0, 5)
                      .map((s) => `δ ${s.ppm} (${s.multiplicity}, ${s.integration_h}H)`)
                      .join("; ")}`,
                  ].join("\n"),
                })}
              />
            )}
          </div>
        </div>

        {/* Classic / Everyday Analytical Presets */}
        {presets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mr-1">
              Spectra Examples:
            </span>
            {presets.map((p) => {
              const active = bundle?.name === p.name || activeName === p.name;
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
        title="Watch & Read: IR, NMR & Mass Spectrometry Companions"
        items={WATCH_READ_BY_TOPIC.spectra}
        defaultOpen={false}
      />

      {/* Unified Sub-Tab Bar */}
      <PageTabBar
        ariaLabel="Analytical and spectra workbenches"
        activeId={subTab}
        onChange={setSubTab}
        wrap
        compact
        tabs={[
          {
            id: "ir",
            label: "IR & 3D Vibrations",
            icon: <Waves className="w-3.5 h-3.5" />,
            badge: qir ? `${qir.mode_count} QM` : bundle ? bundle.ir.bands.length : undefined,
            dot: qir ? "emerald" : "cyan",
          },
          {
            id: "ms",
            label: "Mass Spec (MS)",
            icon: <Activity className="w-3.5 h-3.5" />,
            badge: bundle ? `${bundle.exact_mass} Da` : undefined,
          },
          {
            id: "nmr",
            label: "¹H / ¹³C NMR",
            icon: <Atom className="w-3.5 h-3.5" />,
            badge: bundle ? `${bundle.nmr.unique_proton_signals}/${bundle.nmr.unique_carbon_signals}` : undefined,
          },
          {
            id: "lcms",
            label: "HRMS & HPLC Scout",
            icon: <Target className="w-3.5 h-3.5" />,
            dot: "cyan",
          },
          {
            id: "instrument",
            label: "Instrument Data & HPLC",
            icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
            dot: "amber",
          },
          {
            id: "mystery",
            label: "Mystery Molecule Game",
            icon: <Award className="w-3.5 h-3.5" />,
            dot: "emerald",
          },
        ]}
      />

      {err && subTab !== "lcms" && subTab !== "instrument" && subTab !== "mystery" && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => void fetchBundle(activeSmiles, activeName)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 font-semibold whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* ── SPECTRAL TABS (IR, MS, NMR) WITH PERSISTENT ATOM-HIGHLIGHT PANEL ── */}
      {(subTab === "ir" || subTab === "ms" || subTab === "nmr") && bundle && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Main Spectrum Column (Left 8 cols) */}
          <div className="xl:col-span-8 space-y-4">
            {/* ── TAB 1: IR & QUANTUM VIBRATIONS ────────────────────────────── */}
            {subTab === "ir" && (
              <>
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-xs text-slate-100">
                        Infrared Absorbance Spectrum (4000 → 400 cm⁻¹)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {qir
                          ? "Cyan = Instant functional group IR · Emerald = GFN2-xTB Quantum Harmonic Modes"
                          : "Click any band row below to highlight the vibrating bond atoms in 2D"}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-cyan-300">
                      {bundle.ir.engine}
                    </span>
                  </div>

                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={qirChartData} margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="wavenumber"
                          type="number"
                          domain={[400, 4000]}
                          reversed
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                          label={{ value: "Wavenumber (cm⁻¹)", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
                        />
                        <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} domain={[0, 105]} />
                        <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                        <Area
                          type="monotone"
                          dataKey="rule_abs"
                          name="Functional Group IR (%)"
                          stroke="#22d3ee"
                          fill="#22d3ee"
                          fillOpacity={0.18}
                          strokeWidth={2}
                          dot={false}
                        />
                        {qir && (
                          <Area
                            type="monotone"
                            dataKey="qm_abs"
                            name="GFN2-xTB IR (%)"
                            stroke="#10b981"
                            fill="#10b981"
                            fillOpacity={0.14}
                            strokeWidth={1.8}
                            dot={false}
                          />
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Clickable Band Table */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {bundle.ir.bands.map((b: IrBand) => {
                      const isSel = selection?.title === b.band_name;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            void highlightAtoms({
                              title: b.band_name,
                              plain: b.plain_english,
                              chemist: b.chemist_detail,
                              atoms: b.atom_indices,
                              color: "cyan",
                            })
                          }
                          className={`text-left rounded-lg border p-2.5 transition space-y-1 ${
                            isSel
                              ? "bg-cyan-500/15 border-cyan-400 text-slate-100"
                              : "bg-slate-900/65 hover:bg-slate-800/80 border-slate-800 text-slate-300"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[11.5px] text-slate-100">{b.band_name}</span>
                            <span className="font-mono font-bold text-cyan-300 shrink-0">
                              {b.wavenumber_cm1} cm⁻¹
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{b.vibration_type}</span>
                            <span>{b.strength} · ×{b.match_count}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compute-Gated GFN2-xTB 3D Vibrational Animation Card */}
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 font-bold text-xs text-slate-100">
                        <Sparkles className="w-4 h-4 text-emerald-300" />
                        <span>3D Quantum Vibrational Modes (GFN2-xTB --ohess)</span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Optimizes geometry with local GFN2-xTB and computes real normal-mode vibrational vectors — click any mode to animate the bonds in 3D!
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {qirLoading ? (
                        <>
                          <span className="text-[11px] font-mono text-emerald-300">
                            Running xTB Hessian ({formatElapsed(qirElapsed)})
                          </span>
                          <button
                            type="button"
                            onClick={cancelQuantumIr}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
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
                          <span>{qir ? "Re-run GFN2-xTB IR" : "Run GFN2-xTB Quantum IR"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {qirErr && (
                    <div className="rounded-lg bg-rose-500/12 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200">
                      {qirErr}
                    </div>
                  )}

                  {qir && selectedQMode && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1 items-start">
                      <div className="lg:col-span-6 space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                        {qir.modes
                          .slice()
                          .sort((a, b) => b.relative_intensity - a.relative_intensity)
                          .slice(0, 18)
                          .map((m) => {
                            const origIdx = qir.modes.findIndex((x) => x.mode_index === m.mode_index);
                            const isSel = selectedQMode.mode_index === m.mode_index;
                            return (
                              <button
                                key={m.mode_index}
                                type="button"
                                onClick={() => {
                                  setSelectedQModeIdx(origIdx);
                                  void highlightAtoms({
                                    title: `QM Mode #${m.mode_index}: ${m.label}`,
                                    plain: m.plain_english,
                                    chemist: `${m.chemist_detail} | Raw ${m.raw_cm1} cm⁻¹ → Scaled ${m.scaled_cm1} cm⁻¹ | IR Inten ${m.intensity_km_mol} km/mol`,
                                    atoms: m.dominant_atom_indices,
                                    color: "emerald",
                                  });
                                }}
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

                      <div className="lg:col-span-6 space-y-2">
                        <Viewer3D
                          height={265}
                          vibrationData={{
                            xyz: qir.optimized_xyz,
                            vectors: selectedQMode.vectors,
                            amplitude: 0.44,
                          }}
                        />
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-300">
                          <strong className="text-emerald-300">
                            Animating Mode #{selectedQMode.mode_index} ({selectedQMode.scaled_cm1} cm⁻¹):
                          </strong>{" "}
                          {audience === "chemist"
                            ? selectedQMode.chemist_detail
                            : selectedQMode.plain_english}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ── TAB 2: MASS SPEC (MS) ───────────────────────────────────── */}
            {subTab === "ms" && (
              <>
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-xs text-slate-100">
                        Molecular Ion Isotope Envelope (Normalized M = 100%)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Natural heavy isotopes (¹³C, ³⁴S, ³⁷Cl, ⁸¹Br) create unique satellite patterns
                      </div>
                    </div>
                  </div>

                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={bundle.ms.isotope_envelope} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="label" stroke="#94a3b8" tick={{ fontSize: 10.5 }} />
                        <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} domain={[0, 105]} />
                        <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                        <Bar dataKey="relative_intensity" name="Rel. Abundance (%)" fill="#10b981" maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-1 text-[11px] text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                    {bundle.ms.diagnostic_callouts.map((c, idx) => (
                      <div key={idx}>• {c}</div>
                    ))}
                  </div>
                </div>

                {/* ESI+ / ESI- Adducts & EI Fragmentation */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-100">LC-MS Adducts</span>
                      <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[10.5px]">
                        {(["pos", "neg"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setAdductMode(m)}
                            className={`px-2 py-0.5 rounded font-semibold ${
                              adductMode === m
                                ? "bg-cyan-500/20 text-cyan-200"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {m === "pos" ? "ESI+" : "ESI-"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {bundle.ms.adducts[adductMode].map((ad) => (
                        <div
                          key={ad.label}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-slate-800 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-100">{ad.label}</div>
                            <div className="text-[10px] text-slate-400 truncate">{ad.note}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyValue(ad.label, String(ad.mz))}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-cyan-300 hover:border-cyan-400 shrink-0"
                          >
                            <span>{ad.mz}</span>
                            {copiedLabel === ad.label ? (
                              <Check className="w-3 h-3 text-emerald-300" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="md:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="font-bold text-xs text-slate-100">
                      Diagnostic Fragmentation &amp; Neutral Losses (click to highlight motif)
                    </div>
                    <div className="h-[145px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bundle.ms.fragments} margin={{ top: 6, right: 8, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="mz" stroke="#94a3b8" tick={{ fontSize: 10 }} />
                          <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} domain={[0, 105]} />
                          <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                          <Bar dataKey="relative_intensity" name="Rel. Intensity" fill="#22d3ee" maxBarSize={20} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                      {bundle.ms.fragments.map((f: MsFragmentPeak, idx: number) => {
                        const isSel = selection?.title === f.fragment_label;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              void highlightAtoms({
                                title: f.fragment_label,
                                plain: f.plain_english,
                                chemist: f.chemist_detail,
                                atoms: f.atom_indices,
                                color: "amber",
                              })
                            }
                            className={`w-full text-left rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition ${
                              isSel
                                ? "bg-amber-500/15 border-amber-400 text-slate-100"
                                : "bg-slate-900/65 hover:bg-slate-800 border-slate-800 text-slate-300"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-[11px] truncate">{f.fragment_label}</div>
                              <div className="text-[10px] text-slate-400">{f.formula_loss}</div>
                            </div>
                            <span className="font-mono font-bold text-amber-300 shrink-0">
                              m/z {f.mz}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ── TAB 3: 1H / 13C NMR INTUITION MAP ───────────────────────── */}
            {subTab === "nmr" && (
              <div className="space-y-3">
                <SubTabBar
                  activeId={nmrSubMode}
                  onChange={setNmrSubMode}
                  tabs={[
                    { id: "shifts", label: "Predicted Shifts & Symmetry" },
                    { id: "flagger", label: "Solvent Flagger & qNMR" },
                    { id: "ranker", label: "Regioisomer Ranker" },
                  ]}
                />
                {nmrSubMode !== "shifts" && (
                  <NmrLabToolsSubPanel
                    activeSmiles={bundle.canonical_smiles}
                    activeName={activeName || bundle.name || ""}
                    mode={nmrSubMode}
                    audience={audience}
                    onOpenProfiler={(smi, nm) => onChangeActive(smi, nm)}
                  />
                )}
              </div>
            )}
            {subTab === "nmr" && nmrSubMode === "shifts" && (
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-xs text-slate-100">
                      {nmrNucleus === "1h"
                        ? `¹H NMR Topological Symmetry & Multiplet Map (${bundle.nmr.unique_proton_signals} signals)`
                        : `¹³C NMR Chemical Environment Map (${bundle.nmr.unique_carbon_signals} signals)`}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Equivalent nuclei are grouped by RDKit topological symmetry — click any signal to highlight those atoms on the structure
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNmrNucleus("1h")}
                      className={`px-2.5 py-1 rounded font-semibold ${
                        nmrNucleus === "1h"
                          ? "bg-violet-500/20 text-violet-200 border border-violet-500/40"
                          : "text-slate-400 hover:text-slate-200 border border-transparent"
                      }`}
                    >
                      ¹H Proton NMR
                    </button>
                    <button
                      type="button"
                      onClick={() => setNmrNucleus("13c")}
                      className={`px-2.5 py-1 rounded font-semibold ${
                        nmrNucleus === "13c"
                          ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                          : "text-slate-400 hover:text-slate-200 border border-transparent"
                      }`}
                    >
                      ¹³C Carbon NMR
                    </button>
                  </div>
                </div>

                {nmrNucleus === "1h" ? (
                  <>
                    <div className="h-[220px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={bundle.nmr.proton_curve} margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis
                            dataKey="ppm"
                            type="number"
                            domain={[0, 12.5]}
                            reversed
                            stroke="#94a3b8"
                            tick={{ fontSize: 10 }}
                            label={{ value: "Chemical Shift δ (ppm)", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
                          />
                          <YAxis hide />
                          <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                          <Area
                            type="monotone"
                            dataKey="intensity"
                            name="¹H Signal"
                            stroke="#a78bfa"
                            fill="#a78bfa"
                            fillOpacity={0.22}
                            strokeWidth={1.8}
                            dot={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-2 pr-3 font-semibold">δ (ppm)</th>
                            <th className="py-2 pr-3 font-semibold">Integration</th>
                            <th className="py-2 pr-3 font-semibold">Multiplicity</th>
                            <th className="py-2 pr-3 font-semibold">Environment</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bundle.nmr.proton_signals.map((s: NmrProtonSignal, idx: number) => {
                            const title = `¹H δ ${s.ppm} ppm (${s.multiplicity}, ${s.integration_h}H)`;
                            const isSel = selection?.title === title;
                            return (
                              <tr
                                key={idx}
                                onClick={() =>
                                  void highlightAtoms({
                                    title,
                                    plain: s.plain_english,
                                    chemist: s.chemist_detail,
                                    atoms: s.atom_indices,
                                    color: "cyan",
                                  })
                                }
                                className={`border-b border-slate-800/60 cursor-pointer transition ${
                                  isSel ? "bg-violet-500/18 text-slate-100" : "text-slate-300 hover:bg-slate-900/60"
                                }`}
                              >
                                <td className="py-2 pr-3 font-mono font-bold text-violet-300">{s.ppm.toFixed(2)}</td>
                                <td className="py-2 pr-3 font-mono font-bold">{s.integration_h}H</td>
                                <td className="py-2 pr-3">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-cyan-200">
                                    {s.multiplicity}
                                  </span>{" "}
                                  <span className="text-slate-400 text-[10px]">{s.multiplicity_label}</span>
                                </td>
                                <td className="py-2 pr-3">{s.environment}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="h-[220px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={carbonStickData} margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis
                            dataKey="ppm"
                            type="number"
                            domain={[0, 220]}
                            reversed
                            stroke="#94a3b8"
                            tick={{ fontSize: 10 }}
                            label={{ value: "¹³C Chemical Shift δ (ppm)", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
                          />
                          <YAxis hide domain={[0, 110]} />
                          <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                          <Bar dataKey="height" name="¹³C Peak" fill="#f59e0b" maxBarSize={8} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {bundle.nmr.carbon_signals.map((c: NmrCarbonSignal, idx: number) => {
                        const title = `¹³C δ ${c.ppm.toFixed(1)} ppm (${c.carbon_type} ×${c.count})`;
                        const isSel = selection?.title === title;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              void highlightAtoms({
                                title,
                                plain: c.plain_english,
                                chemist: c.chemist_detail,
                                atoms: c.atom_indices,
                                color: "amber",
                              })
                            }
                            className={`text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 transition ${
                              isSel
                                ? "bg-amber-500/15 border-amber-400 text-slate-100"
                                : "bg-slate-900/65 hover:bg-slate-800 border-slate-800 text-slate-300"
                            }`}
                          >
                            <div>
                              <div className="font-bold text-[11px]">{c.environment}</div>
                              <div className="text-[10px] text-slate-400">
                                {c.carbon_type} · symmetry count {c.count}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-amber-300 shrink-0">
                              {c.ppm.toFixed(1)} ppm
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right Persistent Dark Molecule Highlight Canvas & Dual Explanation (4 cols) */}
          <div className="xl:col-span-4 space-y-3 xl:sticky xl:top-16">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-xs text-slate-100">
                  <FlaskConical className="w-3.5 h-3.5 text-cyan-300" />
                  Peak-to-Atom Structure Map
                </span>
                {selection && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelection(null);
                      setHighlightSvg(bundle.svg);
                    }}
                    className="text-[10.5px] text-slate-400 hover:text-slate-200 underline"
                  >
                    Clear Highlight
                  </button>
                )}
              </div>

              <SafeSvg
                className="mol-svg-dark rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center p-1 [&>svg]:w-full [&>svg]:max-h-[240px]"
                svg={highlightSvg || bundle.svg}
              />

              {selection ? (
                <div className="rounded-xl bg-slate-950/75 border border-cyan-500/35 p-3 space-y-1.5">
                  <div className="font-bold text-xs text-cyan-200">{selection.title}</div>
                  {audience !== "chemist" && (
                    <p className="text-[11px] text-slate-200 leading-relaxed">
                      <strong className="text-emerald-300">Plain English: </strong>
                      {selection.plain}
                    </p>
                  )}
                  {audience !== "plain" && (
                    <p className="text-[10.5px] font-mono text-slate-300 leading-relaxed">
                      <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
                      {selection.chemist}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2.5 text-[11px] text-slate-400 leading-relaxed">
                  Click any IR absorption band, MS fragment ion, or NMR signal on the left to spotlight its exact atoms right here.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {loading && (subTab === "ir" || subTab === "ms" || subTab === "nmr") && !bundle && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-10 text-center text-xs text-cyan-300">
          Computing IR, MS &amp; NMR analytical spectra...
        </div>
      )}

      {/* ── TAB 4: HRMS EXACT MASS WATCHLIST & HPLC METHOD SCOUT ─────────────── */}
      {subTab === "lcms" && (
        <HrmsAndHplcPanel
          activeSmiles={bundle?.canonical_smiles || activeSmiles}
          activeName={activeName || bundle?.name || ""}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          audience={audience}
          onSelectSpecies={(smi, nm) => onChangeActive(smi, nm)}
        />
      )}

      {/* ── TAB 5: INSTRUMENT DATA & CHROMATOGRAPHY ─────────────────────────── */}
      {subTab === "instrument" && (
        <InstrumentTab
          activeSmiles={bundle?.canonical_smiles || activeSmiles}
          activeName={activeName || bundle?.name || ""}
          activeProjectId={activeProjectId}
          audience={audience}
          sampleDatasets={sampleDatasets}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {/* ── TAB 5: MYSTERY MOLECULE GAME ────────────────────────────────────── */}
      {subTab === "mystery" && (
        <MysteryGameTab
          audience={audience}
          onOpenInSpectra={(smi, nm) => {
            onChangeActive(smi, nm);
            setSubTab("ir");
          }}
        />
      )}
    </div>
  );
};
