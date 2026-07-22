const MARKDOWN_LINK_RE = /\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g;
const BARE_URL_RE = /https?:\/\/[^\s)\]>"']+/g;

/** Strip scheme, www, path, query, and hash to get the bare hostname. */
export function normalizeToRegistrableDomain(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function domainMatches(candidate: string, target: string): boolean {
  return candidate === target || candidate.endsWith(`.${target}`);
}

/** Extract every URL the body references, whether markdown-linked or bare. */
export function extractInlineUrls(body: string): string[] {
  const urls = new Set<string>();
  for (const match of body.matchAll(MARKDOWN_LINK_RE)) {
    if (match[1]) urls.add(match[1]);
  }
  for (const match of body.matchAll(BARE_URL_RE)) {
    urls.add(match[0].replace(/[).,]+$/, ''));
  }
  return Array.from(urls);
}

export interface CitationResult {
  cited: boolean;
}

export function detectCitation(body: string, citedUrls: string[], domain: string): CitationResult {
  const target = domain.toLowerCase().replace(/^www\./, '');
  const candidates = [...citedUrls, ...extractInlineUrls(body)];

  for (const url of candidates) {
    const normalized = normalizeToRegistrableDomain(url);
    if (normalized && domainMatches(normalized, target)) {
      return { cited: true };
    }
  }

  return { cited: false };
}
