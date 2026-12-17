# MolLab — Molecule Learning Center

[![CI](https://github.com/dkokoska/mollab/actions/workflows/ci.yml/badge.svg)](https://github.com/dkokoska/mollab/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0ea5e9)](https://dkokoska.github.io/mollab/)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](backend/requirements.txt)
[![React 18 + Vite](https://img.shields.io/badge/React-18-61DAFB.svg)](frontend/package.json)

> **Personal Open-Source Educational Project (Apache 2.0):** MolLab (`v2.5.0`) is a self-hosted **Molecule Learning Center** for exploring computational chemistry, crop-protection Mode-of-Action (MoA) discovery, *in vitro* → *in planta* translation, 3D docking, QSAR ML, and regulatory toxicology concepts — also hosted as an interactive **[Live GitHub Pages Demo](https://dkokoska.github.io/mollab/)**. It is **not a commercial application**, and its *in silico* predictions are strictly for learning and exploratory hypothesis generation — never for clinical, medical, or regulatory decisions.

**MolLab (`v2.5.0`)** runs local-first on **FastAPI + RDKit + scikit-learn** and **React + TypeScript + Vite**. Core cheminformatics, 5-lens molecular profiling, **In Vitro → In Planta** & **Field Lab** agronomy simulators, **IUCLID 6 (`.i6z`)** XML dossier ingestion, **OECD QSAR Toolbox 4.9** integration, Murcko scaffold-CV **QSAR & ML Models**, **3D Vina Docking + 2D PoseView**, **Computational Lab Notebook (ELN)**, and custom **SMARTS** screening work offline out of the box — with optional local GPU acceleration (**ADMET-AI**, **PyTorch Docking**, **Boltz-2** co-folding, **TxGemma / CellGemma**) and local (**llama-server / Ollama**) or cloud (**Gemini**) AI tooling.

---

## Learn & Discover

| Module | Focus | Key Capabilities (Offline / Keyless) | AI & External Integrations |
|---|---|---|---|
| **Home Launchpad** (`Home`) | Workflow Hub & Quick Launcher | Unified top tabs & grouped navigation (**LEARN → DISCOVER → PROFILE → OPTIMIZE → WORKSPACE**), persistent **Active Molecule**, **Seeds & Trail**, **Working Set** tray, dark `.mol-svg-dark` cards, and **Dossier PDF** preview | Live hardware/model readiness footer & 1-click starter examples |
| **Learning Center** (`Learning Center`) | Platform Map & Curriculum | New default **At a Glance** 6-stage capability map with **`Dual View \| Plain English \| Chemist Detail`**, **14 Guided Labs**, **Mutate & Learn Playground**, **129-entry Concept Atlas**, and synced 14-stop **Live Walkthrough** | **Gemini 3.8 Studio Voice** narration with local WAV cache, browser `.webm` capture & contextual **Learning Mode** takeaways |
| **Literature & Research** (`Literature`) | Scholarly & Target Triage | PubMed / Europe PMC & OpenAlex paper search, compound-linked abstracts, target/assay dossier linking, and cached knowledge lookup | Optional Gemini Deep Research / local LLM synthesis |
| **Patents & Doc2Mol** (`Doc2Mol`) | Patent & Paper SAR Extraction | RDKit validation, Markush `[*:1]` core enumeration, LLE & activity-cliff SAR plots, inline SMILES repair (**Table** or **Card Grid**), and direct handoffs to Discovery & QSAR | PDF, patent ID, URL & table extraction via Local LLM (`llama-server`/`Ollama`) or Gemini |
| **Hit Discovery** (`Hit Discovery`) | Wide-Net & BRICS Funnel | 1-click **Mission Presets**, 3-stage funnel (**Chemical Space → Elimination Gates → Scoring & Diversity**), built-in/local & `SMPI-nog` pools, **BRICS scaffold hops**, 38-class **MoA ML** + **OOD Score**, & **Local QSAR Scoring** | ChEMBL target harvest (with PubChem fallback & cache), Tier-2 GPU ADMET-AI rescoring & R-group MMP cliff guidance |

---

## Profile, Biokinetics & 3D Binding

| Module | Focus | Key Capabilities (Offline / Keyless) | Measured Provenance & GPU Engines |
|---|---|---|---|
| **Profiler & Safety** (`Profiler & Safety`) | 5-Lens Scientist Workspace | Clean **1 · Envelope → 2 · MoA & Analogs → 3 · Safety & ADMET → 4 · Fate & Reg → 5 · Optimize** tabs, **`Dual View \| Plain English \| Chemist Detail`** briefs, inline `Ask Agent` drawer, and sticky dark **Molecule Inspector Rail** (`2D Sketch` default + `2D` / `Explain` / `3D`) | ChEMBL cross-species selectivity (`pest vs. mammal/pollinator`), **44-endpoint ADMET-AI**, atom attribution maps & local **TxGemma** hooks |
| **Experimental Evidence & OECD Toolbox** | Measured Anchoring (`EXPT` vs `QSAR`) | Pure-Python **OECD QSAR Toolbox 4.9** WebAPI client (70+ profilers, calculators, metabolism/degradate simulators, CAS/SMILES search with Klimisch/GLP metadata) + unified Predicted-vs-Measured calibration & IUCLID `.i6z` OHT ingestion | Explicitly tags **`EXPERIMENTAL`** (IUCLID `.i6z`, OECD DB, Wet-Lab plates) vs. **`IN SILICO / QSAR`**, and anchors Environmental Fate DT50 / log Koc / EC50 |
| **Docking & Co-Fold** (`Docking & Co-Fold`) | 3D Pocket Zoom, 2D PoseView & Batch SAR | 19 crystal pockets (`6J63`, `1YHY`, `1SEZ`, `2FBW`, etc.), **Pocket Zoom 3D** with catalytic metal highlights (`Fe²⁺`/`Mg²⁺`), interactive dark-canvas **2D PoseView** contact map, MMFF94 bound-pose strain, up to 10-analog **Batch Pocket Compare**, & WT vs. mutant TSR `ΔΔG` scan | Local GPU Vina docking & **Boltz-2** target vs. off-target homolog co-folding runner |
| **PBPK & Plant Biokinetics** (`PBPK & Biokinetics`) | Foliar, Rainfastness & Organ Kinetics | **Kleier Phloem** & **Briggs TSCF** xylem simulation, 6h rain wash-off, 5-compound **Working Set** overlay, plus Rodgers & Rowland 8-organ human/mammalian multi-dose PBPK | Multi-route DDI sensitivity & systemic vs. contact distribution |
| **In Vitro → In Planta & Field Lab** (`PBPK` Sub-Tabs) | Mechanism Translation & Farm Agronomy | **6-Barrier Translation Diagnostic** (crystal lockup, cuticle wax, vacuole/stroma trapping, CYP/GST detox, vascular flow, `[S]/Km`), **Crop Safety & Safeners** (Isoxadifen/Benoxacor), **Pro-Herbicide Masking** & vapor drift, plus **Field Lab** (hard-water AMS rescue, auxin × ACCase antagonism, 15-yr TSR/NTSR durability & `-CF₃ → TFA` soil plumes) | Dual-audience plain-English & agrochemist diagnostics with 1-click capture into the Lab Notebook |

---

## Optimize & Workspace

- **QSAR & ML Models (`QSAR & ML Models`):** Promoted top-level workbench with single-source builder (**Experimental IUCLID/OECD**, CSV/TSV/SDF, Library Project, Doc2Mol patents, Custom Datasets, or SMILES paste), automated **Murcko Scaffold CV featurizer benchmarking**, split-conformal **90% intervals**, Dual-Audience model health strip, and Wet-Lab residual retraining (`Wet-Lab Feedback Loop`).
- **Analog Matrix & Lead Lab (`Analog Matrix`, `Lead Lab`):** Side-by-side SAR comparison, Pareto frontier scoring, 1-cut **Matched Molecular Pair (MMP)** transforms, evolutionary multi-parameter optimization (MPO), and retrosynthetic disassembly routes.
- **Computational Lab Notebook (`Lab Notebook`):** Promoted Master–Detail ELN with **5 Computational Templates**, scientific hypothesis status tracking (`Draft | Active Hypothesis | Validated | Refuted | Decision`), multi-molecule `.mol-svg-dark` snapshot cards, KPI metric chips, 1-click **`Save to Notebook`** capture across workbenches, and Markdown / print-ready **Project Book PDF** exports.
- **23-Tool Autonomous Discovery Agent (`Discovery Agent`):** Tool-grounded MedChem & Crop-Protection Agent wired with 23 live local tools—including RDKit, ADMET-AI, 3D Docking, TSR `ΔΔG`, In Planta translation, Crop Safeners, Field Lab agronomy, retrosynthesis, OECD Toolbox, and live **`search_lab_notebook`** ELN recall—plus Cloud Gemini vs. Local GPU selector, session search/rename, and inline `Ask Agent` drawer.
- **Custom SMARTS Rules (`Library → SMARTS Alerts`):** Pre-seeded and custom RDKit SMARTS toxicophore/regulatory rules with **Quick-Try Templates** and live highlighted 2D verification — enforced across Profiler, Hit Discovery, and the Agent.
- **Executive Dossier PDF, Office Packs & Hosted Demo:** In-app **Project Executive Dossier** modal, local shareable exports (`mollab-series-review.pptx`, `mollab-series.xlsx` with embedded 2D structures, `mollab-series.sdf`, `mollab-dossier.pdf` via `.\build-shareables.ps1`), downstream ZIP packs, single-file offline HTML bundle, and auto-deployed **GitHub Pages** Educational Demo (`deploy-pages.yml`).
- **Modular Tabbed Settings (`Settings`):** Dedicated **AI & Local LLM** (with live `llama-server` / Ollama probe & lifecycle control), **Compute & GPU**, **Data & Cache**, and **Server** (`PID` / logs / rebuild / restart) tabs.

---

## Screenshots Showcase

### 1. Home Launchpad — Unified Navigation, Active Molecule Header & Dark Structure Library
![MolLab Home Launchpad showing the grouped workflow cards, persistent Active header, quick launcher, saved compound cards on dark canvases, and hardware readiness footer](docs/screenshots/01-home-launchpad.png)

### 2. Molecule Learning Center — `At a Glance` 6-Stage Capability Map
![Molecule Learning Center showing the new At a Glance 6-stage capability atlas with Dual View toggle, domain filters, and quick launch cards](docs/screenshots/02-learning-center.png)

### 3. Wide-Net Hit Discovery — Screen Draft, Local QSAR Scoring & Saved Campaigns
![Wide-Net Hit Discovery Funnel showing the Active header, 127-group MoA Catalog, BRICS Scaffold Hops, Custom Dataset pools, and regulatory pruning gates](docs/screenshots/03-hit-discovery.png)

### 4. Compound Profiler (`1 · Envelope`) — Dual-Audience Readout & Dark 2D Rail
![Compound Profiler showing the sticky 2D highlighted structure rail, Triage Verdict strip, 5-Lens tabs, and Agrochemical Envelope](docs/screenshots/04-profiler-envelope.png)

### 5. In Vitro → In Planta & Crop Safety — 6-Barrier Mechanistic Translation Diagnostic
![In Vitro to In Planta 6-barrier diagnostic comparing leaf entry, vacuole trapping, detoxification, and pro-herbicide masking on Mesotrione](docs/screenshots/12-pbpk-translation-safeners.png)

### 6. Field Lab — Hard-Water AMS, Resistance Durability & Soil TFA Plume Simulator
![Field Lab showing multi-season TSR vs NTSR resistance durability forecasting and crop stewardship comparisons](docs/screenshots/13-pbpk-field-lab.png)

### 7. 3D Docking Phase 2 — Pocket Zoom, Catalytic Metal Check & Dark 2D PoseView
![3D Docking Phase 2 showing Mesotrione docked in HPPD 6J63 with Pocket Zoom 3D view alongside the interactive dark-canvas 2D PoseView contact map and MMFF94 strain calibration](docs/screenshots/14-docking-poseview-3d.png)

### 8. QSAR & ML Models — Dual-Audience Model Health, Scaffold CV & Parity Diagnostics
![Promoted QSAR and ML Models workbench displaying Plain English and Chemist validation verdicts, Murcko Scaffold CV metrics, Observed vs Predicted parity plot, and top RF feature drivers](docs/screenshots/15-qsar-ml-models.png)

### 9. Computational Lab Notebook (ELN) — Multi-Molecule Snapshots & Hypothesis Lifecycle
![Computational Lab Notebook ELN showing Master-Detail navigation, scientific status filters, KPI metric strip, and dark-canvas multi-molecule snapshot cards with direct Profiler/Docking links](docs/screenshots/16-lab-notebook-eln.png)

### 10. Autonomous Discovery Agent — 23-Tool Crop-Protection & MedChem Copilot
![Discovery Agent welcome stage showing 6 guided agro/medchem sample prompt cards, session history, and Cloud Gemini vs Local GPU selector](docs/screenshots/17-discovery-agent.png)

### Additional Reference Screens
- **Experimental Provenance & IUCLID Calibration (`3 · Safety`):** [05-profiler-safety-evidence.png](docs/screenshots/05-profiler-safety-evidence.png)
- **Measured-Anchored Environmental Fate (`4 · Fate & Reg`):** [06-profiler-fate-anchored.png](docs/screenshots/06-profiler-fate-anchored.png)
- **Custom SMARTS Structural Rules (`Library`):** [08-library-smarts-alerts.png](docs/screenshots/08-library-smarts-alerts.png)
- **IUCLID 6 `.i6z` OHT Dossier Ingestion (`Library`):** [09-library-iuclid-oht.png](docs/screenshots/09-library-iuclid-oht.png)
- **Plant Biokinetics — Foliar Uptake, Phloem Trapping & Rainfastness:** [10-pbpk-plant-biokinetics.png](docs/screenshots/10-pbpk-plant-biokinetics.png)
- **Modular Server, AI & GPU Settings:** [11-settings-server-ops.png](docs/screenshots/11-settings-server-ops.png)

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
│   │   └── apps/mollab/                 # Modular routers/ + qsar.py, admet, alerts, agent (23 tools),
│   │                                    # cofolding, discovery, docking (2D PoseView + Batch), field_agronomy,
│   │                                    # plant_biokinetics, plant_translation, plant_selectivity, pro_masking,
│   │                                    # iuclid (.i6z), oecd_toolbox, office_exports (.pptx/.xlsx/.sdf), etc.
│   ├── scripts/                         # sync_all_datasets.py & build_shareables.py
│   ├── tests/                           # 57 FastAPI + cheminformatics integration tests
│   ├── requirements.txt
│   └── requirements-gpu.txt
├── frontend/
│   ├── src/
│   │   ├── core/                        # Sidebar, AlphaTabs, Settings (AI & LLM / Compute & GPU / Data & Cache / Server)
│   │   └── apps/mollab/                 # Learning Center (At a Glance + Labs), Discovery, Profiler, Docking (PoseView/Batch),
│   │                                    # PBPK (In Planta + Field Lab), QSAR & ML Models, Lab Notebook ELN, Lead Lab, Agent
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
# Backend integration & unit tests (57 tests)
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
