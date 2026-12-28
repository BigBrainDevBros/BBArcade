-- BBArcade <-> BladeShadow (RenYing) account link table.
-- Tracks which Cloudflare D1 BladeShadow account is linked to each Supabase auth.users account.
-- Idempotent; undo with supabase/bladeshadow-link-undo.sql.

create table if not exists public.bs_links (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  bs_uid     text unique not null,
  bs_name    text not null default '',
  summary    jsonb not null default '{}'::jsonb,
  linked_at  timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bs_links_uid_len check (char_length(bs_uid) between 1 and 128),
  constraint bs_links_name_len check (char_length(bs_name) <= 32),
  constraint bs_links_summary_size check (pg_column_size(summary) <= 8192)
);

alter table public.bs_links enable row level security;
revoke all on public.bs_links from anon, authenticated;
grant select, insert, update on public.bs_links to authenticated;

drop policy if exists "bs_links read own" on public.bs_links;
create policy "bs_links read own" on public.bs_links for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "bs_links insert own" on public.bs_links;
create policy "bs_links insert own" on public.bs_links for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "bs_links update own" on public.bs_links;
create policy "bs_links update own" on public.bs_links for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
