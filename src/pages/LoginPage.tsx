import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, Moon, Sun } from 'lucide-react';
import { api, ApiError, type AuthConfigResponse } from '../lib/api-client';
import type { Account, DraftStateSummary } from '../lib/types';

interface LoginPageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthenticated: (account: Account, draftState: DraftStateSummary) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [config, setConfig] = useState<AuthConfigResponse | null>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getAuthConfig().then(setConfig).catch(() => {});
  }, []);

  const signInWithEmail = async (targetEmail: string) => {
    setError(null);
    const trimmed = targetEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid invited Google email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.createSession(trimmed);
      onAuthenticated(res.account, res.draftState);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void signInWithEmail(email);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <span className="text-sm font-semibold tracking-tight text-ink">OpenWrt Access</span>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-hairline bg-surface text-ink-muted hover:text-ink transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
        </button>
      </header>

      <main className="w-full max-w-md mx-auto my-12">
        <div className="rounded-lg border border-hairline bg-surface p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs text-ink-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Invite-only access control panel</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink text-balance">
              Sign in to OpenWrt Access
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Only pre-invited operator emails can access firewall drafts, group schedules, and router publishing.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-xs font-medium text-ink">
                Invited Email Address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@gmail.com"
                className="w-full h-11 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
              />
            </div>

            {error && (
              <div
                role="alert"
                data-testid="login-error"
                className="rounded-md border border-status-err/40 bg-surface-2 px-3.5 py-2.5 text-xs text-status-err leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-md bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-accent-hover disabled:opacity-40 transition-colors"
            >
              <span>{loading ? 'Verifying allowlist…' : 'Continue with Google Email'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {config && !config.firebaseConfigured && config.previewAccounts.length > 0 && (
            <div className="pt-5 border-t border-hairline space-y-3">
              <div className="text-xs font-medium text-ink-muted">
                Invited workspace operators
              </div>
              <div className="divide-y divide-hairline border border-hairline rounded-md overflow-hidden">
                {config.previewAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={loading}
                    onClick={() => void signInWithEmail(acc.email)}
                    className="w-full px-3.5 py-2.5 bg-canvas hover:bg-surface-hover flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink truncate">{acc.name}</div>
                      <div className="text-xs font-mono text-ink-subtle truncate">{acc.email}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-medium text-ink">{acc.role}</div>
                      <div className="text-[11px] text-ink-subtle">{acc.groupCount}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-ink-subtle flex items-center justify-between">
        <span>OpenWrt UCI Firewall &amp; Ethers Manager</span>
        <span>Invite-only allowlist</span>
      </footer>
    </div>
  );
};
