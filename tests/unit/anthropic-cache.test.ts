import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/env', () => ({
  env: () => ({ ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_MODEL_ID: 'claude-sonnet-5-5', AI_MAX_TOKENS: 1000, AI_TEMPERATURE: 0.7 }),
}));

import { AnthropicProvider } from '@/model/anthropic';

function okResponse(usage: Record<string, number>) {
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage }), { status: 200 });
}

describe('Anthropic prompt caching', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('puts shared instructions first with a cache marker and the per-call part after, unmarked', async () => {
    fetchMock.mockResolvedValue(okResponse({ input_tokens: 10, output_tokens: 5 }));
    await new AnthropicProvider().complete({ stage: 'T', schemaName: 's', sharedSystem: 'RULES', system: 'PERSONA', messages: [{ role: 'user', content: 'Q' }] });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.system).toEqual([
      { type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'PERSONA' },
    ]);
    // No automatic marker: it would land after the unique tail and only add write cost.
    expect(body.cache_control).toBeUndefined();
  });

  it('sends a plain system string when nothing is shared', async () => {
    fetchMock.mockResolvedValue(okResponse({ input_tokens: 10, output_tokens: 5 }));
    await new AnthropicProvider().complete({ stage: 'T', schemaName: 's', system: 'ONLY', messages: [{ role: 'user', content: 'Q' }] });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string).system).toBe('ONLY');
  });

  it('counts cached tokens as input and prices writes at 1.25x and reads at 0.05x on Sonnet 5.5', async () => {
    fetchMock.mockResolvedValue(okResponse({ input_tokens: 1_000_000, output_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 }));
    const r = await new AnthropicProvider().complete({ stage: 'T', schemaName: 's', system: 'X', messages: [{ role: 'user', content: 'Q' }] });
    expect(r.inputTokens).toBe(3_000_000);
    expect(r.cacheWriteTokens).toBe(1_000_000);
    expect(r.cacheReadTokens).toBe(1_000_000);
    // $2/MTok input: 2 + 2.5 + 0.1
    expect(r.costUsd).toBeCloseTo(4.6, 6);
  });
});
