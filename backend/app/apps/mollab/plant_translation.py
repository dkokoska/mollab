import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem

from .chem import compute_full_rdkit_profile
from .plant_biokinetics import _compute_plant_drivers, simulate_plant_biokinetics


# ---------------------------------------------------------------------------
# Plant Xenobiotic Detoxification (Phase I-III / NTSR) & Pro-Herbicide Esters
# ---------------------------------------------------------------------------

_PLANT_SOFT_SPOT_RULES: List[Dict[str, Any]] = [
    {
        "id": "plant_cyp_aryl_alkoxy",
        "enzyme_family": "Plant CYP81A / CYP71A",
        "name": "Aryl Alkoxy O-Dealkylation",
        "smarts": "[c][OX2][CH3,CH2;!$([CH2]C(=O))]",
        "severity": "medium",
        "k_hr": 0.022,
        "plain_english": "Plant detox enzymes (CYPs) often snip methyl/ethyl ether groups off aromatic rings to tag them for disposal.",
        "chemist_note": "O-dealkylation by grass/broadleaf CYP81A family yields polar phenol -> rapid UGT glucosylation.",
        "fix_hint": "Swap -OCH3/-OCH2CH3 for -OCF2H, -F, -Cl, or cyclic dioxole/dihydrofuran.",
    },
    {
        "id": "plant_cyp_benzylic",
        "enzyme_family": "Plant CYP81A / CYP71A",
        "name": "Benzylic / Allylic Oxidation",
        "smarts": "[$([c]),$(C=[CX3])][CH3,CH2;!$([CH2]C(=O))]",
        "severity": "medium",
        "k_hr": 0.022,
        "plain_english": "Exposed methyl or -CH2- branches next to rings are easily oxidized by plant detox enzymes.",
        "chemist_note": "Benzylic/allylic C-H hydroxylation creates primary UGT conjugation handles and drives grass NTSR.",
        "fix_hint": "Block benzylic C-H with gem-difluoro, cyclopropyl, or -Cl/-CF3 replacement.",
    },
    {
        "id": "plant_cyp_para_aryl",
        "enzyme_family": "Plant CYP72A / CYP81A",
        "name": "Electron-Rich Aryl Ring Hydroxylation",
        "smarts": "[cH1]:c([OX2H1,NX3])",
        "severity": "medium",
        "k_hr": 0.026,
        "plain_english": "Unshielded ring carbons next to phenol or aniline groups are prime targets for plant oxidation.",
        "chemist_note": "Ortho/para hydroxylation of electron-rich phenol/aniline rings followed by fast O-glucosidation.",
        "fix_hint": "Cap open ortho/para ring positions with -F or -Cl or introduce ring N (pyridine/pyrimidine).",
    },
    {
        "id": "plant_cyp_n_alkyl",
        "enzyme_family": "Plant CYP71A / N-Demethylase",
        "name": "N-Alkyl Dealkylation",
        "smarts": "[NX3;H0,H1;!$(NC=O)]([CH3,CH2])[#6]",
        "severity": "medium",
        "k_hr": 0.024,
        "plain_english": "Alkyl groups attached to amine nitrogens can be chewed off by plant enzymes inside the leaf.",
        "chemist_note": "N-demethylation/dealkylation attenuates receptor affinity and shifts pKa.",
        "fix_hint": "Constrain N-alkyl into a rigid ring (azetidine/pyrrolidine) or replace N-Me with N-cyclopropyl.",
    },
    {
        "id": "plant_gst_halo_heterocycle",
        "enzyme_family": "Plant GST (Phi/Tau)",
        "name": "Activated Aryl/Heteroaryl Halide",
        "smarts": "[c;$(c([n])),$(c[n]),$(c([N+](=O)[O-])),$(c[c][N+](=O)[O-])][Cl,Br,F]",
        "severity": "high",
        "k_hr": 0.145,
        "plain_english": "A chlorine or fluorine next to a ring nitrogen or nitro group acts like Velcro for plant glutathione (GST) cleanup tags.",
        "chemist_note": "Rapid nucleophilic aromatic substitution (SNAr) with endogenous glutathione (GSH) -> vacuolar ABC pumping.",
        "fix_hint": "Replace activated halo-heterocycle with -CH3, -CN, or move halogen meta to ring nitrogen.",
    },
    {
        "id": "plant_gst_haloacetamide",
        "enzyme_family": "Plant GST (Phi/Tau)",
        "name": "Alpha-Haloacetamide / Electrophile",
        "smarts": "[Cl,Br][CH2]C(=O)[NX3]",
        "severity": "high",
        "k_hr": 0.195,
        "plain_english": "Reactive chloroacetamide warheads are rapidly neutralized by plant glutathione (GSH) before reaching all growing tips.",
        "chemist_note": "Classical Phi/Tau GST conjugation of alpha-chloroacetamide; tolerant crops detoxify in <2 hours.",
        "fix_hint": "Modulate electrophilicity (alpha-methylation) or avoid unhindered chloroacetyl leaving groups.",
    },
    {
        "id": "plant_gst_michael",
        "enzyme_family": "Plant GST",
        "name": "Michael Acceptor Enone / Acrylate",
        "smarts": "[CH2,CH]=[CH]C(=O)[#6,#8,#7]",
        "severity": "high",
        "k_hr": 0.130,
        "plain_english": "Reactive double bonds next to carbonyls get trapped by plant cell glutathione scavengers.",
        "chemist_note": "Non-enzymatic & GST-catalyzed Michael addition of GSH depletes free active in mesophyll.",
        "fix_hint": "Beta-substitute the alkene or replace with an isosteric amide/heterocycle.",
    },
    {
        "id": "plant_ugt_phenol",
        "enzyme_family": "Plant UGT (Glucosyltransferase)",
        "name": "Free Phenolic -OH Handle",
        "smarts": "[c][OX2H1]",
        "severity": "high",
        "k_hr": 0.155,
        "plain_english": "Exposed phenolic -OH groups get immediately sugar-tagged by plants and locked into the cellular waste sac.",
        "chemist_note": "Plant UGT72/73 families rapidly convert phenols into polar beta-D-glucosides -> ABCC/MATE vacuolar storage.",
        "fix_hint": "Mask as metabolically stable ether/carbamate or sterically flank with ortho substituents (-F/-Me).",
    },
    {
        "id": "plant_ugt_aniline",
        "enzyme_family": "Plant UGT",
        "name": "Free Aniline (-NH2 / -NHR)",
        "smarts": "[c][NX3H2,NX3H1;!$(NC=O)]",
        "severity": "medium",
        "k_hr": 0.085,
        "plain_english": "Free aromatic -NH2 groups are rapidly N-glucosylated or malonylated inside plant leaves.",
        "chemist_note": "Direct N-glucosylation + N-malonyltransferase inactivation lowers free cellular exposure.",
        "fix_hint": "Acylate as amide/sulfonamide or replace -NH2 with H-bond acceptor/-OH bioisostere.",
    },
    {
        "id": "plant_ugt_acid_reversible",
        "enzyme_family": "Plant UGT (Reversible Ester)",
        "name": "Free Carboxylic Acid (-COOH)",
        "smarts": "C(=O)[OX2H1]",
        "severity": "low",
        "k_hr": 0.014,
        "plain_english": "Carboxylic acids can form transient sugar conjugates in plants, though many slowly hydrolyze back and also drive phloem loading.",
        "chemist_note": "Uridine-glucose ester conjugation can partially buffer free acid; low irreversible clearance penalty.",
        "fix_hint": "Usually desirable for phloem transport; if t1/2 is too short, test tetrazole or acylsulfonamide bioisostere.",
    },
]

_UV_PHOTOLYSIS_RULES: List[Tuple[str, str, float]] = [
    ("Nitroaromatic photoreduction / radical loss", "[c][N+](=O)[O-]", 14.0),
    ("Conjugated dienone / polyene photo-isomerization", "[#6]=[#6]-[#6]=[#6]-[#6]=O", 18.0),
    ("Aryl azide / diazo photolability", "[NX2]=[NX2]", 22.0),
    ("Benzophenone / diaryl ketone photoreactivity", "[c]C(=O)[c]", 10.0),
]

_ESTER_PATTERN = Chem.MolFromSmarts("[CX3](=[OX1])([#6])[O;!R][CX4;!R]")
_ESTER_CLEAVE_RXN = AllChem.ReactionFromSmarts("[C:1](=[O:2])[O;!R:3][CX4;!R:4]>>[C:1](=[O:2])[OH]")

# Target subcellular organelles & physiological light-period pH
_PLANT_COMPARTMENTS: List[Dict[str, Any]] = [
    {
        "id": "apoplast",
        "label": "Apoplast / Cell Wall",
        "plain_label": "Outside the Cell Wall (Entry Fluid)",
        "ph": 5.5,
        "lipid_frac": 0.004,
        "vol_weight": 0.04,
    },
    {
        "id": "cytosol",
        "label": "Cytosol",
        "plain_label": "Main Cell Interior (Fluid)",
        "ph": 7.2,
        "lipid_frac": 0.015,
        "vol_weight": 0.12,
    },
    {
        "id": "vacuole",
        "label": "Vacuole (Acidic Sap)",
        "plain_label": "Plant Waste / Storage Sac (Acidic)",
        "ph": 5.2,
        "lipid_frac": 0.002,
        "vol_weight": 0.69,
    },
    {
        "id": "chloroplast_stroma",
        "label": "Chloroplast Stroma (Light)",
        "plain_label": "Solar / Chloroplast Engine (Alkaline)",
        "ph": 8.0,
        "lipid_frac": 0.035,
        "vol_weight": 0.13,
    },
    {
        "id": "mitochondrial_matrix",
        "label": "Mitochondrial Matrix",
        "plain_label": "Cell Powerhouse (Mitochondria)",
        "ph": 7.8,
        "lipid_frac": 0.030,
        "vol_weight": 0.02,
    },
]

_TARGET_COMPARTMENT_MAP = {c["id"]: c for c in _PLANT_COMPARTMENTS}

_TISSUE_LABELS = {
    "meristem_systemic": "Growing Shoots & Roots (Meristems — Needs Phloem Delivery)",
    "mature_foliage_contact": "Sprayed Leaves Only (Contact / Translaminar)",
    "root_xylem": "Upward Transpiration Stream (Roots → Upper Leaves via Xylem)",
}


def _detect_and_cleave_pro_ester(mol: Chem.Mol, canon: str) -> Dict[str, Any]:
    """Detect non-cyclic alkyl carboxylic ester pro-herbicides and cleave to the active free acid."""
    if _ESTER_PATTERN is None or not mol.HasSubstructMatch(_ESTER_PATTERN):
        return {
            "detected": False,
            "ester_type": "None",
            "cleaved_acid_smiles": None,
            "plain_english": "No pro-herbicide ester mask detected — applied form is the direct molecular species.",
            "chemist_note": "No acyclic alkyl carboxylate ester ([C](=O)O-alkyl) present.",
        }

    cleaved_smiles: Optional[str] = None
    try:
        prods = _ESTER_CLEAVE_RXN.RunReactants((mol,))
        acid_pat = Chem.MolFromSmarts("C(=O)[OX2H1]")
        candidates: List[str] = []
        for prod_tuple in prods:
            for p_mol in prod_tuple:
                try:
                    Chem.SanitizeMol(p_mol)
                    if acid_pat is None or p_mol.HasSubstructMatch(acid_pat):
                        candidates.append(Chem.MolToSmiles(p_mol, isomericSmiles=True))
                except Exception:
                    continue
        if candidates:
            # Prefer canonical smiles distinct from original
            distinct = [s for s in candidates if s != canon]
            cleaved_smiles = max(distinct or candidates, key=len)
    except Exception:
        cleaved_smiles = None

    # Classify ester chain qualitatively
    match_count = len(mol.GetSubstructMatches(_ESTER_PATTERN))
    ester_type = "Carboxylic Alkyl Ester (Pro-Herbicide)" if match_count == 1 else f"Multi-Ester ({match_count}x)"
    return {
        "detected": bool(cleaved_smiles),
        "ester_type": ester_type,
        "cleaved_acid_smiles": cleaved_smiles,
        "plain_english": (
            "Pro-herbicide mask detected! The oily ester acts like a Trojan horse to slip past the waxy leaf skin, then plant esterase enzymes snip off the cap inside the leaf to unlock the active acid."
            if cleaved_smiles
            else "Ester bond detected."
        ),
        "chemist_note": (
            f"Acyclic carboxylate ester cleaves via plant carboxylesterases (AtCXE) to active acid ({cleaved_smiles})."
            if cleaved_smiles
            else "Ester motif present."
        ),
    }


def assess_plant_metabolism(smiles: str) -> Dict[str, Any]:
    """Screen plant-specific Phase I/II/III xenobiotic detox liabilities & pro-herbicide ester bioactivation."""
    clean = str(smiles or "").strip()
    mol = Chem.MolFromSmiles(clean)
    if mol is None:
        raise ValueError(f"Invalid SMILES for plant metabolism analysis: {clean}")
    canon = Chem.MolToSmiles(mol, isomericSmiles=True)

    pro_herbicide = _detect_and_cleave_pro_ester(mol, canon)

    soft_spots: List[Dict[str, Any]] = []
    k_sum = 0.008  # baseline non-specific plant turnover (hr^-1)

    for rule in _PLANT_SOFT_SPOT_RULES:
        pat = Chem.MolFromSmarts(rule["smarts"])
        if pat is None:
            continue
        matches = mol.GetSubstructMatches(pat)
        if not matches:
            continue
        cnt = len(matches)
        # Diminishing addition if multiple identical soft spots exist
        k_contrib = round(float(rule["k_hr"]) * (1.0 + 0.35 * min(3, cnt - 1)), 4)
        k_sum += k_contrib
        soft_spots.append(
            {
                "id": rule["id"],
                "enzyme_family": rule["enzyme_family"],
                "name": rule["name"],
                "severity": rule["severity"],
                "count": cnt,
                "k_contrib_hr": k_contrib,
                "plain_english": rule["plain_english"],
                "chemist_note": rule["chemist_note"],
                "fix_hint": rule["fix_hint"],
            }
        )

    k_met = max(0.008, min(0.85, k_sum))
    half_life_hr = round(math.log(2.0) / k_met, 2)

    if half_life_hr < 4.5:
        ntsr_risk = "High"
    elif half_life_hr < 14.0:
        ntsr_risk = "Moderate"
    else:
        ntsr_risk = "Low"

    if soft_spots:
        top_spot = max(soft_spots, key=lambda x: x["k_contrib_hr"])
        if ntsr_risk == "High":
            summary_plain = (
                f"Plants will break this compound down fast (half-life ~{half_life_hr:.1f}h). "
                f"The main weak point is '{top_spot['name']}': {top_spot['plain_english']}"
            )
        elif ntsr_risk == "Moderate":
            summary_plain = (
                f"Moderate plant cleanup speed (half-life ~{half_life_hr:.1f}h). "
                f"Plant enzymes can slowly attack '{top_spot['name']}', reducing persistence."
            )
        else:
            summary_plain = (
                f"Good metabolic stability inside plant tissue (half-life ~{half_life_hr:.1f}h) with minimal destructive cleanup flags."
            )
        summary_chemist = (
            f"k_met,plant = {k_met:.3f} hr^-1 (t1/2 = {half_life_hr:.1f} h, NTSR risk: {ntsr_risk}); "
            f"{len(soft_spots)} soft-spot(s) led by {top_spot['enzyme_family']} ({top_spot['name']})."
        )
    else:
        summary_plain = f"Clean metabolic stability inside plants (estimated half-life ~{half_life_hr:.1f}h) — unlikely to fail from rapid plant detox."
        summary_chemist = f"k_met,plant = {k_met:.3f} hr^-1 (t1/2 = {half_life_hr:.1f} h, NTSR risk: Low); no major Phase I/II plant soft-spots matched."

    return {
        "canonical_smiles": canon,
        "k_met_plant_hr": round(k_met, 4),
        "plant_half_life_hr": half_life_hr,
        "ntsr_risk_level": ntsr_risk,
        "soft_spots": soft_spots,
        "pro_herbicide": pro_herbicide,
        "summary_plain": summary_plain,
        "summary_chemist": summary_chemist,
    }


def _neutral_fraction(ph: float, ion_type: str, acidic_pka: Optional[float], basic_pka: Optional[float]) -> float:
    """Henderson-Hasselbalch neutral fraction fn(pH) with finite-permeability ion floor."""
    it = (ion_type or "neutral").lower()
    if it == "acid" and acidic_pka is not None:
        exp = max(-6.0, min(6.0, ph - float(acidic_pka)))
        return 1.0 / (1.0 + 10.0 ** exp)
    if it == "base" and basic_pka is not None:
        exp = max(-6.0, min(6.0, float(basic_pka) - ph))
        return 1.0 / (1.0 + 10.0 ** exp)
    if it == "zwitterion" and acidic_pka is not None and basic_pka is not None:
        exp_a = max(-5.0, min(5.0, ph - float(acidic_pka)))
        exp_b = max(-5.0, min(5.0, float(basic_pka) - ph))
        return 1.0 / (1.0 + 10.0 ** exp_a + 10.0 ** exp_b)
    return 1.0


def _agro_acid_override(mol: Optional[Chem.Mol], ion_info: Dict[str, Any]) -> Tuple[str, Optional[float], Optional[float]]:
    """Supplement RDKit pKa heuristic with agro-specific weak acids (HPPD triketones, bentazon sulfonamide)."""
    ion_type = str(ion_info.get("ionization_type") or "neutral").lower()
    acidic_pka = ion_info.get("acidic_pka")
    basic_pka = ion_info.get("basic_pka")
    if mol is not None and acidic_pka is None:
        triketone = Chem.MolFromSmarts("O=C1CCCC(=O)C1C=O")
        thiadiazinone = Chem.MolFromSmarts("S(=O)(=O)[NH1]c")
        if (triketone is not None and mol.HasSubstructMatch(triketone)) or (
            thiadiazinone is not None and mol.HasSubstructMatch(thiadiazinone)
        ):
            acidic_pka = 3.25
            ion_type = "zwitterion" if basic_pka is not None else "acid"
    return ion_type, acidic_pka, basic_pka


def compute_subcellular_partitioning(
    profile: Dict[str, Any],
    target_compartment: str = "chloroplast_stroma",
) -> Dict[str, Any]:
    """Trapp-style multi-compartment ion-trapping model across plant cell organelles."""
    desc = profile.get("descriptors") or {}
    ion = profile.get("ionization") or {}

    clogp = float(desc.get("clogp", 2.0))
    ion_type, acidic_pka, basic_pka = _agro_acid_override(profile.get("mol"), ion)

    if target_compartment not in _TARGET_COMPARTMENT_MAP:
        target_compartment = "chloroplast_stroma"

    fn_apo = max(1e-4, _neutral_fraction(5.5, ion_type, acidic_pka, basic_pka))
    k_lip_base = 10.0 ** max(-1.0, min(5.0, clogp))

    raw_ratios: List[float] = []
    raw_masses: List[float] = []
    for comp in _PLANT_COMPARTMENTS:
        ph = float(comp["ph"])
        fn_c = max(1e-4, _neutral_fraction(ph, ion_type, acidic_pka, basic_pka))
        # Realistic membrane permeability ratio (ions leak ~250x slower than neutral form, capping extreme theoretical Trapp ratios)
        aqueous_ratio = (fn_apo + 0.004) / (fn_c + 0.004)
        aqueous_ratio = max(0.04, min(28.0, aqueous_ratio))
        # Lipid partitioning scales with neutral fraction fn_c (ionized species poorly enter nonpolar lipids)
        total_sorbed_factor = aqueous_ratio * (1.0 + float(comp["lipid_frac"]) * min(1200.0, 0.22 * k_lip_base * max(0.05, fn_c)))
        raw_ratios.append(aqueous_ratio)
        raw_masses.append(total_sorbed_factor * float(comp["vol_weight"]))

    total_mass = max(1e-6, sum(raw_masses))
    compartments_out: List[Dict[str, Any]] = []
    target_ratio = 1.0
    vacuole_sink_pct = 0.0
    target_mass_pct = 0.0

    for comp, eq_ratio, mass in zip(_PLANT_COMPARTMENTS, raw_ratios, raw_masses):
        cid = comp["id"]
        mass_pct = round(100.0 * mass / total_mass, 1)
        is_target = cid == target_compartment
        is_trap_sink = cid == "vacuole" and mass_pct >= 72.0 and target_compartment != "vacuole"
        if is_target:
            target_ratio = round(float(eq_ratio), 2)
            target_mass_pct = mass_pct
        if cid == "vacuole":
            vacuole_sink_pct = mass_pct

        if is_trap_sink:
            status = "trap_sink"
        elif is_target and eq_ratio >= 1.5:
            status = "enriched_target"
        elif is_target and eq_ratio < 0.6:
            status = "depleted_target"
        else:
            status = "normal"

        compartments_out.append(
            {
                "id": cid,
                "label": comp["label"],
                "plain_label": comp["plain_label"],
                "ph": comp["ph"],
                "enrichment_vs_apoplast": round(float(eq_ratio), 2),
                "cell_mass_pct": mass_pct,
                "is_target": is_target,
                "is_trap_sink": is_trap_sink,
                "status": status,
            }
        )

    vacuolar_trapping_alert = bool(
        (vacuole_sink_pct >= 72.0 or (ion_type == "base" and vacuole_sink_pct >= 65.0))
        and target_compartment != "vacuole"
    )
    chloroplast_bonus = bool(
        target_compartment == "chloroplast_stroma" and target_ratio >= 2.0
    )

    tgt_meta = _TARGET_COMPARTMENT_MAP[target_compartment]
    if vacuolar_trapping_alert:
        plain_english = (
            f"Acidic Waste-Sac Trap! Because this molecule acts like a weak base, ~{vacuole_sink_pct:.0f}% gets pulled and locked inside the cell's acidic waste sac (vacuole, pH 5.2), "
            f"starving your actual target inside the {tgt_meta['plain_label']} ({target_ratio:.2f}x relative concentration)."
        )
    elif chloroplast_bonus:
        plain_english = (
            f"Natural Ion-Trapping Advantage! Because this is a weak acid, alkaline light-driven chemistry inside the {tgt_meta['plain_label']} (pH 8.0) "
            f"actively pulls {target_ratio:.1f}x more drug right onto the enzyme."
        )
    else:
        plain_english = (
            f"Neutral/balanced partitioning: reaches ~{target_ratio:.2f}x apoplast concentration in {tgt_meta['plain_label']} "
            f"with ~{vacuole_sink_pct:.0f}% sitting in the large vacuole volume by default."
        )

    chemist_note = (
        f"Ion class '{ion_type}' (acid pKa={acidic_pka}, base pKa={basic_pka}): "
        f"C_target/C_apoplast = {target_ratio:.2f}x at {tgt_meta['label']} (pH {tgt_meta['ph']}); "
        f"vacuolar fraction = {vacuole_sink_pct:.1f}% vs. target compartment cellular mass {target_mass_pct:.1f}%."
    )

    return {
        "target_compartment": target_compartment,
        "target_compartment_label": tgt_meta["label"],
        "target_enrichment_ratio": target_ratio,
        "vacuole_sink_pct": vacuole_sink_pct,
        "target_mass_pct": target_mass_pct,
        "vacuolar_trapping_alert": vacuolar_trapping_alert,
        "chloroplast_accumulation_bonus": chloroplast_bonus,
        "compartments": compartments_out,
        "plain_english": plain_english,
        "chemist_note": chemist_note,
    }


def _score_surface_and_crystal(mol: Chem.Mol, profile: Dict[str, Any]) -> Dict[str, Any]:
    desc = profile.get("descriptors") or {}
    sol = profile.get("solubility") or {}
    fsp3 = float(desc.get("fsp3", 0.25))
    arom_rings = int(desc.get("aromatic_rings", 1))
    esol_logs = float(sol.get("esol_logs", -3.0))

    # Crystallinity / pi-stacking lock-up risk: flat (low Fsp3), >= 3 aromatic rings, low ESOL solubility
    crystal_penalty = 0.0
    if esol_logs < -5.5:
        crystal_penalty += 38.0
    elif esol_logs < -4.2:
        crystal_penalty += 22.0
    elif esol_logs < -3.0:
        crystal_penalty += 8.0

    if arom_rings >= 3 and fsp3 < 0.25:
        crystal_penalty += 22.0
    elif arom_rings >= 2 and fsp3 < 0.15:
        crystal_penalty += 12.0

    # UV photolysis risk
    photo_penalty = 0.0
    photo_hits: List[str] = []
    for label, smarts, pen in _UV_PHOTOLYSIS_RULES:
        pat = Chem.MolFromSmarts(smarts)
        if pat is not None and mol.HasSubstructMatch(pat):
            photo_penalty += pen
            photo_hits.append(label)

    score = round(max(12.0, min(98.0, 96.0 - crystal_penalty - min(32.0, photo_penalty))), 1)
    retention = max(0.18, min(0.98, 0.22 + 0.76 * (score / 100.0)))
    status = "pass" if score >= 70 else ("caution" if score >= 45 else "bottleneck")

    if score < 55:
        plain = (
            "As spray droplets dry on the leaf, flat poorly-soluble crystals or sunlight breakdown leave much of the dose stranded on the leaf surface."
            if crystal_penalty >= photo_penalty
            else f"Sunlight / UV breakdown ({', '.join(photo_hits) or 'photolabile chromophore'}) degrades active before it finishes soaking in."
        )
    else:
        plain = "Dissolves cleanly in spray droplets without crystallizing into rock-hard specks or rapidly fading in sunlight."

    chemist = (
        f"ESOL logS={esol_logs:.2f} ({sol.get('esol_class', '')}), Fsp3={fsp3:.2f}, aromatic rings={arom_rings}"
        + (f"; UV alerts: {', '.join(photo_hits)}" if photo_hits else "; no major UV photolysis alerts")
        + "."
    )
    fix_hint = (
        "Break crystal symmetry (increase Fsp3, add ortho twist or solubilizing group) and formulate as EC/SC with dispersant."
        if crystal_penalty >= photo_penalty
        else "Replace nitroaromatic/conjugated enone photophore or add UV-absorber adjuvants."
    )

    return {
        "id": "surface_crystal",
        "plain_title": "1. Sticking & Dissolving on the Leaf",
        "chemist_title": "1. Surface Crystallinity, Solubility & Photolysis",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": plain,
        "chemist_detail": chemist,
        "fix_hint": fix_hint,
    }


def _score_cuticle_entry(
    spray_profile: Dict[str, Any],
    plant_pk: Dict[str, Any],
    adjuvant: str,
    rain_event_hr: Optional[float],
    pro_herbicide_detected: bool,
) -> Dict[str, Any]:
    desc = spray_profile.get("descriptors") or {}
    ion = spray_profile.get("ionization") or {}
    clogp = float(desc.get("clogp", 2.0))
    tpsa = float(desc.get("tpsa", 55.0))
    hbd = int(desc.get("hbd", 1))
    ion_type = str(ion.get("ionization_type") or "neutral").lower()
    uptake_24h = float((plant_pk.get("kpis") or {}).get("foliar_uptake_24h_pct", 50.0))
    rainfast_pct = float((plant_pk.get("kpis") or {}).get("rainfastness_pct", 65.0))

    # Balance penalty for extreme polarity vs. cuticular wax lock-up
    pen = 0.0
    trap_mode = "balanced"
    if clogp > 4.4:
        # Wax lock-up: partitions INTO epicuticular wax rapidly, but never desorbs into watery apoplast!
        pen += min(68.0, (clogp - 3.9) * 20.0)
        trap_mode = "wax_lockup"
    elif clogp < 0.2 or tpsa > 125.0 or hbd >= 4:
        pen += min(48.0, max(0.0, 0.5 - clogp) * 14.0 + max(0.0, tpsa - 115.0) * 0.45 + max(0, hbd - 3) * 6.0)
        trap_mode = "polar_exclusion"

    if ion_type == "acid" and (ion.get("acidic_pka") or 9.0) < 3.8 and not pro_herbicide_detected:
        pen += 14.0
        if trap_mode == "balanced":
            trap_mode = "polar_exclusion"

    if rain_event_hr is not None and rainfast_pct < 65.0:
        pen += (65.0 - rainfast_pct) * 0.38

    adj_bonus = 9.0 if adjuvant == "crop_oil" else (6.0 if adjuvant == "nonionic_surfactant" else 0.0)
    raw_score = 90.0 - pen + adj_bonus - max(0.0, (55.0 - uptake_24h) * 0.35)
    score = round(max(10.0, min(98.0, raw_score)), 1)
    retention = max(0.14, min(0.96, 0.16 + 0.80 * (score / 100.0)))
    status = "pass" if score >= 68 else ("caution" if score >= 45 else "bottleneck")

    if trap_mode == "wax_lockup":
        plain = (
            f"Stuck in the Leaf Wax! At cLogP {clogp:.1f}, this molecule loves oil so much that it melts into the waxy leaf cuticle and refuses to step into the watery cell fluid underneath."
        )
        fix_hint = "Trim lipophilic tail/halogens to bring spray cLogP down into 1.5–3.5 so it can exit the wax into the apoplast."
    elif trap_mode == "polar_exclusion":
        plain = (
            f"Too Water-Loving to Cross the Leaf Skin: high polarity (cLogP {clogp:.1f}, TPSA {tpsa:.0f}) makes droplets bounce off or evaporate on top of the waxy leaf cuticle."
        )
        fix_hint = "Mask the polar -COOH/-OH as a cleavable pro-herbicide ester (methyl/ethyl) or pair with methylated seed oil (MSO) adjuvant."
    elif pro_herbicide_detected:
        plain = (
            f"Pro-herbicide ester boost! Neutral waxy compatibility (cLogP {clogp:.1f}) lets ~{uptake_24h:.0f}% cross the outer cuticle cleanly within 24h."
        )
        fix_hint = "Cuticular entry looks strong; keep spray-form cLogP inside 1.8–3.8."
    else:
        plain = (
            f"Good balance between oily wax entry and water release (cLogP {clogp:.1f}, 24h foliar uptake ~{uptake_24h:.0f}%)."
        )
        fix_hint = "Cuticle passage is healthy; add surfactant/MSO only if early rain (<4h) is expected."

    chemist = (
        f"Spray-form cLogP={clogp:.2f}, TPSA={tpsa:.1f} A^2, HBD={hbd}; 24h foliar uptake={uptake_24h:.1f}%, rainfastness={rainfast_pct:.1f}%."
    )

    return {
        "id": "cuticle_entry",
        "plain_title": "2. Crossing the Waxy Leaf Skin",
        "chemist_title": "2. Cuticular Penetration vs. Epicuticular Wax Lock-Up",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": plain,
        "chemist_detail": chemist,
        "fix_hint": fix_hint,
    }


def _score_vascular_delivery(
    active_pk: Dict[str, Any],
    target_tissue: str,
) -> Dict[str, Any]:
    kpis = active_pk.get("kpis") or {}
    tscf = float(kpis.get("tscf", 0.3))
    kleier = float(kpis.get("kleier_phloem_index", 0.2))
    sys_class = str(kpis.get("systemicity_class", "Local"))
    cmax_phl = float(kpis.get("cmax_phloem_ug_g", 0.0))
    cmax_xyl = float(kpis.get("cmax_xylem_ug_g", 0.0))

    if target_tissue == "meristem_systemic":
        # Growing shoot & root meristems demand phloem mobility (Kleier index)
        score = round(max(14.0, min(98.0, 22.0 + 52.0 * min(1.5, kleier))), 1)
        if kleier < 0.35:
            plain = (
                "Can't Ride the Plant's Sugar Highway to Growing Tips: lacks a weak-acid charge trap, so it stays stuck in mature sprayed leaves while new shoots grow back."
            )
            fix_hint = "Introduce a weak-acid ionizable group (pKa 3.5–5.5, e.g. carboxylic acid / acylsulfonamide / triketone) or pro-ester to enable Kleier phloem trapping."
        else:
            plain = (
                f"Rides the plant's sugar highway (phloem) efficiently to growing buds and roots (Kleier index {kleier:.2f})."
            )
            fix_hint = "Phloem loading to meristems is well-matched to the target biology."
    elif target_tissue == "root_xylem":
        score = round(max(15.0, min(98.0, 18.0 + 100.0 * tscf)), 1)
        if tscf < 0.32:
            plain = (
                "Poor Upward Water-Pipe Travel: outside the Briggs water-pipe sweet spot (logP ~1.8), so roots struggle to pull enough active up to shoots."
            )
            fix_hint = "Bring released active logP toward 1.0–2.8 to maximize Briggs TSCF root-to-shoot xylem transport."
        else:
            plain = f"Travels upward cleanly with the plant's water stream (Briggs TSCF = {tscf:.2f})."
            fix_hint = "Xylem upward mobility is well suited to soil/root uptake."
    else:
        # Contact / translaminar sprayed foliage doesn't require phloem export
        score = round(max(45.0, min(96.0, 68.0 + 25.0 * tscf)), 1)
        plain = "Targets mature sprayed leaves directly, so whole-plant phloem travel to roots isn't strictly required."
        fix_hint = "Optimize spray coverage & rainfastness on target leaves."

    retention = max(0.20, min(0.98, 0.22 + 0.76 * (score / 100.0)))
    status = "pass" if score >= 68 else ("caution" if score >= 45 else "bottleneck")
    chemist = (
        f"Systemicity='{sys_class}', Briggs TSCF={tscf:.3f}, Kleier Phloem={kleier:.3f}, "
        f"Cmax_phloem={cmax_phl:.3f} ug/g, Cmax_xylem={cmax_xyl:.3f} ug/g vs. target tissue '{target_tissue}'."
    )

    return {
        "id": "vascular_delivery",
        "plain_title": "3. Traveling to the Right Plant Tissue",
        "chemist_title": "3. Vascular Delivery Match (Kleier Phloem vs. Briggs Xylem)",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": plain,
        "chemist_detail": chemist,
        "fix_hint": fix_hint,
    }


def _score_subcellular_barrier(subcell: Dict[str, Any]) -> Dict[str, Any]:
    ratio = float(subcell.get("target_enrichment_ratio", 1.0))
    vac_pct = float(subcell.get("vacuole_sink_pct", 50.0))
    vac_alert = bool(subcell.get("vacuolar_trapping_alert", False))

    if vac_alert:
        score = round(max(10.0, min(32.0, 48.0 - 0.85 * max(0.0, vac_pct - 60.0) - (1.0 - min(1.0, ratio)) * 22.0)), 1)
    else:
        score = round(max(25.0, min(98.0, 52.0 + 18.0 * math.log10(max(0.1, ratio) * 10.0))), 1)

    retention = max(0.12, min(0.98, min(1.0, ratio / max(1.0, vac_pct / 45.0)) if vac_alert else 0.35 + 0.62 * (score / 100.0)))
    status = "pass" if score >= 68 else ("caution" if score >= 45 else "bottleneck")

    fix_hint = (
        "Remove basic aliphatic amine (raise/eliminate basic pKa) or convert to neutral/weak-acid motif so it stops getting trapped inside the pH 5.2 vacuole."
        if vac_alert
        else "Maintain weak-acid ionization window (pKa 3.5–5.5) for chloroplast/alkaline organelle enrichment."
    )

    return {
        "id": "subcellular_organelle",
        "plain_title": "4. Reaching the Right Pocket Inside the Cell",
        "chemist_title": "4. Subcellular Organelle Partitioning & Vacuolar Trapping",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": subcell["plain_english"],
        "chemist_detail": subcell["chemist_note"],
        "fix_hint": fix_hint,
    }


def _score_metabolism_barrier(met: Dict[str, Any]) -> Dict[str, Any]:
    t_half = float(met.get("plant_half_life_hr", 24.0))
    if t_half >= 24.0:
        score = 94.0
    elif t_half >= 12.0:
        score = 72.0 + (t_half - 12.0) * 1.8
    elif t_half >= 3.5:
        score = 34.0 + (t_half - 3.5) * 4.5
    else:
        score = max(10.0, 10.0 + t_half * 5.0)

    score = round(min(98.0, score), 1)
    retention = max(0.15, min(0.97, 0.18 + 0.79 * (score / 100.0)))
    status = "pass" if score >= 68 else ("caution" if score >= 45 else "bottleneck")

    spots = met.get("soft_spots") or []
    fix_hint = spots[0]["fix_hint"] if spots else "Plant detox burden is already low; keep CYP/GST soft-spots blocked."

    return {
        "id": "plant_metabolism",
        "plain_title": "5. Surviving Plant Detox Enzymes",
        "chemist_title": "5. Plant Phase I–III Detoxification (CYP81A / GST / UGT)",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": met["summary_plain"],
        "chemist_detail": met["summary_chemist"],
        "fix_hint": fix_hint,
    }


def _score_target_occupancy(
    active_profile: Dict[str, Any],
    active_pk: Dict[str, Any],
    subcell: Dict[str, Any],
    enzyme_ic50_nm: float,
    substrate_km_ratio: float,
    met_half_life_hr: float,
) -> Tuple[Dict[str, Any], Dict[str, float]]:
    """Compute Cheng-Prusoff cellular shift IC50_eff and predicted free organelle concentration C_free."""
    desc = active_profile.get("descriptors") or {}
    mw = max(120.0, float(desc.get("mw", 300.0)))
    clogp = float(desc.get("clogp", 2.0))

    ic50_eff_nm = float(enzyme_ic50_nm) * (1.0 + max(0.0, float(substrate_km_ratio)))

    kpis = active_pk.get("kpis") or {}
    # Use peak mesophyll + phloem concentration (ug/g fresh leaf weight ~ mg/L)
    series = active_pk.get("series") or {}
    meso_peak_ug_g = max(series.get("mesophyll_ug_g") or [0.0])
    phl_peak_ug_g = float(kpis.get("cmax_phloem_ug_g", 0.0))
    leaf_conc_ug_g = max(0.002, 0.75 * meso_peak_ug_g + 0.55 * phl_peak_ug_g)

    # Convert ug/g (~ mg/L) -> nM = (ug/g * 1e6) / MW
    total_tissue_nm = (leaf_conc_ug_g * 1_000_000.0) / mw

    # Unbound intracellular fraction drops sharply when logP > 3.5 (non-specific lipid/wall binding)
    fu_cell = 1.0 / (1.0 + 0.05 * (10.0 ** (0.55 * max(0.0, clogp))))
    # Persist bonus: short metabolic half-life (< 6h) prevents sustained occupancy
    persistence_factor = min(1.0, met_half_life_hr / 10.0)
    organelle_ratio = float(subcell.get("target_enrichment_ratio", 1.0))

    c_free_organelle_nm = total_tissue_nm * fu_cell * persistence_factor * organelle_ratio
    margin = c_free_organelle_nm / max(0.01, ic50_eff_nm)

    # Translate log10(margin) into 0-100 score
    score = round(max(10.0, min(98.0, 56.0 + 26.0 * math.log10(max(0.01, margin)))), 1)
    retention = max(0.15, min(0.98, 0.25 + 0.73 * (score / 100.0)))
    status = "pass" if margin >= 2.0 else ("caution" if margin >= 0.7 else "bottleneck")

    if margin >= 2.0:
        plain = (
            f"Strong Target Punch! After all plant losses and natural cellular competition, roughly {margin:.1f}x more free active reaches the enzyme than needed to shut it down."
        )
    elif margin >= 0.7:
        plain = (
            f"On a Knife Edge ({margin:.2f}x margin): only barely enough free drug reaches the enzyme to overcome natural plant substrates inside the cell."
        )
    else:
        plain = (
            f"Outgunned Inside the Cell ({margin:.2f}x margin): natural plant fuel molecules crowding the enzyme plus upstream losses leave too little free active to trigger plant death."
        )

    chemist = (
        f"Cheng-Prusoff IC50,eff = {ic50_eff_nm:.1f} nM (in vitro {enzyme_ic50_nm:.1f} nM x (1 + {substrate_km_ratio:.1f})); "
        f"predicted free {subcell['target_compartment_label']} C_free ~ {c_free_organelle_nm:.0f} nM (fu_cell={fu_cell:.2f}) -> Margin = {margin:.2f}x."
    )

    fix_hint = (
        f"Target margin is only {margin:.2f}x at IC50,eff={ic50_eff_nm:.1f} nM: improve biochemical Ki (<10 nM), lower [S]/Km competition (tight-binding/slow-off), or fix upstream delivery losses."
        if margin < 2.0
        else "Predicted free organelle concentration comfortably clears the cellular IC50,eff threshold."
    )

    barrier = {
        "id": "target_occupancy",
        "plain_title": "6. Having Enough Strength Left to Shut Down the Enzyme",
        "chemist_title": "6. Target-Site Occupancy Margin (C_free / Cheng-Prusoff IC50,eff)",
        "score": score,
        "retention_fraction": round(retention, 3),
        "status": status,
        "plain_english": plain,
        "chemist_detail": chemist,
        "fix_hint": fix_hint,
    }
    metrics = {
        "ic50_eff_nm": round(ic50_eff_nm, 2),
        "c_free_organelle_nm": round(c_free_organelle_nm, 1),
        "occupancy_margin": round(margin, 2),
        "fu_cell": round(fu_cell, 3),
    }
    return barrier, metrics


def _build_lead_lab_objective(bottleneck_id: str, target_compartment: str, target_tissue: str) -> str:
    if bottleneck_id == "cuticle_entry":
        return "Balance cLogP into 1.8-3.4 and lower TPSA below 105 to cure cuticular wax lock-up / polar exclusion while keeping agro activity"
    if bottleneck_id == "subcellular_organelle":
        return "Remove basic amine vacuolar trapping groups (basic pKa) and introduce weak-acid or neutral organelle-compatible motifs"
    if bottleneck_id == "plant_metabolism":
        return "Block plant CYP81A/GST/UGT soft-spots (aryl alkoxy, benzylic CH2, activated aryl halide, or free phenol) to raise plant t1/2 > 14h"
    if bottleneck_id == "vascular_delivery":
        return "Introduce a Kleier-compatible weak-acid group (pKa 3.5-5.5, logP 1.0-3.2) for phloem systemic delivery to growing meristems"
    if bottleneck_id == "surface_crystal":
        return "Increase Fsp3 and aqueous solubility (ESOL logS > -4.0) while removing photolabile nitro/enone alerts"
    return f"Improve intrinsic potency and intracellular free fraction for {target_compartment} ({target_tissue}) translation"


def diagnose_in_vitro_to_plant(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Run the 6-Barrier In Vitro -> In Planta Translation Diagnostic Cascade."""
    smiles = str(payload.get("smiles") or "").strip()
    name = str(payload.get("name") or "").strip()
    enzyme_ic50_nm = max(0.05, min(100000.0, float(payload.get("enzyme_ic50_nm") or 25.0)))
    target_compartment = str(payload.get("target_compartment") or "chloroplast_stroma").strip().lower()
    if target_compartment not in _TARGET_COMPARTMENT_MAP:
        target_compartment = "chloroplast_stroma"
    target_tissue = str(payload.get("target_tissue") or "meristem_systemic").strip().lower()
    if target_tissue not in _TISSUE_LABELS:
        target_tissue = "meristem_systemic"
    substrate_km_ratio = max(0.0, min(100.0, float(payload.get("substrate_km_ratio") if payload.get("substrate_km_ratio") is not None else 5.0)))
    application_mode = str(payload.get("application_mode") or "foliar_spray").strip().lower()
    if application_mode not in {"foliar_spray", "soil_drench", "seed_coating"}:
        application_mode = "foliar_spray"
    spray_rate_g_ha = max(1.0, min(5000.0, float(payload.get("spray_rate_g_ha") or 100.0)))
    adjuvant = str(payload.get("adjuvant") or "none").strip().lower()
    if adjuvant not in {"none", "crop_oil", "nonionic_surfactant"}:
        adjuvant = "none"
    rain_raw = payload.get("rain_event_hr")
    rain_event_hr = float(rain_raw) if rain_raw is not None and float(rain_raw) > 0.0 else None
    include_pro_ester_comparison = bool(payload.get("include_pro_ester_comparison", True))

    spray_prof = compute_full_rdkit_profile(smiles, name=name or None, domain_profile="agro_herbicide")
    canon = spray_prof["canonical_smiles"]
    eff_name = name or spray_prof.get("name") or canon[:24]

    # Step 1: Assess plant metabolism & check if pro-herbicide ester releases a free acid inside the plant
    spray_met = assess_plant_metabolism(canon)
    pro_info = spray_met["pro_herbicide"]
    cleaved_acid = pro_info.get("cleaved_acid_smiles")

    def _with_agro_ion(prof_in: Dict[str, Any]) -> Dict[str, Any]:
        ion_t, a_pka, b_pka = _agro_acid_override(prof_in.get("mol"), prof_in.get("ionization") or {})
        out = dict(prof_in)
        out["ionization"] = {
            **(prof_in.get("ionization") or {}),
            "ionization_type": ion_t,
            "acidic_pka": a_pka,
            "basic_pka": b_pka,
        }
        return out

    spray_prof = _with_agro_ion(spray_prof)

    if pro_info.get("detected") and cleaved_acid:
        active_prof = _with_agro_ion(
            compute_full_rdkit_profile(cleaved_acid, name=f"{eff_name} (Active Acid)", domain_profile="agro_herbicide")
        )
        active_met = assess_plant_metabolism(cleaved_acid)
    else:
        active_prof = spray_prof
        active_met = spray_met

    # Simulate plant ODE for both cuticular entry (spray form) and internal translocation (released active form)
    pk_common = {
        "application_mode": application_mode,
        "rate_g_ha": spray_rate_g_ha,
        "adjuvant": adjuvant,
        "rain_at_hr": rain_event_hr,
        "sim_hours": 72.0,
        "plant_metabolic_k_hr": active_met["k_met_plant_hr"],
    }
    spray_pk = simulate_plant_biokinetics({**pk_common, "smiles": canon, "name": eff_name}, profile=spray_prof)
    if pro_info.get("detected") and cleaved_acid:
        active_pk_raw = simulate_plant_biokinetics(
            {**pk_common, "smiles": cleaved_acid, "name": f"{eff_name} (Cleaved Acid)"},
            profile=active_prof,
        )
        # Hybrid PK for pro-ester: foliar uptake from lipophilic ester, vascular transport & half-life from cleaved acid
        active_pk = dict(active_pk_raw)
        active_pk["kpis"] = {
            **active_pk_raw["kpis"],
            "foliar_uptake_24h_pct": spray_pk["kpis"]["foliar_uptake_24h_pct"],
            "rainfastness_pct": spray_pk["kpis"]["rainfastness_pct"],
        }
        # Scale mesophyll/phloem concentration boost from faster ester cuticular uptake
        uptake_ratio = max(1.0, min(3.2, float(spray_pk["kpis"]["foliar_uptake_24h_pct"]) / max(15.0, float(active_pk_raw["kpis"]["foliar_uptake_24h_pct"]))))
        active_pk["series"] = {
            **active_pk_raw["series"],
            "mesophyll_ug_g": [round(v * uptake_ratio, 3) for v in active_pk_raw["series"]["mesophyll_ug_g"]],
        }
        active_pk["kpis"]["cmax_phloem_ug_g"] = round(float(active_pk_raw["kpis"]["cmax_phloem_ug_g"]) * uptake_ratio, 3)
    else:
        active_pk_raw = spray_pk
        active_pk = spray_pk

    subcell = compute_subcellular_partitioning(active_prof, target_compartment=target_compartment)

    b1 = _score_surface_and_crystal(spray_prof["mol"], spray_prof)
    b2 = _score_cuticle_entry(spray_prof, spray_pk, adjuvant=adjuvant, rain_event_hr=rain_event_hr, pro_herbicide_detected=bool(pro_info.get("detected") and cleaved_acid))
    b3 = _score_vascular_delivery(active_pk, target_tissue=target_tissue)
    b4 = _score_subcellular_barrier(subcell)
    b5 = _score_metabolism_barrier(active_met)
    b6, occ_metrics = _score_target_occupancy(
        active_prof,
        active_pk,
        subcell,
        enzyme_ic50_nm=enzyme_ic50_nm,
        substrate_km_ratio=substrate_km_ratio,
        met_half_life_hr=active_met["plant_half_life_hr"],
    )

    barriers = [b1, b2, b3, b4, b5, b6]

    # Sequential dose attrition waterfall (starts at 100% applied spray dose)
    rem = 100.0
    waterfall_steps: List[Dict[str, Any]] = [
        {"step": "Applied Spray", "short_label": "Spray", "remaining_pct": 100.0, "status": "pass"},
    ]
    step_labels = [
        ("1. Surface & Crystal", "Surface", b1),
        ("2. Leaf Cuticle Entry", "Cuticle", b2),
        ("3. Vascular Transport", "Vascular", b3),
        ("4. Organelle Partition", "Organelle", b4),
        ("5. Plant Detox Survival", "Detox", b5),
        ("6. Target Occupancy", "Target", b6),
    ]
    for long_lbl, short_lbl, b in step_labels:
        rem = max(0.5, rem * float(b["retention_fraction"]))
        waterfall_steps.append(
            {
                "step": long_lbl,
                "short_label": short_lbl,
                "remaining_pct": round(rem, 1),
                "barrier_score": b["score"],
                "status": b["status"],
            }
        )

    # Overall translation score weighs weakest barriers + geometric survival + target margin
    sorted_by_worst = sorted(barriers, key=lambda x: x["score"])
    primary_bottleneck = sorted_by_worst[0]
    secondary_bottleneck = sorted_by_worst[1]
    mean_score = sum(b["score"] for b in barriers) / len(barriers)
    overall_score = round(max(5.0, min(98.0, 0.50 * primary_bottleneck["score"] + 0.25 * secondary_bottleneck["score"] + 0.25 * mean_score)), 1)

    if overall_score >= 66.0 and occ_metrics["occupancy_margin"] >= 1.5 and primary_bottleneck["score"] >= 50.0:
        verdict = "likely_translates"
        verdict_label = "Likely Translates In Planta"
    elif overall_score >= 46.0 and primary_bottleneck["score"] >= 35.0:
        verdict = "borderline"
        verdict_label = "Borderline — Fix Primary Bottleneck"
    else:
        verdict = "translation_bottleneck"
        verdict_label = "Translation Bottleneck Detected"

    # Optional Pro-Ester vs Free Acid side-by-side comparison
    pro_ester_comparison: Optional[Dict[str, Any]] = None
    if include_pro_ester_comparison and pro_info.get("detected") and cleaved_acid:
        acid_diag = diagnose_in_vitro_to_plant(
            {
                "smiles": cleaved_acid,
                "name": f"{eff_name} (Unmasked Free Acid)",
                "enzyme_ic50_nm": enzyme_ic50_nm,
                "target_compartment": target_compartment,
                "target_tissue": target_tissue,
                "substrate_km_ratio": substrate_km_ratio,
                "application_mode": application_mode,
                "spray_rate_g_ha": spray_rate_g_ha,
                "adjuvant": adjuvant,
                "rain_event_hr": rain_event_hr,
                "include_pro_ester_comparison": False,
            }
        )
        acid_b2 = next((x["score"] for x in acid_diag["barriers"] if x["id"] == "cuticle_entry"), b2["score"])
        ester_margin = occ_metrics["occupancy_margin"]
        acid_margin = float(acid_diag["occupancy_metrics"]["occupancy_margin"])
        gain_fold = round(ester_margin / max(0.05, acid_margin), 2)
        pro_ester_comparison = {
            "ester_smiles": canon,
            "active_acid_smiles": cleaved_acid,
            "ester_cuticle_score": b2["score"],
            "acid_cuticle_score": acid_b2,
            "ester_occupancy_margin": ester_margin,
            "acid_occupancy_margin": acid_margin,
            "delivery_gain_fold": gain_fold,
            "plain_english": (
                f"Spraying the pro-herbicide ester delivers ~{gain_fold:.1f}x higher effective target-site margin inside the plant than spraying the unmasked free acid directly "
                f"(cuticle score {b2['score']:.0f} vs. {acid_b2:.0f}), because the neutral ester crosses the waxy leaf first and then releases the active acid inside."
            ),
        }

    # Build layperson-friendly narrative
    if verdict == "likely_translates":
        headline = f"{eff_name} successfully navigates the leaf-to-enzyme obstacle course."
        blocker_analogy = (
            "No catastrophic bottleneck — the mildest step is simply fine-tuning '"
            + primary_bottleneck["plain_title"]
            + "'."
        )
    else:
        headline = f"{eff_name} struggles to translate its test-tube potency into a whole plant."
        blocker_analogy = f"Biggest hurdle — {primary_bottleneck['plain_title']}: {primary_bottleneck['plain_english']}"

    layperson_story = {
        "headline": headline,
        "what_happens_summary": (
            f"Out of 100% spray hitting the leaf, roughly {waterfall_steps[-1]['remaining_pct']:.1f}% effectively survives to act inside the {_TARGET_COMPARTMENT_MAP[target_compartment]['plain_label']} "
            f"(~{occ_metrics['occupancy_margin']:.1f}x of the dose needed to shut down the enzyme inside live cells)."
        ),
        "biggest_blocker_analogy": blocker_analogy,
        "next_step_plain": primary_bottleneck["fix_hint"],
    }

    spray_desc = spray_prof["descriptors"]
    active_desc = active_prof["descriptors"]
    chemist_summary = (
        f"Spray cLogP={spray_desc['clogp']}, Active cLogP={active_desc['clogp']}, TPSA={active_desc['tpsa']} A^2; "
        f"Plant t1/2={active_met['plant_half_life_hr']:.1f}h ({active_met['ntsr_risk_level']} NTSR); "
        f"Subcellular {target_compartment} ratio={subcell['target_enrichment_ratio']:.2f}x (Vacuole={subcell['vacuole_sink_pct']:.0f}%); "
        f"Cheng-Prusoff IC50,eff={occ_metrics['ic50_eff_nm']:.1f} nM vs. C_free={occ_metrics['c_free_organelle_nm']:.0f} nM ({occ_metrics['occupancy_margin']:.2f}x)."
    )

    lead_lab_objective = _build_lead_lab_objective(primary_bottleneck["id"], target_compartment, target_tissue)
    remediation_actions = [
        {"title": f"Fix #1 Bottleneck ({primary_bottleneck['plain_title']})", "detail": primary_bottleneck["fix_hint"]},
        {"title": f"Watch #2 Barrier ({secondary_bottleneck['plain_title']})", "detail": secondary_bottleneck["fix_hint"]},
    ]
    if not pro_info.get("detected") and active_prof["ionization"].get("ionization_type") == "acid":
        remediation_actions.append(
            {
                "title": "Formulation Option: Pro-Herbicide Ester",
                "detail": "Mask the free carboxylic acid as a methyl/ethyl/isooctyl ester to boost cuticular entry while keeping phloem & chloroplast trapping post-hydrolysis.",
            }
        )

    return {
        "canonical_smiles": canon,
        "name": eff_name,
        "target_compartment": target_compartment,
        "target_compartment_label": _TARGET_COMPARTMENT_MAP[target_compartment]["label"],
        "target_tissue": target_tissue,
        "target_tissue_label": _TISSUE_LABELS[target_tissue],
        "enzyme_ic50_nm": round(enzyme_ic50_nm, 2),
        "substrate_km_ratio": round(substrate_km_ratio, 2),
        "application_mode": application_mode,
        "spray_rate_g_ha": round(spray_rate_g_ha, 1),
        "adjuvant": adjuvant,
        "rain_event_hr": rain_event_hr,
        "overall_translation_score": overall_score,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "primary_bottleneck_id": primary_bottleneck["id"],
        "primary_bottleneck_label": primary_bottleneck["chemist_title"],
        "primary_bottleneck_plain": primary_bottleneck["plain_title"],
        "barriers": barriers,
        "waterfall_steps": waterfall_steps,
        "subcellular": subcell,
        "plant_metabolism": active_met,
        "pro_herbicide_spray": pro_info,
        "pro_ester_comparison": pro_ester_comparison,
        "occupancy_metrics": occ_metrics,
        "layperson_story": layperson_story,
        "chemist_summary": chemist_summary,
        "remediation_actions": remediation_actions,
        "lead_lab_objective": lead_lab_objective,
    }


# ---------------------------------------------------------------------------
# Curated In Vitro -> In Planta Benchmark Case Studies & Paired Gap Analyzer
# ---------------------------------------------------------------------------

CURATED_TRANSLATION_BENCHMARKS: List[Dict[str, Any]] = [
    {
        "name": "2,4-D Ethyl Ester (Pro-Herbicide)",
        "smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl",
        "enzyme_pic50": 5.8,
        "plant_ped50": 7.4,
        "mechanism_tag": "Pro-Ester Bioactivation",
        "target_compartment": "cytosol",
        "lesson_plain": "Weak in a test tube before the ester cap comes off, but slips straight through waxy leaves and unlocks 2,4-D acid inside.",
    },
    {
        "name": "2,4-D (Free Weak Acid)",
        "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
        "enzyme_pic50": 7.6,
        "plant_ped50": 7.1,
        "mechanism_tag": "Acid-Trapped Systemic",
        "target_compartment": "cytosol",
        "lesson_plain": "Slightly slower leaf entry than the ester, then rides the phloem highway to growing roots cleanly.",
    },
    {
        "name": "Mesotrione (HPPD Triketone)",
        "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        "enzyme_pic50": 8.2,
        "plant_ped50": 7.7,
        "mechanism_tag": "Chloroplast Stroma Acid",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "Balances leaf uptake with weak-acid concentration inside the chloroplast where HPPD lives.",
    },
    {
        "name": "Quizalofop-P-ethyl (ACCase Ester)",
        "smiles": "CCOC(=O)C(C)Oc1ccc(Oc2cnc3cc(Cl)ccc3n2)cc1",
        "enzyme_pic50": 6.1,
        "plant_ped50": 7.8,
        "mechanism_tag": "Pro-Ester Bioactivation",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "Classic grass pro-herbicide: foliar ester penetrates rapidly, then plant carboxylesterases liberate the potent plastidic ACCase inhibitor.",
    },
    {
        "name": "Bentazon (Weak Acid PSII)",
        "smiles": "CC(C)N1S(=O)(=O)Nc2ccccc2C1=O",
        "enzyme_pic50": 7.8,
        "plant_ped50": 7.3,
        "mechanism_tag": "Balanced Contact Acid",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "Clean metabolic stability and compact polarity allow efficient chloroplast translation.",
    },
    {
        "name": "Basic Amine Target Analog (Vacuole Trap)",
        "smiles": "CN(C)CCOc1ccc(-c2nc3ccccc3[nH]2)cc1",
        "enzyme_pic50": 8.1,
        "plant_ped50": 5.2,
        "mechanism_tag": "Vacuolar Base Trap",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "Potent on purified enzyme, but its basic amine tail locks >85% inside the acidic plant vacuole waste sac away from the chloroplast.",
    },
    {
        "name": "High-LogP Wax-Locked Inhibitor",
        "smiles": "CCCCCCCCOc1ccc(Oc2ccc(C(F)(F)F)cc2Cl)cc1",
        "enzyme_pic50": 8.3,
        "plant_ped50": 5.1,
        "mechanism_tag": "Cuticular Wax Lock-Up",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "So greasy (cLogP > 6) that it dissolves permanently into the outer leaf wax and barely enters watery plant cells.",
    },
    {
        "name": "GST/UGT-Labile Chloro-Phenol Analog",
        "smiles": "Oc1ccc(Cl)c(NC(=O)CCl)c1",
        "enzyme_pic50": 7.9,
        "plant_ped50": 5.0,
        "mechanism_tag": "Rapid Plant Detox (GST+UGT)",
        "target_compartment": "chloroplast_stroma",
        "lesson_plain": "Unmasked phenol + reactive chloroacetamide trigger both sugar-tagging (UGT) and glutathione (GST) cleanup in <2 hours.",
    },
]


def get_translation_benchmarks() -> List[Dict[str, Any]]:
    return [dict(item) for item in CURATED_TRANSLATION_BENCHMARKS]


def _safe_pearson(x: List[float], y: List[float]) -> float:
    if len(x) < 3 or len(x) != len(y):
        return 0.0
    ax = np.asarray(x, dtype=float)
    ay = np.asarray(y, dtype=float)
    if np.std(ax) < 1e-8 or np.std(ay) < 1e-8:
        return 0.0
    corr = float(np.corrcoef(ax, ay)[0, 1])
    if math.isnan(corr) or math.isinf(corr):
        return 0.0
    return round(corr, 3)


def analyze_translation_gap_series(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Correlate paired enzyme pIC50 vs. whole-plant pED50 drop-off against the 6 mechanistic barriers."""
    rows_in = payload.get("rows") or []
    target_compartment = str(payload.get("target_compartment") or "chloroplast_stroma").strip().lower()
    target_tissue = str(payload.get("target_tissue") or "meristem_systemic").strip().lower()
    application_mode = str(payload.get("application_mode") or "foliar_spray").strip().lower()

    evaluated: List[Dict[str, Any]] = []
    errors: List[str] = []

    for idx, item in enumerate(rows_in, start=1):
        smi = str(item.get("smiles") or "").strip()
        if not smi:
            continue
        cname = str(item.get("name") or f"Compound {idx}").strip()
        try:
            enz_p = float(item.get("enzyme_pic50"))
            plant_p = float(item.get("plant_ped50"))
        except (TypeError, ValueError):
            errors.append(f"Row {idx} ({cname}): invalid enzyme_pic50 or plant_ped50.")
            continue

        ic50_nm = 10.0 ** (9.0 - max(2.0, min(12.0, enz_p)))
        try:
            diag = diagnose_in_vitro_to_plant(
                {
                    "smiles": smi,
                    "name": cname,
                    "enzyme_ic50_nm": ic50_nm,
                    "target_compartment": target_compartment,
                    "target_tissue": target_tissue,
                    "application_mode": application_mode,
                    "include_pro_ester_comparison": False,
                }
            )
        except Exception as exc:
            errors.append(f"Row {idx} ({cname}): {exc}")
            continue

        dropoff_delta = round(enz_p - plant_p, 2)
        prof = compute_full_rdkit_profile(smi, name=cname, domain_profile="agro_herbicide")
        barrier_map = {b["id"]: b["score"] for b in diag["barriers"]}
        evaluated.append(
            {
                "name": diag["name"],
                "canonical_smiles": diag["canonical_smiles"],
                "enzyme_pic50": round(enz_p, 2),
                "plant_ped50": round(plant_p, 2),
                "dropoff_delta": dropoff_delta,
                "overall_translation_score": diag["overall_translation_score"],
                "verdict": diag["verdict"],
                "primary_bottleneck_id": diag["primary_bottleneck_id"],
                "primary_bottleneck_label": diag["primary_bottleneck_label"],
                "primary_bottleneck_plain": diag["primary_bottleneck_plain"],
                "clogp": prof["descriptors"]["clogp"],
                "plant_half_life_hr": diag["plant_metabolism"]["plant_half_life_hr"],
                "vacuole_sink_pct": diag["subcellular"]["vacuole_sink_pct"],
                "pro_herbicide_detected": bool(diag["pro_herbicide_spray"]["detected"]),
                "barrier_scores": barrier_map,
            }
        )

    if len(evaluated) < 3:
        raise ValueError(errors[0] if errors else "Supply at least 3 valid paired enzyme/plant compounds.")

    dropoffs = [float(r["dropoff_delta"]) for r in evaluated]
    mean_dropoff = round(sum(dropoffs) / len(dropoffs), 2)

    # Correlate each barrier's PENALTY (100 - score) against translation drop-off delta
    barrier_meta = [
        ("surface_crystal", "Surface & Crystallinity", "1. Surface Loss & Crystal Lock-Up"),
        ("cuticle_entry", "Cuticular Penetration / Wax Trap", "2. Leaf Wax Trapping / Polar Bounce"),
        ("vascular_delivery", "Vascular Delivery (Phloem/Xylem)", "3. Wrong Plant Highway (Phloem/Xylem)"),
        ("subcellular_organelle", "Subcellular Organelle / Vacuole Trap", "4. Vacuole Waste-Sac Trap"),
        ("plant_metabolism", "Plant Xenobiotic Detox (CYP/GST/UGT)", "5. Plant Enzyme Cleanup (Detox)"),
        ("target_occupancy", "Target Occupancy vs. [S]/Km", "6. Outgunned at Target Enzyme"),
    ]

    correlations: List[Dict[str, Any]] = []
    for bid, chem_lbl, plain_lbl in barrier_meta:
        penalties = [100.0 - float(r["barrier_scores"].get(bid, 50.0)) for r in evaluated]
        scores = [float(r["barrier_scores"].get(bid, 50.0)) for r in evaluated]
        r_val = _safe_pearson(penalties, dropoffs)
        mean_sc = round(sum(scores) / len(scores), 1)
        if r_val >= 0.45:
            interp = "Strong driver of potency drop-off across this series"
        elif r_val >= 0.2:
            interp = "Moderate contributor to series translation loss"
        else:
            interp = "Weak or non-limiting across these analogs"
        correlations.append(
            {
                "barrier_id": bid,
                "label": chem_lbl,
                "plain_label": plain_lbl,
                "pearson_r": r_val,
                "mean_score": mean_sc,
                "interpretation": interp,
            }
        )

    correlations.sort(key=lambda x: x["pearson_r"], reverse=True)
    top_driver = correlations[0]

    worst_row = max(evaluated, key=lambda r: r["dropoff_delta"])
    best_row = min(evaluated, key=lambda r: r["dropoff_delta"])

    plain_finding = (
        f"Across these {len(evaluated)} compounds, molecules lose an average of {mean_dropoff:+.2f} log units moving from test tube to whole plant. "
        f"The #1 pattern explaining why winners beat losers here is '{top_driver['plain_label']}' (correlation r = {top_driver['pearson_r']:.2f}). "
        f"Largest gap: {worst_row['name']} ({worst_row['dropoff_delta']:+.2f}); best retention/activation: {best_row['name']} ({best_row['dropoff_delta']:+.2f})."
    )
    chemist_finding = (
        f"Mean Delta-p (pIC50 - pED50) = {mean_dropoff:+.2f} (n={len(evaluated)}). "
        f"Top series drop-off correlate: {top_driver['label']} (Pearson r={top_driver['pearson_r']:.3f}, mean barrier score={top_driver['mean_score']:.1f}/100)."
    )

    return {
        "n_compounds": len(evaluated),
        "target_compartment": target_compartment,
        "mean_dropoff_delta": mean_dropoff,
        "top_driver_id": top_driver["barrier_id"],
        "top_driver_label": top_driver["label"],
        "plain_english_finding": plain_finding,
        "chemist_finding": chemist_finding,
        "barrier_correlations": correlations,
        "rows": evaluated,
        "errors": errors,
    }
