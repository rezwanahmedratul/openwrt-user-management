import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  computeConfigHash,
  generateEthers,
  generateFirewall,
} from '../lib/config-generator';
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

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath =
    dbPath ?? process.env.OPENWRT_DB_PATH ?? path.resolve(process.cwd(), 'data', 'openwrt.db');

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      firebase_uid TEXT UNIQUE,
      name TEXT NOT NULL,
      avatar_url TEXT,
      role TEXT NOT NULL DEFAULT 'MEMBER',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      start_date TEXT,
      stop_date TEXT,
      start_time TEXT,
      stop_time TEXT,
      weekdays TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_permissions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      permission TEXT NOT NULL DEFAULT 'VIEW',
      UNIQUE(account_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      mac TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1,
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS router_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      base_firewall_template TEXT NOT NULL,
      allow_all_mode INTEGER NOT NULL DEFAULT 0,
      has_unpublished_changes INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS draft_actions (
      id TEXT PRIMARY KEY,
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      inverse_payload TEXT NOT NULL,
      forward_payload TEXT NOT NULL,
      undone INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `.replace(
    'id TEXT PRIMARY KEY,\n      seq INTEGER PRIMARY KEY AUTOINCREMENT,',
    'seq INTEGER PRIMARY KEY AUTOINCREMENT,\n      id TEXT NOT NULL UNIQUE,'
  ));

  db.exec(`
    CREATE TABLE IF NOT EXISTS published_configs (
      version INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      hash TEXT NOT NULL,
      firewall_text TEXT NOT NULL,
      ethers_text TEXT NOT NULL,
      published_by_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS router_sync_logs (
      id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS router_heartbeats (
      id TEXT PRIMARY KEY,
      uptime INTEGER NOT NULL,
      openwrt_version TEXT NOT NULL,
      config_version INTEGER NOT NULL,
      cpu_usage REAL NOT NULL,
      memory_usage REAL NOT NULL,
      disk_free INTEGER NOT NULL,
      wan_status TEXT NOT NULL,
      client_count INTEGER NOT NULL,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  seedInitialData(db);
  return db;
}

function seedInitialData(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM accounts').get() as { cnt: number };
  if (countRow.cnt > 0) {
    ensureBootstrapAdmin(db);
    return;
  }

  const now = new Date();
  const iso = (offsetMinutes: number) =>
    new Date(now.getTime() - offsetMinutes * 60_000).toISOString();

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@openwrt.local').trim().toLowerCase();
  const adminId = 'acc_admin_primary';
  const managerId = 'acc_member_manager';
  const viewerId = 'acc_member_viewer';

  const insertAccount = db.prepare(`
    INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAccount.run(adminId, adminEmail, null, 'Rezwan Ahmed', null, 'ADMIN', 'ACTIVE', iso(4320), iso(60));
  insertAccount.run(managerId, 'sadia@home.local', null, 'Sadia Rahman', null, 'MEMBER', 'ACTIVE', iso(2880), iso(120));
  insertAccount.run(viewerId, 'tariq@home.local', null, 'Tariq Hasan', null, 'MEMBER', 'ACTIVE', iso(1440), iso(180));

  const gFamily = 'grp_family';
  const gHomelab = 'grp_homelab';
  const gKids = 'grp_kids';
  const gGuest = 'grp_guest';

  const insertGroup = db.prepare(`
    INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertGroup.run(gFamily, 'Family Devices', 'Primary household laptops and phones', 1, null, null, null, null, '', iso(4000), iso(90));
  insertGroup.run(gHomelab, 'Home Lab', 'Proxmox cluster, build runners, and internal nodes', 1, null, null, null, null, '', iso(4000), iso(90));
  insertGroup.run(gKids, 'Kids Tablets', 'Weekday homework and evening screen schedule', 1, null, null, '07:30', '20:30', 'Mon,Tue,Wed,Thu,Fri', iso(3200), iso(45));
  insertGroup.run(gGuest, 'Guest IoT', 'Smart speakers and temporary guest hardware', 0, null, null, null, null, '', iso(2400), iso(30));

  const insertPerm = db.prepare(`
    INSERT INTO group_permissions (id, account_id, group_id, permission)
    VALUES (?, ?, ?, ?)
  `);
  insertPerm.run('gp_1', managerId, gFamily, 'MANAGE');
  insertPerm.run('gp_2', managerId, gKids, 'MANAGE');
  insertPerm.run('gp_3', managerId, gGuest, 'VIEW');
  insertPerm.run('gp_4', viewerId, gFamily, 'VIEW');
  insertPerm.run('gp_5', viewerId, gKids, 'VIEW');

  const insertDevice = db.prepare(`
    INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const seedDevices: Array<[string, string, string, number, string | null, number]> = [
    ['dev_01', 'E4:C7:67:52:6A:7F', 'Ratul_Laptop', 1, gFamily, 3800],
    ['dev_02', '6C:00:6B:25:5B:B3', 'Ratul_Phone', 1, gFamily, 3700],
    ['dev_03', '2C:BE:EE:18:A4:56', 'Sadia_Phone', 1, gFamily, 3600],
    ['dev_04', 'FC:AA:14:6A:51:E0', 'Proxmox', 1, gHomelab, 3500],
    ['dev_05', 'BC:24:11:05:3B:42', 'Production_Server', 1, gHomelab, 3400],
    ['dev_06', 'BC:24:11:12:DF:A3', 'Docker_Host', 1, gHomelab, 3300],
    ['dev_07', 'BC:24:11:43:38:E2', 'Build_Server', 0, gHomelab, 3200],
    ['dev_08', 'C8:9B:D7:F6:B6:77', 'Kids_iPad', 1, gKids, 2600],
    ['dev_09', '18:4E:CB:5E:24:CD', 'Study_Chromebook', 1, gKids, 2500],
    ['dev_10', '28:56:2F:4A:22:58', 'Esp32_Repeater', 0, gGuest, 2200],
    ['dev_11', '28:87:BA:A1:AA:48', 'Archer_C6', 1, null, 2000],
  ];

  for (const [id, mac, name, enabled, groupId, offset] of seedDevices) {
    insertDevice.run(id, mac, name, enabled, groupId, iso(offset), iso(offset));
  }

  db.prepare(`
    INSERT INTO router_settings (id, base_firewall_template, allow_all_mode, has_unpublished_changes, updated_at)
    VALUES (1, ?, 0, 0, ?)
  `).run(DEFAULT_BASE_FIREWALL_TEMPLATE, iso(60));

  const groups = listAllGroups(db);
  const devices = listAllDevices(db);
  const firewallText = generateFirewall({
    baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
    groups,
    devices,
    allowAllMode: false,
  });
  const ethersText = generateEthers(devices);
  const hash = computeConfigHash(firewallText, ethersText);

  db.prepare(`
    INSERT INTO published_configs (id, hash, firewall_text, ethers_text, published_by_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('pub_initial', hash, firewallText, ethersText, adminId, iso(65));

  const insertSync = db.prepare(`
    INSERT INTO router_sync_logs (id, version, status, error, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertSync.run('sync_1', 1, 'applied', null, iso(60));

  db.prepare(`
    INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('hb_1', 1578240, 'OpenWrt 23.05.5 r24106-10cc5fcd00', 1, 0.14, 34.2, 19480, 'online', 9, null, iso(2));

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run('aud_1', adminId, 'group.schedule_update', 'Group', gKids, JSON.stringify({ name: 'Kids Tablets', startTime: '07:30', stopTime: '20:30', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }), iso(140));
  insertAudit.run('aud_2', managerId, 'device.toggle', 'Device', 'dev_09', JSON.stringify({ name: 'Study_Chromebook', enabled: true }), iso(95));
  insertAudit.run('aud_3', adminId, 'config.publish', 'PublishedConfig', 'pub_initial', JSON.stringify({ version: 1, hash: hash.slice(0, 12) }), iso(65));
}

function ensureBootstrapAdmin(db: DatabaseSync): void {
  const envAdmin = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!envAdmin) return;
  const existing = db.prepare('SELECT id FROM accounts WHERE email = ?').get(envAdmin) as { id: string } | undefined;
  if (!existing) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
      VALUES (?, ?, NULL, ?, NULL, 'ADMIN', 'ACTIVE', ?, ?)
    `).run(newId('acc'), envAdmin, envAdmin.split('@')[0], now, now);
  }
}

export function getAccountWithPermissions(db: DatabaseSync, id: string): Account | null {
  const row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapAccountRow(db, row);
}

export function getAccountByEmail(db: DatabaseSync, email: string): Account | null {
  const normalized = email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM accounts WHERE LOWER(email) = ?').get(normalized) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapAccountRow(db, row);
}

export function listAllAccounts(db: DatabaseSync): Account[] {
  const rows = db.prepare('SELECT * FROM accounts ORDER BY role ASC, created_at ASC').all() as Record<string, unknown>[];
  return rows.map((r) => mapAccountRow(db, r));
}

function mapAccountRow(db: DatabaseSync, row: Record<string, unknown>): Account {
  const permRows = db.prepare(`
    SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
    FROM group_permissions gp
    LEFT JOIN groups g ON g.id = gp.group_id
    WHERE gp.account_id = ?
    ORDER BY g.name ASC
  `).all(String(row.id)) as Record<string, unknown>[];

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
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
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
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deviceCount: row.device_count !== undefined ? Number(row.device_count) : undefined,
    allowedCount: row.allowed_count !== undefined ? Number(row.allowed_count) : undefined,
  };
}

export function listAllGroups(db: DatabaseSync): Group[] {
  const rows = db.prepare(`
    SELECT g.*,
      COUNT(d.id) as device_count,
      SUM(CASE WHEN d.enabled = 1 THEN 1 ELSE 0 END) as allowed_count
    FROM groups g
    LEFT JOIN devices d ON d.group_id = g.id
    GROUP BY g.id
    ORDER BY LOWER(g.name) ASC
  `).all() as Record<string, unknown>[];
  return rows.map(mapGroupRow);
}

export function getGroupById(db: DatabaseSync, id: string): Group | null {
  const row = db.prepare(`
    SELECT g.*,
      COUNT(d.id) as device_count,
      SUM(CASE WHEN d.enabled = 1 THEN 1 ELSE 0 END) as allowed_count
    FROM groups g
    LEFT JOIN devices d ON d.group_id = g.id
    WHERE g.id = ?
    GROUP BY g.id
  `).get(id) as Record<string, unknown> | undefined;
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
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAllDevices(db: DatabaseSync): Device[] {
  const rows = db.prepare(`
    SELECT d.*, g.name as group_name
    FROM devices d
    LEFT JOIN groups g ON g.id = d.group_id
    ORDER BY LOWER(d.name) ASC, d.mac ASC
  `).all() as Record<string, unknown>[];
  return rows.map(mapDeviceRow);
}

export function getDeviceById(db: DatabaseSync, id: string): Device | null {
  const row = db.prepare(`
    SELECT d.*, g.name as group_name
    FROM devices d
    LEFT JOIN groups g ON g.id = d.group_id
    WHERE d.id = ?
  `).get(id) as Record<string, unknown> | undefined;
  return row ? mapDeviceRow(row) : null;
}

export function getRouterSettings(db: DatabaseSync): RouterSettings {
  const row = db.prepare('SELECT * FROM router_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    id: Number(row.id),
    baseFirewallTemplate: String(row.base_firewall_template),
    allowAllMode: Boolean(row.allow_all_mode),
    hasUnpublishedChanges: Boolean(row.has_unpublished_changes),
    updatedAt: String(row.updated_at),
  };
}

export function getLatestPublishedConfig(db: DatabaseSync): PublishedConfig | null {
  const row = db.prepare(`
    SELECT p.*, a.name as published_by_name
    FROM published_configs p
    LEFT JOIN accounts a ON a.id = p.published_by_id
    ORDER BY p.version DESC
    LIMIT 1
  `).get() as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    version: Number(row.version),
    hash: String(row.hash),
    firewallText: String(row.firewall_text),
    ethersText: String(row.ethers_text),
    publishedById: String(row.published_by_id),
    publishedByName: row.published_by_name ? String(row.published_by_name) : undefined,
    createdAt: String(row.created_at),
  };
}

export function listDraftActions(db: DatabaseSync): DraftAction[] {
  const rows = db.prepare(`
    SELECT da.*, a.name as actor_name
    FROM draft_actions da
    LEFT JOIN accounts a ON a.id = da.actor_id
    ORDER BY da.seq ASC
  `).all() as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    seq: Number(r.seq),
    actorId: String(r.actor_id),
    actorName: r.actor_name ? String(r.actor_name) : undefined,
    actionType: String(r.action_type),
    summary: String(r.summary),
    inversePayload: JSON.parse(String(r.inverse_payload)) as Record<string, unknown>,
    forwardPayload: JSON.parse(String(r.forward_payload)) as Record<string, unknown>,
    undone: Boolean(r.undone),
    createdAt: String(r.created_at),
  }));
}

export function getLatestHeartbeat(db: DatabaseSync): RouterHeartbeat | null {
  const row = db.prepare('SELECT * FROM router_heartbeats ORDER BY created_at DESC LIMIT 1').get() as Record<string, unknown> | undefined;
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
    createdAt: String(row.created_at),
  };
}

export function listSyncLogs(db: DatabaseSync, limit = 50): RouterSyncLog[] {
  const rows = db.prepare('SELECT * FROM router_sync_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    version: Number(r.version),
    status: String(r.status) as SyncStatus,
    error: r.error ? String(r.error) : null,
    createdAt: String(r.created_at),
  }));
}

export function writeAuditLog(
  db: DatabaseSync,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown>
): void {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('aud'), actorId, action, targetType, targetId, JSON.stringify(details), new Date().toISOString());
}

export function listAuditLogs(
  db: DatabaseSync,
  options: { limit?: number; offset?: number; targetType?: string; search?: string } = {}
): { items: AuditLog[]; total: number } {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (options.targetType && options.targetType !== 'ALL') {
    conditions.push('al.target_type = ?');
    params.push(options.targetType);
  }
  if (options.search && options.search.trim()) {
    const q = `%${options.search.trim().toLowerCase()}%`;
    conditions.push('(LOWER(al.action) LIKE ? OR LOWER(al.details) LIKE ? OR LOWER(a.name) LIKE ? OR LOWER(a.email) LIKE ?)');
    params.push(q, q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM audit_logs al LEFT JOIN accounts a ON a.id = al.actor_id ${where}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(`
      SELECT al.*, a.name as actor_name, a.email as actor_email
      FROM audit_logs al
      LEFT JOIN accounts a ON a.id = al.actor_id
      ${where}
      ORDER BY al.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as Record<string, unknown>[];

  return {
    total: Number(totalRow.cnt),
    items: rows.map((r) => ({
      id: String(r.id),
      actorId: String(r.actor_id),
      actorName: r.actor_name ? String(r.actor_name) : undefined,
      actorEmail: r.actor_email ? String(r.actor_email) : undefined,
      action: String(r.action),
      targetType: String(r.target_type),
      targetId: r.target_id ? String(r.target_id) : null,
      details: JSON.parse(String(r.details || '{}')) as Record<string, unknown>,
      createdAt: String(r.created_at),
    })),
  };
}
