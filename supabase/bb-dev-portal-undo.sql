-- Rollback for bb-dev-portal.sql
drop function if exists public.bb_dev_audit_list(integer);
drop function if exists public.bb_dev_log_event(text, text, jsonb);
drop function if exists public.bb_dev_set_developer(text, text, boolean);
drop function if exists public.bb_dev_list_developers();
drop function if exists public.bb_dev_grant(text, text, text, integer, text);
drop function if exists public.bb_dev_update_settings(boolean, jsonb, integer, boolean);
drop function if exists public.bb_dev_verify_key(text);
drop function if exists public.bb_dev_status();
drop function if exists public.bb_dev_resolve_user(text);
drop function if exists public.bb_dev_set_access_key(text);
drop table if exists public.bb_dev_audit_logs;
drop table if exists public.bb_developers;
drop table if exists public.bb_dev_config;
