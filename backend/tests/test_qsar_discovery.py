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


def test_mollab_compare_read_across_and_ai_copilot(mollab_client, monkeypatch):
    core_db, _, client, _ = mollab_client

    # Save a close caffeine analog in local library to test Library source matching
    client.post(
        "/api/mollab/compounds",
        json={
            "name": "Theobromine",
            "smiles": "CN1C=NC2=C1C(=O)NC(=O)N2C",
            "include_admet": False,
        },
    )

    # Analog Matrix Compare
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
                {"name": "Theophylline", "smiles": "Cn1c2nc[nH]c2c(=O)n(C)c1=O"},
            ],
            "reference_index": 0,
            "include_admet": True,
            "include_pbpk": True,
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    rows = r_cmp.json()["rows"]
    assert len(rows) == 2
    assert rows[0]["similarity_to_ref"] == pytest.approx(1.0)
    assert rows[1]["similarity_to_ref"] > 0.4
    assert rows[1]["pbpk_bioavail_pct"] > 0

    # Mock ChEMBL similarity & bioactivity for Read-Across
    def fake_chembl_get(url, params=None, headers=None, timeout=10):
        resp = MagicMock()
        resp.status_code = 200
        if "/similarity/" in url:
            resp.json.return_value = {
                "molecules": [
                    {
                        "molecule_chembl_id": "CHEMBL190",
                        "pref_name": "THEOPHYLLINE",
                        "max_phase": 4,
                        "molecule_structures": {"canonical_smiles": "Cn1c2nc[nH]c2c(=O)n(C)c1=O"},
                    },
                    {
                        "molecule_chembl_id": "CHEMBL573",
                        "pref_name": "PENTOXIFYLLINE",
                        "max_phase": 4,
                        "molecule_structures": {"canonical_smiles": "CC(=O)CCCCn1c(=O)c2c(ncn2C)n(C)c1=O"},
                    },
                ]
            }
        elif "/activity.json" in url:
            resp.json.return_value = {
                "activities": [
                    {
                        "target_pref_name": "Adenosine A2a receptor",
                        "target_chembl_id": "CHEMBL251",
                        "assay_type": "B",
                        "standard_type": "Ki",
                        "standard_value": 1200.0,
                        "standard_units": "nM",
                        "pchembl_value": 5.92,
                    }
                ]
            }
        else:
            resp.json.return_value = {}
        return resp

    monkeypatch.setattr(external.requests, "get", fake_chembl_get)

    r_ra = client.post(
        "/api/mollab/read-across",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "min_similarity": 0.35, "limit": 8},
    )
    assert r_ra.status_code == 200, r_ra.text
    ra = r_ra.json()
    assert ra["cached"] is False
    assert len(ra["analogs"]) >= 2
    assert any(a["source"] == "Library" for a in ra["analogs"])
    assert any(a["source"] == "ChEMBL" for a in ra["analogs"])
    assert all("<svg" in a["mcs_diff_svg"] for a in ra["analogs"])
    assert len(ra["consensus"]) >= 2

    r_ra2 = client.post(
        "/api/mollab/read-across",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "min_similarity": 0.35, "limit": 8},
    )
    assert r_ra2.status_code == 200
    assert r_ra2.json()["cached"] is True

    # Gemini MedChem Copilot validates SMILES via RDKit and drops invalid hallucinations
    database.save_core_settings(database.get_connection(core_db), {"gemini_api_key": "fake-gem-key"})
    monkeypatch.setattr(
        ai_copilot,
        "call_gemini_json",
        lambda *_args, **_kwargs: {
            "executive_summary": "Low lipophilicity CNS xanthine with clean permeability.",
            "key_liabilities": ["High DILI classifier probability"],
            "proposals": [
                {
                    "name": "7-Ethyl Xanthine",
                    "modification": "Replace N7-methyl with N7-ethyl",
                    "proposed_smiles": "CCn1cnc2c1c(=O)n(C)c(=O)n2C",
                    "rationale": "Slightly modulates lipophilicity.",
                    "expected_impact": "+0.4 cLogP",
                },
                {
                    "name": "Hallucinated Invalid",
                    "modification": "Broken SMILES",
                    "proposed_smiles": "C1C(invalid_ring((",
                    "rationale": "Should be filtered out.",
                    "expected_impact": "N/A",
                },
            ],
        },
    )
    r_ai = client.post(
        "/api/mollab/ai/optimize",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
    )
    assert r_ai.status_code == 200, r_ai.text
    ai_res = r_ai.json()
    assert len(ai_res["proposals"]) == 1
    assert ai_res["proposals"][0]["name"] == "7-Ethyl Xanthine"
    assert "<svg" in ai_res["proposals"][0]["svg"]
    assert ai_res["proposals"][0]["herg_prob"] is not None
    assert ai_res["proposals"][0]["pbpk_bioavail_pct"] is not None

    # Hydrate cached Read-Across & Copilot via /cached-panels; saving a new Library analog invalidates Read-Across
    r_cp = client.get("/api/mollab/cached-panels", params={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"})
    assert r_cp.status_code == 200, r_cp.text
    cp = r_cp.json()
    assert cp["read_across"]["cached"] is True
    assert cp["copilot"]["cached"] is True

    client.post(
        "/api/mollab/compounds",
        json={"name": "Paraxanthine", "smiles": "Cn1cnc2c1c(=O)[nH]c(=O)n2C", "include_admet": False},
    )
    r_cp_after = client.get("/api/mollab/cached-panels", params={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"})
    assert r_cp_after.status_code == 200
    assert r_cp_after.json()["read_across"] is None
    assert r_cp_after.json()["copilot"]["cached"] is True


def test_mollab_phase4_lead_opt_retrosynthesis_and_literature(mollab_client, monkeypatch):
    core_db, mollab_db_path, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    # 1. Autonomous Lead Optimization Loop + /optimize/latest cache
    gen_calls = []

    def fake_opt_gemini(api_key, prompt, **kwargs):
        gen_calls.append(len(gen_calls) + 1)
        if len(gen_calls) == 1:
            return {
                "generation_strategy": "Replace phenyl CH with para-F and ortho-methyl to lower clearance.",
                "proposals": [
                    {
                        "name": "Gen1-para-F",
                        "modification": "Para-fluoro substitution",
                        "proposed_smiles": "CC(=O)Nc1ccc(O)c(F)c1",
                        "rationale": "Blocks CYP hydroxylation site.",
                    },
                    {
                        "name": "Gen1-methoxy",
                        "modification": "Methoxy ether analog",
                        "proposed_smiles": "CC(=O)Nc1ccc(OC)cc1",
                        "rationale": "Caps phenol to reduce Phase II glucuronidation.",
                    },
                ],
            }
        return {
            "generation_strategy": "Explore cyclopropyl amide and difluoro motif.",
            "proposals": [
                {
                    "name": "Gen2-cPr",
                    "modification": "Cyclopropyl carboxamide",
                    "proposed_smiles": "O=C(Nc1ccc(O)c(F)c1)C1CC1",
                    "rationale": "Improves metabolic stability and Lipinski balance.",
                },
            ],
        }

    monkeypatch.setattr(optimizer, "call_gemini_json", fake_opt_gemini)
    monkeypatch.setattr(
        optimizer,
        "predict_admet_batch",
        lambda conn, smis, **kwargs: {
            s: {
                "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.18, "DILI": 0.14},
                "pbpk_priors": {"fup_est": 0.45, "clint_scale": 0.9},
                "available": True,
                "warnings": [],
            }
            for s in smis
        },
    )
    monkeypatch.setattr(
        optimizer,
        "predict_admet",
        lambda conn, smi, prof=None, force=False: {
            "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.25, "DILI": 0.22},
            "pbpk_priors": {"fup_est": 0.45, "clint_scale": 1.0},
            "available": True,
            "warnings": [],
        },
    )

    seed_smi = "CC(=O)Nc1ccc(O)cc1"
    r_opt = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": seed_smi,
            "name": "Acetaminophen",
            "objective": "Improve oral bioavailability and reduce DILI risk",
            "generations": 2,
            "candidates_per_gen": 4,
            "target_herg_max": 0.30,
            "target_dili_max": 0.30,
            "target_f_min": 40.0,
            "include_docking": False,
        },
    )
    assert r_opt.status_code == 200, r_opt.text
    opt_data = r_opt.json()
    assert len(opt_data["generations"]) == 3  # Gen 0 baseline + Gen 1 + Gen 2
    assert opt_data["total_evaluated"] >= 3
    assert len(opt_data["top_winners"]) >= 1
    assert opt_data["best_score"] >= opt_data["parent_score"]

    r_opt_latest = client.get("/api/mollab/optimize/latest", params={"smiles": seed_smi})
    assert r_opt_latest.status_code == 200, r_opt_latest.text
    assert r_opt_latest.json()["cached"] is True

    # 2. Interactive Retrosynthesis & Route Planner + ICH M7 alerts + /retrosynthesis/latest cache
    monkeypatch.setattr(
        retrosynthesis,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "strategy_summary": "Reduce 4-nitrophenol to 4-aminophenol followed by selective N-acetylation.",
            "estimated_difficulty": "Easy",
            "overall_yield_est": "~74%",
            "key_risks": ["Control nitro-reduction exotherm and trace aniline carryover."],
            "starting_materials": [
                {
                    "name": "4-Nitrophenol",
                    "smiles": "O=[N+]([O-])c1ccc(O)cc1",
                    "role": "Core Precursor",
                    "commercial_availability": "Commodity ($10/kg)",
                },
                {
                    "name": "Acetic Anhydride",
                    "smiles": "CC(=O)OC(C)=O",
                    "role": "Acylating Agent",
                    "commercial_availability": "Commodity ($15/kg)",
                },
            ],
            "steps": [
                {
                    "step_number": 1,
                    "reaction_name": "Catalytic Nitro Reduction",
                    "reactants_smiles": "O=[N+]([O-])c1ccc(O)cc1",
                    "product_smiles": "Nc1ccc(O)cc1",
                    "reagents": "H2, 5% Pd/C",
                    "solvent": "EtOH",
                    "conditions": "25 C, 2 h",
                    "expected_yield": "90%",
                    "rationale": "Clean hydrogenation to 4-aminophenol intermediate.",
                    "green_chem_note": "Recyclable Pd/C catalyst in bio-derived ethanol.",
                },
                {
                    "step_number": 2,
                    "reaction_name": "Chemoselective N-Acetylation",
                    "reactants_smiles": "Nc1ccc(O)cc1.CC(=O)OC(C)=O",
                    "product_smiles": "CC(=O)Nc1ccc(O)cc1",
                    "reagents": "None",
                    "solvent": "H2O / EtOAc",
                    "conditions": "20 C, 1 h",
                    "expected_yield": "82%",
                    "rationale": "More nucleophilic aniline reacts faster than phenol.",
                    "green_chem_note": "Aqueous acylation avoids chlorinated solvents.",
                },
            ],
        },
    )

    r_retro = client.post(
        "/api/mollab/retrosynthesis",
        json={"smiles": seed_smi, "name": "Acetaminophen", "max_steps": 3},
    )
    assert r_retro.status_code == 200, r_retro.text
    retro = r_retro.json()
    assert retro["target_match"] is True
    assert retro["invalid_smiles_count"] == 0
    assert len(retro["steps"]) == 2
    assert "<svg" in retro["steps"][1]["product_svg"]
    # 4-Nitrophenol and 4-Aminophenol trigger ICH M7 alerts
    assert any("ICH M7" in al for al in retro["starting_materials"][0]["safety_alerts"])
    assert any("ICH M7" in al for al in retro["steps"][0]["safety_alerts"])

    r_retro_latest = client.get("/api/mollab/retrosynthesis/latest", params={"smiles": seed_smi})
    assert r_retro_latest.status_code == 200, r_retro_latest.text
    assert r_retro_latest.json()["cached"] is True

    # 3. Doc2Mol Extractor (Image Upload + Text Snippet modes)
    monkeypatch.setattr(
        literature,
        "call_gemini_multimodal_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "J. Med. Chem. 2024 COX-2 Series",
            "source_type": "Journal Paper",
            "target_name": "PTGS2 / COX-2",
            "assay_summary": "Human whole-blood COX-2 IC50 assay.",
            "markush_core_smiles": "CC(=O)Nc1ccc([*:1])cc1",
            "compounds": [
                {
                    "compound_id": "1a",
                    "name": "Acetaminophen",
                    "smiles": "CC(=O)Nc1ccc(O)cc1",
                    "r_group_label": "R=OH",
                    "assay_type": "IC50",
                    "assay_value": "2500",
                    "assay_units": "nM",
                    "pchembl_est": 5.60,
                    "notes": "Weak benchmark",
                },
                {
                    "compound_id": "1b",
                    "name": "BadUnresolvedCmpd",
                    "smiles": "NOT_A_VALID_SMILES_XYZ",
                    "r_group_label": "R=?",
                    "assay_type": "IC50",
                    "assay_value": "99",
                    "assay_units": "nM",
                },
            ],
        },
    )
    monkeypatch.setattr(
        literature,
        "resolve_compound_name",
        lambda conn, nm: (_ for _ in ()).throw(ValueError("not found")),
    )

    r_doc_img = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("sar_table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"context_hint": "Table 1 IC50"},
    )
    assert r_doc_img.status_code == 200, r_doc_img.text
    doc_img = r_doc_img.json()
    assert doc_img["validated_count"] == 1
    assert len(doc_img["unparsed_entries"]) == 1
    assert doc_img["compounds"][0]["canonical_smiles"] == "CC(=O)Nc1ccc(O)cc1"
    assert "<svg" in doc_img["compounds"][0]["svg"]

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "Text SAR Snippet",
            "source_type": "Text Snippet",
            "target_name": "PTGS2",
            "assay_summary": "Cell-free assay",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "2a",
                    "name": "Ibuprofen",
                    "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
                    "assay_type": "IC50",
                    "assay_value": "120",
                    "assay_units": "nM",
                    "pchembl_est": 6.92,
                }
            ],
        },
    )
    r_doc_txt = client.post(
        "/api/mollab/literature/extract",
        data={"raw_text": "Compound 2a Ibuprofen IC50 = 120 nM"},
    )
    assert r_doc_txt.status_code == 200, r_doc_txt.text
    assert r_doc_txt.json()["validated_count"] == 1

    # 4. Target Literature & Clinical Dossier (PubMed + OpenAlex + Gemini cross-check)
    monkeypatch.setattr(
        literature,
        "fetch_pubmed_articles",
        lambda conn, q, limit=6: (
            [
                {
                    "source": "PubMed",
                    "paper_id": "PMID:39123456",
                    "title": "Selective COX-2 Inhibition and Cardiovascular Risk Review",
                    "authors": "Smith J, Lee K",
                    "year": "2024",
                    "venue": "J Med Chem",
                    "cited_by_count": None,
                    "url": "https://pubmed.ncbi.nlm.nih.gov/39123456/",
                    "oa_pdf_url": None,
                }
            ],
            None,
        ),
    )
    monkeypatch.setattr(
        literature,
        "fetch_openalex_works",
        lambda conn, q, limit=6: (
            [
                {
                    "source": "OpenAlex",
                    "paper_id": "10.1021/acs.jmedchem.4c00001",
                    "title": "Structure-Toxicity Optimization of Analgesic Scaffolds",
                    "authors": "Doe A",
                    "year": "2023",
                    "venue": "ACS Pharmacol Transl Sci",
                    "cited_by_count": 42,
                    "url": "https://doi.org/10.1021/acs.jmedchem.4c00001",
                    "oa_pdf_url": "https://example.org/paper.pdf",
                }
            ],
            None,
        ),
    )
    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "executive_brief": "Literature highlights balancing COX-2 potency with GI/CV safety [PMID:39123456].",
            "mechanism_and_indications": "Reversible cyclooxygenase inhibition for analgesia.",
            "known_class_liabilities": ["Reactive NAPQI hepatotoxicity at supratherapeutic doses"],
            "clinical_precedent_highlights": ["Dose capping below 4 g/day mitigates DILI [10.1021/acs.jmedchem.4c00001]"],
            "candidate_cross_check": "Active candidate carries manageable DILI risk below threshold.",
        },
    )

    r_dos = client.post(
        "/api/mollab/literature/dossier",
        json={"query": "PTGS2 analgesic", "smiles": seed_smi},
    )
    assert r_dos.status_code == 200, r_dos.text
    dos = r_dos.json()
    assert len(dos["pubmed_papers"]) == 1
    assert len(dos["openalex_works"]) == 1
    assert "PMID:39123456" in dos["executive_brief"]
    assert len(dos["known_class_liabilities"]) >= 1
    assert "DILI" in dos["candidate_cross_check"]

    r_dos_latest = client.get(f"/api/mollab/literature/dossier/latest?smiles={seed_smi}")
    assert r_dos_latest.status_code == 200, r_dos_latest.text
    dos_latest = r_dos_latest.json()
    assert dos_latest["cached"] is True
    assert dos_latest["query"] == "PTGS2 analgesic"

    # Backward-compatible fallback for pre-existing cached dossiers without :latest: pointer
    m_conn = database.get_connection(mollab_db_path)
    m_conn.execute(
        "DELETE FROM mollab_cache WHERE cache_key = ?",
        (f"lit_dossier:v1:latest:{dos['canonical_smiles']}",),
    )
    m_conn.commit()
    m_conn.close()

    r_dos_fallback = client.get(f"/api/mollab/literature/dossier/latest?smiles={seed_smi}")
    assert r_dos_fallback.status_code == 200, r_dos_fallback.text
    dos_fallback = r_dos_fallback.json()
    assert dos_fallback["cached"] is True
    assert dos_fallback["query"] == "PTGS2 analgesic"

    r_dos_empty = client.get("/api/mollab/literature/dossier/latest?smiles=CCO")
    assert r_dos_empty.status_code == 200, r_dos_empty.text
    assert r_dos_empty.json() is None


def test_mollab_doc2mol_history_repair_analytics_and_exports(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "document_title": "US11234567B2 Benzamide Inhibitors",
            "source_type": "Patent",
            "target_name": "EGFR",
            "assay_summary": "HTRF kinase IC50 (nM)",
            "markush_core_smiles": "O=C(Nc1ccc([*:1])cc1)c1ccccc1",
            "compounds": [
                {
                    "compound_id": "Ex1",
                    "name": "Benzanilide-H",
                    "smiles": "O=C(Nc1ccccc1)c1ccccc1",
                    "r_group_label": "R=H",
                    "assay_type": "IC50",
                    "assay_value": "1000",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "Ex2",
                    "name": "Benzanilide-4F",
                    "smiles": "O=C(Nc1ccc(F)cc1)c1ccccc1",
                    "r_group_label": "R=4-F",
                    "assay_type": "IC50",
                    "assay_value": "10",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "Ex3-bad",
                    "name": "BrokenEntry",
                    "smiles": "NOT_A_VALID_SMILES",
                    "r_group_label": "R=4-Me",
                    "assay_type": "IC50",
                    "assay_value": "500",
                    "assay_units": "nM",
                },
            ],
        },
    )

    r_ext = client.post(
        "/api/mollab/literature/extract",
        data={"patent_number": "US-11234567-B2", "context_hint": "Examples 1-3"},
    )
    assert r_ext.status_code == 200, r_ext.text
    ext = r_ext.json()
    ext_id = ext["id"]
    assert isinstance(ext_id, int) and ext_id > 0
    assert "US11234567B2" in ext["source_ref"]
    assert ext["validated_count"] == 2
    assert len(ext["unparsed_items"]) == 1
    assert ext["markush_core_svg"].startswith("<svg") or "<svg" in ext["markush_core_svg"]
    assert ext["compounds"][0]["pchembl_est"] == pytest.approx(6.0)
    assert ext["compounds"][1]["pchembl_est"] == pytest.approx(8.0)
    assert ext["compounds"][0]["lle"] is not None

    # 1. Persistent history listing & retrieval
    runs = client.get("/api/mollab/doc2mol/extractions").json()
    assert any(r["id"] == ext_id and r["validated_count"] == 2 and r["unparsed_count"] == 1 for r in runs)
    fetched = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}").json()
    assert fetched["document_title"] == "US11234567B2 Benzamide Inhibitors"

    # 2. Inline repair of unparsed entry + Markush R-group attachment
    r_rep = client.post(
        f"/api/mollab/doc2mol/extractions/{ext_id}/repair",
        json={
            "action": "upsert",
            "compound_id": "Ex3",
            "name": "Benzanilide-4Me",
            "smiles": "Cc1ccc(NC(=O)c2ccccc2)cc1",
            "r_group_label": "R=4-Me",
            "assay_type": "IC50",
            "assay_value": "500",
            "assay_units": "nM",
            "unparsed_index": 0,
        },
    )
    assert r_rep.status_code == 200, r_rep.text
    rep = r_rep.json()
    assert rep["validated_count"] == 3
    assert len(rep["unparsed_items"]) == 0

    r_att = client.post(
        f"/api/mollab/doc2mol/extractions/{ext_id}/repair",
        json={
            "action": "attach_markush",
            "compound_id": "Ex4",
            "name": "Benzanilide-4Cl",
            "r_group_smiles": "[*:1]Cl",
            "r_group_label": "R=4-Cl",
            "assay_type": "IC50",
            "assay_value": "50",
            "assay_units": "nM",
        },
    )
    assert r_att.status_code == 200, r_att.text
    att = r_att.json()
    assert att["validated_count"] == 4
    assert any("Cl" in c["canonical_smiles"] for c in att["compounds"])

    # 3. Series SAR analytics (ADMET-AI + LLE + Activity Cliffs + MMPs)
    monkeypatch.setattr(
        doc2mol,
        "predict_admet_batch",
        lambda conn, smiles_list, force=False: {
            smi: {
                "available": True,
                "device": "mock-cuda",
                "raw": {
                    "hERG": 0.18 if "F" in smi else 0.42,
                    "DILI": 0.22,
                    "AMES": 0.11,
                    "BBB_Martins": 0.74,
                    "Bioavailability_Ma": 0.85,
                    "Solubility_AqSolDB": -3.1,
                },
            }
            for smi in smiles_list
        },
    )
    r_ana = client.post(f"/api/mollab/doc2mol/extractions/{ext_id}/analyze")
    assert r_ana.status_code == 200, r_ana.text
    ana = r_ana.json()
    assert ana["admet_available"] is True
    assert ana["summary"]["total_compounds"] == 4
    assert ana["summary"]["best_pchembl"] == pytest.approx(8.0)
    assert len(ana["activity_cliffs"]) >= 1
    assert len(ana["mmps"]) >= 1
    assert all(c["herg_prob"] is not None for c in ana["compounds"])

    # 4. Curated SDF & CSV exports preserving assays + ADMET tags
    r_sdf = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}/export?format=sdf")
    assert r_sdf.status_code == 200, r_sdf.text
    assert ">  <pChEMBL_Est>" in r_sdf.text
    assert ">  <LLE>" in r_sdf.text
    assert "$$$$" in r_sdf.text

    r_csv = client.get(f"/api/mollab/doc2mol/extractions/{ext_id}/export?format=csv")
    assert r_csv.status_code == 200, r_csv.text
    assert "compound_id,name,canonical_smiles" in r_csv.text
    assert "Ex2,Benzanilide-4F" in r_csv.text

    # 5. Cleanup deletion
    r_del = client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}")
    assert r_del.status_code == 200 and r_del.json()["deleted"] is True
    assert client.get(f"/api/mollab/doc2mol/extractions/{ext_id}").status_code == 404


def test_mollab_agro_mode_and_wide_net_discovery(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Profiler returns agrochemical Tice rules, Briggs plant mobility, and soil/aquatic fate
    r_prof = client.post(
        "/api/mollab/profile",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "name": "2,4-D"},
    )
    assert r_prof.status_code == 200, r_prof.text
    agro = r_prof.json().get("agro")
    assert agro is not None
    assert agro["tice_herbicide_pass"] is True
    assert agro["phloem_mobile"] is True
    assert "Phloem" in agro["mobility_class"] or "Ambimobile" in agro["mobility_class"]
    assert agro["herbicide_score"] >= 60.0

    # Discovery profile metadata endpoint
    r_meta = client.get("/api/mollab/discovery/profiles")
    assert r_meta.status_code == 200
    assert r_meta.json()["starter_library_count"] >= 25

    # 2. BRICS scaffold hopping from Agro actives
    r_brics = client.post(
        "/api/mollab/discovery/brics",
        json={
            "seed_smiles": [
                "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
            ],
            "max_generated": 20,
        },
    )
    assert r_brics.status_code == 200, r_brics.text
    brics = r_brics.json()
    assert brics["seed_count"] == 2
    assert brics["generated_count"] >= 1

    # 3. Train a local Ridge + RandomForest QSAR model
    labeled_rows = "\n".join(
        [
            "O=C(O)COc1ccc(Cl)cc1Cl, 6.2",
            "COc1c(Cl)ccc(Cl)c1C(=O)O, 6.5",
            "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1, 8.1",
            "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1, 7.6",
            "O=c1ccc2ccc(O)cc2o1, 5.1",
            "CN1C=NC2=C1C(=O)N(C(=O)N2C)C, 4.3",
            "CC(C)Cc1ccc(C(C)C(=O)O)cc1, 5.4",
            "O=C(Nc1ccccc1)c1ccccc1, 5.8",
        ]
    )
    r_qsar = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Herbicide Test QSAR",
            "target_name": "HPPD",
            "domain_profile": "agro_herbicide",
            "labeled_text": labeled_rows,
        },
    )
    assert r_qsar.status_code == 200, r_qsar.text
    q_mod = r_qsar.json()
    q_id = q_mod["id"]
    assert q_mod["n_train"] == 8
    assert q_mod["rmse_cv"] is not None

    # 4. Run full Wide-Net 3-tier funnel (starter + BRICS + 3D USRCAT + QSAR + patent filter)
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Herbicide Wide-Net Screen",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "true",
            "brics_seed_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1\nO=C(O)COc1ccc(Cl)cc1Cl",
            "brics_max_generated": "15",
            "reference_smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
            "use_3d_usrcat": "true",
            "exclude_smiles": "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
            "filter_patent_overlaps": "true",
            "patent_tanimoto_cutoff": "0.85",
            "qsar_model_id": str(q_id),
            "run_admet": "true",
            "top_n": "15",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    run_id = scr["id"]
    assert isinstance(run_id, int) and run_id > 0
    assert scr["summary"]["invalid_count"] == 0
    assert scr["summary"]["used_usrcat"] is True
    assert scr["summary"]["patent_filtered_count"] >= 1
    assert len(scr["hits"]) >= 10
    top0 = scr["hits"][0]
    assert top0["rank"] == 1
    assert top0["predicted_pchembl"] is not None
    assert top0["usrcat_sim"] is not None
    assert top0["max_patent_tanimoto"] is not None
    assert top0["agro"] is not None

    # 5. History retrieval & cleanup
    assert any(r["id"] == run_id for r in client.get("/api/mollab/discovery/runs").json())
    assert client.get(f"/api/mollab/discovery/runs/{run_id}").status_code == 200
    assert client.delete(f"/api/mollab/discovery/runs/{run_id}").json()["deleted"] is True
    assert client.delete(f"/api/mollab/discovery/qsar/models/{q_id}").json()["deleted"] is True


def test_mollab_herbicide_default_and_doc2mol_timeout_guard(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    # 1. Profile without domain_profile defaults to agro_herbicide -> PFAS triggers Agro / Ecotox alert
    res_def = client.post(
        "/api/mollab/profile",
        json={"smiles": "FC(F)(F)C(F)(F)C(=O)O", "include_admet": False},
    )
    assert res_def.status_code == 200, res_def.text
    def_alerts = res_def.json()["alerts"]
    assert any(
        a["catalog"] == "Agro / Ecotox" and a["severity"] == "high" and "PFAS" in a["description"]
        for a in def_alerts
    ), f"Expected Agro / Ecotox PFAS alert by default (agro_herbicide), got: {def_alerts}"

    # 2. Vision SAR extraction passes generous timeouts and skips pointless PubChem lookups
    captured_calls = []
    resolved_terms = []

    def fake_multimodal(api_key, prompt, **kwargs):
        captured_calls.append(dict(kwargs))
        return {
            "document_title": "Herbicide Vision Table",
            "source_type": "Slide / Table",
            "target_name": "HPPD",
            "assay_summary": "Pre-emergence assay",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "1a",
                    "name": "Mesotrione",
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "assay_type": "IC50",
                    "assay_value": "15",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "12a",
                    "name": "Compound 12a",
                    "smiles": "NOT_A_SMILES",
                    "assay_type": "IC50",
                    "assay_value": "50",
                    "assay_units": "nM",
                },
                {
                    "compound_id": "12b",
                    "name": "C1CCC(invalid",
                    "smiles": "C1CCC(invalid",
                    "assay_type": "IC50",
                    "assay_value": "80",
                    "assay_units": "nM",
                },
            ],
        }

    def fake_resolve(conn, term):
        resolved_terms.append(term)
        raise ValueError("not found")

    monkeypatch.setattr(literature, "call_gemini_multimodal_json", fake_multimodal)
    monkeypatch.setattr(doc2mol, "resolve_compound_name", fake_resolve)

    r_deep = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"use_deep_reasoning": "true"},
    )
    assert r_deep.status_code == 200, r_deep.text
    d_deep = r_deep.json()
    assert d_deep["validated_count"] == 1
    assert len(d_deep["unparsed_entries"]) == 2
    assert captured_calls[0]["timeout"] >= 200
    assert captured_calls[0]["thinking_level"] == "HIGH"
    # Neither generic "Compound 12a" nor broken SMILES "C1CCC(invalid" should trigger network lookups
    assert resolved_terms == []

    r_fast = client.post(
        "/api/mollab/literature/extract",
        files={"file": ("table.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00", "image/png")},
        data={"use_deep_reasoning": "false"},
    )
    assert r_fast.status_code == 200, r_fast.text
    assert captured_calls[1]["timeout"] >= 100
    assert "thinking_level" not in captured_calls[1]

    for ext_id in (d_deep["id"], r_fast.json()["id"]):
        assert client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}").json()["deleted"] is True


def test_mollab_pubmed_direct_fetch_and_name_resolution(mollab_client, monkeypatch):
    from app.apps.mollab import doc2mol, literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    monkeypatch.setattr(
        literature,
        "_fetch_pubmed_or_pmc_text",
        lambda url: (
            "PubMed ID: PMID:31575290\n\n"
            "Title: Exploring the neuroregenerative potential of tacrolimus.\n\n"
            "MeSH Chemicals: Calcineurin Inhibitors, Tacrolimus\n\n"
            "Abstract:\nTacrolimus (FK506) promotes nerve regeneration via FKBP52."
        ),
    )

    seen_calls = []

    def fake_gemini_json(api_key, prompt, **kwargs):
        seen_calls.append({"prompt": prompt, "kwargs": dict(kwargs)})
        return {
            "document_title": "Exploring the neuroregenerative potential of tacrolimus.",
            "source_type": "Journal Paper",
            "target_name": "FKBP52 / Calcineurin",
            "assay_summary": "Preclinical peripheral nerve regeneration review",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "1",
                    "name": "tacrolimus",
                    "smiles": "",
                    "notes": "Binds FKBP52",
                }
            ],
        }

    monkeypatch.setattr(literature, "call_gemini_json", fake_gemini_json)
    monkeypatch.setattr(
        doc2mol,
        "resolve_compound_name",
        lambda conn, nm: {
            "query": nm,
            "name": "Tacrolimus",
            "canonical_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "source": "PubChem",
        },
    )

    res = client.post(
        "/api/mollab/literature/extract",
        data={
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/31575290/",
            "use_deep_reasoning": "false",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["validated_count"] == 1
    assert body["compounds"][0]["name"] == "tacrolimus"
    assert body["compounds"][0]["canonical_smiles"] == "Cn1c(=O)c2c(ncn2C)n(C)c1=O"
    assert seen_calls[0]["kwargs"].get("url_context") is not True
    assert "PMID:31575290" in seen_calls[0]["prompt"]
    assert client.delete(f"/api/mollab/doc2mol/extractions/{body['id']}").json()["deleted"] is True


def test_mollab_doc2mol_async_progress_and_hrac_targets(mollab_client, monkeypatch):
    import time
    from app.apps.mollab import literature

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    r_tgts = client.get("/api/mollab/docking/targets")
    assert r_tgts.status_code == 200, r_tgts.text
    targets = {t["pdb_id"]: t for t in r_tgts.json()}
    expected_moa = {
        "6J63": "HRAC 27",
        "1YHY": "HRAC 2",
        "1SEZ": "HRAC 14",
        "1G6S": "HRAC 9",
        "2FBW": "FRAC 7",
    }
    for pid, moa in expected_moa.items():
        assert targets[pid]["moa_code"] == moa
        assert len(targets[pid]["resistance_sites"]) >= 3

    monkeypatch.setattr(
        literature,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "document_title": "Mock HPPD Triketone SAR",
            "source_type": "Text Snippet",
            "target_name": "HPPD",
            "assay_summary": "Arabidopsis HPPD IC50",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "Cmpd-1",
                    "name": "Mesotrione",
                    "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                    "assay_type": "IC50",
                    "assay_value": "12",
                    "assay_units": "nM",
                    "pchembl_est": 7.92,
                },
                {
                    "compound_id": "Cmpd-2",
                    "name": "2,4-D",
                    "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
                    "assay_type": "IC50",
                    "assay_value": "450",
                    "assay_units": "nM",
                    "pchembl_est": 6.35,
                },
            ],
        },
    )

    r_start = client.post(
        "/api/mollab/doc2mol/extract/start",
        data={
            "raw_text": "Mesotrione IC50 = 12 nM; 2,4-D IC50 = 450 nM",
            "use_deep_reasoning": "false",
        },
    )
    assert r_start.status_code == 200, r_start.text
    job = r_start.json()
    job_id = job["job_id"]

    deadline = time.time() + 10.0
    while job["status"] == "running" and time.time() < deadline:
        time.sleep(0.05)
        r_poll = client.get(f"/api/mollab/doc2mol/extract/jobs/{job_id}")
        assert r_poll.status_code == 200, r_poll.text
        job = r_poll.json()

    assert job["status"] == "completed", job
    assert [s["status"] for s in job["stages"]] == ["done", "done", "done"]
    assert job["validated_count"] == 2
    assert job["result"] is not None
    assert job["result"]["validated_count"] == 2
    ext_id = job["result"]["id"]
    assert ext_id is not None
    assert client.delete(f"/api/mollab/doc2mol/extractions/{ext_id}").json()["deleted"] is True

    r_missing = client.get("/api/mollab/doc2mol/extract/jobs/nonexistent")
    assert r_missing.status_code == 404


def test_mollab_agro_moa_sync_and_discovery_upgrades(mollab_client):
    import io
    import openpyxl
    from app.apps.mollab import db as mollab_db
    from app.apps.mollab import moa_datasets as md

    _, m_db, client, _ = mollab_client

    # Build minimal synthetic HRAC 2026 Excel workbook (matches Atrazine & Diuron from auto-seeded EU Watchlist)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "HRAC_04-2026"
    ws.append(["Molecular Structure", "Active", "Mode of Action", "Chemical Class", "HRAC", "IUPAC", "Formula"])
    ws.append(["Atrazine", "Atrazine", "Inhibition of Photosynthesis at PSII", "Triazines", "5", "6-chloro-...", "C8H14ClN5"])
    ws.append(["Diuron", "Diuron", "Inhibition of Photosynthesis at PSII", "Ureas", "5", "3-(3,4-dichlorophenyl)-...", "C9H10Cl2N2O"])
    ws.append(["Mesotrione", "Mesotrione", "Inhibition of 4-HPPD", "Triketones", "27", "2-[4-(methylsulfonyl)-2-nitrobenzoyl]...", "C14H13NO7S"])
    xbuf = io.BytesIO()
    wb.save(xbuf)
    wb.close()

    # Build minimal IRAC HTML fixture matching irac-online.org structure (matches Imidacloprid & Fipronil from watchlist)
    irac_html = (
        '<div id="irac-moa-group-insecticides-4-class-a-active-imidacloprid" '
        'data-moa-active="imidacloprid" '
        'data-search="Imidacloprid imidacloprid 4 A 4A Nicotinic acetylcholine receptor agonists Neonicotinoids"></div>'
        '<div id="irac-moa-group-insecticides-2-class-b-active-fipronil" '
        'data-moa-active="fipronil" '
        'data-search="Fipronil fipronil 2 B 2B GABA-gated chloride channel blockers Phenylpyrazoles"></div>'
    )

    conn = mollab_db.get_mollab_connection(m_db)
    try:
        # Ensure watchlist is seeded so offline SMILES lookup finds Atrazine, Diuron, Imidacloprid, Fipronil, Tebuconazole, etc.
        from app.apps.mollab import hazard_datasets as hz

        hz.seed_eu_watchlist(conn)
        moa_res = md.sync_agro_moa_dataset(
            conn,
            resolve_pubchem=False,
            hrac_xlsx_bytes=xbuf.getvalue(),
            irac_html=irac_html,
        )
        assert moa_res["hrac_count"] == 3
        assert moa_res["irac_count"] == 2
        assert moa_res["frac_count"] >= 100
        assert moa_res["structure_linked_count"] >= 4
    finally:
        conn.close()

    # 1. Status & Cache Stats include agro_moa
    r_st = client.get("/api/mollab/datasets/status")
    assert r_st.status_code == 200
    ds_map = {d["dataset_key"]: d for d in r_st.json()["datasets"]}
    assert ds_map["agro_moa"]["status"] == "ready"
    assert ds_map["agro_moa"]["row_count"] == moa_res["row_count"]

    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    assert r_cs.json()["table_counts"]["mollab_agro_moa"] == moa_res["row_count"]

    # 2. List MoA groups endpoint
    r_grps = client.get("/api/mollab/discovery/moa-groups")
    assert r_grps.status_code == 200
    grps = {g["code_display"]: g for g in r_grps.json()}
    assert "HRAC 5" in grps
    assert "HRAC 27" in grps
    assert "IRAC 4A" in grps
    assert "FRAC 3" in grps

    # 3. Profiler hazard endpoint returns predicted MoA for Atrazine & Novel MoA for unrelated small phenol
    r_atz = client.get("/api/mollab/hazards/datasets", params={"smiles": "CCNc1nc(Cl)nc(NC(C)C)n1"})
    assert r_atz.status_code == 200, r_atz.text
    moa_atz = r_atz.json()["moa_prediction"]
    assert moa_atz["dataset_synced"] is True
    assert moa_atz["predicted_code"] == "HRAC 5"
    assert moa_atz["novel_moa_candidate"] is False

    r_nov = client.get("/api/mollab/hazards/datasets", params={"smiles": "O=c1ccc2ccc(O)cc2o1"})
    assert r_nov.status_code == 200
    assert r_nov.json()["moa_prediction"]["novel_moa_candidate"] is True

    # 4. Wide-net discovery screen: Murcko diversity cap=1, prune_ecotox_hazards=True, local agro pool
    raw_cands = "\n".join(
        [
            "CCNc1nc(Cl)nc(NC(C)C)n1 Atrazine_Banned",
            "Cc1ccc(C(=O)Nc2ccccc2)cc1 CoreA_1",
            "CCc1ccc(C(=O)Nc2ccccc2)cc1 CoreA_2",
            "O=c1ccc2ccc(O)cc2o1 Umbelliferone_NP",
        ]
    )
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "MoA_Scaffold_Clean_Test",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "include_local_agro_pool": "false",
            "raw_smiles_text": raw_cands,
            "use_3d_usrcat": "false",
            "run_admet": "false",
            "prune_ecotox_hazards": "true",
            "max_per_scaffold": "1",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    hit_names = {h["name"] for h in scr["hits"]}
    # Atrazine (EU Non-Approved) must be pruned by prune_ecotox_hazards=True
    assert "Atrazine_Banned" not in hit_names
    assert scr["summary"]["ecotox_pruned_count"] >= 1
    # CoreA_1 and CoreA_2 share diphenylamide Murcko scaffold -> capped to 1
    core_a_hits = [h for h in scr["hits"] if h["name"].startswith("CoreA_")]
    assert len(core_a_hits) == 1
    assert scr["summary"]["scaffold_capped_count"] >= 1
    assert scr["summary"]["unique_scaffolds_count"] == len(scr["hits"])


def test_phase2_moa_ml_ood_and_3d_matching(mollab_client):
    from app.apps.mollab import chem

    _, mdb_path, client, _ = mollab_client

    # 1. Empty MoA dataset still returns valid non-crashing response
    r_empty = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "include_3d": False},
    )
    assert r_empty.status_code == 200, r_empty.text
    d_empty = r_empty.json()
    assert d_empty["dataset_synced"] is False
    assert d_empty["ml_available"] is False
    assert d_empty["ood_novel_moa_score"] >= 0.0

    # 2. Seed balanced 3-domain HRAC / FRAC / IRAC actives (4 per class = 12 total)
    seed_rows = [
        ("HRAC", "4", "Auxin Mimics", "Phenoxy", "2,4-D", "Medium", "O=C(O)COc1ccc(Cl)cc1Cl"),
        ("HRAC", "4", "Auxin Mimics", "Phenoxy", "MCPA", "Medium", "Cc1cc(Cl)ccc1OCC(=O)O"),
        ("HRAC", "4", "Auxin Mimics", "Benzoate", "Dicamba", "Medium", "COc1c(Cl)ccc(Cl)c1C(=O)O"),
        ("HRAC", "4", "Auxin Mimics", "Pyridine", "Triclopyr", "Medium", "O=C(O)COc1nc(Cl)c(Cl)cc1Cl"),
        ("FRAC", "7", "SDHI Complex II", "Carboxamide", "Boscalid", "Medium-High", "O=C(Nc1ccccc1-c1ccc(Cl)cc1)c1cccnc1Cl"),
        ("FRAC", "7", "SDHI Complex II", "Pyrazole", "Bixafen", "Medium-High", "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2ccc(F)c(Cl)c2)c1"),
        ("FRAC", "7", "SDHI Complex II", "Carboxamide", "Carboxin", "Medium", "CC1=C(C(=O)Nc2ccccc2)SCCO1"),
        ("FRAC", "7", "SDHI Complex II", "Pyrazole", "Fluxapyroxad", "Medium-High", "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Imidacloprid", "High", "O=[N+]([O-])NC1=NCCN1Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Acetamiprid", "High", "CC(=NC#N)N(C)Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Thiacloprid", "High", "N#CN=C1SCCN1Cc1ccc(Cl)nc1"),
        ("IRAC", "4A", "nAChR Competitive", "Neonicotinoid", "Clothianidin", "High", "CN=C(NCc1cnc(Cl)s1)N[N+](=O)[O-]"),
    ]
    conn = mollab_db.get_mollab_connection(mdb_path)
    try:
        for sys_n, grp, label, cls_n, name, risk, smi in seed_rows:
            mol, canon, ik, _ = chem.standardize_smiles(smi)
            fp_blob = chem.morgan_fp_bytes(mol)
            conn.execute(
                """
                INSERT INTO mollab_agro_moa (
                    system, group_code, moa_label, chemical_class, active_name,
                    resistance_risk, canonical_smiles, inchikey, source, morgan_fp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (sys_n, grp, label, cls_n, name, risk, canon, ik, "UnitTest", fp_blob),
            )
        conn.execute(
            """
            INSERT OR REPLACE INTO mollab_dataset_syncs (dataset_key, label, status, row_count, metadata_json, synced_at)
            VALUES ('agro_moa', 'Test MoA', 'ready', ?, '{}', '2026-12-11T00:00:00Z')
            """,
            (len(seed_rows),),
        )
        conn.commit()
    finally:
        conn.close()

    # 3. Query known auxin analog (fluroxypyr-like phenoxy acid) -> ML + 3D USRCAT + low OOD
    r_deep = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "O=C(O)COc1ccc(Cl)c(Cl)c1", "include_3d": True, "force": True},
    )
    assert r_deep.status_code == 200, r_deep.text
    dd = r_deep.json()
    assert dd["ml_available"] is True
    assert dd["ml_classes_count"] == 3
    assert len(dd["top_k_ml_predictions"]) == 3
    assert dd["top_k_ml_predictions"][0]["code_display"] == "HRAC 4"
    prob_sum = sum(item["probability"] for item in dd["top_k_ml_predictions"])
    assert 0.98 <= prob_sum <= 1.02
    assert len(dd["pharmacophore_3d_matches"]) >= 1
    assert dd["best_usrcat_sim"] is not None

    # 4. Query completely structurally unrelated polycyclic cage -> higher OOD score
    r_ood = client.post(
        "/api/mollab/moa/predict-deep",
        json={"smiles": "C1C2CC3CC1CC(C2)(C3)N", "include_3d": False, "force": True},
    )
    assert r_ood.status_code == 200, r_ood.text
    do = r_ood.json()
    assert do["ood_novel_moa_score"] >= 65.0
    assert "Novel-MoA" in do["novelty_tier"]

    # 5. Hydrated inside cached-panels
    r_cp = client.get("/api/mollab/cached-panels", params={"smiles": "C1C2CC3CC1CC(C2)(C3)N"})
    assert r_cp.status_code == 200
    assert r_cp.json()["moa_deep"] is not None


def test_phase3_regulatory_safe_discovery_and_lead_lab(mollab_client, monkeypatch):
    from app.apps.mollab import optimizer as opt_mod

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"llm_provider": "gemini", "gemini_api_key": "fake-key"})
    c_conn.close()

    # 1. Wide-Net Discovery with prune_tfa_triazole hard gate drops CF3/triazole precursors & emits reg fields
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "RegSafe Gate Check",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "raw_smiles_text": "FC(F)(F)c1ccc(CC(=O)O)cc1 CF3AcidTrap\nO=C(O)c1ccccc1 BenzoicClean",
            "prune_tfa_triazole": "true",
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    scr = r_scr.json()
    assert scr["summary"]["reg_pruned_count"] >= 1
    names = [h["name"] for h in scr["hits"]]
    assert "BenzoicClean" in names
    assert "CF3AcidTrap" not in names
    clean_hit = next(h for h in scr["hits"] if h["name"] == "BenzoicClean")
    assert clean_hit["eu_verdict"] is not None
    assert clean_hit["pmt_status"] is not None
    assert clean_hit["gus_score"] is not None

    # 2. Lead Lab regulatory scoring penalizes TFA/triazole traps vs clean analogs & populates reg fields
    monkeypatch.setattr(
        opt_mod,
        "call_gemini_json",
        lambda api_key, prompt, **kwargs: {
            "proposals": [
                {
                    "name": "CleanHydroxy",
                    "modification": "Add phenolic OH",
                    "proposed_smiles": "O=C(O)c1ccc(O)cc1",
                    "rationale": "Improves degradability and avoids TFA persistence.",
                },
                {
                    "name": "CF3Trap",
                    "modification": "Add trifluoromethyl",
                    "proposed_smiles": "O=C(O)c1ccc(C(F)(F)F)cc1",
                    "rationale": "Adds metabolic blocker.",
                },
            ]
        },
    )
    r_loop = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": "O=C(O)c1ccccc1",
            "name": "BenzoicBase",
            "domain_profile": "agro_herbicide",
            "objective": "Keep registrable in EU",
            "generations": 1,
            "candidates_per_gen": 4,
            "enforce_reg_safe_gates": True,
            "avoid_pmt_vpvm": True,
            "avoid_tfa_triazole": True,
            "max_gus": 2.8,
            "force": True,
        },
    )
    assert r_loop.status_code == 200, r_loop.text
    loop_res = r_loop.json()
    cands = {c["name"]: c for c in loop_res["generations"][1]["candidates"]}
    assert "CleanHydroxy" in cands and "CF3Trap" in cands
    assert cands["CF3Trap"]["tfa_or_triazole_flag"] is True
    assert cands["CF3Trap"]["eu_verdict"] is not None
    assert cands["CleanHydroxy"]["mpo_score"] > cands["CF3Trap"]["mpo_score"]


def test_phase3_conformal_qsar_and_activity_cliff_mmps(mollab_client):
    _, _, client, _ = mollab_client

    # 8-compound phenylpropionic/benzoic series with a sharp R-group activity cliff (H -> Cl/F/CF3 boosts pChEMBL)
    labeled_rows = "\n".join(
        [
            "O=C(O)c1ccccc1,4.5,BenzoicH",
            "O=C(O)c1ccc(F)cc1,5.2,BenzoicF",
            "O=C(O)c1ccc(Cl)cc1,7.4,BenzoicCl",
            "O=C(O)c1ccc(Br)cc1,7.6,BenzoicBr",
            "O=C(O)c1ccc(C)cc1,5.0,BenzoicMe",
            "O=C(O)c1ccc(OC)cc1,4.8,BenzoicOMe",
            "O=C(O)c1ccc(C#N)cc1,6.5,BenzoicCN",
            "O=C(O)c1ccc(O)cc1,4.4,BenzoicOH",
        ]
    )
    r_train = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "ConformalBenzoicSAR",
            "target_name": "Plant Target",
            "domain_profile": "agro_herbicide",
            "labeled_text": labeled_rows,
        },
    )
    assert r_train.status_code == 200, r_train.text
    model_id = r_train.json()["id"]

    # Score an in-domain analog and an out-of-domain polycycle -> conformal CI & AD status verified
    r_scr = client.post(
        "/api/mollab/discovery/screen",
        data={
            "run_name": "Conformal AD Test",
            "domain_profile": "agro_herbicide",
            "include_starter_library": "false",
            "raw_smiles_text": "O=C(O)c1ccc(I)cc1 InDomI\nC1C2CC3CC1CC(C2)(C3)N OutDomCage",
            "qsar_model_id": str(model_id),
            "run_admet": "false",
            "top_n": "10",
        },
    )
    assert r_scr.status_code == 200, r_scr.text
    hits = {h["name"]: h for h in r_scr.json()["hits"]}
    assert hits["InDomI"]["qsar_ci_low"] <= hits["InDomI"]["predicted_pchembl"] <= hits["InDomI"]["qsar_ci_high"]
    assert hits["OutDomCage"]["qsar_ad_status"] == "Out-of-Domain"
    assert hits["InDomI"]["qsar_ad_status"] in ("In-Domain", "Borderline")

    # Mine activity cliffs & potency-boosting R-group swaps
    r_cliffs = client.get(f"/api/mollab/discovery/qsar/{model_id}/cliffs", params={"cliff_threshold": 0.8})
    assert r_cliffs.status_code == 200, r_cliffs.text
    cl = r_cliffs.json()
    assert len(cl["transforms"]) >= 1
    assert len(cl["activity_cliffs"]) >= 1
    assert cl["activity_cliffs"][0]["delta_pchembl"] >= 0.8


def test_qsar_upgrades_general_endpoints_classification_inspector_and_workbench(mollab_client):
    _, _, client, _ = mollab_client

    # 1. Negative logS CSV upload (must NOT clamp to [1, 14])
    csv_logs = "\n".join(
        [
            "name,smiles,logS",
            "Ethanol,CCO,-0.77",
            "AceticAcid,CC(=O)O,-0.80",
            "Aspirin,CC(=O)Oc1ccccc1C(=O)O,-1.85",
            "Ibuprofen,CC(C)Cc1ccc(C(C)C(=O)O)cc1,-3.65",
            "Naproxen,COc1ccc2cc(C(C)C(=O)O)ccc2c1,-4.10",
            "Atrazine,CCNc1nc(Cl)nc(NC(C)C)n1,-3.82",
            "Simazine,CCNc1nc(Cl)nc(NCC)n1,-4.55",
            "Carbaryl,CNC(=O)Oc1cccc2ccccc12,-3.22",
            "IndoleAcetic,O=C(O)Cc1c[nH]c2ccccc12,-2.15",
            "Anthracene,c1ccc2cc3ccccc3cc2c1,-6.20",
        ]
    )
    r_train = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "ESOL LogS Test",
            "target_name": "Aqueous Solubility",
            "target_units": "log mol/L",
            "higher_is_better": True,
            "raw_file_text": csv_logs,
            "raw_file_name": "logs.csv",
            "smiles_col": "smiles",
            "name_col": "name",
            "target_col": "logS",
            "featurizer_key": "morgan_physchem",
        },
    )
    assert r_train.status_code == 200, r_train.text
    m_reg = r_train.json()
    assert m_reg["task_type"] == "regression"
    assert m_reg["target_units"] == "log mol/L"
    assert m_reg["higher_is_better"] is True
    assert m_reg["n_train"] == 10
    assert m_reg["best_ridge_alpha"] is not None
    assert (m_reg["n_scaffolds"] or 0) >= 3
    assert m_reg["r2_scaffold_cv"] is not None

    # Model detail inspector endpoint
    r_det = client.get(f"/api/mollab/discovery/qsar/models/{m_reg['id']}")
    assert r_det.status_code == 200, r_det.text
    det = r_det.json()
    assert det["target_min"] is not None and det["target_min"] < -5.0
    assert len(det["oof_records"]) == 10
    assert len(det["outliers"]) >= 1
    assert len(det["top_features"]) >= 1

    # Batch predict endpoint (verifies negative predictions are preserved + nearest train)
    r_pred = client.post(
        f"/api/mollab/discovery/qsar/{m_reg['id']}/predict",
        json={
            "items": [
                {"name": "Query Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
                {"name": "Query Naphthalene", "smiles": "c1ccc2ccccc2c1"},
            ],
            "render_svg": True,
        },
    )
    assert r_pred.status_code == 200, r_pred.text
    pred_body = r_pred.json()
    assert len(pred_body["predictions"]) == 2
    p0 = pred_body["predictions"][0]
    assert p0["predicted_value"] < 0.0
    assert p0["ci_low"] <= p0["predicted_value"] <= p0["ci_high"]
    assert p0["nearest_train_name"] is not None
    assert "<svg" in p0["svg"]

    # Workbench /compare with saved QSAR model
    r_cmp = client.post(
        "/api/mollab/compare",
        json={
            "compounds": [
                {"name": "Aspirin", "smiles": "CC(=O)Oc1ccccc1C(=O)O"},
                {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
            ],
            "include_admet": False,
            "include_pbpk": False,
            "qsar_model_id": m_reg["id"],
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    cmp_body = r_cmp.json()
    assert cmp_body["qsar_model"]["id"] == m_reg["id"]
    assert all(row["qsar_pred"] is not None and row["qsar_pred"] < 0.0 for row in cmp_body["rows"])
    assert all(row["qsar_ad_status"] in ("In-Domain", "Borderline", "Out-of-Domain") for row in cmp_body["rows"])

    # 2. Binary classification QSAR (auto-detected from 0/1 labels)
    cls_text = "\n".join(
        [
            "c1ccc2ccccc2c1, 1, Active1",
            "c1ccc2cc3ccccc3cc2c1, 1, Active2",
            "c1ccc(-c2ccccc2)cc1, 1, Active3",
            "COc1ccc2cc(Br)ccc2c1, 1, Active4",
            "CCO, 0, Inactive1",
            "CC(=O)O, 0, Inactive2",
            "CCN(CC)CC, 0, Inactive3",
            "CC(C)(C)O, 0, Inactive4",
        ]
    )
    r_cls = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "Aromatic Toxicity Classifier",
            "target_name": "Aromatic Flag",
            "labeled_text": cls_text,
            "task_type": "auto",
            "featurizer_key": "morgan_physchem",
        },
    )
    assert r_cls.status_code == 200, r_cls.text
    m_cls = r_cls.json()
    assert m_cls["task_type"] == "classification"
    assert m_cls["roc_auc_cv"] is not None

    r_cls_pred = client.post(
        f"/api/mollab/discovery/qsar/{m_cls['id']}/predict",
        json={"items": [{"name": "Phenanthrene", "smiles": "c1ccc2c(c1)ccc1ccccc12"}], "render_svg": False},
    )
    assert r_cls_pred.status_code == 200, r_cls_pred.text
    cls_p0 = r_cls_pred.json()["predictions"][0]
    assert 0.0 <= cls_p0["predicted_value"] <= 1.0
    assert cls_p0["predicted_label"] in ("Positive (1)", "Negative (0)")


def test_wetlab_assay_feedback_residual_audit_and_qsar_retrain(mollab_client):
    _, _, client, _ = mollab_client

    base_train = "\n".join(
        [
            "c1ccc(OCc2ccccc2)cc1, 5.2, Base1",
            "COc1ccc(C(=O)O)cc1, 5.5, Base2",
            "CCc1ccc(C(=O)O)cc1, 5.8, Base3",
            "Clc1ccc(OCC(=O)O)cc1, 6.0, Base4",
            "Fc1ccc(OCC(=O)O)cc1, 6.1, Base5",
            "O=C(O)COc1ccc(Cl)cc1Cl, 6.4, Base6",
            "Cc1ccc(OCC(=O)O)cc1Cl, 6.2, Base7",
        ]
    )
    r_base = client.post(
        "/api/mollab/discovery/qsar/train",
        json={
            "name": "HPPD Baseline QSAR",
            "target_name": "pIC50",
            "domain_profile": "agro_herbicide",
            "labeled_text": base_train,
            "task_type": "regression",
        },
    )
    assert r_base.status_code == 200, r_base.text
    base_model = r_base.json()

    assay_csv = "\n".join(
        [
            "name,smiles,ic50_nm,measured_logs,soil_dt50",
            "Plate-1,O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1S(=O)(=O)C,0.01,-2.85,16.4",
            "Plate-2,O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1S(=O)(=O)C,420,-2.40,21.0",
            "Plate-3,O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1S(=O)(=O)C,950,-2.65,12.8",
            "Plate-4,O=C1CCCC(=O)C1C(=O)c1ccc(C(F)(F)F)cc1S(=O)(=O)C,180,-3.95,48.5",
            "Plate-5,O=C1CCCC(=O)C1C(=O)c1cc(Cl)ccc1C(=O)O,2100,-1.85,11.2",
            "Plate-6,COc1cc(C(=O)C2C(=O)CCCC2=O)ccc1S(=O)(=O)C,640,-2.52,18.0",
            "Plate-7,Cc1ccc(C(=O)C2C(=O)CCCC2=O)c(S(=O)(=O)C)c1,310,-2.78,24.5",
        ]
    )
    r_fb = client.post(
        "/api/mollab/library/assay-feedback",
        json={
            "raw_csv_text": assay_csv,
            "qsar_model_id": base_model["id"],
            "auto_retrain_qsar": True,
            "retrain_model_name": "WetLab Calibrated HPPD",
            "domain_profile": "agro_herbicide",
        },
    )
    assert r_fb.status_code == 200, r_fb.text
    fb = r_fb.json()
    assert fb["imported_count"] == 7
    assert fb["potency_rmse"] is not None
    assert fb["logs_rmse"] is not None
    assert fb["outlier_count"] >= 1
    assert fb["retrained_qsar_model"] is not None
    assert fb["retrained_qsar_model"]["name"] == "WetLab Calibrated HPPD"


def test_harvest_public_candidates_chembl_timeout_pubchem_fallback_and_cache(mollab_client, monkeypatch):
    import requests as req_mod
    from app.apps.mollab import discovery

    _core_db, _mol_db, _client, _fake_model = mollab_client
    http_calls = []

    class FakeHttpResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    def fake_get(url, params=None, headers=None, timeout=None):
        http_calls.append(url)
        if "ebi.ac.uk/chembl" in url:
            raise req_mod.exceptions.ReadTimeout("Read timed out.")
        if "pubchem.ncbi.nlm.nih.gov/rest/autocomplete" in url:
            return FakeHttpResp(200, {"dictionary_terms": {"compound": ["propiconazole", "tebuconazole"]}})
        if "propiconazole" in url:
            return FakeHttpResp(
                200,
                {
                    "PropertyTable": {
                        "Properties": [
                            {"CanonicalSMILES": "CCCC1COC(Cn2cncn2)(c2ccc(Cl)cc2Cl)O1"}
                        ]
                    }
                },
            )
        if "tebuconazole" in url:
            return FakeHttpResp(
                200,
                {
                    "PropertyTable": {
                        "Properties": [
                            {"CanonicalSMILES": "CC(C)(C)C(O)(CCc1ccc(Cl)cc1)Cn1cncn1"}
                        ]
                    }
                },
            )
        return FakeHttpResp(404, {})

    monkeypatch.setattr(discovery.requests, "get", fake_get)
    monkeypatch.setattr(discovery.time, "sleep", lambda _s: None)

    conn = mollab_db.get_mollab_connection()
    try:
        hits1, warns1 = discovery.harvest_public_candidates("triazole", limit=20, conn=conn)
        assert len(hits1) >= 2
        assert all(h["source"] == "PubChem" for h in hits1)
        assert any("PubChem fallback" in w and "HTTPSConnectionPool" not in w for w in warns1)
        calls_after_first = len(http_calls)
        assert calls_after_first >= 3

        # Second call for same query should serve cached candidates with zero HTTP calls
        hits2, warns2 = discovery.harvest_public_candidates("triazole", limit=20, conn=conn)
        assert hits2 == hits1
        assert warns2 == []
        assert len(http_calls) == calls_after_first
    finally:
        conn.close()
