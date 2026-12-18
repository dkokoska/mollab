import type {
  BaselinePbpkComparison,
  CompoundProfileResponse,
  PbpkNcaMetrics,
  PbpkOverlayResponse,
  PbpkOverlaySeries,
  PbpkResponse,
  PbpkTissueKp,
  PharmaPopulationsResponse,
  PharmaTranslationResponse,
  TherapeuticWindowMetrics,
} from "../types";

export interface TissueParam {
  id: string;
  name: string;
  vol_70: number;
  q_frac: number;
  f_ew: number;
  f_iw: number;
  f_nl: number;
  f_np: number;
  pr_ratio: number;
  ap_ratio: number;
}

export const TISSUE_PARAMS: TissueParam[] = [
  { id: "lung", name: "Lung", vol_70: 0.53, q_frac: 1.0, f_ew: 0.336, f_iw: 0.446, f_nl: 0.022, f_np: 0.0128, pr_ratio: 0.212, ap_ratio: 0.05 },
  { id: "liver", name: "Liver", vol_70: 1.8, q_frac: 0.255, f_ew: 0.161, f_iw: 0.573, f_nl: 0.014, f_np: 0.024, pr_ratio: 0.086, ap_ratio: 0.05 },
  { id: "kidney", name: "Kidney", vol_70: 0.31, q_frac: 0.19, f_ew: 0.273, f_iw: 0.483, f_nl: 0.012, f_np: 0.0242, pr_ratio: 0.13, ap_ratio: 0.05 },
  { id: "gut", name: "Gut", vol_70: 1.15, q_frac: 0.165, f_ew: 0.282, f_iw: 0.475, f_nl: 0.038, f_np: 0.0125, pr_ratio: 0.158, ap_ratio: 0.05 },
  { id: "spleen", name: "Spleen", vol_70: 0.18, q_frac: 0.025, f_ew: 0.207, f_iw: 0.579, f_nl: 0.008, f_np: 0.0113, pr_ratio: 0.097, ap_ratio: 0.045 },
  { id: "heart", name: "Heart", vol_70: 0.33, q_frac: 0.04, f_ew: 0.32, f_iw: 0.456, f_nl: 0.014, f_np: 0.0111, pr_ratio: 0.157, ap_ratio: 0.045 },
  { id: "brain", name: "Brain", vol_70: 1.4, q_frac: 0.12, f_ew: 0.162, f_iw: 0.62, f_nl: 0.039, f_np: 0.0565, pr_ratio: 0.048, ap_ratio: 0.015 },
  { id: "muscle", name: "Muscle", vol_70: 28.0, q_frac: 0.17, f_ew: 0.118, f_iw: 0.63, f_nl: 0.01, f_np: 0.0072, pr_ratio: 0.064, ap_ratio: 0.03 },
  { id: "adipose", name: "Adipose", vol_70: 14.5, q_frac: 0.052, f_ew: 0.135, f_iw: 0.017, f_nl: 0.853, f_np: 0.0016, pr_ratio: 0.049, ap_ratio: 0.01 },
  { id: "skin", name: "Skin", vol_70: 3.3, q_frac: 0.05, f_ew: 0.382, f_iw: 0.291, f_nl: 0.06, f_np: 0.0044, pr_ratio: 0.277, ap_ratio: 0.04 },
  { id: "rest", name: "Rest of Body", vol_70: 13.0, q_frac: 0.123, f_ew: 0.2, f_iw: 0.5, f_nl: 0.015, f_np: 0.01, pr_ratio: 0.1, ap_ratio: 0.03 },
];

const HEPATIC_ART_FRAC = 0.065;
const TISSUE_IDS = TISSUE_PARAMS.map((t) => t.id);

function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

function roundN(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function trapezoid(y: number[], x: number[]): number {
  let sum = 0;
  for (let i = 0; i < x.length - 1; i++) {
    sum += 0.5 * (y[i] + y[i + 1]) * (x[i + 1] - x[i]);
  }
  return sum;
}

function linearInterp(xTarget: number[], xSrc: number[], ySrc: number[]): number[] {
  const out: number[] = new Array(xTarget.length);
  const n = xSrc.length;
  if (n === 0) return out.fill(0);
  let j = 0;
  for (let i = 0; i < xTarget.length; i++) {
    const xt = xTarget[i];
    if (xt <= xSrc[0]) {
      out[i] = ySrc[0];
      continue;
    }
    if (xt >= xSrc[n - 1]) {
      out[i] = ySrc[n - 1];
      continue;
    }
    while (j < n - 2 && xSrc[j + 1] < xt) {
      j++;
    }
    const denom = xSrc[j + 1] - xSrc[j];
    const w = denom > 1e-12 ? (xt - xSrc[j]) / denom : 0;
    out[i] = ySrc[j] * (1 - w) + ySrc[j + 1] * w;
  }
  return out;
}

function invertMatrix(aIn: number[][]): number[][] {
  const n = aIn.length;
  const a = aIn.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1.0 : 0.0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(a[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(a[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-14) {
      throw new Error("PBPK ODE linear system became singular.");
    }
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }
    const piv = a[col][col];
    for (let c = col; c < 2 * n; c++) {
      a[col][c] /= piv;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col];
      if (factor === 0) continue;
      for (let c = col; c < 2 * n; c++) {
        a[r][c] -= factor * a[col][c];
      }
    }
  }
  return a.map((row) => row.slice(n));
}

function matVecMul(mat: number[][], vec: number[]): number[] {
  const n = mat.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const row = mat[i];
    for (let j = 0; j < n; j++) {
      s += row[j] * vec[j];
    }
    out[i] = s;
  }
  return out;
}

export function calculateRodgersRowlandKp(
  clogp: number,
  fup: number,
  ionizationType = "neutral",
  acidicPka?: number | null,
  basicPka?: number | null,
  rbp = 1.0
): Record<string, number> {
  const clippedLogP = clamp(clogp, -3.0, 6.5);
  const pLip = 10.0 ** clippedLogP;
  const pVo = 10.0 ** (1.115 * clippedLogP - 1.35);

  const phP = 7.4;
  const phIw = 7.0;
  const phBc = 7.22;
  const fIwBc = 0.603;
  const fNlBc = 0.0017;
  const fNpBc = 0.0029;
  const apBc = 0.05;

  let xp = 0.0;
  let xIw = 0.0;
  let xBc = 0.0;
  const ion = (ionizationType || "neutral").trim().toLowerCase();

  if (ion === "acid" && acidicPka != null) {
    xp = 10.0 ** clamp(phP - acidicPka, -8.0, 8.0);
    xIw = 10.0 ** clamp(phIw - acidicPka, -8.0, 8.0);
    xBc = 10.0 ** clamp(phBc - acidicPka, -8.0, 8.0);
  } else if (ion === "base" && basicPka != null) {
    xp = 10.0 ** clamp(basicPka - phP, -8.0, 8.0);
    xIw = 10.0 ** clamp(basicPka - phIw, -8.0, 8.0);
    xBc = 10.0 ** clamp(basicPka - phBc, -8.0, 8.0);
  } else if (ion === "zwitterion" && acidicPka != null && basicPka != null) {
    xp = 10.0 ** clamp(phP - acidicPka, -8.0, 8.0) + 10.0 ** clamp(basicPka - phP, -8.0, 8.0);
    xIw = 10.0 ** clamp(phIw - acidicPka, -8.0, 8.0) + 10.0 ** clamp(basicPka - phIw, -8.0, 8.0);
    xBc = 10.0 ** clamp(phBc - acidicPka, -8.0, 8.0) + 10.0 ** clamp(basicPka - phBc, -8.0, 8.0);
  }

  const kPuBc = Math.max(
    0.1,
    rbp > 0.5 ? (rbp - (1.0 - 0.45)) / (0.45 * Math.max(0.005, fup)) : 1.0
  );
  let kaBc = 0.0;
  if (ion === "base" && basicPka != null && basicPka > 6.5) {
    const rawKa =
      (kPuBc -
        ((1.0 + xBc) / (1.0 + xp)) * fIwBc -
        (pLip * fNlBc + (0.3 * pLip + 0.7) * fNpBc) / (1.0 + xp)) *
      ((1.0 + xp) / Math.max(1e-6, apBc * Math.max(1e-4, xBc)));
    kaBc = Math.min(Math.max(0.0, rawKa), 50.0);
  }

  const kpMap: Record<string, number> = {};
  for (const t of TISSUE_PARAMS) {
    const lipP = t.id === "adipose" ? pVo : pLip;
    const nlTerm = lipP * t.f_nl;
    const npTerm = (0.3 * lipP + 0.7) * t.f_np;
    const ionIw = ((1.0 + xIw) / (1.0 + xp)) * t.f_iw;

    let kpU: number;
    if (ion === "base" && basicPka != null && basicPka > 6.5) {
      const apTerm = kaBc * t.ap_ratio * (xIw / (1.0 + xp));
      kpU = t.f_ew + ionIw + (nlTerm + npTerm) / (1.0 + xp) + apTerm;
    } else {
      const prTerm = Math.max(
        0.0,
        (1.0 / Math.max(0.005, fup) - 1.0 - (lipP * 0.0035 + (0.3 * lipP + 0.7) * 0.0012) / (1.0 + xp)) *
          t.pr_ratio
      );
      kpU = t.f_ew + ionIw + (nlTerm + npTerm) / (1.0 + xp) + prTerm;
    }

    const kpPlasma = clamp(kpU * fup, 0.05, 250.0);
    kpMap[t.id] = roundN(kpPlasma, 3);
  }
  return kpMap;
}

export interface LocalPbpkParams {
  dose_mg?: number;
  route?: string;
  infusion_hours?: number;
  interval_hours?: number;
  num_doses?: number;
  sim_hours?: number;
  body_weight_kg?: number;
  use_admet_priors?: boolean;
  fup?: number | null;
  cl_int_ul_min_mg?: number | null;
  ka_per_hr?: number | null;
  fa?: number | null;
  rbp?: number | null;
  pka?: number | null;
  ionization_type?: string | null;
  renal_gfr_scale?: number;
  ddi_mode?: string;
  hepatic_impairment?: string;
  renal_impairment?: string;
  food_state?: string;
  mec_ng_ml?: number | null;
  mtc_ng_ml?: number | null;
  _skip_baseline?: boolean;
}

export function simulatePbpkLocal(
  params: LocalPbpkParams,
  chemProfile: CompoundProfileResponse,
  admetPriors?: Record<string, any> | null
): PbpkResponse {
  const desc = chemProfile.descriptors;
  const ion = chemProfile.ionization;
  const priors = admetPriors ?? chemProfile.admet?.pbpk_priors ?? {};
  const mw = Math.max(50.0, Number(desc.mw));
  const clogp = Number(desc.clogp);

  const doseMg = Number(params.dose_mg ?? 100.0);
  let route = String(params.route ?? "oral").trim().toLowerCase();
  if (
    route !== "oral" &&
    route !== "iv_bolus" &&
    route !== "iv_infusion" &&
    route !== "sc_depot" &&
    route !== "im_depot"
  ) {
    route = "oral";
  }
  const infusionHr = Math.max(0.05, Number(params.infusion_hours ?? 1.0));
  const intervalHr = Math.max(0.5, Number(params.interval_hours ?? 24.0));
  const numDoses = Math.max(1, Math.min(28, Math.trunc(Number(params.num_doses ?? 1))));
  const simHr = clamp(Number(params.sim_hours ?? 24.0), 1.0, 336.0);
  const bw = Number(params.body_weight_kg ?? 70.0);
  const bwScale = bw / 70.0;

  const usePriors = params.use_admet_priors !== false;
  let fup = Number(
    params.fup != null ? params.fup : usePriors ? priors.fup ?? 0.35 : 0.35
  );
  const clIntUl = Number(
    params.cl_int_ul_min_mg != null
      ? params.cl_int_ul_min_mg
      : usePriors
      ? priors.cl_int_ul_min_mg ?? 12.0
      : 12.0
  );
  let ka = Number(
    params.ka_per_hr != null ? params.ka_per_hr : usePriors ? priors.ka_per_hr ?? 1.1 : 1.1
  );
  let fa = Number(params.fa != null ? params.fa : usePriors ? priors.fa ?? 0.85 : 0.85);
  const rbp = Number(params.rbp != null ? params.rbp : usePriors ? priors.rbp ?? 1.0 : 1.0);
  const ionType = String(params.ionization_type || ion.ionization_type || "neutral").toLowerCase();
  const pkaOverride = params.pka;
  const acidPka =
    pkaOverride != null && (ionType === "acid" || ionType === "zwitterion")
      ? Number(pkaOverride)
      : ion.acidic_pka ?? null;
  const basePka =
    pkaOverride != null && (ionType === "base" || ionType === "zwitterion")
      ? Number(pkaOverride)
      : ion.basic_pka ?? null;
  let renalScale = Number(params.renal_gfr_scale ?? 1.0);

  const ddiMode = String(params.ddi_mode || "none").trim().toLowerCase();
  const hepaticImp = String(params.hepatic_impairment || "normal").trim().toLowerCase();
  const renalImp = String(params.renal_impairment || "normal").trim().toLowerCase();
  const foodState = String(params.food_state || "fasted").trim().toLowerCase();

  const scenarioTags: string[] = [];
  let clMult = 1.0;
  let qHepMult = 1.0;
  let qGutMult = 1.0;

  if (ddiMode === "cyp_strong_inhibitor") {
    clMult *= 0.2;
    scenarioTags.push("DDI: Strong CYP Inhibitor (CLint x0.20)");
  } else if (ddiMode === "cyp_moderate_inhibitor") {
    clMult *= 0.5;
    scenarioTags.push("DDI: Moderate CYP Inhibitor (CLint x0.50)");
  } else if (ddiMode === "cyp_inducer") {
    clMult *= 3.0;
    scenarioTags.push("DDI: CYP Inducer (CLint x3.0)");
  }

  if (hepaticImp === "child_pugh_a") {
    clMult *= 0.7;
    qHepMult *= 0.85;
    fup = Math.min(0.99, fup * 1.15);
    scenarioTags.push("Hepatic: Child-Pugh A");
  } else if (hepaticImp === "child_pugh_b") {
    clMult *= 0.45;
    qHepMult *= 0.7;
    fup = Math.min(0.99, fup * 1.35);
    scenarioTags.push("Hepatic: Child-Pugh B");
  } else if (hepaticImp === "child_pugh_c") {
    clMult *= 0.2;
    qHepMult *= 0.55;
    fup = Math.min(0.99, fup * 1.6);
    scenarioTags.push("Hepatic: Child-Pugh C");
  }

  if (renalImp === "mild") {
    renalScale *= 0.7;
    scenarioTags.push("Renal: Mild CKD (GFR x0.70)");
  } else if (renalImp === "moderate") {
    renalScale *= 0.45;
    scenarioTags.push("Renal: Moderate CKD (GFR x0.45)");
  } else if (renalImp === "severe") {
    renalScale *= 0.2;
    scenarioTags.push("Renal: Severe CKD (GFR x0.20)");
  }

  if (foodState === "fed_high_fat") {
    ka *= 0.55;
    qGutMult = 1.25;
    if (clogp > 2.0) {
      fa = Math.min(0.98, fa * 1.3);
    }
    scenarioTags.push("Food: Fed High-Fat Meal");
  }

  const clIntEff = Math.max(0.02, clIntUl * clMult);

  const kpMap = calculateRodgersRowlandKp(clogp, fup, ionType, acidPka, basePka, rbp);

  const qCo = 390.0 * bwScale ** 0.75;
  const vVen = 3.6 * bwScale;
  const vArt = 1.8 * bwScale;

  const vols: Record<string, number> = {};
  const flows: Record<string, number> = {};
  for (const t of TISSUE_PARAMS) {
    vols[t.id] = t.vol_70 * bwScale;
    if (t.id === "liver") {
      flows[t.id] = qCo * HEPATIC_ART_FRAC * qHepMult;
    } else if (t.id === "gut") {
      flows[t.id] = qCo * t.q_frac * qGutMult;
    } else {
      flows[t.id] = qCo * t.q_frac;
    }
  }
  flows.lung = TISSUE_IDS.filter((tid) => tid !== "lung").reduce((acc, tid) => acc + flows[tid], 0);

  const liverGrams = vols.liver * 1000.0;
  const clIntLHr = clIntEff * 1e-6 * 40.0 * liverGrams * 60.0;
  const qLiverTotal = flows.liver + flows.gut + flows.spleen;
  const clHepBlood =
    (qLiverTotal * fup * clIntLHr / Math.max(0.4, rbp)) /
    Math.max(1e-6, qLiverTotal + (fup * clIntLHr) / Math.max(0.4, rbp));
  const clHepLHr = clHepBlood * rbp;
  const erHep = Math.min(0.99, clHepBlood / Math.max(1e-6, qLiverTotal));
  const clRenalLHr = 7.5 * bwScale ** 0.75 * fup * renalScale;
  const clTotalLHr = clHepLHr + clRenalLHr;

  const kpBlood: Record<string, number> = {};
  for (const tid of TISSUE_IDS) {
    kpBlood[tid] = Math.max(0.04, kpMap[tid] / Math.max(0.4, rbp));
  }

  const N = 3 + TISSUE_IDS.length; // 14 compartments
  const idx: Record<string, number> = { gut_lumen: 0, ven: 1, art: 2 };
  TISSUE_IDS.forEach((tid, i) => {
    idx[tid] = 3 + i;
  });

  // Assemble constant 14x14 state transition matrix M
  const M: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  const cOutDenom: Record<string, number> = {};
  for (const tid of TISSUE_IDS) {
    cOutDenom[tid] = vols[tid] * kpBlood[tid];
  }

  // Absorption compartment (state 0): Oral -> Gut tissue; SC/IM Depot -> Venous blood bypassing first-pass
  const isDepot = route === "sc_depot" || route === "im_depot";
  const kaEff =
    route === "sc_depot"
      ? Math.min(ka * 0.25, 0.22)
      : route === "im_depot"
      ? Math.min(ka * 0.55, 0.55)
      : ka;
  const fDepot = route === "sc_depot" ? 0.78 : route === "im_depot" ? 0.88 : 1.0;
  M[0][0] = -kaEff;
  if (isDepot) {
    M[1][0] = kaEff;
  } else {
    M[idx.gut][0] = kaEff;
  }

  // Lung (flows.lung * (c_ven - c_lung_out))
  const qLung = flows.lung;
  M[idx.lung][1] += qLung / vVen;
  M[idx.lung][idx.lung] -= qLung / cOutDenom.lung;

  // Gut
  M[idx.gut][2] += flows.gut / vArt;
  M[idx.gut][idx.gut] -= flows.gut / cOutDenom.gut;

  // Spleen
  M[idx.spleen][2] += flows.spleen / vArt;
  M[idx.spleen][idx.spleen] -= flows.spleen / cOutDenom.spleen;

  // Liver
  M[idx.liver][2] += flows.liver / vArt;
  M[idx.liver][idx.gut] += flows.gut / cOutDenom.gut;
  M[idx.liver][idx.spleen] += flows.spleen / cOutDenom.spleen;
  M[idx.liver][idx.liver] -= (qLiverTotal + clHepBlood) / cOutDenom.liver;

  // Kidney
  M[idx.kidney][2] += flows.kidney / vArt;
  M[idx.kidney][idx.kidney] -= (flows.kidney + clRenalLHr / Math.max(0.4, rbp)) / cOutDenom.kidney;

  // Non-portal systemic organs
  const otherNonPortal = ["heart", "brain", "muscle", "adipose", "skin", "rest"];
  let arterialOut = flows.liver + flows.gut + flows.spleen + flows.kidney;
  for (const tid of otherNonPortal) {
    const it = idx[tid];
    const qt = flows[tid];
    M[it][2] += qt / vArt;
    M[it][it] -= qt / cOutDenom[tid];
    M[1][it] += qt / cOutDenom[tid]; // ven return
    arterialOut += qt;
  }

  // Arterial compartment (state 2)
  M[2][idx.lung] += qLung / cOutDenom.lung;
  M[2][2] -= arterialOut / vArt;

  // Venous compartment (state 1)
  M[1][idx.liver] += qLiverTotal / cOutDenom.liver;
  M[1][idx.kidney] += flows.kidney / cOutDenom.kidney;
  M[1][1] -= qLung / vVen;

  const doseTimes: number[] = [];
  for (let k = 0; k < numDoses; k++) {
    const td = k * intervalHr;
    if (td < simHr) doseTimes.push(td);
  }
  const boundSet = new Set<number>([0.0, simHr]);
  for (const td of doseTimes) {
    boundSet.add(td);
    if (route === "iv_infusion") {
      boundSet.add(Math.min(simHr, td + infusionHr));
    }
  }
  const sortedBounds = Array.from(boundSet).sort((a, b) => a - b);

  const buildCnOperators = (dt: number) => {
    const lhs: number[][] = Array.from({ length: N }, (_, r) =>
      Array.from({ length: N }, (_, c) => (r === c ? 1.0 : 0.0) - 0.5 * dt * M[r][c])
    );
    const rhsMat: number[][] = Array.from({ length: N }, (_, r) =>
      Array.from({ length: N }, (_, c) => (r === c ? 1.0 : 0.0) + 0.5 * dt * M[r][c])
    );
    const lhsInv = invertMatrix(lhs);
    return { lhsInv, rhsMat };
  };

  const buildBeInverse = (dt: number) => {
    const lhs: number[][] = Array.from({ length: N }, (_, r) =>
      Array.from({ length: N }, (_, c) => (r === c ? 1.0 : 0.0) - dt * M[r][c])
    );
    return invertMatrix(lhs);
  };

  let yCurr = new Array<number>(N).fill(0);
  const allT: number[] = [];
  const allY: number[][] = [];

  const targetTotalPts = 180;
  for (let s = 0; s < sortedBounds.length - 1; s++) {
    const t0 = sortedBounds[s];
    const t1 = sortedBounds[s + 1];
    const segLen = t1 - t0;
    if (segLen < 1e-6) continue;

    const impulseAtT0 = doseTimes.some((td) => Math.abs(t0 - td) < 1e-6);
    if (impulseAtT0) {
      if (route === "oral") {
        yCurr[0] += doseMg * fa;
      } else if (isDepot) {
        yCurr[0] += doseMg * fDepot;
      } else if (route === "iv_bolus") {
        yCurr[1] += doseMg;
      }
    }

    const infActive =
      route === "iv_infusion" &&
      doseTimes.some((td) => td - 1e-6 <= t0 && t0 < Math.min(simHr, td + infusionHr) - 1e-6);
    const infRate = infActive ? doseMg / infusionHr : 0.0;

    // Match Python np.linspace(t0, t1, n_pts) output grid exactly
    const nOut = Math.max(12, Math.round((targetTotalPts * segLen) / simHr));
    const hOut = segLen / (nOut - 1);

    if (allT.length === 0) {
      allT.push(t0);
      allY.push(yCurr.slice());
    }

    // Fine internal substeps per output interval for BDF-grade transient accuracy
    const subFirst = Math.max(24, Math.ceil(hOut / 0.002));
    const dtFirst = hOut / subFirst;
    const cnFirst = buildCnOperators(dtFirst);
    const dtBe = Math.min(0.001, dtFirst * 0.25);
    const beInv = impulseAtT0 ? buildBeInverse(dtBe) : null;

    const subRest = Math.max(8, Math.ceil(hOut / 0.02));
    const dtRest = hOut / subRest;
    const cnRest = buildCnOperators(dtRest);

    for (let k = 0; k < nOut - 1; k++) {
      if (k === 0 && impulseAtT0 && beInv) {
        // 4 tiny L-stable Backward-Euler steps over 1 full dtFirst, then (subFirst - 1) CN steps
        for (let b = 0; b < 4; b++) {
          const rhsVec = yCurr.slice();
          rhsVec[1] += (dtFirst / 4) * infRate;
          yCurr = matVecMul(beInv, rhsVec);
        }
        for (let m = 1; m < subFirst; m++) {
          const rhsVec = matVecMul(cnFirst.rhsMat, yCurr);
          rhsVec[1] += dtFirst * infRate;
          yCurr = matVecMul(cnFirst.lhsInv, rhsVec);
        }
      } else if (k === 0) {
        for (let m = 0; m < subFirst; m++) {
          const rhsVec = matVecMul(cnFirst.rhsMat, yCurr);
          rhsVec[1] += dtFirst * infRate;
          yCurr = matVecMul(cnFirst.lhsInv, rhsVec);
        }
      } else {
        for (let m = 0; m < subRest; m++) {
          const rhsVec = matVecMul(cnRest.rhsMat, yCurr);
          rhsVec[1] += dtRest * infRate;
          yCurr = matVecMul(cnRest.lhsInv, rhsVec);
        }
      }
      const tPt = k + 1 === nOut - 1 ? t1 : t0 + (k + 1) * hOut;
      allT.push(tPt);
      allY.push(yCurr.slice());
    }
  }

  if (allY.length === 0) {
    allT.push(0.0, simHr);
    allY.push(new Array<number>(N).fill(0), new Array<number>(N).fill(0));
  }

  const cPlasmaNgMl = allY.map((y) => Math.max(0.0, (y[1] / vVen) * 1000.0) / Math.max(0.4, rbp));
  const cPlasmaUm = cPlasmaNgMl.map((c) => c / mw);
  const aucPlasma = trapezoid(cPlasmaNgMl, allT);

  const organNgMl: Record<string, number[]> = {};
  const kpTable: PbpkTissueKp[] = [];

  for (const t of TISSUE_PARAMS) {
    const it = idx[t.id];
    const cOrg = allY.map((y) => Math.max(0.0, (y[it] / vols[t.id]) * 1000.0));
    organNgMl[t.id] = cOrg.map((v) => roundN(v, 3));
    const orgCmax = Math.max(...cOrg);
    const orgAuc = trapezoid(cOrg, allT);
    kpTable.push({
      tissue: t.name,
      volume_l: roundN(vols[t.id], 2),
      blood_flow_l_hr: roundN(flows[t.id], 2),
      kp: kpMap[t.id],
      cmax_ng_ml: roundN(orgCmax, 2),
      auc_ng_hr_ml: roundN(orgAuc, 2),
      tissue_to_plasma_auc: aucPlasma > 1e-6 ? roundN(orgAuc / aucPlasma, 2) : kpMap[t.id],
    });
  }

  let cmaxIdx = 0;
  for (let i = 1; i < cPlasmaNgMl.length; i++) {
    if (cPlasmaNgMl[i] > cPlasmaNgMl[cmaxIdx]) cmaxIdx = i;
  }
  const cmaxNg = cPlasmaNgMl[cmaxIdx];
  const tmaxHr = allT[cmaxIdx];

  const vssL =
    vVen + vArt + TISSUE_IDS.reduce((acc, tid) => acc + vols[tid] * kpMap[tid], 0);
  const vssLKg = vssL / bw;

  let halfLifeHr: number | null = null;
  let aucInf = aucPlasma;
  if (numDoses === 1 && cmaxIdx < allT.length - 5 && cmaxNg > 1e-6) {
    const tailPts: { t: number; lnC: number }[] = [];
    for (let i = 0; i < allT.length; i++) {
      if (allT[i] > tmaxHr + 0.15 * (simHr - tmaxHr) && cPlasmaNgMl[i] > cmaxNg * 0.01) {
        tailPts.push({ t: allT[i], lnC: Math.log(cPlasmaNgMl[i]) });
      }
    }
    if (tailPts.length >= 4) {
      const nPts = tailPts.length;
      const meanT = tailPts.reduce((s, p) => s + p.t, 0) / nPts;
      const meanY = tailPts.reduce((s, p) => s + p.lnC, 0) / nPts;
      let num = 0;
      let den = 0;
      for (const p of tailPts) {
        num += (p.t - meanT) * (p.lnC - meanY);
        den += (p.t - meanT) ** 2;
      }
      const slope = den > 1e-12 ? num / den : 0;
      if (slope < -1e-4) {
        halfLifeHr = roundN(-Math.log(2.0) / slope, 2);
        const cLast = cPlasmaNgMl[cPlasmaNgMl.length - 1];
        aucInf = aucPlasma + cLast / Math.abs(slope);
      }
    }
  }
  if (halfLifeHr === null && clTotalLHr > 1e-4) {
    halfLifeHr = roundN((0.693 * vssL) / clTotalLHr, 2);
  }

  const bioavailPct =
    route === "oral"
      ? roundN(100.0 * fa * (1.0 - erHep), 1)
      : route === "sc_depot"
      ? 78.0
      : route === "im_depot"
      ? 88.0
      : 100.0;
  const clMlMinKg = (clTotalLHr * 1000.0) / 60.0 / bw;

  let therapeuticWindow: TherapeuticWindowMetrics | null = null;
  if (params.mec_ng_ml != null || params.mtc_ng_ml != null) {
    const mecV = params.mec_ng_ml != null ? Number(params.mec_ng_ml) : null;
    const mtcV = params.mtc_ng_ml != null ? Number(params.mtc_ng_ml) : null;
    const totalSpan = Math.max(1e-6, allT[allT.length - 1] - allT[0]);
    let hrsIn = 0;
    let hrsAbove = 0;
    let hrsBelow = 0;
    for (let i = 0; i < allT.length - 1; i++) {
      const dtSeg = allT[i + 1] - allT[i];
      const cMid = 0.5 * (cPlasmaNgMl[i] + cPlasmaNgMl[i + 1]);
      const inOk =
        mecV != null && mtcV != null
          ? cMid >= mecV && cMid <= mtcV
          : mecV != null
          ? cMid >= mecV
          : mtcV != null
          ? cMid <= mtcV
          : false;
      if (inOk) hrsIn += dtSeg;
      if (mtcV != null && cMid > mtcV) hrsAbove += dtSeg;
      if (mecV != null && cMid < mecV) hrsBelow += dtSeg;
    }
    therapeuticWindow = {
      mec_ng_ml: mecV,
      mtc_ng_ml: mtcV,
      hours_in_window: roundN(hrsIn, 2),
      pct_in_window: roundN((100.0 * hrsIn) / totalSpan, 1),
      hours_above_mtc: roundN(hrsAbove, 2),
      hours_below_mec: roundN(hrsBelow, 2),
    };
  }

  let baselineComparison: BaselinePbpkComparison | null = null;
  if (scenarioTags.length > 0 && !params._skip_baseline) {
    const baseRes = simulatePbpkLocal(
      {
        ...params,
        ddi_mode: "none",
        hepatic_impairment: "normal",
        renal_impairment: "normal",
        food_state: "fasted",
        _skip_baseline: true,
      },
      chemProfile,
      admetPriors
    );
    const bCmax = Math.max(1e-6, baseRes.nca.cmax_ng_ml);
    const bAuc = Math.max(1e-6, baseRes.nca.auc_0_t_ng_hr_ml);
    const bNg = linearInterp(allT, baseRes.time_hr, baseRes.plasma_ng_ml);
    const bUm = linearInterp(allT, baseRes.time_hr, baseRes.plasma_uM);
    baselineComparison = {
      scenario_tags: scenarioTags,
      baseline_cmax_ng_ml: roundN(baseRes.nca.cmax_ng_ml, 2),
      baseline_auc_0_t: roundN(baseRes.nca.auc_0_t_ng_hr_ml, 2),
      cmax_fold_change: roundN(cmaxNg / bCmax, 2),
      auc_fold_change: roundN(aucPlasma / bAuc, 2),
      baseline_plasma_ng_ml: bNg.map((v) => roundN(v, 3)),
      baseline_plasma_uM: bUm.map((v) => roundN(v, 4)),
    };
  }

  const nca: PbpkNcaMetrics = {
    cmax_ng_ml: roundN(cmaxNg, 2),
    cmax_uM: roundN(cPlasmaUm[cmaxIdx], 3),
    tmax_hr: roundN(tmaxHr, 2),
    auc_0_t_ng_hr_ml: roundN(aucPlasma, 2),
    auc_0_inf_ng_hr_ml: roundN(aucInf, 2),
    half_life_hr: halfLifeHr,
    vss_l_kg: roundN(vssLKg, 2),
    cl_ml_min_kg: roundN(clMlMinKg, 2),
    cl_hepatic_l_hr: roundN(clHepLHr, 2),
    cl_renal_l_hr: roundN(clRenalLHr, 2),
    extraction_ratio: roundN(erHep, 3),
    bioavailability_pct: bioavailPct,
  };

  return {
    name: chemProfile.name,
    canonical_smiles: chemProfile.canonical_smiles,
    mw: roundN(mw, 2),
    route: route,
    dose_mg: roundN(doseMg, 2),
    sim_hours: roundN(simHr, 2),
    inputs_used: {
      fup: roundN(fup, 4),
      cl_int_ul_min_mg: roundN(clIntEff, 2),
      ka_per_hr: roundN(ka, 2),
      fa: roundN(fa, 3),
      rbp: roundN(rbp, 2),
      ionization_type: ionType,
      acidic_pka: acidPka,
      basic_pka: basePka,
      renal_gfr_scale: roundN(renalScale, 2),
      body_weight_kg: roundN(bw, 1),
      ddi_mode: ddiMode,
      hepatic_impairment: hepaticImp,
      renal_impairment: renalImp,
      food_state: foodState,
    },
    nca,
    kp_table: kpTable,
    time_hr: allT.map((t) => roundN(t, 3)),
    plasma_ng_ml: cPlasmaNgMl.map((v) => roundN(v, 3)),
    plasma_uM: cPlasmaUm.map((v) => roundN(v, 4)),
    organ_ng_ml: organNgMl,
    therapeutic_window: therapeuticWindow,
    baseline_comparison: baselineComparison,
  };
}

export function simulatePbpkOverlayLocal(
  items: { profile: CompoundProfileResponse; priors?: Record<string, any> | null }[],
  sharedParams: LocalPbpkParams
): PbpkOverlayResponse {
  const simHr = Number(sharedParams.sim_hours ?? 24.0);
  const nPts = 160;
  const commonT = Array.from({ length: nPts }, (_, i) => (i / (nPts - 1)) * simHr);
  const pCopy: LocalPbpkParams = { ...sharedParams, _skip_baseline: true };

  const series: PbpkOverlaySeries[] = items.map((item) => {
    const res = simulatePbpkLocal(pCopy, item.profile, item.priors);
    const ngInterp = linearInterp(commonT, res.time_hr, res.plasma_ng_ml);
    const umInterp = linearInterp(commonT, res.time_hr, res.plasma_uM);
    return {
      name: res.name,
      canonical_smiles: res.canonical_smiles,
      mw: res.mw,
      nca: res.nca,
      plasma_ng_ml: ngInterp.map((v) => roundN(v, 3)),
      plasma_uM: umInterp.map((v) => roundN(v, 4)),
      inputs_used: res.inputs_used,
    };
  });

  return {
    route: String(sharedParams.route ?? "oral"),
    dose_mg: Number(sharedParams.dose_mg ?? 100.0),
    sim_hours: simHr,
    time_hr: commonT.map((t) => roundN(t, 3)),
    series,
  };
}

function getAdmetProb(prof: CompoundProfileResponse, key: string, fallback: number): number {
  const eps = (prof.admet as any)?.endpoints;
  if (Array.isArray(eps)) {
    const match = eps.find((e: any) => String(e?.key || e?.id || "") === key);
    if (match && Number.isFinite(Number(match.raw_value))) return Number(match.raw_value);
  }
  const preds = (prof.admet as any)?.predictions;
  if (preds && Number.isFinite(Number(preds[key]))) return Number(preds[key]);
  return fallback;
}

export function diagnosePharmaTranslationLocal(
  prof: CompoundProfileResponse,
  params: Record<string, any>
): PharmaTranslationResponse {
  const d = prof.descriptors;
  const priors = prof.admet?.pbpk_priors ?? {};
  const mw = Math.max(50, Number(d.mw ?? 350));
  const clogp = Number(d.clogp ?? 2.5);
  const tpsa = Number(d.tpsa ?? 65);
  const hbd = Number(d.hbd ?? 1);
  const fup = clamp(Number(params.fup ?? priors.fup ?? 0.25), 0.002, 1.0);
  const fa = clamp(Number(params.fa ?? priors.fa ?? 0.82), 0.05, 1.0);
  const clInt = clamp(Number(params.cl_int_ul_min_mg ?? priors.cl_int_ul_min_mg ?? 14.0), 0.05, 1500);
  const pgpProb = clamp(getAdmetProb(prof, "Pgp_Broccatelli", tpsa > 80 || hbd >= 3 ? 0.30 : 0.18), 0.01, 0.99);
  const bbbProb = clamp(getAdmetProb(prof, "BBB_Martins", tpsa < 70 && hbd <= 2 ? 0.82 : 0.28), 0.01, 0.99);
  const hergProb = clamp(getAdmetProb(prof, "hERG", 0.20), 0.01, 0.99);

  let kpuu = 0.85 * (0.35 + 0.65 * bbbProb);
  if (tpsa > 75) kpuu *= Math.exp(-0.022 * (tpsa - 75));
  if (hbd >= 2) kpuu *= Math.pow(0.72, hbd - 1);
  if (pgpProb > 0.45) kpuu *= Math.max(0.12, 1 - 0.85 * (pgpProb - 0.35));
  if (clogp > 5) kpuu *= 0.8;
  kpuu = roundN(clamp(kpuu, 0.02, 1.35), 3);

  const ic50Nm = clamp(Number(params.ic50_nm ?? 50), 0.1, 50000);
  const targetOrgan = ["plasma", "brain", "liver", "lung"].includes(String(params.target_organ))
    ? String(params.target_organ)
    : "plasma";
  const regimen = String(params.regimen) === "bid" ? "bid" : "qd";
  const route = ["oral", "sc_depot", "im_depot", "iv_bolus"].includes(String(params.route))
    ? String(params.route)
    : "oral";
  const targetOcc = clamp(Number(params.target_occupancy_pct ?? 80), 25, 95);
  const ratNoael = clamp(Number(params.rat_noael_mg_kg ?? 30), 0.5, 1000);
  const sf = clamp(Number(params.safety_factor ?? 10), 1, 100);

  const intervalHr = regimen === "qd" ? 24 : 12;
  const nDoses = regimen === "qd" ? 5 : 8;
  const simHours = intervalHr * nDoses;
  const refDose = 100;
  const baseRes = simulatePbpkLocal(
    { dose_mg: refDose, route, interval_hours: intervalHr, num_doses: nDoses, sim_hours: simHours, fup, cl_int_ul_min_mg: clInt, fa },
    prof,
    priors
  );
  const er = Number(baseRes.nca.extraction_ratio);
  const clLHr = Math.max(0.05, baseRes.nca.cl_hepatic_l_hr + baseRes.nca.cl_renal_l_hr);
  const vssL = Math.max(1, baseRes.nca.vss_l_kg * 70);
  const halfLifeHr = Number(baseRes.nca.half_life_hr ?? (0.693 * vssL) / clLHr);

  const lastStart = simHours - intervalHr;
  const idxs: number[] = [];
  baseRes.time_hr.forEach((t, i) => {
    if (t >= lastStart - 1e-6) idxs.push(i);
  });
  const kpOrg = baseRes.kp_table.find((k) => k.tissue === targetOrgan)?.kp ?? 1;
  const cuFactor =
    targetOrgan === "plasma" ? fup : targetOrgan === "brain" ? fup * kpuu : fup / Math.max(0.5, Math.pow(kpOrg, 0.35));
  const rawArr =
    targetOrgan === "plasma" || targetOrgan === "brain"
      ? baseRes.plasma_ng_ml
      : baseRes.organ_ng_ml[targetOrgan] ?? baseRes.plasma_ng_ml;
  const cuRef = idxs.map((i) => rawArr[i] * cuFactor * 1000 / mw);
  const targetCuTrough = ic50Nm * (targetOcc / Math.max(1, 100 - targetOcc));
  const refCtrough = Math.max(0.05, Math.min(...cuRef));
  const predictedDoseMg = roundN(clamp((refDose * targetCuTrough) / refCtrough, 1, 2000), 1);
  const scale = predictedDoseMg / refDose;
  const tSS = idxs.map((i) => baseRes.time_hr[i] - lastStart);
  const cuNm = cuRef.map((v) => v * scale);
  const occPct = cuNm.map((v) => (100 * v) / (v + ic50Nm));
  const cmaxFreeNm = Math.max(...cuNm);
  const ctroughFreeNm = Math.min(...cuNm);
  let tAbove50 = 0;
  let tAbove90 = 0;
  for (let i = 0; i < tSS.length - 1; i++) {
    const dt = tSS[i + 1] - tSS[i];
    const mid = 0.5 * (cuNm[i] + cuNm[i + 1]);
    if (mid >= ic50Nm) tAbove50 += dt;
    if (mid >= 9 * ic50Nm) tAbove90 += dt;
  }
  const hergIn = Number(params.herg_ic50_um);
  const hergIc50Nm = hergIn > 0 ? hergIn * 1000 : hergProb >= 0.7 ? 1000 : hergProb >= 0.45 ? 4500 : 18000;
  const plasmaFreeCmax = Math.max(...idxs.map((i) => baseRes.plasma_ng_ml[i])) * scale * fup * 1000 / mw;
  const hergMargin = roundN(hergIc50Nm / Math.max(0.01, plasmaFreeCmax), 1);
  const dailyDoseMg = predictedDoseMg * (regimen === "bid" ? 2 : 1);
  const diliFlag = dailyDoseMg >= 100 && clogp >= 3.0;

  const statusOf = (s: number) => (s >= 70 ? "Pass" : s >= 45 ? "Watch" : "Bottleneck");
  const barriers = [
    { id: "bcs_solubility", label: "BCS Solubility & Dissolution", score: roundN(clamp(95 - Math.max(0, clogp - 2.2) * 18 - Math.max(0, mw - 420) * 0.08, 12, 96), 1), metric: `cLogP ${clogp.toFixed(2)} · MW ${mw.toFixed(0)}`, plain: "Measures whether a pill dissolves fast enough in gut fluid to enter the bloodstream.", chemist: "cLogP > 3.5 or MW > 450 raises dissolution risk (BCS Class II/IV)." },
    { id: "gut_permeability", label: "Gut Membrane Permeability", score: roundN(clamp(fa * 100 - Math.max(0, tpsa - 90) * 0.55 - Math.max(0, hbd - 2) * 9, 10, 98), 1), metric: `fa ${fa.toFixed(2)} · TPSA ${tpsa.toFixed(0)} · HBD ${hbd}`, plain: "Checks how easily the molecule crosses the intestinal wall.", chemist: "HBD <= 3 and TPSA < 90 A^2 favor passive permeation." },
    { id: "pgp_efflux", label: "P-gp Active Efflux Pump", score: roundN(clamp((1 - pgpProb) * 100, 8, 96), 1), metric: `P(P-gp) ${Math.round(pgpProb * 100)}%`, plain: "Flags whether cellular pumps kick drug back out of gut or brain.", chemist: "High P-gp likelihood limits oral uptake and CNS exposure." },
    { id: "first_pass_hepatic", label: "First-Pass Liver Extraction", score: roundN(clamp((1 - er) * 100, 8, 96), 1), metric: `ER ${(er * 100).toFixed(1)}% · F ${baseRes.nca.bioavailability_pct.toFixed(0)}%`, plain: "Estimates how much oral dose survives first pass through the liver.", chemist: "ER > 50% erodes oral F%; SC/IM depot bypasses portal first-pass." },
    { id: "free_fraction_fup", label: "Plasma Protein Binding (fup)", score: roundN(clamp(20 + 78 * Math.min(1, Math.log10(fup * 1000) / 3), 10, 96), 1), metric: `fup ${fup.toFixed(3)}`, plain: "Only unbound drug engages the target protein.", chemist: "Very low fup (<0.01) compresses free Cmax/Ctrough and raises dose." },
    { id: "cns_bbb_kpuu", label: "CNS Barrier (BBB Kp,uu)", score: roundN(clamp(kpuu * 115, 8, 96), 1), metric: `Kp,uu ${kpuu.toFixed(2)}`, plain: "Compares free drug level in brain versus blood plasma.", chemist: "Target Kp,uu >= 0.30 for CNS programs." },
  ].map((b) => ({ ...b, status: statusOf(b.score) }));
  const weakest = barriers.reduce((a, b) => (b.score < a.score ? b : a), barriers[0]);
  const allometry = (
    [
      ["Mouse", 0.02, 12.3],
      ["Rat", 0.25, 6.2],
      ["Dog", 10.0, 1.8],
      ["Human", 70.0, 1.0],
    ] as const
  ).map(([species, wt, km]) => {
    const cl = clLHr * Math.pow(wt / 70, 0.75);
    const vss = vssL * (wt / 70);
    return {
      species,
      weight_kg: wt,
      cl_l_hr: roundN(cl, wt < 1 ? 4 : 2),
      cl_ml_min_kg: roundN((cl * 1000 / 60) / wt, 2),
      vss_l: roundN(vss, wt < 1 ? 3 : 1),
      half_life_hr: roundN((0.693 * vss) / Math.max(1e-5, cl), 2),
      hed_factor: roundN(1 / km, 3),
    };
  });
  const hedMgKg = ratNoael * (6 / 37);
  const mrsdMg = (hedMgKg * 70) / sf;
  return {
    name: prof.name,
    canonical_smiles: prof.canonical_smiles,
    route,
    regimen,
    target_organ: targetOrgan,
    ic50_nm: roundN(ic50Nm, 2),
    target_occupancy_pct: roundN(targetOcc, 1),
    kp_uu_brain: kpuu,
    fup_used: roundN(fup, 4),
    bioavailability_pct: roundN(baseRes.nca.bioavailability_pct, 1),
    predicted_dose_mg: predictedDoseMg,
    daily_dose_mg: roundN(dailyDoseMg, 1),
    cmax_free_nm: roundN(cmaxFreeNm, 2),
    ctrough_free_nm: roundN(ctroughFreeNm, 2),
    time_above_ic50_hr: roundN(tAbove50, 2),
    time_above_ic90_hr: roundN(tAbove90, 2),
    interval_hours: intervalHr,
    herg_ic50_nm: Math.round(hergIc50Nm),
    herg_source: hergIn > 0 ? "User IC50" : "ADMET-AI Est.",
    herg_margin_fold: hergMargin,
    herg_redfern_pass: hergMargin >= 30,
    dili_rule_of_two_flag: diliFlag,
    weakest_barrier: weakest.label,
    plain_summary: `Estimated ${regimen.toUpperCase()} ${route.replace("_", " ").toUpperCase()} dose is ${predictedDoseMg.toFixed(0)} mg for ${targetOcc.toFixed(0)}% trough ${targetOrgan} occupancy. Top bottleneck: ${weakest.label} (${weakest.status}).`,
    chemist_summary: `Free Cmax ${cmaxFreeNm.toFixed(1)} nM / Ctrough ${ctroughFreeNm.toFixed(1)} nM (T>IC50 ${tAbove50.toFixed(1)} h), hERG ${hergMargin.toFixed(1)}x, DILI Rule-of-2: ${diliFlag ? "FLAG" : "Pass"}.`,
    barriers,
    curve: tSS.map((t, i) => ({ time_hr: roundN(t, 2), cu_nm: roundN(cuNm[i], 2), occupancy_pct: roundN(occPct[i], 1) })),
    allometry,
    fih: {
      rat_noael_mg_kg: roundN(ratNoael, 2),
      safety_factor: roundN(sf, 1),
      hed_mg_kg: roundN(hedMgKg, 2),
      mrsd_mg: roundN(mrsdMg, 1),
      human_half_life_hr: roundN(halfLifeHr, 2),
      mrsd_to_eff_ratio: roundN(mrsdMg / Math.max(0.1, predictedDoseMg), 2),
    },
  };
}

export function simulatePharmaPopulationsLocal(
  prof: CompoundProfileResponse,
  params: Record<string, any>
): PharmaPopulationsResponse {
  const priors = prof.admet?.pbpk_priors ?? {};
  const doseMg = clamp(Number(params.dose_mg ?? 100), 1, 5000);
  const route = ["oral", "iv_bolus", "iv_infusion", "sc_depot", "im_depot"].includes(String(params.route))
    ? String(params.route)
    : "oral";
  const regimen = ["single", "qd", "bid"].includes(String(params.regimen)) ? String(params.regimen) : "single";
  const intervalHr = regimen === "bid" ? 12 : 24;
  const numDoses = regimen === "single" ? 1 : regimen === "qd" ? 5 : 6;
  const simHr = regimen === "single" ? clamp(Number(params.sim_hours ?? 24), 6, 168) : regimen === "qd" ? 120 : 72;
  const nVirtual = clamp(Math.round(Number(params.cohort_size ?? 100)), 25, 250);
  const baseParams: LocalPbpkParams = { dose_mg: doseMg, route, interval_hours: intervalHr, num_doses: numDoses, sim_hours: simHr, body_weight_kg: 70, _skip_baseline: true };
  const baseRes = simulatePbpkLocal(baseParams, prof, priors);
  const baseCmax = Math.max(1e-3, baseRes.nca.cmax_ng_ml);
  const baseAuc = Math.max(1e-3, baseRes.nca.auc_0_t_ng_hr_ml);
  const tGrid = Array.from({ length: 80 }, (_, i) => (i / 79) * simHr);
  const cAnchor = linearInterp(tGrid, baseRes.time_hr, baseRes.plasma_ng_ml);

  // Deterministic Box-Muller LCG for standalone reproducible cohort ribbons
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed + 1) / 4294967297;
  };
  const norm = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());

  const mat: number[][] = [];
  for (let i = 0; i < nVirtual; i++) {
    const fE = Math.exp(0.15 * norm());
    const clE = Math.exp(0.34 * norm());
    const vE = Math.exp(0.22 * norm());
    const bwE = Math.exp(0.16 * norm());
    const stretch = clE / vE;
    const amp = fE / (vE * bwE);
    const warped = tGrid.map((t) => t * stretch);
    const row = linearInterp(warped, baseRes.time_hr, baseRes.plasma_ng_ml).map((v) => v * amp);
    mat.push(row);
  }
  const pct = (arr: number[], p: number) => {
    const s = [...arr].sort((a, b) => a - b);
    const pos = ((s.length - 1) * p) / 100;
    const lo = Math.floor(pos);
    return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (pos - lo);
  };
  const curve = tGrid.map((t, j) => {
    const col = mat.map((r) => r[j]);
    const med = pct(col, 50);
    const fix = med > 1e-6 ? cAnchor[j] / med : 1;
    return {
      time_hr: roundN(t, 2),
      p5: roundN(pct(col, 5) * fix, 2),
      p25: roundN(pct(col, 25) * fix, 2),
      p50: roundN(cAnchor[j], 2),
      p75: roundN(pct(col, 75) * fix, 2),
      p95: roundN(pct(col, 95) * fix, 2),
    };
  });
  const cmaxArr = mat.map((r) => Math.max(...r));
  const aucArr = mat.map((r) => trapezoid(r, tGrid));
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const std = (a: number[]) => {
    const m = mean(a);
    return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
  };
  const mec = Number(params.mec_ng_ml) > 0 ? Number(params.mec_ng_ml) : roundN(baseCmax * 0.2, 1);
  const mtc = Number(params.mtc_ng_ml) > 0 ? Number(params.mtc_ng_ml) : roundN(baseCmax * 1.45, 1);
  let inWin = 0;
  let sub = 0;
  let supra = 0;
  for (let i = 0; i < nVirtual; i++) {
    const cavg = aucArr[i] / Math.max(1e-6, simHr);
    if (cavg < mec) sub++;
    if (cmaxArr[i] > mtc) supra++;
    if (cavg >= mec && cmaxArr[i] <= mtc) inWin++;
  }
  const popSpecs: [string, string, string, Partial<LocalPbpkParams>][] = [
    ["healthy", "Healthy Adult (70 kg)", "Reference", {}],
    ["pediatric", "Pediatric (~7 yr, 25 kg)", "Age", { body_weight_kg: 25 }],
    ["elderly", "Elderly (75 yr)", "Age", { body_weight_kg: 66, renal_impairment: "mild", cl_int_ul_min_mg: Number(baseRes.inputs_used.cl_int_ul_min_mg) * 0.8 }],
    ["obese", "Obese (110 kg)", "Body Size", { body_weight_kg: 110 }],
    ["cyp_pm", "CYP2D6 / 3A4 Poor Metabolizer", "Pharmacogenomics", { ddi_mode: "cyp_strong_inhibitor" }],
    ["child_pugh_b", "Child-Pugh B (Mod. Hepatic)", "Organ Impairment", { hepatic_impairment: "child_pugh_b" }],
    ["ckd_3_4", "CKD Stage 3–4 (Mod.–Sev. Renal)", "Organ Impairment", { renal_impairment: "severe" }],
  ];
  const populations = popSpecs.map(([id, label, category, ov]) => {
    const r = Object.keys(ov).length === 0 ? baseRes : simulatePbpkLocal({ ...baseParams, ...ov }, prof, priors);
    const aucFold = r.nca.auc_0_t_ng_hr_ml / baseAuc;
    const cmaxFold = r.nca.cmax_ng_ml / baseCmax;
    let risk = "Normal";
    let guidance = "Standard labeled dose";
    if (id !== "healthy") {
      if (aucFold >= 2 || cmaxFold >= 2) {
        risk = "High Exposure";
        guidance = `Reduce dose ~${Math.round(doseMg / Math.max(1.5, aucFold))} mg or extend interval`;
      } else if (aucFold >= 1.35) {
        risk = "Caution";
        guidance = `Monitor toxicity; consider ~${Math.round(doseMg / aucFold)} mg`;
      } else if (aucFold <= 0.65) {
        risk = "Low Exposure";
        guidance = `May under-expose; evaluate ~${Math.round(doseMg / Math.max(0.35, aucFold))} mg`;
      } else {
        guidance = "No major adjustment expected";
      }
    }
    return {
      id,
      label,
      category,
      cmax_ng_ml: roundN(r.nca.cmax_ng_ml, 1),
      auc_ng_hr_ml: roundN(r.nca.auc_0_t_ng_hr_ml, 1),
      t_half_hr: r.nca.half_life_hr,
      auc_fold: roundN(aucFold, 2),
      cmax_fold: roundN(cmaxFold, 2),
      risk_flag: risk,
      dose_guidance: guidance,
    };
  });
  const aucCv = (100 * std(aucArr)) / Math.max(1e-6, mean(aucArr));
  const cmaxCv = (100 * std(cmaxArr)) / Math.max(1e-6, mean(cmaxArr));
  const top = populations.reduce((a, b) => (b.auc_fold > a.auc_fold ? b : a), populations[0]);
  return {
    name: prof.name,
    canonical_smiles: prof.canonical_smiles,
    route,
    regimen,
    dose_mg: roundN(doseMg, 1),
    sim_hours: roundN(simHr, 1),
    cohort_size: nVirtual,
    cmax_cv_pct: roundN(cmaxCv, 1),
    auc_cv_pct: roundN(aucCv, 1),
    mec_ng_ml: roundN(mec, 1),
    mtc_ng_ml: roundN(mtc, 1),
    pct_in_window: roundN((100 * inWin) / nVirtual, 1),
    pct_subtherapeutic: roundN((100 * sub) / nVirtual, 1),
    pct_supratherapeutic: roundN((100 * supra) / nVirtual, 1),
    cohort_curve: curve,
    populations,
    plain_summary: `Across ${nVirtual} simulated patients at ${doseMg.toFixed(0)} mg ${route.replace("_", " ").toUpperCase()}, ${roundN((100 * inWin) / nVirtual, 1)}% stay within ${mec.toFixed(1)}–${mtc.toFixed(1)} ng/mL.`,
    chemist_summary: `Inter-individual variability: AUC CV ${aucCv.toFixed(1)}%, Cmax CV ${cmaxCv.toFixed(1)}%. Highest shift: ${top.label} (${top.auc_fold}x AUC).`,
  };
}
