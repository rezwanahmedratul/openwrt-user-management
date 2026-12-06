import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMac,
  sanitizeEthersName,
  parseSmartPaste,
  parseBulkImportLines,
  validateGroupSchedule,
} from '../validators';
import {
  generateEthers,
  generateFirewall,
  computeConfigHash,
} from '../config-generator';
import {
  canViewGroup,
  canManageGroup,
  canPublish,
  canUndoRedoAction,
  formatDuplicateResult,
} from '../rbac';
import type { Account, Device, Group } from '../types';

test('normalizeMac supports colon, hyphen, and plain 12-hex formats', () => {
  assert.equal(normalizeMac('aa:bb:cc:dd:ee:ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('04-7c-16-3e-84-fd'), '04:7C:16:3E:84:FD');
  assert.equal(normalizeMac('bc2411053b42'), 'BC:24:11:05:3B:42');
  assert.equal(normalizeMac('  fc:aa:14:6a:51:e0  '), 'FC:AA:14:6A:51:E0');
  assert.equal(normalizeMac('ZZ:BB:CC:DD:EE:FF'), null);
  assert.equal(normalizeMac('AA:BB:CC'), null);
});

test('sanitizeEthersName converts spaces to underscores and removes invalid chars', () => {
  assert.equal(sanitizeEthersName('Living Room TV!'), 'Living_Room_TV');
  assert.equal(sanitizeEthersName('  Staging-Server  '), 'Staging-Server');
  assert.equal(sanitizeEthersName('My   Device (2026) @home'), 'My_Device_2026_home');
  assert.equal(sanitizeEthersName('   '), '');
});

test('parseSmartPaste parses ethers lines, reversed lines, and standalone MACs', () => {
  const ethersLine = parseSmartPaste('80:30:49:63:be:27 Abir Pc');
  assert.equal(ethersLine.mac, '80:30:49:63:BE:27');
  assert.deepEqual(ethersLine.octets, ['80', '30', '49', '63', 'BE', '27']);
  assert.equal(ethersLine.name, 'Abir_Pc');

  const standalone = parseSmartPaste('aa-bb-cc-dd-ee-01');
  assert.equal(standalone.mac, 'AA:BB:CC:DD:EE:01');
  assert.equal(standalone.name, null);

  const reversed = parseSmartPaste('Ratul Laptop E4C767526A7F');
  assert.equal(reversed.mac, 'E4:C7:67:52:6A:7F');
  assert.equal(reversed.name, 'Ratul_Laptop');
});

test('parseBulkImportLines detects valid lines, invalid lines, and intra-batch duplicates', () => {
  const input = [
    '# comment line',
    'AA:BB:CC:DD:EE:01 Living Room TV',
    'AA-BB-CC-DD-EE-01 Duplicate Mac',
    'AA:BB:CC:DD:EE:02 Living_Room_TV',
    'not-a-mac Broken Line',
    'AA:BB:CC:DD:EE:03 Office Desktop',
  ].join('\n');

  const rows = parseBulkImportLines(input);
  assert.equal(rows.length, 5);
  assert.equal(rows[0].error, null);
  assert.equal(rows[0].name, 'Living_Room_TV');
  assert.equal(rows[1].duplicateInBatch, true);
  assert.match(rows[1].error ?? '', /Duplicate MAC/);
  assert.equal(rows[2].duplicateInBatch, true);
  assert.match(rows[2].error ?? '', /Duplicate device name/);
  assert.match(rows[3].error ?? '', /Invalid/);
  assert.equal(rows[4].error, null);
  assert.equal(rows[4].name, 'Office_Desktop');
});

test('validateGroupSchedule validates dates, times, and weekdays', () => {
  const valid = validateGroupSchedule({
    startDate: '2026-01-01',
    stopDate: '2026-12-31',
    startTime: '08:00',
    stopTime: '21:30',
    weekdays: ['Fri', 'Mon', 'Wed'],
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.value.weekdays, ['Mon', 'Wed', 'Fri']);

  const invalidRange = validateGroupSchedule({
    startDate: '2026-12-31',
    stopDate: '2026-01-01',
  });
  assert.equal(invalidRange.valid, false);

  const invalidTime = validateGroupSchedule({ startTime: '25:99' });
  assert.equal(invalidTime.valid, false);
});

const baseTemplate = `config defaults
\toption input 'REJECT'
\toption output 'ACCEPT'
\toption forward 'REJECT'`;

const now = '2026-12-05T12:00:00.000Z';

const sampleGroups: Group[] = [
  {
    id: 'g-family',
    name: 'Family Devices',
    description: 'Primary devices',
    enabled: true,
    startDate: null,
    stopDate: null,
    startTime: null,
    stopTime: null,
    weekdays: [],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'g-kids',
    name: 'Kids Tablets',
    description: 'Scheduled access',
    enabled: true,
    startDate: '2026-01-01',
    stopDate: '2026-12-31',
    startTime: '08:00',
    stopTime: '20:00',
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'g-empty',
    name: 'Empty Group',
    description: 'No allowed devices',
    enabled: true,
    startDate: null,
    stopDate: null,
    startTime: null,
    stopTime: null,
    weekdays: [],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'g-disabled',
    name: 'Disabled Group',
    description: 'Disabled',
    enabled: false,
    startDate: null,
    stopDate: null,
    startTime: null,
    stopTime: null,
    weekdays: [],
    createdAt: now,
    updatedAt: now,
  },
];

const sampleDevices: Device[] = [
  { id: 'd1', mac: 'E4:C7:67:52:6A:7F', name: 'Ratul_Laptop', enabled: true, groupId: 'g-family', createdAt: now, updatedAt: now },
  { id: 'd2', mac: '6C:00:6B:25:5B:B3', name: 'Kids_iPad', enabled: true, groupId: 'g-kids', createdAt: now, updatedAt: now },
  { id: 'd3', mac: '10:82:D7:44:0B:1B', name: 'Blocked_Empty_Member', enabled: false, groupId: 'g-empty', createdAt: now, updatedAt: now },
  { id: 'd4', mac: '28:87:BA:A1:AA:48', name: 'Disabled_Group_Device', enabled: true, groupId: 'g-disabled', createdAt: now, updatedAt: now },
  { id: 'd5', mac: 'BC:24:11:05:3B:42', name: 'Ungrouped_Server', enabled: true, groupId: null, createdAt: now, updatedAt: now },
];

test('generateFirewall enforces empty/disabled group omission, schedules with utc_time 0, Allow Ungrouped, and Allow All Mode', () => {
  const fw = generateFirewall({
    baseFirewallTemplate: baseTemplate,
    groups: sampleGroups,
    devices: sampleDevices,
    allowAllMode: false,
  });

  assert.match(fw, /option name 'Family Devices'/);
  assert.match(fw, /list src_mac 'E4:C7:67:52:6A:7F'/);
  assert.match(fw, /option name 'Kids Tablets'/);
  assert.match(fw, /option start_time '08:00'/);
  assert.match(fw, /option stop_time '20:00'/);
  assert.match(fw, /option weekdays 'Mon Tue Wed Thu Fri'/);
  assert.match(fw, /option utc_time '0'/);
  assert.match(fw, /option name 'Allow Ungrouped'/);
  assert.match(fw, /list src_mac 'BC:24:11:05:3B:42'/);

  // Safety checks: omitted empty & disabled groups, no allow-all forwarding
  assert.doesNotMatch(fw, /Empty Group/);
  assert.doesNotMatch(fw, /Disabled Group/);
  assert.doesNotMatch(fw, /config forwarding/);

  const fwAllowAll = generateFirewall({
    baseFirewallTemplate: baseTemplate,
    groups: sampleGroups,
    devices: sampleDevices,
    allowAllMode: true,
  });
  assert.match(fwAllowAll, /config forwarding\n\toption src 'lan'\n\toption dest 'wan'/);
});

test('generateEthers sorts deterministically and computeConfigHash produces stable 64-char SHA-256 hex', () => {
  const ethers = generateEthers(sampleDevices);
  const lines = ethers.trim().split('\n');
  assert.equal(lines[0], '10:82:D7:44:0B:1B Blocked_Empty_Member');
  assert.equal(lines[lines.length - 1], 'BC:24:11:05:3B:42 Ungrouped_Server');

  const h1 = computeConfigHash('config defaults\n', ethers);
  const h2 = computeConfigHash('config defaults\n', ethers);
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
});

test('RBAC helpers enforce ADMIN vs MEMBER VIEW/MANAGE scoping and duplicate privacy', () => {
  const admin: Account = {
    id: 'acc-admin',
    email: 'admin@openwrt.local',
    firebaseUid: null,
    name: 'Admin',
    avatarUrl: null,
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    groupPermissions: [],
  };

  const memberManager: Account = {
    id: 'acc-member',
    email: 'sadia@home.local',
    firebaseUid: null,
    name: 'Sadia',
    avatarUrl: null,
    role: 'MEMBER',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    groupPermissions: [
      { id: 'gp1', accountId: 'acc-member', groupId: 'g-family', permission: 'MANAGE' },
      { id: 'gp2', accountId: 'acc-member', groupId: 'g-kids', permission: 'VIEW' },
    ],
  };

  assert.equal(canViewGroup(admin, null), true);
  assert.equal(canManageGroup(admin, 'g-kids'), true);
  assert.equal(canViewGroup(memberManager, 'g-family'), true);
  assert.equal(canManageGroup(memberManager, 'g-family'), true);
  assert.equal(canViewGroup(memberManager, 'g-kids'), true);
  assert.equal(canManageGroup(memberManager, 'g-kids'), false);
  assert.equal(canViewGroup(memberManager, null), false);
  assert.equal(canPublish(memberManager), true);

  assert.equal(
    canUndoRedoAction(admin, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    }),
    true
  );
  assert.equal(
    canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    }),
    true
  );
  assert.equal(
    canUndoRedoAction(memberManager, {
      actorId: 'acc-admin',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    }),
    false
  );
  assert.equal(
    canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: true,
      undoneByAdmin: true,
      targetGroupIds: ['g-family'],
    }),
    false
  );
  assert.equal(
    canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-kids'],
    }),
    false
  );

  // Duplicate check privacy: MEMBER checking a device in an unassigned group
  const secretMatch = { id: 'd9', name: 'Prod_Server', groupId: 'g-homelab', groupName: 'Home Lab' };
  const memberDup = formatDuplicateResult(memberManager, secretMatch, 'Available');
  assert.equal(memberDup.exists, true);
  assert.equal(memberDup.hidden, true);
  assert.equal(memberDup.message, 'Already exists in another group');
  assert.equal(memberDup.deviceName, undefined);

  const adminDup = formatDuplicateResult(admin, secretMatch, 'Available');
  assert.equal(adminDup.exists, true);
  assert.equal(adminDup.hidden, false);
  assert.match(adminDup.message, /Prod_Server in Home Lab/);
});
