-- Rollback script for supabase/bb-ecosystem.sql.
drop function if exists public.bb_leaderboard(text, boolean, integer);
drop function if exists public.bb_profile_card(uuid);
drop function if exists public.bb_record_activity(text, text, integer);
drop function if exists public.bb_level_from_xp(integer);
drop trigger if exists bb_profiles_guard_trg on public.bb_profiles;
drop function if exists public.bb_profiles_guard();
drop table if exists public.bb_activity;
drop table if exists public.bb_friends;
drop table if exists public.bb_community_weekly;
drop table if exists public.bb_challenge_progress;
drop table if exists public.bb_achievements;
drop table if exists public.bb_daily_xp;
drop table if exists public.bb_profiles;
