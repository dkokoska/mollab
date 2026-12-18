"""Tests for Analytical & Spectra Workbench (IR, GFN2-xTB Quantum Vibrations, MS, NMR, Instrument I/O, Mystery Game)."""

import base64
import struct
import zlib

import pytest

from app.apps.mollab import db as mollab_db
from app.apps.mollab.instrument_io import analyze_instrument_trace, parse_mzml
from app.apps.mollab.quantum import find_xtb_executable
from app.apps.mollab.spectra import compute_analytical_bundle, compute_quantum_ir


def test_analytical_bundle_haloacetophenone_aspirin_caffeine():
    # 1. 4-Chloroacetophenone: 3:1 Cl isotope pattern, para symmetry, conjugated ketone
    cl_ac = compute_analytical_bundle("CC(=O)c1ccc(Cl)cc1", name="4-Chloroacetophenone")
    assert cl_ac["formula"] == "C8H7ClO"
    assert abs(cl_ac["exact_mass"] - 154.0185) < 0.005
    assert cl_ac["ihd_unsaturation"] == 5.0
    iso_map = {p["label"]: p["relative_intensity"] for p in cl_ac["ms"]["isotope_envelope"]}
    assert iso_map["M"] == 100.0
    assert 28.0 <= iso_map["M+2"] <= 38.0  # Classic 3:1 37Cl satellite
    assert any("C=O" in b["band_name"] for b in cl_ac["ir"]["bands"])
    # Para ring (2 sets of equivalent aromatic CH) + 1 CH3 -> 3 unique 1H signals
    assert cl_ac["nmr"]["unique_proton_signals"] == 3

    # 2. Aspirin: dual carbonyls + carboxylic acid OH
    asp = compute_analytical_bundle("CC(=O)Oc1ccccc1C(=O)O", name="Aspirin")
    assert asp["formula"] == "C9H8O4"
    band_ids = {b["id"] for b in asp["ir"]["bands"]}
    assert "ester_co" in band_ids
    assert "acid_co" in band_ids
    assert "oh_acid" in band_ids

    # 3. Caffeine: 4 Nitrogens -> even nominal mass 194
    caf = compute_analytical_bundle("Cn1cnc2c1c(=O)n(C)c(=O)n2C", name="Caffeine")
    assert caf["formula"] == "C8H10N4O2"
    assert caf["ms"]["nominal_mass"] == 194
    assert any("Nitrogen Rule" in c and "EVEN" in c for c in caf["ms"]["diagnostic_callouts"])


def test_quantum_ir_xtb_acetone_and_cache(mollab_client):
    if not find_xtb_executable():
        pytest.skip("xtb binary not present in test environment")

    _, mol_db, _, _ = mollab_client
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        res1 = compute_quantum_ir(conn, "CC(=O)C", force=False)
        assert res1["cached"] is False
        assert res1["mode_count"] >= 18
        assert len(res1["optimized_xyz"].splitlines()) >= 12
        # Carbonyl C=O stretch present with 3D displacement vectors and parsed IR intensities
        assert any(1600.0 <= m["scaled_cm1"] <= 1850.0 and len(m["vectors"]) == 10 and m["intensity_km_mol"] > 20.0 for m in res1["modes"])
        assert max(m["relative_intensity"] for m in res1["modes"]) == 100.0

        # Second call restores from SQLite cache
        res2 = compute_quantum_ir(conn, "CC(=O)C", force=False)
        assert res2["cached"] is True
        assert res2["mode_count"] == res1["mode_count"]
    finally:
        conn.close()


def test_synthetic_mzml_binary_parser():
    mz_arr = [100.0, 139.018, 154.0185, 156.0155]
    int_arr = [15.0, 100.0, 62.0, 20.1]
    mz_b64 = base64.b64encode(zlib.compress(struct.pack("<4d", *mz_arr))).decode("ascii")
    int_b64 = base64.b64encode(zlib.compress(struct.pack("<4f", *int_arr))).decode("ascii")

    mzml_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<mzML xmlns="http://psi.hupo.org/ms/mzml">
  <run><spectrumList count="1">
    <spectrum id="scan=1">
      <binaryDataArrayList count="2">
        <binaryDataArray>
          <cvParam accession="MS:1000523" name="64-bit float"/>
          <cvParam accession="MS:1000574" name="zlib compression"/>
          <cvParam accession="MS:1000514" name="m/z array"/>
          <binary>{mz_b64}</binary>
        </binaryDataArray>
        <binaryDataArray>
          <cvParam accession="MS:1000521" name="32-bit float"/>
          <cvParam accession="MS:1000574" name="zlib compression"/>
          <cvParam accession="MS:1000515" name="intensity array"/>
          <binary>{int_b64}</binary>
        </binaryDataArray>
      </binaryDataArrayList>
    </spectrum>
  </spectrumList></run>
</mzML>""".encode("utf-8")

    parsed = parse_mzml(mzml_xml, filename="synthetic_test.mzML")
    assert parsed["modality"] == "MS"
    assert len(parsed["x"]) == 4
    analyzed = analyze_instrument_trace(parsed, baseline_correct=False, prominence_pct=5.0, compare_smiles="CC(=O)c1ccc(Cl)cc1")
    assert analyzed["peak_count"] >= 2
    assert analyzed["comparison"] is not None
    assert analyzed["comparison"]["cosine_similarity_pct"] > 0


def test_spectra_api_routes_samples_mystery_and_cache(mollab_client):
    _, mol_db, client, _ = mollab_client

    r_presets = client.get("/api/mollab/spectra/presets")
    assert r_presets.status_code == 200
    presets_data = r_presets.json()
    assert len(presets_data["presets"]) >= 6
    assert len(presets_data["sample_datasets"]) == 3

    # Instant bundle & highlight SVG
    r_an = client.post("/api/mollab/spectra/analyze", json={"smiles": "CC(=O)Oc1ccccc1C(=O)O", "name": "Aspirin"})
    assert r_an.status_code == 200
    an = r_an.json()
    assert "<svg" in an["svg"]
    r_hl = client.post("/api/mollab/spectra/highlight-svg", json={"smiles": an["canonical_smiles"], "atom_indices": [0, 1, 2], "color": "cyan"})
    assert r_hl.status_code == 200
    assert "<svg" in r_hl.json()["svg"]

    # Sample HPLC chromatogram -> 4 peaks & Area% ~ 100%
    r_hplc = client.post(
        "/api/mollab/spectra/sample-dataset",
        json={"dataset_id": "sample_hplc_herbicides_csv", "baseline_correct": True, "prominence_pct": 5.0},
    )
    assert r_hplc.status_code == 200
    hplc = r_hplc.json()
    assert hplc["modality"] == "CHROMATOGRAM"
    assert hplc["peak_count"] == 4
    assert abs(sum(p["area_pct"] for p in hplc["peaks"]) - 100.0) < 0.2
    assert all(p["theoretical_plates"] and p["theoretical_plates"] > 100 for p in hplc["peaks"])
    assert hplc["peaks"][1]["resolution_prev"] >= 1.5

    # Sample Aspirin JCAMP-DX IR overlaid with Aspirin SMILES -> high cosine match
    r_ir = client.post(
        "/api/mollab/spectra/sample-dataset",
        json={"dataset_id": "sample_ir_aspirin_jdx", "baseline_correct": True, "prominence_pct": 5.0},
    )
    assert r_ir.status_code == 200
    ir_data = r_ir.json()
    assert ir_data["modality"] == "IR"
    assert ir_data["comparison"]["cosine_similarity_pct"] > 35.0

    # Mystery puzzles & IUPAC guess check
    r_mys = client.get("/api/mollab/spectra/mystery")
    assert r_mys.status_code == 200
    puzzles = r_mys.json()["puzzles"]
    assert len(puzzles) >= 8
    assert "Acetone" not in puzzles[0]["clues"]["formula"]
    r_chk = client.post("/api/mollab/spectra/mystery/check", json={"puzzle_id": "mys_acetone", "guess": "CC(=O)C"})
    assert r_chk.status_code == 200
    assert r_chk.json()["correct"] is True
    assert r_chk.json()["reveal_name"] == "Acetone"

    # Cache stats classify spec_ir: cleanly with Other Cached Payloads == 0
    conn = mollab_db.get_mollab_connection(mol_db)
    try:
        mollab_db.save_cache(conn, "spec_ir:v2:xtb68:CC(C)=O", {"mode_count": 24, "modes": [{"mode_index": 1}]})
    finally:
        conn.close()
    r_cs = client.get("/api/mollab/cache/stats")
    assert r_cs.status_code == 200
    cats = {c["category"]: c["count"] for c in r_cs.json()["categories"]}
    assert cats.get("spectra", 0) >= 1
    assert cats.get("other", 0) == 0

    # Cached quantum IR check
    r_q_cached = client.get("/api/mollab/spectra/quantum-ir/cached?smiles=CC(=O)C")
    assert r_q_cached.status_code == 200
    assert r_q_cached.json()["cached"] is True
