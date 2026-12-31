# Architecture

A Next.js 16 application rendered with Cache Components / Partial Prerendering.
Interactive parts are client "islands" (map, archive, statistics). Public data
comes through a repository interface: either the bundled fictional dataset
(`demo`, no backend needed) or PostgreSQL (`database`, `database-demo`). The
editorial admin area (`/admin`, Phase 3) uses Supabase Auth and Server Actions;
see [`docs/DATABASE.md`](docs/DATABASE.md) for schema, roles and workflow.
Phase 4 adds article discovery and analysis feeding a human review queue
(see "Ingestion" below and [`docs/AI_METHODOLOGY.md`](docs/AI_METHODOLOGY.md)).

## Route groups

```
app/layout.tsx              html/body, fonts, skip link (no site chrome)
app/(site)/layout.tsx       SiteChrome: DemoNotice · SiteHeader · SiteFooter
app/(site)/…                public pages: / /cazuri /statistici /despre /confidentialitate /ajutor
                            /demonstrativ/articol/[id]
app/admin/layout.tsx        admin chrome (noindex), AdminNav; "unavailable" without DB/Auth config
app/admin/…                 sign-in + MFA flow, overview, cases, journal, administrators, settings
proxy.ts                    /admin only: refreshes the Supabase session; no-store + noindex headers
```

## Rendering & state

```
app/(site)/layout.tsx        DemoNotice · SiteHeader (client: active link, mobile menu) · SiteFooter
lib/data/published.ts        getPublishedData() ── "use cache", cacheLife("hours"),
                             cacheTag("published-cases"): public cases, years, range, today and
                             current year (Europe/Bucharest). Admin changes call updateTag().
app/page.tsx   (server)      getHomepageData() (derived from getPublishedData)
  ├─ <h1>
  ├─ MapExplorer (client)     period, selection, hover state
  │    ├─ summary sentence    nationalSummary()
  │    ├─ PeriodSelector      radiogroup (≤ 6 options) or <select>
  │    ├─ RomaniaMap (memo)   42 <path role=button>, overlays, labels
  │    ├─ MapTooltip          imperative positioning on pointermove (no re-render)
  │    ├─ CountyPopover       Floating UI, portal, non-modal dialog   (≥ 768px)
  │    ├─ CountyBottomSheet   modal dialog, drag-to-dismiss            (< 768px)
  │    ├─ MapLegend           from CASE_COLOR_BINS
  │    └─ CountyIndex         text alternative (all counties + counts)
  ├─ RecentCases (server)    first 8 of the sorted case list
  └─ DataNote    (server)
```

Archive and statistics pages:

```
app/cazuri/page.tsx      static shell (heading, last update) + <Suspense>
  └─ RequestTimeArchive  awaits searchParams ⇒ rendered per request (◐ PPR)
       └─ ArchiveExplorer (client)   URL = source of truth for filters
            ├─ ArchiveSearch         local draft text, written to URL after 300 ms (replaceState)
            ├─ ArchiveFiltersPanel   selects / date inputs → pushState
            └─ ArchiveResults        count (live region), tags, month groups, Pagination (<a href>)
app/statistici/page.tsx  same pattern → StatisticsExplorer (client)
  ├─ YearCalendar                    one row per year, one column per month; months link to the archive
  ├─ CountyMap                       small map, pointer shortcut for the county filter
  ├─ Units                           the marks: one mark = one case (columns, rows, grid)
  └─ StatParts                       section frame and data tables (one <details> with every figure)
```

- **URL state** uses `window.history.pushState/replaceState`, which Next.js
  integrates with `useSearchParams` (no server round trip). External URL changes
  (back/forward, links from the map or header) re-sync the search draft.
- **Filtering** is pure: `src/lib/archive/filters.ts` (parse/serialize params,
  normalized search index, `applyArchiveFilters`, `paginate`). Statistics come
  from `src/lib/statistics/stats.ts`; categories and labels from
  `src/lib/classification/categories.ts`, shared by both pages.
- **Rules encoded in the statistics library**: unknown is a category, never "no";
  shares use known values as denominator; victims vs incidents counted separately;
  months after the data cut-off are "unavailable", not zero; partial years flagged;
  previous-year comparison only over the same calendar span; demographic counts
  of 1–2 suppressed in county scope and always for minors (`isSuppressed`).

Homepage:

- **Period changes** are pure client computations over the already-loaded case
  list (`summarize`, `casesInCounty`) — no network requests, no reloads.
- **Current year** is computed in Europe/Bucharest inside the cached server
  function, revalidated hourly, so the default period rolls over on 1 January
  without hardcoding.
- **Hover** updates only `hovered` state; the tooltip moves imperatively, keeping
  pointer movement between counties smooth. `RomaniaMap` is memoized and receives
  stable callbacks.
- **Popover**: anchored to the county's `<path>` element (`placement: right`, flips
  to left/bottom/top, shifts, and sizes to available height; `autoUpdate` tracks
  scroll/resize). Outside presses close it, except presses on counties, which
  switch or toggle the selection. Escape/close return focus to the county.
- **Cache Components / Activity**: hidden routes stay mounted, so the popover and
  mobile menu reset in a `useLayoutEffect` cleanup.

## Data model (`src/types/case.ts`)

| Field | Notes |
| --- | --- |
| `id` | internal; never shown as a public title |
| `incidentDate` | `{ value: "YYYY-MM-DD" \| "YYYY-MM" \| "YYYY", precision }` or `null` |
| `countyCode` | ISO 3166-2:RO code or `null` (unknown) |
| `locality`, `areaType` | `null` when unknown |
| `victimCount`, `victims[].age` | `null` when unknown |
| `perpetratorRelationship` | enum or `null` |
| `previousViolenceReported`, `protectionOrderIssued`, `previousThreatsDocumented` | `boolean` or `null` (unknown ≠ false) |
| `displayTitle` | editorial override of the headline |
| `articles[]`, `primaryArticleId` | one incident, many sources |

`DatasetMeta` carries `kind` (`demo` \| `production`), `lastUpdated`,
`coverageStart` and `coverageGaps` (counties without systematic monitoring in a
year; rendered hatched, distinct from zero).

`PublicCase` (`src/lib/data/public-case.ts`) is the only shape sent to the
browser. It derives `referenceDate` (incident date, else the primary article's
publication date, with `referenceIsIncidentDate` so the UI never silently
substitutes one for the other) and de-duplicates secondary sources by URL.
Victim ages are reduced to age groups (`victimAgeGroups`): exact ages never
reach the browser, and minors only appear as "Sub 18 ani".

### Relational schema (Phase 3)

Implemented in `supabase/migrations/` (schema `femicid`): `counties`, `cases`,
`victims`, `articles`, `case_articles`, `administrators`, `dataset_settings`,
`coverage_gaps`, `audit_logs`, `rate_limits`, plus the read-only views
`public_cases`, `public_victims`, `public_case_articles`. Details, roles and
row-level security: [`docs/DATABASE.md`](docs/DATABASE.md). Phase 4 adds
`news_sources`, `feed_items_seen`, `candidate_articles`, `ingestion_runs`,
`ai_usage`, `fetch_hosts` and `ingestion_settings` (none readable through the
public views). Tables for Phase 5 (`public_submissions`,
`correction_requests`, `population_statistics`) are not created yet.

## Data access abstraction

```ts
interface CaseRepository { getPublishedDataset(): Promise<Dataset> }
getCaseRepository()  // switches on FEMICID_DATA_SOURCE
```

| `FEMICID_DATA_SOURCE` | Repository | Demo labelling |
| --- | --- | --- |
| `demo` (dev/test default) | `demo-repository.ts` (bundled JSON) | yes |
| `database` | `db-repository.ts`; DB `dataset_settings.kind` must be `production` | no |
| `database-demo` | `db-repository.ts`; DB kind must be `demo` | yes |

`db-repository.ts` reads only the public views (plus coverage settings) and
maps rows with the pure functions in `db-mapping.ts` into the same `Dataset`
shape, so UI components do not change. A mismatch between the configured source
and the database's dataset kind is a hard error: production can never render
synthetic data silently. The source is required in production builds.

## Admin area

- **Authorization** happens on the server in every page and Server Action
  (`requireAdmin(role)` in `lib/auth/session.ts`): a valid Supabase session
  (claims verified with `getClaims()`), AAL2 (authenticator code), and an
  active row in `femicid.administrators`. The proxy only refreshes tokens.
- **Cookies** are httpOnly and scoped to `/admin`; public pages never set or
  receive them, so public responses stay cacheable and cookie-free.
- **Supabase is used only for Auth.** Data access goes through `pg` as a
  least-privilege role (`femicid_app` member) with parameterized queries;
  the Supabase Data API is not used and the schema is not exposed to it.
- **Mutations** (`lib/admin/cases.ts`, `settings.ts`) run in one transaction
  each: row lock + version check (optimistic concurrency), validation
  (`validation.ts`, zod), workflow rules (`workflow.ts`, pure), the change and
  an audit entry (`audit.ts`). Errors shown to editors are `AdminError`
  messages; anything else is logged and replaced by a generic message.
- **Server Actions** (`app/admin/actions.ts`) return form state, including the
  submitted values so React's form reset does not lose input. After a
  change that affects public data they call `updateTag("published-cases")`;
  otherwise `refresh()`.
- **Article URLs** are normalized (`lib/admin/urls.ts`): http(s) only, no
  credentials, IP addresses or internal host names, tracking parameters
  removed. A unique constraint prevents the same article from being attached
  to two cases. Admin URL fields are never fetched; only the ingestion
  pipeline fetches pages, through its SSRF-safe fetcher.
- **Admin pages** export `instant = false` (per page; it does not cascade from
  the layout) because they are dynamic by design (`connection()`).
- **Security headers** for every route come from `next.config.ts` (CSP
  `frame-ancestors`/`form-action`/`base-uri`/`object-src`, `X-Frame-Options`,
  `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS on https).

## Ingestion (Phases 4 and 5A)

All modules are in `src/lib/ingestion/` and import `server-only` where they
touch the network, the database or secrets (a unit test checks this).

| Module | Role |
| --- | --- |
| `net.ts`, `fetcher.ts` | URL validation, DNS check against private/reserved ranges (on every redirect), size/time limits, `FemicidBot` user agent, conditional requests |
| `robots.ts`, `host-policy.ts` | robots.txt parsing and caching (`fetch_hosts`), per-host minimum interval and `Crawl-delay` |
| `feeds.ts`, `html.ts`, `text.ts` | RSS/Atom parsing (feeds declaring entities are rejected), page metadata (JSON-LD, Open Graph, paywall flag), readable text, Romanian folding, quote matching |
| `extraction.ts` | `METHODOLOGY_VERSION`, the zod schema both analysers return, `sanitizeExtraction` (quotes verified against the article) |
| `heuristic.ts` | Rule-based analyser (default) and the discovery topic filter (`strict` / `broad`) |
| `discovery.ts` | Sitemap, listing-page and GDELT parsing, URL-slug titles, sitemap date hints (pure) |
| `detect.ts`, `source-setup.ts`, `catalogue.ts` | Feed/sitemap detection from a site address, catalogue of starting sites, creation of disabled sources |
| `backfill.ts` | Historical backfill jobs (creation, cancellation, listing); steps run in `pipeline.ts` |
| `source-ranking.ts` | Order of trust between publications: picks the one public source of a case (pure) |
| `duplicate-plan.ts`, `case-duplicates.ts` | The administrator's AI duplicate check among published cases: which cases to compare, clusters, valid answers, facts to fill in (pure); selection and decision requests, merges, run log |
| `case-context.ts`, `article-page.ts` | What is stored about a case's articles, for comparisons; the polite page reader shared by the sync and the duplicate check (text in memory only) |
| `incident.ts`, `incident-review.ts` | Merging an incident group's facts (pure); one-click decisions on a whole group (approve and publish, add to case, reject, detach) |
| `anthropic.ts`, `costs.ts` | Optional language-model analyser, price table, worst-case budget check |
| `analyze.ts` | Chooses the analyser: cache → budget → model, falling back to the heuristic |
| `src/lib/admin/case-export.ts` | Administrator download (`/admin/cazuri/descarca`): all cases with their merge history, the articles of each case, and the articles the AI rejected, with reasons (at most 4.2 MB) |
| `merge-check.ts` | A second look, once per merge, at the AI's merges between reports that are months apart; separates different killings |
| `definition-check.ts` | One AI check of the cases published before the AI followed the published definition: withdraws the others, corrects victims; a few cases in every run |
| `case-county.ts` | County of cases whose articles name only a city: for later reports, and one pass over published cases per methodology version (no AI) |
| `dedup.ts` | Duplicate scoring against cases and candidates (pure) |
| `pipeline.ts` | `runSync`: advisory lock, discovery (all source kinds), backfill steps (≤ 40% of the run), claim with lease (`FOR UPDATE SKIP LOCKED`, new reports first, hosts interleaved), fetch, analyse, dedup, automatic grouping, backoff, retention cleanup, run log |
| `review.ts`, `sources.ts`, `settings.ts` | Editor decisions, manual imports, source and settings mutations (transaction + version check + audit entry) |
| `queries.ts`, `labels.ts` | Admin read models; Romanian labels and form prefills (pure) |

Entry points: Server Actions in `src/app/admin/ingestion-actions.ts`
(manual sync, imports, decisions) and `POST /api/sync` (scheduled; bearer
secret, 404 without a secret or a database; runs only when the schedule is
enabled in the settings; `.github/workflows/sync.yml` calls it every 15
minutes once its secrets are set). Approving a candidate or an incident reuses
the Phase 3 mutations (`createCaseIn`, `addArticleIn`, `transitionCaseIn`)
inside the same transaction, so the case, its sources, its workflow status and
the candidates' statuses change together, with the same publication checks
and the same independent-approval rule as manual cases.

Full article text exists only in memory during analysis. The stored
extraction is unverified material shown only in `/admin`.

## Geography

1. `data/geography/source/ne_10m_admin_1_romania.geojson` — Romania subset of
   Natural Earth admin-1 (see DATA_SOURCES.md).
2. `npm run geo:build` (`scripts/build-geography.mjs`):
   - builds a TopoJSON topology (shared arcs ⇒ adjoining borders align exactly);
   - projects with an oblique stereographic projection centred on 25°E 46°N
     (close to Romania's national Stereo 70 system);
   - fits a 1000-unit-wide viewBox with 4 units of padding (no dead space);
   - computes label anchors with `polylabel` (pole of inaccessibility) on the
     largest polygon, with an override table for difficult units;
   - writes `src/data/geography/romania-map.generated.json` (path strings, labels,
     bounds) and `public/geography/romania-counties.topo.json`.
3. The browser only receives the pre-projected path strings (~110 KB raw,
   bundled once); no projection code ships to the client.

Map rendering details: white 1.1px non-scaling borders, a subtle exterior
outline, highlight overlays drawn on top (hover, keyboard focus, selection),
labels sized in screen pixels with a halo in the county's own fill,
`pointer-events: none` on labels, and an enlarged invisible hit target for
Bucharest when it renders smaller than ~22px.

## Colour scale

`CASE_COLOR_BINS` (0, 1, 2, 3–4, 5–7, 8–10, 11+) with fixed thresholds for
comparability across periods; `NO_COVERAGE_STYLE` for missing coverage (hatched).
`getCaseColor(count)` is the single mapping used by map and legend.

## Charts

Hand-built HTML/SVG, no chart library. One mark is one documented case (or one
victim, where the text says so), so the small numbers can be counted and need no
axis; above 40 marks a row or column becomes a solid bar (`Units.tsx`). Colour
roles are tokens in `globals.css`: burgundy for the cases being read, gray for
another answer or for years shown as context, hollow marks for information that
was not reported. Every value is printed next to its marks, so nothing depends on
hovering, and all figures are repeated as tables at the end of the page. A grid is
not drawn when its squares would reveal a suppressed count.

## Testing

- `tests/unit` — county registry, geometry integrity, colour scale, Romanian
  grammar and dates, aggregation invariants, demo-data ethics, archive URL
  parsing/search/filters/pagination, statistics invariants and privacy rules.
- `tests/e2e` — real-browser checks of map size/centring, period switching,
  tooltip, popover placement/viewport containment, Escape/focus return, empty
  states, multi-source expansion, recent-case ordering, keyboard access, mobile
  bottom sheet, overflow, 404, console cleanliness; archive search/filters/URL
  sync/back button/pagination focus; statistics filters, partial-year labels,
  month links, map filter, data tables, small-group suppression, CSV download;
  axe-core WCAG 2.1 A/AA scans (`accessibility.spec.ts`, plus mobile).
- `tests/integration` (`npm run test:db`) — against a throwaway database on
  the local Supabase stack: privileges of the application role, append-only
  audit log, URL constraint, rate limiting, demo import equals the bundled
  JSON through the database repository, public views without moderation
  fields, the full workflow with audit entries, sources, merge, delete;
  ingestion against a local fictional news site (discovery, robots, conditional
  requests, retries, approve/associate/reject, budget and cache with a fake
  model server, sync endpoint authentication).
- `tests/e2e-admin` (`npm run test:e2e:admin`) — production build in
  `database-demo` mode: sign-in with TOTP, signed-out redirects, cookie scope,
  rate limiting, roles, create → review → publish → visible on the public site
  → unpublish, duplicate URLs, merge, delete, sources/import/sync/review of
  discovered articles (with a fixture news server), axe-core scans of admin
  pages.
  Selectors use `:visible` because hidden routes stay mounted (`<Activity>`).
