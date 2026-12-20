# Tasks

Status legend: `[x]` done · `[ ]` open · `[~]` partially done / needs follow-up

## Phase 1 — Visual foundation and interactive map (complete — approved by the owner on 20 December 2026)

### Done
- [x] Next.js 16 + TypeScript strict + Tailwind v4 project; ESLint; Vitest; Playwright
- [x] Design tokens (colour, type, radius, shadow) with AA-tuned text colours
- [x] Typographic wordmark `femicid.ro` (Newsreader; ".ro" in burgundy); SVG favicon + Apple touch icon
- [x] Sticky navigation with active indicator, help button, accessible mobile menu
- [x] Accurate boundaries (Natural Earth 1:10m, public domain) for all 42 units; shared-arc topology
- [x] Build-time projection (Stereo 70-like), tight viewBox, polylabel label anchors
- [x] Large, centred SVG choropleth; size adapts to viewport height (≈ 58–68% of laptop viewports)
- [x] Single colour-scale definition shared by fills and legend; hatched "no coverage" state
- [x] County labels (ISO codes) with halos, constant screen size, no pointer interception
- [x] Bucharest: enlarged invisible hit target; selectable via county list
- [x] Period selector (current year + years with data + "Toate perioadele"), no hardcoded year
- [x] Dynamic, grammatically correct summary sentence ("20 de cazuri", singular, zero, ongoing year)
- [x] Hover tooltip (name, count, hint), suppressed while a popover is open
- [x] Anchored county popover (Floating UI): flip/shift/size, scrollable list, multi-source expansion,
      empty state, no-coverage state, archive link with filters, Escape/outside/close, focus return
- [x] Mobile bottom sheet: drag handle, Escape, tap-outside, close button, focus trap, safe areas
- [x] Legend + "Ultima actualizare" + explicit fictional-data label
- [x] Text alternative: county list with counts (keyboard/touch friendly)
- [x] "Cele mai recente cazuri" (8, newest first, incident vs publication date distinguished)
- [x] Transparency note ("Despre aceste date") and restrained footer
- [x] Intentional placeholder pages: /cazuri, /statistici, /despre (replaced in Phase 2)
- [x] /ajutor with emergency numbers, protection-order note, quick-exit button and privacy explanation
- [x] Deterministic fictional dataset (135 cases, 228 articles, 2024–2026) + local stand-in article pages
- [x] Demo mode explicit (`FEMICID_DATA_SOURCE`), production build fails if unset
- [x] noindex/robots disallow outside indexable production; sitemap only with configured domain
- [x] Romanian 404 page
- [x] Unit tests (45) and e2e tests (21: desktop + mobile)
- [x] Screenshots at required viewports in `docs/screenshots/`
- [x] Documentation: SPEC, CLAUDE, README, ARCHITECTURE, DATA_SOURCES, TASKS, .env.example

### Blockers / must do before any public release
- [ ] **Verify help-page numbers against official sources** (112.ro, anes.gov.ro, anpdca.ro).
      Official sites were unreachable from the build environment; numbers shown (112,
      0800 500 333, 119) are consistent across secondary sources only. Then set
      `CONTACTS_OFFICIALLY_VERIFIED = true` in `src/app/ajutor/page.tsx`.
- [x] Owner approval of the visual design and Phase 1 implementation (20 December 2026).

### Known issues / limitations
- [~] Bucharest outline is coarse at Natural Earth 1:10m (19 vertices). Correct location/size;
      consider a higher-resolution, openly licensed source (e.g. geoBoundaries CC BY 4.0) later.
- [~] Firefox and WebKit were not tested automatically (only Chromium is available in the build
      environment). Manual check in Firefox on Linux and Safari recommended.
- [~] On 1366×768 the legend sits just below the fold (map itself is fully visible). Intentional:
      map size is prioritised.
- [~] On desktop, popovers for central/southern counties may overlap part of the heading or
      neighbouring counties (they never cover the selected county and stay in the viewport).
- [ ] Open Graph image not yet designed (metadata text is set).
- [ ] No `favicon.ico` fallback (SVG + PNG icons only).

## Phase 2 — Public website functionality (complete — approved by the owner on 20 December 2026)

### Done
- [x] **/cazuri archive**: diacritics- and case-insensitive search (headlines of every source,
      publication, county, locality; word-prefix matching), filters for county, year, month,
      incident-date range, victim age group, relationship and urban/rural (unknown is a selectable
      category), newest/oldest sorting, URL sync (`judet`, `an`, `luna`, `de_la`, `pana_la`,
      `varsta`, `relatie`, `mediu`, `ordine`, `pagina`, `q`), removable filter tags, reset,
      result count (live region), month grouping, pagination with real links and focus
      management, empty state, unknown-date and coverage-gap notes, mobile filter disclosure
- [x] Archive results are rendered per request from the query string (Partial Prerendering), so
      shared links and no-JS readers get the filtered list in the server HTML
- [x] Map popover "Vezi toate cazurile din …" links into the filtered archive
- [x] **/statistici**: global period + county filters (URL-synced); overview (incidents, victims,
      monthly average, counties); comparison with the same calendar span of the previous year
      (absolute numbers only, with caveats); monthly, yearly (partial year marked), equivalent-period
      and cumulative charts; county ranking; age (per victim) and relationship (per incident)
      distributions with denominators; intimate-partner share; urban/rural; prior violence,
      protection orders and threats with "unknown" kept separate; small-group suppression ("1–2");
      table view for every chart; keyboard-readable charts; aggregated CSV export (demo-labelled)
- [x] Population-adjusted rates: **not shown** (INS data not yet verified); the page explains why
- [x] **/despre**: mission, definition, UNODC/UN Women 2022 statistical framework (three categories),
      inclusion/exclusion criteria, four classification statuses, editorial vs legal classification,
      AI section (no AI used), verification, limitations, sources, corrections, contact
- [x] **/confidentialitate**: no tracking/cookies/third-party requests (verified in e2e tooling),
      help-page privacy, case-data protections, draft data-retention policy, explicit
      "not a legal compliance assessment" statement; linked from footer and sitemap
- [x] Optional `FEMICID_CONTACT_EMAIL`; without it pages say contact details are not yet published
- [x] Exact victim ages never leave the server (age groups only; minors only as "Sub 18 ani")
- [x] Demo data: prior-violence / protection-order / threat fields and one minor victim, added via an
      independent random stream so all existing counts stayed identical
- [x] Accessibility: axe-core WCAG 2.1 A/AA scans for every page, open popover, bottom sheet,
      mobile filters and expanded tables (all passing); fixed phone-link label mismatch and
      pagination contrast
- [x] Tests: 81 unit tests, 55 e2e tests (desktop + mobile)

### Blockers / must do before any public release (in addition to Phase 1 blockers)
- [ ] **Read the UNODC/UN Women framework PDF and reproduce the eight gender-related-motive
      criteria** for "other perpetrators" in /despre. The framework's title, endorsement (UN
      Statistical Commission, March 2022), three categories and "at least one of eight criteria"
      rule were verified via search; the PDF itself (unodc.org) was unreachable from the build
      environment, so the criteria are referenced but not listed.
- [ ] Review the methodology against Romanian legislation adopted in 2026 on femicide (reported in
      the press as Legea nr. 53/2026); verify against the official text before citing it.
- [ ] Population-adjusted statistics: obtain INS (TEMPO) female population by county, cite source
      and reference year, then add rates with small-number caveats.
- [ ] Hosting provider and server-log retention to be named on /confidentialitate; legal review
      of the privacy page (data controller, legal bases).
- [ ] Configure `FEMICID_CONTACT_EMAIL` with a real, monitored address (never invented).
- [ ] Correction/submission form (Phase 5) — /despre currently says it will be published before launch.

### Known issues / limitations
- [~] The archive filters the full public dataset in the browser. Fine for thousands of cases;
      with a database (Phase 3) move filtering/pagination to the server behind the same URL format.
- [~] Statistics period selector offers whole years + all periods; no custom date range on
      /statistici (the archive has one).
- [~] Without JavaScript the archive search and pagination work; the filter selects need JS.
- [ ] Homepage: optional `?an=` / `?judet=` deep links into the map

## Phase 3 — Database and administration (not started)
- [ ] PostgreSQL/Supabase schema + migrations + RLS; `supabase-repository.ts`
- [ ] Supabase Auth, server-side authorization, /admin (noindex)
- [ ] Manual case creation, article management, approval workflow, audit logs

## Phase 4 — AI and automation (not started)
- [ ] Source configuration, discovery (RSS/APIs), permitted extraction
- [ ] Configurable LLM classification with strict schema validation, cost limits
- [ ] Duplicate detection, human review queue, manual URL import (SSRF-safe), scheduling

## Phase 5 — Production readiness (not started)
- [ ] Public submissions and correction requests (moderated, rate-limited)
- [ ] Security, privacy and methodology reviews; security headers
- [ ] Deployment, domain, monitoring, backups

## Future improvements
- [ ] Optional controlled zoom on mobile for the Bucharest/Ilfov area
- [ ] Higher-resolution boundaries
- [ ] Visual regression snapshots in CI
