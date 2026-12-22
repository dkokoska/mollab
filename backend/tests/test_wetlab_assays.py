"""Tests for MolLab Wet-Lab Assay Suite (ADME, Plate & Potency, OECD Env-Fate, anchors, Agent tools)."""

from __future__ import annotations

import json
import math

from fastapi.testclient import TestClient

from app.apps.mollab import db as mollab_db
from app.apps.mollab.agent_tools import AGENT_TOOL_DECLARATIONS, _execute_agent_tool
from app.apps.mollab.iuclid import extract_experimental_env_anchors
from app.apps.mollab.wetlab_assays import (
    WETLAB_ASSAY_PRESETS,
    fit_adme_assay,
    fit_env_fate_assay,
    fit_plate_potency_assay,
)
from app.main import app


def test_adme_microsomal_permeability_and_ppb():
    mic = WETLAB_ASSAY_PRESETS["adme"]["microsomal"][0]
    res_mic = fit_adme_assay("microsomal", csv_text=mic["csv_text"], species="human", protein_mg_ml=0.5)
    assert res_mic["metrics"]["t_half_min"] < 25.0
    assert res_mic["metrics"]["extraction_ratio_eh"] > 0.6
    assert res_mic["pbpk_override"]["cl_int_ul_min_mg"] == res_mic["metrics"]["cl_int_ul_min_mg"]
    assert "clint" in res_mic["library_writeback"]

    # P-gp substrate (Digoxin preset)
    dig = WETLAB_ASSAY_PRESETS["adme"]["permeability"][1]
    res_perm = fit_adme_assay(
        "permeability",
        assay_format=dig["assay_format"],
        c0_donor=dig["c0_donor"],
        c_acceptor_ab=dig["c_acceptor_ab"],
        c_donor_end_ab=dig["c_donor_end_ab"],
        c_acceptor_ba=dig["c_acceptor_ba"],
        c_donor_end_ba=dig["c_donor_end_ba"],
    )
    assert res_perm["metrics"]["efflux_ratio"] >= 2.0
    assert res_perm["metrics"]["pgp_flag"] is True
    assert "fa" in res_perm["pbpk_override"]

    # RED dilution-corrected PPB (2,4-D preset)
    p24d = WETLAB_ASSAY_PRESETS["adme"]["ppb"][2]
    res_ppb = fit_adme_assay(
        "ppb",
        c_buffer=p24d["c_buffer"],
        c_plasma=p24d["c_plasma"],
        c_t0=p24d["c_t0"],
        dilution_factor=p24d["dilution_factor"],
    )
    assert 0.02 < res_ppb["metrics"]["fup"] < 0.12
    assert res_ppb["metrics"]["fup"] < res_ppb["metrics"]["fup_raw"]
    assert "fup" in res_ppb["pbpk_override"]


def test_plate_qc_paired_dr_enzymology_and_dsf():
    # Plate QC: clean kinase plate + edge-drift agro plate
    kin = WETLAB_ASSAY_PRESETS["plate_potency"]["plate_qc"][0]
    res_qc = fit_plate_potency_assay("plate_qc", csv_text=kin["csv_text"])
    assert res_qc["metrics"]["z_prime"] >= 0.5
    assert res_qc["metrics"]["hit_count"] >= 4
    assert len(res_qc["wells"]) == 96

    agro_p = WETLAB_ASSAY_PRESETS["plate_potency"]["plate_qc"][1]
    res_edge = fit_plate_potency_assay("plate_qc", csv_text=agro_p["csv_text"])
    assert res_edge["metrics"]["edge_flag"] is True

    # Paired 4PL selectivity index
    wvc = WETLAB_ASSAY_PRESETS["plate_potency"]["paired_dr"][0]
    res_dr = fit_plate_potency_assay(
        "paired_dr",
        csv_text=wvc["csv_text"],
        comparison_mode="selectivity",
        label_a=wvc["label_a"],
        label_b=wvc["label_b"],
        x_unit=wvc["x_unit"],
    )
    assert res_dr["metrics"]["fold_ratio"] > 15.0
    assert "selectivity_index" in res_dr["library_writeback"]

    # Cheng-Prusoff + Morrison
    enz = WETLAB_ASSAY_PRESETS["plate_potency"]["enzymology"][0]
    res_enz = fit_plate_potency_assay(
        "enzymology",
        csv_text=enz["csv_text"],
        ic50_nm=enz["ic50_nm"],
        substrate_um=enz["substrate_um"],
        km_um=enz["km_um"],
        mechanism="competitive",
        enzyme_conc_nm=enz["enzyme_conc_nm"],
    )
    expected_cp = enz["ic50_nm"] / (1.0 + enz["substrate_um"] / enz["km_um"])
    assert math.isclose(res_enz["metrics"]["cheng_prusoff_ki_nm"], expected_cp, rel_tol=0.02)
    assert res_enz["metrics"]["tight_binding_regime"] is True
    assert res_enz["metrics"]["morrison_ki_nm"] is not None

    # DSF ΔTm
    dsf_p = WETLAB_ASSAY_PRESETS["plate_potency"]["dsf"][0]
    res_dsf = fit_plate_potency_assay("dsf", csv_text=dsf_p["csv_text"])
    assert 4.0 < res_dsf["metrics"]["delta_tm_c"] < 7.0
    assert "tm_shift_c" in res_dsf["library_writeback"]


def test_env_fate_focus_freundlich_and_hydrolysis():
    # FOCUS rapid SFO
    rapid = WETLAB_ASSAY_PRESETS["env_fate"]["focus_dt50"][0]
    res_sfo = fit_env_fate_assay("focus_dt50", csv_text=rapid["csv_text"])
    assert res_sfo["metrics"]["recommended_model"] == "SFO"
    assert 4.0 < res_sfo["metrics"]["dt50_days"] < 9.0
    assert len(res_sfo["models"]) == 3

    # FOCUS biphasic DFOP
    biphasic = WETLAB_ASSAY_PRESETS["env_fate"]["focus_dt50"][1]
    res_dfop = fit_env_fate_assay("focus_dt50", csv_text=biphasic["csv_text"])
    dfop_m = next(m for m in res_dfop["models"] if m["model"] == "DFOP")
    sfo_m = next(m for m in res_dfop["models"] if m["model"] == "SFO")
    assert dfop_m["chi2_err_pct"] < sfo_m["chi2_err_pct"]

    # OECD 106 Freundlich Koc + RDKit predicted delta
    mob = WETLAB_ASSAY_PRESETS["env_fate"]["freundlich_koc"][0]
    res_koc = fit_env_fate_assay(
        "freundlich_koc",
        csv_text=mob["csv_text"],
        oc_pct=mob["oc_pct"],
        smiles=mob["smiles"],
    )
    assert 1.2 < res_koc["metrics"]["log_koc"] < 2.2
    assert res_koc["metrics"]["predicted_log_koc"] is not None

    # OECD 111 alkaline-labile ester hydrolysis
    hyd = WETLAB_ASSAY_PRESETS["env_fate"]["hydrolysis_ph"][0]
    res_hyd = fit_env_fate_assay("hydrolysis_ph", csv_text=hyd["csv_text"])
    assert res_hyd["metrics"]["ph9_dt50_days"] < res_hyd["metrics"]["ph4_dt50_days"]
    assert "Alkaline" in res_hyd["metrics"]["mechanism"]


def test_wetlab_api_routes_anchor_pickup_and_agent_tools(tmp_path, monkeypatch):
    test_db = tmp_path / "wetlab_test.db"
    monkeypatch.setattr(mollab_db, "MOLLAB_DB_PATH", test_db)
    mollab_db.init_mollab_db(test_db)

    client = TestClient(app)

    r_pre = client.get("/api/mollab/bench/assays/presets")
    assert r_pre.status_code == 200
    assert "adme" in r_pre.json() and "plate_potency" in r_pre.json() and "env_fate" in r_pre.json()

    r_adme = client.post(
        "/api/mollab/bench/adme",
        json={"assay_type": "ppb", "c_buffer": 0.1, "c_plasma": 2.0, "c_t0": 2.1, "dilution_factor": 1.0},
    )
    assert r_adme.status_code == 200
    assert math.isclose(r_adme.json()["metrics"]["fup"], 0.05, rel_tol=0.05)

    r_plate = client.post(
        "/api/mollab/bench/plate-potency",
        json={"assay_type": "enzymology", "ic50_nm": 100.0, "substrate_um": 50.0, "km_um": 50.0, "mechanism": "competitive"},
    )
    assert r_plate.status_code == 200
    assert math.isclose(r_plate.json()["metrics"]["cheng_prusoff_ki_nm"], 50.0, rel_tol=0.02)

    r_fate = client.post(
        "/api/mollab/bench/env-fate",
        json={"assay_type": "focus_dt50", "csv_text": WETLAB_ASSAY_PRESETS["env_fate"]["focus_dt50"][0]["csv_text"]},
    )
    assert r_fate.status_code == 200

    # Verify iuclid.py anchor pickup when Bench writes soil_dt50 & log_koc to experimental_json
    conn = mollab_db.get_mollab_connection(test_db)
    try:
        conn.execute(
            "INSERT INTO mollab_projects (name, created_at, updated_at) VALUES (?, '2026-01-01', '2026-01-01')",
            ("WetLab Anchors",),
        )
        conn.execute(
            """
            INSERT INTO mollab_compounds (
                project_id, name, smiles, canonical_smiles, inchikey, experimental_json, created_at, updated_at
            ) VALUES (1, '2,4-D', 'O=C(O)COc1ccc(Cl)cc1Cl', 'O=C(O)COc1ccc(Cl)cc1Cl', 'OVSKIKFHRZPJSS-UHFFFAOYSA-N', ?, '2026-01-01', '2026-01-01')
            """,
            (json.dumps({"soil_dt50": 12.5, "log_koc": 1.85}),),
        )
        conn.commit()
        bundle = extract_experimental_env_anchors(conn, "O=C(O)COc1ccc(Cl)cc1Cl")
        assert bundle["anchors"]["soil_dt50_days"]["value"] == 12.5
        assert bundle["anchors"]["log_koc"]["value"] == 1.85
    finally:
        conn.close()

    # Verify all 3 Agent tools registered and executable
    decl_names = {d["name"] for d in AGENT_TOOL_DECLARATIONS}
    assert {"fit_adme_assay", "fit_plate_potency_assay", "fit_env_fate_assay"}.issubset(decl_names)

    out_a, msg_a = _execute_agent_tool(
        conn,
        "fit_adme_assay",
        {"assay_type": "ppb", "c_buffer": 0.2, "c_plasma": 1.0},
        {},
    )
    assert "fup" in out_a["metrics"] and "ADME Assay" in msg_a

    out_p, msg_p = _execute_agent_tool(
        conn,
        "fit_plate_potency_assay",
        {"assay_type": "enzymology", "ic50_nm": 40.0, "substrate_um": 10.0, "km_um": 10.0},
        {},
    )
    assert out_p["metrics"]["cheng_prusoff_ki_nm"] == 20.0 and "Plate & Potency" in msg_p

    out_f, msg_f = _execute_agent_tool(
        conn,
        "fit_env_fate_assay",
        {"assay_type": "focus_dt50", "csv_text": WETLAB_ASSAY_PRESETS["env_fate"]["focus_dt50"][0]["csv_text"]},
        {},
    )
    assert "dt50_days" in out_f["metrics"] and "Env-Fate Assay" in msg_f
