-- ListingSpark v1: profiles (plan), daily usage, and the atomic quota functions.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  ls_customer_id text,
  ls_subscription_id text unique,
  subscription_status text,
  plan_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  used integer not null default 0 check (used >= 0),
  primary key (user_id, day)
);

alter table public.profiles enable row level security;
alter table public.daily_usage enable row level security;

-- Users may read their own rows. No insert/update/delete policies: all writes
-- go through the service role (webhook) or the security-definer functions below.
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "daily_usage: read own" on public.daily_usage;
create policy "daily_usage: read own" on public.daily_usage
  for select to authenticated using ((select auth.uid()) = user_id);

-- Create a profile for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomically check-and-increment today's (UTC) usage.
-- Free: allowed only while used < p_limit. Pro: always allowed (still counted).
-- Race-safe: the conditional INSERT ... ON CONFLICT DO UPDATE ... WHERE takes a
-- row lock, so concurrent calls can never push a free user past p_limit.
create or replace function public.consume_generation(
  p_user_id uuid,
  p_limit integer default 3,
  p_now timestamptz default now()
)
returns table (allowed boolean, used_today integer, day_limit integer, user_plan text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (p_now at time zone 'utc')::date;
  v_plan text;
  v_used integer;
begin
  insert into public.profiles (id) values (p_user_id) on conflict (id) do nothing;
  select p.plan into v_plan from public.profiles p where p.id = p_user_id;

  if v_plan = 'pro' then
    insert into public.daily_usage as u (user_id, day, used) values (p_user_id, v_day, 1)
    on conflict (user_id, day) do update set used = u.used + 1
    returning u.used into v_used;
    return query select true, v_used, null::integer, 'pro'::text;
    return;
  end if;

  insert into public.daily_usage as u (user_id, day, used) values (p_user_id, v_day, 1)
  on conflict (user_id, day) do update set used = u.used + 1
    where u.used < p_limit
  returning u.used into v_used;

  if v_used is null then
    select u.used into v_used from public.daily_usage u where u.user_id = p_user_id and u.day = v_day;
    return query select false, v_used, p_limit, 'free'::text;
  else
    return query select true, v_used, p_limit, 'free'::text;
  end if;
end;
$$;

-- Give back one generation (used when the AI call fails after consuming).
create or replace function public.refund_generation(
  p_user_id uuid,
  p_now timestamptz default now()
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.daily_usage u set used = greatest(u.used - 1, 0)
  where u.user_id = p_user_id and u.day = (p_now at time zone 'utc')::date;
$$;

-- Read-only: today's usage and plan, for the UI.
create or replace function public.usage_status(
  p_user_id uuid,
  p_limit integer default 3,
  p_now timestamptz default now()
)
returns table (allowed boolean, used_today integer, day_limit integer, user_plan text)
language sql
stable
security definer
set search_path = ''
as $$
  with pl as (
    select coalesce((select p.plan from public.profiles p where p.id = p_user_id), 'free') as plan
  ), us as (
    select coalesce((select u.used from public.daily_usage u
      where u.user_id = p_user_id and u.day = (p_now at time zone 'utc')::date), 0) as used
  )
  select
    (pl.plan = 'pro' or us.used < p_limit),
    us.used,
    case when pl.plan = 'pro' then null else p_limit end,
    pl.plan
  from pl, us;
$$;

-- These take a user id, so only the server (service role) may call them.
revoke all on function public.consume_generation(uuid, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.refund_generation(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.usage_status(uuid, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.consume_generation(uuid, integer, timestamptz) to service_role;
grant execute on function public.refund_generation(uuid, timestamptz) to service_role;
grant execute on function public.usage_status(uuid, integer, timestamptz) to service_role;
