-- Pro is advertised as "unlimited", but a silent fair-use cap per UTC day protects
-- the shared Gemini free-tier quota (PM decision 2026-12-19). The cap is passed in by
-- the server (env PRO_DAILY_CAP, default 200) and is never shown to users.
-- Replaces consume_generation(uuid, integer, timestamptz) with a version that takes p_pro_limit.

drop function if exists public.consume_generation(uuid, integer, timestamptz);

create function public.consume_generation(
  p_user_id uuid,
  p_limit integer default 3,
  p_pro_limit integer default 200,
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
  v_cap integer;
  v_used integer;
begin
  insert into public.profiles (id) values (p_user_id) on conflict (id) do nothing;
  select p.plan into v_plan from public.profiles p where p.id = p_user_id;
  v_plan := coalesce(v_plan, 'free');
  v_cap := case when v_plan = 'pro' then p_pro_limit else p_limit end;

  -- Atomic check-and-increment: the row lock taken by ON CONFLICT serialises
  -- concurrent calls, so at most v_cap calls per user per day succeed.
  insert into public.daily_usage as u (user_id, day, used)
  select p_user_id, v_day, 1 where v_cap > 0
  on conflict (user_id, day) do update set used = u.used + 1
    where u.used < v_cap
  returning u.used into v_used;

  if v_used is null then
    select u.used into v_used from public.daily_usage u where u.user_id = p_user_id and u.day = v_day;
    return query select false, coalesce(v_used, 0),
      case when v_plan = 'pro' then null::integer else p_limit end, v_plan;
  else
    return query select true, v_used,
      case when v_plan = 'pro' then null::integer else p_limit end, v_plan;
  end if;
end;
$$;

revoke all on function public.consume_generation(uuid, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_generation(uuid, integer, integer, timestamptz) to service_role;
