import { notFound } from 'next/navigation';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { listProjectDatasets, getDatasetVersion } from '@/server/datasets';
import { DETECTION_CAVEAT } from '@/ingest/sensitivity';
import { QUALITY_CAVEAT } from '@/ingest/quality';
import { MODEL_PROCESSING_NOTICE } from '@/server/governance';
import { WorkflowNav } from '../WorkflowNav';
import {
  FieldReviewForm,
  FindingItem,
  GovernanceForm,
  UploadForm,
  type FieldRow,
} from './DataStep';

export const metadata = { title: 'Source data · Persona Intelligence' };
export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  AWAITING_UPLOAD: 'Waiting for files',
  UPLOADING: 'Uploading',
  SCANNING: 'Scanning',
  PARSING: 'Reading the files',
  PROFILING: 'Profiling fields',
  MAPPING: 'Mapping',
  VALIDATING: 'Validating',
  DETECTING_SENSITIVE: 'Checking for sensitive fields',
  READY_FOR_REVIEW: 'Ready for your review',
  IMPORTED: 'Imported',
  PARTIALLY_IMPORTED: 'Partly imported',
  FAILED: 'Failed',
};

function toDateInput(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : '';
}

export default async function DataStepPage(props: PageProps<'/projects/[projectId]/data'>) {
  const { projectId } = await props.params;
  const search = await props.searchParams;
  const user = await requireUser(`/projects/${projectId}/data`);

  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) notFound();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true },
  });
  if (!project) notFound();

  const canEdit = can(ctx, 'dataset.upload', projectId);
  const datasets = await listProjectDatasets(user, projectId);

  const requested = typeof search.version === 'string' ? search.version : undefined;
  const selectedId =
    requested ?? datasets.find((d) => d.latest)?.latest?.id ?? null;

  const detail = selectedId ? await getDatasetVersion(user, projectId, selectedId) : null;

  const fieldRows: FieldRow[] = (detail?.fields ?? []).map((f) => {
    const profile = f.profile as { withheld?: true; topValues?: { value: string; count: number }[] } | null;
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      typeConfidence: f.typeConfidence,
      scalePoints: f.scalePoints,
      missingPct: f.missingPct,
      distinctCount: f.distinctCount,
      outlierCount: f.outlierCount,
      sensitivity: f.sensitivity,
      sensitivityReason: f.sensitivityReason,
      excluded: f.excluded,
      inclusionJustification: f.inclusionJustification,
      constructMappingGrade: f.constructMappingGrade,
      topValues: profile?.withheld ? null : (profile?.topValues ?? null),
      withheld: Boolean(profile?.withheld),
    };
  });

  return (
    <div className="px-2 py-6">
      <WorkflowNav projectId={projectId} projectName={project.name} current="DATA" />

      <h1 className="mt-6 text-2xl">Source data</h1>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        Attach the evidence this project rests on, review what is in it, and record where it came
        from. Nothing can be simulated until a person has done all three — the automation below
        prepares the material, it does not clear it for use.
      </p>

      {/* ── Dataset list ─────────────────────────────────────────────────── */}
      <section aria-labelledby="attached" className="mt-10">
        <h2 id="attached" className="text-lg">Attached datasets</h2>
        {datasets.length === 0 ? (
          <p className="mt-3 rounded border border-line bg-surface px-4 py-6 text-sm text-ink-muted">
            No data attached yet.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {datasets.map((d) => (
              <li
                key={d.datasetId}
                className={`rounded border px-4 py-3 ${
                  d.latest?.id === selectedId ? 'border-brand bg-brand-soft/40' : 'border-line bg-surface'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{d.name}</p>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      v{d.latest?.versionNo ?? 1} ·{' '}
                      {STATUS_LABEL[d.latest?.status ?? ''] ?? d.latest?.status}
                      {d.latest?.rowCount != null &&
                        ` · ${d.latest.rowCount.toLocaleString()} rows · ${d.latest.fieldCount} fields`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px]">
                    {d.latest?.qualityScore != null && (
                      <span className="rounded bg-bg px-2 py-0.5 font-mono text-ink-muted">
                        quality {d.latest.qualityScore}
                      </span>
                    )}
                    {(d.latest?.blocking ?? 0) > 0 && (
                      <span className="rounded bg-danger-soft px-2 py-0.5 font-mono text-danger">
                        {d.latest?.blocking} blocking
                      </span>
                    )}
                    {(d.latest?.warnings ?? 0) > 0 && (
                      <span className="rounded bg-warn-soft px-2 py-0.5 font-mono text-warn">
                        {d.latest?.warnings} to acknowledge
                      </span>
                    )}
                    <span
                      className={`rounded px-2 py-0.5 font-mono ${
                        d.latest?.modelProcessingAllowed
                          ? 'bg-ok-soft text-ok'
                          : 'bg-warn-soft text-warn'
                      }`}
                    >
                      {d.latest?.modelProcessingAllowed
                        ? 'model processing permitted'
                        : 'model processing not permitted'}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Readiness ────────────────────────────────────────────────────── */}
      {detail && (
        <section aria-labelledby="readiness" className="mt-10">
          <h2 id="readiness" className="text-lg">Can this be used?</h2>
          {detail.usability.usable ? (
            <p className="mt-3 rounded border border-ok bg-ok-soft px-4 py-3 text-sm text-ok">
              Yes. Every condition is met: ingestion finished, findings are acknowledged, provenance
              is recorded, the field review is confirmed and model processing is permitted.
            </p>
          ) : (
            <div className="mt-3 rounded border border-warn bg-warn-soft/40 px-4 py-3">
              <p className="text-sm font-medium text-ink">Not yet. Outstanding:</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {detail.usability.blockers.map((b) => (
                  <li key={b} className="flex gap-2 text-sm text-ink-muted">
                    <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-warn" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ── Quality ──────────────────────────────────────────────────────── */}
      {detail && detail.version.quality.length > 0 && (
        <section aria-labelledby="quality" className="mt-10">
          <h2 id="quality" className="text-lg">
            Quality {detail.version.qualityScore != null && (
              <span className="font-mono text-base text-ink-muted">
                {detail.version.qualityScore}/100
              </span>
            )}
          </h2>
          <p className="mt-1 max-w-prose text-xs text-ink-subtle">{QUALITY_CAVEAT}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {detail.version.quality.map((c) => (
              <li key={c.id} className="rounded border border-line bg-surface p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-ink">{c.label}</span>
                  <span className="font-mono text-sm text-ink-muted">
                    {c.score} <span className="text-[10px] text-ink-subtle">×{c.weight}</span>
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-subtle">{c.explanation}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Integrity findings ───────────────────────────────────────────── */}
      {detail && detail.version.integrity.length > 0 && (
        <section aria-labelledby="integrity" className="mt-10">
          <h2 id="integrity" className="text-lg">What the checks found</h2>
          <p className="mt-1 max-w-prose text-xs text-ink-subtle">
            Each of these corresponds to a defect that has actually appeared in supplier data and
            would have changed a conclusion without being noticed.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {detail.version.integrity.map((f) => (
              <FindingItem
                key={f.id}
                projectId={projectId}
                finding={{
                  id: f.id,
                  check: f.check,
                  severity: f.severity,
                  message: f.message,
                  acknowledged: Boolean(f.acknowledgedAt),
                }}
              />
            ))}
          </ul>
        </section>
      )}

      {/* ── Field review ─────────────────────────────────────────────────── */}
      {detail && fieldRows.length > 0 && canEdit && (
        <section aria-labelledby="fields" className="mt-12 border-t border-line pt-8">
          <h2 id="fields" className="text-lg">Field review</h2>
          <FieldReviewForm
            projectId={projectId}
            datasetVersionId={detail.version.id}
            fields={fieldRows}
            detectionCaveat={DETECTION_CAVEAT}
          />
        </section>
      )}

      {/* ── Governance ───────────────────────────────────────────────────── */}
      {detail && canEdit && (
        <section aria-labelledby="governance" className="mt-12 border-t border-line pt-8">
          <h2 id="governance" className="text-lg">Provenance and permission</h2>
          <GovernanceForm
            projectId={projectId}
            datasetVersionId={detail.version.id}
            notice={MODEL_PROCESSING_NOTICE}
            defaults={{
              dataOwner: detail.version.governance?.dataOwner ?? '',
              sourceName: detail.version.governance?.sourceName ?? '',
              methodology: detail.version.governance?.methodology ?? '',
              collectionStart: toDateInput(detail.version.governance?.collectionStart),
              collectionEnd: toDateInput(detail.version.governance?.collectionEnd),
              geography: (detail.version.governance?.geography ?? []).join(', '),
              language: (detail.version.governance?.language ?? []).join(', '),
              sampleSize: detail.version.governance?.sampleSize?.toString() ?? '',
              lawfulBasis: detail.version.governance?.lawfulBasis ?? 'NOT_APPLICABLE_AGGREGATE',
              classification: detail.version.governance?.classification ?? 'CLIENT_CONFIDENTIAL',
              permittedUses: (detail.version.governance?.permittedUses ?? []).join(', '),
              restrictions: detail.version.governance?.restrictions ?? '',
              retentionDays: detail.version.governance?.retentionDays ?? 90,
              allowModelProcessing: detail.version.governance?.allowModelProcessing ?? false,
            }}
          />
        </section>
      )}

      {/* ── Upload ───────────────────────────────────────────────────────── */}
      {canEdit && (
        <section aria-labelledby="upload" className="mt-12 border-t border-line pt-8">
          <h2 id="upload" className="text-lg">Attach data</h2>
          <UploadForm projectId={projectId} />
        </section>
      )}

      {!canEdit && (
        <p className="mt-10 max-w-prose rounded border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          You can view this project&rsquo;s data but not change it. Uploading, reviewing fields and
          recording provenance need the <span className="font-mono">dataset.upload</span> permission,
          which belongs to owners and collaborators.
        </p>
      )}
    </div>
  );
}
