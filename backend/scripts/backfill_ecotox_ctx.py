#!/usr/bin/env python3
"""Batch-backfill missing SMILES/InChIKey/Morgan fingerprints in mollab_ecotox via EPA CTX API.

Usage (from backend/):
    .venv/bin/python scripts/backfill_ecotox_ctx.py
"""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.apps.mollab.db import get_mollab_connection  # noqa: E402
from app.apps.mollab.epa_ctx import backfill_ecotox_structures_via_ctx, get_epa_ctx_status  # noqa: E402


def main() -> int:
    conn = get_mollab_connection()
    try:
        before = get_epa_ctx_status(conn)
        print(
            f"[CTX Backfill] Key configured: {before['configured']} | "
            f"ECOTOX total={before['ecotox_total']:,}, with_dtxsid={before['ecotox_with_dtxsid']:,}, "
            f"linked={before['ecotox_smiles_linked']:,}, missing={before['ecotox_missing_smiles']:,}"
        )
        if not before["configured"]:
            print("[CTX Backfill] ERROR: CTX_API_KEY is missing from environment / .env.")
            return 1
        if before["ecotox_missing_smiles"] == 0:
            print("[CTX Backfill] Nothing to backfill — all DTXSIDs already have structures.")
            return 0

        def _on_progress(done: int, total: int, updated: int) -> None:
            if done == 1 or done % 5 == 0 or done == total:
                print(f"  batch {done}/{total} -> updated {updated:,} rows")

        res = backfill_ecotox_structures_via_ctx(conn, batch_size=200, progress_cb=_on_progress)
        print(f"[CTX Backfill] {res['message']}")
        print(
            f"[CTX Backfill] resolved_smiles={res['resolved_smiles']:,}, "
            f"skipped_unparseable={res['skipped_unparseable']:,}, elapsed={res['elapsed_s']}s"
        )
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
