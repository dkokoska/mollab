import math
import os
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from rdkit import Chem, RDConfig
from rdkit.Chem import AllChem, ChemicalFeatures, Crippen, Descriptors, rdMolDescriptors
from rdkit.Geometry import Point3D

from .chem import morgan_fp_bytes, render_svg, standardize_smiles, tanimoto_from_bytes
from .structure3d import embed_conformer_ensemble


_FACTORY: Optional[ChemicalFeatures.MolChemicalFeatureFactory] = None

_FAMILY_MAP: Dict[str, Tuple[str, str, float]] = {
    "Donor": ("Donor", "#38bdf8", 1.15),
    "Acceptor": ("Acceptor", "#f43f5e", 1.15),
    "Aromatic": ("Aromatic", "#a855f7", 1.35),
    "Hydrophobe": ("Hydrophobe", "#f59e0b", 1.30),
    "LumpedHydrophobe": ("Hydrophobe", "#f59e0b", 1.40),
    "NegIonizable": ("NegIonizable", "#ef4444", 1.25),
    "PosIonizable": ("PosIonizable", "#3b82f6", 1.25),
    "ZnBinder": ("MetalBinder", "#10b981", 1.25),
}

CURATED_PHARMACOPHORE_POOL: List[Dict[str, str]] = [
    {"name": "Mesotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"},
    {"name": "Sulcotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1"},
    {"name": "Tembotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(COCC(F)(F)F)c1Cl"},
    {"name": "Isoxaflutole", "smiles": "CS(=O)(=O)c1ccc(C(=O)c2conc2C2CC2)c(C(F)(F)F)c1"},
    {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
    {"name": "Dicamba", "smiles": "COc1c(C(=O)O)c(Cl)ccc1Cl"},
    {"name": "Triclopyr", "smiles": "O=C(O)COc1nc(Cl)c(Cl)cc1Cl"},
    {"name": "MCPA", "smiles": "Cc1cc(Cl)ccc1OCC(=O)O"},
    {"name": "Chlorimuron-ethyl", "smiles": "CCOC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(Cl)cc(OC)n1"},
    {"name": "Nicosulfuron", "smiles": "CN(C)C(=O)c1cccnc1S(=O)(=O)NC(=O)Nc1nc(OC)cc(OC)n1"},
    {"name": "Atrazine", "smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"},
    {"name": "Azoxystrobin", "smiles": "COC=C(C(=O)OC)c1ccccc1Oc1cc(Oc2ccccc2C#N)ncn1"},
    {"name": "Pyraclostrobin", "smiles": "COC(=O)N(OC)c1ccccc1COc1cc(-c2ccc(Cl)cc2)nn1"},
    {"name": "Fluxapyroxad", "smiles": "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1"},
    {"name": "Boscalid", "smiles": "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1"},
    {"name": "Bixafen", "smiles": "Cn1cc(C(=O)Nc2cc(F)c(F)cc2-c2ccc(Cl)c(Cl)c2)c(C(F)F)n1"},
    {"name": "Tebuconazole", "smiles": "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1"},
    {"name": "Fludioxonil", "smiles": "N#Cc1c[nH]cc1-c1cccc2c1OCO2"},
    {"name": "Chlorantraniliprole", "smiles": "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl"},
    {"name": "Imidacloprid", "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"},
    {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
    {"name": "Naproxen", "smiles": "COc1ccc2cc(C(C)C(=O)O)ccc2c1"},
    {"name": "Celecoxib", "smiles": "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1"},
    {"name": "Diflufenican", "smiles": "O=C(Nc1ccc(F)cc1F)c1cccnc1Oc1cccc(C(F)(F)F)c1"},
]


def _get_feature_factory() -> ChemicalFeatures.MolChemicalFeatureFactory:
    global _FACTORY
    if _FACTORY is None:
        fdef_path = os.path.join(RDConfig.RDDataDir, "BaseFeatures.fdef")
        _FACTORY = ChemicalFeatures.BuildFeatureFactory(fdef_path)
    return _FACTORY


def _extract_features_from_mol(mol: Chem.Mol, conf_id: int = 0) -> List[Dict[str, Any]]:
    """Extract deduplicated 3D pharmacophore centroids on a conformer."""
    factory = _get_feature_factory()
    raw_feats = factory.GetFeaturesForMol(mol, confId=conf_id)

    grouped: List[Dict[str, Any]] = []
    for feat in raw_feats:
        raw_fam = feat.GetFamily()
        if raw_fam not in _FAMILY_MAP:
            continue
        fam, color, radius = _FAMILY_MAP[raw_fam]
        pos = feat.GetPos(confId=conf_id)
        x, y, z = float(pos.x), float(pos.y), float(pos.z)
        atom_idxs = [int(i) for i in feat.GetAtomIds()]

        # Merge duplicate features of identical family within 1.5 A
        merged = False
        for g in grouped:
            if g["family"] != fam:
                continue
            dist = math.sqrt((g["x"] - x) ** 2 + (g["y"] - y) ** 2 + (g["z"] - z) ** 2)
            if dist <= 1.5:
                n = g["_count"]
                g["x"] = (g["x"] * n + x) / (n + 1)
                g["y"] = (g["y"] * n + y) / (n + 1)
                g["z"] = (g["z"] * n + z) / (n + 1)
                g["radius"] = max(g["radius"], radius)
                g["atom_indices"] = sorted(set(g["atom_indices"]) | set(atom_idxs))
                g["_count"] = n + 1
                merged = True
                break
        if not merged:
            grouped.append(
                {
                    "family": fam,
                    "color": color,
                    "radius": radius,
                    "x": x,
                    "y": y,
                    "z": z,
                    "atom_indices": sorted(set(atom_idxs)),
                    "_count": 1,
                }
            )

    order = {
        "MetalBinder": 0,
        "NegIonizable": 1,
        "PosIonizable": 2,
        "Donor": 3,
        "Acceptor": 4,
        "Aromatic": 5,
        "Hydrophobe": 6,
    }
    grouped.sort(key=lambda f: (order.get(f["family"], 9), -len(f["atom_indices"])))

    fam_counters: Dict[str, int] = {}
    out: List[Dict[str, Any]] = []
    for idx, f in enumerate(grouped, start=1):
        fam = f["family"]
        fam_counters[fam] = fam_counters.get(fam, 0) + 1
        out.append(
            {
                "id": f"F{idx}",
                "family": fam,
                "label": f"{fam} #{fam_counters[fam]}",
                "color": f["color"],
                "x": round(f["x"], 3),
                "y": round(f["y"], 3),
                "z": round(f["z"], 3),
                "radius": round(f["radius"], 2),
                "atom_indices": f["atom_indices"],
                "enabled": True,
            }
        )
    return out


def extract_pharmacophore(
    smiles: str,
    name: str = "",
    molblock: Optional[str] = None,
) -> Dict[str, Any]:
    """Extract interactive 3D pharmacophore features from a docked 3D pose or ETKDGv3 conformer."""
    t0 = time.perf_counter()
    raw_smi = (smiles or "").strip()
    mol_ref = None
    source = "etkdg_conformer"

    if molblock and molblock.strip():
        parsed_3d = Chem.MolFromMolBlock(molblock, removeHs=False, sanitize=True)
        if parsed_3d is not None and parsed_3d.GetNumConformers() > 0:
            mol_ref = Chem.RemoveHs(parsed_3d)
            if not raw_smi:
                raw_smi = Chem.MolToSmiles(mol_ref, isomericSmiles=True)
            source = "docked_pose"

    mol2d, canonical, _, _ = standardize_smiles(raw_smi)
    if mol_ref is None:
        mol3d, canonical, energies = embed_conformer_ensemble(canonical, num_confs=4)
        best_cid = energies[0][0] if energies else mol3d.GetConformer(0).GetId()
        # Keep heavy-atom molecule with selected 3D conformer so indices match 2D graph
        mol_ref = Chem.RemoveHs(mol3d)
        # Re-extract single best conformer
        conf = mol_ref.GetConformer(best_cid)
        single = Chem.Mol(mol_ref)
        single.RemoveAllConformers()
        single.AddConformer(Chem.Conformer(conf), assignId=True)
        mol_ref = single

    features = _extract_features_from_mol(mol_ref, conf_id=mol_ref.GetConformer(0).GetId())
    molblock_out = Chem.MolToMolBlock(mol_ref)
    svg = render_svg(mol2d, width=240, height=145)

    counts: Dict[str, int] = {}
    for f in features:
        counts[f["family"]] = counts.get(f["family"], 0) + 1

    disp_name = (name or "").strip() or canonical[:24]
    source_desc = "active docked 3D pose" if source == "docked_pose" else "lowest-energy ETKDGv3 3D conformer"
    counts_txt = ", ".join(f"{k}:{v}" for k, v in counts.items()) or "none"

    plain_summary = (
        f"Mapped {len(features)} key 3D binding features ('key-teeth') on {disp_name} from its {source_desc}. "
        f"Toggle spheres on/off to define the essential 3D pattern, then screen for completely new 2D scaffolds that preserve this exact geometry."
    )
    chemist_summary = (
        f"RDKit BaseFeatures ({source}) | Features={len(features)} [{counts_txt}] | "
        f"DedupThreshold=1.5 A | Kabsch 3D Alignment Ready"
    )

    return {
        "name": disp_name,
        "smiles": canonical,
        "svg": svg,
        "molblock": molblock_out,
        "source": source,
        "features": features,
        "feature_counts": counts,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
    }


def _kabsch_align(p_pts: np.ndarray, q_pts: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """Solve R, t minimizing RMSD of p_pts -> q_pts with proper rotation (det(R) = +1)."""
    p_mean = p_pts.mean(axis=0)
    q_mean = q_pts.mean(axis=0)
    pc = p_pts - p_mean
    qc = q_pts - q_mean
    h = pc.T @ qc
    u, _, vt = np.linalg.svd(h)
    r_mat = vt.T @ u.T
    if np.linalg.det(r_mat) < 0.0:
        vt_fixed = vt.copy()
        vt_fixed[-1, :] *= -1.0
        r_mat = vt_fixed.T @ u.T
    p_aligned = pc @ r_mat.T + q_mean
    diff = p_aligned - q_pts
    rmsd = float(np.sqrt(np.mean(np.sum(diff * diff, axis=1))))
    return r_mat, p_mean, q_mean, rmsd


def _match_and_align_conformer(
    query_feats: List[Dict[str, Any]],
    cand_feats: List[Dict[str, Any]],
    tolerance_a: float,
) -> Optional[Tuple[List[int], float, np.ndarray, np.ndarray, np.ndarray]]:
    """Find max-cardinality distance-compatible correspondence + exact Kabsch 3D superposition."""
    nq = len(query_feats)
    nc = len(cand_feats)
    if nq < 2 or nc < 2:
        return None

    q_pts = np.array([[f["x"], f["y"], f["z"]] for f in query_feats], dtype=np.float64)
    c_pts = np.array([[f["x"], f["y"], f["z"]] for f in cand_feats], dtype=np.float64)
    q_dmat = np.linalg.norm(q_pts[:, None, :] - q_pts[None, :, :], axis=-1)
    c_dmat = np.linalg.norm(c_pts[:, None, :] - c_pts[None, :, :], axis=-1)

    cand_by_fam: Dict[str, List[int]] = {}
    for ci, cf in enumerate(cand_feats):
        cand_by_fam.setdefault(cf["family"], []).append(ci)

    # Order query features with fewest candidate options first (MRV heuristic)
    q_order = sorted(range(nq), key=lambda qi: len(cand_by_fam.get(query_feats[qi]["family"], [])))
    best_assign: Dict[int, int] = {}
    best_dist_err = 1e9
    tol_pair = max(0.8, tolerance_a * 1.45)

    steps = {"n": 0}

    def _dfs(pos: int, cur: Dict[int, int], used_c: set[int], err_sum: float) -> None:
        nonlocal best_assign, best_dist_err
        steps["n"] += 1
        if steps["n"] > 120:
            return
        if len(cur) + (nq - pos) < len(best_assign):
            return
        if len(cur) > len(best_assign) or (len(cur) == len(best_assign) and err_sum < best_dist_err):
            if len(cur) >= 2:
                best_assign = dict(cur)
                best_dist_err = err_sum
        if pos >= nq:
            return

        qi = q_order[pos]
        qf = query_feats[qi]
        options = cand_by_fam.get(qf["family"], [])
        scored_opts: List[Tuple[float, int]] = []
        for ci in options:
            if ci in used_c:
                continue
            ok = True
            pair_err = 0.0
            for prev_q, prev_c in cur.items():
                de = abs(float(q_dmat[qi, prev_q]) - float(c_dmat[ci, prev_c]))
                if de > tol_pair:
                    ok = False
                    break
                pair_err += de
            if ok:
                scored_opts.append((pair_err, ci))

        scored_opts.sort(key=lambda x: x[0])
        for pe, ci in scored_opts[:4]:
            cur[qi] = ci
            used_c.add(ci)
            _dfs(pos + 1, cur, used_c, err_sum + pe)
            used_c.remove(ci)
            del cur[qi]
            if len(best_assign) == nq and best_dist_err <= 0.4 * nq:
                return

        # Branch skipping this optional query feature if more features remain
        if len(cur) + (nq - pos - 1) >= max(2, len(best_assign)):
            _dfs(pos + 1, cur, used_c, err_sum)

    _dfs(0, {}, set(), 0.0)
    if len(best_assign) < 2:
        return None

    matched_q_indices = sorted(best_assign.keys())
    matched_c_indices = [best_assign[qi] for qi in matched_q_indices]
    p_sel = c_pts[matched_c_indices]
    q_sel = q_pts[matched_q_indices]
    r_mat, p_mean, q_mean, rmsd = _kabsch_align(p_sel, q_sel)
    return matched_q_indices, rmsd, r_mat, p_mean, q_mean


def screen_pharmacophore(
    conn: sqlite3.Connection,
    query_smiles: str,
    features: List[Dict[str, Any]],
    pool_source: str = "curated",
    custom_items: Optional[List[Dict[str, Any]]] = None,
    tolerance_a: float = 1.8,
    max_hits: int = 25,
    project_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Screen a molecular pool in 3D against enabled pharmacophore features & return Kabsch-aligned hits."""
    t0 = time.perf_counter()
    enabled_feats = [f for f in (features or []) if bool(f.get("enabled", True))]
    if len(enabled_feats) < 2:
        raise ValueError("Enable at least 2 pharmacophore features before screening.")

    q_mol, canonical_query, _, _ = standardize_smiles(query_smiles)
    q_fp = morgan_fp_bytes(q_mol)

    pool_mode = (pool_source or "curated").strip().lower()
    raw_pool: List[Dict[str, str]] = []
    seen_canon: set[str] = set()

    def _add_candidate(smi: str, nm: str) -> None:
        s = (smi or "").strip()
        if not s:
            return
        try:
            _, canon, _, _ = standardize_smiles(s)
        except Exception:
            return
        if canon in seen_canon:
            return
        seen_canon.add(canon)
        raw_pool.append({"name": (nm or "").strip() or canon[:24], "smiles": canon})

    if pool_mode == "custom" and custom_items:
        for item in custom_items[:45]:
            _add_candidate(str(item.get("smiles") or ""), str(item.get("name") or ""))
    elif pool_mode == "library":
        if project_id is not None:
            rows = conn.execute(
                "SELECT name, canonical_smiles FROM mollab_compounds WHERE project_id = ? ORDER BY updated_at DESC LIMIT 45",
                (int(project_id),),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT name, canonical_smiles FROM mollab_compounds ORDER BY updated_at DESC LIMIT 45"
            ).fetchall()
        for r in rows:
            _add_candidate(str(r["canonical_smiles"]), str(r["name"]))
    elif pool_mode == "agro_moa":
        rows = conn.execute(
            "SELECT common_name, canonical_smiles FROM mollab_agro_moa WHERE canonical_smiles != '' LIMIT 45"
        ).fetchall()
        for r in rows:
            _add_candidate(str(r["canonical_smiles"]), str(r["common_name"] or r["canonical_smiles"][:20]))

    if not raw_pool:
        for item in CURATED_PHARMACOPHORE_POOL:
            _add_candidate(item["smiles"], item["name"])

    raw_pool = raw_pool[:45]
    total_q = len(enabled_feats)
    tol = max(0.6, min(4.0, float(tolerance_a)))

    hits: List[Dict[str, Any]] = []
    for cand in raw_pool:
        try:
            c_mol2d, c_canon, _, _ = standardize_smiles(cand["smiles"])
            c_mol3d, c_canon, energies = embed_conformer_ensemble(c_canon, num_confs=3)
            cids = [e[0] for e in energies[:3]] if energies else [c.GetId() for c in c_mol3d.GetConformers()][:3]
            if not cids:
                continue

            c_heavy = Chem.RemoveHs(c_mol3d)
            best_res: Optional[Tuple[int, List[int], float, np.ndarray, np.ndarray, np.ndarray]] = None
            for cid in cids:
                c_feats = _extract_features_from_mol(c_heavy, conf_id=cid)
                res = _match_and_align_conformer(enabled_feats, c_feats, tolerance_a=tol)
                if res is None:
                    continue
                mq_idx, rmsd, r_mat, p_mean, q_mean = res
                if best_res is None:
                    best_res = (cid, mq_idx, rmsd, r_mat, p_mean, q_mean)
                else:
                    _, cur_mq, cur_rmsd, *_ = best_res
                    if len(mq_idx) > len(cur_mq) or (len(mq_idx) == len(cur_mq) and rmsd < cur_rmsd):
                        best_res = (cid, mq_idx, rmsd, r_mat, p_mean, q_mean)

            if best_res is None:
                continue

            best_cid, mq_idx, rmsd, r_mat, p_mean, q_mean = best_res
            matched_count = len(mq_idx)
            match_pct = round(100.0 * matched_count / total_q, 1)
            if rmsd > tol * 1.45 and matched_count < total_q:
                continue

            # Superimpose candidate conformer onto query pharmacophore frame
            conf = c_heavy.GetConformer(best_cid)
            aligned_mol = Chem.Mol(c_heavy)
            aligned_mol.RemoveAllConformers()
            new_conf = Chem.Conformer(conf)
            atom_pts = np.array(
                [
                    [conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y, conf.GetAtomPosition(i).z]
                    for i in range(c_heavy.GetNumAtoms())
                ],
                dtype=np.float64,
            )
            aligned_pts = (atom_pts - p_mean) @ r_mat.T + q_mean
            for i in range(aligned_mol.GetNumAtoms()):
                pt = aligned_pts[i]
                new_conf.SetAtomPosition(i, Point3D(float(pt[0]), float(pt[1]), float(pt[2])))
            aligned_mol.AddConformer(new_conf, assignId=True)
            aligned_molblock = Chem.MolToMolBlock(aligned_mol)

            rmsd_clean = round(rmsd, 2)
            rmsd_bonus = max(0.0, 1.0 - (rmsd / max(tol * 1.35, 0.5)))
            score = round(max(1.0, min(100.0, (matched_count / total_q) * 76.0 + rmsd_bonus * 24.0)), 1)

            c_fp = morgan_fp_bytes(c_mol2d)
            tan2d = round(float(tanimoto_from_bytes(q_fp, c_fp)), 3)
            hop_idx = round((score / 100.0) * (1.0 - tan2d), 3)
            is_hop = bool(
                c_canon != canonical_query
                and match_pct >= 50.0
                and tan2d <= 0.45
                and rmsd_clean <= tol * 1.2
            )

            hits.append(
                {
                    "name": cand["name"],
                    "smiles": c_canon,
                    "svg": render_svg(c_mol2d, width=210, height=120),
                    "aligned_molblock": aligned_molblock,
                    "matched_count": matched_count,
                    "total_features": total_q,
                    "match_pct": match_pct,
                    "rmsd_angstrom": rmsd_clean,
                    "pharmacophore_score": score,
                    "tanimoto_2d": tan2d,
                    "scaffold_hop_index": hop_idx,
                    "is_scaffold_hop": is_hop,
                    "matched_families": [enabled_feats[i]["family"] for i in mq_idx],
                    "mw": round(float(Descriptors.MolWt(c_mol2d)), 1),
                    "clogp": round(float(Crippen.MolLogP(c_mol2d)), 2),
                    "tpsa": round(float(rdMolDescriptors.CalcTPSA(c_mol2d)), 1),
                }
            )
        except Exception:
            continue

    hits.sort(
        key=lambda h: (h["pharmacophore_score"], -h["rmsd_angstrom"], h["scaffold_hop_index"]),
        reverse=True,
    )
    trimmed = hits[: max(1, min(50, int(max_hits)))]
    hop_count = sum(1 for h in trimmed if h["is_scaffold_hop"])
    non_self = [h for h in trimmed if h["smiles"] != canonical_query]

    if non_self:
        top_other = non_self[0]
        plain_summary = (
            f"Screened {len(raw_pool)} candidates in 3D against {total_q} pharmacophore features: "
            f"found {len(trimmed)} alignments including {hop_count} true scaffold hops (different 2D structure, same 3D key-teeth). "
            f"Top analog {top_other['name']} matches {top_other['matched_count']}/{total_q} features at {top_other['rmsd_angstrom']} Å RMSD "
            f"(2D Tanimoto {top_other['tanimoto_2d']})."
        )
    else:
        plain_summary = (
            f"Screened {len(raw_pool)} candidates against {total_q} pharmacophore features (tolerance ±{tol} Å); "
            f"try increasing tolerance slightly or disabling an optional hydrophobic feature to widen scaffold hops."
        )
    chemist_summary = (
        f"ETKDGv3 Multi-Conf + Kabsch SVD 3D Alignment | Pool={pool_mode} (N={len(raw_pool)}) | "
        f"QueryFeats={total_q} | Tol={tol} A | Hits={len(trimmed)} | ScaffoldHops(Tan<=0.45)={hop_count}"
    )

    return {
        "query_smiles": canonical_query,
        "pool_source": pool_mode,
        "evaluated_count": len(raw_pool),
        "scaffold_hop_count": hop_count,
        "hits": trimmed,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
    }
