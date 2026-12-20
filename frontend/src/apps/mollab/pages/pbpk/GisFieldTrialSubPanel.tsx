import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  Download,
  Globe,
  MapPin,
  RefreshCw,
  Thermometer,
  Trash2,
  Upload,
  Wind,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type { GisFieldSiteResult, GisFieldTrialResponse, GisSiteInput } from "../../types";
import type { FieldAudienceMode } from "./FormulationSubPanel";

const LeafletTrialMap = lazy(() =>
  import("./LeafletTrialMap").then((m) => ({ default: m.LeafletTrialMap }))
);

interface Props {
  activeSmiles: string;
  activeName: string;
  audience: FieldAudienceMode;
}

const SAMPLE_FARM_PLOTS: GisSiteInput[] = [
  {
    site_id: "sample_ne_lincoln",
    name: "Lincoln, NE Plot A",
    region: "Platte Valley",
    crop_system: "Irrigated Corn",
    lat: 40.8136,
    lon: -96.7026,
    water_table_cm: 110,
  },
  {
    site_id: "sample_fr_chateaudun",
    name: "Châteaudun, France (FOCUS)",
    region: "EU FOCUS Benchmark",
    crop_system: "Winter Wheat",
    lat: 48.0695,
    lon: 1.3266,
    water_table_cm: 120,
  },
  {
    site_id: "sample_au_toowoomba",
    name: "Toowoomba, Queensland",
    region: "Darling Downs",
    crop_system: "Sorghum / Cotton",
    lat: -27.5598,
    lon: 151.9507,
    water_table_cm: 155,
  },
];

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseTrialPlotsFile(text: string, fileName: string): GisSiteInput[] {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Uploaded file is empty.");

  // GeoJSON FeatureCollection / Feature support
  if (trimmed.startsWith("{") || fileName.toLowerCase().endsWith(".geojson") || fileName.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(trimmed);
    const features =
      parsed?.type === "FeatureCollection" && Array.isArray(parsed.features)
        ? parsed.features
        : parsed?.type === "Feature"
        ? [parsed]
        : [];
    const out: GisSiteInput[] = [];
    features.forEach((f: any, idx: number) => {
      const geom = f?.geometry;
      const props = f?.properties || {};
      let lat: number | null = null;
      let lon: number | null = null;
      if (geom?.type === "Point" && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        lon = Number(geom.coordinates[0]);
        lat = Number(geom.coordinates[1]);
      } else if (geom?.type === "Polygon" && Array.isArray(geom.coordinates?.[0]) && geom.coordinates[0].length > 0) {
        const ring = geom.coordinates[0];
        let sumLon = 0;
        let sumLat = 0;
        let count = 0;
        for (const pt of ring) {
          if (Array.isArray(pt) && pt.length >= 2) {
            sumLon += Number(pt[0]);
            sumLat += Number(pt[1]);
            count += 1;
          }
        }
        if (count > 0) {
          lon = sumLon / count;
          lat = sumLat / count;
        }
      }
      if (lat != null && lon != null && Number.isFinite(lat) && Number.isFinite(lon)) {
        out.push({
          site_id: String(props.site_id || props.id || `geojson_${idx + 1}`),
          name: String(props.name || props.site_name || props.label || `GeoJSON Plot ${idx + 1}`),
          region: String(props.region || "Uploaded GeoJSON"),
          crop_system: String(props.crop || props.crop_system || "Custom Trial Plot"),
          lat,
          lon,
          water_table_cm: props.water_table_cm != null ? Number(props.water_table_cm) : undefined,
          soil_ph: props.soil_ph != null ? Number(props.soil_ph) : undefined,
          f_oc: props.f_oc != null ? Number(props.f_oc) : undefined,
        });
      }
    });
    if (out.length === 0) {
      throw new Error("No valid Point or Polygon features found in GeoJSON.");
    }
    return out.slice(0, 40);
  }

  // CSV parser
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error("CSV must include a header row and at least one coordinate row.");
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  const findCol = (candidates: string[]) => headers.findIndex((h) => candidates.includes(h));
  const latIdx = findCol(["lat", "latitude", "y"]);
  const lonIdx = findCol(["lon", "lng", "longitude", "long", "x"]);
  const nameIdx = findCol(["name", "site", "site_name", "plot", "label"]);
  const regionIdx = findCol(["region", "state", "country"]);
  const cropIdx = findCol(["crop", "crop_system"]);
  const wtIdx = findCol(["water_table_cm", "water_table", "wt_cm"]);
  const phIdx = findCol(["soil_ph", "ph"]);
  const focIdx = findCol(["f_oc", "foc", "oc"]);

  if (latIdx < 0 || lonIdx < 0) {
    throw new Error("CSV header must contain latitude ('lat' or 'latitude') and longitude ('lon', 'lng', or 'longitude') columns.");
  }

  const out: GisSiteInput[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const lat = Number(cols[latIdx]);
    const lon = Number(cols[lonIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
    const wt = wtIdx >= 0 && cols[wtIdx] ? Number(cols[wtIdx]) : undefined;
    const ph = phIdx >= 0 && cols[phIdx] ? Number(cols[phIdx]) : undefined;
    const foc = focIdx >= 0 && cols[focIdx] ? Number(cols[focIdx]) : undefined;
    out.push({
      site_id: `csv_${i}_${lat.toFixed(2)}_${lon.toFixed(2)}`,
      name: (nameIdx >= 0 && cols[nameIdx]) || `CSV Plot ${i}`,
      region: (regionIdx >= 0 && cols[regionIdx]) || "Uploaded CSV",
      crop_system: (cropIdx >= 0 && cols[cropIdx]) || "Custom Trial Plot",
      lat,
      lon,
      water_table_cm: wt != null && Number.isFinite(wt) ? wt : undefined,
      soil_ph: ph != null && Number.isFinite(ph) ? ph : undefined,
      f_oc: foc != null && Number.isFinite(foc) ? foc : undefined,
    });
  }
  if (out.length === 0) {
    throw new Error("No valid lat/lon coordinate rows parsed from CSV.");
  }
  return out.slice(0, 40);
}

function verdictPillClass(verdict: string): string {
  if (verdict === "go") return "bg-emerald-500/15 border-emerald-500/40 text-emerald-200";
  if (verdict === "caution") return "bg-amber-500/15 border-amber-500/40 text-amber-200";
  return "bg-rose-500/15 border-rose-500/40 text-rose-200";
}

function sprayPillClass(status: string): string {
  if (status === "Clear") return "bg-emerald-500/15 border-emerald-500/40 text-emerald-200";
  if (status.includes("Caution")) return "bg-amber-500/15 border-amber-500/40 text-amber-200";
  return "bg-rose-500/15 border-rose-500/40 text-rose-200";
}

function summarizeTrialSites(
  prev: GisFieldTrialResponse,
  nextSites: GisFieldSiteResult[]
): GisFieldTrialResponse {
  const goCount = nextSites.filter((s) => s.verdict === "go").length;
  const cautionCount = nextSites.filter((s) => s.verdict === "caution").length;
  const stopCount = nextSites.filter((s) => s.verdict === "stop").length;
  const score = (s: GisFieldSiteResult) =>
    (s.tfa_warning ? 50 : 0) +
    s.groundwater_reach_pct * 1.6 +
    s.runoff_edge_of_field_pct * 1.8 +
    Math.max(0, s.gus_score - 1.5) * 10 +
    (s.carryover_risk === "High Carryover" ? 12 : 0);
  const ranked = [...nextSites].sort((a, b) => score(a) - score(b));
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const layperson =
    best && worst
      ? `Across ${nextSites.length} field trial sites (${goCount} Go · ${cautionCount} Caution · ${stopCount} Stop) with a ${prev.buffer_width_m.toFixed(0)} m buffer: safest conditions are in ${best.name} (${best.soil_texture_label}), while highest risk is in ${worst.name} (GW reach ${worst.groundwater_reach_pct.toFixed(1)}%, runoff ${worst.runoff_edge_of_field_pct.toFixed(1)}%, Q10 DT50 ${worst.dt50_site_days.toFixed(0)} d).`
      : prev.layperson_summary;
  const chemist =
    best && worst
      ? `DT50(20C)=${prev.dt50_20c_days.toFixed(1)}d | Sites=${nextSites.length} (Go=${goCount}, Caution=${cautionCount}, Stop=${stopCount}) | Buffer=${prev.buffer_width_m.toFixed(0)}m | Best=${best.name} (GUS ${best.gus_score.toFixed(2)}) | Worst=${worst.name} (GUS ${worst.gus_score.toFixed(2)}, GW ${worst.groundwater_reach_pct.toFixed(1)}%, Runoff ${worst.runoff_edge_of_field_pct.toFixed(1)}%).`
      : prev.chemist_summary;
  return {
    ...prev,
    total_sites: nextSites.length,
    go_count: goCount,
    caution_count: cautionCount,
    stop_count: stopCount,
    best_site_name: best?.name ?? prev.best_site_name,
    worst_site_name: worst?.name ?? prev.worst_site_name,
    layperson_summary: layperson,
    chemist_summary: chemist,
    sites: nextSites,
  };
}

export const GisFieldTrialSubPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  audience,
}) => {
  const [bufferWidthM, setBufferWidthM] = useState(5);
  const [customSites, setCustomSites] = useState<GisSiteInput[]>([]);
  const [res, setRes] = useState<GisFieldTrialResponse | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const [probingCoords, setProbingCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveElapsed = useElapsedSeconds(liveRefreshing);

  const runSimulation = useCallback(
    async (opts: {
      smiles: string;
      buf: number;
      extraSites: GisSiteInput[];
      useLive: boolean;
    }) => {
      if (!opts.smiles.trim()) return;
      if (opts.useLive) setLiveRefreshing(true);
      else setLoading(true);
      setErr(null);
      try {
        const data = await mollabApi.simulateGisFieldTrials({
          smiles: opts.smiles,
          buffer_width_m: opts.buf,
          include_benchmarks: true,
          use_live_gis: opts.useLive,
          sites: opts.extraSites,
        });
        setRes(data);
        setSelectedSiteId((prev) =>
          prev && data.sites.some((s) => s.site_id === prev) ? prev : data.sites[0]?.site_id ?? null
        );
      } catch (e) {
        setErr(e instanceof Error ? e.message : "GIS field trial simulation failed.");
      } finally {
        setLoading(false);
        setLiveRefreshing(false);
      }
    },
    []
  );

  // Auto-load fast benchmark sweep on active compound / buffer change (never auto-fires live external fetch)
  useEffect(() => {
    void runSimulation({
      smiles: activeSmiles,
      buf: bufferWidthM,
      extraSites: customSites,
      useLive: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles, bufferWidthM]);

  const handleMapClick = async (lat: number, lon: number) => {
    if (!activeSmiles.trim() || probingCoords) return;
    setProbingCoords({ lat, lon });
    setErr(null);
    setUploadMsg(null);
    try {
      const site = await mollabApi.probeGisFieldSite({
        smiles: activeSmiles,
        lat,
        lon,
        buffer_width_m: bufferWidthM,
        use_live_gis: !IS_STANDALONE,
      });
      setCustomSites((prev) => [
        ...prev.filter((p) => p.site_id !== site.site_id),
        {
          site_id: site.site_id,
          name: site.name,
          region: site.region,
          crop_system: site.crop_system,
          lat: site.lat,
          lon: site.lon,
          water_table_cm: site.water_table_cm,
        },
      ]);
      setRes((prev) => {
        if (!prev) return prev;
        const filtered = prev.sites.filter((s) => s.site_id !== site.site_id);
        return summarizeTrialSites(prev, [...filtered, site]);
      });
      setSelectedSiteId(site.site_id);
      setUploadMsg(
        `Added custom pin at (${lat.toFixed(2)}°, ${lon.toFixed(2)}°) · ${site.data_source}`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not probe clicked map coordinate.");
    } finally {
      setProbingCoords(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    setErr(null);
    setUploadMsg(null);
    try {
      const text = await file.text();
      const parsed = parseTrialPlotsFile(text, file.name);
      const merged = [
        ...customSites.filter((c) => !parsed.some((p) => p.site_id === c.site_id)),
        ...parsed,
      ].slice(0, 40);
      setCustomSites(merged);
      setUploadMsg(`Loaded ${parsed.length} custom trial plot(s) from ${file.name}.`);
      await runSimulation({
        smiles: activeSmiles,
        buf: bufferWidthM,
        extraSites: merged,
        useLive: false,
      });
      if (parsed[0]?.site_id) setSelectedSiteId(parsed[0].site_id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not parse uploaded CSV/GeoJSON file.");
    }
  };

  const handleLoadSamplePlots = async () => {
    setErr(null);
    const merged = [
      ...customSites.filter((c) => !SAMPLE_FARM_PLOTS.some((s) => s.site_id === c.site_id)),
      ...SAMPLE_FARM_PLOTS,
    ];
    setCustomSites(merged);
    setUploadMsg("Loaded 3 sample trial plots (Lincoln NE, Châteaudun FR, Toowoomba AU).");
    await runSimulation({
      smiles: activeSmiles,
      buf: bufferWidthM,
      extraSites: merged,
      useLive: false,
    });
    setSelectedSiteId(SAMPLE_FARM_PLOTS[0].site_id ?? null);
  };

  const handleRemoveCustomSite = (siteId: string) => {
    const nextCustom = customSites.filter((c) => c.site_id !== siteId);
    setCustomSites(nextCustom);
    setRes((prev) => {
      if (!prev) return prev;
      return summarizeTrialSites(
        prev,
        prev.sites.filter((s) => s.site_id !== siteId)
      );
    });
    if (selectedSiteId === siteId) {
      setSelectedSiteId(res?.sites.find((s) => s.site_id !== siteId)?.site_id ?? null);
    }
  };

  const handleExportCsv = () => {
    if (!res?.sites?.length) return;
    const cols = [
      "name",
      "region",
      "lat",
      "lon",
      "verdict",
      "data_source",
      "soil_texture_label",
      "soil_ph",
      "f_oc",
      "soil_temp_c",
      "rain_30d_mm",
      "slope_pct",
      "dt50_20c_days",
      "dt50_site_days",
      "carryover_risk",
      "log_koc_at_ph",
      "gus_score",
      "parent_max_depth_cm",
      "groundwater_reach_pct",
      "runoff_edge_of_field_pct",
      "recommended_min_buffer_m",
      "spray_window_status",
      "tfa_warning",
    ];
    const header = cols.join(",");
    const rows = res.sites.map((s) =>
      cols
        .map((k) => {
          const val = (s as any)[k];
          const str = String(val ?? "");
          return str.includes(",") ? `"${str.replace(/"/g, '""')}"` : str;
        })
        .join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeName || "mollab").replace(/[^a-zA-Z0-9_-]+/g, "_")}_gis_field_trials.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedSite: GisFieldSiteResult | null = useMemo(() => {
    if (!res?.sites?.length) return null;
    return res.sites.find((s) => s.site_id === selectedSiteId) ?? res.sites[0];
  }, [res, selectedSiteId]);

  return (
    <div className="space-y-4 text-xs">
      {/* Control Toolbar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
              <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
              Global Field Trial Site Simulator
            </span>
            <InfoTooltip term="gis_field_trial" showIcon>
              <span className="text-[11px] text-slate-400">
                SoilGrids v2 + Open-Meteo + EFSA FOCUS Q10 DT50
              </span>
            </InfoTooltip>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Buffer width slider */}
            <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
              <span>Buffer:</span>
              <input
                type="range"
                min={0}
                max={30}
                step={5}
                value={bufferWidthM}
                onChange={(e) => setBufferWidthM(Number(e.target.value))}
                className="w-20 accent-emerald-400"
              />
              <span className="font-mono text-emerald-300 w-7 text-right">{bufferWidthM} m</span>
            </label>

            {!IS_STANDALONE && (
              <button
                type="button"
                disabled={liveRefreshing || loading}
                onClick={() =>
                  void runSimulation({
                    smiles: activeSmiles,
                    buf: bufferWidthM,
                    extraSites: customSites,
                    useLive: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-200 font-semibold text-[11px] disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Fetch live ISRIC SoilGrids v2 soil properties, Open-Meteo 30d rainfall/soil temp, and terrain slope for every pin"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${liveRefreshing ? "animate-spin" : ""}`} />
                {liveRefreshing
                  ? `Fetching Live GIS... (${formatElapsed(liveElapsed)})`
                  : "Refresh Live SoilGrids & Weather"}
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.geojson,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleUploadFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
              title="Upload CSV (name, lat, lon) or GeoJSON Point/Polygon FeatureCollection"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              Upload CSV / GeoJSON
            </button>

            <button
              type="button"
              onClick={() => void handleLoadSamplePlots()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-200 font-semibold text-[11px] whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              Load Sample 3-Farm CSV
            </button>

            <button
              type="button"
              disabled={!res?.sites?.length}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              Export CSV
            </button>

            {res && (
              <SaveToNotebookButton
                entryKey={`gis-trials:${res.canonical_smiles}:${res.total_sites}:${res.buffer_width_m}`}
                className="whitespace-nowrap shrink-0"
                buildPayload={() => {
                  const tableRows = res.sites
                    .map(
                      (s) =>
                        `| ${s.name} | ${s.verdict.toUpperCase()} | ${s.soil_texture_label} | ${s.soil_ph.toFixed(1)} | ${s.dt50_site_days.toFixed(0)} d | ${s.log_koc_at_ph.toFixed(2)} | ${s.gus_score.toFixed(2)} | ${s.groundwater_reach_pct.toFixed(1)}% | ${s.runoff_edge_of_field_pct.toFixed(1)}% | ${s.recommended_min_buffer_m.toFixed(0)} m |`
                    )
                    .join("\n");
                  return {
                    title: `${activeName || "Candidate"} — GIS Field Trial Plan (${res.total_sites} sites)`,
                    content: [
                      `### Summary (${res.go_count} Go · ${res.caution_count} Caution · ${res.stop_count} Stop)`,
                      res.layperson_summary,
                      "",
                      `**Chemist Detail:** \`${res.chemist_summary}\``,
                      "",
                      "| Site | Verdict | Soil | pH | Q10 DT50 | log Koc(pH) | GUS | GW Reach | Runoff | Rec Buffer |",
                      "|---|---|---|---|---|---|---|---|---|---|",
                      tableRows,
                    ].join("\n"),
                    category: "lab_note",
                    status: "active_hypothesis",
                    active_smiles: res.canonical_smiles,
                    active_name: activeName || res.canonical_smiles,
                    tags: ["gis", "field-trial", "env-fate"],
                    molecules: [
                      {
                        name: activeName || "Candidate",
                        smiles: res.canonical_smiles,
                        role: "Lead",
                      },
                    ],
                    metrics: [
                      { label: "Best Site", value: res.best_site_name, tone: "emerald" },
                      { label: "Worst Site", value: res.worst_site_name, tone: "rose" },
                      { label: "DT50 (20°C)", value: `${res.dt50_20c_days} d`, tone: "cyan" },
                    ],
                  };
                }}
              />
            )}
          </div>
        </div>

        {/* Summary Strip honoring Dual View | Plain English | Chemist Detail */}
        {res && (
          <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-semibold">
                {res.go_count} Go
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold">
                {res.caution_count} Caution
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-200 font-semibold">
                {res.stop_count} Stop
              </span>
              <span className="text-slate-400">
                Base DT50 (20 °C): <strong className="text-slate-200 font-mono">{res.dt50_20c_days} d</strong>
              </span>
              {res.use_live_gis && (
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px]">
                  Live SoilGrids / Open-Meteo
                </span>
              )}
              {uploadMsg && <span className="text-emerald-300">{uploadMsg}</span>}
            </div>
            {(audience === "dual" || audience === "plain") && (
              <p className="text-[11.5px] text-slate-200 leading-relaxed">{res.layperson_summary}</p>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <p className="text-[10.5px] font-mono text-cyan-300/90 leading-snug">{res.chemist_summary}</p>
            )}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">
            {err}
          </div>
        )}
      </div>

      {/* Split Map + Selected Site Telemetry Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7">
          <Suspense
            fallback={
              <div className="h-[430px] rounded-xl border border-slate-800 bg-[#070d18] flex items-center justify-center text-slate-400">
                Loading interactive Leaflet map...
              </div>
            }
          >
            <LeafletTrialMap
              sites={res?.sites || []}
              selectedSiteId={selectedSite?.site_id ?? null}
              probingCoords={probingCoords}
              onSelectSite={setSelectedSiteId}
              onMapClick={(lat, lon) => void handleMapClick(lat, lon)}
            />
          </Suspense>
        </div>

        {/* Selected Site Telemetry Card */}
        <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 min-h-[430px]">
          {!selectedSite ? (
            <div className="text-slate-400 py-12 text-center">
              {loading ? "Scoring global trial sites..." : "Select a site on the map or table to inspect soil & climate physics."}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-white">{selectedSite.name}</h3>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${verdictPillClass(selectedSite.verdict)}`}>
                      {selectedSite.verdict}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5">
                    {selectedSite.region} · {selectedSite.crop_system} ·{" "}
                    <span className="font-mono">
                      {selectedSite.lat.toFixed(2)}°, {selectedSite.lon.toFixed(2)}°
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[9.5px] text-cyan-200 whitespace-nowrap">
                  {selectedSite.data_source}
                </span>
              </div>

              {/* Soil Texture Stacked Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-slate-200 flex items-center gap-1">
                    {selectedSite.soil_texture_label}
                    <InfoTooltip term="soilgrids" showIcon>{""}</InfoTooltip>
                  </span>
                  <span className="font-mono text-slate-400">
                    pH {selectedSite.soil_ph.toFixed(1)} · f<sub>oc</sub> {(selectedSite.f_oc * 100).toFixed(2)}% · ρ<sub>b</sub> {selectedSite.rho_b.toFixed(2)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex border border-slate-800">
                  <div
                    style={{ width: `${selectedSite.sand_pct}%` }}
                    className="bg-amber-400/80"
                    title={`Sand ${selectedSite.sand_pct}%`}
                  />
                  <div
                    style={{ width: `${selectedSite.silt_pct}%` }}
                    className="bg-sky-400/80"
                    title={`Silt ${selectedSite.silt_pct}%`}
                  />
                  <div
                    style={{ width: `${selectedSite.clay_pct}%` }}
                    className="bg-rose-400/80"
                    title={`Clay ${selectedSite.clay_pct}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>Sand {selectedSite.sand_pct.toFixed(0)}%</span>
                  <span>Silt {selectedSite.silt_pct.toFixed(0)}%</span>
                  <span>Clay {selectedSite.clay_pct.toFixed(0)}%</span>
                </div>
              </div>

              {/* Physics KPI Grid */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Thermometer className="w-3 h-3 text-amber-300" />
                    Q10 Soil DT50
                    <InfoTooltip term="q10_dt50" showIcon>{""}</InfoTooltip>
                  </div>
                  <div className="text-sm font-bold font-mono text-slate-100 mt-0.5">
                    {selectedSite.dt50_site_days.toFixed(0)} d{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      (vs {selectedSite.dt50_20c_days.toFixed(0)} d)
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {selectedSite.soil_temp_c.toFixed(1)} °C · {selectedSite.carryover_risk}
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">log K<sub>oc</sub>(pH) · GUS</div>
                  <div className="text-sm font-bold font-mono text-cyan-200 mt-0.5">
                    {selectedSite.log_koc_at_ph.toFixed(2)}{" "}
                    <span className="text-slate-500">·</span>{" "}
                    {selectedSite.gus_score.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    R<sub>f</sub> {selectedSite.retardation_factor.toFixed(2)} · {selectedSite.gus_class}
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <CloudRain className="w-3 h-3 text-cyan-300" />
                    30d Plume vs. Water Table
                  </div>
                  <div className="text-sm font-bold font-mono text-slate-100 mt-0.5">
                    {selectedSite.parent_max_depth_cm.toFixed(0)} cm{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      / {selectedSite.water_table_cm.toFixed(0)} cm
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    GW reach {selectedSite.groundwater_reach_pct.toFixed(1)}% · {selectedSite.rain_30d_mm.toFixed(0)} mm rain
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">Slope Runoff &amp; Buffer</div>
                  <div className="text-sm font-bold font-mono text-slate-100 mt-0.5">
                    {selectedSite.runoff_edge_of_field_pct.toFixed(1)}%{" "}
                    <span className="text-[10px] font-normal text-emerald-300">
                      (rec ≥ {selectedSite.recommended_min_buffer_m.toFixed(0)} m)
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Slope {selectedSite.slope_pct.toFixed(1)}% · Elev {selectedSite.elevation_m.toFixed(0)} m
                  </div>
                </div>
              </div>

              {/* 48h Spray Window */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold text-slate-200 inline-flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5 text-sky-300" />
                    48h Spray Window
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${sprayPillClass(selectedSite.spray_window_status)}`}>
                    {selectedSite.spray_window_status}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  {selectedSite.next_48h_rain_mm.toFixed(1)} mm rain · {selectedSite.next_48h_max_wind_kmh.toFixed(0)} km/h max wind.{" "}
                  {selectedSite.spray_window_note}
                </div>
              </div>

              {selectedSite.tfa_warning && (
                <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 text-[10.5px] flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-300" />
                  <span>
                    <strong>TFA Precursor (-CF3):</strong> mobile degradate plume down to{" "}
                    {selectedSite.tfa_max_depth_cm.toFixed(0)} cm ({selectedSite.tfa_groundwater_reach_pct.toFixed(1)}% GW reach).
                  </span>
                </div>
              )}

              {selectedSite.warnings.length > 0 && (
                <ul className="space-y-1 text-[10.5px] text-amber-200/90 list-disc list-inside">
                  {selectedSite.warnings.slice(0, 3).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}

              {(audience === "dual" || audience === "plain") && selectedSite.agronomic_note && (
                <p className="text-[10.5px] text-slate-400 italic border-t border-slate-800/80 pt-2">
                  {selectedSite.agronomic_note}
                </p>
              )}
              {audience === "chemist" && (
                <p className="text-[10px] font-mono text-cyan-300/90 border-t border-slate-800/80 pt-2 break-words">
                  {selectedSite.chemist_summary}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Multi-Site Comparison Matrix */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Multi-Site Field Trial Stress-Test Matrix ({res?.sites?.length || 0} Sites)
          </h4>
          <span className="text-[10.5px] text-slate-400">
            Click any row to focus that station on the map
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-950/70 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 px-3 sticky left-0 bg-slate-950/95 z-10">Site</th>
                <th className="py-2 px-2.5">Verdict</th>
                <th className="py-2 px-2.5">Soil &amp; Texture</th>
                <th className="py-2 px-2.5">pH / f<sub>oc</sub></th>
                <th className="py-2 px-2.5">T (°C) / Q10 DT50</th>
                <th className="py-2 px-2.5">log K<sub>oc</sub> / GUS</th>
                <th className="py-2 px-2.5">30d Plume / GW</th>
                <th className="py-2 px-2.5">Slope / Runoff / Buf</th>
                <th className="py-2 px-2.5">48h Spray</th>
                <th className="py-2 px-2.5">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(res?.sites || []).map((site) => {
                const isSelected = site.site_id === selectedSite?.site_id;
                return (
                  <tr
                    key={site.site_id}
                    onClick={() => setSelectedSiteId(site.site_id)}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-cyan-500/10" : "hover:bg-slate-900/70"
                    }`}
                  >
                    <td
                      className={`py-2 px-3 sticky left-0 z-10 font-semibold text-slate-100 whitespace-nowrap ${
                        isSelected ? "bg-[#0f1f33]" : "bg-[#0d1424]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{site.name}</span>
                        {!site.is_benchmark && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveCustomSite(site.site_id);
                            }}
                            title="Remove custom pin"
                            className="p-0.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-300"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="text-[9.5px] font-normal text-slate-400">{site.region}</div>
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${verdictPillClass(site.verdict)}`}>
                        {site.verdict}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                      {site.soil_texture_label}
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-300 whitespace-nowrap">
                      {site.soil_ph.toFixed(1)} / {(site.f_oc * 100).toFixed(1)}%
                    </td>
                    <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                      <span className="text-slate-300">{site.soil_temp_c.toFixed(0)}°C</span> ·{" "}
                      <span className={site.carryover_risk === "High Carryover" ? "text-amber-300 font-semibold" : "text-slate-100"}>
                        {site.dt50_site_days.toFixed(0)} d
                      </span>
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-200 whitespace-nowrap">
                      {site.log_koc_at_ph.toFixed(2)} / {site.gus_score.toFixed(2)}
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-200 whitespace-nowrap">
                      {site.parent_max_depth_cm.toFixed(0)} cm · {site.groundwater_reach_pct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-200 whitespace-nowrap">
                      {site.slope_pct.toFixed(1)}% · {site.runoff_edge_of_field_pct.toFixed(1)}% ·{" "}
                      <span className="text-emerald-300">≥{site.recommended_min_buffer_m.toFixed(0)}m</span>
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${sprayPillClass(site.spray_window_status)}`}>
                        {site.spray_window_status}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-[10px] text-slate-400 whitespace-nowrap">
                      {site.data_source}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
