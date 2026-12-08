# Integrations and external services

Only code was exported. **No external account, key, database, bucket, deployment or approval was
transferred.** Each service below must be provisioned and connected again by its owner.

Every integration has a development default that needs no account. The app runs end to end with
`MODEL_PROVIDER=mock`, `EMAIL_PROVIDER=dev`, `OBJECT_STORAGE_PROVIDER=local`, `SCAN_PROVIDER=none`.
`src/lib/env.ts` refuses the dev adapters when `NODE_ENV=production`.

| # | Service | Status in code | Required for |
|---|---|---|---|
| 1 | PostgreSQL 16 | Implemented | Always |
| 2 | Anthropic Messages API | Implemented, never called live | Live simulations |
| 3 | TypeSafe System One | Implemented, advisory, off unless keyed | Optional judge checks |
| 4 | TimesFM 2.5 sidecar | Implemented (Python service + client) | Optional backtests and forecasts |
| 5 | Transactional email | **Interface only** | Production sign-in |
| 6 | S3-compatible object storage | **Interface only** | Production uploads |
| 7 | Malware scanning | **Not implemented** | Production hardening |
| 8 | Railway hosting | Planned; nothing deployed | Production |
| 9 | Mintel databooks | Data source (licensed), not a service | Demo workspace |

---

## 1. PostgreSQL 16

- **Purpose:** the system of record, the job queue (`Job`, `SKIP LOCKED`) and the telemetry stream.
- **Code:** `src/lib/prisma.ts` (lazy client via `@prisma/adapter-pg`), `prisma/schema.prisma`, `prisma.config.ts`, `src/queue/queue.ts`.
- **Configuration:** `DATABASE_URL` (runtime and CLI), `SHADOW_DATABASE_URL` (only for `prisma migrate dev`), `DATABASE_URL_TEST` (integration tests).
- **Authentication:** connection string credentials.
- **Setup:** see `DATABASE_RESTORATION_GUIDE.md`.
- **Cannot be exported:** no database dump was made or found. Any data in a previous local database lives only on the machine that ran it.

## 2. Anthropic (live model provider)

- **Purpose:** persona answers, reactions, debate and synthesis.
- **Code:** `src/model/anthropic.ts` (POST `https://api.anthropic.com/v1/messages`, headers `x-api-key` and `anthropic-version`), `src/model/provider.ts`, `src/model/client.ts`.
- **Configuration:** `MODEL_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_ID` (default `claude-sonnet-4-5`), `AI_MAX_TOKENS`, `AI_TEMPERATURE`, `AI_RUN_BUDGET_USD`, `AI_PROJECT_MONTHLY_BUDGET_USD`.
- **Authentication:** API key, server-side only. The key never leaves `provider.ts`.
- **Status:** no live call has ever been made (per `docs/phase-status.md` and the 23 Sep E2E report). The adherence check and the stance judge stay "not evaluated" until a key is set.
- **To reconnect:**
  1. Issue an organisation API key.
  2. Put it in the host's secret store.
  3. Set `MODEL_PROVIDER=anthropic` and confirm a model ID currently offered on your account.
  4. Run one small cohort with a low `AI_RUN_BUDGET_USD`.

## 3. TypeSafe System One (judge, optional)

- **Purpose:** advisory second opinions, which never block on their own:
  - sensitive-field check, which sends field **names** only;
  - stimulus prompt-injection screen;
  - persona stance/rationale consistency.
- **Code:** `src/judge/typesafe.ts` (POST `https://api.typesafe.ai/v1/systemone`), `src/judge/checks.ts`; evaluation harness in `experiments/typesafe/`.
- **Configuration:** `TYPESAFE_API_KEY`, `TYPESAFE_MODEL` (`jev-latest`), `TYPESAFE_FEATURES` (`sensitive`; add `stimulus,stance` only after the DPA).
- **Authentication:** API key.
- **Open P0 items (from `docs/integration-plan-timesfm-matraix-typesafe.md`):**
  - **G1:** rotate the TypeSafe key, which was pasted into a chat. No key was found in any exported file.
  - **G2:** sign a data-processing agreement.
  - **G3:** name TypeSafe as a processor in the governance notice.
- **Failure policy:** if the service is down, it returns null and the in-code checks remain the floor.

## 4. TimesFM 2.5 sidecar (optional)

- **Purpose:** backtest evaluation and, once approved, forecasts behind the 10-question gate (`src/forecast/gate.ts`).
- **Code:**
  - client: `src/forecast/timesfm.ts`;
  - service: `services/timesfm/` (`server.py`, `Dockerfile`, `requirements.txt`, README);
  - experiments: `experiments/timesfm/`.
- **Configuration:** `TIMESFM_URL`, `TIMESFM_TOKEN` (shared bearer secret), `TIMESFM_APPROVED` (keep `false` until legal and technical sign-off).
- **Model:** `google/timesfm-2.5-200m-pytorch`, Apache-2.0. The service refuses TimesFM 3.0 (non-commercial weights).
- **Resources:** about 1.5 GB RAM on CPU and about 800–900 MB of weights, downloaded on first start. Give it a volume on Railway.
- **Cannot be exported:** the model weights (downloaded at runtime). Legal approval U3 / G4 is still open.

## 5. Transactional email

- **Purpose:** deliver sign-in codes.
- **Code:** `src/email/adapter.ts`. `EMAIL_PROVIDER` accepts `dev|postmark|ses|sendgrid`, but **only `dev` is implemented**. `dev` prints the code in the server log. Selecting any other provider throws at send time by design.
- **Configuration:** `EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_API_KEY`.
- **To reconnect:** implement one provider in `src/email/adapter.ts`, set up the sending domain (SPF/DKIM), then set the variables.

## 6. Object storage

- **Purpose:** uploaded files. Bytes never go into the database.
- **Code:** `src/storage/adapter.ts`. Only `local` is implemented (writes under `.storage/`); it is refused in production. `s3` is accepted by the schema but not implemented.
- **Configuration:** `OBJECT_STORAGE_PROVIDER`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_REGION`, `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY`.
- **To reconnect:** implement the S3 adapter, create a bucket (Railway has no managed blob store; the PRD suggests an external S3-compatible store) and scope the credentials to that bucket.

## 7. Malware scanning

`SCAN_PROVIDER` accepts `none|clamav|external`, but only `none` exists. Each file records `scanStatus=NOT_SCANNED`, and the UI says "Not performed".

## 8. Railway (hosting)

- **Planned layout (from docs):**
  - web service: `next start`;
  - worker service: `npm run worker`;
  - Railway PostgreSQL;
  - optional TimesFM service.
- **Status:** nothing is deployed (phase 6 not started).
- **Code touchpoints:** `RAILWAY_REPLICA_ID` is read for the worker ID.
- **Check:** confirm Railway's proxy idle timeout is at least the 15 s SSE heartbeat.

## 9. Mintel Global Consumer databooks (data, not a service)

- **Purpose:** the source of the demonstration workspace and the CBGA evidence.
- **Code:** `src/demo/mintel.ts` (adapter), `src/demo/provision.ts`, `scripts/demoLoad.ts`.
- **Configuration:** `DEMO_DATASET_DIR` (a folder of `.xlsx` databooks), plus `DEMO_SIGN_IN_EMAIL` and `DEMO_SIGN_IN_CODE`. Both are refused in production.
- **Not exported:** the databooks are licensed Mintel content. They sit in the CBGA project folder under `Mintel Data/Final Data/`, outside this package.
- **Known defect:** the March 2024 files are mislabelled by a one-market shift (per the 16 Sep persona-engine run notes).
