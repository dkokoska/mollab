import io
import sys
import types

from PIL import Image
import pytest

from app.apps.mollab import db as mollab_db
from app.apps.mollab import doc2mol, external, gpu_models, opsin, structure_ocr


def _make_dummy_png_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_looks_like_systematic_iupac_and_doc2mol_guard():
    assert opsin.looks_like_systematic_iupac("2-(4-isobutylphenyl)propanoic acid") is True
    assert opsin.looks_like_systematic_iupac("2-(2,4-dichlorophenoxy)acetic acid") is True
    assert opsin.looks_like_systematic_iupac("4-chlorophenol") is True
    assert opsin.looks_like_systematic_iupac("(2S)-2-aminopropanoic acid") is True
    assert opsin.looks_like_systematic_iupac("1,3,7-trimethylpurine-2,6-dione") is True
    assert opsin.looks_like_systematic_iupac("N-methylacetamide") is True

    # Non-IUPAC identifiers & raw SMILES must return False
    assert opsin.looks_like_systematic_iupac("O=C(O)COc1ccc(Cl)cc1Cl") is False
    assert opsin.looks_like_systematic_iupac("CHEMBL25") is False
    assert opsin.looks_like_systematic_iupac("2244") is False
    assert opsin.looks_like_systematic_iupac("15687-27-1") is False

    # Doc2Mol should allow single-token systematic IUPAC names containing parentheses/locants
    assert doc2mol._is_resolvable_chemical_name("2-(4-chlorophenyl)acetamide") is True
    assert doc2mol._is_resolvable_chemical_name("Compound 12") is False


def test_resolve_iupac_via_opsin_web_and_cache(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    calls = {"web": 0}

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "status": "SUCCESS",
                "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
                "stdinchi": "InChI=1S/C13H18O2/c1-9(2)8-11-4-6-12(7-5-11)10(3)13(14)15/h4-7,9-10H,8H2,1-3H3,(H,14,15)",
            }

    def fake_get(url, **kwargs):
        calls["web"] += 1
        assert "opsin.ch.cam.ac.uk/opsin/" in url
        return FakeResp()

    monkeypatch.setattr(
        opsin,
        "get_opsin_status",
        lambda: {
            "ready": True,
            "local_ready": False,
            "java_available": False,
            "py2opsin_installed": False,
            "mode": "OPSIN Web API + SQLite Cache",
            "setup_command": "",
        },
    )
    monkeypatch.setattr(opsin.requests, "get", fake_get)

    resp = client.get("/api/mollab/resolve", params={"q": "2-(4-isobutylphenyl)propanoic acid"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "OPSIN (Web API)"
    assert body["canonical_smiles"] == "CC(C)Cc1ccc(C(C)C(=O)O)cc1"
    assert calls["web"] == 1

    # Second resolution hits SQLite cache (resolve: / opsin:v1:) with zero network calls
    resp2 = client.get("/api/mollab/resolve", params={"q": "2-(4-isobutylphenyl)propanoic acid"})
    assert resp2.status_code == 200
    assert resp2.json()["canonical_smiles"] == body["canonical_smiles"]
    assert calls["web"] == 1

    # Verify opsin:v1: cache key is classified under 'resolve' (Other Cached Payloads == 0)
    stats = client.get("/api/mollab/cache/stats").json()
    cats = {c["category"]: c for c in stats["categories"]}
    assert "other" not in cats
    assert cats["resolve"]["count"] >= 2


def test_resolve_iupac_prefers_local_py2opsin_when_available(mollab_client, monkeypatch):
    conn = mollab_db.get_mollab_connection()
    try:
        fake_mod = types.ModuleType("py2opsin")
        fake_mod.py2opsin = lambda q: "Oc1ccc(Cl)cc1"
        monkeypatch.setitem(sys.modules, "py2opsin", fake_mod)
        monkeypatch.setattr(
            opsin,
            "get_opsin_status",
            lambda: {
                "ready": True,
                "local_ready": True,
                "java_available": True,
                "py2opsin_installed": True,
                "mode": "Local py2opsin (Offline)",
                "setup_command": "",
            },
        )
        res = opsin.resolve_iupac_via_opsin(conn, "4-chlorophenol", allow_web=False)
        assert res is not None
        assert res["source"] == "OPSIN (Local)"
        assert res["canonical_smiles"] == "Oc1ccc(Cl)cc1"
    finally:
        conn.close()


def test_structure_ocr_molscribe_primary_vision_fallback_and_cache(mollab_client, monkeypatch):
    _, _, client, _ = mollab_client
    png_bytes = _make_dummy_png_bytes()

    # 1. Mock local MolScribe success
    monkeypatch.setattr(
        structure_ocr,
        "_run_molscribe_local",
        lambda _b: ("O=C(O)COc1ccc(Cl)cc1Cl", 0.94, "CUDA GPU", None),
    )

    r1 = client.post(
        "/api/mollab/ocr/structure",
        files={"file": ("herbicide.png", png_bytes, "image/png")},
        data={"engine": "auto", "allow_gemini_fallback": "true", "force": "false"},
    )
    assert r1.status_code == 200, r1.text
    b1 = r1.json()
    assert b1["engine_used"] == "MolScribe (Local)"
    assert b1["device"] == "CUDA GPU"
    assert b1["cached"] is False
    assert len(b1["structures"]) == 1
    assert b1["structures"][0]["canonical_smiles"] == "O=C(O)COc1ccc(Cl)cc1Cl"
    assert "<svg" in b1["structures"][0]["svg"]

    # 2. Verify SQLite cache hit & zero Other Cached Payloads
    monkeypatch.setattr(
        structure_ocr,
        "_run_molscribe_local",
        lambda _b: pytest.fail("Should have served cached OCR result"),
    )
    r1_cached = client.post(
        "/api/mollab/ocr/structure",
        files={"file": ("herbicide.png", png_bytes, "image/png")},
        data={"engine": "auto", "allow_gemini_fallback": "true", "force": "false"},
    )
    assert r1_cached.status_code == 200
    assert r1_cached.json()["cached"] is True

    stats = client.get("/api/mollab/cache/stats").json()
    cats = {c["category"]: c for c in stats["categories"]}
    assert "other" not in cats
    assert cats["ocr"]["count"] >= 1

    # 3. Strict local engine="molscribe" must NOT fall back to cloud when MolScribe fails
    monkeypatch.setattr(
        structure_ocr,
        "_run_molscribe_local",
        lambda _b: (None, 0.0, "Unavailable", "MolScribe not installed"),
    )
    monkeypatch.setattr(
        structure_ocr,
        "call_gemini_multimodal_json",
        lambda *a, **kw: pytest.fail("Gemini Vision must not be called when engine='molscribe'"),
    )
    r_strict = client.post(
        "/api/mollab/ocr/structure",
        files={"file": ("herbicide.png", png_bytes, "image/png")},
        data={"engine": "molscribe", "allow_gemini_fallback": "true", "force": "true"},
    )
    assert r_strict.status_code == 503

    # 4. Auto engine falls back to Gemini Vision cleanly & resolves IUPAC if SMILES missing
    monkeypatch.setattr(structure_ocr, "require_gemini_key", lambda _conn: "test-key")
    monkeypatch.setattr(
        structure_ocr,
        "call_gemini_multimodal_json",
        lambda *a, **kw: {
            "is_multi_structure": True,
            "structures": [
                {
                    "name": "Caffeine",
                    "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
                    "confidence": 0.91,
                    "notes": "Xanthine core",
                }
            ],
            "warnings": [],
        },
    )
    r_vis = client.post(
        "/api/mollab/ocr/structure",
        files={"file": ("patent_fig.png", png_bytes, "image/png")},
        data={"engine": "auto", "allow_gemini_fallback": "true", "force": "true"},
    )
    assert r_vis.status_code == 200, r_vis.text
    b_vis = r_vis.json()
    assert b_vis["engine_used"] == "Gemini Vision"
    assert b_vis["structures"][0]["canonical_smiles"] == "Cn1c(=O)c2c(ncn2C)n(C)c1=O"


def test_ocr_and_gpu_engine_registration(mollab_client):
    _, _, client, _ = mollab_client
    st_resp = client.get("/api/mollab/ocr/status")
    assert st_resp.status_code == 200
    st = st_resp.json()
    assert "opsin" in st
    assert "molscribe_installed" in st

    gpu_st = gpu_models.get_local_gpu_engines_status()
    ids = {e["id"] for e in gpu_st["engines"]}
    assert "molscribe_ocr" in ids
    assert "opsin_iupac" in ids
