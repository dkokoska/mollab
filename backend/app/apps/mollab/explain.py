import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import Chem
from rdkit.Chem import rdMolDescriptors

from .admet import ENDPOINT_CATALOG, predict_admet, predict_admet_batch
from .chem import compute_full_rdkit_profile, detect_structural_alerts, render_svg, standardize_smiles

RISK_ENDPOINTS = {"hERG", "DILI", "AMES", "CYP3A4_Veith", "ClinTox"}
FAVORABLE_ENDPOINTS = {"HIA_Hou", "BBB_Martins"}
SUPPORTED_ADMET_ENDPOINTS = RISK_ENDPOINTS | FAVORABLE_ENDPOINTS

_ENDPOINT_META = {row[0]: row for row in ENDPOINT_CATALOG}


def _perturb_atom_smiles(mol: Chem.Mol, atom_idx: int) -> Optional[str]:
    """Create a valid structural perturbation by ablating terminal atoms or neutralizing heteroatoms."""
    atom = mol.GetAtomWithIdx(atom_idx)
    rw = Chem.RWMol(mol)
    if atom.GetDegree() <= 1 and mol.GetNumHeavyAtoms() > 3:
        rw.RemoveAtom(atom_idx)
    elif atom.GetAtomicNum() != 6:
        a = rw.GetAtomWithIdx(atom_idx)
        a.SetAtomicNum(6)
        a.SetFormalCharge(0)
        a.SetNoImplicit(False)
        a.SetNumExplicitHs(0)
    else:
        # Internal carbon: neutralize charge or skip if deleting breaks ring
        if atom.IsInRing():
            return None
        if atom.GetDegree() == 2 and mol.GetNumHeavyAtoms() > 4:
            # Collapse -CH2- or replace with H-capped split? Skip disconnected fragments.
            return None
        return None

    try:
        Chem.SanitizeMol(rw)
        frags = Chem.GetMolFrags(rw, asMols=False)
        if len(frags) != 1:
            return None
        return Chem.MolToSmiles(rw, isomericSmiles=True, canonical=True)
    except Exception:
        return None


def compute_atom_attribution(
    conn: sqlite3.Connection,
    smiles: str,
    mode: str = "clogp",
    endpoint: str = "hERG",
) -> Dict[str, Any]:
    prof = compute_full_rdkit_profile(smiles)
    mol = prof["mol"]
    canonical = prof["canonical_smiles"]
    n_atoms = mol.GetNumAtoms()
    m_norm = (mode or "clogp").strip().lower()

    if m_norm == "clogp":
        raw_contribs = rdMolDescriptors._CalcCrippenContribs(mol)
        vals = [float(c[0]) for c in raw_contribs]
        max_abs = max([abs(v) for v in vals] + [0.25])
        colors: Dict[int, Tuple[float, float, float]] = {}
        highlights: List[int] = []
        top_atoms: List[Dict[str, Any]] = []

        for idx, val in enumerate(vals):
            atom = mol.GetAtomWithIdx(idx)
            frac = min(1.0, abs(val) / max_abs)
            if abs(val) >= 0.04:
                highlights.append(idx)
                if val > 0:
                    # Rose/Red intensity for lipophilic contribution
                    colors[idx] = (0.96, max(0.25, 0.85 - 0.60 * frac), max(0.25, 0.82 - 0.58 * frac))
                else:
                    # Cyan/Blue intensity for hydrophilic contribution
                    colors[idx] = (max(0.20, 0.82 - 0.62 * frac), max(0.55, 0.90 - 0.12 * frac), 0.98)
            top_atoms.append(
                {
                    "atom_idx": idx,
                    "symbol": atom.GetSymbol(),
                    "contribution": round(val, 3),
                    "note": "Lipophilic (+logP)" if val > 0 else "Hydrophilic / Polar (-logP)",
                }
            )

        top_atoms.sort(key=lambda r: abs(r["contribution"]), reverse=True)
        svg = render_svg(mol, highlight_atoms=highlights, highlight_atom_colors=colors)
        return {
            "canonical_smiles": canonical,
            "mode": "clogp",
            "endpoint": "cLogP",
            "baseline_value": prof["descriptors"]["clogp"],
            "svg": svg,
            "legend_positive": "Red/Rose = increases LogP (lipophilic hotspot)",
            "legend_negative": "Blue/Cyan = lowers LogP (polar / water-loving)",
            "summary": f"Wildman-Crippen atomic LogP decomposition summing to cLogP {prof['descriptors']['clogp']}.",
            "top_atoms": top_atoms[:8],
        }

    if m_norm == "tpsa":
        vals = [float(v) for v in rdMolDescriptors._CalcTPSAContribs(mol)]
        max_val = max(vals + [1.0])
        colors = {}
        highlights = []
        top_atoms = []
        for idx, val in enumerate(vals):
            atom = mol.GetAtomWithIdx(idx)
            if val > 0.1:
                frac = min(1.0, val / max_val)
                highlights.append(idx)
                colors[idx] = (max(0.10, 0.65 - 0.50 * frac), 0.85, max(0.60, 0.95 - 0.10 * frac))
                top_atoms.append(
                    {
                        "atom_idx": idx,
                        "symbol": atom.GetSymbol(),
                        "contribution": round(val, 2),
                        "note": f"+{val:.1f} Å² polar surface",
                    }
                )
        top_atoms.sort(key=lambda r: r["contribution"], reverse=True)
        svg = render_svg(mol, highlight_atoms=highlights, highlight_atom_colors=colors)
        return {
            "canonical_smiles": canonical,
            "mode": "tpsa",
            "endpoint": "TPSA",
            "baseline_value": prof["descriptors"]["tpsa"],
            "svg": svg,
            "legend_positive": "Teal/Cyan = polar N/O surface area (Å²)",
            "legend_negative": "Unshaded = non-polar hydrocarbon scaffold",
            "summary": f"Ertl topological polar surface area contributions summing to {prof['descriptors']['tpsa']} Å².",
            "top_atoms": top_atoms[:8],
        }

    if m_norm == "alerts":
        alerts, alert_atoms = detect_structural_alerts(mol)
        colors = {idx: (0.95, 0.25, 0.30) for idx in alert_atoms}
        atom_notes: Dict[int, List[str]] = {}
        for al in alerts:
            for idx in al.get("atom_indices") or []:
                atom_notes.setdefault(idx, []).append(f"{al['catalog']}: {al['description']}")
        top_atoms = [
            {
                "atom_idx": idx,
                "symbol": mol.GetAtomWithIdx(idx).GetSymbol(),
                "contribution": float(len(notes)),
                "note": "; ".join(notes),
            }
            for idx, notes in sorted(atom_notes.items())
        ]
        svg = render_svg(mol, highlight_atoms=alert_atoms, highlight_atom_colors=colors)
        summary = (
            f"Highlighted {len(alert_atoms)} substructure alert atoms across {len(alerts)} PAINS/Brenk rule(s)."
            if alerts
            else "No PAINS or Brenk structural alert motifs detected."
        )
        return {
            "canonical_smiles": canonical,
            "mode": "alerts",
            "endpoint": "PAINS / Brenk",
            "baseline_value": float(len(alerts)),
            "svg": svg,
            "legend_positive": "Red = matched PAINS / Brenk toxicophore motif",
            "legend_negative": "Clean scaffold = no structural alerts",
            "summary": summary,
            "top_atoms": top_atoms[:8],
        }

    # Default / "admet": GPU counterfactual leave-one-atom-out occlusion
    ep_key = endpoint if endpoint in SUPPORTED_ADMET_ENDPOINTS else "hERG"
    base_admet = predict_admet(conn, canonical, prof, force=False)
    raw_base = base_admet.get("raw") or {}
    base_val = float(raw_base.get(ep_key, 0.0))

    # Select candidate atoms (cap at 32 prioritizing heteroatoms & terminal substituents)
    atom_indices = list(range(n_atoms))
    if n_atoms > 32:
        atom_indices.sort(
            key=lambda i: (
                0 if mol.GetAtomWithIdx(i).GetAtomicNum() != 6 else 1,
                0 if mol.GetAtomWithIdx(i).GetDegree() <= 1 else 1,
                i,
            )
        )
        atom_indices = atom_indices[:32]

    perturbed_map: Dict[int, str] = {}
    for idx in atom_indices:
        p_smi = _perturb_atom_smiles(mol, idx)
        if p_smi and p_smi != canonical:
            perturbed_map[idx] = p_smi

    unique_perturbed = sorted(set(perturbed_map.values()))
    admet_results = predict_admet_batch(conn, unique_perturbed) if unique_perturbed else {}

    is_risk = ep_key in RISK_ENDPOINTS
    contribs: Dict[int, float] = {}
    for idx, p_smi in perturbed_map.items():
        p_raw = (admet_results.get(p_smi) or {}).get("raw") or {}
        if ep_key in p_raw:
            contribs[idx] = base_val - float(p_raw[ep_key])

    max_abs = max([abs(v) for v in contribs.values()] + [0.05])
    colors = {}
    highlights = []
    top_atoms = []

    for idx, delta in contribs.items():
        atom = mol.GetAtomWithIdx(idx)
        frac = min(1.0, abs(delta) / max_abs)
        if abs(delta) >= 0.005:
            highlights.append(idx)
            if is_risk:
                if delta > 0:
                    # Increases risk -> Rose/Red
                    colors[idx] = (0.96, max(0.22, 0.80 - 0.58 * frac), max(0.25, 0.80 - 0.55 * frac))
                else:
                    # Lowers risk -> Emerald
                    colors[idx] = (0.18, max(0.55, 0.86 - 0.10 * frac), max(0.45, 0.68 - 0.15 * frac))
            else:
                if delta > 0:
                    # Increases favorable probability -> Emerald
                    colors[idx] = (0.18, max(0.55, 0.86 - 0.10 * frac), max(0.45, 0.68 - 0.15 * frac))
                else:
                    # Hurts favorable probability -> Amber
                    colors[idx] = (0.98, max(0.48, 0.82 - 0.30 * frac), 0.18)

        note = (
            ("Increases risk" if delta > 0 else "Protective (-risk)")
            if is_risk
            else ("Boosts permeability/prob" if delta > 0 else "Hurts permeability/prob")
        )
        top_atoms.append(
            {
                "atom_idx": idx,
                "symbol": atom.GetSymbol(),
                "contribution": round(delta, 4),
                "note": note,
            }
        )

    top_atoms.sort(key=lambda r: abs(r["contribution"]), reverse=True)
    ep_label = _ENDPOINT_META[ep_key][1] if ep_key in _ENDPOINT_META else ep_key
    svg = render_svg(mol, highlight_atoms=highlights, highlight_atom_colors=colors)

    return {
        "canonical_smiles": canonical,
        "mode": "admet",
        "endpoint": ep_key,
        "baseline_value": round(base_val, 4),
        "svg": svg,
        "legend_positive": (
            f"Red = group drives higher {ep_label}"
            if is_risk
            else f"Emerald = group promotes higher {ep_label}"
        ),
        "legend_negative": (
            f"Emerald = group dampens {ep_label}"
            if is_risk
            else f"Amber = group reduces {ep_label}"
        ),
        "summary": (
            f"Counterfactual GPU ADMET-AI occlusion across {len(unique_perturbed)} perturbations for {ep_label} (baseline {base_val:.3f})."
            if unique_perturbed
            else f"No valid single-atom counterfactual perturbations found for {ep_label}."
        ),
        "top_atoms": top_atoms[:8],
    }
