-- BBArcade Ecosystem schema (idempotent).
-- Adds unified player profiles, cross-game XP/levelling, achievements, weekly
-- challenges, community goal counter, friends, and recent activity feed.
-- Strictly cosmetic/prestige: never modifies or converts game currencies.
-- Undo with supabase/bb-ecosystem-undo.sql.

-- 1. Unified player profile (public read, own cosmetic edit; xp/level updated via RPC only).
create table if not exists public.bb_profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  emblem         text not null default 'brain',
  title          text not null default 'arcade_guest',
  frame          text not null default 'default',
  theme          text not null default 'arcade',
  bio            text not null default '',
  xp             integer not null default 0,
  level          integer not null default 1,
  last_game      text,
  last_played_at timestamptz,
  updated_at     timestamptz not null default now(),
  constraint bb_profiles_emblem_len check (char_length(emblem) between 1 and 32),
  constraint bb_profiles_title_len check (char_length(title) between 1 and 32),
  constraint bb_profiles_frame_len check (char_length(frame) between 1 and 32),
  constraint bb_profiles_theme_len check (char_length(theme) between 1 and 32),
  constraint bb_profiles_bio_len check (char_length(bio) <= 60),
  constraint bb_profiles_xp_range check (xp >= 0),
  constraint bb_profiles_level_range check (level between 1 and 50),
  constraint bb_profiles_last_game check (last_game is null or last_game in ('changming', 'zhapiville', 'faceoff', 'bladeshadow'))
);

-- 2. Daily XP cap tracker per user/day/game (150 XP/game/day, RPC-only).
create table if not exists public.bb_daily_xp (
  user_id    uuid not null references auth.users (id) on delete cascade,
  day        date not null,
  game       text not null,
  xp_earned  integer not null default 0,
  first_play boolean not null default false,
  primary key (user_id, day, game),
  constraint bb_daily_xp_game check (game in ('changming', 'zhapiville', 'faceoff', 'bladeshadow')),
  constraint bb_daily_xp_range check (xp_earned between 0 and 150)
);

-- 3. Unlocked achievement badges.
create table if not exists public.bb_achievements (
  user_id     uuid not null references auth.users (id) on delete cascade,
  badge_id    text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, badge_id),
  constraint bb_achievements_id_len check (char_length(badge_id) between 1 and 48)
);

-- 4. Weekly cross-game challenge progress per player.
create table if not exists public.bb_challenge_progress (
  user_id      uuid not null references auth.users (id) on delete cascade,
  week_key     text not null,
  challenge_id text not null,
  progress     integer not null default 0,
  claimed      boolean not null default false,
  updated_at   timestamptz not null default now(),
  primary key (user_id, week_key, challenge_id),
  constraint bb_cp_week_fmt check (week_key ~ '^[0-9]{4}-W[0-9]{2}$'),
  constraint bb_cp_id_len check (char_length(challenge_id) between 1 and 48),
  constraint bb_cp_prog_range check (progress >= 0)
);

-- 5. Shared weekly community goal counter.
create table if not exists public.bb_community_weekly (
  week_key    text primary key,
  total_count integer not null default 0,
  updated_at  timestamptz not null default now(),
  constraint bb_cw_week_fmt check (week_key ~ '^[0-9]{4}-W[0-9]{2}$'),
  constraint bb_cw_total_range check (total_count >= 0)
);

-- 6. Unified friends table (unordered unique pair).
create table if not exists public.bb_friends (
  id           bigserial primary key,
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'pending',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint bb_friends_no_self check (requester_id <> addressee_id),
  constraint bb_friends_status check (status in ('pending', 'accepted'))
);
create unique index if not exists bb_friends_pair_idx
  on public.bb_friends (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- 7. Compact recent activity feed (auto-pruned past 14 days by client/RPC).
create table if not exists public.bb_activity (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  game       text not null,
  kind       text not null,
  label      text not null,
  created_at timestamptz not null default now(),
  constraint bb_activity_game check (game in ('arcade', 'changming', 'zhapiville', 'faceoff', 'bladeshadow')),
  constraint bb_activity_label_len check (char_length(label) <= 80)
);
create index if not exists bb_activity_user_time_idx on public.bb_activity (user_id, created_at desc);

-- Align ChangMing leaderboard username length with the rest of BBArcade (24 chars).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'cm_board') then
    alter table public.cm_board drop constraint if exists cm_board_name_len;
    alter table public.cm_board add constraint cm_board_name_len check (char_length(name) <= 24);
  end if;
end $$;

-- Guard against direct client edits to xp/level outside security definer RPCs.
create or replace function public.bb_profiles_guard() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.xp := 0;
      new.level := 1;
    elsif tg_op = 'UPDATE' then
      new.xp := old.xp;
      new.level := old.level;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists bb_profiles_guard_trg on public.bb_profiles;
create trigger bb_profiles_guard_trg before insert or update on public.bb_profiles
  for each row execute function public.bb_profiles_guard();

-- Row Level Security
alter table public.bb_profiles enable row level security;
alter table public.bb_daily_xp enable row level security;
alter table public.bb_achievements enable row level security;
alter table public.bb_challenge_progress enable row level security;
alter table public.bb_community_weekly enable row level security;
alter table public.bb_friends enable row level security;
alter table public.bb_activity enable row level security;

revoke all on public.bb_profiles, public.bb_daily_xp, public.bb_achievements,
  public.bb_challenge_progress, public.bb_community_weekly, public.bb_friends,
  public.bb_activity from anon, authenticated;

grant select on public.bb_profiles, public.bb_achievements, public.bb_community_weekly to anon, authenticated;
grant insert, update on public.bb_profiles to authenticated;
grant select on public.bb_daily_xp, public.bb_challenge_progress to authenticated;
grant select, insert, update, delete on public.bb_friends to authenticated;
grant select on public.bb_activity to authenticated;

drop policy if exists "bb_profiles read all" on public.bb_profiles;
create policy "bb_profiles read all" on public.bb_profiles for select to anon, authenticated using (true);
drop policy if exists "bb_profiles insert own" on public.bb_profiles;
create policy "bb_profiles insert own" on public.bb_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "bb_profiles update own" on public.bb_profiles;
create policy "bb_profiles update own" on public.bb_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "bb_daily_xp read own" on public.bb_daily_xp;
create policy "bb_daily_xp read own" on public.bb_daily_xp for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "bb_achievements read all" on public.bb_achievements;
create policy "bb_achievements read all" on public.bb_achievements for select to anon, authenticated using (true);

drop policy if exists "bb_cp read own" on public.bb_challenge_progress;
create policy "bb_cp read own" on public.bb_challenge_progress for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "bb_cw read all" on public.bb_community_weekly;
create policy "bb_cw read all" on public.bb_community_weekly for select to anon, authenticated using (true);

drop policy if exists "bb_friends read own" on public.bb_friends;
create policy "bb_friends read own" on public.bb_friends for select to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id);
drop policy if exists "bb_friends insert own" on public.bb_friends;
create policy "bb_friends insert own" on public.bb_friends for insert to authenticated
  with check ((select auth.uid()) = requester_id);
drop policy if exists "bb_friends update own" on public.bb_friends;
create policy "bb_friends update own" on public.bb_friends for update to authenticated
  using ((select auth.uid()) = addressee_id or (select auth.uid()) = requester_id)
  with check ((select auth.uid()) = addressee_id or (select auth.uid()) = requester_id);
drop policy if exists "bb_friends delete own" on public.bb_friends;
create policy "bb_friends delete own" on public.bb_friends for delete to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id);

drop policy if exists "bb_activity read friends" on public.bb_activity;
create policy "bb_activity read friends" on public.bb_activity for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.bb_friends f
      where f.status = 'accepted'
        and ((f.requester_id = (select auth.uid()) and f.addressee_id = user_id)
          or (f.addressee_id = (select auth.uid()) and f.requester_id = user_id))
    )
  );

-- Helper: compute level (1..50) from total XP using sum_{k=1}^{lv-1} 100*k.
create or replace function public.bb_level_from_xp(p_xp integer) returns integer
  language plpgsql immutable set search_path = '' as $$
declare
  v_lv integer := 1;
  v_need integer := 100;
  v_rem integer := greatest(0, coalesce(p_xp, 0));
begin
  while v_lv < 50 and v_rem >= v_need loop
    v_rem := v_rem - v_need;
    v_lv := v_lv + 1;
    v_need := v_lv * 100;
  end loop;
  return v_lv;
end;
$$;

-- RPC: record activity, enforce daily cap (150 XP/game/day), update community total & feed.
create or replace function public.bb_record_activity(
  p_game text,
  p_kind text,
  p_amount integer default 1
) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'utc')::date;
  v_week text := to_char(now() at time zone 'utc', 'IYYY-"W"IW');
  v_amt integer := greatest(1, least(coalesce(p_amount, 1), 10));
  v_first boolean := false;
  v_cur_day integer := 0;
  v_add integer := 0;
  v_xp integer := 0;
  v_lv integer := 1;
  v_comm integer := 0;
begin
  if v_uid is null then raise exception 'auth_required'; end if;
  if p_game not in ('changming', 'zhapiville', 'faceoff', 'bladeshadow') then raise exception 'bad_game'; end if;

  insert into public.bb_profiles (user_id, last_game, last_played_at)
  values (v_uid, p_game, now())
  on conflict (user_id) do update
    set last_game = excluded.last_game,
        last_played_at = now(),
        updated_at = now();

  insert into public.bb_daily_xp (user_id, day, game, xp_earned, first_play)
  values (v_uid, v_day, p_game, 0, false)
  on conflict (user_id, day, game) do nothing;

  select xp_earned, first_play into v_cur_day, v_first
  from public.bb_daily_xp where user_id = v_uid and day = v_day and game = p_game for update;

  if not v_first then
    v_add := least(150 - v_cur_day, 25);
    v_first := true;
  else
    v_add := least(150 - v_cur_day, 15 * v_amt);
  end if;

  if v_add > 0 then
    update public.bb_daily_xp
    set xp_earned = xp_earned + v_add, first_play = v_first
    where user_id = v_uid and day = v_day and game = p_game;

    update public.bb_profiles
    set xp = xp + v_add,
        level = public.bb_level_from_xp(xp + v_add)
    where user_id = v_uid
    returning xp, level into v_xp, v_lv;
  else
    select xp, level into v_xp, v_lv from public.bb_profiles where user_id = v_uid;
  end if;

  insert into public.bb_community_weekly (week_key, total_count)
  values (v_week, v_amt)
  on conflict (week_key) do update
    set total_count = public.bb_community_weekly.total_count + v_amt,
        updated_at = now()
  returning total_count into v_comm;

  insert into public.bb_activity (user_id, game, kind, label)
  values (v_uid, p_game, left(coalesce(p_kind, 'play'), 24), left(p_game || ':' || coalesce(p_kind, 'play'), 80));

  delete from public.bb_activity where created_at < now() - interval '14 days';

  return jsonb_build_object(
    'xp', v_xp,
    'level', v_lv,
    'awarded', v_add,
    'week_key', v_week,
    'community', v_comm
  );
end;
$$;
revoke all on function public.bb_record_activity(text, text, integer) from public, anon;
grant execute on function public.bb_record_activity(text, text, integer) to authenticated;

-- RPC: read-only cross-game summary card for a player.
create or replace function public.bb_profile_card(p_uid uuid default null) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := coalesce(p_uid, auth.uid());
  v_prof jsonb;
  v_badges jsonb;
  v_games jsonb := '{}'::jsonb;
  v_cm jsonb;
  v_bs jsonb;
begin
  if v_uid is null then return null; end if;

  select to_jsonb(p) into v_prof from public.bb_profiles p where p.user_id = v_uid;
  if v_prof is null then
    v_prof := jsonb_build_object('user_id', v_uid, 'emblem', 'brain', 'title', 'arcade_guest', 'frame', 'default', 'theme', 'arcade', 'bio', '', 'xp', 0, 'level', 1);
  end if;

  select coalesce(jsonb_agg(a.badge_id order by a.unlocked_at desc), '[]'::jsonb)
    into v_badges from public.bb_achievements a where a.user_id = v_uid;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'cm_board') then
    select jsonb_build_object('best', best, 'wins', wins, 'runs', runs, 'daily_score', daily_score)
      into v_cm from public.cm_board where user_id = v_uid;
    if v_cm is not null then v_games := jsonb_set(v_games, '{changming}', v_cm); end if;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'bs_links') then
    select jsonb_build_object('name', bs_name, 'summary', summary)
      into v_bs from public.bs_links where user_id = v_uid;
    if v_bs is not null then v_games := jsonb_set(v_games, '{bladeshadow}', v_bs); end if;
  end if;

  return jsonb_build_object('profile', v_prof, 'badges', v_badges, 'games', v_games);
end;
$$;
revoke all on function public.bb_profile_card(uuid) from public;
grant execute on function public.bb_profile_card(uuid) to anon, authenticated;

-- RPC: unified leaderboard across arcade level and individual games.
create or replace function public.bb_leaderboard(
  p_scope text default 'arcade',
  p_friends_only boolean default false,
  p_limit integer default 25
) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_lim integer := greatest(1, least(coalesce(p_limit, 25), 50));
  v_rows jsonb := '[]'::jsonb;
begin
  if p_scope = 'changming' and exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'cm_board') then
    select coalesce(jsonb_agg(r), '[]'::jsonb) into v_rows from (
      select user_id, name, best as score, wins
      from public.cm_board
      where (not p_friends_only or user_id = v_uid or exists (
        select 1 from public.bb_friends f where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id = cm_board.user_id)
            or (f.addressee_id = v_uid and f.requester_id = cm_board.user_id))
      ))
      order by best desc limit v_lim
    ) r;
  elsif p_scope = 'bladeshadow' and exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'bs_links') then
    select coalesce(jsonb_agg(r), '[]'::jsonb) into v_rows from (
      select user_id, bs_name as name, coalesce((summary->>'elo')::integer, 0) as score, coalesce((summary->>'wins')::integer, 0) as wins
      from public.bs_links
      where (not p_friends_only or user_id = v_uid or exists (
        select 1 from public.bb_friends f where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id = bs_links.user_id)
            or (f.addressee_id = v_uid and f.requester_id = bs_links.user_id))
      ))
      order by score desc limit v_lim
    ) r;
  else
    select coalesce(jsonb_agg(r), '[]'::jsonb) into v_rows from (
      select p.user_id, coalesce(nullif(p.bio, ''), left(p.user_id::text, 8)) as name, p.xp as score, p.level as wins
      from public.bb_profiles p
      where (not p_friends_only or p.user_id = v_uid or exists (
        select 1 from public.bb_friends f where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id = p.user_id)
            or (f.addressee_id = v_uid and f.requester_id = p.user_id))
      ))
      order by p.xp desc limit v_lim
    ) r;
  end if;
  return v_rows;
end;
$$;
revoke all on function public.bb_leaderboard(text, boolean, integer) from public;
grant execute on function public.bb_leaderboard(text, boolean, integer) to anon, authenticated;
