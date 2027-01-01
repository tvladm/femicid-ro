-- Messages sent with the form on /contact. They are read in /admin/mesaje,
-- never shown on the site, never sent to the AI, and deleted after 12 months
-- by the synchronization (src/lib/contact/messages.ts).

create table femicid.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- Only when the sender wants an answer.
  email text check (char_length(email) between 3 and 254),
  message text not null check (char_length(message) between 1 and 5000),
  -- Set when an administrator is done with the message.
  solved_at timestamptz
);
create index contact_messages_list_idx on femicid.contact_messages (created_at desc, id);

alter table femicid.contact_messages enable row level security;
create policy femicid_app_contact_messages on femicid.contact_messages for all to femicid_app using (true) with check (true);
grant select, insert, delete on femicid.contact_messages to femicid_app;
-- What somebody wrote cannot be changed, only marked as solved.
grant update (solved_at) on femicid.contact_messages to femicid_app;

-- The journal records who solved or deleted a message, never what it said.
alter table femicid.audit_logs drop constraint audit_logs_entity_type_check;
alter table femicid.audit_logs add constraint audit_logs_entity_type_check
  check (entity_type in ('case', 'article', 'administrator', 'settings', 'source', 'candidate', 'ingestion', 'message'));

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on femicid.contact_messages from %I', r);
    end if;
  end loop;
end
$$;
