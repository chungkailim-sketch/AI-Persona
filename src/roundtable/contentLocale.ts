/**
 * The roundtable and the debate in both languages (server only).
 *
 * Each runs once, in the language chosen when it was started. When it completes, every piece of
 * model-written text — quotes, reasons, arguments, the summary, the verdict — is translated into the
 * other language once and stored (ContentTranslation, keyed by target language and a hash of the
 * text). Numbers, stances, evidence ids and persona names are never translated, so both languages
 * show the same results. The page registers the stored pairs and the language switch swaps them.
 */
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { env } from '@/lib/env';
import { enqueue } from '@/queue/queue';
import { callModel } from '@/model/client';
import { deriveSeed } from '@/model/provider';
import { list, text } from '@/debate/insightSchemas';
import { clean, hash } from './reportLocale';

export type ContentLang = 'en' | 'zh';
export type ContentOwner = { kind: 'roundtable' | 'debate'; id: string };

const PROMPT_VERSION = '1.0.0';
const BATCH = 50;
const NAME: Record<ContentLang, string> = { en: 'English', zh: 'Simplified Chinese' };
// Keys whose values are identifiers, codes or names, never prose to translate.
const SKIP_KEYS = new Set(['id', 'personaId', 'agentKey', 'key', 'respondTo', 'url', 'evidenceIds', 'strongestEvidenceIds', 'statId', 'keyStatIds', 'ref', 'stance', 'answer', 'basis', 'severity', 'phase', 'kind', 'method', 'mode', 'name', 'source', 'year', 'error']);

export const otherLang = (l: string | null | undefined): ContentLang => (l === 'zh' ? 'en' : 'zh');

/** Every prose string in a value, walking objects and arrays. */
export function proseOf(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) proseOf(v, out);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (!SKIP_KEYS.has(k)) proseOf(v, out);
  return out;
}

/** The text of a roundtable worth translating. */
export async function roundtableProse(id: string): Promise<string[]> {
  const rt = await prisma.roundtable.findUnique({ where: { id }, include: { answers: true } });
  if (!rt) return [];
  return clean([
    rt.question,
    rt.hypothesis,
    ...rt.categories,
    ...proseOf(rt.summary),
    ...proseOf(rt.selection),
    ...rt.answers.flatMap((a) => [a.quote, a.argument, ...a.conditions, ...a.barriers, ...proseOf(a.scores), ...proseOf(a.profile)]),
  ]);
}

/** The text of a debate worth translating: the transcript, the verdict and who was chosen and why. */
export async function debateProse(id: string): Promise<string[]> {
  const d = await prisma.debate.findUnique({ where: { id }, include: { turns: true, artifacts: { where: { status: 'COMPLETED' } } } });
  if (!d) return [];
  return clean([
    d.topic,
    d.hypothesis,
    ...proseOf(d.selection),
    ...d.turns.flatMap((t) => [t.agentRole, ...proseOf(t.content)]),
    ...proseOf(d.conclusion),
    ...d.artifacts.flatMap((a) => proseOf(a.content)),
  ]);
}

/** Stored translations into `target` for these strings, and what is still missing. */
export async function contentTranslations(target: ContentLang, strings: string[]): Promise<{ entries: Record<string, string>; missing: string[] }> {
  const entries: Record<string, string> = {};
  for (let i = 0; i < strings.length; i += 500) {
    const part = strings.slice(i, i + 500);
    const rows = await prisma.contentTranslation.findMany({ where: { lang: target, sourceHash: { in: part.map(hash) } }, select: { source: true, text: true } });
    for (const r of rows) entries[r.source] = r.text;
  }
  return { entries, missing: strings.filter((s) => entries[s] === undefined) };
}

/** What a page needs to show a roundtable or debate in the other language. */
export async function translationsFor(owner: ContentOwner, sourceLang: string | null | undefined) {
  const target = otherLang(sourceLang);
  const strings = owner.kind === 'roundtable' ? await roundtableProse(owner.id) : await debateProse(owner.id);
  const { entries, missing } = await contentTranslations(target, strings);
  const pending = await translationPending(owner);
  return { source: (sourceLang === 'zh' ? 'zh' : 'en') as ContentLang, target, entries, missing: missing.length, pending };
}

async function translationPending(owner: ContentOwner): Promise<boolean> {
  const job = await prisma.job.findFirst({
    where: { kind: 'content_translate', status: { in: ['PENDING', 'CLAIMED', 'RUNNING'] }, AND: [{ input: { path: ['kind'], equals: owner.kind } }, { input: { path: ['id'], equals: owner.id } }] },
    select: { id: true },
  });
  return Boolean(job);
}

/** Queue the translation into the other language; a no-op while one is already queued. */
export async function requestContentTranslation(owner: ContentOwner, sourceLang: string | null | undefined): Promise<void> {
  if (await translationPending(owner)) return;
  await enqueue({ kind: 'content_translate', input: { kind: owner.kind, id: owner.id, target: otherLang(sourceLang) }, maxAttempts: 2 });
}

const Translated = z.object({ items: list(z.object({ id: text(10), text: text(6000) }), BATCH + 10) });

export async function executeContentTranslation(input: { kind?: string; id?: string; target?: string }): Promise<{ translated: number; failed: number }> {
  if (!input.id || (input.kind !== 'roundtable' && input.kind !== 'debate')) throw new Error('Job input does not name a roundtable or debate.');
  const target: ContentLang = input.target === 'en' ? 'en' : 'zh';
  const strings = input.kind === 'roundtable' ? await roundtableProse(input.id) : await debateProse(input.id);
  const { missing: todo } = await contentTranslations(target, strings);
  const language = NAME[target];
  let translated = 0;
  let failed = 0;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const res = await callModel({
      ...(input.kind === 'roundtable' ? { roundtableId: input.id } : { debateId: input.id }),
      stage: 'CONTENT_TRANSLATION',
      personaKey: 'translator',
      system: [
        `You translate the written output of a simulated consumer roundtable and a structured debate into ${language}.`,
        'Each item is one piece of text: a persona\'s quote, a reason, an argument, a takeaway, a verdict, a label.',
        'Rules:',
        `1. Translate every item fully and naturally, as a professional market researcher writing in ${language} would. Keep the meaning, tone, hedging and every number exactly.`,
        '2. Keep personal names, brand names, product names and units as they are. Keep evidence ids (E4, W2, Q1) and agent keys (P3) exactly.',
        `3. Translate market and country names into their standard ${language} names.`,
        '4. Keep short labels short; keep symbols (·, %, ≥, →, “ ”) where they are.',
        `5. An item already in ${language} is returned unchanged.`,
        '6. Reply with a single JSON object { "items": [{ "id": string, "text": string }] } with one entry per id. No prose outside it.',
      ].join('\n'),
      messages: [{ role: 'user', content: [`LANGUAGE: ${language}`, 'ITEMS:', ...batch.map((s, j) => `T${j + 1}: ${JSON.stringify(s)}`), `IDS: ${batch.map((_, j) => `T${j + 1}`).join(' | ')}`].join('\n') }],
      schemaName: 'content_translation',
      schema: Translated,
      seed: deriveSeed(1, 'content_translation', `${input.id}:${target}:${i}`),
      budgetCapUsd: env().AI_RUN_BUDGET_USD,
      maxTokens: 16000,
      promptTemplate: 'content.translation',
      promptVersion: PROMPT_VERSION,
    });
    if (!res.ok || !res.value) {
      failed += batch.length;
      continue;
    }
    for (const item of res.value.items) {
      const source = batch[Number(item.id.replace(/\D/g, '')) - 1];
      if (!source || !item.text) continue;
      await prisma.contentTranslation.upsert({
        where: { lang_sourceHash: { lang: target, sourceHash: hash(source) } },
        create: { lang: target, sourceHash: hash(source), source, text: item.text },
        update: { text: item.text },
      });
      translated++;
    }
  }
  return { translated, failed };
}
