"""Tests for AlphaFold Kinome Ser/Thr Signaling Explorer backend & API."""

import urllib.error
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.apps.mollab import agent as mollab_agent
from app.apps.mollab import db as mollab_db
from app.apps.mollab import kinome
from app.main import app


@pytest.fixture()
def isolated_db(tmp_path, monkeypatch):
    test_db = tmp_path / "mollab_kinome_test.db"
    monkeypatch.setattr(mollab_db, "MOLLAB_DB_PATH", test_db)
    monkeypatch.setattr(mollab_db, "MOLLAB_DATA_DIR", tmp_path)
    mollab_db.init_mollab_db(test_db)
    return test_db


def test_kinome_presets_endpoint(isolated_db):
    client = TestClient(app)
    resp = client.get("/api/mollab/kinome/presets")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["kinases"]) >= 8
    assert len(data["substrates"]) >= 4
    assert "CC BY-NC 4.0" in data["license_notice"]
    assert any(k["uniprot_id"] == "P24941" and k["gene"] == "CDK2" for k in data["kinases"])


def test_kinome_kinase_live_mock_and_cache(isolated_db):
    client = TestClient(app)
    call_count = {"n": 0}

    def fake_fetch(path: str):
        call_count["n"] += 1
        if path.startswith("api/kinase-summary/"):
            return {
                "kinase_taxid": 9606,
                "kinase_name": "CDK2",
                "kinase_family": "CDK",
                "kinase_group": "CMGC",
                "kinase_description": "Cyclin-dependent kinase 2",
            }
        if path.startswith("api/kinase-substrates/"):
            return {
                "total": 2,
                "results": [
                    {
                        "substrate_accession": "P24941",
                        "substrate_description": "CDK2 self",
                        "substrate_taxid": 9606,
                        "sites": [
                            {
                                "residue": "T",
                                "residue_number": 160,
                                "kinase_score": 0.91,
                                "site_prediction_confidence": 3.1,
                                "confidence_classification": "very high",
                            }
                        ],
                    },
                    {
                        "substrate_accession": "P06400",
                        "substrate_description": "RB1",
                        "substrate_taxid": 9606,
                        "sites": [
                            {
                                "residue": "S",
                                "residue_number": 807,
                                "kinase_score": 0.95,
                                "site_prediction_confidence": 3.4,
                                "confidence_classification": "very high",
                            },
                            {
                                "residue": "S",
                                "residue_number": 249,
                                "kinase_score": 0.42,
                                "site_prediction_confidence": 1.1,
                                "confidence_classification": "very low",
                            },
                        ],
                    },
                ],
            }
        raise AssertionError(f"Unexpected path {path}")

    with patch.object(kinome, "_fetch_afdb_json", side_effect=fake_fetch):
        r1 = client.post(
            "/api/mollab/kinome/kinase",
            json={"accession": "CDK2", "min_tier": "low", "exclude_cis": True, "top_k": 10},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["cached"] is False
        assert d1["offline_fallback"] is False
        assert d1["kinase_uniprot"] == "P24941"
        assert len(d1["substrates"]) == 1
        assert d1["substrates"][0]["substrate_accession"] == "P06400"
        assert d1["substrates"][0]["site_1idx"] == "S807"
        assert d1["substrates"][0]["is_cis_autophosphorylation"] is False
        assert call_count["n"] == 2

        # Second identical request must hit SQLite af_kinome: cache
        r2 = client.post(
            "/api/mollab/kinome/kinase",
            json={"accession": "P24941", "min_tier": "low", "exclude_cis": True, "top_k": 10},
        )
        assert r2.status_code == 200
        assert r2.json()["cached"] is True
        assert call_count["n"] == 2

    # Confirm cache stats classifies af_kinome: under "kinome" with zero "other"
    stats = client.get("/api/mollab/cache/stats")
    assert stats.status_code == 200
    cats = {c["category"]: c["count"] for c in stats.json()["categories"]}
    assert cats.get("kinome", 0) >= 1
    assert cats.get("other", 0) == 0


def test_kinome_protein_ptyr_abstention_and_very_low(isolated_db):
    client = TestClient(app)

    # pTyr must be explicitly rejected with 400 Ser/Thr-only abstention message
    r_tyr = client.post(
        "/api/mollab/kinome/protein",
        json={"accession": "P10636", "site": "Y18"},
    )
    assert r_tyr.status_code == 400
    assert "Tyrosine" in r_tyr.json()["detail"] or "pTyr" in r_tyr.json()["detail"]

    def fake_annotations(path: str):
        return {
            "results": [
                {
                    "substrate_accession": "P10636",
                    "substrate_description": "Tau",
                    "substrate_taxid": 9606,
                    "unp_residue_number": 396,
                    "unp_residue_name": "S",
                    "site_prediction_confidence": 0.9,
                    "confidence_classification": "very low",
                    "kinases": [
                        {"kinase_accession": "P49841", "kinase_name": "GSK3B", "kinase_family": "GSK", "kinase_group": "CMGC", "score": 0.55},
                        {"kinase_accession": "Q00535", "kinase_name": "CDK5", "kinase_family": "CDK", "kinase_group": "CMGC", "score": 0.51},
                    ],
                }
            ]
        }

    with patch.object(kinome, "_fetch_afdb_json", side_effect=fake_annotations):
        r = client.post(
            "/api/mollab/kinome/protein",
            json={"accession": "P10636", "site": "S396"},
        )
    assert r.status_code == 200
    d = r.json()
    assert d["returned_sites_count"] == 1
    s0 = d["sites"][0]
    assert s0["abstention_flag"] is True
    assert s0["ambiguous_flag"] is True
    assert abs(s0["separation"] - 0.04) < 1e-4
    assert any("very low" in w.lower() for w in d["warnings"])


def test_kinome_offline_fallback_and_agent_registration(isolated_db):
    client = TestClient(app)

    with patch.object(kinome, "_fetch_afdb_json", side_effect=urllib.error.URLError("offline")):
        r_k = client.post("/api/mollab/kinome/kinase", json={"accession": "P24941", "exclude_cis": True})
        assert r_k.status_code == 200
        dk = r_k.json()
        assert dk["offline_fallback"] is True
        assert len(dk["substrates"]) >= 1

        r_p = client.post("/api/mollab/kinome/protein", json={"accession": "P10636", "site": "S396"})
        assert r_p.status_code == 200
        dp = r_p.json()
        assert dp["offline_fallback"] is True
        assert dp["sites"][0]["top_kinases"][0]["kinase_gene"] == "GSK3B"

    tool_names = [t["name"] for t in mollab_agent.AGENT_TOOL_DECLARATIONS]
    assert "query_alphafold_kinome" in tool_names
