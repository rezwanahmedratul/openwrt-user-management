import { expect, test } from 'bun:test';
import {
  CACHE_KEYS,
  clearClientCache,
  getClientCacheEntry,
  setClientCacheEntry,
} from '../client-cache';
import {
  cancelIdleWarmup,
  getWarmupRoutes,
  isRouteAllowedForAccount,
  prefetchMoreRoutes,
  prefetchRoute,
  startIdleWarmup,
  type PrefetchRouterLike,
} from '../prefetch';
import type { Account, DraftStateSummary, PublishedConfigMeta } from '../types';

function makeAccount(role: 'ADMIN' | 'MEMBER'): Account {
  return {
    id: `acc_${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@example.com`,
    firebaseUid: null,
    name: role,
    avatarUrl: null,
    role,
    status: 'ACTIVE',
    groupPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeDraftState(overrides: Partial<DraftStateSummary> = {}): DraftStateSummary {
  return {
    hasUnpublishedChanges: false,
    canUndo: false,
    canRedo: false,
    undoSummary: null,
    redoSummary: null,
    pendingActionCount: 0,
    latestPublishedVersion: 3,
    latestPublishedHash: 'hash_3',
    routerAppliedVersion: 3,
    routerOnline: true,
    allowAllMode: false,
    ...overrides,
  };
}

test('warmup route selection respects ADMIN vs MEMBER RBAC', () => {
  const admin = makeAccount('ADMIN');
  const member = makeAccount('MEMBER');

  expect(getWarmupRoutes(null)).toEqual([]);
  expect(getWarmupRoutes(member)).toEqual(['/devices', '/']);
  expect(getWarmupRoutes(admin)).toEqual(['/devices', '/preview', '/']);

  expect(isRouteAllowedForAccount(member, '/preview')).toBe(false);
  expect(isRouteAllowedForAccount(member, '/settings')).toBe(false);
  expect(isRouteAllowedForAccount(member, '/logs')).toBe(false);
  expect(isRouteAllowedForAccount(member, '/router')).toBe(false);
  expect(isRouteAllowedForAccount(member, '/devices')).toBe(true);
  expect(isRouteAllowedForAccount(admin, '/preview')).toBe(true);
  expect(isRouteAllowedForAccount(admin, '/settings')).toBe(true);

  const memberWithManage: Account = {
    ...member,
    groupPermissions: [{ id: 'gp_1', accountId: member.id, groupId: 'grp_1', permission: 'MANAGE' }],
  };
  expect(isRouteAllowedForAccount(memberWithManage, '/settings')).toBe(true);
});

test('prefetchRoute & prefetchMoreRoutes enforce RBAC and swallow transient errors', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = globalThis;
  try {
    cancelIdleWarmup();
    const admin = makeAccount('ADMIN');
    const member = makeAccount('MEMBER');
    const calls: string[] = [];

    const mockRouter: PrefetchRouterLike = {
      preloadRoute: async ({ to }) => {
        calls.push(to);
        if (to === '/devices') {
          throw new Error('transient network error');
        }
      },
    };

    // Member cannot preload admin routes
    await prefetchRoute(mockRouter, '/settings', member);
    expect(calls).toEqual([]);

    // Failed preload allows retry immediately
    await prefetchRoute(mockRouter, '/devices', member);
    await prefetchRoute(mockRouter, '/devices', member);
    expect(calls).toEqual(['/devices', '/devices']);

    // More button preloads only profile for member, and settings+logs+profile for admin
    calls.length = 0;
    prefetchMoreRoutes(mockRouter, member);
    await new Promise((r) => setTimeout(r, 10));
    expect(calls).toEqual(['/profile']);

    calls.length = 0;
    cancelIdleWarmup();
    prefetchMoreRoutes(mockRouter, admin);
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.sort()).toEqual(['/logs', '/profile', '/settings']);
  } finally {
    cancelIdleWarmup();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('startIdleWarmup skips current path, runs secondary preloads, and cancels on logout', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevFetch = globalThis.fetch;
  (globalThis as { window?: unknown }).window = globalThis;

  const preloadedRoutes: string[] = [];
  const fetchedUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    fetchedUrls.push(url);
    if (url === '/api/config/draft-actions') {
      return new Response(
        JSON.stringify({ actions: [], draftState: makeDraftState({ pendingActionCount: 1 }) }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === '/api/config/versions/2') {
      return new Response(
        JSON.stringify({
          version: {
            id: 'cfg_2',
            version: 2,
            firewallText: '# v2',
            ethersText: '',
            contentHash: 'h2',
            publishedBy: 'acc_admin',
            publishedByName: 'Admin',
            publishedByLabel: 'Admin',
            restoredFromVersion: null,
            restorable: true,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  try {
    clearClientCache();
    cancelIdleWarmup();

    const member = makeAccount('MEMBER');
    const versions: PublishedConfigMeta[] = [
      {
        id: 'cfg_3',
        version: 3,
        hash: 'h3',
        publishedById: 'acc_admin',
        publishedByName: 'Admin',
        publishedByLabel: 'Admin',
        restoredFromVersion: null,
        restorable: true,
        createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'cfg_2',
        version: 2,
        hash: 'h2',
        publishedById: 'acc_admin',
        publishedByName: 'Admin',
        publishedByLabel: 'Admin',
        restoredFromVersion: null,
        restorable: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    setClientCacheEntry(CACHE_KEYS.configVersions, { versions }, 60_000);

    const mockRouter: PrefetchRouterLike = {
      preloadRoute: async ({ to }) => {
        preloadedRoutes.push(to);
      },
    };

    const cancel = startIdleWarmup({
      router: mockRouter,
      account: member,
      draftState: makeDraftState({ pendingActionCount: 1, canUndo: true }),
      currentPathname: '/',
      isSessionActive: () => true,
    });

    await new Promise((r) => setTimeout(r, 900));
    cancel();

    expect(preloadedRoutes.includes('/')).toBe(false);
    expect(preloadedRoutes.sort()).toEqual(['/devices']);
    expect(fetchedUrls.includes('/api/config/draft-actions')).toBe(false);
    expect(fetchedUrls.includes('/api/config/versions/2')).toBe(true);
    expect(getClientCacheEntry(CACHE_KEYS.configVersion(2))).toBeTruthy();

    // Cancellation before idle fires aborts warmup cleanly
    preloadedRoutes.length = 0;
    const cancelImmediate = startIdleWarmup({
      router: mockRouter,
      account: member,
      draftState: makeDraftState(),
      currentPathname: '/',
      isSessionActive: () => true,
    });
    cancelImmediate();
    await new Promise((r) => setTimeout(r, 300));
    expect(preloadedRoutes).toEqual([]);
  } finally {
    cancelIdleWarmup();
    clearClientCache();
    globalThis.fetch = prevFetch;
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});
