"""Tests for Wave C: Compare IC50/pChEMBL + MMP thumbnails, EMA Phase II multi-trophic/GW/sediment ERA, and Unified Regulatory Dossier."""

from app.apps.mollab import db as mollab_db
from app.apps.mollab.dossier_pack import build_portable_pack_data, render_dossier_pack_html
from app.apps.mollab.env_fate import compute_ema_era_assessment


def test_compare_ic50_pchembl_and_mmp_thumbnails(mollab_client):
    _core_db, _mol_db, client, _model = mollab_client
    payload = {
        "compounds": [
            {"name": "Benzamide_H", "smiles": "O=C(Nc1ccccc1)c1ccccc1", "measured_value": 1000.0, "measured_unit": "nM"},
            {"name": "Benzamide_Me", "smiles": "Cc1ccc(NC(=O)c2ccccc2)cc1", "measured_value": 100.0, "measured_unit": "nM"},
            {"name": "Benzamide_F", "smiles": "O=C(Nc1ccc(F)cc1)c1ccccc1", "measured_value": 7.5, "measured_unit": "pChEMBL"},
            {"name": "Benzamide_Cl", "smiles": "O=C(Nc1ccc(Cl)cc1)c1ccccc1", "measured_value": 10.0, "measured_unit": "nM"},
        ],
        "reference_index": 0,
        "include_admet": False,
        "include_pbpk": False,
        "domain_profile": "pharma",
    }
    r = client.post("/api/mollab/compare", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    rows = {row["name"]: row for row in data["rows"]}
    assert rows["Benzamide_H"]["measured_pchembl"] == 6.0
    assert rows["Benzamide_Me"]["measured_pchembl"] == 7.0
    assert rows["Benzamide_F"]["measured_pchembl"] == 7.5
    assert rows["Benzamide_Cl"]["measured_pchembl"] == 8.0

    mmps = data["mmps"]
    assert len(mmps) >= 1
    # Check that SVG thumbnails and ΔpChEMBL are populated on discovered pairs
    with_svg = [m for m in mmps if m.get("example_from_svg") and m.get("example_to_svg")]
    assert len(with_svg) >= 1
    assert "<svg" in with_svg[0]["example_from_svg"]
    assert "<svg" in with_svg[0]["example_to_svg"]
    with_dp = [m for m in mmps if m.get("mean_delta_pchembl") is not None]
    assert len(with_dp) >= 1


def test_ema_era_phase2_multi_trophic_gw_sediment():
    # High-dose lipophilic drug triggers Phase II + PBT screen + Sediment 10x ingestion factor
    res = compute_ema_era_assessment(
        daily_dose_mg=400.0,
        f_pen=0.01,
        clogp=4.8,
        soil_dt50_days=90.0,
        log_koc_ph65=3.5,
        min_aq_ec50_mg_l=1.0,
        ec50_algae_mg_l=0.5,
        ec50_daphnia_mg_l=1.0,
        lc50_fish_mg_l=2.0,
    )
    assert res["phase2_triggered"] is True
    assert res["pbt_screen_triggered"] is True
    assert res["limiting_trophic_level"] == "Algae"
    assert res["pnec_algae_ug_l"] == 0.5
    assert res["pnec_daphnia_ug_l"] == 1.0
    assert res["pnec_fish_ug_l"] == 2.0
    assert abs(res["pec_gw_ug_l"] - 0.25 * res["pec_sw_ug_l"]) < 1e-4
    assert res["rq_gw"] > 0
    assert res["rq_sed"] > res["rq_refined"]  # 10x lipophilic ingestion factor when log_koc >= 3.0
    assert "OECD 201 (Algae Growth)" in res["required_oecd_studies"]
    assert "OECD 305 (Fish Bioconcentration / PBT)" in res["required_oecd_studies"]

    # Low-dose drug stops at Phase I
    low = compute_ema_era_assessment(
        daily_dose_mg=0.5,
        f_pen=0.005,
        clogp=1.5,
        soil_dt50_days=10.0,
        log_koc_ph65=1.2,
        min_aq_ec50_mg_l=50.0,
    )
    assert low["phase2_triggered"] is False
    assert low["pbt_screen_triggered"] is False
    assert low["verdict"] == "go"
    assert low["required_oecd_studies"] == []


def test_unified_regulatory_dossier_html_sections(mollab_client):
    _core_db, mol_db, _client, _model = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        pack = build_portable_pack_data(conn, demo_only=True, include_explore=False, fetch_ghs=False)
        assert "analytical_scout" in pack
        assert "domain_profiles" in pack
        assert len(pack["analytical_scout"]) >= 1

        html_out = render_dossier_pack_html(pack)
        assert "IN SILICO · ANALYTICAL / LC-MS QC" in html_out
        assert "IN SILICO · EMA 2024 ERA" in html_out
        # Both Pharma (ICH Q3A/Q3B) and Agro (QuEChERS) QC blocks appear in the mixed benchmark dossier
        assert "ICH Q3A/Q3B" in html_out
        assert "QuEChERS" in html_out
    finally:
        conn.close()
