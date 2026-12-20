-- Automated collection: more discovery methods (sitemaps, listing pages,
-- GDELT search), historical backfill jobs, and grouping of articles that
-- report the same incident. Still nothing is public: every candidate
-- incident needs an editor's decision.

-- ---------------------------------------------------------------------------
-- Sources: discovery method and catalogue metadata
-- ---------------------------------------------------------------------------
alter table femicid.news_sources
  -- rss: RSS/Atom feed; sitemap: XML sitemap or sitemap index;
  -- listing: HTML section/archive page ({page} placeholder for pagination);
  -- gdelt: GDELT DOC 2.0 search (feed_url holds the full query URL).
  add column kind text not null default 'rss' check (kind in ('rss', 'sitemap', 'listing', 'gdelt')),
  -- false: used only for historical backfill, never by regular synchronizations.
  add column monitor boolean not null default true,
  add column search_query text check (search_query is null or length(search_query) <= 500),
  -- Optional regular expression an article link must match (listing pages, sitemaps).
  add column link_pattern text check (link_pattern is null or length(link_pattern) <= 300),
  add column scope text check (scope is null or scope in ('national', 'regional', 'official', 'search')),
  add column county_code text references femicid.counties (code),
  -- Catalogue entry the source was created from (a site can give a feed and a sitemap).
  add column catalogue_key text check (catalogue_key is null or catalogue_key ~ '^[a-z0-9-]{1,80}$'),
  -- When an administrator confirmed that the publisher's terms allow this use.
  add column terms_checked_at timestamptz,
  add column terms_checked_by uuid;

create index news_sources_catalogue_idx on femicid.news_sources (catalogue_key) where catalogue_key is not null;

-- ---------------------------------------------------------------------------
-- Historical backfill jobs (processed in small steps by each synchronization)
-- ---------------------------------------------------------------------------
create table femicid.backfill_jobs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references femicid.news_sources (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  -- Progress state (pending sitemap URLs, next page, next time window…).
  cursor jsonb not null default '{}'::jsonb,
  steps integer not null default 0 check (steps >= 0),
  max_steps integer not null default 500 check (max_steps between 1 and 20000),
  items_seen integer not null default 0 check (items_seen >= 0),
  candidates_created integer not null default 0 check (candidates_created >= 0),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  last_error text check (last_error is null or length(last_error) <= 1000),
  last_step_at timestamptz,
  next_step_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  check (from_date <= to_date)
);
create trigger backfill_jobs_updated_at before update on femicid.backfill_jobs
  for each row execute function femicid.set_updated_at();
create index backfill_jobs_active_idx on femicid.backfill_jobs (next_step_at nulls first) where status in ('queued', 'running');

-- ---------------------------------------------------------------------------
-- Candidates: priority, provisional titles, incident groups
-- ---------------------------------------------------------------------------
alter table femicid.candidate_articles drop constraint candidate_articles_origin_check;
alter table femicid.candidate_articles add constraint candidate_articles_origin_check
  check (origin in ('feed', 'manual', 'batch', 'backfill'));

alter table femicid.candidate_articles
  -- 0: newly reported (processed first); 1: historical backfill.
  add column priority smallint not null default 0 check (priority in (0, 1)),
  -- The title was derived from the URL; the page's own headline replaces it.
  add column provisional_title boolean not null default false,
  -- Articles that report the same incident share the id of the group's
  -- first article. Only strong matches are grouped automatically; editors
  -- can separate an article (grouping_locked then prevents regrouping).
  add column incident_group uuid references femicid.candidate_articles (id) on delete set null,
  add column grouping_locked boolean not null default false,
  -- An existing case that very likely describes the same incident.
  add column suggested_case_id uuid references femicid.cases (id) on delete set null,
  add column backfill_job_id uuid references femicid.backfill_jobs (id) on delete set null;

drop index femicid.candidate_articles_queue_idx;
create index candidate_articles_queue_idx on femicid.candidate_articles (priority, discovered_at) where status = 'queued';
create index candidate_articles_group_idx on femicid.candidate_articles (incident_group) where incident_group is not null;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
alter table femicid.ingestion_settings
  -- strict: headlines must mention a killing and a woman; broad: any
  -- killing (more articles reach the analysis, which then decides).
  add column discovery_filter text not null default 'strict' check (discovery_filter in ('strict', 'broad')),
  add column max_backfill_steps_per_run integer not null default 10 check (max_backfill_steps_per_run between 0 and 200);

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------
alter table femicid.backfill_jobs enable row level security;
create policy femicid_app_backfill_jobs on femicid.backfill_jobs for all to femicid_app using (true) with check (true);
grant select, insert, update, delete on femicid.backfill_jobs to femicid_app;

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
