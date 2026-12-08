import type {
  Account,
  AccountRole,
  AccountStatus,
  GroupPermission,
  PermissionLevel,
} from '../lib/types.js';
import {
  cachedRead,
  invalidateAccountCache,
  invalidateAuditLogCache,
  invalidatePublishedCache,
  SERVER_CACHE_TTL,
} from './cache.js';
import {
  buildInPlaceholders,
  buildMultiRowValues,
  type DbClient,
  type DbQueryClient,
  formatActorLabel,
  newId,
  type SqlParam,
  toIsoString,
} from './db.js';
import { writeAuditLog } from './telemetry-store.js';

function buildAccountObject(
  row: Record<string, unknown>,
  groupPermissions: GroupPermission[]
): Account {
  return {
    id: String(row.id),
    email: String(row.email),
    firebaseUid: row.firebase_uid ? String(row.firebase_uid) : null,
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    tokenVersion:
      row.token_version !== undefined && row.token_version !== null
        ? Number(row.token_version)
        : 1,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    groupPermissions,
  };
}

function mapPermissionRow(p: Record<string, unknown>): GroupPermission {
  return {
    id: String(p.id),
    accountId: String(p.account_id),
    groupId: String(p.group_id),
    groupName: p.group_name ? String(p.group_name) : undefined,
    permission: String(p.permission) as PermissionLevel,
  };
}

async function mapAccountRow(
  db: DbQueryClient,
  row: Record<string, unknown>
): Promise<Account> {
  const permRows = await db.queryAll<Record<string, unknown>>(
    `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
     FROM group_permissions gp
     LEFT JOIN groups g ON g.id = gp.group_id
     WHERE gp.account_id = ?
     ORDER BY g.name ASC`,
    [String(row.id)]
  );

  return buildAccountObject(row, permRows.map(mapPermissionRow));
}

export async function getAccountWithPermissions(
  db: DbQueryClient,
  id: string
): Promise<Account | null> {
  const [row, permRows] = await Promise.all([
    db.queryOne<Record<string, unknown>>('SELECT * FROM accounts WHERE id = ?', [id]),
    db.queryAll<Record<string, unknown>>(
      `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
       FROM group_permissions gp
       LEFT JOIN groups g ON g.id = gp.group_id
       WHERE gp.account_id = ?
       ORDER BY g.name ASC`,
      [id]
    ),
  ]);
  if (!row) return null;
  return buildAccountObject(row, permRows.map(mapPermissionRow));
}

export async function getAccountByEmail(
  db: DbQueryClient,
  email: string
): Promise<Account | null> {
  const normalized = email.trim().toLowerCase();
  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM accounts WHERE LOWER(email) = ?',
    [normalized]
  );
  if (!row) return null;
  return mapAccountRow(db, row);
}

export async function incrementAccountTokenVersion(
  db: DbQueryClient,
  accountId: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    'UPDATE accounts SET token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE id = ?',
    [now, accountId]
  );
  invalidateAccountCache(db);
}

export async function checkRateLimit(
  db: DbQueryClient,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000).toISOString();
  try {
    const row = await db.queryOne<{ count: number; reset_at: string | Date }>(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE
           WHEN rate_limits.reset_at <= NOW() THEN 1
           ELSE rate_limits.count + 1
         END,
         reset_at = CASE
           WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at
           ELSE rate_limits.reset_at
         END
       RETURNING count, reset_at`,
      [key, resetAt]
    );
    if (!row) return { allowed: true, retryAfterSeconds: 0 };
    const count = Number(row.count);
    const rowResetMs = new Date(row.reset_at).getTime();
    const retryAfterSeconds = Math.max(1, Math.ceil((rowResetMs - now.getTime()) / 1000));
    return { allowed: count <= limit, retryAfterSeconds };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export async function listAllAccounts(db: DbQueryClient): Promise<Account[]> {
  return cachedRead(db, 'accounts', 'accounts:all', SERVER_CACHE_TTL.entityMs, async () => {
    const [rows, permRows] = await Promise.all([
      db.queryAll<Record<string, unknown>>(
        "SELECT * FROM accounts ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, created_at ASC"
      ),
      db.queryAll<Record<string, unknown>>(
        `SELECT gp.id, gp.account_id, gp.group_id, gp.permission, g.name as group_name
         FROM group_permissions gp
         LEFT JOIN groups g ON g.id = gp.group_id
         ORDER BY g.name ASC`
      ),
    ]);

    const permsByAccount = new Map<string, GroupPermission[]>();
    for (const p of permRows) {
      const mapped = mapPermissionRow(p);
      const list = permsByAccount.get(mapped.accountId);
      if (list) {
        list.push(mapped);
      } else {
        permsByAccount.set(mapped.accountId, [mapped]);
      }
    }

    return rows.map((r) => buildAccountObject(r, permsByAccount.get(String(r.id)) ?? []));
  });
}

export async function syncMemberGroupPermissions(
  db: DbQueryClient,
  accountId: string,
  permissions: Array<{ groupId: string; permission: PermissionLevel }>
): Promise<number> {
  if (permissions.length === 0) return 0;

  const deduped = new Map<string, PermissionLevel>();
  for (const p of permissions) {
    if ((p.permission === 'VIEW' || p.permission === 'MANAGE') && p.groupId) {
      deduped.set(p.groupId, p.permission);
    }
  }
  if (deduped.size === 0) return 0;

  const candidateIds = [...deduped.keys()];
  const existingGroups = await db.queryAll<{ id: string }>(
    `SELECT id FROM groups WHERE id IN (${buildInPlaceholders(candidateIds.length)})`,
    candidateIds
  );
  const validGroupIds = new Set(existingGroups.map((g) => String(g.id)));
  const entries = [...deduped.entries()].filter(([groupId]) => validGroupIds.has(groupId));
  if (entries.length === 0) return 0;

  const params: SqlParam[] = [];
  for (const [groupId, permission] of entries) {
    params.push(newId('gp'), accountId, groupId, permission);
  }
  await db.execute(
    `INSERT INTO group_permissions (id, account_id, group_id, permission)
     VALUES ${buildMultiRowValues(entries.length, 4)}
     ON CONFLICT(account_id, group_id) DO NOTHING`,
    params
  );
  invalidateAccountCache(db);
  return entries.length;
}

export async function ensureAnotherActiveAdminExists(db: DbQueryClient): Promise<boolean> {
  const countRow = await db.queryOne<{ cnt: number | string }>(
    "SELECT COUNT(*) as cnt FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'"
  );
  return Number(countRow?.cnt ?? 0) > 1;
}

export async function linkOrUpdateFirebaseIdentity(
  db: DbQueryClient,
  account: Account,
  identity: { uid: string; name?: string | null; picture?: string | null }
): Promise<Account> {
  const now = new Date().toISOString();
  const nextName =
    identity.name && (!account.firebaseUid || account.name === account.email.split('@')[0])
      ? identity.name
      : account.name;
  const nextAvatar = identity.picture ?? account.avatarUrl;

  await db.execute(
    `UPDATE accounts
     SET firebase_uid = ?, name = ?, avatar_url = ?, updated_at = ?
     WHERE id = ?`,
    [identity.uid, nextName, nextAvatar, now, account.id]
  );
  invalidateAccountCache(db);
  return (await getAccountWithPermissions(db, account.id))!;
}

export async function createAccountWithPermissions(
  db: DbClient,
  actor: Account,
  input: {
    email: string;
    name: string;
    role: AccountRole;
    permissions: Array<{ groupId: string; permission: PermissionLevel }>;
  }
): Promise<Account> {
  const id = newId('acc');
  const now = new Date().toISOString();
  const displayName = input.name || input.email.split('@')[0];

  await db.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, NULL, ?, 'ACTIVE', ?, ?)`,
      [id, input.email, displayName, input.role, now, now]
    );

    if (input.role !== 'ADMIN') {
      await syncMemberGroupPermissions(tx, id, input.permissions);
    }

    await writeAuditLog(tx, actor, 'account.invite', 'Account', id, {
      email: input.email,
      role: input.role,
      permissionCount: input.role !== 'ADMIN' ? input.permissions.length : 0,
    });
    invalidateAccountCache(tx);
  });

  return (await getAccountWithPermissions(db, id))!;
}

export async function updateAccountWithPermissions(
  db: DbClient,
  actor: Account,
  existing: Account,
  patch: {
    name: string;
    role: AccountRole;
    status: AccountStatus;
    permissions?: Array<{ groupId: string; permission: PermissionLevel }>;
  }
): Promise<Account> {
  const shouldBumpTokenVersion =
    patch.status === 'DISABLED' || patch.role !== existing.role;

  await db.transaction(async (tx) => {
    await tx.execute(
      `UPDATE accounts
       SET name = ?, role = ?, status = ?, token_version = CASE WHEN ? THEN COALESCE(token_version, 1) + 1 ELSE COALESCE(token_version, 1) END, updated_at = ?
       WHERE id = ?`,
      [
        patch.name,
        patch.role,
        patch.status,
        tx.bool(shouldBumpTokenVersion),
        new Date().toISOString(),
        existing.id,
      ]
    );

    if (patch.permissions !== undefined) {
      await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [existing.id]);
      if (patch.role !== 'ADMIN') {
        await syncMemberGroupPermissions(tx, existing.id, patch.permissions);
      }
    } else if (patch.role === 'ADMIN' && existing.role !== 'ADMIN') {
      await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [existing.id]);
    }

    await writeAuditLog(tx, actor, 'account.update', 'Account', existing.id, {
      email: existing.email,
      role: patch.role,
      status: patch.status,
    });
    invalidateAccountCache(tx);
  });

  return (await getAccountWithPermissions(db, existing.id))!;
}

export async function deleteAccountPreservingHistory(
  db: DbClient,
  actor: Account,
  target: Account
): Promise<void> {
  const snapshotLabel = formatActorLabel(target);
  await db.transaction(async (tx) => {
    await tx.execute(
      `UPDATE audit_logs
       SET actor_label = COALESCE(actor_label, ?), actor_id = NULL
       WHERE actor_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute(
      `UPDATE draft_actions
       SET actor_label = COALESCE(actor_label, ?), actor_id = NULL
       WHERE actor_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute(
      `UPDATE published_configs
       SET published_by_label = COALESCE(published_by_label, ?), published_by_id = NULL
       WHERE published_by_id = ?`,
      [snapshotLabel, target.id]
    );
    await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [target.id]);
    await tx.execute('DELETE FROM accounts WHERE id = ?', [target.id]);
    await writeAuditLog(tx, actor, 'account.delete', 'Account', target.id, {
      email: target.email,
      name: target.name,
      role: target.role,
    });
    invalidateAccountCache(tx);
    invalidatePublishedCache(tx);
    invalidateAuditLogCache(tx);
  });
}
