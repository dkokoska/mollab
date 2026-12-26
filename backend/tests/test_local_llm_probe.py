"""Unit tests for probe_local_llm model selection and thinking-model token budget."""

from typing import Any, Dict, List

import app.core.llm as llm


class _FakeResponse:
    def __init__(self, status_code: int, body: Dict[str, Any]):
        self.status_code = status_code
        self._body = body
        self.content = b"{}"
        self.text = str(body)

    def json(self) -> Dict[str, Any]:
        return self._body


def _make_fake_get(model_ids: List[str]):
    def _fake_get(url: str, headers: Dict[str, str] | None = None, timeout: Any = None):
        return _FakeResponse(
            200,
            {"data": [{"id": mid, "object": "model"} for mid in model_ids]},
        )

    return _fake_get


def test_probe_prefers_configured_chat_model_over_embedding_first(monkeypatch):
    captured_payloads: List[Dict[str, Any]] = []

    monkeypatch.setattr(
        llm,
        "get_active_llm_config",
        lambda: {
            "provider": "local_openai",
            "local_base_url": "http://127.0.0.1:3000/proxy/mollab/v1",
            "local_model": "gemma4:26b",
            "local_api_key": "",
        },
    )
    monkeypatch.setattr(
        llm.requests,
        "get",
        _make_fake_get(["embeddinggemma-biomed:latest", "gemma4:26b"]),
    )

    def _fake_post(url: str, headers: Dict[str, str] | None = None, json: Dict[str, Any] | None = None, timeout: Any = None):
        captured_payloads.append(dict(json or {}))
        return _FakeResponse(
            200,
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "reasoning": "Need to return a JSON object with status ok.",
                            "content": '```json\n{"status": "ok"}\n```',
                        },
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"completion_tokens": 89},
            },
        )

    monkeypatch.setattr(llm.requests, "post", _fake_post)

    res = llm.probe_local_llm(model=None, run_test=True)

    assert res["reachable"] is True
    assert res["selected_model"] == "gemma4:26b"
    assert res["loaded_model"] == "gemma4:26b"
    assert res["test_ok"] is True
    assert res["test_reply"] == '{"status": "ok"}'
    assert len(captured_payloads) == 1
    assert captured_payloads[0]["model"] == "gemma4:26b"
    assert captured_payloads[0]["max_tokens"] >= 256


def test_probe_skips_embedding_model_when_no_default_configured(monkeypatch):
    monkeypatch.setattr(
        llm,
        "get_active_llm_config",
        lambda: {
            "provider": "local_openai",
            "local_base_url": "http://127.0.0.1:3000/proxy/mollab/v1",
            "local_model": "",
            "local_api_key": "",
        },
    )
    monkeypatch.setattr(
        llm.requests,
        "get",
        _make_fake_get(["embeddinggemma-biomed:latest", "gemma4:12b"]),
    )

    res = llm.probe_local_llm(model=None, run_test=False)

    assert res["reachable"] is True
    assert res["selected_model"] == "gemma4:12b"
    assert res["loaded_model"] == "gemma4:12b"
