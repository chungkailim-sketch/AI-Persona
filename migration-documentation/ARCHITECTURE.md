# Architecture — RF Persona Intelligence

Source of truth for this document: the code in `../rf-persona-intelligence/` (build dated 24 Sep 2026),
its own docs (`docs/phase-status.md`, `docs/framework-notes.md`, `docs/ux-command-center.md`,
`docs/integration-plan-timesfm-matraix-typesafe.md`) and the PRD in `../project-context/`.
Statements marked *(inferred)* are reasoned from code structure rather than stated in a doc or verified by running.

---

## 1. Application overview

An evidence-grounded AI persona simulation and decision-support platform built by Ruder Finn Asia
for the *CBGA Outlook 2027* programme. A research team:

1. **Data** — uploads survey evidence (CSV/XLSX, including Mintel "Global Consumer" databooks), which
   a background worker parses, profiles and integrity-checks; a named person reviews fields, records
   provenance and grants (or withholds) permission for model processing.
2. **Brief** — writes a research question, the decision that hangs on it, markets, hypotheses with an
   evidence threshold set *before* any run, and optional stimuli.
3. **Personas** — builds a cohort (optionally from a seeded, quota-controlled population sample) and approves it.
4. **Simulate** — prepares a run plan with a cost estimate, confirms it, and a deterministic orchestrator
   runs independent assessment → reaction → structured debate (anti-herding) → synthesis.
5. **Results** — reads a report whose limitations block cannot be removed, checks claims, and exports
   Markdown/JSON (a blocked export can be overridden only with a written reason that is written into the file).

Every step is gated by a human decision; nothing advances automatically.

## 2. Technology stack

| Layer | Technology (version from `package.json` / lockfile) |
|---|---|
| Runtime | Node.js ≥ 20 (`engines`); developed and verified on Node 22 |
| Web framework | Next.js 16.3.5 — App Router, Turbopack, `typedRoutes`, `proxy.ts` (replaces middleware) |
| UI | React 19.3, Tailwind CSS 3.4, Radix UI primitives, react-hook-form + zod |
| Language | TypeScript 5.7, `strict` + `noUncheckedIndexedAccess` |
| ORM / DB | Prisma 7.10 (`prisma-client` generator → `src/generated/prisma`, driver adapter `@prisma/adapter-pg`), PostgreSQL 16 |
| Queue | PostgreSQL `SELECT … FOR UPDATE SKIP LOCKED` on the `Job` table (no Redis) |
| Spreadsheet parsing | exceljs (SheetJS removed for security advisories) |
| AI | Anthropic Messages API via `fetch` (`src/model/anthropic.ts`); seeded mock provider for development |
| Optional sidecars | TimesFM 2.5 forecasting service (Python/FastAPI-style `services/timesfm/server.py`, Dockerfile); TypeSafe System One judge API |
| Tests | Vitest 5 (unit, component with jsdom, integration against real PostgreSQL), Playwright + axe-core |

## 3. Frontend architecture

- **Route groups** under `app/`:
  - `(app)/` — signed-in shell (`ApplicationShell`, top bar, collapsible side nav, workflow stepper).
    Pages: `dashboard`, `projects`, `projects/[projectId]/{data,brief,personas,simulate,results}`,
    `briefs`, `runs`, `settings`, `admin/{users,domains,audit,jobs,usage}`, and placeholder library pages
    `datasets`, `personas`, `reports`, `presets`, `methodology` (render "Not available in this build").
  - `(report)/projects/[projectId]/results/report` — chrome-less, print-oriented report mode.
  - `sign-in/` — two-stage passwordless form.
- **Mutations** are Next.js Server Actions (`actions.ts`, `runActions.ts`, `exportActions.ts` beside pages).
  Each re-authenticates and re-validates, because every action is reachable at a public URL.
- **Live views** (`IngestionMonitor`, `CohortDashboard`, `SimulationControlRoom`, `ResultsOverview`) subscribe
  through `src/ui/live/useTelemetryStream.ts` — SSE first, polling fallback after three failures.
- **Design system**: semantic CSS custom properties in `app/globals.css` (light + dark sets, motion tokens),
  mapped in `tailwind.config.ts`; components in `src/ui/components/` and `src/ui/shell/`. See `UI_RECONSTRUCTION_GUIDE.md`.

## 4. Backend architecture

Two processes against one database:

```mermaid
flowchart LR
  B[Browser] -- HTTPS --> W["Next.js web process<br/>pages · server actions · API routes · proxy.ts"]
  W -- Prisma/pg --> DB[(PostgreSQL 16)]
  WK["Worker process<br/>worker.ts (tsx)"] -- SKIP LOCKED claim / heartbeat --> DB
  W -- enqueue Job --> DB
  WK -- writes TelemetryEvent --> DB
  W -- SSE reads TelemetryEvent --> B
  W & WK -- HTTPS --> A[Anthropic API<br/>optional]
  W & WK -- HTTPS --> T[TypeSafe API<br/>optional]
  W & WK -- HTTP + bearer --> F[TimesFM sidecar<br/>optional]
  W & WK -- adapter --> S[(Object storage<br/>local .storage/ in dev)]
```

| Module | Responsibility |
|---|---|
| `src/auth/` | OTP issue/verify (scrypt, salted, constant-time), sessions (hashed token, idle + absolute expiry), permissions (`can()`), guards, rate limits, dev bootstrap |
| `src/server/` | Domain services: projects, datasets, governance, brief, personas, runs, admin, workflow state, activity |
| `src/ingest/` | Parse (CSV/XLSX, header detection, formula stripping, length caps), profile, quality score, integrity findings, sensitivity detection, pipeline (13+ recorded stages) |
| `src/run/` | Orchestrator (fixed 8-stage state machine), anti-herding metrics, persona adherence contrast test, run telemetry, zod schemas for model answers |
| `src/model/` | Single `callModel` entry point (budget, schema validation + one repair retry, `ModelCall` accounting), provider boundary (Anthropic / mock), context assembly |
| `src/report/` | One `assemble()` for screen and every export, claim checker, Markdown/JSON export, summary |
| `src/forecast/` | Series extraction, trend statistics, 10-question forecasting gate, TimesFM client |
| `src/population/` | Seeded, quota-controlled synthetic population from long survey tables; cohort-from-sample |
| `src/judge/` | TypeSafe advisory checks (sensitive field names, stimulus injection, stance consistency) |
| `src/telemetry/` | Event contract (zod), emit (never throws, allow-listed metadata), read, reduce, scope |
| `src/queue/queue.ts` | Durable Postgres job queue with heartbeat stall recovery |
| `src/storage/`, `src/email/` | Adapters; dev adapters refused in production by `loadEnv()` |
| `src/demo/` | Mintel databook adapter and one-time demonstration workspace provisioning (dev only) |
| `src/lib/env.ts` | Zod-validated environment, production guards, integration status without exposing secrets |
| `worker.ts` | Job loop: claim → execute (ingest, provision, run, population, forecast…) → heartbeat → graceful SIGTERM |

### Run orchestration stages (`src/run/orchestrator.ts`)

1 `PREPARING_CONTEXT` → 2 `GENERATING_PERSONAS` → 3 `INDEPENDENT_ASSESSMENT` (every persona alone) →
4 `CONSUMER_REACTION` → 5–7 debate (≥ half the panel argues against the majority; reconsideration; anti-herding) →
8 synthesis. Same plan hash + seeds ⇒ same request sequence; with the mock provider, identical answers.

Hard ceilings in code: panel findings are graded `L3_PERSONA_SIMULATION` and can never be `CONFIRMED`;
detected herding forces `CONTESTED`; panels under three are reported as too small.

## 5. Database architecture

- 52 models and 21 enums in `prisma/schema.prisma` (53 tables after migration, including `_prisma_migrations`).
- 8 migrations, applied in order:

| Migration | Adds |
|---|---|
| `20260916211445_init` | Full base schema |
| `20260916211803_feature_flag_locked` | Locked feature flags (safety controls) |
| `20260916222030_brief_locked_status` | Brief locking |
| `20260921082404_telemetry_and_theme` | `TelemetryEvent` (append-only, bigserial `seq`), `User.themePreference` |
| `20260922023401_forecast_analysis` | `ForecastAnalysis` |
| `20260922023657_population_sample` | `PopulationSample` |
| `20260922024632_judge_check` | `JudgeCheck` |
| `20260922082111_cohort_population_sample` | Cohort ↔ population sample link |

Model groups: identity (`User`, `ApprovedDomain`, `OtpChallenge`, `Session`, `Workspace`); projects
(`Project`, `ProjectMember`); data and governance (`Dataset`, `DatasetVersion`, `SourceFile`, `DatasetField`,
`QualityComponent`, `IntegrityFinding`, `GovernanceRecord`, `ProjectDataset`, `EvidenceChunk`); brief
(`Brief`, `Hypothesis`, `Stimulus`); personas (`Cohort`, `Persona`, `PersonaVersion`, `PersonaAttribute`);
runs (`Run`, `RunConfig`, `RunConfigDataset`, `RunStep`, `Job`, `ModelCall`, `SimulatedResponse`);
findings (`Finding`, `EvidenceRef`, `PersonaVote`, `AntiHerdMetric`, `Synthesis`, `Recommendation`, `Dissent`, `ReportExport`);
configuration (`PromptTemplate`, `ModelSetting`, `PersonaTemplate`, `Preset`, `EvaluationMetric`, `FeatureFlag`, `RetentionPolicy`);
observability (`AuditEvent`, `Notification`, `AnalyticsEvent`, `TelemetryEvent`); analysis (`ForecastAnalysis`, `PopulationSample`, `JudgeCheck`).

Uploaded bytes are never stored in the database — only in the storage adapter, keyed by generated paths.

## 6. API structure

| Route | Method | Purpose |
|---|---|---|
| `/api/health` | GET | Config + database checks; 503 when degraded |
| `/api/auth/request-code` | POST | Issue OTP; identical 202 for every outcome (enumeration resistance) |
| `/api/auth/verify-code` | POST | Verify OTP, set session cookie, return redirect |
| `/api/auth/sign-out` | POST | Revoke session |
| `/api/me/theme` | POST | Persist theme preference |
| `/api/me/activity` | GET | Current user activity |
| `/api/projects/[projectId]/events` | GET | SSE telemetry stream (bounded ≤ 4 min, heartbeats, `Last-Event-ID`) |
| `/api/projects/[projectId]/events/poll` | GET | Polling fallback |
| `/api/projects/[projectId]/runs/[runId]/telemetry` | GET | NDJSON telemetry export |

Everything else is Server Actions co-located with pages.

## 7. Authentication and authorization

- Passwordless one-time code, exact-domain allowlist (`ApprovedDomain`), scrypt-hashed codes, 10-minute expiry,
  5-attempt cap, 60 s resend cooldown, 5/hour per address, 20/hour per IP (database-backed).
- Session: 256-bit token in an httpOnly cookie; only SHA-256 hash stored; 8 h sliding idle, 7 d absolute; server-side revocation.
- `proxy.ts` only checks cookie presence and redirects with a validated `next`; it also issues the per-request CSP nonce.
- 7 system roles, 3 project roles, 30 permissions, single `can()`; roles grantable only strictly below the actor's rank;
  `/admin` returns 404 to non-admins; platform admins see no project by virtue of the role.
- Every denial writes `authz.denied` to the append-only audit log.

## 8. State management

Server-first: data is read in Server Components and mutated via Server Actions, then `refresh()`/revalidation.
Client state is local React state plus the telemetry reducer (`src/telemetry/reduce.ts`) fed by the SSE hook.
Theme preference: user profile + first-party cookie + `localStorage`; root layout renders `data-theme` server-side (no flash, no inline script).

## 9. Data flow

Upload → `SourceFile` + storage → `Job(ingest)` → worker parses/profiles → `DatasetField`, `IntegrityFinding`,
`QualityComponent` → status `READY_FOR_REVIEW` → human governance (`GovernanceRecord.allowModelProcessing`) →
evidence usable by brief/personas → run plan (hash) → confirm → `Job(run)` → `ModelCall`s, `SimulatedResponse`s,
`PersonaVote`s, `AntiHerdMetric` → `Finding`/`Synthesis`/`Dissent` → `assemble()` → screen + export (`ReportExport`).
`TelemetryEvent` rows are written at every real transition and streamed to the browser.

## 10. External integrations

Anthropic (live model), TypeSafe System One (advisory judge), TimesFM 2.5 sidecar (forecast/backtest),
transactional email provider (interface only; none wired), S3-compatible object storage (interface; local adapter only),
malware scanner (none; recorded honestly as "not performed"). Details: `INTEGRATIONS_AND_SERVICES.md`.

## 11. Infrastructure

Target per the docs: Railway — one web service, one worker service, Railway PostgreSQL, external S3-compatible storage,
optional TimesFM CPU service with a volume. **Nothing is deployed** (phase 6 "Hardening and deployment" not started).
Local: `local/docker-compose.yml` runs PostgreSQL 16 on `127.0.0.1:55432`; `local/setup.ps1` / `local/start.ps1` for Windows.

## 12. Build and deployment architecture

`npm ci` → `prisma generate` → `next typegen` (needed before a standalone `tsc`) → `next build` (Turbopack, full TS check) →
`next start` + `npm run worker`. Migrations via `prisma migrate deploy`; seed via `prisma db seed`. No Dockerfile for the
Node app and no CI workflow exist in the source. See `DEPLOYMENT_GUIDE.md`.

## 13. Known architectural limitations

- SSE reads the database once a second per open stream; switch to `LISTEN/NOTIFY` at scale.
- `TelemetryEvent` and other append-only tables have no retention job; `RetentionPolicy` exists without enforcement.
- Persona generation is synchronous (not streamed).
- No virus scanning; no production email or object storage adapter implemented.
- Exports are Markdown and JSON only (no PDF/PPTX).
- Break-glass access modelled but has no UI. Pause/resume of runs not implemented.
- Variant (A/B) comparison, population weighting and statistical tests are not executed by the orchestrator.
- The PRD recommended a Python (FastAPI) backend and Redis transport; the build is TypeScript end to end (except the
  TimesFM sidecar) with a Postgres queue. The queue choice is justified in `src/queue/queue.ts`; the reason for the
  language choice is not recorded in the files examined.
- `EMAIL_PROVIDER` accepts `postmark|ses|sendgrid`, `OBJECT_STORAGE_PROVIDER` accepts `s3`, `SCAN_PROVIDER` accepts
  `clamav|external`, and `QUEUE_DRIVER` accepts `redis`, but **none of those adapters is implemented** (verified by
  searching `src/`). Selecting one fails loudly; production currently cannot boot cleanly without implementing at
  least an email and an object-storage adapter.
- Worker job kinds: `ingest`, `simulate`, `trend_analysis`, `demo_provision` (`worker.ts`).
