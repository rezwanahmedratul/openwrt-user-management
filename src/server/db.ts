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
  RouterHeartbeat,
  RouterSettings,
  RouterSyncLog,
  SyncStatus,
  Weekday,
} from '../lib/types';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from './default-template';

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

function makePgRunner(executor: { query: Pool['query'] }): DbQueryClient {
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
  ssl: false | { rejectUnauthorized: boolean };
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  allowExitOnIdle: boolean;
  query_timeout: number;
  statement_timeout: number;
} {
  const serverless = options?.serverless ?? isServerlessRuntime();
  let isLocal = false;
  let sslDisabled = false;
  let cleanUrl = connectionString;

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    sslDisabled = sslMode === 'disable';

    // Let the explicit ssl option handle Supabase / cloud certificates cleanly
    if (parsed.searchParams.has('sslmode') && !sslDisabled) {
      parsed.searchParams.delete('sslmode');
      cleanUrl = parsed.toString();
    }
  } catch {
    // Keep raw connectionString if URL parsing fails
  }

  return {
    connectionString: cleanUrl,
    ssl: isLocal || sslDisabled ? false : { rejectUnauthorized: false },
    max: serverless ? 5 : 10,
    idleTimeoutMillis: serverless ? 5_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: serverless,
    query_timeout: 15_000,
    statement_timeout: 15_000,
  };
}

function createPostgresClient(pool: Pool): DbClient {
  const rootRunner = makePgRunner(pool);

  return {
    ...rootRunner,
    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const client: PoolClient = await pool.connect();
      const txRunner = makePgRunner(client);
      try {
        await client.query('BEGIN');
        const result = await fn(txRunner);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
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
    await client.queryOne('SELECT 1 AS ok');
    const tableCheck = await client.queryOne<{ exists: string | null }>(
      "SELECT to_regclass('public.accounts') AS exists"
    );
    if (!tableCheck?.exists) {
      throw new Error(
        'PostgreSQL connected, but schema tables are missing. Run supabase/migrations/0001_initial_schema.sql in the Supabase SQL Editor first.'
      );
    }

    await ensureBootstrapAdmin(client);
    await ensureRouterSettingsRow(client);
    console.log('Connected to PostgreSQL database');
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

async function ensureBootstrapAdmin(db: DbQueryClient): Promise<void> {
  const candidates = [
    process.env.ADMIN_EMAIL?.trim().toLowerCase(),
    'rezwanahmedratul007@gmail.com',
    'internetopenwrt@gmail.com',
  ].filter((v): v is string => Boolean(v));

  for (const email of [...new Set(candidates)]) {
    const existing = await db.queryOne<{ id: string; role: string; status: string }>(
      'SELECT id, role, status FROM accounts WHERE LOWER(email) = ?',
      [email]
    );
    const now = new Date().toISOString();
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

export async function getAccountWithPermissions(
  db: DbQueryClient,
  id: string
): Promise<Account | null> {
  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM accounts WHERE id = ?',
    [id]
  );
  if (!row) return null;
  return mapAccountRow(db, row);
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

export async function listAllAccounts(db: DbQueryClient): Promise<Account[]> {
  const rows = await db.queryAll<Record<string, unknown>>(
    "SELECT * FROM accounts ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, created_at ASC"
  );
  return Promise.all(rows.map((r) => mapAccountRow(db, r)));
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

  const groupPermissions: GroupPermission[] = permRows.map((p) => ({
    id: String(p.id),
    accountId: String(p.account_id),
    groupId: String(p.group_id),
    groupName: p.group_name ? String(p.group_name) : undefined,
    permission: String(p.permission) as PermissionLevel,
  }));

  return {
    id: String(row.id),
    email: String(row.email),
    firebaseUid: row.firebase_uid ? String(row.firebase_uid) : null,
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    groupPermissions,
  };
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
}

export async function getGroupById(db: DbQueryClient, id: string): Promise<Group | null> {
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
  const rows = await db.queryAll<Record<string, unknown>>(`
    SELECT d.*, g.name as group_name
    FROM devices d
    LEFT JOIN groups g ON g.id = d.group_id
    ORDER BY LOWER(d.name) ASC, d.mac ASC
  `);
  return rows.map(mapDeviceRow);
}

export async function getDeviceById(db: DbQueryClient, id: string): Promise<Device | null> {
  const row = await db.queryOne<Record<string, unknown>>(
    `SELECT d.*, g.name as group_name
     FROM devices d
     LEFT JOIN groups g ON g.id = d.group_id
     WHERE d.id = ?`,
    [id]
  );
  return row ? mapDeviceRow(row) : null;
}

export async function getRouterSettings(db: DbQueryClient): Promise<RouterSettings> {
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
    hasUnpublishedChanges: Boolean(row.has_unpublished_changes),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function getLatestPublishedConfig(
  db: DbQueryClient
): Promise<PublishedConfig | null> {
  const row = await db.queryOne<Record<string, unknown>>(`
    SELECT p.*, a.name as published_by_name
    FROM published_configs p
    LEFT JOIN accounts a ON a.id = p.published_by_id
    ORDER BY p.version DESC
    LIMIT 1
  `);

  if (!row) return null;
  return {
    id: String(row.id),
    version: Number(row.version),
    hash: String(row.hash),
    firewallText: String(row.firewall_text),
    ethersText: String(row.ethers_text),
    publishedById: String(row.published_by_id),
    publishedByName: row.published_by_name ? String(row.published_by_name) : undefined,
    createdAt: toIsoString(row.created_at),
  };
}

export async function listDraftActions(db: DbQueryClient): Promise<DraftAction[]> {
  const rows = await db.queryAll<Record<string, unknown>>(`
    SELECT da.*, a.name as actor_name
    FROM draft_actions da
    LEFT JOIN accounts a ON a.id = da.actor_id
    ORDER BY da.seq ASC
  `);

  return rows.map((r) => ({
    id: String(r.id),
    seq: Number(r.seq),
    actorId: String(r.actor_id),
    actorName: r.actor_name ? String(r.actor_name) : undefined,
    actionType: String(r.action_type),
    summary: String(r.summary),
    inversePayload: parseJsonRecord(r.inverse_payload),
    forwardPayload: parseJsonRecord(r.forward_payload),
    undone: Boolean(r.undone),
    createdAt: toIsoString(r.created_at),
  }));
}

export async function getLatestHeartbeat(db: DbQueryClient): Promise<RouterHeartbeat | null> {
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
}

export async function listSyncLogs(db: DbQueryClient, limit = 50): Promise<RouterSyncLog[]> {
  const rows = await db.queryAll<Record<string, unknown>>(
    'SELECT * FROM router_sync_logs ORDER BY created_at DESC LIMIT ?',
    [limit]
  );
  return rows.map((r) => ({
    id: String(r.id),
    version: Number(r.version),
    status: String(r.status) as SyncStatus,
    error: r.error ? String(r.error) : null,
    createdAt: toIsoString(r.created_at),
  }));
}

export async function writeAuditLog(
  db: DbQueryClient,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown>
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId('aud'), actorId, action, targetType, targetId, JSON.stringify(details), new Date().toISOString()]
  );
}

export async function listAuditLogs(
  db: DbQueryClient,
  options: { limit?: number; offset?: number; targetType?: string; search?: string } = {}
): Promise<{ items: AuditLog[]; total: number }> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);
  const conditions: string[] = [];
  const params: SqlParam[] = [];

  if (options.targetType && options.targetType !== 'ALL') {
    conditions.push('al.target_type = ?');
    params.push(options.targetType);
  }
  if (options.search && options.search.trim()) {
    const q = `%${options.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(al.action) LIKE ? OR LOWER(CAST(al.details AS TEXT)) LIKE ? OR LOWER(a.name) LIKE ? OR LOWER(a.email) LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalRow = await db.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) as cnt FROM audit_logs al LEFT JOIN accounts a ON a.id = al.actor_id ${where}`,
    params
  );

  const rows = await db.queryAll<Record<string, unknown>>(
    `SELECT al.*, a.name as actor_name, a.email as actor_email
     FROM audit_logs al
     LEFT JOIN accounts a ON a.id = al.actor_id
     ${where}
     ORDER BY al.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    total: Number(totalRow?.cnt ?? 0),
    items: rows.map((r) => ({
      id: String(r.id),
      actorId: String(r.actor_id),
      actorName: r.actor_name ? String(r.actor_name) : undefined,
      actorEmail: r.actor_email ? String(r.actor_email) : undefined,
      action: String(r.action),
      targetType: String(r.target_type),
      targetId: r.target_id ? String(r.target_id) : null,
      details: parseJsonRecord(r.details),
      createdAt: toIsoString(r.created_at),
    })),
  };
}
