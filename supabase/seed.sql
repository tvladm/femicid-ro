-- LOCAL DEVELOPMENT ONLY. Applied by `supabase db reset` / `supabase start`
-- on the local stack; never run this against a hosted database.
--
-- Creates the login role the web application uses locally. The password is a
-- well-known development value (the local stack is bound to 127.0.0.1).
-- Production: create your own login role with a generated password, see
-- docs/DATABASE.md.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'femicid_web') then
    create role femicid_web login password 'femicid_web_local_only' in role femicid_app;
  end if;
end
$$;
