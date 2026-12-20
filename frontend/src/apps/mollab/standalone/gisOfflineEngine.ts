import type {
  GisBenchmarkSitePreset,
  GisFieldSiteResult,
  GisFieldTrialRequest,
  GisFieldTrialResponse,
  GisSiteProbeRequest,
} from "../types";

export const OFFLINE_GIS_BENCHMARK_SITES: GisBenchmarkSitePreset[] = [
  {
    site_id: "us_iowa_ames",
    name: "Ames, Iowa",
    region: "US Corn Belt",
    crop_system: "Corn / Soybean",
    lat: 42.0308,
    lon: -93.6319,
    soil_texture_label: "Clarion Loam",
    sand_pct: 38.0,
    silt_pct: 38.0,
    clay_pct: 24.0,
    f_oc: 0.032,
    soil_ph: 6.4,
    rho_b: 1.32,
    rain_30d_mm: 98.0,
    max_daily_rain_mm: 28.0,
    soil_temp_c: 18.5,
    slope_pct: 2.4,
    elevation_m: 287.0,
    water_table_cm: 135.0,
    spray_window_status: "Clear",
    spray_window_note: "Calm wind and low rain forecast over next 48h.",
    next_48h_rain_mm: 0.8,
    next_48h_max_wind_kmh: 13.5,
    agronomic_note: "Balanced fertile Midwest loam — US baseline for pre- and post-emergent corn/soy trials.",
  },
  {
    site_id: "us_ca_fresno",
    name: "Fresno, California",
    region: "Central Valley",
    crop_system: "Specialty / Orchard / Cotton",
    lat: 36.7378,
    lon: -119.7871,
    soil_texture_label: "Sandy Loam",
    sand_pct: 64.0,
    silt_pct: 24.0,
    clay_pct: 12.0,
    f_oc: 0.008,
    soil_ph: 7.8,
    rho_b: 1.48,
    rain_30d_mm: 34.0,
    max_daily_rain_mm: 11.0,
    soil_temp_c: 24.0,
    slope_pct: 0.9,
    elevation_m: 94.0,
    water_table_cm: 160.0,
    spray_window_status: "Clear",
    spray_window_note: "Dry, warm irrigated valley conditions — watch tank evaporation/drift.",
    next_48h_rain_mm: 0.0,
    next_48h_max_wind_kmh: 14.0,
    agronomic_note: "Alkaline low-OM sandy loam — weak-acid actives ionize strongly and lose soil sorption (lower log Koc).",
  },
  {
    site_id: "us_fl_gainesville",
    name: "Gainesville, Florida",
    region: "Florida Ridge",
    crop_system: "Citrus / Turf / Vegetables",
    lat: 29.6516,
    lon: -82.3248,
    soil_texture_label: "Coarse Sand",
    sand_pct: 91.0,
    silt_pct: 5.0,
    clay_pct: 4.0,
    f_oc: 0.004,
    soil_ph: 5.9,
    rho_b: 1.6,
    rain_30d_mm: 152.0,
    max_daily_rain_mm: 44.0,
    soil_temp_c: 25.0,
    slope_pct: 1.1,
    elevation_m: 54.0,
    water_table_cm: 65.0,
    spray_window_status: "Wash-Off / Drift Risk",
    spray_window_note: "Subtropical convective showers expected within 48h — rainfastness risk.",
    next_48h_rain_mm: 14.5,
    next_48h_max_wind_kmh: 19.0,
    agronomic_note: "Worst-case US groundwater stress site: very low organic carbon, shallow water table, heavy rainfall.",
  },
  {
    site_id: "us_tx_lubbock",
    name: "Lubbock, Texas",
    region: "High Plains",
    crop_system: "Cotton / Sorghum / Wheat",
    lat: 33.5779,
    lon: -101.8552,
    soil_texture_label: "Calcareous Clay Loam",
    sand_pct: 33.0,
    silt_pct: 34.0,
    clay_pct: 33.0,
    f_oc: 0.011,
    soil_ph: 8.0,
    rho_b: 1.38,
    rain_30d_mm: 28.0,
    max_daily_rain_mm: 12.0,
    soil_temp_c: 22.0,
    slope_pct: 1.4,
    elevation_m: 992.0,
    water_table_cm: 220.0,
    spray_window_status: "Caution (Wind/Rain)",
    spray_window_note: "Open-plains gusts near 22 km/h — use coarse drift-reduction nozzles.",
    next_48h_rain_mm: 0.2,
    next_48h_max_wind_kmh: 22.5,
    agronomic_note: "High-pH calcareous soil — classic stress test for sulfonylurea/imidazolinone alkaline persistence & carryover.",
  },
  {
    site_id: "eu_de_hamburg",
    name: "Hamburg, Germany",
    region: "EU FOCUS",
    crop_system: "Winter Wheat / Oilseed Rape",
    lat: 53.5511,
    lon: 9.9937,
    soil_texture_label: "FOCUS Sandy Loam",
    sand_pct: 60.0,
    silt_pct: 30.0,
    clay_pct: 10.0,
    f_oc: 0.015,
    soil_ph: 6.6,
    rho_b: 1.42,
    rain_30d_mm: 82.0,
    max_daily_rain_mm: 19.0,
    soil_temp_c: 12.5,
    slope_pct: 2.1,
    elevation_m: 22.0,
    water_table_cm: 110.0,
    spray_window_status: "Caution (Wind/Rain)",
    spray_window_note: "Maritime drizzle possible within 48h — check adjuvant rainfastness.",
    next_48h_rain_mm: 3.8,
    next_48h_max_wind_kmh: 18.5,
    agronomic_note: "Official EU FOCUS groundwater benchmark archetype: cool maritime climate slows microbial DT50.",
  },
  {
    site_id: "eu_uk_rothamsted",
    name: "Rothamsted, UK",
    region: "Broadbalk Station",
    crop_system: "Winter Cereals / Barley",
    lat: 51.8094,
    lon: -0.3562,
    soil_texture_label: "Silty Clay Loam",
    sand_pct: 18.0,
    silt_pct: 52.0,
    clay_pct: 30.0,
    f_oc: 0.022,
    soil_ph: 6.8,
    rho_b: 1.3,
    rain_30d_mm: 94.0,
    max_daily_rain_mm: 24.0,
    soil_temp_c: 11.5,
    slope_pct: 4.2,
    elevation_m: 128.0,
    water_table_cm: 115.0,
    spray_window_status: "Caution (Wind/Rain)",
    spray_window_note: "Cool, breezy Atlantic window — monitor runoff buffers on sloped chalk/clay fields.",
    next_48h_rain_mm: 4.6,
    next_48h_max_wind_kmh: 21.0,
    agronomic_note: "Historic long-term trial site: cool wet soils drive slower Q10 breakdown and surface-runoff pressure.",
  },
  {
    site_id: "br_mt_sorriso",
    name: "Sorriso, Mato Grosso",
    region: "Brazil Cerrado",
    crop_system: "Soybean / Safrinha Corn",
    lat: -12.5425,
    lon: -55.7211,
    soil_texture_label: "Acidic Oxisol Clay",
    sand_pct: 28.0,
    silt_pct: 17.0,
    clay_pct: 55.0,
    f_oc: 0.024,
    soil_ph: 5.1,
    rho_b: 1.24,
    rain_30d_mm: 215.0,
    max_daily_rain_mm: 52.0,
    soil_temp_c: 28.0,
    slope_pct: 3.8,
    elevation_m: 365.0,
    water_table_cm: 150.0,
    spray_window_status: "Wash-Off / Drift Risk",
    spray_window_note: "Intense tropical afternoon storms forecast — high wash-off & surface runoff risk.",
    next_48h_rain_mm: 18.0,
    next_48h_max_wind_kmh: 16.0,
    agronomic_note: "Warm acidic Oxisol clay with intense storms: rapid Q10 microbial decay, high weak-acid sorption, elevated runoff.",
  },
  {
    site_id: "ca_sk_saskatoon",
    name: "Saskatoon, Saskatchewan",
    region: "Canadian Prairies",
    crop_system: "Canola / Spring Wheat / Pulses",
    lat: 52.1332,
    lon: -106.67,
    soil_texture_label: "Chernozem Loam",
    sand_pct: 34.0,
    silt_pct: 42.0,
    clay_pct: 24.0,
    f_oc: 0.036,
    soil_ph: 7.1,
    rho_b: 1.28,
    rain_30d_mm: 48.0,
    max_daily_rain_mm: 16.0,
    soil_temp_c: 9.0,
    slope_pct: 1.6,
    elevation_m: 482.0,
    water_table_cm: 180.0,
    spray_window_status: "Clear",
    spray_window_note: "Cool dry prairie air — verify carryover limits for sensitive pulse/canola rotations.",
    next_48h_rain_mm: 1.2,
    next_48h_max_wind_kmh: 15.5,
    agronomic_note: "Cold high-OM prairie loam — Q10 slows breakdown dramatically, creating next-season crop carryover risk.",
  },
];

function classifyTexture(sand: number, silt: number, clay: number, fOc: number): [string, number, number] {
  if (fOc >= 0.08) return ["Muck / High OM", 0.45, 0.08];
  const total = Math.max(1e-6, sand + silt + clay);
  const s = (sand / total) * 100;
  const si = (silt / total) * 100;
  const cl = (clay / total) * 100;
  if (s >= 85) return ["Coarse Sand", 0.21, 0.04];
  if (s >= 68 && cl <= 18) return ["Sandy Loam", 0.25, 0.07];
  if (cl >= 40) return ["Clay", 0.39, 0.26];
  if (cl >= 27 && s < 20) return ["Silty Clay Loam", 0.36, 0.22];
  if (cl >= 27) return ["Clay Loam", 0.35, 0.23];
  if (si >= 50 && cl < 27) return ["Silt Loam", 0.33, 0.16];
  return ["Loam", 0.3, 0.11];
}

function latBaseline(lat: number, lon: number, name?: string, siteId?: string): GisBenchmarkSitePreset {
  const abs = Math.abs(lat);
  const cfg =
    abs < 20
      ? { temp: 27.0, rain: 165, maxR: 42, ph: 5.4, foc: 0.02, s: 32, si: 22, cl: 46, rb: 1.26 }
      : abs < 35
      ? { temp: 22.5, rain: 68, maxR: 22, ph: 7.2, foc: 0.011, s: 54, si: 26, cl: 20, rb: 1.44 }
      : abs < 50
      ? { temp: 16.5, rain: 84, maxR: 24, ph: 6.6, foc: 0.022, s: 38, si: 38, cl: 24, rb: 1.34 }
      : { temp: 10.5, rain: 62, maxR: 17, ph: 6.7, foc: 0.031, s: 36, si: 42, cl: 22, rb: 1.29 };
  const [label] = classifyTexture(cfg.s, cfg.si, cfg.cl, cfg.foc);
  return {
    site_id: siteId || `pin_${lat.toFixed(3)}_${lon.toFixed(3)}`,
    name: name || `Pin (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
    region: "Custom Coordinate",
    crop_system: "Custom Field Plot",
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
    soil_texture_label: label,
    sand_pct: cfg.s,
    silt_pct: cfg.si,
    clay_pct: cfg.cl,
    f_oc: cfg.foc,
    soil_ph: cfg.ph,
    rho_b: cfg.rb,
    rain_30d_mm: cfg.rain,
    max_daily_rain_mm: cfg.maxR,
    soil_temp_c: cfg.temp,
    slope_pct: 2.2,
    elevation_m: 150,
    water_table_cm: 120,
    spray_window_status: "Clear",
    spray_window_note: "Offline latitude-based baseline estimate (live Open-Meteo requires local server).",
    next_48h_rain_mm: 1.5,
    next_48h_max_wind_kmh: 15.0,
    agronomic_note: "Offline latitude-based climate & soil estimate.",
  };
}

function estimateMoleculeFromSmiles(smiles: string) {
  const s = smiles.trim();
  const hasCf3 = /C\(F\)\(F\)F|FC\(F\)\(F\)/i.test(s);
  const hasAcid = /C\(=O\)O(?!\w)|S\(=O\)\(=O\)N/i.test(s) || s.includes("C(=O)C2C(=O)");
  const halogens = (s.match(/Cl|Br|F/gi) || []).length;
  const carbons = (s.match(/C(?![l])/gi) || []).length;
  const nitrogens = (s.match(/N/gi) || []).length;
  const oxygens = (s.match(/O/gi) || []).length;
  const clogp = Math.max(-1.0, Math.min(6.5, 0.35 * carbons + 0.45 * halogens - 0.55 * nitrogens - 0.35 * oxygens));
  const dt50_20c = Math.max(5.0, Math.min(180.0, 22.0 + halogens * 14.0 + (hasCf3 ? 35.0 : 0) - (hasAcid ? 6.0 : 0)));
  const acidicPka = hasAcid ? 3.8 : null;
  return { smiles: s, clogp, dt50_20c, acidicPka, hasCf3 };
}

function evalOfflineSite(
  mol: ReturnType<typeof estimateMoleculeFromSmiles>,
  site: GisBenchmarkSitePreset,
  bufferWidthM: number,
  isBenchmark: boolean
): GisFieldSiteResult {
  const bufM = Math.max(0, Math.min(30, bufferWidthM));
  const [, thetaV, runoffBase] = classifyTexture(site.sand_pct, site.silt_pct, site.clay_pct, site.f_oc);
  const dt50Site = Math.max(1, Math.min(900, mol.dt50_20c * Math.pow(2.58, (20 - site.soil_temp_c) / 10)));
  const persistence =
    dt50Site < 16 ? "Non-persistent" : dt50Site < 60 ? "Moderately persistent" : dt50Site < 120 ? "Persistent" : "Very persistent";

  const baseLogKoc = 0.52 * mol.clogp + 1.1;
  const pKaShift =
    mol.acidicPka != null ? -Math.log10(1 + Math.pow(10, site.soil_ph - mol.acidicPka)) * 0.45 : 0;
  const logKoc = Math.max(0.2, Math.min(5.2, baseLogKoc + pKaShift));
  const koc = Math.pow(10, logKoc);
  const kd = koc * site.f_oc;
  const rf = Math.max(1.02, 1 + (site.rho_b * kd) / thetaV);
  const gus = Math.log10(dt50Site) * (4.0 - logKoc);
  const gusClass = gus >= 2.8 ? "High Leacher" : gus >= 1.8 ? "Transitional" : "Non-Leacher";

  const infilCm = Math.max(6, (site.rain_30d_mm / 10) * 3.1 * (1 - 0.35 * runoffBase));
  const poreFront = infilCm / thetaV;
  const decay30 = Math.exp((-Math.LN2 * 30) / Math.max(1, dt50Site));
  const peakDepth = Math.min(220, (poreFront / rf) * 0.85);
  const maxDepth = Math.min(240, peakDepth * 1.9 + 6);
  const sigma = Math.max(8, 0.38 * maxDepth);
  let gwReach = Math.min(
    95,
    Math.max(0.1, 100 * decay30 * Math.exp(-Math.max(0, (site.water_table_cm - peakDepth) / (sigma * 1.4))))
  );
  if (maxDepth < site.water_table_cm * 0.65) gwReach = Math.min(gwReach, 2.5);

  const tfaRf = mol.hasCf3 ? Math.max(1.02, 1 + (site.rho_b * 2.5 * site.f_oc) / thetaV) : 1.05;
  const tfaMaxDepth = mol.hasCf3 ? Math.min(250, (poreFront / tfaRf) * 1.65 + 10) : 0;
  const tfaGw = mol.hasCf3 ? Math.min(95, Math.max(5, 35 * (poreFront / Math.max(40, site.water_table_cm)))) : 0;

  const slopeFactor = 0.65 + 0.14 * Math.min(15, site.slope_pct);
  const stormFactor = Math.max(0.35, Math.min(2.8, (site.rain_30d_mm / 100) * 0.65 + (site.max_daily_rain_mm / 35) * 0.55));
  const rawRunoff = runoffBase * slopeFactor * stormFactor * (koc < 150 ? 1.15 : 0.9);
  const bufEff = 1 - Math.exp(-0.14 * bufM);
  const runoffPct = Math.min(40, Math.max(0.2, 100 * rawRunoff * (1 - 0.78 * bufEff)));
  const recBuf = runoffPct > 11 || gwReach > 18 ? 20 : runoffPct > 7.5 || gwReach > 10 ? 15 : runoffPct > 4 || mol.hasCf3 ? 10 : 5;
  const carryover = dt50Site >= 120 ? "High Carryover" : dt50Site >= 60 ? "Moderate" : "Low";

  const warnings: string[] = [];
  if (mol.hasCf3) warnings.push("PFAS/TFA precursor (-CF3 group): breakdown produces mobile, persistent TFA.");
  if (maxDepth >= site.water_table_cm * 0.85) warnings.push(`Deep leaching front (${maxDepth.toFixed(0)} cm) approaches ${site.water_table_cm} cm water table.`);
  if (carryover === "High Carryover") warnings.push(`Cold/persistent carryover alert: Q10-adjusted DT50 is ${dt50Site.toFixed(0)} d at ${site.soil_temp_c.toFixed(1)} °C.`);
  if (runoffPct >= 6) warnings.push(`Elevated slope runoff (${runoffPct.toFixed(1)}%) — widen buffer to ≥ ${recBuf} m.`);

  const verdict: "go" | "caution" | "stop" =
    mol.hasCf3 || maxDepth >= site.water_table_cm || gwReach >= 18 || runoffPct >= 12
      ? "stop"
      : gwReach >= 6 || runoffPct >= 5 || gus >= 2.2 || carryover === "High Carryover"
      ? "caution"
      : "go";

  return {
    ...site,
    is_benchmark: isBenchmark,
    data_source: "Offline Demo Baseline",
    dt50_20c_days: Number(mol.dt50_20c.toFixed(1)),
    dt50_site_days: Number(dt50Site.toFixed(1)),
    persistence_class: persistence,
    carryover_risk: carryover,
    log_koc_at_ph: Number(logKoc.toFixed(2)),
    retardation_factor: Number(rf.toFixed(2)),
    gus_score: Number(gus.toFixed(2)),
    gus_class: gusClass,
    parent_max_depth_cm: Math.round(maxDepth),
    groundwater_reach_pct: Number(gwReach.toFixed(1)),
    tfa_warning: mol.hasCf3,
    tfa_max_depth_cm: Math.round(tfaMaxDepth),
    tfa_groundwater_reach_pct: Number(tfaGw.toFixed(1)),
    runoff_edge_of_field_pct: Number(runoffPct.toFixed(1)),
    recommended_min_buffer_m: recBuf,
    risk_tier: verdict === "stop" ? "High" : verdict === "caution" ? "Moderate" : "Low",
    verdict,
    verdict_label:
      verdict === "stop"
        ? "High Field Exposure Risk"
        : verdict === "caution"
        ? "Caution — Buffer / Timing Controls"
        : "Go — Retained in Root Zone",
    warnings,
    layperson_summary: `At ${site.name} (${site.soil_texture_label}, pH ${site.soil_ph}, ${site.soil_temp_c} °C), offline baseline predicts DT50 ~${dt50Site.toFixed(0)} d and plume front ~${Math.round(maxDepth)} cm (buffer runoff ${runoffPct.toFixed(1)}%).`,
    chemist_summary: `[Offline Demo] DT50(20C)=${mol.dt50_20c.toFixed(1)}d -> Q10=${dt50Site.toFixed(1)}d | logKoc(pH)=${logKoc.toFixed(2)} | GUS=${gus.toFixed(2)} | Rf=${rf.toFixed(2)} | GW=${gwReach.toFixed(1)}% | Runoff=${runoffPct.toFixed(1)}%.`,
  };
}

export function simulateGisFieldTrialsOffline(payload: GisFieldTrialRequest): GisFieldTrialResponse {
  const mol = estimateMoleculeFromSmiles(payload.smiles || "O=C(O)COc1ccc(Cl)cc1Cl");
  const buf = payload.buffer_width_m ?? 5;
  const includeBench = payload.include_benchmarks !== false;
  const results: GisFieldSiteResult[] = [];

  if (includeBench) {
    for (const bs of OFFLINE_GIS_BENCHMARK_SITES) {
      results.push(evalOfflineSite(mol, bs, buf, true));
    }
  }
  (payload.sites || []).slice(0, 40).forEach((cs, idx) => {
    const base = latBaseline(cs.lat, cs.lon, cs.name, cs.site_id || `custom_${idx + 1}`);
    if (cs.region) base.region = cs.region;
    if (cs.crop_system) base.crop_system = cs.crop_system;
    if (cs.soil_ph != null) base.soil_ph = cs.soil_ph;
    if (cs.f_oc != null) base.f_oc = cs.f_oc;
    if (cs.water_table_cm != null) base.water_table_cm = cs.water_table_cm;
    results.push(evalOfflineSite(mol, base, buf, false));
  });

  const goCount = results.filter((r) => r.verdict === "go").length;
  const cautionCount = results.filter((r) => r.verdict === "caution").length;
  const stopCount = results.filter((r) => r.verdict === "stop").length;
  const sorted = [...results].sort(
    (a, b) =>
      (a.tfa_warning ? 50 : 0) +
      a.groundwater_reach_pct * 1.6 +
      a.runoff_edge_of_field_pct * 1.8 -
      ((b.tfa_warning ? 50 : 0) + b.groundwater_reach_pct * 1.6 + b.runoff_edge_of_field_pct * 1.8)
  );
  const best = sorted[0]?.name || "—";
  const worst = sorted[sorted.length - 1]?.name || "—";

  return {
    canonical_smiles: mol.smiles,
    dt50_20c_days: Number(mol.dt50_20c.toFixed(1)),
    buffer_width_m: buf,
    use_live_gis: false,
    total_sites: results.length,
    go_count: goCount,
    caution_count: cautionCount,
    stop_count: stopCount,
    best_site_name: best,
    worst_site_name: worst,
    layperson_summary: `[Offline Demo] Across ${results.length} trial sites (${goCount} Go · ${cautionCount} Caution · ${stopCount} Stop), safest is ${best} and highest risk is ${worst}. Self-host MolLab for live ISRIC SoilGrids v2 + Open-Meteo weather/slope.`,
    chemist_summary: `[Offline Demo] DT50(20C)=${mol.dt50_20c.toFixed(1)}d | Sites=${results.length} | Best=${best} | Worst=${worst}.`,
    sites: results,
  };
}

export function probeGisFieldSiteOffline(payload: GisSiteProbeRequest): GisFieldSiteResult {
  const mol = estimateMoleculeFromSmiles(payload.smiles || "O=C(O)COc1ccc(Cl)cc1Cl");
  const base = latBaseline(payload.lat, payload.lon, payload.name, payload.site_id);
  if (payload.region) base.region = payload.region;
  if (payload.crop_system) base.crop_system = payload.crop_system;
  if (payload.water_table_cm != null) base.water_table_cm = payload.water_table_cm;
  return evalOfflineSite(mol, base, payload.buffer_width_m ?? 5, false);
}
