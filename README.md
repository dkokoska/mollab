# MolLab — In Silico Molecule Discovery, Crop Protection Hazard & ADMET Workbench

MolLab is a self-hosted computational chemistry, crop-protection active discovery, and ADMET/ecotoxicology workbench built with **FastAPI + RDKit + scikit-learn** and **React + TypeScript + Vite**.

It runs cleanly on CPU out of the box and optionally scales to NVIDIA GPUs for **ADMET-AI**, **TxGemma / CellGemma**, and **Boltz-2** co-folding prep/execution.

---

## Visual Walkthrough (`2,4-D` Case Study)

See the full 8-screen walkthrough in **[docs/walkthrough-24d.md](docs/walkthrough-24d.md)** or open **[docs/presentation.html](docs/presentation.html)** for the interactive 12-slide presentation deck.

![MolLab Profiler Hero and Hazard Triage Strip](docs/screenshots/shot1_profiler_hero.png)

| Multi-Agency Ecotox, EFSA & HRAC/FRAC/IRAC MoA | Wide-Net Hit Discovery (Clean Gate & Murcko Cores) |
| :---: | :---: |
| ![Hazards and Ecotox Tab](docs/screenshots/shot2_hazards_ecotox.png) | ![Hit Discovery Funnel](docs/screenshots/shot5_hit_discovery.png) |

---

## Core Capabilities

- **Compound Profiler & Hazard Triage (`Profiler`)**
  - Top **Hazard & Regulatory Triage Strip** with one-click jump pills (`Alerts`, `EU Watchlist / 1107/2009 Cut-Offs`, `Bee ApisTox`, `EPA Aquatic mg/L`, `Endocrine Tox21`, `Mammalian Safety`, `PubChem GHS`, `HRAC/FRAC/IRAC MoA`) + direct **EPA CompTox (`DTXSID`)** & **EPA GenRA** deep-links.
  - 2D depiction, atom-level property/toxicity attribution maps (`LogP`, `TPSA`, `Alerts`, `GPU Occlusion`), interactive 2D Sketcher, ETKDGv3 3D conformer viewer, BOILED-Egg & pH-LogD explorer.
  - Phase I CYP/esterase metabolic soft-spot & metabolite alert screening.
- **Wide-Net Hit Discovery Funnel (`Hit Discovery`)**
  - **HRAC (2026) / FRAC (2026) / IRAC** Mode-of-Action target selector (~812 actives across 127 groups) with target-site resistance (TSR) notes, ChEMBL target hints, and BRICS scaffold hopping.
  - Multi-reference **3D USRCAT** shape scoring, optional **3D-match / 2D scaffold-hop boost**, Bemis-Murcko **Scaffold Diversity clustering & caps**, and Tier-2 **clean-active gating** against ApisTox, EFSA/EU Watchlist, and US EPA ECOTOX.
  - Local Ridge + RandomForest **pChEMBL QSAR trainer** directly from Doc2Mol extractions or CSV/SMILES bioassay rows.
- **Doc2Mol Literature & Patent Extractor (`Doc2Mol`)**
  - Multimodal extraction of chemical series and assay tables from PDFs, images, PubMed/PMC papers, or snippets with RDKit validation and unparsed entry repair.
- **Analog Matrix & Pareto Compare (`Compare`)**
  - Side-by-side series comparison with Matched Molecular Pair (MMP) analysis, Pareto multi-objective scatter plot, and full ecotox/regulatory CSV/3D-SDF exports.
- **PBPK, 3D Docking, Lead Lab & MedChem Agent**
  - Multi-route/multi-dose 1-compartment PBPK & series overlay, AutoDock/Vina & Boltz-2/AF3 co-folding workspace, Lead Optimization & Retrosynthesis planners, and Gemini-powered MedChem chat agent.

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

# 3. Launch MolLab (serves both API & UI on http://127.0.0.1:8090)
cd ..
.\start.ps1
```

Server management helpers on Windows:
- `.\manage.ps1 -Action status`
- `.\manage.ps1 -Action restart -Port 8090`
- `.\manage.ps1 -Action logs -Follow`
- `.\manage.ps1 -Action stop`

### 2. macOS / Linux

```bash
chmod +x start.sh
./start.sh
```

`start.sh` automatically creates `backend/.venv`, installs `backend/requirements.txt`, builds `frontend/dist`, and launches Uvicorn on port `8090` (`MOLLAB_PORT` overrides the port).

### 3. Optional GPU & Gemini AI Setup

- **GPU Deep Learning (`ADMET-AI`, `TxGemma`, `CellGemma`):**
  ```bash
  pip install torch --index-url https://download.pytorch.org/whl/cu128
  pip install -r backend/requirements-gpu.txt
  ```
- **Gemini AI features (`Doc2Mol`, `Copilot`, `Retrosynthesis`, `Agent`):**
  Copy `.env.example` to `.env` and set `GEMINI_API_KEY=...`, **or** paste your key in the in-app **Settings** page (saved locally in `backend/mollab_settings.db`).

---

## Syncing Open Ecotoxicology & MoA Databases

All open reference datasets live locally inside `backend/mollab.db` (ignored by git). You can sync them either in **Settings -> Crop-Protection Hazard Datasets** in the UI or via CLI:

```bash
cd backend
python scripts/sync_all_datasets.py
```

Useful flags:
- `--skip-ecotox` — skip the ~137 MB US EPA ECOTOX bulk download
- `--skip-moa` — skip HRAC/FRAC/IRAC MoA ingestion
- `--no-pubchem` — link MoA structures only from already-synced local tables

---

## Running Tests

```bash
cd backend
pytest tests/test_mollab.py -v
```

Frontend typecheck + build check:

```bash
cd frontend
npm run build
```

### Generate Shareable Portable HTML & Executive Dossier PDF

Generates `exports/mollab-portable.html` (self-contained offline interactive workbench with live Rodgers & Rowland PBPK and `3Dmol.js`), `exports/mollab-dossier.html`, and `exports/mollab-dossier.pdf`:

```powershell
.\build-shareables.ps1
```

---

## Data Sources & Attributions

MolLab integrates and links to the following public scientific & regulatory resources:
- **US EPA ECOTOX Knowledgebase** (`gaftp.epa.gov/ecotox/`) & **CompTox / GenRA** (`DTXSID` cross-links)
- **EFSA OpenFoodTox (2023)** via Zenodo (`10.5281/zenodo.8120114`)
- **ApisTox Honeybee Toxicity Dataset** (`github.com/j-adamczyk/ApisTox_dataset`)
- **HRAC Global**, **FRAC**, and **IRAC** Mode of Action classifications
- **PubChem** (PUG-REST / PUG-View GHS & compound resolution) & **ChEMBL**

> **Research Disclaimer:** Computational ADMET predictions, ecotoxicology read-across scores, MoA assignments, and AI-assisted suggestions in MolLab are intended strictly for early-stage research screening and hypothesis generation. Verify critical safety, regulatory, and toxicological decisions experimentally against authoritative dossier data.

---

## License

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE).
