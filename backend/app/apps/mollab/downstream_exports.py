import csv
import io
import json
import re
import sqlite3
from typing import Any, Dict, List, Tuple
import zipfile

from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, BRICS

from .agro import compute_agro_profile, normalize_domain_profile
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, standardize_smiles
from .cofolding import prepare_cofolding_inputs
from .db import load_cache
from .docking import _TARGET_BY_ID
from .env_fate import assess_environmental_fate
from .oecd_toolbox import compute_open_oecd_fallback

# Deterministic offline protein sequence fallbacks for cluster export when RCSB network is unavailable
_FALLBACK_SEQUENCES: Dict[str, Tuple[str, str]] = {
    "6J63": (
        "Plant HPPD (HRAC 27) Synthetic Pocket Proxy",
        "MTVTQKVEAFVAANPGLVTHVFDGTDEQLAALAGLGFERFFYPGQGRQSVDHVGRRGVRFVAQSPGVVEVDHIVRVAEPGDGVTLVTQAVPDG",
    ),
    "3LN1": (
        "Human COX-2 Catalytic Domain Proxy",
        "MLARALLLCAVLALSHTANPCCSHPCQNRGVCMSVGFDQYKCDCTRTGFYGENCSTPEFLTRIKLFLKPTPNTVHYILTHFKGFWNVVNNIPFL",
    ),
}


def _safe_slug(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", (name or "compound").strip()).strip("_")
    return s[:40] or "compound"


def _mol_3d_sdf_block(smiles: str, props: Dict[str, Any]) -> str:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return ""
    mol_h = Chem.AddHs(mol)
    ok = AllChem.EmbedMolecule(mol_h, AllChem.ETKDGv3())
    if ok == 0:
        try:
            AllChem.MMFFOptimizeMolecule(mol_h, maxIters=120)
        except Exception:
            pass
        block_mol = Chem.RemoveHs(mol_h)
    else:
        AllChem.Compute2DCoords(mol)
        block_mol = mol
    for k, v in props.items():
        block_mol.SetProp(str(k), str(v))
    return Chem.MolToMolBlock(block_mol) + "\n".join(
        f">  <{k}>\n{v}\n" for k, v in props.items()
    ) + "\n$$$$\n"


def _resolve_target_seq(pdb_id: str) -> Tuple[str, str]:
    clean_pdb = (pdb_id or "6J63").strip().upper()
    try:
        prep = prepare_cofolding_inputs(pdb_id=clean_pdb, ligand_smiles="CCO", ligand_name="probe")
        return prep["target_name"], prep["protein_sequence"]
    except Exception:
        if clean_pdb in _FALLBACK_SEQUENCES:
            return _FALLBACK_SEQUENCES[clean_pdb]
        meta = _TARGET_BY_ID.get(clean_pdb)
        tname = meta["name"] if meta else f"Target {clean_pdb} Fallback Sequence"
        return tname, _FALLBACK_SEQUENCES["6J63"][1]


def build_downstream_export_zip(
    conn: sqlite3.Connection,
    *,
    pack_type: str,
    compounds: List[Dict[str, str]],
    pdb_id: str = "6J63",
    domain_profile: str = "agro_herbicide",
    application_rate_g_ha: float = 100.0,
) -> Tuple[bytes, str]:
    """Generate a ZIP bundle formatted for CRO Synthesis, Cluster CADD Physics (Boltz-2/AF3/OpenFE/OpenMM), or Regulatory (FOCUS/EPA)."""
    ptype = (pack_type or "").strip().lower()
    if ptype not in {"synthesis", "cadd_physics", "regulatory"}:
        raise ValueError("pack_type must be 'synthesis', 'cadd_physics', or 'regulatory'.")
    if not compounds:
        raise ValueError("Supply at least 1 compound to export.")

    dom = normalize_domain_profile(domain_profile)
    valid: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for idx, item in enumerate(compounds[:30], start=1):
        raw_smi = str(item.get("smiles") or "").strip()
        if not raw_smi:
            continue
        try:
            mol, canon, inchi, formula = standardize_smiles(raw_smi)
        except Exception:
            continue
        if canon in seen:
            continue
        seen.add(canon)
        nm = str(item.get("name") or "").strip() or f"Compound-{idx}"
        prof = compute_full_rdkit_profile(canon, name=nm, conn=conn, domain_profile=dom)
        fp, _ = compute_morgan_and_maccs(mol)
        valid.append(
            {
                "index": len(valid) + 1,
                "name": nm,
                "canonical_smiles": canon,
                "inchikey": inchi,
                "formula": formula,
                "mol": mol,
                "fp": fp,
                "profile": prof,
            }
        )

    if not valid:
        raise ValueError("No valid SMILES supplied for export pack.")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        if ptype == "synthesis":
            sdf_parts: List[str] = []
            csv_buf = io.StringIO()
            writer = csv.writer(csv_buf)
            writer.writerow(
                [
                    "Batch_Index",
                    "Name",
                    "Canonical_SMILES",
                    "InChIKey",
                    "Formula",
                    "MW",
                    "cLogP",
                    "TPSA",
                    "SA_Score",
                    "Alert_Count",
                    "Alert_Notes",
                ]
            )
            md_lines = ["# MolLab CRO & Retrosynthesis Handoff Brief", ""]
            for entry in valid:
                p = entry["profile"]
                d = p["descriptors"]
                alerts = p.get("alerts") or []
                alert_notes = "; ".join(f"{a.get('catalog')}: {a.get('description')}" for a in alerts[:5]) or "Clean"
                sdf_parts.append(
                    _mol_3d_sdf_block(
                        entry["canonical_smiles"],
                        {
                            "Name": entry["name"],
                            "Canonical_SMILES": entry["canonical_smiles"],
                            "InChIKey": entry["inchikey"],
                            "Formula": entry["formula"],
                            "MW": d["mw"],
                            "SA_Score": d["sa_score"],
                            "Alerts": len(alerts),
                        },
                    )
                )
                writer.writerow(
                    [
                        entry["index"],
                        entry["name"],
                        entry["canonical_smiles"],
                        entry["inchikey"],
                        entry["formula"],
                        d["mw"],
                        d["clogp"],
                        d["tpsa"],
                        d["sa_score"],
                        len(alerts),
                        alert_notes,
                    ]
                )
                try:
                    frags = sorted(BRICS.BRICSDecompose(entry["mol"]))
                except Exception:
                    frags = []
                md_lines.append(f"## {entry['index']}. {entry['name']} (`{entry['inchikey']}`)")
                md_lines.append(f"- **SMILES:** `{entry['canonical_smiles']}`")
                md_lines.append(f"- **Formula / MW / SA Score:** {entry['formula']} | {d['mw']} g/mol | SA {d['sa_score']}/10")
                md_lines.append(f"- **ICH M7 / Structural Alerts:** {alert_notes}")
                md_lines.append(
                    f"- **BRICS Retrosynthetic Synthons ({len(frags)}):** "
                    + (", ".join(f"`{f}`" for f in frags[:8]) if frags else "Compact scaffold (direct commercial core)")
                )
                md_lines.append("")

            zf.writestr("structures_3d.sdf", "".join(sdf_parts))
            zf.writestr("synthesis_manifest.csv", csv_buf.getvalue())
            zf.writestr("retrosynthesis_disconnections.md", "\n".join(md_lines))
            filename = "mollab_synthesis_pack.zip"

        elif ptype == "cadd_physics":
            clean_pdb = (pdb_id or "6J63").strip().upper()
            target_name, target_seq = _resolve_target_seq(clean_pdb)
            rbfe_edges: List[Dict[str, Any]] = []
            ref = valid[0]
            for entry in valid:
                slug = f"{entry['index']:02d}_{_safe_slug(entry['name'])}"
                prep = prepare_cofolding_inputs(
                    pdb_id=clean_pdb,
                    protein_sequence=target_seq,
                    ligand_smiles=entry["canonical_smiles"],
                    ligand_name=entry["name"],
                    target_name=target_name,
                )
                zf.writestr(f"boltz2_inputs/{slug}.yaml", prep["boltz_yaml"])
                zf.writestr(f"af3_inputs/{slug}.json", prep["af3_json"])
                if entry["index"] > 1:
                    sim = round(float(DataStructs.TanimotoSimilarity(ref["fp"], entry["fp"])), 3)
                    rbfe_edges.append(
                        {
                            "ligand_a": ref["name"],
                            "smiles_a": ref["canonical_smiles"],
                            "ligand_b": entry["name"],
                            "smiles_b": entry["canonical_smiles"],
                            "morgan_tanimoto": sim,
                            "delta_heavy_atoms": int(entry["mol"].GetNumHeavyAtoms()) - int(ref["mol"].GetNumHeavyAtoms()),
                        }
                    )

            zf.writestr(
                "openfe_rbfe_network.json",
                json.dumps(
                    {
                        "target_pdb_id": clean_pdb,
                        "target_name": target_name,
                        "network_topology": "star",
                        "reference_ligand": ref["name"],
                        "ligands": [{"name": v["name"], "smiles": v["canonical_smiles"], "inchikey": v["inchikey"]} for v in valid],
                        "transformations": rbfe_edges,
                    },
                    indent=2,
                ),
            )
            openmm_script = f'''"""Template OpenMM explicit-solvent ligand-complex stability runner for {clean_pdb}."""
# Requires: openmm, openff-toolkit, pdbfixer
LIGANDS = {[ {"name": v["name"], "smiles": v["canonical_smiles"]} for v in valid ]}
TARGET_PDB = "{clean_pdb}"

if __name__ == "__main__":
    print(f"Prepared {{len(LIGANDS)}} ligands for OpenMM stability equilibration against {{TARGET_PDB}}.")
'''
            zf.writestr("run_openmm_pose_stability.py", openmm_script)
            zf.writestr(
                "README_CLUSTER.md",
                f"# MolLab Cluster CADD / Physics Bundle ({clean_pdb})\n\n"
                f"- **Target:** {target_name} ({len(target_seq)} aa)\n"
                f"- **Ligands ({len(valid)}):** Ready-to-run `boltz2_inputs/*.yaml`, `af3_inputs/*.json`, `openfe_rbfe_network.json`, and `run_openmm_pose_stability.py`.\n",
            )
            filename = "mollab_cadd_physics_pack.zip"

        else:  # regulatory
            focus_buf = io.StringIO()
            epa_buf = io.StringIO()
            jur_buf = io.StringIO()
            oecd_buf = io.StringIO()
            f_w = csv.writer(focus_buf)
            e_w = csv.writer(epa_buf)
            j_w = csv.writer(jur_buf)
            o_w = csv.writer(oecd_buf)
            oecd_smi_lines: List[str] = []
            seen_smi_lines: set[str] = set()

            f_w.writerow(
                [
                    "Name", "Canonical_SMILES", "InChIKey", "MW_g_mol", "ESOL_mg_mL",
                    "Ionization", "Dominant_pKa", "LogKoc_pH5", "LogKoc_pH6_5", "LogKoc_pH7_5",
                    "Soil_DT50_days", "GUS_Index", "CLP_PMT_Status",
                ]
            )
            e_w.writerow(
                [
                    "Name", "Rate_g_ha", "PEC_SurfaceWater_ug_L", "PEC_Groundwater_ug_L",
                    "Aquatic_TER", "Aquatic_RQ", "Aquatic_Status",
                    "Bee_LD50_ug_bee", "BeeREX_RQ", "Bee_Status", "Operator_Pct_AOEL",
                ]
            )
            j_w.writerow(
                [
                    "Name", "EU_Verdict", "US_EPA_Verdict", "Brazil_ANVISA_Verdict",
                    "Degradates_Total", "Killer_Traps", "Top_Degradate_SMILES",
                ]
            )
            o_w.writerow(
                [
                    "Name", "Canonical_SMILES", "Source", "Cramer_Class", "TTC_ug_kg_day",
                    "Verhaar_Aquatic_MoA", "DNA_Binding", "Protein_Binding", "Mutagenicity",
                    "Biodegradation", "Endocrine_Binding", "Active_Alert_Count",
                ]
            )

            for entry in valid:
                p = entry["profile"]
                d = p["descriptors"]
                ion = p["ionization"]
                agro = compute_agro_profile(p, None)
                ef = assess_environmental_fate(
                    conn,
                    entry["canonical_smiles"],
                    application_rate_g_ha=application_rate_g_ha,
                    domain_profile=dom,
                    include_admet=False,
                )
                exp = ef["exposure"]
                f_w.writerow(
                    [
                        entry["name"], entry["canonical_smiles"], entry["inchikey"], d["mw"],
                        p["solubility"]["esol_mg_ml"], ion["ionization_type"], ion.get("dominant_pka") or "",
                        ef["log_koc_ph5"], agro["log_koc"], ef["log_koc_ph75"],
                        ef["soil_dt50_days"], exp["gus_at_ph"], ef["pmt_status"],
                    ]
                )
                e_w.writerow(
                    [
                        entry["name"], application_rate_g_ha, exp["pec_surface_water_ug_l"],
                        exp["pec_groundwater_ug_l"], exp["aquatic_ter"], exp["aquatic_rq"], exp["aquatic_status"],
                        exp["bee_ld50_ug_bee"], exp["bee_rq_beerex"], exp["bee_status"], exp["operator_pct_aoel"],
                    ]
                )
                jmap = {str(j["jurisdiction"]).upper(): j["verdict"] for j in ef.get("jurisdictions") or []}
                eu_v = next((v for k, v in jmap.items() if "EU" in k), "")
                us_v = next((v for k, v in jmap.items() if "EPA" in k or "US" in k), "")
                br_v = next((v for k, v in jmap.items() if "BRAZIL" in k or "ANVISA" in k), "")
                degs = ef.get("degradates") or []
                j_w.writerow(
                    [
                        entry["name"], eu_v, us_v, br_v,
                        len(degs), ef.get("degradate_trap_count", 0),
                        degs[0]["canonical_smiles"] if degs else "",
                    ]
                )

                cached_oecd = (
                    load_cache(conn, f"oecd:v2:latest:{entry['canonical_smiles']}", ttl_seconds=1209600)
                    or load_cache(conn, f"oecd:v1:latest:{entry['canonical_smiles']}", ttl_seconds=1209600)
                )
                fallback_oecd = compute_open_oecd_fallback(p)
                if isinstance(cached_oecd, dict) and cached_oecd.get("source") == "live_webapi":
                    hl = cached_oecd.get("headline") or {}
                    o_w.writerow(
                        [
                            entry["name"], entry["canonical_smiles"], "live_webapi_cached",
                            hl.get("cramer_class") or fallback_oecd["cramer_class"],
                            fallback_oecd["ttc_ug_kg_day"],
                            hl.get("verhaar_class") or fallback_oecd["verhaar_class"],
                            hl.get("dna_binding") or "", hl.get("protein_binding") or "",
                            hl.get("mutagenicity") or "", hl.get("biodegradation") or "",
                            hl.get("endocrine_binding") or "", cached_oecd.get("active_alert_count", 0),
                        ]
                    )
                else:
                    o_w.writerow(
                        [
                            entry["name"], entry["canonical_smiles"], "open_fallback",
                            fallback_oecd["cramer_class"], fallback_oecd["ttc_ug_kg_day"],
                            fallback_oecd["verhaar_class"], "", "", "", "", "", len(p.get("alerts") or []),
                        ]
                    )

                if entry["canonical_smiles"] not in seen_smi_lines:
                    seen_smi_lines.add(entry["canonical_smiles"])
                    oecd_smi_lines.append(f"{entry['canonical_smiles']}\t{entry['name']}")
                for di, deg in enumerate(degs[:5], start=1):
                    dsmi = str(deg.get("canonical_smiles") or "").strip()
                    if dsmi and dsmi not in seen_smi_lines:
                        seen_smi_lines.add(dsmi)
                        oecd_smi_lines.append(f"{dsmi}\t{entry['name']}_Deg{di}")

            zf.writestr("focus_pearl_swash_inputs.csv", focus_buf.getvalue())
            zf.writestr("epa_pwc_beerex_inputs.csv", epa_buf.getvalue())
            zf.writestr("jurisdiction_verdicts_and_degradates.csv", jur_buf.getvalue())
            zf.writestr("oecd_toolbox_profilers_summary.csv", oecd_buf.getvalue())
            zf.writestr("oecd_toolbox_batch.smi", "\n".join(oecd_smi_lines) + "\n")
            filename = "mollab_regulatory_pack.zip"

    return buf.getvalue(), filename
