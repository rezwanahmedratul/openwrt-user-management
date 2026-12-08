import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { computeConfigHash, generateEthers, generateFirewall } from '../config-generator';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from '../../server/default-template';
import { syncMemberGroupPermissions } from '../../server/account-store';
import {
  buildPgPoolConfig,
  createDatabase,
  ensureBootstrapAdminForLogin,
  shouldRunDbBootChecks,
  translatePlaceholders,
} from '../../server/db';
import { listAuditLogs, writeAuditLog } from '../../server/telemetry-store';
import { createInMemoryTestDb } from './_memory-db';

test('translatePlaceholders converts ? to $1..$n outside string literals', () => {
  const sql =
    "SELECT * FROM devices WHERE name = ? AND note = 'what?''s up?' AND mac = ? LIMIT ?";
  expect(translatePlaceholders(sql)).toBe("SELECT * FROM devices WHERE name = $1 AND note = 'what?''s up?' AND mac = $2 LIMIT $3");
});

test('buildPgPoolConfig enables TLS for remote Supabase hosts and disables for localhost', () => {
  const remote = buildPgPoolConfig(
    'postgresql://postgres.ref:pass@aws-0-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require'
  );
  expect(remote.ssl).toEqual({ rejectUnauthorized: false });
  expect(remote.connectionString.includes('sslmode=')).toBe(false);

  const strictRemote = buildPgPoolConfig(
    'postgresql://postgres.ref:pass@db.example.com:5432/postgres?sslmode=require'
  );
  expect(strictRemote.ssl).toEqual({ rejectUnauthorized: true });

  const local = buildPgPoolConfig('postgresql://postgres:pass@localhost:5432/openwrt');
  expect(local.ssl).toBe(false);

  const serverless = buildPgPoolConfig(
    'postgresql://postgres.ref:pass@aws-0-us-west-1.pooler.supabase.com:6543/postgres',
    { serverless: true }
  );
  expect(serverless.max).toBe(3);
  expect(serverless.idleTimeoutMillis).toBe(5000);
  expect(serverless.allowExitOnIdle).toBe(true);
  expect(serverless.query_timeout).toBe(15000);
});

test('createDatabase requires DATABASE_URL without falling back to SQLite', async () => {
  await expect((async () => createDatabase(''))()).rejects.toThrow(/DATABASE_URL environment variable is not set/);
});

test('DbClient transaction rolls back cleanly on error and audit search works', async () => {
  const db = createInMemoryTestDb();
  try {
    await expect((async () => {
      await db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE router_settings SET allow_all_mode = ? WHERE id = 1',
          [tx.bool(true)]
        );
        throw new Error('simulated failure');
      });
    })()).rejects.toThrow(/simulated failure/);

    const settings = await db.queryOne<{ allow_all_mode: boolean }>(
      'SELECT allow_all_mode FROM router_settings WHERE id = 1'
    );
    expect(Boolean(settings?.allow_all_mode)).toBe(false);

    await writeAuditLog(db, 'acc_admin_primary', 'settings.test', 'RouterSettings', '1', {
      provider: 'supabase',
    });
    const logs = await listAuditLogs(db, { search: 'supabase' });
    expect(logs.total).toBe(1);
    expect(logs.items[0].action).toBe('settings.test');
  } finally {
    await db.close();
  }
});

test('Supabase SQL migration enables RLS on all tables and seeds matching baseline hash', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/0001_initial_schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const expectedTables = [
    'accounts',
    'groups',
    'group_permissions',
    'devices',
    'router_settings',
    'draft_actions',
    'published_configs',
    'router_sync_logs',
    'router_heartbeats',
    'audit_logs',
  ];

  for (const table of expectedTables) {
    expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`));
    expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
    expect(sql).toMatch(new RegExp(`CREATE POLICY deny_public_api_${table} ON public\\.${table}`));
  }

  expect(sql).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;/);
  expect(sql).not.toMatch(/@gmail\.com/);
  expect(sql).toMatch(/published_by_id TEXT NULL REFERENCES public\.accounts\(id\) ON DELETE SET NULL/);

  const fw = generateFirewall({
    baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
    groups: [],
    devices: [],
    allowAllMode: false,
  });
  const et = generateEthers([]);
  const expectedHash = computeConfigHash(fw, et);
  expect(sql.includes(expectedHash)).toBeTruthy();
  expect(sql).toMatch(/base_firewall_template \|\| E'\\n'/);
});

test('syncMemberGroupPermissions batches group validation and multi-row insert', async () => {
  const db = createInMemoryTestDb();
  const inserted = await db.transaction((tx) =>
    syncMemberGroupPermissions(tx, 'acc_member_manager', [
      { groupId: 'grp_family', permission: 'VIEW' },
      { groupId: 'grp_homelab', permission: 'MANAGE' },
      { groupId: 'grp_nonexistent', permission: 'VIEW' },
    ])
  );

  expect(inserted).toBe(2);
  // 1 batched IN query + 1 batched multi-row INSERT instead of N per-group round trips
  expect(db.queryLog.length).toBe(2);
  expect(db.queryLog[0]).toMatch(/^SELECT id FROM groups WHERE id IN \(/);
});

test('shouldRunDbBootChecks skips checks in production unless RUN_DB_BOOT_CHECKS=true', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  const prevBoot = process.env.RUN_DB_BOOT_CHECKS;

  try {
    delete process.env.RUN_DB_BOOT_CHECKS;
    process.env.NODE_ENV = 'development';
    delete process.env.VERCEL;
    expect(shouldRunDbBootChecks()).toBe(true);

    process.env.NODE_ENV = 'production';
    expect(shouldRunDbBootChecks()).toBe(false);

    process.env.NODE_ENV = 'development';
    process.env.VERCEL = '1';
    expect(shouldRunDbBootChecks()).toBe(false);

    process.env.RUN_DB_BOOT_CHECKS = 'true';
    expect(shouldRunDbBootChecks()).toBe(true);

    process.env.NODE_ENV = 'development';
    delete process.env.VERCEL;
    process.env.RUN_DB_BOOT_CHECKS = 'false';
    expect(shouldRunDbBootChecks()).toBe(false);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevBoot === undefined) delete process.env.RUN_DB_BOOT_CHECKS;
    else process.env.RUN_DB_BOOT_CHECKS = prevBoot;
  }
});

test('ensureBootstrapAdminForLogin auto-provisions and promotes ADMIN_EMAIL on login', async () => {
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const db = createInMemoryTestDb();
  try {
    process.env.ADMIN_EMAIL = 'new-owner@example.com';

    // Unknown non-bootstrap email returns null
    const unknown = await ensureBootstrapAdminForLogin(db, 'stranger@example.com');
    expect(unknown).toBeNull();

    // Unknown bootstrap email is auto-created as ACTIVE ADMIN
    const created = await ensureBootstrapAdminForLogin(db, 'new-owner@example.com', {
      uid: 'uid_owner',
      name: 'New Owner',
    });
    expect(created).not.toBeNull();
    expect(created?.role).toBe('ADMIN');
    expect(created?.status).toBe('ACTIVE');
    expect(created?.name).toBe('New Owner');

    // Existing DISABLED MEMBER listed in ADMIN_EMAIL is promoted to ACTIVE ADMIN
    await db.execute(
      `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, NULL, 'MEMBER', 'DISABLED', ?, ?)`,
      ['acc_promoted', 'promoted@example.com', 'Promoted', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z']
    );
    process.env.ADMIN_EMAIL = 'new-owner@example.com, promoted@example.com';
    const promoted = await ensureBootstrapAdminForLogin(db, 'promoted@example.com');
    expect(promoted?.role).toBe('ADMIN');
    expect(promoted?.status).toBe('ACTIVE');
  } finally {
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    await db.close();
  }
});
