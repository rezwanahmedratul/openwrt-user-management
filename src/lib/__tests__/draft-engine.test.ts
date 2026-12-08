import { expect, test } from 'bun:test';
import { getAccountWithPermissions } from '../../server/account-store';
import {
  getRouterSettings,
  listAllDevices,
  listAllGroups,
  listPublishedConfigVersions,
} from '../../server/config-store';
import { listAuditLogs } from '../../server/telemetry-store';
import {
  applyPublishedConfigVersion,
  DraftConflictError,
  DraftPermissionError,
  DraftValidationError,
  getPublishStatus,
  publishBatchOperations,
} from '../../server/draft-engine';
import { createInMemoryTestDb } from './_memory-db';

test('getPublishStatus returns live version and Allow All status without querying draft_actions', async () => {
  const db = createInMemoryTestDb();
  try {
    const beforeLogLen = db.queryLog.length;
    const status = await getPublishStatus(db);
    expect(status.latestPublishedVersion).toBe(1);
    expect(status.hasUnpublishedChanges).toBe(false);
    expect(status.pendingActionCount).toBe(0);
    expect(status.canUndo).toBe(false);
    expect(status.canRedo).toBe(false);
    expect(status.allowAllMode).toBe(false);
    const executedSql = db.queryLog.slice(beforeLogLen).join('\n');
    expect(executedSql).not.toContain('draft_actions');
  } finally {
    await db.close();
  }
});

test('publishBatchOperations handles group.create, device.create, and group.delete cascade to Ungrouped', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const res = await publishBatchOperations(db, admin, [
      {
        kind: 'group.create',
        clientId: 'local_grp_1',
        name: 'Temp Group',
        description: 'Temporary',
        enabled: true,
        startDate: null,
        stopDate: null,
        startTime: null,
        stopTime: null,
        weekdays: [],
      },
      {
        kind: 'device.create',
        clientId: 'local_dev_1',
        mac: 'AA:BB:CC:DD:EE:41',
        name: 'Cascaded_Device',
        enabled: true,
        groupId: 'local_grp_1',
      },
      {
        kind: 'group.delete',
        id: 'local_grp_1',
      },
    ]);

    expect(res.published.version).toBe(2);
    const groups = await listAllGroups(db);
    expect(groups.some((g) => g.name === 'Temp Group')).toBe(false);
    const devices = await listAllDevices(db);
    const cascaded = devices.find((d) => d.mac === 'AA:BB:CC:DD:EE:41');
    expect(cascaded).toBeTruthy();
    expect(cascaded?.groupId).toBeNull();
  } finally {
    await db.close();
  }
});

test('publishBatchOperations enforces group.update RBAC for MANAGER vs MEMBER', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const manager = (await getAccountWithPermissions(db, 'acc_member_manager'))!;

    await expect(
      publishBatchOperations(db, manager, [
        {
          kind: 'group.update',
          id: 'grp_family',
          patch: { name: 'Family Updated By Member' },
        },
      ])
    ).rejects.toThrow(DraftPermissionError);

    // Promote to MANAGER with same MANAGE permission -> group.update succeeds
    const promotedManager = { ...manager, role: 'MANAGER' as const };

    const res = await publishBatchOperations(db, promotedManager, [
      {
        kind: 'group.update',
        id: 'grp_family',
        patch: { name: 'Family Updated By Manager' },
      },
      {
        kind: 'device.create',
        clientId: 'local_dev_mgr',
        mac: 'AA:BB:CC:DD:EE:42',
        name: 'Manager_Device',
        enabled: true,
        groupId: 'grp_family',
      },
    ]);
    expect(res.published.version).toBe(2);

    // Ensure ADMIN still sees updated group name
    const groups = await listAllGroups(db);
    expect(groups.find((g) => g.id === 'grp_family')?.name).toBe('Family Updated By Manager');
    expect(admin.role).toBe('ADMIN');
  } finally {
    await db.close();
  }
});

test('publishBatchOperations handles device.update cross-group moves and rolls back cleanly on 409 Conflict', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    await publishBatchOperations(db, admin, [
      {
        kind: 'group.create',
        clientId: 'local_grp_target',
        name: 'Workstation',
        description: '',
        enabled: true,
        startDate: null,
        stopDate: null,
        startTime: null,
        stopTime: null,
        weekdays: [],
      },
      {
        kind: 'device.create',
        clientId: 'local_dev_move',
        mac: 'AA:BB:CC:DD:EE:43',
        name: 'Work_Laptop',
        enabled: true,
        groupId: 'grp_family',
      },
    ]);

    const workGroup = (await listAllGroups(db)).find((g) => g.name === 'Workstation')!;
    const laptop = (await listAllDevices(db)).find((d) => d.mac === 'AA:BB:CC:DD:EE:43')!;

    // Cross-group move + conflict on second op -> entire transaction rolls back
    await expect(
      publishBatchOperations(db, admin, [
        {
          kind: 'device.update',
          id: laptop.id,
          patch: { groupId: workGroup.id, enabled: false },
        },
        {
          kind: 'device.create',
          clientId: 'local_dev_dup',
          mac: 'AA:BB:CC:DD:EE:43',
          name: 'Dup_Laptop',
          enabled: true,
          groupId: workGroup.id,
        },
      ])
    ).rejects.toThrow(DraftConflictError);

    const laptopAfterRollback = (await listAllDevices(db)).find((d) => d.id === laptop.id)!;
    expect(laptopAfterRollback.groupId).toBe('grp_family');
    expect(laptopAfterRollback.enabled).toBe(true);
  } finally {
    await db.close();
  }
});

test('publishBatchOperations allows settings.update timed Allow All Mode metadata-only publish', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const v2 = await publishBatchOperations(db, admin, [
      {
        kind: 'settings.update',
        patch: {
          allowAllMode: true,
          allowAllDuration: { unit: 'hours', value: 2 },
        },
      },
    ]);
    expect(v2.published.version).toBe(2);
    expect(v2.draftState.allowAllMode).toBe(true);
    expect(v2.draftState.allowAllUntil).toBeTruthy();

    // Extending to 6 hours leaves firewall text unchanged but publishes v3 cleanly
    const v3 = await publishBatchOperations(db, admin, [
      {
        kind: 'settings.update',
        patch: {
          allowAllMode: true,
          allowAllDuration: { unit: 'hours', value: 6 },
        },
      },
    ]);
    expect(v3.published.version).toBe(3);
  } finally {
    await db.close();
  }
});

test('applyPublishedConfigVersion enforces ADMIN, rejects legacy snapshots, restores state preserving surviving permissions, and logs audit', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const manager = (await getAccountWithPermissions(db, 'acc_member_manager'))!;

    // Legacy v1 has no snapshot_json -> rejected cleanly
    const versionsBefore = await listPublishedConfigVersions(db);
    expect(versionsBefore[0]?.version).toBe(1);
    expect(versionsBefore[0]?.restorable).toBe(false);
    await expect((() => applyPublishedConfigVersion(db, admin, 1))()).rejects.toThrow(DraftValidationError);

    // Publish v2 with one device in grp_family and allowAllMode = false
    const pubV2 = await publishBatchOperations(db, admin, [
      {
        kind: 'device.create',
        clientId: 'local_v2',
        mac: 'AA:BB:CC:DD:EE:51',
        name: 'V2_Console',
        enabled: true,
        groupId: 'grp_family',
      },
    ]);
    expect(pubV2.published.version).toBe(2);
    expect(pubV2.published.restorable).toBe(true);
    const v2DeviceId = (await listAllDevices(db)).find((d) => d.mac === 'AA:BB:CC:DD:EE:51')!.id;

    // Publish v3 with a temporary group, deleted V2_Console, new V3_TV, and allowAllMode = true
    const pubV3 = await publishBatchOperations(db, admin, [
      {
        kind: 'group.create',
        clientId: 'local_temp_v3',
        name: 'Temp V3',
        description: '',
        enabled: true,
        startDate: null,
        stopDate: null,
        startTime: null,
        stopTime: null,
        weekdays: [],
      },
      {
        kind: 'device.delete',
        id: v2DeviceId,
      },
      {
        kind: 'device.create',
        clientId: 'local_v3',
        mac: 'AA:BB:CC:DD:EE:52',
        name: 'V3_TV',
        enabled: true,
        groupId: 'local_temp_v3',
      },
      {
        kind: 'settings.update',
        patch: { allowAllMode: true },
      },
    ]);
    expect(pubV3.published.version).toBe(3);

    // MEMBER cannot apply a previous version
    await expect((() => applyPublishedConfigVersion(db, manager, 2))()).rejects.toThrow(DraftPermissionError);

    // ADMIN applies v2 -> restores v2 state, preserves grp_family permission, publishes v4
    const applied = await applyPublishedConfigVersion(db, admin, 2);
    expect(applied.published.version).toBe(4);
    expect(applied.published.restoredFromVersion).toBe(2);
    expect(applied.discardedActionCount).toBe(0);
    expect(applied.draftState.hasUnpublishedChanges).toBe(false);
    expect(applied.draftState.canUndo).toBe(false);
    expect(applied.draftState.canRedo).toBe(false);

    const devices = await listAllDevices(db);
    expect(devices.map((d) => d.id)).toEqual([v2DeviceId]);
    const groups = await listAllGroups(db);
    expect(groups.some((g) => g.name === 'Temp V3')).toBe(false);
    expect(groups.some((g) => g.id === 'grp_family')).toBe(true);

    const settings = await getRouterSettings(db);
    expect(settings.allowAllMode).toBe(false);

    // Surviving permission on grp_family was NOT wiped by group replacement
    const mgrAfterApply = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    expect(
      mgrAfterApply.groupPermissions.some(
        (p) => p.groupId === 'grp_family' && p.permission === 'MANAGE'
      )
    ).toBe(true);

    const auditLogs = await listAuditLogs(db, { limit: 10 });
    const applyLog = auditLogs.items.find((l) => l.action === 'config.apply_version');
    expect(applyLog).toBeTruthy();
    if (!applyLog) throw new Error('Expected applyLog');
    expect(applyLog.details.restoredFromVersion).toBe(2);
    expect(applyLog.details.version).toBe(4);
    expect(applyLog.details.discardedActionCount).toBe(0);
  } finally {
    await db.close();
  }
});

test('publishBatchOperations batches 7 groups + 57 devices without O(N) per-op DB round trips', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const beforeLogLen = db.queryLog.length;

    const ops: any[] = [];
    const groupNames = ['House', 'Laboni Fuppi', 'Neighbors', 'Relatives', 'Router', 'Server', 'Shimanto'];
    for (let g = 0; g < groupNames.length; g++) {
      ops.push({
        kind: 'group.create',
        clientId: `local_grp_${g}`,
        name: groupNames[g],
        description: '',
        enabled: true,
      });
    }
    for (let i = 0; i < 57; i++) {
      ops.push({
        kind: 'device.create',
        clientId: `local_dev_${i}`,
        mac: `AA:BB:CC:DD:${Math.floor(i / 256).toString(16).padStart(2, '0').toUpperCase()}:${(i % 256).toString(16).padStart(2, '0').toUpperCase()}`,
        name: `Device_${i}`,
        enabled: true,
        groupId: `local_grp_${i % groupNames.length}`,
      });
    }

    const res = await publishBatchOperations(db, admin, ops);
    const queryCount = db.queryLog.length - beforeLogLen;
    expect(res.published.version).toBe(2);
    expect(queryCount).toBeLessThanOrEqual(30);
  } finally {
    await db.close();
  }
});
