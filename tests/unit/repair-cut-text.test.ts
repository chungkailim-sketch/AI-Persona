import { describe, it, expect } from 'vitest';
import { endCut, repairJson } from '@/audit/repairCutText';

const LIFE_STAGE_CUT = 'Established family: married with two school-age children and a family dog, mortg';
const ONE_LINER_CUT =
  'A financially confident, tech-curious family man with a dog in the back seat who is happy to spend more on gadgets, dining out and leisure, and wants a premium car that makes the weekend drive feel mo';

describe('endCut', () => {
  it('ends the reported cards on a whole word, with an ellipsis', () => {
    expect(LIFE_STAGE_CUT.length).toBe(80);
    expect(endCut(LIFE_STAGE_CUT, 80)).toBe('Established family: married with two school-age children and a family dog…');
    expect(ONE_LINER_CUT.length).toBe(200);
    expect(endCut(ONE_LINER_CUT, 200)).toBe(
      'A financially confident, tech-curious family man with a dog in the back seat who is happy to spend more on gadgets, dining out and leisure, and wants a premium car that makes the weekend drive feel…',
    );
  });

  it('ends on a whole sentence when the cut is in the last one', () => {
    const s = 'Lives with a partner and two children in a rented flat near the station. Keeps a small bud';
    expect(endCut(s, s.length)).toBe('Lives with a partner and two children in a rented flat near the station.');
  });

  it('leaves alone anything that is not cut at the cap', () => {
    expect(endCut(LIFE_STAGE_CUT, 100)).toBe(LIFE_STAGE_CUT); // a different cap
    expect(endCut('Married with two school-age children and a family dog, mortgage and a hobby.', 80)).toBe('Married with two school-age children and a family dog, mortgage and a hobby.');
    expect(endCut('Quality', 40)).toBe('Quality');
    expect(endCut(`${LIFE_STAGE_CUT.slice(0, 79)}…`, 80)).toBe(`${LIFE_STAGE_CUT.slice(0, 79)}…`); // already repaired
  });
});

describe('repairJson', () => {
  const profile = () => ({
    market: 'Australia',
    identity: { lifeStage: LIFE_STAGE_CUT, oneLiner: ONE_LINER_CUT, occupation: 'Engineer', drivers: [{ factor: 'Quality' }, { factor: 'x'.repeat(10) + ' ' + 'y'.repeat(29) }] },
  });

  it('repairs only the named path, at its cap, and leaves the input alone', () => {
    const input = profile();
    const r = repairJson(input, 'identity.lifeStage', 80);
    expect(r.changed).toBe(1);
    expect((r.value as ReturnType<typeof profile>).identity.lifeStage.endsWith('dog…')).toBe(true);
    expect((r.value as ReturnType<typeof profile>).identity.oneLiner).toBe(ONE_LINER_CUT); // another path, untouched
    expect(input.identity.lifeStage).toBe(LIFE_STAGE_CUT); // the input is not changed
  });

  it('walks arrays, at the right depth', () => {
    const v = { mindset: [{ label: 'Brand loyalty', value: 'Low to medium, depending on whether the brand is local or foreig' }, { label: 'x', value: 'Low' }] };
    expect(v.mindset[0]!.value.length).toBe(64);
    const r = repairJson(v, 'mindset[].value', 64);
    expect(r.changed).toBe(1);
    expect((r.value as typeof v).mindset.map((m) => m.value)).toEqual(['Low to medium, depending on whether the brand is local or…', 'Low']);
    const cutChannel = `${'word '.repeat(15)}wordp`;
    expect(cutChannel.length).toBe(80);
    const channels = { comms: { byMarket: [{ market: 'AU', channels: ['Instagram', cutChannel] }] } };
    expect(repairJson(channels, 'comms.byMarket[].channels[]', 80).changed).toBe(1);
  });

  it('is safe on missing paths and unexpected shapes', () => {
    for (const v of [null, undefined, 'text', 5, [], {}, { identity: null }, { identity: { lifeStage: 5 } }, { mindset: 'x' }]) {
      expect(repairJson(v, 'identity.lifeStage', 80).changed).toBe(0);
      expect(repairJson(v, 'mindset[].value', 60).changed).toBe(0);
    }
  });

  it('does nothing the second time', () => {
    const once = repairJson(profile(), 'identity.lifeStage', 80).value;
    expect(repairJson(once, 'identity.lifeStage', 80).changed).toBe(0);
  });
});
