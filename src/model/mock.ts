/**
 * The mock provider.
 *
 * This is NOT a stand-in that pretends to be a model. It produces structurally valid, deterministic
 * answers so that the orchestration, the schema validation, the anti-herding arithmetic and the
 * whole interface can be exercised without a network call — and everything it produces is labelled
 * as mock, all the way to the report.
 *
 * Its answers vary with the seed and with the persona, because an orchestrator tested only against
 * identical answers would never exercise its disagreement handling. They are not, and are never
 * presented as, an opinion about the world.
 */
import {
  approximateTokens,
  seededRandom,
  type ModelProvider,
  type ModelRequest,
  type ModelResponse,
} from '@/model/provider';

const STANCES = ['confirm', 'dispute', 'abstain'] as const;
const DEBATE_STANCES = ['support', 'oppose', 'undecided'] as const;

/** One to three of the first few evidence ids. The engine drops any that were not shown. */
function mockEvidence(rng: () => number): string[] {
  return [...new Set(Array.from({ length: 1 + Math.floor(rng() * 3) }, () => `E${1 + Math.floor(rng() * 6)}`))];
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)] as T;
}

function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/**
 * Shape the answer to whatever the stage asked for.
 *
 * Each branch matches a schema the orchestrator validates, so a change to a schema that this does
 * not follow shows up as a validation failure in the tests rather than as a silent mismatch later.
 */
/** A `LABEL: a | b | c` line from the prompt, so the mock can answer in the caller's own terms. */
function listed(request: ModelRequest | undefined, label: string): string[] {
  const text = (request?.messages ?? []).map((m) => m.content).join('\n');
  const line = new RegExp(`^${label}:\\s*(.+)$`, 'm').exec(text)?.[1] ?? '';
  return line.split('|').map((x) => x.trim()).filter(Boolean);
}

function body(schemaName: string, rng: () => number, personaKey: string, request?: ModelRequest): unknown {
  switch (schemaName) {
    case 'cast_identity':
      return {
        name: `[MOCK] ${pick(rng, ['Alex', 'Sam', 'Jordan', 'Taylor', 'Morgan', 'Casey'])}`,
        age: 22 + Math.floor(rng() * 40),
        gender: pick(rng, ['Female', 'Male']),
        occupation: '[MOCK] Office professional',
        city: '[MOCK] Capital city',
        lifeStage: pick(rng, ['Single, renting', 'Married, young children', 'Married, children at school']),
        decisionLogic: ['Quality', 'Price', 'Convenience'],
        drivers: ['Quality', 'Price', 'Convenience'].map((factor, i) => ({ factor, statId: listed(request, 'STAT IDS')[i] ?? '' })),
        keyStatIds: listed(request, 'STAT IDS').slice(0, 3),
        oneLiner: '[MOCK] Placeholder persona produced locally; says nothing about the world.',
      };

    case 'roundtable_selection': {
      const refs = listed(request, 'REFS');
      return { activate: refs.map((ref) => ({ ref, reason: '[MOCK] Placeholder reason.' })), skip: [] };
    }

    case 'roundtable_answer':
      return {
        quote: `[MOCK] Placeholder quote from ${personaKey}.`,
        scores: listed(request, 'CATEGORIES').map((category) => ({ category, score: Math.round(15 + rng() * 75), reason: '[MOCK] Placeholder reason.' })),
        conditions: ['[MOCK] Placeholder condition.'],
        barriers: ['[MOCK] Placeholder barrier.'],
        profile: {
          mindset: [{ label: 'Brand loyalty', value: pick(rng, ['Low', 'Medium', 'High']) }, { label: 'Price sensitivity', value: pick(rng, ['Low', 'Medium', 'High']) }],
          howToReach: ['[MOCK] Placeholder channel.'],
          holdsBack: ['[MOCK] Placeholder barrier.'],
          commsAdvice: ['[MOCK] Placeholder advice.'],
        },
        evidenceIds: ['E1'],
        // Asked for only when the roundtable has a hypothesis; the schema ignores it otherwise.
        hypothesis: { stance: pick(rng, ['support', 'oppose', 'undecided']), confidence: round(0.4 + rng() * 0.5), argument: `[MOCK] Placeholder position from ${personaKey}.`, evidenceIds: ['E1'] },
      };

    case 'evidence_keywords':
      return { keywords: ['brand', 'brands', 'premium', 'price', 'new brands', 'try'] };

    case 'debate_panel':
      return { ranking: listed(request, 'REFS').map((ref) => ({ ref, reason: '[MOCK] Placeholder relevance reason.' })) };

    case 'persona_reply':
      return {
        answer: `[MOCK] Placeholder interview answer from ${personaKey}. Produced locally; says nothing about the world.`,
        beyondData: false,
        statIds: listed(request, 'STAT IDS').slice(0, 2),
      };

    case 'brief_import': {
      const doc = (request?.messages ?? []).map((m) => m.content).join('\n');
      const asked = /[^.\n?]{10,200}\?/.exec(doc)?.[0]?.trim() ?? '';
      return {
        markdown: `# [MOCK] Brief\n\nPlaceholder Markdown produced locally; the brief was not read by a model.\n\n${doc.slice(0, 600)}`,
        title: '[MOCK] Imported brief',
        businessContext: '[MOCK] Placeholder context read from the uploaded brief.',
        markets: listed(request, 'MARKETS IN THE DATA').slice(0, 2),
        researchQuestion: asked,
        categories: listed(request, 'DEFAULT CATEGORIES').slice(0, 6),
        targetAudience: '[MOCK] Placeholder audience.',
        objective: '[MOCK] Placeholder objective.',
        hypotheses: [
          { label: 'H1', statement: '[MOCK] Younger consumers are more open to new brands than older consumers.', nullHypothesis: '[MOCK] Openness does not differ by age.', minimumEvidenceThreshold: '[MOCK] A gap of 10 points or more.' },
        ],
        swarm: { topic: '[MOCK] Should the brand lead with price or with quality in its first market?', hypothesis: '[MOCK] Quality-led messaging earns more trust than price-led messaging.', focusSegments: ['18-24', '25-34'], rounds: 2 },
      };
    }

    case 'geo_metrics':
      return {
        brand: '[MOCK] Brand', reportTitle: '[MOCK] AI Visibility Audit', period: '[MOCK] September 2026',
        market: listed(request, 'MARKETS IN THE STUDY')[0] ?? 'United Kingdom', marketBasis: 'inferred', marketEvidence: '[MOCK] Placeholder: inferred from retailers and domains.',
        engines: 5, topics: 4,
        headline: { visibility: 28.3, mentions: 26.4, citationShare: 6.2, avgRank: 2.8, rank: 2, brandsTracked: 4, marketShare: 20.5, brandedVisibility: 96 },
        competitors: [
          { name: 'Leader Co', mentions: 41.5 }, { name: '[MOCK] Brand', mentions: 26.4 }, { name: 'Rival A', mentions: 22.8 }, { name: 'Rival B', mentions: 19.8 },
        ],
        topicScores: [
          { topic: 'Topic A', brand: 49.8, leader: 'Leader Co', leaderScore: 51.9 }, { topic: 'Topic B', brand: 43.9, leader: 'Leader Co', leaderScore: 55.5 },
          { topic: 'Topic C', brand: 7, leader: 'Leader Co', leaderScore: 52.3 }, { topic: 'Topic D', brand: 4.5, leader: 'Leader Co', leaderScore: 40.6 },
        ],
        engineScores: [{ engine: 'Gemini', mentions: 32.2 }, { engine: 'OpenAI', mentions: 29.4 }, { engine: 'Google AI Mode', mentions: 23.8 }, { engine: 'Perplexity', mentions: 21.4 }],
        sourceTypes: [{ type: 'Review & tech media', share: 59 }, { type: 'Retail & price comparison', share: 13 }, { type: 'Brand websites', share: 9 }, { type: 'Video & social', share: 8 }, { type: 'Forums', share: 5 }],
        industrySources: [{ domain: 'reviewsite.example', share: 4.7, citations: '2.4K' }, { domain: 'techmedia.example', share: 3.4, citations: '1.8K' }, { domain: 'video.example', share: 3.2, citations: '1.6K' }],
        brandedSources: [{ domain: 'brand.example', share: 13.3 }],
        ownedDomains: [{ brand: 'Leader Co', domain: 'leader.example', share: 2.23, rank: 5 }, { brand: '[MOCK] Brand', domain: 'brand.example', share: 1.06, rank: 9 }],
        topPages: [{ page: 'leader.example/guide', brand: 'Leader Co', note: '[MOCK] explainer' }],
        battlegrounds: [{ name: '[MOCK] Close battleground', topics: 'Topic A, Topic B', position: '2–12pp behind', keyDomains: ['reviewsite.example'] }],
        trend: '[MOCK] Placeholder trend.',
        recommendations: [{ title: '[MOCK] Win the best-of lists', area: 'PR', detail: '[MOCK] Placeholder.', priority: 'high' }],
        keyReads: ['[MOCK] Placeholder read.'],
      };

    case 'geo_strategy':
      return {
        headline: '[MOCK] Placeholder GEO strategy headline.', summary: '[MOCK] Placeholder summary produced by the mock provider.',
        contentStrategy: [{ pillar: '[MOCK] Citable explainers', detail: '[MOCK] Placeholder.', evidence: '[MOCK] 26.4% mentions vs 6.2% citations' }],
        gtmTactics: [{ tactic: '[MOCK] Review programme', detail: '[MOCK] Placeholder.', timing: '0–30 days', evidence: '[MOCK] review media 59%' }],
        contentFormats: [{ format: '[MOCK] Comparison guide', purpose: '[MOCK] Placeholder.', where: 'brand site', evidence: '[MOCK]' }],
        channels: [{ channel: '[MOCK] Review and tech media', type: 'earned', role: '[MOCK] Placeholder.', priority: 'high', evidence: '[MOCK] 59% of citations' }, { channel: '[MOCK] Retail listings', type: 'retail', role: '[MOCK] Placeholder.', priority: 'medium', evidence: '[MOCK] 13%' }],
        mediaRelations: [{ target: 'reviewsite.example', angle: '[MOCK] Placeholder angle.', asset: '[MOCK] review units', evidence: '[MOCK] #1 source' }],
        investment: [{ area: '[MOCK] Earned media', priority: 'high', share: 40, rationale: '[MOCK]' }, { area: '[MOCK] Owned content', priority: 'high', share: 35, rationale: '[MOCK]' }, { area: '[MOCK] Retail', priority: 'medium', share: 25, rationale: '[MOCK]' }],
        kpis: [{ metric: '[MOCK] Citation share', baseline: '6.2%', target: '12%', timeframe: '6 months' }],
        roadmap: [{ phase: '[MOCK] First 30 days', timing: '0–30 days', actions: ['[MOCK] Placeholder action.'] }],
        personaLinks: ['[MOCK] Placeholder persona link.'],
      };

    case 'content_translation':
    case 'report_translation': {
      const text = (request?.messages ?? []).map((m) => m.content).join('\n');
      const items = [...text.matchAll(/^(T\d+): (.*)$/gm)].map((m) => {
        let source = m[2]!;
        try { source = JSON.parse(source) as string; } catch { /* keep as is */ }
        const lang = /^LANGUAGE: (.+)$/m.exec(text)?.[1] ?? 'Simplified Chinese';
        return { id: m[1]!, text: lang === 'Simplified Chinese' ? `【模拟译文】${source}` : `[${lang}] ${source}` };
      });
      return { items };
    }

    case 'creative_brief': {
      const keys = listed(request, 'FIELDS');
      return {
        // One row left empty, as a model sometimes does: the brief fills it with a sensible default.
        fields: Object.fromEntries(keys.filter((k) => k !== 'lens').map((k) => [k, `[MOCK] Placeholder ${k}.`])),
        inferred: ['platform', 'runtime'],
        shots: [1, 2, 3].map((n) => ({ title: `[MOCK] Shot ${n}`, prompt: `[MOCK] Medium shot, slow push-in: placeholder subject walks in a placeholder market, morning. Soft daylight. Cinematic, warm palette.` })),
      };
    }

    case 'comms_plan':
      return {
        title: '[MOCK] Communications and marketing plan',
        answer: '[MOCK] Placeholder answer produced by the mock provider. No model was consulted.',
        situation: '[MOCK] Placeholder situation.',
        objectives: ['[MOCK] Placeholder objective.'],
        audienceInsights: [{ audience: '[MOCK] Audience', insight: '[MOCK] Insight.', refs: listed(request, 'DATA IDS').slice(0, 2) }],
        positioning: '[MOCK] Placeholder positioning.',
        keyMessages: [{ message: '[MOCK] Key message.', audience: '[MOCK] Audience', proofPoints: ['[MOCK] Proof point.'] }],
        channels: [{ type: 'owned', channel: '[MOCK] Channel', role: '[MOCK] Role.' }, { type: 'earned', channel: '[MOCK] Media', role: '[MOCK] Role.' }],
        phasedPlan: [{ phase: '[MOCK] Phase 1', timing: 'Months 1-3', activities: ['[MOCK] Activity.'] }],
        kpis: [{ kpi: '[MOCK] KPI', target: '[MOCK] Target', measurement: '[MOCK] Measurement.' }],
        risks: [{ risk: '[MOCK] Risk.', mitigation: '[MOCK] Mitigation.' }],
        marketNotes: listed(request, 'MARKETS').map((market) => ({ market, note: '[MOCK] Placeholder note.' })),
        frameworks: listed(request, 'KNOWLEDGE IDS').slice(0, 3).map((ref) => ({ ref, howApplied: '[MOCK] Placeholder.' })),
        dataGaps: ['This plan used the mock provider.'],
      };

    case 'roundtable_summary':
      return {
        consensus: '[MOCK] Placeholder consensus produced by the mock provider. No model was consulted.',
        takeaways: ['[MOCK] Placeholder takeaway one.', '[MOCK] Placeholder takeaway two.', '[MOCK] Placeholder takeaway three.'],
        comms: {
          headline: '[MOCK] Placeholder communications recommendation.',
          pillars: [{ title: '[MOCK] Pillar', detail: '[MOCK] Placeholder detail.' }],
          byMarket: listed(request, 'MARKETS').map((market) => ({ market, message: '[MOCK] Placeholder message.', channels: ['[MOCK] Channel'] })),
        },
        marketReading: { potential: ['[MOCK] Placeholder reading.'], entry: ['[MOCK] Placeholder reading.'], strategy: ['[MOCK] Placeholder strategy.'] },
        hypotheses: ['[MOCK] Premium-tier personas are more open to Chinese brands than price-led ones.', '[MOCK] Personas in every market will try small appliances before phones.'],
      };

    case 'independent_assessment':
      return {
        stance: pick(rng, STANCES),
        confidence: round(0.4 + rng() * 0.55),
        rationale:
          `[MOCK] Placeholder assessment generated locally for ${personaKey}. It exercises the ` +
          'pipeline and says nothing about the world.',
        evidenceCited: [],
        uncertainties: ['[MOCK] Placeholder uncertainty.'],
      };

    case 'consumer_reaction':
      return {
        reaction: pick(rng, ['positive', 'mixed', 'negative']),
        intensity: round(rng()),
        verbatim: `[MOCK] Placeholder reaction text for ${personaKey}.`,
        drivers: ['[MOCK] placeholder driver'],
        barriers: ['[MOCK] placeholder barrier'],
      };

    case 'cross_examination':
      return {
        challenge: `[MOCK] Placeholder challenge to the prevailing view, from ${personaKey}.`,
        targetsClaim: true,
        alternativeExplanation: '[MOCK] Placeholder alternative explanation.',
        severity: pick(rng, ['minor', 'material', 'fundamental']),
      };

    case 'revision':
      return {
        // Whether a persona moves is the input to the anti-herding check, so it must vary.
        changed: rng() > 0.6,
        stance: pick(rng, STANCES),
        confidence: round(0.3 + rng() * 0.6),
        reason: `[MOCK] Placeholder revision reasoning for ${personaKey}.`,
      };

    case 'synthesis':
      return {
        headline: '[MOCK] Placeholder synthesis. Produced by the mock provider, not by a model.',
        findings: [
          {
            claim: '[MOCK] Placeholder finding.',
            support: 'weak',
            dissent: '[MOCK] Placeholder recorded dissent.',
          },
        ],
        limitations: [
          'This run used the mock provider. No model was consulted and nothing here is evidence.',
        ],
      };

    // ── Swarm debate ──────────────────────────────────────────────────────────
    case 'debate_framing':
      return {
        motion: '[MOCK] Placeholder restatement of the motion.',
        subQuestions: ['[MOCK] Placeholder sub-question.'],
        decisionCriteria: ['[MOCK] Placeholder criterion: weigh arguments by the evidence behind them.'],
        groundRules: ['[MOCK] Cite evidence items by id.'],
      };

    case 'debate_opening':
      return {
        stance: pick(rng, DEBATE_STANCES),
        confidence: round(0.35 + rng() * 0.55),
        argument: `[MOCK] Placeholder opening argument from ${personaKey}. It exercises the debate and says nothing about the world.`,
        keyPoints: ['[MOCK] placeholder point'],
        evidenceIds: mockEvidence(rng),
        whatWouldChangeMyMind: '[MOCK] Placeholder.',
      };

    case 'debate_evidence_review':
      return {
        summary: '[MOCK] Placeholder evidence review.',
        unsupportedClaims: [],
        strongestEvidenceIds: mockEvidence(rng),
        evidenceGaps: ['[MOCK] Placeholder evidence gap.'],
      };

    case 'debate_handoff':
      // No handoffs: the engine's deterministic choice (minority first) takes over, which is what
      // a mock should exercise.
      return { focus: '[MOCK] Placeholder focus for this round.', handoffs: [] };

    case 'debate_rebuttal':
      return {
        respondsTo: 'unknown',
        rebuttal: `[MOCK] Placeholder rebuttal from ${personaKey}.`,
        concedes: rng() > 0.7,
        stance: pick(rng, DEBATE_STANCES),
        confidence: round(0.3 + rng() * 0.6),
        evidenceIds: mockEvidence(rng),
      };

    case 'debate_challenge':
      return {
        challenge: "[MOCK] Placeholder devil's-advocate challenge to the panel's lean.",
        alternativeExplanation: '[MOCK] Placeholder alternative explanation.',
        evidenceIds: mockEvidence(rng),
        severity: pick(rng, ['minor', 'material', 'fundamental']),
      };

    case 'debate_closing':
      return {
        stance: pick(rng, DEBATE_STANCES),
        confidence: round(0.3 + rng() * 0.6),
        changed: false,
        reason: `[MOCK] Placeholder reason from ${personaKey}.`,
        finalArgument: `[MOCK] Placeholder closing argument from ${personaKey}.`,
        evidenceIds: mockEvidence(rng),
      };

    case 'debate_verdict':
      return {
        answer: 'mixed',
        conclusion: '[MOCK] Placeholder verdict. Produced by the mock provider, not by a model. Read the segment comparison, which is computed from the data.',
        basis: 'inferred',
        inferences: [],
        segmentFindings: [],
        argumentsFor: ['[MOCK] Placeholder argument for.'],
        argumentsAgainst: ['[MOCK] Placeholder argument against.'],
        consensus: [],
        dissent: ['[MOCK] Placeholder recorded dissent.'],
        evidenceGaps: ['This debate used the mock provider. No model was consulted.'],
        recommendations: [],
      };

    case 'panel_answer':
      return {
        answer: `[MOCK] Placeholder panel answer for ${personaKey}. Produced locally; says nothing about the world.`,
        categories: [
          { category: 'Smartphones & consumer electronics', likelihood: pick(rng, ['very_likely', 'likely']), reason: '[MOCK] Placeholder reason.', evidenceIds: [] },
          { category: 'Electric vehicles & cars', likelihood: pick(rng, ['likely', 'unlikely']), reason: '[MOCK] Placeholder reason.', evidenceIds: [] },
          { category: 'Food & beverage', likelihood: pick(rng, ['unlikely', 'would_not']), reason: '[MOCK] Placeholder reason.', evidenceIds: [] },
        ],
        conditions: ['[MOCK] Placeholder condition.'],
        barriers: ['[MOCK] Placeholder barrier.'],
        confidence: round(0.3 + rng() * 0.5),
      };

    case 'comms_report':
      return {
        title: '[MOCK] Market entry communications strategy',
        executiveSummary: '[MOCK] Placeholder report produced by the mock provider. No model was consulted.',
        situation: '[MOCK] Placeholder situation.',
        objectives: ['[MOCK] Placeholder objective.'],
        audienceInsights: [{ segment: '[MOCK] Segment', insight: '[MOCK] Insight.', implication: '[MOCK] Implication.', evidenceIds: [] }],
        positioning: '[MOCK] Placeholder positioning.',
        keyMessages: [{ message: '[MOCK] Key message.', audience: '[MOCK] Audience', proofPoints: ['[MOCK] Proof point.'] }],
        channels: [{ channel: '[MOCK] Channel', role: '[MOCK] Role.', rationale: '[MOCK] Rationale.' }],
        voices: [{ voice: '[MOCK] Voice', why: '[MOCK] Why.' }],
        phasedPlan: [{ phase: '[MOCK] Phase 1', timing: 'Months 1-3', objective: '[MOCK] Objective.', activities: ['[MOCK] Activity.'] }],
        risks: [{ risk: '[MOCK] Risk.', likelihood: 'medium', mitigation: '[MOCK] Mitigation.' }],
        kpis: [{ kpi: '[MOCK] KPI', target: '[MOCK] Target', measurement: '[MOCK] Measurement.' }],
        limitations: ['This report used the mock provider. No model was consulted.'],
      };

    case 'self_intro':
      return {
        headline: `[MOCK] Persona ${personaKey}`,
        introduction: '[MOCK] Placeholder self-introduction produced by the mock provider.',
        aboutMe: ['[MOCK] Placeholder fact.'],
        whatIValue: ['[MOCK] Placeholder value.'],
        viewOnTheTopic: '[MOCK] Placeholder view.',
        howToReachMe: ['[MOCK] Placeholder channel.'],
        evidenceIds: [],
      };

    case 'interview_answer':
      return {
        answer: `[MOCK] Placeholder answer from ${personaKey}. Produced locally; says nothing about the world.`,
        confidence: round(0.3 + rng() * 0.5),
        evidenceIds: [],
        outsideEvidence: false,
      };

    default:
      return { note: `[MOCK] No shape is defined for schema "${schemaName}".` };
  }
}

export class MockProvider implements ModelProvider {
  readonly name = 'mock' as const;
  readonly modelId = 'mock-deterministic-v1';

  async complete(request: ModelRequest): Promise<ModelResponse> {
    // Optional pacing (MOCK_PROVIDER_DELAY_MS, default 0) so the live interface can be watched and
    // tested with the mock provider. It changes how long a call takes, not what it returns, and the
    // recorded latency is the real elapsed time. Never above 5s.
    const delay = Math.min(5000, Math.max(0, Number(process.env.MOCK_PROVIDER_DELAY_MS ?? 0) || 0));
    const started = Date.now();
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const rng = seededRandom(request.seed ?? 1);
    const text = JSON.stringify(body(request.schemaName, rng, request.personaKey ?? 'unknown', request));

    const inputTokens =
      approximateTokens(request.system) +
      approximateTokens(request.sharedSystem ?? '') +
      request.messages.reduce((s, m) => s + approximateTokens(m.content), 0);

    return {
      provider: 'mock',
      modelId: this.modelId,
      text,
      inputTokens,
      outputTokens: approximateTokens(text),
      // Zero, and stated as zero: a mock run must never appear in a budget as if it cost something.
      costUsd: 0,
      latencyMs: Date.now() - started,
      outcome: 'ok',
    };
  }
}

/** Shown wherever a mock-produced result is displayed. */
export const MOCK_NOTICE =
  'Produced by the local mock provider. No AI model was consulted. These values exist to exercise ' +
  'the pipeline and are not evidence of anything.';
