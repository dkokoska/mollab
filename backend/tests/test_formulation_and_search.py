"""Tests for Formulation & Salts sandbox, 2D Structure Search, and Mystery closeness scoring."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.apps.mollab.db import get_mollab_connection, save_cache
from app.apps.mollab.formulation import compute_formulation_profile
from app.apps.mollab.spectra import check_mystery_answer, list_mystery_puzzles


def test_formulation_pharma_weak_base_salt_and_bcs():
    # Diphenhydramine (tertiary amine weak base)
    res = compute_formulation_profile(
        smiles="CN(C)CCOC(c1ccccc1)c1ccccc1",
        name="Diphenhydramine",
        lens="pharma",
        dose_mg=50.0,
        salt_id="hcl",
    )
    assert res["dominant_type"] == "Weak Base"
    assert res["salt_id"] == "hcl"
    hcl_row = next(r for r in res["salt_matrix"] if r["id"] == "hcl")
    assert hcl_row["delta_pka"] is not None and hcl_row["delta_pka"] >= 3.0
    assert hcl_row["verdict"] == "Salt"
    assert res["pharma_bcs"]["bcs_class_salt"] in ("Class I", "Class II", "Class III", "Class IV")
    assert len(res["curve"]) >= 20


def test_formulation_pharma_weak_acid_and_agro_hard_water():
    # Ibuprofen (weak acid)
    ibu = compute_formulation_profile(
        smiles="CC(C)Cc1ccc(C(C)C(=O)O)cc1",
        name="Ibuprofen",
        lens="pharma",
        dose_mg=400.0,
        salt_id="sodium",
    )
    assert ibu["dominant_type"] == "Weak Acid"
    na_row = next(r for r in ibu["salt_matrix"] if r["id"] == "sodium")
    assert na_row["verdict"] == "Salt"
    assert ibu["pharma_bcs"]["d0_salt"] <= ibu["pharma_bcs"]["d0_free"]

    # 2,4-D (agro weak acid) with hard water + AMS mitigation
    d24_no_ams = compute_formulation_profile(
        smiles="O=C(O)COc1ccc(Cl)cc1Cl",
        name="2,4-D",
        lens="agro",
        salt_id="ipa",
        spray_ph=6.5,
        water_hardness_ppm=400.0,
        adjuvant_id="none",
    )
    assert d24_no_ams["agro_tank"]["hard_water_risk"] == "High"
    d24_ams = compute_formulation_profile(
        smiles="O=C(O)COc1ccc(Cl)cc1Cl",
        name="2,4-D",
        lens="agro",
        salt_id="ipa",
        spray_ph=6.5,
        water_hardness_ppm=400.0,
        adjuvant_id="ams",
    )
    assert d24_ams["agro_tank"]["hard_water_risk"] == "Low"


def test_formulation_endpoint_and_structure_search_and_cache_category():
    client = TestClient(app)
    r_form = client.post(
        "/api/mollab/bench/formulation",
        json={
            "smiles": "CC(=O)Oc1ccccc1C(=O)O",
            "name": "Aspirin",
            "lens": "pharma",
            "dose_mg": 325.0,
            "salt_id": "sodium",
        },
    )
    assert r_form.status_code == 200
    body = r_form.json()
    assert body["salt_id"] == "sodium"
    assert len(body["salt_matrix"]) == 15

    # Substructure search on local library/reference deck
    r_sub = client.post(
        "/api/mollab/compounds/structure-search",
        json={
            "query_smiles": "c1ccccc1",
            "mode": "substructure",
            "source": "library",
            "limit": 10,
        },
    )
    assert r_sub.status_code == 200
    sbody = r_sub.json()
    assert sbody["mode"] == "substructure"
    assert sbody["source"] == "library"
    if sbody["hits"]:
        assert isinstance(sbody["hits"][0]["matched_atoms"], list)
        assert "<svg" in sbody["hits"][0]["svg"]

    # Similarity search
    r_sim = client.post(
        "/api/mollab/compounds/structure-search",
        json={
            "query_smiles": "CC(=O)Oc1ccccc1C(=O)O",
            "mode": "similarity",
            "source": "library",
            "threshold": 0.15,
            "limit": 5,
        },
    )
    assert r_sim.status_code == 200

    # Verify structsearch: cache prefix classifies cleanly (Other Cached Payloads == 0)
    conn = get_mollab_connection()
    try:
        save_cache(conn, "structsearch:test:key", {"ok": True})
        r_stats = client.get("/api/mollab/cache/stats")
        assert r_stats.status_code == 200
        cats = r_stats.json().get("categories") or []
        other_row = next((c for c in cats if c.get("category") == "other"), None)
        assert other_row is None or other_row["count"] == 0
    finally:
        conn.execute("DELETE FROM mollab_cache WHERE cache_key = 'structsearch:test:key'")
        conn.commit()
        conn.close()


def test_mystery_check_closeness_scoring():
    puzzles = list_mystery_puzzles()
    assert len(puzzles) >= 1
    p0 = puzzles[0]

    conn = get_mollab_connection()
    try:
        # Wrong near-miss guess (benzene or ethanol)
        wrong = check_mystery_answer(conn, p0["id"], "CCO")
        assert "similarity_pct" in wrong
        assert "formula_match" in wrong
        assert "guess_formula" in wrong
        assert "feedback_hint" in wrong
        assert wrong["guess_formula"] == "C2H6O"

        # Correct guess using one of the puzzle's own answer name/smiles via check
        target_smiles = wrong["reveal_smiles"]
        exact = check_mystery_answer(conn, p0["id"], target_smiles)
        assert exact["correct"] is True
        assert exact["similarity_pct"] == 100.0
        assert exact["formula_match"] is True
    finally:
        conn.close()
