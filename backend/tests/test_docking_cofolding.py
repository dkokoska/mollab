import io
import json
from pathlib import Path
import sys
from unittest.mock import MagicMock
import zipfile

from fastapi.testclient import TestClient
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import main
from app.apps.mollab import (
    admet,
    ai_copilot,
    cofolding,
    db as mollab_db,
    docking,
    external,
    gpu_models,
    literature,
    memory,
    optimizer,
    retrosynthesis,
    triage,
)
from app.core import database, llm

from conftest import FAKE_CAFFEINE_ADMET


def test_mollab_agro_docking_compare_and_cache_ops(mollab_client, monkeypatch):
    from app.apps.mollab import docking

    _, _, client, _ = mollab_client

    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   LEU A 100       0.000   0.000   4.200  1.00 20.00           N",
            "ATOM      2  CA  LEU A 100       1.400   0.000   4.200  1.00 20.00           C",
            "ATOM      3  CB  LEU A 100       2.100   1.200   4.800  1.00 20.00           C",
            "ATOM      4  O   SER A 101      -3.800   0.500   1.200  1.00 20.00           O",
            "ATOM      5  OG  SER A 101      -4.200   1.800   1.500  1.00 20.00           O",
            "ATOM      6  NH1 ARG A 102       4.500  -2.200  -1.800  1.00 20.00           N",
            "ATOM      7  CZ  PHE A 103       0.500   4.100  -2.100  1.00 20.00           C",
            "ATOM      8  OD1 ASP A 104      -1.200  -4.000   2.000  1.00 20.00           O",
            "HETATM    9  C1  CEL A 200       0.000   0.000   1.000  1.00 20.00           C",
            "END",
        ]
    )
    monkeypatch.setattr(docking, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    r_tgts = client.get("/api/mollab/docking/targets")
    assert r_tgts.status_code == 200, r_tgts.text
    targets = {t["pdb_id"]: t for t in r_tgts.json()}
    for agro_id in ("6J63", "1YHY", "1SEZ", "1G6S", "2FBW"):
        assert agro_id in targets
        assert targets[agro_id]["domain"] == "agro"
    assert targets["3LN1"]["domain"] == "pharma"

    r_sel = client.post(
        "/api/mollab/docking/selectivity",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "domain_profile": "agro_herbicide",
            "conformer_count": 4,
        },
    )
    assert r_sel.status_code == 200, r_sel.text
    sel = r_sel.json()
    assert len(sel["results"]) == 8
    sel_ids = {item["pdb_id"] for item in sel["results"]}
    assert {"6J63", "1YHY", "1SEZ", "1G6S", "2FBW", "5VA2", "1TQN", "3LN1"}.issubset(sel_ids)

    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
                {"name": "4-Nitrophenol", "smiles": "O=[N+]([O-])c1ccc(O)cc1"},
            ],
            "reference_index": 0,
            "include_admet": False,
            "include_pbpk": False,
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    rows = {r["name"]: r for r in r_cmp.json()["rows"]}
    for nm in ("2,4-D", "4-Nitrophenol"):
        agro = rows[nm]["agro"]
        assert agro is not None
        assert "herbicide_score" in agro
        assert "mobility_class" in agro
        assert "log_koc" in agro
        assert "log_bcf" in agro
    assert rows["4-Nitrophenol"]["high_alerts_count"] >= 1
    assert len(rows["4-Nitrophenol"]["alert_tags"]) >= 1

    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200, r_stats.text
    stats = r_stats.json()
    assert stats["total_cache_entries"] >= 1
    assert len(stats["categories"]) >= 1
    assert isinstance(stats["table_counts"], dict)

    r_clr = client.delete("/api/mollab/cache?category=all")
    assert r_clr.status_code == 200, r_clr.text
    assert r_clr.json()["deleted_count"] >= 1

    r_stats_after = client.get("/api/mollab/cache/stats")
    assert r_stats_after.status_code == 200, r_stats_after.text
    assert r_stats_after.json()["total_cache_entries"] == 0


def test_mollab_docking_numpy_fallback_without_torch(mollab_client, monkeypatch):
    from app.apps.mollab import docking

    _, _, client, _ = mollab_client

    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   LEU A 100       0.000   0.000   4.200  1.00 20.00           N",
            "ATOM      2  CA  LEU A 100       1.400   0.000   4.200  1.00 20.00           C",
            "ATOM      3  CB  LEU A 100       2.100   1.200   4.800  1.00 20.00           C",
            "ATOM      4  O   SER A 101      -3.800   0.500   1.200  1.00 20.00           O",
            "ATOM      5  OG  SER A 101      -4.200   1.800   1.500  1.00 20.00           O",
            "ATOM      6  NH1 ARG A 102       4.500  -2.200  -1.800  1.00 20.00           N",
            "ATOM      7  CZ  PHE A 103       0.500   4.100  -2.100  1.00 20.00           C",
            "ATOM      8  OD1 ASP A 104      -1.200  -4.000   2.000  1.00 20.00           O",
            "HETATM    9  C1  CEL A 200       0.000   0.000   1.000  1.00 20.00           C",
            "END",
        ]
    )
    monkeypatch.setattr(docking, "_try_import_torch", lambda: None)
    monkeypatch.setattr(docking, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    r_dock = client.post(
        "/api/mollab/docking/run",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "pdb_id": "3LN1", "num_poses": 3, "conformer_count": 4},
    )
    assert r_dock.status_code == 200, r_dock.text
    dk = r_dock.json()
    assert "NumPy-Vina" in dk["engine"]
    assert dk["device"] == "cpu (numpy)"
    assert len(dk["poses"]) >= 1
    assert "V2000" in dk["poses"][0]["molblock"]
    assert dk["poses"][0]["affinity_kcal_mol"] <= 5.0

    r_sel = client.post(
        "/api/mollab/docking/selectivity",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "domain_profile": "agro_herbicide",
            "conformer_count": 4,
            "force": True,
        },
    )
    assert r_sel.status_code == 200, r_sel.text
    sel = r_sel.json()
    assert sel["device"] == "cpu (numpy)"
    assert len(sel["results"]) == 8
    assert any(r.get("best_affinity_kcal_mol") is not None and r.get("error") is None for r in sel["results"])


def test_phase2_docking_expanded_targets_and_mutant_ddg(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client

    r_tgts = client.get("/api/mollab/docking/targets")
    assert r_tgts.status_code == 200, r_tgts.text
    pdb_ids = {t["pdb_id"] for t in r_tgts.json()}
    for new_pid in ("2P1N", "1UYR", "1SQB", "4WMZ", "3C79", "1QON"):
        assert new_pid in pdb_ids

    # Synthetic ALS pocket containing PRO197 and TRP574 right next to bound inhibitor site
    synthetic_als_pdb = "\n".join(
        [
            "ATOM      1  N   PRO A 197       1.000   1.000   2.000  1.00 20.00           N",
            "ATOM      2  CA  PRO A 197       2.100   1.000   2.000  1.00 20.00           C",
            "ATOM      3  CB  PRO A 197       2.800   0.200   1.200  1.00 20.00           C",
            "ATOM      4  C   PRO A 197       2.400   2.400   2.400  1.00 20.00           C",
            "ATOM      5  O   PRO A 197       1.800   3.200   1.800  1.00 20.00           O",
            "ATOM      6  N   TRP A 574      -2.200   1.500   0.000  1.00 20.00           N",
            "ATOM      7  CA  TRP A 574      -1.500   0.500   0.600  1.00 20.00           C",
            "ATOM      8  CB  TRP A 574      -0.800  -0.200  -0.300  1.00 20.00           C",
            "ATOM      9  CE2 TRP A 574       0.200  -1.400  -0.800  1.00 20.00           C",
            "ATOM     10  CZ2 TRP A 574       0.800  -2.200  -1.200  1.00 20.00           C",
            "ATOM     11  O   SER A 200       3.500  -3.000   1.500  1.00 20.00           O",
            "ATOM     12  OG  SER A 200       4.100  -1.900   1.200  1.00 20.00           O",
            "HETATM   13  C1  1MM A 900       0.000   0.000   0.000  1.00 20.00           C",
            "END",
        ]
    )
    monkeypatch.setattr(docking, "fetch_pdb_text", lambda _pid: synthetic_als_pdb)

    r_scan = client.post(
        "/api/mollab/docking/resistance-scan",
        json={
            "smiles": "O=C(O)c1ccccc1",
            "pdb_id": "1YHY",
            "conformer_count": 4,
            "box_size": 20.0,
            "force": True,
        },
    )
    assert r_scan.status_code == 200, r_scan.text
    sc = r_scan.json()
    assert sc["pdb_id"] == "1YHY"
    assert isinstance(sc["wt_affinity_kcal_mol"], float)
    assert 0.0 <= sc["tsr_resilience_score"] <= 100.0
    assert len(sc["mutants"]) >= 2
    by_mut = {m["mutation"]: m for m in sc["mutants"]}
    assert by_mut["Pro197Ser"]["in_pocket"] is True
    assert by_mut["Trp574Leu"]["in_pocket"] is True
    assert by_mut["Pro197Ser"]["verdict"] in ("Resistance-Breaking", "Moderate Shift", "Resistance-Vulnerable")
    assert round(by_mut["Pro197Ser"]["mutant_affinity_kcal_mol"] - sc["wt_affinity_kcal_mol"], 2) == by_mut["Pro197Ser"]["delta_delta_g"]


def test_phase2_chembl_cross_species_selectivity(mollab_client, monkeypatch):
    from app.apps.mollab import target_selectivity

    _, _, client, _ = mollab_client

    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    def fake_get(url, params=None, headers=None, timeout=10):
        if "/similarity/" in url:
            return FakeResp(
                200,
                {
                    "molecules": [
                        {"molecule_chembl_id": "CHEMBL101", "pref_name": "Mesotrione", "similarity": "88.0"}
                    ]
                },
            )
        if "/target/search" in url:
            return FakeResp(
                200,
                {
                    "targets": [
                        {
                            "target_chembl_id": "CHEMBL_PLANT_HPPD",
                            "organism": "Arabidopsis thaliana",
                            "pref_name": "4-hydroxyphenylpyruvate dioxygenase",
                        },
                        {
                            "target_chembl_id": "CHEMBL_HUMAN_HPPD",
                            "organism": "Homo sapiens",
                            "pref_name": "4-hydroxyphenylpyruvate dioxygenase",
                        },
                    ]
                },
            )
        if "/activity.json" in url:
            tid = (params or {}).get("target_chembl_id")
            if tid == "CHEMBL_PLANT_HPPD":
                return FakeResp(
                    200,
                    {
                        "activities": [
                            {"molecule_chembl_id": "CHEMBL101", "standard_value": "12", "standard_units": "nM"},
                            {"molecule_chembl_id": "CHEMBL101", "standard_value": "18", "standard_units": "nM"},
                        ]
                    },
                )
            return FakeResp(
                200,
                {
                    "activities": [
                        {"molecule_chembl_id": "CHEMBL101", "standard_value": "3000", "standard_units": "nM"},
                    ]
                },
            )
        return FakeResp(404, {})

    monkeypatch.setattr(target_selectivity.requests, "get", fake_get)

    r_sel = client.post(
        "/api/mollab/moa/selectivity",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "moa_code": "HRAC 27",
            "force": True,
        },
    )
    assert r_sel.status_code == 200, r_sel.text
    sel = r_sel.json()
    assert sel["moa_code"] == "HRAC 27"
    assert sel["matched_analogs_count"] == 1
    assert len(sel["species_rows"]) == 2
    assert sel["selectivity_ratio"] == 200.0
    assert "Favorable" in sel["selectivity_band"]
    groups = {r["species_group"]: r for r in sel["species_rows"]}
    assert groups["Target Pest / Plant"]["median_ic50_nm"] == 15.0
    assert groups["Mammalian / Human"]["median_ic50_nm"] == 3000.0


def test_phase3_cofolding_selectivity_pair(mollab_client, monkeypatch):
    from app.apps.mollab import cofolding

    _, _, client, _ = mollab_client

    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   ALA A   1       1.000   1.000   1.000  1.00 20.00           N",
            "ATOM      2  CA  ALA A   1       2.000   1.000   1.000  1.00 20.00           C",
            "ATOM      3  CA  GLY A   2       3.500   1.500   1.200  1.00 20.00           C",
            "ATOM      4  CA  SER A   3       5.000   2.000   1.500  1.00 20.00           C",
            "ATOM      5  CA  LEU A   4       6.500   2.500   1.800  1.00 20.00           C",
            "ATOM      6  CA  PHE A   5       8.000   3.000   2.100  1.00 20.00           C",
            "ATOM      7  CA  VAL A   6       9.500   3.500   2.400  1.00 20.00           C",
            "ATOM      8  CA  TRP A   7      11.000   4.000   2.700  1.00 20.00           C",
            "ATOM      9  CA  HIS A   8      12.500   4.500   3.000  1.00 20.00           C",
            "ATOM     10  CA  TYR A   9      14.000   5.000   3.300  1.00 20.00           C",
            "ATOM     11  CA  ARG A  10      15.500   5.500   3.600  1.00 20.00           C",
            "END",
        ]
    )
    monkeypatch.setattr(cofolding, "fetch_pdb_text", lambda _pid: synthetic_pdb)
    monkeypatch.setattr(cofolding, "find_boltz_executable", lambda: None)

    r_pairs = client.get("/api/mollab/cofolding/selectivity-pairs")
    assert r_pairs.status_code == 200, r_pairs.text
    assert len(r_pairs.json()) >= 6

    r_prep = client.post(
        "/api/mollab/cofolding/selectivity-pair",
        json={
            "ligand_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "ligand_name": "Mesotrione",
            "target_pdb_id": "6J63",
            "engine": "boltz2",
        },
    )
    assert r_prep.status_code == 200, r_prep.text
    pr = r_prep.json()
    assert pr["target_pdb_id"] == "6J63"
    assert pr["offtarget_pdb_id"] == "3ISQ"
    assert pr["selectivity_verdict"] == "Export Ready (Run Boltz-2 CLI)"
    assert pr["target_job"]["status"] == "prepared_export_ready"
    assert pr["offtarget_job"]["status"] == "prepared_export_ready"

    # Mock completed Boltz jobs to verify Target-Selective margin calculation
    def fake_run_job(conn, **kwargs):
        pid = kwargs.get("pdb_id")
        is_target = pid == "6J63"
        return {
            "id": 101 if is_target else 102,
            "engine": "boltz2",
            "license_notice": "MIT",
            "pdb_id": pid,
            "target_name": "Plant HPPD" if is_target else "Human HPPD",
            "protein_sequence": "AGSLFVWHYR",
            "ligand_smiles": kwargs["ligand_smiles"],
            "ligand_name": kwargs.get("ligand_name") or "Mesotrione",
            "status": "completed",
            "iptm": 0.89 if is_target else 0.62,
            "plddt": 91.2 if is_target else 82.5,
            "affinity_pred": -8.4 if is_target else -5.1,
            "complex_format": "cif",
            "complex_text": "",
            "ligand_molblock": "",
            "pocket_center": [],
            "plif": [],
            "boltz_yaml": "",
            "af3_json": "",
            "notes": "mock",
            "created_at": "2026-12-11T00:00:00Z",
        }

    monkeypatch.setattr(cofolding, "run_cofolding_job", fake_run_job)
    r_done = client.post(
        "/api/mollab/cofolding/selectivity-pair",
        json={
            "ligand_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "ligand_name": "Mesotrione",
            "target_pdb_id": "6J63",
            "engine": "boltz2",
        },
    )
    assert r_done.status_code == 200, r_done.text
    dn = r_done.json()
    assert dn["delta_iptm"] == 0.27
    assert dn["delta_affinity_pred"] == -3.3
    assert dn["selectivity_verdict"] == "Target-Selective"


def test_docking_phase2_2d_interaction_graph_and_batch_compare(mollab_client, monkeypatch):
    from app.apps.mollab import docking as docking_mod

    _core_db, _mol_db, client, _fake_model = mollab_client

    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   HIS A 226       0.000   0.000   3.800  1.00 20.00           N",
            "ATOM      2  CA  HIS A 226       1.400   0.000   3.800  1.00 20.00           C",
            "ATOM      3  NE2 HIS A 226       2.000   1.200   3.200  1.00 20.00           N",
            "ATOM      4  O   SER A 267      -3.500   0.500   1.400  1.00 20.00           O",
            "ATOM      5  OG  SER A 267      -4.100   1.700   1.600  1.00 20.00           O",
            "ATOM      6  CZ  PHE A 381       0.500   4.100  -2.000  1.00 20.00           C",
            "ATOM      7  NH1 ARG A 391       4.400  -2.100  -1.700  1.00 20.00           N",
            "HETATM    8 FE   FE  A 401       0.200   0.400   1.200  1.00 20.00          FE",
            "HETATM    9  C1  NTD A 500       0.100   0.100   0.800  1.00 20.00           C",
            "HETATM   10  O1  NTD A 500       0.300   0.500   1.500  1.00 20.00           O",
            "END",
        ]
    )
    monkeypatch.setattr(docking_mod, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    mesotrione = "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"
    sulcotrione = "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1"

    # 1. Fresh single-ligand dock includes normalized 2D atom/bond graph + native/metal metadata
    r_dock = client.post(
        "/api/mollab/docking/run",
        json={
            "smiles": mesotrione,
            "pdb_id": "6J63",
            "num_poses": 2,
            "conformer_count": 3,
            "force": True,
        },
    )
    assert r_dock.status_code == 200, r_dock.text
    d = r_dock.json()
    assert d["ligand_2d"] is not None
    atoms = d["ligand_2d"]["atoms"]
    bonds = d["ligand_2d"]["bonds"]
    assert len(atoms) >= 15
    assert len(bonds) >= 15
    assert all(0.0 <= a["x"] <= 1.0 and 0.0 <= a["y"] <= 1.0 for a in atoms)
    assert atoms[0]["label"].endswith("1")
    assert d["metal_present"] is not None and "FE" in d["metal_present"]

    # 2. Cached dock still preserves ligand_2d
    r_cached = client.post(
        "/api/mollab/docking/run",
        json={
            "smiles": mesotrione,
            "pdb_id": "6J63",
            "num_poses": 2,
            "conformer_count": 3,
            "force": False,
        },
    )
    assert r_cached.status_code == 200, r_cached.text
    dc = r_cached.json()
    assert dc["cached"] is True
    assert dc["ligand_2d"] is not None and len(dc["ligand_2d"]["atoms"]) == len(atoms)

    # 3. Pocket analog batch-dock comparison
    r_batch = client.post(
        "/api/mollab/docking/batch",
        json={
            "pdb_id": "6J63",
            "conformer_count": 3,
            "items": [
                {"smiles": mesotrione, "name": "Mesotrione"},
                {"smiles": sulcotrione, "name": "Sulcotrione"},
            ],
        },
    )
    assert r_batch.status_code == 200, r_batch.text
    batch = r_batch.json()
    assert batch["pdb_id"] == "6J63"
    assert len(batch["rows"]) == 2
    assert batch["rows"][0]["rank"] == 1
    assert batch["rows"][0]["delta_vs_best_kcal_mol"] == 0.0
    assert "<svg" in batch["rows"][0]["svg"]
    assert batch["layperson_summary"]
    assert batch["chemist_summary"]



def test_parse_pdb_pocket_lru_cache_and_mutation_isolation():
    pdb_text = "\n".join(
        [
            "ATOM      1  N   GLY A   1      10.000  10.000  10.000  1.00 20.00           N",
            "ATOM      2  CA  GLY A   1      11.200  10.100  10.200  1.00 20.00           C",
            "ATOM      3  C   ALA A   2      12.400  10.300  10.400  1.00 20.00           C",
            "ATOM      4  O   ALA A   2      13.100  10.500  10.800  1.00 20.00           O",
            "ATOM      5  CB  PHE A   3      11.500  11.200  11.400  1.00 20.00           C",
            "ATOM      6  NZ  LYS A   4      12.000  12.000  12.000  1.00 20.00           N",
            "HETATM    7  C1  LIG A 101      11.600  10.700  10.800  1.00 20.00           C",
            "END",
        ]
    )
    docking._parse_pdb_pocket_cached.cache_clear()
    first = docking.parse_pdb_pocket(pdb_text, ligand_resname="LIG", box_size=22.0)
    info1 = docking._parse_pdb_pocket_cached.cache_info()
    assert info1.misses == 1 and info1.hits == 0

    # Mutate returned structures to confirm defensive copy isolation from LRU cache.
    orig_res = first["pocket_atoms"][0]["residue"]
    orig_cx = first["center"][0]
    first["pocket_atoms"][0]["residue"] = "MUTATED_RES"
    first["center"][0] = 999.0

    second = docking.parse_pdb_pocket(pdb_text, ligand_resname="LIG", box_size=22.0)
    info2 = docking._parse_pdb_pocket_cached.cache_info()
    assert info2.hits == 1 and info2.misses == 1
    assert second["pocket_atoms"][0]["residue"] == orig_res
    assert second["center"][0] == orig_cx



def test_blind_pocket_finder_voronoi_detection_and_docking_handoff(mollab_client, monkeypatch):
    from app.apps.mollab import docking as docking_mod

    _, _, client, _ = mollab_client

    # Build a synthetic multi-cavity 3D protein box around (10, 10, 10) + native HETATM ligand NTD
    atom_lines = []
    idx = 1
    # Ring/cage of receptor residues forming an enclosed pocket around (10, 10, 10)
    cage_pts = [
        ("HIS", 226, "NE2", "N", 6.0, 10.0, 10.0),
        ("PHE", 381, "CZ", "C", 14.0, 10.0, 10.0),
        ("GLN", 307, "OE1", "O", 10.0, 6.0, 10.0),
        ("SER", 267, "OG", "O", 10.0, 14.0, 10.0),
        ("LEU", 265, "CD1", "C", 10.0, 10.0, 6.0),
        ("ALA", 270, "CB", "C", 10.0, 10.0, 14.0),
        ("VAL", 271, "CG1", "C", 7.0, 7.0, 7.0),
        ("ILE", 272, "CD1", "C", 13.0, 13.0, 13.0),
        ("TRP", 275, "CH2", "C", 7.0, 13.0, 10.0),
        ("TYR", 276, "OH", "O", 13.0, 7.0, 10.0),
        ("PRO", 280, "CG", "C", 10.0, 7.0, 13.0),
        ("MET", 282, "CE", "C", 10.0, 13.0, 7.0),
        # Distal second cavity shell around (24, 10, 10)
        ("GLU", 410, "OE1", "O", 20.0, 10.0, 10.0),
        ("ARG", 411, "NH1", "N", 28.0, 10.0, 10.0),
        ("LEU", 412, "CD1", "C", 24.0, 6.0, 10.0),
        ("VAL", 413, "CG1", "C", 24.0, 14.0, 10.0),
        ("PHE", 414, "CZ", "C", 24.0, 10.0, 6.0),
        ("THR", 415, "OG1", "O", 24.0, 10.0, 14.0),
    ]
    for resn, resseq, aname, elem, x, y, z in cage_pts:
        atom_lines.append(
            f"ATOM  {idx:5d}  {aname:<3s} {resn:3s} A{resseq:4d}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00 20.00          {elem:>2s}"
        )
        idx += 1
    atom_lines.append(
        f"HETATM{idx:5d}  FE  FE  A 501    {8.2:8.3f}{10.0:8.3f}{10.0:8.3f}  1.00 20.00          FE"
    )
    idx += 1
    for j in range(8):
        atom_lines.append(
            f"HETATM{idx:5d}  C{j+1:<2d} NTD A 601    {9.2 + (j % 3) * 0.6:8.3f}{9.5 + (j // 3) * 0.5:8.3f}{10.0:8.3f}  1.00 20.00           C"
        )
        idx += 1
    atom_lines.append("END")
    synthetic_pdb = "\n".join(atom_lines)

    monkeypatch.setattr(docking_mod, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    resp = client.post(
        "/api/mollab/docking/pockets/detect",
        json={"pdb_id": "6J63", "max_pockets": 5, "min_spheres": 3},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pdb_id"] == "6J63"
    assert len(data["pockets"]) >= 1
    top_pk = data["pockets"][0]
    assert top_pk["pocket_id"] == "P1"
    assert 0.0 <= top_pk["druggability_score"] <= 100.0
    assert top_pk["volume_a3"] > 0.0
    assert len(top_pk["spheres"]) >= 1
    assert len(top_pk["center"]) == 3

    # Verify custom center handoff works directly in /docking/run
    dock_resp = client.post(
        "/api/mollab/docking/run",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "pdb_id": "6J63",
            "num_poses": 2,
            "conformer_count": 3,
            "box_size": 22.0,
            "center": top_pk["center"],
        },
    )
    assert dock_resp.status_code == 200, dock_resp.text
    dock_data = dock_resp.json()
    assert len(dock_data["poses"]) >= 1


def test_pharmacophore_extract_and_kabsch_scaffold_hop_screen(mollab_client):
    _, _, client, _ = mollab_client

    mesotrione_smi = "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"
    ext_resp = client.post(
        "/api/mollab/pharmacophore/extract",
        json={"smiles": mesotrione_smi, "name": "Mesotrione"},
    )
    assert ext_resp.status_code == 200, ext_resp.text
    ext = ext_resp.json()
    assert ext["source"] == "etkdg_conformer"
    assert len(ext["features"]) >= 4
    assert "V2000" in ext["molblock"]

    screen_resp = client.post(
        "/api/mollab/pharmacophore/screen",
        json={
            "query_smiles": ext["smiles"],
            "features": ext["features"][:5],
            "pool_source": "custom",
            "custom_items": [
                {"name": "Mesotrione", "smiles": mesotrione_smi},
                {"name": "Sulcotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1"},
                {"name": "Isoxaflutole", "smiles": "CS(=O)(=O)c1ccc(C(=O)c2conc2C2CC2)c(C(F)(F)F)c1"},
                {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
            ],
            "tolerance_a": 2.0,
            "max_hits": 10,
        },
    )
    assert screen_resp.status_code == 200, screen_resp.text
    scr = screen_resp.json()
    assert scr["evaluated_count"] == 4
    assert len(scr["hits"]) >= 2
    by_name = {h["name"]: h for h in scr["hits"]}
    assert "Mesotrione" in by_name
    assert by_name["Mesotrione"]["rmsd_angstrom"] <= 0.1
    assert "V2000" in by_name["Mesotrione"]["aligned_molblock"]
    assert any(h["tanimoto_2d"] < 0.85 for h in scr["hits"])


def test_openmm_pose_stability_md(mollab_client):
    from rdkit import Chem
    from rdkit.Chem import AllChem

    _, _, client, _ = mollab_client

    st_resp = client.get("/api/mollab/docking/md-status")
    assert st_resp.status_code == 200, st_resp.text
    st = st_resp.json()
    assert isinstance(st["available"], bool)
    assert "available_platforms" in st
    if not st["available"]:
        assert st["active_platform"] is None
        pytest.skip(f"OpenMM not installed in this environment: {st.get('note', '')}")
    assert st["active_platform"] in ("CUDA", "OpenCL", "CPU", "Reference")

    pdb_text = "\n".join(
        [
            "ATOM      1  N   HIS A 226       4.500   0.000   0.000  1.00 20.00           N",
            "ATOM      2  CA  HIS A 226       4.800   1.200   0.000  1.00 20.00           C",
            "ATOM      3  NE2 HIS A 226       3.200   0.800   0.500  1.00 20.00           N",
            "ATOM      4  N   PHE A 381      -4.500   1.000   1.200  1.00 20.00           N",
            "ATOM      5  CA  PHE A 381      -4.800   2.200   1.400  1.00 20.00           C",
            "ATOM      6  CZ  PHE A 381      -3.400   0.600   0.800  1.00 20.00           C",
            "ATOM      7  CA  GLN A 307       0.500  -4.200   0.400  1.00 20.00           C",
            "ATOM      8  OE1 GLN A 307       0.200  -3.200   0.300  1.00 20.00           O",
            "ATOM      9  CA  VAL A 269       1.200   4.200  -1.500  1.00 20.00           C",
            "ATOM     10  CG1 VAL A 269       0.800   3.500  -0.800  1.00 20.00           C",
            "HETATM   11 FE    FE A 501       2.200   0.000   0.000  1.00 20.00          FE",
            "END",
        ]
    )

    mol = Chem.AddHs(Chem.MolFromSmiles("O=C(O)COc1ccc(Cl)cc1Cl"))
    AllChem.EmbedMolecule(mol, AllChem.ETKDGv3())
    mb = Chem.MolToMolBlock(Chem.RemoveHs(mol))

    md_resp = client.post(
        "/api/mollab/docking/md-stability",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "pdb_id": "6J63",
            "ligand_molblock": mb,
            "ligand_name": "2,4-D",
            "duration_ps": 10.0,
            "n_frames": 10,
            "center": [0.0, 0.0, 0.0],
            "pdb_text": pdb_text,
        },
    )
    assert md_resp.status_code == 200, md_resp.text
    md = md_resp.json()
    assert md["n_frames"] == 10
    assert len(md["trajectory_molblocks"]) == 10
    assert len(md["frames"]) == 10
    assert "V2000" in md["trajectory_molblocks"][0]
    assert md["mean_rmsd_a"] >= 0.0
    assert md["settle_shift_a"] >= 0.0
    assert md["thermal_fluctuation_a"] >= 0.0
    assert md["verdict"] in ("Locked In", "Settled & Stable", "Breathing", "Unstable / Drifting")
    assert 0.0 <= md["stability_score"] <= 100.0
    assert len(md["contact_occupancy"]) >= 1

    # Regression check for linear sp nitrile group (Azoxystrobin C#N) without NaN divergence
    azo_smi = "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1"
    azo_mol = Chem.AddHs(Chem.MolFromSmiles(azo_smi))
    AllChem.EmbedMolecule(azo_mol, AllChem.ETKDGv3())
    azo_mb = Chem.MolToMolBlock(Chem.RemoveHs(azo_mol))
    azo_resp = client.post(
        "/api/mollab/docking/md-stability",
        json={
            "smiles": azo_smi,
            "pdb_id": "1SQB",
            "ligand_molblock": azo_mb,
            "ligand_name": "Azoxystrobin",
            "duration_ps": 10.0,
            "n_frames": 8,
            "center": [0.0, 0.0, 0.0],
            "pdb_text": pdb_text,
        },
    )
    assert azo_resp.status_code == 200, azo_resp.text
    assert len(azo_resp.json()["trajectory_molblocks"]) == 8


def test_gnina_3d_cnn_pose_rescoring_and_decoy_discrimination(mollab_client, monkeypatch):
    import numpy as np
    from app.apps.mollab import docking as docking_mod
    from app.apps.mollab.cnn_rescorer import rescore_poses_3d_cnn

    _, _, client, _ = mollab_client

    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   HIS A 226       0.000   0.000   3.800  1.00 20.00           N",
            "ATOM      2  CA  HIS A 226       1.400   0.000   3.800  1.00 20.00           C",
            "ATOM      3  NE2 HIS A 226       2.000   1.200   3.200  1.00 20.00           N",
            "ATOM      4  O   SER A 267      -3.500   0.500   1.400  1.00 20.00           O",
            "ATOM      5  OG  SER A 267      -4.100   1.700   1.600  1.00 20.00           O",
            "ATOM      6  CZ  PHE A 381       0.500   4.100  -2.000  1.00 20.00           C",
            "ATOM      7  NH1 ARG A 391       4.400  -2.100  -1.700  1.00 20.00           N",
            "HETATM    8 FE   FE  A 401       0.200   0.400   1.200  1.00 20.00          FE",
            "HETATM    9  C1  NTD A 500       0.100   0.100   0.800  1.00 20.00           C",
            "HETATM   10  O1  NTD A 500       0.300   0.500   1.500  1.00 20.00           O",
            "END",
        ]
    )
    monkeypatch.setattr(docking_mod, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    # 1. Single-ligand docking endpoint includes full 3D-CNN pose rescoring + consensus metadata
    dock_resp = client.post(
        "/api/mollab/docking/run",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "pdb_id": "6J63",
            "num_poses": 3,
            "conformer_count": 4,
            "force": True,
        },
    )
    assert dock_resp.status_code == 200, dock_resp.text
    dk = dock_resp.json()
    assert dk["cnn_engine"].startswith("Gnina-3D-CNN")
    assert dk["vina_cnn_agreement"]
    assert dk["consensus_top_pose_rank"] is not None
    assert len(dk["poses"]) >= 1
    for p in dk["poses"]:
        assert 0.0 <= p["cnn_pose_score"] <= 1.0
        assert 2.5 <= p["cnn_affinity_pkd"] <= 11.4
        assert 0.0 <= p["consensus_score"] <= 100.0
        assert p["cnn_rank"] >= 1
        assert p["consensus_rank"] >= 1
        assert "pocket_burial" in p["cnn_channels"]
        assert "steric_clash" in p["cnn_channels"]

    # 2. Synthetic decoy & clash discrimination on both PyTorch and NumPy/SciPy fallback paths
    pocket_atoms = []
    # Enclosed aromatic/polar/hydrophobic cavity around origin (distance ~3.5-5.0 A)
    cage_defs = [
        ("HIS226", "NE2", "N", (3.1, 0.0, 0.0), False, True, True, True, False),
        ("SER267", "OG", "O", (0.0, 3.0, 0.0), False, True, True, False, False),
        ("GLN307", "OE1", "O", (-2.9, 1.0, 0.4), False, False, True, False, False),
        ("PHE381", "CZ", "C", (-3.6, -0.3, 0.0), True, False, False, False, False),
        ("PHE381", "CE1", "C", (-3.8, -1.2, 0.8), True, False, False, False, False),
        ("PHE381", "CE2", "C", (-3.8, 0.6, -0.8), True, False, False, False, False),
        ("TRP275", "CH2", "C", (0.2, -3.7, 0.2), True, False, False, False, False),
        ("TRP275", "CZ2", "C", (1.2, -3.8, -0.5), True, False, False, False, False),
        ("VAL269", "CG1", "C", (0.0, 0.2, 3.8), True, False, False, False, False),
        ("VAL269", "CG2", "C", (-1.1, -0.8, 4.0), True, False, False, False, False),
        ("LEU265", "CD1", "C", (0.2, -0.2, -3.8), True, False, False, False, False),
        ("LEU265", "CD2", "C", (1.4, 0.6, -4.1), True, False, False, False, False),
        ("ILE272", "CD1", "C", (3.4, 2.2, 2.1), True, False, False, False, False),
        ("ILE272", "CG2", "C", (3.1, -2.3, 2.2), True, False, False, False, False),
        ("TYR276", "OH", "O", (-2.6, 2.4, -2.1), False, True, True, False, False),
        ("MET282", "CE", "C", (2.5, 2.6, -2.4), True, False, False, False, False),
        ("ALA270", "CB", "C", (-2.5, -2.5, -2.2), True, False, False, False, False),
        ("PRO280", "CG", "C", (-2.4, -2.6, 2.2), True, False, False, False, False),
    ]
    for res, aname, elem, coord, hyd, don, acc, pos, neg in cage_defs:
        pocket_atoms.append(
            {
                "coord": coord,
                "residue": res,
                "atom_name": aname,
                "element": elem,
                "vdw": 1.75 if elem == "C" else 1.62,
                "hydrophobic": hyd,
                "donor": don,
                "acceptor": acc,
                "pos": pos,
                "neg": neg,
            }
        )
    metal_atoms = [{"coord": (2.2, -1.7, 0.0), "element": "FE", "residue": "FE401"}]
    lig_props = [
        {"symbol": "O", "vdw": 1.6, "aromatic": False, "halogen": False, "hydrophobic": False, "donor": False, "acceptor": True, "pos": False, "neg": True},
        {"symbol": "O", "vdw": 1.6, "aromatic": False, "halogen": False, "hydrophobic": False, "donor": True, "acceptor": True, "pos": False, "neg": False},
        {"symbol": "C", "vdw": 1.75, "aromatic": True, "halogen": False, "hydrophobic": True, "donor": False, "acceptor": False, "pos": False, "neg": False},
        {"symbol": "C", "vdw": 1.75, "aromatic": True, "halogen": False, "hydrophobic": True, "donor": False, "acceptor": False, "pos": False, "neg": False},
        {"symbol": "C", "vdw": 1.80, "aromatic": False, "halogen": False, "hydrophobic": True, "donor": False, "acceptor": False, "pos": False, "neg": False},
        {"symbol": "CL", "vdw": 1.85, "aromatic": False, "halogen": True, "hydrophobic": True, "donor": False, "acceptor": False, "pos": False, "neg": False},
    ]

    good_coords = np.array([[0.3, -1.2, 0.0], [0.4, 0.4, 0.0], [-0.4, 0.4, 0.2], [-0.4, 1.4, 0.4], [0.0, -0.2, 0.0], [0.5, 0.3, -1.0]])
    clash_coords = np.array([[3.1, 0.0, 0.0], [-3.6, -0.3, 0.0], [0.0, 3.0, 0.0], [0.0, 0.2, 3.8], [0.2, -0.2, -3.8], [2.2, -1.7, 0.0]])
    decoy_coords = good_coords + np.array([15.0, 15.0, 15.0])

    # NumPy/SciPy path (torch_mod=None)
    np_poses = [
        {"pose_rank": 1, "affinity_kcal_mol": -9.0, "strain_kcal_mol": 1.0},
        {"pose_rank": 2, "affinity_kcal_mol": -8.5, "strain_kcal_mol": 1.0},
        {"pose_rank": 3, "affinity_kcal_mol": -6.0, "strain_kcal_mol": 1.0},
    ]
    np_meta = rescore_poses_3d_cnn(
        [good_coords, clash_coords, decoy_coords],
        lig_props,
        pocket_atoms,
        metal_atoms,
        np_poses,
        torch_mod=None,
    )
    assert "NumPy" in np_meta["cnn_engine"]
    assert np_poses[0]["cnn_pose_score"] > 0.65
    assert np_poses[0]["cnn_pose_score"] > np_poses[1]["cnn_pose_score"] + 0.25
    assert np_poses[0]["cnn_pose_score"] > np_poses[2]["cnn_pose_score"] + 0.25
    assert np_poses[1]["cnn_channels"]["steric_clash"] > 20.0

    # PyTorch path (if available) agrees with NumPy/SciPy fallback
    try:
        import torch as torch_mod
    except Exception:
        torch_mod = None
    if torch_mod is not None:
        th_poses = [
            {"pose_rank": 1, "affinity_kcal_mol": -9.0, "strain_kcal_mol": 1.0},
            {"pose_rank": 2, "affinity_kcal_mol": -8.5, "strain_kcal_mol": 1.0},
            {"pose_rank": 3, "affinity_kcal_mol": -6.0, "strain_kcal_mol": 1.0},
        ]
        rescore_poses_3d_cnn(
            [good_coords, clash_coords, decoy_coords],
            lig_props,
            pocket_atoms,
            metal_atoms,
            th_poses,
            torch_mod=torch_mod,
        )
        assert abs(th_poses[0]["cnn_pose_score"] - np_poses[0]["cnn_pose_score"]) <= 0.02
        assert abs(th_poses[1]["cnn_pose_score"] - np_poses[1]["cnn_pose_score"]) <= 0.02

    # 3. Batch docking endpoint surfaces 3D-CNN pose & consensus columns
    batch_resp = client.post(
        "/api/mollab/docking/batch",
        json={
            "pdb_id": "6J63",
            "conformer_count": 3,
            "items": [
                {"name": "Mesotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"},
                {"name": "Sulcotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1"},
            ],
        },
    )
    assert batch_resp.status_code == 200, batch_resp.text
    for row in batch_resp.json()["rows"]:
        assert row["cnn_pose_score"] is not None
        assert row["cnn_affinity_pkd"] is not None
        assert row["consensus_score"] is not None
