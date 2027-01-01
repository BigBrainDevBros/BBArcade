-- 撤销 zhapiville-npc.sql：删除小悠独立表与函数，不影响任何真人玩家数据。
begin;
set local lock_timeout = '3s';

drop function if exists public.cz_npc_buy(text, bigint, int, uuid);
drop function if exists public.cz_npc_sign(text, text, text, int);
drop function if exists public.cz_npc_help_water(text, int, int, text);
drop function if exists public.cz_npc_sync(text, bigint, jsonb, jsonb, bigint[]);
drop function if exists public.cz_npc_get(text);

drop table if exists public.cz_npc_listings;
drop table if exists public.cz_npc_helps;
drop table if exists public.cz_npc_signs;
drop table if exists public.cz_npc;

notify pgrst, 'reload schema';
commit;
