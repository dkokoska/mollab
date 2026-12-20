"""GIS Field Trial Site Simulator — global benchmark sites, live SoilGrids v2 + Open-Meteo
weather/elevation telemetry, EFSA FOCUS Q10 temperature-adjusted DT50, and slope/buffer runoff.
"""

from __future__ import annotations

import logging
import math
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

import requests

from .chem import compute_full_rdkit_profile
from .db import load_cache, save_cache
from .env_fate import (
    classify_gus,
    classify_persistence,
    compute_gus,
    compute_log_koc_at_ph,
    estimate_soil_dt50,
)
from .field_agronomy import _agro_acid_override, _has_smarts

logger = logging.getLogger(__name__)

_SOILGRIDS_URL = "https://rest.isric.org/soilgrids/v2.0/properties/query"
_OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
_OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
_GIS_CACHE_TTL_SECONDS = 21600  # 6 hours

BENCHMARK_FIELD_SITES: List[Dict[str, Any]] = [
    {
        "site_id": "us_iowa_ames",
        "name": "Ames, Iowa",
        "region": "US Corn Belt",
        "crop_system": "Corn / Soybean",
        "lat": 42.0308,
        "lon": -93.6319,
        "soil_texture_label": "Clarion Loam",
        "sand_pct": 38.0,
        "silt_pct": 38.0,
        "clay_pct": 24.0,
        "f_oc": 0.032,
        "soil_ph": 6.4,
        "rho_b": 1.32,
        "rain_30d_mm": 98.0,
        "max_daily_rain_mm": 28.0,
        "soil_temp_c": 18.5,
        "slope_pct": 2.4,
        "elevation_m": 287.0,
        "water_table_cm": 135.0,
        "spray_window_status": "Clear",
        "spray_window_note": "Calm wind and low rain forecast over next 48h.",
        "next_48h_rain_mm": 0.8,
        "next_48h_max_wind_kmh": 13.5,
        "agronomic_note": "Balanced fertile Midwest loam — US baseline for pre- and post-emergent corn/soy trials.",
    },
    {
        "site_id": "us_ca_fresno",
        "name": "Fresno, California",
        "region": "Central Valley",
        "crop_system": "Specialty / Orchard / Cotton",
        "lat": 36.7378,
        "lon": -119.7871,
        "soil_texture_label": "Sandy Loam",
        "sand_pct": 64.0,
        "silt_pct": 24.0,
        "clay_pct": 12.0,
        "f_oc": 0.008,
        "soil_ph": 7.8,
        "rho_b": 1.48,
        "rain_30d_mm": 34.0,
        "max_daily_rain_mm": 11.0,
        "soil_temp_c": 24.0,
        "slope_pct": 0.9,
        "elevation_m": 94.0,
        "water_table_cm": 160.0,
        "spray_window_status": "Clear",
        "spray_window_note": "Dry, warm irrigated valley conditions — watch tank evaporation/drift.",
        "next_48h_rain_mm": 0.0,
        "next_48h_max_wind_kmh": 14.0,
        "agronomic_note": "Alkaline low-OM sandy loam — weak-acid actives ionize strongly and lose soil sorption (lower log Koc).",
    },
    {
        "site_id": "us_fl_gainesville",
        "name": "Gainesville, Florida",
        "region": "Florida Ridge",
        "crop_system": "Citrus / Turf / Vegetables",
        "lat": 29.6516,
        "lon": -82.3248,
        "soil_texture_label": "Coarse Sand",
        "sand_pct": 91.0,
        "silt_pct": 5.0,
        "clay_pct": 4.0,
        "f_oc": 0.004,
        "soil_ph": 5.9,
        "rho_b": 1.60,
        "rain_30d_mm": 152.0,
        "max_daily_rain_mm": 44.0,
        "soil_temp_c": 25.0,
        "slope_pct": 1.1,
        "elevation_m": 54.0,
        "water_table_cm": 65.0,
        "spray_window_status": "Wash-Off / Drift Risk",
        "spray_window_note": "Subtropical convective showers expected within 48h — rainfastness risk.",
        "next_48h_rain_mm": 14.5,
        "next_48h_max_wind_kmh": 19.0,
        "agronomic_note": "Worst-case US groundwater stress site: very low organic carbon, shallow water table, heavy rainfall.",
    },
    {
        "site_id": "us_tx_lubbock",
        "name": "Lubbock, Texas",
        "region": "High Plains",
        "crop_system": "Cotton / Sorghum / Wheat",
        "lat": 33.5779,
        "lon": -101.8552,
        "soil_texture_label": "Calcareous Clay Loam",
        "sand_pct": 33.0,
        "silt_pct": 34.0,
        "clay_pct": 33.0,
        "f_oc": 0.011,
        "soil_ph": 8.0,
        "rho_b": 1.38,
        "rain_30d_mm": 28.0,
        "max_daily_rain_mm": 12.0,
        "soil_temp_c": 22.0,
        "slope_pct": 1.4,
        "elevation_m": 992.0,
        "water_table_cm": 220.0,
        "spray_window_status": "Caution (Wind/Rain)",
        "spray_window_note": "Open-plains gusts near 22 km/h — use coarse drift-reduction nozzles.",
        "next_48h_rain_mm": 0.2,
        "next_48h_max_wind_kmh": 22.5,
        "agronomic_note": "High-pH calcareous soil — classic stress test for sulfonylurea/imidazolinone alkaline persistence & carryover.",
    },
    {
        "site_id": "eu_de_hamburg",
        "name": "Hamburg, Germany",
        "region": "EU FOCUS",
        "crop_system": "Winter Wheat / Oilseed Rape",
        "lat": 53.5511,
        "lon": 9.9937,
        "soil_texture_label": "FOCUS Sandy Loam",
        "sand_pct": 60.0,
        "silt_pct": 30.0,
        "clay_pct": 10.0,
        "f_oc": 0.015,
        "soil_ph": 6.6,
        "rho_b": 1.42,
        "rain_30d_mm": 82.0,
        "max_daily_rain_mm": 19.0,
        "soil_temp_c": 12.5,
        "slope_pct": 2.1,
        "elevation_m": 22.0,
        "water_table_cm": 110.0,
        "spray_window_status": "Caution (Wind/Rain)",
        "spray_window_note": "Maritime drizzle possible within 48h — check adjuvant rainfastness.",
        "next_48h_rain_mm": 3.8,
        "next_48h_max_wind_kmh": 18.5,
        "agronomic_note": "Official EU FOCUS groundwater benchmark archetype: cool maritime climate slows microbial DT50.",
    },
    {
        "site_id": "eu_uk_rothamsted",
        "name": "Rothamsted, UK",
        "region": "Broadbalk Station",
        "crop_system": "Winter Cereals / Barley",
        "lat": 51.8094,
        "lon": -0.3562,
        "soil_texture_label": "Silty Clay Loam",
        "sand_pct": 18.0,
        "silt_pct": 52.0,
        "clay_pct": 30.0,
        "f_oc": 0.022,
        "soil_ph": 6.8,
        "rho_b": 1.30,
        "rain_30d_mm": 94.0,
        "max_daily_rain_mm": 24.0,
        "soil_temp_c": 11.5,
        "slope_pct": 4.2,
        "elevation_m": 128.0,
        "water_table_cm": 115.0,
        "spray_window_status": "Caution (Wind/Rain)",
        "spray_window_note": "Cool, breezy Atlantic window — monitor runoff buffers on sloped chalk/clay fields.",
        "next_48h_rain_mm": 4.6,
        "next_48h_max_wind_kmh": 21.0,
        "agronomic_note": "Historic long-term trial site: cool wet soils drive slower Q10 breakdown and surface-runoff pressure.",
    },
    {
        "site_id": "br_mt_sorriso",
        "name": "Sorriso, Mato Grosso",
        "region": "Brazil Cerrado",
        "crop_system": "Soybean / Safrinha Corn",
        "lat": -12.5425,
        "lon": -55.7211,
        "soil_texture_label": "Acidic Oxisol Clay",
        "sand_pct": 28.0,
        "silt_pct": 17.0,
        "clay_pct": 55.0,
        "f_oc": 0.024,
        "soil_ph": 5.1,
        "rho_b": 1.24,
        "rain_30d_mm": 215.0,
        "max_daily_rain_mm": 52.0,
        "soil_temp_c": 28.0,
        "slope_pct": 3.8,
        "elevation_m": 365.0,
        "water_table_cm": 150.0,
        "spray_window_status": "Wash-Off / Drift Risk",
        "spray_window_note": "Intense tropical afternoon storms forecast — high wash-off & surface runoff risk.",
        "next_48h_rain_mm": 18.0,
        "next_48h_max_wind_kmh": 16.0,
        "agronomic_note": "Warm acidic Oxisol clay with intense storms: rapid Q10 microbial decay, high weak-acid sorption, elevated runoff.",
    },
    {
        "site_id": "ca_sk_saskatoon",
        "name": "Saskatoon, Saskatchewan",
        "region": "Canadian Prairies",
        "crop_system": "Canola / Spring Wheat / Pulses",
        "lat": 52.1332,
        "lon": -106.6700,
        "soil_texture_label": "Chernozem Loam",
        "sand_pct": 34.0,
        "silt_pct": 42.0,
        "clay_pct": 24.0,
        "f_oc": 0.036,
        "soil_ph": 7.1,
        "rho_b": 1.28,
        "rain_30d_mm": 48.0,
        "max_daily_rain_mm": 16.0,
        "soil_temp_c": 9.0,
        "slope_pct": 1.6,
        "elevation_m": 482.0,
        "water_table_cm": 180.0,
        "spray_window_status": "Clear",
        "spray_window_note": "Cool dry prairie air — verify carryover limits for sensitive pulse/canola rotations.",
        "next_48h_rain_mm": 1.2,
        "next_48h_max_wind_kmh": 15.5,
        "agronomic_note": "Cold high-OM prairie loam — Q10 slows breakdown dramatically, creating next-season crop carryover risk.",
    },
]

_BENCHMARK_BY_ID: Dict[str, Dict[str, Any]] = {
    s["site_id"]: s for s in BENCHMARK_FIELD_SITES
}


def list_gis_benchmark_sites() -> List[Dict[str, Any]]:
    """Return the 8 curated global agronomic benchmark trial sites."""
    return [dict(s) for s in BENCHMARK_FIELD_SITES]


def _classify_usda_texture(
    sand_pct: float,
    silt_pct: float,
    clay_pct: float,
    f_oc: float,
) -> Tuple[str, float, float]:
    """Map USDA sand/silt/clay percentages + organic carbon to (label, theta_v, runoff_base)."""
    if f_oc >= 0.08:
        return ("Muck / High OM", 0.45, 0.08)
    total = max(1e-6, sand_pct + silt_pct + clay_pct)
    s = (sand_pct / total) * 100.0
    si = (silt_pct / total) * 100.0
    cl = (clay_pct / total) * 100.0

    if s >= 85.0:
        return ("Coarse Sand", 0.21, 0.04)
    if s >= 68.0 and cl <= 18.0:
        return ("Sandy Loam", 0.25, 0.07)
    if cl >= 40.0:
        return ("Clay", 0.39, 0.26)
    if cl >= 27.0 and s < 20.0:
        return ("Silty Clay Loam", 0.36, 0.22)
    if cl >= 27.0:
        return ("Clay Loam", 0.35, 0.23)
    if si >= 50.0 and cl < 27.0:
        return ("Silt Loam", 0.33, 0.16)
    return ("Loam", 0.30, 0.11)


def _derive_spray_window(next_48h_rain_mm: float, next_48h_max_wind_kmh: float) -> Tuple[str, str]:
    if next_48h_rain_mm >= 8.0 or next_48h_max_wind_kmh >= 28.0:
        reasons = []
        if next_48h_rain_mm >= 8.0:
            reasons.append(f"{next_48h_rain_mm:.1f} mm rain")
        if next_48h_max_wind_kmh >= 28.0:
            reasons.append(f"{next_48h_max_wind_kmh:.0f} km/h wind gusts")
        return ("Wash-Off / Drift Risk", f"Avoid spraying next 48h ({', '.join(reasons)}).")
    if next_48h_rain_mm >= 2.0 or next_48h_max_wind_kmh >= 18.0:
        return (
            "Caution (Wind/Rain)",
            f"Marginal 48h window ({next_48h_rain_mm:.1f} mm rain, {next_48h_max_wind_kmh:.0f} km/h max wind) — consider drift-reduction nozzles / rainfast adjuvant.",
        )
    return (
        "Clear",
        f"Favorable 48h spray window ({next_48h_rain_mm:.1f} mm rain, {next_48h_max_wind_kmh:.0f} km/h max wind).",
    )


def _latitude_baseline(lat: float, lon: float) -> Dict[str, Any]:
    """Deterministic agronomic fallback when live SoilGrids / Open-Meteo is unreachable."""
    abs_lat = abs(lat)
    if abs_lat < 20.0:
        soil_temp_c = 27.0
        rain_30d_mm = 165.0
        max_daily_rain_mm = 42.0
        soil_ph = 5.4
        f_oc = 0.020
        sand_pct, silt_pct, clay_pct = 32.0, 22.0, 46.0
        rho_b = 1.26
    elif abs_lat < 35.0:
        soil_temp_c = 22.5
        rain_30d_mm = 68.0
        max_daily_rain_mm = 22.0
        soil_ph = 7.2
        f_oc = 0.011
        sand_pct, silt_pct, clay_pct = 54.0, 26.0, 20.0
        rho_b = 1.44
    elif abs_lat < 50.0:
        soil_temp_c = 16.5
        rain_30d_mm = 84.0
        max_daily_rain_mm = 24.0
        soil_ph = 6.6
        f_oc = 0.022
        sand_pct, silt_pct, clay_pct = 38.0, 38.0, 24.0
        rho_b = 1.34
    else:
        soil_temp_c = 10.5
        rain_30d_mm = 62.0
        max_daily_rain_mm = 17.0
        soil_ph = 6.7
        f_oc = 0.031
        sand_pct, silt_pct, clay_pct = 36.0, 42.0, 22.0
        rho_b = 1.29

    label, _, _ = _classify_usda_texture(sand_pct, silt_pct, clay_pct, f_oc)
    next_rain = 1.5
    next_wind = 15.0
    sw_status, sw_note = _derive_spray_window(next_rain, next_wind)
    return {
        "site_id": f"pin_{lat:.3f}_{lon:.3f}",
        "name": f"Pin ({lat:.2f}°, {lon:.2f}°)",
        "region": "Custom Coordinate",
        "crop_system": "Custom Field Plot",
        "lat": round(lat, 4),
        "lon": round(lon, 4),
        "soil_texture_label": label,
        "sand_pct": sand_pct,
        "silt_pct": silt_pct,
        "clay_pct": clay_pct,
        "f_oc": f_oc,
        "soil_ph": soil_ph,
        "rho_b": rho_b,
        "rain_30d_mm": rain_30d_mm,
        "max_daily_rain_mm": max_daily_rain_mm,
        "soil_temp_c": soil_temp_c,
        "slope_pct": 2.2,
        "elevation_m": 150.0,
        "water_table_cm": 120.0,
        "spray_window_status": sw_status,
        "spray_window_note": sw_note,
        "next_48h_rain_mm": next_rain,
        "next_48h_max_wind_kmh": next_wind,
        "agronomic_note": "Latitude-based offline climate & soil estimate.",
    }


def _mean_soilgrids_layer(layers: List[Dict[str, Any]], prop_name: str) -> Optional[float]:
    for layer in layers:
        if layer.get("name") != prop_name:
            continue
        vals = []
        for depth in layer.get("depths") or []:
            if depth.get("label") in ("0-5cm", "5-15cm"):
                m = (depth.get("values") or {}).get("mean")
                if isinstance(m, (int, float)):
                    vals.append(float(m))
        if vals:
            return sum(vals) / len(vals)
    return None


def _fetch_soilgrids_live(lat: float, lon: float) -> Optional[Dict[str, float]]:
    params = [
        ("lon", f"{lon:.4f}"),
        ("lat", f"{lat:.4f}"),
        ("property", "phh2o"),
        ("property", "soc"),
        ("property", "sand"),
        ("property", "silt"),
        ("property", "clay"),
        ("property", "bdod"),
        ("depth", "0-5cm"),
        ("depth", "5-15cm"),
        ("value", "mean"),
    ]
    resp = requests.get(_SOILGRIDS_URL, params=params, timeout=6.0)
    if resp.status_code != 200:
        return None
    layers = (resp.json() or {}).get("properties", {}).get("layers") or []
    ph_raw = _mean_soilgrids_layer(layers, "phh2o")
    soc_raw = _mean_soilgrids_layer(layers, "soc")
    sand_raw = _mean_soilgrids_layer(layers, "sand")
    silt_raw = _mean_soilgrids_layer(layers, "silt")
    clay_raw = _mean_soilgrids_layer(layers, "clay")
    bdod_raw = _mean_soilgrids_layer(layers, "bdod")

    out: Dict[str, float] = {}
    if ph_raw is not None and ph_raw > 0:
        out["soil_ph"] = round(max(4.0, min(8.8, ph_raw / 10.0)), 2)
    if soc_raw is not None and soc_raw > 0:
        # SoilGrids soc mapped unit = dg/kg (0.1 g/kg) -> f_oc = soc_raw / 10000.0
        out["f_oc"] = round(max(0.002, min(0.18, soc_raw / 10000.0)), 4)
    if bdod_raw is not None and bdod_raw > 0:
        # SoilGrids bdod mapped unit = cg/cm3 -> g/cm3 = bdod_raw / 100.0
        out["rho_b"] = round(max(0.80, min(1.75, bdod_raw / 100.0)), 2)
    if sand_raw is not None and silt_raw is not None and clay_raw is not None:
        total = max(1e-6, sand_raw + silt_raw + clay_raw)
        out["sand_pct"] = round((sand_raw / total) * 100.0, 1)
        out["silt_pct"] = round((silt_raw / total) * 100.0, 1)
        out["clay_pct"] = round((clay_raw / total) * 100.0, 1)
    return out if out else None


def _fetch_open_meteo_weather(lat: float, lon: float) -> Optional[Dict[str, Any]]:
    params = {
        "latitude": round(lat, 4),
        "longitude": round(lon, 4),
        "past_days": 30,
        "forecast_days": 2,
        "daily": "precipitation_sum,temperature_2m_mean",
        "hourly": "precipitation,wind_speed_10m,soil_temperature_0cm,temperature_2m",
        "timezone": "auto",
    }
    resp = requests.get(_OPEN_METEO_FORECAST_URL, params=params, timeout=6.0)
    if resp.status_code != 200:
        return None
    body = resp.json() or {}
    daily = body.get("daily") or {}
    hourly = body.get("hourly") or {}

    precip_vals = [float(v) for v in (daily.get("precipitation_sum") or []) if isinstance(v, (int, float))]
    # Exclude forecast 2 days from trailing 30d window when available
    hist_precip = precip_vals[:30] if len(precip_vals) >= 30 else precip_vals
    rain_30d_mm = round(sum(hist_precip), 1) if hist_precip else None
    max_daily_rain_mm = round(max(hist_precip), 1) if hist_precip else None

    soil_temps = [float(v) for v in (hourly.get("soil_temperature_0cm") or []) if isinstance(v, (int, float))]
    air_temps = [float(v) for v in (daily.get("temperature_2m_mean") or []) if isinstance(v, (int, float))]
    soil_temp_c = None
    if soil_temps:
        soil_temp_c = round(sum(soil_temps[-720:]) / len(soil_temps[-720:]), 1)
    elif air_temps:
        soil_temp_c = round(sum(air_temps[:30]) / len(air_temps[:30]), 1)

    h_precip = [float(v) if isinstance(v, (int, float)) else 0.0 for v in (hourly.get("precipitation") or [])]
    h_wind = [float(v) if isinstance(v, (int, float)) else 0.0 for v in (hourly.get("wind_speed_10m") or [])]
    next_48h_rain = round(sum(h_precip[-48:]), 1) if h_precip else 0.0
    next_48h_wind = round(max(h_wind[-48:]), 1) if h_wind else 0.0
    sw_status, sw_note = _derive_spray_window(next_48h_rain, next_48h_wind)

    out: Dict[str, Any] = {
        "next_48h_rain_mm": next_48h_rain,
        "next_48h_max_wind_kmh": next_48h_wind,
        "spray_window_status": sw_status,
        "spray_window_note": sw_note,
    }
    if rain_30d_mm is not None:
        out["rain_30d_mm"] = rain_30d_mm
    if max_daily_rain_mm is not None:
        out["max_daily_rain_mm"] = max_daily_rain_mm
    if soil_temp_c is not None:
        out["soil_temp_c"] = soil_temp_c
    return out


def _fetch_open_meteo_elevation_slope(lat: float, lon: float) -> Optional[Dict[str, float]]:
    dlat = 0.001
    dlon = 0.001
    lats = [lat, lat + dlat, lat - dlat, lat, lat]
    lons = [lon, lon, lon, lon + dlon, lon - dlon]
    params = {
        "latitude": ",".join(f"{x:.5f}" for x in lats),
        "longitude": ",".join(f"{x:.5f}" for x in lons),
    }
    resp = requests.get(_OPEN_METEO_ELEVATION_URL, params=params, timeout=5.0)
    if resp.status_code != 200:
        return None
    elev = (resp.json() or {}).get("elevation") or []
    if len(elev) < 5 or not all(isinstance(v, (int, float)) for v in elev[:5]):
        return None
    e_c, e_n, e_s, e_e, e_w = [float(v) for v in elev[:5]]
    dy_m = 2.0 * dlat * 111320.0
    dx_m = max(10.0, 2.0 * dlon * 111320.0 * max(0.1, math.cos(math.radians(lat))))
    dz_dy = (e_n - e_s) / dy_m
    dz_dx = (e_e - e_w) / dx_m
    slope_pct = round(min(35.0, math.sqrt(dz_dx * dz_dx + dz_dy * dz_dy) * 100.0), 2)
    return {"elevation_m": round(e_c, 1), "slope_pct": slope_pct}


def fetch_gis_site_telemetry(
    conn: Optional[sqlite3.Connection],
    lat: float,
    lon: float,
    use_live: bool = True,
    fallback_site: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Retrieve soil, weather, and slope telemetry for (lat, lon) with SQLite caching & offline fallback."""
    base = dict(fallback_site) if fallback_site else _latitude_baseline(lat, lon)
    base["lat"] = round(float(lat), 4)
    base["lon"] = round(float(lon), 4)

    if not use_live:
        base["data_source"] = "Benchmark / Offline Baseline"
        return base

    cache_key = f"gis_site:{lat:.3f}:{lon:.3f}"
    if conn is not None:
        cached = load_cache(conn, cache_key, ttl_seconds=_GIS_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("data_source"):
            merged = dict(base)
            merged.update(cached)
            # Preserve site identity if caller passed custom name/id
            for k in ("site_id", "name", "region", "crop_system", "agronomic_note"):
                if fallback_site and fallback_site.get(k):
                    merged[k] = fallback_site[k]
            return merged

    got_soil = False
    got_weather = False
    got_elev = False

    try:
        soil_live = _fetch_soilgrids_live(lat, lon)
        if soil_live:
            base.update(soil_live)
            lbl, _, _ = _classify_usda_texture(
                base["sand_pct"], base["silt_pct"], base["clay_pct"], base["f_oc"]
            )
            base["soil_texture_label"] = lbl
            got_soil = True
    except Exception as exc:
        logger.debug("SoilGrids fetch fallback at (%.3f, %.3f): %s", lat, lon, exc)

    try:
        wx_live = _fetch_open_meteo_weather(lat, lon)
        if wx_live:
            base.update(wx_live)
            got_weather = True
    except Exception as exc:
        logger.debug("Open-Meteo weather fallback at (%.3f, %.3f): %s", lat, lon, exc)

    try:
        elev_live = _fetch_open_meteo_elevation_slope(lat, lon)
        if elev_live:
            base.update(elev_live)
            got_elev = True
    except Exception as exc:
        logger.debug("Open-Meteo elevation fallback at (%.3f, %.3f): %s", lat, lon, exc)

    if got_soil and (got_weather or got_elev):
        source = "Live SoilGrids + Open-Meteo"
    elif got_weather or got_elev:
        source = "Live Open-Meteo + Baseline Soil"
    elif got_soil:
        source = "Live SoilGrids + Baseline Weather"
    else:
        source = "Benchmark / Offline Baseline"

    base["data_source"] = source
    if conn is not None and (got_soil or got_weather or got_elev):
        save_cache(conn, cache_key, base)
    return base


def _prepare_molecule_context(smiles: str) -> Dict[str, Any]:
    clean_smi = (smiles or "").strip()
    if not clean_smi:
        raise ValueError("SMILES is required.")
    profile = compute_full_rdkit_profile(clean_smi, domain_profile="agro_herbicide")
    mol = profile.get("mol")
    if mol is None:
        raise ValueError("Invalid SMILES string.")
    desc = profile["descriptors"]
    canon = profile["canonical_smiles"]
    ion = profile["ionization"]
    _, acidic_pka, basic_pka = _agro_acid_override(mol, ion)
    clogp = float(desc.get("clogp") or 2.0)
    dt50_20c = float(estimate_soil_dt50(mol, desc, canon))
    has_cf3 = _has_smarts(mol, "[CX4](F)(F)F")
    tfa_warning = bool(has_cf3 or ("C(F)(F)F" in canon))
    return {
        "canonical_smiles": canon,
        "clogp": clogp,
        "acidic_pka": acidic_pka,
        "basic_pka": basic_pka,
        "dt50_20c_days": dt50_20c,
        "tfa_warning": tfa_warning,
    }


def evaluate_molecule_at_site(
    mol_ctx: Dict[str, Any],
    telemetry: Dict[str, Any],
    buffer_width_m: float = 5.0,
    water_table_cm: Optional[float] = None,
) -> Dict[str, Any]:
    """Run site-adjusted pH sorption, EFSA FOCUS Q10 DT50, leaching plume, and slope runoff physics."""
    buf_m = max(0.0, min(30.0, float(buffer_width_m)))
    soil_ph = max(4.0, min(8.8, float(telemetry.get("soil_ph", 6.5))))
    f_oc = max(0.002, min(0.18, float(telemetry.get("f_oc", 0.018))))
    rho_b = max(0.80, min(1.75, float(telemetry.get("rho_b", 1.35))))
    sand_pct = float(telemetry.get("sand_pct", 38.0))
    silt_pct = float(telemetry.get("silt_pct", 38.0))
    clay_pct = float(telemetry.get("clay_pct", 24.0))
    rain_30d_mm = max(0.0, float(telemetry.get("rain_30d_mm", 80.0)))
    max_daily_rain_mm = max(0.0, float(telemetry.get("max_daily_rain_mm", 20.0)))
    soil_temp_c = max(-5.0, min(42.0, float(telemetry.get("soil_temp_c", 20.0))))
    slope_pct = max(0.0, min(35.0, float(telemetry.get("slope_pct", 2.0))))
    elevation_m = float(telemetry.get("elevation_m", 150.0))
    wt_cm = max(
        30.0,
        min(
            300.0,
            float(water_table_cm if water_table_cm is not None else telemetry.get("water_table_cm", 120.0)),
        ),
    )

    tex_label, theta_v, runoff_base = _classify_usda_texture(sand_pct, silt_pct, clay_pct, f_oc)
    if telemetry.get("soil_texture_label"):
        tex_label = str(telemetry["soil_texture_label"])

    canon = mol_ctx["canonical_smiles"]
    clogp = mol_ctx["clogp"]
    dt50_20c = mol_ctx["dt50_20c_days"]
    tfa_warning = bool(mol_ctx["tfa_warning"])

    # EFSA FOCUS Q10 temperature-adjusted DT50 (Q10 = 2.58, ref = 20 C)
    dt50_site_days = max(1.0, min(900.0, dt50_20c * (2.58 ** ((20.0 - soil_temp_c) / 10.0))))
    persistence_class = classify_persistence(dt50_site_days)

    log_koc = float(compute_log_koc_at_ph(clogp, mol_ctx["acidic_pka"], mol_ctx["basic_pka"], soil_ph, canon))
    koc = 10.0 ** log_koc
    kd = koc * f_oc
    rf_parent = max(1.02, 1.0 + (rho_b * kd) / theta_v)
    gus_site = float(compute_gus(dt50_site_days, log_koc))
    gus_class = classify_gus(gus_site)

    infil_cm = max(6.0, (rain_30d_mm / 10.0) * 3.1 * (1.0 - 0.35 * runoff_base))
    pore_front_cm = infil_cm / theta_v
    decay_30d = math.exp(-math.log(2.0) * 30.0 / max(1.0, dt50_site_days))
    parent_peak_depth_cm = min(220.0, (pore_front_cm / rf_parent) * 0.85)
    parent_max_depth_cm = min(240.0, parent_peak_depth_cm * 1.9 + 6.0)
    sigma_parent = max(8.0, 0.38 * parent_max_depth_cm)

    gw_parent_pct = round(
        min(
            95.0,
            max(
                0.1,
                100.0
                * decay_30d
                * math.exp(-max(0.0, (wt_cm - parent_peak_depth_cm) / (sigma_parent * 1.4))),
            ),
        ),
        1,
    )
    if parent_max_depth_cm < wt_cm * 0.65:
        gw_parent_pct = round(min(gw_parent_pct, 2.5), 1)

    tfa_rf = max(1.02, 1.0 + (rho_b * (2.5 * f_oc)) / theta_v) if tfa_warning else None
    tfa_max_depth_cm = (
        min(250.0, (pore_front_cm / (tfa_rf or 1.05)) * 1.65 + 10.0) if tfa_warning else 0.0
    )
    gw_tfa_pct = (
        round(min(95.0, max(5.0, 35.0 * (pore_front_cm / max(40.0, wt_cm)))), 1)
        if tfa_warning
        else 0.0
    )

    # Slope- & storm-weighted surface runoff + vegetative buffer strip
    slope_factor = 0.65 + 0.14 * min(15.0, slope_pct)
    storm_factor = max(0.35, min(2.8, (rain_30d_mm / 100.0) * 0.65 + (max_daily_rain_mm / 35.0) * 0.55))
    raw_runoff = runoff_base * slope_factor * storm_factor * (1.15 if koc < 150 else 0.90)
    buffer_filter_efficiency = 1.0 - math.exp(-0.14 * buf_m)
    runoff_edge_of_field_pct = round(
        min(40.0, max(0.2, 100.0 * raw_runoff * (1.0 - 0.78 * buffer_filter_efficiency))),
        1,
    )

    if runoff_edge_of_field_pct > 11.0 or gw_parent_pct > 18.0:
        recommended_min_buffer_m = 20.0
    elif runoff_edge_of_field_pct > 7.5 or gw_parent_pct > 10.0:
        recommended_min_buffer_m = 15.0
    elif runoff_edge_of_field_pct > 4.0 or tfa_warning:
        recommended_min_buffer_m = 10.0
    else:
        recommended_min_buffer_m = 5.0

    if dt50_site_days >= 120.0:
        carryover_risk = "High Carryover"
    elif dt50_site_days >= 60.0:
        carryover_risk = "Moderate"
    else:
        carryover_risk = "Low"

    warnings: List[str] = []
    if tfa_warning:
        warnings.append(
            "PFAS/TFA precursor (-CF3 group): breakdown produces mobile, persistent trifluoroacetic acid (TFA)."
        )
    if parent_max_depth_cm >= wt_cm * 0.85:
        warnings.append(
            f"Deep leaching front ({parent_max_depth_cm:.0f} cm) approaches {wt_cm:.0f} cm water table."
        )
    if carryover_risk == "High Carryover":
        warnings.append(
            f"Cold/persistent carryover alert: Q10-adjusted DT50 is {dt50_site_days:.0f} d at {soil_temp_c:.1f} °C."
        )
    if runoff_edge_of_field_pct >= 6.0:
        warnings.append(
            f"Elevated slope runoff ({runoff_edge_of_field_pct:.1f}% at {slope_pct:.1f}% slope) — widen buffer to ≥ {recommended_min_buffer_m:.0f} m."
        )
    sw_status = str(telemetry.get("spray_window_status") or "Clear")
    if sw_status == "Wash-Off / Drift Risk":
        warnings.append(str(telemetry.get("spray_window_note") or "Unfavorable 48h spray window."))

    if (
        tfa_warning
        or parent_max_depth_cm >= wt_cm
        or gw_parent_pct >= 18.0
        or runoff_edge_of_field_pct >= 12.0
    ):
        risk_tier = "High"
        verdict = "stop"
        verdict_label = "High Field Exposure Risk"
    elif (
        gw_parent_pct >= 6.0
        or runoff_edge_of_field_pct >= 5.0
        or gus_site >= 2.2
        or carryover_risk == "High Carryover"
    ):
        risk_tier = "Moderate"
        verdict = "caution"
        verdict_label = "Caution — Buffer / Timing Controls"
    else:
        risk_tier = "Low"
        verdict = "go"
        verdict_label = "Go — Retained in Root Zone"

    site_name = str(telemetry.get("name") or f"Pin ({telemetry['lat']:.2f}°, {telemetry['lon']:.2f}°)")
    layperson_summary = (
        f"At {site_name} ({tex_label}, pH {soil_ph:.1f}, {soil_temp_c:.1f} °C), the active breaks down with a site-adjusted half-life of {dt50_site_days:.0f} days "
        f"(vs. {dt50_20c:.0f} d at 20 °C) and stays within ~{parent_max_depth_cm:.0f} cm of soil (~{gw_parent_pct:.1f}% reaches the {wt_cm:.0f} cm water table). "
        f"A {buf_m:.0f} m buffer keeps runoff at {runoff_edge_of_field_pct:.1f}%."
    )
    chemist_summary = (
        f"pH={soil_ph:.2f} f_oc={f_oc:.4f} rho_b={rho_b:.2f} T={soil_temp_c:.1f}C | "
        f"DT50(20C)={dt50_20c:.1f}d -> DT50(T,Q10=2.58)={dt50_site_days:.1f}d ({persistence_class}) | "
        f"logKoc(pH)={log_koc:.2f} Kd={kd:.2f} Rf={rf_parent:.2f} GUS={gus_site:.2f} ({gus_class}) | "
        f"Plume={parent_max_depth_cm:.0f}cm GW={gw_parent_pct:.1f}% Runoff={runoff_edge_of_field_pct:.1f}% Slope={slope_pct:.1f}%."
    )

    return {
        "site_id": str(telemetry.get("site_id") or f"pin_{telemetry['lat']:.3f}_{telemetry['lon']:.3f}"),
        "name": site_name,
        "region": str(telemetry.get("region") or "Custom"),
        "crop_system": str(telemetry.get("crop_system") or "Custom Field Plot"),
        "is_benchmark": bool(telemetry.get("site_id") in _BENCHMARK_BY_ID),
        "lat": round(float(telemetry["lat"]), 4),
        "lon": round(float(telemetry["lon"]), 4),
        "data_source": str(telemetry.get("data_source") or "Benchmark / Offline Baseline"),
        "soil_texture_label": tex_label,
        "sand_pct": round(sand_pct, 1),
        "silt_pct": round(silt_pct, 1),
        "clay_pct": round(clay_pct, 1),
        "f_oc": round(f_oc, 4),
        "soil_ph": round(soil_ph, 2),
        "rho_b": round(rho_b, 2),
        "rain_30d_mm": round(rain_30d_mm, 1),
        "max_daily_rain_mm": round(max_daily_rain_mm, 1),
        "soil_temp_c": round(soil_temp_c, 1),
        "slope_pct": round(slope_pct, 2),
        "elevation_m": round(elevation_m, 1),
        "water_table_cm": round(wt_cm, 0),
        "spray_window_status": sw_status,
        "spray_window_note": str(telemetry.get("spray_window_note") or ""),
        "next_48h_rain_mm": round(float(telemetry.get("next_48h_rain_mm", 0.0)), 1),
        "next_48h_max_wind_kmh": round(float(telemetry.get("next_48h_max_wind_kmh", 0.0)), 1),
        "agronomic_note": str(telemetry.get("agronomic_note") or ""),
        "dt50_20c_days": round(dt50_20c, 1),
        "dt50_site_days": round(dt50_site_days, 1),
        "persistence_class": persistence_class,
        "carryover_risk": carryover_risk,
        "log_koc_at_ph": round(log_koc, 2),
        "retardation_factor": round(rf_parent, 2),
        "gus_score": round(gus_site, 2),
        "gus_class": gus_class,
        "parent_max_depth_cm": round(parent_max_depth_cm, 0),
        "groundwater_reach_pct": gw_parent_pct,
        "tfa_warning": tfa_warning,
        "tfa_max_depth_cm": round(tfa_max_depth_cm, 0),
        "tfa_groundwater_reach_pct": gw_tfa_pct,
        "runoff_edge_of_field_pct": runoff_edge_of_field_pct,
        "recommended_min_buffer_m": recommended_min_buffer_m,
        "risk_tier": risk_tier,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "warnings": warnings,
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
    }


def probe_gis_field_site(
    conn: Optional[sqlite3.Connection],
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Fetch live SoilGrids + Open-Meteo telemetry (or baseline) for a single lat/lon pin and evaluate the active molecule."""
    lat = max(-85.0, min(85.0, float(payload["lat"])))
    lon = max(-180.0, min(180.0, float(payload["lon"])))
    mol_ctx = _prepare_molecule_context(str(payload.get("smiles") or ""))
    use_live = bool(payload.get("use_live_gis", True))
    buffer_width_m = float(payload.get("buffer_width_m", 5.0))
    water_table_cm = payload.get("water_table_cm")

    fallback = _latitude_baseline(lat, lon)
    if payload.get("site_id"):
        fallback["site_id"] = str(payload["site_id"])
    if payload.get("name"):
        fallback["name"] = str(payload["name"]).strip()
    if payload.get("region"):
        fallback["region"] = str(payload["region"]).strip()
    if payload.get("crop_system"):
        fallback["crop_system"] = str(payload["crop_system"]).strip()

    telemetry = fetch_gis_site_telemetry(conn, lat, lon, use_live=use_live, fallback_site=fallback)
    if payload.get("name"):
        telemetry["name"] = str(payload["name"]).strip()
    if payload.get("site_id"):
        telemetry["site_id"] = str(payload["site_id"]).strip()
    return evaluate_molecule_at_site(
        mol_ctx, telemetry, buffer_width_m=buffer_width_m, water_table_cm=water_table_cm
    )


def simulate_gis_field_trials(
    conn: Optional[sqlite3.Connection],
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Batch-score a molecule across the 8 global benchmark sites and/or up to 40 custom trial plots."""
    mol_ctx = _prepare_molecule_context(str(payload.get("smiles") or ""))
    buffer_width_m = max(0.0, min(30.0, float(payload.get("buffer_width_m", 5.0))))
    include_benchmarks = bool(payload.get("include_benchmarks", True))
    use_live_gis = bool(payload.get("use_live_gis", False))
    custom_sites = (payload.get("sites") or [])[:40]

    queue: List[Tuple[float, float, Dict[str, Any]]] = []
    if include_benchmarks:
        for bs in BENCHMARK_FIELD_SITES:
            queue.append((float(bs["lat"]), float(bs["lon"]), dict(bs)))

    for idx, cs in enumerate(custom_sites):
        try:
            clat = max(-85.0, min(85.0, float(cs["lat"])))
            clon = max(-180.0, min(180.0, float(cs["lon"])))
        except (KeyError, TypeError, ValueError):
            continue
        fallback = _latitude_baseline(clat, clon)
        fallback["site_id"] = str(cs.get("site_id") or f"custom_{idx + 1}_{clat:.3f}_{clon:.3f}")
        fallback["name"] = str(cs.get("name") or f"Plot {idx + 1} ({clat:.2f}°, {clon:.2f}°)")
        fallback["region"] = str(cs.get("region") or "Uploaded Plot")
        fallback["crop_system"] = str(cs.get("crop_system") or "Custom Field Plot")
        if cs.get("water_table_cm") is not None:
            fallback["water_table_cm"] = float(cs["water_table_cm"])
        if cs.get("soil_ph") is not None:
            fallback["soil_ph"] = float(cs["soil_ph"])
        if cs.get("f_oc") is not None:
            fallback["f_oc"] = float(cs["f_oc"])
        queue.append((clat, clon, fallback))

    if not queue:
        raise ValueError("Provide at least one benchmark or custom field site.")

    results: List[Dict[str, Any]] = []
    for lat, lon, fb in queue:
        telemetry = fetch_gis_site_telemetry(conn, lat, lon, use_live=use_live_gis, fallback_site=fb)
        # Preserve caller labels over cached generic pin labels
        for key in ("site_id", "name", "region", "crop_system"):
            if fb.get(key):
                telemetry[key] = fb[key]
        wt_override = fb.get("water_table_cm") if fb.get("site_id") not in _BENCHMARK_BY_ID else None
        results.append(
            evaluate_molecule_at_site(
                mol_ctx,
                telemetry,
                buffer_width_m=buffer_width_m,
                water_table_cm=wt_override,
            )
        )

    go_count = sum(1 for r in results if r["verdict"] == "go")
    caution_count = sum(1 for r in results if r["verdict"] == "caution")
    stop_count = sum(1 for r in results if r["verdict"] == "stop")

    def _risk_score(r: Dict[str, Any]) -> float:
        return (
            (50.0 if r["tfa_warning"] else 0.0)
            + r["groundwater_reach_pct"] * 1.6
            + r["runoff_edge_of_field_pct"] * 1.8
            + max(0.0, r["gus_score"] - 1.5) * 10.0
            + (12.0 if r["carryover_risk"] == "High Carryover" else 0.0)
        )

    sorted_by_risk = sorted(results, key=_risk_score)
    best_site = sorted_by_risk[0]
    worst_site = sorted_by_risk[-1]

    layperson_summary = (
        f"Across {len(results)} field trial sites ({go_count} Go · {caution_count} Caution · {stop_count} Stop) with a {buffer_width_m:.0f} m buffer: "
        f"safest conditions are in {best_site['name']} ({best_site['soil_texture_label']}), while highest risk is in {worst_site['name']} "
        f"(GW reach {worst_site['groundwater_reach_pct']:.1f}%, runoff {worst_site['runoff_edge_of_field_pct']:.1f}%, Q10 DT50 {worst_site['dt50_site_days']:.0f} d)."
    )
    chemist_summary = (
        f"DT50(20C)={mol_ctx['dt50_20c_days']:.1f}d | Sites={len(results)} "
        f"(Go={go_count}, Caution={caution_count}, Stop={stop_count}) | "
        f"Buffer={buffer_width_m:.0f}m | Best={best_site['name']} (GUS {best_site['gus_score']:.2f}) | "
        f"Worst={worst_site['name']} (GUS {worst_site['gus_score']:.2f}, GW {worst_site['groundwater_reach_pct']:.1f}%, "
        f"Runoff {worst_site['runoff_edge_of_field_pct']:.1f}%)."
    )

    return {
        "canonical_smiles": mol_ctx["canonical_smiles"],
        "dt50_20c_days": round(mol_ctx["dt50_20c_days"], 1),
        "buffer_width_m": round(buffer_width_m, 1),
        "use_live_gis": use_live_gis,
        "total_sites": len(results),
        "go_count": go_count,
        "caution_count": caution_count,
        "stop_count": stop_count,
        "best_site_name": best_site["name"],
        "worst_site_name": worst_site["name"],
        "layperson_summary": layperson_summary,
        "chemist_summary": chemist_summary,
        "sites": results,
    }
