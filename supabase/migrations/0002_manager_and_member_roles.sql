-- ============================================================================
-- OpenWrt Access Manager — 3-Role RBAC (ADMIN / MANAGER / MEMBER),
-- Session Revocation (token_version), and Rate Limiting
-- ============================================================================
-- Safe & idempotent to run on existing Supabase PostgreSQL databases.
-- Migrates existing MEMBER accounts -> MANAGER, then allows ADMIN, MANAGER, MEMBER.
-- ============================================================================

BEGIN;

-- 1. Migrate existing MEMBER role -> MANAGER and expand CHECK constraint
ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_role_check;

UPDATE public.accounts
  SET role = 'MANAGER'
  WHERE role = 'MEMBER';

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_role_check
  CHECK (role IN ('ADMIN', 'MANAGER', 'MEMBER'));

-- 2. Add token_version for immediate session revocation on logout / disable / demotion
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- 3. Lightweight Postgres rate-limit table (per-endpoint sliding/fixed window)
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key      TEXT PRIMARY KEY,
  count    INTEGER NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at
  ON public.rate_limits (reset_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_public_api_rate_limits ON public.rate_limits;
CREATE POLICY deny_public_api_rate_limits ON public.rate_limits
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

REVOKE ALL ON public.rate_limits FROM anon, authenticated;

COMMIT;
