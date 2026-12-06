import React, { useEffect, useState } from 'react';
import { Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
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
  refreshNonce: number;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

type MatrixPerm = 'NONE' | PermissionLevel;

export const SettingsPage: React.FC<SettingsPageProps> = ({
  currentAccount,
  refreshNonce,
  onDraftStateChange,
  onNotify,
}) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [settings, setSettings] = useState<RouterSettings | null>(null);
  const [templateDraft, setTemplateDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AccountRole>('MEMBER');
  const [invitePerms, setInvitePerms] = useState<Record<string, MatrixPerm>>({});
  const [inviting, setInviting] = useState(false);

  // Track inline permission edits per account
  const [permMatrix, setPermMatrix] = useState<Record<string, Record<string, MatrixPerm>>>({});
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  const load = async () => {
    try {
      const [accRes, setRes] = await Promise.all([
        api.getAdminAccounts(),
        api.getAdminSettings(),
      ]);
      setAccounts(accRes.accounts);
      setGroups(accRes.groups);
      setSettings(setRes.settings);
      setTemplateDraft(setRes.settings.baseFirewallTemplate);
      onDraftStateChange(setRes.draftState);

      const nextMatrix: Record<string, Record<string, MatrixPerm>> = {};
      for (const acc of accRes.accounts) {
        const row: Record<string, MatrixPerm> = {};
        for (const g of accRes.groups) {
          const found = acc.groupPermissions.find((p) => p.groupId === g.id);
          row[g.id] = found ? found.permission : 'NONE';
        }
        nextMatrix[acc.id] = row;
      }
      setPermMatrix(nextMatrix);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to load settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshNonce]);

  const handleToggleAllowAll = async (nextAllowAll: boolean) => {
    setSavingSettings(true);
    try {
      const res = await api.updateAdminSettings({ allowAllMode: nextAllowAll });
      setSettings(res.settings);
      onDraftStateChange(res.draftState);
      onNotify(`${nextAllowAll ? 'Enabled' : 'Disabled'} Allow All Mode in draft`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to update Allow All Mode', 'error');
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
      onNotify('Saved Base Firewall Template to draft');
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

      await api.inviteAccount({
        email: inviteEmail.trim(),
        name: inviteName.trim() || undefined,
        role: inviteRole,
        permissions,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteRole('MEMBER');
      setInvitePerms({});
      onNotify(`Invited ${inviteEmail.trim()}`);
      await load();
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
      onNotify(`Updated permissions for ${acc.email}`);
      await load();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to update account', 'error');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleDeleteAccount = async (acc: Account) => {
    setBusyAccountId(acc.id);
    try {
      await api.deleteAccount(acc.id);
      onNotify(`Removed ${acc.email}`);
      await load();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to delete account', 'error');
    } finally {
      setBusyAccountId(null);
    }
  };

  if (loading || !settings) {
    return <div className="h-96 rounded-lg border border-hairline bg-surface animate-pulse" />;
  }

  const templateDirty = templateDraft !== settings.baseFirewallTemplate;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="text-sm text-ink-muted">
          Control global firewall modes, invite operators, assign group permissions, and edit the Base Firewall Template.
        </p>
      </div>

      {/* Section 1: Allow All Mode */}
      <section className="border border-hairline rounded-lg bg-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">Allow All Mode</h2>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            When enabled, appends <code className="font-mono">config forwarding (lan -&gt; wan)</code> to the generated firewall configuration, granting internet access to every LAN device regardless of allowlist state.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={`text-xs font-medium ${settings.allowAllMode ? 'text-status-warn' : 'text-ink-subtle'}`}>
            {settings.allowAllMode ? 'Enabled' : 'Disabled'}
          </span>
          <ToggleSwitch
            checked={settings.allowAllMode}
            disabled={savingSettings}
            onChange={(next) => void handleToggleAllowAll(next)}
            label="Toggle Allow All Mode"
          />
        </div>
      </section>

      {/* Section 2: Invited Accounts & Group Permissions Matrix */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline">
          <h2 className="text-sm font-semibold text-ink">Operator Accounts &amp; Group Permissions</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Invite-only allowlist. MEMBER accounts only see and manage explicitly assigned groups.
          </p>
        </div>

        {/* Invite Form */}
        <form onSubmit={handleInviteSubmit} className="p-5 border-b border-hairline bg-surface-2/40 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 space-y-1">
              <label htmlFor="invite-email" className="block text-xs font-medium text-ink">
                Google Email
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="operator@gmail.com"
                className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-3 text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor="invite-name" className="block text-xs font-medium text-ink">
                Display Name
              </label>
              <input
                id="invite-name"
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Optional"
                className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-3 text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="invite-role" className="block text-xs font-medium text-ink">
                Role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as AccountRole)}
                className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-2.5 text-xs text-ink"
              >
                <option value="MEMBER">MEMBER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={inviting || !inviteEmail.trim()}
                className="w-full h-9 px-3 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{inviting ? 'Inviting…' : 'Invite'}</span>
              </button>
            </div>
          </div>

          {inviteRole === 'MEMBER' && groups.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-xs text-ink-muted">Initial group access:</span>
              {groups.map((g) => (
                <label key={g.id} className="inline-flex items-center gap-1.5 text-xs text-ink">
                  <span className="text-ink-muted">{g.name}:</span>
                  <select
                    aria-label={`Initial permission for ${g.name}`}
                    value={invitePerms[g.id] ?? 'NONE'}
                    onChange={(e) =>
                      setInvitePerms((prev) => ({
                        ...prev,
                        [g.id]: e.target.value as MatrixPerm,
                      }))
                    }
                    className="h-7 rounded border border-hairline-strong bg-canvas px-2 text-xs text-ink"
                  >
                    <option value="NONE">None</option>
                    <option value="VIEW">View</option>
                    <option value="MANAGE">Manage</option>
                  </select>
                </label>
              ))}
            </div>
          )}
        </form>

        {/* Accounts & Group Permission Matrix Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-hairline bg-surface-2 text-ink-muted">
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                {groups.map((g) => (
                  <th key={g.id} className="py-2.5 px-3 font-medium whitespace-nowrap">
                    {g.name}
                  </th>
                ))}
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentAccount.id;
                const rowPerms = permMatrix[acc.id] ?? {};
                return (
                  <tr key={acc.id} className="hover:bg-surface-2/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-ink">
                        {acc.name} {isSelf && <span className="text-ink-subtle font-normal">(You)</span>}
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
                        className="h-8 rounded border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="MEMBER">MEMBER</option>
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
                        className="h-8 rounded border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="DISABLED">Disabled</option>
                      </select>
                    </td>
                    {groups.map((g) => (
                      <td key={g.id} className="py-3 px-3 whitespace-nowrap">
                        {acc.role === 'ADMIN' ? (
                          <span className="text-ink-subtle font-mono">FULL</span>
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
                            className="h-8 rounded border border-hairline-strong bg-canvas px-2 text-xs text-ink"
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
                            className="h-8 px-2.5 rounded-md border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
                          >
                            Save
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busyAccountId === acc.id}
                            onClick={() => void handleDeleteAccount(acc)}
                            aria-label={`Remove account ${acc.email}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-status-err hover:bg-surface-hover"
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
      </section>

      {/* Section 3: Base Firewall Template Editor */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Base Firewall Template</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Static OpenWrt UCI defaults, zones, and WAN input rules prepended to generated device rules.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono text-ink-subtle tabular-nums">
              {templateDraft.split('\n').length} lines
            </span>
            {templateDirty && (
              <button
                type="button"
                onClick={() => setTemplateDraft(settings.baseFirewallTemplate)}
                className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                Revert
              </button>
            )}
            <button
              type="button"
              disabled={!templateDirty || savingSettings}
              onClick={() => void handleSaveTemplate()}
              className="h-8 px-3 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Template</span>
            </button>
          </div>
        </div>
        <div className="p-4">
          <textarea
            aria-label="Base Firewall Template UCI configuration"
            rows={14}
            spellCheck={false}
            value={templateDraft}
            onChange={(e) => setTemplateDraft(e.target.value)}
            className="w-full rounded-md border border-hairline-strong bg-canvas p-3.5 font-mono text-xs leading-6 text-ink focus:border-ink"
          />
        </div>
      </section>
    </div>
  );
};
