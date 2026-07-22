import { notFound } from 'next/navigation';
import Link from 'next/link';
import { prisma } from '@/lib/db/client';
import { captureEmail } from './actions';
import { EmailCaptureForm } from './email-capture-form';

interface CompetitorCount {
  name: string;
  count: number;
}

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await prisma.snapshot.findUnique({
    where: { id },
    include: { engineResults: true },
  });

  if (!snapshot) notFound();

  const engines = snapshot.engineResults;
  const totalCollected = engines.reduce((sum, e) => sum + e.samplesCollected, 0);
  const totalMentions = engines.reduce((sum, e) => sum + e.mentionCount, 0);

  // Per CLAUDE.md section 9: all engines failing renders an explicit error
  // state with a retry path, never a fake empty result.
  if (snapshot.failed || totalCollected === 0) {
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-16">
        <h1 className="text-2xl font-semibold">We couldn’t reach any AI engines just now</h1>
        <p className="text-slate-600">
          Every engine failed to respond for this check. This is usually transient — try again in a moment.
        </p>
        <Link
          href="/"
          className="self-start rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700"
        >
          Try again
        </Link>
      </main>
    );
  }

  const competitorTotals = new Map<string, number>();
  for (const engine of engines) {
    const list = (engine.competitors as unknown as CompetitorCount[] | null) ?? [];
    for (const c of list) {
      competitorTotals.set(c.name, (competitorTotals.get(c.name) ?? 0) + c.count);
    }
  }
  const topCompetitors = Array.from(competitorTotals.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const claims = Array.from(
    new Set(engines.flatMap((e) => (e.claims as unknown as string[] | null) ?? [])),
  );

  const boundCaptureEmail = captureEmail.bind(null, snapshot.id);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-10 px-6 py-16">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-wide text-slate-500">AEO Visibility Report</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Your brand appeared in {totalMentions} of {totalCollected} AI answers.
        </h1>
        <p className="text-slate-600">
          For “{snapshot.brand}” ({snapshot.domain}) on: “{snapshot.query}”
        </p>
      </header>

      {topCompetitors.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-lg font-semibold text-amber-900">Who showed up instead</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {topCompetitors.map((c) => (
              <li
                key={c.name}
                className="rounded-full border border-amber-300 bg-white px-3 py-1 text-sm font-medium text-amber-900"
              >
                {c.name} <span className="text-amber-600">×{c.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        {engines.map((engine) => {
          const competitors = (engine.competitors as unknown as CompetitorCount[] | null) ?? [];
          return (
            <div key={engine.id} className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-semibold">{engine.displayName}</h3>
              {engine.failed ? (
                <p className="mt-2 text-sm text-red-600">This engine didn’t respond for this run.</p>
              ) : (
                <>
                  <p className="mt-2 text-sm text-slate-600">
                    Mentioned in {engine.mentionCount} of {engine.samplesCollected} answers
                  </p>
                  <p className="text-sm text-slate-600">
                    Cited your site as a source: {engine.citationCount > 0 ? 'Yes' : 'No'}
                  </p>
                  {engine.summary && (
                    <p className="mt-3 text-sm italic text-slate-700">“{engine.summary}”</p>
                  )}
                  {competitors.length > 0 && (
                    <p className="mt-3 text-xs text-slate-500">
                      Competitors mentioned: {competitors.map((c) => c.name).join(', ')}
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
      </section>

      {claims.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">What AI says about you</h2>
          <ul className="mt-3 list-disc pl-5 text-sm text-slate-700">
            {claims.map((claim) => (
              <li key={claim}>{claim}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Want to track this over time?</h2>
        <p className="mt-1 text-sm text-slate-600">
          Leave your email and we’ll let you know when weekly monitoring is available.
        </p>
        <div className="mt-3">
          <EmailCaptureForm action={boundCaptureEmail} />
        </div>
      </section>
    </main>
  );
}
