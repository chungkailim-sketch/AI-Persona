# Database restoration guide

## What exists and what does not

| Artifact | In the package | Location |
|---|---|---|
| Prisma schema (52 models, 21 enums) | Yes | `rf-persona-intelligence/prisma/schema.prisma` |
| Migrations (8, ordered) | Yes | `rf-persona-intelligence/prisma/migrations/` |
| Migration lock (`provider = "postgresql"`) | Yes | `prisma/migrations/migration_lock.toml` |
| Seed script (idempotent) | Yes | `prisma/seed.ts`, wired in `prisma.config.ts` |
| Prisma CLI configuration | Yes | `prisma.config.ts` (reads `DATABASE_URL`, `SHADOW_DATABASE_URL`) |
| Local database container | Yes | `local/docker-compose.yml` (PostgreSQL 16, `127.0.0.1:55432`) |
| Data dump / backup | **No** | None was found. No production database exists, and none was exported. |
| Sanitised sample dataset | **No** | The demo data comes from licensed Mintel databooks, which are not included. Test fixtures are generated inside the test suites. |

Stored procedures, triggers and row-level security policies: **none**. Access control lives in the application
layer (`src/auth/permissions.ts`). Indexes and constraints are defined in the migrations.

## Provider and extensions

- PostgreSQL 16; the project was verified on 16.
- Only the plain `pg` driver through `@prisma/adapter-pg` is needed, with no Prisma query-engine binary. No extensions are created by the migrations *(searched for `CREATE EXTENSION`; none found)*.

## Restore steps

```bash
# 1. Database server: Docker (local/docker-compose.yml), Railway Postgres, or any PostgreSQL 16
docker compose -f local/docker-compose.yml up -d   # creates 127.0.0.1:55432

# 2. Three databases: app, shadow (prisma migrate dev only), test (integration tests)
psql -h 127.0.0.1 -p 55432 -U postgres -c "create database rfpi" \
     -c "create database rfpi_shadow" -c "create database rfpi_test"

# 3. Environment (.env in rf-persona-intelligence/)
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/rfpi
SHADOW_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/rfpi_shadow
DATABASE_URL_TEST=postgresql://postgres:postgres@127.0.0.1:55432/rfpi_test

# 4. Generate the client and apply migrations in order
npx prisma generate
npx prisma migrate deploy                                  # production-safe; applies all 8
DATABASE_URL=$DATABASE_URL_TEST npx prisma migrate deploy  # test database

# 5. Seed: approved domains, first super admin, 5 locked safety controls
npx prisma db seed            # loads .env itself
# `npm run db:seed` also works, but only if the variables are already exported in the shell
```

On Windows, `local/setup.ps1` does steps 1–5 and writes `.env` with generated secrets.

## Migration sequence

1. `20260916211445_init`
2. `20260916211803_feature_flag_locked`
3. `20260916222030_brief_locked_status`
4. `20260921082404_telemetry_and_theme`
5. `20260922023401_forecast_analysis`
6. `20260922023657_population_sample`
7. `20260922024632_judge_check`
8. `20260922082111_cohort_population_sample`

The older folder snapshot in `previous-snapshots/` has only the first three. Do not point it at a database migrated by the latest build.

## Verified in this export

All 8 migrations applied cleanly to an empty PostgreSQL 16 database, producing 53 tables (52 models plus
`_prisma_migrations`). The seed ran twice without duplication. The 39-file Vitest suite, including the
integration tests that use `DATABASE_URL_TEST`, passed against it.

## Getting real data back

There is nothing to restore from this package. To rebuild the demonstration workspace:

1. Copy the Mintel databooks from the CBGA project folder (`Mintel Data/Final Data/…`).
2. Point `DEMO_DATASET_DIR` at them.
3. Set `DEMO_SIGN_IN_EMAIL` and `DEMO_SIGN_IN_CODE` (development only).
4. Run `npm run demo:load`.

Fix or account for the March 2024 file-label shift first.
