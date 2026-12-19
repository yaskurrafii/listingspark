-- Each user's most recent listing, so a page refresh during or after a generate does not lose it.
-- One row per user, overwritten on every successful generate. Written only by the server (service role).
create table if not exists public.last_results (
  user_id uuid primary key references auth.users (id) on delete cascade,
  product text not null default '',
  listing jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.last_results enable row level security;

-- Users may read their own row. No insert/update/delete policies: writes go through the service role.
drop policy if exists "last_results: read own" on public.last_results;
create policy "last_results: read own" on public.last_results
  for select to authenticated using ((select auth.uid()) = user_id);
