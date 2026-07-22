import { describe, it, expect, vi } from 'vitest';

vi.mock('./competitors', () => ({
  detectCompetitors: vi.fn(async () => ['Widgetco']),
}));
vi.mock('./characterize', () => ({
  characterize: vi.fn(async () => ({
    sentiment: 'positive' as const,
    summary: 'Acme is well regarded.',
    claims: ['Acme has 24/7 support.'],
  })),
}));

import { extract, EXTRACTOR_VERSION, type BrandContext } from './index';
import type { RawAnswer } from '@/lib/engines/types';

const ctx: BrandContext = {
  brand: 'Acme',
  domain: 'acme.com',
  aliases: ['Acme', 'acme'],
};

function rawAnswer(overrides: Partial<RawAnswer> = {}): RawAnswer {
  return {
    engine: 'openai',
    collectedAt: new Date(),
    body: 'Acme is a leading provider of widgets.',
    citedUrls: [],
    providerPayload: {},
    ...overrides,
  };
}

describe('extract', () => {
  it('stamps the extractor version', async () => {
    const result = await extract(rawAnswer(), ctx);
    expect(result.extractorVersion).toBe(EXTRACTOR_VERSION);
  });

  it('runs characterization only when the brand is mentioned', async () => {
    const mentioned = await extract(rawAnswer({ body: 'Acme ships widgets fast.' }), ctx);
    expect(mentioned.mentioned).toBe(true);
    expect(mentioned.characterization).not.toBeNull();

    const notMentioned = await extract(rawAnswer({ body: 'This is about something else entirely.' }), ctx);
    expect(notMentioned.mentioned).toBe(false);
    expect(notMentioned.characterization).toBeNull();
  });

  it('computes deterministic fields without depending on the LLM steps', async () => {
    const raw = rawAnswer({
      body: 'Acme is great. See [Acme](https://acme.com/about) for more.',
    });
    const result = await extract(raw, ctx);
    expect(result.mentioned).toBe(true);
    expect(result.mentionPosition).toBe(0);
    expect(result.cited).toBe(true);
  });
});
