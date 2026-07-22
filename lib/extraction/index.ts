import type { RawAnswer } from '@/lib/engines/types';
import { detectMentions } from './mentions';
import { detectCitation } from './citations';
import { detectCompetitors } from './competitors';
import { characterize } from './characterize';

export const EXTRACTOR_VERSION = 1;

export interface BrandContext {
  /** Canonical brand name as entered by user. */
  brand: string;
  /** Registrable domain, e.g. "acme.com" — no scheme, no www. */
  domain: string;
  /** Generated alias set: casings, common abbreviations, legal suffixes stripped. */
  aliases: string[];
}

export interface Extraction {
  extractorVersion: number;
  mentioned: boolean;
  /** 0-indexed sentence position of first mention; null if absent. */
  mentionPosition: number | null;
  cited: boolean;
  /** Other brands named in the answer, normalized. */
  competitors: string[];
  /** Null if the LLM characterization step failed or was skipped. */
  characterization: {
    sentiment: 'positive' | 'neutral' | 'negative';
    summary: string; // one sentence, <= 140 chars
    claims: string[]; // factual assertions made about the brand
  } | null;
}

/**
 * Deterministic fields (mentioned, mentionPosition, cited) are pure and
 * re-runnable offline over stored raws with no network at all. competitors
 * and characterization are each an isolated, individually fail-soft LLM
 * pass — see CLAUDE.md section 7 vs. section 4 note below.
 *
 * NOTE: CLAUDE.md section 4 says extraction has "no network calls except
 * the optional LLM characterization step," singular — but section 7
 * explicitly specifies competitor detection as its own LLM pass too. Both
 * are implemented as isolated, individually-failable LLM calls (matching
 * section 7 and the general fail-soft principle in section 9); flagged to
 * the requester as a spec inconsistency rather than silently resolved.
 */
export async function extract(raw: RawAnswer, ctx: BrandContext): Promise<Extraction> {
  const { mentioned, mentionPosition } = detectMentions(raw.body, ctx);
  const { cited } = detectCitation(raw.body, raw.citedUrls, ctx.domain);

  const competitors = await detectCompetitors(raw.body, ctx);
  const characterization = mentioned ? await characterize(raw.body, ctx) : null;

  return {
    extractorVersion: EXTRACTOR_VERSION,
    mentioned,
    mentionPosition,
    cited,
    competitors,
    characterization,
  };
}
