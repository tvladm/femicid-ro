# Architecture

A Next.js 16 application rendered with Cache Components / Partial Prerendering.
Interactive parts are client "islands" (map, archive, statistics). There is no
backend; data comes from a local, fictional dataset behind a repository
interface that a database implementation will replace in Phase 3.

## Rendering & state

```
app/layout.tsx (server)      DemoNotice · SiteHeader (client: active link, mobile menu) · SiteFooter
lib/data/published.ts        getPublishedData() ── "use cache", cacheLife("hours"): public cases,
                             years, range, today and current year (Europe/Bucharest)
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
  ├─ ColumnChart / CumulativeChart   SVG at measured pixel width, hover + arrow-key readout
  ├─ BarList / TriStateRow           HTML bars (scale with text)
  └─ TableView                       <details> table for every chart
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

### Planned relational schema (Phase 3)

`counties`, `cases`, `victims`, `articles`, `case_articles` (with `is_primary`),
`news_sources`, `candidate_articles`, `candidate_matches`, `public_submissions`,
`correction_requests`, `administrators`, `audit_logs`, `ingestion_runs`,
`ingestion_jobs`, `population_statistics`. Public reads go through a view or RLS
policy exposing only published cases and the `PublicCase` fields.

## Data access abstraction

```ts
interface CaseRepository { getPublishedDataset(): Promise<Dataset> }
getCaseRepository()  // switches on FEMICID_DATA_SOURCE
```

`FEMICID_DATA_SOURCE` is required in production (`demo` is the only Phase 1
value); development/tests default to `demo`. Adding Supabase means adding a
`supabase-repository.ts` implementing the interface and a new enum value — UI
components do not change.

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

Hand-built SVG/HTML, no chart library. Colour roles in `src/lib/statistics/chart.ts`:
accent (burgundy) for the data being read, a lighter step for incomplete periods,
warm gray for comparison/"no", light gray for unknown — checked for contrast and
colour-vision separation against the page background. Every chart has a text
alternative (table view) and keyboard access; tooltips never gate values.

## Testing

- `tests/unit` — county registry, geometry integrity, colour scale, Romanian
  grammar and dates, aggregation invariants, demo-data ethics, archive URL
  parsing/search/filters/pagination, statistics invariants and privacy rules.
- `tests/e2e` — real-browser checks of map size/centring, period switching,
  tooltip, popover placement/viewport containment, Escape/focus return, empty
  states, multi-source expansion, recent-case ordering, keyboard access, mobile
  bottom sheet, overflow, 404, console cleanliness; archive search/filters/URL
  sync/back button/pagination focus; statistics filters, partial-year labels,
  table views, keyboard chart readout, small-group suppression, CSV download;
  axe-core WCAG 2.1 A/AA scans (`accessibility.spec.ts`, plus mobile).
