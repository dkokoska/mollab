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
  pharma_fih_dose: {
    title: "FIH Dose Estimation & Target Occupancy",
    summary: "Combines steady-state unbound concentration (Cu = C × fup, adjusted by BBB Kp,uu in brain) with target IC50/Ki to estimate human QD/BID doses, hERG Redfern 30× margin, DILI Rule of Two, and FDA BSA-scaled MRSD starting doses.",
    why: "Translates potency measured in vitro directly into human clinical dosing feasibility and safety headroom.",
  },
  virtual_pop_pk: {
    title: "Virtual Patient Cohort & Special Populations",
    summary: "Monte Carlo inter-individual variability simulation (N=100) sampling realistic CV% on clearance, volume, bioavailability, and body weight alongside a 7-phenotype fold-change matrix (Pediatric, Elderly, Obese, CYP PM, Child-Pugh B, CKD).",
    why: "Reveals what percentage of real patients stay inside the therapeutic window and flags subgroups needing dose adjustment.",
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
  opsin_iupac: {
    title: "OPSIN Systematic IUPAC Parser",
    summary:
      "Grammar-based IUPAC name-to-structure engine (Open Parser for Systematic IUPAC Nomenclature) that converts systematic chemical names like 2-(4-isobutylphenyl)propanoic acid into canonical SMILES and InChI.",
    why: "Unlike database lookups (PubChem/ChEMBL), OPSIN parses novel patent or textbook IUPAC names deterministically even when the exact molecule has never been registered.",
  },
  structure_ocr: {
    title: "Structure Image OCR (MolScribe GPU / Vision)",
    summary:
      "Translates 2D skeletal chemical drawings from screenshots, clipboard pastes, or patent figures into RDKit-validated SMILES using local PyTorch GPU MolScribe (Swin-Base image-to-graph) with optional Gemini Vision fallback for multi-structure pages.",
    why: "Lets chemists paste or drop any structure figure straight into MolLab without redrawing bonds atom by atom.",
  },
  public_harvest: {
    title: "On-Demand Public Harvest (ChEMBL & PubChem)",
    summary:
      "Fetches curated agrochemical and medicinal-chemistry compound series (10 built-in ChEMBL/PubChem presets or custom keyword/MW queries) with canonical SMILES and bioactivity/property metadata, ready to import directly into a Project or Screening Pool.",
    why: "Eliminates manual SMILES gathering so chemists can assemble real benchmark cohorts, scaffold families, or custom target series in seconds.",
  },
  starter_deck: {
    title: "Offline Local Starter Deck (37,000+ Indexed Compounds)",
    summary:
      "Instant local browser over MolLab's indexed reference libraries (HRAC/FRAC/IRAC pesticides, ApisTox, EFSA/ECOTOX, ChemDiv, and ChEMBL agro/pharma slices) with class filtering, search, and balanced Surprise Me sampling.",
    why: "Works 100% offline with zero external API latency so you can jump straight into profiling, comparison, or Hit Discovery from realistic reference scaffolds.",
  },
  case_studies: {
    title: "Real-World Case Studies (Pharma, Agro & Classics)",
    summary:
      "Curated discovery narratives spanning kinase resistance (Imatinib, Osimertinib), oral peptidomimetic pruning (Nirmatrelvir), cryptic pockets & atropisomerism (Sotorasib), bRo5 PPI drugs (Venetoclax), agro optimization (Azoxystrobin, Mesotrione, Chlorantraniliprole), and stereochemical/mechanistic classics (Thalidomide/Lenalidomide, Aspirin).",
    why: "Pairs Dual View (Plain English + Chemist Mechanism) storytelling with 1-click MolLab launches so concepts can be tested immediately against real structures.",
  },
  ir_spectroscopy: {
    title: "Infrared (IR) & GFN2-xTB Vibrational Spectroscopy",
    summary:
      "Measures infrared light absorbed when chemical bonds stretch and bend. Stiffer bonds (C=O, O–H, C≡N) and lighter atoms vibrate at higher wavenumbers (cm⁻¹).",
    why: "Identifies functional groups unambiguously—and GFN2-xTB --ohess animates those exact 3D bond vibrations live.",
  },
  mass_spec_isotopes: {
    title: "Mass Spectrometry: Adducts, Cl/Br Isotopes & Neutral Losses",
    summary:
      "Weighs exact monoisotopic mass (M), common LC-MS adducts ([M+H]⁺, [M+Na]⁺, [M-H]⁻), natural heavy-isotope patterns (3:1 ³⁷Cl, 1:1 ⁸¹Br), and fragment losses (-15 CH3, -18 H2O, -43 COCH3).",
    why: "Verifies molecular weight, nitrogen parity (Nitrogen Rule), and halogen counts within 0.001 Da.",
  },
  nmr_equivalence: {
    title: "¹H / ¹³C NMR Topological Symmetry & n+1 Splitting",
    summary:
      "Chemically equivalent protons or carbons share a single NMR resonance whose integration equals the atom count and whose ¹H multiplet splits according to neighboring protons (n+1 rule).",
    why: "Maps out molecular connectivity and symmetry—for example distinguishing para-disubstituted (2 signals) from ortho-disubstituted (4 signals) rings.",
  },
  hplc_resolution: {
    title: "Chromatographic Theoretical Plates (N) & Resolution (Rs)",
    summary:
      "Theoretical plates N = 5.54·(tR / W₁/₂)² quantify column peak sharpness, while adjacent peak resolution Rs = 2·ΔtR / (Wb1 + Wb2) measures separation completeness (Rs ≥ 1.5 = baseline resolved).",
    why: "Lets analysts quantify purity (Area %) and method separation quality directly from uploaded HPLC or GC CSV traces.",
  },
  jcamp_mzml: {
    title: "Open Instrument Formats (JCAMP-DX, mzML, MGF, CSV)",
    summary:
      "Vendor-neutral open formats for IR/NMR/UV-Vis spectroscopy (JCAMP-DX .jdx/.dx), LC-MS/MS mass spectrometry (mzML, MGF), and chromatographic detector traces (CSV/TSV).",
    why: "Allows drag-and-drop peak integration and direct cosine-similarity overlay against MolLab's predicted spectra.",
  },
  homo_lumo_orbitals: {
    title: "3D HOMO & LUMO Molecular Orbitals",
    summary:
      "Quantum wavefunctions evaluated in 3D space showing positive/negative phase lobes of the Highest Occupied Molecular Orbital (HOMO, electron donor) and Lowest Unoccupied Molecular Orbital (LUMO, electron acceptor).",
    why: "Pinpoints exactly which π bonds or lone pairs participate in reactivity, light absorption, and redox chemistry.",
  },
  dihedral_torsion_pes: {
    title: "0–360° Relaxed Dihedral Torsion Scan (PES)",
    summary:
      "Rotates a single bond in 15° increments while relaxing surrounding bonds to map steric clashes (eclipsed maxima) vs. favorable staggered/gauche/anti conformations in kcal/mol.",
    why: "Reveals conformational preferences, bioactive strain penalties, and hindered rotation kinetics.",
  },
  atropisomerism: {
    title: "Atropisomerism & Hindered Biaryl Barriers",
    summary:
      "When bulky ortho substituents on a biaryl axis raise the rotational barrier above ~18–23 kcal/mol, twisted left- and right-handed conformers interconvert slowly enough to isolate as distinct chiral atropisomers.",
    why: "Critical in medicinal and agro chemistry where axial chirality governs target potency and metabolic selectivity.",
  },
  cip_chirality_meso: {
    title: "CIP (R/S, E/Z) Chirality & Meso Mirror Superposition",
    summary:
      "Cahn-Ingold-Prelog (CIP) rules rank substituents by atomic number to assign (R)/(S) handedness. Enantiomers are non-superimposable mirror images, whereas meso compounds contain internal mirror symmetry and overlap cleanly.",
    why: "Distinguishes chiral enantiomer pairs from symmetrical meso traps in 3D space via Kabsch superposition RMSD.",
  },
  uvvis_chromophore_color: {
    title: "UV-Vis Conjugated Chromophore & Complementary Color",
    summary:
      "Longer conjugated π-electron chains (and donor–acceptor push–pull substituents) shrink the HOMO–LUMO energy gap, shifting light absorption from UV into the visible spectrum and giving the eye its complementary transmitted color.",
    why: "Explains visually why Aspirin is white/colorless, β-Carotene is orange, Curcumin is yellow, and Indigo is deep blue.",
  },
  ertl_ifg: {
    title: "Ertl Functional Group Identification (IFG)",
    summary:
      "Peter Ertl's unbiased graph algorithm automatically detects every reactive heteroatom island and multiple bond in a molecule without relying on a rigid checklist.",
    why: "Pinpoints nucleophilic, electrophilic, and acidic functional handles along with protecting-group conflicts before synthesis.",
  },
  atom_economy: {
    title: "Green Chemistry Atom Economy (%)",
    summary:
      "Measures what percentage of the total molecular weight of all starting materials actually ends up inside the desired product: (MW_product / Σ MW_reactants) × 100%.",
    why: "100% Atom Economy additions (Diels–Alder, CuAAC Click, Urea addition) generate zero stoichiometric salt or water waste.",
  },
  fukui_frontier_match: {
    title: "Quantum Fukui Nucleophile / Electrophile Matchmaker",
    summary:
      "Compares frontier orbital energy gaps (|HOMO_nuc − LUMO_elec|) across two reactants and pinpoints the exact nucleophilic atom (max Fukui f⁻) and electrophilic atom (max Fukui f⁺).",
    why: "Explains from first principles which reactant donates electrons, which accepts them, and which specific bond forms first.",
  },
  reaction_smarts: {
    title: "SMARTS Reaction Templates & Regioselectivity",
    summary:
      "Formalizes bond-making and bond-breaking patterns in cheminformatics so mixtures of two reactants can be virtually coupled, sanitized, and checked for competing side-isomers.",
    why: "Enables rapid mix-and-test reaction exploration and 1-click saving of synthetic products directly into a Project Library.",
  },
  henderson_hasselbalch_microspecies: {
    title: "Henderson–Hasselbalch Microspecies Titration (pH 0–14)",
    summary:
      "Computes how acidic and basic groups gain or lose protons as pH changes, tracking zwitterionic species, net charge, LogD(pH), and pH-dependent aqueous solubility.",
    why: "Determines absorption across stomach (pH 1.5), rhizosphere (pH 5.5), blood (pH 7.4), and alkaline plant phloem (pH 8.0).",
  },
  ich_lod_loq: {
    title: "ICH Q2(R1) Analytical Calibration, LOD & LOQ",
    summary:
      "Fits ordinary or weighted (1/x, 1/x²) standard curves to compute Limit of Detection (LOD = 3.3σ/S), Limit of Quantification (LOQ = 10σ/S), and 95% confidence bounds for unknown samples.",
    why: "Prevents trusting trace peaks that fall below noise or instrument quantification limits.",
  },
  four_pl_hill_ic50: {
    title: "4-Parameter Logistic (4PL) Dose–Response & IC50",
    summary:
      "Fits Top, Bottom, IC50/EC50, and Hill slope to concentration–response curves with 95% confidence intervals and pIC50 conversion.",
    why: "Writes validated wet-lab potency straight into Project Library cards to guide QSAR retraining.",
  },
  michaelis_menten_arrhenius: {
    title: "Michaelis–Menten Enzyme Saturation & Arrhenius Stability",
    summary:
      "Models enzyme velocity saturation (Vmax, Km, Lineweaver–Burk) and temperature-accelerated degradation (activation energy Ea and half-life t½ at 25 °C vs 37 °C).",
    why: "Connects raw bench assay tables directly to metabolic clearance and shelf-life stability decisions.",
  },
  literature_dossier: {
    title: "PubMed & OpenAlex Literature Dossier",
    summary: "Queries NCBI PubMed and OpenAlex in real time for peer-reviewed papers, citations, and open-access PDFs, then cross-references published class liabilities against your compound's ADMET profile.",
  },
  chemistry_pulse: {
    title: "Chemistry Pulse (Live Journals & Industry News)",
    summary: "Aggregates 10 curated chemistry news feeds, blogs (C&EN, In the Pipeline, Chemistry World), and recent peer-reviewed journal articles via OpenAlex (J. Med. Chem., NRDD, J. Agric. Food Chem., Pest Manag. Sci., OPRD, J. Cheminf.) with SQLite caching and offline curated classics.",
    why: "Connects real-world chemistry headlines directly to MolLab workflows via 1-click Profile <Molecule>, Extract in Doc2Mol, Target Dossier, and Lab Notebook capture.",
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
  epa_ctx: {
    title: "US EPA CompTox / CTX API (ToxCast · ToxValDB · OPERA)",
    summary:
      "Programmatic access to EPA's DSSTox chemical registry (DTXSID), high-throughput ToxCast/Tox21 bioassay AC50 hits, ToxValDB points of departure (RfD, ADI, NOAEL, LD50), cancer/genetox calls, PFAS/EDSP/FIFRA/TSCA regulatory lists, and OPERA fate predictions.",
    ideal: "Low ToxCast hit rate, negative cancer/genetox calls, and clean regulatory list flags",
    why: "Bridges in silico screening with authoritative US EPA bioassay and regulatory hazard evidence — cached locally for 30 days per molecule.",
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
  invitro_inplanta_gap: {
    title: "Why In Vitro Potency Fails to Translate In Planta",
    summary:
      "A nanomolar enzyme inhibitor in a cell-free buffer frequently fails in whole-plant assays because it must overcome six sequential barriers: (1) spray-surface crystallization/photolysis, (2) cuticular wax trapping or polar exclusion, (3) subcellular organelle mismatch & vacuolar ion-trapping, (4) rapid Phase I–III plant detoxification (NTSR), (5) wrong xylem vs. phloem vascular direction, and (6) high endogenous chloroplast substrate competition or paralog buffering.",
    ideal: "Balanced foliar entry (LogP 1–3.5), low crystal lattice energy, metabolic stability & target-matched ionization",
    why: "Optimizing enzyme Ki alone ignores foliar delivery, organelle partitioning, and plant xenobiotic clearance—explaining why potent biochemical hits often show zero greenhouse efficacy.",
  },
  surface_crystal_lockup: {
    title: "1. Surface Loss & Crystal Lattice Lock-Up (Pre-Entry)",
    summary:
      "Flat, high-melting-point aromatics (low Fsp3, strong π-stacking) crystallize as spray droplets evaporate and never redissolve into the cuticle. UV photolysis (enones, nitroaromatics, conjugated dienes) or volatilization also removes active before cuticular entry.",
    ideal: "Lower crystal packing / higher Fsp3, UV-stable chromophores, low volatility",
    why: "Once an active precipitates as an insoluble crystal on the leaf surface or degrades under sunlight, virtually zero fraction reaches the leaf apoplast regardless of enzyme affinity.",
  },
  cuticle_wax_vs_polar: {
    title: "2. Cuticular Wax Trapping vs. Polar Exclusion",
    summary:
      "Too polar (logP < 0, TPSA > 120 Å², or ionized at spray pH ~5.5): excluded by waxy cutin unless formulated as a lipophilic pro-herbicide ester (e.g., 2,4-D ester, halauxifen-methyl, quizalofop-P-ethyl) or carried by a transporter (rare, like glyphosate). Too lipophilic (logP > 4.5): dissolves into epicuticular wax and stays trapped, never desorbing into the aqueous leaf apoplast.",
    ideal: "Spray-form logP ~1.0–3.5, TPSA < 120 Å², or cleavable pro-herbicide ester",
    why: "Cuticular penetration is biphasic—compounds must enter lipophilic epicuticular wax and then desorb into the aqueous apoplast.",
  },
  organelle_vacuole_trapping: {
    title: "3. Subcellular Organelle Mismatch & Vacuolar Sequestration",
    summary:
      "Many herbicide targets (HPPD, ALS, PPO, EPSPS, ACCase, DXS, PDS) reside inside the chloroplast stroma (pH ≈ 8.0 in light, double envelope) or mitochondrial matrix (pH ≈ 7.8), not the cytosol (pH ≈ 7.2). Weak bases (pKa 6–9) get massively ion-trapped inside the acidic plant vacuole (pH ≈ 5.0–5.5), starving the chloroplast of free drug; weak acids (pKa 3–5.5) concentrate naturally into alkaline phloem sieve tubes and chloroplast stroma (Kleier / Trapp ion-trapping).",
    ideal: "Weak acids (pKa 3–5.5) for chloroplast/phloem targets; avoid basic vacuole traps (pKa 6–9)",
    why: "A major blind spot in standard ADME models: bulk leaf concentration can appear high while free inhibitor concentration at the plastidic enzyme is effectively zero.",
  },
  plant_ntsr_detox: {
    title: "4. Rapid Plant Xenobiotic Detoxification (Phase I–III / NTSR)",
    summary:
      "Plants express dense networks of CYP450s (CYP81A/71A/72A), Glutathione S-Transferases (GSTs, rapidly conjugating activated aryl halides, sulfonylureas, chloroacetamides), UDP-Glucosyltransferases (UGTs, immediately glucosidating free phenols, acids, and amines), and ABC/MATE transporters that pump conjugates into the vacuole.",
    ideal: "Protect CYP/GST/UGT soft-spots to maintain in planta t1/2 well above 2 hours",
    why: "An unprotected metabolic soft-spot can drop in planta t1/2 below 2 hours—never maintaining lethal target occupancy and driving non-target-site resistance (NTSR).",
  },
  vascular_tissue_mismatch: {
    title: "5. Wrong Vascular Direction for the Target Tissue",
    summary:
      "Meristematic MoAs (ALS, ACCase, Auxin, EPSPS, HPPD) need phloem mobility to reach growing tips and roots. Strictly xylem-mobile or contact compounds only scorch sprayed mature leaves while weeds regrow from meristems.",
    ideal: "Phloem-mobile (acid-trapped or ambimobile) for meristematic MoAs",
    why: "Matching systemic vascular direction to the target tissue anatomy is essential for whole-plant kill rather than cosmetic leaf burn.",
  },
  target_biochem_buffering: {
    title: "6. Target-Site Biochemistry & Cellular Buffering",
    summary:
      "High endogenous substrate ([S] ≫ Km): chloroplast substrate pools (pyruvate, shikimate/PEP, HPP, ATP) can be millimolar, requiring much tighter Ki or slow-tight-binding kinetics via the Cheng–Prusoff shift IC50,cell ≈ Ki(1 + [S]/Km). Plants also often carry redundant plastidic/cytosolic isoenzymes (paralogs) or rapidly resynthesize target protein.",
    ideal: "Sub-nanomolar Ki, slow-tight-binding kinetics, and redundant paralog coverage",
    why: "Inhibiting one recombinant isoform in low-substrate buffer won't kill the plant if millimolar endogenous substrates outcompete the compound or a second isoform rescues flux.",
  },
  pro_herbicide_ester: {
    title: "Pro-Herbicide Ester (Trojan Horse Strategy)",
    summary:
      "Neutralizing a polar carboxylic acid as a methyl, ethyl, or isooctyl ester raises lipophilicity so the spray crosses waxy leaves fast; plant carboxylesterases inside cells then hydrolyze the ester back into the active acid.",
    ideal: "Spray ester cLogP ~2.0–3.5 cleaving to active acid pKa ~3.0–4.5",
    why: "Solves the spray paradox: charged acids bounce off leaf wax, whereas pro-esters sneak through the cuticle and unlock phloem + chloroplast ion trapping once inside.",
  },
  vacuolar_trapping: {
    title: "Acidic Vacuole Base Trapping (pH 5.2 Sink)",
    summary:
      "Because plant vacuoles make up ~70% of cell volume and sit at acidic pH ~5.2, weak bases (pKa 6–9) protonate inside the vacuole sap and cannot diffuse back out across the tonoplast membrane.",
    ideal: "Avoid aliphatic basic amines (pKa 6–9) unless the target itself resides in the vacuole",
    why: "Weak bases often show massive bulk leaf tissue concentrations while delivering near-zero free active inside the chloroplast stroma or cytosol.",
  },
  chloroplast_stroma_trapping: {
    title: "Chloroplast Stroma Acid Trapping (pH 8.0)",
    summary:
      "In sunlight, photosynthetic proton pumping raises chloroplast stroma pH to ~8.0. Neutral weak-acid molecules diffuse across the plastid envelope, deprotonate in alkaline stroma, and accumulate several-fold over cytosol/apoplast.",
    ideal: "Weak acids with pKa ~3.0–5.5 targeting plastidic enzymes (HPPD, ALS, ACCase, EPSPS)",
    why: "Turns the plant's own photosynthesis pH gradient into an active concentration pump directly around plastidic herbicide targets.",
  },
  cheng_prusoff_shift: {
    title: "Cheng–Prusoff Cellular Shift (IC50,eff = Ki · (1 + [S]/Km))",
    summary:
      "Inside living plant organelles, millimolar natural substrates ([S] ≫ Km) compete directly against reversible competitive inhibitors, inflating the effective concentration required to shut down the pathway.",
    ideal: "Low-nanomolar Ki, slow off-rate (tight-binding), or uncompetitive/allosteric binding mode",
    why: "Explains why a 20 nM competitive enzyme hit in low-substrate buffer can need micromolar free organelle concentration to halt plant metabolism.",
  },
  translation_dropoff_delta: {
    title: "Enzyme-to-Plant Drop-Off (Δp = pIC50 − pED50)",
    summary:
      "Measures the log-unit potency gap between purified target inhibition (enzyme pIC50) and whole-plant greenhouse efficacy (plant pED50). Positive Δp means lost potency in planta; negative Δp signals pro-herbicide bioactivation.",
    ideal: "Δp ≤ +1.0 across a lead series, or negative Δp for pro-herbicide esters",
    why: "Correlating Δp against physical/metabolic barrier penalties across a matched analog series pinpoints whether delivery, trapping, or detox is gating whole-plant efficacy.",
  },
  crop_weed_selectivity: {
    title: "Crop vs. Weed Selectivity Index (SI)",
    summary:
      "Ratio of effective free inhibitor exposure in target weeds vs. the protected cash crop. True selectivity comes either from much faster crop detoxification (CYP81A/GST/UGT half-life differences) or from target-site enzyme tolerance.",
    ideal: "SI ≥ 3.5× with >75% weed control and ≤15–18% crop injury",
    why: "Killing weeds cleanly without bleaching or stunting corn, wheat, soybean, or rice requires a wide biophysical margin across realistic weather and spray overlap rates.",
  },
  herbicide_safener: {
    title: "Herbicide Safener (Crop Detox Inducer)",
    summary:
      "Co-formulated chemistry (such as isoxadifen-ethyl, benoxacor, or cloquintocet-mexyl) that selectively turns up CYP450, GST, and UGT detox gene expression inside cereal crops without protecting target weeds.",
    ideal: "Matched to cereal crop biology (Corn: isoxadifen/benoxacor; Wheat: cloquintocet/mefenpyr; Rice: fenclorim)",
    why: "Safeners can cut crop injury in half and widen the safe spray rate window 3–5× without sacrificing weed control.",
  },
  vapor_pressure_drift: {
    title: "Vapor Pressure & Off-Target Volatility Drift",
    summary:
      "Light short-chain esters (like methyl or ethyl esters) have higher vapor pressure and can evaporate off warm leaves into nearby sensitive broadleaf crops, causing off-target injury.",
    ideal: "Estimated vapor pressure < 2.0 mPa (e.g., glycol ether or branched low-volatility esters)",
    why: "Optimizing leaf penetration alone is unsafe if the ester volatilizes after spraying; choosing heavier ether-ester or POM caps solves entry and drift together.",
  },
  pro_herbicide_masking: {
    title: "Automated Pro-Herbicide Masking (-COOH / -OH / -NH2)",
    summary:
      "Temporarily capping a polar carboxylic acid, phenol, or aniline with a removable ester, carbonate, or carbamate boosts leaf cuticle entry and blocks premature plant UGT conjugation until intracellular esterases regenerate the active inhibitor.",
    ideal: "Balanced cLogP 2.0–3.8 pro-form with low vapor drift and clean cleavage",
    why: "Turns test-tube actives that bounce off waxy leaves into rainfast foliar herbicides with low neighbor drift risk.",
  },
  hard_water_chelation: {
    title: "Hard-Water Chelation & AMS Conditioning",
    summary:
      "Dissolved Ca²⁺ and Mg²⁺ ions in hard well water bind negatively charged weak-acid herbicides (glyphosate, 2,4-D, dicamba) in the spray tank, forming poorly absorbed salts on the leaf surface. Adding Ammonium Sulfate (AMS) supplies excess NH₄⁺ to outcompete Ca²⁺/Mg²⁺.",
    ideal: "Hardness < 150 ppm CaCO₃, or AMS (1–2% w/v) added BEFORE the active ingredient",
    why: "Saves 20–45% of active ingredient lost before crossing the cuticle without increasing spray rate.",
  },
  tank_mix_antagonism: {
    title: "Tank-Mix Antagonism (Auxin × ACCase Clash)",
    summary:
      "Mixing two herbicides in one tank can physically clump solutes or trigger biological antagonism inside the weed. Most famously, synthetic auxins (2,4-D, dicamba) depolarize grass cell membranes and upregulate CYP detox, blunting co-sprayed ACCase grass killers (quizalofop, clethodim).",
    ideal: "True compatible co-formulation (SL/EC) or 3–7 day split sprays for auxin + graminicide pairs",
    why: "Prevents expensive herbicide failures where neither tank partner performs as well as when sprayed solo.",
  },
  tsr_vs_ntsr_durability: {
    title: "Multi-Season Durability: TSR vs. NTSR Evolution",
    summary:
      "Weeds escape repeated solo spraying either via Target-Site Resistance (TSR: single point mutations that alter the binding pocket) or Non-Target-Site Resistance (NTSR: polygenic upregulation of CYP450/GST/UGT detox or reduced translocation).",
    ideal: "2-way overlapping MoA tank mixes + cultural seedbank control (>12–15 yr durability)",
    why: "Solo spraying of high-mutation MoAs (HRAC 1 ACCase, HRAC 2 ALS) can fail in 4–6 seasons; combining orthogonal MoAs multiplies resistance survival odds down.",
  },
  soil_retardation_factor: {
    title: "Soil Retardation Factor (Rf) & Column Leaching",
    summary:
      "Rf = 1 + (ρb · Kd / θv) describes how strongly soil organic matter (Kd = Koc · f_oc) slows a herbicide downward relative to rainwater. Compounds with Rf near 1 travel straight down with the wetting front in sandy soils.",
    ideal: "Moderate Rf (3–25) in loam/clay-loam so root-zone activity stays above the water table",
    why: "Balances soil residual weed control against drinking-water aquifer contamination under heavy storms.",
  },
  tfa_groundwater_leaching: {
    title: "Trifluoroacetic Acid (-CF₃ → TFA) Leaching Alert",
    summary:
      "Trifluoromethyl (-CF₃) substituents often boost potency and crop safety, but soil/photolytic breakdown eventually cleaves off Trifluoroacetic Acid (TFA)—a tiny, non-degrading persistent anion (Rf ≈ 1) that bypasses soil sorption and migrates straight toward groundwater.",
    ideal: "Replace -CF₃ with -CHF₂, -Cl, or -OCF₃ early if regulatory groundwater PMT limits apply",
    why: "EU and global regulatory bodies treat TFA as an emerging persistent mobile pollutant even when the parent active itself degrades rapidly.",
  },
  poseview_2d_plif: {
    title: "2D PoseView & Protein-Ligand Interaction Fingerprint (PLIF)",
    summary:
      "An annotated flat 2D contact diagram built from a docked 3D pose that draws dashed interaction lines between specific ligand atoms and surrounding active-site residues (H-bonds, hydrophobic π-contacts, and metal chelation).",
    ideal: "≥ 2 conserved H-bonds or catalytic metal chelation matching the reference inhibitor",
    why: "Makes 3D docking poses readable in seconds—letting chemists verify which exact atom on a candidate touches key pocket residues.",
  },
  bound_pose_strain: {
    title: "Bound-Pose Strain Energy (MMFF94)",
    summary:
      "The internal conformational energy penalty (in kcal/mol) required to twist a molecule from its relaxed unbound 3D shape into its docked enzyme pocket geometry.",
    ideal: "< 3.0 kcal/mol (Low strain); 3–5 kcal/mol (Moderate); > 5.0 kcal/mol (Severe warning)",
    why: "A high docking score backed by a >5 kcal/mol twisted geometry often fails in wet-lab assays because real binding affinity pays that strain penalty upfront.",
  },
  metal_chelation_anchor: {
    title: "Catalytic Metal Chelation (Fe²⁺ / Mg²⁺ / Heme)",
    summary:
      "Direct coordination bonds between electron-rich oxygen/nitrogen donor atoms on an inhibitor (such as triketone β-diketones) and an essential catalytic metal ion inside an enzyme pocket (like Fe²⁺ in HPPD).",
    ideal: "1.9–2.6 Å donor-to-metal distance for direct bidentate or monodentate coordination",
    why: "Bidentate metal chelation anchors slow dissociation rates and underpins the nanomolar potency of many bleached-weed HPPD and azole fungicide classes.",
  },
  batch_pocket_sar: {
    title: "Batch Pocket Compare (3D Series SAR)",
    summary:
      "Docking and scoring up to 10 structural analogs side-by-side inside the exact same crystal pocket and grid box, ranking them against a co-crystallized reference benchmark.",
    ideal: "ΔBest ≤ 0 kcal/mol (beats parent) combined with < 3 kcal/mol MMFF94 strain",
    why: "Single-molecule docking can mislead via grid bias; side-by-side analog docking reveals which R-group swap actually improves pocket complementarity.",
  },
  computational_eln: {
    title: "Computational Lab Notebook (ELN)",
    summary:
      "A persistent workspace ledger where chemists and project teams capture multi-molecule snapshots, quantitative simulation verdicts, Markdown notes, and decision templates linked to active projects.",
    ideal: "Attach candidate SMILES + key metrics whenever promoting or killing a lead hypothesis",
    why: "Prevents transient PBPK curves, docking runs, and QSAR models from disappearing between sessions and produces audit-ready Project Books.",
  },
  hypothesis_lifecycle: {
    title: "Scientific Hypothesis Lifecycle",
    summary:
      "Explicit research states attached to ELN notebook entries—progressing from Draft → Active Hypothesis → Validated, Refuted, or formal Project Decision.",
    ideal: "Record both Validated wins and Refuted dead-ends with attached SMILES evidence",
    why: "Tracking why a scaffold failed (e.g., hard-water chelation or NTSR detox) saves teams from repeating identical dead ends months later.",
  },
  ai_notebook_recall: {
    title: "AI Notebook Recall (search_lab_notebook)",
    summary:
      "Direct integration allowing MolLab's Autonomous Discovery Agent to search saved ELN entries across projects, inspect attached SMILES and metric snapshots, and synthesize cross-experiment takeaways.",
    ideal: "Keep ELN hypotheses updated so new Agent runs inherit institutional project memory",
    why: "Turns the AI assistant from a stateless calculator into a collaborator that remembers prior docking scores, safener tests, and lab decisions.",
  },
  dual_audience_verdict: {
    title: "Dual-Audience Verdict (Plain English vs. Chemist Detail)",
    summary:
      "Simultaneous scientific readouts showing plain-language decision guidance alongside quantitative computational chemistry notation (Ki, MMFF94 strain, Scaffold R², or GUS/Koc).",
    ideal: "Toggle Dual View when collaborating across synthetic chemistry, biology, and regulatory stakeholders",
    why: "Bridges communication between computational specialists and non-chemist project leads without sacrificing technical precision.",
  },
  molecule_protein_enzyme_chain: {
    title: "Molecule → Target Protein / Enzyme",
    summary:
      "A small-molecule ligand (herbicide, fungicide, insecticide, or drug) exerts biology by physically fitting into a folded 3D target protein inside the cell. Enzymes are proteins that catalyze chemical reactions (like HPPD or ALS), while other targets include receptors (TIR1) or ion channels.",
    ideal: "High target-pocket shape + chemical complementarity after surviving foliar/systemic delivery",
    why: "Separating the small key (molecule) from the 3D machine (protein/enzyme) clarifies why enzyme potency alone doesn't guarantee whole-plant or in vivo efficacy.",
  },
  binding_pocket_active_vs_allosteric: {
    title: "Binding Pocket: Active Site (P1) vs. Allosteric Site (P2–P6)",
    summary:
      "The specific 3D cavity on a protein where a molecule docks. Active sites (P1) host the native chemical reaction and catalytic metals, whereas allosteric/cryptic cavities (P2–P6) sit elsewhere on the fold and can alter enzyme shape from a distance.",
    ideal: "Tight P1 chelation/contacts for wild-type potency, or unmutated allosteric cavities to sidestep TSR",
    why: "Field resistance mutations (TSR) cluster inside the main active site; unmutated allosteric pockets offer an escape route if binding there shifts protein function.",
  },
  mode_of_action_moa: {
    title: "Mode of Action (MoA · HRAC / FRAC / IRAC)",
    summary:
      "The official classification describing both the molecular target protein and the biochemical process disrupted by a chemical class (e.g., HRAC Group 27 HPPD Inhibition). Structurally distinct molecules hitting the same target share the same MoA.",
    ideal: "High 38-class ML + 3D USRCAT agreement, or intentional OOD Novel-MoA signal when hunting new mechanisms",
    why: "Rotating true MoA classes prevents cross-resistance in weeds, fungi, and pests, whereas tweaking an old scaffold within the same pocket often inherits existing resistance.",
  },
  target_vs_phenotypic_discovery: {
    title: "Target-Based (MoA → Molecule) vs. Phenotypic (Molecule → MoA) Discovery",
    summary:
      "Discovery runs in two directions: Target-Based starts with a known enzyme or allosteric pocket and designs keys to fit it (Pocket Finder → Docking → Lead Lab), while Phenotypic starts with an active or structurally novel (OOD) molecule and plays detective to uncover its protein and MoA (Hit Discovery → Profiler → 8-Target Docking).",
    ideal: "Use Target-Based to optimize selectivity/TSR resistance quickly; use Phenotypic/OOD to hunt novel MoAs",
    why: "Target-based hits work fast in silico/in vitro but still face the In Vitro → In Planta barrier; phenotypic hits work in living organisms first and need target deconvolution afterward.",
  },
  pathway_phenotype_frontier: {
    title: "Pathway Disruption → Whole-Plant Phenotype (Wet-Lab Frontier)",
    summary:
      "The downstream biological cascade triggered after target engagement—for example, HPPD blockade depletes plastoquinone and carotenoids, causing chlorophyll photo-oxidation and leaf bleaching. MolLab classifies the HRAC/FRAC/IRAC MoA and models crop-vs-weed kill curves, while intracellular metabolic flux and visible symptomology remain a wet-lab frontier.",
    ideal: "Confirm predicted MoA and In Planta selectivity predictions in growth-chamber / greenhouse bioassays",
    why: "Pinpointing what MolLab computes vs. what requires greenhouse testing prevents false confidence from test-tube potency or single-target scores alone.",
  },
  pocket_finder_voronoi: {
    title: "Blind Pocket Finder (Voronoi α-Spheres)",
    summary:
      "Geometry-first cavity detection using packed Voronoi alpha spheres and directional burial filtering to discover both catalytic active sites (with native ligand/metal overlap) and unmutated allosteric/cryptic pockets across any PDB, AlphaFold, or Boltz-2 protein.",
    ideal: "High druggability score (≥75/100) + 1.0 enclosure + Avoids Known TSR Mutations for allosteric programs",
    why: "Finds bindable crevices even on apo proteins without co-crystallized ligands and hands exact cavity coordinates straight into AutoDock/Vina docking.",
  },
  pharmacophore_3d_hop: {
    title: "3D Pharmacophore & Scaffold Hopper",
    summary:
      "Extracts spatial 3D interaction features (H-bond donor/acceptor, aromatic, hydrophobe, ionizable, metal binder) from an active conformer or docked pose, then rigidly aligns candidate pools via Kabsch superposition to discover low-Tanimoto scaffold hops.",
    ideal: "High 3D pharmacophore overlap alongside low 2D Tanimoto similarity (novel IP / scaffold-hop score)",
    why: "Preserves the 3D chemical 'business end' recognized by the protein pocket while swapping the underlying core scaffold to escape competitor patents or fix ADMET liabilities.",
  },
  cnn_pose_score: {
    title: "3D-CNN Pose Confidence (Gnina-Style)",
    summary:
      "A 3D convolutional neural network (`Conv3d`) operating on 1.0 Å receptor-ligand pharmacophore grids that scores whether a docked geometry looks like a native crystal pose versus a pocket artifact.",
    ideal: "≥ 72% (High-Confidence Crystal-Like fit with zero steric clash)",
    why: "Classical docking energy can reward ligands that wedge into crevices awkwardly or cheat with high-molecular-weight contacts; the 3D-CNN inspects true spatial density complementarity.",
  },
  cnn_affinity: {
    title: "3D-CNN Affinity (pKd)",
    summary:
      "Neural 3D density prediction of binding potency on the pKd (−log10 Kd) scale across H-bonds, π-stacking, halogen bonds, metal chelation, hydrophobic packing, and pocket burial.",
    ideal: "pKd ≥ 7.0 (~100 nM or tighter); > 8.5 (~3 nM) potent lead",
    why: "Provides an orthogonal machine-learned potency signal independent of Vina's empirical pair-potential weights.",
  },
  consensus_docking: {
    title: "Consensus Docking Rank (Vina + 3D-CNN)",
    summary:
      "Combined 0–100 pose rank blending 3D-CNN Pose Confidence (40%), Vina ΔG binding energy (35%), and 3D-CNN Affinity pKd (25%) minus MMFF94 conformational strain penalties.",
    ideal: "Vina #1 and 3D-CNN #1 agree (Strong Consensus) with Consensus ≥ 75/100",
    why: "When physics scoring and 3D convolutional rescoring agree on the same pose, false-positive docking artifacts drop sharply.",
  },
  gatekeeper_mutation: {
    title: "Kinase Gatekeeper Resistance (T315I / T790M)",
    summary:
      "A single bulky residue substitution at the entrance to a kinase's hydrophobic back pocket (e.g., BCR-ABL1 Thr315Ile or EGFR Thr790Met) that severs a critical hinge H-bond or sterically blocks 1st-generation inhibitors.",
    ideal: "ΔΔG ≤ +0.8 kcal/mol across gatekeeper mutant vs. wild-type in Docking TSR Scan",
    why: "Explains clinical relapse on drugs like Imatinib and Erlotinib and guides 3rd-generation allosteric or triple-bond alkyne scaffolds.",
  },
  cox2_selectivity_pocket: {
    title: "COX-2 Side-Pocket Selectivity (Val523 vs. Ile523)",
    summary:
      "Inducible COX-2 swaps bulky Ile523 (found in constitutive stomach-protecting COX-1) for smaller Val523, opening a secondary pocket accommodating bulky sulfonamide or methylsulfone coxib warheads.",
    why: "A textbook case where a single amino-acid difference confers an anti-inflammatory safety window over GI ulceration.",
  },
  hdac_zinc_chelation: {
    title: "Zn²⁺ Metalloenzyme Cap–Linker–ZBG Pharmacophore",
    summary:
      "Histone deacetylase inhibitors follow a classic 3-part architecture: a surface-recognition Cap, a hydrophobic channel Linker, and a Zn²⁺-binding group (ZBG, such as hydroxamate in Vorinostat) anchoring catalytic Zn²⁺.",
    why: "Directly parallels Zn²⁺/Fe²⁺ metalloenzyme chelation motifs seen in both oncology (HDAC2) and agrochemistry (HPPD).",
  },
  bro5_oncology_space: {
    title: "Beyond Rule of 5 (bRo5) Targeted Oncology Space",
    summary:
      "Modern targeted kinase, PARP, and epigenetic drugs frequently exceed classic Lipinski MW 500 Da yet achieve strong oral exposure when H-bond donors (HBD ≤ 4) and intramolecular shielding are controlled.",
    ideal: "MW 220–650 Da, cLogP ≤ 5.5, TPSA ≤ 150 Å², HBD ≤ 4",
    why: "Prevents Lipinski filters from wrongly rejecting valid clinical scaffolds like Imatinib (MW 493.6) or Olaparib.",
  },
  amr_target_selectivity: {
    title: "Anti-Infective & AMR Mutant Selectivity",
    summary:
      "Evaluates pathogen target affinity (e.g., Bacterial DHFR Phe98Tyr or HIV-1 Protease Val82Ala) against human orthologues and clinical escape mutations.",
    why: "Measures both therapeutic window over human host enzymes and susceptibility to evolved antimicrobial drug resistance.",
  },
  herg_safety_margin: {
    title: "Clinical hERG & CYP3A4 Therapeutic Index",
    summary:
      "Compares on-target primary docking potency and ADMET probabilities against cardiac hERG K+ channel block (QT arrhythmia risk) and hepatic CYP3A4 drug–drug interaction liability.",
    ideal: "hERG Prob < 0.30 and favorable ΔG margin vs. 5VA2 (hERG) / 1TQN (CYP3A4)",
    why: "Catching hERG cation-π liability early (e.g., lowering basic pKa or shielding lipophilic amines) prevents late-stage cardiac attrition.",
  },
  salt_selection_delta_pka: {
    title: "Salt Selection & ΔpKa Rule",
    summary:
      "Pairs an acidic or basic molecule with a counterion to form a crystalline salt with higher dissolution rate and tailored hygroscopicity. A ΔpKa ≥ 3.0 strongly favors proton transfer (salt); 0–2.9 suggests a borderline salt or neutral co-crystal.",
    ideal: "ΔpKa ≥ 3.0 for reliable salt formation",
    why: "Converts poorly soluble free acids/bases (e.g., Ibuprofen Na⁺ or Glyphosate IPA) into fast-dissolving tablets or soluble-liquid (SL) spray formulations.",
  },
  bcs_class: {
    title: "BCS Class I–IV (Biopharmaceutics Classification System)",
    summary:
      "Groups oral drugs by Dose Number (D₀ = Dose / [250 mL × S_min,GI]) and human jejunal permeability (Peff). High solubility is D₀ ≤ 1.0; high permeability is Peff ≥ 1.5 × 10⁻⁴ cm/s.",
    ideal: "Class I (High Sol / High Perm) for simple IR tablets",
    why: "Dictates enabling formulation choice: Class II needs salts, ASD, or lipid SEDDS; Class III needs permeability enhancers or prodrugs.",
  },
  substructure_similarity_search: {
    title: "2D Substructure & Tanimoto Similarity Search",
    summary:
      "Draw a scaffold or fragment in the OpenChemLib 2D editor to retrieve every library or PubChem molecule containing that exact motif (with matched atoms highlighted) or ranked by Morgan/OCL Tanimoto similarity.",
    why: "Speeds up scaffold-hopping, analog series curation, and liability auditing without typing raw SMILES/SMARTS.",
  },
  mystery_elucidation_drawing: {
    title: "Mystery Molecule 2D Drawing Challenge",
    summary:
      "Decode unknown compounds directly from molecular formula, IHD, IR bands, MS isotope envelope, and ¹H/¹³C NMR symmetry by sketching your answer in the embedded 2D canvas.",
    why: "Tanimoto closeness scoring and constitutional-isomer feedback train real-world spectral elucidation before revealing the final answer.",
  },
  biomed_semantic_scaffold_hop: {
    title: "Biomedical Embedding & Bio Scaffold-Hopper",
    summary:
      "Embeds compounds, Lab Notebook (ELN) notes, and Deep Research dossiers locally with Ollama embeddinggemma-biomed (768-dim, 8,192-token context) or Cloud gemini-embedding-2. Bio Scaffold-Hop ranks hits by high biomedical similarity multiplied by (1 − RDKit Morgan Tanimoto).",
    why: "Surfaces 'Same Biology, Different Chemistry' candidates across saved projects — fully offline with zero API key when running Ollama locally.",
  },
  gis_field_trial: {
    title: "GIS Field Trial Site Simulator",
    summary:
      "Evaluates an active molecule across 8 curated global agronomic benchmark stations (US Corn Belt, CA, FL, TX, EU FOCUS Hamburg, Rothamsted UK, Mato Grosso Brazil, Saskatoon Canada) plus click-anywhere pins and uploaded CSV/GeoJSON trial plots.",
    why: "Shows how the exact same molecule shifts from 'Go' to 'Stop' across real soils, rainfall fronts, slopes, and climates — exposing groundwater breakthrough, slope runoff, and cold-soil carryover.",
  },
  q10_dt50: {
    title: "EFSA FOCUS Q10 Soil DT50",
    summary:
      "Scales a molecule's lab soil half-life at 20 °C to local field soil temperature using DT50(T) = DT50(20 °C) × 2.58^((20 − T) / 10).",
    ideal: "Non-persistent to moderate (< 60 d) at local trial temperature",
    why: "Cool soils (e.g., Saskatoon 9 °C) slow microbial breakdown ~2.8× versus 20 °C, driving unexpected next-season crop carryover risk.",
  },
  soilgrids: {
    title: "ISRIC SoilGrids v2 (250 m)",
    summary:
      "Open global digital soil mapping database providing topsoil (0–15 cm) pH, organic carbon (f_oc), sand/silt/clay texture, and bulk density at any latitude/longitude with zero API key.",
    why: "Feeds realistic site-specific soil sorption (log Koc(pH)), retardation factor (Rf), and runoff tendencies directly into Field Lab leaching and buffer models.",
  },
  alphafold_kinome: {
    title: "AlphaFold Kinome (Ser/Thr Signaling)",
    summary:
      "Precomputed proteome-wide Ser/Thr (pSer/pThr) kinase-substrate predictions from Google DeepMind and EMBL-EBI (CC BY-NC 4.0, non-commercial use). Queried via public AlphaFold DB REST API with zero local GPU/VRAM required.",
    why: "Helps medicinal chemists identify downstream pharmacodynamic target-engagement biomarkers when inhibiting a kinase (e.g., CDK2, BRAF, GSK3B, CDK9) or trace which upstream Ser/Thr kinase phosphorylates a protein site. Explicitly excludes Tyrosine (pTyr) kinases.",
  },
  etd10_confidence: {
    title: "ETD@10 Confidence Tier (AlphaFold Kinome)",
    summary:
      "Organism-calibrated site reliability score (very low, low, medium, high, very high) measuring expected kinase-assignment fidelity at each pSer/pThr site. Always interpret kinase probability P(k,s) alongside its ETD@10 tier and Δ(top1−top2) separation.",
    ideal: "High or Very High (human ETD@10 ≥ 2.25 / ≥ 2.75)",
    why: "Prevents over-interpreting sharp-looking kinase probabilities on poorly resolved or low-confidence phosphorylation sites.",
  },
  z_prime_factor: {
    title: "Z'-Factor (HTS Plate Quality)",
    summary:
      "Standard screening assay quality metric comparing separation and spread between positive and negative controls: Z' = 1 − 3(σ_pos + σ_neg) / |µ_pos − µ_neg|.",
    ideal: "Z' ≥ 0.50 (Excellent screening window)",
    why: "Detects noisy plates, reagent drift, or narrow dynamic range before trusting hit picks.",
  },
  efflux_ratio: {
    title: "Efflux Ratio (B→A / A→B)",
    summary:
      "Ratio of basolateral-to-apical vs. apical-to-basolateral apparent permeability in Caco-2 or MDCK-MDR1 monolayers.",
    ideal: "< 2.0 (passive crossing, low P-gp risk)",
    why: "Values ≥ 2.0 indicate active P-gp efflux pumping the compound out, reducing oral absorption and brain penetration.",
  },
  red_ppb_fup: {
    title: "RED Plasma Free Fraction (fup)",
    summary:
      "Rapid Equilibrium Dialysis measurement of the unbound drug fraction in plasma (C_buffer / C_plasma), with dilution correction for diluted plasma assays.",
    ideal: "Assessed alongside free exposure (Cu,max) vs. IC50",
    why: "Only the unbound fraction engages the target, crosses membranes, and is cleared by hepatic enzymes.",
  },
  cheng_prusoff_ki: {
    title: "Cheng–Prusoff Inhibition Constant (Ki)",
    summary:
      "Converts assay-dependent IC50 into a substrate-independent binding constant Ki using [S], Km, and inhibition mechanism (e.g., Ki = IC50 / (1 + [S]/Km) for competitive inhibitors).",
    ideal: "Lower Ki (higher pKi = −log₁₀ Ki)",
    why: "Allows fair potency comparison across assays run at different ATP or substrate concentrations.",
  },
  morrison_tight_binding: {
    title: "Morrison Tight-Binding Equation",
    summary:
      "Quadratic inhibition model accounting for enzyme depletion when inhibitor potency approaches active enzyme concentration (IC50 < 10 × [E]).",
    why: "Prevents classic IC50 fits from artificially hitting a floor at [E]/2 and underestimating true Ki.",
  },
  dsf_thermal_shift: {
    title: "DSF Thermal Shift (ΔTm)",
    summary:
      "Difference in protein unfolding midpoint temperature (Tm,ligand − Tm,apo) measured by Differential Scanning Fluorimetry.",
    ideal: "ΔTm ≥ +2–3 °C confirms direct stabilization",
    why: "Fast, label-free orthogonal validation of physical target binding after docking or HTS.",
  },
  focus_dt50: {
    title: "FOCUS Kinetics DT50 / DT90",
    summary:
      "EFSA FOCUS standardized dissipation fitting comparing Single First-Order (SFO), First-Order Multi-Compartment (FOMC), and Double First-Order in Parallel (DFOP) soil degradation models via χ² error %.",
    ideal: "DT50 < 40 d (Non-Persistent); P > 120 d, vP > 180 d",
    why: "Captures biphasic soil-bound tails that single-exponential fits miss and directly anchors GIS carryover maps.",
  },
  freundlich_isotherm: {
    title: "OECD 106 Freundlich Isotherm (Kf, 1/n, Koc)",
    summary:
      "Equilibrium batch soil adsorption model relating sorbed concentration Cs = Kf · Cw^(1/n), normalized by organic carbon fraction to yield Kfoc and log Koc.",
    ideal: "log Koc > 2.7 for low groundwater leaching",
    why: "Replaces predicted sorption with measured field-soil binding to refine GUS leaching and runoff risk.",
  },
  selectivity_index_gr50: {
    title: "Selectivity Index (SI) & Resistance Factor (RF)",
    summary:
      "Fold ratio between paired 4PL dose-response curves: crop/off-target vs. weed/on-target IC50/GR50 (SI) or resistant/mutant vs. susceptible/WT IC50 (RF).",
    ideal: "SI ≥ 20× (wide window) · RF ≤ 3× (resilient)",
    why: "Quantifies safety margins and directly validates Docking selectivity and TSR ΔΔG predictions.",
  },
  ema_era_pec_sw: {
    title: "EMA ERA PEC_surfacewater (Human Pharma)",
    summary:
      "European Medicines Agency (2024) Phase I predicted surface-water concentration: PEC_sw = (DOSEai × F_pen) / (200 L/inhab/d × 10) × 1000 (µg/L). Values ≥ 0.01 µg/L trigger Phase II aquatic toxicity testing; log Kow > 4.5 independently triggers PBT/vPvB screening.",
    ideal: "PEC_sw < 0.01 µg/L (Phase I Stop) & log Kow ≤ 4.5",
    why: "Human pharmaceuticals excreted into wastewater require formal EU environmental risk assessment during marketing authorization.",
  },
  nozzle_drift_reduction: {
    title: "Spray Nozzle Drift Reduction (JKI 50/75/90%)",
    summary:
      "Coarse-droplet air-induction spray nozzles rated to reduce off-target downwind spray drift by 50%, 75%, or 90% relative to FOCUS Ganzelmeier standard flat-fan baselines.",
    ideal: "75–90% drift-reducing nozzle near water bodies",
    why: "Pairs with vegetative buffer strips to meet EU/EPA aquatic and non-target plant risk limits.",
  },
  soil_ph_koc_sweep: {
    title: "Soil pH 4.5–8.5 Sorption & GUS Sweep",
    summary:
      "Evaluates how field soil pH shifts ionization state, organic-carbon sorption (log Koc), and Gustafson GUS leaching score across acidic to alkaline soils.",
    ideal: "ΔGUS < 0.6 (pH-stable mobility across regions)",
    why: "Weak acids (e.g., 2,4-D, sulfonylureas) become anionic and sharply more mobile in alkaline soils (pH > 7).",
  },
  dmta_parity_plot: {
    title: "DMTA Parity Plot (Predicted vs. Measured)",
    summary:
      "Compares MolLab's in silico predictions (ESOL LogS, ADMET-AI CLint/fup/Papp, Env-Fate DT50/log Koc) directly against wet-lab measurements on the same axes, with a dashed y = x identity line and ±tolerance corridor.",
    ideal: "R² ≥ 0.65 · ≥ 75% within 3-fold / ±0.7 log · Bias near 0",
    why: "Tells you when generic models are accurate enough to rank-order new designs versus when systematic bias warrants retraining a project-specific QSAR model.",
  },
  rgroup_sar_matrix: {
    title: "R-Group SAR Matrix (R1 × R2 Grid)",
    summary:
      "Automatically extracts a shared molecular core (MCS or custom SMARTS) via RDKit RGroupDecompose and pivots analogs onto a 2D R1 × R2 heatmap colored by potency, safety, or agro score. Empty cells receive additive Free-Wilson estimates.",
    ideal: "Clear monotonic SAR vectors & high-scoring unexplored cells",
    why: "Turns flat analog tables into instant visual design guidance so chemists spot additive substituent wins and synthesis gaps at a glance.",
  },
  bliss_synergy_score: {
    title: "Bliss / Loewe / HSA Synergy Excess",
    summary:
      "Quantifies whether a two-agent combination outperforms independence models: Bliss assumes independent probabilistic action (EA + EB − EA·EB), HSA compares against the best single agent, and Loewe tests dose-additive equivalence via monotherapy 4PL curves.",
    ideal: "≥ +10% (Synergistic) · ≤ −10% (Antagonistic, or Effective Safening for crop injury)",
    why: "Flags valuable oncology/antibiotic drug combos and crop safener pairings while catching costly herbicide tank-mix antagonisms early.",
  },
  bioisostere_swaps: {
    title: "Deterministic Bioisostere & Soft-Spot Swaps",
    summary:
      "Applies 27 curated medicinal- and agro-chemistry SMARTS transformations (e.g., Ar-H→Ar-F, Phenyl→Pyridyl, COOH→Tetrazole, Ar-CF3→SO2Me) instantaneously with zero LLM cost to benchmark ΔcLogP, ΔQED, ΔAgro, ΔGUS, and TFA/alert removal.",
    ideal: "ΔQED / ΔAgro > 0, alerts removed, GUS ≤ 2.8",
    why: "Lets chemists rapidly test classic design hypotheses in < 1 second before running a multi-generation AI evolution loop.",
  },
  brics_disconnection: {
    title: "RDKit BRICS Retrosynthetic Disconnection",
    summary:
      "Breaks strategic medicinal-chemistry bonds (amide, ester/ether, Suzuki biaryl, sulfonamide, Buchwald-Hartwig C–N) deterministically offline to propose valid building blocks and coupling steps with zero API key required.",
    ideal: "2–4 convergent steps from low-MW commodity fragments",
    why: "Gives immediate synthetic tractability and ICH M7 reagent visibility even without cloud LLM access.",
  },
  route_atom_economy: {
    title: "Route Atom Economy & Cost-of-Goods (CoG)",
    summary:
      "Atom Economy (%) = (Target MW / Σ Starting Material MWs) × 100. Paired with step count (LLS), chiral burden, SA score, and ICH M7 alerts to classify routes into Commodity ($/kg), Fine Chem, or Specialty tiers.",
    ideal: "AE ≥ 45–65%, LLS ≤ 4, 0 ICH M7 alerts",
    why: "Many potent agrochemical and oral drug leads fail on manufacturing $/kg cost or mutagenic impurity purge burden rather than biology.",
  },
  hrms_ppm_error: {
    title: "HRMS Exact Mass & Δppm Error",
    summary:
      "Measures agreement between an observed high-resolution mass spectrometer peak (Q-TOF / Orbitrap) and a calculated monoisotopic adduct: Δppm = ((m/z_obs − m/z_calc) / m/z_calc) × 10⁶.",
    ideal: "|Δppm| < 3 ppm (exact) · ≤ 5–10 ppm (confident assignment)",
    why: "Confirms parent identity and flags predicted CYP metabolites or soil/aqueous degradates in real LC-HRMS chromatograms.",
  },
  hplc_method_scout: {
    title: "HPLC / LC-MS Method Scout (RP vs. HILIC)",
    summary:
      "Selects column chemistry, mobile-phase pH buffer, organic gradient, ESI polarity, and UV/CAD detection based on cLogP, TPSA, acidic/basic pKa, and aromatic chromophores.",
    ideal: "k' 2–10 with sharp peak shape & low ion suppression",
    why: "Gives analytical chemists a fast first-pass LC method tailored for Pharma ICH Q3A/Q3B impurity QC or Agro QuEChERS residue testing (0.01 mg/kg EU MRL).",
  },
  limiting_reagent_stoich: {
    title: "Reaction Stoichiometry & Process Mass Intensity (PMI)",
    summary:
      "Scales every reagent, catalyst, and solvent from the limiting reactant's mmol and purity. Reports theoretical & isolated % yield, atom economy, and PMI (total input mass / product mass).",
    ideal: "Clear limiting reagent · PMI < 25 for lab scale-up",
    why: "Prevents weighing/volume errors at the bench and feeds directly into ELN experiment tables.",
  },
  mcp_server: {
    title: "MolLab MCP Server (Model Context Protocol)",
    summary:
      "Exposes all MolLab chemistry, docking, QSAR, NMR, and TLC tools over JSON-RPC 2.0 (Streamable HTTP /mcp or stdio) so external AI clients like Claude Desktop, Cursor, or Antigravity can call them directly.",
    ideal: "Connected locally on /mcp with zero extra API keys",
    why: "Turns MolLab from a standalone UI into a composable computational chemistry backend for your broader AI workflow.",
  },
  pose_sanity: {
    title: "PoseBusters-Style 3D Pose Sanity Scorecard",
    summary:
      "Runs 10 deterministic physical plausibility checks (sanitization, formula, stereochemistry, bond lengths/angles, aromatic planarity, intramolecular clashes, strain, protein clashes, and pocket burial) on a 3D ligand pose.",
    ideal: "Pass (10/10) with 0 steric clashes and strain < 15 kcal/mol",
    why: "Catches warped rings, broken stereocenters, or overlapping protein atoms that raw docking scores can hide.",
  },
  prolif_barcode: {
    title: "ProLIF-Style MD Interaction Barcode",
    summary:
      "Tracks residue-by-residue contact families (Metal Anchor, Salt Bridge, H-Bond, Pi-Stacking, Halogen Bond, Hydrophobic) across every frame of an OpenMM MD trajectory.",
    ideal: "High occupancy (>60%) on catalytic/key pocket residues",
    why: "Reveals whether key contacts stay locked in or break transiently—far more informative than RMSD alone.",
  },
  qsar_hygiene_audit: {
    title: "QSAR Dataset Hygiene & Leakage Audit",
    summary:
      "Checks raw SAR CSVs for invalid SMILES, salts, conflicting duplicate values, stereoisomer pairs sharing a flat InChIKey (split leakage), Bemis-Murcko diversity, activity cliffs, PAINS alerts, and target outliers.",
    ideal: "Grade A/B with 0 conflicting duplicates & scaffold-grouped CV",
    why: "Prevents artificially inflated CV scores caused by duplicate molecules or stereoisomers leaking between train and test folds.",
  },
  active_learning_batch: {
    title: "Active Learning Next-Batch Picker (Explore vs. Exploit)",
    summary:
      "Combines QSAR predictions, conformal uncertainty intervals, novelty vs. training data, and MaxMin Tanimoto diversity to pick the next batch of compounds to make or assay.",
    ideal: "Mix of Exploit (high potency), Balanced, and Explore (high info gain)",
    why: "Reduces wasted syntheses by choosing diverse molecules that either hit the target goal or teach the QSAR model the most.",
  },
  qnmr_purity: {
    title: "Quantitative NMR (qNMR) Purity",
    summary:
      "Determines absolute % w/w sample purity by comparing normalized peak integrals of analyte and certified internal standard against their masses, molecular weights, and proton counts.",
    ideal: "≥ 95% w/w for biological screening hits",
    why: "Catches residual solvent, water, or salt mass that makes a compound appear less potent in wet-lab assays.",
  },
  tlc_rf: {
    title: "TLC Retention Factor (Rf) & ΔRf Separation",
    summary:
      "Rf is the fraction of distance a spot travels relative to the solvent front on polar silica. ΔRf is the gap between two spots; modifiers like 1% Et₃N or 1% AcOH stop amines or acids from streaking.",
    ideal: "Target Rf ≈ 0.25–0.35 for flash columns · ΔRf ≥ 0.20 for clean cuts",
    why: "Predicts eluent polarity, stain visibility (UV 254, KMnO₄, Ninhydrin, I₂), and flash-column settings before spotting a plate.",
  },
};
