import {
  computeConfigHash,
  generateEthers,
  generateFirewall,
} from '../lib/config-generator.js';
import { formatDateTime12h } from '../lib/format.js';
import {
  canAccessSettings,
  canEditGroup,
  canManageGroup,
  canPublish,
  canUndoRedoAction,
  canViewDraftAction,
  formatDuplicateResult,
  getAllowAllMaxDays,
  getRoleRank,
} from '../lib/rbac.js';
import type {
  Account,
  AccountRole,
  ClientPublishOp,
  ConfigPreviewResponse,
  DraftAction,
  DraftActionListItem,
  DraftStateSummary,
  PermissionLevel,
  PublishedConfig,
  PublishedConfigSnapshot,
  Weekday,
} from '../lib/types.js';
import {
  MAX_GROUP_DESCRIPTION_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MAX_TEMPLATE_LENGTH,
  normalizeMac,
  sanitizeEthersName,
  validateGroupSchedule,
} from '../lib/validators.js';
import {
  cachedRead,
  SERVER_CACHE_TTL,
} from './cache.js';
import {
  buildInPlaceholders,
  buildMultiRowValues,
  type DbClient,
  type DbQueryClient,
  type DraftActionMeta,
  type SqlParam,
  formatActorLabel,
  getGroupById,
  getLatestHeartbeat,
  getLatestPublishedConfig,
  getLatestPublishedMeta,
  getPublishedConfigByVersion,
  getRouterSettings,
  listAllDevices,
  listAllGroups,
  listDraftActionMeta,
  listDraftActions,
  newId,
  setPublishedBodyCache,
  writeAuditLog,
  writeAuditLogsBatch,
} from './db.js';

export class DraftConflictError extends Error {
  status = 409;
  constructor(message: string) {
    super(message);
    this.name = 'DraftConflictError';
  }
}

export class DraftPermissionError extends Error {
  status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'DraftPermissionError';
  }
}

export class DraftValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'DraftValidationError';
    this.status = status;
  }
}

export interface DeviceSnapshotRecord {
  id: string;
  mac: string;
  name: string;
  enabled: boolean;
  groupId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GroupSnapshotRecord {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  startDate: string | null;
  stopDate: string | null;
  startTime: string | null;
  stopTime: string | null;
  weekdays: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RestorableGroupPermission {
  id: string;
  accountId: string;
  permission: PermissionLevel;
}

export type MutationOp =
  | {
      kind: 'device.upsert';
      device: DeviceSnapshotRecord;
    }
  | {
      kind: 'device.patch';
      id: string;
      patch: Partial<{
        mac: string;
        name: string;
        enabled: boolean;
        groupId: string | null;
      }>;
    }
  | { kind: 'device.delete'; id: string }
  | {
      kind: 'devices.bulk_upsert';
      devices: DeviceSnapshotRecord[];
    }
  | { kind: 'devices.bulk_delete'; ids: string[] }
  | {
      kind: 'group.upsert';
      group: GroupSnapshotRecord;
      restoreDeviceIds?: string[];
      restorePermissions?: RestorableGroupPermission[];
    }
  | {
      kind: 'group.patch';
      id: string;
      patch: Partial<{
        name: string;
        description: string;
        enabled: boolean;
        startDate: string | null;
        stopDate: string | null;
        startTime: string | null;
        stopTime: string | null;
        weekdays: string[];
      }>;
    }
  | { kind: 'group.delete'; id: string }
  | {
      kind: 'settings.patch';
      patch: Partial<{
        baseFirewallTemplate: string;
        allowAllMode: boolean;
        allowAllUntil: string | null;
        allowAllSetByRole: AccountRole | null;
      }>;
    }
  | {
      kind: 'settings.update';
      baseFirewallTemplate: string;
      allowAllMode: boolean;
      allowAllUntil?: string | null;
      allowAllSetByRole?: AccountRole | null;
    };

export async function buildDraftConfig(db: DbQueryClient): Promise<{
  firewallText: string;
  ethersText: string;
  hash: string;
  allowAllMode: boolean;
  snapshot: PublishedConfigSnapshot;
}> {
  const [settings, groups, devices] = await Promise.all([
    getRouterSettings(db),
    listAllGroups(db),
    listAllDevices(db),
  ]);
  const firewallText = generateFirewall({
    baseFirewallTemplate: settings.baseFirewallTemplate,
    groups,
    devices,
    allowAllMode: settings.allowAllMode,
  });
  const ethersText = generateEthers(devices);
  const hash = computeConfigHash(firewallText, ethersText);

  const cleanGroups = groups.map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    enabled: g.enabled,
    startDate: g.startDate,
    stopDate: g.stopDate,
    startTime: g.startTime,
    stopTime: g.stopTime,
    weekdays: g.weekdays,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  }));
  const cleanDevices = devices.map((d) => ({
    id: d.id,
    mac: d.mac,
    name: d.name,
    enabled: d.enabled,
    groupId: d.groupId,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));

  return {
    firewallText,
    ethersText,
    hash,
    allowAllMode: settings.allowAllMode,
    snapshot: {
      groups: cleanGroups,
      devices: cleanDevices,
      baseFirewallTemplate: settings.baseFirewallTemplate,
      allowAllMode: settings.allowAllMode,
    },
  };
}

function chunkArray<T>(items: T[], size = 500): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function refreshUnpublishedFlag(db: DbQueryClient): Promise<boolean> {
  const [draft, publishedMeta] = await Promise.all([
    buildDraftConfig(db),
    getLatestPublishedMeta(db),
  ]);
  const hasChanges = !publishedMeta || publishedMeta.hash !== draft.hash;
  await db.execute(
    'UPDATE router_settings SET has_unpublished_changes = ?, updated_at = ? WHERE id = 1',
    [db.bool(hasChanges), new Date().toISOString()]
  );
  return hasChanges;
}

export async function applyMutationOp(db: DbQueryClient, op: MutationOp): Promise<void> {
  const now = new Date().toISOString();

  switch (op.kind) {
    case 'device.upsert': {
      const d = op.device;
      await db.execute(
        `INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           mac = excluded.mac,
           name = excluded.name,
           enabled = excluded.enabled,
           group_id = excluded.group_id,
           updated_at = excluded.updated_at`,
        [d.id, d.mac, d.name, db.bool(d.enabled), d.groupId, d.createdAt, now]
      );
      return;
    }

    case 'device.patch': {
      const sets: string[] = [];
      const params: Array<string | boolean | null> = [];
      if (op.patch.mac !== undefined) {
        sets.push('mac = ?');
        params.push(op.patch.mac);
      }
      if (op.patch.name !== undefined) {
        sets.push('name = ?');
        params.push(op.patch.name);
      }
      if (op.patch.enabled !== undefined) {
        sets.push('enabled = ?');
        params.push(db.bool(op.patch.enabled));
      }
      if (op.patch.groupId !== undefined) {
        sets.push('group_id = ?');
        params.push(op.patch.groupId);
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(now, op.id);
      await db.execute(`UPDATE devices SET ${sets.join(', ')} WHERE id = ?`, params);
      return;
    }

    case 'device.delete': {
      await db.execute('DELETE FROM devices WHERE id = ?', [op.id]);
      return;
    }

    case 'devices.bulk_upsert': {
      if (op.devices.length === 0) return;
      for (const batch of chunkArray(op.devices, 500)) {
        const params: SqlParam[] = [];
        for (const d of batch) {
          params.push(
            d.id,
            d.mac,
            d.name,
            db.bool(d.enabled),
            d.groupId,
            d.createdAt,
            now
          );
        }
        await db.execute(
          `INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
           VALUES ${buildMultiRowValues(batch.length, 7)}
           ON CONFLICT(id) DO UPDATE SET
             mac = excluded.mac,
             name = excluded.name,
             enabled = excluded.enabled,
             group_id = excluded.group_id,
             updated_at = excluded.updated_at`,
          params
        );
      }
      return;
    }

    case 'devices.bulk_delete': {
      if (op.ids.length === 0) return;
      await db.execute(
        `DELETE FROM devices WHERE id IN (${buildInPlaceholders(op.ids.length)})`,
        op.ids
      );
      return;
    }

    case 'group.upsert': {
      const g = op.group;
      await db.execute(
        `INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           enabled = excluded.enabled,
           start_date = excluded.start_date,
           stop_date = excluded.stop_date,
           start_time = excluded.start_time,
           stop_time = excluded.stop_time,
           weekdays = excluded.weekdays,
           updated_at = excluded.updated_at`,
        [
          g.id,
          g.name,
          g.description,
          db.bool(g.enabled),
          g.startDate,
          g.stopDate,
          g.startTime,
          g.stopTime,
          g.weekdays.join(','),
          g.createdAt,
          now,
        ]
      );

      if (op.restoreDeviceIds && op.restoreDeviceIds.length > 0) {
        // Only re-attach devices that are still Ungrouped
        await db.execute(
          `UPDATE devices SET group_id = ?, updated_at = ?
           WHERE group_id IS NULL AND id IN (${buildInPlaceholders(op.restoreDeviceIds.length)})`,
          [g.id, now, ...op.restoreDeviceIds]
        );
      }

      if (op.restorePermissions && op.restorePermissions.length > 0) {
        const candidateAccountIds = [...new Set(op.restorePermissions.map((p) => p.accountId))];
        const existingAccounts = await db.queryAll<{ id: string }>(
          `SELECT id FROM accounts WHERE id IN (${buildInPlaceholders(candidateAccountIds.length)})`,
          candidateAccountIds
        );
        const validAccountIds = new Set(existingAccounts.map((a) => a.id));
        const validPerms = op.restorePermissions.filter((p) => validAccountIds.has(p.accountId));
        if (validPerms.length > 0) {
          const permParams: SqlParam[] = [];
          for (const perm of validPerms) {
            permParams.push(perm.id, perm.accountId, g.id, perm.permission);
          }
          await db.execute(
            `INSERT INTO group_permissions (id, account_id, group_id, permission)
             VALUES ${buildMultiRowValues(validPerms.length, 4)}
             ON CONFLICT(account_id, group_id) DO NOTHING`,
            permParams
          );
        }
      }
      return;
    }

    case 'group.patch': {
      const sets: string[] = [];
      const params: Array<string | boolean | null> = [];
      if (op.patch.name !== undefined) {
        sets.push('name = ?');
        params.push(op.patch.name);
      }
      if (op.patch.description !== undefined) {
        sets.push('description = ?');
        params.push(op.patch.description);
      }
      if (op.patch.enabled !== undefined) {
        sets.push('enabled = ?');
        params.push(db.bool(op.patch.enabled));
      }
      if (op.patch.startDate !== undefined) {
        sets.push('start_date = ?');
        params.push(op.patch.startDate);
      }
      if (op.patch.stopDate !== undefined) {
        sets.push('stop_date = ?');
        params.push(op.patch.stopDate);
      }
      if (op.patch.startTime !== undefined) {
        sets.push('start_time = ?');
        params.push(op.patch.startTime);
      }
      if (op.patch.stopTime !== undefined) {
        sets.push('stop_time = ?');
        params.push(op.patch.stopTime);
      }
      if (op.patch.weekdays !== undefined) {
        sets.push('weekdays = ?');
        params.push(op.patch.weekdays.join(','));
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(now, op.id);
      await db.execute(`UPDATE groups SET ${sets.join(', ')} WHERE id = ?`, params);
      return;
    }

    case 'group.delete': {
      await db.execute('DELETE FROM groups WHERE id = ?', [op.id]);
      return;
    }

    case 'settings.patch': {
      const sets: string[] = [];
      const params: Array<string | boolean | null> = [];
      if (op.patch.baseFirewallTemplate !== undefined) {
        sets.push('base_firewall_template = ?');
        params.push(op.patch.baseFirewallTemplate);
      }
      if (op.patch.allowAllMode !== undefined) {
        sets.push('allow_all_mode = ?');
        params.push(db.bool(op.patch.allowAllMode));
      }
      if (op.patch.allowAllUntil !== undefined) {
        sets.push('allow_all_until = ?');
        params.push(op.patch.allowAllUntil);
      }
      if (op.patch.allowAllSetByRole !== undefined) {
        sets.push('allow_all_set_by_role = ?');
        params.push(op.patch.allowAllSetByRole);
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(now);
      await db.execute(`UPDATE router_settings SET ${sets.join(', ')} WHERE id = 1`, params);
      return;
    }

    case 'settings.update': {
      await db.execute(
        `UPDATE router_settings
         SET base_firewall_template = ?, allow_all_mode = ?, allow_all_until = ?, allow_all_set_by_role = ?, updated_at = ?
         WHERE id = 1`,
        [
          op.baseFirewallTemplate,
          db.bool(op.allowAllMode),
          op.allowAllUntil ?? null,
          op.allowAllSetByRole ?? null,
          now,
        ]
      );
      return;
    }
  }
}

function keysOverlap(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const setB = new Set(b);
  return a.some((k) => setB.has(k));
}

function inferEntityMetadata(
  inverseOp: MutationOp,
  forwardOp: MutationOp
): { entityKeys: string[]; targetGroupIds: string[] } {
  const entityKeys = new Set<string>();
  const targetGroupIds = new Set<string>();

  const collect = (op: MutationOp) => {
    switch (op.kind) {
      case 'device.upsert':
        entityKeys.add(`device:${op.device.id}`);
        targetGroupIds.add(op.device.groupId ?? 'UNGROUPED');
        break;
      case 'device.patch':
        entityKeys.add(`device:${op.id}`);
        if (op.patch.groupId !== undefined) {
          targetGroupIds.add(op.patch.groupId ?? 'UNGROUPED');
        }
        break;
      case 'device.delete':
        entityKeys.add(`device:${op.id}`);
        break;
      case 'devices.bulk_upsert':
        for (const d of op.devices) {
          entityKeys.add(`device:${d.id}`);
          targetGroupIds.add(d.groupId ?? 'UNGROUPED');
        }
        break;
      case 'devices.bulk_delete':
        for (const id of op.ids) {
          entityKeys.add(`device:${id}`);
        }
        break;
      case 'group.upsert':
        entityKeys.add(`group:${op.group.id}`);
        targetGroupIds.add(op.group.id);
        for (const dId of op.restoreDeviceIds ?? []) {
          entityKeys.add(`device:${dId}`);
        }
        break;
      case 'group.patch':
        entityKeys.add(`group:${op.id}`);
        targetGroupIds.add(op.id);
        break;
      case 'group.delete':
        entityKeys.add(`group:${op.id}`);
        targetGroupIds.add(op.id);
        break;
      case 'settings.patch':
        if (op.patch.baseFirewallTemplate !== undefined) {
          entityKeys.add('settings:baseFirewallTemplate');
        }
        if (op.patch.allowAllMode !== undefined) {
          entityKeys.add('settings:allowAllMode');
        }
        break;
      case 'settings.update':
        entityKeys.add('settings:baseFirewallTemplate');
        entityKeys.add('settings:allowAllMode');
        break;
    }
  };

  collect(inverseOp);
  collect(forwardOp);

  return {
    entityKeys: [...entityKeys],
    targetGroupIds: [...targetGroupIds],
  };
}

export async function recordDraftAction(
  db: DbQueryClient,
  account: Account,
  actionType: string,
  summary: string,
  inverseOp: MutationOp,
  forwardOp: MutationOp,
  metadata?: { entityKeys?: string[]; targetGroupIds?: string[] }
): Promise<void> {
  const inferred = inferEntityMetadata(inverseOp, forwardOp);
  const entityKeys = metadata?.entityKeys ?? inferred.entityKeys;
  const targetGroupIds = metadata?.targetGroupIds ?? inferred.targetGroupIds;

  // Clear only the acting operator's own undone items plus any undone items touching the same entities
  const existing = await listDraftActionMeta(db);
  for (const row of existing) {
    if (!row.undone) continue;
    if (row.actorId === account.id || keysOverlap(row.entityKeys, entityKeys)) {
      await db.execute('DELETE FROM draft_actions WHERE id = ?', [row.id]);
    }
  }

  await db.execute(
    `INSERT INTO draft_actions (id, actor_id, actor_label, action_type, summary, inverse_payload, forward_payload, entity_keys, target_group_ids, undone, undone_by_admin, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId('drf'),
      account.id,
      formatActorLabel(account),
      actionType,
      summary,
      JSON.stringify(inverseOp),
      JSON.stringify(forwardOp),
      JSON.stringify(entityKeys),
      JSON.stringify(targetGroupIds),
      db.bool(false),
      db.bool(false),
      new Date().toISOString(),
    ]
  );

  await refreshUnpublishedFlag(db);
}

function findBlockingNewerAction(
  target: DraftActionMeta,
  actions: DraftActionMeta[]
): DraftActionMeta | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const candidate = actions[i];
    if (candidate.seq <= target.seq) break;
    if (candidate.undone) continue;
    if (keysOverlap(candidate.entityKeys, target.entityKeys)) {
      return candidate;
    }
    // If target creates a group, any newer active action inside that group depends on it
    if (
      target.actionType === 'group.create' &&
      target.targetGroupIds.some((gid) => candidate.targetGroupIds.includes(gid))
    ) {
      return candidate;
    }
  }
  return null;
}

async function validateMutationPreconditions(
  db: DbQueryClient,
  op: MutationOp,
  summary: string,
  actionType: string
): Promise<void> {
  switch (op.kind) {
    case 'device.upsert': {
      const d = op.device;
      if (d.groupId) {
        const grp = await getGroupById(db, d.groupId);
        if (!grp) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because the target group no longer exists.`
          );
        }
      }
      const allDevices = await listAllDevices(db);
      const macDup = allDevices.find((item) => item.id !== d.id && item.mac === d.mac);
      if (macDup) {
        throw new DraftConflictError(
          `Cannot apply "${summary}" because MAC ${d.mac} is already assigned to "${macDup.name}".`
        );
      }
      const nameDup = allDevices.find(
        (item) => item.id !== d.id && item.name.toLowerCase() === d.name.toLowerCase()
      );
      if (nameDup) {
        throw new DraftConflictError(
          `Cannot apply "${summary}" because device name "${d.name}" is already in use.`
        );
      }
      return;
    }

    case 'device.patch': {
      const allDevices = await listAllDevices(db);
      const current = allDevices.find((item) => item.id === op.id);
      if (!current) {
        throw new DraftConflictError(
          `Cannot apply "${summary}" because the device no longer exists.`
        );
      }
      if (op.patch.groupId !== undefined && op.patch.groupId !== null) {
        const grp = await getGroupById(db, op.patch.groupId);
        if (!grp) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because the target group no longer exists.`
          );
        }
      }
      if (op.patch.mac !== undefined) {
        const macDup = allDevices.find(
          (item) => item.id !== op.id && item.mac === op.patch.mac
        );
        if (macDup) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because MAC ${op.patch.mac} is already assigned to "${macDup.name}".`
          );
        }
      }
      if (op.patch.name !== undefined) {
        const nameDup = allDevices.find(
          (item) =>
            item.id !== op.id && item.name.toLowerCase() === op.patch.name!.toLowerCase()
        );
        if (nameDup) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because device name "${op.patch.name}" is already in use.`
          );
        }
      }
      return;
    }

    case 'devices.bulk_upsert': {
      const allDevices = await listAllDevices(db);
      const batchIds = new Set(op.devices.map((d) => d.id));
      for (const d of op.devices) {
        if (d.groupId) {
          const grp = await getGroupById(db, d.groupId);
          if (!grp) {
            throw new DraftConflictError(
              `Cannot apply "${summary}" because the target group no longer exists.`
            );
          }
        }
        const macDup = allDevices.find((item) => !batchIds.has(item.id) && item.mac === d.mac);
        if (macDup) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because MAC ${d.mac} is already assigned to "${macDup.name}".`
          );
        }
        const nameDup = allDevices.find(
          (item) =>
            !batchIds.has(item.id) && item.name.toLowerCase() === d.name.toLowerCase()
        );
        if (nameDup) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because device name "${d.name}" is already in use.`
          );
        }
      }
      return;
    }

    case 'group.upsert': {
      const allGroups = await listAllGroups(db);
      const dup = allGroups.find(
        (g) => g.id !== op.group.id && g.name.toLowerCase() === op.group.name.toLowerCase()
      );
      if (dup) {
        throw new DraftConflictError(
          `Cannot apply "${summary}" because group name "${op.group.name}" is already in use.`
        );
      }
      return;
    }

    case 'group.patch': {
      const allGroups = await listAllGroups(db);
      const current = allGroups.find((g) => g.id === op.id);
      if (!current) {
        throw new DraftConflictError(
          `Cannot apply "${summary}" because the group no longer exists.`
        );
      }
      if (op.patch.name !== undefined) {
        const dup = allGroups.find(
          (g) => g.id !== op.id && g.name.toLowerCase() === op.patch.name!.toLowerCase()
        );
        if (dup) {
          throw new DraftConflictError(
            `Cannot apply "${summary}" because group name "${op.patch.name}" is already in use.`
          );
        }
      }
      return;
    }

    case 'group.delete': {
      if (actionType === 'group.create') {
        const attached = await db.queryOne<{ id: string }>(
          'SELECT id FROM devices WHERE group_id = ? LIMIT 1',
          [op.id]
        );
        if (attached) {
          throw new DraftConflictError(
            `Cannot undo "${summary}" while devices are still assigned to this group.`
          );
        }
      }
      return;
    }

    default:
      return;
  }
}

export async function getDraftStateSummary(
  db: DbQueryClient,
  account: Account
): Promise<DraftStateSummary> {
  const [settings, actions, publishedMeta, heartbeat] = await Promise.all([
    getRouterSettings(db),
    listDraftActionMeta(db),
    getLatestPublishedMeta(db),
    getLatestHeartbeat(db),
  ]);

  const undoCandidate = [...actions]
    .reverse()
    .find((a) => !a.undone && canUndoRedoAction(account, a, 'undo'));
  const redoCandidate = actions.find(
    (a) => a.undone && canUndoRedoAction(account, a, 'redo')
  );
  const pendingActionCount = actions.filter((a) => !a.undone).length;

  const undoBlocker = undoCandidate
    ? findBlockingNewerAction(undoCandidate, actions)
    : null;
  const redoBlocker = redoCandidate
    ? findBlockingNewerAction(redoCandidate, actions)
    : null;

  return {
    hasUnpublishedChanges: settings.hasUnpublishedChanges,
    canUndo: Boolean(undoCandidate),
    canRedo: Boolean(redoCandidate),
    undoSummary: undoCandidate?.summary ?? null,
    redoSummary: redoCandidate?.summary ?? null,
    undoBlockedReason: undoBlocker
      ? `Blocked by newer change: ${undoBlocker.summary}`
      : null,
    redoBlockedReason: redoBlocker
      ? `Blocked by newer change: ${redoBlocker.summary}`
      : null,
    pendingActionCount,
    latestPublishedVersion: publishedMeta?.version ?? 0,
    latestPublishedHash: publishedMeta?.hash ?? null,
    routerAppliedVersion: heartbeat?.configVersion ?? null,
    routerOnline: heartbeat?.wanStatus === 'online',
    allowAllMode: settings.allowAllMode,
    allowAllUntil: settings.allowAllUntil,
    allowAllSetByRole: settings.allowAllSetByRole,
  };
}

/**
 * Checks whether an active timed Allow All Mode window has passed and, if so,
 * atomically re-enables MAC access control and publishes a clean PublishedConfig.
 */
export async function expireAllowAllIfDue(
  db: DbClient,
  options?: { bypassCache?: boolean }
): Promise<boolean> {
  const settings = await getRouterSettings(db, options);
  if (!settings.allowAllMode || !settings.allowAllUntil) {
    return false;
  }
  const untilMs = Date.parse(settings.allowAllUntil);
  if (!Number.isFinite(untilMs) || untilMs > Date.now()) {
    return false;
  }

  const expiredPublished = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');
    const current = await getRouterSettings(tx, { bypassCache: true });
    if (!current.allowAllMode || !current.allowAllUntil) {
      return null;
    }
    const currentUntilMs = Date.parse(current.allowAllUntil);
    if (!Number.isFinite(currentUntilMs) || currentUntilMs > Date.now()) {
      return null;
    }

    const now = new Date().toISOString();
    await tx.execute(
      `UPDATE router_settings
       SET allow_all_mode = FALSE, allow_all_until = NULL, allow_all_set_by_role = NULL, updated_at = ?
       WHERE id = 1`,
      [now]
    );

    const rebuilt = await buildDraftConfig(tx);
    const pubId = newId('pub');
    const systemLabel = 'System (Auto-Expire)';

    await tx.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, snapshot_json, restored_from_version, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      [
        pubId,
        rebuilt.hash,
        rebuilt.firewallText,
        rebuilt.ethersText,
        JSON.stringify(rebuilt.snapshot),
        systemLabel,
        now,
      ]
    );

    const latest = (await getLatestPublishedConfig(tx))!;
    await writeAuditLog(
      tx,
      { id: null, name: systemLabel, email: null },
      'settings.allow_all_expired',
      'RouterSettings',
      '1',
      {
        expiredAt: current.allowAllUntil,
        previousSetByRole: current.allowAllSetByRole,
        version: latest.version,
      }
    );

    return latest;
  });

  if (!expiredPublished) {
    return false;
  }

  setPublishedBodyCache(
    expiredPublished.version,
    expiredPublished.hash,
    expiredPublished.firewallText,
    expiredPublished.ethersText
  );
  return true;
}

export async function listVisibleDraftActions(
  db: DbQueryClient,
  account: Account
): Promise<DraftActionListItem[]> {
  const actions = await listDraftActionMeta(db);
  const visible = actions.filter((a) => canViewDraftAction(account, a));

  return [...visible].reverse().map((action) => {
    const canUndo = !action.undone && canUndoRedoAction(account, action, 'undo');
    const canRedo = action.undone && canUndoRedoAction(account, action, 'redo');
    const blocker = findBlockingNewerAction(action, actions);

    let blockedReason: string | null = null;
    if (blocker) {
      blockedReason = `Blocked by newer change: ${blocker.summary}`;
    } else if (action.undone && action.undoneByAdmin && account.role !== 'ADMIN') {
      blockedReason = 'Undone by an ADMIN (only an ADMIN can redo)';
    }

    return {
      id: action.id,
      seq: action.seq,
      actorId: action.actorId,
      actorName: action.actorName,
      actorLabel: action.actorLabel,
      actionType: action.actionType,
      summary: action.summary,
      undone: action.undone,
      undoneByAdmin: action.undoneByAdmin,
      canUndo,
      canRedo,
      blockedReason,
      createdAt: action.createdAt,
    };
  });
}

export async function undoDraftAction(
  db: DbClient,
  account: Account
): Promise<{ action: DraftAction; draftState: DraftStateSummary } | null> {
  const target = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');
    const actions = await listDraftActions(tx);
    const candidate = [...actions]
      .reverse()
      .find((a) => !a.undone && canUndoRedoAction(account, a, 'undo'));

    if (!candidate) return null;

    const blocker = findBlockingNewerAction(candidate, actions);
    if (blocker) {
      throw new DraftConflictError(
        `Cannot undo "${candidate.summary}" because a newer unpublished change ("${blocker.summary}") affects the same item. Undo or publish the newer change first.`
      );
    }

    const inverseOp = candidate.inversePayload as unknown as MutationOp;
    const undoneByAdmin = account.role === 'ADMIN' && candidate.actorId !== account.id;

    await validateMutationPreconditions(tx, inverseOp, candidate.summary, candidate.actionType);
    await applyMutationOp(tx, inverseOp);
    await tx.execute(
      'UPDATE draft_actions SET undone = TRUE, undone_by_admin = ? WHERE id = ?',
      [tx.bool(undoneByAdmin), candidate.id]
    );
    await refreshUnpublishedFlag(tx);
    await writeAuditLog(tx, account, 'draft.undo', 'DraftAction', candidate.id, {
      revertedAction: candidate.actionType,
      summary: candidate.summary,
    });
    return candidate;
  });

  if (!target) return null;

  return {
    action: target,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function redoDraftAction(
  db: DbClient,
  account: Account
): Promise<{ action: DraftAction; draftState: DraftStateSummary } | null> {
  const target = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');
    const actions = await listDraftActions(tx);
    const candidate = actions.find(
      (a) => a.undone && canUndoRedoAction(account, a, 'redo')
    );

    if (!candidate) return null;

    const blocker = findBlockingNewerAction(candidate, actions);
    if (blocker) {
      throw new DraftConflictError(
        `Cannot redo "${candidate.summary}" because a newer unpublished change ("${blocker.summary}") affects the same item.`
      );
    }

    const forwardOp = candidate.forwardPayload as unknown as MutationOp;

    await validateMutationPreconditions(tx, forwardOp, candidate.summary, candidate.actionType);
    await applyMutationOp(tx, forwardOp);
    await tx.execute(
      'UPDATE draft_actions SET undone = FALSE, undone_by_admin = FALSE WHERE id = ?',
      [candidate.id]
    );
    await refreshUnpublishedFlag(tx);
    await writeAuditLog(tx, account, 'draft.redo', 'DraftAction', candidate.id, {
      reappliedAction: candidate.actionType,
      summary: candidate.summary,
    });
    return candidate;
  });

  if (!target) return null;

  return {
    action: target,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function publishDraftConfig(
  db: DbClient,
  account: Account
): Promise<{ published: PublishedConfig; draftState: DraftStateSummary }> {
  const id = newId('pub');
  const now = new Date().toISOString();
  const authorLabel = formatActorLabel(account);

  const published = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');
    const draft = await buildDraftConfig(tx);

    await tx.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, snapshot_json, restored_from_version, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        id,
        draft.hash,
        draft.firewallText,
        draft.ethersText,
        JSON.stringify(draft.snapshot),
        account.id,
        authorLabel,
        now,
      ]
    );

    await tx.execute('DELETE FROM draft_actions');
    await tx.execute(
      'UPDATE router_settings SET has_unpublished_changes = FALSE, updated_at = ? WHERE id = 1',
      [now]
    );

    const latest = (await getLatestPublishedConfig(tx))!;

    await writeAuditLog(tx, account, 'config.publish', 'PublishedConfig', latest.id, {
      version: latest.version,
      hash: latest.hash.slice(0, 12),
      allowAllMode: draft.allowAllMode,
    });

    return latest;
  });

  setPublishedBodyCache(
    published.version,
    published.hash,
    published.firewallText,
    published.ethersText
  );

  return {
    published,
    draftState: await getDraftStateSummary(db, account),
  };
}

const VALID_WEEKDAYS = new Set<string>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

function normalizeScheduleStr(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeScheduleWeekdays(value: unknown): Weekday[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<Weekday>();
  for (const item of value) {
    if (typeof item === 'string' && VALID_WEEKDAYS.has(item)) {
      seen.add(item as Weekday);
    }
  }
  return [...seen];
}

/**
 * Applies client-staged local mutations atomically in a single DB transaction,
 * enforcing RBAC and uniqueness constraints against current DB state, and creates
 * a new PublishedConfig snapshot.
 */
export async function publishBatchOperations(
  db: DbClient,
  account: Account,
  operations: ClientPublishOp[]
): Promise<{ published: PublishedConfig; draftState: DraftStateSummary }> {
  if (!canPublish(account)) {
    throw new DraftPermissionError('MANAGE permission or ADMIN role required to publish');
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new DraftValidationError('At least one local change is required to publish', 400);
  }
  if (operations.length > 500) {
    throw new DraftValidationError('Too many operations in a single publish batch (max 500)', 400);
  }

  const pubId = newId('pub');
  const now = new Date().toISOString();
  const authorLabel = formatActorLabel(account);

  const published = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');

    const [rawBeforeSettings, existingGroups, existingDevices] = await Promise.all([
      getRouterSettings(tx, { bypassCache: true }),
      listAllGroups(tx),
      listAllDevices(tx),
    ]);
    const nowMs = Date.now();
    let liveAllowAllMode = rawBeforeSettings.allowAllMode;
    let liveAllowAllUntil = rawBeforeSettings.allowAllUntil;
    let liveAllowAllSetByRole = rawBeforeSettings.allowAllSetByRole;

    if (liveAllowAllMode && liveAllowAllUntil && Date.parse(liveAllowAllUntil) <= nowMs) {
      await applyMutationOp(tx, {
        kind: 'settings.patch',
        patch: { allowAllMode: false, allowAllUntil: null, allowAllSetByRole: null },
      });
      liveAllowAllMode = false;
      liveAllowAllUntil = null;
      liveAllowAllSetByRole = null;
    }

    const groupsById = new Map<string, GroupSnapshotRecord>();
    const groupIdsByLowerName = new Map<string, string>();
    for (const g of existingGroups) {
      groupsById.set(g.id, {
        id: g.id,
        name: g.name,
        description: g.description,
        enabled: g.enabled,
        startDate: g.startDate,
        stopDate: g.stopDate,
        startTime: g.startTime,
        stopTime: g.stopTime,
        weekdays: [...g.weekdays],
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      });
      groupIdsByLowerName.set(g.name.toLowerCase(), g.id);
    }

    const devicesById = new Map<string, DeviceSnapshotRecord>();
    const deviceIdsByMac = new Map<string, string>();
    const deviceIdsByLowerName = new Map<string, string>();
    for (const d of existingDevices) {
      devicesById.set(d.id, {
        id: d.id,
        mac: d.mac,
        name: d.name,
        enabled: d.enabled,
        groupId: d.groupId,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      });
      deviceIdsByMac.set(d.mac, d.id);
      deviceIdsByLowerName.set(d.name.toLowerCase(), d.id);
    }

    const pendingNewGroups = new Map<string, GroupSnapshotRecord>();
    const pendingNewDevices = new Map<string, DeviceSnapshotRecord>();
    const pendingAuditLogs: Array<{
      action: string;
      targetType: string;
      targetId: string | null;
      details: Record<string, unknown>;
    }> = [];

    const flushPendingGroups = async () => {
      if (pendingNewGroups.size === 0) return;
      const items = [...pendingNewGroups.values()];
      pendingNewGroups.clear();
      for (const batch of chunkArray(items, 500)) {
        const params: SqlParam[] = [];
        for (const g of batch) {
          params.push(
            g.id,
            g.name,
            g.description,
            tx.bool(g.enabled),
            g.startDate,
            g.stopDate,
            g.startTime,
            g.stopTime,
            g.weekdays.join(','),
            g.createdAt,
            g.updatedAt
          );
        }
        await tx.execute(
          `INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
           VALUES ${buildMultiRowValues(batch.length, 11)}
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             enabled = excluded.enabled,
             start_date = excluded.start_date,
             stop_date = excluded.stop_date,
             start_time = excluded.start_time,
             stop_time = excluded.stop_time,
             weekdays = excluded.weekdays,
             updated_at = excluded.updated_at`,
          params
        );
      }
    };

    const flushPendingDevices = async () => {
      if (pendingNewDevices.size === 0) return;
      await flushPendingGroups();
      const items = [...pendingNewDevices.values()];
      pendingNewDevices.clear();
      await applyMutationOp(tx, {
        kind: 'devices.bulk_upsert',
        devices: items,
      });
    };

    const groupIdMap = new Map<string, string>();
    const deviceIdMap = new Map<string, string>();

    for (const op of operations) {
      if (!op || typeof op !== 'object' || typeof op.kind !== 'string') {
        throw new DraftValidationError('Invalid operation payload', 400);
      }

      switch (op.kind) {
        case 'group.create': {
          if (account.role !== 'ADMIN') {
            throw new DraftPermissionError('ADMIN role required to create groups');
          }
          const name = typeof op.name === 'string' ? op.name.trim() : '';
          const description =
            typeof op.description === 'string'
              ? op.description.trim().slice(0, MAX_GROUP_DESCRIPTION_LENGTH)
              : '';
          const enabled = op.enabled !== false;
          if (!name || name.length > MAX_GROUP_NAME_LENGTH) {
            throw new DraftValidationError('Group name is required (max 60 characters)', 400);
          }
          const scheduleCheck = validateGroupSchedule({
            startDate: normalizeScheduleStr(op.startDate),
            stopDate: normalizeScheduleStr(op.stopDate),
            startTime: normalizeScheduleStr(op.startTime),
            stopTime: normalizeScheduleStr(op.stopTime),
            weekdays: normalizeScheduleWeekdays(op.weekdays),
          });
          if (!scheduleCheck.valid) {
            throw new DraftValidationError(scheduleCheck.error ?? 'Invalid group schedule', 400);
          }

          if (groupIdsByLowerName.has(name.toLowerCase())) {
            throw new DraftConflictError(`Group "${name}" already exists`);
          }

          const realId = newId('grp');
          if (typeof op.clientId === 'string' && op.clientId.trim()) {
            groupIdMap.set(op.clientId.trim(), realId);
          }

          const groupRec: GroupSnapshotRecord = {
            id: realId,
            name,
            description,
            enabled,
            ...scheduleCheck.value,
            createdAt: now,
            updatedAt: now,
          };
          groupsById.set(realId, groupRec);
          groupIdsByLowerName.set(name.toLowerCase(), realId);
          pendingNewGroups.set(realId, groupRec);
          pendingAuditLogs.push({
            action: 'group.create',
            targetType: 'Group',
            targetId: realId,
            details: { name },
          });
          break;
        }

        case 'group.update': {
          const targetId =
            typeof op.id === 'string' ? (groupIdMap.get(op.id) ?? op.id) : '';
          if (!targetId) {
            throw new DraftValidationError('Group ID is required for group.update', 400);
          }
          if (!canEditGroup(account, targetId)) {
            throw new DraftPermissionError(
              'ADMIN or MANAGER role with MANAGE permission required to edit this group'
            );
          }
          const existing = groupsById.get(targetId);
          if (!existing) {
            throw new DraftConflictError(
              'A group you edited no longer exists on the server. Discard or refresh and try again.'
            );
          }
          const patch = op.patch ?? {};
          const nextName =
            typeof patch.name === 'string' ? patch.name.trim() : existing.name;
          if (!nextName || nextName.length > MAX_GROUP_NAME_LENGTH) {
            throw new DraftValidationError('Group name is required (max 60 characters)', 400);
          }
          if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
            const dupId = groupIdsByLowerName.get(nextName.toLowerCase());
            if (dupId && dupId !== targetId) {
              throw new DraftConflictError(`Group "${nextName}" already exists`);
            }
          }
          const scheduleCheck = validateGroupSchedule({
            startDate:
              patch.startDate !== undefined
                ? normalizeScheduleStr(patch.startDate)
                : existing.startDate,
            stopDate:
              patch.stopDate !== undefined
                ? normalizeScheduleStr(patch.stopDate)
                : existing.stopDate,
            startTime:
              patch.startTime !== undefined
                ? normalizeScheduleStr(patch.startTime)
                : existing.startTime,
            stopTime:
              patch.stopTime !== undefined
                ? normalizeScheduleStr(patch.stopTime)
                : existing.stopTime,
            weekdays:
              patch.weekdays !== undefined
                ? normalizeScheduleWeekdays(patch.weekdays)
                : existing.weekdays,
          });
          if (!scheduleCheck.valid) {
            throw new DraftValidationError(scheduleCheck.error ?? 'Invalid group schedule', 400);
          }

          const nextDescription =
            typeof patch.description === 'string'
              ? patch.description.trim().slice(0, MAX_GROUP_DESCRIPTION_LENGTH)
              : existing.description;
          const nextEnabled =
            typeof patch.enabled === 'boolean' ? patch.enabled : existing.enabled;

          groupIdsByLowerName.delete(existing.name.toLowerCase());
          const updated: GroupSnapshotRecord = {
            ...existing,
            name: nextName,
            description: nextDescription,
            enabled: nextEnabled,
            ...scheduleCheck.value,
            updatedAt: now,
          };
          groupsById.set(targetId, updated);
          groupIdsByLowerName.set(nextName.toLowerCase(), targetId);

          if (pendingNewGroups.has(targetId)) {
            pendingNewGroups.set(targetId, updated);
          } else {
            await applyMutationOp(tx, {
              kind: 'group.patch',
              id: targetId,
              patch: {
                name: nextName,
                description: nextDescription,
                enabled: nextEnabled,
                ...scheduleCheck.value,
              },
            });
          }
          pendingAuditLogs.push({
            action: 'group.update',
            targetType: 'Group',
            targetId,
            details: { name: nextName, enabled: nextEnabled },
          });
          break;
        }

        case 'group.delete': {
          if (account.role !== 'ADMIN') {
            throw new DraftPermissionError('ADMIN role required to delete groups');
          }
          const targetId =
            typeof op.id === 'string' ? (groupIdMap.get(op.id) ?? op.id) : '';
          if (!targetId) {
            throw new DraftValidationError('Group ID is required for group.delete', 400);
          }
          const existing = groupsById.get(targetId);
          if (!existing) {
            throw new DraftConflictError(
              'A group you deleted no longer exists on the server.'
            );
          }
          let unassignedCount = 0;
          for (const [devId, dev] of devicesById.entries()) {
            if (dev.groupId === targetId) {
              unassignedCount++;
              const nextDev = { ...dev, groupId: null, updatedAt: now };
              devicesById.set(devId, nextDev);
              if (pendingNewDevices.has(devId)) {
                pendingNewDevices.set(devId, nextDev);
              }
            }
          }
          groupsById.delete(targetId);
          groupIdsByLowerName.delete(existing.name.toLowerCase());
          if (pendingNewGroups.has(targetId)) {
            pendingNewGroups.delete(targetId);
          } else {
            await applyMutationOp(tx, { kind: 'group.delete', id: targetId });
          }
          pendingAuditLogs.push({
            action: 'group.delete',
            targetType: 'Group',
            targetId,
            details: {
              name: existing.name,
              unassignedDevices: unassignedCount,
            },
          });
          break;
        }

        case 'device.create': {
          const mac = normalizeMac(typeof op.mac === 'string' ? op.mac : '');
          const name = sanitizeEthersName(typeof op.name === 'string' ? op.name : '');
          const enabled = op.enabled !== false;
          const rawGroupId =
            typeof op.groupId === 'string' && op.groupId.trim() !== ''
              ? op.groupId.trim()
              : null;
          const targetGroupId = rawGroupId
            ? (groupIdMap.get(rawGroupId) ?? rawGroupId)
            : null;

          if (!mac) {
            throw new DraftValidationError(
              'Valid MAC address is required (AA:BB:CC:DD:EE:FF)',
              400
            );
          }
          if (!name) {
            throw new DraftValidationError('Valid ethers device name is required', 400);
          }
          if (!canManageGroup(account, targetGroupId)) {
            throw new DraftPermissionError(
              targetGroupId
                ? 'MANAGE permission required for the target group'
                : 'Only ADMIN accounts can create Ungrouped devices'
            );
          }
          if (targetGroupId && !groupsById.has(targetGroupId)) {
            throw new DraftConflictError(
              `Cannot add "${name}" because its target group no longer exists.`
            );
          }

          const dupMacId = deviceIdsByMac.get(mac);
          if (dupMacId) {
            const dupDev = devicesById.get(dupMacId)!;
            const dupGroup = dupDev.groupId ? groupsById.get(dupDev.groupId) : null;
            const formatted = formatDuplicateResult(
              account,
              {
                id: dupDev.id,
                name: dupDev.name,
                groupId: dupDev.groupId,
                groupName: dupGroup?.name ?? null,
              },
              ''
            );
            throw new DraftConflictError(`MAC ${formatted.message}`);
          }

          const dupNameId = deviceIdsByLowerName.get(name.toLowerCase());
          if (dupNameId) {
            const dupDev = devicesById.get(dupNameId)!;
            const dupGroup = dupDev.groupId ? groupsById.get(dupDev.groupId) : null;
            const formatted = formatDuplicateResult(
              account,
              {
                id: dupDev.id,
                name: dupDev.name,
                groupId: dupDev.groupId,
                groupName: dupGroup?.name ?? null,
              },
              ''
            );
            throw new DraftConflictError(`Name ${formatted.message}`);
          }

          const realId = newId('dev');
          if (typeof op.clientId === 'string' && op.clientId.trim()) {
            deviceIdMap.set(op.clientId.trim(), realId);
          }

          const deviceRec: DeviceSnapshotRecord = {
            id: realId,
            mac,
            name,
            enabled,
            groupId: targetGroupId,
            createdAt: now,
            updatedAt: now,
          };
          devicesById.set(realId, deviceRec);
          deviceIdsByMac.set(mac, realId);
          deviceIdsByLowerName.set(name.toLowerCase(), realId);
          pendingNewDevices.set(realId, deviceRec);
          pendingAuditLogs.push({
            action: 'device.create',
            targetType: 'Device',
            targetId: realId,
            details: {
              name,
              mac,
              groupId: targetGroupId,
              enabled,
            },
          });
          break;
        }

        case 'device.update': {
          const targetId =
            typeof op.id === 'string' ? (deviceIdMap.get(op.id) ?? op.id) : '';
          if (!targetId) {
            throw new DraftValidationError('Device ID is required for device.update', 400);
          }
          const existing = devicesById.get(targetId);
          if (!existing) {
            throw new DraftConflictError(
              'A device you edited no longer exists on the server. Discard or refresh and try again.'
            );
          }
          if (!canManageGroup(account, existing.groupId)) {
            throw new DraftPermissionError('MANAGE permission required for this device');
          }

          const patch = op.patch ?? {};
          const nextMac =
            patch.mac !== undefined ? normalizeMac(String(patch.mac)) : existing.mac;
          if (!nextMac) {
            throw new DraftValidationError('Invalid MAC address', 400);
          }
          const nextName =
            patch.name !== undefined
              ? sanitizeEthersName(String(patch.name))
              : existing.name;
          if (!nextName) {
            throw new DraftValidationError('Invalid ethers device name', 400);
          }

          let nextGroupId = existing.groupId;
          if (patch.groupId !== undefined) {
            const rawNextGroup =
              patch.groupId === null || patch.groupId === ''
                ? null
                : String(patch.groupId).trim();
            nextGroupId = rawNextGroup
              ? (groupIdMap.get(rawNextGroup) ?? rawNextGroup)
              : null;
          }

          if (!canManageGroup(account, nextGroupId)) {
            throw new DraftPermissionError('MANAGE permission required for the target group');
          }
          if (nextGroupId && !groupsById.has(nextGroupId)) {
            throw new DraftConflictError(
              `Cannot move "${nextName}" because the target group no longer exists.`
            );
          }

          if (nextMac !== existing.mac) {
            const dupMacId = deviceIdsByMac.get(nextMac);
            if (dupMacId && dupMacId !== targetId) {
              throw new DraftConflictError(`MAC ${nextMac} already exists`);
            }
          }
          if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
            const dupNameId = deviceIdsByLowerName.get(nextName.toLowerCase());
            if (dupNameId && dupNameId !== targetId) {
              throw new DraftConflictError(`Device name "${nextName}" already exists`);
            }
          }

          const nextEnabled =
            typeof patch.enabled === 'boolean' ? patch.enabled : existing.enabled;

          deviceIdsByMac.delete(existing.mac);
          deviceIdsByLowerName.delete(existing.name.toLowerCase());
          const updated: DeviceSnapshotRecord = {
            ...existing,
            mac: nextMac,
            name: nextName,
            enabled: nextEnabled,
            groupId: nextGroupId,
            updatedAt: now,
          };
          devicesById.set(targetId, updated);
          deviceIdsByMac.set(nextMac, targetId);
          deviceIdsByLowerName.set(nextName.toLowerCase(), targetId);

          if (pendingNewDevices.has(targetId)) {
            pendingNewDevices.set(targetId, updated);
          } else {
            if (nextGroupId && pendingNewGroups.has(nextGroupId)) {
              await flushPendingGroups();
            }
            await applyMutationOp(tx, {
              kind: 'device.patch',
              id: targetId,
              patch: {
                mac: nextMac,
                name: nextName,
                enabled: nextEnabled,
                groupId: nextGroupId,
              },
            });
          }
          pendingAuditLogs.push({
            action: 'device.update',
            targetType: 'Device',
            targetId,
            details: {
              name: nextName,
              mac: nextMac,
              enabled: nextEnabled,
              groupId: nextGroupId,
            },
          });
          break;
        }

        case 'device.delete': {
          const targetId =
            typeof op.id === 'string' ? (deviceIdMap.get(op.id) ?? op.id) : '';
          if (!targetId) {
            throw new DraftValidationError('Device ID is required for device.delete', 400);
          }
          const existing = devicesById.get(targetId);
          if (!existing) {
            throw new DraftConflictError(
              'A device you removed no longer exists on the server.'
            );
          }
          if (!canManageGroup(account, existing.groupId)) {
            throw new DraftPermissionError('MANAGE permission required to remove this device');
          }
          devicesById.delete(targetId);
          deviceIdsByMac.delete(existing.mac);
          deviceIdsByLowerName.delete(existing.name.toLowerCase());
          if (pendingNewDevices.has(targetId)) {
            pendingNewDevices.delete(targetId);
          } else {
            await applyMutationOp(tx, { kind: 'device.delete', id: targetId });
          }
          pendingAuditLogs.push({
            action: 'device.delete',
            targetType: 'Device',
            targetId,
            details: {
              name: existing.name,
              mac: existing.mac,
            },
          });
          break;
        }

        case 'settings.update': {
          const patch = op.patch ?? {};
          const hasTemplateUpdate = patch.baseFirewallTemplate !== undefined;
          const hasAllowAllUpdate =
            patch.allowAllMode !== undefined ||
            patch.allowAllUntil !== undefined ||
            patch.allowAllDuration !== undefined;

          if (hasTemplateUpdate && account.role !== 'ADMIN') {
            throw new DraftPermissionError('ADMIN role required to update firewall template');
          }
          if (hasAllowAllUpdate && !canAccessSettings(account)) {
            throw new DraftPermissionError('MANAGE permission or ADMIN role required to update access mode');
          }

          const forwardPatch: {
            baseFirewallTemplate?: string;
            allowAllMode?: boolean;
            allowAllUntil?: string | null;
            allowAllSetByRole?: AccountRole | null;
          } = {};

          if (typeof patch.baseFirewallTemplate === 'string') {
            if (
              !patch.baseFirewallTemplate.trim() ||
              !patch.baseFirewallTemplate.includes('config ') ||
              patch.baseFirewallTemplate.length > MAX_TEMPLATE_LENGTH
            ) {
              throw new DraftValidationError(
                'Base Firewall Template must contain valid OpenWrt UCI directives (max 64KB)',
                400
              );
            }
            forwardPatch.baseFirewallTemplate = patch.baseFirewallTemplate;
          }

          if (hasAllowAllUpdate) {
            const publishNowMs = Date.now();
            const maxDays = getAllowAllMaxDays(account.role);

            if (patch.allowAllMode === false) {
              if (account.role !== 'ADMIN' && liveAllowAllMode) {
                if (!liveAllowAllUntil) {
                  throw new DraftConflictError(
                    'Unlimited access is active and can only be turned off by an ADMIN.'
                  );
                }
                if (getRoleRank(account.role) < getRoleRank(liveAllowAllSetByRole)) {
                  throw new DraftConflictError(
                    `Access control is currently paused by ${liveAllowAllSetByRole} until ${formatDateTime12h(liveAllowAllUntil)} and cannot be turned off early.`
                  );
                }
              }
              forwardPatch.allowAllMode = false;
              forwardPatch.allowAllUntil = null;
              forwardPatch.allowAllSetByRole = null;
            } else if (patch.allowAllDuration != null) {
              const dur = patch.allowAllDuration;
              if (
                typeof dur !== 'object' ||
                (dur.unit !== 'hours' && dur.unit !== 'days') ||
                !Number.isInteger(dur.value) ||
                dur.value < 1
              ) {
                throw new DraftValidationError('Invalid duration preset', 400);
              }
              let targetMs: number;
              if (dur.unit === 'hours') {
                if (dur.value > 12) {
                  throw new DraftValidationError('Hours selection must be between 1 and 12', 400);
                }
                targetMs = publishNowMs + dur.value * 3_600_000;
              } else {
                if (maxDays !== null && dur.value > maxDays) {
                  throw new DraftPermissionError(
                    `${account.role} can pause access control for at most ${maxDays} days`
                  );
                }
                if (dur.value > 3650) {
                  throw new DraftValidationError('Days selection exceeds allowed range', 400);
                }
                targetMs = publishNowMs + dur.value * 86_400_000;
              }

              if (account.role !== 'ADMIN' && liveAllowAllMode) {
                if (!liveAllowAllUntil) {
                  throw new DraftConflictError(
                    'Unlimited access is currently active.'
                  );
                }
                const liveUntilMs = Date.parse(liveAllowAllUntil);
                if (Number.isFinite(liveUntilMs) && targetMs < liveUntilMs) {
                  throw new DraftConflictError(
                    `A longer access window is already active until ${formatDateTime12h(liveAllowAllUntil)}.`
                  );
                }
              }

              forwardPatch.allowAllMode = true;
              forwardPatch.allowAllUntil = new Date(targetMs).toISOString();
              forwardPatch.allowAllSetByRole = account.role;
            } else if (patch.allowAllUntil !== undefined) {
              if (patch.allowAllUntil === null) {
                if (account.role !== 'ADMIN') {
                  throw new DraftPermissionError('ADMIN role required for indefinite access');
                }
                forwardPatch.allowAllMode = true;
                forwardPatch.allowAllUntil = null;
                forwardPatch.allowAllSetByRole = 'ADMIN';
              } else {
                const targetMs = Date.parse(patch.allowAllUntil);
                if (!Number.isFinite(targetMs)) {
                  throw new DraftValidationError('Invalid expiration date and time', 400);
                }
                if (targetMs <= publishNowMs) {
                  throw new DraftValidationError(
                    'Chosen end date and time has already passed. Pick a future time.',
                    400
                  );
                }
                if (maxDays !== null && targetMs > publishNowMs + maxDays * 86_400_000) {
                  throw new DraftPermissionError(
                    `${account.role} can only choose up to ${formatDateTime12h(
                      new Date(publishNowMs + maxDays * 86_400_000).toISOString()
                    )}`
                  );
                }
                if (account.role !== 'ADMIN' && liveAllowAllMode) {
                  if (!liveAllowAllUntil) {
                    throw new DraftConflictError('Unlimited access is currently active.');
                  }
                  const liveUntilMs = Date.parse(liveAllowAllUntil);
                  if (Number.isFinite(liveUntilMs) && targetMs < liveUntilMs) {
                    throw new DraftConflictError(
                      `A longer access window is already active until ${formatDateTime12h(liveAllowAllUntil)}.`
                    );
                  }
                }
                forwardPatch.allowAllMode = true;
                forwardPatch.allowAllUntil = new Date(targetMs).toISOString();
                forwardPatch.allowAllSetByRole = account.role;
              }
            } else if (patch.allowAllMode === true) {
              if (account.role !== 'ADMIN') {
                throw new DraftPermissionError('ADMIN role required for indefinite access');
              }
              forwardPatch.allowAllMode = true;
              forwardPatch.allowAllUntil = null;
              forwardPatch.allowAllSetByRole = 'ADMIN';
            }

            if (forwardPatch.allowAllMode !== undefined) {
              liveAllowAllMode = forwardPatch.allowAllMode;
              liveAllowAllUntil = forwardPatch.allowAllUntil ?? null;
              liveAllowAllSetByRole = forwardPatch.allowAllSetByRole ?? null;
            }
          }

          if (
            forwardPatch.baseFirewallTemplate !== undefined ||
            forwardPatch.allowAllMode !== undefined
          ) {
            await applyMutationOp(tx, { kind: 'settings.patch', patch: forwardPatch });
            pendingAuditLogs.push({
              action: 'settings.update',
              targetType: 'RouterSettings',
              targetId: '1',
              details: {
                allowAllMode: forwardPatch.allowAllMode,
                allowAllUntil: forwardPatch.allowAllUntil ?? null,
                allowAllSetByRole: forwardPatch.allowAllSetByRole ?? null,
                templateChanged: forwardPatch.baseFirewallTemplate !== undefined,
              },
            });
          }
          break;
        }

        default:
          throw new DraftValidationError(
            `Unsupported operation kind: ${(op as { kind?: unknown }).kind}`,
            400
          );
      }
    }

    await flushPendingGroups();
    await flushPendingDevices();
    await writeAuditLogsBatch(tx, account, pendingAuditLogs);

    const afterSettings = await getRouterSettings(tx, { bypassCache: true });
    const allowAllChanged =
      rawBeforeSettings.allowAllMode !== afterSettings.allowAllMode ||
      rawBeforeSettings.allowAllUntil !== afterSettings.allowAllUntil;

    const latestMeta = await getLatestPublishedMeta(tx);
    const draft = await buildDraftConfig(tx);
    if (latestMeta && latestMeta.hash === draft.hash && !allowAllChanged) {
      throw new DraftValidationError(
        'No changes to firewall or ethers configuration to publish.',
        400
      );
    }

    await tx.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, snapshot_json, restored_from_version, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        pubId,
        draft.hash,
        draft.firewallText,
        draft.ethersText,
        JSON.stringify(draft.snapshot),
        account.id,
        authorLabel,
        now,
      ]
    );

    await tx.execute('DELETE FROM draft_actions');
    await tx.execute(
      'UPDATE router_settings SET has_unpublished_changes = FALSE, updated_at = ? WHERE id = 1',
      [now]
    );

    const latest = (await getLatestPublishedConfig(tx))!;

    await writeAuditLog(tx, account, 'config.publish', 'PublishedConfig', latest.id, {
      version: latest.version,
      hash: latest.hash.slice(0, 12),
      allowAllMode: draft.allowAllMode,
      operationCount: operations.length,
    });

    return latest;
  });

  setPublishedBodyCache(
    published.version,
    published.hash,
    published.firewallText,
    published.ethersText
  );

  return {
    published,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function applyPublishedConfigVersion(
  db: DbClient,
  account: Account,
  targetVersion: number
): Promise<{
  published: PublishedConfig;
  restoredFromVersion: number;
  discardedActionCount: number;
  draftState: DraftStateSummary;
}> {
  if (account.role !== 'ADMIN') {
    throw new DraftPermissionError('ADMIN role required to apply a previous config version');
  }

  const target = await getPublishedConfigByVersion(db, targetVersion);
  if (!target) {
    throw new DraftValidationError(`Config version v${targetVersion} was not found`, 404);
  }
  if (!target.snapshot) {
    throw new DraftValidationError(
      `Config v${targetVersion} does not have a restorable state snapshot.`,
      400
    );
  }

  const snapshot = target.snapshot;
  const now = new Date().toISOString();
  const authorLabel = formatActorLabel(account);
  const id = newId('pub');

  const result = await db.transaction(async (tx) => {
    await tx.queryOne('SELECT id FROM router_settings WHERE id = 1 FOR UPDATE');
    const pendingActions = await listDraftActions(tx);
    const discardedActionCount = pendingActions.filter((a) => !a.undone).length;

    // 1. Restore settings (clear any active Allow All timer per historical snapshot restore rule)
    await tx.execute(
      `UPDATE router_settings
       SET base_firewall_template = ?, allow_all_mode = ?, allow_all_until = NULL, allow_all_set_by_role = ?, has_unpublished_changes = FALSE, updated_at = ?
       WHERE id = 1`,
      [
        snapshot.baseFirewallTemplate,
        tx.bool(snapshot.allowAllMode),
        snapshot.allowAllMode ? 'ADMIN' : null,
        now,
      ]
    );

    // 2. Replace devices cleanly
    await tx.execute('DELETE FROM devices');

    // 3. Upsert snapshot groups first, and remove only deleted groups so surviving group_permissions stay intact
    const currentGroups = await listAllGroups(tx);
    const snapshotGroupIds = new Set(snapshot.groups.map((g) => g.id));

    if (snapshot.groups.length > 0) {
      for (const batch of chunkArray(snapshot.groups, 500)) {
        const groupParams: SqlParam[] = [];
        for (const g of batch) {
          groupParams.push(
            g.id,
            g.name,
            g.description ?? '',
            tx.bool(g.enabled),
            g.startDate ?? null,
            g.stopDate ?? null,
            g.startTime ?? null,
            g.stopTime ?? null,
            Array.isArray(g.weekdays) ? (g.weekdays as Weekday[]).join(',') : '',
            g.createdAt || now,
            now
          );
        }
        await tx.execute(
          `INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
           VALUES ${buildMultiRowValues(batch.length, 11)}
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             enabled = excluded.enabled,
             start_date = excluded.start_date,
             stop_date = excluded.stop_date,
             start_time = excluded.start_time,
             stop_time = excluded.stop_time,
             weekdays = excluded.weekdays,
             updated_at = excluded.updated_at`,
          groupParams
        );
      }
    }

    const removedGroupIds = currentGroups
      .filter((existingGroup) => !snapshotGroupIds.has(existingGroup.id))
      .map((existingGroup) => existingGroup.id);
    if (removedGroupIds.length > 0) {
      await tx.execute(
        `DELETE FROM groups WHERE id IN (${buildInPlaceholders(removedGroupIds.length)})`,
        removedGroupIds
      );
    }

    // 4. Restore devices from snapshot
    if (snapshot.devices.length > 0) {
      for (const batch of chunkArray(snapshot.devices, 500)) {
        const deviceParams: SqlParam[] = [];
        for (const d of batch) {
          deviceParams.push(
            d.id,
            d.mac,
            d.name,
            tx.bool(d.enabled),
            d.groupId ?? null,
            d.createdAt || now,
            now
          );
        }
        await tx.execute(
          `INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
           VALUES ${buildMultiRowValues(batch.length, 7)}
           ON CONFLICT(id) DO UPDATE SET
             mac = excluded.mac,
             name = excluded.name,
             enabled = excluded.enabled,
             group_id = excluded.group_id,
             updated_at = excluded.updated_at`,
          deviceParams
        );
      }
    }

    // 5. Build and publish new monotonic version
    const rebuilt = await buildDraftConfig(tx);

    await tx.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, snapshot_json, restored_from_version, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        rebuilt.hash,
        rebuilt.firewallText,
        rebuilt.ethersText,
        JSON.stringify(rebuilt.snapshot),
        targetVersion,
        account.id,
        authorLabel,
        now,
      ]
    );

    // 6. Clear draft undo/redo history
    await tx.execute('DELETE FROM draft_actions');

    const latest = (await getLatestPublishedConfig(tx))!;

    await writeAuditLog(tx, account, 'config.apply_version', 'PublishedConfig', latest.id, {
      restoredFromVersion: targetVersion,
      version: latest.version,
      hash: latest.hash.slice(0, 12),
      discardedActionCount,
    });

    return { latest, discardedActionCount };
  });

  setPublishedBodyCache(
    result.latest.version,
    result.latest.hash,
    result.latest.firewallText,
    result.latest.ethersText
  );

  return {
    published: result.latest,
    restoredFromVersion: targetVersion,
    discardedActionCount: result.discardedActionCount,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function getConfigPreview(db: DbQueryClient): Promise<ConfigPreviewResponse> {
  return cachedRead(db, 'preview', 'preview:current', SERVER_CACHE_TTL.entityMs, async () => {
    const [draft, published] = await Promise.all([
      buildDraftConfig(db),
      getLatestPublishedConfig(db),
    ]);

    return {
      draft: {
        firewallText: draft.firewallText,
        ethersText: draft.ethersText,
        hash: draft.hash,
      },
      published: published
        ? {
            version: published.version,
            hash: published.hash,
            firewallText: published.firewallText,
            ethersText: published.ethersText,
            createdAt: published.createdAt,
            publishedByName: published.publishedByName,
            restorable: published.restorable,
            restoredFromVersion: published.restoredFromVersion,
          }
        : null,
      hasChanges: !published || published.hash !== draft.hash,
      allowAllMode: draft.allowAllMode,
    };
  });
}
