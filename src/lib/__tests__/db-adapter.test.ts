import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeConfigHash, generateEthers, generateFirewall } from '../config-generator';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from '../../server/default-template';
import {
  buildPgPoolConfig,
  createDatabase,
  listAuditLogs,
  syncMemberGroupPermissions,
  translatePlaceholders,
  writeAuditLog,
} from '../../server/db';
import { createInMemoryTestDb } from './_memory-db';

test('translatePlaceholders converts ? to $1..$n outside string literals', () => {
  const sql =
    "SELECT * FROM devices WHERE name = ? AND note = 'what?''s up?' AND mac = ? LIMIT ?";
  assert.equal(
    translatePlaceholders(sql),
    "SELECT * FROM devices WHERE name = $1 AND note = 'what?''s up?' AND mac = $2 LIMIT $3"
  );
});

test('buildPgPoolConfig enables TLS for remote Supabase hosts and disables for localhost', () => {
  const remote = buildPgPoolConfig(
    'postgresql://postgres.ref:pass@aws-0-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require'
  );
  assert.deepEqual(remote.ssl, { rejectUnauthorized: false });
  assert.equal(remote.connectionString.includes('sslmode='), false);

  const local = buildPgPoolConfig('postgresql://postgres:pass@localhost:5432/openwrt');
  assert.equal(local.ssl, false);

  const serverless = buildPgPoolConfig(
    'postgresql://postgres.ref:pass@aws-0-us-west-1.pooler.supabase.com:6543/postgres',
    { serverless: true }
  );
  assert.equal(serverless.max, 5);
  assert.equal(serverless.idleTimeoutMillis, 5000);
  assert.equal(serverless.allowExitOnIdle, true);
  assert.equal(serverless.query_timeout, 15000);
});

test('createDatabase requires DATABASE_URL without falling back to SQLite', async () => {
  await assert.rejects(
    async () => createDatabase(''),
    /DATABASE_URL environment variable is not set/
  );
});

test('DbClient transaction rolls back cleanly on error and audit search works', async () => {
  const db = createInMemoryTestDb();
  try {
    await assert.rejects(async () => {
      await db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE router_settings SET allow_all_mode = ? WHERE id = 1',
          [tx.bool(true)]
        );
        throw new Error('simulated failure');
      });
    }, /simulated failure/);

    const settings = await db.queryOne<{ allow_all_mode: boolean }>(
      'SELECT allow_all_mode FROM router_settings WHERE id = 1'
    );
    assert.equal(Boolean(settings?.allow_all_mode), false);

    await writeAuditLog(db, 'acc_admin_primary', 'settings.test', 'RouterSettings', '1', {
      provider: 'supabase',
    });
    const logs = await listAuditLogs(db, { search: 'supabase' });
    assert.equal(logs.total, 1);
    assert.equal(logs.items[0].action, 'settings.test');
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
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`));
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
    assert.match(sql, new RegExp(`CREATE POLICY deny_public_api_${table} ON public\\.${table}`));
  }

  assert.match(sql, /REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;/);
  assert.doesNotMatch(sql, /@gmail\.com/);
  assert.match(sql, /published_by_id TEXT NULL REFERENCES public\.accounts\(id\) ON DELETE SET NULL/);

  const fw = generateFirewall({
    baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
    groups: [],
    devices: [],
    allowAllMode: false,
  });
  const et = generateEthers([]);
  const expectedHash = computeConfigHash(fw, et);
  assert.ok(sql.includes(expectedHash), 'Initial published_configs hash must match generator');
  assert.match(sql, /base_firewall_template \|\| E'\\n'/);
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

  assert.equal(inserted, 2);
  // _memory-db records SELECTs in queryLog: 1 batched IN query instead of N per-group SELECTs
  assert.equal(db.queryLog.length, 1);
  assert.match(db.queryLog[0], /^SELECT id FROM groups WHERE id IN \(/);
});
