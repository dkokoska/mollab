"""Tests for Milestone 1: Reactions & Reactivity Lab + Two-Way Library Experimental Write-Back."""

from app.apps.mollab import db as mollab_db
from app.apps.mollab.reactions import (
    _FG_CATALOG,
    _REACTION_QUIZZES,
    BUILDING_BLOCK_REAGENTS,
    REACTION_PRESETS,
    REACTION_TEMPLATES,
    analyze_functional_groups,
    check_reaction_quiz,
    list_reaction_quizzes,
    match_fukui_reactivity,
    simulate_reaction,
)


def test_ertl_ifg_and_simulate_reactions():
    assert len(_FG_CATALOG) >= 36
    assert len(REACTION_TEMPLATES) >= 36
    assert len(REACTION_PRESETS) >= 20
    assert len(BUILDING_BLOCK_REAGENTS) >= 20

    # Verify every single ReactionSMARTS template on its own curated example pair
    for tmpl in REACTION_TEMPLATES:
        sim = simulate_reaction(
            None,
            tmpl.example_a,
            tmpl.example_b,
            tmpl.example_name_a,
            tmpl.example_name_b,
            reaction_id=tmpl.id,
        )
        assert sim["matched_count"] >= 1, f"Template {tmpl.id} failed to match its example reactants"

    # Verify every single Reaction Preset auto-matches at least one reaction
    for pre in REACTION_PRESETS:
        sim_pre = simulate_reaction(None, pre["reactant_a"], pre["reactant_b"], pre["name_a"], pre["name_b"])
        assert sim_pre["matched_count"] >= 1, f"Preset {pre['title']} failed to auto-match"

    # 1. Ertl IFG on Aspirin & Salicylic Acid
    asp_fg = analyze_functional_groups("CC(=O)Oc1ccccc1C(=O)O", name="Aspirin")
    names = {g["group_name"] for g in asp_fg["groups"]}
    assert "Carboxylic Acid" in names
    assert "Ester" in names

    # 2. Aspirin synthesis: Salicylic Acid + Acetyl Chloride -> Aspirin
    asp_rxn = simulate_reaction(None, "O=C(O)c1ccccc1O", "CC(=O)Cl", "Salicylic Acid", "Acetyl Chloride")
    assert asp_rxn["matched_count"] >= 1
    assert asp_rxn["matched_reactions"][0]["products"][0]["canonical_smiles"] == "CC(=O)Oc1ccccc1C(=O)O"

    # 3. Paracetamol chemoselective N-acylation via Acetic Anhydride
    para_rxn = simulate_reaction(None, "Nc1ccc(O)cc1", "CC(=O)OC(C)=O", reaction_id="anhydride_acylation")
    assert para_rxn["matched_reactions"][0]["products"][0]["canonical_smiles"] == "CC(=O)Nc1ccc(O)cc1"

    # 4. Diels-Alder: 100% Atom Economy
    da_rxn = simulate_reaction(None, "C=CC=C", "C=CC#N", "1,3-Butadiene", "Acrylonitrile")
    assert da_rxn["matched_reactions"][0]["atom_economy_pct"] == 100.0
    assert da_rxn["matched_reactions"][0]["products"][0]["canonical_smiles"] == "N#CC1CC=CCC1"

    # 5. CuAAC Click 1,4-triazole: 100% Atom Economy
    clk = simulate_reaction(None, "Cc1ccc(N=[N+]=[N-])cc1", "C#Cc1ccccc1", "Azide", "Alkyne")
    assert clk["matched_reactions"][0]["atom_economy_pct"] == 100.0
    assert clk["matched_reactions"][0]["products"][0]["canonical_smiles"] == "Cc1ccc(-n2cc(-c3ccccc3)nn2)cc1"

    # 6. Suzuki-Miyaura: 4-Bromotoluene + Phenylboronic Acid -> 4-Methylbiphenyl
    suz = simulate_reaction(None, "Cc1ccc(Br)cc1", "OB(O)c1ccccc1")
    assert suz["matched_reactions"][0]["products"][0]["canonical_smiles"] == "Cc1ccc(-c2ccccc2)cc1"

    # 7. All 14 quizzes render and grade cleanly
    quizzes = list_reaction_quizzes()
    assert len(quizzes) >= 14
    for q in _REACTION_QUIZZES:
        chk = check_reaction_quiz(None, q["id"], q["answer_smiles"])
        assert chk["correct"] is True, f"Quiz {q['id']} failed self-check"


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

    # Expanded presets, reagents, templates & quiz endpoints
    r_pre2 = client.get("/api/mollab/reactions/presets")
    assert r_pre2.status_code == 200
    pre_json = r_pre2.json()
    assert len(pre_json["presets"]) >= 20
    assert len(pre_json["reagents"]) >= 20
    assert len(pre_json["templates"]) >= 36
    assert pre_json["templates"][0].get("example_a")

    r_q = client.get("/api/mollab/reactions/quiz")
    assert r_q.status_code == 200
    assert len(r_q.json()["quizzes"]) >= 14
    r_qc = client.post("/api/mollab/reactions/quiz/check", json={"quiz_id": "rq_aspirin", "guess": "CC(=O)Oc1ccccc1C(=O)O"})
    assert r_qc.status_code == 200
    assert r_qc.json()["correct"] is True

    # Cache stats stays clean with Other Cached Payloads == 0
    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    cats = {c["category"]: c["count"] for c in r_cs.json()["categories"]}
    assert cats.get("other", 0) == 0
