"""Organic Reactions, Ertl Functional Group Anatomy (IFG), Fukui Reactivity Matchmaker & Quizzes."""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import Descriptors, rdChemReactions, rdMolDescriptors

from .chem import render_svg, standardize_smiles
from .opsin import resolve_iupac_via_opsin
from .quantum import compute_quantum_profile

logger = logging.getLogger(__name__)

# Curated functional group reactivity table (36 motifs) for mapping Ertl IFG fragments & substructure checks
_FG_CATALOG: List[Tuple[str, str, str, str, str, str]] = [
    # (name, smarts, role, pka_note, plain, chem)
    ("Acyl Chloride", "[CX3](=O)Cl", "Electrophile (Strong)", "N/A (hydrolyzes)", "Super-reactive carbonyl—reacts rapidly with amines or alcohols even at room temperature.", "Highly electrophilic acid chloride R-COCl; undergoes rapid Schotten–Baumann acylation."),
    ("Sulfonyl Chloride", "[SX4](=O)(=O)Cl", "Electrophile (Sulfonylating)", "N/A (hydrolyzes)", "Reactive SO2–Cl group that snaps cleanly onto amines to build sulfonamides or sulfa drugs.", "R-SO2Cl electrophile yielding stable tetrahedral sulfonamide/sulfonate linkages."),
    ("Isocyanate", "[NX2]=[CX2]=[OX1]", "Electrophile", "N/A", "Cumulated N=C=O carbon eagerly snaps onto amines or alcohols to build ureas or carbamates.", "R–N=C=O central sp carbon undergoes 100% atom-economic addition with NuH."),
    ("Isothiocyanate", "[NX2]=[CX2]=[SX1]", "Electrophile", "N/A", "Sulfur cousin of isocyanate—couples cleanly with amines at room temperature to give thioureas.", "R–N=C=S undergoes 100% atom-economic nucleophilic addition with amines."),
    ("Anhydride", "[CX3](=O)O[CX3](=O)", "Electrophile", "N/A", "Activated double-carbonyl group that acetylates amines and alcohols cleanly.", "Symmetrical/cyclic acylating electrophile yielding RCOOH leaving group."),
    ("Epoxide", "C1OC1", "Electrophile (Strained Ring)", "N/A", "Tight 3-membered oxygen triangle eager to pop open when attacked by a nucleophile.", "27 kcal/mol ring-strain relief drives regioselective SN2 ring opening."),
    ("Carboxylic Acid", "[CX3](=O)[OX2H1]", "Acidic H / Electrophile Partner", "pKa ~4.2–4.8", "Gives up an acidic H⁺ easily in base, or couples with amines (using HATU/EDC) to form amides.", "R-COOH: acidic proton (pKa ~4.5); couples via active ester or Fischer esterification."),
    ("Aldehyde", "[CX3H1](=O)[#6]", "Electrophile", "N/A (α-H ~17)", "Exposed carbonyl carbon—very reactive toward nucleophiles, reductions, and reductive amination.", "Terminal R-CHO carbonyl: high electrophilicity (less sterically hindered than ketones)."),
    ("Ketone", "[#6][CX3](=O)[#6]", "Electrophile", "N/A (α-H ~20)", "Central C=O double bond reacts with hydrides (NaBH4) and amines under reductive conditions.", "R2C=O carbonyl electrophile; α-hydrogens can also form nucleophilic enolates."),
    ("Ester", "[#6][CX3](=O)[OX2][#6]", "Electrophile (Hydrolyzable)", "N/A", "Pleasant-smelling or prodrug linkage that can be cleaved back to acid + alcohol with base.", "R-COOR': moderate acyl electrophile; saponifies to carboxylate + alcohol."),
    ("Carbamate", "[NX3][CX3](=O)[OX2][#6]", "Protected / Linker Motif", "pKa ~15", "Hybrid ester–amide carbonate linker common in prodrugs, carbamate insecticides, and Boc groups.", "R-NH-C(=O)OR': metabolically tunable linker or acid/base-cleavable protecting group."),
    ("Boc Protecting Group", "[NX3][CX3](=O)OC(C)(C)C", "Acid-Labile N-Protection", "TFA-cleavable", "Shields an amine during harsh steps and peels off cleanly into gas (CO2 + isobutene) with TFA acid.", "tert-Butyloxycarbonyl carbamate: bench-stable N-mask removed cleanly with TFA/HCl."),
    ("Urea / Thiourea", "[NX3][CX3](=[O,S])[NX3]", "Dual H-Bond Donor/Acceptor", "Neutral", "Rigid bidentate hydrogen-bonding linker prized in kinase inhibitors, agro herbicides, and anions.", "N,N'-disubstituted (thio)urea: strong planar HBD motif with low conformational entropy."),
    ("Amide", "[CX3](=O)[NX3]", "Resonance-Stabilized Link", "pKa ~15 (NH)", "Rock-solid peptide/amide bond—unreactive compared to esters and acid chlorides.", "Resonance-stabilized amide linkage; nitrogen lone pair is delocalized and non-nucleophilic."),
    ("Imine / Schiff Base", "[CX3;!$(C(=O))](=[NX2][#6])[#6]", "Dynamic C=N Electrophile", "pKaH ~5–7", "Reversible C=N double bond intermediate in reductive amination and dynamic covalent chemistry.", "R2C=NR': acid-activated electrophilic iminium precursor reduced selectively by NaBH(OAc)3."),
    ("Hydrazone", "[CX3]=[NX2][NX3]", "Reversible C=N Linker", "Context-dependent", "Condensation linkage of aldehydes/ketones with hydrazides (important in bioconjugation & ADCs).", "C=N–NH– acyl/arylhydrazone: acid-labile reversible bioconjugation handle."),
    ("Primary / Secondary Amine", "[NX3;H2,H1;!$(NC=O);!$(NS=O);!$(N[a])]", "Nucleophile (Strong) & Base", "pKaH ~9.8–10.6", "Nitrogen lone pair readily attacks carbonyls, acyl chlorides, and alkyl halides.", "Aliphatic primary/secondary amine: strong nucleophilic N lone pair (unless protonated)."),
    ("Aniline (Aryl Amine)", "[NX3;H2,H1;!$(NC=O);!$(NS=O)][a]", "Nucleophile (Mild)", "pKaH ~4.6", "Aromatic amine—milder nucleophile than aliphatic amines, still couples cleanly with acyl chlorides/acids.", "Aryl-NH2/R: resonance into ring attenuates nucleophilicity & lowers pKaH (~4.6)."),
    ("Phenol", "[OX2H1][a]", "Nucleophile & Weak Acid", "pKa ~9.8–10.0", "Aromatic -OH group; loses H⁺ in mild base (K2CO3) to become a phenoxide nucleophile.", "Ar-OH: acidic phenol; deprotonates with K2CO3 for Williamson ether synthesis & acylation."),
    ("Aliphatic Alcohol", "[OX2H1][CX4]", "Nucleophile", "pKa ~15–17", "Acts as a nucleophile in esterifications and Williamson ether syntheses, or oxidizes to C=O.", "R-OH: nucleophilic oxygen; oxidizes cleanly (DMP/Swern) to aldehyde or ketone."),
    ("Thiol (-SH)", "[SX2H1][#6]", "Soft Nucleophile", "pKa ~8–10", "Sulfur analog of alcohol—soft, super-nucleophilic in Michael/SN2 reactions and prone to disulfide air oxidation.", "R-SH: highly polarizable soft nucleophile (high HOMO, rapid Michael/SN2 addition)."),
    ("Thioether / Sulfide", "[#6][SX2H0][#6]", "Soft Donor / Oxidation Handle", "Neutral", "Bridging sulfur atom susceptible to CYP oxidation into sulfoxide/sulfone.", "R–S–R': metabolically soft linker; oxidizes stepwise to S(=O) and SO2."),
    ("Sulfoxide (-S(=O)-)", "[#6][SX3](=O)[#6]", "Polar Chiral S=O", "Neutral", "Steep dipole S=O bond boosting water solubility dramatically and creating a pyramidal chiral center.", "Chiral tetrahedral/pyramidal sulfoxide; strong H-bond acceptor lowering cLogP."),
    ("Sulfone (-SO2-)", "[#6][SX4](=O)(=O)[#6]", "Polar EWG Linker", "Neutral", "Very sturdy, strongly electron-withdrawing tetrahedral SO2 bridge resistant to oxidation.", "Metabolically robust –SO2– EWG activating ortho/para halides toward SNAr."),
    ("Sulfonamide", "[SX4](=O)(=O)[NX3]", "Acidic NH Linker", "pKa ~9.5–10.5", "Stable sulfonamide drug/agro linker whose N–H proton can hydrogen-bond or deprotonate.", "R-SO2NR'H: tetrahedral H-bond donor/acceptor isostere of carboxylic acids."),
    ("Phosphonate / Phosphate", "[PX4](=O)([OX2])[OX2]", "Polyprotic Chelator / P=O", "pKa1 ~2, pKa2 ~6.7", "Strongly polar phosphorus–oxygen headgroup found in systemic herbicides (Glyphosate) and prodrugs.", "Tetrahedral P(V) oxoacid/ester motif; strongly hydrophilic and Ca/Fe coordinating."),
    ("Alkyl Halide (Cl/Br/I)", "[CX4][Cl,Br,I]", "Electrophile (SN2 Leaving Group)", "N/A", "Carbon attached to Cl/Br/I is primed to get kicked out by an incoming nucleophile (SN2).", "Primary/benzylic R-X electrophile undergoing SN2 substitution with amines or alkoxides."),
    ("Aryl Halide (Br/I/Cl)", "[a][Cl,Br,I]", "Cross-Coupling Partner", "N/A", "Does NOT undergo regular SN2, but pairs cleanly with boronic acids under Pd catalysis (Suzuki).", "Ar-X oxidative-addition partner for Pd-catalyzed Suzuki/Buchwald/Sonogashira/Heck couplings."),
    ("Boronic Acid / Ester", "[#6][BX3]([OX2])[OX2]", "Transmetalation Nucleophile", "pKa ~8.8", "Organoboron partner that swaps its carbon onto an aryl halide in Suzuki cross-coupling.", "R-B(OH)2/OR2: green, bench-stable nucleophile equivalent for Suzuki C(sp2)–C coupling."),
    ("Organic Azide", "[#6]-[NX2]=[N+]=[N-]", "1,3-Dipole (Click Partner)", "N/A", "Snaps irreversibly onto terminal alkynes with copper to form a 1,2,3-triazole ring.", "R-N3 1,3-dipole for bioorthogonal CuAAC azide-alkyne cycloaddition."),
    ("Terminal Alkyne", "[CX2H1]#[CX2]", "Click Partner / Weak Acid", "pKa ~25", "Triple-bond tip reactive in CuAAC 'Click' chemistry and Sonogashira couplings.", "HC≡C-R: 1,3-dipolarophile for CuAAC click triazole formation and C(sp2)–C(sp) coupling."),
    ("Conjugated 1,3-Diene", "[CX3;!a]=[CX3;!a]-[CX3;!a]=[CX3;!a]", "Diels–Alder Diene", "N/A", "Four alternating double-bond carbons ready to snap shut into a 6-membered ring (100% atom economy).", "4π electron Diels–Alder diene undergoing concerted [4+2] cycloaddition."),
    ("Alkene", "[CX3;!a]=[CX3;!a]", "π-Bond / Dienophile", "N/A", "Electron-rich double bond that reacts in cycloadditions, epoxidations, or hydrogenations.", "C=C alkene π bond (electron-poor alkenes act as potent Diels–Alder/Michael acceptors)."),
    ("Nitro Group", "[$([NX3](=O)=O),$([NX3+](=O)[O-])]", "Strong Electron-Withdrawer", "N/A", "Pulls electrons strongly out of rings and can be reduced cleanly to an -NH2 aniline.", "–NO2 inductive/resonance EWG activating SNAr and reducing to Ar-NH2 via Pd/C + H2."),
    ("Nitrile", "[CX2]#[NX1]", "Electron-Withdrawer / Masked Acid", "N/A", "Compact C≡N triple bond; resists mild base yet hydrolyzes or reduces cleanly when pushed.", "R-C≡N polar aprotic/bioisosteric EWG; hydrolyzable to amide/carboxylic acid."),
    ("Trifluoromethyl (-CF3)", "[CX4](F)(F)F", "Metabolic Block / Lipophilic EWG", "N/A", "Shields soft aromatic sites against CYP metabolism while sharply boosting membrane permeability.", "Inductive sigma-EWG blocking oxidative hydroxylation and modulating pKa of neighbors."),
]

_COMPILED_FG = [(n, Chem.MolFromSmarts(s), r, pka, pl, ch) for n, s, r, pka, pl, ch in _FG_CATALOG if Chem.MolFromSmarts(s) is not None]


def _extract_ertl_ifg_islands(mol: Chem.Mol) -> List[Dict[str, Any]]:
    """Pure RDKit implementation of Peter Ertl's Identify Functional Groups (IFG) algorithm."""
    marked: set[int] = set()

    for atom in mol.GetAtoms():
        idx = atom.GetIdx()
        sym = atom.GetSymbol()
        if sym not in ("C", "H"):
            marked.add(idx)
            for nb in atom.GetNeighbors():
                if nb.GetSymbol() == "C":
                    bond = mol.GetBondBetweenAtoms(idx, nb.GetIdx())
                    if nb.GetIsAromatic():
                        if not atom.GetIsAromatic():
                            marked.add(idx)
                    elif bond and bond.GetBondTypeAsDouble() >= 1.9:
                        marked.add(nb.GetIdx())
                    elif any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() != "C" for b in nb.GetBonds()):
                        marked.add(nb.GetIdx())
        else:
            if not atom.GetIsAromatic():
                for bond in atom.GetBonds():
                    other = bond.GetOtherAtom(atom)
                    if other.GetSymbol() == "C" and bond.GetBondTypeAsDouble() >= 1.9:
                        marked.add(idx)
                        marked.add(other.GetIdx())

    visited: set[int] = set()
    islands: List[Dict[str, Any]] = []
    for start in sorted(marked):
        if start in visited:
            continue
        comp: List[int] = []
        stack = [start]
        visited.add(start)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for nb in mol.GetAtomWithIdx(cur).GetNeighbors():
                ni = nb.GetIdx()
                if ni in marked and ni not in visited:
                    visited.add(ni)
                    stack.append(ni)
        comp.sort()
        try:
            frag_smi = Chem.MolFragmentToSmiles(mol, atomsToUse=comp, canonical=True)
        except Exception:
            frag_smi = "".join(mol.GetAtomWithIdx(i).GetSymbol() for i in comp)
        islands.append({"atom_indices": comp, "ifg_smiles": frag_smi})
    return islands


def analyze_functional_groups(smiles: str, name: str = "") -> Dict[str, Any]:
    """Decompose a molecule via Ertl IFG + organic reactivity classification."""
    mol, canon, inchikey, formula = standardize_smiles(smiles)
    svg = render_svg(mol, width=420, height=260)
    ifg_islands = _extract_ertl_ifg_islands(mol)

    groups: List[Dict[str, Any]] = []
    seen_atom_sets: set[Tuple[int, ...]] = set()
    roles_found: List[str] = []

    for g_name, pat, role, pka_note, plain, chem in _COMPILED_FG:
        matches = mol.GetSubstructMatches(pat)
        if not matches:
            continue
        for tup in matches:
            key = tuple(sorted(tup))
            if key in seen_atom_sets:
                continue
            seen_atom_sets.add(key)
            ifg_label = Chem.MolFragmentToSmiles(mol, atomsToUse=list(key), canonical=True)
            for isl in ifg_islands:
                if set(key).issubset(set(isl["atom_indices"])) or set(isl["atom_indices"]).issubset(set(key)):
                    ifg_label = isl["ifg_smiles"]
                    break
            groups.append({
                "group_name": g_name,
                "ifg_smiles": ifg_label,
                "electronic_role": role,
                "pka_note": pka_note,
                "atom_indices": list(key),
                "plain_english": plain,
                "chemist_detail": chem,
            })
            if role not in roles_found:
                roles_found.append(role)

    covered_atoms = {i for g in groups for i in g["atom_indices"]}
    for isl in ifg_islands:
        if not set(isl["atom_indices"]).issubset(covered_atoms):
            groups.append({
                "group_name": f"Hetero / π Motif ({isl['ifg_smiles']})",
                "ifg_smiles": isl["ifg_smiles"],
                "electronic_role": "Heteroatom / π Motif",
                "pka_note": "Context-dependent",
                "atom_indices": isl["atom_indices"],
                "plain_english": f"Connected reactive heteroatom/multiple-bond island ({isl['ifg_smiles']}) identified by Ertl IFG.",
                "chemist_detail": f"Unclassified Ertl IFG substructure '{isl['ifg_smiles']}' spanning atoms {[i+1 for i in isl['atom_indices']]}.",
            })

    warnings: List[str] = []
    g_names = {g["group_name"] for g in groups}
    if "Carboxylic Acid" in g_names and ("Primary / Secondary Amine" in g_names or "Aniline (Aryl Amine)" in g_names):
        warnings.append("Both –COOH and free –NH present: peptide coupling requires Boc/Fmoc N-protection to avoid self-polymerization.")
    if "Phenol" in g_names and ("Acyl Chloride" in g_names or "Sulfonyl Chloride" in g_names):
        warnings.append("Reactive phenol –OH alongside acyl/sulfonyl chloride risks self-esterification/oligomerization.")
    if "Primary / Secondary Amine" in g_names and "Alkyl Halide (Cl/Br/I)" in g_names:
        warnings.append("Amine + alkyl halide on the same molecule can undergo fast intramolecular cyclization or self-alkylation.")
    if "Aldehyde" in g_names and ("Primary / Secondary Amine" in g_names or "Aniline (Aryl Amine)" in g_names):
        warnings.append("Aldehyde and free amine on the same scaffold risk spontaneous intra/intermolecular imine polymerization.")
    if "Thiol (-SH)" in g_names:
        warnings.append("Free thiol (–SH) can oxidize in air to disulfides or poison late-transition-metal catalysts (Pd/Cu).")
    if "Boc Protecting Group" in g_names:
        warnings.append("Acid-labile Boc carbamate present: keep pH > 2 until intentional TFA/HCl deprotection.")

    return {
        "name": (name or "").strip() or formula,
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "formula": formula,
        "svg": svg,
        "ifg_count": len(ifg_islands),
        "groups": groups,
        "primary_roles": roles_found,
        "protecting_group_warnings": warnings,
    }


class _RxnTemplate:
    def __init__(
        self,
        rxn_id: str,
        name: str,
        category: str,
        smarts: str,
        conditions: str,
        reagent_mw_extra: float,
        byproduct_label: str,
        plain: str,
        chemist: str,
        arity: int = 2,
        example_a: str = "",
        example_name_a: str = "",
        example_b: str = "",
        example_name_b: str = "",
    ):
        self.id = rxn_id
        self.name = name
        self.category = category
        self.smarts = smarts
        self.rxn = rdChemReactions.ReactionFromSmarts(smarts)
        self.conditions = conditions
        self.reagent_mw_extra = reagent_mw_extra
        self.byproduct_label = byproduct_label
        self.plain = plain
        self.chemist = chemist
        self.arity = arity
        self.example_a = example_a
        self.example_name_a = example_name_a
        self.example_b = example_b
        self.example_name_b = example_name_b


REACTION_TEMPLATES: List[_RxnTemplate] = [
    _RxnTemplate(
        "amide_coupling",
        "Amide Coupling (Peptide Bond Formation)",
        "Acylation & Amides",
        "[C:1](=[O:2])[OH].[N;H2,H1;!$(NC=O):3]>>[C:1](=[O:2])[N:3]",
        "HATU or EDC/HOBt, DIPEA, DMF (r.t.)",
        0.0,
        "H₂O (+ coupling urea waste if stoichiometric)",
        "Snaps a carboxylic acid and an amine together into a rock-solid amide bond by releasing water.",
        "Dehydrative amidation R-COOH + HNR'₂ → R-CONR'₂ (+ H₂O).",
        arity=2,
        example_a="O=C(O)c1ccccc1",
        example_name_a="Benzoic Acid",
        example_b="CCN",
        example_name_b="Ethylamine",
    ),
    _RxnTemplate(
        "schotten_baumann",
        "Schotten–Baumann Acylation (Acyl Chloride)",
        "Acylation & Amides",
        "[C:1](=[O:2])Cl.[N,O;H2,H1;!$(NC=O);!$(OC=O):3]>>[C:1](=[O:2])[N,O:3]",
        "Et₃N or aqueous NaOH, CH₂Cl₂ (0 °C → r.t.)",
        0.0,
        "HCl (neutralized by Et₃N)",
        "Hyper-reactive acyl chloride attacks an amine or alcohol immediately to forge an amide or ester.",
        "Nucleophilic acyl substitution via tetrahedral intermediate releasing Cl⁻.",
        arity=2,
        example_a="O=C(O)c1ccccc1O",
        example_name_a="Salicylic Acid",
        example_b="CC(=O)Cl",
        example_name_b="Acetyl Chloride",
    ),
    _RxnTemplate(
        "anhydride_acylation",
        "Acetic Anhydride Chemoselective N-Acylation",
        "Acylation & Amides",
        "[C:1](=[O:2])[OX2][C](=O)[#6].[N;H2,H1;!$(NC=O):3]>>[C:1](=[O:2])[N:3]",
        "Et₃N or H₂O/EtOH (r.t. → 50 °C)",
        0.0,
        "Acetic acid (CH₃COOH)",
        "Mild anhydride selectively acetylates amines (even in the presence of phenols!) without corrosive HCl gas.",
        "Chemoselective nucleophilic N-acetylation (e.g., 4-aminophenol → Paracetamol).",
        arity=2,
        example_a="Nc1ccc(O)cc1",
        example_name_a="4-Aminophenol",
        example_b="CC(=O)OC(C)=O",
        example_name_b="Acetic Anhydride",
    ),
    _RxnTemplate(
        "sulfonamide_coupling",
        "Sulfonamide Coupling (Sulfonyl Chloride + Amine)",
        "Acylation & Amides",
        "[SX4:1](=[O:2])(=[O:3])Cl.[N;H2,H1;!$(NC=O);!$(NS=O):4]>>[SX4:1](=[O:2])(=[O:3])[N:4]",
        "Et₃N or pyridine, CH₂Cl₂ (0 °C → r.t.)",
        0.0,
        "HCl (captured by base)",
        "Reacts a sulfonyl chloride with a primary/secondary amine to forge the classic 'sulfa drug' SO2–N core.",
        "Sulfonyl transfer R-SO₂Cl + HNR'₂ → R-SO₂NR'₂ (+ HCl).",
        arity=2,
        example_a="Cc1ccc(S(=O)(=O)Cl)cc1",
        example_name_a="Tosyl Chloride",
        example_b="CCN",
        example_name_b="Ethylamine",
    ),
    _RxnTemplate(
        "fischer_esterification",
        "Fischer Esterification",
        "Acylation & Amides",
        "[C:1](=[O:2])[OH].[OX2H1;!$(OC=O);!$(Oa):3]>>[C:1](=[O:2])[O:3]",
        "cat. H₂SO₄ or HCl, reflux (remove H₂O)",
        0.0,
        "H₂O (benign)",
        "Cooks a carboxylic acid and an alcohol with acid catalyst to make a fruity-smelling ester and water.",
        "Acid-catalyzed acyl substitution R-COOH + R'OH ⇌ R-COOR' + H₂O.",
        arity=2,
        example_a="CC(=O)O",
        example_name_a="Acetic Acid",
        example_b="OCCc1ccccc1",
        example_name_b="2-Phenylethanol",
    ),
    _RxnTemplate(
        "sn2_williamson",
        "Williamson Ether Synthesis (SN2)",
        "Substitution (SN2/SNAr)",
        "[OX2H1;!$(OC=O):1].[CX4:2][Cl,Br,I]>>[O:1][C:2]",
        "K₂CO₃ or NaH, DMF or acetone (50–80 °C)",
        0.0,
        "HX / halide salt",
        "Base pulls off an –OH proton so oxygen kicks out a halogen atom on a saturated carbon in one backside step.",
        "Concerted SN2 O-alkylation of alkoxide/phenoxide onto primary/benzylic R-X.",
        arity=2,
        example_a="Oc1ccc(Cl)cc1Cl",
        example_name_a="2,4-Dichlorophenol",
        example_b="CCOC(=O)CBr",
        example_name_b="Ethyl Bromoacetate",
    ),
    _RxnTemplate(
        "n_alkylation",
        "Amine N-Alkylation (SN2)",
        "Substitution (SN2/SNAr)",
        "[N;H2,H1;!$(NC=O):1].[CX4:2][Cl,Br,I]>>[N:1][C:2]",
        "K₂CO₃ or Et₃N, MeCN (60 °C)",
        0.0,
        "HX / halide salt",
        "Nitrogen's lone pair attacks an alkyl halide carbon from behind, popping off Cl/Br/I to attach a new carbon chain.",
        "SN2 Menshutkin/N-alkylation (watch for over-alkylation with excess R-X).",
        arity=2,
        example_a="C1CNCCN1",
        example_name_a="Piperazine",
        example_b="BrCc1ccccc1",
        example_name_b="Benzyl Bromide",
    ),
    _RxnTemplate(
        "snar_amination",
        "SNAr Nucleophilic Aromatic Substitution",
        "Substitution (SN2/SNAr)",
        "[c;R;$(c([n])):1][F,Cl,Br].[N;H2,H1;!$(NC=O):2]>>[c:1][N:2]",
        "DIPEA or K₂CO₃, NMP / EtOH (80–110 °C)",
        0.0,
        "HF / HCl salt",
        "Electron-poor heteroaryl rings (like chloropyrimidines & pyridines) let amines directly swap out F or Cl without palladium!",
        "Addition–elimination Meisenheimer SNAr on π-deficient 2/4-halopyrimidine/pyridine or nitroaryl ring.",
        arity=2,
        example_a="Clc1ncccn1",
        example_name_a="2-Chloropyrimidine",
        example_b="C1CCOCC1N",
        example_name_b="4-Aminotetrahydropyran",
    ),
    _RxnTemplate(
        "epoxide_ring_opening",
        "Epoxide Aminolysis (Ring Opening)",
        "Addition (100% AE)",
        "[CX4H2:1]1[CX4:2][O:3]1.[N;H2,H1;!$(NC=O):4]>>[N:4][C:1][C:2][O:3]",
        "EtOH or neat (50–70 °C, zero byproduct)",
        0.0,
        "None (100% Atom Economy!)",
        "Nitrogen pops open the strained 3-membered epoxide triangle at the less-crowded CH₂ carbon—forming a 1,2-aminoalcohol with zero waste.",
        "Regioselective anti-SN2 epoxide opening at less-hindered CH₂ via strain relief (~27 kcal/mol); 100% atom economy.",
        arity=2,
        example_a="c1ccc(COCC2CO2)cc1",
        example_name_a="Benzyl Glycidyl Ether",
        example_b="CC(C)N",
        example_name_b="Isopropylamine",
    ),
    _RxnTemplate(
        "suzuki_miyaura",
        "Suzuki–Miyaura Cross-Coupling",
        "Pd Cross-Coupling",
        "[c:1][Cl,Br,I].[c,#6;X3:2][BX3]([OX2])[OX2]>>[c:1][c,#6:2]",
        "Pd(PPh₃)₄ (5 mol%), K₂CO₃, dioxane/H₂O (85 °C)",
        0.0,
        "B(OH)₃ + KX borate salt",
        "Palladium stitches two aromatic rings or alkenes together like molecular Velcro between a halide and a boronic acid.",
        "Pd(0)/Pd(II) oxidative addition → transmetalation → reductive elimination C(sp²)–C bond formation.",
        arity=2,
        example_a="Cc1ccc(Br)cc1",
        example_name_a="4-Bromotoluene",
        example_b="OB(O)c1ccccc1",
        example_name_b="Phenylboronic Acid",
    ),
    _RxnTemplate(
        "buchwald_hartwig",
        "Buchwald–Hartwig C–N Amination",
        "Pd Cross-Coupling",
        "[c:1][Cl,Br,I].[N;H2,H1;!$(NC=O):2]>>[c:1][N:2]",
        "Pd₂(dba)₃ / BrettPhos or RuPhos, NaOt-Bu, Dioxane (95 °C)",
        0.0,
        "HX / NaX halide salt",
        "Unlike normal SN2, Palladium enables an amine to replace a bromine directly on a flat benzene ring—the #1 C–N reaction in pharma.",
        "Pd-catalyzed oxidative addition into Ar–X + amido coordination + C(sp²)–N reductive elimination.",
        arity=2,
        example_a="Brc1ccc(OC)cc1",
        example_name_a="4-Bromoanisole",
        example_b="C1COCCN1",
        example_name_b="Morpholine",
    ),
    _RxnTemplate(
        "sonogashira",
        "Sonogashira Aryl–Alkyne Coupling",
        "Pd Cross-Coupling",
        "[c:1][Br,I].[CX2H1:2]#[CX2:3]>>[c:1][C:2]#[C:3]",
        "PdCl₂(PPh₃)₂ (2 mol%), CuI (4 mol%), Et₃N, THF (50 °C)",
        0.0,
        "Et₃NH⁺ halide salt",
        "Attaches a rigid linear alkyne rod cleanly onto an aromatic bromide or iodide under mild Pd/Cu co-catalysis.",
        "Pd(0)/Cu(I) co-catalyzed sp²–sp cross-coupling installing internal aryl alkynes.",
        arity=2,
        example_a="Fc1ccc(Br)cc1",
        example_name_a="1-Bromo-4-fluorobenzene",
        example_b="C#Cc1ccccc1",
        example_name_b="Phenylacetylene",
    ),
    _RxnTemplate(
        "heck_coupling",
        "Mizoroki–Heck Olefination",
        "Pd Cross-Coupling",
        "[c:1][Br,I].[CX3;H2:2]=[CX3;!a:3]>>[c:1]/[C:2]=[C:3]",
        "Pd(OAc)₂ / P(o-tol)₃, Et₃N, DMF (100 °C)",
        0.0,
        "Et₃NH⁺ Br⁻",
        "Welds an aromatic ring right onto the terminal tip of a double bond—building conjugated styrenes & cinnamates.",
        "Syn migratory insertion of terminal alkene onto Ar–Pd–X followed by β-hydride elimination.",
        arity=2,
        example_a="Ic1ccccc1",
        example_name_a="Iodobenzene",
        example_b="C=CC(=O)OC",
        example_name_b="Methyl Acrylate",
    ),
    _RxnTemplate(
        "reductive_amination",
        "Reductive Amination",
        "Carbonyl & Amines",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1].[N;H2,H1;!$(NC=O):2]>>[C:1][N:2]",
        "NaBH(OAc)₃, AcOH, DCE (r.t.)",
        2.016,
        "H₂O + Borate/Acetate salts",
        "Aldehyde or ketone joins with an amine to make a temporary imine, which NaBH(OAc)3 instantly locks into a single-bond amine.",
        "Acid-promoted iminium condensation + chemoselective NaBH(OAc)₃ hydride reduction.",
        arity=2,
        example_a="O=Cc1ccccc1",
        example_name_a="Benzaldehyde",
        example_b="CCN",
        example_name_b="Ethylamine",
    ),
    _RxnTemplate(
        "imine_condensation",
        "Imine (Schiff Base) Condensation",
        "Carbonyl & Amines",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1].[NX3H2;!$(NC=O):2]>>[C:1]=[N:2]",
        "cat. AcOH or Ti(OiPr)₄, 4Å Mol Sieves, EtOH (r.t.)",
        0.0,
        "H₂O (benign)",
        "A primary amine and aldehyde snap into a reversible C=N double bond by squeezing out one molecule of water.",
        "Reversible nucleophilic carbonyl addition + dehydration yielding RCH=NR' Schiff base.",
        arity=2,
        example_a="O=Cc1ccc(O)cc1",
        example_name_a="4-Hydroxybenzaldehyde",
        example_b="Nc1ccccc1",
        example_name_b="Aniline",
    ),
    _RxnTemplate(
        "aza_michael",
        "Aza-Michael Conjugate Addition",
        "Addition (100% AE)",
        "[CX3;H2,H1;!a:1]=[CX3;!a:2][CX3:3](=[O:4]).[N;H2,H1;!$(NC=O):5]>>[N:5][C:1][C:2][C:3](=[O:4])",
        "EtOH or H₂O (r.t. → 50 °C, zero waste)",
        0.0,
        "None (100% Atom Economy!)",
        "Amine attacks the far β-carbon of an electron-poor α,β-unsaturated carbonyl, snapping into a β-aminocarbonyl with 100% atom economy.",
        "1,4-conjugate nucleophilic addition onto Michael acceptor C=C–C(=O); 100% atom economy.",
        arity=2,
        example_a="C=CC(=O)OC",
        example_name_a="Methyl Acrylate",
        example_b="C1COCCN1",
        example_name_b="Morpholine",
    ),
    _RxnTemplate(
        "diels_alder",
        "Diels–Alder [4+2] Cycloaddition",
        "Pericyclic & Click (100% AE)",
        "[CX3;!a:1]=[CX3;!a:2]-[CX3;!a:3]=[CX3;!a:4].[CX3;!a:5]=[CX3;!a:6]>>[C:1]1[C:2]=[C:3][C:4][C:5][C:6]1",
        "Heat (60–110 °C) or Lewis acid, toluene",
        0.0,
        "None (100% Atom Economy!)",
        "Four carbons of a diene and two carbons of a double bond snap together in a single concerted ring-closing dance—zero waste!",
        "Concerted [4π+2π] pericyclic cycloaddition; suprafacial stereospecific syn addition.",
        arity=2,
        example_a="C=CC=C",
        example_name_a="1,3-Butadiene",
        example_b="C=CC#N",
        example_name_b="Acrylonitrile",
    ),
    _RxnTemplate(
        "cuaac_click",
        "CuAAC 'Click' Azide–Alkyne Cycloaddition",
        "Pericyclic & Click (100% AE)",
        "[#6:1]-[NX2]=[N+]=[N-].[CX2H1:2]#[CX2:3]>>[#6:1]n1nn[c:3][c:2]1",
        "CuSO₄ (5 mol%), Na-ascorbate, t-BuOH/H₂O (r.t.)",
        0.0,
        "None (100% Atom Economy!)",
        "Bioorthogonal 'click' snap: an azide and a terminal alkyne lock cleanly into a 1,4-disubstituted triazole ring at room temperature.",
        "Cu(I)-catalyzed [3+2] Huisgen dipolar cycloaddition forming 1,4-regioisomeric 1,2,3-triazoles.",
        arity=2,
        example_a="Cc1ccc(N=[N+]=[N-])cc1",
        example_name_a="4-Tolyl Azide",
        example_b="C#Cc1ccccc1",
        example_name_b="Phenylacetylene",
    ),
    _RxnTemplate(
        "urea_formation",
        "Isocyanate + Amine Urea Addition",
        "Addition (100% AE)",
        "[#6:1][NX2]=[CX2:2]=[OX1:4].[N;H2,H1;!$(NC=O):3]>>[#6:1][NH][C:2](=[O:4])[N:3]",
        "THF or CH₂Cl₂ (r.t., no byproduct)",
        0.0,
        "None (100% Atom Economy!)",
        "Amine attacks the central carbon of an isocyanate, swallowing all atoms cleanly into a urea with zero waste.",
        "100% atom-economic addition across N=C=O yielding symmetrical/unsymmetrical ureas.",
        arity=2,
        example_a="O=C=Nc1ccc(Cl)cc1",
        example_name_a="4-Chlorophenyl Isocyanate",
        example_b="CCN",
        example_name_b="Ethylamine",
    ),
    _RxnTemplate(
        "carbamate_formation",
        "Isocyanate + Alcohol Carbamate Addition",
        "Addition (100% AE)",
        "[#6:1][NX2]=[CX2:2]=[OX1:4].[OX2H1;!$(OC=O):3]>>[#6:1][NH][C:2](=[O:4])[O:3]",
        "Et₃N or cat. DBTDL, CH₂Cl₂ (r.t. → 40 °C)",
        0.0,
        "None (100% Atom Economy!)",
        "Alcohol adds straight across an isocyanate N=C=O bond to build a carbamate insecticide or prodrug linker with zero waste.",
        "100% atom-economic O-addition across R–N=C=O yielding RNHCOOR' carbamates.",
        arity=2,
        example_a="O=C=NC",
        example_name_a="Methyl Isocyanate",
        example_b="Oc1cccc2ccccc12",
        example_name_b="1-Naphthol",
    ),
    _RxnTemplate(
        "thiourea_formation",
        "Isothiocyanate + Amine Thiourea Addition",
        "Addition (100% AE)",
        "[#6:1][NX2]=[CX2:2]=[SX1:4].[N;H2,H1;!$(NC=O):3]>>[#6:1][NH][C:2](=[S:4])[N:3]",
        "Et₃N, EtOH or MeCN (r.t., zero byproduct)",
        0.0,
        "None (100% Atom Economy!)",
        "Amine clicks cleanly onto an isothiocyanate to synthesize a thiourea—classic organocatalyst and agro motif.",
        "100% atom-economic amine addition onto R–N=C=S.",
        arity=2,
        example_a="S=C=Nc1ccc(Cl)cc1",
        example_name_a="4-Chlorophenyl Isothiocyanate",
        example_b="C1COCCN1",
        example_name_b="Morpholine",
    ),
    _RxnTemplate(
        "aldol_condensation",
        "Aldol Condensation (Enone Formation)",
        "C–C Bond Formation",
        "[CX4;H3,H2:1][CX3:2](=[OX1:3])[#6:4].[CX3H1:5](=[OX1])[#6:6]>>[#6:4][C:2](=[O:3])[C:1]=[C:5][#6:6]",
        "NaOH or EtOH/H₂O (50 °C, -H₂O)",
        0.0,
        "H₂O (benign)",
        "Base creates an enolate next to a carbonyl, which attacks a second aldehyde and loses water to stretch out a conjugated enone.",
        "Base-promoted aldol addition + E1cb dehydration yielding conjugated α,β-unsaturated carbonyl.",
        arity=2,
        example_a="CC(=O)c1ccccc1",
        example_name_a="Acetophenone",
        example_b="O=Cc1ccccc1",
        example_name_b="Benzaldehyde",
    ),
    _RxnTemplate(
        "friedel_crafts_acylation",
        "Friedel–Crafts Aromatic Acylation",
        "C–C Bond Formation",
        "[cH1;R;$(c(c)c):1].[C:2](=[O:3])Cl>>[c:1][C:2](=[O:3])",
        "AlCl₃ (1.1 equiv), CH₂Cl₂ (0 °C → r.t.)",
        0.0,
        "HCl (+ Al-hydroxide workup)",
        "Installs an acyl ketone group directly onto an electron-rich aromatic ring using an acid chloride and AlCl3 Lewis acid.",
        "Electrophilic aromatic acylation via acylium ion [R–C≡O]⁺ onto activated arenes.",
        arity=2,
        example_a="COc1ccccc1",
        example_name_a="Anisole",
        example_b="CC(=O)Cl",
        example_name_b="Acetyl Chloride",
    ),
    _RxnTemplate(
        "wittig_olefination",
        "Wittig Carbonyl Olefination",
        "C–C Bond Formation",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1].[CX3;H2,H1:2]=[PX4](c1ccccc1)(c1ccccc1)c1ccccc1>>[C:1]=[C:2]",
        "THF (0 °C → r.t., drives Ph₃P=O formation)",
        0.0,
        "Triphenylphosphine oxide (Ph₃P=O)",
        "Replaces a carbonyl C=O oxygen cleanly with a C=C double bond carbon—precisely locking alkene geometry.",
        "[2+2] oxaphosphetane cycloaddition + syn-elimination yielding alkene + Ph₃P=O.",
        arity=2,
        example_a="O=Cc1ccc(OC)cc1",
        example_name_a="p-Anisaldehyde",
        example_b="C=P(c1ccccc1)(c1ccccc1)c1ccccc1",
        example_name_b="Methylenetriphenylphosphorane",
    ),
    _RxnTemplate(
        "grignard_addition",
        "Grignard Carbonyl Addition (C–C + Alcohol)",
        "C–C Bond Formation",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1].[#6:2][Mg][Cl,Br,I]>>[C:1]([OH])[#6:2]",
        "Anhydrous THF or Et₂O (0 °C), then NH₄Cl/H₂O",
        0.0,
        "Mg(OH)Br salts upon workup",
        "Super-nucleophilic carbon attached to magnesium attacks a carbonyl carbon, building a new C–C bond and an alcohol.",
        "Polar organometallic RMgX 1,2-addition to aldehyde/ketone yielding secondary/tertiary alcohol.",
        arity=2,
        example_a="O=Cc1ccccc1",
        example_name_a="Benzaldehyde",
        example_b="C[Mg]Br",
        example_name_b="Methylmagnesium Bromide",
    ),
    _RxnTemplate(
        "benzimidazole_synthesis",
        "Phillips–Ladenburg Benzimidazole Cyclization",
        "Heterocycle Synthesis",
        "[c:1]([NH2]):[c:2]([NH2]).[CX3H1:3](=[OX1])[#6:4]>>[c:1]1:[c:2][nH][c:3]([#6:4])n1",
        "Na₂S₂O₅ or air oxidation, DMF/EtOH (80 °C)",
        0.0,
        "H₂O (+ 2H oxidized)",
        "Condenses an ortho-diamine and an aldehyde into a rigid 5,6-fused benzimidazole drug & fungicide ring!",
        "Oxidative cyclo-condensation of o-phenylenediamine with aldehydes to 2-substituted benzimidazoles.",
        arity=2,
        example_a="Nc1ccccc1N",
        example_name_a="o-Phenylenediamine",
        example_b="O=Cc1ccc(Cl)cc1",
        example_name_b="4-Chlorobenzaldehyde",
    ),
    _RxnTemplate(
        "paal_knorr_pyrrole",
        "Paal–Knorr Pyrrole Ring Closure",
        "Heterocycle Synthesis",
        "[#6:1][C:2](=[OX1])[CH2:3][CH2:4][C:5](=[OX1])[#6:6].[NX3H2;!$(NC=O):7]>>[#6:1][c:2]1[cH:3][cH:4][c:5]([#6:6])[n:7]1",
        "cat. AcOH, EtOH or toluene (80 °C)",
        0.0,
        "2 H₂O (benign)",
        "Wraps a 1,4-diketone around a primary amine to snap shut a planar aromatic 5-membered pyrrole ring.",
        "Acid-catalyzed condensation–aromatization yielding 1,2,5-substituted pyrroles.",
        arity=2,
        example_a="CC(=O)CCC(C)=O",
        example_name_a="Acetonylacetone (2,5-Hexanedione)",
        example_b="Nc1ccccc1",
        example_name_b="Aniline",
    ),
    _RxnTemplate(
        "ester_hydrolysis",
        "Ester Saponification / Hydrolysis",
        "Single-Reactant FGI",
        "[#6:1][C:2](=[O:3])[O][#6:4]>>[#6:1][C:2](=[O:3])O.[#6:4]O",
        "LiOH or NaOH, THF/H₂O, then H₃O⁺ workup",
        18.015,
        "None beyond stoichiometric OH⁻ workup",
        "Splits an ester right down the middle with water/base back into a carboxylic acid and an alcohol.",
        "Base-mediated acyl-oxygen B_AC2 cleavage yielding carboxylic acid + alcohol upon acidification.",
        arity=1,
        example_a="CC(=O)Oc1ccccc1C(=O)O",
        example_name_a="Aspirin",
    ),
    _RxnTemplate(
        "nitrile_hydrolysis",
        "Nitrile → Carboxylic Acid Hydrolysis",
        "Single-Reactant FGI",
        "[#6:1][CX2]#[NX1]>>[#6:1]C(=O)O",
        "Aqueous NaOH or H₂SO₄/H₂O (100 °C)",
        36.03,
        "NH₃ / NH₄⁺ salt",
        "Forces water twice across a triple-bonded –C≡N nitrile to unmask a free carboxylic acid.",
        "Exhaustive nitrile hydration via primary amide intermediate yielding R–COOH + NH₃.",
        arity=1,
        example_a="N#Cc1ccc(Cl)cc1",
        example_name_a="4-Chlorobenzonitrile",
    ),
    _RxnTemplate(
        "boc_deprotection",
        "Boc Carbamate Deprotection (TFA)",
        "Single-Reactant FGI",
        "[N:1][C](=O)OC(C)(C)C>>[N:1]",
        "20–50% TFA in CH₂Cl₂ (r.t., 1 h)",
        0.0,
        "CO₂ (g) + Isobutylene (g)",
        "Snips off a bulky Boc protecting group with TFA acid, releasing the free nucleophilic amine plus gases.",
        "Acid-catalyzed tert-butyl cation fragmentation unmasking free R–NH₂ / R₂NH.",
        arity=1,
        example_a="CC(C)(C)OC(=O)N1CCNCC1",
        example_name_a="1-Boc-Piperazine",
    ),
    _RxnTemplate(
        "carbonyl_reduction",
        "NaBH4 Carbonyl Reduction",
        "Single-Reactant FGI",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1]>>[C:1][OH]",
        "NaBH₄, MeOH (0 °C → r.t.)",
        2.016,
        "Borate salts after workup",
        "Delivers hydride (H⁻) to a ketone or aldehyde C=O double bond, converting it smoothly into an –OH alcohol.",
        "Chemoselective nucleophilic hydride reduction of aldehyde/ketone (leaves esters & acids untouched).",
        arity=1,
        example_a="CC(=O)c1ccc(Cl)cc1",
        example_name_a="4-Chloroacetophenone",
    ),
    _RxnTemplate(
        "alcohol_oxidation",
        "Dess–Martin Alcohol Oxidation",
        "Single-Reactant FGI",
        "[CX4;H2,H1:1][OX2H1]>>[C:1]=O",
        "Dess–Martin Periodinane (DMP), CH₂Cl₂ (r.t.)",
        0.0,
        "AcOH + Iodane byproduct (-H₂)",
        "Strips two hydrogens from a primary or secondary –OH alcohol to forge a crisp aldehyde or ketone C=O bond.",
        "Mild neutral hypervalent iodine(V) oxidation of primary/secondary alcohols without over-oxidation.",
        arity=1,
        example_a="OCCc1ccccc1",
        example_name_a="2-Phenylethanol",
    ),
    _RxnTemplate(
        "nitro_reduction",
        "Nitro → Aniline Reduction",
        "Single-Reactant FGI",
        "[c:1][$([NX3](=O)=O),$([NX3+](=O)[O-])]>>[c:1][NH2]",
        "H₂ (1 atm), 10% Pd/C, EtOH (r.t.)",
        6.048,
        "2 H₂O (clean catalytic hydrogenation)",
        "Hydrogen gas over palladium swaps the electron-withdrawing –NO2 group cleanly into a nucleophilic –NH2 aniline.",
        "Catalytic hydrogenation (or Fe/NH₄Cl Béchamp reduction) converting Ar-NO₂ → Ar-NH₂.",
        arity=1,
        example_a="O=[N+]([O-])c1ccc(Cl)cc1",
        example_name_a="1-Chloro-4-nitrobenzene",
    ),
    _RxnTemplate(
        "electrophilic_bromination",
        "Aromatic Electrophilic Bromination",
        "Single-Reactant FGI",
        "[cH1;R:1]>>[c:1]Br",
        "NBS or Br₂ / FeBr₃, CH₂Cl₂ (0 °C → r.t.)",
        159.808,
        "HBr (or succinimide with NBS)",
        "Attaches a bromine handle onto an electron-rich aromatic ring—ready for Suzuki cross-coupling next!",
        "Electrophilic aromatic substitution installing Ar–Br handle.",
        arity=1,
        example_a="COc1ccccc1",
        example_name_a="Anisole",
    ),
    _RxnTemplate(
        "alkene_epoxidation",
        "Prilezhaev Alkene Epoxidation (mCPBA)",
        "Single-Reactant FGI",
        "[CX3;!a:1]=[CX3;!a:2]>>[C:1]1[C:2]O1",
        "mCPBA (1.2 equiv), CH₂Cl₂ (0 °C → r.t.)",
        15.999,
        "3-Chlorobenzoic acid",
        "Transfers an oxygen atom directly onto an alkene double bond in one butterfly step to form a strained 3-membered epoxide.",
        "Concerted peracid epoxidation preserving alkene cis/trans stereochemistry.",
        arity=1,
        example_a="C=Cc1ccccc1",
        example_name_a="Styrene",
    ),
    _RxnTemplate(
        "alkene_hydrogenation",
        "Catalytic Alkene Hydrogenation (Pd/C)",
        "Single-Reactant FGI",
        "[CX3;!a:1]=[CX3;!a:2]>>[C:1][C:2]",
        "H₂ (1 atm), 10% Pd/C, EtOAc (r.t., 100% AE)",
        2.016,
        "None (100% Atom Economy!)",
        "Saturates a C=C double bond cleanly with H2 gas—removing flat π-character and turning Fsp3 up.",
        "Heterogeneous syn-H₂ addition across non-aromatic alkenes (increases Fsp3).",
        arity=1,
        example_a="O=C(O)/C=C/c1ccccc1",
        example_name_a="(E)-Cinnamic Acid",
    ),
]


def _resolve_smiles_or_iupac(conn, raw_input: str, fallback_name: str = "") -> Tuple[Chem.Mol, str, str, float, str]:
    txt = (raw_input or "").strip()
    if not txt:
        raise ValueError("Empty reactant input.")
    mol = Chem.MolFromSmiles(txt)
    name_out = fallback_name.strip()
    if mol is None and conn is not None:
        op = resolve_iupac_via_opsin(conn, txt)
        if op and op.get("canonical_smiles"):
            txt = str(op["canonical_smiles"])
            name_out = name_out or txt
    mol_std, canon, _, formula = standardize_smiles(txt)
    mw = float(Descriptors.MolWt(mol_std))
    return mol_std, canon, formula, round(mw, 2), (name_out or formula)


def simulate_reaction(
    conn,
    reactant_a: str,
    reactant_b: str = "",
    name_a: str = "",
    name_b: str = "",
    reaction_id: str = "auto",
) -> Dict[str, Any]:
    mol_a, canon_a, form_a, mw_a, disp_a = _resolve_smiles_or_iupac(conn, reactant_a, name_a)
    svg_a = render_svg(mol_a, width=280, height=180)

    has_b = bool((reactant_b or "").strip())
    mol_b = None
    canon_b = ""
    form_b = ""
    mw_b = 0.0
    disp_b = ""
    svg_b = ""
    if has_b:
        mol_b, canon_b, form_b, mw_b, disp_b = _resolve_smiles_or_iupac(conn, reactant_b, name_b)
        svg_b = render_svg(mol_b, width=280, height=180)

    candidates = REACTION_TEMPLATES if (reaction_id or "auto").lower() == "auto" else [
        t for t in REACTION_TEMPLATES if t.id == reaction_id
    ]
    if not candidates:
        raise LookupError(f"Unknown reaction template '{reaction_id}'.")

    matched: List[Dict[str, Any]] = []
    for tmpl in candidates:
        if tmpl.arity == 2 and not has_b:
            continue
        if tmpl.arity == 1 and has_b and (reaction_id or "auto").lower() == "auto":
            continue

        orderings = [(mol_a, mol_b)] if tmpl.arity == 2 else [(mol_a, None)]
        if tmpl.arity == 2 and canon_a != canon_b:
            orderings.append((mol_b, mol_a))

        prod_map: Dict[str, Dict[str, Any]] = {}
        for r1, r2 in orderings:
            try:
                outcomes = tmpl.rxn.RunReactants((r1, r2)) if tmpl.arity == 2 else tmpl.rxn.RunReactants((r1,))
            except Exception:
                outcomes = ()
            for tup in outcomes:
                for pmol in tup:
                    try:
                        Chem.SanitizeMol(pmol)
                        p_canon = Chem.MolToSmiles(pmol, isomericSmiles=True, canonical=True)
                        if p_canon in prod_map:
                            continue
                        p_std = Chem.MolFromSmiles(p_canon)
                        p_formula = rdMolDescriptors.CalcMolFormula(pmol)
                        if p_std is None or p_std.GetNumHeavyAtoms() < 2:
                            continue
                        p_mw = round(float(Descriptors.MolWt(p_std)), 2)
                        prod_map[p_canon] = {
                            "canonical_smiles": p_canon,
                            "formula": p_formula,
                            "mw": p_mw,
                            "heavy_atoms": p_std.GetNumHeavyAtoms(),
                            "svg": render_svg(p_std, width=300, height=190),
                        }
                    except Exception:
                        continue
            if prod_map and tmpl.arity == 2:
                break

        if not prod_map:
            continue

        products = sorted(prod_map.values(), key=lambda x: x["mw"], reverse=True)[:4]
        major_mw = sum(p["mw"] for p in products) if tmpl.id == "ester_hydrolysis" else products[0]["mw"]
        denom = (mw_a + (mw_b if tmpl.arity == 2 else 0.0) + tmpl.reagent_mw_extra) or 1.0
        ae_pct = round(min(100.0, (major_mw / denom) * 100.0), 1)
        green_grade = (
            "Excellent (≥85%)" if ae_pct >= 85.0 else ("Good (65–84%)" if ae_pct >= 65.0 else "Moderate (<65%)")
        )
        selectivity_warn = (
            f"Formed {len(products)} distinct isomers/sites — check chemoselectivity or protecting groups."
            if len(products) > 1 and tmpl.id != "ester_hydrolysis"
            else None
        )

        matched.append({
            "reaction_id": tmpl.id,
            "name": tmpl.name,
            "category": tmpl.category,
            "arity": tmpl.arity,
            "conditions": tmpl.conditions,
            "atom_economy_pct": ae_pct,
            "green_grade": green_grade,
            "byproduct_label": tmpl.byproduct_label,
            "selectivity_warning": selectivity_warn,
            "products": products,
            "plain_english": tmpl.plain,
            "chemist_detail": tmpl.chemist,
        })

    matched.sort(key=lambda m: (1 if (has_b and m["arity"] == 2) else 0, m["atom_economy_pct"]), reverse=True)

    return {
        "reactant_a": {"name": disp_a, "canonical_smiles": canon_a, "formula": form_a, "mw": mw_a, "svg": svg_a},
        "reactant_b": (
            {"name": disp_b, "canonical_smiles": canon_b, "formula": form_b, "mw": mw_b, "svg": svg_b}
            if has_b
            else None
        ),
        "matched_count": len(matched),
        "matched_reactions": matched,
        "unmatched_note": (
            None
            if matched
            else (
                "No textbook reaction matched these two reactants directly. Try pairing an acid/sulfonyl/acyl chloride + amine, aryl halide + boronic acid/amine/alkyne, epoxide + amine, or diene + alkene!"
                if has_b
                else "No single-reactant functional group transform matched—add Reactant B or pick a different molecule."
            )
        ),
    }


def match_fukui_reactivity(
    conn,
    smiles_a: str,
    smiles_b: str,
    name_a: str = "",
    name_b: str = "",
) -> Dict[str, Any]:
    """Compare GFN2-xTB HOMO/LUMO & Fukui f-/f+ across two reactants to crown Nucleophile vs Electrophile."""
    qa = compute_quantum_profile(conn, smiles_a, name=name_a, solvent="water", force=False)
    qb = compute_quantum_profile(conn, smiles_b, name=name_b, solvent="water", force=False)

    gap_a_to_b = abs(float(qb["lumo_ev"]) - float(qa["homo_ev"]))
    gap_b_to_a = abs(float(qa["lumo_ev"]) - float(qb["homo_ev"]))

    a_is_nuc = gap_a_to_b <= gap_b_to_a
    nuc_q = qa if a_is_nuc else qb
    elec_q = qb if a_is_nuc else qa
    favored_gap = round(min(gap_a_to_b, gap_b_to_a), 3)
    reverse_gap = round(max(gap_a_to_b, gap_b_to_a), 3)

    mol_nuc, _, _, _ = standardize_smiles(nuc_q["canonical_smiles"])
    mol_elec, _, _, _ = standardize_smiles(elec_q["canonical_smiles"])

    nuc_heavy = [a for a in (nuc_q.get("atoms") or []) if a.get("is_heavy")]
    elec_heavy = [a for a in (elec_q.get("atoms") or []) if a.get("is_heavy")]
    top_nuc_atoms = sorted(nuc_heavy, key=lambda a: float(a.get("f_minus") or 0.0), reverse=True)[:3]
    top_elec_atoms = sorted(elec_heavy, key=lambda a: float(a.get("f_plus") or 0.0), reverse=True)[:3]

    nuc_hl_idxs = [int(a["idx"]) for a in top_nuc_atoms[:2] if int(a["idx"]) < mol_nuc.GetNumAtoms()]
    elec_hl_idxs = [int(a["idx"]) for a in top_elec_atoms[:2] if int(a["idx"]) < mol_elec.GetNumAtoms()]

    nuc_svg = render_svg(
        mol_nuc,
        highlight_atoms=nuc_hl_idxs,
        highlight_atom_colors={i: (0.06, 0.73, 0.51) for i in nuc_hl_idxs},
        width=340,
        height=220,
    )
    elec_svg = render_svg(
        mol_elec,
        highlight_atoms=elec_hl_idxs,
        highlight_atom_colors={i: (0.96, 0.25, 0.37) for i in elec_hl_idxs},
        width=340,
        height=220,
    )

    lead_nuc = top_nuc_atoms[0] if top_nuc_atoms else {"idx": 0, "symbol": "?", "f_minus": 0.0}
    lead_elec = top_elec_atoms[0] if top_elec_atoms else {"idx": 0, "symbol": "?", "f_plus": 0.0}

    plain_sum = (
        f"{nuc_q['name']} acts as the electron donor (Nucleophile), attacking with atom #{lead_nuc['idx']+1}{lead_nuc['symbol']}. "
        f"{elec_q['name']} acts as the electron acceptor (Electrophile) at atom #{lead_elec['idx']+1}{lead_elec['symbol']} "
        f"(smaller frontier orbital gap: {favored_gap} eV vs {reverse_gap} eV in reverse)."
    )
    chem_sum = (
        f"Klopman–Salem FMO: ΔE(HOMO_{{{nuc_q['name']}}} → LUMO_{{{elec_q['name']}}}) = {favored_gap} eV "
        f"(ΔΔE = {round(reverse_gap - favored_gap, 3)} eV selectivity). Max Fukui f⁻ = #{lead_nuc['idx']+1}{lead_nuc['symbol']} "
        f"({lead_nuc['f_minus']}); max f⁺ = #{lead_elec['idx']+1}{lead_elec['symbol']} ({lead_elec['f_plus']})."
    )

    return {
        "engine_label": f"{qa['engine_label']} / {qb['engine_label']}",
        "favored_direction": f"{nuc_q['name']} (Nu:) → {elec_q['name']} (E+)",
        "favored_gap_ev": favored_gap,
        "reverse_gap_ev": reverse_gap,
        "nucleophile": {
            "name": nuc_q["name"],
            "canonical_smiles": nuc_q["canonical_smiles"],
            "homo_ev": nuc_q["homo_ev"],
            "lumo_ev": nuc_q["lumo_ev"],
            "svg": nuc_svg,
            "hotspots": [
                {"atom": f"#{a['idx']+1}{a['symbol']}", "f_minus": a["f_minus"], "charge": a["partial_charge"]}
                for a in top_nuc_atoms
            ],
        },
        "electrophile": {
            "name": elec_q["name"],
            "canonical_smiles": elec_q["canonical_smiles"],
            "homo_ev": elec_q["homo_ev"],
            "lumo_ev": elec_q["lumo_ev"],
            "svg": elec_svg,
            "hotspots": [
                {"atom": f"#{a['idx']+1}{a['symbol']}", "f_plus": a["f_plus"], "charge": a["partial_charge"]}
                for a in top_elec_atoms
            ],
        },
        "plain_summary": plain_sum,
        "chemist_summary": chem_sum,
    }


BUILDING_BLOCK_REAGENTS: List[Dict[str, str]] = [
    {"name": "Ethylamine (Amine Nu:)", "smiles": "CCN", "role": "Nucleophile"},
    {"name": "Morpholine (Cyclic Amine)", "smiles": "C1COCCN1", "role": "Nucleophile"},
    {"name": "Piperazine (Diamine Linker)", "smiles": "C1CNCCN1", "role": "Nucleophile"},
    {"name": "Aniline (Aryl Amine)", "smiles": "Nc1ccccc1", "role": "Nucleophile"},
    {"name": "4-Aminotetrahydropyran", "smiles": "C1CCOCC1N", "role": "Nucleophile"},
    {"name": "Acetyl Chloride (Acylating)", "smiles": "CC(=O)Cl", "role": "Electrophile"},
    {"name": "Acetic Anhydride (Acylating)", "smiles": "CC(=O)OC(C)=O", "role": "Electrophile"},
    {"name": "Tosyl Chloride (Sulfonyl)", "smiles": "Cc1ccc(S(=O)(=O)Cl)cc1", "role": "Electrophile"},
    {"name": "Benzaldehyde (Carbonyl)", "smiles": "O=Cc1ccccc1", "role": "Electrophile"},
    {"name": "Benzyl Bromide (SN2)", "smiles": "BrCc1ccccc1", "role": "Electrophile"},
    {"name": "Ethyl Bromoacetate (SN2)", "smiles": "CCOC(=O)CBr", "role": "Electrophile"},
    {"name": "2-Chloropyrimidine (SNAr)", "smiles": "Clc1ncccn1", "role": "Heteroaryl Halide"},
    {"name": "Phenylboronic Acid (Suzuki)", "smiles": "OB(O)c1ccccc1", "role": "Cross-Coupling"},
    {"name": "4-Bromoanisole (Ar-Br)", "smiles": "Brc1ccc(OC)cc1", "role": "Cross-Coupling"},
    {"name": "Phenylacetylene (Click / Sonogashira)", "smiles": "C#Cc1ccccc1", "role": "Alkyne"},
    {"name": "4-Tolyl Azide (Click 1,3-Dipole)", "smiles": "Cc1ccc(N=[N+]=[N-])cc1", "role": "Click Partner"},
    {"name": "Acrylonitrile (Dienophile / Michael)", "smiles": "C=CC#N", "role": "Alkene E+"},
    {"name": "Methyl Acrylate (Heck / Michael)", "smiles": "C=CC(=O)OC", "role": "Alkene E+"},
    {"name": "4-Chlorophenyl Isocyanate (Urea)", "smiles": "O=C=Nc1ccc(Cl)cc1", "role": "Isocyanate"},
    {"name": "Methylenetriphenylphosphorane (Wittig)", "smiles": "C=P(c1ccccc1)(c1ccccc1)c1ccccc1", "role": "Wittig Ylide"},
]


REACTION_PRESETS: List[Dict[str, str]] = [
    {
        "title": "Aspirin Synthesis (Acylation)",
        "category": "MedChem",
        "reactant_a": "O=C(O)c1ccccc1O",
        "name_a": "Salicylic Acid",
        "reactant_b": "CC(=O)Cl",
        "name_b": "Acetyl Chloride",
        "highlight": "Phenolic OH + Acetyl Chloride → Aspirin via Schotten–Baumann acylation",
    },
    {
        "title": "Paracetamol Synthesis (Ac2O)",
        "category": "MedChem",
        "reactant_a": "Nc1ccc(O)cc1",
        "name_a": "4-Aminophenol",
        "reactant_b": "CC(=O)OC(C)=O",
        "name_b": "Acetic Anhydride",
        "highlight": "Chemoselective N-acetylation of 4-Aminophenol over phenol OH → Acetaminophen",
    },
    {
        "title": "Amide Coupling (HATU)",
        "category": "MedChem",
        "reactant_a": "O=C(O)c1ccccc1",
        "name_a": "Benzoic Acid",
        "reactant_b": "CCN",
        "name_b": "Ethylamine",
        "highlight": "Classic medicinal-chemistry amide bond formation (+ benign H2O)",
    },
    {
        "title": "Sulfonamide Drug Core (TsCl)",
        "category": "MedChem",
        "reactant_a": "Cc1ccc(S(=O)(=O)Cl)cc1",
        "name_a": "Tosyl Chloride",
        "reactant_b": "C1COCCN1",
        "name_b": "Morpholine",
        "highlight": "Sulfonyl chloride + cyclic amine building a tetrahedral sulfonamide motif",
    },
    {
        "title": "SNAr 2-Aminopyrimidine Scaffold",
        "category": "MedChem",
        "reactant_a": "Clc1ncccn1",
        "name_a": "2-Chloropyrimidine",
        "reactant_b": "C1CCOCC1N",
        "name_b": "4-Aminotetrahydropyran",
        "highlight": "Palladium-free nucleophilic aromatic substitution common in kinase hinged scaffolds",
    },
    {
        "title": "Williamson Ether (2,4-D Ethyl Ester)",
        "category": "Agro",
        "reactant_a": "Oc1ccc(Cl)cc1Cl",
        "name_a": "2,4-Dichlorophenol",
        "reactant_b": "CCOC(=O)CBr",
        "name_b": "Ethyl Bromoacetate",
        "highlight": "SN2 O-alkylation building the ethyl ester pro-herbicide of 2,4-D!",
    },
    {
        "title": "Carbaryl Carbamate (100% AE)",
        "category": "Agro",
        "reactant_a": "O=C=NC",
        "name_a": "Methyl Isocyanate",
        "reactant_b": "Oc1cccc2ccccc12",
        "name_b": "1-Naphthol",
        "highlight": "100% atom-economic carbamate bond synthesis (AChE insecticide scaffold)",
    },
    {
        "title": "Chlorophenyl Urea Addition (100% AE)",
        "category": "Agro",
        "reactant_a": "O=C=Nc1ccc(Cl)cc1",
        "name_a": "4-Chlorophenyl Isocyanate",
        "reactant_b": "CNC",
        "name_b": "Dimethylamine",
        "highlight": "Zero-waste N=C=O addition forming a Diuron-class phenylurea",
    },
    {
        "title": "Suzuki Biaryl Cross-Coupling",
        "category": "Cross-Coupling",
        "reactant_a": "Cc1ccc(Br)cc1",
        "name_a": "4-Bromotoluene",
        "reactant_b": "OB(O)c1ccccc1",
        "name_b": "Phenylboronic Acid",
        "highlight": "Pd-catalyzed sp²–sp² coupling forging 4-Methylbiphenyl",
    },
    {
        "title": "Buchwald–Hartwig C–N Amination",
        "category": "Cross-Coupling",
        "reactant_a": "Brc1ccc(OC)cc1",
        "name_a": "4-Bromoanisole",
        "reactant_b": "C1COCCN1",
        "name_b": "Morpholine",
        "highlight": "Pd-catalyzed aryl C–N coupling forging 4-(4-methoxyphenyl)morpholine",
    },
    {
        "title": "Sonogashira Aryl–Alkyne Coupling",
        "category": "Cross-Coupling",
        "reactant_a": "Fc1ccc(Br)cc1",
        "name_a": "1-Bromo-4-fluorobenzene",
        "reactant_b": "C#Cc1ccccc1",
        "name_b": "Phenylacetylene",
        "highlight": "Pd/Cu co-catalyzed cross-coupling assembling a rigid fluoro-tolane",
    },
    {
        "title": "Mizoroki–Heck Olefination",
        "category": "Cross-Coupling",
        "reactant_a": "Ic1ccccc1",
        "name_a": "Iodobenzene",
        "reactant_b": "C=CC(=O)OC",
        "name_b": "Methyl Acrylate",
        "highlight": "Pd-catalyzed coupling producing methyl cinnamate",
    },
    {
        "title": "Diels–Alder (100% Atom Economy)",
        "category": "100% AE",
        "reactant_a": "C=CC=C",
        "name_a": "1,3-Butadiene",
        "reactant_b": "C=CC#N",
        "name_b": "Acrylonitrile",
        "highlight": "[4+2] cycloaddition snapping cleanly into a cyclohexene with zero waste",
    },
    {
        "title": "CuAAC Click Triazole (100% AE)",
        "category": "100% AE",
        "reactant_a": "Cc1ccc(N=[N+]=[N-])cc1",
        "name_a": "4-Tolyl Azide",
        "reactant_b": "C#Cc1ccccc1",
        "name_b": "Phenylacetylene",
        "highlight": "Room-temperature copper-catalyzed click synthesis of a 1,2,3-triazole",
    },
    {
        "title": "Epoxide Aminolysis (Beta-Blocker Motif)",
        "category": "100% AE",
        "reactant_a": "c1ccc(COCC2CO2)cc1",
        "name_a": "Benzyl Glycidyl Ether",
        "reactant_b": "CC(C)N",
        "name_b": "Isopropylamine",
        "highlight": "100% atom-economic epoxide ring opening yielding a 1,2-aminoalcohol",
    },
    {
        "title": "Aza-Michael Conjugate Addition (100% AE)",
        "category": "100% AE",
        "reactant_a": "C=CC(=O)OC",
        "name_a": "Methyl Acrylate",
        "reactant_b": "C1COCCN1",
        "name_b": "Morpholine",
        "highlight": "100% atom-economic 1,4-conjugate addition forming methyl 3-morpholinopropanoate",
    },
    {
        "title": "Reductive Amination",
        "category": "Heterocycles & FGI",
        "reactant_a": "O=Cc1ccccc1",
        "name_a": "Benzaldehyde",
        "reactant_b": "CCN",
        "name_b": "Ethylamine",
        "highlight": "One-pot imine formation + NaBH(OAc)3 reduction to a secondary amine",
    },
    {
        "title": "Phillips–Ladenburg Benzimidazole",
        "category": "Heterocycles & FGI",
        "reactant_a": "Nc1ccccc1N",
        "name_a": "o-Phenylenediamine",
        "reactant_b": "O=Cc1ccc(Cl)cc1",
        "name_b": "4-Chlorobenzaldehyde",
        "highlight": "Ortho-diamine condensation yielding a privileged 2-arylbenzimidazole ring",
    },
    {
        "title": "Paal–Knorr Pyrrole Synthesis",
        "category": "Heterocycles & FGI",
        "reactant_a": "CC(=O)CCC(C)=O",
        "name_a": "2,5-Hexanedione",
        "reactant_b": "Nc1ccccc1",
        "name_b": "Aniline",
        "highlight": "1,4-Diketone + primary amine cyclizing cleanly to a 1,2,5-trisubstituted pyrrole",
    },
    {
        "title": "Boc Carbamate Deprotection (TFA)",
        "category": "Heterocycles & FGI",
        "reactant_a": "CC(C)(C)OC(=O)N1CCNCC1",
        "name_a": "1-Boc-Piperazine",
        "reactant_b": "",
        "name_b": "",
        "highlight": "Single-reactant acid cleavage releasing free Piperazine (+ CO2 & isobutene)",
    },
]


_REACTION_QUIZZES: List[Dict[str, Any]] = [
    {
        "id": "rq_aspirin",
        "title": "Quiz #1 · Classic Painkiller Acylation",
        "difficulty": "Beginner",
        "reactant_a_name": "Salicylic Acid",
        "reactant_a_smiles": "O=C(O)c1ccccc1O",
        "reactant_b_name": "Acetyl Chloride",
        "reactant_b_smiles": "CC(=O)Cl",
        "conditions": "Et3N, CH2Cl2 (0 °C → r.t.)",
        "answer_name": "Aspirin (Acetylsalicylic Acid)",
        "answer_smiles": "CC(=O)Oc1ccccc1C(=O)O",
        "hints": [
            "Look at Salicylic Acid's two oxygen groups: a carboxylic acid (–COOH) and a nucleophilic phenolic –OH.",
            "Acetyl chloride selectively acylates the phenolic –OH to form an ester, leaving the carboxylic acid intact!",
        ],
        "choices": [
            {"name": "Aspirin (Phenolic Ester)", "smiles": "CC(=O)Oc1ccccc1C(=O)O"},
            {"name": "Methyl Salicylate", "smiles": "COC(=O)c1ccccc1O"},
            {"name": "2-Hydroxyacetophenone", "smiles": "CC(=O)c1ccccc1O"},
            {"name": "Phenyl Acetate", "smiles": "CC(=O)Oc1ccccc1"},
        ],
        "plain": "The phenolic –OH attacks the super-electrophilic acetyl chloride C=O, kicking out Cl⁻ to turn Salicylic Acid into Aspirin.",
        "chemist": "Schotten–Baumann O-acylation of 2-hydroxybenzoic acid with CH₃COCl → O-acetylsalicylic acid + HCl.",
    },
    {
        "id": "rq_paracetamol",
        "title": "Quiz #2 · Chemoselective Paracetamol",
        "difficulty": "Beginner",
        "reactant_a_name": "4-Aminophenol",
        "reactant_a_smiles": "Nc1ccc(O)cc1",
        "reactant_b_name": "Acetic Anhydride",
        "reactant_b_smiles": "CC(=O)OC(C)=O",
        "conditions": "H2O / EtOH (r.t., neutral pH)",
        "answer_name": "Acetaminophen (Paracetamol)",
        "answer_smiles": "CC(=O)Nc1ccc(O)cc1",
        "hints": [
            "4-Aminophenol has two nucleophiles competing: an aryl –NH2 and a neutral phenolic –OH.",
            "At neutral pH without strong base, Nitrogen is a much stronger nucleophile than Oxygen—giving an amide, not an ester!",
        ],
        "choices": [
            {"name": "Paracetamol (N-Acetyl Amide)", "smiles": "CC(=O)Nc1ccc(O)cc1"},
            {"name": "4-Aminophenyl Acetate (O-Ester)", "smiles": "CC(=O)Oc1ccc(N)cc1"},
            {"name": "Diacetylated Derivative", "smiles": "CC(=O)Nc1ccc(OC(C)=O)cc1"},
            {"name": "4-Nitrophenol", "smiles": "O=[N+]([O-])c1ccc(O)cc1"},
        ],
        "plain": "Nitrogen's lone pair is far more nucleophilic than neutral phenolic oxygen, yielding Paracetamol cleanly in water.",
        "chemist": "Chemoselective N-acetylation over O-acetylation under mild aqueous Ac₂O conditions.",
    },
    {
        "id": "rq_diels_alder",
        "title": "Quiz #3 · Zero-Waste Cycloaddition",
        "difficulty": "Beginner",
        "reactant_a_name": "1,3-Butadiene",
        "reactant_a_smiles": "C=CC=C",
        "reactant_b_name": "Acrylonitrile",
        "reactant_b_smiles": "C=CC#N",
        "conditions": "Heat (80 °C, toluene)",
        "answer_name": "Cyclohex-3-ene-1-carbonitrile",
        "answer_smiles": "N#CC1CC=CCC1",
        "hints": [
            "A 4-carbon diene + 2-carbon alkene form a 6-membered ring in one concerted [4+2] step.",
            "The double bond shifts to the middle of the original diene (C2=C3), while the –C≡N nitrile stays intact on the saturated corner.",
        ],
        "choices": [
            {"name": "Cyclohex-3-ene-1-carbonitrile", "smiles": "N#CC1CC=CCC1"},
            {"name": "3-Cyanocyclobutene", "smiles": "N#CC1=CC1"},
            {"name": "2-Vinylpyridine", "smiles": "C=Cc1ccccn1"},
            {"name": "Cyclohexanecarbonitrile", "smiles": "N#CC1CCCCC1"},
        ],
        "plain": "1,3-Butadiene and Acrylonitrile zip together in a concerted [4+2] Diels–Alder cycloaddition, building a new cyclohexene ring with 100% atom economy.",
        "chemist": "Concerted [4π+2π] cycloaddition yielding cyclohex-3-ene-1-carbonitrile.",
    },
    {
        "id": "rq_urea",
        "title": "Quiz #4 · Agro Phenylurea Addition",
        "difficulty": "Beginner",
        "reactant_a_name": "4-Chlorophenyl Isocyanate",
        "reactant_a_smiles": "O=C=Nc1ccc(Cl)cc1",
        "reactant_b_name": "Ethylamine",
        "reactant_b_smiles": "CCN",
        "conditions": "THF (r.t., 100% Atom Economy)",
        "answer_name": "1-(4-Chlorophenyl)-3-ethylurea",
        "answer_smiles": "CCNC(=O)Nc1ccc(Cl)cc1",
        "hints": [
            "Ethylamine is nucleophilic; the sp-hybridized central carbon of –N=C=O is super electrophilic.",
            "Every single atom of both reactants ends up inside the urea linker with zero leaving group!",
        ],
        "choices": [
            {"name": "1-(4-Chlorophenyl)-3-ethylurea", "smiles": "CCNC(=O)Nc1ccc(Cl)cc1"},
            {"name": "N-Ethyl-4-chloroaniline", "smiles": "CCNc1ccc(Cl)cc1"},
            {"name": "Ethyl Carbamate", "smiles": "CCOC(=O)Nc1ccc(Cl)cc1"},
            {"name": "4-Chlorobenzamide", "smiles": "NC(=O)c1ccc(Cl)cc1"},
        ],
        "plain": "Ethylamine snaps directly onto the isocyanate carbon to form a 100%-atom-economy phenylurea motif.",
        "chemist": "Nucleophilic addition across R–N=C=O yielding N-ethyl-N'-(4-chlorophenyl)urea.",
    },
    {
        "id": "rq_suzuki",
        "title": "Quiz #5 · Nobel-Prize Biaryl Coupling",
        "difficulty": "Intermediate",
        "reactant_a_name": "4-Bromotoluene",
        "reactant_a_smiles": "Cc1ccc(Br)cc1",
        "reactant_b_name": "Phenylboronic Acid",
        "reactant_b_smiles": "OB(O)c1ccccc1",
        "conditions": "Pd(PPh3)4 (5 mol%), K2CO3, Dioxane/H2O",
        "answer_name": "4-Methylbiphenyl",
        "answer_smiles": "Cc1ccc(-c2ccccc2)cc1",
        "hints": [
            "Palladium inserts into the C–Br bond on 4-Bromotoluene and transfers the phenyl ring from Boron.",
            "Both the –Br and –B(OH)2 handles leave, joining the tolyl and phenyl rings directly via a single C(sp2)–C(sp2) bond.",
        ],
        "choices": [
            {"name": "4-Methylbiphenyl", "smiles": "Cc1ccc(-c2ccccc2)cc1"},
            {"name": "Benzyl Bromide", "smiles": "BrCc1ccccc1"},
            {"name": "Diphenylmethane", "smiles": "c1ccc(Cc2ccccc2)cc1"},
            {"name": "4-Bromobiphenyl", "smiles": "Brc1ccc(-c2ccccc2)cc1"},
        ],
        "plain": "Suzuki–Miyaura coupling swaps away the Br and B(OH)2 tags and welds the two benzene rings together into 4-Methylbiphenyl.",
        "chemist": "Pd(0)-catalyzed cross-coupling between p-bromotoluene and PhB(OH)₂ → 4-methyl-1,1'-biphenyl.",
    },
    {
        "id": "rq_williamson",
        "title": "Quiz #6 · Building a Pro-Herbicide Ester",
        "difficulty": "Intermediate",
        "reactant_a_name": "2,4-Dichlorophenol",
        "reactant_a_smiles": "Oc1ccc(Cl)cc1Cl",
        "reactant_b_name": "Ethyl Bromoacetate",
        "reactant_b_smiles": "CCOC(=O)CBr",
        "conditions": "K2CO3, Acetone (55 °C)",
        "answer_name": "2,4-D Ethyl Ester",
        "answer_smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl",
        "hints": [
            "Mild base K2CO3 deprotonates the phenolic –OH (pKa ~7.9 due to two chlorines).",
            "The phenoxide oxygen performs an SN2 backside attack on the C–Br carbon (NOT the aryl C–Cl bonds!).",
        ],
        "choices": [
            {"name": "2,4-D Ethyl Ester", "smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl"},
            {"name": "2,4-D Free Acid", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
            {"name": "Ethyl 2,4-Dichlorobenzoate", "smiles": "CCOC(=O)c1ccc(Cl)cc1Cl"},
            {"name": "2,4-Dibromophenol", "smiles": "Oc1ccc(Br)cc1Br"},
        ],
        "plain": "Phenoxide oxygen kicks out bromide on Ethyl Bromoacetate to synthesize the lipophilic ethyl ester pro-herbicide of 2,4-D.",
        "chemist": "Williamson SN2 O-alkylation of 2,4-dichlorophenoxide with ethyl 2-bromoacetate.",
    },
    {
        "id": "rq_reductive_amin",
        "title": "Quiz #7 · One-Pot Reductive Amination",
        "difficulty": "Intermediate",
        "reactant_a_name": "Benzaldehyde",
        "reactant_a_smiles": "O=Cc1ccccc1",
        "reactant_b_name": "Ethylamine",
        "reactant_b_smiles": "CCN",
        "conditions": "NaBH(OAc)3, AcOH, DCE",
        "answer_name": "N-Ethylbenzylamine",
        "answer_smiles": "CCNCC1=CC=CC=C1",
        "hints": [
            "Ethylamine condenses with Benzaldehyde's –CHO to form an imine (Ph-CH=N-Et).",
            "NaBH(OAc)3 selectively reduces that C=N bond into a single –CH2–NH– secondary amine linkage.",
        ],
        "choices": [
            {"name": "N-Ethylbenzylamine", "smiles": "CCNCc1ccccc1"},
            {"name": "N-Ethylbenzamide", "smiles": "CCNC(=O)c1ccccc1"},
            {"name": "Benzyl Alcohol", "smiles": "OCc1ccccc1"},
            {"name": "N-Ethylaniline", "smiles": "CCNc1ccccc1"},
        ],
        "plain": "Unlike amide coupling (which keeps a C=O), reductive amination replaces the oxygen completely and locks in a flexible N-ethylbenzylamine.",
        "chemist": "Condensation to iminium ion followed by NaBH(OAc)₃ hydride reduction → N-ethyl-1-phenylmethanamine.",
    },
    {
        "id": "rq_sulfonamide",
        "title": "Quiz #8 · Sulfa-Linker Synthesis",
        "difficulty": "Intermediate",
        "reactant_a_name": "Tosyl Chloride",
        "reactant_a_smiles": "Cc1ccc(S(=O)(=O)Cl)cc1",
        "reactant_b_name": "Morpholine",
        "reactant_b_smiles": "C1COCCN1",
        "conditions": "Et3N, CH2Cl2 (0 °C → r.t.)",
        "answer_name": "4-Tosylmorpholine",
        "answer_smiles": "Cc1ccc(S(=O)(=O)N2CCOCC2)cc1",
        "hints": [
            "Morpholine's secondary ring nitrogen is nucleophilic; its oxygen is not nucleophilic here.",
            "Nitrogen attacks Sulfur in Tosyl Chloride and displaces Chloride (Cl⁻) to form a sulfonamide.",
        ],
        "choices": [
            {"name": "4-Tosylmorpholine", "smiles": "Cc1ccc(S(=O)(=O)N2CCOCC2)cc1"},
            {"name": "4-Benzylmorpholine", "smiles": "c1ccc(CN2CCOCC2)cc1"},
            {"name": "p-Toluenesulfonic Acid", "smiles": "Cc1ccc(S(=O)(=O)O)cc1"},
            {"name": "4-Acetylmorpholine", "smiles": "CC(=O)N1CCOCC1"},
        ],
        "plain": "Morpholine attacks the electrophilic SO2–Cl sulfur and kicks out chloride to assemble the non-planar sulfonamide drug scaffold.",
        "chemist": "Sulfonylation of morpholine with p-toluenesulfonyl chloride → 4-tosylmorpholine (+ HCl).",
    },
    {
        "id": "rq_snar",
        "title": "Quiz #9 · Palladium-Free Heteroaryl SNAr",
        "difficulty": "Intermediate",
        "reactant_a_name": "2-Chloropyrimidine",
        "reactant_a_smiles": "Clc1ncccn1",
        "reactant_b_name": "4-Aminotetrahydropyran",
        "reactant_b_smiles": "C1CCOCC1N",
        "conditions": "DIPEA, EtOH (85 °C)",
        "answer_name": "N-(Tetrahydropyran-4-yl)pyrimidin-2-amine",
        "answer_smiles": "c1cnc(NC2CCOCC2)nc1",
        "hints": [
            "Two electron-hungry ring nitrogens flanking C2 stabilize the negatively charged Meisenheimer intermediate.",
            "The amine displaces the C2–Cl directly without needing Pd catalysis!",
        ],
        "choices": [
            {"name": "2-Aminopyrimidine Product", "smiles": "c1cnc(NC2CCOCC2)nc1"},
            {"name": "4-Chloropyrimidine Isomer", "smiles": "Clc1ccncn1"},
            {"name": "Tetrahydropyran-4-ol", "smiles": "OC1CCOCC1"},
            {"name": "N-Chloro-4-aminopyrimidine", "smiles": "ClNC1CCOCC1"},
        ],
        "plain": "Electron-poor pyrimidine rings welcome direct amine attack at C2, kicking out Cl⁻ without needing any transition metal.",
        "chemist": "SNAr addition–elimination at C2 of 2-chloropyrimidine → N-(oxan-4-yl)pyrimidin-2-amine.",
    },
    {
        "id": "rq_epoxide",
        "title": "Quiz #10 · Beta-Blocker Epoxide Opening",
        "difficulty": "Intermediate",
        "reactant_a_name": "Benzyl Glycidyl Ether",
        "reactant_a_smiles": "c1ccc(COCC2CO2)cc1",
        "reactant_b_name": "Isopropylamine",
        "reactant_b_smiles": "CC(C)N",
        "conditions": "EtOH (60 °C, 100% Atom Economy)",
        "answer_name": "1-(Benzyloxy)-3-(isopropylamino)propan-2-ol",
        "answer_smiles": "CC(C)NCC(O)COCc1ccccc1",
        "hints": [
            "Isopropylamine prefers to attack the LESS sterically hindered CH2 corner of the epoxide triangle (not the internal CH!).",
            "The popped ring oxygen turns into a secondary –OH alcohol right next to the amine.",
        ],
        "choices": [
            {"name": "1-(Benzyloxy)-3-(iPrNH)propan-2-ol", "smiles": "CC(C)NCC(O)COCc1ccccc1"},
            {"name": "Benzyl Isopropyl Ether", "smiles": "CC(C)OCc1ccccc1"},
            {"name": "2-(Isopropylamino)ethanol", "smiles": "CC(C)NCCO"},
            {"name": "1-Phenoxypropan-2-one", "smiles": "CC(=O)COc1ccccc1"},
        ],
        "plain": "Isopropylamine snaps open the 3-membered epoxide ring at its least crowded CH2 carbon, producing the classic 1,2-aminoalcohol backbone of beta-blockers.",
        "chemist": "Regioselective SN2 epoxide aminolysis at the terminal C–O bond (100% atom economy).",
    },
    {
        "id": "rq_buchwald",
        "title": "Quiz #11 · Buchwald–Hartwig Aryl Amination",
        "difficulty": "Advanced",
        "reactant_a_name": "4-Bromoanisole",
        "reactant_a_smiles": "Brc1ccc(OC)cc1",
        "reactant_b_name": "Morpholine",
        "reactant_b_smiles": "C1COCCN1",
        "conditions": "Pd2(dba)3 / RuPhos, NaOt-Bu, Dioxane",
        "answer_name": "4-(4-Methoxyphenyl)morpholine",
        "answer_smiles": "COc1ccc(N2CCOCC2)cc1",
        "hints": [
            "An electron-rich methoxy-benzene CANNOT undergo uncatalyzed SNAr—Palladium + bulky phosphine ligand is essential!",
            "Pd bridges the ipso C–Br carbon directly to Morpholine's nitrogen, replacing –Br cleanly.",
        ],
        "choices": [
            {"name": "4-(4-Methoxyphenyl)morpholine", "smiles": "COc1ccc(N2CCOCC2)cc1"},
            {"name": "Anisole (Proto-debrominated)", "smiles": "COc1ccccc1"},
            {"name": "4-Morpholinophenol (O-Demethylated)", "smiles": "Oc1ccc(N2CCOCC2)cc1"},
            {"name": "4-(4-Bromophenyl)morpholine", "smiles": "Brc1ccc(N2CCOCC2)cc1"},
        ],
        "plain": "Pd catalysis swaps the aryl bromide directly for Morpholine nitrogen—even on an electron-rich anisole ring where regular SNAr fails.",
        "chemist": "Buchwald–Hartwig C(sp²)–N cross-coupling of 4-bromoanisole + morpholine → 4-(4-methoxyphenyl)morpholine.",
    },
    {
        "id": "rq_sonogashira",
        "title": "Quiz #12 · Sonogashira Triple-Bond Coupling",
        "difficulty": "Advanced",
        "reactant_a_name": "1-Bromo-4-fluorobenzene",
        "reactant_a_smiles": "Fc1ccc(Br)cc1",
        "reactant_b_name": "Phenylacetylene",
        "reactant_b_smiles": "C#Cc1ccccc1",
        "conditions": "PdCl2(PPh3)2, CuI, Et3N, THF",
        "answer_name": "1-Fluoro-4-(phenylethynyl)benzene",
        "answer_smiles": "Fc1ccc(C#Cc2ccccc2)cc1",
        "hints": [
            "Remember aryl halide reactivity for Pd oxidative addition: I > OTf > Br >> F!",
            "Pd leaves the strong C–F bond untouched and couples the alkyne tip solely onto the C–Br site.",
        ],
        "choices": [
            {"name": "1-Fluoro-4-(phenylethynyl)benzene", "smiles": "Fc1ccc(C#Cc2ccccc2)cc1"},
            {"name": "1-Bromo-4-(phenylethynyl)benzene", "smiles": "Brc1ccc(C#Cc2ccccc2)cc1"},
            {"name": "4-Fluoro-1,1'-biphenyl", "smiles": "Fc1ccc(-c2ccccc2)cc1"},
            {"name": "Diphenyldiacetylene", "smiles": "c1ccc(C#CC#Cc2ccccc2)cc1"},
        ],
        "plain": "Palladium selectively targets the weaker C–Br bond while leaving C–F completely untouched, attaching the rigid alkyne linker.",
        "chemist": "Chemoselective Sonogashira sp²–sp coupling at Ar–Br in presence of inert Ar–F.",
    },
    {
        "id": "rq_aza_michael",
        "title": "Quiz #13 · Aza-Michael Conjugate Addition",
        "difficulty": "Advanced",
        "reactant_a_name": "Methyl Acrylate",
        "reactant_a_smiles": "C=CC(=O)OC",
        "reactant_b_name": "Morpholine",
        "reactant_b_smiles": "C1COCCN1",
        "conditions": "EtOH / H2O (r.t., zero waste)",
        "answer_name": "Methyl 3-morpholinopropanoate",
        "answer_smiles": "COC(=O)CCN1CCOCC1",
        "hints": [
            "The carbonyl –C(=O)OMe pulls electrons out of the terminal =CH2 carbon (making C3 partially positive δ+).",
            "Morpholine performs 1,4-conjugate addition onto the outer =CH2 carbon rather than cleaving the ester at room temperature.",
        ],
        "choices": [
            {"name": "Methyl 3-morpholinopropanoate", "smiles": "COC(=O)CCN1CCOCC1"},
            {"name": "Morpholino Acrylate (Amide)", "smiles": "C=CC(=O)N1CCOCC1"},
            {"name": "Methyl 2-morpholinoacrylate", "smiles": "C=C(C(=O)OC)N1CCOCC1"},
            {"name": "1,4-Dioxane", "smiles": "C1COCCO1"},
        ],
        "plain": "Morpholine adds cleanly to the exposed β-carbon of Methyl Acrylate in a 100%-atom-economy Michael addition.",
        "chemist": "1,4-aza-Michael conjugate addition onto β-carbon of methyl acrylate → methyl 3-(morpholin-4-yl)propanoate.",
    },
    {
        "id": "rq_click",
        "title": "Quiz #14 · Bioorthogonal Click Ring",
        "difficulty": "Advanced",
        "reactant_a_name": "4-Tolyl Azide",
        "reactant_a_smiles": "Cc1ccc(N=[N+]=[N-])cc1",
        "reactant_b_name": "Phenylacetylene",
        "reactant_b_smiles": "C#Cc1ccccc1",
        "conditions": "CuSO4, Na-ascorbate, t-BuOH/H2O",
        "answer_name": "4-Phenyl-1-(p-tolyl)-1H-1,2,3-triazole",
        "answer_smiles": "Cc1ccc(-n2cc(-c3ccccc3)nn2)cc1",
        "hints": [
            "Three nitrogens of the azide + two carbons of the alkyne snap together into a 5-membered heteroaromatic ring.",
            "Copper catalysis enforces strict 1,4-substitution across the newly minted 1,2,3-triazole.",
        ],
        "choices": [
            {"name": "1,4-Disubstituted 1,2,3-Triazole", "smiles": "Cc1ccc(-n2cc(-c3ccccc3)nn2)cc1"},
            {"name": "Diphenylacetylene", "smiles": "c1ccc(C#Cc2ccccc2)cc1"},
            {"name": "1,2,4,5-Tetrazine", "smiles": "Cc1ccc(-c2nnc(-c3ccccc3)nn2)cc1"},
            {"name": "N-(p-Tolyl)phenylacetamide", "smiles": "Cc1ccc(NC(=O)Cc2ccccc2)cc1"},
        ],
        "plain": "Copper clicks the 3-nitrogen azide directly onto the triple bond of phenylacetylene, forming an ultra-stable aromatic 1,2,3-triazole.",
        "chemist": "CuAAC 1,3-dipolar cycloaddition forming 4-phenyl-1-(p-tolyl)-1H-1,2,3-triazole (100% atom economy).",
    },
]


def list_reaction_quizzes() -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for q in _REACTION_QUIZZES:
        ma, ca, _, _ = standardize_smiles(q["reactant_a_smiles"])
        mb, cb, _, _ = standardize_smiles(q["reactant_b_smiles"])
        choices_svg = []
        for ch in q["choices"]:
            mc, cc, _, _ = standardize_smiles(ch["smiles"])
            choices_svg.append({
                "name": ch["name"],
                "smiles": cc,
                "svg": render_svg(mc, width=250, height=160),
            })
        out.append({
            "id": q["id"],
            "title": q["title"],
            "difficulty": q["difficulty"],
            "reactant_a": {"name": q["reactant_a_name"], "smiles": ca, "svg": render_svg(ma, width=240, height=150)},
            "reactant_b": {"name": q["reactant_b_name"], "smiles": cb, "svg": render_svg(mb, width=240, height=150)},
            "conditions": q["conditions"],
            "hints": q["hints"],
            "choices": choices_svg,
        })
    return out


def check_reaction_quiz(conn, quiz_id: str, guess: str) -> Dict[str, Any]:
    target = next((q for q in _REACTION_QUIZZES if q["id"] == quiz_id), None)
    if not target:
        raise LookupError(f"Unknown reaction quiz '{quiz_id}'.")

    _, target_canon, _, _ = standardize_smiles(target["answer_smiles"])
    raw = (guess or "").strip()
    if not raw:
        raise ValueError("Pick a product card or enter a SMILES / IUPAC name.")

    guess_canon = ""
    if Chem.MolFromSmiles(raw) is not None:
        _, guess_canon, _, _ = standardize_smiles(raw)
    elif raw.lower() == target["answer_name"].lower():
        guess_canon = target_canon
    else:
        op = resolve_iupac_via_opsin(conn, raw)
        if op and op.get("canonical_smiles"):
            guess_canon = str(op["canonical_smiles"])
        else:
            for ch in target["choices"]:
                if ch["name"].lower() == raw.lower():
                    _, guess_canon, _, _ = standardize_smiles(ch["smiles"])
                    break

    correct = bool(guess_canon and guess_canon == target_canon)
    tmol, _, _, _ = standardize_smiles(target_canon)
    return {
        "quiz_id": target["id"],
        "correct": correct,
        "message": (
            f"Correct! Product is {target['answer_name']}."
            if correct
            else f"Not quite — compare the reactive bonds below (major product: {target['answer_name']})."
        ),
        "reveal_name": target["answer_name"],
        "reveal_smiles": target_canon,
        "reveal_svg": render_svg(tmol, width=320, height=200),
        "explanation_plain": target["plain"],
        "explanation_chemist": target["chemist"],
    }
