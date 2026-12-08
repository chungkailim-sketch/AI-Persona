# Backup branch: SharePoint export of 8 Dec 2026

This orphan branch is an **archival backup**. It is not the current application.

- **Current source:** the `main` branch of this repository (110 commits, developed through 3 Dec 2026).
- **This branch:** the complete export package made on 8 Dec 2026 from the CBGA Outlook 2027 SharePoint folder. It contains:
  - `rf-persona-intelligence/`: the 24 Sep 2026 source archive, the same code imported to `main` as commit `abb6cb2`;
  - `previous-snapshots/`: an older 20 Sep folder copy;
  - `original-archives/`: the untouched source ZIP;
  - `project-context/`: the PRD and test reports;
  - `migration-documentation/`: handover docs, screenshots and a SHA-256 manifest.

The migration documentation describes the **24 Sep build**, not `main`. Its verification results (642 tests, build, e2e)
apply to that build only.

No secrets are included. `.env` files were excluded.
