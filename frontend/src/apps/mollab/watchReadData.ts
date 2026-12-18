export type WatchReadKind = "video" | "paper" | "reference";

export interface WatchReadItem {
  id: string;
  kind: WatchReadKind;
  title: string;
  source: string;
  badge: string;
  summary: string;
  url: string;
}

export type WatchReadTopic =
  | "spectra"
  | "physorg"
  | "reactions"
  | "bench"
  | "pharma_pk_safety"
  | "agro_plant_fate"
  | "docking_3d"
  | "qsar_discovery";

export const WATCH_READ_BY_TOPIC: Record<WatchReadTopic, WatchReadItem[]> = {
  spectra: [
    {
      id: "wr_spectra_crashcourse",
      kind: "video",
      title: "IR Spectroscopy & Mass Spectrometry (CrashCourse Organic Chemistry #5)",
      source: "YouTube · CrashCourse",
      badge: "Video Series",
      summary: "Visual walkthrough of bond dipole stretching wavenumbers (C=O, O–H, C≡N) and MS fragmentation patterns.",
      url: "https://www.youtube.com/results?search_query=CrashCourse+Organic+Chemistry+IR+Spectroscopy+Mass+Spectrometry",
    },
    {
      id: "wr_spectra_mit_nmr",
      kind: "video",
      title: "MIT OCW 5.310 Instrumentation: 1H/13C NMR & Mass Spectrometry Lectures",
      source: "YouTube · MIT OpenCourseWare",
      badge: "MIT Lab Lecture",
      summary: "Experimental chemical-shift shielding, J-coupling multiplicity trees, and ionization spectra interpretation.",
      url: "https://www.youtube.com/results?search_query=MIT+OpenCourseWare+5.310+NMR+Spectroscopy+Mass+Spectroscopy",
    },
    {
      id: "wr_spectra_libretexts",
      kind: "reference",
      title: "Infrared (IR) Vibrational Spectroscopy Reference Chapter",
      source: "Chemistry LibreTexts",
      badge: "Open Textbook",
      summary: "Diagnostic group frequency tables, Hooke's law reduced-mass intuition, and fingerprint region rules.",
      url: "https://chem.libretexts.org/Bookshelves/Physical_and_Theoretical_Chemistry_Textbook_Maps/Supplemental_Modules_(Physical_and_Theoretical_Chemistry)/Spectroscopy/Vibrational_Spectroscopy/Infrared_Spectroscopy",
    },
    {
      id: "wr_spectra_sdbs",
      kind: "reference",
      title: "NIST Chemistry WebBook (Experimental IR / Mass / UV-Vis Spectra)",
      source: "NIST Standard Reference DB",
      badge: "Reference DB",
      summary: "Cross-check MolLab simulated spectra against real laboratory FT-IR, EI-MS, and UV-Vis reference recordings.",
      url: "https://webbook.nist.gov/chemistry/",
    },
  ],

  physorg: [
    {
      id: "wr_physorg_stereo_video",
      kind: "video",
      title: "Stereochemistry, R/S CIP Priorities & Chiral Axes (CrashCourse / Prof. Dave)",
      source: "YouTube · CrashCourse & Prof. Dave",
      badge: "Video Primer",
      summary: "Intuition for 3D tetrahedra, meso symmetry planes, atropisomerism without stereocenters, and Newman projections.",
      url: "https://www.youtube.com/results?search_query=Professor+Dave+Explains+CrashCourse+Stereochemistry+Chirality",
    },
    {
      id: "wr_physorg_libretexts_stereo",
      kind: "reference",
      title: "Stereochemistry: Enantiomers, Diastereomers & CIP R/S Rules",
      source: "Chemistry LibreTexts (Morsch)",
      badge: "Open Textbook",
      summary: "Step-by-step stereochemical assignment, optical activity, and conformational Newman strain analysis.",
      url: "https://chem.libretexts.org/Bookshelves/Organic_Chemistry/Organic_Chemistry_(Morsch_et_al.)/05%3A_Stereochemistry_at_Tetrahedral_Centers",
    },
    {
      id: "wr_physorg_xtb_doi",
      kind: "paper",
      title: "GFN2-xTB — Tight-Binding Quantum Chemistry for Geometries, Frequencies & ESP",
      source: "Bannwarth et al., JCTC 2019",
      badge: "DOI Paper",
      summary: "Peer-reviewed semi-empirical DFTB method powering MolLab's 3D torsion scans, Fukui indices, and quantum IR.",
      url: "https://doi.org/10.1021/acs.jctc.8b01176",
    },
  ],

  reactions: [
    {
      id: "wr_rxn_sn2_e2_video",
      kind: "video",
      title: "SN2, E2, Aromatic Substitution & Pd Cross-Coupling Walkthroughs",
      source: "YouTube · Organic Chemistry Tutor & CrashCourse",
      badge: "Video Walkthrough",
      summary: "Visualizing backside attack stereoinversion, nucleophile/base competition, and Suzuki-Miyaura cycles.",
      url: "https://www.youtube.com/results?search_query=CrashCourse+Organic+Chemistry+SN2+E2+Suzuki+reactions",
    },
    {
      id: "wr_rxn_libretexts",
      kind: "reference",
      title: "Nucleophilic Substitutions (SN1/SN2) & Eliminations (E1/E2) Compendium",
      source: "Chemistry LibreTexts (Morsch)",
      badge: "Open Textbook",
      summary: "Curved-arrow energetics, leaving-group pKa trends, and solvent polarity effects across alkyl halides.",
      url: "https://chem.libretexts.org/Bookshelves/Organic_Chemistry/Organic_Chemistry_(Morsch_et_al.)/11%3A_Reactions_of_Alkyl_Halides-_Nucleophilic_Substitutions_and_Eliminations",
    },
    {
      id: "wr_rxn_ertl_ifg",
      kind: "paper",
      title: "Automated Functional Group Extraction from Chemical Graphs (Ertl IFG)",
      source: "Ertl P., J. Cheminform. 2017",
      badge: "Open-Access DOI",
      summary: "Open-access algorithm used inside MolLab's Functional Groups & Atom Matchmaker to detect reactive handles cleanly.",
      url: "https://doi.org/10.1186/s13321-017-0225-z",
    },
  ],

  bench: [
    {
      id: "wr_bench_hh_video",
      kind: "video",
      title: "Henderson–Hasselbalch, Buffer Capacity & 4PL IC50 Enzyme Kinetics",
      source: "YouTube · Organic Chemistry Tutor & Khan Academy",
      badge: "Video Tutorial",
      summary: "Master microspecies ionization ratios at pH 7.4, weak-acid titration equivalence points, and Hill slope fits.",
      url: "https://www.youtube.com/results?search_query=Henderson+Hasselbalch+enzyme+kinetics+IC50+Khan+Academy+Organic+Chemistry+Tutor",
    },
    {
      id: "wr_bench_libre_hh",
      kind: "reference",
      title: "Henderson–Hasselbalch Equation & Buffer Speciation",
      source: "Chemistry LibreTexts",
      badge: "Open Textbook",
      summary: "Mathematical relationship connecting pH, pKa, ionized fraction, and physiological buffer preparation.",
      url: "https://chem.libretexts.org/Bookshelves/Physical_and_Theoretical_Chemistry_Textbook_Maps/Supplemental_Modules_(Physical_and_Theoretical_Chemistry)/Acids_and_Bases/Buffers/Henderson-Hasselbalch_Approximation",
    },
    {
      id: "wr_bench_libre_kin",
      kind: "reference",
      title: "Enzyme Kinetics: Michaelis–Menten & Dose-Response Inhibition",
      source: "Chemistry LibreTexts",
      badge: "Open Textbook",
      summary: "Interpreting KM, Vmax, 4-parameter logistic IC50 inflections, and standard curve LOD / LOQ propagation.",
      url: "https://chem.libretexts.org/Bookshelves/Biological_Chemistry/Supplemental_Modules_(Biological_Chemistry)/Enzymes/Enzymatic_Kinetics",
    },
  ],

  pharma_pk_safety: [
    {
      id: "wr_pharma_video",
      kind: "video",
      title: "Pharmacokinetics, Lipinski Rule of 5, CYP450 & ADMET Optimization",
      source: "YouTube · MedChem Lectures & Speed Pharmacology",
      badge: "Video Primer",
      summary: "Concise visual primers on oral bioavailability, half-life, hERG/DILI safety margins, and CYP clearance.",
      url: "https://www.youtube.com/results?search_query=Medicinal+Chemistry+ADMET+pharmacokinetics+Lipinski+CYP450",
    },
    {
      id: "wr_pharma_mpo",
      kind: "paper",
      title: "Central Nervous System Multiparameter Optimization (CNS MPO) Desirability Tool",
      source: "Wager T. T. et al., ACS Chem. Neurosci. 2016",
      badge: "DOI Paper",
      summary: "How weighing cLogP, MW, TPSA, HBD, and basic pKa together aligns permeability with low hERG/toxicity.",
      url: "https://doi.org/10.1021/acschemneuro.6b00029",
    },
    {
      id: "wr_pharma_osimertinib",
      kind: "paper",
      title: "Discovery of Osimertinib (AZD9291): Mutant-Selective Covalent EGFR Kinase Design",
      source: "Finlay M. R. V. et al., J. Med. Chem. 2014",
      badge: "DOI Paper",
      summary: "Benchmark case study for balancing covalent Cys797 potency, T790M resistance, and wild-type safety margins.",
      url: "https://doi.org/10.1021/jm500973a",
    },
  ],

  agro_plant_fate: [
    {
      id: "wr_agro_acs_video",
      kind: "video",
      title: "Chemistry of Crop Protection, Herbicides & Plant Translocation (ACS Reactions)",
      source: "YouTube · ACS Reactions & Agronomy",
      badge: "Video Series",
      summary: "How actives cross waxy leaf cuticles, avoid weed resistance, and separate weed toxicity from crop safety.",
      url: "https://www.youtube.com/results?search_query=ACS+Reactions+herbicides+pesticides+crop+protection+chemistry",
    },
    {
      id: "wr_agro_kleier",
      kind: "paper",
      title: "Phloem Mobility of Xenobiotics: Weak-Acid Ion Trapping Model (Kleier)",
      source: "Kleier D. A., Plant Physiol. 1988",
      badge: "Foundational DOI",
      summary: "Classic biophysical transport equation explaining why weak acids (pKa 3–5, LogP 1–3) ride phloem sap to roots.",
      url: "https://doi.org/10.1104/pp.86.3.803",
    },
    {
      id: "wr_agro_hrac",
      kind: "reference",
      title: "HRAC Global Mode of Action Classification Lookup (Herbicide Resistance)",
      source: "Herbicide Resistance Action Committee",
      badge: "Official MoA Guide",
      summary: "Authoritative target-enzyme classification codes (HRAC 1–34) paired with MolLab's 38-class MoA predictor.",
      url: "https://hracglobal.com/tools/classification-lookup",
    },
  ],

  docking_3d: [
    {
      id: "wr_dock_video",
      kind: "video",
      title: "Molecular Docking, Protein Binding Pockets & Pose Scoring Tutorials",
      source: "YouTube · Structural Biology & Cheminformatics",
      badge: "Video Guide",
      summary: "Seeing how hydrogen bonds, hydrophobic cages, and steric clashes (like T315I or ALS Trp574Leu) govern ΔG.",
      url: "https://www.youtube.com/results?search_query=molecular+docking+protein+ligand+binding+pocket+tutorial",
    },
    {
      id: "wr_dock_vina",
      kind: "paper",
      title: "AutoDock Vina: Improving Speed & Accuracy of Docking Scoring Functions",
      source: "Trott O. & Olson A. J., J. Comput. Chem. 2010",
      badge: "DOI Paper",
      summary: "Seminal paper defining the Vina steric/H-bond/hydrophobic scoring terms used in MolLab 3D Docking.",
      url: "https://doi.org/10.1002/jcc.21334",
    },
    {
      id: "wr_dock_pdb101",
      kind: "reference",
      title: "RCSB PDB-101 Structural Biology & Molecule of the Month",
      source: "RCSB Protein Data Bank",
      badge: "Open Learning",
      summary: "Interactive museum of crystal enzyme structures including kinases, proteases, COX, and photosystems.",
      url: "https://pdb101.rcsb.org/",
    },
  ],

  qsar_discovery: [
    {
      id: "wr_qsar_video",
      kind: "video",
      title: "Cheminformatics, Morgan Fingerprints, Activity Cliffs & QSAR Cross-Validation",
      source: "YouTube · Greg Landrum / RDKit & Open Source Drug Discovery",
      badge: "Video Lectures",
      summary: "Why random train/test splits leak scaffold series—and how scaffold CV and Matched Molecular Pairs fix it.",
      url: "https://www.youtube.com/results?search_query=RDKit+Greg+Landrum+QSAR+activity+cliffs+scaffold+split",
    },
    {
      id: "wr_qsar_rdkit",
      kind: "reference",
      title: "RDKit Open-Source Cheminformatics Documentation & Cookbook",
      source: "RDKit.org",
      badge: "Open Toolkit",
      summary: "Core documentation for SMARTS alerts, BRICS fragmentation, Morgan ECFP bits, and 3D conformers.",
      url: "https://www.rdkit.org/docs/Cookbook.html",
    },
    {
      id: "wr_qsar_jcheminf",
      kind: "reference",
      title: "Journal of Cheminformatics (Open-Access Methods & Benchmarks)",
      source: "BMC / Springer Nature",
      badge: "Open-Access Journal",
      summary: "Open-access peer-reviewed papers on Doc2Mol OCSR, conformal QSAR applicability domains, and MMP analysis.",
      url: "https://jcheminf.biomedcentral.com/",
    },
  ],
};

export function getWatchReadForLab(labId: string, domainTag: string): WatchReadItem[] {
  const id = (labId || "").toLowerCase();
  const tag = (domainTag || "").toLowerCase();

  if (id.includes("physorg") || tag.includes("3d phys")) {
    return WATCH_READ_BY_TOPIC.physorg;
  }
  if (id.includes("reactions")) {
    return WATCH_READ_BY_TOPIC.reactions;
  }
  if (id.includes("bench")) {
    return WATCH_READ_BY_TOPIC.bench;
  }
  if (id.includes("spectra") || tag.includes("spectra")) {
    return WATCH_READ_BY_TOPIC.spectra;
  }
  if (id.includes("docking") || id.includes("tsr_resistance") || id.includes("kinase")) {
    return WATCH_READ_BY_TOPIC.docking_3d;
  }
  if (
    id.includes("plant") ||
    id.includes("crop") ||
    id.includes("field") ||
    id.includes("env_fate") ||
    tag.includes("crop") ||
    tag.includes("agro") ||
    tag.includes("field")
  ) {
    return WATCH_READ_BY_TOPIC.agro_plant_fate;
  }
  if (id.includes("qsar") || id.includes("cliffs") || id.includes("harvest") || id.includes("eln")) {
    return WATCH_READ_BY_TOPIC.qsar_discovery;
  }
  return WATCH_READ_BY_TOPIC.pharma_pk_safety;
}
