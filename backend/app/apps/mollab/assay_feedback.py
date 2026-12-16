import csv
from datetime import datetime, timezone
import io
import json
import math
import sqlite3
from typing import Any, Dict, List, Optional

from .chem import compute_full_rdkit_profile, morgan_fp_bytes, standardize_smiles
from .discovery import predict_with_qsar, train_local_qsar


def _parse_float(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in {"na", "nan", "null", "none", "-", "—"}:
        return None
    if s[0] in {"<", ">", "~", "="}:
        s = s[1:].strip()
    s = s.replace(",", "")
    try:
        val = float(s)
        return val if math.isfinite(val) else None
    except Exception:
        return None


def _ensure_project(conn: sqlite3.Connection, project_id: Optional[int]) -> int:
    if project_id is not None:
        row = conn.execute("SELECT id FROM mollab_projects WHERE id = ?", (int(project_id),)).fetchone()
        if row:
            return int(row["id"])
    row = conn.execute("SELECT id FROM mollab_projects ORDER BY id ASC LIMIT 1").fetchone()
    if row:
        return int(row["id"])
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO mollab_projects (name, target_name, description, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        ("General Discovery", "", "Default campaign project", now, now),
    )
    conn.commit()
    return int(cur.lastrowid)


def _lookup_existing_smiles(conn: sqlite3.Connection, ident: str, project_id: int) -> Optional[str]:
    clean = (ident or "").strip()
    if not clean:
        return None
    for sql, args in (
        ("SELECT canonical_smiles FROM mollab_compounds WHERE project_id = ? AND (lower(name) = lower(?) OR upper(inchikey) = upper(?)) LIMIT 1", (project_id, clean, clean)),
        ("SELECT canonical_smiles FROM mollab_compounds WHERE lower(name) = lower(?) OR upper(inchikey) = upper(?) ORDER BY id DESC LIMIT 1", (clean, clean)),
    ):
        row = conn.execute(sql, args).fetchone()
        if row and row["canonical_smiles"]:
            return str(row["canonical_smiles"])
    return None


def import_wetlab_assay_feedback(
    conn: sqlite3.Connection,
    *,
    raw_csv_text: str,
    project_id: Optional[int] = None,
    qsar_model_id: Optional[int] = None,
    auto_retrain_qsar: bool = False,
    retrain_model_name: str = "",
    target_col_override: str = "",
    domain_profile: str = "agro_herbicide",
) -> Dict[str, Any]:
    """Import experimental assay CSV/TSV, compute prediction residuals vs saved QSAR/ESOL, and optionally retrain QSAR."""
    raw = (raw_csv_text or "").strip()
    if not raw:
        raise ValueError("Supply CSV or TSV assay rows with a header row.")

    eff_project_id = _ensure_project(conn, project_id)
    sample_first = raw.splitlines()[0]
    delimiter = "\t" if sample_first.count("\t") > sample_first.count(",") else ","
    reader = csv.DictReader(io.StringIO(raw), delimiter=delimiter)
    if not reader.fieldnames:
        raise ValueError("Could not parse CSV/TSV column headers.")

    norm_cols: Dict[str, str] = {}
    for col in reader.fieldnames:
        if col:
            norm_cols[col.strip().lower()] = col

    def _pick(row_dict: Dict[str, Any], aliases: List[str]) -> Any:
        for a in aliases:
            orig = norm_cols.get(a)
            if orig is not None and row_dict.get(orig) not in (None, ""):
                return row_dict.get(orig)
        return None

    override_col_actual = None
    if (target_col_override or "").strip():
        override_col_actual = norm_cols.get(target_col_override.strip().lower()) or (
            target_col_override.strip() if target_col_override.strip() in (reader.fieldnames or []) else None
        )

    parsed_rows: List[Dict[str, Any]] = []
    warnings: List[str] = []
    seen_smiles: set[str] = set()
    now = datetime.now(timezone.utc).isoformat()
    created_count = 0
    updated_count = 0

    for idx, row_dict in enumerate(reader, start=1):
        raw_name = str(_pick(row_dict, ["name", "compound_id", "compound", "id", "title"]) or "").strip()
        raw_smi = str(_pick(row_dict, ["smiles", "canonical_smiles", "smi"]) or "").strip()
        if not raw_smi and raw_name:
            raw_smi = _lookup_existing_smiles(conn, raw_name, eff_project_id) or ""
        if not raw_smi:
            warnings.append(f"Row {idx}: missing SMILES and no library match for '{raw_name or 'unnamed'}'.")
            continue

        try:
            mol, canon, inchi, formula = standardize_smiles(raw_smi)
        except Exception as exc:
            warnings.append(f"Row {idx} ({raw_name or raw_smi[:18]}): invalid SMILES ({exc}).")
            continue

        if canon in seen_smiles:
            continue
        seen_smiles.add(canon)
        row_name = raw_name or f"Assay-{idx}"

        pchembl_val = _parse_float(_pick(row_dict, ["pchembl", "pic50", "pec50", "pki", "pchembl_value"]))
        ic50_nm = _parse_float(_pick(row_dict, ["ic50_nm", "ec50_nm", "ki_nm", "ic50"]))
        if pchembl_val is None and ic50_nm is not None and ic50_nm > 0.0:
            pchembl_val = round(9.0 - math.log10(ic50_nm), 3)

        custom_val = _parse_float(row_dict.get(override_col_actual)) if override_col_actual else None
        logs_val = _parse_float(_pick(row_dict, ["logs", "exp_logs", "measured_logs", "solubility_logs"]))
        clint_val = _parse_float(_pick(row_dict, ["clint", "exp_clint", "clearance", "clint_ul_min"]))
        dt50_val = _parse_float(_pick(row_dict, ["soil_dt50", "dt50_days", "dt50"]))

        prof = compute_full_rdkit_profile(canon, name=row_name, conn=conn, domain_profile=domain_profile)
        prof.pop("mol", None)
        desc = prof["descriptors"]
        esol_logs = float(prof["solubility"]["esol_logs"])

        existing = conn.execute(
            "SELECT id, experimental_json, name FROM mollab_compounds WHERE project_id = ? AND canonical_smiles = ?",
            (eff_project_id, canon),
        ).fetchone()

        exp_blob: Dict[str, Any] = {}
        if existing and existing["experimental_json"]:
            try:
                exp_blob = json.loads(existing["experimental_json"]) or {}
            except Exception:
                exp_blob = {}

        if pchembl_val is not None:
            exp_blob["pchembl"] = round(pchembl_val, 3)
        if ic50_nm is not None:
            exp_blob["ic50_nm"] = round(ic50_nm, 3)
        if logs_val is not None:
            exp_blob["logs"] = round(logs_val, 3)
        if clint_val is not None:
            exp_blob["clint"] = round(clint_val, 3)
        if dt50_val is not None:
            exp_blob["soil_dt50"] = round(dt50_val, 3)
        if custom_val is not None:
            exp_blob["custom_target"] = round(custom_val, 4)
        exp_blob["updated_at"] = now

        if existing:
            comp_id = int(existing["id"])
            conn.execute(
                """
                UPDATE mollab_compounds
                SET experimental_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (json.dumps(exp_blob), now, comp_id),
            )
            updated_count += 1
            row_status = "updated"
        else:
            fp_bytes = morgan_fp_bytes(mol)
            cur = conn.execute(
                """
                INSERT INTO mollab_compounds (
                    project_id, name, smiles, canonical_smiles, inchikey, formula,
                    mw, clogp, tpsa, qed, sa_score, pains_count, morgan_fp,
                    profile_json, admet_json, pbpk_summary_json, experimental_json,
                    notes, tags_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    eff_project_id,
                    row_name,
                    raw_smi,
                    canon,
                    inchi,
                    formula,
                    desc["mw"],
                    desc["clogp"],
                    desc["tpsa"],
                    desc["qed"],
                    desc["sa_score"],
                    len(prof["alerts"]),
                    fp_bytes,
                    json.dumps(prof),
                    "{}",
                    "{}",
                    json.dumps(exp_blob),
                    "Imported via Wet-Lab Assay Feedback Loop",
                    json.dumps(["wet-lab"]),
                    now,
                    now,
                ),
            )
            comp_id = int(cur.lastrowid)
            created_count += 1
            row_status = "created"

        measured_pot = custom_val if custom_val is not None else pchembl_val
        parsed_rows.append(
            {
                "compound_id": comp_id,
                "name": row_name,
                "canonical_smiles": canon,
                "inchikey": inchi,
                "status": row_status,
                "measured_potency": measured_pot,
                "measured_logs": logs_val,
                "esol_logs": round(esol_logs, 2),
                "ic50_nm": ic50_nm,
                "soil_dt50": dt50_val,
            }
        )

    conn.commit()
    if not parsed_rows:
        raise ValueError(warnings[0] if warnings else "No valid assay rows could be parsed.")

    qsar_preds: Dict[str, Dict[str, Any]] = {}
    if qsar_model_id is not None:
        try:
            qsar_preds = predict_with_qsar(conn, int(qsar_model_id), [r["canonical_smiles"] for r in parsed_rows])
        except Exception as exc:
            warnings.append(f"QSAR residual scoring skipped: {exc}")

    rows_out: List[Dict[str, Any]] = []
    pot_sq_errs: List[float] = []
    pot_abs_errs: List[float] = []
    logs_sq_errs: List[float] = []
    outlier_count = 0

    for r in parsed_rows:
        qp = qsar_preds.get(r["canonical_smiles"])
        pred_q = qp.get("predicted_value") if qp else None
        ci_low = qp.get("ci_low") if qp else None
        ci_high = qp.get("ci_high") if qp else None
        ad_status = qp.get("qsar_ad_status") if qp else None

        pot_res: Optional[float] = None
        outside_ci90 = False
        if r["measured_potency"] is not None and pred_q is not None:
            pot_res = round(float(r["measured_potency"]) - float(pred_q), 3)
            pot_sq_errs.append(pot_res * pot_res)
            pot_abs_errs.append(abs(pot_res))
            if ci_low is not None and ci_high is not None:
                outside_ci90 = bool(r["measured_potency"] < float(ci_low) or r["measured_potency"] > float(ci_high))

        logs_res: Optional[float] = None
        if r["measured_logs"] is not None and r["esol_logs"] is not None:
            logs_res = round(float(r["measured_logs"]) - float(r["esol_logs"]), 3)
            logs_sq_errs.append(logs_res * logs_res)

        is_outlier = outside_ci90 or (pot_res is not None and abs(pot_res) >= 0.75) or (logs_res is not None and abs(logs_res) >= 0.75)
        if is_outlier:
            outlier_count += 1

        rows_out.append(
            {
                "compound_id": r["compound_id"],
                "name": r["name"],
                "canonical_smiles": r["canonical_smiles"],
                "inchikey": r["inchikey"],
                "status": r["status"],
                "measured_potency": r["measured_potency"],
                "predicted_qsar": pred_q,
                "qsar_ci_low": ci_low,
                "qsar_ci_high": ci_high,
                "qsar_ad_status": ad_status,
                "potency_residual": pot_res,
                "outside_ci90": outside_ci90,
                "measured_logs": r["measured_logs"],
                "esol_logs": r["esol_logs"],
                "logs_residual": logs_res,
            }
        )

    retrained_model = None
    if auto_retrain_qsar:
        train_pairs_by_smi: Dict[str, tuple[float, str]] = {}
        if override_col_actual:
            for r in parsed_rows:
                if r["measured_potency"] is not None:
                    train_pairs_by_smi[r["canonical_smiles"]] = (float(r["measured_potency"]), r["name"])
        else:
            proj_rows = conn.execute(
                "SELECT name, canonical_smiles, experimental_json FROM mollab_compounds WHERE project_id = ?",
                (eff_project_id,),
            ).fetchall()
            for pr in proj_rows:
                try:
                    eb = json.loads(pr["experimental_json"] or "{}")
                except Exception:
                    eb = {}
                pv = _parse_float(eb.get("pchembl"))
                if pv is None:
                    ic = _parse_float(eb.get("ic50_nm"))
                    if ic is not None and ic > 0:
                        pv = round(9.0 - math.log10(ic), 3)
                if pv is not None:
                    train_pairs_by_smi[str(pr["canonical_smiles"])] = (pv, str(pr["name"]))
            for r in parsed_rows:
                if r["measured_potency"] is not None:
                    train_pairs_by_smi[r["canonical_smiles"]] = (float(r["measured_potency"]), r["name"])

        if len(train_pairs_by_smi) >= 6:
            labeled_lines = [f"{smi}, {val}, {nm}" for smi, (val, nm) in train_pairs_by_smi.items()]
            mname = (retrain_model_name or "").strip() or f"Wet-Lab Calibrated QSAR ({datetime.now(timezone.utc).strftime('%m-%d %H:%M')})"
            try:
                retrained_model = train_local_qsar(
                    conn,
                    name=mname,
                    target_name=(target_col_override or "Wet-Lab Potency (pChEMBL)").strip(),
                    domain_profile=domain_profile,
                    labeled_text="\n".join(labeled_lines),
                )
            except Exception as exc:
                warnings.append(f"Auto-retrain skipped: {exc}")
        else:
            warnings.append(
                f"Need >= 6 compounds with potency labels to retrain QSAR cleanly (found {len(train_pairs_by_smi)})."
            )

    return {
        "project_id": eff_project_id,
        "imported_count": len(rows_out),
        "updated_count": updated_count,
        "created_count": created_count,
        "potency_rmse": round(math.sqrt(sum(pot_sq_errs) / len(pot_sq_errs)), 3) if pot_sq_errs else None,
        "potency_mae": round(sum(pot_abs_errs) / len(pot_abs_errs), 3) if pot_abs_errs else None,
        "logs_rmse": round(math.sqrt(sum(logs_sq_errs) / len(logs_sq_errs)), 3) if logs_sq_errs else None,
        "outlier_count": outlier_count,
        "retrained_qsar_model": retrained_model,
        "rows": rows_out,
        "warnings": warnings[:12],
    }
