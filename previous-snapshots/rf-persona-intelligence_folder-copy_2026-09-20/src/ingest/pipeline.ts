/**
 * The ingestion pipeline.
 *
 * A dataset version moves through explicit states and stops at `READY_FOR_REVIEW`. It does not
 * become usable on its own: a person must classify the fields, record the provenance and say
 * whether the data may be processed by a model. That gate is the point of the whole pipeline — the
 * automation prepares the evidence and the judgement stays with a named human (DATA-11, GOV-04).
 *
 * Every stage writes its result to the database as it completes, so a failure at stage five leaves
 * the first four visible rather than discarding the work and reporting "failed".
 */
import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { storage } from '@/storage/adapter';
import { parseFile } from '@/ingest/parse';
import { profileTable, type FieldProfile } from '@/ingest/profile';
import { classifyField } from '@/ingest/sensitivity';
import { checkIntegrity } from '@/ingest/integrity';
import { scoreQuality } from '@/ingest/quality';
import { kindFromName } from '@/ingest/limits';

export interface IngestOutcome {
  datasetVersionId: string;
  status: 'READY_FOR_REVIEW' | 'FAILED' | 'PARTIALLY_IMPORTED';
  rowCount: number;
  fieldCount: number;
  blockingFindings: number;
  warningFindings: number;
  qualityScore: number;
  notes: string[];
}

export async function runIngest(datasetVersionId: string): Promise<IngestOutcome> {
  const notes: string[] = [];

  const version = await prisma.datasetVersion.findUnique({
    where: { id: datasetVersionId },
    include: { files: true },
  });
  if (!version) throw new Error(`Dataset version ${datasetVersionId} does not exist.`);
  if (version.files.length === 0) {
    await prisma.datasetVersion.update({
      where: { id: datasetVersionId },
      data: { status: 'FAILED', parseReport: { error: 'No files were attached.' } },
    });
    throw new Error('No files were attached to this version.');
  }

  await prisma.datasetVersion.update({
    where: { id: datasetVersionId },
    data: { status: 'PARSING' },
  });

  const allProfiles: { profile: FieldProfile; values: string[] }[] = [];
  const findings: { check: string; severity: string; message: string; detail?: unknown }[] = [];
  const chunkRows: {
    locatorType: string;
    locator: string;
    fieldName: string;
    value: string | null;
    numericValue: number | null;
    baseSize: number | null;
    suppressed: boolean;
  }[] = [];

  let totalRows = 0;
  let totalCells = 0;
  const hasher = createHash('sha256');
  let anyParsed = false;

  for (const file of version.files) {
    const kind = kindFromName(file.originalName) ?? 'csv';
    let bytes: Buffer;
    try {
      bytes = await storage().get(file.storageKey);
    } catch {
      await prisma.sourceFile.update({
        where: { id: file.id },
        data: { extractionStatus: 'FAILED', parseError: 'The stored file could not be read.' },
      });
      notes.push(`${file.originalName}: the stored file could not be read.`);
      continue;
    }
    hasher.update(bytes);

    try {
      const parsed = await parseFile(bytes, kind);
      notes.push(...parsed.notes.map((n) => `${file.originalName}: ${n}`));

      for (const table of parsed.tables) {
        anyParsed = true;
        totalRows += table.rows.length;
        totalCells += table.rows.length * table.headers.length;

        const profiles = profileTable(table.headers, table.rows);
        const prefix = table.sheetName ? `${table.sheetName}/` : '';

        profiles.forEach((p, col) => {
          const values = table.rows.map((r) => r[col] ?? '');
          allProfiles.push({ profile: { ...p, name: `${prefix}${p.name}` }, values });

          // One evidence chunk per field, holding the summary a finding can later cite. Cell-level
          // chunks are created on demand by the analysis stage, not eagerly for every cell.
          chunkRows.push({
            locatorType: 'field',
            locator: `${file.originalName}${table.sheetName ? `#${table.sheetName}` : ''}/${p.sourceName}`,
            fieldName: `${prefix}${p.name}`,
            value: p.topValues.map((t) => `${t.value} (${t.count})`).join('; ').slice(0, 2000),
            numericValue: p.numeric ? p.numeric.mean : null,
            baseSize: table.rows.length - p.missingCount,
            suppressed: false,
          });
        });

        findings.push(
          ...checkIntegrity({
            originalName: file.originalName,
            encoding: parsed.encoding,
            headers: table.headers,
            rows: table.rows,
            fields: profiles.map((p) => ({
              name: p.name,
              missingPct: p.missingPct,
              distinctCount: p.distinctCount,
              type: p.type,
            })),
            // The caption rows the parser found above the header are where a file states what it
            // actually contains — which is what the filename is checked against.
            internalLabels: [...table.preamble, ...table.headers],
          }),
        );
      }

      await prisma.sourceFile.update({
        where: { id: file.id },
        data: { extractionStatus: 'COMPLETED', parseError: null },
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The file could not be parsed.';
      await prisma.sourceFile.update({
        where: { id: file.id },
        data: { extractionStatus: 'FAILED', parseError: message.slice(0, 500) },
      });
      notes.push(`${file.originalName}: ${message}`);
    }
  }

  if (!anyParsed) {
    await prisma.datasetVersion.update({
      where: { id: datasetVersionId },
      data: { status: 'FAILED', parseReport: { notes } },
    });
    return {
      datasetVersionId,
      status: 'FAILED',
      rowCount: 0,
      fieldCount: 0,
      blockingFindings: 0,
      warningFindings: 0,
      qualityScore: 0,
      notes,
    };
  }

  // ── Sensitive-field detection. Anything flagged is excluded until a person says otherwise. ──
  await prisma.datasetVersion.update({
    where: { id: datasetVersionId },
    data: { status: 'DETECTING_SENSITIVE' },
  });

  await prisma.datasetField.deleteMany({ where: { datasetVersionId } });
  await prisma.datasetField.createMany({
    data: allProfiles.map(({ profile, values }) => {
      const verdict = classifyField(profile.sourceName, values);
      return {
        datasetVersionId,
        name: profile.name,
        sourceName: profile.sourceName,
        type: profile.type,
        typeConfidence: profile.typeConfidence,
        scalePoints: profile.scalePoints,
        missingCount: profile.missingCount,
        missingPct: profile.missingPct,
        outlierCount: profile.outlierCount,
        distinctCount: profile.distinctCount,
        sensitivity: verdict.sensitivity,
        sensitivityReason: verdict.reason,
        // The default that matters: flagged fields start excluded.
        excluded: verdict.sensitivity !== 'NONE',
        profile: {
          topValues: profile.topValues,
          numeric: profile.numeric,
          notes: profile.notes,
          detectionSignal: verdict.signal,
        },
      };
    }),
  });

  await prisma.evidenceChunk.deleteMany({ where: { datasetVersionId } });
  if (chunkRows.length > 0) {
    await prisma.evidenceChunk.createMany({
      data: chunkRows.map((c) => ({ ...c, datasetVersionId })),
    });
  }

  await prisma.integrityFinding.deleteMany({ where: { datasetVersionId } });
  if (findings.length > 0) {
    await prisma.integrityFinding.createMany({
      data: findings.map((f) => ({
        datasetVersionId,
        check: f.check,
        severity: f.severity,
        message: f.message,
        detail: (f.detail ?? undefined) as object | undefined,
      })),
    });
  }

  const blockingFindings = findings.filter((f) => f.severity === 'blocking').length;
  const warningFindings = findings.filter((f) => f.severity === 'warning').length;

  const governance = await prisma.governanceRecord.findUnique({ where: { datasetVersionId } });
  const confidentTypes = allProfiles.filter((p) => p.profile.typeConfidence >= 0.75).length;
  const { total, components } = scoreQuality({
    fields: allProfiles.map((p) => ({
      missingPct: p.profile.missingPct,
      type: p.profile.type,
      typeConfidence: p.profile.typeConfidence,
    })),
    rowCount: totalRows,
    collectionEnd: governance?.collectionEnd ?? null,
    hasGovernance: Boolean(governance),
    documentedFieldShare: allProfiles.length === 0 ? 0 : confidentTypes / allProfiles.length,
    blockingFindings,
    warningFindings,
  });

  await prisma.qualityComponent.deleteMany({ where: { datasetVersionId } });
  await prisma.qualityComponent.createMany({
    data: components.map((c) => ({ ...c, datasetVersionId })),
  });

  const status = notes.some((n) => n.includes('could not be')) ? 'PARTIALLY_IMPORTED' : 'READY_FOR_REVIEW';

  await prisma.datasetVersion.update({
    where: { id: datasetVersionId },
    data: {
      status,
      checksum: hasher.digest('hex'),
      rowCount: totalRows,
      cellCount: totalCells,
      qualityScore: total,
      parseReport: { notes, fieldCount: allProfiles.length, findingCount: findings.length },
    },
  });

  return {
    datasetVersionId,
    status,
    rowCount: totalRows,
    fieldCount: allProfiles.length,
    blockingFindings,
    warningFindings,
    qualityScore: total,
    notes,
  };
}

/**
 * Whether a dataset version may be used in a run.
 *
 * Four conditions, each of which has to be true for a separate reason. The function returns every
 * unmet one rather than the first, so a user fixes them in one pass instead of discovering them
 * one at a time.
 */
export interface UsabilityVerdict {
  usable: boolean;
  blockers: string[];
}

export async function assessUsability(datasetVersionId: string): Promise<UsabilityVerdict> {
  const version = await prisma.datasetVersion.findUnique({
    where: { id: datasetVersionId },
    include: { governance: true, integrity: true, fields: true },
  });
  if (!version) return { usable: false, blockers: ['This dataset version no longer exists.'] };

  const blockers: string[] = [];

  if (version.status !== 'IMPORTED' && version.status !== 'READY_FOR_REVIEW') {
    blockers.push(`Ingestion is at "${version.status.toLowerCase().replace(/_/g, ' ')}", not finished.`);
  }

  const unacknowledgedBlocking = version.integrity.filter(
    (f) => f.severity === 'blocking' && !f.acknowledgedAt,
  );
  for (const f of unacknowledgedBlocking) {
    blockers.push(`Unresolved blocking finding: ${f.message}`);
  }

  const unacknowledgedWarnings = version.integrity.filter(
    (f) => f.severity === 'warning' && !f.acknowledgedAt,
  );
  if (unacknowledgedWarnings.length > 0) {
    blockers.push(
      `${unacknowledgedWarnings.length} warning finding(s) have not been acknowledged by anyone.`,
    );
  }

  if (!version.governance) {
    blockers.push('No governance record: the source, methodology and lawful basis are unstated.');
  } else {
    if (!version.governance.sensitiveConfirmed) {
      blockers.push('Field sensitivity has not been reviewed and confirmed.');
    }
    if (!version.governance.allowModelProcessing) {
      blockers.push(
        'Model processing has not been permitted for this data. Until it is, no field from this ' +
          'dataset may be placed in a model prompt.',
      );
    }
    if (version.governance.expiresAt && version.governance.expiresAt.getTime() < Date.now()) {
      blockers.push('The retention period recorded for this data has expired.');
    }
  }

  const includedSensitive = version.fields.filter(
    (f) => f.sensitivity !== 'NONE' && !f.excluded && !f.inclusionJustification,
  );
  if (includedSensitive.length > 0) {
    blockers.push(
      `${includedSensitive.length} sensitive field(s) are included without a written justification.`,
    );
  }

  return { usable: blockers.length === 0, blockers };
}
