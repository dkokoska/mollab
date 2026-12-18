"""Tests for Milestone 2: Bench & Equilibria Lab (Titration, Calibration LOD/LOQ, Kinetics/IC50, Recipes)."""

from app.apps.mollab import agent as mollab_agent
from app.apps.mollab.bench import (
    BENCH_PRESETS,
    compute_bench_recipe,
    compute_ph_titration,
    fit_assay_kinetics,
    fit_calibration_curve,
)


def test_bench_engines_titration_calibration_kinetics_and_recipes():
    # 1. Zwitterionic Ciprofloxacin titration at pH 7.4 (pKa overrides 6.1 & 8.7 -> ~90.9% Zwitterion, pI 7.4)
    cipro = compute_ph_titration(
        "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",
        name="Ciprofloxacin",
        target_ph=7.4,
        override_pka=[6.1, 8.7],
    )
    assert len(cipro["sites"]) == 2
    assert cipro["isoelectric_pi"] == 7.4
    assert cipro["target_summary"]["dominant_label"] == "Zwitterion (0)"
    assert cipro["target_summary"]["dominant_pct"] > 85.0
    assert all("<svg" in sp["svg"] for sp in cipro["species"])

    # 2. Calibration curve with 3 blanks + standards -> LOD < LOQ and accurate unknown recovery
    cal = fit_calibration_curve(
        BENCH_PRESETS["calibration"][0]["csv_text"],
        weighting="none",
        conc_unit="µM",
        signal_unit="mAU·s",
        unknown_signals=[38.4, 215.0],
    )
    assert cal["r_squared"] > 0.999
    assert 0 < cal["lod"] < cal["loq"]
    assert len(cal["unknowns"]) == 2
    assert cal["unknowns"][0]["calc_conc"] > 10.0

    # 3. Weighted 1/x2 calibration
    cal_w = fit_calibration_curve(
        BENCH_PRESETS["calibration"][1]["csv_text"],
        weighting="1/x2",
        conc_unit="ng/mL",
        signal_unit="Area Ratio",
    )
    assert cal_w["weighting"] == "1/x2"
    assert cal_w["r_squared"] > 0.95

    # 4. 4PL IC50 nonlinear fit recovering ~12.7 nM Chlorsulfuron potency
    ic50_fit = fit_assay_kinetics(
        "ic50_4pl",
        BENCH_PRESETS["kinetics"][0]["csv_text"],
        x_unit="nM",
        y_unit="% Activity",
    )
    assert ic50_fit["r_squared"] > 0.995
    assert 10.0 < ic50_fit["params"]["ic50_nm"] < 16.0
    assert 7.7 < ic50_fit["params"]["pic50"] < 8.1

    # 5. Michaelis-Menten & Arrhenius fits
    mm_fit = fit_assay_kinetics("michaelis_menten", BENCH_PRESETS["kinetics"][1]["csv_text"], "µM", "pmol/min/mg")
    assert mm_fit["r_squared"] > 0.995
    assert 4.0 < mm_fit["params"]["km"] < 5.5

    arr_fit = fit_assay_kinetics("arrhenius", BENCH_PRESETS["kinetics"][2]["csv_text"], "°C", "min⁻¹")
    assert arr_fit["r_squared"] > 0.995
    assert 75.0 < arr_fit["params"]["ea_kj_mol"] < 82.0

    # 6. Stock mass (Caffeine 10 mM in 1 mL = ~1.942 mg) & Phosphate buffer pH 7.4
    stock = compute_bench_recipe(
        mode="stock",
        smiles="CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
        name="Caffeine",
        target_conc=10.0,
        conc_unit="mM",
        target_volume=1.0,
        volume_unit="mL",
        purity_pct=100.0,
        salt_factor=1.0,
    )
    assert 1.93 < stock["mass_mg"] < 1.96
    assert len(stock["serial_dilutions"]) == 8

    buf = compute_bench_recipe(
        mode="buffer",
        buffer_id="phosphate",
        buffer_ph=7.4,
        buffer_molarity_mm=50.0,
        buffer_volume_ml=500.0,
    )
    assert buf["in_optimal_range"] is True
    assert 1.10 < buf["acid_grams"] < 1.25
    assert 2.10 < buf["base_grams"] < 2.25


def test_bench_api_routes_registry_and_agent(mollab_client):
    _, _, client, _ = mollab_client

    r_pre = client.get("/api/mollab/bench/presets")
    assert r_pre.status_code == 200
    pre = r_pre.json()
    assert len(pre["titration"]) >= 6
    assert len(pre["calibration"]) >= 3
    assert len(pre["kinetics"]) >= 3
    assert len(pre["buffers"]) >= 8

    r_tit = client.post(
        "/api/mollab/bench/titration",
        json={"smiles": "O=C(O)c1ccccc1O", "name": "Salicylic Acid", "target_ph": 7.4},
    )
    assert r_tit.status_code == 200
    assert r_tit.json()["target_summary"]["net_charge"] < -0.9

    r_cal = client.post(
        "/api/mollab/bench/calibration",
        json={
            "csv_text": pre["calibration"][0]["csv_text"],
            "weighting": "none",
            "unknown_signals": [38.4],
        },
    )
    assert r_cal.status_code == 200
    assert r_cal.json()["lod"] > 0

    r_kin = client.post(
        "/api/mollab/bench/kinetics",
        json={"model_type": "ic50_4pl", "csv_text": pre["kinetics"][0]["csv_text"], "x_unit": "nM"},
    )
    assert r_kin.status_code == 200
    ic50_nm = r_kin.json()["params"]["ic50_nm"]

    r_rec = client.post(
        "/api/mollab/bench/recipe",
        json={"mode": "buffer", "buffer_id": "hepes", "buffer_ph": 7.4, "buffer_molarity_mm": 50, "buffer_volume_ml": 250},
    )
    assert r_rec.status_code == 200
    assert r_rec.json()["in_optimal_range"] is True

    # Write-back IC50 & pKa to Project Library
    r_att = client.post(
        "/api/mollab/compounds/attach-experimental",
        json={
            "smiles": "COc1nc(C)nc(NC(=O)NS(=O)(=O)c2ccccc2Cl)n1",
            "name": "Chlorsulfuron",
            "experimental": {"ic50_nm": round(ic50_nm, 2), "pka_measured": 3.6},
            "tags": ["bench-ic50"],
        },
    )
    assert r_att.status_code == 200
    exp = r_att.json()["experimental"]
    assert exp["ic50_nm"] == round(ic50_nm, 2)
    assert exp["pka_measured"] == 3.6

    # Engine card & Agent tool registration
    r_eng = client.get("/api/mollab/gpu-engines/status")
    assert r_eng.status_code == 200
    eng_ids = {e["id"] for e in r_eng.json()["engines"]}
    assert "bench_equilibria" in eng_ids

    declared = {d["name"] for d in mollab_agent.AGENT_TOOL_DECLARATIONS}
    assert "analyze_ph_speciation_and_bench" in declared
    assert len(declared) >= 30

    out_agent, sum_agent = mollab_agent._execute_agent_tool(
        None,
        "analyze_ph_speciation_and_bench",
        {"smiles": "O=C(O)c1ccccc1O", "target_ph": 7.4, "stock_conc_mm": 10.0, "stock_vol_ml": 1.0},
        {},
    )
    assert out_agent["target_summary"]["dominant_label"] == "Anion (-1)"
    assert "Bench/Equilibria" in sum_agent

    # No uncategorized cache keys
    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    other_cnt = next((c["count"] for c in r_stats.json()["categories"] if c["category"] == "other"), 0)
    assert other_cnt == 0
