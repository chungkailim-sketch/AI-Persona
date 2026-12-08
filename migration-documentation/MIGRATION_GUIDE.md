# Migration guide

Work from `rf-persona-intelligence/`, which is the current source. `previous-snapshots/` is reference only.

## 1. Environment reconstruction

| Requirement | Version | Notes |
|---|---|---|
| Node.js | 22 LTS (engines: ≥ 20) | Verified here on 22.23 with npm 10.9 |
| PostgreSQL | 16 | Docker via `local/docker-compose.yml`, or any server |
| Chrome/Chromium | Any recent | Only for `npm run test:e2e` (`CHROMIUM_PATH`, or `npx playwright install chromium`) |
| Python 3.11 | Optional | Only for `services/timesfm` and `experiments/` |
| OS | Windows (PowerShell scripts in `local/`), macOS or Linux (manual commands below) | No OS-specific code in the app |

## 2. Application restoration (exact steps)

```bash
cd rf-persona-intelligence
npm ci
cp .env.example .env     # then set DATABASE_URL, SHADOW_DATABASE_URL, DATABASE_URL_TEST,
                         # SESSION_SECRET (openssl rand -base64 48), IP_HASH_PEPPER (openssl rand -hex 24),
                         # BOOTSTRAP_APPROVED_DOMAINS, BOOTSTRAP_SUPER_ADMIN_EMAIL
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npx next typegen         # route types; needed before a standalone typecheck
npm run dev              # terminal 1 → http://localhost:3000
npm run worker           # terminal 2 — required for uploads and runs
```

Windows shortcut: `.\local\setup.ps1` once, then `.\local\start.ps1` each time. The setup script also offers a fixed demo sign-in.

To sign in locally:

1. Request a code for an address on an approved domain.
2. Read the code from the `npm run dev` terminal (the `dev` email adapter prints it there).
3. Enter the code.

## 3. Database restoration

See `DATABASE_RESTORATION_GUIDE.md`. There is no data to restore; the schema rebuilds from the 8 migrations.

## 4. Integration restoration

See `INTEGRATIONS_AND_SERVICES.md` and `ENVIRONMENT_VARIABLES.md`. Everything runs on development adapters with no
accounts. Production needs a real email adapter and an S3 adapter, both still to be written, plus an Anthropic key.

## 5. Development continuity

1. Put the source under Git immediately (`VERSION_CONTROL_STATUS.md`).
2. Establish the baseline before changing anything:

   ```bash
   npm run typecheck && npm test && npx next build      # build with NODE_ENV unset or production
   MOCK_PROVIDER_DELAY_MS=300 npm run worker &           # e2e needs a worker
   npm run test:e2e
   ```

   The expected results are in `EXPORT_AUDIT.md`.
3. Read `docs/framework-notes.md` and `docs/phase-status.md` before editing.
4. Update dependencies, since `npm audit` reports advisories as of Dec 2026. Then rerun the full suite.

## 6. By platform

| Target | Notes |
|---|---|
| **Claude Code** (any machine) | Open `rf-persona-intelligence/` as the working directory. Give the agent `migration-documentation/AI_AGENT_HANDOVER.md` first. There is no `CLAUDE.md`; you can create one from the handover's "conventions" section if you want it loaded automatically. |
| **Codex / other AI coding tools** | Same: the handover file is tool-neutral. Make sure the sandbox can reach the npm registry and run PostgreSQL. Integration tests need a real database, not mocks. |
| **Local IDE** | Standard Next.js project; the steps in §2. VS Code works without extra config. |
| **Cloud dev environment** (Codespaces, Gitpod, Railway dev) | Add a Postgres 16 service and expose port 3000. Run two processes. Playwright needs a Chromium in the image. |
| **Railway production** | See `DEPLOYMENT_GUIDE.md`. Blocked until the email and S3 adapters exist. |

## 7. Rearchitecture

If moving to another stack (for example the PRD's original Python/FastAPI backend):

1. **Keep the database contract.** The Prisma schema and migrations are the cleanest specification of the domain. Port with Alembic or keep Prisma for migrations.
2. **Port the invariants before features.** Each has tests to translate:
   - gate logic: `src/server/governance.ts`, `brief.ts`, `runs.ts`;
   - permission model: `src/auth/permissions.ts`;
   - orchestrator stage order and isolation;
   - anti-herding maths: `src/run/antiHerd.ts`;
   - claim checker: `src/report/claimCheck.ts`;
   - single report assembly: `src/report/assemble.ts`;
   - telemetry contract: `src/telemetry/contract.ts`.
3. **Map components** using `ARCHITECTURE.md` §4. Each `src/` module is already a service boundary.
4. **Keep two processes** (web + worker) and a durable queue. Jobs run for minutes.
5. **Rebuild the UI** from `UI_RECONSTRUCTION_GUIDE.md`. Tokens live in one CSS file, so they port directly.
6. **Validate parity** by running the same mock-provider run (same plan hash, same seeds) in both systems. The mock provider is deterministic, so outputs should match.

## 8. Compatibility notes

- Next 16 and Prisma 7 are recent majors with breaking changes from 15 and 6; do not "fix" code toward older idioms (`framework-notes.md`).
- `proxy.ts` runs on the Node runtime (it uses `node:crypto`). Edge-only hosts will not work as-is.
- PowerShell scripts in `local/` are Windows-only. Use §2 commands elsewhere.
- Do not export `NODE_ENV=development` during `next build`.
- The Python `__pycache__` in `experiments/typesafe/` is CPython 3.11 bytecode and can be ignored or deleted.

## 9. Validation

The restored app behaves like the original when all of these hold:

- [ ] `GET /api/health` returns `{"status":"ok", … "database":{"ok":true}}`.
- [ ] `/projects` signed out redirects to `/sign-in?next=%2Fprojects`; security headers (CSP with nonce, HSTS, DENY, nosniff) are present.
- [ ] A code request returns 202 with the generic message; the code appears in the server log; verifying it lands on `/dashboard`.
- [ ] `npm test` passes 39 files / 642 tests, including integration.
- [ ] `next build` lists 34 routes plus Proxy.
- [ ] With the worker running, an uploaded CSV moves through the pipeline and a mock run completes all stages.
- [ ] The results page shows the limitations block above findings, and the export of a mock run is blocked until overridden.
