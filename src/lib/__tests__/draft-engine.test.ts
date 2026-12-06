import test from 'node:test';
import assert from 'node:assert/strict';
import { getAccountByEmail, listAllDevices } from '../../server/db';
import {
  applyMutationOp,
  getConfigPreview,
  getDraftStateSummary,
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

test('MEMBER can only undo their own draft steps while ADMIN can undo any step', async () => {
  const db = createInMemoryTestDb();
  try {
    const admin = (await getAccountByEmail(db, 'internetopenwrt@gmail.com'))!;
    const manager = (await getAccountByEmail(db, 'sadia@home.local'))!;
    const now = new Date().toISOString();

    const adminDev = {
      id: 'dev_adm',
      mac: 'AA:BB:CC:DD:EE:10',
      name: 'Admin_Node',
      enabled: true,
      groupId: 'grp_homelab',
      createdAt: now,
      updatedAt: now,
    };

    await applyMutationOp(db, { kind: 'device.upsert', device: adminDev });
    await recordDraftAction(
      db,
      admin,
      'device.create',
      'Added Admin_Node',
      { kind: 'device.delete', id: adminDev.id },
      { kind: 'device.upsert', device: adminDev }
    );

    // Member cannot undo admin's action
    assert.equal((await getDraftStateSummary(db, manager)).canUndo, false);
    assert.equal(await undoDraftAction(db, manager), null);

    // Admin can undo
    assert.equal((await getDraftStateSummary(db, admin)).canUndo, true);
    const undone = await undoDraftAction(db, admin);
    assert.ok(undone);
  } finally {
    await db.close();
  }
});
