import json
from pathlib import Path
import sys
from unittest.mock import MagicMock

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.apps.mollab import agent as mollab_agent
from app.apps.mollab import db as mollab_db
from app.apps.mollab import pulse
from app.apps.mollab.routers.library import _classify_cache_key


SAMPLE_RSS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Test Chem Feed</title>
    <item>
      <title>Sotorasib &amp; Osimertinib combination overcomes resistance</title>
      <link>https://example.org/news/kras-egfr</link>
      <pubDate>Tue, 16 Dec 2026 10:00:00 GMT</pubDate>
      <description>&lt;p&gt;New study pairing KRAS G12C inhibitor Sotorasib with Osimertinib.&lt;/p&gt;</description>
    </item>
  </channel>
</rss>
"""

SAMPLE_ATOM_XML = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Test Atom Feed</title>
  <entry>
    <title>Azoxystrobin QoI translocation insights</title>
    <link rel="alternate" href="https://example.org/atom/azoxystrobin" />
    <published>2026-12-15T08:30:00Z</published>
    <author><name>A. Chemist</name></author>
    <summary>Field comparison between Azoxystrobin and Boscalid in cereal foliage.</summary>
  </entry>
</feed>
"""


def test_pulse_parsers_and_molecule_spotting():
    src_rss = pulse.PULSE_SOURCES[0]
    rss_items = pulse._parse_rss_or_atom(SAMPLE_RSS_XML, src_rss)
    assert len(rss_items) == 1
    assert rss_items[0]["url"] == "https://example.org/news/kras-egfr"
    assert rss_items[0]["published"] == "2026-12-16"
    assert "<p>" not in rss_items[0]["summary"]
    names_rss = [m["name"] for m in rss_items[0]["mentioned_molecules"]]
    assert "Sotorasib" in names_rss and "Osimertinib" in names_rss

    src_atom = pulse.PULSE_SOURCES[1]
    atom_items = pulse._parse_rss_or_atom(SAMPLE_ATOM_XML, src_atom)
    assert len(atom_items) == 1
    assert atom_items[0]["url"] == "https://example.org/atom/azoxystrobin"
    assert atom_items[0]["published"] == "2026-12-15"
    assert atom_items[0]["authors"] == "A. Chemist"
    names_atom = [m["name"] for m in atom_items[0]["mentioned_molecules"]]
    assert "Azoxystrobin" in names_atom and "Boscalid" in names_atom

    inv = {"Reversible": [0], "covalent": [1], "Nirmatrelvir": [2], "inhibitor": [3]}
    abs_text = pulse._reconstruct_openalex_abstract(inv)
    assert abs_text == "Reversible covalent Nirmatrelvir inhibitor"

    # Cache category spec invariant: pulse: must classify into literature, never other
    assert _classify_cache_key("pulse:all:v1") == "literature"


def test_pulse_fetch_cache_and_offline_fallback(mollab_client, monkeypatch):
    _, mol_db, client, _ = mollab_client

    # Mock network failure -> offline curated fallback
    def fail_get(*args, **kwargs):
        raise ConnectionError("offline simulated")

    monkeypatch.setattr(pulse.requests, "get", fail_get)

    r_sources = client.get("/api/mollab/literature/pulse/sources")
    assert r_sources.status_code == 200
    src_payload = r_sources.json()
    assert len(src_payload["sources"]) == 10
    assert any(c["id"] == "pharma" for c in src_payload["categories"])

    r_off = client.get("/api/mollab/literature/pulse?category=pharma")
    assert r_off.status_code == 200
    off_data = r_off.json()
    assert off_data["offline_fallback"] is True
    assert off_data["count"] >= 2
    assert all(it["category"] == "pharma" for it in off_data["items"])

    # Mock live RSS + OpenAlex responses -> caches into SQLite and hits cache next call
    def ok_get(url, *args, **kwargs):
        resp = MagicMock()
        resp.raise_for_status.return_value = None
        if "openalex.org" in url:
            flt = (kwargs.get("params") or {}).get("filter", "")
            tag = "agro" if ("0021-8561" in flt or "1526-498X" in flt) else "other"
            if tag == "agro":
                title = "Mesotrione selectivity in crop leaves"
                abstract_idx = {"Mesotrione": [0], "binds": [1], "HPPD": [2]}
            else:
                title = f"Discovery insights from {flt[:20]}"
                abstract_idx = {"Sotorasib": [0], "probe": [1]}
            resp.json.return_value = {
                "results": [
                    {
                        "id": f"https://openalex.org/W-{tag}",
                        "doi": f"https://doi.org/10.1021/test.{abs(hash(flt)) % 100000}",
                        "title": title,
                        "publication_date": "2026-12-17",
                        "abstract_inverted_index": abstract_idx,
                        "authorships": [{"author": {"display_name": "B. Agro"}}],
                        "primary_location": {"landing_page_url": "https://doi.org/10.1021/test.001"},
                    }
                ]
            }
        elif "pipeline" in url:
            resp.content = SAMPLE_ATOM_XML.encode("utf-8")
        else:
            resp.content = SAMPLE_RSS_XML.encode("utf-8")
        return resp

    monkeypatch.setattr(pulse.requests, "get", ok_get)

    r_live = client.get("/api/mollab/literature/pulse?force=true&category=all")
    assert r_live.status_code == 200
    live_data = r_live.json()
    assert live_data["offline_fallback"] is False
    assert live_data["cache_hit"] is False
    assert live_data["count"] >= 2

    r_cached = client.get("/api/mollab/literature/pulse?category=agro&q=Mesotrione")
    assert r_cached.status_code == 200
    cached_data = r_cached.json()
    assert cached_data["cache_hit"] is True
    assert cached_data["count"] == 2
    assert cached_data["items"][0]["mentioned_molecules"][0]["name"] == "Mesotrione"

    r_src = client.get("/api/mollab/literature/pulse?category=agro&source_id=j_ag_food_chem")
    assert r_src.status_code == 200
    assert r_src.json()["count"] == 1
    assert r_src.json()["items"][0]["source_id"] == "j_ag_food_chem"

    # Confirm Discovery Agent tool declaration includes fetch_chemistry_pulse
    declared = {d["name"] for d in mollab_agent.AGENT_TOOL_DECLARATIONS}
    assert "fetch_chemistry_pulse" in declared

    # Confirm database cache/stats keeps Other Cached Payloads == 0
    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    stats = r_stats.json()
    by_cat = {c["category"]: c["count"] for c in (stats.get("categories") or [])}
    assert by_cat.get("other", 0) == 0
    assert by_cat.get("literature", 0) >= 1
