import type { BrandContext } from './index';

const LEGAL_SUFFIXES = ['inc', 'llc', 'ltd', 'corp', 'corporation', 'co', 'gmbh', 'limited'];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLegalSuffixes(name: string): string {
  const words = name.trim().split(/\s+/);
  while (words.length > 1) {
    const last = words[words.length - 1]!.toLowerCase().replace(/[.,]/g, '');
    if (LEGAL_SUFFIXES.includes(last)) {
      words.pop();
    } else {
      break;
    }
  }
  return words.join(' ');
}

function stripPunctuation(name: string): string {
  return name.replace(/[.,!?;:'"]/g, '').trim();
}

/**
 * Generate the alias set for a brand: original, lowercase, legal-suffix
 * stripped, punctuation stripped, and the domain's second-level label if it
 * differs from the brand name.
 */
export function generateAliases(brand: string, domain: string): string[] {
  const aliases = new Set<string>();

  const trimmedBrand = brand.trim();
  if (trimmedBrand.length === 0) return [];

  aliases.add(trimmedBrand);
  aliases.add(trimmedBrand.toLowerCase());

  const suffixStripped = stripLegalSuffixes(trimmedBrand);
  aliases.add(suffixStripped);
  aliases.add(suffixStripped.toLowerCase());

  const punctuationStripped = stripPunctuation(suffixStripped);
  if (punctuationStripped.length > 0) {
    aliases.add(punctuationStripped);
    aliases.add(punctuationStripped.toLowerCase());
  }

  const label = domain.split('.')[0];
  if (label && label.toLowerCase() !== trimmedBrand.toLowerCase()) {
    aliases.add(label);
  }

  return Array.from(aliases).filter((a) => a.trim().length > 0);
}

/** Naive sentence splitter — good enough for locating a mention's sentence index. */
export function splitSentences(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  return trimmed.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);
}

export interface MentionResult {
  mentioned: boolean;
  mentionPosition: number | null;
}

/**
 * Word-boundary-anchored, case-insensitive alias matching. Never
 * substring-matches — "Ford" must not match "Bradford" ("d" and "f" are both
 * word characters, so \b does not fall between them).
 */
export function detectMentions(body: string, ctx: Pick<BrandContext, 'aliases'>): MentionResult {
  const sentences = splitSentences(body);
  const patterns = ctx.aliases
    .filter((alias) => alias.trim().length > 0)
    .map((alias) => new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i'));

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i]!;
    if (patterns.some((pattern) => pattern.test(sentence))) {
      return { mentioned: true, mentionPosition: i };
    }
  }

  return { mentioned: false, mentionPosition: null };
}
