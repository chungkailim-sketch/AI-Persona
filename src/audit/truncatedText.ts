/**
 * Find text that was cut off mid-word and stored that way (server only, read-only).
 *
 * Before the fix in `src/lib/text.ts`, a length cap was a blind `slice`: the text stopped at exactly the
 * cap, wherever that fell ("…makes the weekend drive feel mo"), and the rest was discarded for good.
 * Such text is recognisable by its length — exactly one of the caps in use — and by having no ending.
 *
 * A short string can be exactly a cap long by chance ("Go-to-market tactics" is 20 characters), so a
 * place is reported as "likely" only when cut-looking strings pile up at the cap: at least three
 * distinct ones, and far more at that length than at the lengths either side of it, which is what a
 * cut leaves and natural text does not. A single cut-looking string of 70 characters or more is
 * reported as "possible"; shorter ones, with no pile-up, are not reported.
 *
 * The scan reads every text and JSON column of the application's own tables, apart from those that
 * hold credentials, events, logs or raw uploaded data, walks every string in them, and reports how many
 * look cut, grouped by table, column, position in the JSON and length. It reports counts, paths, lengths
 * and one row id to look at; the text itself is not returned unless `showTail` is asked for (a local
 * check), so the output is safe to read from production logs.
 */
import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { KNOWN_CUT_LENGTHS, looksCut } from '@/lib/text';
// Importing the schemas registers every cap in use with KNOWN_CUT_LENGTHS.
import '@/roundtable/schemas';
import '@/debate/schemas';
import '@/debate/insightSchemas';
import '@/geo/schemas';

/** Caps set outside the shared schema helper: creative briefs (900), and the slices fixed in this change. */
const OTHER_CAPS = [120, 200, 300, 420, 900, 2000, 4000];

/** Tables that hold credentials, events, logs or raw uploaded data rather than written text. */
const SKIP_TABLES = new Set([
  '_prisma_migrations', 'Session', 'OtpChallenge', 'AuditEvent', 'TelemetryEvent', 'AnalyticsEvent', 'ModelCall', 'Job', 'User',
  'ApprovedDomain', 'FeatureFlag', 'ModelSetting', 'PromptTemplate', 'RetentionPolicy', 'Headshot', 'Notification', 'ReportExport',
  'SourceFile', 'StructuredTable', 'EvidenceChunk', 'PopulationSample', 'Dataset', 'DatasetField', 'DatasetVersion', 'ProjectDataset',
  'IntegrityFinding', 'QualityComponent', 'ProjectMember', 'Workspace',
]);
const SKIP_COLUMNS = /hash|token|salt|secret|password|email|checksum|storagekey|mime|filename/i;
const MAX_DEPTH = 14;

export interface CutFinding {
  table: string;
  column: string;
  /** Position inside a JSON column; array positions are shown as []. Empty for a plain text column. */
  path: string;
  /** The cap the text is cut at. */
  length: number;
  /** Rows holding a cut string here, and how many different strings that is. */
  count: number;
  distinct: number;
  confidence: 'likely' | 'possible';
  /** One row to look at. */
  sampleId: string | null;
  /** The last characters of one example. Only when asked for (never from production logs). */
  tail?: string;
}

export interface CutScan {
  findings: CutFinding[];
  scanned: { columns: number; rows: number; strings: number };
}

function visit(v: unknown, path: string, depth: number, fn: (s: string, path: string) => void): void {
  if (typeof v === 'string') fn(v, path);
  else if (depth >= MAX_DEPTH || v === null || typeof v !== 'object') return;
  else if (Array.isArray(v)) for (const x of v) visit(x, `${path}[]`, depth + 1, fn);
  else for (const [k, x] of Object.entries(v as Record<string, unknown>)) visit(x, path ? `${path}.${k}` : k, depth + 1, fn);
}

/** Every cut-looking string in a value, with where in the value it was. Exported for tests. */
export function cutStringsIn(value: unknown, limits: ReadonlySet<number> = KNOWN_CUT_LENGTHS): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  visit(value, '', 0, (s, path) => {
    if (looksCut(s, limits)) out.push({ path, text: s });
  });
  return out;
}

interface PathStats {
  /** Distinct strings seen at the lengths that matter (a cap, and one either side), by length. */
  byLen: Map<number, Set<string>>;
  cut: Map<number, { rows: number; distinct: Set<string>; sampleId: string | null; tail?: string }>;
}

const fingerprint = (s: string) => createHash('sha1').update(s).digest('base64').slice(0, 12);
const MIN_POSSIBLE = 70;

/** Decide, from what was seen at each path, which places really look cut. Exported for tests. */
export function judge(paths: Map<string, PathStats>): CutFinding[] {
  const out: CutFinding[] = [];
  for (const [key, st] of paths) {
    const [table, column, path] = key.split('\u0000') as [string, string, string];
    for (const [length, c] of st.cut) {
      const atCap = st.byLen.get(length)?.size ?? 0;
      const around = ((st.byLen.get(length - 1)?.size ?? 0) + (st.byLen.get(length + 1)?.size ?? 0)) / 2;
      const likely = c.distinct.size >= 3 && atCap >= 3 * around + 2;
      if (!likely && length < MIN_POSSIBLE) continue;
      out.push({ table, column, path, length, count: c.rows, distinct: c.distinct.size, confidence: likely ? 'likely' : 'possible', sampleId: c.sampleId, ...(c.tail ? { tail: c.tail } : {}) });
    }
  }
  return out.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'likely' ? -1 : 1) || b.count - a.count || a.table.localeCompare(b.table));
}

export async function scanForCutText(opts: { maxRowsPerColumn?: number; showTail?: boolean } = {}): Promise<CutScan> {
  const limits = new Set<number>([...KNOWN_CUT_LENGTHS, ...OTHER_CAPS]);
  // Only strings at a cap, or one either side of it, can tell a cut from a coincidence.
  const matters = new Set<number>();
  for (const l of limits) if (l >= 20) [l - 1, l, l + 1].forEach((n) => matters.add(n));
  const cap = opts.maxRowsPerColumn ?? 100_000;
  const columns = await prisma.$queryRawUnsafe<{ t: string; c: string }[]>(
    `SELECT table_name AS t, column_name AS c FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'jsonb', 'json') ORDER BY 1, 2`,
  );
  const hasId = new Set((await prisma.$queryRawUnsafe<{ t: string }[]>(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'id'`)).map((r) => r.t));

  const paths = new Map<string, PathStats>();
  const scanned = { columns: 0, rows: 0, strings: 0 };
  for (const { t, c } of columns) {
    if (SKIP_TABLES.has(t) || SKIP_COLUMNS.test(c) || c === 'id' || /Id$/.test(c)) continue;
    // Table and column names come from the database's own catalogue, and are quoted.
    const rows = await prisma.$queryRawUnsafe<{ ref: string | null; v: unknown }[]>(
      `SELECT ${hasId.has(t) ? '"id"::text' : 'NULL'} AS ref, "${c}" AS v FROM "${t}" WHERE "${c}" IS NOT NULL LIMIT ${cap}`,
    );
    scanned.columns += 1;
    scanned.rows += rows.length;
    for (const row of rows) {
      visit(row.v, '', 0, (s, path) => {
        scanned.strings += 1;
        if (!matters.has(s.length)) return;
        const key = `${t}\u0000${c}\u0000${path}`;
        const st = paths.get(key) ?? { byLen: new Map(), cut: new Map() };
        paths.set(key, st);
        const fp = fingerprint(s);
        (st.byLen.get(s.length) ?? st.byLen.set(s.length, new Set()).get(s.length)!).add(fp);
        if (!looksCut(s, limits)) return;
        const hit = st.cut.get(s.length) ?? { rows: 0, distinct: new Set<string>(), sampleId: row.ref, ...(opts.showTail ? { tail: s.slice(-30) } : {}) };
        hit.rows += 1;
        hit.distinct.add(fp);
        st.cut.set(s.length, hit);
      });
    }
  }
  return { findings: judge(paths), scanned };
}
