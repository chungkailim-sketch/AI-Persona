/**
 * Estimated model spend over time, for the Usage page (server only).
 *
 * Grouped by calendar day, week (Monday start) or month in the application's time zone (GMT+8),
 * and broken down by provider, model or stage. Mock calls cost nothing and are left out. Periods
 * with no spend are kept as zero, so the time axis has no gaps. The largest seven series keep their
 * own colour; the rest are folded into "Other".
 */
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { APP_TIME_ZONE } from '@/lib/time';

export const GRANULARITIES = ['day', 'week', 'month'] as const;
export type Granularity = (typeof GRANULARITIES)[number];
export const DIMENSIONS = ['provider', 'model', 'stage', 'project'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** How far back each view looks: 30 days, 12 weeks, 12 months (including the current one). */
export const SPAN: Record<Granularity, number> = { day: 30, week: 12, month: 12 };
// A call belongs to a project through whatever it was made for: a run, debate, cast, roundtable or plan.
const COLUMN: Record<Dimension, Prisma.Sql> = {
  provider: Prisma.raw('mc."provider"'),
  model: Prisma.raw('mc."modelId"'),
  stage: Prisma.raw('mc."stage"'),
  project: Prisma.raw(`COALESCE(r."projectId", d."projectId", c."projectId", rt."projectId", a."projectId", '')`),
};
/** The key for calls that belong to no project (none today, but never silently dropped). */
export const NO_PROJECT = 'No project';
export const MAX_SERIES = 7;

export interface SpendSeries {
  granularity: Granularity;
  dimension: Dimension;
  /** Period starts, YYYY-MM-DD in GMT+8, oldest first. */
  periods: string[];
  series: { key: string; values: number[]; total: number; calls: number }[];
  totals: number[];
  total: number;
}

export const parseGranularity = (v: unknown): Granularity => (GRANULARITIES as readonly string[]).includes(String(v)) ? (v as Granularity) : 'day';
export const parseDimension = (v: unknown): Dimension => (DIMENSIONS as readonly string[]).includes(String(v)) ? (v as Dimension) : 'provider';

/** Shape grouped rows into series over every period, the largest first, the tail folded into Other. */
export function buildSpendSeries(
  periods: string[],
  rows: { period: string; key: string; cost: number; calls: number }[],
  granularity: Granularity,
  dimension: Dimension,
): SpendSeries {
  const index = new Map(periods.map((p, i) => [p, i]));
  const by = new Map<string, { values: number[]; total: number; calls: number }>();
  for (const r of rows) {
    const i = index.get(r.period);
    if (i === undefined) continue;
    const s = by.get(r.key) ?? { values: periods.map(() => 0), total: 0, calls: 0 };
    s.values[i]! += r.cost;
    s.total += r.cost;
    s.calls += r.calls;
    by.set(r.key, s);
  }
  const ranked = [...by.entries()].map(([key, s]) => ({ key, ...s })).sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
  let series = ranked;
  if (ranked.length > MAX_SERIES + 1) {
    const rest = ranked.slice(MAX_SERIES);
    series = [
      ...ranked.slice(0, MAX_SERIES),
      {
        key: 'Other',
        values: periods.map((_, i) => rest.reduce((t, s) => t + s.values[i]!, 0)),
        total: rest.reduce((t, s) => t + s.total, 0),
        calls: rest.reduce((t, s) => t + s.calls, 0),
      },
    ];
  }
  const totals = periods.map((_, i) => series.reduce((t, s) => t + s.values[i]!, 0));
  return { granularity, dimension, periods, series, totals, total: totals.reduce((t, x) => t + x, 0) };
}

export async function spendSeries(granularity: Granularity, dimension: Dimension): Promise<SpendSeries> {
  const g = Prisma.raw(`'${granularity}'`);
  const step = Prisma.raw(`'1 ${granularity}'`);
  const back = Prisma.raw(`'${SPAN[granularity] - 1} ${granularity}'`);
  const tz = Prisma.raw(`'${APP_TIME_ZONE}'`);
  const local = Prisma.sql`(mc."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${tz})`;
  const start = Prisma.sql`(date_trunc(${g}, now() AT TIME ZONE ${tz}) - interval ${back})`;
  const [periodRows, rows] = await Promise.all([
    prisma.$queryRaw<{ period: string }[]>`
      SELECT to_char(p, 'YYYY-MM-DD') AS period
      FROM generate_series(${start}, date_trunc(${g}, now() AT TIME ZONE ${tz}), interval ${step}) AS p`,
    prisma.$queryRaw<{ period: string; key: string; cost: number; calls: bigint }[]>`
      SELECT to_char(date_trunc(${g}, ${local}), 'YYYY-MM-DD') AS period, ${COLUMN[dimension]} AS key,
             SUM("costUsd")::float8 AS cost, COUNT(*) AS calls
      FROM "ModelCall" mc
      LEFT JOIN "Run" r ON r.id = mc."runId"
      LEFT JOIN "Debate" d ON d.id = mc."debateId"
      LEFT JOIN "Cohort" c ON c.id = mc."cohortId"
      LEFT JOIN "Roundtable" rt ON rt.id = mc."roundtableId"
      LEFT JOIN "Advice" a ON a.id = mc."adviceId"
      WHERE mc."provider" <> 'mock' AND ${local} >= ${start}
      GROUP BY 1, 2`,
  ]);
  // Projects are grouped by id and shown by name; two projects with one name are told apart.
  let label = (k: string) => k;
  if (dimension === 'project') {
    const ids = [...new Set(rows.map((r) => r.key).filter(Boolean))];
    const projects = await prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const count = new Map<string, number>();
    for (const p of projects) count.set(p.name, (count.get(p.name) ?? 0) + 1);
    const names = new Map(projects.map((p) => [p.id, (count.get(p.name) ?? 0) > 1 ? `${p.name} (${p.id.slice(-4)})` : p.name]));
    label = (k: string) => (k ? names.get(k) ?? `Deleted project (${k.slice(-4)})` : NO_PROJECT);
  }
  return buildSpendSeries(
    periodRows.map((r) => r.period),
    rows.map((r) => ({ period: r.period, key: label(r.key), cost: Number(r.cost) || 0, calls: Number(r.calls) })),
    granularity,
    dimension,
  );
}
