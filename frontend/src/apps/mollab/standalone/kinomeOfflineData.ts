import type {
  KinomeKinasePreset,
  KinomeKinaseRequest,
  KinomeKinaseResponse,
  KinomeOrganismMeta,
  KinomePresetsResponse,
  KinomeProteinRequest,
  KinomeProteinResponse,
  KinomeSiteEntry,
  KinomeSubstrateHit,
  KinomeSubstratePreset,
} from "../types";

const TERMS_URL = "https://alphafold.ebi.ac.uk/terms";
const LICENSE_NOTICE =
  "AlphaFold Kinome predictions (Google DeepMind / EMBL-EBI) are provided under CC BY-NC 4.0 (non-commercial research/educational use only). Covers Ser/Thr (pSer/pThr) phosphorylation only — excludes Tyrosine (pTyr) kinases and mutant/de novo sequences.";

const CONFIDENCE_TIERS = ["very low", "low", "medium", "high", "very high"];
const TIER_RANK: Record<string, number> = {
  "very low": 0,
  low: 1,
  medium: 2,
  high: 3,
  "very high": 4,
};

const ORGANISMS: KinomeOrganismMeta[] = [
  { id: "human", label: "Human (H. sapiens)", taxid: 9606, cutoffs: [1.25, 1.75, 2.25, 2.75] },
  { id: "mouse", label: "Mouse (M. musculus)", taxid: 10090, cutoffs: [0.95, 1.45, 1.95, 2.5] },
  { id: "fruit_fly", label: "Fruit Fly (D. melanogaster)", taxid: 7227, cutoffs: [0.55, 0.9, 1.25, 1.65] },
  { id: "worm", label: "Worm (C. elegans)", taxid: 6239, cutoffs: [0.55, 0.9, 1.3, 1.7] },
  { id: "byeast", label: "Budding Yeast (S. cerevisiae)", taxid: 559292, cutoffs: [0.4, 0.65, 1.05, 1.5] },
  { id: "fyeast", label: "Fission Yeast (S. pombe)", taxid: 284812, cutoffs: [0.35, 0.6, 0.95, 1.35] },
];

export const OFFLINE_KINASE_PRESETS: KinomeKinasePreset[] = [
  {
    uniprot_id: "P24941",
    gene: "CDK2",
    name: "Cyclin-Dependent Kinase 2",
    group: "CMGC",
    family: "CDK",
    therapeutic_area: "Oncology",
    pdb_id: "1HCK",
    ref_inhibitor_name: "Roscovitine",
    ref_inhibitor_smiles: "CC(C)n1cnc2c(NCc3ccccc3)nc(N[C@@H](CC)CO)nc21",
    note: "G1/S & S-phase cell-cycle driver; phosphorylates RB1, NPM1, and CDC6.",
  },
  {
    uniprot_id: "P15056",
    gene: "BRAF",
    name: "Ser/Thr-Protein Kinase B-Raf",
    group: "TKL",
    family: "RAF",
    therapeutic_area: "Oncology",
    pdb_id: "4MNE",
    ref_inhibitor_name: "Vemurafenib",
    ref_inhibitor_smiles: "CCCS(=O)(=O)Nc1ccc(F)c(C(=O)c2c[nH]c3ncc(-c4ccc(Cl)cc4)cc23)c1F",
    note: "MAPK/ERK cascade trigger upstream of MEK1/2 (MAP2K1/MAP2K2).",
  },
  {
    uniprot_id: "P31749",
    gene: "AKT1",
    name: "RAC-Alpha Ser/Thr-Protein Kinase",
    group: "AGC",
    family: "Akt",
    therapeutic_area: "Oncology",
    pdb_id: "3O96",
    ref_inhibitor_name: "Capivasertib",
    ref_inhibitor_smiles: "NC1(C(=O)N[C@@H](CCO)c2ccc(Cl)cc2)CCN(c2ncnc3[nH]ccc23)CC1",
    note: "PI3K/AKT/mTOR survival hub; inhibits GSK3B, FOXO3, and TSC2.",
  },
  {
    uniprot_id: "P42345",
    gene: "MTOR",
    name: "Ser/Thr-Protein Kinase mTOR",
    group: "Atypical",
    family: "PIKK",
    therapeutic_area: "Oncology",
    pdb_id: "4JT6",
    ref_inhibitor_name: "Torin 1",
    ref_inhibitor_smiles: "CCC(=O)N1CCN(c2ccc(-n3c(=O)ccc4cnccc43)cc2C(F)(F)F)CC1",
    note: "Nutrient & growth master regulator driving S6K1, 4E-BP1, and ULK1.",
  },
  {
    uniprot_id: "P49841",
    gene: "GSK3B",
    name: "Glycogen Synthase Kinase-3 Beta",
    group: "CMGC",
    family: "GSK",
    therapeutic_area: "CNS / Alzheimer's",
    pdb_id: "1Q5K",
    ref_inhibitor_name: "Tideglusib",
    ref_inhibitor_smiles: "O=c1sn(-c2cccc3ccccc23)c(=O)n1Cc1ccccc1",
    note: "Key Tau (MAPT) & β-catenin kinase implicated in Alzheimer's & Wnt signaling.",
  },
  {
    uniprot_id: "O14965",
    gene: "AURKA",
    name: "Aurora Kinase A",
    group: "Other",
    family: "AUR",
    therapeutic_area: "Oncology",
    pdb_id: "1MQ4",
    ref_inhibitor_name: "Alisertib",
    ref_inhibitor_smiles: "COc1cccc(-c2nc3ccc(Cl)cc3c3nc(Nc4ccc(C(=O)O)cc4OC)ncc23)c1F",
    note: "Mitotic spindle assembly kinase; phosphorylates TPX2, PLK1, and TACC3.",
  },
  {
    uniprot_id: "Q16539",
    gene: "MAPK14",
    name: "MAP Kinase p38 Alpha",
    group: "CMGC",
    family: "MAPK",
    therapeutic_area: "Inflammation",
    pdb_id: "1A9U",
    ref_inhibitor_name: "SB203580",
    ref_inhibitor_smiles: "CS(=O)c1ccc(-c2nc(-c3ccc(F)cc3)c(-c3ccncc3)[nH]2)cc1",
    note: "Stress & cytokine signaling kinase driving MK2 (MAPKAPK2) & ATF2.",
  },
  {
    uniprot_id: "P50750",
    gene: "CDK9",
    name: "Cyclin-Dependent Kinase 9",
    group: "CMGC",
    family: "CDK",
    therapeutic_area: "Oncology",
    pdb_id: "3BLQ",
    ref_inhibitor_name: "Flavopiridol",
    ref_inhibitor_smiles: "CN1CC[C@@H](O)[C@H](c2c(O)cc(O)c3c(=O)cc(-c4ccccc4Cl)oc23)C1",
    note: "P-TEFb transcriptional elongation kinase; phosphorylates SUPT5H (SPT5) T775 & RNAPII CTD.",
  },
];

export const OFFLINE_SUBSTRATE_PRESETS: KinomeSubstratePreset[] = [
  {
    uniprot_id: "P10636",
    gene: "MAPT",
    name: "Microtubule-Associated Protein Tau",
    biology: "Alzheimer's Neurodegeneration",
    example_sites: ["S396", "T231", "S202"],
    note: "Hyperphosphorylation by GSK3B/CDK5/MAPK detaches Tau from microtubules.",
  },
  {
    uniprot_id: "O00267",
    gene: "SUPT5H",
    name: "Transcription Elongation Factor SPT5",
    biology: "RNAPII Transcription Elongation",
    example_sites: ["T775"],
    note: "Canonical CDK9/P-TEFb KOW/CTR phosphorylation switch releasing paused RNAPII.",
  },
  {
    uniprot_id: "P06400",
    gene: "RB1",
    name: "Retinoblastoma-Associated Protein",
    biology: "Cell-Cycle G1/S Checkpoint",
    example_sites: ["S807", "T821"],
    note: "CDK4/6 and CDK2 phosphorylation releases E2F to drive S-phase entry.",
  },
  {
    uniprot_id: "P04637",
    gene: "TP53",
    name: "Cellular Tumor Antigen p53",
    biology: "DNA Damage Tumor Suppressor",
    example_sites: ["S15", "S20"],
    note: "ATM/ATR/CHEK1/CHEK2 N-terminal phosphorylation stabilizes p53 from MDM2.",
  },
];

const GENE_MAP: Record<string, string> = {
  TAU: "P10636",
  SPT5: "O00267",
  P53: "P04637",
  P38: "Q16539",
  P38A: "Q16539",
  RB: "P06400",
  ...Object.fromEntries(OFFLINE_KINASE_PRESETS.map((k) => [k.gene.toUpperCase(), k.uniprot_id])),
  ...Object.fromEntries(OFFLINE_SUBSTRATE_PRESETS.map((s) => [s.gene.toUpperCase(), s.uniprot_id])),
};

const KINASE_SNAPSHOTS: Record<string, KinomeSubstrateHit[]> = {
  P24941: [
    { substrate_accession: "P06400", substrate_description: "Retinoblastoma-associated protein (RB1)", site_1idx: "S807", residue: "S", pos_1idx: 807, prob: 0.9412, etd10: 3.42, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P06400", substrate_description: "Retinoblastoma-associated protein (RB1)", site_1idx: "T821", residue: "T", pos_1idx: 821, prob: 0.9185, etd10: 3.18, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P24941", substrate_description: "Cyclin-dependent kinase 2 (self)", site_1idx: "T160", residue: "T", pos_1idx: 160, prob: 0.874, etd10: 3.05, confidence_tier: "very high", is_cis_autophosphorylation: true },
    { substrate_accession: "P06748", substrate_description: "Nucleophosmin (NPM1)", site_1idx: "T199", residue: "T", pos_1idx: 199, prob: 0.861, etd10: 2.94, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "Q99741", substrate_description: "Cell division control protein 6 homolog (CDC6)", site_1idx: "S54", residue: "S", pos_1idx: 54, prob: 0.8235, etd10: 2.52, confidence_tier: "high", is_cis_autophosphorylation: false },
    { substrate_accession: "P10636", substrate_description: "Microtubule-associated protein tau (MAPT)", site_1idx: "T231", residue: "T", pos_1idx: 231, prob: 0.642, etd10: 2.38, confidence_tier: "high", is_cis_autophosphorylation: false },
  ],
  P15056: [
    { substrate_accession: "Q02750", substrate_description: "Dual specificity mitogen-activated protein kinase kinase 1 (MEK1)", site_1idx: "S218", residue: "S", pos_1idx: 218, prob: 0.962, etd10: 3.65, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P36507", substrate_description: "Dual specificity mitogen-activated protein kinase kinase 2 (MEK2)", site_1idx: "S222", residue: "S", pos_1idx: 222, prob: 0.951, etd10: 3.58, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P15056", substrate_description: "Serine/threonine-protein kinase B-raf (self)", site_1idx: "T599", residue: "T", pos_1idx: 599, prob: 0.793, etd10: 2.61, confidence_tier: "high", is_cis_autophosphorylation: true },
    { substrate_accession: "P04049", substrate_description: "RAF proto-oncogene serine/threonine-protein kinase (RAF1)", site_1idx: "S338", residue: "S", pos_1idx: 338, prob: 0.584, etd10: 2.11, confidence_tier: "medium", is_cis_autophosphorylation: false },
  ],
  P31749: [
    { substrate_accession: "P49841", substrate_description: "Glycogen synthase kinase-3 beta (GSK3B)", site_1idx: "S9", residue: "S", pos_1idx: 9, prob: 0.953, etd10: 3.55, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "O43524", substrate_description: "Forkhead box protein O3 (FOXO3)", site_1idx: "T32", residue: "T", pos_1idx: 32, prob: 0.931, etd10: 3.31, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P49815", substrate_description: "Tuberin (TSC2)", site_1idx: "S939", residue: "S", pos_1idx: 939, prob: 0.902, etd10: 3.09, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P31749", substrate_description: "RAC-alpha serine/threonine-protein kinase (self)", site_1idx: "T308", residue: "T", pos_1idx: 308, prob: 0.611, etd10: 2.28, confidence_tier: "high", is_cis_autophosphorylation: true },
  ],
  P42345: [
    { substrate_accession: "P23443", substrate_description: "Ribosomal protein S6 kinase beta-1 (S6K1)", site_1idx: "T389", residue: "T", pos_1idx: 389, prob: 0.958, etd10: 3.62, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "Q13541", substrate_description: "eIF4E-binding protein 1 (4E-BP1)", site_1idx: "T37", residue: "T", pos_1idx: 37, prob: 0.924, etd10: 3.19, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "O75385", substrate_description: "Serine/threonine-protein kinase ULK1", site_1idx: "S758", residue: "S", pos_1idx: 758, prob: 0.879, etd10: 2.86, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P42345", substrate_description: "Serine/threonine-protein kinase mTOR (self)", site_1idx: "S2481", residue: "S", pos_1idx: 2481, prob: 0.831, etd10: 2.58, confidence_tier: "high", is_cis_autophosphorylation: true },
  ],
  P49841: [
    { substrate_accession: "P10636", substrate_description: "Microtubule-associated protein tau (MAPT)", site_1idx: "S396", residue: "S", pos_1idx: 396, prob: 0.928, etd10: 3.34, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P35222", substrate_description: "Catenin beta-1 (CTNNB1)", site_1idx: "S37", residue: "S", pos_1idx: 37, prob: 0.941, etd10: 3.47, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P13807", substrate_description: "Glycogen synthase (GYS1)", site_1idx: "S641", residue: "S", pos_1idx: 641, prob: 0.916, etd10: 3.21, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P10636", substrate_description: "Microtubule-associated protein tau (MAPT)", site_1idx: "S202", residue: "S", pos_1idx: 202, prob: 0.785, etd10: 2.49, confidence_tier: "high", is_cis_autophosphorylation: false },
  ],
  O14965: [
    { substrate_accession: "P53350", substrate_description: "Serine/threonine-protein kinase PLK1", site_1idx: "T210", residue: "T", pos_1idx: 210, prob: 0.927, etd10: 3.26, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "O14965", substrate_description: "Aurora kinase A (self)", site_1idx: "T288", residue: "T", pos_1idx: 288, prob: 0.912, etd10: 3.11, confidence_tier: "very high", is_cis_autophosphorylation: true },
    { substrate_accession: "Q9ULW0", substrate_description: "Targeting protein for Xklp2 (TPX2)", site_1idx: "S121", residue: "S", pos_1idx: 121, prob: 0.806, etd10: 2.54, confidence_tier: "high", is_cis_autophosphorylation: false },
  ],
  Q16539: [
    { substrate_accession: "P49137", substrate_description: "MAP kinase-activated protein kinase 2 (MK2)", site_1idx: "T222", residue: "T", pos_1idx: 222, prob: 0.946, etd10: 3.49, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P15336", substrate_description: "Cyclic AMP-dependent transcription factor ATF-2", site_1idx: "T69", residue: "T", pos_1idx: 69, prob: 0.899, etd10: 2.98, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P10636", substrate_description: "Microtubule-associated protein tau (MAPT)", site_1idx: "T231", residue: "T", pos_1idx: 231, prob: 0.671, etd10: 2.38, confidence_tier: "high", is_cis_autophosphorylation: false },
  ],
  P50750: [
    { substrate_accession: "O00267", substrate_description: "Transcription elongation factor SPT5 (SUPT5H)", site_1idx: "T775", residue: "T", pos_1idx: 775, prob: 0.938, etd10: 3.39, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P24928", substrate_description: "RNA polymerase II subunit RPB1 (POLR2A)", site_1idx: "S1621", residue: "S", pos_1idx: 1621, prob: 0.886, etd10: 2.91, confidence_tier: "very high", is_cis_autophosphorylation: false },
    { substrate_accession: "P50750", substrate_description: "Cyclin-dependent kinase 9 (self)", site_1idx: "T186", residue: "T", pos_1idx: 186, prob: 0.842, etd10: 2.67, confidence_tier: "high", is_cis_autophosphorylation: true },
  ],
};

const PROTEIN_SNAPSHOTS: Record<string, { desc: string; sites: KinomeSiteEntry[] }> = {
  P10636: {
    desc: "Microtubule-associated protein tau (MAPT)",
    sites: [
      {
        site_1idx: "S396", residue: "S", pos_1idx: 396, etd10: 3.34, confidence_tier: "very high", p_top1: 0.928, p_top2: 0.712, separation: 0.216, abstention_flag: false, ambiguous_flag: false,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "P49841", kinase_gene: "GSK3B", kinase_family: "GSK", kinase_group: "CMGC", prob: 0.928, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "Q00535", kinase_gene: "CDK5", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.712, is_cis_autophosphorylation: false },
          { rank_1idx: 3, kinase_uniprot: "P49840", kinase_gene: "GSK3A", kinase_family: "GSK", kinase_group: "CMGC", prob: 0.654, is_cis_autophosphorylation: false },
        ],
      },
      {
        site_1idx: "T231", residue: "T", pos_1idx: 231, etd10: 2.38, confidence_tier: "high", p_top1: 0.671, p_top2: 0.642, separation: 0.029, abstention_flag: false, ambiguous_flag: true,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "Q16539", kinase_gene: "MAPK14", kinase_family: "MAPK", kinase_group: "CMGC", prob: 0.671, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "P24941", kinase_gene: "CDK2", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.642, is_cis_autophosphorylation: false },
          { rank_1idx: 3, kinase_uniprot: "P49841", kinase_gene: "GSK3B", kinase_family: "GSK", kinase_group: "CMGC", prob: 0.588, is_cis_autophosphorylation: false },
        ],
      },
      {
        site_1idx: "S202", residue: "S", pos_1idx: 202, etd10: 2.49, confidence_tier: "high", p_top1: 0.785, p_top2: 0.619, separation: 0.166, abstention_flag: false, ambiguous_flag: false,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "P49841", kinase_gene: "GSK3B", kinase_family: "GSK", kinase_group: "CMGC", prob: 0.785, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "Q00535", kinase_gene: "CDK5", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.619, is_cis_autophosphorylation: false },
        ],
      },
    ],
  },
  O00267: {
    desc: "Transcription elongation factor SPT5 (SUPT5H)",
    sites: [
      {
        site_1idx: "T775", residue: "T", pos_1idx: 775, etd10: 3.39, confidence_tier: "very high", p_top1: 0.938, p_top2: 0.412, separation: 0.526, abstention_flag: false, ambiguous_flag: false,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "P50750", kinase_gene: "CDK9", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.938, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "Q9NYV4", kinase_gene: "CDK12", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.412, is_cis_autophosphorylation: false },
          { rank_1idx: 3, kinase_uniprot: "P24941", kinase_gene: "CDK2", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.289, is_cis_autophosphorylation: false },
        ],
      },
    ],
  },
  P06400: {
    desc: "Retinoblastoma-associated protein (RB1)",
    sites: [
      {
        site_1idx: "S807", residue: "S", pos_1idx: 807, etd10: 3.42, confidence_tier: "very high", p_top1: 0.9412, p_top2: 0.873, separation: 0.0682, abstention_flag: false, ambiguous_flag: true,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "P24941", kinase_gene: "CDK2", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.9412, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "P11802", kinase_gene: "CDK4", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.873, is_cis_autophosphorylation: false },
          { rank_1idx: 3, kinase_uniprot: "Q00534", kinase_gene: "CDK6", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.805, is_cis_autophosphorylation: false },
        ],
      },
      {
        site_1idx: "T821", residue: "T", pos_1idx: 821, etd10: 3.18, confidence_tier: "very high", p_top1: 0.9185, p_top2: 0.764, separation: 0.1545, abstention_flag: false, ambiguous_flag: false,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "P24941", kinase_gene: "CDK2", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.9185, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "P06493", kinase_gene: "CDK1", kinase_family: "CDK", kinase_group: "CMGC", prob: 0.764, is_cis_autophosphorylation: false },
        ],
      },
    ],
  },
  P04637: {
    desc: "Cellular tumor antigen p53 (TP53)",
    sites: [
      {
        site_1idx: "S15", residue: "S", pos_1idx: 15, etd10: 3.29, confidence_tier: "very high", p_top1: 0.914, p_top2: 0.832, separation: 0.082, abstention_flag: false, ambiguous_flag: true,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "Q13315", kinase_gene: "ATM", kinase_family: "PIKK", kinase_group: "Atypical", prob: 0.914, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "Q13535", kinase_gene: "ATR", kinase_family: "PIKK", kinase_group: "Atypical", prob: 0.832, is_cis_autophosphorylation: false },
          { rank_1idx: 3, kinase_uniprot: "P78527", kinase_gene: "PRKDC", kinase_family: "PIKK", kinase_group: "Atypical", prob: 0.695, is_cis_autophosphorylation: false },
        ],
      },
      {
        site_1idx: "S20", residue: "S", pos_1idx: 20, etd10: 2.91, confidence_tier: "very high", p_top1: 0.892, p_top2: 0.728, separation: 0.164, abstention_flag: false, ambiguous_flag: false,
        top_kinases: [
          { rank_1idx: 1, kinase_uniprot: "O96017", kinase_gene: "CHEK2", kinase_family: "RAD53", kinase_group: "CAMK", prob: 0.892, is_cis_autophosphorylation: false },
          { rank_1idx: 2, kinase_uniprot: "O14757", kinase_gene: "CHEK1", kinase_family: "CAMK1", kinase_group: "CAMK", prob: 0.728, is_cis_autophosphorylation: false },
        ],
      },
    ],
  },
};

export function listKinomePresetsOffline(): KinomePresetsResponse {
  return {
    kinases: OFFLINE_KINASE_PRESETS,
    substrates: OFFLINE_SUBSTRATE_PRESETS,
    organisms: ORGANISMS,
    confidence_tiers: CONFIDENCE_TIERS,
    license_notice: LICENSE_NOTICE,
    terms_url: TERMS_URL,
  };
}

export function queryKinomeKinaseOffline(payload: KinomeKinaseRequest): KinomeKinaseResponse {
  const raw = (payload.accession || "").trim().toUpperCase();
  const acc = GENE_MAP[raw] || raw;
  const preset = OFFLINE_KINASE_PRESETS.find((k) => k.uniprot_id === acc);
  const rows = KINASE_SNAPSHOTS[acc];
  if (!rows) {
    throw new Error(
      `Standalone demo includes curated offline snapshots for 8 Ser/Thr kinases (${OFFLINE_KINASE_PRESETS.map((k) => k.gene).join(", ")}). Self-host MolLab for live AlphaFold DB queries.`
    );
  }
  const minRank = TIER_RANK[(payload.min_tier || "low").toLowerCase()] ?? 1;
  const minProb = payload.min_prob ?? 0;
  const filtered = rows
    .filter((r) => !(payload.exclude_cis && r.is_cis_autophosphorylation))
    .filter((r) => (TIER_RANK[r.confidence_tier] ?? 0) >= minRank)
    .filter((r) => r.prob >= minProb)
    .sort((a, b) => b.prob - a.prob)
    .slice(0, payload.top_k ?? 30);

  const top = filtered[0];
  return {
    kinase_uniprot: acc,
    kinase_gene: preset?.gene || acc,
    kinase_family: preset?.family || "Unknown",
    kinase_group: preset?.group || "Unknown",
    kinase_description: preset?.name || acc,
    organism: "human",
    min_tier: payload.min_tier || "low",
    exclude_cis: Boolean(payload.exclude_cis),
    data_source: "Curated Offline Snapshot (Standalone Demo)",
    offline_fallback: true,
    cached: false,
    api_total_proteins: rows.length,
    api_fetched_proteins: rows.length,
    api_page_truncated: false,
    total_sites_passing: filtered.length,
    returned_sites_count: filtered.length,
    tier_cutoffs: [1.25, 1.75, 2.25, 2.75],
    docking_pdb_id: preset?.pdb_id || null,
    docking_inhibitor_name: preset?.ref_inhibitor_name || null,
    docking_inhibitor_smiles: preset?.ref_inhibitor_smiles || null,
    substrates: filtered,
    warnings: ["Standalone browser demo — showing curated offline AlphaFold Kinome benchmark snapshot."],
    plain_summary: top
      ? `Inhibiting ${preset?.gene || acc} is predicted to most strongly alter phosphorylation on ${top.substrate_description || top.substrate_accession} at ${top.site_1idx} (${Math.round(top.prob * 100)}%, ${top.confidence_tier} confidence).`
      : `No predicted Ser/Thr sites matched your current filters for ${preset?.gene || acc}.`,
    chemist_summary: top
      ? `${acc} (${preset?.gene || acc} · ${preset?.group}/${preset?.family}): top hit ${top.substrate_accession} ${top.site_1idx} P(k,s)=${top.prob.toFixed(3)}, ETD@10=${top.etd10.toFixed(2)} (${top.confidence_tier}).`
      : `${acc}: 0 hits matched min_tier='${payload.min_tier || "low"}'.`,
    license_notice: LICENSE_NOTICE,
    terms_url: TERMS_URL,
    runtime_ms: 1.2,
  };
}

export function queryKinomeProteinOffline(payload: KinomeProteinRequest): KinomeProteinResponse {
  const raw = (payload.accession || "").trim().toUpperCase();
  const acc = GENE_MAP[raw] || raw;
  const siteRaw = (payload.site || "").trim();
  let targetPos: number | null = null;
  if (siteRaw) {
    const m = /^(?:p)?([A-Za-z]{1,3})?(\d+)$/.exec(siteRaw);
    if (!m) {
      throw new Error(`Invalid site format '${siteRaw}'. Use a 1-indexed S/T site like 'S396' or 'T775'.`);
    }
    const resTok = (m[1] || "").toUpperCase();
    targetPos = Number(m[2]);
    if (resTok === "Y" || resTok === "TYR") {
      throw new Error(
        `Site '${siteRaw}' is a Tyrosine (pTyr / Y) site. AlphaFold Kinome models Ser/Thr (pSer/pThr) phosphorylation only — abstain on pTyr sites.`
      );
    }
    if (resTok && !["S", "SER", "T", "THR"].includes(resTok)) {
      throw new Error(`Unsupported residue '${resTok}'. AlphaFold Kinome covers Serine (S) and Threonine (T) sites only.`);
    }
  }
  const snap = PROTEIN_SNAPSHOTS[acc];
  if (!snap) {
    throw new Error(
      `Standalone demo includes curated offline snapshots for 4 substrates (${OFFLINE_SUBSTRATE_PRESETS.map((s) => s.gene).join(", ")}). Self-host MolLab for live AlphaFold DB queries.`
    );
  }
  const minRank = TIER_RANK[(payload.min_tier || "low").toLowerCase()] ?? 1;
  const sites = snap.sites
    .filter((s) => (targetPos != null ? s.pos_1idx === targetPos : (TIER_RANK[s.confidence_tier] ?? 0) >= minRank))
    .map((s) => ({ ...s, top_kinases: s.top_kinases.slice(0, payload.top_k ?? 10) }));

  if (targetPos != null && sites.length === 0) {
    throw new Error(`1-indexed S/T site '${siteRaw}' not found in offline snapshot for ${acc}. Try clearing the site filter.`);
  }

  const tierCounts: Record<string, number> = { "very high": 0, high: 0, medium: 0, low: 0, "very low": 0 };
  for (const s of sites) tierCounts[s.confidence_tier] = (tierCounts[s.confidence_tier] || 0) + 1;
  const top = sites[0];
  const k1 = top?.top_kinases[0];
  return {
    uniprot_id: acc,
    substrate_description: snap.desc,
    organism: "human",
    queried_site: siteRaw || null,
    min_tier: payload.min_tier || "low",
    data_source: "Curated Offline Snapshot (Standalone Demo)",
    offline_fallback: true,
    cached: false,
    total_matching_sites: sites.length,
    returned_sites_count: sites.length,
    tier_cutoffs: [1.25, 1.75, 2.25, 2.75],
    tier_counts: tierCounts,
    sites,
    warnings: [
      "Standalone browser demo — showing curated offline AlphaFold Kinome benchmark snapshot.",
      ...(top?.ambiguous_flag ? ["Top-2 kinases are closely scored (Δ < 0.10) — experimental validation recommended."] : []),
    ],
    plain_summary:
      top && k1
        ? `For ${snap.desc} at ${top.site_1idx}, the leading predicted Ser/Thr kinase is ${k1.kinase_gene} (${Math.round(k1.prob * 100)}% probability, ${top.confidence_tier} confidence).`
        : `Found ${sites.length} predicted Ser/Thr site(s) on ${snap.desc}.`,
    chemist_summary:
      top && k1
        ? `${acc} ${top.site_1idx}: ETD@10=${top.etd10.toFixed(2)} (${top.confidence_tier}); top1=${k1.kinase_uniprot} (${k1.kinase_gene}) P=${k1.prob.toFixed(3)}${top.separation != null ? `, Δ=${top.separation.toFixed(3)}` : ""}.`
        : `${acc}: ${sites.length} site(s).`,
    license_notice: LICENSE_NOTICE,
    terms_url: TERMS_URL,
    runtime_ms: 1.0,
  };
}
