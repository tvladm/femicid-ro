# Automated collection: operations, services and costs

This document explains how femicid.ro collects cases automatically, what has
to be set up outside the code for it to run against real news sites, and
what it costs. Methodology (what is analysed and how) is in
[`AI_METHODOLOGY.md`](AI_METHODOLOGY.md); the database in
[`DATABASE.md`](DATABASE.md).

## What runs without anyone

Every synchronization (`POST /api/sync`, called by a scheduler) does, in order,
within a time limit (`FEMICID_SYNC_MAX_SECONDS`, default 240 s):

1. **Monitoring.** Each enabled source that is due is checked: RSS/Atom feeds,
   news sitemaps, listing pages and the GDELT search. New links whose title
   looks relevant are queued. Already seen or already known URLs are skipped.
2. **Historical backfill.** Active backfill jobs advance a few steps (at most
   `max_backfill_steps_per_run`, default 10, and at most 40% of the run):
   one sitemap file, one listing page or one day of GDELT results per step.
   Their articles are queued with a lower priority than new reports.
3. **Processing.** Queued articles are fetched (robots.txt respected, polite
   pauses per site, paywalls never bypassed), analysed (rule-based analyser,
   or the language model within the monthly budget), checked for duplicates
   and grouped automatically into incidents when the match is strong.

Nothing is published by a synchronization. Each incident waits in
`/admin/candidati` for an editor.

## The editor's recurring work

Open **Articole** (`/admin/candidati`). Each row is one incident: one article
or a group of articles about the same event. On the incident page:

- **Aprobă și publică** confirms that the incident meets the criteria; the
  case is created with all dated articles as sources and published. (With
  `FEMICID_REQUIRE_INDEPENDENT_APPROVAL=true` it waits for a second editor.)
- **Adaugă la cazul existent** when the incident is already recorded.
- **Respinge** (with a reason) when it is not a femicide, is an attempt, is
  outside Romania, etc.

After each decision the next article opens. **Creează ciornă pentru editare**
and the detailed form remain available when something needs correcting
(conflicting facts are left empty and listed). When an article was grouped
by mistake, "Alt incident: scoate din grup" separates it.

## One-time setup in the application (administrator)

1. **Sources.** `/admin/surse/catalog` → "Importă" (repeat until all sites are
   processed). Each site's feed and sitemaps are detected from its homepage and
   robots.txt; sources are created disabled. Only feeds and sitemaps on the
   publication's own host (or a subdomain) are used: a feed announced on the
   page but hosted elsewhere (a proxy or feed generator that scrapes the site)
   is ignored and noted, because it would sidestep the publisher's robots.txt
   and terms. The sync applies the same rule to existing sources: a source
   whose address is not on its publication's site is never fetched, and the
   run reports an error until it is disabled. Add other sites from
   `/admin/surse/noua` (only the address is needed).
2. **Terms of use.** Check each publisher's terms (and the result of detection,
   recorded in each source's notes), then enable the sources: individually, or
   on `/admin/surse` with the confirmation checkbox, either the national
   publications only (the owner's choice for the start, 20 December 2026) or
   every inactive source. The
   confirmation, its author and date are stored and audited. Record enabled
   sources in [`../DATA_SOURCES.md`](../DATA_SOURCES.md).
3. **Historical backfill.** Never before the coverage start date: earlier
   start dates are refused and active jobs are clamped to it at each sync.
   `/admin/cautare-istorica`: choose the period,
   starting at the coverage start date (1 January 2025, the owner's choice;
   earlier incidents are not published), and start. Progress is shown per source; jobs can be
   stopped.
4. **Schedule.** `/admin/sincronizare`: enable "Sincronizare programată", set
   the limits (fetches and AI calls per run, monthly AI budget, discovery
   filter, backfill steps per run).

## External services and credentials

| Need | Service (suggested) | Credential / configuration | Cost |
| --- | --- | --- | --- |
| Web hosting (Next.js, server functions) | Vercel, or any Node.js host | project environment variables (see `.env.example`) | Free tier may be enough for a preview; a paid plan is likely needed for longer function time limits and commercial-use terms. Check current plans. |
| Database and sign-in | Supabase (PostgreSQL + Auth) | `DATABASE_URL` (login role in `femicid_app`), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the secret key only for CLI scripts | Free tier for testing; a paid plan for production backups and no pausing. Check current plans. |
| Scheduler | GitHub Actions (`.github/workflows/sync.yml`, included), Vercel Cron, or any cron service | repository secrets `FEMICID_SYNC_URL`, `FEMICID_SYNC_SECRET` (same value as the deployment's, at least 32 characters) | Free for a public repository |
| Discovery | Publishers' feeds, sitemaps and pages; GDELT DOC 2.0 API | none (GDELT is free and needs no key) | Free |
| AI analysis (optional) | Anthropic API | `FEMICID_AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` (server only), and a monthly budget > 0 set in `/admin/sincronizare` | Pay per use (estimates below); capped by the budget |
| Outbound network | The hosting provider's normal internet access | none | Included |

No paid search API is needed: discovery reads the publishers' own feeds and
sitemaps and the free GDELT index.

### Network access

The deployed application fetches feeds, sitemaps, robots.txt and article pages
directly from the publishers' servers, and the GDELT API at
`api.gdeltproject.org`. A normal hosting provider allows this. (The
development sandbox used to build the project blocks these hosts, which is why
real-site verification needs either an allowance for specific hosts or a
deployment.) Pages are requested by `FemicidBot/1.0` with a link to
`/metodologie#automatizare`; publishers can block it in robots.txt and the
application obeys.

### Time limits

A synchronization stops itself at `FEMICID_SYNC_MAX_SECONDS` (default 240).
Set it below the hosting provider's function time limit (`/api/sync` declares
`maxDuration = 300`). Interrupted items are retried automatically (leases),
later and later, and given up after five attempts; no request or page can hold
a run (limits on the whole request and on the reading of a page).
With the defaults (at least 10 seconds between requests to the same site, 30
article fetches per run), one run processes up to 30 articles; every 15
minutes that is at most about 2,900 a day, so a large backfill is worked
through over days or weeks. Raise "fetches per run" carefully and keep the
per-site interval polite.

Since 24 December 2026 a run fetches and analyses up to three articles at the
same time (`FEMICID_SYNC_CONCURRENCY`, 1–8), one site per lane, so the
per-site interval still holds; AI calls take seconds each, so lanes multiply
what a run can do. Decisions (duplicate detection, the AI's "same incident?"
question, publication) run one at a time, so two reports of one new incident
analysed together still become one case (an integration test checks this).
Reaching "AI calls per run" ends the run's analysis (the rest waits for the
next run) instead of fetching articles it cannot analyse. To work through a
backlog faster, raise "fetches per run" and "AI calls per run" (for example
to 150) and, temporarily, run the Supabase job every 5 minutes:
`select cron.alter_job((select jobid from cron.job where jobname = 'femicid-sync'), schedule := '*/5 * * * *');`
(back to `'*/15 * * * *'` once the queue is empty). Anthropic's rate limits
for the account apply; a rate-limit error pauses the run's analysis and the
next run continues.

## Cost estimates for AI analysis

The rule-based analyser is free and is the default. The language model is used
only when an administrator sets a monthly budget above 0; every call is
checked against a worst-case cost first, and spending is recorded in
`ai_usage`. An unchanged article is never sent twice (cache by content hash and
methodology version).

Rough per-article cost, assuming about 4,000 input tokens (instructions plus a
typical news article) and 1,500–3,000 output tokens (structured result plus
reasoning at the default `medium` effort). **These are estimates, not
measurements**; the real figure appears in `/admin/sincronizare` after the
first calls.

| Model (`FEMICID_AI_MODEL`) | Price per million tokens (input / output) | Per article (estimate) | 1,000 articles (estimate) |
| --- | --- | --- | --- |
| `claude-opus-5-5` (default) | $4 / $20 | $0.05–0.08 | $50–80 |
| `claude-sonnet-5-5` | $2 / $10 | $0.02–0.04 | $20–40 |
| `claude-haiku-5-5` | $0.10 / $0.50 | under $0.01 | $1–2 |

Volume depends on the sources and the filter: only articles that pass the
topic filter are analysed. As an order of magnitude, a few hundred to a
thousand articles a month from monitoring, and a one-time backfill of several
thousand to tens of thousands of articles for a decade of archives. Start with
a small budget (for example $10), check the measured cost per article, then
adjust. Once the budget is reached or the credit is used up, articles wait in
the queue (the scheduled GitHub run then fails, and GitHub e-mails the owner).

The Anthropic request enables server-side fallbacks
(`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`): if the model
declines a request, the API retries on a fallback model automatically; the
model that answered is recorded with the result.

## What has and has not been verified

- Verified with automated tests against fictional local sites (`*.fictiv.test`)
  and a fake model server: detection, all discovery kinds, backfill, grouping,
  one-click approval and publication, rejection, independent approval, access
  control. See TASKS.md for the test runs.
- **Verified against real news sites on 20 December 2026** (`npm run test:live`
  in a cloud sandbox, rule-based analyser, no AI, nothing published). Counts
  only; this repository is public, so headlines of unreviewed articles are not
  recorded here.
  - Detection found an RSS feed and archive sitemaps for Digi24, Știrile ProTV,
    Adevărul and Libertatea (feeds of 50–229 items). HotNews had moved to
    `hotnews.ro` (catalogue updated; that host was not allowed in the sandbox).
  - Run 1 (6 sources, 7-day backfill): 10,075 sitemap and feed entries seen,
    38 articles kept by the topic filter, all 38 fetched and analysed: 12
    `possible_femicide`, 22 `requires_review`, 4 `not_relevant`. GDELT and one
    Libertatea sitemap answered HTTP 429 (rate limited); the jobs retry later.
  - The analyser found a county in only 11 of 38 articles, so no incident was
    grouped. Methodology `2026-12-v2` also reads the county from the headline.
  - Run 2 (Digi24 and Știrile ProTV): 5,210 entries seen, 36 kept and
    analysed, county found in 17; the same incident reported by both outlets
    was grouped automatically. No errors.
  - Run 3 (same two sites, methodology `2026-12-v3`, incidents abroad
    filtered out): of the same 36 articles, 14 went to "likely irrelevant"
    (all about incidents outside Romania or unrelated) and 22 to the review
    queue (down from 33); no incident in Romania was filtered out. About a
    third of the remaining queue is still noise (obituaries, male victims,
    attempts).
  - Run 4 (20 December 2026, methodology `2026-12-v4`, Digi24, Știrile ProTV,
    Adevărul and Mediafax, 7-day backfill): 10,563 entries seen, 32 kept and
    analysed, no errors. 13 went to "likely irrelevant" (incidents abroad or
    male victims), 19 to the review queue: 8 `possible_femicide` (all reports
    of women killed in Romania) and 11 `requires_review` (7 about women
    killed, including follow-ups; 4 noise: male victims and one attempt).
    4 of the 19 have no county although the headline names one; the report
    does not keep the text, so whether the new rule for conflicting counties
    caused this was not checked.
  - Quality, by reading the results of runs 1–2: most true reports of women killed in
    Romania were classified `possible_femicide` or `requires_review`, but
    roughly 40% of the queue was noise the rules cannot exclude (deaths abroad
    or in wars, obituaries, male victims), and several duplicates stay
    ungrouped because the rules rarely extract a date or locality. The
    optional AI analyser is expected to cut both; it was not part of this
    check (it needs the owner's key and budget).

### Running the real-source check

`npm run test:live` runs the whole pipeline against real sites, from any machine
that can reach them (it needs the local database: `npm run db:start`). It works
in a throwaway database: it imports catalogue entries, enables them, creates
backfill jobs for the last few days, then runs two sync cycles with the
heuristic analyser (no AI key, no charges). It prints what each site's
detection found, the run counters, fetch warnings and the resulting candidates
and incident groups, and writes the same data, metadata only, to
`test-results/live-report.json` (not committed).

| Variable | Default | Meaning |
|---|---|---|
| `FEMICID_LIVE_SOURCES` | `gdelt-romania,digi24,hotnews,stirileprotv,adevarul,libertatea` | Catalogue keys to test |
| `FEMICID_LIVE_BACKFILL_DAYS` | `7` | Days of history to search |
| `FEMICID_LIVE_MAX_FETCHES` | `20` | Article fetches per run (polite limit) |
| `FEMICID_FETCH_PROXY` | `HTTPS_PROXY` if set | Egress proxy, for machines that may reach the internet only through one (cloud sandboxes) |
| `FEMICID_LIVE_PUBLIC_LOG` | unset | Set it wherever the output is public (for example a public CI log): only counts, per-site detection and warnings with article addresses reduced to the site are printed, never headlines or links of unreviewed articles |

Being polite to publishers is built in: robots.txt, at least 10 seconds between
requests to one host, and the fetch cap. A full run takes several minutes.
