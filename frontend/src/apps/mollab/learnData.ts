import type { DomainProfileId } from "./types";

export interface LabActionSpec {
  label: string;
  type:
    | "profiler"
    | "pbpk"
    | "pbpk_translation"
    | "pbpk_field"
    | "docking"
    | "docking_kinome"
    | "leadlab"
    | "spectra"
    | "physorg"
    | "reactions"
    | "bench"
    | "compare"
    | "discovery"
    | "playground"
    | "agent"
    | "library"
    | "ocr"
    | "starter_deck"
    | "hash";
  smiles?: string;
  name?: string;
  domain?: DomainProfileId;
  librarySubView?: "library" | "harvest" | "notebook" | "alerts" | "datasets" | "assays" | "iuclid" | "qsar";
  hash?: string;
  compareItems?: { name: string; smiles: string }[];
  playgroundSeedId?: string;
  playgroundMutId?: string;
  agentPrompt?: string;
}

export interface GuidedLabStep {
  id: string;
  title: string;
  instruction: string;
  takeaway: string;
  action?: LabActionSpec;
}

export interface GuidedLab {
  id: string;
  title: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  domainTag: string;
  duration: string;
  summary: string;
  seedName: string;
  seedSmiles: string;
  steps: GuidedLabStep[];
}

export interface PlaygroundMutation {
  id: string;
  label: string;
  transformTag: string;
  mutatedName: string;
  mutatedSmiles: string;
  lessonTitle: string;
  whyExplanation: string;
}

export interface PlaygroundSeed {
  id: string;
  name: string;
  subtitle: string;
  domain: DomainProfileId;
  smiles: string;
  mutations: PlaygroundMutation[];
}

export interface AtlasCategoryMeta {
  id: string;
  label: string;
  description: string;
  keys: string[];
  example?: {
    label: string;
    smiles: string;
    name: string;
    target: "profiler" | "pbpk" | "docking" | "spectra" | "physorg" | "reactions" | "bench";
  };
}

export interface PlatformCapabilityItem {
  id: string;
  title: string;
  badge?: "New" | "Promoted" | "Upgraded";
  domains: ("agro" | "pharma")[];
  plainQuestion: string;
  plainOutcome: string;
  chemistEngine: string;
  highlights: string[];
  openAction: LabActionSpec;
  relatedLabId?: string;
}

export interface PlatformCapabilityStage {
  id: string;
  stepNum: string;
  title: string;
  subtitle: string;
  accent: "emerald" | "cyan" | "teal" | "amber" | "violet" | "indigo";
  items: PlatformCapabilityItem[];
}

export const PLATFORM_CAPABILITY_STAGES: PlatformCapabilityStage[] = [
  {
    id: "stage_explore",
    stepNum: "1",
    title: "Explore · General, Analytical & Bench Chemistry",
    subtitle: "Spectroscopy & chromatography QC, 3D quantum orbitals & chirality, organic reactions, and wet-lab pH/kinetics fitting",
    accent: "cyan",
    items: [
      {
        id: "cap_analytical_spectra",
        title: "Analytical & Spectra Workbench (IR · MS · NMR · HPLC)",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "Can I see a molecule's IR, Mass Spec, and NMR fingerprints, decode unknowns, or analyze real lab chromatograms?",
        plainOutcome: "Predicts IR/MS/NMR peaks with click-to-highlight atoms, animates 3D quantum IR vibrations, integrates uploaded JCAMP/mzML/HPLC files, checks NMR residual solvents, qNMR purity & regioisomers, and hosts the Mystery Molecule challenge.",
        chemistEngine: "RDKit SMARTS/symmetry NMR & MS isotope/fragmentation + GFN2-xTB --ohess 3D vibrations + SciPy JCAMP-DX/MGF/mzML/CSV peak integration + Fulmer 2010 solvent flagger, qNMR % w/w purity & ¹H/¹³C regioisomer ranker.",
        highlights: ["3D Quantum IR Motion", "NMR Solvent & qNMR", "Mystery Molecule Game"],
        openAction: { label: "Open Analytical & Spectra", type: "hash", hash: "#/mollab/spectra" },
      },
      {
        id: "cap_physorg_3d",
        title: "3D Physical Organic Workbench (Orbitals · Torsion · Chirality · Color)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Can I see 3D HOMO/LUMO orbitals, twist bonds through 0–360°, test mirror-image chirality, or see why molecules have color?",
        plainOutcome: "Visualizes live 3D quantum orbital lobes, conformational energy curves, R/S mirror-image overlap tests, and UV-Vis perceived colors.",
        chemistEngine: "GFN2-xTB --molden 3D Gaussian .cube orbitals + --ohess IR vibrations + 24-step MMFF94s/xTB dihedral PES + Kabsch mirror RMSD + Woodward-Fieser UV-Vis predictor.",
        highlights: ["3D HOMO/LUMO Cubes", "0–360° Torsion PES", "Mirror Lab & UV-Vis"],
        openAction: { label: "Open 3D Physical Organic", type: "hash", hash: "#/mollab/physorg" },
        relatedLabId: "lab_physorg_explore",
      },
      {
        id: "cap_reactions_lab",
        title: "Reactions & Reactivity Lab (Mix Reactants · Ertl IFG · Fukui)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "What happens if I mix these two molecules together—and which atom actually attacks which?",
        plainOutcome: "Simulates feasible organic couplings with Atom Economy % scores, decomposes Ertl functional groups, runs quantum Fukui matchmaker, and saves products straight to your Library & ELN.",
        chemistEngine: "36 RDKit ReactionSMARTS templates + 36-motif Ertl IFG algorithm + GFN2-xTB Klopman–Salem Fukui f⁻/f⁺ matchmaker + two-way Library/ELN write-back.",
        highlights: ["Mix Two Reactants", "Ertl IFG & Atom Economy", "Save to Library & ELN"],
        openAction: { label: "Open Reactions Lab", type: "hash", hash: "#/mollab/reactions" },
        relatedLabId: "lab_reactions_explore",
      },
      {
        id: "cap_bench_lab",
        title: "Bench, Equilibria & Wet-Lab Assays (ADME · Z' · TLC · DT50)",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "How do I fit raw wet-lab assays, plan a quick silica TLC plate, and push measured CLint, fup, Ki, SI/RF, DT50, and Koc straight back into MolLab?",
        plainOutcome: "Covers pH 0–14 microspecies, calibration LOD/LOQ, 4PL/MM/Arrhenius, buffers, a Virtual Silica TLC Plate simulator, plus Microsomal CLint, Caco-2/PAMPA, RED fup, 96-well Z' QC, Paired 4PL (SI/RF), Cheng–Prusoff/Morrison Ki, DSF ΔTm, and OECD 307/106/111 Env-Fate.",
        chemistEngine: "SciPy nonlinear curve fitting + hexane/EtOAc & DCM/MeOH silica Rf / ΔRf flash-column CV simulator + well-stirred liver CLint scaling + FOCUS χ² SFO/FOMC/DFOP + 1-click closed-loop handoff to Human PBPK overrides, Profiler Env-Fate anchors, GIS maps, and Library records.",
        highlights: ["Virtual Silica TLC Plate", "ADME → PBPK Override", "OECD 307/106/111 → GIS"],
        openAction: { label: "Open Bench & Wet-Lab", type: "hash", hash: "#/mollab/bench" },
        relatedLabId: "lab_bench_explore",
      },
    ],
  },
  {
    id: "stage_discover",
    stepNum: "2",
    title: "Discover · Find & Extract Leads",
    subtitle: "Fast IUPAC/image structure capture, ChEMBL/PubChem harvesting, wide-net screening, and automated patent ingestion",
    accent: "emerald",
    items: [
      {
        id: "cap_iupac_ocr",
        title: "OPSIN IUPAC & Image → SMILES OCR (MolScribe GPU)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Can I paste a systematic IUPAC name or screenshot of a 2D chemical drawing instead of typing SMILES?",
        plainOutcome: "Instantly converts systematic chemical names or clipboard/file images of 2D structures into verified molecules from the top bar, Home, Profiler, or Doc2Mol.",
        chemistEngine: "OPSIN systematic IUPAC parser (Web API + SQLite cache / local py2opsin auto-upgrade) + local RTX CUDA MolScribe Swin-Base image-to-graph OCR + optional Gemini Vision multi-structure fallback + RDKit canonicalization.",
        highlights: ["OPSIN IUPAC", "MolScribe GPU OCR", "Ctrl+V Image Anywhere"],
        openAction: { label: "Open Image → SMILES", type: "ocr" },
        relatedLabId: "lab_iupac_ocr_harvest",
      },
      {
        id: "cap_public_harvest_deck",
        title: "Public Harvest (ChEMBL / PubChem) & 37k Local Deck",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "How do I pull real agrochemical or drug compound series—or browse local reference libraries—without hunting SMILES one by one?",
        plainOutcome: "Harvests ready-to-screen compound sets from ChEMBL and PubChem into your active Project, or lets you browse 37,000+ offline reference structures with balanced Surprise Me picks.",
        chemistEngine: "10 curated ChEMBL + PubChem harvest presets + custom keyword/MW queries + bulk Project import + 37,456-row offline Starter Deck (HRAC/FRAC/IRAC, ApisTox, EFSA/ECOTOX, ChemDiv).",
        highlights: ["10 Harvest Presets", "37k Offline Deck", "1-Click Project Import"],
        openAction: { label: "Open Public Harvest", type: "library", librarySubView: "harvest" },
        relatedLabId: "lab_iupac_ocr_harvest",
      },
      {
        id: "cap_hit_discovery",
        title: "Wide-Net Hit Discovery Funnel & Live Blueprint",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "What known or similar molecules already exist—and how can I switch between Crop Protection & Human Pharma, preview every filter, and pick top trade-offs?",
        plainOutcome: "Includes a prominent Crop Protection | Human Pharma track switcher, a live Discovery Builder Blueprint explaining each run in plain English with removable pills, pre-filtered ChemDiv 33k, Active-Learning ranking, and an interactive Pareto frontier scatter.",
        chemistEngine: "Agro (30/280) & Pharma (30) starter pools + ChemDiv 33k cached MW/cLogP/TPSA & core SMARTS pre-filters + Doc2Mol FTO exclusion + Tier-2 In Planta / hERG / DILI / CNS MPO / EMA ERA gates + MaxMin-UCB Active Learning + Recharts Pareto Scatter.",
        highlights: ["Crop | Pharma Switcher", "Live Run Blueprint", "MaxMin-UCB & Pareto"],
        openAction: { label: "Open Hit Discovery", type: "discovery", domain: "agro_herbicide" },
        relatedLabId: "lab_activity_cliffs",
      },
      {
        id: "cap_literature_doc2mol",
        title: "Literature & Doc2Mol Patents",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "Can I extract chemical structures and assay tables straight out of a research paper or PDF patent?",
        plainOutcome: "Follows live chemistry news & peer-reviewed journals (Chemistry Pulse), and turns PDFs, 2D structure screenshots, PubMed abstracts, and Google Patents into clickable molecule series.",
        chemistEngine: "Chemistry Pulse (10 curated RSS/Atom + OpenAlex journal feeds with molecule spotting) + Doc2Mol multimodal extractor + Scan 2D Structure Image (MolScribe GPU / Gemini Vision) + OPSIN IUPAC & ChEMBL/PubMed/OpenAlex dossier.",
        highlights: ["Chemistry Pulse", "Patent Extraction", "2D Image OCR"],
        openAction: { label: "Open Literature & Patents", type: "hash", hash: "#/mollab/literature" },
        relatedLabId: "lab_activity_cliffs",
      },
    ],
  },
  {
    id: "stage_profile",
    stepNum: "3",
    title: "Profile & Safety · Regulatory & Alerts",
    subtitle: "Multi-lens ADMET profiling, environmental fate checks, and experimental data anchoring",
    accent: "cyan",
    items: [
      {
        id: "cap_5lens_profiler",
        title: "6-Lens Profiler & Safety",
        domains: ["agro", "pharma"],
        plainQuestion: "Is this molecule safe, absorbable, and free of red-flag chemical traps before we spend lab budget?",
        plainOutcome: "Grades drug/agro likeness, toxicity alerts, soil leaching, quantum electronics, and experimental anchors with a 2D Inspector Rail.",
        chemistEngine: "38-class ML + 3D USRCAT MoA + 44-endpoint GPU ADMET-AI + OECD QSAR Toolbox 4.9 + GFN2-xTB Quantum ESP + Dual-Audience View.",
        highlights: ["2D Sketch & Alerts", "GPU ADMET-AI", "GFN2-xTB Quantum ESP"],
        openAction: {
          label: "Open Profiler",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_acid_trapping",
      },
      {
        id: "cap_quantum_esp",
        title: "Quantum Electronics & 3D ESP (GFN2-xTB)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Which exact atom gets oxidized by plant/liver enzymes or breaks down in spray water and sunlight?",
        plainOutcome: "Paints a live 3D electrostatic surface colored red/blue with dipole arrow, UV photostability grade, and reactive hotspot pins.",
        chemistEngine: "Local GFN2-xTB v6.8.0 semi-empirical QM (+ ALPB water solvation & RDKit EHT fallback) → HOMO/LUMO gap, dipole |μ|, and Fukui f⁻ / f⁺ / f⁰.",
        highlights: ["3D ESP Surface", "Fukui f⁻ / f⁺ Hotspots", "UV Gap & ALPB Water"],
        openAction: {
          label: "Open Quantum & ESP",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_fix_liability",
      },
      {
        id: "cap_iuclid_provenance",
        title: "IUCLID 6 (.i6z) & OECD Provenance",
        domains: ["agro", "pharma"],
        plainQuestion: "Are these numbers computer guesses or backed by real regulatory GLP laboratory tests?",
        plainOutcome: "Tags every property as Measured Experimental vs. In Silico and lets lab truth override computer estimates.",
        chemistEngine: "OECD Harmonised Template (.i6z) OHT XML ingestion + Klimisch K1–K4 reliability gating + Predicted-vs-Measured anchoring.",
        highlights: ["IUCLID .i6z Parser", "Klimisch K1–K4", "Measured Anchors"],
        openAction: { label: "Open IUCLID Ingestion", type: "library", librarySubView: "iuclid" },
        relatedLabId: "lab_experimental_provenance",
      },
      {
        id: "cap_custom_smarts",
        title: "Custom Structural Alerts (SMARTS)",
        domains: ["agro", "pharma"],
        plainQuestion: "Can my team enforce our own banned chemical motifs or persistent 'forever-chemical' rules automatically?",
        plainOutcome: "Highlights problematic substructures in bright neon right inside the 2D drawing across every screen.",
        chemistEngine: "Live RDKit SMARTS compiler + PMT/TFA/AMES guardrails + instant SVG atom-bond highlighting across Profiler & Agent.",
        highlights: ["Live SMARTS Verify", "PFAS / TFA Traps", "Global Guardrails"],
        openAction: { label: "Open SMARTS Rules", type: "library", librarySubView: "alerts" },
        relatedLabId: "lab_fix_liability",
      },
    ],
  },
  {
    id: "stage_biokinetics",
    stepNum: "4",
    title: "Biokinetics & Field Lab · Test Tube to Farm",
    subtitle: "Whole-plant movement, in vitro-to-in planta diagnosis, crop safeners, and tank-mix agronomy",
    accent: "teal",
    items: [
      {
        id: "cap_pbpk_plant_human",
        title: "Plant & Human PBPK Simulation",
        domains: ["agro", "pharma"],
        plainQuestion: "Does a sprayed herbicide move down into weed roots—or in medicine, reach the right organ safely?",
        plainOutcome: "Plots hour-by-hour uptake, 6h rain wash-off survival, phloem vs. xylem routing, or multi-dose human organ curves, SC/IM depot dosing, FIH dose estimation, and virtual patient cohorts.",
        chemistEngine: "Kleier Phloem Index + Briggs Xylem TSCF + cuticle/rainfastness ODEs + 8-organ human PBPK (Oral/IV/SC/IM, Unbound Cu), 6-barrier In Vitro → Clinical, and Monte Carlo N=100 populations.",
        highlights: ["SC/IM & Unbound Cu", "FIH Clinical Dose", "Virtual Cohorts"],
        openAction: {
          label: "Open PBPK Studio",
          type: "pbpk",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_plant_biokinetics",
      },
      {
        id: "cap_invitro_inplanta",
        title: "In Vitro → In Planta Translation",
        badge: "New",
        domains: ["agro"],
        plainQuestion: "Why did a molecule crush the purified enzyme in a test tube, yet completely fail when sprayed on a live plant?",
        plainOutcome: "Pinpoints the #1 physical, leaf-wax, vacuole-trapping, or detox bottleneck—and proposes removable pro-herbicide masks.",
        chemistEngine: "6-barrier mechanistic cascade (crystal lockup, cuticle wax, vacuole/stroma trapping, CYP/GST/UGT NTSR, vascular flow, Cheng-Prusoff).",
        highlights: ["6-Barrier Diagnosis", "Pro-Herbicide Masking", "Paired SAR Sweep"],
        openAction: {
          label: "Open Translation Lab",
          type: "pbpk_translation",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_in_vitro_to_planta",
      },
      {
        id: "cap_crop_safeners",
        title: "Crop Safety & Herbicide Safeners",
        badge: "New",
        domains: ["agro"],
        plainQuestion: "Will this weed killer harm the cash crop (corn, rice, wheat), and can adding a safener protect the crop?",
        plainOutcome: "Compares crop vs. weed survival margin, NTSR detox immunity, and neighbor vapor-drift risk in plain terms.",
        chemistEngine: "Species CYP/GST/UGT induction simulator + safener pairing (Isoxadifen/Benoxacor) + vapor pressure ester drift estimator.",
        highlights: ["Safener Rescue", "NTSR Risk Check", "Low-Drift Esters"],
        openAction: {
          label: "Simulate Crop Safety",
          type: "pbpk_translation",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_crop_selectivity_and_drift",
      },
      {
        id: "cap_field_lab",
        title: "Field Lab: Tank Mix, Resistance, Soil & GIS",
        badge: "New",
        domains: ["agro"],
        plainQuestion: "What goes wrong on a real farm—hard well water, tank-mix clashes, multi-year weed resistance, groundwater plumes, or regional soil/weather shifts?",
        plainOutcome: "Models AMS water conditioning, auxin × ACCase antagonism, 15-season durability, -CF₃ → TFA soil leaching, and global GIS field trial sites on an interactive Leaflet map.",
        chemistEngine: "Hardness Ca²⁺/Mg²⁺ chelation + TSR/NTSR stochastic evolution + Rf/TFA plume + live ISRIC SoilGrids v2 / Open-Meteo / EFSA FOCUS Q10 DT50 + CSV/GeoJSON trial plots.",
        highlights: ["Hard-Water AMS", "15-Yr Durability", "GIS Trial Map"],
        openAction: {
          label: "Open Field Lab",
          type: "pbpk_field",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_field_agronomy_and_stewardship",
      },
    ],
  },
  {
    id: "stage_binding",
    stepNum: "5",
    title: "3D Binding & Resistance · Pocket Fit",
    subtitle: "Interactive 3D enzyme pockets, 2D atom-residue contact maps, and analog series comparison",
    accent: "amber",
    items: [
      {
        id: "cap_docking_poseview",
        title: "Pocket Docking · 3D-CNN, Pose Sanity & 2D PoseView",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "Does this molecule actually snap cleanly into the target enzyme pocket—and is the 3D geometry physically believable?",
        plainOutcome: "Combines Vina fit with Gnina-style 3D-CNN pose confidence, a PoseBusters-style 10-check 3D Pose Sanity Scorecard, metal anchors, and 2D residue contact maps.",
        chemistEngine: "28-target crystal library + PyTorch CUDA GPU Vina + Gnina-style Conv3d pose rescorer (Pose Confidence % & pKd) + PoseBusters-style 10-check geometry/clash audit + MMFF94 strain + 2D PoseView.",
        highlights: ["Gnina 3D-CNN", "10-Check Pose Sanity", "2D PoseView SVG"],
        openAction: {
          label: "Open Pocket Docking",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_docking_poseview_batch",
      },
      {
        id: "cap_pose_stability_md",
        title: "Pose Stability MD & ProLIF Interaction Barcode",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "When warmed up to real physiological temperature, does the docked molecule stay locked in the pocket—and which residue contacts persist?",
        plainOutcome: "Plays a multi-frame 3D trajectory movie with frame-by-frame RMSD & H-bond retention, a clickable ProLIF-style interaction barcode, and 1-click Wild-Type vs. Mutant comparison.",
        chemistEngine: "OpenMM 8.6 CUDA AMBER/SMIRNOFF simulation + ProLIF-style 6-family (M/S/H/P/X/C) contact persistence heatmap with click-to-jump playback + warm-up settle/wobble separation + WT vs. Mutant ΔRMSD.",
        highlights: ["OpenMM GPU Movie", "ProLIF MD Barcode", "WT vs. Mutant MD"],
        openAction: {
          label: "Open Pose Stability MD",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_tsr_resistance",
      },
      {
        id: "cap_batch_pocket_compare",
        title: "Batch Pocket Compare (Up to 10 Analogs)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Which of my 10 candidate variations fits the enzyme pocket best while staying physically relaxed?",
        plainOutcome: "Ranks your whole Working Set side-by-side against the reference benchmark and jumps to any 3D pose in 1 click.",
        chemistEngine: "Same-grid batch receptor docking + ΔBest vs. reference benchmark + strain-penalized ranking + ELN snapshot export.",
        highlights: ["10-Analog Series", "Ref Benchmark ΔBest", "1-Click 3D Jump"],
        openAction: {
          label: "Compare Series in 3D",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_docking_poseview_batch",
      },
      {
        id: "cap_pocket_finder",
        title: "Pocket Finder (Voronoi α-Spheres)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Where else on a target protein can a molecule bind—especially away from known field resistance mutations?",
        plainOutcome: "Scans the 3D protein surface to reveal both the main active site and unmutated side/allosteric pockets, then hands coordinates straight to Docking.",
        chemistEngine: "Voronoi α-sphere clustering + directional burial filter + catalytic metal & TSR-residue overlap + 1-click Vina grid handoff.",
        highlights: ["Allosteric Sites", "Avoids TSR Flag", "1-Click Dock"],
        openAction: {
          label: "Open Pocket Finder",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_tsr_resistance",
      },
      {
        id: "cap_pharmacophore_3d",
        title: "3D Pharmacophore & Scaffold Hopper",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Can I find a totally different core scaffold that keeps the same 3D key geometry my target protein recognizes?",
        plainOutcome: "Extracts 3D H-bond/aromatic/metal interaction spheres and overlays library candidates to spotlight clean scaffold hops.",
        chemistEngine: "RDKit 3D feature extraction + Kabsch rigid-body superposition + 2D Tanimoto scaffold-hop novelty scoring.",
        highlights: ["3D Spheres", "Kabsch Alignment", "Scaffold Hopping"],
        openAction: {
          label: "Open 3D Pharmacophore",
          type: "docking",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_docking_poseview_batch",
      },
      {
        id: "cap_tsr_cofolding",
        title: "TSR Mutant ΔΔG & Boltz-2 Co-Folding",
        domains: ["agro", "pharma"],
        plainQuestion: "If field weeds or fungi evolve a genetic mutation, will this active still bind—or lose all potency?",
        plainOutcome: "Simulates wild-type vs. mutant resistance fold-shift and prepares local GPU Boltz-2 full protein-ligand folding jobs.",
        chemistEngine: "Site-directed mutagenesis ΔΔG resistance scan + 8-target selectivity matrix + local CUDA GPU Boltz-2 YAML co-folding.",
        highlights: ["Mutant Fold-Shift", "8-Target Panel", "Local Boltz-2 GPU"],
        openAction: {
          label: "Run TSR Resistance",
          type: "docking",
          smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
          name: "Fluxapyroxad",
          domain: "agro_fungicide",
        },
        relatedLabId: "lab_tsr_resistance",
      },
      {
        id: "cap_alphafold_kinome",
        title: "AlphaFold Kinome Signaling (Ser/Thr)",
        badge: "New",
        domains: ["pharma"],
        plainQuestion: "When I inhibit a Ser/Thr kinase, which downstream phosphosites turn off—and which kinase drives a given site?",
        plainOutcome: "Maps proteome-wide pSer/pThr kinase-substrate cascades with calibrated confidence tiers, non-commercial CC BY-NC 4.0 attribution, and 1-click pocket docking.",
        chemistEngine: "Public AlphaFold DB Kinome REST API (24h SQLite cache, zero VRAM) + organism-calibrated ETD@10 tiers + pTyr abstention guardrails.",
        highlights: ["Zero-VRAM AFDB", "ETD@10 Tiers", "Ser/Thr Only"],
        openAction: {
          label: "Open Kinome Explorer",
          type: "docking_kinome",
        },
        relatedLabId: "lab_pharma_kinase_resistance",
      },
    ],
  },
  {
    id: "stage_optimize",
    stepNum: "6",
    title: "Optimize & ML · Custom Models & Analogs",
    subtitle: "Scaffold-validated machine learning, analog side-by-side matrices, and evolutionary lead design",
    accent: "violet",
    items: [
      {
        id: "cap_qsar_studio",
        title: "QSAR & ML Models, Hygiene Audit & Active Learning",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "Can MolLab audit my training CSV for leakage, learn reliably from lab measurements, and suggest which untested molecules to make next?",
        plainOutcome: "Runs an 8-point dataset hygiene check before training, grades custom predictors with plain-English uncertainty warnings, and picks diverse explore/exploit next batches.",
        chemistEngine: "ChemLint-style 8-point hygiene & stereoisomer-leakage auditor + Murcko Scaffold GroupKFold CV + split-conformal 90% CI + BoFire-style MaxMin-UCB Active-Learning next-batch picker.",
        highlights: ["8-Point Hygiene Audit", "MaxMin-UCB Next Batch", "Scaffold-CV Honest Score"],
        openAction: { label: "Open QSAR & ML Models", type: "library", librarySubView: "qsar" },
        relatedLabId: "lab_experimental_qsar",
      },
      {
        id: "cap_leadlab_compare",
        title: "Lead Lab, Synthesis & Analog Matrix",
        domains: ["agro", "pharma"],
        plainQuestion: "How do I evolve a flawed hit into a cleaner candidate—and verify a chemist can actually synthesize it?",
        plainOutcome: "Scores multi-parameter trade-offs (Pareto frontier), evolves regulatory-safe analogs, and sketches step-by-step synthesis.",
        chemistEngine: "Pareto MPO fitness + evolutionary analog generator + retrosynthetic route planner + side-by-side Analog Matrix.",
        highlights: ["Pareto MPO", "Retrosynthesis", "Analog Matrix"],
        openAction: {
          label: "Open Lead Lab",
          type: "leadlab",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
        relatedLabId: "lab_activity_cliffs",
      },
    ],
  },
  {
    id: "stage_workspace",
    stepNum: "7",
    title: "Workspace Memory & AI · Decisions & Recall",
    subtitle: "Persistent Electronic Lab Notebook, tool-grounded Autonomous Agent, and PDF reporting",
    accent: "indigo",
    items: [
      {
        id: "cap_lab_notebook",
        title: "Computational Lab Notebook (ELN)",
        badge: "New",
        domains: ["agro", "pharma"],
        plainQuestion: "Where do we save findings, attach chemical structures, and keep track of hypotheses validated or ruled out?",
        plainOutcome: "Provides a dedicated project notebook with 1-click verdict capture from any page, molecule cards, Biomed Semantic Search, and clean PDF Project Books.",
        chemistEngine: "Multi-molecule RDKit SVG snapshots + 12 ELN templates + Biomed Semantic Search (embeddinggemma-biomed) + Draft/Hypothesis/Validated/Refuted/Decision tracking + Markdown & Print export.",
        highlights: ["12 ELN Templates", "Biomed Semantic", "Project Book PDF"],
        openAction: { label: "Open Lab Notebook", type: "library", librarySubView: "notebook" },
        relatedLabId: "lab_eln_ai_recall",
      },
      {
        id: "cap_discovery_agent",
        title: "43-Tool Discovery Agent & MCP Server",
        badge: "Upgraded",
        domains: ["agro", "pharma"],
        plainQuestion: "Can an AI assistant run real calculations across these engines, connect to external AI clients via MCP, and remember what our team already logged?",
        plainOutcome: "Plans multi-step chemistry analyses using 43 real local tools, searches your saved ELN entries, and exposes MolLab directly to Claude Desktop, Cursor, or Antigravity via MCP.",
        chemistEngine: "43 live tools (RDKit, ADMET-AI, EPA CompTox / CTX API, Docking, PoseBusters Sanity, ProLIF MD Barcode, TSR ΔΔG, AlphaFold Kinome Ser/Thr, QSAR Hygiene/Active Learning, In Planta, Safeners, Field Lab, GIS 8-Site Trials, Pharma PK, Spectra/NMR/qNMR, PhysOrg CIP/UV-Vis, Reactions/IFG, Bench/TLC, OPSIN IUPAC, MolScribe OCR, Chemistry Pulse, Retrosynthesis & search_lab_notebook) + POST /mcp JSON-RPC 2.0 & stdio MCP Server.",
        highlights: ["43 Live Tools", "MCP Server (/mcp)", "ELN Memory Recall"],
        openAction: {
          label: "Open Discovery Agent",
          type: "agent",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
          agentPrompt:
            "Search our Lab Notebook for active hypotheses, then evaluate 2,4-D plant translation bottlenecks and soil leaching durability.",
        },
        relatedLabId: "lab_eln_ai_recall",
      },
      {
        id: "cap_dossier_exports",
        title: "Executive Dossier PDF & Portable Packs",
        domains: ["agro", "pharma"],
        plainQuestion: "How do I share a polished summary report of our top candidate and working cohort with colleagues outside this app?",
        plainOutcome: "Generates an Executive Dossier PDF from any screen and bundles Working Set molecules for external CADD, CRO, or regulatory teams.",
        chemistEngine: "Executive Dossier PDF with Experimental Evidence & Provenance Legend + CRO/CADD/FOCUS ZIP bundles + static offline Portable Demo.",
        highlights: ["Executive Dossier PDF", "FOCUS/CRO ZIPs", "Offline Portable"],
        openAction: { label: "Open Home & Dossier", type: "hash", hash: "#/mollab/home" },
      },
    ],
  },
];

export const GUIDED_LABS: GuidedLab[] = [
  {
    id: "lab_acid_trapping",
    title: "Acid Trapping & Plant Mobility (Phloem vs. Xylem)",
    level: "Beginner",
    domainTag: "Crop Protection · Mobility",
    duration: "5 min",
    summary:
      "Discover why weakly acidic herbicides travel downward to weed roots in the phloem, while neutral lipophilic actives stay in xylem transpiration streams.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "acid_1",
        title: "Profile 2,4-D in Profiler & Safety",
        instruction:
          "Open 2,4-D in Profiler → 1 · Envelope and check its top Crop Protection Envelope badge ('Ambimobile / Phloem-Mobile Acid') and pH-dependent LogD drop from apoplast pH to alkaline phloem sap.",
        takeaway:
          "Weak acids (pKa ~3–5) stay neutral enough to cross membranes out of the acidic apoplast (pH 5.5), then ionize inside alkaline phloem sap (pH 8) and become 'ion-trapped' so they move downward to growing roots.",
        action: {
          label: "Open 2,4-D in Profiler",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
      {
        id: "acid_2",
        title: "Compare Phloem Acid vs. Strobilurin in Analog Matrix",
        instruction:
          "Put 2,4-D side-by-side against neutral Azoxystrobin in Analog Matrix and watch the Mobility, Koc, and TPSA columns.",
        takeaway:
          "2,4-D has low Koc (mobile in soil water, watch leaching) and acid-trapped phloem movement, whereas higher-LogP neutral Azoxystrobin sticks stronger to soil organic carbon and moves mainly acropetally in xylem.",
        action: {
          label: "Compare 2,4-D vs. Azoxystrobin",
          type: "compare",
          domain: "agro_herbicide",
          compareItems: [
            { name: "2,4-D (Acid)", smiles: "O=C(O)COc1ccc(Cl)cc1Cl" },
            { name: "Azoxystrobin (Neutral)", smiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1" },
          ],
        },
      },
      {
        id: "acid_3",
        title: "Mask the Acid as a Methyl Ester in Mutate & Learn",
        instruction:
          "Click to swap 2,4-D's carboxylic acid (-COOH) for a methyl ester (-COOCH3) and see cLogP jump while phloem ion trapping disappears.",
        takeaway:
          "Formulating acids as lipophilic esters accelerates cuticular penetration across waxy leaves, after which leaf esterases cleave the ester back into the active phloem-mobile free acid inside the plant!",
        action: {
          label: "Try Esterification in Playground",
          type: "playground",
          playgroundSeedId: "seed_24d",
          playgroundMutId: "24d_ester",
        },
      },
    ],
  },
  {
    id: "lab_fix_liability",
    title: "Spot & Fix a Toxic Functional Group Liability",
    level: "Intermediate",
    domainTag: "Safety & Structural Alerts",
    duration: "6 min",
    summary:
      "Pinpoint which exact atoms on Mesotrione trigger structural alerts and ADMET flags, then swap the culprit group and watch the risk profile improve.",
    seedName: "Mesotrione",
    seedSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    steps: [
      {
        id: "fix_1",
        title: "Inspect Structural Alerts & High Concern Badges",
        instruction:
          "Profile Mesotrione in Profiler → 3 · Safety & ADMET and inspect the highlighted atoms in the 2D card plus the Alerts panel to see which functional groups drive genotoxicity / reactive flags.",
        takeaway:
          "Aromatic nitro (-NO2) groups can undergo nitroreduction to mutagenic nitroso/hydroxylamine species, making them prime candidates for medicinal/agro bioisosteric replacement.",
        action: {
          label: "Inspect Mesotrione Alerts",
          type: "profiler",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "fix_2",
        title: "Replace the Aromatic Nitro (-NO2 → -CN) in Playground",
        instruction:
          "Test swapping Mesotrione's ortho-nitro group for an electron-withdrawing nitrile (-CN) or chloro (-Cl) group inside Mutate & Learn.",
        takeaway:
          "Both -CN and -Cl preserve the strong electron-withdrawing effect needed to keep the benzoyl-cyclohexanedione pKa acidic (for HPPD chelation & phloem mobility) while eliminating the aromatic nitro structural alert.",
        action: {
          label: "Test -NO2 → -CN Swap",
          type: "playground",
          playgroundSeedId: "seed_mesotrione",
          playgroundMutId: "meso_cn",
        },
      },
      {
        id: "fix_3",
        title: "Ask Discovery Agent for a Synthesis-Aware Redesign",
        instruction:
          "Hand Mesotrione to the Discovery Agent in Learning Mode to run atom occlusion and suggest cleaner HPPD triketone analogs.",
        takeaway:
          "Combining causal atom-level attribution with functional-group intuition turns black-box toxicity probabilities into actionable synthetic hypotheses.",
        action: {
          label: "Ask Agent to Diagnose Mesotrione",
          type: "agent",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          agentPrompt:
            "Diagnose why Mesotrione flags Alerts and DILI/genotox signals, pinpoint the atoms driving risk, and propose 2 cleaner ortho-substituted HPPD triketone replacements to compare.",
        },
      },
      {
        id: "fix_4",
        title: "Test a Custom SMARTS Structural Rule Live",
        instruction:
          "Open Library → Custom Structural Alerts (SMARTS), click a Quick-Try Template (Sulfonylurea, PFAS -OCF2-, or Acylhydrazone), and inspect the highlighted atoms in Live SMARTS Substructure Preview.",
        takeaway:
          "Custom SMARTS rules execute automatically across Profiler, Hit Discovery, and the Agent—letting chemists encode team-specific chemotype or regulatory red lines in seconds.",
        action: {
          label: "Open Custom SMARTS Alerts",
          type: "library",
          librarySubView: "alerts",
        },
      },
    ],
  },
  {
    id: "lab_env_fate",
    title: "Environmental Fate, Leaching & Degradate Traps",
    level: "Intermediate",
    domainTag: "Fate & Regulatory (EU/US/BR)",
    duration: "6 min",
    summary:
      "Explore how application rate, soil pH, vegetative buffer strips, and persistent TFA/triazole degradates determine whether an active passes environmental screening.",
    seedName: "Fluxapyroxad",
    seedSmiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)(F)F)n1",
    steps: [
      {
        id: "fate_1",
        title: "Check 2,4-D vs. Mesotrione Soil Mobility & GUS",
        instruction:
          "Open Mesotrione in Profiler → 4 · Fate & Reg and move the Application Rate (g/ha) and Buffer Zone (m) sliders in the Tier-1 RQ simulator.",
        takeaway:
          "Gustafson GUS combines soil half-life (DT50) and sorption (log Koc): soluble or persistent molecules with GUS > 2.8 leach into groundwater unless mitigated by lower rates or buffer zones.",
        action: {
          label: "Profile Mesotrione Fate",
          type: "profiler",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "fate_2",
        title: "Spot a Persistent PFAS / TFA Precursor Motif",
        instruction:
          "Profile Fluxapyroxad (or a -CF3 analog in the Playground) and notice how CLP PMT/vPvM and -CF3/triazole checks flag persistent mobile degradate risk.",
        takeaway:
          "Modern EU CLP and EFSA reviews flag aliphatic -CF3 / pyrazole-CF3 groups that can mineralize to trifluoroacetic acid (TFA), a hyper-persistent and mobile groundwater contaminant.",
        action: {
          label: "Inspect Fluxapyroxad Degradate Risk",
          type: "profiler",
          smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
          name: "Fluxapyroxad",
          domain: "agro_fungicide",
        },
      },
      {
        id: "fate_3",
        title: "Simulate What Adding a -CF3 Group Does to LogP & Reg Gates",
        instruction:
          "Use Mutate & Learn on 2,4-D to swap 4-Cl for 4-CF3 and compare lipophilicity, Koc, and regulatory precursor flags.",
        takeaway:
          "Aromatic/heteroaromatic -CF3 raises lipophilicity and metabolic stability—great for potency, but you must weigh EU PMT/TFA groundwater scrutiny early in hit selection.",
        action: {
          label: "Test +CF3 Trade-Off in Playground",
          type: "playground",
          playgroundSeedId: "seed_24d",
          playgroundMutId: "24d_cf3",
        },
      },
    ],
  },
  {
    id: "lab_tsr_resistance",
    title: "Outsmarting Target-Site Resistance (3D Docking & ΔΔG)",
    level: "Advanced",
    domainTag: "3D Docking · Resistance",
    duration: "5 min",
    summary:
      "Dock agro actives into crystal pockets and scan known weed/fungal point mutations to see why single-residue changes cause huge field potency drops.",
    seedName: "Fluxapyroxad",
    seedSmiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
    steps: [
      {
        id: "tsr_1",
        title: "Dock Fluxapyroxad in Fungal SDHI Complex II (2FBW)",
        instruction:
          "Open Docking & Co-Fold, select 2FBW (SDHI Complex II · FRAC 7), and run Rigid Vina Docking to inspect its 3D binding pose and ΔG (kcal/mol).",
        takeaway:
          "Ligand Efficiency (LE = −ΔG / N_heavy) helps distinguish compact, high-quality pocket fits (≥ 0.30 kcal/mol per heavy atom) from oversized hydrophobic binders.",
        action: {
          label: "Dock Fluxapyroxad in 3D",
          type: "docking",
          smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
          name: "Fluxapyroxad",
          domain: "agro_fungicide",
        },
      },
      {
        id: "tsr_2",
        title: "Run WT vs. Mutant TSR Resistance Scan",
        instruction:
          "Inside Docking & Co-Fold, use the Target-Site Resistance Mutant Scan button to mutate pocket residues (e.g. SdhB His272Tyr) and read ΔΔG.",
        takeaway:
          "A +1.4 kcal/mol loss in binding energy (positive ΔΔG) translates to roughly a 10× loss in Kd/IC50—explaining how a single amino acid substitution breaks field control.",
        action: {
          label: "Open Docking Resistance Scan",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_oral_pk",
    title: "Oral PK, Food Effects & Drug-Drug Interactions (PBPK)",
    level: "Beginner",
    domainTag: "Pharmacokinetics · PBPK",
    duration: "5 min",
    summary:
      "Build hands-on intuition for Cmax, Tmax, AUC, half-life, and why food or CYP inhibitors dramatically reshape plasma concentration curves.",
    seedName: "Ibuprofen",
    seedSmiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    steps: [
      {
        id: "pk_1",
        title: "Inspect Ibuprofen Baseline Plasma & Organ Curves",
        instruction:
          "Open Ibuprofen in PBPK Simulator and click 'Auto' on MTC (ng/mL) to highlight the shaded therapeutic window (MEC to MTC).",
        takeaway:
          "As a rule of thumb, ~97% of a drug is eliminated after 5 half-lives (5 × t1/2). Dosing intervals (QD vs. BID vs. TID) balance keeping Cmin > MEC without pushing Cmax > MTC.",
        action: {
          label: "Open Ibuprofen in PBPK",
          type: "pbpk",
          smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
          name: "Ibuprofen",
          domain: "pharma",
        },
      },
      {
        id: "pk_2",
        title: "Trigger a CYP Inhibitor Drug-Drug Interaction",
        instruction:
          "Set 'DDI Co-Medication' to 'Strong CYP Inhibitor (0.2x CL)' and observe the AUC Fold-Change and Cmax Fold-Change banner.",
        takeaway:
          "Blocking hepatic CYP clearance slows elimination (longer t1/2, higher AUC), which can push a previously safe dose above the toxicity ceiling (MTC).",
        action: {
          label: "Switch to Pharma PBPK",
          type: "pbpk",
          smiles: "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
          name: "Caffeine",
          domain: "pharma",
        },
      },
      {
        id: "pk_3",
        title: "Compare Polarity vs. Clearance in Mutate & Learn",
        instruction:
          "Test hydroxylating Ibuprofen's isobutyl tail (mimicking its main CYP2C9 metabolite) in the Playground and see how TPSA and LogP drop.",
        takeaway:
          "Phase I CYP oxidation adds -OH groups to make lipophilic drugs water-soluble so the kidneys can clear them cleanly.",
        action: {
          label: "Test CYP Hydroxylation in Playground",
          type: "playground",
          playgroundSeedId: "seed_ibuprofen",
          playgroundMutId: "ibu_oh",
        },
      },
    ],
  },
  {
    id: "lab_activity_cliffs",
    title: "Scaffold Hops, Pareto Trade-Offs & Conformal QSAR",
    level: "Intermediate",
    domainTag: "Discovery & SAR",
    duration: "5 min",
    summary:
      "Learn how Bemis-Murcko cores prevent tunnel vision, why Pareto frontiers beat single-metric ranking, and how Conformal 90% intervals express model uncertainty.",
    seedName: "Azoxystrobin",
    seedSmiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
    steps: [
      {
        id: "sar_1",
        title: "Build a Screen with the Track Switcher & Live Blueprint",
        instruction:
          "Open Hit Discovery, toggle between Crop Protection and Human Pharma right under the funnel header, pick a Mission Preset, and read the live Discovery Builder Blueprint sentence and removable pills before hitting Run Wide-Net Screen.",
        takeaway:
          "The Discovery Builder translates technical filters (SMARTS, hERG, CNS MPO, PMT/vPvM, Active Learning) into a plain-English run summary so you always know what pools and knock-out rules will run.",
        action: {
          label: "Open Hit Discovery",
          type: "discovery",
          domain: "agro_herbicide",
        },
      },
      {
        id: "sar_2",
        title: "Inspect Pareto Frontier & Matched Molecular Pairs",
        instruction:
          "Open Analog Matrix across benchmark compounds and inspect the green Pareto-optimal dots in the Pareto Frontier Explorer.",
        takeaway:
          "Multi-parameter optimization rarely maximizes everything at once: Pareto-optimal compounds sit on the efficient frontier where improving one property (say potency or Koc) requires trading off another (like cLogP or F%).",
        action: {
          label: "Open Analog Matrix Benchmarks",
          type: "compare",
          domain: "agro_herbicide",
          compareItems: [
            { name: "Mesotrione", smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1" },
            { name: "2,4-D", smiles: "O=C(O)COc1ccc(Cl)cc1Cl" },
            { name: "Azoxystrobin", smiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1" },
            { name: "Fluxapyroxad", smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1" },
          ],
        },
      },
      {
        id: "sar_3",
        title: "Pick Winners with the Hit Discovery Pareto Scatter",
        instruction:
          "In Hit Discovery → Campaign Results, switch the view toggle from Table/Cards to Pareto, choose X/Y axes (e.g., Patent Novelty or In Planta vs. Composite/QSAR), hover dots to inspect dark 2D structures, and click Select Pareto Frontier to send top trade-offs to Compare or Batch Dock.",
        takeaway:
          "Clicking dots directly on the Pareto scatter syncs with the batch toolbar—letting you turn a 30–80 hit screen into a diverse, high-value shortlist in seconds.",
        action: {
          label: "Open Hit Discovery Pareto",
          type: "discovery",
          domain: "pharma",
        },
      },
    ],
  },
  {
    id: "lab_experimental_provenance",
    title: "Experimental Evidence vs. In Silico Models (IUCLID + OECD)",
    level: "Intermediate",
    domainTag: "Regulatory Provenance",
    duration: "6 min",
    summary:
      "Distinguish verified Klimisch 1–2 IUCLID (.i6z) and OECD Toolbox lab records from QSAR predictions, and anchor Environmental Fate simulators to measured data.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "prov_1",
        title: "Inspect IUCLID 6 (.i6z) OHT Endpoint Records",
        instruction:
          "Open Library → IUCLID Dossiers (.i6z), review the built-in Sample 2,4-D archive (9 OHT studies), and compare EXPERIMENTAL · IUCLID rows against CALC / QSAR rows.",
        takeaway:
          "Not everything inside a regulatory dossier is a wet-lab experiment—tagging OHT studyResultType and Klimisch reliability (K1–K4) prevents QSAR models from masquerading as measured truth.",
        action: {
          label: "Open IUCLID Dossiers",
          type: "library",
          librarySubView: "iuclid",
        },
      },
      {
        id: "prov_2",
        title: "Compare Predicted vs. Measured in Profiler Safety & ADMET",
        instruction:
          "Open 2,4-D in Profiler → 3 · Safety & ADMET and inspect Experimental & IUCLID Provenance alongside the OECD QSAR Toolbox 4.9 profilers.",
        takeaway:
          "Comparing Predicted vs. Measured Log Kow, Soil DT50, and Daphnia EC50 side-by-side exposes exactly where generic in silico assumptions diverge from real regulatory studies.",
        action: {
          label: "Inspect 2,4-D Provenance",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
      {
        id: "prov_3",
        title: "Toggle Measured Anchors in Environmental Fate",
        instruction:
          "Switch to Profiler → 4 · Fate & Reg on 2,4-D and toggle 'Measured Anchors' ON vs. OFF to watch Soil DT50 (10.0 d measured vs. 19.1 d in silico) and GUS leaching recalculate live.",
        takeaway:
          "Measured-Anchored Mode preserves full Risk Quotient and FOCUS/EPA buffer simulation while grounding critical fate constants in Klimisch 1–2 experimental measurements.",
        action: {
          label: "Test Measured Anchors on 2,4-D",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_experimental_qsar",
    title: "Build & Stress-Test an Experimental QSAR Model (Scaffold CV)",
    level: "Advanced",
    domainTag: "QSAR & Machine Learning",
    duration: "7 min",
    summary:
      "Pull Klimisch 1–2 experimental rows from IUCLID and OECD Toolbox, benchmark multiple molecular featurizers under Murcko Scaffold CV, and deploy the model in Hit Discovery.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "qsar_1",
        title: "Load Experimental Rows & Run Auto-Featurizer Benchmark",
        instruction:
          "Open QSAR & ML Models in the sidebar, verify the auto-loaded Experimental (IUCLID / OECD) Log Kow rows, and run Benchmark & Train Best QSAR under Murcko Scaffold CV.",
        takeaway:
          "Random cross-validation often inflates accuracy when near-identical analogs sit in both train and test folds; Murcko Scaffold CV measures whether your model generalizes to unseen cores.",
        action: {
          label: "Open QSAR & ML Models",
          type: "library",
          librarySubView: "qsar",
        },
      },
      {
        id: "qsar_2",
        title: "Check Dual-Audience Verdict, 90% CI & Top Drivers",
        instruction:
          "In the QSAR & ML Models inspector, toggle Dual View / Plain English / Chemist Detail, inspect Random vs. Scaffold CV R², and test both In-Domain and Out-of-Domain queries.",
        takeaway:
          "Applicability Domain Tanimoto similarity and split-conformal 90% prediction intervals tell you when to trust a QSAR score—and warn clearly when a molecule is too unfamiliar.",
        action: {
          label: "Inspect Model & Health Verdict",
          type: "library",
          librarySubView: "qsar",
        },
      },
      {
        id: "qsar_3",
        title: "Deploy the Model inside Hit Discovery → Local QSAR Scoring",
        instruction:
          "Open Hit Discovery, select your saved model under Column 3 (Local QSAR Scoring), click MMP Cliffs for R-group potency shifts, and run a Wide-Net screen.",
        takeaway:
          "Closing the loop between curated Klimisch 1–2 experimental data, scaffold-validated QSAR models, and wide-net screening keeps virtual hit triage anchored in reality.",
        action: {
          label: "Score Hits with QSAR",
          type: "discovery",
          domain: "agro_herbicide",
        },
      },
      {
        id: "qsar_4",
        title: "Audit Dataset Hygiene & Pick Next Active-Learning Batch",
        instruction:
          "Inside QSAR & ML Models, open the Hygiene & Active Learning tab to run the 8-point dataset leakage audit (conflicting duplicates, flat InChIKey stereoisomers, activity cliffs) and score a candidate pool with the MaxMin-UCB next-batch picker.",
        takeaway:
          "Fixing duplicate/stereoisomer leakage before training prevents inflated CV scores, while balancing exploit (predicted potency) and explore (uncertainty + diversity) maximizes learning per wet-lab assay.",
        action: {
          label: "Open Hygiene & Active Learning",
          type: "library",
          librarySubView: "qsar",
        },
      },
    ],
  },
  {
    id: "lab_plant_biokinetics",
    title: "Foliar Spray, Rainfastness & Plant Biokinetics",
    level: "Beginner",
    domainTag: "Agro Plant Biokinetics",
    duration: "5 min",
    summary:
      "Simulate Briggs xylem translocation, Kleier phloem acid trapping, cuticular wax penetration, and rain wash-off sensitivity for foliar vs. soil agrochemicals.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "plant_1",
        title: "Simulate Foliar Spray & 6h Rain Wash-off on 2,4-D",
        instruction:
          "Open 2,4-D in PBPK & Biokinetics → Plant Biokinetics and click Simulate Plant PK to inspect Briggs TSCF, Kleier Phloem Index, and the 6h rainfall wash-off drop.",
        takeaway:
          "Weak acids like 2,4-D achieve strong systemic phloem translocation (Kleier trapping), while rainfall timing before full cuticular penetration directly limits foliar bioavailability.",
        action: {
          label: "Simulate 2,4-D Plant PK",
          type: "pbpk",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
      {
        id: "plant_2",
        title: "Contrast Phloem-Mobile Acid vs. Xylem-Only Azoxystrobin",
        instruction:
          "Run Azoxystrobin in Plant Biokinetics (and try switching Tank Adjuvant to MSO / Surfactant) to compare phloem sink vs. xylem sap partitioning.",
        takeaway:
          "Neutral lipophilic fungicides travel mostly upward with water in the xylem transpiration stream and rarely redistribute downward to roots—making leaf coverage critical.",
        action: {
          label: "Simulate Azoxystrobin Plant PK",
          type: "pbpk",
          smiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
          name: "Azoxystrobin",
          domain: "agro_fungicide",
        },
      },
      {
        id: "plant_3",
        title: "See Why Pro-Herbicide Esters Boost Leaf Entry",
        instruction:
          "Open Mutate & Learn on 2,4-D (-COOH → -COOCH3) to inspect how esterification raises cLogP across waxy leaf cuticles before cellular esterases release the active acid.",
        takeaway:
          "Pro-herbicide esters solve the foliar penetration vs. phloem mobility paradox: lipophilic outside the cuticle for rainfast uptake, anionic inside the plant for systemic transport.",
        action: {
          label: "Test Pro-Herbicide Ester Swap",
          type: "playground",
          playgroundSeedId: "seed_24d",
          playgroundMutId: "24d_ester",
        },
      },
    ],
  },
  {
    id: "lab_in_vitro_to_planta",
    title: "Closing the In Vitro → In Planta Gap",
    level: "Intermediate",
    domainTag: "Agro Translation · Organelle PK",
    duration: "6 min",
    summary:
      "Investigate why nanomolar enzyme inhibitors fail in whole plants using the 6-Barrier Translation Diagnostic, Subcellular Ion-Trapping Map, and Paired Series Drop-Off Analyzer.",
    seedName: "2,4-D Ethyl Ester",
    seedSmiles: "CCOC(=O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "trans_1",
        title: "Diagnose a Weak-Base Vacuole Trap",
        instruction:
          "Launch the Translation Workbench on the Basic Amine Analog (a strong enzyme hit with an aliphatic amine) and inspect its Subcellular Map.",
        takeaway:
          "Aliphatic weak bases get protonated inside the acidic plant vacuole (pH 5.2, ~70% of cell volume), leaving little free inhibitor inside the alkaline chloroplast stroma (pH 8.0).",
        action: {
          label: "Open Vacuole Trap in Translation Workbench",
          type: "pbpk_translation",
          smiles: "CN(C)CCOc1ccc(-c2nc3ccccc3[nH]2)cc1",
          name: "Basic Amine Target Analog (Vacuole Trap)",
          domain: "agro_herbicide",
        },
      },
      {
        id: "trans_2",
        title: "Watch a Pro-Herbicide Ester Unlock the Leaf Cuticle",
        instruction:
          "Diagnose 2,4-D Ethyl Ester in the Translation Workbench to watch carboxylesterase bioactivation cleave the ester and boost internal target delivery.",
        takeaway:
          "Pro-herbicide esters bypass polar cuticular exclusion outside the leaf and liberate the phloem- and organelle-trapped weak acid inside living cells.",
        action: {
          label: "Diagnose 2,4-D Ethyl Ester Pro-Herbicide",
          type: "pbpk_translation",
          smiles: "CCOC(=O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D Ethyl Ester",
          domain: "agro_herbicide",
        },
      },
      {
        id: "trans_3",
        title: "Find the #1 Bottleneck Across a Paired SAR Series",
        instruction:
          "Switch to Series Drop-Off Analyzer inside the Translation Workbench and click Load Curated 8-Pair Benchmark to see how barrier correlations pinpoint translation failures.",
        takeaway:
          "Pairing enzyme pIC50 with greenhouse pED50 across a matched analog series reveals systematically whether wax lock-up, vacuolar trapping, or CYP/GST/UGT detox explains the gap.",
        action: {
          label: "Open Series Drop-Off Analyzer",
          type: "pbpk_translation",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_crop_selectivity_and_drift",
    title: "Crop Safety, Safeners & Low-Drift Pro-Herbicides",
    level: "Intermediate",
    domainTag: "Agro Selectivity · Formulation Safety",
    duration: "6 min",
    summary:
      "Use the Crop vs. Weed Selectivity Simulator and Pro-Mask & Drift Lab to test how crop CYP/GST safeners widen the safe spray window and how heavier ester caps prevent off-target vapor drift.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "sel_1",
        title: "Rescue Corn Safety With a GST/CYP Safener",
        instruction:
          "Open the Translation Workbench → 2. Crop vs. Weed & Safener, load the Chloro-Phenol GST Hit in Corn vs. Giant Foxtail without a safener, then apply Benoxacor to watch crop injury drop.",
        takeaway:
          "Herbicide safeners selectively induce crop GST and CYP detox enzymes, cutting crop half-life and injury without rescuing susceptible weeds.",
        action: {
          label: "Test Crop Safety on GST Hit",
          type: "pbpk_translation",
          smiles: "Oc1ccc(Cl)c(NC(=O)CCl)c1",
          name: "GST/UGT-Labile Chloro-Phenol Hit",
          domain: "agro_herbicide",
        },
      },
      {
        id: "sel_2",
        title: "Contrast Susceptible vs. NTSR Resistant Blackgrass",
        instruction:
          "Compare Mesotrione in Corn against Giant Foxtail vs. Blackgrass (Multi-NTSR Resistant) to see elevated weed CYP/GST detox collapse weed control.",
        takeaway:
          "Metabolic NTSR resistance turns a weed's detox enzymes into crop-like protection, erasing the selectivity window even if the target enzyme isn't mutated.",
        action: {
          label: "Compare NTSR Blackgrass Selectivity",
          type: "pbpk_translation",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "sel_3",
        title: "Pick a Low-Drift 2,4-D Ester Cap",
        instruction:
          "Switch to 3. Pro-Mask & Drift Lab on 2,4-D Free Acid and inspect why 2-Butoxyethyl Ester beats volatile Methyl/Ethyl esters on vapor drift while maximizing leaf entry.",
        takeaway:
          "Glycol ether and heavy branched esters slash vapor pressure into the Low-Drift tier (<2 mPa) while preserving fast cuticular uptake and intracellular cleavage.",
        action: {
          label: "Run Pro-Mask & Drift Screen on 2,4-D",
          type: "pbpk_translation",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_field_agronomy_and_stewardship",
    title: "Formulation, Field Resistance & Soil Leaching",
    level: "Intermediate",
    domainTag: "Field Lab · Tank Mix, Stewardship & Groundwater",
    duration: "6 min",
    summary:
      "Step outside the greenhouse into real farm fields: rescue hard-water chelation with AMS, spot auxin + ACCase tank-mix antagonism, compare multi-season TSR/NTSR durability, and track -CF₃ → TFA groundwater plumes.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "field_1",
        title: "Rescue Hard-Water Spray Loss With AMS",
        instruction:
          "Open Field Lab → Formulation & Tank Mix, click '2,4-D Acid in Hard Water (600 ppm, No AMS)', and compare it against '+ AMS Conditioner' to watch chelation loss drop sharply.",
        takeaway:
          "Ca²⁺ and Mg²⁺ in hard well water lock up weak-acid actives before leaf entry unless conditioned with Ammonium Sulfate (AMS) first.",
        action: {
          label: "Open Field Lab Tank-Mix Optimizer",
          type: "pbpk_field",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
      {
        id: "field_2",
        title: "Extend Weed Control Lifespan Beyond Solo Spraying",
        instruction:
          "Switch to Resistance Durability inside Field Lab, compare 'Solo HRAC 2 (ALS)' vs. '2-Way Mix + Cover Crop / Seed Control', and inspect TSR vs. NTSR curves over 15 seasons.",
        takeaway:
          "Repeated solo applications select rapidly for single-point TSR or metabolic NTSR weeds; combining orthogonal MoAs and seedbank control extends durability by a decade or more.",
        action: {
          label: "Launch Field Resistance Simulator",
          type: "pbpk_field",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "field_3",
        title: "Spot a Persistent -CF₃ → TFA Soil Plume",
        instruction:
          "Open Soil Column & Buffer inside Field Lab, click the '-CF₃ Triketone on Sandy Soil + Heavy Storm' preset, and contrast where the parent stops vs. how deep mobile TFA reaches.",
        takeaway:
          "Even when a hydrophobic parent active stays trapped in the top root zone, a -CF₃ group can shed persistent Trifluoroacetic Acid (TFA) directly toward groundwater.",
        action: {
          label: "Inspect Soil Plume & TFA Alert",
          type: "pbpk_field",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(C(F)(F)F)c1",
          name: "CF3-Triketone Analog",
          domain: "agro_herbicide",
        },
      },
      {
        id: "field_gis",
        title: "Map Multi-Site GIS Field Trials (SoilGrids & Q10 DT50)",
        instruction:
          "Switch to Field Trial Map (GIS) inside Field Lab, run the 8 global agronomic benchmark stations (or click the Leaflet map / upload a CSV or GeoJSON plot), and compare Go vs. Caution vs. Stop pins.",
        takeaway:
          "Real topsoil pH, organic carbon, rainfall, slope, and Q10-scaled soil temperature shift the exact same molecule from Go in warm loam to Stop in sandy high-rain or cold carryover regions.",
        action: {
          label: "Open GIS Field Trial Map",
          type: "pbpk_field",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_docking_poseview_batch",
    title: "2D PoseView, Catalytic Metal Anchors & Batch Pocket SAR",
    level: "Intermediate",
    domainTag: "3D Binding · PoseView & Batch Compare",
    duration: "6 min",
    summary:
      "Go beyond raw docking scores: inspect Pocket Zoom 3D active sites, verify catalytic Fe²⁺ chelation and MMFF94 bound strain on the dark 2D PoseView diagram, and rank an entire analog series side by side.",
    seedName: "Mesotrione",
    seedSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    steps: [
      {
        id: "pose_1",
        title: "Dock Mesotrione into HPPD & Inspect 2D PoseView",
        instruction:
          "Open Docking & Co-Fold with Mesotrione on target 6J63 (HPPD), run Dock Target, and toggle Pocket Zoom alongside the right-hand 2D Map & Contacts panel.",
        takeaway:
          "Pocket Zoom dims the outer protein shell so catalytic Fe²⁺ coordination and exact ligand-atom-to-residue dashed contacts stand out immediately on the dark PoseView map.",
        action: {
          label: "Dock Mesotrione in 6J63 HPPD",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "pose_2",
        title: "Rank an HPPD Analog Series in Batch Compare",
        instruction:
          "Switch to the Batch Compare tab, pick a curated Triketone series preset (or Load Compare Tray), run batch docking, and compare ΔBest kcal/mol vs. MMFF94 Strain Warnings.",
        takeaway:
          "A favorable Vina score caused by >5 kcal/mol internal torsional strain rarely survives synthesis; batch docking flags strained poses beside the reference benchmark.",
        action: {
          label: "Open Docking Batch Compare",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
      {
        id: "pose_3",
        title: "Save the Batch Ranking or Top Pose to Lab Notebook",
        instruction:
          "Click Save Pose or Save Batch to Notebook inside Docking, then open the Lab Notebook page to review the auto-rendered dark 2D structures and binding metrics.",
        takeaway:
          "Capturing docking winners and refuted strained analogs directly into your project's ELN keeps 3D SAR decisions searchable by your team and the AI Agent.",
        action: {
          label: "View Saved Notes in Lab Notebook",
          type: "library",
          librarySubView: "notebook",
        },
      },
      {
        id: "pose_4",
        title: "Verify PoseBusters 10-Check Sanity & ProLIF MD Barcode",
        instruction:
          "Inspect the 10-check Pose Sanity Scorecard on your docked Mesotrione pose for clashes or strained rings, then run Pose Stability MD and click high-occupancy rows in the ProLIF-style M/S/H/P/X/C contact barcode to jump straight to those frames.",
        takeaway:
          "Physics-based sanity checks catch unrealistic poses hidden by raw docking scores, while residue contact persistence reveals which anchors truly hold during thermal motion.",
        action: {
          label: "Audit Mesotrione Pose & MD Barcode",
          type: "docking",
          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
          name: "Mesotrione",
          domain: "agro_herbicide",
        },
      },
    ],
  },
  {
    id: "lab_eln_ai_recall",
    title: "Computational Lab Notebook (ELN) & AI Recall Loop",
    level: "Beginner",
    domainTag: "Workspace · ELN & Autonomous Agent",
    duration: "5 min",
    summary:
      "Turn transient calculations into institutional memory: record structured hypotheses with attached molecule cards in the Computational ELN, export a Project Book PDF, and ask the 42-tool Agent to recall prior findings.",
    seedName: "2,4-D",
    seedSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    steps: [
      {
        id: "eln_1",
        title: "Explore Templates & Hypothesis States in Lab Notebook",
        instruction:
          "Open Lab Notebook from the sidebar, click through entries filtered by Status (Active Hypothesis, Validated, Refuted, Decision), and try New Note → From Computational Template.",
        takeaway:
          "Keeping Drafts separate from Validated winners and Refuted hypotheses with attached SMILES + KPI badges makes project reviews fast and exportable via Print Project Book.",
        action: {
          label: "Open Computational Lab Notebook",
          type: "library",
          librarySubView: "notebook",
        },
      },
      {
        id: "eln_2",
        title: "Capture a Live Verdict Straight From Profiler",
        instruction:
          "Open 2,4-D in Profiler & Safety, run or inspect a profile, and click Save to Notebook in the header to capture its structure and triage verdict directly into your active project.",
        takeaway:
          "One-click Save to Notebook buttons across Profiler, In Planta, Field Lab, QSAR, Docking, and Agent eliminate manual copy-pasting.",
        action: {
          label: "Profile & Capture 2,4-D",
          type: "profiler",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
        },
      },
      {
        id: "eln_3",
        title: "Ask Discovery Agent to Recall Notebook Decisions",
        instruction:
          "Open Discovery Agent with the pre-filled ELN recall prompt (and pick Cloud Gemini or Local GPU before sending) to watch search_lab_notebook pull saved project decisions into a fresh analysis.",
        takeaway:
          "The 42-tool Discovery Agent connects directly to your saved ELN entries—synthesizing past docking, Kinome signaling, plant translation, and GIS field trial runs before proposing next analogs.",
        action: {
          label: "Run ELN Recall in Discovery Agent",
          type: "agent",
          smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
          name: "2,4-D",
          domain: "agro_herbicide",
          agentPrompt:
            "Search our Lab Notebook for recent validated and refuted hypotheses, then check how 2,4-D compares on soil leaching and plant translocation.",
        },
      },
    ],
  },
  {
    id: "lab_iupac_ocr_harvest",
    title: "Fast Molecule Ingestion: OPSIN IUPAC, Image OCR & Public Harvest",
    level: "Beginner",
    domainTag: "Discover · Fast Molecule Input",
    duration: "5 min",
    summary:
      "Skip manual SMILES typing: convert systematic IUPAC names via OPSIN, scan 2D chemical drawings with local MolScribe GPU OCR, and build screenable Project cohorts from Public Harvest or the 37,000+ offline Starter Deck.",
    seedName: "2-(4-isobutylphenyl)propanoic acid",
    seedSmiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    steps: [
      {
        id: "ingest_1",
        title: "Resolve a Systematic IUPAC Name with OPSIN",
        instruction:
          "In MolLab's top bar, Home Quick-Resolve, or Profiler input, paste a systematic name like (2S)-2-(4-isobutylphenyl)propanoic acid and press Enter—or click below to inspect the resolved structure in Profiler.",
        takeaway:
          "OPSIN parses systematic IUPAC grammar deterministically into canonical SMILES and InChI—even for novel patent analogs not yet registered in PubChem—and caches results locally in SQLite.",
        action: {
          label: "Open Resolved Ibuprofen in Profiler",
          type: "profiler",
          smiles: "CC(C)Cc1ccc([C@@H](C)C(=O)O)cc1",
          name: "(2S)-2-(4-isobutylphenyl)propanoic acid",
          domain: "pharma",
        },
      },
      {
        id: "ingest_2",
        title: "Scan a 2D Drawing via Image → SMILES (MolScribe GPU)",
        instruction:
          "Click Open Image → SMILES below (or press Ctrl+V with any copied chemical screenshot anywhere in MolLab) to run local RTX GPU MolScribe OCR or optional Gemini Vision multi-structure extraction.",
        takeaway:
          "Local MolScribe keeps proprietary chemical figures completely offline on your GPU while RDKit immediately validates valence, stereochemistry, and canonical SMILES before loading.",
        action: {
          label: "Open Image → SMILES",
          type: "ocr",
        },
      },
      {
        id: "ingest_3",
        title: "Browse the 37k+ Offline Local Starter Deck",
        instruction:
          "Launch the Offline Starter Deck to filter 37,000+ local reference molecules across HRAC/FRAC/IRAC, ApisTox, EFSA/ECOTOX, and ChemDiv, or click Surprise Me for balanced sampling.",
        takeaway:
          "The Starter Deck is backed by a local SQLite/JSON index so you can jump into realistic herbicide, fungicide, insecticide, or drug scaffolds in milliseconds without network dependency.",
        action: {
          label: "Browse Local Starter Deck",
          type: "starter_deck",
        },
      },
      {
        id: "ingest_4",
        title: "Harvest a Public ChEMBL/PubChem Series into a Project",
        instruction:
          "Open Library → Public Harvest to preview 10 curated ChEMBL/PubChem presets (or run a custom keyword/MW query), import a cohort into your active Project, and screen it under Hit Discovery → Active Project.",
        takeaway:
          "Project selection syncs bi-directionally across Library, Public Harvest, and Hit Discovery—letting you go from public literature search to wide-net screening (30 Quick | 280 Full or Active Project) in under a minute.",
        action: {
          label: "Open Public Harvest",
          type: "library",
          librarySubView: "harvest",
        },
      },
    ],
  },
  {
    id: "lab_physorg_explore",
    title: "Orbitals, Torsion Barriers, Chirality & Color in 3D",
    level: "Beginner",
    domainTag: "Explore · 3D Physical Organic",
    duration: "6 min",
    summary:
      "Make abstract physical-organic chemistry visible in 3D: render GFN2-xTB HOMO/LUMO lobes on 1,3-butadiene, spin a biaryl bond through 0–360° to watch atropisomer strain, test mirror-image overlap on meso-tartaric acid, and discover why indigo is blue.",
    seedName: "1,3-Butadiene",
    seedSmiles: "C=CC=C",
    steps: [
      {
        id: "po_1",
        title: "Render 3D HOMO & LUMO Electron Clouds (GFN2-xTB)",
        instruction:
          "Open 3D Physical Organic with 1,3-Butadiene and click Run GFN2-xTB 3D Orbitals to inspect the phase nodes of π2 (HOMO) and π3* (LUMO).",
        takeaway:
          "Conjugated molecules show alternating cyan (+) and rose (-) orbital lobes—their energy gap ΔE governs both reactivity and UV-Vis light absorption.",
        action: { label: "Open 3D Physical Organic", type: "hash", hash: "#/mollab/physorg" },
      },
      {
        id: "po_2",
        title: "Test Mirror Superposition: (R)-Limonene vs Meso-Tartaric Acid",
        instruction:
          "Switch to Chirality & 3D Mirror Lab, load (R)-Limonene (non-superimposable enantiomers) and compare with Meso-Tartaric Acid (superimposable despite 2 chiral carbons).",
        takeaway:
          "Kabsch 3D superposition proves visually why chiral enantiomers cannot overlap while meso symmetry cancels optical handedness.",
        action: { label: "Open Mirror Lab", type: "hash", hash: "#/mollab/physorg" },
      },
      {
        id: "po_3",
        title: "Discover Why Molecules Have Color (Indigo & β-Carotene)",
        instruction:
          "Click the Indigo or β-Carotene preset pill and open UV-Vis & Molecular Color to compare absorbed wavelengths vs. the perceived color swatch.",
        takeaway:
          "Extending conjugated π chains pushes λmax from UV (<350 nm, white/colorless) into blue/orange visible light, causing the eye to see its complementary color.",
        action: { label: "Explore Chromophores", type: "hash", hash: "#/mollab/physorg" },
      },
    ],
  },
  {
    id: "lab_reactions_explore",
    title: "Mix Two Reactants, Fukui Hotspots & Library/ELN Capture",
    level: "Beginner",
    domainTag: "Explore · Reactions & Synthesis",
    duration: "5 min",
    summary:
      "Inspect a molecule's Ertl functional groups, mix two reactants to predict feasible couplings with Green Chemistry Atom Economy %, run the Quantum Fukui Matchmaker, and save products directly into your Active Project Library and Lab Notebook.",
    seedName: "Salicylic Acid",
    seedSmiles: "O=C(O)c1ccccc1O",
    steps: [
      {
        id: "rxn_1",
        title: "Mix Salicylic Acid + Acetyl Chloride to Make Aspirin",
        instruction:
          "Open Reactions & Reactivity, load the Aspirin Synthesis preset, click Simulate Reaction, and inspect the Atom Economy % and byproduct readout.",
        takeaway:
          "Schotten–Baumann acylation selectively targets the phenolic –OH rather than the carboxylic acid, generating Aspirin cleanly.",
        action: { label: "Open Reactions Lab", type: "hash", hash: "#/mollab/reactions" },
      },
      {
        id: "rxn_2",
        title: "Save Product Straight to Your Active Project & ELN",
        instruction:
          "Click Save to Project Library on the simulated product card (then check Library & Datasets to see its AE % badge) or log the multi-molecule reaction in Lab Notebook.",
        takeaway:
          "Products and analytical measurements sync bi-directionally between Explore workbenches, your Project Library, and Computational ELN cards.",
        action: { label: "Open Project Library", type: "library", librarySubView: "library" },
      },
    ],
  },
  {
    id: "lab_bench_explore",
    title: "pH Microspecies Morphing, 4PL IC50 Fitting & Library Write-Back",
    level: "Beginner",
    domainTag: "Explore · Wet-Lab Bench & Equilibria",
    duration: "5 min",
    summary:
      "Slide across pH 0–14 to watch zwitterionic microspecies morph live, fit an ALS herbicide 4PL IC50 curve with 95% confidence bounds, and write the measured IC50 directly to your Project Library.",
    seedName: "Ciprofloxacin",
    seedSmiles: "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",
    steps: [
      {
        id: "bench_1",
        title: "Explore pH 0–14 Microspecies & Compartment Absorption",
        instruction:
          "Open Bench & Equilibria, load the Ciprofloxacin preset, and drag the pH slider between Gastric Fluid (pH 1.5), Blood (pH 7.4), and Phloem Sap (pH 8.0).",
        takeaway:
          "At pH 7.4 Ciprofloxacin is >90% zwitterionic, explaining its balanced aqueous solubility and minimum LogD near its isoelectric point pI 7.4.",
        action: { label: "Open Bench & Equilibria", type: "hash", hash: "#/mollab/bench" },
      },
      {
        id: "bench_2",
        title: "Fit 4PL IC50 and Save potency to Project Library",
        instruction:
          "Switch to Kinetics, run the ALS Herbicide 4PL preset, and click Write IC50 to Project Library to attach measured potency to your compound card.",
        takeaway:
          "Measured IC50, Km, and pKa values feed directly back into Project Library cards for QSAR training and Lab Notebook audit trails.",
        action: { label: "Open Project Library", type: "library", librarySubView: "library" },
      },
      {
        id: "bench_adme_pbpk",
        title: "Fit Microsomal CLint & Push Override to Human PBPK",
        instruction:
          "Open Bench → ADME Assays, click Verapamil (High CL · HLM), then click Send to PBPK Overrides → to watch Human 8-Organ PBPK re-simulate with the measured wet-lab CLint.",
        takeaway:
          "Closing the DMTA loop replaces ML ADMET priors with your exact bench clearance, permeability (fa), and RED free fraction (fup).",
        action: { label: "Open Bench & Wet-Lab", type: "hash", hash: "#/mollab/bench" },
      },
      {
        id: "bench_focus_dt50",
        title: "Anchor OECD 307 FOCUS DT50 into Env Fate & GIS",
        instruction:
          "Switch to Bench → Env-Fate Assays, load the Biphasic Triazole (DFOP) preset, compare SFO vs. FOMC vs. DFOP χ² error %, and click Save & Anchor Env Fate →.",
        takeaway:
          "Anchored DT50 and log Koc immediately override default predicted values inside Profiler Soil/Water Fate and multi-site GIS field trials.",
        action: { label: "Open Bench & Wet-Lab", type: "hash", hash: "#/mollab/bench" },
      },
      {
        id: "bench_tlc",
        title: "Simulate a Virtual Silica TLC Plate & Flash Gradient",
        instruction:
          "Switch to Bench → TLC Plate, load a pair of reaction/analog compounds, toggle Hexane/EtOAc vs. DCM/MeOH ratios, and check the predicted Rf, ΔRf separation verdict, and recommended flash column CV.",
        takeaway:
          "Targeting Rf ≈ 0.25–0.35 with ΔRf ≥ 0.20 (plus 1% Et₃N or AcOH modifiers for basic/acidic spots) saves solvent and avoids co-eluting peaks at the bench.",
        action: { label: "Open Virtual TLC Plate", type: "hash", hash: "#/mollab/bench" },
      },
    ],
  },
  {
    id: "lab_pharma_kinase_resistance",
    title: "Pharma Oncology: BCR-ABL1 Gatekeeper T315I & bRo5 Profiling",
    level: "Intermediate",
    domainTag: "Oncology · Kinase Resistance",
    duration: "6 min",
    summary:
      "Profile Imatinib under the Pharma · Oncology / bRo5 lens, dock it into BCR-ABL1 (1IEP), and run the clinical gatekeeper T315I mutant ΔΔG resistance scan.",
    seedName: "Imatinib",
    seedSmiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    steps: [
      {
        id: "ph_kin_1",
        title: "Profile Imatinib under Pharma Oncology / bRo5 Lens",
        instruction:
          "Switch the top-bar Domain Lens to Pharma · Oncology / bRo5 and inspect how Imatinib passes bRo5 space while checking hERG/CYP3A4 flags.",
        takeaway:
          "Dedicated Oncology bRo5 scoring prevents naive Ro5 filters from penalizing clinically proven kinase and epigenetic drugs.",
        action: {
          label: "Profile Imatinib",
          type: "profiler",
          smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
          name: "Imatinib",
          domain: "pharma_oncology",
        },
      },
      {
        id: "ph_kin_2",
        title: "Dock into BCR-ABL1 (1IEP) & Scan T315I Resistance",
        instruction:
          "Open Docking & Co-Fold, select BCR-ABL1 (1IEP), dock Imatinib, and run Mutant Resistance ΔΔG to inspect Thr315Ile steric escape.",
        takeaway:
          "Clinical kinase relapse often stems from a single gatekeeper residue swap (ABL1 T315I or EGFR T790M) quantified directly by TSR ΔΔG.",
        action: {
          label: "Dock Imatinib in 1IEP",
          type: "docking",
          smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
          name: "Imatinib",
          domain: "pharma_oncology",
        },
      },
      {
        id: "ph_kin_3",
        title: "Explore Ser/Thr Downstream Biomarkers in AlphaFold Kinome",
        instruction:
          "Open Docking & Co-Fold → Kinome (note: BCR-ABL1 is a Tyrosine kinase excluded from AlphaFold Kinome's pSer/pThr scope) and query a druggable Ser/Thr kinase like CDK2 (P24941) or BRAF (P15056). Click Inspect Site on a high-confidence hit to see upstream kinase separation.",
        takeaway:
          "AlphaFold Kinome (CC BY-NC 4.0) predicts downstream pSer/pThr target-engagement biomarkers with organism-calibrated ETD@10 confidence tiers — always check the tier and explicitly abstain on pTyr sites.",
        action: {
          label: "Open AlphaFold Kinome Explorer",
          type: "docking_kinome",
        },
      },
    ],
  },
  {
    id: "lab_pharma_cns_bbb",
    title: "CNS Drug Discovery: Donepezil BBB Penetration & Human AChE",
    level: "Intermediate",
    domainTag: "Pharmacokinetics · CNS & BBB",
    duration: "5 min",
    summary:
      "Evaluate Donepezil with Pfizer CNS MPO, BOILED-Egg brain penetration, and Human Acetylcholinesterase (4EY7) docking vs. Drosophila insect AChE selectivity.",
    seedName: "Donepezil",
    seedSmiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
    steps: [
      {
        id: "ph_cns_1",
        title: "Check Pfizer CNS MPO & BOILED-Egg BBB Status",
        instruction:
          "Switch the Domain Lens to Pharma · CNS / BBB, profile Donepezil, and inspect CNS MPO (>= 4.0), TPSA, basic pKa, and P-gp efflux risk.",
        takeaway:
          "High brain penetration favors compact molecular weight (< 400 Da), moderate TPSA (< 75–90 Å²), and controlled basicity to clear hERG.",
        action: {
          label: "Profile Donepezil (CNS)",
          type: "profiler",
          smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
          name: "Donepezil",
          domain: "pharma_cns",
        },
      },
      {
        id: "ph_cns_2",
        title: "Dock into Human AChE (4EY7)",
        instruction:
          "Open Docking & Co-Fold with Human AChE (4EY7) selected and inspect Donepezil bridging Trp86 (CAS) and Trp286 (PAS).",
        takeaway:
          "Comparing Human AChE (4EY7) against Insect AChE (1QON) shows how subtle aromatic gorge differences separate CNS therapy from agro selectivity.",
        action: {
          label: "Dock Donepezil in 4EY7",
          type: "docking",
          smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
          name: "Donepezil",
          domain: "pharma_cns",
        },
      },
    ],
  },
  {
    id: "lab_pharma_selectivity_safety",
    title: "Anti-Infectives & Safety: DHFR Selectivity + hERG/CYP3A4 Panel",
    level: "Advanced",
    domainTag: "Safety & Regulatory · AMR",
    duration: "6 min",
    summary:
      "Dock Trimethoprim into Bacterial DHFR (2W9H) with MRSA Phe98Tyr scan and run an 8-receptor Pharma Selectivity & Off-Target Safety Panel.",
    seedName: "Trimethoprim",
    seedSmiles: "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC",
    steps: [
      {
        id: "ph_saf_1",
        title: "Inspect Trimethoprim Target Engagement & MRSA Phe98Tyr",
        instruction:
          "Dock Trimethoprim in Bacterial DHFR (2W9H), then run the Selectivity Panel and Mutant ΔΔG tab to evaluate Phe98Tyr escape and hERG/CYP3A4 margin.",
        takeaway:
          "Safe oral medicines require strong on-target binding alongside wide ΔΔG margins over clinical cardiac (hERG) and metabolic (CYP3A4) off-targets.",
        action: {
          label: "Dock Trimethoprim (2W9H)",
          type: "docking",
          smiles: "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC",
          name: "Trimethoprim",
          domain: "pharma",
        },
      },
    ],
  },
];

export const PLAYGROUND_SEEDS: PlaygroundSeed[] = [
  {
    id: "seed_24d",
    name: "2,4-D",
    subtitle: "HRAC 4 Auxin · Carboxylic Acid Herbicide",
    domain: "agro_herbicide",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    mutations: [
      {
        id: "24d_ester",
        label: "Esterify Acid (-COOH → -COOCH3)",
        transformTag: "COOH → COOMe",
        mutatedName: "2,4-D Methyl Ester",
        mutatedSmiles: "COC(=O)COc1ccc(Cl)cc1Cl",
        lessonTitle: "Masking an acid removes ion trapping & speeds leaf cuticle entry",
        whyExplanation:
          "Converting the ionizable carboxylic acid into a neutral methyl ester lowers TPSA and boosts cLogP, helping the spray droplet penetrate waxy plant cuticles (and gut walls). Inside cells, esterases hydrolyze it back to the phloem-trapped free acid.",
      },
      {
        id: "24d_amide",
        label: "Convert Acid to Primary Amide (-COOH → -CONH2)",
        transformTag: "COOH → CONH2",
        mutatedName: "2,4-D Amide",
        mutatedSmiles: "NC(=O)COc1ccc(Cl)cc1Cl",
        lessonTitle: "Replacing a negative charge with H-bond donors raises TPSA & removes pH trapping",
        whyExplanation:
          "Primary amides stay neutral at physiological pH 7.4 (unlike the carboxylate anion of 2,4-D), which eliminates phloem acid trapping while adding two N–H hydrogen bond donors that tighten H-bond networks.",
      },
      {
        id: "24d_cf3",
        label: "Swap 4-Cl for -CF3 (TFA Precursor Check)",
        transformTag: "4-Cl → 4-CF3",
        mutatedName: "2,4-D (4-CF3 Analog)",
        mutatedSmiles: "O=C(O)COc1ccc(C(F)(F)F)cc1Cl",
        lessonTitle: "Adding -CF3 increases metabolic stability & lipophilicity—with TFA scrutiny",
        whyExplanation:
          "Replacing chlorine with a trifluoromethyl group alters electronics and hydrophobic bulk, often protecting the ring from CYP oxidation, while triggering modern environmental scrutiny around persistent trifluoroacetate (TFA) degradates.",
      },
      {
        id: "24d_dechloro",
        label: "Strip 2-Chloro (-Cl → -H)",
        transformTag: "2-Cl → H",
        mutatedName: "4-CPA (4-Chlorophenoxyacetic Acid)",
        mutatedSmiles: "O=C(O)COc1ccc(Cl)cc1",
        lessonTitle: "Removing one halogen drops MW, lowers cLogP, and raises aqueous solubility",
        whyExplanation:
          "Each chlorine atom adds ~34.5 Da and ~0.6–0.7 logP units. Dropping the ortho-Cl makes the molecule more water-soluble and lowers soil Koc sorption, while potentially opening up ortho ring hydroxylation.",
      },
    ],
  },
  {
    id: "seed_mesotrione",
    name: "Mesotrione",
    subtitle: "HRAC 27 HPPD · Acidic Triketone Herbicide",
    domain: "agro_herbicide",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    mutations: [
      {
        id: "meso_cn",
        label: "Replace Nitro with Nitrile (-NO2 → -CN)",
        transformTag: "NO2 → CN",
        mutatedName: "Mesotrione (2-CN Bioisostere)",
        mutatedSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(C#N)c1",
        lessonTitle: "Bioisosteric replacement clears the aromatic nitro alert while staying electron-poor",
        whyExplanation:
          "Aromatic nitro (-NO2) triggers mutagenic/genotoxicity alerts because enzymes can reduce it to reactive nitroso species. Swapping -NO2 for -CN removes the nitro alert, lowers TPSA, and keeps the benzoyl ring electron-withdrawing.",
      },
      {
        id: "meso_cl",
        label: "Replace Nitro with Chloro (-NO2 → -Cl)",
        transformTag: "NO2 → Cl",
        mutatedName: "Mesotrione (2-Cl Analog)",
        mutatedSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
        lessonTitle: "Chlorine trades polar surface area for higher lipophilicity & zero nitro alert",
        whyExplanation:
          "Swapping the very polar -NO2 group (TPSA ~43 Å²) for -Cl slashes TPSA dramatically and nudges cLogP up, changing plant mobility and soil Koc without carrying a reducible nitro group.",
      },
      {
        id: "meso_desnitro",
        label: "Remove Ortho Nitro (-NO2 → -H)",
        transformTag: "NO2 → H",
        mutatedName: "Des-Nitro Mesotrione",
        mutatedSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)cc1",
        lessonTitle: "Removing an ortho group reduces dihedral twist & drops polarity",
        whyExplanation:
          "The ortho substituent twists the benzoyl ring relative to the triketone plane and lowers the enol pKa. Removing it changes both 3D conformational torsion and target-site binding geometry.",
      },
    ],
  },
  {
    id: "seed_azoxystrobin",
    name: "Azoxystrobin",
    subtitle: "FRAC 11 QoI · Strobilurin Fungicide",
    domain: "agro_fungicide",
    smiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
    mutations: [
      {
        id: "azox_acid",
        label: "Hydrolyze Ester to Free Acid (-COOCH3 → -COOH)",
        transformTag: "COOMe → COOH",
        mutatedName: "Azoxystrobin Free Acid",
        mutatedSmiles: "COC=C(C(=O)O)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
        lessonTitle: "Ester hydrolysis mimics soil/metabolic breakdown & activates ionizability",
        whyExplanation:
          "Esters commonly hydrolyze in soil and liver esterases to form the corresponding carboxylic acid—lowering cLogP, introducing a negative charge at neutral pH, and eliminating the QoI pharmacophore ester.",
      },
      {
        id: "azox_f",
        label: "Fluorine Walk on Phenoxy Ring (-H → -F)",
        transformTag: "Ar-H → Ar-F",
        mutatedName: "4-Fluoro Azoxystrobin",
        mutatedSmiles: "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccc(F)cc2C#N)ncn1",
        lessonTitle: "Strategic para-fluorine blocks CYP aromatic oxidation with minimal steric penalty",
        whyExplanation:
          "Para-positions on phenyl rings are classic CYP hydroxylation soft spots. Blocking that C–H bond with a small fluorine barely changes shape while modestly raising cLogP and extending metabolic half-life.",
      },
      {
        id: "azox_amide",
        label: "Swap Ester for Methyl Amide (-COOCH3 → -CONHCH3)",
        transformTag: "COOMe → CONHMe",
        mutatedName: "Azoxystrobin N-Methyl Amide",
        mutatedSmiles: "CNC(=O)C(=COC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1",
        lessonTitle: "Ester-to-amide locks out hydrolytic cleavage & adds an H-bond donor",
        whyExplanation:
          "Amides resist plasma/soil esterase hydrolysis much better than methyl esters and introduce one N–H donor, raising TPSA and lowering lipophilicity.",
      },
    ],
  },
  {
    id: "seed_ibuprofen",
    name: "Ibuprofen",
    subtitle: "Human NSAID · Oral Acidic PK Benchmark",
    domain: "pharma",
    smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    mutations: [
      {
        id: "ibu_pyridyl",
        label: "Phenyl → Pyridine Core (CH → N)",
        transformTag: "Phenyl → Pyridine",
        mutatedName: "Pyridyl-Ibuprofen",
        mutatedSmiles: "CC(C)Cc1cnc(C(C)C(=O)O)cc1",
        lessonTitle: "One ring nitrogen atom ('magic nitrogen') drops cLogP by ~1 unit & raises solubility",
        whyExplanation:
          "Swapping a benzene CH for a pyridine N barely changes molecular weight (+1 Da) or 3D shape, yet increases TPSA by ~12.9 Å² and slashes cLogP—classic medchem tactic to rescue overly greasy leads.",
      },
      {
        id: "ibu_oh",
        label: "Hydroxylate Isobutyl Tail (CYP2C9 Metabolite)",
        transformTag: "C-H → C-OH",
        mutatedName: "2-Hydroxyibuprofen",
        mutatedSmiles: "CC(C)(O)Cc1ccc(C(C)C(=O)O)cc1",
        lessonTitle: "CYP metabolism adds -OH to boost water solubility for renal clearance",
        whyExplanation:
          "Phase I cytochrome P450 enzymes oxidize exposed aliphatic C–H bonds on lipophilic chains, raising TPSA and HBD while dropping cLogP so the metabolite dissolves easily in urine.",
      },
      {
        id: "ibu_ester",
        label: "Esterify Acid (-COOH → -COOCH2CH3)",
        transformTag: "COOH → COOEt",
        mutatedName: "Ibuprofen Ethyl Ester",
        mutatedSmiles: "CCOC(=O)C(C)c1ccc(CC(C)C)cc1",
        lessonTitle: "Prodrug esterification removes negative charge & increases membrane permeability",
        whyExplanation:
          "Masking the anionic carboxylate raises cLogP into the neutral lipophilic zone, speeding passive crossing across cell membranes and the blood-brain barrier before esterases release the free acid.",
      },
      {
        id: "ibu_morpholine",
        label: "Convert Acid to Morpholine Amide",
        transformTag: "COOH → Morpholide",
        mutatedName: "Ibuprofen Morpholide",
        mutatedSmiles: "CC(C)Cc1ccc(C(C)C(=O)N2CCOCC2)cc1",
        lessonTitle: "Removing the acid & expanding 3D Fsp3 tests CNS vs. hERG balance",
        whyExplanation:
          "Replacing the acid with a saturated morpholine ring increases 3D saturation (Fsp3) and shifts ionization from anionic to neutral, changing BBB penetration and plasma protein binding.",
      },
    ],
  },
  {
    id: "seed_caffeine",
    name: "Caffeine",
    subtitle: "Human CNS · Xanthine Penetration Benchmark",
    domain: "pharma",
    smiles: "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
    mutations: [
      {
        id: "caf_theobromine",
        label: "Demethylate at N1 (Caffeine → Theobromine)",
        transformTag: "N-Me → N-H",
        mutatedName: "Theobromine",
        mutatedSmiles: "Cn1cnc2c1c(=O)[nH]c(=O)n2C",
        lessonTitle: "Losing one N-methyl creates a polar N–H donor & cuts BBB penetration",
        whyExplanation:
          "N-demethylation (also Caffeine's natural CYP1A2 metabolite!) lowers cLogP, adds an H-bond donor, and increases TPSA—making Theobromine significantly less brain-penetrant than Caffeine.",
      },
      {
        id: "caf_propyl",
        label: "Extend N1 Methyl to N1 Propyl",
        transformTag: "N-Me → N-Pr",
        mutatedName: "1-Propyl Caffeine",
        mutatedSmiles: "CCCn1c(=O)c2c(ncn2C)n(C)c1=O",
        lessonTitle: "Alkyl chain growth adds hydrophobicity & two rotatable bonds",
        whyExplanation:
          "Adding two methylene (-CH2-) carbons raises cLogP by ~0.8–1.0 units without adding any polar atoms, increasing lipophilic permeability while giving CYP enzymes extra aliphatic C–H sites to oxidize.",
      },
      {
        id: "caf_acid",
        label: "Attach Acetic Acid Tail (Add -CH2COOH)",
        transformTag: "Me → CH2COOH",
        mutatedName: "Caffeine-1-Acetic Acid",
        mutatedSmiles: "Cn1c(=O)c2c(ncn2C)n(CC(=O)O)c1=O",
        lessonTitle: "Adding an anionic carboxylate kicks the molecule out of the brain (BBB YOLK)",
        whyExplanation:
          "The blood-brain barrier strongly excludes negatively charged carboxylates at pH 7.4 and high-TPSA compounds—so adding -CH2COOH keeps the core periphery-restricted.",
      },
    ],
  },
];

export const ATLAS_CATEGORIES: AtlasCategoryMeta[] = [
  {
    id: "molecule_to_moa",
    label: "Big Picture: Molecule, Protein & MoA",
    description:
      "How a small molecule becomes a Mode of Action—from leaf entry and binding pockets to Target-First vs. Molecule-First discovery.",
    keys: [
      "molecule_protein_enzyme_chain",
      "binding_pocket_active_vs_allosteric",
      "mode_of_action_moa",
      "target_vs_phenotypic_discovery",
      "pathway_phenotype_frontier",
    ],
    example: {
      label: "Explore Mesotrione in 3D",
      smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      name: "Mesotrione",
      target: "docking",
    },
  },
  {
    id: "physchem",
    label: "Physicochemical & Permeability",
    description: "Core RDKit descriptors, ionization, drug-likeness rules, and BOILED-Egg permeation envelopes.",
    keys: [
      "smiles",
      "inchikey",
      "mw",
      "clogp",
      "logd_74",
      "ph_logd_curve",
      "tpsa",
      "hbd_hba",
      "rotb",
      "qed",
      "sa_score",
      "cns_mpo",
      "fsp3",
      "rings",
      "charge",
      "esol",
      "solubility_class",
      "ionization",
      "lipinski",
      "veber",
      "egan",
      "boiled_egg",
      "bbb_yolk",
      "hia_white",
    ],
    example: {
      label: "Try on Caffeine",
      smiles: "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
      name: "Caffeine",
      target: "profiler",
    },
  },
  {
    id: "admet_safety",
    label: "ADMET, Alerts & Interpretability",
    description: "Deep learning ADMET-AI endpoints, structural liabilities, reactive metabolites, and causal attribution.",
    keys: [
      "pains_brenk",
      "ich_m7",
      "admet_scorecard",
      "admet_absorption",
      "admet_distribution",
      "admet_metabolism",
      "admet_excretion",
      "admet_toxicity",
      "admet_physchem",
      "drugbank_percentile",
      "hia",
      "bbb",
      "herg",
      "dili",
      "atom_attribution",
      "crippen_map",
      "gpu_occlusion",
      "som_metabolism",
      "reactive_metabolite",
    ],
    example: {
      label: "Try on Mesotrione",
      smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      name: "Mesotrione",
      target: "profiler",
    },
  },
  {
    id: "pbpk",
    label: "PBPK & Clinical Scenarios",
    description: "Whole-body ODE pharmacokinetics, Rodgers & Rowland Kp partitioning, DDI, food effect, and therapeutic window.",
    keys: [
      "dose",
      "route",
      "regimen",
      "fup",
      "cl_int",
      "fa",
      "ka",
      "rbp",
      "renal_gfr",
      "cmax",
      "tmax",
      "auc_inf",
      "half_life",
      "vss",
      "total_cl",
      "hepatic_er",
      "bioavailability",
      "rodgers_rowland",
      "kp",
      "auc_ratio",
      "units_um",
      "log_scale",
      "ddi_mode",
      "hepatic_impairment",
      "food_effect",
      "therapeutic_window",
    ],
    example: {
      label: "Simulate Ibuprofen PBPK",
      smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
      name: "Ibuprofen",
      target: "pbpk",
    },
  },
  {
    id: "docking_3d",
    label: "3D Geometry, Docking & Selectivity",
    description: "ETKDGv3 conformers, PMI 3D shape triangles, AutoDock Vina binding energy, 2D PoseView, MMFF94 strain, and batch series SAR.",
    keys: [
      "pmi_shape",
      "etkdg_conformer",
      "vina_affinity",
      "ligand_efficiency",
      "plif",
      "selectivity_panel",
      "poseview_2d_plif",
      "bound_pose_strain",
      "metal_chelation_anchor",
      "batch_pocket_sar",
      "pocket_finder_voronoi",
      "pharmacophore_3d_hop",
      "cnn_pose_score",
      "cnn_affinity",
      "consensus_docking",
      "alphafold_kinome",
      "etd10_confidence",
      "pose_sanity",
      "prolif_barcode",
    ],
    example: {
      label: "Dock Fluxapyroxad",
      smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
      name: "Fluxapyroxad",
      target: "docking",
    },
  },
  {
    id: "discovery_sar",
    label: "Hit Discovery, Read-Across & Synthesis",
    description: "Tanimoto similarity, OPSIN IUPAC parsing, MolScribe Image OCR, Public Harvest, Offline Starter Deck, MMP cliffs, and Doc2Mol.",
    keys: [
      "read_across",
      "applicability_confidence",
      "tanimoto",
      "mcs_diff",
      "ion_concordance",
      "pchembl",
      "similarity_weighted",
      "r_group_enum",
      "pareto_frontier",
      "mmp",
      "mpo_fitness",
      "evolutionary_opt",
      "retrosynthesis",
      "doc2mol",
      "opsin_iupac",
      "structure_ocr",
      "public_harvest",
      "starter_deck",
      "case_studies",
      "literature_dossier",
      "chemistry_pulse",
    ],
    example: {
      label: "Explore 2,4-D Profile",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "profiler",
    },
  },
  {
    id: "regulatory_provenance",
    label: "Experimental Provenance, QSAR & Plant PK",
    description: "IUCLID 6 OHT records, Klimisch scores, OECD Toolbox 4.9, Scaffold-CV QSAR, Custom SMARTS, and Plant Biokinetics.",
    keys: [
      "iuclid_oht",
      "klimisch_score",
      "oecd_toolbox",
      "epa_ctx",
      "measured_anchoring",
      "scaffold_cv",
      "featurizer_benchmark",
      "briggs_tscf",
      "kleier_phloem",
      "rainfastness",
      "pharma_fih_dose",
      "virtual_pop_pk",
      "custom_smarts",
      "qsar_hygiene_audit",
      "active_learning_batch",
    ],
    example: {
      label: "Inspect 2,4-D Provenance",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "profiler",
    },
  },
  {
    id: "in_vitro_planta",
    label: "In Vitro → In Planta Translation",
    description:
      "Six physicochemical, subcellular, metabolic, vascular, and biochemical barriers separating recombinant enzyme potency from whole-plant MoA efficacy.",
    keys: [
      "invitro_inplanta_gap",
      "translation_dropoff_delta",
      "crop_weed_selectivity",
      "herbicide_safener",
      "pro_herbicide_masking",
      "vapor_pressure_drift",
      "surface_crystal_lockup",
      "cuticle_wax_vs_polar",
      "pro_herbicide_ester",
      "organelle_vacuole_trapping",
      "vacuolar_trapping",
      "chloroplast_stroma_trapping",
      "plant_ntsr_detox",
      "vascular_tissue_mismatch",
      "target_biochem_buffering",
      "cheng_prusoff_shift",
    ],
    example: {
      label: "Simulate Mesotrione Plant PK",
      smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      name: "Mesotrione",
      target: "pbpk",
    },
  },
  {
    id: "field_agronomy",
    label: "Field Lab: Tank Mix, Resistance, Soil & GIS",
    description:
      "Formulation stability, hard-water chelation, tank-mix antagonism, multi-season TSR/NTSR evolution, soil retardation / TFA plumes, and global GIS field trials.",
    keys: [
      "hard_water_chelation",
      "tank_mix_antagonism",
      "tsr_vs_ntsr_durability",
      "soil_retardation_factor",
      "tfa_groundwater_leaching",
      "gis_field_trial",
      "q10_dt50",
      "soilgrids",
    ],
    example: {
      label: "Check 2,4-D Field Behavior",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "pbpk",
    },
  },
  {
    id: "eln_ai_workflow",
    label: "Lab Notebook (ELN) & AI Workflow",
    description:
      "Computational ELN capture, hypothesis tracking, dual-audience explanations, and AI notebook memory recall.",
    keys: [
      "computational_eln",
      "hypothesis_lifecycle",
      "ai_notebook_recall",
      "dual_audience_verdict",
      "biomed_semantic_scaffold_hop",
      "mcp_server",
    ],
    example: {
      label: "Open 2,4-D in Profiler",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "profiler",
    },
  },
  {
    id: "analytical_spectra",
    label: "Analytical Chemistry, Spectra & Chromatography",
    description:
      "IR functional-group & GFN2-xTB vibrations, MS isotope envelopes, ¹H/¹³C NMR topological symmetry, and JCAMP-DX/mzML/HPLC peak integration.",
    keys: [
      "ir_spectroscopy",
      "mass_spec_isotopes",
      "nmr_equivalence",
      "hplc_resolution",
      "jcamp_mzml",
      "substructure_similarity_search",
      "mystery_elucidation_drawing",
      "qnmr_purity",
    ],
    example: {
      label: "Inspect 2,4-D Spectra",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "spectra",
    },
  },
  {
    id: "physorg_3d",
    label: "3D Physical Organic: Orbitals, Conformations, Chirality & Color",
    description:
      "GFN2-xTB 3D HOMO/LUMO orbitals, 0–360° dihedral torsion scans, atropisomers, CIP mirror superposition, and UV-Vis color.",
    keys: [
      "homo_lumo_orbitals",
      "dihedral_torsion_pes",
      "atropisomerism",
      "cip_chirality_meso",
      "uvvis_chromophore_color",
    ],
    example: {
      label: "Explore (S)-Ibuprofen in 3D",
      smiles: "CC(C)Cc1ccc([C@@H](C)C(=O)O)cc1",
      name: "Ibuprofen",
      target: "physorg",
    },
  },
  {
    id: "reactions_reactivity",
    label: "Reactions, Ertl IFG & Green Chemistry",
    description:
      "Ertl functional group identification, ReactionSMARTS simulation, Atom Economy %, and quantum Fukui nucleophile/electrophile matching.",
    keys: [
      "ertl_ifg",
      "atom_economy",
      "fukui_frontier_match",
      "reaction_smarts",
    ],
    example: {
      label: "Open Aspirin in Reactions Lab",
      smiles: "CC(=O)Oc1ccccc1C(=O)O",
      name: "Aspirin",
      target: "reactions",
    },
  },
  {
    id: "bench_equilibria",
    label: "Bench Equilibria, Calibration & Assay Kinetics",
    description:
      "Henderson–Hasselbalch microspecies titration, ICH Q2(R1) LOD/LOQ calibration fitting, 4PL dose–response IC50, Michaelis–Menten & Arrhenius stability kinetics.",
    keys: [
      "henderson_hasselbalch_microspecies",
      "ich_lod_loq",
      "four_pl_hill_ic50",
      "michaelis_menten_arrhenius",
      "salt_selection_delta_pka",
      "bcs_class",
      "tlc_rf",
    ],
    example: {
      label: "Titrate Ciprofloxacin",
      smiles: "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",
      name: "Ciprofloxacin",
      target: "bench",
    },
  },
  {
    id: "pharma_moa_resistance",
    label: "Pharma Mechanisms, Gatekeepers & Clinical Off-Targets",
    description:
      "Kinase gatekeeper resistance (T315I/T790M), COX-2 side-pocket selectivity, Zn²⁺ HDAC chelation, bRo5 oncology, AMR selectivity, and hERG/CYP3A4 safety margins.",
    keys: [
      "gatekeeper_mutation",
      "cox2_selectivity_pocket",
      "hdac_zinc_chelation",
      "bro5_oncology_space",
      "amr_target_selectivity",
      "herg_safety_margin",
    ],
    example: {
      label: "Dock Imatinib in BCR-ABL1",
      smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
      name: "Imatinib",
      target: "docking",
    },
  },
];
