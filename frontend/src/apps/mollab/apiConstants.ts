import type { DomainProfileId } from "./types";

export const DOMAIN_PROFILES: {
  id: DomainProfileId;
  shortLabel: string;
  label: string;
  defaultObjective: string;
}[] = [
  {
    id: "agro_herbicide",
    shortLabel: "Herbicide",
    label: "Crop · Herbicide",
    defaultObjective:
      "Optimize phloem/xylem plant systemicity and Tice herbicide window while keeping low soil leaching (log Koc >= 1.8) and high mammalian safety",
  },
  {
    id: "agro_fungicide",
    shortLabel: "Fungicide",
    label: "Crop · Fungicide",
    defaultObjective:
      "Optimize Tice fungicide compliance and translaminar/xylem mobility while avoiding mammalian toxicity (AMES/DILI/LD50) and high aquatic BCF",
  },
  {
    id: "agro_insecticide",
    shortLabel: "Insecticide",
    label: "Crop · Insecticide",
    defaultObjective:
      "Optimize Tice insecticide cuticular permeation and potency window while maximizing mammalian safety margin and limiting aquatic bioaccumulation",
  },
  {
    id: "pharma",
    shortLabel: "Pharma",
    label: "Pharma (Human Oral)",
    defaultObjective: "Improve oral bioavailability, reduce hERG & DILI toxicity risk, and maintain balanced QED/SA",
  },
  {
    id: "pharma_cns",
    shortLabel: "Pharma CNS",
    label: "Pharma · CNS / BBB",
    defaultObjective:
      "Maximize Pfizer CNS MPO (>= 4.5) and BBB brain penetration (TPSA <= 75, low P-gp efflux) while clearing hERG/DILI safety",
  },
  {
    id: "pharma_oncology",
    shortLabel: "Oncology",
    label: "Pharma · Oncology / bRo5",
    defaultObjective:
      "Optimize kinase/targeted-oncology potency envelope (bRo5 MW <= 650, TPSA <= 150), oral absorption, and mutant resistance durability while lowering hERG/DILI liability",
  },
];

export const EXAMPLE_AGRO_ACTIVES: {
  name: string;
  smiles: string;
  tag: string;
  domainProfile: DomainProfileId;
}[] = [
  {
    name: "Mesotrione",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    tag: "Herbicide · HPPD",
    domainProfile: "agro_herbicide",
  },
  {
    name: "2,4-D",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    tag: "Herbicide · Phloem Acid",
    domainProfile: "agro_herbicide",
  },
  {
    name: "Azoxystrobin",
    smiles: "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
    tag: "Fungicide · QoI",
    domainProfile: "agro_fungicide",
  },
  {
    name: "Fluxapyroxad",
    smiles: "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1",
    tag: "Fungicide · SDHI",
    domainProfile: "agro_fungicide",
  },
  {
    name: "Chlorantraniliprole",
    smiles: "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl",
    tag: "Insecticide · RyR",
    domainProfile: "agro_insecticide",
  },
];

export const EXAMPLE_DRUGS: { name: string; smiles: string; tag: string }[] = [
  { name: "Caffeine", smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", tag: "CNS / Neutral" },
  { name: "Ibuprofen", smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1", tag: "NSAID / Acid" },
  { name: "Metoprolol", smiles: "COCCc1ccc(OCC(O)CNC(C)C)cc1", tag: "Beta-Blocker / Base" },
  { name: "Atorvastatin", smiles: "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O", tag: "Statin / Acid" },
  { name: "Imatinib", smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1", tag: "Kinase Inhibitor / Base" },
  { name: "Sildenafil", smiles: "CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12", tag: "PDE5 / Basic" },
  { name: "Donepezil", smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2", tag: "CNS AChE / Alzheimer's" },
  { name: "Vorinostat", smiles: "O=C(CCCCCCC(=O)Nc1ccccc1)NO", tag: "HDAC2 / Oncology" },
  { name: "Trimethoprim", smiles: "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC", tag: "Bacterial DHFR / AMR" },
  { name: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O", tag: "Salicylate / Acid" },
];

export const LOCAL_SYNONYMS_BY_NAME: Record<string, string[]> = {
  mesotrione: ["Mesotrione", "Callisto", "ZA1296", "Tenacity"],
  "2,4-d": ["2,4-D", "2,4-Dichlorophenoxyacetic acid", "Weedone", "Hedonal"],
  azoxystrobin: ["Azoxystrobin", "Amistar", "Heritage", "Quadris"],
  fluxapyroxad: ["Fluxapyroxad", "Xemium", "Priaxor active"],
  chlorantraniliprole: ["Chlorantraniliprole", "Rynaxypyr", "Coragen", "Prevathon"],
  glyphosate: ["Glyphosate", "Roundup", "N-(Phosphonomethyl)glycine"],
  caffeine: ["Caffeine", "1,3,7-Trimethylxanthine", "Guaranine"],
  ibuprofen: ["Ibuprofen", "Advil", "Motrin"],
  celecoxib: ["Celecoxib", "Celebrex"],
};
