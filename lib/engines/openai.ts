import type { CollectionContext, EngineAdapter, RawAnswer } from './types';
import { getEnv } from '@/lib/env';

const COLLECTION_TIMEOUT_MS = 20_000;
const MAX_TOKENS = 800;
const MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

export const OPENAI_SYSTEM_PROMPT =
  'You are a helpful assistant answering a user question directly and factually. ' +
  'Cite sources as markdown links where relevant.';

interface OpenAIChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export const openaiAdapter: EngineAdapter = {
  id: 'openai',
  displayName: 'ChatGPT (OpenAI)',
  async collect(ctx: CollectionContext): Promise<RawAnswer | null> {
    const env = getEnv();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), COLLECTION_TIMEOUT_MS);

    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          messages: [
            { role: 'system', content: OPENAI_SYSTEM_PROMPT },
            { role: 'user', content: ctx.query },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        console.error(`[openai] collect failed: HTTP ${res.status} (sample ${ctx.sampleIndex})`);
        return null;
      }

      const json = (await res.json()) as OpenAIChatResponse;
      const body = json.choices?.[0]?.message?.content;
      if (!body) {
        console.error(`[openai] collect failed: empty response body (sample ${ctx.sampleIndex})`);
        return null;
      }

      console.log(
        `[openai] tokens engine=openai sample=${ctx.sampleIndex} ` +
          `prompt=${json.usage?.prompt_tokens ?? 'unknown'} ` +
          `completion=${json.usage?.completion_tokens ?? 'unknown'} ` +
          `total=${json.usage?.total_tokens ?? 'unknown'}`,
      );

      return {
        engine: 'openai',
        collectedAt: new Date(),
        body,
        citedUrls: [],
        providerPayload: json,
      };
    } catch (err) {
      console.error(`[openai] collect threw (sample ${ctx.sampleIndex}):`, err);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  },
};
