import type { LabActionSpec } from "./learnData";
import type { DomainProfileId } from "./types";

export type CaseStudyTrack = "pharma" | "agro" | "classic";

export interface CaseStudyMolecule {
  name: string;
  role: string;
  smiles: string;
  highlight: string;
}

export interface CaseStudyRecord {
  id: string;
  title: string;
  subtitle: string;
  track: CaseStudyTrack;
  era: string;
  targetOrMoA: string;
  domainProfile: DomainProfileId;
  plainStory: string;
  chemistDetail: string;
  keyLesson: string;
  citation: {
    label: string;
    doi: string;
    url: string;
  };
  molecules: CaseStudyMolecule[];
  actions: LabActionSpec[];
  relatedLabId?: string;
}

export const REAL_WORLD_CASE_STUDIES: CaseStudyRecord[] = [
  {
    id: "case_imatinib",
    title: "Imatinib (Gleevec): The Flag-Bearing Type-II Kinase Inhibitor",
    subtitle: "How turning the DFG activation loop outward turned fatal CML into a pill",
    track: "pharma",
    era: "2001 FDA Approval · Drukker / Lydon / Zimmermann",
    targetOrMoA: "BCR-ABL1 Kinase (DFG-out Type-II)",
    domainProfile: "pharma_oncology",
    plainStory:
      "Before Imatinib, chronic myeloid leukemia carried a grim prognosis because chemists doubted anyone could selectively block one human kinase among 500+ enzymes sharing the same ATP fuel pocket. By locking BCR-ABL into an inactive resting shape (the 'DFG-out' fold), Imatinib hit its target cleanly—and later taught drug hunters how single DNA point mutations like T315I physically crowd drugs out of the pocket.",
    chemistDetail:
      "Incorporating a methyl-substituted ortho-toluidine flag on the aminopyrimidine hinge binder rotated the ring orthogonal to the amide, suppressing PKC activity while opening access to the hydrophobic back pocket revealed upon DFG-loop flip. The piperazine tail adds water solubility and engages a backbone carbonyl without clashing at the solvent front, while the T315I gatekeeper mutation removes an H-bond donor and imposes steric bulk.",
    keyLesson:
      "Exploiting an inactive protein conformation unlocks high kinome selectivity, though gatekeeper steric mutations (T315I) remain a classic resistance escape.",
    citation: {
      label: "Capdeville R. et al., Nat. Rev. Drug Discov. 2002",
      doi: "10.1038/nrd839",
      url: "https://doi.org/10.1038/nrd839",
    },
    molecules: [
      {
        name: "Imatinib",
        role: "First-in-Class Type-II Inhibitor",
        smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
        highlight: "Ortho-methyl selectivity switch + piperazine solubilizer",
      },
    ],
    actions: [
      {
        label: "Profile Imatinib",
        type: "profiler",
        smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
        name: "Imatinib",
        domain: "pharma_oncology",
      },
      {
        label: "Dock ABL1 + T315I",
        type: "docking",
        smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
        name: "Imatinib",
        domain: "pharma_oncology",
      },
      {
        label: "Human Oral PBPK",
        type: "pbpk",
        smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
        name: "Imatinib",
        domain: "pharma_oncology",
      },
    ],
    relatedLabId: "lab_pharma_kinase_resistance",
  },
  {
    id: "case_osimertinib",
    title: "Gefitinib → Osimertinib: Outsmarting EGFR T790M Gatekeeper Resistance",
    subtitle: "Trading reversible ATP competition for mutant-selective Cys797 covalent capture",
    track: "pharma",
    era: "2015 FDA Approval · Finlay / Ward (AstraZeneca)",
    targetOrMoA: "EGFR L858R/T790M Covalent Inhibitor (Cys797)",
    domainProfile: "pharma_oncology",
    plainStory:
      "First-generation lung cancer pills like Gefitinib shrink tumors dramatically until the EGFR T790M mutation restores the enzyme's affinity for its natural ATP fuel, washing reversible drugs off the pocket. Chemists redesigned the scaffold from scratch as Osimertinib—adding a tuned acrylamide warhead that forms a permanent covalent bond inside mutant EGFR while sparing healthy wild-type skin and gut tissue.",
    chemistDetail:
      "Replacing the 4-anilinoquinazoline of Gefitinib with a flexible 2,4-diaminopyrimidine core eliminated the steric clash with Met790 while positioning an acrylamide Michael acceptor within ~3.5 Å of Cys797. Keeping acrylamide intrinsic electrophilicity mild (avoiding GSH depletion) combined with the indole/dimethylamine tail drove >100-fold biochemical selectivity over WT-EGFR.",
    keyLesson:
      "Mild, conformationally positioned covalent warheads restore durable target occupancy against KM(ATP)-restoring gatekeeper mutations.",
    citation: {
      label: "Finlay M. R. V. et al., J. Med. Chem. 2014",
      doi: "10.1021/jm5004404",
      url: "https://doi.org/10.1021/jm5004404",
    },
    molecules: [
      {
        name: "Gefitinib",
        role: "1st-Gen Reversible Quinazoline",
        smiles: "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
        highlight: "Blocked by T790M higher ATP affinity",
      },
      {
        name: "Osimertinib",
        role: "3rd-Gen Mutant-Selective Covalent",
        smiles: "C=CC(=O)Nc1cc(Nc2nccc(-c3cn(C)c4ccccc34)n2)c(OC)cc1N(C)CCN(C)C",
        highlight: "T790M-tolerant pyrimidine + Cys797 acrylamide",
      },
    ],
    actions: [
      {
        label: "Compare Gefitinib vs. Osimertinib",
        type: "compare",
        compareItems: [
          { name: "Gefitinib", smiles: "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1" },
          { name: "Osimertinib", smiles: "C=CC(=O)Nc1cc(Nc2nccc(-c3cn(C)c4ccccc34)n2)c(OC)cc1N(C)CCN(C)C" },
        ],
        domain: "pharma_oncology",
      },
      {
        label: "Dock EGFR T790M",
        type: "docking",
        smiles: "C=CC(=O)Nc1cc(Nc2nccc(-c3cn(C)c4ccccc34)n2)c(OC)cc1N(C)CCN(C)C",
        name: "Osimertinib",
        domain: "pharma_oncology",
      },
    ],
    relatedLabId: "lab_pharma_kinase_resistance",
  },
  {
    id: "case_nirmatrelvir",
    title: "Nirmatrelvir (Paxlovid): From IV Peptide to Oral Antiviral Pill",
    subtitle: "Pruning hydrogen-bond donors & tuning a reversible nitrile warhead under pandemic urgency",
    track: "pharma",
    era: "2021 EUA / 2023 Approval · Owen et al. (Pfizer)",
    targetOrMoA: "SARS-CoV-2 Mpro Cysteine Protease (Reversible Covalent)",
    domainProfile: "pharma",
    plainStory:
      "Early coronavirus protease blockers looked like miniature proteins (peptides): potent in a test tube, yet trapped in the gut and needing an IV drip because they held too many sticky hydrogen-bond donors. In just months, chemists replaced the warhead with a compact nitrile, capped flexible amide NHs with a bicyclic ring and trifluoroacetamide, and produced an oral antiviral tablet.",
    chemistDetail:
      "Peptidomimetic protease leads routinely fail gut permeability (high PSA + HBD >= 5). Swapping an α-hydroxymethylketone warhead for a P1' nitrile cut one HBD and reversibly formed a thioimidate adduct with catalytic Cys145. A P1 γ-lactam mimics glutamine without hydrolysis, while the 6,6-dimethyl-3-azabicyclohexane P2 proline and trifluoroacetamide cap reduced HBD to 3 and pushed oral rat F% high enough for clinical dosing (boosted with CYP3A4 inhibitor ritonavir).",
    keyLesson:
      "Every deleted peptidic NH donor and rigidified P2 proline pays outsized dividends in Caco-2 permeability and oral bioavailability.",
    citation: {
      label: "Owen D. R. et al., Science 2021",
      doi: "10.1126/science.abl4784",
      url: "https://doi.org/10.1126/science.abl4784",
    },
    molecules: [
      {
        name: "Nirmatrelvir",
        role: "Oral Reversible-Covalent Mpro Drug",
        smiles: "CC1(C)[C@@H]2[C@H]1[C@H](N(C2)C(=O)[C@@H](NC(=O)C(F)(F)F)C(C)(C)C)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N",
        highlight: "HBD reduced to 3 · Nitrile P1' + bicyclic P2 rigidification",
      },
    ],
    actions: [
      {
        label: "Profile Nirmatrelvir",
        type: "profiler",
        smiles: "CC1(C)[C@@H]2[C@H]1[C@H](N(C2)C(=O)[C@@H](NC(=O)C(F)(F)F)C(C)(C)C)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N",
        name: "Nirmatrelvir",
        domain: "pharma",
      },
      {
        label: "Run Human Oral PBPK",
        type: "pbpk",
        smiles: "CC1(C)[C@@H]2[C@H]1[C@H](N(C2)C(=O)[C@@H](NC(=O)C(F)(F)F)C(C)(C)C)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N",
        name: "Nirmatrelvir",
        domain: "pharma",
      },
    ],
    relatedLabId: "lab_oral_pk",
  },
  {
    id: "case_sotorasib",
    title: "Sotorasib (Lumakras): Cracked the 'Undruggable' KRAS G12C Pocket",
    subtitle: "Opening a hidden Switch-II groove and stabilizing axial chirality (atropisomers)",
    track: "pharma",
    era: "2021 FDA Approval · Lanman / Canon / Shokat Legacy",
    targetOrMoA: "KRAS G12C Switch-II Covalent Inhibitor (GDP State)",
    domainProfile: "pharma_oncology",
    plainStory:
      "For four decades, KRAS was nicknamed the 'Death Star' of oncology: smooth as a billiard ball with no deep drug pocket and picomolar GTP affinity. Disulfide tethering revealed a cryptic, shape-shifting Switch-II pocket sitting right beside the mutant Cys12 residue, and Amgen tuned a hindered biaryl scaffold (Sotorasib) whose twisted propeller shape stays locked in one 3D enantiomer in the bottle.",
    chemistDetail:
      "Sotorasib stabilizes GDP-bound KRAS(G12C) by wedging an isopropyl-pyridine ring into an induced Switch-II cryptic subpocket opened by rotation of His95/Tyr96. Ortho steric hindrance across the pyrido[2,3-d]pyrimidin-2-one–aryl axis creates a high rotational barrier (t1/2 ~ years), making the (M)-atropisomer isolable and >10-fold more potent than (P) without needing an sp3 stereocenter at the axis.",
    keyLesson:
      "Hidden allosteric grooves next to somatic cysteines make 'undruggable' targets druggable—and hindered biaryl twist angles act like stable chiral centers.",
    citation: {
      label: "Lanman B. A. et al., J. Med. Chem. 2020",
      doi: "10.1021/acs.jmedchem.9b01180",
      url: "https://doi.org/10.1021/acs.jmedchem.9b01180",
    },
    molecules: [
      {
        name: "Sotorasib",
        role: "First-in-Class KRAS G12C Inhibitor",
        smiles: "C=CC(=O)N1CCN(c2nc(=O)n(-c3c(C)ccnc3C(C)C)c3nc(C(C)(C)O)c(F)cc23)CC1C",
        highlight: "(M)-atropisomer biaryl twist + Cys12 acrylamide",
      },
    ],
    actions: [
      {
        label: "Profile Sotorasib",
        type: "profiler",
        smiles: "C=CC(=O)N1CCN(c2nc(=O)n(-c3c(C)ccnc3C(C)C)c3nc(C(C)(C)O)c(F)cc23)CC1C",
        name: "Sotorasib",
        domain: "pharma_oncology",
      },
      {
        label: "Inspect 3D Torsion & Chirality",
        type: "physorg",
        smiles: "C=CC(=O)N1CCN(c2nc(=O)n(-c3c(C)ccnc3C(C)C)c3nc(C(C)(C)O)c(F)cc23)CC1C",
        name: "Sotorasib",
        domain: "pharma_oncology",
      },
    ],
    relatedLabId: "lab_physorg_explore",
  },
  {
    id: "case_venetoclax",
    title: "Venetoclax: Breaking the 'Rule of 5' on a Protein-Protein Interface",
    subtitle: "Linking two weak NMR fragments into an oral MW 868 drug that spares platelets",
    track: "pharma",
    era: "2016 FDA Approval · Souers / Fesik / Elmore (AbbVie)",
    targetOrMoA: "BCL-2 BH3 Groove Antagonist (PPI Inhibitor)",
    domainProfile: "pharma_oncology",
    plainStory:
      "Textbooks long warned that molecules heavier than 500 Da rarely make good oral pills. Yet blocking flat, hydrophobic protein-protein grooves like BCL-2 required filling two separated pockets at once. Using NMR fragment linking, chemists grew an acylsulfonamide powerhouse (MW 868) that triggers leukemia cell suicide orally while shedding BCL-xL platelet toxicity via an indole hydrogen-bond anchor.",
    chemistDetail:
      "SAR-by-NMR identified a biphenyl acid in the P4 pocket and linked it through an acylsulfonamide bioisostere to a chlorobiphenyl-piperazine reaching P2. Early candidate navitoclax hit both BCL-2 and BCL-xL (causing dose-limiting thrombocytopenia); swapping to an azaindole hinge motif in Venetoclax formed a selective H-bond with BCL-2 Asp103 (Glu96 in BCL-xL) while maintaining viable oral systemic exposure despite bRo5 mass.",
    keyLesson:
      "Beyond-Rule-of-5 oral drugs succeed when intramolecular folding shields polar area and specific H-bonds differentiate near-identical PPI paralogs.",
    citation: {
      label: "Souers A. J. et al., Nat. Med. 2013 / Ashkenazi NRD 2017",
      doi: "10.1038/nm.3048",
      url: "https://doi.org/10.1038/nm.3048",
    },
    molecules: [
      {
        name: "Venetoclax",
        role: "Selective BCL-2 PPI Drug (MW 868)",
        smiles: "CC1(C)CCC(CN2CCN(c3ccc(C(=O)NS(=O)(=O)c4ccc(NCC5CCOCC5)c([N+](=O)[O-])c4)c(Oc4cnc5[nH]ccc5c4)c3)CC2)=C(c2ccc(Cl)cc2)C1",
        highlight: "Azaindole BCL-2 selectivity + acylsulfonamide linker",
      },
    ],
    actions: [
      {
        label: "Inspect bRo5 Profile & Alerts",
        type: "profiler",
        smiles: "CC1(C)CCC(CN2CCN(c3ccc(C(=O)NS(=O)(=O)c4ccc(NCC5CCOCC5)c([N+](=O)[O-])c4)c(Oc4cnc5[nH]ccc5c4)c3)CC2)=C(c2ccc(Cl)cc2)C1",
        name: "Venetoclax",
        domain: "pharma_oncology",
      },
      {
        label: "Agent: bRo5 Permeability Review",
        type: "agent",
        smiles: "CC1(C)CCC(CN2CCN(c3ccc(C(=O)NS(=O)(=O)c4ccc(NCC5CCOCC5)c([N+](=O)[O-])c4)c(Oc4cnc5[nH]ccc5c4)c3)CC2)=C(c2ccc(Cl)cc2)C1",
        name: "Venetoclax",
        agentPrompt: "Evaluate Venetoclax in the context of Beyond-Rule-of-5 (bRo5) PPI inhibitors: why do its MW, TPSA, and acylsulfonamide charge affect oral absorption and clearance?",
        domain: "pharma_oncology",
      },
    ],
    relatedLabId: "lab_pharma_selectivity_safety",
  },
  {
    id: "case_azoxystrobin",
    title: "Azoxystrobin: Turning a Wood-Rotting Fungus Toxin into a Global Fungicide",
    subtitle: "Replacing a fragile triene chain with three linked aromatic rings for sunlight & leaf delivery",
    track: "agro",
    era: "1996 Launch · Bartlett / Godwin / Clough (Zeneca)",
    targetOrMoA: "FRAC 11 · Mitochondrial Complex III Qo Site",
    domainProfile: "agro_fungicide",
    plainStory:
      "Wild wood-decay mushrooms (Strobilurus tenacellus) defend their pine cones with strobilurin A, a potent fungal respiration blocker that fails on farm fields because sunlight destroys its fragile polyene chain in hours. Chemists bridged that light-sensitive linker into a rigid diaryl-ether pyrimidine—creating Azoxystrobin, which resists UV breakdown, climbs inside plant water veins, and guards crops against resistance mutations like G143A.",
    chemistDetail:
      "Strobilurin A's (E)-β-methoxyacrylate warhead mimics ubiquinol at the cytochrome bc1 Qo pocket, but its conjugated hexatriene tail rapidly photoisomerizes outdoors. Replacing the central double bonds with an ortho-disubstituted phenoxy-pyrimidine-phenoxyaryl spine locks the toxophore torsion angle (~60–90°), eliminates photolysis, and tunes logP (~2.5) and solubility into the sweet spot for acropetal xylem translocation.",
    keyLesson:
      "Isosteric aromatic ring replacement cures natural-product photolability while dialing logP into the plant xylem systemic window.",
    citation: {
      label: "Bartlett D. W. et al., Pest Manag. Sci. 2002",
      doi: "10.1002/ps.526",
      url: "https://doi.org/10.1002/ps.526",
    },
    molecules: [
      {
        name: "Azoxystrobin",
        role: "Photostable Systemic FRAC 11 Fungicide",
        smiles: "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC",
        highlight: "β-Methoxyacrylate Qo pharmacophore + diaryl pyrimidine",
      },
    ],
    actions: [
      {
        label: "Profile Azoxystrobin",
        type: "profiler",
        smiles: "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC",
        name: "Azoxystrobin",
        domain: "agro_fungicide",
      },
      {
        label: "In Planta Xylem Uptake",
        type: "pbpk",
        smiles: "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC",
        name: "Azoxystrobin",
        domain: "agro_fungicide",
      },
      {
        label: "Dock Cyt bc1 + G143A Mutant",
        type: "docking",
        smiles: "COC=C(c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1)C(=O)OC",
        name: "Azoxystrobin",
        domain: "agro_fungicide",
      },
    ],
    relatedLabId: "lab_tsr_resistance",
  },
  {
    id: "case_mesotrione",
    title: "Mesotrione: From Bottlebrush Shrub Allelopathy to Maize-Safe Herbicide",
    subtitle: "Acidic triketone Fe(II) chelation + fast corn CYP detoxification",
    track: "agro",
    era: "2001 Launch · Mitchell / Zeneca & Syngenta",
    targetOrMoA: "HRAC 27 · HPPD Bleacher (Fe²⁺ Enolate Chelator)",
    domainProfile: "agro_herbicide",
    plainStory:
      "Chemists noticed almost nothing grows beneath the crimson bottlebrush bush (Callistemon citrinus) because its roots drip a natural beta-triketone (leptospermone) that bleaches competing weeds white. Synthetic optimization added a nitro-methylsulfonyl benzoyl ring to form Mesotrione: tough weeds cannot detoxify it and lose carotenoid sunscreen, while corn rapidly hydroxylates the ring in hours and stays green.",
    chemistDetail:
      "Mesotrione's cyclic 1,3-diketone–benzoyl trione enolizes into a conjugate acid (pKa ~3.1) whose bidentate oxygen lone pairs chelate the catalytic non-heme Fe(II) cofactor inside 4-hydroxyphenylpyruvate dioxygenase (HPPD). At leaf apoplast/phloem pH, the weak acid ionizes to enable phloem translocation via Kleer-Tyree ion trapping, while rapid 4-hydroxylation of the cyclohexanedione ring by maize CYP81A9 provides huge crop selectivity.",
    keyLesson:
      "Coupling a slow-tight-binding catalytic metal chelator with rapid crop-specific CYP metabolism creates a wide crop-safety margin.",
    citation: {
      label: "Mitchell G. et al., Pest Manag. Sci. 2001",
      doi: "10.1002/ps.344",
      url: "https://doi.org/10.1002/ps.344",
    },
    molecules: [
      {
        name: "Mesotrione",
        role: "Acidic Phloem-Mobile HPPD Triketone",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        highlight: "pKa ~3.1 enolate ion-trapping + Fe(II) bidentate clamp",
      },
    ],
    actions: [
      {
        label: "Profile & Crop Selectivity",
        type: "profiler",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        name: "Mesotrione",
        domain: "agro_herbicide",
      },
      {
        label: "In Planta Ion Trapping",
        type: "pbpk",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        name: "Mesotrione",
        domain: "agro_herbicide",
      },
      {
        label: "Crop vs. Weed Translator",
        type: "pbpk_translation",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        name: "Mesotrione",
        domain: "agro_herbicide",
      },
    ],
    relatedLabId: "lab_crop_selectivity_and_drift",
  },
  {
    id: "case_chlorantraniliprole",
    title: "Chlorantraniliprole: >350× Insect vs. Mammalian Ryanodine Receptor Selectivity",
    subtitle: "Designing green caterpillar control with clean non-target mammalian safety",
    track: "agro",
    era: "2008 Launch · Lahm / Selby / Cordova (DuPont)",
    targetOrMoA: "IRAC 28 · Insect Ryanodine Receptor (RyR Ca²⁺ Modulator)",
    domainProfile: "agro_insecticide",
    plainStory:
      "Most classic insecticides hit nerves shared closely by bees, birds, and mammals. Starting from a natural ryania alkaloid lead, DuPont chemists crafted the anthranilic diamide Chlorantraniliprole, which locks open calcium release channels inside chewing caterpillar muscles—causing immediate feeding cessation—while binding human cardiac and skeletal ryanodine channels hundreds of times more weakly.",
    chemistDetail:
      "Chlorantraniliprole replaces broad neurotoxic acetylcholinesterase inhibition with high-affinity binding to a divergence hotspot in the insect RyR transmembrane pore domain. The bromo-pyrazole–anthranilamide core leverages subtle sequence differences between insect RyR and mammalian RyR1/RyR2 (>350–2,000× functional selectivity) while preserving strong foliar rainfastness and minimal acute mammalian LD50 hazard.",
    keyLesson:
      "Targeting paralog sequence divergence at the binding pocket lets agrochemicals match pharma's therapeutic-index rigor.",
    citation: {
      label: "Lahm G. P. et al., Bioorg. Med. Chem. Lett. / Pest Manag. Sci. 2008",
      doi: "10.1002/ps.1583",
      url: "https://doi.org/10.1002/ps.1583",
    },
    molecules: [
      {
        name: "Chlorantraniliprole",
        role: "Selective Anthranilic Diamide",
        smiles: "Cc1cc(C(=O)Nc2c(C)cc(Cl)cc2C(=O)NC)nn1-c1ncccc1Cl",
        highlight: "IRAC 28 diamond-selective Ca²⁺ channel modulator",
      },
    ],
    actions: [
      {
        label: "Profile Safety & Ecotox",
        type: "profiler",
        smiles: "Cc1cc(C(=O)Nc2c(C)cc(Cl)cc2C(=O)NC)nn1-c1ncccc1Cl",
        name: "Chlorantraniliprole",
        domain: "agro_insecticide",
      },
      {
        label: "Field Drift & Stewardship",
        type: "pbpk_field",
        smiles: "Cc1cc(C(=O)Nc2c(C)cc(Cl)cc2C(=O)NC)nn1-c1ncccc1Cl",
        name: "Chlorantraniliprole",
        domain: "agro_insecticide",
      },
    ],
    relatedLabId: "lab_pharma_selectivity_safety",
  },
  {
    id: "case_thalidomide_lenalidomide",
    title: "Thalidomide → Lenalidomide: Stereochemical Racemization & Molecular Glues",
    subtitle: "Why administering one pure enantiomer could not stop in vivo epimerization—and how IMiDs were reborn",
    track: "classic",
    era: "1960s Tragedy → 2005 IMiD Rebirth (Celgene / Ito CRBN)",
    targetOrMoA: "CRBN E3 Ubiquitin Ligase Molecular Glue",
    domainProfile: "pharma",
    plainStory:
      "One of chemistry's most famous lessons is that dosing pure (R)-Thalidomide would not prevent teratogenicity, because human blood albumin catalyzes rapid inversion of that C-H stereocenter in vivo. Decades later, structural biologists discovered how the glutarimide ring docks inside Cereblon (CRBN)—and changing one phthalimide carbonyl into a single NH2 group turned Thalidomide into Lenalidomide, recruiting and degrading myeloma proteins as a 'molecular glue.'",
    chemistDetail:
      "The acidic α-methine proton adjacent to both the glutarimide carbonyl and phthalimide nitrogen undergoes rapid base/albumin-catalyzed keto-enol tautomerization in plasma (t1/2 ~4 h), scrambling (R)/(S) stereochemistry before clearance. Deleting one phthalimide carbonyl (isoindolinone) and adding a C4-NH2 in Lenalidomide reshapes the surface protruding outside the CRBN tri-Trp cage to selectively recruit IKZF1/IKZF3 zinc fingers for proteasomal ubiquitination.",
    keyLesson:
      "Check α-carbonyl stereocenters for plasma enolization before trusting single-enantiomer safety—and tiny surface edits on a ligand can rewire an entire E3 ligase.",
    citation: {
      label: "Krönke J. et al., Science 2014 / Tokunaga et al. CRBN Review",
      doi: "10.1126/science.1244851",
      url: "https://doi.org/10.1126/science.1244851",
    },
    molecules: [
      {
        name: "Thalidomide",
        role: "Enolizable Phthalimide-Glutarimide",
        smiles: "O=C1CCC(N2C(=O)c3ccccc3C2=O)C(=O)N1",
        highlight: "Rapid in vivo racemization at glutarimide α-C",
      },
      {
        name: "Lenalidomide",
        role: "2nd-Gen CRBN Molecular Glue",
        smiles: "Nc1cccc2c1CN(C1CCC(=O)NC1=O)C2=O",
        highlight: "4-Amino-isoindolinone recruits IKZF1/3 neosubstrates",
      },
    ],
    actions: [
      {
        label: "Compare Thalidomide vs. Lenalidomide",
        type: "compare",
        compareItems: [
          { name: "Thalidomide", smiles: "O=C1CCC(N2C(=O)c3ccccc3C2=O)C(=O)N1" },
          { name: "Lenalidomide", smiles: "Nc1cccc2c1CN(C1CCC(=O)NC1=O)C2=O" },
        ],
        domain: "pharma",
      },
      {
        label: "3D Stereochemistry Lab",
        type: "physorg",
        smiles: "Nc1cccc2c1CN(C1CCC(=O)NC1=O)C2=O",
        name: "Lenalidomide",
        domain: "pharma",
      },
    ],
    relatedLabId: "lab_physorg_explore",
  },
  {
    id: "case_aspirin",
    title: "Aspirin: Acetylation Mechanism, Acid-Base Titration & Spectroscopic Proof",
    subtitle: "Why converting Salicylic Acid's phenol into an ester created the archetype covalent drug",
    track: "classic",
    era: "1897 Felix Hoffmann (Bayer) · Vane Mechanism 1971",
    targetOrMoA: "Irreversible COX-1/COX-2 Ser530 Acetylation",
    domainProfile: "pharma",
    plainStory:
      "Willow bark extract (salicylic acid) relieved pain for centuries but burned the stomach lining. Acetylating its phenolic -OH turned salicylic acid into gentler Aspirin—and unintentionally loaded a reactive acetyl 'warhead' onto the molecule. Once inside the COX enzyme tunnel, Aspirin transfers that acetyl group permanently onto Ser530, shutting down pain-signaling prostaglandins, while leaving clean IR/NMR fingerprints you can inspect in seconds.",
    chemistDetail:
      "As a weak monoprotic carboxylic acid (pKa ~3.5), Aspirin remains mostly neutral in gastric juice (pH 1.5–2) and >99% ionized at plasma pH 7.4—classic pH-partition behavior measurable on a titration curve. Mechanistically, the aryl ester acts as an activated acyl donor toward COX Ser530; removing the phenolic ester in hydrolysis restores salicylic acid, shifting carbonyl IR stretches, 1H-NMR δ, and UV λmax.",
    keyLesson:
      "Even the oldest synthetic medicine in the cabinet showcases weak-acid Henderson-Hasselbalch speciation, IR/NMR ester shifts, and irreversible Ser-O-acetylation.",
    citation: {
      label: "Vane J. R. & Botting R. M., Thromb. Res. 2003 (COX Mechanism)",
      doi: "10.1016/S0049-3848(03)00379-7",
      url: "https://doi.org/10.1016/S0049-3848(03)00379-7",
    },
    molecules: [
      {
        name: "Salicylic Acid",
        role: "Precursor Phenol-Acid",
        smiles: "O=C(O)c1ccccc1O",
        highlight: "pKa 2.97 · Harsh gastric irritation, reversible COX binder",
      },
      {
        name: "Aspirin",
        role: "Irreversible Ser530 Acyl Donor",
        smiles: "CC(=O)Oc1ccccc1C(=O)O",
        highlight: "pKa 3.5 · Ester carbonyl transfers acetyl to COX Ser530",
      },
    ],
    actions: [
      {
        label: "Compare Salicylic Acid vs. Aspirin",
        type: "compare",
        compareItems: [
          { name: "Salicylic Acid", smiles: "O=C(O)c1ccccc1O" },
          { name: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
        ],
        domain: "pharma",
      },
      {
        label: "IR / NMR / MS Spectra",
        type: "spectra",
        smiles: "CC(=O)Oc1ccccc1C(=O)O",
        name: "Aspirin",
        domain: "pharma",
      },
      {
        label: "pH 7.4 Titration Curve",
        type: "bench",
        smiles: "CC(=O)Oc1ccccc1C(=O)O",
        name: "Aspirin",
        domain: "pharma",
      },
    ],
    relatedLabId: "lab_bench_explore",
  },
];
