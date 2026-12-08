# Export audit

Export: `COMPLETE_APP_EXPORT_rf-persona-intelligence_20261208T0100Z.zip` · performed 8 Dec 2026 · source: connected folder
`…\RFAsia AI - Documents\General\Projects\Asia_CBGA Outlook 2027` on device `rfsg-nb78`.
The original files were only read; nothing in the source folder was modified, moved or deleted.

## 1. Discovered files

| Location | Files | Notes |
|---|---|---|
| `persona-intelligence-source.zip` | 282 files (375 entries including 93 directories) | Latest source, 24 Sep 2026 |
| `rf-persona-intelligence/` (folder copy) | 166 files + `node_modules/` (843 files) | Older source, 20 Sep 2026. All files are SharePoint cloud-only placeholders; read by downloading through the device bridge |
| App-related files in the project root | `RUN-LOCALLY.md`, `E2E-test-report-2026-09-23.md`, `integration-plan-timesfm-matraix-typesafe.md`, `Claude outputs/integration-plan-…md`, `Outputs/RF_Persona_Intelligence_PRD.{md,html}` | Project context |
| claude.ai Project docs | `implementation-status`, `persona-platform-prd-summary`, `ux-command-center-changelog`, `integration-plan-…` | Read; summarised (see §4) |
| Hidden files considered | `.env`, `.env.example`, `.gitignore`, `experiments/typesafe/__pycache__/` | No `.git`, `CLAUDE.md`, `AGENTS.md`, CI workflow or IaC found |

## 2. Packaged files

| Folder | Files |
|---|---|
| `rf-persona-intelligence/` | 282 (byte-identical to the original archive; verified by `diff -r`) |
| `previous-snapshots/rf-persona-intelligence_folder-copy_2026-09-20/` | 164 |
| `original-archives/` | 1 |
| `project-context/` | 5 |
| `migration-documentation/` | 13 documents + 21 screenshot files (20 PNG + README) |

The exact list, with sizes and SHA-256 checksums, is in `EXPORT_MANIFEST.json`.

## 3. Excluded files and reasons

| Excluded | Reason | How to recover |
|---|---|---|
| `rf-persona-intelligence/.env` (folder copy) | Holds live secrets. **Not read.** | Recreate from `ENVIRONMENT_VARIABLES.md`; the original stays on CK's machine |
| `rf-persona-intelligence/dotenv-rename-me-to-.env.txt` | A filled-in env file by its name. **Not read**, as a precaution | Same as above |
| `node_modules/` (843 files, folder copy) | Reproducible from `package-lock.json` (identical in both copies); platform-specific binaries | `npm ci` (verified) |
| `.next/`, `src/generated/`, `next-env.d.ts` | Build outputs, ignored by `.gitignore` | `next build`, `prisma generate`, `next typegen` |
| Project-root `integration-plan-timesfm-matraix-typesafe.md` | Byte-identical (MD5) to `rf-persona-intelligence/docs/` copy | Already packaged |
| Mintel databooks (`Mintel Data/…`, 90 `.xlsx`) | Licensed third-party data, not application code | Stay in the CBGA folder; used by `npm run demo:load` |
| Other CBGA deliverables (decks, CSVs, GEO audit, persona-engine report bundle, Brief/) | Research outputs and a separate earlier analysis pipeline, not part of this application | Stay in the CBGA folder |
| claude.ai conversation history | Not exportable from this environment | Remains in the claude.ai Project "CBGA Outlook 2027" |
| claude.ai Project notes (4) | Not copied verbatim: their content is superseded by or duplicated in `docs/phase-status.md`, `docs/ux-command-center.md`, `docs/integration-plan-…` and the PRD; key points summarised in `DEVELOPMENT_CONTEXT.md` | In the claude.ai Project |
| `../plan/plan.md` referenced by `docs/README.md` | Not found in the connected folder | Unknown; possibly never saved to SharePoint |

## 4. Missing dependencies

- The `npm run traceability` script points to `src/traceability/generate.ts`, which **does not exist** in either copy.
- No implemented adapter for production email, S3 storage or virus scanning (interfaces only).
- TimesFM model weights download at runtime and are not in the package.

## 5. Unavailable artifacts

There is no Git history, no database dump, no production deployment or configuration, no CI/CD, no brand kit, no bundled
fonts or image assets (none exist), and no conversation exports.

## 6. External resources needing manual restoration

PostgreSQL; Anthropic API key; TypeSafe key (**rotate first**, plus DPA); TimesFM service and licence approval; email
provider and sending domain; S3-compatible bucket; Railway project. See `INTEGRATIONS_AND_SERVICES.md`.

## 7. Validation results

Run in a clean Linux workspace: Node 22.23.4, npm 10.9.9, PostgreSQL 16, Google Chrome. The application was run with
generated throwaway secrets and `MODEL_PROVIDER=mock`, and no production resources were touched.

| Check | Result |
|---|---|
| Archive opens; every entry readable (`unzip -t`) | **PASS** |
| Archive's app source equals the original source archive (`diff -r` after extraction) | **PASS** |
| SHA-256 of every packaged file matches the manifest after extraction | **PASS** (see §10) |
| Nested directories and hidden files preserved (`.env.example`, `.gitignore`, `__pycache__`) | **PASS** |
| Symlinks | **PASS**: none present |
| File permissions | NOT VERIFIED: the sources are Windows/SharePoint files with no meaningful POSIX modes. `local/*.ps1` need no execute bit |
| Secret scan (Anthropic/OpenAI/AWS/GitHub/Slack key patterns, private keys, credentialed DB URLs, generic key/token assignments) | **PASS**. Only hits: `postgres:postgres@localhost:55432` in `local/setup.ps1` and `local/docker-compose.yml` (documented local-only container credentials) and the published development demo code `010101`. Neither is a real secret |
| Personal data check | **PASS**. Emails found are test fixtures (`*@example.com`) and the demo account `admin@rfcomms.com` |
| `npm ci` (clean extraction) | **PASS**, deprecation warnings only |
| `prisma generate` / `migrate deploy` (8 migrations) / `db seed` | **PASS**: 53 tables; seed idempotent. `npm run db:seed` needs exported variables; `npx prisma db seed` works directly |
| `npm run typecheck` | **PASS** after `npx next typegen` (fails without it on a fresh checkout: `PageProps` not found) |
| `npm test` (unit, component, integration on real Postgres), clean extraction | **PASS**: 39 files, 642 tests |
| `next build`, clean extraction | **PASS**: 34 routes + Proxy. Fails if `NODE_ENV=development` is exported during the build |
| App start (`next dev`) + worker | **PASS** |
| Critical functionality (live smoke) | **PASS**: health `ok` (config + db); signed-out redirects keep `next`; CSP nonce, HSTS, `X-Frame-Options: DENY`, `nosniff` present; OTP request 202 with generic body; code verified, session set; 10 signed-in and admin pages return 200 |
| Demo provisioning (`npm run demo:load`, Mintel databooks from the CBGA folder, test only) | **PASS**: 6 datasets, 31 files, 700,498 rows, approved cohort of 8 |
| `npm run test:e2e` (Playwright + axe) | **PASS**: 50 passed, 2 skipped, 0 failed. The first full run failed 13 tests only because no demo project existed; after `demo:load`, those spec files passed 16/16 |
| `npm audit` | **FAIL** (new since the 24 Sep build reported 0): advisories in `next` 16.0.0–16.4.4 (critical), `cross-spawn` (critical), `sharp`, `unzipper`, `effect`, `source-map-js` (high), and others (moderate) |
| Production mode (`next start` with `NODE_ENV=production`) | NOT VERIFIED as a working deployment. By design it refuses the dev email and storage adapters, and no production adapters exist |
| Live model run | NOT VERIFIED: no API key; never done in the project's history either |
| TimesFM sidecar, TypeSafe judge | NOT VERIFIED: optional, need keys or a model download |
| Windows scripts `local/setup.ps1`, `start.ps1` | NOT VERIFIED: Linux workspace |

Warnings observed: React "unique key" warnings in `SimulationControlRoom` and duplicate keys in the claim-check list on the results page.
They are cosmetic, but they indicate that list items with identical text can be dropped. Recorded as a minor defect.

## 8. Remaining migration risks

1. **Dependency advisories.** Update `next` and the flagged packages, then rerun the full suite (which is green today).
2. **Production cannot boot** until email and S3 adapters are written; there is no deploy configuration.
3. **Leaked TypeSafe key** (G1) and the missing DPA (G2/G3).
4. **No live-model validation.** Behaviour against a real model is untested.
5. **No version control.** Start Git immediately; two divergent copies existed.
6. **Licensed Mintel data** is needed to reproduce the demo and four of the e2e spec files; it is not portable with the code.
7. **Stale duplicate in SharePoint.** The older folder copy could be mistaken for the current source. Use `rf-persona-intelligence/` from this export, or the original archive.

## 9. Completeness statement

Every accessible application file is either packaged or listed above with a reason. The export is **complete for
source, configuration templates, schema, tests, scripts, docs and context**. It is **not lossless for runtime state**,
because no database contents, secrets, Git history or deployments existed to capture or could be captured.

## 10. Checksums

`EXPORT_MANIFEST.json` covers every packaged file except itself and this audit (to avoid a checksum loop).
- SHA-256 of `EXPORT_MANIFEST.json`: `d163aa4fc14279000b78f74a5cc736e45f39624e09f3963e58e3eba5422808ef`
- The SHA-256 of this audit and of the final ZIP are reported in the export summary delivered with the archive.
