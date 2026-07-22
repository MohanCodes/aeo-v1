/**
 * Fail-fast environment validation. Never default an API key to an empty
 * string — an empty key silently produces confusing 401s deep in an engine
 * adapter instead of a clear startup error.
 */

const REQUIRED_VARS = [
  'DATABASE_URL',
  'BLOB_ENDPOINT',
  'BLOB_ACCESS_KEY',
  'BLOB_SECRET_KEY',
  'BLOB_BUCKET',
  'OPENAI_API_KEY',
  'PERPLEXITY_API_KEY',
] as const;

type RequiredVar = (typeof REQUIRED_VARS)[number];

export interface Env {
  DATABASE_URL: string;
  BLOB_ENDPOINT: string;
  BLOB_ACCESS_KEY: string;
  BLOB_SECRET_KEY: string;
  BLOB_BUCKET: string;
  OPENAI_API_KEY: string;
  PERPLEXITY_API_KEY: string;
  SAMPLE_COUNT: number;
  RUN_TIMEOUT_MS: number;
}

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;

  const missing: RequiredVar[] = [];
  const values: Partial<Record<RequiredVar, string>> = {};

  for (const key of REQUIRED_VARS) {
    const value = process.env[key];
    if (!value || value.length === 0) {
      missing.push(key);
    } else {
      values[key] = value;
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'See .env.example for the full list.',
    );
  }

  const sampleCount = Number.parseInt(process.env.SAMPLE_COUNT ?? '3', 10);
  const runTimeoutMs = Number.parseInt(process.env.RUN_TIMEOUT_MS ?? '45000', 10);

  if (!Number.isFinite(sampleCount) || sampleCount < 1) {
    throw new Error(`SAMPLE_COUNT must be a positive integer, got: ${process.env.SAMPLE_COUNT}`);
  }
  if (!Number.isFinite(runTimeoutMs) || runTimeoutMs < 1) {
    throw new Error(`RUN_TIMEOUT_MS must be a positive integer, got: ${process.env.RUN_TIMEOUT_MS}`);
  }

  cached = {
    DATABASE_URL: values.DATABASE_URL!,
    BLOB_ENDPOINT: values.BLOB_ENDPOINT!,
    BLOB_ACCESS_KEY: values.BLOB_ACCESS_KEY!,
    BLOB_SECRET_KEY: values.BLOB_SECRET_KEY!,
    BLOB_BUCKET: values.BLOB_BUCKET!,
    OPENAI_API_KEY: values.OPENAI_API_KEY!,
    PERPLEXITY_API_KEY: values.PERPLEXITY_API_KEY!,
    SAMPLE_COUNT: sampleCount,
    RUN_TIMEOUT_MS: runTimeoutMs,
  };

  return cached;
}
