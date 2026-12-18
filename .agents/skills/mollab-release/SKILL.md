---
name: mollab-release
description: >-
  Run the end-to-end MolLab release pipeline: refresh the GitHub Pages standalone
  demo bundle, capture dark-theme desktop screenshots, update README.md, verify
  backend tests and frontend builds, audit for secrets/local files, and publish a
  tagged GitHub release upon user approval. Use whenever the user asks to prepare,
  screenshot, package, or push a new MolLab release.
---

# MolLab Release & Demo Runbook

## 1. Sync Standalone Demo & Embedded Data
1. Confirm any promoted standalone-ready routes exist in `STANDALONE_TABS` in `frontend/src/App.tsx` and have offline seeds/fallbacks in `frontend/src/apps/mollab/standalone/localApi.ts`.
2. Regenerate the curated demo JSON pack:
   ```powershell
   cd C:\mollab; .\backend\.venv\Scripts\python.exe backend\scripts\build_shareables.py --demo-only --skip-pdf --skip-office --skip-html
   ```

## 2. Run Full Verification Suite
Execute tests, TypeScript check, production build, and offline portable build cleanly:
```powershell
cd C:\mollab\backend; .\.venv\Scripts\python.exe -m pytest -v
cd C:\mollab\frontend; npx tsc --noEmit; npm run build
$env:MOLLAB_PORTABLE_DEMO='1'; npm run build:portable; Remove-Item Env:MOLLAB_PORTABLE_DEMO -ErrorAction SilentlyContinue
if (Test-Path 'C:\mollab\exports\portable_build') { Remove-Item -Recurse -Force 'C:\mollab\exports\portable_build' }
```

## 3. Capture Refreshed `1440×900` Showcase Screenshots
1. Ensure the local server serves the freshly built `frontend/dist`:
   ```powershell
   cd C:\mollab; .\manage.ps1 -Action restart -Port 8090
   ```
   - If port `8090` is held by an elevated PID that `manage.ps1` cannot restart, spawn a temporary Uvicorn daemon on port `8096` (or `8092`) serving `frontend/dist` for screenshot capture without modifying `.run/server.pid`, then terminate it once screenshots are saved.
2. Delegate screenshot capture to the `browser` subagent on `http://127.0.0.1:8090/` at `1440×900` with all tours/modals dismissed and charts/3D/SVG content settled.
3. Verify visited origin and screenshot paths against `BROWSER_HOST_FACTS`, copy into `C:\mollab\docs\screenshots\`, and inspect **every** copied PNG via `read_file` to verify crisp dark-theme layout and zero label clipping/overlap before committing:
   - Refresh core numbered files (`01`–`04`) in place so links in `docs/walkthrough-24d.md` and `docs/presentation.html` stay intact; add new feature screens sequentially (`12-`, `13-`, ...).

## 4. Update `README.md` & Run Pre-Push Gate
1. Bump `"version"` in `frontend/package.json` (which drives the app footer badge), compute exact counts directly from source (`len(AGENT_TOOL_DECLARATIONS)` in `backend/app/apps/mollab/agent.py`, `MOLLAB_GLOSSARY` key count in `frontend/src/apps/mollab/glossary.ts`, and `pytest -v` collected/passed count) instead of estimating, and update `README.md` version badges/text, module capability tables, screenshot references, and counts.
2. Verify `Settings -> Data & Cache` reports `0` entries under `Other Cached Payloads` before tagging a release.
3. Stage files (`git add -A`) and verify zero forbidden files (`.db*`, `.sqlite*`, `.xlsx`, `.env` except `.env.example`, `.pem`, `.adbkey`, `.run/`, `exports/portable_build`) and zero API/private-key matches.
4. Present the **Pre-Push Approval Summary** and wait for explicit approval before pushing (unless the user already approved pushing this release in the current turn).

## 5. Commit, Tag, Push & Publish Release
1. Commit locally on `main` and create an annotated tag (`git tag -a vX.Y.Z -m "MolLab vX.Y.Z"`).
2. Push commit and tag (`git push origin main --follow-tags`).
3. Create the GitHub Release (`gh release create vX.Y.Z --title "MolLab vX.Y.Z" --notes "..."`).
4. Confirm `CI` and `Deploy MolLab Demo to GitHub Pages` workflows triggered cleanly via `gh run list --limit 4`.
