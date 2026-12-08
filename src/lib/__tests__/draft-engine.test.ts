import { expect, test } from 'bun:test';
import {
  deleteAccountPreservingHistory,
  getAccountByEmail,
  getAccountWithPermissions,
  getRouterSettings,
  listAllDevices,
  listAllGroups,
  listAuditLogs,
  listPublishedConfigVersions,
} from '../../server/db';
import {
  DraftConflictError,
  DraftPermissionError,
  DraftValidationError,
  applyMutationOp,
  applyPublishedConfigVersion,
  getConfigPreview,
  getDraftStateSummary,
  listVisibleDraftActions,
  publishDraftConfig,
  recordDraftAction,
  redoDraftAction,
  undoDraftAction,
} from '../../server/draft-engine';
import { createInMemoryTestDb } from './_memory-db';

test('draft undo, redo, preview diff, and publish lifecycle', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = await getAccountByEmail(db, 'admin@example.com');
    expect(admin).toBeTruthy();
    if (!admin) throw new Error('Expected admin');

    const initialDraft = await getDraftStateSummary(db, admin);
    expect(initialDraft.hasUnpublishedChanges).toBe(false);
    expect(initialDraft.latestPublishedVersion).toBe(1);
    expect(initialDraft.canUndo).toBe(false);

    const now = new Date().toISOString();
    const newDev = {
      id: 'dev_test_1',
      mac: 'AA:BB:CC:DD:EE:01',
      name: 'Living_Room_TV',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };

    await applyMutationOp(db, { kind: 'device.upsert', device: newDev });
    await recordDraftAction(
      db,
      admin,
      'device.create',
      'Added Living_Room_TV',
      { kind: 'device.delete', id: newDev.id },
      { kind: 'device.upsert', device: newDev }
    );

    let state = await getDraftStateSummary(db, admin);
    expect(state.hasUnpublishedChanges).toBe(true);
    expect(state.canUndo).toBe(true);
    expect(state.canRedo).toBe(false);

    const previewBeforeUndo = await getConfigPreview(db);
    expect(previewBeforeUndo.hasChanges).toBe(true);
    expect(previewBeforeUndo.draft.ethersText).toMatch(/AA:BB:CC:DD:EE:01 Living_Room_TV/);
    expect(previewBeforeUndo.draft.firewallText).toMatch(/list src_mac 'AA:BB:CC:DD:EE:01'/);

    // Undo restores exact published state
    const undone = await undoDraftAction(db, admin);
    expect(undone).toBeTruthy();
    if (!undone) throw new Error('Expected undone result');
    expect(undone.draftState.hasUnpublishedChanges).toBe(false);
    expect(undone.draftState.canUndo).toBe(false);
    expect(undone.draftState.canRedo).toBe(true);
    expect((await listAllDevices(db)).some((d) => d.id === newDev.id)).toBe(false);

    // Redo re-applies device
    const redone = await redoDraftAction(db, admin);
    expect(redone).toBeTruthy();
    if (!redone) throw new Error('Expected redone result');
    expect(redone.draftState.hasUnpublishedChanges).toBe(true);
    expect((await listAllDevices(db)).some((d) => d.id === newDev.id)).toBe(true);

    // Publish increments version and clears draft undo/redo stack
    const pub = await publishDraftConfig(db, admin);
    expect(pub.published.version).toBe(2);
    expect(pub.draftState.hasUnpublishedChanges).toBe(false);
    expect(pub.draftState.canUndo).toBe(false);
    expect(pub.draftState.canRedo).toBe(false);
    expect(pub.draftState.latestPublishedVersion).toBe(2);

    state = await getDraftStateSummary(db, admin);
    expect(state.pendingActionCount).toBe(0);
  } finally {
    await db.close();
  }
});

test('MEMBER can only undo their own draft steps while ADMIN can undo any step including orphaned actions', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountByEmail(db, 'admin@example.com'))!;
    const manager = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    const now = new Date().toISOString();

    const memberDev = {
      id: 'dev_member_orphan',
      mac: 'AA:BB:CC:DD:EE:11',
      name: 'Member_Phone',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };

    await applyMutationOp(db, { kind: 'device.upsert', device: memberDev });
    await recordDraftAction(
      db,
      manager,
      'device.create',
      'Added Member_Phone',
      { kind: 'device.delete', id: memberDev.id },
      { kind: 'device.upsert', device: memberDev }
    );

    // Delete manager account while draft action is unpublished (orphans actor_id -> NULL)
    await deleteAccountPreservingHistory(db, admin, manager);

    // ADMIN can still undo and redo the orphaned DraftAction
    expect((await getDraftStateSummary(db, admin)).canUndo).toBe(true);
    const undone = await undoDraftAction(db, admin);
    expect(undone).toBeTruthy();
    expect((await listAllDevices(db)).some((d) => d.id === memberDev.id)).toBe(false);

    const redone = await redoDraftAction(db, admin);
    expect(redone).toBeTruthy();
    expect((await listAllDevices(db)).some((d) => d.id === memberDev.id)).toBe(true);
  } finally {
    await db.close();
  }
});

test('multi-operator out-of-order undo conflict, admin redo lock, and selective redo clearing', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const manager = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    const now = new Date().toISOString();

    const sharedDev = {
      id: 'dev_shared_1',
      mac: 'AA:BB:CC:DD:EE:31',
      name: 'Shared_TV',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: sharedDev });
    await recordDraftAction(
      db,
      manager,
      'device.create',
      'Added Shared_TV',
      { kind: 'device.delete', id: sharedDev.id },
      { kind: 'device.upsert', device: sharedDev }
    );

    // Admin subsequently toggles the same device
    await applyMutationOp(db, {
      kind: 'device.patch',
      id: sharedDev.id,
      patch: { enabled: false },
    });
    await recordDraftAction(
      db,
      admin,
      'device.toggle',
      'Blocked Shared_TV',
      { kind: 'device.patch', id: sharedDev.id, patch: { enabled: true } },
      { kind: 'device.patch', id: sharedDev.id, patch: { enabled: false } },
      { entityKeys: [`device:${sharedDev.id}`], targetGroupIds: ['grp_family'] }
    );

    // Manager trying to undo their earlier action gets a 409 DraftConflictError
    const mgrState = await getDraftStateSummary(db, manager);
    expect(mgrState.undoBlockedReason?.includes('Blocked Shared_TV')).toBeTruthy();
    await expect((() => undoDraftAction(db, manager))()).rejects.toThrow(DraftConflictError);

    // Admin undoes Admin's own action, then Admin undoes Manager's action (sets undoneByAdmin = true)
    await undoDraftAction(db, admin);
    await undoDraftAction(db, admin);
    expect((await listAllDevices(db)).some((d) => d.id === sharedDev.id)).toBe(false);

    // Manager cannot redo an action undone by an ADMIN, while ADMIN can redo it
    const mgrAfterAdminUndo = await getDraftStateSummary(db, manager);
    expect(mgrAfterAdminUndo.canRedo).toBe(false);
    const visibleForMgr = await listVisibleDraftActions(db, manager);
    expect(visibleForMgr.some((a) => a.summary === 'Added Shared_TV' && a.undoneByAdmin && !a.canRedo)).toBeTruthy();

    const adminState = await getDraftStateSummary(db, admin);
    expect(adminState.canRedo).toBe(true);
    await redoDraftAction(db, admin);
    expect((await listAllDevices(db)).some((d) => d.id === sharedDev.id)).toBe(true);

    // Selective redo clearing: Manager creates & undoes an unrelated device; Admin editing a different entity does NOT wipe Manager's redo
    const mgrOwnDev = {
      id: 'dev_mgr_own',
      mac: 'AA:BB:CC:DD:EE:32',
      name: 'Mgr_Tablet',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: mgrOwnDev });
    await recordDraftAction(
      db,
      manager,
      'device.create',
      'Added Mgr_Tablet',
      { kind: 'device.delete', id: mgrOwnDev.id },
      { kind: 'device.upsert', device: mgrOwnDev }
    );
    await undoDraftAction(db, manager);
    expect((await getDraftStateSummary(db, manager)).canRedo).toBe(true);

    const adminLabDev = {
      id: 'dev_admin_lab',
      mac: 'AA:BB:CC:DD:EE:33',
      name: 'Lab_Server',
      enabled: true,
      groupId: 'grp_homelab',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: adminLabDev });
    await recordDraftAction(
      db,
      admin,
      'device.create',
      'Added Lab_Server',
      { kind: 'device.delete', id: adminLabDev.id },
      { kind: 'device.upsert', device: adminLabDev }
    );

    expect((await getDraftStateSummary(db, manager)).canRedo).toBe(true);
    await redoDraftAction(db, manager);
    expect((await listAllDevices(db)).some((d) => d.id === mgrOwnDev.id)).toBe(true);
  } finally {
    await db.close();
  }
});

test('group.delete undo restores GroupPermissions and only re-attaches Ungrouped devices, and uniqueness pre-checks fail cleanly', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const now = new Date().toISOString();

    const devStayUngrouped = {
      id: 'dev_fam_1',
      mac: 'AA:BB:CC:DD:EE:41',
      name: 'Fam_Phone',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    const devMovedLater = {
      id: 'dev_fam_2',
      mac: 'AA:BB:CC:DD:EE:42',
      name: 'Fam_Laptop',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: devStayUngrouped });
    await applyMutationOp(db, { kind: 'device.upsert', device: devMovedLater });

    const familyGroup = (await listAllGroups(db)).find((g) => g.id === 'grp_family')!;

    // Delete grp_family with snapshot of devices + permissions
    await applyMutationOp(db, { kind: 'group.delete', id: 'grp_family' });
    await recordDraftAction(
      db,
      admin,
      'group.delete',
      'Deleted group Family Devices',
      {
        kind: 'group.upsert',
        group: familyGroup,
        restoreDeviceIds: [devStayUngrouped.id, devMovedLater.id],
        restorePermissions: [
          { id: 'gp_1', accountId: 'acc_member_manager', permission: 'MANAGE' },
          { id: 'gp_deleted', accountId: 'acc_nonexistent', permission: 'VIEW' },
        ],
      },
      { kind: 'group.delete', id: 'grp_family' },
      {
        entityKeys: ['group:grp_family'],
        targetGroupIds: ['grp_family'],
      }
    );

    // Move devMovedLater into grp_homelab before undoing the group deletion
    await applyMutationOp(db, {
      kind: 'device.patch',
      id: devMovedLater.id,
      patch: { groupId: 'grp_homelab' },
    });

    await undoDraftAction(db, admin);

    const devicesAfterUndo = await listAllDevices(db);
    expect(devicesAfterUndo.find((d) => d.id === devStayUngrouped.id)?.groupId).toBe('grp_family');
    expect(devicesAfterUndo.find((d) => d.id === devMovedLater.id)?.groupId).toBe('grp_homelab');

    const managerAfterUndo = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    expect(managerAfterUndo.groupPermissions.some(
        (p) => p.groupId === 'grp_family' && p.permission === 'MANAGE'
      )).toBe(true);

    // Uniqueness collision on device restore throws DraftConflictError
    await applyMutationOp(db, { kind: 'device.delete', id: devStayUngrouped.id });
    await recordDraftAction(
      db,
      admin,
      'device.delete',
      'Removed Fam_Phone',
      { kind: 'device.upsert', device: devStayUngrouped },
      { kind: 'device.delete', id: devStayUngrouped.id }
    );
    await applyMutationOp(db, {
      kind: 'device.upsert',
      device: {
        id: 'dev_collider',
        mac: devStayUngrouped.mac,
        name: 'Other_Name',
        enabled: true,
        groupId: 'grp_homelab',
        createdAt: now,
        updatedAt: now,
      },
    });

    await expect((() => undoDraftAction(db, admin))()).rejects.toThrow(DraftConflictError);
  } finally {
    await db.close();
  }
});

test('empty group draft remains undoable/redoable even when hasUnpublishedChanges is false, and Publish clears draft stack', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const now = new Date().toISOString();

    const emptyGroup = {
      id: 'grp_empty_1',
      name: 'Empty Draft Group',
      description: 'Notes only',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
      createdAt: now,
      updatedAt: now,
    };

    await applyMutationOp(db, { kind: 'group.upsert', group: emptyGroup });
    await recordDraftAction(
      db,
      admin,
      'group.create',
      'Created group Empty Draft Group',
      { kind: 'group.delete', id: emptyGroup.id },
      { kind: 'group.upsert', group: emptyGroup }
    );

    const stateAfterCreate = await getDraftStateSummary(db, admin);
    expect(stateAfterCreate.hasUnpublishedChanges).toBe(false);
    expect(stateAfterCreate.canUndo).toBe(true);
    expect(stateAfterCreate.pendingActionCount).toBe(1);

    const undone = await undoDraftAction(db, admin);
    expect(undone).toBeTruthy();
    if (!undone) throw new Error('Expected undone result');
    expect(undone.draftState.canUndo).toBe(false);
    expect(undone.draftState.canRedo).toBe(true);
    expect((await listAllGroups(db)).some((g) => g.id === emptyGroup.id)).toBe(false);

    const redone = await redoDraftAction(db, admin);
    expect(redone).toBeTruthy();
    expect((await listAllGroups(db)).some((g) => g.id === emptyGroup.id)).toBe(true);

    const pub = await publishDraftConfig(db, admin);
    expect(pub.draftState.canUndo).toBe(false);
    expect(pub.draftState.canRedo).toBe(false);
  } finally {
    await db.close();
  }
});

test('applyPublishedConfigVersion enforces ADMIN, rejects legacy snapshots, restores state preserving surviving permissions, clears drafts, and logs audit', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountWithPermissions(db, 'acc_admin_primary'))!;
    const manager = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    const now = new Date().toISOString();

    // Legacy v1 has no snapshot_json -> rejected cleanly
    const versionsBefore = await listPublishedConfigVersions(db);
    expect(versionsBefore[0]?.version).toBe(1);
    expect(versionsBefore[0]?.restorable).toBe(false);
    await expect((() => applyPublishedConfigVersion(db, admin, 1))()).rejects.toThrow(DraftValidationError);

    // Publish v2 with one device in grp_family and allowAllMode = false
    const devV2 = {
      id: 'dev_v2',
      mac: 'AA:BB:CC:DD:EE:51',
      name: 'V2_Console',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: devV2 });
    const pubV2 = await publishDraftConfig(db, admin);
    expect(pubV2.published.version).toBe(2);
    expect(pubV2.published.restorable).toBe(true);

    // Publish v3 with a temporary group, deleted dev_v2, new dev_v3, and allowAllMode = true
    const tempGroup = {
      id: 'grp_temp_v3',
      name: 'Temp V3',
      description: '',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
      createdAt: now,
      updatedAt: now,
    };
    const devV3 = {
      id: 'dev_v3',
      mac: 'AA:BB:CC:DD:EE:52',
      name: 'V3_TV',
      enabled: true,
      groupId: 'grp_temp_v3',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'group.upsert', group: tempGroup });
    await applyMutationOp(db, { kind: 'device.delete', id: devV2.id });
    await applyMutationOp(db, { kind: 'device.upsert', device: devV3 });
    await applyMutationOp(db, { kind: 'settings.patch', patch: { allowAllMode: true } });
    const pubV3 = await publishDraftConfig(db, admin);
    expect(pubV3.published.version).toBe(3);

    // Add an unpublished draft edit after v3
    const devDraft = {
      id: 'dev_draft_discard',
      mac: 'AA:BB:CC:DD:EE:53',
      name: 'Draft_Phone',
      enabled: true,
      groupId: 'grp_family',
      createdAt: now,
      updatedAt: now,
    };
    await applyMutationOp(db, { kind: 'device.upsert', device: devDraft });
    await recordDraftAction(
      db,
      admin,
      'device.create',
      'Added Draft_Phone',
      { kind: 'device.delete', id: devDraft.id },
      { kind: 'device.upsert', device: devDraft }
    );

    // MEMBER cannot apply a previous version
    await expect((() => applyPublishedConfigVersion(db, manager, 2))()).rejects.toThrow(DraftPermissionError);

    // ADMIN applies v2 -> restores v2 state, discards draft_actions, preserves grp_family permission, publishes v4
    const applied = await applyPublishedConfigVersion(db, admin, 2);
    expect(applied.published.version).toBe(4);
    expect(applied.published.restoredFromVersion).toBe(2);
    expect(applied.discardedActionCount).toBe(1);
    expect(applied.draftState.hasUnpublishedChanges).toBe(false);
    expect(applied.draftState.canUndo).toBe(false);
    expect(applied.draftState.canRedo).toBe(false);

    const devices = await listAllDevices(db);
    expect(devices.map((d) => d.id)).toEqual([devV2.id]);
    const groups = await listAllGroups(db);
    expect(groups.some((g) => g.id === 'grp_temp_v3')).toBe(false);
    expect(groups.some((g) => g.id === 'grp_family')).toBe(true);

    const settings = await getRouterSettings(db);
    expect(settings.allowAllMode).toBe(false);

    // Surviving permission on grp_family was NOT wiped by group replacement
    const mgrAfterApply = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    expect(mgrAfterApply.groupPermissions.some(
        (p) => p.groupId === 'grp_family' && p.permission === 'MANAGE'
      )).toBe(true);

    const auditLogs = await listAuditLogs(db, { limit: 10 });
    const applyLog = auditLogs.items.find((l) => l.action === 'config.apply_version');
    expect(applyLog).toBeTruthy();
    if (!applyLog) throw new Error('Expected applyLog');
    expect(applyLog.details.restoredFromVersion).toBe(2);
    expect(applyLog.details.version).toBe(4);
    expect(applyLog.details.discardedActionCount).toBe(1);
  } finally {
    await db.close();
  }
});

test('publishBatchOperations batches 7 groups + 57 devices without O(N) per-op DB round trips', async () => {
  const { publishBatchOperations } = await import('../../server/draft-engine');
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

