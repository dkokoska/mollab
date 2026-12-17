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


FAKE_CAFFEINE_ADMET = {
    "HIA_Hou": 0.99,
    "HIA_Hou_drugbank_approved_percentile": 92.0,
    "Bioavailability_Ma": 0.95,
    "Bioavailability_Ma_drugbank_approved_percentile": 88.0,
    "Caco2_Wang": -4.40,
    "PAMPA_NCATS": 0.94,
    "Pgp_Broccatelli": 0.02,
    "Solubility_AqSolDB": -0.91,
    "BBB_Martins": 0.98,
    "BBB_Martins_drugbank_approved_percentile": 95.0,
    "PPBR_AZ": 22.0,
    "VDss_Lombardo": 0.65,
    "Lipophilicity_AstraZeneca": -0.18,
    "CYP1A2_Veith": 0.05,
    "CYP2C9_Veith": 0.03,
    "CYP2C19_Veith": 0.02,
    "CYP2D6_Veith": 0.01,
    "CYP3A4_Veith": 0.004,
    "Clearance_Hepatocyte_AZ": 18.5,
    "Clearance_Microsome_AZ": 12.0,
    "Half_Life_Obach": 5.2,
    "hERG": 0.05,
    "hERG_drugbank_approved_percentile": 10.0,
    "AMES": 0.11,
    "DILI": 0.85,
    "ClinTox": 0.06,
    "Lipinski": 4.0,
    "PAINS_alert": 0.0,
    "BRENK_alert": 0.0,
}


@pytest.fixture
def mollab_client(tmp_path, monkeypatch):
    core_db = tmp_path / "test_core.db"
    mol_db = tmp_path / "test_mollab.db"
    mol_data = tmp_path / "mollab_data"

    monkeypatch.setattr(database, "DB_PATH", core_db)
    monkeypatch.setattr(mollab_db, "MOLLAB_DB_PATH", mol_db)
    monkeypatch.setattr(mollab_db, "MOLLAB_DATA_DIR", mol_data)
    mollab_db._MOLLAB_INITIALIZED_PATHS.clear()

    database.init_db(core_db)
    mollab_db.init_mollab_db(mol_db)

    class FakeAdmetModel:
        def __init__(self):
            self.calls = 0

        def predict(self, smiles):
            self.calls += 1
            if isinstance(smiles, list):
                return pd.DataFrame([dict(FAKE_CAFFEINE_ADMET) for _ in smiles])
            return dict(FAKE_CAFFEINE_ADMET)

    fake_model = FakeAdmetModel()
    monkeypatch.setattr(admet, "_ADMET_MODEL", fake_model)
    monkeypatch.setattr(admet, "_ADMET_DEVICE_STR", "cuda (RTX 5090 mock)")

    with TestClient(main.app) as client:
        yield core_db, mol_db, client, fake_model


def test_mollab_status_projects_compounds_and_csv(mollab_client):
    _, mol_db, client, _ = mollab_client

    r_st = client.get("/api/mollab/status")
    assert r_st.status_code == 200
    st = r_st.json()
    assert st["rdkit_available"] is True
    assert st["scipy_available"] is True
    assert str(mol_db) in st["db_path"]

    # Default project seeded; cannot delete last remaining project
    r_projs = client.get("/api/mollab/projects")
    assert r_projs.status_code == 200
    projs = r_projs.json()
    assert len(projs) == 1
    default_id = projs[0]["id"]
    assert client.delete(f"/api/mollab/projects/{default_id}").status_code == 400

    # Create project
    r_p2 = client.post(
        "/api/mollab/projects",
        json={"name": "KRAS Series", "target_name": "KRAS G12D"},
    )
    assert r_p2.status_code == 200
    p2_id = r_p2.json()["id"]

    # Save Ibuprofen & update notes
    r_save = client.post(
        "/api/mollab/compounds",
        json={
            "project_id": p2_id,
            "name": "Ibuprofen",
            "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            "notes": "Parent carboxylic acid",
        },
    )
    assert r_save.status_code == 200, r_save.text
    cmpd = r_save.json()
    assert cmpd["formula"] == "C13H18O2"
    assert "<svg" in cmpd["svg"]
    assert cmpd["pbpk_summary"]["bioavailability_pct"] > 0

    r_patch = client.patch(
        f"/api/mollab/compounds/{cmpd['id']}",
        json={"notes": "Updated SAR note"},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["notes"] == "Updated SAR note"

    r_csv = client.get(f"/api/mollab/compounds/export.csv?project_id={p2_id}")
    assert r_csv.status_code == 200
    assert "Ibuprofen" in r_csv.text
    assert "C13H18O2" in r_csv.text

    assert client.delete(f"/api/mollab/compounds/{cmpd['id']}").status_code == 200
    assert client.delete(f"/api/mollab/projects/{p2_id}").status_code == 200


def test_mollab_profiler_rdkit_alerts_and_admet_caching(mollab_client):
    _, _, client, fake_model = mollab_client

    # Invalid SMILES -> 400
    assert client.post("/api/mollab/profile", json={"smiles": "not_a_smiles_123"}).status_code == 400

    # Caffeine with salt stripped + ADMET caching
    r1 = client.post(
        "/api/mollab/profile",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C.Cl", "name": "Caffeine HCl"},
    )
    assert r1.status_code == 200, r1.text
    p1 = r1.json()
    assert p1["formula"] == "C8H10N4O2"
    assert p1["descriptors"]["mw"] == pytest.approx(194.19, abs=0.2)
    assert p1["boiled_egg"]["hia_in_egg"] is True
    r_ibu = client.post(
        "/api/mollab/profile",
        json={"smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "name": "Ibuprofen", "include_admet": False},
    )
    assert r_ibu.status_code == 200
    assert r_ibu.json()["boiled_egg"]["bbb_in_yolk"] is True
    assert p1["admet"]["cached"] is False
    assert p1["admet"]["raw"]["BBB_Martins"] == pytest.approx(0.98)
    assert fake_model.calls == 1

    # Second call uses SQLite mollab_cache
    r2 = client.post(
        "/api/mollab/profile",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
    )
    assert r2.status_code == 200
    assert r2.json()["admet"]["cached"] is True
    assert fake_model.calls == 1

    # Rhodanine PAINS alert detection
    r_pains = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=C1NC(=S)S/C1=C/c1ccccc1", "include_admet": False},
    )
    assert r_pains.status_code == 200
    alerts = r_pains.json()["alerts"]
    assert any(al["catalog"] == "PAINS" for al in alerts)


def test_mollab_pbpk_routes_multidose_and_overlay(mollab_client):
    _, _, client, _ = mollab_client

    # Oral BID multiple dosing
    r_oral = client.post(
        "/api/mollab/pbpk",
        json={
            "smiles": "COCCc1ccc(OCC(O)CNC(C)C)cc1",
            "name": "Metoprolol",
            "dose_mg": 100.0,
            "route": "oral",
            "interval_hours": 12.0,
            "num_doses": 4,
            "sim_hours": 48.0,
            "save_run": True,
        },
    )
    assert r_oral.status_code == 200, r_oral.text
    po = r_oral.json()
    assert po["run_id"] is not None
    assert po["nca"]["cmax_ng_ml"] > 0
    assert po["nca"]["tmax_hr"] > 0
    assert 0 < po["nca"]["bioavailability_pct"] <= 100.0
    assert len(po["kp_table"]) == 11
    assert "brain" in po["organ_ng_ml"]

    # IV Bolus peaks at t=0
    r_iv = client.post(
        "/api/mollab/pbpk",
        json={
            "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            "name": "Ibuprofen",
            "dose_mg": 200.0,
            "route": "iv_bolus",
            "sim_hours": 24.0,
        },
    )
    assert r_iv.status_code == 200
    iv = r_iv.json()
    assert iv["nca"]["bioavailability_pct"] == 100.0
    assert iv["nca"]["tmax_hr"] <= 0.2

    # Multi-compound overlay
    r_ov = client.post(
        "/api/mollab/pbpk/overlay",
        json={
            "compounds": [
                {"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
                {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
            ],
            "dose_mg": 100.0,
            "route": "oral",
            "sim_hours": 24.0,
        },
    )
    assert r_ov.status_code == 200
    ov = r_ov.json()
    assert len(ov["series"]) == 2
    assert len(ov["time_hr"]) == len(ov["series"][0]["plasma_ng_ml"])


def test_mollab_compare_read_across_and_ai_copilot(mollab_client, monkeypatch):
    core_db, _, client, _ = mollab_client

    # Save a close caffeine analog in local library to test Library source matching
    client.post(
        "/api/mollab/compounds",
        json={
            "name": "Theobromine",
            "smiles": "CN1C=NC2=C1C(=O)NC(=O)N2C",
            "include_admet": False,
        },
    )

    # Analog Matrix Compare
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
                {"name": "Theophylline", "smiles": "Cn1c2nc[nH]c2c(=O)n(C)c1=O"},
            ],
            "reference_index": 0,
            "include_admet": True,
            "include_pbpk": True,
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    rows = r_cmp.json()["rows"]
    assert len(rows) == 2
    assert rows[0]["similarity_to_ref"] == pytest.approx(1.0)
    assert rows[1]["similarity_to_ref"] > 0.4
    assert rows[1]["pbpk_bioavail_pct"] > 0

    # Mock ChEMBL similarity & bioactivity for Read-Across
    def fake_chembl_get(url, params=None, headers=None, timeout=10):
        resp = MagicMock()
        resp.status_code = 200
        if "/similarity/" in url:
            resp.json.return_value = {
                "molecules": [
                    {
                        "molecule_chembl_id": "CHEMBL190",
                        "pref_name": "THEOPHYLLINE",
                        "max_phase": 4,
                        "molecule_structures": {"canonical_smiles": "Cn1c2nc[nH]c2c(=O)n(C)c1=O"},
                    },
                    {
                        "molecule_chembl_id": "CHEMBL573",
                        "pref_name": "PENTOXIFYLLINE",
                        "max_phase": 4,
                        "molecule_structures": {"canonical_smiles": "CC(=O)CCCCn1c(=O)c2c(ncn2C)n(C)c1=O"},
                    },
                ]
            }
        elif "/activity.json" in url:
            resp.json.return_value = {
                "activities": [
                    {
                        "target_pref_name": "Adenosine A2a receptor",
                        "target_chembl_id": "CHEMBL251",
                        "assay_type": "B",
                        "standard_type": "Ki",
                        "standard_value": 1200.0,
                        "standard_units": "nM",
                        "pchembl_value": 5.92,
                    }
                ]
            }
        else:
            resp.json.return_value = {}
        return resp

    monkeypatch.setattr(external.requests, "get", fake_chembl_get)

    r_ra = client.post(
        "/api/mollab/read-across",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "min_similarity": 0.35, "limit": 8},
    )
    assert r_ra.status_code == 200, r_ra.text
    ra = r_ra.json()
    assert ra["cached"] is False
    assert len(ra["analogs"]) >= 2
    assert any(a["source"] == "Library" for a in ra["analogs"])
    assert any(a["source"] == "ChEMBL" for a in ra["analogs"])
    assert all("<svg" in a["mcs_diff_svg"] for a in ra["analogs"])
    assert len(ra["consensus"]) >= 2

    r_ra2 = client.post(
        "/api/mollab/read-across",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "min_similarity": 0.35, "limit": 8},
    )
    assert r_ra2.status_code == 200
    assert r_ra2.json()["cached"] is True

    # Gemini MedChem Copilot validates SMILES via RDKit and drops invalid hallucinations
    database.save_core_settings(database.get_connection(core_db), {"gemini_api_key": "fake-gem-key"})
    monkeypatch.setattr(
        ai_copilot,
        "call_gemini_json",
        lambda *_args, **_kwargs: {
            "executive_summary": "Low lipophilicity CNS xanthine with clean permeability.",
            "key_liabilities": ["High DILI classifier probability"],
            "proposals": [
                {
                    "name": "7-Ethyl Xanthine",
                    "modification": "Replace N7-methyl with N7-ethyl",
                    "proposed_smiles": "CCn1cnc2c1c(=O)n(C)c(=O)n2C",
                    "rationale": "Slightly modulates lipophilicity.",
                    "expected_impact": "+0.4 cLogP",
                },
                {
                    "name": "Hallucinated Invalid",
                    "modification": "Broken SMILES",
                    "proposed_smiles": "C1C(invalid_ring((",
                    "rationale": "Should be filtered out.",
                    "expected_impact": "N/A",
                },
            ],
        },
    )
    r_ai = client.post(
        "/api/mollab/ai/optimize",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
    )
    assert r_ai.status_code == 200, r_ai.text
    ai_res = r_ai.json()
    assert len(ai_res["proposals"]) == 1
    assert ai_res["proposals"][0]["name"] == "7-Ethyl Xanthine"
    assert "<svg" in ai_res["proposals"][0]["svg"]
    assert ai_res["proposals"][0]["herg_prob"] is not None
    assert ai_res["proposals"][0]["pbpk_bioavail_pct"] is not None

    # Hydrate cached Read-Across & Copilot via /cached-panels; saving a new Library analog invalidates Read-Across
    r_cp = client.get("/api/mollab/cached-panels", params={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"})
    assert r_cp.status_code == 200, r_cp.text
    cp = r_cp.json()
    assert cp["read_across"]["cached"] is True
    assert cp["copilot"]["cached"] is True

    client.post(
        "/api/mollab/compounds",
        json={"name": "Paraxanthine", "smiles": "Cn1cnc2c1c(=O)[nH]c(=O)n2C", "include_admet": False},
    )
    r_cp_after = client.get("/api/mollab/cached-panels", params={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"})
    assert r_cp_after.status_code == 200
    assert r_cp_after.json()["read_across"] is None
    assert r_cp_after.json()["copilot"]["cached"] is True


def test_mollab_phase2_sketch_explain_metabolism_conformers_docking(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    ibu = "CC(C)Cc1ccc(C(C)C(=O)O)cc1"

    # 1. Interactive 2D Sketcher graph + attach_group + element swap + bioisostere
    r_g = client.post("/api/mollab/sketch/graph", json={"smiles": "c1ccccc1"})
    assert r_g.status_code == 200, r_g.text
    g = r_g.json()
    assert len(g["atoms"]) == 6
    assert len(g["bonds"]) == 6

    r_att = client.post(
        "/api/mollab/sketch/mutate",
        json={"smiles": "c1ccccc1", "action": "attach_group", "atom_idx": 0, "value": "F"},
    )
    assert r_att.status_code == 200, r_att.text
    assert r_att.json()["canonical_smiles"] == "Fc1ccccc1"
    assert r_att.json()["deltas"]["mw"] > 10

    r_bio = client.post(
        "/api/mollab/sketch/mutate",
        json={"smiles": "c1ccccc1", "action": "bioisostere", "value": "phenyl_to_pyridine"},
    )
    assert r_bio.status_code == 200, r_bio.text
    assert r_bio.json()["canonical_smiles"] == "c1ccncc1"

    # 2. Atom-Level Explainability (LogP, TPSA, GPU ADMET occlusion)
    for mode in ("clogp", "tpsa", "admet"):
        r_exp = client.post(
            "/api/mollab/explain",
            json={"smiles": ibu, "mode": mode, "endpoint": "hERG"},
        )
        assert r_exp.status_code == 200, r_exp.text
        exp = r_exp.json()
        assert "<svg" in exp["svg"]
        assert len(exp["top_atoms"]) > 0

    # 3. Phase I Metabolism soft spots, metabolites & deterministic caching
    r_met_miss = client.get("/api/mollab/cached-panels", params={"smiles": "CC(=O)Nc1ccc(OC)cc1"})
    assert r_met_miss.status_code == 200
    assert r_met_miss.json()["metabolites"] is None

    r_met = client.post(
        "/api/mollab/metabolites",
        json={"smiles": "CC(=O)Nc1ccc(OC)cc1", "include_admet": True, "max_metabolites": 6},
    )
    assert r_met.status_code == 200, r_met.text
    met = r_met.json()
    assert met["cached"] is False
    assert met["soft_spot_count"] > 0
    assert "<svg" in met["parent_som_svg"]
    assert any("Demethylation" in m["pathway"] for m in met["metabolites"])

    r_met2 = client.post(
        "/api/mollab/metabolites",
        json={"smiles": "CC(=O)Nc1ccc(OC)cc1", "include_admet": True, "max_metabolites": 6},
    )
    assert r_met2.status_code == 200
    assert r_met2.json()["cached"] is True

    r_met_hyd = client.get("/api/mollab/cached-panels", params={"smiles": "CC(=O)Nc1ccc(OC)cc1"})
    assert r_met_hyd.status_code == 200
    assert r_met_hyd.json()["metabolites"]["cached"] is True

    # 4. 3D Conformers & PMI shape classification
    r_conf = client.post("/api/mollab/conformers", json={"smiles": ibu, "num_confs": 5})
    assert r_conf.status_code == 200, r_conf.text
    conf = r_conf.json()
    assert conf["conformer_count"] >= 1
    assert conf["shape_class"] in ("Rod", "Disc", "Sphere")
    assert "V2000" in conf["conformers"][0]["molblock"]

    # 5. PyTorch Vina Docking with synthetic mini-PDB receptor fixture (offline-safe)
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
    assert r_tgts.status_code == 200
    assert len(r_tgts.json()) >= 5

    r_dock = client.post(
        "/api/mollab/docking/run",
        json={"smiles": "c1ccc(C(=O)O)cc1", "pdb_id": "3LN1", "num_poses": 3, "conformer_count": 6},
    )
    assert r_dock.status_code == 200, r_dock.text
    dk = r_dock.json()
    assert dk["cached"] is False
    assert len(dk["poses"]) >= 1
    assert "V2000" in dk["poses"][0]["molblock"]
    assert dk["poses"][0]["affinity_kcal_mol"] <= 5.0

    # Cache hit on repeat docking call
    r_dock2 = client.post(
        "/api/mollab/docking/run",
        json={"smiles": "c1ccc(C(=O)O)cc1", "pdb_id": "3LN1", "num_poses": 3, "conformer_count": 6},
    )
    assert r_dock2.status_code == 200
    assert r_dock2.json()["cached"] is True

    # 8-Target Selectivity Sweep
    r_sel = client.post(
        "/api/mollab/docking/selectivity",
        json={"smiles": "c1ccc(C(=O)O)cc1", "conformer_count": 4},
    )
    assert r_sel.status_code == 200, r_sel.text
    sel = r_sel.json()
    assert len(sel["results"]) == 8
    by_id = {row["pdb_id"]: row for row in sel["results"]}
    assert by_id["3LN1"]["best_affinity_kcal_mol"] is not None
    assert by_id["5VA2"]["is_off_target"] is True
    assert by_id["1TQN"]["is_off_target"] is True


def test_mollab_phase2_pbpk_scenarios_enumeration_mmps_and_sdf(mollab_client):
    _, _, client, _ = mollab_client
    ibu = "CC(C)Cc1ccc(C(C)C(=O)O)cc1"

    # 1. PBPK Clinical Scenarios: Strong CYP Inhibitor + Therapeutic Window
    r_pbpk = client.post(
        "/api/mollab/pbpk",
        json={
            "smiles": ibu,
            "name": "Ibuprofen",
            "dose_mg": 200.0,
            "ddi_mode": "cyp_strong_inhibitor",
            "hepatic_impairment": "child_pugh_b",
            "food_state": "fed_high_fat",
            "mec_ng_ml": 5000.0,
            "mtc_ng_ml": 40000.0,
            "use_admet_priors": True,
        },
    )
    assert r_pbpk.status_code == 200, r_pbpk.text
    pb = r_pbpk.json()
    assert pb["baseline_comparison"] is not None
    assert pb["baseline_comparison"]["auc_fold_change"] > 1.2
    assert pb["therapeutic_window"] is not None
    assert pb["therapeutic_window"]["hours_in_window"] >= 0.0

    # 2. R-Group Enumeration -> Batch Compare with MMP discovery -> 3D SDF Export
    r_enum = client.post(
        "/api/mollab/enumerate",
        json={
            "core_smiles": "O=C(Nc1ccc([*:1])cc1)c1ccccc1",
            "r1_groups": ["[*:1]C", "[*:1]F", "[*:1]OC", "[*:1]C#N"],
        },
    )
    assert r_enum.status_code == 200, r_enum.text
    enum_data = r_enum.json()
    assert enum_data["count"] == 4

    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [{"name": c["name"], "smiles": c["smiles"]} for c in enum_data["compounds"]],
            "include_admet": True,
            "include_pbpk": True,
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    cmp_data = r_cmp.json()
    assert len(cmp_data["rows"]) == 4
    assert len(cmp_data["mmps"]) >= 2

    r_sdf = client.post(
        "/api/mollab/export/sdf",
        json={"compounds": [{"name": "Ibuprofen", "smiles": ibu}], "include_3d": True},
    )
    assert r_sdf.status_code == 200
    assert "V2000" in r_sdf.text
    assert "$$$$" in r_sdf.text


def test_mollab_phase4_lead_opt_retrosynthesis_and_literature(mollab_client, monkeypatch):
    core_db, mollab_db_path, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    # 1. Autonomous Lead Optimization Loop + /optimize/latest cache
    gen_calls = []

    def fake_opt_gemini(api_key, prompt, **kwargs):
        gen_calls.append(len(gen_calls) + 1)
        if len(gen_calls) == 1:
            return {
                "generation_strategy": "Replace phenyl CH with para-F and ortho-methyl to lower clearance.",
                "proposals": [
                    {
                        "name": "Gen1-para-F",
                        "modification": "Para-fluoro substitution",
                        "proposed_smiles": "CC(=O)Nc1ccc(O)c(F)c1",
                        "rationale": "Blocks CYP hydroxylation site.",
                    },
                    {
                        "name": "Gen1-methoxy",
                        "modification": "Methoxy ether analog",
                        "proposed_smiles": "CC(=O)Nc1ccc(OC)cc1",
                        "rationale": "Caps phenol to reduce Phase II glucuronidation.",
                    },
                ],
            }
        return {
            "generation_strategy": "Explore cyclopropyl amide and difluoro motif.",
            "proposals": [
                {
                    "name": "Gen2-cPr",
                    "modification": "Cyclopropyl carboxamide",
                    "proposed_smiles": "O=C(Nc1ccc(O)c(F)c1)C1CC1",
                    "rationale": "Improves metabolic stability and Lipinski balance.",
                },
            ],
        }

    monkeypatch.setattr(optimizer, "call_gemini_json", fake_opt_gemini)
    monkeypatch.setattr(
        optimizer,
        "predict_admet_batch",
        lambda conn, smis, **kwargs: {
            s: {
                "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.18, "DILI": 0.14},
                "pbpk_priors": {"fup_est": 0.45, "clint_scale": 0.9},
                "available": True,
                "warnings": [],
            }
            for s in smis
        },
    )
    monkeypatch.setattr(
        optimizer,
        "predict_admet",
        lambda conn, smi, prof=None, force=False: {
            "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.25, "DILI": 0.22},
            "pbpk_priors": {"fup_est": 0.45, "clint_scale": 1.0},
            "available": True,
            "warnings": [],
        },
    )

    seed_smi = "CC(=O)Nc1ccc(O)cc1"
    r_opt = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": seed_smi,
            "name": "Acetaminophen",
            "objective": "Improve oral bioavailability and reduce DILI risk",
            "generations": 2,
            "candidates_per_gen": 4,
            "target_herg_max": 0.30,
            "target_dili_max": 0.30,
            "target_f_min": 40.0,
            "include_docking": False,
        },
    )
    assert r_opt.status_code == 200, r_opt.text
    opt_data = r_opt.json()
    assert len(opt_data["generations"]) == 3  # Gen 0 baseline + Gen 1 + Gen 2
    assert opt_data["total_evaluated"] >= 3
    assert len(opt_data["top_winners"]) >= 1
    assert opt_data["best_score"] >= opt_data["parent_score"]

    r_opt_latest = client.get("/api/mollab/optimize/latest", params={"smiles": seed_smi})
    assert r_opt_latest.status_code == 200, r_opt_latest.text
    assert r_opt_latest.json()["cached"] is True

    # 2. Interactive Retrosynthesis & Route Planner + ICH M7 alerts + /retrosynthesis/latest cache
    monkeypatch.setattr(
        retrosynthesis,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "strategy_summary": "Reduce 4-nitrophenol to 4-aminophenol followed by selective N-acetylation.",
            "estimated_difficulty": "Easy",
            "overall_yield_est": "~74%",
            "key_risks": ["Control nitro-reduction exotherm and trace aniline carryover."],
            "starting_materials": [
                {
                    "name": "4-Nitrophenol",
                    "smiles": "O=[N+]([O-])c1ccc(O)cc1",
                    "role": "Core Precursor",
                    "commercial_availability": "Commodity ($10/kg)",
                },
                {
                    "name": "Acetic Anhydride",
                    "smiles": "CC(=O)OC(C)=O",
                    "role": "Acylating Agent",
                    "commercial_availability": "Commodity ($15/kg)",
                },
            ],
            "steps": [
                {
                    "step_number": 1,
                    "reaction_name": "Catalytic Nitro Reduction",
                    "reactants_smiles": "O=[N+]([O-])c1ccc(O)cc1",
                    "product_smiles": "Nc1ccc(O)cc1",
                    "reagents": "H2, 5% Pd/C",
                    "solvent": "EtOH",
                    "conditions": "25 C, 2 h",
                    "expected_yield": "90%",
                    "rationale": "Clean hydrogenation to 4-aminophenol intermediate.",
                    "green_chem_note": "Recyclable Pd/C catalyst in bio-derived ethanol.",
                },
                {
                    "step_number": 2,
                    "reaction_name": "Chemoselective N-Acetylation",
                    "reactants_smiles": "Nc1ccc(O)cc1.CC(=O)OC(C)=O",
                    "product_smiles": "CC(=O)Nc1ccc(O)cc1",
                    "reagents": "None",
                    "solvent": "H2O / EtOAc",
                    "conditions": "20 C, 1 h",
                    "expected_yield": "82%",
                    "rationale": "More nucleophilic aniline reacts faster than phenol.",
                    "green_chem_note": "Aqueous acylation avoids chlorinated solvents.",
                },
            ],
        },
    )

    r_retro = client.post(
        "/api/mollab/retrosynthesis",
        json={"smiles": seed_smi, "name": "Acetaminophen", "max_steps": 3},
    )
    assert r_retro.status_code == 200, r_retro.text
    retro = r_retro.json()
    assert retro["target_match"] is True
    assert retro["invalid_smiles_count"] == 0
    assert len(retro["steps"]) == 2
    assert "<svg" in retro["steps"][1]["product_svg"]
    # 4-Nitrophenol and 4-Aminophenol trigger ICH M7 alerts
    assert any("ICH M7" in al for al in retro["starting_materials"][0]["safety_alerts"])
    assert any("ICH M7" in al for al in retro["steps"][0]["safety_alerts"])

    r_retro_latest = client.get("/api/mollab/retrosynthesis/latest", params={"smiles": seed_smi})
    assert r_retro_latest.status_code == 200, r_retro_latest.text
    assert r_retro_latest.json()["cached"] is True

    # 3. Doc2Mol Extractor (Image Upload + Text Snippet modes)
    monkeypatch.setattr(
        literature,
        "call_gemini_multimodal_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "J. Med. Chem. 2024 COX-2 Series",
            "source_type": "Journal Paper",
            "target_name": "PTGS2 / COX-2",
            "assay_summary": "Human whole-blood COX-2 IC50 assay.",
            "markush_core_smiles": "CC(=O)Nc1ccc([*:1])cc1",
            "compounds": [
                {
                    "compound_id": "1a",
                    "name": "Acetaminophen",
                    "smiles": "CC(=O)Nc1ccc(O)cc1",
                    "r_group_label": "R=OH",
                    "assay_type": "IC50",
                    "assay_value": "2500",
                    "assay_units": "nM",
                    "pchembl_est": 5.60,
                    "notes": "Weak benchmark",
                },
                {
                    "compound_id": "1b",
                    "name": "BadUnresolvedCmpd",
                    "smiles": "NOT_A_VALID_SMILES_XYZ",
                    "r_group_label": "R=?",
                    "assay_type": "IC50",
                    "assay_value": "99",
                    "assay_units": "nM",
                },
            ],
        },
    )
    monkeypatch.setattr(
        literature,
        "resolve_compound_name",
        lambda conn, nm: (_ for _ in ()).throw(ValueError("not found")),
    )

    r_doc_img = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("sar_table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"context_hint": "Table 1 IC50"},
    )
    assert r_doc_img.status_code == 200, r_doc_img.text
    doc_img = r_doc_img.json()
    assert doc_img["validated_count"] == 1
    assert len(doc_img["unparsed_entries"]) == 1
    assert doc_img["compounds"][0]["canonical_smiles"] == "CC(=O)Nc1ccc(O)cc1"
    assert "<svg" in doc_img["compounds"][0]["svg"]

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "Text SAR Snippet",
            "source_type": "Text Snippet",
            "target_name": "PTGS2",
            "assay_summary": "Cell-free assay",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "2a",
                    "name": "Ibuprofen",
                    "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
                    "assay_type": "IC50",
                    "assay_value": "120",
                    "assay_units": "nM",
                    "pchembl_est": 6.92,
                }
            ],
        },
    )
    r_doc_txt = client.post(
        "/api/mollab/literature/extract",
        data={"raw_text": "Compound 2a Ibuprofen IC50 = 120 nM"},
    )
    assert r_doc_txt.status_code == 200, r_doc_txt.text
    assert r_doc_txt.json()["validated_count"] == 1

    # 4. Target Literature & Clinical Dossier (PubMed + OpenAlex + Gemini cross-check)
    monkeypatch.setattr(
        literature,
        "fetch_pubmed_articles",
        lambda conn, q, limit=6: (
            [
                {
                    "source": "PubMed",
                    "paper_id": "PMID:39123456",
                    "title": "Selective COX-2 Inhibition and Cardiovascular Risk Review",
                    "authors": "Smith J, Lee K",
                    "year": "2024",
                    "venue": "J Med Chem",
                    "cited_by_count": None,
                    "url": "https://pubmed.ncbi.nlm.nih.gov/39123456/",
                    "oa_pdf_url": None,
                }
            ],
            None,
        ),
    )
    monkeypatch.setattr(
        literature,
        "fetch_openalex_works",
        lambda conn, q, limit=6: (
            [
                {
                    "source": "OpenAlex",
                    "paper_id": "10.1021/acs.jmedchem.4c00001",
                    "title": "Structure-Toxicity Optimization of Analgesic Scaffolds",
                    "authors": "Doe A",
                    "year": "2023",
                    "venue": "ACS Pharmacol Transl Sci",
                    "cited_by_count": 42,
                    "url": "https://doi.org/10.1021/acs.jmedchem.4c00001",
                    "oa_pdf_url": "https://example.org/paper.pdf",
                }
            ],
            None,
        ),
    )
    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "executive_brief": "Literature highlights balancing COX-2 potency with GI/CV safety [PMID:39123456].",
            "mechanism_and_indications": "Reversible cyclooxygenase inhibition for analgesia.",
            "known_class_liabilities": ["Reactive NAPQI hepatotoxicity at supratherapeutic doses"],
            "clinical_precedent_highlights": ["Dose capping below 4 g/day mitigates DILI [10.1021/acs.jmedchem.4c00001]"],
            "candidate_cross_check": "Active candidate carries manageable DILI risk below threshold.",
        },
    )

    r_dos = client.post(
        "/api/mollab/literature/dossier",
        json={"query": "PTGS2 analgesic", "smiles": seed_smi},
    )
    assert r_dos.status_code == 200, r_dos.text
    dos = r_dos.json()
    assert len(dos["pubmed_papers"]) == 1
    assert len(dos["openalex_works"]) == 1
    assert "PMID:39123456" in dos["executive_brief"]
    assert len(dos["known_class_liabilities"]) >= 1
    assert "DILI" in dos["candidate_cross_check"]

    r_dos_latest = client.get(f"/api/mollab/literature/dossier/latest?smiles={seed_smi}")
    assert r_dos_latest.status_code == 200, r_dos_latest.text
    dos_latest = r_dos_latest.json()
    assert dos_latest["cached"] is True
    assert dos_latest["query"] == "PTGS2 analgesic"

    # Backward-compatible fallback for pre-existing cached dossiers without :latest: pointer
    m_conn = database.get_connection(mollab_db_path)
    m_conn.execute(
        "DELETE FROM mollab_cache WHERE cache_key = ?",
        (f"lit_dossier:v1:latest:{dos['canonical_smiles']}",),
    )
    m_conn.commit()
    m_conn.close()

    r_dos_fallback = client.get(f"/api/mollab/literature/dossier/latest?smiles={seed_smi}")
    assert r_dos_fallback.status_code == 200, r_dos_fallback.text
    dos_fallback = r_dos_fallback.json()
    assert dos_fallback["cached"] is True
    assert dos_fallback["query"] == "PTGS2 analgesic"

    r_dos_empty = client.get("/api/mollab/literature/dossier/latest?smiles=CCO")
    assert r_dos_empty.status_code == 200, r_dos_empty.text
    assert r_dos_empty.json() is None


def test_gemini_smiles_escape_repair_aq_routing_and_partial_loop_recovery(mollab_client, monkeypatch):
    from app.core import llm

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "AQ.fake-vertex-key"})
    c_conn.close()

    # 1. Verify AQ. key routes to aiplatform.googleapis.com first and repairs unescaped SMILES backslashes
    called_urls = []

    class FakeGeminiResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.text = json.dumps(body)

        def json(self):
            return self._body

    def fake_post(url, **kwargs):
        called_urls.append(url)
        # Raw text deliberately has a single unescaped backslash in C/C=C\CC
        raw_broken_json = 'Here is the result:\n{"proposals": [{"proposed_smiles": "CC/C=C\\CC", "name": "CisAlkene"}]}'
        return FakeGeminiResp(200, {"candidates": [{"content": {"parts": [{"text": raw_broken_json}]}}]})

    monkeypatch.setattr(llm.requests, "post", fake_post)
    monkeypatch.setattr(llm.time, "sleep", lambda s: None)

    repaired = llm._post_gemini_json("AQ.fake-vertex-key", [{"text": "test"}])
    assert called_urls[0].startswith("https://aiplatform.googleapis.com/")
    assert repaired["proposals"][0]["proposed_smiles"] == "CC/C=C\\CC"

    # 2. Verify Lead Opt Loop returns Gen 1 candidates + warning when Gen 2 fails after retry
    monkeypatch.setattr(optimizer.time, "sleep", lambda s: None)
    calls = {"n": 0}

    def gen1_ok_gen2_fail(api_key, prompt, **kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            return {
                "proposals": [
                    {
                        "name": "Gen1-Fluor",
                        "modification": "Fluoro edit",
                        "proposed_smiles": "CC(=O)Nc1ccc(O)c(F)c1",
                        "rationale": "Blocks metabolic soft spot.",
                    }
                ]
            }
        raise ValueError("Gemini API error (503): overloaded")

    monkeypatch.setattr(optimizer, "call_gemini_json", gen1_ok_gen2_fail)
    monkeypatch.setattr(
        optimizer,
        "predict_admet_batch",
        lambda conn, smis, **kwargs: {
            s: {
                "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.19, "DILI": 0.16},
                "pbpk_priors": {"fup_est": 0.45, "clint_scale": 0.9},
                "available": True,
                "warnings": [],
            }
            for s in smis
        },
    )
    monkeypatch.setattr(
        optimizer,
        "predict_admet",
        lambda conn, smi, prof=None, force=False: {
            "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.25, "DILI": 0.22},
            "pbpk_priors": {"fup_est": 0.45, "clint_scale": 1.0},
            "available": True,
            "warnings": [],
        },
    )

    r_partial = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": "CC(=O)Nc1ccc(O)cc1",
            "name": "Acetaminophen",
            "objective": "Reduce DILI risk",
            "generations": 3,
            "candidates_per_gen": 4,
            "include_docking": False,
        },
    )
    assert r_partial.status_code == 200, r_partial.text
    pdata = r_partial.json()
    # 1 initial Gen 1 attempt + 2 failed Gen 2 attempts = 3 calls before graceful break
    assert calls["n"] == 3
    assert len(pdata["generations"]) == 2  # Gen 0 baseline + Gen 1
    assert pdata["total_evaluated"] == 1
    assert len(pdata["warnings"]) == 1
    assert "Generation 2 stopped early" in pdata["warnings"][0]


def test_mollab_final_audit_hardening(mollab_client, monkeypatch):
    core_db, mdb_path, client, _ = mollab_client

    # 1. Deuterated ligand docking ([2H]C(C)c1ccccc1) without tensor shape mismatch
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
    r_deut = client.post(
        "/api/mollab/docking/run",
        json={"smiles": "[2H]C(C)c1ccccc1", "pdb_id": "3LN1", "num_poses": 2, "conformer_count": 4},
    )
    assert r_deut.status_code == 200, r_deut.text
    assert len(r_deut.json()["poses"]) >= 1

    # 2. ADMET NaN/inf/bool normalization & model.predict graceful exception fallback
    cleaned = admet._normalize_raw_admet(
        {
            "HIA_Hou": 0.92,
            "hERG": float("nan"),
            "DILI": float("inf"),
            "flag_bool": True,
            "bad_str": "oops",
        }
    )
    assert cleaned == {"HIA_Hou": 0.92}

    class FailingAdmet:
        def predict(self, **kwargs):
            raise RuntimeError("CUDA OOM")

    monkeypatch.setattr(admet, "_get_admet_model", lambda: FailingAdmet())
    m_conn = mollab_db.get_mollab_connection(mdb_path)
    try:
        fb = admet.predict_admet(m_conn, "CC(=O)O", force=True)
        assert fb["available"] is False
        assert "CUDA OOM" in (fb["error"] or "")
    finally:
        m_conn.close()

    # 3. Sketcher out-of-range atom index returns 400 (not 500) & benzene bond delete works
    r_oob = client.post(
        "/api/mollab/sketch/mutate",
        json={"smiles": "c1ccccc1", "action": "delete_bond", "atom_idx": -1, "target_atom_idx": 99},
    )
    assert r_oob.status_code == 400

    r_ring_del = client.post(
        "/api/mollab/sketch/mutate",
        json={"smiles": "c1ccccc1", "action": "delete_bond", "atom_idx": 0, "target_atom_idx": 1},
    )
    assert r_ring_del.status_code == 200, r_ring_del.text
    assert r_ring_del.json()["canonical_smiles"] == "C=CC=CC=C"

    # 4. Dot-only SMILES in retrosynthesis group validator does not crash with IndexError
    val_dot = retrosynthesis._validate_reaction_smiles_group(".")
    assert val_dot["valid"] is False

    # 5. Re-saving compound preserves existing experimental_json & invalid PATCH returns 404/409
    r_save1 = client.post(
        "/api/mollab/compounds",
        json={
            "name": "BenzAcid",
            "smiles": "O=C(O)c1ccccc1",
            "experimental": {"ic50_nm": "42"},
            "include_admet": False,
        },
    )
    assert r_save1.status_code == 200, r_save1.text
    cid = r_save1.json()["id"]
    pid1 = r_save1.json()["project_id"]

    r_save2 = client.post(
        "/api/mollab/compounds",
        json={"name": "BenzAcid", "smiles": "O=C(O)c1ccccc1", "include_admet": False},
    )
    assert r_save2.status_code == 200
    assert r_save2.json()["experimental"] == {"ic50_nm": "42"}

    r_bad_proj = client.patch(f"/api/mollab/compounds/{cid}", json={"project_id": 999999})
    assert r_bad_proj.status_code == 404

    r_proj2 = client.post("/api/mollab/projects", json={"name": "SecondProj"})
    assert r_proj2.status_code == 200
    pid2 = r_proj2.json()["id"]
    client.post(
        "/api/mollab/compounds",
        json={"project_id": pid2, "name": "BenzAcid2", "smiles": "O=C(O)c1ccccc1", "include_admet": False},
    )
    r_conflict = client.patch(f"/api/mollab/compounds/{cid}", json={"project_id": pid2})
    assert r_conflict.status_code == 409
    assert pid1 != pid2

    # 6. Literature dossier skips caching degraded results when warnings/no-key occurred
    monkeypatch.setattr(literature, "fetch_pubmed_articles", lambda c, q, limit=6: ([], "PubMed HTTP 503"))
    monkeypatch.setattr(literature, "fetch_openalex_works", lambda c, q, limit=6: ([], None))
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": ""})
    c_conn.close()

    r_dos_deg = client.post("/api/mollab/literature/dossier", json={"query": "degraded-cache-test"})
    assert r_dos_deg.status_code == 200, r_dos_deg.text
    assert len(r_dos_deg.json()["warnings"]) >= 1
    assert r_dos_deg.json()["cached"] is False

    r_dos_deg2 = client.post("/api/mollab/literature/dossier", json={"query": "degraded-cache-test"})
    assert r_dos_deg2.status_code == 200
    assert r_dos_deg2.json()["cached"] is False


def test_mollab_medchem_agent_tool_calling_and_threads(mollab_client, monkeypatch):
    from app.apps.mollab import agent

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    turn_idx = {"n": 0}

    def fake_tool_turn(api_key, contents, function_declarations, **kwargs):
        turn_idx["n"] += 1
        if turn_idx["n"] == 1:
            return {
                "content": {
                    "role": "model",
                    "parts": [
                        {
                            "functionCall": {
                                "name": "profile_molecule",
                                "args": {"smiles": "CC(=O)Nc1ccc(O)cc1", "name": "Acetaminophen"},
                            }
                        }
                    ],
                },
                "function_calls": [
                    {
                        "name": "profile_molecule",
                        "args": {"smiles": "CC(=O)Nc1ccc(O)cc1", "name": "Acetaminophen"},
                    }
                ],
                "text": "",
            }
        if turn_idx["n"] == 2:
            return {
                "content": {
                    "role": "model",
                    "parts": [
                        {
                            "functionCall": {
                                "name": "simulate_human_pbpk",
                                "args": {
                                    "smiles": "CC(=O)Nc1ccc(O)cc1",
                                    "name": "Acetaminophen",
                                    "dose_mg": 500,
                                    "ddi_mode": "cyp_strong_inhibitor",
                                },
                            }
                        }
                    ],
                },
                "function_calls": [
                    {
                        "name": "simulate_human_pbpk",
                        "args": {
                            "smiles": "CC(=O)Nc1ccc(O)cc1",
                            "name": "Acetaminophen",
                            "dose_mg": 500,
                            "ddi_mode": "cyp_strong_inhibitor",
                        },
                    }
                ],
                "text": "",
            }
        if turn_idx["n"] == 3:
            return {
                "content": {"role": "model", "parts": [{"text": "Acetaminophen shows balanced drug-likeness; strong CYP inhibition raises AUC."}]},
                "function_calls": [],
                "text": "Acetaminophen shows balanced drug-likeness; strong CYP inhibition raises AUC.",
            }
        # Turn 4 (follow-up message on existing thread)
        return {
            "content": {"role": "model", "parts": [{"text": "Follow-up confirmed using cached profile context."}]},
            "function_calls": [],
            "text": "Follow-up confirmed using cached profile context.",
        }

    monkeypatch.setattr(agent, "call_gemini_tool_turn", fake_tool_turn)

    r1 = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Profile Acetaminophen and test strong CYP DDI in PBPK.",
            "active_smiles": "CC(=O)Nc1ccc(O)cc1",
            "active_name": "Acetaminophen",
            "learning_mode": True,
        },
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    tid = d1["thread"]["id"]
    msg1 = d1["message"]
    assert len(msg1["tool_steps"]) == 2
    assert msg1["tool_steps"][0]["tool"] == "profile_molecule"
    assert msg1["tool_steps"][0]["status"] == "ok"
    assert msg1["tool_steps"][1]["tool"] == "simulate_human_pbpk"
    assert msg1["tool_steps"][1]["status"] == "ok"
    assert len(msg1["molecules"]) >= 1
    assert "<svg" in msg1["molecules"][0]["svg"]
    assert msg1["molecules"][0]["pbpk_bioavail_pct"] is not None
    assert "strong CYP inhibition" in msg1["content"]

    # Check threads listing & detail retrieval
    r_list = client.get("/api/mollab/agent/threads")
    assert r_list.status_code == 200
    assert len(r_list.json()) == 1
    assert r_list.json()[0]["message_count"] == 2

    # Follow-up message on same thread_id
    r2 = client.post(
        "/api/mollab/agent/chat",
        json={"message": "What does that mean for dosing?", "thread_id": tid, "learning_mode": True},
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["thread"]["id"] == tid
    assert "Follow-up confirmed" in r2.json()["message"]["content"]

    r_det = client.get(f"/api/mollab/agent/threads/{tid}")
    assert r_det.status_code == 200
    assert len(r_det.json()["messages"]) == 4

    r_del = client.delete(f"/api/mollab/agent/threads/{tid}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    r_miss = client.get(f"/api/mollab/agent/threads/{tid}")
    assert r_miss.status_code == 404


def test_mollab_phase5_carbon_deep_research_triage_memory_gpu_and_cofolding(mollab_client, monkeypatch):
    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key", "gemini_model": "gemini-4-neon"})
    c_conn.close()

    # 1. core/llm bugfix: get_active_gemini_model reads core_settings
    assert llm.get_active_gemini_model() == "gemini-4-neon"

    # 2. Gemini 4 Carbon High Thinking escalation + thought-part filtering + URL doc extraction
    captured_extract_kwargs = {}

    def fake_carbon_url_json(api_key, prompt, **kwargs):
        captured_extract_kwargs.update(kwargs)
        return {
            "document_title": "Patent US123456B2 EGFR Series",
            "source_type": "Patent",
            "target_name": "EGFR L858R",
            "assay_summary": "HTRF biochemical IC50",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "Ex1",
                    "name": "Caffeine-Ref",
                    "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
                    "r_group_label": "R=Me",
                    "assay_type": "IC50",
                    "assay_value": "18",
                    "assay_units": "nM",
                    "pchembl_est": 7.74,
                }
            ],
        }

    monkeypatch.setattr(literature, "call_gemini_json", fake_carbon_url_json)
    r_url_ext = client.post(
        "/api/mollab/literature/extract",
        data={
            "source_url": "https://patents.google.com/patent/US123456B2",
            "use_deep_reasoning": "true",
            "context_hint": "Table 1",
        },
    )
    assert r_url_ext.status_code == 200, r_url_ext.text
    ext_json = r_url_ext.json()
    assert ext_json["validated_count"] == 1
    assert ext_json["model"] == "gemini-4-carbon"
    assert captured_extract_kwargs.get("url_context") is True
    assert captured_extract_kwargs.get("thinking_level") == "HIGH"
    assert captured_extract_kwargs.get("model") == "gemini-4-carbon"

    # Thought-part stripping inside _post_gemini_json
    monkeypatch.setattr(
        llm,
        "_post_gemini_raw",
        lambda *_a, **_kw: {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {"text": "Internal thought chain...", "thought": True},
                            {"text": '{"strategy_summary": "clean", "key_risks": [], "starting_materials": [], "steps": []}'},
                        ]
                    }
                }
            ]
        },
    )
    parsed_no_thought = llm.call_gemini_json("fake-key", "test", model="gemini-4-carbon", thinking_level="HIGH")
    assert parsed_no_thought["strategy_summary"] == "clean"

    # 3. Deep Research Agent start -> list -> poll lifecycle
    monkeypatch.setattr(
        literature,
        "start_deep_research",
        lambda api_key, prompt, agent=llm.DEEP_RESEARCH_AGENT: {
            "id": "v1_dr_test_123",
            "status": "in_progress",
            "steps": [{"type": "thought", "content": [{"type": "text", "text": "Searching ChEMBL & PubMed"}]}],
        },
    )
    r_dr_start = client.post(
        "/api/mollab/literature/deep-research",
        json={"query": "COX-2 selective inhibitors cardiovascular differentiation", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "mode": "standard"},
    )
    assert r_dr_start.status_code == 200, r_dr_start.text
    dr_job = r_dr_start.json()
    assert dr_job["status"] == "in_progress"
    assert dr_job["interaction_id"] == "v1_dr_test_123"

    monkeypatch.setattr(
        literature,
        "get_deep_research_status",
        lambda api_key, iid: {
            "id": iid,
            "status": "completed",
            "outputs": [
                {
                    "type": "text",
                    "text": "# Executive Summary\nSelective COX-2 clinical landscape [PMID:12345](https://pubmed.ncbi.nlm.nih.gov/12345/).",
                }
            ],
        },
    )
    r_dr_poll = client.get(f"/api/mollab/literature/deep-research/{dr_job['id']}")
    assert r_dr_poll.status_code == 200, r_dr_poll.text
    polled = r_dr_poll.json()
    assert polled["status"] == "completed"
    assert "Executive Summary" in polled["report_markdown"]
    assert polled["citations"][0]["uri"] == "https://pubmed.ncbi.nlm.nih.gov/12345/"
    assert len(client.get("/api/mollab/literature/deep-research").json()) == 1

    # 4. Calibrated Decisions API (gemini-decision-1, 0 output tokens)
    def fake_decisions(api_key, input_content, questions, **kwargs):
        is_caffeine = "Caffeine" in str(input_content)
        return {
            "answers": {
                "advance_to_synthesis": {"type": "noul", "noul": 0.88 if is_caffeine else 0.42, "confidence": 0.88},
                "synthetic_tractability": {"type": "score", "score": 2.7 if is_caffeine else 1.8, "confidence": 0.81},
                "liability_profile": {
                    "type": "choice",
                    "choice": "clean" if is_caffeine else "manageable_pk",
                    "confidence": 0.85 if is_caffeine else 0.72,
                    "probabilities": {"clean": 0.85, "manageable_pk": 0.15} if is_caffeine else {"clean": 0.28, "manageable_pk": 0.72},
                },
                "medchem_desirability": {"type": "score", "score": 3.6 if is_caffeine else 2.1, "confidence": 0.84},
            },
            "usage": {"total_input_tokens": 110, "total_output_tokens": 0},
        }

    monkeypatch.setattr(triage, "call_gemini_decisions", fake_decisions)
    r_tri = client.post(
        "/api/mollab/triage/calibrated",
        json={
            "compounds": [
                {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
                {"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
            ],
            "objective": "CNS penetrant clean oral probe",
        },
    )
    assert r_tri.status_code == 200, r_tri.text
    tri = r_tri.json()
    assert tri["model"] == "gemini-decision-1"
    assert tri["total_output_tokens"] == 0
    assert tri["items"][0]["name"] == "Caffeine"
    assert tri["items"][0]["rank"] == 1
    assert tri["items"][0]["advance_prob"] == pytest.approx(0.88)

    # 5. Multimodal Semantic Lab Memory (gemini-embedding-2)
    client.post(
        "/api/mollab/compounds",
        json={"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "notes": "Anti-inflammatory COX inhibitor", "include_admet": False},
    )
    client.post(
        "/api/mollab/compounds",
        json={"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "notes": "CNS stimulant xanthine", "include_admet": False},
    )

    def fake_embed(api_key, parts, **kwargs):
        txt = " ".join(str(p.get("text") or "") for p in parts).lower()
        if "deep research dossier" in txt:
            return [0.05, 0.05, 0.95] + [0.0] * 765
        if "ibuprofen" in txt or "cox" in txt or "nsaid" in txt:
            return [0.95, 0.05, 0.0] + [0.0] * 765
        if "caffeine" in txt or "xanthine" in txt or "cns" in txt:
            return [0.05, 0.95, 0.0] + [0.0] * 765
        return [0.1, 0.1, 0.9] + [0.0] * 765

    monkeypatch.setattr(memory, "call_gemini_embed", fake_embed)
    r_idx = client.post("/api/mollab/memory/reindex")
    assert r_idx.status_code == 200, r_idx.text
    idx_data = r_idx.json()
    assert idx_data["indexed_compounds"] == 2
    assert idx_data["indexed_reports"] == 1

    r_mem = client.post("/api/mollab/memory/search", json={"query": "NSAID COX inhibitor"})
    assert r_mem.status_code == 200, r_mem.text
    hits = r_mem.json()["hits"]
    assert len(hits) >= 2
    assert hits[0]["title"] == "Ibuprofen"
    assert hits[0]["similarity"] > hits[1]["similarity"]

    # 6. Local GPU Engines Status, Honest TxGemma / CellGemma modes
    r_gpu = client.get("/api/mollab/gpu-engines/status")
    assert r_gpu.status_code == 200
    assert any(e["id"] == "txgemma" for e in r_gpu.json()["engines"])

    # Force cache-absent branch so offline unit tests never trigger multi-GB local GPU model load
    monkeypatch.setattr(gpu_models, "_hf_model_snapshot", lambda _prefix: None)
    monkeypatch.setattr(gpu_models, "_hf_model_cached", lambda _prefix: None)

    # With allow_gemini_second_opinion=False and local weights absent, returns honest non-fabricated result
    r_tx_honest = client.post(
        "/api/mollab/txgemma/consensus",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "allow_gemini_second_opinion": False},
    )
    assert r_tx_honest.status_code == 200, r_tx_honest.text
    assert r_tx_honest.json()["local_txgemma_ready"] is False
    assert r_tx_honest.json()["is_llm_second_opinion"] is False

    # With allow_gemini_second_opinion=True, explicitly discloses gemini-4-carbon second opinion
    monkeypatch.setattr(
        gpu_models,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "predictions": [
                {"key": "hERG", "positive_prob": 0.09, "call": "Negative", "rationale": "Neutral polar xanthine lacks basic amine."},
                {"key": "DILI", "positive_prob": 0.78, "call": "Positive", "rationale": "Agrees with high DILI classifier score."},
            ]
        },
    )
    r_tx_llm = client.post(
        "/api/mollab/txgemma/consensus",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "endpoints": ["hERG", "DILI"], "allow_gemini_second_opinion": True},
    )
    assert r_tx_llm.status_code == 200, r_tx_llm.text
    tx_llm = r_tx_llm.json()
    assert tx_llm["is_llm_second_opinion"] is True
    assert tx_llm["agreement_pct"] == pytest.approx(100.0)

    monkeypatch.setattr(
        gpu_models,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "summary": "Mild xenobiotic adaptation in HepG2 with low acute cytotoxicity.",
            "cytotoxicity_risk": "Low",
            "upregulated_genes": ["CYP1A2", "HMOX1"],
            "downregulated_genes": ["ALB"],
            "pathways": [
                {"pathway": "Oxidative Stress (Nrf2)", "direction": "Neutral", "score": 0.15, "mechanism": "Low electrophile load"}
            ],
        },
    )
    r_cg = client.post(
        "/api/mollab/cellgemma/perturbation",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "cell_line": "HepG2", "dose_um": 10.0, "allow_gemini_estimate": True},
    )
    assert r_cg.status_code == 200, r_cg.text
    assert r_cg.json()["is_llm_estimate"] is True
    assert r_cg.json()["cytotoxicity_risk"] == "Low"

    r_panels = client.get("/api/mollab/cached-panels?smiles=CN1C=NC2=C1C(=O)N(C(=O)N2C)C")
    assert r_panels.status_code == 200, r_panels.text
    panels = r_panels.json()
    assert panels["txgemma"] is not None and panels["txgemma"]["cached"] is True
    assert panels["cellgemma"] is not None and panels["cellgemma"]["cached"] is True

    # 7. Boltz-2 / AlphaFold 3 Co-Folding Prep + mmCIF Import & 3D PLIF
    r_prep = client.post(
        "/api/mollab/cofolding/prepare",
        json={
            "protein_sequence": "MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSH",
            "ligand_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "ligand_name": "Caffeine",
            "target_name": "Test Hemoglobin Chain",
        },
    )
    assert r_prep.status_code == 200, r_prep.text
    prep = r_prep.json()
    assert "version: 1" in prep["boltz_yaml"]
    assert "alphafold3" in prep["af3_json"]
    assert "MIT" in prep["engine_licenses"]["boltz2"]
    assert "CC-BY-NC-SA 4.0" in prep["engine_licenses"]["af3"]

    synthetic_cif = "\n".join(
        [
            "data_test_complex",
            "loop_",
            "_atom_site.group_PDB",
            "_atom_site.id",
            "_atom_site.type_symbol",
            "_atom_site.label_atom_id",
            "_atom_site.label_comp_id",
            "_atom_site.label_asym_id",
            "_atom_site.label_seq_id",
            "_atom_site.Cartn_x",
            "_atom_site.Cartn_y",
            "_atom_site.Cartn_z",
            "ATOM 1 O OG SER A 101 0.000 0.000 2.800",
            "ATOM 2 C CB LEU A 102 3.400 0.000 0.000",
            "HETATM 3 N N1 LIG B 1 0.000 0.000 0.000",
            "HETATM 4 C C2 LIG B 1 0.100 0.200 0.100",
        ]
    )
    r_imp = client.post(
        "/api/mollab/cofolding/import",
        files={"file": ("pred_complex.cif", synthetic_cif.encode("utf-8"), "chemical/x-cif")},
        data={
            "ligand_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "target_name": "EGFR Kinase",
            "engine": "boltz2",
            "iptm": "0.87",
            "plddt": "91.2",
        },
    )
    assert r_imp.status_code == 200, r_imp.text
    imp = r_imp.json()
    assert imp["status"] == "completed"
    assert imp["complex_format"] == "cif"
    assert imp["iptm"] == pytest.approx(0.87)
    assert any(inter["residue"] == "SER101" and inter["interaction_type"] == "H-Bond" for inter in imp["plif"])
    assert len(client.get("/api/mollab/cofolding/jobs").json()) >= 1


def test_mollab_doc2mol_history_repair_analytics_and_exports(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "US11234567B2 Benzamide Inhibitors",
            "source_type": "Patent",
            "target_name": "EGFR",
            "assay_summary": "HTRF kinase IC50 (nM)",
            "markush_core_smiles": "O=C(Nc1ccc([*:1])cc1)c1ccccc1",
            "compounds": [
                {
                    "compound_id": "Ex1",
                    "name": "Benzanilide-H",
                    "smiles": "O=C(Nc1ccccc1)c1ccccc1",
                    "r_group_label": "R=H",
                    "assay_type": "IC50",
                    "assay_value": "1000",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "Ex2",
                    "name": "Benzanilide-4F",
                    "smiles": "O=C(Nc1ccc(F)cc1)c1ccccc1",
                    "r_group_label": "R=4-F",
                    "assay_type": "IC50",
                    "assay_value": "10",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "Ex3-bad",
                    "name": "BrokenEntry",
                    "smiles": "NOT_A_VALID_SMILES",
                    "r_group_label": "R=4-Me",
                    "assay_type": "IC50",
                    "assay_value": "500",
                    "assay_units": "nM",
                },
            ],
        },
    )

    r_ext = client.post(
        "/api/mollab/literature/extract",
        data={"patent_number": "US-11234567-B2", "context_hint": "Examples 1-3"},
    )
    assert r_ext.status_code == 200, r_ext.text
    ext = r_ext.json()
    ext_id = ext["id"]
    assert isinstance(ext_id, int) and ext_id > 0
    assert "US11234567B2" in ext["source_ref"]
    assert ext["validated_count"] == 2
    assert len(ext["unparsed_items"]) == 1
    assert ext["markush_core_svg"].startswith("<svg") or "<svg" in ext["markush_core_svg"]
    assert ext["compounds"][0]["pchembl_est"] == pytest.approx(6.0)
    assert ext["compounds"][1]["pchembl_est"] == pytest.approx(8.0)
    assert ext["compounds"][0]["lle"] is not None

    # 1. Persistent history listing & retrieval
    runs = client.get("/api/mollab/doc2mol/extractions").json()
    assert any(r["id"] == ext_id and r["validated_count"] == 2 and r["unparsed_count"] == 1 for r in runs)
    fetched = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}").json()
    assert fetched["document_title"] == "US11234567B2 Benzamide Inhibitors"

    # 2. Inline repair of unparsed entry + Markush R-group attachment
    r_rep = client.post(
        f"/api/mollab/doc2mol/extractions/{ext_id}/repair",
        json={
            "action": "upsert",
            "compound_id": "Ex3",
            "name": "Benzanilide-4Me",
            "smiles": "Cc1ccc(NC(=O)c2ccccc2)cc1",
            "r_group_label": "R=4-Me",
            "assay_type": "IC50",
            "assay_value": "500",
            "assay_units": "nM",
            "unparsed_index": 0,
        },
    )
    assert r_rep.status_code == 200, r_rep.text
    rep = r_rep.json()
    assert rep["validated_count"] == 3
    assert len(rep["unparsed_items"]) == 0

    r_att = client.post(
        f"/api/mollab/doc2mol/extractions/{ext_id}/repair",
        json={
            "action": "attach_markush",
            "compound_id": "Ex4",
            "name": "Benzanilide-4Cl",
            "r_group_smiles": "[*:1]Cl",
            "r_group_label": "R=4-Cl",
            "assay_type": "IC50",
            "assay_value": "50",
            "assay_units": "nM",
        },
    )
    assert r_att.status_code == 200, r_att.text
    att = r_att.json()
    assert att["validated_count"] == 4
    assert any("Cl" in c["canonical_smiles"] for c in att["compounds"])

    # 3. Series SAR analytics (ADMET-AI + LLE + Activity Cliffs + MMPs)
    monkeypatch.setattr(
        doc2mol,
        "predict_admet_batch",
        lambda conn, smiles_list, force=False: {
            smi: {
                "available": True,
                "device": "mock-cuda",
                "raw": {
                    "hERG": 0.18 if "F" in smi else 0.42,
                    "DILI": 0.22,
                    "AMES": 0.11,
                    "BBB_Martins": 0.74,
                    "Bioavailability_Ma": 0.85,
                    "Solubility_AqSolDB": -3.1,
                },
            }
            for smi in smiles_list
        },
    )
    r_ana = client.post(f"/api/mollab/doc2mol/extractions/{ext_id}/analyze")
    assert r_ana.status_code == 200, r_ana.text
    ana = r_ana.json()
    assert ana["admet_available"] is True
    assert ana["summary"]["total_compounds"] == 4
    assert ana["summary"]["best_pchembl"] == pytest.approx(8.0)
    assert len(ana["activity_cliffs"]) >= 1
    assert len(ana["mmps"]) >= 1
    assert all(c["herg_prob"] is not None for c in ana["compounds"])

    # 4. Curated SDF & CSV exports preserving assays + ADMET tags
    r_sdf = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}/export?format=sdf")
    assert r_sdf.status_code == 200, r_sdf.text
    assert ">  <pChEMBL_Est>" in r_sdf.text
    assert ">  <LLE>" in r_sdf.text
    assert "$$$$" in r_sdf.text

    r_csv = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}/export?format=csv")
    assert r_csv.status_code == 200, r_csv.text
    assert "compound_id,name,canonical_smiles" in r_csv.text
    assert "Ex2,Benzanilide-4F" in r_csv.text

    # 5. Cleanup deletion
    r_del = client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}")
    assert r_del.status_code == 200 and r_del.json()["deleted"] is True
    assert client.get(f"/api/mollab/doc2mol/extractions/{ext_id}").status_code == 404


def test_mollab_agro_mode_and_wide_net_discovery(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Profiler returns agrochemical Tice rules, Briggs plant mobility, and soil/aquatic fate
    r_prof = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D"},
    )
    assert r_prof.status_code == 200, r_prof.text
    agro = r_prof.json().get("agro")
    assert agro is not None
    assert agro["tice_herbicide_pass"] is True
    assert agro["phloem_mobile"] is True
    assert "Phloem" in agro["mobility_class"] or "Ambimobile" in agro["mobility_class"]
    assert agro["herbicide_score"] >= 60.0

    # Discovery profile metadata endpoint
    r_meta = client.get("/api/mollab/discovery/profiles")
    assert r_meta.status_code == 200
    assert r_meta.json()["starter_library_count"] >= 25

    # 2. BRICS scaffold hopping from Agro actives
    r_brics = client.post(
        "/api/mollab/discovery/brics",
        json={
            "seed_smiles": [
                "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
            ],
            "max_generated": 20,
        },
    )
    assert r_brics.status_code == 200, r_brics.text
    brics = r_brics.json()
    assert brics["seed_count"] == 2
    assert brics["generated_count"] >= 1

    # 3. Train a local Ridge + RandomForest QSAR model
    labeled_rows = "\n".join(
        [
            "O=C(O)COc1ccc(Cl)cc1Cl, 6.2",
            "COc1c(Cl)ccc(Cl)c1C(=O)O, 6.5",
            "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1, 8.1",
            "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1, 7.6",
            "O=c1ccc2ccc(O)cc2o1, 5.1",
            "CN1C=NC2=C1C(=O)N(C(=O)N2C)C, 4.3",
            "CC(C)Cc1ccc(C(C)C(=O)O)cc1, 5.4",
            "O=C(Nc1ccccc1)c1ccccc1, 5.8",
        ]
    )
    r_qsar = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Herbicide Test QSAR",
            "target_name": "HPPD",
            "domain_profile": "agro_herbicide",
            "labeled_text": labeled_rows,
        },
    )
    assert r_qsar.status_code == 200, r_qsar.text
    q_mod = r_qsar.json()
    q_id = q_mod["id"]
    assert q_mod["n_train"] == 8
    assert q_mod["rmse_cv"] is not None

    # 4. Run full Wide-Net 3-tier funnel (starter + BRICS + 3D USRCAT + QSAR + patent filter)
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Herbicide Wide-Net Screen",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "true",
            "brics_seed_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1\nO=C(O)COc1ccc(Cl)cc1Cl",
            "brics_max_generated": "15",
            "reference_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "use_3d_usrcat": "true",
            "exclude_smiles": "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
            "filter_patent_overlaps": "true",
            "patent_tanimoto_cutoff": "0.85",
            "qsar_model_id": str(q_id),
            "run_admet": "true",
            "top_n": "15",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    run_id = scr["id"]
    assert isinstance(run_id, int) and run_id > 0
    assert scr["summary"]["invalid_count"] == 0
    assert scr["summary"]["used_usrcat"] is True
    assert scr["summary"]["patent_filtered_count"] >= 1
    assert len(scr["hits"]) >= 10
    top0 = scr["hits"][0]
    assert top0["rank"] == 1
    assert top0["predicted_pchembl"] is not None
    assert top0["usrcat_sim"] is not None
    assert top0["max_patent_tanimoto"] is not None
    assert top0["agro"] is not None

    # 5. History retrieval & cleanup
    assert any(r["id"] == run_id for r in client.get("/api/mollab/discovery/runs").json())
    assert client.get(f"/api/mollab/discovery/runs/{run_id}").status_code == 200
    assert client.delete(f"/api/mollab/discovery/runs/{run_id}").json()["deleted"] is True
    assert client.delete(f"/api/mollab/discovery/qsar/models/{q_id}").json()["deleted"] is True


def test_mollab_structural_alerts_custom_smarts_and_discovery_pruning(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Profile 4-nitrophenol -> ICH M7 aromatic nitro high-severity alert with remediation + SVG
    res_nitro = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=[N+]([O-])c1ccc(O)cc1", "domain_profile": "pharma"},
    )
    assert res_nitro.status_code == 200, res_nitro.text
    nitro_alerts = res_nitro.json()["alerts"]
    ich_hits = [a for a in nitro_alerts if a["catalog"] == "ICH M7" and a["severity"] == "high"]
    assert ich_hits, f"Expected ICH M7 high alert, got: {nitro_alerts}"
    assert ich_hits[0].get("remediation")
    assert "<svg" in (ich_hits[0].get("svg") or "")

    # 2. Profile PFAS acid in agro_herbicide -> Agro / Ecotox high-severity PFAS alert
    res_pfas = client.post(
        "/api/mollab/profile",
        json={"smiles": "FC(F)(F)C(F)(F)C(=O)O", "domain_profile": "agro_herbicide"},
    )
    assert res_pfas.status_code == 200, res_pfas.text
    pfas_alerts = res_pfas.json()["alerts"]
    assert any(
        a["catalog"] == "Agro / Ecotox" and a["severity"] == "high" and "PFAS" in a["description"]
        for a in pfas_alerts
    ), f"Expected Agro / Ecotox PFAS high alert, got: {pfas_alerts}"

    # 3. Custom SMARTS lifecycle: reject invalid, create valid, screen + test draft, profile, disable, delete
    bad_custom = client.post(
        "/api/mollab/alerts/custom",
        json={"name": "Bad", "smarts": "[C(invalid", "severity": "high", "domain": "all"},
    )
    assert bad_custom.status_code == 400

    create_res = client.post(
        "/api/mollab/alerts/custom",
        json={
            "name": "Pyridine Core Flag",
            "smarts": "c1ccncc1",
            "severity": "high",
            "domain": "all",
            "remediation": "Swap pyridine for pyrimidine or phenyl.",
        },
    )
    assert create_res.status_code == 200, create_res.text
    rule_id = create_res.json()["id"]

    listed = client.get("/api/mollab/alerts/custom").json()
    assert any(r["id"] == rule_id and r["enabled"] is True for r in listed)

    screen_res = client.post(
        "/api/mollab/alerts/screen",
        json={
            "smiles": "c1ccncc1",
            "domain_profile": "pharma",
            "test_smarts": "[nX2]1ccccc1",
        },
    )
    assert screen_res.status_code == 200, screen_res.text
    screen_data = screen_res.json()
    assert screen_data["test_smarts_match_count"] >= 1
    assert "<svg" in (screen_data.get("test_smarts_svg") or "")
    assert any("Pyridine Core Flag" in a["description"] for a in screen_data["alerts"])

    prof_with_custom = client.post("/api/mollab/profile", json={"smiles": "c1ccncc1"}).json()
    assert any("Pyridine Core Flag" in a["description"] for a in prof_with_custom["alerts"])

    patch_res = client.patch(f"/api/mollab/alerts/custom/{rule_id}", json={"enabled": False})
    assert patch_res.status_code == 200 and patch_res.json()["enabled"] is False

    prof_disabled = client.post("/api/mollab/profile", json={"smiles": "c1ccncc1"}).json()
    assert not any("Pyridine Core Flag" in a["description"] for a in prof_disabled["alerts"])

    del_rule = client.delete(f"/api/mollab/alerts/custom/{rule_id}")
    assert del_rule.status_code == 200 and del_rule.json()["deleted"] is True

    # 4. Wide-net discovery pruning of high-severity alerts
    disc_res = client.post(
        "/api/mollab/discovery/screen",
        data={
            "name": "Alert Pruning Test",
            "domain_profile": "pharma",
            "include_starter_library": "true",
            "raw_smiles_text": "O=[N+]([O-])c1ccc(O)cc1",
            "prune_high_alerts": "true",
            "top_k": "20",
        },
    )
    assert disc_res.status_code == 200, disc_res.text
    disc_data = disc_res.json()
    assert disc_data["summary"]["alerts_pruned_count"] >= 1
    assert all(hit["high_alerts_count"] == 0 for hit in disc_data["hits"])
    assert client.delete(f"/api/mollab/discovery/runs/{disc_data['id']}").json()["deleted"] is True


def test_mollab_herbicide_default_and_doc2mol_timeout_guard(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    # 1. Profile without domain_profile defaults to agro_herbicide -> PFAS triggers Agro / Ecotox alert
    res_def = client.post(
        "/api/mollab/profile",
        json={"smiles": "FC(F)(F)C(F)(F)C(=O)O", "include_admet": False},
    )
    assert res_def.status_code == 200, res_def.text
    def_alerts = res_def.json()["alerts"]
    assert any(
        a["catalog"] == "Agro / Ecotox" and a["severity"] == "high" and "PFAS" in a["description"]
        for a in def_alerts
    ), f"Expected Agro / Ecotox PFAS alert by default (agro_herbicide), got: {def_alerts}"

    # 2. Vision SAR extraction passes generous timeouts and skips pointless PubChem lookups
    captured_calls = []
    resolved_terms = []

    def fake_multimodal(api_key, prompt, **kwargs):
        captured_calls.append(dict(kwargs))
        return {
            "document_title": "Herbicide Vision Table",
            "source_type": "Slide / Table",
            "target_name": "HPPD",
            "assay_summary": "Pre-emergence assay",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "1a",
                    "name": "Mesotrione",
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "assay_type": "IC50",
                    "assay_value": "15",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "12a",
                    "name": "Compound 12a",
                    "smiles": "NOT_A_SMILES",
                    "assay_type": "IC50",
                    "assay_value": "50",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "12b",
                    "name": "C1CCC(invalid",
                    "smiles": "C1CCC(invalid",
                    "assay_type": "IC50",
                    "assay_value": "80",
                    "assay_units": "nM",
                },
            ],
        }

    def fake_resolve(conn, term):
        resolved_terms.append(term)
        raise ValueError("not found")

    monkeypatch.setattr(literature, "call_gemini_multimodal_json", fake_multimodal)
    monkeypatch.setattr(doc2mol, "resolve_compound_name", fake_resolve)

    r_deep = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"use_deep_reasoning": "true"},
    )
    assert r_deep.status_code == 200, r_deep.text
    d_deep = r_deep.json()
    assert d_deep["validated_count"] == 1
    assert len(d_deep["unparsed_entries"]) == 2
    assert captured_calls[0]["timeout"] >= 200
    assert captured_calls[0]["thinking_level"] == "HIGH"
    # Neither generic "Compound 12a" nor broken SMILES "C1CCC(invalid" should trigger network lookups
    assert resolved_terms == []

    r_fast = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"use_deep_reasoning": "false"},
    )
    assert r_fast.status_code == 200, r_fast.text
    assert captured_calls[1]["timeout"] >= 100
    assert "thinking_level" not in captured_calls[1]

    for ext_id in (d_deep["id"], r_fast.json()["id"]):
        assert client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}").json()["deleted"] is True


def test_mollab_pubmed_direct_fetch_and_name_resolution(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    monkeypatch.setattr(
        literature,
        "_fetch_pubmed_or_pmc_text",
        lambda url: (
            "PubMed ID: PMID:31575290\n\n"
            "Title: Exploring the neuroregenerative potential of tacrolimus.\n\n"
            "MeSH Chemicals: Calcineurin Inhibitors, Tacrolimus\n\n"
            "Abstract:\nTacrolimus (FK506) promotes nerve regeneration via FKBP52."
        ),
    )

    seen_calls = []

    def fake_gemini_json(api_key, prompt, **kwargs):
        seen_calls.append({"prompt": prompt, "kwargs": dict(kwargs)})
        return {
            "document_title": "Exploring the neuroregenerative potential of tacrolimus.",
            "source_type": "Journal Paper",
            "target_name": "FKBP52 / Calcineurin",
            "assay_summary": "Preclinical peripheral nerve regeneration review",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "1",
                    "name": "tacrolimus",
                    "smiles": "",
                    "notes": "Binds FKBP52",
                }
            ],
        }

    monkeypatch.setattr(literature, "call_gemini_json", fake_gemini_json)
    monkeypatch.setattr(
        doc2mol,
        "resolve_compound_name",
        lambda conn, nm: {
            "query": nm,
            "name": "Tacrolimus",
            "canonical_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "source": "PubChem",
        },
    )

    res = client.post(
        "/api/mollab/literature/extract",
        data={
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/31575290/",
            "use_deep_reasoning": "false",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["validated_count"] == 1
    assert body["compounds"][0]["name"] == "tacrolimus"
    assert body["compounds"][0]["canonical_smiles"] == "Cn1c(=O)c2c(ncn2C)n(C)c1=O"
    assert seen_calls[0]["kwargs"].get("url_context") is not True
    assert "PMID:31575290" in seen_calls[0]["prompt"]
    assert client.delete(f"/api/mollab/doc2mol/extractions/{body['id']}").json()["deleted"] is True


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


def test_mollab_doc2mol_async_progress_and_hrac_targets(mollab_client, monkeypatch):
    import time
    from app.apps.mollab import literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    r_tgts = client.get("/api/mollab/docking/targets")
    assert r_tgts.status_code == 200, r_tgts.text
    targets = {t["pdb_id"]: t for t in r_tgts.json()}
    expected_moa = {
        "6J63": "HRAC 27",
        "1YHY": "HRAC 2",
        "1SEZ": "HRAC 14",
        "1G6S": "HRAC 9",
        "2FBW": "FRAC 7",
    }
    for pid, moa in expected_moa.items():
        assert targets[pid]["moa_code"] == moa
        assert len(targets[pid]["resistance_sites"]) >= 3

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "document_title": "Mock HPPD Triketone SAR",
            "source_type": "Text Snippet",
            "target_name": "HPPD",
            "assay_summary": "Arabidopsis HPPD IC50",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "Cmpd-1",
                    "name": "Mesotrione",
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "assay_type": "IC50",
                    "assay_value": "12",
                    "assay_units": "nM",
                    "pchembl_est": 7.92,
                },
                {
                    "compound_id": "Cmpd-2",
                    "name": "2,4-D",
                    "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
                    "assay_type": "IC50",
                    "assay_value": "450",
                    "assay_units": "nM",
                    "pchembl_est": 6.35,
                },
            ],
        },
    )

    r_start = client.post(
        "/api/mollab/doc2mol/extract/start",
        data={
            "raw_text": "Mesotrione IC50 = 12 nM; 2,4-D IC50 = 450 nM",
            "use_deep_reasoning": "false",
        },
    )
    assert r_start.status_code == 200, r_start.text
    job = r_start.json()
    job_id = job["job_id"]

    deadline = time.time() + 10.0
    while job["status"] == "running" and time.time() < deadline:
        time.sleep(0.05)
        r_poll = client.get(f"/api/mollab/doc2mol/extract/jobs/{job_id}")
        assert r_poll.status_code == 200, r_poll.text
        job = r_poll.json()

    assert job["status"] == "completed", job
    assert [s["status"] for s in job["stages"]] == ["done", "done", "done"]
    assert job["validated_count"] == 2
    assert job["result"] is not None
    assert job["result"]["validated_count"] == 2
    ext_id = job["result"]["id"]
    assert ext_id is not None
    assert client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}").json()["deleted"] is True

    r_missing = client.get("/api/mollab/doc2mol/extract/jobs/nonexistent")
    assert r_missing.status_code == 404


def test_mollab_phase_a_agro_alerts_endocrine_and_ghs(mollab_client, monkeypatch):
    from app.apps.mollab import agro as agro_mod
    from app.apps.mollab import chem as chem_mod
    from app.apps.mollab import external as ext_mod

    _, _, client, _ = mollab_client

    # 1. Neonicotinoid pollinator alert + EU cut-off flag (Imidacloprid)
    r_neo = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1", "name": "Imidacloprid", "domain_profile": "agro_insecticide"},
    )
    assert r_neo.status_code == 200, r_neo.text
    neo = r_neo.json()
    assert any("Neonicotinoid" in a["description"] and a["severity"] == "high" for a in neo["alerts"]), neo["alerts"]
    assert any("Pollinator" in cf["criterion"] and cf["severity"] == "high" for cf in neo["agro"]["cutoff_flags"])

    # 2. OECD PFAS / TFA-forming aryl-CF3 + 1,2,4-triazole conazole alerts
    r_cf3 = client.post(
        "/api/mollab/profile",
        json={"smiles": "FC(F)(F)c1ccccc1C(=O)O", "domain_profile": "agro_herbicide"},
    )
    assert r_cf3.status_code == 200, r_cf3.text
    cf3 = r_cf3.json()
    assert any("TFA-Forming" in a["description"] for a in cf3["alerts"]), cf3["alerts"]
    assert any("Groundwater / TFA" in cf["criterion"] for cf in cf3["agro"]["cutoff_flags"])

    r_tri = client.post(
        "/api/mollab/profile",
        json={"smiles": "c1ncnn1CCc2ccccc2", "domain_profile": "agro_fungicide"},
    )
    assert r_tri.status_code == 200, r_tri.text
    assert any("Triazole" in a["description"] for a in r_tri.json()["alerts"])

    # 3. Direct unit check on compute_agro_profile Tox21 Endocrine Disruption & Carcinogenicity cut-offs
    prof_clean = chem_mod.compute_full_rdkit_profile("O=C(O)COc1ccc(Cl)cc1Cl", domain_profile="agro_herbicide")
    prof_clean.pop("mol", None)
    agro_safe = agro_mod.compute_agro_profile(
        prof_clean,
        {"AMES": 0.05, "DILI": 0.08, "ClinTox": 0.04, "hERG": 0.05, "Carcinogens_Lagunin": 0.05, "LD50_Zhu": 1.6, "NR-AR": 0.04, "NR-ER": 0.05, "NR-Aromatase": 0.04},
    )
    agro_risky = agro_mod.compute_agro_profile(
        prof_clean,
        {"AMES": 0.05, "DILI": 0.08, "ClinTox": 0.04, "hERG": 0.05, "Carcinogens_Lagunin": 0.78, "LD50_Zhu": 1.6, "NR-AR": 0.12, "NR-ER": 0.71, "NR-Aromatase": 0.82},
    )
    assert agro_risky["endocrine_risk_level"] == "High"
    assert agro_risky["endocrine_risk_score"] == 0.82
    assert agro_risky["mammalian_safety_score"] < agro_safe["mammalian_safety_score"]
    assert agro_risky["hazard_summary"] == "High"
    criteria = {c["criterion"] for c in agro_risky["cutoff_flags"]}
    assert "Endocrine Disruption (ED)" in criteria
    assert "CMR · Carcinogenicity" in criteria

    # 4. PubChem GHS Regulatory Hazard lookup (mocked HTTP) + 7d SQLite cache
    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    calls: list[str] = []

    def _fake_get(url: str, **_kwargs):
        calls.append(url)
        if "pug_view" in url:
            return _FakeResp(
                200,
                {
                    "Record": {
                        "Section": [
                            {
                                "TOCHeading": "GHS Classification",
                                "Information": [
                                    {"Name": "Signal", "Value": {"StringWithMarkup": [{"String": "Danger"}]}},
                                    {
                                        "Name": "Pictogram(s)",
                                        "Value": {
                                            "StringWithMarkup": [
                                                {
                                                    "String": "",
                                                    "Markup": [
                                                        {"Type": "Icon", "Extra": "Health Hazard"},
                                                        {"Type": "Icon", "Extra": "Environmental Hazard"},
                                                    ],
                                                }
                                            ]
                                        },
                                    },
                                    {
                                        "Name": "GHS Hazard Statements",
                                        "Value": {
                                            "StringWithMarkup": [
                                                {"String": "H350: May cause cancer"},
                                                {"String": "H410: Very toxic to aquatic life with long lasting effects"},
                                                {"String": "H319: Causes serious eye irritation"},
                                            ]
                                        },
                                    },
                                ],
                            }
                        ]
                    }
                },
            )
        if "INCHIKEY/RYM" in url.upper():
            return _FakeResp(404, {})
        return _FakeResp(200, {"IdentifierList": {"CID": [123456]}})

    monkeypatch.setattr(ext_mod.requests, "get", _fake_get)

    r_ghs = client.get("/api/mollab/hazards/ghs", params={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl"})
    assert r_ghs.status_code == 200, r_ghs.text
    ghs = r_ghs.json()
    assert ghs["found"] is True
    assert ghs["cid"] == 123456
    assert ghs["signal_word"] == "Danger"
    assert "Health Hazard" in ghs["pictograms"]
    assert "H350" in ghs["high_concern_codes"]
    assert "H410" in ghs["high_concern_codes"]
    assert ghs["cached"] is False

    # Second call served cleanly from cache without external HTTP calls
    prev_calls = len(calls)
    r_ghs2 = client.get("/api/mollab/hazards/ghs", params={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl"})
    assert r_ghs2.status_code == 200
    assert r_ghs2.json()["cached"] is True
    assert len(calls) == prev_calls

    # Unknown InChIKey (404) returns found=False cleanly
    r_ghs_404 = client.get("/api/mollab/hazards/ghs", params={"smiles": "RYMABCDEFGHIJK-UHFFFAOYSA-N"})
    assert r_ghs_404.status_code == 200
    assert r_ghs_404.json()["found"] is False


def test_mollab_phase_b_apistox_efsa_and_eu_watchlist(mollab_client):
    import io
    import openpyxl
    from app.apps.mollab import db as mollab_db
    from app.apps.mollab import hazard_datasets as hz

    _, m_db, client, _ = mollab_client

    # 1. Watchlist auto-seeding + exact / proximity screening (Atrazine & near analog)
    r_st = client.get("/api/mollab/datasets/status")
    assert r_st.status_code == 200, r_st.text
    ds_map = {d["dataset_key"]: d for d in r_st.json()["datasets"]}
    assert ds_map["eu_watchlist"]["row_count"] >= 40

    r_atz = client.get("/api/mollab/hazards/datasets", params={"smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"})
    assert r_atz.status_code == 200, r_atz.text
    atz = r_atz.json()
    assert atz["efsa_regulatory"]["banned_or_flagged_proximity"] is True
    assert atz["efsa_regulatory"]["exact_match"]["regulatory_status"] == "EU Non-Approved"

    # Close analog to Atrazine (propoxy/isopropyl-chlorotriazine): should trigger proximity banner
    r_near = client.get("/api/mollab/hazards/datasets", params={"smiles": "CC(C)Nc1nc(Cl)nc(NCCC)n1"})
    assert r_near.status_code == 200
    assert r_near.json()["efsa_regulatory"]["banned_or_flagged_proximity"] is True
    assert "Tanimoto to Atrazine" in r_near.json()["efsa_regulatory"]["proximity_summary"]

    # 2. ApisTox CSV ingestion + ML bee classifier training
    rows_csv = [
        "name,CID,CAS,SMILES,source,year,toxicity_type,herbicide,fungicide,insecticide,other_agrochemical,label,ppdb_level",
        "Imidacloprid,86418,138261-41-3,O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1,ECOTOX,1994,Contact,0,0,1,0,1,2",
        "Clothianidin,213027,210880-92-5,CNC(=N[N+](=O)[O-])NCc1cnc(Cl)s1,ECOTOX,2001,Oral,0,0,1,0,1,2",
        "Thiamethoxam,107646,153719-23-4,CN1COCN(Cc2cnc(Cl)s2)C1=N[N+](=O)[O-],PPDB,1999,Contact,0,0,1,0,1,2",
        "Chlorpyrifos,2730,2921-88-2,CCOP(=S)(OCC)Oc1nc(Cl)c(Cl)cc1Cl,ECOTOX,1968,Contact,0,0,1,0,1,2",
        "Parathion,991,56-38-2,CCOP(=S)(OCC)Oc1ccc([N+](=O)[O-])cc1,ECOTOX,1950,Contact,0,0,1,0,1,2",
        "Diazinon,3017,333-41-5,CCOP(=S)(OCC)Oc1cc(C)nc(C(C)C)n1,ECOTOX,1955,Contact,0,0,1,0,1,2",
        "Malathion,4004,121-75-5,CCOC(=O)CC(SP(=S)(OC)OC)C(=O)OCC,ECOTOX,1954,Contact,0,0,1,0,1,2",
        "Dimethoate,3082,60-51-5,CNC(=O)CSP(=S)(OC)OC,PPDB,1962,Oral,0,0,1,0,1,2",
        "Carbofuran,2566,1563-66-2,CNC(=O)Oc1cccc2c1OC(C)(C)C2,ECOTOX,1969,Contact,0,0,1,0,1,2",
        "Fipronil,3352,120068-37-3,N#Cc1nn(-c2c(Cl)cc(C(F)(F)F)cc2Cl)c(N)c1S(=O)C(F)(F)F,PPDB,1995,Contact,0,0,1,0,1,2",
        "2_4_D,1486,94-75-7,O=C(O)COc1ccc(Cl)cc1Cl,PPDB,1945,Contact,1,0,0,0,0,0",
        "Atrazine,2256,1912-24-9,CCNc1nc(Cl)nc(NC(C)C)n1,PPDB,1960,Contact,1,0,0,0,0,0",
        "Simazine,5216,122-34-9,CCNc1nc(Cl)nc(NCC)n1,ECOTOX,1958,Contact,1,0,0,0,0,0",
        "Diuron,3120,330-54-1,CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1,PPDB,1956,Contact,1,0,0,0,0,0",
        "Linuron,9502,330-55-2,CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1,PPDB,1962,Contact,1,0,0,0,0,0",
        "Mesotrione,175967,104206-82-8,CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1,PPDB,2001,Contact,1,0,0,0,0,0",
        "Boscalid,213013,188425-85-6,O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl,PPDB,2003,Contact,0,1,0,0,0,0",
        "Captan,8606,133-06-2,O=C1C2CC=CCC2C(=O)N1SC(Cl)(Cl)Cl,ECOTOX,1953,Contact,0,1,0,0,0,0",
        "Picloram,15965,1918-02-1,Nc1c(Cl)nc(C(=O)O)c(Cl)c1Cl,PPDB,1965,Contact,1,0,0,0,0,0",
        "Metribuzin,30479,21087-64-9,Cc1nnc(C(C)(C)C)c(=O)n1N,PPDB,1973,Contact,1,0,0,0,0,0",
    ]
    conn = mollab_db.get_mollab_connection(m_db)
    try:
        api_res = hz.sync_apistox_dataset(conn, csv_text="\n".join(rows_csv))
        assert api_res["row_count"] == 20
        assert api_res["trained"] is True
        assert api_res["cv_roc_auc"] is not None

        # 3. Minimal EFSA OpenFoodTox Excel ingestion with XML hex escaping
        def _xlsx_bytes(headers, data_rows):
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.append(headers)
            for dr in data_rows:
                ws.append(dr)
            buf = io.BytesIO()
            wb.save(buf)
            return buf.getvalue()

        blobs = {
            "SubstanceCharacterisation_KJ_2023.xlsx": _xlsx_bytes(
                ["Substance", "has", "Component", "CASNumber", "ECRefNo", "MolecularFormula", "smiles"],
                [["Test_x0028_Z_x0029_Quin", "as such", "TestQuin", "111-22-3", "", "C10H12O2", "COc1ccc(CC_x003D_O)cc1"]],
            ),
            "Genotoxicity_KJ_2023.xlsx": _xlsx_bytes(
                ["Substance", "Author", "Year", "OutputID", "Genotoxicity"],
                [["Test_x0028_Z_x0029_Quin", "EFSA", 2022, 999, "Positive"]],
            ),
            "ReferenceValues_KJ_2023.xlsx": _xlsx_bytes(
                ["Substance", "Author", "Year", "OutputID", "Assessment", "qualfier", "value", "unit", "Population"],
                [["Test_x0028_Z_x0029_Quin", "EFSA", 2022, 999, "ADI", "=", 0.02, "mg_x002F_kg bw_x002F_day", "Consumers"]],
            ),
            "ReferencePoints_KJ_2023.xlsx": _xlsx_bytes(
                ["Substance", "Author", "Year", "OutputID", "Study", "TestType", "Species", "Route", "DurationDays", "Endpoint", "qualifier", "value", "unit", "Effect", "Toxicity"],
                [["Test_x0028_Z_x0029_Quin", "EFSA", 2022, 999, "Ecotox _x0028_water compartment_x0029_", "acute", "Daphnia magna", "water", 2, "EC50", "=", 0.4, "mg_x002F_L", "immobilization", ""]],
            ),
        }
        efsa_res = hz.sync_efsa_openfoodtox_dataset(conn, file_blobs=blobs)
        assert efsa_res["row_count"] >= 1
    finally:
        conn.close()

    # Check exact EFSA Genotoxicity Positive + decoded ADI/Water Ecotox
    r_ef = client.get("/api/mollab/hazards/datasets", params={"smiles": "COc1ccc(CC=O)cc1"})
    assert r_ef.status_code == 200, r_ef.text
    ef_blk = r_ef.json()["efsa_regulatory"]
    assert ef_blk["banned_or_flagged_proximity"] is True
    assert ef_blk["exact_match"]["substance_name"] == "Test(Z)Quin"
    assert ef_blk["exact_match"]["genotoxicity"] == "Positive"
    assert "0.02 mg/kg" in ef_blk["exact_match"]["adi_text"]
    assert "Daphnia magna" in ef_blk["exact_match"]["ecotox_water_text"]

    # Check Compare endpoint includes bee_tox_risk & regulatory_flag
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Imidacloprid", "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"},
                {"name": "Atrazine", "smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"},
            ],
            "reference_index": 0,
            "include_admet": False,
            "include_pbpk": False,
            "domain_profile": "agro_insecticide",
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    rows = {r["name"]: r for r in r_cmp.json()["rows"]}
    assert rows["Imidacloprid"]["bee_tox_risk"] == "High"
    assert rows["Imidacloprid"]["bee_tox_prob"] is not None
    assert rows["Atrazine"]["regulatory_flag"] == "EU Non-Approved"


def test_mollab_epa_ecotox_ingestion_and_screening(mollab_client):
    import io
    import zipfile
    from app.apps.mollab import db as mollab_db
    from app.apps.mollab import hazard_datasets as hz

    _, m_db, client, _ = mollab_client

    # Build a synthetic EPA ECOTOX ASCII bulk zip matching official pipe-delimited headers
    chemicals_txt = "\n".join(
        [
            "cas_number|chemical_name|ecotox_group|dtxsid",
            "1912249|Atrazine||DTXSID9020112",
            "138261413|Imidacloprid||DTXSID5032442",
        ]
    )
    species_txt = "\n".join(
        [
            "species_number|common_name|latin_name|kingdom|phylum_division|subphylum_div|superclass|class|tax_order|family|genus|species|subspecies|variety|ecotox_group|ncbi_taxid",
            "1|Rainbow Trout|Oncorhynchus mykiss|Animalia||||Actinopterygii|||||||Fish;Standard Test Species|8022",
            "2|Water Flea|Daphnia magna|Animalia||||Branchiopoda|||||||Crustaceans;Standard Test Species|6669",
            "3|Green Algae|Raphidocelis subcapitata|Plantae|||||||||||Algae|3077",
            "4|Northern Bobwhite|Colinus virginianus|Animalia||||Aves|||||||Birds|9014",
            "5|Earthworm|Eisenia fetida|Animalia||||Clitellata|||||||Worms|6396",
        ]
    )
    tests_txt = "\n".join(
        [
            "test_id|test_cas|species_number|organism_habitat|media_type",
            "101|1912249|1|Water|Fresh water",
            "102|1912249|2|Water|Fresh water",
            "103|1912249|3|Water|Fresh water",
            "104|138261413|4|Terrestrial|Diet",
            "105|138261413|5|Terrestrial|Soil",
            "106|138261413|2|Water|Fresh water",
        ]
    )
    results_txt = "\n".join(
        [
            "result_id|test_id|obs_duration_mean|obs_duration_unit|endpoint|conc1_mean_op|conc1_mean|conc1_unit|obs_duration_comments",
            # Right-censored '>' should be ignored so it doesn't falsely produce High toxicity (0.001 mg/L)
            "1001|101|96|h|LC50|>|0.001|mg/L|",
            "1002|101|96|h|LC50|=|5.2|mg/L|",
            "1003|102|48|h|EC50|=|6.9|ppm|",
            # 50 ug/L algae -> 0.05 mg/L -> should drive min_aquatic_mg_l = 0.05 & High
            "1004|103|72|h|EC50|=|50|ug/L|",
            "1005|104|14|d|LD50|=|152|mg/kg bdwt|",
            "1006|105|14|d|LC50|=|10.7|mg/kg soil|",
            "1007|106|48|h|EC50|=|85.0|mg/L|",
        ]
    )

    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("ecotox_ascii_12_15_2026/validation/chemicals.txt", chemicals_txt)
        zf.writestr("ecotox_ascii_12_15_2026/validation/species.txt", species_txt)
        zf.writestr("ecotox_ascii_12_15_2026/tests.txt", tests_txt)
        zf.writestr("ecotox_ascii_12_15_2026/results.txt", results_txt)

    conn = mollab_db.get_mollab_connection(m_db)
    try:
        eco_res = hz.sync_epa_ecotox_dataset(
            conn,
            zip_bytes=zbuf.getvalue(),
            version_label="ecotox_ascii_12_15_2026.zip",
        )
        assert eco_res["row_count"] == 2
        assert eco_res["structure_linked_count"] == 2
        assert eco_res["high_aquatic_count"] == 1
    finally:
        conn.close()

    r_st = client.get("/api/mollab/datasets/status")
    assert r_st.status_code == 200
    ds_map = {d["dataset_key"]: d for d in r_st.json()["datasets"]}
    assert ds_map["epa_ecotox"]["row_count"] == 2
    assert ds_map["epa_ecotox"]["status"] == "ready"

    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    assert r_stats.json()["table_counts"]["mollab_ecotox"] == 2

    # Query Atrazine (matches exact CAS & SMILES via watchlist backfill)
    r_atz = client.get("/api/mollab/hazards/datasets", params={"smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"})
    assert r_atz.status_code == 200, r_atz.text
    eco_atz = r_atz.json()["epa_ecotox"]
    assert eco_atz["dataset_synced"] is True
    assert eco_atz["dtxsid"] == "DTXSID9020112"
    assert eco_atz["comptox_url"] == "https://comptox.epa.gov/dashboard/chemical/details/DTXSID9020112"
    assert eco_atz["genra_url"] == "https://comptox.epa.gov/genra/?chem_id=DTXSID9020112"
    assert eco_atz["aquatic_risk_level"] == "High"
    assert eco_atz["exact_match"]["min_aquatic_mg_l"] == 0.05
    assert eco_atz["exact_match"]["fish_acute_mg_l"] == 5.2
    assert "Rainbow Trout" in eco_atz["exact_match"]["fish_summary"]
    assert "Green Algae" in eco_atz["exact_match"]["algae_summary"]

    # Query Imidacloprid (bird + earthworm + moderate aquatic)
    r_imi = client.get("/api/mollab/hazards/datasets", params={"smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"})
    assert r_imi.status_code == 200, r_imi.text
    eco_imi = r_imi.json()["epa_ecotox"]
    assert eco_imi["dtxsid"] == "DTXSID5032442"
    assert eco_imi["aquatic_risk_level"] == "Moderate"
    assert "Northern Bobwhite" in eco_imi["exact_match"]["bird_summary"]
    assert "Earthworm" in eco_imi["exact_match"]["worm_summary"]

    # Batch Compare endpoint returns aquatic_ecotox_level, min_aquatic_mg_l, and dtxsid
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Atrazine", "smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"},
                {"name": "Imidacloprid", "smiles": "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"},
            ],
            "reference_index": 0,
            "include_admet": False,
            "include_pbpk": False,
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    rows = {r["name"]: r for r in r_cmp.json()["rows"]}
    assert rows["Atrazine"]["aquatic_ecotox_level"] == "High"
    assert rows["Atrazine"]["min_aquatic_mg_l"] == 0.05
    assert rows["Atrazine"]["dtxsid"] == "DTXSID9020112"
    assert rows["Imidacloprid"]["aquatic_ecotox_level"] == "Moderate"
    assert rows["Imidacloprid"]["dtxsid"] == "DTXSID5032442"


def test_mollab_agro_moa_sync_and_discovery_upgrades(mollab_client):
    import io
    import openpyxl
    from app.apps.mollab import db as mollab_db
    from app.apps.mollab import moa_datasets as md

    _, m_db, client, _ = mollab_client

    # Build minimal synthetic HRAC 2026 Excel workbook (matches Atrazine & Diuron from auto-seeded EU Watchlist)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "HRAC_04-2026"
    ws.append(["Molecular Structure", "Active", "Mode of Action", "Chemical Class", "HRAC", "IUPAC", "Formula"])
    ws.append(["Atrazine", "Atrazine", "Inhibition of Photosynthesis at PSII", "Triazines", "5", "6-chloro-...", "C8H14ClN5"])
    ws.append(["Diuron", "Diuron", "Inhibition of Photosynthesis at PSII", "Ureas", "5", "3-(3,4-dichlorophenyl)-...", "C9H10Cl2N2O"])
    ws.append(["Mesotrione", "Mesotrione", "Inhibition of 4-HPPD", "Triketones", "27", "2-[4-(methylsulfonyl)-2-nitrobenzoyl]...", "C14H13NO7S"])
    xbuf = io.BytesIO()
    wb.save(xbuf)
    wb.close()

    # Build minimal IRAC HTML fixture matching irac-online.org structure (matches Imidacloprid & Fipronil from watchlist)
    irac_html = (
        '<div id="irac-moa-group-insecticides-4-class-a-active-imidacloprid" '
        'data-moa-active="imidacloprid" '
        'data-search="Imidacloprid imidacloprid 4 A 4A Nicotinic acetylcholine receptor agonists Neonicotinoids"></div>'
        '<div id="irac-moa-group-insecticides-2-class-b-active-fipronil" '
        'data-moa-active="fipronil" '
        'data-search="Fipronil fipronil 2 B 2B GABA-gated chloride channel blockers Phenylpyrazoles"></div>'
    )

    conn = mollab_db.get_mollab_connection(m_db)
    try:
        # Ensure watchlist is seeded so offline SMILES lookup finds Atrazine, Diuron, Imidacloprid, Fipronil, Tebuconazole, etc.
        from app.apps.mollab import hazard_datasets as hz

        hz.seed_eu_watchlist(conn)
        moa_res = md.sync_agro_moa_dataset(
            conn,
            resolve_pubchem=False,
            hrac_xlsx_bytes=xbuf.getvalue(),
            irac_html=irac_html,
        )
        assert moa_res["hrac_count"] == 3
        assert moa_res["irac_count"] == 2
        assert moa_res["frac_count"] >= 100
        assert moa_res["structure_linked_count"] >= 4
    finally:
        conn.close()

    # 1. Status & Cache Stats include agro_moa
    r_st = client.get("/api/mollab/datasets/status")
    assert r_st.status_code == 200
    ds_map = {d["dataset_key"]: d for d in r_st.json()["datasets"]}
    assert ds_map["agro_moa"]["status"] == "ready"
    assert ds_map["agro_moa"]["row_count"] == moa_res["row_count"]

    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    assert r_cs.json()["table_counts"]["mollab_agro_moa"] == moa_res["row_count"]

    # 2. List MoA groups endpoint
    r_grps = client.get("/api/mollab/discovery/moa-groups")
    assert r_grps.status_code == 200
    grps = {g["code_display"]: g for g in r_grps.json()}
    assert "HRAC 5" in grps
    assert "HRAC 27" in grps
    assert "IRAC 4A" in grps
    assert "FRAC 3" in grps

    # 3. Profiler hazard endpoint returns predicted MoA for Atrazine & Novel MoA for unrelated small phenol
    r_atz = client.get("/api/mollab/hazards/datasets", params={"smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"})
    assert r_atz.status_code == 200, r_atz.text
    moa_atz = r_atz.json()["moa_prediction"]
    assert moa_atz["dataset_synced"] is True
    assert moa_atz["predicted_code"] == "HRAC 5"
    assert moa_atz["novel_moa_candidate"] is False

    r_nov = client.get("/api/mollab/hazards/datasets", params={"smiles": "O=c1ccc2ccc(O)cc2o1"})
    assert r_nov.status_code == 200
    assert r_nov.json()["moa_prediction"]["novel_moa_candidate"] is True

    # 4. Wide-net discovery screen: Murcko diversity cap=1, prune_ecotox_hazards=True, local agro pool
    raw_cands = "\n".join(
        [
            "CCNc1nc(Cl)nc(NC(C)C)n1 Atrazine_Banned",
            "Cc1ccc(C(=O)Nc2ccccc2)cc1 CoreA_1",
            "CCc1ccc(C(=O)Nc2ccccc2)cc1 CoreA_2",
            "O=c1ccc2ccc(O)cc2o1 Umbelliferone_NP",
        ]
    )
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "MoA_Scaffold_Clean_Test",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "include_local_agro_pool": "false",
            "raw_smiles_text": raw_cands,
            "use_3d_usrcat": "false",
            "run_admet": "false",
            "prune_ecotox_hazards": "true",
            "max_per_scaffold": "1",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    hit_names = {h["name"] for h in scr["hits"]}
    # Atrazine (EU Non-Approved) must be pruned by prune_ecotox_hazards=True
    assert "Atrazine_Banned" not in hit_names
    assert scr["summary"]["ecotox_pruned_count"] >= 1
    # CoreA_1 and CoreA_2 share diphenylamide Murcko scaffold -> capped to 1
    core_a_hits = [h for h in scr["hits"] if h["name"].startswith("CoreA_")]
    assert len(core_a_hits) == 1
    assert scr["summary"]["scaffold_capped_count"] >= 1
    assert scr["summary"]["unique_scaffolds_count"] == len(scr["hits"])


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


def test_mollab_portable_pack_and_dossier_html(mollab_client):
    from app.apps.mollab.dossier_pack import build_portable_pack_data

    _, lab_db, client, _ = mollab_client
    conn = mollab_db.get_mollab_connection(lab_db)
    try:
        pack = build_portable_pack_data(conn, demo_only=True, max_compounds=7)
    finally:
        conn.close()

    assert pack["meta"]["demo_only"] is True
    assert pack["meta"]["compound_count"] >= 5
    canons = list(pack["profiles"].keys())
    assert len(canons) >= 5
    first = canons[0]
    assert pack["tanimoto_matrix"][first][first] == 1.0
    assert first in pack["conformers"]
    assert len(pack["conformers"][first]["conformers"]) >= 1
    assert len(pack["seed"]["projects"]) == 2
    assert len(pack["seed"]["compounds"]) >= 5

    res = client.get("/api/mollab/export/dossier-pack?demo_only=true")
    assert res.status_code == 200, res.text
    html_out = res.text
    assert "Series Comparison" in html_out
    assert "Physicochemical Property Space" in html_out
    assert "Research Disclaimer" in html_out
    assert "2,4-D" in html_out
    assert "Mesotrione" in html_out


def test_mollab_phase1_env_fate_ph_leaching_tfa_traps_and_rate_scaling(mollab_client):
    _, _, client, _ = mollab_client

    # 1. 2,4-D weak acid: pH-dependent sorption (log_koc_ph75 < log_koc_ph5) & phenoxy ether cleavage
    r_24d_prof = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "domain_profile": "agro_herbicide"},
    )
    assert r_24d_prof.status_code == 200, r_24d_prof.text
    agro_24d = r_24d_prof.json()["agro"]
    assert agro_24d["soil_dt50_days"] is not None and agro_24d["soil_dt50_days"] > 1.0
    assert agro_24d["log_koc_ph5"] is not None and agro_24d["log_koc_ph75"] is not None
    assert agro_24d["log_koc_ph75"] < agro_24d["log_koc_ph5"]
    assert agro_24d["gus_score"] is not None

    r_24d_ph5 = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "application_rate_g_ha": 500.0,
            "soil_ph": 5.0,
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_24d_ph5.status_code == 200, r_24d_ph5.text
    d_ph5 = r_24d_ph5.json()

    r_24d_ph75 = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "application_rate_g_ha": 500.0,
            "soil_ph": 7.5,
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_24d_ph75.status_code == 200, r_24d_ph75.text
    d_ph75 = r_24d_ph75.json()

    assert d_ph75["exposure"]["log_koc_at_ph"] < d_ph5["exposure"]["log_koc_at_ph"]
    assert d_ph75["exposure"]["gus_at_ph"] > d_ph5["exposure"]["gus_at_ph"]
    deg_smiles_24d = {d["canonical_smiles"] for d in d_ph75["degradates"]}
    assert "Oc1ccc(Cl)cc1Cl" in deg_smiles_24d  # 2,4-dichlorophenol via phenoxy ether cleavage

    # 2. TFA-forming -CF3 active -> vPvM Risk + TFA degradate flagged as Killer Trap
    r_tfa = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "O=C(NCCc1ccc(Cl)cc1C(F)(F)F)c1cccnc1Cl",
            "application_rate_g_ha": 100.0,
            "domain_profile": "agro_fungicide",
        },
    )
    assert r_tfa.status_code == 200, r_tfa.text
    tfa_res = r_tfa.json()
    assert tfa_res["tfa_precursor"] is True
    assert "TFA" in tfa_res["pmt_status"]
    tfa_hits = [d for d in tfa_res["degradates"] if d["canonical_smiles"] == "O=C(O)C(F)(F)F"]
    assert len(tfa_hits) == 1
    assert tfa_hits[0]["worse_than_parent"] is True
    assert tfa_hits[0]["pmt_status"] == "vPvM"
    assert any("Lysimeter" in s["study"] or "TFA" in s["study"] for s in tfa_res["higher_tier_studies"])

    # 3. Nitroaromatic -> anaerobic aniline degradate killer trap (Mesotrione)
    r_mes = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "application_rate_g_ha": 100.0,
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_mes.status_code == 200, r_mes.text
    mes_res = r_mes.json()
    assert mes_res["degradate_trap_count"] >= 1
    aniline_traps = [
        d for d in mes_res["degradates"]
        if d["pathway_id"] == "nitro_reduction" and d["worse_than_parent"]
    ]
    assert len(aniline_traps) >= 1
    assert any("ICH M7" in r for r in aniline_traps[0]["trap_reasons"])

    # 4. Rate & Buffer scaling + Multi-jurisdiction scorecard + cached-panels restore
    r_low = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "application_rate_g_ha": 10.0,
            "buffer_zone_m": 20.0,
            "use_pattern": "foliar_spray",
            "domain_profile": "agro_herbicide",
        },
    )
    r_high = client.post(
        "/api/mollab/env-fate/assess",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "application_rate_g_ha": 1000.0,
            "buffer_zone_m": 0.0,
            "use_pattern": "foliar_spray",
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_low.status_code == 200 and r_high.status_code == 200
    low_e = r_low.json()["exposure"]
    high_e = r_high.json()["exposure"]
    assert high_e["pec_surface_water_ug_l"] > low_e["pec_surface_water_ug_l"]
    assert high_e["aquatic_rq"] > low_e["aquatic_rq"]
    assert high_e["aquatic_ter"] < low_e["aquatic_ter"]
    assert high_e["bee_hq_efsa"] > low_e["bee_hq_efsa"]
    assert high_e["operator_pct_aoel"] > low_e["operator_pct_aoel"]

    jur_map = {j["jurisdiction"]: j for j in r_high.json()["jurisdictions"]}
    assert set(jur_map.keys()) == {"EU", "US", "Brazil"}
    for j in jur_map.values():
        assert len(j["triggers"]) >= 1

    r_cp = client.get("/api/mollab/cached-panels", params={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl"})
    assert r_cp.status_code == 200
    assert r_cp.json()["env_fate"] is not None
    assert r_cp.json()["env_fate"]["exposure"]["pec_surface_water_ug_l"] > 0


def test_mollab_gpu_vram_guard_and_unload(mollab_client, monkeypatch):
    import pytest
    from app.apps.mollab import gpu_models as gm

    _, _, client, _ = mollab_client

    assert gm._estimate_model_vram_gb("google/txgemma-2b-predict") == 5.5
    assert gm._estimate_model_vram_gb("google/cellgemma-e4b") == 10.5
    assert gm._estimate_model_vram_gb("google/txgemma-9b-predict") == 19.5

    # Mock tight free VRAM (e.g. 5.4 GB free with local LLM loaded) -> 9B must fail fast, never swap to RAM
    monkeypatch.setattr(gm, "_get_cuda_vram_gb", lambda: (31.8, 5.4))
    with pytest.raises(RuntimeError, match="Insufficient free GPU VRAM"):
        gm._load_cached_hf_causal_lm("google/txgemma-9b-predict")

    r_st = client.get("/api/mollab/gpu-engines/status")
    assert r_st.status_code == 200
    st = r_st.json()
    assert "vram_free_gb" in st
    assert "loaded_hf_model_id" in st

    r_un = client.post("/api/mollab/gpu-engines/unload")
    assert r_un.status_code == 200
    un = r_un.json()
    assert "unloaded_model" in un
    assert "vram_free_gb" in un


def test_phase2_moa_ml_ood_and_3d_matching(mollab_client):
    from app.apps.mollab import chem

    _, mdb_path, client, _ = mollab_client

    # 1. Empty MoA dataset still returns valid non-crashing response
    r_empty = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "include_3d": False},
    )
    assert r_empty.status_code == 200, r_empty.text
    d_empty = r_empty.json()
    assert d_empty["dataset_synced"] is False
    assert d_empty["ml_available"] is False
    assert d_empty["ood_novel_moa_score"] >= 0.0

    # 2. Seed balanced 3-domain HRAC / FRAC / IRAC actives (4 per class = 12 total)
    seed_rows = [
        ("HRAC", "4", "Auxin Mimics", "Phenoxy", "2,4-D", "Medium", "O=C(O)COc1ccc(Cl)cc1Cl"),
        ("HRAC", "4", "Auxin Mimics", "Phenoxy", "MCPA", "Medium", "Cc1cc(Cl)ccc1OCC(=O)O"),
        ("HRAC", "4", "Auxin Mimics", "Benzoate", "Dicamba", "Medium", "COc1c(Cl)ccc(Cl)c1C(=O)O"),
        ("HRAC", "4", "Auxin Mimics", "Pyridine", "Triclopyr", "Medium", "O=C(O)COc1nc(Cl)c(Cl)cc1Cl"),
        ("FRAC", "7", "SDHI Complex II", "Carboxamide", "Boscalid", "Medium-High", "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl"),
        ("FRAC", "7", "SDHI Complex II", "Pyrazole", "Bixafen", "Medium-High", "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2ccc(F)c(Cl)c2)c1"),
        ("FRAC", "7", "SDHI Complex II", "Carboxamide", "Carboxin", "Medium", "CC1=C(C(=O)Nc2ccccc2)SCCO1"),
        ("FRAC", "7", "SDHI Complex II", "Pyrazole", "Fluxapyroxad", "Medium-High", "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Imidacloprid", "High", "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Acetamiprid", "High", "CC(=NC#N)N(C)Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Thiacloprid", "High", "N#CN=C1SCCN1Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Clothianidin", "High", "CN=C(NCc1cnc(Cl)s1)N[N+](=O)[O-]"),
    ]
    conn = mollab_db.get_mollab_connection(mdb_path)
    try:
        for sys_n, grp, label, cls_n, name, risk, smi in seed_rows:
            mol, canon, ik, _ = chem.standardize_smiles(smi)
            fp_blob = chem.morgan_fp_bytes(mol)
            conn.execute(
                """
                INSERT INTO mollab_agro_moa (
                    system, group_code, moa_label, chemical_class, active_name,
                    resistance_risk, canonical_smiles, inchikey, source, morgan_fp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (sys_n, grp, label, cls_n, name, risk, canon, ik, "UnitTest", fp_blob),
            )
        conn.execute(
            """
            INSERT OR REPLACE INTO mollab_dataset_syncs (dataset_key, label, status, row_count, metadata_json, synced_at)
            VALUES ('agro_moa', 'Test MoA', 'ready', ?, '{}', '2026-12-11T00:00:00Z')
            """,
            (len(seed_rows),),
        )
        conn.commit()
    finally:
        conn.close()

    # 3. Query known auxin analog (fluroxypyr-like phenoxy acid) -> ML + 3D USRCAT + low OOD
    r_deep = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "O=C(O)COc1ccc(Cl)c(Cl)c1", "include_3d": True, "force": True},
    )
    assert r_deep.status_code == 200, r_deep.text
    dd = r_deep.json()
    assert dd["ml_available"] is True
    assert dd["ml_classes_count"] == 3
    assert len(dd["top_k_ml_predictions"]) == 3
    assert dd["top_k_ml_predictions"][0]["code_display"] == "HRAC 4"
    prob_sum = sum(item["probability"] for item in dd["top_k_ml_predictions"])
    assert 0.98 <= prob_sum <= 1.02
    assert len(dd["pharmacophore_3d_matches"]) >= 1
    assert dd["best_usrcat_sim"] is not None

    # 4. Query completely structurally unrelated polycyclic cage -> higher OOD score
    r_ood = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "C1C2CC3CC1CC(C2)(C3)N", "include_3d": False, "force": True},
    )
    assert r_ood.status_code == 200, r_ood.text
    do = r_ood.json()
    assert do["ood_novel_moa_score"] >= 65.0
    assert "Novel-MoA" in do["novelty_tier"]

    # 5. Hydrated inside cached-panels
    r_cp = client.get("/api/mollab/cached-panels", params={"smiles": "C1C2CC3CC1CC(C2)(C3)N"})
    assert r_cp.status_code == 200
    assert r_cp.json()["moa_deep"] is not None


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


def test_phase3_local_llm_settings_and_routing(mollab_client, monkeypatch):
    from app.core import llm

    core_db, _, client, _ = mollab_client

    # Clear Gemini key and switch to local_openai provider
    r_put = client.put(
        "/api/system/settings",
        json={
            "clear_gemini_api_key": True,
            "llm_provider": "local_openai",
            "local_llm_base_url": "http://127.0.0.1:8080/v1",
            "local_llm_model": "gemma-4-local.gguf",
        },
    )
    assert r_put.status_code == 200, r_put.text
    st = r_put.json()
    assert st["llm_provider"] == "local_openai"
    assert st["local_llm_base_url"] == "http://127.0.0.1:8080/v1"
    assert st["local_llm_model"] == "gemma-4-local.gguf"
    assert st["gemini_api_key_configured"] is False

    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.content = json.dumps(body).encode("utf-8")
            self.text = json.dumps(body)

        def json(self):
            return self._body

    monkeypatch.setattr(
        llm.requests,
        "get",
        lambda url, headers=None, timeout=4: FakeResp(200, {"data": [{"id": "gemma-4-local.gguf"}]}),
    )
    r_mods = client.get("/api/system/local-llm/models", params={"base_url": "http://127.0.0.1:8080/v1"})
    assert r_mods.status_code == 200, r_mods.text
    assert r_mods.json()["reachable"] is True
    assert r_mods.json()["models"] == ["gemma-4-local.gguf"]

    called_urls = []

    def fake_local_post(url, headers=None, json=None, timeout=90):
        called_urls.append(url)
        import json as _json

        return FakeResp(
            200,
            {
                "choices": [
                    {
                        "message": {
                            "content": _json.dumps(
                                {
                                    "executive_summary": "Local LLM diagnosis complete.",
                                    "key_liabilities": ["Moderate lipophilicity"],
                                    "proposals": [
                                        {
                                            "name": "Para-Fluoro Analog",
                                            "modification": "Para F substitution",
                                            "proposed_smiles": "O=C(O)COc1ccc(F)cc1Cl",
                                            "rationale": "Blocks oxidative metabolism.",
                                            "expected_impact": "Lower clearance",
                                        }
                                    ],
                                }
                            )
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(llm.requests, "post", fake_local_post)
    r_opt = client.post(
        "/api/mollab/ai/optimize",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "objective": "Reduce persistence", "force": True},
    )
    assert r_opt.status_code == 200, r_opt.text
    opt_data = r_opt.json()
    assert opt_data["model"] == "local:gemma-4-local.gguf"
    assert len(opt_data["proposals"]) == 1
    assert called_urls[0] == "http://127.0.0.1:8080/v1/chat/completions"

    # Restore Gemini provider cleanly
    client.put("/api/system/settings", json={"llm_provider": "gemini"})


def test_phase3_regulatory_safe_discovery_and_lead_lab(mollab_client, monkeypatch):
    from app.apps.mollab import optimizer as opt_mod

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"llm_provider": "gemini", "gemini_api_key": "fake-key"})
    c_conn.close()

    # 1. Wide-Net Discovery with prune_tfa_triazole hard gate drops CF3/triazole precursors & emits reg fields
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "RegSafe Gate Check",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "raw_smiles_text": "FC(F)(F)c1ccc(CC(=O)O)cc1 CF3AcidTrap\nO=C(O)c1ccccc1 BenzoicClean",
            "prune_tfa_triazole": "true",
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    assert scr["summary"]["reg_pruned_count"] >= 1
    names = [h["name"] for h in scr["hits"]]
    assert "BenzoicClean" in names
    assert "CF3AcidTrap" not in names
    clean_hit = next(h for h in scr["hits"] if h["name"] == "BenzoicClean")
    assert clean_hit["eu_verdict"] is not None
    assert clean_hit["pmt_status"] is not None
    assert clean_hit["gus_score"] is not None

    # 2. Lead Lab regulatory scoring penalizes TFA/triazole traps vs clean analogs & populates reg fields
    monkeypatch.setattr(
        opt_mod,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "proposals": [
                {
                    "name": "CleanHydroxy",
                    "modification": "Add phenolic OH",
                    "proposed_smiles": "O=C(O)c1ccc(O)cc1",
                    "rationale": "Improves degradability and avoids TFA persistence.",
                },
                {
                    "name": "CF3Trap",
                    "modification": "Add trifluoromethyl",
                    "proposed_smiles": "O=C(O)c1ccc(C(F)(F)F)cc1",
                    "rationale": "Adds metabolic blocker.",
                },
            ]
        },
    )
    r_loop = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": "O=C(O)c1ccccc1",
            "name": "BenzoicBase",
            "domain_profile": "agro_herbicide",
            "objective": "Keep registrable in EU",
            "generations": 1,
            "candidates_per_gen": 4,
            "enforce_reg_safe_gates": True,
            "avoid_pmt_vpvm": True,
            "avoid_tfa_triazole": True,
            "max_gus": 2.8,
            "force": True,
        },
    )
    assert r_loop.status_code == 200, r_loop.text
    loop_res = r_loop.json()
    cands = {c["name"]: c for c in loop_res["generations"][1]["candidates"]}
    assert "CleanHydroxy" in cands and "CF3Trap" in cands
    assert cands["CF3Trap"]["tfa_or_triazole_flag"] is True
    assert cands["CF3Trap"]["eu_verdict"] is not None
    assert cands["CleanHydroxy"]["mpo_score"] > cands["CF3Trap"]["mpo_score"]


def test_phase3_conformal_qsar_and_activity_cliff_mmps(mollab_client):
    _, _, client, _ = mollab_client

    # 8-compound phenylpropionic/benzoic series with a sharp R-group activity cliff (H -> Cl/F/CF3 boosts pChEMBL)
    labeled_rows = "\n".join(
        [
            "O=C(O)c1ccccc1,4.5,BenzoicH",
            "O=C(O)c1ccc(F)cc1,5.2,BenzoicF",
            "O=C(O)c1ccc(Cl)cc1,7.4,BenzoicCl",
            "O=C(O)c1ccc(Br)cc1,7.6,BenzoicBr",
            "O=C(O)c1ccc(C)cc1,5.0,BenzoicMe",
            "O=C(O)c1ccc(OC)cc1,4.8,BenzoicOMe",
            "O=C(O)c1ccc(C#N)cc1,6.5,BenzoicCN",
            "O=C(O)c1ccc(O)cc1,4.4,BenzoicOH",
        ]
    )
    r_train = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "ConformalBenzoicSAR",
            "target_name": "Plant Target",
            "domain_profile": "agro_herbicide",
            "labeled_text": labeled_rows,
        },
    )
    assert r_train.status_code == 200, r_train.text
    model_id = r_train.json()["id"]

    # Score an in-domain analog and an out-of-domain polycycle -> conformal CI & AD status verified
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Conformal AD Test",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "raw_smiles_text": "O=C(O)c1ccc(I)cc1 InDomI\nC1C2CC3CC1CC(C2)(C3)N OutDomCage",
            "qsar_model_id": str(model_id),
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    hits = {h["name"]: h for h in r_scr.json()["hits"]}
    assert hits["InDomI"]["qsar_ci_low"] <= hits["InDomI"]["predicted_pchembl"] <= hits["InDomI"]["qsar_ci_high"]
    assert hits["OutDomCage"]["qsar_ad_status"] == "Out-of-Domain"
    assert hits["InDomI"]["qsar_ad_status"] in ("In-Domain", "Borderline")

    # Mine activity cliffs & potency-boosting R-group swaps
    r_cliffs = client.get(f"/api/mollab/discovery/qsar/{model_id}/cliffs", params={"cliff_threshold": 0.8})
    assert r_cliffs.status_code == 200, r_cliffs.text
    cl = r_cliffs.json()
    assert len(cl["transforms"]) >= 1
    assert len(cl["activity_cliffs"]) >= 1
    assert cl["activity_cliffs"][0]["delta_pchembl"] >= 0.8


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


def test_local_llm_probe_and_server_lifecycle(mollab_client, tmp_path, monkeypatch):
    from app.core import llm, local_llm_server

    _, _, client, _ = mollab_client

    # 1. Settings persistence & validation rejections
    assert client.put("/api/system/settings", json={"local_llm_server_port": 80}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_server_port": 99999}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_server_host": "8.8.8.8"}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_base_url": "http://169.254.169.254/v1"}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_base_url": "http://8.8.8.8:8080/v1"}).status_code == 400

    fake_bin = tmp_path / "llama-server.exe"
    fake_bin.write_text("binary", encoding="utf-8")
    fake_gguf = tmp_path / "gemma.gguf"
    fake_gguf.write_text("gguf", encoding="utf-8")
    fake_models_dir = tmp_path / "models_dir"
    fake_models_dir.mkdir()
    fake_ps1 = tmp_path / "launch-llama.ps1"
    fake_ps1.write_text("Write-Host 'llama'\n", encoding="utf-8")

    r_put = client.put(
        "/api/system/settings",
        json={
            "local_llm_base_url": "http://127.0.0.1:8080/v1",
            "local_llm_server_command": str(fake_bin),
            "local_llm_server_model_path": str(fake_gguf),
            "local_llm_server_host": "127.0.0.1",
            "local_llm_server_port": 8080,
            "local_llm_server_extra_args": "-ngl 99 -c 16384",
        },
    )
    assert r_put.status_code == 200, r_put.text
    st_saved = r_put.json()
    assert st_saved["local_llm_server_command"] == str(fake_bin)
    assert st_saved["local_llm_server_model_path"] == str(fake_gguf)
    assert st_saved["local_llm_server_host"] == "127.0.0.1"
    assert st_saved["local_llm_server_port"] == 8080
    assert st_saved["local_llm_server_extra_args"] == "-ngl 99 -c 16384"

    # 2. POST /api/system/local-llm/probe
    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.content = json.dumps(body).encode("utf-8")
            self.text = json.dumps(body)

        def json(self):
            return self._body

    monkeypatch.setattr(
        llm.requests,
        "get",
        lambda url, headers=None, timeout=5: FakeResp(
            200,
            {
                "data": [
                    {
                        "id": "gemma-4-26b.gguf",
                        "status": {"value": "loaded"},
                        "architecture": {"input_modalities": ["text", "image"]},
                        "meta": {"n_ctx": 16384},
                        "memory": {"vram_gb": 18.5},
                    }
                ]
            },
        ),
    )
    monkeypatch.setattr(
        llm.requests,
        "post",
        lambda url, headers=None, json=None, timeout=60: FakeResp(
            200,
            {
                "choices": [{"message": {"content": '{"status": "ok"}'}}],
                "timings": {"predicted_per_second": 74.2},
            },
        ),
    )
    r_probe = client.post(
        "/api/system/local-llm/probe",
        json={"base_url": "http://127.0.0.1:8080/v1", "run_test": True},
    )
    assert r_probe.status_code == 200, r_probe.text
    pr_data = r_probe.json()
    assert pr_data["reachable"] is True
    assert pr_data["test_ok"] is True
    assert pr_data["tokens_per_sec"] == 74.2
    assert pr_data["test_latency_ms"] is not None
    assert pr_data["loaded_model"] == "gemma-4-26b.gguf"
    assert len(pr_data["models"]) == 1
    assert pr_data["models"][0]["modalities"] == ["text", "image"]

    # 3. build_launch_argv dispatch checks
    argv1, _ = local_llm_server.build_launch_argv(
        str(fake_bin),
        model_path=str(fake_gguf),
        host="127.0.0.1",
        port=8080,
        extra_args="--host 0.0.0.0 --port 8099 -m custom.gguf -ngl 99",
    )
    assert argv1.count("--host") == 1
    assert argv1.count("--port") == 1
    assert argv1.count("-m") == 1

    argv_dir, _ = local_llm_server.build_launch_argv(
        str(fake_bin),
        model_path=str(fake_models_dir),
        host="127.0.0.1",
        port=8080,
        extra_args="-ngl 99",
    )
    assert "--models-dir" in argv_dir
    assert "-m" not in argv_dir

    argv_ps1, _ = local_llm_server.build_launch_argv(
        str(fake_ps1),
        host="127.0.0.1",
        port=8080,
        extra_args="-NoBanner",
    )
    assert argv_ps1[:5] == ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
    assert str(fake_ps1.resolve()) in argv_ps1
    assert "-NoBanner" in argv_ps1

    # 4. Server lifecycle endpoints (mocked Popen, PID/port inspection & HTTP health)
    monkeypatch.setattr(local_llm_server, "RUN_DIR", tmp_path / ".run")
    monkeypatch.setattr(local_llm_server, "_MANAGED_PROC", None)

    state = {"alive_pids": set(), "terminated_pids": [], "next_pid": 41000, "exit_immediately": False}

    class FakeProc:
        def __init__(self, pid, exit_immediately=False):
            self.pid = pid
            self._exit_immediately = exit_immediately

        def poll(self):
            if self._exit_immediately:
                return 1
            return None if self.pid in state["alive_pids"] else 0

    def fake_popen(argv, **kwargs):
        stdout = kwargs.get("stdout")
        if stdout:
            stdout.write("ggml_cuda_init: mock CUDA device ready\n")
            if state["exit_immediately"]:
                stdout.write("error: failed to load mock model\n")
            stdout.flush()
        pid = state["next_pid"]
        state["next_pid"] += 1
        if not state["exit_immediately"]:
            state["alive_pids"].add(pid)
        return FakeProc(pid, exit_immediately=state["exit_immediately"])

    def fake_terminate(pid):
        state["terminated_pids"].append(pid)
        state["alive_pids"].discard(pid)

    monkeypatch.setattr(local_llm_server.subprocess, "Popen", fake_popen)
    monkeypatch.setattr(local_llm_server, "_is_pid_alive", lambda pid: pid in state["alive_pids"])
    monkeypatch.setattr(local_llm_server, "_terminate_pid_tree", fake_terminate)
    monkeypatch.setattr(local_llm_server, "_find_port_listener", lambda port: None)
    monkeypatch.setattr(
        local_llm_server,
        "_probe_http_health",
        lambda host, port, base_url="", api_key="": (
            {"reachable": True, "ready": True, "loading": False, "loaded_models": ["gemma-4-26b.gguf"]}
            if state["alive_pids"]
            else {"reachable": False, "ready": False, "loading": False, "loaded_models": []}
        ),
    )

    # Stopped initial state
    r_st0 = client.get("/api/system/local-llm/server/status")
    assert r_st0.status_code == 200
    assert r_st0.json()["status"] == "stopped"
    assert r_st0.json()["running"] is False

    # Missing command -> 400
    r_missing = client.post(
        "/api/system/local-llm/server/start",
        json={"command": str(tmp_path / "does_not_exist_llama_server.exe"), "save_config": False},
    )
    assert r_missing.status_code == 400

    # Valid fake script start -> running
    r_start = client.post(
        "/api/system/local-llm/server/start",
        json={
            "command": str(fake_ps1),
            "model_path": "",
            "host": "127.0.0.1",
            "port": 8080,
            "extra_args": "",
            "save_config": True,
        },
    )
    assert r_start.status_code == 200, r_start.text
    st_run = r_start.json()
    assert st_run["status"] == "running"
    assert st_run["managed"] is True
    assert st_run["pid"] == 41000
    assert (local_llm_server.RUN_DIR / local_llm_server.PID_FILE_NAME).is_file()

    # Restart -> stops 41000 and starts 41001
    r_restart = client.post("/api/system/local-llm/server/restart", json={"save_config": False})
    assert r_restart.status_code == 200, r_restart.text
    st_re = r_restart.json()
    assert st_re["status"] == "running"
    assert st_re["pid"] == 41001
    assert 41000 in state["terminated_pids"]

    # Stop -> terminates 41001, removes PID file, returns stopped
    r_stop = client.post("/api/system/local-llm/server/stop", json={"allow_stop_external": True})
    assert r_stop.status_code == 200, r_stop.text
    st_stop = r_stop.json()
    assert st_stop["status"] == "stopped"
    assert st_stop["running"] is False
    assert 41001 in state["terminated_pids"]
    assert not (local_llm_server.RUN_DIR / local_llm_server.PID_FILE_NAME).exists()

    # Early-exit failure -> stopped with error & log_tail
    state["exit_immediately"] = True
    r_fail = client.post("/api/system/local-llm/server/start", json={"save_config": False})
    assert r_fail.status_code == 200, r_fail.text
    st_fail = r_fail.json()
    assert st_fail["status"] == "stopped"
    assert st_fail["running"] is False
    assert "exited immediately with code 1" in st_fail["error"]
    assert any("failed to load mock model" in ln for ln in st_fail["log_tail"])


def test_custom_datasets_import_search_and_featurizers(mollab_client, tmp_path):
    from pathlib import Path
    from rdkit import Chem
    from rdkit.Chem import Descriptors, rdMolDescriptors

    _, _, client, _ = mollab_client

    samples = [
        ("2_4_D", "O=C(O)COc1ccc(Cl)cc1Cl", 6.4),
        ("Dicamba", "COc1c(Cl)ccc(Cl)c1C(=O)O", 6.1),
        ("Triclopyr", "O=C(O)COc1nc(Cl)c(Cl)cc1Cl", 6.3),
        ("Mesotrione", "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", 8.1),
        ("Sulcotrione", "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1", 7.8),
        ("Atrazine", "CCNc1nc(Cl)nc(NC(C)C)n1", 5.9),
        ("Simazine", "CCNc1nc(Cl)nc(NCC)n1", 5.7),
        ("Diuron", "CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1", 6.0),
        ("Linuron", "CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1", 6.2),
        ("Boscalid", "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl", 7.5),
        ("Tebuconazole", "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", 7.1),
        ("Cyprodinil", "Cc1cc(C)nc(Nc2ccccc2)n1", 6.8),
        ("Caffeine", "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", 4.4),
        ("Aspirin", "CC(=O)Oc1ccccc1C(=O)O", 4.7),
        ("Ibuprofen", "CC(C)Cc1ccc(C(C)C(=O)O)cc1", 4.9),
        ("Acetaminophen", "CC(=O)Nc1ccc(O)cc1", 4.3),
    ]
    desc_headers = [f"op_{i}" for i in range(1, 13)]
    lines = [",".join(["smiles", "name", "pchembl"] + desc_headers)]
    for nm, smi, pch in samples:
        mol = Chem.MolFromSmiles(smi)
        mw = Descriptors.MolWt(mol)
        lp = Descriptors.MolLogP(mol)
        tpsa = rdMolDescriptors.CalcTPSA(mol)
        vals = [
            round(mw / (100.0 + k), 4) if k % 3 == 0 else round(lp + 0.1 * k, 4) if k % 3 == 1 else round(tpsa / (10.0 + k), 4)
            for k in range(12)
        ]
        lines.append(",".join([smi, nm, str(pch)] + [str(v) for v in vals]))
    csv_text = "\n".join(lines)

    # 1. Preview
    r_prev = client.post(
        "/api/mollab/custom-datasets/preview",
        data={"raw_text": csv_text, "filename": "synthetic_sar.csv"},
    )
    assert r_prev.status_code == 200, r_prev.text
    prev = r_prev.json()
    assert prev["suggested_smiles_col"] == "smiles"
    assert prev["suggested_target_col"] == "pchembl"
    assert prev["numeric_descriptor_count"] == 12
    assert prev["suggested_kind"] == "descriptor_space"

    # 2. Import
    r_imp = client.post(
        "/api/mollab/custom-datasets/import",
        data={
            "name": "Synthetic Agro Descriptor SAR",
            "slug": "synth_agro_desc",
            "kind": "labeled_endpoint",
            "doi": "10.9999/synth.2026",
            "license_str": "CC-BY-4.0",
            "smiles_col": "smiles",
            "name_col": "name",
            "target_col": "pchembl",
            "include_descriptors": "true",
            "raw_text": csv_text,
            "filename": "synthetic_sar.csv",
        },
    )
    assert r_imp.status_code == 200, r_imp.text
    ds = r_imp.json()
    ds_id = ds["id"]
    assert ds["row_count"] == 16
    assert ds["descriptor_count"] == 12
    assert ds["has_descriptor_space"] is True
    assert ds["has_student_projector"] is True

    ds_dir = Path(ds["storage_dir"])
    assert (ds_dir / "compounds.tsv.gz").is_file()
    assert (ds_dir / "morgan_fps.npy").is_file()
    assert (ds_dir / "descriptors_pca.npz").is_file()
    assert (ds_dir / "student_proj.joblib").is_file()

    # 3. Search across modes
    for mode in ("hybrid", "tanimoto", "descriptor_space"):
        r_srch = client.post(
            f"/api/mollab/custom-datasets/{ds_id}/search",
            json={"query_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", "mode": mode, "top_k": 5},
        )
        assert r_srch.status_code == 200, r_srch.text
        srch = r_srch.json()
        assert srch["searched_rows"] == 16
        assert len(srch["hits"]) == 5
        assert srch["hits"][0]["name"] in ("Mesotrione", "Sulcotrione")

    # 4. Featurizers registry should expose distilled:synth_agro_desc
    r_feat = client.get("/api/mollab/featurizers")
    assert r_feat.status_code == 200, r_feat.text
    f_keys = {f["key"] for f in r_feat.json()["featurizers"]}
    assert "morgan_physchem" in f_keys
    assert "rdkit_2d_rich" in f_keys
    assert "distilled:synth_agro_desc" in f_keys
    assert "latent_only:synth_agro_desc" in f_keys

    # 5. Benchmark built-in + custom dataset with Murcko Scaffold & Random splits
    r_bench_builtin = client.post(
        "/api/mollab/featurizers/benchmark",
        json={
            "source_kind": "builtin",
            "builtin_key": "agro_solubility_demo",
            "featurizer_keys": ["morgan_physchem", "rdkit_2d_rich", "distilled:synth_agro_desc"],
            "split_mode": "scaffold",
            "n_splits": 4,
        },
    )
    assert r_bench_builtin.status_code == 200, r_bench_builtin.text
    b_res = r_bench_builtin.json()
    assert b_res["task_type"] == "regression"
    assert b_res["split_mode"] == "scaffold"
    assert len(b_res["results"]) == 3
    assert any(r["featurizer_key"] == "morgan_physchem" and r["recommendation"] == "Baseline" for r in b_res["results"])

    r_bench_ds = client.post(
        "/api/mollab/featurizers/benchmark",
        json={
            "source_kind": "custom_dataset",
            "custom_dataset_id": ds_id,
            "featurizer_keys": ["morgan_physchem", "morgan_maccs_physchem"],
            "split_mode": "random",
            "n_splits": 3,
        },
    )
    assert r_bench_ds.status_code == 200, r_bench_ds.text
    assert len(r_bench_ds.json()["results"]) == 2

    # 6. Train QSAR with custom dataset & distilled featurizer + run Wide-Net Screen sourcing custom dataset
    r_qsar = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Distilled Agro QSAR",
            "target_name": "Agro SAR",
            "domain_profile": "agro_herbicide",
            "custom_dataset_id": ds_id,
            "featurizer_key": "distilled:synth_agro_desc",
        },
    )
    assert r_qsar.status_code == 200, r_qsar.text
    q_mdl = r_qsar.json()
    assert q_mdl["featurizer_key"] == "distilled:synth_agro_desc"
    assert q_mdl["n_train"] == 16

    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Custom Pool Screen",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "custom_dataset_ids": str(ds_id),
            "custom_dataset_limit": "20",
            "reference_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "use_3d_usrcat": "false",
            "qsar_model_id": str(q_mdl["id"]),
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    assert len(scr["hits"]) > 0
    assert any("10.9999/synth.2026" in h["source"] for h in scr["hits"])
    assert scr["hits"][0]["predicted_pchembl"] is not None

    # Cache stats includes mollab_custom_datasets
    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    assert r_stats.json()["table_counts"]["mollab_custom_datasets"] == 1

    # 7. Delete custom dataset cleans up DB & folder
    r_del = client.delete(f"/api/mollab/custom-datasets/{ds_id}")
    assert r_del.status_code == 200 and r_del.json()["deleted"] is True
    assert not ds_dir.exists()


def test_mocked_zenodo_smpi_nog_tgz_sync(mollab_client, monkeypatch):
    import io
    import tarfile
    from app.apps.mollab import custom_datasets

    _, _, client, _ = mollab_client

    # Build a synthetic .tgz matching smpi1008nog33715mols1.txt structure (tab-delimited, col0 SMILES + descriptors)
    smiles_rows = [
        "O=C(O)COc1ccc(Cl)cc1Cl",
        "COc1c(Cl)ccc(Cl)c1C(=O)O",
        "O=C(O)COc1nc(Cl)c(Cl)cc1Cl",
        "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
        "CCNc1nc(Cl)nc(NC(C)C)n1",
        "CCNc1nc(Cl)nc(NCC)n1",
        "CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1",
        "CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1",
        "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl",
        "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1",
        "Cc1cc(C)nc(Nc2ccccc2)n1",
        "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
        "CC(=O)Oc1ccccc1C(=O)O",
    ]
    desc_cols = [f"L{i}L{i-1}" for i in range(2, 14)]  # 12 operator descriptors
    txt_lines = ["\t".join([""] + desc_cols)]
    for i, smi in enumerate(smiles_rows, start=1):
        vals = [f"{round(0.1 * i + 0.05 * j, 4)}" for j in range(12)]
        txt_lines.append("\t".join([smi] + vals))
    txt_bytes = ("\n".join(txt_lines) + "\n").encode("utf-8")

    tgz_buf = io.BytesIO()
    with tarfile.open(fileobj=tgz_buf, mode="w:gz") as tar:
        info = tarfile.TarInfo(name="smpi1008nog33715mols1.txt")
        info.size = len(txt_bytes)
        tar.addfile(info, io.BytesIO(txt_bytes))
    tgz_bytes = tgz_buf.getvalue()

    class FakeResp:
        def __init__(self, status_code=200, json_data=None, content_bytes=b""):
            self.status_code = status_code
            self._json = json_data
            self._bytes = content_bytes

        def json(self):
            return self._json

        def iter_content(self, chunk_size=65536):
            yield self._bytes

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

    def fake_get(url, headers=None, stream=False, timeout=30):
        if url.endswith("/api/records/21103707"):
            return FakeResp(
                json_data={
                    "doi": "10.5281/zenodo.21103707",
                    "metadata": {
                        "title": "A molecular descriptor dataset of 33,715 small molecules based on operator-based descriptor framework",
                        "license": {"id": "cc-by-4.0"},
                        "creators": [{"name": "Alexandra Farcas"}, {"name": "Lorentz Jantschi"}],
                    },
                    "links": {"self_html": "https://zenodo.org/records/21103707"},
                    "files": [
                        {
                            "key": "smpi1008nog33715mols1.tgz",
                            "size": len(tgz_bytes),
                            "checksum": "md5:abc",
                            "links": {"self": "https://zenodo.org/api/records/21103707/files/smpi1008nog33715mols1.tgz/content"},
                        }
                    ],
                }
            )
        if "smpi1008nog33715mols1.tgz" in url:
            return FakeResp(content_bytes=tgz_bytes)
        return FakeResp(status_code=404)

    monkeypatch.setattr(custom_datasets.requests, "get", fake_get)

    # SSRF guard blocks non-zenodo URLs
    with pytest.raises(ValueError, match="Blocked non-Zenodo"):
        custom_datasets._validate_zenodo_download_url("https://evil.example.com/file.tgz")

    # Inspect endpoint
    r_insp = client.get("/api/mollab/custom-datasets/zenodo/inspect?record=10.5281/zenodo.21103707")
    assert r_insp.status_code == 200, r_insp.text
    insp = r_insp.json()
    assert insp["record_id"] == "21103707"
    assert insp["files"][0]["filename"] == "smpi1008nog33715mols1.tgz"

    # Curated catalog sync endpoint
    r_sync = client.post("/api/mollab/custom-datasets/catalog/smpi_nog_chemdiv_33k/sync")
    assert r_sync.status_code == 200, r_sync.text
    ds = r_sync.json()
    assert ds["slug"] == "smpi_nog_chemdiv_33k"
    assert ds["row_count"] == 14
    assert ds["descriptor_count"] == 12
    assert ds["has_descriptor_space"] is True
    assert ds["has_student_projector"] is True

    # Catalog listing now marks it installed
    r_list = client.get("/api/mollab/custom-datasets")
    assert r_list.status_code == 200
    cat = [c for c in r_list.json()["catalog"] if c["catalog_key"] == "smpi_nog_chemdiv_33k"]
    assert len(cat) == 1
    assert cat[0]["installed"] is True
    assert cat[0]["row_count"] == 14


def test_server_control_health_status_logs_and_action(mollab_client, tmp_path, monkeypatch):
    from app.core import server_control

    _, _, client, _ = mollab_client

    run_dir = tmp_path / ".run"
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "server.log").write_text("stdout line 1\nstdout line 2\n", encoding="utf-8")
    (run_dir / "server.err.log").write_text("INFO: Uvicorn running on http://0.0.0.0:8090\n", encoding="utf-8")
    (run_dir / "control_action.log").write_text("Launching manage.ps1 -Action restart\n", encoding="utf-8")

    monkeypatch.setattr(server_control, "RUN_DIR", run_dir)

    spawned = []
    monkeypatch.setattr(
        server_control,
        "_spawn_manage_action",
        lambda action, port: spawned.append((action, port)),
    )

    r_h1 = client.get("/api/health")
    assert r_h1.status_code == 200, r_h1.text
    h1 = r_h1.json()
    assert h1["status"] == "ok"
    assert h1["boot_id"] == server_control.BOOT_ID
    assert isinstance(h1["pid"], int)

    r_h2 = client.get("/api/system/health")
    assert r_h2.status_code == 200, r_h2.text
    h2 = r_h2.json()
    assert h2["app"] == "mollab"
    assert h2["boot_id"] == server_control.BOOT_ID

    r_st = client.get("/api/system/server/status")
    assert r_st.status_code == 200, r_st.text
    st = r_st.json()
    assert st["boot_id"] == server_control.BOOT_ID
    assert st["manage_script_available"] is True

    r_logs = client.get("/api/system/server/logs?tail=50")
    assert r_logs.status_code == 200, r_logs.text
    logs = r_logs.json()
    assert "stdout line 2" in logs["stdout"]
    assert any("Uvicorn running" in ln for ln in logs["stderr"])
    assert any("manage.ps1" in ln for ln in logs["control"])

    for act in ("restart", "rebuild", "stop"):
        r_act = client.post("/api/system/server/action", json={"action": act, "port": 8090})
        assert r_act.status_code == 200, r_act.text
        body = r_act.json()
        assert body["ok"] is True
        assert body["action"] == act
        assert body["previous_boot_id"] == server_control.BOOT_ID

    assert spawned == [("restart", 8090), ("rebuild", 8090), ("stop", 8090)]
    last_meta = json.loads((run_dir / "last_control_action.json").read_text(encoding="utf-8"))
    assert last_meta["action"] == "stop"

    r_bad = client.post("/api/system/server/action", json={"action": "invalid_cmd"})
    assert r_bad.status_code == 400













def test_qsar_upgrades_general_endpoints_classification_inspector_and_workbench(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Negative logS CSV upload (must NOT clamp to [1, 14])
    csv_logs = "\n".join(
        [
            "name,smiles,logS",
            "Ethanol,CCO,-0.77",
            "AceticAcid,CC(=O)O,-0.80",
            "Aspirin,CC(=O)Oc1ccccc1C(=O)O,-1.85",
            "Ibuprofen,CC(C)Cc1ccc(C(C)C(=O)O)cc1,-3.65",
            "Naproxen,COc1ccc2cc(C(C)C(=O)O)ccc2c1,-4.10",
            "Atrazine,CCNc1nc(Cl)nc(NC(C)C)n1,-3.82",
            "Simazine,CCNc1nc(Cl)nc(NCC)n1,-4.55",
            "Carbaryl,CNC(=O)Oc1cccc2ccccc12,-3.22",
            "IndoleAcetic,O=C(O)Cc1c[nH]c2ccccc12,-2.15",
            "Anthracene,c1ccc2cc3ccccc3cc2c1,-6.20",
        ]
    )
    r_train = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "ESOL LogS Test",
            "target_name": "Aqueous Solubility",
            "target_units": "log mol/L",
            "higher_is_better": True,
            "raw_file_text": csv_logs,
            "raw_file_name": "logs.csv",
            "smiles_col": "smiles",
            "name_col": "name",
            "target_col": "logS",
            "featurizer_key": "morgan_physchem",
        },
    )
    assert r_train.status_code == 200, r_train.text
    m_reg = r_train.json()
    assert m_reg["task_type"] == "regression"
    assert m_reg["target_units"] == "log mol/L"
    assert m_reg["higher_is_better"] is True
    assert m_reg["n_train"] == 10
    assert m_reg["best_ridge_alpha"] is not None
    assert (m_reg["n_scaffolds"] or 0) >= 3
    assert m_reg["r2_scaffold_cv"] is not None

    # Model detail inspector endpoint
    r_det = client.get(f"/api/mollab/discovery/qsar/models/{m_reg['id']}")
    assert r_det.status_code == 200, r_det.text
    det = r_det.json()
    assert det["target_min"] is not None and det["target_min"] < -5.0
    assert len(det["oof_records"]) == 10
    assert len(det["outliers"]) >= 1
    assert len(det["top_features"]) >= 1

    # Batch predict endpoint (verifies negative predictions are preserved + nearest train)
    r_pred = client.post(
        f"/api/mollab/discovery/qsar/{m_reg['id']}/predict",
        json={
            "items": [
                {"name": "Query Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
                {"name": "Query Naphthalene", "smiles": "c1ccc2ccccc2c1"},
            ],
            "render_svg": True,
        },
    )
    assert r_pred.status_code == 200, r_pred.text
    pred_body = r_pred.json()
    assert len(pred_body["predictions"]) == 2
    p0 = pred_body["predictions"][0]
    assert p0["predicted_value"] < 0.0
    assert p0["ci_low"] <= p0["predicted_value"] <= p0["ci_high"]
    assert p0["nearest_train_name"] is not None
    assert "<svg" in p0["svg"]

    # Workbench /compare with saved QSAR model
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Aspirin", "smiles": "CC(=O)Oc1ccccc1C(=O)O"},
                {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
            ],
            "include_admet": False,
            "include_pbpk": False,
            "qsar_model_id": m_reg["id"],
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    cmp_body = r_cmp.json()
    assert cmp_body["qsar_model"]["id"] == m_reg["id"]
    assert all(row["qsar_pred"] is not None and row["qsar_pred"] < 0.0 for row in cmp_body["rows"])
    assert all(row["qsar_ad_status"] in ("In-Domain", "Borderline", "Out-of-Domain") for row in cmp_body["rows"])

    # 2. Binary classification QSAR (auto-detected from 0/1 labels)
    cls_text = "\n".join(
        [
            "c1ccc2ccccc2c1, 1, Active1",
            "c1ccc2cc3ccccc3cc2c1, 1, Active2",
            "c1ccc(-c2ccccc2)cc1, 1, Active3",
            "COc1ccc2cc(Br)ccc2c1, 1, Active4",
            "CCO, 0, Inactive1",
            "CC(=O)O, 0, Inactive2",
            "CCN(CC)CC, 0, Inactive3",
            "CC(C)(C)O, 0, Inactive4",
        ]
    )
    r_cls = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Aromatic Toxicity Classifier",
            "target_name": "Aromatic Flag",
            "labeled_text": cls_text,
            "task_type": "auto",
            "featurizer_key": "morgan_physchem",
        },
    )
    assert r_cls.status_code == 200, r_cls.text
    m_cls = r_cls.json()
    assert m_cls["task_type"] == "classification"
    assert m_cls["roc_auc_cv"] is not None

    r_cls_pred = client.post(
        f"/api/mollab/discovery/qsar/{m_cls['id']}/predict",
        json={"items": [{"name": "Phenanthrene", "smiles": "c1ccc2c(c1)ccc1ccccc12"}], "render_svg": False},
    )
    assert r_cls_pred.status_code == 200, r_cls_pred.text
    cls_p0 = r_cls_pred.json()["predictions"][0]
    assert 0.0 <= cls_p0["predicted_value"] <= 1.0
    assert cls_p0["predicted_label"] in ("Positive (1)", "Negative (0)")


def test_wetlab_assay_feedback_residual_audit_and_qsar_retrain(mollab_client):
    _, _, client, _ = mollab_client

    base_train = "\n".join(
        [
            "c1ccc(OCc2ccccc2)cc1, 5.2, Base1",
            "COc1ccc(C(=O)O)cc1, 5.5, Base2",
            "CCc1ccc(C(=O)O)cc1, 5.8, Base3",
            "Clc1ccc(OCC(=O)O)cc1, 6.0, Base4",
            "Fc1ccc(OCC(=O)O)cc1, 6.1, Base5",
            "O=C(O)COc1ccc(Cl)cc1Cl, 6.4, Base6",
            "Cc1ccc(OCC(=O)O)cc1Cl, 6.2, Base7",
        ]
    )
    r_base = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "HPPD Baseline QSAR",
            "target_name": "pIC50",
            "domain_profile": "agro_herbicide",
            "labeled_text": base_train,
            "task_type": "regression",
        },
    )
    assert r_base.status_code == 200, r_base.text
    base_model = r_base.json()

    assay_csv = "\n".join(
        [
            "name,smiles,ic50_nm,measured_logs,soil_dt50",
            "Plate-1,O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1S(=O)(=O)C,0.01,-2.85,16.4",
            "Plate-2,O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1S(=O)(=O)C,420,-2.40,21.0",
            "Plate-3,O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1S(=O)(=O)C,950,-2.65,12.8",
            "Plate-4,O=C1CCCC(=O)C1C(=O)c1ccc(C(F)(F)F)cc1S(=O)(=O)C,180,-3.95,48.5",
            "Plate-5,O=C1CCCC(=O)C1C(=O)c1cc(Cl)ccc1C(=O)O,2100,-1.85,11.2",
            "Plate-6,COc1cc(C(=O)C2C(=O)CCCC2=O)ccc1S(=O)(=O)C,640,-2.52,18.0",
            "Plate-7,Cc1ccc(C(=O)C2C(=O)CCCC2=O)c(S(=O)(=O)C)c1,310,-2.78,24.5",
        ]
    )
    r_fb = client.post(
        "/api/mollab/library/assay-feedback",
        json={
            "raw_csv_text": assay_csv,
            "qsar_model_id": base_model["id"],
            "auto_retrain_qsar": True,
            "retrain_model_name": "WetLab Calibrated HPPD",
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_fb.status_code == 200, r_fb.text
    fb = r_fb.json()
    assert fb["imported_count"] == 7
    assert fb["potency_rmse"] is not None
    assert fb["logs_rmse"] is not None
    assert fb["outlier_count"] >= 1
    assert fb["retrained_qsar_model"] is not None
    assert fb["retrained_qsar_model"]["name"] == "WetLab Calibrated HPPD"


def test_agro_plant_biokinetics_foliar_rainfastness_and_overlay(mollab_client):
    _, _, client, _ = mollab_client

    r_single = client.post(
        "/api/mollab/pbpk/plant",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "application_mode": "foliar_spray",
            "rate_g_ha": 150.0,
            "adjuvant": "crop_oil",
            "rain_at_hr": 4.0,
            "sim_hours": 72.0,
        },
    )
    assert r_single.status_code == 200, r_single.text
    sbody = r_single.json()
    assert sbody["kpis"]["kleier_phloem_index"] > 0.5
    assert len(sbody["time_hr"]) > 10
    assert len(sbody["series"]["phloem_sink_ug_g"]) == len(sbody["time_hr"])

    r_ov = client.post(
        "/api/mollab/pbpk/plant/overlay",
        json={
            "compounds": [
                {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
                {
                    "name": "Bifenthrin",
                    "smiles": "Cc1c(C(=O)OCc2cccc(c2)c2ccccc2)cccc1[C@H]1[C@@H](/C=C(/Cl)C(F)(F)F)C1(C)C",
                },
            ],
            "application_mode": "foliar_spray",
            "rate_g_ha": 100.0,
            "adjuvant": "none",
            "sim_hours": 48.0,
        },
    )
    assert r_ov.status_code == 200, r_ov.text
    obody = r_ov.json()
    assert len(obody["compounds"]) == 2
    d24, bif = obody["compounds"][0], obody["compounds"][1]
    assert d24["cmax_phloem_ug_g"] > bif["cmax_phloem_ug_g"]
    assert d24["kleier_phloem_index"] > bif["kleier_phloem_index"]


def test_downstream_export_packs_synthesis_cadd_and_regulatory(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    from app.apps.mollab import downstream_exports

    monkeypatch.setattr(
        downstream_exports,
        "_resolve_target_seq",
        lambda pdb_id: ("Plant HPPD", "MTVTQKVEAFVAANPGLVTHVFDGTDEQLAALAGLGFERFFYPGQGRQSVDHV"),
    )

    payload_compounds = [
        {"name": "Mesotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"},
        {"name": "Tembotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(COCC(F)(F)F)c1Cl"},
    ]

    # 1. Synthesis / CRO Pack
    r_syn = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "synthesis", "compounds": payload_compounds, "domain_profile": "agro_herbicide"},
    )
    assert r_syn.status_code == 200, r_syn.text
    with zipfile.ZipFile(io.BytesIO(r_syn.content)) as zf:
        names = set(zf.namelist())
        assert {"structures_3d.sdf", "synthesis_manifest.csv", "retrosynthesis_disconnections.md"} <= names

    # 2. Cluster CADD / Physics Pack
    r_cadd = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "cadd_physics", "compounds": payload_compounds, "pdb_id": "6J63"},
    )
    assert r_cadd.status_code == 200, r_cadd.text
    with zipfile.ZipFile(io.BytesIO(r_cadd.content)) as zf:
        names = zf.namelist()
        assert "openfe_rbfe_network.json" in names
        assert "run_openmm_pose_stability.py" in names
        assert any(n.startswith("boltz2_inputs/") and n.endswith(".yaml") for n in names)
        assert any(n.startswith("af3_inputs/") and n.endswith(".json") for n in names)
        rbfe = json.loads(zf.read("openfe_rbfe_network.json"))
        assert len(rbfe["transformations"]) == 1

    # 3. Regulatory FOCUS / EPA Pack
    r_reg = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "regulatory", "compounds": payload_compounds, "application_rate_g_ha": 100.0},
    )
    assert r_reg.status_code == 200, r_reg.text
    with zipfile.ZipFile(io.BytesIO(r_reg.content)) as zf:
        names = set(zf.namelist())
        assert {
            "focus_pearl_swash_inputs.csv",
            "epa_pwc_beerex_inputs.csv",
            "jurisdiction_verdicts_and_degradates.csv",
            "oecd_toolbox_batch.smi",
            "oecd_toolbox_profilers_summary.csv",
        } <= names


def test_oecd_toolbox_offline_fallback_live_mock_caching_and_regulatory_zip(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    from app.apps.mollab import oecd_toolbox

    # 1. Force offline state -> GET status & POST assess should succeed cleanly via open fallback
    monkeypatch.setattr(oecd_toolbox, "_http_get_text", lambda *a, **kw: (_ for _ in ()).throw(ConnectionError("offline")))
    monkeypatch.setattr(oecd_toolbox, "_META_CACHE", {"ts": 0.0, "base_url": "", "data": None})

    r_st_off = client.get("/api/mollab/oecd/status", params={"base_url": "http://127.0.0.1:19999"})
    assert r_st_off.status_code == 200, r_st_off.text
    assert r_st_off.json()["reachable"] is False

    r_off = client.post(
        "/api/mollab/oecd/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "base_url": "http://127.0.0.1:19999"},
    )
    assert r_off.status_code == 200, r_off.text
    off_body = r_off.json()
    assert off_body["source"] == "offline_fallback"
    assert off_body["toolbox_online"] is False
    assert off_body["open_fallback"]["cramer_class"]
    assert off_body["open_fallback"]["verhaar_class"]

    # 2. Mock live OECD WebAPI v6 responses -> force=True should query, parse, & cache
    monkeypatch.setattr(oecd_toolbox, "_http_get_text", lambda url, **kw: "4.9.1" if "toolbox" in url else "6")

    def fake_get_json(url, *, params=None, timeout=15.0):
        if "/api/v6/search/smiles/" in url:
            return [{"ChemId": "5458751b-a780-6d2c-9250-dd9386a2418f", "Cas": 94757, "ECNumber": "202-361-1", "Names": ["2,4-Dichlorophenoxyacetic acid"]}]
        if url.endswith("/api/v6/profiling"):
            return [{"Guid": "g1", "Caption": "Cramer rules", "Type": "Empiric"}]
        if "/api/v6/profiling/all/" in url:
            return [
                {"ProfilerGuid": "g1", "ProfilerName": "Cramer rules", "ProfilerType": "Empiric", "Categories": ["High (Class III)"]},
                {"ProfilerGuid": "g2", "ProfilerName": "Acute aquatic toxicity classification by Verhaar (Modified)", "ProfilerType": "Endpoint Specific", "Categories": ["Class 2 (less inert compounds)"]},
                {"ProfilerGuid": "g3", "ProfilerName": "DNA binding by OECD", "ProfilerType": "General Mechanistic", "Categories": ["No alert found"]},
                {"ProfilerGuid": "g4", "ProfilerName": "Biodegradation primary (Biowin 4)", "ProfilerType": "General Mechanistic", "Categories": ["Days to weeks"]},
            ]
        if url.endswith("/api/v6/metabolism"):
            return [{"Guid": "sim1", "Caption": "Rat liver S9 metabolism simulator", "IsObserved": False, "ProductName": "metabolite"}]
        if "/api/v6/metabolism/sim1" in url:
            return ["Oc1ccc(Cl)cc1Cl"]
        if "/api/v6/data/all/" in url:
            return [{"Database": "ECETOC", "Endpoint": "LC50 96h Fish", "Value": "12.5", "Unit": "mg/L", "Species": "Oncorhynchus mykiss"}]
        if url.endswith("/api/v6/workflows") or url.endswith("/api/v6/calculation"):
            return []
        return []

    monkeypatch.setattr(oecd_toolbox, "_http_get_json", fake_get_json)
    monkeypatch.setattr(oecd_toolbox, "_META_CACHE", {"ts": 0.0, "base_url": "", "data": None})

    r_live = client.post(
        "/api/mollab/oecd/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "force": True, "base_url": "http://127.0.0.1:19999"},
    )
    assert r_live.status_code == 200, r_live.text
    live_body = r_live.json()
    assert live_body["source"] == "live_webapi"
    assert live_body["toolbox_online"] is True
    assert live_body["active_alert_count"] >= 1
    assert live_body["headline"]["cramer_class"] == "High (Class III)"
    assert len(live_body["metabolites"]) == 1
    assert len(live_body["experimental_data"]) == 1

    # 3. Put WebAPI back offline -> cached live result must still serve cleanly
    monkeypatch.setattr(oecd_toolbox, "_http_get_text", lambda *a, **kw: (_ for _ in ()).throw(ConnectionError("offline")))
    r_cached = client.post(
        "/api/mollab/oecd/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "force": False, "base_url": "http://127.0.0.1:19999"},
    )
    assert r_cached.status_code == 200, r_cached.text
    c_body = r_cached.json()
    assert c_body["cached"] is True
    assert c_body["source"] == "live_webapi"

    # 4. Regulatory export ZIP picks up cached OECD data + .smi batch
    r_zip = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "regulatory", "compounds": [{"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"}]},
    )
    assert r_zip.status_code == 200, r_zip.text
    with zipfile.ZipFile(io.BytesIO(r_zip.content)) as zf:
        smi_txt = zf.read("oecd_toolbox_batch.smi").decode("utf-8")
        csv_txt = zf.read("oecd_toolbox_profilers_summary.csv").decode("utf-8")
        assert "2,4-D" in smi_txt
        assert "live_webapi_cached" in csv_txt


def test_oecd_toolbox_upgrades_calculators_degradates_grouping_and_qsar(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    from app.apps.mollab import oecd_toolbox

    # 1. Offline fallback for degradate genotox gate
    monkeypatch.setattr(oecd_toolbox, "_http_get_text", lambda *a, **kw: (_ for _ in ()).throw(ConnectionError("offline")))
    monkeypatch.setattr(oecd_toolbox, "_META_CACHE", {"ts": 0.0, "base_url": "", "data": None})
    r_deg_off = client.post(
        "/api/mollab/oecd/degradates/genotox",
        json={
            "parent_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "parent_name": "2,4-D",
            "degradates": [{"name": "2,4-Dichlorophenol", "smiles": "Oc1ccc(Cl)cc1Cl", "pathway": "Ester cleavage"}],
            "base_url": "http://127.0.0.1:19999",
        },
    )
    assert r_deg_off.status_code == 200, r_deg_off.text
    assert r_deg_off.json()["source"] == "offline_fallback"
    assert r_deg_off.json()["total_screened"] == 2

    # 2. Mocked live WebAPI v6 for Calculators list, Cramer v4.9 caption, Degradates + Rat S9, Grouping, and QSAR
    def fake_get_text(url, **kw):
        if "about/toolbox" in url:
            return "4.9.1"
        if "about/webapi" in url:
            return "6"
        if "/api/v6/qsar/domain/" in url:
            return "In Domain"
        return ""

    def fake_get_json(url, *, params=None, timeout=15.0):
        if "/api/v6/search/smiles/" in url:
            smi = (params or {}).get("smiles", "")
            if "COc" in smi or "OCC" in smi or "O=C(O)" in smi:
                return [{"ChemId": "11111111-1111-1111-1111-111111111111", "Cas": 94757, "Names": ["2,4-D"]}]
            return [{"ChemId": "22222222-2222-2222-2222-222222222222", "Cas": 120832, "Names": ["2,4-Dichlorophenol"]}]
        if url.endswith("/api/v6/profiling"):
            return [
                {"Guid": "p-cramer", "Caption": "Toxic hazard classification by Cramer", "Type": "Empiric"},
                {"Guid": "p-dna", "Caption": "DNA binding by OECD", "Type": "General Mechanistic"},
                {"Guid": "p-oasis", "Caption": "Acute aquatic toxicity MOA by OASIS", "Type": "Endpoint Specific"},
            ]
        if url.endswith("/api/v6/metabolism"):
            return [{"Guid": "sim-s9", "Caption": "Rat liver S9 metabolism simulator", "IsObserved": False, "ProductName": "metabolite"}]
        if url.endswith("/api/v6/search/databases"):
            return [{"Guid": "db-reach", "Caption": "ECHA REACH"}, {"Guid": "db-tox", "Caption": "ToxRefDB US-EPA"}]
        if url.endswith("/api/v6/workflows") or url.endswith("/api/v6/calculation"):
            return []
        if "/api/v6/profiling/all/" in url:
            return [
                {"ProfilerGuid": "p-cramer", "ProfilerName": "Toxic hazard classification by Cramer", "ProfilerType": "Empiric", "Categories": ["1N,2N,3Y,4N", "High (Class III)"]},
                {"ProfilerGuid": "p-dna", "ProfilerName": "DNA binding by OECD", "ProfilerType": "General Mechanistic", "Categories": ["No alert found"]},
                {"ProfilerGuid": "p-oasis", "ProfilerName": "Acute aquatic toxicity MOA by OASIS", "ProfilerType": "Endpoint Specific", "Categories": ["Phenols and anilines"]},
            ]
        if "/api/v6/profiling/p-dna/22222222-2222-2222-2222-222222222222/sim-s9" in url:
            return ["SN1 // Quinone methide formation"]
        if "/api/v6/profiling/p-oasis/" in url:
            return ["Phenols and anilines"]
        if "/api/v6/calculation/all/" in url:
            return [
                {"CalculatorGuid": "c1", "CalculatorName": "Log Kow (KOWWIN)", "CalculatorType": "2D", "Calculation": {"Value": "2.81", "Qualifier": "None", "Unit": "", "Family": "PhysChem"}},
                {"CalculatorGuid": "c2", "CalculatorName": "Water Solubility (WSKOW)", "CalculatorType": "2D", "Calculation": {"Value": "677", "Qualifier": "None", "Unit": "mg/L", "Family": "PhysChem"}},
            ]
        if "/api/v6/grouping/" in url:
            return [
                {"ChemId": "33333333-3333-3333-3333-333333333333", "Cas": 106489, "Names": ["4-Chlorophenol"], "Smiles": "Oc1ccc(Cl)cc1"},
                {"ChemId": "44444444-4444-4444-4444-444444444444", "Cas": 95578, "Names": ["2-Chlorophenol"], "Smiles": "Oc1ccccc1Cl"},
            ]
        if url.endswith("/api/v6/data/endpointtree"):
            return ["Ecotoxicological Information#Aquatic toxicity"]
        if "/api/v6/qsar/list/" in url:
            return [{"Guid": "q-lc50", "Caption": "Fish LC50 baseline (ECOSAR)", "Position": "Ecotoxicological Information#Aquatic toxicity", "Donator": "US EPA"}]
        if "/api/v6/qsar/apply/q-lc50/" in url:
            return {"Value": 14.2, "Unit": "mg/L", "Equation": "Baseline Narcosis"}
        return []

    monkeypatch.setattr(oecd_toolbox, "_http_get_text", fake_get_text)
    monkeypatch.setattr(oecd_toolbox, "_http_get_json", fake_get_json)
    monkeypatch.setattr(oecd_toolbox, "_META_CACHE", {"ts": 0.0, "base_url": "", "data": None})
    monkeypatch.setattr(oecd_toolbox, "_QSAR_CACHE", {"ts": 0.0, "base_url": "", "query": "", "data": None})

    r_ass = client.post(
        "/api/mollab/oecd/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "include_calculators": True, "force": True, "base_url": "http://127.0.0.1:19999"},
    )
    assert r_ass.status_code == 200, r_ass.text
    abody = r_ass.json()
    assert abody["headline"]["cramer_class"] == "High (Class III)"
    assert len(abody["calculators"]) == 2

    r_deg_live = client.post(
        "/api/mollab/oecd/degradates/genotox",
        json={
            "parent_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "parent_name": "2,4-D",
            "degradates": [{"name": "2,4-DCP", "smiles": "Oc1ccc(Cl)cc1Cl", "pathway": "Hydrolysis"}],
            "include_rat_s9": True,
            "base_url": "http://127.0.0.1:19999",
        },
    )
    assert r_deg_live.status_code == 200, r_deg_live.text
    dbody = r_deg_live.json()
    assert dbody["source"] == "live_webapi"
    assert dbody["alert_count"] == 1
    assert "Quinone methide" in dbody["rows"][1]["s9_metabolite_alerts"]

    r_grp = client.post(
        "/api/mollab/oecd/grouping",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "base_url": "http://127.0.0.1:19999"},
    )
    assert r_grp.status_code == 200, r_grp.text
    gbody = r_grp.json()
    assert gbody["total_category_members"] == 2
    assert len(gbody["analogs"]) == 2
    assert gbody["analogs"][0]["tanimoto"] >= gbody["analogs"][1]["tanimoto"]

    r_qlist = client.get("/api/mollab/oecd/qsars", params={"base_url": "http://127.0.0.1:19999"})
    assert r_qlist.status_code == 200, r_qlist.text
    assert len(r_qlist.json()["models"]) == 1

    r_qapp = client.post(
        "/api/mollab/oecd/qsars/apply",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "qsar_guid": "q-lc50", "base_url": "http://127.0.0.1:19999"},
    )
    assert r_qapp.status_code == 200, r_qapp.text
    assert r_qapp.json()["domain_status"] == "In Domain"


def test_oecd_search_hit_scoring_and_metadata_experimental_pull(mollab_client, monkeypatch):
    from app.apps.mollab import oecd_toolbox

    _, _, client, _ = mollab_client

    # Verify _pick_best_search_hit skips Cas=0 shell entries and selects valid CAS hit
    picked = oecd_toolbox._pick_best_search_hit(
        [
            {"ChemId": "empty-shell-000", "Cas": 0, "Names": ["2,4-D acid"]},
            {"ChemId": "cas-hit-94757", "Cas": 94757, "ECNumber": "202-361-1", "Names": ["2,4-D"]},
        ]
    )
    assert picked["ChemId"] == "cas-hit-94757"

    monkeypatch.setattr(
        oecd_toolbox,
        "_http_get_text",
        lambda url, **kw: "4.9.1" if "toolbox" in url else "6",
    )

    def fake_get_json(url, *, params=None, timeout=15.0):
        if "/api/v6/search/smiles/" in url:
            return [
                {"ChemId": "empty-shell-000", "Cas": 0, "Names": ["2,4-D acid"]},
                {"ChemId": "cas-hit-94757", "Cas": 94757, "Names": ["2,4-D"]},
            ]
        if url.endswith("/api/v6/profiling"):
            return []
        if url.endswith("/api/v6/metabolism") or url.endswith("/api/v6/workflows") or url.endswith("/api/v6/calculation") or url.endswith("/api/v6/search/databases"):
            return []
        if "/api/v6/profiling/all/" in url:
            return []
        if "/api/v6/data/all/cas-hit-94757" in url:
            assert (params or {}).get("includeMetadata") == "true"
            return [
                {
                    "DataType": "Measured value.",
                    "RigidPath": "Ecotoxicological Information#Aquatic Toxicity",
                    "Endpoint": "LC50",
                    "Value": "149.434890484",
                    "Qualifier": "",
                    "Unit": "mg/L",
                    "MetaData": [
                        "Database=Aquatic OASIS",
                        "Test organisms (species)=Daphnia magna",
                        "Duration=48 h",
                        "Reliability=1 (reliable without restriction)",
                        "Test guideline=OECD Guideline 202",
                        "IUCLID identifier=IUC5-1234",
                        "Study result type=experimental study",
                    ],
                },
                {
                    "DataType": "Estimated value.",
                    "RigidPath": "Environmental Fate and Transport#Bioaccumulation",
                    "Endpoint": "BCF",
                    "Value": "3.16",
                    "Unit": "L/kg",
                    "MetaData": [
                        "Database=Phys-chem EPISUITE",
                        "Study result type=(Q)SAR",
                    ],
                },
            ]
        return []

    monkeypatch.setattr(oecd_toolbox, "_http_get_json", fake_get_json)
    monkeypatch.setattr(oecd_toolbox, "_META_CACHE", {"ts": 0.0, "base_url": "", "data": None})

    r_ass = client.post(
        "/api/mollab/oecd/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "include_metabolism": False, "force": True, "base_url": "http://127.0.0.1:19998"},
    )
    assert r_ass.status_code == 200, r_ass.text
    body = r_ass.json()
    assert body["chem_id"] == "cas-hit-94757"
    assert body["cas"] == "94757"
    assert body["experimental_total_count"] == 2
    assert len(body["experimental_data"]) == 2
    oasis = next(r for r in body["experimental_data"] if r["database"] == "Aquatic OASIS")
    assert oasis["data_origin"] == "experimental_measured"
    assert oasis["species"] == "Daphnia magna"
    assert oasis["duration"] == "48 h"
    assert oasis["guideline"] == "OECD Guideline 202"
    assert oasis["klimisch"] == "1 (reliable without restriction)"
    assert oasis["iuclid_id"] == "IUC5-1234"
    qsar_rec = next(r for r in body["experimental_data"] if r["database"] == "Phys-chem EPISUITE")
    assert qsar_rec["data_origin"] == "in_silico_predicted"


def test_iuclid_i6z_ingestion_experimental_evidence_and_upgraded_dossier_pdf(mollab_client):
    from app.apps.mollab import iuclid

    _, _, client, _ = mollab_client

    # 1. Import educational sample IUCLID 6 (.i6z) dossier for 2,4-D
    r_samp = client.post("/api/mollab/iuclid/import-sample")
    assert r_samp.status_code == 200, r_samp.text
    sbody = r_samp.json()
    assert sbody["dossier"]["cas"] == "94-75-7"
    assert sbody["dossier"]["is_sample"] is True
    assert sbody["dossier"]["experimental_count"] == 8
    assert sbody["dossier"]["in_silico_count"] == 1
    dossier_id = sbody["dossier"]["id"]

    # 2. Also upload raw .i6z bytes via multipart /iuclid/import
    i6z_bytes, i6z_name = iuclid.build_sample_iuclid_i6z_bytes()
    r_up = client.post(
        "/api/mollab/iuclid/import",
        files={"file": (i6z_name, i6z_bytes, "application/zip")},
    )
    assert r_up.status_code == 200, r_up.text
    up_id = r_up.json()["dossier"]["id"]

    # 3. List dossiers & filter studies
    r_list = client.get("/api/mollab/iuclid/dossiers")
    assert r_list.status_code == 200
    assert len(r_list.json()) >= 2

    r_studies = client.get("/api/mollab/iuclid/studies", params={"dossier_id": dossier_id, "experimental_only": "true"})
    assert r_studies.status_code == 200
    assert len(r_studies.json()) == 8
    assert all(st["data_origin"] == "experimental_iuclid" for st in r_studies.json())

    # 4. Unified experimental evidence endpoint with explicit EXPERIMENTAL vs CALC provenance & Predicted vs Measured
    r_ev = client.get("/api/mollab/experimental-evidence", params={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl"})
    assert r_ev.status_code == 200, r_ev.text
    ev = r_ev.json()
    assert ev["experimental_count"] >= 8
    assert ev["in_silico_dossier_count"] >= 1
    assert any("EXPERIMENTAL · IUCLID" in r["evidence_badge"] for r in ev["records"])
    assert any("CALC / QSAR · IUCLID" in r["evidence_badge"] for r in ev["records"])
    assert any(p["property"].startswith("Lipophilicity") for p in ev["predicted_vs_measured"])

    # 5. Upgraded Dossier PDF contains Molecule Learning Center, Env Fate, ADMET-AI, MMPs & EXPERIMENTAL · IUCLID badge
    client.post(
        "/api/mollab/compounds",
        json={"project_id": 1, "name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
    )
    client.post(
        "/api/mollab/compounds",
        json={"project_id": 1, "name": "2-F-4-Cl-Phenoxy", "smiles": "O=C(O)COc1ccc(Cl)cc1F"},
    )
    r_pdf = client.get("/api/mollab/export/dossier-pack", params={"project_id": 1})
    assert r_pdf.status_code == 200, r_pdf.text
    html_txt = r_pdf.text
    assert "Molecule Learning Center" in html_txt
    assert "EXPERIMENTAL · IUCLID" in html_txt
    assert "IN SILICO · ENV FATE" in html_txt
    assert "Matched Molecular Pairs" in html_txt
    assert "Provenance &amp; Data-Origin Legend" in html_txt

    # 6. Delete uploaded dossier cleanly
    r_del = client.delete(f"/api/mollab/iuclid/dossiers/{up_id}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    # 7. Reloading the built-in sample is idempotent (replaces prior sample instead of duplicating)
    r_reimp = client.post("/api/mollab/iuclid/import-sample")
    assert r_reimp.status_code == 200, r_reimp.text
    r_after = client.get("/api/mollab/iuclid/dossiers")
    assert r_after.status_code == 200
    assert sum(1 for d in r_after.json() if d["is_sample"]) == 1


def test_env_fate_measured_anchoring_agent_tools_and_experimental_qsar_extract(mollab_client):
    from app.apps.mollab import agent

    _, lab_db_path, client, _ = mollab_client

    # 1. Import sample 2,4-D IUCLID .i6z (has Soil DT50 = 10.0 d, Koc = 39.3 mL/g -> log Koc ~1.59, Log Kow = 2.81, Daphnia EC50 = 134.2 mg/L, Bee >100 ug/bee, plus 1 BCF QSAR)
    r_imp = client.post("/api/mollab/iuclid/import-sample")
    assert r_imp.status_code == 200, r_imp.text

    # 2. Env Fate with use_experimental_anchors=True anchors Soil DT50 to 10.0 d & log Koc to ~1.59
    r_ef_on = client.post(
        "/api/mollab/env-fate/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "use_experimental_anchors": True, "force": True},
    )
    assert r_ef_on.status_code == 200, r_ef_on.text
    ef_on = r_ef_on.json()
    assert ef_on["measured_anchored"] is True
    assert ef_on["soil_dt50_days"] == 10.0
    assert "EXPERIMENTAL" in ef_on["soil_dt50_source"]
    assert "IUCLID" in ef_on["soil_dt50_source"]
    assert "IUCLID" in ef_on["koc_source"]
    assert len(ef_on["measured_anchors"]) >= 2

    # Turning off anchors restores pure In Silico model values
    r_ef_off = client.post(
        "/api/mollab/env-fate/assess",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "use_experimental_anchors": False, "force": True},
    )
    assert r_ef_off.status_code == 200, r_ef_off.text
    ef_off = r_ef_off.json()
    assert ef_off["measured_anchored"] is False
    assert ef_off["soil_dt50_source"].startswith("In Silico")
    assert ef_off["measured_anchors"] == []

    # 3. Experimental QSAR extractor pulls Klimisch 1-2 experimental rows and excludes QSAR/calc studies
    r_qext = client.get(
        "/api/mollab/qsar/experimental-extract",
        params={"endpoint_key": "log_kow", "max_klimisch": 2},
    )
    assert r_qext.status_code == 200, r_qext.text
    qx = r_qext.json()
    assert qx["row_count"] >= 1
    assert qx["iuclid_rows"] >= 1
    assert "2.81" in qx["labeled_text"]

    # Confirm the sample's (Q)SAR BCF record is strictly excluded from experimental QSAR extraction
    r_qbcf = client.get(
        "/api/mollab/qsar/experimental-extract",
        params={"endpoint_key": "custom", "custom_query": "BCF", "max_klimisch": 4},
    )
    assert r_qbcf.status_code == 200, r_qbcf.text
    assert r_qbcf.json()["row_count"] == 0

    # 4. Agent new tools: get_experimental_evidence, assess_oecd_toolbox, simulate_plant_biokinetics
    conn = mollab_db.get_mollab_connection(lab_db_path)
    try:
        cards = {}
        ev_out, ev_sum = agent._execute_agent_tool(
            conn,
            "get_experimental_evidence",
            {"smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
            cards,
        )
        assert ev_out["experimental_count"] >= 8
        assert "experimental" in ev_sum.lower()

        oecd_out, oecd_sum = agent._execute_agent_tool(
            conn,
            "assess_oecd_toolbox",
            {"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D"},
            cards,
        )
        assert oecd_out["source"] in ("offline_fallback", "live_webapi")
        assert "cramer_class" in oecd_out["headline"]
        assert "OECD Toolbox" in oecd_sum

        pbk_out, pbk_sum = agent._execute_agent_tool(
            conn,
            "simulate_plant_biokinetics",
            {"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "application_mode": "foliar_spray"},
            cards,
        )
        assert pbk_out["translocation_class"]
        assert "Plant Biokinetics" in pbk_sum
    finally:
        conn.close()


def test_gemini_tts_synthesis_and_disk_cache(mollab_client, monkeypatch):
    import base64

    _core_db, _mol_db, client, _fake_model = mollab_client
    raw_pcm = b"\x01\x00\x02\x00" * 120
    b64_pcm = base64.b64encode(raw_pcm).decode("ascii")
    captured_requests = []

    class FakeResp:
        status_code = 200

        @staticmethod
        def json():
            return {
                "id": "int_tts_mock",
                "status": "completed",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [
                            {
                                "type": "audio",
                                "mime_type": "audio/L16;rate=24000",
                                "data": b64_pcm,
                            }
                        ],
                    }
                ],
            }

    def fake_post(url, headers=None, json=None, timeout=None):
        captured_requests.append({"url": url, "headers": headers, "json": json})
        return FakeResp()

    monkeypatch.setattr(llm, "require_gemini_key", lambda conn: "test-gemini-key")
    monkeypatch.setattr(llm.requests, "post", fake_post)

    payload = {
        "text": "2,4-D passes Lipinski and shows clean systemic phloem mobility.",
        "voice": "Sadaltager",
    }

    r1 = client.post("/api/mollab/tts/speak", json=payload)
    assert r1.status_code == 200
    assert r1.headers["content-type"].startswith("audio/wav")
    assert r1.headers.get("x-tts-cache") == "miss"
    assert r1.headers.get("x-tts-voice") == "Sadaltager"
    assert r1.content[:4] == b"RIFF"
    assert len(captured_requests) == 1
    sent_json = captured_requests[0]["json"]
    assert sent_json["model"] == llm.DEFAULT_GEMINI_TTS_MODEL
    assert sent_json["response_format"] == {"type": "audio"}
    assert sent_json["generation_config"]["speech_config"][0]["voice"] == "Sadaltager"

    # Second identical request must be served from disk cache without hitting upstream API
    r2 = client.post("/api/mollab/tts/speak", json=payload)
    assert r2.status_code == 200
    assert r2.headers.get("x-tts-cache") == "hit"
    assert r2.content == r1.content
    assert len(captured_requests) == 1
    wav_files = list((mollab_db.MOLLAB_DATA_DIR / "tts_cache").glob("*.wav"))
    assert len(wav_files) == 1


def test_sketch_parent_deltas_and_dossier_dmta_badges(mollab_client):
    from app.apps.mollab.dossier_pack import build_portable_pack_data, render_dossier_pack_html

    _core_db, _mol_db, client, _fake_model = mollab_client
    smiles_24d = "O=C(O)COc1ccc(Cl)cc1Cl"

    g_resp = client.post("/api/mollab/sketch/graph", json={"smiles": smiles_24d})
    assert g_resp.status_code == 200
    g_body = g_resp.json()
    assert isinstance(g_body["alerts_count"], int)
    assert g_body["agro_herbicide_score"] is not None
    assert bool(g_body["agro_mobility_class"])

    m_resp = client.post(
        "/api/mollab/sketch/mutate",
        json={"smiles": smiles_24d, "action": "bioisostere", "value": "add_fluoro"},
    )
    assert m_resp.status_code == 200
    m_body = m_resp.json()
    assert "agro_herbicide_score" in m_body["deltas"]
    assert "alerts_count" in m_body["deltas"]

    save_resp = client.post(
        "/api/mollab/compounds",
        json={
            "name": "2,4-D-Lead",
            "smiles": smiles_24d,
            "notes": "[DMTA: Lead] Swap -Cl to cut Soil DT50",
            "tags": ["DMTA:lead"],
            "include_admet": False,
        },
    )
    assert save_resp.status_code == 200

    conn = mollab_db.get_mollab_connection()
    try:
        pack = build_portable_pack_data(conn, fetch_ghs=False)
        html_out = render_dossier_pack_html(pack)
    finally:
        conn.close()

    assert "DMTA: LEAD" in html_out
    assert "Swap -Cl to cut Soil DT50" in html_out


def test_harvest_public_candidates_chembl_timeout_pubchem_fallback_and_cache(mollab_client, monkeypatch):
    import requests as req_mod
    from app.apps.mollab import discovery

    _core_db, _mol_db, _client, _fake_model = mollab_client
    http_calls = []

    class FakeHttpResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    def fake_get(url, params=None, headers=None, timeout=None):
        http_calls.append(url)
        if "ebi.ac.uk/chembl" in url:
            raise req_mod.exceptions.ReadTimeout("Read timed out.")
        if "pubchem.ncbi.nlm.nih.gov/rest/autocomplete" in url:
            return FakeHttpResp(200, {"dictionary_terms": {"compound": ["propiconazole", "tebuconazole"]}})
        if "propiconazole" in url:
            return FakeHttpResp(
                200,
                {
                    "PropertyTable": {
                        "Properties": [
                            {"CanonicalSMILES": "CCCC1COC(Cn2cncn2)(c2ccc(Cl)cc2Cl)O1"}
                        ]
                    }
                },
            )
        if "tebuconazole" in url:
            return FakeHttpResp(
                200,
                {
                    "PropertyTable": {
                        "Properties": [
                            {"CanonicalSMILES": "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1"}
                        ]
                    }
                },
            )
        return FakeHttpResp(404, {})

    monkeypatch.setattr(discovery.requests, "get", fake_get)
    monkeypatch.setattr(discovery.time, "sleep", lambda _s: None)

    conn = mollab_db.get_mollab_connection()
    try:
        hits1, warns1 = discovery.harvest_public_candidates("triazole", limit=20, conn=conn)
        assert len(hits1) >= 2
        assert all(h["source"] == "PubChem" for h in hits1)
        assert any("PubChem fallback" in w and "HTTPSConnectionPool" not in w for w in warns1)
        calls_after_first = len(http_calls)
        assert calls_after_first >= 3

        # Second call for same query should serve cached candidates with zero HTTP calls
        hits2, warns2 = discovery.harvest_public_candidates("triazole", limit=20, conn=conn)
        assert hits2 == hits1
        assert warns2 == []
        assert len(http_calls) == calls_after_first
    finally:
        conn.close()


def test_office_exports_xlsx_pptx_and_sdf(mollab_client):
    import openpyxl
    from pptx import Presentation
    from app.apps.mollab.dossier_pack import build_portable_pack_data
    from app.apps.mollab.office_exports import (
        render_series_excel_bytes,
        render_series_pptx_bytes,
        render_series_sdf_bytes,
    )

    _core_db, _mol_db, client, _fake_model = mollab_client
    save_resp = client.post(
        "/api/mollab/compounds",
        json={
            "name": "2,4-D-Office",
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "notes": "[DMTA: Lead] Swap -Cl to cut Soil DT50",
            "tags": ["DMTA:lead"],
            "include_admet": False,
        },
    )
    assert save_resp.status_code == 200

    conn = mollab_db.get_mollab_connection()
    try:
        pack = build_portable_pack_data(conn, fetch_ghs=False)
    finally:
        conn.close()

    xlsx_bytes = render_series_excel_bytes(pack)
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes))
    assert wb.sheetnames == [
        "Summary Matrix",
        "ADMET & Env Fate",
        "Experimental Evidence",
        "MMP Cliff Transforms",
    ]
    ws1 = wb["Summary Matrix"]
    assert len(ws1._images) >= 1
    assert any(ws1.cell(row=r, column=3).value == "LEAD" for r in range(2, ws1.max_row + 1))

    pptx_bytes = render_series_pptx_bytes(pack)
    prs = Presentation(io.BytesIO(pptx_bytes))
    assert len(prs.slides) >= 3
    all_pptx_text = "\n".join(
        shp.text
        for slide in prs.slides
        for shp in slide.shapes
        if getattr(shp, "has_text_frame", False)
    )
    assert "DMTA: LEAD" in all_pptx_text

    sdf_text = render_series_sdf_bytes(pack).decode("utf-8")
    assert "$$$$" in sdf_text
    assert "<DMTA_Status>" in sdf_text
    assert "<InChIKey>" in sdf_text


def test_in_vitro_to_plant_translation_diagnostics_metabolism_and_gap_series(mollab_client):
    _core_db, _mol_db, client, _fake_model = mollab_client

    # 1. Weak base gets flagged for acidic vacuole trapping away from chloroplast stroma
    r_base = client.post(
        "/api/mollab/plant/translation-diagnose",
        json={
            "smiles": "CN(C)CCOc1ccc(-c2nc3ccccc3[nH]2)cc1",
            "name": "Basic Amine Target Analog",
            "enzyme_ic50_nm": 8.0,
            "target_compartment": "chloroplast_stroma",
            "target_tissue": "meristem_systemic",
        },
    )
    assert r_base.status_code == 200, r_base.text
    d_base = r_base.json()
    assert d_base["subcellular"]["vacuolar_trapping_alert"] is True
    assert d_base["subcellular"]["vacuole_sink_pct"] >= 72.0
    assert d_base["primary_bottleneck_id"] == "subcellular_organelle"
    assert len(d_base["barriers"]) == 6
    assert len(d_base["waterfall_steps"]) == 7
    assert d_base["layperson_story"]["headline"]
    assert d_base["chemist_summary"]

    # 2. Pro-herbicide ester is detected, cleaved to 2,4-D free acid, and compared vs unmasked acid
    r_ester = client.post(
        "/api/mollab/plant/translation-diagnose",
        json={
            "smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D Ethyl Ester",
            "enzyme_ic50_nm": 15.0,
            "target_compartment": "cytosol",
            "target_tissue": "meristem_systemic",
        },
    )
    assert r_ester.status_code == 200, r_ester.text
    d_ester = r_ester.json()
    assert d_ester["pro_herbicide_spray"]["detected"] is True
    assert d_ester["pro_herbicide_spray"]["cleaved_acid_smiles"] == "O=C(O)COc1ccc(Cl)cc1Cl"
    assert d_ester["pro_ester_comparison"] is not None
    assert d_ester["pro_ester_comparison"]["delivery_gain_fold"] >= 1.0

    # 3. GST/UGT-labile phenol + chloroacetamide flags rapid plant NTSR detox
    r_detox = client.post(
        "/api/mollab/plant/translation-diagnose",
        json={
            "smiles": "Oc1ccc(Cl)c(NC(=O)CCl)c1",
            "name": "GST-UGT-Labile Chloro-Phenol",
            "enzyme_ic50_nm": 12.0,
            "target_compartment": "chloroplast_stroma",
        },
    )
    assert r_detox.status_code == 200, r_detox.text
    d_detox = r_detox.json()
    assert d_detox["plant_metabolism"]["ntsr_risk_level"] == "High"
    assert d_detox["plant_metabolism"]["plant_half_life_hr"] < 4.5
    assert len(d_detox["plant_metabolism"]["soft_spots"]) >= 2
    assert d_detox["primary_bottleneck_id"] == "plant_metabolism"

    # 4. Curated benchmark presets & paired enzyme-vs-plant gap correlation
    r_bm = client.get("/api/mollab/plant/translation-benchmarks")
    assert r_bm.status_code == 200, r_bm.text
    benchmarks = r_bm.json()
    assert len(benchmarks) >= 8

    r_gap = client.post(
        "/api/mollab/plant/translation-gap",
        json={
            "rows": [
                {
                    "name": item["name"],
                    "smiles": item["smiles"],
                    "enzyme_pic50": item["enzyme_pic50"],
                    "plant_ped50": item["plant_ped50"],
                }
                for item in benchmarks
            ],
            "target_compartment": "chloroplast_stroma",
        },
    )
    assert r_gap.status_code == 200, r_gap.text
    d_gap = r_gap.json()
    assert d_gap["n_compounds"] >= 8
    assert len(d_gap["barrier_correlations"]) == 6
    assert any(c["pearson_r"] > 0.4 for c in d_gap["barrier_correlations"])
    assert any(r["dropoff_delta"] < 0 for r in d_gap["rows"])  # pro-herbicide gain
    assert any(r["dropoff_delta"] > 2.0 for r in d_gap["rows"])  # trapped/detox loss

    # 5. Opt-in plant_metabolic_k_hr works on plant biokinetics endpoint without changing default
    r_pk_default = client.post(
        "/api/mollab/pbpk/plant",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D"},
    )
    r_pk_fast_met = client.post(
        "/api/mollab/pbpk/plant",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D", "plant_metabolic_k_hr": 0.25},
    )
    assert r_pk_default.status_code == 200
    assert r_pk_fast_met.status_code == 200
    assert r_pk_fast_met.json()["kpis"]["plant_half_life_hr"] < r_pk_default.json()["kpis"]["plant_half_life_hr"]


def test_crop_weed_selectivity_safeners_and_pro_herbicide_masking(mollab_client):
    _core_db, _mol_db, client, _fake_model = mollab_client

    # 1a. Safener (Isoxadifen-ethyl) rescues Corn safety on Mesotrione into commercial_window
    r_meso_nosaf = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "name": "Mesotrione",
            "enzyme_ic50_nm": 8.0,
            "spray_rate_g_ha": 100.0,
            "crop_id": "corn",
            "weed_id": "palmer_amaranth",
            "safener_id": "none",
        },
    )
    r_meso_isox = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "name": "Mesotrione",
            "enzyme_ic50_nm": 8.0,
            "spray_rate_g_ha": 100.0,
            "crop_id": "corn",
            "weed_id": "palmer_amaranth",
            "safener_id": "isoxadifen_ethyl",
        },
    )
    assert r_meso_nosaf.status_code == 200, r_meso_nosaf.text
    assert r_meso_isox.status_code == 200, r_meso_isox.text
    d_mn = r_meso_nosaf.json()
    d_mi = r_meso_isox.json()
    assert d_mn["crop_injury_pct"] > 30.0
    assert d_mi["crop_injury_pct"] <= 18.0
    assert d_mi["selectivity_index"] > 10.0
    assert d_mi["verdict"] == "commercial_window"

    # 1b. Crop safener (Benoxacor) rescues corn injury and improves Selectivity Index on Acetochlor
    r_unsaf = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CCc1cccc(C)c1N(COCC)C(=O)CCl",
            "name": "Acetochlor",
            "enzyme_ic50_nm": 4.0,
            "spray_rate_g_ha": 1200.0,
            "target_compartment": "cytosol",
            "crop_id": "corn",
            "weed_id": "giant_foxtail",
            "safener_id": "none",
        },
    )
    r_benox = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CCc1cccc(C)c1N(COCC)C(=O)CCl",
            "name": "Acetochlor",
            "enzyme_ic50_nm": 4.0,
            "spray_rate_g_ha": 1200.0,
            "target_compartment": "cytosol",
            "crop_id": "corn",
            "weed_id": "giant_foxtail",
            "safener_id": "benoxacor",
        },
    )
    assert r_unsaf.status_code == 200, r_unsaf.text
    assert r_benox.status_code == 200, r_benox.text
    d_unsaf = r_unsaf.json()
    d_benox = r_benox.json()
    assert d_benox["selectivity_index"] > d_unsaf["selectivity_index"]
    assert d_benox["crop_injury_pct"] < d_unsaf["crop_injury_pct"]
    assert len(d_benox["rate_curve"]) == 9

    # 2. NTSR-resistant Blackgrass reduces Selectivity Index vs susceptible Foxtail on Mesotrione
    r_sus = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "name": "Mesotrione",
            "crop_id": "corn",
            "weed_id": "giant_foxtail",
            "safener_id": "isoxadifen_ethyl",
        },
    )
    r_ntsr = client.post(
        "/api/mollab/plant/selectivity",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "name": "Mesotrione",
            "crop_id": "corn",
            "weed_id": "blackgrass_ntsr",
            "safener_id": "isoxadifen_ethyl",
        },
    )
    assert r_sus.status_code == 200 and r_ntsr.status_code == 200
    assert r_ntsr.json()["selectivity_index"] < r_sus.json()["selectivity_index"]
    assert r_ntsr.json()["weed_control_pct"] < r_sus.json()["weed_control_pct"]

    # 3. Pro-herbicide masking on 2,4-D generates >= 5 esters & flags volatile methyl vs low-drift butoxyethyl
    r_mask_acid = client.post(
        "/api/mollab/plant/pro-masks",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D"},
    )
    assert r_mask_acid.status_code == 200, r_mask_acid.text
    d_acid = r_mask_acid.json()
    assert d_acid["detected_handle"] == "carboxylic_acid"
    assert len(d_acid["candidates"]) >= 5
    by_id = {c["id"]: c for c in d_acid["candidates"]}
    assert by_id["methyl_ester"]["drift_risk_level"] == "High"
    assert by_id["butoxyethyl_ester"]["drift_risk_level"] == "Low"
    assert by_id["butoxyethyl_ester"]["est_vapor_pressure_mpa"] < by_id["methyl_ester"]["est_vapor_pressure_mpa"]
    assert d_acid["best_candidate"] is not None
    assert d_acid["best_candidate"]["drift_risk_level"] == "Low"

    # 4. Pro-herbicide masking on Phenol detects phenol handle and masks -OH
    r_mask_ph = client.post(
        "/api/mollab/plant/pro-masks",
        json={"smiles": "Oc1ccc(Cl)c(NC(=O)CCl)c1", "name": "Chloro-Phenol"},
    )
    assert r_mask_ph.status_code == 200, r_mask_ph.text
    d_ph = r_mask_ph.json()
    assert d_ph["detected_handle"] == "phenol"
    assert len(d_ph["candidates"]) >= 3


def test_field_agronomy_formulation_resistance_and_soil_leaching(mollab_client):
    _core_db, _mol_db, client, _fake_model = mollab_client

    # 1. Formulation: 2,4-D acid loses potency in 600 ppm hard water, and AMS rescues it
    r_hard = client.post(
        "/api/mollab/field/formulation",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "formulation_type": "SL",
            "adjuvant": "none",
            "water_hardness_ppm": 600,
            "tank_ph": 7.4,
        },
    )
    assert r_hard.status_code == 200, r_hard.text
    d_hard = r_hard.json()
    assert d_hard["hard_water_loss_pct"] >= 15.0

    r_ams = client.post(
        "/api/mollab/field/formulation",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "formulation_type": "SL",
            "adjuvant": "AMS",
            "water_hardness_ppm": 600,
            "tank_ph": 7.4,
        },
    )
    assert r_ams.status_code == 200, r_ams.text
    d_ams = r_ams.json()
    assert d_ams["hard_water_loss_pct"] < d_hard["hard_water_loss_pct"] * 0.35
    assert d_ams["effective_delivery_pct"] > d_hard["effective_delivery_pct"] + 15.0

    # 2. Tank pH alkaline hydrolysis flag on ester + Auxin/ACCase antagonism
    r_ph = client.post(
        "/api/mollab/field/formulation",
        json={
            "smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl",
            "formulation_type": "EC",
            "tank_ph": 8.8,
        },
    )
    assert r_ph.status_code == 200, r_ph.text
    assert r_ph.json()["ph_stability_loss_pct"] >= 15.0

    r_antag = client.post(
        "/api/mollab/field/formulation",
        json={
            "smiles": "CCOC(=O)C(C)Oc1ccc(Oc2nc3ccc(Cl)cc3nc2)cc1",
            "formulation_type": "EC",
            "tank_partner": "2,4-D",
        },
    )
    assert r_antag.status_code == 200, r_antag.text
    assert r_antag.json()["partner_antagonism_loss_pct"] >= 20.0

    # 3. Resistance durability: 2-way mix outlasts solo HRAC 2
    r_solo = client.post(
        "/api/mollab/field/resistance",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "moa_group": "HRAC 2 (ALS)",
            "strategy": "solo",
            "years": 15,
        },
    )
    assert r_solo.status_code == 200, r_solo.text
    d_solo = r_solo.json()

    r_mix = client.post(
        "/api/mollab/field/resistance",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "moa_group": "HRAC 2 (ALS)",
            "strategy": "two_way_mix",
            "partner_moa_group": "HRAC 14 (PPO)",
            "years": 15,
        },
    )
    assert r_mix.status_code == 200, r_mix.text
    d_mix = r_mix.json()
    assert d_mix["years_to_50pct_resistance"] > d_solo["years_to_50pct_resistance"]
    assert d_mix["final_control_pct"] > d_solo["final_control_pct"]

    # 4. Soil leaching: -CF3 triketone triggers TFA warning and deeper leaching in sandy storm vs loam normal
    r_sandy = client.post(
        "/api/mollab/field/soil-leaching",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(C(F)(F)F)c1",
            "soil_texture": "sandy",
            "rainfall_regime": "heavy_storm",
            "buffer_width_m": 5,
        },
    )
    assert r_sandy.status_code == 200, r_sandy.text
    d_sandy = r_sandy.json()
    assert d_sandy["tfa_warning"] is True
    assert d_sandy["tfa_max_depth_cm"] >= 100.0
    assert d_sandy["risk_tier"] in ("High", "Moderate")

    r_muck = client.post(
        "/api/mollab/field/soil-leaching",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "soil_texture": "muck_high_om",
            "rainfall_regime": "dry",
            "buffer_width_m": 15,
        },
    )
    assert r_muck.status_code == 200, r_muck.text
    d_muck = r_muck.json()
    assert d_muck["tfa_warning"] is False
    assert d_muck["retardation_factor"] > d_sandy["retardation_factor"]
    assert d_muck["parent_max_depth_cm"] < d_sandy["parent_max_depth_cm"]


def test_lab_notebook_crud_and_agent_provider_override(mollab_client, monkeypatch):
    _core_db, _mol_db, client, _fake_model = mollab_client

    # 1. Lab Notebook CRUD + filtering + pinning order
    r_c1 = client.post(
        "/api/mollab/notebook",
        json={
            "title": "2,4-D Hard Water Chelation Note",
            "category": "agent_answer",
            "prompt": "Why does hard water hurt 2,4-D?",
            "content": "Ca2+ chelates 2,4-D acid; add **AMS** first.",
            "active_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "active_name": "2,4-D",
            "model": "gemini-4-carbon",
            "tags": ["hard-water", "AMS"],
            "pinned": False,
        },
    )
    assert r_c1.status_code == 200, r_c1.text
    n1 = r_c1.json()
    assert n1["pinned"] is False
    assert "AMS" in n1["tags"]

    r_c2 = client.post(
        "/api/mollab/notebook",
        json={
            "title": "CF3 TFA Groundwater Hypothesis",
            "category": "hypothesis",
            "content": "Swap `-CF3` for `-CHF2` to remove TFA formation.",
            "tags": ["TFA"],
            "pinned": True,
        },
    )
    assert r_c2.status_code == 200, r_c2.text
    n2 = r_c2.json()

    r_list = client.get("/api/mollab/notebook")
    assert r_list.status_code == 200, r_list.text
    items = r_list.json()
    assert len(items) >= 2
    assert items[0]["id"] == n2["id"]  # pinned item first

    r_search = client.get("/api/mollab/notebook?q=chelation&category=agent_answer")
    assert r_search.status_code == 200
    assert [x["id"] for x in r_search.json()] == [n1["id"]]

    r_patch = client.patch(
        f"/api/mollab/notebook/{n1['id']}",
        json={"pinned": True, "title": "2,4-D Hard Water (Pinned)"},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["pinned"] is True
    assert r_patch.json()["title"] == "2,4-D Hard Water (Pinned)"

    r_del = client.delete(f"/api/mollab/notebook/{n2['id']}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    # 2. Per-run llm_provider='local_openai' routes agent chat via LOCAL_LLM_SENTINEL even when global setting is gemini
    import app.apps.mollab.agent as mollab_agent
    from app.core.llm import LOCAL_LLM_SENTINEL

    seen_keys = []

    def _fake_turn(api_key, **_kwargs):
        seen_keys.append(api_key)
        return {"function_calls": [], "text": "Mocked local summary.", "content": {"role": "model", "parts": [{"text": "Mocked local summary."}]}}

    monkeypatch.setattr(mollab_agent, "call_gemini_tool_turn", _fake_turn)
    r_chat = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Summarize 2,4-D briefly.",
            "active_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "active_name": "2,4-D",
            "llm_provider": "local_openai",
        },
    )
    assert r_chat.status_code == 200, r_chat.text
    assert seen_keys == [LOCAL_LLM_SENTINEL]
    assert r_chat.json()["message"]["model"].startswith("local:")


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


def test_lab_notebook_eln_molecules_metrics_and_status_filters(mollab_client):
    _core_db, _mol_db, client, _fake_model = mollab_client

    r_create = client.post(
        "/api/mollab/notebook",
        json={
            "title": "HPPD Triketone SAR Hypothesis",
            "category": "hypothesis",
            "status": "active_hypothesis",
            "project_id": 1,
            "tags": ["hppd", "sar"],
            "molecules": [
                {
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "name": "Mesotrione",
                    "role": "Parent",
                },
                {
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
                    "name": "Sulcotrione",
                    "role": "Analog",
                },
            ],
            "metrics": [
                {"label": "Vina ΔG", "value": "-9.2 kcal/mol", "tone": "emerald"},
                {"label": "Fe Anchor", "value": "2.18 Å", "tone": "emerald"},
            ],
            "content": "## SAR Decision\n\nSulcotrione swaps nitro for chloro while preserving Fe(II) chelation.",
        },
    )
    assert r_create.status_code == 200, r_create.text
    created = r_create.json()
    assert created["status"] == "active_hypothesis"
    assert len(created["molecules"]) == 2
    assert "<svg" in created["molecules"][0]["svg"]
    assert created["molecules"][0]["mw"] is not None
    assert created["molecules"][0]["formula"]
    assert len(created["metrics"]) == 2

    # Filter by status & project_id
    r_filt = client.get("/api/mollab/notebook?status=active_hypothesis&project_id=1")
    assert r_filt.status_code == 200
    assert any(x["id"] == created["id"] for x in r_filt.json())

    # Update status to validated & edit metrics
    r_patch = client.patch(
        f"/api/mollab/notebook/{created['id']}",
        json={
            "status": "validated",
            "metrics": [{"label": "Validated", "value": "Confirmed in 6J63", "tone": "emerald"}],
        },
    )
    assert r_patch.status_code == 200
    patched = r_patch.json()
    assert patched["status"] == "validated"
    assert patched["metrics"][0]["label"] == "Validated"
    assert len(patched["molecules"]) == 2


def test_agent_new_agro_notebook_tools_and_thread_rename(mollab_client, monkeypatch):
    import app.apps.mollab.agent as mollab_agent

    _core_db, mol_db, client, _fake_model = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    cards = {}
    smiles = "O=C(O)COc1ccc(Cl)cc1Cl"

    try:
        # 1. Plant Translation agent tool
        out_tr, sum_tr = mollab_agent._execute_agent_tool(
            conn,
            "diagnose_plant_translation",
            {"smiles": smiles, "name": "2,4-D"},
            cards,
        )
        assert "overall_translation_score" in out_tr
        assert "Plant Translation:" in sum_tr

        # 2. Crop vs. Weed Selectivity agent tool
        out_sel, sum_sel = mollab_agent._execute_agent_tool(
            conn,
            "simulate_crop_selectivity",
            {"smiles": smiles, "crop_id": "corn", "weed_id": "palmer_amaranth", "safener_id": "isoxadifen_ethyl"},
            cards,
        )
        assert "selectivity_index" in out_sel
        assert "Crop Selectivity" in sum_sel

        # 3. Field Agronomy tools (formulation, resistance, soil_leaching)
        for mod_name in ("formulation", "resistance", "soil_leaching"):
            out_f, _sum_f = mollab_agent._execute_agent_tool(
                conn,
                "run_field_agronomy_tool",
                {"module": mod_name, "smiles": smiles},
                cards,
            )
            assert "verdict_label" in out_f

        # 4. Notebook recall tool
        r_nb = client.post(
            "/api/mollab/notebook",
            json={
                "title": "2,4-D Agent Recall Benchmark",
                "status": "decision",
                "active_smiles": smiles,
                "active_name": "2,4-D",
                "content": "AMS conditioner restores hard-water delivery.",
            },
        )
        assert r_nb.status_code == 200
        out_search, _ = mollab_agent._execute_agent_tool(
            conn,
            "search_lab_notebook",
            {"query": "AMS conditioner", "status": "decision"},
            cards,
        )
        assert out_search["count"] >= 1
        assert any("2,4-D Agent Recall" in e["title"] for e in out_search["entries"])
    finally:
        conn.close()

    # 5. Agent thread rename endpoint
    monkeypatch.setattr(
        mollab_agent,
        "call_gemini_tool_turn",
        lambda *_a, **_kw: {
            "function_calls": [],
            "text": "Quick agent summary.",
            "content": {"role": "model", "parts": [{"text": "Quick agent summary."}]},
        },
    )
    r_chat = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Initial query for rename test.",
            "llm_provider": "local_openai",
        },
    )
    assert r_chat.status_code == 200, r_chat.text
    tid = r_chat.json()["thread"]["id"]

    r_ren = client.patch(
        f"/api/mollab/agent/threads/{tid}",
        json={"title": "2,4-D Field & Translation Review"},
    )
    assert r_ren.status_code == 200, r_ren.text
    assert r_ren.json()["title"] == "2,4-D Field & Translation Review"






