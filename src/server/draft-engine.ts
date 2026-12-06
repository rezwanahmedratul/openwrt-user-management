import type { DatabaseSync } from 'node:sqlite';
import {
  computeConfigHash,
  generateEthers,
  generateFirewall,
} from '../lib/config-generator';
import { canUndoRedoAction } from '../lib/rbac';
import type {
  Account,
  ConfigPreviewResponse,
  DraftAction,
  DraftStateSummary,
  PublishedConfig,
} from '../lib/types';
import {
  getLatestHeartbeat,
  getLatestPublishedConfig,
  getRouterSettings,
  listAllDevices,
  listAllGroups,
  listDraftActions,
  newId,
  writeAuditLog,
} from './db';

export type MutationOp =
  | {
      kind: 'device.upsert';
      device: {
        id: string;
        mac: string;
        name: string;
        enabled: boolean;
        groupId: string | null;
        createdAt: string;
        updatedAt: string;
      };
    }
  | { kind: 'device.delete'; id: string }
  | {
      kind: 'devices.bulk_upsert';
      devices: Array<{
        id: string;
        mac: string;
        name: string;
        enabled: boolean;
        groupId: string | null;
        createdAt: string;
        updatedAt: string;
      }>;
    }
  | { kind: 'devices.bulk_delete'; ids: string[] }
  | {
      kind: 'group.upsert';
      group: {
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
      };
      restoreDeviceIds?: string[];
    }
  | { kind: 'group.delete'; id: string }
  | {
      kind: 'settings.update';
      baseFirewallTemplate: string;
      allowAllMode: boolean;
    };

export function buildDraftConfig(db: DatabaseSync): {
  firewallText: string;
  ethersText: string;
  hash: string;
  allowAllMode: boolean;
} {
  const settings = getRouterSettings(db);
  const groups = listAllGroups(db);
  const devices = listAllDevices(db);
  const firewallText = generateFirewall({
    baseFirewallTemplate: settings.baseFirewallTemplate,
    groups,
    devices,
    allowAllMode: settings.allowAllMode,
  });
  const ethersText = generateEthers(devices);
  const hash = computeConfigHash(firewallText, ethersText);
  return {
    firewallText,
    ethersText,
    hash,
    allowAllMode: settings.allowAllMode,
  };
}

export function refreshUnpublishedFlag(db: DatabaseSync): boolean {
  const draft = buildDraftConfig(db);
  const published = getLatestPublishedConfig(db);
  const hasChanges = !published || published.hash !== draft.hash;
  db.prepare(
    'UPDATE router_settings SET has_unpublished_changes = ?, updated_at = ? WHERE id = 1'
  ).run(hasChanges ? 1 : 0, new Date().toISOString());
  return hasChanges;
}

export function applyMutationOp(db: DatabaseSync, op: MutationOp): void {
  const now = new Date().toISOString();

  switch (op.kind) {
    case 'device.upsert': {
      const d = op.device;
      db.prepare(`
        INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          mac = excluded.mac,
          name = excluded.name,
          enabled = excluded.enabled,
          group_id = excluded.group_id,
          updated_at = excluded.updated_at
      `).run(d.id, d.mac, d.name, d.enabled ? 1 : 0, d.groupId, d.createdAt, now);
      return;
    }

    case 'device.delete': {
      db.prepare('DELETE FROM devices WHERE id = ?').run(op.id);
      return;
    }

    case 'devices.bulk_upsert': {
      const stmt = db.prepare(`
        INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          mac = excluded.mac,
          name = excluded.name,
          enabled = excluded.enabled,
          group_id = excluded.group_id,
          updated_at = excluded.updated_at
      `);
      for (const d of op.devices) {
        stmt.run(d.id, d.mac, d.name, d.enabled ? 1 : 0, d.groupId, d.createdAt, now);
      }
      return;
    }

    case 'devices.bulk_delete': {
      const stmt = db.prepare('DELETE FROM devices WHERE id = ?');
      for (const id of op.ids) {
        stmt.run(id);
      }
      return;
    }

    case 'group.upsert': {
      const g = op.group;
      db.prepare(`
        INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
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
          updated_at = excluded.updated_at
      `).run(
        g.id,
        g.name,
        g.description,
        g.enabled ? 1 : 0,
        g.startDate,
        g.stopDate,
        g.startTime,
        g.stopTime,
        g.weekdays.join(','),
        g.createdAt,
        now
      );

      if (op.restoreDeviceIds && op.restoreDeviceIds.length > 0) {
        const updateDev = db.prepare('UPDATE devices SET group_id = ?, updated_at = ? WHERE id = ?');
        for (const devId of op.restoreDeviceIds) {
          updateDev.run(g.id, now, devId);
        }
      }
      return;
    }

    case 'group.delete': {
      db.prepare('DELETE FROM groups WHERE id = ?').run(op.id);
      return;
    }

    case 'settings.update': {
      db.prepare(`
        UPDATE router_settings
        SET base_firewall_template = ?, allow_all_mode = ?, updated_at = ?
        WHERE id = 1
      `).run(op.baseFirewallTemplate, op.allowAllMode ? 1 : 0, now);
      return;
    }
  }
}

export function recordDraftAction(
  db: DatabaseSync,
  account: Account,
  actionType: string,
  summary: string,
  inverseOp: MutationOp,
  forwardOp: MutationOp
): void {
  // Prune any undone redo entries that belong to this actor (or all if ADMIN)
  if (account.role === 'ADMIN') {
    db.prepare('DELETE FROM draft_actions WHERE undone = 1').run();
  } else {
    db.prepare('DELETE FROM draft_actions WHERE undone = 1 AND actor_id = ?').run(account.id);
  }

  db.prepare(`
    INSERT INTO draft_actions (id, actor_id, action_type, summary, inverse_payload, forward_payload, undone, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    newId('drf'),
    account.id,
    actionType,
    summary,
    JSON.stringify(inverseOp),
    JSON.stringify(forwardOp),
    new Date().toISOString()
  );

  refreshUnpublishedFlag(db);
}

export function getDraftStateSummary(db: DatabaseSync, account: Account): DraftStateSummary {
  const settings = getRouterSettings(db);
  const actions = listDraftActions(db);
  const undoCandidate = [...actions]
    .reverse()
    .find((a) => !a.undone && canUndoRedoAction(account, a));
  const redoCandidate = actions.find((a) => a.undone && canUndoRedoAction(account, a));
  const published = getLatestPublishedConfig(db);
  const heartbeat = getLatestHeartbeat(db);
  const pendingActionCount = actions.filter((a) => !a.undone).length;

  return {
    hasUnpublishedChanges: settings.hasUnpublishedChanges,
    canUndo: Boolean(undoCandidate),
    canRedo: Boolean(redoCandidate),
    undoSummary: undoCandidate?.summary ?? null,
    redoSummary: redoCandidate?.summary ?? null,
    pendingActionCount,
    latestPublishedVersion: published?.version ?? 0,
    latestPublishedHash: published?.hash ?? null,
    routerAppliedVersion: heartbeat?.configVersion ?? null,
    routerOnline: heartbeat?.wanStatus === 'online',
    allowAllMode: settings.allowAllMode,
  };
}

export function undoDraftAction(
  db: DatabaseSync,
  account: Account
): { action: DraftAction; draftState: DraftStateSummary } | null {
  const actions = listDraftActions(db);
  const target = [...actions]
    .reverse()
    .find((a) => !a.undone && canUndoRedoAction(account, a));

  if (!target) return null;

  db.exec('BEGIN IMMEDIATE');
  try {
    applyMutationOp(db, target.inversePayload as unknown as MutationOp);
    db.prepare('UPDATE draft_actions SET undone = 1 WHERE id = ?').run(target.id);
    refreshUnpublishedFlag(db);
    writeAuditLog(db, account.id, 'draft.undo', 'DraftAction', target.id, {
      revertedAction: target.actionType,
      summary: target.summary,
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    action: target,
    draftState: getDraftStateSummary(db, account),
  };
}

export function redoDraftAction(
  db: DatabaseSync,
  account: Account
): { action: DraftAction; draftState: DraftStateSummary } | null {
  const actions = listDraftActions(db);
  const target = actions.find((a) => a.undone && canUndoRedoAction(account, a));

  if (!target) return null;

  db.exec('BEGIN IMMEDIATE');
  try {
    applyMutationOp(db, target.forwardPayload as unknown as MutationOp);
    db.prepare('UPDATE draft_actions SET undone = 0 WHERE id = ?').run(target.id);
    refreshUnpublishedFlag(db);
    writeAuditLog(db, account.id, 'draft.redo', 'DraftAction', target.id, {
      reappliedAction: target.actionType,
      summary: target.summary,
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    action: target,
    draftState: getDraftStateSummary(db, account),
  };
}

export function publishDraftConfig(
  db: DatabaseSync,
  account: Account
): { published: PublishedConfig; draftState: DraftStateSummary } {
  const draft = buildDraftConfig(db);
  const id = newId('pub');
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO published_configs (id, hash, firewall_text, ethers_text, published_by_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, draft.hash, draft.firewallText, draft.ethersText, account.id, now);

    db.prepare('DELETE FROM draft_actions').run();
    db.prepare(
      'UPDATE router_settings SET has_unpublished_changes = 0, updated_at = ? WHERE id = 1'
    ).run(now);

    const published = getLatestPublishedConfig(db)!;

    writeAuditLog(db, account.id, 'config.publish', 'PublishedConfig', published.id, {
      version: published.version,
      hash: published.hash.slice(0, 12),
      allowAllMode: draft.allowAllMode,
    });

    db.exec('COMMIT');
    return {
      published,
      draftState: getDraftStateSummary(db, account),
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getConfigPreview(db: DatabaseSync): ConfigPreviewResponse {
  const draft = buildDraftConfig(db);
  const published = getLatestPublishedConfig(db);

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
        }
      : null,
    hasChanges: !published || published.hash !== draft.hash,
    allowAllMode: draft.allowAllMode,
  };
}
