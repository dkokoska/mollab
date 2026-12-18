import type {
  AgroAdjuvantRow,
  FormulationCurvePoint,
  FormulationRequest,
  FormulationResponse,
  SaltCandidateRow,
} from "../types";

export interface OfflineMolSeed {
  name: string;
  canonical_smiles: string;
  formula: string;
  mw: number;
  clogp: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotb: number;
  aromatic_rings?: number;
  esol_mg_ml?: number;
  acid_pkas?: number[];
  base_pkas?: number[];
}

const SALT_COUNTERIONS: {
  id: string;
  name: string;
  formula_ion: string;
  kind: "free" | "acid_counterion" | "base_counterion";
  pka: number | null;
  mw: number;
  boost_max: number;
  risk: string;
}[] = [
  { id: "free", name: "Free Form (Neutral)", formula_ion: "—", kind: "free", pka: null, mw: 0, boost_max: 1, risk: "Baseline crystalline solubility; no counterion mass penalty." },
  { id: "hcl", name: "Hydrochloride (HCl)", formula_ion: "Cl⁻", kind: "acid_counterion", pka: -6.3, mw: 36.46, boost_max: 12, risk: "Common-ion suppression in gastric fluid (0.1 M HCl); mild hygroscopicity risk." },
  { id: "mesylate", name: "Mesylate (CH₃SO₃⁻)", formula_ion: "CH₃SO₃⁻", kind: "acid_counterion", pka: -1.9, mw: 96.11, boost_max: 20, risk: "Excellent dissolution boost; monitor trace alcohols for alkyl mesylate formation." },
  { id: "tosylate", name: "Tosylate (TsO⁻)", formula_ion: "C₇H₇SO₃⁻", kind: "acid_counterion", pka: -2.8, mw: 172.2, boost_max: 10, risk: "Higher crystallinity & lower hygroscopicity; heavier counterion lowers drug load." },
  { id: "maleate", name: "Maleate", formula_ion: "C₄H₃O₄⁻", kind: "acid_counterion", pka: 1.9, mw: 116.07, boost_max: 8, risk: "Good solid-state stability; check isomerization & disproportionation." },
  { id: "fumarate", name: "Fumarate", formula_ion: "C₄H₃O₄⁻", kind: "acid_counterion", pka: 3.0, mw: 116.07, boost_max: 6, risk: "Low hygroscopicity & favorable tabletability; weaker acid may give borderline ΔpKa." },
  { id: "tartrate", name: "L-Tartrate", formula_ion: "C₄H₅O₆⁻", kind: "acid_counterion", pka: 3.0, mw: 150.09, boost_max: 7, risk: "Biocompatible chiral counterion; moderate hygroscopicity." },
  { id: "citrate", name: "Citrate", formula_ion: "C₆H₇O₇⁻", kind: "acid_counterion", pka: 3.1, mw: 192.12, boost_max: 6, risk: "High counterion MW reduces potency/g; self-buffering in acidic GI fluid." },
  { id: "sodium", name: "Sodium (Na⁺)", formula_ion: "Na⁺", kind: "base_counterion", pka: 14.0, mw: 22.99, boost_max: 18, risk: "Strong solubility lift & tiny MW penalty; watch hygroscopicity & hydrates." },
  { id: "potassium", name: "Potassium (K⁺)", formula_ion: "K⁺", kind: "base_counterion", pka: 14.0, mw: 39.1, boost_max: 16, risk: "Very soluble; often slightly less hygroscopic than Na⁺." },
  { id: "calcium", name: "Calcium (½ Ca²⁺)", formula_ion: "½Ca²⁺", kind: "base_counterion", pka: 12.6, mw: 20.04, boost_max: 4, risk: "Divalent lattice lowers solubility relative to Na⁺/K⁺." },
  { id: "tromethamine", name: "Tromethamine (TRIS)", formula_ion: "C₄H₁₂NO₃⁺", kind: "base_counterion", pka: 8.1, mw: 121.14, boost_max: 12, risk: "Non-metal organic counterion with strong dissolution rate gain." },
  { id: "meglumine", name: "Meglumine", formula_ion: "C₇H₁₈NO₅⁺", kind: "base_counterion", pka: 9.5, mw: 195.21, boost_max: 15, risk: "High solubilization for poorly soluble acids; high MW lowers dose loading." },
  { id: "ipa", name: "Isopropylamine (IPA)", formula_ion: "(CH₃)₂CHNH₃⁺", kind: "base_counterion", pka: 10.6, mw: 59.11, boost_max: 18, risk: "Classic agrochemical herbicide salt (SL formulations); check volatility." },
  { id: "choline", name: "Choline", formula_ion: "C₅H₁₄NO⁺", kind: "base_counterion", pka: 13.9, mw: 104.17, boost_max: 14, risk: "Low-volatility agro & pharma salt (low-drift 2,4-D choline style)." },
];

const ADJUVANTS = [
  { id: "none", name: "No Adjuvant (Water Only)", category: "Baseline", solubility_effect: "None", penetration_gain: "1.0×", note: "Baseline spray tank without surfactant or water conditioner." },
  { id: "ams", name: "Ammonium Sulfate (AMS)", category: "Water Conditioner", solubility_effect: "Sequesters Ca²⁺/Mg²⁺", penetration_gain: "1.3× (weak acids)", note: "Binds hard-water cations so weak-acid herbicides stay active." },
  { id: "mso", name: "Methylated Seed Oil (MSO)", category: "Lipid Ester", solubility_effect: "Solubilizes lipophilic a.i.", penetration_gain: "2.4×", note: "Softens waxy leaf cuticle; best for LogP > 2.5 actives." },
  { id: "nis", name: "Non-Ionic Surfactant (NIS)", category: "Spreader / Wetter", solubility_effect: "Lowers surface tension", penetration_gain: "1.6×", note: "Gentle universal wetting agent for SL/SC/WG sprays." },
  { id: "coc", name: "Crop Oil Concentrate (COC)", category: "Paraffinic Oil + Emulsifier", solubility_effect: "Moderate oil solubilization", penetration_gain: "2.0×", note: "Balanced droplet retention & cuticle penetration." },
];

const MAX_SOL = 500;

function hhSol(s0: number, ph: number, acidPkas: number[], basePkas: number[]): { s: number; fNeut: number } {
  const aTerm = acidPkas.reduce((acc, p) => acc + Math.pow(10, Math.max(-10, Math.min(10, ph - p))), 0);
  const bTerm = basePkas.reduce((acc, p) => acc + Math.pow(10, Math.max(-10, Math.min(10, p - ph))), 0);
  const ratio = 1 + aTerm + bTerm;
  return { s: Math.min(MAX_SOL, Math.max(1e-6, s0 * ratio)), fNeut: 1 / ratio };
}

function bcsLabel(d0: number, highPerm: boolean): string {
  const highSol = d0 <= 1.0;
  if (highSol && highPerm) return "Class I";
  if (!highSol && highPerm) return "Class II";
  if (highSol && !highPerm) return "Class III";
  return "Class IV";
}

export function computeFormulationOffline(
  payload: FormulationRequest,
  seed: OfflineMolSeed
): FormulationResponse {
  const lens = payload.lens === "agro" ? "agro" : "pharma";
  const doseMg = Math.max(0.1, Math.min(5000, Number(payload.dose_mg ?? 100)));
  const sprayPh = Math.max(2, Math.min(11, Number(payload.spray_ph ?? 6.5)));
  const hardness = Math.max(0, Math.min(600, Number(payload.water_hardness_ppm ?? 150)));
  const adjId = (payload.adjuvant_id || "none").toLowerCase();

  const aro = seed.aromatic_rings ?? 1;
  const mpEstimated = payload.melting_point_c == null;
  const tmC = mpEstimated
    ? Math.round(Math.max(40, Math.min(300, 52 + 0.19 * seed.mw + 16 * aro + 12 * seed.hbd - 4.2 * seed.rotb)) * 10) / 10
    : Math.round(Math.max(0, Math.min(400, Number(payload.melting_point_c))) * 10) / 10;

  const s0Esol = Math.max(1e-5, seed.esol_mg_ml ?? 0.25);
  const s0Gse = Math.max(1e-5, Math.min(MAX_SOL, Math.pow(10, 0.5 - 0.01 * (tmC - 25) - seed.clogp) * seed.mw));
  const s0Int = Math.max(1e-5, Math.min(MAX_SOL, Math.sqrt(s0Esol * s0Gse)));

  const acidPkas = [...(seed.acid_pkas || [])].sort((a, b) => a - b);
  const basePkas = [...(seed.base_pkas || [])].sort((a, b) => b - a);
  const domType =
    acidPkas.length && basePkas.length
      ? "Zwitterion / Amphoteric"
      : acidPkas.length
      ? "Weak Acid"
      : basePkas.length
      ? "Weak Base"
      : "Neutral (Non-Ionizable)";

  const saltMatrix: SaltCandidateRow[] = SALT_COUNTERIONS.map((ci) => {
    let delta: number | null = null;
    let verdict: SaltCandidateRow["verdict"] = "Free Form";
    let boost = 1;
    let sf = 1;
    if (ci.kind === "acid_counterion") {
      if (basePkas.length) {
        delta = Math.round((basePkas[0] - (ci.pka ?? 0)) * 100) / 100;
        if (delta >= 3) {
          verdict = "Salt";
          boost = ci.boost_max;
          sf = Math.round(((seed.mw + ci.mw) / seed.mw) * 1000) / 1000;
        } else if (delta >= 0) {
          verdict = "Co-crystal / Borderline";
          boost = Math.round((1 + (ci.boost_max - 1) * 0.28) * 100) / 100;
          sf = Math.round(((seed.mw + ci.mw) / seed.mw) * 1000) / 1000;
        } else {
          verdict = "Not Ionizable";
        }
      } else {
        verdict = "Not Ionizable";
      }
    } else if (ci.kind === "base_counterion") {
      if (acidPkas.length) {
        delta = Math.round(((ci.pka ?? 14) - acidPkas[0]) * 100) / 100;
        if (delta >= 3) {
          verdict = "Salt";
          boost = ci.boost_max;
          sf = Math.round(((seed.mw + ci.mw) / seed.mw) * 1000) / 1000;
        } else if (delta >= 0) {
          verdict = "Co-crystal / Borderline";
          boost = Math.round((1 + (ci.boost_max - 1) * 0.28) * 100) / 100;
          sf = Math.round(((seed.mw + ci.mw) / seed.mw) * 1000) / 1000;
        } else {
          verdict = "Not Ionizable";
        }
      } else {
        verdict = "Not Ionizable";
      }
    }
    const gF = hhSol(s0Int, 1.2, acidPkas, basePkas).s;
    const fF = hhSol(s0Int, 6.5, acidPkas, basePkas).s;
    const gS = Math.min(MAX_SOL, gF * (ci.kind === "acid_counterion" ? (ci.id === "hcl" && verdict === "Salt" ? Math.max(2.5, boost * 0.55) : boost) : 1));
    const fS = Math.min(MAX_SOL, fF * (ci.kind === "base_counterion" ? boost : Math.max(1, boost * 0.35)));
    return {
      id: ci.id,
      name: ci.name,
      formula_ion: ci.formula_ion,
      kind: ci.kind,
      counterion_pka: ci.pka,
      counterion_mw: ci.mw,
      delta_pka: delta,
      verdict,
      salt_factor: sf,
      solubility_boost: boost,
      s_gastric_mg_ml: Math.round(gS * 10000) / 10000,
      s_fassif_mg_ml: Math.round(fS * 10000) / 10000,
      risk_notes: ci.risk,
    };
  });

  const selSalt = saltMatrix.find((r) => r.id === (payload.salt_id || "free").toLowerCase()) || saltMatrix[0];

  const multForPh = (ph: number) => {
    if (selSalt.kind === "acid_counterion" && selSalt.solubility_boost > 1) {
      if (selSalt.id === "hcl" && ph <= 2.0) return Math.max(2.5, selSalt.solubility_boost * 0.55);
      return ph <= 6.8 ? selSalt.solubility_boost : Math.max(1, selSalt.solubility_boost * 0.3);
    }
    if (selSalt.kind === "base_counterion" && selSalt.solubility_boost > 1) {
      return ph >= 4.5 ? selSalt.solubility_boost : Math.max(1, selSalt.solubility_boost * 0.25);
    }
    return 1;
  };

  const curve: FormulationCurvePoint[] = [];
  for (let ph = 1.0; ph <= 12.01; ph += 0.5) {
    const phR = Math.round(ph * 10) / 10;
    const { s, fNeut } = hhSol(s0Int, phR, acidPkas, basePkas);
    curve.push({
      ph: phR,
      s_free_mg_ml: Math.round(s * 10000) / 10000,
      s_salt_mg_ml: Math.round(Math.min(MAX_SOL, s * multForPh(phR)) * 10000) / 10000,
      logd: Math.round((seed.clogp + Math.log10(Math.max(1e-6, fNeut))) * 100) / 100,
      fraction_neutral: Math.round(fNeut * 10000) / 10000,
    });
  }

  const giSpecs = [
    ["Stomach (Fasted)", 1.2],
    ["FeSSIF (Fed)", 5.0],
    ["FaSSIF (Fasted)", 6.5],
    ["Colon", 7.4],
  ] as const;
  let minF = MAX_SOL;
  let minS = MAX_SOL;
  const giCheck = giSpecs.map(([compartment, ph]) => {
    const sF = hhSol(s0Int, ph, acidPkas, basePkas).s;
    const sS = Math.min(MAX_SOL, sF * multForPh(ph));
    minF = Math.min(minF, sF);
    minS = Math.min(minS, sS);
    return {
      compartment,
      ph,
      s_free_mg_ml: Math.round(sF * 10000) / 10000,
      s_salt_mg_ml: Math.round(sS * 10000) / 10000,
      d0_free: Math.round((doseMg / (250 * Math.max(1e-6, sF))) * 100) / 100,
      d0_salt: Math.round((doseMg / (250 * Math.max(1e-6, sS))) * 100) / 100,
    };
  });

  const fNeut65 = hhSol(s0Int, 6.5, acidPkas, basePkas).fNeut;
  const logd65 = seed.clogp + Math.log10(Math.max(1e-6, fNeut65));
  const lipPen = logd65 < -1 ? (-1 - logd65) * 0.45 : logd65 > 4.2 ? (logd65 - 4.2) * 0.35 : 0;
  const peff = Math.round(Math.pow(10, Math.max(-2.2, Math.min(1.3, 0.92 - 0.011 * seed.tpsa - 0.14 * seed.hbd - 0.0012 * Math.max(0, seed.mw - 300) - lipPen))) * 100) / 100;
  const highPerm = peff >= 1.5;
  const d0Free = Math.round((doseMg / (250 * Math.max(1e-6, minF))) * 100) / 100;
  const d0Salt = Math.round((doseMg / (250 * Math.max(1e-6, minS))) * 100) / 100;
  const bcsFree = bcsLabel(d0Free, highPerm);
  const bcsSalt = bcsLabel(d0Salt, highPerm);

  const strategies: string[] =
    bcsSalt === "Class I"
      ? ["Standard Immediate-Release (IR) Tablet — straightforward dissolution & absorption."]
      : bcsSalt === "Class II"
      ? [
          "Amorphous Solid Dispersion (ASD / SDD) to boost kinetic solubility.",
          "Evaluate high-boost Salt / Co-Crystal + micronization / nanosuspension.",
        ]
      : bcsSalt === "Class III"
      ? ["Permeability-limited: explore permeation enhancers or prodrug esterification."]
      : ["BCS Class IV (dual hurdle): combine ASD / lipid carrier with permeation enhancement."];

  const sSprayF = hhSol(s0Int, sprayPh, acidPkas, basePkas).s;
  const sSprayS = Math.min(MAX_SOL, sSprayF * multForPh(sprayPh));
  const weakAcid = Boolean(acidPkas.length && acidPkas[0] < sprayPh);
  const hardRisk: "Low" | "Moderate" | "High" =
    weakAcid && hardness >= 150 ? (adjId === "ams" ? "Low" : hardness >= 300 ? "High" : "Moderate") : "Low";
  const hardNote =
    weakAcid && hardness >= 150
      ? adjId === "ams"
        ? `AMS sequesters Ca²⁺/Mg²⁺ (${hardness} ppm CaCO₃), protecting weak-acid potency.`
        : `Water hardness (${hardness} ppm CaCO₃) can chelate ionized weak acids (pKa ${acidPkas[0]}). Add AMS.`
      : "Low Ca²⁺/Mg²⁺ chelation antagonism risk at current spray-tank pH and hardness.";

  const recForm =
    sSprayS >= 1.0
      ? "SL (Soluble Liquid)"
      : seed.clogp >= 3 && tmC < 110
      ? "EC (Emulsifiable Concentrate)"
      : tmC >= 120
      ? "SC (Suspension Concentrate) or WG"
      : "WG (Water-Dispersible Granule) / EW";

  const adjuvants: AgroAdjuvantRow[] = ADJUVANTS.map((a) => {
    const score =
      a.id === "ams"
        ? weakAcid && hardness >= 150 ? 94 : 65
        : a.id === "mso"
        ? seed.clogp >= 2.5 ? 92 : 68
        : a.id === "coc"
        ? seed.clogp >= 1.5 && seed.clogp <= 4 ? 86 : 72
        : a.id === "nis"
        ? seed.clogp < 2.8 ? 84 : 70
        : weakAcid && hardness >= 150 ? 52 : 66;
    return { ...a, compatibility_score: score, verdict: score >= 88 ? "Top Match" : score >= 75 ? "Good" : "Neutral / Caution" };
  });

  return {
    name: payload.name || seed.name,
    canonical_smiles: seed.canonical_smiles,
    formula: seed.formula,
    mw: seed.mw,
    clogp: seed.clogp,
    tpsa: seed.tpsa,
    hbd: seed.hbd,
    hba: seed.hba,
    rotb: seed.rotb,
    aromatic_rings: aro,
    lens,
    salt_id: selSalt.id,
    salt_name: selSalt.name,
    salt_factor: selSalt.salt_factor,
    melting_point_c: tmC,
    melting_point_estimated: mpEstimated,
    s0_intrinsic_mg_ml: Math.round(s0Int * 100000) / 100000,
    s0_esol_mg_ml: Math.round(s0Esol * 100000) / 100000,
    s0_gse_mg_ml: Math.round(s0Gse * 100000) / 100000,
    acid_pkas: acidPkas,
    base_pkas: basePkas,
    dominant_type: domType,
    curve,
    salt_matrix: saltMatrix,
    pharma_bcs: {
      dose_mg: doseMg,
      peff_cm_s_e4: peff,
      high_permeability: highPerm,
      d0_free: d0Free,
      d0_salt: d0Salt,
      log10_d0_free: Math.round(Math.log10(Math.max(1e-3, d0Free)) * 100) / 100,
      log10_d0_salt: Math.round(Math.log10(Math.max(1e-3, d0Salt)) * 100) / 100,
      s_min_gi_free_mg_ml: Math.round(minF * 100000) / 100000,
      s_min_gi_salt_mg_ml: Math.round(minS * 100000) / 100000,
      bcs_class_free: bcsFree,
      bcs_class_salt: bcsSalt,
      gi_check: giCheck,
      strategies,
    },
    agro_tank: {
      spray_ph: sprayPh,
      water_hardness_ppm: hardness,
      tank_conc_mg_ml: 0.5,
      s_spray_free_mg_ml: Math.round(sSprayF * 10000) / 10000,
      s_spray_salt_mg_ml: Math.round(sSprayS * 10000) / 10000,
      soluble_in_tank_free: sSprayF >= 0.5,
      soluble_in_tank_salt: sSprayS >= 0.5,
      hard_water_risk: hardRisk,
      hard_water_note: hardNote,
      recommended_formulation: recForm,
      formulation_rationale: `Estimated from Tm ${tmC} °C, cLogP ${seed.clogp}, and tank solubility ${sSprayS.toFixed(2)} mg/mL (offline mode).`,
      adjuvant_id: adjId,
      adjuvants,
    },
    decision_badge: lens === "pharma" ? `BCS ${bcsSalt} (${selSalt.name})` : `${recForm} · Hard Water: ${hardRisk}`,
    plain_summary:
      lens === "pharma"
        ? `${seed.name} behaves as a ${domType.toLowerCase()} (intrinsic S₀ ≈ ${s0Int.toFixed(3)} mg/mL). At ${doseMg} mg oral dose, free form is BCS ${bcsFree} and ${selSalt.name} is BCS ${bcsSalt} (D₀ = ${d0Salt.toFixed(2)}).`
        : `At spray-tank pH ${sprayPh.toFixed(1)}, ${seed.name} (${selSalt.name}) reaches ${sSprayS.toFixed(3)} mg/mL solubility. Recommended: ${recForm}. Hard-water risk: ${hardRisk}.`,
    chemist_summary:
      lens === "pharma"
        ? `Offline GSE/ESOL: S0=${s0Int.toFixed(4)} mg/mL, Tm=${tmC} °C | Peff=${peff}×10⁻⁴ cm/s | D0: ${d0Free} → ${d0Salt} (SF=${selSalt.salt_factor})`
        : `Offline Spray-Tank: S(pH ${sprayPh})=${sSprayS.toFixed(4)} vs 0.50 mg/mL | CaCO3=${hardness} ppm | ${hardNote}`,
  };
}
