'use client';

import { useState, useTransition } from 'react';
import type { CaptureEmailResult } from './actions';

export function EmailCaptureForm({
  action,
}: {
  action: (formData: FormData) => Promise<CaptureEmailResult>;
}) {
  const [result, setResult] = useState<CaptureEmailResult | null>(null);
  const [isPending, startTransition] = useTransition();

  if (result?.ok) {
    return <p className="text-sm text-slate-600">You’re on the list — we’ll be in touch.</p>;
  }

  return (
    <form
      action={(formData) => {
        startTransition(async () => {
          setResult(await action(formData));
        });
      }}
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
    >
      <input
        type="email"
        name="email"
        required
        placeholder="you@company.com"
        className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:flex-1"
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {isPending ? 'Submitting…' : 'Monitor this weekly'}
      </button>
      {result?.error && <p className="text-sm text-red-600 sm:ml-2 sm:self-center">{result.error}</p>}
    </form>
  );
}
