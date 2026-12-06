import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, ShieldAlert, Trash2, X } from 'lucide-react';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { api, ApiError } from '../lib/api-client';
import type {
  Account,
  AccountRole,
  DraftStateSummary,
  Group,
  PermissionLevel,
  RouterSettings,
} from '../lib/types';

interface SettingsPageProps {
  currentAccount: Account;
  initialData: {
    accounts: Account[];
    groups: Group[];
    settings: RouterSettings;
    draftState: DraftStateSummary;
  };
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
  onInvalidate: () => Promise<void>;
}

type MatrixPerm = 'NONE' | PermissionLevel;

function buildPermMatrix(
  accounts: Account[],
  groups: Group[]
): Record<string, Record<string, MatrixPerm>> {
  const matrix: Record<string, Record<string, MatrixPerm>> = {};
  for (const acc of accounts) {
    const row: Record<string, MatrixPerm> = {};
    for (const g of groups) {
      const found = acc.groupPermissions.find((p) => p.groupId === g.id);
      row[g.id] = found ? found.permission : 'NONE';
    }
    matrix[acc.id] = row;
  }
  return matrix;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  currentAccount,
  initialData,
  onDraftStateChange,
  onNotify,
  onInvalidate,
}) => {
  const [accounts, setAccounts] = useState<Account[]>(initialData.accounts);
  const [groups, setGroups] = useState<Group[]>(initialData.groups);
  const [settings, setSettings] = useState<RouterSettings>(initialData.settings);
  const [templateDraft, setTemplateDraft] = useState(
    initialData.settings.baseFirewallTemplate
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AccountRole>('MEMBER');
  const [invitePerms, setInvitePerms] = useState<Record<string, MatrixPerm>>({});
  const [inviting, setInviting] = useState(false);

  const [permMatrix, setPermMatrix] = useState<Record<string, Record<string, MatrixPerm>>>(() =>
    buildPermMatrix(initialData.accounts, initialData.groups)
  );
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [accountPendingDelete, setAccountPendingDelete] = useState<Account | null>(null);

  useEffect(() => {
    setAccounts(initialData.accounts);
    setGroups(initialData.groups);
    setSettings(initialData.settings);
    setTemplateDraft(initialData.settings.baseFirewallTemplate);
    setPermMatrix(buildPermMatrix(initialData.accounts, initialData.groups));
  }, [initialData]);

  useEffect(() => {
    if (!accountPendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && busyAccountId !== accountPendingDelete.id) {
        setAccountPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountPendingDelete, busyAccountId]);

  const activeAdminCount = useMemo(
    () => accounts.filter((a) => a.role === 'ADMIN' && a.status === 'ACTIVE').length,
    [accounts]
  );

  const handleToggleAllowAll = async (nextAllowAll: boolean) => {
    setSavingSettings(true);
    try {
      const res = await api.updateAdminSettings({ allowAllMode: nextAllowAll });
      setSettings(res.settings);
      onDraftStateChange(res.draftState);
      onNotify(`Allow All Mode ${nextAllowAll ? 'enabled' : 'disabled'}`);
      void onInvalidate();
    } catch (err) {
      onNotify(
        err instanceof ApiError ? err.message : 'Failed to update Allow All Mode',
        'error'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveTemplate = async () => {
    setSavingSettings(true);
    try {
      const res = await api.updateAdminSettings({ baseFirewallTemplate: templateDraft });
      setSettings(res.settings);
      onDraftStateChange(res.draftState);
      onNotify('Saved firewall template');
      void onInvalidate();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to save template', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const permissions =
        inviteRole === 'MEMBER'
          ? Object.entries(invitePerms)
              .filter(([, level]) => level === 'VIEW' || level === 'MANAGE')
              .map(([groupId, permission]) => ({
                groupId,
                permission: permission as PermissionLevel,
              }))
          : [];

      const emailToInvite = inviteEmail.trim();
      await api.inviteAccount({
        email: emailToInvite,
        name: inviteName.trim() || undefined,
        role: inviteRole,
        permissions,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteRole('MEMBER');
      setInvitePerms({});
      onNotify(`Invited ${emailToInvite}`);
      await onInvalidate();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to invite account', 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleSaveAccount = async (
    acc: Account,
    overrides?: { role?: AccountRole; status?: 'ACTIVE' | 'DISABLED' }
  ) => {
    setBusyAccountId(acc.id);
    try {
      const role = overrides?.role ?? acc.role;
      const status = overrides?.status ?? acc.status;
      const row = permMatrix[acc.id] ?? {};
      const permissions =
        role === 'MEMBER'
          ? Object.entries(row)
              .filter(([, level]) => level === 'VIEW' || level === 'MANAGE')
              .map(([groupId, permission]) => ({
                groupId,
                permission: permission as PermissionLevel,
              }))
          : [];

      await api.updateAccount(acc.id, { role, status, permissions });
      onNotify(`Updated ${acc.email}`);
      await onInvalidate();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to update account', 'error');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!accountPendingDelete) return;
    const target = accountPendingDelete;
    setBusyAccountId(target.id);
    try {
      await api.deleteAccount(target.id);
      setAccountPendingDelete(null);
      onNotify(`Deleted ${target.email}`);
      await onInvalidate();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to delete account', 'error');
    } finally {
      setBusyAccountId(null);
    }
  };

  const templateDirty = templateDraft !== settings.baseFirewallTemplate;

  return (
    <div className="space-y-6">
      <h1 className="hidden lg:block text-2xl font-semibold tracking-tight text-ink">
        Settings
      </h1>

      {/* Allow All Mode */}
      <section className="rounded-2xl card-surface p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">Allow All Mode</h2>
          </div>
          <p className="text-xs text-ink-muted">
            Bypass allowlists and grant internet access to all LAN devices.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`hidden sm:inline text-xs font-medium ${
              settings.allowAllMode ? 'text-status-warn' : 'text-ink-subtle'
            }`}
          >
            {settings.allowAllMode ? 'On' : 'Off'}
          </span>
          <ToggleSwitch
            checked={settings.allowAllMode}
            disabled={savingSettings}
            onChange={(next) => void handleToggleAllowAll(next)}
            label="Toggle Allow All Mode"
          />
        </div>
      </section>

      {/* Accounts & Permissions */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Accounts</h2>
          <span className="text-xs text-ink-subtle tabular-nums">{accounts.length}</span>
        </div>

        {/* Invite Form */}
        <form
          onSubmit={handleInviteSubmit}
          className="p-4 sm:p-5 border-b border-hairline bg-surface-2/40 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 space-y-1">
              <label htmlFor="invite-email" className="block text-xs font-medium text-ink-muted">
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="user@gmail.com"
                className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor="invite-name" className="block text-xs font-medium text-ink-muted">
                Name
              </label>
              <input
                id="invite-name"
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Optional"
                className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="invite-role" className="block text-xs font-medium text-ink-muted">
                Role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as AccountRole)}
                className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-2.5 text-sm sm:text-xs text-ink"
              >
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
            <div className="hidden sm:flex sm:col-span-2 items-end">
              <button
                type="submit"
                disabled={inviting || !inviteEmail.trim()}
                className="w-full h-9 px-3 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{inviting ? 'Inviting…' : 'Invite'}</span>
              </button>
            </div>
          </div>

          {inviteRole === 'MEMBER' && groups.length > 0 && (
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2.5 pt-1">
              <span className="text-xs text-ink-subtle">Group access:</span>
              {groups.map((g) => (
                <label
                  key={g.id}
                  className="flex items-center justify-between sm:inline-flex gap-2 text-xs text-ink"
                >
                  <span className="text-ink-muted truncate">{g.name}</span>
                  <select
                    aria-label={`Initial permission for ${g.name}`}
                    value={invitePerms[g.id] ?? 'NONE'}
                    onChange={(e) =>
                      setInvitePerms((prev) => ({
                        ...prev,
                        [g.id]: e.target.value as MatrixPerm,
                      }))
                    }
                    className="h-9 sm:h-8 rounded-lg border border-hairline-strong bg-canvas px-2.5 text-xs text-ink"
                  >
                    <option value="NONE">None</option>
                    <option value="VIEW">View</option>
                    <option value="MANAGE">Manage</option>
                  </select>
                </label>
              ))}
            </div>
          )}

          <button
            type="submit"
            disabled={inviting || !inviteEmail.trim()}
            className="sm:hidden w-full h-12 px-4 rounded-xl bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{inviting ? 'Inviting…' : 'Invite'}</span>
          </button>
        </form>

        {/* Desktop Accounts Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-hairline bg-surface-2/60 text-ink-muted">
                <th className="py-3 px-4 font-medium">Account</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Status</th>
                {groups.map((g) => (
                  <th key={g.id} className="py-3 px-3 font-medium whitespace-nowrap">
                    {g.name}
                  </th>
                ))}
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentAccount.id;
                const isLastActiveAdmin =
                  acc.role === 'ADMIN' && acc.status === 'ACTIVE' && activeAdminCount <= 1;
                const rowPerms = permMatrix[acc.id] ?? {};
                return (
                  <tr key={acc.id} className="hover:bg-surface-2/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-ink">
                        {acc.name}{' '}
                        {isSelf && <span className="text-ink-subtle font-normal">(You)</span>}
                      </div>
                      <div className="font-mono text-[11px] text-ink-subtle">{acc.email}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        aria-label={`Role for ${acc.email}`}
                        disabled={busyAccountId === acc.id || isSelf}
                        value={acc.role}
                        onChange={(e) =>
                          void handleSaveAccount(acc, { role: e.target.value as AccountRole })
                        }
                        className="h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50"
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="MEMBER">Member</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        aria-label={`Status for ${acc.email}`}
                        disabled={busyAccountId === acc.id || isSelf}
                        value={acc.status}
                        onChange={(e) =>
                          void handleSaveAccount(acc, {
                            status: e.target.value as 'ACTIVE' | 'DISABLED',
                          })
                        }
                        className="h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="DISABLED">Disabled</option>
                      </select>
                    </td>
                    {groups.map((g) => (
                      <td key={g.id} className="py-3 px-3 whitespace-nowrap">
                        {acc.role === 'ADMIN' ? (
                          <span className="text-ink-subtle">Full</span>
                        ) : (
                          <select
                            aria-label={`${g.name} permission for ${acc.email}`}
                            disabled={busyAccountId === acc.id}
                            value={rowPerms[g.id] ?? 'NONE'}
                            onChange={(e) => {
                              const nextLevel = e.target.value as MatrixPerm;
                              setPermMatrix((prev) => ({
                                ...prev,
                                [acc.id]: { ...(prev[acc.id] ?? {}), [g.id]: nextLevel },
                              }));
                            }}
                            className="h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink"
                          >
                            <option value="NONE">None</option>
                            <option value="VIEW">View</option>
                            <option value="MANAGE">Manage</option>
                          </select>
                        )}
                      </td>
                    ))}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {acc.role === 'MEMBER' && (
                          <button
                            type="button"
                            disabled={busyAccountId === acc.id}
                            onClick={() => void handleSaveAccount(acc)}
                            className="h-8 px-3 rounded-lg border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
                          >
                            Save
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busyAccountId === acc.id || isLastActiveAdmin}
                            onClick={() => setAccountPendingDelete(acc)}
                            title={
                              isLastActiveAdmin
                                ? 'Cannot delete the last active ADMIN account'
                                : `Delete account ${acc.email}`
                            }
                            aria-label={`Delete account ${acc.email}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-status-err hover:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Account Cards */}
        <div className="md:hidden divide-y divide-hairline">
          {accounts.map((acc) => {
            const isSelf = acc.id === currentAccount.id;
            const isLastActiveAdmin =
              acc.role === 'ADMIN' && acc.status === 'ACTIVE' && activeAdminCount <= 1;
            const rowPerms = permMatrix[acc.id] ?? {};
            return (
              <div key={acc.id} className="p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">
                      {acc.name}{' '}
                      {isSelf && <span className="text-ink-subtle font-normal">(You)</span>}
                    </div>
                    <div className="font-mono text-xs text-ink-subtle truncate">{acc.email}</div>
                  </div>
                  {!isSelf && (
                    <button
                      type="button"
                      disabled={busyAccountId === acc.id || isLastActiveAdmin}
                      onClick={() => setAccountPendingDelete(acc)}
                      aria-label={`Delete account ${acc.email}`}
                      className="h-10 w-10 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[11px] text-ink-subtle">Role</span>
                    <select
                      aria-label={`Role for ${acc.email}`}
                      disabled={busyAccountId === acc.id || isSelf}
                      value={acc.role}
                      onChange={(e) =>
                        void handleSaveAccount(acc, { role: e.target.value as AccountRole })
                      }
                      className="w-full h-11 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                    >
                      <option value="ADMIN">Admin</option>
                      <option value="MEMBER">Member</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-ink-subtle">Status</span>
                    <select
                      aria-label={`Status for ${acc.email}`}
                      disabled={busyAccountId === acc.id || isSelf}
                      value={acc.status}
                      onChange={(e) =>
                        void handleSaveAccount(acc, {
                          status: e.target.value as 'ACTIVE' | 'DISABLED',
                        })
                      }
                      className="w-full h-11 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="DISABLED">Disabled</option>
                    </select>
                  </div>
                </div>

                {acc.role === 'MEMBER' && groups.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {groups.map((g) => (
                      <div key={g.id} className="flex items-center justify-between gap-3">
                        <span className="text-xs text-ink-muted truncate">{g.name}</span>
                        <select
                          aria-label={`${g.name} permission for ${acc.email}`}
                          disabled={busyAccountId === acc.id}
                          value={rowPerms[g.id] ?? 'NONE'}
                          onChange={(e) => {
                            const nextLevel = e.target.value as MatrixPerm;
                            setPermMatrix((prev) => ({
                              ...prev,
                              [acc.id]: { ...(prev[acc.id] ?? {}), [g.id]: nextLevel },
                            }));
                          }}
                          className="h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink"
                        >
                          <option value="NONE">None</option>
                          <option value="VIEW">View</option>
                          <option value="MANAGE">Manage</option>
                        </select>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={busyAccountId === acc.id}
                      onClick={() => void handleSaveAccount(acc)}
                      className="w-full h-11 rounded-xl border border-hairline-strong bg-canvas text-xs font-semibold text-ink active:bg-surface-hover mt-1"
                    >
                      Save Permissions
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Base Firewall Template */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-sm font-semibold text-ink">Base Firewall Template</h2>
            <span className="text-xs font-mono text-ink-subtle tabular-nums">
              {templateDraft.split('\n').length} lines
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {templateDirty && (
              <button
                type="button"
                onClick={() => setTemplateDraft(settings.baseFirewallTemplate)}
                className="flex-1 sm:flex-none h-10 sm:h-8 px-3.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                Revert
              </button>
            )}
            <button
              type="button"
              disabled={!templateDirty || savingSettings}
              onClick={() => void handleSaveTemplate()}
              className="flex-1 sm:flex-none h-10 sm:h-8 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>
        </div>
        <div className="p-4">
          <textarea
            aria-label="Base Firewall Template"
            rows={12}
            spellCheck={false}
            value={templateDraft}
            onChange={(e) => setTemplateDraft(e.target.value)}
            className="w-full rounded-xl border border-hairline-strong bg-canvas p-3.5 font-mono text-xs leading-6 text-ink focus:border-ink"
          />
        </div>
      </section>

      {/* Account Deletion Confirmation Modal */}
      {accountPendingDelete && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => {
              if (busyAccountId !== accountPendingDelete.id) {
                setAccountPendingDelete(null);
              }
            }}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl float-surface p-5 sm:p-6 pb-safe-sheet space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 id="delete-account-title" className="text-base font-semibold text-ink">
                  Delete account?
                </h2>
                <p className="text-xs font-mono text-ink-subtle break-all">
                  {accountPendingDelete.name} ({accountPendingDelete.email})
                </p>
              </div>
              <button
                type="button"
                disabled={busyAccountId === accountPendingDelete.id}
                onClick={() => setAccountPendingDelete(null)}
                aria-label="Close delete confirmation"
                className="h-9 w-9 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              This account will lose access immediately and cannot sign in unless invited again.
              Past audit logs, published config versions, and draft history will remain preserved
              with their name label.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={busyAccountId === accountPendingDelete.id}
                onClick={() => setAccountPendingDelete(null)}
                className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAccountId === accountPendingDelete.id}
                onClick={() => void handleConfirmDeleteAccount()}
                className="h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40"
              >
                {busyAccountId === accountPendingDelete.id ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
