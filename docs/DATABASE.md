# Database, authentication and the admin area

Phase 3 adds a PostgreSQL database (Supabase), administrator authentication
(Supabase Auth with mandatory authenticator-app MFA) and the editorial admin
area at `/admin`. Phase 4 adds the tables for article discovery and the review
queue (below). The public site still works without any of it
(`FEMICID_DATA_SOURCE=demo`).

## Overview

| Piece | Where |
| --- | --- |
| Schema, roles, row-level security, audit log | `supabase/migrations/*.sql` |
| Local stack configuration (Auth settings, e-mail templates) | `supabase/config.jsonc`, `supabase/templates/` |
| Local-only login role | `supabase/seed.sql` |
| Connection pool (server-only) | `src/lib/db/pool.ts` |
| Public read path | `src/lib/data/db-repository.ts` (reads only the `femicid.public_*` views) |
| Admin data layer | `src/lib/admin/*` |
| Sessions, MFA, roles | `src/lib/auth/*`, `src/proxy.ts` |
| Administrator accounts (CLI) | `scripts/admin.ts` |
| Import the fictional dataset into a database | `scripts/db-import-demo.ts` |
| Article discovery and review queue (Phase 4) | `src/lib/ingestion/*`, `src/app/api/sync/route.ts` |
| Messages from `/contact` | `src/lib/contact/*`, `src/lib/admin/messages.ts` |

### Data model (schema `femicid`)

- `cases`: one row per incident, with an editorial `workflow_status` (`draft`, `in_review`,
  `published`, `unpublished`, `merged`) and a `classification_status`
  (`meets_criteria`, `needs_verification`, `insufficient_information`,
  `excluded`). Unknown facts are `NULL`. Only `published` cases that meet the published
  criteria and have a primary source are public; database constraints enforce
  this. The table also holds moderation fields (`internal_notes`, `review_requested_by`,
  `version` and so on) that never appear in public views.
- `victims`: an exact age (0–120 or NULL) per victim. It is used only for age groups in
  the public projection, so exact ages never leave the server.
- `articles` and `case_articles`: one article belongs to at most one case. A
  unique normalized URL means the same article cannot be attached twice.
- `dataset_settings`: one row holding the dataset kind (`production` or `demo`),
  the coverage start date and the time public data last changed.
  `coverage_gaps` lists known gaps in coverage.
- `administrators`: links `auth.users` to a role (`editor` or `admin`) and an active flag.
- `audit_logs`: append-only. Triggers reject `UPDATE`, `DELETE` and `TRUNCATE`, and
  the application role has only `SELECT` and `INSERT` on it.
- `rate_limits`: fixed-window counters with hashed keys, used by sign-in,
  password reset and the contact form; deleted after a day by the synchronization.
- `public_cases`, `public_victims`, `public_case_articles`: the only
  objects the public site reads. They are `security_barrier` views limited to
  published cases, without moderation fields.

#### Phase 4 tables (migration `20261221120000_ingestion.sql`)

None of these is readable through the public views.

- `news_sources`: monitored feeds (URL, poll interval, items per run, enabled
  flag, notes, last fetch state, ETag / Last-Modified).
- `feed_items_seen`: normalized links already looked at; pruned after 90 days.
- `candidate_articles`: the review queue. Unique normalized URL; status
  (`queued`, `pending_review`, `likely_irrelevant`, `needs_verification`, `saved`, `approved`,
  `associated`, `rejected`, `failed`); article metadata, content hash, the
  validated extraction (jsonb), duplicate suggestions, analysis method and
  methodology version, retry state (attempts, next attempt, lease). Approved
  and associated rows must reference a case (check constraint). A trigger on
  `cases` (`cases_release_candidates`) returns linked candidates to
  `pending_review` when a case is deleted. Rejection clears the extraction;
  rejected rows are deleted after 12 months and failed rows after 90 days.
  **No article text is stored.**
- `ingestion_runs`: one row per synchronization (trigger, counts, short log).
- `ai_usage`: append-only cost records (tokens, estimated cost, model, outcome);
  the application role has only `SELECT` and `INSERT`.
- `fetch_hosts`: per-host robots.txt cache and last request time (politeness).
- `ingestion_settings`: one row: schedule on/off, monthly AI budget (default 0,
  meaning no AI calls), AI calls per run, fetches per run, minimum interval per
  host.

#### Automation (migration `20261222120000_automation.sql`)

- `news_sources` gains `kind` (`rss`, `sitemap`, `listing`, `gdelt`),
  `monitor` (checked at every synchronization, or used only for backfill),
  `search_query` (GDELT), `link_pattern` (optional URL filter), `scope`
  (`national`, `regional`, `official`, `search`) and `county_code`,
  `catalogue_key` (the catalogue entry it was created from) and
  `terms_checked_at` / `terms_checked_by` (who confirmed the publisher's terms
  of use; required before a source can be enabled).
- `backfill_jobs`: one historical search per source and period (status,
  cursor, steps done and allowed, items seen, candidates created, failures with
  backoff). Deleted with the source.
- `candidate_articles` gains `origin = 'backfill'`, `priority` (0 for new
  reports, 1 for backfill), `provisional_title` (title derived from the URL
  until the page is read), `incident_group` (the lead candidate of an
  automatic group; `ON DELETE SET NULL`), `grouping_locked` (an editor took the
  article out of a group), `suggested_case_id` and `backfill_job_id`.
- `ingestion_settings` gains `discovery_filter` (`strict` or `broad`) and
  `max_backfill_steps_per_run`.

#### Messages from visitors (migration `20270101180000_contact_messages.sql`)

- `contact_messages`: what somebody wrote on `/contact`, the e-mail address if
  they left one, and when the message was marked as solved. Read only in
  `/admin/mesaje`; the website can add, solve and delete a message but not change
  its text. Deleted after 12 months by the synchronization. The code works
  without the table too (the form then says that it cannot send), so a new
  version of the site may be deployed before the migration is applied.
- To apply the migration without the Supabase CLI, paste the whole file into the
  SQL editor, followed by this line, so that a later `supabase db push` does not
  try it again:
  ```sql
  insert into supabase_migrations.schema_migrations (version, name) values ('20270101180000', 'contact_messages');
  ```

### Roles and least privilege

- `femicid_app` (NOLOGIN) owns no tables. It has the minimum grants on
  schema `femicid` and is the only role with row-level-security policies. `anon`
  and `authenticated` (Supabase's API roles) get nothing, and the
  schema is not exposed through the Supabase Data API (PostgREST).
- The website connects as a LOGIN role that is a member of `femicid_app`
  (`femicid_web` locally). It cannot read `auth.users`, change audit entries or
  alter the schema.
- The Supabase secret key is not used by the website at all. It is used only by the
  administrator CLI and the e2e setup.

### Editorial workflow

```
draft ──submit──▶ in_review ──publish──▶ published ──unpublish──▶ unpublished
  ▲                  │                                              │
  └──return_to_draft─┘◀──────────────return_to_draft────────────────┤
                                         published ◀──republish─────┘
```

- Publishing requires the classification "meets criteria", at least one
  source, a primary source and one victim row per declared victim.
- Unpublishing requires a reason, which is recorded in the audit log.
- With `FEMICID_REQUIRE_INDEPENDENT_APPROVAL=true`, the person who sent a case
  to review cannot publish it.
- Duplicates are merged into the kept case (sources move; the duplicate stays
  as `merged`). Only drafts that were never published can be deleted.
- Every change writes an audit entry in the same transaction: field-level
  diffs, actor and time. Internal notes are logged as "changed", without
  their content.
- Concurrent edits are detected with a version number: the second save fails
  with a "reload" message instead of overwriting.
- Publishing, unpublishing, merging and settings changes invalidate the
  public cache tag (`published-cases`), so the map, archive and statistics
  update immediately.

### Authentication

- Sign-in is by e-mail and password, followed by a TOTP authenticator code (AAL2 required
  for every admin page and action). New accounts set up the authenticator on
  first sign-in.
- `FEMICID_ADMIN_MFA=off` turns the authenticator requirement off (password
  only; the owner's decision for the production deployment, 20 December 2026).
  Accounts that already set up an authenticator are still asked for its code;
  `/admin` shows a notice while it is off and `check:production` warns.
- Accounts are created only by invitation (`enable_signup = false`). Passwords
  must be at least 12 characters, with lower case, upper case and digits.
- Session cookies (`femicid-admin…`) are httpOnly, `SameSite=Lax`, `Secure` in
  production and scoped to path `/admin`. Public pages never set or receive
  cookies.
- Authorization is checked on the server in every page and Server Action
  (`requireAdmin()`); the proxy only refreshes the session. `admin` pages
  (Settings, Administrators) need the `admin` role.
- Sign-in and password reset are rate-limited per IP and per e-mail address.
  Error messages are generic, and password-reset responses do not reveal
  whether an account exists.
- Admin responses carry `Cache-Control: private, no-store` and
  `X-Robots-Tag: noindex, nofollow`.

## Local development

Requirements: Docker. The Supabase CLI is a dev dependency.

```bash
cp .env.local.example .env.local   # then add the keys printed by `npx supabase status`
npm run db:start          # Postgres, Auth, Kong, Mailpit; applies migrations + seed.sql
npm run db:import-demo    # optional: fictional dataset into the database
npm run admin -- create-local --email admin@femicid.test --name "Administrator local" --role admin --password 'LocalAdmin2026x'
npm run dev               # http://localhost:3000/admin
```

- If the default image registry is blocked on your network, use
  `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npm run db:start`.
- E-mails (invitations, password reset) go to Mailpit at
  http://127.0.0.1:54324.
- After editing `supabase/config.jsonc`, restart the stack with
  `npm run db:stop && npm run db:start`.
- `npm run db:reset` re-applies migrations and the seed. It deletes local data.

### Tests

```bash
npm run test:db           # integration tests: a throwaway database per run
npm run test:e2e:admin    # resets local demo data and e2e accounts, builds, runs Playwright
```

Both need the local stack. `test:db` creates and drops its own database, so
your local data is untouched. `test:e2e:admin` re-imports the fictional
dataset into the local database. It deletes cases you created locally, and
refuses to run against a non-local Supabase.

## Production setup

Done on 20 December 2026 (Supabase Free, Ireland); kept here for a new project.
Hosted Supabase's free plan is sufficient. Do not buy add-ons.

1. **Create the project** and apply the migrations: `supabase link`, then
   `supabase db push --remote` (Supabase CLI 3 targets the local stack unless `--remote` is given). Do **not** run `supabase/seed.sql` on a hosted database.
2. **Create the website's login role** with a generated password, in the SQL
   editor:
   ```sql
   create role femicid_web login password '<generated>' in role femicid_app;
   ```
   Generate the password on your own computer with `openssl rand -hex 24`
   (letters and digits only, so it needs no escaping in a connection string).
   Use the connection-pooler (transaction mode) URL with this role as
   `DATABASE_URL`. The user name follows the pooler's `femicid_web.<project-ref>`
   format.
   The website and the scripts connect to Supabase only over an encrypted
   connection whose certificate is signed by Supabase (`src/lib/db/ssl.ts` holds
   its two public root certificates, valid until 2031 and 2035; replace them
   when Supabase publishes new ones). No `sslmode` is needed in the address; for
   a database elsewhere, add `?sslmode=verify-full`.
   In this mode a query may use another database session than the one before:
   no session-level locks, settings or temporary tables outside a transaction.
3. **Configure Auth** in the dashboard, matching `supabase/config.jsonc`:
   - disable sign-ups;
   - set the site URL to the public URL and add `<site>/admin/auth/confirm` as a redirect URL;
   - minimum password length 12, with lower case, upper case and digits;
   - enable TOTP MFA;
   - "Secure password change" on;
   - paste the Romanian templates from `supabase/templates/` for Invite and Reset password
     (on the free plan Supabase only allows editing templates once custom SMTP is configured);
   - configure custom SMTP, because the built-in mailer is for testing only. Until then, create
     accounts without e-mail: dashboard → Authentication → Users → Add user → Create new user
     (with "Auto Confirm User"), then `grant` (below).
4. **Mark the dataset**: a new database's `dataset_settings.kind` is
   `production`. The coverage start date must be set before the first build
   (the build fails until it is); the admin area does not exist yet then, so
   set it once in the SQL editor, e.g.
   `update femicid.dataset_settings set coverage_start = '2025-01-01';`
   Only incidents on or after this date are published (see /metodologie), so the
   historical search should start at the same date. Later changes go through
   `/admin/setari`, which records them in the audit log.
5. **Invite the first administrator**:
   `npm run admin -- invite --email … --name … --role admin`, run from a trusted
   machine with `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` and
   `NEXT_PUBLIC_SITE_URL`.
6. **Website environment**: `FEMICID_DATA_SOURCE=database`, `DATABASE_URL`,
   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`. Never set
   `SUPABASE_SECRET_KEY` there. The database must be reachable at build time.
   Optional (Phase 4): `FEMICID_SYNC_SECRET` plus an external scheduler that
   calls `POST /api/sync`; `FEMICID_AI_PROVIDER` / `ANTHROPIC_API_KEY` only if
   the owner approves a language model and a budget (see `.env.example`).
   Never set `FEMICID_TEST_FETCH_HOSTS` there.
7. Backups: the free plan has none; set up the encrypted nightly backup and
   test a restore ([`DEPLOYMENT.md`](DEPLOYMENT.md), "Backups" and "Restoring a
   backup"). Review log retention and the privacy policy (pre-release blockers
   in TASKS.md). The full plan, with who does what, is in `DEPLOYMENT.md`.

### Administrator accounts

All account commands run from a trusted machine (they need the secret key)
and write an audit entry:

```bash
npm run admin -- invite --email ana@example.org --name "Ana" --role editor
npm run admin -- role --email ana@example.org --role admin
npm run admin -- deactivate --email ana@example.org   # also possible in /admin/administratori
npm run admin -- reset-mfa --email ana@example.org    # lost authenticator, after verifying identity
```

To test the admin area on a hosted database with fictional data, use
`FEMICID_DATA_SOURCE=database-demo` and `npm run db:import-demo`. The import
refuses to replace a production dataset that already contains cases.
