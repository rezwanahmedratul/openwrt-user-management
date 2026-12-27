import crypto from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { Pool, type PoolClient } from 'pg';
import type {
  Account,
  PublishedConfigSnapshot,
} from '../lib/types.js';
import { computeConfigHash } from '../lib/config-generator.js';
import { getAccountByEmail } from './account-store.js';
import {
  clearPublishedConfigCache,
  clearServerCache,
  commitTransactionCacheInvalidations,
  discardTransactionCacheInvalidations,
  registerTransactionCacheScope,
} from './cache.js';

export class UniqueConstraintError extends Error {
  readonly code = '23505';
  constructor(message = 'Unique constraint violation') {
    super(message);
    this.name = 'UniqueConstraintError';
  }
}

export function wrapPgError(err: unknown): never {
  const pgCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (pgCode === '23505') {
    const msg = err instanceof Error ? err.message : 'Unique constraint violation';
    throw new UniqueConstraintError(msg);
  }
  throw err;
}
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from './default-template.js';

export function formatActorLabel(actor: { name?: string | null; email?: string | null }): string {
  const name = actor.name?.trim() ?? '';
  const email = actor.email?.trim() ?? '';
  if (name && email && !name.includes(email)) {
    return `${name} (${email})`;
  }
  return name || email || 'Deleted account';
}

export type DbDialect = 'postgres';
export type SqlParam = string | number | boolean | null;

export interface DbQueryClient {
  readonly dialect: DbDialect;
  bool(value: boolean): boolean;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  execute(sql: string, params?: SqlParam[]): Promise<void>;
}

export interface DbClient extends DbQueryClient {
  transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function buildInPlaceholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export function buildMultiRowValues(rowCount: number, colCount: number): string {
  const row = `(${buildInPlaceholders(colCount)})`;
  return Array.from({ length: rowCount }, () => row).join(', ');
}

/**
 * Validates target group IDs in one query and inserts all valid MEMBER
 * permissions in a single multi-row INSERT instead of N+1 round-trips.
 */
export function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? '');
}

export function parseJsonRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return JSON.parse(String(value || '{}')) as Record<string, unknown>;
}

export function parseJsonStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (!value) return [];
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

export function parseSnapshotJson(value: unknown): PublishedConfigSnapshot | null {
  if (!value) return null;
  try {
    const parsed =
      typeof value === 'object' && !Array.isArray(value)
        ? (value as PublishedConfigSnapshot)
        : (JSON.parse(String(value)) as PublishedConfigSnapshot);
    if (
      !parsed ||
      !Array.isArray(parsed.groups) ||
      !Array.isArray(parsed.devices) ||
      typeof parsed.baseFirewallTemplate !== 'string'
    ) {
      return null;
    }
    return {
      groups: parsed.groups,
      devices: parsed.devices,
      baseFirewallTemplate: parsed.baseFirewallTemplate,
      allowAllMode: Boolean(parsed.allowAllMode),
    };
  } catch {
    return null;
  }
}

/**
 * Translates `?` SQL placeholders into PostgreSQL `$1, $2, ...` placeholders
 * while leaving single-quoted literals intact.
 */
export function translatePlaceholders(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }

  return out;
}

function makePgRunner(
  executor: { query: Pool['query'] }
): DbQueryClient {
  return {
    dialect: 'postgres',
    bool: (value) => value,
    async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      try {
        const result = await executor.query(translatePlaceholders(sql), params);
        return (result.rows[0] as T | undefined) ?? null;
      } catch (err) {
        wrapPgError(err);
      }
    },
    async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      try {
        const result = await executor.query(translatePlaceholders(sql), params);
        return result.rows as T[];
      } catch (err) {
        wrapPgError(err);
      }
    },
    async execute(sql: string, params: SqlParam[] = []) {
      try {
        await executor.query(translatePlaceholders(sql), params);
      } catch (err) {
        wrapPgError(err);
      }
    },
  };
}

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function buildPgPoolConfig(
  connectionString: string,
  options?: { serverless?: boolean }
): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean; ca?: string };
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  allowExitOnIdle: boolean;
  query_timeout: number;
} {
  const serverless = options?.serverless ?? isServerlessRuntime();
  let isLocal = false;
  let isSupabase = false;
  let sslDisabled = false;
  let sslMode: string | undefined;
  let cleanUrl = connectionString;

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    isSupabase = host.endsWith('.supabase.com') || host.endsWith('.supabase.co');
    sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    sslDisabled = sslMode === 'disable';

    // Let the explicit ssl option handle Supabase / cloud certificates cleanly
    if (parsed.searchParams.has('sslmode') && !sslDisabled) {
      parsed.searchParams.delete('sslmode');
      cleanUrl = parsed.toString();
    }
  } catch {
    // Keep raw connectionString if URL parsing fails
  }

  const caCert = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n').trim();
  const explicitFlag = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED;
  const strictSslMode = sslMode === 'verify-full' || sslMode === 'verify-ca';

  // Supabase Pooler uses a custom CA chain not in default Node/Bun root CAs unless DATABASE_CA_CERT is supplied.
  const rejectUnauthorized =
    explicitFlag === 'true' || strictSslMode || Boolean(caCert)
      ? true
      : explicitFlag === 'false' || sslMode === 'no-verify' || isSupabase
        ? false
        : true;

  const ssl: false | { rejectUnauthorized: boolean; ca?: string } =
    isLocal || sslDisabled
      ? false
      : caCert
        ? { rejectUnauthorized, ca: caCert }
        : { rejectUnauthorized };

  return {
    connectionString: cleanUrl,
    ssl,
    max: serverless ? 3 : 10,
    idleTimeoutMillis: serverless ? 5_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: serverless,
    query_timeout: 15_000,
  };
}

function createPostgresClient(pool: Pool): DbClient {
  let dbClient!: DbClient;
  const rootRunner = makePgRunner(pool);

  dbClient = {
    ...rootRunner,
    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const client: PoolClient = await pool.connect();
      const txRunner = makePgRunner(client);
      registerTransactionCacheScope(txRunner, dbClient);
      try {
        await client.query('BEGIN');
        const result = await fn(txRunner);
        await client.query('COMMIT');
        commitTransactionCacheInvalidations(txRunner);
        return result;
      } catch (err) {
        discardTransactionCacheInvalidations(txRunner);
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      clearServerCache(dbClient);
      await pool.end();
    },
  };

  return dbClient;
}

export function shouldRunDbBootChecks(): boolean {
  const explicit = process.env.RUN_DB_BOOT_CHECKS?.trim().toLowerCase();
  if (explicit === 'true' || explicit === '1') return true;
  if (explicit === 'false' || explicit === '0') return false;
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  return !isProd;
}

export async function createDatabase(connectionUrl?: string): Promise<DbClient> {
  const pgUrl = (connectionUrl ?? process.env.DATABASE_URL ?? '').trim();
  if (!pgUrl) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure your Supabase PostgreSQL connection string in environment variables.'
    );
  }

  const serverless = isServerlessRuntime();
  if (serverless) {
    try {
      const parsed = new URL(pgUrl);
      if (parsed.hostname.endsWith('.pooler.supabase.com') && parsed.port === '5432') {
        console.warn(
          'Supabase notice: Serverless runtime detected with Session Pooler (port 5432). Prefer Transaction Pooler (port 6543) for DATABASE_URL on Vercel.'
        );
      }
    } catch {
      // Ignore URL parse issues
    }
  }

  const pool = new Pool(buildPgPoolConfig(pgUrl, { serverless }));
  pool.on('error', (err) => {
    console.error('PostgreSQL pool idle client error:', err.message);
  });

  if (serverless) {
    try {
      attachDatabasePool(pool);
    } catch {
      // No-op when Vercel runtime hooks are unavailable
    }
  }

  const client = createPostgresClient(pool);

  try {
    if (shouldRunDbBootChecks()) {
      const bootStatus = await client.queryOne<{
        accounts_table: string | null;
        has_actor_label: boolean;
        has_snapshot_json: boolean;
        has_allow_all_until: boolean;
        has_pending_reboot_id: boolean;
      }>(
        `SELECT
           to_regclass('public.accounts')::text AS accounts_table,
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'actor_label'
           ) AS has_actor_label,
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'published_configs' AND column_name = 'snapshot_json'
           ) AS has_snapshot_json,
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'router_settings' AND column_name = 'allow_all_until'
           ) AS has_allow_all_until,
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'router_settings' AND column_name = 'pending_reboot_id'
           ) AS has_pending_reboot_id`
      );

      if (!bootStatus?.accounts_table) {
        throw new Error(
          'PostgreSQL connected, but schema tables are missing. Run supabase/migrations/0001_initial_schema.sql in the Supabase SQL Editor first.'
        );
      }

      if (!bootStatus.has_actor_label) {
        await ensureHistoryPreserveSchema(client);
      }
      if (!bootStatus.has_snapshot_json) {
        await ensureDraftAndSnapshotSchema(client);
      }
      if (!bootStatus.has_allow_all_until) {
        await ensureTimedAllowAllSchema(client);
      }
      if (!bootStatus.has_pending_reboot_id) {
        await ensureRouterRebootSchema(client);
      }

      await Promise.all([
        ensureBootstrapAdmin(client),
        ensureRouterSettingsRow(client),
        ensureBaselineConfigIntegrity(client),
      ]);
      console.log('Connected to PostgreSQL database');
    }
    return client;
  } catch (err) {
    await client.close().catch(() => undefined);
    throw err;
  }
}

const globalForDb = globalThis as typeof globalThis & {
  __openwrtDbClient?: DbClient;
  __openwrtDbPromise?: Promise<DbClient>;
};

export async function getSharedDatabase(): Promise<DbClient> {
  if (globalForDb.__openwrtDbClient) {
    return globalForDb.__openwrtDbClient;
  }
  if (!globalForDb.__openwrtDbPromise) {
    globalForDb.__openwrtDbPromise = createDatabase()
      .then((client) => {
        globalForDb.__openwrtDbClient = client;
        return client;
      })
      .finally(() => {
        globalForDb.__openwrtDbPromise = undefined;
      });
  }
  return globalForDb.__openwrtDbPromise;
}

export function parseBootstrapAdminEmails(): string[] {
  const rawAdminEmails = process.env.ADMIN_EMAIL ?? '';
  return [
    ...new Set(
      rawAdminEmails
        .split(',')
        .map((v) => v.trim().toLowerCase())
        .filter((v) => v.length > 0)
    ),
  ];
}

export async function ensureBootstrapAdminForLogin(
  db: DbQueryClient,
  email: string,
  profile?: { uid?: string | null; name?: string | null; picture?: string | null }
): Promise<Account | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!parseBootstrapAdminEmails().includes(normalizedEmail)) {
    return getAccountByEmail(db, email);
  }

  const existing = await getAccountByEmail(db, email);
  const now = new Date().toISOString();

  if (!existing) {
    const id = newId('acc');
    const displayName = profile?.name?.trim() || email.split('@')[0];
    await db.execute(
      `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, NULL, ?, 'ACTIVE', ?, ?)`,
      [id, email, displayName, 'ADMIN', now, now]
    );
    return getAccountByEmail(db, email);
  }

  if (existing.role !== 'ADMIN' || existing.status !== 'ACTIVE') {
    await db.execute(
      'UPDATE accounts SET name = ?, role = ?, status = ?, updated_at = ? WHERE id = ?',
      [existing.name, 'ADMIN', 'ACTIVE', now, existing.id]
    );
    return getAccountByEmail(db, email);
  }

  return existing;
}

async function ensureBootstrapAdmin(db: DbQueryClient): Promise<void> {
  const candidates = parseBootstrapAdminEmails();
  if (candidates.length === 0) return;

  const placeholders = candidates.map(() => '?').join(', ');
  const existingRows = await db.queryAll<{
    id: string;
    email: string;
    role: string;
    status: string;
  }>(
    `SELECT id, LOWER(email) AS email, role, status FROM accounts WHERE LOWER(email) IN (${placeholders})`,
    candidates
  );
  const existingByEmail = new Map(existingRows.map((r) => [String(r.email).toLowerCase(), r]));
  const now = new Date().toISOString();

  for (const email of candidates) {
    const existing = existingByEmail.get(email);
    if (!existing) {
      await db.execute(
        `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
         VALUES (?, ?, NULL, ?, NULL, 'ADMIN', 'ACTIVE', ?, ?)`,
        [newId('acc'), email, email.split('@')[0], now, now]
      );
    } else if (existing.role !== 'ADMIN' || existing.status !== 'ACTIVE') {
      await db.execute(
        "UPDATE accounts SET role = 'ADMIN', status = 'ACTIVE', updated_at = ? WHERE id = ?",
        [now, existing.id]
      );
    }
  }
}

async function ensureHistoryPreserveSchema(db: DbQueryClient): Promise<void> {
  try {
    await db.execute('ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_label TEXT');
    await db.execute('ALTER TABLE public.draft_actions ADD COLUMN IF NOT EXISTS actor_label TEXT');
    await db.execute(
      'ALTER TABLE public.published_configs ADD COLUMN IF NOT EXISTS published_by_label TEXT'
    );
    await db.execute('ALTER TABLE public.audit_logs ALTER COLUMN actor_id DROP NOT NULL');
    await db.execute('ALTER TABLE public.draft_actions ALTER COLUMN actor_id DROP NOT NULL');
    await db.execute(
      'ALTER TABLE public.published_configs ALTER COLUMN published_by_id DROP NOT NULL'
    );
  } catch (err) {
    console.warn(
      'Schema migration notice (run supabase/migrations/0001_initial_schema.sql in Supabase SQL Editor):',
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function ensureDraftAndSnapshotSchema(db: DbQueryClient): Promise<void> {
  try {
    await db.execute(
      "ALTER TABLE public.draft_actions ADD COLUMN IF NOT EXISTS entity_keys JSONB NOT NULL DEFAULT '[]'::jsonb"
    );
    await db.execute(
      "ALTER TABLE public.draft_actions ADD COLUMN IF NOT EXISTS target_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb"
    );
    await db.execute(
      'ALTER TABLE public.draft_actions ADD COLUMN IF NOT EXISTS undone_by_admin BOOLEAN NOT NULL DEFAULT FALSE'
    );
    await db.execute(
      'ALTER TABLE public.published_configs ADD COLUMN IF NOT EXISTS snapshot_json JSONB NULL'
    );
    await db.execute(
      'ALTER TABLE public.published_configs ADD COLUMN IF NOT EXISTS restored_from_version INTEGER NULL'
    );
  } catch (err) {
    console.warn(
      'Schema migration notice (run supabase/migrations/0001_initial_schema.sql in Supabase SQL Editor):',
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function ensureTimedAllowAllSchema(db: DbQueryClient): Promise<void> {
  try {
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS allow_all_until TIMESTAMPTZ NULL'
    );
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS allow_all_set_by_role TEXT NULL'
    );
  } catch (err) {
    console.warn(
      'Schema migration notice (run supabase/migrations/0003_timed_allow_all_mode.sql in Supabase SQL Editor):',
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function ensureRouterRebootSchema(db: DbQueryClient): Promise<void> {
  try {
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS pending_reboot_id TEXT NULL'
    );
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS pending_reboot_requested_at TIMESTAMPTZ NULL'
    );
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS pending_reboot_expires_at TIMESTAMPTZ NULL'
    );
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS pending_reboot_by_id TEXT NULL REFERENCES public.accounts(id) ON DELETE SET NULL'
    );
    await db.execute(
      'ALTER TABLE public.router_settings ADD COLUMN IF NOT EXISTS pending_reboot_by_label TEXT NULL'
    );
  } catch (err) {
    console.warn(
      'Schema migration notice (run supabase/migrations/0004_router_reboot_requests.sql in Supabase SQL Editor):',
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function ensureRouterSettingsRow(db: DbQueryClient): Promise<void> {
  const existing = await db.queryOne<{ id: number }>('SELECT id FROM router_settings WHERE id = 1');
  if (!existing) {
    await db.execute(
      `INSERT INTO router_settings (id, base_firewall_template, allow_all_mode, has_unpublished_changes, updated_at)
       VALUES (1, ?, ?, ?, ?)`,
      [DEFAULT_BASE_FIREWALL_TEMPLATE, false, false, new Date().toISOString()]
    );
  }
}

function normalizeFirewallForHash(
  firewallText: string,
  ethersText: string,
  expectedHash: string
): string {
  if (
    !firewallText.endsWith('\n') &&
    computeConfigHash(firewallText, ethersText) !== expectedHash &&
    computeConfigHash(`${firewallText}\n`, ethersText) === expectedHash
  ) {
    return `${firewallText}\n`;
  }
  return firewallText;
}

async function ensureBaselineConfigIntegrity(db: DbQueryClient): Promise<void> {
  try {
    const baseline = await db.queryOne<{
      id: string;
      hash: string;
      firewall_text: string;
      ethers_text: string;
    }>(
      "SELECT id, hash, firewall_text, ethers_text FROM published_configs WHERE id = 'pub_initial'"
    );
    if (!baseline) return;

    const fw = String(baseline.firewall_text);
    const eth = String(baseline.ethers_text);
    const expectedHash = String(baseline.hash);
    const normalizedFw = normalizeFirewallForHash(fw, eth, expectedHash);
    if (normalizedFw !== fw) {
      await db.execute('UPDATE published_configs SET firewall_text = ? WHERE id = ?', [
        normalizedFw,
        baseline.id,
      ]);
      clearPublishedConfigCache();
    }
  } catch (err) {
    console.warn(
      'Baseline config integrity notice:',
      err instanceof Error ? err.message : String(err)
    );
  }
}
