import { expect, test } from 'bun:test';
import { handleApiRequest } from '../../server/api-handler';
import { signSessionToken } from '../../server/auth';
import { createInMemoryTestDb } from './_memory-db';

const TEST_ROUTER_SECRET = 'test-router-secret-123456';

function makeAuthReq(
  path: string,
  accountId: string,
  options: { method?: string; body?: unknown } = {}
): Request {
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

function makeRouterReq(
  path: string,
  options: { method?: string; body?: unknown; secret?: string | null; ifNoneMatch?: string } = {}
): Request {
  const headers = new Headers();
  if (options.secret !== null) {
    headers.set('Authorization', `Bearer ${options.secret ?? TEST_ROUTER_SECRET}`);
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

async function seedManagers(db: ReturnType<typeof createInMemoryTestDb>) {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, token_version, created_at, updated_at)
     VALUES
       ('acc_mgr_manage', 'mgr@example.com', NULL, 'Manager Manage', NULL, 'MANAGER', 'ACTIVE', 1, ?, ?),
       ('acc_mgr_view', 'mgrview@example.com', NULL, 'Manager View', NULL, 'MANAGER', 'ACTIVE', 1, ?, ?)`,
    [now, now, now, now]
  );
  await db.execute(
    `INSERT INTO group_permissions (id, account_id, group_id, permission)
     VALUES
       ('gp_mgr_manage', 'acc_mgr_manage', 'grp_family', 'MANAGE'),
       ('gp_mgr_view', 'acc_mgr_view', 'grp_family', 'VIEW')`
  );
}

test('router reboot RBAC, queueing, duplicate 409, cancellation, and audit logging', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = TEST_ROUTER_SECRET;
  const db = createInMemoryTestDb();

  try {
    await seedManagers(db);

    // MEMBER with MANAGE is denied on both POST and DELETE
    const memberPost = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_member_manager', { method: 'POST' }),
      db
    );
    expect(memberPost.status).toBe(403);

    const memberDelete = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_member_manager', { method: 'DELETE' }),
      db
    );
    expect(memberDelete.status).toBe(403);

    // VIEW-only MANAGER is denied on both POST and DELETE
    const viewMgrPost = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_mgr_view', { method: 'POST' }),
      db
    );
    expect(viewMgrPost.status).toBe(403);

    const viewMgrDelete = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_mgr_view', { method: 'DELETE' }),
      db
    );
    expect(viewMgrDelete.status).toBe(403);

    // DELETE when no pending request -> 404
    const emptyCancel = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'DELETE' }),
      db
    );
    expect(emptyCancel.status).toBe(404);

    // MANAGER with MANAGE can queue a reboot request -> 201
    const mgrCreate = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_mgr_manage', { method: 'POST' }),
      db
    );
    expect(mgrCreate.status).toBe(201);
    const mgrCreateJson = (await mgrCreate.json()) as {
      rebootRequest: {
        id: string;
        requestedAt: string;
        expiresAt: string;
        requestedById: string;
        requestedByName: string;
      };
    };
    expect(mgrCreateJson.rebootRequest.id).toMatch(/^reb_/);
    expect(mgrCreateJson.rebootRequest.requestedById).toBe('acc_mgr_manage');
    expect(Date.parse(mgrCreateJson.rebootRequest.expiresAt)).toBeGreaterThan(
      Date.parse(mgrCreateJson.rebootRequest.requestedAt)
    );

    // Duplicate queue attempt (even by ADMIN) -> 409
    const dupCreate = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(dupCreate.status).toBe(409);

    // Settings endpoints expose pendingReboot
    const accessControlRes = await handleApiRequest(
      makeAuthReq('/api/settings/access-control', 'acc_mgr_manage'),
      db
    );
    expect(accessControlRes.status).toBe(200);
    const accessControlJson = (await accessControlRes.json()) as {
      pendingReboot: { id: string } | null;
    };
    expect(accessControlJson.pendingReboot?.id).toBe(mgrCreateJson.rebootRequest.id);

    const adminSettingsRes = await handleApiRequest(
      makeAuthReq('/api/admin/settings', 'acc_admin_primary'),
      db
    );
    expect(adminSettingsRes.status).toBe(200);
    const adminSettingsJson = (await adminSettingsRes.json()) as {
      pendingReboot: { id: string } | null;
    };
    expect(adminSettingsJson.pendingReboot?.id).toBe(mgrCreateJson.rebootRequest.id);

    // Cancel succeeds -> 200 with cancelledId
    const cancelRes = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'DELETE' }),
      db
    );
    expect(cancelRes.status).toBe(200);
    const cancelJson = (await cancelRes.json()) as { ok: boolean; cancelledId: string };
    expect(cancelJson.ok).toBe(true);
    expect(cancelJson.cancelledId).toBe(mgrCreateJson.rebootRequest.id);

    // Cancelling again -> 404
    const cancelAgain = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'DELETE' }),
      db
    );
    expect(cancelAgain.status).toBe(404);

    // Audit logs recorded both request and cancellation
    const logs = await db.queryAll<{ action: string; target_id: string }>(
      `SELECT action, target_id FROM audit_logs
       WHERE action IN ('router.reboot_requested', 'router.reboot_cancelled')
       ORDER BY created_at ASC`
    );
    expect(logs.map((l) => l.action)).toEqual([
      'router.reboot_requested',
      'router.reboot_cancelled',
    ]);
    expect(logs[0]?.target_id).toBe(mgrCreateJson.rebootRequest.id);
    expect(logs[1]?.target_id).toBe(mgrCreateJson.rebootRequest.id);

    // Settings endpoints reflect cleared state
    const postCancelAdmin = await handleApiRequest(
      makeAuthReq('/api/admin/settings', 'acc_admin_primary'),
      db
    );
    const postCancelAdminJson = (await postCancelAdmin.json()) as {
      pendingReboot: { id: string } | null;
    };
    expect(postCancelAdminJson.pendingReboot).toBeNull();

    const postCancelAccess = await handleApiRequest(
      makeAuthReq('/api/settings/access-control', 'acc_mgr_manage'),
      db
    );
    const postCancelAccessJson = (await postCancelAccess.json()) as {
      pendingReboot: { id: string } | null;
    };
    expect(postCancelAccessJson.pendingReboot).toBeNull();
  } finally {
    if (prevSecret === undefined) delete process.env.ROUTER_SECRET;
    else process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('config/version piggybacks rebootRequest, lazy-cleans expired rows, and updates ETag', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = TEST_ROUTER_SECRET;
  const db = createInMemoryTestDb();

  try {
    // Initially rebootRequest is null
    const initialRes = await handleApiRequest(makeRouterReq('/api/config/version'), db);
    expect(initialRes.status).toBe(200);
    const initialEtag = initialRes.headers.get('ETag');
    expect(initialEtag).toBeTruthy();
    const initialJson = (await initialRes.json()) as {
      version: number;
      hash: string;
      rebootRequest: { id: string; requestedAt: string; expiresAt: string } | null;
    };
    expect(initialJson.rebootRequest).toBeNull();

    // Queue reboot request as ADMIN
    const createRes = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(createRes.status).toBe(201);
    const { rebootRequest } = (await createRes.json()) as {
      rebootRequest: { id: string; requestedAt: string; expiresAt: string };
    };

    // GET /api/config/version returns active rebootRequest and a new ETag
    const activeRes = await handleApiRequest(
      makeRouterReq('/api/config/version', { ifNoneMatch: initialEtag ?? undefined }),
      db
    );
    expect(activeRes.status).toBe(200);
    const activeEtag = activeRes.headers.get('ETag');
    expect(activeEtag).not.toBe(initialEtag);
    const activeJson = (await activeRes.json()) as {
      rebootRequest: { id: string; requestedAt: string; expiresAt: string } | null;
    };
    expect(activeJson.rebootRequest).toEqual({
      id: rebootRequest.id,
      requestedAt: rebootRequest.requestedAt,
      expiresAt: rebootRequest.expiresAt,
    });

    // Expire the request in DB -> GET /api/config/version lazily cleans up and returns null
    await db.execute('UPDATE router_settings SET pending_reboot_expires_at = ? WHERE id = 1', [
      new Date(Date.now() - 5000).toISOString(),
    ]);

    const expiredRes = await handleApiRequest(makeRouterReq('/api/config/version'), db);
    expect(expiredRes.status).toBe(200);
    const expiredJson = (await expiredRes.json()) as { rebootRequest: unknown };
    expect(expiredJson.rebootRequest).toBeNull();

    // DB row should have been cleared lazily
    const row = await db.queryOne<{ pending_reboot_id: string | null }>(
      'SELECT pending_reboot_id FROM router_settings WHERE id = 1'
    );
    expect(row?.pending_reboot_id).toBeNull();

    // Acking the expired request returns 404
    const ackExpiredRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: rebootRequest.id },
      }),
      db
    );
    expect(ackExpiredRes.status).toBe(404);
  } finally {
    if (prevSecret === undefined) delete process.env.ROUTER_SECRET;
    else process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('config/reboot-ack enforces router auth, 409 mismatch, 200 clear + audit, and 404 replay/cancelled', async () => {
  const prevSecret = process.env.ROUTER_SECRET;
  process.env.ROUTER_SECRET = TEST_ROUTER_SECRET;
  const db = createInMemoryTestDb();

  try {
    // Rejects unauthenticated request
    const unauthRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        secret: null,
        body: { id: 'reb_test' },
      }),
      db
    );
    expect(unauthRes.status).toBe(401);

    // Rejects empty id
    const emptyIdRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: '   ' },
      }),
      db
    );
    expect(emptyIdRes.status).toBe(400);

    // Queue a reboot request
    const createRes = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(createRes.status).toBe(201);
    const { rebootRequest } = (await createRes.json()) as {
      rebootRequest: { id: string };
    };

    // Mismatched id -> 409
    const mismatchRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: 'reb_wrong_id' },
      }),
      db
    );
    expect(mismatchRes.status).toBe(409);

    // Matching id -> 200 clears row and writes audit log
    const ackRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: rebootRequest.id },
      }),
      db
    );
    expect(ackRes.status).toBe(200);
    expect(await ackRes.json()).toEqual({ ok: true });

    const verAfterAck = await handleApiRequest(makeRouterReq('/api/config/version'), db);
    const verAfterAckJson = (await verAfterAck.json()) as { rebootRequest: unknown };
    expect(verAfterAckJson.rebootRequest).toBeNull();

    const ackLogs = await db.queryAll<{ action: string; target_id: string }>(
      `SELECT action, target_id FROM audit_logs WHERE action = 'router.reboot_acknowledged'`
    );
    expect(ackLogs.length).toBe(1);
    expect(ackLogs[0]?.target_id).toBe(rebootRequest.id);

    // Already acknowledged -> 404
    const replayRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: rebootRequest.id },
      }),
      db
    );
    expect(replayRes.status).toBe(404);

    // Queue and cancel -> acking cancelled id returns 404
    const secondCreate = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    const { rebootRequest: secondReq } = (await secondCreate.json()) as {
      rebootRequest: { id: string };
    };
    const cancelRes = await handleApiRequest(
      makeAuthReq('/api/router/reboot', 'acc_admin_primary', { method: 'DELETE' }),
      db
    );
    expect(cancelRes.status).toBe(200);

    const ackCancelledRes = await handleApiRequest(
      makeRouterReq('/api/config/reboot-ack', {
        method: 'POST',
        body: { id: secondReq.id },
      }),
      db
    );
    expect(ackCancelledRes.status).toBe(404);
  } finally {
    if (prevSecret === undefined) delete process.env.ROUTER_SECRET;
    else process.env.ROUTER_SECRET = prevSecret;
    await db.close();
  }
});

test('POST /api/admin/router/simulate-sync is removed and returns 404', async () => {
  const db = createInMemoryTestDb();
  try {
    const res = await handleApiRequest(
      makeAuthReq('/api/admin/router/simulate-sync', 'acc_admin_primary', { method: 'POST' }),
      db
    );
    expect(res.status).toBe(404);
  } finally {
    await db.close();
  }
});
