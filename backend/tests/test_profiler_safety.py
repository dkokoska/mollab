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
    assert "Acropetal Sy<" not in html_out
    assert "Oral F " in html_out
    # Full translocation / MoA / GUS+PMT labels should not be chopped mid-word in the triage table
    for p_bk in (pack.get("plant_biokinetics") or {}).values():
        t_cls = str(p_bk.get("translocation_class") or "").strip()
        if t_cls:
            assert t_cls in html_out


def test_quantum_electronics_profile_and_fukui(mollab_client):
    _, _, client, _ = mollab_client

    resp = client.post(
        "/api/mollab/quantum",
        json={
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "name": "Mesotrione",
            "solvent": "water",
            "force": True,
        },
    )
    assert resp.status_code == 200, resp.text
    qm = resp.json()
    assert qm["engine"] in ("GFN2-xTB", "RDKit EHT-QM")
    assert qm["gap_ev"] > 0.5
    assert qm["lumo_ev"] > qm["homo_ev"]
    assert qm["dipole_debye"] >= 0.0
    assert len(qm["dipole_vector"]) == 3
    assert "V2000" in qm["molblock_3d"]
    assert "<svg" in qm["reactivity_svg"]
    assert len(qm["atoms"]) >= 30
    assert max(a["f_minus"] for a in qm["atoms"]) > 0.04
    assert max(a["f_plus"] for a in qm["atoms"]) > 0.04
    assert qm["min_charge_e"] < 0.0 < qm["max_charge_e"]


def test_quantum_electronics_24d_and_none_stdout_guard(mollab_client):
    from app.apps.mollab.quantum import _parse_xtb_stdout

    assert _parse_xtb_stdout(None, 5) == (None, None, None, None)

    _, _, client, _ = mollab_client
    resp = client.post(
        "/api/mollab/quantum",
        json={
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "solvent": "water",
            "force": True,
        },
    )
    assert resp.status_code == 200, resp.text
    qm = resp.json()
    assert qm["engine"] in ("GFN2-xTB", "RDKit EHT-QM")
    assert qm["gap_ev"] > 0.5
    assert qm["lumo_ev"] > qm["homo_ev"]
    assert len(qm["atoms"]) >= 14
    assert max(a["f_minus"] for a in qm["atoms"]) > 0.0
    assert max(a["f_plus"] for a in qm["atoms"]) > 0.0

    # Cached panels must auto-restore the Quantum & ESP payload for revisited compounds
    cp_resp = client.get("/api/mollab/cached-panels?smiles=O%3DC%28O%29COc1ccc%28Cl%29cc1Cl")
    assert cp_resp.status_code == 200, cp_resp.text
    cp = cp_resp.json()
    assert cp["quantum"] is not None
    assert cp["quantum"]["canonical_smiles"] == qm["canonical_smiles"]
    assert cp["quantum"]["gap_ev"] == qm["gap_ev"]
