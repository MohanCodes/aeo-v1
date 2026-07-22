import { ImageResponse } from 'next/og';
import { prisma } from '@/lib/db/client';

export const runtime = 'nodejs';
export const alt = 'AEO Visibility Report';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await prisma.snapshot.findUnique({
    where: { id },
    include: { engineResults: true },
  });

  const totalCollected = snapshot?.engineResults.reduce((sum, e) => sum + e.samplesCollected, 0) ?? 0;
  const totalMentions = snapshot?.engineResults.reduce((sum, e) => sum + e.mentionCount, 0) ?? 0;
  const headline = snapshot
    ? `${snapshot.brand} appeared in ${totalMentions} of ${totalCollected} AI answers`
    : 'AEO Visibility Report';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '80px',
          backgroundColor: '#0f172a',
          color: '#f8fafc',
          fontSize: 28,
        }}
      >
        <div style={{ fontSize: 24, letterSpacing: 4, textTransform: 'uppercase', color: '#94a3b8' }}>
          AEO Visibility Report
        </div>
        <div style={{ marginTop: 24, fontSize: 56, fontWeight: 600, lineHeight: 1.2, display: 'flex' }}>
          {headline}
        </div>
      </div>
    ),
    { ...size },
  );
}
