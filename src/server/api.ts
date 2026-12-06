import express, { type NextFunction, type Request, type Response } from 'express';
import {
  canManageGroup,
  canPublish,
  formatDuplicateResult,
  getAccessibleGroupIds,
  isAdmin,
} from '../lib/rbac.js';
import type { Account, AccountRole, AccountStatus, PermissionLevel } from '../lib/types.js';
import {
  normalizeMac,
  parseBulkImportLines,
  sanitizeEthersName,
  validateGroupSchedule,
} from '../lib/validators.js';
import {
  clearSessionCookie,
  resolveAuthenticatedAccount,
  setSessionCookie,
  signSessionToken,
  verifyCsrfForCookieAuth,
  verifyRouterSecret,
} from './auth.js';
import {
  type DbClient,
  getAccountByEmail,
  getAccountWithPermissions,
  getDeviceById,
  getGroupById,
  getLatestHeartbeat,
  getLatestPublishedConfig,
  getRouterSettings,
  listAllAccounts,
  listAllDevices,
  listAllGroups,
  listAuditLogs,
  listSyncLogs,
  newId,
  writeAuditLog,
} from './db.js';
import {
  applyMutationOp,
  getConfigPreview,
  getDraftStateSummary,
  publishDraftConfig,
  recordDraftAction,
  redoDraftAction,
  undoDraftAction,
} from './draft-engine.js';
import {
  getFirebaseProjectId,
  verifyFirebaseIdTokenDetailed,
} from './firebase-verify.js';

interface AuthedRequest extends Request {
  account?: Account;
}

const asyncHandler =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export function createApiRouter(db: DbClient): express.Router {
  const router = express.Router();

  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const resolved = await resolveAuthenticatedAccount(db, req);
      if (!resolved) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      if (
        resolved.viaCookie &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
        !verifyCsrfForCookieAuth(req)
      ) {
        res.status(403).json({ error: 'CSRF check failed' });
        return;
      }
      req.account = resolved.account;
      next();
    } catch {
      res.status(401).json({ error: 'Authentication verification failed' });
    }
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.account || !isAdmin(req.account)) {
      res.status(403).json({ error: 'ADMIN role required' });
      return;
    }
    next();
  };

  const requireRouterAuth = (req: Request, res: Response, next: NextFunction) => {
    const check = verifyRouterSecret(req);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    next();
  };

  // =========================================================================
  // AUTH ROUTES
  // =========================================================================

  router.get('/auth/config', (_req, res) => {
    res.json({
      firebaseConfigured: true,
      projectId: getFirebaseProjectId(),
      databaseConfigured: true,
      databaseError: null,
    });
  });

  router.get(
    '/auth/session-status',
    asyncHandler(async (req, res) => {
      try {
        const resolved = await resolveAuthenticatedAccount(db, req);
        if (resolved) {
          res.json({
            authenticated: true,
            account: resolved.account,
            draftState: await getDraftStateSummary(db, resolved.account),
            firebaseConfigured: true,
            projectId: getFirebaseProjectId(),
            databaseConfigured: true,
            databaseError: null,
          });
          return;
        }
      } catch {
        // Fall through to unauthenticated response
      }

      res.json({
        authenticated: false,
        account: null,
        draftState: null,
        firebaseConfigured: true,
        projectId: getFirebaseProjectId(),
        databaseConfigured: true,
        databaseError: null,
      });
    })
  );

  router.post(
    '/auth/session',
    asyncHandler(async (req, res) => {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(401).json({ error: 'A valid Firebase ID token is required' });
        return;
      }

      let verification;
      try {
        verification = await verifyFirebaseIdTokenDetailed(idToken);
      } catch {
        res
          .status(503)
          .json({ error: 'Unable to verify Google sign-in token right now. Try again.' });
        return;
      }

      if (!verification.ok) {
        console.warn('Firebase token rejected:', verification.code, verification.reason);
        res.status(401).json({ error: verification.reason });
        return;
      }

      const verified = verification.token;
      const account = await getAccountByEmail(db, verified.email);
      if (!account) {
        res.status(403).json({
          error: `Access denied for ${verified.email}. This Google account is not on the invite-only allowlist. Ask an ADMIN to invite you.`,
        });
        return;
      }

      if (account.status !== 'ACTIVE') {
        res.status(403).json({
          error: 'Account disabled. Contact an ADMIN to restore access.',
        });
        return;
      }

      const now = new Date().toISOString();
      const nextName =
        verified.name && (!account.firebaseUid || account.name === account.email.split('@')[0])
          ? verified.name
          : account.name;
      const nextAvatar = verified.picture ?? account.avatarUrl;

      await db.execute(
        `UPDATE accounts
         SET firebase_uid = ?, name = ?, avatar_url = ?, updated_at = ?
         WHERE id = ?`,
        [verified.uid, nextName, nextAvatar, now, account.id]
      );

      const token = signSessionToken(account.id);
      setSessionCookie(res, token);

      const updatedAccount = (await getAccountWithPermissions(db, account.id))!;
      res.json({
        token,
        account: updatedAccount,
        draftState: await getDraftStateSummary(db, updatedAccount),
      });
    })
  );

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      res.json({
        account,
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  // =========================================================================
  // DASHBOARD SUMMARY
  // =========================================================================

  router.get(
    '/dashboard',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const access = getAccessibleGroupIds(account);

      const [allGroups, allDevices, draftState, heartbeat, syncLogs, auditResult] =
        await Promise.all([
          listAllGroups(db),
          listAllDevices(db),
          getDraftStateSummary(db, account),
          getLatestHeartbeat(db),
          isAdmin(account) ? listSyncLogs(db, 5) : Promise.resolve([]),
          listAuditLogs(db, { limit: 8 }),
        ]);

      const visibleGroups =
        access === 'ALL' ? allGroups : allGroups.filter((g) => access.includes(g.id));
      const visibleDevices =
        access === 'ALL'
          ? allDevices
          : allDevices.filter((d) => d.groupId !== null && access.includes(d.groupId));

      const allowedDevices = visibleDevices.filter((d) => d.enabled).length;
      const blockedDevices = visibleDevices.length - allowedDevices;
      const activeGroups = visibleGroups.filter((g) => g.enabled).length;
      const ungroupedCount =
        access === 'ALL' ? allDevices.filter((d) => d.groupId === null).length : 0;

      const recentAudit = auditResult.items.filter((entry) => {
        if (isAdmin(account)) return true;
        return entry.actorId === account.id;
      });

      res.json({
        stats: {
          totalDevices: visibleDevices.length,
          allowedDevices,
          blockedDevices,
          totalGroups: visibleGroups.length,
          activeGroups,
          ungroupedCount,
        },
        groups: visibleGroups,
        draftState,
        heartbeat,
        syncLogs,
        recentActivity: recentAudit,
      });
    })
  );

  // =========================================================================
  // GROUPS ROUTES
  // =========================================================================

  router.get(
    '/groups',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const access = getAccessibleGroupIds(account);
      const [allGroups, draftState] = await Promise.all([
        listAllGroups(db),
        getDraftStateSummary(db, account),
      ]);
      const groups = access === 'ALL' ? allGroups : allGroups.filter((g) => access.includes(g.id));
      res.json({
        groups,
        draftState,
      });
    })
  );

  router.post(
    '/groups',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const enabled = req.body?.enabled !== false;

      if (!name || name.length > 60) {
        res.status(400).json({ error: 'Group name is required (max 60 characters)' });
        return;
      }

      const scheduleCheck = validateGroupSchedule({
        startDate: req.body?.startDate,
        stopDate: req.body?.stopDate,
        startTime: req.body?.startTime,
        stopTime: req.body?.stopTime,
        weekdays: req.body?.weekdays,
      });
      if (!scheduleCheck.valid) {
        res.status(400).json({ error: scheduleCheck.error });
        return;
      }

      const duplicate = await db.queryOne<{ id: string }>(
        'SELECT id FROM groups WHERE LOWER(name) = ?',
        [name.toLowerCase()]
      );
      if (duplicate) {
        res.status(409).json({ error: `Group "${name}" already exists` });
        return;
      }

      const now = new Date().toISOString();
      const id = newId('grp');
      const newGroup = {
        id,
        name,
        description,
        enabled,
        ...scheduleCheck.value,
        createdAt: now,
        updatedAt: now,
      };

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'group.upsert', group: newGroup });
        await recordDraftAction(
          tx,
          account,
          'group.create',
          `Created group ${name}`,
          { kind: 'group.delete', id },
          { kind: 'group.upsert', group: newGroup }
        );
        await writeAuditLog(tx, account.id, 'group.create', 'Group', id, { name });
      });

      res.status(201).json({
        group: await getGroupById(db, id),
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  router.patch(
    '/groups/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const groupId = String(req.params.id);
      const existing = await getGroupById(db, groupId);
      if (!existing) {
        res.status(404).json({ error: 'Group not found' });
        return;
      }

      if (!canManageGroup(account, groupId)) {
        res.status(403).json({ error: 'MANAGE permission required for this group' });
        return;
      }

      const nextName =
        typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name;
      if (!nextName || nextName.length > 60) {
        res.status(400).json({ error: 'Group name is required (max 60 characters)' });
        return;
      }

      if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await db.queryOne<{ id: string }>(
          'SELECT id FROM groups WHERE LOWER(name) = ? AND id != ?',
          [nextName.toLowerCase(), groupId]
        );
        if (dup) {
          res.status(409).json({ error: `Group "${nextName}" already exists` });
          return;
        }
      }

      const scheduleCheck = validateGroupSchedule({
        startDate: req.body?.startDate !== undefined ? req.body.startDate : existing.startDate,
        stopDate: req.body?.stopDate !== undefined ? req.body.stopDate : existing.stopDate,
        startTime: req.body?.startTime !== undefined ? req.body.startTime : existing.startTime,
        stopTime: req.body?.stopTime !== undefined ? req.body.stopTime : existing.stopTime,
        weekdays: req.body?.weekdays !== undefined ? req.body.weekdays : existing.weekdays,
      });
      if (!scheduleCheck.valid) {
        res.status(400).json({ error: scheduleCheck.error });
        return;
      }

      const nextGroup = {
        id: existing.id,
        name: nextName,
        description:
          typeof req.body?.description === 'string'
            ? req.body.description.trim()
            : existing.description,
        enabled:
          typeof req.body?.enabled === 'boolean' ? req.body.enabled : existing.enabled,
        ...scheduleCheck.value,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };

      const prevSnapshot = {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        enabled: existing.enabled,
        startDate: existing.startDate,
        stopDate: existing.stopDate,
        startTime: existing.startTime,
        stopTime: existing.stopTime,
        weekdays: existing.weekdays,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };

      const summary =
        nextGroup.enabled !== existing.enabled
          ? `${nextGroup.enabled ? 'Enabled' : 'Disabled'} group ${nextGroup.name}`
          : `Updated group ${nextGroup.name}`;

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'group.upsert', group: nextGroup });
        await recordDraftAction(
          tx,
          account,
          'group.update',
          summary,
          { kind: 'group.upsert', group: prevSnapshot },
          { kind: 'group.upsert', group: nextGroup }
        );
        await writeAuditLog(tx, account.id, 'group.update', 'Group', existing.id, {
          name: nextGroup.name,
          enabled: nextGroup.enabled,
        });
      });

      res.json({
        group: await getGroupById(db, groupId),
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  router.delete(
    '/groups/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const groupId = String(req.params.id);
      const existing = await getGroupById(db, groupId);
      if (!existing) {
        res.status(404).json({ error: 'Group not found' });
        return;
      }

      const memberDevices = await db.queryAll<{ id: string }>(
        'SELECT id FROM devices WHERE group_id = ?',
        [groupId]
      );
      const restoreDeviceIds = memberDevices.map((d) => d.id);

      const prevSnapshot = {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        enabled: existing.enabled,
        startDate: existing.startDate,
        stopDate: existing.stopDate,
        startTime: existing.startTime,
        stopTime: existing.stopTime,
        weekdays: existing.weekdays,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'group.delete', id: groupId });
        await recordDraftAction(
          tx,
          account,
          'group.delete',
          `Deleted group ${existing.name}`,
          { kind: 'group.upsert', group: prevSnapshot, restoreDeviceIds },
          { kind: 'group.delete', id: groupId }
        );
        await writeAuditLog(tx, account.id, 'group.delete', 'Group', groupId, {
          name: existing.name,
          unassignedDevices: restoreDeviceIds.length,
        });
      });

      res.json({
        ok: true,
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  // =========================================================================
  // DEVICES ROUTES
  // =========================================================================

  router.get(
    '/devices',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const access = getAccessibleGroupIds(account);
      const [allDevices, draftState] = await Promise.all([
        listAllDevices(db),
        getDraftStateSummary(db, account),
      ]);
      let devices =
        access === 'ALL'
          ? allDevices
          : allDevices.filter((d) => d.groupId !== null && access.includes(d.groupId));

      const groupFilter = typeof req.query.groupId === 'string' ? req.query.groupId : null;
      if (groupFilter === 'UNGROUPED') {
        devices = devices.filter((d) => d.groupId === null);
      } else if (groupFilter && groupFilter !== 'ALL') {
        devices = devices.filter((d) => d.groupId === groupFilter);
      }

      const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;
      if (statusFilter === 'allowed') {
        devices = devices.filter((d) => d.enabled);
      } else if (statusFilter === 'blocked') {
        devices = devices.filter((d) => !d.enabled);
      }

      const search =
        typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      if (search) {
        devices = devices.filter(
          (d) =>
            d.name.toLowerCase().includes(search) ||
            d.mac.toLowerCase().includes(search) ||
            (d.groupName ?? 'ungrouped').toLowerCase().includes(search)
        );
      }

      res.json({
        devices,
        draftState,
      });
    })
  );

  router.post(
    '/devices/check-duplicate',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const excludeId =
        typeof req.body?.excludeId === 'string' && req.body.excludeId.trim()
          ? req.body.excludeId.trim()
          : null;
      const rawMac = typeof req.body?.mac === 'string' ? req.body.mac : '';
      const rawName = typeof req.body?.name === 'string' ? req.body.name : '';

      const normalizedMac = normalizeMac(rawMac);
      const sanitizedName = sanitizeEthersName(rawName);

      let macMatch: { id: string; name: string; groupId: string | null; groupName: string | null } | null =
        null;
      if (normalizedMac) {
        const row = await db.queryOne<Record<string, unknown>>(
          excludeId
            ? `SELECT d.id, d.name, d.group_id, g.name as group_name
               FROM devices d
               LEFT JOIN groups g ON g.id = d.group_id
               WHERE d.mac = ? AND d.id != ?`
            : `SELECT d.id, d.name, d.group_id, g.name as group_name
               FROM devices d
               LEFT JOIN groups g ON g.id = d.group_id
               WHERE d.mac = ?`,
          excludeId ? [normalizedMac, excludeId] : [normalizedMac]
        );
        if (row) {
          macMatch = {
            id: String(row.id),
            name: String(row.name),
            groupId: row.group_id ? String(row.group_id) : null,
            groupName: row.group_name ? String(row.group_name) : null,
          };
        }
      }

      let nameMatch: { id: string; name: string; groupId: string | null; groupName: string | null } | null =
        null;
      if (sanitizedName) {
        const row = await db.queryOne<Record<string, unknown>>(
          excludeId
            ? `SELECT d.id, d.name, d.group_id, g.name as group_name
               FROM devices d
               LEFT JOIN groups g ON g.id = d.group_id
               WHERE LOWER(d.name) = LOWER(?) AND d.id != ?`
            : `SELECT d.id, d.name, d.group_id, g.name as group_name
               FROM devices d
               LEFT JOIN groups g ON g.id = d.group_id
               WHERE LOWER(d.name) = LOWER(?)`,
          excludeId ? [sanitizedName, excludeId] : [sanitizedName]
        );
        if (row) {
          nameMatch = {
            id: String(row.id),
            name: String(row.name),
            groupId: row.group_id ? String(row.group_id) : null,
            groupName: row.group_name ? String(row.group_name) : null,
          };
        }
      }

      res.json({
        mac: formatDuplicateResult(account, macMatch, 'MAC available'),
        name: formatDuplicateResult(account, nameMatch, 'Name available'),
      });
    })
  );

  router.post(
    '/devices',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const mac = normalizeMac(typeof req.body?.mac === 'string' ? req.body.mac : '');
      const name = sanitizeEthersName(typeof req.body?.name === 'string' ? req.body.name : '');
      const enabled = req.body?.enabled !== false;
      const groupId =
        typeof req.body?.groupId === 'string' && req.body.groupId.trim() !== ''
          ? req.body.groupId.trim()
          : null;

      if (!mac) {
        res.status(400).json({ error: 'Valid MAC address is required (AA:BB:CC:DD:EE:FF)' });
        return;
      }
      if (!name) {
        res.status(400).json({ error: 'Valid ethers device name is required' });
        return;
      }
      if (groupId && !(await getGroupById(db, groupId))) {
        res.status(400).json({ error: 'Selected group does not exist' });
        return;
      }
      if (!canManageGroup(account, groupId)) {
        res.status(403).json({
          error: groupId
            ? 'MANAGE permission required for the target group'
            : 'Only ADMIN accounts can create Ungrouped devices',
        });
        return;
      }

      const dupMac = await db.queryOne<Record<string, unknown>>(
        `SELECT d.id, d.name, d.group_id, g.name as group_name
         FROM devices d LEFT JOIN groups g ON g.id = d.group_id
         WHERE d.mac = ?`,
        [mac]
      );
      if (dupMac) {
        const formatted = formatDuplicateResult(
          account,
          {
            id: String(dupMac.id),
            name: String(dupMac.name),
            groupId: dupMac.group_id ? String(dupMac.group_id) : null,
            groupName: dupMac.group_name ? String(dupMac.group_name) : null,
          },
          ''
        );
        res.status(409).json({ error: `MAC ${formatted.message}` });
        return;
      }

      const dupName = await db.queryOne<Record<string, unknown>>(
        `SELECT d.id, d.name, d.group_id, g.name as group_name
         FROM devices d LEFT JOIN groups g ON g.id = d.group_id
         WHERE LOWER(d.name) = LOWER(?)`,
        [name]
      );
      if (dupName) {
        const formatted = formatDuplicateResult(
          account,
          {
            id: String(dupName.id),
            name: String(dupName.name),
            groupId: dupName.group_id ? String(dupName.group_id) : null,
            groupName: dupName.group_name ? String(dupName.group_name) : null,
          },
          ''
        );
        res.status(409).json({ error: `Name ${formatted.message}` });
        return;
      }

      const now = new Date().toISOString();
      const id = newId('dev');
      const newDevice = {
        id,
        mac,
        name,
        enabled,
        groupId,
        createdAt: now,
        updatedAt: now,
      };

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'device.upsert', device: newDevice });
        await recordDraftAction(
          tx,
          account,
          'device.create',
          `Added device ${name} (${mac})`,
          { kind: 'device.delete', id },
          { kind: 'device.upsert', device: newDevice }
        );
        await writeAuditLog(tx, account.id, 'device.create', 'Device', id, {
          name,
          mac,
          groupId,
          enabled,
        });
      });

      res.status(201).json({
        device: await getDeviceById(db, id),
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  router.patch(
    '/devices/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const deviceId = String(req.params.id);
      const existing = await getDeviceById(db, deviceId);
      if (!existing) {
        res.status(404).json({ error: 'Device not found' });
        return;
      }
      if (!canManageGroup(account, existing.groupId)) {
        res.status(403).json({ error: 'MANAGE permission required for this device' });
        return;
      }

      const nextMac =
        req.body?.mac !== undefined ? normalizeMac(String(req.body.mac)) : existing.mac;
      if (!nextMac) {
        res.status(400).json({ error: 'Invalid MAC address' });
        return;
      }

      const nextName =
        req.body?.name !== undefined
          ? sanitizeEthersName(String(req.body.name))
          : existing.name;
      if (!nextName) {
        res.status(400).json({ error: 'Invalid ethers device name' });
        return;
      }

      const nextGroupId =
        req.body?.groupId !== undefined
          ? req.body.groupId === null || req.body.groupId === ''
            ? null
            : String(req.body.groupId)
          : existing.groupId;

      if (nextGroupId && !(await getGroupById(db, nextGroupId))) {
        res.status(400).json({ error: 'Target group does not exist' });
        return;
      }
      if (!canManageGroup(account, nextGroupId)) {
        res.status(403).json({ error: 'MANAGE permission required for the target group' });
        return;
      }

      if (nextMac !== existing.mac) {
        const dupMac = await db.queryOne<{ id: string }>(
          'SELECT id FROM devices WHERE mac = ? AND id != ?',
          [nextMac, deviceId]
        );
        if (dupMac) {
          res.status(409).json({ error: 'MAC address already exists' });
          return;
        }
      }
      if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const dupName = await db.queryOne<{ id: string }>(
          'SELECT id FROM devices WHERE LOWER(name) = LOWER(?) AND id != ?',
          [nextName, deviceId]
        );
        if (dupName) {
          res.status(409).json({ error: 'Device name already exists' });
          return;
        }
      }

      const nextEnabled =
        typeof req.body?.enabled === 'boolean' ? req.body.enabled : existing.enabled;

      const nextDevice = {
        id: existing.id,
        mac: nextMac,
        name: nextName,
        enabled: nextEnabled,
        groupId: nextGroupId,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      const prevDevice = {
        id: existing.id,
        mac: existing.mac,
        name: existing.name,
        enabled: existing.enabled,
        groupId: existing.groupId,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };

      const summary =
        nextEnabled !== existing.enabled &&
        nextMac === existing.mac &&
        nextName === existing.name &&
        nextGroupId === existing.groupId
          ? `${nextEnabled ? 'Allowed' : 'Blocked'} ${nextName}`
          : `Updated device ${nextName}`;

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'device.upsert', device: nextDevice });
        await recordDraftAction(
          tx,
          account,
          nextEnabled !== existing.enabled ? 'device.toggle' : 'device.update',
          summary,
          { kind: 'device.upsert', device: prevDevice },
          { kind: 'device.upsert', device: nextDevice }
        );
        await writeAuditLog(tx, account.id, 'device.update', 'Device', existing.id, {
          name: nextName,
          mac: nextMac,
          enabled: nextEnabled,
          groupId: nextGroupId,
        });
      });

      res.json({
        device: await getDeviceById(db, deviceId),
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  router.delete(
    '/devices/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const deviceId = String(req.params.id);
      const existing = await getDeviceById(db, deviceId);
      if (!existing) {
        res.status(404).json({ error: 'Device not found' });
        return;
      }
      if (!canManageGroup(account, existing.groupId)) {
        res.status(403).json({ error: 'MANAGE permission required to remove this device' });
        return;
      }

      const prevDevice = {
        id: existing.id,
        mac: existing.mac,
        name: existing.name,
        enabled: existing.enabled,
        groupId: existing.groupId,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'device.delete', id: deviceId });
        await recordDraftAction(
          tx,
          account,
          'device.delete',
          `Removed device ${existing.name}`,
          { kind: 'device.upsert', device: prevDevice },
          { kind: 'device.delete', id: deviceId }
        );
        await writeAuditLog(tx, account.id, 'device.delete', 'Device', deviceId, {
          name: existing.name,
          mac: existing.mac,
        });
      });

      res.json({
        ok: true,
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  router.post(
    '/devices/bulk-import',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      const groupId =
        typeof req.body?.groupId === 'string' && req.body.groupId.trim() !== ''
          ? req.body.groupId.trim()
          : null;
      const enabled = req.body?.enabled !== false;
      const dryRun = Boolean(req.body?.dryRun);

      if (!text.trim()) {
        res.status(400).json({ error: 'Paste at least one "<MAC> <Name>" line to import' });
        return;
      }

      if (groupId && !(await getGroupById(db, groupId))) {
        res.status(400).json({ error: 'Target group does not exist' });
        return;
      }
      if (!canManageGroup(account, groupId)) {
        res.status(403).json({ error: 'MANAGE permission required for the target group' });
        return;
      }

      const parsedRows = parseBulkImportLines(text);
      const existingDevices = await listAllDevices(db);
      const macMap = new Map(existingDevices.map((d) => [d.mac, d]));
      const nameMap = new Map(existingDevices.map((d) => [d.name.toLowerCase(), d]));

      const report = parsedRows.map((row) => {
        if (row.error) {
          return {
            lineNumber: row.lineNumber,
            raw: row.raw,
            mac: row.mac,
            name: row.name,
            status: row.duplicateInBatch ? ('duplicate_in_batch' as const) : ('invalid' as const),
            reason: row.error,
          };
        }

        const existingMac = row.mac ? macMap.get(row.mac) : undefined;
        if (existingMac) {
          const formatted = formatDuplicateResult(
            account,
            {
              id: existingMac.id,
              name: existingMac.name,
              groupId: existingMac.groupId,
              groupName: existingMac.groupName ?? null,
            },
            ''
          );
          return {
            lineNumber: row.lineNumber,
            raw: row.raw,
            mac: row.mac,
            name: row.name,
            status: 'duplicate_in_db' as const,
            reason: `MAC ${formatted.message}`,
          };
        }

        const existingName = nameMap.get(row.name.toLowerCase());
        if (existingName) {
          const formatted = formatDuplicateResult(
            account,
            {
              id: existingName.id,
              name: existingName.name,
              groupId: existingName.groupId,
              groupName: existingName.groupName ?? null,
            },
            ''
          );
          return {
            lineNumber: row.lineNumber,
            raw: row.raw,
            mac: row.mac,
            name: row.name,
            status: 'duplicate_in_db' as const,
            reason: `Name ${formatted.message}`,
          };
        }

        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: 'valid' as const,
        };
      });

      const validRows = report.filter((r) => r.status === 'valid' && r.mac);

      if (dryRun || validRows.length === 0) {
        res.json({
          importedCount: 0,
          skippedCount: report.length - validRows.length,
          report,
          draftState: await getDraftStateSummary(db, account),
        });
        return;
      }

      const now = new Date().toISOString();
      const toInsert = validRows.map((row) => ({
        id: newId('dev'),
        mac: row.mac!,
        name: row.name,
        enabled,
        groupId,
        createdAt: now,
        updatedAt: now,
      }));

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, { kind: 'devices.bulk_upsert', devices: toInsert });
        await recordDraftAction(
          tx,
          account,
          'device.bulk_import',
          `Bulk imported ${toInsert.length} device${toInsert.length === 1 ? '' : 's'}`,
          { kind: 'devices.bulk_delete', ids: toInsert.map((d) => d.id) },
          { kind: 'devices.bulk_upsert', devices: toInsert }
        );
        await writeAuditLog(tx, account.id, 'device.bulk_import', 'Device', null, {
          importedCount: toInsert.length,
          skippedCount: report.length - toInsert.length,
          groupId,
        });
      });

      res.status(201).json({
        importedCount: toInsert.length,
        skippedCount: report.length - toInsert.length,
        report,
        draftState: await getDraftStateSummary(db, account),
      });
    })
  );

  // =========================================================================
  // DRAFT, UNDO/REDO, PREVIEW & PUBLISH ROUTES
  // =========================================================================

  router.get(
    '/config/preview',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const [preview, draftState] = await Promise.all([
        getConfigPreview(db),
        getDraftStateSummary(db, account),
      ]);
      res.json({
        ...preview,
        draftState,
      });
    })
  );

  router.post(
    '/config/undo',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const result = await undoDraftAction(db, account);
      if (!result) {
        res.status(400).json({ error: 'Nothing to undo' });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/config/redo',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      const result = await redoDraftAction(db, account);
      if (!result) {
        res.status(400).json({ error: 'Nothing to redo' });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/config/publish',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const account = req.account!;
      if (!canPublish(account)) {
        res.status(403).json({ error: 'MANAGE permission or ADMIN role required to publish' });
        return;
      }
      const result = await publishDraftConfig(db, account);
      res.json(result);
    })
  );

  // =========================================================================
  // ADMIN ROUTES
  // =========================================================================

  router.get(
    '/admin/accounts',
    requireAuth,
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const [accounts, groups] = await Promise.all([listAllAccounts(db), listAllGroups(db)]);
      res.json({
        accounts,
        groups,
      });
    })
  );

  router.post(
    '/admin/accounts',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const actor = req.account!;
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const role: AccountRole = req.body?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER';
      const permissions = Array.isArray(req.body?.permissions)
        ? (req.body.permissions as Array<{ groupId: string; permission: PermissionLevel }>)
        : [];

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'A valid Gmail / email address is required' });
        return;
      }

      const existing = await getAccountByEmail(db, email);
      if (existing) {
        res.status(409).json({ error: `Account "${email}" is already invited` });
        return;
      }

      const id = newId('acc');
      const now = new Date().toISOString();
      const displayName = name || email.split('@')[0];

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
           VALUES (?, ?, NULL, ?, NULL, ?, 'ACTIVE', ?, ?)`,
          [id, email, displayName, role, now, now]
        );

        if (role === 'MEMBER') {
          for (const p of permissions) {
            if (
              (p.permission === 'VIEW' || p.permission === 'MANAGE') &&
              (await getGroupById(tx, p.groupId))
            ) {
              await tx.execute(
                `INSERT INTO group_permissions (id, account_id, group_id, permission)
                 VALUES (?, ?, ?, ?)`,
                [newId('gp'), id, p.groupId, p.permission]
              );
            }
          }
        }

        await writeAuditLog(tx, actor.id, 'account.invite', 'Account', id, {
          email,
          role,
          permissionCount: role === 'MEMBER' ? permissions.length : 0,
        });
      });

      res.status(201).json({
        account: await getAccountWithPermissions(db, id),
      });
    })
  );

  router.patch(
    '/admin/accounts/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const actor = req.account!;
      const targetId = String(req.params.id);
      const existing = await getAccountWithPermissions(db, targetId);
      if (!existing) {
        res.status(404).json({ error: 'Account not found' });
        return;
      }

      const nextRole: AccountRole =
        req.body?.role === 'ADMIN' || req.body?.role === 'MEMBER' ? req.body.role : existing.role;
      const nextStatus: AccountStatus =
        req.body?.status === 'ACTIVE' || req.body?.status === 'DISABLED'
          ? req.body.status
          : existing.status;
      const nextName =
        typeof req.body?.name === 'string' && req.body.name.trim()
          ? req.body.name.trim()
          : existing.name;

      // Prevent disabling or demoting the last active ADMIN
      if (existing.role === 'ADMIN' && (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE')) {
        const countRow = await db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) as cnt FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'"
        );
        if (Number(countRow?.cnt ?? 0) <= 1) {
          res.status(400).json({ error: 'Cannot remove or disable the last active ADMIN account' });
          return;
        }
      }

      await db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE accounts SET name = ?, role = ?, status = ?, updated_at = ? WHERE id = ?',
          [nextName, nextRole, nextStatus, new Date().toISOString(), targetId]
        );

        if (Array.isArray(req.body?.permissions)) {
          await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [targetId]);
          if (nextRole === 'MEMBER') {
            for (const p of req.body.permissions as Array<{
              groupId: string;
              permission: PermissionLevel;
            }>) {
              if (
                (p.permission === 'VIEW' || p.permission === 'MANAGE') &&
                (await getGroupById(tx, p.groupId))
              ) {
                await tx.execute(
                  `INSERT INTO group_permissions (id, account_id, group_id, permission)
                   VALUES (?, ?, ?, ?)`,
                  [newId('gp'), targetId, p.groupId, p.permission]
                );
              }
            }
          }
        }

        await writeAuditLog(tx, actor.id, 'account.update', 'Account', targetId, {
          email: existing.email,
          role: nextRole,
          status: nextStatus,
        });
      });

      res.json({
        account: await getAccountWithPermissions(db, targetId),
      });
    })
  );

  router.delete(
    '/admin/accounts/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const actor = req.account!;
      const targetId = String(req.params.id);
      if (targetId === actor.id) {
        res.status(400).json({ error: 'You cannot delete your own active account' });
        return;
      }
      const existing = await getAccountWithPermissions(db, targetId);
      if (!existing) {
        res.status(404).json({ error: 'Account not found' });
        return;
      }
      const publishedRow = await db.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM published_configs WHERE published_by_id = ?',
        [targetId]
      );
      if (Number(publishedRow?.cnt ?? 0) > 0) {
        res.status(409).json({
          error: 'This account authored published configs. Disable it instead of deleting.',
        });
        return;
      }

      await db.execute('DELETE FROM accounts WHERE id = ?', [targetId]);
      await writeAuditLog(db, actor.id, 'account.delete', 'Account', targetId, {
        email: existing.email,
      });
      res.json({ ok: true });
    })
  );

  router.get(
    '/admin/settings',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const [settings, draftState] = await Promise.all([
        getRouterSettings(db),
        getDraftStateSummary(db, req.account!),
      ]);
      res.json({
        settings,
        draftState,
      });
    })
  );

  router.patch(
    '/admin/settings',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const actor = req.account!;
      const prev = await getRouterSettings(db);

      const nextTemplate =
        typeof req.body?.baseFirewallTemplate === 'string'
          ? req.body.baseFirewallTemplate
          : prev.baseFirewallTemplate;
      const nextAllowAll =
        typeof req.body?.allowAllMode === 'boolean' ? req.body.allowAllMode : prev.allowAllMode;

      if (!nextTemplate.trim() || !nextTemplate.includes('config ')) {
        res
          .status(400)
          .json({ error: 'Base Firewall Template must contain valid OpenWrt UCI directives' });
        return;
      }

      const summary =
        nextAllowAll !== prev.allowAllMode
          ? `${nextAllowAll ? 'Enabled' : 'Disabled'} Allow All Mode`
          : 'Updated Base Firewall Template';

      await db.transaction(async (tx) => {
        await applyMutationOp(tx, {
          kind: 'settings.update',
          baseFirewallTemplate: nextTemplate,
          allowAllMode: nextAllowAll,
        });
        await recordDraftAction(
          tx,
          actor,
          'settings.update',
          summary,
          {
            kind: 'settings.update',
            baseFirewallTemplate: prev.baseFirewallTemplate,
            allowAllMode: prev.allowAllMode,
          },
          {
            kind: 'settings.update',
            baseFirewallTemplate: nextTemplate,
            allowAllMode: nextAllowAll,
          }
        );
        await writeAuditLog(tx, actor.id, 'settings.update', 'RouterSettings', '1', {
          allowAllMode: nextAllowAll,
          templateChanged: nextTemplate !== prev.baseFirewallTemplate,
        });
      });

      res.json({
        settings: await getRouterSettings(db),
        draftState: await getDraftStateSummary(db, actor),
      });
    })
  );

  router.get(
    '/admin/logs',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const limit = Number(req.query.limit ?? 50);
      const offset = Number(req.query.offset ?? 0);
      const targetType = typeof req.query.targetType === 'string' ? req.query.targetType : 'ALL';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      res.json(await listAuditLogs(db, { limit, offset, targetType, search }));
    })
  );

  router.get(
    '/admin/router',
    requireAuth,
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const [heartbeat, syncLogs, latestPublished] = await Promise.all([
        getLatestHeartbeat(db),
        listSyncLogs(db, 30),
        getLatestPublishedConfig(db),
      ]);
      res.json({
        heartbeat,
        syncLogs,
        latestPublished,
      });
    })
  );

  // ADMIN-only sync test helper so admins can verify sync-log & heartbeat reporting in preview
  router.post(
    '/admin/router/simulate-sync',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req: AuthedRequest, res) => {
      const latest = await getLatestPublishedConfig(db);
      if (!latest) {
        res.status(400).json({ error: 'No Published Config available yet' });
        return;
      }
      const now = new Date().toISOString();
      const [prevHb, allDevices] = await Promise.all([
        getLatestHeartbeat(db),
        listAllDevices(db),
      ]);
      const allowedDevices = allDevices.filter((d) => d.enabled).length;

      await db.execute(
        `INSERT INTO router_sync_logs (id, version, status, error, created_at)
         VALUES (?, ?, 'applied', NULL, ?)`,
        [newId('sync'), latest.version, now]
      );

      await db.execute(
        `INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'online', ?, NULL, ?)`,
        [
          newId('hb'),
          (prevHb?.uptime ?? 1578000) + 300,
          prevHb?.openwrtVersion ?? 'OpenWrt 23.05.5 r24106-10cc5fcd00',
          latest.version,
          0.16,
          35.1,
          19440,
          allowedDevices,
          now,
        ]
      );

      await writeAuditLog(db, req.account!.id, 'router.sync_applied', 'RouterSyncLog', null, {
        version: latest.version,
        status: 'applied',
      });

      res.json({
        heartbeat: await getLatestHeartbeat(db),
        syncLogs: await listSyncLogs(db, 30),
        latestPublished: latest,
        draftState: await getDraftStateSummary(db, req.account!),
      });
    })
  );

  // =========================================================================
  // OPENWRT ROUTER SYNC CONTRACT (ROUTER_SECRET Bearer auth)
  // =========================================================================

  router.get(
    '/config/version',
    requireRouterAuth,
    asyncHandler(async (_req, res) => {
      const latest = await getLatestPublishedConfig(db);
      if (!latest) {
        res.status(404).json({ error: 'No published config available' });
        return;
      }
      res.json({
        version: latest.version,
        hash: latest.hash,
      });
    })
  );

  router.get(
    '/config/firewall',
    requireRouterAuth,
    asyncHandler(async (req, res) => {
      const latest = await getLatestPublishedConfig(db);
      if (!latest) {
        res.status(404).type('text/plain').send('No published config available');
        return;
      }
      if (req.query.download === 'true') {
        res.setHeader('Content-Disposition', 'attachment; filename="firewall"');
      }
      res.type('text/plain; charset=utf-8').send(latest.firewallText);
    })
  );

  router.get(
    '/config/ethers',
    requireRouterAuth,
    asyncHandler(async (req, res) => {
      const latest = await getLatestPublishedConfig(db);
      if (!latest) {
        res.status(404).type('text/plain').send('No published config available');
        return;
      }
      if (req.query.download === 'true') {
        res.setHeader('Content-Disposition', 'attachment; filename="ethers"');
      }
      res.type('text/plain; charset=utf-8').send(latest.ethersText);
    })
  );

  router.post(
    '/config/status',
    requireRouterAuth,
    asyncHandler(async (req, res) => {
      const version = Number(req.body?.version ?? 0);
      const status = String(req.body?.status ?? '');
      const error =
        typeof req.body?.error === 'string' && req.body.error.trim()
          ? req.body.error.trim()
          : null;

      if (!['applied', 'failed', 'rolled_back'].includes(status)) {
        res.status(400).json({ error: 'status must be applied, failed, or rolled_back' });
        return;
      }

      const id = newId('sync');
      await db.execute(
        `INSERT INTO router_sync_logs (id, version, status, error, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          id,
          Number.isFinite(version) ? Math.trunc(version) : 0,
          status,
          error,
          new Date().toISOString(),
        ]
      );

      res.status(201).json({ ok: true, id });
    })
  );

  router.post(
    '/config/heartbeat',
    requireRouterAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const uptime = Math.max(0, Math.trunc(Number(body.uptime ?? 0)) || 0);
      const openwrtVersion = String(
        body.openwrt_version ?? body.openwrtVersion ?? 'OpenWrt'
      ).slice(0, 120);
      const configVersion = Math.max(
        0,
        Math.trunc(Number(body.config_version ?? body.configVersion ?? 0)) || 0
      );
      const cpuUsage = Number.isFinite(Number(body.cpu_usage ?? body.cpuUsage))
        ? Number(body.cpu_usage ?? body.cpuUsage)
        : 0;
      const memoryUsage = Number.isFinite(Number(body.memory_usage ?? body.memoryUsage))
        ? Number(body.memory_usage ?? body.memoryUsage)
        : 0;
      const diskFree = Math.max(
        0,
        Math.trunc(Number(body.disk_free ?? body.diskFree ?? 0)) || 0
      );
      const wanStatus =
        body.wan_status === 'online' || body.wanStatus === 'online' ? 'online' : 'offline';
      const clientCount = Math.max(
        0,
        Math.trunc(Number(body.client_count ?? body.connected_clients ?? body.clientCount ?? 0)) ||
          0
      );
      const rawError = body.last_error ?? body.last_sync_error ?? body.lastError;
      const lastError =
        typeof rawError === 'string' && rawError.trim() ? rawError.trim().slice(0, 500) : null;

      const id = newId('hb');
      await db.execute(
        `INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          uptime,
          openwrtVersion,
          configVersion,
          cpuUsage,
          memoryUsage,
          diskFree,
          wanStatus,
          clientCount,
          lastError,
          new Date().toISOString(),
        ]
      );

      res.status(201).json({ ok: true, id });
    })
  );

  // Express error boundary for async handlers so DB/driver errors never leak stack traces
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API route error:', err instanceof Error ? err.message : 'Unknown error');
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
