import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, resetDatabase } from './helpers';
import { spendSeries } from '../../src/server/usageSeries';

describe('spend over time, from the model-call records', () => {
  beforeEach(async () => { await resetDatabase(); });
  afterAll(async () => { await db.$disconnect(); });

  const call = (createdAt: Date, provider: string, modelId: string, stage: string, costUsd: number) =>
    db.modelCall.create({ data: { createdAt, provider, modelId, stage, costUsd, promptTemplate: 't', promptVersion: '1', outcome: 'ok' } });

  it('groups spend by GMT+8 calendar day, week and month, by provider, model or stage, without mock calls', async () => {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
    await call(now, 'anthropic', 'model-a', 'ROUNDTABLE_ANSWER', 0.4);
    await call(now, 'anthropic', 'model-b', 'DEBATE_OPENING', 0.1);
    await call(dayAgo, 'openai', 'model-c', 'ROUNDTABLE_ANSWER', 0.2);
    await call(now, 'mock', 'mock-model', 'ROUNDTABLE_ANSWER', 5);
    await call(new Date(now.getTime() - 400 * 24 * 3600 * 1000), 'anthropic', 'model-a', 'ROUNDTABLE_ANSWER', 9); // too old

    const days = await spendSeries('day', 'provider');
    expect(days.periods).toHaveLength(30);
    expect(days.total).toBeCloseTo(0.7);
    expect(days.series.map((s) => s.key)).toEqual(['anthropic', 'openai']);
    expect(days.totals.at(-1)! + days.totals.at(-2)!).toBeCloseTo(0.7);

    const models = await spendSeries('week', 'model');
    expect(models.periods).toHaveLength(12);
    expect(models.series.map((s) => s.key)).toEqual(['model-a', 'model-c', 'model-b']);

    const stages = await spendSeries('month', 'stage');
    expect(stages.periods).toHaveLength(12);
    expect(stages.series.find((s) => s.key === 'ROUNDTABLE_ANSWER')!.total).toBeCloseTo(0.6);
    expect(stages.periods.every((p) => /^\d{4}-\d{2}-01$/.test(p))).toBe(true);
  });
});
