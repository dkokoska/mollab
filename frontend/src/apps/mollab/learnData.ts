import type { DomainProfileId } from "./types";

export interface LabActionSpec {
  label: string;
  type: "profiler" | "pbpk" | "docking" | "compare" | "discovery" | "playground" | "agent" | "library";
  smiles?: string;
  name?: string;
  domain?: DomainProfileId;
  librarySubView?: "library" | "alerts" | "datasets" | "assays" | "iuclid" | "qsar";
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
    target: "profiler" | "pbpk" | "docking";
  };
}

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
        title: "Explore the Wide-Net Hit Discovery Funnel",
        instruction:
          "Open Hit Discovery, browse the 4-column Cards view or Table view, and check each hit's Murcko Core badge (S1, S2...), HRAC/FRAC code, and OOD Novel-MoA score.",
        takeaway:
          "A high OOD score means the molecule sits far outside known HRAC/FRAC/IRAC training clusters—riskier for known-target potency, but exciting for finding a brand-new Mode of Action.",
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
          "Open Library → QSAR Studio, verify the auto-loaded Experimental (IUCLID / OECD) Log Kow rows, and run Benchmark & Train Best QSAR under Murcko Scaffold CV.",
        takeaway:
          "Random cross-validation often inflates accuracy when near-identical analogs sit in both train and test folds; Murcko Scaffold CV measures whether your model generalizes to unseen cores.",
        action: {
          label: "Open QSAR Studio",
          type: "library",
          librarySubView: "qsar",
        },
      },
      {
        id: "qsar_2",
        title: "Check Conformal 90% Intervals & Top Feature Drivers",
        instruction:
          "In QSAR Studio's Saved QSAR Models card, inspect Random vs. Scaffold CV R², Top Feature Drivers, and test both In-Domain and Out-of-Domain queries.",
        takeaway:
          "Applicability Domain Tanimoto similarity and split-conformal 90% prediction intervals tell you when to trust a QSAR score—and when a molecule is too unfamiliar.",
        action: {
          label: "Inspect Saved QSAR Model",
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
    description: "ETKDGv3 conformers, PMI 3D shape triangles, AutoDock Vina binding energy, and pocket PLIF contacts.",
    keys: [
      "pmi_shape",
      "etkdg_conformer",
      "vina_affinity",
      "ligand_efficiency",
      "plif",
      "selectivity_panel",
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
    description: "Tanimoto similarity, ChEMBL bioactivity read-across, MMP cliffs, Pareto optimization, and Doc2Mol.",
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
      "literature_dossier",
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
      "measured_anchoring",
      "scaffold_cv",
      "featurizer_benchmark",
      "briggs_tscf",
      "kleier_phloem",
      "rainfastness",
      "custom_smarts",
    ],
    example: {
      label: "Inspect 2,4-D Provenance",
      smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
      name: "2,4-D",
      target: "profiler",
    },
  },
];
