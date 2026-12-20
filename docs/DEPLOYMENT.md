# Deployment plan

Status: **plan only — nothing is deployed.** Every step that creates an
account, deploys, buys or incurs charges needs the owner's explicit approval.
Prepared 20 December 2026; plan limits change, so check them again when acting.

Goal: the collection pipeline runs on its own every 15 minutes, and the
editor's only recurring work is Approve/Reject in `/admin`.

## Recommended setup (no cost)

| Part | Service and plan | Why | Limits that matter |
| --- | --- | --- | --- |
| Website and server functions | Vercel, Hobby (free) | Native Next.js 16 support (Cache Components, Server Actions) | Functions run at most 300 s (`/api/sync` stops itself at 240 s). Hobby is for non-commercial use only: fine for a volunteer, non-profit archive without ads or paid services. |
| Database and sign-in | Supabase, Free, region Frankfurt (EU) | PostgreSQL + Auth already used locally; EU data location | 500 MB database (metadata only, so years of use); **no automatic backups**; a project with no database activity for a week is paused (the 15-minute sync keeps it active). |
| Schedule | GitHub Actions (`.github/workflows/sync.yml`, included) | Free for public repositories | GitHub turns scheduled workflows off after 60 days without repository activity; the admin dashboard shows the last run, and re-enabling is one click. |
| Backups | Nightly encrypted dump by GitHub Actions (to be added) | Free; the repository is public, so the dump is encrypted with a key only the owner holds | Keeps 30 days. Alternative: Supabase Pro (about $25/month) with daily backups. |
| Discovery | Publishers' feeds and sitemaps, GDELT | No key, no cost | GDELT rate-limits shared addresses; retried automatically. |
| AI analysis | Off (rule-based analyser) | No key needed | Optional later: Anthropic API key + monthly budget (see `AUTOMATION.md`). |
| Address | `<project>.vercel.app` first | No purchase needed | A domain such as femicid.ro is a purchase: the owner's decision. |
| Auth e-mails | Supabase built-in mailer at first | Enough for the owner's own invitation | Sends only to the Supabase project's team members, a few per hour; custom SMTP is needed before inviting other editors. |

Region: put the Vercel functions in Frankfurt (`fra1`) next to the database.

## Stage 1 — private operation (recommended first)

Run collection and review for real, without opening the public site yet.
Public release still has blockers (help-page numbers verified against official
sources, privacy page naming the host and reviewed, methodology criteria,
contact address; see TASKS.md). Whether Vercel's free plan can password-protect
the production address is unclear in its own documentation, so the site gets
its own switch:

- **To build (small):** `FEMICID_SITE_MODE=private` — public pages show only a
  short "în pregătire" page (no data), `noindex`; `/admin` and `/api/sync` work
  normally; the editor approves cases, which are stored as published but not
  shown until the switch is removed.

## Steps

Who does what: the owner creates accounts and enters secrets (never in chat);
Claude prepares code and configuration and checks each step.

1. **Approve this plan** (providers, stage 1, backups choice). — owner
2. **Prepare the code** — Claude: the private-site switch, the encrypted backup
   workflow, a `fra1` region setting, a production checklist command that
   checks the configuration without printing secrets. All tested, pushed.
3. **Production branch** — owner approves creating `main` from the current
   branch (or merging into it); Vercel deploys production from `main` only.
4. **Supabase project** — owner: create it (Free, Frankfurt), then follow
   `DATABASE.md` → "Production setup": apply migrations (`supabase db push`),
   create the `femicid_web` role with a generated password, Auth settings
   (sign-ups off, TOTP MFA, redirect URL), coverage start date.
5. **Vercel project** — owner: import the repository, production branch
   `main`, environment variables:
   `FEMICID_DATA_SOURCE=database`, `FEMICID_SITE_MODE=private`,
   `DATABASE_URL` (pooler URL, `femicid_web` role), `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `FEMICID_SYNC_SECRET`
   (generated, at least 32 characters). Never `SUPABASE_SECRET_KEY`,
   `FEMICID_TEST_FETCH_HOSTS` or `FEMICID_FETCH_PROXY`. Leave
   `FEMICID_ALLOW_INDEXING` unset.
6. **First administrator** — owner, from their own computer:
   `npm run admin -- invite …` (needs the Supabase secret key locally), then
   sign in, set up TOTP.
7. **Schedule** — owner: repository secrets `FEMICID_SYNC_URL`
   (`https://<project>.vercel.app/api/sync`) and `FEMICID_SYNC_SECRET`; backup
   secrets (database URL for dumps, public encryption key).
8. **Sources and backfill** — owner in `/admin`: import the catalogue, check
   publishers' terms, enable sources, start a historical search (e.g. from
   2015), enable "Sincronizare programată". Record sources in
   `DATA_SOURCES.md`.
9. **First week** — check runs and the queue daily; GDELT and the regional and
   police sources were not yet tested from a real server; adjust sources.
   Test a backup restore once.

## Stage 2 — public release (separate approval)

After the TASKS.md release blockers are done: remove `FEMICID_SITE_MODE`, set
`FEMICID_ALLOW_INDEXING=true`, optionally a domain, `FEMICID_CONTACT_EMAIL`
(real, monitored), custom SMTP before more editors, and decide on
`FEMICID_REQUIRE_INDEPENDENT_APPROVAL` (recommended with two or more editors).

## Costs

Stage 1 and 2 as above: **€0/month**. Possible later costs, each the owner's
decision: a domain (yearly fee), Supabase Pro for managed backups (about
$25/month), AI analysis (capped by the budget set in `/admin/sincronizare`;
estimates in `AUTOMATION.md`), Vercel Pro if the project ever becomes
commercial or needs longer functions.
