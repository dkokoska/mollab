"""Mocked unit tests for EPA CompTox / CTX API client, ECOTOX backfill, caching, Discovery & Agent."""

from __future__ import annotations

import json
import sqlite3
from unittest.mock import patch

from app.apps.mollab import epa_ctx
from app.apps.mollab.agent_tools import AGENT_TOOL_DECLARATIONS, _execute_agent_tool
from app.apps.mollab.chem import standardize_smiles
from app.apps.mollab.db import save_cache
from app.apps.mollab.routers.library import _classify_cache_key


def _make_memory_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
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
    conn.execute(
        """
        CREATE TABLE mollab_ecotox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cas_norm TEXT,
            cas_formatted TEXT,
            chemical_name TEXT,
            dtxsid TEXT,
            canonical_smiles TEXT DEFAULT '',
            inchikey TEXT DEFAULT '',
            study_count INTEGER DEFAULT 0,
            morgan_fp BLOB
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE mollab_dataset_syncs (
            dataset_key TEXT PRIMARY KEY,
            label TEXT,
            status TEXT,
            row_count INTEGER,
            metadata_json TEXT,
            synced_at TEXT
        )
        """
    )
    conn.execute(
        "INSERT INTO mollab_dataset_syncs VALUES ('epa_ecotox', 'EPA ECOTOX', 'ready', 3, '{}', '2026-12-31T00:00:00+00:00')"
    )
    return conn


def _mock_ctx_router(path: str, method: str = "GET", json_body=None, timeout: float = 20.0):
    if path.startswith("/chemical/detail/search/by-dtxsid/") and method == "POST":
        return [
            {"dtxsid": "DTXSID0020442", "smiles": "OC(=O)COc1ccc(Cl)cc1Cl"},
            {"dtxsid": "DTXSID9020112", "qsarReadySmiles": "CCNc1nc(Cl)nc(NC(C)C)n1"},
            {"dtxsid": "DTXSID0000001", "smiles": "INVALID(((*SMILES"},
        ]
    if path.startswith("/chemical/search/equal/"):
        return [{"dtxsid": "DTXSID0020442"}]
    if path.startswith("/chemical/detail/search/by-dtxsid/DTXSID0020442"):
        return {
            "dtxsid": "DTXSID0020442",
            "dtxcid": "DTXCID80442",
            "casrn": "94-75-7",
            "preferredName": "2,4-Dichlorophenoxyacetic acid",
            "inchikey": "OVSKIKFHRZPJSS-UHFFFAOYSA-N",
            "molFormula": "C8H6Cl2O3",
            "activeAssays": 31,
            "totalAssays": 751,
        }
    if path.startswith("/bioactivity/data/summary/search/by-dtxsid/"):
        return [
            {
                "activeMc": 31,
                "totalMc": 751,
                "activeSc": 11,
                "totalSc": 377,
                "cytotoxMedianUm": 1000.0,
                "cytotoxLowerUm": 1000.0,
            }
        ]
    if path.startswith("/bioactivity/data/search/by-dtxsid/"):
        return [
            {"aeid": 801, "hitc": 0.999, "mc5Param": {"ac50": 12.4, "top_over_cutoff": 1.8}},
            {"aeid": 999, "hitc": 0.1, "mc5Param": {"ac50": 50.0}},
        ]
    if path == "/bioactivity/assay/search/by-aeid/" and method == "POST":
        return [
            {
                "aeid": 801,
                "assayComponentEndpointName": "TOX21_PPARg_BLA_Agonist_ch2",
                "intendedTargetFamily": "nuclear receptor",
                "biologicalProcessTarget": "transcription factor",
                "assaySourceName": "TOX21",
                "gene": {"geneSymbol": "PPARG"},
            }
        ]
    if path.startswith("/hazard/toxval/search/by-dtxsid/"):
        return [
            {
                "toxvalType": "RfD",
                "toxvalTypeSuperCategory": "Toxicity Value",
                "toxvalNumeric": 0.008,
                "toxvalUnits": "mg/kg-day",
                "exposureRoute": "oral",
                "speciesCommon": "Human",
                "humanEco": "human health",
                "source": "EPA IRIS",
                "year": 2020,
            }
        ]
    if path.startswith("/hazard/toxref/summary/search/by-dtxsid/"):
        return [{"studyId": 1}, {"studyId": 2}]
    if path.startswith("/hazard/cancer-summary/search/by-dtxsid/"):
        return [{"source": "EPA OPP", "exposureRoute": "-", "cancerCall": "Group D--Not Classifiable"}]
    if path.startswith("/hazard/genetox/summary/search/by-dtxsid/"):
        return [{"genetoxCall": "negative", "ames": "negative", "reportsPositive": 0, "reportsNegative": 8, "reportsOther": 0}]
    if path.startswith("/chemical/list/search/by-dtxsid/"):
        return [
            {"listName": "FIFRA_ACTIVES", "label": "FIFRA Active Ingredients", "type": "federal", "shortDescription": "EPA pesticide actives"},
            {"listName": "EDSP_LIST", "label": "EDSP Screening", "type": "federal", "shortDescription": "Endocrine screening"},
        ]
    if path.startswith("/chemical/property/predicted/search/by-dtxsid/"):
        return [
            {"propName": "LogP", "propValue": 2.81, "propUnit": "unitless", "modelName": "OPERA_LogP", "propCategory": "LogP"}
        ]
    if path.startswith("/exposure/functional-use/search/by-dtxsid/"):
        return [{"functioncategory": "Herbicide"}]
    return None


def test_cache_category_classification():
    assert _classify_cache_key("epa_ctx:v1:O=C(O)COc1ccc(Cl)cc1Cl") == "epa_ctx"


def test_backfill_ecotox_structures_via_ctx_updates_and_skips_invalid():
    conn = _make_memory_db()
    conn.executemany(
        "INSERT INTO mollab_ecotox (cas_norm, cas_formatted, chemical_name, dtxsid, canonical_smiles, inchikey, study_count) VALUES (?, ?, ?, ?, '', '', 5)",
        [
            ("94757", "94-75-7", "2,4-D", "DTXSID0020442"),
            ("1912249", "1912-24-9", "Atrazine", "DTXSID9020112"),
            ("0", "", "BadStruct", "DTXSID0000001"),
        ],
    )
    conn.commit()

    with patch.object(epa_ctx, "get_ctx_api_key", return_value="dummy-test-key"), patch.object(
        epa_ctx, "_ctx_request", side_effect=_mock_ctx_router
    ):
        res = epa_ctx.backfill_ecotox_structures_via_ctx(conn, batch_size=200)

    assert res["configured"] is True
    assert res["queried_dtxsids"] == 3
    assert res["updated_rows"] == 2
    assert res["skipped_unparseable"] == 1
    assert res["structure_linked_total"] == 2
    assert res["remaining_missing"] == 1
    meta = json.loads(
        conn.execute("SELECT metadata_json FROM mollab_dataset_syncs WHERE dataset_key = 'epa_ecotox'").fetchone()[0]
    )
    assert meta["structure_linked_count"] == 2
    assert meta["ctx_backfilled_added"] == 2


def test_fetch_epa_ctx_profile_parses_5_pillars_and_caches():
    conn = _make_memory_db()
    with patch.object(epa_ctx, "get_ctx_api_key", return_value="dummy-test-key"), patch.object(
        epa_ctx, "_ctx_request", side_effect=_mock_ctx_router
    ) as mock_req:
        first = epa_ctx.fetch_epa_ctx_profile(conn, "O=C(O)COc1ccc(Cl)cc1Cl", force=False)
        assert first["configured"] is True
        assert first["found"] is True
        assert first["cached"] is False
        assert first["dtxsid"] == "DTXSID0020442"
        assert first["active_mc"] == 31 and first["total_mc"] == 751
        assert first["toxcast_hits"][0]["assay_name"] == "TOX21_PPARg_BLA_Agonist_ch2"
        assert any("PPAR" in f for f in first["endocrine_flags"])
        assert first["toxval_items"][0]["toxval_type"] == "RfD"
        assert first["toxref_study_count"] == 2
        assert first["fifra_list_flag"] is True
        assert first["edsp_list_flag"] is True
        assert first["pfas_list_flag"] is False
        assert first["opera_properties"][0]["prop_name"] == "LogP"
        assert first["functional_uses"] == ["Herbicide"]
        assert first["overall_signal"] == "Watch"
        calls_after_first = mock_req.call_count

        second = epa_ctx.fetch_epa_ctx_profile(conn, "O=C(O)COc1ccc(Cl)cc1Cl", force=False)
        assert second["cached"] is True
        assert mock_req.call_count == calls_after_first


def test_enrich_discovery_hits_and_agent_tool():
    conn = _make_memory_db()
    _, canon, _, _ = standardize_smiles("O=C(O)COc1ccc(Cl)cc1Cl")
    hits = [{"rank": 1, "name": "2,4-D", "canonical_smiles": canon}]

    with patch.object(epa_ctx, "get_ctx_api_key", return_value="dummy-test-key"), patch.object(
        epa_ctx, "_ctx_request", side_effect=_mock_ctx_router
    ):
        stats = epa_ctx.enrich_discovery_hits_with_ctx(conn, hits, max_hits=5)
        assert stats["enriched"] == 1
        assert hits[0]["ctx_dtxsid"] == "DTXSID0020442"
        assert hits[0]["ctx_toxcast_active"] == 31
        assert hits[0]["ctx_signal"] == "Watch"

        tool_names = [t["name"] for t in AGENT_TOOL_DECLARATIONS]
        assert "query_epa_ctx" in tool_names

        payload, summary = _execute_agent_tool(conn, "query_epa_ctx", {"smiles": canon}, {})
        assert payload["found"] is True
        assert payload["dtxsid"] == "DTXSID0020442"
        assert "DTXSID0020442" in summary
