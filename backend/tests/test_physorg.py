"""Tests for Milestone 2: 3D Physical Organic (GFN2-xTB Orbitals, Torsion PES, Chirality/Mirror Lab, UV-Vis Color)."""

import pytest

from app.apps.mollab import db as mollab_db
from app.apps.mollab.physorg import (
    compute_physorg_overview,
    compute_quantum_orbitals,
    compute_torsion_scan,
)
from app.apps.mollab.quantum import find_xtb_executable


def test_physorg_overview_chirality_meso_and_uvvis():
    # 1. (R)-Limonene -> Chiral, 1 center (R), Non-superimposable
    lim = compute_physorg_overview("CC1=CC[C@H](C(=C)C)CC1", name="(R)-Limonene")
    assert lim["stereochemistry"]["superimposable"] is False
    assert "Chiral" in lim["stereochemistry"]["classification"]
    assert len(lim["stereochemistry"]["chiral_centers"]) == 1
    assert lim["stereochemistry"]["chiral_centers"][0]["cip_label"] == "R"
    assert lim["stereochemistry"]["mirror_rmsd_a"] > 0.3

    # 2. Meso-Tartaric Acid -> 2 chiral centers (R, S) yet superimposable!
    meso = compute_physorg_overview("O=C(O)[C@@H](O)[C@@H](O)C(=O)O", name="Meso-Tartaric Acid")
    assert meso["stereochemistry"]["superimposable"] is True
    assert "Meso" in meso["stereochemistry"]["classification"]
    assert len(meso["stereochemistry"]["chiral_centers"]) == 2
    assert meso["stereochemistry"]["mirror_rmsd_a"] == 0.0

    # 3. Indigo -> Deep blue visible absorber (>= 560 nm)
    ind = compute_physorg_overview("O=C1C(=C2C(=O)Nc3ccccc32)Nc2ccccc12", name="Indigo")
    assert ind["uvvis"]["is_colored"] is True
    assert ind["uvvis"]["lambda_max_nm"] >= 560.0
    assert "Blue" in ind["uvvis"]["perceived_color_name"] or "Indigo" in ind["uvvis"]["perceived_color_name"]

    # 4. Beta-Carotene -> Orange polyene absorber (~440-480 nm)
    beta = compute_physorg_overview(
        "CC1=C(/C=C/C(C)=C/C=C/C(C)=C/C=C/C=C(C)/C=C/C=C(C)/C=C/C2=C(C)CCCC2(C)C)C(C)(C)CCC1",
        name="β-Carotene",
    )
    assert beta["uvvis"]["is_colored"] is True
    assert 435.0 <= beta["uvvis"]["lambda_max_nm"] <= 490.0

    # 5. Aspirin -> UV colorless (< 365 nm)
    asp = compute_physorg_overview("CC(=O)Oc1ccccc1C(=O)O", name="Aspirin")
    assert asp["uvvis"]["is_colored"] is False
    assert asp["uvvis"]["lambda_max_nm"] < 365.0

    # 6. 2,2'-Dichlorobiphenyl has biaryl rotatable bond
    biph = compute_physorg_overview("Clc1ccccc1-c1ccccc1Cl", name="2,2'-Dichlorobiphenyl")
    assert any(b["is_biaryl"] for b in biph["rotatable_bonds"])


def test_quantum_orbitals_molden_cubes_and_cache(mollab_client):
    if not find_xtb_executable():
        pytest.skip("xtb binary not present in test environment")

    _, mol_db, _, _ = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        res1 = compute_quantum_orbitals(conn, "C=CC=C", force=False)
        assert res1["cached"] is False
        assert res1["gap_ev"] > 1.0
        assert len(res1["orbitals"]) >= 3
        orb_map = {o["id"]: o for o in res1["orbitals"]}
        assert "HOMO" in orb_map and "LUMO" in orb_map

        # Verify valid Gaussian cube text with both positive and negative orbital phase lobes
        cube_txt = orb_map["HOMO"]["cube_data"]
        assert "Generated via xtb --molden" in cube_txt
        vals = [float(tok) for ln in cube_txt.splitlines()[16:] for tok in ln.split()]
        assert min(vals) < -0.02 and max(vals) > 0.02

        # Second call restores from SQLite cache
        res2 = compute_quantum_orbitals(conn, "C=CC=C", force=False)
        assert res2["cached"] is True
        assert res2["gap_ev"] == res1["gap_ev"]
    finally:
        conn.close()


def test_torsion_scan_butane_and_atropisomer(mollab_client):
    _, mol_db, _, _ = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        # Butane central C-C torsion barrier ~3-6 kcal/mol
        but_ov = compute_physorg_overview("CCCC", name="Butane")
        assert len(but_ov["rotatable_bonds"]) >= 1
        but_scan = compute_torsion_scan(conn, "CCCC", but_ov["rotatable_bonds"][0]["dihedral_atoms"], refine_xtb=False)
        assert len(but_scan["points"]) == 24
        assert 2.0 <= but_scan["barrier_kcal_mol"] <= 7.5

        # 2,2'-Dichlorobiphenyl steric atropisomer barrier >> butane
        bi_ov = compute_physorg_overview("Clc1ccccc1-c1ccccc1Cl", name="2,2'-Dichlorobiphenyl")
        biaryl = next(b for b in bi_ov["rotatable_bonds"] if b["is_biaryl"])
        bi_scan = compute_torsion_scan(conn, "Clc1ccccc1-c1ccccc1Cl", biaryl["dihedral_atoms"], refine_xtb=False)
        assert bi_scan["barrier_kcal_mol"] > 12.0
    finally:
        conn.close()


def test_physorg_api_routes_and_cache_stats(mollab_client):
    _, mol_db, client, _ = mollab_client

    r_pre = client.get("/api/mollab/physorg/presets")
    assert r_pre.status_code == 200
    assert len(r_pre.json()["presets"]) >= 8

    r_ov = client.post("/api/mollab/physorg/overview", json={"smiles": "O=C(O)[C@@H](O)[C@@H](O)C(=O)O", "name": "Meso-Tartaric Acid"})
    assert r_ov.status_code == 200
    ov = r_ov.json()
    assert ov["stereochemistry"]["superimposable"] is True

    # Torsion API endpoint
    bond = ov["rotatable_bonds"][0]
    r_tor = client.post(
        "/api/mollab/physorg/torsion",
        json={"smiles": ov["canonical_smiles"], "dihedral_atoms": bond["dihedral_atoms"], "refine_xtb": False},
    )
    assert r_tor.status_code == 200
    assert len(r_tor.json()["points"]) == 24

    # Seed an orbital cache entry and confirm cache/stats classifies physorg cleanly with other == 0
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        mollab_db.save_cache(conn, "physorg_orb:v1:xtb68:C=CC=C", {"orbitals": [{"id": "HOMO"}], "gap_ev": 6.1})
    finally:
        conn.close()

    r_cached = client.get("/api/mollab/physorg/orbitals/cached?smiles=C=CC=C")
    assert r_cached.status_code == 200
    assert r_cached.json()["cached"] is True

    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    cats = {c["category"]: c["count"] for c in r_cs.json()["categories"]}
    assert cats.get("physorg", 0) >= 2
    assert cats.get("other", 0) == 0
