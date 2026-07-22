# AEO Visibility Checker (Phase 1)

A public, no-auth tool: enter a brand/domain and a question, and see whether
AI answer engines (ChatGPT, Perplexity) mention the brand, cite its domain,
and which competitors show up instead.

See `CLAUDE.md` for the full product/architecture spec this implementation
follows.

## Stack

Next.js (App Router) + TypeScript strict, Tailwind, Prisma/Postgres, an
S3-compatible blob store for raw answers, no queue (inline + streaming).

## Setup

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL, blob creds, OPENAI_API_KEY, PERPLEXITY_API_KEY
npx prisma migrate dev
npm run dev
```

The app fails fast on boot if any required env var in `.env.example` is
missing — see `lib/env.ts`.

## Testing

```bash
npm test        # fixture-based extraction tests + unit tests, no network/API keys required
npm run typecheck
npm run build
```

The extraction test suite (`lib/extraction/*.test.ts`) is the test suite
that matters per the spec: deterministic mention/citation detection is
checked against a 20-case fixture set (`lib/extraction/__fixtures__/`)
including substring traps (Ford/Bradford, Slack/slacking, Notion/notional).
LLM-calling steps (`competitors.ts`, `characterize.ts`) are tested with
`fetch` mocked so the suite runs offline.

## Directory structure

See `CLAUDE.md` section 5. Notable additions beyond the spec's fixed
interfaces: `lib/brand.ts` (domain/brand normalization + alias context
building) and `lib/run.ts` (the collect → persist-raw → extract → score →
persist orchestration used by `app/api/check/route.ts`).

## Known simplifications (Phase 1)

- `google-aio` engine adapter is stubbed and disabled — see
  `lib/engines/google-aio.ts` and CLAUDE.md section 14.
- Email capture stores the address and sends nothing (`app/r/[id]/actions.ts`).
- Per-call LLM token usage is logged to stdout; a single aggregated
  per-run cost figure is a `TODO(phase2)` in `lib/run.ts`.
