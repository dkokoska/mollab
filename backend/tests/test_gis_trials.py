"""Tests for GIS Field Trial Site Simulator (presets, Q10 DT50, SoilGrids/Open-Meteo mocks, cache & agent)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.apps.mollab import agent, gis_trials
from app.apps.mollab import db as mdb


class _FakeResp:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def test_gis_presets_endpoint():
    client = TestClient(app)
    r = client.get("/api/mollab/field/gis/presets")
    assert r.status_code == 200, r.text
    sites = r.json()
    assert len(sites) == 8
    ids = {s["site_id"] for s in sites}
    assert "us_iowa_ames" in ids
    assert "us_fl_gainesville" in ids
    assert "ca_sk_saskatoon" in ids
    assert "br_mt_sorriso" in ids


def test_gis_simulate_q10_temperature_and_sand_vs_loam_and_tfa():
    client = TestClient(app)

    # Weak acid herbicide: 2,4-D
    r_24d = client.post(
        "/api/mollab/field/gis/simulate",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "buffer_width_m": 5.0,
            "include_benchmarks": True,
            "use_live_gis": False,
        },
    )
    assert r_24d.status_code == 200, r_24d.text
    data = r_24d.json()
    assert data["total_sites"] == 8
    by_id = {s["site_id"]: s for s in data["sites"]}

    # Q10 temperature slowdown: Saskatoon (9 C) > Hamburg (12.5 C) > Ames (18.5 C) > Mato Grosso (28 C)
    assert by_id["ca_sk_saskatoon"]["dt50_site_days"] > by_id["eu_de_hamburg"]["dt50_site_days"]
    assert by_id["eu_de_hamburg"]["dt50_site_days"] > by_id["us_iowa_ames"]["dt50_site_days"]
    assert by_id["us_iowa_ames"]["dt50_site_days"] > by_id["br_mt_sorriso"]["dt50_site_days"]

    # Gainesville coarse sand (low OM, heavy rain, shallow water table) leaches deeper than Iowa loam
    assert by_id["us_fl_gainesville"]["parent_max_depth_cm"] > by_id["us_iowa_ames"]["parent_max_depth_cm"]
    assert by_id["us_fl_gainesville"]["groundwater_reach_pct"] >= by_id["us_iowa_ames"]["groundwater_reach_pct"]

    # -CF3 TFA precursor (Trifluralin-like scaffold) triggers TFA alert across all sites
    r_tfa = client.post(
        "/api/mollab/field/gis/simulate",
        json={
            "smiles": "CCCN(CCC)c1c([N+](=O)[O-])cc(C(F)(F)F)cc1[N+](=O)[O-]",
            "buffer_width_m": 10.0,
            "include_benchmarks": False,
            "use_live_gis": False,
            "sites": [
                {"name": "Custom Plot Alpha", "lat": 40.8, "lon": -96.7, "water_table_cm": 90.0},
            ],
        },
    )
    assert r_tfa.status_code == 200, r_tfa.text
    tfa_data = r_tfa.json()
    assert tfa_data["total_sites"] == 1
    p = tfa_data["sites"][0]
    assert p["name"] == "Custom Plot Alpha"
    assert p["tfa_warning"] is True
    assert p["verdict"] == "stop"


def test_gis_probe_live_mocks_caching_and_fallback(tmp_path, monkeypatch):
    test_db = tmp_path / "gis_cache.db"
    monkeypatch.setattr(mdb, "MOLLAB_DB_PATH", test_db)
    mdb.init_mollab_db(test_db)

    def fake_get(url, params=None, timeout=6.0):
        if "soilgrids" in url:
            return _FakeResp(
                200,
                {
                    "properties": {
                        "layers": [
                            {"name": "phh2o", "depths": [{"label": "0-5cm", "values": {"mean": 72}}, {"label": "5-15cm", "values": {"mean": 74}}]},
                            {"name": "soc", "depths": [{"label": "0-5cm", "values": {"mean": 250}}, {"label": "5-15cm", "values": {"mean": 190}}]},
                            {"name": "sand", "depths": [{"label": "0-5cm", "values": {"mean": 400}}]},
                            {"name": "silt", "depths": [{"label": "0-5cm", "values": {"mean": 350}}]},
                            {"name": "clay", "depths": [{"label": "0-5cm", "values": {"mean": 250}}]},
                            {"name": "bdod", "depths": [{"label": "0-5cm", "values": {"mean": 135}}]},
                        ]
                    }
                },
            )
        if "forecast" in url:
            return _FakeResp(
                200,
                {
                    "daily": {
                        "precipitation_sum": [3.0] * 30 + [10.0, 2.0],
                        "temperature_2m_mean": [16.0] * 32,
                    },
                    "hourly": {
                        "precipitation": [0.0] * 100 + [0.4] * 48,
                        "wind_speed_10m": [10.0] * 100 + [32.0] * 48,
                        "soil_temperature_0cm": [15.0] * 148,
                    },
                },
            )
        if "elevation" in url:
            return _FakeResp(200, {"elevation": [200.0, 212.0, 194.0, 204.0, 198.0]})
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(gis_trials.requests, "get", fake_get)
    conn = mdb.get_mollab_connection()
    try:
        res = gis_trials.probe_gis_field_site(
            conn,
            {
                "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
                "lat": 41.5,
                "lon": -93.5,
                "name": "Des Moines Test Pin",
                "use_live_gis": True,
            },
        )
        assert res["data_source"] == "Live SoilGrids + Open-Meteo"
        assert abs(res["soil_ph"] - 7.3) < 0.05
        assert abs(res["f_oc"] - 0.022) < 0.002
        assert abs(res["rho_b"] - 1.35) < 0.02
        assert res["soil_temp_c"] == 15.0
        assert res["rain_30d_mm"] == 90.0
        assert res["slope_pct"] > 0.0
        assert res["spray_window_status"] == "Wash-Off / Drift Risk"

        # Cache row stored under gis_site:
        row = conn.execute("SELECT cache_key FROM mollab_cache WHERE cache_key LIKE 'gis_site:%'").fetchone()
        assert row is not None
    finally:
        conn.close()

    # Verify offline fallback when requests raise
    import requests as _req

    def fake_fail(url, params=None, timeout=6.0):
        raise _req.ConnectionError("offline")

    monkeypatch.setattr(gis_trials.requests, "get", fake_fail)
    conn2 = mdb.get_mollab_connection()
    try:
        res_fb = gis_trials.probe_gis_field_site(
            conn2,
            {
                "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
                "lat": 10.0,
                "lon": -60.0,
                "use_live_gis": True,
            },
        )
        assert res_fb["data_source"] == "Benchmark / Offline Baseline"
        assert res_fb["dt50_site_days"] > 0
    finally:
        conn2.close()


def test_gis_cache_category_and_agent_tool_registered():
    from app.apps.mollab.routers.library import _classify_cache_key

    assert _classify_cache_key("gis_site:42.031:-93.632") == "gis"
    names = {t["name"] for t in agent.AGENT_TOOL_DECLARATIONS}
    assert "simulate_gis_field_trials" in names
