from datetime import datetime, timezone
import gc
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import threading
from typing import Any, Dict, List, Optional, Tuple

from ...core.database import get_connection
from ...core.gpu_probe import probe_nvidia_gpu
from ...core.llm import CARBON_GEMINI_MODEL, _str_list, call_gemini_json, require_gemini_key
from .admet import predict_admet
from .chem import compute_full_rdkit_profile
from .cofolding import find_boltz_executable
from .db import load_cache, save_cache

# Therapeutics Data Commons (TDC) binary ADMET question prompts matching TxGemma-Predict
TXGEMMA_TDC_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "BBB_Martins": {
        "label": "Blood-Brain Barrier Penetration (BBB_Martins)",
        "higher_is_risk": False,
        "question": "As a membrane barrier between the bloodstream and CNS parenchyma, does Drug SMILES cross the blood-brain barrier? (A) Yes, BBB+ penetrant (B) No, BBB- non-penetrant",
        "positive_choice": "A",
    },
    "hERG": {
        "label": "hERG Cardiotoxicity (hERG Blockade)",
        "higher_is_risk": True,
        "question": "Does Drug SMILES block the human ether-a-go-go-related gene (hERG) potassium channel causing cardiac QT prolongation risk? (A) Does not block hERG (B) Blocks hERG",
        "positive_choice": "B",
    },
    "DILI": {
        "label": "Drug-Induced Liver Injury (DILI)",
        "higher_is_risk": True,
        "question": "Does Drug SMILES cause clinical drug-induced liver injury (hepatotoxicity)? (A) Low/no DILI risk (B) Positive DILI risk",
        "positive_choice": "B",
    },
    "AMES": {
        "label": "AMES Mutagenicity",
        "higher_is_risk": True,
        "question": "Is Drug SMILES mutagenic in the bacterial reverse-mutation Ames assay? (A) Non-mutagenic (B) Mutagenic",
        "positive_choice": "B",
    },
    "ClinTox": {
        "label": "Clinical Trial Toxicity (ClinTox)",
        "higher_is_risk": True,
        "question": "Did Drug SMILES fail clinical trials due to toxicity? (A) Low clinical toxicity risk (B) Clinical toxicity risk",
        "positive_choice": "B",
    },
    "Bioavailability_Ma": {
        "label": "Human Oral Bioavailability (F >= 20%)",
        "higher_is_risk": False,
        "question": "Does Drug SMILES achieve human oral bioavailability >= 20%? (A) Bioavailability < 20% (B) Bioavailability >= 20%",
        "positive_choice": "B",
    },
    "CYP3A4_Veith": {
        "label": "CYP3A4 Inhibition (Veith)",
        "higher_is_risk": True,
        "question": "Does Drug SMILES inhibit cytochrome P450 3A4 enzymatic activity? (A) Non-inhibitor (B) CYP3A4 inhibitor",
        "positive_choice": "B",
    },
    "HIA_Hou": {
        "label": "Human Intestinal Absorption (HIA)",
        "higher_is_risk": False,
        "question": "Is Drug SMILES well absorbed by the human intestine? (A) Poorly absorbed (B) Well absorbed (HIA+)",
        "positive_choice": "B",
    },
}

DEFAULT_TX_ENDPOINTS = ["hERG", "DILI", "BBB_Martins", "AMES", "Bioavailability_Ma", "CYP3A4_Veith"]
CELL_LINES = ["HepG2", "A549", "MCF7", "Primary Hepatocytes", "iPSC Cardiomyocytes"]

_HF_LOCK = threading.Lock()
_LOADED_HF_MODEL_ID: Optional[str] = None
_LOADED_HF_TOKENIZER: Any = None
_LOADED_HF_MODEL: Any = None
_IDLE_UNLOAD_TIMER: Optional[threading.Timer] = None
_IDLE_UNLOAD_SECONDS = 90.0
_CELLGEMMA_CTX_CACHE: Dict[str, Dict[str, Any]] = {}
_CELLGEMMA_CTX_CACHE_MAX = 4

_CELLGEMMA_PREAMBLE = (
    "Examine how the single-cell sample, captured in 'Source:', responds "
    "transcriptionally to the perturbation under the stated experimental "
    "conditions. You are given the dataset-wide average prediction in 'Mean "
    "Global prediction:' and you need to predict the residual from that mean "
    "to the true final expression."
)

_CELLGEMMA_PATHWAY_PANELS: List[Tuple[str, set[str]]] = [
    ("Oxidative Stress (Nrf2 / ARE)", {"HMOX1", "NQO1", "TXNRD1", "GCLC", "GCLM", "SRXN1", "PRDX1", "SOD2", "GPX1", "SQSTM1", "FTL", "FTH1"}),
    ("Mitochondrial Membrane Potential", {"MT-ND1", "MT-ND2", "MT-ND4", "MT-ND5", "MT-CO1", "MT-CO3", "MT-ATP6", "MT-CYB", "VDAC1", "ATP5F1B", "BNIP3L", "LONP2"}),
    ("ER Stress / Unfolded Protein Response", {"DDIT3", "HSPA5", "HSP90B1", "ATF4", "XBP1", "DNAJC3", "EIF2AK3", "ERO1A", "CANX", "P4HB", "PPP1R15B"}),
    ("DNA Damage / p53 Response", {"MDM2", "CDKN1A", "DDB2", "GADD45A", "TP53", "BTG1", "XPC", "RAD21", "ATM", "PPM1D", "TP53BP2"}),
    ("CYP / Xenobiotic AhR Response", {"CYP1A1", "CYP1A2", "CYP1B1", "CYP3A4", "AHR", "ALDH1A1", "AKR1C2", "AKR1B1", "KYNU", "POR"}),
]


def _find_hf_snapshot_dir(model_dir: Path) -> Optional[Path]:
    snaps = model_dir / "snapshots"
    if not snaps.exists() or not snaps.is_dir():
        return None
    for sub in sorted(snaps.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if not sub.is_dir():
            continue
        has_cfg = (sub / "config.json").exists()
        has_weights = any(sub.glob("*.safetensors")) or (sub / "model.safetensors.index.json").exists() or any(sub.glob("*.bin"))
        if has_cfg and has_weights:
            return sub
    return None


def _get_cuda_vram_gb() -> Tuple[Optional[float], Optional[float]]:
    """Return (total_vram_gb, free_vram_gb) via nvidia-smi with zero CUDA context allocation."""
    info = probe_nvidia_gpu()
    if not info.get("available"):
        return None, None
    return float(info["vram_total_gb"]), float(info["vram_free_gb"])


def _estimate_model_vram_gb(model_id: str) -> float:
    low = (model_id or "").lower()
    if "27b" in low:
        return 56.0
    if "9b" in low:
        return 19.5
    if "e4b" in low or "4b" in low:
        return 10.5
    if "2b" in low:
        return 5.5
    return 12.0


def _hf_model_snapshot(prefix: str) -> Optional[Tuple[str, Path]]:
    hf_home = Path(os.environ.get("HF_HOME") or (Path.home() / ".cache" / "huggingface"))
    hub_dir = hf_home / "hub"
    if not hub_dir.exists():
        return None
    _, free_vram_gb = _get_cuda_vram_gb()
    matches: List[Tuple[int, int, str, Path]] = []
    for entry in hub_dir.iterdir():
        if not entry.is_dir() or prefix.lower() not in entry.name.lower():
            continue
        snap = _find_hf_snapshot_dir(entry)
        if snap is None:
            continue
        repo_id = entry.name.replace("models--", "").replace("--", "/")
        prio = 0
        if "9b-predict" in repo_id.lower() or "cellgemma-e4b" in repo_id.lower():
            prio = 3
        elif "2b-predict" in repo_id.lower():
            prio = 2
        elif "-predict" in repo_id.lower():
            prio = 1
        fits = 1 if (free_vram_gb is None or free_vram_gb >= _estimate_model_vram_gb(repo_id)) else 0
        matches.append((fits, prio, repo_id, snap))
    if not matches:
        return None
    matches.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return matches[0][2], matches[0][3]


def _hf_model_cached(prefix: str) -> Optional[str]:
    found = _hf_model_snapshot(prefix)
    return found[0] if found else None


def _cancel_idle_unload_timer_locked() -> None:
    global _IDLE_UNLOAD_TIMER
    if _IDLE_UNLOAD_TIMER is not None:
        try:
            _IDLE_UNLOAD_TIMER.cancel()
        except Exception:
            pass
        _IDLE_UNLOAD_TIMER = None


def _unload_loaded_hf_locked() -> Optional[str]:
    global _LOADED_HF_MODEL_ID, _LOADED_HF_TOKENIZER, _LOADED_HF_MODEL
    _cancel_idle_unload_timer_locked()
    prev = _LOADED_HF_MODEL_ID
    if _LOADED_HF_MODEL is None and _LOADED_HF_TOKENIZER is None and _LOADED_HF_MODEL_ID is None:
        return None
    _LOADED_HF_MODEL = None
    _LOADED_HF_TOKENIZER = None
    _LOADED_HF_MODEL_ID = None
    gc.collect()
    try:
        import torch

        if torch.cuda.is_available():
            torch.cuda.synchronize()
            torch.cuda.empty_cache()
    except Exception:
        pass
    return prev


def unload_loaded_hf_model() -> Dict[str, Any]:
    """Immediately release any cached local TxGemma / CellGemma weights from GPU VRAM."""
    with _HF_LOCK:
        prev = _unload_loaded_hf_locked()
    _, free_gb = _get_cuda_vram_gb()
    return {
        "unloaded_model": prev,
        "vram_free_gb": free_gb,
    }


def _schedule_idle_unload_locked() -> None:
    global _IDLE_UNLOAD_TIMER
    _cancel_idle_unload_timer_locked()
    timer = threading.Timer(_IDLE_UNLOAD_SECONDS, unload_loaded_hf_model)
    timer.daemon = True
    timer.start()
    _IDLE_UNLOAD_TIMER = timer


def _load_cached_hf_causal_lm(model_id: str, snapshot_dir: Optional[Path] = None) -> Tuple[Any, Any]:
    """Load one local HF CausalLM strictly on GPU with a free-VRAM guard and idle auto-unload."""
    global _LOADED_HF_MODEL_ID, _LOADED_HF_TOKENIZER, _LOADED_HF_MODEL

    _cancel_idle_unload_timer_locked()
    if _LOADED_HF_MODEL_ID == model_id and _LOADED_HF_MODEL is not None and _LOADED_HF_TOKENIZER is not None:
        return _LOADED_HF_TOKENIZER, _LOADED_HF_MODEL

    _unload_loaded_hf_locked()

    needed_gb = _estimate_model_vram_gb(model_id)
    _, free_gb = _get_cuda_vram_gb()
    if free_gb is not None and free_gb < needed_gb:
        raise RuntimeError(
            f"Insufficient free GPU VRAM for {model_id}: {free_gb:.1f} GB free, needs ~{needed_gb:.1f} GB. "
            "Close/unload other GPU models or use google/txgemma-2b-predict (~5.5 GB) so it never spills to slow CPU RAM."
        )

    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    load_target = str(snapshot_dir) if snapshot_dir is not None else model_id
    tokenizer = AutoTokenizer.from_pretrained(load_target, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(
        load_target,
        local_files_only=True,
        dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        use_kernels=False,
        device_map={"": 0} if torch.cuda.is_available() else None,
    ).eval()
    _LOADED_HF_MODEL_ID = model_id
    _LOADED_HF_TOKENIZER = tokenizer
    _LOADED_HF_MODEL = model
    return tokenizer, model


def get_local_gpu_engines_status() -> Dict[str, Any]:
    torch_ok = importlib.util.find_spec("torch") is not None
    gpu_info = probe_nvidia_gpu()
    cuda_ok = bool(torch_ok and gpu_info.get("available"))
    gpu_name: Optional[str] = str(gpu_info["gpu_name"]) if cuda_ok and gpu_info.get("gpu_name") else None
    vram_gb: Optional[float] = float(gpu_info["vram_total_gb"]) if cuda_ok else None
    vram_free_gb: Optional[float] = float(gpu_info["vram_free_gb"]) if cuda_ok else None
    torch_ver = ""
    if torch_ok:
        try:
            torch_ver = str(importlib.metadata.version("torch"))
        except Exception:
            torch_ver = ""

    admet_ok = importlib.util.find_spec("admet_ai") is not None
    transformers_ok = importlib.util.find_spec("transformers") is not None
    accelerate_ok = importlib.util.find_spec("accelerate") is not None
    boltz_pkg = importlib.util.find_spec("boltz") is not None
    boltz_cli = find_boltz_executable() is not None
    hf_token_present = bool(os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN"))
    boltz_api_present = bool(os.environ.get("BOLTZ_API_KEY"))

    tx_snap = _hf_model_snapshot("txgemma")
    cell_snap = _hf_model_snapshot("cellgemma")
    tx_cached = tx_snap[0] if tx_snap else _hf_model_cached("txgemma")
    cell_cached = cell_snap[0] if cell_snap else _hf_model_cached("cellgemma")
    tx_ready = bool(cuda_ok and transformers_ok and tx_cached)
    cell_ready = bool(cuda_ok and transformers_ok and cell_cached)
    boltz_local_ready = bool(cuda_ok and (boltz_cli or boltz_pkg))

    tx_setup_cmd = (
        "python -c \"from huggingface_hub import snapshot_download; "
        "print(snapshot_download('google/txgemma-2b-predict'))\""
    )
    engines = [
        {
            "id": "admet_ai",
            "name": "ADMET-AI (Chemprop GNN)",
            "category": "ADMET Screening",
            "ready": bool(admet_ok),
            "mode": "Local GPU" if (admet_ok and cuda_ok) else ("Local CPU" if admet_ok else "Missing"),
            "license": "MIT",
            "model_ref": "admet_ai 2.0.1 (TDC 41 endpoints)",
            "reason": "Installed and active inside backend runtime." if admet_ok else "admet_ai package missing.",
            "setup_command": "",
        },
        {
            "id": "txgemma",
            "name": "TxGemma (google/txgemma-2b-predict / 9b)",
            "category": "Consensus ADMET",
            "ready": tx_ready,
            "mode": "Local GPU" if tx_ready else "Weights not installed (Gemini 4 Carbon TDC second-opinion available)",
            "license": "Gemma Terms of Use",
            "model_ref": tx_cached or "google/txgemma-2b-predict (~5.5 GB VRAM; 9b needs ~19.5 GB)",
            "reason": (
                f"Cached {tx_cached} ready on GPU (auto-unloads after 90s idle)."
                if tx_ready
                else " ".join(
                    p
                    for p in (
                        "Missing transformers;" if not transformers_ok else "",
                        "Missing local HF weights (recommend google/txgemma-2b-predict ~5.5 GB; 9b needs ~19.5 GB free VRAM)." if not tx_cached else "",
                    )
                    if p
                )
            ).strip(),
            "setup_command": tx_setup_cmd,
        },
        {
            "id": "cellgemma",
            "name": "CellGemma (Gemma 4 E4B Perturbation)",
            "category": "Cellular Response",
            "ready": cell_ready,
            "mode": "Local GPU" if cell_ready else "Weights / transformers not installed (Gemini 4 Carbon pathway estimate available)",
            "license": "Gemma Terms of Use",
            "model_ref": cell_cached or "google/cellgemma-e4b (Gemma 4 E4B)",
            "reason": (
                f"Cached {cell_cached} ready on GPU."
                if cell_ready
                else "Requires local google/cellgemma-e4b weights & transformers."
            ),
            "setup_command": "pip install transformers accelerate huggingface_hub safetensors sentencepiece; hf download google/cellgemma-e4b",
        },
        {
            "id": "boltz2",
            "name": "Boltz-2 Co-Folding + Affinity",
            "category": "3D Structure Co-Folding",
            "ready": boltz_local_ready or boltz_api_present,
            "mode": "Local GPU CLI" if boltz_local_ready else ("Hosted Boltz API" if boltz_api_present else "YAML/AF3 Export Ready (local boltz CLI not installed)"),
            "license": "MIT (Boltz-2) / CC-BY-NC-SA 4.0 (AF3 Export)",
            "model_ref": "boltz (MIT) / AlphaFold 3 JSON export",
            "reason": (
                "boltz CLI detected on CUDA GPU."
                if boltz_local_ready
                else ("BOLTZ_API_KEY configured." if boltz_api_present else "Install boltz in an isolated uv/venv or upload exported YAML/AF3 JSON + import .cif back.")
            ),
            "setup_command": "uv tool install boltz --with torch",
        },
        {
            "id": "gnina_3d_cnn",
            "name": "Gnina-Style 3D-CNN Pose Rescorer",
            "category": "3D Pose Rescoring",
            "ready": True,
            "mode": "Local GPU (Conv3d)" if cuda_ok else "Local CPU / NumPy-SciPy",
            "license": "Apache 2.0",
            "model_ref": "Gnina3DRescorerNet (20³ 1.0 Å grid)",
            "reason": (
                f"PyTorch Conv3d radial-shell pose rescoring active on {gpu_name or 'CUDA GPU'}."
                if cuda_ok
                else "Running CPU/NumPy-SciPy 3D voxel pose & pKd rescoring."
            ),
            "setup_command": "",
        },
    ]

    try:
        from .md_stability import get_md_engine_status

        md_st = get_md_engine_status()
    except Exception:
        md_st = {"available": False, "active_platform": "Unavailable", "openmm_version": None}

    md_avail = bool(md_st.get("available"))
    md_plat = str(md_st.get("active_platform") or ("CUDA" if cuda_ok else "CPU"))
    md_ver = str(md_st.get("openmm_version") or "8.x")
    engines.append(
        {
            "id": "openmm_md",
            "name": "OpenMM Pose-Stability MD",
            "category": "Molecular Dynamics",
            "ready": md_avail,
            "mode": f"Local {md_plat}" if md_avail else "Unavailable",
            "license": "MIT / LGPL",
            "model_ref": f"OpenMM {md_ver}",
            "reason": (
                f"OpenMM {md_ver} active on {md_plat} platform for pose-stability movies & WT vs. mutant MD."
                if md_avail
                else "OpenMM package not detected in backend runtime."
            ),
            "setup_command": "pip install openmm openmm-cuda-12" if not md_avail else "",
        }
    )

    try:
        from .quantum import find_xtb_executable

        xtb_path = find_xtb_executable()
    except Exception:
        xtb_path = None

    engines.append(
        {
            "id": "xtb_quantum",
            "name": "GFN2-xTB Quantum & 3D ESP",
            "category": "Semi-Empirical QM",
            "ready": True,
            "mode": "Local GFN2-xTB Binary" if xtb_path else "RDKit EHT-QM Fallback",
            "license": "LGPL-3.0 (xtb) / BSD (RDKit)",
            "model_ref": "xtb 6.8.0 (ALPB Water)" if xtb_path else "RDKit rdEHTTools",
            "reason": (
                "Local xtb v6.8.0 binary ready for HOMO/LUMO gap, ALPB water solvation, 3D ESP & Fukui reactivity."
                if xtb_path
                else "xtb binary not installed; using built-in RDKit Extended Hückel QM fallback."
            ),
            "setup_command": "",
        }
    )

    try:
        from .structure_ocr import get_structure_ocr_status

        ocr_st = get_structure_ocr_status()
    except Exception:
        ocr_st = {
            "ready": False,
            "mode": "Unavailable",
            "molscribe_installed": False,
            "checkpoint_cached": False,
            "gemini_vision_available": False,
            "setup_command": "",
            "opsin": {"ready": True, "local_ready": False, "mode": "OPSIN Web API + SQLite Cache", "setup_command": ""},
        }

    engines.append(
        {
            "id": "molscribe_ocr",
            "name": "MolScribe Structure OCR (Image → SMILES)",
            "category": "Structure OCR",
            "ready": bool(ocr_st.get("ready")),
            "mode": str(ocr_st.get("mode") or "Unavailable"),
            "license": "MIT (MolScribe) / Cloud Fallback",
            "model_ref": "yujieq/MolScribe (Swin-Base)",
            "reason": (
                f"Local .molscribe_venv active ({'checkpoint cached' if ocr_st.get('checkpoint_cached') else 'downloads checkpoint on first run'})."
                if ocr_st.get("molscribe_installed")
                else (
                    "Gemini Vision OCR active; install .molscribe_venv for offline RTX GPU image-to-graph."
                    if ocr_st.get("gemini_vision_available")
                    else "Install .molscribe_venv or add GEMINI_API_KEY."
                )
            ),
            "setup_command": str(ocr_st.get("setup_command") or ""),
        }
    )

    engines.append(
        {
            "id": "analytical_spectra",
            "name": "Analytical Spectroscopy & Quantum IR",
            "category": "Spectroscopy & Instrument Data",
            "ready": True,
            "mode": "RDKit + GFN2-xTB --ohess" if xtb_path else "RDKit Analytical + Rule IR",
            "license": "BSD (RDKit/SciPy) / LGPL-3.0 (xtb)",
            "model_ref": "RDKit SMARTS/Symmetry + xtb 6.8 --ohess" if xtb_path else "RDKit + SciPy",
            "reason": (
                "Instant IR, MS isotopes/adducts, ¹H/¹³C NMR symmetry, JCAMP/mzML/MGF/CSV peak integration, and local GFN2-xTB 3D normal-mode IR vibrations ready."
                if xtb_path
                else "Instant IR, MS isotopes/adducts, ¹H/¹³C NMR, and JCAMP/mzML/MGF/CSV peak integration ready (install xtb for 3D Hessian IR animations)."
            ),
            "setup_command": "",
        }
    )

    engines.append(
        {
            "id": "physorg_3d",
            "name": "3D Physical Organic (Orbitals, Torsion & Chirality)",
            "category": "Quantum & Conformations",
            "ready": True,
            "mode": "GFN2-xTB --molden + MMFF94s" if xtb_path else "RDKit MMFF94s + Chirality/UV-Vis",
            "license": "LGPL-3.0 (xtb) / BSD (RDKit)",
            "model_ref": "xtb 6.8 --molden + ETKDGv3/MMFF94s" if xtb_path else "RDKit MMFF94s",
            "reason": (
                "Local GFN2-xTB 3D HOMO/LUMO Gaussian cubes, 0-360° relaxed dihedral PES scans, CIP 3D mirror lab, and UV-Vis color predictor ready."
                if xtb_path
                else "MMFF94s 0-360° torsion scans, CIP 3D mirror lab, and UV-Vis chromophore color ready (install xtb for 3D orbital lobes)."
            ),
            "setup_command": "",
        }
    )

    engines.append(
        {
            "id": "reactions_ifg",
            "name": "Reactions Lab, Ertl IFG & Fukui Matchmaker",
            "category": "Organic Reactivity",
            "ready": True,
            "mode": "RDKit ReactionSMARTS + GFN2-xTB Fukui" if xtb_path else "RDKit ReactionSMARTS + EHT Fukui",
            "license": "BSD (RDKit) / LGPL-3.0 (xtb)",
            "model_ref": "36 ReactionSMARTS + 36 Ertl IFG + xtb",
            "reason": "Two-reactant synthesis simulation, Ertl functional group decomposition, atom economy scoring, and frontier Fukui matchmaker ready.",
            "setup_command": "",
        }
    )

    engines.append(
        {
            "id": "bench_equilibria",
            "name": "Bench Equilibria, Titration & Nonlinear Kinetics",
            "category": "Wet-Lab Equilibria",
            "ready": True,
            "mode": "RDKit + SciPy TRF + ICH Q2(R1)",
            "license": "BSD (RDKit / SciPy)",
            "model_ref": "Henderson-Hasselbalch · 4PL/MM/Arrhenius",
            "reason": "pH 0-14 microspecies titration, LOD/LOQ calibration fitting, 4PL IC50 / Michaelis-Menten / Arrhenius curve fitting, and MW-aware buffer/stock recipes ready.",
            "setup_command": "",
        }
    )

    op_st = ocr_st.get("opsin") or {}
    engines.append(
        {
            "id": "opsin_iupac",
            "name": "OPSIN Systematic IUPAC Parser",
            "category": "IUPAC Name Parsing",
            "ready": bool(op_st.get("ready", True)),
            "mode": str(op_st.get("mode") or "OPSIN Web API + SQLite Cache"),
            "license": "Artistic License 2.0",
            "model_ref": "OPSIN 2.8 (Cambridge)",
            "reason": (
                "Local py2opsin + Java JRE active for offline IUPAC parsing."
                if op_st.get("local_ready")
                else "Using Cambridge OPSIN Web API + SQLite cache; auto-upgrades offline if Java + py2opsin are installed."
            ),
            "setup_command": str(op_st.get("setup_command") or ""),
        }
    )

    try:
        from .epa_ctx import get_ctx_api_key

        ctx_ready = bool(get_ctx_api_key())
    except Exception:
        ctx_ready = False

    engines.append(
        {
            "id": "epa_ctx",
            "name": "EPA CompTox / CTX API",
            "category": "Regulatory & ToxCast",
            "ready": ctx_ready,
            "mode": "API Key Configured (SQLite 30d Cache)" if ctx_ready else "CTX_API_KEY Not Set",
            "license": "US EPA Public Domain API",
            "model_ref": "comptox.epa.gov/ctx-api",
            "reason": (
                "CTX_API_KEY active for ECOTOX DTXSID->SMILES backfill, ToxCast/Tox21 bioactivity, ToxValDB PODs, cancer/genetox, PFAS/FIFRA lists, and OPERA fate properties."
                if ctx_ready
                else "Request a free API key from ccte_api@epa.gov and add CTX_API_KEY=... to /home/david/mollab/.env."
            ),
            "setup_command": 'printf "Enter CTX_API_KEY (typing hidden): " && read -s val && echo && echo "CTX_API_KEY=$val" >> "/home/david/mollab/.env"',
        }
    )

    return {
        "cuda_available": cuda_ok,
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
        "vram_free_gb": vram_free_gb,
        "loaded_hf_model_id": _LOADED_HF_MODEL_ID,
        "torch_version": torch_ver,
        "transformers_installed": transformers_ok,
        "accelerate_installed": accelerate_ok,
        "boltz_installed": boltz_local_ready,
        "hf_token_configured": hf_token_present,
        "boltz_api_configured": boltz_api_present,
        "engines": engines,
    }


def _try_local_txgemma_inference(
    model_id: str,
    canon_smiles: str,
    endpoint_keys: List[str],
    snapshot_dir: Optional[Path] = None,
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[str]]:
    """Run real local TxGemma HuggingFace inference if transformers + cached model weights are present."""
    if importlib.util.find_spec("transformers") is None:
        return None, "transformers package is not installed."
    try:
        import torch

        if not torch.cuda.is_available():
            return None, "CUDA GPU is not available."
        with _HF_LOCK:
            tokenizer, model = _load_cached_hf_causal_lm(model_id, snapshot_dir=snapshot_dir)
            if tokenizer.pad_token is None and tokenizer.eos_token is not None:
                tokenizer.pad_token = tokenizer.eos_token
            tokenizer.padding_side = "left"

            token_a = tokenizer.encode("A", add_special_tokens=False)[-1]
            token_b = tokenizer.encode("B", add_special_tokens=False)[-1]
            prompts: List[str] = []
            for ep_key in endpoint_keys:
                tpl = TXGEMMA_TDC_TEMPLATES[ep_key]
                prompts.append(
                    "Instructions: Answer the following pharmacology question about the compound.\n"
                    f"Context: Drug SMILES: {canon_smiles}\n"
                    f"Question: {tpl['question']}\nAnswer: ("
                )

            inputs = tokenizer(prompts, return_tensors="pt", padding=True).to(model.device)
            with torch.inference_mode():
                logits = model(**inputs, use_cache=False).logits[:, -1, :]
                probs_batch = torch.softmax(logits[:, [token_a, token_b]].float(), dim=1).tolist()

            out: List[Dict[str, Any]] = []
            for idx, ep_key in enumerate(endpoint_keys):
                tpl = TXGEMMA_TDC_TEMPLATES[ep_key]
                p_a, p_b = float(probs_batch[idx][0]), float(probs_batch[idx][1])
                pos_prob = p_a if tpl["positive_choice"] == "A" else p_b
                out.append(
                    {
                        "key": ep_key,
                        "secondary_prob": round(pos_prob, 3),
                        "secondary_label": f"({tpl['positive_choice']}) prob={pos_prob:.2f}" if pos_prob >= 0.5 else f"Negative ({1 - pos_prob:.2f})",
                        "rationale": f"Local {model_id} batched logit softmax (P(A)={p_a:.2f}, P(B)={p_b:.2f}).",
                    }
                )
            _schedule_idle_unload_locked()
        return out, None
    except Exception as exc:
        return None, str(exc)


def _agreement_badge(admet_val: Optional[float], sec_prob: Optional[float]) -> str:
    if admet_val is None or sec_prob is None:
        return "Reference Only"
    diff = abs(float(admet_val) - float(sec_prob))
    same_side = (admet_val >= 0.5) == (sec_prob >= 0.5)
    if same_side and diff <= 0.25:
        return "Agree"
    if not same_side and diff >= 0.30:
        return "Discordant"
    return "Borderline"


def run_txgemma_consensus(
    conn: sqlite3.Connection,
    smiles: str,
    endpoints: Optional[List[str]] = None,
    allow_gemini_second_opinion: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles)
    prof.pop("mol", None)
    canon = prof["canonical_smiles"]
    selected = [e for e in (endpoints or DEFAULT_TX_ENDPOINTS) if e in TXGEMMA_TDC_TEMPLATES][:8]
    if not selected:
        selected = list(DEFAULT_TX_ENDPOINTS)

    st = get_local_gpu_engines_status()
    tx_snap = _hf_model_snapshot("txgemma")
    tx_cached_id = tx_snap[0] if tx_snap else _hf_model_cached("txgemma")
    tx_snap_dir = tx_snap[1] if tx_snap else None
    local_ready = bool(st["cuda_available"] and st["transformers_installed"] and tx_cached_id)

    cache_key = f"txgemma_cons:v2:{int(local_ready)}:{int(allow_gemini_second_opinion)}:{','.join(selected)}:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("comparisons") is not None:
            save_cache(conn, f"txgemma_cons:v2:latest:{canon}", cached)
            return {**cached, "cached": True}

    admet_blk = predict_admet(conn, canon, prof, force=False)
    raw_admet = admet_blk.get("raw") or {}

    tdc_prompts = {
        k: f"Instructions: Evaluate TDC ADMET task.\nDrug SMILES: {canon}\nQuestion: {TXGEMMA_TDC_TEMPLATES[k]['question']}"
        for k in selected
    }

    secondary_by_key: Dict[str, Dict[str, Any]] = {}
    engine_used = "none (local TxGemma weights not installed)"
    is_llm_second_opinion = False
    warnings: List[str] = []

    if local_ready and tx_cached_id:
        local_preds, local_err = _try_local_txgemma_inference(tx_cached_id, canon, selected, snapshot_dir=tx_snap_dir)
        if local_preds:
            engine_used = f"Local GPU ({tx_cached_id})"
            for item in local_preds:
                secondary_by_key[item["key"]] = item
        else:
            warnings.append(f"Local TxGemma load for '{tx_cached_id}' failed: {local_err or 'check HuggingFace cache.'}")

    if not secondary_by_key and allow_gemini_second_opinion:
        core_conn = get_connection()
        try:
            api_key = require_gemini_key(core_conn)
        except ValueError as exc:
            api_key = ""
            warnings.append(str(exc))
        finally:
            core_conn.close()

        if api_key:
            d = prof["descriptors"]
            prompt = (
                "You are performing an independent Therapeutics Data Commons (TDC) ADMET second-opinion review.\n"
                f"Compound SMILES: {canon}\n"
                f"Descriptors: MW={d['mw']}, cLogP={d['clogp']}, LogD7.4={d['logd_74']}, TPSA={d['tpsa']}, "
                f"HBD={d['hbd']}, HBA={d['hba']}, pKa={prof['ionization'].get('dominant_pka')}\n"
                "Evaluate each TDC question independently based on medicinal chemistry structure-property rules:\n"
                + "\n".join(
                    f"- {k}: {TXGEMMA_TDC_TEMPLATES[k]['question']} (Note: return probability in [0.05, 0.95] matching positive class {TXGEMMA_TDC_TEMPLATES[k]['positive_choice']})"
                    for k in selected
                )
                + '\n\nReturn strict JSON: {"predictions": [{"key": "endpoint_key", "positive_prob": 0.25, "call": "Positive|Negative", "rationale": "1 concise sentence citing functional groups"}]}'
            )
            try:
                parsed = call_gemini_json(
                    api_key,
                    prompt,
                    temperature=0.15,
                    timeout=75,
                    model=CARBON_GEMINI_MODEL,
                    thinking_level="MEDIUM",
                )
                for row in parsed.get("predictions") or []:
                    if not isinstance(row, dict):
                        continue
                    k = str(row.get("key") or "").strip()
                    if k not in TXGEMMA_TDC_TEMPLATES:
                        continue
                    try:
                        pr = max(0.01, min(0.99, float(row.get("positive_prob", 0.5))))
                    except (TypeError, ValueError):
                        pr = 0.5
                    secondary_by_key[k] = {
                        "key": k,
                        "secondary_prob": round(pr, 3),
                        "secondary_label": str(row.get("call") or ("Positive" if pr >= 0.5 else "Negative")),
                        "rationale": str(row.get("rationale") or "").strip(),
                    }
                if secondary_by_key:
                    engine_used = f"{CARBON_GEMINI_MODEL} (TDC Second Opinion — local TxGemma not installed)"
                    is_llm_second_opinion = True
            except Exception as exc:
                warnings.append(f"Gemini TDC second opinion failed: {exc}")

    comparisons: List[Dict[str, Any]] = []
    agree_count = 0
    compared_count = 0
    for k in selected:
        tpl = TXGEMMA_TDC_TEMPLATES[k]
        admet_val = round(float(raw_admet[k]), 3) if k in raw_admet else None
        sec = secondary_by_key.get(k) or {}
        sec_prob = sec.get("secondary_prob")
        agree = _agreement_badge(admet_val, sec_prob)
        if sec_prob is not None and admet_val is not None:
            compared_count += 1
            if agree == "Agree":
                agree_count += 1
        comparisons.append(
            {
                "key": k,
                "label": tpl["label"],
                "admet_ai_prob": admet_val,
                "secondary_prob": sec_prob,
                "secondary_label": sec.get("secondary_label") or "Not evaluated",
                "agreement": agree,
                "tdc_prompt": tdc_prompts[k],
                "rationale": sec.get("rationale") or "Install local google/txgemma-2b-predict or enable Gemini 4 Carbon TDC Second Opinion.",
            }
        )

    agreement_pct = round((agree_count / compared_count) * 100.0, 1) if compared_count > 0 else None
    result = {
        "canonical_smiles": canon,
        "local_txgemma_ready": local_ready,
        "engine_used": engine_used,
        "is_llm_second_opinion": is_llm_second_opinion,
        "agreement_pct": agreement_pct,
        "setup_command": "python -c \"from huggingface_hub import snapshot_download; print(snapshot_download('google/txgemma-2b-predict'))\"",
        "warnings": warnings,
        "comparisons": comparisons,
        "cached": False,
    }
    if secondary_by_key:
        save_cache(conn, cache_key, result)
        save_cache(conn, f"txgemma_cons:v2:latest:{canon}", result)
    return result


def _get_cellgemma_context(snapshot_dir: Path, dataset: str) -> Dict[str, Any]:
    key = f"{snapshot_dir}:{dataset}"
    if key in _CELLGEMMA_CTX_CACHE:
        return _CELLGEMMA_CTX_CACHE[key]

    import numpy as np

    controls_path = snapshot_dir / "controls_sample.json"
    mean_path = snapshot_dir / "decoders" / dataset / "mean_delta_global.json"
    if not controls_path.exists() or not mean_path.exists():
        raise FileNotFoundError(f"Missing CellGemma controls or decoder metadata for dataset '{dataset}'.")

    with controls_path.open(encoding="utf-8") as fh:
        all_controls = json.load(fh)
    if dataset not in all_controls:
        dataset = "tahoe" if "tahoe" in all_controls else next(iter(all_controls.keys()))
        mean_path = snapshot_dir / "decoders" / dataset / "mean_delta_global.json"

    with mean_path.open(encoding="utf-8") as fh:
        mean_deltas = {str(k).upper(): float(v) for k, v in json.load(fh).items()}

    ds_ctrl = all_controls[dataset]
    genes = [str(g).upper() for g in ds_ctrl["genes"]]
    cell = ds_ctrl["cells"][0]
    ctrl_expr = np.array(cell["expression"], dtype=np.float32)
    mean_vec = np.array([mean_deltas.get(g, 0.0) for g in genes], dtype=np.float32)
    baseline = np.maximum(0.0, ctrl_expr + mean_vec)

    def _top_genes(vec: np.ndarray, k: int = 1000) -> str:
        ranked = [genes[i] for i in np.argsort(vec)[::-1] if vec[i] > 0]
        return " ".join(ranked[:k])

    source_sentence = str(cell.get("prompt_sentence") or _top_genes(ctrl_expr)).strip()
    baseline_sentence = _top_genes(baseline)
    ctx = {
        "dataset": dataset,
        "gene_set": set(genes),
        "source_sentence": source_sentence,
        "baseline_sentence": baseline_sentence,
    }
    while len(_CELLGEMMA_CTX_CACHE) >= _CELLGEMMA_CTX_CACHE_MAX:
        _CELLGEMMA_CTX_CACHE.pop(next(iter(_CELLGEMMA_CTX_CACHE)), None)
    _CELLGEMMA_CTX_CACHE[key] = ctx
    return ctx


def _try_local_cellgemma_inference(
    model_id: str,
    snapshot_dir: Optional[Path],
    canon_smiles: str,
    compound_name: str,
    cell_line: str,
    dose_um: float,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Run local Google DeepMind CellGemma (Gemma 4 E4B) perturbation prediction on local GPU."""
    if importlib.util.find_spec("transformers") is None or snapshot_dir is None:
        return None, "transformers or local CellGemma snapshot missing."
    try:
        import torch

        if not torch.cuda.is_available():
            return None, "CUDA GPU is not available."

        dataset = "sciplex" if cell_line in ("A549", "MCF7") else "tahoe"
        ctx = _get_cellgemma_context(snapshot_dir, dataset)

        perturbation_text = (
            f"Drug name: {compound_name or 'Candidate Compound'}\n"
            f"Drug SMILES: {canon_smiles}\n"
            f"Concentration: {dose_um} uM"
        )
        raw_prompt = (
            f"{_CELLGEMMA_PREAMBLE}\n\n"
            f"{perturbation_text}\n\n"
            f"Source: {ctx['source_sentence']}\n\n"
            f"Mean Global prediction: {ctx['baseline_sentence']}\n"
            "Target: "
        )
        wrapped_prompt = f"<bos><|turn>user\n{raw_prompt}<turn|>\n<|turn>model\n"

        with _HF_LOCK:
            tokenizer, model = _load_cached_hf_causal_lm(model_id, snapshot_dir=snapshot_dir)
            inputs = tokenizer(
                wrapped_prompt,
                return_tensors="pt",
                add_special_tokens=False,
            ).to(model.device)

            eos_ids = []
            if tokenizer.eos_token_id is not None:
                eos_ids.append(tokenizer.eos_token_id)
            eot_id = tokenizer.convert_tokens_to_ids("<turn|>")
            if isinstance(eot_id, int) and eot_id >= 0 and eot_id not in eos_ids:
                eos_ids.append(eot_id)

            with torch.no_grad():
                outputs = model.generate(
                    **inputs,
                    max_new_tokens=512,
                    do_sample=True,
                    temperature=0.7,
                    top_k=64,
                    top_p=0.95,
                    pad_token_id=tokenizer.pad_token_id,
                    eos_token_id=eos_ids or None,
                )
            gen_text = tokenizer.decode(
                outputs[0, inputs["input_ids"].shape[1] :],
                skip_special_tokens=True,
            ).strip()
            _schedule_idle_unload_locked()

        gene_set = ctx["gene_set"]
        up_genes: List[str] = []
        down_genes: List[str] = []
        seen_up: set[str] = set()
        seen_down: set[str] = set()
        for tok in gen_text.split():
            if tok.startswith("+") and len(tok) > 1:
                g = tok[1:].upper()
                if g in gene_set and g not in seen_up:
                    seen_up.add(g)
                    up_genes.append(g)
            elif tok.startswith("-") and len(tok) > 1:
                g = tok[1:].upper()
                if g in gene_set and g not in seen_down:
                    seen_down.add(g)
                    down_genes.append(g)

        up_set = set(up_genes)
        down_set = set(down_genes)
        pathways: List[Dict[str, Any]] = []
        total_stress_hits = 0
        for pname, markers in _CELLGEMMA_PATHWAY_PANELS:
            up_hits = sorted(up_set & markers)
            dn_hits = sorted(down_set & markers)
            raw_score = (len(up_hits) - len(dn_hits)) / max(2.0, min(4.0, len(markers) * 0.25))
            score = round(max(-1.0, min(1.0, raw_score)), 2)
            direction = "Activated" if score >= 0.15 else ("Suppressed" if score <= -0.15 else "Neutral")
            total_stress_hits += len(up_hits)
            hits_desc = (
                (f"Up: {', '.join(up_hits[:4])}" if up_hits else "")
                + ("; " if up_hits and dn_hits else "")
                + (f"Down: {', '.join(dn_hits[:4])}" if dn_hits else "")
            ) or "No hallmark markers in top residual DEGs."
            pathways.append(
                {
                    "pathway": pname,
                    "direction": direction,
                    "score": score,
                    "mechanism": hits_desc,
                }
            )

        cyto_risk = "Elevated" if total_stress_hits >= 5 else ("Moderate" if total_stress_hits >= 2 else "Low")
        summary = (
            f"Local {model_id} ({ctx['dataset']} decoder baseline) predicted {len(up_genes)} upregulated "
            f"and {len(down_genes)} downregulated residual differentially expressed genes at {dose_um} uM."
        )
        return {
            "engine_used": f"Local GPU ({model_id} · {ctx['dataset']})",
            "cytotoxicity_risk": cyto_risk,
            "summary": summary,
            "upregulated_genes": up_genes[:10],
            "downregulated_genes": down_genes[:10],
            "pathways": pathways,
        }, None
    except Exception as exc:
        return None, str(exc)


def run_cellgemma_perturbation(
    conn: sqlite3.Connection,
    smiles: str,
    cell_line: str = "HepG2",
    dose_um: float = 10.0,
    allow_gemini_estimate: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles)
    prof.pop("mol", None)
    canon = prof["canonical_smiles"]
    clean_cell = cell_line.strip() if cell_line.strip() in CELL_LINES else "HepG2"
    clean_dose = round(max(0.01, min(1000.0, float(dose_um))), 2)

    st = get_local_gpu_engines_status()
    cell_snap = _hf_model_snapshot("cellgemma")
    cell_cached_id = cell_snap[0] if cell_snap else _hf_model_cached("cellgemma")
    cell_snap_dir = cell_snap[1] if cell_snap else None
    local_ready = bool(st["cuda_available"] and st["transformers_installed"] and cell_cached_id)

    cache_key = f"cellgemma:v2:{int(local_ready)}:{int(allow_gemini_estimate)}:{clean_cell}:{clean_dose}:{canon}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("pathways") is not None:
            save_cache(conn, f"cellgemma:v2:latest:{canon}", cached)
            return {**cached, "cached": True}

    admet_blk = predict_admet(conn, canon, prof, force=False)
    raw = admet_blk.get("raw") or {}
    d = prof["descriptors"]

    pathways: List[Dict[str, Any]] = []
    up_genes: List[str] = []
    down_genes: List[str] = []
    cytotoxicity_risk = "Not evaluated"
    summary = (
        "Local CellGemma (Gemma 4 E4B) weights are not installed in this environment. "
        "Enable the Gemini 4 Carbon Mechanistic Perturbation Estimate toggle or install local CellGemma weights."
    )
    engine_used = "none (local CellGemma weights not installed)"
    is_llm_estimate = False
    warnings: List[str] = []

    if local_ready and cell_cached_id:
        local_res, local_err = _try_local_cellgemma_inference(
            model_id=cell_cached_id,
            snapshot_dir=cell_snap_dir,
            canon_smiles=canon,
            compound_name=prof.get("name") or "",
            cell_line=clean_cell,
            dose_um=clean_dose,
        )
        if local_res is not None:
            result = {
                "canonical_smiles": canon,
                "cell_line": clean_cell,
                "dose_um": clean_dose,
                "local_cellgemma_ready": True,
                "engine_used": local_res["engine_used"],
                "is_llm_estimate": False,
                "cytotoxicity_risk": local_res["cytotoxicity_risk"],
                "summary": local_res["summary"],
                "upregulated_genes": local_res["upregulated_genes"],
                "downregulated_genes": local_res["downregulated_genes"],
                "pathways": local_res["pathways"],
                "setup_command": "pip install transformers accelerate huggingface_hub safetensors sentencepiece; hf download google/cellgemma-e4b",
                "warnings": warnings,
                "cached": False,
            }
            save_cache(conn, cache_key, result)
            save_cache(conn, f"cellgemma:v2:latest:{canon}", result)
            return result
        if local_err:
            warnings.append(f"Local CellGemma inference skipped ({local_err}).")

    if allow_gemini_estimate:
        core_conn = get_connection()
        try:
            api_key = require_gemini_key(core_conn)
        except ValueError as exc:
            api_key = ""
            warnings.append(str(exc))
        finally:
            core_conn.close()

        if api_key:
            tox21_ctx = ", ".join(
                f"{k}={raw[k]}"
                for k in ("SR-ARE", "SR-ATAD5", "SR-HSE", "SR-MMP", "SR-p53", "NR-AhR", "DILI", "hERG")
                if k in raw
            )
            prompt = (
                "You are a cellular systems toxicologist and transcriptomics specialist.\n"
                f"Predict the expected cellular perturbation response for small molecule SMILES={canon} "
                f"in human {clean_cell} cells treated at {clean_dose} uM for 24h.\n"
                f"Physicochemical & ADMET-AI/Tox21 context: MW={d['mw']}, cLogP={d['clogp']}, TPSA={d['tpsa']}; "
                f"Tox21 signals: {tox21_ctx or 'baseline'}.\n"
                "Ground your hypothesis strictly in known Tox21 stress pathways and structural toxicology.\n"
                "Return strict JSON:\n"
                "{\n"
                '  "summary": "2-sentence mechanistic transcriptomic perturbation overview",\n'
                '  "cytotoxicity_risk": "Low | Moderate | Elevated",\n'
                '  "upregulated_genes": ["4-6 plausible marker genes e.g. HMOX1, NQO1, CYP1A1, DDIT3"],\n'
                '  "downregulated_genes": ["3-5 plausible marker genes"],\n'
                '  "pathways": [\n'
                '    {"pathway": "Oxidative Stress (Nrf2 / ARE)", "direction": "Activated | Suppressed | Neutral", "score": 0.45, "mechanism": "1 short phrase"},\n'
                '    {"pathway": "Mitochondrial Membrane Potential", "direction": "...", "score": 0.2, "mechanism": "..."},\n'
                '    {"pathway": "ER Stress / Unfolded Protein Response", "direction": "...", "score": 0.2, "mechanism": "..."},\n'
                '    {"pathway": "DNA Damage / p53 Response", "direction": "...", "score": 0.1, "mechanism": "..."},\n'
                '    {"pathway": "CYP / Xenobiotic AhR Response", "direction": "...", "score": 0.3, "mechanism": "..."}\n'
                "  ]\n"
                "}"
            )
            try:
                parsed = call_gemini_json(
                    api_key,
                    prompt,
                    temperature=0.2,
                    timeout=75,
                    model=CARBON_GEMINI_MODEL,
                    thinking_level="MEDIUM",
                )
                summary = str(parsed.get("summary") or summary).strip()
                cytotoxicity_risk = str(parsed.get("cytotoxicity_risk") or "Moderate").strip()
                up_genes = _str_list(parsed.get("upregulated_genes"), 6)
                down_genes = _str_list(parsed.get("downregulated_genes"), 6)
                for pitem in (parsed.get("pathways") or [])[:6]:
                    if not isinstance(pitem, dict):
                        continue
                    try:
                        sc = max(-1.0, min(1.0, float(pitem.get("score", 0.0))))
                    except (TypeError, ValueError):
                        sc = 0.0
                    pathways.append(
                        {
                            "pathway": str(pitem.get("pathway") or "Pathway").strip(),
                            "direction": str(pitem.get("direction") or "Neutral").strip(),
                            "score": round(sc, 2),
                            "mechanism": str(pitem.get("mechanism") or "").strip(),
                        }
                    )
                engine_used = f"{CARBON_GEMINI_MODEL} (Mechanistic Estimate — local CellGemma weights not installed)"
                is_llm_estimate = True
            except Exception as exc:
                warnings.append(f"Gemini cellular perturbation estimate failed: {exc}")

    result = {
        "canonical_smiles": canon,
        "cell_line": clean_cell,
        "dose_um": clean_dose,
        "local_cellgemma_ready": local_ready,
        "engine_used": engine_used,
        "is_llm_estimate": is_llm_estimate,
        "cytotoxicity_risk": cytotoxicity_risk,
        "summary": summary,
        "upregulated_genes": up_genes,
        "downregulated_genes": down_genes,
        "pathways": pathways,
        "setup_command": "pip install transformers accelerate huggingface_hub safetensors sentencepiece; hf download google/cellgemma-e4b",
        "warnings": warnings,
        "cached": False,
    }
    if is_llm_estimate:
        save_cache(conn, cache_key, result)
        save_cache(conn, f"cellgemma:v2:latest:{canon}", result)
    return result
