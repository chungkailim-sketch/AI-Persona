# Development context

Labels used below:

- **[V] Verified**: checked in this export, by reading the code or by running it on 8 Dec 2026.
- **[D] Documented**: stated in the project's own documents, not re-checked here.
- **[I] Inferred**: reasoned from the evidence; treat it with caution.

## A. Application purpose

**RF Persona Intelligence** is a web platform built for Ruder Finn Asia's AI Product & Strategy function (owner: CK Lim,
Chief AI Officer) to support the *Chinese Brand Global Growth Outlook 2027 (CBGA)* research programme [D].

It simulates panels of consumer personas grounded in survey evidence, chiefly Mintel Global Consumer databooks
across 15 markets. Researchers use it to test hypotheses about overseas consumers before spending on real research.
Its output is labelled decision support from a simulation, never evidence about real people [D][V: the caveats are hard-coded in `src/report/assemble.ts`].

Users are RF researchers and strategists on approved email domains. Platform administrators manage users, domains and audit.

## B. Existing features

| Feature | Status |
|---|---|
| Passwordless sign-in, sessions, roles and permissions, admin console, audit log | Complete [D]; sign-in → session → admin pages exercised live [V] |
| Step 1: CSV/XLSX ingestion, profiling, integrity findings, sensitivity detection, field review, provenance, model-processing gate | Complete [D] |
| Mintel databook adapter + demo workspace provisioning (`npm run demo:load`) | Complete, development only [D] |
| Trend analysis + 10-question forecasting gate (refuses with fewer than 8 waves; CBGA has 5) | Complete [D] |
| Step 2: brief with pre-registered thresholds, stimuli | Complete [D] |
| Step 3: population sample (seeded, quota-controlled), cohort from sample, persona adherence contrast test (MatrAIx method) | Complete; the adherence test reports "not evaluated" under the mock provider [D] |
| Step 4: deterministic 8-stage orchestrator, isolation-first debate, anti-herding, budget caps, cancel, plan rerun | Complete with mock provider; **never run live** [D] |
| Step 5: report assembly, claim checker, evidence drawers, Markdown/JSON export with recorded override | Complete [D] |
| Command-center UX: SSE telemetry, live monitors, light/dark/system theme, report mode | Complete (phase 5b) [D] |
| TypeSafe advisory judge checks | Implemented; off unless keyed [D] |
| TimesFM sidecar | Implemented; optional; not approved for shown forecasts [D] |
| Library pages: datasets, personas, reports, presets, methodology; notification settings | **Placeholders** [V] |

## C. Architecture decisions (with recorded rationale)

- **Deterministic state machine, not an agent framework (CrewAI)**, for reproducibility, audit, cost and isolation [D: PRD summary; `orchestrator.ts` header].
- **Postgres queue with `SKIP LOCKED`, not Redis**: jobs must survive restarts and be inspectable, and pilot scale does not justify a second infrastructure piece [D: `queue.ts`].
- **Isolation first:** every persona answers alone before any debate, because agreement measured after exposure tells you only that exposure happened [D].
- **One assembly function for screen and export**, so the caveats cannot be dropped [D].
- **`exceljs` instead of SheetJS** because of unfixed security advisories in SheetJS [D].
- **Tailwind 3.4, not 4**, to avoid rewriting the token layer without a security driver [D].
- **Next 16 `proxy.ts`** with a per-request CSP nonce [D: `framework-notes.md`].
- **SSE rather than WebSockets** for one-way telemetry through Railway's proxy [D].
- **Divergence from the PRD:** the PRD recommended a Python/FastAPI backend and Redis; the build is TypeScript with a Postgres queue. The language-choice rationale is not recorded [V].

## D. Development progress

| Phase | Scope | State |
|---|---|---|
| P1 | Foundation | Complete [D] |
| P2 | Identity and access | Complete [D] |
| P2b | Remaining identity work | Not started [D] |
| P3 | Data and brief | Complete [D] |
| P4 | Personas and simulation | Complete [D] |
| P5 | Results and administration | Complete [D] |
| P5b | Command-center UX | Complete [D] |
| Integration plan | TimesFM, MatrAIx-style population and adherence, TypeSafe | Steps P1/P4 done; many P0–P2 items open [D] |
| P6 | Hardening and deployment (accessibility review, error taxonomy, Railway, traceability) | **Not started** [D] |

The last source change in the archive is dated **24 Sep 2026** [V: archive timestamps]. A 23 Sep E2E report records 4 defects fixed; those fixes are present in the source [V: `upload-limits.test.ts`, `stimulusIds`, `UPLOAD_LIMITS` in `next.config.ts`].

## E. Known issues

| Issue | Severity | Source |
|---|---|---|
| TypeSafe API key was pasted into a chat; rotate before any use (G1) | **P0** | [D] integration plan |
| DPA with TypeSafe; processor named in the governance notice (G2, G3) | P0 before client content | [D] |
| No production email or S3 adapter, so production mode cannot pass its own boot checks | Blocker for deploy | [V] |
| No live model call ever made; adherence and stance checks unevaluated | High | [D] |
| `npm audit` now reports advisories in the locked tree, including `next` 16.0.0–16.4.4 (critical), `cross-spawn`, `sharp`, `unzipper`, `effect`, `source-map-js`. The 24 Sep build recorded 0 | High; update dependencies | [V] 8 Dec 2026 |
| `npm run traceability` points to `src/traceability/generate.ts`, which does not exist | Low | [V] |
| `npm run db:seed` needs variables already exported; `npx prisma db seed` works | Low | [V] |
| Standalone `npm run typecheck` fails on a fresh checkout until `npx next typegen` runs (`PageProps`) | Low | [V] |
| Exporting `NODE_ENV=development` during `next build` fails the build on `/_global-error` | Low; environment | [V] |
| Duplicate-rows warning (5,789) on converted Mintel long tables; quality score treats 107k rows as the sample | Medium (report caveats) | [D] E2E report |
| Mintel March 2024 files mislabelled by a one-market shift; US has no March 2024 wave; US series drifts by +5.3 pp | Data | [D] persona-engine run notes |
| One-step jumps around Sept 2024 look like methodology breaks; check Mintel notes before citing change | Data | [D] integration plan §3.4 |
| No virus scanning; no retention jobs; SSE polls the DB each second; no PDF/PPTX export; break-glass has no UI; no pause/resume | Medium | [D] |
| Duplicate stale copy of the app in the SharePoint folder (older build), plus `node_modules` there | Housekeeping | [V] |

## F. Future development (documented)

- **P0:** G1–G3 (key rotation, DPA, processor notice).
- **P1:**
  - legal approval of TimesFM 2.5 (G4) and sidecar deployment (G5);
  - TypeSafe cost caps (G6);
  - methodology-break marking (D1);
  - construct-mapping suggestions (B1);
  - stimulus screen (B2);
  - live stance check (S1);
  - trend context next to findings (R1);
  - report sections for trend and population (R3);
  - Playwright tests for the trend and population panels (T1);
  - traceability rows (T3).
- **P2:**
  - live trend refresh (D2);
  - multi-market comparison (D3);
  - forecast UI from Sept 2027 (D4);
  - respondent-level joint sampling (P2);
  - census raking (P3);
  - population-scale runs (S2);
  - free-text claim support (R2);
  - TypeSafe contract test (T2).
- **Phase 6:**
  - accessibility review with a screen reader;
  - error taxonomy;
  - Railway deployment;
  - traceability matrix;
  - PDF/deck export;
  - retention jobs;
  - break-glass UI;
  - virus scanning.

## G. Critical context for anyone modifying the app

1. **The caveats are the product.** Do not create a second export path, make the limitations block collapsible, raise the
   evidence grade of simulated findings, or let a mock run pass the claim check. Tests enforce most of these.
2. **Gates are human decisions.** Nothing may advance a dataset, brief, cohort, run or export automatically.
   `allowModelProcessing` is false by default and is the only thing that lets data reach a prompt.
3. **The brief's "desired conclusion" and the evidence threshold are withheld from personas by construction.** Keep it that way.
4. **Follow `docs/framework-notes.md`** (Next 16 async request APIs, `proxy.ts`, Prisma 7 driver adapter, lazy Prisma client, no server crypto in client components).
5. **Two processes.** Changes to job kinds need both `worker.ts` and the enqueuing service.
6. **Persona claims:** personas are data-informed composites of segments, not statistically representative people. Adherence (~91.5% in MatrAIx's own study) is not predictive validity [D: CK's matraix evaluation notes].
7. **No AI agent instruction files** (`CLAUDE.md`, `AGENTS.md`) exist. `next.config.ts` sets `agentRules: false`, and the project documents itself under `docs/` [V].

## Development history and conversation context

- The build was carried out through Claude sessions in CK's claude.ai Project "CBGA Outlook 2027". Those conversations are **not
  exportable** from here and are not in this package.
- Project notes that capture the outcomes, held in the claude.ai Project and summarised here rather than copied, are:
  - `claude/implementation-status.md` (17 Sep; superseded by `docs/phase-status.md`);
  - `claude/persona-platform-prd-summary.md`;
  - `claude/ux-command-center-changelog.md` (same content as `docs/ux-command-center.md`);
  - `claude/integration-plan-timesfm-matraix-typesafe.md`.
- The full PRD (`project-context/RF_Persona_Intelligence_PRD.md`, about 31,000 words, 154 numbered requirements) and its
  rendered HTML are included. The PRD refers to `../prd/prd.md` and `../plan/plan.md`. The plan file was not found
  in the project folder; the PRD is the `Outputs/` copy.
