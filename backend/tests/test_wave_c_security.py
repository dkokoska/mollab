"""Regression tests for Wave C MolLab security and DB integrity hardening."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.apps.mollab import oecd_toolbox
from app.apps.mollab.db import get_mollab_connection
from app.core import llm
from app.core.local_llm_server import validate_server_command
from app.main import app


def test_validate_server_command_allowlist():
    assert validate_server_command("llama-server") == "llama-server"
    assert validate_server_command("/usr/local/bin/llama-server") == "/usr/local/bin/llama-server"
    assert validate_server_command("ollama") == "ollama"
    for bad in ("/bin/sh", "launch.sh", "run.ps1", "script.py", "python3", "cmd.exe", ""):
        with pytest.raises(ValueError):
            validate_server_command(bad)


def test_local_llm_models_rejects_ssrf_urls():
    client = TestClient(app)
    for bad in ("http://169.254.169.254", "https://example.com"):
        with pytest.raises(ValueError):
            llm.list_local_llm_models(base_url=bad)
        r = client.get("/api/system/local-llm/models", params={"base_url": bad})
        assert r.status_code == 400


def test_oecd_resolve_base_url_allows_local_and_tailscale_only():
    assert oecd_toolbox._resolve_base_url("http://127.0.0.1:16384") == "http://127.0.0.1:16384"
    assert oecd_toolbox._resolve_base_url("http://100.83.194.0:16384") == "http://100.83.194.0:16384"
    for bad in ("http://169.254.169.254", "https://evil.example"):
        with pytest.raises(ValueError):
            oecd_toolbox._resolve_base_url(bad)


def test_live_ws_enforces_origin_and_access_token(monkeypatch):
    monkeypatch.setenv("MOLLAB_ACCESS_TOKEN", "wave-c-secret")
    client = TestClient(app)

    with pytest.raises(WebSocketDisconnect) as exc_origin:
        with client.websocket_connect(
            "/api/live/ws?token=wave-c-secret",
            headers={"Origin": "https://evil.example"},
        ):
            pass
    assert exc_origin.value.code == 4403

    with pytest.raises(WebSocketDisconnect) as exc_auth:
        with client.websocket_connect(
            "/api/live/ws",
            headers={"Origin": "http://127.0.0.1:5174"},
        ):
            pass
    assert exc_auth.value.code == 4401


def test_notebook_ignores_client_supplied_svg_xss(monkeypatch):
    monkeypatch.delenv("MOLLAB_ACCESS_TOKEN", raising=False)
    client = TestClient(app)
    r = client.post(
        "/api/mollab/notebook",
        json={
            "title": "SVG Test",
            "content": "Checking SVG sanitization.",
            "molecules": [
                {
                    "smiles": "CCO",
                    "name": "Ethanol",
                    "canonical_smiles": "CCO",
                    "mw": 46.07,
                    "clogp": -0.0,
                    "tpsa": 20.2,
                    "qed": 0.4,
                    "svg": "<svg><script>alert(1)</script></svg>",
                }
            ],
        },
    )
    assert r.status_code == 200
    body = r.json()
    svg = body["molecules"][0]["svg"]
    assert "<script" not in svg.lower()
    assert "<svg" in svg.lower()
    client.delete(f"/api/mollab/notebook/{body['id']}")


def test_delete_project_clears_notebook_project_id(monkeypatch):
    monkeypatch.delenv("MOLLAB_ACCESS_TOKEN", raising=False)
    client = TestClient(app)
    p = client.post("/api/mollab/projects", json={"name": "WaveC Temp Project"})
    assert p.status_code == 200
    pid = p.json()["id"]

    nb = client.post(
        "/api/mollab/notebook",
        json={"title": "Linked Note", "content": "Belongs to temp project.", "project_id": pid},
    )
    assert nb.status_code == 200
    nid = nb.json()["id"]

    d = client.delete(f"/api/mollab/projects/{pid}")
    assert d.status_code == 200

    conn = get_mollab_connection()
    try:
        row = conn.execute("SELECT project_id FROM mollab_notebook_entries WHERE id = ?", (nid,)).fetchone()
        assert row is not None
        assert row["project_id"] is None
    finally:
        conn.close()
    client.delete(f"/api/mollab/notebook/{nid}")
