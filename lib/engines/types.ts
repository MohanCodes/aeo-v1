export type EngineId = 'openai' | 'perplexity' | 'google-aio';

export interface CollectionContext {
  query: string;
  locale: string; // BCP-47, default 'en-US'
  sampleIndex: number; // 0..N-1
}

export interface RawAnswer {
  engine: EngineId;
  collectedAt: Date;
  /** Full verbatim response body, unparsed. */
  body: string;
  /** Source URLs the engine explicitly surfaced, if any. */
  citedUrls: string[];
  /** Raw provider payload for forensics. */
  providerPayload: unknown;
}

export interface EngineAdapter {
  id: EngineId;
  displayName: string;
  /** Must not throw. Return null on failure; log the reason. */
  collect(ctx: CollectionContext): Promise<RawAnswer | null>;
}
