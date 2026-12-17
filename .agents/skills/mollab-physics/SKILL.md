---
name: mollab-physics
description: Engineering invariants and numerical stability rules for MolLab's OpenMM CUDA MD (md_stability.py), GFN2-xTB / RDKit EHT quantum ESP (quantum.py), and Gnina-style PyTorch 3D-CNN rescorer (cnn_rescorer.py). Use when editing, debugging, or testing those 3D/physics backends.
---

# MolLab 3D & Physics Engine Invariants

## OpenMM CUDA Pose Stability (`md_stability.py`)
- Call `inter_force.addExclusion(...)` for bonded non-bonded exclusions to avoid artificial steric blowups.
- Use the singularity-free `CustomAngleForce` for linear `sp` centers (`>= 165°`) and skip collinear torsions.
- Run integration at `1.0 fs` with an automatic `0.5 fs` fallback retry on instability.
- Separate the `6 ps` thermal warm-up when reporting `settle_shift_a` vs. `thermal_fluctuation_a`.

## GFN2-xTB & RDKit EHT (`quantum.py`)
- Capture `xtb.exe` stdout/stderr safely as UTF-8 (`encoding="utf-8", errors="replace"` or raw bytes decode) — Windows `cp1252` fails `_readerthread`.
- Sanitize backslashes inside `"program call"` fields before parsing xTB JSON output.
- Symmetrize overlap/Hamiltonian matrices via `np.triu` before solving `scipy.linalg.eigh(H, S)` in RDKit EHT fallback.

## Gnina-Style 3D-CNN Rescorer (`cnn_rescorer.py`)
- Use `int32` voxel offset tensors for CUDA grid indexing.
- Apply `ReLU(clash - threshold)` steric gating prior to spatial pooling.
- Keep the NumPy/SciPy CPU fallback mathematically aligned with the PyTorch CUDA path.
- Monkeypatch `fetch_pdb_text` in unit tests so test runs remain strictly offline.
