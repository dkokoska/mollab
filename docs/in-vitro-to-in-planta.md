# Closing the *In Vitro* → *In Planta* Gap in MolLab

In agrochemical discovery, **"*in vitro* → *in planta* translation"** is the biological obstacle course a candidate active must survive to go from **inhibiting a purified target enzyme in a test tube** (*in vitro*) to **producing whole-plant herbicide or crop-protection efficacy** when sprayed in a greenhouse or field (*in planta*).

Even a nanomolar enzyme inhibitor frequently fails on live plants because **six sequential physical, physiological, and biochemical barriers** stand between the spray droplet and the active site inside a living plant cell.

---

## End-to-End Pipeline Architecture

```mermaid
flowchart LR
    S0["Stage 0 · Standardization & Pro-Ester Cleavage (RDKit + SMARTS)"] --> B1["1 · Spray Surface & Crystal Lock-Up (ESOL logS + Fsp3 + UV SMARTS)"]
    B1 --> B2["2 · Waxy Cuticle Entry & Rainfastness (Plant PK ODE)"]
    B2 --> B3["3 · Vascular Delivery (Kleier Phloem + Briggs Xylem TSCF)"]
    B3 --> B4["4 · Subcellular Ion Trapping (Trapp Henderson-Hasselbalch)"]
    B4 --> B5["5 · Plant Detox / NTSR (10-Rule CYP/GST/UGT SMARTS)"]
    B5 --> B6["6 · Live-Cell Occupancy (C_free vs. Cheng-Prusoff IC50,eff)"]
    B6 --> T1["Crop Safety & Safeners (Hill Dose-Response)"]
    B6 --> T2["Pro-Herbicide Masking & Drift QSPR"]
    B6 --> T3["Paired Series Drop-Off Analyzer (Pearson r)"]
```

All calculations execute locally without external API calls across four Python engines:
- `backend/app/apps/mollab/plant_translation.py`
- `backend/app/apps/mollab/plant_biokinetics.py`
- `backend/app/apps/mollab/plant_selectivity.py`
- `backend/app/apps/mollab/pro_masking.py`

---

## Stage 0 — Molecular Standardization & Pro-Herbicide Detection

Before evaluating biological barriers, MolLab checks whether the sprayed compound is a **masked pro-herbicide ester** (such as `2,4-D` ethyl ester) that penetrates the waxy leaf cuticle as a lipophilic ester and is subsequently hydrolyzed by intracellular plant esterases into the active acid.

- **RDKit Standardization & Descriptor Engine** (`chem.compute_full_rdkit_profile`):
  Computes `MW`, Wildman–Crippen `cLogP`, `TPSA`, `Fsp3`, aromatic ring count, `HBD`/`HBA`, **Delaney `ESOL` aqueous solubility (`logS`)**, and ionization/`pKa` estimates supplemented by agrochemical weak-acid SMARTS overrides (such as HPPD triketones and acylsulfonamides).
- **SMARTS Ester Bioactivation Reaction** (`_ESTER_CLEAVE_RXN` in `plant_translation.py`):
  Matches `[CX3](=[OX1])([#6])[O;!R][CX4;!R]` and cleaves via `[C:1](=[O:2])[O;!R:3][CX4;!R:4]>>[C:1](=[O:2])[OH]`.
  When triggered, **Barriers 1–2** (surface solubility & wax cuticle entry) are evaluated on the sprayed pro-ester, while **Barriers 3–6** (vascular movement, organelle accumulation, metabolism, and enzyme occupancy) are evaluated on the regenerated active free acid.

---

## Stage 1–6 — The 6-Barrier Translation Cascade (`diagnose_in_vitro_to_plant`)

| Barrier | What Happens in the Plant | Models & Formulas Executed in MolLab |
|---|---|---|
| **1. Spray Surface & Crystal Lock-Up** | After spraying, water evaporates quickly. Flat, hydrophobic, poorly soluble solids crystallize into inactive dust on the leaf surface or degrade under sunlight before entry. | **Delaney `ESOL` (`logS`)** (`< -5.5`, `< -4.2`, `< -3.0` tiers) + **Planarity / π-Stacking Risk** (`Fsp3`, aromatic ring count) + **RDKit SMARTS UV Photolysis Rules** (nitroaromatics, aryl halides, conjugated enones) in `_score_surface_and_crystal`. |
| **2. Crossing the Waxy Cuticle** | Leaves are coated in hydrophobic cuticular wax. Permanently charged acids bounce off the wax, while overly greasy molecules (`cLogP > 4.5`) lock inside the wax and fail to partition into underlying aqueous tissue. | **Foliar Plant Biokinetics ODE Engine** (`plant_biokinetics.simulate_plant_biokinetics`): models wax-cuticle partitioning from `logP`, `MW`, neutral fraction `fn` at spray pH, adjuvant penetration boost, and **6h rain wash-off retention**. |
| **3. Vascular Delivery (Phloem vs. Xylem)** | Once inside a leaf, systemic actives must travel to growing shoots/roots. Weak acids accumulate in the alkaline phloem (~pH 8) and travel downward to meristems, whereas neutral actives move primarily upward in xylem transpiration water. | **Kleier Phloem Acid-Trapping Model** (index computed from `cLogP` and acidic `pKa`) for meristem/root targets + **Briggs Xylem Transpiration Stream Concentration Factor (`TSCF`)** (peaking near `logP ≈ 1.8`) for xylem/shoot targets in `_score_vascular_delivery`. |
| **4. Subcellular Organelle Partitioning** | Plant organelles span wide pH gradients: the central vacuole is acidic (~pH 5.5) while chloroplast stroma (~pH 8.0, housing HPPD, ALS, ACCase, EPSPS) and mitochondria (~pH 7.8) are alkaline. Weak bases get ion-trapped inside the vacuole; weak acids enrich inside the stroma. | **Trapp-Style Multi-Compartment Ion-Trapping Model** (`compute_subcellular_partitioning`) using **Henderson–Hasselbalch** neutral fractions `fn(pH)` with finite ion permeability across apoplast (`pH 5.5`), cytosol (`pH 7.2`), vacuole (`pH 5.5`), chloroplast stroma (`pH 8.0`), and mitochondria (`pH 7.8`), outputting **vacuole sink %** and **target enrichment ratio**. |
| **5. Plant Metabolic Detoxification (NTSR)** | Fast non-target-site metabolism neutralizes the active before pathway collapse: **CYP450s** oxidize alkyl/aryl handles, **GSTs** conjugate electrophilic halides/enones, and **UGTs** glucosylate free `-OH`/`-COOH`/`-NH2` groups for vacuolar sequestration. | **10-Rule Plant Phase I/II/III SMARTS Liability Engine** (`assess_plant_metabolism`): flags O-dealkylation, benzylic/allylic oxidation, aromatic hydroxylation, N-dealkylation (**CYP450**); activated aryl halides, α-haloacetamides, Michael acceptors (**GST**); free phenols, anilines, carboxylic acids (**UGT**), predicting **plant half-life (`t½`, hr)**. |
| **6. Live-Cell Target Occupancy Margin** | Natural cellular substrate (`[S]`) competes against the inhibitor at the enzyme active site, while non-specific lipid/wall binding (`fu_cell`) lowers the free intracellular concentration reaching the enzyme. | **Cheng–Prusoff Cellular Shift & Free Organelle Margin** (`_score_target_occupancy`):<br>`IC50,eff = IC50 * (1 + [S]/Km)`<br>`C_free = C_tissue * fu_cell * persistence_factor * organelle_enrichment`<br>Scores survival margin `C_free / IC50,eff` (`< 0.7×` bottleneck, `0.7–2.0×` caution, `≥ 2.0×` pass) alongside the multiplicative waterfall drop from `100%` spray dose. |

---

## Follow-On Engineering Modules

### 1. Crop vs. Weed Selectivity & Herbicide Safeners (`plant_selectivity.py`)
- **Purpose:** Determines whether a commercial cash crop (**Corn**, **Wheat**, **Soybean**, **Rice**, **Canola**) survives foliar spraying while weeds (**Palmer Amaranth**, **Giant Foxtail**, **NTSR Blackgrass**, **Waterhemp**, **Horseweed**) are controlled—and whether adding a **herbicide safener** (**Isoxadifen-ethyl**, **Benoxacor**, **Cloquintocet-mexyl**, **Fenclorim**) opens a usable safety window.
- **How MolLab Executes It:**
  1. Runs `diagnose_in_vitro_to_plant` to establish baseline exposure margin and CYP/GST/UGT rate partitioning across detected soft spots.
  2. Scales CYP/GST/UGT rate constants by species-specific metabolic multipliers, cuticle permeability factors, optional target-site tolerance (`1×–500×`), and safener enzyme-induction boosts.
  3. Evaluates **Hill Dose–Response Curves** across a **`0.25×` – `4.0×`** spray-rate sweep:
     - `Control % = 100 * M^1.8 / (M^1.8 + 20^1.8)` (weed) vs. `100 * M^1.8 / (M^1.8 + 32^1.8)` (crop injury)
     - Reports unsafened vs. safened **Selectivity Index (`SI`)**, Weed Kill %, and Crop Injury %.

### 2. Pro-Herbicide Masking & Vapor-Drift Screener (`pro_masking.py`)
- **Purpose:** Rescues polar `-COOH`, `-OH`, or `-NH2` enzyme inhibitors that fail cuticle entry or undergo rapid UGT conjugation, while checking that the added lipophilic cap does not evaporate off warm leaves onto neighboring sensitive crops.
- **How MolLab Executes It:**
  1. Applies **RDKit SMARTS reaction templates** to enumerate up to **13 pro-forms**: alkyl esters (methyl, ethyl, isopropyl, n-butyl), low-drift glycol/branched esters (2-butoxyethyl, 2-ethylhexyl, acetoxymethyl), phenol esters/carbonates/carbamates, and aniline amides/carbamates.
  2. Re-runs the full **6-Barrier Translation Engine** on every masked candidate.
  3. Executes an **Empirical Vapor-Pressure / Volatility Drift QSPR** (`estimate_vapor_drift`) using `MW`, `TPSA`, `HBD`, rotatable bonds, and ionization state to classify off-target drift hazard (**Low `< 2.0 mPa`**, **Moderate `2–15 mPa`**, **High `≥ 15 mPa`**).

### 3. Paired Series Drop-Off Analyzer (`analyze_translation_gap_series` in `plant_translation.py`)
- **Purpose:** Analyzes a medicinal/agrochemical analog series containing paired *in vitro* (`IC50` / `pIC50`) and *in planta* (`ED50` / `pED50`) measurements to isolate why potency drops across an entire chemical scaffold.
- **How MolLab Executes It:**
  1. Computes each analog's potency gap `Δ = pIC50 − pED50` alongside its 6-barrier metrics.
  2. Runs **Pearson correlation (`r`)** of `Δ` against key drivers (`cLogP`, `TPSA`, `MW`, `ESOL logS`, `vacuole_sink_pct`, `plant_half_life_hr`, `cuticle_entry_score`, and `occupancy_margin`) to rank which physicochemical or metabolic liability drives the whole series' drop-off.

---

## Dual-Audience Output & ELN Integration
Every sub-panel inside **PBPK & Biokinetics → In Vitro → In Planta** supports MolLab's **`Dual View | Plain English | Chemist Detail`** switcher and 1-click **`Save to Notebook`** capture into the **Computational Lab Notebook (ELN)**, attaching `.mol-svg-dark` structure cards and quantitative barrier KPIs for project tracking and Discovery Agent recall (`diagnose_plant_translation`, `simulate_crop_selectivity`, `search_lab_notebook`).
