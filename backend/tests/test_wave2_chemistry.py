"""Tests for Wave 2 Chemistry Upgrades: Ser/Thr kinase PDBs, EMA ERA PEC_sw, Nozzle Drift & Soil pH sweep."""

from __future__ import annotations

import math

from fastapi.testclient import TestClient

from app.apps.mollab import db as mollab_db
from app.apps.mollab.cofolding import list_selectivity_homolog_pairs
from app.apps.mollab.docking_targets import get_docking_targets
from app.apps.mollab.env_fate import compute_ema_era_assessment
from app.apps.mollab.field_agronomy import simulate_soil_column_leaching
from app.main import app


def test_ser_thr_kinase_targets_and_selectivity_pairs():
    targets = get_docking_targets()
    ids = {t["pdb_id"] for t in targets}
    assert {"1HCK", "4MNE", "1Q5K", "3BLQ"}.issubset(ids)
    assert len(targets) >= 30

    pairs = list_selectivity_homolog_pairs()
    pair_ids = {(p["target_pdb_id"], p["offtarget_pdb_id"]) for p in pairs}
    assert ("1HCK", "3BLQ") in pair_ids
    assert ("4MNE", "5VA2") in pair_ids
    assert len(pairs) >= 16


def test_ema_era_pec_surfacewater_and_api_route(tmp_path, monkeypatch):
    test_db = tmp_path / "wave2_era.db"
    monkeypatch.setattr(mollab_db, "MOLLAB_DB_PATH", test_db)
    mollab_db.init_mollab_db(test_db)

    # 100 mg/day * 0.01 / 2000 * 1000 = 0.50 µg/L -> Phase II triggered
    high = compute_ema_era_assessment(daily_dose_mg=100.0, f_pen=0.01, clogp=2.5)
    assert math.isclose(high["pec_sw_ug_l"], 0.5, rel_tol=1e-3)
    assert high["phase2_triggered"] is True
    assert high["pbt_screen_triggered"] is False

    # 1 mg/day * 0.01 / 2000 * 1000 = 0.005 µg/L -> Phase I stop
    low = compute_ema_era_assessment(daily_dose_mg=1.0, f_pen=0.01, clogp=2.0)
    assert math.isclose(low["pec_sw_ug_l"], 0.005, rel_tol=1e-3)
    assert low["phase2_triggered"] is False
    assert low["verdict"] == "go"

    # High cLogP triggers PBT screen regardless of low dose
    pbt = compute_ema_era_assessment(daily_dose_mg=0.5, f_pen=0.01, clogp=5.1)
    assert pbt["phase2_triggered"] is False
    assert pbt["pbt_screen_triggered"] is True
    assert pbt["verdict"] == "stop"

    # API route check
    client = TestClient(app)
    r = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            "domain_profile": "pharma",
            "daily_dose_mg": 200.0,
            "f_pen": 0.01,
            "include_admet": False,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["ema_era"] is not None
    assert math.isclose(body["ema_era"]["pec_sw_ug_l"], 1.0, rel_tol=1e-3)


def test_soil_leaching_nozzle_drift_and_ph_sensitivity_sweep():
    res_std = simulate_soil_column_leaching(
        {
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "soil_texture": "loam",
            "soil_ph": 6.5,
            "rainfall_regime": "normal",
            "buffer_width_m": 5.0,
            "nozzle_drift_class": "standard",
        }
    )
    res_90 = simulate_soil_column_leaching(
        {
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "soil_texture": "loam",
            "soil_ph": 6.5,
            "rainfall_regime": "normal",
            "buffer_width_m": 5.0,
            "nozzle_drift_class": "air_90",
        }
    )
    assert res_std["baseline_drift_pct"] > 0.4
    assert math.isclose(res_90["mitigated_drift_pct"], res_std["baseline_drift_pct"] * 0.1, abs_tol=0.005)
    assert len(res_std["nozzle_comparison"]) == 4

    sweep = res_std["ph_sensitivity_sweep"]
    assert len(sweep) == 9
    assert sweep[0]["soil_ph"] == 4.5 and sweep[-1]["soil_ph"] == 8.5
    # Weak acid 2,4-D becomes more mobile (higher GUS) at alkaline pH than acidic pH
    assert sweep[-1]["gus_score"] > sweep[0]["gus_score"]
    assert res_std["ionizable_ph_warning"] is True
