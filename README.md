# MolLab — Molecule Learning Center

[![CI](https://github.com/dkokoska/mollab/actions/workflows/ci.yml/badge.svg)](https://github.com/dkokoska/mollab/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](backend/requirements.txt)
[![React 18 + Vite](https://img.shields.io/badge/React-18-61DAFB.svg)](frontend/package.json)

> **Personal Open-Source Educational Project (Apache 2.0):** MolLab (`v2.4.0`) is a self-hosted **Molecule Learning Center** for exploring computational chemistry, crop-protection Mode-of-Action (MoA) discovery, ADMET, PBPK / plant biokinetics, and regulatory toxicology concepts. It is **not a commercial application**, and its *in silico* predictions are strictly for learning and exploratory hypothesis generation — never for clinical, medical, or regulatory decisions.

**MolLab (`v2.4.0`)** runs local-first on **FastAPI + RDKit + scikit-learn** and **React + TypeScript + Vite**. Core cheminformatics, 5-lens molecular profiling, **IUCLID 6 (`.i6z`)** XML dossier ingestion, **OECD QSAR Toolbox 4.9** integration, Murcko scaffold-CV **QSAR Studio**, PBPK & foliar **Plant Biokinetics**, **3D Vina Docking**, and custom **SMARTS** screening work offline out of the box — with optional local GPU acceleration (**ADMET-AI**, **PyTorch Docking**, **Boltz-2** co-folding, **TxGemma / CellGemma**) and local (**llama-server / Ollama**) or cloud (**Gemini**) AI tooling.

---

## Learn & Discover

| Module | Focus | Key Capabilities (Offline / Keyless) | AI & External Integrations |
|---|---|---|---|
| **Home Launchpad** (`Home`) | Workflow Hub & Quick Launcher | Grouped navigation (**LEARN → DISCOVER → PROFILE → OPTIMIZE → WORKSPACE**), persistent global **Active Molecule** bar, **Seeds & Trail**, **Working Set** cohort tray, and **Dossier PDF** preview | Live hardware VRAM gauge, local dataset readiness cards & 1-click quick-start seeds |
| **Learning Center** (`Learning Center`) | Interactive Chem Curriculum | 9 progressive **Guided Labs** (Phloem vs. Xylem trapping, SMARTS alerts, environmental fate traps, TSR docking, IUCLID & QSAR Studio), **Mutate & Learn Playground**, 100-entry **Concept Atlas**, and interactive 11-stop **Live Walkthrough** | **Gemini 3.8 Studio Voice** narration with local WAV disk cache, browser `.webm` capture & contextual **Learning Mode** takeaways |
| **Literature & Research** (`Literature`) | Scholarly & Target Triage | PubMed / Europe PMC & OpenAlex paper search, compound-linked abstracts, target/assay dossier linking, and cached knowledge lookup | Optional Gemini Deep Research / local LLM synthesis |
| **Patents & Doc2Mol** (`Doc2Mol`) | Patent & Paper SAR Extraction | RDKit validation, Markush `[*:1]` core enumeration, LLE & activity-cliff SAR plots, inline SMILES repair (**Table** or **Card Grid**), and direct handoffs to Discovery & QSAR Studio | PDF, patent ID, URL & table extraction via Local LLM (`llama-server`/`Ollama`) or Gemini |
| **Hit Discovery** (`Hit Discovery`) | Wide-Net & BRICS Funnel | 1-click **Mission Presets**, 3-stage funnel (**Chemical Space → Elimination Gates → Scoring & Diversity**), built-in/local & `SMPI-nog` pools, **BRICS scaffold hops**, 38-class **MoA ML** + **OOD Score**, & **Local QSAR Scoring** | ChEMBL target harvest (with PubChem fallback & cache), Tier-2 GPU ADMET-AI rescoring & R-group MMP cliff guidance |

---

## Profile & Regulatory Safety

| Module | Focus | Key Capabilities (Offline / Keyless) | Measured Provenance & GPU Engines |
|---|---|---|---|
| **Profiler & Safety** (`Profiler & Safety`) | 5-Lens Scientist Workspace | Structured **1 · Envelope → 2 · MoA & Analogs → 3 · Safety & ADMET → 4 · Fate & Reg → 5 · Optimize** workflow paired with a sticky **Molecule Inspector Rail** (opens in `2D Sketch` by default: `2D Sketch` / `2D` / `Explain` / `3D` + Triage Verdict strip) | ChEMBL cross-species selectivity (`pest vs. mammal/pollinator`), **44-endpoint ADMET-AI**, atom attribution maps & local **TxGemma** hooks |
| **Experimental Evidence & OECD Toolbox** | Measured Anchoring (`EXPT` vs `QSAR`) | Pure-Python **OECD QSAR Toolbox 4.9** WebAPI client (70+ profilers, calculators, metabolism/degradate simulators, CAS/SMILES search with Klimisch/GLP metadata) + unified Predicted-vs-Measured calibration | Explicitly tags **`EXPERIMENTAL`** (IUCLID `.i6z`, OECD DB, Wet-Lab plates) vs. **`IN SILICO / QSAR`**, and anchors Environmental Fate DT50 / log Koc / EC50 |
| **IUCLID 6 Ingestion** (`Library → IUCLID`) | OHT Regulatory Dossiers (`.i6z`) | Zero-dependency Python **OHT XML** archive parser extracting Phys-Chem, Soil DT50/Koc, Ecotox & Mammalian Tox studies with Klimisch 1–4 & GLP provenance (includes built-in 2,4-D training sample) | Feeds unified Profiler Evidence, Environmental Fate measured overrides, Agent tools, QSAR Studio & Executive Dossier PDF |
| **Docking & Co-Fold** (`Docking & Co-Fold`) | 3D Binding & Resistance (TSR) | 19 crop-protection (`HRAC`/`FRAC`/`IRAC`) & human off-target crystal pockets (`6J63`, `1YHY`, `1SEZ`, `1G6S`, `2P1N`, `1UYR`, `2FBW`, `1SQB`, `4WMZ`, `3C79`, `1QON`, etc.) + WT vs. point-mutant `ΔΔG` scan | Local GPU Vina docking & **Boltz-2** target vs. off-target homolog co-folding runner |
| **PBPK & Biokinetics** (`PBPK & Biokinetics`) | Whole-Body & Plant Kinetics | Rodgers & Rowland human/mammalian multi-route ODE PBPK simulator plus agrochemical **Plant Biokinetics** (`Briggs TSCF`, `Kleier Phloem Index`, foliar spray vs. soil root uptake & rainfastness curves) | Multi-compound **Working Set** overlay (`Top 5 PK`) for comparing systemic vs. contact distribution |

---

## Optimize & Workspace

- **Analog Matrix (`Analog Matrix`):** Side-by-side SAR comparison, Pareto frontier scoring, 1-cut **Matched Molecular Pair (MMP)** transforms, and Read-Across similarity matrices across your **Working Set**.
- **Lead Lab & Synthesis (`Lead Lab`):** Evolutionary multi-parameter optimization (MPO) steering around structural alerts and regulatory cut-offs plus retrosynthetic disassembly routes.
- **QSAR Studio (`Library → QSAR Studio`):** Single-source dataset builder (**Experimental IUCLID/OECD**, CSV/TSV/SDF, Library Project, Doc2Mol patents, Custom Datasets, or SMILES paste) with automated **Murcko Scaffold CV featurizer benchmarking**, split-conformal **90% prediction intervals**, Applicability Domain checks, and Wet-Lab residual retraining (`Library → Wet-Lab Assay Loop`).
- **Custom SMARTS Rules (`Library → Custom SMARTS`):** Pre-seeded and custom RDKit SMARTS toxicophore/regulatory rules with **Quick-Try Templates** and live highlighted 2D substructure verification — active across Profiler, Hit Discovery, and the Agent.
- **Discovery Agent (`Discovery Agent`):** Autonomous tool-calling MedChem/Agro Agent wired with RDKit profiling, experimental evidence lookup, OECD Toolbox profiling, plant biokinetics, docking, and memory search.
- **Executive Dossier PDF, Office Packs & GitHub Pages Demo:** In-app **Project Executive Dossier** modal plus security-friendly local exports (`mollab-series-review.pptx`, `mollab-series.xlsx` with embedded 2D structures, `mollab-series.sdf`, `mollab-dossier.pdf` via `.\build-shareables.ps1 -SkipHtml`), **Working Set** downstream ZIP bundles, a self-contained single-file HTML bundle, and a hosted `-DemoOnly` **GitHub Pages** deployment workflow (`deploy-pages.yml`).
- **Modular Tabbed Settings (`Settings`):** Dedicated **AI & Local LLM** (with live `llama-server` / Ollama probe & lifecycle control), **Compute & GPU**, **Data & Cache**, and **Server** (`PID` / logs / rebuild / restart) tabs.

---

## Screenshots Showcase

### 1. Home Launchpad — Molecule Learning Center & Active Molecule Header
![MolLab Home Launchpad showing the Molecule Learning Center wrapper, persistent Active 2,4-D header, quick launcher, Guided Labs strip, and grouped workflow cards](docs/screenshots/01-home-launchpad.png)

### 2. Molecule Learning Center — Guided Labs, Mutate & Learn & Concept Atlas
![Molecule Learning Center showing curriculum progress, Guided Labs missions, and step-by-step chemistry learning cards](docs/screenshots/02-learning-center.png)

### 3. Wide-Net Hit Discovery — New Screen Draft, Local QSAR Scoring & Saved Campaigns
![Wide-Net Hit Discovery Funnel showing the highlighted Active header, 127-group MoA Catalog, BRICS Scaffold Hops, Custom Dataset pools, Local QSAR Scoring, and regulatory pruning gates](docs/screenshots/03-hit-discovery.png)

### 4. Compound Profiler (`1 · Envelope`) — Molecule Inspector Rail & Agrochemical Envelope
![Compound Profiler showing the sticky 2D highlighted structure rail, Triage Verdict strip, Learning Mode takeaway, 5-Lens navigation, Crop Protection Envelope, and PhysChem profile](docs/screenshots/04-profiler-envelope.png)

### 5. Compound Profiler (`3 · Safety & ADMET`) — Experimental & IUCLID Provenance Calibration
![Profiler Safety & ADMET lens displaying Experimental Studies and IUCLID Evidence Provenance counts across IUCLID .i6z and OECD Experimental DB alongside Predicted vs Measured calibration](docs/screenshots/05-profiler-safety-evidence.png)

### 6. Compound Profiler (`4 · Fate & Reg`) — Measured-Anchored Environmental Fate Simulator
![Profiler Fate & Reg lens showing Measured-Anchored Mode Active with IUCLID and EPA ECOTOX experimental overrides for Soil DT50, log Koc, and Aquatic EC50](docs/screenshots/06-profiler-fate-anchored.png)

### 7. QSAR Studio (`Library`) — Experimental Extract & Scaffold-CV Featurizer Benchmark
![Unified QSAR Studio in Library showing auto-loaded Experimental Log Kow rows from IUCLID and OECD DB, Saved QSAR Models card, and Murcko Scaffold CV auto-featurizer benchmark](docs/screenshots/07-library-qsar-studio.png)

### 8. Custom Structural Alerts (`Library`) — Quick-Try SMARTS Templates & Live Substructure Match
![Custom Structural Alerts tab showing Quick-Try Templates, Live SMARTS Substructure Preview with highlighted matched atoms, remediation notes, and seeded SMARTS rules](docs/screenshots/08-library-smarts-alerts.png)

### 9. IUCLID 6 Dossier Ingestion (`Library`) — Sample 2,4-D & Parsed OHT Study Records
![IUCLID 6 Dossier Ingestion tab showing the Sample 2,4-D Loaded status badge, Reload Sample button, Imported Dossiers list, and OHT Study Records with Klimisch and GLP tags](docs/screenshots/09-library-iuclid-oht.png)

### 10. PBPK & Plant Biokinetics — Foliar Uptake, Phloem Trapping & Rainfastness Simulator
![Plant Biokinetics workbench showing Briggs TSCF, Kleier Phloem Index, 24h Foliar Uptake, Rainfastness, Internal Tissue Distribution curves, and Surface Penetration plot](docs/screenshots/10-pbpk-plant-biokinetics.png)

### 11. MolLab Settings — Tabbed AI/LLM, GPU, Data & Cache & Server Runtime Control
![MolLab Settings showing four organized tabs for AI and Local LLM, Compute and GPU, Data and Cache, and Server control plus live llama-server management](docs/screenshots/11-settings-server-ops.png)

> **Deep-Dive Case Study:** Explore the full end-to-end `2,4-D` scientific walkthrough in **[docs/walkthrough-24d.md](docs/walkthrough-24d.md)** and **[docs/presentation.html](docs/presentation.html)**.

---

## Quickstart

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

Server lifecycle helpers on Windows:
- `.\manage.ps1 -Action status` — inspect running server PID, GPU status & recent logs
- `.\manage.ps1 -Action restart -Port 8090` — restart backend/UI server
- `.\manage.ps1 -Action rebuild` — rebuild `frontend/dist` and restart cleanly
- `.\manage.ps1 -Action stop` — stop MolLab cleanly

### 2. macOS / Linux

```bash
chmod +x start.sh
./start.sh
```

`start.sh` initializes `backend/.venv`, builds `frontend/dist`, and launches Uvicorn on port `8090` (`MOLLAB_PORT` overrides the port).

### 3. Optional AI Backends, GPU Engines & OECD QSAR Toolbox 4.9

MolLab’s cheminformatics, QSAR, MoA classifier, PBPK/plant biokinetics, IUCLID parser, and ecotox panels run completely offline without an API key:

- **Local OpenAI-Compatible LLM (Offline):** Run `llama-server` (`llama.cpp`) or Ollama (`ollama serve`), then open **Settings → AI & Local LLM** and switch **LLM Execution Backend** to `Local LLM` (e.g., `http://127.0.0.1:11434/v1` or `http://127.0.0.1:8080/v1`).
- **Google Gemini API:** Copy `.env.example` to `.env` and set `GEMINI_API_KEY=...`, or save it locally in **Settings → AI & Local LLM** (stored only in `backend/mollab_settings.db`).
- **Optional Local GPU Engines (`ADMET-AI`, `PyTorch Docking`, `Boltz-2`, `TxGemma`):**
  ```bash
  pip install torch --index-url https://download.pytorch.org/whl/cu128
  pip install -r backend/requirements-gpu.txt
  ```
- **Optional Live OECD QSAR Toolbox 4.9 WebAPI:** When running locally on `http://127.0.0.1:16384` (Windows desktop/WebAPI), Profiler automatically pulls 70+ regulatory profilers, metabolism simulators, and experimental database records with offline cache fallback.

---

## Syncing Open Reference Datasets

All reference datasets live locally in `backend/mollab.db` (gitignored). Sync via **Settings → Data & Cache** or CLI:

```bash
cd backend
python scripts/sync_all_datasets.py
```

Helpful flags: `--skip-ecotox`, `--skip-moa`, `--no-pubchem`.

---

## Architecture & Tests

```text
mollab/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI entrypoint, SPA serving & SQLite init
│   │   ├── core/                        # LLM router (Gemini 3.8 TTS caching), local llama-server control, system/runtime API
│   │   └── apps/mollab/                 # Modular routers/ (5 domain sub-routers) + qsar.py, admet, alerts, agent,
│   │                                    # cofolding, discovery, docking, dossier_pack, downstream_exports, env_fate,
│   │                                    # featurizers, iuclid (.i6z), moa_ml, oecd_toolbox, office_exports (.pptx/.xlsx/.sdf),
│   │                                    # pbpk, plant_biokinetics, etc.
│   ├── scripts/                         # sync_all_datasets.py & build_shareables.py
│   ├── tests/                           # 50 FastAPI + cheminformatics integration tests
│   ├── requirements.txt
│   └── requirements-gpu.txt
├── frontend/
│   ├── src/
│   │   ├── core/                        # Sidebar, Settings (AI & LLM / Compute & GPU / Data & Cache / Server)
│   │   └── apps/mollab/                 # Discovery, Profiler (5 Lenses + Inspector Rail), Library (QSAR Studio,
│   │                                    # Custom SMARTS, IUCLID, Wet-Lab Loop), Docking, PBPK/Plant PK, Lead Lab, Agent
│   └── package.json
├── docs/
│   ├── screenshots/                     # README UI showcase & walkthrough figures
│   ├── walkthrough-24d.md               # End-to-end 2,4-D scientific case study
│   └── presentation.html
├── .github/workflows/ci.yml             # GitHub Actions CI (pytest + tsc + vite build) + deploy-pages.yml
├── build-shareables.ps1                 # Office (.pptx/.xlsx/.sdf), PDF dossier & portable bundle builder
├── manage.ps1 / start.ps1 / start.sh    # Cross-platform launch & server management scripts
└── README.md
```

Run the backend test suite, TypeScript check, standard build, and offline portable build:

```bash
# Backend integration & unit tests (50 tests)
cd backend
pytest -v

# Frontend typecheck, production bundle, and single-file offline Portable Pack
cd ../frontend
npx tsc --noEmit
npm run build
MOLLAB_PORTABLE_DEMO=1 npm run build:portable
```

---

## Data Sources & Disclaimer

- **OECD QSAR Toolbox 4.9** (profilers, calculators, metabolic simulators & experimental toxicology DB)
- **ECHA / IUCLID 6 (`.i6z`)** OECD Harmonised Templates (OHT XML endpoint study ingestion)
- **US EPA ECOTOX Knowledgebase** & **CompTox / GenRA** (`DTXSID` links)
- **EFSA OpenFoodTox (2023)** via Zenodo (`10.5281/zenodo.8120114`)
- **ApisTox Honeybee Toxicity Dataset** (`github.com/j-adamczyk/ApisTox_dataset`)
- **HRAC**, **FRAC**, and **IRAC** Mode of Action classifications
- **PubChem** (PUG-REST / PUG-View GHS) & **ChEMBL**

> **Educational & Exploratory Disclaimer:** MolLab is a personal, non-commercial learning environment. Predicted ADMET scores, environmental fate metrics, MoA classifications, PBPK / plant biokinetics curves, docking scores, QSAR intervals, and AI outputs are educational estimates only and must not be used for clinical, commercial, or regulatory decision-making.

---

## License

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE).
