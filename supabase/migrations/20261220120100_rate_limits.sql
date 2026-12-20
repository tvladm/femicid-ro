-- Fixed-window rate limiting for sign-in and other sensitive actions,
-- shared by every server instance. Keys are SHA-256 hashes (never raw IP
-- addresses or e-mail addresses), e.g. "login:ip:<hash>".

create table femicid.rate_limits (
  key text primary key check (length(key) between 1 and 200),
  window_started_at timestamptz not null,
  hits integer not null check (hits >= 0)
);

alter table femicid.rate_limits enable row level security;
create policy femicid_app_rate_limits on femicid.rate_limits for all to femicid_app using (true) with check (true);
grant select, insert, update, delete on femicid.rate_limits to femicid_app;

-- Records one attempt for p_key and returns true while the attempt is within
-- p_limit for the current window of p_window_seconds.
create function femicid.consume_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
as $$
declare
  v_hits integer;
  v_window interval := make_interval(secs => p_window_seconds);
begin
  insert into femicid.rate_limits as r (key, window_started_at, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_started_at < now() - v_window then 1 else r.hits + 1 end,
    window_started_at = case when r.window_started_at < now() - v_window then now() else r.window_started_at end
  returning hits into v_hits;

  -- Occasional cleanup of stale windows (no personal data is kept anyway).
  if random() < 0.02 then
    delete from femicid.rate_limits where window_started_at < now() - interval '1 day';
  end if;

  return v_hits <= p_limit;
end
$$;

revoke all on function femicid.consume_rate_limit(text, integer, integer) from public;
grant execute on function femicid.consume_rate_limit(text, integer, integer) to femicid_app;
