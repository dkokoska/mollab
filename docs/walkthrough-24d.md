# MolLab End-to-End Walkthrough (`2,4-D` Case Study)

This walkthrough demonstrates the full computational discovery & ecotoxicology pipeline in MolLab using the reference phenoxyacetic acid herbicide **2,4-D** (`O=C(O)COc1ccc(Cl)cc1Cl`, `DTXSID0020442`, HRAC Group `4`).

> **Interactive Slide Deck:** Open [`docs/presentation.html`](presentation.html) locally (or serve `docs/` via GitHub Pages) for a 12-slide keyboard-navigable deck covering architecture, workflow, and all 8 captures.

---

## System Architecture & Workflow

```mermaid
flowchart LR
    In["1. Lookup / Doc2Mol<br/>Name, CID, SMILES, Patent PDF"] --> Triage["2. Profiler Triage Strip<br/>Verdict, Cut-Offs, Bee, Aq, GHS, MoA"]
    Triage --> Hazards["3. Hazards & Ecotox Tab<br/>ApisTox, EFSA, EPA ECOTOX, HRAC/FRAC/IRAC"]
    Triage --> Admet["ADMET-AI & Permeation<br/>44 GPU Endpoints, BOILED-Egg, pH-LogD"]
    Hazards --> Disc["4. Wide-Net Hit Discovery<br/>Starter + Local Pool + BRICS + Clean Gate"]
    Disc -->|"Max N per Murcko Core"| Compare["5. Analog Matrix & Pareto<br/>MMP SAR, log BCF vs Agro Score"]
    Compare --> Downstream["6. PBPK / 3D Dock / Lead Lab<br/>Rodgers-Rowland PK, Vina/Boltz-2"]

    subgraph Store["Local SQLite Store (mollab.db)"]
        DB1["ApisTox Bees (985)"]
        DB2["EFSA / EU Watchlist (4,501)"]
        DB3["US EPA ECOTOX (13,927)"]
        DB4["HRAC / FRAC / IRAC MoA (812)"]
    end
    Store --> Triage
    Store --> Disc
```

---

## Step-by-Step Captures

### 1. Profiler Top Fold — Triage Strip & Crop Protection Envelope
Single-row hazard triage strip (`HIGH CONCERN`, `0 Alerts`, `2 EU Cut-Offs`, `Bee Moderate (1%)`, `Aq High (9.0e-3 mg/L)`, `ED Low`, `Mam 72/100`, `GHS Danger`, `HRAC 4`) with direct **CompTox (`DTXSID0020442`)** and **EPA GenRA** links alongside the **Ambimobile** transport & **Tice Herbicide (`90.5/100`)** envelope.

![Profiler Hero and Triage Strip](screenshots/shot1_profiler_hero.png)

### 2. Multi-Source Hazards, EPA ECOTOX & HRAC 4 Read-Across
Aggregates **ApisTox** honeybee data (`Exp: Moderate`), **EFSA OpenFoodTox** (`ADI 0.02 mg/kg bw/day`, `NOAEL 2.04`, `Water EC50 0.011 mg/L`), **US EPA ECOTOX** (`2,844` test records across Fish `LC50 0.009 mg/L`, Invert `0.032 mg/L`, Algae `0.055 mg/L`, Avian `472 mg/kg`), and **HRAC 4 Auxin Mimics**.

![Hazards and Ecotox Read-Across](screenshots/shot2_hazards_ecotox.png)

### 3. GPU Deep Learning ADMET-AI (44 Endpoints)
Runs on CUDA (`NVIDIA GeForce RTX 5090`) or CPU fallback, rolling endpoints into a 6-axis executive scorecard (`Tox Safety 48/100`, flagging `DILI 0.761` & `Carcinogenicity 0.459`, while all 12 Tox21 endocrine assays stay `<= 0.071`).

![ADMET-AI Scorecard and Endpoints](screenshots/shot3_admet_ai.png)

### 4. BOILED-Egg Permeation & Physiological pH–LogD Curve
Shows `BBB+ (Yolk)` passive permeation (`TPSA 46.53 Å²`, `cLogP 2.46`, `CNS MPO 5.83/6`) paired with the weak-acid ionization curve (`pKa 4.2`, shifting to `LogD -0.74` / `100% Anion` at blood pH `7.4` — the physical basis of phloem ion-trapping).

![BOILED-Egg and pH-LogD Explorer](screenshots/shot4_permeation_phlogd.png)

### 5. Wide-Net Hit Discovery Funnel (`HRAC 4` + Ecotox Gate + Murcko Cap)
Combines the starter + local `mollab.db` pools (`317` inputs -> `310` unique), prunes `-30` high-bee / high-aquatic / EU non-approved actives, scores 60 survivors on GPU/3D USRCAT, and caps to `Max 2 per Murcko Core` (`23` hits spanning `19` distinct scaffolds).

![Wide-Net Hit Discovery Funnel](screenshots/shot5_hit_discovery.png)

### 6. Analog Matrix, Pareto Frontier & MMP SAR Transforms
Sends Top 12 hits directly into side-by-side matrix scoring, surfacing 3 non-dominated Pareto trade-offs (`#7 Imazapyr` lowest `BCF 0.58`, `#6 Clopyralid`, `#4 Quinmerac` `Agro 90 / 0 alerts`) plus automated MMP transforms.

![Analog Matrix and Pareto Explorer](screenshots/shot6_compare_pareto.png)

### 7. Whole-Body Rodgers–Rowland PBPK Simulator
Models `100 mg` Oral (PO) exposure (`Cmax 5285.05 ng/mL` at `0.8 hr`, `AUC 19556.81 ng·hr/mL`, `t1/2 1.83 hr`, `Vss 0.18 L/kg`, `F 92.4%`, `fup 0.1007`) and organ concentration-time profiles (`Plasma > Kidney > Liver > Brain`).

![Whole-Body PBPK Simulator](screenshots/shot7_pbpk_simulator.png)

### 8. Settings — Local Compute Engines, SQLite Store & Dataset Sync
Displays GPU engine readiness (`RTX 5090`, `ADMET-AI`, `Boltz-2`, `TxGemma`, `CellGemma`), SQLite cache metrics (`mollab.db · 52,288 KB`), and sync controls for all 5 local reference databases.

![Settings Compute and Dataset Store](screenshots/shot8_settings_ops.png)
