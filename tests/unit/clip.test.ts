import { describe, it, expect, vi } from 'vitest';
import { clip, looksCut, KNOWN_CUT_LENGTHS } from '@/lib/text';
import { text } from '@/debate/insightSchemas';
import { CastIdentity, RoundtableAnswerShape } from '@/roundtable/schemas';

// What the model wrote for the three cards in the bug report, in full.
const LIFE_STAGE = 'Established family: married with two school-age children and a family dog, mortgage on a suburban home';
const ONE_LINER =
  'A financially confident, tech-curious family man with a dog in the back seat who is happy to spend more on gadgets, dining out and leisure, and wants a premium car that makes the weekend drive feel more relaxed and rewarding.';
const OCCUPATION_LINE = 'Established professional with a partner and a dog, comfortable financially and open to trying new brands';

describe('clip', () => {
  it('leaves text that fits alone', () => {
    expect(clip('  short text  ', 50)).toBe('short text');
  });

  it('never ends in the middle of a word, and says it was shortened', () => {
    const out = clip(ONE_LINER, 200);
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.endsWith('…')).toBe(true);
    // Everything before the ellipsis is whole words of the original.
    const kept = out.slice(0, -1);
    expect(ONE_LINER.startsWith(kept)).toBe(true);
    expect(/\s/.test(ONE_LINER[kept.length]!)).toBe(true);
    expect(out).not.toMatch(/feel mo…?$/);
  });

  it('is what the three reported cards would have shown under a blind slice', () => {
    // The old behaviour: a cut at exactly the cap, mid-word.
    expect(LIFE_STAGE.slice(0, 80)).toBe('Established family: married with two school-age children and a family dog, mortg');
    expect(OCCUPATION_LINE.slice(0, 80)).toBe('Established professional with a partner and a dog, comfortable financially and o');
    expect(ONE_LINER.slice(0, 200).endsWith('feel mo')).toBe(true);
    // The new one ends on a word.
    expect(clip(LIFE_STAGE, 80)).toBe('Established family: married with two school-age children and a family dog…');
    expect(clip(OCCUPATION_LINE, 80)).toBe('Established professional with a partner and a dog, comfortable financially and…');
  });

  it('prefers to stop on a whole sentence when that keeps most of the text', () => {
    const t = 'First sentence is complete. Second sentence is also complete. Third one runs on and on past the limit.';
    expect(clip(t, 70)).toBe('First sentence is complete. Second sentence is also complete.');
  });

  it('does not treat a decimal point as the end of a sentence', () => {
    expect(clip('Growth of 3.5 percent a year across every market that we looked at in the study', 22)).toBe('Growth of 3.5 percent…');
  });

  it('cuts a single token (an id or a URL) hard, with no ellipsis to corrupt it', () => {
    const url = `https://example.com/${'a'.repeat(100)}`;
    expect(clip(url, 40)).toBe(url.slice(0, 40));
    expect(clip('E12345678901234567890', 6)).toBe('E12345');
  });

  it('shortens Chinese at a clause break, or at a character with an ellipsis', () => {
    const zh = '这是一位注重品质的家庭型消费者，愿意为科技产品和休闲体验支付溢价，并且希望汽车能让周末出行更加轻松愉快而且值得';
    const out = clip(zh, 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out.endsWith('…')).toBe(true);
    expect(out).toBe('这是一位注重品质的家庭型消费者，愿意为科技产品和休闲体验支付溢价…');
    expect(clip('这'.repeat(100), 10)).toBe(`${'这'.repeat(9)}…`);
  });

  it('does not leave half an emoji', () => {
    const out = clip(`${'x '.repeat(10)}${'😀'.repeat(10)}`, 23);
    expect(out).not.toMatch(/[\ud800-\udbff]…?$/);
  });

  it('never exceeds the limit', () => {
    for (const max of [4, 5, 20, 80, 200]) expect(clip(ONE_LINER, max).length).toBeLessThanOrEqual(max);
  });
});

describe('capped schema fields', () => {
  it('shorten on a word and log the overrun, instead of cutting through a word', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const out = text(60).parse(LIFE_STAGE);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith('…')).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${LIFE_STAGE.length} > 60`));
    warn.mockRestore();
  });

  it('registers every cap in use so stored text cut at one can be found', () => {
    expect(KNOWN_CUT_LENGTHS.has(60)).toBe(true);
    expect(KNOWN_CUT_LENGTHS.has(300)).toBe(true);
  });

  it('keep the reported persona texts whole now that the caps have room', () => {
    const id = CastIdentity.parse({
      name: 'Daniel Hartley', age: 41, gender: 'male', occupation: 'Senior project director at an engineering consultancy', city: 'Sydney',
      lifeStage: LIFE_STAGE, decisionLogic: ['Quality', 'Technology', 'Lifestyle experience'], drivers: [], keyStatIds: [], oneLiner: ONE_LINER,
    });
    expect(id.lifeStage).toBe(LIFE_STAGE);
    expect(id.oneLiner).toBe(ONE_LINER);
    expect(CastIdentity.parse({ name: 'R', lifeStage: OCCUPATION_LINE }).lifeStage).toBe(OCCUPATION_LINE);
  });

  it('keep short mindset values whole', () => {
    const a = RoundtableAnswerShape.parse({ quote: 'q', scores: [{ category: 'Cars', score: 70, reason: 'r' }], profile: { mindset: [{ label: 'Brand loyalty', value: 'Low to medium, depending on whether the brand is local or foreign' }] } });
    expect(a.profile.mindset[0]!.value).toBe('Low to medium, depending on whether the brand is local or foreign');
  });
});

describe('looksCut', () => {
  const limits = new Set([80, 200]);
  it('flags text at a cap with no ending, as the old slice left it', () => {
    expect(looksCut('Established family: married with two school-age children and a family dog, mortg', limits)).toBe(true);
    expect(looksCut(ONE_LINER.slice(0, 200), limits)).toBe(true);
  });
  it('leaves finished text, shortened text, ids and other lengths alone', () => {
    expect(looksCut(`${'word '.repeat(15)}done.`, limits)).toBe(false); // 80 chars, ends with a full stop
    expect(looksCut(clip(ONE_LINER, 200), limits)).toBe(false); // ends with …
    expect(looksCut('x'.repeat(200), limits)).toBe(false); // a single token
    expect(looksCut('Not at a cap but has no ending either', limits)).toBe(false);
  });
});
