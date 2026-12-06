import React, { useCallback, useEffect, useState } from 'react';
import { AppShell, type RouteKey } from './components/AppShell';
import { api, ApiError } from './lib/api-client';
import { isAdmin } from './lib/rbac';
import type { Account, DraftStateSummary } from './lib/types';
import { DashboardPage } from './pages/DashboardPage';
import { DevicesPage } from './pages/DevicesPage';
import { LoginPage } from './pages/LoginPage';
import { LogsPage } from './pages/LogsPage';
import { PreviewPage } from './pages/PreviewPage';
import { ProfilePage } from './pages/ProfilePage';
import { RouterPage } from './pages/RouterPage';
import { SettingsPage } from './pages/SettingsPage';

const PATH_TO_ROUTE: Record<string, RouteKey> = {
  '/': 'dashboard',
  '/devices': 'devices',
  '/preview': 'preview',
  '/router': 'router',
  '/logs': 'logs',
  '/settings': 'settings',
  '/profile': 'profile',
};

const ROUTE_TO_PATH: Record<RouteKey, string> = {
  dashboard: '/',
  devices: '/devices',
  preview: '/preview',
  router: '/router',
  logs: '/logs',
  settings: '/settings',
  profile: '/profile',
};

function readInitialTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem('openwrt_theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(readInitialTheme);
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [draftState, setDraftState] = useState<DraftStateSummary | null>(null);
  const [route, setRoute] = useState<RouteKey>(() => {
    const pathname = window.location.pathname;
    return PATH_TO_ROUTE[pathname] ?? 'dashboard';
  });
  const [deviceGroupFilter, setDeviceGroupFilter] = useState<string>('ALL');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [busyAction, setBusyAction] = useState<'undo' | 'redo' | 'publish' | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);

  // Sync theme to document root & localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('openwrt_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = PATH_TO_ROUTE[window.location.pathname];
      if (next) setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Boot session without triggering spurious 401 console errors on first paint
  useEffect(() => {
    let active = true;
    const init = async () => {
      const explicitlyLogin = window.location.pathname === '/login';
      try {
        const status = await api.getSessionStatus();
        if (!active) return;
        if (status.authenticated && status.account && status.draftState) {
          setAccount(status.account);
          setDraftState(status.draftState);
          if (explicitlyLogin) {
            window.history.replaceState({}, '', '/');
            setRoute('dashboard');
          }
          return;
        }

        if (!explicitlyLogin && !status.firebaseConfigured && status.previewAccounts.length > 0) {
          const defaultAdmin =
            status.previewAccounts.find((a) => a.role === 'ADMIN') ??
            status.previewAccounts[0];
          const session = await api.createSession(defaultAdmin.email);
          if (!active) return;
          setAccount(session.account);
          setDraftState(session.draftState);
        }
      } catch {
        // Fall back to login page
      }
    };

    init().finally(() => {
      if (active) setBooting(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const navigate = useCallback((nextRoute: RouteKey, opts?: { groupId?: string }) => {
    if (opts?.groupId) {
      setDeviceGroupFilter(opts.groupId);
    } else if (nextRoute === 'devices') {
      setDeviceGroupFilter('ALL');
    }
    setRoute(nextRoute);
    const nextPath = ROUTE_TO_PATH[nextRoute];
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }, []);

  const handleUndo = async () => {
    setBusyAction('undo');
    try {
      const res = await api.undoDraft();
      setDraftState(res.draftState);
      setRefreshNonce((n) => n + 1);
      notify(`Undid: ${res.action.summary}`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to undo', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedo = async () => {
    setBusyAction('redo');
    try {
      const res = await api.redoDraft();
      setDraftState(res.draftState);
      setRefreshNonce((n) => n + 1);
      notify(`Redid: ${res.action.summary}`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to redo', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    setBusyAction('publish');
    try {
      const res = await api.publishDraft();
      setDraftState(res.draftState);
      setRefreshNonce((n) => n + 1);
      notify(`Published Config v${res.published.version} (${res.published.hash.slice(0, 10)})`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Publish failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } finally {
      setAccount(null);
      setDraftState(null);
      window.history.pushState({}, '', '/login');
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center">
        <div className="text-xs font-mono text-ink-muted">Loading workspace…</div>
      </div>
    );
  }

  if (!account || !draftState) {
    return (
      <LoginPage
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={(nextAccount, nextDraft) => {
          setAccount(nextAccount);
          setDraftState(nextDraft);
          setRoute('dashboard');
          window.history.pushState({}, '', '/');
          setRefreshNonce((n) => n + 1);
        }}
      />
    );
  }

  // Guard admin-only routes if a MEMBER navigates directly
  const admin = isAdmin(account);
  const safeRoute: RouteKey =
    !admin && (route === 'router' || route === 'logs' || route === 'settings')
      ? 'dashboard'
      : route;

  return (
    <AppShell
      route={safeRoute}
      onNavigate={(r) => navigate(r)}
      account={account}
      draftState={draftState}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      onUndo={handleUndo}
      onRedo={handleRedo}
      onPublish={handlePublish}
      busyAction={busyAction}
      toast={toast}
      onDismissToast={() => setToast(null)}
    >
      {safeRoute === 'dashboard' && (
        <DashboardPage
          account={account}
          refreshNonce={refreshNonce}
          onNavigate={navigate}
          onDraftStateChange={setDraftState}
          onNotify={notify}
        />
      )}

      {safeRoute === 'devices' && (
        <DevicesPage
          account={account}
          refreshNonce={refreshNonce}
          initialGroupFilter={deviceGroupFilter}
          onDraftStateChange={setDraftState}
          onNotify={notify}
        />
      )}

      {safeRoute === 'preview' && (
        <PreviewPage
          account={account}
          refreshNonce={refreshNonce}
          onDraftStateChange={setDraftState}
          onPublish={handlePublish}
          onNotify={notify}
        />
      )}

      {safeRoute === 'router' && admin && (
        <RouterPage
          refreshNonce={refreshNonce}
          onDraftStateChange={setDraftState}
          onNotify={notify}
        />
      )}

      {safeRoute === 'logs' && admin && (
        <LogsPage refreshNonce={refreshNonce} onNotify={notify} />
      )}

      {safeRoute === 'settings' && admin && (
        <SettingsPage
          currentAccount={account}
          refreshNonce={refreshNonce}
          onDraftStateChange={setDraftState}
          onNotify={notify}
        />
      )}

      {safeRoute === 'profile' && (
        <ProfilePage
          account={account}
          theme={theme}
          onSetTheme={setTheme}
          onSignOut={handleSignOut}
        />
      )}
    </AppShell>
  );
};
