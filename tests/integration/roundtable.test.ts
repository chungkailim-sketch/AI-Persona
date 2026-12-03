// @vitest-environment node
/**
 * The simplified journey end to end, against the database, with the mock provider: brief → cast of
 * markets × three income tiers → approval → roundtable → computed view and market indices.
 */
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@localhost:55432/rfpi_test?host=/tmp';
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-characters-long';
process.env.IP_HASH_PEPPER = 'test-pepper';
process.env.MODEL_PROVIDER = 'mock';

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { db, resetDatabase, seedUser } from './helpers';
import type { SessionUser } from '../../src/auth/session';
import { setStorageAdapter, type StorageAdapter, type StoredObject } from '../../src/storage/adapter';
import { runIngest } from '../../src/ingest/pipeline';
import { createProject } from '../../src/server/projects';
import { setModelProvider } from '../../src/model/client';
import { MockProvider } from '../../src/model/mock';
import {
  approveCast,
  availableMarkets,
  JourneyRefused,
  latestCast,
  marketInputs,
  requestCast,
  requestRoundtable,
  saveCastSelection,
  requestTranslation,
  rerunRoundtable,
  deleteRoundtable,
  saveMarketInputs,
  saveStudyBrief,
  DEFAULT_CATEGORIES,
  DEFAULT_QUESTION,
} from '../../src/roundtable/service';
import { executeCast, executeRoundtable, roundtableView, type CastProfile, type ScoredCategory } from '../../src/roundtable/engine';
import { entryIndex, potentialIndex } from '../../src/roundtable/marketIndex';
import { requestDebate, requestInsight } from '../../src/debate/service';
import { executeDebate } from '../../src/debate/engine';
import { executeInsight } from '../../src/debate/insights';
import { executeContentTranslation, translationsFor } from '../../src/roundtable/contentLocale';
import { executeComparison, startComparison } from '../../src/roundtable/compare';
import { roundtableMarkdown } from '../../src/roundtable/markdown';

class MemoryStore implements StorageAdapter {
  readonly name = 'memory';
  private readonly files = new Map<string, Buffer>();
  async put(prefix: string, bytes: Buffer): Promise<StoredObject> {
    const key = `${prefix}/${randomUUID()}`;
    this.files.set(key, bytes);
    return { key, byteSize: bytes.byteLength, checksum: createHash('sha256').update(bytes).digest('hex') };
  }
  async get(key: string): Promise<Buffer> {
    const b = this.files.get(key);
    if (!b) throw new Error('missing');
    return b;
  }
  async remove(key: string): Promise<void> { this.files.delete(key); }
}
const store = new MemoryStore();
setStorageAdapter(store);
setModelProvider(new MockProvider());

const asSession = (u: { id: string; email: string; systemRole: string }): SessionUser => ({
  userId: u.id, email: u.email, displayName: null, systemRole: u.systemRole as SessionUser['systemRole'], sessionId: 'test',
});

const BANDS: Record<string, string[]> = {
  Indonesia: ['Less than IDR 3 million', 'IDR 3-5 million', 'IDR 5-10 million', 'IDR 10-20 million', 'IDR 20 million or more'],
  Thailand: ['Less than THB 15,000', 'THB 15,000-30,000', 'THB 30,000-50,000', 'THB 50,000 or more'],
};

function csv(): string {
  const lines = ['market,wave,wave_year,wave_month,question_id,statement,response,segment_group,segment,sample_base,share'];
  for (const [market, bands] of Object.entries(BANDS)) {
    for (const [q, statement, all] of [['Q1', 'I prefer premium brands', 40], ['Q2', 'I look for the lowest price', 55], ['Q3', 'I try new brands often', 35]] as const) {
      const rows: [string, string, number, number][] = [['All', 'All', 1000, all]];
      bands.forEach((b, i) => {
        const tilt = (i - (bands.length - 1) / 2) * 8;
        rows.push(['Monthly household income', b, 200, Math.max(1, Math.min(99, all + (q === 'Q2' ? -tilt : tilt)))]);
      });
      for (const [group, seg, base, share] of rows) {
        for (const [response, v] of [['Agree', share], ['Disagree', 100 - share]] as const) {
          lines.push([market, 'March 2026', 2026, 'March', q, `"${statement}"`, response, group, `"${seg}"`, base, v].join(','));
        }
      }
    }
  }
  return lines.join('\n');
}

async function readyProject() {
  const owner = asSession(await seedUser(`rt-${randomUUID().slice(0, 8)}@example.com`));
  const { id: projectId } = await createProject(owner, { name: 'Roundtable test' });
  const project = await db.project.findUniqueOrThrow({ where: { id: projectId } });
  const dataset = await db.dataset.create({ data: { workspaceId: project.workspaceId, name: 'Mintel — SEA', createdById: owner.userId } });
  await db.projectDataset.create({ data: { projectId, datasetId: dataset.id } });
  const version = await db.datasetVersion.create({ data: { datasetId: dataset.id, versionNo: 1, createdById: owner.userId } });
  const obj = await store.put('test', Buffer.from(csv(), 'utf8'));
  await db.sourceFile.create({ data: { datasetVersionId: version.id, originalName: 'sea.csv', storageKey: obj.key, mimeType: 'text/csv', byteSize: obj.byteSize } });
  await runIngest(version.id);
  await db.integrityFinding.updateMany({ where: { datasetVersionId: version.id }, data: { acknowledgedAt: new Date(), acknowledgedBy: owner.userId } });
  await db.datasetField.updateMany({ where: { datasetVersionId: version.id }, data: { excluded: false, inclusionJustification: 'Aggregate survey shares; reviewed.' } });
  await db.governanceRecord.create({
    data: {
      datasetVersionId: version.id, dataOwner: 'Research', sourceName: 'Mintel', methodology: 'Online panel, published shares.',
      lawfulBasis: 'LEGITIMATE_INTEREST', classification: 'CLIENT_CONFIDENTIAL', permittedUses: ['internal_analysis'], retentionDays: 90,
      sensitiveConfirmed: true, confirmedById: owner.userId, confirmedAt: new Date(), allowModelProcessing: true,
    },
  });
  return { owner, projectId };
}

describe('simplified journey: cast and roundtable', () => {
  beforeEach(async () => { await resetDatabase(); });
  afterAll(async () => { await db.$disconnect(); });

  it('builds markets × three income tiers, runs the roundtable and computes the report', async () => {
    const { owner, projectId } = await readyProject();
    expect(await availableMarkets(projectId)).toEqual(['Indonesia', 'Thailand']);

    await expect(requestCast(owner, projectId, 'en')).rejects.toBeInstanceOf(JourneyRefused);
    await saveStudyBrief(owner, projectId, { context: 'A Chinese beauty brand', markets: ['Indonesia', 'Thailand'], question: DEFAULT_QUESTION.en, categories: DEFAULT_CATEGORIES.en });

    const { cohortId } = await requestCast(owner, projectId, 'en');
    expect(await db.job.count({ where: { kind: 'cast' } })).toBe(1);
    const job = await db.job.findFirstOrThrow({ where: { kind: 'cast' } });
    const outcome = await executeCast(job.input as never);
    expect(outcome.status).toBe('COMPLETED');

    const cast = await latestCast(projectId);
    expect(cast!.personas).toHaveLength(6);
    const profiles = cast!.personas.map((p) => p.versions[0]!.profile as unknown as CastProfile);
    expect(profiles.map((p) => `${p.market}:${p.tier}`)).toEqual(['Indonesia:1', 'Indonesia:2', 'Indonesia:3', 'Thailand:1', 'Thailand:2', 'Thailand:3']);
    expect(profiles[0]!.bands).toContain('IDR 20 million or more');
    expect(profiles[0]!.identity?.name).toMatch(/MOCK/);
    expect(profiles[0]!.identity!.keyStatIds.length).toBeGreaterThan(0);
    // Every persona is given a headshot from the pre-loaded catalog, and no face repeats within the cast.
    const keys = profiles.map((p) => p.headshot);
    expect(keys.every((k) => /^hs-\d{2}$/.test(k ?? ''))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    expect(await db.headshot.count()).toBe(100);
    // Every model call is recorded against the cast.
    expect(await db.modelCall.count({ where: { cohortId } })).toBe(6);

    await expect(requestRoundtable(owner, projectId, 'en')).rejects.toThrow(/Tick and approve/);
    await approveCast(owner, projectId, cohortId);
    const { roundtableId } = await requestRoundtable(owner, projectId, 'en');
    const rt = await executeRoundtable(roundtableId);
    expect(rt.status).toBe('COMPLETED');

    const stored = await db.roundtable.findUniqueOrThrow({ where: { id: roundtableId }, include: { answers: true } });
    expect(stored.isMock).toBe(true);
    expect(stored.answers).toHaveLength(6);
    expect(stored.answers.every((a) => a.ok && (a.scores as unknown as ScoredCategory[]).length === 8)).toBe(true);
    expect((stored.summary as { takeaways: string[] }).takeaways.length).toBeGreaterThan(0);
    // The brief the roundtable used is kept as it was; a later edit becomes version 2.
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Thailand'], question: DEFAULT_QUESTION.en, categories: ['A', 'B'] });
    expect(await db.brief.count({ where: { projectId } })).toBe(2);

    // Before/after: the same roundtable re-run under the current prompt, compared in code (once).
    await db.roundtable.update({ where: { id: roundtableId }, data: { promptVersion: '1.0.0' } });
    expect(await startComparison()).toEqual({ beforeId: roundtableId });
    await startComparison();
    expect(await db.job.count({ where: { kind: 'roundtable_compare' } })).toBe(1);
    const cmp = await executeComparison({ beforeId: roundtableId });
    expect(cmp.promptVersions).toEqual({ before: '1.0.0', after: '2.1.0' });
    expect(cmp.answered).toEqual({ before: 6, after: 6 });
    expect(cmp.cells).toHaveLength(2 * 8);
    expect(cmp.samples).toHaveLength(5);
    expect(cmp.citationsPerAnswer.after).toBeGreaterThan(0);

    const view = roundtableView(stored.categories, stored.answers.map((a) => ({ ...a, scores: a.scores as unknown as ScoredCategory[] })));
    expect(view.markets.map((m) => m.market).sort()).toEqual(['Indonesia', 'Thailand']);
    expect(view.featured.length).toBe(2);

    await saveMarketInputs(owner, projectId, [{ market: 'Indonesia', geoTrade: 70, spending: 55, digital: 80, scrutiny: 60, source: 'Team estimate' }]);
    await expect(saveMarketInputs(owner, projectId, [{ market: 'Thailand', geoTrade: 140 }])).rejects.toBeInstanceOf(JourneyRefused);
    const inputs = await marketInputs(projectId);
    const potential = potentialIndex(['Indonesia', 'Thailand'], inputs, view.markets);
    expect(potential.find((p) => p.market === 'Indonesia')!.missing).toEqual([]);
    expect(potential.find((p) => p.market === 'Thailand')!.missing).toEqual(['geoTrade', 'spending', 'digital']);
    const entry = entryIndex(['Indonesia'], stored.categories, inputs, view.markets);
    expect(entry[0]!.lead).not.toBeNull();
  });

  it('fails a cast with a stated reason when no chosen market is in the data', async () => {
    const { owner, projectId } = await readyProject();
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Peru'], question: DEFAULT_QUESTION.en, categories: ['A', 'B'] });
    const { cohortId } = await requestCast(owner, projectId, 'en');
    const job = await db.job.findFirstOrThrow({ where: { kind: 'cast' } });
    const outcome = await executeCast(job.input as never);
    expect(outcome.status).toBe('FAILED');
    const c = await db.cohort.findUniqueOrThrow({ where: { id: cohortId } });
    expect(c.buildError).toMatch(/Peru/);
  });
  it('activates only the personas the question is about, and lets the team ask everyone instead', async () => {
    const { owner, projectId } = await readyProject();
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Indonesia', 'Thailand'], question: 'How open are Indonesian consumers to luxury brands from China?', categories: DEFAULT_CATEGORIES.en });
    const { cohortId } = await requestCast(owner, projectId, 'en');
    await executeCast((await db.job.findFirstOrThrow({ where: { kind: 'cast' } })).input as never);
    await approveCast(owner, projectId, cohortId);

    const { roundtableId } = await requestRoundtable(owner, projectId, 'en');
    expect((await executeRoundtable(roundtableId)).status).toBe('COMPLETED');
    const rt = await db.roundtable.findUniqueOrThrow({ where: { id: roundtableId }, include: { answers: true } });
    expect(rt.answers).toHaveLength(3);
    expect(rt.answers.every((a) => a.market === 'Indonesia')).toBe(true);
    expect(rt.total).toBe(3);
    const sel = rt.selection as unknown as { markets: string[]; activated: unknown[]; skipped: { reason: string }[] };
    expect(sel.markets).toEqual(['Indonesia']);
    expect(sel.activated).toHaveLength(3);
    expect(sel.skipped).toHaveLength(3);
    expect(sel.skipped[0]!.reason).toMatch(/Indonesia/);

    const all = await requestRoundtable(owner, projectId, 'en', 'all');
    await executeRoundtable(all.roundtableId);
    expect(await db.roundtableAnswer.count({ where: { roundtableId: all.roundtableId } })).toBe(6);
  });

  it('runs the panel the team ticked with a hypothesis, then continues it as a debate among the most relevant half', async () => {
    const { owner, projectId } = await readyProject();
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Indonesia', 'Thailand'], question: DEFAULT_QUESTION.en, categories: DEFAULT_CATEGORIES.en });
    const { cohortId } = await requestCast(owner, projectId, 'en');
    await executeCast((await db.job.findFirstOrThrow({ where: { kind: 'cast' } })).input as never);
    const personas = await db.persona.findMany({ where: { cohortId }, orderBy: { createdAt: 'asc' } });
    expect(personas).toHaveLength(6);

    // Ticking: one persona is not a panel; five are approved; unticking one later switches it off.
    await expect(saveCastSelection(owner, projectId, cohortId, [personas[0]!.id])).rejects.toBeInstanceOf(JourneyRefused);
    await saveCastSelection(owner, projectId, cohortId, personas.slice(0, 5).map((p) => p.id));
    await saveCastSelection(owner, projectId, cohortId, personas.slice(0, 4).map((p) => p.id));
    const versions = await db.personaVersion.findMany({ where: { personaId: { in: personas.map((p) => p.id) } } });
    const v = (i: number) => versions.find((x) => x.personaId === personas[i]!.id)!;
    expect([0, 1, 2, 3].every((i) => v(i).approval === 'APPROVED' && v(i).enabled)).toBe(true);
    expect(v(4).approval).toBe('APPROVED'); // approved versions are never un-approved…
    expect(v(4).enabled).toBe(false); //       …only switched off
    expect(v(5).approval).not.toBe('APPROVED');

    const HYPOTHESIS = 'Higher-income personas are the most open to trying Chinese brands';
    const { roundtableId } = await requestRoundtable(owner, projectId, 'en', 'all', HYPOTHESIS);
    expect((await executeRoundtable(roundtableId)).status).toBe('COMPLETED');
    const rt = await db.roundtable.findUniqueOrThrow({ where: { id: roundtableId }, include: { answers: true } });
    expect(rt.promptVersion).toBe('2.1.0');
    // The summary proposes what to test next in a debate.
    expect((rt.summary as { hypotheses: string[] }).hypotheses.length).toBeGreaterThan(0);
    expect(rt.answers.map((a) => a.personaId).sort()).toEqual(personas.slice(0, 4).map((p) => p.id).sort());
    expect(rt.answers.every((a) => a.stance && a.argument && a.confidence !== null)).toBe(true);
    // The personas were shown the same evidence a debate argues from, and cited only items that exist.
    const evidence = rt.evidence as { items: { id: string }[] };
    expect(evidence.items.length).toBeGreaterThan(0);
    const ids = new Set(evidence.items.map((e) => e.id));
    expect(rt.answers.every((a) => a.evidenceIds.every((id) => ids.has(id)))).toBe(true);

    // Nothing is translated until someone asks: the roundtable stays in the language it was asked in.
    expect(rt.language).toBe('en');
    expect(await db.job.count({ where: { kind: 'content_translate' } })).toBe(0);
    expect((await translationsFor({ kind: 'roundtable', id: roundtableId }, 'en')).entries).toEqual({});
    await requestTranslation(owner, projectId, 'roundtable', roundtableId);
    const tJob = await db.job.findFirstOrThrow({ where: { kind: 'content_translate' } });
    expect(tJob.input).toMatchObject({ kind: 'roundtable', id: roundtableId, target: 'zh' });
    expect((await executeContentTranslation(tJob.input as never)).translated).toBeGreaterThan(0);
    const zh = await translationsFor({ kind: 'roundtable', id: roundtableId }, 'en');
    expect(zh.missing).toBe(0);
    expect(zh.entries[rt.answers[0]!.quote!]).toMatch(/模拟译文/);

    // A debate on the same hypothesis continues the roundtable: half the panel argues, opening with
    // the positions it gave in the roundtable — no opening is asked of the model again.
    // A hypothesis test on a roundtable needs a hypothesis.
    await expect(requestDebate(owner, projectId, { cohortId, topic: DEFAULT_QUESTION.en, hypothesis: '', rounds: 1, roundtableId })).rejects.toMatchObject({
      problems: [expect.stringMatching(/hypothesis to test/)],
    });
    const { debateId } = await requestDebate(owner, projectId, { cohortId, topic: DEFAULT_QUESTION.en, hypothesis: HYPOTHESIS, rounds: 1, roundtableId });
    expect((await executeDebate(debateId)).status).toBe('COMPLETED');
    const debate = await db.debate.findUniqueOrThrow({ where: { id: debateId }, include: { turns: true } });
    const sel = debate.selection as { size: number; continues: boolean; ranked: { personaId: string; chosen: boolean }[] };
    expect(sel.size).toBe(2);
    expect(sel.continues).toBe(true);
    expect(sel.ranked.map((r) => r.personaId).sort()).toEqual(personas.slice(0, 4).map((p) => p.id).sort());
    const openings = debate.turns.filter((t) => t.phase === 'OPENING');
    expect(openings).toHaveLength(2);
    expect(openings.every((t) => (t.content as { fromRoundtable?: boolean }).fromRoundtable === true)).toBe(true);
    expect(await db.modelCall.count({ where: { debateId, stage: 'DEBATE_OPENING' } })).toBe(0);
    expect(await db.job.count({ where: { kind: 'content_translate', input: { path: ['id'], equals: debateId } } })).toBe(0);
    expect(debate.evidence).toMatchObject({ items: evidence.items });

    // The communications report counts the roundtable's 0–100 scores in bands.
    const { artifactIds: [reportId] } = await requestInsight(owner, projectId, debateId, { kind: 'COMMS_REPORT' });
    expect((await executeInsight(reportId!)).status).toBe('COMPLETED');
    const report = await db.debateArtifact.findUniqueOrThrow({ where: { id: reportId! } });
    expect((report.content as { basedOn: { roundtableId: string } }).basedOn.roundtableId).toBe(roundtableId);

    // Another hypothesis on the same panel argues from fresh openings.
    const other = await requestDebate(owner, projectId, { cohortId, topic: DEFAULT_QUESTION.en, hypothesis: 'Price-led personas will not try Chinese brands', rounds: 1, roundtableId });
    expect((await executeDebate(other.debateId)).status).toBe('COMPLETED');
    expect(await db.modelCall.count({ where: { debateId: other.debateId, stage: 'DEBATE_OPENING' } })).toBe(2);
  });

  it('finds the evidence for a question in Chinese, by English search terms', async () => {
    const { owner, projectId } = await readyProject();
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Indonesia'], question: '未来一年内，您愿意在哪些品类中尝试中国品牌？', categories: DEFAULT_CATEGORIES.zh });
    const { cohortId } = await requestCast(owner, projectId, 'zh');
    await executeCast((await db.job.findFirstOrThrow({ where: { kind: 'cast' } })).input as never);
    await approveCast(owner, projectId, cohortId);
    const { roundtableId } = await requestRoundtable(owner, projectId, 'zh', 'all');
    expect((await executeRoundtable(roundtableId)).status).toBe('COMPLETED');
    const rt = await db.roundtable.findUniqueOrThrow({ where: { id: roundtableId } });
    const evidence = rt.evidence as { items: { statement: string }[]; notes: string[] };
    expect(evidence.items.length).toBeGreaterThan(0);
    expect(evidence.notes.join(' ')).toMatch(/English search terms/);
    expect(await db.modelCall.count({ where: { roundtableId, stage: 'EVIDENCE_KEYWORDS' } })).toBe(1);
  });

  it('re-runs an earlier roundtable with its own question, downloads it as Markdown, and deletes it', async () => {
    const { owner, projectId } = await readyProject();
    await saveStudyBrief(owner, projectId, { context: '', markets: ['Indonesia'], question: DEFAULT_QUESTION.en, categories: DEFAULT_CATEGORIES.en });
    const { cohortId } = await requestCast(owner, projectId, 'en');
    await executeCast((await db.job.findFirstOrThrow({ where: { kind: 'cast' } })).input as never);
    await approveCast(owner, projectId, cohortId);
    // An edited roundtable runs on its own question and categories, not the brief's.
    const first = await requestRoundtable(owner, projectId, 'en', 'all', 'Premium tiers lead', { question: 'Which of these would you try from a new Chinese brand?', categories: ['Tea', 'Phones'] });
    expect((await executeRoundtable(first.roundtableId)).status).toBe('COMPLETED');
    const rt = await db.roundtable.findUniqueOrThrow({ where: { id: first.roundtableId }, include: { answers: true } });
    expect(rt.question).toMatch(/new Chinese brand/);
    expect(rt.categories).toEqual(['Tea', 'Phones']);

    const again = await rerunRoundtable(owner, projectId, rt.id, 'en');
    const copy = await db.roundtable.findUniqueOrThrow({ where: { id: again.roundtableId } });
    expect([copy.question, copy.hypothesis, copy.categories]).toEqual([rt.question, rt.hypothesis, rt.categories]);
    expect((copy.selection as { mode: string }).mode).toBe('all');
    await expect(deleteRoundtable(owner, projectId, copy.id)).rejects.toBeInstanceOf(JourneyRefused); // still queued

    const md = roundtableMarkdown(rt, 'Test project', new Map());
    expect(md).toContain('# Which of these would you try from a new Chinese brand?');
    expect(md).toContain('| Market | Overall | Tea | Phones |');
    expect(md).toContain('**Hypothesis:** Premium tiers lead');

    await deleteRoundtable(owner, projectId, rt.id);
    expect(await db.roundtable.count({ where: { id: rt.id } })).toBe(0);
    expect(await db.roundtableAnswer.count({ where: { roundtableId: rt.id } })).toBe(0);
  });
});
