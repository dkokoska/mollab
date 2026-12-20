import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, Loader2, MapPin } from "lucide-react";
import type { GisFieldSiteResult } from "../../types";

interface Props {
  sites: GisFieldSiteResult[];
  selectedSiteId: string | null;
  probingCoords?: { lat: number; lon: number } | null;
  onSelectSite: (siteId: string) => void;
  onMapClick: (lat: number, lon: number) => void;
}

const DARK_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const DARK_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
const SATELLITE_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

function verdictColor(verdict: string): string {
  if (verdict === "go") return "#10b981";
  if (verdict === "caution") return "#f59e0b";
  return "#f43f5e";
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const LeafletTrialMap: React.FC<Props> = ({
  sites,
  selectedSiteId,
  probingCoords,
  onSelectSite,
  onMapClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const onSelectSiteRef = useRef(onSelectSite);
  const prevSelectedRef = useRef<string | null>(null);
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");

  onMapClickRef.current = onMapClick;
  onSelectSiteRef.current = onSelectSite;

  // Initialize Leaflet map once with StrictMode-safe cleanup
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [24, -18],
      zoom: 2,
      minZoom: 2,
      maxZoom: 16,
      worldCopyJump: true,
      attributionControl: true,
    });

    const initialLayer = L.layerGroup([
      L.tileLayer(DARK_TILES, {
        maxZoom: 16,
        attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap",
      }),
      L.tileLayer(DARK_LABELS, {
        maxZoom: 16,
      }),
    ]).addTo(map);

    const markersGroup = L.layerGroup().addTo(map);

    map.on("click", (evt: L.LeafletMouseEvent) => {
      onMapClickRef.current(evt.latlng.lat, evt.latlng.lng);
    });

    mapRef.current = map;
    tileLayerRef.current = initialLayer;
    markersLayerRef.current = markersGroup;

    // Ensure crisp layout once flex/grid container settles
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Switch basemap tiles cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    if (basemap === "dark") {
      tileLayerRef.current = L.layerGroup([
        L.tileLayer(DARK_TILES, {
          maxZoom: 16,
          attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap",
        }),
        L.tileLayer(DARK_LABELS, { maxZoom: 16 }),
      ]).addTo(map);
    } else {
      tileLayerRef.current = L.layerGroup([
        L.tileLayer(SATELLITE_TILES, {
          maxZoom: 19,
          attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
        }),
      ]).addTo(map);
    }
  }, [basemap]);

  // Render site markers
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const site of sites) {
      const isSelected = site.site_id === selectedSiteId;
      const color = verdictColor(site.verdict);

      if (isSelected) {
        L.circleMarker([site.lat, site.lon], {
          radius: 14,
          color: "#ffffff",
          weight: 2,
          fillColor: color,
          fillOpacity: 0.25,
          interactive: false,
        }).addTo(group);
      }

      const marker = L.circleMarker([site.lat, site.lon], {
        radius: isSelected ? 9 : site.is_benchmark ? 7.5 : 8,
        color: isSelected ? "#ffffff" : "#0b1426",
        weight: isSelected ? 2.5 : 1.75,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const verdictText =
        site.verdict === "go" ? "GO" : site.verdict === "caution" ? "CAUTION" : "STOP";
      marker.bindTooltip(
        `<div style="font-size:11px;line-height:1.35;color:#f1f5f9;">
          <div style="font-weight:700;">${escapeHtml(site.name)}</div>
          <div style="color:${color};font-weight:700;font-size:10px;letter-spacing:.03em;">${verdictText} · ${escapeHtml(site.soil_texture_label)}</div>
          <div style="color:#cbd5e1;font-family:monospace;font-size:10px;">
            pH ${site.soil_ph.toFixed(1)} · DT50(T) ${site.dt50_site_days.toFixed(0)}d · GUS ${site.gus_score.toFixed(2)}
          </div>
        </div>`,
        {
          direction: "top",
          offset: [0, -8],
          opacity: 0.98,
          className: "mollab-leaflet-tooltip",
        }
      );

      marker.on("click", (evt) => {
        L.DomEvent.stopPropagation(evt);
        onSelectSiteRef.current(site.site_id);
      });

      marker.addTo(group);
    }

    if (probingCoords) {
      L.circleMarker([probingCoords.lat, probingCoords.lon], {
        radius: 8,
        color: "#38bdf8",
        weight: 2,
        dashArray: "4 3",
        fillColor: "#0ea5e9",
        fillOpacity: 0.35,
        interactive: false,
      }).addTo(group);
    }
  }, [sites, selectedSiteId, probingCoords]);

  // Smoothly pan when selected site changes from outside clicks (e.g. table row)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedSiteId || prevSelectedRef.current === selectedSiteId) return;
    prevSelectedRef.current = selectedSiteId;
    const site = sites.find((s) => s.site_id === selectedSiteId);
    if (!site) return;
    const nextZoom = Math.max(map.getZoom(), 4);
    map.flyTo([site.lat, site.lon], nextZoom, { duration: 0.65 });
  }, [selectedSiteId, sites]);

  return (
    <div className="relative isolate z-0 h-[430px] w-full rounded-xl overflow-hidden border border-slate-800 bg-[#070d18]">
      <style>{`
        .mollab-leaflet-tooltip {
          background: #0d1424 !important;
          border: 1px solid #334155 !important;
          border-radius: 8px !important;
          box-shadow: 0 8px 24px rgba(0,0,0,0.45) !important;
          padding: 6px 8px !important;
        }
        .mollab-leaflet-tooltip::before {
          border-top-color: #334155 !important;
        }
        .leaflet-container {
          background: #070d18 !important;
          font-family: inherit !important;
          cursor: crosshair !important;
        }
        .leaflet-control-attribution {
          background: rgba(11, 17, 32, 0.78) !important;
          color: #94a3b8 !important;
          font-size: 9px !important;
        }
        .leaflet-control-attribution a {
          color: #38bdf8 !important;
        }
        .leaflet-control-zoom a {
          background: #0d1424 !important;
          color: #e2e8f0 !important;
          border-color: #334155 !important;
        }
        .leaflet-control-zoom a:hover {
          background: #1e293b !important;
        }
      `}</style>

      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Top-right Basemap Toggle */}
      <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1 bg-[#0b1426]/90 backdrop-blur border border-slate-700/80 rounded-lg p-0.5 text-[10.5px]">
        <Layers className="w-3 h-3 text-slate-400 ml-1.5 mr-0.5 shrink-0" />
        <button
          type="button"
          onClick={() => setBasemap("dark")}
          className={`px-2 py-1 rounded-md font-semibold transition ${
            basemap === "dark"
              ? "bg-cyan-500/25 border border-cyan-500/50 text-cyan-200"
              : "border border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Dark Map
        </button>
        <button
          type="button"
          onClick={() => setBasemap("satellite")}
          className={`px-2 py-1 rounded-md font-semibold transition ${
            basemap === "satellite"
              ? "bg-emerald-500/25 border border-emerald-500/50 text-emerald-200"
              : "border border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Satellite
        </button>
      </div>

      {/* Bottom-left Legend & Click Hint */}
      <div className="absolute bottom-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-2 bg-[#0b1426]/90 backdrop-blur border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-[10.5px] text-slate-200 pointer-events-none">
        <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
          Go
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-amber-300">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
          Caution
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-rose-300">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
          Stop
        </span>
        <span className="text-slate-600">|</span>
        <span className="inline-flex items-center gap-1 text-slate-300">
          <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
          Click map to probe live SoilGrids + weather
        </span>
      </div>

      {probingCoords && (
        <div className="absolute top-2.5 left-12 z-[400] inline-flex items-center gap-1.5 bg-[#0b1426]/92 backdrop-blur border border-cyan-500/50 rounded-lg px-2.5 py-1.5 text-[11px] text-cyan-200 shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>
            Probing ({probingCoords.lat.toFixed(2)}°, {probingCoords.lon.toFixed(2)}°)...
          </span>
        </div>
      )}
    </div>
  );
};
