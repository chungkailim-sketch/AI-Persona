# End-to-end test — RF Persona Intelligence, production build

**Date:** 23 September 2026 · **Account:** demo admin (admin@rfcomms.com) · **Project:** "CBGA E2E production test — 2026-09-23 06:20"

**Environment:** the optimised production bundle (`next build` + `next start`) with the background worker and PostgreSQL 16, run in the Claude workspace. There is no production deployment on Railway yet. The app's configuration mode stays "development", because production mode refuses both the demo sign-in and the preloaded demo data by design. Model provider: mock (no key configured).

**Data:** the preloaded Mintel Global Consumer US databook from the demo account, uploaded into the new project through the normal upload form: 107,623 rows, 11 fields, five waves (March 2024 – March 2026).

## Result

**Pass, after three blocking defects were fixed.** All five steps completed through the browser, and the report was exported as Markdown and JSON. The run was then repeated on the rebuilt bundle to confirm every fix.

| Step | What was done in the browser | Outcome |
|---|---|---|
| Sign-in | One-time code, demo admin | Landed on dashboard |
| 1 · Data | New project → upload 14.6 MB CSV → acknowledge 1 finding → record provenance and permit model processing → confirm field review | **Failed first time** (defect 1). After the fix: ingested in 1.7 s, then "Yes. Every condition is met" |
| 1 · Trends | Run trend analysis and forecast gate | Forecasting refused, as designed ("5 points available; 8 needed"). Trends: 264 rising, 307 falling, 2,041 no detectable change, 72 untestable; one-step-jump warning shown |
| 2 · Brief | Research question, decision, market; hypothesis with a threshold set in advance; one stimulus | Brief ready; stimulus screened |
| 3 · Personas | Population sample (2,000 members, age groups, seed 42) → cohort from sample (6 personas, 100% coverage) → adherence check → approve | Adherence reported "not evaluated", correctly, under the mock provider; cohort approved |
| 4 · Simulate | Prepare plan → confirm → worker executes all 8 stages | Completed (mock, ~0.5 s) |
| 5 · Results | Review results → export Markdown and JSON | Support 33% (weighted 33.6%), minority retained, 2 personas moved position. Both exports produced with the limitations block and a recorded override |

The audit trail recorded every step, including 2 runs created, confirmed and completed, 3 export overrides, the population sample, and the trend request.

## Defects found and fixed

| # | Defect | Effect | Fix | Regression test |
|---|---|---|---|---|
| 1 | Server-action body limit was Next's default (1 MB; 10 MB through the proxy), below the 25 MB per-file limit the product promises | **Any real Mintel databook failed to upload**, with a generic error page | Body limits now come from `UPLOAD_LIMITS` (100 MB per upload). A total-size check was added on the server and the same check runs in the browser, so an oversized file gets a plain message | `unit/upload-limits` |
| 2 | Confirming the field review before provenance existed wrote to no row, but still reported success and an audit event | The dataset stayed blocked with no explanation. The audit log claimed a confirmation that never took effect | Now refused with a clear message. Provenance is shown above the field review on the page | `integration/governance` |
| 3 | The claim check treated the run's own computed shares (33%, 67%) and the user's hypothesis text ("18–34") as unsupported figures | Every correct report was blocked for figures, and could only be exported with an override | Shares computed from recorded votes, anti-herding metrics, figures in the brief's hypotheses and segment labels are now counted as evidence | `integration/report` |
| 4 | The run never recorded which stimulus it tested (it was in the plan hash, and the orchestrator reacted to it) | Results said "This run tested no stimulus", and the run record could not show what was tested | `stimulusIds` now carried in the plan and saved on the run | `integration/run` |

After the fixes, the second run showed "This run tested one stimulus" and **0 unsupported-figure flags**. The data page lists "Provenance and permission" before "Field review". Full suite: 39 files, 642 tests passing; typecheck clean.

## Behaving as designed, noted for the demo

- **Export still needs an override on a mock run** (9 claims refused). That is intended: no claim can rest on a mock provider. The other refusals are the checker's language rules applied to the hypothesis wording ("consumers", "proof"). Phrase hypotheses about "the simulated panel" or a named segment to avoid them.
- **The adherence check says "not evaluated"** until a live model key is configured.

## Open observations (not fixed)

- **Duplicate-rows warning (5,789 rows).** It fires on the converted Mintel long table, and its caveat ("inflate every count") travels into every report. These look like cells Mintel repeats under two headers. Worth confirming, then either de-duplicating in the converter or wording the warning for long tables.
- **Quality score reads 107,623 rows as the sample.** "Sample adequacy 100" is misleading for a cross-tab, where the real base is about 1,000 per wave.
- **No live-model coverage.** Every model-dependent stage ran on the mock provider. A live-key run is the remaining production check.
