---
description: MolLab workspace rules — UI/UX invariants, standalone demo parity, and GitHub sync gate
---

# MolLab Workspace Guidelines

## GitHub Sync Approval Gate (Option B) & Local-First Safety
- **Never** run `git push`, `gh pr merge`, or `gh release create` without explicit user approval in the current turn.
- Commit new verified work locally on `main` without asking for approval; keep `origin/main` untouched until explicitly asked to sync or push. Before pushing, present a **Pre-Push Approval Summary** containing:
  1. Unpushed commits & `git diff --stat`
  2. Secret & local-data audit (`0` tracked/staged `.db*`, `.sqlite*`, `.xlsx`, `.env*` except `.env.example`, `.pem`, `.adbkey`, `.run/`, or `exports/portable_build/`)
  3. Verification status (`pytest -v` in `backend/`, `npx tsc --noEmit`, `npm run build`, and `MOLLAB_PORTABLE_DEMO=1 npm run build:portable`)
  4. Proposed semantic version tag (e.g. `v2.5.0`)
- Always remove `exports/portable_build/` immediately after verifying `npm run build:portable`.

## UI & Scientific UX Standards
- **Dark Molecule Canvases:** Every 2D RDKit SVG preview in the web UI must render inside `.mol-svg-dark` (`#0b1426`) — never place 2D structures on raw white cards.
- **Dual-Audience Accessibility:** Analytical workbenches and summaries should preserve **`Dual View | Plain English | Chemist Detail`** modes so both non-chemists and computational chemists can read every verdict cleanly.
- **Unified Navigation:** Use `PageTabBar` and `SubTabBar` from `frontend/src/core/components/AlphaTabs.tsx` across top-level workbenches and sub-views instead of stacked secondary sidebars. Pass `wrap` and `compact` (with concise labels + descriptive `title` tooltips) on `PageTabBar` whenever a workbench has 6+ tabs so none clip offscreen at `1440×900`.
- **Table Layout & Dossier Text Hygiene:** Avoid `sticky right-0` on wide horizontally scrolling tables (it occludes adjacent columns at `scrollLeft = 0`; anchor only the left identifier column). Pair compact row action buttons with `whitespace-nowrap` and `shrink-0` icons, and never slice chemical, MoA, translocation, or regulatory strings mid-word (`s[:N]`) in HTML/PDF dossiers — let table cells wrap (`overflow-wrap: break-word`) or use word-boundary truncation (`_truncate_words`) with non-breaking spaces (`\u00a0`) before units.
- **Bi-Directional Project & Filter Sync:** Pages with local project filters (`LibraryPage`, `DiscoveryPage`, `PublicHarvestPanel`) must sync bi-directionally with `MolLabApp`'s top-bar `activeProjectId` (pushing inner pill clicks and project creation up via `onSelectProjectId`, and honoring `activeProjectId` + `projectSyncNonce` downward). Switching parent filter tabs (e.g. `ALL`/`HRAC`/`FRAC`/`IRAC`) must clear stale child selections and update displayed counts live.
- **Explicit AI Execution:** Sample prompt cards in Discovery Agent pre-fill the composer rather than auto-firing so the user can choose Cloud Gemini vs. Local GPU first.
- **External Links & Curated Media Verification:** Never hardcode external educational URLs, DOIs, or YouTube IDs from memory. Live-verify every URL (HTTP `200`), DOI (Crossref API HTTP `200`), and YouTube ID (YouTube oEmbed HTTP `200`) before committing curated reading/video lists (`watchReadData.ts`, `caseStudiesData.ts`, `pulse.py`).
- **Lightweight Draggable Overlays & Chart/State Hygiene:** Prefer lightweight floating overlays over heavy players, making them pointer-draggable by their header bar (ignoring `button, a, input`, clamping to viewport on drag/resize/toggle, and disabling pointer events over `<iframe>`/`<video>` during drag). Give Recharts charts with top `ReferenceLine` labels `margin={{ top: 22 }}` (or higher) so top labels never clip, keep SVG quadrant labels concise/two-line to prevent overlap, and clear stale compound names/selections whenever a user loads a different SMILES or switches parent tabs.

## Architecture, Parity & Build Invariants
- **Standalone Demo Parity:** Every new endpoint method added to `frontend/src/apps/mollab/api.ts` must have matching parity (implementation or explicit `requireLiveServer(...)` stub) in `frontend/src/apps/mollab/standalone/localApi.ts`. Keep `STANDALONE_TABS` in `frontend/src/App.tsx` synced with standalone-capable top-level pages.
- **Verified Backend Contracts:**
  - `chem.py` exports `render_svg` (not `mol_to_svg`).
  - `plant_translation.py` exports `diagnose_in_vitro_to_plant`.
  - QSAR scaffold CV metrics on `QsarModelDetailResponse` are `r2_scaffold_cv` and `roc_auc_scaffold_cv` (not `scaffold_r2`).
  - `db.py` `load_cache` takes `ttl_seconds` (not `max_age_seconds`).
  - `mollab_compounds` has no `moa_group` column; `mollab_agro_moa` uses `active_name`, `system`, `group_code` (not `name`, `moa_group`).
  - `agent.py` exports `AGENT_TOOL_DECLARATIONS` (not `AGENT_TOOLS`); cache stats route is `/api/mollab/cache/stats` (not `/library/cache-status`).
- **Verified Frontend Contracts & OpenChemLib v9+:**
  - `DomainProfileId` uses `"pharma"` (not `"pharma_oral"`).
  - `DescriptorsBlock.rotb` (not `rotatable_bonds`); `CompoundProfileResponse.solubility.esol_mg_ml` (not `esol.mg_per_ml`); `BenchTitrationResponse.esol_s0_mg_ml` (not `s0_mg_ml`).
  - `SaveToNotebookButton` takes `{ entryKey, buildPayload }`; `AlphaTabDotTone` is `"amber" | "emerald" | "rose" | "cyan"` (no `"violet"`).
  - Import `CanvasEditor`, `Molecule`, `SSSearcher`, `SSSearcherWithIndex`, and `CanonizerUtil` directly from `"openchemlib"` (not `"openchemlib/full"`), lazy-load via `import("openchemlib")` (chunked in `vite.config.ts`), and call `editor.destroy()` in `useEffect` cleanup for React 18 StrictMode safety.
- **Linux Shell (Atlas) & Cross-Platform Safety:** Primary host is Linux (`bash`) running `mollab.service` (`systemd`) on port `8003`. Keep helper scripts/paths cross-platform when editing code used on Windows as well.
- **Live Server Reload for Backend Edits:** `npm run build` immediately updates `frontend/dist/` served by the running Uvicorn process (`mollab.service` on port `8003`), but edited Python modules stay stale in memory until the service restarts (`sudo systemctl restart mollab.service` on Linux, or `.\manage.ps1 -Action restart -Port 8090` on Windows); verify Python changes via `pytest` and restart (or flag the restart requirement) before validating edited backend routes in the live browser.
- **Subprocess UTF-8 Safety:** External tools such as `xtb` and `boltz` emit UTF-8 output that can crash Python's `cp1252` `_readerthread` on Windows with `UnicodeDecodeError` (leaving `proc.stdout = None`). Always capture raw bytes and `.decode("utf-8", errors="replace")` or pass `encoding="utf-8", errors="replace"` to `subprocess.run` / `Popen`.
- **Compute-Gated Panels & Cached Auto-Restore:** Never auto-fire expensive compute inside `useEffect` without an error guard (which causes retry loops on HTTP 500). Gate uncached runs behind an explicit Run button with an elapsed timer + Cancel/Retry controls, and wire `/cached-panels` so cached SQLite results auto-restore on revisit.
- **Engine & Cache Registration Checklist:** Whenever adding a new compute engine or SQLite cache key prefix, register it across all four surfaces:
  1. `routers/library.py` (`_CACHE_CATEGORY_SPECS`, `table_counts`, `disk_caches`) — keep `Other Cached Payloads` at `0`.
  2. `gpu_models.py` + `ComputeGpuTab.tsx` (runtime device/memory status & diagnostics).
  3. `agent.py` (Discovery Agent tool definitions/schemas).
  4. `learnData.ts` + `glossary.ts` (Learning Center & plain-English definitions).
- **Molecule-Tab Scope & Unified Notebook Capture:** Keep only molecule-scoped tabs inside `COMPOUND_TABS` in `MolLabApp.tsx`, keep funnel/workspace tabs decoupled with explicit provenance chips, and use the project-aware `SaveToNotebookButton` instead of calling `createNotebookEntry` directly.
