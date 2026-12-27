import React, { useState } from 'react';
import { Download, LogOut, Moon, ShieldOff, Sun } from 'lucide-react';
import { isAdmin, isManager } from '../lib/rbac';
import type { Account } from '../lib/types';

interface ProfilePageProps {
  account: Account;
  theme: 'dark' | 'light';
  hasAnyLocalEdits?: boolean;
  onSetTheme: (next: 'dark' | 'light') => void;
  onSignOut: () => Promise<void>;
  onSignOutAll: () => Promise<void>;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  account,
  theme,
  hasAnyLocalEdits = false,
  onSetTheme,
  onSignOut,
  onSignOutAll,
}) => {
  const admin = isAdmin(account);
  const manager = isManager(account);
  const [signingOut, setSigningOut] = useState<'local' | 'all' | null>(null);
  const [confirmSignOutLocal, setConfirmSignOutLocal] = useState(false);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const handleSignOutClick = async () => {
    if (signingOut) return;
    if (hasAnyLocalEdits && !confirmSignOutLocal) {
      setConfirmSignOutLocal(true);
      return;
    }
    setSigningOut('local');
    try {
      await onSignOut();
    } finally {
      setSigningOut(null);
      setConfirmSignOutLocal(false);
    }
  };

  const handleSignOutAllClick = async () => {
    if (signingOut) return;
    setSigningOut('all');
    try {
      await onSignOutAll();
    } finally {
      setSigningOut(null);
      setConfirmSignOutAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="hidden md:block text-2xl font-semibold tracking-tight text-ink">
        Account
      </h1>

      <section className="rounded-2xl card-surface divide-y divide-hairline overflow-hidden">
        {/* Identity */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {account.avatarUrl && !avatarFailed ? (
              <img
                src={account.avatarUrl}
                alt={account.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-12 w-12 rounded-full border border-hairline object-cover shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="h-12 w-12 rounded-full border border-hairline bg-surface-2 text-ink text-sm font-semibold flex items-center justify-center shrink-0"
              >
                {account.name
                  .split(' ')
                  .filter(Boolean)
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'OP'}
              </div>
            )}
            <div className="space-y-0.5 min-w-0">
              <div className="text-base font-semibold text-ink truncate">{account.name}</div>
              <div className="text-xs font-mono text-ink-muted truncate">{account.email}</div>
            </div>
          </div>
          <div className="text-xs font-medium text-ink-subtle shrink-0">
            {admin ? 'Admin' : manager ? 'Manager' : 'Member'}
          </div>
        </div>

        {/* Access */}
        <div className="p-5 space-y-3">
          <h2 className="text-xs font-semibold text-ink-muted">Access</h2>
          {admin ? (
            <p className="text-sm text-ink">Full admin access</p>
          ) : account.groupPermissions.length === 0 ? (
            <p className="text-sm text-ink-muted">No groups assigned.</p>
          ) : (
            <div className="rounded-xl border border-hairline bg-canvas divide-y divide-hairline overflow-hidden">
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

        {/* Appearance */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-ink">Appearance</h2>
          <div className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2">
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`h-10 sm:h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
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
              className={`h-10 sm:h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                theme === 'light' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Light</span>
            </button>
          </div>
        </div>

        {/* Android App */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-ink">Android App</h2>
            <p className="text-xs text-ink-muted">
              Download the latest signed OpenWrt Access APK.
            </p>
          </div>
          <a
            href="/api/android/latest"
            className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>Android App</span>
          </a>
        </div>

        {/* Sign Out */}
        <div className="p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-ink">Session</h2>
              <p className="text-xs text-ink-muted">
                Sign out clears this browser only. Sign out all revokes every browser and Android
                session immediately.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              {!confirmSignOutLocal ? (
                <button
                  type="button"
                  disabled={signingOut !== null}
                  onClick={() => void handleSignOutClick()}
                  className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-45 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span>{signingOut === 'local' ? 'Signing out…' : 'Sign Out'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={signingOut !== null}
                    onClick={() => void handleSignOutClick()}
                    className="h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-sm sm:text-xs font-semibold hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
                  >
                    {signingOut === 'local' ? 'Signing out…' : 'Discard Draft & Sign Out'}
                  </button>
                  <button
                    type="button"
                    disabled={signingOut !== null}
                    onClick={() => setConfirmSignOutLocal(false)}
                    className="h-11 sm:h-9 px-3 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover"
                  >
                    Cancel
                  </button>
                </div>
              )}
              {!confirmSignOutAll ? (
                <button
                  type="button"
                  disabled={signingOut !== null}
                  onClick={() => setConfirmSignOutAll(true)}
                  className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-status-err hover:bg-surface-hover disabled:opacity-45 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <ShieldOff className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span>Sign Out All Devices</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={signingOut !== null}
                    onClick={() => void handleSignOutAllClick()}
                    className="flex-1 sm:flex-initial h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-sm sm:text-xs font-semibold hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
                  >
                    {signingOut === 'all' ? 'Revoking…' : 'Confirm Revoke All'}
                  </button>
                  <button
                    type="button"
                    disabled={signingOut !== null}
                    onClick={() => setConfirmSignOutAll(false)}
                    className="h-11 sm:h-9 px-3 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
