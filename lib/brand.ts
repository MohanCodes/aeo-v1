import { generateAliases } from '@/lib/extraction/mentions';
import type { BrandContext } from '@/lib/extraction';

/** Strip scheme, www, path/query/hash, and lowercase — "https://www.acme.com/x" -> "acme.com". */
export function normalizeDomainInput(input: string): string {
  let value = input.trim().toLowerCase();
  value = value.replace(/^[a-z]+:\/\//, '');
  value = value.replace(/^www\./, '');
  value = value.split(/[/?#]/)[0] ?? value;
  return value;
}

export function deriveBrandFromDomain(domain: string): string {
  const label = domain.split('.')[0] ?? domain;
  return label
    .split(/[-_]/)
    .filter((w) => w.length > 0)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

export function buildBrandContext(rawBrand: string, rawDomain: string): BrandContext {
  const domain = normalizeDomainInput(rawDomain);
  const trimmedBrand = rawBrand.trim();
  const brand = trimmedBrand.length > 0 ? trimmedBrand : deriveBrandFromDomain(domain);
  const aliases = generateAliases(brand, domain);
  return { brand, domain, aliases };
}
