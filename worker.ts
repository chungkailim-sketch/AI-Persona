/**
 * Background worker.
 *
 * Runs as a separate process from the web server — on Railway, a second service against the same
 * database. Ingestion and simulation take minutes, and a request handler that waited for them would
 * be killed by a platform timeout long before the work finished.
 *
 * Shutdown is deliberate: on SIGTERM the loop stops taking new work and waits for the job in hand.
 * A worker killed mid-job is recovered by the heartbeat, but finishing cleanly avoids the wait.
 */
// Loads `.env` for local development. In production the platform injects the environment and no
// `.env` file exists, so this is a no-op there. Next loads `.env` for the web process itself; the
// worker is a separate process and gets nothing for free.
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { env } from './src/lib/env';
import {
  QUEUE_CONFIG,
  claimNext,
  complete,
  fail,
  heartbeat,
  reclaimStalled,
  type ClaimedJob,
  type ErrorCategory,
} from './src/queue/queue';
import { runIngest } from './src/ingest/pipeline';
import { autoClearVersion } from './src/ingest/autoClear';
import { datasetEmitter, emitTelemetry } from './src/telemetry/emit';
import { prisma } from './src/lib/prisma';
import { executeRun } from './src/run/orchestrator';
import { provisionDemoWorkspace } from './src/demo/provision';
import { runForecastAnalysis } from './src/forecast/analysis';
import { executeDebate } from './src/debate/engine';
import { executeInsight } from './src/debate/insights';
import { generatePhotoHeadshots, headshotsOutdated, reassignHeadshots } from './src/headshots/photos';
import { imagesConfigured } from './src/lib/env';
import { enqueue } from './src/queue/queue';
import { executeCast, executeRoundtable, type CastJobInput } from './src/roundtable/engine';
import { executePlan } from './src/advice/planner';
import { executeBriefImport } from './src/advice/briefImport';
import { executeGeoAudit } from './src/geo/audit';
import { executeCreativeBrief } from './src/creative/brief';
import { executeReportTranslation } from './src/roundtable/reportLocale';
import { executeContentTranslation } from './src/roundtable/contentLocale';
import { executeComparison, startComparison } from './src/roundtable/compare';

const WORKER_ID = `${process.env.RAILWAY_REPLICA_ID ?? 'local'}-${randomUUID().slice(0, 8)}`;

let running = true;
let inFlight = 0;

function log(message: string, extra: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), worker: WORKER_ID, message, ...extra }));
}

/** Map a thrown error to a retry decision. Anything unrecognised is internal and is not retried. */
function categorise(e: unknown): { category: ErrorCategory; message: string } {
  const message = e instanceof Error ? e.message : String(e);
  if (/ECONNREFUSED|ETIMEDOUT|ECONNRESET|socket hang up|Connection terminated/i.test(message)) {
    return { category: 'transient', message };
  }
  if (/rate.?limit|429|overloaded|503/i.test(message)) return { category: 'provider', message };
  if (
    /does not exist|no files were attached|could not be parsed|was never confirmed|no hypothesis|no approved personas|has not been permitted/i.test(
      message,
    )
  ) {
    // A refusal is a decision, not a fault. Retrying it would produce the same refusal and waste
    // the queue's time telling the user nothing new.
    return { category: 'input', message };
  }
  if (/spent \$.* cap/i.test(message)) return { category: 'input', message };
  return { category: 'internal', message };
}

async function handle(job: ClaimedJob): Promise<Record<string, unknown>> {
  switch (job.kind) {
    case 'ingest': {
      const input = job.input as { datasetVersionId?: string };
      if (!input.datasetVersionId) throw new Error('Job input does not name a dataset version.');
      const outcome = await runIngest(input.datasetVersionId, { correlationId: job.id });
      // The source-data step has no manual review any more; clear the version for use now.
      await autoClearVersion(input.datasetVersionId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'simulate': {
      const input = job.input as { runId?: string };
      if (!input.runId) throw new Error('Job input does not name a run.');
      const outcome = await executeRun(input.runId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'trend_analysis': {
      const input = job.input as { analysisId?: string };
      if (!input.analysisId) throw new Error('Job input does not name an analysis.');
      const outcome = await runForecastAnalysis(input.analysisId, job.id);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'debate': {
      const input = job.input as { debateId?: string; runKey?: string };
      if (!input.debateId) throw new Error('Job input does not name a debate.');
      // A debate records its own failure (refusal, budget, error) and never throws for one; a run
      // that was stopped or replaced by an edit ends quietly.
      const outcome = await executeDebate(input.debateId, input.runKey ?? null);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'debate_insight': {
      const input = job.input as { artifactId?: string };
      if (!input.artifactId) throw new Error('Job input does not name a debate artifact.');
      // Records its own failure on the artifact and never throws for one.
      const outcome = await executeInsight(input.artifactId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'cast': {
      const input = job.input as Partial<CastJobInput>;
      if (!input.cohortId) throw new Error('Job input does not name a cast.');
      // Records its own failure on the cast and never throws for one.
      const outcome = await executeCast({ cohortId: input.cohortId, markets: input.markets ?? [], groups: input.groups ?? [], language: input.language === 'zh' ? 'zh' : 'en', context: input.context ?? null, seed: Number(input.seed) || 1 });
      return outcome as unknown as Record<string, unknown>;
    }
    case 'roundtable': {
      const input = job.input as { roundtableId?: string };
      if (!input.roundtableId) throw new Error('Job input does not name a roundtable.');
      const outcome = await executeRoundtable(input.roundtableId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'headshots': {
      const input = job.input as { force?: boolean };
      const run = await generatePhotoHeadshots({ force: Boolean(input.force) });
      // Every built cast then gets the portraits that best fit its personas.
      const reassigned = await reassignHeadshots();
      return { ...run, reassigned } as unknown as Record<string, unknown>;
    }
    case 'advice': {
      const input = job.input as { adviceId?: string };
      if (!input.adviceId) throw new Error('Job input does not name a plan.');
      const outcome = await executePlan(input.adviceId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'brief_import': {
      const input = job.input as { adviceId?: string };
      if (!input.adviceId) throw new Error('Job input does not name a brief import.');
      const outcome = await executeBriefImport(input.adviceId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'geo_audit': {
      const input = job.input as { adviceId?: string };
      if (!input.adviceId) throw new Error('Job input does not name a GEO audit.');
      const outcome = await executeGeoAudit(input.adviceId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'report_translate': {
      const input = job.input as { projectId?: string; roundtableId?: string; lang?: string; strings?: unknown[] };
      if (!input.projectId || !input.roundtableId) throw new Error('Job input does not name a report.');
      const outcome = await executeReportTranslation({ projectId: input.projectId, roundtableId: input.roundtableId, lang: input.lang, strings: input.strings });
      return outcome as unknown as Record<string, unknown>;
    }
    case 'roundtable_compare': {
      const outcome = await executeComparison(job.input as { beforeId?: string });
      // One line per part, so the platform's log viewer keeps each whole.
      const { cells, samples, ...head } = outcome;
      log('[roundtable-compare] summary', head as unknown as Record<string, unknown>);
      for (let i = 0; i < cells.length; i += 12) log('[roundtable-compare] cells', { part: i / 12 + 1, cells: cells.slice(i, i + 12) });
      for (const s of samples) log('[roundtable-compare] sample', s as unknown as Record<string, unknown>);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'content_translate': {
      // Records nothing on the run it translates: a failed translation never fails a completed run.
      const outcome = await executeContentTranslation(job.input as { kind?: string; id?: string; target?: string });
      return outcome as unknown as Record<string, unknown>;
    }
    case 'creative_brief': {
      const input = job.input as { adviceId?: string };
      if (!input.adviceId) throw new Error('Job input does not name a creative brief.');
      const outcome = await executeCreativeBrief(input.adviceId);
      return outcome as unknown as Record<string, unknown>;
    }
    case 'demo_provision': {
      // Development only by construction: `provisionDemoWorkspace` returns immediately in
      // production and whenever no demonstration credential is configured.
      const outcome = await provisionDemoWorkspace();
      return outcome as unknown as Record<string, unknown>;
    }
    default:
      // Not "silently ignored": an unknown kind is a deployment mismatch and should be loud.
      throw new Error(`No handler is registered for job kind "${job.kind}".`);
  }
}

const CATEGORY_TEXT: Record<string, string> = {
  transient: 'a temporary infrastructure error',
  provider: 'the model provider refusing or rate-limiting the request',
  input: 'a problem with the input that a retry would not change',
  internal: 'an internal error',
};

/**
 * Put a job failure into the live stream. The raw error message is never included — it can name
 * uploaded fields — only its category, the retry decision and the job id to find it by.
 */
async function recordJobFailure(job: ClaimedJob, e: unknown, category: string, retrying: boolean): Promise<void> {
  const input = (job.input ?? {}) as { datasetVersionId?: string; runId?: string };
  const message = retrying
    ? `Job failed because of ${CATEGORY_TEXT[category] ?? 'an error'}. A retry is scheduled (attempt ${job.attempt} of ${job.maxAttempts}).`
    : `Job failed because of ${CATEGORY_TEXT[category] ?? 'an error'}. No retry is scheduled.`;
  try {
    if (job.kind === 'ingest' && input.datasetVersionId) {
      const emit = await datasetEmitter(input.datasetVersionId, job.id);
      const stage = (e as { ingestStage?: string } | null)?.ingestStage;
      if (stage && retrying) {
        await emit({ eventType: 'ingest.stage.retryable', stage, status: 'failed', retryable: true, severity: 'error', message });
      }
      await emit({ eventType: retrying ? 'job.retry.scheduled' : 'job.failed', stage: 'job', status: retrying ? 'retryable' : 'failed', retryable: retrying, severity: 'error', message, safeMetadata: { jobKind: job.kind, attempt: job.attempt } });
    } else if (job.kind === 'simulate' && input.runId) {
      const run = await prisma.run.findUnique({ where: { id: input.runId }, select: { projectId: true, isMock: true } });
      if (run) {
        await emitTelemetry({
          eventType: retrying ? 'job.retry.scheduled' : 'job.failed',
          sourceType: 'run',
          sourceId: input.runId,
          projectId: run.projectId,
          runId: input.runId,
          stage: 'job',
          status: retrying ? 'retryable' : 'failed',
          retryable: retrying,
          severity: 'error',
          correlationId: job.id,
          isMock: run.isMock,
          message,
          safeMetadata: { jobKind: job.kind, attempt: job.attempt },
        });
      }
    }
  } catch {
    // Telemetry never costs the worker its loop.
  }
}

async function processOne(job: ClaimedJob): Promise<void> {
  inFlight += 1;
  const beat = setInterval(() => {
    void heartbeat(job.id, WORKER_ID).catch(() => undefined);
  }, QUEUE_CONFIG.heartbeatEveryMs);

  const startedAt = Date.now();
  try {
    const output = await handle(job);
    await complete(job.id, output);
    log('job completed', { jobId: job.id, kind: job.kind, ms: Date.now() - startedAt });
  } catch (e) {
    const { category, message } = categorise(e);
    const { retrying } = await fail(job.id, category, message);
    await recordJobFailure(job, e, category, retrying);
    log('job failed', {
      jobId: job.id,
      kind: job.kind,
      category,
      retrying,
      attempt: job.attempt,
      // The message is logged; it never reaches the browser, because it can name uploaded fields.
      error: message.slice(0, 300),
    });
  } finally {
    clearInterval(beat);
    inFlight -= 1;
  }
}

/**
 * The hundred portraits are photographs, made once: when the worker starts and any portrait is
 * not yet a photo in the current style, it queues their generation itself (nothing to press in
 * Admin). Needs the image key; without it the drawn portraits stay and this says so in the log.
 */
async function ensurePhotoHeadshots(): Promise<void> {
  try {
    const outdated = await headshotsOutdated();
    if (outdated === 0) return;
    if (!imagesConfigured(env())) {
      log('headshots: photos not generated', { outdated, reason: 'no image key (IMAGE_API_KEY or OPENAI_API_KEY)' });
      return;
    }
    const busy = await prisma.job.findFirst({ where: { kind: 'headshots', status: { in: ['PENDING', 'CLAIMED', 'RUNNING'] } }, select: { id: true } });
    if (busy) return;
    await enqueue({ kind: 'headshots', input: { auto: true }, maxAttempts: 1 });
    log('headshots: generation queued', { outdated });
  } catch (e) {
    log('headshots: check failed', { error: e instanceof Error ? e.message.slice(0, 200) : 'unknown' });
  }
}

async function loop(): Promise<void> {
  const concurrency = env().WORKER_CONCURRENCY;
  log('worker started', { concurrency });
  void ensurePhotoHeadshots();
  // A one-off before/after comparison of the roundtable prompt, when asked for (runs once per roundtable).
  if (process.env.ROUNDTABLE_COMPARE?.startsWith('latest')) {
    void startComparison(process.env.ROUNDTABLE_COMPARE.split(':')[1] ?? 'latest')
      .then((r) => log('[roundtable-compare] queued', { beforeId: r?.beforeId ?? null }))
      .catch((e: unknown) => log('[roundtable-compare] could not start', { error: e instanceof Error ? e.message : String(e) }));
  }

  // A one-off, read-only scan for text that was cut off mid-word and stored that way, when asked for.
  // It logs counts, paths and lengths only, never the text. Set TEXT_AUDIT=on, read the log, set it off.
  if (process.env.TEXT_AUDIT === 'on') {
    void import('@/audit/truncatedText')
      .then(async ({ scanForCutText }) => {
        const { findings, scanned } = await scanForCutText();
        for (const f of findings) log('[text-audit] cut text', { ...f });
        log('[text-audit] done', { ...scanned, places: findings.length, likely: findings.filter((f) => f.confidence === 'likely').length, rows: findings.reduce((t, f) => t + f.count, 0) });
      })
      .catch((e: unknown) => log('[text-audit] failed', { error: e instanceof Error ? e.message : String(e) }));
  }

  // A one-off repair of text stored cut off mid-word (see src/audit/repairCutText.ts), when asked for:
  // TEXT_REPAIR=dry only counts; TEXT_REPAIR=apply ends each cut string on a whole word with an ellipsis.
  // It logs counts only. Set it, read the log, set it off.
  if (process.env.TEXT_REPAIR === 'dry' || process.env.TEXT_REPAIR === 'apply') {
    void import('@/audit/repairCutText')
      .then(async ({ repairCutText }) => {
        const run = await repairCutText({ apply: process.env.TEXT_REPAIR === 'apply' });
        for (const r of run.results) log('[text-repair] place', { table: r.table, column: r.column, path: r.path, cap: r.cap, strings: r.strings });
        log('[text-repair] done', { mode: run.apply ? 'apply' : 'dry', rowsAffected: run.rowsAffected, rowsChanged: run.rowsChanged, skipped: run.skipped, strings: run.results.reduce((t, r) => t + r.strings, 0) });
      })
      .catch((e: unknown) => log('[text-repair] failed', { error: e instanceof Error ? e.message : String(e) }));
  }

  const reclaimTimer = setInterval(() => {
    void reclaimStalled()
      .then((n) => { if (n > 0) log('reclaimed stalled jobs', { count: n }); })
      .catch(() => undefined);
  }, QUEUE_CONFIG.stallAfterMs / 2);

  while (running) {
    if (inFlight >= concurrency) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    let job: ClaimedJob | null = null;
    try {
      job = await claimNext(WORKER_ID, ['ingest', 'simulate', 'export', 'demo_provision', 'trend_analysis', 'debate', 'debate_insight', 'cast', 'roundtable', 'advice', 'headshots', 'brief_import', 'report_translate', 'content_translate', 'roundtable_compare', 'creative_brief', 'geo_audit']);
    } catch (e) {
      log('could not reach the queue', { error: e instanceof Error ? e.message : String(e) });
      await new Promise((r) => setTimeout(r, 5_000));
      continue;
    }
    if (!job) {
      await new Promise((r) => setTimeout(r, 1_000));
      continue;
    }
    void processOne(job);
  }

  clearInterval(reclaimTimer);
  while (inFlight > 0) await new Promise((r) => setTimeout(r, 200));
  log('worker stopped cleanly');
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (!running) return;
    log('shutdown requested; finishing work in hand', { inFlight });
    running = false;
  });
}

loop().catch((e: unknown) => {
  log('worker crashed', { error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
