// Dummy values so getEnv() doesn't throw in unit tests that never make a
// real network call. Never used against a live API.
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
process.env.BLOB_ENDPOINT ??= 'https://blob.test.local';
process.env.BLOB_ACCESS_KEY ??= 'test-access-key';
process.env.BLOB_SECRET_KEY ??= 'test-secret-key';
process.env.BLOB_BUCKET ??= 'test-bucket';
process.env.OPENAI_API_KEY ??= 'test-openai-key';
process.env.PERPLEXITY_API_KEY ??= 'test-perplexity-key';
process.env.SAMPLE_COUNT ??= '3';
process.env.RUN_TIMEOUT_MS ??= '45000';
