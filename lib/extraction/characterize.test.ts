import { describe, it, expect, vi, afterEach } from 'vitest';
import { characterize } from './characterize';
import type { BrandContext } from './index';

const ctx: BrandContext = { brand: 'Acme', domain: 'acme.com', aliases: ['Acme'] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('characterize (fail-soft)', () => {
  it('returns null when the HTTP call fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const result = await characterize('Acme is great.', ctx);
    expect(result).toBeNull();
  });

  it('returns null when the response body is not valid JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ choices: [{ message: { content: 'not json' } }] }),
      ),
    );
    const result = await characterize('Acme is great.', ctx);
    expect(result).toBeNull();
  });

  it('returns null when required fields are missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ choices: [{ message: { content: JSON.stringify({ sentiment: 'positive' }) } }] }),
      ),
    );
    const result = await characterize('Acme is great.', ctx);
    expect(result).toBeNull();
  });

  it('returns null when fetch throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    const result = await characterize('Acme is great.', ctx);
    expect(result).toBeNull();
  });

  it('parses a valid response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  sentiment: 'positive',
                  summary: 'Acme is well regarded.',
                  claims: ['Acme has 24/7 support.'],
                }),
              },
            },
          ],
        }),
      ),
    );
    const result = await characterize('Acme is great.', ctx);
    expect(result).toEqual({
      sentiment: 'positive',
      summary: 'Acme is well regarded.',
      claims: ['Acme has 24/7 support.'],
    });
  });
});
