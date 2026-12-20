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
- [x] Intentional placeholder pages: /cazuri (acknowledges `judet`/`an` filters), /statistici, /despre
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

## Phase 2 — Public website functionality (unlocked by Phase 1 approval; not started)
- [ ] Cases archive with search (diacritics-insensitive), filters, sorting, URL sync, pagination
- [ ] Statistics page (time series, county ranking, population-adjusted rates with INS data, age,
      relationship, coverage of missing data, CSV export of aggregated data)
- [ ] Full "Despre proiect" + methodology (UN Women / UNODC statistical framework, cited)
- [ ] Complete, officially verified help page
- [ ] Privacy page; data retention policy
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
