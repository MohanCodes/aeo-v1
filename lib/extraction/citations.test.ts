import { describe, it, expect } from 'vitest';
import { detectCitation } from './citations';
import fixtures from './__fixtures__/citations.json';

interface CitationFixture {
  name: string;
  domain: string;
  citedUrls: string[];
  body: string;
  expectedCited: boolean;
}

describe('detectCitation (fixture set)', () => {
  for (const fixture of fixtures as CitationFixture[]) {
    it(fixture.name, () => {
      const result = detectCitation(fixture.body, fixture.citedUrls, fixture.domain);
      expect(result.cited).toBe(fixture.expectedCited);
    });
  }
});
