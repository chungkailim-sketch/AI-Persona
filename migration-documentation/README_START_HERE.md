# Start here: RF Persona Intelligence, complete application export

| | |
|---|---|
| Application | **RF Persona Intelligence**: evidence-grounded AI persona simulation and decision support (Ruder Finn Asia, CBGA Outlook 2027) |
| Version | `0.1.0` (package.json). No Git repository exists, so there is no commit ID. Source last changed 24 Sep 2026 |
| Stack | Next.js 16.3.5 · React 19.3 · TypeScript 5.7 · Prisma 7.10 · PostgreSQL 16 · Tailwind 3.4 · Vitest 5 · Playwright |
| Exported | 8 Dec 2026, 01:00 UTC, from CK Lim's `Asia_CBGA Outlook 2027` SharePoint folder |
| Deployment status | Never deployed; runs locally |

## What is in this archive

```
COMPLETE_APP_EXPORT_rf-persona-intelligence_20261208T0100Z/
├── rf-persona-intelligence/          ← THE APPLICATION (current source, byte-identical to the original archive)
├── previous-snapshots/
│   └── rf-persona-intelligence_folder-copy_2026-09-20/   ← older copy found in the folder (reference only)
├── original-archives/
│   └── persona-intelligence-source.zip                   ← the untouched original source archive
├── project-context/                  ← PRD (md + html), E2E test report, earlier run guide and integration plan
└── migration-documentation/          ← you are here
```

## Read in this order

1. **`AI_AGENT_HANDOVER.md`**: the one document an engineer or coding agent needs first.
2. `ARCHITECTURE.md`: how it is built.
3. `MIGRATION_GUIDE.md`: exact restore steps for each target environment.
4. `DEVELOPMENT_CONTEXT.md`: purpose, progress, decisions and known issues.
5. `ENVIRONMENT_VARIABLES.md`, `DATABASE_RESTORATION_GUIDE.md`, `INTEGRATIONS_AND_SERVICES.md`, `DEPLOYMENT_GUIDE.md`.
6. `UI_RECONSTRUCTION_GUIDE.md` and `screenshots/`.
7. `VERSION_CONTROL_STATUS.md`, `EXPORT_AUDIT.md`, `EXPORT_MANIFEST.json`.

## Fastest way to run it

```bash
cd rf-persona-intelligence
npm ci && cp .env.example .env    # set DATABASE_URL*, SESSION_SECRET, IP_HASH_PEPPER, bootstrap admin/domain
npx prisma generate && npx prisma migrate deploy && npx prisma db seed
npm run dev   # and, in a second terminal: npm run worker
```

On Windows: `.\local\setup.ps1`, then `.\local\start.ps1`.

## Before anything else

- **Rotate the TypeSafe API key.** It was exposed in a chat (integration plan item G1). No key is in this package.
- No secrets are included. Recreate them from `ENVIRONMENT_VARIABLES.md`.
- Put the code under Git.
