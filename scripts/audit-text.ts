/**
 * `npm run audit:text` — find text that was cut off mid-word and stored that way (read-only).
 *
 *   npm run audit:text            counts by table, column, position and length
 *   npm run audit:text -- --show  also the last 30 characters of one example of each (local use only)
 *
 * See src/audit/truncatedText.ts for what counts as cut, and what is not scanned.
 */
import { scanForCutText } from '@/audit/truncatedText';
import { prisma } from '@/lib/prisma';

async function main() {
  const showTail = process.argv.includes('--show');
  const { findings, scanned } = await scanForCutText({ showTail });
  console.log(`Scanned ${scanned.strings} strings in ${scanned.rows} rows across ${scanned.columns} columns.`);
  if (findings.length === 0) {
    console.log('No text found cut at a length cap.');
  } else {
    console.log(`${findings.length} places with text that looks cut off (likely = a pile-up of cut strings at one length; possible = one long string with no ending):\n`);
    for (const f of findings) {
      console.log(`${f.confidence.padEnd(8)} ${String(f.count).padStart(5)} rows / ${String(f.distinct).padStart(4)} texts  ${f.table}.${f.column}${f.path ? `  ${f.path}` : ''}  (${f.length} chars)  e.g. row ${f.sampleId ?? '-'}${f.tail ? `  …${f.tail}` : ''}`);
    }
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
