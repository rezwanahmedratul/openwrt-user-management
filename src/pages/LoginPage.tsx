import React, { useCallback, useEffect, useState } from 'react';
import { Download, Moon, Smartphone, Sun, Wifi } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import {
  consumeGoogleRedirectResult,
  preloadFirebaseAuth,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutFirebase,
} from '../lib/firebase';
import type { Account, DraftStateSummary } from '../lib/types';

const MOBILE_CALLBACK_URI = 'openwrtmanager://auth/callback';
const MOBILE_REDIRECT_PENDING_KEY = 'openwrt_mobile_pkce_pending';
const PKCE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;
const PKCE_STATE_RE = /^[A-Za-z0-9._~-]{16,128}$/;

export interface MobileAuthParams {
  state: string;
  codeChallenge: string;
}

interface LoginPageProps {
  theme: 'dark' | 'light';
  databaseConfigured?: boolean;
  mobileAuth?: MobileAuthParams | null;
  onToggleTheme: () => void;
  onAuthenticated: (account: Account, draftState: DraftStateSummary) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  theme,
  databaseConfigured = true,
  mobileAuth = null,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileCallbackUrl, setMobileCallbackUrl] = useState<string | null>(null);

  const isMobileMode = Boolean(mobileAuth);
  const isMobileParamsValid = Boolean(
    mobileAuth &&
      PKCE_CHALLENGE_RE.test(mobileAuth.codeChallenge) &&
      PKCE_STATE_RE.test(mobileAuth.state)
  );

  const completeMobileHandoff = useCallback(
    async (idToken: string, params: MobileAuthParams) => {
      const res = await api.createMobileAuthCode(idToken, params.codeChallenge);
      const callback = `${MOBILE_CALLBACK_URI}?code=${encodeURIComponent(res.code)}&state=${encodeURIComponent(params.state)}`;
      setMobileCallbackUrl(callback);
      void signOutFirebase();
      window.location.href = callback;
    },
    []
  );

  useEffect(() => {
    preloadFirebaseAuth();
  }, []);

  useEffect(() => {
    if (!isMobileMode || !isMobileParamsValid || !mobileAuth) return;
    let active = true;
    const pendingRaw = (() => {
      try {
        return window.sessionStorage.getItem(MOBILE_REDIRECT_PENDING_KEY);
      } catch {
        return null;
      }
    })();
    if (!pendingRaw) return;

    setLoading(true);
    void (async () => {
      try {
        try {
          window.sessionStorage.removeItem(MOBILE_REDIRECT_PENDING_KEY);
        } catch {
          // Ignore storage errors
        }
        const redirectCred = await consumeGoogleRedirectResult();
        if (!active || !redirectCred) return;
        await completeMobileHandoff(redirectCred.idToken, mobileAuth);
      } catch (err: unknown) {
        if (!active) return;
        await signOutFirebase();
        setError(err instanceof ApiError ? err.message : 'Unable to complete Android sign-in.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [completeMobileHandoff, isMobileMode, isMobileParamsValid, mobileAuth]);

  const handleGoogleSignIn = async () => {
    setError(null);
    if (isMobileMode && !isMobileParamsValid) {
      setError('Invalid Android sign-in request. Return to OpenWrt Access and try again.');
      return;
    }

    setLoading(true);
    try {
      const { idToken } = await signInWithGoogle();
      if (isMobileMode && mobileAuth) {
        await completeMobileHandoff(idToken, mobileAuth);
        return;
      }
      const res = await api.createSession(idToken);
      onAuthenticated(res.account, res.draftState);
    } catch (err: unknown) {
      if (
        isMobileMode &&
        mobileAuth &&
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        String((err as { code: unknown }).code) === 'auth/popup-blocked'
      ) {
        try {
          window.sessionStorage.setItem(MOBILE_REDIRECT_PENDING_KEY, '1');
        } catch {
          // Ignore storage errors
        }
        await signInWithGoogleRedirect();
        return;
      }

      await signOutFirebase();
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (typeof err === 'object' && err !== null && 'code' in err) {
        const code = String((err as { code: unknown }).code);
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setError('Sign-in was cancelled.');
        } else if (code === 'auth/popup-blocked') {
          setError('Popups are blocked in this browser. Allow popups and try again.');
        } else {
          setError('Unable to sign in right now. Please try again.');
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
      if (isMobileMode && mobileAuth && isMobileParamsValid) {
        await completeMobileHandoff('dev-token', mobileAuth);
        return;
      }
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
            {isMobileMode && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>OpenWrt Access for Android</span>
              </div>
            )}
            <h1 className="text-2xl font-semibold tracking-tight text-ink text-balance">
              Sign in
            </h1>
            {isMobileMode && (
              <p className="text-xs text-ink-muted">
                Continue with your invited Google account to return to the Android app.
              </p>
            )}
          </div>

          {mobileCallbackUrl ? (
            <div className="space-y-3">
              <p className="text-xs text-ink-muted">
                Authentication succeeded. Returning to OpenWrt Access…
              </p>
              <a
                href={mobileCallbackUrl}
                className="w-full h-12 rounded-xl bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition-colors"
              >
                Open OpenWrt Access
              </a>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={loading || (isMobileMode && !isMobileParamsValid)}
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

              {import.meta.env.DEV && (
                <button
                  type="button"
                  disabled={loading || (isMobileMode && !isMobileParamsValid)}
                  onClick={() => void handleDevSignIn()}
                  className="w-full h-10 rounded-xl border border-hairline-strong bg-surface text-ink text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-surface-hover active:scale-[0.99] transition-all"
                >
                  <span>Sign in as Admin (Dev)</span>
                </button>
              )}
            </>
          )}

          {isMobileMode && !isMobileParamsValid && !error && (
            <div
              role="alert"
              data-testid="login-error"
              className="rounded-xl border border-status-err/30 bg-surface-2 px-3.5 py-3 text-xs text-status-err leading-relaxed"
            >
              <p>Invalid Android sign-in link. Please start sign-in from the OpenWrt Access app.</p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="login-error"
              className="rounded-xl border border-status-err/30 bg-surface-2 px-3.5 py-3 text-xs text-status-err leading-relaxed"
            >
              <p>{error}</p>
            </div>
          )}

          {!databaseConfigured && (
            <div
              role="status"
              data-testid="service-unavailable"
              className="rounded-xl border border-hairline-strong bg-surface-2 px-3.5 py-3 text-xs text-ink-muted leading-relaxed"
            >
              Service temporarily unavailable. Please try again later.
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-subtle">
        <span>OpenWrt Access Manager</span>
        <a
          href="/api/android/latest"
          className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink transition-colors"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Android App</span>
        </a>
      </footer>
    </div>
  );
};
