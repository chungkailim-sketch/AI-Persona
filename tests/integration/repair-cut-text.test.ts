// @vitest-environment node
/**
 * The repair of text stored cut off mid-word, against the database: a dry run counts and writes
 * nothing; applying it ends each cut string on a whole word with an ellipsis, only at the places and
 * caps the scan found; text that merely looks similar is left alone; and it is safe to run twice.
 */
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@localhost:55432/rfpi_test?host=/tmp';
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-characters-long';
process.env.IP_HASH_PEPPER = 'test-pepper';

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, resetDatabase, seedUser } from './helpers';
import type { SessionUser } from '../../src/auth/session';
import { createProject } from '../../src/server/projects';
import { repairCutText } from '../../src/audit/repairCutText';

const asUser = (u: { id: string; email: string; systemRole: string }): SessionUser =>
  ({ userId: u.id, email: u.email, systemRole: u.systemRole, sessionId: `s-${u.id}` }) as unknown as SessionUser;

const LIFE_STAGE_CUT = 'Established family: married with two school-age children and a family dog, mortg';
const ONE_LINER_CUT =
  'A financially confident, tech-curious family man with a dog in the back seat who is happy to spend more on gadgets, dining out and leisure, and wants a premium car that makes the weekend drive feel mo';
const DRIVER_CUT = 'Lifestyle experiences and the comfort of'; // 40
const MINDSET_60 = 'Low to medium, depending on whether the brand is local or fo'; // 60
const CHANNEL_CUT = `${'word '.repeat(15)}wordp`; // 80

describe('repair of cut text', () => {
  it('has fixtures of exactly the capped lengths', () => {
    expect([LIFE_STAGE_CUT.length, ONE_LINER_CUT.length, DRIVER_CUT.length, MINDSET_60.length, CHANNEL_CUT.length]).toEqual([80, 200, 40, 60, 80]);
  });

  beforeEach(async () => { await resetDatabase(); });
  afterAll(async () => { await db.$disconnect(); });

  async function setup() {
    const u = await seedUser('owner@example.com');
    const { id: projectId } = await createProject(asUser(u), { name: 'Study' });
    const cohort = await db.cohort.create({ data: { projectId, name: 'Cast' } });
    const persona = await db.persona.create({ data: { cohortId: cohort.id, type: 'CONSUMER', name: 'Daniel' } });
    const version = await db.personaVersion.create({
      data: {
        personaId: persona.id, versionNo: 1, mode: 'RESPONDENT',
        profile: { market: 'Australia', identity: { lifeStage: LIFE_STAGE_CUT, oneLiner: ONE_LINER_CUT, occupation: 'Senior project director', drivers: [{ factor: 'Quality', statId: 'S1' }, { factor: DRIVER_CUT, statId: 'S2' }] } },
      },
    });
    const rt = await db.roundtable.create({
      data: { projectId, cohortId: cohort.id, question: 'q', seed: 1, createdById: u.id, summary: { consensus: 'ok', comms: { byMarket: [{ market: 'AU', channels: [CHANNEL_CUT, 'Instagram'] }] } } },
    });
    const answer = await db.roundtableAnswer.create({
      data: {
        roundtableId: rt.id, personaId: persona.id, market: 'Australia', tier: 1,
        // commsAdvice[] is the same length as a cut channel but is not a repaired place: it must be left alone.
        profile: { mindset: [{ label: 'Brand loyalty', value: MINDSET_60 }, { label: 'Price', value: 'Low' }], commsAdvice: [CHANNEL_CUT] },
      },
    });
    return { version, rt, answer };
  }

  it('a dry run counts what it would change and writes nothing', async () => {
    const { version, rt, answer } = await setup();
    const before = JSON.stringify([version.profile, rt.summary, answer.profile]);
    const run = await repairCutText();
    expect(run).toMatchObject({ apply: false, rowsAffected: 3, rowsChanged: 0, skipped: 0 });
    const n = (path: string) => run.results.find((r) => r.path === path)!.strings;
    expect([n('identity.lifeStage'), n('identity.oneLiner'), n('identity.occupation'), n('identity.drivers[].factor'), n('mindset[].value'), n('comms.byMarket[].channels[]')]).toEqual([1, 1, 0, 1, 1, 1]);
    const after = JSON.stringify([
      (await db.personaVersion.findUniqueOrThrow({ where: { id: version.id } })).profile,
      (await db.roundtable.findUniqueOrThrow({ where: { id: rt.id } })).summary,
      (await db.roundtableAnswer.findUniqueOrThrow({ where: { id: answer.id } })).profile,
    ]);
    expect(after).toBe(before);
    expect(await db.auditEvent.count({ where: { action: 'data.text_repaired' } })).toBe(0);
  });

  it('applying ends each cut string on a whole word, leaves everything else alone, and is audited', async () => {
    const { version, rt, answer } = await setup();
    const run = await repairCutText({ apply: true });
    expect(run).toMatchObject({ apply: true, rowsAffected: 3, rowsChanged: 3, skipped: 0 });

    const v = (await db.personaVersion.findUniqueOrThrow({ where: { id: version.id } })).profile as { market: string; identity: Record<string, unknown> };
    expect(v.identity.lifeStage).toBe('Established family: married with two school-age children and a family dog…');
    expect(String(v.identity.oneLiner)).toMatch(/weekend drive feel…$/);
    expect(v.identity.drivers).toEqual([{ factor: 'Quality', statId: 'S1' }, { factor: 'Lifestyle experiences and the comfort…', statId: 'S2' }]);
    expect(v.identity.occupation).toBe('Senior project director');
    expect(v.market).toBe('Australia');

    const a = (await db.roundtableAnswer.findUniqueOrThrow({ where: { id: answer.id } })).profile as { mindset: { label: string; value: string }[]; commsAdvice: string[] };
    expect(a.mindset).toEqual([{ label: 'Brand loyalty', value: 'Low to medium, depending on whether the brand is local or…' }, { label: 'Price', value: 'Low' }]);
    expect(a.commsAdvice).toEqual([CHANNEL_CUT]); // same length, different place: untouched

    const s = (await db.roundtable.findUniqueOrThrow({ where: { id: rt.id } })).summary as { consensus: string; comms: { byMarket: { channels: string[] }[] } };
    expect(s.consensus).toBe('ok');
    expect(s.comms.byMarket[0]!.channels).toEqual([`${'word '.repeat(15)}…`.replace(' …', '…'), 'Instagram']);

    const audit = await db.auditEvent.findMany({ where: { action: 'data.text_repaired' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.reason).toMatch(/3 rows, 5 strings/);
  });

  it('can be run again without changing anything', async () => {
    await setup();
    await repairCutText({ apply: true });
    const again = await repairCutText({ apply: true });
    expect(again).toMatchObject({ rowsAffected: 0, rowsChanged: 0 });
    expect(await db.auditEvent.count({ where: { action: 'data.text_repaired' } })).toBe(1);
  });
});
