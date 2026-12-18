"""Tests for Milestone 1: Reactions & Reactivity Lab + Two-Way Library Experimental Write-Back."""

from app.apps.mollab import db as mollab_db
from app.apps.mollab.reactions import (
    analyze_functional_groups,
    match_fukui_reactivity,
    simulate_reaction,
)


def test_ertl_ifg_and_simulate_reactions():
    # 1. Ertl IFG on Aspirin & Salicylic Acid
    asp_fg = analyze_functional_groups("CC(=O)Oc1ccccc1C(=O)O", name="Aspirin")
    names = {g["group_name"] for g in asp_fg["groups"]}
    assert "Carboxylic Acid" in names
    assert "Ester" in names

    # 2. Aspirin synthesis: Salicylic Acid + Acetyl Chloride -> Aspirin
    asp_rxn = simulate_reaction(None, "O=C(O)c1ccccc1O", "CC(=O)Cl", "Salicylic Acid", "Acetyl Chloride")
    assert asp_rxn["matched_count"] >= 1
    assert asp_rxn["matched_reactions"][0]["products"][0]["canonical_smiles"] == "CC(=O)Oc1ccccc1C(=O)O"

    # 3. Diels-Alder: 100% Atom Economy
    da_rxn = simulate_reaction(None, "C=CC=C", "C=CC#N", "1,3-Butadiene", "Acrylonitrile")
    assert da_rxn["matched_reactions"][0]["atom_economy_pct"] == 100.0
    assert da_rxn["matched_reactions"][0]["products"][0]["canonical_smiles"] == "N#CC1CC=CCC1"

    # 4. CuAAC Click 1,4-triazole: 100% Atom Economy
    clk = simulate_reaction(None, "Cc1ccc(N=[N+]=[N-])cc1", "C#Cc1ccccc1", "Azide", "Alkyne")
    assert clk["matched_reactions"][0]["atom_economy_pct"] == 100.0
    assert clk["matched_reactions"][0]["products"][0]["canonical_smiles"] == "Cc1ccc(-n2cc(-c3ccccc3)nn2)cc1"

    # 5. Suzuki-Miyaura: 4-Bromotoluene + Phenylboronic Acid -> 4-Methylbiphenyl
    suz = simulate_reaction(None, "Cc1ccc(Br)cc1", "OB(O)c1ccccc1")
    assert suz["matched_reactions"][0]["products"][0]["canonical_smiles"] == "Cc1ccc(-c2ccccc2)cc1"


def test_fukui_matchmaker_and_api_writeback(mollab_client):
    _, mol_db, client, _ = mollab_client

    # Quantum/EHT Fukui Matchmaker between Ethylamine (nucleophile) and Acetone (electrophile)
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        fk = match_fukui_reactivity(conn, "CCN", "CC(=O)C", name_a="Ethylamine", name_b="Acetone")
        assert fk["nucleophile"]["name"] == "Ethylamine"
        assert fk["electrophile"]["name"] == "Acetone"
        assert fk["favored_gap_ev"] <= fk["reverse_gap_ev"]
    finally:
        conn.close()

    # API: functional-groups, presets, simulate, quiz, attach-experimental
    r_pre = client.get("/api/mollab/reactions/presets")
    assert r_pre.status_code == 200
    assert len(r_pre.json()["templates"]) >= 16

    r_fg = client.post("/api/mollab/reactions/functional-groups", json={"smiles": "O=C(O)c1ccccc1O", "name": "Salicylic Acid"})
    assert r_fg.status_code == 200
    assert r_fg.json()["ifg_count"] >= 2

    r_sim = client.post(
        "/api/mollab/reactions/simulate",
        json={"reactant_a": "O=C(O)c1ccccc1", "reactant_b": "CCN", "name_a": "Benzoic Acid", "name_b": "Ethylamine"},
    )
    assert r_sim.status_code == 200
    top = r_sim.json()["matched_reactions"][0]
    prod_smi = top["products"][0]["canonical_smiles"]
    assert prod_smi == "CCNC(=O)c1ccccc1"

    # Write-back simulated product + Atom Economy + HPLC purity into Project Library experimental_json
    r_att1 = client.post(
        "/api/mollab/compounds/attach-experimental",
        json={
            "smiles": prod_smi,
            "name": "N-Ethylbenzamide",
            "experimental": {"atom_economy_pct": top["atom_economy_pct"], "synthesis_reaction": "Amide Coupling"},
            "tags": ["synthesized"],
        },
    )
    assert r_att1.status_code == 200
    rec1 = r_att1.json()
    assert rec1["experimental"]["atom_economy_pct"] == top["atom_economy_pct"]
    assert rec1["experimental"]["synthesis_reaction"] == "Amide Coupling"

    # Second call merges new analytical measurement (HPLC purity %) without wiping prior reaction metadata
    r_att2 = client.post(
        "/api/mollab/compounds/attach-experimental",
        json={
            "smiles": prod_smi,
            "experimental": {"hplc_purity_pct": 98.6},
            "tags": ["chromatogram"],
        },
    )
    assert r_att2.status_code == 200
    rec2 = r_att2.json()
    assert rec2["experimental"]["atom_economy_pct"] == top["atom_economy_pct"]
    assert rec2["experimental"]["hplc_purity_pct"] == 98.6
    assert "synthesized" in rec2["tags"] and "chromatogram" in rec2["tags"]

    # Quiz endpoints
    r_q = client.get("/api/mollab/reactions/quiz")
    assert r_q.status_code == 200
    assert len(r_q.json()["quizzes"]) == 6
    r_qc = client.post("/api/mollab/reactions/quiz/check", json={"quiz_id": "rq_aspirin", "guess": "CC(=O)Oc1ccccc1C(=O)O"})
    assert r_qc.status_code == 200
    assert r_qc.json()["correct"] is True

    # Cache stats stays clean with Other Cached Payloads == 0
    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    cats = {c["category"]: c["count"] for c in r_cs.json()["categories"]}
    assert cats.get("other", 0) == 0
