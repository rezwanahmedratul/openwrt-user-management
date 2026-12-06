-- ============================================================================
-- OpenWrt Access Manager — Migration 0003: Draft Conflict Guards & Snapshots
-- ============================================================================
-- 1. Adds entity_keys, target_group_ids, and undone_by_admin to draft_actions
--    for multi-operator conflict protection, RBAC redo locking, and scoped UI.
-- 2. Adds snapshot_json and restored_from_version to published_configs so
--    ADMIN accounts can revert to any snapshotted Published Config version.
--
-- Safe & idempotent to re-run in the Supabase SQL Editor.
-- ============================================================================

BEGIN;

ALTER TABLE public.draft_actions
  ADD COLUMN IF NOT EXISTS entity_keys JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.draft_actions
  ADD COLUMN IF NOT EXISTS target_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.draft_actions
  ADD COLUMN IF NOT EXISTS undone_by_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.published_configs
  ADD COLUMN IF NOT EXISTS snapshot_json JSONB NULL;

ALTER TABLE public.published_configs
  ADD COLUMN IF NOT EXISTS restored_from_version INTEGER NULL;

COMMIT;
