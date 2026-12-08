# Screenshots

Captured on 8 Dec 2026 during this export's verification. They come from the **restored** build of `rf-persona-intelligence/` running locally:

- `next dev`, worker, PostgreSQL 16;
- `MODEL_PROVIDER=mock`;
- headless Chrome at 1440 px, and 390 px for the mobile sign-in.

The project shown is the demonstration workspace built by `npm run demo:load` from the CBGA Mintel databooks (6 markets).
The run shown is a **mock-provider** run created by the Playwright suite, so every finding on these screens is a placeholder.

| File | Screen |
|---|---|
| 01-sign-in-light | Sign-in (signed out) |
| 02-dashboard-light / -dark | Home dashboard |
| 03-projects-light | Project list |
| 04-step1-source-data-light / -dark | Step 1: ingestion monitor, governance, field review, trends |
| 05-step2-brief-light | Step 2: brief and hypotheses |
| 06-step3-personas-light | Step 3: cohort dashboard and personas |
| 07-step4-simulation-light / -dark | Step 4: simulation control room (completed run) |
| 08-step5-results-light / -dark | Step 5: results, limitations, claim check, export |
| 09-report-mode-light | Print-oriented report mode |
| 10-runs-light | Simulations list |
| 11-settings-light | Settings (appearance, sessions) |
| 12-admin / 13-admin-audit / 14-admin-usage | Admin console |
| 15-placeholder-datasets-light | An unbuilt library page ("Not available in this build") |
| 16-sign-in-mobile-390px | Sign-in at 390 px |

Notes:

- The small "Issue" badge in the bottom-left corner is the Next.js **development overlay**, not part of the app. It reflects the React duplicate-key warnings listed in `EXPORT_AUDIT.md`.
- Pages 04–09 show Mintel dataset names, segment labels and row counts, which are aggregates of licensed data. Treat them as internal to Ruder Finn.
