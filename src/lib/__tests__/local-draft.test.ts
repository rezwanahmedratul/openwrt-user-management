import { expect, test } from 'bun:test';
import { generateEthers, generateFirewall } from '../config-generator';
import {
  buildMergedLocalState,
  commitPublishedToBaseState,
  createEmptyBaseState,
  createLocalDraftAction,
  mergeLocalDraftBaseState,
  newLocalId,
  normalizePublishOpsForRequest,
} from '../local-draft';
import type { Device, Group, RouterSettings } from '../types';

const sampleGroup: Group = {
  id: 'grp_1',
  name: 'Family',
  description: '',
  enabled: true,
  startDate: null,
  stopDate: null,
  startTime: null,
  stopTime: null,
  weekdays: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const sampleDevice: Device = {
  id: 'dev_1',
  mac: 'AA:BB:CC:DD:EE:01',
  name: 'Phone',
  enabled: false,
  groupId: 'grp_1',
  groupName: 'Family',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const sampleSettings: RouterSettings = {
  id: 1,
  baseFirewallTemplate: "config defaults\n\toption input 'ACCEPT'\n",
  allowAllMode: false,
  allowAllUntil: null,
  allowAllSetByRole: null,
  hasUnpublishedChanges: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('local draft staging keeps Publish hidden for empty group and shows Publish when firewall/ethers changes', () => {
  const base = {
    ...createEmptyBaseState(),
    groups: [sampleGroup],
    devices: [sampleDevice],
    devicesLoaded: true,
    settings: sampleSettings,
  };

  const emptyGrpId = newLocalId('local_grp');
  const act1 = createLocalDraftAction('Created group Empty', 'Admin', [
    {
      kind: 'group.create',
      clientId: emptyGrpId,
      name: 'Empty',
      description: '',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
    },
  ]);

  const afterEmptyGroup = buildMergedLocalState(base, [act1], 1);
  expect(afterEmptyGroup.hasAnyLocalEdits).toBe(true);
  expect(afterEmptyGroup.hasPublishableChanges).toBe(false);
  expect(afterEmptyGroup.draftState.hasUnpublishedChanges).toBe(false);
  expect(afterEmptyGroup.groups.length).toBe(2);

  // Adding a device to the new local group changes ethers & firewall -> Publish becomes visible
  const act2 = createLocalDraftAction('Added Laptop', 'Admin', [
    {
      kind: 'device.create',
      clientId: newLocalId('local_dev'),
      mac: 'AA:BB:CC:DD:EE:02',
      name: 'Laptop',
      enabled: true,
      groupId: emptyGrpId,
    },
  ]);

  const afterDevice = buildMergedLocalState(base, [act1, act2], 2);
  expect(afterDevice.hasPublishableChanges).toBe(true);
  expect(afterDevice.draftState.hasUnpublishedChanges).toBe(true);
  expect(afterDevice.configPreview?.draft.ethersText).toMatch(/AA:BB:CC:DD:EE:02 Laptop/);
  expect(afterDevice.configPreview?.draft.firewallText).toMatch(/option name 'Empty'/);

  // Undo moves cursor cleanly back to empty group (Publish hidden again, Redo available)
  const afterUndo = buildMergedLocalState(base, [act1, act2], 1);
  expect(afterUndo.hasPublishableChanges).toBe(false);
  expect(afterUndo.draftState.canUndo).toBe(true);
  expect(afterUndo.draftState.canRedo).toBe(true);
});

test('normalizePublishOpsForRequest drops locally created devices deleted before publish', () => {
  const localDevId = newLocalId('local_dev');
  const ops = normalizePublishOpsForRequest([
    {
      kind: 'device.create',
      clientId: localDevId,
      mac: 'AA:BB:CC:DD:EE:10',
      name: 'Temp_Dev',
      enabled: true,
      groupId: 'grp_1',
    },
    {
      kind: 'device.update',
      id: localDevId,
      patch: { enabled: false },
    },
    {
      kind: 'device.delete',
      id: localDevId,
    },
  ]);
  expect(ops.length).toBe(0);
});

test('mergeLocalDraftBaseState ignores undefined keys when navigating from Config back to Overview', () => {
  const afterPreview = mergeLocalDraftBaseState(createEmptyBaseState(), {
    groups: [sampleGroup],
    devices: [sampleDevice],
    devicesLoaded: true,
    settings: sampleSettings,
    latestPublishedVersion: 5,
  });

  const afterOverview = mergeLocalDraftBaseState(afterPreview, {
    groups: undefined,
    latestPublishedVersion: 5,
  });

  expect(afterOverview.groups).toEqual([sampleGroup]);
  expect(afterOverview.devices).toEqual([sampleDevice]);
  expect(afterOverview.devicesLoaded).toBe(true);

  const merged = buildMergedLocalState(afterOverview, [], 0);
  expect(merged.groups.length).toBe(1);
});

test('local draft staging marks Publish eligible for timed Allow All Mode extensions even when firewall output is unchanged', () => {
  const activeSettings: RouterSettings = {
    ...sampleSettings,
    allowAllMode: true,
    allowAllUntil: '2026-12-09T12:00:00.000Z',
    allowAllSetByRole: 'MEMBER',
  };
  const base = {
    ...createEmptyBaseState(),
    groups: [sampleGroup],
    devices: [sampleDevice],
    devicesLoaded: true,
    settings: activeSettings,
    serverAllowAllMode: true,
    serverAllowAllUntil: activeSettings.allowAllUntil,
    serverAllowAllSetByRole: activeSettings.allowAllSetByRole,
  };

  // Extending via relative hours preset while Allow All Mode is already ON must enable Publish
  const extendAct = createLocalDraftAction('Pause access control for 4 hours', 'Manager', [
    {
      kind: 'settings.update',
      patch: {
        allowAllMode: true,
        allowAllUntil: null,
        allowAllDuration: { unit: 'hours', value: 4 },
      },
    },
  ]);

  const extended = buildMergedLocalState(base, [extendAct], 1);
  expect(extended.hasPublishableChanges).toBe(true);
  expect(extended.pendingAllowAllDuration).toEqual({ unit: 'hours', value: 4 });
  expect(extended.draftState.allowAllMode).toBe(true);

  // Turning off clears pending duration and triggers firewall diff
  const offAct = createLocalDraftAction('Turn off Allow All Mode', 'Admin', [
    {
      kind: 'settings.update',
      patch: { allowAllMode: false, allowAllUntil: null, allowAllDuration: null },
    },
  ]);
  const turnedOff = buildMergedLocalState(base, [extendAct, offAct], 2);
  expect(turnedOff.hasPublishableChanges).toBe(true);
  expect(turnedOff.pendingAllowAllDuration).toBeNull();
  expect(turnedOff.draftState.allowAllMode).toBe(false);
});

test('configPreview.hasChanges stays false when draft is empty or has no config text diff', () => {
  const fw = generateFirewall({
    baseFirewallTemplate: sampleSettings.baseFirewallTemplate,
    groups: [sampleGroup],
    devices: [sampleDevice],
    allowAllMode: false,
  });
  const eth = generateEthers([sampleDevice]);
  const base = {
    ...createEmptyBaseState(),
    groups: [sampleGroup],
    devices: [sampleDevice],
    devicesLoaded: true,
    settings: sampleSettings,
    published: {
      version: 2,
      hash: 'server_v2_hash',
      firewallText: fw,
      ethersText: eth,
      createdAt: '2026-12-08T00:00:00.000Z',
    },
  };

  // Empty draft -> hasChanges must be false even if published.hash differs
  const emptyMerged = buildMergedLocalState(base, [], 0);
  expect(emptyMerged.configPreview?.hasChanges).toBe(false);

  // Non-config empty group -> hasChanges stays false
  const emptyGroupAct = createLocalDraftAction('Created group EmptyGroup', 'Admin', [
    {
      kind: 'group.create',
      clientId: 'local_grp_empty',
      name: 'EmptyGroup',
      description: '',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
    },
  ]);
  const nonConfigMerged = buildMergedLocalState(base, [emptyGroupAct], 1);
  expect(nonConfigMerged.configPreview?.hasChanges).toBe(false);

  // Real device toggle -> hasChanges becomes true
  const toggleAct = createLocalDraftAction('Enabled Phone', 'Admin', [
    {
      kind: 'device.update',
      id: sampleDevice.id,
      patch: { enabled: true },
    },
  ]);
  const configChangedMerged = buildMergedLocalState(base, [emptyGroupAct, toggleAct], 2);
  expect(configChangedMerged.configPreview?.hasChanges).toBe(true);
});

test('normalizePublishOpsForRequest cancels local_grp_* create+update+delete and cascades device groupId to null', () => {
  const ops = normalizePublishOpsForRequest([
    {
      kind: 'group.create',
      clientId: 'local_grp_temp',
      name: 'Temp Group',
      description: '',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
    },
    {
      kind: 'group.update',
      id: 'local_grp_temp',
      patch: { name: 'Temp Group Renamed' },
    },
    {
      kind: 'device.create',
      clientId: 'local_dev_keep',
      mac: 'AA:BB:CC:DD:EE:91',
      name: 'Kept_Device',
      enabled: true,
      groupId: 'local_grp_temp',
    },
    {
      kind: 'group.delete',
      id: 'local_grp_temp',
    },
  ]);

  expect(ops).toHaveLength(1);
  expect(ops[0]).toMatchObject({
    kind: 'device.create',
    clientId: 'local_dev_keep',
    groupId: null,
  });
});

test('commitPublishedToBaseState atomically updates published snapshot and settings from Publish response', () => {
  const prev = {
    ...createEmptyBaseState(),
    settings: sampleSettings,
    latestPublishedVersion: 1,
    latestPublishedHash: 'old_hash',
  };
  const next = commitPublishedToBaseState(
    prev,
    {
      id: 'pub_2',
      version: 2,
      hash: 'new_hash',
      firewallText: '# new fw\n',
      ethersText: '',
      publishedById: 'acc_1',
      restorable: true,
      restoredFromVersion: null,
      createdAt: '2026-12-08T12:00:00.000Z',
    },
    {
      hasUnpublishedChanges: false,
      canUndo: false,
      canRedo: false,
      undoSummary: null,
      redoSummary: null,
      undoBlockedReason: null,
      redoBlockedReason: null,
      pendingActionCount: 0,
      latestPublishedVersion: 2,
      latestPublishedHash: 'new_hash',
      routerAppliedVersion: 1,
      routerOnline: true,
      allowAllMode: true,
      allowAllUntil: '2026-12-08T14:00:00.000Z',
      allowAllSetByRole: 'ADMIN',
    }
  );

  expect(next.published?.version).toBe(2);
  expect(next.published?.firewallText).toBe('# new fw\n');
  expect(next.latestPublishedVersion).toBe(2);
  expect(next.serverAllowAllMode).toBe(true);
  expect(next.serverAllowAllUntil).toBe('2026-12-08T14:00:00.000Z');
  expect(next.settings?.allowAllMode).toBe(true);
  expect(next.settings?.allowAllUntil).toBe('2026-12-08T14:00:00.000Z');
});
