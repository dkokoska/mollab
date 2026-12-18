"""Standalone worker script for MolScribe Image-to-SMILES inference inside an isolated venv."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description="Run MolScribe structure OCR on an image file.")
    parser.add_argument("--image", required=True, help="Path to input PNG/JPG structure image.")
    parser.add_argument("--checkpoint", default="", help="Optional path to MolScribe .pth checkpoint.")
    parser.add_argument("--cache-dir", default="", help="Optional cache directory for HF checkpoint download.")
    args = parser.parse_args()

    image_path = Path(args.image)
    if not image_path.exists():
        print(json.dumps({"error": f"Image not found: {image_path}"}))
        return 2

    import warnings
    warnings.filterwarnings("ignore")

    import torch

    # PyTorch 2.6+ defaults torch.load(..., weights_only=True), while MolScribe's
    # official swin_base_char_aux checkpoint pickles argparse.Namespace in ['args'].
    _orig_torch_load = torch.load

    def _compat_torch_load(*args, **kwargs):
        kwargs.setdefault("weights_only", False)
        return _orig_torch_load(*args, **kwargs)

    torch.load = _compat_torch_load

    from molscribe import MolScribe  # type: ignore

    ckpt_path = args.checkpoint.strip()
    if not ckpt_path:
        from huggingface_hub import hf_hub_download  # type: ignore

        dl_kwargs = {"repo_id": "yujieq/MolScribe", "filename": "swin_base_char_aux_1m680k.pth"}
        if args.cache_dir.strip():
            dl_kwargs["cache_dir"] = args.cache_dir.strip()
        ckpt_path = hf_hub_download(**dl_kwargs)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = MolScribe(ckpt_path, device=device)
    output = model.predict_image_file(str(image_path), return_confidence=True)
    smiles = str((output or {}).get("smiles") or "").strip()
    conf = (output or {}).get("confidence")
    try:
        conf_f = float(conf) if conf is not None else 0.85
    except (TypeError, ValueError):
        conf_f = 0.85

    print(
        json.dumps(
            {
                "smiles": smiles,
                "confidence": round(max(0.0, min(1.0, conf_f)), 3),
                "device": "CUDA GPU" if device.type == "cuda" else "CPU",
                "checkpoint": str(ckpt_path),
            }
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
