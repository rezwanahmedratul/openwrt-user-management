import {
  computeConfigHash,
  generateEthers,
  generateFirewall,
} from '../lib/config-generator.js';
import { canUndoRedoAction } from '../lib/rbac.js';
import type {
  Account,
  ConfigPreviewResponse,
  DraftAction,
  DraftStateSummary,
  PublishedConfig,
} from '../lib/types.js';
import {
  type DbClient,
  type DbQueryClient,
  formatActorLabel,
  getLatestHeartbeat,
  getLatestPublishedConfig,
  getLatestPublishedMeta,
  getRouterSettings,
  listAllDevices,
  listAllGroups,
  listDraftActions,
  newId,
  setPublishedBodyCache,
  writeAuditLog,
} from './db.js';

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

export async function buildDraftConfig(db: DbQueryClient): Promise<{
  firewallText: string;
  ethersText: string;
  hash: string;
  allowAllMode: boolean;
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
  return {
    firewallText,
    ethersText,
    hash,
    allowAllMode: settings.allowAllMode,
  };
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

    case 'device.delete': {
      await db.execute('DELETE FROM devices WHERE id = ?', [op.id]);
      return;
    }

    case 'devices.bulk_upsert': {
      const sql = `
        INSERT INTO devices (id, mac, name, enabled, group_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          mac = excluded.mac,
          name = excluded.name,
          enabled = excluded.enabled,
          group_id = excluded.group_id,
          updated_at = excluded.updated_at
      `;
      for (const d of op.devices) {
        await db.execute(sql, [
          d.id,
          d.mac,
          d.name,
          db.bool(d.enabled),
          d.groupId,
          d.createdAt,
          now,
        ]);
      }
      return;
    }

    case 'devices.bulk_delete': {
      for (const id of op.ids) {
        await db.execute('DELETE FROM devices WHERE id = ?', [id]);
      }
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
        for (const devId of op.restoreDeviceIds) {
          await db.execute('UPDATE devices SET group_id = ?, updated_at = ? WHERE id = ?', [
            g.id,
            now,
            devId,
          ]);
        }
      }
      return;
    }

    case 'group.delete': {
      await db.execute('DELETE FROM groups WHERE id = ?', [op.id]);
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

export async function recordDraftAction(
  db: DbQueryClient,
  account: Account,
  actionType: string,
  summary: string,
  inverseOp: MutationOp,
  forwardOp: MutationOp
): Promise<void> {
  if (account.role === 'ADMIN') {
    await db.execute('DELETE FROM draft_actions WHERE undone = TRUE');
  } else {
    await db.execute('DELETE FROM draft_actions WHERE undone = TRUE AND actor_id = ?', [
      account.id,
    ]);
  }

  await db.execute(
    `INSERT INTO draft_actions (id, actor_id, actor_label, action_type, summary, inverse_payload, forward_payload, undone, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId('drf'),
      account.id,
      formatActorLabel(account),
      actionType,
      summary,
      JSON.stringify(inverseOp),
      JSON.stringify(forwardOp),
      db.bool(false),
      new Date().toISOString(),
    ]
  );

  await refreshUnpublishedFlag(db);
}

export async function getDraftStateSummary(
  db: DbQueryClient,
  account: Account
): Promise<DraftStateSummary> {
  const [settings, actions, publishedMeta, heartbeat] = await Promise.all([
    getRouterSettings(db),
    listDraftActions(db),
    getLatestPublishedMeta(db),
    getLatestHeartbeat(db),
  ]);
  const undoCandidate = [...actions]
    .reverse()
    .find((a) => !a.undone && canUndoRedoAction(account, a));
  const redoCandidate = actions.find((a) => a.undone && canUndoRedoAction(account, a));
  const pendingActionCount = actions.filter((a) => !a.undone).length;

  return {
    hasUnpublishedChanges: settings.hasUnpublishedChanges,
    canUndo: Boolean(undoCandidate),
    canRedo: Boolean(redoCandidate),
    undoSummary: undoCandidate?.summary ?? null,
    redoSummary: redoCandidate?.summary ?? null,
    pendingActionCount,
    latestPublishedVersion: publishedMeta?.version ?? 0,
    latestPublishedHash: publishedMeta?.hash ?? null,
    routerAppliedVersion: heartbeat?.configVersion ?? null,
    routerOnline: heartbeat?.wanStatus === 'online',
    allowAllMode: settings.allowAllMode,
  };
}

export async function undoDraftAction(
  db: DbClient,
  account: Account
): Promise<{ action: DraftAction; draftState: DraftStateSummary } | null> {
  const actions = await listDraftActions(db);
  const target = [...actions]
    .reverse()
    .find((a) => !a.undone && canUndoRedoAction(account, a));

  if (!target) return null;

  await db.transaction(async (tx) => {
    await applyMutationOp(tx, target.inversePayload as unknown as MutationOp);
    await tx.execute('UPDATE draft_actions SET undone = TRUE WHERE id = ?', [target.id]);
    await refreshUnpublishedFlag(tx);
    await writeAuditLog(tx, account, 'draft.undo', 'DraftAction', target.id, {
      revertedAction: target.actionType,
      summary: target.summary,
    });
  });

  return {
    action: target,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function redoDraftAction(
  db: DbClient,
  account: Account
): Promise<{ action: DraftAction; draftState: DraftStateSummary } | null> {
  const actions = await listDraftActions(db);
  const target = actions.find((a) => a.undone && canUndoRedoAction(account, a));

  if (!target) return null;

  await db.transaction(async (tx) => {
    await applyMutationOp(tx, target.forwardPayload as unknown as MutationOp);
    await tx.execute('UPDATE draft_actions SET undone = FALSE WHERE id = ?', [target.id]);
    await refreshUnpublishedFlag(tx);
    await writeAuditLog(tx, account, 'draft.redo', 'DraftAction', target.id, {
      reappliedAction: target.actionType,
      summary: target.summary,
    });
  });

  return {
    action: target,
    draftState: await getDraftStateSummary(db, account),
  };
}

export async function publishDraftConfig(
  db: DbClient,
  account: Account
): Promise<{ published: PublishedConfig; draftState: DraftStateSummary }> {
  const draft = await buildDraftConfig(db);
  const id = newId('pub');
  const now = new Date().toISOString();
  const authorLabel = formatActorLabel(account);

  const published = await db.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, draft.hash, draft.firewallText, draft.ethersText, account.id, authorLabel, now]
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

export async function getConfigPreview(db: DbQueryClient): Promise<ConfigPreviewResponse> {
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
        }
      : null,
    hasChanges: !published || published.hash !== draft.hash,
    allowAllMode: draft.allowAllMode,
  };
}
