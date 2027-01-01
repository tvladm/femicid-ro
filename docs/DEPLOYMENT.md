# Deployment plan

Status: **stage 1 (private operation) is live since 20 December 2026** at
`femicid-ro.vercel.app`: visitors see a placeholder, collection and the admin
area work for real. **Stage 2 (public release) needs the owner's explicit
approval**; what is left to do is in TASKS.md, "Public launch". Every step that
creates an account, deploys, buys or incurs charges is done by the owner or
needs their approval. Plan limits were last checked on 1 January 2027; they
change, so check them again when acting.

Goal: the collection pipeline runs on its own every 15 minutes and publishes
what the AI finds to be a femicide; the owner looks at the published cases
afterwards.

## Recommended setup (no cost)

| Part | Service and plan | Why | Limits that matter |
| --- | --- | --- | --- |
| Website and server functions | Vercel, Hobby (free) | Native Next.js 16 support (Cache Components, Server Actions) | Functions run at most 300 s (`/api/sync` stops itself at 240 s). Hobby is for non-commercial use only: fine for a volunteer, non-profit archive without ads or paid services. Traffic limits: see "How many visitors the free plan holds". |
| Database and sign-in | Supabase, Free, region West EU (Ireland, `eu-west-1`; created 20 December 2026) | PostgreSQL + Auth already used locally; EU data location | 500 MB database (metadata only, so years of use); **no automatic backups**; a project with no database activity for a week is paused (the 15-minute sync keeps it active). |
| Schedule | Supabase pg_cron, every 15 minutes (below); GitHub Actions (`.github/workflows/sync.yml`) a few times a day as a fallback | Free | The GitHub run also raises the alarm: it fails, and GitHub e-mails the owner, when the site does not answer, a run breaks or the AI cannot work (no credit, budget spent). GitHub turns scheduled workflows, backups included, off after 60 days without repository activity; re-enabling is one click. |
| Backups | Nightly encrypted dump by GitHub Actions (`.github/workflows/backup.yml`) | Free; the repository is public, so the dump is encrypted with a key only the owner holds | Keeps 30 days. Alternative: Supabase Pro (about $25/month) with daily backups. |
| Discovery | Publishers' feeds and sitemaps, GDELT | No key, no cost | GDELT rate-limits shared addresses; retried automatically. |
| AI analysis | Anthropic API, Claude Haiku 5.5 (owner's choice, 23 December 2026) | Decides what is published | Paid from the owner's credit, at most the monthly budget set in `/admin/sincronizare`. Without credit or budget articles wait and nothing new is published. |
| Address | `<project>.vercel.app` first | No purchase needed | A domain such as femicid.ro is a purchase: the owner's decision. |
| Auth e-mails | Supabase built-in mailer at first | Enough for the owner's own invitation | Sends only to the Supabase project's team members, a few per hour; custom SMTP is needed before inviting other editors. |

Region: the Vercel functions run in Dublin (`dub1`, `vercel.json`) next to the database in Ireland.

### How many visitors the free plan holds

Vercel Hobby includes, per month, 1 million requests, 1 million function
invocations, 4 hours of CPU time, 360 GB-hours of memory and 100 GB of traffic
(checked 1 January 2027). Above a limit the site can be paused, usually until 30
days have passed. Requests run out first. Measured on a production build on 1
January 2027: the first view of the map makes 17 requests (410 KB), a visit that
goes on to the cases and the statistics about 25 (490 KB). The free plan
therefore holds roughly 40,000 such visits a month, or 58,000 that see only the
map. Counting the visit adds two small requests; if Vercel counts its own, that
makes about 37,000 and 52,000. Vercel Pro costs $20 a month and continues above its
included volume for a charge, so a spend limit must be set there. The owner's
decision (1 January 2027): the free plan at first, Pro in the month with much
advertising.

### Counting visitors

Vercel Web Analytics, free, from the first public day (owner's decision, 1 January
2027; what is recorded: ARCHITECTURE.md, "Visits"). The code starts it by itself on
the public site; Vercel has to be told once: project → Analytics → Enable, then a
new deployment. Past visits cannot be counted. Limits checked on 1 January 2027:

- **Visitors** are counted once a day each. Somebody who comes back on another day, or
  with another device, counts again, so the number for a month is not exactly the
  number of people. Somebody whose browser blocks such scripts is missing.
- **Page Views** are visits here, and **Bounce Rate** is always 100%, because only
  the first page of a visit is sent.
- The free plan holds 50,000 events a month, which means 50,000 visits; above that
  counting goes on for three days and then pauses.
- The free plan shows only the last month: write the numbers down every month.

## Stage 1 — private operation (recommended first)

Run collection and review for real, without opening the public site yet.
Public release still has blockers (help-page numbers verified against official
sources, privacy page naming the host and reviewed, methodology criteria,
contact address; see TASKS.md). Whether Vercel's free plan can password-protect
the production address is unclear in its own documentation, so the site gets
its own switch:

- **Built:** `FEMICID_SITE_MODE=private` — every public path (pages, their
  data requests, sitemap) answers with a short "în pregătire" page without
  data or phone numbers, `noindex`, and robots.txt disallows everything;
  `/admin` and `/api/sync` work normally and the dashboard says the site is
  closed. Approved cases are stored as published and appear when the switch is
  removed (and the site redeployed). Enforced in `src/proxy.ts` before any page
  or cached payload is served; verified on a production build.
- **Administrator preview:** while the site is private, the dashboard offers
  "Vezi site-ul public (doar pe acest dispozitiv)". The Server Action checks
  the session and sets a signed, 8-hour, HttpOnly cookie (`femicid_preview`,
  path `/`) on that administrator's browser only; the proxy then serves the
  real pages to that browser with `Cache-Control: private, no-store` and
  `noindex`. The signing key is derived from `FEMICID_SYNC_SECRET` (no new
  secret). Public pages never set it; "Închide previzualizarea" removes it.
  Verified on a local production build: the admin saw the map and archive, an
  anonymous browser saw the "în pregătire" page, and after closing the
  preview the admin saw it too.

## Steps

Who does what: the owner creates accounts and enters secrets (never in chat);
Claude prepares code and configuration and checks each step.

1. **Approve this plan** — done (20 December 2026: free plans, private stage
   first, encrypted GitHub backups).
2. **Prepare the code** — done (20 December 2026): the private-site switch,
   the encrypted backup workflow (`.github/workflows/backup.yml`,
   `scripts/backup/`), the region in `vercel.json` (`dub1`, next to the database) and
   `npm run check:production`, which checks the configuration without printing
   secrets (`-- --connect` also checks the database role, migrations, dataset
   kind and coverage date).
3. **Production branch** — done (20 December 2026, owner's approval): `main`
   was created as an exact copy of `claude/sharp-planck-3k72e8`. Owner: in
   GitHub → Settings → General, set the default branch to `main`, and protect
   it (Settings → Branches: require a pull request before merging). Vercel
   deploys production from `main` only; later work reaches `main` through
   reviewed pull requests.
4. **Supabase project** (coverage start date: **1 January 2025**, owner's
   decision of 20 December 2026) — owner: created (Free, West EU / Ireland), migrations applied, `femicid_web` role and coverage date set, `check:production -- --connect` database checks all ok (20 December 2026). Reference: follow
   `DATABASE.md` → "Production setup": apply migrations (`supabase db push --remote`),
   create the `femicid_web` role with a generated password, Auth settings
   (sign-ups off, TOTP MFA, redirect URL), coverage start date.
5. **Vercel project** — owner: created (Hobby, `https://femicid-ro.vercel.app`,
   private placeholder served, 20 December 2026). Import the repository, production branch
   `main`, environment variables:
   `FEMICID_DATA_SOURCE=database`, `FEMICID_SITE_MODE=private`,
   `DATABASE_URL` (pooler URL, `femicid_web` role), `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `FEMICID_SYNC_SECRET`
   (generated, at least 32 characters), and `FEMICID_ADMIN_MFA=off` (owner's
   decision of 20 December 2026: password only, no authenticator app). Never `SUPABASE_SECRET_KEY`,
   `FEMICID_TEST_FETCH_HOSTS` or `FEMICID_FETCH_PROXY`. Leave
   `FEMICID_ALLOW_INDEXING` unset.
6. **First administrator** — owner, without e-mail (template editing and
   invitations need custom SMTP on the free plan):
   - Supabase dashboard → Authentication → Users → **Add user → Create new
     user**: own e-mail, a strong password (12+ characters, upper/lower case,
     digits), **Auto Confirm User** ticked;
   - on their computer, a file `.env.admin.local` (git-ignored) with
     `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (Settings → API Keys) and the same
     `DATABASE_URL` as the website; then
     `node --env-file=.env.admin.local scripts/admin.ts grant --email … --name "…" --role admin`;
   - sign in at `/admin` (with `FEMICID_ADMIN_MFA=off`, the password is
     enough; otherwise set up the authenticator app).
   Done 20 December 2026: account created and authorized as admin.
7. **Check** — owner, on their computer: `vercel env pull .env.production.local`
   then `npm run check:production -- --connect`; fix anything marked FAIL.
8. **Schedule** — owner: repository secrets `FEMICID_SYNC_URL`
   (`https://<project>.vercel.app/api/sync`) and `FEMICID_SYNC_SECRET`.
9. **Backups** — owner:
   - on their own computer, create the key pair: `age-keygen -o femicid-backup.key`
     (install `age` first). Keep `femicid-backup.key` offline in two safe
     places (for example a password manager and an encrypted USB stick):
     without it the backups cannot be opened. It never goes to GitHub.
   - repository secrets: `FEMICID_BACKUP_AGE_RECIPIENT` = the public key the
     command printed (`age1...`), and `FEMICID_BACKUP_DATABASE_URL` = the
     Supabase **session pooler** connection string (port 5432, IPv4; the
     direct connection is IPv6-only and GitHub's runners have no IPv6) with the
     `postgres` role. This secret can read everything: it is used only by the
     backup workflow, which never runs for pull requests.
   - run "Database backup" once by hand (Actions tab) and check that the
     artifact appears.
10. **Sources and backfill** — owner in `/admin`: import the catalogue, check
   publishers' terms, enable sources, start a historical search from 1 January
   2025 (the coverage start date), enable "Sincronizare programată". Record sources in
   `DATA_SOURCES.md`.
11. **First week** — check runs and the queue daily; GDELT and the regional and
   police sources were not yet tested from a real server; adjust sources.
   Test a restore once into a second free Supabase project (below).

## Scheduler in Supabase (pg_cron)

GitHub runs scheduled workflows late or not at all on busy days (on 21
December 2026 the 15-minute schedule ran once in five hours). The reliable,
free alternative is Supabase's own scheduler: `pg_cron` starts a job every
15 minutes and `pg_net` sends the request; the secret stays in Supabase Vault.
Overlapping calls are harmless (a run starts only when no other one is active,
`src/lib/ingestion/runs.ts`), so the GitHub workflow can stay as a backup.

1. Supabase dashboard → Integrations → Cron: enable it (installs `pg_cron`).
   Database → Extensions: enable `pg_net`.
2. SQL Editor, replacing the placeholder with the deployment's
   `FEMICID_SYNC_SECRET` (never commit or paste it elsewhere):

```sql
select vault.create_secret('PASTE_FEMICID_SYNC_SECRET_HERE', 'femicid_sync_secret');

select cron.schedule(
  'femicid-sync',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://femicid-ro.vercel.app/api/sync',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'femicid_sync_secret')
    ),
    timeout_milliseconds := 300000
  );
  $$
);
```

3. Check: `select * from cron.job_run_details order by start_time desc limit 5;`
   (the job ran) and the admin "Jurnal" (the sync ran). To stop it:
   `select cron.unschedule('femicid-sync');`. If the sync secret changes,
   update it with `vault.update_secret` as well as in Vercel and GitHub.

## Restoring a backup

1. Download the artifact from the "Database backup" run (Actions tab) and unzip it.
2. Create the target database's schema: a new Supabase project, then
   `supabase link` and `supabase db push --remote`.
3. On a trusted computer with the private key:
   `RESTORE_DATABASE_URL=<target session-pooler URL, postgres role> AGE_IDENTITY=femicid-backup.key scripts/backup/restore.sh femicid-<date>.sql.gz.age`
   It replaces the target's data in one transaction (all or nothing).
4. Create the `femicid_web` role on the new project (DATABASE.md, step 2),
   point the website's `DATABASE_URL` at it and redeploy.

The round trip (backup → fresh database built from the migrations → restore →
every table's row count compared) is tested by `npm run backup:test-restore`
on the local stack: 19 tables, 921 rows matched on 20 December 2026. A restore
into a hosted Supabase project has not been tested yet (step 11).

## Stage 2 — public release (separate approval)

After "Public launch" in TASKS.md is done. In Vercel → Settings → Environment
Variables:

| Variable | Value |
| --- | --- |
| `FEMICID_SITE_MODE` | delete it |
| `NEXT_PUBLIC_SITE_URL` | the public address, `https://femicid.ro` once the domain works (used for canonical links, the sitemap, the sharing picture and sign-in e-mails) |
| `FEMICID_ALLOW_INDEXING` | `true` |
| `FEMICID_CONTACT_EMAIL` | a real, monitored address, not the one used to sign in to `/admin` |
| `FEMICID_OPERATOR_NAME` | who is responsible for the site, as it should be published |

In Vercel → Analytics press Enable. Then redeploy (the variables are read during the
build) and check:

1. `npm run check:production -- --connect` with the new variables: nothing marked FAIL.
2. Every page opens in a private browser window; `/robots.txt` allows pages and
   disallows `/admin`; `/sitemap.xml` lists the public pages with the new address.
3. The address sent in a WhatsApp or Facebook message shows the title and the picture.
4. If the domain becomes the main address and `femicid-ro.vercel.app` redirects to
   it, change the address in the Supabase job (`cron.alter_job`) and in the GitHub
   secret `FEMICID_SYNC_URL`: a redirected POST does not reach the endpoint.
   In Supabase → Authentication → URL Configuration, replace the site address too.
5. The next synchronization ends well (`/admin/sincronizare`).
6. Vercel → Analytics shows the visit made at step 2.
7. Google Search Console: add the domain and submit the sitemap.

To close the site again: set `FEMICID_SITE_MODE=private` and redeploy.
Later: custom SMTP before more editors, and then
`FEMICID_REQUIRE_INDEPENDENT_APPROVAL`.

## Costs

Hosting as above: **€0/month**. AI analysis is paid from the owner's Anthropic
credit, at most the budget set in `/admin/sincronizare` (estimates in
`AUTOMATION.md`). Possible other costs, each the owner's decision: a domain
(yearly fee), Supabase Pro for managed backups (from $25/month), Vercel Pro
($20/month) for months with many visitors or if the project becomes commercial.
