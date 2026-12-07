import type { Account, DraftAction, DuplicateFieldStatus } from './types.js';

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

export function canUndoRedoAction(
  account: Pick<Account, 'id' | 'role' | 'groupPermissions'>,
  action: Pick<DraftAction, 'actorId' | 'undone' | 'undoneByAdmin' | 'targetGroupIds'>,
  direction: 'undo' | 'redo' = action.undone ? 'redo' : 'undo'
): boolean {
  if (account.role === 'ADMIN') return true;
  if (action.actorId === null || action.actorId !== account.id) return false;
  if (direction === 'redo' && action.undoneByAdmin) return false;
  const groups = action.targetGroupIds ?? [];
  for (const groupId of groups) {
    if (groupId === 'UNGROUPED') return false;
    if (!canManageGroup(account, groupId)) return false;
  }
  return true;
}

export function canViewDraftAction(
  account: Pick<Account, 'id' | 'role' | 'groupPermissions'>,
  action: Pick<DraftAction, 'actorId' | 'targetGroupIds'>
): boolean {
  if (account.role === 'ADMIN') return true;
  if (action.actorId !== account.id) return false;
  const groups = action.targetGroupIds ?? [];
  for (const groupId of groups) {
    if (groupId === 'UNGROUPED') return false;
    if (!canViewGroup(account, groupId)) return false;
  }
  return true;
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
