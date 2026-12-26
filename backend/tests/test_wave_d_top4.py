"""Tests for Wave D (Top 4 GitHub-Inspired Upgrades):
1. MolLab MCP Server (JSON-RPC 2.0 HTTP + tools/resources)
2. PoseBusters-style 10-check Pose Sanity Scorecard + ProLIF-style MD frame_hits
3. ChemLint-style QSAR Dataset Hygiene & Leakage Auditor + Active-Learning Next-Batch Picker
4. NMR Solvent Impurity Flagger, qNMR Purity, Regioisomer Ranker & Virtual Silica TLC Plate
"""

from __future__ import annotations

import json

from rdkit import Chem
from rdkit.Chem import AllChem


def _embed_molblock(smiles: str) -> str:
    mol = Chem.MolFromSmiles(smiles)
    mol_h = Chem.AddHs(mol)
    AllChem.EmbedMolecule(mol_h, AllChem.ETKDGv3())
    AllChem.MMFFOptimizeMolecule(mol_h, maxIters=200)
    return Chem.MolToMolBlock(Chem.RemoveHs(mol_h))


def test_mcp_server_initialize_list_and_call_tools(mollab_client):
    _, _, client, _ = mollab_client

    r_info = client.get("/api/system/mcp/info")
    assert r_info.status_code == 200, r_info.text
    info = r_info.json()
    assert info["tool_count"] >= 42
    assert "check_pose_sanity" in info["tool_names"]
    assert "audit_qsar_dataset" in info["tool_names"]
    assert "flag_nmr_solvent_impurities" in info["tool_names"]
    assert "simulate_tlc_plate" in info["tool_names"]

    # initialize
    r_init = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert r_init.status_code == 200
    assert r_init.json()["result"]["serverInfo"]["name"] == "mollab-mcp"

    # notification returns 204
    r_notif = client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"})
    assert r_notif.status_code == 204

    # tools/list has lowercase JSON Schema types
    r_list = client.post("/mcp", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    assert r_list.status_code == 200
    tools = r_list.json()["result"]["tools"]
    assert len(tools) == info["tool_count"]
    for t in tools:
        assert t["inputSchema"]["type"] == "object"

    # tools/call -> simulate_tlc_plate
    r_call = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "simulate_tlc_plate",
                "arguments": {
                    "compounds": [{"name": "Biphenyl", "smiles": "c1ccc(-c2ccccc2)cc1"}],
                    "eluent_system": "hexane_etoac",
                    "polar_pct": 20,
                },
            },
        },
    )
    assert r_call.status_code == 200
    res_obj = r_call.json()["result"]
    assert res_obj["isError"] is False
    parsed = json.loads(res_obj["content"][0]["text"])
    assert len(parsed["result"]["lanes"]) == 1

    # resources/list & resources/read
    r_res = client.post("/mcp", json={"jsonrpc": "2.0", "id": 4, "method": "resources/list"})
    assert r_res.status_code == 200
    uris = [r["uri"] for r in r_res.json()["result"]["resources"]]
    assert "mollab://status" in uris
    assert "mollab://projects" in uris

    r_read = client.post("/mcp", json={"jsonrpc": "2.0", "id": 5, "method": "resources/read", "params": {"uri": "mollab://status"}})
    assert r_read.status_code == 200
    st_json = json.loads(r_read.json()["result"]["contents"][0]["text"])
    assert st_json["tool_count"] == info["tool_count"]


def test_pose_sanity_clean_clash_and_stereo_endpoint(mollab_client):
    from app.apps.mollab.pose_sanity import evaluate_pose_sanity

    _, _, client, _ = mollab_client

    mb = _embed_molblock("O=C(O)COc1ccc(Cl)cc1Cl")
    clean = evaluate_pose_sanity(mb, expected_smiles="O=C(O)COc1ccc(Cl)cc1Cl")
    assert clean["verdict"] == "Pass", clean
    assert clean["passed_count"] == clean["total_checks"]

    # Inject severe protein steric clash on top of atom 0
    mol = Chem.MolFromMolBlock(mb)
    pos0 = list(mol.GetConformer().GetAtomPosition(0))
    clashing_rec = [
        {"coord": pos0, "element": "C", "residue": "PHE100"},
        {"coord": [pos0[0] + 0.1, pos0[1], pos0[2]], "element": "C", "residue": "PHE101"},
        {"coord": [pos0[0], pos0[1] + 0.1, pos0[2]], "element": "C", "residue": "PHE102"},
    ]
    clashed = evaluate_pose_sanity(mb, receptor_atoms=clashing_rec, expected_smiles="O=C(O)COc1ccc(Cl)cc1Cl")
    assert clashed["verdict"] == "Fail"
    assert "protein_clash" in clashed["failed_checks"]

    # Formula mismatch fails connectivity
    bad_f = evaluate_pose_sanity(mb, expected_smiles="CCO")
    assert "connectivity" in bad_f["failed_checks"]

    # HTTP route smoke
    r = client.post("/api/mollab/docking/pose-sanity", json={"molblock": mb, "expected_smiles": "O=C(O)COc1ccc(Cl)cc1Cl"})
    assert r.status_code == 200, r.text
    assert r.json()["verdict"] == "Pass"


def test_qsar_hygiene_audit_and_active_learning_batch(mollab_client):
    _, _, client, _ = mollab_client

    csv_text = "\n".join(
        [
            "name,smiles,pIC50",
            '"2,4-D",O=C(O)COc1ccc(Cl)cc1Cl,6.8',
            '"2,4-D salt",O=C([O-])COc1ccc(Cl)cc1Cl.[Na+],6.7',
            '"2,4-D dup",Clc1ccc(OCC(=O)O)c(Cl)c1,5.0',
            "L-Ala,C[C@H](N)C(=O)O,4.2",
            "D-Ala,C[C@@H](N)C(=O)O,4.9",
            "Bad,NOT_SMILES,5.0",
            "MCPA,Cc1cc(Cl)ccc1OCC(=O)O,6.4",
            "Triclopyr,O=C(O)COc1nc(Cl)c(Cl)cc1Cl,6.1",
            "Dicamba,COc1c(Cl)ccc(Cl)c1C(=O)O,5.9",
            "Clopyralid,O=C(O)c1nc(Cl)ccc1Cl,5.5",
        ]
    )
    r_aud = client.post("/api/mollab/qsar/audit-dataset", json={"csv_text": csv_text})
    assert r_aud.status_code == 200, r_aud.text
    aud = r_aud.json()
    assert aud["invalid_count"] == 1
    assert aud["salt_stripped_count"] == 1
    assert aud["duplicate_groups"] >= 1
    assert aud["conflict_groups"] >= 1
    assert aud["stereoisomer_leakage_groups"] >= 1
    assert "canonical_smiles" in aud["cleaned_csv"]

    # Train a tiny QSAR model then run active-learning picker
    train_csv = "\n".join(
        [
            "smiles,pIC50",
            "O=C(O)COc1ccc(Cl)cc1Cl,6.8",
            "Cc1cc(Cl)ccc1OCC(=O)O,6.4",
            "O=C(O)COc1nc(Cl)c(Cl)cc1Cl,6.1",
            "COc1c(Cl)ccc(Cl)c1C(=O)O,5.9",
            "O=C(O)c1nc(Cl)ccc1Cl,5.5",
            "O=C(O)COc1ccc(Cl)cc1,5.2",
            "O=C(O)COc1ccccc1,4.1",
            "c1ccccc1,2.0",
            "CCO,1.2",
            "CC(=O)O,1.8",
        ]
    )
    r_tr = client.post(
        "/api/mollab/discovery/qsar/train",
        json={"name": "WaveD Test Model", "target_name": "pIC50", "labeled_text": train_csv},
    )
    assert r_tr.status_code == 200, r_tr.text
    model_id = r_tr.json()["id"]

    r_pick = client.post(
        "/api/mollab/qsar/active-learning-batch",
        json={
            "model_id": model_id,
            "candidates": [
                {"name": "C1", "smiles": "Nc1c(Cl)c(F)nc(OCC(=O)O)c1Cl"},
                {"name": "C2", "smiles": "CCOC(=O)COc1ccc(Cl)cc1Cl"},
                {"name": "C3", "smiles": "Cn1c(=O)c2c(ncn2C)n(C)c1=O"},
                {"name": "C4", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
            ],
            "batch_size": 3,
            "explore_weight": 0.5,
            "diversity_weight": 0.35,
            "goal": "maximize",
        },
    )
    assert r_pick.status_code == 200, r_pick.text
    picked = r_pick.json()
    assert len(picked["batch"]) == 3
    assert picked["batch"][0]["selection_tag"] in ("Exploit", "Balanced", "Explore")


def test_nmr_tools_and_tlc_plate_simulator(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Solvent impurity flagger
    r_flag = client.post(
        "/api/mollab/spectra/nmr-impurities",
        json={"peaks_ppm": [7.26, 6.82, 5.30, 1.56, 4.65], "solvent": "CDCl3", "nucleus": "1H"},
    )
    assert r_flag.status_code == 200, r_flag.text
    fl = r_flag.json()
    assert len(fl["flagged_peaks"]) == 3  # CDCl3, DCM, H2O
    assert len(fl["clean_peaks"]) == 2

    # 2. qNMR purity
    r_q = client.post(
        "/api/mollab/spectra/qnmr-purity",
        json={
            "analyte_integral": 1.0,
            "std_integral": 1.0,
            "analyte_protons": 2,
            "std_protons": 2,
            "analyte_mw": 200.0,
            "std_mw": 100.0,
            "analyte_mass_mg": 10.0,
            "std_mass_mg": 5.0,
            "std_purity_pct": 100.0,
        },
    )
    assert r_q.status_code == 200, r_q.text
    assert r_q.json()["purity_pct"] == 100.0

    # 3. Regioisomer ranker
    r_rank = client.post(
        "/api/mollab/spectra/nmr-rank-candidates",
        json={
            "exp_h_ppm": [7.26, 7.40, 7.12, 6.80, 4.68],
            "exp_c_ppm": [172.0, 152.0, 130.0, 115.0, 65.5],
            "candidates": [
                {"name": "2,4-D", "smiles": "O=C(O)COc1ccc(Cl)cc1Cl"},
                {"name": "Hexane", "smiles": "CCCCCC"},
            ],
            "solvent": "CDCl3",
        },
    )
    assert r_rank.status_code == 200, r_rank.text
    assert r_rank.json()["candidates"][0]["name"] == "2,4-D"

    # 4. Virtual TLC plate simulator: higher polar % increases Rf, Et3N reduces amine tailing
    r_low = client.post(
        "/api/mollab/bench/tlc-simulate",
        json={
            "compounds": [
                {"name": "Biphenyl", "smiles": "c1ccc(-c2ccccc2)cc1"},
                {"name": "Benzylamine", "smiles": "NCc1ccccc1"},
            ],
            "eluent_system": "hexane_etoac",
            "polar_pct": 10,
            "modifier": "none",
        },
    )
    r_high = client.post(
        "/api/mollab/bench/tlc-simulate",
        json={
            "compounds": [
                {"name": "Biphenyl", "smiles": "c1ccc(-c2ccccc2)cc1"},
                {"name": "Benzylamine", "smiles": "NCc1ccccc1"},
            ],
            "eluent_system": "hexane_etoac",
            "polar_pct": 70,
            "modifier": "1% Et3N",
        },
    )
    assert r_low.status_code == 200 and r_high.status_code == 200
    low_amine = r_low.json()["lanes"][1]
    high_amine = r_high.json()["lanes"][1]
    assert low_amine["tailing_risk"] == "High"
    assert high_amine["tailing_risk"] == "Low"
    assert high_amine["rf"] > low_amine["rf"]
    assert high_amine["stains"]["ninhydrin"] is True
