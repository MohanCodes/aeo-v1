import { buildBrandContext } from '@/lib/brand';
import { runCheck, type RunEvent } from '@/lib/run';

export const runtime = 'nodejs';

const MAX_QUERY_LENGTH = 500;

interface CheckRequestBody {
  domain?: unknown;
  brand?: unknown;
  query?: unknown;
}

function badRequest(message: string): Response {
  return Response.json({ error: message }, { status: 400 });
}

export async function POST(req: Request): Promise<Response> {
  let body: CheckRequestBody;
  try {
    body = await req.json();
  } catch {
    return badRequest('Request body must be JSON.');
  }

  const domainInput = body.domain;
  const queryInput = body.query;

  if (typeof domainInput !== 'string' || domainInput.trim().length === 0) {
    return badRequest('domain is required.');
  }
  if (typeof queryInput !== 'string' || queryInput.trim().length === 0) {
    return badRequest('query is required.');
  }
  if (queryInput.length > MAX_QUERY_LENGTH) {
    return badRequest(`query must be ${MAX_QUERY_LENGTH} characters or fewer.`);
  }

  const brandInput = typeof body.brand === 'string' ? body.brand : '';
  const ctx = buildBrandContext(brandInput, domainInput);
  const query = queryInput.trim();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: RunEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        const snapshotId = await runCheck({ ctx, query }, emit);
        emit({ type: 'done', snapshotId });
      } catch (err) {
        console.error('[api/check] run failed:', err);
        emit({ type: 'error', message: 'Something went wrong running this check.' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
