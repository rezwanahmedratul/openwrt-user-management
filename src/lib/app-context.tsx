import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { redirect, useRouter } from '@tanstack/react-router';
import { api, ApiError, getLastMutationAt, setAuthToken } from './api-client';
import {
  clearClientCache,
  emitCacheRevalidated,
  invalidatePublishedVersionCaches,
  subscribeCacheRevalidation,
} from './client-cache';
import {
  buildMergedLocalState,
  commitPublishedToBaseState,
  createEmptyBaseState,
  createLocalDraftAction,
  type LocalDraftAction,
  type LocalDraftBaseState,
  type MergedLocalState,
  mergeLocalDraftBaseState,
  normalizePublishOpsForRequest,
} from './local-draft';
import { cancelIdleWarmup, startIdleWarmup } from './prefetch';
import type {
  Account,
  ClientPublishOp,
  DraftActionListItem,
  DraftStateSummary,
} from './types';

export type ThemeMode = 'dark' | 'light';

export interface SessionSnapshot {
  booted: boolean;
  account: Account | null;
  draftState: DraftStateSummary | null;
  databaseConfigured: boolean;
}

const DEFAULT_DRAFT_STATE: DraftStateSummary = {
  hasUnpublishedChanges: false,
  canUndo: false,
  canRedo: false,
  undoSummary: null,
  redoSummary: null,
  pendingActionCount: 0,
  latestPublishedVersion: 0,
  latestPublishedHash: null,
  routerAppliedVersion: null,
  routerOnline: false,
  allowAllMode: false,
  allowAllUntil: null,
  allowAllSetByRole: null,
};

const SESSION_CACHE_KEY = 'openwrt_session_cache';
const SESSION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CachedSessionPayload {
  account: Account;
  draftState: DraftStateSummary;
  cachedAt: number;
}

function readCachedSession(): CachedSessionPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSessionPayload>;
    if (
      !parsed ||
      !parsed.account?.id ||
      !parsed.draftState ||
      typeof parsed.cachedAt !== 'number' ||
      Date.now() - parsed.cachedAt >= SESSION_CACHE_TTL_MS
    ) {
      window.localStorage.removeItem(SESSION_CACHE_KEY);
      return null;
    }
    return parsed as CachedSessionPayload;
  } catch {
    return null;
  }
}

function writeCachedSession(account: Account, draftState: DraftStateSummary): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedSessionPayload = {
      account,
      draftState,
      cachedAt: Date.now(),
    };
    window.localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore restricted storage environments
  }
}

function clearCachedSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_CACHE_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}

let sessionSnapshot: SessionSnapshot = {
  booted: false,
  account: null,
  draftState: null,
  databaseConfigured: true,
};

let bootPromise: Promise<SessionSnapshot> | null = null;
let revalidatePromise: Promise<void> | null = null;
const sessionListeners = new Set<() => void>();

function emitSessionChange(): void {
  for (const listener of sessionListeners) {
    listener();
  }
}

export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getSessionSnapshot(): SessionSnapshot {
  return sessionSnapshot;
}

function hasPublishedVersionChanged(
  prev: DraftStateSummary | null,
  next: DraftStateSummary
): boolean {
  if (!prev) return false;
  if (prev.latestPublishedVersion === 0 && prev.latestPublishedHash === null) {
    return false;
  }
  return (
    prev.latestPublishedVersion !== next.latestPublishedVersion ||
    prev.latestPublishedHash !== next.latestPublishedHash
  );
}

export function setAuthenticatedSession(
  account: Account,
  draftState: DraftStateSummary
): void {
  const versionChanged = hasPublishedVersionChanged(sessionSnapshot.draftState, draftState);
  writeCachedSession(account, draftState);
  sessionSnapshot = {
    booted: true,
    account,
    draftState,
    databaseConfigured: true,
  };
  if (versionChanged) {
    invalidatePublishedVersionCaches();
    emitCacheRevalidated();
  }
  emitSessionChange();
}

export function clearAuthenticatedSession(databaseConfigured = true): void {
  cancelIdleWarmup();
  clearClientCache();
  clearCachedSession();
  sessionSnapshot = {
    booted: true,
    account: null,
    draftState: null,
    databaseConfigured,
  };
  bootPromise = null;
  emitSessionChange();
}

export function updateDraftStateSnapshot(
  next: DraftStateSummary,
  options?: { revalidate?: boolean }
): void {
  if (!sessionSnapshot.account) return;
  const versionChanged = hasPublishedVersionChanged(sessionSnapshot.draftState, next);
  writeCachedSession(sessionSnapshot.account, next);
  sessionSnapshot = {
    ...sessionSnapshot,
    draftState: next,
  };
  if (versionChanged && options?.revalidate !== false) {
    invalidatePublishedVersionCaches();
    emitCacheRevalidated();
  }
  emitSessionChange();
}

function revalidateSessionInBackground(): void {
  if (revalidatePromise) return;
  revalidatePromise = api
    .getSessionStatus()
    .then((res) => {
      if (res.authenticated && res.account && res.draftState) {
        const prev = JSON.stringify({
          account: sessionSnapshot.account,
          draftState: sessionSnapshot.draftState,
        });
        const next = JSON.stringify({
          account: res.account,
          draftState: res.draftState,
        });
        if (prev !== next) {
          setAuthenticatedSession(res.account, res.draftState);
        }
      } else if (res.databaseConfigured !== false) {
        clearAuthenticatedSession(true);
      }
    })
    .catch(() => {
      // Keep optimistic session on transient network errors; API 401 still redirects via handleLoaderError
    })
    .finally(() => {
      revalidatePromise = null;
    });
}

export async function ensureSessionBooted(): Promise<SessionSnapshot> {
  if (sessionSnapshot.booted) {
    return sessionSnapshot;
  }
  const cached = readCachedSession();
  if (cached) {
    sessionSnapshot = {
      booted: true,
      account: cached.account,
      draftState: cached.draftState,
      databaseConfigured: true,
    };
    emitSessionChange();
    revalidateSessionInBackground();
    return sessionSnapshot;
  }
  if (!bootPromise) {
    bootPromise = api
      .getSessionStatus()
      .then((res) => {
        if (res.authenticated && res.account && res.draftState) {
          writeCachedSession(res.account, res.draftState);
          sessionSnapshot = {
            booted: true,
            account: res.account,
            draftState: res.draftState,
            databaseConfigured: true,
          };
        } else {
          clearCachedSession();
          sessionSnapshot = {
            booted: true,
            account: null,
            draftState: null,
            databaseConfigured: res.databaseConfigured !== false,
          };
        }
        emitSessionChange();
        return sessionSnapshot;
      })
      .catch(() => {
        sessionSnapshot = {
          booted: true,
          account: null,
          draftState: null,
          databaseConfigured: true,
        };
        emitSessionChange();
        return sessionSnapshot;
      })
      .finally(() => {
        bootPromise = null;
      });
  }
  return bootPromise;
}

export function handleLoaderError(err: unknown): never {
  if (err instanceof ApiError && err.status === 401) {
    setAuthToken(null);
    clearAuthenticatedSession();
    throw redirect({ to: '/login', replace: true });
  }
  throw err;
}

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem('openwrt_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore restricted storage environments
  }
  return 'dark';
}

export interface AppContextValue {
  account: Account | null;
  draftState: DraftStateSummary;
  draftActions: DraftActionListItem[];
  mergedState: MergedLocalState;
  hasAnyLocalEdits: boolean;
  databaseConfigured: boolean;
  booted: boolean;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  toast: { kind: 'info' | 'error'; message: string } | null;
  notify: (message: string, kind?: 'info' | 'error') => void;
  dismissToast: () => void;
  busyAction: 'undo' | 'redo' | 'publish' | 'apply' | null;
  setDraftState: (next: DraftStateSummary) => void;
  ingestServerBase: (partial: Partial<LocalDraftBaseState>) => void;
  stageDraftAction: (summary: string, ops: ClientPublishOp[]) => void;
  onDiscardDraft: () => void;
  onAuthenticated: (account: Account, draftState: DraftStateSummary) => Promise<void>;
  onSignOut: () => Promise<void>;
  onSignOutAll: () => Promise<void>;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onPublish: () => Promise<void>;
  onApplyConfigVersion: (version: number) => Promise<void>;
  invalidateRoutes: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const session = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getSessionSnapshot
  );

  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);
  const [busyAction, setBusyAction] = useState<'undo' | 'redo' | 'publish' | 'apply' | null>(null);
  const [baseState, setBaseState] = useState<LocalDraftBaseState>(() => createEmptyBaseState());
  const [draftLog, setDraftLog] = useState<{ history: LocalDraftAction[]; cursor: number }>({
    history: [],
    cursor: 0,
  });
  const toastTimerRef = useRef<number | null>(null);
  const lastFocusRevalidateRef = useRef<number>(0);

  const serverDraftSummary = session.draftState ?? DEFAULT_DRAFT_STATE;
  const effectiveBaseState = useMemo<LocalDraftBaseState>(() => {
    return {
      ...baseState,
      latestPublishedVersion:
        baseState.latestPublishedVersion || serverDraftSummary.latestPublishedVersion,
      latestPublishedHash:
        baseState.latestPublishedHash ?? serverDraftSummary.latestPublishedHash,
      routerAppliedVersion:
        baseState.routerAppliedVersion ?? serverDraftSummary.routerAppliedVersion,
      routerOnline: baseState.dashboard
        ? baseState.routerOnline
        : serverDraftSummary.routerOnline,
      serverAllowAllMode: baseState.settings
        ? baseState.settings.allowAllMode
        : serverDraftSummary.allowAllMode,
      serverAllowAllUntil: baseState.settings
        ? baseState.settings.allowAllUntil
        : (serverDraftSummary.allowAllUntil ?? null),
      serverAllowAllSetByRole: baseState.settings
        ? baseState.settings.allowAllSetByRole
        : (serverDraftSummary.allowAllSetByRole ?? null),
    };
  }, [baseState, serverDraftSummary]);

  const mergedState = useMemo(
    () => buildMergedLocalState(effectiveBaseState, draftLog.history, draftLog.cursor),
    [effectiveBaseState, draftLog]
  );

  const effectiveDraftState = useMemo<DraftStateSummary>(() => {
    if (draftLog.history.length === 0) {
      return {
        ...serverDraftSummary,
        hasUnpublishedChanges: false,
        canUndo: false,
        canRedo: false,
        undoSummary: null,
        redoSummary: null,
        undoBlockedReason: null,
        redoBlockedReason: null,
        pendingActionCount: 0,
      };
    }
    return mergedState.draftState;
  }, [draftLog.history.length, mergedState.draftState, serverDraftSummary]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0a0a0b' : '#f7f7f8');
    }
    try {
      window.localStorage.setItem('openwrt_theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  // Re-render active route when a stale-while-revalidate background fetch updates cache
  useEffect(() => {
    return subscribeCacheRevalidation(() => {
      void router.invalidate();
    });
  }, [router]);

  // Redirect to /login if background session revalidation invalidates an optimistic session
  useEffect(() => {
    if (!session.booted || session.account) return;
    if (router.state.location.pathname === '/login') return;
    void router.navigate({ to: '/login', replace: true });
  }, [router, session.account, session.booted]);

  // Background revalidation on window focus when authenticated (throttled to 60s, skipped right after local mutations)
  useEffect(() => {
    const handleFocus = () => {
      if (!getSessionSnapshot().account) return;
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRevalidateRef.current < 60_000) return;
      if (now - getLastMutationAt() < 30_000) return;
      lastFocusRevalidateRef.current = now;
      void router.invalidate();
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [router]);

  const accountPermissionKey = session.account?.groupPermissions
    .map((p) => `${p.groupId}:${p.permission}`)
    .sort()
    .join(',') ?? '';

  // Idle background warmup for role-allowed routes and key secondary views once authenticated
  useEffect(() => {
    const currentAccount = session.account;
    if (!currentAccount) {
      cancelIdleWarmup();
      return;
    }

    const cancel = startIdleWarmup({
      router,
      account: currentAccount,
      draftState: getSessionSnapshot().draftState,
      currentPathname: router.state.location.pathname,
      getLastMutationAt,
      isSessionActive: () => Boolean(getSessionSnapshot().account),
    });

    return () => {
      cancel();
    };
  }, [router, session.account?.id, session.account?.role, accountPermissionKey]);

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setDraftState = useCallback((next: DraftStateSummary) => {
    updateDraftStateSnapshot(next);
  }, []);

  const ingestServerBase = useCallback((partial: Partial<LocalDraftBaseState>) => {
    setBaseState((prev) => mergeLocalDraftBaseState(prev, partial));
  }, []);

  const stageDraftAction = useCallback(
    (summary: string, ops: ClientPublishOp[]) => {
      if (ops.length === 0) return;
      const actorName = sessionSnapshot.account?.name ?? 'Operator';
      const action = createLocalDraftAction(summary, actorName, ops);
      setDraftLog((prev) => {
        const nextHistory = [...prev.history.slice(0, prev.cursor), action];
        return { history: nextHistory, cursor: nextHistory.length };
      });
    },
    []
  );

  const onDiscardDraft = useCallback(() => {
    setDraftLog({ history: [], cursor: 0 });
    notify('Discarded local unpublished changes');
  }, [notify]);

  const invalidateRoutes = useCallback(async () => {
    await router.invalidate();
  }, [router]);

  const onAuthenticated = useCallback(
    async (account: Account, draftState: DraftStateSummary) => {
      setBaseState(createEmptyBaseState());
      setDraftLog({ history: [], cursor: 0 });
      setAuthenticatedSession(account, draftState);
      router.clearCache();
      await router.navigate({ to: '/', replace: true });
    },
    [router]
  );

  const finishSignOut = useCallback(
    async (signOutRequest: () => Promise<void>) => {
      try {
        await signOutRequest();
      } catch {
        // Clear local session regardless of network outcome
      }
      void import('./firebase').then((m) => m.signOutFirebase()).catch(() => undefined);
      setBaseState(createEmptyBaseState());
      setDraftLog({ history: [], cursor: 0 });
      setAuthToken(null);
      clearAuthenticatedSession();
      router.clearCache();
      await router.navigate({ to: '/login', replace: true });
    },
    [router]
  );

  const onSignOut = useCallback(() => finishSignOut(() => api.logout()), [finishSignOut]);

  const onSignOutAll = useCallback(() => finishSignOut(() => api.logoutAll()), [finishSignOut]);

  const onUndo = useCallback(async () => {
    setDraftLog((prev) => {
      if (prev.cursor <= 0) return prev;
      const target = prev.history[prev.cursor - 1];
      notify(`Undid: ${target.summary}`);
      return { ...prev, cursor: prev.cursor - 1 };
    });
  }, [notify]);

  const onRedo = useCallback(async () => {
    setDraftLog((prev) => {
      if (prev.cursor >= prev.history.length) return prev;
      const target = prev.history[prev.cursor];
      notify(`Redid: ${target.summary}`);
      return { ...prev, cursor: prev.cursor + 1 };
    });
  }, [notify]);

  const onPublish = useCallback(async () => {
    const opsToSend = normalizePublishOpsForRequest(mergedState.activeOps);
    if (opsToSend.length === 0) {
      notify('No changes to publish', 'error');
      return;
    }
    setBusyAction('publish');
    try {
      const res = await api.publishDraft(opsToSend);
      setDraftLog({ history: [], cursor: 0 });
      setBaseState((prev) => commitPublishedToBaseState(prev, res.published, res.draftState));
      updateDraftStateSnapshot(res.draftState, { revalidate: false });
      notify(`Published v${res.published.version}`);
      await router.invalidate();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to publish', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [mergedState.activeOps, notify, router]);

  const onApplyConfigVersion = useCallback(
    async (version: number) => {
      setBusyAction('apply');
      try {
        const res = await api.applyConfigVersion(version);
        setDraftLog({ history: [], cursor: 0 });
        setBaseState((prev) => commitPublishedToBaseState(prev, res.published, res.draftState));
        updateDraftStateSnapshot(res.draftState, { revalidate: false });
        notify(`Applied v${res.restoredFromVersion} as v${res.published.version}`);
        await router.invalidate();
      } catch (err) {
        notify(
          err instanceof ApiError ? err.message : `Unable to apply v${version}`,
          'error'
        );
        throw err;
      } finally {
        setBusyAction(null);
      }
    },
    [notify, router]
  );

  // Global keyboard shortcuts for Undo (Ctrl/Cmd+Z) and Redo (Ctrl/Cmd+Shift+Z / Ctrl+Y)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!session.account) return;
      if (busyAction !== null) return;

      const isMod = event.metaKey || event.ctrlKey;
      if (!isMod || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === 'z' && !event.shiftKey) {
        if (!effectiveDraftState.canUndo) return;
        event.preventDefault();
        void onUndo();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey && !event.metaKey)) {
        if (!effectiveDraftState.canRedo) return;
        event.preventDefault();
        void onRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busyAction, effectiveDraftState.canRedo, effectiveDraftState.canUndo, onRedo, onUndo, session.account]);

  const value = useMemo<AppContextValue>(
    () => ({
      account: session.account,
      draftState: effectiveDraftState,
      draftActions: mergedState.draftActions,
      mergedState,
      hasAnyLocalEdits: mergedState.hasAnyLocalEdits,
      databaseConfigured: session.databaseConfigured,
      booted: session.booted,
      theme,
      setTheme,
      toggleTheme,
      toast,
      notify,
      dismissToast,
      busyAction,
      setDraftState,
      ingestServerBase,
      stageDraftAction,
      onDiscardDraft,
      onAuthenticated,
      onSignOut,
      onSignOutAll,
      onUndo,
      onRedo,
      onPublish,
      onApplyConfigVersion,
      invalidateRoutes,
    }),
    [
      busyAction,
      dismissToast,
      effectiveDraftState,
      ingestServerBase,
      invalidateRoutes,
      mergedState,
      notify,
      onApplyConfigVersion,
      onAuthenticated,
      onDiscardDraft,
      onPublish,
      onRedo,
      onSignOut,
      onSignOutAll,
      onUndo,
      session.account,
      session.booted,
      session.databaseConfigured,
      setDraftState,
      setTheme,
      stageDraftAction,
      theme,
      toast,
      toggleTheme,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}

export function useMergedDevices() {
  return useAppContext().mergedState.devices;
}

export function useMergedGroups() {
  return useAppContext().mergedState.groups;
}

export function useMergedSettings() {
  return useAppContext().mergedState.settings;
}

export function usePublishStatus() {
  return useAppContext().draftState;
}
