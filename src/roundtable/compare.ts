/**
 * Before/after comparison of the roundtable prompt (server only, runs once on the worker).
 *
 * Re-runs an existing completed roundtable — same question, categories, context, language, seed and
 * the same personas — under the current prompt (2.0.0: evidence items shown, citations recorded),
 * and compares the two in code: openness by market and category, band changes, quote length,
 * citations and cost, with five personas side by side. Started by setting ROUNDTABLE_COMPARE=latest
 * on the worker; the job is keyed on the earlier roundtable (and any tag after "latest:"), so it runs
 * once however often the worker restarts. The result is logged and kept as the job's output.
 */
import { prisma } from '@/lib/prisma';
import { enqueue } from '@/queue/queue';
import { executeRoundtable, roundtableView, ROUNDTABLE_PROMPT_VERSION, type ScoredCategory } from './engine';
import { band } from './marketIndex';

type Answer = { personaId: string; market: string; tier: number; ok: boolean; overall: number | null; quote: string | null; scores: unknown; evidenceIds: string[] };

export interface RoundtableComparison {
  beforeId: string;
  afterId: string;
  project: string;
  question: string;
  promptVersions: { before: string; after: string };
  answered: { before: number; after: number };
  evidenceItems: number;
  overall: { before: number; after: number; delta: number };
  meanAbsPersonaDelta: number;
  bandChanges: number;
  quoteWords: { before: number; after: number };
  citationsPerAnswer: { before: number; after: number };
  spendUsd: { before: number; after: number };
  cells: { market: string; category: string; before: number | null; after: number | null; delta: number | null }[];
  samples: { persona: string; market: string; before: { overall: number | null; quote: string | null }; after: { overall: number | null; quote: string | null; evidenceIds: string[] } }[];
}

const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 10) / 10 : 0);
const words = (s: string | null) => (s ?? '').trim().split(/\s+/).filter(Boolean).length || [...(s ?? '')].length / 2;

export function compareRoundtables(
  categories: string[],
  before: { answers: Answer[]; spendUsd: number },
  after: { answers: Answer[]; spendUsd: number },
  names: Map<string, string>,
): Omit<RoundtableComparison, 'beforeId' | 'afterId' | 'project' | 'question' | 'promptVersions' | 'evidenceItems'> {
  const ok = (a: Answer[]) => a.filter((x) => x.ok).map((x) => ({ ...x, scores: (x.scores ?? []) as ScoredCategory[] }));
  const b = ok(before.answers);
  const a = ok(after.answers);
  const vb = roundtableView(categories, b);
  const va = roundtableView(categories, a);
  const markets = [...new Set([...vb.markets, ...va.markets].map((m) => m.market))];
  const cells = markets.flatMap((market) =>
    categories.map((category) => {
      const x = vb.markets.find((m) => m.market === market)?.categories[category] ?? null;
      const y = va.markets.find((m) => m.market === market)?.categories[category] ?? null;
      return { market, category, before: x, after: y, delta: x !== null && y !== null ? Math.round((y - x) * 10) / 10 : null };
    }),
  );
  const pairs = b.flatMap((x) => {
    const y = a.find((z) => z.personaId === x.personaId);
    return y ? [[x, y] as const] : [];
  });
  return {
    answered: { before: b.length, after: a.length },
    overall: { before: mean(b.map((x) => x.overall ?? 0)), after: mean(a.map((x) => x.overall ?? 0)), delta: Math.round((mean(a.map((x) => x.overall ?? 0)) - mean(b.map((x) => x.overall ?? 0))) * 10) / 10 },
    meanAbsPersonaDelta: mean(pairs.map(([x, y]) => Math.abs((y.overall ?? 0) - (x.overall ?? 0)))),
    bandChanges: pairs.filter(([x, y]) => band(x.overall ?? 0) !== band(y.overall ?? 0)).length,
    quoteWords: { before: mean(b.map((x) => words(x.quote))), after: mean(a.map((x) => words(x.quote))) },
    citationsPerAnswer: { before: mean(b.map((x) => x.evidenceIds.length)), after: mean(a.map((x) => x.evidenceIds.length)) },
    spendUsd: { before: Math.round(before.spendUsd * 1000) / 1000, after: Math.round(after.spendUsd * 1000) / 1000 },
    cells,
    samples: pairs.slice(0, 5).map(([x, y]) => ({
      persona: names.get(x.personaId) ?? x.personaId,
      market: x.market,
      before: { overall: x.overall, quote: x.quote },
      after: { overall: y.overall, quote: y.quote, evidenceIds: y.evidenceIds },
    })),
  };
}

/** Queue the comparison for the latest project's latest completed roundtable (once). */
export async function startComparison(tag = 'latest'): Promise<{ beforeId: string } | null> {
  const project = await prisma.project.findFirst({ where: { roundtables: { some: { status: 'COMPLETED' } } }, orderBy: { createdAt: 'desc' }, select: { id: true } });
  if (!project) return null;
  const before = await prisma.roundtable.findFirst({
    where: { projectId: project.id, status: 'COMPLETED', OR: [{ promptVersion: null }, { promptVersion: { not: ROUNDTABLE_PROMPT_VERSION } }] },
    orderBy: { completedAt: 'desc' },
    select: { id: true },
  });
  if (!before) return null;
  await enqueue({ kind: 'roundtable_compare', input: { beforeId: before.id }, idempotencyKey: `roundtable_compare:${before.id}${tag === 'latest' ? '' : `:${tag}`}`, maxAttempts: 1 });
  return { beforeId: before.id };
}

export async function executeComparison(input: { beforeId?: string }): Promise<RoundtableComparison> {
  if (!input.beforeId) throw new Error('Job input does not name a roundtable.');
  const before = await prisma.roundtable.findUniqueOrThrow({ where: { id: input.beforeId }, include: { answers: true, project: { select: { name: true } } } });
  const panel = before.answers.map((a) => a.personaId);
  const created = await prisma.roundtable.create({
    data: {
      projectId: before.projectId,
      cohortId: before.cohortId,
      question: before.question,
      categories: before.categories,
      context: before.context,
      hypothesis: before.hypothesis,
      language: before.language,
      seed: before.seed,
      total: panel.length,
      selection: { mode: 'all', panel } as object,
      createdById: before.createdById,
    },
  });
  await executeRoundtable(created.id);
  const after = await prisma.roundtable.findUniqueOrThrow({ where: { id: created.id }, include: { answers: true } });
  const personas = await prisma.persona.findMany({ where: { id: { in: panel } }, select: { id: true, name: true } });
  const evidence = (after.evidence ?? null) as { items?: unknown[] } | null;
  return {
    beforeId: before.id,
    afterId: after.id,
    project: before.project.name,
    question: before.question,
    promptVersions: { before: before.promptVersion ?? '1.0.0', after: after.promptVersion ?? ROUNDTABLE_PROMPT_VERSION },
    evidenceItems: evidence?.items?.length ?? 0,
    ...compareRoundtables(before.categories, before, after, new Map(personas.map((p) => [p.id, p.name]))),
  };
}
