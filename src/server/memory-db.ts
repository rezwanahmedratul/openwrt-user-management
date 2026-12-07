import {
  type CacheBucket,
  clearServerCache,
  inferCacheBucketsFromSql,
  invalidateCacheBuckets,
  invalidateCacheForSql,
  markClientNonCaching,
} from './cache.js';
import type { DbClient, DbQueryClient, SqlParam } from './db.js';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from './default-template.js';
import { computeConfigHash, generateFirewall } from '../lib/config-generator.js';

interface StoreState {
  accounts: Array<Record<string, unknown>>;
  groups: Array<Record<string, unknown>>;
  group_permissions: Array<Record<string, unknown>>;
  devices: Array<Record<string, unknown>>;
  router_settings: Array<Record<string, unknown>>;
  draft_actions: Array<Record<string, unknown>>;
  published_configs: Array<Record<string, unknown>>;
  router_sync_logs: Array<Record<string, unknown>>;
  router_heartbeats: Array<Record<string, unknown>>;
  audit_logs: Array<Record<string, unknown>>;
  rate_limits: Map<string, { count: number; resetAtMs: number }>;
  seqCounter: number;
  versionCounter: number;
}

export interface InMemoryDb extends DbClient {
  queryLog: string[];
}

function cloneState(state: StoreState): StoreState {
  const rateLimits = new Map(state.rate_limits);
  const cloned = JSON.parse(
    JSON.stringify({ ...state, rate_limits: undefined })
  ) as Omit<StoreState, 'rate_limits'>;
  return { ...cloned, rate_limits: rateLimits };
}

/**
 * Pure TypeScript in-memory DbClient implementation (zero native DB dependency)
 * used as a seamless fallback when DATABASE_URL is not configured or unreachable,
 * and by unit tests.
 */
export function createInMemoryDb(): InMemoryDb {
  const queryLog: string[] = [];
  const now = new Date().toISOString();
  const initialFirewall = generateFirewall({
    baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
    groups: [],
    devices: [],
    allowAllMode: false,
  });

  let state: StoreState = {
    accounts: [
      {
        id: 'acc_admin_primary',
        email: 'admin@example.com',
        firebase_uid: null,
        name: 'OpenWrt Admin',
        avatar_url: null,
        role: 'ADMIN',
        status: 'ACTIVE',
        token_version: 1,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'acc_member_manager',
        email: 'sadia@home.local',
        firebase_uid: null,
        name: 'Sadia Rahman',
        avatar_url: null,
        role: 'MEMBER',
        status: 'ACTIVE',
        token_version: 1,
        created_at: now,
        updated_at: now,
      },
    ],
    groups: [
      {
        id: 'grp_family',
        name: 'Family Devices',
        description: '',
        enabled: true,
        start_date: null,
        stop_date: null,
        start_time: null,
        stop_time: null,
        weekdays: '',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'grp_homelab',
        name: 'Home Lab',
        description: '',
        enabled: true,
        start_date: null,
        stop_date: null,
        start_time: null,
        stop_time: null,
        weekdays: '',
        created_at: now,
        updated_at: now,
      },
    ],
    group_permissions: [
      {
        id: 'gp_1',
        account_id: 'acc_member_manager',
        group_id: 'grp_family',
        permission: 'MANAGE',
      },
    ],
    devices: [],
    router_settings: [
      {
        id: 1,
        base_firewall_template: DEFAULT_BASE_FIREWALL_TEMPLATE,
        allow_all_mode: false,
        has_unpublished_changes: false,
        updated_at: now,
      },
    ],
    draft_actions: [],
    published_configs: [
      {
        version: 1,
        id: 'pub_initial',
        hash: computeConfigHash(initialFirewall, ''),
        firewall_text: initialFirewall,
        ethers_text: '',
        snapshot_json: null,
        restored_from_version: null,
        published_by_id: 'acc_admin_primary',
        published_by_label: 'OpenWrt Admin (admin@example.com)',
        created_at: now,
      },
    ],
    router_sync_logs: [],
    router_heartbeats: [],
    audit_logs: [],
    rate_limits: new Map(),
    seqCounter: 0,
    versionCounter: 1,
  };

  const makeRunner = (
    getStore: () => StoreState,
    onExecute?: (sql: string) => void
  ): DbQueryClient => ({
    dialect: 'postgres',
    bool: (v) => v,

    async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const rows = await this.queryAll<T>(sql, params);
      return rows[0] ?? null;
    },

    async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const s = getStore();
      const norm = sql.replace(/\s+/g, ' ').trim();
      queryLog.push(norm);

      if (norm.startsWith('INSERT INTO rate_limits')) {
        const key = String(params[0] ?? '');
        const nextResetMs = new Date(String(params[1] ?? new Date().toISOString())).getTime();
        const nowMs = Date.now();
        const existing = s.rate_limits.get(key);
        if (!existing || existing.resetAtMs <= nowMs) {
          const entry = { count: 1, resetAtMs: nextResetMs };
          s.rate_limits.set(key, entry);
          return [{ count: entry.count, reset_at: new Date(entry.resetAtMs).toISOString() }] as T[];
        }
        existing.count += 1;
        return [{ count: existing.count, reset_at: new Date(existing.resetAtMs).toISOString() }] as T[];
      }
      if (norm === "SELECT COUNT(*) as cnt FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'") {
        const cnt = s.accounts.filter((a) => a.role === 'ADMIN' && a.status === 'ACTIVE').length;
        return [{ cnt }] as T[];
      }
      if (norm === 'UPDATE draft_actions SET undone = TRUE, undone_by_admin = ? WHERE id = ? AND undone = FALSE RETURNING id') {
        const item = s.draft_actions.find((d) => d.id === params[1] && !d.undone);
        if (!item) return [] as T[];
        item.undone = true;
        item.undone_by_admin = Boolean(params[0]);
        return [{ id: item.id }] as T[];
      }
      if (norm === 'UPDATE draft_actions SET undone = FALSE, undone_by_admin = FALSE WHERE id = ? AND undone = TRUE RETURNING id') {
        const item = s.draft_actions.find((d) => d.id === params[0] && Boolean(d.undone));
        if (!item) return [] as T[];
        item.undone = false;
        item.undone_by_admin = false;
        return [{ id: item.id }] as T[];
      }
      if (norm === 'SELECT * FROM accounts WHERE id = ?' || norm === 'SELECT id FROM accounts WHERE id = ?') {
        return s.accounts.filter((a) => a.id === params[0]) as T[];
      }
      if (norm.includes('FROM accounts WHERE LOWER(email) = ?')) {
        const email = String(params[0] ?? '').toLowerCase();
        return s.accounts.filter((a) => String(a.email).toLowerCase() === email) as T[];
      }
      if (norm.startsWith('SELECT * FROM accounts ORDER BY')) {
        return [...s.accounts].sort((a, b) => {
          const rA = a.role === 'ADMIN' ? 0 : 1;
          const rB = b.role === 'ADMIN' ? 0 : 1;
          if (rA !== rB) return rA - rB;
          return String(a.created_at).localeCompare(String(b.created_at));
        }) as T[];
      }
      if (norm === 'SELECT id, account_id, permission FROM group_permissions WHERE group_id = ?') {
        return s.group_permissions.filter((gp) => gp.group_id === params[0]) as T[];
      }
      if (norm.includes('FROM group_permissions gp') && norm.includes('WHERE gp.account_id = ?')) {
        const accountId = String(params[0] ?? '');
        return s.group_permissions
          .filter((gp) => gp.account_id === accountId)
          .map((gp) => ({
            ...gp,
            group_name: s.groups.find((g) => g.id === gp.group_id)?.name ?? null,
          })) as T[];
      }
      if (norm.includes('FROM group_permissions gp')) {
        return s.group_permissions.map((gp) => ({
          ...gp,
          group_name: s.groups.find((g) => g.id === gp.group_id)?.name ?? null,
        })) as T[];
      }
      if (norm.startsWith('SELECT id FROM groups WHERE id IN (')) {
        const ids = new Set(params.map(String));
        return s.groups.filter((g) => ids.has(String(g.id))).map((g) => ({ id: g.id })) as T[];
      }
      if (norm.startsWith('SELECT id FROM accounts WHERE id IN (')) {
        const ids = new Set(params.map(String));
        return s.accounts.filter((a) => ids.has(String(a.id))).map((a) => ({ id: a.id })) as T[];
      }
      if (norm.includes('FROM router_settings WHERE id = 1')) {
        return s.router_settings as T[];
      }
      if (norm.includes('FROM groups g') && norm.includes('WHERE g.id = ?')) {
        return s.groups
          .filter((g) => g.id === params[0])
          .map((g) => {
            const members = s.devices.filter((d) => d.group_id === g.id);
            return {
              ...g,
              device_count: members.length,
              allowed_count: members.filter((d) => Boolean(d.enabled)).length,
            };
          }) as T[];
      }
      if (norm.includes('FROM groups g')) {
        return s.groups.map((g) => {
          const members = s.devices.filter((d) => d.group_id === g.id);
          return {
            ...g,
            device_count: members.length,
            allowed_count: members.filter((d) => Boolean(d.enabled)).length,
          };
        }) as T[];
      }
      if (norm === 'SELECT id FROM devices WHERE group_id = ?' || norm === 'SELECT id FROM devices WHERE group_id = ? LIMIT 1') {
        const matched = s.devices.filter((d) => d.group_id === params[0]).map((d) => ({ id: d.id }));
        return (norm.includes('LIMIT 1') ? matched.slice(0, 1) : matched) as T[];
      }
      if (norm.includes('FROM devices d') && norm.includes('WHERE d.id = ?')) {
        return s.devices
          .filter((d) => d.id === params[0])
          .map((d) => ({
            ...d,
            group_name: s.groups.find((g) => g.id === d.group_id)?.name ?? null,
          })) as T[];
      }
      if (norm.includes('FROM devices d') && norm.includes('WHERE d.mac = ?')) {
        const mac = String(params[0] ?? '');
        const excludeId = params[1] ? String(params[1]) : null;
        return s.devices
          .filter((d) => d.mac === mac && (!excludeId || d.id !== excludeId))
          .map((d) => ({
            ...d,
            group_name: s.groups.find((g) => g.id === d.group_id)?.name ?? null,
          })) as T[];
      }
      if (norm.includes('FROM devices d') && norm.includes('WHERE LOWER(d.name) = LOWER(?)')) {
        const name = String(params[0] ?? '').toLowerCase();
        const excludeId = params[1] ? String(params[1]) : null;
        return s.devices
          .filter(
            (d) =>
              String(d.name).toLowerCase() === name && (!excludeId || d.id !== excludeId)
          )
          .map((d) => ({
            ...d,
            group_name: s.groups.find((g) => g.id === d.group_id)?.name ?? null,
          })) as T[];
      }
      if (norm === 'SELECT id FROM groups WHERE LOWER(name) = ?') {
        const name = String(params[0] ?? '').toLowerCase();
        return s.groups.filter((g) => String(g.name).toLowerCase() === name).map((g) => ({ id: g.id })) as T[];
      }
      if (norm === 'SELECT id FROM groups WHERE LOWER(name) = ? AND id != ?') {
        const name = String(params[0] ?? '').toLowerCase();
        const excludeId = String(params[1] ?? '');
        return s.groups
          .filter((g) => String(g.name).toLowerCase() === name && g.id !== excludeId)
          .map((g) => ({ id: g.id })) as T[];
      }
      if (norm === 'SELECT id FROM devices WHERE mac = ? AND id != ?') {
        const mac = String(params[0] ?? '');
        const excludeId = String(params[1] ?? '');
        return s.devices
          .filter((d) => d.mac === mac && d.id !== excludeId)
          .map((d) => ({ id: d.id })) as T[];
      }
      if (norm === 'SELECT id FROM devices WHERE LOWER(name) = LOWER(?) AND id != ?') {
        const name = String(params[0] ?? '').toLowerCase();
        const excludeId = String(params[1] ?? '');
        return s.devices
          .filter((d) => String(d.name).toLowerCase() === name && d.id !== excludeId)
          .map((d) => ({ id: d.id })) as T[];
      }
      if (norm.includes('FROM devices d')) {
        return s.devices.map((d) => ({
          ...d,
          group_name: s.groups.find((g) => g.id === d.group_id)?.name ?? null,
        })) as T[];
      }
      if (norm === 'SELECT firewall_text, ethers_text FROM published_configs WHERE id = ?') {
        const found = s.published_configs.find((p) => p.id === params[0]);
        return found
          ? [{ firewall_text: found.firewall_text, ethers_text: found.ethers_text } as T]
          : [];
      }
      if (norm.includes('FROM published_configs p') && norm.includes('WHERE p.version = ?')) {
        const ver = Number(params[0]);
        const found = s.published_configs.find((p) => Number(p.version) === ver);
        if (!found) return [];
        const pubBy = s.accounts.find((a) => a.id === found.published_by_id);
        return [
          {
            ...found,
            restorable: found.snapshot_json !== null && found.snapshot_json !== undefined,
            restored_from_version: found.restored_from_version ?? null,
            published_by_name: pubBy?.name ?? null,
          },
        ] as T[];
      }
      if (norm.includes('FROM published_configs p')) {
        const sorted = [...s.published_configs].sort(
          (a, b) => Number(b.version) - Number(a.version)
        );
        const rows = norm.includes('LIMIT 1') ? sorted.slice(0, 1) : sorted;
        return rows.map((item) => {
          const pubBy = s.accounts.find((a) => a.id === item.published_by_id);
          return {
            id: item.id,
            version: item.version,
            hash: item.hash,
            published_by_id: item.published_by_id,
            published_by_label: item.published_by_label ?? null,
            restorable: item.snapshot_json !== null && item.snapshot_json !== undefined,
            restored_from_version: item.restored_from_version ?? null,
            created_at: item.created_at,
            published_by_name: pubBy?.name ?? null,
          };
        }) as T[];
      }
      if (norm.includes('FROM draft_actions da')) {
        return [...s.draft_actions]
          .sort((a, b) => Number(a.seq) - Number(b.seq))
          .map((da) => ({
            ...da,
            actor_name: s.accounts.find((a) => a.id === da.actor_id)?.name ?? null,
          })) as T[];
      }
      if (norm.includes('FROM router_heartbeats')) {
        return [...s.router_heartbeats].slice(-1) as T[];
      }
      if (norm === 'SELECT COUNT(*) as cnt FROM router_sync_logs') {
        return [{ cnt: s.router_sync_logs.length }] as T[];
      }
      if (norm.includes('FROM router_sync_logs')) {
        const limit = Number(params[0] ?? 50);
        const offset = norm.includes('OFFSET ?') ? Number(params[1] ?? 0) : 0;
        return [...s.router_sync_logs].reverse().slice(offset, offset + limit) as T[];
      }
      if (norm.includes('SELECT COUNT(*) as cnt FROM audit_logs al')) {
        const rows = filterAuditLogs(s, norm, params);
        return [{ cnt: rows.length }] as T[];
      }
      if (norm.includes('FROM audit_logs al')) {
        const filterParams = params.slice(0, Math.max(0, params.length - 2));
        const limit = Number(params[params.length - 2] ?? 50);
        const offset = Number(params[params.length - 1] ?? 0);
        const rows = filterAuditLogs(s, norm, filterParams)
          .slice()
          .reverse()
          .slice(offset, offset + limit);
        return rows.map((al) => {
          const actor = s.accounts.find((a) => a.id === al.actor_id);
          return {
            ...al,
            actor_name: actor?.name ?? null,
            actor_email: actor?.email ?? null,
          };
        }) as T[];
      }

      throw new Error(`Unhandled query in memory DB: ${norm}`);
    },

    async execute(sql: string, params: SqlParam[] = []) {
      const s = getStore();
      const norm = sql.replace(/\s+/g, ' ').trim();

      if (norm.startsWith('INSERT INTO accounts')) {
        const [id, email, name, role, createdAt, updatedAt] = params;
        s.accounts.push({
          id,
          email,
          firebase_uid: null,
          name,
          avatar_url: null,
          role,
          status: 'ACTIVE',
          token_version: 1,
          created_at: createdAt,
          updated_at: updatedAt,
        });
        return;
      }
      if (norm.startsWith('UPDATE accounts SET firebase_uid = ?')) {
        const [firebaseUid, name, avatarUrl, updatedAt, id] = params;
        const acc = s.accounts.find((a) => a.id === id);
        if (acc) {
          acc.firebase_uid = firebaseUid;
          acc.name = name;
          acc.avatar_url = avatarUrl;
          acc.updated_at = updatedAt;
        }
        return;
      }
      if (norm.startsWith('UPDATE accounts SET name = ?, role = ?, status = ?, token_version =')) {
        const [name, role, status, bump, updatedAt, id] = params;
        const acc = s.accounts.find((a) => a.id === id);
        if (acc) {
          acc.name = name;
          acc.role = role;
          acc.status = status;
          if (bump) acc.token_version = Number(acc.token_version ?? 1) + 1;
          acc.updated_at = updatedAt;
        }
        return;
      }
      if (norm.startsWith('UPDATE accounts SET name = ?, role = ?, status = ?')) {
        const [name, role, status, updatedAt, id] = params;
        const acc = s.accounts.find((a) => a.id === id);
        if (acc) {
          acc.name = name;
          acc.role = role;
          acc.status = status;
          acc.updated_at = updatedAt;
        }
        return;
      }
      if (norm.startsWith('UPDATE accounts SET role =')) {
        const [updatedAt, id] = params;
        const acc = s.accounts.find((a) => a.id === id);
        if (acc) {
          acc.role = 'ADMIN';
          acc.status = 'ACTIVE';
          acc.updated_at = updatedAt;
        }
        return;
      }
      if (norm.startsWith('UPDATE accounts SET token_version =')) {
        const [updatedAt, id] = params;
        const acc = s.accounts.find((a) => a.id === id);
        if (acc) {
          acc.token_version = Number(acc.token_version ?? 1) + 1;
          acc.updated_at = updatedAt;
        }
        return;
      }
      if (norm === 'DELETE FROM accounts WHERE id = ?') {
        s.accounts = s.accounts.filter((a) => a.id !== params[0]);
        return;
      }
      if (norm.startsWith('INSERT INTO group_permissions')) {
        for (let i = 0; i < params.length; i += 4) {
          const [id, accountId, groupId, permission] = params.slice(i, i + 4);
          const exists = s.group_permissions.some(
            (gp) => gp.account_id === accountId && gp.group_id === groupId
          );
          if (!exists) {
            s.group_permissions.push({
              id,
              account_id: accountId,
              group_id: groupId,
              permission,
            });
          }
        }
        return;
      }
      if (norm === 'DELETE FROM group_permissions WHERE account_id = ?') {
        s.group_permissions = s.group_permissions.filter((gp) => gp.account_id !== params[0]);
        return;
      }
      if (norm.startsWith('INSERT INTO groups')) {
        for (let i = 0; i < params.length; i += 11) {
          const [
            id,
            name,
            description,
            enabled,
            startDate,
            stopDate,
            startTime,
            stopTime,
            weekdays,
            createdAt,
            updatedAt,
          ] = params.slice(i, i + 11);
          const idx = s.groups.findIndex((g) => g.id === id);
          const row = {
            id,
            name,
            description,
            enabled,
            start_date: startDate,
            stop_date: stopDate,
            start_time: startTime,
            stop_time: stopTime,
            weekdays,
            created_at: createdAt,
            updated_at: updatedAt,
          };
          if (idx >= 0) s.groups[idx] = row;
          else s.groups.push(row);
        }
        return;
      }
      if (norm.startsWith('UPDATE groups SET ')) {
        const whereIdx = norm.indexOf(' WHERE id = ?');
        const setClause = norm.slice('UPDATE groups SET '.length, whereIdx);
        const cols = setClause.split(',').map((part) => part.trim().split(' = ')[0]);
        const id = params[params.length - 1];
        const grp = s.groups.find((g) => g.id === id);
        if (grp) {
          cols.forEach((col, i) => {
            grp[col] = params[i];
          });
        }
        return;
      }
      if (norm === 'DELETE FROM groups WHERE id = ?' || norm.startsWith('DELETE FROM groups WHERE id IN (')) {
        const gids = new Set(params.map(String));
        s.groups = s.groups.filter((g) => !gids.has(String(g.id)));
        s.group_permissions = s.group_permissions.filter((gp) => !gids.has(String(gp.group_id)));
        for (const dev of s.devices) {
          if (gids.has(String(dev.group_id))) dev.group_id = null;
        }
        return;
      }
      if (norm.startsWith('INSERT INTO devices')) {
        for (let i = 0; i < params.length; i += 7) {
          const [id, mac, name, enabled, groupId, createdAt, updatedAt] = params.slice(i, i + 7);
          const idx = s.devices.findIndex((d) => d.id === id);
          const row = {
            id,
            mac,
            name,
            enabled,
            group_id: groupId,
            created_at: createdAt,
            updated_at: updatedAt,
          };
          if (idx >= 0) s.devices[idx] = row;
          else s.devices.push(row);
        }
        return;
      }
      if (
        norm === 'UPDATE devices SET group_id = ?, updated_at = ? WHERE id = ? AND group_id IS NULL' ||
        norm.startsWith('UPDATE devices SET group_id = ?, updated_at = ? WHERE group_id IS NULL AND id IN (')
      ) {
        const [groupId, updatedAt, ...restIds] = params;
        const targetIds = new Set(restIds.map(String));
        for (const dev of s.devices) {
          if (targetIds.has(String(dev.id)) && (dev.group_id === null || dev.group_id === undefined)) {
            dev.group_id = groupId;
            dev.updated_at = updatedAt;
          }
        }
        return;
      }
      if (norm.startsWith('UPDATE devices SET ')) {
        const whereIdx = norm.indexOf(' WHERE id = ?');
        const setClause = norm.slice('UPDATE devices SET '.length, whereIdx);
        const cols = setClause.split(',').map((part) => part.trim().split(' = ')[0]);
        const id = params[params.length - 1];
        const dev = s.devices.find((d) => d.id === id);
        if (dev) {
          cols.forEach((col, i) => {
            dev[col] = params[i];
          });
        }
        return;
      }
      if (norm === 'DELETE FROM devices') {
        s.devices = [];
        return;
      }
      if (norm.startsWith('DELETE FROM devices WHERE id = ?') || norm.startsWith('DELETE FROM devices WHERE id IN (')) {
        const ids = new Set(params.map(String));
        s.devices = s.devices.filter((d) => !ids.has(String(d.id)));
        return;
      }
      if (norm === 'DELETE FROM draft_actions WHERE id = ?') {
        s.draft_actions = s.draft_actions.filter((d) => d.id !== params[0]);
        return;
      }
      if (norm === 'DELETE FROM draft_actions WHERE undone = TRUE') {
        s.draft_actions = s.draft_actions.filter((d) => !d.undone);
        return;
      }
      if (norm === 'DELETE FROM draft_actions WHERE undone = TRUE AND actor_id = ?') {
        s.draft_actions = s.draft_actions.filter(
          (d) => !(Boolean(d.undone) && d.actor_id === params[0])
        );
        return;
      }
      if (norm === 'DELETE FROM draft_actions') {
        s.draft_actions = [];
        return;
      }
      if (norm.startsWith('INSERT INTO draft_actions')) {
        const [
          id,
          actorId,
          actorLabel,
          actionType,
          summary,
          inversePayload,
          forwardPayload,
          entityKeys,
          targetGroupIds,
          undone,
          undoneByAdmin,
          createdAt,
        ] = params;
        s.seqCounter += 1;
        s.draft_actions.push({
          seq: s.seqCounter,
          id,
          actor_id: actorId,
          actor_label: actorLabel,
          action_type: actionType,
          summary,
          inverse_payload: JSON.parse(String(inversePayload)),
          forward_payload: JSON.parse(String(forwardPayload)),
          entity_keys: JSON.parse(String(entityKeys ?? '[]')),
          target_group_ids: JSON.parse(String(targetGroupIds ?? '[]')),
          undone: Boolean(undone),
          undone_by_admin: Boolean(undoneByAdmin),
          created_at: createdAt,
        });
        return;
      }
      if (norm === 'UPDATE draft_actions SET undone = TRUE, undone_by_admin = ? WHERE id = ?') {
        const item = s.draft_actions.find((d) => d.id === params[1]);
        if (item) {
          item.undone = true;
          item.undone_by_admin = Boolean(params[0]);
        }
        return;
      }
      if (norm === 'UPDATE draft_actions SET undone = FALSE, undone_by_admin = FALSE WHERE id = ?') {
        const item = s.draft_actions.find((d) => d.id === params[0]);
        if (item) {
          item.undone = false;
          item.undone_by_admin = false;
        }
        return;
      }
      if (norm === 'UPDATE draft_actions SET undone = TRUE WHERE id = ?') {
        const item = s.draft_actions.find((d) => d.id === params[0]);
        if (item) item.undone = true;
        return;
      }
      if (norm === 'UPDATE draft_actions SET undone = FALSE WHERE id = ?') {
        const item = s.draft_actions.find((d) => d.id === params[0]);
        if (item) item.undone = false;
        return;
      }
      if (norm.startsWith('UPDATE audit_logs SET actor_label = COALESCE(actor_label, ?), actor_id = NULL WHERE actor_id = ?')) {
        const [label, targetId] = params;
        for (const al of s.audit_logs) {
          if (al.actor_id === targetId) {
            al.actor_label = al.actor_label ?? label;
            al.actor_id = null;
          }
        }
        return;
      }
      if (norm.startsWith('UPDATE draft_actions SET actor_label = COALESCE(actor_label, ?), actor_id = NULL WHERE actor_id = ?')) {
        const [label, targetId] = params;
        for (const da of s.draft_actions) {
          if (da.actor_id === targetId) {
            da.actor_label = da.actor_label ?? label;
            da.actor_id = null;
          }
        }
        return;
      }
      if (norm.startsWith('UPDATE published_configs SET published_by_label = COALESCE(published_by_label, ?), published_by_id = NULL WHERE published_by_id = ?')) {
        const [label, targetId] = params;
        for (const pc of s.published_configs) {
          if (pc.published_by_id === targetId) {
            pc.published_by_label = pc.published_by_label ?? label;
            pc.published_by_id = null;
          }
        }
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET has_unpublished_changes = ?')) {
        s.router_settings[0].has_unpublished_changes = Boolean(params[0]);
        s.router_settings[0].updated_at = params[1];
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET has_unpublished_changes = FALSE')) {
        s.router_settings[0].has_unpublished_changes = false;
        s.router_settings[0].updated_at = params[0];
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET allow_all_mode = ?')) {
        s.router_settings[0].allow_all_mode = Boolean(params[0]);
        if (params[1]) s.router_settings[0].updated_at = params[1];
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET base_firewall_template = ?, allow_all_mode = ?, has_unpublished_changes = FALSE')) {
        s.router_settings[0].base_firewall_template = String(params[0]);
        s.router_settings[0].allow_all_mode = Boolean(params[1]);
        s.router_settings[0].has_unpublished_changes = false;
        s.router_settings[0].updated_at = params[2];
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET base_firewall_template = ?, allow_all_mode = ?')) {
        s.router_settings[0].base_firewall_template = String(params[0]);
        s.router_settings[0].allow_all_mode = Boolean(params[1]);
        s.router_settings[0].updated_at = params[2];
        return;
      }
      if (norm.startsWith('UPDATE router_settings SET base_firewall_template = ?, updated_at = ?')) {
        s.router_settings[0].base_firewall_template = String(params[0]);
        s.router_settings[0].updated_at = params[1];
        return;
      }
      if (norm.startsWith('INSERT INTO published_configs')) {
        if (norm.includes('restored_from_version')) {
          if (norm.includes('VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)')) {
            const [
              id,
              hash,
              firewallText,
              ethersText,
              snapshotJson,
              publishedById,
              publishedByLabel,
              createdAt,
            ] = params;
            s.versionCounter += 1;
            s.published_configs.push({
              version: s.versionCounter,
              id,
              hash,
              firewall_text: firewallText,
              ethers_text: ethersText,
              snapshot_json: snapshotJson ? JSON.parse(String(snapshotJson)) : null,
              restored_from_version: null,
              published_by_id: publishedById,
              published_by_label: publishedByLabel,
              created_at: createdAt,
            });
            return;
          }
          const [
            id,
            hash,
            firewallText,
            ethersText,
            snapshotJson,
            restoredFromVersion,
            publishedById,
            publishedByLabel,
            createdAt,
          ] = params;
          s.versionCounter += 1;
          s.published_configs.push({
            version: s.versionCounter,
            id,
            hash,
            firewall_text: firewallText,
            ethers_text: ethersText,
            snapshot_json: snapshotJson ? JSON.parse(String(snapshotJson)) : null,
            restored_from_version: restoredFromVersion,
            published_by_id: publishedById,
            published_by_label: publishedByLabel,
            created_at: createdAt,
          });
          return;
        }
        const [
          id,
          hash,
          firewallText,
          ethersText,
          publishedById,
          publishedByLabel,
          createdAt,
        ] = params;
        s.versionCounter += 1;
        s.published_configs.push({
          version: s.versionCounter,
          id,
          hash,
          firewall_text: firewallText,
          ethers_text: ethersText,
          snapshot_json: null,
          restored_from_version: null,
          published_by_id: publishedById,
          published_by_label: publishedByLabel,
          created_at: createdAt,
        });
        return;
      }
      if (norm.startsWith('INSERT INTO audit_logs')) {
        const [id, actorId, actorLabel, action, targetType, targetId, details, createdAt] =
          params;
        s.audit_logs.push({
          id,
          actor_id: actorId,
          actor_label: actorLabel,
          action,
          target_type: targetType,
          target_id: targetId,
          details: JSON.parse(String(details)),
          created_at: createdAt,
        });
        return;
      }
      if (norm.startsWith('INSERT INTO router_sync_logs')) {
        const [id, version, status, error, createdAt] = params;
        s.router_sync_logs.push({
          id,
          version,
          status,
          error,
          created_at: createdAt,
        });
        return;
      }
      if (norm.startsWith('INSERT INTO router_heartbeats')) {
        const [
          id,
          uptime,
          openwrtVersion,
          configVersion,
          cpuUsage,
          memoryUsage,
          diskFree,
          wanStatus,
          clientCount,
          lastError,
          createdAt,
        ] = params;
        s.router_heartbeats.push({
          id,
          uptime,
          openwrt_version: openwrtVersion,
          config_version: configVersion,
          cpu_usage: cpuUsage,
          memory_usage: memoryUsage,
          disk_free: diskFree,
          wan_status: wanStatus,
          client_count: clientCount,
          last_error: lastError,
          created_at: createdAt,
        });
        onExecute?.(norm);
        return;
      }

      throw new Error(`Unhandled execute in memory DB: ${norm}`);
    },
  });

  let dbClient!: InMemoryDb;
  const rootRunner = makeRunner(
    () => state,
    (sql) => invalidateCacheForSql(dbClient, sql)
  );

  const originalExecute = rootRunner.execute.bind(rootRunner);
  rootRunner.execute = async (sql: string, params: SqlParam[] = []) => {
    await originalExecute(sql, params);
    invalidateCacheForSql(dbClient, sql);
  };

  dbClient = {
    ...rootRunner,
    queryLog,
    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const snapshot = cloneState(state);
      const touchedBuckets = new Set<CacheBucket>();
      const txRunner = makeRunner(() => state);
      const txExecute = txRunner.execute.bind(txRunner);
      txRunner.execute = async (sql: string, params: SqlParam[] = []) => {
        await txExecute(sql, params);
        for (const b of inferCacheBucketsFromSql(sql)) {
          touchedBuckets.add(b);
        }
      };
      markClientNonCaching(txRunner);
      try {
        const res = await fn(txRunner);
        if (touchedBuckets.size > 0) {
          invalidateCacheBuckets(dbClient, [...touchedBuckets]);
        }
        return res;
      } catch (err) {
        state = snapshot;
        throw err;
      }
    },
    async close() {
      clearServerCache(dbClient);
    },
  };

  return dbClient;
}

function filterAuditLogs(
  s: StoreState,
  norm: string,
  params: SqlParam[]
): Array<Record<string, unknown>> {
  let idx = 0;
  let rows = s.audit_logs;
  if (norm.includes('al.actor_id = ?')) {
    const actorId = String(params[idx++] ?? '');
    rows = rows.filter((al) => al.actor_id === actorId);
  }
  if (norm.includes('al.target_type = ?')) {
    const targetType = String(params[idx++] ?? '');
    rows = rows.filter((al) => al.target_type === targetType);
  }
  if (norm.includes('LOWER(al.action) LIKE ?')) {
    const q = String(params[idx] ?? '').replace(/%/g, '').toLowerCase();
    rows = rows.filter((al) => {
      const actor = s.accounts.find((a) => a.id === al.actor_id);
      const hay = `${al.action} ${JSON.stringify(al.details)} ${actor?.name ?? ''} ${
        actor?.email ?? ''
      } ${al.actor_label ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }
  return rows;
}
