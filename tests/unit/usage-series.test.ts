import { describe, it, expect } from 'vitest';
import { buildSpendSeries, MAX_SERIES, parseDimension, parseGranularity } from '../../src/server/usageSeries';

describe('spend over time', () => {
  const periods = ['2026-12-01', '2026-12-02', '2026-12-03'];

  it('fills every period, ranks the series by spend and totals each period', () => {
    const s = buildSpendSeries(periods, [
      { period: '2026-12-01', key: 'anthropic', cost: 1, calls: 2 },
      { period: '2026-12-03', key: 'anthropic', cost: 2, calls: 3 },
      { period: '2026-12-03', key: 'openai', cost: 0.5, calls: 1 },
      { period: '2026-11-01', key: 'openai', cost: 9, calls: 1 }, // outside the window
    ], 'day', 'provider');
    expect(s.series.map((x) => x.key)).toEqual(['anthropic', 'openai']);
    expect(s.series[0]!.values).toEqual([1, 0, 2]);
    expect(s.totals).toEqual([1, 0, 2.5]);
    expect(s.total).toBe(3.5);
    expect(s.series[1]!.calls).toBe(1);
  });

  it('folds everything past the seventh series into Other', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ period: '2026-12-02', key: `S${i}`, cost: 10 - i, calls: 1 }));
    const s = buildSpendSeries(periods, rows, 'week', 'stage');
    expect(s.series).toHaveLength(MAX_SERIES + 1);
    expect(s.series.at(-1)).toMatchObject({ key: 'Other', total: 3 + 2 + 1, calls: 3 });
    expect(s.total).toBe(55);
    // Eight series keep their own colour: no fold needed.
    expect(buildSpendSeries(periods, rows.slice(0, 8), 'day', 'stage').series.map((x) => x.key)).not.toContain('Other');
  });

  it('reads the view and breakdown from the address, falling back to day and provider', () => {
    expect([parseGranularity('month'), parseGranularity('year'), parseGranularity(undefined)]).toEqual(['month', 'day', 'day']);
    expect([parseDimension('stage'), parseDimension('x')]).toEqual(['stage', 'provider']);
  });
});
