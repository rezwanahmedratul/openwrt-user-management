import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ShieldCheck, X } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { useDialogA11y } from '../lib/ui-hooks';
import type {
  Account,
  AccountRole,
  AccountStatus,
  Group,
  PermissionLevel,
} from '../lib/types';

type MatrixPerm = 'NONE' | PermissionLevel;

interface AccountModalProps {
  open: boolean;
  account: Account | null;
  currentAccountId: string;
  activeAdminCount: number;
  groups: Group[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

function buildInitialPerms(account: Account | null, groups: Group[]): Record<string, MatrixPerm> {
  const map: Record<string, MatrixPerm> = {};
  for (const g of groups) {
    const found = account?.groupPermissions.find((p) => p.groupId === g.id);
    map[g.id] = found ? found.permission : 'NONE';
  }
  return map;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  account,
  currentAccountId,
  activeAdminCount,
  groups,
  onClose,
  onSaved,
}) => {
  const isEditing = account !== null;
  const isSelf = account?.id === currentAccountId;
  const isLastActiveAdmin =
    account !== null &&
    account.role === 'ADMIN' &&
    account.status === 'ACTIVE' &&
    activeAdminCount <= 1;

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<AccountRole>('MEMBER');
  const [status, setStatus] = useState<AccountStatus>('ACTIVE');
  const [perms, setPerms] = useState<Record<string, MatrixPerm>>({});
  const [groupQuery, setGroupQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'all' | 'assigned'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  useEffect(() => {
    if (!open) return;
    if (account) {
      setEmail(account.email);
      setName(account.name);
      setRole(account.role);
      setStatus(account.status);
      setPerms(buildInitialPerms(account, groupsRef.current));
    } else {
      setEmail('');
      setName('');
      setRole('MEMBER');
      setStatus('ACTIVE');
      setPerms(buildInitialPerms(null, groupsRef.current));
    }
    setGroupQuery('');
    setGroupFilter('all');
    setError(null);
  }, [open, account]);

  useDialogA11y(open, onClose, dialogRef, submitting);

  const assignedCount = useMemo(
    () =>
      groups.filter((g) => {
        const level = perms[g.id] ?? 'NONE';
        return level === 'VIEW' || level === 'MANAGE';
      }).length,
    [groups, perms]
  );

  const filteredGroups = useMemo(() => {
    const q = groupQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (groupFilter === 'assigned') {
        const level = perms[g.id] ?? 'NONE';
        if (level === 'NONE') return false;
      }
      if (q && !g.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [groups, groupQuery, groupFilter, perms]);

  if (!open) return null;

  const setBulkPermission = (level: MatrixPerm) => {
    setPerms((prev) => {
      const next = { ...prev };
      for (const g of filteredGroups) {
        next[g.id] = level;
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditing && !email.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const permissions =
        role !== 'ADMIN'
          ? Object.entries(perms)
              .filter(([, level]) => level === 'VIEW' || level === 'MANAGE')
              .map(([groupId, permission]) => ({
                groupId,
                permission: permission as PermissionLevel,
              }))
          : [];

      if (account) {
        await api.updateAccount(account.id, {
          name: name.trim() || undefined,
          role,
          status,
          permissions,
        });
        await onSaved(`Updated ${account.email}`);
      } else {
        const trimmedEmail = email.trim();
        await api.inviteAccount({
          email: trimmedEmail,
          name: name.trim() || undefined,
          role,
          permissions,
        });
        await onSaved(`Invited ${trimmedEmail}`);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : isEditing
            ? 'Failed to update account'
            : 'Failed to invite account'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const roleStatusLocked = isSelf || isLastActiveAdmin;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={() => !submitting && onClose()}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="account-modal-title" className="text-base font-semibold text-ink truncate">
              {isEditing ? 'Edit Account' : 'Add Account'}
            </h2>
            {isEditing && (
              <p className="text-xs font-mono text-ink-subtle truncate mt-0.5">{email}</p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="h-9 w-9 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-status-err/30 bg-surface-2 text-xs text-status-err"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!isEditing && (
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="modal-account-email"
                    className="block text-xs font-medium text-ink-muted"
                  >
                    Email
                  </label>
                  <input
                    id="modal-account-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@gmail.com"
                    className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
                  />
                </div>
              )}

              <div className={isEditing ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
                <label
                  htmlFor="modal-account-name"
                  className="block text-xs font-medium text-ink-muted"
                >
                  Name
                </label>
                <input
                  id="modal-account-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="modal-account-role"
                  className="block text-xs font-medium text-ink-muted"
                >
                  Role
                </label>
                <select
                  id="modal-account-role"
                  disabled={roleStatusLocked}
                  value={role}
                  onChange={(e) => setRole(e.target.value as AccountRole)}
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink disabled:opacity-50"
                >
                  <option value="MEMBER">Member (Devices only)</option>
                  <option value="MANAGER">Manager (Devices &amp; Groups)</option>
                  <option value="ADMIN">Admin (Full access)</option>
                </select>
              </div>

              {isEditing && (
                <div className="space-y-1">
                  <label
                    htmlFor="modal-account-status"
                    className="block text-xs font-medium text-ink-muted"
                  >
                    Status
                  </label>
                  <select
                    id="modal-account-status"
                    disabled={roleStatusLocked}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AccountStatus)}
                    className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink disabled:opacity-50"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="DISABLED">Disabled</option>
                  </select>
                </div>
              )}
            </div>

            {role === 'ADMIN' ? (
              <div className="p-3.5 rounded-xl border border-hairline bg-surface-2/50 flex items-start gap-2.5 text-xs text-ink-muted">
                <ShieldCheck className="h-4 w-4 text-ink shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Admins automatically have full access to all groups, settings, and router
                  controls.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-medium text-ink">
                    Group Access{' '}
                    <span className="text-ink-subtle font-normal tabular-nums">
                      ({assignedCount} of {groups.length})
                    </span>
                  </div>

                  {groups.length > 0 && (
                    <div className="inline-flex items-center p-0.5 rounded-lg border border-hairline bg-surface-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setGroupFilter('all')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                          groupFilter === 'all'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        All ({groups.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setGroupFilter('assigned')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                          groupFilter === 'assigned'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Assigned ({assignedCount})
                      </button>
                    </div>
                  )}
                </div>

                {groups.length === 0 ? (
                  <div className="p-4 rounded-xl border border-hairline bg-canvas text-xs text-ink-subtle text-center">
                    No groups created yet.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="relative flex-1">
                        <Search
                          className="h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={groupQuery}
                          onChange={(e) => setGroupQuery(e.target.value)}
                          placeholder="Search groups…"
                          aria-label="Search groups"
                          className="w-full h-10 sm:h-8 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] shrink-0">
                        <button
                          type="button"
                          disabled={filteredGroups.length === 0}
                          onClick={() => setBulkPermission('VIEW')}
                          className="h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap"
                        >
                          View all
                        </button>
                        <button
                          type="button"
                          disabled={filteredGroups.length === 0}
                          onClick={() => setBulkPermission('MANAGE')}
                          className="h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap"
                        >
                          Manage all
                        </button>
                        <button
                          type="button"
                          disabled={filteredGroups.length === 0}
                          onClick={() => setBulkPermission('NONE')}
                          className="h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="max-h-56 overflow-y-auto rounded-xl border border-hairline bg-canvas divide-y divide-hairline">
                      {filteredGroups.length === 0 ? (
                        <div className="p-4 text-center text-xs text-ink-subtle">
                          No matching groups.
                        </div>
                      ) : (
                        filteredGroups.map((g) => {
                          const currentLevel = perms[g.id] ?? 'NONE';
                          return (
                            <div
                              key={g.id}
                              className="px-3 py-2 flex items-center justify-between gap-2.5"
                            >
                              <span className="text-xs font-medium text-ink truncate min-w-0">
                                {g.name}
                              </span>

                              <div
                                role="group"
                                aria-label={`${g.name} permission`}
                                className="inline-flex items-center p-0.5 rounded-lg border border-hairline bg-surface-2 shrink-0"
                              >
                                {(
                                  [
                                    { value: 'NONE', label: 'None' },
                                    { value: 'VIEW', label: 'View' },
                                    { value: 'MANAGE', label: 'Manage' },
                                  ] as const
                                ).map((opt) => {
                                  const active = currentLevel === opt.value;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() =>
                                        setPerms((prev) => ({ ...prev, [g.id]: opt.value }))
                                      }
                                      className={`h-7 sm:h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                                        active
                                          ? 'bg-accent text-on-accent'
                                          : 'text-ink-muted hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pb-safe-sheet sm:pb-3.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (!isEditing && !email.trim())}
              className="h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed"
            >
              {submitting
                ? isEditing
                  ? 'Saving…'
                  : 'Inviting…'
                : isEditing
                  ? 'Save Changes'
                  : 'Add Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
