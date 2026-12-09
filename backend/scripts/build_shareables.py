"""Generate embeddedData JSON for the portable single-file UI and export the Executive Dossier HTML/PDF."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Optional

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.apps.mollab.db import MOLLAB_DB_PATH, get_mollab_connection, init_mollab_db  # noqa: E402
from app.apps.mollab.dossier_pack import (  # noqa: E402
    build_portable_pack_data,
    render_dossier_pack_html,
)

STANDALONE_DIR = (
    ROOT_DIR / "frontend" / "src" / "apps" / "mollab" / "standalone"
)
EXPORTS_DIR = ROOT_DIR / "exports"

BROWSER_CANDIDATES = [
    Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]


def _find_headless_browser() -> Optional[str]:
    for cand in BROWSER_CANDIDATES:
        if cand.exists():
            return str(cand)
    for name in ("google-chrome", "chromium", "chromium-browser", "msedge"):
        found = shutil.which(name)
        if found:
            return found
    return None


def convert_html_to_pdf(html_path: Path, pdf_path: Path) -> None:
    browser = _find_headless_browser()
    if not browser:
        raise RuntimeError("No headless Chrome or Edge executable found for PDF conversion.")

    file_uri = html_path.resolve().as_uri()
    cmd = [
        browser,
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_path.resolve()}",
        file_uri,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if proc.returncode != 0 or not pdf_path.exists() or pdf_path.stat().st_size < 1024:
        err_msg = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"PDF conversion failed (rc={proc.returncode}): {err_msg}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build MolLab portable pack data and Dossier HTML/PDF.")
    parser.add_argument("--demo-only", action="store_true", help="Build clean benchmark demo pack (no personal DB data).")
    parser.add_argument("--demo-data-only", action="store_true", help="Only write embeddedData.demo.json (skip exports/).")
    parser.add_argument("--project-id", type=int, default=None, help="Restrict pack to a single project ID.")
    parser.add_argument("--max-compounds", type=int, default=24, help="Maximum unique compounds to embed.")
    parser.add_argument("--fetch-ghs", action="store_true", help="Allow live PubChem GHS lookups when not cached.")
    parser.add_argument("--skip-pdf", action="store_true", help="Skip headless PDF conversion.")
    parser.add_argument("--pdf-only", action="store_true", help="Only convert existing exports/mollab-dossier.html to PDF.")
    args = parser.parse_args()

    STANDALONE_DIR.mkdir(parents=True, exist_ok=True)
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    dossier_html_path = EXPORTS_DIR / "mollab-dossier.html"
    dossier_pdf_path = EXPORTS_DIR / "mollab-dossier.pdf"

    if args.pdf_only:
        if not dossier_html_path.exists():
            print(f"Missing {dossier_html_path} — run without --pdf-only first.", file=sys.stderr)
            return 1
        convert_html_to_pdf(dossier_html_path, dossier_pdf_path)
        print(f"Wrote {dossier_pdf_path} ({dossier_pdf_path.stat().st_size} bytes)")
        return 0

    if args.demo_only:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "demo_mollab.db"
            init_mollab_db(tmp_db)
            conn = get_mollab_connection(tmp_db)
            try:
                pack = build_portable_pack_data(
                    conn,
                    demo_only=True,
                    max_compounds=args.max_compounds,
                    fetch_ghs=args.fetch_ghs,
                )
            finally:
                conn.close()
        out_json_path = STANDALONE_DIR / "embeddedData.demo.json"
    else:
        if MOLLAB_DB_PATH.exists():
            conn = get_mollab_connection(MOLLAB_DB_PATH)
            try:
                pack = build_portable_pack_data(
                    conn,
                    project_id=args.project_id,
                    demo_only=False,
                    max_compounds=args.max_compounds,
                    fetch_ghs=args.fetch_ghs,
                )
            finally:
                conn.close()
        else:
            with tempfile.TemporaryDirectory() as tmpdir:
                tmp_db = Path(tmpdir) / "demo_mollab.db"
                init_mollab_db(tmp_db)
                conn = get_mollab_connection(tmp_db)
                try:
                    pack = build_portable_pack_data(
                        conn,
                        demo_only=True,
                        max_compounds=args.max_compounds,
                        fetch_ghs=args.fetch_ghs,
                    )
                finally:
                    conn.close()
        out_json_path = STANDALONE_DIR / "embeddedData.local.json"

    json_text = json.dumps(pack, separators=(",", ":"), ensure_ascii=False)
    out_json_path.write_text(json_text, encoding="utf-8")
    print(f"Wrote {out_json_path} ({out_json_path.stat().st_size} bytes)")

    if args.demo_data_only:
        return 0

    html_text = render_dossier_pack_html(pack)
    dossier_html_path.write_text(html_text, encoding="utf-8")
    print(f"Wrote {dossier_html_path} ({dossier_html_path.stat().st_size} bytes)")

    if not args.skip_pdf:
        convert_html_to_pdf(dossier_html_path, dossier_pdf_path)
        print(f"Wrote {dossier_pdf_path} ({dossier_pdf_path.stat().st_size} bytes)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
