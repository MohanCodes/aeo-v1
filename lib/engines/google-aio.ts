import type { EngineAdapter } from './types';

/**
 * Google AI Overviews has no public API. Per CLAUDE.md section 14, browser
 * automation to scrape it is out of scope for Phase 1 pending legal review.
 * This adapter is stubbed and intentionally disabled in the registry.
 *
 * TODO(phase2): implement once an official API exists or automation is
 * legally cleared.
 */
export const googleAioAdapter: EngineAdapter = {
  id: 'google-aio',
  displayName: 'Google AI Overviews',
  async collect() {
    console.error('[google-aio] adapter is stubbed and should not be enabled in the registry');
    return null;
  },
};
