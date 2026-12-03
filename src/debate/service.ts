/**
 * Requesting and reading swarm debates (server only).
 *
 * Starting a debate spends model budget exactly as a run does, so it needs the same permission
 * (`simulation.run`), runs on the worker rather than in a request, and is audited.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { can } from '@/auth/permissions';
import { authContextFor, type SessionUser } from '@/auth/session';
import { AuthorizationError } from '@/auth/guard';
import { enqueue } from '@/queue/queue';
import { recordAudit } from '@/lib/audit';
import { onPanel } from '@/roundtable/panel';
import { inputLanguage } from '@/lib/language';

export class DebateRequestRefused extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join(' '));
    this.name = 'DebateRequestRefused';
  }
}

export interface DebateRequest {
  cohortId: string;
  topic: string;
  hypothesis?: string | null;
  focusSegments?: string[];
  rounds?: number;
  contextRunId?: string | null;
  /** Continue this roundtable: same panel, and on the same hypothesis its answers open the debate. */
  roundtableId?: string | null;
  /** The interface language: used only when the language the hypothesis was typed in cannot be told. */
  language?: 'en' | 'zh';
  /**
   * Edit a debate that is under way (or was stopped) in place: the same entry is reset and run
   * again with the new set-up, instead of a new debate being added.
   */
  replaceDebateId?: string | null;
}

/** A debate still under way, or stopped part-way: an edit replaces it rather than adding a new one. */
export const EDIT_IN_PLACE = ['QUEUED', 'RUNNING', 'STOPPED'];

export async function requestDebate(user: SessionUser, projectId: string, input: DebateRequest): Promise<{ debateId: string }> {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'simulation.run', projectId)) throw new AuthorizationError('simulation.run', projectId);

  const problems: string[] = [];
  const topic = input.topic.trim();
  const hypothesis = input.hypothesis?.trim() || null;
  if (topic.length < 10) problems.push('State the motion or topic to debate in at least a sentence.');
  if (topic.length > 1000) problems.push('Keep the motion under 1,000 characters.');
  if (hypothesis && hypothesis.length > 1000) problems.push('Keep the hypothesis under 1,000 characters.');
  const rounds = Math.floor(input.rounds ?? 2);
  if (!(rounds >= 1 && rounds <= 3)) problems.push('Choose between one and three rebuttal rounds.');
  const focusSegments = (input.focusSegments ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 4);

  const cohort = await prisma.cohort.findFirst({
    where: { id: input.cohortId, projectId },
    include: { personas: { include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } } } },
  });
  if (!cohort) problems.push('Choose a cohort from this project.');
  else {
    const approved = cohort.personas.filter((p) => onPanel(p.versions[0])).length;
    if (approved < 2) problems.push('The cohort needs at least two approved personas. Approve it first.');
  }
  // Written in the language the hypothesis (or topic) was typed in; the interface language decides only when it cannot tell.
  const language = inputLanguage(hypothesis || topic, input.language === 'zh' ? 'zh' : 'en');
  if (input.roundtableId && (!hypothesis || hypothesis.length < 10)) problems.push('Enter the hypothesis to test, as one claim of at least a sentence.');
  if (input.roundtableId) {
    const rt = await prisma.roundtable.findFirst({ where: { id: input.roundtableId, projectId }, select: { status: true, cohortId: true, language: true } });
    if (!rt) problems.push('That roundtable is not part of this project.');
    else if (rt.status !== 'COMPLETED') problems.push('Wait for the roundtable to complete first.');
    else if (rt.cohortId !== input.cohortId) problems.push('The roundtable was run on another set of personas.');
  }
  if (input.contextRunId) {
    const run = await prisma.run.findFirst({ where: { id: input.contextRunId, projectId }, select: { id: true } });
    if (!run) problems.push('That simulation run is not part of this project.');
  }
  if (problems.length > 0) throw new DebateRequestRefused(problems);

  const setup = {
    cohortId: input.cohortId,
    contextRunId: input.contextRunId ?? null,
    roundtableId: input.roundtableId ?? null,
    language,
    topic,
    hypothesis,
    focusSegments,
    rounds,
  };
  const runKey = randomUUID();
  let debate: { id: string };
  if (input.replaceDebateId) {
    const current = await prisma.debate.findFirst({ where: { id: input.replaceDebateId, projectId }, select: { id: true, status: true } });
    if (!current) throw new DebateRequestRefused(['That debate is not part of this project.']);
    if (!EDIT_IN_PLACE.includes(current.status)) throw new DebateRequestRefused(['Only a debate that is under way or stopped is edited in place; this one has finished.']);
    // The run that was going sees the new run key at its next step and stops writing.
    await prisma.$transaction([
      prisma.debateTurn.deleteMany({ where: { debateId: current.id } }),
      prisma.debateArtifact.deleteMany({ where: { debateId: current.id } }),
      prisma.debate.update({
        where: { id: current.id },
        data: {
          ...setup,
          runKey,
          status: 'QUEUED',
          phase: null,
          agents: Prisma.DbNull,
          evidence: Prisma.DbNull,
          metrics: Prisma.DbNull,
          conclusion: Prisma.DbNull,
          selection: Prisma.DbNull,
          failureReason: null,
          startedAt: null,
          completedAt: null,
        },
      }),
    ]);
    debate = current;
  } else {
    debate = await prisma.debate.create({
      data: {
        projectId,
        ...setup,
        runKey,
        // Recorded so the debate can be re-run with the same seed and compared.
        seed: randomInt(1, 2_000_000_000),
        createdById: user.userId,
      },
    });
  }
  await enqueue({ kind: 'debate', input: { debateId: debate.id, runKey }, idempotencyKey: `debate:${debate.id}:${runKey}`, maxAttempts: 1 });
  await recordAudit({
    action: 'debate.requested',
    targetType: 'debate',
    targetId: debate.id,
    projectId,
    actorUserId: user.userId,
    actorEmail: user.email,
    reason: `Swarm debate requested on cohort ${cohort!.name} (${rounds} round(s))`,
  });
  return { debateId: debate.id };
}

export async function listDebates(user: SessionUser, projectId: string) {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) throw new AuthorizationError('project.view', projectId);
  return prisma.debate.findMany({
    where: { projectId },
    orderBy: { createdAt: 'desc' },
    take: 30,
    select: { id: true, topic: true, hypothesis: true, status: true, phase: true, createdAt: true, isMock: true, cohortId: true, roundtableId: true, language: true, conclusion: true, cohort: { select: { name: true } } },
  });
}

export async function getDebate(user: SessionUser, projectId: string, debateId: string) {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) throw new AuthorizationError('project.view', projectId);
  return prisma.debate.findFirst({
    where: { id: debateId, projectId },
    include: { turns: { orderBy: { seq: 'asc' } }, cohort: { select: { name: true } } },
  });
}

/** Remove a debate with its transcript, insights and model-call records. Audited. */
export async function deleteDebate(user: SessionUser, projectId: string, debateId: string): Promise<void> {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'simulation.run', projectId)) throw new AuthorizationError('simulation.run', projectId);
  const debate = await prisma.debate.findFirst({ where: { id: debateId, projectId }, select: { id: true, status: true, topic: true } });
  if (!debate) throw new DebateRequestRefused(['That debate is not part of this project.']);
  // A debate under way is deleted too: its run finds the entry gone at its next step and stops.
  await prisma.debate.delete({ where: { id: debateId } });
  await recordAudit({
    action: 'debate.deleted',
    targetType: 'debate',
    targetId: debateId,
    projectId,
    actorUserId: user.userId,
    actorEmail: user.email,
    reason: `Swarm debate deleted: ${debate.topic.slice(0, 120)}`,
  });
}

/** Stop a debate under way. It keeps what it said so far, marked stopped; it can be edited and run again. */
export async function stopDebate(user: SessionUser, projectId: string, debateId: string): Promise<void> {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'simulation.run', projectId)) throw new AuthorizationError('simulation.run', projectId);
  const debate = await prisma.debate.findFirst({ where: { id: debateId, projectId }, select: { status: true, topic: true } });
  if (!debate) throw new DebateRequestRefused(['That debate is not part of this project.']);
  if (debate.status !== 'QUEUED' && debate.status !== 'RUNNING') throw new DebateRequestRefused(['That debate is not running.']);
  await prisma.debate.update({
    where: { id: debateId },
    data: { status: 'STOPPED', phase: null, runKey: null, failureReason: 'Stopped before it finished. Edit it to run it again in place, or delete it.', completedAt: new Date() },
  });
  await recordAudit({ action: 'debate.stopped', targetType: 'debate', targetId: debateId, projectId, actorUserId: user.userId, actorEmail: user.email, reason: `Swarm debate stopped: ${debate.topic.slice(0, 120)}` });
}

/** Run a debate again with the same set-up, as a new record (a fresh seed). */
export async function rerunDebate(user: SessionUser, projectId: string, debateId: string): Promise<{ debateId: string }> {
  const d = await prisma.debate.findFirst({ where: { id: debateId, projectId } });
  if (!d) throw new DebateRequestRefused(['That debate is not part of this project.']);
  return requestDebate(user, projectId, { cohortId: d.cohortId, topic: d.topic, hypothesis: d.hypothesis, focusSegments: d.focusSegments, rounds: d.rounds, contextRunId: d.contextRunId, roundtableId: d.roundtableId, language: d.language === 'zh' ? 'zh' : 'en' });
}

// ── What is made from a completed debate ──────────────────────────────────────

export interface InsightRequest {
  kind: 'PANEL_QUESTION' | 'COMMS_REPORT' | 'SELF_INTRO' | 'INTERVIEW';
  prompt?: string | null;
  /** A persona agent key, or 'all' for self-introductions from every persona agent. */
  agentKey?: string | null;
  options?: Record<string, unknown>;
}

/**
 * Queue something to be made from a completed debate. Spends model budget, so it needs the same
 * permission as the debate itself, and is audited.
 */
export async function requestInsight(user: SessionUser, projectId: string, debateId: string, input: InsightRequest): Promise<{ artifactIds: string[] }> {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'simulation.run', projectId)) throw new AuthorizationError('simulation.run', projectId);

  const problems: string[] = [];
  const debate = await prisma.debate.findFirst({ where: { id: debateId, projectId }, select: { id: true, status: true, agents: true } });
  if (!debate) throw new DebateRequestRefused(['That debate is not part of this project.']);
  if (debate.status !== 'COMPLETED') problems.push('Wait for the debate to complete first.');
  const personaKeys = ((debate.agents ?? []) as { key: string; kind: string }[]).filter((a) => a.kind === 'persona').map((a) => a.key);

  // A question to the whole panel is now a roundtable (0–100 scores); earlier panel questions stay readable.
  if (input.kind === 'PANEL_QUESTION') problems.push('Ask the panel a new question as a roundtable on the Roundtable step instead.');
  const prompt = input.prompt?.trim() || null;
  let agentKeys: (string | null)[] = [null];
  if (input.kind === 'PANEL_QUESTION' || input.kind === 'INTERVIEW') {
    if (!prompt || prompt.length < 8) problems.push('Enter the question in at least a few words.');
    else if (prompt.length > 1500) problems.push('Keep the question under 1,500 characters.');
  } else if (prompt && prompt.length > 3000) problems.push('Keep the brief under 3,000 characters.');
  if (input.kind === 'INTERVIEW' || input.kind === 'SELF_INTRO') {
    if (input.kind === 'SELF_INTRO' && input.agentKey === 'all') agentKeys = personaKeys;
    else if (input.agentKey && personaKeys.includes(input.agentKey)) agentKeys = [input.agentKey];
    else problems.push('Choose a persona from this debate.');
  }
  const options: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input.options ?? {})) {
    if (Array.isArray(v)) options[k] = v.map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 16);
    else if (v !== null && v !== undefined && String(v).trim()) options[k] = String(v).trim().slice(0, 300);
  }
  if (problems.length > 0) throw new DebateRequestRefused(problems);

  const artifactIds: string[] = [];
  for (const agentKey of agentKeys) {
    const a = await prisma.debateArtifact.create({
      data: { debateId, projectId, kind: input.kind, agentKey, prompt, options: options as object, createdById: user.userId },
    });
    await enqueue({ kind: 'debate_insight', input: { artifactId: a.id }, idempotencyKey: `debate_insight:${a.id}`, maxAttempts: 1 });
    artifactIds.push(a.id);
  }
  await recordAudit({
    action: 'debate.insight_requested',
    targetType: 'debate',
    targetId: debateId,
    projectId,
    actorUserId: user.userId,
    actorEmail: user.email,
    reason: `${input.kind.toLowerCase().replace('_', ' ')} requested (${artifactIds.length})`,
  });
  return { artifactIds };
}

export async function listInsights(user: SessionUser, projectId: string, debateId: string) {
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) throw new AuthorizationError('project.view', projectId);
  return prisma.debateArtifact.findMany({ where: { debateId, projectId }, orderBy: { createdAt: 'asc' } });
}
