import type { CollectionContext, EngineAdapter, RawAnswer } from './types';
import { getEnv } from '@/lib/env';

const COLLECTION_TIMEOUT_MS = 20_000;
const MAX_TOKENS = 800;
const MODEL = process.env.PERPLEXITY_MODEL ?? 'sonar';

export const PERPLEXITY_SYSTEM_PROMPT =
  'You are a helpful, web-grounded assistant. Answer the question directly and factually.';

interface PerplexityChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  citations?: string[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export const perplexityAdapter: EngineAdapter = {
  id: 'perplexity',
  displayName: 'Perplexity',
  async collect(ctx: CollectionContext): Promise<RawAnswer | null> {
    const env = getEnv();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), COLLECTION_TIMEOUT_MS);

    try {
      const res = await fetch('https://api.perplexity.ai/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.PERPLEXITY_API_KEY}`,
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          messages: [
            { role: 'system', content: PERPLEXITY_SYSTEM_PROMPT },
            { role: 'user', content: ctx.query },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        console.error(`[perplexity] collect failed: HTTP ${res.status} (sample ${ctx.sampleIndex})`);
        return null;
      }

      const json = (await res.json()) as PerplexityChatResponse;
      const body = json.choices?.[0]?.message?.content;
      if (!body) {
        console.error(`[perplexity] collect failed: empty response body (sample ${ctx.sampleIndex})`);
        return null;
      }

      console.log(
        `[perplexity] tokens engine=perplexity sample=${ctx.sampleIndex} ` +
          `prompt=${json.usage?.prompt_tokens ?? 'unknown'} ` +
          `completion=${json.usage?.completion_tokens ?? 'unknown'} ` +
          `total=${json.usage?.total_tokens ?? 'unknown'}`,
      );

      return {
        engine: 'perplexity',
        collectedAt: new Date(),
        body,
        citedUrls: json.citations ?? [],
        providerPayload: json,
      };
    } catch (err) {
      console.error(`[perplexity] collect threw (sample ${ctx.sampleIndex}):`, err);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  },
};
