import { getEnv } from '@/lib/env';
import type { BrandContext, Extraction } from './index';

const LLM_TIMEOUT_MS = 10_000;
const MAX_TOKENS = 400;
const MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
const MAX_SUMMARY_LENGTH = 140;

export type Characterization = NonNullable<Extraction['characterization']>;

export const CHARACTERIZE_PROMPT = `You will be given an AI-generated answer that mentions a specific brand.
Characterize how the brand comes across in this answer.

Respond with ONLY a JSON object, no markdown fences, no explanation, in
exactly this shape:

{"sentiment": "positive" | "neutral" | "negative", "summary": "one sentence, <= 140 chars", "claims": ["factual assertion 1", "factual assertion 2"]}`;

const VALID_SENTIMENTS = new Set(['positive', 'neutral', 'negative']);

function parseCharacterization(content: string): Characterization | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (typeof obj.sentiment !== 'string' || !VALID_SENTIMENTS.has(obj.sentiment)) return null;
  if (typeof obj.summary !== 'string' || obj.summary.length === 0) return null;
  if (!Array.isArray(obj.claims) || !obj.claims.every((c) => typeof c === 'string')) return null;

  return {
    sentiment: obj.sentiment as Characterization['sentiment'],
    summary: obj.summary.slice(0, MAX_SUMMARY_LENGTH),
    claims: obj.claims as string[],
  };
}

/**
 * LLM pass isolated behind this interface. Must fail soft — any error or
 * unparseable response returns null and the run continues; the UI hides the
 * characterization section when null.
 */
export async function characterize(body: string, ctx: BrandContext): Promise<Characterization | null> {
  const env = getEnv();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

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
          { role: 'system', content: CHARACTERIZE_PROMPT },
          {
            role: 'user',
            content: `Brand: ${ctx.brand}\n\nAnswer:\n${body}`,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.error(`[characterize] LLM call failed: HTTP ${res.status}`);
      return null;
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };
    console.log(`[characterize] tokens total=${json.usage?.total_tokens ?? 'unknown'}`);

    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;

    return parseCharacterization(content);
  } catch (err) {
    console.error('[characterize] LLM call threw:', err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
