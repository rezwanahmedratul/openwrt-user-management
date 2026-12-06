import React, { useState } from 'react';
import { Check, Copy, Moon, Sun, Wifi } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { signInWithGoogle, signOutFirebase } from '../lib/firebase';
import type { Account, DraftStateSummary } from '../lib/types';

interface LoginPageProps {
  theme: 'dark' | 'light';
  databaseError?: string | null;
  onToggleTheme: () => void;
  onAuthenticated: (account: Account, draftState: DraftStateSummary) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  theme,
  databaseError,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setLoading(true);
    try {
      const { idToken } = await signInWithGoogle();
      const res = await api.createSession(idToken);
      onAuthenticated(res.account, res.draftState);
    } catch (err: unknown) {
      await signOutFirebase();
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (typeof err === 'object' && err !== null && 'code' in err) {
        const code = String((err as { code: unknown }).code);
        if (code === 'auth/unauthorized-domain') {
          setUnauthorizedHost(window.location.hostname);
          setError('Add this domain to Firebase Console → Authentication → Authorized domains.');
        } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setError('Sign-in was cancelled.');
        } else if (code === 'auth/popup-blocked') {
          setError('Popups are blocked in this browser. Allow popups and try again.');
        } else if (code === 'auth/operation-not-allowed') {
          setError('Google sign-in is not enabled in Firebase Authentication.');
        } else {
          setError(`Sign-in failed (${code}).`);
        }
      } else {
        setError('Unable to sign in. Try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDevSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.createSession('dev-token');
      onAuthenticated(res.account, res.draftState);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Dev sign-in failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyHost = async () => {
    if (!unauthorizedHost) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-between p-5 sm:p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="h-7 w-7 rounded-lg bg-accent text-on-accent inline-flex items-center justify-center shrink-0">
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-ink">OpenWrt</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xl border border-hairline bg-surface text-ink-muted hover:text-ink transition-colors"
        >
          {theme === 'dark' ? (
            <Sun className="h-4.5 w-4.5 sm:h-4 sm:w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4.5 w-4.5 sm:h-4 sm:w-4" aria-hidden="true" />
          )}
        </button>
      </header>

      <main className="w-full max-w-sm mx-auto my-auto py-12">
        <div className="rounded-3xl card-surface p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-ink text-balance">
              Sign in
            </h1>
            <p className="text-sm text-ink-muted">
              Invite-only access control.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full h-12 rounded-xl bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-accent-hover active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 fill-current shrink-0"
            >
              <path d="M21.35 11.1H12v2.92h5.35c-.24 1.38-1.45 4.05-5.35 4.05-3.22 0-5.85-2.67-5.85-5.95s2.63-5.95 5.85-5.95c1.84 0 3.07.78 3.77 1.46l2.57-2.48C16.7 3.63 14.56 2.7 12 2.7 6.86 2.7 2.7 6.86 2.7 12s4.16 9.3 9.3 9.3c5.37 0 8.93-3.77 8.93-9.08 0-.61-.06-1.08-.15-1.12h.57z" />
            </svg>
            <span>{loading ? 'Signing in…' : 'Continue with Google'}</span>
          </button>

          {Boolean(
            (typeof window !== 'undefined' &&
              (window.location.hostname === 'localhost' ||
                window.location.hostname === '127.0.0.1')) ||
              import.meta.env.DEV
          ) && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleDevSignIn()}
              className="w-full h-10 rounded-xl border border-hairline-strong bg-surface text-ink text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-surface-hover active:scale-[0.99] transition-all"
            >
              <span>Sign in as Admin (Dev)</span>
            </button>
          )}

          {error && (
            <div
              role="alert"
              data-testid="login-error"
              className="rounded-xl border border-status-err/30 bg-surface-2 px-3.5 py-3 text-xs text-status-err leading-relaxed space-y-2.5"
            >
              <p>{error}</p>
              {unauthorizedHost && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
                  <code className="font-mono text-[11px] text-ink truncate">
                    {unauthorizedHost}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyHost()}
                    className="h-8 px-2.5 rounded-lg border border-hairline-strong bg-canvas text-[11px] font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedHost ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedHost ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {databaseError && (
            <div
              role="status"
              className="rounded-xl border border-hairline-strong bg-surface-2 px-3.5 py-3 text-xs text-ink-muted leading-relaxed"
            >
              <span className="font-semibold text-ink">Database offline:</span>{' '}
              {databaseError}
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-ink-subtle text-center sm:text-left">
        OpenWrt Access Manager
      </footer>
    </div>
  );
};
