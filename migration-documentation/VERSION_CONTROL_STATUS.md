# Version control status

## Finding: there is no Git repository

- No `.git` directory exists in the project folder copy (`rf-persona-intelligence/` in SharePoint), its parents within the
  connected folder, or the source archive `persona-intelligence-source.zip` [verified: `git rev-parse` fails; no `.git` entries in the archive].
- So there is **no branch, no commit ID, no history, no submodules and no Git configuration** to preserve.
- `.gitignore` exists, which shows the code was written expecting Git: it excludes `node_modules/`, `.next/`, `.storage/`,
  `.env`, `.env.local`, `*.tsbuildinfo`, `next-env.d.ts`, `coverage/`, `test-results/`, `playwright-report/` and `src/generated/`.
- No GitHub remote is referenced in the source.

## Versions found, and which is current

| Copy | Location | Files | Latest file time | Status |
|---|---|---|---|---|
| **A. Source archive** | `persona-intelligence-source.zip` in the CBGA folder (archive written 27 Sep 2026) | 282 files | 24 Sep 2026 03:31 | **Current.** Has phases 1–5b, the integration-plan work, 8 migrations and the 23 Sep E2E fixes. Exported as `rf-persona-intelligence/` |
| B. Folder copy | `Asia_CBGA Outlook 2027/rf-persona-intelligence/` (SharePoint, cloud-only placeholders) | 166 files (+ `node_modules`) | 20 Sep 2026 | **Older.** Pre-phase-5b; 3 migrations. Exported as `previous-snapshots/rf-persona-intelligence_folder-copy_2026-09-20/` |

How the two copies differ:

- 123 files exist only in A, including the telemetry, forecast, population, judge, theme and command-center components and 5 migrations.
- 7 files exist only in B:
  - `.env` and `dotenv-rename-me-to-.env.txt`, not exported (secrets);
  - `next-env.d.ts`, a generated file that `.gitignore` excludes;
  - `src/ui/shell/{SideNav,SignOutButton,StepIndicator,TopNav}.tsx`, superseded in A by the new shell (recorded in the UX changelog §4 as removed).
- Most shared files differ, with A being the later revision.

`package-lock.json` is byte-identical in both copies.

## Recommended first step after import

```bash
cd rf-persona-intelligence
git init && git add -A && git commit -m "Import RF Persona Intelligence from export 2026-12-08 (source archive of 2026-09-24)"
```

Optionally commit the folder snapshot first on a separate branch, to keep the history readable.

Nothing in this export created commits, changed branches or modified the original files.
