# CLAUDE.md — femicid.ro

@AGENTS.md

## Purpose

Femicid România (femicid.ro) is an independent public-interest platform that
documents femicide cases reported in Romania: an interactive county map, case
lists linking to original public sources, and (later) statistics. The full
product specification, including future phases, is in **`SPEC.md`**. Progress
and open issues are in **`TASKS.md`**.

## Current phase

**Phase 1 (visual foundation + interactive map) is complete and was approved by
the owner on 20 December 2026.** Phase 2 (public website functionality, see
SPEC.md §40) is unlocked but not started. Do **not** start Phase 3+ (database,
auth, admin, AI pipeline) without explicit approval.

## Stack

Next.js 16 (App Router, Turbopack, `cacheComponents`), React 19, TypeScript strict,
Tailwind CSS v4 (tokens in `src/app/globals.css` `@theme`), Floating UI (popover),
lucide-react (sparingly), Vitest (unit), Playwright (e2e). D3-geo / topojson /
polylabel are **build-time only** (`scripts/build-geography.mjs`).

Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before
using unfamiliar APIs. Notably, with Cache Components the clock/data reads must be
inside `"use cache"` (see `src/lib/data/homepage.ts`), and routes stay mounted
(hidden via `<Activity>`), so transient UI (popovers, menus) resets in a
`useLayoutEffect` cleanup.

## Commands

```bash
npm run dev            # development (demo data by default)
npm run build:demo     # production build with FEMICID_DATA_SOURCE=demo
npm run start:demo     # serve the production build
npm run check          # typecheck + lint + unit tests
npm run test           # unit tests (Vitest)
npm run test:e2e       # build + Playwright e2e (chromium; desktop + mobile)
npm run geo:build      # regenerate map geometry from data/geography/source
npm run demo:generate  # regenerate deterministic fictional dataset
```

Plain `npm run build` **fails on purpose** unless `FEMICID_DATA_SOURCE` is set:
production must never use demo data silently.

## Architecture (see ARCHITECTURE.md)

- `src/lib/geography/counties.ts` — the only county registry (codes, names, slugs).
- `src/lib/map/color-scale.ts` — the only colour scale; legend and fills share it.
- `src/lib/formatting/*` — Romanian dates (no `Date` parsing of stored dates),
  plural grammar ("20 de cazuri"), summary sentences.
- `src/lib/statistics/*` — pure aggregation; every displayed number comes from here.
- `src/lib/data/repository.ts` — data-access interface; `demo-repository.ts` is the
  only implementation in Phase 1. `public-case.ts` is the client-safe projection.
- `src/components/map/MapExplorer.tsx` — client island holding period/selection state.

## Design principles

Editorial, calm, airy; the map is the centerpiece and must stay large. No KPI
cards, gradients, glassmorphism, emojis, heavy shadows, pill shapes, or sensational
imagery. Newsreader (serif headings) + Inter (UI). Burgundy is an accent, not a
fill colour for chrome. All UI text in Romanian with comma-below ș/ț; code and docs
in English.

## Data & privacy rules

- Unknown information is `null`; never infer or invent it.
- One incident = one case, regardless of the number of articles.
- Never substitute publication date for incident date silently.
- Public case title = original headline (or editorial `displayTitle` override);
  never "Cazul #12".
- Demo data must stay obviously fictional: fictional publications, headlines with
  a fictional marker, links only to `/demonstrativ/articol/*`. Unit tests enforce this.
- No victim photos, addresses, minors' details, or personal profiles. No tracking
  or analytics (especially on `/ajutor`).
- Help-page phone numbers must be re-verified against official sources before
  public release (see TASKS.md blocker).
- Never commit secrets; configuration is documented in `.env.example`.
