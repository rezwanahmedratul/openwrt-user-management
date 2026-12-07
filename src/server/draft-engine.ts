import {
  computeConfigHash,
  generateEthers,
  generateFirewall,
} from '../lib/config-generator.js';
import { canUndoRedoAction, canViewDraftAction } from '../lib/rbac.js';
import type {
  Account,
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
      }>;
    }
  | {
      kind: 'settings.update';
      baseFirewallTemplate: string;
      allowAllMode: boolean;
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
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(now);
      await db.execute(`UPDATE router_settings SET ${sets.join(', ')} WHERE id = 1`, params);
      return;
    }

    case 'settings.update': {
      await db.execute(
        `UPDATE router_settings
         SET base_firewall_template = ?, allow_all_mode = ?, updated_at = ?
         WHERE id = 1`,
        [op.baseFirewallTemplate, db.bool(op.allowAllMode), now]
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
  };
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

    // 1. Restore settings
    await tx.execute(
      `UPDATE router_settings
       SET base_firewall_template = ?, allow_all_mode = ?, has_unpublished_changes = FALSE, updated_at = ?
       WHERE id = 1`,
      [snapshot.baseFirewallTemplate, tx.bool(snapshot.allowAllMode), now]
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
