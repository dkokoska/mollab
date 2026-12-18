"""Tests for Full-Stack Pharma Expansion: CNS/Oncology domain lenses, 9 new PDB receptors, clinical mutations, selectivity panels & harvest presets."""

from app.apps.mollab.agro import VALID_DOMAIN_PROFILES, normalize_domain_profile, score_for_domain_profile
from app.apps.mollab.chem import compute_full_rdkit_profile
from app.apps.mollab.docking_targets import get_docking_targets
from app.apps.mollab.public_harvest import list_public_harvest_presets


def test_pharma_domain_lenses_scoring():
    assert "pharma_cns" in VALID_DOMAIN_PROFILES
    assert "pharma_oncology" in VALID_DOMAIN_PROFILES
    assert normalize_domain_profile("pharma_cns") == "pharma_cns"
    assert normalize_domain_profile("pharma_oncology") == "pharma_oncology"

    # Donepezil vs high-TPSA polar Vancomycin/Sucrose-like polar molecule under pharma_cns
    don = compute_full_rdkit_profile("COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2", name="Donepezil")
    don.pop("mol", None)
    polar = compute_full_rdkit_profile("O=C(O)C(N)CC(=O)NC(CC(=O)O)C(=O)O", name="Aspartyl-Aspartate")
    polar.pop("mol", None)

    don_cns = score_for_domain_profile(don, {"BBB_Martins": 0.92, "Pgp_Broccatelli": 0.12, "hERG": 0.25, "DILI": 0.18}, "pharma_cns")
    pol_cns = score_for_domain_profile(polar, {"BBB_Martins": 0.08, "Pgp_Broccatelli": 0.70, "hERG": 0.15, "DILI": 0.20}, "pharma_cns")
    assert don_cns > pol_cns
    assert don_cns > 65.0

    # Imatinib (MW 493.6) evaluated cleanly under pharma_oncology bRo5 lens
    ima = compute_full_rdkit_profile("Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1", name="Imatinib")
    ima.pop("mol", None)
    ima_onc = score_for_domain_profile(ima, {"hERG": 0.25, "DILI": 0.30, "Bioavailability_Ma": 0.85, "AMES": 0.15}, "pharma_oncology")
    assert ima_onc > 65.0


def test_pharma_docking_targets_harvest_and_profile_api(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Docking targets include all 17 Pharma receptors with clinical resistance metadata
    targets = get_docking_targets()
    assert len(targets) >= 28
    by_pdb = {t["pdb_id"]: t for t in targets}
    for new_pid in ("1IEP", "4LXZ", "4UND", "4EY7", "2V5Z", "1HWK", "1X70", "2W9H", "1HSG"):
        assert new_pid in by_pdb
        assert by_pdb[new_pid]["domain"] == "pharma"
        assert by_pdb[new_pid].get("therapeutic_area")

    assert any(s["mutation"] == "Thr315Ile" for s in by_pdb["1IEP"]["resistance_sites"])
    assert any(s["mutation"] == "Thr766Met" for s in by_pdb["1M17"]["resistance_sites"])
    assert any(s["mutation"] == "Val523Ile" for s in by_pdb["3LN1"]["resistance_sites"])
    assert any(s["mutation"] == "Phe98Tyr" for s in by_pdb["2W9H"]["resistance_sites"])
    assert any(s["mutation"] == "Val82Ala" for s in by_pdb["1HSG"]["resistance_sites"])

    r_tgts = client.get("/api/mollab/docking/targets")
    assert r_tgts.status_code == 200
    assert len(r_tgts.json()) >= 28

    # 2. Public Harvest includes 3 new Pharma presets (>= 13 total)
    presets = list_public_harvest_presets()
    assert len(presets) >= 13
    pre_ids = {p["id"] for p in presets}
    assert {"antibiotics_antivirals", "cardiometabolic_drugs", "gpcr_neuro_drugs"}.issubset(pre_ids)

    r_pre = client.get("/api/mollab/harvest/presets")
    assert r_pre.status_code == 200
    assert len(r_pre.json()["presets"]) >= 13

    # 3. Discovery profiles, Profile & Compare endpoints accept pharma_cns & pharma_oncology cleanly
    r_prof_meta = client.get("/api/mollab/discovery/profiles")
    assert r_prof_meta.status_code == 200
    profile_ids = [p["id"] for p in r_prof_meta.json()["profiles"]]
    assert "pharma_cns" in profile_ids
    assert "pharma_oncology" in profile_ids

    r_cns = client.post(
        "/api/mollab/profile",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "name": "Caffeine", "domain_profile": "pharma_cns", "include_admet": False},
    )
    assert r_cns.status_code == 200
    assert r_cns.json()["descriptors"]["cns_mpo"] >= 4.0

    r_cmp_cns = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [{"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"}],
            "include_admet": False,
            "include_pbpk": False,
        },
    )
    assert r_cmp_cns.status_code == 200
    assert r_cmp_cns.json()["rows"][0]["cns_mpo"] >= 4.0

    r_onc = client.post(
        "/api/mollab/profile",
        json={
            "smiles": "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
            "name": "Imatinib",
            "domain_profile": "pharma_oncology",
            "include_admet": False,
        },
    )
    assert r_onc.status_code == 200
    assert r_onc.json()["descriptors"]["mw"] >= 450.0
