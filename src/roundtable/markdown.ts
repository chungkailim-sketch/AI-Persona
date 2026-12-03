/** A roundtable as Markdown, for download: the question, the summary, openness by market, and every answer. */
import { roundtableView, type ScoredCategory } from './engine';
import { band, BAND_LABEL } from './marketIndex';
import type { RoundtableSummary } from './schemas';

type Answer = {
  personaId: string;
  market: string;
  tier: number;
  ok: boolean;
  overall: number | null;
  quote: string | null;
  scores: unknown;
  conditions: string[];
  barriers: string[];
  stance: string | null;
  argument: string | null;
};
const STANCE: Record<string, string> = { support: 'Supports', oppose: 'Opposes', undecided: 'Undecided' };

export function roundtableMarkdown(
  rt: { question: string; categories: string[]; hypothesis: string | null; createdAt: Date; isMock: boolean; summary: unknown; answers: Answer[] },
  projectName: string,
  names: Map<string, string>,
): string {
  const ok = rt.answers.filter((a) => a.ok).map((a) => ({ ...a, scores: (a.scores ?? []) as ScoredCategory[] }));
  const view = roundtableView(rt.categories, ok);
  const s = (rt.summary ?? null) as RoundtableSummary | null;
  const cell = (n: number | undefined) => (n === undefined ? '—' : String(Math.round(n)));
  const out: string[] = [
    `# ${rt.question}`,
    '',
    `*${projectName} · roundtable · ${rt.createdAt.toISOString().slice(0, 10)} · ${ok.length} persona(s) answered · RF AI Persona${rt.isMock ? ' · mock provider: placeholder text' : ''}*`,
    '',
    `**Categories:** ${rt.categories.join(', ')}`,
    '',
  ];
  if (rt.hypothesis) out.push(`**Hypothesis:** ${rt.hypothesis}`, '', `Positions, given alone: ${(['support', 'oppose', 'undecided'] as const).map((k) => `${STANCE[k]} ${ok.filter((a) => a.stance === k).length}`).join(' · ')}`, '');
  if (s) {
    if (s.consensus) out.push('## Consensus', '', s.consensus, '');
    if (s.takeaways.length) out.push('## Key takeaways', '', ...s.takeaways.map((t) => `- ${t}`), '');
    if (s.comms.headline || s.comms.pillars.length) {
      out.push('## Communications recommendation', '', s.comms.headline, '');
      for (const p of s.comms.pillars) out.push(`- **${p.title}** — ${p.detail}`);
      for (const m of s.comms.byMarket) out.push(`- **${m.market}:** ${m.message}${m.channels.length ? ` (${m.channels.join(', ')})` : ''}`);
      out.push('');
    }
  }
  out.push('## Openness by market and category (0–100)', '', `| Market | Overall | ${rt.categories.join(' | ')} |`, `| --- | --- | ${rt.categories.map(() => '---').join(' | ')} |`);
  for (const m of view.markets) out.push(`| ${m.market} | ${Math.round(m.overall)} | ${rt.categories.map((c) => cell(m.categories[c])).join(' | ')} |`);
  out.push('', '## Answers', '');
  for (const a of [...ok].sort((x, y) => x.market.localeCompare(y.market) || x.tier - y.tier)) {
    const o = Math.round(a.overall ?? 0);
    out.push(`### ${names.get(a.personaId) ?? 'Persona'} · ${a.market} — ${o} (${BAND_LABEL[band(o)]})`, '', `> ${a.quote ?? ''}`, '');
    if (a.stance && a.argument) out.push(`**${STANCE[a.stance] ?? a.stance} the hypothesis:** ${a.argument}`, '');
    for (const sc of a.scores) out.push(`- ${sc.category}: ${sc.score} — ${sc.reason}`);
    if (a.conditions.length) out.push('', `Would try if: ${a.conditions.join('; ')}`);
    if (a.barriers.length) out.push(`Held back by: ${a.barriers.join('; ')}`);
    out.push('');
  }
  out.push('---', '', 'Personas are illustrative, simulated from published survey statistics. Treat the results as hypotheses to test in market.');
  return out.join('\n');
}
