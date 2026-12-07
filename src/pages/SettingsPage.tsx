import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Save, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { api, ApiError } from '../lib/api-client';
import type { Account, DraftStateSummary, Group, RouterSettings } from '../lib/types';
import { useDialogA11y, useIsMobile } from '../lib/ui-hooks';

const AccountModal = lazy(() =>
  import('../components/AccountModal').then((m) => ({ default: m.AccountModal }))
);

function formatRoleLabel(role: Account['role']): string {
  if (role === 'ADMIN') return 'Admin';
  if (role === 'MANAGER') return 'Manager';
  return 'Member';
}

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

function summarizeGroupAccess(acc: Account, groupNameMap: Map<string, string>): string {
  if (acc.role === 'ADMIN') return 'All groups';
  const activePerms = acc.groupPermissions.filter(
    (p) => (p.permission === 'VIEW' || p.permission === 'MANAGE') && groupNameMap.has(p.groupId)
  );
  if (activePerms.length === 0) return 'No group access';
  if (activePerms.length <= 2) {
    return activePerms
      .map(
        (p) =>
          `${groupNameMap.get(p.groupId) ?? p.groupName ?? 'Group'} (${
            p.permission === 'MANAGE' ? 'Manage' : 'View'
          })`
      )
      .join(', ');
  }
  const manageCount = activePerms.filter((p) => p.permission === 'MANAGE').length;
  const viewCount = activePerms.length - manageCount;
  const parts: string[] = [];
  if (manageCount > 0) parts.push(`${manageCount} Manage`);
  if (viewCount > 0) parts.push(`${viewCount} View`);
  return `${activePerms.length} groups (${parts.join(', ')})`;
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
  const draftStateRef = useRef<DraftStateSummary>(initialData.draftState);
  const allowAllPendingRef = useRef(0);
  const allowAllSeqRef = useRef(0);
  const allowAllQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [accountSearch, setAccountSearch] = useState('');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);
  const [accountPendingDelete, setAccountPendingDelete] = useState<Account | null>(null);
  const [pendingAllowAll, setPendingAllowAll] = useState<boolean | null>(null);
  const isMobile = useIsMobile();
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const allowAllDialogRef = useRef<HTMLDivElement>(null);

  const groupNameMap = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups]
  );

  useEffect(() => {
    setAccounts(initialData.accounts);
    setGroups(initialData.groups);
    if (allowAllPendingRef.current === 0) {
      setSettings(initialData.settings);
      setTemplateDraft(initialData.settings.baseFirewallTemplate);
      draftStateRef.current = initialData.draftState;
    }
  }, [initialData]);

  useDialogA11y(
    Boolean(accountPendingDelete),
    () => setAccountPendingDelete(null),
    deleteDialogRef,
    Boolean(accountPendingDelete && deletingAccountId === accountPendingDelete.id)
  );
  useDialogA11y(
    pendingAllowAll !== null,
    () => setPendingAllowAll(null),
    allowAllDialogRef
  );

  const activeAdminCount = useMemo(
    () => accounts.filter((a) => a.role === 'ADMIN' && a.status === 'ACTIVE').length,
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)
    );
  }, [accounts, accountSearch]);

  const handleToggleAllowAll = (nextAllowAll: boolean) => {
    const seq = ++allowAllSeqRef.current;
    allowAllPendingRef.current += 1;

    setSettings((curr) => ({ ...curr, allowAllMode: nextAllowAll }));
    const optimisticDraft = { ...draftStateRef.current, allowAllMode: nextAllowAll };
    draftStateRef.current = optimisticDraft;
    onDraftStateChange(optimisticDraft);

    allowAllQueueRef.current = allowAllQueueRef.current
      .catch(() => {})
      .then(async () => {
        try {
          const res = await api.updateAdminSettings({ allowAllMode: nextAllowAll });
          if (allowAllSeqRef.current === seq) {
            setSettings(res.settings);
            draftStateRef.current = res.draftState;
            onDraftStateChange(res.draftState);
            onNotify(`Allow All Mode ${nextAllowAll ? 'enabled' : 'disabled'}`);
          }
        } catch (err) {
          if (allowAllSeqRef.current === seq) {
            setSettings((curr) => ({ ...curr, allowAllMode: !nextAllowAll }));
            const revertedDraft = { ...draftStateRef.current, allowAllMode: !nextAllowAll };
            draftStateRef.current = revertedDraft;
            onDraftStateChange(revertedDraft);
            onNotify(
              err instanceof ApiError ? err.message : 'Failed to update Allow All Mode',
              'error'
            );
          }
        } finally {
          allowAllPendingRef.current = Math.max(0, allowAllPendingRef.current - 1);
        }
      });
  };

  const handleSaveTemplate = async () => {
    setSavingSettings(true);
    try {
      const res = await api.updateAdminSettings({ baseFirewallTemplate: templateDraft });
      setSettings(res.settings);
      draftStateRef.current = res.draftState;
      onDraftStateChange(res.draftState);
      onNotify('Saved firewall template');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to save template', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!accountPendingDelete) return;
    const target = accountPendingDelete;
    setDeletingAccountId(target.id);
    try {
      await api.deleteAccount(target.id);
      setAccounts((curr) => curr.filter((a) => a.id !== target.id));
      setAccountPendingDelete(null);
      onNotify(`Deleted ${target.email}`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to delete account', 'error');
    } finally {
      setDeletingAccountId(null);
    }
  };

  const templateDirty = templateDraft !== settings.baseFirewallTemplate;

  return (
    <div className="space-y-6">
      <h1 className="hidden md:block text-2xl font-semibold tracking-tight text-ink">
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
            onChange={(next) => setPendingAllowAll(next)}
            label="Toggle Allow All Mode"
          />
        </div>
      </section>

      {/* Accounts & Permissions */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-ink">Accounts</h2>
            <span className="text-xs text-ink-subtle tabular-nums">{accounts.length}</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {accounts.length > 4 && (
              <div className="relative flex-1 sm:w-48">
                <Search
                  className="h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={accountSearch}
                  onChange={(e) => setAccountSearch(e.target.value)}
                  placeholder="Search accounts…"
                  aria-label="Search accounts"
                  className="w-full h-9 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingAccount(null);
                setAccountModalOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ml-auto sm:ml-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Account</span>
            </button>
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">No matching accounts.</div>
        ) : !isMobile ? (
          <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-surface-2/60 text-ink-muted">
                    <th className="py-3 px-4 font-medium">Account</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Access</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filteredAccounts.map((acc) => {
                    const isSelf = acc.id === currentAccount.id;
                    const isLastActiveAdmin =
                      acc.role === 'ADMIN' && acc.status === 'ACTIVE' && activeAdminCount <= 1;
                    return (
                      <tr key={acc.id} className="hover:bg-surface-2/40">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-ink">
                            {acc.name}{' '}
                            {isSelf && <span className="text-ink-subtle font-normal">(You)</span>}
                          </div>
                          <div className="font-mono text-[11px] text-ink-subtle">{acc.email}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-ink">
                          {formatRoleLabel(acc.role)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              acc.status === 'ACTIVE' ? 'text-status-ok' : 'text-ink-subtle'
                            }`}
                          >
                            {acc.status === 'ACTIVE' ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-ink-muted max-w-xs truncate">
                          {summarizeGroupAccess(acc, groupNameMap)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAccount(acc);
                                setAccountModalOpen(true);
                              }}
                              className="h-8 px-3 rounded-lg border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                disabled={deletingAccountId === acc.id || isLastActiveAdmin}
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
        ) : (
            <div className="divide-y divide-hairline">
              {filteredAccounts.map((acc) => {
                const isSelf = acc.id === currentAccount.id;
                const isLastActiveAdmin =
                  acc.role === 'ADMIN' && acc.status === 'ACTIVE' && activeAdminCount <= 1;
                return (
                  <div key={acc.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {acc.name}{' '}
                          {isSelf && <span className="text-ink-subtle font-normal">(You)</span>}
                        </div>
                        <div className="font-mono text-xs text-ink-subtle truncate">{acc.email}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccount(acc);
                            setAccountModalOpen(true);
                          }}
                          className="h-9 px-3 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink active:bg-surface-hover inline-flex items-center gap-1.5"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={deletingAccountId === acc.id || isLastActiveAdmin}
                            onClick={() => setAccountPendingDelete(acc)}
                            aria-label={`Delete account ${acc.email}`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-medium text-ink">
                        {formatRoleLabel(acc.role)}
                      </span>
                      <span aria-hidden="true" className="text-ink-subtle">
                        ·
                      </span>
                      <span
                        className={`font-medium ${
                          acc.status === 'ACTIVE' ? 'text-status-ok' : 'text-ink-subtle'
                        }`}
                      >
                        {acc.status === 'ACTIVE' ? 'Active' : 'Disabled'}
                      </span>
                      <span aria-hidden="true" className="text-ink-subtle">
                        ·
                      </span>
                      <span className="text-ink-muted truncate">
                        {summarizeGroupAccess(acc, groupNameMap)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
        )}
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

      <Suspense fallback={null}>
        {accountModalOpen && (
          <AccountModal
            open={accountModalOpen}
            account={editingAccount}
            currentAccountId={currentAccount.id}
            activeAdminCount={activeAdminCount}
            groups={groups}
            onClose={() => setAccountModalOpen(false)}
            onSaved={async (message) => {
              onNotify(message);
              await onInvalidate();
            }}
          />
        )}
      </Suspense>

      {/* Allow All Mode Confirmation Modal */}
      {pendingAllowAll !== null && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setPendingAllowAll(null)}
            aria-hidden="true"
          />
          <div
            ref={allowAllDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="allow-all-confirm-title"
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl float-surface p-5 sm:p-6 pb-safe-sheet space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="allow-all-confirm-title" className="text-base font-semibold text-ink">
                {pendingAllowAll ? 'Enable Allow All Mode?' : 'Disable Allow All Mode?'}
              </h2>
              <button
                type="button"
                onClick={() => setPendingAllowAll(null)}
                aria-label="Close confirmation"
                className="h-9 w-9 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              {pendingAllowAll
                ? 'When published, all LAN devices will bypass allowlists and receive unrestricted internet access.'
                : 'When published, internet access will return to per-device and group schedule allowlists.'}
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAllowAll(null)}
                className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = pendingAllowAll;
                  setPendingAllowAll(null);
                  handleToggleAllowAll(next);
                }}
                className="h-11 sm:h-9 px-4 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover"
              >
                {pendingAllowAll ? 'Enable Allow All' : 'Disable Allow All'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Deletion Confirmation Modal */}
      {accountPendingDelete && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => {
              if (deletingAccountId !== accountPendingDelete.id) {
                setAccountPendingDelete(null);
              }
            }}
            aria-hidden="true"
          />
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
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
                disabled={deletingAccountId === accountPendingDelete.id}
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
                disabled={deletingAccountId === accountPendingDelete.id}
                onClick={() => setAccountPendingDelete(null)}
                className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccountId === accountPendingDelete.id}
                onClick={() => void handleConfirmDeleteAccount()}
                className="h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40"
              >
                {deletingAccountId === accountPendingDelete.id ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
