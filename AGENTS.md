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
- **Unified Navigation:** Use `PageTabBar` and `SubTabBar` from `frontend/src/core/components/AlphaTabs.tsx` across top-level workbenches and sub-views instead of stacked secondary sidebars.
- **Explicit AI Execution:** Sample prompt cards in Discovery Agent pre-fill the composer rather than auto-firing so the user can choose Cloud Gemini vs. Local GPU first.

## Architecture, Parity & Build Invariants
- **Standalone Demo Parity:** Every new endpoint method added to `frontend/src/apps/mollab/api.ts` must have matching parity (implementation or explicit `requireLiveServer(...)` stub) in `frontend/src/apps/mollab/standalone/localApi.ts`. Keep `STANDALONE_TABS` in `frontend/src/App.tsx` synced with standalone-capable top-level pages.
- **Verified Backend Contracts:**
  - `chem.py` exports `render_svg` (not `mol_to_svg`).
  - `plant_translation.py` exports `diagnose_in_vitro_to_plant`.
  - QSAR scaffold CV metrics on `QsarModelDetailResponse` are `r2_scaffold_cv` and `roc_auc_scaffold_cv` (not `scaffold_r2`).
- **Windows PowerShell 5.1:** Chain commands with `;` and check `$LASTEXITCODE` (never `&&` or `||`), use `Select-String` instead of `rg`, and delete directories with `Remove-Item -Recurse -Force`.
