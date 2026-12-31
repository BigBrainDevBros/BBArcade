-- 玩家备注遇上合并账号的数据库检查：只在本地空库上跑（supabase/ 里的都装好，最后是 zhapiville-remarks.sql），线上别跑。任何一条不对就报错停下。
-- 用法：psql -v ON_ERROR_STOP=1 -d 本地库 -f tests/zhapiville-remarks.sql
begin;
create or replace function pg_temp.ck(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception '✗ %', what; end if; raise notice '✓ %', what; end $$;
create or replace function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.go(n int, q text) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(n)::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - 5)))::text, true);
  set local role authenticated; execute 'select ' || q into r; reset role; return r; end $$;
create or replace function pg_temp.calm() returns void language plpgsql as $$ begin
  set local session_replication_role = replica; update public.profiles set updated_at = now() - interval '1 day'; update public.cz_saves set updated_at = now() - interval '1 day'; update public.cz_players set seen_at = now() - interval '1 day'; set local session_replication_role = origin; end $$;
create or replace function pg_temp.merge(keep int, gone int) returns jsonb language plpgsql as $$ declare t text; begin
  perform pg_temp.calm(); t := pg_temp.go(gone, 'public.bb_merge_offer()') ->> 'ticket'; return pg_temp.go(keep, format('public.bb_merge(%L, %L)', t, '{"house":"mine"}')); end $$;
create or replace function pg_temp.tags(n int) returns jsonb language sql as $$ select (save ->> 'town.social.v1')::jsonb -> 'tags' from public.cz_saves where user_id = pg_temp.id(n) $$;
-- 写备注：tag(谁写的, 给谁, 写什么, ...)
create or replace function pg_temp.tag(n int, variadic a text[]) returns void language sql as $$
  update public.cz_saves set save = save || jsonb_build_object('town.social.v1', jsonb_build_object('friends', '[]'::jsonb, 'tags', (select jsonb_object_agg(pg_temp.id(a[i]::int), jsonb_build_object('t', a[i + 1], 'at', 1)) from generate_series(1, cardinality(a), 2) i))::text) where user_id = pg_temp.id(n) $$;

insert into auth.users (id, email, raw_user_meta_data) select pg_temp.id(n), 'p-' || n || '@x.test', jsonb_build_object('username', '住户' || n) from generate_series(1, 8) n;
insert into public.cz_players (uid, name, town, slot) select pg_temp.id(n), '住户' || n, 'T1', n - 1 from generate_series(1, 8) n;
insert into public.cz_saves (user_id, save, saved_at, device) select pg_temp.id(n), jsonb_build_object('town.save.v1', jsonb_build_object('v', 1, 'uid', pg_temp.id(n), 'name', '住户' || n, 'coins', 1, 'xp', n)::text, 'town.social.v1', '{"friends":[]}'), 5000, 'd' from generate_series(1, 8) n;

select pg_temp.ck(pg_temp.go(1, 'public.cz_tags_moved()') = '{}', '一条备注都没写过：什么也没有');
select pg_temp.ck(pg_temp.go(99, 'public.cz_tags_moved()') = '{}', '连存档都没有：也不出错');
do $$ begin set local role anon; perform public.cz_tags_moved(); raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 没登录的人叫不动'; end $$;

-- 3 并进 4：1 给 3 写过，2 没写过；5 写的是 6
select pg_temp.tag(1, '3', '同桌', '6', '小六'), pg_temp.tag(5, '6', '老六');
select pg_temp.ck(pg_temp.go(1, 'public.cz_tags_moved()') = '{}', '谁也没并过：什么也没有');
select pg_temp.ck(pg_temp.merge(4, 3) ->> 'ok' = 'true', '3 并进 4');
select pg_temp.ck(pg_temp.go(1, 'public.cz_tags_moved()') = jsonb_build_object(pg_temp.id(3), pg_temp.id(4)), '我写过的人换了号：告诉我换到哪儿');
select pg_temp.ck(pg_temp.go(2, 'public.cz_tags_moved()') = '{}' and pg_temp.go(5, 'public.cz_tags_moved()') = '{}', '没给 TA 写过的人什么也打听不到');
select pg_temp.ck(pg_temp.merge(7, 4) ->> 'ok' = 'true' and pg_temp.go(1, 'public.cz_tags_moved()') = jsonb_build_object(pg_temp.id(3), pg_temp.id(7)), '又并了一次：跟到最后那个号');
select pg_temp.calm();
select pg_temp.ck(pg_temp.go(7, 'public.bb_merge_back(' || (select id from public.bb_merges where gone_uid = pg_temp.id(4)) || ', true)') ->> 'ok' = 'true' and pg_temp.go(1, 'public.cz_tags_moved()') = jsonb_build_object(pg_temp.id(3), pg_temp.id(4)), '退回一次：备注跟着退回去');

-- 自己的两个号：备注合在一起，同一个人听留下的号的，两个号互相写的不留
select pg_temp.tag(1, '3', '同桌', '6', '小六', '5', '另一个我'), pg_temp.tag(5, '6', '老六', '8', '八哥', '1', '大号');
create temp table b4 as select n, pg_temp.tags(n) t from generate_series(1, 8) n;
select pg_temp.ck(pg_temp.merge(1, 5) ->> 'ok' = 'true', '5 并进 1');
select pg_temp.ck((select count(*) = 3 from jsonb_object_keys(pg_temp.tags(1))) and pg_temp.tags(1) #>> array[pg_temp.id(6)::text, 't'] = '小六' and pg_temp.tags(1) #>> array[pg_temp.id(8)::text, 't'] = '八哥' and pg_temp.tags(1) #>> array[pg_temp.id(3)::text, 't'] = '同桌', '两边写的都在');
select pg_temp.calm();
select pg_temp.ck(pg_temp.go(1, 'public.bb_merge_back(' || (select max(id) from public.bb_merges) || ', true)') ->> 'ok' = 'true' and (select bool_and(pg_temp.tags(n) is not distinct from t) from b4), '退回以后各是各的');
-- 都没写过：不多出一栏空的
select pg_temp.ck(pg_temp.merge(6, 8) ->> 'ok' = 'true' and pg_temp.tags(6) is null, '两边都没写过：存档里不多东西');
rollback;
