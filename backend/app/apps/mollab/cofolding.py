from datetime import datetime, timezone
import glob
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile
from typing import Any, Dict, List, Optional, Tuple

import requests
from rdkit import Chem
import yaml

from .chem import standardize_smiles
from .docking import _compute_plif, _determine_element, _extract_ligand_atom_props, _TARGET_BY_ID, fetch_pdb_text

AA3_TO_1: Dict[str, str] = {
    "ALA": "A", "ARG": "R", "ASN": "N", "ASP": "D", "CYS": "C",
    "GLN": "Q", "GLU": "E", "GLY": "G", "HIS": "H", "ILE": "I",
    "LEU": "L", "LYS": "K", "MET": "M", "MSE": "M", "PHE": "F",
    "PRO": "P", "SER": "S", "THR": "T", "TRP": "W", "TYR": "Y",
    "VAL": "V", "SEC": "U",
}

_HYDROPHOBIC_RES = {"ALA", "VAL", "LEU", "ILE", "PHE", "TRP", "MET", "PRO"}
_POS_RES = {"ARG", "LYS", "HIS"}
_NEG_RES = {"ASP", "GLU"}
_NON_LIGAND_HET = {"HOH", "DOD", "WAT", "SO4", "PO4", "CL", "NA", "MG", "CA", "ZN", "K", "EDO", "GOL", "DMS", "ACT", "PEG"}

_VDW_RADII = {
    "C": 1.90, "N": 1.75, "O": 1.65, "S": 2.00, "P": 2.10,
    "F": 1.55, "CL": 1.95, "BR": 2.10, "I": 2.25, "FE": 1.50, "ZN": 1.40,
}

ENGINE_LICENSES: Dict[str, str] = {
    "boltz2": "Boltz-2 (MIT License — commercial & internal R&D use allowed)",
    "boltz-api": "Boltz API boltz-2.1 (Hosted Boltz Bio API)",
    "af3": "AlphaFold 3 (Model parameters & AlphaFold Server outputs: CC-BY-NC-SA 4.0 non-commercial terms apply)",
}


def extract_sequence_from_pdb(pdb_text: str) -> Tuple[str, str]:
    """Extract primary chain 1-letter amino acid sequence from PDB ATOM records."""
    residues_by_chain: Dict[str, Dict[Tuple[int, str], str]] = {}
    for line in pdb_text.splitlines():
        if not line.startswith("ATOM  ") or len(line) < 26:
            continue
        atom_name = line[12:16].strip()
        if atom_name != "CA":
            continue
        chain = (line[21] if len(line) > 21 else "A").strip() or "A"
        resname = line[17:20].strip().upper()
        aa1 = AA3_TO_1.get(resname)
        if not aa1:
            continue
        resseq_str = line[22:26].strip()
        icode = (line[26] if len(line) > 26 else "").strip()
        try:
            res_num = int(resseq_str)
        except ValueError:
            continue
        residues_by_chain.setdefault(chain, {})[(res_num, icode)] = aa1

    if not residues_by_chain:
        raise ValueError("PDB structure contains no standard protein CA residues.")

    best_chain = max(residues_by_chain.keys(), key=lambda ch: len(residues_by_chain[ch]))
    ordered = sorted(residues_by_chain[best_chain].items(), key=lambda kv: (kv[0][0], kv[0][1]))
    seq = "".join(aa for _, aa in ordered)
    return seq, best_chain


def _clean_protein_sequence(raw_seq: str) -> str:
    lines = [
        ln.strip()
        for ln in (raw_seq or "").splitlines()
        if ln.strip() and not ln.strip().startswith(">")
    ]
    seq = re.sub(r"[^A-Za-z]", "", "".join(lines)).upper()
    if len(seq) < 10:
        raise ValueError("Protein sequence must contain at least 10 amino acid residues.")
    return seq


def prepare_cofolding_inputs(
    pdb_id: Optional[str] = None,
    protein_sequence: Optional[str] = None,
    ligand_smiles: str = "",
    ligand_name: str = "",
    target_name: str = "",
) -> Dict[str, Any]:
    _, canon_smiles, _, _ = standardize_smiles(ligand_smiles)
    clean_pdb = (pdb_id or "").strip().upper()
    clean_lig = (ligand_name or "ligand").strip()
    seq = ""
    resolved_target = (target_name or "").strip()

    if protein_sequence and protein_sequence.strip():
        seq = _clean_protein_sequence(protein_sequence)
        if not resolved_target:
            resolved_target = f"Custom Sequence ({len(seq)} aa)"
    elif clean_pdb:
        pdb_text = fetch_pdb_text(clean_pdb)
        seq, chain_id = extract_sequence_from_pdb(pdb_text)
        if not resolved_target:
            meta = _TARGET_BY_ID.get(clean_pdb)
            resolved_target = f"{meta['name']} (Chain {chain_id})" if meta else f"RCSB {clean_pdb} Chain {chain_id}"
    else:
        raise ValueError("Supply either a target PDB ID or a protein FASTA sequence.")

    boltz_payload = {
        "version": 1,
        "sequences": [
            {"protein": {"id": "A", "sequence": seq}},
            {"ligand": {"id": "B", "smiles": canon_smiles}},
        ],
        "properties": [{"affinity": {"binder": "B"}}],
    }
    boltz_yaml = yaml.safe_dump(boltz_payload, sort_keys=False)

    safe_job_name = re.sub(r"[^a-zA-Z0-9_-]", "_", f"{clean_pdb or 'target'}_{clean_lig}")[:48]
    af3_local_payload = {
        "name": safe_job_name,
        "modelSeeds": [42],
        "sequences": [
            {"protein": {"id": "A", "sequence": seq}},
            {"ligand": {"id": "B", "smiles": canon_smiles}},
        ],
        "dialect": "alphafold3",
        "version": 1,
    }
    af3_json = json.dumps(af3_local_payload, indent=2)

    return {
        "pdb_id": clean_pdb,
        "target_name": resolved_target,
        "protein_sequence": seq,
        "sequence_length": len(seq),
        "ligand_smiles": canon_smiles,
        "ligand_name": clean_lig,
        "boltz_yaml": boltz_yaml,
        "af3_json": af3_json,
        "engine_licenses": ENGINE_LICENSES,
    }


def _pocket_atom_entry(
    coord: Tuple[float, float, float],
    resname: str,
    resseq: str,
    atom_name: str,
    elem: str,
) -> Dict[str, Any]:
    vdw = _VDW_RADII.get(elem, 1.80)
    is_hydrophobic = elem == "C" and (resname in _HYDROPHOBIC_RES or atom_name not in ("CA", "C"))
    is_donor = elem in ("N", "S") and atom_name not in ("NE2",)
    if resname in ("SER", "THR", "TYR") and atom_name.startswith("O"):
        is_donor = True
    is_acceptor = elem in ("O", "N")
    is_pos = resname in _POS_RES and elem == "N" and atom_name != "N"
    is_neg = resname in _NEG_RES and elem == "O" and atom_name not in ("O",)
    return {
        "coord": coord,
        "residue": f"{resname}{resseq}",
        "atom_name": atom_name,
        "element": elem,
        "vdw": vdw,
        "hydrophobic": is_hydrophobic,
        "donor": is_donor,
        "acceptor": is_acceptor,
        "pos": is_pos,
        "neg": is_neg,
    }


def _parse_complex_records(complex_text: str, complex_format: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse protein ATOM and bound organic HETATM heavy atoms from PDB or mmCIF without BioPython."""
    protein_atoms: List[Dict[str, Any]] = []
    het_groups: Dict[Tuple[str, str, str], List[Dict[str, Any]]] = {}

    fmt = (complex_format or "pdb").strip().lower()
    if fmt == "cif" or "_atom_site." in complex_text:
        lines = complex_text.splitlines()
        cols: List[str] = []
        in_loop = False
        for line in lines:
            s = line.strip()
            if s == "loop_":
                cols = []
                in_loop = True
                continue
            if in_loop and s.startswith("_atom_site."):
                cols.append(s.split(".")[1].strip())
                continue
            if not s or s.startswith("#"):
                if cols and not s:
                    in_loop = False
                continue
            if s.startswith("_"):
                in_loop = False
                continue
            if cols and "group_PDB" in cols:
                toks = s.split()
                if len(toks) < len(cols):
                    continue
                rec_map = {c: toks[i] for i, c in enumerate(cols)}
                group = rec_map.get("group_PDB", "").upper()
                elem = (rec_map.get("type_symbol") or "C").upper()
                if elem == "H":
                    continue
                try:
                    x = float(rec_map["Cartn_x"])
                    y = float(rec_map["Cartn_y"])
                    z = float(rec_map["Cartn_z"])
                except (KeyError, ValueError):
                    continue
                resname = (rec_map.get("label_comp_id") or rec_map.get("auth_comp_id") or "UNK").upper()
                resseq = rec_map.get("label_seq_id") or rec_map.get("auth_seq_id") or "1"
                chain = rec_map.get("label_asym_id") or rec_map.get("auth_asym_id") or "A"
                atom_name = rec_map.get("label_atom_id") or rec_map.get("auth_atom_id") or elem
                entry = _pocket_atom_entry((x, y, z), resname, resseq, atom_name, elem)
                if group == "ATOM":
                    protein_atoms.append(entry)
                elif group == "HETATM" and resname not in _NON_LIGAND_HET:
                    het_groups.setdefault((resname, chain, resseq), []).append(entry)
    else:
        for line in complex_text.splitlines():
            rec = line[:6].strip()
            if rec not in ("ATOM", "HETATM") or len(line) < 54:
                continue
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
            chain = (line[21] if len(line) > 21 else "A").strip() or "A"
            resseq = line[22:26].strip() or "1"
            entry = _pocket_atom_entry((x, y, z), resname, resseq, atom_name, elem)
            if rec == "ATOM":
                protein_atoms.append(entry)
            elif resname not in _NON_LIGAND_HET:
                het_groups.setdefault((resname, chain, resseq), []).append(entry)

    if not protein_atoms:
        raise ValueError("Complex file contains no protein ATOM coordinates.")

    best_lig_atoms: List[Dict[str, Any]] = []
    if het_groups:
        _, best_lig_atoms = max(het_groups.items(), key=lambda kv: len(kv[1]))
    return protein_atoms, best_lig_atoms


def _build_ligand_molblock_from_atoms(lig_atoms: List[Dict[str, Any]], canon_smiles: str) -> str:
    """Fallback RDKit ligand molblock or simple PDB->Mol conversion if needed."""
    try:
        mol = Chem.MolFromSmiles(canon_smiles)
        if mol is not None and len(lig_atoms) >= 3:
            # Generate 3D coords then translate centroid to predicted pocket center
            mol3d = Chem.AddHs(mol)
            from rdkit.Chem import AllChem

            params = AllChem.ETKDGv3()
            params.randomSeed = 42
            if AllChem.EmbedMolecule(mol3d, params) >= 0:
                heavy = Chem.RemoveHs(mol3d)
                conf = heavy.GetConformer(0)
                n_a = heavy.GetNumAtoms()
                cx = sum(a["coord"][0] for a in lig_atoms) / len(lig_atoms)
                cy = sum(a["coord"][1] for a in lig_atoms) / len(lig_atoms)
                cz = sum(a["coord"][2] for a in lig_atoms) / len(lig_atoms)
                mx = sum(conf.GetAtomPosition(i).x for i in range(n_a)) / n_a
                my = sum(conf.GetAtomPosition(i).y for i in range(n_a)) / n_a
                mz = sum(conf.GetAtomPosition(i).z for i in range(n_a)) / n_a
                for i in range(n_a):
                    p = conf.GetAtomPosition(i)
                    conf.SetAtomPosition(i, (p.x - mx + cx, p.y - my + cy, p.z - mz + cz))
                return Chem.MolToMolBlock(heavy)
    except Exception:
        pass
    return ""


def _row_to_cofolding_job(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "engine": str(row["engine"]),
        "license_notice": str(row["license_notice"]),
        "pdb_id": str(row["pdb_id"] or ""),
        "target_name": str(row["target_name"] or ""),
        "protein_sequence": str(row["protein_sequence"] or ""),
        "ligand_smiles": str(row["ligand_smiles"]),
        "ligand_name": str(row["ligand_name"] or ""),
        "status": str(row["status"]),
        "iptm": row["iptm"],
        "plddt": row["plddt"],
        "affinity_pred": row["affinity_pred"],
        "complex_format": str(row["complex_format"] or "cif"),
        "complex_text": str(row["complex_text"] or ""),
        "ligand_molblock": str(row["ligand_molblock"] or ""),
        "pocket_center": json.loads(row["pocket_center_json"] or "[]"),
        "plif": json.loads(row["plif_json"] or "[]"),
        "boltz_yaml": str(row["boltz_yaml"] or ""),
        "af3_json": str(row["af3_json"] or ""),
        "notes": str(row["notes"] or ""),
        "created_at": str(row["created_at"]),
    }


def import_cofolded_complex(
    conn: sqlite3.Connection,
    complex_text: str,
    complex_format: str,
    ligand_smiles: str,
    target_name: str = "",
    engine: str = "boltz2",
    pdb_id: str = "",
    ligand_name: str = "",
    iptm: Optional[float] = None,
    plddt: Optional[float] = None,
    affinity_pred: Optional[float] = None,
    boltz_yaml: str = "",
    af3_json: str = "",
    notes: str = "",
) -> Dict[str, Any]:
    _, canon_smiles, _, _ = standardize_smiles(ligand_smiles)
    fmt = "cif" if ("_atom_site." in complex_text or (complex_format or "").lower() == "cif") else "pdb"
    protein_atoms, lig_atoms = _parse_complex_records(complex_text, fmt)

    pocket_center: List[float] = []
    plif: List[Dict[str, Any]] = []
    if lig_atoms:
        n_l = float(len(lig_atoms))
        cx = sum(a["coord"][0] for a in lig_atoms) / n_l
        cy = sum(a["coord"][1] for a in lig_atoms) / n_l
        cz = sum(a["coord"][2] for a in lig_atoms) / n_l
        pocket_center = [round(cx, 3), round(cy, 3), round(cz, 3)]

        # Filter nearby protein atoms around bound ligand for fast PLIF
        pocket_near = [
            pa
            for pa in protein_atoms
            if (pa["coord"][0] - cx) ** 2 + (pa["coord"][1] - cy) ** 2 + (pa["coord"][2] - cz) ** 2 <= 225.0
        ]
        lig_props = []
        for idx, la in enumerate(lig_atoms):
            sym = la["element"]
            lig_props.append(
                {
                    "idx": idx,
                    "symbol": sym,
                    "vdw": _VDW_RADII.get(sym, 1.85),
                    "hydrophobic": sym == "C" or sym in ("F", "CL", "BR", "I"),
                    "donor": sym in ("N", "O", "S"),
                    "acceptor": sym in ("N", "O"),
                    "pos": sym == "N",
                    "neg": sym == "O",
                }
            )
        plif = _compute_plif([a["coord"] for a in lig_atoms], lig_props, pocket_near)

    clean_eng = (engine or "boltz2").strip().lower()
    lic_notice = ENGINE_LICENSES.get(clean_eng, ENGINE_LICENSES["boltz2"])
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO mollab_cofolding_jobs (
            engine, license_notice, pdb_id, target_name, protein_sequence,
            ligand_smiles, ligand_name, status, iptm, plddt, affinity_pred,
            complex_format, complex_text, ligand_molblock, pocket_center_json,
            plif_json, boltz_yaml, af3_json, notes, created_at
        )
        VALUES (?, ?, ?, ?, '', ?, ?, 'completed', ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)
        """,
        (
            clean_eng,
            lic_notice,
            (pdb_id or "").strip().upper(),
            (target_name or f"Co-Folded Complex ({clean_eng})").strip(),
            canon_smiles,
            (ligand_name or "").strip(),
            iptm,
            plddt,
            affinity_pred,
            fmt,
            complex_text,
            json.dumps(pocket_center),
            json.dumps(plif),
            boltz_yaml,
            af3_json,
            notes,
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM mollab_cofolding_jobs WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_cofolding_job(row)


def find_boltz_executable() -> Optional[str]:
    """Locate boltz CLI or Python entrypoint in isolated backend/.boltz_venv or system PATH."""
    backend_root = Path(__file__).resolve().parent.parent.parent.parent
    if os.name == "nt":
        boltz_py = backend_root / ".boltz_venv" / "Scripts" / "python.exe"
        boltz_pkg = backend_root / ".boltz_venv" / "Lib" / "site-packages" / "boltz" / "main.py"
        if boltz_py.exists() and boltz_pkg.exists():
            return str(boltz_py)
        candidates = [
            backend_root / ".boltz_venv" / "Scripts" / "boltz.exe",
            backend_root / ".boltz_venv" / "Scripts" / "boltz",
        ]
        for cand in candidates:
            if cand.exists() and cand.is_file():
                return str(cand)
    else:
        boltz_cli = backend_root / ".boltz_venv" / "bin" / "boltz"
        if boltz_cli.exists() and boltz_cli.is_file() and os.access(boltz_cli, os.X_OK):
            return str(boltz_cli)
        boltz_py = backend_root / ".boltz_venv" / "bin" / "python"
        if (
            boltz_py.exists()
            and boltz_py.is_file()
            and os.access(boltz_py, os.X_OK)
            and any((backend_root / ".boltz_venv" / "lib").glob("python*/site-packages/boltz/main.py"))
        ):
            return str(boltz_py)
    return shutil.which("boltz")


def run_cofolding_job(
    conn: sqlite3.Connection,
    pdb_id: Optional[str] = None,
    protein_sequence: Optional[str] = None,
    ligand_smiles: str = "",
    ligand_name: str = "",
    target_name: str = "",
    engine: str = "boltz2",
) -> Dict[str, Any]:
    clean_eng = (engine or "boltz2").strip().lower()
    if clean_eng not in ("boltz2", "boltz-api", "af3"):
        clean_eng = "boltz2"

    prep = prepare_cofolding_inputs(
        pdb_id=pdb_id,
        protein_sequence=protein_sequence,
        ligand_smiles=ligand_smiles,
        ligand_name=ligand_name,
        target_name=target_name,
    )
    lic_notice = ENGINE_LICENSES.get(clean_eng, ENGINE_LICENSES["boltz2"])

    # Local Boltz-2 CLI execution if installed
    boltz_bin = find_boltz_executable()
    if clean_eng == "boltz2" and boltz_bin:
        with tempfile.TemporaryDirectory(prefix="mollab_boltz_") as tmpdir:
            yaml_path = Path(tmpdir) / "input.yaml"
            out_dir = Path(tmpdir) / "out"
            yaml_path.write_text(prep["boltz_yaml"], encoding="utf-8")
            cmd_prefix = (
                [boltz_bin, "-m", "boltz.main"]
                if Path(boltz_bin).name.lower().startswith("python")
                else [boltz_bin]
            )
            try:
                proc = subprocess.run(
                    [
                        *cmd_prefix,
                        "predict",
                        str(yaml_path),
                        "--out_dir",
                        str(out_dir),
                        "--use_msa_server",
                        "--accelerator",
                        "gpu",
                        "--num_workers",
                        "0",
                        "--no_kernels",
                        "--output_format",
                        "mmcif",
                    ],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=600,
                )
            except subprocess.TimeoutExpired as exc:
                raise ValueError("Boltz-2 execution timed out after 600s.") from exc

            if proc.returncode != 0:
                err_tail = (proc.stderr or proc.stdout or "").strip()[-600:]
                raise ValueError(f"Boltz-2 execution failed (exit {proc.returncode}): {err_tail}")

            cifs = sorted(out_dir.rglob("*.cif"))
            if not cifs:
                raise ValueError("Boltz-2 completed but produced no output .cif structure.")

            cif_txt = cifs[0].read_text(encoding="utf-8", errors="ignore")
            iptm_v = None
            plddt_v = None
            aff_v = None
            for jf in out_dir.rglob("confidence*.json"):
                try:
                    jd = json.loads(jf.read_text(encoding="utf-8"))
                    iptm_v = jd.get("iptm")
                    plddt_v = jd.get("complex_plddt")
                except Exception:
                    pass
            for af in out_dir.rglob("affinity*.json"):
                try:
                    ad = json.loads(af.read_text(encoding="utf-8"))
                    aff_v = ad.get("affinity_pred_value")
                except Exception:
                    pass
            return import_cofolded_complex(
                conn,
                complex_text=cif_txt,
                complex_format="cif",
                ligand_smiles=prep["ligand_smiles"],
                target_name=prep["target_name"],
                engine="boltz2",
                pdb_id=prep["pdb_id"],
                ligand_name=prep["ligand_name"],
                iptm=iptm_v,
                plddt=plddt_v,
                affinity_pred=aff_v,
                boltz_yaml=prep["boltz_yaml"],
                af3_json=prep["af3_json"],
                notes="Executed locally via Boltz-2 CLI on local GPU.",
            )

    # Prepared export record when local CLI/API isn't configured (honest status, zero fabrication)
    note_msg = (
        "AlphaFold 3 inputs are CC-BY-NC-SA 4.0 (non-commercial) — download JSON and submit to AlphaFold Server, then import resulting .cif here."
        if clean_eng == "af3"
        else "Local 'boltz' CLI / BOLTZ_API_KEY is not installed in backend runtime. Download Boltz-2 YAML above to run locally via `boltz predict input.yaml --use_msa_server`, or import your .cif/.pdb result here."
    )
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO mollab_cofolding_jobs (
            engine, license_notice, pdb_id, target_name, protein_sequence,
            ligand_smiles, ligand_name, status, complex_format,
            boltz_yaml, af3_json, notes, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'prepared_export_ready', 'cif', ?, ?, ?, ?)
        """,
        (
            clean_eng,
            lic_notice,
            prep["pdb_id"],
            prep["target_name"],
            prep["protein_sequence"],
            prep["ligand_smiles"],
            prep["ligand_name"],
            prep["boltz_yaml"],
            prep["af3_json"],
            note_msg,
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM mollab_cofolding_jobs WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_cofolding_job(row)


def list_cofolding_jobs(conn: sqlite3.Connection, limit: int = 20) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM mollab_cofolding_jobs ORDER BY id DESC LIMIT ?",
        (max(1, min(50, int(limit))),),
    ).fetchall()
    return [_row_to_cofolding_job(r) for r in rows]


AGRO_SELECTIVITY_HOMOLOG_PAIRS: List[Dict[str, str]] = [
    {
        "target_pdb_id": "6J63",
        "target_label": "Plant HPPD (HRAC 27)",
        "offtarget_pdb_id": "3ISQ",
        "offtarget_label": "Human HPPD Homolog (Tyrosinemia Risk)",
        "moa_code": "HRAC 27",
        "domain": "agro",
    },
    {
        "target_pdb_id": "4WMZ",
        "target_label": "Fungal CYP51 (FRAC 3)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 (DDI / Endocrine Risk)",
        "moa_code": "FRAC 3",
        "domain": "agro",
    },
    {
        "target_pdb_id": "1QON",
        "target_label": "Insect AChE (IRAC 1A/1B)",
        "offtarget_pdb_id": "4EY7",
        "offtarget_label": "Human AChE Homolog (Mammalian Neurotox)",
        "moa_code": "IRAC 1A/1B",
        "domain": "agro",
    },
    {
        "target_pdb_id": "1YHY",
        "target_label": "Plant ALS / AHAS (HRAC 2)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 Off-Target",
        "moa_code": "HRAC 2",
        "domain": "agro",
    },
    {
        "target_pdb_id": "1SEZ",
        "target_label": "Plant PPO (HRAC 14)",
        "offtarget_pdb_id": "5VA2",
        "offtarget_label": "Human hERG Channel Off-Target",
        "moa_code": "HRAC 14",
        "domain": "agro",
    },
    {
        "target_pdb_id": "2FBW",
        "target_label": "Complex II SDHI (FRAC 7)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 Off-Target",
        "moa_code": "FRAC 7",
        "domain": "agro",
    },
    {
        "target_pdb_id": "1SQB",
        "target_label": "Cytochrome bc1 QoI (FRAC 11)",
        "offtarget_pdb_id": "5VA2",
        "offtarget_label": "Human hERG Channel Off-Target",
        "moa_code": "FRAC 11",
        "domain": "agro",
    },
    {
        "target_pdb_id": "3C79",
        "target_label": "nAChR / AChBP (IRAC 4A)",
        "offtarget_pdb_id": "5VA2",
        "offtarget_label": "Human hERG Channel Off-Target",
        "moa_code": "IRAC 4A",
        "domain": "agro",
    },
    {
        "target_pdb_id": "2P1N",
        "target_label": "TIR1 Auxin Receptor (HRAC 4)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 Off-Target",
        "moa_code": "HRAC 4",
        "domain": "agro",
    },
    {
        "target_pdb_id": "1UYR",
        "target_label": "ACCase CT Domain (HRAC 1)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 Off-Target",
        "moa_code": "HRAC 1",
        "domain": "agro",
    },
]

PHARMA_SELECTIVITY_HOMOLOG_PAIRS: List[Dict[str, str]] = [
    {
        "target_pdb_id": "3LN1",
        "target_label": "COX-2 (Inflammation)",
        "offtarget_pdb_id": "1EQG",
        "offtarget_label": "COX-1 Constitutive Paralog (GI Ulcer Risk)",
        "moa_code": "Pharma · COX-2",
        "domain": "pharma",
    },
    {
        "target_pdb_id": "2V5Z",
        "target_label": "Human MAO-B (Parkinson's CNS)",
        "offtarget_pdb_id": "2Z5X",
        "offtarget_label": "Human MAO-A Paralog (Cheese-Effect Risk)",
        "moa_code": "Pharma · MAO-B",
        "domain": "pharma",
    },
    {
        "target_pdb_id": "1IEP",
        "target_label": "BCR-ABL1 Kinase (Oncology)",
        "offtarget_pdb_id": "5VA2",
        "offtarget_label": "Human hERG Channel (QT Prolongation Risk)",
        "moa_code": "Pharma · ABL1",
        "domain": "pharma",
    },
    {
        "target_pdb_id": "1M17",
        "target_label": "EGFR Kinase (Oncology)",
        "offtarget_pdb_id": "1TQN",
        "offtarget_label": "Human CYP3A4 (Hepatic DDI Risk)",
        "moa_code": "Pharma · EGFR",
        "domain": "pharma",
    },
    {
        "target_pdb_id": "1HCK",
        "target_label": "CDK2 Cell-Cycle Kinase (Ser/Thr)",
        "offtarget_pdb_id": "3BLQ",
        "offtarget_label": "CDK9 P-TEFb Paralog (Transcriptional Toxicity)",
        "moa_code": "Pharma · CDK2/CDK9",
        "domain": "pharma",
    },
    {
        "target_pdb_id": "4MNE",
        "target_label": "BRAF V600E Kinase (Ser/Thr)",
        "offtarget_pdb_id": "5VA2",
        "offtarget_label": "Human hERG K+ Channel (QT Prolongation Risk)",
        "moa_code": "Pharma · BRAF/hERG",
        "domain": "pharma",
    },
]

ALL_SELECTIVITY_HOMOLOG_PAIRS: List[Dict[str, str]] = (
    AGRO_SELECTIVITY_HOMOLOG_PAIRS + PHARMA_SELECTIVITY_HOMOLOG_PAIRS
)
_PAIR_BY_TARGET = {p["target_pdb_id"]: p for p in ALL_SELECTIVITY_HOMOLOG_PAIRS}


def list_selectivity_homolog_pairs() -> List[Dict[str, str]]:
    return [dict(p) for p in ALL_SELECTIVITY_HOMOLOG_PAIRS]


def run_cofolding_selectivity_pair(
    conn: sqlite3.Connection,
    *,
    ligand_smiles: str,
    target_pdb_id: str = "6J63",
    offtarget_pdb_id: Optional[str] = None,
    ligand_name: str = "",
    engine: str = "boltz2",
) -> Dict[str, Any]:
    """Run (or prepare YAML/AF3 when Boltz CLI absent) paired co-folding on Primary Target vs. Human Off-Target Homolog."""
    _, canon_smiles, _, _ = standardize_smiles(ligand_smiles)
    clean_target = (target_pdb_id or "6J63").strip().upper()
    preset = _PAIR_BY_TARGET.get(clean_target)
    clean_off = (offtarget_pdb_id or (preset["offtarget_pdb_id"] if preset else "1TQN")).strip().upper()

    target_job = run_cofolding_job(
        conn,
        pdb_id=clean_target,
        ligand_smiles=canon_smiles,
        ligand_name=ligand_name,
        target_name=preset["target_label"] if preset else "",
        engine=engine,
    )
    offtarget_job = run_cofolding_job(
        conn,
        pdb_id=clean_off,
        ligand_smiles=canon_smiles,
        ligand_name=ligand_name,
        target_name=preset["offtarget_label"] if (preset and clean_off == preset["offtarget_pdb_id"]) else "",
        engine=engine,
    )

    t_iptm = target_job.get("iptm")
    o_iptm = offtarget_job.get("iptm")
    delta_iptm = round(float(t_iptm) - float(o_iptm), 3) if (t_iptm is not None and o_iptm is not None) else None

    t_aff = target_job.get("affinity_pred")
    o_aff = offtarget_job.get("affinity_pred")
    delta_aff = round(float(t_aff) - float(o_aff), 3) if (t_aff is not None and o_aff is not None) else None

    if target_job.get("status") == "completed" and offtarget_job.get("status") == "completed":
        if delta_iptm is not None:
            if delta_iptm >= 0.12:
                verdict = "Target-Selective"
            elif delta_iptm >= 0.02:
                verdict = "Marginal Selectivity"
            else:
                verdict = "Off-Target Risk"
        elif delta_aff is not None:
            verdict = "Target-Selective" if delta_aff <= -0.5 else "Marginal Selectivity" if delta_aff <= 0.2 else "Off-Target Risk"
        else:
            verdict = "Completed (Check 3D Complex)"
    else:
        verdict = "Export Ready (Run Boltz-2 CLI)"

    return {
        "ligand_smiles": canon_smiles,
        "ligand_name": ligand_name or "Candidate",
        "target_pdb_id": clean_target,
        "offtarget_pdb_id": clean_off,
        "delta_iptm": delta_iptm,
        "delta_affinity_pred": delta_aff,
        "selectivity_verdict": verdict,
        "target_job": target_job,
        "offtarget_job": offtarget_job,
    }

