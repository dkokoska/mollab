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
