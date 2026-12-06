import React from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import { isAdmin } from '../lib/rbac';
import type { Account } from '../lib/types';

interface ProfilePageProps {
  account: Account;
  theme: 'dark' | 'light';
  onSetTheme: (next: 'dark' | 'light') => void;
  onSignOut: () => Promise<void>;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  account,
  theme,
  onSetTheme,
  onSignOut,
}) => {
  const admin = isAdmin(account);

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Profile</h1>
        <p className="text-sm text-ink-muted">
          Signed-in operator identity, group permission scope, and interface appearance.
        </p>
      </div>

      {/* Account Identity */}
      <section className="border border-hairline rounded-lg bg-surface divide-y divide-hairline">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-base font-semibold text-ink">{account.name}</div>
            <div className="text-xs font-mono text-ink-muted">{account.email}</div>
          </div>
          <div className="text-xs font-mono text-ink-muted">
            {account.role} · {account.status}
          </div>
        </div>

        {/* Assigned Groups */}
        <div className="p-5 space-y-3">
          <h2 className="text-xs font-semibold text-ink">Access Scope</h2>
          {admin ? (
            <p className="text-xs text-ink-muted leading-relaxed">
              Full <strong className="text-ink font-medium">ADMIN</strong> privileges across all Groups, Ungrouped devices, Base Firewall Template, Allow All Mode, Audit Logs, and Router Telemetry.
            </p>
          ) : account.groupPermissions.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No groups are currently assigned to this MEMBER account.
            </p>
          ) : (
            <div className="border border-hairline rounded-md divide-y divide-hairline">
              {account.groupPermissions.map((perm) => (
                <div
                  key={perm.id}
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-ink">{perm.groupName ?? perm.groupId}</span>
                  <span className="font-mono text-ink-muted">{perm.permission}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Theme Preference */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-semibold text-ink">Appearance</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Minimal flat monochrome theme stored locally in your browser.
            </p>
          </div>
          <div className="inline-flex items-center p-0.5 rounded-md border border-hairline bg-surface-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`h-8 px-3 rounded text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                theme === 'dark' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => onSetTheme('light')}
              aria-pressed={theme === 'light'}
              className={`h-8 px-3 rounded text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                theme === 'light' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Light</span>
            </button>
          </div>
        </div>

        {/* Sign Out / Switch Account */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-semibold text-ink">Session</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Sign out to switch operator roles or test invite-only allowlist sign-in.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="h-9 px-4 rounded-md border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>
    </div>
  );
};
