/**
 * The roundtable report as 16:9 slides, in the order of the RF sample report:
 *
 *   cover → about the engine → market potential (map) → market entry (heatmap) → the cast →
 *   the roundtable → openness heatmap and takeaways → every roundtable and hypothesis test, one
 *   slide each → one profile per persona → communications
 *   recommendation → method and limits.
 *
 * Every figure is computed in code (src/roundtable/report.ts); the model's words (quotes, takeaways,
 * advice) are shown as written and the personas are labelled illustrative. Interface wording is
 * English and goes through the interface translation like the rest of the app.
 */
import type { ReactNode } from 'react';
import { ReportLogos } from './ReportLogos';
import { cn } from '../cn';
import { band, ENTRY_WEIGHTS, GEO_GATE, PILLAR_LABEL, PILLAR_SHORT, POTENTIAL_WEIGHTS, TIERS, type Pillar, type TierKey } from '@/roundtable/marketIndex';
import type { Report, ReportHypothesisEntry, ReportPersona, ReportRoundtableEntry } from '@/roundtable/report';
import { fmtDate } from '@/lib/time';
import { MarketMap, TIER_FILL } from './MarketMap';
import { MarketHeader, PersonaAvatar, PersonaCard, TierHeader, keyStats } from './PersonaCard';
import { FitBox, ScaledSlide } from './ScaledSlide';
import { BrandProvider } from './BrandContext';
import { SlideGroup } from './SlideGroup';
import { brandStyle, type BrandTheme } from '@/report/brandTheme';
import type { ReportExtra } from '@/report/reportExtras';
import type { GeoContent } from '@/geo/audit';
import { BRIEF_FIELDS } from '@/creative/fields';

const TIER_LABEL = Object.fromEntries(TIERS.map((t) => [t.key, t.label])) as Record<TierKey, string>;
const BAND_TEXT = { willing: 'Willing', depends: 'Depends', unlikely: 'Not keen' } as const;
const SOURCE = 'Source: Mintel Global Consumer survey data; simulated RF AI Persona roundtable.';

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out.length ? out : [[]];
}

function heatClass(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'bg-[var(--slide-paper)] text-ink-subtle';
  const b = band(score);
  return b === 'willing' ? 'bg-[var(--heat-high)] text-[var(--heat-high-ink)]' : b === 'depends' ? 'bg-[var(--heat-mid)] text-[var(--heat-mid-ink)]' : 'bg-[var(--heat-low)] text-[var(--heat-low-ink)]';
}

function Slide({ section, title, source = SOURCE, page, children, className }: { section: string; title: ReactNode; source?: string | null; page: number; children: ReactNode; className?: string }) {
  return (
    <ScaledSlide>
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-brand-mark" />
      <div className="flex h-full flex-col px-14 pb-6 pt-10">
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-brand-mark">{section}</p>
            <h2 className="mt-1 text-[30px] font-extrabold leading-tight text-ink">{title}</h2>
          </div>
          <ReportLogos height={18} className="mt-1 shrink-0" />
        </header>
        <FitBox className={cn('mt-5 min-h-0 flex-1', className)}>{children}</FitBox>
        <footer className="mt-3 flex items-end justify-between gap-6 border-t border-line pt-2 text-[10.5px] text-ink-subtle">
          <span>{source}</span>
          <span className="shrink-0">Ruder Finn · {page}</span>
        </footer>
      </div>
    </ScaledSlide>
  );
}

function MockBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="no-print mb-3 rounded border border-warn bg-warn-soft px-3 py-2 text-sm text-warn">Produced with the mock model provider: the words below are placeholders and the scores are random.</p>;
}

// ── 1 Cover ───────────────────────────────────────────────────────────────────

function Cover({ r }: { r: Report }) {
  const date = (r.roundtable.completedAt ?? new Date()).toISOString().slice(0, 10);
  return (
    <ScaledSlide>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-brand-mark" />
      <div className="grid h-full grid-cols-[1fr_380px]">
        <div className="flex flex-col justify-between px-16 py-14">
          <ReportLogos height={36} />
          <div>
            <p className="text-[15px] font-bold uppercase tracking-[0.16em] text-brand-mark">AI Persona Roundtable</p>
            <h1 className="mt-3 text-[50px] font-normal leading-[1.08] tracking-[-0.03em] text-ink">{r.projectName}</h1>
            <p className="mt-6 max-w-[640px] text-[22px] font-semibold leading-snug text-ink-muted">“{r.roundtable.question}”</p>
            {r.audience && <p className="mt-4 text-[15px] text-ink-subtle">{r.audience}</p>}
          </div>
          <p className="text-[13px] text-ink-subtle">RF AI Persona Intelligence · {date}</p>
        </div>
        <div className="flex flex-col justify-end gap-3 bg-brand-deep px-10 py-14 text-brand-deep-ink">
          <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-[var(--color-highlight)]">Markets</p>
          <ul className="flex flex-col gap-1 text-[22px] font-bold">{r.castMarkets.map((m) => <li key={m}>{m}</li>)}</ul>
          <p className="mt-6 text-[14px] opacity-90">{`${r.cast.length} illustrative personas · ${r.roundtable.categories.length} categories`}</p>
        </div>
      </div>
    </ScaledSlide>
  );
}

// ── 2 About the engine ────────────────────────────────────────────────────────

const CYCLE = [
  { n: 1, title: 'Data foundation', body: 'Licensed consumer survey data (Mintel), read as published shares with their bases.' },
  { n: 2, title: 'Generate personas', body: 'Markets × income tiers, each described by where its tier differs from the market.' },
  { n: 3, title: 'Simulate reactions', body: 'A roundtable: every persona answers the question alone and scores each category.' },
  { n: 4, title: 'Decision output', body: 'Openness heatmaps, market indices and communications recommendations.' },
];
const BENEFITS = [
  { title: 'Better results', body: 'Messages tested against grounded audiences before money is spent.' },
  { title: 'Faster decisions', body: 'From databook to recommendation in a day, not a fieldwork cycle.' },
  { title: 'Lower research cost', body: 'Focus real fieldwork on the questions the simulation cannot settle.' },
];
const USERS = ['CMOs and brand leads', 'PR and communications', 'Strategy and planning', 'Market entry teams', 'Issues and crisis'];

function About({ page }: { page: number }) {
  return (
    <Slide section="About" title="rf.AI Persona — how the engine works" source={null} page={page}>
      <div className="grid h-full grid-cols-[1.25fr_1fr] gap-8">
        <div className="flex flex-col gap-4">
          <ol className="grid grid-cols-2 gap-3">
            {CYCLE.map((c) => (
              <li key={c.n} className="rounded border border-line bg-brand-soft p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-deep text-[15px] font-extrabold text-brand-deep-ink">{c.n}</span>
                <p className="mt-2 text-[17px] font-bold text-ink">{c.title}</p>
                <p className="mt-1 text-[13px] leading-snug text-ink-muted">{c.body}</p>
              </li>
            ))}
          </ol>
          <div className="rounded border-l-4 border-[var(--color-highlight)] bg-[var(--slide-paper)] p-4 shadow-[0_0_0_1px_var(--color-line)]">
            <p className="text-[13px] font-bold uppercase tracking-wide text-brand">Core differentiator</p>
            <p className="mt-1 text-[14px] leading-snug text-ink">
              Every persona is built from published survey statistics with their base, and every number in this report is computed from the data and the panel's scores — the model writes the words, never the figures.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-[13px] font-bold uppercase tracking-wide text-brand">Benefits</p>
            <ul className="mt-2 flex flex-col gap-2">
              {BENEFITS.map((b) => (
                <li key={b.title} className="rounded-md bg-brand-deep px-4 py-3 text-brand-deep-ink">
                  <p className="text-[16px] font-bold">{b.title}</p>
                  <p className="text-[12.5px] opacity-90">{b.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[13px] font-bold uppercase tracking-wide text-brand">Who it is for</p>
            <ul className="mt-2 flex flex-wrap gap-2">{USERS.map((u) => <li key={u} className="rounded-md border border-brand px-3 py-1 text-[13px] font-semibold text-brand">{u}</li>)}</ul>
          </div>
        </div>
      </div>
    </Slide>
  );
}

// ── 3 Market potential ────────────────────────────────────────────────────────

function weightList(w: Partial<Record<Pillar, number>>): string {
  return (Object.entries(w) as [Pillar, number][]).map(([p, x]) => `${PILLAR_LABEL[p]} ${(x * 100).toFixed(1).replace(/\.0$/, '')}%`).join(' · ');
}

function Potential({ r, page }: { r: Report; page: number }) {
  const missing = r.potential.filter((p) => p.missing.length > 0);
  return (
    <Slide section="Market potential · Priority markets" title="Where Chinese brands have the most room to grow" page={page}
      source={`Index: ${weightList(POTENTIAL_WEIGHTS)}. Policy gate: geopolitics & trade ≤ ${GEO_GATE} caps a market at Selective entry. ${SOURCE}`}>
      <div className="grid h-full grid-cols-[1fr_330px] gap-6">
        <div className="flex min-h-0 flex-col">
          <MarketMap rows={r.potential} width={820} height={430} />
          <ul className="mt-2 flex flex-wrap gap-4 text-[12px] text-ink-muted">
            {TIERS.map((t) => (
              <li key={t.key} className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-full" style={{ background: TIER_FILL[t.key] }} />
                {`${t.label} ${t.key === 'priority' ? '≥65' : t.key === 'build' ? '50–65' : t.key === 'selective' ? '40–50' : '<40'}`}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex min-h-0 flex-col gap-3">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="bg-brand-deep text-left text-brand-deep-ink">
                <th className="px-2 py-1.5">Market</th><th className="px-2 py-1.5 text-right">Index</th><th className="px-2 py-1.5">Tier</th>
              </tr>
            </thead>
            <tbody>
              {r.potential.slice(0, 12).map((p) => (
                <tr key={p.market} className="border-b border-line">
                  <td className="px-2 py-1 font-semibold">{p.market}</td>
                  <td className="px-2 py-1 text-right font-bold">{p.score === null ? '–' : Math.round(p.score)}</td>
                  <td className="px-2 py-1">{p.tier ? TIER_LABEL[p.tier] : '—'}{p.gated ? ' *' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.potential.some((p) => p.gated) && <p className="text-[11px] text-ink-subtle">* Capped by the policy gate.</p>}
          <div className="rounded-md bg-brand-soft p-3">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Reading the data</p>
            <ul className="mt-1 flex flex-col gap-1 text-[12.5px] leading-snug text-ink">{(r.summary?.marketReading.potential ?? []).slice(0, 3).map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
          {missing.length > 0 && (
            <p className="text-[11px] leading-snug text-ink-subtle">
              {`Not entered yet: ${missing.slice(0, 4).map((m) => `${m.market} (${m.missing.map((p) => PILLAR_LABEL[p]).join(', ')})`).join('; ')}. Weights are rescaled over the pillars present.`}
            </p>
          )}
        </div>
      </div>
    </Slide>
  );
}

// ── 4 Market entry ────────────────────────────────────────────────────────────

const ENTRY_PILLARS = Object.keys(ENTRY_WEIGHTS) as Pillar[];

function Entry({ r, page }: { r: Report; page: number }) {
  const cats = r.roundtable.categories;
  return (
    <Slide section="Market entry · Category barriers" title="How open each market is, category by category" page={page}
      source={`Entry index: ${weightList(ENTRY_WEIGHTS)}. A category score is the entry index with that category's openness as category demand. ${SOURCE}`}>
      <div className="grid h-full grid-cols-[1fr_260px] gap-5">
        <div className="min-h-0 overflow-hidden">
          <table className="w-full table-fixed border-separate border-spacing-[2px] text-[11px]">
            <thead>
              <tr className="text-brand-deep-ink">
                <th className="w-[92px] rounded-sm bg-brand-deep px-1.5 py-1 text-left">Market</th>
                {ENTRY_PILLARS.map((p) => <th key={p} className="rounded-sm bg-brand px-1 py-1 text-[10px] font-semibold leading-tight">{PILLAR_SHORT[p]}<span className="block font-normal opacity-90">{`${Math.round(ENTRY_WEIGHTS[p]! * 100)}%`}</span></th>)}
                <th className="rounded-sm bg-brand-deep px-1 py-1">Entry index</th>
                <th className="w-[74px] rounded-sm bg-brand-deep px-1 py-1">Tier</th>
                {cats.map((c) => <th key={c} className="rounded-sm bg-brand-mark px-1 py-1 text-[10px] font-semibold leading-tight [hyphens:auto] [overflow-wrap:anywhere]">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {r.entry.slice(0, 14).map((e) => (
                <tr key={e.market}>
                  <th className="truncate px-1.5 py-1 text-left font-bold">{e.market}</th>
                  {ENTRY_PILLARS.map((p) => (
                    <td key={p} className={cn('rounded-sm px-1 py-1 text-center', heatClass(e.values[p] ?? null))}>
                      {e.values[p] == null ? '–' : Math.round(e.values[p]!)}{e.fromRoundtable.includes(p) ? '†' : ''}
                    </td>
                  ))}
                  <td className={cn('rounded-sm px-1 py-1 text-center text-[12px] font-extrabold', heatClass(e.score))}>{e.score === null ? '–' : Math.round(e.score)}</td>
                  <td className="px-1 py-1 text-center font-semibold">{e.tier ? TIER_LABEL[e.tier] : '—'}</td>
                  {cats.map((c) => (
                    <td key={c} className={cn('rounded-sm px-1 py-1 text-center', heatClass(e.categories[c]), e.lead === c && 'font-extrabold underline')}>
                      {e.categories[c] == null ? '–' : Math.round(e.categories[c]!)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[10.5px] text-ink-subtle">† From the roundtable (not entered). Underlined: lead category. – : not entered or not in the cast.</p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="rounded-md bg-brand-soft p-3">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Interpretation</p>
            <ul className="mt-1 flex flex-col gap-1 text-[12px] leading-snug">{(r.summary?.marketReading.entry ?? []).slice(0, 3).map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
          <div className="rounded-md bg-brand-deep p-3 text-brand-deep-ink">
            <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--color-highlight)]">Entry strategy</p>
            <ul className="mt-1 flex flex-col gap-1 text-[12px] leading-snug">{(r.summary?.marketReading.strategy ?? []).slice(0, 3).map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
        </div>
      </div>
    </Slide>
  );
}

// ── 5 The cast ────────────────────────────────────────────────────────────────

type CastRow = { key: string; group: string; label: string };

/** Rows of the personas grid: one per parameter value (tier or segment), in build order. */
function castRows(r: Report): CastRow[] {
  const rows: CastRow[] = [];
  for (const p of r.cast) {
    const key = `${p.profile.group ?? ''}|${p.profile.tier}`;
    if (!rows.some((x) => x.key === key)) rows.push({ key, group: p.profile.group ?? '', label: p.profile.tierLabel });
  }
  return rows;
}

/** The personas slides: at most five markets and four rows each. */
function castPages(r: Report): { markets: string[]; rows: CastRow[] }[] {
  return chunk(castRows(r), 4).flatMap((rows) => chunk(r.castMarkets, 5).map((markets) => ({ markets, rows })));
}

function CastSlides({ r, start }: { r: Report; start: number }) {
  return (
    <>
      {castPages(r).map(({ markets, rows }, i) => (
        <Slide key={i} section="The personas" title={`${r.cast.length} personas across ${r.castMarkets.length} markets`} page={start + i}
          source={`Identities are illustrative; statistics are each segment's published shares against all adults in the market. ${SOURCE}`}>
          <div className="grid h-full gap-2" style={{ gridTemplateColumns: `150px repeat(${markets.length}, minmax(0, 1fr))`, gridTemplateRows: `auto repeat(${rows.length}, minmax(0, 1fr))` }}>
            <span />
            {markets.map((m) => <MarketHeader key={m} market={m} />)}
            {rows.map((row, ri) => (
              <Row key={row.key} row={row} index={ri} markets={markets} r={r} />
            ))}
          </div>
        </Slide>
      ))}
    </>
  );
}

function Row({ row, index, markets, r }: { row: CastRow; index: number; markets: string[]; r: Report }) {
  return (
    <>
      <FitBox className="min-h-0"><TierHeader index={index} group={row.group} label={row.label} /></FitBox>
      {markets.map((m) => {
        const p = r.cast.find((x) => x.profile.market === m && `${x.profile.group ?? ''}|${x.profile.tier}` === row.key);
        return (
          <FitBox key={m} className="min-h-0 text-[12px]">
            {p ? <PersonaCard name={p.name} profile={p.profile} compact /> : <span className="text-ink-subtle">—</span>}
          </FitBox>
        );
      })}
    </>
  );
}

// ── 6 The roundtable ──────────────────────────────────────────────────────────

function Roundtable({ r, page }: { r: Report; page: number }) {
  const byId = new Map(r.cast.map((p) => [p.id, p]));
  return (
    <Slide section="Roundtable" title={`“${r.roundtable.question}”`} page={page}>
      <div className="flex h-full flex-col gap-4">
        <ul className="grid flex-1 gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(1, r.view.featured.length)}, minmax(0, 1fr))` }}>
          {r.view.featured.map((a) => {
            const p = byId.get(a.personaId);
            const b = band(a.overall ?? 0);
            return (
              <li key={a.personaId} className="flex flex-col gap-2 rounded border border-line p-3">
                <div className="flex items-center gap-2">
                  <PersonaAvatar name={p?.name ?? '?'} profile={p?.profile} size={44} />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-bold">{p?.name}</p>
                    <p className="text-[11px] text-ink-subtle">{`${a.market} · ${p?.profile.tierLabel ?? ''}`}</p>
                  </div>
                </div>
                <p className="flex-1 text-[14px] leading-snug text-ink">“{a.quote}”</p>
                <p className="flex items-center justify-between">
                  <span className={cn('rounded-sm px-2 py-0.5 text-[12px] font-bold', heatClass(a.overall))}>{BAND_TEXT[b]}</span>
                  <span className="text-[12px] text-ink-muted">Openness <b className="text-ink">{Math.round(a.overall ?? 0)}</b></span>
                </p>
              </li>
            );
          })}
        </ul>
        <div className="grid grid-cols-[1fr_auto] items-center gap-6 rounded-md bg-brand-deep px-5 py-3 text-brand-deep-ink">
          <p className="text-[16px] font-semibold leading-snug"><span className="mr-2 text-[12px] font-bold uppercase tracking-wide text-[var(--color-highlight)]">Consensus</span>{r.summary?.consensus ?? '—'}</p>
          <p className="text-[12px] opacity-90">{`${r.view.bands.willing} willing · ${r.view.bands.depends} depends · ${r.view.bands.unlikely} not keen`}</p>
        </div>
        <ul className="flex flex-wrap gap-1.5">{r.roundtable.categories.map((c) => <li key={c} className="rounded-sm border border-line px-2 py-0.5 text-[11.5px] text-ink-muted">{c}</li>)}</ul>
      </div>
    </Slide>
  );
}

// ── 6b Every roundtable and hypothesis test, one slide each ─────────────────────

const LOG_SOURCE = 'Source: simulated RF AI Persona roundtables and agent-swarm debates on Mintel Global Consumer survey data. Figures computed in code; summaries as written by the model.';
const VERDICT_TEXT = { supported: 'Supported', not_supported: 'Not supported', mixed: 'Mixed' } as const;
const VERDICT_CLS = {
  supported: 'bg-[var(--heat-high)] text-[var(--heat-high-ink)]',
  not_supported: 'bg-[var(--heat-low)] text-[var(--heat-low-ink)]',
  mixed: 'bg-[var(--heat-mid)] text-[var(--heat-mid-ink)]',
} as const;

function logSlideCount(r: Report): number {
  const { roundtables, hypotheses } = r.log;
  // A single roundtable with no tests is already the roundtable slide; the log adds nothing.
  return roundtables.length > 1 || hypotheses.length > 0 ? roundtables.length + hypotheses.length : 0;
}

function RoundtableLogSlide({ e, no, of, tests, page }: { e: ReportRoundtableEntry; no: number; of: number; tests: ReportHypothesisEntry[]; page: number }) {
  const answered = e.bands.willing + e.bands.depends + e.bands.unlikely;
  const w = (n: number) => (answered ? (n / answered) * 100 : 0);
  return (
    <Slide section={`Roundtable ${no} of ${of}`} title={`“${e.question}”`} page={page} source={LOG_SOURCE}>
      <div className="grid h-full grid-cols-[1.35fr_1fr] gap-5">
        <div className="flex min-h-0 flex-col gap-3">
          <p className="text-[12px] text-ink-subtle">
            {[e.completedAt ? fmtDate(e.completedAt) : null, `${e.answered} of ${e.total} personas answered`, e.average !== null ? `average openness ${e.average}` : null, e.isMock ? 'mock provider' : null].filter(Boolean).join(' · ')}
          </p>
          <div className="rounded-md bg-brand-deep px-4 py-3 text-brand-deep-ink">
            <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--color-highlight)]">Consensus</p>
            <p className="mt-1 text-[15px] font-semibold leading-snug">{e.consensus ?? '—'}</p>
          </div>
          {e.takeaways.length > 0 && (
            <Panel title="Key takeaways"><Bullets items={e.takeaways} /></Panel>
          )}
          <ul className="flex flex-wrap gap-1.5">{e.categories.map((c) => <li key={c} className="rounded-sm border border-line px-2 py-0.5 text-[11px] text-ink-muted">{c}</li>)}</ul>
        </div>
        <div className="flex min-h-0 flex-col gap-3">
          <div className="rounded-md border border-line p-3">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Openness of the panel</p>
            {/* SVG, not inline styles: the content security policy refuses style attributes. */}
            <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="mt-2 h-4 w-full overflow-hidden rounded-sm" aria-hidden>
              <rect x={0} y={0} width={w(e.bands.willing)} height={4} fill="var(--heat-high)" />
              <rect x={w(e.bands.willing)} y={0} width={w(e.bands.depends)} height={4} fill="var(--heat-mid)" />
              <rect x={w(e.bands.willing) + w(e.bands.depends)} y={0} width={w(e.bands.unlikely)} height={4} fill="var(--heat-low)" />
            </svg>
            <p className="mt-1.5 text-[12px] text-ink-muted">{`${e.bands.willing} willing · ${e.bands.depends} depends · ${e.bands.unlikely} not keen`}</p>
          </div>
          <Panel title={tests.length ? 'Hypotheses tested' : 'Hypotheses to test'}>
            {tests.length ? (
              <ul className="flex flex-col gap-1.5">
                {tests.map((t) => (
                  <li key={t.id} className="flex items-start gap-2">
                    <span className={cn('mt-px shrink-0 rounded-sm px-1.5 py-px text-[10.5px] font-bold', t.verdict ? VERDICT_CLS[t.verdict] : 'border border-line')}>{t.verdict ? VERDICT_TEXT[t.verdict] : 'No verdict'}</span>
                    <span>{t.hypothesis}</span>
                  </li>
                ))}
              </ul>
            ) : e.suggested.length ? <Bullets items={e.suggested} /> : <p className="text-ink-subtle">None recorded.</p>}
          </Panel>
        </div>
      </div>
    </Slide>
  );
}

function HypothesisLogSlide({ h, no, of, page }: { h: ReportHypothesisEntry; no: number; of: number; page: number }) {
  return (
    <Slide section={`Hypothesis test ${no} of ${of}`} title={h.hypothesis} page={page} source={LOG_SOURCE}>
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-start gap-4 rounded-md bg-brand-deep px-4 py-3 text-brand-deep-ink">
          <span className={cn('shrink-0 rounded-sm px-2.5 py-1 text-[14px] font-extrabold', h.verdict ? VERDICT_CLS[h.verdict] : 'border border-current')}>{h.verdict ? VERDICT_TEXT[h.verdict] : 'No verdict'}</span>
          <p className="text-[14px] leading-snug">{h.conclusion ?? '—'}</p>
        </div>
        <p className="text-[12px] text-ink-subtle">
          {[h.roundtableNo ? `Tested on roundtable ${h.roundtableNo}` : 'Run on its own', `${h.rounds} round(s) of debate`, h.completedAt ? fmtDate(h.completedAt) : null, h.isMock ? 'mock provider' : null].filter(Boolean).join(' · ')}
        </p>
        <div className="grid min-h-0 flex-1 grid-cols-3 items-start gap-3">
          <Panel title="Arguments for">{h.argumentsFor.length ? <Bullets items={h.argumentsFor} /> : '—'}</Panel>
          <Panel title="Arguments against">{h.argumentsAgainst.length ? <Bullets items={h.argumentsAgainst} /> : '—'}</Panel>
          <Panel title="Recommendations">{h.recommendations.length ? <Bullets items={h.recommendations} /> : '—'}</Panel>
        </div>
      </div>
    </Slide>
  );
}

/** Each roundtable in date order, each followed by the hypothesis tests run on it; then tests run on their own. */
function logOrder(r: Report): ({ kind: 'rt'; e: ReportRoundtableEntry; no: number } | { kind: 'h'; h: ReportHypothesisEntry; no: number })[] {
  const { roundtables, hypotheses } = r.log;
  const hNo = new Map(hypotheses.map((h, i) => [h.id, i + 1]));
  const out: ReturnType<typeof logOrder> = [];
  roundtables.forEach((e, i) => {
    out.push({ kind: 'rt', e, no: i + 1 });
    for (const h of hypotheses.filter((x) => x.roundtableNo === i + 1)) out.push({ kind: 'h', h, no: hNo.get(h.id)! });
  });
  for (const h of hypotheses.filter((x) => x.roundtableNo === null)) out.push({ kind: 'h', h, no: hNo.get(h.id)! });
  return out;
}

function RoundtableLog({ r, start, fold }: { r: Report; start: number; fold: boolean }) {
  if (!logSlideCount(r)) return null;
  const { roundtables, hypotheses } = r.log;
  const items = logOrder(r);
  const slides = items.map((x, i) => (
    <div key={`${x.kind}-${x.kind === 'rt' ? x.e.id : x.h.id}`} id={`log-${x.kind === 'rt' ? x.e.id : x.h.id}`} className="scroll-mt-32">
      {x.kind === 'rt' ? (
        <RoundtableLogSlide e={x.e} no={x.no} of={roundtables.length} tests={hypotheses.filter((h) => h.roundtableNo === x.no)} page={start + i} />
      ) : (
        <HypothesisLogSlide h={x.h} no={x.no} of={hypotheses.length} page={start + i} />
      )}
    </div>
  ));
  if (!fold) return <>{slides}</>;
  return (
    <SlideGroup
      id="roundtable-log"
      title="All roundtables and hypothesis tests"
      count={items.length}
      chips={items.map((x) => ({
        id: `log-${x.kind === 'rt' ? x.e.id : x.h.id}`,
        label: x.kind === 'rt' ? <span>{`Roundtable ${x.no}`}</span> : <span className="text-ink-subtle">{`Hypothesis ${x.no}`}</span>,
      }))}
    >
      {slides}
    </SlideGroup>
  );
}

// ── 7 Heatmap ─────────────────────────────────────────────────────────────────

function Heatmaps({ r, start }: { r: Report; start: number }) {
  const rows = r.cast.filter((p) => p.answer);
  const pages = chunk(rows, 15);
  return (
    <>
      {pages.map((ps, i) => (
        <Slide key={i} section="Openness heatmap" title="Openness to trying a Chinese brand, by persona and category (0–100)" page={start + i}>
          <div className="grid h-full grid-cols-[1fr_280px] gap-5">
            <table className="w-full table-fixed border-separate border-spacing-[2px] self-start text-[11.5px]">
              <thead>
                <tr>
                  <th className="w-[200px] rounded-sm bg-brand-deep px-2 py-1 text-left text-brand-deep-ink">Persona</th>
                  {r.roundtable.categories.map((c) => <th key={c} className="rounded-sm bg-brand-deep px-1 py-1 font-semibold leading-tight text-brand-deep-ink">{c}</th>)}
                  <th className="w-[64px] rounded-sm bg-action px-1 py-1 text-action-ink">Overall</th>
                </tr>
              </thead>
              <tbody>
                {ps.map((p, j) => {
                  const newMarket = j === 0 || ps[j - 1]!.profile.market !== p.profile.market;
                  return (
                    <tr key={p.id} className={newMarket ? '[&>*]:border-t-2 [&>*]:border-brand-mark' : undefined}>
                      <th className="truncate px-2 py-0.5 text-left font-semibold">
                        {p.name} <span className="font-normal text-ink-subtle">{`${p.profile.market} · ${p.profile.tierLabel}`}</span>
                      </th>
                      {r.roundtable.categories.map((c) => {
                        const s = p.answer!.scores.find((x) => x.category === c)?.score;
                        return <td key={c} className={cn('rounded-sm py-0.5 text-center', heatClass(s))}>{s ?? '–'}</td>;
                      })}
                      <td className={cn('rounded-sm py-0.5 text-center font-extrabold', heatClass(p.answer!.overall))}>{Math.round(p.answer!.overall ?? 0)}</td>
                    </tr>
                  );
                })}
                {i === pages.length - 1 && (
                  <tr>
                    <th className="px-2 py-1 text-left font-extrabold">All personas</th>
                    {r.roundtable.categories.map((c) => <td key={c} className={cn('rounded-sm py-1 text-center font-extrabold', heatClass(r.view.categoryMeans[c]))}>{r.view.categoryMeans[c] === undefined ? '–' : Math.round(r.view.categoryMeans[c]!)}</td>)}
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col gap-1 text-[11.5px]">
                <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm bg-[var(--heat-high)]" /> ≥60 willing</li>
                <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm bg-[var(--heat-mid)]" /> 40–59 depends</li>
                <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm bg-[var(--heat-low)]" /> &lt;40 not keen</li>
              </ul>
              <div className="rounded-md bg-brand-soft p-3">
                <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Key takeaways</p>
                <ol className="mt-1 flex list-decimal flex-col gap-1.5 pl-4 text-[12.5px] leading-snug">{(r.summary?.takeaways ?? []).slice(0, 5).map((t, k) => <li key={k}>{t}</li>)}</ol>
              </div>
            </div>
          </div>
        </Slide>
      ))}
    </>
  );
}

// ── 8 Persona profiles ────────────────────────────────────────────────────────

function Profile({ p, r, page }: { p: ReportPersona; r: Report; page: number }) {
  const id = p.profile.identity;
  const a = p.answer!;
  const stats = keyStats(p.profile);
  const sorted = [...a.scores].sort((x, y) => y.score - x.score);
  return (
    <Slide section={`Persona profile · ${p.profile.market} · ${p.profile.group ? `${p.profile.group}: ` : ''}${p.profile.tierLabel}`} title={`${p.name}${id ? `, ${id.age}` : ''}`} page={page}>
      <div className="grid h-full grid-cols-[300px_1fr_300px] gap-5">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <PersonaAvatar name={p.name} profile={p.profile} size={72} />
            <div className="text-[13px] text-ink-muted">
              {id && <p className="font-semibold text-ink">{[id.occupation, id.city].filter(Boolean).join(' · ')}</p>}
              {id?.lifeStage && <p>{id.lifeStage}</p>}
              {id?.decisionLogic?.length ? <p className="mt-1 font-bold text-brand">{id.decisionLogic.join(' > ')}</p> : null}
            </div>
          </div>
          <blockquote className="rounded-md bg-brand-deep p-4 text-[16px] font-semibold leading-snug text-brand-deep-ink">“{a.quote}”</blockquote>
          <div>
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Mindset</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
              {(a.profile?.mindset ?? []).map((m) => (
                <div key={m.label}><dt className="text-ink-subtle">{m.label}</dt><dd className="font-bold">{m.value}</dd></div>
              ))}
            </dl>
          </div>
          <p className="mt-auto text-[12px] font-bold uppercase tracking-wide text-brand">Key statistics</p>
          <ul className="flex flex-col gap-1 text-[11.5px]">
            {stats.map((s) => <li key={s.id}><b className="text-brand">{Math.round(s.share)}%</b> {s.statement} <span className="text-ink-subtle">(vs {Math.round(s.overall)}%)</span></li>)}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <Box title="How to reach them" items={a.profile?.howToReach ?? []} />
          <Box title="What holds them back" items={a.profile?.holdsBack?.length ? a.profile.holdsBack : a.barriers} />
          <Box title="Brand communications advice" items={a.profile?.commsAdvice ?? a.conditions} accent />
        </div>
        <div>
          <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Openness by category</p>
          <ul className="mt-2 flex flex-col gap-2">
            {sorted.map((s) => (
              <li key={s.category} className="text-[12px]">
                <div className="flex justify-between"><span>{s.category}</span><b>{s.score}</b></div>
                <div className="mt-0.5 h-2 rounded-full bg-track"><div className={cn('h-2 rounded-full', band(s.score) === 'willing' ? 'bg-[var(--heat-high)]' : band(s.score) === 'depends' ? 'bg-[var(--color-highlight)]' : 'bg-[var(--tier-watch)]')} style={{ width: `${s.score}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-ink-subtle">{`Overall openness ${Math.round(a.overall ?? 0)} · base n=${p.profile.base} · illustrative persona`}</p>
        </div>
      </div>
    </Slide>
  );
}

function Box({ title, items, accent = false }: { title: string; items: string[]; accent?: boolean }) {
  return (
    <div className={cn('rounded p-3', accent ? 'border-l-4 border-[var(--color-highlight)] bg-brand-soft' : 'border border-line')}>
      <p className="text-[12px] font-bold uppercase tracking-wide text-brand">{title}</p>
      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-[13px] leading-snug">{items.slice(0, 4).map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

// ── 9 Communications ──────────────────────────────────────────────────────────

function Comms({ r, page }: { r: Report; page: number }) {
  const c = r.summary?.comms;
  return (
    <Slide section="Communications recommendation" title={c?.headline || 'What to say, where'} page={page}>
      <div className="grid h-full grid-cols-[1fr_1.1fr] gap-6">
        <ul className="flex flex-col gap-3">
          {(c?.pillars ?? []).map((p, i) => (
            <li key={i} className="rounded border border-line p-3">
              <p className="text-[15px] font-bold text-brand">{p.title}</p>
              <p className="mt-1 text-[13px] leading-snug">{p.detail}</p>
            </li>
          ))}
        </ul>
        <table className="w-full self-start text-[12.5px]">
          <thead>
            <tr className="bg-brand-deep text-left text-brand-deep-ink"><th className="px-2 py-1.5">Market</th><th className="px-2 py-1.5">Message</th><th className="px-2 py-1.5">Channels</th></tr>
          </thead>
          <tbody>
            {(c?.byMarket ?? []).slice(0, 10).map((m) => (
              <tr key={m.market} className="border-b border-line align-top">
                <td className="px-2 py-1.5 font-bold">{m.market}</td>
                <td className="px-2 py-1.5">{m.message}</td>
                <td className="px-2 py-1.5 text-ink-muted">{m.channels.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Slide>
  );
}

// ── 9a GEO: AI visibility and the GEO strategy, one section per uploaded audit ──

type GeoDeckItem = GeoContent & { id: string; isMock: boolean };
const GEO_SOURCE = 'Source: client GEO (AI visibility) audit; gaps computed in code; strategy written by RF AI Persona from the audit and the consumer study.';
const STANDING: Record<string, { label: string; cls: string }> = {
  lead: { label: 'Leads', cls: 'bg-[var(--heat-high)] text-[var(--heat-high-ink)]' },
  close: { label: 'Within reach', cls: 'bg-[var(--heat-mid)] text-[var(--heat-mid-ink)]' },
  behind: { label: 'Behind', cls: 'bg-[var(--heat-low)] text-[var(--heat-low-ink)]' },
  absent: { label: 'Absent', cls: 'border border-line text-ink-subtle' },
};
const pct = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? '–' : `${Number(n.toFixed(d))}%`);

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md border border-line px-3 py-2">
      <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-subtle">{label}</p>
      <p className="text-[26px] font-extrabold leading-tight text-ink">{value}</p>
      {note && <p className="text-[11px] leading-snug text-ink-muted">{note}</p>}
    </div>
  );
}

function Bars({ rows, highlight, max }: { rows: { label: string; value: number | null }[]; highlight?: string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className="flex flex-col gap-1.5 text-[12px]">
      {rows.map((r) => {
        const own = highlight && r.label.trim().toLowerCase() === highlight.trim().toLowerCase();
        return (
          <li key={r.label}>
            <div className="flex justify-between gap-2"><span className={cn('truncate', own && 'font-bold text-brand')}>{r.label}</span><b>{pct(r.value)}</b></div>
            <div className="mt-0.5 h-2 rounded-sm bg-track"><div className={cn('h-2 rounded-sm', own ? 'bg-brand-mark' : 'bg-[var(--tier-watch)]')} style={{ width: `${Math.max(1, ((r.value ?? 0) / top) * 100)}%` }} /></div>
          </li>
        );
      })}
    </ul>
  );
}

function GeoSlides({ g, start }: { g: GeoDeckItem; start: number }) {
  const m = g.metrics;
  const a = g.analysis;
  const st = g.strategy;
  const h = m.headline;
  const market = m.market || g.matchedMarket || '—';
  const section = `GEO · AI visibility · ${market}`;
  const mix = a.sourceMix.slice(0, 6);
  const MIX = ['var(--color-brand-mark)', 'var(--color-brand-deep)', 'var(--color-highlight)', 'var(--color-ink)', 'var(--tier-row-3)', 'var(--tier-watch)'];
  return (
    <>
      <Slide section={section} title={`How AI answer engines see ${m.brand} in ${market}`} page={start} source={GEO_SOURCE}>
        <div className="grid h-full grid-cols-[250px_1fr_1.3fr] gap-5">
          <div className="flex flex-col gap-2">
            <Tile label="AI visibility" value={pct(h.visibility)} note={h.rank != null ? `Rank #${h.rank}${h.brandsTracked ? ` of ${h.brandsTracked}` : ''} on non-branded prompts` : undefined} />
            <Tile label="Mentions" value={pct(h.mentions)} note={a.mentionsGap !== null && a.leader ? (a.mentionsGap > 0 ? `${a.mentionsGap}pp behind ${a.leader.name}` : `${Math.abs(a.mentionsGap)}pp ahead of the next brand`) : undefined} />
            <Tile label="Citation share" value={pct(h.citationShare)} note={a.citationGap !== null ? `Named but not cited: ${a.citationGap}pp gap` : undefined} />
            <Tile label="Branded visibility" value={pct(h.brandedVisibility)} note={a.brandedGap !== null ? `${a.brandedGap}pp above non-branded` : undefined} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Mentions by brand</p>
            <Bars rows={m.competitors.map((c) => ({ label: c.name, value: c.mentions }))} highlight={m.brand} />
            {m.marketBasis === 'inferred' && <p className="mt-auto text-[10.5px] text-ink-subtle">{`Market inferred: ${m.marketEvidence}`}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">By topic: brand vs leader</p>
            <table className="w-full text-[11.5px]">
              <thead><tr className="bg-brand-deep text-left text-brand-deep-ink"><th className="px-2 py-1">Topic</th><th className="px-2 py-1 text-right">{m.brand}</th><th className="px-2 py-1">Leader</th><th className="px-2 py-1 text-right">Gap</th><th className="px-2 py-1" /></tr></thead>
              <tbody>
                {a.topics.slice(0, 10).map((t) => (
                  <tr key={t.topic} className="border-b border-line">
                    <td className="px-2 py-1">{t.topic}</td>
                    <td className="px-2 py-1 text-right font-bold">{pct(t.brand)}</td>
                    <td className="px-2 py-1 text-ink-muted">{`${t.leader} ${pct(t.leaderScore)}`}</td>
                    <td className="px-2 py-1 text-right">{t.gap === null ? '–' : `${t.gap}pp`}</td>
                    <td className="px-2 py-1"><span className={cn('rounded-sm px-1.5 py-0.5 text-[10.5px] font-semibold', STANDING[t.standing]!.cls)}>{STANDING[t.standing]!.label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Slide>
      <Slide section={section} title="Where AI answers come from" page={start + 1} source={GEO_SOURCE}>
        <div className="grid h-full grid-cols-[1fr_1.2fr_1fr] gap-5">
          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Mentions by AI engine</p>
            <Bars rows={a.engines.map((e) => ({ label: e.engine, value: e.mentions }))} />
            {a.engineSpread !== null && <p className="text-[11.5px] text-ink-muted">{`Spread between strongest and weakest engine: ${a.engineSpread}pp.`}{a.weakEngines.length ? ` ${`Lagging: ${a.weakEngines.join(', ')}.`}` : ''}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-bold uppercase tracking-wide text-brand">What AI answers cite, by source type</p>
            {mix.length > 0 && (
              <>
                <div className="flex h-4 overflow-hidden rounded-sm">{mix.map((x, i) => <span key={x.type} style={{ width: `${x.share}%`, background: MIX[i % MIX.length] }} />)}</div>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11.5px]">{mix.map((x, i) => <li key={x.type} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: MIX[i % MIX.length] }} />{x.type} <b>{pct(x.share, 0)}</b></li>)}</ul>
              </>
            )}
            <p className="mt-2 text-[12px] font-bold uppercase tracking-wide text-brand">Most-cited industry sources</p>
            <ol className="flex list-decimal flex-col gap-0.5 pl-5 text-[12px]">{m.industrySources.slice(0, 8).map((x) => <li key={x.domain}><span className="font-semibold">{x.domain}</span> <span className="text-ink-subtle">{pct(x.share)}</span></li>)}</ol>
          </div>
          <div className="flex flex-col gap-3">
            {m.ownedDomains.length > 0 && (
              <div>
                <p className="text-[12px] font-bold uppercase tracking-wide text-brand">Brand-owned domains cited</p>
                <Bars rows={m.ownedDomains.slice(0, 6).map((d) => ({ label: d.domain, value: d.share }))} highlight={m.ownedDomains.find((d) => d.brand.toLowerCase() === m.brand.toLowerCase())?.domain} />
              </div>
            )}
            <Panel title="What this means" accent>
              <Bullets items={a.facts.filter((f) => /cited|cite|engine|×/i.test(f)).slice(0, 4)} />
            </Panel>
          </div>
        </div>
      </Slide>
      <Slide section={section} title={st.headline || 'GEO strategy'} page={start + 2} source={GEO_SOURCE}>
        <div className="grid h-full grid-cols-3 gap-4">
          <Panel title="Content strategy">
            <ul className="flex flex-col gap-1.5">{st.contentStrategy.map((x) => <li key={x.pillar}><b>{x.pillar}</b> — {x.detail}{x.evidence && <span className="block text-[11px] text-ink-subtle">{x.evidence}</span>}</li>)}</ul>
          </Panel>
          <Panel title="Go-to-market tactics">
            <ul className="flex flex-col gap-1.5">{st.gtmTactics.map((x) => <li key={x.tactic}><b>{x.tactic}</b>{x.timing ? <span className="text-ink-subtle"> ({x.timing})</span> : null} — {x.detail}</li>)}</ul>
          </Panel>
          <Panel title="Content formats">
            <ul className="flex flex-col gap-1.5">{st.contentFormats.map((x) => <li key={x.format}><b>{x.format}</b> — {x.purpose}{x.where && <span className="block text-[11px] text-ink-subtle">{`Where: ${x.where}`}</span>}</li>)}</ul>
          </Panel>
        </div>
      </Slide>
      <Slide section={section} title="Where to invest, which channels, how to measure" page={start + 3} source={GEO_SOURCE}>
        <div className="grid h-full grid-cols-[1fr_1.15fr_1fr] gap-4">
          <div className="flex flex-col gap-3">
            <Panel title="Where to invest" accent>
              <ul className="flex flex-col gap-1.5">{st.investment.map((x) => <li key={x.area}><b>{x.area}</b>{x.share !== null ? ` · ${pct(x.share, 0)}` : ''} <span className="opacity-80">({x.priority})</span><span className="block text-[11px] opacity-90">{x.rationale}</span></li>)}</ul>
            </Panel>
            {st.kpis.length > 0 && (
              <Panel title="KPIs">
                <ul className="flex flex-col gap-1">{st.kpis.map((k) => <li key={k.metric}><b>{k.metric}</b>: {k.baseline} → {k.target}{k.timeframe ? ` (${k.timeframe})` : ''}</li>)}</ul>
              </Panel>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <table className="w-full text-[11.5px]">
              <thead><tr className="bg-brand-deep text-left text-brand-deep-ink"><th className="px-2 py-1">Channel</th><th className="px-2 py-1">Type</th><th className="px-2 py-1">Role</th></tr></thead>
              <tbody>{st.channels.map((c) => <tr key={c.channel} className="border-b border-line align-top"><td className="px-2 py-1 font-semibold">{c.channel}{c.priority === 'high' ? ' ●' : ''}</td><td className="px-2 py-1 capitalize">{c.type}</td><td className="px-2 py-1 text-ink-muted">{c.role}</td></tr>)}</tbody>
            </table>
            <p className="text-[10.5px] text-ink-subtle">● high priority</p>
          </div>
          <div className="flex flex-col gap-3">
            <Panel title="Media relations">
              <ul className="flex flex-col gap-1.5">{st.mediaRelations.map((x) => <li key={x.target}><b>{x.target}</b> — {x.angle}{x.asset && <span className="block text-[11px] text-ink-subtle">{`Offer: ${x.asset}`}</span>}</li>)}</ul>
            </Panel>
            {st.roadmap.length > 0 && (
              <Panel title="Roadmap">
                <ul className="flex flex-col gap-1">{st.roadmap.map((r) => <li key={r.phase}><b>{r.phase}</b>{r.timing ? ` (${r.timing})` : ''}: {r.actions.join('; ')}</li>)}</ul>
              </Panel>
            )}
          </div>
        </div>
      </Slide>
    </>
  );
}

// ── 9b Added plans and creative briefs ─────────────────────────────────────────

const PLAN_SOURCE = 'Source: RF AI Persona plan written from the survey data, the personas and the roundtable, applying recognised frameworks.';
const BRIEF_SOURCE = 'Source: RF AI Persona AIGC creative brief written from the whole study. Audience insight comes from simulated personas: treat it as a hypothesis.';

function Panel({ title, children, accent = false }: { title: string; children: ReactNode; accent?: boolean }) {
  return (
    <div className={cn('rounded-md p-3', accent ? 'bg-brand-deep text-brand-deep-ink' : 'border border-line')}>
      <p className={cn('text-[12px] font-bold uppercase tracking-wide', accent ? 'text-[var(--color-highlight)]' : 'text-brand')}>{title}</p>
      <div className="mt-1 text-[12.5px] leading-snug">{children}</div>
    </div>
  );
}

const Bullets = ({ items }: { items: string[] }) => <ul className="flex list-disc flex-col gap-1 pl-4">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

function PlanSlides({ x, start }: { x: Extract<ReportExtra, { kind: 'COMMS_PLAN' }>; start: number }) {
  const c = x.content;
  return (
    <>
      <Slide section="PR, communications and marketing plan" title={c.title || x.question} page={start} source={PLAN_SOURCE}>
        <div className="grid h-full grid-cols-[1.25fr_1fr] gap-5">
          <div className="flex flex-col gap-3">
            <p className="text-[13px] italic text-ink-muted">“{x.question}”</p>
            <p className="text-[15px] leading-snug">{c.answer}</p>
            {c.positioning && <Panel title="Positioning" accent><p>{c.positioning}</p></Panel>}
          </div>
          <div className="flex flex-col gap-3">
            {c.objectives.length > 0 && <Panel title="Objectives"><Bullets items={c.objectives.slice(0, 5)} /></Panel>}
            {c.keyMessages.length > 0 && (
              <Panel title="Key messages">
                <ul className="flex flex-col gap-1.5">{c.keyMessages.slice(0, 5).map((m, i) => <li key={i}><b>{m.message}</b> <span className="text-ink-subtle">— {m.audience}</span></li>)}</ul>
              </Panel>
            )}
          </div>
        </div>
      </Slide>
      <Slide section="PR, communications and marketing plan" title="Channels, phasing and measurement" page={start + 1} source={PLAN_SOURCE}>
        <div className="grid h-full grid-cols-[1.1fr_1fr] gap-5">
          <div className="flex flex-col gap-3">
            {c.channels.length > 0 && (
              <table className="w-full text-[12px]">
                <thead><tr className="bg-brand-deep text-left text-brand-deep-ink"><th className="px-2 py-1">Type</th><th className="px-2 py-1">Channel</th><th className="px-2 py-1">Role</th></tr></thead>
                <tbody>{c.channels.slice(0, 9).map((ch, i) => <tr key={i} className="border-b border-line align-top"><td className="px-2 py-1 capitalize">{ch.type}</td><td className="px-2 py-1 font-semibold">{ch.channel}</td><td className="px-2 py-1 text-ink-muted">{ch.role}</td></tr>)}</tbody>
              </table>
            )}
            {c.kpis.length > 0 && <Panel title="KPIs"><Bullets items={c.kpis.slice(0, 6).map((k) => `${k.kpi}${k.target ? ` — ${k.target}` : ''}`)} /></Panel>}
          </div>
          <div className="flex flex-col gap-3">
            {c.phasedPlan.length > 0 && (
              <Panel title="Phased plan">
                <ol className="flex flex-col gap-1.5">{c.phasedPlan.slice(0, 4).map((ph, i) => <li key={i}><b>{ph.phase}</b>{ph.timing ? <span className="text-ink-subtle"> ({ph.timing})</span> : null}<Bullets items={ph.activities.slice(0, 3)} /></li>)}</ol>
              </Panel>
            )}
            {c.risks.length > 0 && <Panel title="Risks" accent><Bullets items={c.risks.slice(0, 4).map((r) => `${r.risk} → ${r.mitigation}`)} /></Panel>}
          </div>
        </div>
      </Slide>
    </>
  );
}

const BRIEF_ROWS = ['brand', 'objective', 'audience', 'platform', 'concept', 'keyMessage', 'mood', 'narrative', 'subject', 'environment', 'style', 'palette'];

function BriefSlides({ x, start }: { x: Extract<ReportExtra, { kind: 'CREATIVE_BRIEF' }>; start: number }) {
  const f = x.content.fields;
  const label = (k: string) => BRIEF_FIELDS.find((b) => b.key === k)?.label ?? k;
  const rows = BRIEF_ROWS.filter((k) => f[k]?.trim());
  return (
    <>
      <Slide section="AIGC creative brief" title={f.concept || f.projectTitle || x.question} page={start} source={BRIEF_SOURCE}>
        <dl className="grid h-full grid-cols-2 content-start gap-x-6 gap-y-2">
          {rows.map((k) => (
            <div key={k} className="border-t border-line pt-1.5">
              <dt className="text-[11px] font-bold uppercase tracking-wide text-brand">{label(k)}</dt>
              <dd className="text-[13px] leading-snug">{f[k]}</dd>
            </div>
          ))}
        </dl>
      </Slide>
      <Slide section="AIGC creative brief" title="Shot prompts" page={start + 1} source={BRIEF_SOURCE}>
        <ol className="grid h-full content-start gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, x.content.shots.length))}, minmax(0, 1fr))` }}>
          {x.content.shots.slice(0, 6).map((sh, i) => (
            <li key={i} className="rounded-md border border-line p-3">
              <p className="text-[12px] font-bold uppercase tracking-wide text-brand">{`Shot ${i + 1}`}{sh.title ? ` — ${sh.title}` : ''}</p>
              <p className="mt-1 text-[12.5px] leading-snug">{sh.prompt}</p>
            </li>
          ))}
        </ol>
      </Slide>
    </>
  );
}

// ── 10 Method ─────────────────────────────────────────────────────────────────

function Method({ r, page }: { r: Report; page: number }) {
  return (
    <Slide section="Method and limits" title="How to read this report" page={page} source={null}>
      <div className="grid h-full grid-cols-2 gap-8 text-[14px] leading-snug">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>Each market is split into three tiers of its published household-income bands (or age groups where no income break is published). A persona stands for a tier and is described by the statements on which the tier differs most from the market.</li>
          <li>Names, ages, occupations and cities are illustrative, written to make each tier easy to picture. They are not real people.</li>
          <li>{`Each persona answered alone and scored ${r.roundtable.categories.length} categories from 0 to 100. Means, bands (≥60 willing, 40–59 depends, <40 not keen) and the featured voices are computed in code.`}</li>
        </ul>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>Market indices combine pillars entered by the team (with their sources) and, where not entered, brand friendliness and category demand from the roundtable. Missing pillars are left out and the weights rescaled.</li>
          <li>The roundtable is a simulation for decision support. Treat its results as hypotheses to test in market, not as evidence of what real consumers will do.</li>
          {r.inputs.some((i) => i.source) && <li>{`Market input sources: ${[...new Set(r.inputs.map((i) => i.source).filter(Boolean))].join('; ')}.`}</li>}
          {r.roundtable.isMock && <li className="font-semibold text-warn">This report was produced with the mock model provider and carries no meaning.</li>}
        </ul>
      </div>
    </Slide>
  );
}

/** The whole deck. Page numbers are worked out first, since the personas and heatmap may run to several slides. */
/**
 * `foldProfiles`: in the report preview on the Results step, the persona profile slides are one
 * collapsible group (src/ui/report/SlideGroup.tsx). The full report page, the PDF and the
 * PowerPoint always show every slide.
 */
export function SlideDeck({ r, modules, brand, extras = [], geo = [], foldProfiles = false }: { r: Report; modules?: Set<string>; brand?: BrandTheme | null; extras?: ReportExtra[]; geo?: GeoDeckItem[]; foldProfiles?: boolean }) {
  const on = (m: string) => !modules || modules.has(m);
  const profiled = on('persona_profiles') ? r.cast.filter((p) => p.answer) : [];
  let page = 1;
  const at = (n: number) => { const start = page + 1; page += n; return start; };
  const about = on('about_slide') ? at(1) : 0;
  const potential = on('market_potential') ? at(1) : 0;
  const entry = on('market_entry') ? at(1) : 0;
  const castStart = at(castPages(r).length);
  const roundtablePage = at(1);
  const heatStart = at(chunk(r.cast.filter((p) => p.answer), 15).length);
  const logStart = at(logSlideCount(r));
  const profileStart = at(profiled.length);
  const commsPage = at(1);
  // GEO: four slides per uploaded audit, then plans and creative briefs added from the Results step.
  const geoStarts = geo.map(() => at(4));
  // Plans and creative briefs added from the Results step: two slides each, after Communications.
  const extraStarts = extras.map(() => at(2));
  const methodPage = at(1);
  return (
    <BrandProvider logo={brand?.logo ?? null} name={brand?.name ?? null}>
    <div className="slide-deck flex flex-col gap-6" style={brand ? (brandStyle(brand) as React.CSSProperties) : undefined} data-brand={brand ? brand.name : undefined}>
      <MockBanner show={r.roundtable.isMock} />
      <Cover r={r} />
      {about > 0 && <About page={about} />}
      {potential > 0 && <Potential r={r} page={potential} />}
      {entry > 0 && <Entry r={r} page={entry} />}
      <CastSlides r={r} start={castStart} />
      <Roundtable r={r} page={roundtablePage} />
      <Heatmaps r={r} start={heatStart} />
      <RoundtableLog r={r} start={logStart} fold={foldProfiles} />
      {foldProfiles && profiled.length > 1 ? (
        <SlideGroup
          id="persona-profiles"
          title="Persona profiles"
          count={profiled.length}
          chips={profiled.map((p) => ({
            id: `profile-${p.id}`,
            label: <><PersonaAvatar name={p.name} profile={p.profile} size={22} /><span>{p.name}</span><span className="text-ink-subtle">{`${p.profile.market} · ${p.profile.tierLabel}`}</span></>,
          }))}
        >
          {profiled.map((p, i) => <div key={p.id} id={`profile-${p.id}`} className="scroll-mt-32"><Profile p={p} r={r} page={profileStart + i} /></div>)}
        </SlideGroup>
      ) : (
        profiled.map((p, i) => <Profile key={p.id} p={p} r={r} page={profileStart + i} />)
      )}
      <Comms r={r} page={commsPage} />
      {geo.map((g, i) => <GeoSlides key={g.id} g={g} start={geoStarts[i]!} />)}
      {extras.map((x, i) => (x.kind === 'COMMS_PLAN' ? <PlanSlides key={x.id} x={x} start={extraStarts[i]!} /> : <BriefSlides key={x.id} x={x} start={extraStarts[i]!} />))}
      <Method r={r} page={methodPage} />
    </div>
    </BrandProvider>
  );
}
