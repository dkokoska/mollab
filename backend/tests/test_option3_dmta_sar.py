"""Tests for Option 3: DMTA Parity Dashboard, R-Group SAR Matrix, and Combination Synergy Matrix."""

import json
import sqlite3
from pathlib import Path

from app.apps.mollab.dmta_parity import compute_dmta_parity
from app.apps.mollab.sar_rgroup import RGROUP_SAR_PRESETS, compute_rgroup_sar_matrix
from app.apps.mollab.wetlab_assays import WETLAB_ASSAY_PRESETS, fit_plate_potency_assay


def _make_temp_conn(tmp_path: Path) -> sqlite3.Connection:
    db_path = tmp_path / "parity_test.sqlite"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE mollab_compounds (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            canonical_smiles TEXT NOT NULL,
            profile_json TEXT NOT NULL DEFAULT '{}',
            admet_json TEXT NOT NULL DEFAULT '{}',
            pbpk_summary_json TEXT NOT NULL DEFAULT '{}',
            experimental_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL DEFAULT '2026-12-22T00:00:00Z'
        )
        """
    )
    rows = [
        (
            1,
            "Caffeine",
            "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
            json.dumps({"solubility": {"esol_logs": -1.3}, "agro": {"log_koc": 1.4}}),
            json.dumps({"raw": {"Clearance_Microsome_AZ": 14.0, "PPBR_AZ": 28.0}}),
            json.dumps({"fup": 0.72, "cl_int_ul_min_mg": 14.0}),
            json.dumps({"measured_logs": -1.0, "clint": 11.5, "fup": 0.65, "log_koc": 1.2}),
        ),
        (
            1,
            "Ibuprofen",
            "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            json.dumps({"solubility": {"esol_logs": -3.1}, "agro": {"log_koc": 2.1}}),
            json.dumps({"raw": {"Clearance_Microsome_AZ": 22.0, "PPBR_AZ": 96.8}}),
            json.dumps({"fup": 0.032, "cl_int_ul_min_mg": 22.0}),
            json.dumps({"measured_logs": -3.6, "clint": 16.0, "fup": 0.015, "log_koc": 1.8}),
        ),
        (
            1,
            "2,4-D",
            "O=C(O)COc1ccc(Cl)cc1Cl",
            json.dumps({"solubility": {"esol_logs": -2.6}, "agro": {"log_koc": 1.5, "soil_dt50_days": 14.0}}),
            json.dumps({}),
            json.dumps({}),
            json.dumps({"measured_logs": -2.4, "soil_dt50": 10.0, "log_koc": 1.6}),
        ),
        (
            1,
            "OutlierCmpd",
            "COc1ccc(Cl)cc1",
            json.dumps({"solubility": {"esol_logs": -2.0}, "agro": {"log_koc": 2.2}}),
            json.dumps({}),
            json.dumps({}),
            json.dumps({"measured_logs": -4.1, "log_koc": 0.5}),
        ),
    ]
    conn.executemany(
        """
        INSERT INTO mollab_compounds
        (project_id, name, canonical_smiles, profile_json, admet_json, pbpk_summary_json, experimental_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    conn.commit()
    return conn


def test_dmta_parity_demo_benchmark():
    res = compute_dmta_parity(None, use_demo_benchmark=True)
    assert res["mode"] == "demo_benchmark"
    assert res["total_compounds_scanned"] == 12
    assert res["total_paired_points"] >= 40
    by_key = {ep["key"]: ep for ep in res["endpoints"]}
    assert by_key["logs"]["n"] == 12
    assert by_key["logs"]["r2"] is not None and by_key["logs"]["r2"] > 0.7
    assert by_key["clint"]["n"] == 8
    assert by_key["soil_dt50"]["n"] == 4


def test_dmta_parity_live_sqlite_pairing_and_outlier(tmp_path: Path):
    conn = _make_temp_conn(tmp_path)
    try:
        res = compute_dmta_parity(conn, project_id=1, use_demo_benchmark=False)
        assert res["mode"] == "project_live"
        assert res["total_compounds_scanned"] == 4
        by_key = {ep["key"]: ep for ep in res["endpoints"]}
        assert by_key["logs"]["n"] == 4
        assert by_key["logs"]["outlier_count"] >= 1
        assert by_key["log_koc"]["n"] == 4
        assert by_key["clint"]["n"] == 2
        assert by_key["soil_dt50"]["n"] == 1
        assert any(p["name"] == "OutlierCmpd" and p["is_outlier"] for p in by_key["logs"]["points"])
    finally:
        conn.close()


def test_rgroup_sar_presets_full_decomposition():
    for preset in RGROUP_SAR_PRESETS:
        res = compute_rgroup_sar_matrix(
            preset["items"],
            core_smarts=preset["core_smarts"],
            domain_profile="agro_herbicide" if preset["domain"] == "agro" else "pharma",
        )
        assert res["matched_count"] == 12, f"{preset['id']} matched {res['matched_count']}"
        assert res["unmatched_count"] == 0
        assert "<svg" in res["core_svg"]
        assert len(res["r1_groups"]) * len(res["r2_groups"]) == 12
        assert len(res["cells"]) == 12
        assert all(c["pic50"] is not None for c in res["cells"])
        assert len(res["insights"]) >= 2


def test_rgroup_sar_free_wilson_unexplored_and_1d_fallback():
    agro = next(p for p in RGROUP_SAR_PRESETS if p["id"] == "agro_triketone_hppd")
    # Drop 2 cells to trigger Free-Wilson unexplored cell suggestions
    subset = agro["items"][:-2]
    res = compute_rgroup_sar_matrix(subset, core_smarts=agro["core_smarts"], domain_profile="agro_herbicide")
    assert res["matched_count"] == 10
    assert len(res["free_wilson_suggestions"]) >= 1
    assert all(s["metric_key"] == "pic50" for s in res["free_wilson_suggestions"])

    # 1D series (only para-substituent varies)
    series_1d = [
        {"name": "An-H", "smiles": "O=C(O)c1ccccc1"},
        {"name": "An-F", "smiles": "O=C(O)c1ccc(F)cc1"},
        {"name": "An-Cl", "smiles": "O=C(O)c1ccc(Cl)cc1"},
    ]
    res_1d = compute_rgroup_sar_matrix(series_1d)
    assert res_1d["matched_count"] == 3
    assert len(res_1d["r2_groups"]) == 1
    assert res_1d["r2_groups"][0]["label"] == "1D Series"


def test_synergy_matrix_pharma_agro_and_safener():
    presets = WETLAB_ASSAY_PRESETS["plate_potency"]["synergy"]
    by_id = {p["id"]: p for p in presets}

    syn = fit_plate_potency_assay("synergy", **{k: by_id["pharma_braf_mek_synergy"][k] for k in ("csv_text", "drug_a_name", "drug_b_name", "unit_a", "unit_b", "synergy_goal")})
    assert syn["verdict"] == "go"
    assert syn["metrics"]["mean_bliss"] > 10.0
    assert len(syn["matrix_cells"]) == 25

    ant = fit_plate_potency_assay("synergy", **{k: by_id["agro_acc_auxin_antagonism"][k] for k in ("csv_text", "drug_a_name", "drug_b_name", "unit_a", "unit_b", "synergy_goal")})
    assert ant["verdict"] == "stop"
    assert ant["metrics"]["mean_bliss"] < -10.0

    saf = fit_plate_potency_assay("synergy", **{k: by_id["agro_herbicide_safener_rescue"][k] for k in ("csv_text", "drug_a_name", "drug_b_name", "unit_a", "unit_b", "synergy_goal")})
    assert saf["verdict"] == "go"
    assert saf["metrics"]["interaction_class"] == "Effective Safening"
