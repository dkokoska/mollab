from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Any, Optional

from ...core.database import get_connection

_ENV_DATA_ROOT = os.environ.get("MOLLAB_DATA_DIR", "").strip()
_DEFAULT_BACKEND_DIR = Path(__file__).resolve().parent.parent.parent.parent
MOLLAB_DB_PATH = (Path(_ENV_DATA_ROOT) / "mollab.db") if _ENV_DATA_ROOT else (_DEFAULT_BACKEND_DIR / "mollab.db")
MOLLAB_DATA_DIR = (Path(_ENV_DATA_ROOT) / "mollab_data") if _ENV_DATA_ROOT else (_DEFAULT_BACKEND_DIR / "mollab_data")

_MOLLAB_SCHEMA_LOCK = threading.Lock()
_MOLLAB_INITIALIZED_PATHS: set[str] = set()


def get_mollab_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    target = db_path or MOLLAB_DB_PATH
    resolved = str(Path(target).resolve())
    if resolved not in _MOLLAB_INITIALIZED_PATHS:
        init_mollab_db(target)
    return get_connection(target)


def init_mollab_db(db_path: Optional[Path] = None) -> None:
    target = db_path or MOLLAB_DB_PATH
    resolved = str(Path(target).resolve())
    with _MOLLAB_SCHEMA_LOCK:
        if resolved in _MOLLAB_INITIALIZED_PATHS:
            return
        MOLLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)
        conn = get_connection(target)
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_projects (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    target_name TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_compounds (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    smiles TEXT NOT NULL,
                    canonical_smiles TEXT NOT NULL,
                    inchikey TEXT NOT NULL,
                    formula TEXT NOT NULL DEFAULT '',
                    mw REAL,
                    clogp REAL,
                    tpsa REAL,
                    qed REAL,
                    sa_score REAL,
                    pains_count INTEGER NOT NULL DEFAULT 0,
                    morgan_fp BLOB,
                    profile_json TEXT NOT NULL DEFAULT '{}',
                    admet_json TEXT NOT NULL DEFAULT '{}',
                    pbpk_summary_json TEXT NOT NULL DEFAULT '{}',
                    experimental_json TEXT NOT NULL DEFAULT '{}',
                    notes TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(project_id, canonical_smiles),
                    FOREIGN KEY (project_id) REFERENCES mollab_projects(id) ON DELETE CASCADE
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_pbpk_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    compound_id INTEGER,
                    name TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL,
                    params_json TEXT NOT NULL DEFAULT '{}',
                    result_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (compound_id) REFERENCES mollab_compounds(id) ON DELETE SET NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_cache (
                    cache_key TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_agent_threads (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    active_smiles TEXT NOT NULL DEFAULT '',
                    active_name TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_agent_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    thread_id INTEGER NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    tool_steps_json TEXT NOT NULL DEFAULT '[]',
                    molecules_json TEXT NOT NULL DEFAULT '[]',
                    model TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (thread_id) REFERENCES mollab_agent_threads(id) ON DELETE CASCADE
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_deep_research_jobs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    interaction_id TEXT NOT NULL,
                    query TEXT NOT NULL,
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    agent TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'in_progress',
                    report_markdown TEXT NOT NULL DEFAULT '',
                    thinking_summaries_json TEXT NOT NULL DEFAULT '[]',
                    citations_json TEXT NOT NULL DEFAULT '[]',
                    error TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_embeddings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entity_type TEXT NOT NULL,
                    entity_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    snippet TEXT NOT NULL DEFAULT '',
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    model TEXT NOT NULL,
                    dimensions INTEGER NOT NULL,
                    vector_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(entity_type, entity_id)
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_cofolding_jobs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    engine TEXT NOT NULL,
                    license_notice TEXT NOT NULL,
                    pdb_id TEXT NOT NULL DEFAULT '',
                    target_name TEXT NOT NULL DEFAULT '',
                    protein_sequence TEXT NOT NULL DEFAULT '',
                    ligand_smiles TEXT NOT NULL,
                    ligand_name TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    iptm REAL,
                    plddt REAL,
                    affinity_pred REAL,
                    complex_format TEXT NOT NULL DEFAULT 'cif',
                    complex_text TEXT NOT NULL DEFAULT '',
                    ligand_molblock TEXT NOT NULL DEFAULT '',
                    pocket_center_json TEXT NOT NULL DEFAULT '[]',
                    plif_json TEXT NOT NULL DEFAULT '[]',
                    boltz_yaml TEXT NOT NULL DEFAULT '',
                    af3_json TEXT NOT NULL DEFAULT '',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_doc2mol_extractions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    document_title TEXT NOT NULL,
                    source_type TEXT NOT NULL DEFAULT '',
                    source_ref TEXT NOT NULL DEFAULT '',
                    target_name TEXT NOT NULL DEFAULT '',
                    assay_summary TEXT NOT NULL DEFAULT '',
                    markush_core_smiles TEXT NOT NULL DEFAULT '',
                    validated_count INTEGER NOT NULL DEFAULT 0,
                    unparsed_count INTEGER NOT NULL DEFAULT 0,
                    model TEXT NOT NULL DEFAULT '',
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_qsar_models (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    target_name TEXT NOT NULL DEFAULT '',
                    domain_profile TEXT NOT NULL DEFAULT 'agro_herbicide',
                    source_summary TEXT NOT NULL DEFAULT '',
                    n_train INTEGER NOT NULL DEFAULT 0,
                    r2_cv REAL,
                    rmse_cv REAL,
                    training_data_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_discovery_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_name TEXT NOT NULL,
                    domain_profile TEXT NOT NULL DEFAULT 'agro_herbicide',
                    input_count INTEGER NOT NULL DEFAULT 0,
                    returned_count INTEGER NOT NULL DEFAULT 0,
                    summary_json TEXT NOT NULL DEFAULT '{}',
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_custom_alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    smarts TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'medium',
                    category TEXT NOT NULL DEFAULT 'Custom',
                    domain TEXT NOT NULL DEFAULT 'all',
                    remediation TEXT NOT NULL DEFAULT '',
                    enabled INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_apistox (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL DEFAULT '',
                    cid TEXT NOT NULL DEFAULT '',
                    cas TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL UNIQUE,
                    inchikey TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT '',
                    year INTEGER,
                    toxicity_type TEXT NOT NULL DEFAULT '',
                    agro_class TEXT NOT NULL DEFAULT '',
                    epa_toxic INTEGER NOT NULL DEFAULT 0,
                    ppdb_level INTEGER NOT NULL DEFAULT 0,
                    morgan_fp BLOB
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_apistox_inchikey ON mollab_apistox(inchikey)"
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_efsa_hazards (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    substance_name TEXT NOT NULL DEFAULT '',
                    cas TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL UNIQUE,
                    inchikey TEXT NOT NULL,
                    genotoxicity TEXT NOT NULL DEFAULT '',
                    adi_text TEXT NOT NULL DEFAULT '',
                    arfd_text TEXT NOT NULL DEFAULT '',
                    aoel_text TEXT NOT NULL DEFAULT '',
                    human_noael_text TEXT NOT NULL DEFAULT '',
                    ecotox_water_text TEXT NOT NULL DEFAULT '',
                    ecotox_soil_text TEXT NOT NULL DEFAULT '',
                    regulatory_status TEXT NOT NULL DEFAULT '',
                    regulatory_reason TEXT NOT NULL DEFAULT '',
                    source TEXT NOT NULL DEFAULT '',
                    morgan_fp BLOB
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_efsa_inchikey ON mollab_efsa_hazards(inchikey)"
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_ecotox (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cas_norm TEXT NOT NULL UNIQUE,
                    cas_formatted TEXT NOT NULL DEFAULT '',
                    chemical_name TEXT NOT NULL DEFAULT '',
                    dtxsid TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    inchikey TEXT NOT NULL DEFAULT '',
                    fish_acute_mg_l REAL,
                    fish_summary TEXT NOT NULL DEFAULT '',
                    invert_acute_mg_l REAL,
                    invert_summary TEXT NOT NULL DEFAULT '',
                    algae_acute_mg_l REAL,
                    algae_summary TEXT NOT NULL DEFAULT '',
                    bird_acute_mg_kg REAL,
                    bird_summary TEXT NOT NULL DEFAULT '',
                    worm_acute_mg_kg REAL,
                    worm_summary TEXT NOT NULL DEFAULT '',
                    min_aquatic_mg_l REAL,
                    aquatic_hazard_level TEXT NOT NULL DEFAULT '',
                    study_count INTEGER NOT NULL DEFAULT 0,
                    morgan_fp BLOB
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_ecotox_inchikey ON mollab_ecotox(inchikey)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_ecotox_dtxsid ON mollab_ecotox(dtxsid)"
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_agro_moa (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    system TEXT NOT NULL,
                    group_code TEXT NOT NULL,
                    moa_label TEXT NOT NULL DEFAULT '',
                    chemical_class TEXT NOT NULL DEFAULT '',
                    active_name TEXT NOT NULL,
                    iupac_name TEXT NOT NULL DEFAULT '',
                    resistance_risk TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    inchikey TEXT NOT NULL DEFAULT '',
                    source TEXT NOT NULL DEFAULT '',
                    morgan_fp BLOB,
                    UNIQUE(system, group_code, active_name)
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_moa_system_group ON mollab_agro_moa(system, group_code)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_moa_inchikey ON mollab_agro_moa(inchikey)"
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_dataset_syncs (
                    dataset_key TEXT PRIMARY KEY,
                    label TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'not_synced',
                    row_count INTEGER NOT NULL DEFAULT 0,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    synced_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_custom_datasets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug TEXT NOT NULL UNIQUE,
                    name TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    source_type TEXT NOT NULL DEFAULT 'upload',
                    source_url TEXT NOT NULL DEFAULT '',
                    doi TEXT NOT NULL DEFAULT '',
                    license TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    smiles_col TEXT NOT NULL DEFAULT 'smiles',
                    name_col TEXT NOT NULL DEFAULT '',
                    target_col TEXT NOT NULL DEFAULT '',
                    target_units TEXT NOT NULL DEFAULT '',
                    descriptor_count INTEGER NOT NULL DEFAULT 0,
                    row_count INTEGER NOT NULL DEFAULT 0,
                    storage_dir TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'ready',
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_iuclid_dossiers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    filename TEXT NOT NULL,
                    dossier_uuid TEXT NOT NULL DEFAULT '',
                    substance_name TEXT NOT NULL DEFAULT '',
                    cas TEXT NOT NULL DEFAULT '',
                    ec_number TEXT NOT NULL DEFAULT '',
                    iupac_name TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    inchikey TEXT NOT NULL DEFAULT '',
                    study_count INTEGER NOT NULL DEFAULT 0,
                    is_sample INTEGER NOT NULL DEFAULT 0,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    imported_at TEXT NOT NULL
                )
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_iuclid_studies (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    dossier_id INTEGER NOT NULL,
                    substance_name TEXT NOT NULL DEFAULT '',
                    cas TEXT NOT NULL DEFAULT '',
                    canonical_smiles TEXT NOT NULL DEFAULT '',
                    inchikey TEXT NOT NULL DEFAULT '',
                    oht_template TEXT NOT NULL DEFAULT '',
                    section TEXT NOT NULL DEFAULT 'Other',
                    endpoint TEXT NOT NULL DEFAULT '',
                    qualifier TEXT NOT NULL DEFAULT '',
                    numeric_value REAL,
                    value_text TEXT NOT NULL DEFAULT '',
                    unit TEXT NOT NULL DEFAULT '',
                    species TEXT NOT NULL DEFAULT '',
                    duration TEXT NOT NULL DEFAULT '',
                    guideline TEXT NOT NULL DEFAULT '',
                    klimisch_score INTEGER,
                    klimisch_label TEXT NOT NULL DEFAULT '',
                    glp_compliant TEXT NOT NULL DEFAULT '',
                    purpose_flag TEXT NOT NULL DEFAULT '',
                    study_result_type TEXT NOT NULL DEFAULT 'experimental study',
                    data_origin TEXT NOT NULL DEFAULT 'experimental_iuclid',
                    reference_year TEXT NOT NULL DEFAULT '',
                    source_doc_uuid TEXT NOT NULL DEFAULT '',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (dossier_id) REFERENCES mollab_iuclid_dossiers(id) ON DELETE CASCADE
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_iuclid_studies_inchikey ON mollab_iuclid_studies(inchikey)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_iuclid_studies_cas ON mollab_iuclid_studies(cas)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_iuclid_studies_dossier ON mollab_iuclid_studies(dossier_id)"
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mollab_notebook_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id INTEGER,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'agent_answer',
                    status TEXT NOT NULL DEFAULT 'draft',
                    prompt TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL,
                    active_smiles TEXT NOT NULL DEFAULT '',
                    active_name TEXT NOT NULL DEFAULT '',
                    model TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    molecules_json TEXT NOT NULL DEFAULT '[]',
                    metrics_json TEXT NOT NULL DEFAULT '[]',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_notebook_updated ON mollab_notebook_entries(pinned DESC, updated_at DESC)"
            )

            # Safe migrations for existing mollab_notebook_entries tables
            nb_cols = {
                str(r["name"])
                for r in conn.execute("PRAGMA table_info(mollab_notebook_entries)").fetchall()
            }
            if "status" not in nb_cols:
                conn.execute(
                    "ALTER TABLE mollab_notebook_entries ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'"
                )
            if "molecules_json" not in nb_cols:
                conn.execute(
                    "ALTER TABLE mollab_notebook_entries ADD COLUMN molecules_json TEXT NOT NULL DEFAULT '[]'"
                )
            if "metrics_json" not in nb_cols:
                conn.execute(
                    "ALTER TABLE mollab_notebook_entries ADD COLUMN metrics_json TEXT NOT NULL DEFAULT '[]'"
                )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_mollab_notebook_proj_status ON mollab_notebook_entries(project_id, status, pinned DESC, updated_at DESC)"
            )

            # Safe migrations for existing mollab_qsar_models tables
            qsar_cols = {
                str(r["name"])
                for r in conn.execute("PRAGMA table_info(mollab_qsar_models)").fetchall()
            }
            if "featurizer_key" not in qsar_cols:
                conn.execute(
                    "ALTER TABLE mollab_qsar_models ADD COLUMN featurizer_key TEXT NOT NULL DEFAULT 'morgan_physchem'"
                )
            if "metadata_json" not in qsar_cols:
                conn.execute(
                    "ALTER TABLE mollab_qsar_models ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}'"
                )

            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT OR IGNORE INTO mollab_projects (name, target_name, description, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    "General Discovery",
                    "",
                    "Default workspace for SMILES profiling, ADMET-AI screening, PBPK runs, and analog optimization.",
                    now,
                    now,
                ),
            )
            conn.commit()
            _MOLLAB_INITIALIZED_PATHS.add(resolved)
        finally:
            conn.close()


def load_cache(conn: sqlite3.Connection, cache_key: str, ttl_seconds: int = 86400) -> Optional[Any]:
    row = conn.execute(
        "SELECT payload_json, updated_at FROM mollab_cache WHERE cache_key = ?",
        (cache_key,),
    ).fetchone()
    if not row:
        return None
    try:
        updated = datetime.fromisoformat(str(row["updated_at"]).replace("Z", "+00:00"))
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        if ttl_seconds > 0 and datetime.now(timezone.utc) - updated > timedelta(seconds=ttl_seconds):
            return None
        return json.loads(row["payload_json"])
    except Exception:
        return None


def save_cache(conn: sqlite3.Connection, cache_key: str, data: Any) -> None:
    now = datetime.now(timezone.utc).isoformat()
    try:
        conn.execute(
            """
            INSERT INTO mollab_cache (cache_key, payload_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at
            """,
            (cache_key, json.dumps(data), now),
        )
        conn.commit()
    except Exception:
        pass
