export interface GlossaryEntry {
  title: string;
  summary: string;
  ideal?: string;
  why?: string;
}

export const MOLLAB_GLOSSARY: Record<string, GlossaryEntry> = {
  // ── Physicochemical & MedChem ──────────────────────────────────────────────
  smiles: {
    title: "SMILES (Simplified Molecular-Input Line-Entry System)",
    summary:
      "A compact ASCII text notation describing a molecule's atoms, bonds, rings, and stereochemistry.",
    why: "Canonical SMILES ensures identical molecules produce the exact same string regardless of how you drew or pasted them.",
  },
  inchikey: {
    title: "InChIKey",
    summary:
      "A fixed-length 27-character hashed identifier derived from the IUPAC International Chemical Identifier.",
    why: "Used as a universal lookup key across PubChem, ChEMBL, and patent databases.",
  },
  mw: {
    title: "Molecular Weight (MW)",
    summary: "Total mass of one mole of the molecule in g/mol (Daltons).",
    ideal: "≤ 500 g/mol (Lipinski oral); ≤ 400 g/mol (CNS)",
    why: "Larger molecules struggle to cross cell membranes passively and tend to have lower oral absorption.",
  },
  clogp: {
    title: "cLogP (Wildman-Crippen Lipophilicity)",
    summary:
      "Estimated logarithm of the octanol-to-water partition coefficient for the neutral (unionized) molecule.",
    ideal: "1.0 – 3.5 (balanced oral drug); 2.0 – 4.0 (CNS)",
    why: "Too low → poor membrane permeability; too high → poor aqueous solubility, faster CYP metabolism, and higher hERG/promiscuity risk.",
  },
  logd_74: {
    title: "LogD at pH 7.4 (Distribution Coefficient)",
    summary:
      "Effective lipophilicity at physiological blood pH (7.4), accounting for the fraction of molecule that is ionized (charged).",
    ideal: "1.0 – 3.0",
    why: "More realistic than cLogP for acids and bases because charged species stay in water rather than lipid membranes.",
  },
  tpsa: {
    title: "TPSA (Topological Polar Surface Area)",
    summary:
      "Surface area (in Å²) contributed by polar atoms (mostly oxygen and nitrogen plus attached hydrogens).",
    ideal: "≤ 140 Å² (oral gut absorption); ≤ 90 Å² (brain/BBB)",
    why: "High polar surface area costs energy to strip away water shells when crossing lipid membranes.",
  },
  hbd_hba: {
    title: "Hydrogen Bond Donors / Acceptors (HBD / HBA)",
    summary:
      "HBD counts O–H and N–H groups that donate H-bonds; HBA counts N and O lone-pair atoms that accept H-bonds.",
    ideal: "HBD ≤ 5 (≤ 3 ideal); HBA ≤ 10",
    why: "Too many H-bond donors strongly impair passive gut and blood-brain barrier permeability.",
  },
  rotb: {
    title: "Rotatable Bonds (RotB)",
    summary: "Number of non-terminal, non-ring single bonds that can freely rotate.",
    ideal: "≤ 10 (Veber oral); ≤ 7 (rigid leads)",
    why: "Flexible molecules lose conformational entropy when binding a target and suffer worse oral bioavailability.",
  },
  qed: {
    title: "QED (Quantitative Estimate of Drug-likeness)",
    summary:
      "Composite 0-to-1 score combining 8 properties (MW, LogP, TPSA, HBD, HBA, RotB, aromatic rings, alerts) calibrated to oral FDA drugs.",
    ideal: "≥ 0.60 (high drug-likeness)",
    why: "Avoids hard cutoffs by rewarding an overall balanced medicinal-chemistry profile.",
  },
  sa_score: {
    title: "SA Score (Synthetic Accessibility)",
    summary:
      "Ertl & Schuffenhauer score from 1 (very easy to synthesize) to 10 (very complex/hard to make in the lab).",
    ideal: "≤ 4.0 (easy); > 6.0 (challenging synthesis)",
    why: "Helps prioritize analogs that chemists can actually make without 15+ synthetic steps.",
  },
  cns_mpo: {
    title: "Pfizer CNS MPO (Multiparameter Optimization)",
    summary:
      "0-to-6 desirability score specifically tuned for Central Nervous System (brain-penetrant) small molecules.",
    ideal: "≥ 4.0 (strong CNS drug-like profile)",
    why: "Compounds scoring ≥ 4 have higher probability of entering the brain while avoiding efflux and toxicity.",
  },
  fsp3: {
    title: "Fsp3 (Fraction of sp3 Carbons)",
    summary:
      "Ratio of saturated (3D tetrahedral sp3) carbons to total carbons, measuring molecular 3D 'saturation' vs. flat aromaticity.",
    ideal: "≥ 0.35 – 0.45",
    why: "Flat molecules (low Fsp3, many aromatic rings) tend to stack tightly in crystals, hurting solubility and clinical progression.",
  },
  rings: {
    title: "Ring Count & Aromatic Rings",
    summary: "Total ring systems and subset that are flat aromatic rings (e.g., benzene, pyridine).",
    ideal: "≤ 3 aromatic rings",
    why: "More than 3 aromatic rings correlates with poor solubility, CYP inhibition, and higher attrition.",
  },
  charge: {
    title: "Formal Charge",
    summary: "Net integer electrical charge on the standardized molecular structure at input.",
    why: "Permanent charges (like quaternary ammonium) usually block passive oral or brain permeation.",
  },
  esol: {
    title: "ESOL Aqueous Solubility (Delaney logS)",
    summary:
      "Linear QSPR estimate of aqueous thermodynamic solubility in log10(mol/L) and mg/mL.",
    ideal: "logS > -4.0 (Soluble / Moderate); < -6.0 (Insoluble risk)",
    why: "Drugs must dissolve in GI fluid before they can ever be absorbed into the bloodstream.",
  },
  solubility_class: {
    title: "ESOL Solubility Class",
    summary: "Human-readable bucket from Highly Soluble (logS > -1) down to Practically Insoluble (logS < -6).",
    why: "Poorly soluble hits often need formulation tricks (salt, amorphous dispersion) or polar R-group edits.",
  },
  ionization: {
    title: "Ionization Class & Estimated pKa (pH 7.4)",
    summary:
      "Detects acidic/basic functional groups via SMARTS and estimates the pH at which the group is 50% ionized.",
    why: "Drives LogD7.4, aqueous solubility, plasma protein binding (acids bind albumin), and tissue partitioning Kp (bases bind acidic phospholipids).",
  },

  // ── Rules & Alerts ─────────────────────────────────────────────────────────
  lipinski: {
    title: "Lipinski Rule of 5",
    summary:
      "Classic oral absorption guideline: MW ≤ 500, cLogP ≤ 5, HBD ≤ 5, HBA ≤ 10 (≤ 1 violation passes).",
    ideal: "4/4 rules met (0 violations)",
    why: "Flags molecules whose size or polarity makes good passive oral absorption less likely.",
  },
  veber: {
    title: "Veber Oral Bioavailability Rule",
    summary: "Requires Rotatable Bonds ≤ 10 and TPSA ≤ 140 Å².",
    ideal: "Pass",
    why: "Captures flexibility and polar surface area, which predict oral absorption independently of MW.",
  },
  egan: {
    title: "Egan Egg Permeability Rule",
    summary: "Predicts good passive gut absorption when cLogP ≤ 5.88 and TPSA ≤ 131.6 Å².",
    ideal: "Pass",
    why: "Forms the geometric basis for the BOILED-Egg human intestinal absorption boundary.",
  },
  pains_brenk: {
    title: "PAINS & Brenk Structural Alerts",
    summary:
      "Substructure filters flagging promiscuous assay interferers (PAINS) or chemically reactive/toxic motifs (Brenk).",
    ideal: "0 alerts",
    why: "Prevents wasting time chasing false-positive screening hits or reactive covalent liabilities.",
  },

  // ── BOILED-Egg ─────────────────────────────────────────────────────────────
  boiled_egg: {
    title: "BOILED-Egg (Brain Or IntestinaL EstimateD permeation)",
    summary:
      "2D map plotting WLOGP (lipophilicity) vs. TPSA (polarity) to classify passive human GI absorption and brain penetration.",
    why: "Lets you see at a glance whether an R-group edit pushes a compound into or out of the gut or brain window.",
  },
  bbb_yolk: {
    title: "Egg Yolk — BBB+ (Blood-Brain Barrier Penetrant)",
    summary:
      "Inside the yellow yolk ellipse: properties favor passive diffusion across the tight blood-brain barrier into the brain.",
    ideal: "Target zone for CNS drugs; avoid for peripheral drugs if CNS side effects are unwanted",
  },
  hia_white: {
    title: "Egg White — HIA+ (Human Intestinal Absorption)",
    summary:
      "Inside the white ellipse: molecule is predicted to be well-absorbed passively across the human gut wall (but not enter the brain).",
    ideal: "Target zone for non-CNS oral drugs",
  },

  // ── ADMET-AI Categories & Key Concepts ─────────────────────────────────────
  admet_absorption: {
    title: "Absorption (ADMET-AI)",
    summary: "Models how well the drug dissolves, crosses the gut wall (HIA, Caco-2, PAMPA), and avoids P-gp efflux.",
  },
  admet_distribution: {
    title: "Distribution (ADMET-AI)",
    summary: "Models where the drug travels in the body: plasma protein binding (PPBR), volume of distribution (VDss), and brain entry (BBB).",
  },
  admet_metabolism: {
    title: "Metabolism (ADMET-AI)",
    summary: "Models CYP450 liver enzyme inhibition (drug-drug interaction risk) and metabolic substrate liability.",
  },
  admet_excretion: {
    title: "Excretion (ADMET-AI)",
    summary: "Models intrinsic clearance rate in hepatocytes/microsomes and apparent human terminal half-life.",
  },
  admet_toxicity: {
    title: "Toxicity (ADMET-AI)",
    summary: "Deep-learning safety screens for hERG cardiac QT risk, AMES mutagenicity, DILI liver toxicity, ClinTox, and Tox21 pathways.",
  },
  admet_physchem: {
    title: "Physicochemical Summary (ADMET-AI)",
    summary: "Core Lipinski and structural alert counts computed alongside the neural-network endpoints.",
  },
  drugbank_percentile: {
    title: "FDA DrugBank Percentile",
    summary:
      "Ranks this molecule's predicted value against all FDA-approved small-molecule drugs in DrugBank (0–100th percentile).",
    why: "Gives immediate context: e.g. p90 on HIA means better predicted absorption than 90% of approved drugs.",
  },
  hia: {
    title: "HIA (Human Intestinal Absorption)",
    summary: "Predicted probability (0–1) of oral absorption across the human small intestine.",
    ideal: "≥ 0.70",
  },
  bbb: {
    title: "BBB+ (Blood-Brain Barrier Penetration)",
    summary: "Predicted probability (0–1) of crossing the blood-brain barrier into the CNS.",
    ideal: "≥ 0.65 for CNS targets; < 0.30 for peripheral targets",
  },
  herg: {
    title: "hERG Cardiotoxicity Risk",
    summary: "Probability (0–1) of blocking the cardiac hERG potassium channel.",
    ideal: "< 0.35 (Caution if ≥ 0.60)",
    why: "hERG blockade prolongs the QT interval and can cause fatal arrhythmias — one of the most common reasons drugs fail.",
  },
  dili: {
    title: "DILI (Drug-Induced Liver Injury)",
    summary: "Probability (0–1) of causing clinical hepatotoxicity in humans.",
    ideal: "< 0.40 (Caution if ≥ 0.65)",
    why: "DILI is a leading cause of late-stage clinical trial termination and market withdrawals.",
  },

  // ── Read-Across ────────────────────────────────────────────────────────────
  read_across: {
    title: "GenRA / OECD Experimental Read-Across",
    summary:
      "Predicts properties for your target molecule by pulling real experimental assay & clinical data from structurally similar 'source analogs' in ChEMBL and your local library.",
    why: "Unlike a black-box neural network, Read-Across lets you inspect the exact reference drugs and measured assays behind the estimate.",
  },
  applicability_confidence: {
    title: "Applicability Domain Confidence",
    summary:
      "Measures how well your target molecule is covered by close source analogs (High ≥ 72% max similarity & ≥ 3 analogs; Moderate ≥ 52%; Low otherwise).",
    why: "Read-across estimates are far more trustworthy when multiple close chemical neighbors exist.",
  },
  tanimoto: {
    title: "Morgan (ECFP4) Tanimoto Similarity",
    summary:
      "Fingerprint overlap (0–100%) comparing circular 2-bond atom neighborhoods between your target and an analog.",
    ideal: "≥ 60% close analog; ≥ 75% very close scaffold",
    why: "Two molecules with high Tanimoto similarity generally share physicochemical and metabolic behavior.",
  },
  mcs_diff: {
    title: "MCS Diff Highlighting",
    summary:
      "Maximum Common Substructure alignment: emerald highlights atoms shared with your target; amber highlights differing R-groups.",
    why: "Instantly reveals which substituent changes explain differences in potency or toxicity.",
  },
  ion_concordance: {
    title: "Ionization Concordance",
    summary: "Indicates whether the analog has the same charge class (acid, base, neutral, zwitterion) as your target at pH 7.4.",
    why: "Acids vs. bases often behave very differently on hERG, PPBR, and tissue Kp even on similar scaffolds.",
  },
  pchembl: {
    title: "pChEMBL Potency (−log10 Molar)",
    summary:
      "Standardized potency across IC50, Ki, Kd, and EC50: pChEMBL 5 = 10 µM, 6 = 1 µM, 7 = 100 nM, 8 = 10 nM, 9 = 1 nM.",
    ideal: "≥ 7.0 (< 100 nM) potent; ≥ 5.0 off-target hERG flag",
    why: "Lets you compare binding potency apples-to-apples across different ChEMBL assay formats.",
  },
  similarity_weighted: {
    title: "Similarity-Weighted Read-Across Estimate",
    summary: "Weighted average across source analogs where closer Tanimoto neighbors carry higher weight.",
    why: "Prevents distant analogs from skewing the local SAR consensus.",
  },

  // ── PBPK & NCA ─────────────────────────────────────────────────────────────
  dose: {
    title: "Administered Dose (mg)",
    summary: "Total mass of active drug given per dosing event.",
    why: "Drives peak plasma and organ concentrations (Cmax & AUC scale linearly in this first-order PBPK model).",
  },
  route: {
    title: "Route of Administration",
    summary:
      "Oral (absorbed through gut wall & subject to liver first-pass clearance), IV Bolus (instant venous entry), or IV Infusion (constant rate over infusion hours).",
  },
  regimen: {
    title: "Dosing Regimen",
    summary: "Frequency of repeated dosing: Single, QD (once every 24h), BID (every 12h), or TID (every 8h).",
    why: "Shows drug accumulation until steady state is reached (~4–5 half-lives).",
  },
  fup: {
    title: "fup (Fraction Unbound in Plasma)",
    summary: "Fraction of drug in blood plasma that is free (not bound to albumin or α1-acid glycoprotein), from 0.001 to 1.0.",
    why: "Only free (unbound) drug can cross into organs, engage the pharmacological target, or get cleared by liver/kidneys.",
  },
  cl_int: {
    title: "CLint (Hepatic Intrinsic Clearance)",
    summary: "Raw metabolic enzyme capacity in liver microsomes (µL/min/mg protein) before blood-flow limitation.",
    why: "Higher CLint increases liver extraction, lowers oral bioavailability (F%), and shortens half-life.",
  },
  fa: {
    title: "Fa (Fraction Absorbed from Gut)",
    summary: "Fraction of an oral dose (0–1) that dissolves and crosses the intestinal wall into the portal vein.",
    why: "Low solubility or P-gp efflux lowers Fa, capping maximum possible oral bioavailability.",
  },
  ka: {
    title: "ka (First-Order Oral Absorption Rate Constant)",
    summary: "Speed (in hr⁻¹) at which dissolved drug moves from gut lumen into gut wall and portal blood.",
    why: "Higher ka produces an earlier, sharper Cmax peak (shorter Tmax).",
  },
  rbp: {
    title: "Rbp (Blood-to-Plasma Concentration Ratio)",
    summary: "Ratio of whole-blood drug concentration to plasma concentration (accounts for partitioning into red blood cells).",
    ideal: "~1.0 neutral; ~0.55 acids; > 1.0 basic/RBC-binding",
  },
  renal_gfr: {
    title: "Renal GFR Scale",
    summary: "Multiplier on healthy kidney glomerular filtration (~125 mL/min at 1.0). Set to 0.5 or 0.25 to simulate renal impairment.",
    why: "Tests whether kidney impairment causes dangerous exposure buildup for renally cleared drugs.",
  },
  cmax: {
    title: "Cmax (Peak Plasma Concentration)",
    summary: "Highest drug concentration reached in venous plasma during the simulation window.",
    why: "Needs to exceed target IC50/EC50 (efficacy) while staying safely below toxic/hERG thresholds.",
  },
  tmax: {
    title: "Tmax (Time to Peak Concentration)",
    summary: "Time in hours after dosing when Cmax is achieved.",
    why: "IV bolus peaks at t=0; typical oral small molecules peak around 0.5–3 hours.",
  },
  auc_inf: {
    title: "AUC (Area Under the Concentration–Time Curve)",
    summary: "Total integrated systemic drug exposure over time (ng·hr/mL).",
    why: "Overall exposure metric most closely linked to total efficacy and dose-dependent toxicity.",
  },
  half_life: {
    title: "t1/2 (Terminal Elimination Half-Life)",
    summary: "Hours required for plasma concentration to drop by 50% during the elimination phase.",
    ideal: "4 – 16 hr ideal for QD/BID oral dosing",
    why: "Too short (< 2h) requires frequent dosing; too long (> 48h) risks slow accumulation.",
  },
  vss: {
    title: "Vss (Steady-State Volume of Distribution)",
    summary: "Apparent volume (L/kg) showing how extensively the drug distributes out of blood into body tissues.",
    ideal: "0.2–0.7 L/kg (vascular/extracellular); > 2 L/kg (extensive tissue/fat binding)",
    why: "Higher Vss spreads drug into organs and lengthens half-life (t1/2 ≈ 0.693 × Vss / CL).",
  },
  total_cl: {
    title: "Total Systemic Clearance (CL)",
    summary: "Volume of plasma completely cleared of drug per minute per kg body weight (hepatic + renal).",
    ideal: "< 5 mL/min/kg low; 5–12 moderate; > 15 high",
    why: "High clearance rapidly eliminates the drug, requiring larger or more frequent doses.",
  },
  hepatic_er: {
    title: "Hepatic Extraction Ratio (ER)",
    summary: "Fraction of drug entering the liver that is metabolized in a single pass (0–100%).",
    why: "High oral ER (e.g. > 70%) causes heavy first-pass loss before the drug ever reaches systemic circulation.",
  },
  bioavailability: {
    title: "Oral Bioavailability (F%)",
    summary: "Percentage of an oral dose reaching systemic circulation intact: F = Fa × (1 − Hepatic ER).",
    ideal: "≥ 30%–50% good; < 10% poor oral exposure",
    why: "Determines what oral dose is needed in patients to match IV exposure.",
  },
  rodgers_rowland: {
    title: "Rodgers & Rowland Mechanistic Tissue Kp",
    summary:
      "Equations predicting organ-to-plasma partitioning from lipophilicity, fup, ionization (acid/base/neutral), and measured human tissue lipid/protein water fractions.",
    why: "Explains why basic lipophilic drugs concentrate in lung/brain while lipophilic neutrals accumulate in adipose fat.",
  },
  kp: {
    title: "Kp (Tissue-to-Plasma Partition Coefficient)",
    summary: "Equilibrium ratio of drug concentration inside an organ vs. venous plasma.",
    why: "High Kp means the drug preferentially concentrates inside that organ.",
  },
  auc_ratio: {
    title: "Tissue / Plasma AUC Ratio",
    summary: "Total dynamic exposure in an organ divided by systemic plasma exposure over the simulated timeframe.",
    why: "Reveals organ-specific accumulation (useful for brain target engagement or liver/kidney safety).",
  },
  units_um: {
    title: "Concentration Units (ng/mL vs. µM)",
    summary: "ng/mL measures mass concentration (clinical PK standard); µM divides by MW so you can compare directly to biochemical IC50/Ki assays.",
  },
  log_scale: {
    title: "Linear vs. Log Y-Axis",
    summary: "Logarithmic scale turns exponential elimination decay into a straight line, making multi-compartment distribution and terminal half-life easy to inspect.",
  },

  // ── Phase 2 Learner Glossary ───────────────────────────────────────────────
  atom_attribution: {
    title: "Atom-Level Property & Risk Attribution",
    summary: "Shades every atom in the molecule by how much it pushes a physicochemical descriptor or ADMET model prediction up or down.",
    why: "Turns black-box AI scores into concrete structural edits — showing which exact ring or amine drives cLogP, TPSA, or hERG/DILI risk.",
  },
  crippen_map: {
    title: "Wildman-Crippen Lipophilicity Map",
    summary: "Exact atomic LogP decomposition: red atoms make the molecule greasier (+LogP) while blue/cyan polar groups make it more water-soluble (−LogP).",
  },
  gpu_occlusion: {
    title: "Counterfactual GPU Toxicity Occlusion",
    summary: "Ablates or neutralizes one atom at a time and re-scores every analog in batch on your local GPU to measure each atom's causal impact on the deep learning model.",
    why: "Highlights the exact functional group responsible for hERG, DILI, AMES, or CYP3A4 flags.",
  },
  pmi_shape: {
    title: "PMI 3D Shape Triangle (Rod / Disc / Sphere)",
    summary: "Plots normalized Principal Moments of Inertia (NPR1 vs. NPR2) from 3D conformer geometry to classify a molecule as flat/rod-like, disc-like, or 3D spherical.",
    ideal: "Moving away from the flat Rod-Disc edge improves solubility and reduces off-target promiscuity.",
  },
  etkdg_conformer: {
    title: "ETKDGv3 + MMFF94s 3D Conformer Ensemble",
    summary: "Generates low-energy 3D spatial shapes respecting crystallographic torsion preferences, minimized with the MMFF94s small-molecule force field.",
  },
  vina_affinity: {
    title: "Estimated Binding Affinity (ΔG, kcal/mol)",
    summary: "Empirical AutoDock Vina docking score estimating free energy of binding inside the protein pocket (combining steric fit, H-bonds, hydrophobic contact, and torsional entropy).",
    ideal: "< −7.0 kcal/mol (~µM); < −9.0 kcal/mol (nM-grade fit)",
    why: "More negative kcal/mol indicates tighter predicted receptor complementarity.",
  },
  ligand_efficiency: {
    title: "Ligand Efficiency (LE)",
    summary: "Binding energy per heavy atom: LE = −ΔG / N_heavy (kcal/mol per non-hydrogen atom).",
    ideal: "≥ 0.30 kcal/mol per heavy atom",
    why: "Prevents picking bloated 'greasy' ligands just because they add atoms; rewards compact, high-quality binding.",
  },
  plif: {
    title: "3D Protein-Ligand Interaction Fingerprint (PLIF)",
    summary: "Lists specific receptor amino-acid contacts within geometric cutoffs: H-bonds (≤ 3.5 Å), salt bridges (≤ 4.5 Å), hydrophobic packing (≤ 4.2 Å), and steric clashes (< 2.0 Å).",
  },
  ddi_mode: {
    title: "Drug-Drug Interaction (DDI) Co-Medication",
    summary: "Simulates co-administering a CYP enzyme inhibitor (reducing hepatic CLint to 20–50%, spiking AUC) or CYP inducer like rifampin (3x faster clearance, dropping exposure).",
  },
  hepatic_impairment: {
    title: "Hepatic Impairment (Child-Pugh A/B/C)",
    summary: "Models cirrhotic liver dysfunction by scaling down intrinsic metabolic clearance and hepatic blood flow while raising unbound fraction (fup) from lower plasma albumin.",
  },
  food_effect: {
    title: "Fasted vs. Fed (High-Fat Meal) Absorption",
    summary: "Delayed gastric emptying slows absorption rate (lower ka / later Tmax), while bile micelles and splanchnic blood flow boost Fa for lipophilic (cLogP > 2) BCS Class II compounds.",
  },
  therapeutic_window: {
    title: "Therapeutic Window (MEC to MTC)",
    summary: "Concentration zone above Minimum Effective Concentration (MEC) and below Minimum Toxic Concentration (MTC). Time-in-window measures how long plasma stays safe and efficacious.",
  },
  som_metabolism: {
    title: "CYP450 Metabolic Soft Spots (Phase I)",
    summary: "Identifies metabolically labile C–H, N–CH3, O–CH3, ester, and aromatic sites attacked by liver CYP enzymes, generating putative metabolites and predicting their toxicity.",
  },
  reactive_metabolite: {
    title: "Reactive Metabolite Risk",
    summary: "Flags bioactivation pathways (such as epoxidation or PAINS/Brenk alerts formed after Phase I metabolism) that can covalently bind liver proteins and trigger idiosyncratic DILI.",
  },
  r_group_enum: {
    title: "Combinatorial R-Group Enumeration",
    summary: "Systematically attaches medicinal-chemistry substituents at defined attachment vectors ([*:1], [*:2]) on a core scaffold and scores the entire virtual library on your GPU.",
  },
  pareto_frontier: {
    title: "Multi-Parameter Pareto Frontier",
    summary: "Highlights non-dominated compounds where you cannot improve one objective (e.g., Bioavailability or QED) without sacrificing another (e.g., hERG safety or cLogP).",
  },
  mmp: {
    title: "Matched Molecular Pairs (MMP)",
    summary: "Automatically finds pairs of compounds differing by a single substituent swap at the same core and averages their property shifts (ΔcLogP, ΔQED, ΔhERG, ΔF%) across your series.",
  },
  ph_logd_curve: {
    title: "pH-Dependent Distribution (LogD vs. pH)",
    summary: "Shows effective lipophilicity across physiological compartments: Stomach (pH 1.5), Lysosome (pH 5.5), Small Intestine (pH 6.5), and Blood (pH 7.4).",
    why: "Weak acids are neutral and well-absorbed in acidic GI fluid, whereas weak bases ionize in stomach acid (dissolving well) and cross membranes once pH rises in the gut/blood.",
  },
  admet_scorecard: {
    title: "6-Axis ADMET Executive Scorecard",
    summary: "Distills all 41 deep-learning endpoints and RDKit rules into 6 balanced 0–100 desirability axes: Absorption, CNS/BBB, CYP Safety, Clearance, Tox Safety, and Drug-Likeness.",
  },
  selectivity_panel: {
    title: "8-Target Selectivity & Off-Target Docking Panel",
    summary: "Docks your compound across 8 human/pathogen crystal pockets (including anti-targets hERG Kv11.1 and CYP3A4) to highlight potency vs. cardiotoxicity/DDI selectivity gaps.",
  },
  mpo_fitness: {
    title: "Composite Lead MPO Fitness Score (0–100)",
    summary: "Weights QED drug-likeness, hERG cardiotoxicity safety, DILI hepatotoxicity safety, simulated 100 mg oral Bioavailability (F%), Lipinski/alert cleanliness, synthetic accessibility, and optional 3D docking affinity.",
  },
  evolutionary_opt: {
    title: "Closed-Loop Evolutionary Lead Optimization",
    summary: "Alternates between Gemini med-chem ideation and local GPU multi-parameter scoring across multiple generations, feeding top elites and exact failure reasons into each next round.",
  },
  retrosynthesis: {
    title: "Retrosynthesis & Forward Route Planner",
    summary: "Deconstructs a target molecule into commercially available building blocks and step-by-step lab reactions validated by RDKit with reagents, solvents, expected yields, and safety flags.",
  },
  ich_m7: {
    title: "ICH M7 Mutagenic & Reactive Intermediate Check",
    summary: "Screens starting materials and synthetic intermediates for DNA-reactive mutagenic impurities (alkyl halides, epoxides, aromatic nitro groups, primary anilines, hydrazines, Michael acceptors) regulated under FDA/EMA ICH M7.",
  },
  doc2mol: {
    title: "Doc2Mol Multimodal SAR Extraction",
    summary: "Reads PDF papers, patent Markush tables, or R-group screenshots using Gemini Vision, expands R-groups into full SMILES, and validates every chemical graph via RDKit before screening.",
  },
  literature_dossier: {
    title: "PubMed & OpenAlex Literature Dossier",
    summary: "Queries NCBI PubMed and OpenAlex in real time for peer-reviewed papers, citations, and open-access PDFs, then cross-references published class liabilities against your compound's ADMET profile.",
  },
  // ── Experimental Provenance, QSAR & Plant Biokinetics ─────────────────────
  iuclid_oht: {
    title: "IUCLID 6 & OECD Harmonised Templates (OHT XML)",
    summary:
      "Structured XML regulatory study archives (.i6z) carrying Phys-Chem, Environmental Fate, Ecotox, and Mammalian Tox endpoint records with GLP and reliability metadata.",
    why: "Directly separates verified regulatory lab studies from computational estimates so downstream models and dossiers cite exact evidence provenance.",
  },
  klimisch_score: {
    title: "Klimisch Reliability Score (K1–K4)",
    summary:
      "Standard regulatory reliability scale: K1 (reliable without restriction), K2 (reliable with restrictions), K3 (not reliable), K4 (not assignable).",
    ideal: "K1–K2 for QSAR training & fate anchoring",
    why: "MolLab restricts experimental QSAR extraction and environmental fate anchoring to Klimisch 1–2 studies by default.",
  },
  oecd_toolbox: {
    title: "OECD QSAR Toolbox 4.9 (Profilers & Experimental DB)",
    summary:
      "Regulatory hazard assessment engine supplying 70+ mechanistic profilers (Cramer class, DNA/protein binding, sensitization), metabolic simulators, and curated experimental toxicology records.",
    why: "Combines mechanistic alert trees with experimental read-across from real ECHA/EFSA/ECOTOX databases.",
  },
  measured_anchoring: {
    title: "Measured-Anchored Modeling (EXPERIMENTAL vs. IN SILICO)",
    summary:
      "Anchoring downstream fate and risk simulators (Soil DT50, log Koc, Aquatic EC50, Honeybee LD50) to verified Klimisch 1–2 IUCLID/OECD lab measurements instead of pure in silico defaults.",
    why: "Prevents generic QSAR regressions from overriding known lab measurements while keeping explicit provenance badges everywhere.",
  },
  scaffold_cv: {
    title: "Murcko Scaffold CV vs. Random CV",
    summary:
      "Cross-validation split grouped by Bemis-Murcko core scaffold so structurally similar analogs cannot leak between training and validation folds.",
    ideal: "High Scaffold R² / ROC-AUC indicates series generalization",
    why: "Random splits often look overly optimistic on congeneric series; Scaffold CV tests whether your QSAR truly predicts novel chemical cores.",
  },
  featurizer_benchmark: {
    title: "Auto-Featurizer Benchmarking",
    summary:
      "Compares multiple molecular representations (Morgan + Physchem, MACCS, RDKit 2D Rich, Pharm2D, 3D USRCAT) under identical Murcko Scaffold CV splits.",
    why: "Different endpoints respond to different descriptors (e.g., whole-molecule polarity for Log Kow vs. 2D/3D pharmacophores for receptor binding).",
  },
  briggs_tscf: {
    title: "Briggs Transpiration Stream Concentration Factor (TSCF)",
    summary:
      "Dimensionless ratio (0–1) describing passive root uptake from soil water into plant xylem transpiration sap.",
    ideal: "Peaks around neutral LogP ≈ 1.8 (~0.75)",
    why: "Very polar molecules cross root lipid membranes poorly, whereas overly lipophilic ones stick to root cortex and organic matter.",
  },
  kleier_phloem: {
    title: "Kleier Phloem Mobility Model (Acid Trapping)",
    summary:
      "Predicts downward systemic transport in alkaline phloem sap (pH ~8) from pKa and LogP.",
    ideal: "Weak acids (pKa 3–5) with moderate lipophilicity (LogP 0–3)",
    why: "Weak acids cross membranes out of the acidic apoplast (pH 5.5), then ionize in alkaline phloem sap and become ion-trapped toward growing roots.",
  },
  rainfastness: {
    title: "Foliar Uptake, Cuticular Wax Pool & Rainfastness",
    summary:
      "Kinetics of leaf-surface spray penetration across the waxy cuticle before a rainfall wash-off event, shaped by cLogP, MW, esterification, and tank adjuvants.",
    why: "Poorly penetrating actives wash off leaves during early rain unless formulated as lipophilic esters or paired with penetrating surfactants.",
  },
  custom_smarts: {
    title: "Custom SMARTS Substructure Rules",
    summary:
      "User-defined RDKit SMARTS patterns (such as sulfonylurea carryover motifs, -OCF2- PFAS ethers, or acylhydrazones) screened live across Profiler, Hit Discovery, and the Agent.",
    why: "Captures project-specific regulatory, patent, or chemotype liabilities right alongside built-in PAINS, Brenk, and ICH M7 filters.",
  },
};
