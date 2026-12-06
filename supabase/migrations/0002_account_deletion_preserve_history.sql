-- ============================================================================
-- OpenWrt Access Manager — Migration 0002: History-Preserving Account Deletion
-- ============================================================================
-- Allows ADMINs to delete any non-self Account (including secondary ADMINs and
-- accounts that authored Published Configs, Draft Actions, or Audit Logs) while
-- preserving attribution via label snapshots and ON DELETE SET NULL.
--
-- Safe & idempotent to re-run in the Supabase SQL Editor.
-- ============================================================================

BEGIN;

-- 1. Add author label snapshot columns
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_label TEXT;

ALTER TABLE public.draft_actions
  ADD COLUMN IF NOT EXISTS actor_label TEXT;

ALTER TABLE public.published_configs
  ADD COLUMN IF NOT EXISTS published_by_label TEXT;

-- 2. Backfill snapshot labels for existing rows from accounts
UPDATE public.audit_logs al
SET actor_label = CASE
  WHEN a.name IS NOT NULL AND a.name <> '' THEN a.name || ' (' || a.email || ')'
  ELSE a.email
END
FROM public.accounts a
WHERE al.actor_id = a.id
  AND al.actor_label IS NULL;

UPDATE public.draft_actions da
SET actor_label = CASE
  WHEN a.name IS NOT NULL AND a.name <> '' THEN a.name || ' (' || a.email || ')'
  ELSE a.email
END
FROM public.accounts a
WHERE da.actor_id = a.id
  AND da.actor_label IS NULL;

UPDATE public.published_configs pc
SET published_by_label = CASE
  WHEN a.name IS NOT NULL AND a.name <> '' THEN a.name || ' (' || a.email || ')'
  ELSE a.email
END
FROM public.accounts a
WHERE pc.published_by_id = a.id
  AND pc.published_by_label IS NULL;

-- 3. Make author foreign key columns nullable
ALTER TABLE public.audit_logs
  ALTER COLUMN actor_id DROP NOT NULL;

ALTER TABLE public.draft_actions
  ALTER COLUMN actor_id DROP NOT NULL;

ALTER TABLE public.published_configs
  ALTER COLUMN published_by_id DROP NOT NULL;

-- 4. Replace foreign keys with ON DELETE SET NULL (idempotent lookup by column)
DO $$
DECLARE
  fk_name TEXT;
BEGIN
  -- audit_logs.actor_id -> accounts.id
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'audit_logs'
      AND con.contype = 'f'
      AND att.attname = 'actor_id'
  LOOP
    EXECUTE format('ALTER TABLE public.audit_logs DROP CONSTRAINT %I', fk_name);
  END LOOP;

  ALTER TABLE public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey
    FOREIGN KEY (actor_id) REFERENCES public.accounts(id) ON DELETE SET NULL;

  -- draft_actions.actor_id -> accounts.id
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'draft_actions'
      AND con.contype = 'f'
      AND att.attname = 'actor_id'
  LOOP
    EXECUTE format('ALTER TABLE public.draft_actions DROP CONSTRAINT %I', fk_name);
  END LOOP;

  ALTER TABLE public.draft_actions
    ADD CONSTRAINT draft_actions_actor_id_fkey
    FOREIGN KEY (actor_id) REFERENCES public.accounts(id) ON DELETE SET NULL;

  -- published_configs.published_by_id -> accounts.id
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'published_configs'
      AND con.contype = 'f'
      AND att.attname = 'published_by_id'
  LOOP
    EXECUTE format('ALTER TABLE public.published_configs DROP CONSTRAINT %I', fk_name);
  END LOOP;

  ALTER TABLE public.published_configs
    ADD CONSTRAINT published_configs_published_by_id_fkey
    FOREIGN KEY (published_by_id) REFERENCES public.accounts(id) ON DELETE SET NULL;
END $$;

COMMIT;
