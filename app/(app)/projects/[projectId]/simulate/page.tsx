import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { env } from '@/lib/env';
import { DEFAULT_CATEGORIES, DEFAULT_QUESTION, latestBrief, latestCast, roundtableHistory } from '@/roundtable/service';
import type { RoundtableSummary } from '@/roundtable/schemas';
import { fmtDateTime, TZ_LABEL } from '@/lib/time';
import type { CastProfile } from '@/roundtable/engine';
import { band, BAND_LABEL } from '@/roundtable/marketIndex';
import { PersonaAvatar } from '@/ui/report/PersonaCard';
import { WorkflowNav } from '../WorkflowNav';
import { DecisionGuidance } from '../DecisionGuidance';
import { RefreshWhileImporting } from '../data/RefreshWhileImporting';
import type { Selection } from '@/roundtable/selection';
import { RoundtableRecordActions, StartRoundtableButton } from './RoundtableControls';
import { TranslationNote } from './TranslationNote';
import { onPanel } from '@/roundtable/panel';
import { translationsFor } from '@/roundtable/contentLocale';
import { EDIT_IN_PLACE, getDebate, listDebates } from '@/debate/service';
import { suggestedSwarm } from '@/advice/briefImport';
import { DebateDetail, DebateForm } from '../personas/DebatePanel';
import { DebateRecordActions } from '../personas/DebateRecordActions';
import { toDebateView } from '../personas/debateView';
import { projectModules } from '@/modules/project';
import { Collapsible } from '@/ui/Collapsible';

export const metadata = { title: 'Roundtable · RF AI Persona Intelligence' };
export const dynamic = 'force-dynamic';

const BAND_CLS = { willing: 'border-ok/40 bg-ok-soft text-ok', depends: 'border-warn/40 bg-warn-soft text-warn', unlikely: 'border-line bg-pending-soft text-pending' } as const;
const STANCE_CLS: Record<string, string> = { support: 'border-ok/40 bg-ok-soft text-ok', oppose: 'border-danger/40 bg-danger-soft text-danger', undecided: 'border-line bg-pending-soft text-pending' };
const STANCE_LABEL: Record<string, string> = { support: 'Supports', oppose: 'Opposes', undecided: 'Undecided' };

/**
 * Step 4 — the roundtable and the agent swarm debate, on one panel (the ticked, approved personas).
 * Every persona answers the question alone, scores each category 0–100 and takes a stance on the
 * hypothesis; a hypothesis test then continues as a debate among the most relevant half of the panel.
 */
export default async function RoundtableStepPage(props: PageProps<'/projects/[projectId]/simulate'>) {
  const { projectId } = await props.params;
  const search = await props.searchParams;
  const user = await requireUser(`/projects/${projectId}/simulate`);
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) notFound();
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true } });
  if (!project) notFound();

  const [brief, cast, history] = await Promise.all([latestBrief(projectId), latestCast(projectId), roundtableHistory(projectId)]);
  const rt = history[0] ?? null;
  // Every finished roundtable is listed with its takeaways, the latest first; only one still under way
  // (or one that stopped) is shown on its own, with its progress.
  const listed = history.filter((r) => r.status === 'COMPLETED' || r !== rt);
  const latestListed = rt?.status === 'COMPLETED' ? rt.id : null;
  // The roundtable shown on the right: one picked from the list, else the latest.
  const shownRt = (typeof search.rt === 'string' ? listed.find((r) => r.id === search.rt) : null) ?? listed[0] ?? null;
  const canRun = can(ctx, 'simulation.run', projectId) && (await projectModules(projectId)).has('roundtable');
  const roundtableOn = (await projectModules(projectId)).has('roundtable');
  const panelSize = (cast?.personas ?? []).filter((p) => onPanel(p.versions[0])).length;
  const castReady = Boolean(cast && cast.buildStatus === 'COMPLETED' && panelSize >= 2);
  const running = rt?.status === 'QUEUED' || rt?.status === 'RUNNING';
  const personas = new Map((cast?.personas ?? []).map((p) => [p.id, { name: p.name, profile: p.versions[0]?.profile as unknown as CastProfile | null }]));
  // Answers may belong to an earlier cast; read their names from the personas themselves.
  const answerPersonas = await prisma.persona.findMany({ where: { id: { in: history.flatMap((r) => r.answers.map((a) => a.personaId)) } }, select: { id: true, name: true } });
  for (const p of answerPersonas) if (!personas.has(p.id)) personas.set(p.id, { name: p.name, profile: null });
  const answers = [...(rt?.answers ?? [])].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const isMock = env().MODEL_PROVIDER === 'mock';
  const sel = rt?.selection as unknown as Selection | null;
  const selection = sel?.activated ? sel : null;
  const stale = rt && cast && rt.cohortId !== cast.id;
  // "Edit" on an earlier roundtable opens the start form pre-filled with it, to change and run as new.
  const editRt = typeof search.editRoundtable === 'string' ? history.find((r) => r.id === search.editRoundtable) ?? null : null;
  const editable = !running && castReady && canRun;
  // The start form begins from the brief's question and categories (or the roundtable being edited);
  // either can be changed to start a new discussion beyond the brief.
  const rtInitial = editRt
    ? { question: editRt.question, categories: editRt.categories, mode: ((editRt.selection as { mode?: string } | null)?.mode === 'all' ? 'all' : 'auto') as 'auto' | 'all' }
    : { question: brief?.researchQuestion ?? DEFAULT_QUESTION.en, categories: (brief?.categories.length ?? 0) >= 2 ? brief!.categories : DEFAULT_CATEGORIES.en, mode: 'auto' as const };

  // ── Hypothesis tests: debates on the roundtable's panel, and earlier debates run on their own ──
  const debateOn = (await projectModules(projectId)).has('debate');
  const canDebate = can(ctx, 'simulation.run', projectId);
  const allDebates = debateOn ? await listDebates(user, projectId) : [];
  // The roundtable a hypothesis is tested on: one chosen with "Test this", else the latest finished.
  const latestDone = history.find((r) => r.status === 'COMPLETED') ?? null;
  const chosenRt = typeof search.test === 'string' ? history.find((r) => r.id === search.test && r.status === 'COMPLETED') ?? null : null;
  const completedRt = chosenRt ?? latestDone;
  const onThis = allDebates.filter((d) => completedRt && d.roundtableId === completedRt.id);
  const VERDICT: Record<string, { label: string; cls: string }> = {
    supported: { label: 'Supported', cls: 'border-ok/40 bg-ok-soft text-ok' },
    not_supported: { label: 'Not supported', cls: 'border-danger/40 bg-danger-soft text-danger' },
    mixed: { label: 'Mixed', cls: 'border-warn/40 bg-warn-soft text-warn' },
  };
  const verdictOf = (d: (typeof allDebates)[number]) => ((d.conclusion ?? null) as { verdict?: { answer?: string } | null } | null)?.verdict?.answer ?? null;
  const suggestionsOf = (r: (typeof history)[number]) => ((r.summary ?? null) as { hypotheses?: string[] } | null)?.hypotheses ?? [];
  const testHref = (rtId: string, h: string) => `/projects/${projectId}/simulate?test=${rtId}&h=${encodeURIComponent(h)}#debate`;
  const canTest = (r: (typeof history)[number]) => debateOn && canDebate && castReady && r.status === 'COMPLETED' && r.cohortId === cast?.id;
  const otherDebates = allDebates.filter((d) => !onThis.includes(d));
  const testsPer = new Map<string, number>();
  for (const d of allDebates) if (d.roundtableId) testsPer.set(d.roundtableId, (testsPer.get(d.roundtableId) ?? 0) + 1);
  const requested = typeof search.debate === 'string' ? search.debate : onThis[0]?.id;
  const editRow = typeof search.edit === 'string' ? await getDebate(user, projectId, search.edit) : null;
  const replacing = editRow && EDIT_IN_PLACE.includes(editRow.status) ? editRow.id : null;
  const editing = editRow ? { topic: editRow.topic, hypothesis: editRow.hypothesis ?? '', focusSegments: editRow.focusSegments, rounds: editRow.rounds } : null;
  const debateRow = requested ? await getDebate(user, projectId, requested) : null;
  const debate = debateRow ? toDebateView(debateRow) : null;
  const debateRunning = debate?.status === 'QUEUED' || debate?.status === 'RUNNING';
  const [swarm, briefHypotheses] = await Promise.all([
    suggestedSwarm(projectId),
    brief ? prisma.hypothesis.findMany({ where: { briefId: brief.id }, select: { statement: true }, orderBy: { createdAt: 'asc' } }) : Promise.resolve([]),
  ]);
  // Suggestions: what the roundtable proposes testing first, then the brief's hypotheses.
  const hypothesisOptions = [...new Set([...(completedRt ? suggestionsOf(completedRt) : []), swarm?.hypothesis, ...briefHypotheses.map((h) => h.statement)].filter((h): h is string => Boolean(h && h.trim())))];
  const pickedHypothesis = typeof search.h === 'string' ? search.h.slice(0, 1000) : null;
  const testSetup = editing ?? (completedRt ? { topic: completedRt.question, hypothesis: pickedHypothesis ?? hypothesisOptions[0] ?? '', focusSegments: swarm?.focusSegments ?? [], rounds: swarm?.rounds ?? 2 } : null);

  // ── Both languages: stored translations of the roundtable and the debate shown ──
  const rtLang = rt?.status === 'COMPLETED' ? await translationsFor({ kind: 'roundtable', id: rt.id }, rt.language) : null;
  const debateLang = debateRow?.status === 'COMPLETED' ? await translationsFor({ kind: 'debate', id: debateRow.id }, debateRow.language) : null;

  return (
    <div className="flex flex-col gap-6">
      <WorkflowNav projectId={projectId} projectName={project.name} current="SIMULATION" />
      <RefreshWhileImporting active={running || debateRunning || Boolean(rtLang?.pending) || Boolean(debateLang?.pending)} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Roundtable</h1>
          <p className="mt-1 max-w-prose text-sm text-ink-muted">Step 1: every approved persona answers the question alone and scores each category from 0 to 100. Step 2: test the hypotheses it raises, each as a debate among the half of the panel most relevant to it.</p>
        </div>
        <Link href={`/projects/${projectId}/advanced/simulate` as Route} className="text-sm text-link underline-offset-2 hover:underline">
          Advanced simulation tools →
        </Link>
      </header>

      {!roundtableOn && (
        <p className="max-w-3xl rounded border border-info/40 bg-info-soft px-4 py-3 text-sm text-ink">
          The roundtable is switched off for this project&rsquo;s use case. Turn it on under Use case and modules in the Brief, or go straight to <Link href={`/projects/${projectId}/results` as Route} className="text-link underline">Results</Link>.
        </p>
      )}
      <section id="question" className="panel max-w-3xl scroll-mt-48 px-5 py-5">
        {editable ? (
          <>
            <StartRoundtableButton
              projectId={projectId}
              label={rt ? 'Run a new roundtable' : 'Start the roundtable'}
              initial={rtInitial}
              editing={Boolean(editRt)}
              key={editRt?.id ?? `new-${rt?.id ?? ''}`}
              intro={
                <div className="mt-2 flex flex-col gap-1">
                  {rt && rt.question !== rtInitial.question && (
                    <p className="text-xs text-ink-subtle"><span className="font-semibold">Last roundtable: </span>{rt.question}</p>
                  )}
                  <p className="text-sm text-ink">{`Up to ${panelSize} approved personas will answer, then a strategist writes the takeaways.`}</p>
                  {isMock && <p className="text-xs text-warn">The mock model provider is configured: answers will be placeholders.</p>}
                </div>
              }
            />
          </>
        ) : (
          <>
            <p className="eyebrow">Step 1 · Ask the panel</p>
            <p className="mt-1 text-lg font-semibold text-ink">{rt?.question ?? brief?.researchQuestion ?? '—'}</p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {(rt?.categories ?? brief?.categories ?? []).map((c) => (
                <li key={c} className="rounded-sm border border-line bg-bg px-2 py-0.5 text-xs text-ink-muted">{c}</li>
              ))}
            </ul>
            {rt?.hypothesis && <p className="mt-3 text-sm text-ink-muted"><span className="font-semibold text-ink">Hypothesis: </span>{rt.hypothesis}</p>}
            {!running && (
              <div className="mt-5 flex flex-col gap-2">
                {!castReady ? (
                  <p className="text-sm text-ink-muted">
                    Tick and approve at least two personas first. <Link href={`/projects/${projectId}/personas` as Route} className="text-link underline">Go to the personas</Link>
                  </p>
                ) : (
                  <p className="text-sm text-ink-muted">Starting a roundtable needs the simulation.run permission.</p>
                )}
              </div>
            )}
          </>
        )}
        {stale && !running && <p className="mt-3 text-xs text-ink-subtle">The personas have been rebuilt since the last roundtable; run it again to use them.</p>}
      </section>

      {rt && selection && (
        <details className="panel max-w-3xl" open={running}>
          <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink">
            {`${selection.activated.length} of ${selection.activated.length + selection.skipped.length} personas activated${selection.markets.length ? ` · ${selection.markets.join(', ')}` : ''}`}
          </summary>
          <div className="grid gap-4 border-t border-line px-5 py-4 md:grid-cols-2">
            {([['Activated', selection.activated], ['Not asked', selection.skipped]] as const).map(([title, rows]) => (
              <div key={title}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {rows.length === 0 && <li className="text-xs text-ink-subtle">—</li>}
                  {rows.map((r) => {
                    const p = personas.get(r.personaId);
                    return (
                      <li key={r.personaId} className="text-xs">
                        <span className="font-semibold text-ink">{p?.name ?? '—'}</span>
                        {p?.profile && <span className="text-ink-muted">{` · ${p.profile.market} · ${p.profile.tierLabel}`}</span>}
                        <p className="text-ink-subtle">{r.reason}</p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}

      {rt && rt.status !== 'COMPLETED' && (
        // While the personas answer, or when the roundtable stopped; a finished one joins the list below.
        <Collapsible open={running} className="max-w-3xl" title={running ? (rt.phase === 'SUMMARY' ? 'Writing the takeaways…' : 'Personas answering…') : 'Roundtable stopped'} note={`${rt.answers.length} of ${rt.total} answered`}>
        <section aria-live="polite">
          <div className="px-4 py-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-track">
              <div className="motion-progress h-full bg-brand-mark" style={{ width: `${rt.total ? Math.round((rt.answers.length / rt.total) * 100) : 0}%` }} />
            </div>
            {rt.failureReason && <p role="alert" className={`mt-3 rounded border px-3 py-2 text-sm ${rt.status === 'FAILED' ? 'border-danger bg-danger-soft text-danger' : 'border-warn bg-warn-soft text-warn'}`}>{rt.failureReason}</p>}
            <ul className="mt-3 flex flex-col divide-y divide-line">
              {answers.slice(0, 8).map((a) => {
                const p = personas.get(a.personaId);
                const b = band(a.overall ?? 0);
                return (
                  <li key={a.id} className="flex gap-3 py-2.5">
                    <PersonaAvatar name={p?.name ?? '?'} profile={p?.profile} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {p?.name ?? 'Persona'} <span className="font-normal text-ink-subtle">· {a.market} · {p?.profile?.tierLabel ?? ''}</span>
                      </p>
                      {a.ok ? <p className="text-sm text-ink-muted">“{a.quote}”</p> : <p className="text-sm text-warn">No usable answer.</p>}
                      {a.stance && a.argument && (
                        <p className="mt-1 text-xs text-ink-subtle">
                          <span className={`mr-1.5 rounded-sm border px-1.5 py-px font-medium ${STANCE_CLS[a.stance] ?? ''}`}>{STANCE_LABEL[a.stance] ?? a.stance}</span>
                          {a.argument}
                        </p>
                      )}
                    </div>
                    {a.ok && <span className={`h-fit shrink-0 rounded-sm border px-2 py-0.5 text-xs font-medium ${BAND_CLS[b]}`}>{`${Math.round(a.overall ?? 0)} · ${BAND_LABEL[b]}`}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
        </Collapsible>
      )}

      {listed.length > 0 && (
        // Collapsed by default, like the hypothesis panel: a list of every roundtable on the left and
        // the one chosen on the right. Picking one from a link opens the section on it.
        <Collapsible id="roundtables" title=<>Roundtables</> note={`${listed.length} ${listed.length === 1 ? 'discussion' : 'discussions'}`} open={Boolean(search.rt)}>
          <section aria-labelledby="rt-history" className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <h2 id="rt-history" className="sr-only">Roundtables</h2>
            <nav aria-label="Roundtables" className="panel h-fit">
              <ul className="flex flex-col divide-y divide-line">
                {listed.map((r) => {
                  const ok = r.answers.filter((a) => a.ok);
                  const avg = ok.length ? Math.round(ok.reduce((t, a) => t + (a.overall ?? 0), 0) / ok.length) : null;
                  const current = r.id === shownRt?.id;
                  return (
                    <li key={r.id} data-roundtable-entry={r.id === latestListed ? 'latest' : 'earlier'}>
                      <Link
                        href={`/projects/${projectId}/simulate?rt=${r.id}#roundtables` as Route}
                        aria-current={current ? 'true' : undefined}
                        className={`block px-3.5 py-2 hover:bg-bg ${current ? 'border-l-2 border-brand bg-brand-soft/40' : 'border-l-2 border-transparent'}`}
                      >
                        <span className="line-clamp-2 text-xs text-ink">
                          {r.id === latestListed && <span className="mr-1.5 rounded-sm border border-brand/40 bg-brand-soft px-1 py-px text-[10px] font-medium text-brand">Latest</span>}
                          {r.question}
                        </span>
                        <span className="mt-0.5 block text-[10.5px] text-ink-subtle">
                          {[fmtDateTime(r.createdAt), r.status === 'COMPLETED' ? 'completed' : r.status === 'FAILED' ? 'failed' : 'stopped', avg !== null ? `openness ${avg}` : null, testsPer.get(r.id) ? `${testsPer.get(r.id)} test(s)` : null].filter(Boolean).join(' · ')}
                        </span>
                      </Link>
                      <RoundtableRecordActions projectId={projectId} roundtableId={r.id} status={r.status} canManage={canRun} compact />
                    </li>
                  );
                })}
              </ul>
            </nav>
            {shownRt && (() => {
              const r = shownRt;
              const summary = r.summary as unknown as RoundtableSummary | null;
              const ok = r.answers.filter((a) => a.ok);
              const avg = ok.length ? Math.round(ok.reduce((t, a) => t + (a.overall ?? 0), 0) / ok.length) : null;
              const rows = [...r.answers].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
              const tests = allDebates.filter((d) => d.roundtableId === r.id);
              return (
                <article className="panel min-w-0" aria-label="Roundtable details" data-roundtable-detail={r.id === latestListed ? 'latest' : 'earlier'}>
                  <div className="flex flex-col gap-1 px-5 py-4">
                    <p className="text-xs text-ink-subtle">
                      {r.id === latestListed && <span className="mr-1.5 rounded-sm border border-brand/40 bg-brand-soft px-1.5 py-px font-medium text-brand">Latest</span>}
                      {fmtDateTime(r.createdAt)} {TZ_LABEL}
                      {' · '}
                      {r.status === 'COMPLETED' ? 'Completed' : r.status === 'FAILED' ? 'Failed' : 'Stopped'}
                      {' · '}
                      {`${r.answers.length} of ${r.total} answered`}
                      {avg !== null && <>{' · '}{`Average openness ${avg}`}</>}
                    </p>
                    <h3 className="text-base font-semibold text-ink">{r.question}</h3>
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {r.categories.map((c) => (
                        <li key={c} className="rounded-sm border border-line bg-bg px-2 py-0.5 text-xs text-ink-muted">{c}</li>
                      ))}
                    </ul>
                    {summary?.consensus && <p className="mt-2 text-sm text-ink-muted">{summary.consensus}</p>}
                    {summary && summary.takeaways.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Key takeaways</p>
                        <ul className="mt-1 flex flex-col gap-0.5 text-sm text-ink">
                          {summary.takeaways.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-subtle" />{t}</li>)}
                        </ul>
                      </div>
                    )}
                    {r.hypothesis && (
                      <div className="mt-2 flex flex-col gap-1">
                        <p className="text-sm text-ink-muted"><span className="font-semibold text-ink">Hypothesis: </span>{r.hypothesis}</p>
                        <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                          <span>Positions on the hypothesis, given alone:</span>
                          {(['support', 'oppose', 'undecided'] as const).map((k) => (
                            <span key={k} className={`rounded-sm border px-1.5 py-px font-medium ${STANCE_CLS[k]}`}>{STANCE_LABEL[k]} {r.answers.filter((a) => a.stance === k).length}</span>
                          ))}
                        </p>
                      </div>
                    )}
                    {r.failureReason && <p className="mt-2 text-sm text-warn">{r.failureReason}</p>}
                  </div>
                  {(suggestionsOf(r).length > 0 || tests.length > 0) && (
                    <div className="flex flex-col gap-2 border-t border-line px-5 py-3">
                      {suggestionsOf(r).length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Hypotheses to test next</p>
                          <ul className="mt-1 flex flex-col gap-1">
                            {suggestionsOf(r).map((h) => (
                              <li key={h} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-ink">
                                <span className="min-w-0 flex-1">{h}</span>
                                {canTest(r) && <Link href={testHref(r.id, h) as Route} className="shrink-0 text-xs font-semibold text-link hover:underline">Test this →</Link>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {tests.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Hypothesis tests</p>
                          <ul className="mt-1 flex flex-col gap-1">
                            {tests.map((d) => {
                              const v = verdictOf(d);
                              return (
                                <li key={d.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                                  {v && VERDICT[v] ? (
                                    <span className={`rounded-sm border px-1.5 py-px text-[11px] font-medium ${VERDICT[v].cls}`}>{VERDICT[v].label}</span>
                                  ) : (
                                    <span className="rounded-sm border border-line px-1.5 py-px text-[11px] text-ink-subtle">{d.status.toLowerCase()}</span>
                                  )}
                                  <Link href={`/projects/${projectId}/simulate?debate=${d.id}#debate` as Route} className="min-w-0 flex-1 text-ink hover:text-link hover:underline">{d.hypothesis || d.topic}</Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  {rtLang && r.id === rt?.id && (
                    <div className="px-5 pt-1">
                      <TranslationNote projectId={projectId} kind="roundtable" id={r.id} {...rtLang} canRun={canRun} />
                    </div>
                  )}
                  <details className="group border-t border-line">
                    <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink">
                      {`Every answer (${rows.length})`}
                    </summary>
                    <ul className="flex flex-col divide-y divide-line border-t border-line px-5">
                      {rows.map((a) => {
                        const p = personas.get(a.personaId);
                        const b = band(a.overall ?? 0);
                        return (
                          <li key={a.id} className="flex gap-3 py-2.5">
                            <PersonaAvatar name={p?.name ?? '?'} profile={p?.profile} size={32} />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-ink">
                                {p?.name ?? 'Persona'} <span className="font-normal text-ink-subtle">· {a.market}</span>
                              </p>
                              {a.ok ? <p className="text-sm text-ink-muted">“{a.quote}”</p> : <p className="text-sm text-warn">No usable answer.</p>}
                              {a.stance && a.argument && (
                                <p className="mt-1 text-xs text-ink-subtle">
                                  <span className={`mr-1.5 rounded-sm border px-1.5 py-px font-medium ${STANCE_CLS[a.stance] ?? ''}`}>{STANCE_LABEL[a.stance] ?? a.stance}</span>
                                  {a.argument}
                                </p>
                              )}
                            </div>
                            {a.ok && <span className={`h-fit shrink-0 rounded-sm border px-2 py-0.5 text-xs font-medium ${BAND_CLS[b]}`}>{`${Math.round(a.overall ?? 0)} · ${BAND_LABEL[b]}`}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                </article>
              );
            })()}
          </section>
        </Collapsible>
      )}

      {debateOn && (castReady || allDebates.length > 0) && (
        <Collapsible title=<>Step 2 · Test a hypothesis</> note="agent swarm debate" open={Boolean(search.debate || search.edit || search.test) || debateRunning}>
          <section aria-labelledby="debate-heading" id="debate" className="scroll-mt-48">
            <p className="max-w-prose text-xs text-ink-subtle">
              Test a claim the roundtable raised: pick one of its suggested hypotheses or write your own. The half of the panel most relevant to it argues it as a crew of agents, with a moderator, an evidence analyst, a devil&rsquo;s advocate and a judge, and the verdict is listed under the roundtable. Test as many hypotheses as you need.
            </p>
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
              <div className="flex flex-col gap-4">
                <div className="panel px-3.5 py-3">
                  {!canDebate ? (
                    <p className="text-sm text-ink-muted">Running a debate needs the simulation.run permission.</p>
                  ) : !completedRt || !castReady || completedRt.cohortId !== cast?.id ? (
                    <p className="text-sm text-ink-muted">Run a roundtable on the current personas first. Hypotheses are then tested on its panel.</p>
                  ) : (
                    <DebateForm
                      projectId={projectId}
                      cohorts={[{ id: cast!.id, name: cast!.name, approved: panelSize }]}
                      runs={[]}
                      hypotheses={hypothesisOptions}
                      suggested={testSetup}
                      editing={Boolean(editing)}
                      returnTo="journey"
                      roundtableId={editRow?.roundtableId ?? completedRt.id}
                      replaceDebateId={replacing}
                      variant="test"
                      key={editing ? `edit-${search.edit}` : `new-${completedRt.id}-${pickedHypothesis ?? ''}`}
                    />
                  )}
                </div>
                {([['Hypothesis tests on this roundtable', onThis], ['Earlier debates', otherDebates]] as const).map(([title, rows]) =>
                  rows.length === 0 ? null : (
                    <nav key={title} aria-label={title} className="panel">
                      <div className="panel-head"><h3 className="font-sans text-sm font-medium text-ink">{title}</h3></div>
                      <ul className="flex flex-col divide-y divide-line">
                        {rows.map((d) => (
                          <li key={d.id}>
                            <Link
                              href={`/projects/${projectId}/simulate?debate=${d.id}#debate` as Route}
                              aria-current={d.id === debate?.id ? 'true' : undefined}
                              className={`block px-3.5 py-2 hover:bg-bg ${d.id === debate?.id ? 'border-l-2 border-brand bg-brand-soft/40' : 'border-l-2 border-transparent'}`}
                            >
                              <span className="line-clamp-2 text-xs text-ink">{d.hypothesis || d.topic}</span>
                              <span className="mt-0.5 block text-[10.5px] text-ink-subtle">{`${d.status.toLowerCase()} · ${fmtDateTime(d.createdAt)}${d.isMock ? ' · mock' : ''}${d.roundtableId ? '' : ' · run on its own'}`}</span>
                            </Link>
                            {canDebate && <DebateRecordActions projectId={projectId} debateId={d.id} status={d.status} base="simulate" />}
                          </li>
                        ))}
                      </ul>
                    </nav>
                  ),
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                {debateLang && debateRow && <TranslationNote projectId={projectId} kind="debate" id={debateRow.id} {...debateLang} canRun={canDebate} />}
                {debate?.status === 'COMPLETED' && (
                  <DecisionGuidance projectId={projectId} checkpoint="DEBATE" subjectId={debate.id} canAsk={can(ctx, 'project.edit', projectId)} title="Decision on the debate outcome" />
                )}
                {debate ? <DebateDetail debate={debate} /> : <p className="border-t border-line px-4 py-3 text-sm text-ink-muted">No hypothesis test yet.</p>}
              </div>
            </div>
          </section>
        </Collapsible>
      )}
      {rt?.status === 'COMPLETED' && <div className="max-w-3xl"><DecisionGuidance projectId={projectId} checkpoint="ROUNDTABLE" canAsk={can(ctx, 'project.edit', projectId)} /></div>}
      {rt?.status === 'COMPLETED' && (
        <div className="flex max-w-3xl justify-end">
          <Link href={`/projects/${projectId}/results` as Route} className="rounded-full bg-action px-6 py-2.5 text-[13px] font-medium tracking-wide text-action-ink hover:opacity-90">
            Next: Results →
          </Link>
        </div>
      )}
    </div>
  );
}
