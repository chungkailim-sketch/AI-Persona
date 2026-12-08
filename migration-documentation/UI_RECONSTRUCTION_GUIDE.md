# UI reconstruction guide

The interface is fully defined in source; nothing is generated from an external design tool. To reproduce it,
restore the app and run it. To re-implement it on another stack, follow the structure below. Screenshots taken
from the restored build during this export are in `screenshots/` (see the list at the end).

## Assets

- **No `public/` folder, no image, logo, icon or font files exist in the source.** Icons are inline SVG drawn
  for the project in `src/ui/components/Icon.tsx`. The brand mark is rendered in code.
- Fonts are referenced by name only, with system fallbacks, and are not bundled or loaded:
  - display: `Source Serif 4`, then Georgia;
  - body: `Inter`, then the system UI font;
  - telemetry/code: `IBM Plex Mono`.

  Where those fonts are not installed, the fallbacks render.
- The RF brand kit was never supplied (PRD unavailable input U5). The `--color-brand` green (`#0d6b4f` light / `#52c096`
  dark) is a provisional token and still needs owner validation.

## Design tokens (`app/globals.css`, mapped in `tailwind.config.ts`)

- **Semantic colour tokens:**
  - surfaces: `--color-bg`, `surface`, `surface-raised`, `elevated`, `input`, `telemetry` (+ `telemetry-ink`), `overlay`, `grid`;
  - text: `ink`, `ink-muted`, `ink-subtle`, `code`, `link`;
  - lines: `line`, `line-strong`;
  - brand: `brand`, `brand-ink`, `brand-soft`;
  - status (each with `-soft`): `ok`, `warn`, `danger`, `info`, `pending`;
  - provenance: `observed`, `derived`, `inferred`, `simulated`;
  - chart series ×8 + track.
- **Dark theme** is its own set of values, not an inversion. It is applied by `data-theme="dark"`, or by `prefers-color-scheme`
  when the preference is `system`. A **print** block forces the light palette.
- **Motion:** `--motion-*` and `--ease-*` tokens. Under `prefers-reduced-motion`, every animation stops.
- **Contrast:** 166 token pairs are computed in `tests/unit/contrast.test.ts` (WCAG AA in both themes).
- **Breakpoints:** Tailwind defaults (no custom `screens`). Verified with no horizontal scroll at 390 px; navigation becomes a drawer on mobile.

## Navigation structure

Top bar (`TopNavigation.tsx`):

- logo and name;
- project selector with status;
- environment chip;
- global run indicator;
- theme switch;
- help;
- user menu;
- Admin, only with `admin.access`.

Side navigation (`src/ui/shell/nav.ts`), collapsible, with its state persisted in cookie `rfpi-nav`:

| Order | Label | Route | Built? |
|---|---|---|---|
| 1 | Home | `/dashboard` | Yes |
| 2 | Projects | `/projects` | Yes |
| 3 | Datasets | `/datasets` | Placeholder |
| 4 | Briefs | `/briefs` | Yes |
| 5 | Personas | `/personas` | Placeholder |
| 6 | Simulations | `/runs` | Yes |
| 7 | Reports | `/reports` | Placeholder |
| 8 | Presets (admin) | `/presets` | Placeholder |
| 9 | Settings | `/settings` | Yes |
| — | Admin | `/admin` (+ users, domains, audit, jobs, usage) | Yes |

"Placeholder" pages render `BuildStatus` ("Not available in this build"). This is deliberate: there is no fake data.

## Main user journey: the five-step project workflow

`src/ui/shell/steps.ts`; rendered by `WorkflowStepper` and the sticky `WorkflowNav` breadcrumb. Step states are
`complete | current | available | warning(reason) | blocked(reason)`. A blocked step always shows its reason.

| Step | Route | Key screens and components |
|---|---|---|
| 1 Source data | `/projects/[id]/data` | Upload; `IngestionMonitor` (15-stage `ProcessingPipeline`, `DataFlowVisualization`, `ActivityFeed`); field review; integrity findings with acknowledgement; provenance and model-processing permission; trend and forecast-gate panel |
| 2 Brief | `/projects/[id]/brief` | Question, decision, markets; hypotheses with pre-set evidence threshold; stimuli (screened) |
| 3 Personas | `/projects/[id]/personas` | Population sample builder; `CohortDashboard` (`SegmentDistributionBar`, provenance and confidence distributions); `PersonaCard`s; adherence check; approval |
| 4 Simulation | `/projects/[id]/simulate` | Plan + estimate → confirm gate; `SimulationControlRoom` (`RunStageTracker`, `DebateStageTracker`, `MetricGrid`, `PersonaStateSummary`, live `ActivityFeed`, `PreliminaryFindingsPanel`); cancel; plan rerun |
| 5 Results | `/projects/[id]/results` | Limitations block first (never collapsible); `ResultsOverview`, `PassFlagFailSummary`, findings with `FindingSeverityBadge`, evidence drawers, dissent, claim check, export with override |
| Report mode | `/projects/[id]/results/report` | `(report)` group with no chrome; print stylesheet |

## Interactive states and conventions

- Status is never colour-only: every state shows a word, an icon and a tone (`StatusBadge`, `src/ui/components/tone.ts`).
- Six async states: empty, loading (server render), processing, success, warning, failure. `ErrorState` shows a correlation ID.
- A mock-provider chip appears on every screen while `MODEL_PROVIDER=mock`, and a `SimulationNotice` appears on results.
- A polite live region (`LiveAnnouncer`) announces stage changes, failure and completion, rate-limited.
- Every chart has a table view. Scrollable regions are focusable and labelled. A skip link is present.
- The activity feed batches at 250 ms, buffers 1,000 events, renders at most 400 rows, and pauses display while the tab is hidden.

## Reproducing the UI exactly

Restore and run the app (`MIGRATION_GUIDE.md`). Sign in, create a project, upload a CSV, and walk the five steps
with `MOCK_PROVIDER_DELAY_MS=300` and the worker running. Every screen above then renders with real state.
For a pre-populated walkthrough, use the demo provisioning with Mintel databooks (`DEMO_DATASET_DIR`).

## Screenshots

See `screenshots/README.md` for the captured screens and the method used.
