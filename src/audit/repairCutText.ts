/**
 * Repair text that was stored cut off mid-word (server only).
 *
 * The cut-off words cannot be recovered (the rest of the text was discarded when it was written), so
 * the repair does the only honest thing left: it ends each cut string on its last whole word or
 * sentence and adds "…", so a card reads "…makes the weekend drive feel…" and not "…drive feel mo".
 *
 * Deliberately narrow. It touches only the places the scan (`./truncatedText.ts`) found cut at a cap with
 * high confidence, each at the cap it was cut at, and only strings exactly that long with no ending;
 * anything else is left alone. It is safe to run twice (a repaired string ends in "…", which no longer
 * looks cut), each row is written only if it is unchanged since it was read, and the default is a dry
 * run that writes nothing. Output is counts, never text.
 */
import { prisma } from '@/lib/prisma';
import { recordAudit } from '@/lib/audit';
import { clip, looksCut } from '@/lib/text';

export interface RepairTarget {
  table: 'PersonaVersion' | 'RoundtableAnswer' | 'Roundtable';
  column: 'profile' | 'summary';
  /** Position inside the JSON column; [] is every item of an array. */
  path: string;
  /** The cap the text was cut at when it was stored. */
  cap: number;
}

export const REPAIR_TARGETS: readonly RepairTarget[] = [
  { table: 'PersonaVersion', column: 'profile', path: 'identity.lifeStage', cap: 80 },
  { table: 'PersonaVersion', column: 'profile', path: 'identity.oneLiner', cap: 200 },
  { table: 'PersonaVersion', column: 'profile', path: 'identity.occupation', cap: 80 },
  { table: 'PersonaVersion', column: 'profile', path: 'identity.drivers[].factor', cap: 40 },
  { table: 'RoundtableAnswer', column: 'profile', path: 'mindset[].value', cap: 60 },
  { table: 'Roundtable', column: 'summary', path: 'comms.byMarket[].channels[]', cap: 80 },
];

/** End a cut string on a whole sentence or word, with an ellipsis; anything not cut at `cap` is returned as it is. */
export function endCut(s: string, cap: number): string {
  return looksCut(s, new Set([cap])) ? clip(s, s.length - 1) : s;
}

function segments(path: string): string[] {
  return path.split('.').flatMap((p) => (p.endsWith('[]') ? [p.slice(0, -2), '[]'] : [p]));
}

function walk(node: unknown, segs: string[], i: number, cap: number): number {
  const seg = segs[i]!;
  const last = i === segs.length - 1;
  if (seg === '[]') {
    if (!Array.isArray(node)) return 0;
    let n = 0;
    node.forEach((child, idx) => {
      if (last) {
        if (typeof child !== 'string') return;
        const fixed = endCut(child, cap);
        if (fixed !== child) { node[idx] = fixed; n += 1; }
      } else n += walk(child, segs, i + 1, cap);
    });
    return n;
  }
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return 0;
  const obj = node as Record<string, unknown>;
  if (!last) return walk(obj[seg], segs, i + 1, cap);
  const v = obj[seg];
  if (typeof v !== 'string') return 0;
  const fixed = endCut(v, cap);
  if (fixed === v) return 0;
  obj[seg] = fixed;
  return 1;
}

/** A repaired copy of a JSON value, and how many strings were repaired. The input is not changed. */
export function repairJson(value: unknown, path: string, cap: number): { value: unknown; changed: number } {
  const copy = structuredClone(value);
  return { value: copy, changed: walk(copy, segments(path), 0, cap) };
}

export interface RepairResult extends RepairTarget {
  /** Strings that were (or, in a dry run, would be) repaired. */
  strings: number;
}

export interface RepairRun {
  apply: boolean;
  results: RepairResult[];
  /** Rows holding at least one cut string (what a dry run would change). */
  rowsAffected: number;
  /** Rows actually written (always 0 in a dry run). */
  rowsChanged: number;
  /** Rows left alone because they changed while the repair ran. */
  skipped: number;
}

const PAGE = 500;

export async function repairCutText(opts: { apply?: boolean } = {}): Promise<RepairRun> {
  const apply = opts.apply === true;
  const results = new Map<RepairTarget, RepairResult>(REPAIR_TARGETS.map((t) => [t, { ...t, strings: 0 }]));
  let rowsAffected = 0;
  let rowsChanged = 0;
  let skipped = 0;

  const groups = new Map<string, RepairTarget[]>();
  for (const t of REPAIR_TARGETS) groups.set(`${t.table}\u0000${t.column}`, [...(groups.get(`${t.table}\u0000${t.column}`) ?? []), t]);

  for (const [key, targets] of groups) {
    const [table, column] = key.split('\u0000') as [string, string];
    let after = '';
    for (;;) {
      // Names come from REPAIR_TARGETS above, never from input. Rows are read in id order, a page at a time.
      const rows = await prisma.$queryRawUnsafe<{ id: string; v: unknown }[]>(
        `SELECT "id", "${column}" AS v FROM "${table}" WHERE "${column}" IS NOT NULL AND "id" > $1 ORDER BY "id" LIMIT ${PAGE}`,
        after,
      );
      if (rows.length === 0) break;
      for (const row of rows) {
        let value: unknown = row.v;
        let changed = 0;
        for (const t of targets) {
          const r = repairJson(value, t.path, t.cap);
          value = r.value;
          changed += r.changed;
          results.get(t)!.strings += r.changed;
        }
        if (changed === 0) continue;
        rowsAffected += 1;
        if (!apply) continue;
        // Write only if the row is unchanged since it was read.
        const n = await prisma.$executeRawUnsafe(
          `UPDATE "${table}" SET "${column}" = $1::jsonb WHERE "id" = $2 AND "${column}" = $3::jsonb`,
          JSON.stringify(value),
          row.id,
          JSON.stringify(row.v),
        );
        if (n === 1) rowsChanged += 1;
        else skipped += 1;
      }
      after = rows[rows.length - 1]!.id;
      if (rows.length < PAGE) break;
    }
  }

  const run: RepairRun = { apply, results: [...results.values()], rowsAffected, rowsChanged, skipped };
  if (apply && rowsChanged > 0) {
    await recordAudit({
      action: 'data.text_repaired',
      targetType: 'system',
      reason: `Text cut off mid-word was ended on a whole word with an ellipsis: ${rowsChanged} rows, ${run.results.reduce((t, r) => t + r.strings, 0)} strings`,
      afterValue: { results: run.results.map(({ table, column, path, cap, strings }) => ({ table, column, path, cap, strings })), rowsAffected, rowsChanged, skipped },
    });
  }
  return run;
}
