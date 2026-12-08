import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { listCohorts } from '@/server/personas';
import { assessUsability } from '@/ingest/pipeline';
import { WorkflowNav } from '../WorkflowNav';
import {
  ApproveCohortForm,
  GenerateCohortForm,
  OriginKey,
  PersonaCard,
  type PersonaRow,
} from './PersonaStep';

export const metadata = { title: 'Personas · Persona Intelligence' };
export const dynamic = 'force-dynamic';

export default async function PersonaStepPage(props: PageProps<'/projects/[projectId]/personas'>) {
  const { projectId } = await props.params;
  const user = await requireUser(`/projects/${projectId}/personas`);

  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) notFound();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true },
  });
  if (!project) notFound();

  const canCreate = can(ctx, 'persona.create', projectId);
  const canApprove = can(ctx, 'persona.approve', projectId);

  const [links, cohorts, brief] = await Promise.all([
    prisma.projectDataset.findMany({
      where: { projectId, dataset: { deletedAt: null } },
      include: { dataset: { include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } } } },
    }),
    listCohorts(user, projectId),
    prisma.brief.findFirst({ where: { projectId }, orderBy: { versionNo: 'desc' } }),
  ]);

  const datasets = await Promise.all(
    links
      .map((l) => ({ name: l.dataset.name, version: l.dataset.versions[0] }))
      .filter((d): d is { name: string; version: NonNullable<typeof d.version> } => Boolean(d.version))
      .map(async (d) => {
        const verdict = await assessUsability(d.version.id);
        return {
          id: d.version.id,
          label: `${d.name} (v${d.version.versionNo}, ${d.version.rowCount ?? 0} rows)`,
          usable: verdict.usable,
          blockers: verdict.blockers,
        };
      }),
  );

  return (
    <div className="px-2 py-6">
      <WorkflowNav projectId={projectId} projectName={project.name} current="PERSONAS" />

      <h1 className="mt-6 text-2xl">Personas</h1>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        A persona here is a summary of a segment in your data, not an invented character. Every
        attribute says where it came from, and the difference matters: an attribute that was
        measured supports a claim, and one that was generated does not.
      </p>

      <section aria-labelledby="key" className="mt-8">
        <h2 id="key" className="text-lg">What the labels mean</h2>
        <OriginKey />
      </section>

      {cohorts.length === 0 ? (
        <p className="mt-10 rounded border border-line bg-surface px-4 py-6 text-sm text-ink-muted">
          No cohort has been generated yet.
        </p>
      ) : (
        cohorts.map((cohort) => {
          const personas: PersonaRow[] = cohort.personas.map((p) => {
            const v = p.versions[0];
            return {
              id: p.id,
              name: p.name,
              summary: v?.summary ?? null,
              segment: v?.segment ?? null,
              weight: v?.weight ?? 0,
              baseSize: v?.baseSize ?? null,
              confidence: v?.confidence ?? 'LOW',
              coverageNote: v?.coverageNote ?? null,
              approval: v?.approval ?? 'DRAFT',
              attributes: (v?.attributes ?? []).map((a) => ({
                id: a.id,
                group: a.group,
                label: a.label,
                value: a.value,
                origin: a.origin,
                confidence: a.confidence,
                baseSize: a.baseSize,
              })),
            };
          });
          const approved = personas.length > 0 && personas.every((p) => p.approval === 'APPROVED');

          return (
            <section
              key={cohort.id}
              aria-labelledby={`cohort-${cohort.id}`}
              className="mt-10 border-t border-line pt-8"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id={`cohort-${cohort.id}`} className="text-lg">
                  {cohort.name}
                </h2>
                <p className="font-mono text-xs text-ink-subtle">
                  {personas.length} personas · generated{' '}
                  {cohort.generatedAt.toISOString().slice(0, 10)}
                </p>
              </div>

              {cohort.generationNote && (
                <p className="mt-2 max-w-prose rounded border border-line bg-surface px-3 py-2 text-xs text-ink-muted">
                  {cohort.generationNote}
                </p>
              )}

              <ul className="mt-4 flex flex-col gap-3">
                {personas.map((p) => (
                  <PersonaCard key={p.id} persona={p} />
                ))}
              </ul>

              {canApprove && (
                <ApproveCohortForm
                  projectId={projectId}
                  cohortId={cohort.id}
                  alreadyApproved={approved}
                />
              )}
            </section>
          );
        })
      )}

      {canCreate && (
        <section aria-labelledby="generate" className="mt-12 border-t border-line pt-8">
          <h2 id="generate" className="text-lg">Generate a cohort</h2>
          <p className="mt-1 max-w-prose text-xs text-ink-subtle">
            Only a dataset that has been cleared in step 1 can be used. Generation is deterministic:
            the same data and the same seed produce the same cohort, so two runs remain comparable.
          </p>
          <GenerateCohortForm
            projectId={projectId}
            datasets={datasets}
            defaultCount={brief?.personaCount ?? 12}
          />
        </section>
      )}

      {!canCreate && (
        <p className="mt-10 max-w-prose rounded border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          You can read this cohort but not change it.
        </p>
      )}

      <p className="mt-10 text-sm text-ink-muted">
        Next:{' '}
        <Link
          href={`/projects/${projectId}/simulate`}
          className="text-brand underline-offset-2 hover:underline"
        >
          configure the simulation
        </Link>
        .
      </p>
    </div>
  );
}
