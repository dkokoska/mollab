from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.apps.mollab import agent as mollab_agent


IMATINIB = "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1"
CAFFEINE = "Cn1cnc2c1c(=O)n(C)c(=O)n2C"


def test_pbpk_sc_im_depot_routes(mollab_client):
    _, _, client, _ = mollab_client

    r_sc = client.post(
        "/api/mollab/pbpk",
        json={"smiles": CAFFEINE, "name": "Caffeine", "dose_mg": 100, "route": "sc_depot", "sim_hours": 48},
    )
    assert r_sc.status_code == 200
    sc = r_sc.json()
    assert sc["route"] == "sc_depot"
    assert sc["nca"]["bioavailability_pct"] == 78.0
    assert sc["nca"]["cmax_ng_ml"] > 0

    r_im = client.post(
        "/api/mollab/pbpk",
        json={"smiles": CAFFEINE, "name": "Caffeine", "dose_mg": 100, "route": "im_depot", "sim_hours": 48},
    )
    assert r_im.status_code == 200
    im = r_im.json()
    assert im["route"] == "im_depot"
    assert im["nca"]["bioavailability_pct"] == 88.0
    # IM absorbs faster than SC
    assert im["nca"]["tmax_hr"] <= sc["nca"]["tmax_hr"]


def test_pharma_translation_and_populations_api_and_agent(mollab_client):
    _, _, client, _ = mollab_client

    r_tr = client.post(
        "/api/mollab/pbpk/pharma-translation",
        json={
            "smiles": IMATINIB,
            "name": "Imatinib",
            "ic50_nm": 100,
            "target_organ": "plasma",
            "regimen": "qd",
            "route": "oral",
            "rat_noael_mg_kg": 40,
        },
    )
    assert r_tr.status_code == 200
    tr = r_tr.json()
    assert len(tr["barriers"]) == 6
    assert 1.0 <= tr["predicted_dose_mg"] <= 2000.0
    assert len(tr["allometry"]) == 4
    assert tr["fih"]["mrsd_mg"] > 0
    assert len(tr["curve"]) >= 10

    r_pop = client.post(
        "/api/mollab/pbpk/pharma-populations",
        json={
            "smiles": IMATINIB,
            "name": "Imatinib",
            "dose_mg": 400,
            "route": "oral",
            "regimen": "single",
            "cohort_size": 80,
        },
    )
    assert r_pop.status_code == 200
    pop = r_pop.json()
    assert pop["cohort_size"] == 80
    assert len(pop["populations"]) == 7
    assert pop["populations"][0]["id"] == "healthy"
    assert pop["populations"][0]["auc_fold"] == 1.0
    assert len(pop["cohort_curve"]) >= 40
    assert 0.0 <= pop["pct_in_window"] <= 100.0

    declared = {d["name"] for d in mollab_agent.AGENT_TOOL_DECLARATIONS}
    assert "simulate_pharma_clinical_pk" in declared

    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    by_cat = {c["category"]: c["count"] for c in (r_stats.json().get("categories") or [])}
    assert by_cat.get("other", 0) == 0
