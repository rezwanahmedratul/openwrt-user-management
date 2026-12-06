import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApiRequest } from '../../server/api-handler';
import { signSessionToken } from '../../server/auth';
import {
  applyDeviceDeleteToCache,
  applyDeviceUpsertToCache,
  applyGroupUpsertToCache,
  CACHE_KEYS,
  cachedClientFetch,
  clearClientCache,
  getClientCacheEntry,
  setClientCacheEntry,
} from '../client-cache';
import type { Device, DraftStateSummary, Group } from '../types';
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
    // 1. First dashboard load warms auth, groups, devices, settings, draft actions, published meta, heartbeat, sync logs, audit logs
    const firstDash = await handleApiRequest(makeAuthReq('/api/dashboard', 'acc_admin_primary'), db);
    assert.equal(firstDash.status, 200);
    const queriesAfterFirst = db.queryLog.length;
    assert.ok(queriesAfterFirst > 0);

    // 2. Second dashboard load + combined devices+groups load + duplicate check should execute ZERO additional DB queries
    const secondDash = await handleApiRequest(makeAuthReq('/api/dashboard', 'acc_admin_primary'), db);
    assert.equal(secondDash.status, 200);
    const combinedDevices = await handleApiRequest(
      makeAuthReq('/api/devices?includeGroups=1', 'acc_admin_primary'),
      db
    );
    assert.equal(combinedDevices.status, 200);
    const combinedJson = (await combinedDevices.json()) as { devices: Device[]; groups: Group[] };
    assert.equal(combinedJson.groups.length, 2);

    const dupCheck = await handleApiRequest(
      makeAuthReq('/api/devices/check-duplicate', 'acc_admin_primary', {
        method: 'POST',
        body: { mac: 'AA:BB:CC:DD:EE:01', name: 'Test_Box' },
      }),
      db
    );
    assert.equal(dupCheck.status, 200);
    assert.equal(
      db.queryLog.length,
      queriesAfterFirst,
      'Expected 0 additional DB queries when dashboard, devices+groups, and dup-check hit warm cache'
    );

    // 3. Creating a device invalidates devices/groups/drafts and subsequent reads see the new device
    const createRes = await handleApiRequest(
      makeAuthReq('/api/devices', 'acc_admin_primary', {
        method: 'POST',
        body: {
          mac: 'AA:BB:CC:DD:EE:44',
          name: 'Cached_Test_Device',
          enabled: true,
          groupId: 'grp_family',
        },
      }),
      db
    );
    assert.equal(createRes.status, 201);

    const refreshedDevices = await handleApiRequest(makeAuthReq('/api/devices', 'acc_admin_primary'), db);
    assert.equal(refreshedDevices.status, 200);
    const refreshedJson = (await refreshedDevices.json()) as { devices: Device[] };
    assert.equal(refreshedJson.devices.some((d) => d.name === 'Cached_Test_Device'), true);
  } finally {
    await db.close();
  }
});

test('historical config version responses are immutable in HTTP headers and warm server cache', async () => {
  const db = createInMemoryTestDb();
  try {
    const first = await handleApiRequest(makeAuthReq('/api/config/versions/1', 'acc_admin_primary'), db);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('Cache-Control'), 'private, max-age=3600, immutable');
    const countAfterFirst = db.queryLog.length;

    const second = await handleApiRequest(makeAuthReq('/api/config/versions/1', 'acc_admin_primary'), db);
    assert.equal(second.status, 200);
    assert.equal(db.queryLog.length, countAfterFirst);
  } finally {
    await db.close();
  }
});

test('disabling an account immediately invalidates auth cache', async () => {
  const db = createInMemoryTestDb();
  try {
    const okRes = await handleApiRequest(makeAuthReq('/api/groups', 'acc_member_manager'), db);
    assert.equal(okRes.status, 200);

    const disableRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts/acc_member_manager', 'acc_admin_primary', {
        method: 'PATCH',
        body: { status: 'DISABLED' },
      }),
      db
    );
    assert.equal(disableRes.status, 200);

    const blockedRes = await handleApiRequest(makeAuthReq('/api/groups', 'acc_member_manager'), db);
    assert.equal(blockedRes.status, 401);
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
  assert.equal(ssrCalls, 2);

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
    assert.equal(fetchCount, 1);
    assert.deepEqual(a, b);

    const draftState: DraftStateSummary = {
      hasUnpublishedChanges: true,
      canUndo: true,
      canRedo: false,
      undoSummary: 'Added Laptop',
      redoSummary: null,
      pendingActionCount: 1,
      latestPublishedVersion: 1,
      latestPublishedHash: 'abc',
      routerAppliedVersion: 1,
      routerOnline: true,
      allowAllMode: false,
    };

    const group: Group = {
      id: 'grp_1',
      name: 'Family',
      description: '',
      enabled: true,
      startDate: null,
      stopDate: null,
      startTime: null,
      stopTime: null,
      weekdays: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deviceCount: 0,
      allowedCount: 0,
    };
    const dev: Device = {
      id: 'dev_1',
      mac: 'AA:BB:CC:DD:EE:01',
      name: 'Laptop',
      enabled: true,
      groupId: 'grp_1',
      groupName: 'Family',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    setClientCacheEntry(CACHE_KEYS.groups, { groups: [group], draftState }, 30_000);
    setClientCacheEntry(CACHE_KEYS.devices, { devices: [], draftState }, 30_000);

    applyDeviceUpsertToCache(dev, draftState);
    const devSnap = getClientCacheEntry<{ devices: Device[] }>(CACHE_KEYS.devices);
    const grpSnap = getClientCacheEntry<{ groups: Group[] }>(CACHE_KEYS.groups);
    assert.equal(devSnap?.devices.length, 1);
    assert.equal(grpSnap?.groups[0].deviceCount, 1);
    assert.equal(grpSnap?.groups[0].allowedCount, 1);

    applyGroupUpsertToCache({ ...group, name: 'Family Renamed' }, draftState);
    const renamedDevSnap = getClientCacheEntry<{ devices: Device[] }>(CACHE_KEYS.devices);
    assert.equal(renamedDevSnap?.devices[0].groupName, 'Family Renamed');

    applyDeviceDeleteToCache('dev_1', draftState);
    const afterDelDev = getClientCacheEntry<{ devices: Device[] }>(CACHE_KEYS.devices);
    const afterDelGrp = getClientCacheEntry<{ groups: Group[] }>(CACHE_KEYS.groups);
    assert.equal(afterDelDev?.devices.length, 0);
    assert.equal(afterDelGrp?.groups[0].deviceCount, 0);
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
    assert.equal(dash.status, 200);
    const queriesAfterWarm = db.queryLog.length;

    // Router /api/config/version must query Postgres live even when publishedMeta cache is warm
    const verRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', {
        headers: { Authorization: 'Bearer test-router-secret-123456' },
      }),
      db
    );
    assert.equal(verRes.status, 200);
    assert.ok(
      db.queryLog.length > queriesAfterWarm,
      'Expected /api/config/version to execute a live query instead of serving cached publishedMeta'
    );
  } finally {
    process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});
