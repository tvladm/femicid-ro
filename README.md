# femicid.ro — Femicid România

Independent public-interest platform documenting femicide cases reported in
Romania:

- **Hartă** (`/`) — a large, interactive choropleth map of Romania's 42
  first-level administrative units, county popovers listing the source
  articles, a period selector and the latest cases (Phase 1).
- **Cazuri** (`/cazuri`) — searchable, filterable, shareable archive (Phase 2).
- **Statistici** (`/statistici`) — charts with denominators, missing-data coverage
  and an aggregated CSV export (Phase 2).
- **Despre proiect** (`/despre`) — mission and methodology; **Confidențialitate**
  (`/confidentialitate`); **Ai nevoie de ajutor?** (`/ajutor`).

> **This build uses fictional demonstration data.** Every case, headline and
> publication shown is invented and labelled as such in the interface.

The complete specification (all phases) is in [`SPEC.md`](SPEC.md); progress in
[`TASKS.md`](TASKS.md); technical design in [`ARCHITECTURE.md`](ARCHITECTURE.md);
data provenance in [`DATA_SOURCES.md`](DATA_SOURCES.md).

## Technology

- Next.js 16 (App Router, Cache Components), React 19, TypeScript (strict)
- Tailwind CSS v4 with design tokens
- SVG map pre-projected at build time with d3-geo + TopoJSON (Natural Earth boundaries)
- Floating UI for anchored popovers, lucide-react icons
- Vitest (unit tests), Playwright (end-to-end tests)

No database, API keys or paid services are required.

## Getting started

Requirements: Node.js 20.9+ (developed on Node 22) and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Development mode uses the demonstration dataset.

### Production build

```bash
npm run build:demo   # sets FEMICID_DATA_SOURCE=demo explicitly
npm run start:demo
```

`npm run build` without `FEMICID_DATA_SOURCE` fails intentionally, so fictional
data can never be deployed by accident.

## Testing

```bash
npm run check      # TypeScript, ESLint, unit tests
npm run test:e2e   # production build + Playwright (desktop 1440×900 and iPhone 13 viewports),
                   # including axe-core accessibility scans
```

E2E tests use Chromium. If you install Playwright yourself, run
`npx playwright install chromium` first.

## Demonstration mode

Controlled by `FEMICID_DATA_SOURCE` (see `.env.example`). With `demo`:

- data comes from `src/data/demo/dataset.json`, generated deterministically by
  `npm run demo:generate` (never at runtime);
- a notice "Versiune demonstrativă. Datele afișate sunt fictive." is always shown;
- source links open local stand-in pages (`/demonstrativ/articol/<id>`), never real
  news websites;
- pages are `noindex` and `robots.txt` disallows crawling.

## Deploying a preview (Vercel)

Not deployed yet; deployment requires the owner's approval. When approved:

1. Import the GitHub repository in Vercel (framework preset: Next.js).
2. Add the environment variable `FEMICID_DATA_SOURCE=demo` (optionally
   `FEMICID_CONTACT_EMAIL`, only with a real, monitored address).
3. Deploy. Leave `NEXT_PUBLIC_SITE_URL` and `FEMICID_ALLOW_INDEXING` unset for previews.

## Project structure

```
data/geography/source/     Raw boundary subset (Natural Earth, public domain)
public/geography/          Optimized TopoJSON (WGS84) for future consumers
scripts/                   build-geography.mjs, generate-demo-data.ts
src/app/                   Routes: / /cazuri /statistici /despre /confidentialitate /ajutor,
                           icons, robots, sitemap
src/components/layout/     Header, footer, wordmark, demo notice, article page layout
src/components/map/        Map, tooltip, popover, bottom sheet, legend, period selector
src/components/archive/    Archive explorer, search, filters, results, pagination
src/components/statistics/ Statistics explorer, column/line charts, bar lists, table views
src/components/cases/      Recent cases list, data note, source links
src/data/demo/             Fictional deterministic dataset (JSON)
src/data/geography/        Generated, pre-projected map geometry (JSON)
src/lib/                   config, data access, geography, formatting, classification,
                           archive filters, statistics, CSV, colour scale
src/types/                 Case data model
tests/unit/                Vitest
tests/e2e/                 Playwright
docs/screenshots/          Visual QA screenshots
```
