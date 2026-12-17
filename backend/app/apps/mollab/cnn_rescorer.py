"""Gnina-style 3D Convolutional Neural Network (Conv3d) pose rescorer on GPU/CPU with NumPy fallback."""

from __future__ import annotations

import math
import threading
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from scipy import ndimage

_GRID_DIM = 20
_VOXEL_RES = 1.0
_HALF_SPAN = (_GRID_DIM - 1) * 0.5 * _VOXEL_RES
_KERNEL_SIZE = 9
_KERNEL_PAD = _KERNEL_SIZE // 2

_AROMATIC_RES = {"PHE", "TYR", "TRP", "HIS"}
_RES_BACKBONE = {"N", "CA", "C", "O", "OXT", "CB"}

# Precomputed local offset grids for vectorized Gaussian atomic density splatting
_OFF_2 = np.array(
    [[dx, dy, dz] for dx in range(-2, 3) for dy in range(-2, 3) for dz in range(-2, 3)],
    dtype=np.int32,
)

_MODEL_LOCK = threading.Lock()
_CACHED_MODELS: Dict[str, Any] = {}


def _build_radial_shell_kernels_np() -> np.ndarray:
    """Build 4 isotropic 3D radial interaction kernels [4, K, K, K] for depthwise Conv3d."""
    c = float(_KERNEL_PAD)
    axis = np.arange(_KERNEL_SIZE, dtype=np.float32) - c
    gx, gy, gz = np.meshgrid(axis, axis, axis, indexing="ij")
    dist = np.sqrt(gx * gx + gy * gy + gz * gz) * _VOXEL_RES

    # Shell 0: tight steric overlap core (< 1.5 A between Gaussians)
    k_clash = np.exp(-0.5 * (dist / 0.45) ** 2)
    k_clash[dist > 1.5] = 0.0
    k_clash /= 1.8

    # Shell 1: polar H-bond / salt-bridge / metal coordination shell (~2.0 - 3.5 A)
    k_polar = np.exp(-0.5 * ((dist - 2.75) / 0.60) ** 2)
    k_polar[dist < 1.5] = 0.0
    k_polar /= 8.0

    # Shell 2: van der Waals / pi-stacking / halogen / hydrophobic shell (~3.0 - 4.7 A)
    k_vdw = np.exp(-0.5 * ((dist - 3.85) / 0.78) ** 2)
    k_vdw[dist < 2.2] = 0.0
    k_vdw /= 12.0

    # Shell 3: pocket enclosure / burial shell (~3.5 - 6.5 A)
    k_burial = np.exp(-0.5 * ((dist - 4.65) / 1.15) ** 2)
    k_burial[dist < 2.0] = 0.0
    k_burial /= 18.0

    kernels = np.stack([k_clash, k_polar, k_vdw, k_burial], axis=0).astype(np.float32)
    return kernels


def _build_smooth_kernel_np() -> np.ndarray:
    """3x3x3 isotropic smoothing kernel mimicking learned 3D CNN spatial pooling."""
    axis = np.arange(3, dtype=np.float32) - 1.0
    gx, gy, gz = np.meshgrid(axis, axis, axis, indexing="ij")
    r2 = gx * gx + gy * gy + gz * gz
    k = np.exp(-0.5 * r2 / 0.85)
    k /= float(k.sum())
    return k.astype(np.float32)


def _voxelize_points(
    coords: np.ndarray,
    channels_mask: np.ndarray,
    vdw_radii: np.ndarray,
    center: np.ndarray,
) -> np.ndarray:
    """Vectorized splat of N atoms onto [8, 20, 20, 20] smooth Gaussian 3D grid."""
    grid = np.zeros((8, _GRID_DIM, _GRID_DIM, _GRID_DIM), dtype=np.float32)
    if coords.shape[0] == 0:
        return grid

    rel = (coords.astype(np.float32) - center.astype(np.float32)[None, :]) / _VOXEL_RES + (_GRID_DIM - 1) * 0.5
    in_bounds = np.all((rel >= -1.5) & (rel <= (_GRID_DIM - 1) + 1.5), axis=1)
    if not np.any(in_bounds):
        return grid

    rel = rel[in_bounds]
    ch = channels_mask[in_bounds]
    vdw = np.clip(vdw_radii[in_bounds], 1.2, 2.3).astype(np.float32)

    base = np.rint(rel).astype(np.int32)  # [M, 3]
    # [M, 125, 3] integer voxel indices
    vox = base[:, None, :] + _OFF_2[None, :, :]
    valid = np.all((vox >= 0) & (vox < _GRID_DIM), axis=-1)

    # Distance from continuous atom center in Angstroms
    diff = (vox.astype(np.float32) - rel[:, None, :]) * _VOXEL_RES
    r2 = np.sum(diff * diff, axis=-1)
    dens = np.exp(-2.0 * r2 / (vdw[:, None] ** 2)).astype(np.float32)
    dens = np.where(valid & (dens > 0.02), dens, 0.0)

    m_idx, o_idx = np.nonzero(dens > 0.0)
    if m_idx.size == 0:
        return grid

    vals = dens[m_idx, o_idx][:, None] * ch[m_idx, :]  # [K, 8]
    vx = vox[m_idx, o_idx, 0]
    vy = vox[m_idx, o_idx, 1]
    vz = vox[m_idx, o_idx, 2]

    for c_i in range(8):
        w = vals[:, c_i]
        nz = w > 0.0
        if np.any(nz):
            np.add.at(grid[c_i], (vx[nz], vy[nz], vz[nz]), w[nz])

    return np.clip(grid, 0.0, 2.5)


def _encode_receptor(
    pocket_atoms: Sequence[Dict[str, Any]],
    metal_atoms: Optional[Sequence[Dict[str, Any]]],
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    coords_list: List[Tuple[float, float, float]] = []
    masks_list: List[List[float]] = []
    vdw_list: List[float] = []

    for ra in pocket_atoms:
        res_u = str(ra.get("residue") or "").upper()
        res3 = res_u[:3]
        aname = str(ra.get("atom_name") or "").upper()
        is_arom = 1.0 if (res3 in _AROMATIC_RES and aname not in _RES_BACKBONE) else 0.0
        is_hyd = 1.0 if ra.get("hydrophobic") else 0.0
        is_don = 1.0 if ra.get("donor") else 0.0
        is_acc = 1.0 if ra.get("acceptor") else 0.0
        is_pos = 1.0 if ra.get("pos") else 0.0
        is_neg = 1.0 if ra.get("neg") else 0.0
        coords_list.append(tuple(float(v) for v in ra["coord"]))
        masks_list.append([is_hyd, is_arom, is_don, is_acc, is_pos, is_neg, 0.0, 1.0])
        vdw_list.append(float(ra.get("vdw") or 1.80))

    for ma in metal_atoms or ():
        coords_list.append(tuple(float(v) for v in ma["coord"]))
        masks_list.append([0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 1.0, 1.0])
        vdw_list.append(1.45)

    if not coords_list:
        return (
            np.zeros((0, 3), dtype=np.float32),
            np.zeros((0, 8), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
        )
    return (
        np.asarray(coords_list, dtype=np.float32),
        np.asarray(masks_list, dtype=np.float32),
        np.asarray(vdw_list, dtype=np.float32),
    )


def _encode_ligand_masks(lig_props: Sequence[Dict[str, Any]]) -> Tuple[np.ndarray, np.ndarray]:
    masks: List[List[float]] = []
    vdw: List[float] = []
    for lp in lig_props:
        sym = str(lp.get("symbol") or "C").upper()
        is_arom = 1.0 if lp.get("aromatic") else 0.0
        is_hal = 1.0 if (lp.get("halogen") or sym in ("F", "CL", "BR", "I")) else 0.0
        is_hyd = 1.0 if lp.get("hydrophobic") else 0.0
        is_don = 1.0 if lp.get("donor") else 0.0
        is_acc = 1.0 if lp.get("acceptor") else 0.0
        is_pos = 1.0 if lp.get("pos") else 0.0
        is_neg = 1.0 if lp.get("neg") else 0.0
        masks.append([is_hyd, is_arom, is_don, is_acc, is_pos, is_neg, is_hal, 1.0])
        vdw.append(float(lp.get("vdw") or 1.75))
    return np.asarray(masks, dtype=np.float32), np.asarray(vdw, dtype=np.float32)


def _score_features_to_heads(
    feat_vec: Sequence[float],
    n_heavy: int,
    strain_kcal: float,
) -> Dict[str, Any]:
    """Map pooled 3D-CNN interaction channel activations to Pose Confidence, pKd, and channel breakdown."""
    clash_raw, hb_raw, elec_raw, pi_raw, hal_raw, met_raw, hyd_raw, burial_raw = [
        float(v) for v in feat_vec
    ]
    denom = max(6.0, float(n_heavy))

    # Normalize each channel into well-spread, realistic dynamic ranges without ceiling clipping
    burial_density = max(0.0, min(1.35, burial_raw / (denom * 85.0)))
    burial_pct = round(max(0.0, min(100.0, burial_density * 82.0)), 1)

    clash_norm = max(0.0, clash_raw / (denom * 0.28))
    hb_score = math.log1p(max(0.0, hb_raw * 0.065))
    elec_score = math.tanh(elec_raw * 0.25) * 1.2
    pi_score = math.log1p(max(0.0, pi_raw * 0.015))
    hal_score = math.log1p(max(0.0, hal_raw * 0.025))
    met_score = math.log1p(max(0.0, met_raw * 0.45))
    hyd_score = math.log1p(max(0.0, hyd_raw * 0.0055))

    burial_term = min(1.25, burial_density)
    strain_pen = max(0.0, (float(strain_kcal) - 3.0) * 0.30)

    pose_logit = (
        -1.95
        + 2.05 * burial_term
        + 0.72 * hb_score
        + 0.42 * max(0.0, elec_score)
        + 0.48 * pi_score
        + 0.32 * hal_score
        + 0.75 * met_score
        + 0.62 * hyd_score
        - 5.20 * clash_norm
        - max(0.0, -elec_score) * 0.75
        - strain_pen
    )
    pose_logit_clamped = max(-18.0, min(18.0, pose_logit))
    pose_prob = round(1.0 / (1.0 + math.exp(-pose_logit_clamped)), 3)

    # 3D-CNN Affinity (pKd scale, ~3.0 to 11.2, ΔG ≈ -1.364 * pKd kcal/mol)
    raw_pkd = (
        3.45
        + 1.65 * burial_term
        + 0.92 * hb_score
        + 0.55 * elec_score
        + 0.62 * pi_score
        + 0.45 * hal_score
        + 0.88 * met_score
        + 0.78 * hyd_score
        - 3.40 * clash_norm
        - strain_pen * 0.65
    )
    pkd = round(max(2.5, min(11.4, raw_pkd)), 2)
    kcal = round(-1.364 * pkd, 2)

    if pose_prob >= 0.72:
        verdict = "High-Confidence Crystal-Like"
    elif pose_prob >= 0.48:
        verdict = "Moderate Pocket Fit"
    else:
        verdict = "Low Confidence / Possible Artifact"

    channels = {
        "pocket_burial": burial_pct,
        "hbond": round(min(100.0, hb_score * 52.0), 1),
        "hydrophobic": round(min(100.0, hyd_score * 52.0), 1),
        "pi_stacking": round(min(100.0, pi_score * 55.0), 1),
        "halogen_bond": round(min(100.0, hal_score * 58.0), 1),
        "metal_chelation": round(min(100.0, met_score * 65.0), 1),
        "electrostatics": round(max(-100.0, min(100.0, elec_score * 62.0)), 1),
        "steric_clash": round(min(100.0, clash_norm * 45.0), 1),
    }

    return {
        "cnn_pose_score": pose_prob,
        "cnn_affinity_pkd": pkd,
        "cnn_affinity_kcal": kcal,
        "cnn_verdict": verdict,
        "cnn_channels": channels,
    }


def _interaction_maps_np(rec_shells: np.ndarray, lig_vox: np.ndarray) -> np.ndarray:
    """Compute [8, D, H, W] cross-correlated 3D interaction maps from [8, 4, D, H, W] receptor shells."""
    # rec_shells: [8, 4, D, H, W], lig_vox: [8, D, H, W]
    clash = np.maximum(0.0, lig_vox[7] * rec_shells[7, 0] - 0.16)
    hb = lig_vox[2] * rec_shells[3, 1] + lig_vox[3] * rec_shells[2, 1]
    elec = (
        (lig_vox[4] * rec_shells[5, 1] + lig_vox[5] * rec_shells[4, 1])
        - 0.5 * (lig_vox[4] * rec_shells[4, 1] + lig_vox[5] * rec_shells[5, 1])
    )
    pi_s = lig_vox[1] * rec_shells[1, 2]
    hal = lig_vox[6] * (rec_shells[3, 1] + 0.6 * rec_shells[1, 2] + 0.4 * rec_shells[0, 2])
    met = (lig_vox[3] + lig_vox[5]) * rec_shells[6, 1]
    hyd = lig_vox[0] * rec_shells[0, 2]
    burial = lig_vox[7] * rec_shells[7, 3]
    return np.stack([clash, hb, elec, pi_s, hal, met, hyd, burial], axis=0).astype(np.float32)


def _get_or_create_torch_net(torch_mod: Any, device_str: str) -> Any:
    key = device_str
    with _MODEL_LOCK:
        if key in _CACHED_MODELS:
            return _CACHED_MODELS[key]

        nn = torch_mod.nn

        class _Gnina3DRescorerNet(nn.Module):
            def __init__(self) -> None:
                super().__init__()
                # 8 input receptor channels -> 32 radial shell feature channels (4 shells per receptor type)
                self.shell_conv = nn.Conv3d(
                    in_channels=8,
                    out_channels=32,
                    kernel_size=_KERNEL_SIZE,
                    padding=_KERNEL_PAD,
                    groups=8,
                    bias=False,
                )
                # 3x3x3 spatial interaction pooling convolution
                self.inter_conv = nn.Conv3d(
                    in_channels=8,
                    out_channels=8,
                    kernel_size=3,
                    padding=1,
                    groups=8,
                    bias=False,
                )
                shell_np = _build_radial_shell_kernels_np()  # [4, K, K, K]
                stacked = np.tile(shell_np, (8, 1, 1, 1))[:, None, :, :, :]  # [32, 1, K, K, K]
                smooth_np = _build_smooth_kernel_np()  # [3, 3, 3]
                smooth_w = np.repeat(smooth_np[None, None, :, :, :], 8, axis=0)  # [8, 1, 3, 3, 3]

                with torch_mod.no_grad():
                    self.shell_conv.weight.copy_(torch_mod.from_numpy(stacked))
                    self.inter_conv.weight.copy_(torch_mod.from_numpy(smooth_w))

                for p in self.parameters():
                    p.requires_grad_(False)

            def forward(self, rec_vox: Any, lig_vox: Any) -> Any:
                # rec_vox, lig_vox: [B, 8, D, H, W]
                shells = self.shell_conv(rec_vox)  # [B, 32, D, H, W]
                b, _, d, h, w = shells.shape
                rs = shells.view(b, 8, 4, d, h, w)

                clash = torch_mod.relu(lig_vox[:, 7] * rs[:, 7, 0] - 0.16)
                hb = lig_vox[:, 2] * rs[:, 3, 1] + lig_vox[:, 3] * rs[:, 2, 1]
                elec = (
                    (lig_vox[:, 4] * rs[:, 5, 1] + lig_vox[:, 5] * rs[:, 4, 1])
                    - 0.5 * (lig_vox[:, 4] * rs[:, 4, 1] + lig_vox[:, 5] * rs[:, 5, 1])
                )
                pi_s = lig_vox[:, 1] * rs[:, 1, 2]
                hal = lig_vox[:, 6] * (rs[:, 3, 1] + 0.6 * rs[:, 1, 2] + 0.4 * rs[:, 0, 2])
                met = (lig_vox[:, 3] + lig_vox[:, 5]) * rs[:, 6, 1]
                hyd = lig_vox[:, 0] * rs[:, 0, 2]
                burial = lig_vox[:, 7] * rs[:, 7, 3]

                inter = torch_mod.stack([clash, hb, elec, pi_s, hal, met, hyd, burial], dim=1)
                smoothed = self.inter_conv(inter)
                # Global sum pooling across 3D voxel space -> [B, 8]
                return smoothed.sum(dim=(2, 3, 4))

        net = _Gnina3DRescorerNet().to(torch_mod.device(device_str))
        net.eval()
        _CACHED_MODELS[key] = net
        return net


def _rescore_with_numpy(
    rec_grids: np.ndarray,
    lig_grids: np.ndarray,
) -> np.ndarray:
    """Exact NumPy/SciPy fallback for 3D Conv3d radial-shell rescoring."""
    shells_np = _build_radial_shell_kernels_np()
    smooth_np = _build_smooth_kernel_np()
    batch_feats = np.zeros((rec_grids.shape[0], 8), dtype=np.float32)

    for b_idx in range(rec_grids.shape[0]):
        rec_s = np.zeros((8, 4, _GRID_DIM, _GRID_DIM, _GRID_DIM), dtype=np.float32)
        for ch_idx in range(8):
            rv = rec_grids[b_idx, ch_idx]
            if not np.any(rv):
                continue
            for sh_idx in range(4):
                rec_s[ch_idx, sh_idx] = ndimage.convolve(rv, shells_np[sh_idx], mode="constant", cval=0.0)
        inter = _interaction_maps_np(rec_s, lig_grids[b_idx])
        for o_idx in range(8):
            sm = ndimage.convolve(inter[o_idx], smooth_np, mode="constant", cval=0.0)
            batch_feats[b_idx, o_idx] = float(np.sum(sm))

    return batch_feats


def rescore_poses_3d_cnn(
    poses_coords: Sequence[np.ndarray],
    lig_props: Sequence[Dict[str, Any]],
    pocket_atoms: Sequence[Dict[str, Any]],
    metal_atoms: Optional[Sequence[Dict[str, Any]]],
    poses: List[Dict[str, Any]],
    torch_mod: Any = None,
) -> Dict[str, Any]:
    """Run Gnina-style 3D-CNN pose & affinity rescoring on docked poses and add consensus rankings."""
    if not poses or not poses_coords:
        return {
            "cnn_engine": "Gnina-3D-CNN (none)",
            "vina_cnn_agreement": "N/A",
            "consensus_top_pose_rank": None,
        }

    rec_coords, rec_masks, rec_vdw = _encode_receptor(pocket_atoms, metal_atoms)
    lig_masks, lig_vdw = _encode_ligand_masks(lig_props)
    n_heavy = max(1, len(lig_props))

    rec_vox_list: List[np.ndarray] = []
    lig_vox_list: List[np.ndarray] = []
    for coords in poses_coords:
        c_np = np.asarray(coords, dtype=np.float32)
        center = c_np.mean(axis=0)
        rec_vox_list.append(_voxelize_points(rec_coords, rec_masks, rec_vdw, center))
        lig_vox_list.append(_voxelize_points(c_np, lig_masks, lig_vdw, center))

    rec_batch = np.stack(rec_vox_list, axis=0)
    lig_batch = np.stack(lig_vox_list, axis=0)

    cnn_engine = "Gnina-3D-CNN (NumPy/SciPy CPU)"
    if torch_mod is not None:
        dev = "cuda" if torch_mod.cuda.is_available() else "cpu"
        try:
            net = _get_or_create_torch_net(torch_mod, dev)
            with torch_mod.no_grad():
                r_t = torch_mod.from_numpy(rec_batch).to(torch_mod.device(dev))
                l_t = torch_mod.from_numpy(lig_batch).to(torch_mod.device(dev))
                pooled = net(r_t, l_t).detach().cpu().numpy()
            gpu_suffix = torch_mod.cuda.get_device_name(0) if dev == "cuda" else "PyTorch CPU"
            cnn_engine = f"Gnina-3D-CNN ({gpu_suffix})"
        except Exception:
            pooled = _rescore_with_numpy(rec_batch, lig_batch)
    else:
        pooled = _rescore_with_numpy(rec_batch, lig_batch)

    for idx, pose in enumerate(poses):
        strain = float(pose.get("strain_kcal_mol") or 0.0)
        scored = _score_features_to_heads(pooled[idx], n_heavy=n_heavy, strain_kcal=strain)
        aff = float(pose.get("affinity_kcal_mol") or 0.0)

        vina_norm = max(0.0, min(1.0, (-aff - 3.0) / 6.5))
        cnn_aff_norm = max(0.0, min(1.0, (scored["cnn_affinity_pkd"] - 4.0) / 6.0))
        strain_pen = max(0.0, (strain - 5.0) * 0.05)

        consensus_raw = (
            0.40 * scored["cnn_pose_score"]
            + 0.35 * vina_norm
            + 0.25 * cnn_aff_norm
            - strain_pen
        )
        consensus_score = round(max(0.0, min(100.0, 100.0 * consensus_raw)), 1)

        pose["cnn_pose_score"] = scored["cnn_pose_score"]
        pose["cnn_affinity_pkd"] = scored["cnn_affinity_pkd"]
        pose["cnn_affinity_kcal"] = scored["cnn_affinity_kcal"]
        pose["cnn_verdict"] = scored["cnn_verdict"]
        pose["cnn_channels"] = scored["cnn_channels"]
        pose["consensus_score"] = consensus_score

    # Assign cnn_rank and consensus_rank
    cnn_order = sorted(
        range(len(poses)),
        key=lambda i: (-(poses[i]["cnn_pose_score"] or 0.0), -(poses[i]["cnn_affinity_pkd"] or 0.0)),
    )
    for rank_idx, orig_i in enumerate(cnn_order, start=1):
        poses[orig_i]["cnn_rank"] = rank_idx

    cons_order = sorted(
        range(len(poses)),
        key=lambda i: (-(poses[i]["consensus_score"] or 0.0), float(poses[i].get("affinity_kcal_mol") or 0.0)),
    )
    for rank_idx, orig_i in enumerate(cons_order, start=1):
        poses[orig_i]["consensus_rank"] = rank_idx

    vina_top_idx = 0
    cnn_top_idx = cnn_order[0]
    cons_top_idx = cons_order[0]
    cons_top_pose_rank = int(poses[cons_top_idx].get("pose_rank") or 1)
    top_cnn_score = float(poses[vina_top_idx]["cnn_pose_score"] or 0.0)

    if cnn_top_idx == vina_top_idx and top_cnn_score >= 0.70:
        agreement = "Strong Consensus (Vina #1 & 3D-CNN #1 agree)"
    elif cnn_top_idx == vina_top_idx:
        agreement = "Aligned (Both rank Pose #1 top)"
    elif poses[cnn_top_idx]["cnn_pose_score"] >= top_cnn_score + 0.08:
        agreement = f"3D-CNN Prefers Pose #{poses[cnn_top_idx]['pose_rank']} ({int(round(poses[cnn_top_idx]['cnn_pose_score'] * 100))}% confidence)"
    else:
        agreement = f"Minor Rerank (Vina #1 vs 3D-CNN #{poses[cnn_top_idx]['pose_rank']})"

    return {
        "cnn_engine": cnn_engine,
        "vina_cnn_agreement": agreement,
        "consensus_top_pose_rank": cons_top_pose_rank,
    }
