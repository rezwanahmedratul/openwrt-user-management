import { expect, test } from 'bun:test';
import { handleApiRequest } from '../../server/api-handler';
import {
  computePkceS256Challenge,
  signMobilePkceCode,
  signSessionToken,
  verifySessionToken,
} from '../../server/auth';
import { clearPublishedConfigCache } from '../../server/cache';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from '../../server/default-template';
import { computeConfigHash } from '../config-generator';
import { createInMemoryTestDb } from './_memory-db';

function makeAuthReq(
  path: string,
  accountId: string,
  options: {
    method?: string;
    body?: unknown;
    viaCookie?: boolean;
    csrfHeader?: boolean;
    ifNoneMatch?: string;
    extraHeaders?: Record<string, string>;
  } = {}
): Request {
  const token = signSessionToken(accountId);
  const headers = new Headers(options.extraHeaders ?? {});
  if (options.viaCookie) {
    headers.set('Cookie', `owrt_session=${encodeURIComponent(token)}`);
    if (options.csrfHeader !== false) {
      headers.set('X-Requested-With', 'OpenWrtAccessManager');
    }
  } else {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.ifNoneMatch) {
    headers.set('If-None-Match', options.ifNoneMatch);
  }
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

test('private endpoints reject anonymous requests with 401 and enforce cookie CSRF', async () => {
  const db = createInMemoryTestDb();
  try {
    const anonDashboard = await handleApiRequest(
      new Request('http://localhost:3000/api/dashboard'),
      db
    );
    expect(anonDashboard.status).toBe(401);

    const anonDevices = await handleApiRequest(
      new Request('http://localhost:3000/api/devices'),
      db
    );
    expect(anonDevices.status).toBe(401);

    // Mutating request with cookie auth but missing CSRF header/Origin -> 403
    const missingCsrf = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        viaCookie: true,
        csrfHeader: false,
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_dev_1',
              mac: 'AA:BB:CC:DD:EE:22',
              name: 'Desk_PC',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(missingCsrf.status).toBe(403);

    // Same request with X-Requested-With succeeds
    const withCsrf = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        viaCookie: true,
        csrfHeader: true,
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_dev_1',
              mac: 'AA:BB:CC:DD:EE:22',
              name: 'Desk_PC',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(withCsrf.status).toBe(200);
  } finally {
    await db.close();
  }
});

test('strong ETag and 304 Not Modified work across read endpoints', async () => {
  const db = createInMemoryTestDb();
  try {
    for (const path of ['/api/dashboard', '/api/groups', '/api/devices', '/api/config/preview']) {
      const first = await handleApiRequest(makeAuthReq(path, 'acc_admin_primary'), db);
      expect(first.status).toBe(200);
      const etag = first.headers.get('ETag');
      expect(etag && etag.startsWith('"') && etag.endsWith('"')).toBeTruthy();
      if (!etag) throw new Error('Expected ETag header');
      expect(first.headers.get('Cache-Control')).toBe('private, no-cache');
      expect(first.headers.get('Vary')).toBe('Cookie, Authorization');

      const second = await handleApiRequest(
        makeAuthReq(path, 'acc_admin_primary', { ifNoneMatch: etag }),
        db
      );
      expect(second.status).toBe(304);
      expect(await second.text()).toBe('');
    }
  } finally {
    await db.close();
  }
});

test('OpenWrt router sync endpoints enforce ROUTER_SECRET and cache immutable published bodies', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = 'test-router-secret-123456';
  clearPublishedConfigCache();
  const db = createInMemoryTestDb();

  try {
    const unauthorized = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version'),
      db
    );
    expect(unauthorized.status).toBe(401);

    const routerHeaders = { Authorization: 'Bearer test-router-secret-123456' };

    // /api/config/version uses metadata only (never queries firewall_text/ethers_text)
    const verRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', { headers: routerHeaders }),
      db
    );
    expect(verRes.status).toBe(200);
    const verJson = (await verRes.json()) as { version: number; hash: string };
    expect(verJson.version).toBe(1);

    const verEtag = verRes.headers.get('ETag');
    expect(verEtag).toBeTruthy();
    if (!verEtag) throw new Error('Expected version ETag');
    const ver304 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', {
        headers: { ...routerHeaders, 'If-None-Match': verEtag },
      }),
      db
    );
    expect(ver304.status).toBe(304);

    // Fetch firewall & ethers multiple times — DB blob query should execute only once for v1
    const countBodyQueries = () =>
      db.queryLog.filter((q) => q.includes('SELECT firewall_text, ethers_text')).length;

    expect(countBodyQueries()).toBe(0);

    const fw1 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/firewall?download=true', {
        headers: routerHeaders,
      }),
      db
    );
    expect(fw1.status).toBe(200);
    expect(fw1.headers.get('Content-Disposition')).toBe('attachment; filename="firewall"');
    expect(countBodyQueries()).toBe(1);

    const eth1 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/ethers', { headers: routerHeaders }),
      db
    );
    expect(eth1.status).toBe(200);
    expect(countBodyQueries()).toBe(1);

    // Router status & heartbeat endpoints accept POSTs
    const statusRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/status', {
        method: 'POST',
        headers: { ...routerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, status: 'applied' }),
      }),
      db
    );
    expect(statusRes.status).toBe(201);

    const hbRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/heartbeat', {
        method: 'POST',
        headers: { ...routerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uptime: 3600,
          openwrt_version: 'OpenWrt 23.05.5',
          config_version: 1,
          cpu_usage: 0.12,
          memory_usage: 30.5,
          disk_free: 12000,
          wan_status: 'online',
          client_count: 5,
        }),
      }),
      db
    );
    expect(hbRes.status).toBe(201);
  } finally {
    process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('Section 3 account deletion enforces guards, preserves history labels, and keeps audit logs intact', async () => {
  const db = createInMemoryTestDb();
  try {
    // 1. Self-delete is rejected with 400
    const selfDel = await handleApiRequest(
      makeAuthReq('/api/admin/accounts/acc_admin_primary', 'acc_admin_primary', {
        method: 'DELETE',
      }),
      db
    );
    expect(selfDel.status).toBe(400);

    // 2. Invite a secondary ADMIN
    const inviteRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: { email: 'second.admin@example.com', name: 'Second Admin', role: 'ADMIN' },
      }),
      db
    );
    expect(inviteRes.status).toBe(201);
    const { account: secondAdmin } = (await inviteRes.json()) as {
      account: { id: string; email: string };
    };

    // 3. Secondary ADMIN publishes a device as v2
    const pubRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', secondAdmin.id, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_dev_sec',
              mac: 'AA:BB:CC:DD:EE:99',
              name: 'Office_Laptop',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(pubRes.status).toBe(200);

    // 4. Primary ADMIN deletes Secondary ADMIN (even though they authored PublishedConfig v2 & audit logs)
    const delRes = await handleApiRequest(
      makeAuthReq(`/api/admin/accounts/${secondAdmin.id}`, 'acc_admin_primary', {
        method: 'DELETE',
      }),
      db
    );
    expect(delRes.status).toBe(200);

    // 5. Verify preview preserves publisher label for v2
    const previewRes = await handleApiRequest(
      makeAuthReq('/api/config/preview', 'acc_admin_primary'),
      db
    );
    expect(previewRes.status).toBe(200);
    const preview = (await previewRes.json()) as {
      published: { version: number; publishedByName?: string } | null;
    };
    expect(preview.published?.version).toBe(2);
    expect(preview.published?.publishedByName).toBe('Second Admin (second.admin@example.com)');

    // 6. Verify audit logs preserve Second Admin's entries with actorId = null and preserved label
    const logsRes = await handleApiRequest(
      makeAuthReq('/api/admin/logs?search=second.admin', 'acc_admin_primary'),
      db
    );
    expect(logsRes.status).toBe(200);
    const logs = (await logsRes.json()) as {
      items: Array<{ actorId: string | null; actorName?: string; action: string }>;
    };
    const deletedAuthorLog = logs.items.find((l) => l.action === 'config.publish');
    expect(deletedAuthorLog).toBeTruthy();
    if (!deletedAuthorLog) throw new Error('Expected deletedAuthorLog');
    expect(deletedAuthorLog.actorId).toBe(null);
    expect(deletedAuthorLog.actorName).toBe('Second Admin (second.admin@example.com)');
  } finally {
    await db.close();
  }
});

test('retired direct draft-mutation and server undo/redo endpoints return 410 Gone, while batch publish handles conflicts atomically', async () => {
  const db = createInMemoryTestDb();
  try {
    for (const [path, method] of [
      ['/api/devices', 'POST'],
      ['/api/groups', 'POST'],
      ['/api/devices/bulk-import', 'POST'],
      ['/api/admin/settings', 'PATCH'],
      ['/api/config/draft-actions', 'GET'],
      ['/api/config/undo', 'POST'],
      ['/api/config/redo', 'POST'],
    ] as const) {
      const res = await handleApiRequest(makeAuthReq(path, 'acc_admin_primary', { method }), db);
      expect(res.status).toBe(410);
    }

    // Batch publish resolves local clientId references (group.create -> device.create) atomically
    const batchRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'group.create',
              clientId: 'local_grp_1',
              name: 'Kids_Tablets',
              description: '',
              enabled: true,
              startDate: null,
              stopDate: null,
              startTime: null,
              stopTime: null,
              weekdays: [],
            },
            {
              kind: 'device.create',
              clientId: 'local_dev_1',
              mac: 'AA:BB:CC:DD:EE:61',
              name: 'Kid_Switch',
              enabled: true,
              groupId: 'local_grp_1',
            },
          ],
        },
      }),
      db
    );
    expect(batchRes.status).toBe(200);
    const batchJson = (await batchRes.json()) as {
      published: { version: number; firewallText: string; ethersText: string };
    };
    expect(batchJson.published.version).toBe(2);
    expect(batchJson.published.ethersText).toMatch(/AA:BB:CC:DD:EE:61 Kid_Switch/);
    expect(batchJson.published.firewallText).toMatch(/option name 'Kids_Tablets'/);

    // Duplicate MAC in a subsequent publish rolls back atomically with 409
    const dupPublish = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_dev_2',
              mac: 'AA:BB:CC:DD:EE:62',
              name: 'Unique_Dev',
              enabled: true,
              groupId: 'grp_family',
            },
            {
              kind: 'device.create',
              clientId: 'local_dev_3',
              mac: 'AA:BB:CC:DD:EE:61',
              name: 'Dup_Mac_Dev',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(dupPublish.status).toBe(409);

    // Verify Unique_Dev was rolled back
    const devicesRes = await handleApiRequest(makeAuthReq('/api/devices', 'acc_admin_primary'), db);
    const devicesJson = (await devicesRes.json()) as { devices: Array<{ name: string }> };
    expect(devicesJson.devices.some((d) => d.name === 'Unique_Dev')).toBe(false);
  } finally {
    await db.close();
  }
});

test('config versions list, inspect, and ADMIN-only apply previous version flow', async () => {
  const db = createInMemoryTestDb();
  try {
    // 1. Add device A and publish v2
    const pub2 = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_v2_dev',
              mac: 'AA:BB:CC:DD:EE:71',
              name: 'Router_V2_Dev',
              enabled: true,
              groupId: 'grp_family',
            },
          ],
        },
      }),
      db
    );
    expect(pub2.status).toBe(200);

    // 2. Add device B and publish v3
    const pub3 = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_v3_dev',
              mac: 'AA:BB:CC:DD:EE:72',
              name: 'Router_V3_Dev',
              enabled: true,
              groupId: 'grp_homelab',
            },
          ],
        },
      }),
      db
    );
    expect(pub3.status).toBe(200);

    // 4. List & inspect versions (ADMIN-only per Q1)
    const memberListRes = await handleApiRequest(
      makeAuthReq('/api/config/versions', 'acc_member_manager'),
      db
    );
    expect(memberListRes.status).toBe(403);

    const listRes = await handleApiRequest(
      makeAuthReq('/api/config/versions', 'acc_admin_primary'),
      db
    );
    expect(listRes.status).toBe(200);
    const { versions } = (await listRes.json()) as {
      versions: Array<{ version: number; restorable: boolean }>;
    };
    expect(versions.map((v) => ({ version: v.version, restorable: v.restorable }))).toEqual([
        { version: 3, restorable: true },
        { version: 2, restorable: true },
        { version: 1, restorable: false },
      ]);

    const inspectV2 = await handleApiRequest(
      makeAuthReq('/api/config/versions/2', 'acc_admin_primary'),
      db
    );
    expect(inspectV2.status).toBe(200);
    const v2Body = (await inspectV2.json()) as {
      version: { version: number; ethersText: string; restorable: boolean };
    };
    expect(v2Body.version.version).toBe(2);
    expect(v2Body.version.ethersText).toMatch(/Router_V2_Dev/);
    expect(v2Body.version.restorable).toBe(true);

    // 5. MEMBER cannot apply a version (403)
    const memberApply = await handleApiRequest(
      makeAuthReq('/api/config/versions/2/apply', 'acc_member_manager', { method: 'POST' }),
      db
    );
    expect(memberApply.status).toBe(403);

    // 6. Legacy v1 without snapshot returns 400
    const legacyApply = await handleApiRequest(
      makeAuthReq('/api/config/versions/1/apply', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(legacyApply.status).toBe(400);

    // 7. ADMIN applies v2 -> publishes v4, discards pending draft action, restores v2 devices
    const applyV2 = await handleApiRequest(
      makeAuthReq('/api/config/versions/2/apply', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(applyV2.status).toBe(200);
    const applyBody = (await applyV2.json()) as {
      published: { version: number; restoredFromVersion: number | null; ethersText: string };
      discardedActionCount: number;
      draftState: { canUndo: boolean; canRedo: boolean; hasUnpublishedChanges: boolean };
    };
    expect(applyBody.published.version).toBe(4);
    expect(applyBody.published.restoredFromVersion).toBe(2);
    expect(applyBody.discardedActionCount).toBe(0);
    expect(applyBody.draftState.canUndo).toBe(false);
    expect(applyBody.draftState.canRedo).toBe(false);
    expect(applyBody.draftState.hasUnpublishedChanges).toBe(false);
    expect(applyBody.published.ethersText).toMatch(/Router_V2_Dev/);
    expect(applyBody.published.ethersText).not.toMatch(/Router_V3_Dev/);
  } finally {
    await db.close();
  }
});

test('router config endpoints normalize baseline firewall newline to match published hash even with empty ethers', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = 'test-router-secret-123456';
  clearPublishedConfigCache();
  const db = createInMemoryTestDb();

  try {
    const expectedHash = computeConfigHash(`${DEFAULT_BASE_FIREWALL_TEMPLATE}\n`, '');
    // Simulate a legacy pub_initial row missing trailing newline
    await db.execute(
      `INSERT INTO published_configs (id, hash, firewall_text, ethers_text, snapshot_json, restored_from_version, published_by_id, published_by_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'pub_no_nl',
        expectedHash,
        DEFAULT_BASE_FIREWALL_TEMPLATE,
        '',
        null,
        null,
        'acc_admin_primary',
        'OpenWrt Admin',
        new Date().toISOString(),
      ]
    );

    const routerHeaders = { Authorization: 'Bearer test-router-secret-123456' };
    const [verRes, fwRes, ethRes] = await Promise.all([
      handleApiRequest(
        new Request('http://localhost:3000/api/config/version', { headers: routerHeaders }),
        db
      ),
      handleApiRequest(
        new Request('http://localhost:3000/api/config/firewall?download=true', {
          headers: routerHeaders,
        }),
        db
      ),
      handleApiRequest(
        new Request('http://localhost:3000/api/config/ethers?download=true', {
          headers: routerHeaders,
        }),
        db
      ),
    ]);

    expect(verRes.status).toBe(200);
    expect(fwRes.status).toBe(200);
    expect(ethRes.status).toBe(200);

    const verJson = (await verRes.json()) as { version: number; hash: string };
    const fwText = await fwRes.text();
    const ethText = await ethRes.text();

    expect(ethText).toBe('');
    expect(computeConfigHash(fwText, ethText)).toBe(verJson.hash);
  } finally {
    process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('dev-token sign-in is rejected unless NODE_ENV=development and ENABLE_DEV_AUTH=true, and malformed JSON returns 400', async () => {
  const db = createInMemoryTestDb();
  const prevNodeEnv = process.env.NODE_ENV;
  const prevEnableDevAuth = process.env.ENABLE_DEV_AUTH;

  try {
    // 1. Unset NODE_ENV must reject dev-token
    delete process.env.NODE_ENV;
    delete process.env.ENABLE_DEV_AUTH;
    const unsetEnvRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'dev-token' }),
      }),
      db
    );
    expect(unsetEnvRes.status).toBe(401);

    // 2. Production NODE_ENV with ENABLE_DEV_AUTH=true must still reject dev-token
    process.env.NODE_ENV = 'production';
    process.env.ENABLE_DEV_AUTH = 'true';
    const prodRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'dev-token' }),
      }),
      db
    );
    expect(prodRes.status).toBe(401);

    // 3. Explicit development + ENABLE_DEV_AUTH=true succeeds
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEV_AUTH = 'true';
    const devRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'dev-token' }),
      }),
      db
    );
    expect(devRes.status).toBe(200);

    // 4. Malformed JSON returns 400
    const badJsonRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      }),
      db
    );
    expect(badJsonRes.status).toBe(400);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevEnableDevAuth === undefined) delete process.env.ENABLE_DEV_AUTH;
    else process.env.ENABLE_DEV_AUTH = prevEnableDevAuth;
    await db.close();
  }
});

test('internal database, router secret, Firebase verification, and unexpected errors are sanitized from API responses', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevRouterSecret = process.env.ROUTER_SECRET;
  const db = createInMemoryTestDb();

  try {
    // 1. Missing DATABASE_URL must not leak DATABASE_URL or Supabase details
    delete process.env.DATABASE_URL;

    const authConfigRes = await handleApiRequest(new Request('http://localhost:3000/api/auth/config'));
    expect(authConfigRes.status).toBe(200);
    const authConfigJson = (await authConfigRes.json()) as Record<string, unknown>;
    expect(authConfigJson.databaseConfigured).toBe(false);
    expect(authConfigJson.databaseError).toBeUndefined();
    expect(JSON.stringify(authConfigJson)).not.toContain('DATABASE_URL');

    const sessionStatusRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session-status')
    );
    expect(sessionStatusRes.status).toBe(200);
    const sessionStatusJson = (await sessionStatusRes.json()) as Record<string, unknown>;
    expect(sessionStatusJson.databaseConfigured).toBe(false);
    expect(sessionStatusJson.databaseError).toBeUndefined();
    expect(JSON.stringify(sessionStatusJson)).not.toContain('DATABASE_URL');

    const devicesUnavailableRes = await handleApiRequest(
      new Request('http://localhost:3000/api/devices')
    );
    expect(devicesUnavailableRes.status).toBe(503);
    const devicesUnavailableJson = (await devicesUnavailableRes.json()) as { error: string };
    expect(devicesUnavailableJson.error).toMatch(
      /^Service temporarily unavailable\. Please try again later\. \(Reference: [0-9a-f]{8}\)$/
    );
    expect(devicesUnavailableJson.error).not.toContain('DATABASE_URL');

    // 2. Missing ROUTER_SECRET must not expose env var name on router sync endpoints
    delete process.env.ROUTER_SECRET;
    const routerRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version'),
      db
    );
    expect(routerRes.status).toBe(503);
    const routerJson = (await routerRes.json()) as { error: string };
    expect(routerJson.error).toMatch(
      /^Service temporarily unavailable\. Please try again later\. \(Reference: [0-9a-f]{8}\)$/
    );
    expect(routerJson.error).not.toContain('ROUTER_SECRET');

    // 3. Firebase token verification failure returns generic 401 without internal reason/env vars
    const badTokenRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'not-a-jwt' }),
      }),
      db
    );
    expect(badTokenRes.status).toBe(401);
    const badTokenJson = (await badTokenRes.json()) as { error: string };
    expect(badTokenJson.error).toBe('Authentication failed. Please try again.');
    expect(badTokenJson.error).not.toContain('Malformed');
    expect(badTokenJson.error).not.toContain('FIREBASE_PROJECT_ID');

    // 4. Unexpected unhandled DB error returns generic 500 with opaque reference ID
    const { listAllAccounts } = await import('../../server/account-store');
    const accounts = await listAllAccounts(db);
    const adminRow = accounts.find((a) => a.role === 'ADMIN' && a.status === 'ACTIVE');
    expect(adminRow?.id).toBeTruthy();
    const { signSessionToken } = await import('../../server/auth');
    const token = signSessionToken(adminRow!.id);
    const brokenAfterAuthDb = {
      ...db,
      queryAll: async (sql: string, params?: Parameters<typeof db.queryAll>[1]) => {
        if (sql.includes('FROM devices')) {
          throw new Error('sensitive internal postgres table detail');
        }
        return db.queryAll(sql, params);
      },
    } as typeof db;
    const internalErrRes = await handleApiRequest(
      new Request('http://localhost:3000/api/devices', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      brokenAfterAuthDb
    );
    expect(internalErrRes.status).toBe(500);
    const internalErrJson = (await internalErrRes.json()) as { error: string };
    expect(internalErrJson.error).toMatch(
      /^Internal server error\. \(Reference: [0-9a-f]{8}\)$/
    );
    expect(internalErrJson.error).not.toContain('sensitive internal postgres');
  } finally {
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevRouterSecret === undefined) delete process.env.ROUTER_SECRET;
    else process.env.ROUTER_SECRET = prevRouterSecret;
    await db.close();
  }
});

test('3-role RBAC (ADMIN/MANAGER/MEMBER), ADMIN-only preview, heartbeat access, and token_version revocation', async () => {
  const db = createInMemoryTestDb();
  try {
    // 1. Invite a MANAGER and a MEMBER with MANAGE permission on grp_family
    const mgrRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: {
          email: 'manager@example.com',
          name: 'Family Manager',
          role: 'MANAGER',
          permissions: [{ groupId: 'grp_family', permission: 'MANAGE' }],
        },
      }),
      db
    );
    expect(mgrRes.status).toBe(201);
    const mgrJson = (await mgrRes.json()) as { account: { id: string; role: string } };
    expect(mgrJson.account.role).toBe('MANAGER');

    const memRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: {
          email: 'member@example.com',
          name: 'Family Member',
          role: 'MEMBER',
          permissions: [{ groupId: 'grp_family', permission: 'MANAGE' }],
        },
      }),
      db
    );
    expect(memRes.status).toBe(201);
    const memJson = (await memRes.json()) as { account: { id: string; role: string } };
    expect(memJson.account.role).toBe('MEMBER');

    const managerId = mgrJson.account.id;
    const memberId = memJson.account.id;

    // 2. /api/config/preview and /api/config/versions are ADMIN-only
    for (const actorId of [managerId, memberId]) {
      const prevRes = await handleApiRequest(makeAuthReq('/api/config/preview', actorId), db);
      expect(prevRes.status).toBe(403);
      const versRes = await handleApiRequest(makeAuthReq('/api/config/versions', actorId), db);
      expect(versRes.status).toBe(403);
    }
    const adminPrevRes = await handleApiRequest(
      makeAuthReq('/api/config/preview', 'acc_admin_primary'),
      db
    );
    expect(adminPrevRes.status).toBe(200);

    // 3. MANAGER can edit assigned group via batch publish, MEMBER cannot
    const mgrGroupPatch = await handleApiRequest(
      makeAuthReq('/api/config/publish', managerId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'device.create',
              clientId: 'local_mgr_dev',
              mac: 'AA:BB:CC:DD:EE:55',
              name: 'Mgr_Tablet',
              enabled: true,
              groupId: 'grp_family',
            },
            {
              kind: 'group.update',
              id: 'grp_family',
              patch: { description: 'Managed by manager' },
            },
          ],
        },
      }),
      db
    );
    expect(mgrGroupPatch.status).toBe(200);

    const memGroupPatch = await handleApiRequest(
      makeAuthReq('/api/config/publish', memberId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'group.update',
              id: 'grp_family',
              patch: { description: 'Blocked for member' },
            },
          ],
        },
      }),
      db
    );
    expect(memGroupPatch.status).toBe(403);

    // 4. Router Heartbeat on /api/dashboard is accessible to ADMIN, MANAGER, and MEMBER
    for (const actorId of ['acc_admin_primary', managerId, memberId]) {
      const dashRes = await handleApiRequest(makeAuthReq('/api/dashboard', actorId), db);
      expect(dashRes.status).toBe(200);
      const dashJson = (await dashRes.json()) as { heartbeat?: unknown };
      expect('heartbeat' in dashJson).toBe(true);
    }

    // 5. Split logout: POST /api/auth/logout clears local session without revoking other devices,
    //    while POST /api/auth/logout-all increments token_version and immediately revokes all tokens
    const memberToken = signSessionToken(memberId, 1);
    const localLogoutRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${memberToken}` },
      }),
      db
    );
    expect(localLogoutRes.status).toBe(200);
    const stillValidOnOtherDevice = await handleApiRequest(
      new Request('http://localhost:3000/api/devices', {
        headers: { Authorization: `Bearer ${memberToken}` },
      }),
      db
    );
    expect(stillValidOnOtherDevice.status).toBe(200);

    const logoutAllRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/logout-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${memberToken}` },
      }),
      db
    );
    expect(logoutAllRes.status).toBe(200);
    const afterLogoutAll = await handleApiRequest(
      new Request('http://localhost:3000/api/devices', {
        headers: { Authorization: `Bearer ${memberToken}` },
      }),
      db
    );
    expect(afterLogoutAll.status).toBe(401);

    // 6. Renaming a disabled secondary ADMIN succeeds even when only 1 active ADMIN exists
    const secAdminRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: { email: 'sec-admin@example.com', name: 'Secondary Admin', role: 'ADMIN' },
      }),
      db
    );
    expect(secAdminRes.status).toBe(201);
    const secAdmin = ((await secAdminRes.json()) as { account: { id: string } }).account;

    const disableSec = await handleApiRequest(
      makeAuthReq(`/api/admin/accounts/${secAdmin.id}`, 'acc_admin_primary', {
        method: 'PATCH',
        body: { status: 'DISABLED' },
      }),
      db
    );
    expect(disableSec.status).toBe(200);

    const renameDisabledSec = await handleApiRequest(
      makeAuthReq(`/api/admin/accounts/${secAdmin.id}`, 'acc_admin_primary', {
        method: 'PATCH',
        body: { name: 'Renamed Disabled Admin' },
      }),
      db
    );
    expect(renameDisabledSec.status).toBe(200);
  } finally {
    await db.close();
  }
});

test('BYO-Server discovery, PKCE mobile auth exchange, and 30-day sliding refresh work end-to-end', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevDevAuth = process.env.ENABLE_DEV_AUTH;
  process.env.NODE_ENV = 'development';
  process.env.ENABLE_DEV_AUTH = 'true';
  const db = createInMemoryTestDb();

  try {
    // 1. Discovery endpoint advertises app identity and mobile capabilities
    const cfgRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/config'),
      db
    );
    expect(cfgRes.status).toBe(200);
    const cfgJson = (await cfgRes.json()) as {
      app: string;
      apiVersion: number;
      capabilities: { mobilePkceAuth: boolean; slidingRefresh: boolean; splitLogout: boolean };
    };
    expect(cfgJson.app).toBe('openwrt-access-manager');
    expect(cfgJson.apiVersion).toBe(1);
    expect(cfgJson.capabilities.mobilePkceAuth).toBe(true);
    expect(cfgJson.capabilities.slidingRefresh).toBe(true);
    expect(cfgJson.capabilities.splitLogout).toBe(true);

    // 2. Mint 60-second PKCE code with valid S256 challenge
    const verifier = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6';
    const challenge = computePkceS256Challenge(verifier);

    const badChallengeRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/mobile-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'dev-token', codeChallenge: 'short' }),
      }),
      db
    );
    expect(badChallengeRes.status).toBe(400);

    const codeRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/mobile-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'dev-token', codeChallenge: challenge }),
      }),
      db
    );
    expect(codeRes.status).toBe(200);
    const codeJson = (await codeRes.json()) as { code: string; expiresIn: number };
    expect(codeJson.code.startsWith('mpkce.')).toBe(true);
    expect(codeJson.expiresIn).toBe(60);

    // Domain separation: PKCE code must NEVER work as a Bearer session token
    expect(verifySessionToken(codeJson.code)).toBeNull();
    const asBearer = await handleApiRequest(
      new Request('http://localhost:3000/api/me', {
        headers: { Authorization: `Bearer ${codeJson.code}` },
      }),
      db
    );
    expect(asBearer.status).toBe(401);

    // 3. Exchange rejects wrong verifier and expired codes
    const wrongVerifier = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/mobile-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: codeJson.code,
          codeVerifier: 'z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4j3i2h1g0f9e8d7c6b5a4',
        }),
      }),
      db
    );
    expect(wrongVerifier.status).toBe(401);

    const expiredCode = signMobilePkceCode('acc_admin_primary', 1, challenge, -10);
    const expiredRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/mobile-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: expiredCode, codeVerifier: verifier }),
      }),
      db
    );
    expect(expiredRes.status).toBe(401);

    // 4. Valid PKCE exchange returns 30-day Bearer token + expiresAt + account + draftState
    const exchangeRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/mobile-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeJson.code, codeVerifier: verifier }),
      }),
      db
    );
    expect(exchangeRes.status).toBe(200);
    expect(exchangeRes.headers.get('Set-Cookie')).toBeNull();
    const exchangeJson = (await exchangeRes.json()) as {
      token: string;
      expiresAt: string;
      account: { id: string; role: string };
    };
    expect(exchangeJson.account.id).toBe('acc_admin_primary');
    const parsedSession = verifySessionToken(exchangeJson.token);
    expect(parsedSession).not.toBeNull();
    const ttlSeconds = (parsedSession?.exp ?? 0) - Math.floor(Date.now() / 1000);
    expect(ttlSeconds).toBeGreaterThan(60 * 60 * 24 * 29);

    // 5. Sliding refresh issues a valid new 30-day token and fails after logout-all
    const refreshRes = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${exchangeJson.token}` },
      }),
      db
    );
    expect(refreshRes.status).toBe(200);
    const refreshJson = (await refreshRes.json()) as { token: string; expiresAt: string };
    expect(verifySessionToken(refreshJson.token)).not.toBeNull();

    const revokeAll = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/logout-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${refreshJson.token}` },
      }),
      db
    );
    expect(revokeAll.status).toBe(200);

    const refreshAfterRevoke = await handleApiRequest(
      new Request('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${refreshJson.token}` },
      }),
      db
    );
    expect(refreshAfterRevoke.status).toBe(401);
  } finally {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
    if (prevDevAuth === undefined) {
      delete process.env.ENABLE_DEV_AUTH;
    } else {
      process.env.ENABLE_DEV_AUTH = prevDevAuth;
    }
    await db.close();
  }
});

test('timed Allow All Mode enforces role caps, max-wins precedence, metadata-only publish, and auto-expiry on router poll', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = 'test-router-secret-123456';
  const db = createInMemoryTestDb();

  try {
    // Seed MANAGER (MANAGE), MEMBER (MANAGE), and VIEW-only MEMBER
    const mgrRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: {
          email: 'mgr-timed@example.com',
          name: 'Manager Timed',
          role: 'MANAGER',
          permissions: [{ groupId: 'grp_family', permission: 'MANAGE' }],
        },
      }),
      db
    );
    const mgrId = ((await mgrRes.json()) as { account: { id: string } }).account.id;

    const memRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: {
          email: 'mem-timed@example.com',
          name: 'Member Timed',
          role: 'MEMBER',
          permissions: [{ groupId: 'grp_family', permission: 'MANAGE' }],
        },
      }),
      db
    );
    const memId = ((await memRes.json()) as { account: { id: string } }).account.id;

    const viewRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: {
          email: 'view-timed@example.com',
          name: 'Viewer Timed',
          role: 'MEMBER',
          permissions: [{ groupId: 'grp_family', permission: 'VIEW' }],
        },
      }),
      db
    );
    const viewId = ((await viewRes.json()) as { account: { id: string } }).account.id;

    // 1. GET /api/settings/access-control allows MANAGE accounts without leaking admin template, blocks VIEW-only
    const viewAccessRes = await handleApiRequest(
      makeAuthReq('/api/settings/access-control', viewId),
      db
    );
    expect(viewAccessRes.status).toBe(403);

    const memAccessRes = await handleApiRequest(
      makeAuthReq('/api/settings/access-control', memId),
      db
    );
    expect(memAccessRes.status).toBe(200);
    const memAccessJson = (await memAccessRes.json()) as Record<string, unknown>;
    expect(JSON.stringify(memAccessJson)).not.toContain('baseFirewallTemplate');

    // 2. MEMBER cannot exceed 3 days, cannot enable Indefinite, and cannot edit template
    const memIndefRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', memId, {
        method: 'POST',
        body: {
          operations: [
            { kind: 'settings.update', patch: { allowAllMode: true, allowAllUntil: null } },
          ],
        },
      }),
      db
    );
    expect(memIndefRes.status).toBe(403);

    const memOverDaysRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', memId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'settings.update',
              patch: { allowAllMode: true, allowAllDuration: { unit: 'days', value: 4 } },
            },
          ],
        },
      }),
      db
    );
    expect(memOverDaysRes.status).toBe(403);

    // 3. MEMBER publishes 2 hours -> succeeds and can turn off own session early
    const mem2hRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', memId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'settings.update',
              patch: { allowAllMode: true, allowAllDuration: { unit: 'hours', value: 2 } },
            },
          ],
        },
      }),
      db
    );
    expect(mem2hRes.status).toBe(200);
    const mem2hJson = (await mem2hRes.json()) as {
      draftState: { allowAllMode: boolean; allowAllUntil: string | null; allowAllSetByRole: string | null };
    };
    expect(mem2hJson.draftState.allowAllMode).toBe(true);
    expect(mem2hJson.draftState.allowAllUntil).toBeTruthy();
    expect(mem2hJson.draftState.allowAllSetByRole).toBe('MEMBER');

    // 4. MANAGER extends active timer to 5 days even though firewall text didn't change (metadata-only publish)
    const mgr5dRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', mgrId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'settings.update',
              patch: { allowAllMode: true, allowAllDuration: { unit: 'days', value: 5 } },
            },
          ],
        },
      }),
      db
    );
    expect(mgr5dRes.status).toBe(200);
    const mgr5dJson = (await mgr5dRes.json()) as {
      draftState: { allowAllSetByRole: string | null };
    };
    expect(mgr5dJson.draftState.allowAllSetByRole).toBe('MANAGER');

    // 5. MEMBER cannot shorten MANAGER's 5d window or turn it off early (max wins -> 409 Conflict)
    const memShortenRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', memId, {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'settings.update',
              patch: { allowAllMode: true, allowAllDuration: { unit: 'days', value: 1 } },
            },
          ],
        },
      }),
      db
    );
    expect(memShortenRes.status).toBe(409);

    const memTurnOffMgrRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', memId, {
        method: 'POST',
        body: {
          operations: [
            { kind: 'settings.update', patch: { allowAllMode: false, allowAllUntil: null } },
          ],
        },
      }),
      db
    );
    expect(memTurnOffMgrRes.status).toBe(409);

    // 6. ADMIN CAN override downward (e.g., 1 hour)
    const adminLowerRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', 'acc_admin_primary', {
        method: 'POST',
        body: {
          operations: [
            {
              kind: 'settings.update',
              patch: { allowAllMode: true, allowAllDuration: { unit: 'hours', value: 1 } },
            },
          ],
        },
      }),
      db
    );
    expect(adminLowerRes.status).toBe(200);
    const adminLowerJson = (await adminLowerRes.json()) as {
      published: { version: number };
      draftState: { allowAllSetByRole: string | null };
    };
    expect(adminLowerJson.draftState.allowAllSetByRole).toBe('ADMIN');

    // 7. Simulate timer expiration in DB -> router poll GET /api/config/version auto-expires and publishes clean config
    await db.execute(
      'UPDATE router_settings SET allow_all_until = ? WHERE id = 1',
      [new Date(Date.now() - 5000).toISOString()]
    );
    const verAfterExpireRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', {
        headers: { Authorization: 'Bearer test-router-secret-123456' },
      }),
      db
    );
    expect(verAfterExpireRes.status).toBe(200);
    const verAfterExpireJson = (await verAfterExpireRes.json()) as { version: number };
    expect(verAfterExpireJson.version).toBeGreaterThan(adminLowerJson.published.version);

    const fwAfterExpireRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/firewall', {
        headers: { Authorization: 'Bearer test-router-secret-123456' },
      }),
      db
    );
    const fwAfterExpireText = await fwAfterExpireRes.text();
    expect(fwAfterExpireText).not.toMatch(/config forwarding/);

    const postExpireAccessRes = await handleApiRequest(
      makeAuthReq('/api/settings/access-control', memId),
      db
    );
    const postExpireAccessJson = (await postExpireAccessRes.json()) as {
      accessControl: { allowAllMode: boolean; allowAllUntil: string | null };
    };
    expect(postExpireAccessJson.accessControl.allowAllMode).toBe(false);
    expect(postExpireAccessJson.accessControl.allowAllUntil).toBeNull();
  } finally {
    if (prevSecret === undefined) delete process.env.ROUTER_SECRET;
    else process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});


