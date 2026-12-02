/**
 * Who argues in a debate (server only): half of the panel — the ticked, approved personas — rounded
 * up, never fewer than two, chosen as the personas most relevant to the hypothesis.
 *
 * The model ranks every panel persona by relevance with a reason; code takes the top half, so the
 * model cannot change how many argue. If the ranking fails or is thin, personas of a focus segment
 * come first, then by weight. The outcome is stored on the debate and shown with the reasons.
 */
import { z } from 'zod';
import { callModel } from '@/model/client';
import { deriveSeed } from '@/model/provider';
import { wrapUntrusted } from '@/model/context';
import { list, text } from './insightSchemas';
import { debatePanelSize } from '@/roundtable/panel';

export const PANEL_PROMPT_VERSION = '1.0.0';

export interface RankablePersona {
  id: string;
  name: string;
  /** One line describing the persona's market, segment and person. */
  line: string;
  focus: boolean;
  weight: number;
}

export interface DebatePanel {
  size: number;
  method: 'model' | 'fallback' | 'all';
  ranked: { personaId: string; name: string; reason: string; chosen: boolean }[];
}

const Ranking = z.object({ ranking: list(z.object({ ref: text(12), reason: text(240) }), 120) });

/** The order to fall back on: focus segments first, then weight, then name. */
export function fallbackOrder<P extends RankablePersona>(personas: P[]): P[] {
  return [...personas].sort((a, b) => Number(b.focus) - Number(a.focus) || b.weight - a.weight || a.name.localeCompare(b.name));
}

/** Take the top `size` of a ranking by ref (P1…), filling from the fallback order. */
export function chooseFromRanking<P extends RankablePersona>(personas: P[], refs: { ref: string; reason: string }[], size: number): { order: P[]; reasons: Map<string, string>; used: boolean } {
  const byRef = new Map(personas.map((p, i) => [`P${i + 1}`, p]));
  const order: P[] = [];
  const reasons = new Map<string, string>();
  for (const r of refs) {
    const p = byRef.get(r.ref.trim().toUpperCase());
    if (p && !order.includes(p)) {
      order.push(p);
      reasons.set(p.id, r.reason);
    }
  }
  const used = order.length >= Math.min(size, personas.length);
  for (const p of fallbackOrder(personas)) if (!order.includes(p)) order.push(p);
  return { order, reasons, used };
}

export async function chooseDebatePanel(input: {
  debateId: string;
  motion: string;
  personas: RankablePersona[];
  language: 'en' | 'zh';
  seed: number;
  budgetCapUsd: number;
}): Promise<DebatePanel> {
  const all = input.personas;
  const size = debatePanelSize(all.length);
  const zh = input.language === 'zh';
  if (all.length <= size) {
    return { size, method: 'all', ranked: fallbackOrder(all).map((p) => ({ personaId: p.id, name: p.name, reason: zh ? '小组人数较少，全部参与。' : 'The panel is small enough for everyone to argue.', chosen: true })) };
  }
  const r = await callModel({
    debateId: input.debateId,
    stage: 'DEBATE_PANEL',
    personaKey: 'selector',
    system: [
      'You choose who argues in a structured debate among simulated consumer personas.',
      'Rank EVERY persona listed from most to least relevant to the hypothesis: a persona is relevant when its market, segment,',
      'life stage and decision logic make it a plausible buyer, user or influencer for what the hypothesis is about, and when its',
      'view would test the hypothesis (include likely dissenters, not only supporters). Give a one-sentence reason for each.',
      zh ? 'Write every reason in Simplified Chinese.' : 'Write every reason in English.',
      'Reply with a single JSON object in the shape you are given. No prose outside it.',
    ].join('\n'),
    messages: [{
      role: 'user',
      content: [
        wrapUntrusted('debate motion', input.motion),
        '',
        'Personas (ref | description):',
        ...all.map((p, i) => `P${i + 1} | ${p.name} | ${p.line}`),
        `REFS: ${all.map((_, i) => `P${i + 1}`).join(' | ')}`,
        '',
        'Respond with JSON: { "ranking": [{ "ref": string, "reason": string }] } — every ref once, most relevant first.',
      ].join('\n'),
    }],
    schemaName: 'debate_panel',
    schema: Ranking,
    seed: deriveSeed(input.seed, 'panel', input.debateId),
    budgetCapUsd: input.budgetCapUsd,
    promptTemplate: 'debate.panel',
    promptVersion: PANEL_PROMPT_VERSION,
  });
  const { order, reasons, used } = chooseFromRanking(all, r.ok && r.value ? r.value.ranking : [], size);
  const fallbackReason = (p: RankablePersona) => (p.focus ? (zh ? '属于重点细分人群。' : 'In a focus segment.') : zh ? '按细分人群权重排序。' : 'Ranked by segment weight.');
  return {
    size,
    method: used ? 'model' : 'fallback',
    ranked: order.map((p, i) => ({ personaId: p.id, name: p.name, reason: (used && reasons.get(p.id)) || fallbackReason(p), chosen: i < size })),
  };
}
