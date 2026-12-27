-- ============================================================================
-- OpenWrt Access Manager — Piggybacked Router Reboot Requests
-- ============================================================================
-- Safe & idempotent to run on existing Supabase PostgreSQL databases.
-- Adds single-pending reboot command columns to public.router_settings.
-- ============================================================================

BEGIN;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS pending_reboot_id TEXT NULL;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS pending_reboot_requested_at TIMESTAMPTZ NULL;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS pending_reboot_expires_at TIMESTAMPTZ NULL;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS pending_reboot_by_id TEXT NULL REFERENCES public.accounts(id) ON DELETE SET NULL;

ALTER TABLE public.router_settings
  ADD COLUMN IF NOT EXISTS pending_reboot_by_label TEXT NULL;

COMMIT;
