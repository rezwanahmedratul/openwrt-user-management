import type { Account, DuplicateFieldStatus } from './types.js';

export function isAdmin(account: Pick<Account, 'role'>): boolean {
  return account.role === 'ADMIN';
}

export function isManager(account: Pick<Account, 'role'>): boolean {
  return account.role === 'MANAGER';
}

export function canViewConfigPreview(account: Pick<Account, 'role'>): boolean {
  return account.role === 'ADMIN';
}

export function getAccessibleGroupIds(account: Pick<Account, 'role' | 'groupPermissions'>): string[] | 'ALL' {
  if (account.role === 'ADMIN') return 'ALL';
  return account.groupPermissions.map((p) => p.groupId);
}

export function getManageableGroupIds(account: Pick<Account, 'role' | 'groupPermissions'>): string[] | 'ALL' {
  if (account.role === 'ADMIN') return 'ALL';
  return account.groupPermissions
    .filter((p) => p.permission === 'MANAGE')
    .map((p) => p.groupId);
}

export function canViewGroup(
  account: Pick<Account, 'role' | 'groupPermissions'>,
  groupId: string | null
): boolean {
  if (account.role === 'ADMIN') return true;
  if (groupId === null) return false; // Ungrouped is ADMIN-only
  return account.groupPermissions.some((p) => p.groupId === groupId);
}

export function canManageGroup(
  account: Pick<Account, 'role' | 'groupPermissions'>,
  groupId: string | null
): boolean {
  if (account.role === 'ADMIN') return true;
  if (groupId === null) return false; // Ungrouped is ADMIN-only
  return account.groupPermissions.some(
    (p) => p.groupId === groupId && p.permission === 'MANAGE'
  );
}

/**
 * Only ADMIN and MANAGER (with MANAGE permission on the target group) may edit
 * Group metadata (name, description, schedule). MEMBER is restricted to managing
 * DEVICEs within assigned MANAGE groups.
 */
export function canEditGroup(
  account: Pick<Account, 'role' | 'groupPermissions'>,
  groupId: string | null
): boolean {
  if (account.role === 'ADMIN') return true;
  if (account.role !== 'MANAGER') return false;
  return canManageGroup(account, groupId);
}

export function canPublish(account: Pick<Account, 'role' | 'groupPermissions'>): boolean {
  if (account.role === 'ADMIN') return true;
  return account.groupPermissions.some((p) => p.permission === 'MANAGE');
}

export function canAccessSettings(account: Pick<Account, 'role' | 'groupPermissions'>): boolean {
  return canPublish(account);
}

/**
 * Only ADMIN and MANAGER accounts with at least one MANAGE group permission
 * may queue or cancel a router Reboot Request. MEMBER accounts are denied.
 */
export function canRebootRouter(account: Pick<Account, 'role' | 'groupPermissions'>): boolean {
  if (account.role === 'ADMIN') return true;
  if (account.role !== 'MANAGER') return false;
  return account.groupPermissions.some((p) => p.permission === 'MANAGE');
}

export function getRoleRank(role: Account['role'] | null | undefined): number {
  if (role === 'ADMIN') return 3;
  if (role === 'MANAGER') return 2;
  if (role === 'MEMBER') return 1;
  return 0;
}

/**
 * Maximum days a role can pause MAC-based internet access control.
 * Returns null for ADMIN (unlimited / indefinite allowed).
 */
export function getAllowAllMaxDays(role: Account['role']): number | null {
  if (role === 'ADMIN') return null;
  if (role === 'MANAGER') return 7;
  return 3;
}

export function canTurnOffAllowAll(
  actorRole: Account['role'],
  activeAllowAllMode: boolean,
  activeSetByRole: Account['role'] | null | undefined,
  activeUntil: string | null | undefined
): boolean {
  if (!activeAllowAllMode) return false;
  if (actorRole === 'ADMIN') return true;
  if (!activeUntil) return false; // Indefinite mode can only be turned off by ADMIN
  return getRoleRank(actorRole) >= getRoleRank(activeSetByRole);
}

export interface DuplicateMatchInput {
  id: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
}

/**
 * Formats duplicate check responses while preserving MEMBER privacy:
 * - ADMIN and MEMBERs with access to the matched group see full match details.
 * - MEMBERs without access to the matched group only see "Already exists in another group".
 */
export function formatDuplicateResult(
  account: Pick<Account, 'role' | 'groupPermissions'>,
  match: DuplicateMatchInput | null,
  availableLabel: string
): DuplicateFieldStatus {
  if (!match) {
    return {
      exists: false,
      hidden: false,
      message: availableLabel,
    };
  }

  if (canViewGroup(account, match.groupId)) {
    const location = match.groupName ? `in ${match.groupName}` : 'in Ungrouped';
    return {
      exists: true,
      hidden: false,
      message: `Already exists (${match.name} ${location})`,
      deviceId: match.id,
      deviceName: match.name,
      groupName: match.groupName,
    };
  }

  return {
    exists: true,
    hidden: true,
    message: 'Already exists in another group',
  };
}

export type AppRoutePath =
  | '/'
  | '/devices'
  | '/preview'
  | '/router'
  | '/logs'
  | '/settings'
  | '/profile';

export interface RoutePolicyEntry {
  to: AppRoutePath;
  label: string;
  shortLabel: string;
  access: 'all' | 'admin' | 'settings';
}

export const APP_ROUTES: readonly RoutePolicyEntry[] = [
  { to: '/', label: 'Overview', shortLabel: 'Home', access: 'all' },
  { to: '/devices', label: 'Devices', shortLabel: 'Devices', access: 'all' },
  { to: '/preview', label: 'Config', shortLabel: 'Config', access: 'admin' },
  { to: '/router', label: 'Router', shortLabel: 'Router', access: 'admin' },
  { to: '/logs', label: 'Audit Log', shortLabel: 'Logs', access: 'admin' },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', access: 'settings' },
  { to: '/profile', label: 'Account', shortLabel: 'Account', access: 'all' },
];

export function isRouteAllowed(
  account: Pick<Account, 'role' | 'groupPermissions'> | null | undefined,
  to: string
): boolean {
  if (!account) return false;
  const entry = APP_ROUTES.find((r) => r.to === to);
  if (!entry) return true;
  if (entry.access === 'admin') return isAdmin(account);
  if (entry.access === 'settings') return canAccessSettings(account);
  return true;
}
