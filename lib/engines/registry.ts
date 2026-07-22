import type { EngineAdapter } from './types';
import { openaiAdapter } from './openai';
import { perplexityAdapter } from './perplexity';
// google-aio is stubbed pending legal review of automation — see google-aio.ts.

/**
 * Engines active in a run. Adding an engine requires only its own adapter
 * file plus an entry here — no changes elsewhere.
 */
export const ENABLED_ENGINES: EngineAdapter[] = [openaiAdapter, perplexityAdapter];
