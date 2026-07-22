import { describe, it, expect } from 'vitest';
import { normalizeDomainInput, deriveBrandFromDomain, buildBrandContext } from './brand';

describe('normalizeDomainInput', () => {
  it('strips scheme, www, and path', () => {
    expect(normalizeDomainInput('https://www.Acme.com/pricing?x=1')).toBe('acme.com');
  });

  it('passes through a bare domain', () => {
    expect(normalizeDomainInput('acme.com')).toBe('acme.com');
  });
});

describe('deriveBrandFromDomain', () => {
  it('title-cases the second-level label', () => {
    expect(deriveBrandFromDomain('acme.com')).toBe('Acme');
  });

  it('splits on hyphens', () => {
    expect(deriveBrandFromDomain('widget-co.com')).toBe('Widget Co');
  });
});

describe('buildBrandContext', () => {
  it('derives brand from domain when brand is empty', () => {
    const ctx = buildBrandContext('', 'https://www.acme.com');
    expect(ctx.brand).toBe('Acme');
    expect(ctx.domain).toBe('acme.com');
    expect(ctx.aliases.length).toBeGreaterThan(0);
  });

  it('keeps an explicitly provided brand name', () => {
    const ctx = buildBrandContext('Acme Corp', 'acme.com');
    expect(ctx.brand).toBe('Acme Corp');
  });
});
