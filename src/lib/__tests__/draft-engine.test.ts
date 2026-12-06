import test from 'node:test';
import assert from 'node:assert/strict';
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
    const admin = await getAccountByEmail(db, 'internetopenwrt@gmail.com');
    assert.ok(admin, 'Seeded admin should exist');

    const initialDraft = await getDraftStateSummary(db, admin);
    assert.equal(initialDraft.hasUnpublishedChanges, false);
    assert.equal(initialDraft.latestPublishedVersion, 1);
    assert.equal(initialDraft.canUndo, false);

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
    assert.equal(state.hasUnpublishedChanges, true);
    assert.equal(state.canUndo, true);
    assert.equal(state.canRedo, false);

    const previewBeforeUndo = await getConfigPreview(db);
    assert.equal(previewBeforeUndo.hasChanges, true);
    assert.match(previewBeforeUndo.draft.ethersText, /AA:BB:CC:DD:EE:01 Living_Room_TV/);
    assert.match(previewBeforeUndo.draft.firewallText, /list src_mac 'AA:BB:CC:DD:EE:01'/);

    // Undo restores exact published state
    const undone = await undoDraftAction(db, admin);
    assert.ok(undone);
    assert.equal(undone.draftState.hasUnpublishedChanges, false);
    assert.equal(undone.draftState.canUndo, false);
    assert.equal(undone.draftState.canRedo, true);
    assert.equal((await listAllDevices(db)).some((d) => d.id === newDev.id), false);

    // Redo re-applies device
    const redone = await redoDraftAction(db, admin);
    assert.ok(redone);
    assert.equal(redone.draftState.hasUnpublishedChanges, true);
    assert.equal((await listAllDevices(db)).some((d) => d.id === newDev.id), true);

    // Publish increments version and clears draft undo/redo stack
    const pub = await publishDraftConfig(db, admin);
    assert.equal(pub.published.version, 2);
    assert.equal(pub.draftState.hasUnpublishedChanges, false);
    assert.equal(pub.draftState.canUndo, false);
    assert.equal(pub.draftState.canRedo, false);
    assert.equal(pub.draftState.latestPublishedVersion, 2);

    state = await getDraftStateSummary(db, admin);
    assert.equal(state.pendingActionCount, 0);
  } finally {
    await db.close();
  }
});

test('MEMBER can only undo their own draft steps while ADMIN can undo any step including orphaned actions', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountByEmail(db, 'internetopenwrt@gmail.com'))!;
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
    assert.equal((await getDraftStateSummary(db, admin)).canUndo, true);
    const undone = await undoDraftAction(db, admin);
    assert.ok(undone);
    assert.equal((await listAllDevices(db)).some((d) => d.id === memberDev.id), false);

    const redone = await redoDraftAction(db, admin);
    assert.ok(redone);
    assert.equal((await listAllDevices(db)).some((d) => d.id === memberDev.id), true);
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
    assert.ok(mgrState.undoBlockedReason?.includes('Blocked Shared_TV'));
    await assert.rejects(() => undoDraftAction(db, manager), DraftConflictError);

    // Admin undoes Admin's own action, then Admin undoes Manager's action (sets undoneByAdmin = true)
    await undoDraftAction(db, admin);
    await undoDraftAction(db, admin);
    assert.equal((await listAllDevices(db)).some((d) => d.id === sharedDev.id), false);

    // Manager cannot redo an action undone by an ADMIN, while ADMIN can redo it
    const mgrAfterAdminUndo = await getDraftStateSummary(db, manager);
    assert.equal(mgrAfterAdminUndo.canRedo, false);
    const visibleForMgr = await listVisibleDraftActions(db, manager);
    assert.ok(
      visibleForMgr.some((a) => a.summary === 'Added Shared_TV' && a.undoneByAdmin && !a.canRedo)
    );

    const adminState = await getDraftStateSummary(db, admin);
    assert.equal(adminState.canRedo, true);
    await redoDraftAction(db, admin);
    assert.equal((await listAllDevices(db)).some((d) => d.id === sharedDev.id), true);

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
    assert.equal((await getDraftStateSummary(db, manager)).canRedo, true);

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

    assert.equal((await getDraftStateSummary(db, manager)).canRedo, true);
    await redoDraftAction(db, manager);
    assert.equal((await listAllDevices(db)).some((d) => d.id === mgrOwnDev.id), true);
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
    assert.equal(
      devicesAfterUndo.find((d) => d.id === devStayUngrouped.id)?.groupId,
      'grp_family'
    );
    assert.equal(
      devicesAfterUndo.find((d) => d.id === devMovedLater.id)?.groupId,
      'grp_homelab'
    );

    const managerAfterUndo = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    assert.equal(
      managerAfterUndo.groupPermissions.some(
        (p) => p.groupId === 'grp_family' && p.permission === 'MANAGE'
      ),
      true
    );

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

    await assert.rejects(() => undoDraftAction(db, admin), DraftConflictError);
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
    assert.equal(stateAfterCreate.hasUnpublishedChanges, false);
    assert.equal(stateAfterCreate.canUndo, true);
    assert.equal(stateAfterCreate.pendingActionCount, 1);

    const undone = await undoDraftAction(db, admin);
    assert.ok(undone);
    assert.equal(undone.draftState.canUndo, false);
    assert.equal(undone.draftState.canRedo, true);
    assert.equal((await listAllGroups(db)).some((g) => g.id === emptyGroup.id), false);

    const redone = await redoDraftAction(db, admin);
    assert.ok(redone);
    assert.equal((await listAllGroups(db)).some((g) => g.id === emptyGroup.id), true);

    const pub = await publishDraftConfig(db, admin);
    assert.equal(pub.draftState.canUndo, false);
    assert.equal(pub.draftState.canRedo, false);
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
    assert.equal(versionsBefore[0]?.version, 1);
    assert.equal(versionsBefore[0]?.restorable, false);
    await assert.rejects(
      () => applyPublishedConfigVersion(db, admin, 1),
      DraftValidationError
    );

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
    assert.equal(pubV2.published.version, 2);
    assert.equal(pubV2.published.restorable, true);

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
    assert.equal(pubV3.published.version, 3);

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
    await assert.rejects(
      () => applyPublishedConfigVersion(db, manager, 2),
      DraftPermissionError
    );

    // ADMIN applies v2 -> restores v2 state, discards draft_actions, preserves grp_family permission, publishes v4
    const applied = await applyPublishedConfigVersion(db, admin, 2);
    assert.equal(applied.published.version, 4);
    assert.equal(applied.published.restoredFromVersion, 2);
    assert.equal(applied.discardedActionCount, 1);
    assert.equal(applied.draftState.hasUnpublishedChanges, false);
    assert.equal(applied.draftState.canUndo, false);
    assert.equal(applied.draftState.canRedo, false);

    const devices = await listAllDevices(db);
    assert.deepEqual(
      devices.map((d) => d.id),
      [devV2.id]
    );
    const groups = await listAllGroups(db);
    assert.equal(groups.some((g) => g.id === 'grp_temp_v3'), false);
    assert.equal(groups.some((g) => g.id === 'grp_family'), true);

    const settings = await getRouterSettings(db);
    assert.equal(settings.allowAllMode, false);

    // Surviving permission on grp_family was NOT wiped by group replacement
    const mgrAfterApply = (await getAccountWithPermissions(db, 'acc_member_manager'))!;
    assert.equal(
      mgrAfterApply.groupPermissions.some(
        (p) => p.groupId === 'grp_family' && p.permission === 'MANAGE'
      ),
      true
    );

    const auditLogs = await listAuditLogs(db, { limit: 10 });
    const applyLog = auditLogs.items.find((l) => l.action === 'config.apply_version');
    assert.ok(applyLog);
    assert.equal(applyLog.details.restoredFromVersion, 2);
    assert.equal(applyLog.details.version, 4);
    assert.equal(applyLog.details.discardedActionCount, 1);
  } finally {
    await db.close();
  }
});

