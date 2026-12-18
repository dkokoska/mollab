export type WatchReadKind = "video" | "paper" | "reference";

export interface WatchReadItem {
  id: string;
  kind: WatchReadKind;
  title: string;
  source: string;
  badge: string;
  summary: string;
  url: string;
  youtubeId?: string;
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
      badge: "Inline Video",
      summary: "Visual walkthrough of bond dipole stretching wavenumbers (C=O, O–H, C≡N) and MS fragmentation patterns.",
      url: "https://www.youtube.com/watch?v=xMa1BQ8z9C0",
      youtubeId: "xMa1BQ8z9C0",
    },
    {
      id: "wr_spectra_mit_nmr",
      kind: "video",
      title: "How to Identify Molecules — Proton NMR (CrashCourse Organic Chemistry #26)",
      source: "YouTube · CrashCourse",
      badge: "Inline Video",
      summary: "Chemical-shift shielding, J-coupling multiplicity trees, and integrating 1H NMR peaks.",
      url: "https://www.youtube.com/watch?v=Liit4blsrqM",
      youtubeId: "Liit4blsrqM",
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
      title: "Stereochemistry: Crash Course Organic Chemistry #8",
      source: "YouTube · CrashCourse",
      badge: "Inline Video",
      summary: "Intuition for 3D tetrahedra, enantiomers, diastereomers, meso symmetry planes, and R/S CIP assignment.",
      url: "https://www.youtube.com/watch?v=Bw_cetheReo",
      youtubeId: "Bw_cetheReo",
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
      title: "Determining SN1, SN2, E1, and E2 Reactions (Crash Course Organic Chemistry #23)",
      source: "YouTube · CrashCourse",
      badge: "Inline Video",
      summary: "Visualizing backside attack stereoinversion, nucleophile/base competition, and solvent decision trees.",
      url: "https://www.youtube.com/watch?v=2SWVieovfsQ",
      youtubeId: "2SWVieovfsQ",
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
      title: "Henderson–Hasselbalch Equation | Acids & Bases (Khan Academy)",
      source: "YouTube · Khan Academy",
      badge: "Inline Video",
      summary: "Master microspecies ionization ratios at pH 7.4, buffer capacity, and weak-acid pKa equilibrium math.",
      url: "https://www.youtube.com/watch?v=7QgtdYiWH50",
      youtubeId: "7QgtdYiWH50",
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
      title: "Pharmacology — Pharmacokinetics (Made Easy)",
      source: "YouTube · Speed Pharmacology",
      badge: "Inline Video",
      summary: "Concise visual primer on ADME, oral bioavailability, half-life, volume of distribution, and clearance.",
      url: "https://www.youtube.com/watch?v=NKV5iaUVBUI",
      youtubeId: "NKV5iaUVBUI",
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
      title: "Pesticides, Herbicides & Insecticides: Classes & Environmental Chemistry",
      source: "YouTube · APPSCE Notes",
      badge: "Inline Video",
      summary: "Overview of major agrochemical classes, modes of action, soil fate, and non-target stewardship.",
      url: "https://www.youtube.com/watch?v=hL2nzWkJRAo",
      youtubeId: "hL2nzWkJRAo",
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
      title: "Molecular Docking Tutorial: AutoDock Vina — Part 1",
      source: "YouTube · Sanket Bapat",
      badge: "Inline Video",
      summary: "Step-by-step binding pocket setup, hydrogen bonds, hydrophobic cages, and Vina ΔG pose scoring.",
      url: "https://www.youtube.com/watch?v=Sux91FJ3Xe8",
      youtubeId: "Sux91FJ3Xe8",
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
      title: "Introduction to RDKit — Part 1 (Jan Jensen)",
      source: "YouTube · Jan Jensen",
      badge: "Inline Video",
      summary: "Hands-on introduction to RDKit molecular objects, descriptors, SMILES parsing, and cheminformatics.",
      url: "https://www.youtube.com/watch?v=ERvUf_lNopo",
      youtubeId: "ERvUf_lNopo",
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
