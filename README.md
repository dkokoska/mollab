# <img src="docs/mollab-logo.svg" alt="MolLab logo" width="36" align="absmiddle" /> MolLab — Molecule Learning Center

[![CI](https://github.com/dkokoska/mollab/actions/workflows/ci.yml/badge.svg)](https://github.com/dkokoska/mollab/actions/workflows/ci.yml)
[![Live Site & Demo](https://img.shields.io/badge/Live_Demo-mollab.org-10b981)](https://mollab.org/)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](backend/requirements.txt)
[![React 18 + Vite](https://img.shields.io/badge/React-18-61DAFB.svg)](frontend/package.json)

> **Personal Open-Source Educational Project (Apache 2.0):** MolLab (`v2.15.0`) is a self-hosted **Molecule Learning Center** with a **Quiet Dark ("Obsidian Lab") UI** for exploring computational chemistry, crop-protection & pharma Mode-of-Action (MoA) discovery, live chemistry literature & real-world case studies, offline **OpenChemLib 2D drawing & substructure search**, interactive analytical/physical-organic/reaction/bench chemistry labs (**NMR residual solvent flagger, qNMR purity & regioisomer ranker**, **Virtual Silica TLC Plate simulator**), a **Wet-Lab Assay Suite** (`ADME`, `Plate & Potency`, `OECD Env-Fate`, **Combination Synergy**), **Reaction Stoichiometry & Yield scaling**, **HRMS `Δppm` Watchlist & HPLC Method Scout**, **salt selection & BCS I–IV formulation**, **Pharma clinical PK & virtual populations**, *in vitro* → *in planta* translation, **EMA 2024 Phase II ERA**, **interactive Leaflet GIS field trial mapping** (ISRIC SoilGrids v2 + Open-Meteo + `Q10` `DT50`), **EPA CompTox / CTX API** integration (`DTXSID`, ToxCast bioactivity, ToxValDB/ToxRefDB PODs, PFAS/EDSP/FIFRA/TSCA lists & OPERA props + **9,910-row `mollab_ecotox` backfill**), **AlphaFold Kinome Ser/Thr signaling** (zero-VRAM AFDB REST + `ETD@10` tiers, `CC BY-NC 4.0`), local **`embeddinggemma-biomed` semantic recall & Bio Scaffold-Hopper**, **MedGemma 2** & **Gemini Helium** AI model routing, **MolLab MCP Server (`POST /mcp` & stdio)**, 3D pocket/quantum physics (**PoseBusters-style 10-check Pose Sanity** + **ProLIF-style MD Interaction Barcode**), QSAR ML (**8-point Hygiene & Leakage Auditor** + **MaxMin-UCB Active-Learning Picker**) & **DMTA Parity**, and regulatory toxicology concepts — hosted at **[mollab.org](https://mollab.org/)** with a code-split interactive **[Browser Demo](https://mollab.org/demo/)** (plus a **[GitHub Pages mirror](https://dkokoska.github.io/mollab/)**) and one-command **Docker** self-hosting with optional **`MOLLAB_ACCESS_TOKEN`** protection. It is **not a commercial application**, and its *in silico* predictions are strictly for learning and exploratory hypothesis generation — never for clinical, medical, or regulatory decisions.

**MolLab (`v2.15.0`)** runs local-first on **FastAPI + RDKit + scikit-learn** and **React + TypeScript + Vite**. Core cheminformatics, a **Quiet Dark Obsidian Lab shell** with unified global **`Dual | Plain | Chemist`** reading mode (controlling both prose & intuition/Agent teaching tone), **`/`** compound switcher & expanded **`Ctrl+K` Command Palette**, 6-lens molecular profiling (**Herbicide · Fungicide · Insecticide · Pharma Oral · Pharma CNS/BBB · Pharma Oncology/bRo5**) with **collapsed 3-bar Profiler header**, **5-sub-tab Safety & Alerts** (`alerts` | `ecotox` | `comptox` | `admet` | `evidence`), **EPA CompTox / CTX API** live dossier lookup, and **GFN2-xTB Quantum & 3D ESP**, offline **OpenChemLib 2D Structure Drawer & Substructure/Similarity Search** (`Draw / Scan` with OCR **`Edit in 2D`** handoff & live PubChem lookup), 4 interactive **Explore Chemistry Labs** (**Analytical & Spectra** with **HRMS `Δppm` Watchlist & HPLC Method Scout**, **Mystery Molecule 2D Drawing Challenge** & offline **JCAMP-DX/CSV** parser; **3D Physical Organic**; **Reactions & Reactivity**; **Bench & Equilibria** with domain-adaptive tabs, **Wet-Lab Assay Suite**, **Reaction Stoichiometry & Yield Table**, & **Formulation & Salts / BCS I–IV / Agro Spray-Tank** sandbox), **Lead Lab & Synthesis DMTA Loop** (Starting Hit Triage, 27-transform **Bioisostere Swaps**, offline **BRICS Retrosynthesis** + Process/CoG Scorecard), **Chemistry Pulse** live journal/news feeds, **target-first Literature Search** with **Biomed paper reranking**, **Real-World Case Studies**, **Watch & Read** companions with **draggable floating PiP video player**, **OPSIN** systematic IUPAC resolution, **Pharma Clinical Translation & Virtual Populations**, **In Vitro → In Planta** & **Field Lab** agronomy simulators (with **Leaflet GIS Field Trial Map**, nozzle drift & soil pH sweep, + CSV/GeoJSON plot uploader), **EMA 2024 Phase II ERA** (multi-trophic PNECs, groundwater & sediment EqP RQ), **IUCLID 6 (`.i6z`)** XML dossier ingestion, **OECD QSAR Toolbox 4.9** integration, Murcko scaffold-CV **QSAR & ML Models** + **DMTA Parity Dashboard**, **Analog Matrix** (`IC50`/`pChEMBL` CSV, **R-Group SAR + Free-Wilson**, **MMP 2D SVG Thumbnails**), **3D Vina Docking + 2D PoseView + Voronoi Pocket Finder + 3D Pharmacophore + AlphaFold Kinome Ser/Thr Signaling** across 32 crystal pockets, **Computational Lab Notebook (ELN)** with **12 Templates, Biomed Semantic Search & `Find Similar`**, and custom **SMARTS** screening work offline out of the box — with optional local GPU acceleration (**ADMET-AI**, **MolScribe Image→SMILES OCR**, **PyTorch Docking + `Gnina`-style 3D-CNN Pose Rescoring**, **OpenMM CUDA Pose-Stability MD**, **Boltz-2** co-folding, **TxGemma / CellGemma**) and local (**llama-server / Ollama** including **`medgemma2:26b`/`4b`**, **`gemma4`**, and **`embeddinggemma-biomed`**) or cloud (**Gemini** including **`gemini-helium`**) AI tooling.

---

## Learn & Discover

| Module | Focus | Key Capabilities (Offline / Keyless) | AI & External Integrations |
|---|---|---|---|
| **Home Launchpad** (`Home`) | Workflow Hub & Quick Launcher | **Quiet Dark ("Obsidian Lab") shell** with unified global **`Dual \| Plain \| Chemist`** reading mode (also controls intuition hints & Agent teaching tone), split `Molecule ▾ \| Draw / Scan` (**`/`** shortcut), quiet `Lens` & `Project ▾`, expanded **`Ctrl+K` Command Palette**, **4-card `By Role \| By Workflow` launcher** (with deep-links), `activeProjectId`-filtered dark `.mol-svg-dark` Saved Compounds, offline **Starter Deck** / `Surprise Me`, **OPSIN** IUPAC resolver, and **Dossier PDF** preview | Live hardware, model & **EPA CTX** readiness footer, **MolScribe GPU / Vision** Image → SMILES OCR with **`Edit in 2D`** handoff & live PubChem structure search |
| **Learning Center** (`Learning Center`) | Platform Map, Case Studies & Curriculum | Dedicated **`Connection`** mental-model tab (Agro vs. Pharma 6-step chain & 3 key differences) + **`Capabilities`** 7-stage atlas (28 capabilities) with globally synced **`Dual \| Plain \| Chemist`**, **10 Real-World Case Studies** with 1-click workbench launches, **Pathways & Symptoms** (**15 Agro + 17 Pharma Clinical Benchmarks**), **21 Guided Labs** with **Watch & Read** verified video/DOI companions & **draggable floating PiP video player**, **Mutate & Learn**, **210-entry Concept Atlas**, and synced **Live Walkthrough** | **Gemini 3.8 Studio Voice** narration with local WAV cache, browser `.webm` capture & synced reading-mode takeaways |
| **Explore Chemistry Labs** (`Explore`) | Spectra, 3D Orbitals, Reactions & Bench | **Analytical & Spectra** (IR / xTB 3D vibrational modes, EI/ESI-MS, 1H/13C NMR, **NMR Lab Tools**: Fulmer 2010 solvent flagger, qNMR `% w/w` purity & regioisomer ranker, **HRMS `Δppm` Watchlist & HPLC Method Scout** with ICH Q3A/Q3B vs. QuEChERS / EU MRL QC, offline **JCAMP-DX/CSV** & live `.mzML` parsers, & **Mystery Molecule 2D Drawing Challenge**), **3D Physical Organic** (GFN2-xTB HOMO/LUMO orbitals, torsion PES scanner, chirality R/S mirror lab, UV-Vis), **Reactions & Reactivity** (`36` ReactionSMARTS, `36` Ertl IFG motifs, `20` demos & reagents, `14` quizzes, Fukui matchmaker, **`Stoichiometry →`** handoff), & **Bench & Equilibria** (pH microspecies, LOD/LOQ calibration, **Virtual Silica TLC Plate** simulator, **Wet-Lab Assay Suite**: `ADME Assays`, `Plate & Potency` 4PL/MM/DSF/**Bliss-Loewe-HSA Combo Synergy**, `OECD Env-Fate`, **Reaction Stoichiometry & Yield Table** with purity/density/AE/PMI, & **Formulation & Salts / BCS I–IV**) | Direct two-way **Active Molecule**, **Library**, **PBPK**, **Lead Lab** & **Lab Notebook (ELN)** handoffs across all 4 labs |
| **Literature & Research** (`Literature`) | Chemistry Pulse & Target-First Literature | **Chemistry Pulse** (10 curated RSS/Atom news feeds & OpenAlex journals) with flagship molecule spotting (`Profile <Molecule>`), 1-click Doc2Mol/Dossier/Notebook handoffs, & offline curated fallback; **target-first Literature Search** (PubMed + OpenAlex, domain-aware presets, opt-in active molecule cross-ref, **`Lit / Prior Art`** Profiler handoff, **`Match Against My Library`**, **`Save to Notebook`**, & **Biomed Semantic Paper Reranking**); **Deep Research** (`Extract SAR →` citation chips) | Local Ollama **`embeddinggemma-biomed`** or **Gemini** embeddings & Deep Research |
| **Patents & Doc2Mol** (`Doc2Mol`) | Patent & Paper SAR Extraction | RDKit validation, **OPSIN** IUPAC resolution, Markush `[*:1]` core enumeration, LLE & activity-cliff SAR plots, inline SMILES repair (**Table** or **Card Grid**), incoming URL auto-expand from Chemistry Pulse, and direct handoffs to Discovery & QSAR | PDF, patent ID, URL & table extraction via Local LLM (`llama-server`/`Ollama`) or Gemini |
| **Hit Discovery** (`Hit Discovery`) | Wide-Net & BRICS Funnel | Modular **Screen Builder \| Campaign Results** (`Table \| Cards \| Pareto` Recharts frontier scatter), prominent **Crop Protection \| Human Pharma track switcher** + **Live Discovery Builder Blueprint** (plain-English run summary, removable pills & Exact Params), **domain-matched Agro (30/280) & Pharma (30 Oral/CNS/Onc/AMR) starter pools**, **Working Set** & **Required Core SMARTS** include filter, **ChemDiv `33k` cached MW/cLogP/TPSA + SMARTS pre-filters**, Doc2Mol FTO filtering (empty runs hidden + mol counts), **Tier-2 In Planta translation** (Agro) & **hERG / DILI / AMES / CNS MPO ≥ 4 / EMA ERA** (Pharma) elimination gates, **Composite MPO \| Active-Learning MaxMin-UCB** ranking (`Exploit \| Balanced \| Explore`), dynamic QSAR target labels, **BRICS scaffold hops**, 38-class **MoA ML** + **OOD Score**, & active-project saves | Opt-in **Public Harvest** presets (ChEMBL + PubChem across Agro, Kinase, CNS, Cardiometabolic & Anti-Infectives), Tier-2 GPU ADMET-AI rescoring, Batch Dock, & R-group MMP cliff guidance |

---

## Profile, Biokinetics & 3D Binding

| Module | Focus | Key Capabilities (Offline / Keyless) | Measured Provenance & GPU Engines |
|---|---|---|---|
| **Profiler & Safety** (`Profiler & Safety`) | 6-Lens Scientist Workspace | Collapsed **3-bar Quiet Dark header** & clean **underline tabs** (**1 · Envelope → 2 · MoA & Analogs → 3 · Safety & Alerts → 4 · Fate & Reg → 5 · Optimize → 6 · Quantum & ESP**), **5 Safety sub-tabs** (`alerts` \| `ecotox` \| `comptox` \| `admet` \| `evidence`), globally synced **`Dual \| Plain \| Chemist`** briefs, cached-panel auto-restore, inline `Ask Agent` drawer, and sticky dark **Molecule Inspector Rail** with full-width **`Expand` / `Split`** extender across `2D Sketch`, `2D`, `Explain` & `3D` | **EPA CompTox / CTX API** (`DTXSID`, ToxCast bioactivity, ToxValDB/ToxRefDB PODs, PFAS/EDSP/FIFRA/TSCA lists & OPERA props, 30d SQLite cache), local **GFN2-xTB v6.8.0** semi-empirical QM (+ RDKit EHT fallback), ChEMBL cross-species selectivity, **44-endpoint ADMET-AI**, & **TxGemma** hooks |
| **Experimental Evidence & OECD Toolbox** | Measured Anchoring (`EXPT` vs `QSAR`) | Pure-Python **OECD QSAR Toolbox 4.9** WebAPI client (70+ profilers, calculators, metabolism/degradate simulators, CAS/SMILES search with Klimisch/GLP metadata) + unified Predicted-vs-Measured calibration & IUCLID `.i6z` OHT ingestion | Explicitly tags **`EXPERIMENTAL`** (IUCLID `.i6z`, OECD DB, Wet-Lab plates) vs. **`IN SILICO / QSAR`**, and anchors Environmental Fate DT50 / log Koc / EC50 |
| **Docking & Co-Fold** (`Docking & Co-Fold`) | 3D Binding, MD Movies, 3D-CNN & Kinome | 32 crystal pockets (**11 Agro + 21 Pharma/Clinical** including Ser/Thr kinases, `6J63`, `1YHY`, `1IEP`, `4LXZ`, `4UND`, `4EY7`, `2V5Z`, `1HWK`, `1X70`, `2W9H`, `1HSG`), **Pocket Zoom 3D** + catalytic metals, expandable **2D PoseView** map, **PoseBusters-style 10-check 3D Pose Sanity Scorecard**, **Voronoi Blind Pocket Finder** (active vs. allosteric TSR-free cavities), **3D Pharmacophore** Kabsch scaffold hopper, **Batch Pocket Compare**, domain-tailored selectivity panels, clinical/field TSR `ΔΔG` scan, **paired Co-Fold elapsed timer**, & **AlphaFold Kinome Ser/Thr Signaling Explorer** (`Kinase → Substrates` & `Protein/Site → Upstream Kinases`, `ETD@10` tiers, `pTyr` exclusion, `CC BY-NC 4.0`, zero VRAM) | PyTorch CUDA Vina docking, **`Gnina`-style Conv3d 3D-CNN Pose Rescorer** (Pose Confidence %, `pKd`, Consensus Rank), **OpenMM 8.6 CUDA Pose-Stability MD** movies (+ **ProLIF-style 6-family MD Interaction Barcode** & WT vs. Mutant ΔRMSD), **Boltz-2 / AlphaFold 3** engine-aware co-folding, & **EMBL-EBI AFDB Kinome REST** |
| **PBPK & Plant Biokinetics** (`PBPK & Biokinetics`) | Foliar, Rainfastness & Organ Kinetics | Lens-aware tab order; **Kleier Phloem** & **Briggs TSCF** xylem simulation, 6h rain wash-off, 5-compound **Working Set** overlay, plus Rodgers & Rowland 8-organ human/mammalian multi-dose PBPK (`oral`, `IV`, **`SC`/`IM` depot**, **`Total \| Unbound (Cu)`** toggle) | **Pharma Clinical Translation** (6-barrier oral/CNS diagnostic, target-occupancy human dose, hERG Redfern 30× / DILI Rule of Two, FIH allometric scaling) & **Virtual Patient Populations** (7-phenotype PGx matrix) |
| **In Vitro → In Planta & Field Lab** (`PBPK` Sub-Tabs) | Mechanism Translation, Agronomy & GIS Trials | **6-Barrier Translation Diagnostic** (crystal lockup, cuticle wax, vacuole/stroma trapping, CYP/GST detox, vascular flow, `[S]/Km`), **Crop Safety & Safeners**, **Pro-Herbicide Masking** & vapor drift, **Field Lab** (hard-water AMS rescue, auxin × ACCase antagonism, nozzle drift & **soil pH sensitivity sweep**, 15-yr TSR/NTSR durability, `-CF₃ → TFA` soil plumes), plus **Interactive Leaflet GIS Field Trial Map** (8 global benchmark sites, click-anywhere live probes, `Q10 = 2.58` soil `DT50`, slope/buffer runoff, 48h spray window & **CSV/GeoJSON plot uploader**) | Free keyless **ISRIC SoilGrids v2** + **Open-Meteo Weather & Elevation** (6h SQLite cache + offline demo engine) |

---

## Optimize & Workspace

- **QSAR & ML Models (`QSAR & ML Models`):** Promoted top-level workbench with single-source builder (**Experimental IUCLID/OECD**, CSV/TSV/SDF, Library Project, Doc2Mol patents, Custom Datasets, or SMILES paste), **8-point QSAR Dataset Hygiene & Leakage Auditor** (invalid SMILES, salts, conflicting duplicates, stereoisomer split leakage, activity cliffs & PAINS), **MaxMin-UCB Active-Learning Next-Batch Picker** (`Exploit | Balanced | Explore`), automated **Murcko Scaffold CV featurizer benchmarking**, split-conformal **90% intervals**, **DMTA Parity Dashboard** (predicted vs. measured scatter, residuals & outlier audit), Dual-Audience model health strip, and Wet-Lab residual retraining (`Wet-Lab Feedback Loop`).
- **Analog Matrix & Lead Lab (`Analog Matrix`, `Lead Lab`):** Side-by-side SAR comparison with **`IC50_nM`/`pChEMBL` CSV & paste import**, **R-Group SAR Matrix + Free-Wilson** decomposition, Pareto frontier scoring, 1-cut **Matched Molecular Pair (MMP)** transforms with **clickable 2D SVG thumbnails & `ΔpChEMBL`**, 1-click **`Batch Dock`** & **`Train QSAR`**, plus **Lead Lab & Synthesis DMTA Loop** (Starting Hit Triage, **27-transform Bioisostere Swaps**, evolutionary multi-parameter optimization, zero-key offline **BRICS Retrosynthesis** + Process/CoG Scorecard & history recall, **`Scale in Bench Stoichiometry →`**, and **`Form`** handoffs).
- **Environmental & Regulatory Depth (`Profiler → Fate & Reg`, `Dossier PDF`):** **EMA 2024 Phase II ERA** (multi-trophic Algae/Daphnia/Fish PNECs, Groundwater `0.25×` PEC/PNEC, Sediment EqP RQ with 10× lipophilic ingestion factor, and triggered OECD study chips), **`Compare Parent + Degradates →`** & per-degradate **`GIS Map`** handoffs, and **Unified Regulatory Dossier PDF** combining `EMA 2024 ERA`, `ANALYTICAL / LC-MS QC`, trap degradates, and inline MMP 2D SVG thumbnails.
- **Computational Lab Notebook (`Lab Notebook`):** Promoted Master–Detail ELN with **12 Computational Templates** (including **AlphaFold Kinome Signaling** & **GIS Field Trial Decision**), scientific hypothesis status tracking (`Draft | Active Hypothesis | Validated | Refuted | Decision`), multi-molecule `.mol-svg-dark` snapshot cards, KPI metric chips, **`Keyword | Biomed Semantic`** search & **`Find Similar`** note discovery (via local Ollama `embeddinggemma-biomed` or Cloud `gemini-embedding-2`), 1-click **`Save to Notebook`** capture across workbenches, and Markdown / print-ready **Project Book PDF** exports.
- **43-Tool Autonomous Discovery Agent & MCP Server (`Discovery Agent`, `Settings → Server`):** Tool-grounded MedChem & Crop-Protection Agent wired with 43 live local tools — now including **EPA CompTox / CTX API** (`query_epa_ctx`), **PoseBusters-style Pose Sanity** (`check_pose_sanity`), **QSAR Dataset Hygiene Audit** (`audit_qsar_dataset`), **NMR Residual Solvent Flagger** (`flag_nmr_solvent_impurities`), **Virtual Silica TLC Plate** (`simulate_tlc_plate`), **AlphaFold Kinome Ser/Thr Signaling**, **GIS Field Trial Simulator**, **Semantic Lab Memory & Bio Scaffold-Hopper**, **Chemistry Pulse**, **Pharma Clinical PK & Populations**, **Formulation / Salt / BCS**, **Wet-Lab Assays**, RDKit, **OPSIN** / **MolScribe OCR**, ADMET-AI, **GFN2-xTB Quantum Reactivity**, **Analytical Spectra & Quantum IR**, **3D Orbitals & Torsion PES**, **Reactions & Bench Equilibria**, **3D-CNN-Aware Docking**, **OpenMM Pose-Stability MD**, **Voronoi Pocket Finder**, field & clinical TSR `ΔΔG`, In Planta translation, Crop Safeners, Field Lab agronomy, retrosynthesis, OECD Toolbox, and live **`search_lab_notebook`** ELN recall — also exposed to external AI clients (Claude Desktop, Cursor, Antigravity) via **MolLab MCP Server** (`POST /mcp` JSON-RPC 2.0 + stdio runner).
- **Custom SMARTS Rules (`Library → SMARTS Alerts`):** Pre-seeded and custom RDKit SMARTS toxicophore/regulatory rules with **Quick-Try Templates** and live highlighted 2D verification — enforced across Profiler, Hit Discovery, and the Agent.
- **Executive Dossier PDF, Office Packs & Hosted Demo:** In-app **Project Executive Dossier** modal, local shareable exports (`mollab-series-review.pptx`, `mollab-series.xlsx` with embedded 2D structures, `mollab-series.sdf`, `mollab-dossier.pdf` via `.\build-shareables.ps1`), downstream ZIP packs, single-file offline HTML bundle, and auto-deployed **GitHub Pages** Educational Demo (`deploy-pages.yml`).
- **Modular Tabbed Settings (`Settings`):** Dedicated **AI & Local LLM** (**Gemini Helium** Cloud selector + **MedGemma 2** `26B MoE` / `E4B` & **Gemma 4** quick-fill presets, live `llama-server` / Ollama probe & lifecycle control), **Compute & GPU**, **Data & Cache**, and **Server** (`PID` / logs / rebuild / restart) tabs.

---

## Screenshots Showcase

### 1. Home Launchpad — Unified Navigation, Active Molecule Header & Dark Structure Library
![MolLab Home Launchpad showing the grouped workflow cards, persistent Active header, quick launcher, saved compound cards on dark canvases, and hardware readiness footer](docs/screenshots/01-home-launchpad.png)

### 2. Molecule Learning Center — `Connection` Mental Model & Agro vs. Pharma Chain
![Molecule Learning Center Connection tab showing the 6-step Molecule to Protein to MoA chain comparing Crop Protection and Pharma discovery](docs/screenshots/02-learning-center.png)

### 3. Wide-Net Hit Discovery — Crop/Pharma Switcher & Live Discovery Builder Blueprint
![Wide-Net Hit Discovery Screen Builder showing the Crop Protection and Human Pharma track switcher, 3-column funnel with ChemDiv pre-filter and SMARTS gate, and Live Discovery Builder Blueprint](docs/screenshots/03-hit-discovery.png)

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

### 10. Autonomous Discovery Agent — 43-Tool Crop-Protection & MedChem Copilot
![Discovery Agent welcome stage showing 6 guided agro/medchem sample prompt cards, session history, and Cloud Gemini vs Local GPU selector](docs/screenshots/17-discovery-agent.png)

### 11. Quantum Electronics & 3D ESP (`6 · Quantum & ESP`) — GFN2-xTB & Fukui Hotspots
![Profiler Quantum Electronics & 3D ESP tab running GFN2-xTB on 2,4-D showing HOMO/LUMO UV gap, dipole vector, 3D red/blue ESP surface, 2D Quantum Reactivity Map, and Fukui f- / f+ atomic table](docs/screenshots/18-quantum-esp-fukui.png)

### 12. 3D-CNN Neural Pose Rescoring (`Gnina`-Style) & Consensus Rank
![Pocket Docking on Mesotrione in HPPD 6J63 showing 3D Pocket Zoom, Consensus #1 pose cards, 3D-CNN Neural Rescore panel (96% confidence, pKd 8.81, Consensus 73.6/100) with interaction channel bars, and 2D PoseView map](docs/screenshots/19-docking-3d-cnn-consensus.png)

### 13. Pose-Stability MD Movies (OpenMM 8.6 CUDA)
![OpenMM CUDA Pose-Stability MD running on Mesotrione in HPPD 6J63 showing Locked In 97/100 verdict, warm-up settle shift vs thermal wobble separation, multi-frame 3D trajectory player, and RMSD curve](docs/screenshots/20-docking-pose-stability-md.png)

### 14. Voronoi Blind Pocket Finder — Active Sites vs. TSR-Free Allosteric Cavities
![Voronoi Blind Pocket Finder on HPPD 6J63 highlighting 6 detected cavities in 3D alongside P1 active site metal/TSR warning and P2 allosteric TSR-avoiding pocket](docs/screenshots/21-docking-pocket-finder.png)

### 15. Pathways & Symptoms Reference Map — Field MoAs & Pharma Clinical Benchmarks
![Learning Center Pathways & Symptoms tab showing HRAC/FRAC/IRAC field MoAs alongside 17 Pharma Clinical Benchmarks across 8 Therapeutic Areas](docs/screenshots/22-learning-pathway-map.png)

### 16. Analytical & Spectra Lab — Quantum IR, MS, NMR & Instrument Parsers
![Analytical & Spectra workbench displaying vibrational IR modes, mass fragmentation, simulated NMR spectra, and Mystery Sample identification](docs/screenshots/23-analytical-spectra.png)

### 17. 3D Physical Organic Lab — GFN2-xTB Orbitals, Torsion PES & Chirality
![3D Physical Organic workbench showing HOMO/LUMO orbitals, relaxed torsion potential energy scan, R/S stereochemistry, and UV-Vis color](docs/screenshots/24-physorg-orbitals-3d.png)

### 18. Reactions & Reactivity Lab — 36 ReactionSMARTS, Ertl IFG & Fukui Matchmaker
![Reactions & Reactivity lab showing 36 functional-group transforms, Ertl IFG motif detection, and reactive site prediction synced with Lab Notebook](docs/screenshots/25-reactions-reactivity.png)

### 19. Bench & Equilibria Lab — pH Speciation, Calibration & Enzyme/Arrhenius Kinetics
![Bench & Equilibria lab rendering pH microspecies speciation curves, LOD/LOQ calibration regression, and reaction kinetics with Library sync](docs/screenshots/26-bench-equilibria.png)

### 20. Pharma Oncology Docking & Clinical TSR ΔΔG (`1IEP · BCR-ABL1`)
![3D Docking workbench under the Pharma Oncology lens running clinical TSR ΔΔG mutant resistance scanning on BCR-ABL1 1IEP](docs/screenshots/27-pharma-docking-tsr.png)

### 21. Chemistry Pulse — Live Journals, News & Molecule Spotting
![Chemistry Pulse tab aggregating curated chemistry news feeds and OpenAlex journals with 1-click Profile, Doc2Mol, Dossier, and Lab Notebook handoffs](docs/screenshots/28-chemistry-pulse.png)

### 22. Real-World Case Studies — Famous Discovery & Mechanism Stories
![Real-World Case Studies spotlight deck featuring 10 Pharma, Agro, and Classic stories with Dual View narratives and 1-click MolLab launches](docs/screenshots/29-real-world-case-studies.png)

### 23. Draw & Scan Studio — Offline OpenChemLib 2D Editor & Substructure Search
![Draw and Scan Structure Studio showing Benzene drawn in the offline OpenChemLib 2D editor with 393 substructure hits highlighted in cyan on dark canvases](docs/screenshots/30-draw-2d-substructure-search.png)

### 24. Mystery Molecule 2D Drawing Challenge — IR, MS, NMR & Closeness Scoring
![Mystery Molecule elucidation challenge framing IR, MS isotope envelope, and 1H/13C NMR clues above the embedded OpenChemLib 2D drawing canvas](docs/screenshots/31-mystery-molecule-2d-draw.png)

### 25. Formulation & Salts Sandbox — ΔpKa Counterions, pH–Solubility & BCS Class I–IV
![Formulation and Salts tab on Ibuprofen showing Free to Sodium solubility shift on the pH-Solubility and LogD curve, BCS Class I-IV quadrant map, and 15-form counterion matrix](docs/screenshots/32-formulation-salts-bcs.png)

### 26. Pharma Clinical Translation — 6-Barrier Diagnostic, Unbound Exposure & hERG/DILI
![Pharma In Vitro to Clinical tab showing steady-state unbound plasma exposure and target occupancy, human dose, hERG Redfern margin, DILI Rule of Two, FIH starting dose, and 6-barrier diagnostic cards](docs/screenshots/33-pharma-pbpk-translation.png)

### 27. GIS Field Trial Map — Interactive Leaflet, SoilGrids v2, Open-Meteo & Q10 DT50
![Field Lab GIS Field Trial Map on Esri Dark Gray Canvas showing 8 global benchmark stations, live SoilGrids v2 and Open-Meteo telemetry card, soil texture stacked bar, Q10 DT50, and multi-site stress-test matrix](docs/screenshots/34-gis-field-trial-map.png)

### 28. Target-First Literature Search & Biomed Semantic Paper Reranking
![Literature Search displaying target-first Scope toggle, domain-aware presets, Match Against My Library, Save to Notebook, Biomed Rerank Papers bar, and bio-fit relevance badges across PubMed and OpenAlex](docs/screenshots/35-literature-biomed-rerank.png)

### 29. Lab Notebook Biomed Semantic Search & `Find Similar`
![Computational Lab Notebook running Biomed Semantic search with ranked ELN entries, bio match badges, model badge strip, and Find Similar discovery button](docs/screenshots/36-notebook-biomed-semantic.png)

### 30. AlphaFold Kinome Ser/Thr Signaling Explorer (`CC BY-NC 4.0` · Zero VRAM)
![AlphaFold Kinome Signaling Explorer querying CDK2 P24941 live against EMBL-EBI AFDB REST API with ranked pSer/pThr downstream substrates, ETD@10 confidence tiers, Dual View summaries, and CC BY-NC 4.0 notice](docs/screenshots/37-alphafold-kinome-signaling.png)

### 31. Modular AI Settings — Gemini Helium & MedGemma 2 Local Model Presets
![MolLab Settings AI and Local LLM tab showing Gemini Cloud selector including Gemini Helium alongside Recommended Local Models quick-fill presets for medgemma2:26b, medgemma2:4b, gemma4:e4b, and gemma4:latest](docs/screenshots/38-settings-medgemma2-helium.png)

### 32. Wet-Lab Assay Suite — Combination Synergy Matrix (Bliss / Loewe / HSA)
![Bench Wet-Lab Assay Suite showing combination synergy checkerboard heatmap, Bliss/Loewe/HSA metrics, and closed-loop notebook integration](docs/screenshots/39-wetlab-assay-suite.png)

### 33. Lead Lab DMTA Loop — Starting Hit Triage & 27-Transform Bioisostere Swaps
![Lead Lab Bioisostere Swaps showing Starting Hit Triage liabilities alongside ranked bioisostere replacements on dark molecular canvases](docs/screenshots/40-leadlab-dmta-bioisosteres.png)

### 34. Bench → Reaction Stoichiometry & Yield Table
![Bench Reaction Stoichiometry and Yield table displaying the Suzuki-Miyaura preset, purity and density scaling, theoretical vs isolated yield, atom economy, and PMI](docs/screenshots/41-bench-stoichiometry-yield.png)

### 35. Analytical & Spectra → HRMS Δppm Watchlist & HPLC Method Scout
![Spectra HRMS exact-mass watchlist and HPLC Method Scout displaying exact Δppm match, dark molecular watchlist cards, gradient profile AreaChart, and domain QC notes](docs/screenshots/42-spectra-hrms-hplc-scout.png)

### 36. Analog Matrix → IC50 / pChEMBL & MMP Cliff Transforms with 2D SVG Thumbnails
![Compare MMP Cliff Transforms displaying side-by-side dark 2D SVG molecular thumbnails with colored ΔpChEMBL potency shifts](docs/screenshots/43-compare-mmp-ic50-thumbs.png)

### 37. Hit Discovery → Human Pharma Pareto Frontier Scatter
![Wide-Net Hit Discovery Campaign Results in Human Pharma mode showing the interactive Recharts Pareto frontier scatter with selectable X/Y axes, Murcko core coloring, and synced batch actions](docs/screenshots/44-hit-discovery-pareto-pharma.png)

### 38. Docking → PoseBusters 10-Check 3D Pose Sanity Scorecard (`3LN1 · COX-2`)
![Pocket Docking on Celecoxib in COX-2 3LN1 displaying a Strong Binding Pose verdict, the expanded PoseBusters-style 10-check 3D Pose Sanity Scorecard (Pass 10/10), 3D Pocket Zoom, and 3D-CNN Neural Rescore](docs/screenshots/45-docking-pose-sanity-prolif-barcode.png)

### 39. QSAR & ML Models → 8-Point Hygiene Audit & Active-Learning Batch Picker
![QSAR Hygiene and Active Learning tab displaying dataset leakage checks, hygiene grade, and MaxMin-UCB explore vs exploit next-batch selection](docs/screenshots/46-qsar-hygiene-active-learning.png)

### 40. Analytical & Spectra → NMR Solvent Flagger, qNMR Purity & Regioisomer Ranker
![Analytical and Spectra NMR Lab Tools sub-panel showing Fulmer 2010 residual solvent flagging, qNMR purity calculation, and candidate regioisomer ranking](docs/screenshots/47-spectra-nmr-lab-tools.png)

### 41. Bench & Equilibria → Virtual Silica TLC Plate Simulator
![Bench Virtual Silica TLC Plate tab displaying dark silica plate visualization, Rf and delta-Rf separation verdict, and recommended flash-column CV](docs/screenshots/48-bench-virtual-tlc-plate.png)

### 42. Settings → MolLab MCP Server (`POST /mcp` & stdio)
![Settings Server tab showing the MolLab MCP Server card with 43 exposed tools, HTTP endpoint URL, and ready-to-copy client JSON configuration](docs/screenshots/49-settings-mcp-server.png)

### 43. Profiler → EPA CompTox / CTX API (`2,4-D · DTXSID0020442`)
![Profiler EPA CompTox and CTX API sub-tab on 2,4-D showing ToxCast bioactivity hit-rate, ToxValDB and ToxRefDB points of departure, PFAS/EDSP/FIFRA regulatory lists, and OPERA properties](docs/screenshots/50-profiler-epa-comptox.png)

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
- **Python 3.11 – 3.14** (Python 3.11 – 3.12 via `uv` is recommended if installing optional GPU/ML engines such as `admet-ai`, `openmm`, `MolScribe`, or `Boltz-2`)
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

For a persistent Linux `systemd` deployment (serving on port `8003` as `mollab.service`), run the deploy pack:

```bash
./deploy/install-mollab.sh
```

Day-to-day Linux operations:
- `sudo systemctl restart mollab.service` — reload backend after Python changes (`npm run build` updates `frontend/dist/` live)
- `journalctl -u mollab.service -f` — follow live server logs (also surfaced in **Settings → Server Ops**)
- `sudo apt install -y xtb` — install native Linux GFN2-xTB (`xtb` on `PATH`) for quantum ESP, Fukui reactivity, quantum IR, and 3D orbitals *(note: Ubuntu 26.04's apt `xtb 6.7.1-3` hits a gfortran-15 `--ohess` bug; MolLab automatically falls back to `--hess`, or place official `xtb 6.8.0` from `xtb-6.8.0-linux-x86_64-ifx-mkl.tar.xz` under `backend/mollab_data/bin/xtb/`, which takes precedence over `PATH`)*

#### Migrating Existing Data from Windows to Linux (Ubuntu)

- **What to copy (and skip):** Copy `backend/mollab.db`, `backend/mollab_settings.db`, and data caches under `backend/mollab_data/` (`custom_datasets/`, `molscribe_cache/`, `pdb_cache/`, `tts_cache/`). **Do not** copy a Windows `.venv/` or `backend/mollab_data/bin/xtb/` (`xtb.exe`); install native `xtb` (`sudo apt install -y xtb`) and let `./deploy/install-mollab.sh` build a fresh Linux `.venv`.
- **Fix NTFS/SMB copy permissions:**
  ```bash
  find backend/mollab_data -type d -exec chmod 755 {} + && find backend/mollab_data -type f -exec chmod 644 {} +
  ```
- **Rebuild `scikit-learn` caches across major Python/sklearn versions:** Delete `backend/mollab_data/apistox_bee_model.joblib` and `backend/mollab_data/moa_ml_bundle_v1.pkl` so MolLab automatically retrains them from `backend/mollab.db` on next use.
- **Custom dataset paths:** Update any absolute Windows `storage_dir` paths in `mollab_custom_datasets` inside `backend/mollab.db` (MolLab also falls back automatically to `backend/mollab_data/custom_datasets/<slug>`).
- **Backend reload:** `npm run build` updates the served UI immediately, whereas edited Python modules require `sudo systemctl restart mollab.service`.

### 2b. Docker Compose (Self-Hosted CPU Container)

```bash
# Start MolLab on http://127.0.0.1:8003 (persists SQLite DBs & caches in ./data via MOLLAB_DATA_DIR=/data)
docker compose up -d --build

# Optional: protect /api/* and /mcp with a shared access token behind a reverse proxy
MOLLAB_ACCESS_TOKEN="replace-with-strong-secret" docker compose up -d
```

When `MOLLAB_ACCESS_TOKEN` is set, `/api/*` and `/mcp` require either `Authorization: Bearer <token>`, `X-MolLab-Token: <token>`, or the HTTP-only `mollab_access` cookie obtained via `/api/system/access-unlock` (`/api/health` and `/api/system/access-{status,unlock,lock}` stay exempt).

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
│   │   └── apps/mollab/                 # Modular models/ (incl. explore.py) + routers/ (incl. datasets.py) +
│   │                                    # qsar.py, qsar_hygiene, admet, alerts, agent + agent_tools (43 tools),
│   │                                    # mcp_server, epa_ctx (EPA CompTox / CTX API), pose_sanity, nmr_tools, tlc_sim,
│   │                                    # structure_search, analytical_tools (HRMS/HPLC), bioisosteres, dmta_parity,
│   │                                    # sar_rgroup, wetlab_assays, cnn_rescorer (3D-CNN), cofolding, discovery,
│   │                                    # docking (32 crystal pockets), kinome (AlphaFold Kinome AFDB),
│   │                                    # md_stability (OpenMM CUDA), pharmacophore, pocket_finder (Voronoi),
│   │                                    # quantum (GFN2-xTB), spectra, physorg, reactions, bench, opsin_iupac,
│   │                                    # structure_ocr (MolScribe), public_harvest, plant_biokinetics,
│   │                                    # plant_translation, field_agronomy, gis_trials (GIS),
│   │                                    # memory (Ollama embeddinggemma-biomed / Gemini + Bio Scaffold-Hopper),
│   │                                    # iuclid (.i6z), oecd_toolbox, office_exports (.pptx/.xlsx/.sdf), etc.
│   ├── scripts/                         # sync_all_datasets.py, backfill_ecotox_ctx.py, build_shareables.py & mollab_mcp_stdio.py
│   ├── tests/                           # 159 FastAPI + cheminformatics integration tests
│   ├── requirements.txt
│   └── requirements-gpu.txt
├── frontend/
│   ├── scripts/build-mollab-site.mjs    # Static landing page + code-split /demo/ builder for mollab.org
│   ├── src/
│   │   ├── core/                        # Sidebar, AlphaTabs, Settings (AI & LLM / Compute & GPU / Data & Cache / Server)
│   │   └── apps/mollab/                 # Learning Center (At a Glance + Labs), Discovery, Profiler, Docking (PoseView/Batch),
│   │                                    # PBPK (In Planta + Field Lab), QSAR & ML Models, Lab Notebook ELN, Lead Lab, Agent
│   └── package.json
├── Dockerfile / docker-compose.yml      # Self-hosted CPU container (MOLLAB_DATA_DIR=/data, optional MOLLAB_ACCESS_TOKEN)
├── vercel.json                          # Vercel config for https://mollab.org & /demo/ code-split SPA
├── deploy/                              # Linux systemd unit & installer (install-mollab.sh, mollab.service, port 8003)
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
# Backend integration & unit tests (159 tests)
cd backend
pytest -v

# Frontend typecheck, production bundle, mollab.org site, and single-file offline Portable Pack
cd ../frontend
npm run build:site
npx tsc --noEmit
npm run build
MOLLAB_PORTABLE_DEMO=1 npm run build:portable
```

---

## Data Sources & Disclaimer

- **OECD QSAR Toolbox 4.9** (profilers, calculators, metabolic simulators & experimental toxicology DB)
- **ECHA / IUCLID 6 (`.i6z`)** OECD Harmonised Templates (OHT XML endpoint study ingestion)
- **US EPA ECOTOX Knowledgebase & CompTox / CTX API** (`DTXSID` resolution, ToxCast bioactivity, ToxValDB/ToxRefDB PODs, PFAS/EDSP/FIFRA/TSCA regulatory lists & OPERA properties; live backfill links 12,088 / 13,927 ECOTOX rows by SMILES)
- **EFSA OpenFoodTox (2023)** via Zenodo (`10.5281/zenodo.8120114`)
- **ApisTox Honeybee Toxicity Dataset** (`github.com/j-adamczyk/ApisTox_dataset`)
- **HRAC**, **FRAC**, and **IRAC** Mode of Action classifications
- **PubChem** (PUG-REST / PUG-View GHS) & **ChEMBL**
- **ISRIC SoilGrids v2** (global 250 m topsoil pH, organic carbon, texture & bulk density) & **Open-Meteo** (historical precipitation, soil temperature, 48h spray forecast & terrain elevation)
- **AlphaFold Kinome** (Google DeepMind / EMBL-EBI, **[CC BY-NC 4.0](https://alphafold.ebi.ac.uk/terms)** — non-commercial research/educational use only; Ser/Thr `pSer/pThr` phosphorylation only, excludes `pTyr` and mutant/de novo sequences)

> **Educational & Exploratory Disclaimer:** MolLab is a personal, non-commercial learning environment. Predicted ADMET scores, environmental fate metrics, MoA classifications, PBPK / plant biokinetics curves, docking scores, QSAR intervals, and AI outputs are educational estimates only and must not be used for clinical, commercial, or regulatory decision-making.

---

## License

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE).
