import { api, getLastMutationAt } from './api-client';
import {
  CACHE_KEYS,
  getClientCacheEntry,
} from './client-cache';
import { canAccessSettings, isAdmin } from './rbac';
import type {
  Account,
  DraftStateSummary,
  PublishedConfigMeta,
} from './types';

export interface PrefetchRouterLike {
  preloadRoute: (opts: {
    to: string;
    search?: Record<string, unknown>;
  }) => Promise<unknown>;
}

const ROUTE_PRELOAD_COOLDOWN_MS = 5_000;
const IDLE_CONCURRENCY = 2;
const IDLE_STEP_DELAY_MS = 80;
const RECENT_MUTATION_PAUSE_MS = 2_000;
const RECENT_MUTATION_RETRY_DELAY_MS = 600;

const lastRoutePreloadAt = new Map<string, number>();
let activeWarmupGeneration = 0;
let cancelActiveWarmupHandle: (() => void) | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function isRouteAllowedForAccount(account: Account | null, to: string): boolean {
  if (!account) return false;
  if (to === '/settings') {
    return canAccessSettings(account);
  }
  if (to === '/preview' || to === '/router' || to === '/logs') {
    return isAdmin(account);
  }
  return true;
}

export function getWarmupRoutes(account: Account | null): string[] {
  if (!account) return [];
  if (isAdmin(account)) {
    return ['/devices', '/preview', '/'];
  }
  return ['/devices', '/'];
}

export function scheduleIdle(callback: () => void, timeoutMs = 1500): () => void {
  if (!isBrowser()) {
    return () => {};
  }

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(callback, { timeout: timeoutMs });
    return () => {
      if (typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(id);
      }
    };
  }

  const timerId = window.setTimeout(callback, 200);
  return () => {
    window.clearTimeout(timerId);
  };
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (!isBrowser()) {
      resolve();
      return;
    }
    window.setTimeout(resolve, ms);
  });
}

function waitForIdleSlot(timeoutMs = 1500): Promise<void> {
  return new Promise((resolve) => {
    scheduleIdle(resolve, timeoutMs);
  });
}

export function cancelIdleWarmup(): void {
  activeWarmupGeneration += 1;
  if (cancelActiveWarmupHandle) {
    cancelActiveWarmupHandle();
    cancelActiveWarmupHandle = null;
  }
  lastRoutePreloadAt.clear();
}

export async function prefetchRoute(
  router: PrefetchRouterLike,
  to: string,
  account: Account | null,
  options: { force?: boolean } = {}
): Promise<void> {
  if (!isBrowser()) return;
  if (!isRouteAllowedForAccount(account, to)) return;

  const now = Date.now();
  const prev = lastRoutePreloadAt.get(to) ?? 0;
  const mutatedSincePreload = getLastMutationAt() > prev;
  if (!options.force && !mutatedSincePreload && now - prev < ROUTE_PRELOAD_COOLDOWN_MS) {
    return;
  }
  lastRoutePreloadAt.set(to, now);

  try {
    await router.preloadRoute({ to });
  } catch {
    // Allow retry if preload failed transiently
    lastRoutePreloadAt.delete(to);
  }
}

export function prefetchMoreRoutes(
  router: PrefetchRouterLike,
  account: Account | null
): void {
  if (!account) return;
  if (isAdmin(account)) {
    void prefetchRoute(router, '/settings', account);
    void prefetchRoute(router, '/logs', account);
  }
  void prefetchRoute(router, '/profile', account);
}

export function prefetchDraftActions(): void {
  // Draft actions are staged strictly in client memory; no server prefetch needed.
}

export function prefetchConfigVersion(version: number): void {
  if (!isBrowser() || !Number.isInteger(version) || version <= 0) return;
  void api.getConfigVersion(version).catch(() => {});
}

export function prefetchConfigVersionsTab(currentVersion?: number): void {
  if (!isBrowser()) return;
  void api
    .getConfigVersions()
    .then((res) => {
      const candidates = res.versions
        .filter((v) => v.version !== currentVersion)
        .slice(0, 2);
      for (const meta of candidates) {
        prefetchConfigVersion(meta.version);
      }
    })
    .catch(() => {});
}

export function prefetchLogsQuery(params: {
  limit?: number;
  offset?: number;
  targetType?: string;
  search?: string;
}): void {
  if (!isBrowser()) return;
  void api.getAdminLogs(params).catch(() => {});
}

export function prefetchRouterQuery(params: {
  limit?: number;
  offset?: number;
}): void {
  if (!isBrowser()) return;
  void api.getAdminRouter(params).catch(() => {});
}

export interface IdleWarmupOptions {
  router: PrefetchRouterLike;
  account: Account;
  draftState?: DraftStateSummary | null;
  currentPathname?: string;
  getLastMutationAt?: () => number;
  isSessionActive?: () => boolean;
}

export function startIdleWarmup(options: IdleWarmupOptions): () => void {
  if (!isBrowser()) {
    return () => {};
  }

  cancelIdleWarmup();
  const generation = activeWarmupGeneration;
  let cancelled = false;

  const isAlive = () =>
    !cancelled &&
    generation === activeWarmupGeneration &&
    (options.isSessionActive ? options.isSessionActive() : true);

  const normalizePath = (p: string | undefined) => {
    if (!p || p === '') return '/';
    return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
  };

  const currentPath = normalizePath(options.currentPathname);
  const targets = getWarmupRoutes(options.account).filter(
    (route) => normalizePath(route) !== currentPath
  );

  const runWarmup = async () => {
    const conn = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
    const queue = [...targets];

    const worker = async () => {
      while (queue.length > 0 && isAlive()) {
        const lastMutation = options.getLastMutationAt ? options.getLastMutationAt() : 0;
        if (lastMutation > 0 && Date.now() - lastMutation < RECENT_MUTATION_PAUSE_MS) {
          await waitMs(RECENT_MUTATION_RETRY_DELAY_MS);
          continue;
        }

        const nextRoute = queue.shift();
        if (!nextRoute) break;

        await prefetchRoute(options.router, nextRoute, options.account);
        if (!isAlive()) break;
        await waitMs(IDLE_STEP_DELAY_MS);
      }
    };

    const workerCount = Math.min(IDLE_CONCURRENCY, queue.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (!isAlive()) return;
    await waitForIdleSlot(1200);
    if (!isAlive()) return;

    // Secondary warmup: draft history drawer if there are pending/undoable/redoable actions
    const draft = options.draftState;
    if (draft && (draft.pendingActionCount > 0 || draft.canUndo || draft.canRedo)) {
      prefetchDraftActions();
    }

    // Secondary warmup: latest 2 historical config versions for instant Compare diffs
    const cachedVersions = getClientCacheEntry<{ versions: PublishedConfigMeta[] }>(
      CACHE_KEYS.configVersions
    );
    if (cachedVersions?.versions?.length) {
      const liveVersion = draft?.latestPublishedVersion;
      const topHistorical = cachedVersions.versions
        .filter((v) => v.version !== liveVersion)
        .slice(0, 2);
      for (const meta of topHistorical) {
        if (!isAlive()) break;
        prefetchConfigVersion(meta.version);
      }
    }
  };

  const cancelScheduled = scheduleIdle(() => {
    if (!isAlive()) return;
    void runWarmup();
  }, 1200);

  const cancel = () => {
    cancelled = true;
    cancelScheduled();
  };

  cancelActiveWarmupHandle = cancel;
  return cancel;
}
