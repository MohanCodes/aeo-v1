import type { EngineId, RawAnswer } from '@/lib/engines/types';
import type { Extraction } from '@/lib/extraction';

export interface EngineResult {
  engine: EngineId;
  displayName: string;
  samplesCollected: number; // may be < N if some failed
  samplesRequested: number;
  mentionCount: number;
  citationCount: number;
  /** Union of competitors across samples, ranked by frequency. */
  competitors: Array<{ name: string; count: number }>;
  characterization: Extraction['characterization']; // from the first successful sample
  failed: boolean;
}

export interface Snapshot {
  id: string;
  brand: string;
  domain: string;
  query: string;
  createdAt: Date;
  engines: EngineResult[];
  /** mentionCount summed / samplesCollected summed, 0..1 */
  visibilityRate: number;
  citationRate: number;
}

/** One collection+extraction attempt for a single (engine, sampleIndex) pair. */
export interface SampleResult {
  engine: EngineId;
  displayName: string;
  sampleIndex: number;
  /** Null if the adapter failed to collect this sample. */
  raw: RawAnswer | null;
  /** Null exactly when raw is null — there is nothing to extract from. */
  extraction: Extraction | null;
}

export interface SnapshotMeta {
  id: string;
  brand: string;
  domain: string;
  query: string;
  createdAt: Date;
}

function scoreEngine(engine: EngineId, displayName: string, samples: SampleResult[]): EngineResult {
  const collected = samples.filter((s) => s.extraction !== null);

  const competitorCounts = new Map<string, number>();
  for (const sample of collected) {
    for (const name of sample.extraction!.competitors) {
      competitorCounts.set(name, (competitorCounts.get(name) ?? 0) + 1);
    }
  }
  const competitors = Array.from(competitorCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    engine,
    displayName,
    samplesRequested: samples.length,
    samplesCollected: collected.length,
    mentionCount: collected.filter((s) => s.extraction!.mentioned).length,
    citationCount: collected.filter((s) => s.extraction!.cited).length,
    competitors,
    characterization: collected[0]?.extraction!.characterization ?? null,
    failed: collected.length === 0,
  };
}

/** Pure aggregation: samples -> Snapshot. No network, no I/O. */
export function score(samples: SampleResult[], meta: SnapshotMeta): Snapshot {
  const engineOrder: EngineId[] = [];
  const displayNames = new Map<EngineId, string>();
  const byEngine = new Map<EngineId, SampleResult[]>();

  for (const sample of samples) {
    if (!byEngine.has(sample.engine)) {
      byEngine.set(sample.engine, []);
      engineOrder.push(sample.engine);
      displayNames.set(sample.engine, sample.displayName);
    }
    byEngine.get(sample.engine)!.push(sample);
  }

  const engines = engineOrder.map((engine) =>
    scoreEngine(engine, displayNames.get(engine)!, byEngine.get(engine)!),
  );

  const totalCollected = engines.reduce((sum, e) => sum + e.samplesCollected, 0);
  const totalMentions = engines.reduce((sum, e) => sum + e.mentionCount, 0);
  const totalCitations = engines.reduce((sum, e) => sum + e.citationCount, 0);

  return {
    id: meta.id,
    brand: meta.brand,
    domain: meta.domain,
    query: meta.query,
    createdAt: meta.createdAt,
    engines,
    visibilityRate: totalCollected > 0 ? totalMentions / totalCollected : 0,
    citationRate: totalCollected > 0 ? totalCitations / totalCollected : 0,
  };
}
