'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type RunEvent =
  | { type: 'sample-start'; engine: string; displayName: string; sampleIndex: number; samplesRequested: number }
  | { type: 'sample-done'; engine: string; sampleIndex: number; success: boolean }
  | { type: 'done'; snapshotId: string }
  | { type: 'error'; message: string };

interface SampleProgress {
  key: string;
  displayName: string;
  sampleIndex: number;
  samplesRequested: number;
  status: 'running' | 'done' | 'failed';
}

const EXAMPLE_QUESTION_PLACEHOLDER = 'What’s the best [type of product] for [your use case]?';

function looksLikeDomain(value: string): boolean {
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(value.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] ?? '');
}

function deriveBrandFromDomain(domain: string): string {
  const label = domain.split('.')[0] ?? domain;
  return label
    .split(/[-_]/)
    .filter((w) => w.length > 0)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

export default function HomePage() {
  const router = useRouter();
  const [domain, setDomain] = useState('');
  const [brand, setBrand] = useState('');
  const [brandTouched, setBrandTouched] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'idle' | 'running' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<SampleProgress[]>([]);
  const progressRef = useRef<SampleProgress[]>([]);

  function handleDomainChange(value: string) {
    setDomain(value);
    if (!brandTouched && looksLikeDomain(value)) {
      const normalized = value.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] ?? value;
      setBrand(deriveBrandFromDomain(normalized));
    }
  }

  function upsertProgress(update: Partial<SampleProgress> & { key: string }) {
    const list = progressRef.current;
    const idx = list.findIndex((p) => p.key === update.key);
    if (idx >= 0) {
      list[idx] = { ...list[idx]!, ...update } as SampleProgress;
    } else {
      list.push(update as SampleProgress);
    }
    progressRef.current = [...list];
    setProgress(progressRef.current);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus('running');
    setErrorMessage(null);
    progressRef.current = [];
    setProgress([]);

    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, brand, query }),
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? 'Something went wrong starting this check.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (!line) continue;

          const event = JSON.parse(line) as RunEvent;
          if (event.type === 'sample-start') {
            upsertProgress({
              key: `${event.engine}-${event.sampleIndex}`,
              displayName: event.displayName,
              sampleIndex: event.sampleIndex,
              samplesRequested: event.samplesRequested,
              status: 'running',
            });
          } else if (event.type === 'sample-done') {
            upsertProgress({
              key: `${event.engine}-${event.sampleIndex}`,
              status: event.success ? 'done' : 'failed',
            });
          } else if (event.type === 'done') {
            router.push(`/r/${event.snapshotId}`);
            return;
          } else if (event.type === 'error') {
            throw new Error(event.message);
          }
        }
      }
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-16">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">AEO Visibility Checker</h1>
        <p className="mt-2 text-slate-600">
          See whether AI answer engines mention your brand — and who they mention instead.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-slate-700">Your website</span>
          <input
            required
            type="text"
            placeholder="acme.com"
            value={domain}
            onChange={(e) => handleDomainChange(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 focus:border-slate-500 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-slate-700">Brand name</span>
          <input
            required
            type="text"
            placeholder="Acme"
            value={brand}
            onChange={(e) => {
              setBrandTouched(true);
              setBrand(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 focus:border-slate-500 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-slate-700">Question to ask AI</span>
          <textarea
            required
            rows={3}
            placeholder={EXAMPLE_QUESTION_PLACEHOLDER}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 focus:border-slate-500 focus:outline-none"
          />
        </label>

        <button
          type="submit"
          disabled={status === 'running'}
          className="rounded-md bg-slate-900 px-4 py-2.5 font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          {status === 'running' ? 'Checking…' : 'Check my visibility'}
        </button>
      </form>

      {status === 'running' && (
        <div className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-4">
          <p className="text-sm font-medium text-slate-700">Querying AI answer engines…</p>
          <ul className="flex flex-col gap-1 text-sm text-slate-600">
            {progress.map((p) => (
              <li key={p.key} className="flex items-center gap-2">
                <span
                  className={
                    p.status === 'done'
                      ? 'text-green-600'
                      : p.status === 'failed'
                        ? 'text-red-600'
                        : 'text-slate-400'
                  }
                >
                  {p.status === 'done' ? '✓' : p.status === 'failed' ? '✕' : '…'}
                </span>
                <span>
                  {p.displayName} — sample {p.sampleIndex + 1} of {p.samplesRequested}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {status === 'error' && (
        <div className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">{errorMessage}</p>
          <button
            onClick={() => setStatus('idle')}
            className="self-start rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      )}
    </main>
  );
}
