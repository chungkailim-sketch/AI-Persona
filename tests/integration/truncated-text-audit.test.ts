// @vitest-environment node
/**
 * The scan for text cut off mid-word: it must find what a blind slice left behind, and only that.
 * Natural text that happens to be a cap long, finished sentences and shortened text must not be flagged.
 */
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@localhost:55432/rfpi_test?host=/tmp';
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-characters-long';
process.env.IP_HASH_PEPPER = 'test-pepper';

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, resetDatabase, seedUser } from './helpers';
import type { SessionUser } from '../../src/auth/session';
import { createProject } from '../../src/server/projects';
import { scanForCutText, cutStringsIn } from '../../src/audit/truncatedText';
import { clip } from '../../src/lib/text';

const asUser = (u: { id: string; email: string; systemRole: string }): SessionUser =>
  ({ userId: u.id, email: u.email, systemRole: u.systemRole, sessionId: `s-${u.id}` }) as unknown as SessionUser;

const SENTENCES = [
  'Established family: married with two school-age children and a family dog, mortgage on a suburban home in the city',
  'Established professional with a partner and a dog, comfortable financially and open to trying new brands soon',
  'Young urban renter, single, sharing a flat with friends, price-led but curious about premium technology brands',
  'Retired couple living on a pension, careful with money, loyal to local brands and sceptical of foreign newcomers',
];

describe('scan for cut text', () => {
  beforeEach(async () => { await resetDatabase(); });
  afterAll(async () => { await db.$disconnect(); });

  async function projectWith(descriptions: string[]) {
    const u = await seedUser('owner@example.com');
    for (const [i, d] of descriptions.entries()) {
      const { id } = await createProject(asUser(u), { name: `Project ${i}` });
      await db.project.update({ where: { id }, data: { description: d } });
    }
  }

  it('finds a pile-up of text cut at one cap, and says it is likely', async () => {
    await projectWith(SENTENCES.slice(0, 3).map((s) => s.slice(0, 80)));
    const { findings } = await scanForCutText({ showTail: true });
    const f = findings.find((x) => x.table === 'Project' && x.column === 'description');
    expect(f).toMatchObject({ length: 80, count: 3, distinct: 3, confidence: 'likely' });
    expect(f!.sampleId).toBeTruthy();
    expect(f!.tail!.length).toBeLessThanOrEqual(30);
  });

  it('reports one long string with no ending as possible, and gives no text unless asked', async () => {
    await projectWith([`${SENTENCES[0]!} ${SENTENCES[1]!} ${SENTENCES[2]!}`.slice(0, 200)]);
    const { findings } = await scanForCutText();
    const f = findings.find((x) => x.table === 'Project' && x.column === 'description');
    expect(f).toMatchObject({ length: 200, count: 1, confidence: 'possible' });
    expect(f).not.toHaveProperty('tail');
  });

  it('does not flag finished text, shortened text, or short labels that are a cap long by chance', async () => {
    await projectWith([
      ...SENTENCES.map((s) => clip(s, 80)), // shortened on a word, with an ellipsis
      'A finished sentence of about eighty characters, ending properly, so nothing was lost.', // 80+ with a full stop
      'Go-to-market tactics', // 20 characters
      'Malaysia · Price-led Newcomers', // 30 characters
    ]);
    const { findings } = await scanForCutText();
    expect(findings.filter((x) => x.table === 'Project')).toEqual([]);
  });

  it('does not count the same cut text copied across rows as a pile-up of different texts', async () => {
    await projectWith(Array(5).fill(SENTENCES[0]!.slice(0, 80)));
    const { findings } = await scanForCutText();
    // Five copies of one cut text are one text: still cut, so possible, but not a pattern, so not likely.
    expect(findings.filter((x) => x.table === 'Project')).toMatchObject([{ length: 80, count: 5, distinct: 1, confidence: 'possible' }]);
  });

  it('walks JSON and names the position of a cut string', () => {
    const cut = SENTENCES[0]!.slice(0, 80);
    const found = cutStringsIn({ identity: { lifeStage: cut, ok: 'Fine.' }, answers: [{ quote: 'x' }, { reasons: [cut] }] }, new Set([80]));
    expect(found.map((f) => f.path)).toEqual(['identity.lifeStage', 'answers[].reasons[]']);
  });
});
