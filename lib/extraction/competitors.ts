import { getEnv } from '@/lib/env';
import type { BrandContext } from './index';

const LLM_TIMEOUT_MS = 10_000;
const MAX_TOKENS = 300;
const MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
const MAX_COMPETITORS = 10;

const LEGAL_SUFFIXES = ['inc', 'llc', 'ltd', 'corp', 'corporation', 'co', 'gmbh', 'limited'];

export const COMPETITORS_PROMPT = `You will be given an AI-generated answer to a question, and the name of a
customer's own brand. Identify every OTHER company or product name mentioned
in the answer (not the customer's own brand or its products).

Respond with ONLY a JSON array of strings, no markdown fences, no
explanation. If none are mentioned, respond with [].

Example response: ["Acme Corp", "Widgets Inc"]`;

function titleCase(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

function stripLegalSuffix(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words[words.length - 1]?.toLowerCase().replace(/[.,]/g, '');
  if (words.length > 1 && last && LEGAL_SUFFIXES.includes(last)) {
    words.pop();
  }
  return words.join(' ');
}

function normalizeCompetitorNames(rawNames: string[], ctx: Pick<BrandContext, 'aliases'>): string[] {
  const ownAliases = new Set(ctx.aliases.map((a) => a.toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawNames) {
    if (typeof raw !== 'string') continue;
    const cleaned = titleCase(stripLegalSuffix(raw.trim()));
    if (cleaned.length === 0) continue;
    const key = cleaned.toLowerCase();
    if (ownAliases.has(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= MAX_COMPETITORS) break;
  }

  return result;
}

/**
 * LLM pass isolated behind this interface: given the answer body and the
 * customer's brand, return other company/product names mentioned. Fails
 * soft — returns [] on any error so a broken LLM call never breaks a run.
 */
export async function detectCompetitors(body: string, ctx: BrandContext): Promise<string[]> {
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
          { role: 'system', content: COMPETITORS_PROMPT },
          {
            role: 'user',
            content: `Customer brand: ${ctx.brand}\n\nAnswer:\n${body}`,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.error(`[competitors] LLM call failed: HTTP ${res.status}`);
      return [];
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };
    console.log(`[competitors] tokens total=${json.usage?.total_tokens ?? 'unknown'}`);

    const content = json.choices?.[0]?.message?.content;
    if (!content) return [];

    const parsed: unknown = JSON.parse(content);
    if (!Array.isArray(parsed)) return [];

    return normalizeCompetitorNames(parsed as string[], ctx);
  } catch (err) {
    console.error('[competitors] LLM call threw or produced unparseable output:', err);
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
