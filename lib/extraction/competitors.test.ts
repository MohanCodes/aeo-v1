import { describe, it, expect, vi, afterEach } from 'vitest';
import { detectCompetitors } from './competitors';
import type { BrandContext } from './index';

const ctx: BrandContext = { brand: 'Acme', domain: 'acme.com', aliases: ['Acme', 'acme'] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('detectCompetitors (fail-soft)', () => {
  it('returns [] when the HTTP call fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const result = await detectCompetitors('Acme vs Widgetco', ctx);
    expect(result).toEqual([]);
  });

  it('returns [] when fetch throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    const result = await detectCompetitors('Acme vs Widgetco', ctx);
    expect(result).toEqual([]);
  });

  it('excludes the customer\'s own brand and dedupes/normalizes names', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify(['Widgetco Inc', 'widgetco', 'Acme', 'GADGET CO LLC']),
              },
            },
          ],
        }),
      ),
    );
    const result = await detectCompetitors('...', ctx);
    expect(result).toEqual(['Widgetco', 'Gadget Co']);
  });

  it('caps results at 10', async () => {
    const names = Array.from({ length: 15 }, (_, i) => `Company ${i}`);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(names) } }] })),
    );
    const result = await detectCompetitors('...', ctx);
    expect(result).toHaveLength(10);
  });
});
