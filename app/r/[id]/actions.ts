'use server';

import { prisma } from '@/lib/db/client';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CaptureEmailResult {
  ok: boolean;
  error?: string;
}

/**
 * Phase 1: stores the email against this snapshot and sends nothing.
 * TODO(phase2): wire up actual weekly monitoring emails.
 */
export async function captureEmail(snapshotId: string, formData: FormData): Promise<CaptureEmailResult> {
  const email = String(formData.get('email') ?? '').trim();

  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }

  await prisma.emailCapture.create({ data: { email, snapshotId } });

  return { ok: true };
}
