import { randomUUID } from 'node:crypto';
import { getEnv } from '@/lib/env';
import { ENABLED_ENGINES } from '@/lib/engines/registry';
import type { EngineAdapter, EngineId, RawAnswer } from '@/lib/engines/types';
import { extract, type BrandContext } from '@/lib/extraction';
import { putRaw } from '@/lib/storage/blob';
import { score, type SampleResult, type Snapshot } from '@/lib/scoring';
import { prisma } from '@/lib/db/client';

export type RunEvent =
  | { type: 'sample-start'; engine: EngineId; displayName: string; sampleIndex: number; samplesRequested: number }
  | { type: 'sample-done'; engine: EngineId; sampleIndex: number; success: boolean }
  | { type: 'done'; snapshotId: string }
  | { type: 'error'; message: string };

export interface RunInput {
  ctx: BrandContext;
  query: string;
}

interface InternalSampleResult extends SampleResult {
  observationId: string | null;
  blobKey: string | null;
  failureNote: string | null;
}

function sleep(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));
}

async function runOneSample(
  adapter: EngineAdapter,
  sampleIndex: number,
  samplesRequested: number,
  ctx: BrandContext,
  query: string,
  onEvent: (e: RunEvent) => void,
): Promise<InternalSampleResult> {
  onEvent({
    type: 'sample-start',
    engine: adapter.id,
    displayName: adapter.displayName,
    sampleIndex,
    samplesRequested,
  });

  const base = { engine: adapter.id, displayName: adapter.displayName, sampleIndex };

  let raw: RawAnswer | null;
  try {
    raw = await adapter.collect({ query, locale: 'en-US', sampleIndex });
  } catch (err) {
    // EngineAdapter.collect must not throw, but guard anyway — a failing
    // engine degrades, it never fails the run.
    console.error(`[run] ${adapter.id} sample ${sampleIndex} threw unexpectedly:`, err);
    raw = null;
  }

  if (!raw) {
    onEvent({ type: 'sample-done', engine: adapter.id, sampleIndex, success: false });
    return { ...base, raw: null, extraction: null, observationId: null, blobKey: null, failureNote: 'collection failed' };
  }

  const observationId = randomUUID();
  let blobKey: string;
  try {
    blobKey = await putRaw(observationId, raw);
  } catch (err) {
    // Blob write failure is loud: never proceed to parse an answer we
    // didn't persist. This sample is discarded, not the whole run.
    console.error(`[run] blob write failed for ${adapter.id} sample ${sampleIndex}:`, err);
    onEvent({ type: 'sample-done', engine: adapter.id, sampleIndex, success: false });
    return {
      ...base,
      raw: null,
      extraction: null,
      observationId,
      blobKey: null,
      failureNote: 'blob write failed',
    };
  }

  const extraction = await extract(raw, ctx);
  onEvent({ type: 'sample-done', engine: adapter.id, sampleIndex, success: true });

  return { ...base, raw, extraction, observationId, blobKey, failureNote: null };
}

async function persistSnapshot(snapshot: Snapshot, samples: InternalSampleResult[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.snapshot.create({
      data: {
        id: snapshot.id,
        brand: snapshot.brand,
        domain: snapshot.domain,
        query: snapshot.query,
        createdAt: snapshot.createdAt,
        visibilityRate: snapshot.visibilityRate,
        citationRate: snapshot.citationRate,
        failed: snapshot.engines.every((e) => e.failed),
      },
    });

    for (const sample of samples) {
      const observation = await tx.observation.create({
        data: {
          id: sample.observationId ?? randomUUID(),
          snapshotId: snapshot.id,
          engine: sample.engine,
          sampleIndex: sample.sampleIndex,
          collectedAt: sample.raw?.collectedAt ?? null,
          rawBlobKey: sample.blobKey,
          failed: sample.extraction === null,
          failureNote: sample.failureNote,
        },
      });

      if (sample.extraction) {
        await tx.extraction.create({
          data: {
            observationId: observation.id,
            extractorVersion: sample.extraction.extractorVersion,
            mentioned: sample.extraction.mentioned,
            mentionPosition: sample.extraction.mentionPosition,
            cited: sample.extraction.cited,
            competitors: sample.extraction.competitors,
            sentiment: sample.extraction.characterization?.sentiment ?? null,
            summary: sample.extraction.characterization?.summary ?? null,
            claims: sample.extraction.characterization?.claims ?? null,
          },
        });
      }
    }

    for (const engineResult of snapshot.engines) {
      await tx.engineResultRow.create({
        data: {
          snapshotId: snapshot.id,
          engine: engineResult.engine,
          displayName: engineResult.displayName,
          samplesRequested: engineResult.samplesRequested,
          samplesCollected: engineResult.samplesCollected,
          mentionCount: engineResult.mentionCount,
          citationCount: engineResult.citationCount,
          competitors: engineResult.competitors,
          sentiment: engineResult.characterization?.sentiment ?? null,
          summary: engineResult.characterization?.summary ?? null,
          claims: engineResult.characterization?.claims ?? null,
          failed: engineResult.failed,
        },
      });
    }
  });
}

/**
 * Orchestrates one full run: collect -> persist raw -> extract, across every
 * enabled engine at SAMPLE_COUNT samples each, scores the result, and
 * persists it. Respects RUN_TIMEOUT_MS as a whole-run budget — on timeout,
 * whatever samples finished are scored and returned; nothing in flight
 * blocks the response.
 *
 * TODO(phase2): aggregate per-call token usage (currently only logged per
 * call) into a single per-run cost figure.
 */
export async function runCheck(input: RunInput, onEvent: (e: RunEvent) => void): Promise<string> {
  const env = getEnv();
  const ctx = input.ctx;

  const samplesRequested = env.SAMPLE_COUNT;
  const tasks: Promise<InternalSampleResult>[] = [];

  for (const adapter of ENABLED_ENGINES) {
    for (let sampleIndex = 0; sampleIndex < samplesRequested; sampleIndex++) {
      tasks.push(runOneSample(adapter, sampleIndex, samplesRequested, ctx, input.query, onEvent));
    }
  }

  const results: InternalSampleResult[] = [];
  const trackedTasks = tasks.map((t) =>
    t.then((r) => {
      results.push(r);
      return r;
    }),
  );

  await Promise.race([Promise.allSettled(trackedTasks), sleep(env.RUN_TIMEOUT_MS)]);

  const snapshotId = randomUUID();
  const snapshot = score(results, {
    id: snapshotId,
    brand: ctx.brand,
    domain: ctx.domain,
    query: input.query,
    createdAt: new Date(),
  });

  await persistSnapshot(snapshot, results);

  return snapshotId;
}
