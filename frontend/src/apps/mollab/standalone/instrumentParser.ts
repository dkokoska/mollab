import type {
  AnalyticalBundleResponse,
  InstrumentAnalysisResponse,
  InstrumentOverlayComparison,
  InstrumentPeakItem,
  InstrumentTracePoint,
} from "../types";

export interface ParseInstrumentOptions {
  modalityHint?: string;
  baselineCorrect?: boolean;
  prominencePct?: number;
  compareSmiles?: string;
}

function inferModality(
  filename: string,
  headerText: string,
  xUnits: string,
  xMin: number,
  xMax: number,
  hint?: string
): { modality: string; xLabel: string; yLabel: string } {
  const h = (hint || "auto").trim().toUpperCase();
  const hay = `${filename} ${headerText} ${xUnits}`.toLowerCase();

  let modality = h;
  if (!modality || modality === "AUTO") {
    if (hay.includes("ir") || hay.includes("1/cm") || hay.includes("cm-1") || hay.includes("wavenumber") || (xMax > 2500 && xMin >= 300)) {
      modality = "IR";
    } else if (hay.includes("nmr") || hay.includes("ppm") || (xMin >= -2 && xMax <= 25 && hay.includes("1h"))) {
      modality = "NMR";
    } else if (hay.includes("chrom") || hay.includes("hplc") || hay.includes("gc") || hay.includes("retention") || hay.includes("minutes") || hay.includes("min")) {
      modality = "CHROMATOGRAM";
    } else if (hay.includes("mass") || hay.includes("m/z") || hay.includes("ms")) {
      modality = "MS";
    } else if (hay.includes("uv") || hay.includes("nm") || (xMin >= 180 && xMax <= 1000)) {
      modality = "UV-VIS";
    } else {
      modality = "CHROMATOGRAM";
    }
  }

  const labelMap: Record<string, { xLabel: string; yLabel: string }> = {
    IR: { xLabel: "Wavenumber (cm⁻¹)", yLabel: "Absorbance (a.u.)" },
    NMR: { xLabel: "Chemical Shift (ppm)", yLabel: "Intensity (a.u.)" },
    CHROMATOGRAM: { xLabel: "Retention Time (min)", yLabel: "Signal (mAU)" },
    MS: { xLabel: "m/z", yLabel: "Relative Intensity" },
    "UV-VIS": { xLabel: "Wavelength (nm)", yLabel: "Absorbance (AU)" },
  };
  const labels = labelMap[modality] || { xLabel: xUnits || "X", yLabel: "Signal" };
  return { modality, ...labels };
}

function parseJcampDx(text: string): {
  title: string;
  dataType: string;
  xUnits: string;
  yUnits: string;
  xs: number[];
  ys: number[];
} {
  const lines = text.split(/\r?\n/);
  let title = "";
  let dataType = "";
  let xUnits = "";
  let yUnits = "";
  let xFactor = 1;
  let yFactor = 1;
  let firstX: number | null = null;
  let lastX: number | null = null;
  let deltaX: number | null = null;
  let nPoints = 0;
  let section: "none" | "xydata" | "xypoints" | "peaktable" = "none";

  const xs: number[] = [];
  const ys: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("$$")) continue;

    if (line.startsWith("##")) {
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(2, eq).trim().toUpperCase();
      const val = line.slice(eq + 1).trim();

      if (key === "TITLE") title = val;
      else if (key === "DATA TYPE" || key === "DATATYPE") dataType = val;
      else if (key === "XUNITS") xUnits = val;
      else if (key === "YUNITS") yUnits = val;
      else if (key === "XFACTOR") xFactor = Number(val) || 1;
      else if (key === "YFACTOR") yFactor = Number(val) || 1;
      else if (key === "FIRSTX") firstX = Number(val);
      else if (key === "LASTX") lastX = Number(val);
      else if (key === "DELTAX") deltaX = Number(val);
      else if (key === "NPOINTS") nPoints = Number(val) || 0;
      else if (key === "XYDATA") section = "xydata";
      else if (key === "XYPOINTS") section = "xypoints";
      else if (key === "PEAK TABLE" || key === "PEAKTABLE") section = "peaktable";
      else if (key === "END") section = "none";
      else section = "none";
      continue;
    }

    if (section === "none") continue;

    if (section === "xypoints" || section === "peaktable") {
      // Pairs like "1712.5, 0.85; 1600.0, 0.42" or whitespace-separated pairs
      const chunks = line.split(/[;]+/).map((c) => c.trim()).filter(Boolean);
      for (const ch of chunks) {
        const nums = ch
          .split(/[,\s]+/)
          .map((t) => Number(t))
          .filter((n) => Number.isFinite(n));
        for (let i = 0; i + 1 < nums.length; i += 2) {
          xs.push(nums[i] * xFactor);
          ys.push(nums[i + 1] * yFactor);
        }
      }
    } else if (section === "xydata") {
      const nums = line
        .replace(/,/g, " ")
        .trim()
        .split(/\s+/)
        .map((t) => Number(t))
        .filter((n) => Number.isFinite(n));
      if (nums.length < 2) continue;
      const startX = nums[0] * xFactor;
      const yVals = nums.slice(1);
      const step =
        deltaX !== null && Number.isFinite(deltaX)
          ? deltaX
          : firstX !== null && lastX !== null && nPoints > 1
          ? (lastX - firstX) / (nPoints - 1)
          : 1;
      for (let i = 0; i < yVals.length; i++) {
        xs.push(startX + i * step);
        ys.push(yVals[i] * yFactor);
      }
    }
  }

  // Convert % Transmittance / Transmittance to Absorbance for IR readability
  const yu = yUnits.toLowerCase();
  if (yu.includes("transmittance") || yu === "%t" || yu === "t") {
    const isPct = yu.includes("%") || ys.some((v) => v > 1.5);
    for (let i = 0; i < ys.length; i++) {
      const frac = Math.max(isPct ? ys[i] / 100 : ys[i], 0.005);
      ys[i] = -Math.log10(Math.min(frac, 1.0));
    }
    yUnits = "Absorbance (from %T)";
  }

  return { title, dataType, xUnits, yUnits, xs, ys };
}

function parseDelimitedXy(text: string): { headerText: string; xs: number[]; ys: number[] } {
  const lines = text.split(/\r?\n/);
  const xs: number[] = [];
  const ys: number[] = [];
  const headers: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      if (line.startsWith("#")) headers.push(line);
      continue;
    }
    const parts = line.split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length < 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (xs.length === 0) headers.push(line);
      continue;
    }
    xs.push(x);
    ys.push(y);
  }

  return { headerText: headers.join(" "), xs, ys };
}

function estimateBaseline(ys: number[]): number[] {
  const n = ys.length;
  if (n < 6) return ys.map(() => Math.min(...ys));
  const sorted = [...ys].sort((a, b) => a - b);
  const p10 = sorted[Math.max(0, Math.floor(n * 0.1))];
  const win = Math.max(5, Math.min(40, Math.floor(n / 12)));
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - win);
    const hi = Math.min(n - 1, i + win);
    let m = ys[lo];
    for (let j = lo + 1; j <= hi; j++) {
      if (ys[j] < m) m = ys[j];
    }
    out[i] = Math.min(m, p10 * 1.15 + Math.abs(p10) * 0.05);
  }
  return out;
}

function downsample<T>(arr: T[], maxPoints = 600): T[] {
  if (arr.length <= maxPoints) return arr;
  const step = arr.length / maxPoints;
  const out: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(arr[Math.min(arr.length - 1, Math.floor(i * step))]);
  }
  return out;
}

function cosineSimilarityIr(
  xs: number[],
  ysNorm: number[],
  bundle: AnalyticalBundleResponse
): InstrumentOverlayComparison | null {
  const curve = bundle.ir?.curve || [];
  if (curve.length < 4) return null;

  // Grid comparison across 400..4000 cm-1 in 20 cm-1 bins
  const step = 20;
  const bins = Math.floor((4000 - 400) / step) + 1;
  const vExp = new Array<number>(bins).fill(0);
  const vPred = new Array<number>(bins).fill(0);

  for (let i = 0; i < xs.length; i++) {
    const idx = Math.round((xs[i] - 400) / step);
    if (idx >= 0 && idx < bins) {
      if (ysNorm[i] > vExp[idx]) vExp[idx] = ysNorm[i];
    }
  }
  const predMax = Math.max(...curve.map((c) => c.absorbance), 1e-6);
  for (const pt of curve) {
    const idx = Math.round((pt.wavenumber - 400) / step);
    if (idx >= 0 && idx < bins) {
      const val = (pt.absorbance / predMax) * 100;
      if (val > vPred[idx]) vPred[idx] = val;
    }
  }

  let dot = 0;
  let nE = 0;
  let nP = 0;
  for (let i = 0; i < bins; i++) {
    dot += vExp[i] * vPred[i];
    nE += vExp[i] * vExp[i];
    nP += vPred[i] * vPred[i];
  }
  const sim = nE > 0 && nP > 0 ? Math.round((dot / Math.sqrt(nE * nP)) * 1000) / 10 : 0;

  return {
    target_name: bundle.name,
    canonical_smiles: bundle.canonical_smiles,
    modality: "IR",
    cosine_similarity_pct: sim,
    overlay_curve: curve.map((c) => ({
      x: Number(c.wavenumber.toFixed(1)),
      predicted_y: Number(((c.absorbance / predMax) * 100).toFixed(1)),
    })),
    summary: `Offline IR cosine match vs ${bundle.name}: ${sim}%`,
  };
}

export async function parseInstrumentFileClient(
  file: File,
  opts: ParseInstrumentOptions = {},
  bundleLookup?: (smiles: string) => AnalyticalBundleResponse | undefined
): Promise<InstrumentAnalysisResponse> {
  const text = await file.text();
  if (!text.trim()) {
    throw new Error("Uploaded instrument file is empty.");
  }

  const ext = file.name.toLowerCase().split(".").pop() || "";
  const isJcamp = ext === "jdx" || ext === "dx" || text.includes("##XYDATA") || text.includes("##XYPOINTS") || text.includes("##JCAMP-DX");

  let title = file.name;
  let format = isJcamp ? "JCAMP-DX" : "CSV/TSV";
  let headerText = "";
  let xUnits = "";
  let xs: number[] = [];
  let ys: number[] = [];

  if (isJcamp) {
    const parsed = parseJcampDx(text);
    if (parsed.title) title = parsed.title;
    headerText = parsed.dataType;
    xUnits = parsed.xUnits;
    xs = parsed.xs;
    ys = parsed.ys;
  } else {
    const parsed = parseDelimitedXy(text);
    headerText = parsed.headerText;
    xs = parsed.xs;
    ys = parsed.ys;
  }

  if (xs.length < 2) {
    throw new Error(
      `Could not extract numeric (x, y) data points from "${file.name}". Supported offline formats: JCAMP-DX (.jdx/.dx) and 2-column CSV/TSV.`
    );
  }

  // Sort ascending by x for consistent integration & plotting
  const pairs = xs.map((x, i) => ({ x, y: ys[i] })).sort((a, b) => a.x - b.x);
  const sX = pairs.map((p) => p.x);
  const sY = pairs.map((p) => p.y);
  const xMin = sX[0];
  const xMax = sX[sX.length - 1];

  const { modality, xLabel, yLabel } = inferModality(
    file.name,
    headerText,
    xUnits,
    xMin,
    xMax,
    opts.modalityHint
  );

  const baselineCorrect = opts.baselineCorrect !== false;
  const baseline = baselineCorrect ? estimateBaseline(sY) : sY.map(() => 0);
  const yCorr = sY.map((v, i) => Math.max(0, v - baseline[i]));
  const yMax = Math.max(...yCorr, 1e-9);
  const yNorm = yCorr.map((v) => Number(((v / yMax) * 100).toFixed(2)));

  // Local-maximum peak picker
  const promPct = Math.max(1, Math.min(50, opts.prominencePct ?? 5));
  const minH = (promPct / 100) * yMax;
  const rawPeaks: { idx: number; x: number; h: number }[] = [];
  for (let i = 1; i < yCorr.length - 1; i++) {
    if (yCorr[i] >= minH && yCorr[i] >= yCorr[i - 1] && yCorr[i] > yCorr[i + 1]) {
      rawPeaks.push({ idx: i, x: sX[i], h: yCorr[i] });
    }
  }
  // Keep top 20 strongest well-separated peaks
  rawPeaks.sort((a, b) => b.h - a.h);
  const minSep = Math.max((xMax - xMin) * 0.01, 1e-6);
  const picked: { idx: number; x: number; h: number }[] = [];
  for (const cand of rawPeaks) {
    if (picked.every((p) => Math.abs(p.x - cand.x) >= minSep)) {
      picked.push(cand);
      if (picked.length >= 20) break;
    }
  }
  picked.sort((a, b) => a.x - b.x);

  const peaksRaw = picked.map((pk) => {
    const halfH = pk.h * 0.5;
    let lIdx = pk.idx;
    while (lIdx > 0 && yCorr[lIdx] > halfH) lIdx--;
    let rIdx = pk.idx;
    while (rIdx < yCorr.length - 1 && yCorr[rIdx] > halfH) rIdx++;
    const fwhm = Math.max(sX[rIdx] - sX[lIdx], Math.abs(sX[1] - sX[0]) || 0.01);
    let area = 0;
    for (let j = lIdx; j < rIdx; j++) {
      area += 0.5 * (yCorr[j] + yCorr[j + 1]) * Math.abs(sX[j + 1] - sX[j]);
    }
    return { ...pk, fwhm, area: Math.max(area, pk.h * fwhm * 0.5) };
  });

  const totalArea = peaksRaw.reduce((acc, p) => acc + p.area, 0) || 1;
  const peaks: InstrumentPeakItem[] = peaksRaw.map((pk, idx) => {
    const plates =
      modality === "CHROMATOGRAM" && pk.fwhm > 0
        ? Math.round(5.54 * Math.pow(pk.x / pk.fwhm, 2))
        : null;
    const prev = idx > 0 ? peaksRaw[idx - 1] : null;
    const rs =
      modality === "CHROMATOGRAM" && prev && pk.fwhm + prev.fwhm > 0
        ? Number(((1.18 * (pk.x - prev.x)) / (pk.fwhm + prev.fwhm)).toFixed(2))
        : null;
    return {
      peak_index: idx + 1,
      position: Number(pk.x.toFixed(modality === "IR" ? 1 : 2)),
      height: Number(pk.h.toFixed(3)),
      rel_height_pct: Number(((pk.h / yMax) * 100).toFixed(1)),
      area: Number(pk.area.toFixed(2)),
      area_pct: Number(((pk.area / totalArea) * 100).toFixed(1)),
      width_half: Number(pk.fwhm.toFixed(2)),
      theoretical_plates: plates,
      resolution_prev: rs,
    };
  });

  const traceFull: InstrumentTracePoint[] = sX.map((x, i) => ({
    x: Number(x.toFixed(3)),
    y: Number(yCorr[i].toFixed(4)),
    y_raw: Number(sY[i].toFixed(4)),
    baseline: Number(baseline[i].toFixed(4)),
    y_norm: yNorm[i],
  }));

  let comparison: InstrumentOverlayComparison | null = null;
  if (modality === "IR" && opts.compareSmiles && bundleLookup) {
    const b = bundleLookup(opts.compareSmiles);
    if (b) {
      comparison = cosineSimilarityIr(sX, yNorm, b);
    }
  }

  return {
    title,
    format,
    modality,
    x_label: xLabel,
    y_label: yLabel,
    point_count: traceFull.length,
    peak_count: peaks.length,
    baseline_corrected: baselineCorrect,
    trace: downsample(traceFull, 600),
    peaks,
    comparison,
    meta: { parsed_offline: true, file_name: file.name },
  };
}
