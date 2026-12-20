-- Phase 4: article discovery, analysis and the human review queue.
--
-- Nothing here is public: candidates are unverified material for editors.
-- Only metadata, short evidence quotes and extracted facts are stored; the
-- full text of articles is never kept.

-- Audit entries for the new administrative objects.
alter table femicid.audit_logs drop constraint audit_logs_entity_type_check;
alter table femicid.audit_logs add constraint audit_logs_entity_type_check
  check (entity_type in ('case', 'article', 'administrator', 'settings', 'source', 'candidate', 'ingestion'));

-- ---------------------------------------------------------------------------
-- Monitored feeds
-- ---------------------------------------------------------------------------
create table femicid.news_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  -- RSS 2.0 or Atom feed (detected when parsing).
  feed_url text not null unique check (feed_url ~ '^https?://[^/\s]+' and length(feed_url) <= 2048),
  homepage_url text check (homepage_url is null or (homepage_url ~ '^https?://[^/\s]+' and length(homepage_url) <= 2048)),
  enabled boolean not null default true,
  poll_interval_hours integer not null default 6 check (poll_interval_hours between 1 and 168),
  max_items_per_run integer not null default 50 check (max_items_per_run between 1 and 500),
  notes text check (notes is null or length(notes) <= 2000),
  -- Synchronization state.
  next_check_at timestamptz,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 1000),
  last_error_at timestamptz,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  etag text check (etag is null or length(etag) <= 500),
  last_modified text check (last_modified is null or length(last_modified) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);

create trigger news_sources_updated_at before update on femicid.news_sources
  for each row execute function femicid.set_updated_at();

-- Feed entries already looked at (so unchanged feeds are not re-evaluated).
-- Only the normalized link is kept; pruned after 90 days.
create table femicid.feed_items_seen (
  source_id uuid not null references femicid.news_sources (id) on delete cascade,
  url text not null check (length(url) <= 2048),
  first_seen_at timestamptz not null default now(),
  primary key (source_id, url)
);
create index feed_items_seen_age_idx on femicid.feed_items_seen (first_seen_at);

-- ---------------------------------------------------------------------------
-- Candidate articles (review queue)
-- ---------------------------------------------------------------------------
create table femicid.candidate_articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references femicid.news_sources (id) on delete set null,
  origin text not null check (origin in ('feed', 'manual', 'batch')),
  url text not null unique check (url ~ '^https?://[^/\s]+' and length(url) <= 2048),
  title text not null check (length(title) between 1 and 500),
  publication_name text check (publication_name is null or length(publication_name) <= 200),
  published_on date,
  -- Publisher's own short summary (feed description or meta description).
  summary text check (summary is null or length(summary) <= 600),
  status text not null default 'queued' check (status in (
    'queued',              -- waiting to be fetched and analysed
    'pending_review',      -- analysed, waiting for an editor
    'likely_irrelevant',   -- analysed, probably not a femicide report (still reviewable)
    'needs_verification',  -- an editor asked for more verification
    'saved',               -- saved for later review
    'approved',            -- a draft case was created from it
    'associated',          -- attached as a source to an existing case
    'rejected',            -- rejected by an editor (evidence purged)
    'failed'               -- processing failed repeatedly
  )),
  -- Processing state (queue with retries and exponential backoff).
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz,
  locked_until timestamptz,
  last_error text check (last_error is null or length(last_error) <= 1000),
  fetch_status text check (fetch_status in ('fetched', 'robots_disallowed', 'unavailable', 'not_html', 'metadata_only')),
  content_hash text check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
  -- Validated extraction (see src/lib/ingestion/extraction.ts) and provenance.
  extraction jsonb,
  extraction_method text check (extraction_method in ('heuristic', 'anthropic')),
  methodology_version text check (methodology_version is null or length(methodology_version) <= 40),
  ai_model text check (ai_model is null or length(ai_model) <= 100),
  analysis_notes text check (analysis_notes is null or length(analysis_notes) <= 1000),
  analyzed_at timestamptz,
  -- Possible duplicate cases/candidates, recomputed on analysis.
  duplicate_matches jsonb not null default '[]'::jsonb,
  -- Review.
  review_note text check (review_note is null or length(review_note) <= 2000),
  rejection_reason text check (rejection_reason is null or length(rejection_reason) <= 500),
  reviewed_by uuid,
  reviewed_at timestamptz,
  case_id uuid references femicid.cases (id) on delete set null,
  run_id uuid,
  discovered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  check (status <> 'rejected' or rejection_reason is not null),
  check (status not in ('approved', 'associated') or case_id is not null)
);

create trigger candidate_articles_updated_at before update on femicid.candidate_articles
  for each row execute function femicid.set_updated_at();
create index candidate_articles_status_idx on femicid.candidate_articles (status, discovered_at desc);
create index candidate_articles_queue_idx on femicid.candidate_articles (next_attempt_at) where status = 'queued';
create index candidate_articles_case_idx on femicid.candidate_articles (case_id) where case_id is not null;

-- When a case is deleted (only never-published drafts can be), the articles
-- approved into it or associated with it return to the review queue.
create function femicid.release_candidates_of_deleted_case() returns trigger
language plpgsql
set search_path = femicid, pg_temp
as $$
begin
  update femicid.candidate_articles
     set status = 'pending_review', case_id = null, reviewed_by = null, reviewed_at = null
   where case_id = old.id;
  return old;
end
$$;
create trigger cases_release_candidates before delete on femicid.cases
  for each row execute function femicid.release_candidates_of_deleted_case();

-- ---------------------------------------------------------------------------
-- Synchronization runs, AI usage, per-host politeness
-- ---------------------------------------------------------------------------
create table femicid.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('schedule', 'manual', 'import')),
  triggered_by uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'partial', 'failed', 'skipped')),
  sources_checked integer not null default 0,
  items_seen integer not null default 0,
  candidates_created integer not null default 0,
  candidates_analyzed integer not null default 0,
  ai_calls integer not null default 0,
  failures integer not null default 0,
  estimated_cost_usd numeric(12, 6) not null default 0,
  -- Short log lines: [{"at": ..., "level": "info|warn|error", "message": ...}], at most 200.
  log jsonb not null default '[]'::jsonb
);
create index ingestion_runs_started_idx on femicid.ingestion_runs (started_at desc);

create table femicid.ai_usage (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  provider text not null check (length(provider) <= 40),
  model text not null check (length(model) <= 100),
  candidate_id uuid references femicid.candidate_articles (id) on delete set null,
  run_id uuid references femicid.ingestion_runs (id) on delete set null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  estimated_cost_usd numeric(12, 6) not null default 0 check (estimated_cost_usd >= 0),
  outcome text not null check (outcome in ('ok', 'invalid_output', 'refused', 'error'))
);
create index ai_usage_occurred_idx on femicid.ai_usage (occurred_at desc);

create table femicid.fetch_hosts (
  host text primary key check (length(host) <= 253),
  robots_txt text check (robots_txt is null or length(robots_txt) <= 500000),
  robots_status text check (robots_status in ('ok', 'missing', 'unreachable')),
  robots_fetched_at timestamptz,
  last_request_at timestamptz
);

-- Singleton with processing limits. AI analysis stays off until an
-- administrator sets a monthly budget above zero.
create table femicid.ingestion_settings (
  id boolean primary key default true check (id),
  schedule_enabled boolean not null default false,
  ai_monthly_budget_usd numeric(10, 2) not null default 0 check (ai_monthly_budget_usd between 0 and 10000),
  ai_max_calls_per_run integer not null default 20 check (ai_max_calls_per_run between 0 and 500),
  max_fetches_per_run integer not null default 30 check (max_fetches_per_run between 1 and 500),
  min_host_interval_seconds integer not null default 10 check (min_host_interval_seconds between 1 and 3600),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into femicid.ingestion_settings (id) values (true);

create trigger ingestion_settings_updated_at before update on femicid.ingestion_settings
  for each row execute function femicid.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security and least-privilege grants
-- ---------------------------------------------------------------------------
alter table femicid.news_sources enable row level security;
alter table femicid.feed_items_seen enable row level security;
alter table femicid.candidate_articles enable row level security;
alter table femicid.ingestion_runs enable row level security;
alter table femicid.ai_usage enable row level security;
alter table femicid.fetch_hosts enable row level security;
alter table femicid.ingestion_settings enable row level security;

create policy femicid_app_news_sources on femicid.news_sources for all to femicid_app using (true) with check (true);
create policy femicid_app_feed_items_seen on femicid.feed_items_seen for all to femicid_app using (true) with check (true);
create policy femicid_app_candidate_articles on femicid.candidate_articles for all to femicid_app using (true) with check (true);
create policy femicid_app_ingestion_runs on femicid.ingestion_runs for all to femicid_app using (true) with check (true);
create policy femicid_app_ai_usage_select on femicid.ai_usage for select to femicid_app using (true);
create policy femicid_app_ai_usage_insert on femicid.ai_usage for insert to femicid_app with check (true);
create policy femicid_app_fetch_hosts on femicid.fetch_hosts for all to femicid_app using (true) with check (true);
create policy femicid_app_ingestion_settings on femicid.ingestion_settings for all to femicid_app using (true) with check (true);

grant select, insert, update, delete on femicid.news_sources to femicid_app;
grant select, insert, delete on femicid.feed_items_seen to femicid_app;
grant select, insert, update, delete on femicid.candidate_articles to femicid_app;
grant select, insert, update on femicid.ingestion_runs to femicid_app;
-- Cost records are append-only for the application (budget enforcement relies on them).
grant select, insert on femicid.ai_usage to femicid_app;
grant select, insert, update on femicid.fetch_hosts to femicid_app;
grant select, update on femicid.ingestion_settings to femicid_app;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema femicid from %I', r);
    end if;
  end loop;
end
$$;
