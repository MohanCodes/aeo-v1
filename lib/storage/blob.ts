import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getEnv } from '@/lib/env';

let client: S3Client | null = null;

function getClient(): S3Client {
  if (client) return client;
  const env = getEnv();
  client = new S3Client({
    endpoint: env.BLOB_ENDPOINT,
    region: process.env.BLOB_REGION ?? 'auto',
    credentials: {
      accessKeyId: env.BLOB_ACCESS_KEY,
      secretAccessKey: env.BLOB_SECRET_KEY,
    },
    forcePathStyle: true,
  });
  return client;
}

function rawAnswerKey(observationId: string): string {
  return `raw-answers/${observationId}.json`;
}

/**
 * Write a raw answer verbatim, keyed by observation id. Per CLAUDE.md
 * section 9, a failed write must fail loudly — callers must not proceed to
 * parse an answer that was never persisted.
 */
export async function putRaw(observationId: string, payload: unknown): Promise<string> {
  const env = getEnv();
  const key = rawAnswerKey(observationId);

  await getClient().send(
    new PutObjectCommand({
      Bucket: env.BLOB_BUCKET,
      Key: key,
      Body: JSON.stringify(payload),
      ContentType: 'application/json',
    }),
  );

  return key;
}

export async function getRaw(observationId: string): Promise<unknown> {
  const env = getEnv();
  const key = rawAnswerKey(observationId);

  const result = await getClient().send(
    new GetObjectCommand({
      Bucket: env.BLOB_BUCKET,
      Key: key,
    }),
  );

  const body = await result.Body?.transformToString();
  if (!body) {
    throw new Error(`Raw answer body empty for observation ${observationId}`);
  }

  return JSON.parse(body);
}
