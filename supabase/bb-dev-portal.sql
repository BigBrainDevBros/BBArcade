-- BBArcade Developer Portal & Access Control Schema
-- Apply in Supabase SQL Editor after bb-ecosystem.sql.
-- After running, set your private access key in Supabase SQL Editor ONLY:
--   select public.bb_dev_set_access_key('<YOUR_STRONG_RANDOM_KEY>');
-- Never commit or expose the raw access key in git, frontend code, or logs.

create extension if not exists pgcrypto;

-- 1. Server-only developer access key hash (zero client RLS policies)
create table if not exists public.bb_dev_config (
  id integer primary key check (id = 1),
  access_key_hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.bb_dev_config enable row level security;
revoke all on public.bb_dev_config from public, anon, authenticated;

-- 2. Authorised developers & QA test settings
create table if not exists public.bb_developers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'developer' check (role in ('owner', 'developer', 'qa')),
  enabled boolean not null default true,
  auto_mode_enabled boolean not null default false,
  auto_games jsonb not null default '{"zhapiville":false,"bladeshadow":false,"faceoff":false,"changming":false}'::jsonb,
  xp_multiplier integer not null default 1 check (xp_multiplier >= 1 and xp_multiplier <= 500),
  sandbox_isolated boolean not null default true,
  granted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bb_developers enable row level security;
revoke all on public.bb_developers from public, anon, authenticated;

-- 3. Private append-only audit log for developer actions
create table if not exists public.bb_dev_audit_logs (
  id bigserial primary key,
  actor_id uuid not null,
  action text not null,
  game text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists bb_dev_audit_logs_created_idx
  on public.bb_dev_audit_logs (created_at desc);

alter table public.bb_dev_audit_logs enable row level security;
revoke all on public.bb_dev_audit_logs from public, anon, authenticated;

-- 4. SQL Editor / service_role ONLY: configure or rotate the server-side access key
create or replace function public.bb_dev_set_access_key(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_key is null or length(p_key) < 16 then
    raise exception 'access_key_too_short';
  end if;

  insert into public.bb_dev_config (id, access_key_hash, updated_at)
  values (1, crypt(p_key, gen_salt('bf', 10)), now())
  on conflict (id) do update
    set access_key_hash = excluded.access_key_hash,
        updated_at = now();

  return jsonb_build_object('ok', true, 'updated_at', now());
end;
$$;

revoke all on function public.bb_dev_set_access_key(text) from public, anon, authenticated;

-- Helper: resolve username or user_id from bb_profiles / auth.users
create or replace function public.bb_dev_resolve_user(p_target text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid;
begin
  if p_target is null or length(trim(p_target)) = 0 then
    return null;
  end if;

  begin
    v_uid := trim(p_target)::uuid;
    if exists (select 1 from auth.users where id = v_uid) then
      return v_uid;
    end if;
  exception when others then
    v_uid := null;
  end;

  select p.user_id into v_uid
  from public.bb_profiles p
  where lower(coalesce(p.bio, '')) = lower(trim(p_target))
     or left(p.user_id::text, 8) = lower(trim(p_target))
  limit 1;

  return v_uid;
end;
$$;

revoke all on function public.bb_dev_resolve_user(text) from public, anon, authenticated;

-- 5. Return caller's server-verified developer status
create or replace function public.bb_dev_status()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bb_developers%rowtype;
  v_has_key boolean := false;
begin
  select exists (select 1 from public.bb_dev_config where id = 1) into v_has_key;

  if v_uid is null then
    return jsonb_build_object(
      'authorized', false,
      'has_key_configured', v_has_key
    );
  end if;

  select * into v_row
  from public.bb_developers
  where user_id = v_uid and enabled = true;

  if not found then
    return jsonb_build_object(
      'authorized', false,
      'has_key_configured', v_has_key
    );
  end if;

  return jsonb_build_object(
    'authorized', true,
    'role', v_row.role,
    'enabled', v_row.enabled,
    'auto_mode_enabled', v_row.auto_mode_enabled,
    'auto_games', v_row.auto_games,
    'xp_multiplier', v_row.xp_multiplier,
    'sandbox_isolated', v_row.sandbox_isolated,
    'has_key_configured', v_has_key,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.bb_dev_status() from public;
grant execute on function public.bb_dev_status() to authenticated;

-- 6. Verify access key server-side and bootstrap initial owner if roster is empty
create or replace function public.bb_dev_verify_key(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_count integer := 0;
  v_row public.bb_developers%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('authorized', false, 'error', 'auth_required');
  end if;

  select access_key_hash into v_hash
  from public.bb_dev_config
  where id = 1;

  if v_hash is null then
    return jsonb_build_object('authorized', false, 'error', 'key_not_configured');
  end if;

  if p_key is null or crypt(p_key, v_hash) <> v_hash then
    insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
    values (v_uid, 'verify_key_failed', 'hub', jsonb_build_object('reason', 'bad_key'));
    return jsonb_build_object('authorized', false, 'error', 'invalid_credentials');
  end if;

  select count(*) into v_count from public.bb_developers;

  if v_count = 0 then
    insert into public.bb_developers (
      user_id, role, enabled, auto_mode_enabled, sandbox_isolated, granted_by
    )
    values (
      v_uid, 'owner', true, false, true, v_uid
    )
    returning * into v_row;
  else
    select * into v_row
    from public.bb_developers
    where user_id = v_uid and enabled = true;

    if not found then
      insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
      values (v_uid, 'verify_key_failed', 'hub', jsonb_build_object('reason', 'not_member'));
      return jsonb_build_object('authorized', false, 'error', 'invalid_credentials');
    end if;
  end if;

  insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
  values (v_uid, 'verify_key', 'hub', jsonb_build_object('role', v_row.role));

  return jsonb_build_object(
    'authorized', true,
    'role', v_row.role,
    'enabled', v_row.enabled,
    'auto_mode_enabled', v_row.auto_mode_enabled,
    'auto_games', v_row.auto_games,
    'xp_multiplier', v_row.xp_multiplier,
    'sandbox_isolated', v_row.sandbox_isolated,
    'has_key_configured', true,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.bb_dev_verify_key(text) from public;
grant execute on function public.bb_dev_verify_key(text) to authenticated;

-- 7. Update caller's Auto Mode & XP multiplier settings (enforces sandbox isolation)
create or replace function public.bb_dev_update_settings(
  p_auto_mode boolean default null,
  p_auto_games jsonb default null,
  p_xp_multiplier integer default null,
  p_sandbox_isolated boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bb_developers%rowtype;
  v_auto boolean;
  v_games jsonb;
  v_mult integer;
  v_sandbox boolean;
begin
  if v_uid is null then raise exception 'auth_required'; end if;

  select * into v_row
  from public.bb_developers
  where user_id = v_uid and enabled = true;

  if not found then raise exception 'developer_required'; end if;

  v_auto := coalesce(p_auto_mode, v_row.auto_mode_enabled);
  v_games := coalesce(p_auto_games, v_row.auto_games);
  v_mult := greatest(1, least(coalesce(p_xp_multiplier, v_row.xp_multiplier), 500));
  v_sandbox := coalesce(p_sandbox_isolated, v_row.sandbox_isolated);

  -- Always isolate test accounts whenever Auto Mode or XP acceleration is enabled
  if v_auto or v_mult > 1 then
    v_sandbox := true;
  end if;

  update public.bb_developers
  set auto_mode_enabled = v_auto,
      auto_games = v_games,
      xp_multiplier = v_mult,
      sandbox_isolated = v_sandbox,
      updated_at = now()
  where user_id = v_uid
  returning * into v_row;

  insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
  values (
    v_uid,
    'update_settings',
    'hub',
    jsonb_build_object(
      'auto_mode_enabled', v_row.auto_mode_enabled,
      'auto_games', v_row.auto_games,
      'xp_multiplier', v_row.xp_multiplier,
      'sandbox_isolated', v_row.sandbox_isolated
    )
  );

  return jsonb_build_object(
    'authorized', true,
    'role', v_row.role,
    'enabled', v_row.enabled,
    'auto_mode_enabled', v_row.auto_mode_enabled,
    'auto_games', v_row.auto_games,
    'xp_multiplier', v_row.xp_multiplier,
    'sandbox_isolated', v_row.sandbox_isolated,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.bb_dev_update_settings(boolean, jsonb, integer, boolean) from public;
grant execute on function public.bb_dev_update_settings(boolean, jsonb, integer, boolean) to authenticated;

-- 8. Sandbox-only test grant (target MUST also be an authorised developer account)
create or replace function public.bb_dev_grant(
  p_target_username text,
  p_game text,
  p_kind text,
  p_amount integer default 1,
  p_item text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_amt integer := greatest(1, least(coalesce(p_amount, 1), 1000000));
  v_grant jsonb;
begin
  if v_uid is null then raise exception 'auth_required'; end if;

  if not exists (select 1 from public.bb_developers where user_id = v_uid and enabled = true) then
    raise exception 'developer_required';
  end if;

  if p_game not in ('hub', 'zhapiville', 'bladeshadow', 'faceoff', 'changming') then
    raise exception 'bad_game';
  end if;

  if p_kind not in ('xp', 'coins', 'gems', 'item', 'energy') then
    raise exception 'bad_grant_kind';
  end if;

  v_target := case
    when p_target_username is null or length(trim(p_target_username)) = 0 then v_uid
    else public.bb_dev_resolve_user(p_target_username)
  end;

  if v_target is null then
    raise exception 'target_not_found';
  end if;

  if not exists (select 1 from public.bb_developers where user_id = v_target and enabled = true) then
    raise exception 'target_not_authorized_test_account';
  end if;

  -- Enforce sandbox isolation on the target account
  update public.bb_developers
  set sandbox_isolated = true,
      updated_at = now()
  where user_id = v_target;

  v_grant := jsonb_build_object(
    'target_id', v_target,
    'target_label', coalesce(nullif(trim(p_target_username), ''), left(v_target::text, 8)),
    'game', p_game,
    'kind', p_kind,
    'amount', v_amt,
    'item', nullif(trim(coalesce(p_item, '')), ''),
    'sandbox_isolated', true,
    'granted_at', now()
  );

  insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
  values (v_uid, 'test_grant', p_game, v_grant);

  return jsonb_build_object('ok', true, 'grant', v_grant);
end;
$$;

revoke all on function public.bb_dev_grant(text, text, text, integer, text) from public;
grant execute on function public.bb_dev_grant(text, text, text, integer, text) to authenticated;

-- 9. Developer roster management
create or replace function public.bb_dev_list_developers()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'auth_required'; end if;
  if not exists (select 1 from public.bb_developers where user_id = v_uid and enabled = true) then
    raise exception 'developer_required';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb) into v_rows from (
    select
      d.user_id,
      coalesce(nullif(p.bio, ''), left(d.user_id::text, 8)) as username,
      d.role,
      d.enabled,
      d.auto_mode_enabled,
      d.xp_multiplier,
      d.sandbox_isolated,
      d.updated_at
    from public.bb_developers d
    left join public.bb_profiles p on p.user_id = d.user_id
    order by d.created_at asc
  ) r;

  return v_rows;
end;
$$;

revoke all on function public.bb_dev_list_developers() from public;
grant execute on function public.bb_dev_list_developers() to authenticated;

create or replace function public.bb_dev_set_developer(
  p_username text,
  p_role text default 'developer',
  p_enabled boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
begin
  if v_uid is null then raise exception 'auth_required'; end if;
  if not exists (select 1 from public.bb_developers where user_id = v_uid and role = 'owner' and enabled = true) then
    raise exception 'owner_required';
  end if;
  if p_role not in ('owner', 'developer', 'qa') then
    raise exception 'bad_role';
  end if;

  v_target := public.bb_dev_resolve_user(p_username);
  if v_target is null then raise exception 'target_not_found'; end if;

  insert into public.bb_developers (user_id, role, enabled, sandbox_isolated, granted_by, updated_at)
  values (v_target, p_role, coalesce(p_enabled, true), true, v_uid, now())
  on conflict (user_id) do update
    set role = excluded.role,
        enabled = excluded.enabled,
        sandbox_isolated = true,
        updated_at = now();

  insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
  values (
    v_uid,
    'set_developer',
    'hub',
    jsonb_build_object('target_id', v_target, 'role', p_role, 'enabled', coalesce(p_enabled, true))
  );

  return jsonb_build_object('ok', true, 'user_id', v_target, 'role', p_role, 'enabled', coalesce(p_enabled, true));
end;
$$;

revoke all on function public.bb_dev_set_developer(text, text, boolean) from public;
grant execute on function public.bb_dev_set_developer(text, text, boolean) to authenticated;

-- 10. Private audit logging & reading
create or replace function public.bb_dev_log_event(
  p_action text,
  p_game text default 'hub',
  p_detail jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'auth_required'; end if;
  if not exists (select 1 from public.bb_developers where user_id = v_uid and enabled = true) then
    raise exception 'developer_required';
  end if;

  insert into public.bb_dev_audit_logs (actor_id, action, game, detail)
  values (v_uid, left(coalesce(p_action, 'event'), 64), left(coalesce(p_game, 'hub'), 32), coalesce(p_detail, '{}'::jsonb));

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.bb_dev_log_event(text, text, jsonb) from public;
grant execute on function public.bb_dev_log_event(text, text, jsonb) to authenticated;

create or replace function public.bb_dev_audit_list(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_lim integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'auth_required'; end if;
  if not exists (select 1 from public.bb_developers where user_id = v_uid and enabled = true) then
    raise exception 'developer_required';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb) into v_rows from (
    select
      a.id,
      a.actor_id,
      coalesce(nullif(p.bio, ''), left(a.actor_id::text, 8)) as actor_name,
      a.action,
      a.game,
      a.detail,
      a.created_at
    from public.bb_dev_audit_logs a
    left join public.bb_profiles p on p.user_id = a.actor_id
    order by a.created_at desc
    limit v_lim
  ) r;

  return v_rows;
end;
$$;

revoke all on function public.bb_dev_audit_list(integer) from public;
grant execute on function public.bb_dev_audit_list(integer) to authenticated;

-- 11. Leaderboard isolation: exclude sandboxed developer accounts from public rankings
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
      where not exists (
        select 1 from public.bb_developers d where d.user_id = cm_board.user_id and d.sandbox_isolated = true
      )
      and (not p_friends_only or user_id = v_uid or exists (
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
      where not exists (
        select 1 from public.bb_developers d where d.user_id = bs_links.user_id and d.sandbox_isolated = true
      )
      and (not p_friends_only or user_id = v_uid or exists (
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
      where not exists (
        select 1 from public.bb_developers d where d.user_id = p.user_id and d.sandbox_isolated = true
      )
      and (not p_friends_only or p.user_id = v_uid or exists (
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
