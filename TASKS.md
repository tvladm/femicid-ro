# Tasks

Status legend: `[x]` done · `[ ]` open · `[~]` partially done / needs follow-up

## Public launch (everything checked on 1 January 2027; the site is still private)

The steps of the day itself are in `docs/DEPLOYMENT.md`, "Stage 2".

### Before the launch: only the owner can do these
- [ ] The name of who answers for the site and its data: `FEMICID_OPERATOR_NAME`. Without it /confidentialitate
      calls itself a draft. The name of the author in the footer does not answer this. If an organisation or a
      university answers for the site, the sentence on /metodologie that the site represents none must change
- [x] Create the table for the messages of visitors (`docs/DATABASE.md`, "Messages from visitors"): done by the owner
      in Supabase on 1 January 2027
- [ ] Send one message from /contact on the private site and find it in Admin → Mesaje
- [ ] The domain femicid.ro: check and register it (rotld.ro), connect it in Vercel
- [ ] Somebody with legal training reads /confidentialitate and /metodologie: data about offences (GDPR art. 10,
      Legea 190/2018), legal basis and controller, presumption of innocence, newspaper headlines that contain
      names. Nothing here is a legal assessment
- [ ] Credit at Anthropic, with a monthly budget that the credit covers: without it nothing new is published
- [ ] Import, with the tick, the articles of the eleven cases of 2025 that are on the list published by Scena9 and
      not on the site: five withdrawn by the definition check, six never recorded. The addresses are in the chat of
      1 January 2027, not here. One more killing of 2025, known only from the local press of Satu Mare and on no list
      we have, is imported without the tick: the AI decides
- [ ] Number 8 of 2026 of Stop Femicidelor is still not confirmed: the press names no case as their eighth. Between
      their numbers 7 and 9 the site has one case, in Gorj (14 March), probably the same one
- [ ] After that import and a synchronization, send the CSV of Admin → Cazuri once more, for a last check of every
      published case: nobody has read them all. It now holds every rejected article since 1 January 2025 too, and it
      answers the open points below (articles added directly to cases, Vâlcea and Iași, withdrawals)
- [ ] Look at the site on a real phone
- [ ] Rotate `FEMICID_SYNC_SECRET`: Vercel + redeploy, GitHub secret, Supabase Vault (`vault.update_secret`)
- [ ] Open the official pages of the help numbers once (addresses below; they could only be read through a search)

### Before the launch: decisions of the owner
- [x] Hosting (1 January 2027): free at first; Vercel Pro with a spend limit in the month with much advertising
      (`docs/DEPLOYMENT.md`, "How many visitors the free plan holds"). The free plan is for non-commercial use only
- [x] Counting visitors (1 January 2027): Vercel Web Analytics from the first public day, without cookies. Only the
      first page of a visit is recorded, without searches and filters, and never /ajutor. /confidentialitate says so.
      Still to do on the launch day: Enable in Vercel (`docs/DEPLOYMENT.md`, "Counting visitors")
- [x] The Republic of Moldova (1 January 2027): stays visible without cases. It was hidden for a short time that
      day; the owner asked to have it back
- [x] January (1 January 2027): the map and the statistics open on the newest year with at least five cases
- [~] Tell Stop Femicidelor that the site counts the cases on their list and names them as the reason: the message
      is written (chat of 1 January 2027); the owner sends it
- [x] Owner: approve updating `main` with these changes (live on the private site since 1 January 2027)
- [x] The help page (1 January 2027): stays, with the numbers of the Republic of Moldova beside those of Romania
      (sources below), because visitors from there see its map. The owner tried the site without it first. The menu
      stands in the middle of the header
- [x] All years together (1 January 2027): the sentence above the map and the title of the statistics end with the
      current year, also before its first case
- [x] Contact page (1 January 2027): a form on the site itself; the messages are read in Admin → Mesaje, without an
      e-mail service. "Realizat de Vlad Tutunaru" in the footer and on /metodologie, at the owner's request
- [x] Owner: approve updating `main` with these changes (live on the private site since 1 January 2027)
- [x] "Contact" in the main menu too, and no note under the form (owner's request, 1 January 2027): what is kept and
      for how long stays on /confidentialitate, which every page links to. Live on the private site since that day
- [x] Recent cases on the home page in the owner's arrangement (1 January 2027): date and place on the left, the
      publication under the headline, "Publicat pe …" when the date of the incident is unknown, no "Actualizat la".
      The list of /cazuri keeps the publication on the right (the owner was asked and chose only the home page). Live on
      the private site since that day
- [x] The note "Cum numărăm cazurile?" no longer stands on the map pages (owner's request, 1 January 2027); it stays
      under the statistics (the owner was asked and chose only the map), and the methodology is in the main menu. Live on
      the private site since 2 January 2027
- [ ] A limit of automatic publications per day, or a notice for every new case, since nobody reads the cases
      before they appear
- [ ] Repository public or private (private: 2,000 minutes of Actions and 500 MB of backups a month); protect `main`

### After the launch
- [ ] Every week at first: new cases (Admin → Articole → Aprobate), last synchronizations, usage in Vercel
- [ ] Every month: write down the number of visitors (Vercel → Analytics shows only the last month)
- [ ] Every month: compare with the list of Stop Femicidelor; once a year with the official statistics that
      Legea nr. 53/2026 asks for
- [ ] Read Admin → Mesaje regularly: nothing is sent by e-mail. A notice by e-mail for every new message needs an
      account at an e-mail service (owner's decision)
- [ ] Restore one backup into a second, empty Supabase project (so far tested only locally)
- [ ] GitHub stops scheduled workflows after 60 days without a change in the repository: the nightly backup
      depends on them
- [ ] Supabase: "Enforce SSL"; a read-only database role for the backup
- [ ] Ask STS or ANES what somebody who cannot speak should do when calling 112, and write it on /ajutor (in the
      Republic of Moldova: an SMS with the place, or the app 112MD, says 112.md)

### Checked and repaired on 1 January 2027
- [x] Security review of the whole project: no way into `/admin`, no secret in the repository or its history, no
      table readable through Supabase's own API. Repaired: one bad page, feed or robots.txt could stop the
      collection; links of a source must lead to its own site; connections to the database are encrypted and
      verified; one run at a time without session locks; wrong passwords of an outsider no longer keep an
      administrator out; a headline replaced by an editor no longer reaches the browser; pages may load nothing
      from other sites. Not checked: the settings of the production services
- [x] Rehearsal of the launch on a local production build: 188 addresses crawled, every link works, no cookies on
      public pages, robots.txt and sitemap right, every page with its own title, description, address and picture
- [x] Firefox and Safari's engine (WebKitGTK): every page and interaction, at 320–1366 px; the header was wider
      than the screen on phones of 352–364 px
- [x] Speed (Lighthouse, phone): map 92, cases 96, statistics 82, the other pages 100; accessibility 100 everywhere
- [x] A visit makes about half of the requests it made before, so the free hosting plan holds more visitors
- [x] Real news sites again (`npm run test:live`, seven publications): 15,227 entries read, 9 articles queued
- [x] The daily backup succeeded every day since 20 December; the restore was tested locally
- [x] GitHub e-mails the owner when a run fails or the AI cannot work (`.github/workflows/sync.yml` fails then)
- [x] Romanian pages for errors; `favicon.ico`; picture for shared links (`npm run share:image`)
- [x] Help numbers against the official sites, read through a web search:
      112 ([STS](https://sts.ro/en/servicii/despre-112/apeluri-la-112/)),
      0800 500 333 ([ANES](https://anes.gov.ro/asistenta-pentru-victime/call-center/),
      [European e-Justice Portal](https://e-justice.europa.eu/topics/your-rights/victims-crime/victims-rights-country/5-my-rights-support-and-assistance/ro_en)),
      119 ([copii.gov.ro](https://copii.gov.ro/1/suna-gratuit-si-confidential-la-119-numar-unic-national-pentru-copii/),
      [servicii publice](https://serviciipublice.gov.ro/serviciu/numarul-unic-national-pentru-copii-119)). The text about
      protection orders agrees with [Legea 217/2003](https://legislatie.just.ro/public/detaliidocument/44014) and the
      [Romanian Police](https://politiaromana.ro/ro/prevenire/violenta-domestica/ordinul-de-protectie-provizoriu)
- [x] The same for the Republic of Moldova:
      112 ([Serviciul 112](https://112.md/cand-apelam-112/), [MAI](https://mai.gov.md/ro/node/8520)),
      0 8008 8008 ([ANPCV](https://anpcv.gov.md/en),
      [ARI, November 2026](https://www.bri.gov.md/ro/content/ari-instruie%C8%99te-mediatorii-comunitari-s%C4%83-%C3%AEndrume-persoanele-afectate-de-violen%C8%9Ba-%C3%AEn-familie),
      [La Strada](https://lastrada.md/)),
      116 111 ([MMPS, June 2026](https://social.gov.md/comunicare/comunicate/serviciul-telefonul-copilului-implineste-12-ani-de-activitate-in-republica-moldova/),
      [Telefonul Copilului](https://telefonulcopilului.md/despre-noi/)); protection orders:
      [Legea 45/2007](https://www.legis.md/cautare/getResults?doc_id=110200&lang=ro),
      [Police](https://politia.md/ro/content/politia-obligata-sa-dispuna-imediat-eliberarea-ordinului-de-restrictie-urgenta-intru)
- [x] [Legea nr. 53/2026](https://legislatie.just.ro/Public/DetaliiDocumentAfis/309755) on femicide, in force since 26
      April 2026, is named on /metodologie with what it counts differently (any intentional killing of a woman)
- [x] /confidentialitate rewritten: who receives which data, how long it is kept, who answers for the site
- [x] 2025 compared with the list published by Scena9, made from the press, the police and the posts of Stop
      Femicidelor (66 killings, some abroad; read through a web search, without the additions made after its
      publication): 58 cases on the site, eleven of the list missing, five of them there under another county or
      date. 2026: no case missing among the articles rejected since February
- [x] A listed case whose attack is older than 1 January 2025 but whose victim died in 2025 is no longer refused
      (`datedByReport`); the public label says "Fără data incidentului", which is true for it as well
- [x] The one case of 2025 without a county gets it at the next synchronization (`corrections.ts`)
- [x] Owner: approve updating `main` with these repairs (live on the private site since 1 January 2027)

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
- [x] Help-page numbers checked against official sources (1 January 2027; addresses under "Public launch")
- [x] Owner approval of the visual design and Phase 1 implementation (20 December 2026).

### Known issues / limitations
- [~] Bucharest outline is coarse at Natural Earth 1:10m (19 vertices). Correct location/size;
      consider a higher-resolution, openly licensed source (e.g. geoBoundaries CC BY 4.0) later.
- [x] Firefox and WebKit: the public pages were checked in both engines on 1 January 2027. The automatic
      tests still run in Chromium only
- [~] On 1366×768 the legend sits just below the fold (map itself is fully visible). Intentional:
      map size is prioritised.
- [~] On desktop, popovers for central/southern counties may overlap part of the heading or
      neighbouring counties (they never cover the selected county and stay in the viewport).
- [x] Picture for shared links (`public/share.jpg`) and `favicon.ico` (1 January 2027)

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
- [x] Optional `FEMICID_CONTACT_EMAIL` (since 1 January 2027 shown only on /contact, beside the form)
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
- [x] The methodology names the Romanian law on femicide, Legea nr. 53/2026 (1 January 2027)
- [ ] Population-adjusted statistics: obtain INS (TEMPO) female population by county, cite source
      and reference year, then add rates with small-number caveats.
- [x] /confidentialitate names the hosting and what it records (1 January 2027)
- Legal review: see "Public launch"

### Known issues / limitations
- [~] The archive filters the full public dataset in the browser. Fine for thousands of cases;
      with a database (Phase 3) move filtering/pagination to the server behind the same URL format.
- [~] Statistics period selector offers whole years + all periods; no custom date range on
      /statistici (the archive has one).
- [~] Without JavaScript the archive search and pagination work; the filter selects need JS.
- [ ] Homepage: optional `?an=` / `?judet=` deep links into the map

## Phase 3 — Database and administration (complete — approved by the owner on 20 December 2026)

### Done
- [x] PostgreSQL schema `femicid` in Supabase migrations: counties, cases, victims, articles,
      case_articles, administrators, dataset_settings, coverage_gaps, audit_logs, rate_limits;
      check constraints for publication rules, partial dates, URL format; deferred FK for the
      primary source; row-level security on every table (policies for `femicid_app` only)
- [x] Least privilege: NOLOGIN group role `femicid_app`; the website connects as a login member
      role; no access to `auth.users`; `anon`/`authenticated` get nothing; schema not exposed to
      the Supabase Data API; the Supabase secret key is used only by CLI scripts
- [x] Public read path through `security_barrier` views limited to published cases, without
      moderation fields; exact ages still reduced to age groups before reaching the browser
- [x] Data sources `database` and `database-demo`; the database records whether it holds a
      production or demo dataset and a mismatch is a hard error (no silent synthetic data)
- [x] `npm run db:import-demo` imports the fictional dataset; the database repository returns the
      same dataset as the bundled JSON (integration test)
- [x] Supabase Auth: invitation only (sign-ups disabled), password rules, mandatory TOTP
      authenticator (AAL2) for every admin page and action, enrollment on first sign-in,
      password reset and invitation via Romanian e-mail templates (token-hash links confirmed by
      POST, so link scanners cannot consume them)
- [x] Server-side authorization in every page and Server Action; roles `editor` / `admin`;
      session cookies httpOnly and scoped to `/admin`; public pages set no cookies
- [x] Rate limiting (database-backed) for sign-in and password reset; generic error messages
- [x] `/admin` overview, case list (status tabs, search, county filter, pagination), manual case
      creation with first source, case editing (all fields, unknown = empty), sources (add, edit,
      remove, primary), workflow (submit, publish, return to draft, unpublish with reason,
      republish), publication checks, optional four-eyes rule
      (`FEMICID_REQUIRE_INDEPENDENT_APPROVAL`), duplicate candidates and merge, deletion of
      never-published drafts, optimistic concurrency (version)
- [x] Audit log: append-only (database triggers + privileges), field-level diffs, per-case history
      and global journal; internal notes never copied into the log
- [x] Settings (admin role): coverage start date and coverage gaps; administrator list with role
      changes and deactivation (cannot lock out the last admin); invitations and authenticator resets
      via `npm run admin`
- [x] Public cache invalidated on publish/unpublish/merge/settings changes (`updateTag`)
- [x] Article URL normalization and validation (http/https only, no credentials, IPs or internal
      hosts; tracking parameters removed); duplicate articles detected with a link to the case
- [x] Security headers for all routes (frame-ancestors, form-action, base-uri, object-src,
      X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS on https);
      `no-store` + `noindex` for /admin
- [x] Privacy page updated: editorial accounts, session cookie limited to the admin area, audit log
- [x] Tests: 116 unit, 10 database integration (`npm run test:db`), 24 admin e2e
      (`npm run test:e2e:admin`) incl. axe-core scans of admin pages; public e2e (55) unchanged
- [x] Docs: `docs/DATABASE.md` (local setup, roles, workflow, production steps), `.env.example`,
      `.env.local.example`, README, ARCHITECTURE, DATA_SOURCES

### Blockers / must do before using real data in production
- [x] Owner review and approval of Phase 3 (20 December 2026).
- [x] Hosting (Vercel) and a hosted Supabase project, both on free plans (20 December 2026). Custom SMTP
      only when other editors are invited (the built-in mailer reaches the owner only)
- [x] Encrypted nightly backup on the deployment (since 20 December 2026); a restore into a hosted project
      is still to be tried, see "Public launch"
- [x] `dataset_settings.coverage_start` = **2025-01-01** (owner's decision, 20 December 2026); the
      historical search starts at the same date. Coverage gaps as found
- [ ] Decide whether to enable `FEMICID_REQUIRE_INDEPENDENT_APPROVAL` (recommended with ≥ 2 editors).

### Known issues / limitations
- [~] The production build prerenders public pages from the database, so the database must be
      reachable during `next build`; afterwards admin changes update pages through cache tags.
- [~] The public archive still filters the full published dataset in the browser (fine for
      thousands of cases); server-side filtering can be added behind the same URL format.
- [~] Administrators are invited from the command line (`npm run admin -- invite`), not from the
      web interface, so the web app never needs the Supabase secret key.
- [~] No recovery codes for lost authenticators: after verifying the person's identity out of band,
      run `npm run admin -- reset-mfa --email …`; they set up a new authenticator at the next
      sign-in. Write this into the operating procedures.
- [~] Rate limits are per IP and per e-mail; behind a proxy the client IP comes from
      `x-forwarded-for`, which must be set by a trusted proxy (true on Vercel).
- [~] The Content-Security-Policy keeps pages from loading anything from other sites (since 1 January 2027);
      inline scripts stay allowed, because nonces would make every page dynamic.
- [~] Next.js dev mode logs a "params outside Suspense" warning for `/demonstrativ/articol/[id]`
      (production build unaffected).

## Phase 4 — Discovery, analysis and review queue (complete — approved by the owner on 20 December 2026)

### Done
- [x] Migration `20261221120000_ingestion.sql`: `news_sources`, `feed_items_seen`,
      `candidate_articles`, `ingestion_runs`, `ai_usage` (append-only), `fetch_hosts`,
      `ingestion_settings`; RLS + `femicid_app` policies on every table; candidates are never
      exposed through the public views; deleting a case returns its candidates to the queue
- [x] Source configuration (admin role): RSS/Atom feeds, poll interval, items per run, enable/disable,
      and a notes field for recording the terms-of-use and robots.txt check
- [x] Safe fetcher (`FemicidBot`): public addresses only (checked again on every redirect), size and
      time limits, robots.txt respected and cached, per-host minimum interval and `Crawl-delay`,
      conditional requests, exponential backoff, no paywall bypass
- [x] Discovery: topic filter on feed entries, normalized URLs, exact URL duplicates never imported,
      feed history pruned after 90 days
- [x] Extraction: metadata and readable text derived in memory; **full article text never stored**
      (only metadata, a content hash, verified evidence quotes and extracted facts)
- [x] Analysis: rule-based analyser by default (no cost, no key); optional language model
      (Anthropic) only with a server-side key AND a monthly budget > 0 set by an administrator;
      strict JSON schema, untrusted-content prompt, quotes verified against the article,
      unknown = null; cache by content hash + methodology version; worst-case cost check before
      each call; usage and cost recorded; methodology versioned (`docs/AI_METHODOLOGY.md`)
- [x] Duplicate detection against cases and other candidates (scored, with reasons, linked both
      ways); never merged automatically
- [x] Review queue `/admin/candidati`: tabs, search, analysis with evidence and contradictions,
      create a draft case (prefilled, `needs_verification`), add as a source of an existing case,
      needs verification / save / reject with reason (extracted data deleted) / requeue; version
      checks and audit entries for every decision
- [x] Manual URL import (one, or a batch of up to 100 queued for the next run) at `/admin/import`
- [x] Synchronization: manual from `/admin/sincronizare` (run history with logs, AI spend,
      settings), scheduled through `POST /api/sync` with a bearer secret (`npm run sync`);
      one run at a time (advisory lock), run time limit, per-run fetch and AI call limits
- [x] Historical imports: batch URL import of older articles; requeue (re-analysis) of failed or
      unreviewed articles
- [x] /despre (automation and AI sections) and /confidentialitate (analysed articles, retention)
      updated
- [x] Tests (all run on 20 December 2026): 137 unit, 20 database integration (`npm run test:db`,
      incl. a local fictional news site and a fake model server), 34 admin e2e
      (`npm run test:e2e:admin`, incl. axe-core scans of the new pages), 55 public e2e

### Blockers / must do before enabling real sources
- [x] Owner review and approval of Phase 4 (20 December 2026).
- [~] Sources: a starting catalogue and automatic detection now exist (Phase 5A); each real
      source still needs the publisher's terms checked before it is enabled.
- [x] Scheduled synchronization every 15 minutes from Supabase (`docs/DEPLOYMENT.md`), and a few times a day
      from GitHub
- [x] Language model: Anthropic, on the owner's account and budget (23 December 2026); /confidentialitate
      says that the text of the articles is sent to it
- [ ] Legal review of storing short evidence quotes from news articles (kept minimal on purpose).

### Known issues / limitations
- [~] The rule-based analyser recognises common Romanian phrasings only; it is a triage aid and
      misses unusual wording. Every candidate needs a human decision anyway.
- [~] Text extraction is generic (JSON-LD `articleBody` or the main content element); some sites
      may need specific handling, which is out of scope until real sources are chosen.
- [~] A run processes a bounded number of articles (fetch limit, time limit); large backlogs are
      worked through over several runs.
- [~] Serverless platforms may stop a run at their own time limit; `FEMICID_SYNC_MAX_SECONDS`
      should be set below it. Leases make interrupted items retry automatically.

## Phase 5A — Automated collection (implemented; verified against real news sites)

The owner made automated discovery the primary goal on 20 December 2026: the editor's recurring
work should be Approve/Reject only. Operations, services and costs: `docs/AUTOMATION.md`.

### Done
- [x] Migration `20261222120000_automation.sql`: source kinds, scope/county, terms confirmation,
      `backfill_jobs`, incident groups, suggested cases, priorities; RLS + `femicid_app` policy
- [x] Discovery from XML sitemaps (indexes, Google News titles, gzip), paginated listing pages
      and the GDELT DOC 2.0 API (free, no key), besides RSS/Atom; `strict`/`broad` topic filter
      (`broad` for URL-derived titles); provisional titles replaced by the page headline
- [x] Source detection from a site address (homepage feed links, common feed paths, robots.txt
      sitemaps) and a starting catalogue (national and regional news sites, 42 county police
      inspectorates, GDELT); sources are created disabled; enabling requires confirming the
      publisher's terms (stored, audited); bulk enable
- [x] Historical backfill (`/admin/cautare-istorica`): per-source jobs for a period, advanced a
      few steps per synchronization (≤ 40% of a run), round-robin across sites, backoff and
      automatic stop after repeated failures, cancellable; new reports are processed first
- [x] Automatic incident grouping on strong matches only (same county, compatible date or same
      locality, no conflicting facts); editors can detach an article (never regrouped)
- [x] One-click decisions on an incident: approve and publish (or wait for a second editor with
      `FEMICID_REQUIRE_INDEPENDENT_APPROVAL`), add to the suggested case, reject all; merged facts
      with conflicts left empty and listed; the next article opens after each decision
- [x] Scheduled workflow `.github/workflows/sync.yml` (no-op until its secrets are set)
- [x] Docs: `docs/AUTOMATION.md` (services, credentials, costs), methodology, database,
      architecture, data sources; /despre and /confidentialitate updated
- [x] Real-source check `npm run test:live` (public-safe summary mode for public logs) and
      optional egress proxy for the fetcher (`FEMICID_FETCH_PROXY`)
- [x] Tests (all run on 20 December 2026): 158 unit (21 new: sitemaps, listings, GDELT, topic
      filter, grouping, merge rules, catalogue), 30 database integration (10 new, against a
      fictional archive site with sitemaps, listing pages and a fake GDELT endpoint: detection,
      terms check, backfill, grouping, one-click publish, independent approval, rejection, detach),
      37 admin e2e (new: terms confirmation, one-click approve-and-publish reaching the public
      archive, axe scans of the catalogue and backfill pages, editor access), 55 public e2e

### Blockers / must do before relying on it
- [x] Verify against real news sites (20 December 2026, `npm run test:live`, rule-based analyser):
      detection, monitoring, 7-day backfill, fetching, analysis and grouping worked on Digi24,
      Știrile ProTV, Adevărul and Libertatea (38 and 36 articles collected and analysed in two
      runs; counts in `docs/AUTOMATION.md`). Led to methodology `2026-12-v2` (county from the
      headline) and optional egress-proxy support (`FEMICID_FETCH_PROXY`).
- [ ] GDELT answered HTTP 429 from the shared sandbox address; confirm it works from the
      deployment's own address. HotNews (now `hotnews.ro`) and the regional/police catalogue
      entries are still untested.
- [x] A deployment with `FEMICID_SYNC_SECRET`, and the workflow secrets (20 December 2026)
- [ ] The owner checks each publisher's terms before enabling sources; record them in
      DATA_SOURCES.md.
- [x] AI analysis on the deployment (23 December 2026): Anthropic key in Vercel, Claude Haiku
      5.5, monthly budget set by the owner.
- [x] Owner's choice (23–24 December 2026): the AI's decision is final. It publishes the
      femicides it finds, adds later reports to their case (asking the AI about uncertain
      resemblances) and rejects everything else; nobody sorts articles by hand. The owner
      checks the automatically published cases (Articole → Aprobate, Jurnal) and withdraws
      wrong ones. The check of every published case before the launch is under "Public launch";
      /metodologie says that nobody reads the cases before they appear.
- [x] Every claim of the public pages checked again before the launch (1 January 2027)

### Known issues / limitations
- [~] With the rule-based analyser, reports that omit the county, date or locality are not grouped
      automatically (they are flagged as possible duplicates instead).
- [~] Rule-based analyser on real articles: about 40% of the review queue is noise (deaths abroad
      or in wars, obituaries, male victims) and duplicates without a date or locality stay
      separate. The optional AI analyser should reduce both. Incidents abroad are filtered out
      since `2026-12-v3` (owner's decision, 20 December 2026), when the headline says so; on real
      articles this cut the review queue from 33 to 22 without dropping any incident in Romania.
- [~] Backfill depth depends on each site's sitemaps; GDELT covers about three months.
- [~] Articles without a publication date cannot become sources by one click (the detailed form
      is needed); they stay in the queue, suggested for the case.

## Deployment (plan approved 20 December 2026; private stage live on Vercel)

Plan: `docs/DEPLOYMENT.md` (Vercel Hobby + Supabase Free in Ireland, GitHub Actions schedule and
encrypted backups, private stage first).

### Done
- [x] `FEMICID_SITE_MODE=private`: public paths answer with an "în pregătire" page (no data), robots
      disallow, `/admin` and `/api/sync` work; enforced in `src/proxy.ts`; dashboard notice;
      6 unit tests; verified on a production build (pages, RSC requests, sitemap, no cookies)
- [x] Encrypted nightly backup (`.github/workflows/backup.yml`, `scripts/backup/backup.sh`, age
      public key, 30-day artifacts) and `restore.sh`; `npm run backup:test-restore` round trip:
      19 tables, 921 rows matched
- [x] `vercel.json` region `dub1` (database in Ireland); `npm run check:production [-- --connect]` (5 unit tests; checked
      against the local database)

### Next (owner actions, see the plan's steps 3–11)
- [x] `main` created from `claude/sharp-planck-3k72e8` (owner's approval, 20 December 2026)
- [x] `main` is the default branch (20 December 2026)
- [x] Supabase project created by the owner (West EU / Ireland): migrations, `femicid_web`, coverage
      start 2025-01-01; database checks ok (20 December 2026)
- [x] Supabase Auth: sign-ups off, password rules, TOTP enabled, URL configuration; e-mail templates
      need custom SMTP on the free plan (skipped)
- [x] Vercel project (Hobby): `https://femicid-ro.vercel.app`, private placeholder served
- [x] First administrator created in the dashboard and authorized with `grant`
- [x] `FEMICID_ADMIN_MFA=off` (owner's decision, 20 December 2026: password only). Accounts with an
      authenticator are still asked for it; dashboard notice; `check:production` warns; 5 unit tests;
      verified locally (password-only sign-in reaches `/admin` when off, enrollment when unset);
      admin e2e 37/37 with the default
- [x] Owner: `FEMICID_ADMIN_MFA=off` in Vercel; signed in (password only)
- [x] GitHub secrets `FEMICID_SYNC_URL` and `FEMICID_SYNC_SECRET` added by the owner
- [x] "Activează doar presa națională" on `/admin/surse` (owner's choice: national press only at
      the start; regional and police sources stay imported but inactive); integration test
- [x] National sources enabled by the owner (39 sources from 22 publications; EVZ and TVR Info
      yielded no usable source)
- [x] Detection ignores feeds and sitemaps hosted outside the publication's own domain (found in
      production: an Agerpres page announced a feed served through a third-party proxy and feed
      generator); unit + integration tests. The sync never fetches such a source (error in the
      run log until disabled). Owner: disable the existing Agerpres RSS source
- [x] Methodology 2026-12-v4 after the first production sync (4 of 5 queued articles unrelated):
      a woman's violent death in one sentence; "victima" is not a female signal; "found dead" goes
      to review; anniversaries not relevant; conflicting counties stay unknown
- [x] Historical backfill never searches before the coverage start date: new jobs are refused,
      active jobs are clamped (or stopped if they end before it) at each sync, and the form
      defaults to the coverage start (production jobs had been created from 2015); integration test
- [ ] Limit Vercel variables to Production or disable preview deployments
- [x] Schedule secrets, backups, sources and backfill (plan steps 7–11): sync secret in Vercel,
      GitHub and Supabase Vault; encrypted backups; national press only; backfill from 2025-01-01;
      sync every 15 minutes from Supabase pg_cron (GitHub schedule kept as a fallback)
- [x] Owner deleted the Agerpres source with the off-site feed; re-detection found no own feed
- [x] Archive search does not repeat archives searched to the end, and continues searches that
      stopped at their step limit or after repeated errors (integration test)
- [x] One publication per case, the most trusted one (owner's decision, 25 December 2026)
- [x] AI duplicate check among published cases, started from Sincronizare (integration tests)
- [x] Owner set the order of publications: ProTV, Digi24, Antena 3, then as listed in `source-ranking.ts`
- [x] Owner emptied the queue (26 December 2026) and found duplicates the check had missed in Iași
- [x] Duplicate check in two steps that reads the articles again; new reports are compared with the
      county's cases before a case is published (methodology `2026-12-v10`; tests use a fake model,
      so its quality with the real one still has to be confirmed on the published cases)
- [x] County filled in from the city the articles name, for new and already published cases, without
      new AI requests (methodology `2026-12-v11`); "Fără județ" filter in Admin → Cazuri
- [x] Duplicate check over all published cases at once, with every article of similar cases; the AI
      chooses the article that stays (methodology `2026-12-v12`; tests use a fake model)
- [ ] Owner: press "Caută duplicate cu AI" again under `2026-12-v12`, after the first run has filled in
      the counties, then check Iași and Buzău
- [x] The AI follows the definition on /despre (partner, family, or signs of a gender-related motive);
      cases published earlier are checked once in ordinary runs, the others withdrawn, and victims
      count only women and girls killed (methodology `2026-12-v13`; tests use a fake model)
- [ ] Owner: after the check, look through Admin → Cazuri → "Retras" for cases withdrawn wrongly
- [x] Admin → Cazuri: one CSV with every case (withdrawn and merged ones too) and the articles the AI
      rejected, with the recorded reason, for comparing the archive with other lists
- [x] Compare that file, case by case, with the 48 femicides of 2026 counted by Stop Femicidelor (31
      December 2026; their number 8 is not identified). 37 of their incidents are on the site. Missing:
      one merged with another killing (fixed below), six withdrawn because they do not meet the
      definition on /despre, two reported only by local press, which is not monitored
- [x] Merges between reports that are months apart are looked at again by the AI, once each, and separated
      when they are different killings; "Separă cazurile" on a merged case undoes a merge by hand
      (tests use a fake model). A separated case without a county gets it from the city in its articles;
      before this fix it was counted on the site but missing from the map
- [x] A report published months after a similar case in the same town is added to it only when the AI says it
      is the same killing (the rules alone did it before, without looking at the dates of the reports). The
      second look at merges no longer counts a merge as right when the articles could not be read, hides
      the facts the kept case took from the other, and records the AI's reason
- [ ] Download the CSV of Admin → Cazuri again (it now lists the articles of each case and the merge
      history) and check the articles added directly to cases (1,046 on 31 December 2026) for other
      killings; find there why the November case of Timișoara was not separated automatically
- [x] Public interface redesigned at the owner's request (31 December 2026), above all /statistici: one mark
      per case, one calendar instead of four time charts, counties grouped by count with a small map,
      findings in words, all tables in one place; the cumulative chart was dropped. The homepage no longer
      says that a person checks every case before it is published
- [x] The whole interface rebuilt after the owner's own design (mock-ups of 31 December 2026): light pink
      look, Lora + DM Sans, pills; homepage with the text beside the map and a county list; /statistici with
      one question per tab (months, counties, victims, perpetrators) and its choices in the address; /despre
      became /metodologie (redirect) with folded sections; archive, help, privacy, 404, private placeholder,
      icons and the admin area in the same style. The map and the statistics open on the newest year with
      cases, so January does not start empty; public browser tests pass with the clock in 2026 and in 2027
- [x] Owner: approve updating `main` with the new interface (approved from pictures; live on the private
      site since 31 December 2026)
- [x] /metodologie completed at the owner's request (31 December 2026): the definition (what is counted and what
      is not) and the four steps from a newspaper to the site are open, no longer behind a "+"; new are the
      list of publications, what happens when the author is unknown, why other lists have other totals and how to
      cite the figures. Corrected on it, and on /confidentialitate where it said the same: only the national press is
      searched (no institutions, no GDELT), headlines can contain a name, the AI's rejections keep the
      extracted facts for up to 12 months
- [x] Owner: approve updating `main` with the methodology page (live on the private site since 31 December 2026)
- [x] Headlines are shown without the publication's own name at their end (owner's choice, 31 December 2026):
      " - Știrile ProTV" on 77 of the 103 cases in the owner's CSV, although the publication stands beside them.
      Also in the admin area and in the CSV; the stored title stays as the newspaper wrote it
- [x] Owner: approve updating `main` with the clean headlines (live on the private site since 1 January 2027)
- [ ] Change `UPDATED_ON` in the methodology page whenever a rule described there changes
- [x] Find where the cases of 2026 that are missing from the site were lost (31 December 2026). Two were
      reported only by local press: none of the 5,527 and 4,164 titles published by six national newspapers
      in the days after them mentions them. The third (number 8 of Stop Femicidelor) is most probably already
      on the site. The word filter lost nothing by itself: 195,799 titles of 2025 and 2026 checked at three
      newspapers. One case of 2025 was lost by our own rule for later reports without a date (fixed in
      methodology `2026-12-v14`; the fix was checked on the real article, the model's part only with a fake one)
- [x] Every case on the list of Stop Femicidelor goes on the site whatever the AI decides (owner's choice, 31
      December 2026): a tick on Admin → Import → "Mai multe articole" (tests use a fake model)
- [x] Owner: paste there, with the tick, the articles of the six withdrawn cases and of the two reported only
      by local press (done on 1 January 2027: Timiș shows four cases, as expected)
- [ ] Check that the two reported only by local press (Vâlcea, Iași) were published after the synchronization;
      an article whose page cannot be read or has no date waits at "De analizat" instead. Then 2026 has all
      47 incidents of the list and three others
- [ ] Owner: import the lost case of 2025 (one of the eleven in "Public launch")
- [x] Four published cases that are not femicides of the covered period (an article about the law; killings of
      2024, 1999 and about 2005) are withdrawn by the next synchronization, at the owner's request (1 January
      2027): `src/lib/ingestion/corrections.ts`, usable for later requests too
- [x] Owner: approve updating `main` with these withdrawals (live since 1 January 2027)
- [ ] Check after the synchronization that 2026 has two cases fewer (about 50 with the list of Stop
      Femicidelor complete) and 2025 two fewer
- [x] The Republic of Moldova on the map, after the owner's picture (1 January 2027): `/moldova`, a switch
      between the two countries on both maps, 37 districts, five named towns, years as underlined text. It has
      no cases and says so; the picture's numbers were only an example. Its map is an open one, because the
      picture's cannot be used and draws Chișinău three times too small (DATA_SOURCES.md)
- [x] Owner: approve updating `main` with the Republic of Moldova (live on the private site since 1 January 2027)
- [x] The names of all 37 districts on that map instead of the five towns, whose dots looked like cases
      (owner's request, 1 January 2027); "Stânga Nistrului (Transnistria)" is now just "Transnistria"
- [x] The Republic of Moldova on /cazuri and /statistici (owner's request, 1 January 2027): the same switch
      between the countries stands above the title, the list of places holds the districts, and the pages say
      that no case was added yet. Checked with fictional cases placed in Moldova for a moment
- [x] Owner: approve updating `main` with the names and the filters (live on the private site since 1 January 2027)
- [ ] Owner: find news sources from the Republic of Moldova; then its cases: a migration (country and
      districts, run by the owner in Supabase), the admin form, the definition for the AI (new
      `METHODOLOGY_VERSION`) and /metodologie, duplicates per country, the descriptions of /cazuri and
      /statistici for search engines
- [ ] Follow the reform that would replace the districts from the local elections of 2027
- [ ] Look again at a withdrawn case of January 2025 (Ilfov): one of its articles may mention a sign listed in
      the definition
- [ ] An autopsy that shows a woman was not killed does not reach her published case: the article is
      rejected on its own (seen once, April 2026)
- [ ] Check `src/lib/geography/cities.ts` against the official register of localities (SIRUTA)
- [ ] Owner: stop the Adevărul archive search and disable "Adevărul (arhivă)" (owner's decision:
      too slow; the Adevărul feed keeps monitoring new articles)

## Phase 5 — Production readiness (see "Public launch" at the top)
- [x] Real news sources, the AI provider, scheduled processing and historical collection on the deployment
      (owner's requirement, 20 December 2026)
- [x] Security, privacy and methodology reviews (1 January 2027; a legal review is still missing)
- [~] Deployment, domain, monitoring, backups: all but the domain
- [x] Public submissions and correction requests: the form on /contact (1 January 2027)

## Future improvements
- [ ] Optional controlled zoom on mobile for the Bucharest/Ilfov area
- [ ] Higher-resolution boundaries
- [ ] Visual regression snapshots in CI
