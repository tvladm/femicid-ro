-- femicid.ro — initial database schema (Phase 3).
--
-- Design notes (see ARCHITECTURE.md, "Database"):
-- * Everything lives in the "femicid" schema, which is NOT exposed through the
--   Supabase Data API (PostgREST exposes "public" only). Row Level Security is
--   enabled on every table as a second line of defence, and the Data API roles
--   (anon, authenticated) receive no privileges at all.
-- * The web application connects as a member of the least-privilege role
--   "femicid_app" (no DDL, append-only audit log, no access to auth.*).
--   Create its login role per environment; see docs/DATABASE.md.
-- * Unknown information is NULL, never an empty string, 0 or false.
-- * Public pages read only the femicid.public_* views, which contain
--   published cases and none of the private moderation fields.

create schema if not exists femicid;
revoke all on schema femicid from public;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'femicid_app') then
    create role femicid_app nologin;
  end if;
end
$$;

grant usage on schema femicid to femicid_app;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create function femicid.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Counties: mirror of src/lib/geography/counties.ts (a unit test keeps them
-- identical). 41 counties + the Municipality of Bucharest (ISO 3166-2:RO).
-- ---------------------------------------------------------------------------

create table femicid.counties (
  code text primary key check (code ~ '^[A-Z]{1,2}$'),
  name text not null unique,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$')
);

insert into femicid.counties (code, name, slug) values
  ('AB', 'Alba', 'alba'),
  ('AR', 'Arad', 'arad'),
  ('AG', 'Argeș', 'arges'),
  ('BC', 'Bacău', 'bacau'),
  ('BH', 'Bihor', 'bihor'),
  ('BN', 'Bistrița-Năsăud', 'bistrita-nasaud'),
  ('BT', 'Botoșani', 'botosani'),
  ('BV', 'Brașov', 'brasov'),
  ('BR', 'Brăila', 'braila'),
  ('B', 'București', 'bucuresti'),
  ('BZ', 'Buzău', 'buzau'),
  ('CS', 'Caraș-Severin', 'caras-severin'),
  ('CL', 'Călărași', 'calarasi'),
  ('CJ', 'Cluj', 'cluj'),
  ('CT', 'Constanța', 'constanta'),
  ('CV', 'Covasna', 'covasna'),
  ('DB', 'Dâmbovița', 'dambovita'),
  ('DJ', 'Dolj', 'dolj'),
  ('GL', 'Galați', 'galati'),
  ('GR', 'Giurgiu', 'giurgiu'),
  ('GJ', 'Gorj', 'gorj'),
  ('HR', 'Harghita', 'harghita'),
  ('HD', 'Hunedoara', 'hunedoara'),
  ('IL', 'Ialomița', 'ialomita'),
  ('IS', 'Iași', 'iasi'),
  ('IF', 'Ilfov', 'ilfov'),
  ('MM', 'Maramureș', 'maramures'),
  ('MH', 'Mehedinți', 'mehedinti'),
  ('MS', 'Mureș', 'mures'),
  ('NT', 'Neamț', 'neamt'),
  ('OT', 'Olt', 'olt'),
  ('PH', 'Prahova', 'prahova'),
  ('SM', 'Satu Mare', 'satu-mare'),
  ('SJ', 'Sălaj', 'salaj'),
  ('SB', 'Sibiu', 'sibiu'),
  ('SV', 'Suceava', 'suceava'),
  ('TR', 'Teleorman', 'teleorman'),
  ('TM', 'Timiș', 'timis'),
  ('TL', 'Tulcea', 'tulcea'),
  ('VS', 'Vaslui', 'vaslui'),
  ('VL', 'Vâlcea', 'valcea'),
  ('VN', 'Vrancea', 'vrancea');

-- ---------------------------------------------------------------------------
-- Administrators: authorization record for a Supabase Auth user.
-- Authentication is Supabase Auth; authorization is this table.
-- ---------------------------------------------------------------------------

create table femicid.administrators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (length(email) between 3 and 320),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  role text not null check (role in ('editor', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger administrators_updated_at before update on femicid.administrators
  for each row execute function femicid.set_updated_at();

-- ---------------------------------------------------------------------------
-- Source articles. One row per original news article (unique URL).
-- Full article text is never stored.
-- ---------------------------------------------------------------------------

create table femicid.articles (
  id uuid primary key default gen_random_uuid(),
  -- Absolute http(s) URLs only (fictional demo articles use a local path),
  -- so a stored link can never become a javascript: or data: URL.
  url text not null unique check (
    length(url) between 1 and 2048
    and (url ~ '^https?://[^/\s]+' or url ~ '^/demonstrativ/articol/[a-z0-9-]+$')
  ),
  title text not null check (length(btrim(title)) between 1 and 500),
  publication_name text not null check (length(btrim(publication_name)) between 1 and 200),
  published_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references femicid.administrators (user_id) on delete set null,
  updated_by uuid references femicid.administrators (user_id) on delete set null
);

create trigger articles_updated_at before update on femicid.articles
  for each row execute function femicid.set_updated_at();

-- ---------------------------------------------------------------------------
-- Cases: one row per incident, regardless of how many articles report it.
-- ---------------------------------------------------------------------------

create table femicid.cases (
  id uuid primary key default gen_random_uuid(),

  -- Editorial workflow: draft -> in_review -> published -> unpublished.
  -- "merged" cases were duplicates of merged_into_id.
  workflow_status text not null default 'draft'
    check (workflow_status in ('draft', 'in_review', 'published', 'unpublished', 'merged')),
  -- Methodology status (see /despre). Only meets_criteria may be published.
  classification_status text not null default 'needs_verification'
    check (classification_status in ('meets_criteria', 'needs_verification', 'insufficient_information', 'excluded')),
  merged_into_id uuid references femicid.cases (id) on delete restrict,

  incident_date text,
  incident_date_precision text check (incident_date_precision in ('day', 'month', 'year')),
  county_code text references femicid.counties (code),
  locality text check (locality is null or length(btrim(locality)) between 1 and 120),
  area_type text check (area_type in ('urban', 'rural')),
  victim_count integer check (victim_count between 1 and 50),
  perpetrator_relationship text check (perpetrator_relationship in
    ('husband', 'former_husband', 'partner', 'former_partner', 'family_member', 'acquaintance', 'stranger')),
  previous_violence_reported boolean,
  protection_order_issued boolean,
  previous_threats_documented boolean,
  display_title text check (display_title is null or length(btrim(display_title)) between 1 and 300),
  primary_article_id uuid,
  -- Who sent the case to review (for the optional independent-approval rule).
  review_requested_by uuid references femicid.administrators (user_id) on delete set null,

  -- Private moderation information: never selected by the public views.
  internal_notes text check (internal_notes is null or length(internal_notes) <= 5000),

  -- Optimistic concurrency: every update increments it.
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- First publication; kept when a case is later unpublished.
  published_at timestamptz,
  created_by uuid references femicid.administrators (user_id) on delete set null,
  updated_by uuid references femicid.administrators (user_id) on delete set null,

  constraint cases_incident_date_consistent check (
    (incident_date is null and incident_date_precision is null)
    or (incident_date_precision = 'day' and incident_date ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')
    or (incident_date_precision = 'month' and incident_date ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    or (incident_date_precision = 'year' and incident_date ~ '^[0-9]{4}$')
  ),
  constraint cases_published_requires_primary_article
    check (workflow_status <> 'published' or primary_article_id is not null),
  constraint cases_published_requires_criteria
    check (workflow_status <> 'published' or classification_status = 'meets_criteria'),
  constraint cases_merged_requires_target
    check ((workflow_status = 'merged') = (merged_into_id is not null)),
  constraint cases_not_merged_into_self check (merged_into_id <> id)
);

create trigger cases_updated_at before update on femicid.cases
  for each row execute function femicid.set_updated_at();

create index cases_workflow_status_idx on femicid.cases (workflow_status, updated_at desc);
create index cases_county_idx on femicid.cases (county_code);
create index cases_merged_into_idx on femicid.cases (merged_into_id) where merged_into_id is not null;

create table femicid.victims (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references femicid.cases (id) on delete cascade,
  position smallint not null check (position between 1 and 50),
  -- Age in years when reported. Never leaves the server (public pages get age groups).
  age smallint check (age between 0 and 120),
  unique (case_id, position)
);

create table femicid.case_articles (
  case_id uuid not null references femicid.cases (id) on delete cascade,
  article_id uuid not null references femicid.articles (id) on delete restrict,
  added_at timestamptz not null default now(),
  added_by uuid references femicid.administrators (user_id) on delete set null,
  primary key (case_id, article_id)
);

create index case_articles_article_idx on femicid.case_articles (article_id);

-- The primary article must be one of the case's own articles. Deferred so a
-- transaction can link the article and set it as primary in either order.
alter table femicid.cases
  add constraint cases_primary_article_linked
  foreign key (id, primary_article_id) references femicid.case_articles (case_id, article_id)
  deferrable initially deferred;

-- ---------------------------------------------------------------------------
-- Dataset settings (singleton) and monitoring coverage gaps.
-- ---------------------------------------------------------------------------

create table femicid.dataset_settings (
  id boolean primary key default true check (id),
  -- "demo" databases hold fictional data and are always labelled as such.
  kind text not null check (kind in ('demo', 'production')),
  -- First day of systematic monitoring. Must be set before the public site
  -- can be built from the database.
  coverage_start date,
  -- Last change to anything shown publicly (bumped by the application).
  public_data_changed_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references femicid.administrators (user_id) on delete set null
);

create trigger dataset_settings_updated_at before update on femicid.dataset_settings
  for each row execute function femicid.set_updated_at();

insert into femicid.dataset_settings (kind) values ('production');

create table femicid.coverage_gaps (
  year smallint not null check (year between 2000 and 2100),
  county_code text not null references femicid.counties (code),
  primary key (year, county_code)
);

-- ---------------------------------------------------------------------------
-- Audit log: append-only record of administrative actions.
-- No foreign keys, so entries outlive the rows and accounts they describe.
-- ---------------------------------------------------------------------------

create table femicid.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  -- Snapshot of the actor's display name and e-mail at the time of the action.
  actor_label text not null check (length(actor_label) between 1 and 500),
  action text not null check (action ~ '^[a-z][a-z_.]*$'),
  entity_type text not null check (entity_type in ('case', 'article', 'administrator', 'settings')),
  entity_id text,
  case_id uuid,
  -- Field-level changes: {"field": {"from": ..., "to": ...}} and context.
  details jsonb not null default '{}'::jsonb
);

create index audit_logs_occurred_idx on femicid.audit_logs (occurred_at desc);
create index audit_logs_case_idx on femicid.audit_logs (case_id, occurred_at desc) where case_id is not null;
create index audit_logs_actor_idx on femicid.audit_logs (actor_id, occurred_at desc);

create function femicid.audit_logs_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'femicid.audit_logs is append-only';
end
$$;

create trigger audit_logs_no_update before update or delete on femicid.audit_logs
  for each row execute function femicid.audit_logs_append_only();
create trigger audit_logs_no_truncate before truncate on femicid.audit_logs
  for each statement execute function femicid.audit_logs_append_only();

-- ---------------------------------------------------------------------------
-- Public views: published cases only, without moderation fields.
-- ---------------------------------------------------------------------------

create view femicid.public_cases with (security_barrier = true) as
select
  c.id,
  c.incident_date,
  c.incident_date_precision,
  c.county_code,
  c.locality,
  c.area_type,
  c.victim_count,
  c.perpetrator_relationship,
  c.previous_violence_reported,
  c.protection_order_issued,
  c.previous_threats_documented,
  c.display_title,
  c.primary_article_id,
  c.published_at
from femicid.cases c
where c.workflow_status = 'published';

create view femicid.public_victims with (security_barrier = true) as
select v.case_id, v.position, v.age
from femicid.victims v
join femicid.cases c on c.id = v.case_id
where c.workflow_status = 'published';

create view femicid.public_case_articles with (security_barrier = true) as
select ca.case_id, a.id as article_id, a.url, a.title, a.publication_name, a.published_on
from femicid.case_articles ca
join femicid.articles a on a.id = ca.article_id
join femicid.cases c on c.id = ca.case_id
where c.workflow_status = 'published';

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security.
-- ---------------------------------------------------------------------------

alter table femicid.counties enable row level security;
alter table femicid.administrators enable row level security;
alter table femicid.articles enable row level security;
alter table femicid.cases enable row level security;
alter table femicid.victims enable row level security;
alter table femicid.case_articles enable row level security;
alter table femicid.dataset_settings enable row level security;
alter table femicid.coverage_gaps enable row level security;
alter table femicid.audit_logs enable row level security;

-- The application role sees all rows; authorization of individual
-- administrators happens server-side before any query runs. Other roles have
-- neither privileges nor policies, so they see nothing.
create policy femicid_app_counties on femicid.counties for select to femicid_app using (true);
create policy femicid_app_administrators on femicid.administrators for all to femicid_app using (true) with check (true);
create policy femicid_app_articles on femicid.articles for all to femicid_app using (true) with check (true);
create policy femicid_app_cases on femicid.cases for all to femicid_app using (true) with check (true);
create policy femicid_app_victims on femicid.victims for all to femicid_app using (true) with check (true);
create policy femicid_app_case_articles on femicid.case_articles for all to femicid_app using (true) with check (true);
create policy femicid_app_dataset_settings on femicid.dataset_settings for all to femicid_app using (true) with check (true);
create policy femicid_app_coverage_gaps on femicid.coverage_gaps for all to femicid_app using (true) with check (true);
create policy femicid_app_audit_select on femicid.audit_logs for select to femicid_app using (true);
create policy femicid_app_audit_insert on femicid.audit_logs for insert to femicid_app with check (true);

grant select on femicid.counties to femicid_app;
grant select, insert, update on femicid.administrators to femicid_app;
grant select, insert, update, delete on femicid.articles to femicid_app;
grant select, insert, update, delete on femicid.cases to femicid_app;
grant select, insert, update, delete on femicid.victims to femicid_app;
grant select, insert, update, delete on femicid.case_articles to femicid_app;
grant select, update on femicid.dataset_settings to femicid_app;
grant select, insert, delete on femicid.coverage_gaps to femicid_app;
grant select, insert on femicid.audit_logs to femicid_app;
grant select on femicid.public_cases, femicid.public_victims, femicid.public_case_articles to femicid_app;

-- Supabase's Data API roles get nothing in this schema (they exist only on Supabase).
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema femicid from %I', r);
      execute format('revoke all on schema femicid from %I', r);
    end if;
  end loop;
end
$$;
