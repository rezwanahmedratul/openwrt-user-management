import type { DbClient, DbQueryClient, SqlParam } from '../../server/db';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from '../../server/default-template';
import { computeConfigHash, generateFirewall } from '../config-generator';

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
  seqCounter: number;
  versionCounter: number;
}

function cloneState(state: StoreState): StoreState {
  return JSON.parse(JSON.stringify(state)) as StoreState;
}

/**
 * Pure TypeScript in-memory DbClient test double (zero SQLite dependency)
 * used exclusively by unit tests to exercise draft-engine and db helpers.
 */
export function createInMemoryTestDb(): DbClient {
  const now = new Date().toISOString();
  let state: StoreState = {
    accounts: [
      {
        id: 'acc_admin_primary',
        email: 'internetopenwrt@gmail.com',
        firebase_uid: null,
        name: 'OpenWrt Admin',
        avatar_url: null,
        role: 'ADMIN',
        status: 'ACTIVE',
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
        hash: computeConfigHash(
          generateFirewall({
            baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
            groups: [],
            devices: [],
            allowAllMode: false,
          }),
          ''
        ),
        firewall_text: generateFirewall({
          baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
          groups: [],
          devices: [],
          allowAllMode: false,
        }),
        ethers_text: '',
        published_by_id: 'acc_admin_primary',
        created_at: now,
      },
    ],
    router_sync_logs: [],
    router_heartbeats: [],
    audit_logs: [],
    seqCounter: 0,
    versionCounter: 1,
  };

  const makeRunner = (getStore: () => StoreState): DbQueryClient => ({
    dialect: 'postgres',
    bool: (v) => v,

    async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const rows = await this.queryAll<T>(sql, params);
      return rows[0] ?? null;
    },

    async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const s = getStore();
      const norm = sql.replace(/\s+/g, ' ').trim();

      if (norm.includes('FROM accounts WHERE LOWER(email) = ?')) {
        const email = String(params[0] ?? '').toLowerCase();
        return s.accounts.filter((a) => String(a.email).toLowerCase() === email) as T[];
      }
      if (norm.includes('FROM group_permissions gp')) {
        const accountId = String(params[0] ?? '');
        return s.group_permissions
          .filter((gp) => gp.account_id === accountId)
          .map((gp) => ({
            ...gp,
            group_name: s.groups.find((g) => g.id === gp.group_id)?.name ?? null,
          })) as T[];
      }
      if (norm.includes('FROM router_settings WHERE id = 1')) {
        return s.router_settings as T[];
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
      if (norm.includes('FROM devices d')) {
        return s.devices.map((d) => ({
          ...d,
          group_name: s.groups.find((g) => g.id === d.group_id)?.name ?? null,
        })) as T[];
      }
      if (norm.includes('FROM published_configs p')) {
        const sorted = [...s.published_configs].sort(
          (a, b) => Number(b.version) - Number(a.version)
        );
        const top = sorted[0];
        if (!top) return [];
        const pubBy = s.accounts.find((a) => a.id === top.published_by_id);
        return [{ ...top, published_by_name: pubBy?.name ?? null }] as T[];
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
      if (norm.includes('SELECT COUNT(*) as cnt FROM audit_logs al')) {
        const q = params[0] ? String(params[0]).replace(/%/g, '').toLowerCase() : '';
        const filtered = q
          ? s.audit_logs.filter((al) =>
              `${al.action} ${JSON.stringify(al.details)}`.toLowerCase().includes(q)
            )
          : s.audit_logs;
        return [{ cnt: filtered.length }] as T[];
      }
      if (norm.includes('FROM audit_logs al')) {
        const q =
          params.length > 2 ? String(params[0]).replace(/%/g, '').toLowerCase() : '';
        const filtered = q
          ? s.audit_logs.filter((al) =>
              `${al.action} ${JSON.stringify(al.details)}`.toLowerCase().includes(q)
            )
          : s.audit_logs;
        return filtered.map((al) => {
          const actor = s.accounts.find((a) => a.id === al.actor_id);
          return {
            ...al,
            actor_name: actor?.name ?? null,
            actor_email: actor?.email ?? null,
          };
        }) as T[];
      }

      throw new Error(`Unhandled query in memory test DB: ${norm}`);
    },

    async execute(sql: string, params: SqlParam[] = []) {
      const s = getStore();
      const norm = sql.replace(/\s+/g, ' ').trim();

      if (norm.startsWith('INSERT INTO devices')) {
        const [id, mac, name, enabled, groupId, createdAt, updatedAt] = params;
        const idx = s.devices.findIndex((d) => d.id === id);
        const row = { id, mac, name, enabled, group_id: groupId, created_at: createdAt, updated_at: updatedAt };
        if (idx >= 0) s.devices[idx] = row;
        else s.devices.push(row);
        return;
      }
      if (norm.startsWith('DELETE FROM devices WHERE id = ?')) {
        s.devices = s.devices.filter((d) => d.id !== params[0]);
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
        const [id, actorId, actionType, summary, inversePayload, forwardPayload, undone, createdAt] =
          params;
        s.seqCounter += 1;
        s.draft_actions.push({
          seq: s.seqCounter,
          id,
          actor_id: actorId,
          action_type: actionType,
          summary,
          inverse_payload: JSON.parse(String(inversePayload)),
          forward_payload: JSON.parse(String(forwardPayload)),
          undone: Boolean(undone),
          created_at: createdAt,
        });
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
        return;
      }
      if (norm.startsWith('INSERT INTO published_configs')) {
        const [id, hash, firewallText, ethersText, publishedById, createdAt] = params;
        s.versionCounter += 1;
        s.published_configs.push({
          version: s.versionCounter,
          id,
          hash,
          firewall_text: firewallText,
          ethers_text: ethersText,
          published_by_id: publishedById,
          created_at: createdAt,
        });
        return;
      }
      if (norm.startsWith('INSERT INTO audit_logs')) {
        const [id, actorId, action, targetType, targetId, details, createdAt] = params;
        s.audit_logs.push({
          id,
          actor_id: actorId,
          action,
          target_type: targetType,
          target_id: targetId,
          details: JSON.parse(String(details)),
          created_at: createdAt,
        });
        return;
      }

      throw new Error(`Unhandled execute in memory test DB: ${norm}`);
    },
  });

  return {
    ...makeRunner(() => state),
    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const snapshot = cloneState(state);
      try {
        return await fn(makeRunner(() => state));
      } catch (err) {
        state = snapshot;
        throw err;
      }
    },
    async close() {
      // no-op
    },
  };
}
