import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { assessRunReadiness, listRuns } from '@/server/runs';
import { WorkflowNav } from '../WorkflowNav';
import { ConfirmRunPanel, PlanRunForm, RunProgress } from './SimulateStep';

export const metadata = { title: 'Simulation · Persona Intelligence' };
export const dynamic = 'force-dynamic';

export default async function SimulateStepPage(props: PageProps<'/projects/[projectId]/simulate'>) {
  const { projectId } = await props.params;
  const user = await requireUser(`/projects/${projectId}/simulate`);

  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) notFound();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true },
  });
  if (!project) notFound();

  const canRun = can(ctx, 'simulation.run', projectId);
  const canCancel = can(ctx, 'simulation.cancel', projectId);

  const cohortRows = await prisma.cohort.findMany({
    where: { projectId },
    orderBy: { generatedAt: 'desc' },
    include: { personas: { include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } } } },
  });
  const cohorts = cohortRows.map((c) => ({
    id: c.id,
    name: c.name,
    approved: c.personas.filter((p) => p.versions[0]?.approval === 'APPROVED').length,
  }));

  const readiness =
    cohorts.length > 0
      ? await assessRunReadiness(projectId, cohorts[0]!.id)
      : { ready: false, blockers: ['No cohort has been generated. See step 3.'] };

  const runs = await listRuns(user, projectId);
  const spendByRun = new Map<string, { cost: number; calls: number }>();
  for (const r of runs) {
    const agg = await prisma.modelCall.aggregate({
      where: { runId: r.id },
      _sum: { costUsd: true },
      _count: true,
    });
    spendByRun.set(r.id, { cost: agg._sum.costUsd ?? 0, calls: agg._count });
  }

  // A run that is planned but not yet confirmed is the one waiting for a decision.
  const awaitingConfirmation = runs.find((r) => r.status === 'DRAFT' && !r.config?.confirmedAt);
  const awaitingConfig = awaitingConfirmation
    ? await prisma.runConfig.findUnique({
        where: { runId: awaitingConfirmation.id },
        include: { cohort: true, datasets: true },
      })
    : null;

  return (
    <div className="px-2 py-6">
      <WorkflowNav projectId={projectId} projectName={project.name} current="SIMULATION" />

      <h1 className="mt-6 text-2xl">Simulation</h1>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        A run asks every approved persona the brief&rsquo;s first hypothesis alone, has at least half
        the panel argue against whatever the majority concluded, lets everyone reconsider, and then
        reports the distribution together with how much of the agreement survived that pressure.
      </p>
      <p className="mt-2 max-w-prose text-sm text-ink-subtle">
        Nothing runs until you confirm a plan. The estimate is shown first.
      </p>

      {/* ── Existing runs ─────────────────────────────────────────────────── */}
      {runs.length > 0 && (
        <section aria-labelledby="runs" className="mt-10">
          <h2 id="runs" className="text-lg">Runs</h2>
          <div className="flex flex-col gap-4">
            {runs.map((r) => {
              const spend = spendByRun.get(r.id) ?? { cost: 0, calls: 0 };
              return (
                <div key={r.id}>
                  <RunProgress
                    projectId={projectId}
                    runId={r.id}
                    status={r.status}
                    steps={r.steps.map((s) => ({
                      id: s.id,
                      stage: s.stage,
                      status: s.status,
                      durationMs: s.durationMs,
                      errorMessage: s.errorMessage,
                    }))}
                    spendUsd={spend.cost}
                    callCount={spend.calls}
                    cancelRequested={r.cancelRequested}
                    canCancel={canCancel}
                  />
                  {r.failureReason && (
                    <p className="mt-2 max-w-2xl rounded border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
                      {r.failureReason}
                    </p>
                  )}
                  {(r.status === 'COMPLETED' || r.status === 'COMPLETED_WITH_WARNINGS') && (
                    <p className="mt-2 text-sm">
                      <Link
                        href={`/projects/${projectId}/results`}
                        className="text-brand underline-offset-2 hover:underline"
                      >
                        Read the results
                      </Link>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Confirmation gate ─────────────────────────────────────────────── */}
      {awaitingConfirmation && awaitingConfig && canRun && (
        <section aria-labelledby="confirm" className="mt-12 border-t border-line pt-8">
          <h2 id="confirm" className="text-lg">Waiting for your confirmation</h2>
          <ConfirmRunPanel
            projectId={projectId}
            plan={{
              runId: awaitingConfirmation.id,
              planHash: awaitingConfig.planHash,
              cohortName: awaitingConfig.cohort?.name ?? 'Cohort',
              personaCount: cohorts.find((c) => c.id === awaitingConfig.cohortId)?.approved ?? 0,
              datasetCount: awaitingConfig.datasets.length,
              provider: awaitingConfig.modelProvider,
              modelId: awaitingConfig.modelId,
              // Recomputed from the persona count so the displayed figure matches the plan.
              estimatedCalls: Math.max(
                1,
                (cohorts.find((c) => c.id === awaitingConfig.cohortId)?.approved ?? 0) * 2,
              ),
              estimatedCostUsd: awaitingConfig.estimatedCostUsd ?? 0,
              budgetCapUsd: awaitingConfig.budgetCapUsd ?? 0,
              isMock: awaitingConfig.modelProvider === 'mock',
            }}
          />
        </section>
      )}

      {/* ── Plan a run ────────────────────────────────────────────────────── */}
      {canRun && !awaitingConfirmation && (
        <section aria-labelledby="plan" className="mt-12 border-t border-line pt-8">
          <h2 id="plan" className="text-lg">Plan a run</h2>
          <PlanRunForm projectId={projectId} cohorts={cohorts} blockers={readiness.blockers} />
        </section>
      )}

      {!canRun && (
        <p className="mt-10 max-w-prose rounded border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          You can watch runs in this project but not start one. Running a simulation needs the{' '}
          <span className="font-mono">simulation.run</span> permission.
        </p>
      )}
    </div>
  );
}
