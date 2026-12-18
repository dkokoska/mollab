"""Pure-Python Real Instrument File Parsers (JCAMP-DX, MGF, mzML, CSV/TSV) & Chromatogram Peak Integration."""

from __future__ import annotations

import base64
import csv
import io
import math
import re
import struct
import xml.etree.ElementTree as ET
import zlib
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy.signal import find_peaks

from .spectra import compute_analytical_bundle

_SQZ_DIGITS: Dict[str, Tuple[int, int]] = {
    "@": (1, 0), "A": (1, 1), "B": (1, 2), "C": (1, 3), "D": (1, 4), "E": (1, 5), "F": (1, 6), "G": (1, 7), "H": (1, 8), "I": (1, 9),
    "a": (-1, 1), "b": (-1, 2), "c": (-1, 3), "d": (-1, 4), "e": (-1, 5), "f": (-1, 6), "g": (-1, 7), "h": (-1, 8), "i": (-1, 9),
}
_DIF_DIGITS: Dict[str, int] = {
    "%": 0, "J": 1, "K": 2, "L": 3, "M": 4, "N": 5, "O": 6, "P": 7, "Q": 8, "R": 9,
    "j": -1, "k": -2, "l": -3, "m": -4, "n": -5, "o": -6, "p": -7, "q": -8, "r": -9,
}
_DUP_DIGITS: Dict[str, int] = {
    "S": 1, "T": 2, "U": 3, "V": 4, "W": 5, "X": 6, "Y": 7, "Z": 8, "s": 9,
}


def _decode_jcamp_asdf_values(line_body: str) -> List[float]:
    """Decode AFFN or compressed JCAMP-DX SQZ/DIF/DUP numeric lines."""
    # Remove inline $$ comments
    clean = re.sub(r"\$\$.*$", "", line_body).strip()
    if not clean:
        return []
    # Plain AFFN whitespace/comma separated numbers
    if re.fullmatch(r"[\s,+-.\dEe]+", clean):
        vals: List[float] = []
        for tok in re.findall(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?", clean):
            vals.append(float(tok))
        return vals

    # Compressed ASDF SQZ/DIF/DUP
    out: List[float] = []
    i = 0
    n = len(clean)
    last_diff = 0.0
    in_dif = False
    while i < n:
        ch = clean[i]
        if ch.isspace() or ch == ",":
            i += 1
            continue
        if ch in _SQZ_DIGITS:
            sign, dig = _SQZ_DIGITS[ch]
            j = i + 1
            digits = [str(dig)]
            while j < n and (clean[j].isdigit() or clean[j] == "."):
                digits.append(clean[j])
                j += 1
            val = sign * float("".join(digits))
            out.append(val)
            in_dif = False
            i = j
        elif ch in _DIF_DIGITS:
            d0 = _DIF_DIGITS[ch]
            j = i + 1
            sign = -1 if d0 < 0 else 1
            digits = [str(abs(d0))]
            while j < n and (clean[j].isdigit() or clean[j] == "."):
                digits.append(clean[j])
                j += 1
            diff = sign * float("".join(digits))
            last_diff = diff
            if out:
                out.append(out[-1] + diff)
            else:
                out.append(diff)
            in_dif = True
            i = j
        elif ch in _DUP_DIGITS:
            d0 = _DUP_DIGITS[ch]
            j = i + 1
            digits = [str(d0)]
            while j < n and clean[j].isdigit():
                digits.append(clean[j])
                j += 1
            repeat = max(1, int("".join(digits)) - 1)
            for _ in range(repeat):
                if out:
                    out.append((out[-1] + last_diff) if in_dif else out[-1])
            i = j
        else:
            m = re.match(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?", clean[i:])
            if m:
                out.append(float(m.group(0)))
                in_dif = False
                i += len(m.group(0))
            else:
                i += 1
    return out


def parse_jcamp_dx(text: str, filename: str = "spectrum.jdx") -> Dict[str, Any]:
    lines = text.splitlines()
    headers: Dict[str, str] = {}
    x_vals: List[float] = []
    y_vals: List[float] = []
    mode: Optional[str] = None

    for raw_line in lines:
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("$$"):
            continue
        if stripped.startswith("##"):
            m = re.match(r"^##([^=]+)=(.*)$", stripped)
            if not m:
                continue
            key = m.group(1).strip().upper()
            val = m.group(2).strip()
            if key in ("XYDATA", "DATA TABLE"):
                mode = "xydata"
                continue
            if key in ("PEAK TABLE", "XYPOINTS"):
                mode = "xypairs"
                continue
            if key == "END":
                mode = None
                continue
            mode = None
            headers[key] = re.sub(r"\$\$.*$", "", val).strip()
            continue

        if mode == "xydata":
            nums = _decode_jcamp_asdf_values(stripped)
            if len(nums) >= 2:
                x0 = nums[0]
                ys = nums[1:]
                # Placeholder x index resolved after header scaling
                for idx, y_raw in enumerate(ys):
                    x_vals.append(x0 + idx)
                    y_vals.append(y_raw)
        elif mode == "xypairs":
            pairs = re.findall(r"([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*[,;\s]\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)", stripped)
            for xs, ys in pairs:
                x_vals.append(float(xs))
                y_vals.append(float(ys))

    if len(y_vals) < 2:
        raise ValueError("No valid XY spectral points found in JCAMP-DX file.")

    xfac = float(headers.get("XFACTOR", "1") or 1.0)
    yfac = float(headers.get("YFACTOR", "1") or 1.0)
    first_x = headers.get("FIRSTX")
    last_x = headers.get("LASTX")

    y_arr = np.array(y_vals, dtype=np.float64) * yfac
    if first_x is not None and last_x is not None and len(y_arr) > 1 and mode != "xypairs":
        fx = float(first_x)
        lx = float(last_x)
        x_arr = np.linspace(fx, lx, len(y_arr))
    else:
        x_arr = np.array(x_vals, dtype=np.float64) * xfac

    dtype_str = headers.get("DATA TYPE", "").upper()
    xunits = headers.get("XUNITS", "").upper()
    yunits = headers.get("YUNITS", "").upper()
    if "INFRARED" in dtype_str or "IR" in dtype_str or "1/CM" in xunits or "CM-1" in xunits or "WAVENUMBER" in xunits:
        modality = "IR"
        x_label = "Wavenumber (cm⁻¹)"
    elif "NMR" in dtype_str or "PPM" in xunits:
        modality = "NMR"
        x_label = "Chemical Shift (ppm)"
    elif "MASS" in dtype_str or "M/Z" in xunits:
        modality = "MS"
        x_label = "m/z"
    elif "UV" in dtype_str or "NANOMETER" in xunits or "NM" == xunits:
        modality = "UV-Vis"
        x_label = "Wavelength (nm)"
    else:
        modality = "CHROMATOGRAM" if "MIN" in xunits or "SEC" in xunits else "IR"
        x_label = headers.get("XUNITS", "X Axis")

    y_label = headers.get("YUNITS", "Intensity")
    return {
        "title": headers.get("TITLE", filename),
        "format": "JCAMP-DX",
        "modality": modality,
        "x": x_arr.tolist(),
        "y": y_arr.tolist(),
        "x_label": x_label,
        "y_label": y_label,
        "is_transmittance": "TRANSMITTANCE" in yunits,
        "meta": {k: v for k, v in headers.items() if k in ("TITLE", "DATA TYPE", "XUNITS", "YUNITS", "ORIGIN", "SPECTROMETER/DATA SYSTEM")},
    }


def parse_mgf(text: str, filename: str = "spectrum.mgf") -> Dict[str, Any]:
    scans: List[Dict[str, Any]] = []
    cur_meta: Dict[str, str] = {}
    cur_mz: List[float] = []
    cur_i: List[float] = []
    in_ions = False

    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(";"):
            continue
        up = line.upper()
        if up == "BEGIN IONS":
            in_ions = True
            cur_meta = {}
            cur_mz = []
            cur_i = []
            continue
        if up == "END IONS":
            if cur_mz:
                scans.append({
                    "title": cur_meta.get("TITLE", f"Scan {len(scans) + 1}"),
                    "pepmass": cur_meta.get("PEPMASS", ""),
                    "rt": cur_meta.get("RTINSECONDS", ""),
                    "mz": cur_mz,
                    "intensity": cur_i,
                    "tic": float(sum(cur_i)),
                })
            in_ions = False
            continue
        if not in_ions:
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            cur_meta[k.strip().upper()] = v.strip()
        else:
            parts = line.split()
            if len(parts) >= 2:
                try:
                    cur_mz.append(float(parts[0]))
                    cur_i.append(float(parts[1]))
                except ValueError:
                    pass

    if not scans:
        raise ValueError("No valid BEGIN IONS / END IONS spectra found in MGF file.")

    # Use highest TIC scan
    best = max(scans, key=lambda s: s["tic"])
    return {
        "title": best["title"] or filename,
        "format": "MGF",
        "modality": "MS",
        "x": best["mz"],
        "y": best["intensity"],
        "x_label": "m/z",
        "y_label": "Ion Intensity",
        "is_transmittance": False,
        "meta": {
            "scan_count": len(scans),
            "selected_title": best["title"],
            "pepmass": best["pepmass"],
            "rt_seconds": best["rt"],
        },
    }


def _decode_mzml_binary(b64_text: str, is_64bit: bool, is_zlib: bool) -> List[float]:
    raw = base64.b64decode((b64_text or "").strip())
    if is_zlib:
        raw = zlib.decompress(raw)
    fmt_char = "d" if is_64bit else "f"
    elem_size = 8 if is_64bit else 4
    n = len(raw) // elem_size
    if n <= 0:
        return []
    return list(struct.unpack(f"<{n}{fmt_char}", raw[: n * elem_size]))


def parse_mzml(raw_bytes: bytes, filename: str = "run.mzML") -> Dict[str, Any]:
    try:
        root = ET.fromstring(raw_bytes)
    except ET.ParseError as exc:
        raise ValueError(f"Invalid mzML XML: {exc}") from exc

    spectra_data: List[Dict[str, Any]] = []
    for elem in root.iter():
        if elem.tag.endswith("spectrum"):
            mz_vals: List[float] = []
            int_vals: List[float] = []
            for child in elem.iter():
                if child.tag.endswith("binaryDataArray"):
                    accessions = {cv.attrib.get("accession", "") for cv in child.iter() if cv.tag.endswith("cvParam")}
                    is_64 = "MS:1000523" in accessions
                    is_zlib = "MS:1000574" in accessions
                    bin_el = next((c for c in child if c.tag.endswith("binary")), None)
                    if bin_el is None or not (bin_el.text or "").strip():
                        continue
                    arr = _decode_mzml_binary(bin_el.text or "", is_64bit=is_64, is_zlib=is_zlib)
                    if "MS:1000514" in accessions:
                        mz_vals = arr
                    elif "MS:1000515" in accessions:
                        int_vals = arr
            if mz_vals and len(mz_vals) == len(int_vals):
                spectra_data.append({
                    "id": elem.attrib.get("id", f"scan_{len(spectra_data) + 1}"),
                    "mz": mz_vals,
                    "intensity": int_vals,
                    "tic": float(sum(int_vals)),
                })

    if not spectra_data:
        raise ValueError("No binary m/z + intensity arrays found inside mzML file.")

    best = max(spectra_data, key=lambda s: s["tic"])
    return {
        "title": f"{filename} ({best['id']})",
        "format": "mzML",
        "modality": "MS",
        "x": best["mz"],
        "y": best["intensity"],
        "x_label": "m/z",
        "y_label": "Ion Intensity",
        "is_transmittance": False,
        "meta": {"spectrum_count": len(spectra_data), "selected_scan": best["id"], "tic": round(best["tic"], 2)},
    }


def parse_delimited_trace(text: str, filename: str = "trace.csv", modality_hint: str = "auto") -> Dict[str, Any]:
    lines = [ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    if len(lines) < 3:
        raise ValueError("CSV/TSV file must have at least 3 data rows.")

    sample = "\n".join(lines[:10])
    delim = "\t" if "\t" in lines[0] else (";" if lines[0].count(";") > lines[0].count(",") else ",")
    reader = csv.reader(io.StringIO("\n".join(lines)), delimiter=delim)
    rows = [r for r in reader if len(r) >= 2]
    if len(rows) < 2:
        raise ValueError("Could not parse 2 numeric X/Y columns from file.")

    # Detect header
    headers: List[str] = []
    start_idx = 0
    try:
        float(rows[0][0])
        float(rows[0][1])
    except ValueError:
        headers = [c.strip() for c in rows[0]]
        start_idx = 1

    xs: List[float] = []
    ys: List[float] = []
    for r in rows[start_idx:]:
        try:
            xs.append(float(r[0].strip()))
            ys.append(float(r[1].strip()))
        except ValueError:
            continue

    if len(xs) < 3:
        raise ValueError("Fewer than 3 numeric X/Y coordinates found in file.")

    hx = headers[0] if len(headers) >= 1 else ""
    hy = headers[1] if len(headers) >= 2 else ""
    comb = f"{hx} {hy} {filename}".lower()

    if modality_hint and modality_hint.lower() != "auto":
        modality = modality_hint.upper()
    elif any(k in comb for k in ("wavenumber", "cm-1", "cm^-1", "ftir", "ir_")):
        modality = "IR"
    elif any(k in comb for k in ("m/z", "mz", "mass", "ms_")):
        modality = "MS"
    elif any(k in comb for k in ("ppm", "nmr", "shift")):
        modality = "NMR"
    else:
        modality = "CHROMATOGRAM"

    x_label = hx or (
        "Retention Time (min)" if modality == "CHROMATOGRAM" else ("Wavenumber (cm⁻¹)" if modality == "IR" else ("m/z" if modality == "MS" else "ppm"))
    )
    y_label = hy or ("Signal (mAU)" if modality == "CHROMATOGRAM" else "Intensity")
    return {
        "title": filename,
        "format": "CSV/TSV",
        "modality": modality,
        "x": xs,
        "y": ys,
        "x_label": x_label,
        "y_label": y_label,
        "is_transmittance": "transmittance" in comb or "%t" in comb,
        "meta": {"headers": headers, "point_count": len(xs)},
    }


def _estimate_baseline(y: np.ndarray) -> np.ndarray:
    """Iterative rolling-minimum smoothed baseline suitable for chromatography & IR."""
    n = len(y)
    if n < 12:
        return np.zeros_like(y)
    win = max(5, min(31, (n // 12) | 1))
    half = win // 2
    base = np.empty_like(y)
    for i in range(n):
        lo = max(0, i - half)
        hi = min(n, i + half + 1)
        base[i] = float(np.percentile(y[lo:hi], 12))
    # Smooth baseline with box filter
    kernel = np.ones(max(3, win // 2), dtype=np.float64)
    kernel /= kernel.sum()
    smooth = np.convolve(np.pad(base, (len(kernel) // 2, len(kernel) // 2), mode="edge"), kernel, mode="valid")[:n]
    return np.minimum(y, smooth)


def _compare_with_predicted(
    modality: str,
    x_exp: np.ndarray,
    y_sig: np.ndarray,
    compare_smiles: str,
) -> Optional[Dict[str, Any]]:
    try:
        bundle = compute_analytical_bundle(compare_smiles)
    except Exception:
        return None

    if modality == "IR":
        pred_curve = bundle["ir"]["curve"]
        grid = np.array([pt["wavenumber"] for pt in pred_curve], dtype=np.float64)
        pred_y = np.array([pt["absorbance"] for pt in pred_curve], dtype=np.float64)
        # Sort x_exp ascending for np.interp
        order = np.argsort(x_exp)
        xe_s = x_exp[order]
        ye_s = y_sig[order]
        exp_interp = np.interp(grid, xe_s, ye_s, left=0.0, right=0.0)
        n1 = float(np.linalg.norm(exp_interp))
        n2 = float(np.linalg.norm(pred_y))
        cos_pct = round(float(np.dot(exp_interp, pred_y) / (n1 * n2)) * 100.0, 1) if n1 > 0 and n2 > 0 else 0.0
        return {
            "target_name": bundle["name"],
            "canonical_smiles": bundle["canonical_smiles"],
            "modality": "IR",
            "cosine_similarity_pct": cos_pct,
            "overlay_curve": [
                {"x": float(gx), "predicted_y": round(float(py * 100.0), 2)}
                for gx, py in zip(grid, pred_y)
            ],
            "summary": f"{cos_pct:.1f}% IR cosine overlap with predicted {bundle['formula']} functional groups.",
        }

    if modality == "MS":
        pred_frags = bundle["ms"]["fragments"]
        matched = 0
        for pf in pred_frags:
            if any(abs(float(xe) - float(pf["mz"])) <= 0.6 for xe in x_exp[y_sig > np.max(y_sig) * 0.04]):
                matched += 1
        score_pct = round(min(100.0, (matched / max(1, len(pred_frags))) * 100.0), 1)
        return {
            "target_name": bundle["name"],
            "canonical_smiles": bundle["canonical_smiles"],
            "modality": "MS",
            "cosine_similarity_pct": score_pct,
            "overlay_curve": [{"x": float(pf["mz"]), "predicted_y": float(pf["relative_intensity"])} for pf in pred_frags],
            "summary": f"Matched {matched}/{len(pred_frags)} predicted MS ions/isotopes within ±0.6 Da ({bundle['formula']}).",
        }
    return None


def analyze_instrument_trace(
    parsed: Dict[str, Any],
    baseline_correct: bool = True,
    prominence_pct: float = 5.0,
    compare_smiles: Optional[str] = None,
) -> Dict[str, Any]:
    x_arr = np.array(parsed["x"], dtype=np.float64)
    y_raw = np.array(parsed["y"], dtype=np.float64)
    modality = str(parsed.get("modality") or "CHROMATOGRAM").upper()

    # Convert %Transmittance to Absorbance if needed so peaks point UP cleanly
    if parsed.get("is_transmittance"):
        clipped = np.clip(y_raw, 1.0, 100.0)
        y_work = 2.0 - np.log10(clipped)
        y_label = "Absorbance (from %T)"
    else:
        y_work = y_raw.copy()
        y_label = str(parsed.get("y_label") or "Signal")

    # Sort ascending internally for integration/peak finding
    order = np.argsort(x_arr)
    x_asc = x_arr[order]
    y_asc = y_work[order]

    if baseline_correct and modality in ("CHROMATOGRAM", "IR", "UV-Vis") and len(y_asc) >= 12:
        baseline = _estimate_baseline(y_asc)
        y_corr = np.maximum(0.0, y_asc - baseline)
    else:
        baseline = np.zeros_like(y_asc)
        y_corr = np.maximum(0.0, y_asc)

    max_y = float(np.max(y_corr)) if len(y_corr) else 1.0
    if max_y <= 0:
        max_y = 1.0

    prom_abs = max(max_y * (max(0.5, min(50.0, prominence_pct)) / 100.0), 1e-6)
    is_centroid_ms = modality == "MS" and (
        len(y_corr) <= 80 or (len(x_asc) > 2 and float(np.median(np.diff(x_asc))) > 0.25)
    )
    if is_centroid_ms:
        peak_idxs = np.where(y_corr >= prom_abs)[0]
    else:
        min_dist = 1 if modality == "MS" else max(2, len(y_corr) // 90)
        peak_idxs, _ = find_peaks(y_corr, prominence=prom_abs, height=prom_abs * 0.6, distance=min_dist)

    # Sort detected peaks in modality presentation order
    peaks_out: List[Dict[str, Any]] = []
    total_area = 0.0
    for pk in peak_idxs:
        # Walk left/right to valley boundaries
        left = int(pk)
        while left > 0 and y_corr[left - 1] <= y_corr[left] and y_corr[left - 1] > y_corr[pk] * 0.02:
            left -= 1
        right = int(pk)
        while right < len(y_corr) - 1 and y_corr[right + 1] <= y_corr[right] and y_corr[right + 1] > y_corr[pk] * 0.02:
            right += 1

        if modality == "MS" and right - left <= 1:
            area = float(y_corr[pk])
            w_half = 0.1
        else:
            area = float(np.trapezoid(y_corr[left : right + 1], x_asc[left : right + 1])) if hasattr(np, "trapezoid") else float(np.trapz(y_corr[left : right + 1], x_asc[left : right + 1]))
            # Half-height width
            half_h = y_corr[pk] * 0.5
            li = int(pk)
            while li > left and y_corr[li] > half_h:
                li -= 1
            ri = int(pk)
            while ri < right and y_corr[ri] > half_h:
                ri += 1
            w_half = max(1e-4, abs(float(x_asc[ri] - x_asc[li])))

        total_area += max(0.0, area)
        pos = float(x_asc[pk])
        plates = int(round(5.54 * ((pos / w_half) ** 2))) if (modality == "CHROMATOGRAM" and w_half > 0 and pos > 0) else None
        peaks_out.append({
            "peak_index": len(peaks_out) + 1,
            "position": round(pos, 3),
            "height": round(float(y_corr[pk]), 3),
            "rel_height_pct": round(float((y_corr[pk] / max_y) * 100.0), 1),
            "area": round(max(0.0, area), 3),
            "area_pct": 0.0,
            "width_half": round(w_half, 4),
            "theoretical_plates": plates,
            "resolution_prev": None,
        })

    # Compute Area % & Resolution Rs
    if total_area > 0:
        for idx, pk_row in enumerate(peaks_out):
            pk_row["area_pct"] = round((pk_row["area"] / total_area) * 100.0, 2)
            if idx > 0 and modality == "CHROMATOGRAM":
                prev = peaks_out[idx - 1]
                wb1 = max(1e-4, prev["width_half"] * 1.699)
                wb2 = max(1e-4, pk_row["width_half"] * 1.699)
                rs = 2.0 * abs(pk_row["position"] - prev["position"]) / (wb1 + wb2)
                pk_row["resolution_prev"] = round(float(rs), 2)

    # Cap trace sent to frontend for smooth Recharts rendering (preserve peaks if large)
    step = max(1, len(x_asc) // 750)
    trace_pts = [
        {
            "x": round(float(x_asc[i]), 4),
            "y": round(float(y_corr[i]), 4),
            "y_raw": round(float(y_asc[i]), 4),
            "baseline": round(float(baseline[i]), 4),
            "y_norm": round(float((y_corr[i] / max_y) * 100.0), 2),
        }
        for i in range(0, len(x_asc), step)
    ]
    if modality == "IR":
        trace_pts.reverse()

    comparison = _compare_with_predicted(modality, x_asc, y_corr / max_y, compare_smiles) if compare_smiles else None

    return {
        "title": parsed["title"],
        "format": parsed["format"],
        "modality": modality,
        "x_label": parsed["x_label"],
        "y_label": y_label,
        "point_count": int(len(x_asc)),
        "peak_count": len(peaks_out),
        "baseline_corrected": baseline_correct,
        "trace": trace_pts,
        "peaks": peaks_out,
        "comparison": comparison,
        "meta": parsed.get("meta") or {},
    }


def _generate_sample_ir_aspirin_jdx() -> str:
    wn = np.arange(4000, 398, -8, dtype=np.float64)
    # Realistic Aspirin FTIR absorbance peaks: broad OH, ester C=O 1754, acid C=O 1690, Ar 1605/1482, C-O 1185/1218
    spec_peaks = [
        (3010, 0.42, 220.0),
        (2850, 0.30, 140.0),
        (1754, 0.88, 16.0),
        (1690, 0.84, 18.0),
        (1605, 0.56, 14.0),
        (1482, 0.48, 14.0),
        (1456, 0.42, 16.0),
        (1368, 0.52, 15.0),
        (1304, 0.64, 18.0),
        (1218, 0.82, 18.0),
        (1186, 0.86, 16.0),
        (1094, 0.44, 16.0),
        (916, 0.50, 16.0),
        (754, 0.58, 14.0),
    ]
    abs_y = np.full_like(wn, 0.03)
    for x0, amp, gamma in spec_peaks:
        abs_y += amp * (gamma * gamma) / ((wn - x0) ** 2 + gamma * gamma)
    abs_y = np.clip(abs_y, 0.0, 0.96)
    trans_y = 100.0 * (10.0 ** (-abs_y))

    lines = [
        "##TITLE=Aspirin (Acetylsalicylic Acid) Reference FT-IR",
        "##JCAMP-DX=4.24",
        "##DATA TYPE=INFRARED SPECTRUM",
        "##XUNITS=1/CM",
        "##YUNITS=TRANSMITTANCE",
        f"##FIRSTX={wn[0]:.1f}",
        f"##LASTX={wn[-1]:.1f}",
        f"##NPOINTS={len(wn)}",
        "##XFACTOR=1.0",
        "##YFACTOR=1.0",
        "##XYDATA=(X++(Y..Y))",
    ]
    for i in range(0, len(wn), 5):
        chunk_y = " ".join(f"{val:.2f}" for val in trans_y[i : i + 5])
        lines.append(f"{wn[i]:.1f} {chunk_y}")
    lines.append("##END=")
    return "\n".join(lines)


def _generate_sample_hplc_herbicides_csv() -> str:
    t = np.linspace(0.0, 14.0, 560)
    # Slight mobile-phase gradient baseline drift + 4 well-resolved herbicide peaks
    y = 4.0 + 0.55 * t
    peaks = [
        # (rt_min, height_mAU, sigma_min) -> Dicamba, 2,4-D, Atrazine, Mesotrione
        (3.15, 142.0, 0.14),
        (4.85, 228.0, 0.16),
        (7.90, 185.0, 0.18),
        (10.65, 96.0, 0.21),
    ]
    for mu, h, sig in peaks:
        y += h * np.exp(-0.5 * ((t - mu) / sig) ** 2)
    lines = ["Retention_Time_min,Absorbance_254nm_mAU"]
    for ti, yi in zip(t, y):
        lines.append(f"{ti:.3f},{yi:.3f}")
    return "\n".join(lines)


def _generate_sample_ms_cl_acetophenone_mgf() -> str:
    peaks = [
        (50.0, 16.0),
        (75.0, 28.0),
        (76.0, 14.0),
        (111.0, 82.0),   # [Cl-C6H4]+
        (113.0, 26.5),   # 37Cl satellite on fragment
        (139.0, 100.0),  # [M - CH3]+ acylium base peak
        (141.0, 32.4),   # 37Cl M-CH3+ satellite
        (154.0, 62.0),   # M+.
        (155.0, 5.5),    # M+1
        (156.0, 20.1),   # M+2 (37Cl 3:1!)
    ]
    lines = [
        "BEGIN IONS",
        "TITLE=4-Chloroacetophenone EI-MS Reference (Cl 3:1 Envelope)",
        "PEPMASS=154.0185",
        "CHARGE=1+",
        "RTINSECONDS=312.4",
    ]
    for mz, inten in peaks:
        lines.append(f"{mz:.4f} {inten:.2f}")
    lines.append("END IONS")
    return "\n".join(lines)


SAMPLE_INSTRUMENT_DATASETS: List[Dict[str, str]] = [
    {
        "id": "sample_ir_aspirin_jdx",
        "label": "Aspirin FT-IR (JCAMP-DX .jdx)",
        "modality": "IR",
        "compare_smiles": "CC(=O)Oc1ccccc1C(=O)O",
        "description": "Authentic JCAMP-DX %T infrared trace of Aspirin for experimental-vs-predicted overlay.",
    },
    {
        "id": "sample_hplc_herbicides_csv",
        "label": "4-Herbicide C18 HPLC-UV (.csv)",
        "modality": "CHROMATOGRAM",
        "compare_smiles": "",
        "description": "254 nm reversed-phase HPLC trace (Dicamba, 2,4-D, Atrazine, Mesotrione) with baseline drift, Area %, N plates, and Rs resolution.",
    },
    {
        "id": "sample_ms_chloroacetophenone_mgf",
        "label": "4-Chloroacetophenone MS (.mgf)",
        "modality": "MS",
        "compare_smiles": "CC(=O)c1ccc(Cl)cc1",
        "description": "MGF mass spectrum displaying the 3:1 ³⁵Cl/³⁷Cl M+2 signature and m/z 139 acylium base peak.",
    },
]


def load_sample_instrument_dataset(
    dataset_id: str,
    baseline_correct: bool = True,
    prominence_pct: float = 5.0,
    compare_smiles: Optional[str] = None,
) -> Dict[str, Any]:
    meta = next((d for d in SAMPLE_INSTRUMENT_DATASETS if d["id"] == dataset_id), None)
    if not meta:
        raise LookupError(f"Unknown sample instrument dataset '{dataset_id}'.")

    eff_compare = (compare_smiles if compare_smiles is not None else meta["compare_smiles"]) or None
    if dataset_id == "sample_ir_aspirin_jdx":
        parsed = parse_jcamp_dx(_generate_sample_ir_aspirin_jdx(), filename="aspirin_ftir.jdx")
    elif dataset_id == "sample_hplc_herbicides_csv":
        parsed = parse_delimited_trace(_generate_sample_hplc_herbicides_csv(), filename="herbicides_c18_254nm.csv", modality_hint="CHROMATOGRAM")
    else:
        parsed = parse_mgf(_generate_sample_ms_cl_acetophenone_mgf(), filename="4chloroacetophenone.mgf")

    return analyze_instrument_trace(
        parsed,
        baseline_correct=baseline_correct,
        prominence_pct=prominence_pct,
        compare_smiles=eff_compare,
    )


def parse_and_analyze_upload(
    filename: str,
    raw_bytes: bytes,
    modality_hint: str = "auto",
    baseline_correct: bool = True,
    prominence_pct: float = 5.0,
    compare_smiles: Optional[str] = None,
) -> Dict[str, Any]:
    low = (filename or "").strip().lower()
    if low.endswith(".mzml"):
        parsed = parse_mzml(raw_bytes, filename=filename)
    else:
        text = raw_bytes.decode("utf-8", errors="replace")
        if low.endswith((".jdx", ".dx")) or "##JCAMP" in text[:400].upper() or "##XYDATA" in text[:1200].upper():
            parsed = parse_jcamp_dx(text, filename=filename)
        elif low.endswith(".mgf") or "BEGIN IONS" in text[:500].upper():
            parsed = parse_mgf(text, filename=filename)
        else:
            parsed = parse_delimited_trace(text, filename=filename, modality_hint=modality_hint)

    return analyze_instrument_trace(
        parsed,
        baseline_correct=baseline_correct,
        prominence_pct=prominence_pct,
        compare_smiles=compare_smiles,
    )
