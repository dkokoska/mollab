"""Focused unit tests for MolLab Track A: zero-VRAM gpu_probe, HMAC-verified moa_ml cache, and subprocess OpenMM probe."""

from __future__ import annotations

import subprocess

from app.apps.mollab import db as mollab_db, md_stability, moa_ml
from app.core import gpu_probe


def test_gpu_probe_parses_nvidia_smi_and_caches(monkeypatch):
    gpu_probe.reset_gpu_probe_cache()
    monkeypatch.setattr(gpu_probe.shutil, "which", lambda name: "/usr/bin/nvidia-smi")
    calls = 0

    def fake_run(*args, **kwargs):
        nonlocal calls
        calls += 1
        return subprocess.CompletedProcess(
            args=args[0],
            returncode=0,
            stdout="NVIDIA GeForce RTX 4090, 24564, 5120, 19444\n",
            stderr="",
        )

    monkeypatch.setattr(gpu_probe.subprocess, "run", fake_run)
    r1 = gpu_probe.probe_nvidia_gpu()
    r2 = gpu_probe.probe_nvidia_gpu()
    assert r1["available"] is True
    assert r1["gpu_name"] == "NVIDIA GeForce RTX 4090"
    assert r1["vram_total_gb"] == 24.0
    assert r1["vram_free_gb"] == 5.0
    assert r2 == r1
    assert calls == 1
    gpu_probe.reset_gpu_probe_cache()


def test_moa_ml_hmac_envelope_rejects_unsigned_and_tampered(tmp_path, monkeypatch):
    monkeypatch.setattr(mollab_db, "MOLLAB_DATA_DIR", tmp_path)
    payload = {"sig": (10, 10, "ts"), "db_key": "test.db", "bundle": {"ml_available": True, "ok": 1}}

    signed = moa_ml._serialize_signed_bundle(payload)
    assert signed.startswith(moa_ml._BUNDLE_MAGIC)
    decoded = moa_ml._deserialize_verified_bundle(signed)
    assert decoded == payload

    # Reject legacy unsigned pickle bytes
    import pickle

    assert moa_ml._deserialize_verified_bundle(pickle.dumps(payload)) is None

    # Reject 1-byte tampered envelope
    tampered = bytearray(signed)
    tampered[-1] ^= 0xFF
    assert moa_ml._deserialize_verified_bundle(bytes(tampered)) is None


def test_md_stability_probe_runs_in_subprocess(monkeypatch):
    monkeypatch.setattr(md_stability, "_PLATFORM_CACHE", None)
    seen_cmd = []

    def fake_run(cmd, **kwargs):
        seen_cmd.extend(cmd)
        return subprocess.CompletedProcess(
            args=cmd,
            returncode=0,
            stdout='{"working": ["CUDA", "CPU"], "version": "8.2.0"}\n',
            stderr="",
        )

    monkeypatch.setattr(md_stability.subprocess, "run", fake_run)
    monkeypatch.setattr(
        gpu_probe,
        "probe_nvidia_gpu",
        lambda force=False: {"available": True, "gpu_name": "NVIDIA GeForce RTX 4090", "vram_total_gb": 24.0, "vram_free_gb": 4.0},
    )
    active, working, device_name, note = md_stability._probe_best_platform()
    assert active == "CUDA"
    assert working == ["CUDA", "CPU"]
    assert device_name == "NVIDIA GeForce RTX 4090"
    assert "8.2.0" in note
    assert "-c" in seen_cmd
    monkeypatch.setattr(md_stability, "_PLATFORM_CACHE", None)
