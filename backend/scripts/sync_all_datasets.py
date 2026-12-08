#!/usr/bin/env python3
"""Sync public crop-protection hazard and Mode of Action datasets into local mollab.db."""

import argparse
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.apps.mollab.db import MOLLAB_DB_PATH, get_mollab_connection  # noqa: E402
from app.apps.mollab.hazard_datasets import (  # noqa: E402
    seed_eu_watchlist,
    sync_apistox_dataset,
    sync_efsa_openfoodtox_dataset,
    sync_epa_ecotox_dataset,
)
from app.apps.mollab.moa_datasets import sync_agro_moa_dataset  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Download and index ApisTox, EFSA OpenFoodTox, US EPA ECOTOX, and HRAC/FRAC/IRAC MoA into mollab.db"
    )
    parser.add_argument("--skip-ecotox", action="store_true", help="Skip the ~137 MB US EPA ECOTOX archive")
    parser.add_argument("--skip-moa", action="store_true", help="Skip HRAC/FRAC/IRAC Mode of Action sync")
    parser.add_argument("--no-pubchem", action="store_true", help="Skip PubChem SMILES lookup during MoA sync")
    args = parser.parse_args()

    print(f"Initializing MolLab database at: {MOLLAB_DB_PATH}")
    conn = get_mollab_connection()
    try:
        wl_cnt = seed_eu_watchlist(conn)
        print(f"[1/5] EU Regulatory Watchlist seeded: {wl_cnt} entries")

        api_res = sync_apistox_dataset(conn)
        print(
            f"[2/5] ApisTox Honeybee synced: {api_res['row_count']} chemicals "
            f"(CV ROC-AUC={api_res.get('cv_roc_auc')})"
        )

        efsa_res = sync_efsa_openfoodtox_dataset(conn)
        print(
            f"[3/5] EFSA OpenFoodTox 2023 synced: {efsa_res['row_count']} substances "
            f"(watchlist merged={efsa_res.get('watchlist_merged')})"
        )

        if args.skip_ecotox:
            print("[4/5] US EPA ECOTOX skipped (--skip-ecotox)")
        else:
            print("[4/5] Downloading & streaming US EPA ECOTOX bulk archive (~137 MB)...")
            eco_res = sync_epa_ecotox_dataset(conn)
            print(
                f"      EPA ECOTOX ({eco_res['archive']}): {eco_res['row_count']} chemicals, "
                f"{eco_res['structure_linked_count']} SMILES-linked, "
                f"{eco_res['high_aquatic_count']} High aquatic risk"
            )

        if args.skip_moa:
            print("[5/5] HRAC / FRAC / IRAC MoA skipped (--skip-moa)")
        else:
            print("[5/5] Syncing HRAC / FRAC / IRAC Mode of Action catalog...")
            moa_res = sync_agro_moa_dataset(conn, resolve_pubchem=not args.no_pubchem)
            print(
                f"      MoA Catalog: {moa_res['row_count']} actives "
                f"(HRAC={moa_res['hrac_count']}, FRAC={moa_res['frac_count']}, IRAC={moa_res['irac_count']}), "
                f"{moa_res['structure_linked_count']} SMILES-linked"
            )
    finally:
        conn.close()

    print("All requested MolLab datasets synced cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
