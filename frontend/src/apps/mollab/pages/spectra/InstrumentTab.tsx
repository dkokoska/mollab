import React, { useMemo, useRef, useState } from "react";
import {
  Activity,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import type {
  InstrumentAnalysisResponse,
  SampleInstrumentDatasetMeta,
} from "../../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  audience: "dual" | "plain" | "chemist";
  sampleDatasets: SampleInstrumentDatasetMeta[];
  onLibraryChanged?: () => void;
}

export const InstrumentTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  audience,
  sampleDatasets,
  onLibraryChanged,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<InstrumentAnalysisResponse | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [modalityHint, setModalityHint] = useState<string>("auto");
  const [baselineCorrect, setBaselineCorrect] = useState<boolean>(true);
  const [prominencePct, setProminencePct] = useState<number>(5);
  const [overlayWithActive, setOverlayWithActive] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [attaching, setAttaching] = useState<boolean>(false);
  const [attachedNote, setAttachedNote] = useState<string | null>(null);

  const runSample = async (
    datasetId: string,
    opts?: { baseline?: boolean; prom?: number; overlay?: boolean }
  ) => {
    setLoading(true);
    setErr(null);
    setSelectedSampleId(datasetId);
    setUploadedFile(null);
    try {
      const res = await mollabApi.loadSampleInstrumentDataset({
        dataset_id: datasetId,
        baseline_correct: opts?.baseline ?? baselineCorrect,
        prominence_pct: opts?.prom ?? prominencePct,
        compare_smiles:
          (opts?.overlay ?? overlayWithActive) && activeSmiles ? activeSmiles : "",
      });
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load sample dataset.");
    } finally {
      setLoading(false);
    }
  };

  const runUpload = async (
    file: File,
    opts?: { hint?: string; baseline?: boolean; prom?: number; overlay?: boolean }
  ) => {
    setLoading(true);
    setErr(null);
    setUploadedFile(file);
    setSelectedSampleId(null);
    try {
      const res = await mollabApi.uploadInstrumentFile(file, {
        modalityHint: opts?.hint ?? modalityHint,
        baselineCorrect: opts?.baseline ?? baselineCorrect,
        prominencePct: opts?.prom ?? prominencePct,
        compareSmiles:
          (opts?.overlay ?? overlayWithActive) && activeSmiles ? activeSmiles : undefined,
      });
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to parse instrument file.");
    } finally {
      setLoading(false);
    }
  };

  const attachToProjectLibrary = async () => {
    if (!data || !activeSmiles) return;
    setAttaching(true);
    setAttachedNote(null);
    setErr(null);
    try {
      const exp: Record<string, unknown> = {};
      if (data.modality === "CHROMATOGRAM" && data.peaks.length > 0) {
        const topArea = Math.max(...data.peaks.map((p) => p.area_pct));
        exp.hplc_purity_pct = Number(topArea.toFixed(1));
      }
      if (data.comparison?.cosine_similarity_pct != null) {
        if (data.modality === "IR") {
          exp.ir_cosine_match_pct = data.comparison.cosine_similarity_pct;
        } else {
          exp.ms_match_pct = data.comparison.cosine_similarity_pct;
        }
      }
      if (Object.keys(exp).length === 0) {
        exp.instrument_peaks = data.peak_count;
      }
      const saved = await mollabApi.attachCompoundExperimental({
        project_id: activeProjectId ? Number(activeProjectId) : undefined,
        smiles: activeSmiles,
        name: activeName,
        experimental: exp,
        tags: [data.modality.toLowerCase(), "instrument"],
        notes: `Verified via ${data.format} (${data.title})`,
      });
      setAttachedNote(`Attached to ${saved.name} in ${saved.project_name}`);
      onLibraryChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not attach experimental data to Library.");
    } finally {
      setAttaching(false);
    }
  };

  const reprocessCurrent = (opts?: {
    hint?: string;
    baseline?: boolean;
    prom?: number;
    overlay?: boolean;
  }) => {
    if (uploadedFile) {
      void runUpload(uploadedFile, opts);
    } else if (selectedSampleId) {
      void runSample(selectedSampleId, opts);
    }
  };

  const chartData = useMemo(() => {
    if (!data) return [];
    const comp = data.comparison;
    const ovMap = comp?.overlay_curve || [];
    return data.trace.map((pt) => {
      let predVal: number | undefined;
      if (comp && ovMap.length > 0 && comp.modality === "IR") {
        // Nearest wavenumber point from predicted IR curve
        let best = ovMap[0];
        let bestDiff = Math.abs(pt.x - best.x);
        for (let i = 1; i < ovMap.length; i++) {
          const d = Math.abs(pt.x - ovMap[i].x);
          if (d < bestDiff) {
            bestDiff = d;
            best = ovMap[i];
          }
        }
        predVal = bestDiff <= 25 ? best.predicted_y : undefined;
      }
      return {
        x: pt.x,
        y: Number(pt.y.toFixed(3)),
        y_norm: pt.y_norm,
        baseline: pt.baseline,
        predicted: predVal,
      };
    });
  }, [data]);

  const peakResiduals = useMemo(() => {
    const comp = data?.comparison;
    if (!data || !comp || comp.modality !== "IR" || !comp.overlay_curve?.length || data.peaks.length === 0) {
      return [];
    }
    const ov = comp.overlay_curve;
    const predMax = Math.max(...ov.map((p) => p.predicted_y), 1e-6);
    const predPeaks: number[] = [];
    for (let i = 1; i < ov.length - 1; i++) {
      const y = ov[i].predicted_y;
      if (y >= predMax * 0.12 && y >= ov[i - 1].predicted_y && y > ov[i + 1].predicted_y) {
        predPeaks.push(ov[i].x);
      }
    }
    if (predPeaks.length === 0) return [];

    return data.peaks.slice(0, 12).map((pk) => {
      let bestX = predPeaks[0];
      let bestAbs = Math.abs(pk.position - bestX);
      for (let i = 1; i < predPeaks.length; i++) {
        const d = Math.abs(pk.position - predPeaks[i]);
        if (d < bestAbs) {
          bestAbs = d;
          bestX = predPeaks[i];
        }
      }
      const delta = Number((pk.position - bestX).toFixed(1));
      const absDelta = Math.abs(delta);
      const status: "Exact" | "Shifted" | "Unmatched" =
        absDelta <= 15 ? "Exact" : absDelta <= 45 ? "Shifted" : "Unmatched";
      return {
        peak_index: pk.peak_index,
        exp_pos: pk.position,
        pred_pos: Number(bestX.toFixed(1)),
        delta,
        status,
      };
    });
  }, [data]);

  const exportPeaksCsv = () => {
    if (!data || data.peaks.length === 0) return;
    const headers = [
      "Peak_#",
      data.x_label.replace(/,/g, " "),
      "Height",
      "Rel_Height_Pct",
      "Area",
      "Area_Pct",
      "Width_Half",
      "Theoretical_Plates_N",
      "Resolution_Rs",
    ];
    const rows = data.peaks.map((p) =>
      [
        p.peak_index,
        p.position,
        p.height,
        p.rel_height_pct,
        p.area,
        p.area_pct,
        p.width_half,
        p.theoretical_plates ?? "",
        p.resolution_prev ?? "",
      ].join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.title.replace(/[^a-z0-9._-]+/gi, "_")}_peaks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Top Upload & Built-in Sample Decks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void runUpload(f);
          }}
          className={`lg:col-span-5 rounded-xl border-2 border-dashed p-4 flex flex-col justify-between gap-3 transition ${
            dragActive
              ? "bg-cyan-500/12 border-cyan-400"
              : "bg-[#0d1424] border-slate-700/80 hover:border-cyan-500/50"
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                <Upload className="w-4 h-4 text-cyan-300" />
                Drop Real Instrument File
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                .jdx · .dx · .mzML · .mgf · .csv
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Supports JCAMP-DX IR/NMR/UV-Vis spectra, mzML &amp; MGF mass spec scans, and HPLC/GC detector CSV chromatograms.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jdx,.dx,.mzml,.mgf,.csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void runUpload(f);
                e.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 text-xs font-semibold transition whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Choose File</span>
            </button>
            <select
              value={modalityHint}
              onChange={(e) => {
                const v = e.target.value;
                setModalityHint(v);
                reprocessCurrent({ hint: v });
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200 focus:outline-none"
              aria-label="Modality hint"
            >
              <option value="auto">Auto-detect modality</option>
              <option value="CHROMATOGRAM">HPLC / GC Chromatogram</option>
              <option value="IR">IR Spectrum</option>
              <option value="MS">Mass Spectrum</option>
              <option value="NMR">NMR Spectrum</option>
            </select>
          </div>
        </div>

        {/* 3 Curated Sample Instrument Files */}
        <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
              One-Click Reference Instrument Runs
            </span>
            <span className="text-[10.5px] text-slate-400">
              Test peak integration &amp; spectral matching instantly
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {sampleDatasets.map((ds) => {
              const isSel = selectedSampleId === ds.id;
              return (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() =>
                    void runSample(ds.id, {
                      overlay: Boolean(ds.compare_smiles) || overlayWithActive,
                    })
                  }
                  className={`text-left rounded-lg border p-2.5 space-y-1 transition ${
                    isSel
                      ? "bg-emerald-500/15 border-emerald-500/50 text-slate-100"
                      : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[9.5px] font-bold text-cyan-300">
                      {ds.modality}
                    </span>
                  </div>
                  <div className="font-bold text-[11.5px] text-slate-100 leading-snug">
                    {ds.label}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                    {ds.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Processing Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300" />
            Signal Processing:
          </span>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
            <input
              type="checkbox"
              checked={baselineCorrect}
              onChange={(e) => {
                const v = e.target.checked;
                setBaselineCorrect(v);
                reprocessCurrent({ baseline: v });
              }}
              className="rounded border-slate-700 bg-slate-950 text-cyan-400"
            />
            <span>Baseline Subtraction</span>
          </label>

          <label className="inline-flex items-center gap-2 text-slate-200">
            <span>Peak Prominence ({prominencePct}%):</span>
            <input
              type="range"
              min={1}
              max={25}
              step={1}
              value={prominencePct}
              onChange={(e) => {
                const v = Number(e.target.value);
                setProminencePct(v);
              }}
              onMouseUp={() => reprocessCurrent({ prom: prominencePct })}
              onKeyUp={() => reprocessCurrent({ prom: prominencePct })}
              className="w-24 accent-cyan-400"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
            <input
              type="checkbox"
              checked={overlayWithActive}
              onChange={(e) => {
                const v = e.target.checked;
                setOverlayWithActive(v);
                reprocessCurrent({ overlay: v });
              }}
              className="rounded border-slate-700 bg-slate-950 text-emerald-400"
            />
            <span>Overlay vs. Active ({activeName || "Molecule"})</span>
          </label>
        </div>

        {data && data.peaks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeSmiles && (
              <button
                type="button"
                disabled={attaching}
                onClick={() => void attachToProjectLibrary()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-[11px] font-semibold text-cyan-200 whitespace-nowrap shrink-0"
              >
                {attachedNote ? <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" /> : <Database className="w-3.5 h-3.5 shrink-0" />}
                <span>{attachedNote || (attaching ? "Saving..." : "Attach Purity / Match to Library")}</span>
              </button>
            )}
            <button
              type="button"
              onClick={exportPeaksCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>Export Peak Table CSV</span>
            </button>
          </div>
        )}
      </div>

      {err && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
          {err}
        </div>
      )}

      {loading && (
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-8 text-center text-xs text-cyan-300">
          Parsing instrument file &amp; integrating peaks...
        </div>
      )}

      {!loading && !data && !err && (
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-8 text-center space-y-2">
          <Activity className="w-8 h-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-bold text-slate-100">
            Ready for Instrument Data or Sample Runs
          </div>
          <p className="text-xs text-slate-400 max-w-xl mx-auto">
            Click one of the 3 reference runs above (like <strong>4-Herbicide C18 HPLC-UV</strong> or <strong>Aspirin FT-IR JCAMP-DX</strong>) or drop your own <code>.jdx</code>, <code>.mzML</code>, <code>.mgf</code>, or <code>.csv</code> file to pick peaks, compute Area % &amp; Resolution R<sub>s</sub>, and score spectral similarity.
          </p>
        </div>
      )}

      {!loading && data && (
        <div className="space-y-4">
          {/* Result Banner & Overlay Score */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-bold text-[10.5px]">
                  {data.format} · {data.modality}
                </span>
                <span className="text-sm font-bold text-slate-100">{data.title}</span>
                <span className="text-[11px] font-mono text-slate-400">
                  {data.point_count} points · {data.peak_count} integrated peaks
                </span>
              </div>
              {data.comparison && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/45 text-emerald-200 text-xs font-bold">
                  <Layers className="w-3.5 h-3.5 text-emerald-300" />
                  <span>
                    Cosine Match vs. {data.comparison.target_name}:{" "}
                    {data.comparison.cosine_similarity_pct}%
                  </span>
                </div>
              )}
            </div>

            {data.comparison && (
              <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
                <FlaskConical className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>{data.comparison.summary}</span>
                <span className="text-slate-500">
                  (Solid emerald = Experimental, Dashed cyan = MolLab Predicted)
                </span>
              </div>
            )}

            {/* Chart */}
            <div className="h-[300px] w-full pt-1">
              <ResponsiveContainer width="100%" height="100%">
                {data.modality === "MS" ? (
                  <BarChart data={chartData} margin={{ top: 10, right: 20, left: 4, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="x"
                      stroke="#94a3b8"
                      tick={{ fontSize: 10 }}
                      label={{ value: data.x_label, position: "insideBottom", offset: -12, fill: "#94a3b8", fontSize: 11 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }}
                    />
                    <Bar dataKey="y_norm" name="Experimental (%)" fill="#10b981" maxBarSize={14} />
                  </BarChart>
                ) : data.modality === "IR" ? (
                  <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 4, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="x"
                      type="number"
                      domain={[400, 4000]}
                      reversed
                      stroke="#94a3b8"
                      tick={{ fontSize: 10 }}
                      label={{ value: data.x_label, position: "insideBottom", offset: -12, fill: "#94a3b8", fontSize: 11 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="y_norm"
                      name="Experimental (%)"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.18}
                      strokeWidth={2}
                      dot={false}
                    />
                    {data.comparison && (
                      <Line
                        type="monotone"
                        dataKey="predicted"
                        name="Predicted Overlay (%)"
                        stroke="#22d3ee"
                        strokeDasharray="4 4"
                        strokeWidth={1.8}
                        dot={false}
                        connectNulls
                      />
                    )}
                  </ComposedChart>
                ) : (
                  <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 4, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="x"
                      stroke="#94a3b8"
                      tick={{ fontSize: 10 }}
                      label={{ value: data.x_label, position: "insideBottom", offset: -12, fill: "#94a3b8", fontSize: 11 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="y"
                      name={data.y_label}
                      stroke="#38bdf8"
                      fill="#38bdf8"
                      fillOpacity={0.22}
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Integrated Peak Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-xs text-slate-100">
                Integrated Peak Table ({data.peaks.length} peaks)
              </div>
              {audience !== "chemist" && (
                <span className="text-[11px] text-slate-400">
                  Area % shows each component&apos;s share of total signal; for HPLC, R<sub>s</sub> &ge; 1.5 means two peaks are cleanly separated down to baseline.
                </span>
              )}
            </div>

            {data.peaks.length === 0 ? (
              <div className="text-xs text-slate-400 py-3">
                No peaks exceeded {prominencePct}% prominence. Lower the Peak Prominence slider above to detect minor peaks.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-semibold">#</th>
                      <th className="py-2 pr-3 font-semibold">Position ({data.x_label})</th>
                      <th className="py-2 pr-3 font-semibold">Height</th>
                      <th className="py-2 pr-3 font-semibold">Rel %</th>
                      <th className="py-2 pr-3 font-semibold">Area</th>
                      <th className="py-2 pr-3 font-semibold">Area %</th>
                      <th className="py-2 pr-3 font-semibold">W₁/₂</th>
                      {data.modality === "CHROMATOGRAM" && (
                        <>
                          <th className="py-2 pr-3 font-semibold">Plates (N)</th>
                          <th className="py-2 pr-3 font-semibold">Resolution (Rs)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.peaks.map((pk) => (
                      <tr key={pk.peak_index} className="border-b border-slate-800/60 text-slate-200 hover:bg-slate-900/50">
                        <td className="py-1.5 pr-3 font-mono text-cyan-300">{pk.peak_index}</td>
                        <td className="py-1.5 pr-3 font-mono font-bold">{pk.position}</td>
                        <td className="py-1.5 pr-3 font-mono">{pk.height}</td>
                        <td className="py-1.5 pr-3 font-mono">{pk.rel_height_pct}%</td>
                        <td className="py-1.5 pr-3 font-mono">{pk.area}</td>
                        <td className="py-1.5 pr-3 font-mono font-bold text-emerald-300">{pk.area_pct}%</td>
                        <td className="py-1.5 pr-3 font-mono">{pk.width_half}</td>
                        {data.modality === "CHROMATOGRAM" && (
                          <>
                            <td className="py-1.5 pr-3 font-mono">{pk.theoretical_plates?.toLocaleString() ?? "—"}</td>
                            <td className="py-1.5 pr-3 font-mono">
                              {pk.resolution_prev != null ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded font-semibold ${
                                    pk.resolution_prev >= 1.5
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-amber-500/15 text-amber-300"
                                  }`}
                                >
                                  {pk.resolution_prev}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {peakResiduals.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-xs text-slate-100">
                  Experimental vs. Predicted Peak Shift &amp; Residual Table ({data.comparison?.target_name})
                </div>
                <span className="text-[10.5px] text-slate-400">
                  Exact &le; 15 cm⁻¹ &middot; Shifted &le; 45 cm⁻¹ &middot; Unmatched &gt; 45 cm⁻¹
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1.5 pr-3 font-semibold">Peak #</th>
                      <th className="py-1.5 pr-3 font-semibold">Experimental (cm⁻¹)</th>
                      <th className="py-1.5 pr-3 font-semibold">Predicted (cm⁻¹)</th>
                      <th className="py-1.5 pr-3 font-semibold">&Delta; Shift (cm⁻¹)</th>
                      <th className="py-1.5 pr-3 font-semibold">Match Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peakResiduals.map((row) => (
                      <tr key={row.peak_index} className="border-b border-slate-800/60 text-slate-200">
                        <td className="py-1.5 pr-3 font-mono text-cyan-300">{row.peak_index}</td>
                        <td className="py-1.5 pr-3 font-mono font-bold">{row.exp_pos}</td>
                        <td className="py-1.5 pr-3 font-mono">{row.pred_pos}</td>
                        <td className="py-1.5 pr-3 font-mono">
                          {row.delta > 0 ? `+${row.delta}` : row.delta}
                        </td>
                        <td className="py-1.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                              row.status === "Exact"
                                ? "bg-emerald-500/15 border border-emerald-500/35 text-emerald-200"
                                : row.status === "Shifted"
                                ? "bg-amber-500/15 border border-amber-500/35 text-amber-200"
                                : "bg-rose-500/15 border border-rose-500/35 text-rose-200"
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
