"""Tests for local Ollama embeddinggemma-biomed provider, ELN indexing, vector-space isolation & Bio Scaffold-Hopper."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core import database as core_db
from app.core import llm as core_llm
from app.apps.mollab import memory
from app.apps.mollab.db import get_mollab_connection


class _FakeResp:
    def __init__(self, status_code: int, payload: dict, text: str = ""):
        self.status_code = status_code
        self._payload = payload
        self.text = text

    def json(self):
        return self._payload


def test_call_ollama_embed_primary_and_legacy_fallback(monkeypatch):
    calls = []

    def fake_post(url, json=None, timeout=None):
        calls.append((url, json))
        if url.endswith("/api/embed"):
            return _FakeResp(200, {"embeddings": [[3.0, 4.0] + [0.0] * 766]})
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(core_llm.requests, "post", fake_post)
    vec = core_llm.call_ollama_embed(
        "COX-2 selective anti-inflammatory",
        model="embeddinggemma-biomed",
        base_url="http://127.0.0.1:11434/v1",
        dimensions=768,
    )
    assert len(vec) == 768
    assert abs(vec[0] - 0.6) < 1e-6
    assert abs(vec[1] - 0.8) < 1e-6
    # Stripped /v1 cleanly
    assert calls[0][0] == "http://127.0.0.1:11434/api/embed"

    # Legacy /api/embeddings fallback when /api/embed returns 404
    calls.clear()

    def fake_post_legacy(url, json=None, timeout=None):
        calls.append((url, json))
        if url.endswith("/api/embed"):
            return _FakeResp(404, {}, text="not found")
        if url.endswith("/api/embeddings"):
            return _FakeResp(200, {"embedding": [1.0, 0.0] + [0.0] * 766})
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(core_llm.requests, "post", fake_post_legacy)
    vec2 = core_llm.call_ollama_embed("aspirin", model="embeddinggemma-biomed")
    assert len(vec2) == 768
    assert calls[-1][0].endswith("/api/embeddings")

    # SSRF validation rejects public/metadata URLs
    with pytest.raises(ValueError):
        core_llm.call_ollama_embed("test", base_url="http://169.254.169.254/latest/meta-data")


def test_settings_ollama_embedding_and_probe(monkeypatch):
    client = TestClient(app)

    r_save = client.put(
        "/api/system/settings",
        json={
            "embedding_provider": "ollama",
            "local_embedding_base_url": "http://127.0.0.1:11434",
            "local_embedding_model": "embeddinggemma-biomed",
        },
    )
    assert r_save.status_code == 200, r_save.text
    s = r_save.json()
    assert s["embedding_provider"] == "ollama"
    assert s["local_embedding_model"] == "embeddinggemma-biomed"

    monkeypatch.setattr(
        core_llm.requests,
        "get",
        lambda url, timeout=4: _FakeResp(200, {"models": [{"name": "embeddinggemma-biomed:latest"}]}),
    )
    monkeypatch.setattr(
        core_llm.requests,
        "post",
        lambda url, json=None, timeout=30: _FakeResp(200, {"embeddings": [[0.5] * 768]}),
    )

    r_probe = client.post(
        "/api/system/local-embedding/probe",
        json={"base_url": "http://127.0.0.1:11434", "model": "embeddinggemma-biomed"},
    )
    assert r_probe.status_code == 200, r_probe.text
    p = r_probe.json()
    assert p["reachable"] is True
    assert p["model_installed"] is True
    assert p["dimensions"] == 768

    # Restore default provider to gemini for isolation
    client.put("/api/system/settings", json={"embedding_provider": "gemini"})


def test_ollama_offline_memory_notebook_and_bio_scaffold_hop(tmp_path, monkeypatch):
    # Isolated core + mollab DBs with NO Gemini key configured
    core_db_file = tmp_path / "core.db"
    mollab_db_file = tmp_path / "mollab.db"

    orig_core = core_db.DB_PATH
    monkeypatch.setattr(core_db, "DB_PATH", core_db_file)
    core_db.init_db(core_db_file)
    cconn = core_db.get_connection(core_db_file)
    try:
        core_db.save_core_settings(
            cconn,
            {
                "gemini_api_key": "",
                "embedding_provider": "ollama",
                "local_embedding_base_url": "http://127.0.0.1:11434",
                "local_embedding_model": "embeddinggemma-biomed",
            },
        )
    finally:
        cconn.close()

    from app.apps.mollab import db as mdb

    monkeypatch.setattr(mdb, "MOLLAB_DB_PATH", mollab_db_file)
    mdb.init_mollab_db(mollab_db_file)
    conn = mdb.get_mollab_connection()
    try:
        # Insert project + 3 compounds:
        # 1) Ibuprofen (anchor)
        # 2) Naproxen (close chemical analog, high bio sim)
        # 3) Celecoxib (structurally DIFFERENT scaffold, SAME COX-2 anti-inflammatory bio sim!)
        conn.execute(
            "INSERT INTO mollab_projects (name, target_name, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("NSAIDs", "COX-2", "2026-12-20T00:00:00Z", "2026-12-20T00:00:00Z"),
        )
        pid = int(conn.execute("SELECT id FROM mollab_projects").fetchone()[0])

        rows = [
            ("Ibuprofen", "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "IK-IBU", "C13H18O2", 206.28, 3.5, 37.3, 0.82, 2.1, "COX inhibitor NSAID"),
            ("Ibuprofen-Et", "CCOC(=O)C(C)c1ccc(CC(C)C)cc1", "CCOC(=O)C(C)c1ccc(CC(C)C)cc1", "IK-IBU-ET", "C15H22O2", 234.33, 4.1, 26.3, 0.78, 2.3, "Close ester analog"),
            ("Celecoxib", "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1", "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1", "IK-CEL", "C17H14F3N3O2S", 381.37, 3.9, 86.4, 0.65, 2.6, "COX-2 selective diarylpyrazole NSAID"),
        ]
        for nm, smi, canon, ik, form, mw, clp, tpsa, qed, sa, note in rows:
            conn.execute(
                """
                INSERT INTO mollab_compounds
                (project_id, name, smiles, canonical_smiles, inchikey, formula, mw, clogp, tpsa, qed, sa_score, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (pid, nm, smi, canon, ik, form, mw, clp, tpsa, qed, sa, note, "2026-12-20T00:00:00Z", "2026-12-20T00:00:00Z"),
            )

        # Add a Lab Notebook ELN entry
        conn.execute(
            """
            INSERT INTO mollab_notebook_entries
            (project_id, title, category, status, content, active_smiles, active_name, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pid,
                "COX-2 GI Safety Hypothesis",
                "hypothesis",
                "active_hypothesis",
                "Celecoxib reduces GI ulceration vs non-selective NSAIDs like Ibuprofen.",
                "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",
                "Celecoxib",
                "2026-12-20T00:00:00Z",
                "2026-12-20T00:00:00Z",
            ),
        )
        conn.commit()

        # Fake Ollama embedding: Celecoxib & Ibuprofen share high COX-2 bio vector; Ibuprofen-Et lower
        def fake_ollama(text, model="", base_url="", dimensions=768, timeout=45):
            low = text.lower()
            if "celecoxib" in low or "cox-2" in low:
                return [0.96, 0.28] + [0.0] * 766
            if "ibuprofen-et" in low:
                return [0.82, 0.57] + [0.0] * 766
            if "ibuprofen" in low or "cc(c)cc1ccc" in low:
                return [0.97, 0.24] + [0.0] * 766
            return [0.1, 0.99] + [0.0] * 766

        monkeypatch.setattr(memory, "call_ollama_embed", fake_ollama)
        idx = memory.index_all_lab_memory(conn, force=True)
        assert idx["provider"] == "ollama"
        assert idx["model"] == "ollama:embeddinggemma-biomed"
        assert idx["indexed_compounds"] == 3
        assert idx["indexed_notes"] == 1
        assert idx["needs_reindex"] is False

        # Bio Scaffold-Hop anchored on Ibuprofen must exclude Ibuprofen itself AND rank Celecoxib #1!
        hop = memory.search_lab_memory(
            conn,
            query="COX-2 NSAID",
            smiles="CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            mode="scaffold_hop",
            auto_index=False,
        )
        assert hop["mode"] == "scaffold_hop"
        titles = [h["title"] for h in hop["hits"]]
        assert "Ibuprofen" not in titles
        assert titles[0] == "Celecoxib"
        assert hop["hits"][0]["chem_tanimoto"] is not None
        assert hop["hits"][0]["chem_tanimoto"] < 0.35
        assert hop["hits"][0]["hop_badge"] == "Scaffold Hop"

        # Switching provider flags needs_reindex = True (vector space isolation)
        cconn2 = core_db.get_connection(core_db_file)
        try:
            core_db.save_core_settings(cconn2, {"embedding_provider": "gemini"})
        finally:
            cconn2.close()
        st_gemini = memory.get_memory_status(conn)
        assert st_gemini["needs_reindex"] is True
        assert st_gemini["stale_model_count"] == 4
        assert st_gemini["indexed_compounds"] == 0
    finally:
        conn.close()
        core_db.DB_PATH = orig_core
