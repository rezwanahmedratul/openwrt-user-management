-- ============================================================================
-- OpenWrt Access Manager — Timed Allow All Mode & Role Precedence
-- ============================================================================
-- Safe & idempotent to run on existing Supabase PostgreSQL databases.
-- Adds optional expiration timestamp and setter role to public.router_settings.
-- ============================================================================

BEGIN;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS allow_all_until TIMESTAMPTZ NULL;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS allow_all_set_by_role TEXT NULL;

ALTER TABLE public.router_settings
  DROP CONSTRAINT IF EXISTS router_settings_allow_all_set_by_role_check;

ALTER TABLE public.router_settings
  ADD CONSTRAINT router_settings_allow_all_set_by_role_check
  CHECK (allow_all_set_by_role IS NULL OR allow_all_set_by_role IN ('ADMIN', 'MANAGER', 'MEMBER'));

COMMIT;
