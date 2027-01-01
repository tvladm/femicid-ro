# femicid.ro — Femicid România

Independent public-interest platform documenting femicide cases reported in
Romania:

- **Hartă** (`/`) — a large, interactive choropleth map of Romania's 42
  first-level administrative units, county popovers listing the source
  articles, a period selector, a county list and the latest cases (Phase 1).
  The Republic of Moldova has its own map (`/moldova`) and its own filters on the
  next two pages, without cases so far.
- **Cazuri** (`/cazuri`) — searchable, filterable, shareable archive (Phase 2).
- **Statistici** (`/statistici`) — one question per tab (months, counties,
  victims, perpetrators), answered in a sentence and a chart, with tables and an
  aggregated CSV export (Phase 2).
- **Metodologie** (`/metodologie`; the old `/despre` redirects) — how cases are
  counted, found and corrected; **Confidențialitate**
  (`/confidentialitate`); **Contact** (`/contact`) — a form whose messages are read in
  `/admin/mesaje`; **Ai nevoie de ajutor?** (`/ajutor`).
- **Administrare** (`/admin`) — invitation-only editorial area with
  authenticator-app sign-in: manual case creation, sources, review and
  publication workflow, merge of duplicates, audit log (Phase 3; needs
  PostgreSQL + Supabase Auth, see [`docs/DATABASE.md`](docs/DATABASE.md)).
- **Automated collection** (`/admin/candidati`, `/admin/surse`,
  `/admin/cautare-istorica`; Phases 4 and 5A) — news feeds, sitemaps, listing
  pages and the GDELT index are monitored on a schedule, and the sources'
  archives can be searched for past years. Articles are analysed (rule-based by
  default; optional language model within a monthly budget) and reports of the
  same incident are grouped. With the language model on, its decision is final
  (owner's choice): it publishes femicides, adds later reports to their case and
  rejects the rest, and editors check the published cases afterwards. The
  rule-based analyser only prepares an editor's decision. See
  [`docs/AUTOMATION.md`](docs/AUTOMATION.md) and
  [`docs/AI_METHODOLOGY.md`](docs/AI_METHODOLOGY.md).

> **This repository contains no real cases.** The demo build and the local
> database use fictional demonstration data; every case, headline and publication
> shown is invented and labelled as such in the interface.

The complete specification (all phases) is in [`SPEC.md`](SPEC.md); progress in
[`TASKS.md`](TASKS.md); technical design in [`ARCHITECTURE.md`](ARCHITECTURE.md);
data provenance in [`DATA_SOURCES.md`](DATA_SOURCES.md).

## Technology

- Next.js 16 (App Router, Cache Components), React 19, TypeScript (strict)
- Tailwind CSS v4 with design tokens
- SVG map pre-projected at build time with d3-geo + TopoJSON (Natural Earth boundaries)
- Floating UI for anchored popovers, lucide-react icons
- Vitest (unit and database integration tests), Playwright (end-to-end tests)
- Phase 3: PostgreSQL via `pg` (least-privilege role, row-level security),
  Supabase Auth (`@supabase/ssr`, TOTP MFA), zod validation
- Phase 4: fast-xml-parser (feeds), node-html-parser (metadata), optional
  `@anthropic-ai/sdk` (server-only, off unless configured and budgeted)

The public site in demo mode needs no database, API keys or paid services.
The admin area needs PostgreSQL and Supabase Auth; locally both run in Docker
through the Supabase CLI (free). Article analysis works without any AI key
(rule-based analyser); a language model is used only if an administrator
configures a key and sets a monthly budget above zero.

## Getting started

Requirements: Node.js 20.9+ (developed on Node 22) and npm.

```bsh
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

### With the database and admin area (local)

```bash
cp .env.local.example .env.local   # then add the keys printed by `npx supabase status`
npm run db:start        # local Supabase in Docker: Postgres, Auth, Mailpit
npm run db:import-demo  # fictional dataset into the database (optional)
npm run admin -- create-local --email admin@femicid.test --name "Administrator local" --role admin --password 'LocalAdmin2026x'
npm run dev             # http://localhost:3000/admin — set up the authenticator on first sign-in
```

See [`docs/DATABASE.md`](docs/DATABASE.md) for the schema, roles, workflow and
production setup steps.

## Testing

```bash
npm run check      # TypeScript, ESLint, unit tests
npm run test:e2e   # production build + Playwright (desktop 1440×900 and iPhone 13 viewports),
                   # including axe-core accessibility scans
npm run test:db         # database integration tests (local Supabase stack required)
npm run test:e2e:admin  # admin e2e: resets local demo data + test accounts, builds, runs Playwright
```

Ingestion tests never contact real news sites or AI providers: they use a local
fixture server for fictional hosts (`*.fictiv.test`, see
`tests/fixtures/news-site.ts`) and a fake model server.

E2E tests use Chromium. If you install Playwright yourself, run
`npx playwright install chromium` first.

## Demonstration mode

Controlled by `FEMICID_DATA_SOURCE` (see `.env.example`). With `demo` (and
likewise `database-demo`, the fictional dataset imported into the database):

- data comes from `src/data/demo/dataset.json`, generated deterministically by
  `npm run demo:generate` (never at runtime);
- a notice "Versiune demonstrativă. Datele afișate sunt fictive." is always shown;
- source links open local stand-in pages (`/demonstrativ/articol/<id>`), never real
  news websites;
- pages are `noindex` and `robots.txt` disallows crawling.

## Deploying a preview (Vercel)

The site runs on Vercel as a private site: visitors see a placeholder, and making it
public requires the owner's approval. The production plan (services, free-plan limits,
stages, who does what) is in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). For a
demo-only preview:

1. Import the GitHub repository in Vercel (framework preset: Next.js).
2. Add the environment variable `FEMICID_DATA_SOURCE=demo` (optionally
   `FEMICID_CONTACT_EMAIL`, only with a real, monitored address).
3. Deploy. Leave `NEXT_PUBLIC_SITE_URL` and `FEMICID_ALLOW_INDEXING` unset for previews.

A demo preview needs no database; `/admin` then explains that the admin area is
not configured. A deployment with the database follows the steps in
[`docs/DATABASE.md`](docs/DATABASE.md#production-setup).

## Project structure

```
data/geography/source/     Raw boundary subset (Natural Earth, public domain)
public/geography/          Optimized TopoJSON (WGS84) for future consumers
scripts/                   build-geography.mjs, build-share-image.mjs, generate-demo-data.ts, admin.ts (accounts),
                           db-import-demo.ts, e2e-admin-setup.ts, sync.ts (scheduled sync)
supabase/                  config, migrations, local seed, Romanian auth e-mail templates
src/app/(site)/            Public routes: / /moldova /cazuri /statistici /metodologie /confidentialitate /contact /ajutor
src/app/admin/             Admin area (sign-in, MFA, cases, candidates, messages, import, sources,
                           synchronization, journal, administrators, settings)
src/app/api/sync/          Scheduled synchronization endpoint (bearer secret)
src/app/                   Root layout, icons, robots, sitemap, 404
src/proxy.ts               Session refresh + no-store/noindex for /admin
src/components/layout/     Header, footer, wordmark, demo notice, article page layout
src/components/ui/         Page container, links between pages, country switch, pill buttons, line of choices, select
src/components/map/        Map, tooltip, popover, bottom sheet, legend, period selector, county list
src/components/archive/    Archive explorer, search, filters, results, pagination
src/components/statistics/ Statistics explorer, one panel per tab, column and bar charts, data tables
src/components/cases/      Case rows, recent cases list, methodology note, source links
src/components/admin/      Admin forms, tables, workflow panel, audit list, ingestion UI
src/data/demo/             Fictional deterministic dataset (JSON)
src/data/geography/        Generated, pre-projected map geometry (JSON)
src/lib/                   config, data access (demo + database), db pool, auth, admin
                           (validation, workflow, mutations, audit), geography, formatting,
                           classification, archive filters, statistics, CSV, colour scale,
                           ingestion (fetcher, robots, feeds, analysers, dedup, pipeline)
src/types/                 Case data model
tests/unit/                Vitest
tests/integration/         Vitest against a throwaway Postgres database
tests/fixtures/            Fictional news site + feeds for ingestion tests
tests/e2e/                 Playwright (public site, demo build)
tests/e2e-admin/           Playwright (admin area, database-demo build)
docs/screenshots/          Visual QA screenshots
```
