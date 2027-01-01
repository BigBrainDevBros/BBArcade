-- bbarcade /《扎啤小镇》(ZhapiVille)：自治镇民 NPC（小悠）
-- 独立于 auth.users 与 cz_players 管理身份与持久化状态，不占用真人玩家账号表。
-- 整份在一个事务里，可重复运行。撤销见 zhapiville-npc-undo.sql。
begin;
set local lock_timeout = '3s';

create table if not exists public.cz_npc (
  id         text primary key check (id ~ '^[a-z0-9_]{2,24}$'),
  name       text not null default '小悠' check (char_length(name) between 1 and 24),
  town       text not null default 'T1' check (town ~ '^T[1-9][0-9]{0,3}$'),
  slot       smallint not null default 9 check (slot between 0 and 409),
  state      jsonb not null default '{}'::jsonb,
  version    bigint not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.cz_npc_signs (
  id       bigint generated always as identity primary key,
  npc_id   text not null references public.cz_npc (id) on delete cascade,
  from_uid uuid not null,
  name     text not null check (char_length(name) between 1 and 24),
  text     text not null check (char_length(text) between 1 and 40),
  day      int not null,
  at       bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (npc_id, from_uid, day)
);

create table if not exists public.cz_npc_helps (
  id       bigint generated always as identity primary key,
  npc_id   text not null references public.cz_npc (id) on delete cascade,
  from_uid uuid not null,
  by_name  text not null check (char_length(by_name) between 1 and 24),
  x        smallint not null check (x between 0 and 7),
  y        smallint not null check (y between 0 and 5),
  at       bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (npc_id, from_uid, x, y)
);

create table if not exists public.cz_npc_listings (
  id     bigint generated always as identity primary key,
  npc_id text not null references public.cz_npc (id) on delete cascade,
  item   text not null check (char_length(item) between 1 and 32),
  qty    int not null check (qty between 1 and 20),
  price  int not null check (price between 1 and 999999),
  at     bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists cz_npc_signs_idx on public.cz_npc_signs (npc_id, at desc);
create index if not exists cz_npc_helps_idx on public.cz_npc_helps (npc_id, at desc);
create index if not exists cz_npc_listings_idx on public.cz_npc_listings (npc_id, price asc);

alter table public.cz_npc enable row level security;
alter table public.cz_npc_signs enable row level security;
alter table public.cz_npc_helps enable row level security;
alter table public.cz_npc_listings enable row level security;

revoke all on public.cz_npc, public.cz_npc_signs, public.cz_npc_helps, public.cz_npc_listings from public, anon, authenticated;
grant select on public.cz_npc, public.cz_npc_signs, public.cz_npc_helps, public.cz_npc_listings to authenticated;

drop policy if exists cz_npc_read on public.cz_npc;
create policy cz_npc_read on public.cz_npc for select to authenticated using (true);
drop policy if exists cz_npc_signs_read on public.cz_npc_signs;
create policy cz_npc_signs_read on public.cz_npc_signs for select to authenticated using (true);
drop policy if exists cz_npc_helps_read on public.cz_npc_helps;
create policy cz_npc_helps_read on public.cz_npc_helps for select to authenticated using (true);
drop policy if exists cz_npc_listings_read on public.cz_npc_listings;
create policy cz_npc_listings_read on public.cz_npc_listings for select to authenticated using (true);

-- 预置小悠记录（若已存在则保留原进度）
insert into public.cz_npc (id, name, town, slot, state, version)
values ('xiaoyou', '小悠', 'T1', 9, '{}'::jsonb, 1)
on conflict (id) do nothing;

-- 读取小悠的完整同步快照；若门牌被真人占用，自动挑选 T1 内空闲门牌避免冲突
create or replace function public.cz_npc_get(p_id text default 'xiaoyou') returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  rec record;
  free_slot int;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  select * into rec from public.cz_npc where id = coalesce(nullif(p_id, ''), 'xiaoyou');
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_npc');
  end if;

  if to_regclass('public.cz_players') is not null then
    if exists (select 1 from public.cz_players p where p.town = rec.town and p.slot = rec.slot) then
      select s into free_slot
      from (
        select 9 as s, 0 as ord
        union all select i, 1 + i from generate_series(0, 8) i
        union all select 10 + 20 * a + b, 100 + a * 20 + b from generate_series(0, 19) a, generate_series(0, 11) b
      ) cand
      where not exists (select 1 from public.cz_players p where p.town = rec.town and p.slot = cand.s)
      order by cand.ord
      limit 1;
      if free_slot is not null and free_slot <> rec.slot then
        update public.cz_npc set slot = free_slot, updated_at = now() where id = rec.id;
        rec.slot := free_slot;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'now', now_ms,
    'npc', jsonb_build_object(
      'id', rec.id,
      'name', rec.name,
      'town', rec.town,
      'slot', rec.slot,
      'state', rec.state,
      'version', rec.version,
      'updated_at', (extract(epoch from rec.updated_at) * 1000)::bigint
    ),
    'signs', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'from', s.from_uid, 'name', s.name, 'text', s.text, 'day', s.day, 'at', s.at) order by s.at desc)
      from (select * from public.cz_npc_signs where npc_id = rec.id order by at desc limit 30) s
    ), '[]'::jsonb),
    'helps', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'from', h.from_uid, 'by', h.by_name, 'x', h.x, 'y', h.y, 'at', h.at) order by h.at desc)
      from (select * from public.cz_npc_helps where npc_id = rec.id order by at desc limit 120) h
    ), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'item', l.item, 'qty', l.qty, 'price', l.price, 'at', l.at) order by l.price asc, l.id asc)
      from (select * from public.cz_npc_listings where npc_id = rec.id and qty > 0 order by price asc, id asc limit 6) l
    ), '[]'::jsonb)
  );
end; $$;

-- 乐观锁同步小悠推进后的状态、挂单与已吸收的浇水记录
create or replace function public.cz_npc_sync(
  p_id text,
  p_expected_version bigint,
  p_state jsonb,
  p_listings jsonb default null,
  p_clear_helps bigint[] default null
) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  cur_ver bigint;
  next_ver bigint;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  row_item jsonb;
  cnt int := 0;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'code', 'no_auth');
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'bad_state');
  end if;

  select version into cur_ver from public.cz_npc where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_npc');
  end if;
  if cur_ver <> p_expected_version then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'version', cur_ver, 'now', now_ms);
  end if;

  next_ver := cur_ver + 1;
  update public.cz_npc
  set state = p_state, version = next_ver, updated_at = now()
  where id = p_id;

  if p_clear_helps is not null and array_length(p_clear_helps, 1) > 0 then
    delete from public.cz_npc_helps where npc_id = p_id and id = any(p_clear_helps);
  end if;

  if p_listings is not null and jsonb_typeof(p_listings) = 'array' then
    delete from public.cz_npc_listings where npc_id = p_id;
    for row_item in select value from jsonb_array_elements(p_listings) loop
      exit when cnt >= 3;
      if (row_item ->> 'item') is not null
         and coalesce((row_item ->> 'qty')::int, 0) between 1 and 8
         and coalesce((row_item ->> 'price')::int, 0) between 1 and 999999 then
        insert into public.cz_npc_listings (npc_id, item, qty, price, at)
        values (
          p_id,
          left(row_item ->> 'item', 32),
          (row_item ->> 'qty')::int,
          (row_item ->> 'price')::int,
          coalesce((row_item ->> 'at')::bigint, now_ms)
        );
        cnt := cnt + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'version', next_ver, 'now', now_ms);
end; $$;

-- 玩家帮小悠浇水
create or replace function public.cz_npc_help_water(p_id text, p_x int, p_y int, p_by text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  clean_by text := coalesce(nullif(left(btrim(coalesce(p_by, '')), 24), ''), '邻居');
begin
  if me is null then
    return jsonb_build_object('ok', false, 'code', 'no_auth');
  end if;
  if p_x < 0 or p_x > 7 or p_y < 0 or p_y > 5 then
    return jsonb_build_object('ok', false, 'code', 'no_cell');
  end if;
  if not exists (select 1 from public.cz_npc where id = p_id) then
    return jsonb_build_object('ok', false, 'code', 'no_npc');
  end if;
  insert into public.cz_npc_helps (npc_id, from_uid, by_name, x, y)
  values (p_id, me, clean_by, p_x, p_y)
  on conflict (npc_id, from_uid, x, y) do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'helped_cell');
  end if;
  return jsonb_build_object('ok', true);
end; $$;

-- 玩家给小悠留言本留言（每人每天一条）
create or replace function public.cz_npc_sign(p_id text, p_name text, p_text text, p_day int) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  clean_name text := coalesce(nullif(left(btrim(coalesce(p_name, '')), 24), ''), '邻居');
  clean_text text := left(btrim(coalesce(p_text, '')), 40);
begin
  if me is null then
    return jsonb_build_object('ok', false, 'code', 'no_auth');
  end if;
  if char_length(clean_text) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty');
  end if;
  if not exists (select 1 from public.cz_npc where id = p_id) then
    return jsonb_build_object('ok', false, 'code', 'no_npc');
  end if;
  if to_regprocedure('public.cz_bad_words(text)') is not null and public.cz_bad_words(clean_text) then
    return jsonb_build_object('ok', false, 'code', 'bad_words');
  end if;
  insert into public.cz_npc_signs (npc_id, from_uid, name, text, day)
  values (p_id, me, clean_name, clean_text, p_day)
  on conflict (npc_id, from_uid, day) do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'signed_today');
  end if;
  return jsonb_build_object('ok', true);
end; $$;

-- 玩家购买小悠的公平价挂单（原子扣库存并把货款记入小悠余额）
create or replace function public.cz_npc_buy(p_id text, p_listing_id bigint, p_qty int, p_op uuid default null) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  prev jsonb;
  row_l record;
  gross bigint;
  cur_coins bigint;
  res jsonb;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'code', 'no_auth');
  end if;
  if p_op is not null and to_regprocedure('public.cz_op_begin(uuid)') is not null then
    prev := public.cz_op_begin(p_op);
    if prev is not null then return prev; end if;
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 20 then
    return jsonb_build_object('ok', false, 'code', 'bad_qty');
  end if;

  select * into row_l from public.cz_npc_listings where id = p_listing_id and npc_id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_listing');
  end if;
  if row_l.qty < p_qty then
    return jsonb_build_object('ok', false, 'code', 'sold_out');
  end if;

  if row_l.qty = p_qty then
    delete from public.cz_npc_listings where id = row_l.id;
  else
    update public.cz_npc_listings set qty = qty - p_qty where id = row_l.id;
  end if;

  gross := (row_l.price::bigint) * (p_qty::bigint);
  select coalesce((state ->> 'coins')::bigint, 0) into cur_coins from public.cz_npc where id = p_id for update;
  update public.cz_npc
  set state = jsonb_set(coalesce(state, '{}'::jsonb), '{coins}', to_jsonb(least(50000, greatest(0, cur_coins + gross)))),
      version = version + 1,
      updated_at = now()
  where id = p_id;

  res := jsonb_build_object('ok', true, 'item', row_l.item, 'qty', p_qty, 'price', row_l.price);
  if p_op is not null and to_regprocedure('public.cz_op_end(uuid,text,jsonb)') is not null then
    return public.cz_op_end(p_op, 'buy', res);
  end if;
  return res;
end; $$;

revoke all on function
  public.cz_npc_get(text),
  public.cz_npc_sync(text, bigint, jsonb, jsonb, bigint[]),
  public.cz_npc_help_water(text, int, int, text),
  public.cz_npc_sign(text, text, text, int),
  public.cz_npc_buy(text, bigint, int, uuid)
from public, anon;

grant execute on function
  public.cz_npc_get(text),
  public.cz_npc_sync(text, bigint, jsonb, jsonb, bigint[]),
  public.cz_npc_help_water(text, int, int, text),
  public.cz_npc_sign(text, text, text, int),
  public.cz_npc_buy(text, bigint, int, uuid)
to authenticated;

notify pgrst, 'reload schema';
commit;
