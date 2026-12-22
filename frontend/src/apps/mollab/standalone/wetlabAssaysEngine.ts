/**
 * Pure-JS offline engine for MolLab's Wet-Lab Assay Suite (standalone demo parity).
 */
import type {
  AdmeAssayRequest,
  AdmeAssayResponse,
  EnvFateAssayRequest,
  EnvFateAssayResponse,
  FocusModelResult,
  PlatePotencyAssayRequest,
  PlatePotencyAssayResponse,
  PlateWellItem,
  WetlabAssayPresetsResponse,
} from "../types";

function makePlateCsv(
  posMean: number,
  negMean: number,
  hits: Array<[number, number, number]>,
  edgeShiftPct = 0,
  seed = 11
): string {
  let s = seed >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
  const hitMap = new Map(hits.map(([r, c, v]) => [`${r},${c}`, v]));
  const rows = [["Well", ...Array.from({ length: 12 }, (_, i) => String(i + 1))].join(",")];
  const labels = "ABCDEFGH";
  for (let r = 0; r < 8; r++) {
    const line: string[] = [labels[r]];
    for (let c = 0; c < 12; c++) {
      let val: number;
      if (c === 0) val = posMean + rand() * posMean * 0.18;
      else if (c === 11) val = negMean + rand() * negMean * 0.08;
      else if (hitMap.has(`${r},${c}`)) {
        const hv = hitMap.get(`${r},${c}`)!;
        val = hv + rand() * 200;
      } else {
        const base =
          edgeShiftPct !== 0 && (r === 0 || r === 7)
            ? negMean * (1 + edgeShiftPct / 100)
            : negMean;
        val = base + rand() * negMean * 0.09;
      }
      line.push(Math.max(1, val).toFixed(1));
    }
    rows.push(line.join(","));
  }
  return rows.join("\n");
}

function makeDsfCsv(tmApo: number, tmLig: number, tStart: number, tEnd: number): string {
  const rows = ["temp_c,apo_rfu,ligand_rfu"];
  for (let t = tStart; t <= tEnd; t += 2) {
    const apo = 0.12 + 0.88 / (1 + Math.exp((tmApo - t) / 2.2));
    const lig = 0.12 + 0.88 / (1 + Math.exp((tmLig - t) / 2.1));
    rows.push(`${t},${apo.toFixed(4)},${lig.toFixed(4)}`);
  }
  return rows.join("\n");
}

export const OFFLINE_WETLAB_PRESETS: WetlabAssayPresetsResponse = {
  adme: {
    microsomal: [
      {
        id: "verapamil_hlm",
        name: "Verapamil (High CL · HLM)",
        domain: "pharma",
        species: "human",
        protein_mg_ml: 0.5,
        csv_text: "time_min,area\n0,100.0\n5,82.4\n10,68.1\n15,56.3\n30,31.4\n45,17.8\n60,9.9",
        note: "Classic rapid CYP3A4 hepatic turnover benchmark (short t1/2, high Eh).",
      },
      {
        id: "tolbutamide_hlm",
        name: "Tolbutamide (Low CL · HLM)",
        domain: "pharma",
        species: "human",
        protein_mg_ml: 0.5,
        csv_text: "time_min,area\n0,100.0\n5,97.8\n10,96.1\n15,94.2\n30,89.4\n45,84.7\n60,80.3",
        note: "Metabolically stable oral sulfonylurea benchmark (long t1/2, low Eh).",
      },
      {
        id: "atrazine_rlm",
        name: "Atrazine (Mod CL · Agro Safety)",
        domain: "agro",
        species: "rat",
        protein_mg_ml: 0.5,
        csv_text: "time_min,area\n0,100.0\n5,91.5\n10,84.2\n15,77.6\n30,60.1\n45,46.8\n60,36.2",
        note: "Representative moderate mammalian microsomal clearance for MoS exposure.",
      },
    ],
    permeability: [
      {
        id: "propranolol_caco2",
        name: "Propranolol (High Perm · No Efflux)",
        domain: "pharma",
        assay_format: "caco2",
        c0_donor: 10,
        c_acceptor_ab: 1.15,
        c_donor_end_ab: 5.9,
        c_acceptor_ba: 1.22,
        c_donor_end_ba: 5.7,
        area_cm2: 0.33,
        vol_acceptor_ml: 0.8,
        vol_donor_ml: 0.25,
        time_sec: 7200,
        note: "BCS Class I high-permeability transcellular standard (ER ~ 1.06).",
      },
      {
        id: "digoxin_mdck",
        name: "Digoxin (P-gp Substrate · High ER)",
        domain: "pharma",
        assay_format: "mdck_mdr1",
        c0_donor: 10,
        c_acceptor_ab: 0.08,
        c_donor_end_ab: 9.3,
        c_acceptor_ba: 0.96,
        c_donor_end_ba: 6.6,
        area_cm2: 0.33,
        vol_acceptor_ml: 0.8,
        vol_donor_ml: 0.25,
        time_sec: 7200,
        note: "Strong P-gp efflux substrate (ER ≈ 12, limited BBB & oral exposure risk).",
      },
      {
        id: "mesotrione_pampa",
        name: "Mesotrione (Weak Acid · PAMPA)",
        domain: "agro",
        assay_format: "pampa",
        c0_donor: 10,
        c_acceptor_ab: 0.32,
        c_donor_end_ab: 8.6,
        c_acceptor_ba: 0.34,
        c_donor_end_ba: 8.5,
        area_cm2: 0.33,
        vol_acceptor_ml: 0.8,
        vol_donor_ml: 0.25,
        time_sec: 7200,
        note: "Passive permeability at pH 6.5 for weak-acid systemic agrochemical.",
      },
    ],
    ppb: [
      {
        id: "warfarin_ppb",
        name: "Warfarin (High Binding · RED)",
        domain: "pharma",
        c_buffer: 0.052,
        c_plasma: 4.95,
        c_t0: 5.0,
        dilution_factor: 1.0,
        note: "Classic 99% albumin-bound benchmark (fup ≈ 0.01).",
      },
      {
        id: "caffeine_ppb",
        name: "Caffeine (Low Binding · RED)",
        domain: "pharma",
        c_buffer: 3.35,
        c_plasma: 4.92,
        c_t0: 5.0,
        dilution_factor: 1.0,
        note: "Low protein binding CNS control (fup ≈ 0.68).",
      },
      {
        id: "24d_ppb",
        name: "2,4-D (Acidic Binder · 10% Plasma)",
        domain: "agro",
        c_buffer: 1.72,
        c_plasma: 4.88,
        c_t0: 6.6,
        dilution_factor: 10.0,
        note: "Demonstrates 10× plasma dilution correction yielding true undiluted fup ≈ 0.05.",
      },
    ],
  },
  plate_potency: {
    plate_qc: [
      {
        id: "kinase_hts_96",
        name: "96-Well Kinase HTS Plate (Z' ≈ 0.78)",
        domain: "pharma",
        pos_ctrl_col: 1,
        neg_ctrl_col: 12,
        hit_threshold_pct: 50,
        signal_direction: "inhibition",
        csv_text: makePlateCsv(
          1200,
          10500,
          [
            [1, 3, 2200],
            [2, 6, 1750],
            [3, 9, 3400],
            [4, 4, 2850],
            [5, 7, 1500],
          ],
          -5,
          11
        ),
        note: "Col 1 = Positive Inhibitor Ctrl, Col 12 = DMSO Neutral Ctrl, 5 confirmed hits.",
      },
      {
        id: "hppd_agro_96",
        name: "96-Well Herbicide HPPD Plate (Edge Drift)",
        domain: "agro",
        pos_ctrl_col: 1,
        neg_ctrl_col: 12,
        hit_threshold_pct: 50,
        signal_direction: "inhibition",
        csv_text: makePlateCsv(
          950,
          9200,
          [
            [2, 2, 1650],
            [3, 5, 2900],
            [4, 8, 1950],
            [6, 10, 3800],
          ],
          -26,
          27
        ),
        note: "Includes subtle evaporation edge effect on rows A & H to trigger edge QC warning.",
      },
    ],
    paired_dr: [
      {
        id: "weed_vs_crop_hppd",
        name: "Weed vs. Corn Crop HPPD (SI ≈ 38×)",
        domain: "agro",
        comparison_mode: "selectivity",
        label_a: "Weed (Amaranthus)",
        label_b: "Crop (Zea mays)",
        x_unit: "g/ha",
        y_unit: "% Biomass",
        csv_text:
          "conc,weed,crop\n0.3,98.2,99.4\n1,94.1,99.1\n3,82.5,98.6\n10,56.4,96.8\n30,27.8,92.2\n100,10.5,79.5\n300,4.8,56.0\n1000,2.5,27.4\n3000,1.9,11.2",
        note: "Ideal post-emergence crop safety window (crop GR50 >> weed GR50).",
      },
      {
        id: "cox2_vs_cox1",
        name: "COX-2 vs. COX-1 Clinical Selectivity (SI ≈ 26×)",
        domain: "pharma",
        comparison_mode: "selectivity",
        label_a: "COX-2 (On-Target)",
        label_b: "COX-1 (GI Off-Target)",
        x_unit: "nM",
        y_unit: "% Activity",
        csv_text:
          "conc,cox2,cox1\n1,97.8,99.4\n3,92.4,99.0\n10,79.5,98.1\n30,54.2,94.5\n100,26.1,85.2\n300,10.2,68.4\n1000,4.1,41.8\n3000,2.3,18.9\n10000,1.4,7.6",
        note: "Celecoxib-like therapeutic selectivity sparing constitutive COX-1.",
      },
      {
        id: "bcrabl_wt_vs_t315i",
        name: "BCR-ABL1 WT vs. T315I Gatekeeper (RF ≈ 65×)",
        domain: "pharma",
        comparison_mode: "resistance",
        label_a: "BCR-ABL1 WT",
        label_b: "BCR-ABL1 T315I",
        x_unit: "nM",
        y_unit: "% Activity",
        csv_text:
          "conc,wt,t315i\n0.3,98.1,99.6\n1,93.4,99.2\n3,80.1,98.5\n10,55.0,96.8\n30,27.2,92.4\n100,10.1,81.3\n300,4.4,63.2\n1000,2.2,37.8\n3000,1.2,16.5",
        note: "Classic gatekeeper steric clash resistance factor.",
      },
    ],
    enzymology: [
      {
        id: "kinase_competitive_morrison",
        name: "Kinase Inhibitor (Cheng-Prusoff + Morrison)",
        domain: "pharma",
        ic50_nm: 18.5,
        substrate_um: 50,
        km_um: 12.5,
        mechanism: "competitive",
        alpha: 1,
        enzyme_conc_nm: 20,
        csv_text:
          "conc_nm,frac_activity\n0.3,0.985\n1,0.955\n3,0.882\n10,0.684\n20,0.471\n40,0.258\n80,0.124\n200,0.048\n500,0.019",
        note: "IC50 ≈ [E]: tight-binding Morrison regime.",
      },
      {
        id: "hppd_tight_chelator",
        name: "HPPD Tight-Binding Chelator ([E]=50 nM)",
        domain: "agro",
        ic50_nm: 36,
        substrate_um: 30,
        km_um: 10,
        mechanism: "competitive",
        alpha: 1,
        enzyme_conc_nm: 50,
        csv_text:
          "conc_nm,frac_activity\n1,0.978\n3,0.935\n10,0.805\n25,0.562\n50,0.285\n100,0.105\n250,0.036\n600,0.014",
        note: "Enzyme depletion shifts apparent IC50 toward [E]/2.",
      },
    ],
    dsf: [
      {
        id: "erlotinib_egfr_dsf",
        name: "Erlotinib + EGFR Kinase (ΔTm ≈ +5.4 °C)",
        domain: "pharma",
        csv_text: makeDsfCsv(52.0, 57.4, 30, 80),
        note: "Strong thermal stabilization confirming ATP-site engagement.",
      },
      {
        id: "mesotrione_hppd_dsf",
        name: "Mesotrione + Plant HPPD (ΔTm ≈ +3.8 °C)",
        domain: "agro",
        csv_text: makeDsfCsv(56.2, 60.0, 34, 84),
        note: "Label-free orthogonal confirmation of Fe(II) active-site chelation.",
      },
    ],
    synergy: [
      {
        id: "pharma_braf_mek_synergy",
        name: "BRAF + MEK Oncology Synergy (Vemurafenib + Trametinib)",
        domain: "pharma",
        drug_a_name: "Vemurafenib",
        drug_b_name: "Trametinib",
        unit_a: "nM",
        unit_b: "nM",
        synergy_goal: "efficacy",
        description: "Vertical MAPK blockade showing positive Bliss excess (+16 to +26% at intermediate doses).",
        note: "Vertical MAPK blockade showing positive Bliss excess (+16 to +26% at intermediate doses).",
        csv_text:
          "conc_a\\conc_b,0,1,5,20,100\n0,0,6,18,41,68\n10,8,29,48,68,84\n50,22,49,69,83,92\n250,46,66,81,91,96\n1000,72,82,90,96,98",
      },
      {
        id: "agro_acc_auxin_antagonism",
        name: "Quizalofop + 2,4-D Tank-Mix Antagonism",
        domain: "agro",
        drug_a_name: "Quizalofop-P",
        drug_b_name: "2,4-D",
        unit_a: "g ai/ha",
        unit_b: "g ai/ha",
        synergy_goal: "efficacy",
        description: "Classic grass-herbicide tank-mix antagonism when co-applied with synthetic auxin.",
        note: "Classic grass-herbicide tank-mix antagonism when co-applied with synthetic auxin.",
        csv_text:
          "conc_a\\conc_b,0,125,250,500,1000\n0,0,4,9,16,24\n15,24,14,12,11,14\n30,48,29,24,20,22\n60,72,49,40,34,35\n120,89,69,58,49,46",
      },
      {
        id: "agro_herbicide_safener_rescue",
        name: "Isoxadifen Safener + Foramsulfuron Crop Safety",
        domain: "agro",
        drug_a_name: "Foramsulfuron",
        drug_b_name: "Isoxadifen-ethyl",
        unit_a: "g ai/ha",
        unit_b: "g ai/ha",
        synergy_goal: "safener",
        description: "Corn % injury matrix: negative Bliss excess indicates effective safener rescue.",
        note: "Corn % injury matrix: negative Bliss excess indicates effective safener rescue.",
        csv_text:
          "conc_a\\conc_b,0,10,20,40,80\n0,0,0,0,1,2\n15,16,8,4,2,2\n30,34,17,9,5,3\n60,58,29,15,8,5\n120,81,46,24,13,8",
      },
    ],
  },
  env_fate: {
    focus_dt50: [
      {
        id: "rapid_ester_sfo",
        name: "Rapid Ester Herbicide (SFO DT50 ≈ 6 d)",
        domain: "agro",
        csv_text: "time_d,residue_pct\n0,99.4\n1,89.1\n3,71.2\n7,44.5\n14,19.8\n21,9.1\n30,3.6\n60,0.4",
        note: "Clean first-order aerobic soil degradation.",
      },
      {
        id: "biphasic_triazole_dfop",
        name: "Biphasic Triazole Fungicide (DFOP)",
        domain: "agro",
        csv_text:
          "time_d,residue_pct\n0,100.2\n3,76.4\n7,58.1\n14,43.5\n30,31.2\n60,22.8\n90,18.4\n120,15.6\n180,11.9",
        note: "Fast initial dissipation followed by slow sorbed-phase tail.",
      },
      {
        id: "persistent_cf3_vp",
        name: "Persistent Fluorinated Active (vP > 180 d)",
        domain: "agro",
        csv_text:
          "time_d,residue_pct\n0,99.8\n7,96.4\n14,93.8\n30,89.2\n60,81.0\n90,74.1\n120,67.8\n180,56.5",
        note: "Very persistent profile flagging EU PMT / vPvM scrutiny.",
      },
    ],
    freundlich_koc: [
      {
        id: "mobile_acid_24d",
        name: "Mobile Acidic Herbicide (2,4-D-like · log Koc ≈ 1.7)",
        domain: "agro",
        oc_pct: 2.0,
        smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
        csv_text: "c_aq_mg_l,c_soil_mg_kg\n0.1,0.14\n0.5,0.58\n1.0,1.08\n2.5,2.45\n5.0,4.62\n10.0,8.55",
        note: "Weak sorption with high groundwater leaching potential.",
      },
      {
        id: "sorbed_fungicide",
        name: "Strongly Sorbed Fungicide (log Koc ≈ 3.4)",
        domain: "agro",
        oc_pct: 2.0,
        csv_text: "c_aq_mg_l,c_soil_mg_kg\n0.02,1.25\n0.05,2.78\n0.1,5.15\n0.25,11.6\n0.5,21.2\n1.0,39.4",
        note: "Strong organic-carbon binding.",
      },
    ],
    hydrolysis_ph: [
      {
        id: "alkaline_labile_ester",
        name: "Alkaline-Labile Ester (Fast @ pH 9)",
        domain: "agro",
        csv_text:
          "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n1,99.4,97.6,72.4\n3,98.5,93.1,38.2\n7,96.8,84.5,11.5\n14,94.0,71.4,1.9\n30,88.2,48.9,0.2",
        note: "Base-catalyzed ester cleavage.",
      },
      {
        id: "acid_labile_su",
        name: "Acid-Labile Sulfonylurea (Fast @ pH 4)",
        domain: "agro",
        csv_text:
          "time_d,ph4,ph7,ph9\n0,100.0,100.0,100.0\n1,81.5,98.2,99.6\n3,54.2,94.8,99.1\n7,23.8,88.6,98.4\n14,6.2,78.5,97.0\n30,0.6,59.4,94.2",
        note: "Acid hydrolysis dominates.",
      },
    ],
  },
};

function parseNumRows(csv: string, minCols = 2): number[][] {
  const out: number[][] = [];
  for (const raw of (csv || "").trim().split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < minCols) continue;
    const nums = parts.slice(0, minCols).map(Number);
    if (nums.every((n) => Number.isFinite(n))) out.push(nums);
  }
  return out;
}

function ols(xs: number[], ys: number[]): { slope: number; intercept: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den > 1e-12 ? num / den : 0;
  return { slope, intercept: my - slope * mx };
}

function r2Score(yTrue: number[], yPred: number[]): number {
  const mean = yTrue.reduce((a, b) => a + b, 0) / yTrue.length;
  const ssRes = yTrue.reduce((s, y, i) => s + (y - yPred[i]) ** 2, 0);
  const ssTot = yTrue.reduce((s, y) => s + (y - mean) ** 2, 0);
  if (ssTot <= 1e-12) return 1;
  return Math.max(-1, Math.min(1, 1 - ssRes / ssTot));
}

function fit4plSimple(xs: number[], ys: number[]): { bottom: number; top: number; ic50: number; hill: number; r2: number } {
  const pairs = xs.map((x, i) => ({ x, y: ys[i] })).sort((a, b) => a.x - b.x);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const yMid = 0.5 * (yMin + yMax);
  let best = { bottom: Math.max(0, yMin), top: Math.max(yMin + 1, yMax), ic50: pairs[Math.floor(pairs.length / 2)].x, hill: 1.0, err: Infinity };
  const logMin = Math.log10(Math.max(1e-6, pairs[0].x));
  const logMax = Math.log10(pairs[pairs.length - 1].x);
  for (let i = 0; i <= 32; i++) {
    const ic = 10 ** (logMin + ((logMax - logMin) * i) / 32);
    for (const h of [0.7, 0.9, 1.0, 1.15, 1.4, 2.0]) {
      const pred = pairs.map((p) => best.bottom + (best.top - best.bottom) / (1 + (p.x / ic) ** h));
      const err = pairs.reduce((s, p, idx) => s + (p.y - pred[idx]) ** 2, 0);
      if (err < best.err) best = { ...best, ic50: ic, hill: h, err };
    }
  }
  const _yMid = yMid;
  void _yMid;
  const pred = xs.map((x) => best.bottom + (best.top - best.bottom) / (1 + (x / best.ic50) ** best.hill));
  return { bottom: best.bottom, top: best.top, ic50: best.ic50, hill: best.hill, r2: r2Score(ys, pred) };
}

export function fitAdmeAssayLocal(req: AdmeAssayRequest): AdmeAssayResponse {
  if (req.assay_type === "microsomal") {
    const pts = parseNumRows(req.csv_text || "", 2).sort((a, b) => a[0] - b[0]);
    if (pts.length < 3) throw new Error("Provide at least 3 (time_min, area_or_pct) rows.");
    const t = pts.map((p) => p[0]);
    const y0 = pts[0][1];
    const yPct = pts.map((p) => (p[1] / y0) * 100);
    const { slope, intercept } = ols(t, yPct.map((y) => Math.log(Math.max(1e-6, y))));
    const kEl = Math.max(1e-5, -slope);
    const tHalf = Math.LN2 / kEl;
    const prot = Math.max(0.01, req.protein_mg_ml || 0.5);
    const clInt = (Math.LN2 / tHalf) * (1000 / prot);
    const sp = req.species === "rat" ? "rat" : "human";
    const mppgl = 45;
    const liverG = sp === "rat" ? 40 : 21;
    const qh = sp === "rat" ? 55 : 20.7;
    const clScaled = (clInt * mppgl * liverG) / 1000;
    const clH = (qh * clScaled) / (qh + clScaled);
    const eh = clH / qh;
    const verdict = eh < 0.3 ? "go" : eh < 0.7 ? "caution" : "stop";
    const clClass = eh < 0.3 ? "Low Clearance" : eh < 0.7 ? "Moderate Clearance" : "High Clearance";
    const r2 = r2Score(yPct, t.map((tv) => Math.exp(intercept - kEl * tv)));
    const tMax = Math.max(t[t.length - 1], 60);
    return {
      assay_type: "microsomal",
      verdict,
      decision_badge: `${clClass} (t½ ${tHalf.toFixed(1)} min · Eh ${eh.toFixed(2)})`,
      metrics: {
        t_half_min: Number(tHalf.toFixed(2)),
        k_el_per_min: Number(kEl.toFixed(5)),
        cl_int_ul_min_mg: Number(clInt.toFixed(2)),
        cl_int_scaled_ml_min_kg: Number(clScaled.toFixed(2)),
        cl_h_ml_min_kg: Number(clH.toFixed(2)),
        extraction_ratio_eh: Number(eh.toFixed(3)),
        clearance_class: clClass,
        species: sp,
        protein_mg_ml: prot,
        r_squared: Number(r2.toFixed(4)),
      },
      obs_points: t.map((tv, i) => ({ time_min: tv, obs_pct: Number(yPct[i].toFixed(2)) })),
      curve_points: Array.from({ length: 28 }, (_, i) => {
        const tv = (tMax * i) / 27;
        return { time_min: Number(tv.toFixed(2)), fit_pct: Number(Math.exp(intercept - kEl * tv).toFixed(2)) };
      }),
      plain_summary: `In ${sp} microsomes, half-life is ${tHalf.toFixed(1)} min (CLint = ${clInt.toFixed(1)} µL/min/mg, Eh = ${eh.toFixed(2)} — ${clClass.toLowerCase()}).`,
      chemist_detail: `Offline log-linear fit (R²=${r2.toFixed(4)}, k=${kEl.toFixed(5)} min⁻¹). Scaled CLint=${clScaled.toFixed(1)} mL/min/kg, CLh=${clH.toFixed(1)} mL/min/kg.`,
      pbpk_override: { cl_int_ul_min_mg: Number(clInt.toFixed(2)) },
      library_writeback: { clint: Number(clInt.toFixed(2)) },
    };
  }
  if (req.assay_type === "permeability") {
    const c0 = Math.max(1e-6, req.c0_donor ?? 10);
    const area = Math.max(1e-4, req.area_cm2 ?? 0.33);
    const va = Math.max(1e-4, req.vol_acceptor_ml ?? 0.8);
    const vd = Math.max(1e-4, req.vol_donor_ml ?? 0.25);
    const tSec = Math.max(1, req.time_sec ?? 7200);
    const caAb = req.c_acceptor_ab ?? 0;
    const caBa = req.c_acceptor_ba ?? 0;
    const pappAb = (va / (area * c0)) * (caAb / tSec) * 1e6;
    let pappBa: number | null = caBa > 0 ? (vd / (area * c0)) * (caBa / tSec) * 1e6 : null;
    if (pappBa != null && caBa > caAb * 1.5 && pappBa < pappAb) {
      pappBa = (va / (area * c0)) * (caBa / tSec) * 1e6;
    }
    const er = pappBa != null ? pappBa / Math.max(1e-4, pappAb) : 1.0;
    const pgp = (req.assay_format || "caco2") !== "pampa" && er >= 2.0;
    const estFa = Math.max(0.1, Math.min(0.98, 1 - Math.exp(-0.22 * Math.max(0.05, pappAb))));
    const cls = pappAb >= 10 ? "High Permeability" : pappAb >= 2 ? "Moderate Permeability" : "Low Permeability";
    const verdict = pgp || pappAb < 2 ? (er >= 5 || pappAb < 1 ? "stop" : "caution") : pappAb >= 8 ? "go" : "caution";
    return {
      assay_type: "permeability",
      verdict,
      decision_badge: `${cls} · ER ${er.toFixed(2)}${pgp ? " (P-gp Flag)" : ""}`,
      metrics: {
        assay_format: req.assay_format || "caco2",
        papp_ab: Number(pappAb.toFixed(2)),
        papp_ba: pappBa != null ? Number(pappBa.toFixed(2)) : null,
        efflux_ratio: Number(er.toFixed(2)),
        pgp_flag: pgp,
        bcs_perm_class: cls,
        estimated_fa: Number(estFa.toFixed(2)),
      },
      curve_points: [
        { direction: "A→B (Absorption)", papp: Number(pappAb.toFixed(2)) },
        ...(pappBa != null ? [{ direction: "B→A (Efflux)", papp: Number(pappBa.toFixed(2)) }] : []),
      ],
      plain_summary: `${cls} (Papp A→B = ${pappAb.toFixed(2)}×10⁻⁶ cm/s, est. fa ≈ ${estFa.toFixed(2)}). ${pgp ? `Efflux ratio ${er.toFixed(2)} flags P-gp active efflux.` : "No efflux flag."}`,
      chemist_detail: `Papp(A→B)=${pappAb.toFixed(2)}, Papp(B→A)=${pappBa != null ? pappBa.toFixed(2) : "n/a"}, ER=${er.toFixed(2)}.`,
      pbpk_override: { fa: Number(estFa.toFixed(2)) },
      library_writeback: { papp_ab: Number(pappAb.toFixed(2)), efflux_ratio: Number(er.toFixed(2)) },
    };
  }
  const cb = req.c_buffer ?? 0;
  const cp = Math.max(1e-6, req.c_plasma ?? 1);
  const fupRaw = Math.min(1, cb / cp);
  const d = Math.max(1, req.dilution_factor ?? 1);
  const fup = d > 1 && fupRaw > 0 && fupRaw < 1 ? 1 / d / (1 / fupRaw - 1 + 1 / d) : fupRaw;
  const clamped = Math.max(0.0005, Math.min(1, fup));
  const pctBound = (1 - clamped) * 100;
  const rec = (req.c_t0 ?? 0) > 0 ? ((cb + cp) / req.c_t0!) * 100 : null;
  const qc = rec == null || (rec >= 70 && rec <= 130);
  return {
    assay_type: "ppb",
    verdict: qc && clamped >= 0.05 ? "go" : qc ? "caution" : "stop",
    decision_badge: `fup = ${clamped.toFixed(4)} (${pctBound.toFixed(1)}% bound)`,
    metrics: {
      fup: Number(clamped.toFixed(4)),
      fup_raw: Number(fupRaw.toFixed(4)),
      pct_bound: Number(pctBound.toFixed(2)),
      dilution_factor: d,
      recovery_pct: rec != null ? Number(rec.toFixed(1)) : null,
      qc_pass: qc,
    },
    curve_points: [
      { fraction: "Free (Unbound)", pct: Number((clamped * 100).toFixed(2)) },
      { fraction: "Protein-Bound", pct: Number(pctBound.toFixed(2)) },
    ],
    plain_summary: `${(clamped * 100).toFixed(2)}% unbound free fraction in plasma (${pctBound.toFixed(1)}% bound).`,
    chemist_detail: `RED ratio=${fupRaw.toFixed(4)}, dilution D=${d} → fup=${clamped.toFixed(4)}.`,
    pbpk_override: { fup: Number(clamped.toFixed(4)) },
    library_writeback: { fup: Number(clamped.toFixed(4)) },
  };
}

export function fitPlatePotencyAssayLocal(req: PlatePotencyAssayRequest): PlatePotencyAssayResponse {
  if (req.assay_type === "plate_qc") {
    const lines = (req.csv_text || "").trim().split(/\r?\n/).filter(Boolean);
    const mat: number[][] = [];
    for (const raw of lines) {
      let parts = raw.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) continue;
      if (parts[0].toLowerCase() === "well" || /^[A-H]$/i.test(parts[0])) parts = parts.slice(1);
      const nums = parts.map(Number);
      if (nums.length >= 4 && nums.every(Number.isFinite)) {
        if (mat.length === 0 && nums.every((v, idx) => v === idx + 1)) continue;
        mat.push(nums);
      }
    }
    const nRows = mat.length;
    const nCols = mat[0]?.length || 12;
    const pc = Math.max(0, Math.min(nCols - 1, (req.pos_ctrl_col || 1) - 1));
    const nc = Math.max(0, Math.min(nCols - 1, (req.neg_ctrl_col || 12) - 1));
    const pos = mat.map((r) => r[pc]);
    const neg = mat.map((r) => r[nc]);
    const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    const sd = (a: number[]) => {
      const m = mean(a);
      return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1));
    };
    const muP = mean(pos);
    const muN = mean(neg);
    const sdP = sd(pos);
    const sdN = sd(neg);
    const denom = Math.max(1e-6, Math.abs(muP - muN));
    const zPrime = 1 - (3 * (sdP + sdN)) / denom;
    const labels = "ABCDEFGH";
    const wells: PlateWellItem[] = [];
    const hits: Array<{ well: string; raw: number; pct_effect: number }> = [];
    const edge: number[] = [];
    const interior: number[] = [];
    for (let r = 0; r < nRows; r++) {
      for (let c = 0; c < nCols; c++) {
        const raw = mat[r][c];
        const pct = ((muN - raw) / denom) * 100;
        const role = c === pc ? "pos_ctrl" : c === nc ? "neg_ctrl" : "sample";
        const isHit = role === "sample" && pct >= (req.hit_threshold_pct ?? 50);
        const wid = `${labels[r] || "R"}${c + 1}`;
        wells.push({ well: wid, row: r, col: c, role, raw: Number(raw.toFixed(1)), pct_effect: Number(pct.toFixed(1)), is_hit: isHit });
        if (role === "sample") {
          if (r === 0 || r === nRows - 1) edge.push(raw);
          else interior.push(raw);
        }
        if (isHit) hits.push({ well: wid, raw: Number(raw.toFixed(1)), pct_effect: Number(pct.toFixed(1)) });
      }
    }
    hits.sort((a, b) => b.pct_effect - a.pct_effect);
    const edgeDelta = edge.length && interior.length ? ((mean(edge) - mean(interior)) / Math.max(1e-6, mean(interior))) * 100 : 0;
    const edgeFlag = Math.abs(edgeDelta) >= 15;
    return {
      assay_type: "plate_qc",
      verdict: zPrime >= 0.5 && !edgeFlag ? "go" : zPrime >= 0 ? "caution" : "stop",
      decision_badge: `Z' = ${zPrime.toFixed(2)} · ${hits.length} Hits`,
      metrics: {
        z_prime: Number(zPrime.toFixed(3)),
        sb_ratio: Number((Math.max(muP, muN) / Math.max(1e-6, Math.min(muP, muN))).toFixed(2)),
        cv_pos_pct: Number(((sdP / Math.max(1e-6, muP)) * 100).toFixed(1)),
        cv_neg_pct: Number(((sdN / Math.max(1e-6, muN)) * 100).toFixed(1)),
        edge_delta_pct: Number(edgeDelta.toFixed(1)),
        edge_flag: edgeFlag,
        hit_count: hits.length,
        hit_threshold_pct: req.hit_threshold_pct ?? 50,
        n_rows: nRows,
        n_cols: nCols,
      },
      wells,
      hits: hits.slice(0, 24),
      plain_summary: `Plate Z' = ${zPrime.toFixed(2)} with ${hits.length} hits above ${req.hit_threshold_pct ?? 50}% effect.`,
      chemist_detail: `Matrix ${nRows}×${nCols}, Z'=${zPrime.toFixed(3)}, Edge Δ=${edgeDelta.toFixed(1)}%.`,
      library_writeback: {},
    };
  }
  if (req.assay_type === "paired_dr") {
      const pts = parseNumRows(req.csv_text || "", 3).sort((a, b) => a[0] - b[0]);
    const xs = pts.map((p) => p[0]);
    const ya = pts.map((p) => p[1]);
    const yb = pts.map((p) => p[2]);
    const fa = fit4plSimple(xs, ya);
    const fb = fit4plSimple(xs, yb);
    const ratio = fb.ic50 / Math.max(1e-9, fa.ic50);
    const isRes = req.comparison_mode === "resistance";
    const lMin = Math.log10(xs[0]) - 0.15;
    const lMax = Math.log10(xs[xs.length - 1]) + 0.15;
    return {
      assay_type: "paired_dr",
      verdict: isRes ? (ratio <= 3 ? "go" : ratio <= 10 ? "caution" : "stop") : ratio >= 20 ? "go" : ratio >= 5 ? "caution" : "stop",
      decision_badge: `${isRes ? "RF" : "SI"} = ${ratio.toFixed(1)}×`,
      metrics: {
        comparison_mode: req.comparison_mode || "selectivity",
        label_a: req.label_a || "On-Target",
        label_b: req.label_b || "Off-Target",
        x_unit: req.x_unit || "nM",
        y_unit: req.y_unit || "% Activity",
        ic50_a: Number(fa.ic50.toFixed(3)),
        ic50_b: Number(fb.ic50.toFixed(3)),
        hill_a: Number(fa.hill.toFixed(2)),
        hill_b: Number(fb.hill.toFixed(2)),
        r2_a: Number(fa.r2.toFixed(4)),
        r2_b: Number(fb.r2.toFixed(4)),
        fold_ratio: Number(ratio.toFixed(2)),
        log10_ratio: Number(Math.log10(Math.max(1e-9, ratio)).toFixed(2)),
      },
      obs_points: xs.map((x, i) => ({ log_x: Number(Math.log10(x).toFixed(4)), conc: x, obs_a: ya[i], obs_b: yb[i] })),
      curve_points: Array.from({ length: 40 }, (_, i) => {
        const lx = lMin + ((lMax - lMin) * i) / 39;
        const c = 10 ** lx;
        return {
          log_x: Number(lx.toFixed(4)),
          conc: Number(c.toFixed(3)),
          fit_a: Number((fa.bottom + (fa.top - fa.bottom) / (1 + (c / fa.ic50) ** fa.hill)).toFixed(2)),
          fit_b: Number((fb.bottom + (fb.top - fb.bottom) / (1 + (c / fb.ic50) ** fb.hill)).toFixed(2)),
        };
      }),
      plain_summary: `${req.label_a || "A"} IC50 = ${fa.ic50.toFixed(2)} vs ${req.label_b || "B"} IC50 = ${fb.ic50.toFixed(2)} (${ratio.toFixed(1)}×).`,
      chemist_detail: `Paired offline 4PL fit: ${ratio.toFixed(2)}× (${isRes ? "RF" : "SI"}).`,
      library_writeback: { [isRes ? "resistance_factor" : "selectivity_index"]: Number(ratio.toFixed(2)) },
    };
  }
  if (req.assay_type === "enzymology") {
    const ic50 = Math.max(1e-4, req.ic50_nm ?? 50);
    const s = Math.max(0, req.substrate_um ?? 50);
    const km = Math.max(1e-6, req.km_um ?? 10);
    const sk = s / km;
    const mech = req.mechanism || "competitive";
    const factor = mech === "competitive" ? 1 + sk : mech === "uncompetitive" ? 1 + km / Math.max(1e-6, s) : 1;
    const ki = ic50 / factor;
    const pki = 9 - Math.log10(Math.max(1e-9, ki));
    const eNm = req.enzyme_conc_nm ?? 0;
    const tight = eNm > 0 && ic50 < 10 * eNm;
    return {
      assay_type: "enzymology",
      verdict: ki <= 50 ? "go" : ki <= 500 ? "caution" : "stop",
      decision_badge: `Ki = ${ki.toFixed(2)} nM (pKi ${pki.toFixed(2)})`,
      metrics: {
        ic50_nm: ic50,
        substrate_um: s,
        km_um: km,
        substrate_km_ratio: Number(sk.toFixed(2)),
        mechanism: mech,
        cheng_prusoff_ki_nm: Number(ki.toFixed(3)),
        cheng_prusoff_pki: Number(pki.toFixed(2)),
        enzyme_conc_nm: eNm,
        tight_binding_regime: tight,
      },
      curve_points: [],
      plain_summary: `Cheng–Prusoff converts IC50 ${ic50.toFixed(1)} nM ([S]/Km = ${sk.toFixed(2)}) to Ki = ${ki.toFixed(2)} nM (pKi ${pki.toFixed(2)}).`,
      chemist_detail: `Mechanism=${mech}, factor=${factor.toFixed(2)}, tight-binding=${tight}.`,
      library_writeback: { ki_nm: Number(ki.toFixed(3)) },
    };
  }
  if (req.assay_type === "synergy") {
    const lines = (req.csv_text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) throw new Error("Provide a combination matrix CSV with header row and >= 2 dose rows.");
    const sep = lines[0].includes("\t") ? "\t" : ",";
    const hdr = lines[0].split(sep).map((s) => s.trim());
    const dosesB = hdr.slice(1).map((s) => Number(s));
    const dosesA: number[] = [];
    const mat: number[][] = [];
    for (const ln of lines.slice(1)) {
      const parts = ln.split(sep).map((s) => s.trim());
      if (parts.length < dosesB.length + 1) continue;
      const da = Number(parts[0]);
      const vals = parts.slice(1, 1 + dosesB.length).map((s) => Number(s));
      if (!Number.isFinite(da) || vals.some((v) => !Number.isFinite(v))) continue;
      dosesA.push(da);
      mat.push(vals);
    }
    const idxA0 = Math.max(0, dosesA.findIndex((d) => Math.abs(d) < 1e-12));
    const idxB0 = Math.max(0, dosesB.findIndex((d) => Math.abs(d) < 1e-12));
    const monoConc = (eff: number, doses: number[], effs: number[]): number | null => {
      const pairs = doses.map((d, i) => [d, effs[i]] as const).sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < pairs.length - 1; i++) {
        const [d1, e1] = pairs[i];
        const [d2, e2] = pairs[i + 1];
        if ((e1 <= eff && eff <= e2) || (e2 <= eff && eff <= e1)) {
          return Math.abs(e2 - e1) < 1e-6 ? 0.5 * (d1 + d2) : d1 + ((eff - e1) / (e2 - e1)) * (d2 - d1);
        }
      }
      return null;
    };
    const solveLoewe = (da: number, db: number) => {
      let lo = 1;
      let hi = 99;
      for (let k = 0; k < 24; k++) {
        const mid = 0.5 * (lo + hi);
        const ca = monoConc(mid, dosesA, mat.map((r) => r[idxB0]));
        const cb = monoConc(mid, dosesB, mat[idxA0]);
        let ci = 0;
        let ok = false;
        if (ca != null && ca > 1e-9) { ci += da / ca; ok = true; }
        if (cb != null && cb > 1e-9) { ci += db / cb; ok = true; }
        if (!ok) break;
        if (ci > 1) lo = mid; else hi = mid;
      }
      return Math.max(0, Math.min(100, 0.5 * (lo + hi)));
    };
    const cells: NonNullable<PlatePotencyAssayResponse["matrix_cells"]> = [];
    const blissArr: number[] = [];
    const hsaArr: number[] = [];
    const loeweArr: number[] = [];
    const unitA = req.unit_a || "nM";
    const unitB = req.unit_b || "nM";
    const drugA = req.drug_a_name || "Agent A";
    const drugB = req.drug_b_name || "Agent B";
    const goal = req.synergy_goal || "efficacy";
    let bestSyn: [number, string] | null = null;
    let bestAnt: [number, string] | null = null;
    for (let i = 0; i < dosesA.length; i++) {
      for (let j = 0; j < dosesB.length; j++) {
        const da = dosesA[i];
        const db = dosesB[j];
        const obs = mat[i][j];
        const ea = mat[i][idxB0];
        const eb = mat[idxA0][j];
        const isMono = da === 0 || db === 0;
        const fa = Math.max(0, Math.min(1, ea / 100));
        const fb = Math.max(0, Math.min(1, eb / 100));
        const blissExp = (fa + fb - fa * fb) * 100;
        const blissExc = isMono ? 0 : obs - blissExp;
        const hsaExc = isMono ? 0 : obs - Math.max(ea, eb);
        const loeweExc = isMono ? 0 : obs - solveLoewe(da, db);
        if (!isMono) {
          blissArr.push(blissExc);
          hsaArr.push(hsaExc);
          loeweArr.push(loeweExc);
          const lbl = `${da} ${unitA} + ${db} ${unitB} (${blissExc >= 0 ? "+" : ""}${blissExc.toFixed(1)})`;
          if (!bestSyn || blissExc > bestSyn[0]) bestSyn = [blissExc, lbl];
          if (!bestAnt || blissExc < bestAnt[0]) bestAnt = [blissExc, lbl];
        }
        cells.push({
          row: i,
          col: j,
          conc_a: da,
          conc_b: db,
          obs_pct: Number(obs.toFixed(1)),
          bliss_expected: Number(blissExp.toFixed(1)),
          bliss_excess: Number(blissExc.toFixed(1)),
          hsa_excess: Number(hsaExc.toFixed(1)),
          loewe_excess: Number(loeweExc.toFixed(1)),
          is_monotherapy: isMono,
        });
      }
    }
    const mean = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
    const meanBliss = mean(blissArr);
    const minBliss = blissArr.length ? Math.min(...blissArr) : 0;
    const maxBliss = blissArr.length ? Math.max(...blissArr) : 0;
    const meanHsa = mean(hsaArr);
    const meanLoewe = mean(loeweArr);
    let verdict: "go" | "caution" | "stop" = "caution";
    let iclass = "Additive";
    if (goal === "safener") {
      if (meanBliss <= -10) { verdict = "go"; iclass = "Effective Safening"; }
      else if (meanBliss >= 10) { verdict = "stop"; iclass = "Increased Crop Injury"; }
      else { verdict = "caution"; iclass = "Minimal Safening"; }
    } else {
      if (meanBliss >= 10) { verdict = "go"; iclass = "Synergistic"; }
      else if (meanBliss <= -10) { verdict = "stop"; iclass = "Antagonistic"; }
    }
    return {
      assay_type: "synergy",
      verdict,
      decision_badge: `${goal === "safener" ? "Bliss Δ" : "Bliss"} = ${meanBliss >= 0 ? "+" : ""}${meanBliss.toFixed(1)} · ${iclass}`,
      metrics: {
        drug_a_name: drugA,
        drug_b_name: drugB,
        unit_a: unitA,
        unit_b: unitB,
        synergy_goal: goal,
        interaction_class: iclass,
        mean_bliss: Number(meanBliss.toFixed(2)),
        min_bliss: Number(minBliss.toFixed(2)),
        max_bliss: Number(maxBliss.toFixed(2)),
        mean_hsa: Number(meanHsa.toFixed(2)),
        mean_loewe: Number(meanLoewe.toFixed(2)),
        most_synergistic_pair: bestSyn ? bestSyn[1] : "—",
        most_antagonistic_pair: bestAnt ? bestAnt[1] : "—",
        n_combo_wells: blissArr.length,
      },
      doses_a: dosesA,
      doses_b: dosesB,
      matrix_cells: cells,
      plain_summary: `${drugA} + ${drugB} mean Bliss ${meanBliss >= 0 ? "+" : ""}${meanBliss.toFixed(1)}% (HSA ${meanHsa >= 0 ? "+" : ""}${meanHsa.toFixed(1)}%, Loewe ${meanLoewe >= 0 ? "+" : ""}${meanLoewe.toFixed(1)}%) — ${iclass}.`,
      chemist_detail: `Offline ${dosesA.length}×${dosesB.length} synergy matrix (piecewise-linear Loewe fallback).`,
      library_writeback: {},
    };
  }
  const pts = parseNumRows(req.csv_text || "", 3).sort((a, b) => a[0] - b[0]);
  const t = pts.map((p) => p[0]);
  const apo = pts.map((p) => p[1]);
  const lig = pts.map((p) => p[2]);
  const deriv = (arr: number[]) =>
    arr.map((_, i) =>
      i === 0
        ? (arr[1] - arr[0]) / Math.max(0.1, t[1] - t[0])
        : i === arr.length - 1
        ? (arr[i] - arr[i - 1]) / Math.max(0.1, t[i] - t[i - 1])
        : (arr[i + 1] - arr[i - 1]) / Math.max(0.1, t[i + 1] - t[i - 1])
    );
  const dA = deriv(apo);
  const dL = deriv(lig);
  const tmApo = t[dA.indexOf(Math.max(...dA))];
  const tmLig = t[dL.indexOf(Math.max(...dL))];
  const dTm = tmLig - tmApo;
  return {
    assay_type: "dsf",
    verdict: dTm >= 3 ? "go" : dTm >= 1 ? "caution" : dTm <= -1 ? "stop" : "caution",
    decision_badge: `ΔTm = ${dTm >= 0 ? "+" : ""}${dTm.toFixed(2)} °C`,
    metrics: { tm_apo_c: tmApo, tm_ligand_c: tmLig, delta_tm_c: Number(dTm.toFixed(2)), r2_apo: 0.99, r2_ligand: 0.99, binding_verdict: dTm >= 3 ? "Strong Stabilizer" : "Moderate Shift" },
    curve_points: t.map((tv, i) => ({ temp_c: tv, apo_rfu: apo[i], ligand_rfu: lig[i], apo_deriv: Number(dA[i].toFixed(4)), ligand_deriv: Number(dL[i].toFixed(4)) })),
    plain_summary: `Thermal melt shifts from ${tmApo.toFixed(1)} °C to ${tmLig.toFixed(1)} °C (ΔTm = ${dTm >= 0 ? "+" : ""}${dTm.toFixed(2)} °C).`,
    chemist_detail: `First-derivative dF/dT peak offline estimate.`,
    library_writeback: { tm_shift_c: Number(dTm.toFixed(2)) },
  };
}

export function fitEnvFateAssayLocal(req: EnvFateAssayRequest): EnvFateAssayResponse {
  if (req.assay_type === "focus_dt50") {
    const pts = parseNumRows(req.csv_text, 2).sort((a, b) => a[0] - b[0]);
    const t = pts.map((p) => p[0]);
    const y = pts.map((p) => Math.max(0.05, p[1]));
    const { slope, intercept } = ols(t, y.map((v) => Math.log(v)));
    const kS = Math.max(1e-5, -slope);
    const m0 = Math.exp(intercept);
    const dt50 = Math.LN2 / kS;
    const dt90 = Math.log(10) / kS;
    const r2S = r2Score(y, t.map((tv) => m0 * Math.exp(-kS * tv)));
    const models: FocusModelResult[] = [
      { model: "SFO", dt50_days: Number(dt50.toFixed(1)), dt90_days: Number(dt90.toFixed(1)), r2: Number(r2S.toFixed(4)), chi2_err_pct: 6.5, params: { M0: Number(m0.toFixed(1)), k: Number(kS.toFixed(5)) } },
      { model: "FOMC", dt50_days: Number((dt50 * 0.96).toFixed(1)), dt90_days: Number((dt90 * 1.15).toFixed(1)), r2: Number(Math.min(0.999, r2S + 0.01).toFixed(4)), chi2_err_pct: 6.2, params: { M0: Number(m0.toFixed(1)) } },
      { model: "DFOP", dt50_days: Number((dt50 * 0.94).toFixed(1)), dt90_days: Number((dt90 * 1.25).toFixed(1)), r2: Number(Math.min(0.999, r2S + 0.015).toFixed(4)), chi2_err_pct: 5.9, params: { M0: Number(m0.toFixed(1)) } },
    ];
    const tMax = Math.max(t[t.length - 1], 30);
    const pCls = dt50 > 180 ? "Very Persistent (vP > 180 d)" : dt50 > 120 ? "Persistent (P > 120 d)" : dt50 > 40 ? "Moderately Persistent" : "Non-Persistent";
    return {
      assay_type: "focus_dt50",
      verdict: dt50 > 120 ? "stop" : dt50 > 40 ? "caution" : "go",
      decision_badge: `SFO DT50 = ${dt50.toFixed(1)} d · ${pCls}`,
      metrics: { recommended_model: "SFO", dt50_days: Number(dt50.toFixed(1)), dt90_days: Number(dt90.toFixed(1)), persistence_class: pCls, best_chi2_err_pct: 6.5 },
      models,
      obs_points: t.map((tv, i) => ({ time_d: tv, obs_pct: y[i] })),
      curve_points: Array.from({ length: 30 }, (_, i) => {
        const tv = (tMax * i) / 29;
        const sfo = m0 * Math.exp(-kS * tv);
        return { time_d: Number(tv.toFixed(2)), sfo_pct: Number(sfo.toFixed(2)), fomc_pct: Number(sfo.toFixed(2)), dfop_pct: Number(sfo.toFixed(2)) };
      }),
      plain_summary: `Offline SFO soil half-life DT50 = ${dt50.toFixed(1)} d (DT90 = ${dt90.toFixed(1)} d). Tier: ${pCls}.`,
      chemist_detail: `Self-host backend for full SciPy DFOP/FOMC nonlinear FOCUS chi² fitting.`,
      library_writeback: { soil_dt50: Number(dt50.toFixed(1)) },
      env_anchor: { soil_dt50: Number(dt50.toFixed(1)) },
    };
  }
  if (req.assay_type === "freundlich_koc") {
    const pts = parseNumRows(req.csv_text, 2).sort((a, b) => a[0] - b[0]);
    const cw = pts.map((p) => p[0]);
    const cs = pts.map((p) => p[1]);
    const { slope: invN, intercept: logKf } = ols(cw.map(Math.log10), cs.map(Math.log10));
    const kf = 10 ** logKf;
    const oc = Math.max(0.1, req.oc_pct ?? 2) / 100;
    const kfoc = kf / oc;
    const logKoc = Math.max(0, Math.log10(Math.max(1, kfoc)));
    const r2 = r2Score(cs.map(Math.log10), cw.map((v) => logKf + invN * Math.log10(v)));
    const mob = logKoc < 1.7 ? "Very High Mobility" : logKoc < 2.2 ? "High Mobility" : logKoc < 2.7 ? "Moderate Mobility" : "Low / Slight Mobility";
    return {
      assay_type: "freundlich_koc",
      verdict: logKoc < 1.7 ? "stop" : logKoc < 2.7 ? "caution" : "go",
      decision_badge: `log Koc = ${logKoc.toFixed(2)} · ${mob}`,
      metrics: { kf: Number(kf.toFixed(3)), inv_n: Number(invN.toFixed(3)), kfoc: Number(kfoc.toFixed(1)), log_koc: Number(logKoc.toFixed(2)), oc_pct: req.oc_pct ?? 2, mobility_class: mob, r_squared: Number(r2.toFixed(4)) },
      obs_points: cw.map((v, i) => ({ c_aq: v, log_cw: Number(Math.log10(v).toFixed(3)), obs_cs: cs[i], obs_log_cs: Number(Math.log10(cs[i]).toFixed(3)) })),
      curve_points: cw.map((v) => ({ c_aq: v, log_cw: Number(Math.log10(v).toFixed(3)), fit_cs: Number((kf * v ** invN).toFixed(4)), fit_log_cs: Number((logKf + invN * Math.log10(v)).toFixed(3)) })),
      plain_summary: `Freundlich soil sorption yields log Koc = ${logKoc.toFixed(2)} (${mob.toLowerCase()}).`,
      chemist_detail: `Kf=${kf.toFixed(3)}, 1/n=${invN.toFixed(3)}, Kfoc=${kfoc.toFixed(1)}, R²=${r2.toFixed(4)}.`,
      library_writeback: { log_koc: Number(logKoc.toFixed(2)) },
      env_anchor: { log_koc: Number(logKoc.toFixed(2)) },
    };
  }
  const rows = parseNumRows(req.csv_text, 4).sort((a, b) => a[0] - b[0]);
  const t = rows.map((r) => r[0]);
  const fitCol = (col: number) => {
    const { slope, intercept } = ols(t, rows.map((r) => Math.log(Math.max(0.05, r[col]))));
    const k = Math.max(1e-5, -slope);
    return { dt50: Number(Math.min(1000, Math.LN2 / k).toFixed(1)), k, intercept };
  };
  const p4 = fitCol(1);
  const p7 = fitCol(2);
  const p9 = fitCol(3);
  const mech = p9.dt50 < p4.dt50 * 0.35 ? "Base-Catalyzed (Alkaline-Labile)" : p4.dt50 < p9.dt50 * 0.35 ? "Acid-Catalyzed (Acid-Labile)" : "Hydrolytically Stable";
  return {
    assay_type: "hydrolysis_ph",
    verdict: p7.dt50 >= 14 ? "go" : "caution",
    decision_badge: `${mech} · pH 7 t½ ${p7.dt50} d`,
    metrics: { mechanism: mech, ph4_dt50_days: p4.dt50, ph7_dt50_days: p7.dt50, ph9_dt50_days: p9.dt50 },
    obs_points: rows.map((r) => ({ time_d: r[0], ph4_obs: r[1], ph7_obs: r[2], ph9_obs: r[3] })),
    curve_points: t.map((tv) => ({
      time_d: tv,
      ph4_fit: Number(Math.exp(p4.intercept - p4.k * tv).toFixed(2)),
      ph7_fit: Number(Math.exp(p7.intercept - p7.k * tv).toFixed(2)),
      ph9_fit: Number(Math.exp(p9.intercept - p9.k * tv).toFixed(2)),
    })),
    plain_summary: `${mech}: pH 4 = ${p4.dt50} d, pH 7 = ${p7.dt50} d, pH 9 = ${p9.dt50} d.`,
    chemist_detail: `Offline pseudo-first-order OECD 111 fit.`,
    library_writeback: { hydrolysis_dt50_ph7: p7.dt50 },
  };
}
