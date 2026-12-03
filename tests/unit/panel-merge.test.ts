import { describe, it, expect } from 'vitest';
import { debatePanelSize, onPanel } from '../../src/roundtable/panel';
import { chooseFromRanking, fallbackOrder } from '../../src/debate/panel';
import { bandTally } from '../../src/debate/insights';
import { sameHypothesis } from '../../src/debate/engine';
import { proseOf } from '../../src/roundtable/contentLocale';
import { registerEnglish, toEnglish } from '../../src/ui/i18n/translate';
import { inputLanguage } from '../../src/lib/language';

describe('the panel', () => {
  it('is the approved personas that are switched on', () => {
    expect(onPanel({ approval: 'APPROVED', enabled: true })).toBe(true);
    expect(onPanel({ approval: 'APPROVED', enabled: false })).toBe(false);
    expect(onPanel({ approval: 'CANDIDATE', enabled: true })).toBe(false);
    expect(onPanel(null)).toBe(false);
  });

  it('sends half of it to the debate, rounded up, never fewer than two', () => {
    expect([2, 3, 4, 5, 9, 10, 27].map(debatePanelSize)).toEqual([2, 2, 2, 3, 5, 5, 14]);
  });
});

describe('choosing who argues', () => {
  const p = (id: string, focus = false, weight = 0) => ({ id, name: id, line: '', focus, weight });
  const people = [p('a'), p('b', true), p('c', false, 0.9), p('d')];

  it('takes the model ranking, and fills from focus then weight when it is thin', () => {
    const r = chooseFromRanking(people, [{ ref: 'P4', reason: 'r4' }, { ref: 'P1', reason: 'r1' }], 2);
    expect(r.used).toBe(true);
    expect(r.order.slice(0, 2).map((x) => x.id)).toEqual(['d', 'a']);
    const thin = chooseFromRanking(people, [{ ref: 'P9', reason: 'x' }], 2);
    expect(thin.used).toBe(false);
    expect(thin.order.map((x) => x.id)).toEqual(fallbackOrder(people).map((x) => x.id));
    expect(thin.order[0]!.id).toBe('b');
  });
});

describe('the band tally', () => {
  it('counts 0–100 scores as willing ≥ 60, depends 40–59, unlikely < 40, per market', () => {
    const t = bandTally(['EVs', 'Tea'], [
      { market: 'China', ok: true, scores: [{ category: 'EVs', score: 80 }, { category: 'Tea', score: 20 }] },
      { market: 'China', ok: true, scores: [{ category: 'EVs', score: 45 }] },
      { market: 'Mexico', ok: true, scores: [{ category: 'EVs', score: 60 }] },
      { market: 'Mexico', ok: false, scores: [{ category: 'EVs', score: 99 }] },
    ]);
    expect(t[0]).toMatchObject({ category: 'EVs', counts: { willing: 2, depends: 1, unlikely: 0 }, rated: 3 });
    expect(t[0]!.willingShare).toBeCloseTo(2 / 3);
    expect(t[0]!.byMarket).toEqual([{ market: 'China', willing: 1, answered: 2 }, { market: 'Mexico', willing: 1, answered: 1 }]);
    expect(t[1]).toMatchObject({ category: 'Tea', counts: { willing: 0, depends: 0, unlikely: 1 } });
  });
});

describe('continuing a roundtable', () => {
  it('matches the hypothesis whatever the case, spacing or end punctuation', () => {
    expect(sameHypothesis('Young buyers lead.', '  young   buyers lead ')).toBe(true);
    expect(sameHypothesis('Young buyers lead', 'Old buyers lead')).toBe(false);
    expect(sameHypothesis(null, null)).toBe(false);
  });
});

describe('both languages', () => {
  it('collects prose and leaves ids, stances and names alone', () => {
    const out = proseOf({ quote: 'Hello there', stance: 'support', evidenceIds: ['E1'], name: 'Sari', profile: { howToReach: ['Instagram ads'] } });
    expect(out).toEqual(['Hello there', 'Instagram ads']);
  });

  it('shows the stored English of Chinese content, keeping the spacing around it', () => {
    registerEnglish({ '我愿意尝试。': 'I would try it.' });
    expect(toEnglish(' 我愿意尝试。 ')).toBe(' I would try it. ');
    expect(toEnglish('别的')).toBeNull();
  });
});

describe('the language results are written in', () => {
  it('follows the language the question was typed in, falling back to the interface language', () => {
    expect(inputLanguage('Which categories would you try?', 'zh')).toBe('en');
    expect(inputLanguage('未来一年内，您愿意在哪些品类中尝试与 iPhone Duo 同级的中国品牌？', 'en')).toBe('zh');
    expect(inputLanguage('2026 → 2027', 'zh')).toBe('zh');
    expect(inputLanguage('', 'en')).toBe('en');
  });
});
