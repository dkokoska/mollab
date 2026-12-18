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

# Curated functional group reactivity table for mapping Ertl IFG fragments & substructure checks
_FG_CATALOG: List[Tuple[str, str, str, str, str, str]] = [
    # (name, smarts, role, pka_note, plain, chem)
    ("Acyl Chloride", "[CX3](=O)Cl", "Electrophile (Strong)", "N/A (hydrolyzes)", "Super-reactive carbonyl—reacts rapidly with amines or alcohols even at room temperature.", "Highly electrophilic acid chloride R-COCl; undergoes rapid Schotten–Baumann acylation."),
    ("Isocyanate", "[NX2]=[CX2]=[OX1]", "Electrophile", "N/A", "Cumulated N=C=O carbon eagerly snaps onto amines or alcohols to build ureas or carbamates.", "R–N=C=O central sp carbon undergoes 100% atom-economic addition with NuH."),
    ("Anhydride", "[CX3](=O)O[CX3](=O)", "Electrophile", "N/A", "Activated double-carbonyl group that acetylates amines and alcohols cleanly.", "Symmetrical/cyclic acylating electrophile yielding RCOOH leaving group."),
    ("Epoxide", "C1OC1", "Electrophile (Strained Ring)", "N/A", "Tight 3-membered oxygen triangle eager to pop open when attacked by a nucleophile.", "27 kcal/mol ring-strain relief drives regioselective SN2 ring opening."),
    ("Carboxylic Acid", "[CX3](=O)[OX2H1]", "Acidic H / Electrophile Partner", "pKa ~4.2–4.8", "Gives up an acidic H⁺ easily in base, or couples with amines (using HATU/EDC) to form amides.", "R-COOH: acidic proton (pKa ~4.5); couples via active ester or Fischer esterification."),
    ("Aldehyde", "[CX3H1](=O)[#6]", "Electrophile", "N/A (α-H ~17)", "Exposed carbonyl carbon—very reactive toward nucleophiles, reductions, and reductive amination.", "Terminal R-CHO carbonyl: high electrophilicity (less sterically hindered than ketones)."),
    ("Ketone", "[#6][CX3](=O)[#6]", "Electrophile", "N/A (α-H ~20)", "Central C=O double bond reacts with hydrides (NaBH4) and amines under reductive conditions.", "R2C=O carbonyl electrophile; α-hydrogens can also form nucleophilic enolates."),
    ("Ester", "[#6][CX3](=O)[OX2][#6]", "Electrophile (Hydrolyzable)", "N/A", "Pleasant-smelling or prodrug linkage that can be cleaved back to acid + alcohol with base.", "R-COOR': moderate acyl electrophile; saponifies to carboxylate + alcohol."),
    ("Amide", "[CX3](=O)[NX3]", "Resonance-Stabilized Link", "pKa ~15 (NH)", "Rock-solid peptide/amide bond—unreactive compared to esters and acid chlorides.", "Resonance-stabilized amide linkage; nitrogen lone pair is delocalized and non-nucleophilic."),
    ("Primary / Secondary Amine", "[NX3;H2,H1;!$(NC=O);!$(NS=O);!$(N[a])]", "Nucleophile (Strong) & Base", "pKaH ~9.8–10.6", "Nitrogen lone pair readily attacks carbonyls, acyl chlorides, and alkyl halides.", "Aliphatic primary/secondary amine: strong nucleophilic N lone pair (unless protonated)."),
    ("Aniline (Aryl Amine)", "[NX3;H2,H1;!$(NC=O);!$(NS=O)][a]", "Nucleophile (Mild)", "pKaH ~4.6", "Aromatic amine—milder nucleophile than aliphatic amines, still couples cleanly with acyl chlorides/acids.", "Aryl-NH2/R: resonance into ring attenuates nucleophilicity & lowers pKaH (~4.6)."),
    ("Phenol", "[OX2H1][a]", "Nucleophile & Weak Acid", "pKa ~9.8–10.0", "Aromatic -OH group; loses H⁺ in mild base (K2CO3) to become a phenoxide nucleophile.", "Ar-OH: acidic phenol; deprotonates with K2CO3 for Williamson ether synthesis & acylation."),
    ("Aliphatic Alcohol", "[OX2H1][CX4]", "Nucleophile", "pKa ~15–17", "Acts as a nucleophile in esterifications and Williamson ether syntheses, or oxidizes to C=O.", "R-OH: nucleophilic oxygen; oxidizes cleanly (DMP/Swern) to aldehyde or ketone."),
    ("Alkyl Halide (Cl/Br/I)", "[CX4][Cl,Br,I]", "Electrophile (SN2 Leaving Group)", "N/A", "Carbon attached to Cl/Br/I is primed to get kicked out by an incoming nucleophile (SN2).", "Primary/benzylic R-X electrophile undergoing SN2 substitution with amines or alkoxides."),
    ("Aryl Halide (Br/I/Cl)", "[a][Cl,Br,I]", "Cross-Coupling Partner", "N/A", "Does NOT undergo regular SN2, but pairs cleanly with boronic acids under Pd catalysis (Suzuki).", "Ar-X oxidative-addition partner for Pd-catalyzed Suzuki–Miyaura C–C coupling."),
    ("Boronic Acid / Ester", "[#6][BX3]([OX2])[OX2]", "Transmetalation Nucleophile", "pKa ~8.8", "Organoboron partner that swaps its carbon onto an aryl halide in Suzuki cross-coupling.", "R-B(OH)2/OR2: green, bench-stable nucleophile equivalent for Suzuki C(sp2)–C coupling."),
    ("Organic Azide", "[#6]-[NX2]=[N+]=[N-]", "1,3-Dipole (Click Partner)", "N/A", "Snaps irreversibly onto terminal alkynes with copper to form a 1,2,3-triazole ring.", "R-N3 1,3-dipole for bioorthogonal CuAAC azide-alkyne cycloaddition."),
    ("Terminal Alkyne", "[CX2H1]#[CX2]", "Click Partner / Weak Acid", "pKa ~25", "Triple-bond tip reactive in CuAAC 'Click' chemistry and Sonogashira couplings.", "HC≡C-R: 1,3-dipolarophile for CuAAC click triazole formation."),
    ("Conjugated 1,3-Diene", "[CX3;!a]=[CX3;!a]-[CX3;!a]=[CX3;!a]", "Diels–Alder Diene", "N/A", "Four alternating double-bond carbons ready to snap shut into a 6-membered ring (100% atom economy).", "4π electron Diels–Alder diene undergoing concerted [4+2] cycloaddition."),
    ("Alkene", "[CX3;!a]=[CX3;!a]", "π-Bond / Dienophile", "N/A", "Electron-rich double bond that reacts in cycloadditions, epoxidations, or hydrogenations.", "C=C alkene π bond (electron-poor alkenes act as potent Diels–Alder dienophiles)."),
    ("Nitro Group", "[$([NX3](=O)=O),$([NX3+](=O)[O-])]", "Strong Electron-Withdrawer", "N/A", "Pulls electrons strongly out of rings and can be reduced cleanly to an -NH2 aniline.", "–NO2 inductive/resonance EWG; reduces to Ar-NH2 via H2 / Pd-C or Fe/HCl."),
    ("Nitrile", "[CX2]#[NX1]", "Electron-Withdrawer / Masked Acid", "N/A", "Compact C≡N triple bond; resists mild base yet hydrolyzes or reduces cleanly when pushed.", "R-C≡N polar aprotic/bioisosteric EWG; hydrolyzable to amide/carboxylic acid."),
    ("Sulfonamide", "[SX4](=O)(=O)[NX3]", "Acidic NH Linker", "pKa ~9.5–10.5", "Stable sulfonamide drug/agro linker whose N–H proton can hydrogen-bond or deprotonate.", "R-SO2NR'H: tetrahedral H-bond donor/acceptor isostere of carboxylic acids."),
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
            # Carbons bonded to heteroatoms (special case: aromatic C or sp2/sp C or acyl/carbonyl)
            for nb in atom.GetNeighbors():
                if nb.GetSymbol() == "C":
                    # Mark carbonyl/imine/nitrile/guanidine carbons & carbons attached to heteroatoms
                    bond = mol.GetBondBetweenAtoms(idx, nb.GetIdx())
                    if nb.GetIsAromatic():
                        # Keep heteroaromatic carbon only if heteroatom is exocyclic (e.g. phenol/aryl halide)
                        if not atom.GetIsAromatic():
                            marked.add(idx)
                    elif bond and bond.GetBondTypeAsDouble() >= 1.9:
                        marked.add(nb.GetIdx())
                    elif any(b.GetBondTypeAsDouble() >= 1.9 and b.GetOtherAtom(nb).GetSymbol() != "C" for b in nb.GetBonds()):
                        marked.add(nb.GetIdx())
        else:
            # Carbon-carbon multiple bonds (alkenes, alkynes)
            if not atom.GetIsAromatic():
                for bond in atom.GetBonds():
                    other = bond.GetOtherAtom(atom)
                    if other.GetSymbol() == "C" and bond.GetBondTypeAsDouble() >= 1.9:
                        marked.add(idx)
                        marked.add(other.GetIdx())

    # Connected components of marked atoms = Ertl IFG islands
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
            # Match overlapping Ertl IFG island if available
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

    # Include any novel Ertl IFG islands not covered by curated rules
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

    # Protecting group & chemoselectivity advisories
    warnings: List[str] = []
    g_names = {g["group_name"] for g in groups}
    if "Carboxylic Acid" in g_names and ("Primary / Secondary Amine" in g_names or "Aniline (Aryl Amine)" in g_names):
        warnings.append("Both –COOH and free –NH present: peptide coupling requires Boc/Fmoc N-protection to avoid self-polymerization.")
    if "Phenol" in g_names and "Acyl Chloride" in g_names:
        warnings.append("Reactive phenol –OH alongside acyl chloride risks self-esterification.")
    if "Primary / Secondary Amine" in g_names and "Alkyl Halide (Cl/Br/I)" in g_names:
        warnings.append("Amine + alkyl halide on the same molecule can undergo fast intramolecular cyclization or self-alkylation.")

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


REACTION_TEMPLATES: List[_RxnTemplate] = [
    _RxnTemplate(
        "amide_coupling",
        "Amide Coupling (Peptide Bond Formation)",
        "Acylation",
        "[C:1](=[O:2])[OH].[N;H2,H1;!$(NC=O):3]>>[C:1](=[O:2])[N:3]",
        "HATU or EDC/HOBt, DIPEA, DMF (r.t.)",
        0.0,
        "H₂O (+ coupling urea waste if stoichiometric)",
        "Snaps a carboxylic acid and an amine together into a rock-solid amide bond by releasing water.",
        "Dehydrative amidation R-COOH + HNR'₂ → R-CONR'₂ (+ H₂O).",
        arity=2,
    ),
    _RxnTemplate(
        "schotten_baumann",
        "Schotten–Baumann Acylation (Acyl Chloride)",
        "Acylation",
        "[C:1](=[O:2])Cl.[N,O;H2,H1;!$(NC=O);!$(OC=O):3]>>[C:1](=[O:2])[N,O:3]",
        "Et₃N or aqueous NaOH, CH₂Cl₂ (0 °C → r.t.)",
        0.0,
        "HCl (neutralized by Et₃N)",
        "Hyper-reactive acyl chloride attacks an amine or alcohol immediately to forge an amide or ester.",
        "Nucleophilic acyl substitution via tetrahedral intermediate releasing Cl⁻.",
        arity=2,
    ),
    _RxnTemplate(
        "fischer_esterification",
        "Fischer Esterification",
        "Acylation",
        "[C:1](=[O:2])[OH].[OX2H1;!$(OC=O);!$(Oa):3]>>[C:1](=[O:2])[O:3]",
        "cat. H₂SO₄ or HCl, reflux (remove H₂O)",
        0.0,
        "H₂O (benign)",
        "Cooks a carboxylic acid and an alcohol with acid catalyst to make a fruity-smelling ester and water.",
        "Acid-catalyzed acyl substitution R-COOH + R'OH ⇌ R-COOR' + H₂O.",
        arity=2,
    ),
    _RxnTemplate(
        "sn2_williamson",
        "Williamson Ether Synthesis (SN2)",
        "Substitution",
        "[OX2H1;!$(OC=O):1].[CX4:2][Cl,Br,I]>>[O:1][C:2]",
        "K₂CO₃ or NaH, DMF or acetone (50–80 °C)",
        0.0,
        "HX / halide salt",
        "Base pulls off an –OH proton so oxygen kicks out a halogen atom on a saturated carbon in one backside step.",
        "Concerted SN2 O-alkylation of alkoxide/phenoxide onto primary/benzylic R-X.",
        arity=2,
    ),
    _RxnTemplate(
        "n_alkylation",
        "Amine N-Alkylation (SN2)",
        "Substitution",
        "[N;H2,H1;!$(NC=O):1].[CX4:2][Cl,Br,I]>>[N:1][C:2]",
        "K₂CO₃ or Et₃N, MeCN (60 °C)",
        0.0,
        "HX / halide salt",
        "Nitrogen's lone pair attacks an alkyl halide carbon from behind, popping off Cl/Br/I to attach a new carbon chain.",
        "SN2 Menshutkin/N-alkylation (watch for over-alkylation with excess R-X).",
        arity=2,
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
    ),
    _RxnTemplate(
        "reductive_amination",
        "Reductive Amination",
        "Carbonyl + Amine",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1].[N;H2,H1;!$(NC=O):2]>>[C:1][N:2]",
        "NaBH(OAc)₃, AcOH, DCE (r.t.)",
        2.016,  # 2H from hydride donor
        "H₂O + Borate/Acetate salts",
        "Aldehyde or ketone joins with an amine to make a temporary imine, which NaBH(OAc)3 instantly locks into a single-bond amine.",
        "Acid-promoted iminium condensation + chemoselective NaBH(OAc)₃ hydride reduction.",
        arity=2,
    ),
    _RxnTemplate(
        "diels_alder",
        "Diels–Alder [4+2] Cycloaddition",
        "Pericyclic (100% AE)",
        "[CX3;!a:1]=[CX3;!a:2]-[CX3;!a:3]=[CX3;!a:4].[CX3;!a:5]=[CX3;!a:6]>>[C:1]1[C:2]=[C:3][C:4][C:5][C:6]1",
        "Heat (60–110 °C) or Lewis acid, toluene",
        0.0,
        "None (100% Atom Economy!)",
        "Four carbons of a diene and two carbons of a double bond snap together in a single concerted ring-closing dance—zero waste!",
        "Concerted [4π+2π] pericyclic cycloaddition; suprafacial stereospecific syn addition.",
        arity=2,
    ),
    _RxnTemplate(
        "cuaac_click",
        "CuAAC 'Click' Azide–Alkyne Cycloaddition",
        "Click Chemistry (100% AE)",
        "[#6:1]-[NX2]=[N+]=[N-].[CX2H1:2]#[CX2:3]>>[#6:1]n1nn[c:3][c:2]1",
        "CuSO₄ (5 mol%), Na-ascorbate, t-BuOH/H₂O (r.t.)",
        0.0,
        "None (100% Atom Economy!)",
        "Bioorthogonal 'click' snap: an azide and a terminal alkyne lock cleanly into a 1,4-disubstituted triazole ring at room temperature.",
        "Cu(I)-catalyzed [3+2] Huisgen dipolar cycloaddition forming 1,4-regioisomeric 1,2,3-triazoles.",
        arity=2,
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
    ),
    _RxnTemplate(
        "ester_hydrolysis",
        "Ester Saponification / Hydrolysis",
        "Cleavage (Single Reactant)",
        "[#6:1][C:2](=[O:3])[O][#6:4]>>[#6:1][C:2](=[O:3])O.[#6:4]O",
        "LiOH or NaOH, THF/H₂O, then H₃O⁺ workup",
        18.015,  # + H2O
        "None beyond stoichiometric OH⁻ workup",
        "Splits an ester right down the middle with water/base back into a carboxylic acid and an alcohol.",
        "Base-mediated acyl-oxygen B_AC2 cleavage yielding carboxylic acid + alcohol upon acidification.",
        arity=1,
    ),
    _RxnTemplate(
        "carbonyl_reduction",
        "NaBH4 Carbonyl Reduction",
        "Reduction (Single Reactant)",
        "[CX3;H1,H0;!$(C(O)=O);!$(C(N)=O):1]=[OX1]>>[C:1][OH]",
        "NaBH₄, MeOH (0 °C → r.t.)",
        2.016,
        "Borate salts after workup",
        "Delivers hydride (H⁻) to a ketone or aldehyde C=O double bond, converting it smoothly into an –OH alcohol.",
        "Chemoselective nucleophilic hydride reduction of aldehyde/ketone (leaves esters & acids untouched).",
        arity=1,
    ),
    _RxnTemplate(
        "alcohol_oxidation",
        "Dess–Martin Alcohol Oxidation",
        "Oxidation (Single Reactant)",
        "[CX4;H2,H1:1][OX2H1]>>[C:1]=O",
        "Dess–Martin Periodinane (DMP), CH₂Cl₂ (r.t.)",
        0.0,
        "AcOH + Iodane byproduct (-H₂)",
        "Strips two hydrogens from a primary or secondary –OH alcohol to forge a crisp aldehyde or ketone C=O bond.",
        "Mild neutral hypervalent iodine(V) oxidation of primary/secondary alcohols without over-oxidation.",
        arity=1,
    ),
    _RxnTemplate(
        "nitro_reduction",
        "Nitro → Aniline Reduction",
        "Reduction (Single Reactant)",
        "[c:1][$([NX3](=O)=O),$([NX3+](=O)[O-])]>>[c:1][NH2]",
        "H₂ (1 atm), 10% Pd/C, EtOH (r.t.)",
        6.048,
        "2 H₂O (clean catalytic hydrogenation)",
        "Hydrogen gas over palladium swaps the electron-withdrawing –NO2 group cleanly into a nucleophilic –NH2 aniline.",
        "Catalytic hydrogenation (or Fe/NH₄Cl Béchamp reduction) converting Ar-NO₂ → Ar-NH₂.",
        arity=1,
    ),
    _RxnTemplate(
        "electrophilic_bromination",
        "Aromatic Electrophilic Bromination",
        "EAS (Single Reactant)",
        "[cH1;R:1]>>[c:1]Br",
        "NBS or Br₂ / FeBr₃, CH₂Cl₂ (0 °C → r.t.)",
        159.808,  # Br2
        "HBr (or succinimide with NBS)",
        "Attaches a bromine handle onto an electron-rich aromatic ring—ready for Suzuki cross-coupling next!",
        "Electrophilic aromatic substitution installing Ar–Br handle.",
        arity=1,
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

    # Fix urea reaction SMARTS slightly: capture carbon of isocyanate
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
                # For multi-product templates (hydrolysis), keep all fragments; for coupling, keep largest organic product
                for pmol in tup:
                    try:
                        Chem.SanitizeMol(pmol)
                        p_canon = Chem.MolToSmiles(pmol, isomericSmiles=True, canonical=True)
                        if p_canon in prod_map:
                            continue
                        p_std, p_canon, p_formula = Chem.MolFromSmiles(p_canon), p_canon, rdMolDescriptors.CalcMolFormula(pmol)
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
            # Also capture secondary products nicely (e.g. ester hydrolysis -> acid + alcohol)
            if prod_map and tmpl.arity == 2:
                break

        if not prod_map:
            continue

        products = sorted(prod_map.values(), key=lambda x: x["mw"], reverse=True)[:4]
        # Sum all products for hydrolysis vs largest major product for 2-component coupling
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

    # Prefer 2-component reactions when 2 reactants provided, then highest Atom Economy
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
                "No textbook reaction matched these two reactants directly. Try pairing an acid + amine, amine + alkyl halide, aryl halide + boronic acid, or diene + alkene!"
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

    # Klopman-Salem FMO gap: smaller |LUMO_elec - HOMO_nuc| = stronger frontier orbital overlap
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


REACTION_PRESETS: List[Dict[str, str]] = [
    {
        "title": "Aspirin Synthesis (Acylation)",
        "reactant_a": "O=C(O)c1ccccc1O",
        "name_a": "Salicylic Acid",
        "reactant_b": "CC(=O)Cl",
        "name_b": "Acetyl Chloride",
        "highlight": "Phenolic OH + Acetyl Chloride → Aspirin via Schotten–Baumann acylation",
    },
    {
        "title": "Amide Coupling (HATU)",
        "reactant_a": "O=C(O)c1ccccc1",
        "name_a": "Benzoic Acid",
        "reactant_b": "CCN",
        "name_b": "Ethylamine",
        "highlight": "Classic medicinal-chemistry amide bond formation (+ benign H2O)",
    },
    {
        "title": "Suzuki Biaryl Cross-Coupling",
        "reactant_a": "Cc1ccc(Br)cc1",
        "name_a": "4-Bromotoluene",
        "reactant_b": "OB(O)c1ccccc1",
        "name_b": "Phenylboronic Acid",
        "highlight": "Pd-catalyzed sp²–sp² coupling forging 4-Methylbiphenyl",
    },
    {
        "title": "Diels–Alder (100% Atom Economy)",
        "reactant_a": "C=CC=C",
        "name_a": "1,3-Butadiene",
        "reactant_b": "C=CC#N",
        "name_b": "Acrylonitrile",
        "highlight": "[4+2] cycloaddition snapping cleanly into a cyclohexene with zero waste",
    },
    {
        "title": "Williamson Ether (Agro Auxin-Like)",
        "reactant_a": "Oc1ccc(Cl)cc1Cl",
        "name_a": "2,4-Dichlorophenol",
        "reactant_b": "CCOC(=O)CBr",
        "name_b": "Ethyl Bromoacetate",
        "highlight": "SN2 O-alkylation building the ethyl ester pro-herbicide of 2,4-D!",
    },
    {
        "title": "CuAAC Click Triazole (100% AE)",
        "reactant_a": "Cc1ccc(N=[N+]=[N-])cc1",
        "name_a": "4-Tolyl Azide",
        "reactant_b": "C#Cc1ccccc1",
        "name_b": "Phenylacetylene",
        "highlight": "Room-temperature copper-catalyzed click synthesis of a 1,2,3-triazole",
    },
    {
        "title": "Reductive Amination",
        "reactant_a": "O=Cc1ccccc1",
        "name_a": "Benzaldehyde",
        "reactant_b": "CCN",
        "name_b": "Ethylamine",
        "highlight": "One-pot imine formation + NaBH(OAc)3 reduction to a secondary amine",
    },
    {
        "title": "Carbonyl Reduction (NaBH4)",
        "reactant_a": "CC(=O)c1ccc(Cl)cc1",
        "name_a": "4-Chloroacetophenone",
        "reactant_b": "",
        "name_b": "",
        "highlight": "Single-reactant hydride reduction converting ketone → secondary alcohol",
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
        "id": "rq_diels_alder",
        "title": "Quiz #2 · Zero-Waste Cycloaddition",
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
        "id": "rq_suzuki",
        "title": "Quiz #3 · Nobel-Prize Biaryl Coupling",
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
        "title": "Quiz #4 · Building a Pro-Herbicide Ester",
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
        "title": "Quiz #5 · One-Pot Reductive Amination",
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
        "id": "rq_click",
        "title": "Quiz #6 · Bioorthogonal Click Ring",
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
