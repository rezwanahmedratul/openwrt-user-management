import { computeConfigHash } from '../lib/config-generator.js';
import type {
  AccountRole,
  Device,
  Group,
  PublishedConfig,
  PublishedConfigMeta,
  RouterSettings,
  Weekday,
} from '../lib/types.js';
import {
  cachedRead,
  getCachedValue,
  getPublishedBodyFromCache,
  SERVER_CACHE_TTL,
  setPublishedBodyCache,
} from './cache.js';
import {
  type DbClient,
  type DbQueryClient,
  parseSnapshotJson,
  toIsoString,
} from './db.js';

export function normalizeFirewallForHash(
  firewallText: string,
  ethersText: string,
  expectedHash: string
): string {
  if (!firewallText || firewallText.endsWith('\n')) return firewallText;
  if (computeConfigHash(firewallText, ethersText) === expectedHash) return firewallText;
  const withNewline = `${firewallText}\n`;
  if (computeConfigHash(withNewline, ethersText) === expectedHash) return withNewline;
  return firewallText;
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
    deviceCount: row.device_count !== undefined ? Number(row.device_count) : undefined,
    allowedCount: row.allowed_count !== undefined ? Number(row.allowed_count) : undefined,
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

export async function getPublishedFileForRouter(
  db: DbClient,
  options: {
    kind: 'firewall' | 'ethers';
    versionParam: string | null;
    expireDue: () => Promise<boolean>;
  }
): Promise<
  | { ok: true; text: string; filename: 'firewall' | 'ethers' }
  | { ok: false; status: 400 | 404; error: string }
> {
  let targetConfig: PublishedConfig | null = null;
  if (options.versionParam !== null) {
    const verNum = Number(options.versionParam);
    if (!Number.isInteger(verNum) || verNum <= 0 || verNum > 2_147_483_647) {
      return { ok: false, status: 400, error: 'Invalid config version' };
    }
    targetConfig = await getPublishedConfigByVersion(db, verNum);
  } else {
    await options.expireDue();
    targetConfig = await getLatestPublishedConfig(db, { bypassMetaCache: true });
  }
  if (!targetConfig) {
    return { ok: false, status: 404, error: 'No published config available' };
  }
  return {
    ok: true,
    text: options.kind === 'firewall' ? targetConfig.firewallText : targetConfig.ethersText,
    filename: options.kind,
  };
}
