# AI agent handover — RF Persona Intelligence

You are taking over a working, tested, **never-deployed** Next.js 16 + Prisma 7 + PostgreSQL application.
Read this file, then `ARCHITECTURE.md`, `DEVELOPMENT_CONTEXT.md`, and `rf-persona-intelligence/docs/framework-notes.md`.

> Before modifying this application, inspect the complete project structure, read the architecture and migration
> documentation, understand the existing functionality, and establish a working baseline.
>
> Do not rewrite or remove existing features without identifying their purpose and obtaining authorization.
>
> Preserve existing functionality, business logic, and user experience unless explicitly instructed otherwise.
>
> If rearchitecting the application, first map existing components and dependencies to the proposed architecture,
> then create a migration plan.

## Purpose

An evidence-grounded AI persona simulation and decision-support tool for Ruder Finn Asia's CBGA Outlook 2027 research.
The workflow has five gated steps: Data → Brief → Personas → Simulate → Results. Simulated findings are always labelled
as simulation, carry non-removable caveats, and cannot be graded above `L3_PERSONA_SIMULATION`.

## Project structure

```
rf-persona-intelligence/
  app/                 Next App Router: (app) signed-in pages, (report) print view, api/, sign-in/
  src/
    auth/              OTP, sessions, permissions (can()), guards, rate limits
    server/            domain services used by server actions
    ingest/            parse → profile → quality → integrity → sensitivity → pipeline
    run/               orchestrator (8 stages), antiHerd, adherence, schemas, telemetry
    model/             callModel (budget, validation, accounting), provider (anthropic | mock)
    report/            assemble (single source), claimCheck, export, summary
    forecast/ population/ judge/ telemetry/ queue/ storage/ email/ demo/ lib/ ui/
  prisma/              schema.prisma (52 models), 8 migrations, seed.ts
  tests/               unit/ component/ integration/ (real Postgres) e2e/ (Playwright + axe)
  worker.ts            background job process
  proxy.ts             auth redirect + per-request CSP nonce
  services/timesfm/    optional Python forecasting sidecar
  experiments/         TimesFM and TypeSafe evaluation scripts and results
  local/               Windows setup/start scripts, docker-compose for Postgres
  docs/                phase-status, framework-notes, traceability, UX and integration plans
```

## Stack

Node 22, Next 16.3.5 (Turbopack, typedRoutes), React 19.3, TypeScript 5.7 strict, Tailwind 3.4, Radix, zod,
Prisma 7.10 with `@prisma/adapter-pg`, PostgreSQL 16, exceljs, Vitest 5, Playwright.

## Baseline (verified 8 Dec 2026 on a clean install)

| Check | Result |
|---|---|
| `npm ci` | OK (deprecation warnings only) |
| `prisma migrate deploy` + seed | 8 migrations, 53 tables; seed idempotent |
| `npm run typecheck` | Pass, **after** `npx next typegen` |
| `npm test` | **39 files, 642 tests, all pass** (integration against real Postgres) |
| `next build` | Pass, 34 routes + Proxy (with NODE_ENV not set to development) |
| Live smoke | Health ok; sign-in by OTP → session; 10 protected/admin pages 200; security headers present |
| `npm run test:e2e` | See `EXPORT_AUDIT.md` for the result of this export's run |
| `npm audit` | **Advisories present** in the locked tree (next, cross-spawn, sharp, unzipper, effect…) |

Reproduce it before you change anything.

## Conventions you must keep

1. **Gates are human decisions.** Never auto-advance a dataset, cohort, run or export.
   `GovernanceRecord.allowModelProcessing` (default false) is the only path for data into a prompt.
2. **One report assembly function** (`src/report/assemble.ts`). Never add a separate export path. Limitations render first and are never collapsible.
3. **Isolation first.** Personas answer alone before any debate. The brief's hoped-for conclusion and the evidence threshold never reach a persona.
4. **Every model call goes through `callModel`.** Never call a provider directly. Never request or store chain-of-thought. The key stays in `provider.ts`.
5. **Mock is always labelled** (`isMock` on runs, calls and events). A mock run can never pass the claim check.
6. **Server Actions re-authenticate and re-validate.** Use `requireUser` / `requirePermission`; denials audit `authz.denied`.
7. **Next 16 rules:** await `cookies()`, `headers()`, `params` and `searchParams`; use `proxy.ts`, not middleware; use generated `PageProps`; no server crypto in `'use client'` files.
8. **Prisma 7 rules:** import from `@/generated/prisma/client`; run `prisma generate` after schema changes; the client is constructed lazily.
9. **Telemetry:** emit at real state transitions only, through `emitTelemetry`. `safeMetadata` is allow-listed and scalar. Nothing advances on a timer.
10. **UI:** semantic tokens only (no raw colours); status uses word + icon + tone; every chart has a table view; respect reduced motion.
11. **Tests** accompany every change. Integration tests use a real database (`DATABASE_URL_TEST`), not mocks.
12. Unbuilt destinations render `BuildStatus`. Never fill a screen with illustrative data.

## Configuration

Copy `.env.example` → `.env`. The minimum is `DATABASE_URL`, `SESSION_SECRET`, `IP_HASH_PEPPER` and the bootstrap admin and domain.
Every variable is described in `ENVIRONMENT_VARIABLES.md`. The defaults run with no external accounts.

## Database setup

`npx prisma migrate deploy && npx prisma db seed`. Use three databases (app, shadow, test). See `DATABASE_RESTORATION_GUIDE.md`.

## External integrations

- **Anthropic:** never called live.
- **TypeSafe:** optional. **Rotate the leaked key first.**
- **TimesFM sidecar:** optional and not approved.
- **Email, S3, virus scan:** not implemented.

See `INTEGRATIONS_AND_SERVICES.md`.

## Build, run and test

```bash
npm ci && npx prisma generate && npx next typegen
npm run dev  +  npm run worker          # both processes
npm run typecheck && npm test
MOCK_PROVIDER_DELAY_MS=300 npm run worker &  npm run test:e2e   # e2e needs a running worker; unset APP_BASE_URL
NODE_ENV=production npx next build
```

## Known issues (short list)

- P0: rotate the TypeSafe key, sign the DPA, and name TypeSafe as a processor.
- No production email or S3 adapter, so production boot checks fail by design.
- Outdated dependencies with advisories.
- `npm run traceability` points to a missing file.
- Data caveats: Mintel label shift, duplicate-row warning, methodology breaks.

Full list: `DEVELOPMENT_CONTEXT.md` §E.

## Recommended next steps (in order)

1. `git init` and commit the import.
2. Reproduce the baseline.
3. Update `next` and the other flagged packages within their majors. Rerun audit, typecheck, tests and build.
4. Implement a real email adapter and the S3 storage adapter (behind the existing interfaces), with tests.
5. Make one small live Anthropic run with a low budget, to validate adherence and stance checks on real output.
6. Phase 6: Railway deployment (web, worker, Postgres, S3), error taxonomy, accessibility review, retention jobs.
7. Work the integration-plan P1 items: D1, B1, R1, R3, T1, T3.
8. Fix the `traceability` script, or remove it from `package.json` with authorization.

## Migration considerations

See `MIGRATION_GUIDE.md` §7. The invariants above matter more than the framework. Port them with their tests.
