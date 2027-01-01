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
app/(site)/…                public pages: / /cazuri /statistici /metodologie /confidentialitate /contact /ajutor
                            /demonstrativ/articol/[id]; /despre redirects to /metodologie
app/admin/layout.tsx        admin chrome (noindex), AdminNav; "unavailable" without DB/Auth config
app/admin/…                 sign-in + MFA flow, overview, cases, journal, administrators, settings
proxy.ts                    /admin only: refreshes the Supabase session; no-store + noindex headers
```

## Rendering & state

```
app/(site)/layout.tsx        DemoNotice · SiteHeader (client: active link, mobile menu) · SiteFooter
lib/data/published.ts        getPublishedData() ── "use cache", cacheLife("hours"),
                             cacheTag("published-cases"): public cases of every country, today and
                             current year (Europe/Bucharest). Admin changes call updateTag().
app/(site)/page.tsx (server) getHomepageData("ro") (derived from getPublishedData)
  ├─ RomaniaExplorer (client) the country's names, texts and shapes (`MapCountry`) for
  │  └─ MapExplorer           first screen: title, period, selection, hover state
  │    ├─ CountrySwitch       links to / and /moldova (shared with the archive and statistics)
  │    ├─ summary sentence    nationalSummary(); pendingSummary() before the first case
  │    ├─ PeriodSelector      Segmented radiogroup (≤ 5 options) or PillSelect
  │    ├─ CountySelect        text alternative to the map (all counties + counts)
  │    ├─ CountryMap (memo)   one <path role=button> per county, outlines, labels
  │    ├─ MapTooltip          imperative positioning on pointermove (no re-render)
  │    ├─ CountyPopover       Floating UI, portal, non-modal dialog   (≥ 768px)
  │    ├─ CountyBottomSheet   modal dialog, drag-to-dismiss            (< 768px)
  │    └─ MapLegend           from binsFor(period, country)
  ├─ RecentCases (server)    first 6 of the sorted case list
  └─ MethodologyNote (server) also under the statistics
app/(site)/moldova/page.tsx  the same with MoldovaExplorer, without cases so far
```

Each country has its own map page and client entry, so a page only loads its own geometry.

**Countries.** `src/lib/geography/countries.ts` names the two countries, their regions and what
those are called. Every case has a `country`, and every page shows one of them:
`casesOfCountry(cases, country)` gives its cases and years. Romania comes first everywhere, so the
map, the archive and the statistics show the same number. A country without cases is not "0 cases":
its pages say that collecting them has just begun. The database still knows only Romania
(`counties.code`, `cases.county_code`), so `rowsToCases` writes `country: "ro"`; cases of the Republic
of Moldova need a migration (country and districts), the admin form, the AI's definition and
duplicate groups per country (TASKS.md).

Archive and statistics pages:

```
app/(site)/cazuri/page.tsx      static shell (Romania's header) + <Suspense>
  └─ RequestTimeArchive  awaits searchParams ⇒ rendered per request (◐ PPR)
       └─ ArchiveExplorer (client)   URL = source of truth for filters
            ├─ ArchiveHeader         country switch, heading, last update
            ├─ ArchiveSearch         local draft text, written to URL after 300 ms (replaceState)
            ├─ ArchiveFiltersPanel   county and year always; the others under "Mai multe filtre"
            └─ ArchiveResults        count (live region), tags, month groups, Pagination (<a href>)
app/(site)/statistici/page.tsx  same pattern → StatisticsExplorer (client): country, county, year, four tabs
  ├─ MonthsPanel, CountiesPanel, VictimsPanel, PerpetratorsPanel   one question each
  │    ├─ StatPanel                  question, answer in a sentence, chart, notes, table on request, CSV
  │    ├─ ColumnChart, BarList       HTML marks; months, counties and relationships link to the archive
  │    └─ marks.ts                   what one mark carries (value, words, tone, link)
  └─ lib/statistics/report.ts        buildStatisticsReport(): everything the page and the CSV show
```

- **URL state** uses `window.history.pushState/replaceState`, which Next.js
  integrates with `useSearchParams` (no server round trip). External URL changes
  (back/forward, links from the map or header) re-sync the search draft.
- **The place in the address** (`src/lib/geography/place.ts`): `judet=cluj`, `raion=chisinau` or
  `tara=moldova`; none of them means Romania. Both countries have a Călărași, so the
  name of the parameter matters.
- **Filtering** is pure: `src/lib/archive/filters.ts` (parse/serialize params,
  normalized search index, `applyArchiveFilters`, `paginate`). Statistics come
  from `src/lib/statistics/stats.ts`, gathered by `report.ts`; the sentences above
  the charts come from `findings.ts` and the address format from `url.ts`.
  Categories and labels are in `src/lib/classification/categories.ts`, shared by
  both pages.
- **Rules encoded in the statistics library**: unknown is a category, never "no";
  shares use known values as denominator; victims vs incidents counted separately;
  months after the data cut-off are "unavailable", not zero; partial years flagged;
  previous-year comparison only over the same calendar span; demographic counts
  of 1–2 suppressed in county scope and always for minors (`isSuppressed`).

Homepage:

- **Period changes** are pure client computations over the already-loaded case
  list (`summarize`, `casesInCounty`) — no network requests, no reloads.
- **Current year** is computed in Europe/Bucharest inside the cached server
  function, revalidated hourly. The map and the statistics open on the newest year
  with at least five cases (`defaultPeriods`), so January does not start with an almost
  empty map; the new year can be chosen from 1 January.
- **Hover** updates only `hovered` state; the tooltip moves imperatively, keeping
  pointer movement between counties smooth. `CountryMap` is memoized and receives
  stable callbacks.
- **Popover**: anchored to the county's `<path>` element (`placement: right`, flips
  to left/bottom/top, shifts, and sizes to available height; `autoUpdate` tracks
  scroll/resize). Outside presses close it, except presses on counties, which
  switch or toggle the selection. Escape/close return focus to the county.
- **Cache Components / Activity**: hidden routes stay mounted, so the popover and
  mobile menu reset in a `useLayoutEffect` cleanup.

**Visits** are counted with Vercel Web Analytics (owner's decision, 1 January 2027), in
`VisitCounter` at the end of the public layout, and only on the real site once it is open
(`countsVisits`). `src/lib/config/visits.ts` decides what may be sent: the first page of a visit,
without its query string (searches, filters). `/ajutor` is never counted and does not load the
script, and a page opened from another page of the site belongs to a visit that is already counted.
There are no cookies, and the browser talks only to this site's own address
(`/_vercel/insights/*`), which the content security policy allows already. `/confidentialitate`
describes exactly this. What the numbers mean: `docs/DEPLOYMENT.md`.

**Messages** from `/contact` (owner's request, 1 January 2027) go through the only Server Action of
the public pages (`app/(site)/contact/actions.ts`) into `femicid.contact_messages`, and are read,
solved and deleted in `/admin/mesaje`. No e-mail is sent, so no e-mail service is needed; the admin menu
shows how many are new. `lib/contact/validation.ts` is shared by the form and the action. Against
automatic messages: a field that people do not see, at most 10 messages an hour from one connection
and 300 a day in all, no third-party script. What was typed is never lost when sending fails, errors
in the server's log never repeat it, and the audit log does not either. The synchronization deletes
messages after 12 months. Without the table, or with the bundled demonstration data, the form says that it
cannot send; everything else works.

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
public views). `contact_messages` holds what visitors write on `/contact`, also outside the public
views. `population_statistics` (Phase 5) is not created yet.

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
- **Security headers** for every route come from `next.config.ts`: a Content
  Security Policy under which a page loads nothing from, and sends nothing to,
  another site (inline scripts stay allowed, because nonces would make every
  page dynamic), `X-Frame-Options`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, COOP, HSTS on https.

## Ingestion (Phases 4 and 5A)

All modules are in `src/lib/ingestion/` and import `server-only` where they
touch the network, the database or secrets (a unit test checks this).

| Module | Role |
| --- | --- |
| `net.ts`, `fetcher.ts` | URL validation, DNS check against private/reserved ranges (on every redirect), limits on the size and on the whole duration of a request, `FemicidBot` user agent, conditional requests |
| `time-limit.ts` | Interrupts the reading of a page, feed or sitemap after a few seconds, however it is written |
| `runs.ts` | One run at a time: the row of the active run is its lock and expires by itself (no session locks behind Supabase's pooler) |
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
| `src/lib/admin/case-export.ts` | Administrator download (`/admin/cazuri/descarca`): all cases with their merge history, the articles of each case, and the articles the AI rejected, newest first, with reasons (at most 15 MB, as a stream: the host refuses other answers over 4.5 MB) |
| `merge-check.ts` | A second look, once per merge, at the AI's merges between reports that are months apart; separates different killings |
| `definition-check.ts` | One AI check of the cases published before the AI followed the published definition: withdraws the others, corrects victims; a few cases in every run |
| `corrections.ts` | Corrections made for the owner without opening the admin area: published cases to withdraw, a county the articles do not name; the next synchronization applies each once, as an administrator's decision |
| `case-county.ts` | County of cases whose articles name only a city: for later reports, and one pass over published cases per methodology version (no AI) |
| `dedup.ts` | Duplicate scoring against cases and candidates (pure) |
| `pipeline.ts` | `runSync`: discovery (all source kinds; a source's links and their redirects must stay on its own site, except GDELT), backfill steps (≤ 40% of the run), claim with lease (`FOR UPDATE SKIP LOCKED`, new reports first, hosts interleaved), fetch, analyse, dedup, automatic grouping, backoff (attempts are counted before the work, so what stops a run is not tried first in the next one), retention cleanup, run log |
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
4. The same script scales the drawing of the Republic of Moldova (CC BY 4.0, credited under the
   map) and places the names of the districts: `src/data/geography/moldova-map.generated.json` (36 KB raw).

Map rendering details: page-coloured non-scaling borders, outlines drawn on top
(hover, keyboard focus, selection), labels sized by the width of the map (container
queries) with `pointer-events: none`. Bucharest is drawn as a circle on top of
Ilfov, large enough to read and to press. The districts of the Republic of Moldova have no
short codes that people know, so their names are written out. A name wider than its district
keeps the district's colour around the letters; two narrow districts have theirs beside them.

## Colour scale

`src/lib/map/color-scale.ts`: five colours with fixed thresholds. Every single year
uses the same steps (0, 1, 2, 3, 4+), so years stay comparable; all years together
use wider ones (0, 1–2, 3–5, 6–9, 10+). The Republic of Moldova, much smaller, has the same steps
up to 3+ and 6+. `binsFor(period, country)` feeds both the fills
(`getColorBin`) and the legend; `NO_COVERAGE_STYLE` marks missing coverage (hatched).

## Look

The owner's design (mock-ups of 31 December 2026), as tokens and utilities in
`src/app/globals.css`: a nearly white page with one soft pink light in the
top-right corner (`page-glow`), Lora for headings (`title-page`, `title-section`,
`title-small`), DM Sans for everything else, thin rules between sections, pills for
controls, pink rounded boxes (`rounded-box bg-wash`) for the few things that stand
apart. Crimson (`accent`) marks the case count, the current page and the highest
value. `src/components/ui/` holds the shared controls (`Container`, `CountrySwitch`, `QUIET_PILL`
and `PillLink`, `Segmented`, `PillSelect`), `src/components/admin/ui.tsx` those of the
admin area. The page is drawn at 1440 px; larger screens scale it up a little
(root font size).

## Charts

Hand-built HTML, no chart library: columns for months and ages, horizontal bars for
counties and relationships, on a whole-number scale from zero (`chartScale`). The
value is printed next to every mark, so nothing depends on hovering. Pink is a
value, crimson exactly what the sentence above the chart speaks about, grey what the
articles did not say. A mark whose count is suppressed ("1–2") is not drawn, because
its length would give the number away. "Vezi ca tabel" shows the same figures as a
table.

## Testing

- `tests/unit` — county registry, geometry integrity, colour scale, Romanian
  grammar and dates, aggregation invariants, demo-data ethics, archive URL
  parsing/search/filters/pagination, statistics invariants, chart sentences and
  privacy rules.
- `tests/e2e` — real-browser checks of map size, period switching, tooltip,
  popover placement/viewport containment, Escape/focus return, empty states,
  recent-case ordering, keyboard access, county list, mobile bottom sheet,
  overflow, 404, console cleanliness; archive search/filters/URL sync/back
  button/pagination focus; statistics tabs, year and county in the address,
  links from marks to their cases, data tables, small-group suppression, CSV
  download; axe-core WCAG 2.1 A/AA scans (`accessibility.spec.ts`, plus mobile).
  They do not depend on the calendar year.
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
