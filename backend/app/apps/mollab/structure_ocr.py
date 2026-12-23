"""Structure OCR engine (Local PyTorch GPU MolScribe primary + optional Gemini Vision fallback)."""

from __future__ import annotations

import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image

from ...core.database import get_connection
from ...core.llm import call_gemini_multimodal_json, get_active_gemini_model, require_gemini_key
from .chem import compute_full_rdkit_profile, standardize_smiles
from .db import MOLLAB_DATA_DIR, load_cache, save_cache
from .opsin import get_opsin_status, resolve_iupac_via_opsin

MAX_OCR_IMAGE_BYTES = 12 * 1024 * 1024
_OCR_CACHE_TTL_SECONDS = 7 * 24 * 3600

_BACKEND_DIR = Path(__file__).resolve().parents[3]
_MOLSCRIBE_WORKER = _BACKEND_DIR / "scripts" / "molscribe_worker.py"
MOLSCRIBE_CACHE_DIR = Path(MOLLAB_DATA_DIR) / "molscribe_cache"

_MOLSCRIBE_PY_CACHE: Optional[Tuple[str, bool]] = None

_CHECKPOINT_NAMES = ("swin_base_char_aux_1m680k.pth", "swin_base_char_aux_1m.pth")

_GEMINI_VISION_OCR_PROMPT = """You are an expert organic/medicinal/agrochemical structure reader (chemical OCR).
Inspect this image carefully and extract every distinct 2D chemical structure drawn in it.
For each structure:
1. Read all atom symbols, charges, stereochemistry wedges/dashes, explicit/implicit aromatic rings, and functional groups carefully.
2. Output a valid RDKit-parseable SMILES string (and if a compound label/name/IUPAC name is shown under or near the structure, include it).
3. Estimate confidence in [0.0, 1.0].

Return STRICT JSON ONLY matching this schema:
{
  "is_multi_structure": false,
  "structures": [
    {
      "name": "short compound label or IUPAC name if shown, otherwise 'Extracted Structure 1'",
      "smiles": "valid SMILES string",
      "confidence": 0.9,
      "notes": "brief visual reading note (e.g. '4-chlorophenyl sulfonamide')"
    }
  ],
  "warnings": []
}
If a structure is ambiguous or clipped, still provide your best candidate and explain in warnings. Do NOT wrap JSON in markdown fences if avoidable."""


def _has_gemini_key() -> bool:
    core_conn = None
    try:
        core_conn = get_connection()
        return bool(require_gemini_key(core_conn))
    except Exception:
        return bool(os.environ.get("GEMINI_API_KEY", "").strip())
    finally:
        if core_conn is not None:
            core_conn.close()


def _check_python_has_molscribe(py_exe: Path) -> bool:
    global _MOLSCRIBE_PY_CACHE
    key = str(py_exe)
    if _MOLSCRIBE_PY_CACHE is not None and _MOLSCRIBE_PY_CACHE[0] == key:
        return _MOLSCRIBE_PY_CACHE[1]
    try:
        proc = subprocess.run(
            [key, "-c", "import molscribe"],
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
        ok = proc.returncode == 0
    except Exception:
        ok = False
    _MOLSCRIBE_PY_CACHE = (key, ok)
    return ok


def find_molscribe_python() -> Optional[Path]:
    """Locate a Python interpreter with `molscribe` installed (isolated .molscribe_venv or current env)."""
    if importlib.util.find_spec("molscribe") is not None:
        return Path(sys.executable)

    if os.name == "nt":
        candidates = [
            _BACKEND_DIR / ".molscribe_venv" / "Scripts" / "python.exe",
        ]
    else:
        candidates = [
            _BACKEND_DIR / ".molscribe_venv" / "bin" / "python",
        ]
    for cand in candidates:
        if cand.exists() and cand.is_file() and _check_python_has_molscribe(cand):
            return cand
    return None


def find_molscribe_checkpoint() -> Optional[Path]:
    """Locate cached MolScribe .pth checkpoint in molscribe_cache or HuggingFace hub cache."""
    search_roots = [
        MOLSCRIBE_CACHE_DIR,
        Path.home() / ".cache" / "huggingface" / "hub" / "models--yujieq--MolScribe" / "snapshots",
    ]
    for root in search_roots:
        if not root.exists():
            continue
        for fname in _CHECKPOINT_NAMES:
            direct = root / fname
            if direct.exists() and direct.is_file():
                return direct
            for hit in root.rglob(fname):
                if hit.is_file():
                    return hit
    return None


def _cuda_available() -> bool:
    try:
        import torch

        return bool(torch.cuda.is_available())
    except Exception:
        return False


def get_structure_ocr_status() -> Dict[str, Any]:
    """Return readiness telemetry for Structure OCR (MolScribe GPU + Gemini Vision) and OPSIN."""
    py_path = find_molscribe_python()
    ckpt_path = find_molscribe_checkpoint()
    molscribe_installed = py_path is not None
    checkpoint_cached = ckpt_path is not None
    cuda_ok = _cuda_available()
    gemini_ok = _has_gemini_key()
    molscribe_ready = bool(molscribe_installed)
    ready = bool(molscribe_ready or gemini_ok)

    if molscribe_ready and checkpoint_cached:
        mode = f"Local MolScribe ({'CUDA GPU' if cuda_ok else 'CPU'}) + Vision Fallback"
    elif molscribe_ready:
        mode = f"Local MolScribe ({'CUDA GPU' if cuda_ok else 'CPU'}, downloads checkpoint on first run)"
    elif gemini_ok:
        mode = "Gemini Vision OCR (Cloud) · Install MolScribe venv for local GPU OCR"
    else:
        mode = "Unavailable (install .molscribe_venv or add GEMINI_API_KEY)"

    venv_py = (
        "backend/.molscribe_venv/Scripts/python.exe"
        if os.name == "nt"
        else "backend/.molscribe_venv/bin/python"
    )
    setup_cmd = (
        ""
        if molscribe_ready
        else "uv venv backend/.molscribe_venv --python 3.11; "
        f"uv pip install --python {venv_py} torch timm huggingface_hub Pillow rdkit "
        "git+https://github.com/thomas0809/MolScribe.git"
    )

    return {
        "opsin": get_opsin_status(),
        "molscribe_installed": molscribe_installed,
        "molscribe_python": str(py_path) if py_path else None,
        "checkpoint_cached": checkpoint_cached,
        "checkpoint_path": str(ckpt_path) if ckpt_path else None,
        "cuda_available": cuda_ok,
        "gemini_vision_available": gemini_ok,
        "ready": ready,
        "mode": mode,
        "setup_command": setup_cmd,
    }


def _candidate_from_smiles(
    smiles: str,
    *,
    name: str,
    confidence: float,
    notes: str,
    resolution_method: str,
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles, name=name)
    prof.pop("mol", None)
    d = prof["descriptors"]
    return {
        "name": prof["name"],
        "smiles": smiles,
        "canonical_smiles": prof["canonical_smiles"],
        "inchikey": prof["inchikey"],
        "formula": prof["formula"],
        "svg": prof["svg"],
        "confidence": round(max(0.0, min(1.0, float(confidence))), 3),
        "mw": d["mw"],
        "clogp": d["clogp"],
        "tpsa": d["tpsa"],
        "qed": d["qed"],
        "notes": notes,
        "resolution_method": resolution_method,
    }


def _run_molscribe_local(png_bytes: bytes) -> Tuple[Optional[str], float, str, Optional[str]]:
    """Run MolScribe via in-process import or isolated .molscribe_venv worker subprocess."""
    py_path = find_molscribe_python()
    if py_path is None:
        return None, 0.0, "Unavailable", "Local MolScribe environment (.molscribe_venv) is not installed."

    MOLSCRIBE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    ckpt = find_molscribe_checkpoint()

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tf.write(png_bytes)
        tmp_img = Path(tf.name)

    try:
        if py_path == Path(sys.executable):
            import warnings
            warnings.filterwarnings("ignore")
            import torch

            _orig_torch_load = torch.load

            def _compat_torch_load(*args, **kwargs):
                kwargs.setdefault("weights_only", False)
                return _orig_torch_load(*args, **kwargs)

            torch.load = _compat_torch_load
            try:
                from molscribe import MolScribe  # type: ignore

                if ckpt is None:
                    from huggingface_hub import hf_hub_download  # type: ignore

                    ckpt = Path(
                        hf_hub_download(
                            repo_id="yujieq/MolScribe",
                            filename="swin_base_char_aux_1m680k.pth",
                            cache_dir=str(MOLSCRIBE_CACHE_DIR),
                        )
                    )
                device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
                model = MolScribe(str(ckpt), device=device)
                out = model.predict_image_file(str(tmp_img), return_confidence=True) or {}
                smi = str(out.get("smiles") or "").strip()
                conf = float(out.get("confidence") or 0.85)
                dev_lbl = "CUDA GPU" if device.type == "cuda" else "CPU"
                return (smi or None), conf, dev_lbl, None if smi else "MolScribe returned an empty SMILES."
            finally:
                torch.load = _orig_torch_load

        cmd = [str(py_path), str(_MOLSCRIBE_WORKER), "--image", str(tmp_img), "--cache-dir", str(MOLSCRIBE_CACHE_DIR)]
        if ckpt is not None:
            cmd.extend(["--checkpoint", str(ckpt)])
        proc = subprocess.run(
            cmd,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=90,
        )
        if proc.returncode != 0:
            err_msg = (proc.stderr or proc.stdout or "").strip()[:300]
            return None, 0.0, "CPU", f"MolScribe worker exited {proc.returncode}: {err_msg}"

        last_line = ""
        for ln in reversed((proc.stdout or "").splitlines()):
            if ln.strip().startswith("{"):
                last_line = ln.strip()
                break
        if not last_line:
            return None, 0.0, "CPU", "MolScribe worker produced no JSON output."
        payload = json.loads(last_line)
        smi = str(payload.get("smiles") or "").strip()
        conf = float(payload.get("confidence") or 0.85)
        dev_lbl = str(payload.get("device") or "CPU")
        return (smi or None), conf, dev_lbl, None if smi else "MolScribe returned an empty SMILES."
    except Exception as exc:
        return None, 0.0, "CPU", str(exc)
    finally:
        try:
            tmp_img.unlink(missing_ok=True)
        except OSError:
            pass


def _run_gemini_vision_ocr(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    mime_type: str,
) -> Tuple[List[Dict[str, Any]], List[str]]:
    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    model_id = get_active_gemini_model()
    raw_json = call_gemini_multimodal_json(
        api_key,
        _GEMINI_VISION_OCR_PROMPT,
        mime_type=mime_type,
        file_bytes=image_bytes,
        temperature=0.1,
        timeout=60,
        model=model_id,
    )
    warnings = [str(w).strip() for w in (raw_json.get("warnings") or []) if str(w).strip()]
    items = raw_json.get("structures") or []
    candidates: List[Dict[str, Any]] = []
    seen_canons: set[str] = set()

    for idx, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            continue
        raw_smi = str(item.get("smiles") or "").strip()
        cname = str(item.get("name") or f"Extracted Structure {idx}").strip()
        notes = str(item.get("notes") or "").strip()
        try:
            conf = float(item.get("confidence") if item.get("confidence") is not None else 0.75)
        except (TypeError, ValueError):
            conf = 0.75

        resolved_method = "Gemini Vision + RDKit"
        canon_smi = ""
        if raw_smi:
            try:
                _, canon_smi, _, _ = standardize_smiles(raw_smi)
            except ValueError:
                canon_smi = ""

        if not canon_smi and cname and not cname.lower().startswith("extracted structure"):
            opsin_res = resolve_iupac_via_opsin(conn, cname)
            if opsin_res and opsin_res.get("canonical_smiles"):
                canon_smi = opsin_res["canonical_smiles"]
                raw_smi = opsin_res["smiles"]
                resolved_method = "Gemini Vision + OPSIN"

        if not canon_smi:
            warnings.append(f"Skipped candidate '{cname}': invalid SMILES '{raw_smi[:40]}'.")
            continue
        if canon_smi in seen_canons:
            continue
        seen_canons.add(canon_smi)
        candidates.append(
            _candidate_from_smiles(
                raw_smi,
                name=cname,
                confidence=conf,
                notes=notes,
                resolution_method=resolved_method,
            )
        )

    return candidates, warnings


def recognize_structure_image(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    *,
    filename: str = "structure.png",
    mime_type: str = "image/png",
    engine: str = "auto",
    allow_gemini_fallback: bool = True,
    force: bool = False,
) -> Dict[str, Any]:
    """Recognize 2D chemical structure(s) from an uploaded/pasted image into RDKit-validated SMILES."""
    if not image_bytes:
        raise ValueError("Uploaded image is empty.")
    if len(image_bytes) > MAX_OCR_IMAGE_BYTES:
        raise ValueError(f"Image exceeds {MAX_OCR_IMAGE_BYTES // (1024 * 1024)} MB limit.")

    clean_engine = (engine or "auto").strip().lower()
    if clean_engine not in {"auto", "molscribe", "gemini_vision"}:
        raise ValueError("engine must be one of: auto, molscribe, gemini_vision")

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            rgb = img.convert("RGB")
            buf = io.BytesIO()
            rgb.save(buf, format="PNG")
            png_bytes = buf.getvalue()
    except Exception as exc:
        raise ValueError(f"Could not decode image '{filename}': {exc}") from exc

    img_hash = hashlib.sha256(image_bytes).hexdigest()[:24]
    cache_key = f"ocr:v1:{img_hash}:{clean_engine}:{int(bool(allow_gemini_fallback))}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=_OCR_CACHE_TTL_SECONDS)
        if isinstance(cached, dict) and cached.get("structures"):
            return {**cached, "cached": True}

    t0 = time.perf_counter()
    warnings: List[str] = []
    structures: List[Dict[str, Any]] = []
    engine_used = clean_engine
    device_label = "CPU"

    if clean_engine in {"auto", "molscribe"}:
        raw_smi, conf, dev_lbl, ms_err = _run_molscribe_local(png_bytes)
        device_label = dev_lbl
        if raw_smi:
            try:
                cand = _candidate_from_smiles(
                    raw_smi,
                    name=Path(filename).stem or "Scanned Structure",
                    confidence=conf,
                    notes="Predicted locally by MolScribe image-to-graph.",
                    resolution_method="MolScribe + RDKit",
                )
                structures.append(cand)
                engine_used = "MolScribe (Local)"
            except ValueError as exc:
                ms_err = f"MolScribe output failed RDKit validation ('{raw_smi[:40]}'): {exc}"

        if not structures:
            if clean_engine == "molscribe":
                status = get_structure_ocr_status()
                detail = ms_err or "MolScribe could not extract a valid structure."
                if not status["molscribe_installed"] and status["setup_command"]:
                    detail += f" Setup: {status['setup_command']}"
                raise RuntimeError(detail)
            if ms_err:
                warnings.append(ms_err)

    if not structures and (clean_engine == "gemini_vision" or (clean_engine == "auto" and allow_gemini_fallback)):
        try:
            vis_cands, vis_warns = _run_gemini_vision_ocr(conn, image_bytes, mime_type or "image/png")
            structures.extend(vis_cands)
            warnings.extend(vis_warns)
            engine_used = "Gemini Vision"
            device_label = "Cloud Multimodal"
        except Exception as exc:
            if not warnings:
                warnings.append(str(exc))
            else:
                warnings.append(f"Gemini Vision fallback failed: {exc}")

    if not structures:
        msg = "; ".join(warnings) if warnings else "No valid RDKit chemical structures recognized in image."
        raise RuntimeError(msg)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    result: Dict[str, Any] = {
        "engine_used": engine_used,
        "device": device_label,
        "cached": False,
        "runtime_ms": elapsed_ms,
        "warnings": warnings,
        "structures": structures,
    }
    save_cache(conn, cache_key, result)
    return result
