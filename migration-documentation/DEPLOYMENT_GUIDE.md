# Deployment guide

**Current state: never deployed.** The build plan's phase 6 ("Hardening and deployment") has not started.
The source contains no CI/CD workflow, no Dockerfile for the Node app, no infrastructure-as-code and no hosting
configuration. The only container definitions are `local/docker-compose.yml` (local Postgres) and
`services/timesfm/Dockerfile` (optional sidecar).

## Build and run (any host)

```bash
cd rf-persona-intelligence
npm ci                         # from package-lock.json (lockfileVersion 3)
npx prisma generate            # writes src/generated/prisma (git-ignored)
npx prisma migrate deploy
npx prisma db seed             # first deploy only; idempotent
NODE_ENV=production npx next build
# Two processes, both required:
NODE_ENV=production npx next start -p $PORT    # web
NODE_ENV=production npm run worker             # background jobs (tsx worker.ts)
```

Without the worker, uploads stay at "received" and confirmed runs never start.

## Production preconditions (enforced by `src/lib/env.ts`)

The app reports `degraded` (HTTP 503 on `/api/health`) or refuses to start in production unless:

- `EMAIL_PROVIDER` is not `dev`, which means **implementing a real email adapter first**;
- `OBJECT_STORAGE_PROVIDER` is not `local`, which means **implementing the S3 adapter first**;
- `MODEL_PROVIDER=anthropic` has `ANTHROPIC_API_KEY`;
- `DEMO_SIGN_IN_EMAIL` and `DEMO_SIGN_IN_CODE` are empty.

As exported, the application **cannot pass its own production checks**. That is a designed refusal, not a bug.

## Planned Railway layout (from project docs)

| Service | Start command | Notes |
|---|---|---|
| `web` | `npm run build` then `npm start` | Health check `/api/health`; confirm the proxy idle timeout is ≥ 15 s for SSE heartbeats |
| `worker` | `npm run worker` | Same image and variables; graceful on SIGTERM |
| `postgres` | Railway PostgreSQL 16 | Provides `DATABASE_URL` |
| `timesfm` (optional) | `services/timesfm/Dockerfile` | CPU, ~1.5 GB RAM, volume for the ~900 MB checkpoint, private networking, bearer token |
| Object storage | External S3-compatible | Railway has no managed blob store |

Run migrations as a release step (`npx prisma migrate deploy`) before the new web and worker start.

## Security headers and routing

CSP (per-request nonce, `strict-dynamic`), HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policy
are set in `proxy.ts` and `next.config.ts`. `next.config.ts` sets `typedRoutes`, `agentRules: false`, and the Server Action
body limit, derived from `UPLOAD_LIMITS` (about 101 MB). There are no rewrite rules.

## Build outputs

None were exported. `.next/`, `node_modules/` and `src/generated/` are reproducible from the commands above. The
original project folder held a `node_modules/` (843 files, cloud-only on SharePoint), which was excluded.
