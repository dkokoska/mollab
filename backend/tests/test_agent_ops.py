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


def test_gemini_smiles_escape_repair_aq_routing_and_partial_loop_recovery(mollab_client, monkeypatch):
    from app.core import llm

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "AQ.fake-vertex-key"})
    c_conn.close()

    # 1. Verify AQ. key routes to aiplatform.googleapis.com first and repairs unescaped SMILES backslashes
    called_urls = []

    class FakeGeminiResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.text = json.dumps(body)

        def json(self):
            return self._body

    def fake_post(url, **kwargs):
        called_urls.append(url)
        # Raw text deliberately has a single unescaped backslash in C/C=C\CC
        raw_broken_json = 'Here is the result:\n{"proposals": [{"proposed_smiles": "CC/C=C\\CC", "name": "CisAlkene"}]}'
        return FakeGeminiResp(200, {"candidates": [{"content": {"parts": [{"text": raw_broken_json}]}}]})

    monkeypatch.setattr(llm.requests, "post", fake_post)
    monkeypatch.setattr(llm.time, "sleep", lambda s: None)

    repaired = llm._post_gemini_json("AQ.fake-vertex-key", [{"text": "test"}])
    assert called_urls[0].startswith("https://aiplatform.googleapis.com/")
    assert repaired["proposals"][0]["proposed_smiles"] == "CC/C=C\\CC"

    # 2. Verify Lead Opt Loop returns Gen 1 candidates + warning when Gen 2 fails after retry
    monkeypatch.setattr(optimizer.time, "sleep", lambda s: None)
    calls = {"n": 0}

    def gen1_ok_gen2_fail(api_key, prompt, **kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            return {
                "proposals": [
                    {
                        "name": "Gen1-Fluor",
                        "modification": "Fluoro edit",
                        "proposed_smiles": "CC(=O)Nc1ccc(O)c(F)c1",
                        "rationale": "Blocks metabolic soft spot.",
                    }
                ]
            }
        raise ValueError("Gemini API error (503): overloaded")

    monkeypatch.setattr(optimizer, "call_gemini_json", gen1_ok_gen2_fail)
    monkeypatch.setattr(
        optimizer,
        "predict_admet_batch",
        lambda conn, smis, **kwargs: {
            s: {
                "raw": {**FAKE_CAFFEINE_ADMET, "hERG": 0.19, "DILI": 0.16},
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

    r_partial = client.post(
        "/api/mollab/optimize/loop",
        json={
            "smiles": "CC(=O)Nc1ccc(O)cc1",
            "name": "Acetaminophen",
            "objective": "Reduce DILI risk",
            "generations": 3,
            "candidates_per_gen": 4,
            "include_docking": False,
        },
    )
    assert r_partial.status_code == 200, r_partial.text
    pdata = r_partial.json()
    # 1 initial Gen 1 attempt + 2 failed Gen 2 attempts = 3 calls before graceful break
    assert calls["n"] == 3
    assert len(pdata["generations"]) == 2  # Gen 0 baseline + Gen 1
    assert pdata["total_evaluated"] == 1
    assert len(pdata["warnings"]) == 1
    assert "Generation 2 stopped early" in pdata["warnings"][0]


def test_mollab_medchem_agent_tool_calling_and_threads(mollab_client, monkeypatch):
    from app.apps.mollab import agent

    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key"})
    c_conn.close()

    turn_idx = {"n": 0}

    def fake_tool_turn(api_key, contents, function_declarations, **kwargs):
        turn_idx["n"] += 1
        if turn_idx["n"] == 1:
            return {
                "content": {
                    "role": "model",
                    "parts": [
                        {
                            "functionCall": {
                                "name": "profile_molecule",
                                "args": {"smiles": "CC(=O)Nc1ccc(O)cc1", "name": "Acetaminophen"},
                            }
                        }
                    ],
                },
                "function_calls": [
                    {
                        "name": "profile_molecule",
                        "args": {"smiles": "CC(=O)Nc1ccc(O)cc1", "name": "Acetaminophen"},
                    }
                ],
                "text": "",
            }
        if turn_idx["n"] == 2:
            return {
                "content": {
                    "role": "model",
                    "parts": [
                        {
                            "functionCall": {
                                "name": "simulate_human_pbpk",
                                "args": {
                                    "smiles": "CC(=O)Nc1ccc(O)cc1",
                                    "name": "Acetaminophen",
                                    "dose_mg": 500,
                                    "ddi_mode": "cyp_strong_inhibitor",
                                },
                            }
                        }
                    ],
                },
                "function_calls": [
                    {
                        "name": "simulate_human_pbpk",
                        "args": {
                            "smiles": "CC(=O)Nc1ccc(O)cc1",
                            "name": "Acetaminophen",
                            "dose_mg": 500,
                            "ddi_mode": "cyp_strong_inhibitor",
                        },
                    }
                ],
                "text": "",
            }
        if turn_idx["n"] == 3:
            return {
                "content": {"role": "model", "parts": [{"text": "Acetaminophen shows balanced drug-likeness; strong CYP inhibition raises AUC."}]},
                "function_calls": [],
                "text": "Acetaminophen shows balanced drug-likeness; strong CYP inhibition raises AUC.",
            }
        # Turn 4 (follow-up message on existing thread)
        return {
            "content": {"role": "model", "parts": [{"text": "Follow-up confirmed using cached profile context."}]},
            "function_calls": [],
            "text": "Follow-up confirmed using cached profile context.",
        }

    monkeypatch.setattr(agent, "call_gemini_tool_turn", fake_tool_turn)

    r1 = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Profile Acetaminophen and test strong CYP DDI in PBPK.",
            "active_smiles": "CC(=O)Nc1ccc(O)cc1",
            "active_name": "Acetaminophen",
            "learning_mode": True,
        },
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    tid = d1["thread"]["id"]
    msg1 = d1["message"]
    assert len(msg1["tool_steps"]) == 2
    assert msg1["tool_steps"][0]["tool"] == "profile_molecule"
    assert msg1["tool_steps"][0]["status"] == "ok"
    assert msg1["tool_steps"][1]["tool"] == "simulate_human_pbpk"
    assert msg1["tool_steps"][1]["status"] == "ok"
    assert len(msg1["molecules"]) >= 1
    assert "<svg" in msg1["molecules"][0]["svg"]
    assert msg1["molecules"][0]["pbpk_bioavail_pct"] is not None
    assert "strong CYP inhibition" in msg1["content"]

    # Check threads listing & detail retrieval
    r_list = client.get("/api/mollab/agent/threads")
    assert r_list.status_code == 200
    assert len(r_list.json()) == 1
    assert r_list.json()[0]["message_count"] == 2

    # Follow-up message on same thread_id
    r2 = client.post(
        "/api/mollab/agent/chat",
        json={"message": "What does that mean for dosing?", "thread_id": tid, "learning_mode": True},
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["thread"]["id"] == tid
    assert "Follow-up confirmed" in r2.json()["message"]["content"]

    r_det = client.get(f"/api/mollab/agent/threads/{tid}")
    assert r_det.status_code == 200
    assert len(r_det.json()["messages"]) == 4

    r_del = client.delete(f"/api/mollab/agent/threads/{tid}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    r_miss = client.get(f"/api/mollab/agent/threads/{tid}")
    assert r_miss.status_code == 404


def test_mollab_phase5_carbon_deep_research_triage_memory_gpu_and_cofolding(mollab_client, monkeypatch):
    core_db, _, client, _ = mollab_client
    c_conn = database.get_connection(core_db)
    database.save_core_settings(c_conn, {"gemini_api_key": "fake-gem-key", "gemini_model": "gemini-4-neon"})
    c_conn.close()

    # 1. core/llm bugfix: get_active_gemini_model reads core_settings
    assert llm.get_active_gemini_model() == "gemini-4-neon"

    # 2. Gemini 4 Carbon High Thinking escalation + thought-part filtering + URL doc extraction
    captured_extract_kwargs = {}

    def fake_carbon_url_json(api_key, prompt, **kwargs):
        captured_extract_kwargs.update(kwargs)
        return {
            "document_title": "Patent US123456B2 EGFR Series",
            "source_type": "Patent",
            "target_name": "EGFR L858R",
            "assay_summary": "HTRF biochemical IC50",
            "markush_core_smiles": "",
            "compounds": [
                {
                    "compound_id": "Ex1",
                    "name": "Caffeine-Ref",
                    "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
                    "r_group_label": "R=Me",
                    "assay_type": "IC50",
                    "assay_value": "18",
                    "assay_units": "nM",
                    "pchembl_est": 7.74,
                }
            ],
        }

    monkeypatch.setattr(literature, "call_gemini_json", fake_carbon_url_json)
    r_url_ext = client.post(
        "/api/mollab/literature/extract",
        data={
            "source_url": "https://patents.google.com/patent/US123456B2",
            "use_deep_reasoning": "true",
            "context_hint": "Table 1",
        },
    )
    assert r_url_ext.status_code == 200, r_url_ext.text
    ext_json = r_url_ext.json()
    assert ext_json["validated_count"] == 1
    assert ext_json["model"] == "gemini-4-carbon"
    assert captured_extract_kwargs.get("url_context") is True
    assert captured_extract_kwargs.get("thinking_level") == "HIGH"
    assert captured_extract_kwargs.get("model") == "gemini-4-carbon"

    # Thought-part stripping inside _post_gemini_json
    monkeypatch.setattr(
        llm,
        "_post_gemini_raw",
        lambda *_a, **_kw: {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {"text": "Internal thought chain...", "thought": True},
                            {"text": '{"strategy_summary": "clean", "key_risks": [], "starting_materials": [], "steps": []}'},
                        ]
                    }
                }
            ]
        },
    )
    parsed_no_thought = llm.call_gemini_json("fake-key", "test", model="gemini-4-carbon", thinking_level="HIGH")
    assert parsed_no_thought["strategy_summary"] == "clean"

    # 3. Deep Research Agent start -> list -> poll lifecycle
    monkeypatch.setattr(
        literature,
        "start_deep_research",
        lambda api_key, prompt, agent=llm.DEEP_RESEARCH_AGENT: {
            "id": "v1_dr_test_123",
            "status": "in_progress",
            "steps": [{"type": "thought", "content": [{"type": "text", "text": "Searching ChEMBL & PubMed"}]}],
        },
    )
    r_dr_start = client.post(
        "/api/mollab/literature/deep-research",
        json={"query": "COX-2 selective inhibitors cardiovascular differentiation", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "mode": "standard"},
    )
    assert r_dr_start.status_code == 200, r_dr_start.text
    dr_job = r_dr_start.json()
    assert dr_job["status"] == "in_progress"
    assert dr_job["interaction_id"] == "v1_dr_test_123"

    monkeypatch.setattr(
        literature,
        "get_deep_research_status",
        lambda api_key, iid: {
            "id": iid,
            "status": "completed",
            "outputs": [
                {
                    "type": "text",
                    "text": "# Executive Summary\nSelective COX-2 clinical landscape [PMID:12345](https://pubmed.ncbi.nlm.nih.gov/12345/).",
                }
            ],
        },
    )
    r_dr_poll = client.get(f"/api/mollab/literature/deep-research/{dr_job['id']}")
    assert r_dr_poll.status_code == 200, r_dr_poll.text
    polled = r_dr_poll.json()
    assert polled["status"] == "completed"
    assert "Executive Summary" in polled["report_markdown"]
    assert polled["citations"][0]["uri"] == "https://pubmed.ncbi.nlm.nih.gov/12345/"
    assert len(client.get("/api/mollab/literature/deep-research").json()) == 1

    # 4. Calibrated Decisions API (gemini-decision-1, 0 output tokens)
    def fake_decisions(api_key, input_content, questions, **kwargs):
        is_caffeine = "Caffeine" in str(input_content)
        return {
            "answers": {
                "advance_to_synthesis": {"type": "noul", "noul": 0.88 if is_caffeine else 0.42, "confidence": 0.88},
                "synthetic_tractability": {"type": "score", "score": 2.7 if is_caffeine else 1.8, "confidence": 0.81},
                "liability_profile": {
                    "type": "choice",
                    "choice": "clean" if is_caffeine else "manageable_pk",
                    "confidence": 0.85 if is_caffeine else 0.72,
                    "probabilities": {"clean": 0.85, "manageable_pk": 0.15} if is_caffeine else {"clean": 0.28, "manageable_pk": 0.72},
                },
                "medchem_desirability": {"type": "score", "score": 3.6 if is_caffeine else 2.1, "confidence": 0.84},
            },
            "usage": {"total_input_tokens": 110, "total_output_tokens": 0},
        }

    monkeypatch.setattr(triage, "call_gemini_decisions", fake_decisions)
    r_tri = client.post(
        "/api/mollab/triage/calibrated",
        json={
            "compounds": [
                {"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1"},
                {"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"},
            ],
            "objective": "CNS penetrant clean oral probe",
        },
    )
    assert r_tri.status_code == 200, r_tri.text
    tri = r_tri.json()
    assert tri["model"] == "gemini-decision-1"
    assert tri["total_output_tokens"] == 0
    assert tri["items"][0]["name"] == "Caffeine"
    assert tri["items"][0]["rank"] == 1
    assert tri["items"][0]["advance_prob"] == pytest.approx(0.88)

    # 5. Multimodal Semantic Lab Memory (gemini-embedding-2)
    client.post(
        "/api/mollab/compounds",
        json={"name": "Ibuprofen", "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1", "notes": "Anti-inflammatory COX inhibitor", "include_admet": False},
    )
    client.post(
        "/api/mollab/compounds",
        json={"name": "Caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "notes": "CNS stimulant xanthine", "include_admet": False},
    )

    def fake_embed(api_key, parts, **kwargs):
        txt = " ".join(str(p.get("text") or "") for p in parts).lower()
        if "deep research dossier" in txt:
            return [0.05, 0.05, 0.95] + [0.0] * 765
        if "ibuprofen" in txt or "cox" in txt or "nsaid" in txt:
            return [0.95, 0.05, 0.0] + [0.0] * 765
        if "caffeine" in txt or "xanthine" in txt or "cns" in txt:
            return [0.05, 0.95, 0.0] + [0.0] * 765
        return [0.1, 0.1, 0.9] + [0.0] * 765

    monkeypatch.setattr(memory, "call_gemini_embed", fake_embed)
    r_idx = client.post("/api/mollab/memory/reindex")
    assert r_idx.status_code == 200, r_idx.text
    idx_data = r_idx.json()
    assert idx_data["indexed_compounds"] == 2
    assert idx_data["indexed_reports"] == 1

    r_mem = client.post("/api/mollab/memory/search", json={"query": "NSAID COX inhibitor"})
    assert r_mem.status_code == 200, r_mem.text
    hits = r_mem.json()["hits"]
    assert len(hits) >= 2
    assert hits[0]["title"] == "Ibuprofen"
    assert hits[0]["similarity"] > hits[1]["similarity"]

    # 6. Local GPU Engines Status, Honest TxGemma / CellGemma modes
    r_gpu = client.get("/api/mollab/gpu-engines/status")
    assert r_gpu.status_code == 200
    assert any(e["id"] == "txgemma" for e in r_gpu.json()["engines"])

    # Force cache-absent branch so offline unit tests never trigger multi-GB local GPU model load
    monkeypatch.setattr(gpu_models, "_hf_model_snapshot", lambda _prefix: None)
    monkeypatch.setattr(gpu_models, "_hf_model_cached", lambda _prefix: None)

    # With allow_gemini_second_opinion=False and local weights absent, returns honest non-fabricated result
    r_tx_honest = client.post(
        "/api/mollab/txgemma/consensus",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "allow_gemini_second_opinion": False},
    )
    assert r_tx_honest.status_code == 200, r_tx_honest.text
    assert r_tx_honest.json()["local_txgemma_ready"] is False
    assert r_tx_honest.json()["is_llm_second_opinion"] is False

    # With allow_gemini_second_opinion=True, explicitly discloses gemini-4-carbon second opinion
    monkeypatch.setattr(
        gpu_models,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "predictions": [
                {"key": "hERG", "positive_prob": 0.09, "call": "Negative", "rationale": "Neutral polar xanthine lacks basic amine."},
                {"key": "DILI", "positive_prob": 0.78, "call": "Positive", "rationale": "Agrees with high DILI classifier score."},
            ]
        },
    )
    r_tx_llm = client.post(
        "/api/mollab/txgemma/consensus",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "endpoints": ["hERG", "DILI"], "allow_gemini_second_opinion": True},
    )
    assert r_tx_llm.status_code == 200, r_tx_llm.text
    tx_llm = r_tx_llm.json()
    assert tx_llm["is_llm_second_opinion"] is True
    assert tx_llm["agreement_pct"] == pytest.approx(100.0)

    monkeypatch.setattr(
        gpu_models,
        "call_gemini_json",
        lambda *_a, **_kw: {
            "summary": "Mild xenobiotic adaptation in HepG2 with low acute cytotoxicity.",
            "cytotoxicity_risk": "Low",
            "upregulated_genes": ["CYP1A2", "HMOX1"],
            "downregulated_genes": ["ALB"],
            "pathways": [
                {"pathway": "Oxidative Stress (Nrf2)", "direction": "Neutral", "score": 0.15, "mechanism": "Low electrophile load"}
            ],
        },
    )
    r_cg = client.post(
        "/api/mollab/cellgemma/perturbation",
        json={"smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "cell_line": "HepG2", "dose_um": 10.0, "allow_gemini_estimate": True},
    )
    assert r_cg.status_code == 200, r_cg.text
    assert r_cg.json()["is_llm_estimate"] is True
    assert r_cg.json()["cytotoxicity_risk"] == "Low"

    r_panels = client.get("/api/mollab/cached-panels?smiles=CN1C=NC2=C1C(=O)N(C(=O)N2C)C")
    assert r_panels.status_code == 200, r_panels.text
    panels = r_panels.json()
    assert panels["txgemma"] is not None and panels["txgemma"]["cached"] is True
    assert panels["cellgemma"] is not None and panels["cellgemma"]["cached"] is True

    # 7. Boltz-2 / AlphaFold 3 Co-Folding Prep + mmCIF Import & 3D PLIF
    r_prep = client.post(
        "/api/mollab/cofolding/prepare",
        json={
            "protein_sequence": "MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSH",
            "ligand_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "ligand_name": "Caffeine",
            "target_name": "Test Hemoglobin Chain",
        },
    )
    assert r_prep.status_code == 200, r_prep.text
    prep = r_prep.json()
    assert "version: 1" in prep["boltz_yaml"]
    assert "alphafold3" in prep["af3_json"]
    assert "MIT" in prep["engine_licenses"]["boltz2"]
    assert "CC-BY-NC-SA 4.0" in prep["engine_licenses"]["af3"]

    synthetic_cif = "\n".join(
        [
            "data_test_complex",
            "loop_",
            "_atom_site.group_PDB",
            "_atom_site.id",
            "_atom_site.type_symbol",
            "_atom_site.label_atom_id",
            "_atom_site.label_comp_id",
            "_atom_site.label_asym_id",
            "_atom_site.label_seq_id",
            "_atom_site.Cartn_x",
            "_atom_site.Cartn_y",
            "_atom_site.Cartn_z",
            "ATOM 1 O OG SER A 101 0.000 0.000 2.800",
            "ATOM 2 C CB LEU A 102 3.400 0.000 0.000",
            "HETATM 3 N N1 LIG B 1 0.000 0.000 0.000",
            "HETATM 4 C C2 LIG B 1 0.100 0.200 0.100",
        ]
    )
    r_imp = client.post(
        "/api/mollab/cofolding/import",
        files={"file": ("pred_complex.cif", synthetic_cif.encode("utf-8"), "chemical/x-cif")},
        data={
            "ligand_smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
            "target_name": "EGFR Kinase",
            "engine": "boltz2",
            "iptm": "0.87",
            "plddt": "91.2",
        },
    )
    assert r_imp.status_code == 200, r_imp.text
    imp = r_imp.json()
    assert imp["status"] == "completed"
    assert imp["complex_format"] == "cif"
    assert imp["iptm"] == pytest.approx(0.87)
    assert any(inter["residue"] == "SER101" and inter["interaction_type"] == "H-Bond" for inter in imp["plif"])
    assert len(client.get("/api/mollab/cofolding/jobs").json()) >= 1


def test_mollab_gpu_vram_guard_and_unload(mollab_client, monkeypatch):
    import pytest
    from app.apps.mollab import gpu_models as gm

    _, _, client, _ = mollab_client

    assert gm._estimate_model_vram_gb("google/txgemma-2b-predict") == 5.5
    assert gm._estimate_model_vram_gb("google/cellgemma-e4b") == 10.5
    assert gm._estimate_model_vram_gb("google/txgemma-9b-predict") == 19.5

    # Mock tight free VRAM (e.g. 5.4 GB free with local LLM loaded) -> 9B must fail fast, never swap to RAM
    monkeypatch.setattr(gm, "_get_cuda_vram_gb", lambda: (31.8, 5.4))
    with pytest.raises(RuntimeError, match="Insufficient free GPU VRAM"):
        gm._load_cached_hf_causal_lm("google/txgemma-9b-predict")

    r_st = client.get("/api/mollab/gpu-engines/status")
    assert r_st.status_code == 200
    st = r_st.json()
    assert "vram_free_gb" in st
    assert "loaded_hf_model_id" in st
    eng_ids = {e["id"] for e in st["engines"]}
    for req_id in ("admet_ai", "gnina_3d_cnn", "openmm_md", "xtb_quantum", "boltz2", "txgemma", "cellgemma"):
        assert req_id in eng_ids

    r_un = client.post("/api/mollab/gpu-engines/unload")
    assert r_un.status_code == 200
    un = r_un.json()
    assert "unloaded_model" in un
    assert "vram_free_gb" in un


def test_phase3_local_llm_settings_and_routing(mollab_client, monkeypatch):
    from app.core import llm

    core_db, _, client, _ = mollab_client

    # Clear Gemini key and switch to local_openai provider
    r_put = client.put(
        "/api/system/settings",
        json={
            "clear_gemini_api_key": True,
            "llm_provider": "local_openai",
            "local_llm_base_url": "http://127.0.0.1:8080/v1",
            "local_llm_model": "gemma-4-local.gguf",
        },
    )
    assert r_put.status_code == 200, r_put.text
    st = r_put.json()
    assert st["llm_provider"] == "local_openai"
    assert st["local_llm_base_url"] == "http://127.0.0.1:8080/v1"
    assert st["local_llm_model"] == "gemma-4-local.gguf"
    assert st["gemini_api_key_configured"] is False

    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.content = json.dumps(body).encode("utf-8")
            self.text = json.dumps(body)

        def json(self):
            return self._body

    monkeypatch.setattr(
        llm.requests,
        "get",
        lambda url, headers=None, timeout=4: FakeResp(200, {"data": [{"id": "gemma-4-local.gguf"}]}),
    )
    r_mods = client.get("/api/system/local-llm/models", params={"base_url": "http://127.0.0.1:8080/v1"})
    assert r_mods.status_code == 200, r_mods.text
    assert r_mods.json()["reachable"] is True
    assert r_mods.json()["models"] == ["gemma-4-local.gguf"]

    called_urls = []

    def fake_local_post(url, headers=None, json=None, timeout=90):
        called_urls.append(url)
        import json as _json

        return FakeResp(
            200,
            {
                "choices": [
                    {
                        "message": {
                            "content": _json.dumps(
                                {
                                    "executive_summary": "Local LLM diagnosis complete.",
                                    "key_liabilities": ["Moderate lipophilicity"],
                                    "proposals": [
                                        {
                                            "name": "Para-Fluoro Analog",
                                            "modification": "Para F substitution",
                                            "proposed_smiles": "O=C(O)COc1ccc(F)cc1Cl",
                                            "rationale": "Blocks oxidative metabolism.",
                                            "expected_impact": "Lower clearance",
                                        }
                                    ],
                                }
                            )
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(llm.requests, "post", fake_local_post)
    r_opt = client.post(
        "/api/mollab/ai/optimize",
        json={"smiles": "O=C(O)COc1ccc(Cl)cc1Cl", "objective": "Reduce persistence", "force": True},
    )
    assert r_opt.status_code == 200, r_opt.text
    opt_data = r_opt.json()
    assert opt_data["model"] == "local:gemma-4-local.gguf"
    assert len(opt_data["proposals"]) == 1
    assert called_urls[0] == "http://127.0.0.1:8080/v1/chat/completions"

    # Restore Gemini provider cleanly
    client.put("/api/system/settings", json={"llm_provider": "gemini"})


def test_local_llm_probe_and_server_lifecycle(mollab_client, tmp_path, monkeypatch):
    from app.core import llm, local_llm_server

    _, _, client, _ = mollab_client

    # 1. Settings persistence & validation rejections
    assert client.put("/api/system/settings", json={"local_llm_server_port": 80}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_server_port": 99999}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_server_host": "8.8.8.8"}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_base_url": "http://169.254.169.254/v1"}).status_code == 400
    assert client.put("/api/system/settings", json={"local_llm_base_url": "http://8.8.8.8:8080/v1"}).status_code == 400

    fake_bin = tmp_path / "llama-server.exe"
    fake_bin.write_text("binary", encoding="utf-8")
    fake_gguf = tmp_path / "gemma.gguf"
    fake_gguf.write_text("gguf", encoding="utf-8")
    fake_models_dir = tmp_path / "models_dir"
    fake_models_dir.mkdir()
    fake_ps1 = tmp_path / "launch-llama.ps1"
    fake_ps1.write_text("Write-Host 'llama'\n", encoding="utf-8")

    r_put = client.put(
        "/api/system/settings",
        json={
            "local_llm_base_url": "http://127.0.0.1:8080/v1",
            "local_llm_server_command": str(fake_bin),
            "local_llm_server_model_path": str(fake_gguf),
            "local_llm_server_host": "127.0.0.1",
            "local_llm_server_port": 8080,
            "local_llm_server_extra_args": "-ngl 99 -c 16384",
        },
    )
    assert r_put.status_code == 200, r_put.text
    st_saved = r_put.json()
    assert st_saved["local_llm_server_command"] == str(fake_bin)
    assert st_saved["local_llm_server_model_path"] == str(fake_gguf)
    assert st_saved["local_llm_server_host"] == "127.0.0.1"
    assert st_saved["local_llm_server_port"] == 8080
    assert st_saved["local_llm_server_extra_args"] == "-ngl 99 -c 16384"

    # 2. POST /api/system/local-llm/probe
    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.content = json.dumps(body).encode("utf-8")
            self.text = json.dumps(body)

        def json(self):
            return self._body

    monkeypatch.setattr(
        llm.requests,
        "get",
        lambda url, headers=None, timeout=5: FakeResp(
            200,
            {
                "data": [
                    {
                        "id": "gemma-4-26b.gguf",
                        "status": {"value": "loaded"},
                        "architecture": {"input_modalities": ["text", "image"]},
                        "meta": {"n_ctx": 16384},
                        "memory": {"vram_gb": 18.5},
                    }
                ]
            },
        ),
    )
    monkeypatch.setattr(
        llm.requests,
        "post",
        lambda url, headers=None, json=None, timeout=60: FakeResp(
            200,
            {
                "choices": [{"message": {"content": '{"status": "ok"}'}}],
                "timings": {"predicted_per_second": 74.2},
            },
        ),
    )
    r_probe = client.post(
        "/api/system/local-llm/probe",
        json={"base_url": "http://127.0.0.1:8080/v1", "run_test": True},
    )
    assert r_probe.status_code == 200, r_probe.text
    pr_data = r_probe.json()
    assert pr_data["reachable"] is True
    assert pr_data["test_ok"] is True
    assert pr_data["tokens_per_sec"] == 74.2
    assert pr_data["test_latency_ms"] is not None
    assert pr_data["loaded_model"] == "gemma-4-26b.gguf"
    assert len(pr_data["models"]) == 1
    assert pr_data["models"][0]["modalities"] == ["text", "image"]

    # 3. build_launch_argv dispatch checks
    argv1, _ = local_llm_server.build_launch_argv(
        str(fake_bin),
        model_path=str(fake_gguf),
        host="127.0.0.1",
        port=8080,
        extra_args="--host 0.0.0.0 --port 8099 -m custom.gguf -ngl 99",
    )
    assert argv1.count("--host") == 1
    assert argv1.count("--port") == 1
    assert argv1.count("-m") == 1

    argv_dir, _ = local_llm_server.build_launch_argv(
        str(fake_bin),
        model_path=str(fake_models_dir),
        host="127.0.0.1",
        port=8080,
        extra_args="-ngl 99",
    )
    assert "--models-dir" in argv_dir
    assert "-m" not in argv_dir

    argv_ps1, _ = local_llm_server.build_launch_argv(
        str(fake_ps1),
        host="127.0.0.1",
        port=8080,
        extra_args="-NoBanner",
    )
    assert argv_ps1[:5] == ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
    assert str(fake_ps1.resolve()) in argv_ps1
    assert "-NoBanner" in argv_ps1

    # 4. Server lifecycle endpoints (mocked Popen, PID/port inspection & HTTP health)
    monkeypatch.setattr(local_llm_server, "RUN_DIR", tmp_path / ".run")
    monkeypatch.setattr(local_llm_server, "_MANAGED_PROC", None)

    state = {"alive_pids": set(), "terminated_pids": [], "next_pid": 41000, "exit_immediately": False}

    class FakeProc:
        def __init__(self, pid, exit_immediately=False):
            self.pid = pid
            self._exit_immediately = exit_immediately

        def poll(self):
            if self._exit_immediately:
                return 1
            return None if self.pid in state["alive_pids"] else 0

    def fake_popen(argv, **kwargs):
        stdout = kwargs.get("stdout")
        if stdout:
            stdout.write("ggml_cuda_init: mock CUDA device ready\n")
            if state["exit_immediately"]:
                stdout.write("error: failed to load mock model\n")
            stdout.flush()
        pid = state["next_pid"]
        state["next_pid"] += 1
        if not state["exit_immediately"]:
            state["alive_pids"].add(pid)
        return FakeProc(pid, exit_immediately=state["exit_immediately"])

    def fake_terminate(pid):
        state["terminated_pids"].append(pid)
        state["alive_pids"].discard(pid)

    monkeypatch.setattr(local_llm_server.subprocess, "Popen", fake_popen)
    monkeypatch.setattr(local_llm_server, "_is_pid_alive", lambda pid: pid in state["alive_pids"])
    monkeypatch.setattr(local_llm_server, "_terminate_pid_tree", fake_terminate)
    monkeypatch.setattr(local_llm_server, "_find_port_listener", lambda port: None)
    monkeypatch.setattr(
        local_llm_server,
        "_probe_http_health",
        lambda host, port, base_url="", api_key="": (
            {"reachable": True, "ready": True, "loading": False, "loaded_models": ["gemma-4-26b.gguf"]}
            if state["alive_pids"]
            else {"reachable": False, "ready": False, "loading": False, "loaded_models": []}
        ),
    )

    # Stopped initial state
    r_st0 = client.get("/api/system/local-llm/server/status")
    assert r_st0.status_code == 200
    assert r_st0.json()["status"] == "stopped"
    assert r_st0.json()["running"] is False

    # Missing command -> 400
    r_missing = client.post(
        "/api/system/local-llm/server/start",
        json={"command": str(tmp_path / "does_not_exist_llama_server.exe"), "save_config": False},
    )
    assert r_missing.status_code == 400

    # Valid fake script start -> running
    r_start = client.post(
        "/api/system/local-llm/server/start",
        json={
            "command": str(fake_ps1),
            "model_path": "",
            "host": "127.0.0.1",
            "port": 8080,
            "extra_args": "",
            "save_config": True,
        },
    )
    assert r_start.status_code == 200, r_start.text
    st_run = r_start.json()
    assert st_run["status"] == "running"
    assert st_run["managed"] is True
    assert st_run["pid"] == 41000
    assert (local_llm_server.RUN_DIR / local_llm_server.PID_FILE_NAME).is_file()

    # Restart -> stops 41000 and starts 41001
    r_restart = client.post("/api/system/local-llm/server/restart", json={"save_config": False})
    assert r_restart.status_code == 200, r_restart.text
    st_re = r_restart.json()
    assert st_re["status"] == "running"
    assert st_re["pid"] == 41001
    assert 41000 in state["terminated_pids"]

    # Stop -> terminates 41001, removes PID file, returns stopped
    r_stop = client.post("/api/system/local-llm/server/stop", json={"allow_stop_external": True})
    assert r_stop.status_code == 200, r_stop.text
    st_stop = r_stop.json()
    assert st_stop["status"] == "stopped"
    assert st_stop["running"] is False
    assert 41001 in state["terminated_pids"]
    assert not (local_llm_server.RUN_DIR / local_llm_server.PID_FILE_NAME).exists()

    # Early-exit failure -> stopped with error & log_tail
    state["exit_immediately"] = True
    r_fail = client.post("/api/system/local-llm/server/start", json={"save_config": False})
    assert r_fail.status_code == 200, r_fail.text
    st_fail = r_fail.json()
    assert st_fail["status"] == "stopped"
    assert st_fail["running"] is False
    assert "exited immediately with code 1" in st_fail["error"]
    assert any("failed to load mock model" in ln for ln in st_fail["log_tail"])


def test_server_control_health_status_logs_and_action(mollab_client, tmp_path, monkeypatch):
    from app.core import server_control

    _, _, client, _ = mollab_client

    run_dir = tmp_path / ".run"
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "server.log").write_text("stdout line 1\nstdout line 2\n", encoding="utf-8")
    (run_dir / "server.err.log").write_text("INFO: Uvicorn running on http://0.0.0.0:8090\n", encoding="utf-8")
    (run_dir / "control_action.log").write_text("Launching manage.ps1 -Action restart\n", encoding="utf-8")

    monkeypatch.setattr(server_control, "RUN_DIR", run_dir)

    spawned = []
    monkeypatch.setattr(
        server_control,
        "_spawn_manage_action",
        lambda action, port: spawned.append((action, port)),
    )

    r_h1 = client.get("/api/health")
    assert r_h1.status_code == 200, r_h1.text
    h1 = r_h1.json()
    assert h1["status"] == "ok"
    assert h1["boot_id"] == server_control.BOOT_ID
    assert isinstance(h1["pid"], int)

    r_h2 = client.get("/api/system/health")
    assert r_h2.status_code == 200, r_h2.text
    h2 = r_h2.json()
    assert h2["app"] == "mollab"
    assert h2["boot_id"] == server_control.BOOT_ID

    r_st = client.get("/api/system/server/status")
    assert r_st.status_code == 200, r_st.text
    st = r_st.json()
    assert st["boot_id"] == server_control.BOOT_ID
    assert st["manage_script_available"] is True

    r_logs = client.get("/api/system/server/logs?tail=50")
    assert r_logs.status_code == 200, r_logs.text
    logs = r_logs.json()
    assert "stdout line 2" in logs["stdout"]
    assert any("Uvicorn running" in ln for ln in logs["stderr"])
    assert any("manage.ps1" in ln for ln in logs["control"])

    for act in ("restart", "rebuild", "stop"):
        r_act = client.post("/api/system/server/action", json={"action": act, "port": 8090})
        assert r_act.status_code == 200, r_act.text
        body = r_act.json()
        assert body["ok"] is True
        assert body["action"] == act
        assert body["previous_boot_id"] == server_control.BOOT_ID

    assert spawned == [("restart", 8090), ("rebuild", 8090), ("stop", 8090)]
    last_meta = json.loads((run_dir / "last_control_action.json").read_text(encoding="utf-8"))
    assert last_meta["action"] == "stop"

    r_bad = client.post("/api/system/server/action", json={"action": "invalid_cmd"})
    assert r_bad.status_code == 400


def test_gemini_tts_synthesis_and_disk_cache(mollab_client, monkeypatch):
    import base64

    _core_db, _mol_db, client, _fake_model = mollab_client
    raw_pcm = b"\x01\x00\x02\x00" * 120
    b64_pcm = base64.b64encode(raw_pcm).decode("ascii")
    captured_requests = []

    class FakeResp:
        status_code = 200

        @staticmethod
        def json():
            return {
                "id": "int_tts_mock",
                "status": "completed",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [
                            {
                                "type": "audio",
                                "mime_type": "audio/L16;rate=24000",
                                "data": b64_pcm,
                            }
                        ],
                    }
                ],
            }

    def fake_post(url, headers=None, json=None, timeout=None):
        captured_requests.append({"url": url, "headers": headers, "json": json})
        return FakeResp()

    monkeypatch.setattr(llm, "require_gemini_key", lambda conn: "test-gemini-key")
    monkeypatch.setattr(llm.requests, "post", fake_post)

    payload = {
        "text": "2,4-D passes Lipinski and shows clean systemic phloem mobility.",
        "voice": "Sadaltager",
    }

    r1 = client.post("/api/mollab/tts/speak", json=payload)
    assert r1.status_code == 200
    assert r1.headers["content-type"].startswith("audio/wav")
    assert r1.headers.get("x-tts-cache") == "miss"
    assert r1.headers.get("x-tts-voice") == "Sadaltager"
    assert r1.content[:4] == b"RIFF"
    assert len(captured_requests) == 1
    sent_json = captured_requests[0]["json"]
    assert sent_json["model"] == llm.DEFAULT_GEMINI_TTS_MODEL
    assert sent_json["response_format"] == {"type": "audio"}
    assert sent_json["generation_config"]["speech_config"][0]["voice"] == "Sadaltager"

    # Second identical request must be served from disk cache without hitting upstream API
    r2 = client.post("/api/mollab/tts/speak", json=payload)
    assert r2.status_code == 200
    assert r2.headers.get("x-tts-cache") == "hit"
    assert r2.content == r1.content
    assert len(captured_requests) == 1
    wav_files = list((mollab_db.MOLLAB_DATA_DIR / "tts_cache").glob("*.wav"))
    assert len(wav_files) == 1


def test_agent_new_agro_notebook_tools_and_thread_rename(mollab_client, monkeypatch):
    import app.apps.mollab.agent as mollab_agent

    _core_db, mol_db, client, _fake_model = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    cards = {}
    smiles = "O=C(O)COc1ccc(Cl)cc1Cl"

    try:
        # 1. Plant Translation agent tool
        out_tr, sum_tr = mollab_agent._execute_agent_tool(
            conn,
            "diagnose_plant_translation",
            {"smiles": smiles, "name": "2,4-D"},
            cards,
        )
        assert "overall_translation_score" in out_tr
        assert "Plant Translation:" in sum_tr

        # 2. Crop vs. Weed Selectivity agent tool
        out_sel, sum_sel = mollab_agent._execute_agent_tool(
            conn,
            "simulate_crop_selectivity",
            {"smiles": smiles, "crop_id": "corn", "weed_id": "palmer_amaranth", "safener_id": "isoxadifen_ethyl"},
            cards,
        )
        assert "selectivity_index" in out_sel
        assert "Crop Selectivity" in sum_sel

        # 3. Field Agronomy tools (formulation, resistance, soil_leaching)
        for mod_name in ("formulation", "resistance", "soil_leaching"):
            out_f, _sum_f = mollab_agent._execute_agent_tool(
                conn,
                "run_field_agronomy_tool",
                {"module": mod_name, "smiles": smiles},
                cards,
            )
            assert "verdict_label" in out_f

        # 4. Notebook recall tool
        r_nb = client.post(
            "/api/mollab/notebook",
            json={
                "title": "2,4-D Agent Recall Benchmark",
                "status": "decision",
                "active_smiles": smiles,
                "active_name": "2,4-D",
                "content": "AMS conditioner restores hard-water delivery.",
            },
        )
        assert r_nb.status_code == 200
        out_search, _ = mollab_agent._execute_agent_tool(
            conn,
            "search_lab_notebook",
            {"query": "AMS conditioner", "status": "decision"},
            cards,
        )
        assert out_search["count"] >= 1
        assert any("2,4-D Agent Recall" in e["title"] for e in out_search["entries"])
    finally:
        conn.close()

    # 5. Agent thread rename endpoint
    monkeypatch.setattr(
        mollab_agent,
        "call_gemini_tool_turn",
        lambda *_a, **_kw: {
            "function_calls": [],
            "text": "Quick agent summary.",
            "content": {"role": "model", "parts": [{"text": "Quick agent summary."}]},
        },
    )
    r_chat = client.post(
        "/api/mollab/agent/chat",
        json={
            "message": "Initial query for rename test.",
            "llm_provider": "local_openai",
        },
    )
    assert r_chat.status_code == 200, r_chat.text
    tid = r_chat.json()["thread"]["id"]

    r_ren = client.patch(
        f"/api/mollab/agent/threads/{tid}",
        json={"title": "2,4-D Field & Translation Review"},
    )
    assert r_ren.status_code == 200, r_ren.text
    assert r_ren.json()["title"] == "2,4-D Field & Translation Review"


def test_agent_osmm_physics_tools_registration_and_execution(mollab_client, monkeypatch):
    import app.apps.mollab.agent as mollab_agent
    from app.apps.mollab import docking as docking_mod

    declared_names = {d["name"] for d in mollab_agent.AGENT_TOOL_DECLARATIONS}
    for req_tool in ("analyze_quantum_reactivity", "run_pose_stability_md", "detect_binding_pockets", "dock_molecule_3d"):
        assert req_tool in declared_names

    _core_db, mol_db, _client, _fake_model = mollab_client
    synthetic_pdb = "\n".join(
        [
            "ATOM      1  N   HIS A 226       0.000   0.000   3.800  1.00 20.00           N",
            "ATOM      2  CA  HIS A 226       1.400   0.000   3.800  1.00 20.00           C",
            "ATOM      3  NE2 HIS A 226       2.000   1.200   3.200  1.00 20.00           N",
            "ATOM      4  O   SER A 267      -3.500   0.500   1.400  1.00 20.00           O",
            "ATOM      5  OG  SER A 267      -4.100   1.700   1.600  1.00 20.00           O",
            "ATOM      6  CZ  PHE A 381       0.500   4.100  -2.000  1.00 20.00           C",
            "ATOM      7  NH1 ARG A 391       4.400  -2.100  -1.700  1.00 20.00           N",
            "HETATM    8 FE   FE  A 401       0.200   0.400   1.200  1.00 20.00          FE",
            "HETATM    9  C1  NTD A 500       0.100   0.100   0.800  1.00 20.00           C",
            "HETATM   10  O1  NTD A 500       0.300   0.500   1.500  1.00 20.00           O",
            "END",
        ]
    )
    monkeypatch.setattr(docking_mod, "fetch_pdb_text", lambda _pdb_id: synthetic_pdb)

    conn = mollab_db.get_mollab_connection(mol_db)
    cards = {}
    smiles_24d = "O=C(O)COc1ccc(Cl)cc1Cl"
    try:
        q_out, q_sum = mollab_agent._execute_agent_tool(
            conn,
            "analyze_quantum_reactivity",
            {"smiles": smiles_24d, "name": "2,4-D", "solvent": "water"},
            cards,
        )
        assert q_out["gap_ev"] > 0.5
        assert len(q_out["top_cyp_f_minus_atoms"]) >= 1
        assert "Quantum" in q_sum

        d_out, d_sum = mollab_agent._execute_agent_tool(
            conn,
            "dock_molecule_3d",
            {"smiles": smiles_24d, "pdb_id": "6J63", "num_poses": 2},
            cards,
        )
        assert d_out["best_pose"] is not None
        assert d_out["best_pose"]["cnn_pose_score"] is not None
        assert d_out["best_pose"]["consensus_score"] is not None
        assert "3D-CNN" in d_sum
    finally:
        conn.close()


def test_find_xtb_executable_ignores_windows_exe_on_posix(tmp_path, monkeypatch):
    from app.apps.mollab import quantum

    if quantum.os.name == "nt":
        return

    fake_xtb_exe = tmp_path / "bin" / "xtb" / "stage" / "bin" / "xtb.exe"
    fake_xtb_exe.parent.mkdir(parents=True, exist_ok=True)
    fake_xtb_exe.write_bytes(b"MZfake")
    fake_xtb_exe.chmod(0o755)

    monkeypatch.setattr(quantum, "MOLLAB_DATA_DIR", tmp_path)
    monkeypatch.setattr(quantum.shutil, "which", lambda _name: None)
    assert quantum.find_xtb_executable() is None


def test_starter_deck_falls_back_from_windows_storage_dir(mollab_client, tmp_path, monkeypatch):
    import gzip
    from app.apps.mollab import db as mollab_db, starter_deck

    mol_db, _, _, _ = mollab_client
    fake_data_dir = tmp_path / "mollab_data"
    ds_dir = fake_data_dir / "custom_datasets" / "migrated_slug"
    ds_dir.mkdir(parents=True, exist_ok=True)
    with gzip.open(ds_dir / "compounds.tsv.gz", "wt", encoding="utf-8") as gz:
        gz.write("id\tname\tcanonical_smiles\tinchikey\ttarget_value\n")
        gz.write("1\tEthanol\tCCO\tLFQSCWFLJHTTHZ-UHFFFAOYSA-N\t\n")

    monkeypatch.setattr(starter_deck, "MOLLAB_DATA_DIR", fake_data_dir)
    starter_deck._CUSTOM_ROWS_CACHE.clear()

    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        conn.execute(
            """
            INSERT INTO mollab_custom_datasets
                (slug, name, kind, storage_dir, status, created_at, updated_at)
            VALUES
                ('migrated_slug', 'Migrated DS', 'descriptor_space', ?, 'ready', '2026-01-01', '2026-01-01')
            """,
            (r"C:\mollab\backend\mollab_data\custom_datasets\migrated_slug",),
        )
        conn.commit()
        rows = starter_deck._load_custom_dataset_rows(conn)
        assert ("Ethanol", "CCO", "Migrated DS") in rows
    finally:
        conn.close()
        starter_deck._CUSTOM_ROWS_CACHE.clear()
