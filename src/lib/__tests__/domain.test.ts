import { expect, test } from 'bun:test';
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
  canAccessSettings,
  canManageGroup,
  canPublish,
  canTurnOffAllowAll,
  canUndoRedoAction,
  canViewGroup,
  formatDuplicateResult,
  getAllowAllDropdownMaxDays,
  getAllowAllMaxDays,
} from '../rbac';
import type { Account, Device, Group } from '../types';

test('normalizeMac supports colon, hyphen, and plain 12-hex formats', () => {
  expect(normalizeMac('aa:bb:cc:dd:ee:ff')).toBe('AA:BB:CC:DD:EE:FF');
  expect(normalizeMac('04-7c-16-3e-84-fd')).toBe('04:7C:16:3E:84:FD');
  expect(normalizeMac('bc2411053b42')).toBe('BC:24:11:05:3B:42');
  expect(normalizeMac('  fc:aa:14:6a:51:e0  ')).toBe('FC:AA:14:6A:51:E0');
  expect(normalizeMac('ZZ:BB:CC:DD:EE:FF')).toBe(null);
  expect(normalizeMac('AA:BB:CC')).toBe(null);
});

test('sanitizeEthersName converts spaces to underscores and removes invalid chars', () => {
  expect(sanitizeEthersName('Living Room TV!')).toBe('Living_Room_TV');
  expect(sanitizeEthersName('  Staging-Server  ')).toBe('Staging-Server');
  expect(sanitizeEthersName('My   Device (2026) @home')).toBe('My_Device_2026_home');
  expect(sanitizeEthersName('   ')).toBe('');
});

test('parseSmartPaste parses ethers lines, reversed lines, and standalone MACs', () => {
  const ethersLine = parseSmartPaste('80:30:49:63:be:27 Abir Pc');
  expect(ethersLine.mac).toBe('80:30:49:63:BE:27');
  expect(ethersLine.octets).toEqual(['80', '30', '49', '63', 'BE', '27']);
  expect(ethersLine.name).toBe('Abir_Pc');

  const standalone = parseSmartPaste('aa-bb-cc-dd-ee-01');
  expect(standalone.mac).toBe('AA:BB:CC:DD:EE:01');
  expect(standalone.name).toBe(null);

  const reversed = parseSmartPaste('Ratul Laptop E4C767526A7F');
  expect(reversed.mac).toBe('E4:C7:67:52:6A:7F');
  expect(reversed.name).toBe('Ratul_Laptop');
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
  expect(rows.length).toBe(5);
  expect(rows[0].error).toBe(null);
  expect(rows[0].name).toBe('Living_Room_TV');
  expect(rows[1].duplicateInBatch).toBe(true);
  expect(rows[1].error ?? '').toMatch(/Duplicate MAC/);
  expect(rows[2].duplicateInBatch).toBe(true);
  expect(rows[2].error ?? '').toMatch(/Duplicate device name/);
  expect(rows[3].error ?? '').toMatch(/Invalid/);
  expect(rows[4].error).toBe(null);
  expect(rows[4].name).toBe('Office_Desktop');
});

test('validateGroupSchedule validates dates, times, and weekdays', () => {
  const valid = validateGroupSchedule({
    startDate: '2026-01-01',
    stopDate: '2026-12-31',
    startTime: '08:00',
    stopTime: '21:30',
    weekdays: ['Fri', 'Mon', 'Wed'],
  });
  expect(valid.valid).toBe(true);
  expect(valid.value.weekdays).toEqual(['Mon', 'Wed', 'Fri']);

  const invalidRange = validateGroupSchedule({
    startDate: '2026-12-31',
    stopDate: '2026-01-01',
  });
  expect(invalidRange.valid).toBe(false);

  const invalidTime = validateGroupSchedule({ startTime: '25:99' });
  expect(invalidTime.valid).toBe(false);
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

  expect(fw).toMatch(/option name 'Family Devices'/);
  expect(fw).toMatch(/list src_mac 'E4:C7:67:52:6A:7F'/);
  expect(fw).toMatch(/option name 'Kids Tablets'/);
  expect(fw).toMatch(/option start_time '08:00'/);
  expect(fw).toMatch(/option stop_time '20:00'/);
  expect(fw).toMatch(/option weekdays 'Mon Tue Wed Thu Fri'/);
  expect(fw).toMatch(/option utc_time '0'/);
  expect(fw).toMatch(/option name 'Allow Ungrouped'/);
  expect(fw).toMatch(/list src_mac 'BC:24:11:05:3B:42'/);

  // Safety checks: omitted empty & disabled groups, no allow-all forwarding
  expect(fw).not.toMatch(/Empty Group/);
  expect(fw).not.toMatch(/Disabled Group/);
  expect(fw).not.toMatch(/config forwarding/);

  const fwAllowAll = generateFirewall({
    baseFirewallTemplate: baseTemplate,
    groups: sampleGroups,
    devices: sampleDevices,
    allowAllMode: true,
  });
  expect(fwAllowAll).toMatch(/config forwarding\n\toption src 'lan'\n\toption dest 'wan'/);
});

test('generateEthers sorts deterministically and computeConfigHash produces stable 64-char SHA-256 hex', () => {
  const ethers = generateEthers(sampleDevices);
  const lines = ethers.trim().split('\n');
  expect(lines[0]).toBe('10:82:D7:44:0B:1B Blocked_Empty_Member');
  expect(lines[lines.length - 1]).toBe('BC:24:11:05:3B:42 Ungrouped_Server');

  const h1 = computeConfigHash('config defaults\n', ethers);
  const h2 = computeConfigHash('config defaults\n', ethers);
  expect(h1.length).toBe(64);
  expect(h1).toBe(h2);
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

  expect(canViewGroup(admin, null)).toBe(true);
  expect(canManageGroup(admin, 'g-kids')).toBe(true);
  expect(canViewGroup(memberManager, 'g-family')).toBe(true);
  expect(canManageGroup(memberManager, 'g-family')).toBe(true);
  expect(canViewGroup(memberManager, 'g-kids')).toBe(true);
  expect(canManageGroup(memberManager, 'g-kids')).toBe(false);
  expect(canViewGroup(memberManager, null)).toBe(false);
  expect(canPublish(memberManager)).toBe(true);

  expect(canUndoRedoAction(admin, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    })).toBe(true);
  expect(canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    })).toBe(true);
  expect(canUndoRedoAction(memberManager, {
      actorId: 'acc-admin',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-family'],
    })).toBe(false);
  expect(canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: true,
      undoneByAdmin: true,
      targetGroupIds: ['g-family'],
    })).toBe(false);
  expect(canUndoRedoAction(memberManager, {
      actorId: 'acc-member',
      undone: false,
      undoneByAdmin: false,
      targetGroupIds: ['g-kids'],
    })).toBe(false);

  // Duplicate check privacy: MEMBER checking a device in an unassigned group
  const secretMatch = { id: 'd9', name: 'Prod_Server', groupId: 'g-homelab', groupName: 'Home Lab' };
  const memberDup = formatDuplicateResult(memberManager, secretMatch, 'Available');
  expect(memberDup.exists).toBe(true);
  expect(memberDup.hidden).toBe(true);
  expect(memberDup.message).toBe('Already exists in another group');
  expect(memberDup.deviceName).toBe(undefined);

  const adminDup = formatDuplicateResult(admin, secretMatch, 'Available');
  expect(adminDup.exists).toBe(true);
  expect(adminDup.hidden).toBe(false);
  expect(adminDup.message).toMatch(/Prod_Server in Home Lab/);

  // Role-based Allow All Mode limits and turn-off precedence
  const viewOnlyMember: Account = {
    ...memberManager,
    id: 'acc-view',
    groupPermissions: [{ id: 'gp3', accountId: 'acc-view', groupId: 'g-kids', permission: 'VIEW' }],
  };
  expect(canAccessSettings(admin)).toBe(true);
  expect(canAccessSettings(memberManager)).toBe(true);
  expect(canAccessSettings(viewOnlyMember)).toBe(false);

  expect(getAllowAllMaxDays('ADMIN')).toBeNull();
  expect(getAllowAllMaxDays('MANAGER')).toBe(7);
  expect(getAllowAllMaxDays('MEMBER')).toBe(3);
  expect(getAllowAllDropdownMaxDays('ADMIN')).toBe(30);

  const futureIso = '2099-01-01T00:00:00.000Z';
  expect(canTurnOffAllowAll('MEMBER', true, 'MEMBER', futureIso)).toBe(true);
  expect(canTurnOffAllowAll('MEMBER', true, 'MANAGER', futureIso)).toBe(false);
  expect(canTurnOffAllowAll('MANAGER', true, 'MEMBER', futureIso)).toBe(true);
  expect(canTurnOffAllowAll('MANAGER', true, 'ADMIN', null)).toBe(false);
  expect(canTurnOffAllowAll('ADMIN', true, 'MANAGER', futureIso)).toBe(true);
  expect(canTurnOffAllowAll('ADMIN', true, 'ADMIN', null)).toBe(true);
});
