/**
 * Everything the slide report shows, read and computed in one place (server only). Figures are
 * computed here from stored answers and market inputs; the model's words come from the summary.
 */
import { prisma } from '@/lib/prisma';
import { marketInputs } from './service';
import { roundtableView, type AnswerLike, type CastProfile, type ScoredCategory } from './engine';
import { band, entryIndex, potentialIndex } from './marketIndex';
import type { RoundtableSummary } from './schemas';

export interface ReportPersona {
  id: string;
  name: string;
  profile: CastProfile;
  answer: (AnswerLike & { conditions: string[]; barriers: string[]; profile: ReportAnswerProfile | null }) | null;
}

/** One finished roundtable in the project's log, for its own slide. */
export interface ReportRoundtableEntry {
  id: string;
  question: string;
  categories: string[];
  completedAt: Date | null;
  answered: number;
  total: number;
  /** Mean openness of the usable answers, 0–100. */
  average: number | null;
  bands: { willing: number; depends: number; unlikely: number };
  consensus: string | null;
  takeaways: string[];
  suggested: string[];
  isMock: boolean;
}

/** One finished hypothesis test (agent-swarm debate), for its own slide. */
export interface ReportHypothesisEntry {
  id: string;
  hypothesis: string;
  /** Which roundtable (1-based, in date order) it tested; null when it was run on its own. */
  roundtableNo: number | null;
  completedAt: Date | null;
  rounds: number;
  verdict: 'supported' | 'not_supported' | 'mixed' | null;
  conclusion: string | null;
  argumentsFor: string[];
  argumentsAgainst: string[];
  recommendations: string[];
  isMock: boolean;
}

/** Every completed roundtable and hypothesis test in the project, oldest first. */
export async function roundtableLog(projectId: string): Promise<{ roundtables: ReportRoundtableEntry[]; hypotheses: ReportHypothesisEntry[] }> {
  const [rts, debates] = await Promise.all([
    prisma.roundtable.findMany({
      where: { projectId, status: 'COMPLETED' },
      orderBy: [{ completedAt: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, question: true, categories: true, completedAt: true, total: true, summary: true, isMock: true, answers: { select: { ok: true, overall: true } } },
    }),
    prisma.debate.findMany({
      where: { projectId, status: 'COMPLETED' },
      orderBy: [{ completedAt: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, topic: true, hypothesis: true, roundtableId: true, completedAt: true, rounds: true, conclusion: true, isMock: true },
    }),
  ]);
  const roundtables = rts.map((r) => {
    const ok = r.answers.filter((a) => a.ok);
    const bands = { willing: 0, depends: 0, unlikely: 0 };
    for (const a of ok) bands[band(a.overall ?? 0)] += 1;
    const summary = (r.summary ?? null) as (RoundtableSummary & { hypotheses?: string[] }) | null;
    return {
      id: r.id,
      question: r.question,
      categories: r.categories,
      completedAt: r.completedAt,
      answered: r.answers.length,
      total: r.total,
      average: ok.length ? Math.round(ok.reduce((t, a) => t + (a.overall ?? 0), 0) / ok.length) : null,
      bands,
      consensus: summary?.consensus ?? null,
      takeaways: (summary?.takeaways ?? []).slice(0, 5),
      suggested: (summary?.hypotheses ?? []).slice(0, 3),
      isMock: r.isMock,
    };
  });
  const number = new Map(roundtables.map((r, i) => [r.id, i + 1]));
  const hypotheses = debates.map((d): ReportHypothesisEntry => {
    const v = ((d.conclusion ?? null) as { verdict?: { answer?: string; conclusion?: string; argumentsFor?: string[]; argumentsAgainst?: string[]; recommendations?: string[] } | null } | null)?.verdict ?? null;
    const answer: ReportHypothesisEntry['verdict'] = v?.answer === 'supported' || v?.answer === 'not_supported' || v?.answer === 'mixed' ? v.answer : null;
    return {
      id: d.id,
      hypothesis: d.hypothesis?.trim() || d.topic,
      roundtableNo: d.roundtableId ? number.get(d.roundtableId) ?? null : null,
      completedAt: d.completedAt,
      rounds: d.rounds,
      verdict: answer,
      conclusion: v?.conclusion ?? null,
      argumentsFor: (v?.argumentsFor ?? []).slice(0, 3),
      argumentsAgainst: (v?.argumentsAgainst ?? []).slice(0, 3),
      recommendations: (v?.recommendations ?? []).slice(0, 3),
      isMock: d.isMock,
    };
  });
  return { roundtables, hypotheses };
}

export interface ReportAnswerProfile {
  mindset: { label: string; value: string }[];
  howToReach: string[];
  holdsBack: string[];
  commsAdvice: string[];
}

export async function loadReport(projectId: string) {
  const [project, brief, rt] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId }, select: { name: true, description: true } }),
    prisma.brief.findFirst({ where: { projectId }, orderBy: { versionNo: 'desc' }, select: { businessContext: true, targetAudience: true } }),
    prisma.roundtable.findFirst({ where: { projectId, status: 'COMPLETED' }, orderBy: { completedAt: 'desc' }, include: { answers: true } }),
  ]);
  if (!project || !rt) return null;

  // The roundtable's panel (the ticked, approved personas); an older roundtable shows the whole cast.
  const panelIds = (rt.selection as { panel?: string[] } | null)?.panel;
  const personas = await prisma.persona.findMany({
    where: { cohortId: rt.cohortId, ...(panelIds ? { id: { in: panelIds } } : {}) },
    orderBy: { createdAt: 'asc' },
    include: { versions: { orderBy: { versionNo: 'desc' }, take: 1, select: { profile: true } } },
  });
  const answers = rt.answers.filter((a) => a.ok).map((a) => ({
    personaId: a.personaId,
    market: a.market,
    tier: a.tier,
    overall: a.overall,
    quote: a.quote,
    scores: (a.scores ?? []) as unknown as ScoredCategory[],
    conditions: a.conditions,
    barriers: a.barriers,
    profile: (a.profile ?? null) as unknown as ReportAnswerProfile | null,
  }));
  const cast: ReportPersona[] = personas
    .map((p) => ({ id: p.id, name: p.name, profile: p.versions[0]?.profile as unknown as CastProfile, answer: answers.find((a) => a.personaId === p.id) ?? null }))
    .filter((p) => p.profile);
  const view = roundtableView(rt.categories, answers);
  const [inputs, log] = await Promise.all([marketInputs(projectId), roundtableLog(projectId)]);
  const castMarkets = [...new Set(cast.map((p) => p.profile.market))];
  const markets = [...castMarkets, ...inputs.map((i) => i.market).filter((m) => !castMarkets.some((c) => c.toLowerCase() === m.toLowerCase()))];
  return {
    projectName: project.name,
    context: brief?.businessContext ?? null,
    audience: brief?.targetAudience ?? null,
    roundtable: { id: rt.id, question: rt.question, categories: rt.categories, language: rt.language, isMock: rt.isMock, completedAt: rt.completedAt, spendUsd: rt.spendUsd, failureReason: rt.failureReason },
    summary: (rt.summary ?? null) as RoundtableSummary | null,
    cast,
    castMarkets,
    view,
    inputs,
    potential: potentialIndex(markets, inputs, view.markets),
    entry: entryIndex(markets, rt.categories, inputs, view.markets),
    log,
  };
}

export type Report = NonNullable<Awaited<ReturnType<typeof loadReport>>>;
