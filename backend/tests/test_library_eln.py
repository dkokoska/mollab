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


def test_mollab_status_projects_compounds_and_csv(mollab_client):
    _, mol_db, client, _ = mollab_client

    r_st = client.get("/api/mollab/status")
    assert r_st.status_code == 200
    st = r_st.json()
    assert st["rdkit_available"] is True
    assert st["scipy_available"] is True
    assert str(mol_db) in st["db_path"]

    # Default project seeded; cannot delete last remaining project
    r_projs = client.get("/api/mollab/projects")
    assert r_projs.status_code == 200
    projs = r_projs.json()
    assert len(projs) == 1
    default_id = projs[0]["id"]
    assert client.delete(f"/api/mollab/projects/{default_id}").status_code == 400

    # Create project
    r_p2 = client.post(
        "/api/mollab/projects",
        json={"name": "KRAS Series", "target_name": "KRAS G12D"},
    )
    assert r_p2.status_code == 200
    p2_id = r_p2.json()["id"]

    # Save Ibuprofen & update notes
    r_save = client.post(
        "/api/mollab/compounds",
        json={
            "project_id": p2_id,
            "name": "Ibuprofen",
            "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
            "notes": "Parent carboxylic acid",
        },
    )
    assert r_save.status_code == 200, r_save.text
    cmpd = r_save.json()
    assert cmpd["formula"] == "C13H18O2"
    assert "<svg" in cmpd["svg"]
    assert cmpd["pbpk_summary"]["bioavailability_pct"] > 0

    r_patch = client.patch(
        f"/api/mollab/compounds/{cmpd['id']}",
        json={"notes": "Updated SAR note"},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["notes"] == "Updated SAR note"

    r_csv = client.get(f"/api/mollab/compounds/export.csv?project_id={p2_id}")
    assert r_csv.status_code == 200
    assert "Ibuprofen" in r_csv.text
    assert "C13H18O2" in r_csv.text

    assert client.delete(f"/api/mollab/compounds/{cmpd['id']}").status_code == 200
    assert client.delete(f"/api/mollab/projects/{p2_id}").status_code == 200

    # Cache stats classify new prefixes (qm:, moa_smi:, txgemma_cons:) & expose disk_caches
    conn_c = mollab_db.get_mollab_connection(mol_db)
    try:
        mollab_db.save_cache(conn_c, "qm:v1:xtb68:water:C", {"gap_ev": 4.2, "atoms": [1]})
        mollab_db.save_cache(conn_c, "moa_smi:123", {"ok": True})
        mollab_db.save_cache(conn_c, "txgemma_cons:v2:latest:C", {"ok": True})
    finally:
        conn_c.close()

    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200, r_cs.text
    cs = r_cs.json()
    by_cat = {c["category"]: c["count"] for c in cs["categories"]}
    assert by_cat.get("quantum", 0) >= 1
    assert by_cat.get("moa", 0) >= 1
    assert by_cat.get("gpu", 0) >= 1
    assert by_cat.get("other", 0) == 0
    assert "mollab_notebook_entries" in cs["table_counts"]
    assert "mollab_agent_threads" in cs["table_counts"]
    assert len(cs["disk_caches"]) == 4
    assert "molscribe_cache" in {d["id"] for d in cs["disk_caches"]}


def test_mollab_portable_pack_and_dossier_html(mollab_client):
    from app.apps.mollab.dossier_pack import build_portable_pack_data

    _, lab_db, client, _ = mollab_client
    conn = mollab_db.get_mollab_connection(lab_db)
    try:
        pack = build_portable_pack_data(conn, demo_only=True, max_compounds=7)
    finally:
        conn.close()

    assert pack["meta"]["demo_only"] is True
    assert pack["meta"]["compound_count"] >= 5
    canons = list(pack["profiles"].keys())
    assert len(canons) >= 5
    first = canons[0]
    assert pack["tanimoto_matrix"][first][first] == 1.0
    assert first in pack["conformers"]
    assert len(pack["conformers"][first]["conformers"]) >= 1
    assert len(pack["seed"]["projects"]) == 2
    assert len(pack["seed"]["compounds"]) >= 5

    res = client.get("/api/mollab/export/dossier-pack?demo_only=true")
    assert res.status_code == 200, res.text
    html_out = res.text
    assert "Series Comparison" in html_out
    assert "Physicochemical Property Space" in html_out
    assert "Research Disclaimer" in html_out
    assert "2,4-D" in html_out
    assert "Mesotrione" in html_out


def test_custom_datasets_import_search_and_featurizers(mollab_client, tmp_path):
    from pathlib import Path
    from rdkit import Chem
    from rdkit.Chem import Descriptors, rdMolDescriptors

    _, _, client, _ = mollab_client

    samples = [
        ("2_4_D", "O=C(O)COc1ccc(Cl)cc1Cl", 6.4),
        ("Dicamba", "COc1c(Cl)ccc(Cl)c1C(=O)O", 6.1),
        ("Triclopyr", "O=C(O)COc1nc(Cl)c(Cl)cc1Cl", 6.3),
        ("Mesotrione", "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", 8.1),
        ("Sulcotrione", "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1", 7.8),
        ("Atrazine", "CCNc1nc(Cl)nc(NC(C)C)n1", 5.9),
        ("Simazine", "CCNc1nc(Cl)nc(NCC)n1", 5.7),
        ("Diuron", "CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1", 6.0),
        ("Linuron", "CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1", 6.2),
        ("Boscalid", "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl", 7.5),
        ("Tebuconazole", "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1", 7.1),
        ("Cyprodinil", "Cc1cc(C)nc(Nc2ccccc2)n1", 6.8),
        ("Caffeine", "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", 4.4),
        ("Aspirin", "CC(=O)Oc1ccccc1C(=O)O", 4.7),
        ("Ibuprofen", "CC(C)Cc1ccc(C(C)C(=O)O)cc1", 4.9),
        ("Acetaminophen", "CC(=O)Nc1ccc(O)cc1", 4.3),
    ]
    desc_headers = [f"op_{i}" for i in range(1, 13)]
    lines = [",".join(["smiles", "name", "pchembl"] + desc_headers)]
    for nm, smi, pch in samples:
        mol = Chem.MolFromSmiles(smi)
        mw = Descriptors.MolWt(mol)
        lp = Descriptors.MolLogP(mol)
        tpsa = rdMolDescriptors.CalcTPSA(mol)
        vals = [
            round(mw / (100.0 + k), 4) if k % 3 == 0 else round(lp + 0.1 * k, 4) if k % 3 == 1 else round(tpsa / (10.0 + k), 4)
            for k in range(12)
        ]
        lines.append(",".join([smi, nm, str(pch)] + [str(v) for v in vals]))
    csv_text = "\n".join(lines)

    # 1. Preview
    r_prev = client.post(
        "/api/mollab/custom-datasets/preview",
        data={"raw_text": csv_text, "filename": "synthetic_sar.csv"},
    )
    assert r_prev.status_code == 200, r_prev.text
    prev = r_prev.json()
    assert prev["suggested_smiles_col"] == "smiles"
    assert prev["suggested_target_col"] == "pchembl"
    assert prev["numeric_descriptor_count"] == 12
    assert prev["suggested_kind"] == "descriptor_space"

    # 2. Import
    r_imp = client.post(
        "/api/mollab/custom-datasets/import",
        data={
            "name": "Synthetic Agro Descriptor SAR",
            "slug": "synth_agro_desc",
            "kind": "labeled_endpoint",
            "doi": "10.9999/synth.2026",
            "license_str": "CC-BY-4.0",
            "smiles_col": "smiles",
            "name_col": "name",
            "target_col": "pchembl",
            "include_descriptors": "true",
            "raw_text": csv_text,
            "filename": "synthetic_sar.csv",
        },
    )
    assert r_imp.status_code == 200, r_imp.text
    ds = r_imp.json()
    ds_id = ds["id"]
    assert ds["row_count"] == 16
    assert ds["descriptor_count"] == 12
    assert ds["has_descriptor_space"] is True
    assert ds["has_student_projector"] is True

    ds_dir = Path(ds["storage_dir"])
    assert (ds_dir / "compounds.tsv.gz").is_file()
    assert (ds_dir / "morgan_fps.npy").is_file()
    assert (ds_dir / "descriptors_pca.npz").is_file()
    assert (ds_dir / "student_proj.joblib").is_file()

    # 3. Search across modes
    for mode in ("hybrid", "tanimoto", "descriptor_space"):
        r_srch = client.post(
            f"/api/mollab/custom-datasets/{ds_id}/search",
            json={"query_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1", "mode": mode, "top_k": 5},
        )
        assert r_srch.status_code == 200, r_srch.text
        srch = r_srch.json()
        assert srch["searched_rows"] == 16
        assert len(srch["hits"]) == 5
        assert srch["hits"][0]["name"] in ("Mesotrione", "Sulcotrione")

    # 4. Featurizers registry should expose distilled:synth_agro_desc
    r_feat = client.get("/api/mollab/featurizers")
    assert r_feat.status_code == 200, r_feat.text
    f_keys = {f["key"] for f in r_feat.json()["featurizers"]}
    assert "morgan_physchem" in f_keys
    assert "rdkit_2d_rich" in f_keys
    assert "distilled:synth_agro_desc" in f_keys
    assert "latent_only:synth_agro_desc" in f_keys

    # 5. Benchmark built-in + custom dataset with Murcko Scaffold & Random splits
    r_bench_builtin = client.post(
        "/api/mollab/featurizers/benchmark",
        json={
            "source_kind": "builtin",
            "builtin_key": "agro_solubility_demo",
            "featurizer_keys": ["morgan_physchem", "rdkit_2d_rich", "distilled:synth_agro_desc"],
            "split_mode": "scaffold",
            "n_splits": 4,
        },
    )
    assert r_bench_builtin.status_code == 200, r_bench_builtin.text
    b_res = r_bench_builtin.json()
    assert b_res["task_type"] == "regression"
    assert b_res["split_mode"] == "scaffold"
    assert len(b_res["results"]) == 3
    assert any(r["featurizer_key"] == "morgan_physchem" and r["recommendation"] == "Baseline" for r in b_res["results"])

    r_bench_ds = client.post(
        "/api/mollab/featurizers/benchmark",
        json={
            "source_kind": "custom_dataset",
            "custom_dataset_id": ds_id,
            "featurizer_keys": ["morgan_physchem", "morgan_maccs_physchem"],
            "split_mode": "random",
            "n_splits": 3,
        },
    )
    assert r_bench_ds.status_code == 200, r_bench_ds.text
    assert len(r_bench_ds.json()["results"]) == 2

    # 6. Train QSAR with custom dataset & distilled featurizer + run Wide-Net Screen sourcing custom dataset
    r_qsar = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Distilled Agro QSAR",
            "target_name": "Agro SAR",
            "domain_profile": "agro_herbicide",
            "custom_dataset_id": ds_id,
            "featurizer_key": "distilled:synth_agro_desc",
        },
    )
    assert r_qsar.status_code == 200, r_qsar.text
    q_mdl = r_qsar.json()
    assert q_mdl["featurizer_key"] == "distilled:synth_agro_desc"
    assert q_mdl["n_train"] == 16

    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Custom Pool Screen",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "custom_dataset_ids": str(ds_id),
            "custom_dataset_limit": "20",
            "reference_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "use_3d_usrcat": "false",
            "qsar_model_id": str(q_mdl["id"]),
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    assert len(scr["hits"]) > 0
    assert any("10.9999/synth.2026" in h["source"] for h in scr["hits"])
    assert scr["hits"][0]["predicted_pchembl"] is not None

    # Cache stats includes mollab_custom_datasets
    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200
    assert r_stats.json()["table_counts"]["mollab_custom_datasets"] == 1

    # 7. Delete custom dataset cleans up DB & folder
    r_del = client.delete(f"/api/mollab/custom-datasets/{ds_id}")
    assert r_del.status_code == 200 and r_del.json()["deleted"] is True
    assert not ds_dir.exists()


def test_mocked_zenodo_smpi_nog_tgz_sync(mollab_client, monkeypatch):
    import io
    import tarfile
    from app.apps.mollab import custom_datasets

    _, _, client, _ = mollab_client

    # Build a synthetic .tgz matching smpi1008nog33715mols1.txt structure (tab-delimited, col0 SMILES + descriptors)
    smiles_rows = [
        "O=C(O)COc1ccc(Cl)cc1Cl",
        "COc1c(Cl)ccc(Cl)c1C(=O)O",
        "O=C(O)COc1nc(Cl)c(Cl)cc1Cl",
        "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
        "CCNc1nc(Cl)nc(NC(C)C)n1",
        "CCNc1nc(Cl)nc(NCC)n1",
        "CN(C)C(=O)Nc1ccc(Cl)c(Cl)c1",
        "CON(C)C(=O)Nc1ccc(Cl)c(Cl)c1",
        "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl",
        "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1",
        "Cc1cc(C)nc(Nc2ccccc2)n1",
        "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
        "CC(=O)Oc1ccccc1C(=O)O",
    ]
    desc_cols = [f"L{i}L{i-1}" for i in range(2, 14)]  # 12 operator descriptors
    txt_lines = ["\t".join([""] + desc_cols)]
    for i, smi in enumerate(smiles_rows, start=1):
        vals = [f"{round(0.1 * i + 0.05 * j, 4)}" for j in range(12)]
        txt_lines.append("\t".join([smi] + vals))
    txt_bytes = ("\n".join(txt_lines) + "\n").encode("utf-8")

    tgz_buf = io.BytesIO()
    with tarfile.open(fileobj=tgz_buf, mode="w:gz") as tar:
        info = tarfile.TarInfo(name="smpi1008nog33715mols1.txt")
        info.size = len(txt_bytes)
        tar.addfile(info, io.BytesIO(txt_bytes))
    tgz_bytes = tgz_buf.getvalue()

    class FakeResp:
        def __init__(self, status_code=200, json_data=None, content_bytes=b""):
            self.status_code = status_code
            self._json = json_data
            self._bytes = content_bytes

        def json(self):
            return self._json

        def iter_content(self, chunk_size=65536):
            yield self._bytes

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

    def fake_get(url, headers=None, stream=False, timeout=30):
        if url.endswith("/api/records/21103707"):
            return FakeResp(
                json_data={
                    "doi": "10.5281/zenodo.21103707",
                    "metadata": {
                        "title": "A molecular descriptor dataset of 33,715 small molecules based on operator-based descriptor framework",
                        "license": {"id": "cc-by-4.0"},
                        "creators": [{"name": "Alexandra Farcas"}, {"name": "Lorentz Jantschi"}],
                    },
                    "links": {"self_html": "https://zenodo.org/records/21103707"},
                    "files": [
                        {
                            "key": "smpi1008nog33715mols1.tgz",
                            "size": len(tgz_bytes),
                            "checksum": "md5:abc",
                            "links": {"self": "https://zenodo.org/api/records/21103707/files/smpi1008nog33715mols1.tgz/content"},
                        }
                    ],
                }
            )
        if "smpi1008nog33715mols1.tgz" in url:
            return FakeResp(content_bytes=tgz_bytes)
        return FakeResp(status_code=404)

    monkeypatch.setattr(custom_datasets.requests, "get", fake_get)

    # SSRF guard blocks non-zenodo URLs
    with pytest.raises(ValueError, match="Blocked non-Zenodo"):
        custom_datasets._validate_zenodo_download_url("https://evil.example.com/file.tgz")

    # Inspect endpoint
    r_insp = client.get("/api/mollab/custom-datasets/zenodo/inspect?record=10.5281/zenodo.21103707")
    assert r_insp.status_code == 200, r_insp.text
    insp = r_insp.json()
    assert insp["record_id"] == "21103707"
    assert insp["files"][0]["filename"] == "smpi1008nog33715mols1.tgz"

    # Curated catalog sync endpoint
    r_sync = client.post("/api/mollab/custom-datasets/catalog/smpi_nog_chemdiv_33k/sync")
    assert r_sync.status_code == 200, r_sync.text
    ds = r_sync.json()
    assert ds["slug"] == "smpi_nog_chemdiv_33k"
    assert ds["row_count"] == 14
    assert ds["descriptor_count"] == 12
    assert ds["has_descriptor_space"] is True
    assert ds["has_student_projector"] is True

    # Catalog listing now marks it installed
    r_list = client.get("/api/mollab/custom-datasets")
    assert r_list.status_code == 200
    cat = [c for c in r_list.json()["catalog"] if c["catalog_key"] == "smpi_nog_chemdiv_33k"]
    assert len(cat) == 1
    assert cat[0]["installed"] is True
    assert cat[0]["row_count"] == 14


def test_downstream_export_packs_synthesis_cadd_and_regulatory(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    from app.apps.mollab import downstream_exports

    monkeypatch.setattr(
        downstream_exports,
        "_resolve_target_seq",
        lambda pdb_id: ("Plant HPPD", "MTVTQKVEAFVAANPGLVTHVFDGTDEQLAALAGLGFERFFYPGQGRQSVDHV"),
    )

    payload_compounds = [
        {"name": "Mesotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"},
        {"name": "Tembotrione", "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(COCC(F)(F)F)c1Cl"},
    ]

    # 1. Synthesis / CRO Pack
    r_syn = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "synthesis", "compounds": payload_compounds, "domain_profile": "agro_herbicide"},
    )
    assert r_syn.status_code == 200, r_syn.text
    with zipfile.ZipFile(io.BytesIO(r_syn.content)) as zf:
        names = set(zf.namelist())
        assert {"structures_3d.sdf", "synthesis_manifest.csv", "retrosynthesis_disconnections.md"} <= names

    # 2. Cluster CADD / Physics Pack
    r_cadd = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "cadd_physics", "compounds": payload_compounds, "pdb_id": "6J63"},
    )
    assert r_cadd.status_code == 200, r_cadd.text
    with zipfile.ZipFile(io.BytesIO(r_cadd.content)) as zf:
        names = zf.namelist()
        assert "openfe_rbfe_network.json" in names
        assert "run_openmm_pose_stability.py" in names
        assert any(n.startswith("boltz2_inputs/") and n.endswith(".yaml") for n in names)
        assert any(n.startswith("af3_inputs/") and n.endswith(".json") for n in names)
        rbfe = json.loads(zf.read("openfe_rbfe_network.json"))
        assert len(rbfe["transformations"]) == 1

    # 3. Regulatory FOCUS / EPA Pack
    r_reg = client.post(
        "/api/mollab/exports/pack",
        json={"pack_type": "regulatory", "compounds": payload_compounds, "application_rate_g_ha": 100.0},
    )
    assert r_reg.status_code == 200, r_reg.text
    with zipfile.ZipFile(io.BytesIO(r_reg.content)) as zf:
        names = set(zf.namelist())
        assert {
            "focus_pearl_swash_inputs.csv",
            "epa_pwc_beerex_inputs.csv",
            "jurisdiction_verdicts_and_degradates.csv",
            "oecd_toolbox_batch.smi",
            "oecd_toolbox_profilers_summary.csv",
        } <= names


def test_office_exports_xlsx_pptx_and_sdf(mollab_client):
    import openpyxl
    from pptx import Presentation
    from app.apps.mollab.dossier_pack import build_portable_pack_data
    from app.apps.mollab.office_exports import (
        render_series_excel_bytes,
        render_series_pptx_bytes,
        render_series_sdf_bytes,
    )

    _core_db, _mol_db, client, _fake_model = mollab_client
    save_resp = client.post(
        "/api/mollab/compounds",
        json={
            "name": "2,4-D-Office",
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "notes": "[DMTA: Lead] Swap -Cl to cut Soil DT50",
            "tags": ["DMTA:lead"],
            "include_admet": False,
        },
    )
    assert save_resp.status_code == 200

    conn = mollab_db.get_mollab_connection()
    try:
        pack = build_portable_pack_data(conn, fetch_ghs=False)
    finally:
        conn.close()

    xlsx_bytes = render_series_excel_bytes(pack)
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes))
    assert wb.sheetnames == [
        "Summary Matrix",
        "ADMET & Env Fate",
        "Experimental Evidence",
        "MMP Cliff Transforms",
    ]
    ws1 = wb["Summary Matrix"]
    assert len(ws1._images) >= 1
    assert any(ws1.cell(row=r, column=3).value == "LEAD" for r in range(2, ws1.max_row + 1))

    pptx_bytes = render_series_pptx_bytes(pack)
    prs = Presentation(io.BytesIO(pptx_bytes))
    assert len(prs.slides) >= 3
    all_pptx_text = "\n".join(
        shp.text
        for slide in prs.slides
        for shp in slide.shapes
        if getattr(shp, "has_text_frame", False)
    )
    assert "DMTA: LEAD" in all_pptx_text

    sdf_text = render_series_sdf_bytes(pack).decode("utf-8")
    assert "$$$$" in sdf_text
    assert "<DMTA_Status>" in sdf_text
    assert "<InChIKey>" in sdf_text


def test_lab_notebook_crud_and_agent_provider_override(mollab_client, monkeypatch):
    _core_db, _mol_db, client, _fake_model = mollab_client

    # 1. Lab Notebook CRUD + filtering + pinning order
    r_c1 = client.post(
        "/api/mollab/notebook",
        json={
            "title": "2,4-D Hard Water Chelation Note",
            "category": "agent_answer",
            "prompt": "Why does hard water hurt 2,4-D?",
            "content": "Ca2+ chelates 2,4-D acid; add **AMS** first.",
            "active_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "active_name": "2,4-D",
            "model": "gemini-4-carbon",
            "tags": ["hard-water", "AMS"],
            "pinned": False,
        },
    )
    assert r_c1.status_code == 200, r_c1.text
    n1 = r_c1.json()
    assert n1["pinned"] is False
    assert "AMS" in n1["tags"]

    r_c2 = client.post(
        "/api/mollab/notebook",
        json={
            "title": "CF3 TFA Groundwater Hypothesis",
            "category": "hypothesis",
            "content": "Swap `-CF3` for `-CHF2` to remove TFA formation.",
            "tags": ["TFA"],
            "pinned": True,
        },
    )
    assert r_c2.status_code == 200, r_c2.text
    n2 = r_c2.json()

    r_list = client.get("/api/mollab/notebook")
    assert r_list.status_code == 200, r_list.text
    items = r_list.json()
    assert len(items) >= 2
    assert items[0]["id"] == n2["id"]  # pinned item first

    r_search = client.get("/api/mollab/notebook?q=chelation&category=agent_answer")
    assert r_search.status_code == 200
    assert [x["id"] for x in r_search.json()] == [n1["id"]]

    r_patch = client.patch(
        f"/api/mollab/notebook/{n1['id']}",
        json={"pinned": True, "title": "2,4-D Hard Water (Pinned)"},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["pinned"] is True
    assert r_patch.json()["title"] == "2,4-D Hard Water (Pinned)"

    r_del = client.delete(f"/api/mollab/notebook/{n2['id']}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    # 2. Per-run llm_provider='local_openai' routes agent chat via LOCAL_LLM_SENTINEL even when global setting is gemini
    import app.apps.mollab.agent as mollab_agent
    from app.core.llm import LOCAL_LLM_SENTINEL

    seen_keys = []

    def _fake_turn(api_key, **_kwargs):
        seen_keys.append(api_key)
        return {"function_calls": [], "text": "Mocked local summary.", "content": {"role": "model", "parts": [{"text": "Mocked local summary."}]}}

    monkeypatch.setattr(mollab_agent, "call_gemini_tool_turn", _fake_turn)
    r_chat = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Summarize 2,4-D briefly.",
            "active_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "active_name": "2,4-D",
            "llm_provider": "local_openai",
        },
    )
    assert r_chat.status_code == 200, r_chat.text
    assert seen_keys == [LOCAL_LLM_SENTINEL]
    assert r_chat.json()["message"]["model"].startswith("local:")


def test_lab_notebook_eln_molecules_metrics_and_status_filters(mollab_client):
    _core_db, _mol_db, client, _fake_model = mollab_client

    r_create = client.post(
        "/api/mollab/notebook",
        json={
            "title": "HPPD Triketone SAR Hypothesis",
            "category": "hypothesis",
            "status": "active_hypothesis",
            "project_id": 1,
            "tags": ["hppd", "sar"],
            "molecules": [
                {
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "name": "Mesotrione",
                    "role": "Parent",
                },
                {
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
                    "name": "Sulcotrione",
                    "role": "Analog",
                },
            ],
            "metrics": [
                {"label": "Vina ΔG", "value": "-9.2 kcal/mol", "tone": "emerald"},
                {"label": "Fe Anchor", "value": "2.18 Å", "tone": "emerald"},
            ],
            "content": "## SAR Decision\n\nSulcotrione swaps nitro for chloro while preserving Fe(II) chelation.",
        },
    )
    assert r_create.status_code == 200, r_create.text
    created = r_create.json()
    assert created["status"] == "active_hypothesis"
    assert len(created["molecules"]) == 2
    assert "<svg" in created["molecules"][0]["svg"]
    assert created["molecules"][0]["mw"] is not None
    assert created["molecules"][0]["formula"]
    assert len(created["metrics"]) == 2

    # Filter by status & project_id
    r_filt = client.get("/api/mollab/notebook?status=active_hypothesis&project_id=1")
    assert r_filt.status_code == 200
    assert any(x["id"] == created["id"] for x in r_filt.json())

    # Update status to validated & edit metrics
    r_patch = client.patch(
        f"/api/mollab/notebook/{created['id']}",
        json={
            "status": "validated",
            "metrics": [{"label": "Validated", "value": "Confirmed in 6J63", "tone": "emerald"}],
        },
    )
    assert r_patch.status_code == 200
    patched = r_patch.json()
    assert patched["status"] == "validated"
    assert patched["metrics"][0]["label"] == "Validated"
    assert len(patched["molecules"]) == 2



def test_notebook_hydrate_prehydrated_fast_path_skips_rdkit(monkeypatch):
    from app.apps.mollab.routers import notebook as notebook_router

    called = {"count": 0}

    def _boom(_smiles: str):
        called["count"] += 1
        raise AssertionError("standardize_smiles should not be called for pre-hydrated molecules")

    monkeypatch.setattr(notebook_router, "standardize_smiles", _boom)

    prehydrated = [
        {
            "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "canonical_smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
            "name": "2,4-D",
            "role": "Lead",
            "svg": "<svg>cached-2d</svg>",
            "formula": "C8H6Cl2O3",
            "mw": 221.0,
            "clogp": 2.46,
            "tpsa": 46.5,
            "qed": 0.78,
        }
    ]
    out = notebook_router._hydrate_notebook_molecules(prehydrated, trust_cached_svg=True)
    assert called["count"] == 0
    assert len(out) == 1
    assert out[0]["svg"] == "<svg>cached-2d</svg>"
    assert out[0]["mw"] == 221.0


def test_public_harvest_presets_run_cache_and_bulk_import(mollab_client, monkeypatch):
    from app.apps.mollab import public_harvest

    _, _, client, _ = mollab_client

    # 1. Presets endpoint returns curated agro/pharma/diversity harvesters
    r_presets = client.get("/api/mollab/harvest/presets")
    assert r_presets.status_code == 200, r_presets.text
    presets = r_presets.json()["presets"]
    preset_ids = {p["id"] for p in presets}
    assert {"agro_herbicides", "natural_bioherbicides", "approved_oral_drugs", "ro3_fragments"} <= preset_ids

    # 2. Monkeypatch requests.get so ChEMBL/PubChem calls remain strictly offline
    calls = {"chembl": 0}

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    def _fake_get(url, params=None, headers=None, timeout=None):
        if "ebi.ac.uk/chembl/api/data/molecule.json" in url:
            calls["chembl"] += 1
            return _FakeResp(
                200,
                {
                    "molecules": [
                        {
                            "molecule_chembl_id": "CHEMBL1001",
                            "pref_name": "Artemisinin",
                            "max_phase": 4,
                            "molecule_structures": {
                                "canonical_smiles": "C[C@@H]1CC[C@H]2[C@@H](C)C(=O)O[C@@H]3O[C@@]4(C)CC[C@H]1[C@@]23OO4"
                            },
                        },
                        {
                            "molecule_chembl_id": "CHEMBL1002",
                            "pref_name": "Scopoletin",
                            "max_phase": 2,
                            "molecule_structures": {"canonical_smiles": "COc1cc2ccc(=O)oc2cc1O"},
                        },
                        {
                            "molecule_chembl_id": "CHEMBL1003",
                            "pref_name": "Umbelliferone",
                            "max_phase": 2,
                            "molecule_structures": {"canonical_smiles": "O=c1ccc2ccc(O)cc2o1"},
                        },
                        {
                            "molecule_chembl_id": "CHEMBL_HEAVY",
                            "pref_name": "HeavyDecoyNP",
                            "max_phase": 2,
                            "molecule_structures": {
                                "canonical_smiles": "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC(=O)O"
                            },
                        },
                    ]
                },
            )
        raise AssertionError(f"Unexpected external URL in test: {url}")

    monkeypatch.setattr(public_harvest.requests, "get", _fake_get)

    # 3. Run preset harvest with max_mw filter -> HeavyDecoyNP filtered out, 3 valid remain
    r_run = client.post(
        "/api/mollab/harvest/run",
        json={"preset_id": "natural_products", "limit": 12, "max_mw": 450.0},
    )
    assert r_run.status_code == 200, r_run.text
    body = r_run.json()
    assert body["cached"] is False
    assert body["total_returned"] == 3
    names = [it["name"] for it in body["items"]]
    assert {"Artemisinin", "Scopoletin", "Umbelliferone"} <= set(names)
    assert all("<svg" in it["svg"] for it in body["items"])
    assert calls["chembl"] == 1

    # 4. Bulk import harvested items into BOTH a new project and a screening dataset
    r_imp = client.post(
        "/api/mollab/harvest/import",
        json={
            "target": "both",
            "new_project_name": "Harvested NP Leads",
            "dataset_name": "NP Harvest Screen Pool",
            "tags": ["natural-product"],
            "items": [
                {
                    "name": it["name"],
                    "smiles": it["canonical_smiles"],
                    "source": it["source"],
                    "external_id": it["external_id"],
                }
                for it in body["items"]
            ],
        },
    )
    assert r_imp.status_code == 200, r_imp.text
    imp = r_imp.json()
    assert imp["project_name"] == "Harvested NP Leads"
    assert imp["compounds_saved"] == 3
    assert imp["dataset_name"] == "NP Harvest Screen Pool"
    assert imp["dataset_id"] is not None

    # 5. Re-running same harvest hits SQLite cache AND refreshes already_in_library=True
    r_cached = client.post(
        "/api/mollab/harvest/run",
        json={"preset_id": "natural_products", "limit": 12, "max_mw": 450.0},
    )
    assert r_cached.status_code == 200, r_cached.text
    cached_body = r_cached.json()
    assert cached_body["cached"] is True
    assert all(it["already_in_library"] is True for it in cached_body["items"])
    assert calls["chembl"] == 1

    # 6. Cache telemetry categorizes public_harvest:v2 under Resolve/Harvest with 0 Other Cached Payloads
    r_stats = client.get("/api/mollab/cache/stats")
    assert r_stats.status_code == 200, r_stats.text
    cats = {c["category"]: c["count"] for c in r_stats.json()["categories"]}
    assert cats.get("other", 0) == 0
    assert cats.get("resolve", 0) >= 1


def test_starter_deck_browse_search_and_random(mollab_client):
    _, _, client, _ = mollab_client

    # Seed one library compound and verify Starter Deck counts + search + SVG + random
    r_save = client.post(
        "/api/mollab/compounds",
        json={
            "name": "DeckSeedMesotrione",
            "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "include_admet": False,
        },
    )
    assert r_save.status_code == 200, r_save.text

    # Insert 1 HRAC, 1 ApisTox, and 1 ECOTOX row directly into isolated test DB
    conn = mollab_db.get_mollab_connection()
    try:
        conn.execute(
            """
            INSERT INTO mollab_agro_moa
            (system, group_code, moa_label, chemical_class, active_name, resistance_risk, canonical_smiles, inchikey, source)
            VALUES ('HRAC', '9', 'EPSPS inhibitor', 'Glycine', 'Glyphosate', 'Medium', 'O=C(O)CNCP(=O)(O)O', 'XDDAORKBJWWYJS-UHFFFAOYSA-N', 'test')
            """
        )
        conn.execute(
            """
            INSERT INTO mollab_apistox
            (name, canonical_smiles, inchikey, agro_class, epa_toxic, ppdb_level, source)
            VALUES ('Atrazine', 'CCNc1nc(Cl)nc(NC(C)C)n1', 'MXWJVTOOROXGIU-UHFFFAOYSA-N', 'Herbicide', 0, 0, 'test')
            """
        )
        conn.execute(
            """
            INSERT INTO mollab_ecotox
            (cas_norm, cas_formatted, chemical_name, canonical_smiles, aquatic_hazard_level, min_aquatic_mg_l, study_count)
            VALUES ('94-75-7', '94-75-7', '2,4-D', 'O=C(O)COc1ccc(Cl)cc1Cl', 'Moderate', 12.5, 5)
            """
        )
        conn.commit()
    finally:
        conn.close()

    r_deck = client.get("/api/mollab/starter-deck?source=all&limit=12&randomize=true")
    assert r_deck.status_code == 200, r_deck.text
    deck = r_deck.json()
    assert deck["total_available"] >= 4
    assert deck["pool_counts"]["hrac"] >= 1
    assert deck["pool_counts"]["apistox"] >= 1
    assert deck["pool_counts"]["ecotox"] >= 1
    assert deck["pool_counts"]["library"] >= 1
    assert len(deck["items"]) >= 4
    assert all("<svg" in it["svg"] for it in deck["items"])

    r_filt = client.get("/api/mollab/starter-deck?source=hrac&q=Glyphosate")
    assert r_filt.status_code == 200, r_filt.text
    filt = r_filt.json()
    assert any(it["name"] == "Glyphosate" for it in filt["items"])

    r_rand = client.get("/api/mollab/starter-deck/random?source=all")
    assert r_rand.status_code == 200, r_rand.text
    picked = r_rand.json()
    assert picked["canonical_smiles"]
    assert "<svg" in picked["svg"]
