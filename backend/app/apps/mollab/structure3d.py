import math
from typing import Any, Dict, List, Tuple

from rdkit import Chem
from rdkit.Chem import AllChem, Lipinski, rdMolDescriptors

from .chem import standardize_smiles


def _classify_pmi_shape(npr1: float, npr2: float) -> str:
    # Sauer & Schwarz (2003) PMI triangle vertices: Rod=(0, 1), Disc=(0.5, 0.5), Sphere=(1, 1)
    d_rod = math.hypot(npr1 - 0.0, npr2 - 1.0)
    d_disc = math.hypot(npr1 - 0.5, npr2 - 0.5)
    d_sphere = math.hypot(npr1 - 1.0, npr2 - 1.0)
    best = min((d_rod, "Rod"), (d_disc, "Disc"), (d_sphere, "Sphere"), key=lambda x: x[0])
    return best[1]


def _count_intramolecular_hbonds(mol3d: Chem.Mol, conf_id: int) -> int:
    """Count donor(N/O)-to-acceptor(N/O) pairs <= 3.2 Å separated by >= 4 topological bonds."""
    donors = set()
    acceptors = set()
    for atom in mol3d.GetAtoms():
        z = atom.GetAtomicNum()
        if z in (7, 8):
            if atom.GetTotalNumHs() > 0 or any(n.GetAtomicNum() == 1 for n in atom.GetNeighbors()):
                donors.add(atom.GetIdx())
            acceptors.add(atom.GetIdx())

    if not donors or not acceptors:
        return 0

    conf = mol3d.GetConformer(conf_id)
    count = 0
    seen: set[Tuple[int, int]] = set()
    for d_idx in donors:
        p_d = conf.GetAtomPosition(d_idx)
        for a_idx in acceptors:
            if d_idx == a_idx:
                continue
            pair = (min(d_idx, a_idx), max(d_idx, a_idx))
            if pair in seen:
                continue
            path = Chem.GetShortestPath(mol3d, d_idx, a_idx)
            if len(path) - 1 < 4:
                continue
            p_a = conf.GetAtomPosition(a_idx)
            dist = p_d.Distance(p_a)
            if dist <= 3.2:
                seen.add(pair)
                count += 1
    return count


def embed_conformer_ensemble(smiles: str, num_confs: int = 10) -> Tuple[Chem.Mol, str, List[Tuple[int, float]]]:
    """Generate and force-field minimize ETKDGv3 conformers, sorted lowest energy first."""
    mol, canonical, _, _ = standardize_smiles(smiles)
    mol3d = Chem.AddHs(mol)

    params = AllChem.ETKDGv3()
    params.randomSeed = 42
    params.pruneRmsThresh = 0.5
    params.useSmallRingTorsions = True
    params.useMacrocycleTorsions = True

    n_req = max(1, min(32, int(num_confs)))
    cids = list(AllChem.EmbedMultipleConfs(mol3d, numConfs=n_req, params=params))
    if not cids:
        # Fallback with random coords for challenging polycycles
        params.useRandomCoords = True
        cids = list(AllChem.EmbedMultipleConfs(mol3d, numConfs=n_req, params=params))
    if not cids:
        raise ValueError("Could not embed 3D conformers for this molecular graph.")

    energies: List[Tuple[int, float]] = []
    try:
        res = AllChem.MMFFOptimizeMoleculeConfs(mol3d, maxIters=300)
        if len(res) == len(cids) and all(r[0] != -1 for r in res):
            energies = [(cid, float(res[i][1])) for i, cid in enumerate(cids)]
    except Exception:
        energies = []

    if not energies:
        try:
            res_uff = AllChem.UFFOptimizeMoleculeConfs(mol3d, maxIters=300)
            energies = [(cid, float(res_uff[i][1])) for i, cid in enumerate(cids)]
        except Exception:
            energies = [(cid, 0.0) for cid in cids]

    energies.sort(key=lambda item: item[1])
    return mol3d, canonical, energies


def generate_conformers(smiles: str, num_confs: int = 10) -> Dict[str, Any]:
    mol3d, canonical, energies = embed_conformer_ensemble(smiles, num_confs=num_confs)
    min_e = energies[0][1]

    conformers: List[Dict[str, Any]] = []
    for rank, (cid, e_kcal) in enumerate(energies, start=1):
        conformers.append(
            {
                "conf_id": int(cid),
                "rank": rank,
                "energy_kcal": round(e_kcal, 2),
                "rel_energy_kcal": round(max(0.0, e_kcal - min_e), 2),
                "molblock": Chem.MolToMolBlock(mol3d, confId=cid),
            }
        )

    best_cid = energies[0][0]
    npr1 = round(float(rdMolDescriptors.CalcNPR1(mol3d, confId=best_cid)), 3)
    npr2 = round(float(rdMolDescriptors.CalcNPR2(mol3d, confId=best_cid)), 3)
    shape_class = _classify_pmi_shape(npr1, npr2)

    rg = round(float(rdMolDescriptors.CalcRadiusOfGyration(mol3d, confId=best_cid)), 2)
    asph = round(float(rdMolDescriptors.CalcAsphericity(mol3d, confId=best_cid)), 3)
    spher = round(float(rdMolDescriptors.CalcSpherocityIndex(mol3d, confId=best_cid)), 3)
    try:
        vol_3d = round(float(AllChem.ComputeMolVolume(mol3d, confId=best_cid)), 1)
    except Exception:
        vol_3d = 0.0
    intramol_hb = _count_intramolecular_hbonds(mol3d, best_cid)

    mol_heavy = Chem.RemoveHs(mol3d)
    fsp3 = round(float(rdMolDescriptors.CalcFractionCSP3(mol_heavy)), 3)
    rotb = int(Lipinski.NumRotatableBonds(mol_heavy))

    return {
        "canonical_smiles": canonical,
        "conformer_count": len(conformers),
        "npr1": npr1,
        "npr2": npr2,
        "shape_class": shape_class,
        "radius_of_gyration": rg,
        "asphericity": asph,
        "spherocity": spher,
        "mol_volume_3d": vol_3d,
        "intramol_hbonds": intramol_hb,
        "fsp3": fsp3,
        "rotatable_bonds": rotb,
        "conformers": conformers,
    }
