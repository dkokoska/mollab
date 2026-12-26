"""Tests for Wide-Net Hit Discovery Overhaul (Option B)."""

from pathlib import Path
import sqlite3
import tempfile

import numpy as np
import pytest
from rdkit import Chem

from app.apps.mollab import custom_datasets as cd
from app.apps.mollab import db as mollab_db
from app.apps.mollab import discovery as disc
from app.apps.mollab.qsar import train_local_qsar


def _make_db(tmp_path: Path) -> sqlite3.Connection:
    db_file = tmp_path / "mollab_test.db"
    mollab_db.init_mollab_db(db_file)
    return mollab_db.get_mollab_connection(db_file)


def test_pharma_starter_library_valid_smiles():
    assert len(disc.PHARMA_STARTER_LIBRARY) == 30
    for item in disc.PHARMA_STARTER_LIBRARY:
        mol = Chem.MolFromSmiles(item["smiles"])
        assert mol is not None, f"Invalid Pharma starter SMILES: {item['name']} -> {item['smiles']}"


def test_pharma_screen_cns_and_ema_era_gates(tmp_path, monkeypatch):
    conn = _make_db(tmp_path)
    monkeypatch.setattr(disc, "predict_admet_batch", lambda *a, **kw: {})

    res_all = disc.run_wide_net_screen(
        conn,
        run_name="Pharma Unfiltered",
        domain_profile="pharma",
        include_starter_library=True,
        run_admet=False,
        top_n=30,
    )
    assert res_all["summary"]["raw_input_count"] == 30
    assert any(h.get("cns_mpo") is not None for h in res_all["hits"])
    assert any(h.get("ema_era_pec_ug_l") is not None for h in res_all["hits"])
    assert any("Pharma Starter" in h["source"] for h in res_all["hits"])

    res_gated = disc.run_wide_net_screen(
        conn,
        run_name="Pharma CNS + ERA Gate",
        domain_profile="pharma",
        include_starter_library=True,
        require_cns_mpo_4=True,
        prune_ema_era_risk=True,
        run_admet=False,
        top_n=30,
    )
    assert res_gated["summary"]["pharma_pruned_count"] > 0
    for h in res_gated["hits"]:
        if h["cns_mpo"] is not None:
            assert h["cns_mpo"] >= 4.0
        assert not h.get("ema_era_pbt_triggered")
    conn.close()


def test_agro_screen_in_planta_scoring_and_smarts_filter(tmp_path, monkeypatch):
    conn = _make_db(tmp_path)
    monkeypatch.setattr(disc, "predict_admet_batch", lambda *a, **kw: {})

    res = disc.run_wide_net_screen(
        conn,
        run_name="Agro In Planta Check",
        domain_profile="agro_herbicide",
        include_starter_library=True,
        prune_in_planta_bottlenecks=True,
        run_admet=False,
        top_n=25,
    )
    scored = [h for h in res["hits"] if h.get("in_planta_score") is not None]
    assert len(scored) > 0
    for h in scored:
        assert h["in_planta_score"] > 0
        assert h.get("in_planta_bottleneck")
        assert h["in_planta_verdict"] != "translation_bottleneck"

    res_smarts = disc.run_wide_net_screen(
        conn,
        run_name="SMARTS Sulfonylurea",
        domain_profile="agro_herbicide",
        include_starter_library=True,
        required_smarts="NC(=O)NS(=O)(=O)",
        run_admet=False,
        top_n=20,
    )
    assert res_smarts["summary"]["smarts_filtered_count"] > 0
    assert res_smarts["summary"]["returned_count"] >= 1
    for h in res_smarts["hits"]:
        mol = Chem.MolFromSmiles(h["canonical_smiles"])
        assert mol.HasSubstructMatch(Chem.MolFromSmarts("NC(=O)NS(=O)(=O)"))

    with pytest.raises(ValueError, match="Invalid required SMARTS"):
        disc.run_wide_net_screen(
            conn,
            domain_profile="agro_herbicide",
            include_starter_library=True,
            required_smarts="[[[BAD",
            run_admet=False,
        )
    conn.close()


def test_active_learning_ranking_mode_with_qsar(tmp_path, monkeypatch):
    conn = _make_db(tmp_path)
    monkeypatch.setattr(disc, "predict_admet_batch", lambda *a, **kw: {})

    labeled_lines = "\n".join(
        [
            "CC(C)Cc1ccc(C(C)C(=O)O)cc1, 6.2, Ibuprofen",
            "COc1ccc2cc(C(C)C(=O)O)ccc2c1, 6.8, Naproxen",
            "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1, 7.5, Celecoxib",
            "Cn1c(=O)c2c(ncn2C)n(C)c1=O, 4.4, Caffeine",
            "NC(=O)N1c2ccccc2C=Cc2ccccc21, 5.1, Carbamazepine",
            "Cc1ncc([N+](=O)[O-])n1CCO, 4.2, Metronidazole",
            "O=C(O)COc1ccc(Cl)cc1Cl, 5.5, 24D",
            "COc1c(Cl)ccc(Cl)c1C(=O)O, 5.2, Dicamba",
            "CC(=O)Oc1ccccc1C(=O)O, 5.8, Aspirin",
            "O=C(O)c1ccccc1O, 4.9, Salicylate",
        ]
    )
    model = train_local_qsar(
        conn,
        name="Test Potency AL",
        target_name="pIC50",
        domain_profile="pharma",
        labeled_text=labeled_lines,
        target_units="log M",
    )
    res = disc.run_wide_net_screen(
        conn,
        run_name="AL Explore Screen",
        domain_profile="pharma",
        include_starter_library=True,
        working_set_candidates=[{"name": "Aspirin WS", "smiles": "CC(=O)Oc1ccccc1C(=O)O"}],
        qsar_model_id=model["id"],
        ranking_mode="active_learning",
        al_strategy="explore",
        run_admet=False,
        top_n=15,
    )
    assert res["summary"]["ranking_mode"] == "active_learning"
    assert res["summary"]["al_strategy"] == "explore"
    assert res["summary"]["qsar_target_name"] == "pIC50"
    assert all(h.get("al_selection_tag") in {"Exploit", "Balanced", "Explore"} for h in res["hits"])
    assert all(h.get("al_acquisition_score") is not None for h in res["hits"])
    conn.close()


def test_custom_dataset_physchem_and_smarts_prefilter(tmp_path, monkeypatch):
    conn = _make_db(tmp_path)
    monkeypatch.setattr(cd, "_custom_datasets_root", lambda: tmp_path / "custom_datasets")

    csv_text = "\n".join(
        [
            "name,smiles,target",
            "Aspirin,CC(=O)Oc1ccccc1C(=O)O,1.2",
            "Caffeine,Cn1c(=O)c2c(ncn2C)n(C)c1=O,4.0",
            "Sulfanilamide,Nc1ccc(S(N)(=O)=O)cc1,5.1",
            "Celecoxib,Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1,7.5",
            "Atorvastatin,CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CCC(O)CC(O)CC(=O)O,8.1",
            "Metformin,CN(C)C(=N)NC(=N)N,3.2",
        ]
    )
    rec = cd.import_custom_dataset(
        conn,
        name="Mini PreFilter DS",
        raw_text=csv_text,
        smiles_col="smiles",
        name_col="name",
        target_col="target",
        include_descriptors=False,
    )
    cands, warns = cd.retrieve_custom_dataset_candidates(
        conn,
        [rec["id"]],
        mw_min=150,
        mw_max=450,
        clogp_max=4.0,
        required_smarts="S(=O)(=O)N",
        limit_per_dataset=20,
    )
    assert not warns
    names = {c["name"] for c in cands}
    assert "Sulfanilamide" in names
    assert "Celecoxib" in names
    assert "Atorvastatin" not in names
    assert "Caffeine" not in names
    # Verify cache file was persisted
    ds_dir = Path(rec["storage_dir"])
    phy = np.load(ds_dir / "physchem_mw_clogp_tpsa.npy")
    assert phy.shape == (6, 3)
    conn.close()
