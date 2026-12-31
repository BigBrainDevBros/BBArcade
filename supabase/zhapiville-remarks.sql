-- 玩家备注（只有自己看得见的那几个字）遇上合并账号。在 bb-merge.sql 之后跑；可以重复跑。撤销：zhapiville-remarks-undo.sql。
-- 备注本身存在 cz_saves 里自己那一行（town.social.v1 的 tags），不加表，也不改任何人的数据。
-- 不跑这一份，网页照样能用，只是少两样：
--   别人把账号并了，我写给旧号的备注不会跟到新号上；
--   我自己并了两个号，两边都写过备注的话，只留下留着的那个号写的。
begin;
set local lock_timeout = '3s';

-- 我写过备注的人里，谁把账号并进了另一个号：{ 并掉的号: 留下的号 }。只看得到自己存档里写着的那些人，不给名字；没并过的不提
create or replace function public.cz_tags_moved() returns jsonb language sql stable security definer set search_path = '' as $$
  with recursive mine as (
    select k from public.cz_saves s, lateral jsonb_object_keys(public.bb_obj(public.bb_parse(s.save ->> 'town.social.v1') -> 'tags')) k where s.user_id = auth.uid() limit 400
  ), walk as (
    select m.k, b.keep_uid, 1 as n from mine m join public.bb_merges b on b.gone_uid::text = m.k and b.undone_at is null
    union all
    select w.k, b.keep_uid, w.n + 1 from walk w join public.bb_merges b on b.gone_uid = w.keep_uid and b.undone_at is null where w.n < 6      -- 并进去的号后来又并了：跟到底
  )
  select coalesce(jsonb_object_agg(k, keep_uid), '{}'::jsonb) from (select distinct on (k) k, keep_uid from walk order by k, n desc) q; $$;
revoke all on function public.cz_tags_moved() from public, anon;
grant execute on function public.cz_tags_moved() to authenticated;

-- 合并自己的两个号：两边写的备注合在一起。和 bb-merge.sql 里的是同一份，只比以前多了 tags 那一行
create or replace function public.bb_merge_cz(s jsonb, t jsonb, a uuid, b uuid, nm text) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  o jsonb; x jsonb; y jsonb; m jsonb; inv jsonb; k text; j jsonb; mine text := a::text; gone text := b::text;
begin
  o := t || s;
  -- 主存档
  x := public.bb_parse(s ->> 'town.save.v1'); y := public.bb_parse(t ->> 'town.save.v1');
  m := case when x = '{}' then y else x end;
  if x <> '{}' and y <> '{}' then
    m := m || jsonb_build_object(
      'coins', least(99999999, floor(greatest(0, public.bb_num(x -> 'coins')) + greatest(0, public.bb_num(y -> 'coins')))),
      'xp', greatest(0, public.bb_num(x -> 'xp')) + greatest(0, public.bb_num(y -> 'xp')),
      'stats', public.bb_tree(public.bb_obj(x -> 'stats'), public.bb_obj(y -> 'stats'), 'sum'),
      'best', public.bb_tree(public.bb_obj(x -> 'best'), public.bb_obj(y -> 'best'), 'max'),
      'craftUp', public.bb_tree(public.bb_obj(x -> 'craftUp'), public.bb_obj(y -> 'craftUp'), 'max'),
      'learned', public.bb_union(x -> 'learned', public.bb_union(y -> 'learned', y -> 'crafts')),
      'perks', public.bb_union(x -> 'perks', y -> 'perks'),
      'wardrobe', jsonb_build_object('shirt', public.bb_union(x #> '{wardrobe,shirt}', y #> '{wardrobe,shirt}'), 'pants', public.bb_union(x #> '{wardrobe,pants}', y #> '{wardrobe,pants}'), 'hat', public.bb_union(x #> '{wardrobe,hat}', y #> '{wardrobe,hat}'))
        || case when jsonb_array_length(public.bb_union(x #> '{wardrobe,acc}', y #> '{wardrobe,acc}')) > 0 then jsonb_build_object('acc', public.bb_union(x #> '{wardrobe,acc}', y #> '{wardrobe,acc}')) else '{}'::jsonb end,
      'story', public.bb_obj(x -> 'story') || jsonb_build_object('read', public.bb_union(x #> '{story,read}', y #> '{story,read}')));
    if jsonb_typeof(y -> 'createdAt') = 'number' then m := m || jsonb_build_object('createdAt', least(coalesce((x ->> 'createdAt')::numeric, 9e15), public.bb_num(y -> 'createdAt'))); end if;
    if x -> 'crafts' is null or jsonb_array_length(public.bb_arr(x -> 'crafts')) = 0 then m := m || jsonb_build_object('crafts', public.bb_arr(y -> 'crafts'), 'learned', public.bb_union(x -> 'learned', y -> 'learned')); end if;
    if coalesce(x -> 'xmas', 'null') = 'null' and y ? 'xmas' then m := m || jsonb_build_object('xmas', y -> 'xmas'); end if;
    if public.bb_obj(x -> 'season') -> 'id' = public.bb_obj(y -> 'season') -> 'id' then m := jsonb_set(m, '{season,score}', to_jsonb(public.bb_num(x #> '{season,score}') + public.bb_num(y #> '{season,score}'))); end if;
    if y ? 'party' then m := jsonb_set(m || jsonb_build_object('party', public.bb_obj(m -> 'party')), '{party,best}', public.bb_tree(public.bb_obj(x #> '{party,best}'), public.bb_obj(y #> '{party,best}'), 'max')); end if;
    -- 背包：两边的加上另一座房子里的家具（床和衣柜每家都有，不算）和地里还长着的庄稼（换回种子）
    inv := public.bb_tree(public.bb_obj(x -> 'inv'), public.bb_obj(y -> 'inv'), 'sum');
    for k in select i ->> 'id' from jsonb_array_elements(public.bb_arr(y #> '{home,items}')) i where i ->> 'id' not in ('f_bed', 'f_wardrobe')
      union all select 'seed_' || (c.value #>> '{crop,id}') from jsonb_each(public.bb_obj(y #> '{plot,cells}')) c where c.value #>> '{crop,id}' is not null
    loop inv := inv || jsonb_build_object(k, public.bb_num(inv -> k) + 1); end loop;
    m := m || jsonb_build_object('inv', (select coalesce(jsonb_object_agg(e.key, least(9999, floor(public.bb_num(e.value)))), '{}'::jsonb) from jsonb_each(inv) e where public.bb_num(e.value) >= 1));
    -- 小动物：一样的只留一只；另一边窝里的蛋排到队里
    if y ? 'pet' then
      j := public.bb_obj(x -> 'pet');
      m := m || jsonb_build_object('pet', j || jsonb_build_object(
        'own', (select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from (select distinct on (v ->> 'id', v ->> 'c') v, i from jsonb_array_elements(public.bb_arr(j -> 'own') || public.bb_arr(y #> '{pet,own}')) with ordinality t(v, i) order by v ->> 'id', v ->> 'c', i) q),
        'next', public.bb_arr(j -> 'next') || case when y #>> '{pet,egg,kind}' is not null and (y #>> '{pet,egg,kind}' <> 'plain') then jsonb_build_array(y #> '{pet,egg,kind}') else '[]'::jsonb end || public.bb_arr(y #> '{pet,next}'),
        'bank', least(99, public.bb_num(j -> 'bank') + public.bb_num(y #> '{pet,bank}') + public.bb_num(y #> '{pet,egg,warm}'))));
      if public.bb_num(m #> '{pet,out}') < 0 and jsonb_array_length(m #> '{pet,own}') > 0 then m := jsonb_set(m, '{pet,out}', '0'); end if;
    end if;
  end if;
  if m <> '{}' then o := o || jsonb_build_object('town.save.v1', (m || jsonb_build_object('uid', mine, 'name', nm))::text); end if;
  -- 好友、捐过的工程、请来的人
  x := public.bb_parse(s ->> 'town.social.v1'); y := public.bb_parse(t ->> 'town.social.v1');
  if x <> '{}' or y <> '{}' then
    j := y || x || jsonb_build_object(
      'friends', (public.bb_union(x -> 'friends', y -> 'friends') - mine) - gone,
      'invited', (public.bb_union(x -> 'invited', y -> 'invited') - mine) - gone,
      'project', public.bb_obj(x -> 'project') || jsonb_build_object('gifts', public.bb_tree(public.bb_obj(x #> '{project,gifts}'), public.bb_obj(y #> '{project,gifts}'), 'sum')),
      'signed', public.bb_obj(y -> 'signed') || public.bb_obj(x -> 'signed'));
    if public.bb_obj(x -> 'folk') <> '{}' or public.bb_obj(y -> 'folk') <> '{}' then j := j || jsonb_build_object('folk', ((public.bb_obj(y -> 'folk') || public.bb_obj(x -> 'folk')) - mine) - gone); end if;
    if public.bb_obj(x -> 'tags') <> '{}' or public.bb_obj(y -> 'tags') <> '{}' then j := j || jsonb_build_object('tags', ((public.bb_obj(y -> 'tags') || public.bb_obj(x -> 'tags')) - mine) - gone); end if;   -- 给别人写的备注：两边的都留着，同一个人听留下的号的
    o := o || jsonb_build_object('town.social.v1', j::text);
  end if;
  -- 算过的账、没领的货款：两边都算，免得哪一笔算两遍或者漏掉
  x := public.bb_parse(s ->> 'town.ops.v1'); y := public.bb_parse(t ->> 'town.ops.v1');
  if x <> '{}' or y <> '{}' then
    j := jsonb_build_object('done', public.bb_union(x -> 'done', y -> 'done'), 'past', public.bb_union(x -> 'past', y -> 'past'));
    if public.bb_num(x -> 'since') > 0 or public.bb_num(y -> 'since') > 0 then j := j || jsonb_build_object('since', least(nullif(public.bb_num(x -> 'since'), 0), nullif(public.bb_num(y -> 'since'), 0))); end if;
    o := o || jsonb_build_object('town.ops.v1', j::text);
  end if;
  x := public.bb_parse(s ->> 'town.sales.v1'); y := public.bb_parse(t ->> 'town.sales.v1');
  if x <> '{}' or y <> '{}' then
    o := o || jsonb_build_object('town.sales.v1', (x || jsonb_build_object('pending', public.bb_arr(x -> 'pending') || public.bb_arr(y -> 'pending'), 'done', public.bb_union(x -> 'done', y -> 'done')))::text);
  end if;
  return o;
end; $$;

commit;
