# Environment variables

The application's own template is `rf-persona-intelligence/.env.example`. It holds placeholders only and is
preserved unchanged. This file adds purpose, format, source and whether each variable is required.
The validated list comes from `src/lib/env.ts`. A few extra variables are read directly elsewhere; they are marked † below.

**No real secret is included anywhere in this package.** The local project folder's `.env` and
`dotenv-rename-me-to-.env.txt` were deliberately **not** read or exported (see `EXPORT_AUDIT.md`).

| Variable | Required | Format / default | Purpose | Where the value comes from |
|---|---|---|---|---|
| `NODE_ENV` | Yes | `development` \| `production` | Production turns on the guards that refuse the dev adapters and the demo login | Set by host. **Do not export `development` while running `next build`**: the build then fails on `/_global-error` |
| `APP_BASE_URL` | Yes | URL, e.g. `http://localhost:3000` | Absolute links, redirects. Also Playwright's `baseURL` if set | Your deployment URL |
| `APP_VERSION` | No | `0.1.0` | Shown in health output | Release process |
| `DATABASE_URL` | Yes | `postgresql://user:pass@host:5432/db` | Runtime and Prisma CLI | Railway Postgres / your server |
| `SHADOW_DATABASE_URL` | Dev only | Same format | `prisma migrate dev` diffing | Separate empty database |
| `DATABASE_URL_TEST` † | Tests only | Same format | Integration tests | Separate empty database |
| `SESSION_SECRET` | Yes | ≥ 48 random bytes, base64 | Session token hashing and signing | `openssl rand -base64 48` |
| `IP_HASH_PEPPER` | Yes | Random string | Hashing IPs for rate limiting and audit | `openssl rand -hex 24` |
| `MODEL_PROVIDER` | Yes | `mock` \| `anthropic` (default `mock`) | Which model backend | Decision |
| `MOCK_PROVIDER_DELAY_MS` † | No | 0–5000 | Paces mock calls in development so live screens can be watched | Developer |
| `ANTHROPIC_API_KEY` | If `anthropic` | Secret | Live model calls | Anthropic console → host secret store |
| `ANTHROPIC_MODEL_ID` | No | Default `claude-sonnet-4-5` | Model used | Check it is still offered |
| `AI_MAX_TOKENS` | No | 4000 | Per-call output cap | Decision |
| `AI_TEMPERATURE` | No | 0.7 | Sampling temperature | Decision |
| `AI_RUN_BUDGET_USD` | No | 5 | Hard per-run cost cap | Decision |
| `AI_PROJECT_MONTHLY_BUDGET_USD` | No | 200 | Per-project monthly cap | Decision |
| `EMAIL_PROVIDER` | Yes | `dev` (only implemented) \| `postmark` \| `ses` \| `sendgrid` | Sign-in code delivery | `dev` is refused in production |
| `EMAIL_FROM` | Prod | Email address | Sender | Verified sending domain |
| `EMAIL_API_KEY` | Prod | Secret | Provider key | Email provider |
| `OBJECT_STORAGE_PROVIDER` | Yes | `local` (only implemented) \| `s3` | Upload storage | `local` is refused in production |
| `OBJECT_STORAGE_BUCKET` / `_REGION` / `_ENDPOINT` | Prod | Strings / URL | S3-compatible target | Storage provider |
| `OBJECT_STORAGE_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY` | Prod | Secrets | Storage credentials | Storage provider, bucket-scoped |
| `SCAN_PROVIDER` | No | `none` (only implemented) | Malware scanning | — |
| `QUEUE_DRIVER` | No | `postgres` (only implemented) | Job queue | — |
| `WORKER_CONCURRENCY` | No | 2 | Jobs per worker | Decision |
| `WORKER_HEARTBEAT_MS` | No | 15000 | Stall-detection heartbeat | Decision |
| `BOOTSTRAP_APPROVED_DOMAINS` | Yes (seed) | Comma list, exact domains | Who may sign in | Organisation domains |
| `BOOTSTRAP_SUPER_ADMIN_EMAIL` | Yes (seed) | Email | First super admin | Owner |
| `DEMO_SIGN_IN_EMAIL` / `DEMO_SIGN_IN_CODE` | Dev only | Email / 6 digits | Fixed demo login. The app **refuses to start** in production if set | Leave empty outside demos |
| `DEMO_DATASET_DIR` | Dev only | Folder path | Mintel databooks for demo provisioning | Local copy of licensed data |
| `TYPESAFE_API_KEY` | Optional | Secret | Judge checks | TypeSafe. **Rotate first (G1)** |
| `TYPESAFE_MODEL` | Optional | `jev-latest` | Judge model | — |
| `TYPESAFE_FEATURES` | Optional | Comma list of `sensitive,stimulus,stance` | Which checks run | `sensitive` only until the DPA is signed |
| `TIMESFM_URL` | Optional | URL | Forecast sidecar | Your TimesFM service |
| `TIMESFM_TOKEN` | Optional | Secret | Bearer token for the sidecar | Generate |
| `TIMESFM_APPROVED` | Optional | `false` | Allow shown forecasts | `true` only after legal and technical sign-off |
| `RAILWAY_REPLICA_ID` † | No | Injected by Railway | Worker identity | Platform |
| `CHROMIUM_PATH` † | Tests only | Path | Use an installed Chrome for Playwright | Local machine |
| `CI` † | Tests only | Any | Playwright retries and `forbidOnly` | CI system |

## Restoring secrets securely

1. Never commit `.env`. It is already in `.gitignore`.
2. Generate `SESSION_SECRET` and `IP_HASH_PEPPER` fresh for each environment. Rotating `SESSION_SECRET` signs everyone out.
3. Store provider keys only in the host's secret store (for example Railway variables). Locally, `local/setup.ps1` writes a `.env` with generated secrets.
4. Rotate the TypeSafe key before reuse. It was exposed in a chat (integration plan item G1).
5. The original working `.env` remains on CK's machine in the project folder, if it is still needed. Treat it as sensitive.
