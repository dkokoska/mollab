"""Portable Dossier & Series Pack builder and publication-grade HTML/PDF renderer for MolLab."""

from __future__ import annotations

from datetime import datetime, timezone
import html
import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from rdkit import DataStructs
from rdkit.Chem import Descriptors

from .admet import get_engine_status, predict_admet
from .agro import AGRO_REFERENCE_ACTIVES, compute_agro_profile
from .alerts import list_custom_alerts
from .analytical_tools import compute_hplc_method_scout
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, render_svg, standardize_smiles
from .db import load_cache
from .discovery import get_discovery_run, list_discovery_runs
from .env_fate import assess_environmental_fate
from .external import _library_signature, fetch_pubchem_ghs_hazards
from .gpu_models import get_local_gpu_engines_status
from .hazard_datasets import (
    get_hazard_datasets_status,
    screen_crop_hazard_datasets,
    screen_crop_hazard_summary_batch,
)
from .iuclid import get_compound_experimental_evidence, list_iuclid_dossiers
from .mmp import discover_mmps
from .moa_datasets import list_moa_groups
from .pbpk import simulate_pbpk
from .plant_biokinetics import simulate_plant_biokinetics
from .structure3d import generate_conformers

DEMO_COMPOUNDS: List[Dict[str, Any]] = [
    {
        "project_key": "crop",
        "name": "Mesotrione",
        "domain_profile": "agro_herbicide",
        "smiles": "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
        "notes": "HRAC Group 27 HPPD inhibitor benchmark (acidic triketone with phloem mobility).",
        "tags": ["Herbicide", "HPPD", "Group 27", "Benchmark"],
    },
    {
        "project_key": "crop",
        "name": "2,4-D",
        "domain_profile": "agro_herbicide",
        "smiles": "O=C(O)COc1ccc(Cl)cc1Cl",
        "notes": "HRAC Group 4 synthetic auxin benchmark (carboxylic acid phloem-mobile active).",
        "tags": ["Herbicide", "Auxin", "Group 4", "Benchmark"],
    },
    {
        "project_key": "crop",
        "name": "Azoxystrobin",
        "domain_profile": "agro_fungicide",
        "smiles": "COC=C(C(=O)OC)c1ccccc1Oc1ncnc(Oc2ccccc2C#N)c1",
        "notes": "FRAC Group 11 QoI strobilurin systemic fungicide benchmark.",
        "tags": ["Fungicide", "QoI", "Group 11", "Benchmark"],
    },
    {
        "project_key": "crop",
        "name": "Fluxapyroxad",
        "domain_profile": "agro_fungicide",
        "smiles": "Cn1nc(C(F)F)c(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c1",
        "notes": "FRAC Group 7 SDHI pyrazole-carboxamide fungicide benchmark.",
        "tags": ["Fungicide", "SDHI", "Group 7", "Benchmark"],
    },
    {
        "project_key": "crop",
        "name": "Chlorantraniliprole",
        "domain_profile": "agro_insecticide",
        "smiles": "CNC(=O)c1cc(C)cc(Cl)c1NC(=O)c1cc(Br)nn1-c1ncccc1Cl",
        "notes": "IRAC Group 28 ryanodine receptor modulator insecticide benchmark.",
        "tags": ["Insecticide", "RyR", "Group 28", "Benchmark"],
    },
    {
        "project_key": "pharma",
        "name": "Caffeine",
        "domain_profile": "pharma",
        "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
        "notes": "CNS-penetrant xanthine oral reference standard.",
        "tags": ["Pharma", "CNS", "Benchmark"],
    },
    {
        "project_key": "pharma",
        "name": "Ibuprofen",
        "domain_profile": "pharma",
        "smiles": "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
        "notes": "Acidic NSAID oral pharmacokinetics reference standard.",
        "tags": ["Pharma", "NSAID", "Benchmark"],
    },
]


def _safe_json(raw: Any, fallback: Any) -> Any:
    if not raw:
        return fallback
    if not isinstance(raw, str):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return fallback


import json  # noqa: E402


def _infer_domain_for_entry(name: str, target_name: str, smiles: str) -> str:
    tgt = (target_name or "").strip().lower()
    if tgt in ("agro_herbicide", "agro_fungicide", "agro_insecticide", "pharma", "pharma_cns", "pharma_oncology"):
        return tgt
    for item in DEMO_COMPOUNDS:
        if item["smiles"] == smiles or item["name"].lower() == name.lower():
            return item["domain_profile"]
    for ref in AGRO_REFERENCE_ACTIVES:
        if ref["smiles"] == smiles:
            return ref["domain_profile"]
    return "agro_herbicide"


def _build_explore_demo_bundle(
    conn: sqlite3.Connection,
    profiles: Dict[str, Dict[str, Any]],
    alias_to_canon: Dict[str, str],
    *,
    include_quantum: bool = False,
) -> Dict[str, Any]:
    """Build self-contained showcase datasets for the 4 Explore Chemistry Labs in the standalone demo."""
    from .bench import BENCH_PRESETS, compute_ph_titration
    from .instrument_io import SAMPLE_INSTRUMENT_DATASETS, load_sample_instrument_dataset
    from .physorg import (
        PHYSORG_PRESETS,
        compute_physorg_overview,
        compute_quantum_orbitals,
        compute_torsion_scan,
        get_cached_quantum_orbitals,
    )
    from .reactions import (
        BUILDING_BLOCK_REAGENTS,
        REACTION_PRESETS,
        REACTION_TEMPLATES,
        _REACTION_QUIZZES,
        analyze_functional_groups,
        list_reaction_quizzes,
        simulate_reaction,
    )
    from .spectra import (
        SPECTRA_PRESETS,
        _MYSTERY_DEFINITIONS,
        compute_analytical_bundle,
        compute_quantum_ir,
        get_cached_quantum_ir,
        list_mystery_puzzles,
    )

    def _register_alias(raw_smi: str, canon_smi: str, label: str = "") -> None:
        if raw_smi and raw_smi.strip():
            alias_to_canon[raw_smi.strip()] = canon_smi
        alias_to_canon[canon_smi] = canon_smi
        if label and label.strip():
            alias_to_canon.setdefault(label.strip().lower(), canon_smi)

    # 1. Analytical & Spectra bundles
    spec_bundles: Dict[str, Dict[str, Any]] = {}
    spec_candidates: List[Tuple[str, str]] = [
        (p["smiles"], p["name"]) for p in SPECTRA_PRESETS
    ] + [
        (canon, p.get("name", "")) for canon, p in profiles.items()
    ]
    for smi, nm in spec_candidates:
        try:
            _, canon, _, _ = standardize_smiles(smi)
        except Exception:
            continue
        _register_alias(smi, canon, nm)
        if canon not in spec_bundles:
            try:
                spec_bundles[canon] = compute_analytical_bundle(canon, name=nm or canon)
            except Exception:
                pass

    sample_analyses: Dict[str, Dict[str, Any]] = {}
    for ds in SAMPLE_INSTRUMENT_DATASETS:
        try:
            sample_analyses[ds["id"]] = load_sample_instrument_dataset(
                ds["id"],
                baseline_correct=True,
                prominence_pct=5.0,
                compare_smiles=ds.get("compare_smiles") or None,
            )
        except Exception:
            pass

    mystery_answers: Dict[str, Dict[str, Any]] = {}
    for item in _MYSTERY_DEFINITIONS:
        try:
            tmol, tcanon, _, _ = standardize_smiles(item["smiles"])
            choices_map: List[Dict[str, str]] = []
            for ch in item.get("choices", []):
                try:
                    _, ch_c, _, _ = standardize_smiles(ch["smiles"])
                    choices_map.append({"name": ch["name"], "smiles": ch_c})
                except Exception:
                    pass
            mystery_answers[item["id"]] = {
                "name": item["name"],
                "canonical_smiles": tcanon,
                "svg": render_svg(tmol, width=360, height=230),
                "explanation_plain": item["explanation_plain"],
                "explanation_chemist": item["explanation_chemist"],
                "choices": choices_map,
            }
        except Exception:
            pass

    quantum_ir_map: Dict[str, Dict[str, Any]] = {}
    if include_quantum:
        try:
            qir = get_cached_quantum_ir(conn, "CC(=O)C") or compute_quantum_ir(conn, "CC(=O)C", force=False)
            if isinstance(qir, dict) and qir.get("modes"):
                quantum_ir_map[qir.get("canonical_smiles") or "CC(C)=O"] = qir
        except Exception:
            pass

    # 2. 3D Physical Organic overviews, torsions & orbitals
    phys_overviews: Dict[str, Dict[str, Any]] = {}
    phys_candidates: List[Tuple[str, str]] = [
        (p["smiles"], p["name"]) for p in PHYSORG_PRESETS
    ] + [
        (canon, p.get("name", "")) for canon, p in profiles.items()
    ]
    for smi, nm in phys_candidates:
        try:
            _, canon, _, _ = standardize_smiles(smi)
        except Exception:
            continue
        _register_alias(smi, canon, nm)
        if canon not in phys_overviews:
            try:
                phys_overviews[canon] = compute_physorg_overview(canon, name=nm or canon)
            except Exception:
                pass

    torsions_map: Dict[str, Dict[str, Any]] = {}
    for tors_smi, prefer_biaryl in (("CCCC", False), ("Clc1ccccc1-c1ccccc1Cl", True)):
        try:
            ov = phys_overviews.get(tors_smi) or compute_physorg_overview(tors_smi)
            canon = ov["canonical_smiles"]
            phys_overviews.setdefault(canon, ov)
            bonds = ov.get("rotatable_bonds") or []
            picked = (
                next((b for b in bonds if b.get("is_biaryl")), bonds[0] if bonds else None)
                if prefer_biaryl
                else (bonds[0] if bonds else None)
            )
            if picked and picked.get("dihedral_atoms"):
                torsions_map[canon] = compute_torsion_scan(
                    conn,
                    canon,
                    picked["dihedral_atoms"],
                    refine_xtb=False,
                )
        except Exception:
            pass

    orbitals_map: Dict[str, Dict[str, Any]] = {}
    if include_quantum:
        try:
            orb = get_cached_quantum_orbitals(conn, "C=CC=C") or compute_quantum_orbitals(conn, "C=CC=C", force=False)
            if isinstance(orb, dict) and orb.get("orbitals"):
                orbitals_map[orb.get("canonical_smiles") or "C=CC=C"] = orb
        except Exception:
            pass

    # 3. Reactions & Reactivity IFGs, 20 demos & 14 quizzes
    ifg_map: Dict[str, Dict[str, Any]] = {}
    ifg_candidates: List[Tuple[str, str]] = [
        (canon, p.get("name", "")) for canon, p in profiles.items()
    ] + [
        (p["reactant_a"], p.get("name_a", "")) for p in REACTION_PRESETS
    ]
    for smi, nm in ifg_candidates:
        try:
            _, canon, _, _ = standardize_smiles(smi)
        except Exception:
            continue
        _register_alias(smi, canon, nm)
        if canon not in ifg_map:
            try:
                ifg_map[canon] = analyze_functional_groups(canon, name=nm or canon)
            except Exception:
                pass

    rxn_sims: List[Dict[str, Any]] = []
    for pre in REACTION_PRESETS:
        try:
            _, c_a, _, _ = standardize_smiles(pre["reactant_a"])
            _register_alias(pre["reactant_a"], c_a, pre.get("name_a", ""))
            c_b = ""
            if pre.get("reactant_b"):
                _, c_b, _, _ = standardize_smiles(pre["reactant_b"])
                _register_alias(pre["reactant_b"], c_b, pre.get("name_b", ""))
            sim_res = simulate_reaction(
                conn,
                reactant_a=pre["reactant_a"],
                reactant_b=pre.get("reactant_b", ""),
                name_a=pre.get("name_a", ""),
                name_b=pre.get("name_b", ""),
                reaction_id=pre.get("reaction_id", "auto"),
            )
            rxn_sims.append(
                {
                    "preset_id": pre.get("id") or pre.get("title") or f"rxn_{len(rxn_sims)}",
                    "reactant_a": c_a,
                    "reactant_b": c_b,
                    "raw_a": pre["reactant_a"],
                    "raw_b": pre.get("reactant_b", ""),
                    "reaction_id": pre.get("reaction_id", "auto"),
                    "result": sim_res,
                }
            )
        except Exception:
            pass
    for t in REACTION_TEMPLATES:
        try:
            _, c_a, _, _ = standardize_smiles(t.example_a)
            _register_alias(t.example_a, c_a, t.example_name_a)
            c_b = ""
            if t.example_b:
                _, c_b, _, _ = standardize_smiles(t.example_b)
                _register_alias(t.example_b, c_b, t.example_name_b)
            sim_res = simulate_reaction(
                conn,
                reactant_a=t.example_a,
                reactant_b=t.example_b,
                name_a=t.example_name_a,
                name_b=t.example_name_b,
                reaction_id=t.id,
            )
            rxn_sims.append(
                {
                    "preset_id": f"tpl_{t.id}",
                    "reactant_a": c_a,
                    "reactant_b": c_b,
                    "raw_a": t.example_a,
                    "raw_b": t.example_b,
                    "reaction_id": t.id,
                    "result": sim_res,
                }
            )
        except Exception:
            pass

    quiz_answers: Dict[str, Dict[str, Any]] = {}
    for q in _REACTION_QUIZZES:
        try:
            tmol, tcanon, _, _ = standardize_smiles(q["answer_smiles"])
            choices_map = []
            for ch in q.get("choices", []):
                try:
                    _, ch_c, _, _ = standardize_smiles(ch["smiles"])
                    choices_map.append({"name": ch["name"], "smiles": ch_c})
                except Exception:
                    pass
            quiz_answers[q["id"]] = {
                "answer_name": q["answer_name"],
                "answer_smiles": tcanon,
                "reveal_svg": render_svg(tmol, width=320, height=200),
                "explanation_plain": q["plain"],
                "explanation_chemist": q["chemist"],
                "choices": choices_map,
            }
        except Exception:
            pass

    rxn_templates = [
        {
            "id": t.id,
            "name": t.name,
            "category": t.category,
            "arity": t.arity,
            "conditions": t.conditions,
            "byproduct_label": t.byproduct_label,
            "plain_english": t.plain,
            "chemist_detail": t.chemist,
            "example_a": t.example_a,
            "example_name_a": t.example_name_a,
            "example_b": t.example_b,
            "example_name_b": t.example_name_b,
        }
        for t in REACTION_TEMPLATES
    ]

    # 4. Bench & Equilibria titration seeds + presets
    titration_seeds: Dict[str, Dict[str, Any]] = {}
    bench_candidates: List[Tuple[str, str, Optional[List[float]]]] = [
        (p["smiles"], p["name"], p.get("default_pka_overrides"))
        for p in BENCH_PRESETS.get("titration", [])
    ] + [
        (canon, p.get("name", ""), None) for canon, p in profiles.items()
    ]
    for smi, nm, ovr in bench_candidates:
        try:
            _, canon, _, _ = standardize_smiles(smi)
        except Exception:
            continue
        _register_alias(smi, canon, nm)
        if canon not in titration_seeds:
            try:
                titration_seeds[canon] = compute_ph_titration(
                    canon,
                    name=nm or canon,
                    target_ph=7.4,
                    override_pka=ovr,
                )
            except Exception:
                pass

    return {
        "spectra": {
            "presets": SPECTRA_PRESETS,
            "sample_datasets": SAMPLE_INSTRUMENT_DATASETS,
            "bundles": spec_bundles,
            "sample_analyses": sample_analyses,
            "mystery_puzzles": list_mystery_puzzles(),
            "mystery_answers": mystery_answers,
            "quantum_ir": quantum_ir_map,
        },
        "physorg": {
            "presets": PHYSORG_PRESETS,
            "overviews": phys_overviews,
            "torsions": torsions_map,
            "orbitals": orbitals_map,
        },
        "reactions": {
            "presets": REACTION_PRESETS,
            "reagents": BUILDING_BLOCK_REAGENTS,
            "templates": rxn_templates,
            "functional_groups": ifg_map,
            "simulations": rxn_sims,
            "quizzes": list_reaction_quizzes(),
            "quiz_answers": quiz_answers,
        },
        "bench": {
            "presets": BENCH_PRESETS,
            "titration_seeds": titration_seeds,
        },
    }


def build_portable_pack_data(
    conn: sqlite3.Connection,
    *,
    project_id: Optional[int] = None,
    demo_only: bool = False,
    max_compounds: int = 24,
    fetch_ghs: bool = False,
    pack_title: Optional[str] = None,
    include_explore: bool = True,
    include_explore_quantum: bool = False,
) -> Dict[str, Any]:
    """Build a self-contained portable dossier & series snapshot from SQLite or clean demo fixtures."""
    now_iso = datetime.now(timezone.utc).isoformat()
    cap = max(1, min(60, int(max_compounds or 24)))
    generated_entries: List[Dict[str, Any]] = []
    projects_out: List[Dict[str, Any]] = []

    if demo_only:
        projects_out = [
            {
                "id": 1,
                "name": "Crop Protection Benchmarks",
                "target_name": "agro_herbicide",
                "description": "Flagship HRAC, FRAC, and IRAC agrochemical reference actives.",
                "compound_count": 5,
                "created_at": now_iso,
                "updated_at": now_iso,
            },
            {
                "id": 2,
                "name": "Pharma Reference Standards",
                "target_name": "pharma",
                "description": "Human oral PBPK and CNS/acidic reference molecules.",
                "compound_count": 2,
                "created_at": now_iso,
                "updated_at": now_iso,
            },
        ]
        for idx, item in enumerate(DEMO_COMPOUNDS[:cap], start=1):
            generated_entries.append(
                {
                    "id": idx,
                    "project_id": 1 if item["project_key"] == "crop" else 2,
                    "project_name": (
                        "Crop Protection Benchmarks"
                        if item["project_key"] == "crop"
                        else "Pharma Reference Standards"
                    ),
                    "name": item["name"],
                    "smiles": item["smiles"],
                    "domain_profile": item["domain_profile"],
                    "notes": item["notes"],
                    "tags": item["tags"],
                    "experimental": {},
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
            )
    else:
        proj_rows = conn.execute(
            """
            SELECT p.*, COUNT(c.id) AS compound_count
            FROM mollab_projects p
            LEFT JOIN mollab_compounds c ON c.project_id = p.id
            GROUP BY p.id
            ORDER BY p.id ASC
            """
        ).fetchall()
        proj_by_id: Dict[int, Dict[str, Any]] = {}
        for r in proj_rows:
            if project_id is not None and int(r["id"]) != int(project_id):
                continue
            p_dict = {
                "id": int(r["id"]),
                "name": r["name"],
                "target_name": r["target_name"] or "",
                "description": r["description"] or "",
                "compound_count": int(r["compound_count"] or 0),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            projects_out.append(p_dict)
            proj_by_id[p_dict["id"]] = p_dict

        sql = """
            SELECT c.*, p.name AS project_name, p.target_name AS project_target
            FROM mollab_compounds c
            LEFT JOIN mollab_projects p ON p.id = c.project_id
        """
        args: List[Any] = []
        if project_id is not None:
            sql += " WHERE c.project_id = ?"
            args.append(int(project_id))
        sql += " ORDER BY c.updated_at DESC, c.id DESC"

        db_rows = conn.execute(sql, args).fetchall()
        for r in db_rows:
            p_name = r["project_name"] or ""
            p_tgt = r["project_target"] or ""
            generated_entries.append(
                {
                    "id": int(r["id"]),
                    "project_id": int(r["project_id"]),
                    "project_name": p_name,
                    "name": r["name"],
                    "smiles": r["smiles"],
                    "domain_profile": _infer_domain_for_entry(r["name"], p_tgt, r["canonical_smiles"]),
                    "notes": r["notes"] or "",
                    "tags": _safe_json(r["tags_json"], []),
                    "experimental": _safe_json(r["experimental_json"], {}),
                    "created_at": r["created_at"],
                    "updated_at": r["updated_at"],
                }
            )

        if project_id is None:
            # Ensure flagship crop actives exist for topbar quick-pills unless already covered
            seen_canons = set()
            for ent in generated_entries:
                try:
                    _, c, _, _ = standardize_smiles(ent["smiles"])
                    seen_canons.add(c)
                except Exception:
                    pass
            default_proj_id = projects_out[0]["id"] if projects_out else 1
            default_proj_name = projects_out[0]["name"] if projects_out else "General Discovery"
            if not projects_out:
                projects_out.append(
                    {
                        "id": 1,
                        "name": "General Discovery",
                        "target_name": "agro_herbicide",
                        "description": "Default benchmark collection.",
                        "compound_count": 0,
                        "created_at": now_iso,
                        "updated_at": now_iso,
                    }
                )
            next_synth_id = max([e["id"] for e in generated_entries] + [1000]) + 1
            for item in DEMO_COMPOUNDS[:5]:
                try:
                    _, canon, _, _ = standardize_smiles(item["smiles"])
                except Exception:
                    continue
                if canon not in seen_canons:
                    seen_canons.add(canon)
                    generated_entries.append(
                        {
                            "id": next_synth_id,
                            "project_id": default_proj_id,
                            "project_name": default_proj_name,
                            "name": item["name"],
                            "smiles": canon,
                            "domain_profile": item["domain_profile"],
                            "notes": item["notes"],
                            "tags": item["tags"],
                            "experimental": {},
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        }
                    )
                    next_synth_id += 1

        if not generated_entries:
            return build_portable_pack_data(
                conn,
                demo_only=True,
                max_compounds=cap,
                fetch_ghs=fetch_ghs,
                pack_title=pack_title,
            )

    profiles: Dict[str, Dict[str, Any]] = {}
    ghs_map: Dict[str, Dict[str, Any]] = {}
    crop_hazards_map: Dict[str, Dict[str, Any]] = {}
    hazard_summary_map: Dict[str, Dict[str, Any]] = {}
    cached_panels_map: Dict[str, Dict[str, Any]] = {}
    env_fate_map: Dict[str, Dict[str, Any]] = {}
    oecd_map: Dict[str, Dict[str, Any]] = {}
    epa_ctx_map: Dict[str, Dict[str, Any]] = {}
    exp_evidence_map: Dict[str, Dict[str, Any]] = {}
    plant_bk_map: Dict[str, Dict[str, Any]] = {}
    analytical_scout_map: Dict[str, Dict[str, Any]] = {}
    domain_profiles_map: Dict[str, str] = {}
    conformers_map: Dict[str, Dict[str, Any]] = {}
    baseline_pbpk_map: Dict[str, Dict[str, Any]] = {}
    fp_map: Dict[str, Any] = {}
    alias_to_canon: Dict[str, str] = {}
    compare_seed_list: List[Dict[str, Any]] = []
    compounds_seed: List[Dict[str, Any]] = []

    try:
        lib_sig = _library_signature(conn) if not demo_only else None
    except Exception:
        lib_sig = None

    for ent in generated_entries:
        if len(profiles) >= cap:
            break
        try:
            prof = compute_full_rdkit_profile(
                ent["smiles"],
                name=ent["name"],
                conn=conn,
                domain_profile=ent["domain_profile"],
            )
        except ValueError:
            continue

        mol = prof.pop("mol")
        canon = prof["canonical_smiles"]
        alias_to_canon[ent["smiles"].strip()] = canon
        alias_to_canon[canon] = canon
        alias_to_canon[ent["name"].strip().lower()] = canon

        if canon not in profiles:
            morgan_fp, _ = compute_morgan_and_maccs(mol)
            fp_map[canon] = morgan_fp

            admet_block = predict_admet(conn, canon, prof, force=False)
            prof["admet"] = admet_block
            prof["agro"] = compute_agro_profile(prof, (admet_block or {}).get("raw"))
            profiles[canon] = prof
            domain_profiles_map[canon] = str(ent.get("domain_profile") or "agro_herbicide")

            try:
                exact_mass = float(Descriptors.ExactMolWt(mol))
                hplc_scout = compute_hplc_method_scout(
                    canon,
                    name=prof["name"],
                    domain_profile=domain_profiles_map[canon],
                )
                analytical_scout_map[canon] = {
                    "exact_mass": round(exact_mass, 5),
                    "mh_pos": round(exact_mass + 1.007276467, 5),
                    "mh_neg": round(exact_mass - 1.007276467, 5),
                    "mode": hplc_scout.get("mode"),
                    "column": hplc_scout.get("column"),
                    "recommended_ph": hplc_scout.get("recommended_ph"),
                    "ionization_polarity": hplc_scout.get("ionization_polarity"),
                    "uv_wavelength_nm": hplc_scout.get("uv_wavelength_nm"),
                    "domain_qc_title": hplc_scout.get("domain_qc_title"),
                    "domain_qc_lead": (hplc_scout.get("domain_qc_notes") or [""])[0],
                }
            except Exception:
                pass

            try:
                hz = screen_crop_hazard_datasets(conn, smiles=canon, top_k=5)
            except Exception:
                hz = None
            if hz:
                crop_hazards_map[canon] = hz

            try:
                hz_sum = screen_crop_hazard_summary_batch(conn, [canon]).get(canon)
            except Exception:
                hz_sum = None
            if hz_sum:
                hazard_summary_map[canon] = hz_sum

            inchikey = prof.get("inchikey") or ""
            ghs_payload: Optional[Dict[str, Any]] = None
            if fetch_ghs:
                try:
                    ghs_payload = fetch_pubchem_ghs_hazards(conn, canon, force=False)
                except Exception:
                    ghs_payload = None
            elif inchikey:
                cached_ghs = load_cache(conn, f"ghs:v1:{inchikey}", ttl_seconds=0)
                if isinstance(cached_ghs, dict) and "inchikey" in cached_ghs:
                    ghs_payload = {**cached_ghs, "cached": True}
            if ghs_payload is None:
                ghs_payload = {
                    "found": False,
                    "inchikey": inchikey,
                    "cid": None,
                    "source_url": None,
                    "signal_word": None,
                    "pictograms": [],
                    "h_statements": [],
                    "cached": True,
                    "error": None,
                }
            ghs_map[canon] = ghs_payload

            ra_payload = None
            ra_wrap = load_cache(conn, f"ra:v1:latest:{canon}", ttl_seconds=0)
            if isinstance(ra_wrap, dict) and (lib_sig is None or ra_wrap.get("lib_sig") == lib_sig):
                inner = ra_wrap.get("payload")
                if isinstance(inner, dict) and "analogs" in inner:
                    ra_payload = {**inner, "cached": True}

            ai_payload = None
            ai_cached = load_cache(conn, f"ai_opt:v2:latest:{canon}", ttl_seconds=0)
            if isinstance(ai_cached, dict) and ai_cached.get("proposals") is not None:
                ai_payload = {**ai_cached, "cached": True}

            metab_payload = None
            metab_cached = load_cache(conn, f"metab:v1:latest:{canon}", ttl_seconds=0)
            if isinstance(metab_cached, dict) and "metabolites" in metab_cached:
                metab_payload = {**metab_cached, "cached": True}

            tx_payload = None
            tx_cached = load_cache(conn, f"txgemma_cons:v2:latest:{canon}", ttl_seconds=0)
            if isinstance(tx_cached, dict) and "comparisons" in tx_cached:
                tx_payload = {**tx_cached, "cached": True}

            cg_payload = None
            cg_cached = load_cache(conn, f"cellgemma:v2:latest:{canon}", ttl_seconds=0)
            if isinstance(cg_cached, dict) and "pathways" in cg_cached:
                cg_payload = {**cg_cached, "cached": True}

            env_payload = None
            env_cached = load_cache(conn, f"env_fate:v1:latest:{canon}", ttl_seconds=0)
            if isinstance(env_cached, dict) and "degradates" in env_cached and "jurisdictions" in env_cached:
                env_payload = {**env_cached, "cached": True}
            else:
                try:
                    env_payload = assess_environmental_fate(
                        conn,
                        smiles=canon,
                        domain_profile=ent["domain_profile"],
                        include_admet=False,
                        max_degradates=8,
                    )
                except Exception:
                    env_payload = None
            if env_payload is not None:
                env_fate_map[canon] = env_payload

            oecd_payload = None
            oecd_cached = (
                load_cache(conn, f"oecd:v2:latest:{canon}", ttl_seconds=0)
                or load_cache(conn, f"oecd:v1:latest:{canon}", ttl_seconds=0)
            )
            if isinstance(oecd_cached, dict) and oecd_cached.get("source") == "live_webapi":
                oecd_payload = {**oecd_cached, "cached": True}
                oecd_map[canon] = oecd_payload

            epa_ctx_cached = load_cache(conn, f"epa_ctx:v1:{canon}", ttl_seconds=0)
            if isinstance(epa_ctx_cached, dict) and epa_ctx_cached.get("found"):
                epa_ctx_map[canon] = {**epa_ctx_cached, "cached": True}

            try:
                exp_ev = get_compound_experimental_evidence(conn, canon, include_live_oecd=False)
            except Exception:
                exp_ev = None
            if exp_ev is not None:
                exp_evidence_map[canon] = exp_ev

            if str(ent.get("domain_profile") or "").startswith("agro_"):
                try:
                    pbk = simulate_plant_biokinetics(
                        {
                            "smiles": canon,
                            "name": prof["name"],
                            "application_mode": "foliar_spray",
                            "rate_g_ha": 100.0,
                        },
                        profile=prof,
                    )
                    pbk_sum = pbk.get("summary") or {}
                    pbk_drv = pbk.get("drivers") or {}
                    plant_bk_map[canon] = {
                        "translocation_class": pbk_sum.get("translocation_class") or pbk.get("translocation_class") or "",
                        "tscf": pbk_drv.get("tscf"),
                        "kleier_phloem_index": pbk_drv.get("kleier_phloem_index"),
                        "foliar_uptake_pct": pbk_sum.get("foliar_uptake_pct"),
                        "rainfast_hr": pbk_sum.get("rainfast_hr"),
                    }
                except Exception:
                    pass

            cached_panels_map[canon] = {
                "canonical_smiles": canon,
                "read_across": ra_payload,
                "copilot": ai_payload,
                "metabolites": metab_payload,
                "txgemma": tx_payload,
                "cellgemma": cg_payload,
                "env_fate": env_payload,
                "oecd": oecd_payload,
            }

            try:
                conformers_map[canon] = generate_conformers(canon, num_confs=3)
            except Exception:
                pass

            try:
                pbpk_res = simulate_pbpk(
                    {"dose_mg": 100.0, "route": "oral", "sim_hours": 24.0, "use_admet_priors": True},
                    prof,
                    (admet_block or {}).get("pbpk_priors"),
                )
                baseline_pbpk_map[canon] = {
                    "nca": pbpk_res["nca"],
                    "inputs_used": pbpk_res["inputs_used"],
                }
            except Exception:
                pass

            d = prof["descriptors"]
            compare_seed_list.append(
                {
                    "name": prof["name"],
                    "canonical_smiles": canon,
                    "mw": d["mw"],
                    "clogp": d["clogp"],
                    "tpsa": d["tpsa"],
                    "qed": d["qed"],
                    "herg_prob": ((admet_block or {}).get("raw") or {}).get("hERG"),
                    "dili_prob": ((admet_block or {}).get("raw") or {}).get("DILI"),
                    "pbpk_bioavail_pct": (baseline_pbpk_map.get(canon) or {}).get("nca", {}).get("bioavailability_pct"),
                }
            )

        d_p = profiles[canon]["descriptors"]
        pbpk_nca = (baseline_pbpk_map.get(canon) or {}).get("nca") or {}
        compounds_seed.append(
            {
                "id": ent["id"],
                "project_id": ent["project_id"],
                "project_name": ent["project_name"],
                "name": ent["name"],
                "smiles": ent["smiles"],
                "canonical_smiles": canon,
                "inchikey": prof["inchikey"],
                "formula": prof["formula"],
                "mw": d_p["mw"],
                "clogp": d_p["clogp"],
                "tpsa": d_p["tpsa"],
                "qed": d_p["qed"],
                "sa_score": d_p["sa_score"],
                "pains_count": sum(1 for a in prof["alerts"] if a.get("catalog") == "PAINS"),
                "pbpk_summary": {
                    "cmax_ng_ml": pbpk_nca.get("cmax_ng_ml"),
                    "half_life_hr": pbpk_nca.get("half_life_hr"),
                    "bioavailability_pct": pbpk_nca.get("bioavailability_pct"),
                },
                "experimental": ent.get("experimental") or {},
                "notes": ent.get("notes") or "",
                "tags": ent.get("tags") or [],
                "created_at": ent.get("created_at") or now_iso,
                "updated_at": ent.get("updated_at") or now_iso,
            }
        )

    # Recompute project compound counts cleanly
    counts_by_proj: Dict[int, int] = {}
    for c in compounds_seed:
        pid = int(c["project_id"])
        counts_by_proj[pid] = counts_by_proj.get(pid, 0) + 1
    for p in projects_out:
        p["compound_count"] = counts_by_proj.get(int(p["id"]), 0)

    # Pairwise Morgan Tanimoto matrix
    canon_keys = list(profiles.keys())
    tanimoto_matrix: Dict[str, Dict[str, float]] = {k: {} for k in canon_keys}
    for i, smi_a in enumerate(canon_keys):
        tanimoto_matrix[smi_a][smi_a] = 1.0
        fp_a = fp_map.get(smi_a)
        for j in range(i + 1, len(canon_keys)):
            smi_b = canon_keys[j]
            fp_b = fp_map.get(smi_b)
            sim = round(float(DataStructs.TanimotoSimilarity(fp_a, fp_b)), 3) if (fp_a and fp_b) else 0.0
            tanimoto_matrix[smi_a][smi_b] = sim
            tanimoto_matrix[smi_b][smi_a] = sim

    try:
        mmps = discover_mmps(compare_seed_list) if len(compare_seed_list) >= 2 else []
    except Exception:
        mmps = []

    discovery_runs: List[Dict[str, Any]] = []
    if demo_only:
        from pathlib import Path as _TmpPath
        import tempfile
        from .db import get_mollab_connection, init_mollab_db
        from .discovery import run_wide_net_screen

        try:
            with tempfile.TemporaryDirectory(prefix="mollab_demo_disc_") as tmp_dir:
                tmp_db = _TmpPath(tmp_dir) / "demo_disc.db"
                init_mollab_db(tmp_db)
                tmp_conn = get_mollab_connection(tmp_db)
                try:
                    agro_run = run_wide_net_screen(
                        tmp_conn,
                        run_name="Crop Protection · Herbicide Benchmark Screen",
                        domain_profile="agro_herbicide",
                        include_starter_library=True,
                        reference_smiles="CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                        use_3d_usrcat=True,
                        run_admet=False,
                        top_n=12,
                    )
                    agro_run["id"] = 1
                    pharma_run = run_wide_net_screen(
                        tmp_conn,
                        run_name="Human Pharma · Oral Lead-Like Screen",
                        domain_profile="pharma",
                        include_starter_library=True,
                        reference_smiles="CC(C)Cc1ccc(C(C)C(=O)O)cc1",
                        use_3d_usrcat=True,
                        run_admet=False,
                        top_n=12,
                    )
                    pharma_run["id"] = 2
                    discovery_runs = [agro_run, pharma_run]
                finally:
                    tmp_conn.close()
        except Exception as exc:
            print(f"[dossier_pack] demo discovery seed skipped: {exc}")
            discovery_runs = []
    else:
        try:
            for summ in list_discovery_runs(conn, limit=3):
                full_run = get_discovery_run(conn, summ["id"])
                if full_run:
                    discovery_runs.append(full_run)
        except Exception:
            discovery_runs = []

    try:
        custom_alerts = [] if demo_only else list_custom_alerts(conn)
    except Exception:
        custom_alerts = []

    try:
        moa_groups = list_moa_groups(conn)
    except Exception:
        moa_groups = []

    try:
        datasets_status = get_hazard_datasets_status(conn)
    except Exception:
        datasets_status = None

    try:
        iuclid_dossier_count = 0 if demo_only else len(list_iuclid_dossiers(conn))
    except Exception:
        iuclid_dossier_count = 0

    resolved_title = pack_title or (
        "MolLab Benchmark Reference Dossier"
        if demo_only
        else (
            f"MolLab Campaign Dossier — {projects_out[0]['name']}"
            if project_id is not None and projects_out
            else "MolLab Campaign & Ecotox Dossier Pack"
        )
    )

    explore_bundle = (
        _build_explore_demo_bundle(
            conn,
            profiles,
            alias_to_canon,
            include_quantum=include_explore_quantum,
        )
        if include_explore
        else None
    )

    return {
        "meta": {
            "title": resolved_title,
            "generated_at": now_iso,
            "demo_only": demo_only,
            "compound_count": len(profiles),
            "project_count": len(projects_out),
            "discovery_run_count": len(discovery_runs),
            "iuclid_dossier_count": iuclid_dossier_count,
            "oecd_cached_count": len(oecd_map),
        },
        "engine_status": get_engine_status(),
        "gpu_status": get_local_gpu_engines_status(),
        "datasets_status": datasets_status,
        "moa_groups": moa_groups,
        "profiles": profiles,
        "ghs": ghs_map,
        "crop_hazards": crop_hazards_map,
        "hazard_summaries": hazard_summary_map,
        "cached_panels": cached_panels_map,
        "env_fate": env_fate_map,
        "oecd": oecd_map,
        "epa_ctx": epa_ctx_map,
        "experimental_evidence": exp_evidence_map,
        "plant_biokinetics": plant_bk_map,
        "analytical_scout": analytical_scout_map,
        "domain_profiles": domain_profiles_map,
        "conformers": conformers_map,
        "baseline_pbpk": baseline_pbpk_map,
        "tanimoto_matrix": tanimoto_matrix,
        "mmps": mmps,
        "alias_to_canon": alias_to_canon,
        "explore": explore_bundle,
        "quick_picks": [
            {
                "name": profiles[c]["name"],
                "smiles": c,
                "formula": profiles[c]["formula"],
                "domain_profile": _infer_domain_for_entry(profiles[c]["name"], "", c),
            }
            for c in canon_keys
        ],
        "seed": {
            "projects": projects_out,
            "compounds": compounds_seed,
            "custom_alerts": custom_alerts,
            "discovery_runs": discovery_runs,
        },
    }


def _truncate_words(text: Any, max_len: int) -> str:
    """Truncate text cleanly at a word boundary without chopping words mid-token."""
    clean = " ".join(str(text or "").split()).strip()
    if len(clean) <= max_len:
        return clean
    if max_len <= 1:
        return clean[:max_len]
    cut = clean[: max_len - 1].rstrip()
    if clean[max_len - 1] not in (" ", "\t") and " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    cut = cut.rstrip(" ,;:-·(")
    return f"{cut}…" if cut else f"{clean[: max_len - 1]}…"


def _render_pareto_svg(profiles: List[Dict[str, Any]]) -> str:
    """Render an inline light-mode SVG scatter plot of cLogP vs TPSA with Tice & BOILED-Egg envelopes."""
    w, h = 760, 320
    pad_l, pad_r, pad_t, pad_b = 58, 28, 28, 44
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b

    xs = [float(p["descriptors"]["clogp"]) for p in profiles] or [0.0]
    ys = [float(p["descriptors"]["tpsa"]) for p in profiles] or [40.0]
    x_min = min(-1.5, min(xs) - 0.8)
    x_max = max(6.0, max(xs) + 0.8)
    y_min = 0.0
    y_max = max(160.0, max(ys) + 18.0)

    def sx(val: float) -> float:
        return pad_l + ((val - x_min) / max(1e-6, x_max - x_min)) * plot_w

    def sy(val: float) -> float:
        return pad_t + plot_h - ((val - y_min) / max(1e-6, y_max - y_min)) * plot_h

    # Tice Herbicide window box: cLogP <= 3.5 (and >= -1), TPSA 50..105 A^2 roughly
    box_x1 = max(pad_l, sx(-0.5))
    box_x2 = min(pad_l + plot_w, sx(3.5))
    box_y1 = max(pad_t, sy(105.0))
    box_y2 = min(pad_t + plot_h, sy(40.0))

    grid_lines = []
    for tick in range(-1, 7):
        if x_min <= tick <= x_max:
            gx = sx(float(tick))
            grid_lines.append(
                f'<line x1="{gx:.1f}" y1="{pad_t}" x2="{gx:.1f}" y2="{pad_t + plot_h}" stroke="#e2e8f0" stroke-width="1"/>'
                f'<text x="{gx:.1f}" y="{pad_t + plot_h + 16}" text-anchor="middle" font-size="10" fill="#64748b">{tick}</text>'
            )
    for ytick in (0, 40, 80, 120, 160):
        if y_min <= ytick <= y_max:
            gy = sy(float(ytick))
            grid_lines.append(
                f'<line x1="{pad_l}" y1="{gy:.1f}" x2="{pad_l + plot_w}" y2="{gy:.1f}" stroke="#e2e8f0" stroke-width="1"/>'
                f'<text x="{pad_l - 8}" y="{gy + 3:.1f}" text-anchor="end" font-size="10" fill="#64748b">{ytick}</text>'
            )

    points = []
    for idx, prof in enumerate(profiles):
        d = prof["descriptors"]
        cx = sx(float(d["clogp"]))
        cy = sy(float(d["tpsa"]))
        n_alerts = len(prof.get("alerts") or [])
        color = "#059669" if n_alerts == 0 else ("#d97706" if n_alerts <= 2 else "#dc2626")
        lbl = html.escape(_truncate_words(prof["name"], 24))
        dy_off = -9 if idx % 2 == 0 else 14
        anchor = "end" if cx > (pad_l + plot_w - 90) else "start"
        dx_off = -7 if anchor == "end" else 7
        points.append(
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5.5" fill="{color}" stroke="#ffffff" stroke-width="1.5"/>'
            f'<text x="{cx + dx_off:.1f}" y="{cy + dy_off:.1f}" text-anchor="{anchor}" font-size="10.5" font-weight="600" fill="#0f172a">{lbl}</text>'
        )

    return (
        f'<svg viewBox="0 0 {w} {h}" width="100%" style="max-width:{w}px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;">'
        f'<rect x="{box_x1:.1f}" y="{box_y1:.1f}" width="{max(0.0, box_x2 - box_x1):.1f}" height="{max(0.0, box_y2 - box_y1):.1f}" fill="#ecfdf5" stroke="#6ee7b7" stroke-dasharray="4 3"/>'
        f'<text x="{box_x1 + 6:.1f}" y="{box_y1 + 13:.1f}" font-size="9.5" font-weight="600" fill="#047857">Systemic Agro / Drug-Like Window (cLogP &lt;= 3.5, TPSA 40–105 Å²)</text>'
        + "".join(grid_lines)
        + f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="none" stroke="#94a3b8" stroke-width="1"/>'
        + "".join(points)
        + f'<text x="{pad_l + plot_w / 2:.1f}" y="{h - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="#334155">Lipophilicity (cLogP)</text>'
        + f'<text x="16" y="{pad_t + plot_h / 2:.1f}" text-anchor="middle" font-size="11" font-weight="600" fill="#334155" transform="rotate(-90 16 {pad_t + plot_h / 2:.1f})">Polar Surface Area (TPSA Å²)</text>'
        + "</svg>"
    )


def _parse_dmta_from_notes_and_tags(
    notes: str,
    tags: List[str],
) -> Tuple[Optional[str], str]:
    status_map = {
        "lead": "lead",
        "follow-up": "followup",
        "followup": "followup",
        "synthesize": "synthesize",
        "dropped": "dropped",
    }
    clean_notes = (notes or "").strip()
    detected: Optional[str] = None
    m = re.match(r"^\s*\[DMTA:\s*([A-Za-z-]+)\]\s*(.*)$", clean_notes, flags=re.IGNORECASE)
    if m:
        detected = status_map.get(m.group(1).strip().lower())
        clean_notes = (m.group(2) or "").strip()
    if not detected:
        for tg in tags or []:
            t_low = str(tg or "").strip().lower()
            if t_low.startswith("dmta:"):
                detected = status_map.get(t_low.split(":", 1)[1].strip())
                if detected:
                    break
    return detected, clean_notes


def render_dossier_pack_html(pack: Dict[str, Any]) -> str:
    """Render a publication-grade light-mode HTML/PDF executive dossier from a portable pack."""
    esc = html.escape
    meta = pack.get("meta") or {}
    profiles_dict: Dict[str, Dict[str, Any]] = pack.get("profiles") or {}
    profiles_list = list(profiles_dict.values())
    hz_summaries: Dict[str, Dict[str, Any]] = pack.get("hazard_summaries") or {}
    crop_hazards: Dict[str, Dict[str, Any]] = pack.get("crop_hazards") or {}
    ghs_map: Dict[str, Dict[str, Any]] = pack.get("ghs") or {}
    pbpk_map: Dict[str, Dict[str, Any]] = pack.get("baseline_pbpk") or {}
    env_fate_map: Dict[str, Dict[str, Any]] = pack.get("env_fate") or {}
    oecd_map: Dict[str, Dict[str, Any]] = pack.get("oecd") or {}
    epa_ctx_map: Dict[str, Dict[str, Any]] = pack.get("epa_ctx") or {}
    exp_ev_map: Dict[str, Dict[str, Any]] = pack.get("experimental_evidence") or {}
    plant_bk_map: Dict[str, Dict[str, Any]] = pack.get("plant_biokinetics") or {}
    analytical_scout_map: Dict[str, Dict[str, Any]] = pack.get("analytical_scout") or {}
    domain_profiles_map: Dict[str, str] = pack.get("domain_profiles") or {}
    mmps_list: List[Dict[str, Any]] = pack.get("mmps") or []
    seed_compounds: List[Dict[str, Any]] = (pack.get("seed") or {}).get("compounds") or []
    seed_meta_by_smiles: Dict[str, Dict[str, Any]] = {}
    for sc in seed_compounds:
        s_key = str(sc.get("canonical_smiles") or sc.get("smiles") or "").strip()
        if s_key and s_key not in seed_meta_by_smiles:
            seed_meta_by_smiles[s_key] = sc
    discovery_runs: List[Dict[str, Any]] = (pack.get("seed") or {}).get("discovery_runs") or []

    gen_at = str(meta.get("generated_at") or datetime.now(timezone.utc).isoformat())[:19].replace("T", " ") + " UTC"
    pareto_svg = _render_pareto_svg(profiles_list)

    def _provenance_badge_html(ev_badge: str, is_exp: bool) -> str:
        up = (ev_badge or "").upper()
        if not is_exp or "QSAR" in up or "CALC" in up or "IN SILICO" in up:
            return f'<span class="badge qsar">{esc(ev_badge or "IN SILICO / CALC")}</span>'
        if "IUCLID" in up:
            return f'<span class="badge exp-iuclid">{esc(ev_badge)}</span>'
        if "WET-LAB" in up:
            return f'<span class="badge exp-wetlab">{esc(ev_badge)}</span>'
        return f'<span class="badge exp-oecd">{esc(ev_badge or "EXPERIMENTAL")}</span>'

    matrix_rows: List[str] = []
    dossier_cards: List[str] = []

    for prof in profiles_list:
        canon = prof["canonical_smiles"]
        d = prof["descriptors"]
        agro = prof.get("agro") or {}
        hz_sum = hz_summaries.get(canon) or {}
        hz_full = crop_hazards.get(canon) or {}
        ghs = ghs_map.get(canon) or {}
        nca = (pbpk_map.get(canon) or {}).get("nca") or {}
        ef = env_fate_map.get(canon) or {}
        oecd = oecd_map.get(canon) or {}
        epa_ctx = epa_ctx_map.get(canon) or {}
        exp_ev = exp_ev_map.get(canon) or {}
        plant_bk = plant_bk_map.get(canon) or {}
        an_scout = analytical_scout_map.get(canon) or {}
        dom_prof = str(domain_profiles_map.get(canon) or _infer_domain_for_entry(prof["name"], "", canon))
        is_pharma = dom_prof.startswith("pharma")

        moa_pred = hz_full.get("moa_prediction") or {}
        moa_exact = moa_pred.get("exact_match") or {}
        if moa_exact:
            moa_label = f"{moa_exact.get('code_display', '')} ({moa_exact.get('moa_label', '')})"
        elif moa_pred.get("predicted_code"):
            moa_label = f"{moa_pred.get('predicted_code', '')} ({moa_pred.get('predicted_moa_label', '')})"
        else:
            moa_label = "—"
        bee_risk = hz_sum.get("bee_tox_risk") or (hz_full.get("bee_toxicity") or {}).get("risk_level") or "—"
        reg_flag = hz_sum.get("regulatory_flag") or (
            "Flagged" if (hz_full.get("efsa_regulatory") or {}).get("banned_or_flagged_proximity") else "Clean"
        )
        aq_min = hz_sum.get("min_aquatic_mg_l")
        aq_str = f"{aq_min:.2f}\u00a0mg/L" if isinstance(aq_min, (int, float)) else (hz_sum.get("aquatic_ecotox_level") or "—")
        tice_pass = agro.get("tice_herbicide_pass")
        rule_badge = (
            '<span class="badge pass">Tice Pass</span>'
            if tice_pass is True
            else ('<span class="badge warn">Tice Flag</span>' if tice_pass is False else '<span class="badge">Lipinski ' + str(4 - int((prof.get("rules") or {}).get("lipinski_violations", 0))) + "/4</span>")
        )
        pbpk_f = f"{nca['bioavailability_pct']}%" if nca.get("bioavailability_pct") is not None else "—"
        pbpk_t12 = f"{nca['half_life_hr']}\u00a0h" if nca.get("half_life_hr") is not None else "—"

        gus_val = (ef.get("exposure") or {}).get("gus_at_ph")
        pmt_str = ef.get("pmt_status") or "—"
        gus_pmt_str = f"GUS {gus_val} · {pmt_str}" if gus_val is not None else pmt_str

        exp_cnt = int(exp_ev.get("experimental_count") or 0)
        basis_badge = (
            f'<span class="badge exp-iuclid">Exp ({exp_cnt}) + In Silico</span>'
            if exp_cnt > 0
            else '<span class="badge pred">In Silico Only</span>'
        )
        plant_mob_label = plant_bk.get("translocation_class") or agro.get("mobility_class") or ""
        pk_cell = (
            f"{esc(plant_mob_label)}<br/><span class='muted nowrap'>Oral F {esc(pbpk_f)} / {esc(pbpk_t12)}</span>"
            if plant_mob_label
            else f"<span class='nowrap'>{esc(pbpk_f)} / {esc(pbpk_t12)}</span>"
        )

        matrix_rows.append(
            f"<tr>"
            f'<td class="thumb-cell">{prof.get("svg") or ""}</td>'
            f'<td><strong>{esc(prof["name"])}</strong><br/><span class="muted mono">{esc(prof["formula"])}</span></td>'
            f'<td class="nowrap">{d["mw"]}</td>'
            f'<td class="nowrap">{d["clogp"]}</td>'
            f'<td class="nowrap">{d["tpsa"]}</td>'
            f"<td>{rule_badge}</td>"
            f'<td class="small">{esc(moa_label)}</td>'
            f'<td class="small">{esc(str(bee_risk))} / {esc(aq_str)}</td>'
            f'<td class="small">{esc(gus_pmt_str)}</td>'
            f'<td class="small">{esc(str(reg_flag))}</td>'
            f'<td class="small">{pk_cell}</td>'
            f'<td class="small">{basis_badge}</td>'
            f"</tr>"
        )

        alerts_list = prof.get("alerts") or []
        alerts_html = (
            '<ul class="alert-list">'
            + "".join(
                f'<li><strong>{esc(a.get("catalog", ""))}</strong> ({esc(a.get("severity", "info"))}): {esc(a.get("description", ""))}</li>'
                for a in alerts_list[:6]
            )
            + "</ul>"
            if alerts_list
            else '<div class="muted small">No PAINS, Brenk, or agrochemical structural alerts triggered.</div>'
        )
        ghs_str = (
            f"{esc(ghs.get('signal_word') or 'Listed')} ({len(ghs.get('h_statements') or [])} H-statements)"
            if ghs.get("found")
            else "Not cached"
        )

        # Section A: ADMET-AI 6-axis + clinical alerts
        admet_blk = prof.get("admet") or {}
        admet_sum = admet_blk.get("summary") or {}
        admet_raw = admet_blk.get("raw") or {}
        admet_html = ""
        if admet_sum or admet_raw:
            axes_parts = [
                f"{lbl}: <strong>{admet_sum[key]}</strong>/100"
                for key, lbl in (
                    ("absorption_score", "Abs"),
                    ("cns_score", "CNS"),
                    ("cyp_safety_score", "CYP"),
                    ("clearance_score", "Clear"),
                    ("tox_safety_score", "Tox"),
                    ("druglike_score", "DrugLike"),
                )
                if admet_sum.get(key) is not None
            ]
            tox_parts = [
                f"{lbl} {round(float(admet_raw[k]) * 100)}%"
                for k, lbl in (
                    ("hERG", "hERG"),
                    ("DILI", "DILI"),
                    ("AMES", "AMES"),
                    ("Carcinogens_Lagunin", "Carc"),
                    ("ClinTox", "ClinTox"),
                )
                if isinstance(admet_raw.get(k), (int, float))
            ]
            admet_html = (
                f'<div class="sub-box"><span class="badge pred">IN SILICO · ADMET-AI</span> '
                + (" · ".join(axes_parts) if axes_parts else "")
                + (f'<br/><span class="muted small">Key Risk Probabilities: {", ".join(tox_parts)}</span>' if tox_parts else "")
                + "</div>"
            )

        # Section B: Environmental Fate & Plant Biokinetics
        env_html = ""
        if ef:
            ef_exp = ef.get("exposure") or {}
            jur_badges = "".join(
                f'<span class="badge {"warn" if "fail" in str(j.get("verdict", "")).lower() or "cut-off" in str(j.get("verdict", "")).lower() or "high" in str(j.get("verdict", "")).lower() else "pass"}">{esc(str(j.get("jurisdiction", "")))}: {esc(str(j.get("verdict", "")))}</span> '
                for j in (ef.get("jurisdictions") or [])[:5]
            )
            traps_n = int(ef.get("degradate_trap_count") or 0)
            degs_list = ef.get("degradates") or []
            degs_n = len(degs_list)
            trap_degs = [dg for dg in degs_list if dg.get("worse_than_parent")][:3]
            trap_html = ""
            if trap_degs:
                t_parts = [
                    f"{esc(_truncate_words(str(dg.get('name') or dg.get('pathway') or 'Degradate'), 48))} ({esc(str(dg.get('pathway') or 'env'))})"
                    for dg in trap_degs
                ]
                trap_html = f'<div class="small" style="margin-top:3px;color:#991b1b;"><strong>Trap Degradates:</strong> {" · ".join(t_parts)}</div>'
            pbk_line = ""
            if plant_bk:
                pbk_line = (
                    f'<div class="small" style="margin-top:4px;"><strong>Plant Biokinetics (Foliar):</strong> '
                    f'{esc(str(plant_bk.get("translocation_class") or "—"))} · '
                    f'Briggs TSCF {plant_bk.get("tscf", "—")} · Kleier Phloem {plant_bk.get("kleier_phloem_index", "—")} · '
                    f'Foliar Uptake {plant_bk.get("foliar_uptake_pct", "—")}%</div>'
                )
            env_html = (
                f'<div class="sub-box">'
                f'<span class="badge pred">IN SILICO · ENV FATE &amp; REG</span> '
                f'Soil DT50 <strong>{ef.get("soil_dt50_days", "—")}\u00a0d</strong> ({esc(str(ef.get("persistence_class", "")))}) · '
                f'log Koc(pH\u00a0{ef_exp.get("soil_ph", 6.5)}) <strong>{ef_exp.get("log_koc_at_ph", "—")}</strong> · '
                f'GUS <strong>{ef_exp.get("gus_at_ph", "—")}</strong> ({esc(str(ef_exp.get("gus_class_at_ph", "")))}) · '
                f'PMT: <strong>{esc(str(ef.get("pmt_status", "—")))}</strong> · '
                f'Degradates: {degs_n} ({traps_n} traps)'
                f'{trap_html}'
                f'<div style="margin-top:4px;">{jur_badges}</div>'
                f'{pbk_line}'
                f'</div>'
            )

        # Section B2: EMA 2024 ERA (Pharma lens)
        ema_html = ""
        ema_blk = ef.get("ema_era") if ef else None
        if is_pharma and isinstance(ema_blk, dict):
            req_studies = ema_blk.get("required_oecd_studies") or []
            study_str = (
                f'<div class="small" style="margin-top:3px;"><strong>Required OECD Studies:</strong> {esc(", ".join(str(s) for s in req_studies))}</div>'
                if req_studies
                else ""
            )
            pbt_badge = ' <span class="badge warn">PBT Trigger (cLogP &gt; 4.5)</span>' if ema_blk.get("pbt_screen_triggered") else ""
            rq_sed_val = ema_blk.get("rq_sed")
            pec_gw_val = ema_blk.get("pec_gw_ug_l")
            ema_html = (
                f'<div class="sub-box">'
                f'<span class="badge oecd">IN SILICO · EMA 2024 ERA</span> '
                f'<strong>{esc(str(ema_blk.get("phase_label") or ""))}</strong>{pbt_badge} · '
                f'PEC<sub>sw</sub> <strong>{ema_blk.get("pec_sw_ug_l", "—")}\u00a0µg/L</strong> · '
                f'STP Removal {ema_blk.get("stp_removal_pct", "—")}% · '
                f'Refined PEC/PNEC <strong>{ema_blk.get("rq_refined", "—")}</strong>'
                + (f' · Sed EqP RQ <strong>{rq_sed_val}</strong>' if rq_sed_val is not None else "")
                + (f' · GW PEC <strong>{pec_gw_val}\u00a0µg/L</strong>' if pec_gw_val is not None else "")
                + study_str
                + "</div>"
            )

        # Section B3: Analytical / LC-MS QC Method Scout
        analytical_html = ""
        if an_scout:
            analytical_html = (
                f'<div class="sub-box">'
                f'<span class="badge pred">IN SILICO · ANALYTICAL / LC-MS QC</span> '
                f'[M+H]<sup>+</sup> <strong class="mono">{an_scout.get("mh_pos", "—")}</strong> · '
                f'[M-H]<sup>−</sup> <strong class="mono">{an_scout.get("mh_neg", "—")}</strong> · '
                f'<strong>{esc(str(an_scout.get("mode") or ""))}</strong> ({esc(str(an_scout.get("ionization_polarity") or ""))}) · '
                f'{esc(_truncate_words(str(an_scout.get("column") or ""), 54))} · '
                f'pH: {esc(_truncate_words(str(an_scout.get("recommended_ph") or ""), 48))} · '
                f'UV: {esc(_truncate_words(str(an_scout.get("uv_wavelength_nm") or ""), 42))}'
                f'<div class="small muted" style="margin-top:3px;"><strong>{esc(str(an_scout.get("domain_qc_title") or ""))}:</strong> {esc(_truncate_words(str(an_scout.get("domain_qc_lead") or ""), 150))}</div>'
                f'</div>'
            )

        # Section C: OECD QSAR Toolbox 4.9
        oecd_html = ""
        if oecd:
            oh = oecd.get("headline") or {}
            oecd_html = (
                f'<div class="sub-box">'
                f'<span class="badge oecd">OECD QSAR TOOLBOX {esc(str(oecd.get("toolbox_version") or "4.9"))}</span> '
                f'Cramer: <strong>{esc(str(oh.get("cramer_class") or "—"))}</strong> · '
                f'Verhaar: <strong>{esc(str(oh.get("verhaar_class") or "—"))}</strong> · '
                f'DNA: {esc(str(oh.get("dna_binding") or "—"))} · '
                f'ISS Ames: {esc(str(oh.get("mutagenicity") or "—"))} · '
                f'Alerts: <strong>{oecd.get("active_alert_count", 0)}/{oecd.get("total_profilers", 0)}</strong> · '
                f'Simulated Metabolites: {len(oecd.get("metabolites") or [])}'
                f'</div>'
            )

        # Section D: Unified Experimental & IUCLID Study Evidence
        exp_section_html = ""
        ev_recs = exp_ev.get("records") or []
        pvm_list = exp_ev.get("predicted_vs_measured") or []
        if ev_recs or pvm_list:
            pvm_html = ""
            if pvm_list:
                pvm_chips = "".join(
                    f'<div class="pvm-chip"><strong>{esc(str(p.get("property", "")))}</strong>: '
                    f'<span class="muted">In Silico</span> {esc(str(p.get("predicted_value", "")))} vs. '
                    f'<span style="color:#065f46;font-weight:700;">Measured {esc(str(p.get("measured_value", "")))}</span> '
                    f'({_provenance_badge_html(str(p.get("evidence_badge", "")), True)})</div>'
                    for p in pvm_list[:5]
                )
                pvm_html = f'<div class="pvm-strip">{pvm_chips}</div>'

            # Balanced selection up to 12 records preferring experimental IUCLID + Wet-Lab + OECD sections
            shown_recs = sorted(
                ev_recs,
                key=lambda r: (
                    0 if r.get("is_experimental") else 1,
                    0 if r.get("source_kind") == "iuclid" else (1 if r.get("source_kind") == "wetlab" else 2),
                ),
            )[:12]
            rec_rows_html = "".join(
                f"<tr>"
                f"<td>{_provenance_badge_html(str(r.get('evidence_badge', '')), bool(r.get('is_experimental')))}</td>"
                f"<td><strong>{esc(str(r.get('endpoint', '')))}</strong><br/><span class='muted small'>{esc(str(r.get('section', '')))}</span></td>"
                f"<td class='mono'><strong>{esc(str(r.get('value', '')))}</strong> {esc(str(r.get('unit', '')))}</td>"
                f"<td class='small'>{esc(str(r.get('species', '') or '—'))}{(' · ' + esc(str(r.get('duration', '')))) if r.get('duration') else ''}</td>"
                f"<td class='small'>{esc(str(r.get('guideline', '') or '—'))}{(' · ' + esc(str(r.get('klimisch', '')))) if r.get('klimisch') else ''}{(' · GLP: ' + esc(str(r.get('glp', '')))) if r.get('glp') else ''}</td>"
                f"</tr>"
                for r in shown_recs
            )
            oecd_corp = int(exp_ev.get("oecd_total_corpus_count") or 0)
            corp_note = (
                f' <span class="muted small">(Showing {len(shown_recs)} representative studies; {oecd_corp:,} total experimental rows in OECD Toolbox DB)</span>'
                if oecd_corp > len(shown_recs)
                else ""
            )
            exp_section_html = (
                f'<div class="exp-box">'
                f'<div class="small" style="font-weight:700;color:#065f46;margin-bottom:4px;">'
                f'Experimental &amp; Regulatory Study Evidence ({exp_cnt} experimental · {int(exp_ev.get("in_silico_dossier_count") or 0)} QSAR/calc)'
                f'{corp_note}</div>'
                f'{pvm_html}'
                + (
                    f'<table><thead><tr><th>Data Origin</th><th>Section / Endpoint</th><th>Value</th><th>Species / Duration</th><th>Guideline / Klimisch / GLP</th></tr></thead>'
                    f'<tbody>{rec_rows_html}</tbody></table>'
                    if shown_recs
                    else ""
                )
                + "</div>"
            )

        seed_meta = seed_meta_by_smiles.get(canon) or {}
        dmta_key, dmta_note = _parse_dmta_from_notes_and_tags(
            str(seed_meta.get("notes") or ""),
            list(seed_meta.get("tags") or []),
        )
        dmta_badge_html = ""
        if dmta_key:
            dmta_styles = {
                "lead": ("pass", "DMTA: LEAD"),
                "followup": ("oecd", "DMTA: FOLLOW-UP"),
                "synthesize": ("exp-wetlab", "DMTA: SYNTHESIZE"),
                "dropped": ("warn", "DMTA: DROPPED"),
            }
            cls, lbl = dmta_styles.get(dmta_key, ("pred", f"DMTA: {dmta_key.upper()}"))
            dmta_badge_html = f' <span class="badge {cls}">{lbl}</span>'
        dmta_note_html = (
            f'<div class="small" style="margin-top:3px;color:#0f172a;"><strong>DMTA Rationale:</strong> {esc(dmta_note)}</div>'
            if dmta_note
            else ""
        )

        epa_ctx_html = ""
        if epa_ctx.get("found"):
            ctx_flags = []
            if epa_ctx.get("pfas_list_flag"):
                ctx_flags.append("PFAS")
            if epa_ctx.get("edsp_list_flag"):
                ctx_flags.append("EDSP")
            if epa_ctx.get("fifra_list_flag"):
                ctx_flags.append("FIFRA")
            if epa_ctx.get("tsca_list_flag"):
                ctx_flags.append("TSCA")
            flag_str = ", ".join(ctx_flags) if ctx_flags else "None flagged"
            tc_str = (
                f"{epa_ctx.get('active_mc')}/{epa_ctx.get('total_mc')} ({epa_ctx.get('hit_rate_pct')}%)"
                if epa_ctx.get("total_mc")
                else "—"
            )
            cancer_str = "; ".join(
                str(c.get("cancer_call") or "") for c in (epa_ctx.get("cancer_calls") or [])[:2]
            ) or "—"
            gtx = epa_ctx.get("genetox") or {}
            gtx_str = str(gtx.get("genetox_call") or "—")
            if gtx.get("ames"):
                gtx_str += f" (Ames: {gtx['ames']})"
            pod_rows = "".join(
                f"<tr><td><strong>{esc(str(tv.get('toxval_type') or ''))}</strong></td>"
                f"<td class='mono'>{esc(str(tv.get('value') or ''))}\u00a0{esc(str(tv.get('units') or ''))}</td>"
                f"<td class='small'>{esc(str(tv.get('species') or '—'))} · {esc(str(tv.get('route') or '—'))}</td>"
                f"<td class='small'>{esc(str(tv.get('source') or '—'))}</td></tr>"
                for tv in (epa_ctx.get("toxval_items") or [])[:5]
            )
            pod_table = (
                f"<table><thead><tr><th>POD Type</th><th>Value</th><th>Species / Route</th><th>Source</th></tr></thead><tbody>{pod_rows}</tbody></table>"
                if pod_rows
                else ""
            )
            epa_ctx_html = (
                f'<div class="sub-box">'
                f'<div class="small"><strong>EPA CompTox / CTX ({esc(str(epa_ctx.get("dtxsid") or ""))}):</strong> '
                f'Signal <strong>{esc(str(epa_ctx.get("overall_signal") or ""))}</strong> · '
                f'ToxCast MC <strong>{esc(tc_str)}</strong> · '
                f'ToxValDB <strong>{int(epa_ctx.get("toxval_total_records") or 0):,}</strong> · '
                f'ToxRefDB <strong>{int(epa_ctx.get("toxref_study_count") or 0)}</strong> · '
                f'Lists: <strong>{esc(flag_str)}</strong> ({int(epa_ctx.get("regulatory_lists_total") or 0)})</div>'
                f'<div class="small muted">Cancer: {esc(cancer_str)} · Genetox: {esc(gtx_str)}</div>'
                f"{pod_table}"
                f"</div>"
            )

        dossier_cards.append(
            f"""
            <div class="card break-inside">
              <div class="card-head">
                <div>
                  <h3>{esc(prof["name"])} {basis_badge}{dmta_badge_html}</h3>
                  <div class="muted small">{esc(prof["formula"])} · InChIKey: <code>{esc(prof["inchikey"])}</code> · pH 7.4: <strong>{esc((prof.get("ionization") or {}).get("ionization_type", "neutral"))}</strong></div>
                  {dmta_note_html}
                </div>
                <div class="mono smiles-pill">{esc(canon)}</div>
              </div>
              <div class="card-grid">
                <div class="svg-box">{prof.get("svg_alerts") or prof.get("svg") or ""}</div>
                <div>
                  <div class="kpi-grid">
                    <div class="kpi"><div class="kpi-lbl">MW</div><div class="kpi-val">{d['mw']}</div></div>
                    <div class="kpi"><div class="kpi-lbl">cLogP / LogD7.4</div><div class="kpi-val">{d['clogp']} / {d['logd_74']}</div></div>
                    <div class="kpi"><div class="kpi-lbl">TPSA</div><div class="kpi-val">{d['tpsa']} Å²</div></div>
                    <div class="kpi"><div class="kpi-lbl">QED / SA</div><div class="kpi-val">{d['qed']} / {d['sa_score']}</div></div>
                    <div class="kpi"><div class="kpi-lbl">MoA Class</div><div class="kpi-val">{esc(_truncate_words(moa_label, 64))}</div></div>
                    <div class="kpi"><div class="kpi-lbl">Bee ApisTox</div><div class="kpi-val">{esc(str(bee_risk))}</div></div>
                    <div class="kpi"><div class="kpi-lbl">EPA Aquatic Min</div><div class="kpi-val">{esc(aq_str)}</div></div>
                    <div class="kpi"><div class="kpi-lbl">Oral PBPK F% / t½</div><div class="kpi-val">{esc(pbpk_f)} / {esc(pbpk_t12)}</div></div>
                  </div>
                  <div class="meta-line"><strong>Regulatory / EU Watchlist:</strong> {esc(str(reg_flag))} · <strong>GHS:</strong> {ghs_str} · <strong>BOILED-Egg:</strong> {esc((prof.get("boiled_egg") or {}).get("region", ""))}</div>
                  {alerts_html}
                  {admet_html}
                  {env_html}
                  {ema_html}
                  {analytical_html}
                  {oecd_html}
                  {epa_ctx_html}
                </div>
              </div>
              {exp_section_html}
            </div>
            """
        )

    mmps_html = ""
    if mmps_list:
        def _mmp_thumb_cell(m: Dict[str, Any]) -> str:
            f_svg = m.get("example_from_svg") or ""
            t_svg = m.get("example_to_svg") or ""
            if f_svg and t_svg:
                return (
                    f"<div style='display:flex;align-items:center;gap:4px;margin-top:3px;'>"
                    f"<span class='mmp-thumb'>{f_svg}</span>"
                    f"<span class='muted'>→</span>"
                    f"<span class='mmp-thumb'>{t_svg}</span>"
                    f"</div>"
                )
            return ""

        mmp_rows = "".join(
            f"<tr>"
            f"<td class='mono small'><strong>{esc(str(m.get('transform', '')))}</strong>{_mmp_thumb_cell(m)}</td>"
            f"<td>{m.get('pair_count', 1)}</td>"
            f"<td class='small'>{esc(', '.join(str(p) for p in (m.get('example_pairs') or [])) or '—')}</td>"
            f"<td>{m.get('mean_delta_clogp', '—')}</td>"
            f"<td>{m.get('mean_delta_tpsa', '—')}</td>"
            f"<td>{m.get('mean_delta_qed', '—')}</td>"
            f"<td>{m.get('mean_delta_herg') if m.get('mean_delta_herg') is not None else '—'}</td>"
            f"</tr>"
            for m in mmps_list[:14]
        )
        mmps_html = (
            f"<h2>Matched Molecular Pairs ({len(mmps_list)} Series Transforms)</h2>"
            f"<table><thead><tr><th>R-Group Transform</th><th>Pairs</th><th>Example Pairs</th><th>ΔcLogP</th><th>ΔTPSA</th><th>ΔQED</th><th>ΔhERG</th></tr></thead>"
            f"<tbody>{mmp_rows}</tbody></table>"
        )

    discovery_html = ""
    if discovery_runs:
        run_blocks = []
        for run in discovery_runs[:2]:
            hits = (run.get("hits") or [])[:8]
            hit_rows = "".join(
                f"<tr><td><strong>{esc(str(h.get('name') or ''))}</strong></td>"
                f"<td>{h.get('composite_score', '—')}</td>"
                f"<td>{h.get('mw', '—')}</td>"
                f"<td>{h.get('clogp', '—')}</td>"
                f"<td>{esc(str(h.get('scaffold_source') or '—'))}</td>"
                f"<td>{esc(str(h.get('bee_tox_risk') or '—'))}</td></tr>"
                for h in hits
            )
            run_blocks.append(
                f'<div class="card break-inside">'
                f'<h4>{esc(str(run.get("run_name") or "Discovery Run"))} <span class="badge">{esc(str(run.get("domain_profile") or ""))}</span></h4>'
                f'<div class="muted small" style="margin-bottom:6px;">Screened {run.get("input_count", 0)} candidates · Returned {run.get("returned_count", 0)} top hits</div>'
                f'<table><thead><tr><th>Hit</th><th>Score</th><th>MW</th><th>cLogP</th><th>Source</th><th>Bee Risk</th></tr></thead><tbody>{hit_rows}</tbody></table>'
                f"</div>"
            )
        discovery_html = f"<h2>Wide-Net Hit Discovery Snapshots</h2>{''.join(run_blocks)}"

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>{esc(str(meta.get("title") or "MolLab Executive Dossier"))}</title>
  <style>
    @page {{ size: letter; margin: 14mm; }}
    * {{ box-sizing: border-box; }}
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #ffffff; margin: 24px auto; max-width: 1120px; padding: 0 18px; line-height: 1.45; }}
    h1 {{ font-size: 22px; margin: 0 0 4px; color: #064e3b; }}
    h2 {{ font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin: 24px 0 10px; }}
    h3 {{ font-size: 15px; margin: 0 0 2px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }}
    h4 {{ font-size: 13.5px; margin: 0 0 4px; }}
    .hero {{ border: 1px solid #cbd5e1; border-left: 5px solid #059669; border-radius: 8px; padding: 14px 16px; background: #f8fafc; }}
    .edu-pill {{ display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; }}
    .meta {{ font-size: 12px; color: #475569; margin-top: 4px; }}
    .disclaimer {{ margin-top: 8px; font-size: 11px; color: #64748b; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 6px 10px; }}
    .mono {{ font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }}
    .small {{ font-size: 11px; }}
    .muted {{ color: #64748b; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }}
    th, td {{ border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; vertical-align: middle; overflow-wrap: break-word; }}
    th {{ background: #f1f5f9; font-weight: 600; color: #334155; font-size: 10.5px; text-transform: uppercase; }}
    .matrix-table {{ font-size: 11px; }}
    .matrix-table th, .matrix-table td {{ padding: 5px 6px; }}
    .nowrap {{ white-space: nowrap; }}
    .thumb-cell svg {{ width: 88px; height: 58px; display: block; }}
    .mmp-thumb svg {{ width: 68px; height: 44px; display: block; border: 1px solid #e2e8f0; border-radius: 4px; background: #fff; }}
    .badge {{ display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; border: 1px solid #cbd5e1; background: #f8fafc; }}
    .badge.pass {{ background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }}
    .badge.warn {{ background: #fef2f2; border-color: #fca5a5; color: #991b1b; }}
    .badge.pred {{ background: #f1f5f9; border-color: #cbd5e1; color: #334155; }}
    .badge.oecd {{ background: #ecfeff; border-color: #67e8f9; color: #155e75; }}
    .badge.exp-iuclid {{ background: #d1fae5; border-color: #34d399; color: #065f46; }}
    .badge.exp-oecd {{ background: #ccfbf1; border-color: #2dd4bf; color: #115e59; }}
    .badge.exp-wetlab {{ background: #e0e7ff; border-color: #818cf8; color: #3730a3; }}
    .badge.qsar {{ background: #fef3c7; border-color: #fcd34d; color: #92400e; }}
    .card {{ border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; background: #ffffff; }}
    .break-inside {{ break-inside: avoid; page-break-inside: avoid; }}
    .card-head {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; }}
    .smiles-pill {{ font-size: 10px; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 3px 7px; border-radius: 4px; max-width: 360px; word-break: break-all; }}
    .card-grid {{ display: grid; grid-template-columns: 230px 1fr; gap: 14px; align-items: start; }}
    .svg-box {{ border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px; text-align: center; background: #fff; }}
    .svg-box svg {{ max-width: 100%; height: auto; }}
    .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }}
    .kpi {{ border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 7px; background: #f8fafc; }}
    .kpi-lbl {{ font-size: 9.5px; color: #64748b; text-transform: uppercase; }}
    .kpi-val {{ font-size: 12px; font-weight: 700; color: #0f172a; line-height: 1.3; overflow-wrap: break-word; }}
    .meta-line {{ font-size: 11px; color: #334155; margin: 8px 0 4px; }}
    .sub-box {{ margin-top: 6px; padding: 6px 8px; border-radius: 6px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 11px; color: #1e293b; }}
    .exp-box {{ margin-top: 10px; padding: 8px 10px; border-radius: 6px; background: #f0fdf4; border: 1px solid #bbf7d0; }}
    .pvm-strip {{ display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }}
    .pvm-chip {{ background: #ffffff; border: 1px solid #a7f3d0; border-radius: 5px; padding: 3px 7px; font-size: 10.5px; }}
    .alert-list {{ margin: 4px 0 0 18px; padding: 0; font-size: 11px; color: #991b1b; }}
    .legend-footer {{ margin-top: 24px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; font-size: 11px; color: #475569; }}
    @media print {{ body {{ margin: 0; max-width: none; padding: 0; }} .no-print {{ display: none; }} }}
  </style>
</head>
<body>
  <div class="hero">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div>
        <span class="edu-pill">Molecule Learning Center · Educational Sandbox</span>
        <h1 style="margin-top:4px;">{esc(str(meta.get("title") or "MolLab Executive Dossier"))}</h1>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:6px 12px;border-radius:6px;border:1px solid #059669;background:#059669;color:#fff;font-weight:600;cursor:pointer;">Print / Save PDF</button>
    </div>
    <div class="meta">Generated <strong>{esc(gen_at)}</strong> · Compounds: <strong>{meta.get("compound_count", len(profiles_list))}</strong> · Projects: <strong>{meta.get("project_count", 0)}</strong> · IUCLID Dossiers: <strong>{meta.get("iuclid_dossier_count", 0)}</strong> · OECD Cached: <strong>{meta.get("oecd_cached_count", 0)}</strong> · Discovery Snapshots: <strong>{meta.get("discovery_run_count", 0)}</strong></div>
    <div class="disclaimer"><strong>Research Disclaimer &amp; Provenance Notice:</strong> Experimental measurements imported from IUCLID 6 (.i6z), OECD QSAR Toolbox databases, and Wet-Lab plates are explicitly tagged with <span class="badge exp-iuclid">EXPERIMENTAL</span> badges; model outputs (RDKit, ADMET-AI, Env Fate, Plant Biokinetics, PBPK) are tagged <span class="badge pred">IN SILICO</span> for exploratory learning and discovery triage only.</div>
  </div>

  <h2>Series Comparison &amp; Hazard Triage Matrix</h2>
  <table class="matrix-table">
    <thead>
      <tr>
        <th style="width:96px;">Structure</th>
        <th>Compound</th>
        <th>MW</th>
        <th>cLogP</th>
        <th>TPSA</th>
        <th>Rules</th>
        <th>HRAC / FRAC / IRAC MoA</th>
        <th>Bee / Aquatic</th>
        <th>Soil GUS / PMT</th>
        <th>EU Status</th>
        <th>Plant / Oral PK</th>
        <th>Data Basis</th>
      </tr>
    </thead>
    <tbody>
      {"".join(matrix_rows)}
    </tbody>
  </table>

  <h2>Physicochemical Property Space (cLogP vs TPSA)</h2>
  <div style="text-align:center;">{pareto_svg}</div>

  <h2>Compound Dossier Cards ({len(profiles_list)})</h2>
  {"".join(dossier_cards)}

  {mmps_html}
  {discovery_html}

  <div class="legend-footer">
    <strong>Provenance &amp; Data-Origin Legend:</strong>
    <span class="badge exp-iuclid">EXPERIMENTAL · IUCLID .i6z</span> Measured OHT study records with Klimisch score &amp; OECD TG ·
    <span class="badge exp-oecd">EXPERIMENTAL · OECD DB</span> Literature / REACH / ECOTOX / EFSA records from OECD QSAR Toolbox 4.9 ·
    <span class="badge exp-wetlab">EXPERIMENTAL · Wet-Lab</span> Internal laboratory assay plate measurements ·
    <span class="badge qsar">CALC / QSAR</span> QSAR or calculation study records inside a regulatory dossier ·
    <span class="badge pred">IN SILICO</span> RDKit, ADMET-AI, Env Fate, Plant Biokinetics, and Rodgers &amp; Rowland PBPK estimates.
  </div>
</body>
</html>"""
