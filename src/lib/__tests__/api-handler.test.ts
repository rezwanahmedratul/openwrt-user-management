import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApiRequest } from '../../server/api-handler';
import { signSessionToken } from '../../server/auth';
import { clearPublishedConfigCache } from '../../server/db';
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
    assert.equal(anonDashboard.status, 401);

    const anonDevices = await handleApiRequest(
      new Request('http://localhost:3000/api/devices'),
      db
    );
    assert.equal(anonDevices.status, 401);

    // Mutating request with cookie auth but missing CSRF header/Origin -> 403
    const missingCsrf = await handleApiRequest(
      makeAuthReq('/api/devices', 'acc_admin_primary', {
        method: 'POST',
        viaCookie: true,
        csrfHeader: false,
        body: { mac: 'AA:BB:CC:DD:EE:22', name: 'Desk_PC', enabled: true, groupId: 'grp_family' },
      }),
      db
    );
    assert.equal(missingCsrf.status, 403);

    // Same request with X-Requested-With succeeds
    const withCsrf = await handleApiRequest(
      makeAuthReq('/api/devices', 'acc_admin_primary', {
        method: 'POST',
        viaCookie: true,
        csrfHeader: true,
        body: { mac: 'AA:BB:CC:DD:EE:22', name: 'Desk_PC', enabled: true, groupId: 'grp_family' },
      }),
      db
    );
    assert.equal(withCsrf.status, 201);
  } finally {
    await db.close();
  }
});

test('strong ETag and 304 Not Modified work across read endpoints', async () => {
  const db = createInMemoryTestDb();
  try {
    for (const path of ['/api/dashboard', '/api/groups', '/api/devices', '/api/config/preview']) {
      const first = await handleApiRequest(makeAuthReq(path, 'acc_admin_primary'), db);
      assert.equal(first.status, 200, `Expected 200 for ${path}`);
      const etag = first.headers.get('ETag');
      assert.ok(etag && etag.startsWith('"') && etag.endsWith('"'), `Expected strong ETag for ${path}`);
      assert.equal(first.headers.get('Cache-Control'), 'private, no-cache');
      assert.equal(first.headers.get('Vary'), 'Cookie, Authorization');

      const second = await handleApiRequest(
        makeAuthReq(path, 'acc_admin_primary', { ifNoneMatch: etag }),
        db
      );
      assert.equal(second.status, 304, `Expected 304 Not Modified for ${path}`);
      assert.equal(await second.text(), '');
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
    assert.equal(unauthorized.status, 401);

    const routerHeaders = { Authorization: 'Bearer test-router-secret-123456' };

    // /api/config/version uses metadata only (never queries firewall_text/ethers_text)
    const verRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', { headers: routerHeaders }),
      db
    );
    assert.equal(verRes.status, 200);
    const verJson = (await verRes.json()) as { version: number; hash: string };
    assert.equal(verJson.version, 1);

    const verEtag = verRes.headers.get('ETag');
    assert.ok(verEtag);
    const ver304 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/version', {
        headers: { ...routerHeaders, 'If-None-Match': verEtag },
      }),
      db
    );
    assert.equal(ver304.status, 304);

    // Fetch firewall & ethers multiple times — DB blob query should execute only once for v1
    const countBodyQueries = () =>
      db.queryLog.filter((q) => q.includes('SELECT firewall_text, ethers_text')).length;

    assert.equal(countBodyQueries(), 0);

    const fw1 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/firewall?download=true', {
        headers: routerHeaders,
      }),
      db
    );
    assert.equal(fw1.status, 200);
    assert.equal(fw1.headers.get('Content-Disposition'), 'attachment; filename="firewall"');
    assert.equal(countBodyQueries(), 1);

    const eth1 = await handleApiRequest(
      new Request('http://localhost:3000/api/config/ethers', { headers: routerHeaders }),
      db
    );
    assert.equal(eth1.status, 200);
    assert.equal(countBodyQueries(), 1, 'Expected cached body hit for ethers on same version');

    // Router status & heartbeat endpoints accept POSTs
    const statusRes = await handleApiRequest(
      new Request('http://localhost:3000/api/config/status', {
        method: 'POST',
        headers: { ...routerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, status: 'applied' }),
      }),
      db
    );
    assert.equal(statusRes.status, 201);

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
    assert.equal(hbRes.status, 201);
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
    assert.equal(selfDel.status, 400);

    // 2. Invite a secondary ADMIN
    const inviteRes = await handleApiRequest(
      makeAuthReq('/api/admin/accounts', 'acc_admin_primary', {
        method: 'POST',
        body: { email: 'second.admin@example.com', name: 'Second Admin', role: 'ADMIN' },
      }),
      db
    );
    assert.equal(inviteRes.status, 201);
    const { account: secondAdmin } = (await inviteRes.json()) as {
      account: { id: string; email: string };
    };

    // 3. Secondary ADMIN adds a device and publishes v2
    const addDev = await handleApiRequest(
      makeAuthReq('/api/devices', secondAdmin.id, {
        method: 'POST',
        body: { mac: 'AA:BB:CC:DD:EE:99', name: 'Office_Laptop', enabled: true, groupId: 'grp_family' },
      }),
      db
    );
    assert.equal(addDev.status, 201);

    const pubRes = await handleApiRequest(
      makeAuthReq('/api/config/publish', secondAdmin.id, { method: 'POST' }),
      db
    );
    assert.equal(pubRes.status, 200);

    // 4. Secondary ADMIN creates one more unpublished draft edit before being deleted
    const addDev2 = await handleApiRequest(
      makeAuthReq('/api/devices', secondAdmin.id, {
        method: 'POST',
        body: { mac: 'AA:BB:CC:DD:EE:88', name: 'Guest_Tablet', enabled: true, groupId: 'grp_family' },
      }),
      db
    );
    assert.equal(addDev2.status, 201);

    // 5. Primary ADMIN deletes Secondary ADMIN (even though they authored PublishedConfig v2 & DraftAction)
    const delRes = await handleApiRequest(
      makeAuthReq(`/api/admin/accounts/${secondAdmin.id}`, 'acc_admin_primary', {
        method: 'DELETE',
      }),
      db
    );
    assert.equal(delRes.status, 200);

    // 6. Verify preview preserves publisher label for v2
    const previewRes = await handleApiRequest(
      makeAuthReq('/api/config/preview', 'acc_admin_primary'),
      db
    );
    assert.equal(previewRes.status, 200);
    const preview = (await previewRes.json()) as {
      published: { version: number; publishedByName?: string } | null;
    };
    assert.equal(preview.published?.version, 2);
    assert.equal(preview.published?.publishedByName, 'Second Admin (second.admin@example.com)');

    // 7. Verify audit logs preserve Second Admin's entries with actorId = null and preserved label
    const logsRes = await handleApiRequest(
      makeAuthReq('/api/admin/logs?search=second.admin', 'acc_admin_primary'),
      db
    );
    assert.equal(logsRes.status, 200);
    const logs = (await logsRes.json()) as {
      items: Array<{ actorId: string | null; actorName?: string; action: string }>;
    };
    const deletedAuthorLog = logs.items.find((l) => l.action === 'config.publish');
    assert.ok(deletedAuthorLog, 'Published config audit log should remain after account deletion');
    assert.equal(deletedAuthorLog.actorId, null);
    assert.equal(deletedAuthorLog.actorName, 'Second Admin (second.admin@example.com)');

    // 8. Primary ADMIN can undo the orphaned DraftAction, while MEMBER cannot
    const memberUndo = await handleApiRequest(
      makeAuthReq('/api/config/undo', 'acc_member_manager', { method: 'POST' }),
      db
    );
    assert.equal(memberUndo.status, 400);

    const adminUndo = await handleApiRequest(
      makeAuthReq('/api/config/undo', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    assert.equal(adminUndo.status, 200);
  } finally {
    await db.close();
  }
});
