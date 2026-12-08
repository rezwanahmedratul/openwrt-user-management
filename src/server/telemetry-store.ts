import type {
  AuditLog,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSyncLog,
  SyncStatus,
} from '../lib/types.js';
import {
  cachedRead,
  invalidateAuditLogCache,
  invalidateTelemetryCache,
  SERVER_CACHE_TTL,
} from './cache.js';
import {
  buildMultiRowValues,
  type DbClient,
  type DbQueryClient,
  formatActorLabel,
  newId,
  parseJsonRecord,
  type SqlParam,
  toIsoString,
} from './db.js';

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

export async function recordRouterSyncStatus(
  db: DbQueryClient,
  input: { version: number; status: SyncStatus; error: string | null }
): Promise<string> {
  const id = newId('sync');
  await db.execute(
    `INSERT INTO router_sync_logs (id, version, status, error, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, input.version, input.status, input.error, new Date().toISOString()]
  );
  invalidateTelemetryCache(db, ['syncLogs']);
  return id;
}

export async function recordRouterHeartbeat(
  db: DbQueryClient,
  input: {
    uptime: number;
    openwrtVersion: string;
    configVersion: number;
    cpuUsage: number;
    memoryUsage: number;
    diskFree: number;
    wanStatus: string;
    clientCount: number;
    lastError: string | null;
  }
): Promise<string> {
  const id = newId('hb');
  await db.execute(
    `INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.uptime,
      input.openwrtVersion,
      input.configVersion,
      input.cpuUsage,
      input.memoryUsage,
      input.diskFree,
      input.wanStatus,
      input.clientCount,
      input.lastError,
      new Date().toISOString(),
    ]
  );
  invalidateTelemetryCache(db, ['heartbeat']);
  return id;
}

export async function simulateRouterSync(
  db: DbClient,
  actor: { id: string | null; name?: string | null; email?: string | null },
  latest: PublishedConfigMeta,
  allowedDevices: number,
  prevHb: RouterHeartbeat | null
): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO router_sync_logs (id, version, status, error, created_at)
       VALUES (?, ?, 'applied', NULL, ?)`,
      [newId('sync'), latest.version, now]
    );
    await tx.execute(
      `INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'online', ?, NULL, ?)`,
      [
        newId('hb'),
        (prevHb?.uptime ?? 1578000) + 300,
        prevHb?.openwrtVersion ?? 'OpenWrt 23.05.5 r24106-10cc5fcd00',
        latest.version,
        0.16,
        35.1,
        19440,
        allowedDevices,
        now,
      ]
    );
    await writeAuditLog(tx, actor, 'router.sync_applied', 'RouterSyncLog', null, {
      version: latest.version,
      status: 'applied',
    });
    invalidateTelemetryCache(tx, ['heartbeat', 'syncLogs']);
  });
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
  invalidateAuditLogCache(db);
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
