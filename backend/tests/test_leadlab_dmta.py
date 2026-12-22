"""Tests for Lead Lab DMTA loop upgrades: liability triage, bioisostere swaps, BRICS retrosynthesis, scorecard & history."""

import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from app.apps.mollab.bioisosteres import diagnose_lead_liabilities, generate_bioisostere_swaps
from app.apps.mollab.retrosynthesis import list_leadlab_history, plan_brics_disconnection
from app.main import app


def _make_temp_cache_conn(tmp_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(tmp_path / "leadlab_test.sqlite"))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE mollab_cache (
            cache_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def test_diagnose_lead_liabilities_pharma_and_agro():
    pharma = diagnose_lead_liabilities(
        "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
        "Gefitinib",
        domain_profile="pharma",
    )
    assert "<svg" in pharma["svg"]
    assert len(pharma["quick_objectives"]) >= 2
    assert any(l["key"] in ("clogp", "logs", "clean") for l in pharma["liabilities"])

    agro = diagnose_lead_liabilities(
        "O=C(O)c1ccc(C(F)(F)F)cc1",
        "p-CF3-Benzoic",
        domain_profile="agro_herbicide",
    )
    assert agro["tfa_precursor"] is True
    assert any(l["key"] == "tfa_triazole" and l["severity"] == "high" for l in agro["liabilities"])


def test_generate_bioisostere_swaps_detfa_and_dedup():
    res = generate_bioisostere_swaps(
        "O=C(O)c1ccc(C(F)(F)F)cc1",
        "p-CF3-Benzoic",
        domain_profile="agro_herbicide",
        max_variants=18,
    )
    assert res["total_generated"] >= 6
    assert len(res["variants"]) >= 6
    smis = [v["canonical_smiles"] for v in res["variants"]]
    assert len(smis) == len(set(smis))
    assert res["parent"]["canonical_smiles"] not in smis
    assert all("<svg" in v["svg"] for v in res["variants"])
    assert any("TFA Removed" in v["improvement_tags"] for v in res["variants"])


def test_brics_disconnection_offline_zero_key_and_history(tmp_path: Path):
    conn = _make_temp_cache_conn(tmp_path)
    try:
        route = plan_brics_disconnection(
            conn,
            smiles="CC(=O)Nc1ccc(OCC(=O)O)cc1",
            name="Test-Amide-Acid",
            max_steps=4,
        )
        assert route["target_match"] is True
        assert "BRICS" in route["model"]
        assert len(route["starting_materials"]) >= 2
        assert len(route["steps"]) >= 1
        sc = route["scorecard"]
        assert sc is not None
        assert 10.0 <= sc["atom_economy_pct"] <= 100.0
        assert sc["longest_linear_steps"] == len(route["steps"])
        assert sc["cog_tier"]

        hist = list_leadlab_history(conn, limit=10)
        assert len(hist["retrosynthesis"]) == 1
        assert hist["retrosynthesis"][0]["name"] == "Test-Amide-Acid"
    finally:
        conn.close()


def test_leadlab_api_routes_smoke():
    client = TestClient(app)

    r_tri = client.get(
        "/api/mollab/lead-opt/triage",
        params={"smiles": "O=Cc1ccccc1", "name": "Benzaldehyde", "domain_profile": "agro_herbicide"},
    )
    assert r_tri.status_code == 200
    assert r_tri.json()["alerts_count"] >= 1

    r_bio = client.post(
        "/api/mollab/lead-opt/bioisosteres",
        json={"smiles": "O=C(O)c1ccc(Cl)cc1", "name": "4-CBA", "domain_profile": "agro_herbicide", "max_variants": 12},
    )
    assert r_bio.status_code == 200
    assert len(r_bio.json()["variants"]) >= 4

    r_retro = client.post(
        "/api/mollab/retrosynthesis",
        json={"smiles": "CC(=O)Nc1ccc(O)cc1", "name": "Acetaminophen", "mode": "brics", "max_steps": 4},
    )
    assert r_retro.status_code == 200
    body = r_retro.json()
    assert body["scorecard"] is not None
    assert "BRICS" in body["model"]

    r_hist = client.get("/api/mollab/lead-opt/history")
    assert r_hist.status_code == 200
    assert "lead_opt" in r_hist.json() and "retrosynthesis" in r_hist.json()
