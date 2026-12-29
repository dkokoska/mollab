import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Any, Dict

_ENV_DATA_ROOT = os.environ.get("MOLLAB_DATA_DIR", "").strip()
DB_PATH = (
    Path(_ENV_DATA_ROOT) / "mollab_settings.db"
    if _ENV_DATA_ROOT
    else Path(__file__).resolve().parent.parent.parent / "mollab_settings.db"
)

_WAL_LOCK = threading.Lock()
_WAL_INITIALIZED: set[str] = set()


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    target = Path(db_path or DB_PATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    resolved_key = str(target.resolve())
    conn = sqlite3.connect(str(target), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000;")
    with _WAL_LOCK:
        if resolved_key not in _WAL_INITIALIZED:
            conn.execute("PRAGMA journal_mode=WAL;")
            _WAL_INITIALIZED.add(resolved_key)
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
        (table_name,),
    ).fetchone()
    return row is not None


def _default_core_settings() -> Dict[str, Any]:
    return {
        "gemini_api_key": "",
        "gemini_model": "gemini-3.5-flash-lite",
        "gemini_live_model": "gemini-4-live",
        "llm_provider": "gemini",
        "local_llm_base_url": "http://127.0.0.1:11434/v1",
        "local_llm_model": "gemma4:latest",
        "local_llm_api_key": "",
        "local_llm_server_command": "llama-server",
        "local_llm_server_model_path": "",
        "local_llm_server_host": "127.0.0.1",
        "local_llm_server_port": 8080,
        "local_llm_server_extra_args": "",
        "embedding_provider": "gemini",
        "local_embedding_base_url": "http://127.0.0.1:11434",
        "local_embedding_model": "embeddinggemma-biomed",
    }


def init_db(db_path: Path | None = None) -> None:
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS core_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        defaults = _default_core_settings()
        for key, val in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO core_settings (key, value) VALUES (?, ?)",
                (key, json.dumps(val)),
            )
        conn.commit()
    finally:
        conn.close()


def get_core_settings(conn: sqlite3.Connection) -> Dict[str, Any]:
    defaults = _default_core_settings()
    if not _table_exists(conn, "core_settings"):
        return defaults

    rows = conn.execute("SELECT key, value FROM core_settings").fetchall()
    result: Dict[str, Any] = dict(defaults)
    for row in rows:
        key = row["key"]
        try:
            parsed = json.loads(row["value"])
        except Exception:
            parsed = row["value"]
        result[key] = parsed
    return result


def save_core_settings(conn: sqlite3.Connection, payload: Dict[str, Any]) -> Dict[str, Any]:
    allowed = (
        "gemini_api_key",
        "gemini_model",
        "gemini_live_model",
        "llm_provider",
        "local_llm_base_url",
        "local_llm_model",
        "local_llm_api_key",
        "local_llm_server_command",
        "local_llm_server_model_path",
        "local_llm_server_host",
        "local_llm_server_port",
        "local_llm_server_extra_args",
        "embedding_provider",
        "local_embedding_base_url",
        "local_embedding_model",
    )
    for key in allowed:
        if key in payload and payload[key] is not None:
            conn.execute(
                "INSERT INTO core_settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, json.dumps(payload[key])),
            )
    conn.commit()
    return get_core_settings(conn)
