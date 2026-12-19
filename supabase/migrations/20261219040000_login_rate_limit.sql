-- Rate limit for magic-link sign-in emails (security audit v1, finding #4).
-- The app stores only keyed hashes (HMAC-SHA256) of the email and the client IP, never plain text.
-- Written only by the server (service role) through consume_login_attempt().

create table if not exists public.login_attempts (
  id bigserial primary key,
  kind text not null check (kind in ('email', 'ip')),
  key_hash text not null check (length(key_hash) between 16 and 128),
  attempted_at timestamptz not null default now()
);

create index if not exists login_attempts_lookup on public.login_attempts (kind, key_hash, attempted_at);
create index if not exists login_attempts_age on public.login_attempts (attempted_at);

-- RLS on with no policies: anon / authenticated can neither read nor write.
alter table public.login_attempts enable row level security;

-- Returns 'ok' (attempt recorded), 'email' (email limit hit) or 'ip' (IP limit hit).
-- A blocked attempt is not recorded, so waiting out the window always works.
-- p_ip_hash may be null when the client IP is unknown; then only the email limit applies.
create or replace function public.consume_login_attempt(
  p_email_hash text,
  p_ip_hash text default null,
  p_email_limit int default 3,
  p_email_window interval default interval '15 minutes',
  p_ip_limit int default 10,
  p_ip_window interval default interval '1 hour',
  p_now timestamptz default now()
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if p_email_hash is null or length(p_email_hash) < 16 then
    raise exception 'consume_login_attempt: email hash required';
  end if;

  -- Serialise concurrent attempts for the same email / IP so two requests cannot both
  -- pass the count check. Always lock email first, then IP, to avoid deadlocks.
  perform pg_advisory_xact_lock(hashtext('login:email:' || p_email_hash));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtext('login:ip:' || p_ip_hash));
  end if;

  select count(*) into v_count from public.login_attempts
   where kind = 'email' and key_hash = p_email_hash and attempted_at > p_now - p_email_window;
  if v_count >= p_email_limit then
    return 'email';
  end if;

  if p_ip_hash is not null then
    select count(*) into v_count from public.login_attempts
     where kind = 'ip' and key_hash = p_ip_hash and attempted_at > p_now - p_ip_window;
    if v_count >= p_ip_limit then
      return 'ip';
    end if;
  end if;

  insert into public.login_attempts (kind, key_hash, attempted_at) values ('email', p_email_hash, p_now);
  if p_ip_hash is not null then
    insert into public.login_attempts (kind, key_hash, attempted_at) values ('ip', p_ip_hash, p_now);
  end if;

  -- Housekeeping: nothing older than a day is needed for any window.
  delete from public.login_attempts where attempted_at < p_now - interval '1 day';

  return 'ok';
end;
$$;

revoke all on function public.consume_login_attempt(text, text, int, interval, int, interval, timestamptz)
  from public, anon, authenticated;
grant execute on function public.consume_login_attempt(text, text, int, interval, int, interval, timestamptz)
  to service_role;
