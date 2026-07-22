# CLAUDE.md — AEO Visibility Checker (Phase 1)

> Implementation spec for Claude Code. Scope is **Phase 1 only**: the free single-query snapshot tool. Do not build Phase 2+ features. When a decision is ambiguous, prefer the simplest thing that satisfies the acceptance criteria and leave a `// TODO(phase2):` comment.

---

## 1. What we're building

A public, no-auth web tool. User enters a brand/domain and a question. We ask that question to multiple AI answer engines, then show:

- whether the brand was mentioned, per engine
- whether the brand's domain was cited as a source, per engine
- which competitors appeared instead
- how the brand was characterized (one-line summary, sentiment)

One query, one snapshot, results in under 30 seconds. No accounts, no persistence beyond a shareable result page.

**Success = a marketer runs it, sees something uncomfortable about their brand, and shares the result link.** Optimize every decision for that outcome.

---

## 2. Non-goals (do not build)

- Authentication, accounts, billing
- Scheduled/recurring runs
- Multi-query projects, dashboards, historical trends
- Recommendation engine
- Any admin UI

---

## 3. Stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | Next.js (App Router), TypeScript strict | One deploy target, server actions for the collection path |
| Styling | Tailwind | Speed |
| DB | Postgres via Prisma | Results persistence for shareable links |
| Blob storage | S3-compatible | Raw answer payloads |
| Queue | None in Phase 1 | Requests run inline with streaming; add a queue in Phase 2 |
| Hosting | Vercel + managed Postgres | No infra work |

Do not add dependencies beyond these without flagging it. No ORM other than Prisma. No state management library — server components plus `useState` is sufficient.

---

## 4. Architecture constraints (non-negotiable)

These carry forward to later phases; violating them creates expensive rework.

1. **Raw answers are immutable and always stored.** Every engine response is written to blob storage verbatim, before any parsing, keyed by observation id. Never parse-then-discard.
2. **Extraction is a pure function of the raw answer.** `extract(raw: RawAnswer, ctx: BrandContext) -> Extraction`. No network calls inside extraction except the optional LLM characterization step, which is isolated behind its own interface. Extraction must be re-runnable offline over stored raws.
3. **Extractor version is stamped on every Extraction row.** Bump `EXTRACTOR_VERSION` on any logic change.
4. **Engines are adapters behind one interface.** Adding an engine must require zero changes outside its own file plus a registry entry.
5. **A failing engine degrades, never fails the run.** Partial results always render.
6. **Visibility is a distribution, not a boolean.** Even in Phase 1, sample each engine `N=3` times and report "mentioned in 2 of 3 responses." Do not collapse to yes/no anywhere in the data model.

---

## 5. Directory structure

```
/app
  /page.tsx                    — input form
  /r/[id]/page.tsx             — shareable result page (server component)
  /api/check/route.ts          — POST: kicks off a run, streams progress
/lib
  /engines
    types.ts                   — EngineAdapter interface, RawAnswer
    registry.ts                — enabled engines
    openai.ts
    perplexity.ts
    google-aio.ts
  /extraction
    index.ts                   — extract(), EXTRACTOR_VERSION
    mentions.ts                — deterministic brand/alias matching
    citations.ts                — deterministic domain matching
    characterize.ts             — LLM pass (isolated, optional, failable)
    competitors.ts              — competing brand detection
  /scoring
    index.ts                   — score(extractions[]) -> Snapshot
  /storage
    blob.ts                    — putRaw/getRaw
  /db
    client.ts
/prisma/schema.prisma
```

---

## 6. Core interfaces

Implement these exactly. Everything else is free.

```ts
// lib/engines/types.ts

export type EngineId = 'openai' | 'perplexity' | 'google-aio';

export interface CollectionContext {
  query: string;
  locale: string;          // BCP-47, default 'en-US'
  sampleIndex: number;     // 0..N-1
}

export interface RawAnswer {
  engine: EngineId;
  collectedAt: Date;
  /** Full verbatim response body, unparsed. */
  body: string;
  /** Source URLs the engine explicitly surfaced, if any. */
  citedUrls: string[];
  /** Raw provider payload for forensics. */
  providerPayload: unknown;
}

export interface EngineAdapter {
  id: EngineId;
  displayName: string;
  /** Must not throw. Return null on failure; log the reason. */
  collect(ctx: CollectionContext): Promise<RawAnswer | null>;
}
```

```ts
// lib/extraction/index.ts

export const EXTRACTOR_VERSION = 1;

export interface BrandContext {
  /** Canonical brand name as entered by user. */
  brand: string;
  /** Registrable domain, e.g. "acme.com" — no scheme, no www. */
  domain: string;
  /** Generated alias set: casings, common abbreviations, legal suffixes stripped. */
  aliases: string[];
}

export interface Extraction {
  extractorVersion: number;
  mentioned: boolean;
  /** 0-indexed sentence position of first mention; null if absent. */
  mentionPosition: number | null;
  cited: boolean;
  /** Other brands named in the answer, normalized. */
  competitors: string[];
  /** Null if the LLM characterization step failed or was skipped. */
  characterization: {
    sentiment: 'positive' | 'neutral' | 'negative';
    summary: string;        // one sentence, <= 140 chars
    claims: string[];       // factual assertions made about the brand
  } | null;
}

export function extract(raw: RawAnswer, ctx: BrandContext): Promise<Extraction>;
```

```ts
// lib/scoring/index.ts

export interface EngineResult {
  engine: EngineId;
  displayName: string;
  samplesCollected: number;      // may be < N if some failed
  samplesRequested: number;
  mentionCount: number;
  citationCount: number;
  /** Union of competitors across samples, ranked by frequency. */
  competitors: Array<{ name: string; count: number }>;
  characterization: Extraction['characterization'];  // from the first successful sample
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
```

---

## 7. Extraction rules

**Mention detection (deterministic, `mentions.ts`)**
- Match against `aliases`, case-insensitive, word-boundary-anchored
- Generate aliases from the brand name: original, lowercase, strip legal suffixes (Inc, LLC, Ltd, Corp, GmbH), strip punctuation, and the domain's second-level label if it differs from the brand
- **Do not** substring-match — "Ford" must not match "Bradford". Word boundaries are mandatory.
- Record the sentence index of the first match for `mentionPosition`

**Citation detection (deterministic, `citations.ts`)**
- Normalize both `citedUrls` and any inline URLs in the body to registrable domain (strip scheme, www, path, params)
- Match against `ctx.domain` and its subdomains
- A markdown link to the domain in the body counts as a citation even if the engine didn't populate `citedUrls`

**Competitor detection (`competitors.ts`)**
- LLM pass: given the answer body and the customer's brand, return other company/product names mentioned as JSON array
- Normalize: strip legal suffixes, title-case, dedupe case-insensitively
- Exclude anything matching the customer's own alias set
- Cap at 10 per answer

**Characterization (`characterize.ts`)**
- Only runs if `mentioned === true`
- Single LLM call, JSON-only response, strict schema
- **Must fail soft** — on any error or unparseable response, return `null` and continue. Never let this break a run.

---

## 8. LLM usage rules

- All prompts live in the file that uses them, as exported named constants. No prompt strings inline in function bodies.
- Every LLM call that expects structured output: JSON-only instruction, no markdown fences, parsed inside try/catch, fallback to null.
- Set a hard timeout (10s) and a token cap on every call.
- Log token usage per call to stdout with the observation id — cost per run is the unit economic and must be measurable from day one.

---

## 9. Failure handling

| Failure | Behavior |
|---|---|
| One engine adapter throws | Log, mark `failed: true`, render other engines |
| One sample of N fails | Reduce `samplesCollected`, compute rates over what succeeded |
| All engines fail | Render an explicit error state with a retry button — do not show a fake empty result |
| LLM characterization fails | `characterization: null`, UI hides that section |
| Blob write fails | Fail the observation loudly. Never proceed with parsing an answer we didn't persist. |
| Timeout on whole run (>45s) | Return partial results collected so far |

---

## 10. UI requirements

Two screens.

**Input (`/`)**
- Two fields: brand/domain, and the question
- Autofill brand name from domain if only domain given
- One example question prefilled as placeholder, industry-agnostic
- Submit shows live progress: which engine is being queried, which sample number

**Result (`/r/[id]`)**
- Headline number first: "Your brand appeared in 2 of 9 AI answers." Lead with the finding, not a chart.
- Per-engine card: mention count / sample count, cited yes/no, the characterization sentence, competitors that appeared
- Competitor list is the emotionally sharp part — make it prominent
- If a claim in `claims` looks factually wrong, we can't know that in Phase 1, so just display claims neutrally under "What AI says about you"
- Shareable URL, OG image with the headline number
- Single CTA at the bottom: email capture for "monitor this weekly" (stores email, sends nothing in Phase 1)

Design should be plain and credible, not playful. This is a diagnostic tool; it should read like a report.

---

## 11. Acceptance criteria

Phase 1 is done when:

1. A run against a known brand and a relevant question returns results from at least 2 engines in under 30s
2. Mention detection has zero false positives on a 20-case fixture set including substring traps (Ford/Bradford, Slack/slacking, Notion/notional)
3. Citation detection correctly identifies domain matches including subdomains and markdown-inline links, on a fixture set
4. Every raw answer for a completed run exists in blob storage and is retrievable by observation id
5. `extract()` can be re-run offline over stored raws with no network beyond the LLM call, producing identical deterministic fields
6. Killing one engine adapter mid-run still produces a rendered result page
7. Result pages are publicly shareable and render server-side with a correct OG image
8. Cost per run is logged and under the target threshold at N=3

---

## 12. Testing requirements

- **Fixture-based extraction tests are mandatory** — checked-in raw answer JSON files, asserted against expected Extraction output. This is the test suite that matters; UI tests are optional in Phase 1.
- Include adversarial fixtures: brand name appearing as a common word, competitor with a similar name, answer that mentions the domain but not the brand, and vice versa.
- Engine adapters are tested against recorded fixtures, not live APIs.

---

## 13. Environment variables

```
DATABASE_URL
BLOB_ENDPOINT / BLOB_ACCESS_KEY / BLOB_SECRET_KEY / BLOB_BUCKET
OPENAI_API_KEY
PERPLEXITY_API_KEY
SAMPLE_COUNT=3
RUN_TIMEOUT_MS=45000
```

Fail fast on startup if any required var is missing. Never default an API key to empty string.

---

## 14. Legal / ToS note for the implementer

Prefer official APIs for every engine. Where an engine has no API, **do not implement browser automation in Phase 1** — leave the adapter stubbed and disabled in the registry with a comment. That decision needs legal review before it ships, and Phase 1 works fine with API-accessible engines only.

---

## 15. Working agreement

- Commit in small, reviewable units; one concern per commit
- Do not refactor beyond the current task's scope
- If a requirement here conflicts with something you discover while building, stop and flag it rather than silently choosing
- Leave `// TODO(phase2):` markers where you deliberately simplify — those are the Phase 2 backlog
