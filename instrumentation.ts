/**
 * Runs once when the Next.js server boots (Node runtime only). Fails the
 * process fast if required env vars are missing, rather than surfacing a
 * confusing error on the first request that touches the DB or an engine.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('@/lib/env');
    getEnv();
  }
}
