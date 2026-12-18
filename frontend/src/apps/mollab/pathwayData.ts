import type { DomainProfileId } from "./types";

export type PathwayCategory = "herbicide" | "fungicide" | "insecticide" | "pharma";
export type PharmaTherapeuticArea =
  | "Oncology"
  | "CNS"
  | "Cardiometabolic"
  | "Anti-Infective"
  | "Inflammation"
  | "Immunology"
  | "Safety / ADME";

export interface PathwayMoaEntry {
  id: string;
  moaCode: string;
  category: PathwayCategory;
  therapeuticArea?: PharmaTherapeuticArea;
  fieldRank?: number;
  globalUsageBadge?: string;
  fieldUseNote?: string;
  wideNetSweetSpot?: boolean;
  targetName: string;
  proteinType: "Enzyme" | "Receptor" | "Ion Channel";
  pdbId: string | null;
  organelleOrSite: string;
  speedOfAction: "Fast (hours–2d)" | "Medium (3–7d)" | "Slow (7–21d)";
  symptomBadge: string;
  cascadeSteps: [string, string, string];
  plainSummary: string;
  chemistDetail: string;
  resistanceWatch: string;
  resistanceTone: "rose" | "amber" | "emerald";
  exampleName: string;
  exampleSmiles: string;
  exampleDomain: DomainProfileId;
}

export const PATHWAY_MOA_MAP: PathwayMoaEntry[] = [
  {
    id: "moa_hrac_27_hppd",
    moaCode: "HRAC 27",
    category: "herbicide",
    fieldRank: 6,
    globalUsageBadge: "Corn Bleacher Workhorse",
    fieldUseNote:
      "Core corn & cereal herbicide (mesotrione, tembotrione, isoxaflutole); prized for safener-enabled crop selectivity and rich triketone/pyrazolone SAR.",
    wideNetSweetSpot: true,
    targetName: "HPPD (4-Hydroxyphenylpyruvate Dioxygenase)",
    proteinType: "Enzyme",
    pdbId: "6J63",
    organelleOrSite: "Plant cytoplasm / chloroplast envelope",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "White Bleaching",
    cascadeSteps: [
      "Chelates catalytic Fe(II) in HPPD pocket",
      "Blocks homogentisate → plastoquinone & carotenoid depletion",
      "Unquenched sunlight destroys chlorophyll in new leaves (bleaching)",
    ],
    plainSummary:
      "Cuts off the weed's sunscreen pigments (carotenoids). New shoots emerge bright white and burn up in daylight.",
    chemistDetail:
      "Non-heme Fe(II) dioxygenase blockade halts tyrosine-to-homogentisate flux, starving PDS of plastoquinone cofactor; bidentate β-triketone chelators anchor His226/His308/Glu394.",
    resistanceWatch: "NTSR / CYP Detox",
    resistanceTone: "amber",
    exampleName: "Mesotrione",
    exampleSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_2_als",
    moaCode: "HRAC 2",
    category: "herbicide",
    fieldRank: 2,
    globalUsageBadge: "#1 Resistance Crisis (~170+ spp.)",
    fieldUseNote:
      "Ultra-low-dose cereal, corn & soy workhorse with the highest global resistant-weed count (~170+ species)—a top Wide-Net target for TSR-breaking scaffolds.",
    wideNetSweetSpot: true,
    targetName: "ALS / AHAS (Acetolactate Synthase)",
    proteinType: "Enzyme",
    pdbId: "1YHY",
    organelleOrSite: "Chloroplast stroma (meristems)",
    speedOfAction: "Slow (7–21d)",
    symptomBadge: "Stunted Purple Meristem",
    cascadeSteps: [
      "Plugs ALS cofactor access funnel",
      "Stops synthesis of Val, Leu, and Ile branched-chain amino acids",
      "Mitosis halts rapidly; leaves turn chlorotic/purple over 1–2 weeks",
    ],
    plainSummary:
      "Starves growing tips of three essential protein building blocks so the weed freezes in place and slowly purples and dies.",
    chemistDetail:
      "ThDP/FAD-dependent enzyme inhibition depletes pools of Val/Leu/Ile and halts phloem transport; extreme field TSR burden at Pro197, Trp574Leu, Ala122, and Asp376.",
    resistanceWatch: "High TSR (Pro197 / Trp574)",
    resistanceTone: "rose",
    exampleName: "Chlorimuron-ethyl",
    exampleSmiles: "CCOC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(Cl)cc(OC)n1",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_4_tir1",
    moaCode: "HRAC 4",
    category: "herbicide",
    fieldRank: 3,
    globalUsageBadge: "80-Yr Broadleaf Workhorse",
    fieldUseNote:
      "2,4-D, dicamba & halauxifen remain cornerstone broadleaf herbicides, expanded via Enlist/Xtend trait crops despite drift and volatility scrutiny.",
    targetName: "TIR1 Auxin Receptor Complex",
    proteinType: "Receptor",
    pdbId: "2P1N",
    organelleOrSite: "Plant cell nucleus (ubiquitin-proteasome)",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Twisted Curling (Epinasty)",
    cascadeSteps: [
      "Binds TIR1 pocket to glue Aux/IAA repressors for degradation",
      "Overdrives ethylene, ABA, and uncontrolled gene transcription",
      "Stems twist into corkscrews (epinasty), swell, and collapse",
    ],
    plainSummary:
      "Jams the broadleaf growth hormone switch stuck ON—causing stems and petioles to curl violently and choke themselves out.",
    chemistDetail:
      "Acts as molecular glue between TIR1 F-box leucine-rich repeats and Aux/IAA degron peptides above InsP6 cofactor, inducing ACC synthase / ROS hyper-accumulation.",
    resistanceWatch: "Moderate TSR / Detox",
    resistanceTone: "amber",
    exampleName: "2,4-D",
    exampleSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_14_ppo",
    moaCode: "HRAC 14",
    category: "herbicide",
    fieldRank: 5,
    globalUsageBadge: "Fast Burndown & Residual",
    fieldUseNote:
      "Essential pre-emergent residual & burndown partner in soy/corn; drug-like heterocycles make it a prime Wide-Net scaffold-hopping target against ΔG210 pigweed.",
    wideNetSweetSpot: true,
    targetName: "PPO (Protoporphyrinogen IX Oxidase)",
    proteinType: "Enzyme",
    pdbId: "1SEZ",
    organelleOrSite: "Chloroplast & mitochondrial membranes",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Rapid Sun-Burn Necrosis",
    cascadeSteps: [
      "Blocks FAD-coupled Protogen IX oxidation in heme/chlorophyll path",
      "Protogen leaks to cytoplasm and auto-oxidizes to phototoxic Proto IX",
      "Light triggers singlet oxygen burst → watery lesions & crispy leaf burn",
    ],
    plainSummary:
      "Causes a light-activated chemical short circuit inside leaves that ruptures cell membranes within hours of sunshine.",
    chemistDetail:
      "Cytoplasmic accumulation of protoporphyrin IX photosensitizes triplet oxygen to ¹O₂ causing rapid lipid peroxidation; Palmer amaranth escapes via ΔG210 deletion or R128G.",
    resistanceWatch: "High TSR (ΔG210 / R128)",
    resistanceTone: "rose",
    exampleName: "Flumioxazin",
    exampleSmiles: "C#CCN1C(=O)COc2cc(N3C(=O)C4=C(CCCC4)C3=O)c(F)cc21",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_9_epsps",
    moaCode: "HRAC 9",
    category: "herbicide",
    fieldRank: 1,
    globalUsageBadge: "#1 Global Acreage",
    fieldUseNote:
      "Highest-tonnage herbicide worldwide (Roundup Ready crops & burndown), though 50+ weed species now carry Pro106/TIPS mutations or EPSPS gene amplification.",
    targetName: "EPSP Synthase (Shikimate Pathway)",
    proteinType: "Enzyme",
    pdbId: "1G6S",
    organelleOrSite: "Chloroplast stroma (phloem-translocated sinks)",
    speedOfAction: "Slow (7–21d)",
    symptomBadge: "Slow Yellowing & Systemic Death",
    cascadeSteps: [
      "Competes with PEP in S3P-bound EPSPS closed cleft",
      "Starves Trp, Tyr, and Phe synthesis + drains Calvin-cycle carbon",
      "Growing roots and shoots yellow systemically and collapse over 1–2 weeks",
    ],
    plainSummary:
      "Moves throughout roots and shoots to shut down aromatic amino acids needed for growth and defense, killing the whole plant slowly.",
    chemistDetail:
      "Phosphonate-carboxylate mimics oxocarbenium intermediate in the shikimate pathway; Pro106Ser and TIPS (Thr102Ile + Pro106Ser) double mutations confer high TSR.",
    resistanceWatch: "TSR (Pro106 / TIPS) + Copy Amplification",
    resistanceTone: "rose",
    exampleName: "Glyphosate",
    exampleSmiles: "O=C(O)CNCP(=O)(O)O",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_1_accase",
    moaCode: "HRAC 1",
    category: "herbicide",
    fieldRank: 4,
    globalUsageBadge: "Top Grass-Only Workhorse",
    fieldUseNote:
      "Dominant post-emergent grass control in wheat, soy & canola (FOPs/DIMs/DENs); heavy grass TSR pressure at Ile1781 and Asp2078.",
    targetName: "ACCase CT Domain (Plastidic Lipid Synthesis)",
    proteinType: "Enzyme",
    pdbId: "1UYR",
    organelleOrSite: "Grass chloroplast stroma",
    speedOfAction: "Slow (7–21d)",
    symptomBadge: "Grass Growing-Point Pull-Out",
    cascadeSteps: [
      "Wedges into dimeric ACCase carboxyltransferase cleft",
      "Stops malonyl-CoA formation for de novo fatty acid chains",
      "Meristematic membranes fail; center whorl pulls free & rots",
    ],
    plainSummary:
      "Stops grasses from making cell membrane fats. Broadleaf weeds survive because they carry an insensitive enzyme form.",
    chemistDetail:
      "Selectively inhibits homomeric plastid ACCase in Poaceae; broadleaves express an insensitive prokaryotic heteromeric form. Key grass TSR hotspots: Ile1781Leu and Asp2078Gly.",
    resistanceWatch: "High TSR (Ile1781 / Asp2078) + NTSR",
    resistanceTone: "rose",
    exampleName: "Quizalofop-P-ethyl",
    exampleSmiles: "CCOC(=O)C(C)Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_5_psii",
    moaCode: "HRAC 5",
    category: "herbicide",
    fieldRank: 7,
    globalUsageBadge: "Legacy Corn Residual",
    fieldUseNote:
      "Decades-long corn & sugarcane soil-residual standard (atrazine, metribuzin); restricted or phased out in the EU due to groundwater persistence.",
    targetName: "Photosystem II D1 Protein (QB Site)",
    proteinType: "Enzyme",
    pdbId: null,
    organelleOrSite: "Chloroplast thylakoid membrane",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Leaf-Margin Chlorosis & Burn",
    cascadeSteps: [
      "Displaces plastoquinone QB inside Photosystem II D1 subunit",
      "Blocks photosynthetic electron flow from QA to plastoquinone pool",
      "Excited chlorophyll forms triplet ROS → interveinal yellowing & necrosis",
    ],
    plainSummary:
      "Unplugs the photosynthetic solar panel wire in leaves, backing up light energy until leaf edges yellow and scorch.",
    chemistDetail:
      "H-bonds to Ser264 and Phe265 in psbA D1 QB niche; Ser264Gly target mutation confers ~1000-fold triazine resistance with fitness penalty.",
    resistanceWatch: "TSR (Ser264Gly) & GST Detox",
    resistanceTone: "amber",
    exampleName: "Atrazine",
    exampleSmiles: "CCNc1nc(Cl)nc(NC(C)C)n1",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_hrac_10_gs",
    moaCode: "HRAC 10",
    category: "herbicide",
    fieldRank: 8,
    globalUsageBadge: "Burndown & LibertyLink",
    fieldUseNote:
      "Growing non-selective alternative to glyphosate for resistant weeds; low target-site resistance so far, though high polarity limits phloem movement.",
    targetName: "Glutamine Synthetase (GS)",
    proteinType: "Enzyme",
    pdbId: null,
    organelleOrSite: "Plant cytosol & chloroplast",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Fast Ammonia & ROS Scorch",
    cascadeSteps: [
      "Irreversibly blocks glutamate + NH₄⁺ assimilation in GS pocket",
      "Photorespiration spikes toxic ammonia & inhibits Rubisco/light reactions",
      "Rapid water-soaked wilting and complete foliage burn within 24–72 h",
    ],
    plainSummary:
      "Stops nitrogen recycling so toxic ammonia piles up in sunlit leaves, causing fast contact-style leaf burn.",
    chemistDetail:
      "Phosphinothricin mimics phosphorylated tetrahedral glutamate transition state; limited phloem mobility keeps action mainly contact-burndown.",
    resistanceWatch: "Low TSR Burden",
    resistanceTone: "emerald",
    exampleName: "Glufosinate",
    exampleSmiles: "CP(=O)(O)CCC(N)C(=O)O",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "moa_frac_7_sdhi",
    moaCode: "FRAC 7",
    category: "fungicide",
    fieldRank: 2,
    globalUsageBadge: "Big-3 Fungicide · Broad Spectrum",
    fieldUseNote:
      "Fastest-expanding modern foliar fungicide class (fluxapyroxad, pydiflumetofen); amide/heterocycle chemotypes screen strongly in Wide-Net for SdhB/C breakers.",
    wideNetSweetSpot: true,
    targetName: "SDHI / Complex II (Succinate Dehydrogenase)",
    proteinType: "Enzyme",
    pdbId: "2FBW",
    organelleOrSite: "Fungal inner mitochondrial membrane",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Spore Germination Arrest",
    cascadeSteps: [
      "Plugs ubiquinone Q-site formed by SdhB/C/D subunits",
      "Halts succinate oxidation & TCA electron entry into respiration",
      "ATP drops rapidly, stopping spore germination and host penetration",
    ],
    plainSummary:
      "Chokes off the fungus's power plant at Complex II so spores run out of energy before infecting the leaf.",
    chemistDetail:
      "Carboxamide H-bonds Trp/Tyr/His triad spanning SdhB–C–D interface; mutations like SdhB-H272Y/R or SdhC-G79R shift pocket electrostatics.",
    resistanceWatch: "Medium–High TSR (SdhB/C)",
    resistanceTone: "amber",
    exampleName: "Fluxapyroxad",
    exampleSmiles: "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1",
    exampleDomain: "agro_fungicide",
  },
  {
    id: "moa_frac_11_qoi",
    moaCode: "FRAC 11",
    category: "fungicide",
    fieldRank: 3,
    globalUsageBadge: "Big-3 Fungicide · Preventive",
    fieldUseNote:
      "Massive global preventive footprint (azoxystrobin, pyraclostrobin), though single-step G143A mutations have wiped out efficacy in many crop pathogens.",
    targetName: "Cytochrome bc1 Complex (Qo Site)",
    proteinType: "Enzyme",
    pdbId: "1SQB",
    organelleOrSite: "Fungal mitochondrial bc1 complex",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "ATP Collapse · Hyphal Halt",
    cascadeSteps: [
      "Binds outer quinol-oxidation (Qo) pocket of Cytochrome b",
      "Blocks electron transfer to Rieske Fe–S center and Cytochrome c1",
      "Cellular ATP collapses, halting spore germ-tube elongation",
    ],
    plainSummary:
      "Shuts down Complex III in fungal mitochondria—stopping energy-hungry spores dead on the leaf surface.",
    chemistDetail:
      "Methoxyacrylate warhead anchors backbone Glu272 NH while aromatic tail packs behind Gly143; single point mutation G143A abolishes strobilurin binding.",
    resistanceWatch: "Very High TSR (G143A)",
    resistanceTone: "rose",
    exampleName: "Azoxystrobin",
    exampleSmiles: "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
    exampleDomain: "agro_fungicide",
  },
  {
    id: "moa_frac_3_cyp51",
    moaCode: "FRAC 3",
    category: "fungicide",
    fieldRank: 1,
    globalUsageBadge: "Big-3 Fungicide · Curative",
    fieldUseNote:
      "Global backbone of cereal, soy & orchard disease control (prothioconazole, tebuconazole); faces gradual Cyp51 shift and EU endocrine/TFA scrutiny.",
    wideNetSweetSpot: true,
    targetName: "CYP51 Sterol 14α-Demethylase",
    proteinType: "Enzyme",
    pdbId: "4WMZ",
    organelleOrSite: "Fungal endoplasmic reticulum",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Leaky Fungal Membranes",
    cascadeSteps: [
      "Triazole N4 coordinates catalytic heme iron in fungal CYP51",
      "Blocks ergosterol biosynthesis and builds up methylated sterols",
      "Fungal cell membranes turn defective, arresting hyphal growth inside leaf",
    ],
    plainSummary:
      "Prevents fungi from building ergosterol (their membrane structural brick), causing growing hyphae to leak and stall.",
    chemistDetail:
      "Type-II heme Fe coordination plus hydrophobic substrate tunnel contacts; shifting resistance via Cyp51 alterations (Y137F, I381V, S524T) and promoter inserts.",
    resistanceWatch: "Gradual Polygenic Shift (Cyp51)",
    resistanceTone: "amber",
    exampleName: "Tebuconazole",
    exampleSmiles: "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1",
    exampleDomain: "agro_fungicide",
  },
  {
    id: "moa_irac_4a_nachr",
    moaCode: "IRAC 4A",
    category: "insecticide",
    fieldRank: 1,
    globalUsageBadge: "#1 Seed-Treatment Class",
    fieldUseNote:
      "Dominant systemic sucking-pest & seed-treatment class worldwide (imidacloprid, thiamethoxam), heavily restricted in the EU over pollinator/bee toxicity.",
    targetName: "Nicotinic Acetylcholine Receptor (nAChR)",
    proteinType: "Ion Channel",
    pdbId: "3C79",
    organelleOrSite: "Insect CNS cholinergic synapse",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Hyper-Excitation → Paralysis",
    cascadeSteps: [
      "Mimics acetylcholine at post-synaptic nAChR agonist pocket",
      "Locks Na⁺/Ca²⁺ ion channels open without AChE breakdown",
      "Insects suffer tremors, drop off foliage, and die of paralysis",
    ],
    plainSummary:
      "Holds the insect's nerve signal receiver stuck in the ON position until chewing stops and paralysis sets in.",
    chemistDetail:
      "Electronegative nitroguanidine/cyanoamidine tip engages Loop D positive subsite (Arg55/Trp53 surrogate in AChBP); selectivity comes from insect-specific Loop D basic residues vs. vertebrates.",
    resistanceWatch: "CYP6G1 Detox + R81T TSR",
    resistanceTone: "amber",
    exampleName: "Imidacloprid",
    exampleSmiles: "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1",
    exampleDomain: "agro_insecticide",
  },
  {
    id: "moa_irac_1_ache",
    moaCode: "IRAC 1A/1B",
    category: "insecticide",
    fieldRank: 4,
    globalUsageBadge: "Legacy Broad-Spectrum",
    fieldUseNote:
      "Historically massive insecticide workhorses (chlorpyrifos, carbaryl, methomyl), steadily phased down worldwide due to vertebrate neurotoxicity and worker-safety margins.",
    targetName: "Insect Acetylcholinesterase (AChE)",
    proteinType: "Enzyme",
    pdbId: "1QON",
    organelleOrSite: "Insect synaptic cleft",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Uncontrolled Nerve Firing",
    cascadeSteps: [
      "Carbamoylates or phosphorylates catalytic Ser200 in AChE gorge",
      "Native acetylcholine cannot be cleared from the nerve synapse",
      "Continuous nerve firing causes rapid knockdown and convulsions",
    ],
    plainSummary:
      "Disables the nerve 'off switch' cleaner enzyme, overloading insect muscles and nerves with nonstop signals.",
    chemistDetail:
      "Covalent serine esterase inhibition in deep aromatic gorge adjacent to Trp84 choline subsite; high mammalian ChE conservation requires tight bystander/worker margin checks.",
    resistanceWatch: "G119S / F290V + Esterase",
    resistanceTone: "rose",
    exampleName: "Carbaryl",
    exampleSmiles: "CNC(=O)Oc1cccc2ccccc12",
    exampleDomain: "agro_insecticide",
  },
  {
    id: "moa_irac_28_ryr",
    moaCode: "IRAC 28",
    category: "insecticide",
    fieldRank: 2,
    globalUsageBadge: "Fastest-Growing Modern Class",
    fieldUseNote:
      "Gold-standard caterpillar (lepidopteran) control with wide vertebrate safety margins; high-level TSR emerging in diamondback moth.",
    targetName: "Ryanodine Receptor (RyR Calcium Channel)",
    proteinType: "Ion Channel",
    pdbId: null,
    organelleOrSite: "Insect muscle sarcoplasmic reticulum",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Feeding Stop · Muscle Lock",
    cascadeSteps: [
      "Binds insect-selective RyR transmembrane activator pocket",
      "Forces uncontrolled Ca²⁺ release from intracellular stores",
      "Rapid feeding cessation (~minutes–hours) followed by muscle contraction death",
    ],
    plainSummary:
      "Drains internal calcium stores in insect muscles so caterpillars stop chewing plants almost immediately and freeze.",
    chemistDetail:
      "Diamide scaffold offers huge insect-vs-mammal selectivity window (>300x); high-frequency diamondback moth resistance clusters at RyR transmembrane G4946E / I4790M.",
    resistanceWatch: "High TSR (G4946E / I4790M)",
    resistanceTone: "rose",
    exampleName: "Chlorantraniliprole",
    exampleSmiles: "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl",
    exampleDomain: "agro_insecticide",
  },
  {
    id: "moa_irac_3a_vgsc",
    moaCode: "IRAC 3A",
    category: "insecticide",
    fieldRank: 3,
    globalUsageBadge: "Broad-Spectrum Contact Staple",
    fieldUseNote:
      "Low-cost, broad-spectrum foliar staple (lambda-cyhalothrin, bifenthrin, permethrin) sprayed on vast global acreage despite widespread kdr resistance and aquatic toxicity watches.",
    targetName: "Voltage-Gated Sodium Channel (VGSC)",
    proteinType: "Ion Channel",
    pdbId: null,
    organelleOrSite: "Insect axonal nerve membrane",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Instant Knockdown & Tremors",
    cascadeSteps: [
      "Binds open/inactivated VGSC transmembrane lipid-facing pocket",
      "Holds Na⁺ channels open, delaying inactivation and triggering repetitive firing",
      "Rapid hyperactivity, knockdown ('kdr'), paralysis, and death within minutes–hours",
    ],
    plainSummary:
      "Jams the insect's nerve-impulse gate open so signals fire nonstop, knocking pests off foliage almost on contact.",
    chemistDetail:
      "Lipophilic cyclopropanecarboxylate/cyano-phenoxybenzyl esters stabilize open Nav states (high logP > 5); widespread field knockdown resistance maps to kdr (L1014F) and super-kdr (M918T). High aquatic/fish toxicity demands strict buffer stewardship.",
    resistanceWatch: "High TSR (kdr L1014F)",
    resistanceTone: "rose",
    exampleName: "Permethrin",
    exampleSmiles: "CC1(C)C(C=C(Cl)Cl)C1C(=O)OCc1cccc(Oc2ccccc2)c1",
    exampleDomain: "agro_insecticide",
  },
  {
    id: "moa_pharma_cox2",
    moaCode: "Pharma · COX-2",
    category: "pharma",
    therapeuticArea: "Inflammation",
    fieldRank: 5,
    globalUsageBadge: "NSAID Side-Pocket Benchmark",
    targetName: "COX-2 (Cyclooxygenase-2)",
    proteinType: "Enzyme",
    pdbId: "3LN1",
    organelleOrSite: "Human inflamed tissue ER membrane",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Inflammation & Pain Relief",
    cascadeSteps: [
      "Sulfonamide/sulfone plugs COX-2 side pocket near Val523",
      "Blocks arachidonic acid conversion into PGG2/PGH2 prostaglandins",
      "Lowers fever, joint swelling, and inflammatory pain signaling",
    ],
    plainSummary:
      "Blocks the inducible pain enzyme at inflamed joints while sparing much of COX-1 stomach protection.",
    chemistDetail:
      "COX-2 Ile523→Val523 substitution opens an accessible hydrophilic side pocket accommodating bulky SO₂NH₂ groups that sterically clash in constitutive COX-1.",
    resistanceWatch: "Val523Ile Switch / CV Off-Target",
    resistanceTone: "emerald",
    exampleName: "Celecoxib",
    exampleSmiles: "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_egfr",
    moaCode: "Pharma · EGFR",
    category: "pharma",
    therapeuticArea: "Oncology",
    fieldRank: 2,
    globalUsageBadge: "Kinase Gatekeeper Classic",
    targetName: "EGFR Tyrosine Kinase",
    proteinType: "Enzyme",
    pdbId: "1M17",
    organelleOrSite: "Human epithelial tumor cell membrane",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Tumor Growth Signal Halt",
    cascadeSteps: [
      "Quinazoline H-bonds kinase hinge Met769 in ATP cleft",
      "Stops EGFR autophosphorylation → shuts down MAPK & PI3K/AKT survival loops",
      "Halts tumor proliferation and induces apoptosis in EGFR-driven lesions",
    ],
    plainSummary:
      "Outcompetes cellular fuel (ATP) inside a hyperactive cancer growth switch so downstream division signals shut down.",
    chemistDetail:
      "ATP-competitive Type-I hinge binder anchoring Met793 (Met769 in 1M17); clinical resistance typically arises via gatekeeper Thr790Met or covalent Cys797Ser.",
    resistanceWatch: "Clinical T790M / C797S",
    resistanceTone: "amber",
    exampleName: "Erlotinib",
    exampleSmiles: "COCCOc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OCCOC",
    exampleDomain: "pharma_oncology",
  },
  {
    id: "moa_pharma_abl1",
    moaCode: "Pharma · ABL1",
    category: "pharma",
    therapeuticArea: "Oncology",
    fieldRank: 1,
    globalUsageBadge: "Type-II DFG-Out Paradigm",
    targetName: "BCR-ABL1 Tyrosine Kinase",
    proteinType: "Enzyme",
    pdbId: "1IEP",
    organelleOrSite: "Leukemic hematopoietic cytoplasm",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Oncogenic Kinase Arrest",
    cascadeSteps: [
      "Locks inactive DFG-out allosteric back pocket & Thr315 hinge",
      "Arrests constitutive BCR-ABL1 tyrosine signaling",
      "Deprives CML leukemia cells of survival signaling → selective apoptosis",
    ],
    plainSummary:
      "Traps a mutated blood-cancer fusion enzyme in its switched-off shape rather than just plugging the ATP slot.",
    chemistDetail:
      "Type-II DFG-out inhibitor engaging Asp381/Glu286 salt-bridge pocket and Thr315 H-bond; clinical gatekeeper Thr315Ile creates steric block against imatinib.",
    resistanceWatch: "Gatekeeper T315I",
    resistanceTone: "rose",
    exampleName: "Imatinib",
    exampleSmiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    exampleDomain: "pharma_oncology",
  },
  {
    id: "moa_pharma_hdac2",
    moaCode: "Pharma · HDAC2",
    category: "pharma",
    therapeuticArea: "Oncology",
    targetName: "HDAC2 (Histone Deacetylase 2)",
    proteinType: "Enzyme",
    pdbId: "4LXZ",
    organelleOrSite: "Human cell nucleus (chromatin)",
    speedOfAction: "Slow (7–21d)",
    symptomBadge: "Chromatin Re-Expression",
    cascadeSteps: [
      "Hydroxamate ZBG chelates catalytic Zn²⁺ in 11 Å tubular channel",
      "Blocks removal of acetyl tags on histone lysine tails",
      "Opens compacted chromatin to reactivate tumor-suppressor genes",
    ],
    plainSummary:
      "Uses a metal-claw warhead to block chromosome-silencing enzymes so dormant tumor-suppressor genes wake back up.",
    chemistDetail:
      "Cap–Linker–ZBG metalloenzyme pharmacophore; bidentate hydroxamate chelates catalytic Zn²⁺ coordinated by His145/Tyr308 (compare plant HPPD Fe²⁺ chelation).",
    resistanceWatch: "Channel / CYP145 Shift",
    resistanceTone: "amber",
    exampleName: "Vorinostat",
    exampleSmiles: "O=C(CCCCCCC(=O)Nc1ccccc1)NO",
    exampleDomain: "pharma_oncology",
  },
  {
    id: "moa_pharma_parp1",
    moaCode: "Pharma · PARP1",
    category: "pharma",
    therapeuticArea: "Oncology",
    targetName: "PARP1 Catalytic Domain",
    proteinType: "Enzyme",
    pdbId: "4UND",
    organelleOrSite: "Human cell nucleus (DNA repair foci)",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Synthetic Lethality",
    cascadeSteps: [
      "Mimics nicotinamide in PARP1 NAD⁺ pocket (Gly863 / Tyr907)",
      "Traps PARP1–DNA complexes and stalls single-strand break repair",
      "Triggers lethal DNA collapse selectively in BRCA-deficient tumor cells",
    ],
    plainSummary:
      "Jams a backup DNA-repair crew on broken DNA strands, selectively killing cancer cells already missing BRCA repair.",
    chemistDetail:
      "NAD⁺-competitive benzamide/phthalazinone warhead π-stacking Tyr907 and H-bonding Gly863 backbone; promotes allosteric PARP trapping.",
    resistanceWatch: "Tyr907 / BRCA Reversion",
    resistanceTone: "amber",
    exampleName: "Olaparib",
    exampleSmiles: "O=C(c1cc(Cc2n[nH]c(=O)c3ccccc23)ccc1F)N1CCN(C(=O)C2CC2)CC1",
    exampleDomain: "pharma_oncology",
  },
  {
    id: "moa_pharma_jak2",
    moaCode: "Pharma · JAK2",
    category: "pharma",
    therapeuticArea: "Immunology",
    targetName: "JAK2 / STAT Cytokine Kinase",
    proteinType: "Enzyme",
    pdbId: null,
    organelleOrSite: "Immune & bone-marrow cytosol",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Cytokine Storm Dampening",
    cascadeSteps: [
      "Pyrrolopyrimidine hinge binder blocks JAK2 ATP site",
      "Stops STAT3/5 phosphorylation and nuclear translocation",
      "Calms autoimmune inflammation & myeloproliferative signaling",
    ],
    plainSummary:
      "Mutes overactive immune-messenger switches inside white blood cells to calm autoimmune flare-ups.",
    chemistDetail:
      "ATP-competitive JAK family kinase inhibitor; selectivity over JAK1/JAK3 and TYK2 + lipophilic/cytopenia margins drive clinical therapeutic index.",
    resistanceWatch: "Isoform Selectivity / V617F",
    resistanceTone: "amber",
    exampleName: "Ruxolitinib",
    exampleSmiles: "N#CC[C@H](C1CCCC1)n1cc(-c2ncnc3[nH]ccc23)cn1",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_hache",
    moaCode: "Pharma · hAChE",
    category: "pharma",
    therapeuticArea: "CNS",
    fieldRank: 3,
    globalUsageBadge: "Alzheimer's BBB Benchmark",
    targetName: "Human Acetylcholinesterase (hAChE)",
    proteinType: "Enzyme",
    pdbId: "4EY7",
    organelleOrSite: "Human CNS cholinergic synapse",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Synaptic ACh Boost",
    cascadeSteps: [
      "Indanone + protonated piperidine span CAS & PAS aromatic gorge",
      "Reversibly slows synaptic acetylcholine breakdown",
      "Elevates cortical ACh signaling to support memory & cognition",
    ],
    plainSummary:
      "Gently slows the cleanup enzyme that clears memory-messenger acetylcholine between brain neurons.",
    chemistDetail:
      "Dual-site reversible gorge binder stacking Trp286 (PAS) & Trp86 (CAS); high CNS MPO (≥4.5) and low hERG separate safe CNS therapeutics from neurotoxic OP insecticides.",
    resistanceWatch: "BBB / hERG & Cholinergic Side Effects",
    resistanceTone: "emerald",
    exampleName: "Donepezil",
    exampleSmiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
    exampleDomain: "pharma_cns",
  },
  {
    id: "moa_pharma_maob",
    moaCode: "Pharma · MAO-B",
    category: "pharma",
    therapeuticArea: "CNS",
    targetName: "Monoamine Oxidase B (MAO-B)",
    proteinType: "Enzyme",
    pdbId: "2V5Z",
    organelleOrSite: "Brain astrocyte outer mitochondrial membrane",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "Dopamine Preservation",
    cascadeSteps: [
      "Fills bipartite hydrophobic pocket gated by Ile199/Tyr326",
      "Inhibits FAD-linked oxidative deamination of dopamine",
      "Prolongs striatal dopamine lifetime without MAO-A 'cheese effect'",
    ],
    plainSummary:
      "Protects brain dopamine from breakdown while sparing gut MAO-A so blood-pressure spikes are avoided.",
    chemistDetail:
      "Isoform-selective MAO-B vs MAO-A binding governed by Ile199 gatekeeper rotation opening the bipartite entrance cavity in human brain mitochondria.",
    resistanceWatch: "MAO-A Isoform Selectivity",
    resistanceTone: "emerald",
    exampleName: "Safinamide",
    exampleSmiles: "C[C@@H](NCc1ccc(OCc2cccc(F)c2)cc1)C(=O)N",
    exampleDomain: "pharma_cns",
  },
  {
    id: "moa_pharma_b2ar",
    moaCode: "Pharma · β2-AR",
    category: "pharma",
    therapeuticArea: "CNS",
    targetName: "β2-Adrenergic Receptor (GPCR)",
    proteinType: "Receptor",
    pdbId: "2RH1",
    organelleOrSite: "Airway smooth muscle & cardiac membrane",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Autonomic GPCR Modulation",
    cascadeSteps: [
      "Basic β-hydroxyamine forms salt bridge with TM3 Asp113",
      "Aromatic tail engages Ser203/Ser207/Phe290 switch",
      "Agonists dilate bronchioles (cAMP ↑); blockers calm heart rate",
    ],
    plainSummary:
      "Classic fight-or-flight surface receptor where tiny tail tweaks flip a molecule from airway-opener to heart-calmer.",
    chemistDetail:
      "Canonical Class-A aminergic GPCR orthosteric motif: ethanolamine + Asp113/Asn312 polar clamp + Ser203/Ser207 H-bond toggling agonist vs inverse-agonist efficacy.",
    resistanceWatch: "β1 vs β2 Cardiac Selectivity",
    resistanceTone: "amber",
    exampleName: "Metoprolol",
    exampleSmiles: "COCCc1ccc(OCC(O)CNC(C)C)cc1",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_hmgcr",
    moaCode: "Pharma · HMGCR",
    category: "pharma",
    therapeuticArea: "Cardiometabolic",
    fieldRank: 4,
    globalUsageBadge: "Cardiovascular Statin Standard",
    targetName: "HMG-CoA Reductase",
    proteinType: "Enzyme",
    pdbId: "1HWK",
    organelleOrSite: "Hepatocyte ER membrane",
    speedOfAction: "Medium (3–7d)",
    symptomBadge: "LDL Cholesterol Reduction",
    cascadeSteps: [
      "β,δ-Dihydroxy carboxylate mimics mevalonate transition state",
      "Halts rate-limiting hepatic cholesterol synthesis step",
      "Upregulates liver LDL receptors to clear blood LDL-C",
    ],
    plainSummary:
      "Blocks the liver's cholesterol assembly line at step one so liver cells pull bad LDL cholesterol out of the bloodstream.",
    chemistDetail:
      "Mevalonate-mimic pharmacophore engaging Glu559/Asp767/Lys691/Arg590 oxyanion triad; hydrophobic aryl-pyrrole scaffold occupies induced sub-pocket.",
    resistanceWatch: "OATP1B1 Myopathy Clearance",
    resistanceTone: "emerald",
    exampleName: "Atorvastatin",
    exampleSmiles: "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_dpp4",
    moaCode: "Pharma · DPP-4",
    category: "pharma",
    therapeuticArea: "Cardiometabolic",
    targetName: "DPP-4 (Dipeptidyl Peptidase IV)",
    proteinType: "Enzyme",
    pdbId: "1X70",
    organelleOrSite: "Vascular endothelium & blood",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "GLP-1 Incretin Sparing",
    cascadeSteps: [
      "β-Aminoamide salt-bridges twin glutamates Glu205/Glu206",
      "Prevents proteolytic clipping of native GLP-1 & GIP hormones",
      "Augments glucose-dependent insulin release without hypoglycemia",
    ],
    plainSummary:
      "Shields natural mealtime gut hormones (GLP-1) from rapid breakdown so blood sugar stays balanced after eating.",
    chemistDetail:
      "High-selectivity peptidase inhibitor binding Glu205/Glu206 S2 pocket + trifluorophenyl filling S1 hydrophobic pocket; >2,500x selective over DPP-8/9.",
    resistanceWatch: "DPP-8/9 Immune Off-Target",
    resistanceTone: "emerald",
    exampleName: "Sitagliptin",
    exampleSmiles: "N[C@@H](CC(=O)N1CCn2c(nnc2C(F)(F)F)C1)Cc1cc(F)c(F)cc1F",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_pde5a",
    moaCode: "Pharma · PDE5A",
    category: "pharma",
    therapeuticArea: "Cardiometabolic",
    targetName: "PDE5A (Phosphodiesterase-5)",
    proteinType: "Enzyme",
    pdbId: "1UDT",
    organelleOrSite: "Vascular smooth muscle cytosol",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "cGMP Vasodilation",
    cascadeSteps: [
      "Pyrazolopyrimidinone mimics cGMP guanine at Gln817 bidentate clamp",
      "Prevents cGMP hydrolysis downstream of nitric oxide",
      "Sustains vascular smooth-muscle relaxation & pulmonary pressure drop",
    ],
    plainSummary:
      "Mimics cellular cGMP fuel inside blood-vessel muscle cells so nitric-oxide relaxation signals last longer.",
    chemistDetail:
      "Bidentate H-bond to conserved Gln817 + hydrophobic clamp (Phe786/Phe820); selectivity over retinal PDE6 & PDE11 governs visual/myalgia side effects.",
    resistanceWatch: "PDE6 / PDE11 Off-Target",
    resistanceTone: "emerald",
    exampleName: "Sildenafil",
    exampleSmiles: "CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_thrombin",
    moaCode: "Pharma · Thrombin",
    category: "pharma",
    therapeuticArea: "Cardiometabolic",
    targetName: "Human α-Thrombin (Factor IIa)",
    proteinType: "Enzyme",
    pdbId: "1DWC",
    organelleOrSite: "Blood plasma coagulation cascade",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Clot Cascade Blockade",
    cascadeSteps: [
      "Basic P1 warhead anchors deep Asp189 acidic S1 pocket",
      "Fills S2/S4 aryl hydrophobic clamp (Trp60D loop)",
      "Halts fibrinogen → fibrin cleavage and thrombus propagation",
    ],
    plainSummary:
      "Plugs the blood-clotting master scissors right in its negatively charged pocket to prevent dangerous clots.",
    chemistDetail:
      "Trypsin-like serine protease inhibitor balancing S1 Asp189 recognition with oral permeability (often via double-prodrug masking as in Dabigatran).",
    resistanceWatch: "Bleeding Index / Prodrugs",
    resistanceTone: "amber",
    exampleName: "Dabigatran",
    exampleSmiles: "CN(CCC(=O)O)C(=O)c1ccc(CNc2nc(C(=N)N)ccc2C)cc1",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_dhfr",
    moaCode: "Pharma · DHFR",
    category: "pharma",
    therapeuticArea: "Anti-Infective",
    targetName: "Bacterial DHFR (Dihydrofolate Reductase)",
    proteinType: "Enzyme",
    pdbId: "2W9H",
    organelleOrSite: "Bacterial cytoplasm (folate synthesis)",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Bacterial DNA Starvation",
    cascadeSteps: [
      "2,4-Diaminopyrimidine anchors Asp27 & NADPH cofactor site",
      "Depletes tetrahydrofolate needed for thymidine & purine synthesis",
      "Selective (>10,000x) bacterial death over human host DHFR",
    ],
    plainSummary:
      "Starves bacteria of folate building blocks required to copy DNA while barely touching the human version of the enzyme.",
    chemistDetail:
      "Diaminopyrimidine selectively binds S. aureus DHFR (>10,000x vs human DHFR); MRSA Phe98Tyr substitution drives clinical trimethoprim escape.",
    resistanceWatch: "MRSA Phe98Tyr AMR",
    resistanceTone: "rose",
    exampleName: "Trimethoprim",
    exampleSmiles: "COc1cc(Cc2cnc(N)nc2N)cc(OC)c1OC",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_hivpr",
    moaCode: "Pharma · HIV-PR",
    category: "pharma",
    therapeuticArea: "Anti-Infective",
    targetName: "HIV-1 Aspartyl Protease",
    proteinType: "Enzyme",
    pdbId: "1HSG",
    organelleOrSite: "Maturing retroviral virion",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Viral Maturation Arrest",
    cascadeSteps: [
      "Hydroxyethylamine alcohol mimics tetrahedral peptide cleavage state",
      "Clamps between catalytic Asp25/Asp25' homodimer dyad",
      "Prevents Gag-Pol polyprotein cleavage → non-infectious virions",
    ],
    plainSummary:
      "Locks the HIV virus's molecular scissors shut so newly budded virus particles stay immature and harmless.",
    chemistDetail:
      "C2-symmetric aspartyl protease transition-state isostere; primary clinical resistance arises via Val82Ala & Ile84Val in the S1/S1' flaps.",
    resistanceWatch: "Val82Ala / Ile84Val Escape",
    resistanceTone: "rose",
    exampleName: "Indinavir",
    exampleSmiles: "CC(C)(C)NC(=O)[C@@H]1CN(Cc2cccnc2)CCN1C[C@@H](O)C[C@@H](Cc1ccccc1)C(=O)N[C@@H]1c2ccccc2C[C@H]1O",
    exampleDomain: "pharma_oncology",
  },
  {
    id: "moa_pharma_mpro",
    moaCode: "Pharma · Mpro",
    category: "pharma",
    therapeuticArea: "Anti-Infective",
    targetName: "SARS-CoV-2 Main Protease (Mpro)",
    proteinType: "Enzyme",
    pdbId: "6LU7",
    organelleOrSite: "Host cytoplasm viral replication factory",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Viral Polyprotein Halt",
    cascadeSteps: [
      "Nitrile / P1 lactam anchors His163 & Glu166 in S1 pocket",
      "Engages catalytic Cys145–His41 dyad reversibly or covalently",
      "Halts coronavirus polyprotein processing & RNA replication",
    ],
    plainSummary:
      "Stops coronavirus from cutting its long viral protein ribbon into working replication parts inside infected cells.",
    chemistDetail:
      "Peptidomimetic Cys145 cysteine-protease inhibitor leveraging γ-lactam P1 Gln mimic; CYP3A4 boost / Mpro vs Cathepsin-L selectivity governs oral dosing.",
    resistanceWatch: "E166V Resistance / CYP3A4 DDI",
    resistanceTone: "amber",
    exampleName: "Nirmatrelvir",
    exampleSmiles: "CC1(C)[C@@H]2[C@H]1[C@H](N2C(=O)[C@H](C(C)(C)C)NC(=O)C(F)(F)F)C(=O)N[C@@H](C[C@@H]1CCNC1=O)C#N",
    exampleDomain: "pharma",
  },
  {
    id: "moa_pharma_safety_gate",
    moaCode: "Off-Target · hERG/CYP",
    category: "pharma",
    therapeuticArea: "Safety / ADME",
    fieldRank: 6,
    globalUsageBadge: "Cardiac & DDI Safety Gate",
    targetName: "hERG K+ Channel (5VA2) & CYP3A4 (1TQN)",
    proteinType: "Ion Channel",
    pdbId: "5VA2",
    organelleOrSite: "Cardiomyocyte membrane / Hepatocyte ER",
    speedOfAction: "Fast (hours–2d)",
    symptomBadge: "Anti-Target Margin Check",
    cascadeSteps: [
      "Lipophilic basic amines risk stacking hERG Tyr652/Phe656 inner pore",
      "Heme-coordinating heterocycles inhibit CYP3A4 drug clearance",
      "Counter-screening widens QT-arrhythmia & DDI clinical safety margins",
    ],
    plainSummary:
      "Two must-avoid clinical off-targets: blocking the heart's hERG channel risks arrhythmias, while blocking liver CYP3A4 causes dangerous drug interactions.",
    chemistDetail:
      "Reduce hERG by lowering basic pKa (<8.0), cLogP (<3.0), or adding polar dipoles; avoid exposed sp2 pyridine/azole Fe-heme ligation in CYP3A4.",
    resistanceWatch: "QT Prolongation / CYP DDI Risk",
    resistanceTone: "rose",
    exampleName: "Metoprolol",
    exampleSmiles: "COCCc1ccc(OCC(O)CNC(C)C)cc1",
    exampleDomain: "pharma",
  },
];

export interface NonProteinMoaEntry {
  id: string;
  title: string;
  codeTag: string;
  accent: "emerald" | "amber" | "rose" | "violet";
  resistanceBadge: string;
  examples: string;
  plainSummary: string;
  chemistDetail: string;
  mollabGuidance: string;
  exampleName?: string;
  exampleSmiles?: string;
  exampleDomain?: DomainProfileId;
}

export const NON_PROTEIN_MOA_TYPES: NonProteinMoaEntry[] = [
  {
    id: "np_membrane",
    title: "Direct Membrane & Lipid Disruption",
    codeTag: "Physical · Lipid Bilayer",
    accent: "emerald",
    resistanceBadge: "Near-Zero TSR",
    examples: "Pelargonic acid, insecticidal soaps, horticultural oils, polyene antifungals",
    plainSummary:
      "Dissolves waxy leaf/insect cuticles or punches holes straight through cell membranes—no protein lock-and-key needed, so pests cannot evolve a single-mutation escape.",
    chemistDetail:
      "Amphiphilic medium-chain fatty acids (C9 pelargonic acid) and membrane sterol binders disrupt lipid bilayer integrity and osmotic homeostasis directly rather than occupying a catalytic pocket.",
    mollabGuidance:
      "Skip 3D Docking — evaluate via Profiler (cLogP, pKa, surfactant balance) and In Planta PK cuticle uptake.",
    exampleName: "Pelargonic Acid",
    exampleSmiles: "CCCCCCCCC(=O)O",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "np_multisite",
    title: "Multi-Site Chemical Reactivity (FRAC M)",
    codeTag: "FRAC M · Multi-Site",
    accent: "amber",
    resistanceBadge: "Very Low TSR",
    examples: "Captan, Mancozeb, Chlorothalonil, Copper, Sulfur",
    plainSummary:
      "Reacts chemically with sulfur groups across dozens of fungal enzymes all at once—used as tank-mix shields because fungi rarely beat a multi-front attack.",
    chemistDetail:
      "Electrophilic soft-nucleophile scavengers (e.g., trichloromethylthio warhead in captan, isothiocyanate degradates of dithiocarbamates) covalently modify cellular thiols (GSH, Cys-dependent dehydrogenases).",
    mollabGuidance:
      "Skip 3D Docking — evaluate via Profiler (reactive structural alerts), Safety/Ecotox, and Field Agronomy tank-mix resistance tools.",
    exampleName: "Captan",
    exampleSmiles: "O=C1C2CC=CCC2C(=O)N1SC(Cl)(Cl)Cl",
    exampleDomain: "agro_fungicide",
  },
  {
    id: "np_redox",
    title: "Electron-Hijacking / Redox Bombs (HRAC 22)",
    codeTag: "HRAC 22 · PSI Redox",
    accent: "rose",
    resistanceBadge: "Low TSR (Sequestration)",
    examples: "Paraquat, Diquat",
    plainSummary:
      "Steals electrons straight off the plant's Photosystem I solar circuit and dumps them onto oxygen, triggering a rapid burst of reactive oxygen species that burns foliage in hours.",
    chemistDetail:
      "Bipyridylium dications undergo single-electron reduction at PSI Fe–S clusters to radical cations that auto-oxidize O₂ → O₂•⁻ / H₂O₂ / •OH, causing rapid lipid peroxidation without classical active-site inhibition.",
    mollabGuidance:
      "Skip 3D Docking — evaluate via Profiler (high polarity / permanent charge) and Safety/Ecotox (strict mammalian & worker-safety scrutiny).",
    exampleName: "Paraquat",
    exampleSmiles: "C[n+]1ccc(-c2cc[n+](C)cc2)cc1",
    exampleDomain: "agro_herbicide",
  },
  {
    id: "np_nucleic",
    title: "DNA / RNA Targets & Mechanical Modes (IRAC 35)",
    codeTag: "IRAC 35 / Nucleic Acid",
    accent: "violet",
    resistanceBadge: "Sequence / Physical",
    examples:
      "dsRNA biopesticides (ledprona), DNA drugs (cisplatin, doxorubicin), rRNA antibiotics, diatomaceous earth",
    plainSummary:
      "Targets genetic code (mRNA or DNA) directly—like dsRNA sprays that silence an essential beetle gene—or uses microscopic silica abrasion to dehydrate pests physically.",
    chemistDetail:
      "RNAi double-stranded RNAs engage pest RISC machinery for sequence-specific mRNA degradation (IRAC 35); cytotoxic DNA crosslinkers/intercalators and rRNA-binding antibiotics bypass enzyme pockets altogether.",
    mollabGuidance:
      "Skip protein-pocket Docking — small-molecule DNA binders use Profiler/Safety alerts, while dsRNA & mechanical biopesticides fall outside small-molecule SMILES workflows.",
  },
];
