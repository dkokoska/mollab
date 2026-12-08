import math
import os
import sys
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem, DataStructs, RDConfig
from rdkit.Chem import (
    AllChem,
    Crippen,
    Descriptors,
    FilterCatalog,
    GraphDescriptors,
    Lipinski,
    MACCSkeys,
    QED,
    rdDepictor,
    rdFingerprintGenerator,
    rdFMCS,
    rdMolDescriptors,
)
from rdkit.Chem.Draw import rdMolDraw2D
from rdkit.Chem.MolStandardize import rdMolStandardize

_MORGAN_GEN = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=2048)

_FILTER_PARAMS_PAINS = FilterCatalog.FilterCatalogParams()
_FILTER_PARAMS_PAINS.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)
_PAINS_CATALOG = FilterCatalog.FilterCatalog(_FILTER_PARAMS_PAINS)

_FILTER_PARAMS_BRENK = FilterCatalog.FilterCatalogParams()
_FILTER_PARAMS_BRENK.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.BRENK)
_BRENK_CATALOG = FilterCatalog.FilterCatalog(_FILTER_PARAMS_BRENK)

_SASCORER = None
_SASCORER_ATTEMPTED = False


def _get_sascorer():
    global _SASCORER, _SASCORER_ATTEMPTED
    if _SASCORER_ATTEMPTED:
        return _SASCORER
    _SASCORER_ATTEMPTED = True
    try:
        sa_dir = os.path.join(RDConfig.RDContribDir, "SA_Score")
        if os.path.isdir(sa_dir):
            if sa_dir not in sys.path:
                sys.path.insert(0, sa_dir)
            import sascorer  # type: ignore

            _SASCORER = sascorer
    except Exception:
        _SASCORER = None
    return _SASCORER


_ACID_SMARTS: List[Tuple[str, float, Chem.Mol]] = []
_BASE_SMARTS: List[Tuple[str, float, Chem.Mol]] = []

for label, pka, sma in (
    ("Sulfonic / Phosphonic", 2.0, "[SX4](=O)(=O)[OX2H1]"),
    ("Carboxylic acid", 4.2, "C(=O)[OX2H1]"),
    ("Tetrazole", 4.9, "c1nnn[nH]1"),
    ("Acylsulfonamide", 4.8, "C(=O)[NX3H1]S(=O)(=O)"),
    ("Sulfonamide", 9.6, "[SX4](=O)(=O)[NX3H1,NX3H2]"),
    ("Phenol / Enol", 9.9, "[OX2H1]c1ccccc1"),
    ("Imide", 9.5, "C(=O)[NX3H1]C(=O)"),
):
    pat = Chem.MolFromSmarts(sma)
    if pat is not None:
        _ACID_SMARTS.append((label, pka, pat))

for label, pka, sma in (
    ("Guanidine / Amidine", 12.2, "[NX3,NX2;!$(NC=O)]=[CX3]([NX3])[NX3]"),
    ("Aliphatic tertiary amine", 9.6, "[NX3;H0;!$(NC=O);!$(NS=O);!$(N[a]);!$(N=[N,C,S])]([CX4])([CX4])[CX4]"),
    ("Aliphatic secondary amine", 10.2, "[NX3;H1;!$(NC=O);!$(NS=O);!$(N[a]);!$(N=[N,C,S])]([CX4])[CX4]"),
    ("Aliphatic primary amine", 10.3, "[NX3;H2;!$(NC=O);!$(NS=O);!$(N[a])][CX4]"),
    ("Piperidine / Piperazine NH", 9.8, "[NX3;H1,H0;r6;!$(NC=O);!$(NS=O);!$(N[a])]"),
    ("Imidazole / Benzimidazole", 7.0, "c1nc[nH]c1"),
    ("Pyridine / Quinoline", 5.2, "[nX2;r6;+0]"),
    ("Aniline", 4.6, "[NX3;H2,H1;!$(NC=O);!$(NS=O)][a]"),
):
    pat = Chem.MolFromSmarts(sma)
    if pat is not None:
        _BASE_SMARTS.append((label, pka, pat))


def standardize_smiles(smiles: str) -> Tuple[Chem.Mol, str, str, str]:
    raw = (smiles or "").strip()
    if not raw:
        raise ValueError("Enter a SMILES string.")
    mol = Chem.MolFromSmiles(raw)
    if mol is None:
        raise ValueError("Invalid SMILES syntax — could not parse molecular graph.")
    if "." in raw or len(Chem.GetMolFrags(mol)) > 1:
        chooser = rdMolStandardize.LargestFragmentChooser(preferOrganic=True)
        mol = chooser.choose(mol)
    Chem.SanitizeMol(mol)
    canonical = Chem.MolToSmiles(mol, isomericSmiles=True, canonical=True)
    try:
        inchikey = Chem.MolToInchiKey(mol) or ""
    except Exception:
        inchikey = ""
    formula = rdMolDescriptors.CalcMolFormula(mol)
    return mol, canonical, inchikey, formula


def render_svg(
    mol: Chem.Mol,
    highlight_atoms: Optional[List[int]] = None,
    highlight_atom_colors: Optional[Dict[int, Tuple[float, float, float]]] = None,
    width: int = 360,
    height: int = 240,
) -> str:
    draw_mol = Chem.Mol(mol)
    try:
        rdDepictor.Compute2DCoords(draw_mol)
    except Exception:
        pass
    drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
    opts = drawer.drawOptions()
    opts.clearBackground = True
    opts.bondLineWidth = 2.0
    opts.padding = 0.08
    if highlight_atoms:
        colors = highlight_atom_colors or {idx: (0.94, 0.27, 0.27) for idx in highlight_atoms}
        drawer.DrawMolecule(draw_mol, highlightAtoms=list(highlight_atoms), highlightAtomColors=colors)
    else:
        drawer.DrawMolecule(draw_mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText()


def render_mcs_diff_svg(
    target_mol: Chem.Mol,
    analog_mol: Chem.Mol,
    width: int = 300,
    height: int = 190,
) -> Tuple[str, int]:
    """Render analog with MCS shared atoms in emerald and differing atoms in amber."""
    mcs_res = rdFMCS.FindMCS(
        [target_mol, analog_mol],
        timeout=1,
        ringMatchesRingOnly=True,
        completeRingsOnly=True,
    )
    a_mol = Chem.Mol(analog_mol)
    matched_atoms: List[int] = []
    if mcs_res and mcs_res.numAtoms >= 3 and mcs_res.smartsString:
        pat = Chem.MolFromSmarts(mcs_res.smartsString)
        if pat is not None:
            match = a_mol.GetSubstructMatch(pat)
            if match:
                matched_atoms = list(match)
            try:
                t_copy = Chem.Mol(target_mol)
                rdDepictor.Compute2DCoords(t_copy)
                AllChem.GenerateDepictionMatching2DStructure(a_mol, t_copy, refPatt=pat)
            except Exception:
                rdDepictor.Compute2DCoords(a_mol)
    else:
        rdDepictor.Compute2DCoords(a_mol)

    matched_set = set(matched_atoms)
    colors: Dict[int, Tuple[float, float, float]] = {}
    highlights: List[int] = []
    for idx in range(a_mol.GetNumAtoms()):
        highlights.append(idx)
        if idx in matched_set:
            colors[idx] = (0.20, 0.83, 0.60)  # emerald shared core
        else:
            colors[idx] = (0.98, 0.68, 0.15)  # amber substituent difference

    drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
    opts = drawer.drawOptions()
    opts.clearBackground = True
    opts.bondLineWidth = 1.8
    opts.padding = 0.08
    if highlights:
        drawer.DrawMolecule(a_mol, highlightAtoms=highlights, highlightAtomColors=colors)
    else:
        drawer.DrawMolecule(a_mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText(), int(mcs_res.numAtoms if mcs_res else 0)


def compute_sa_score(mol: Chem.Mol) -> float:
    scorer = _get_sascorer()
    if scorer is not None:
        try:
            return round(float(scorer.calculateScore(mol)), 2)
        except Exception:
            pass
    # Safe deterministic fallback if contrib SA_Score isn't found
    spiro = rdMolDescriptors.CalcNumSpiroAtoms(mol)
    bridge = rdMolDescriptors.CalcNumBridgeheadAtoms(mol)
    stereo = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
    rings = rdMolDescriptors.CalcNumRings(mol)
    bertz = GraphDescriptors.BertzCT(mol)
    score = 1.4 + min(4.0, bertz / 300.0) + 0.35 * stereo + 0.7 * (spiro + bridge) + 0.15 * max(0, rings - 2)
    return round(max(1.0, min(10.0, score)), 2)


def estimate_ionization_and_pka(mol: Chem.Mol, clogp: float) -> Tuple[Dict[str, Any], float]:
    acid_hits: List[float] = []
    for _lbl, pka, pat in _ACID_SMARTS:
        if mol.HasSubstructMatch(pat):
            acid_hits.append(pka)

    base_hits: List[float] = []
    for _lbl, pka, pat in _BASE_SMARTS:
        if mol.HasSubstructMatch(pat):
            base_hits.append(pka)

    acid_pka = round(min(acid_hits), 2) if acid_hits else None
    base_pka = round(max(base_hits), 2) if base_hits else None

    if acid_pka is not None and base_pka is not None and base_pka >= 6.0 and acid_pka <= 8.5:
        ion_type = "zwitterion"
        dom_pka = acid_pka
    elif acid_pka is not None and (base_pka is None or acid_pka < 7.5):
        ion_type = "acid"
        dom_pka = acid_pka
    elif base_pka is not None:
        ion_type = "base"
        dom_pka = base_pka
    else:
        ion_type = "neutral"
        dom_pka = None

    # Henderson-Hasselbalch LogD at physiological pH 7.4
    ph = 7.4
    denom = 1.0
    if acid_pka is not None and ph - acid_pka > -2.0:
        denom += 10.0 ** (ph - acid_pka)
    if base_pka is not None and base_pka - ph > -2.0:
        denom += 10.0 ** (base_pka - ph)
    logd_74 = clogp - math.log10(max(1.0, denom))

    return (
        {
            "ionization_type": ion_type,
            "acidic_pka": acid_pka,
            "basic_pka": base_pka,
            "dominant_pka": dom_pka,
        },
        round(float(logd_74), 2),
    )


def _mpo_component_desc(val: float, low: float, high: float) -> float:
    if val <= low:
        return 1.0
    if val >= high:
        return 0.0
    return (high - val) / (high - low)


def _mpo_component_tpsa(tpsa: float) -> float:
    if 40.0 <= tpsa <= 90.0:
        return 1.0
    if tpsa <= 20.0 or tpsa >= 120.0:
        return 0.0
    if tpsa < 40.0:
        return (tpsa - 20.0) / 20.0
    return (120.0 - tpsa) / 30.0


def compute_cns_mpo(
    mw: float,
    clogp: float,
    logd_74: float,
    tpsa: float,
    hbd: int,
    basic_pka: Optional[float],
) -> float:
    pka_val = basic_pka if basic_pka is not None else 7.0
    score = (
        _mpo_component_desc(clogp, 3.0, 5.0)
        + _mpo_component_desc(logd_74, 2.0, 4.0)
        + _mpo_component_desc(mw, 360.0, 500.0)
        + _mpo_component_tpsa(tpsa)
        + _mpo_component_desc(float(hbd), 0.5, 3.5)
        + _mpo_component_desc(pka_val, 8.0, 10.0)
    )
    return round(float(score), 2)


def compute_esol(mol: Chem.Mol, mw: float, clogp: float, rotb: int) -> Dict[str, Any]:
    """Delaney (2004) ESOL aqueous solubility estimation."""
    heavy = max(1, mol.GetNumHeavyAtoms())
    arom_atoms = sum(1 for a in mol.GetAtoms() if a.GetIsAromatic())
    ap = arom_atoms / float(heavy)
    logs = 0.16 - 0.63 * clogp - 0.0062 * mw + 0.066 * rotb - 0.74 * ap
    mol_per_l = 10.0 ** max(-20.0, min(10.0, logs))
    mg_ml = mol_per_l * mw

    if logs > -1.0:
        cls = "Highly Soluble"
    elif logs > -3.0:
        cls = "Soluble"
    elif logs > -4.5:
        cls = "Moderately Soluble"
    elif logs > -6.0:
        cls = "Poorly Soluble"
    else:
        cls = "Practically Insoluble"

    return {
        "esol_logs": round(float(logs), 2),
        "esol_mg_ml": float(f"{mg_ml:.4g}"),
        "solubility_class": cls,
    }


def compute_boiled_egg(wlogp: float, tpsa: float) -> Dict[str, Any]:
    """Daina & Zoete (2016) BOILED-Egg passive GI absorption & BBB penetration ellipses."""
    # Yolk (BBB+) ellipse: center (71.051, 2.288)? Exact published parameters:
    # HIA (white): ((TPSA - 71.051)^2 / (142.081/2)^2) + ((WLOGP - 2.288)^2 / (8.740/2)^2) <= 1
    # BBB (yolk):  ((TPSA - 38.117)^2 / (82.061/2)^2)  + ((WLOGP - 3.177)^2 / (5.557/2)^2) <= 1
    hia = (((tpsa - 71.051) / 71.0405) ** 2 + ((wlogp - 2.288) / 4.370) ** 2) <= 1.0
    bbb = (((tpsa - 38.117) / 41.0305) ** 2 + ((wlogp - 3.177) / 2.7785) ** 2) <= 1.0
    if bbb:
        region = "BBB+ (Yolk)"
    elif hia:
        region = "HIA+ (White)"
    else:
        region = "Outside Egg"
    return {
        "wlogp": round(float(wlogp), 2),
        "tpsa": round(float(tpsa), 2),
        "hia_in_egg": bool(hia or bbb),
        "bbb_in_yolk": bool(bbb),
        "region": region,
    }


def detect_structural_alerts(mol: Chem.Mol) -> Tuple[List[Dict[str, Any]], List[int]]:
    from .alerts import evaluate_structural_alerts

    alerts, all_atoms, _ = evaluate_structural_alerts(mol)
    return alerts, all_atoms


def morgan_fp_bytes(mol: Chem.Mol) -> bytes:
    fp = _MORGAN_GEN.GetFingerprint(mol)
    return fp.ToBitString().encode("ascii")


def tanimoto_from_bytes(fp1_bytes: bytes, fp2_bytes: bytes) -> float:
    if not fp1_bytes or not fp2_bytes:
        return 0.0
    b1 = DataStructs.CreateFromBitString(fp1_bytes.decode("ascii"))
    b2 = DataStructs.CreateFromBitString(fp2_bytes.decode("ascii"))
    return round(float(DataStructs.TanimotoSimilarity(b1, b2)), 4)


def compute_morgan_and_maccs(mol: Chem.Mol) -> Tuple[Any, Any]:
    return _MORGAN_GEN.GetFingerprint(mol), MACCSkeys.GenMACCSKeys(mol)


def compute_full_rdkit_profile(
    smiles: str,
    name: Optional[str] = None,
    *,
    conn: Optional[Any] = None,
    domain_profile: str = "agro_herbicide",
) -> Dict[str, Any]:
    mol, canonical, inchikey, formula = standardize_smiles(smiles)
    mw = float(Descriptors.MolWt(mol))
    exact_mw = float(Descriptors.ExactMolWt(mol))
    clogp = float(Crippen.MolLogP(mol))
    tpsa = float(rdMolDescriptors.CalcTPSA(mol))
    hbd = int(Lipinski.NumHDonors(mol))
    hba = int(Lipinski.NumHAcceptors(mol))
    rotb = int(Lipinski.NumRotatableBonds(mol))
    fsp3 = float(rdMolDescriptors.CalcFractionCSP3(mol))
    heavy = int(mol.GetNumHeavyAtoms())
    rings = int(rdMolDescriptors.CalcNumRings(mol))
    arom_rings = int(rdMolDescriptors.CalcNumAromaticRings(mol))
    aliph_rings = int(rdMolDescriptors.CalcNumAliphaticRings(mol))
    mr = float(Crippen.MolMR(mol))
    formal_charge = int(Chem.GetFormalCharge(mol))
    qed_val = float(QED.qed(mol))
    sa_val = compute_sa_score(mol)

    ion_info, logd_74 = estimate_ionization_and_pka(mol, clogp)
    cns_mpo = compute_cns_mpo(mw, clogp, logd_74, tpsa, hbd, ion_info.get("basic_pka"))
    solubility = compute_esol(mol, mw, clogp, rotb)
    boiled_egg = compute_boiled_egg(clogp, tpsa)

    lipinski_viol = sum(
        [
            1 if mw > 500.0 else 0,
            1 if clogp > 5.0 else 0,
            1 if hbd > 5 else 0,
            1 if hba > 10 else 0,
        ]
    )
    veber_pass = bool(rotb <= 10 and tpsa <= 140.0)
    egan_pass = bool(clogp <= 5.88 and tpsa <= 131.6)
    num_atoms = int(mol.GetNumAtoms())
    ghose_pass = bool(
        160.0 <= mw <= 480.0
        and -0.4 <= clogp <= 5.6
        and 40.0 <= mr <= 130.0
        and 20 <= num_atoms <= 70
    )

    from .alerts import evaluate_structural_alerts

    alerts, alert_atoms, atom_colors = evaluate_structural_alerts(
        mol,
        conn=conn,
        domain_profile=domain_profile,
    )
    svg_clean = render_svg(mol)
    svg_alerts = (
        render_svg(mol, highlight_atoms=alert_atoms, highlight_atom_colors=atom_colors)
        if alert_atoms
        else svg_clean
    )

    display_name = (name or "").strip() or canonical[:28]

    return {
        "mol": mol,
        "name": display_name,
        "input_smiles": smiles.strip(),
        "canonical_smiles": canonical,
        "inchikey": inchikey,
        "formula": formula,
        "svg": svg_clean,
        "svg_alerts": svg_alerts,
        "descriptors": {
            "mw": round(mw, 2),
            "exact_mw": round(exact_mw, 4),
            "clogp": round(clogp, 2),
            "logd_74": logd_74,
            "tpsa": round(tpsa, 2),
            "hbd": hbd,
            "hba": hba,
            "rotb": rotb,
            "fsp3": round(fsp3, 3),
            "heavy_atoms": heavy,
            "rings": rings,
            "aromatic_rings": arom_rings,
            "aliphatic_rings": aliph_rings,
            "molar_refractivity": round(mr, 2),
            "formal_charge": formal_charge,
            "qed": round(qed_val, 3),
            "sa_score": sa_val,
            "cns_mpo": cns_mpo,
        },
        "solubility": solubility,
        "boiled_egg": boiled_egg,
        "ionization": ion_info,
        "rules": {
            "lipinski_violations": lipinski_viol,
            "lipinski_pass": lipinski_viol <= 1,
            "veber_pass": veber_pass,
            "egan_pass": egan_pass,
            "ghose_pass": ghose_pass,
        },
        "alerts": alerts,
    }
