"""Tests for Wave B Analytical Chemistry tools: HRMS exact-mass Δppm watchlist & HPLC Method Scout."""

from app.apps.mollab import db as mollab_db
from app.apps.mollab.analytical_tools import compute_hplc_method_scout, compute_hrms_watchlist


def test_hrms_watchlist_parent_match_and_species_ordering(mollab_client):
    _core_db, mol_db, _client, _model = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        # 1. Caffeine in Pharma mode, ESI+ [M+H]+ exact match
        res_pharma = compute_hrms_watchlist(
            conn,
            "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
            name="Caffeine",
            domain_profile="pharma",
            polarity="pos",
            ppm_tol=10.0,
        )
        assert res_pharma["parent_formula"] == "C8H10N4O2"
        assert len(res_pharma["watchlist"]) >= 1
        assert res_pharma["watchlist"][0]["kind"] == "parent"
        mh_pos = next(a["mz"] for a in res_pharma["watchlist"][0]["adducts"] if a["label"] == "[M+H]+")

        matched = compute_hrms_watchlist(
            conn,
            "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
            name="Caffeine",
            domain_profile="pharma",
            observed_mz=mh_pos + 0.0001,
            polarity="pos",
            ppm_tol=10.0,
        )
        assert len(matched["matches"]) >= 1
        top = matched["matches"][0]
        assert top["kind"] == "parent"
        assert top["adduct"] == "[M+H]+"
        assert top["within_tol"] is True
        assert abs(top["delta_ppm"]) < 1.0

        # Non-parent species should include metabolites in pharma mode if generated
        if len(res_pharma["watchlist"]) > 1:
            assert res_pharma["watchlist"][1]["kind"] in ("metabolite", "degradate")

        # 2. 2,4-D in Agro mode, ESI- [M-H]- exact match
        res_agro = compute_hrms_watchlist(
            conn,
            "O=C(O)COc1ccc(Cl)cc1Cl",
            name="2,4-D",
            domain_profile="agro_herbicide",
            polarity="neg",
            ppm_tol=10.0,
        )
        assert res_agro["parent_formula"] == "C8H6Cl2O3"
        mh_neg = next(a["mz"] for a in res_agro["watchlist"][0]["adducts"] if a["label"] == "[M-H]-")

        matched_agro = compute_hrms_watchlist(
            conn,
            "O=C(O)COc1ccc(Cl)cc1Cl",
            name="2,4-D",
            domain_profile="agro_herbicide",
            observed_mz=mh_neg,
            polarity="neg",
            ppm_tol=5.0,
        )
        assert matched_agro["matches"][0]["within_tol"] is True
        assert abs(matched_agro["matches"][0]["delta_ppm"]) < 0.1
        assert matched_agro["matches"][0]["adduct"] == "[M-H]-"
        if len(res_agro["watchlist"]) > 1:
            # Agro prioritizes degradates immediately after parent
            assert res_agro["watchlist"][1]["kind"] in ("degradate", "metabolite")
    finally:
        conn.close()


def test_hplc_method_scout_modes_and_domain_qc():
    # 1. Acidic herbicide: 2,4-D -> RP-HPLC, ESI-, QuEChERS / EU MRL QC
    herb = compute_hplc_method_scout(
        "O=C(O)COc1ccc(Cl)cc1Cl",
        name="2,4-D",
        domain_profile="agro_herbicide",
    )
    assert herb["mode"] == "RP-HPLC"
    assert herb["ionization_polarity"] == "ESI-"
    assert "QuEChERS" in herb["domain_qc_title"]
    assert any("0.01 mg/kg" in n for n in herb["domain_qc_notes"])
    assert "2.7" in herb["recommended_ph"]
    assert len(herb["gradient_points"]) == 6

    # 2. Polar compound (cLogP < 0 / high TPSA) -> HILIC
    polar = compute_hplc_method_scout(
        "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O",
        name="Glucose",
        domain_profile="pharma",
    )
    assert polar["mode"] == "HILIC"
    assert "HILIC" in polar["column"]
    assert "ICH Q3A/Q3B" in polar["domain_qc_title"]

    # 3. Basic drug: Propranolol -> ESI+, ICH Q3A/Q3B QC
    prop = compute_hplc_method_scout(
        "CC(C)NCC(O)COc1cccc2ccccc12",
        name="Propranolol",
        domain_profile="pharma",
    )
    assert prop["mode"] == "RP-HPLC"
    assert prop["ionization_polarity"] == "ESI+"
    assert "ICH Q3A/Q3B" in prop["domain_qc_title"]
    assert len(prop["domain_qc_notes"]) >= 3


def test_wave_b_spectra_routes_smoke(mollab_client):
    _core_db, _mol_db, client, _model = mollab_client
    r1 = client.post(
        "/api/mollab/spectra/hrms-watchlist",
        json={
            "smiles": "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
            "name": "Caffeine",
            "domain_profile": "pharma",
            "polarity": "both",
            "ppm_tol": 10.0,
        },
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["parent_formula"] == "C8H10N4O2"
    assert len(d1["watchlist"]) >= 1
    assert any(a["label"] == "[M+H]+" for a in d1["watchlist"][0]["adducts"])
    assert any(a["label"] == "[M-H]-" for a in d1["watchlist"][0]["adducts"])

    r2 = client.post(
        "/api/mollab/spectra/hplc-scout",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "domain_profile": "agro_herbicide",
        },
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["mode"] == "RP-HPLC"
    assert d2["ionization_polarity"] == "ESI-"
    assert "QuEChERS" in d2["domain_qc_title"]
