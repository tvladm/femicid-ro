# CLAUDE.md — femicid.ro

@AGENTS.md

## Purpose

Femicid România (femicid.ro) is an independent public-interest platform that
documents femicide cases reported in Romania: an interactive county map, a
searchable case archive linking to original public sources, and statistics. The full
product specification, including future phases, is in **`SPEC.md`**. Progress
and open issues are in **`TASKS.md`**.

## Current phase

**Phase 1 (visual foundation + interactive map) and Phase 2 (archive, statistics,
about/methodology, privacy, accessibility; SPEC.md §40) are complete and were
approved by the owner on 20 December 2026. Phase 3 (PostgreSQL/Supabase, auth,
admin area, manual case workflow, audit log) is complete and was approved by
the owner on 20 December 2026. Phase 4 (news sources, discovery, rule-based and
optional LLM analysis, duplicate detection, human review queue, manual imports,
scheduled sync endpoint, cost monitoring) was approved by the owner on 20
December 2026.** The owner then made automated collection the primary goal
(the editor's only recurring task should be Approve/Reject). **Phase 5A
(automation: sitemap/listing/GDELT discovery, source detection and catalogue,
historical backfill, automatic incident grouping, one-click approve-and-publish,
scheduled workflow) is implemented and was verified against real news sites on
20 December 2026** (`npm run test:live`; results in `docs/AUTOMATION.md`).
**The deployment plan (`docs/DEPLOYMENT.md`) was approved on 20 December 2026;
its code (private-site switch `FEMICID_SITE_MODE`, encrypted backups,
`check:production`) is done. The private stage is live on Vercel
(`femicid-ro.vercel.app`, Supabase in Ireland); the owner turned the
authenticator requirement off (`FEMICID_ADMIN_MFA=off`, password only).** The rest of
Phase 5 (configuring real sources, the AI provider and the schedule on a
deployment; security/privacy/methodology review, deployment, domain,
monitoring, backups) needs explicit approval,
especially anything that deploys, purchases or incurs charges.

## Stack

Next.js 16 (App Router, Turbopack, `cacheComponents`), React 19, TypeScript strict,
Tailwind CSS v4 (tokens in `src/app/globals.css` `@theme`), Floating UI (popover),
lucide-react (sparingly), Vitest (unit), Playwright (e2e). D3-geo / topojson /
polylabel are **build-time only** (`scripts/build-geography.mjs`). Phase 4:
fast-xml-parser, node-html-parser, optional `@anthropic-ai/sdk` (server-only).
Phase 3: `pg`
(node-postgres) for all data access, Supabase **only for Auth** (`@supabase/ssr`,
TOTP MFA), zod for validation, Supabase CLI (local stack in Docker).

Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before
using unfamiliar APIs. Notably, with Cache Components the clock/data reads must be
inside `"use cache"` (see `src/lib/data/published.ts`); components that read
`searchParams` sit inside `<Suspense>` (see `src/app/(site)/cazuri/page.tsx`); routes stay mounted
(hidden via `<Activity>`), so transient UI (popovers, menus) resets in a
`useLayoutEffect` cleanup, and Playwright selectors need `main:visible`.
Every admin page exports `instant = false` (it does not cascade from the
layout). `src/proxy.ts` replaces middleware. `updateTag()` works only in Server
Actions.

## Commands

```bash
npm run dev            # development (demo data by default)
npm run build:demo     # production build with FEMICID_DATA_SOURCE=demo
npm run start:demo     # serve the production build
npm run check          # typecheck + lint + unit tests
npm run test           # unit tests (Vitest)
npm run test:e2e       # build + Playwright e2e (chromium; desktop + mobile)
npm run geo:build      # regenerate map geometry from data/geography/source
npm run share:image    # regenerate public/share.jpg, the picture shown when a page is shared
npm run demo:generate  # regenerate deterministic fictional dataset
npm run db:start       # local Supabase (Docker); SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io if ghcr is blocked
npm run db:import-demo # fictional dataset into the local database
npm run admin -- …     # administrator accounts (invite, grant, role, deactivate, reset-mfa, create-local)
npm run sync           # POST to FEMICID_SYNC_URL with FEMICID_SYNC_SECRET (scheduled sync)
npm run test:db        # DB integration tests (throwaway database)
npm run test:e2e:admin # admin e2e (resets local demo data + e2e accounts, builds database-demo)
npm run test:live      # real news sites end to end (local DB; FEMICID_LIVE_PUBLIC_LOG for public logs)
npm run check:production # production env check, never prints secrets (-- --connect for the DB)
npm run backup:test-restore # backup → fresh DB → restore round trip (local stack, Docker)
```

Local configuration: copy `.env.local.example` to `.env.local` (local-only values).

Plain `npm run build` **fails on purpose** unless `FEMICID_DATA_SOURCE` is set:
production must never use demo data silently.

## Architecture (see ARCHITECTURE.md)

- `src/lib/geography/counties.ts` — the only county registry (codes, names, slugs).
  `cities.ts` — which county a city is in (never add names shared with another county).
  `moldova.ts` — the 37 districts of the Republic of Moldova (codes with `MD-`). `countries.ts` —
  both countries: their regions and what those are called ("județ", "raion"). Every page with cases
  shows one country at a time (`Case.country`); `place.ts` writes it in the address. The Republic of
  Moldova has no cases so far: the database, the admin area and the AI know only Romania (TASKS.md).
  It stays visible without them (owner's decision, 1 January 2027).
- `src/lib/map/color-scale.ts` — the only colour scale; legend and fills share it.
- `src/lib/formatting/*` — Romanian dates (no `Date` parsing of stored dates),
  plural grammar ("20 de cazuri"), summary sentences, headlines.
- `src/lib/statistics/*` — pure aggregation (`aggregate.ts` for the map, `stats.ts` for
  /statistici); every displayed number comes from here. `report.ts` gathers everything
  /statistici and its CSV show, `findings.ts` writes the sentence above each chart (and
  says which marks are crimson), `url.ts` holds the address (keep the names stable).
- `src/lib/config/page-metadata.ts` — title, description, canonical address and sharing data of the
  public pages (`pageMetadata`); a page with its own `openGraph` must list the picture itself.
- `src/components/ui/` — `Container`, `CountrySwitch`, `Pill` (`QUIET_PILL`, `PillLink`), `Segmented`,
  `PillSelect`: the controls of the public pages. `SiteLink` — every link between public pages: it loads
  the other page in advance only when somebody points at the link (`next/link` alone does it for every
  visible link, which doubles the requests counted by the free hosting plan). `src/components/admin/ui.tsx` — those of
  the admin area. Use them instead of styling a control again.
- `src/lib/classification/categories.ts` — age groups, relationships, area types,
  Romanian labels and URL slugs (shared by archive and statistics).
- `src/lib/archive/filters.ts` — archive URL format, search normalization, filtering,
  pagination. Keep URL parameter names stable: links are shared.
- `src/lib/data/repository.ts` — data-access interface; `demo-repository.ts` (JSON)
  and `db-repository.ts` (reads only the `femicid.public_*` views). `public-case.ts`
  is the client-safe projection. Data sources: `demo`, `database`, `database-demo`;
  the database's `dataset_settings.kind` must match.
- `src/lib/db/ssl.ts` — connections to Supabase are always encrypted and verified with its own root
  certificates (use `databaseSsl` for every new `pg` client). The pooler works in transaction mode:
  no session-level locks or settings outside a transaction.
- `supabase/migrations/` — schema `femicid`, role `femicid_app`, RLS on every
  table, append-only `audit_logs`. New tables need RLS + a `femicid_app` policy
  (a unit test checks). See `docs/DATABASE.md`.
- `src/lib/auth/session.ts` — `requireAdmin(role)` in every admin page and Server
  Action (never rely on the proxy for authorization).
- `src/lib/admin/` — validation (zod), pure workflow rules, mutations (one
  transaction each, version check, audit entry), URL normalization. User-facing
  errors are `AdminError`; anything else is logged and replaced by a generic message.
- `src/lib/contact/` — the form on /contact (the only Server Action of the public pages): what may be sent,
  saving, deletion after 12 months. Read in /admin/mesaje (`src/lib/admin/messages.ts`).
- `src/lib/ingestion/` — Phases 4 and 5A (see ARCHITECTURE.md "Ingestion",
  `docs/AI_METHODOLOGY.md` and `docs/AUTOMATION.md`): discovery kinds
  (`discovery.ts`), detection and catalogue, backfill, incident grouping and
  one-click decisions (`incident.ts`, `incident-review.ts`), corrections made for the owner: cases
  to take off the site, a missing county (`corrections.ts`: neutral reasons, no names; applied once by the next sync); sources stay
  disabled until an admin confirms the publisher's terms; SSRF-safe fetcher (`FemicidBot`, robots.txt, per-host
  pauses, one time limit for the whole request); whatever reads another site's document runs inside
  `withTimeLimit` (`time-limit.ts`), and its attempt is counted before the work; a source's links must
  lead to its own site (GDELT excepted); one run at a time (`runs.ts`); feeds, extraction schema + `sanitizeExtraction`, heuristic analyser
  (default), optional Anthropic analyser (only with key AND DB budget > 0; cached by
  content hash + `METHODOLOGY_VERSION`), dedup, `runSync` pipeline, review actions.
  Changing the prompt, schema, heuristic or validation means bumping
  `METHODOLOGY_VERSION` and updating the methodology changelog. Tests use only
  fictional `*.fictiv.test` hosts (`FEMICID_TEST_FETCH_HOSTS`) and a fake model server.
- `src/components/map/MapExplorer.tsx` (one entry per country: `RomaniaExplorer`, `MoldovaExplorer`), `archive/ArchiveExplorer.tsx`,
  `statistics/StatisticsExplorer.tsx` — client islands; URL is the source of truth
  for archive and statistics filters (`window.history` + `useSearchParams`).

## Design principles

The look is the owner's own design (mock-ups of 31 December 2026, "make it as clean as
possible"); keep to it: a nearly white page with one soft pink light in the top-right
corner (`page-glow`), Lora headings (`title-page`, `title-section`, `title-small`), DM Sans
for everything else, thin rules between sections, much white space, few words. Pills for
controls (the years above the map and the tabs of /statistici are underlined text, so the country
switch is the only pink track of a page); the menu in the middle of the header; pink rounded boxes only for the few things that stand apart. Crimson is for the
case count, the current page and the highest value. The map is the centerpiece and must
stay large (map and legend fit the first screen). Do not add KPI cards, other gradients,
glassmorphism, emojis, heavy shadows, or sensational imagery or wording. On /statistici
each tab answers one question: the answer with its denominator in a sentence, one chart
with the value printed next to every mark, tables only on request; no second chart for
something a chart already shows. Check pages at 320–1920 px wide; most visitors come on
phones. All UI text in Romanian with comma-below ș/ț; code and docs in English.

## Data & privacy rules

- Unknown information is `null`; never infer or invent it.
- One incident = one case, regardless of the number of articles. A case shows one
  publication (owner's choice, 25 December 2026): the one the AI or an administrator
  chose, otherwise the most trusted one (`src/lib/ingestion/source-ranking.ts`); its other articles stay linked for editors
  only and never reach the public projection.
- Never substitute publication date for incident date silently.
- Public case title = original headline (or editorial `displayTitle` override), shown without
  the publication's own name at its end (`src/lib/formatting/headline.ts`; the stored title
  stays as written); never "Cazul #12".
- Demo data must stay obviously fictional: fictional publications, headlines with
  a fictional marker, links only to `/demonstrativ/articol/*`. Unit tests enforce this.
- No victim photos, addresses, minors' details, or personal profiles. No tracking. Visits are counted with
  Vercel Web Analytics (owner's decision, 1 January 2027): only the first page of a visit, without its
  query string, and nothing at all on `/ajutor` (`src/lib/config/visits.ts`; /confidentialitate says the
  same, keep both in step). Public pages set no cookies (the only exception is the signed
  admin preview cookie, set from /admin while the site is private); admin
  cookies are scoped to `/admin`.
- Never store full article text (only metadata, content hash, verified short quotes,
  extracted facts); never bypass paywalls or robots.txt; never merge uncertain
  duplicates on a score alone. Publication: the owner chose on 23–24 December
  2026 that the AI analysis decides on its own and its decision is final: it
  publishes femicides, adds later reports to their case (asking the AI whether an
  uncertain resemblance is the same incident), and rejects everything else. "Femicide" is
  the definition on /metodologie (`FEMICIDE_DEFINITION`), not any killing of a woman; keep both in step. One
  exception (owner's choice, 31 December 2026): every case on the list of Stop Femicidelor is on the site whatever
  the AI decides; an administrator imports it with the tick on /admin/import (`importListed`). The
  owner checks the published cases afterwards (`src/lib/ingestion/auto-publish.ts`,
  `docs/AI_METHODOLOGY.md`). The rule-based analyser never publishes, rejects or
  merges anything; its results (AI off or declining) need an editor's decision.
- Never expose moderation fields (internal notes, workflow, reviewer data) in
  public views or the browser; internal notes are never copied into the audit log.
- The Supabase secret key is for CLI scripts only, never the web app.
- Exact victim ages never leave the server (`victimAgeGroups` only); demographic
  counts of 1–2 are suppressed in single-county statistics and always for minors.
- Statistics: unknown is never "no"; show denominators and missing-data coverage;
  mark partial years; compare equal calendar spans only.
- Visitors write on /contact (owner's request, 1 January 2027): messages stay in the database, never reach the
  AI, the audit log, the server's log or another service, and are deleted after 12 months (/confidentialitate says
  the same; the owner wants no note about it under the form). New tables reach production only by the owner's hand (SQL editor), after the code: the code must work without
  them for a while, as it does for `contact_messages` (created on 1 January 2027).
- Never invent contact details: `FEMICID_CONTACT_EMAIL` (shown on /contact beside the form) is optional;
  `FEMICID_OPERATOR_NAME` (who is responsible for the site) is optional while the site is private, and
  /confidentialitate says when it is missing. The author's name in the footer (`SITE_AUTHOR`, owner's request)
  is not that answer.
- Demo data changes: add new random draws via a separate PRNG stream in
  `scripts/generate-demo-data.ts`, so existing counts (asserted in tests) stay stable.
- The help page and its button stay (owner's decision, 1 January 2027, after trying the site without them).
  Its phone numbers were checked against official sources that day (the addresses are in TASKS.md);
  check them again before changing that page.
- Never commit secrets; configuration is documented in `.env.example`.
