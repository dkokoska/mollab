from pathlib import Path
import sys

import pandas as pd
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import main
from app.apps.mollab import admet, db as mollab_db
from app.core import database

FAKE_CAFFEINE_ADMET = {
    "HIA_Hou": 0.99,
    "HIA_Hou_drugbank_approved_percentile": 92.0,
    "Bioavailability_Ma": 0.95,
    "Bioavailability_Ma_drugbank_approved_percentile": 88.0,
    "Caco2_Wang": -4.40,
    "PAMPA_NCATS": 0.94,
    "Pgp_Broccatelli": 0.02,
    "Solubility_AqSolDB": -0.91,
    "BBB_Martins": 0.98,
    "BBB_Martins_drugbank_approved_percentile": 95.0,
    "PPBR_AZ": 22.0,
    "VDss_Lombardo": 0.65,
    "Lipophilicity_AstraZeneca": -0.18,
    "CYP1A2_Veith": 0.05,
    "CYP2C9_Veith": 0.03,
    "CYP2C19_Veith": 0.02,
    "CYP2D6_Veith": 0.01,
    "CYP3A4_Veith": 0.004,
    "Clearance_Hepatocyte_AZ": 18.5,
    "Clearance_Microsome_AZ": 12.0,
    "Half_Life_Obach": 5.2,
    "hERG": 0.05,
    "hERG_drugbank_approved_percentile": 10.0,
    "AMES": 0.11,
    "DILI": 0.85,
    "ClinTox": 0.06,
    "Lipinski": 4.0,
    "PAINS_alert": 0.0,
    "BRENK_alert": 0.0,
}


@pytest.fixture
def mollab_client(tmp_path, monkeypatch):
    core_db = tmp_path / "test_core.db"
    mol_db = tmp_path / "test_mollab.db"
    mol_data = tmp_path / "mollab_data"

    monkeypatch.setattr(database, "DB_PATH", core_db)
    monkeypatch.setattr(mollab_db, "MOLLAB_DB_PATH", mol_db)
    monkeypatch.setattr(mollab_db, "MOLLAB_DATA_DIR", mol_data)
    mollab_db._MOLLAB_INITIALIZED_PATHS.clear()

    database.init_db(core_db)
    mollab_db.init_mollab_db(mol_db)

    class FakeAdmetModel:
        def __init__(self):
            self.calls = 0

        def predict(self, smiles):
            self.calls += 1
            if isinstance(smiles, list):
                return pd.DataFrame([dict(FAKE_CAFFEINE_ADMET) for _ in smiles])
            return dict(FAKE_CAFFEINE_ADMET)

    fake_model = FakeAdmetModel()
    monkeypatch.setattr(admet, "_ADMET_MODEL", fake_model)
    monkeypatch.setattr(admet, "_ADMET_DEVICE_STR", "cuda (RTX 5090 mock)")

    with TestClient(main.app) as client:
        yield core_db, mol_db, client, fake_model
