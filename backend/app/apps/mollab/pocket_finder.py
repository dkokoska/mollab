from collections import deque
import copy
from functools import lru_cache
import math
import time
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
from scipy.spatial import Voronoi, cKDTree

from . import docking
from .docking_plif import _match_resistance_residues
from .docking_targets import _HYDROPHOBIC_RES, _NON_LIGAND_HET, _TARGET_BY_ID


_POCKET_PALETTE = ["#10b981", "#38bdf8", "#f59e0b", "#a855f7", "#f43f5e", "#14b8a6"]
_APOLAR_ELEMENTS = {"C", "S", "CL", "BR", "F", "I"}


def _determine_element(atom_name: str, elem_col: str) -> str:
    e = elem_col.strip().upper()
    if e:
        return e
    stripped = atom_name.strip().upper().lstrip("0123456789")
    for cand in ("CL", "BR", "FE", "ZN", "MG", "MN", "CU"):
        if stripped.startswith(cand):
            return cand
    return stripped[:1] if stripped else "C"


def _parse_protein_for_pockets(
    pdb_text: str,
    target_meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    atom_lines_by_chain: Dict[str, List[str]] = {}
    atom_records_by_chain: Dict[str, List[Dict[str, Any]]] = {}
    het_groups: Dict[Tuple[str, str, str], List[Tuple[float, float, float]]] = {}
    het_lines_by_group: Dict[Tuple[str, str, str], List[str]] = {}
    metals: List[Dict[str, Any]] = []

    for line in pdb_text.splitlines():
        rec = line[:6].strip()
        if rec == "ATOM" and len(line) >= 54:
            chain = (line[21] if len(line) > 21 else "A").strip() or "A"
            atom_name = line[12:16].strip()
            elem = _determine_element(atom_name, line[76:78] if len(line) >= 78 else "")
            if elem == "H":
                continue
            try:
                x = float(line[30:38])
                y = float(line[38:46])
                z = float(line[46:54])
            except ValueError:
                continue
            resname = line[17:20].strip().upper()
            resseq = line[22:26].strip()
            is_apolar = (elem in _APOLAR_ELEMENTS) and (
                resname in _HYDROPHOBIC_RES or atom_name not in ("CA", "C", "N", "O")
            )
            atom_lines_by_chain.setdefault(chain, []).append(line)
            atom_records_by_chain.setdefault(chain, []).append(
                {
                    "coord": (x, y, z),
                    "residue": f"{resname}{resseq}",
                    "element": elem,
                    "apolar": is_apolar,
                }
            )
        elif rec == "HETATM" and len(line) >= 54:
            resname = line[17:20].strip().upper()
            atom_name = line[12:16].strip()
            elem = _determine_element(atom_name, line[76:78] if len(line) >= 78 else "")
            chain = (line[21] if len(line) > 21 else "A").strip() or "A"
            resseq = line[22:26].strip()
            try:
                x = float(line[30:38])
                y = float(line[38:46])
                z = float(line[46:54])
            except ValueError:
                continue
            if elem in ("FE", "MG", "MN", "ZN", "CU") or resname in ("FE", "FE2", "MG", "MN", "ZN", "CU"):
                m_elem = elem if elem in ("FE", "MG", "MN", "ZN", "CU") else resname.rstrip("2+")
                metals.append({"coord": (x, y, z), "element": m_elem, "residue": f"{resname}{resseq}", "chain": chain})
            if resname in _NON_LIGAND_HET:
                continue
            grp = (resname, chain, resseq)
            het_groups.setdefault(grp, []).append((x, y, z))
            het_lines_by_group.setdefault(grp, []).append(line)

    if not atom_records_by_chain:
        raise ValueError("PDB structure contains no heavy protein ATOM coordinates.")

    chosen_chain = max(atom_records_by_chain.keys(), key=lambda c: len(atom_records_by_chain[c]))
    lig_res_pref = (target_meta.get("ligand_resname") or "").strip().upper() if target_meta else ""

    native_center: Optional[Tuple[float, float, float]] = None
    native_ligand_pdb: Optional[str] = None
    if lig_res_pref:
        matches = [(k, pts) for k, pts in het_groups.items() if k[0] == lig_res_pref]
        if matches:
            best_k, pts = max(matches, key=lambda kv: len(kv[1]))
            if best_k[1] in atom_records_by_chain:
                chosen_chain = best_k[1]
            n = float(len(pts))
            native_center = (
                sum(p[0] for p in pts) / n,
                sum(p[1] for p in pts) / n,
                sum(p[2] for p in pts) / n,
            )
            if best_k[0] != "HEM":
                native_ligand_pdb = "\n".join(het_lines_by_group[best_k]) + "\nEND\n"

    if native_center is None and het_groups:
        chain_hets = [(k, pts) for k, pts in het_groups.items() if k[1] == chosen_chain and k[0] != "HEM"]
        pool_hets = chain_hets if chain_hets else [(k, pts) for k, pts in het_groups.items() if k[0] != "HEM"]
        if pool_hets:
            best_k, pts = max(pool_hets, key=lambda kv: len(kv[1]))
            if len(pts) >= 7:
                n = float(len(pts))
                native_center = (
                    sum(p[0] for p in pts) / n,
                    sum(p[1] for p in pts) / n,
                    sum(p[2] for p in pts) / n,
                )
                native_ligand_pdb = "\n".join(het_lines_by_group[best_k]) + "\nEND\n"

    records = atom_records_by_chain[chosen_chain]
    receptor_pdb = "\n".join(atom_lines_by_chain[chosen_chain][:6500]) + "\nEND\n"
    chain_metals = [m for m in metals if m.get("chain") == chosen_chain] or metals

    return {
        "records": records,
        "receptor_pdb": receptor_pdb,
        "native_ligand_pdb": native_ligand_pdb,
        "native_center": native_center,
        "metals": chain_metals,
        "chain": chosen_chain,
    }


def _extract_alpha_spheres(
    coords: np.ndarray,
    apolar_flags: np.ndarray,
    tree: cKDTree,
    r_min: float = 3.0,
    r_max: float = 5.4,
) -> List[Dict[str, Any]]:
    """Use 3D Voronoi vertices (or cubic grid fallback) to locate buried receptor cavity alpha-spheres."""
    n_atoms = len(coords)
    if n_atoms < 6:
        raise ValueError("At least 6 receptor heavy atoms are required for pocket detection.")

    is_full_protein = n_atoms >= 100
    eff_r_max = r_max if is_full_protein else 6.2
    min_neighbors = 14 if is_full_protein else min(8, max(4, n_atoms // 4))
    max_dir_imbalance = 0.60 if is_full_protein else 0.96

    b_min = coords.min(axis=0) - 2.0
    b_max = coords.max(axis=0) + 2.0

    candidates: Optional[np.ndarray] = None
    try:
        vor = Voronoi(coords)
        verts = vor.vertices
        if len(verts) > 0:
            in_bounds = np.all((verts >= b_min) & (verts <= b_max), axis=1)
            candidates = verts[in_bounds]
    except Exception:
        candidates = None

    # Fallback grid probe if Voronoi produced no bounded vertices (e.g. near-planar test structure)
    if candidates is None or len(candidates) == 0:
        span = np.maximum(b_max - b_min, 4.0)
        steps = np.clip((span / 1.5).astype(int), 4, 24)
        gx = np.linspace(b_min[0], b_max[0], int(steps[0]))
        gy = np.linspace(b_min[1], b_max[1], int(steps[1]))
        gz = np.linspace(b_min[2], b_max[2], int(steps[2]))
        grid = np.stack(np.meshgrid(gx, gy, gz, indexing="ij"), axis=-1).reshape(-1, 3)
        candidates = grid

    if len(candidates) > 25000:
        # Subsample deterministically to keep detection sub-second even on very large PDBs
        step = max(1, len(candidates) // 25000)
        candidates = candidates[::step]

    dists, nn_idx = tree.query(candidates, k=1)
    radius_mask = (dists >= r_min) & (dists <= eff_r_max)
    cand_pts = candidates[radius_mask]
    cand_radii = dists[radius_mask]
    cand_nn = nn_idx[radius_mask]

    if len(cand_pts) == 0:
        return []

    spheres: List[Dict[str, Any]] = []
    # Check burial enclosure: require atoms surrounding the sphere center from multiple directions
    nbr_lists = tree.query_ball_point(cand_pts, r=cand_radii + 5.0)
    for idx, nbrs in enumerate(nbr_lists):
        if len(nbrs) < min_neighbors:
            continue
        r = float(cand_radii[idx])
        pt = cand_pts[idx]
        if is_full_protein:
            vecs = coords[nbrs] - pt[None, :]
            norms = np.linalg.norm(vecs, axis=1, keepdims=True)
            unit_vecs = vecs / np.maximum(norms, 1e-6)
            dir_imbalance = float(np.linalg.norm(unit_vecs.mean(axis=0)))
            if dir_imbalance > max_dir_imbalance:
                continue
        nbr_apolar = float(np.mean(apolar_flags[nbrs])) if len(nbrs) > 0 else 0.0
        atom_apolar = bool(apolar_flags[int(cand_nn[idx])])
        is_apolar = atom_apolar or nbr_apolar >= 0.55
        spheres.append(
            {
                "x": round(float(pt[0]), 3),
                "y": round(float(pt[1]), 3),
                "z": round(float(pt[2]), 3),
                "r": round(r, 3),
                "apolar": bool(is_apolar),
                "enclosure": min(1.0, len(nbrs) / 28.0),
            }
        )
    return spheres


def _cluster_spheres(spheres: List[Dict[str, Any]], link_dist: float = 3.6) -> List[List[int]]:
    if not spheres:
        return []
    pts = np.array([[s["x"], s["y"], s["z"]] for s in spheres], dtype=np.float64)
    stree = cKDTree(pts)
    pairs = stree.query_pairs(r=link_dist)
    adj: List[List[int]] = [[] for _ in range(len(spheres))]
    for a, b in pairs:
        adj[a].append(b)
        adj[b].append(a)

    visited: Set[int] = set()
    clusters: List[List[int]] = []
    for start in range(len(spheres)):
        if start in visited:
            continue
        comp: List[int] = []
        q = deque([start])
        visited.add(start)
        while q:
            cur = q.popleft()
            comp.append(cur)
            for nb in adj[cur]:
                if nb not in visited:
                    visited.add(nb)
                    q.append(nb)
        clusters.append(comp)
    clusters.sort(key=len, reverse=True)
    return clusters


def _estimate_cluster_volume(cluster_spheres: List[Dict[str, Any]]) -> float:
    """Estimate solvent-accessible cavity volume (A^3) via 1.0 A voxel union."""
    pts = np.array([[s["x"], s["y"], s["z"]] for s in cluster_spheres], dtype=np.float64)
    radii = np.array([max(1.2, s["r"] * 0.65) for s in cluster_spheres], dtype=np.float64)
    b_min = np.floor((pts - radii[:, None]).min(axis=0))
    b_max = np.ceil((pts + radii[:, None]).max(axis=0))
    span = b_max - b_min
    step = 1.0 if float(np.prod(span + 1.0)) <= 24000 else 1.5
    gx = np.arange(b_min[0], b_max[0] + 0.01, step)
    gy = np.arange(b_min[1], b_max[1] + 0.01, step)
    gz = np.arange(b_min[2], b_max[2] + 0.01, step)
    grid = np.stack(np.meshgrid(gx, gy, gz, indexing="ij"), axis=-1).reshape(-1, 3)
    if len(grid) == 0:
        return round(float(len(cluster_spheres) * 28.0), 1)
    # Distance squared matrix between voxel points and sphere centers
    diff = grid[:, None, :] - pts[None, :, :]
    d2 = np.sum(diff * diff, axis=-1)
    inside = np.any(d2 <= (radii[None, :] ** 2), axis=1)
    voxel_vol = step ** 3
    return round(float(np.sum(inside) * voxel_vol), 1)


@lru_cache(maxsize=16)
def _detect_protein_pockets_impl(
    clean_pdb_id: str,
    raw_pdb: str,
    max_pockets: int = 6,
    min_spheres: int = 8,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    target_meta = _TARGET_BY_ID.get(clean_pdb_id) if clean_pdb_id and clean_pdb_id != "CUSTOM" else None
    parsed = _parse_protein_for_pockets(raw_pdb, target_meta=target_meta)
    records = parsed["records"]
    coords = np.array([r["coord"] for r in records], dtype=np.float64)
    apolar_flags = np.array([bool(r["apolar"]) for r in records], dtype=bool)
    tree = cKDTree(coords)

    spheres = _extract_alpha_spheres(coords, apolar_flags, tree)
    link_dist = 2.6 if len(coords) >= 100 else 3.6
    clusters = _cluster_spheres(spheres, link_dist=link_dist)

    eff_min = max(3, int(min_spheres))
    valid_clusters = [c for c in clusters if len(c) >= eff_min]
    if not valid_clusters:
        # Relax threshold on compact or minimal structures
        for fallback_min in (5, 3, 2, 1):
            valid_clusters = [c for c in clusters if len(c) >= fallback_min]
            if valid_clusters:
                break

    metals = parsed["metals"]
    native_center = parsed["native_center"]
    resistance_sites = target_meta.get("resistance_sites") if target_meta else []

    scored_pockets: List[Dict[str, Any]] = []
    for comp_indices in valid_clusters[: max(max_pockets * 2, 12)]:
        cl_spheres = [spheres[idx] for idx in comp_indices]
        pts = np.array([[s["x"], s["y"], s["z"]] for s in cl_spheres], dtype=np.float64)
        c_xyz = pts.mean(axis=0)
        cx, cy, cz = float(c_xyz[0]), float(c_xyz[1]), float(c_xyz[2])

        # Spread radius around center
        dist_from_c = np.linalg.norm(pts - c_xyz[None, :], axis=1)
        radius_a = float(np.max(dist_from_c) + np.mean([s["r"] for s in cl_spheres]))
        volume_a3 = _estimate_cluster_volume(cl_spheres)
        hydrophobicity_pct = round(
            100.0 * sum(1 for s in cl_spheres if s["apolar"]) / max(1, len(cl_spheres)), 1
        )
        enclosure = round(float(np.mean([s["enclosure"] for s in cl_spheres])), 2)

        # Druggability heuristic combining volume sweet-spot, apolar balance (35-75%), and enclosure
        vol_norm = min(1.0, volume_a3 / 650.0) * (1.0 if volume_a3 <= 2400.0 else max(0.72, 2400.0 / volume_a3))
        hyd_norm = 1.0 - min(1.0, abs((hydrophobicity_pct / 100.0) - 0.55) / 0.55) * 0.45
        size_norm = min(1.0, len(cl_spheres) / 36.0)
        raw_drug = 100.0 * (0.40 * vol_norm + 0.30 * hyd_norm + 0.20 * enclosure + 0.10 * size_norm)

        # Lining residues near pocket spheres (collect all residues for accurate TSR check, cap display at 16)
        all_lining_res: List[str] = []
        seen_res: Set[str] = set()
        pocket_atom_idxs = tree.query_ball_point(pts, r=4.5)
        for sub_idxs in pocket_atom_idxs:
            for ai in sub_idxs:
                rlabel = records[int(ai)]["residue"]
                if rlabel not in seen_res:
                    seen_res.add(rlabel)
                    all_lining_res.append(rlabel)
        lining_res_list = all_lining_res[:16]

        overlaps_native = False
        if native_center is not None:
            nat_arr = np.array(native_center, dtype=np.float64)
            ndist = float(np.linalg.norm(c_xyz - nat_arr))
            min_s_dist = float(np.min(np.linalg.norm(pts - nat_arr[None, :], axis=1)))
            overlaps_native = ndist <= max(6.5, radius_a * 0.65) or min_s_dist <= 4.5

        metal_near: Optional[str] = None
        for m in metals:
            m_arr = np.array(m["coord"], dtype=np.float64)
            mdist_c = float(np.linalg.norm(c_xyz - m_arr))
            mdist_s = float(np.min(np.linalg.norm(pts - m_arr[None, :], axis=1)))
            if mdist_c <= max(6.5, radius_a * 0.7) or mdist_s <= 5.5:
                metal_near = m["element"]
                break

        if overlaps_native:
            site_class = "Active Site (Native Ligand)"
        elif metal_near:
            site_class = "Catalytic Metal Site"
        else:
            site_class = "Allosteric / Cryptic Candidate"

        tsr_hits = _match_resistance_residues(
            [{"residue": res} for res in all_lining_res],
            resistance_sites,
        )
        avoids_tsr = len(tsr_hits) == 0

        if overlaps_native or metal_near:
            raw_drug = max(raw_drug, 86.0) + (6.0 if overlaps_native else 3.0)
        druggability_score = round(max(12.0, min(98.0, raw_drug)), 1)
        tier = "High" if druggability_score >= 70.0 else ("Moderate" if druggability_score >= 45.0 else "Low")

        # Deterministic down-sampling of spheres for smooth WebGL rendering (<= 28 per pocket)
        step = max(1, len(cl_spheres) // 28)
        vis_spheres = [
            {
                "x": s["x"],
                "y": s["y"],
                "z": s["z"],
                "r": s["r"],
                "apolar": s["apolar"],
            }
            for s in cl_spheres[::step][:28]
        ]

        scored_pockets.append(
            {
                "center": [round(cx, 3), round(cy, 3), round(cz, 3)],
                "radius_a": round(radius_a, 2),
                "volume_a3": volume_a3,
                "alpha_sphere_count": len(cl_spheres),
                "hydrophobicity_pct": hydrophobicity_pct,
                "enclosure_score": enclosure,
                "druggability_score": druggability_score,
                "druggability_tier": tier,
                "site_classification": site_class,
                "overlaps_native_ligand": overlaps_native,
                "metal_present": metal_near,
                "lining_residues": lining_res_list,
                "tsr_hotspots": tsr_hits,
                "avoids_known_tsr": avoids_tsr,
                "spheres": vis_spheres,
            }
        )

    scored_pockets.sort(
        key=lambda p: (
            1 if p["overlaps_native_ligand"] else 0,
            1 if p["metal_present"] else 0,
            p["druggability_score"],
            p["volume_a3"],
        ),
        reverse=True,
    )

    top_pockets: List[Dict[str, Any]] = []
    for rank_idx, pk in enumerate(scored_pockets[: max(1, min(10, int(max_pockets)))], start=1):
        pk["rank"] = rank_idx
        pk["pocket_id"] = f"P{rank_idx}"
        pk["color"] = _POCKET_PALETTE[(rank_idx - 1) % len(_POCKET_PALETTE)]
        top_pockets.append(pk)

    target_name = target_meta["name"] if target_meta else f"Protein {clean_pdb_id}"
    n_pockets = len(top_pockets)
    allosteric_count = sum(1 for p in top_pockets if "Allosteric" in p["site_classification"])
    if top_pockets:
        p1 = top_pockets[0]
        plain_summary = (
            f"Found {n_pockets} druggable binding cavities on {target_name} ({allosteric_count} potential allosteric/non-active sites). "
            f"Top cavity {p1['pocket_id']} ({p1['site_classification']}) scores {p1['druggability_score']}/100 ({p1['volume_a3']} Å³ volume) "
            f"with {p1['hydrophobicity_pct']}% hydrophobic lining"
            + (" and avoids known Target-Site Resistance mutations." if p1["avoids_known_tsr"] else f" near TSR hotspot(s): {', '.join(p1['tsr_hotspots'])}.")
        )
        chemist_summary = (
            f"Voronoi alpha-spheres (link {link_dist:.1f} Å) | Chain={parsed['chain']} | Top={p1['pocket_id']} "
            f"DrugScore={p1['druggability_score']}/100 | Vol={p1['volume_a3']} A^3 | Apolar={p1['hydrophobicity_pct']}% | "
            f"Encl={p1['enclosure_score']} | Spheres={p1['alpha_sphere_count']} | Metal={p1['metal_present'] or 'None'}"
        )
    else:
        plain_summary = f"No enclosed binding cavities met the minimum sphere count on {target_name}."
        chemist_summary = f"Voronoi Pocket Finder | Chain={parsed['chain']} | Cavities=0 (lower min_spheres if minimal test structure)."

    return {
        "pdb_id": clean_pdb_id,
        "target_name": target_name,
        "receptor_pdb": parsed["receptor_pdb"],
        "native_ligand_pdb": parsed["native_ligand_pdb"],
        "pockets": top_pockets,
        "plain_summary": plain_summary,
        "chemist_summary": chemist_summary,
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 1),
    }


def detect_protein_pockets(
    pdb_id: Optional[str] = None,
    pdb_text: Optional[str] = None,
    max_pockets: int = 6,
    min_spheres: int = 8,
) -> Dict[str, Any]:
    """Discover and score binding pockets (active, metal, or allosteric candidates) on any PDB structure."""
    clean_pdb_id = (pdb_id or "").strip().upper()
    raw_pdb = (pdb_text or "").strip()

    if not raw_pdb:
        if not clean_pdb_id:
            raise ValueError("Provide a 4-character PDB ID or paste custom PDB coordinates.")
        raw_pdb = docking.fetch_pdb_text(clean_pdb_id)
    elif not clean_pdb_id:
        clean_pdb_id = "CUSTOM"

    res = _detect_protein_pockets_impl(
        clean_pdb_id,
        raw_pdb,
        int(max_pockets),
        int(min_spheres),
    )
    return copy.deepcopy(res)
