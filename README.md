# MolLab — Molecule Learning Center (Non-Commercial Educational Sandbox)

> **Personal Open-Source Educational Project (Apache 2.0):** MolLab is a self-hosted **Molecule Learning Center** for exploring computational chemistry, crop-protection Mode-of-Action (MoA) discovery, ADMET, PBPK, and regulatory toxicology concepts. It is **not a commercial application**, and its *in silico* estimates are strictly for learning and hypothesis generation — never for clinical, medical, or regulatory decisions.

MolLab is built with **FastAPI + RDKit + scikit-learn** and **React + TypeScript + Vite**. It runs on CPU out of the box and optionally accelerates on a local CUDA GPU for **ADMET-AI**, **PyTorch Vina Docking**, **Boltz-2** co-folding, and local HuggingFace/LLM workflows (**llama-server / Ollama** or **Gemini API**).

---

## Interface Overview

![MolLab Home Launchpad and Molecule Learning Center Wrapper](docs/screenshots/home_launchpad.png)

| Compound Profiler & 6-Tab Safety Workspace | Full-Width Hit Discovery (Table & Cards) |
| :---: | :---: |
| ![Profiler 6-Tab Safety Workspace](docs/screenshots/profiler_tabs.png) | ![Hit Discovery Card Grid](docs/screenshots/hit_discovery_cards.png) |

| Patents & Doc2Mol SAR Extractor | Deep-Dive Case Study (`2,4-D`) |
| :---: | :---: |
| ![Patents and Doc2Mol Series Explorer](docs/screenshots/doc2mol_series.png) | **[docs/walkthrough-24d.md](docs/walkthrough-24d.md)** · **[docs/presentation.html](docs/presentation.html)** |

---

## Key Learning & Exploration Modules

- **Home Launchpad & DISCOVER-First Sidebar (`Home`)**
  - Grouped workflow navigation (**DISCOVER → PROFILE → OPTIMIZE → WORKSPACE**), collapsible icon rail, quick SMILES/name/CID launcher, recent campaigns/extractions, and live hardware & dataset readiness strip.
- **Wide-Net Hit Discovery (`Hit Discovery`)**
  - **HRAC / FRAC / IRAC MoA Engine:** 38-class Machine Learning + 3D USRCAT / 2D Gobbi pharmacophore MoA predictions across 127 resistance groups with **Out-of-Distribution (OOD) Novel-MoA Scoring** (`0–100`).
  - **Conformal QSAR & MMP Cliffs:** Train local Ridge + RandomForest pChEMBL regressors from Doc2Mol extractions or CSV rows with split-conformal **90% prediction intervals**, Tanimoto **Applicability Domain** badges, and 1-cut **Matched Molecular Pair (MMP)** activity-cliff mining.
  - **Hard Regulatory Gates:** Screen BRICS scaffold hops and public/custom libraries against CLP `PMT/vPvM`, `-CF3`/triazole TFA precursors, EFSA/EU non-approvable flags, ApisTox, and EPA ECOTOX in **Table** or **Card Grid** view.
- **Patents & Doc2Mol (`Patents & Doc2Mol`)**
  - Extract compounds and bioassay tables from PDFs, patent IDs, URLs, or text snippets with RDKit validation, Markush `[*:1]` core attachment, LLE/cliff SAR analytics, and inline row repair in **Table** or **Card Grid** view.
- **Compound Profiler & 6-Tab Regulatory Suite (`Profiler & Safety`)**
  - **Top Hazard Triage Strip & 6 Balanced Tabs:** *Hazards & Ecotox*, *Fate & Regulatory*, *Metabolism & Degradates*, *ADMET & Permeation*, *Read-Across & GPU*, and *AI Copilot*.
  - **Environmental Fate & Tier-1 Simulator:** Soil/water `DT50`, Gustafson `GUS` leaching index, interactive application-rate/soil-pH/buffer-zone Tier-1 Risk Quotients (`RQ`), EU/US/Brazil regulatory scorecard, and degradate trap trees.
  - **MoA & Cross-Species Selectivity:** ChEMBL pest/plant vs. mammalian/pollinator median IC50 selectivity panels alongside 44-endpoint ADMET-AI, atom attribution maps, 3D ETKDGv3 conformers, and local TxGemma/CellGemma hooks.
- **3D Docking, Resistance Scan & Boltz-2 Co-Folding (`Docking & Co-Fold`)**
  - 19 crop-protection (`HRAC`, `FRAC`, `IRAC`) and human off-target crystal pockets (`6J63`, `1YHY`, `1SEZ`, `1G6S`, `2P1N`, `1UYR`, `2FBW`, `1SQB`, `4WMZ`, `3C79`, `1QON`, plus human targets).
  - **Target-Site Resistance (TSR) Scan:** Side-by-side Wild-Type vs. point-mutant (`ΔΔG`, fold loss, resilience score) docking plus **Boltz-2 Target vs. Off-Target homolog co-folding** prep & execution.
- **PBPK, Lead Lab, Analog Matrix & Discovery Agent**
  - Rodgers & Rowland / ODE whole-body PBPK simulator, evolutionary regulatory-safe Lead Optimizer & Retrosynthesis planner, Pareto + MMP Analog Matrix, SQLite Library manager, and autonomous tool-calling Discovery Agent (with **Learning Mode**).
- **Offline Portable Pack & Executive Dossier**
  - Export a self-contained single-file offline HTML workbench (`exports/mollab-portable.html` with live client-side PBPK & `3Dmol.js`) and printable HTML/PDF compound dossiers (`.\build-shareables.ps1`).

---

## Quick Start

### Prerequisites
- **Python 3.11 – 3.13**
- **Node.js 20+** and `npm`

### 1. Windows (PowerShell)

```powershell
# 1. Create Python virtual environment & install core dependencies
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Build the frontend production bundle
cd ..\frontend
npm ci
npm run build

# 3. Launch MolLab (serves API & UI on http://127.0.0.1:8090)
cd ..
.\start.ps1
```

Server helpers on Windows: `.\manage.ps1 -Action status`, `.\manage.ps1 -Action restart -Port 8090`, `.\manage.ps1 -Action logs -Follow`, `.\manage.ps1 -Action stop`.

### 2. macOS / Linux

```bash
chmod +x start.sh
./start.sh
```

`start.sh` sets up `backend/.venv`, builds `frontend/dist`, and launches Uvicorn on port `8090` (`MOLLAB_PORT` overrides the port).

### 3. Optional AI Backends & GPU Acceleration

MolLab’s cheminformatics, QSAR, MoA classifier, PBPK, and ecotox panels run completely offline without an LLM key. For **Doc2Mol**, **Lead Lab**, **Retrosynthesis**, **AI Copilot**, and **Discovery Agent**, choose either:

- **Local OpenAI-Compatible LLM (Offline, No API Key Required):** Run `llama-server` (`llama.cpp`) or Ollama locally, then open **Settings** → switch **LLM Provider** to *Local OpenAI-compatible* and point to your local `/v1` endpoint (e.g. `http://127.0.0.1:8080/v1`).
- **Google Gemini API:** Copy `.env.example` to `.env` and set `GEMINI_API_KEY=...`, or enter your key in the **Settings** UI (saved locally in `backend/mollab_settings.db`).
- **Optional Local GPU Engines (`ADMET-AI`, `PyTorch Docking`, `Boltz-2`, `TxGemma`):**
  ```bash
  pip install torch --index-url https://download.pytorch.org/whl/cu128
  pip install -r backend/requirements-gpu.txt
  ```

---

## Syncing Open Reference Datasets

All reference datasets are stored locally in `backend/mollab.db` (gitignored). Sync via **Settings → Crop-Protection Hazard Datasets** or CLI:

```bash
cd backend
python scripts/sync_all_datasets.py
```

Helpful flags: `--skip-ecotox`, `--skip-moa`, `--no-pubchem`.

---

## Verification & Builds

```bash
# Backend pytest suite
cd backend
pytest tests/test_mollab.py -v

# Frontend typecheck, standard build, and offline demo Portable Pack build
cd ../frontend
npx tsc --noEmit
npm run build
MOLLAB_PORTABLE_DEMO=1 npm run build:portable
```

---

## Data Sources & Disclaimer

- **US EPA ECOTOX Knowledgebase** & **CompTox / GenRA** (`DTXSID` links)
- **EFSA OpenFoodTox (2023)** via Zenodo (`10.5281/zenodo.8120114`)
- **ApisTox Honeybee Toxicity Dataset** (`github.com/j-adamczyk/ApisTox_dataset`)
- **HRAC**, **FRAC**, and **IRAC** Mode of Action classifications
- **PubChem** (PUG-REST / PUG-View GHS) & **ChEMBL**

> **Educational & Exploratory Disclaimer:** MolLab is a personal, non-commercial learning environment. Predicted ADMET scores, environmental fate metrics, MoA classifications, PBPK curves, docking scores, and AI outputs are educational estimates only and must not be used for clinical, commercial, or regulatory decision-making.

---

## License

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE).
