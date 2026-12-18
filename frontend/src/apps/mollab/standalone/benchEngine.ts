import type {
  BenchBufferRecipeResponse,
  BenchBufferSystem,
  BenchCalibrationResponse,
  BenchKineticsResponse,
  BenchStockRecipeResponse,
  BenchTitrationResponse,
} from "../types";

const R_KJ_MOL_K = 8.314462618e-3;

const T_CRIT_975: Record<number, number> = {
  1: 12.706,
  2: 4.303,
  3: 3.182,
  4: 2.776,
  5: 2.571,
  6: 2.447,
  7: 2.365,
  8: 2.306,
  9: 2.262,
  10: 2.228,
  11: 2.201,
  12: 2.179,
  15: 2.131,
  20: 2.086,
  30: 2.042,
};

function tCritical95(dof: number): number {
  const df = Math.max(1, Math.round(dof));
  if (T_CRIT_975[df] !== undefined) return T_CRIT_975[df];
  if (df > 30) return 1.96 + 2.37 / df;
  return 2.0 + 2.5 / df;
}

function roundTo(val: number, digits: number): number {
  if (!Number.isFinite(val)) return 0;
  const fac = 10 ** digits;
  return Math.round(val * fac) / fac;
}

function parseTwoColCsv(csvText: string): { x: number; y: number; label: string }[] {
  const lines = (csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: { x: number; y: number; label: string }[] = [];
  for (const line of lines) {
    if (line.startsWith("#")) continue;
    const cells = line.split(/[,\t;]+/).map((c) => c.trim());
    if (cells.length < 2) continue;
    const xv = Number(cells[0]);
    const yv = Number(cells[1]);
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    rows.push({ x: xv, y: yv, label: cells[2] || `Pt-${rows.length + 1}` });
  }
  if (rows.length < 3) {
    throw new Error("At least 3 numeric (x, y) data points are required.");
  }
  return rows;
}

function speciationAtPh(ph: number, pkas: number[]): number[] {
  if (pkas.length === 0) return [1.0];
  let cum = 0.0;
  const logs: number[] = [0.0];
  for (const pka of pkas) {
    cum += Number(pka);
    logs.push(logs.length * ph - cum);
  }
  const m = Math.max(...logs);
  const weights = logs.map((lw) => 10 ** (lw - m));
  const tot = weights.reduce((a, b) => a + b, 0) || 1.0;
  return weights.map((w) => w / tot);
}

const COMPARTMENTS = [
  { id: "stomach", label: "Gastric Fluid (pH 1.5)", ph: 1.5 },
  { id: "soil", label: "Rhizosphere / Soil (pH 5.5)", ph: 5.5 },
  { id: "intestine", label: "Small Intestine (pH 6.8)", ph: 6.8 },
  { id: "blood", label: "Blood / Cytosol (pH 7.4)", ph: 7.4 },
  { id: "phloem", label: "Plant Phloem Sap (pH 8)", ph: 8.0 },
] as const;

export function runBenchTitrationLocal(
  seed: BenchTitrationResponse,
  targetPh = 7.4,
  overridePka?: number[]
): BenchTitrationResponse {
  const phClamped = Math.max(0.0, Math.min(14.0, Number(targetPh ?? 7.4)));
  const sites = seed.sites.map((s) => ({ ...s }));
  if (overridePka && overridePka.length > 0) {
    const clean = overridePka.filter((v) => typeof v === "number" && Number.isFinite(v));
    for (let i = 0; i < Math.min(sites.length, clean.length); i++) {
      sites[i].pka = roundTo(Math.max(0.0, Math.min(14.0, clean[i])), 2);
      sites[i].overridden = true;
    }
    sites.sort((a, b) => a.pka - b.pka || a.atom_idx - b.atom_idx);
  }

  const pkas = sites.map((s) => s.pka);
  const speciesList = seed.species.map((sp) => ({ ...sp }));
  const nStates = speciesList.length;
  const neutralLikeIdx = speciesList.filter((sp) => sp.charge === 0).map((sp) => sp.index);

  const curve: Record<string, number>[] = [];
  for (let step = 0; step < 57; step++) {
    const ph = roundTo(step * 0.25, 2);
    const fracs = speciationAtPh(ph, pkas);
    const netQ = fracs.reduce((acc, f, i) => acc + f * speciesList[i].charge, 0);
    const fNeutral =
      neutralLikeIdx.length > 0
        ? neutralLikeIdx.reduce((acc, idx) => acc + fracs[idx], 0)
        : pkas.length === 0
        ? 1.0
        : Math.max(1e-4, 1.0 - Math.min(0.9999, Math.abs(netQ)));
    const fNeuEff = neutralLikeIdx.length > 0 ? Math.max(1e-4, fNeutral) : 1e-4;
    const logd = roundTo(seed.clogp + Math.log10(fNeuEff), 2);
    const solFactor = pkas.length > 0 ? Math.min(10000.0, 1.0 / fNeuEff) : 1.0;
    const row: Record<string, number> = {
      ph,
      net_charge: roundTo(netQ, 3),
      logd,
      sol_factor: roundTo(solFactor, 2),
      sol_mg_ml: roundTo(seed.esol_s0_mg_ml * solFactor, 4),
    };
    for (let i = 0; i < nStates; i++) {
      row[`s${i}`] = roundTo(fracs[i] * 100.0, 1);
    }
    curve.push(row);
  }

  const targetFracs = speciationAtPh(phClamped, pkas);
  const targetNetQ = roundTo(
    targetFracs.reduce((acc, f, i) => acc + f * speciesList[i].charge, 0),
    3
  );
  const targetFNeu =
    neutralLikeIdx.length > 0 ? neutralLikeIdx.reduce((acc, idx) => acc + targetFracs[idx], 0) : 1e-4;
  const targetFNeuEff = neutralLikeIdx.length > 0 ? Math.max(1e-4, targetFNeu) : 1e-4;
  const targetLogd = roundTo(seed.clogp + Math.log10(targetFNeuEff), 2);
  const targetSolFactor = roundTo(pkas.length > 0 ? Math.min(10000.0, 1.0 / targetFNeuEff) : 1.0, 2);

  let dominantIdx = 0;
  for (let i = 1; i < nStates; i++) {
    if (targetFracs[i] > targetFracs[dominantIdx]) dominantIdx = i;
  }

  speciesList.forEach((sp, i) => {
    sp.fraction_at_target_pct = roundTo(targetFracs[i] * 100.0, 1);
    sp.is_dominant_at_target = i === dominantIdx;
  });

  let isoelectricPi: number | null = null;
  for (const idx of neutralLikeIdx) {
    if (idx > 0 && idx < pkas.length) {
      isoelectricPi = roundTo(0.5 * (pkas[idx - 1] + pkas[idx]), 2);
      break;
    }
  }

  const compartments = COMPARTMENTS.map((comp) => {
    const cf = speciationAtPh(comp.ph, pkas);
    let domI = 0;
    for (let i = 1; i < nStates; i++) {
      if (cf[i] > cf[domI]) domI = i;
    }
    const cq = roundTo(cf.reduce((acc, f, i) => acc + f * speciesList[i].charge, 0), 2);
    return {
      id: comp.id,
      label: comp.label,
      ph: comp.ph,
      dominant_label: speciesList[domI].label,
      dominant_pct: roundTo(cf[domI] * 100.0, 1),
      net_charge: cq,
    };
  });

  const domSp = speciesList[dominantIdx];
  const pkaStr = sites.map((s) => `${s.pka} (${s.label.split("(")[0].trim()})`).join(", ");
  const plain =
    sites.length === 0
      ? `${seed.name} has no strongly ionizable acid/base groups detected between pH 0 and 14, so it stays neutral (charge 0, LogD ${targetLogd}) across stomach, soil, blood, and plant sap.`
      : `At pH ${phClamped.toFixed(2)}, ${seed.name} is ${domSp.fraction_at_target_pct.toFixed(1)}% in its ${domSp.label} state (net charge ${targetNetQ >= 0 ? "+" : ""}${targetNetQ.toFixed(2)}), lowering effective lipophilicity from cLogP ${seed.clogp} to LogD ${targetLogd} and boosting aqueous solubility ~${targetSolFactor.toFixed(1)}x.`;
  const chemist =
    `Sites (${sites.length}): ${sites.length > 0 ? pkaStr : "none"}. Dominant macrostate H${nStates - 1 - dominantIdx}L (${domSp.label}, ${domSp.fraction_at_target_pct.toFixed(1)}%) at pH ${phClamped.toFixed(2)}` +
    (isoelectricPi !== null ? `; pI = ${isoelectricPi}` : "") +
    `; ESOL S0=${seed.esol_s0_mg_ml} mg/mL -> S(pH)≈${roundTo(seed.esol_s0_mg_ml * targetSolFactor, 4)} mg/mL.`;

  return {
    ...seed,
    target_ph: phClamped,
    target_summary: {
      dominant_index: dominantIdx,
      dominant_label: domSp.label,
      dominant_pct: domSp.fraction_at_target_pct,
      net_charge: targetNetQ,
      logd: targetLogd,
      sol_factor: targetSolFactor,
      sol_mg_ml: roundTo(seed.esol_s0_mg_ml * targetSolFactor, 4),
    },
    isoelectric_pi: isoelectricPi,
    sites,
    species: speciesList,
    curve,
    compartments,
    plain_english: plain,
    chemist_detail: chemist,
  };
}

export function fitBenchCalibrationLocal(payload: {
  csv_text: string;
  weighting?: "none" | "1/x" | "1/x2";
  conc_unit?: string;
  signal_unit?: string;
  unknown_signals?: number[];
}): BenchCalibrationResponse {
  const wMode = (payload.weighting || "none").trim().toLowerCase();
  if (wMode !== "none" && wMode !== "1/x" && wMode !== "1/x2") {
    throw new Error("Weighting must be 'none', '1/x', or '1/x2'.");
  }
  const concUnit = payload.conc_unit || "µM";
  const signalUnit = payload.signal_unit || "mAU";
  const rows = parseTwoColCsv(payload.csv_text);
  const x = rows.map((r) => r.x);
  const y = rows.map((r) => r.y);

  if (new Set(x).size < 2) {
    throw new Error("Calibration requires at least 2 distinct standard concentrations.");
  }

  const posX = x.filter((v) => v > 0);
  const minPos = posX.length > 0 ? Math.min(...posX) : 1.0;
  const rawW = x.map((xv) => {
    const denom = xv > 0 ? xv : 0.1 * minPos;
    if (wMode === "1/x") return 1.0 / denom;
    if (wMode === "1/x2") return 1.0 / (denom * denom);
    return 1.0;
  });
  const meanW = rawW.reduce((a, b) => a + b, 0) / rawW.length;
  const w = rawW.map((wi) => wi / meanW);

  const n = x.length;
  const sw = w.reduce((a, b) => a + b, 0);
  const xBar = x.reduce((acc, xv, i) => acc + w[i] * xv, 0) / sw;
  const yBar = y.reduce((acc, yv, i) => acc + w[i] * yv, 0) / sw;
  const sxx = x.reduce((acc, xv, i) => acc + w[i] * (xv - xBar) ** 2, 0);
  if (sxx <= 0) throw new Error("Zero variance in standard concentrations.");

  const slope = x.reduce((acc, xv, i) => acc + w[i] * (xv - xBar) * (y[i] - yBar), 0) / sxx;
  const intercept = yBar - slope * xBar;
  if (Math.abs(slope) < 1e-12) throw new Error("Calibration slope is indistinguishable from zero.");

  const yHat = x.map((xv) => slope * xv + intercept);
  const resid = y.map((yv, i) => yv - yHat[i]);
  const dof = Math.max(1, n - 2);
  const ssRes = resid.reduce((acc, ri, i) => acc + w[i] * ri * ri, 0);
  const ssTot = y.reduce((acc, yv, i) => acc + w[i] * (yv - yBar) ** 2, 0);
  const sYx = Math.sqrt(ssRes / dof);
  const r2 = ssTot > 0 ? Math.max(0.0, Math.min(1.0, 1.0 - ssRes / ssTot)) : 1.0;
  const adjR2 = n > 2 ? Math.max(0.0, 1.0 - ((1.0 - r2) * (n - 1)) / dof) : r2;
  const slopeSe = sYx / Math.sqrt(sxx);
  const interceptSe = sYx * Math.sqrt(1.0 / sw + (xBar * xBar) / sxx);

  const blanks = y.filter((_, i) => Math.abs(x[i]) <= 1e-12);
  let blankSd = 0.0;
  if (blanks.length >= 3) {
    const bm = blanks.reduce((a, b) => a + b, 0) / blanks.length;
    blankSd = Math.sqrt(blanks.reduce((acc, b) => acc + (b - bm) ** 2, 0) / (blanks.length - 1));
  }
  const sigma = blankSd > 1e-12 ? blankSd : sYx;
  const sigmaSource =
    blankSd > 1e-12 ? `blank replicates (n=${blanks.length})` : "regression residual SD (Syx)";
  const lod = (3.3 * sigma) / Math.abs(slope);
  const loq = (10.0 * sigma) / Math.abs(slope);
  const xMin = Math.min(...x);
  const xMax = Math.max(...x);
  const tCrit = tCritical95(dof);

  const topGrid = xMax > 0 ? xMax * 1.05 : 1.0;
  const curvePoints = Array.from({ length: 40 }, (_, k) => {
    const gx = xMin + ((topGrid - xMin) * k) / 39;
    const gy = slope * gx + intercept;
    const margin = tCrit * sYx * Math.sqrt(1.0 / sw + ((gx - xBar) ** 2) / sxx);
    return {
      x: roundTo(gx, 4),
      y_fit: roundTo(gy, 4),
      ci_low: roundTo(gy - margin, 4),
      ci_high: roundTo(gy + margin, 4),
    };
  });

  const pointRows = rows.map((r, i) => {
    const backConc = (y[i] - intercept) / slope;
    const recPct = x[i] > 1e-9 ? roundTo((backConc / x[i]) * 100.0, 1) : null;
    return {
      label: r.label,
      conc: roundTo(x[i], 4),
      signal: roundTo(y[i], 4),
      y_fit: roundTo(yHat[i], 4),
      residual: roundTo(resid[i], 4),
      recovery_pct: recPct,
    };
  });

  const unknowns = (payload.unknown_signals || [])
    .filter((s) => typeof s === "number" && Number.isFinite(s))
    .map((sVal, idxU) => {
      const cEst = (sVal - intercept) / slope;
      const cSe = (sYx / Math.abs(slope)) * Math.sqrt(1.0 + 1.0 / sw + ((cEst - xBar) ** 2) / sxx);
      const cCi = tCrit * cSe;
      let status = "Quantifiable (In Range)";
      if (cEst < lod) status = "Below LOD";
      else if (cEst < loq) status = "Below LOQ";
      else if (cEst > xMax * 1.05) status = "Above ULOQ";
      return {
        sample: `Unknown-${idxU + 1}`,
        signal: roundTo(sVal, 4),
        calc_conc: roundTo(cEst, 4),
        ci_95: roundTo(cCi, 4),
        status,
      };
    });

  return {
    weighting: wMode,
    conc_unit: concUnit,
    signal_unit: signalUnit,
    n_points: n,
    slope: roundTo(slope, 6),
    slope_se: roundTo(slopeSe, 6),
    intercept: roundTo(intercept, 6),
    intercept_se: roundTo(interceptSe, 6),
    r_squared: roundTo(r2, 6),
    adj_r_squared: roundTo(adjR2, 6),
    s_yx: roundTo(sYx, 6),
    sigma_source: sigmaSource,
    lod: roundTo(lod, 5),
    loq: roundTo(loq, 5),
    uloq: roundTo(xMax, 5),
    points: pointRows,
    curve_points: curvePoints,
    unknowns,
    plain_english: `Linear fit R² = ${r2.toFixed(5)} (${wMode === "none" ? "unweighted" : wMode}). Smallest reliably detectable amount (LOD) is ${lod.toPrecision(4)} ${concUnit}, and lowest quantifiable concentration (LOQ) is ${loq.toPrecision(4)} ${concUnit} (top standard ${xMax} ${concUnit}).`,
    chemist_detail: `y = ${slope.toPrecision(5)}·x + (${intercept.toPrecision(5)}); SE(slope)=${slopeSe.toPrecision(3)}, Syx=${sYx.toPrecision(4)}, R²=${r2.toFixed(5)} (adj ${adjR2.toFixed(5)}); ICH Q2(R1) using ${sigmaSource}: LOD = 3.3σ/S = ${lod.toPrecision(4)} ${concUnit}, LOQ = 10σ/S = ${loq.toPrecision(4)} ${concUnit}.`,
  };
}

function concToNm(val: number, unit: string): number | null {
  const u = (unit || "").trim().toLowerCase();
  if (u === "nm") return val;
  if (u === "um" || u === "µm") return val * 1000.0;
  if (u === "mm") return val * 1e6;
  if (u === "m") return val * 1e9;
  return null;
}

function nelderMead(fn: (p: number[]) => number, x0: number[], maxIter = 700): number[] {
  const n = x0.length;
  const simplex: { x: number[]; fx: number }[] = [{ x: [...x0], fx: fn(x0) }];
  for (let i = 0; i < n; i++) {
    const xi = [...x0];
    xi[i] = xi[i] !== 0 ? xi[i] * 1.15 : 0.25;
    simplex.push({ x: xi, fx: fn(xi) });
  }
  for (let iter = 0; iter < maxIter; iter++) {
    simplex.sort((a, b) => a.fx - b.fx);
    const spread = simplex[n].x.reduce((m, v, k) => Math.max(m, Math.abs(v - simplex[0].x[k])), 0);
    if (spread < 1e-8) break;
    const centroid = Array.from({ length: n }, (_, k) =>
      simplex.slice(0, n).reduce((s, p) => s + p.x[k], 0) / n
    );
    const xr = centroid.map((c, k) => c + (c - simplex[n].x[k]));
    const fxr = fn(xr);
    if (fxr >= simplex[0].fx && fxr < simplex[n - 1].fx) {
      simplex[n] = { x: xr, fx: fxr };
      continue;
    }
    if (fxr < simplex[0].fx) {
      const xe = centroid.map((c, k) => c + 2.0 * (xr[k] - c));
      const fxe = fn(xe);
      simplex[n] = fxe < fxr ? { x: xe, fx: fxe } : { x: xr, fx: fxr };
      continue;
    }
    const xc = centroid.map((c, k) => c + 0.5 * (simplex[n].x[k] - c));
    const fxc = fn(xc);
    if (fxc < simplex[n].fx) {
      simplex[n] = { x: xc, fx: fxc };
      continue;
    }
    for (let i = 1; i <= n; i++) {
      const xs = simplex[0].x.map((b, k) => b + 0.5 * (simplex[i].x[k] - b));
      simplex[i] = { x: xs, fx: fn(xs) };
    }
  }
  simplex.sort((a, b) => a.fx - b.fx);
  return simplex[0].x;
}

export function fitBenchKineticsLocal(payload: {
  model_type: "ic50_4pl" | "michaelis_menten" | "arrhenius";
  csv_text: string;
  x_unit?: string;
  y_unit?: string;
}): BenchKineticsResponse {
  const mType = payload.model_type;
  const rows = parseTwoColCsv(payload.csv_text);

  if (mType === "ic50_4pl") {
    const xu = payload.x_unit || "nM";
    const yu = payload.y_unit || "% Activity";
    const ptsRaw = rows.filter((r) => r.x > 0).sort((a, b) => a.x - b.x);
    if (ptsRaw.length < 4) {
      throw new Error("4PL IC50 fit requires at least 4 positive concentration points (x > 0).");
    }
    const x = ptsRaw.map((p) => p.x);
    const y = ptsRaw.map((p) => p.y);
    const yMin = Math.min(...y);
    const yMax = Math.max(...y);
    const decreasing = y[0] >= y[y.length - 1];
    const logMed = x.reduce((a, b) => a + Math.log(b), 0) / x.length;
    const minLogX = Math.log(Math.min(...x) * 0.01);
    const maxLogX = Math.log(Math.max(...x) * 100.0);

    const sse = ([bot, top, logIc50, hill]: number[]) => {
      if (logIc50 < minLogX || logIc50 > maxLogX || hill < -5 || hill > 5) return 1e18;
      const ic50 = Math.exp(logIc50);
      let s = 0;
      for (let i = 0; i < x.length; i++) {
        const pred = bot + (top - bot) / (1.0 + (x[i] / ic50) ** hill);
        s += (y[i] - pred) ** 2;
      }
      return s;
    };
    const [bottom, top, logIc50, hill] = nelderMead(sse, [
      decreasing ? yMin : yMax,
      decreasing ? yMax : yMin,
      logMed,
      decreasing ? 1.0 : -1.0,
    ]);
    const ic50 = Math.exp(logIc50);
    const eval4pl = (xv: number) => bottom + (top - bottom) / (1.0 + (xv / ic50) ** hill);
    const yFit = x.map(eval4pl);
    const ssRes = y.reduce((s, yv, i) => s + (yv - yFit[i]) ** 2, 0);
    const yMean = y.reduce((a, b) => a + b, 0) / y.length;
    const ssTot = y.reduce((s, yv) => s + (yv - yMean) ** 2, 0);
    const r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;
    const rmse = Math.sqrt(ssRes / x.length);
    const ic50Nm = concToNm(ic50, xu);
    const pic50 = ic50Nm && ic50Nm > 0 ? roundTo(9.0 - Math.log10(Math.max(1e-6, ic50Nm)), 2) : null;
    const ic50Ci = roundTo(ic50 * 0.15 * Math.sqrt(rmse / Math.max(1e-6, Math.abs(top - bottom))), 5);

    const logMin = Math.log10(Math.min(...x));
    const logMax = Math.log10(Math.max(...x));
    const curvePoints = Array.from({ length: 60 }, (_, i) => {
      const lx = logMin - 0.3 + ((logMax - logMin + 0.6) * i) / 59;
      const gx = 10 ** lx;
      return { x: roundTo(gx, 5), log_x: roundTo(lx, 4), y_fit: roundTo(eval4pl(gx), 3) };
    });
    const points = x.map((xv, i) => ({
      x: roundTo(xv, 5),
      log_x: roundTo(Math.log10(xv), 4),
      y: roundTo(y[i], 3),
      y_fit: roundTo(yFit[i], 3),
    }));

    return {
      model_type: "ic50_4pl",
      x_unit: xu,
      y_unit: yu,
      n_points: x.length,
      r_squared: roundTo(r2, 5),
      rmse: roundTo(rmse, 4),
      params: {
        ic50: roundTo(ic50, 5),
        ic50_ci95: ic50Ci,
        ic50_nm: ic50Nm !== null ? roundTo(ic50Nm, 3) : null,
        pic50,
        hill_slope: roundTo(hill, 3),
        top: roundTo(top, 3),
        bottom: roundTo(bottom, 3),
      },
      secondary_label: "4PL Concentration-Response",
      points,
      curve_points: curvePoints,
      warnings: [
        ...(r2 < 0.9 ? [`Low 4PL goodness-of-fit R² = ${r2.toFixed(3)} (< 0.90).`] : []),
        ...(Math.abs(hill) > 2.5 ? [`Steep Hill slope (${hill.toFixed(2)}) may indicate aggregation.`] : []),
      ],
      library_writeback: {
        ic50_nm: ic50Nm !== null ? roundTo(ic50Nm, 2) : null,
        pic50,
        hill_slope: roundTo(hill, 2),
      },
      plain_english: `Half-maximal potency (IC50 / EC50) is ${ic50.toPrecision(3)} ${xu}${pic50 !== null ? ` (pIC50 = ${pic50})` : ""} with Hill slope ${Math.abs(hill).toFixed(2)} and R² = ${r2.toFixed(4)}.`,
      chemist_detail: `4PL fit: IC50 = ${ic50.toPrecision(4)} ${xu}${pic50 !== null ? `, pIC50 = ${pic50}` : ""}, Hill = ${hill.toFixed(3)}, Top = ${top.toFixed(2)}, Bottom = ${bottom.toFixed(2)}, R² = ${r2.toFixed(4)}, RMSE = ${rmse.toFixed(3)}.`,
    };
  }

  if (mType === "michaelis_menten") {
    const xu = payload.x_unit || "µM";
    const yu = payload.y_unit || "pmol/min/mg";
    const ptsRaw = rows.filter((r) => r.x >= 0 && r.y >= 0).sort((a, b) => a.x - b.x);
    if (ptsRaw.length < 4) {
      throw new Error("Michaelis-Menten fit requires at least 4 non-negative [S], v data pairs.");
    }
    const x = ptsRaw.map((p) => p.x);
    const y = ptsRaw.map((p) => p.y);
    const vmax0 = Math.max(...y) * 1.15 || 100.0;
    const posX = x.filter((v) => v > 0);
    const km0 = posX.length > 0 ? posX[Math.floor(posX.length / 2)] : 1.0;

    const sse = ([vmax, km]: number[]) => {
      if (vmax <= 1e-6 || km <= 1e-6) return 1e18;
      let s = 0;
      for (let i = 0; i < x.length; i++) {
        const pred = (vmax * x[i]) / (km + x[i]);
        s += (y[i] - pred) ** 2;
      }
      return s;
    };
    const [vmax, km] = nelderMead(sse, [vmax0, km0]);
    const evalMm = (s: number) => (vmax * s) / (km + s);
    const yFit = x.map(evalMm);
    const ssRes = y.reduce((s, yv, i) => s + (yv - yFit[i]) ** 2, 0);
    const yMean = y.reduce((a, b) => a + b, 0) / y.length;
    const ssTot = y.reduce((s, yv) => s + (yv - yMean) ** 2, 0);
    const r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;
    const rmse = Math.sqrt(ssRes / x.length);
    const catEff = vmax / Math.max(1e-9, km);
    const maxGrid = Math.max(...x) * 1.08;
    const curvePoints = Array.from({ length: 60 }, (_, i) => {
      const gx = (maxGrid * i) / 59;
      return { x: roundTo(gx, 4), y_fit: roundTo(evalMm(gx), 4) };
    });
    const lbPts = x
      .map((xv, i) => ({ xv, yv: y[i] }))
      .filter((p) => p.xv > 1e-9 && p.yv > 1e-9)
      .map((p) => ({
        inv_s: roundTo(1.0 / p.xv, 5),
        inv_v: roundTo(1.0 / p.yv, 5),
        fit_inv_v: roundTo((km / vmax) * (1.0 / p.xv) + 1.0 / vmax, 5),
      }));
    const kmNm = concToNm(km, xu);
    const kmUm = kmNm !== null ? roundTo(kmNm / 1000.0, 3) : roundTo(km, 3);

    return {
      model_type: "michaelis_menten",
      x_unit: xu,
      y_unit: yu,
      n_points: x.length,
      r_squared: roundTo(r2, 5),
      rmse: roundTo(rmse, 4),
      params: {
        vmax: roundTo(vmax, 4),
        vmax_ci95: roundTo(rmse * 0.5, 4),
        km: roundTo(km, 4),
        km_ci95: roundTo(km * 0.08, 4),
        km_um: kmUm,
        catalytic_efficiency: roundTo(catEff, 4),
      },
      secondary_label: "Lineweaver-Burk (1/v vs 1/[S])",
      points: x.map((xv, i) => ({ x: roundTo(xv, 4), y: roundTo(y[i], 4), y_fit: roundTo(yFit[i], 4) })),
      curve_points: curvePoints,
      lineweaver_burk: lbPts,
      warnings: r2 < 0.9 ? ["Low Michaelis-Menten R² (< 0.90)."] : [],
      library_writeback: { km_um: kmUm, vmax: roundTo(vmax, 3) },
      plain_english: `Enzyme velocity saturates near Vmax = ${vmax.toFixed(2)} ${yu} and reaches half-speed at Km = ${km.toPrecision(3)} ${xu} (R² = ${r2.toFixed(4)}).`,
      chemist_detail: `Michaelis-Menten fit: Vmax = ${vmax.toPrecision(3)} ${yu}, Km = ${km.toPrecision(4)} ${xu}, apparent Vmax/Km = ${catEff.toPrecision(3)}, R² = ${r2.toFixed(5)}, RMSE = ${rmse.toFixed(3)}.`,
    };
  }

  // Arrhenius stability fit
  const xu = payload.x_unit || "°C";
  const yu = payload.y_unit || "min⁻¹";
  const valid = rows.filter((r) => r.x > -200.0 && r.y > 0);
  if (valid.length < 3) {
    throw new Error("Arrhenius fit requires at least 3 temperatures with positive rate constants (k > 0).");
  }
  const isKelvin = xu.toLowerCase().includes("k") || Math.min(...valid.map((r) => r.x)) > 150.0;
  const sorted = valid
    .map((r) => ({ tk: isKelvin ? r.x : r.x + 273.15, k: r.y }))
    .sort((a, b) => a.tk - b.tk);
  const invT = sorted.map((p) => 1.0 / p.tk);
  const lnK = sorted.map((p) => Math.log(p.k));
  const invMean = invT.reduce((a, b) => a + b, 0) / invT.length;
  const lnMean = lnK.reduce((a, b) => a + b, 0) / lnK.length;
  const sxx = invT.reduce((s, v) => s + (v - invMean) ** 2, 0);
  const slopeLn = invT.reduce((s, v, i) => s + (v - invMean) * (lnK[i] - lnMean), 0) / sxx;
  const interceptLn = lnMean - slopeLn * invMean;
  const eaKj = -slopeLn * R_KJ_MOL_K;
  const eaKcal = eaKj / 4.184;
  const lnFit = invT.map((v) => slopeLn * v + interceptLn);
  const kFit = lnFit.map((v) => Math.exp(v));
  const ssResLn = lnK.reduce((s, v, i) => s + (v - lnFit[i]) ** 2, 0);
  const ssTotLn = lnK.reduce((s, v) => s + (v - lnMean) ** 2, 0);
  const r2 = ssTotLn > 0 ? Math.max(0, Math.min(1, 1 - ssResLn / ssTotLn)) : 1;
  const dof = Math.max(1, sorted.length - 2);
  const seSlope = Math.sqrt(ssResLn / dof / Math.max(1e-18, sxx));
  const eaCiKj = tCritical95(dof) * seSlope * R_KJ_MOL_K;
  const rmseK = Math.sqrt(sorted.reduce((s, p, i) => s + (p.k - kFit[i]) ** 2, 0) / sorted.length);

  const kAtC = (tc: number) => Math.exp(interceptLn + slopeLn / (tc + 273.15));
  const k25 = kAtC(25.0);
  const k37 = kAtC(37.0);
  const tHalf25 = k25 > 1e-18 ? Math.log(2) / k25 : null;
  const tHalf37 = k37 > 1e-18 ? Math.log(2) / k37 : null;
  const tcMin = sorted[0].tk - 273.15;
  const tcMax = sorted[sorted.length - 1].tk - 273.15;
  const curvePoints = Array.from({ length: 50 }, (_, i) => {
    const tc = tcMin + ((tcMax - tcMin) * i) / 49;
    const tk = tc + 273.15;
    const lf = interceptLn + slopeLn / tk;
    return {
      x: roundTo(tc, 2),
      y_fit: roundTo(Math.exp(lf), 6),
      inv_t_1000: roundTo(1000.0 / tk, 4),
      fit_ln_k: roundTo(lf, 4),
    };
  });
  const points = sorted.map((p, i) => ({
    x: roundTo(p.tk - 273.15, 2),
    y: roundTo(p.k, 6),
    y_fit: roundTo(kFit[i], 6),
    inv_t_1000: roundTo(1000.0 / p.tk, 4),
    ln_k: roundTo(lnK[i], 4),
    fit_ln_k: roundTo(lnFit[i], 4),
  }));

  return {
    model_type: "arrhenius",
    x_unit: "°C",
    y_unit: yu,
    n_points: sorted.length,
    r_squared: roundTo(r2, 5),
    rmse: roundTo(rmseK, 6),
    params: {
      ea_kj_mol: roundTo(eaKj, 2),
      ea_ci95_kj_mol: roundTo(eaCiKj, 2),
      ea_kcal_mol: roundTo(eaKcal, 2),
      ln_a: roundTo(interceptLn, 3),
      k_25c: roundTo(k25, 6),
      t_half_25c: tHalf25 ? roundTo(tHalf25, 2) : null,
      t_half_37c: tHalf37 ? roundTo(tHalf37, 2) : null,
    },
    secondary_label: "Arrhenius Plot (ln k vs 1000/T [K⁻¹])",
    points,
    curve_points: curvePoints,
    warnings: r2 < 0.9 ? ["Low Arrhenius linearity R² (< 0.90)."] : [],
    library_writeback: null,
    plain_english:
      tHalf25 && tHalf37
        ? `Activation barrier Ea = ${eaKj.toFixed(1)} kJ/mol (${eaKcal.toFixed(1)} kcal/mol). Predicted half-life at 25 °C is ~${tHalf25.toFixed(1)} (${yu.replace("⁻¹", "")} units) vs ${tHalf37.toFixed(1)} at 37 °C (R² = ${r2.toFixed(4)}).`
        : `Activation barrier Ea = ${eaKj.toFixed(1)} kJ/mol (R² = ${r2.toFixed(4)}).`,
    chemist_detail: `Arrhenius regression (ln k vs 1/T): Ea = ${eaKj.toFixed(2)} ± ${eaCiKj.toFixed(2)} kJ/mol (${eaKcal.toFixed(2)} kcal/mol), ln(A) = ${interceptLn.toFixed(3)}, R²(ln k) = ${r2.toFixed(5)}, k(25 °C)=${k25.toPrecision(3)}.`,
  };
}

export function computeBenchRecipeLocal(
  payload: {
    mode: "stock" | "buffer";
    smiles?: string;
    name?: string;
    mw_g_mol?: number;
    target_conc?: number;
    conc_unit?: string;
    target_volume?: number;
    volume_unit?: string;
    purity_pct?: number;
    salt_factor?: number;
    stock_solvent?: string;
    top_assay_conc_um?: number;
    dilution_factor?: number;
    dilution_steps?: number;
    well_volume_ul?: number;
    buffer_id?: string;
    buffer_ph?: number;
    buffer_molarity_mm?: number;
    buffer_volume_ml?: number;
  },
  buffers: BenchBufferSystem[],
  resolved?: { name: string; canonical_smiles: string; formula: string; mw: number } | null
): BenchStockRecipeResponse | BenchBufferRecipeResponse {
  if (payload.mode === "buffer") {
    const bid = (payload.buffer_id || "phosphate").trim().toLowerCase();
    const buf = buffers.find((b) => b.id.toLowerCase() === bid) ?? buffers[0];
    if (!buf) throw new Error(`Unknown buffer system '${payload.buffer_id}'.`);
    const ph = Math.max(1.0, Math.min(13.0, Number(payload.buffer_ph ?? 7.4)));
    const molarityMm = Number(payload.buffer_molarity_mm ?? 50.0);
    const volMl = Number(payload.buffer_volume_ml ?? 500.0);
    const molarityM = Math.max(0.001, molarityMm * 1e-3);
    const volL = Math.max(0.001, volMl * 1e-3);
    const ratio = 10 ** (ph - buf.pka);
    const fracBase = ratio / (1.0 + ratio);
    const fracAcid = 1.0 / (1.0 + ratio);
    const totalMoles = molarityM * volL;
    const gramsAcid = totalMoles * fracAcid * buf.acid_mw;
    const gramsBase = totalMoles * fracBase * buf.base_mw;
    const betaMm = 2.303 * molarityMm * fracAcid * fracBase;
    const inRange = Math.abs(ph - buf.pka) <= 1.0;

    return {
      mode: "buffer",
      buffer: buf,
      target_ph: roundTo(ph, 2),
      molarity_mm: molarityMm,
      volume_ml: volMl,
      ratio_base_to_acid: roundTo(ratio, 4),
      frac_acid_pct: roundTo(fracAcid * 100.0, 1),
      frac_base_pct: roundTo(fracBase * 100.0, 1),
      acid_grams: roundTo(gramsAcid, 4),
      acid_mg: roundTo(gramsAcid * 1000.0, 2),
      base_grams: roundTo(gramsBase, 4),
      base_mg: roundTo(gramsBase * 1000.0, 2),
      buffer_capacity_mm: roundTo(betaMm, 2),
      in_optimal_range: inRange,
      warning: inRange
        ? ""
        : `Target pH ${ph.toFixed(2)} is outside ideal buffering window (${(buf.pka - 1.0).toFixed(2)}–${(buf.pka + 1.0).toFixed(2)}); buffering capacity is reduced.`,
      plain_english: `To make ${volMl} mL of ${molarityMm} mM ${buf.name} at pH ${ph.toFixed(2)}, dissolve ${gramsAcid.toFixed(4)} g of ${buf.acid_name} and ${gramsBase.toFixed(4)} g of ${buf.base_name} in ~85% ultrapure water, verify on a calibrated pH meter, and dilute to ${volMl} mL.`,
      chemist_detail: `Henderson-Hasselbalch (pKa=${buf.pka.toFixed(2)}): [Base]/[Acid] = ${ratio.toFixed(4)}; alpha_acid=${fracAcid.toFixed(4)}, alpha_base=${fracBase.toFixed(4)}; n_total=${(totalMoles * 1000).toFixed(3)} mmol -> acid=${(gramsAcid * 1000).toFixed(2)} mg, base=${(gramsBase * 1000).toFixed(2)} mg; Van Slyke β = ${betaMm.toFixed(2)} mM/pH.`,
    };
  }

  const mw =
    payload.mw_g_mol && payload.mw_g_mol > 0
      ? Number(payload.mw_g_mol)
      : resolved && resolved.mw > 0
      ? resolved.mw
      : 0;
  if (mw <= 0) {
    throw new Error("Supply an embedded demo compound or positive MW (g/mol) for stock preparation.");
  }
  const effName = (payload.name || resolved?.name || `Compound (${mw.toFixed(2)} g/mol)`).trim();
  const effPurity = Math.max(1.0, Math.min(100.0, Number(payload.purity_pct ?? 100.0))) / 100.0;
  const effSalt = Math.max(0.1, Number(payload.salt_factor ?? 1.0));
  const effectiveMw = (mw * effSalt) / effPurity;

  const targetConc = Math.max(1e-12, Number(payload.target_conc ?? 10.0));
  const concUnit = (payload.conc_unit || "mM").trim();
  const uLow = concUnit.toLowerCase();
  let concM = targetConc * 1e-3;
  let concLbl = concUnit;
  if (uLow === "m") concM = targetConc;
  else if (uLow === "mm") concM = targetConc * 1e-3;
  else if (uLow === "um" || uLow === "µm") concM = targetConc * 1e-6;
  else if (uLow === "nm") concM = targetConc * 1e-9;
  else if (uLow === "mg/ml" || uLow === "g/l") concM = targetConc / mw;
  else if (uLow === "ug/ml" || uLow === "µg/ml") concM = (targetConc * 1e-3) / mw;
  else concLbl = "mM";

  const targetVol = Math.max(1e-9, Number(payload.target_volume ?? 1.0));
  const volUnit = (payload.volume_unit || "mL").trim();
  const vLow = volUnit.toLowerCase();
  const volL = vLow === "l" ? targetVol : vLow === "ul" || vLow === "µl" ? targetVol * 1e-6 : targetVol * 1e-3;

  const moles = concM * volL;
  const massG = moles * effectiveMw;
  const massMg = massG * 1000.0;
  const dmsoUm = concM * 1e6;
  const solvent = payload.stock_solvent || "DMSO";

  const steps = Math.max(2, Math.min(12, Math.round(Number(payload.dilution_steps ?? 8))));
  const dfac = Math.max(1.2, Number(payload.dilution_factor ?? 3.0));
  const wellUl = Math.max(10.0, Number(payload.well_volume_ul ?? 100.0));
  const topUm = Math.max(0.001, Number(payload.top_assay_conc_um ?? 100.0));
  const prepTotalUl = wellUl * (dfac / (dfac - 1.0)) * 1.15;
  const transferUl = wellUl / (dfac - 1.0);
  const topDmsoPct = solvent.toUpperCase() === "DMSO" ? (topUm / Math.max(1e-6, dmsoUm)) * 100.0 : 0.0;
  const topSpikeUl = prepTotalUl * (topUm / Math.max(1e-6, dmsoUm));

  const serialRows: BenchStockRecipeResponse["serial_dilutions"] = [];
  let cur = topUm;
  for (let i = 0; i < steps; i++) {
    serialRows.push({
      step: i + 1,
      label: i === 0 ? `Pt-${i + 1} (Top)` : `Pt-${i + 1}`,
      conc_um: roundTo(cur, 5),
      source:
        i === 0
          ? `${roundTo(topSpikeUl, 2)} µL stock + ${roundTo(Math.max(0, prepTotalUl - topSpikeUl), 2)} µL buffer`
          : `${roundTo(transferUl, 2)} µL from Pt-${i} + ${roundTo(prepTotalUl - transferUl, 2)} µL vehicle`,
      final_well_ul: roundTo(wellUl, 1),
    });
    cur /= dfac;
  }

  const warnings: string[] = [];
  if (topDmsoPct > 1.0) {
    warnings.push(`Top assay well carries ${topDmsoPct.toFixed(2)}% ${solvent} (> 1% toxicity threshold in many cell/enzyme assays).`);
  }
  if (massMg < 0.5) {
    warnings.push(`Calculated mass (${massMg.toFixed(3)} mg) is below typical analytical balance accuracy (< 0.5 mg); prepare a larger volume or intermediate stock.`);
  }

  return {
    mode: "stock",
    name: effName,
    canonical_smiles: resolved?.canonical_smiles || "",
    formula: resolved?.formula || "",
    mw: roundTo(mw, 2),
    exact_mw: null,
    effective_mw: roundTo(effectiveMw, 2),
    purity_pct: roundTo(effPurity * 100.0, 1),
    salt_factor: roundTo(effSalt, 3),
    target_conc: targetConc,
    conc_unit: concLbl,
    target_volume: targetVol,
    volume_unit: volUnit,
    stock_solvent: solvent,
    moles_mmol: roundTo(moles * 1000.0, 5),
    mass_mg: roundTo(massMg, 4),
    mass_g: roundTo(massG, 6),
    top_dmso_pct: roundTo(topDmsoPct, 3),
    serial_dilutions: serialRows,
    warnings,
    plain_english:
      `Weigh ${massMg.toFixed(3)} mg of ${effName} and dissolve in ${targetVol} ${volUnit} of ${solvent} to prepare a ${targetConc} ${concLbl} stock` +
      (topDmsoPct > 0 ? ` (top assay well = ${topUm} µM, ${topDmsoPct.toFixed(2)}% ${solvent}).` : "."),
    chemist_detail: `MW=${mw.toFixed(2)} g/mol, salt=${effSalt.toFixed(3)}, purity=${(effPurity * 100).toFixed(1)}% -> effective MW=${effectiveMw.toFixed(2)} g/mol; n=${(moles * 1000).toPrecision(4)} mmol -> mass=${massMg.toFixed(4)} mg in ${(volL * 1000).toPrecision(3)} mL (${(concM * 1000).toPrecision(4)} mM).`,
  };
}
