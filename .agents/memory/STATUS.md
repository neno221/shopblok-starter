# Project Status

- **Last Updated**: 2026-12-04
- **Active Goal**: Idle — `dompurify` security audit fix merged on `main` (`PR #166`, `71ecaee4`). Awaiting Steven's explicit go-ahead before starting M8 (`T119`–`T128`) or deploy (`G11` / `T115`+).

## Completed
- Configured Antigravity Remote Agents support by vendoring `.agents/plugins/zero-rot-projects/` and tracking `.agents/memory/` in Git (`.agents/archive/` remains locally excluded via `.git/info/exclude`).
- Verified and fixed Zero-Rot cloud behavior in Remote Agents: added auto-loaded Zero-Rot instructions to root `AGENTS.md`, registered `handoff` and `project-init` as synced cloud skills (`~/.gemini/skills/`), added `-B` / `__pycache__/` ignore, raised `sessionMaxChars` to `10000` with water-filling budget allocation in `session_start.py`, and qualified `run_workflow` as optional.
- Merged **PR #166** (`71ecaee4`) from `fix/dompurify-audit-2026-12-04` into `main` via merge commit on green GitHub Actions CI (`run 47413065926`: `check` Node 22 & 24, `backend-integration`, `deploy-config`, `design-system` 3/3, `dev-console-ds`, `e2e-remote` 2/2, `e2e-smoke` 3/3, `gate`, `integrations-live`, `windows-smoke` all passed; expected `Vercel` failure ignored until G11).
- Resolved both `dompurify@3.4.17` advisories (`GHSA-qm7q-q8h9-jg8q` moderate & `GHSA-hrxw-jjj6-2g2j` high) to `dompurify@3.5.1`:
  - `posthog-js@1.447.12` and `@posthog/browser-common@0.10.8` updated inside `^3.4.13` via `pnpm-lock.yaml`.
  - Scoped `"monaco-editor@0.55.1>dompurify": "^3.5.1"` (replacing `"monaco-editor>dompurify": "^3.4.17"`) and added `"@medusajs/cloud@2.23.0>dompurify": "^3.5.1"` in `pnpm-workspace.yaml` with runtime safety checks and drop conditions.
  - Logged details in `docs/SETUP.md` (`## Audit of 2026-12-04`) and `docs/NEXT-SESSION.md`.
- Completed independent code review (`6ab56214-03b7-4de2-9f42-3ace20e83d14`, report saved to `.agents/archive/reviews/pr-166-code-review.md`) and fixed all 3 confirmed optional findings (`750bf05c`).
- Synced local `main` to `origin/main` (`71ecaee4`); verified `pnpm audit` and `pnpm audit --prod` both report `No known vulnerabilities found` on `main`.

## In Progress & Modified Files
- Working tree is **clean** on `main` (`71ecaee4`), branch `fix/dompurify-audit-2026-12-04` deleted.

## Blockers & Open Questions
- **Local Node version**: PC currently runs `node v22.22.0` (`C:\Program Files\nodejs\node.exe`), while `package.json` `engines.node` requires `>=22.23.5 <23 || >=24.22.3 <25` (`.nvmrc`: `v22.23.5`). Two local test suites (`@shopblok/scripts` `lib/checks.test.ts:59` and `@shopblok/storefront` `src/payload/config-outside-next.test.ts`) fail locally under `22.22.0` (both pass in CI on Node 22/24). Ask Steven before upgrading Node globally on PC.
- **Next milestone gate**: Do NOT start M8 (`T119`–`T128`) or deploy phase (`T115`+) without Steven's explicit go-ahead.

## Exact Next Steps
1. Wait for Steven's direction on whether to:
   - Start **M8** (`T119`–`T128`, buyers-only verified product reviews), or
   - Proceed with **G11 / deploy phase** (`T115`+), or
   - Upgrade local PC Node to `v22.23.5` (`.nvmrc`).
