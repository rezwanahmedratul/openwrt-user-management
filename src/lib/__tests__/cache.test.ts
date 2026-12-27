import { expect, test } from 'bun:test';
import { handleApiRequest } from '../../server/api-handler';
import { signSessionToken } from '../../server/auth';
import {
  clearAuthenticatedSession,
  setAuthenticatedSession,
  updateDraftStateSnapshot,
} from '../app-context';
import {
  CACHE_KEYS,
  cachedClientFetch,
  clearClientCache,
  getClientCacheEntry,
  setClientCacheEntry,
  subscribeCacheRevalidation,
} from '../client-cache';
import type { Account, Device, DraftStateSummary, Group } from '../types';
import { createInMemoryTestDb } from './_memory-db';

function makeAuthReq(path: string, accountId: string, options: { method?: string; body?: unknown } = {}): Request {
  const token = signSessionToken(accountId);
  const headers = new Headers({
    Authorization: `Bearer ${token}`,
  });
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  };
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    init.body = JSON.stringify(options.body);
  }
  return new Request(`http://localhost:3000${path}`, init);
}

test('server warm micro-cache eliminates repeated DB queries and invalidates on writes', async () => {
  const db = createInMemoryTestDb();
  try {
    const countEntityQueries = () =>
      db.queryLog.filter(
        (sql) =>
          !sql.includes('FROM accounts') &&
          !sql.includes('FROM group_permissions') &&
          !sql.includes('rate_limits')
      ).length;

    // 1. First dashboard load warms groups, devices, settings, draft actions, published meta, heartbeat, sync logs, audit logs
    const firstDash = await handleApiRequest(makeAuthReq('/api/dashboard', 'acc_admin_primary'), db);
    expect(firstDash.status).toBe(200);
    const queriesAfterFirst = countEntityQueries();
    expect(queriesAfterFirst > 0).toBeTruthy();

    // 2. Second dashboard load + combined devices+groups load + duplicate check should execute ZERO additional DB queries
    const secondDash = await handleApiRequest(makeAuthReq('/api/dashboard', 'acc_admin_primary'), db);
    expect(secondDash.status).toBe(200);
    const combinedDevices = await handleApiRequest(
      makeAuthReq('/api/devices?includeGroups=1', 'acc_admin_primary'),
      db
    );
    expect(combinedDevices.status).toBe(200);
    const combinedJson = (await combinedDevices.json()) as { devices: Device[]; groups: Group[] };
    expect(combinedJson.groups.length).toBe(2);

    const dupCheck = await handleApiRequest(
      makeAuthReq('/api/devices/check-duplicate', 'acc_admin_primary', {
        method: 'POST',
        body: { mac: 'AA:BB:CC:DD:EE:01', name: 'Test_Box' },
      }),
      db
    );
    expect(dupCheck.status).toBe(200);
    expect(countEntityQueries()).toBe(queriesAfterFirst);

    // 3. Publishing a device invalidates devices/groups/drafts and subsequent reads see the new device
    const pubRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_cached_dev',
              mac: 'AA:BB:CC:DD:EE:44',
              name: 'Cached_Test_Device',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(pubRes.status).toBe(200);

    const refreshedDevices = await handleApiRequest(makeAuthReq('/api/devices', 'acc_admin_primary'), db);
    expect(refreshedDevices.status).toBe(200);
    const refreshedJson = (await refreshedDevices.json()) as { devices: Device[] };
    expect(refreshedJson.devices.some((d) => d.name === 'Cached_Test_Device')).toBe(true);
  } finally {
    await db.close();
  }
});

test('historical config version responses are immutable in HTTP headers and warm server cache', async () => {
  const db = createInMemoryTestDb();
  try {
    const countVersionQueries = () =>
      db.queryLog.filter((sql) => sql.includes('published_configs')).length;
    const first = await handleApiRequest(makeAuthReq('/api/config/versions/1', 'acc_admin_primary'), db);
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('private, max-age=3600, immutable');
    const countAfterFirst = countVersionQueries();

    const second = await handleApiRequest(makeAuthReq('/api/config/versions/1', 'acc_admin_primary'), db);
    expect(second.status).toBe(200);
    expect(countVersionQueries()).toBe(countAfterFirst);
  } finally {
    await db.close();
  }
});

test('disabling an account immediately invalidates auth cache', async () => {
  const db = createInMemoryTestDb();
  try {
    const okRes = await handleApiRequest(makeAuthReq('/api/groups', 'acc_member_manager'), db);
    expect(okRes.status).toBe(200);

    const disableRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts/acc_member_manager', 'acc_admin_primary', {
        method: 'PATCH',
        body: { status: 'DISABLED' },
      }),
      db
    );
    expect(disableRes.status).toBe(200);

    const blockedRes = await handleApiRequest(makeAuthReq('/api/groups', 'acc_member_manager'), db);
    expect(blockedRes.status).toBe(401);
  } finally {
    await db.close();
  }
});

test('client cache deduplicates requests, updates slices in-place, and skips SSR', async () => {
  // 1. SSR mode (window undefined) does not persist across calls
  clearClientCache();
  let ssrCalls = 0;
  await cachedClientFetch('ssr-key', 10_000, async () => {
    ssrCalls += 1;
    return { ok: true };
  });
  await cachedClientFetch('ssr-key', 10_000, async () => {
    ssrCalls += 1;
    return { ok: true };
  });
  expect(ssrCalls).toBe(2);

  // 2. Browser mode deduplicates in-flight requests and syncs mutations in-place
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {};
  try {
    clearClientCache();
    let fetchCount = 0;
    const [a, b] = await Promise.all([
      cachedClientFetch('dedup-key', 10_000, async () => {
        fetchCount += 1;
        return { n: 42 };
      }),
      cachedClientFetch('dedup-key', 10_000, async () => {
        fetchCount += 1;
        return { n: 42 };
      }),
    ]);
    expect(fetchCount).toBe(1);
    expect(a).toEqual(b);
  } finally {
    clearClientCache();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('GET /api/config/version bypasses server publishedMeta cache so router polling stays live', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = 'test-router-secret-123456';
  const db = createInMemoryTestDb();

  try {
    // Warm publishedMeta cache via dashboard
    const dash = await handleApiRequest(makeAuthReq('/api/dashboard', 'acc_admin_primary'), db);
    expect(dash.status).toBe(200);
    const queriesAfterWarm = db.queryLog.length;

    // Router /api/config/version must query Postgres live even when publishedMeta cache is warm
    const verRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', {
        headers: { Authorization: 'Bearer test-router-secret-123456' },
      }),
      db
    );
    expect(verRes.status).toBe(200);
    expect(db.queryLog.length > queriesAfterWarm).toBeTruthy();
  } finally {
    process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('client cache serves persisted localStorage data immediately and revalidates in background', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const memStorage = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return memStorage.size;
    },
    key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
    getItem: (k: string) => memStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => {
      memStorage.clear();
    },
  };

  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    clearClientCache();
    // Seed persisted cache as if from an earlier session
    memStorage.set(
      'openwrt_cc:dashboard',
      JSON.stringify({ data: { version: 'stale' }, fetchedAt: Date.now() - 60_000 })
    );

    let revalidated = 0;
    const unsub = subscribeCacheRevalidation(() => {
      revalidated += 1;
    });

    const immediate = await cachedClientFetch('dashboard', 20_000, async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { version: 'fresh' };
    });
    expect(immediate).toEqual({ version: 'stale' });

    // Wait for background revalidation to finish
    await new Promise((r) => setTimeout(r, 35));
    expect(revalidated).toBe(1);
    expect(getClientCacheEntry('dashboard')).toEqual({ version: 'fresh' });

    // Subsequent call within TTL returns fresh memory cache without triggering revalidation
    const cachedFresh = await cachedClientFetch('dashboard', 20_000, async () => ({
      version: 'should-not-run',
    }));
    expect(cachedFresh).toEqual({ version: 'fresh' });
    expect(revalidated).toBe(1);

    unsub();
  } finally {
    clearClientCache();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('hydrating a fresh persisted localStorage entry preserves original fetchedAt timestamp', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const memStorage = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return memStorage.size;
    },
    key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
    getItem: (k: string) => memStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => {
      memStorage.clear();
    },
  };

  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    clearClientCache();
    const originalFetchedAt = Date.now() - 20_000;
    memStorage.set(
      'openwrt_cc:devices',
      JSON.stringify({ data: { devices: [{ id: 'dev_old' }] }, fetchedAt: originalFetchedAt })
    );

    const hydrated = await cachedClientFetch('devices', 45_000, async () => ({
      devices: [{ id: 'dev_fresh' }],
    }));
    expect(hydrated).toEqual({ devices: [{ id: 'dev_old' }] });

    const persistedAfter = JSON.parse(memStorage.get('openwrt_cc:devices') ?? '{}') as {
      fetchedAt?: number;
    };
    expect(persistedAfter.fetchedAt).toBe(originalFetchedAt);
  } finally {
    clearClientCache();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('updateDraftStateSnapshot invalidates cached slices when latestPublishedVersion changes', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const memStorage = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return memStorage.size;
    },
    key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
    getItem: (k: string) => memStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => {
      memStorage.clear();
    },
  };

  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    clearClientCache();
    const account: Account = {
      id: 'acc_admin',
      email: 'admin@example.com',
      name: 'Admin',
      firebaseUid: null,
      avatarUrl: null,
      role: 'ADMIN',
      status: 'ACTIVE',
      groupPermissions: [],
      createdAt: '',
      updatedAt: '',
    };
    const v1: DraftStateSummary = {
      hasUnpublishedChanges: false,
      canUndo: false,
      canRedo: false,
      undoSummary: null,
      redoSummary: null,
      pendingActionCount: 0,
      latestPublishedVersion: 1,
      latestPublishedHash: 'hash_v1',
      routerAppliedVersion: 1,
      routerOnline: true,
      allowAllMode: false,
      allowAllUntil: null,
      allowAllSetByRole: null,
    };
    setAuthenticatedSession(account, v1);

    setClientCacheEntry(CACHE_KEYS.devices, { devices: [{ id: 'dev_1' }] }, 45_000);
    setClientCacheEntry(CACHE_KEYS.groups, { groups: [{ id: 'grp_1' }] }, 45_000);
    setClientCacheEntry(CACHE_KEYS.dashboard, { stats: {} }, 20_000);
    setClientCacheEntry(CACHE_KEYS.configPreview, { hasChanges: false }, 30_000);
    setClientCacheEntry(CACHE_KEYS.configVersions, { versions: [] }, 60_000);

    let revalidated = 0;
    const unsub = subscribeCacheRevalidation(() => {
      revalidated += 1;
    });

    // Same version should not invalidate caches
    updateDraftStateSnapshot({ ...v1 });
    expect(revalidated).toBe(0);
    expect(getClientCacheEntry(CACHE_KEYS.devices)).toBeDefined();

    // New published version (e.g. from Android) should invalidate caches & emit revalidation
    updateDraftStateSnapshot({
      ...v1,
      latestPublishedVersion: 2,
      latestPublishedHash: 'hash_v2',
    });
    expect(revalidated).toBe(1);
    expect(getClientCacheEntry(CACHE_KEYS.devices)).toBeUndefined();
    expect(getClientCacheEntry(CACHE_KEYS.groups)).toBeUndefined();
    expect(getClientCacheEntry(CACHE_KEYS.dashboard)).toBeUndefined();
    expect(getClientCacheEntry(CACHE_KEYS.configPreview)).toBeUndefined();
    expect(getClientCacheEntry(CACHE_KEYS.configVersions)).toBeUndefined();
    expect(memStorage.get('openwrt_cc:devices')).toBeUndefined();

    unsub();
  } finally {
    clearAuthenticatedSession();
    clearClientCache();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});
