/**
 * The shapes of what the cast and the roundtable produce. Lenient in the same way as the debate
 * insights: an answer that runs long or writes "72%" for 72 is trimmed and normalised, not refused.
 */
import { z } from 'zod';
import { list, strings, text, toText } from '@/debate/insightSchemas';
import { DEBATE_STANCES, type DebateStance } from '@/debate/schemas';

/** A 0–100 score from whatever the model wrote ("72", "72%", 72.4). Unreadable → null. */
const score = z.preprocess((v) => {
  const n = typeof v === 'string' ? Number(v.replace(/[%\s]/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : null;
}, z.number().nullable());

const age = z.preprocess((v) => {
  const n = typeof v === 'string' ? parseInt(v, 10) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(85, Math.max(18, n))) : 35;
}, z.number());

/**
 * The illustrative identity written onto a cast card. The caps are generous margins over what the
 * prompt asks for (occupation 80, life stage 100, one-liner 220 characters), so an answer a little
 * over is shortened on a word, not cut through one.
 */
export const CastIdentity = z
  .object({
    name: text(60),
    age,
    gender: text(30),
    occupation: text(100),
    city: text(60),
    lifeStage: text(140),
    decisionLogic: strings(3, 60),
    /** For each decision driver, the statistic that evidences it (shown as the driver's score). */
    drivers: list(z.object({ factor: text(60), statId: text(6) }), 4).transform((a) => a.filter((d) => d.factor)),
    keyStatIds: strings(3, 6),
    oneLiner: text(300),
  })
  .refine((r) => r.name.length > 0, { message: 'No name.' });
export type CastIdentity = z.infer<typeof CastIdentity>;

/** Which personas should answer this question, with a reason for each decision. */
export const PersonaSelection = z.object({
  activate: list(z.object({ ref: text(12), reason: text(240) }), 80),
  skip: list(z.object({ ref: text(12), reason: text(240) }), 80),
});
export type PersonaSelection = z.infer<typeof PersonaSelection>;

const STANCE_WORDS: [DebateStance, RegExp][] = [
  ['support', /^(support|agree|for|pro|yes|in favou?r|支持|赞成|同意)/i],
  ['oppose', /^(oppos|disagree|against|con\b|no\b|反对|不支持|不同意)/i],
];
const stance = z.preprocess((v) => {
  const t = toText(v).trim();
  return STANCE_WORDS.find(([, re]) => re.test(t))?.[0] ?? 'undecided';
}, z.enum(DEBATE_STANCES));
const unit = z.preprocess((v) => {
  const n = typeof v === 'string' ? Number(v.replace(/[%\s]/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n > 1 ? n / 100 : n)) : 0.5;
}, z.number());

/** A persona's position on the roundtable's hypothesis, given alone — it opens the debate. */
export const HypothesisPosition = z.preprocess(
  (v) => (v && typeof v === 'object' ? v : undefined),
  z.object({ stance, confidence: unit, argument: text(1500), evidenceIds: strings(12, 12) }).optional(),
);

export const RoundtableAnswerShape = z
  .object({
    quote: text(400),
    scores: list(z.object({ category: text(80), score, reason: text(400) }), 16).transform((a) => a.filter((c) => c.category && c.score !== null)),
    conditions: strings(5, 300),
    barriers: strings(5, 300),
    profile: z.preprocess(
      (v) => (v && typeof v === 'object' ? v : {}),
      z.object({
        mindset: list(z.object({ label: text(60), value: text(120) }), 4).transform((a) => a.filter((m) => m.label)),
        howToReach: strings(4, 200),
        holdsBack: strings(4, 200),
        commsAdvice: strings(4, 300),
      }),
    ),
    /** Category scores and the stance may cite the evidence items (E1…). */
    evidenceIds: strings(12, 12),
    hypothesis: HypothesisPosition,
  })
  .refine((r) => r.scores.length > 0, { message: 'No category was scored.' });
export type RoundtableAnswerShape = z.infer<typeof RoundtableAnswerShape>;

export const RoundtableSummary = z
  .object({
    consensus: text(400),
    takeaways: strings(5, 400),
    comms: z.preprocess(
      (v) => (v && typeof v === 'object' ? v : {}),
      z.object({
        headline: text(300),
        pillars: list(z.object({ title: text(80), detail: text(500) }), 4).transform((a) => a.filter((p) => p.title)),
        byMarket: list(z.object({ market: text(60), message: text(400), channels: strings(4, 80) }), 16).transform((a) => a.filter((m) => m.market)),
      }),
    ),
    marketReading: z.preprocess(
      (v) => (v && typeof v === 'object' ? v : {}),
      z.object({ potential: strings(4, 400), entry: strings(4, 400), strategy: strings(4, 400) }),
    ),
    /** Falsifiable claims the results suggest but do not settle: what to test next in a debate. */
    hypotheses: strings(3, 300),
  })
  .refine((r) => r.consensus.length > 0 || r.takeaways.length > 0, { message: 'Empty summary.' });
export type RoundtableSummary = z.infer<typeof RoundtableSummary>;

export { toText };

/** A persona's answer in an interview. */
export const PersonaReply = z
  .object({
    answer: text(2500),
    /** True when the answer goes beyond the persona's statistics and is the persona's best guess. */
    beyondData: z.preprocess((v) => v === true || v === 'true', z.boolean()),
    statIds: strings(6, 6),
  })
  .refine((r) => r.answer.length > 0, { message: 'No answer.' });
export type PersonaReply = z.infer<typeof PersonaReply>;

/** A PR, communications and marketing plan answering one question, from the study's data. */
export const CommsPlan = z
  .object({
    title: text(200),
    answer: text(3000),
    situation: text(2500),
    objectives: strings(6, 400),
    audienceInsights: list(z.object({ audience: text(200), insight: text(800), refs: strings(6, 8) }), 10),
    positioning: text(1500),
    keyMessages: list(z.object({ message: text(500), audience: text(200), proofPoints: strings(5, 400) }), 8),
    channels: list(z.object({ type: text(20), channel: text(200), role: text(500) }), 14),
    phasedPlan: list(z.object({ phase: text(120), timing: text(120), activities: strings(8, 400) }), 6),
    kpis: list(z.object({ kpi: text(200), target: text(200), measurement: text(400) }), 10),
    risks: list(z.object({ risk: text(400), mitigation: text(600) }), 8),
    marketNotes: list(z.object({ market: text(80), note: text(800) }), 16),
    frameworks: list(z.object({ ref: text(8), howApplied: text(600) }), 10),
    dataGaps: strings(6, 400),
  })
  .refine((r) => r.answer.length > 0, { message: 'No answer.' });
export type CommsPlan = z.infer<typeof CommsPlan>;

/** A client brief read from an uploaded file: the document as Markdown, plus what the journey's forms need. */
export const BriefImport = z.object({
  markdown: text(20000),
  title: text(120),
  businessContext: text(3000),
  markets: strings(20, 60),
  researchQuestion: text(600),
  categories: strings(12, 60),
  targetAudience: text(400),
  objective: text(600),
  hypotheses: list(
    z.object({ label: text(80), statement: text(500), nullHypothesis: text(500), minimumEvidenceThreshold: text(300) }),
    6,
  ).transform((a) => a.filter((h) => h.statement)),
  swarm: z.preprocess(
    (v) => (v && typeof v === 'object' ? v : {}),
    z.object({ topic: text(1000), hypothesis: text(1000), focusSegments: strings(2, 40), rounds: z.preprocess((v) => Number(v) || 2, z.number()) }),
  ),
});
export type BriefImport = z.infer<typeof BriefImport>;
