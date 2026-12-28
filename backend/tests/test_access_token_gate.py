"""Tests for optional MOLLAB_ACCESS_TOKEN gate across /api/* and /mcp."""

from fastapi.testclient import TestClient

from app.main import app


def test_access_gate_open_when_env_unset(monkeypatch):
    monkeypatch.delenv("MOLLAB_ACCESS_TOKEN", raising=False)
    client = TestClient(app)

    st = client.get("/api/system/access-status")
    assert st.status_code == 200
    assert st.json() == {"protected": False, "unlocked": True}

    assert client.get("/api/health").status_code == 200
    assert client.get("/api/mollab/discovery/profiles").status_code == 200


def test_access_gate_protects_api_and_mcp_when_configured(monkeypatch):
    secret = "test-mollab-secret-42"
    monkeypatch.setenv("MOLLAB_ACCESS_TOKEN", secret)
    client = TestClient(app)

    # Exempt endpoints remain reachable
    assert client.get("/api/health").status_code == 200
    st = client.get("/api/system/access-status")
    assert st.status_code == 200
    assert st.json() == {"protected": True, "unlocked": False}

    # Protected API & MCP reject unauthenticated requests
    assert client.get("/api/mollab/discovery/profiles").status_code == 401
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"}).status_code == 401

    # Bearer header unlocks immediately
    ok_bearer = client.get(
        "/api/mollab/discovery/profiles",
        headers={"Authorization": f"Bearer {secret}"},
    )
    assert ok_bearer.status_code == 200

    # Wrong token fails
    assert client.post("/api/system/access-unlock", json={"token": "wrong"}).status_code == 401

    # Correct unlock sets HTTP-only cookie used by subsequent API & MCP calls
    unlock = client.post("/api/system/access-unlock", json={"token": secret})
    assert unlock.status_code == 200
    assert unlock.json() == {"protected": True, "unlocked": True}
    assert client.get("/api/mollab/discovery/profiles").status_code == 200
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"}).status_code == 200

    # Lock clears cookie
    lock = client.post("/api/system/access-lock")
    assert lock.status_code == 200
    assert lock.json() == {"protected": True, "unlocked": False}
    assert client.get("/api/mollab/discovery/profiles").status_code == 401
