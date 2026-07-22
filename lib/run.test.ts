import { describe, it, expect, vi, beforeEach } from 'vitest';

const dbCalls: { model: string; method: string; args: unknown }[] = [];

vi.mock('@/lib/db/client', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => Promise<void>) => {
      const record = (model: string) => ({
        create: async (args: unknown) => {
          dbCalls.push({ model, method: 'create', args });
          return { id: (args as { data: { id?: string } }).data.id ?? 'generated-id' };
        },
      });
      const tx = {
        snapshot: record('snapshot'),
        observation: record('observation'),
        extraction: record('extraction'),
        engineResultRow: record('engineResultRow'),
      };
      await fn(tx);
    },
  },
}));

vi.mock('@/lib/storage/blob', () => ({
  putRaw: vi.fn(async (id: string) => `raw-answers/${id}.json`),
}));

vi.mock('@/lib/engines/registry', () => {
  const workingAdapter = {
    id: 'openai',
    displayName: 'ChatGPT (OpenAI)',
    collect: vi.fn(async () => ({
      engine: 'openai' as const,
      collectedAt: new Date(),
      body: 'Acme is a great choice for widgets.',
      citedUrls: [],
      providerPayload: {},
    })),
  };
  const brokenAdapter = {
    id: 'perplexity',
    displayName: 'Perplexity',
    collect: vi.fn(async () => null),
  };
  return { ENABLED_ENGINES: [workingAdapter, brokenAdapter] };
});

vi.mock('@/lib/extraction', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/extraction')>();
  return {
    ...actual,
    extract: vi.fn(async () => ({
      extractorVersion: actual.EXTRACTOR_VERSION,
      mentioned: true,
      mentionPosition: 0,
      cited: false,
      competitors: [],
      characterization: null,
    })),
  };
});

import { runCheck, type RunEvent } from './run';

beforeEach(() => {
  dbCalls.length = 0;
  process.env.SAMPLE_COUNT = '2';
});

describe('runCheck', () => {
  it('degrades a failing engine instead of failing the whole run, and persists results', async () => {
    const events: RunEvent[] = [];
    const snapshotId = await runCheck(
      {
        ctx: { brand: 'Acme', domain: 'acme.com', aliases: ['Acme', 'acme'] },
        query: 'What is the best widget company?',
      },
      (e) => events.push(e),
    );

    expect(typeof snapshotId).toBe('string');

    const snapshotCreate = dbCalls.find((c) => c.model === 'snapshot');
    expect(snapshotCreate).toBeDefined();
    const snapshotData = (snapshotCreate!.args as { data: { failed: boolean } }).data;
    expect(snapshotData.failed).toBe(false); // openai succeeded even though perplexity failed

    const engineRows = dbCalls.filter((c) => c.model === 'engineResultRow');
    const perplexityRow = engineRows.find(
      (c) => (c.args as { data: { engine: string } }).data.engine === 'perplexity',
    );
    expect((perplexityRow!.args as { data: { failed: boolean } }).data.failed).toBe(true);

    const doneEvent = events.find((e) => e.type === 'done');
    expect(doneEvent).toBeDefined();
  });
});
