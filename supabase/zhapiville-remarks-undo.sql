-- 撤回 zhapiville-remarks.sql：备注还在各人自己的存档里，一条也不动；只是不再跟着合并的账号走。
begin;
set local lock_timeout = '3s';
drop function if exists public.cz_tags_moved();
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
      'wardrobe', jsonb_build_object('shirt', public.bb_union(x #> '{wardrobe,shirt}', y #> '{wardrobe,shirt}'), 'pants', public.bb_union(x #> '{wardrobe,pants}', y #> '{wardrobe,pants}'), 'hat', public.bb_union(x #> '{wardrobe,hat}', y #> '{wardrobe,hat}')),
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
