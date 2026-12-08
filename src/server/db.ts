import crypto from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { Pool, type PoolClient } from 'pg';
import type {
  Account,
  AccountRole,
  AccountStatus,
  AuditLog,
  Device,
  DraftAction,
  Group,
  GroupPermission,
  PermissionLevel,
  PublishedConfig,
  PublishedConfigMeta,
  PublishedConfigSnapshot,
  RouterHeartbeat,
  RouterSettings,
  RouterSyncLog,
  SyncStatus,
  Weekday,
} from '../lib/types.js';
import { computeConfigHash } from '../lib/config-generator.js';
import {
  type CacheBucket,
  cachedRead,
  clearServerCache,
  getCachedValue,
  inferCacheBucketsFromSql,
  invalidateCacheBuckets,
  invalidateCacheForSql,
  markClientNonCaching,
  SERVER_CACHE_TTL,
} from './cache.js';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from './default-template.js';

export function formatActorLabel(actor: { name?: string | null; email?: string | null }): string {
  const name = actor.name?.trim() ?? '';
  const email = actor.email?.trim() ?? '';
  if (name && email && !name.includes(email)) {
    return `${name} (${email})`;
  }
  return name || email || 'Deleted account';
}

const PUBLISHED_BODY_CACHE_LIMIT = 8;
const publishedBodyCache = new Map<string, { firewallText: string; ethersText: string }>();

export function clearPublishedConfigCache(): void {
  publishedBodyCache.clear();
}

export function setPublishedBodyCache(
  version: number,
  hash: string,
  firewallText: string,
  ethersText: string
): void {
  const key = `${version}:${hash}`;
  if (publishedBodyCache.has(key)) {
    publishedBodyCache.delete(key);
  }
  publishedBodyCache.set(key, { firewallText, ethersText });
  if (publishedBodyCache.size > PUBLISHED_BODY_CACHE_LIMIT) {
    const oldest = publishedBodyCache.keys().next().value;
    if (oldest !== undefined) publishedBodyCache.delete(oldest);
  }
}

export function getPublishedBodyFromCache(
  version: number,
  hash: string
): { firewallText: string; ethersText: string } | null {
  return publishedBodyCache.get(`${version}:${hash}`) ?? null;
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
export async function syncMemberGroupPermissions(
  tx: DbQueryClient,
  accountId: string,
  permissions: Array<{ groupId: string; permission: PermissionLevel }>
): Promise<number> {
  const deduped = new Map<string, PermissionLevel>();
  for (const p of permissions) {
    if ((p.permission === 'VIEW' || p.permission === 'MANAGE') && p.groupId) {
      deduped.set(p.groupId, p.permission);
    }
  }
  if (deduped.size === 0) return 0;

  const candidateIds = [...deduped.keys()];
  const existingGroups = await tx.queryAll<{ id: string }>(
    `SELECT id FROM groups WHERE id IN (${buildInPlaceholders(candidateIds.length)})`,
    candidateIds
  );
  const validGroupIds = new Set(existingGroups.map((g) => g.id));
  const entries = [...deduped.entries()].filter(([groupId]) => validGroupIds.has(groupId));
  if (entries.length === 0) return 0;

  const params: SqlParam[] = [];
  for (const [groupId, permission] of entries) {
    params.push(newId('gp'), accountId, groupId, permission);
  }

  await tx.execute(
    `INSERT INTO group_permissions (id, account_id, group_id, permission)
     VALUES ${buildMultiRowValues(entries.length, 4)}
     ON CONFLICT(account_id, group_id) DO NOTHING`,
    params
  );

  return entries.length;
}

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
  executor: { query: Pool['query'] },
  onExecute?: (sql: string) => void
): DbQueryClient {
  return {
    dialect: 'postgres',
    bool: (value) => value,
    async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const result = await executor.query(translatePlaceholders(sql), params);
      return (result.rows[0] as T | undefined) ?? null;
    },
    async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const result = await executor.query(translatePlaceholders(sql), params);
      return result.rows as T[];
    },
    async execute(sql: string, params: SqlParam[] = []) {
      await executor.query(translatePlaceholders(sql), params);
      onExecute?.(sql);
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
  const rootRunner = makePgRunner(pool, (sql) => {
    invalidateCacheForSql(dbClient, sql);
  });

  dbClient = {
    ...rootRunner,
    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const client: PoolClient = await pool.connect();
      const touchedBuckets = new Set<CacheBucket>();
      const txRunner = makePgRunner(client, (sql) => {
        for (const b of inferCacheBucketsFromSql(sql)) {
          touchedBuckets.add(b);
        }
      });
      markClientNonCaching(txRunner);
      try {
        await client.query('BEGIN');
        const result = await fn(txRunner);
        await client.query('COMMIT');
        if (touchedBuckets.size > 0) {
          invalidateCacheBuckets(dbClient, [...touchedBuckets]);
        }
        return result;
      } catch (err) {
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
           ) AS has_allow_all_until`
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

export async function getAccountWithPermissions(
  db: DbQueryClient,
  id: string
): Promise<Account | null> {
  const [row, permRows] = await Promise.all([
    db.queryOne<Record<string, unknown>>('SELECT * FROM accounts WHERE id = ?', [id]),
    db.queryAll<Record<string, unknown>>(
      `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
       FROM group_permissions gp
       LEFT JOIN groups g ON g.id = gp.group_id
       WHERE gp.account_id = ?
       ORDER BY g.name ASC`,
      [id]
    ),
  ]);
  if (!row) return null;
  return buildAccountObject(row, permRows.map(mapPermissionRow));
}

export async function getAccountByEmail(
  db: DbQueryClient,
  email: string
): Promise<Account | null> {
  const normalized = email.trim().toLowerCase();
  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM accounts WHERE LOWER(email) = ?',
    [normalized]
  );
  if (!row) return null;
  return mapAccountRow(db, row);
}

export async function incrementAccountTokenVersion(
  db: DbQueryClient,
  accountId: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    'UPDATE accounts SET token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE id = ?',
    [now, accountId]
  );
}

export async function checkRateLimit(
  db: DbQueryClient,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000).toISOString();
  try {
    const row = await db.queryOne<{ count: number; reset_at: string | Date }>(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE
           WHEN rate_limits.reset_at <= NOW() THEN 1
           ELSE rate_limits.count + 1
         END,
         reset_at = CASE
           WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at
           ELSE rate_limits.reset_at
         END
       RETURNING count, reset_at`,
      [key, resetAt]
    );
    if (!row) return { allowed: true, retryAfterSeconds: 0 };
    const count = Number(row.count);
    const rowResetMs = new Date(row.reset_at).getTime();
    const retryAfterSeconds = Math.max(1, Math.ceil((rowResetMs - now.getTime()) / 1000));
    return { allowed: count <= limit, retryAfterSeconds };
  } catch {
    // Fail open if rate_limits table has not been migrated yet
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

function buildAccountObject(
  row: Record<string, unknown>,
  groupPermissions: GroupPermission[]
): Account {
  return {
    id: String(row.id),
    email: String(row.email),
    firebaseUid: row.firebase_uid ? String(row.firebase_uid) : null,
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    tokenVersion: row.token_version !== undefined && row.token_version !== null ? Number(row.token_version) : 1,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    groupPermissions,
  };
}

function mapPermissionRow(p: Record<string, unknown>): GroupPermission {
  return {
    id: String(p.id),
    accountId: String(p.account_id),
    groupId: String(p.group_id),
    groupName: p.group_name ? String(p.group_name) : undefined,
    permission: String(p.permission) as PermissionLevel,
  };
}

export async function listAllAccounts(db: DbQueryClient): Promise<Account[]> {
  return cachedRead(db, 'accounts', 'accounts:all', SERVER_CACHE_TTL.entityMs, async () => {
    const [rows, permRows] = await Promise.all([
      db.queryAll<Record<string, unknown>>(
        "SELECT * FROM accounts ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, created_at ASC"
      ),
      db.queryAll<Record<string, unknown>>(
        `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
         FROM group_permissions gp
         LEFT JOIN groups g ON g.id = gp.group_id
         ORDER BY g.name ASC`
      ),
    ]);

    const permsByAccount = new Map<string, GroupPermission[]>();
    for (const p of permRows) {
      const mapped = mapPermissionRow(p);
      const list = permsByAccount.get(mapped.accountId);
      if (list) {
        list.push(mapped);
      } else {
        permsByAccount.set(mapped.accountId, [mapped]);
      }
    }

    return rows.map((r) => buildAccountObject(r, permsByAccount.get(String(r.id)) ?? []));
  });
}

async function mapAccountRow(
  db: DbQueryClient,
  row: Record<string, unknown>
): Promise<Account> {
  const permRows = await db.queryAll<Record<string, unknown>>(
    `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
     FROM group_permissions gp
     LEFT JOIN groups g ON g.id = gp.group_id
     WHERE gp.account_id = ?
     ORDER BY g.name ASC`,
    [String(row.id)]
  );

  return buildAccountObject(row, permRows.map(mapPermissionRow));
}

export function mapGroupRow(row: Record<string, unknown>): Group {
  const rawDays = String(row.weekdays ?? '').trim();
  const weekdays = rawDays
    ? (rawDays.split(',').filter(Boolean) as Weekday[])
    : [];
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    enabled: Boolean(row.enabled),
    startDate: row.start_date ? String(row.start_date) : null,
    stopDate: row.stop_date ? String(row.stop_date) : null,
    startTime: row.start_time ? String(row.start_time) : null,
    stopTime: row.stop_time ? String(row.stop_time) : null,
    weekdays,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    deviceCount: row.device_count !== undefined ? Number(row.device_count ?? 0) : undefined,
    allowedCount: row.allowed_count !== undefined ? Number(row.allowed_count ?? 0) : undefined,
  };
}

export async function listAllGroups(db: DbQueryClient): Promise<Group[]> {
  return cachedRead(db, 'groups', 'groups:all', SERVER_CACHE_TTL.entityMs, async () => {
    const rows = await db.queryAll<Record<string, unknown>>(`
      SELECT g.*,
        COUNT(d.id) as device_count,
        COALESCE(SUM(CASE WHEN d.enabled = TRUE THEN 1 ELSE 0 END), 0) as allowed_count
      FROM groups g
      LEFT JOIN devices d ON d.group_id = g.id
      GROUP BY g.id
      ORDER BY LOWER(g.name) ASC
    `);
    return rows.map(mapGroupRow);
  });
}

export async function getGroupById(db: DbQueryClient, id: string): Promise<Group | null> {
  const cachedGroups = getCachedValue<Group[]>(db, 'groups:all');
  if (cachedGroups) {
    return cachedGroups.find((g) => g.id === id) ?? null;
  }
  const row = await db.queryOne<Record<string, unknown>>(
    `SELECT g.*,
      COUNT(d.id) as device_count,
      COALESCE(SUM(CASE WHEN d.enabled = TRUE THEN 1 ELSE 0 END), 0) as allowed_count
     FROM groups g
     LEFT JOIN devices d ON d.group_id = g.id
     WHERE g.id = ?
     GROUP BY g.id`,
    [id]
  );
  return row ? mapGroupRow(row) : null;
}

export function mapDeviceRow(row: Record<string, unknown>): Device {
  return {
    id: String(row.id),
    mac: String(row.mac),
    name: String(row.name),
    enabled: Boolean(row.enabled),
    groupId: row.group_id ? String(row.group_id) : null,
    groupName: row.group_name ? String(row.group_name) : null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function listAllDevices(db: DbQueryClient): Promise<Device[]> {
  return cachedRead(db, 'devices', 'devices:all', SERVER_CACHE_TTL.entityMs, async () => {
    const rows = await db.queryAll<Record<string, unknown>>(`
      SELECT d.*, g.name as group_name
      FROM devices d
      LEFT JOIN groups g ON g.id = d.group_id
      ORDER BY LOWER(d.name) ASC, d.mac ASC
    `);
    return rows.map(mapDeviceRow);
  });
}

export async function getDeviceById(db: DbQueryClient, id: string): Promise<Device | null> {
  const cachedDevices = getCachedValue<Device[]>(db, 'devices:all');
  if (cachedDevices) {
    return cachedDevices.find((d) => d.id === id) ?? null;
  }
  const row = await db.queryOne<Record<string, unknown>>(
    `SELECT d.*, g.name as group_name
     FROM devices d
     LEFT JOIN groups g ON g.id = d.group_id
     WHERE d.id = ?`,
    [id]
  );
  return row ? mapDeviceRow(row) : null;
}

export async function getRouterSettings(
  db: DbQueryClient,
  options?: { bypassCache?: boolean }
): Promise<RouterSettings> {
  const fetchRow = async (): Promise<RouterSettings> => {
    const row = await db.queryOne<Record<string, unknown>>(
      'SELECT * FROM router_settings WHERE id = 1'
    );
    if (!row) {
      throw new Error('Router settings row (id = 1) is missing');
    }
    return {
      id: Number(row.id),
      baseFirewallTemplate: String(row.base_firewall_template),
      allowAllMode: Boolean(row.allow_all_mode),
      allowAllUntil: row.allow_all_until ? toIsoString(row.allow_all_until) : null,
      allowAllSetByRole: row.allow_all_set_by_role
        ? (String(row.allow_all_set_by_role) as AccountRole)
        : null,
      hasUnpublishedChanges: Boolean(row.has_unpublished_changes),
      updatedAt: toIsoString(row.updated_at),
    };
  };
  if (options?.bypassCache) {
    return fetchRow();
  }
  return cachedRead(db, 'settings', 'settings:1', SERVER_CACHE_TTL.entityMs, fetchRow);
}

function mapPublishedMetaRow(row: Record<string, unknown>): PublishedConfigMeta {
  const label = row.published_by_label ? String(row.published_by_label) : null;
  return {
    id: String(row.id),
    version: Number(row.version),
    hash: String(row.hash),
    publishedById: row.published_by_id ? String(row.published_by_id) : null,
    publishedByName: row.published_by_name
      ? String(row.published_by_name)
      : label ?? undefined,
    publishedByLabel: label,
    restorable: Boolean(row.restorable),
    restoredFromVersion:
      row.restored_from_version !== undefined && row.restored_from_version !== null
        ? Number(row.restored_from_version)
        : null,
    createdAt: toIsoString(row.created_at),
  };
}

export async function getLatestPublishedMeta(
  db: DbQueryClient,
  options: { bypassCache?: boolean } = {}
): Promise<PublishedConfigMeta | null> {
  const queryLatest = async (): Promise<PublishedConfigMeta | null> => {
    const row = await db.queryOne<Record<string, unknown>>(`
      SELECT p.id, p.version, p.hash, p.published_by_id, p.published_by_label,
             p.restored_from_version, (p.snapshot_json IS NOT NULL) AS restorable,
             p.created_at, a.name as published_by_name
      FROM published_configs p
      LEFT JOIN accounts a ON a.id = p.published_by_id
      ORDER BY p.version DESC
      LIMIT 1
    `);

    return row ? mapPublishedMetaRow(row) : null;
  };

  if (options.bypassCache) {
    return queryLatest();
  }

  return cachedRead(
    db,
    'publishedMeta',
    'published:meta:latest',
    SERVER_CACHE_TTL.publishedMetaMs,
    queryLatest
  );
}

export async function listPublishedConfigVersions(
  db: DbQueryClient
): Promise<PublishedConfigMeta[]> {
  return cachedRead(
    db,
    'publishedVersions',
    'published:list',
    SERVER_CACHE_TTL.publishedMetaMs,
    async () => {
      const rows = await db.queryAll<Record<string, unknown>>(`
        SELECT p.id, p.version, p.hash, p.published_by_id, p.published_by_label,
               p.restored_from_version, (p.snapshot_json IS NOT NULL) AS restorable,
               p.created_at, a.name as published_by_name
        FROM published_configs p
        LEFT JOIN accounts a ON a.id = p.published_by_id
        ORDER BY p.version DESC
      `);
      return rows.map(mapPublishedMetaRow);
    }
  );
}

export async function getPublishedConfigByVersion(
  db: DbQueryClient,
  version: number
): Promise<PublishedConfig | null> {
  return cachedRead(
    db,
    'publishedVersions',
    `published:ver:${version}`,
    null,
    async () => {
      const row = await db.queryOne<Record<string, unknown>>(
        `SELECT p.id, p.version, p.hash, p.published_by_id, p.published_by_label,
                p.restored_from_version, (p.snapshot_json IS NOT NULL) AS restorable,
                p.firewall_text, p.ethers_text, p.snapshot_json, p.created_at,
                a.name as published_by_name
         FROM published_configs p
         LEFT JOIN accounts a ON a.id = p.published_by_id
         WHERE p.version = ?`,
        [version]
      );
      if (!row) return null;
      const meta = mapPublishedMetaRow(row);
      const ethersText = String(row.ethers_text);
      const firewallText = normalizeFirewallForHash(
        String(row.firewall_text),
        ethersText,
        meta.hash
      );
      setPublishedBodyCache(meta.version, meta.hash, firewallText, ethersText);
      return {
        ...meta,
        firewallText,
        ethersText,
        snapshot: parseSnapshotJson(row.snapshot_json),
      };
    }
  );
}

export async function getLatestPublishedConfig(
  db: DbQueryClient,
  options: { bypassMetaCache?: boolean } = {}
): Promise<PublishedConfig | null> {
  const meta = await getLatestPublishedMeta(db, {
    bypassCache: options.bypassMetaCache,
  });
  if (!meta) return null;

  const cached = getPublishedBodyFromCache(meta.version, meta.hash);
  if (cached) {
    return {
      ...meta,
      firewallText: cached.firewallText,
      ethersText: cached.ethersText,
    };
  }

  const bodyRow = await db.queryOne<Record<string, unknown>>(
    `SELECT firewall_text, ethers_text
     FROM published_configs
     WHERE id = ?`,
    [meta.id]
  );

  if (!bodyRow) return null;
  const ethersText = String(bodyRow.ethers_text);
  const firewallText = normalizeFirewallForHash(
    String(bodyRow.firewall_text),
    ethersText,
    meta.hash
  );
  setPublishedBodyCache(meta.version, meta.hash, firewallText, ethersText);

  return {
    ...meta,
    firewallText,
    ethersText,
  };
}

export type DraftActionMeta = Omit<DraftAction, 'inversePayload' | 'forwardPayload'>;

function mapDraftActionMetaRow(r: Record<string, unknown>): DraftActionMeta {
  const label = r.actor_label ? String(r.actor_label) : null;
  return {
    id: String(r.id),
    seq: Number(r.seq),
    actorId: r.actor_id ? String(r.actor_id) : null,
    actorName: r.actor_name ? String(r.actor_name) : label ?? undefined,
    actorLabel: label,
    actionType: String(r.action_type),
    summary: String(r.summary),
    entityKeys: parseJsonStringArray(r.entity_keys),
    targetGroupIds: parseJsonStringArray(r.target_group_ids),
    undone: Boolean(r.undone),
    undoneByAdmin: Boolean(r.undone_by_admin),
    createdAt: toIsoString(r.created_at),
  };
}

export async function listDraftActions(db: DbQueryClient): Promise<DraftAction[]> {
  return cachedRead(db, 'drafts', 'drafts:all', SERVER_CACHE_TTL.entityMs, async () => {
    const rows = await db.queryAll<Record<string, unknown>>(`
      SELECT da.*, a.name as actor_name
      FROM draft_actions da
      LEFT JOIN accounts a ON a.id = da.actor_id
      ORDER BY da.seq ASC
    `);

    return rows.map((r) => ({
      ...mapDraftActionMetaRow(r),
      inversePayload: parseJsonRecord(r.inverse_payload),
      forwardPayload: parseJsonRecord(r.forward_payload),
    }));
  });
}

export async function listDraftActionMeta(db: DbQueryClient): Promise<DraftActionMeta[]> {
  return cachedRead(db, 'drafts', 'drafts:meta', SERVER_CACHE_TTL.entityMs, async () => {
    const rows = await db.queryAll<Record<string, unknown>>(`
      SELECT da.id, da.seq, da.actor_id, da.actor_label, da.action_type, da.summary,
             da.entity_keys, da.target_group_ids, da.undone, da.undone_by_admin, da.created_at,
             a.name as actor_name
      FROM draft_actions da
      LEFT JOIN accounts a ON a.id = da.actor_id
      ORDER BY da.seq ASC
    `);

    return rows.map(mapDraftActionMetaRow);
  });
}

export async function getLatestHeartbeat(db: DbQueryClient): Promise<RouterHeartbeat | null> {
  return cachedRead(db, 'heartbeat', 'heartbeat:latest', SERVER_CACHE_TTL.telemetryMs, async () => {
    const row = await db.queryOne<Record<string, unknown>>(
      'SELECT * FROM router_heartbeats ORDER BY created_at DESC LIMIT 1'
    );
    if (!row) return null;
    return {
      id: String(row.id),
      uptime: Number(row.uptime),
      openwrtVersion: String(row.openwrt_version),
      configVersion: Number(row.config_version),
      cpuUsage: Number(row.cpu_usage),
      memoryUsage: Number(row.memory_usage),
      diskFree: Number(row.disk_free),
      wanStatus: String(row.wan_status),
      clientCount: Number(row.client_count),
      lastError: row.last_error ? String(row.last_error) : null,
      createdAt: toIsoString(row.created_at),
    };
  });
}

export async function listSyncLogs(db: DbQueryClient, limit = 50): Promise<RouterSyncLog[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 100) : 50;
  return cachedRead(
    db,
    'syncLogs',
    `synclogs:list:${safeLimit}`,
    SERVER_CACHE_TTL.telemetryMs,
    async () => {
      const rows = await db.queryAll<Record<string, unknown>>(
        'SELECT * FROM router_sync_logs ORDER BY created_at DESC LIMIT ?',
        [safeLimit]
      );
      return rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        status: String(r.status) as SyncStatus,
        error: r.error ? String(r.error) : null,
        createdAt: toIsoString(r.created_at),
      }));
    }
  );
}

export async function listSyncLogsPage(
  db: DbQueryClient,
  options: { limit?: number; offset?: number } = {}
): Promise<{ items: RouterSyncLog[]; total: number }> {
  const rawLimit = options.limit ?? 10;
  const rawOffset = options.offset ?? 0;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 10;
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;

  const totalRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM router_sync_logs'
  );
  const rows = await db.queryAll<Record<string, unknown>>(
    'SELECT * FROM router_sync_logs ORDER BY created_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );

  return {
    total: Number(totalRow?.cnt ?? 0),
    items: rows.map((r) => ({
      id: String(r.id),
      version: Number(r.version),
      status: String(r.status) as SyncStatus,
      error: r.error ? String(r.error) : null,
      createdAt: toIsoString(r.created_at),
    })),
  };
}

export async function writeAuditLog(
  db: DbQueryClient,
  actor: string | { id: string | null; name?: string | null; email?: string | null },
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown>
): Promise<void> {
  return writeAuditLogsBatch(db, actor, [{ action, targetType, targetId, details }]);
}

export async function writeAuditLogsBatch(
  db: DbQueryClient,
  actor: string | { id: string | null; name?: string | null; email?: string | null },
  entries: Array<{
    action: string;
    targetType: string;
    targetId: string | null;
    details: Record<string, unknown>;
  }>
): Promise<void> {
  if (entries.length === 0) return;
  const actorId = typeof actor === 'string' ? actor : actor.id;
  const actorLabel = typeof actor === 'string' ? null : formatActorLabel(actor);
  const createdAt = new Date().toISOString();

  for (let offset = 0; offset < entries.length; offset += 500) {
    const batch = entries.slice(offset, offset + 500);
    const params: SqlParam[] = [];
    for (const entry of batch) {
      params.push(
        newId('aud'),
        actorId,
        actorLabel,
        entry.action,
        entry.targetType,
        entry.targetId,
        JSON.stringify(entry.details),
        createdAt
      );
    }
    await db.execute(
      `INSERT INTO audit_logs (id, actor_id, actor_label, action, target_type, target_id, details, created_at)
       VALUES ${buildMultiRowValues(batch.length, 8)}`,
      params
    );
  }
}

export async function listAuditLogs(
  db: DbQueryClient,
  options: { limit?: number; offset?: number; targetType?: string; search?: string; actorId?: string } = {}
): Promise<{ items: AuditLog[]; total: number }> {
  const rawLimit = options.limit ?? 10;
  const rawOffset = options.offset ?? 0;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 10;
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;
  const targetType = options.targetType && options.targetType !== 'ALL' ? options.targetType : 'ALL';
  const search = options.search?.trim() ?? '';
  const actorId = options.actorId?.trim() || null;

  const runQuery = async (): Promise<{ items: AuditLog[]; total: number }> => {
    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (actorId) {
      conditions.push('al.actor_id = ?');
      params.push(actorId);
    }
    if (targetType !== 'ALL') {
      conditions.push('al.target_type = ?');
      params.push(targetType);
    }
    if (search) {
      const q = `%${search.toLowerCase()}%`;
      conditions.push(
        `(LOWER(al.action) LIKE ? OR LOWER(CAST(al.details AS TEXT)) LIKE ? OR LOWER(COALESCE(a.name, '')) LIKE ? OR LOWER(COALESCE(a.email, '')) LIKE ? OR LOWER(COALESCE(al.actor_label, '')) LIKE ?)`
      );
      params.push(q, q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [totalRow, rows] = await Promise.all([
      db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) as cnt FROM audit_logs al LEFT JOIN accounts a ON a.id = al.actor_id ${where}`,
        params
      ),
      db.queryAll<Record<string, unknown>>(
        `SELECT al.*, a.name as actor_name, a.email as actor_email
         FROM audit_logs al
         LEFT JOIN accounts a ON a.id = al.actor_id
         ${where}
         ORDER BY al.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
    ]);

    return {
      total: Number(totalRow?.cnt ?? 0),
      items: rows.map((r) => {
        const label = r.actor_label ? String(r.actor_label) : null;
        return {
          id: String(r.id),
          actorId: r.actor_id ? String(r.actor_id) : null,
          actorName: r.actor_name ? String(r.actor_name) : label ?? undefined,
          actorEmail: r.actor_email ? String(r.actor_email) : undefined,
          actorLabel: label,
          action: String(r.action),
          targetType: String(r.target_type),
          targetId: r.target_id ? String(r.target_id) : null,
          details: parseJsonRecord(r.details),
          createdAt: toIsoString(r.created_at),
        };
      }),
    };
  };

  if (offset === 0 && targetType === 'ALL' && !search && limit <= 20) {
    return cachedRead(
      db,
      'auditLogs',
      `auditlogs:recent:${limit}:${actorId ?? 'all'}`,
      SERVER_CACHE_TTL.telemetryMs,
      runQuery
    );
  }

  return runQuery();
}

export async function deleteAccountPreservingHistory(
  db: DbClient,
  actor: Account,
  target: Account
): Promise<void> {
  const snapshotLabel = formatActorLabel(target);
  await db.transaction(async (tx) => {
    await tx.execute(
      `UPDATE audit_logs
       SET actor_label = COALESCE(actor_label, ?), actor_id = NULL
       WHERE actor_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute(
      `UPDATE draft_actions
       SET actor_label = COALESCE(actor_label, ?), actor_id = NULL
       WHERE actor_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute(
      `UPDATE published_configs
       SET published_by_label = COALESCE(published_by_label, ?), published_by_id = NULL
       WHERE published_by_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [target.id]);
    await tx.execute('DELETE FROM accounts WHERE id = ?', [target.id]);
    await writeAuditLog(tx, actor, 'account.delete', 'Account', target.id, {
      email: target.email,
      name: target.name,
      role: target.role,
    });
  });
}
