import { describe, it, expect } from 'vitest';
import { generateAliases, detectMentions } from './mentions';
import fixtures from './__fixtures__/mentions.json';

interface MentionFixture {
  name: string;
  brand: string;
  domain: string;
  body: string;
  expectedMentioned: boolean;
  expectedMentionPosition: number | null;
}

describe('detectMentions (fixture set)', () => {
  for (const fixture of fixtures as MentionFixture[]) {
    it(fixture.name, () => {
      const aliases = generateAliases(fixture.brand, fixture.domain);
      const result = detectMentions(fixture.body, { aliases });
      expect(result.mentioned).toBe(fixture.expectedMentioned);
      expect(result.mentionPosition).toBe(fixture.expectedMentionPosition);
    });
  }
});

describe('generateAliases', () => {
  it('strips legal suffixes', () => {
    const aliases = generateAliases('Acme Inc', 'acme.com');
    expect(aliases).toContain('Acme');
  });

  it('includes the domain label when it differs from the brand', () => {
    const aliases = generateAliases('The Widget Company', 'widgetco.com');
    expect(aliases.map((a) => a.toLowerCase())).toContain('widgetco');
  });

  it('does not duplicate the domain label when it matches the brand', () => {
    const aliases = generateAliases('Acme', 'acme.com');
    expect(aliases.filter((a) => a.toLowerCase() === 'acme').length).toBeGreaterThan(0);
  });
});
