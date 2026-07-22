import { describe, it, expect } from 'vitest';
import { score, type SampleResult } from './index';
import type { Extraction } from '@/lib/extraction';

function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    extractorVersion: 1,
    mentioned: true,
    mentionPosition: 0,
    cited: false,
    competitors: [],
    characterization: null,
    ...overrides,
  };
}

function rawStub(): SampleResult['raw'] {
  return { engine: 'openai', collectedAt: new Date(), body: '', citedUrls: [], providerPayload: {} };
}

describe('score', () => {
  it('computes rates over collected samples only, degrading a failed engine without failing the run', () => {
    const samples: SampleResult[] = [
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 0, raw: rawStub(), extraction: extraction({ mentioned: true }) },
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 1, raw: rawStub(), extraction: extraction({ mentioned: false }) },
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 2, raw: null, extraction: null },
      { engine: 'perplexity', displayName: 'Perplexity', sampleIndex: 0, raw: null, extraction: null },
      { engine: 'perplexity', displayName: 'Perplexity', sampleIndex: 1, raw: null, extraction: null },
    ];

    const snapshot = score(samples, {
      id: 'snap_1',
      brand: 'Acme',
      domain: 'acme.com',
      query: 'What is the best widget company?',
      createdAt: new Date(),
    });

    const openai = snapshot.engines.find((e) => e.engine === 'openai')!;
    expect(openai.samplesRequested).toBe(3);
    expect(openai.samplesCollected).toBe(2);
    expect(openai.mentionCount).toBe(1);
    expect(openai.failed).toBe(false);

    const perplexity = snapshot.engines.find((e) => e.engine === 'perplexity')!;
    expect(perplexity.samplesCollected).toBe(0);
    expect(perplexity.failed).toBe(true);

    // visibilityRate is computed over collected samples across all engines (1 mention / 2 collected).
    expect(snapshot.visibilityRate).toBe(0.5);
  });

  it('ranks competitors by frequency across samples', () => {
    const samples: SampleResult[] = [
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 0, raw: rawStub(), extraction: extraction({ competitors: ['Widgetco', 'Gadgetco'] }) },
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 1, raw: rawStub(), extraction: extraction({ competitors: ['Widgetco'] }) },
    ];

    const snapshot = score(samples, {
      id: 'snap_2',
      brand: 'Acme',
      domain: 'acme.com',
      query: 'q',
      createdAt: new Date(),
    });

    expect(snapshot.engines[0]!.competitors).toEqual([
      { name: 'Widgetco', count: 2 },
      { name: 'Gadgetco', count: 1 },
    ]);
  });

  it('returns 0 rates when nothing was collected', () => {
    const samples: SampleResult[] = [
      { engine: 'openai', displayName: 'ChatGPT', sampleIndex: 0, raw: null, extraction: null },
    ];
    const snapshot = score(samples, {
      id: 'snap_3',
      brand: 'Acme',
      domain: 'acme.com',
      query: 'q',
      createdAt: new Date(),
    });
    expect(snapshot.visibilityRate).toBe(0);
    expect(snapshot.citationRate).toBe(0);
  });
});
