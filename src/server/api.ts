import type { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  canManageGroup,
  canPublish,
  formatDuplicateResult,
  getAccessibleGroupIds,
  isAdmin,
} from '../lib/rbac';
import type { Account, AccountRole, AccountStatus, PermissionLevel } from '../lib/types';
import {
  normalizeMac,
  parseBulkImportLines,
  sanitizeEthersName,
  validateGroupSchedule,
} from '../lib/validators';
import {
  clearSessionCookie,
  resolveAuthenticatedAccount,
  setSessionCookie,
  signSessionToken,
  verifyCsrfForCookieAuth,
  verifyRouterSecret,
} from './auth';
import {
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
} from './db';
import {
  applyMutationOp,
  getConfigPreview,
  getDraftStateSummary,
  publishDraftConfig,
  recordDraftAction,
  redoDraftAction,
  undoDraftAction,
} from './draft-engine';

interface AuthedRequest extends Request {
  account?: Account;
}

export function createApiRouter(db: DatabaseSync): express.Router {
  const router = express.Router();

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const resolved = resolveAuthenticatedAccount(db, req);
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

  const firebaseConfigured = Boolean(
    process.env.FIREBASE_PROJECT_ID && process.env.VITE_FIREBASE_API_KEY
  );

  router.get('/auth/config', (_req, res) => {
    const accounts = firebaseConfigured
      ? []
      : listAllAccounts(db)
          .filter((a) => a.status === 'ACTIVE')
          .map((a) => ({
            email: a.email,
            name: a.name,
            role: a.role,
            groupCount: a.role === 'ADMIN' ? 'All groups' : `${a.groupPermissions.length} assigned`,
          }));
    res.json({
      firebaseConfigured,
      previewAccounts: accounts,
    });
  });

  router.get('/auth/session-status', (req, res) => {
    const resolved = resolveAuthenticatedAccount(db, req);
    if (resolved) {
      res.json({
        authenticated: true,
        account: resolved.account,
        draftState: getDraftStateSummary(db, resolved.account),
        firebaseConfigured,
        previewAccounts: [],
      });
      return;
    }

    const previewAccounts = firebaseConfigured
      ? []
      : listAllAccounts(db)
          .filter((a) => a.status === 'ACTIVE')
          .map((a) => ({
            email: a.email,
            name: a.name,
            role: a.role,
            groupCount: a.role === 'ADMIN' ? 'All groups' : `${a.groupPermissions.length} assigned`,
          }));

    res.json({
      authenticated: false,
      account: null,
      draftState: null,
      firebaseConfigured,
      previewAccounts,
    });
  });

  router.post('/auth/session', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const firebaseUid = typeof req.body?.firebaseUid === 'string' ? req.body.firebaseUid.trim() : null;

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'A valid Google email address is required' });
      return;
    }

    const account = getAccountByEmail(db, email);
    if (!account) {
      res.status(403).json({
        error: 'Access denied. This email is not on the invite-only allowlist. Ask an ADMIN to invite you.',
      });
      return;
    }

    if (account.status !== 'ACTIVE') {
      res.status(403).json({
        error: 'Account disabled. Contact an ADMIN to restore access.',
      });
      return;
    }

    if (firebaseUid && !account.firebaseUid) {
      db.prepare('UPDATE accounts SET firebase_uid = ?, updated_at = ? WHERE id = ?').run(
        firebaseUid,
        new Date().toISOString(),
        account.id
      );
    }

    const token = signSessionToken(account.id);
    setSessionCookie(res, token);

    const updatedAccount = getAccountWithPermissions(db, account.id)!;
    res.json({
      token,
      account: updatedAccount,
      draftState: getDraftStateSummary(db, updatedAccount),
    });
  });

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    res.json({
      account,
      draftState: getDraftStateSummary(db, account),
    });
  });

  // =========================================================================
  // DASHBOARD SUMMARY
  // =========================================================================

  router.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const access = getAccessibleGroupIds(account);

    const allGroups = listAllGroups(db);
    const allDevices = listAllDevices(db);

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

    const draftState = getDraftStateSummary(db, account);
    const heartbeat = getLatestHeartbeat(db);
    const syncLogs = isAdmin(account) ? listSyncLogs(db, 5) : [];
    const recentAudit = listAuditLogs(db, { limit: 8 }).items.filter((entry) => {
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
  });

  // =========================================================================
  // GROUPS ROUTES
  // =========================================================================

  router.get('/groups', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const access = getAccessibleGroupIds(account);
    const allGroups = listAllGroups(db);
    const groups = access === 'ALL' ? allGroups : allGroups.filter((g) => access.includes(g.id));
    res.json({
      groups,
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.post('/groups', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const account = req.account!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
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

    const duplicate = db
      .prepare('SELECT id FROM groups WHERE LOWER(name) = ?')
      .get(name.toLowerCase()) as { id: string } | undefined;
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'group.upsert', group: newGroup });
      recordDraftAction(
        db,
        account,
        'group.create',
        `Created group ${name}`,
        { kind: 'group.delete', id },
        { kind: 'group.upsert', group: newGroup }
      );
      writeAuditLog(db, account.id, 'group.create', 'Group', id, { name });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      group: getGroupById(db, id),
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.patch('/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const groupId = String(req.params.id);
    const existing = getGroupById(db, groupId);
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
      const dup = db
        .prepare('SELECT id FROM groups WHERE LOWER(name) = ? AND id != ?')
        .get(nextName.toLowerCase(), groupId) as { id: string } | undefined;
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'group.upsert', group: nextGroup });
      recordDraftAction(
        db,
        account,
        'group.update',
        summary,
        { kind: 'group.upsert', group: prevSnapshot },
        { kind: 'group.upsert', group: nextGroup }
      );
      writeAuditLog(db, account.id, 'group.update', 'Group', existing.id, {
        name: nextGroup.name,
        enabled: nextGroup.enabled,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      group: getGroupById(db, groupId),
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.delete('/groups/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const account = req.account!;
    const groupId = String(req.params.id);
    const existing = getGroupById(db, groupId);
    if (!existing) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }

    const memberDevices = db
      .prepare('SELECT id FROM devices WHERE group_id = ?')
      .all(groupId) as Array<{ id: string }>;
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'group.delete', id: groupId });
      recordDraftAction(
        db,
        account,
        'group.delete',
        `Deleted group ${existing.name}`,
        { kind: 'group.upsert', group: prevSnapshot, restoreDeviceIds },
        { kind: 'group.delete', id: groupId }
      );
      writeAuditLog(db, account.id, 'group.delete', 'Group', groupId, {
        name: existing.name,
        unassignedDevices: restoreDeviceIds.length,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      ok: true,
      draftState: getDraftStateSummary(db, account),
    });
  });

  // =========================================================================
  // DEVICES ROUTES
  // =========================================================================

  router.get('/devices', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const access = getAccessibleGroupIds(account);
    const allDevices = listAllDevices(db);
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

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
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
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.post('/devices/check-duplicate', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const excludeId = typeof req.body?.excludeId === 'string' ? req.body.excludeId : null;
    const rawMac = typeof req.body?.mac === 'string' ? req.body.mac : '';
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';

    const normalizedMac = normalizeMac(rawMac);
    const sanitizedName = sanitizeEthersName(rawName);

    let macMatch: { id: string; name: string; groupId: string | null; groupName: string | null } | null =
      null;
    if (normalizedMac) {
      const row = db
        .prepare(`
          SELECT d.id, d.name, d.group_id, g.name as group_name
          FROM devices d
          LEFT JOIN groups g ON g.id = d.group_id
          WHERE d.mac = ? AND (? IS NULL OR d.id != ?)
        `)
        .get(normalizedMac, excludeId, excludeId) as Record<string, unknown> | undefined;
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
      const row = db
        .prepare(`
          SELECT d.id, d.name, d.group_id, g.name as group_name
          FROM devices d
          LEFT JOIN groups g ON g.id = d.group_id
          WHERE LOWER(d.name) = LOWER(?) AND (? IS NULL OR d.id != ?)
        `)
        .get(sanitizedName, excludeId, excludeId) as Record<string, unknown> | undefined;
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
  });

  router.post('/devices', requireAuth, (req: AuthedRequest, res) => {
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
    if (groupId && !getGroupById(db, groupId)) {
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

    const dupMac = db
      .prepare(`
        SELECT d.id, d.name, d.group_id, g.name as group_name
        FROM devices d LEFT JOIN groups g ON g.id = d.group_id
        WHERE d.mac = ?
      `)
      .get(mac) as Record<string, unknown> | undefined;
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

    const dupName = db
      .prepare(`
        SELECT d.id, d.name, d.group_id, g.name as group_name
        FROM devices d LEFT JOIN groups g ON g.id = d.group_id
        WHERE LOWER(d.name) = LOWER(?)
      `)
      .get(name) as Record<string, unknown> | undefined;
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'device.upsert', device: newDevice });
      recordDraftAction(
        db,
        account,
        'device.create',
        `Added device ${name} (${mac})`,
        { kind: 'device.delete', id },
        { kind: 'device.upsert', device: newDevice }
      );
      writeAuditLog(db, account.id, 'device.create', 'Device', id, {
        name,
        mac,
        groupId,
        enabled,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      device: getDeviceById(db, id),
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.patch('/devices/:id', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const deviceId = String(req.params.id);
    const existing = getDeviceById(db, deviceId);
    if (!existing) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    if (!canManageGroup(account, existing.groupId)) {
      res.status(403).json({ error: 'MANAGE permission required for this device' });
      return;
    }

    const nextMac =
      req.body?.mac !== undefined
        ? normalizeMac(String(req.body.mac))
        : existing.mac;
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

    if (nextGroupId && !getGroupById(db, nextGroupId)) {
      res.status(400).json({ error: 'Target group does not exist' });
      return;
    }
    if (!canManageGroup(account, nextGroupId)) {
      res.status(403).json({ error: 'MANAGE permission required for the target group' });
      return;
    }

    if (nextMac !== existing.mac) {
      const dupMac = db
        .prepare('SELECT id FROM devices WHERE mac = ? AND id != ?')
        .get(nextMac, deviceId);
      if (dupMac) {
        res.status(409).json({ error: 'MAC address already exists' });
        return;
      }
    }
    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dupName = db
        .prepare('SELECT id FROM devices WHERE LOWER(name) = LOWER(?) AND id != ?')
        .get(nextName, deviceId);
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'device.upsert', device: nextDevice });
      recordDraftAction(
        db,
        account,
        nextEnabled !== existing.enabled ? 'device.toggle' : 'device.update',
        summary,
        { kind: 'device.upsert', device: prevDevice },
        { kind: 'device.upsert', device: nextDevice }
      );
      writeAuditLog(db, account.id, 'device.update', 'Device', existing.id, {
        name: nextName,
        mac: nextMac,
        enabled: nextEnabled,
        groupId: nextGroupId,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      device: getDeviceById(db, deviceId),
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.delete('/devices/:id', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const deviceId = String(req.params.id);
    const existing = getDeviceById(db, deviceId);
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'device.delete', id: deviceId });
      recordDraftAction(
        db,
        account,
        'device.delete',
        `Removed device ${existing.name}`,
        { kind: 'device.upsert', device: prevDevice },
        { kind: 'device.delete', id: deviceId }
      );
      writeAuditLog(db, account.id, 'device.delete', 'Device', deviceId, {
        name: existing.name,
        mac: existing.mac,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      ok: true,
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.post('/devices/bulk-import', requireAuth, (req: AuthedRequest, res) => {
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

    if (groupId && !getGroupById(db, groupId)) {
      res.status(400).json({ error: 'Target group does not exist' });
      return;
    }
    if (!canManageGroup(account, groupId)) {
      res.status(403).json({ error: 'MANAGE permission required for the target group' });
      return;
    }

    const parsedRows = parseBulkImportLines(text);
    const existingDevices = listAllDevices(db);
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
        draftState: getDraftStateSummary(db, account),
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

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, { kind: 'devices.bulk_upsert', devices: toInsert });
      recordDraftAction(
        db,
        account,
        'device.bulk_import',
        `Bulk imported ${toInsert.length} device${toInsert.length === 1 ? '' : 's'}`,
        { kind: 'devices.bulk_delete', ids: toInsert.map((d) => d.id) },
        { kind: 'devices.bulk_upsert', devices: toInsert }
      );
      writeAuditLog(db, account.id, 'device.bulk_import', 'Device', null, {
        importedCount: toInsert.length,
        skippedCount: report.length - toInsert.length,
        groupId,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      importedCount: toInsert.length,
      skippedCount: report.length - toInsert.length,
      report,
      draftState: getDraftStateSummary(db, account),
    });
  });

  // =========================================================================
  // DRAFT, UNDO/REDO, PREVIEW & PUBLISH ROUTES
  // =========================================================================

  router.get('/config/preview', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const preview = getConfigPreview(db);
    res.json({
      ...preview,
      draftState: getDraftStateSummary(db, account),
    });
  });

  router.post('/config/undo', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const result = undoDraftAction(db, account);
    if (!result) {
      res.status(400).json({ error: 'Nothing to undo' });
      return;
    }
    res.json(result);
  });

  router.post('/config/redo', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    const result = redoDraftAction(db, account);
    if (!result) {
      res.status(400).json({ error: 'Nothing to redo' });
      return;
    }
    res.json(result);
  });

  router.post('/config/publish', requireAuth, (req: AuthedRequest, res) => {
    const account = req.account!;
    if (!canPublish(account)) {
      res.status(403).json({ error: 'MANAGE permission or ADMIN role required to publish' });
      return;
    }
    const result = publishDraftConfig(db, account);
    res.json(result);
  });

  // =========================================================================
  // ADMIN ROUTES
  // =========================================================================

  router.get('/admin/accounts', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      accounts: listAllAccounts(db),
      groups: listAllGroups(db),
    });
  });

  router.post('/admin/accounts', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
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

    const existing = getAccountByEmail(db, email);
    if (existing) {
      res.status(409).json({ error: `Account "${email}" is already invited` });
      return;
    }

    const id = newId('acc');
    const now = new Date().toISOString();
    const displayName = name || email.split('@')[0];

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, created_at, updated_at)
        VALUES (?, ?, NULL, ?, NULL, ?, 'ACTIVE', ?, ?)
      `).run(id, email, displayName, role, now, now);

      if (role === 'MEMBER') {
        const insertPerm = db.prepare(`
          INSERT INTO group_permissions (id, account_id, group_id, permission)
          VALUES (?, ?, ?, ?)
        `);
        for (const p of permissions) {
          if ((p.permission === 'VIEW' || p.permission === 'MANAGE') && getGroupById(db, p.groupId)) {
            insertPerm.run(newId('gp'), id, p.groupId, p.permission);
          }
        }
      }

      writeAuditLog(db, actor.id, 'account.invite', 'Account', id, {
        email,
        role,
        permissionCount: role === 'MEMBER' ? permissions.length : 0,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      account: getAccountWithPermissions(db, id),
    });
  });

  router.patch('/admin/accounts/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.account!;
    const targetId = String(req.params.id);
    const existing = getAccountWithPermissions(db, targetId);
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
      const adminCount = (
        db
          .prepare("SELECT COUNT(*) as cnt FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'")
          .get() as { cnt: number }
      ).cnt;
      if (adminCount <= 1) {
        res.status(400).json({ error: 'Cannot remove or disable the last active ADMIN account' });
        return;
      }
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        UPDATE accounts SET name = ?, role = ?, status = ?, updated_at = ? WHERE id = ?
      `).run(nextName, nextRole, nextStatus, new Date().toISOString(), targetId);

      if (Array.isArray(req.body?.permissions)) {
        db.prepare('DELETE FROM group_permissions WHERE account_id = ?').run(targetId);
        if (nextRole === 'MEMBER') {
          const insertPerm = db.prepare(`
            INSERT INTO group_permissions (id, account_id, group_id, permission)
            VALUES (?, ?, ?, ?)
          `);
          for (const p of req.body.permissions as Array<{ groupId: string; permission: PermissionLevel }>) {
            if ((p.permission === 'VIEW' || p.permission === 'MANAGE') && getGroupById(db, p.groupId)) {
              insertPerm.run(newId('gp'), targetId, p.groupId, p.permission);
            }
          }
        }
      }

      writeAuditLog(db, actor.id, 'account.update', 'Account', targetId, {
        email: existing.email,
        role: nextRole,
        status: nextStatus,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      account: getAccountWithPermissions(db, targetId),
    });
  });

  router.delete('/admin/accounts/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.account!;
    const targetId = String(req.params.id);
    if (targetId === actor.id) {
      res.status(400).json({ error: 'You cannot delete your own active account' });
      return;
    }
    const existing = getAccountWithPermissions(db, targetId);
    if (!existing) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const publishedRefs = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM published_configs WHERE published_by_id = ?')
        .get(targetId) as { cnt: number }
    ).cnt;
    if (publishedRefs > 0) {
      res.status(409).json({
        error: 'This account authored published configs. Disable it instead of deleting.',
      });
      return;
    }

    db.prepare('DELETE FROM accounts WHERE id = ?').run(targetId);
    writeAuditLog(db, actor.id, 'account.delete', 'Account', targetId, {
      email: existing.email,
    });
    res.json({ ok: true });
  });

  router.get('/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    res.json({
      settings: getRouterSettings(db),
      draftState: getDraftStateSummary(db, req.account!),
    });
  });

  router.patch('/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.account!;
    const prev = getRouterSettings(db);

    const nextTemplate =
      typeof req.body?.baseFirewallTemplate === 'string'
        ? req.body.baseFirewallTemplate
        : prev.baseFirewallTemplate;
    const nextAllowAll =
      typeof req.body?.allowAllMode === 'boolean' ? req.body.allowAllMode : prev.allowAllMode;

    if (!nextTemplate.trim() || !nextTemplate.includes('config ')) {
      res.status(400).json({ error: 'Base Firewall Template must contain valid OpenWrt UCI directives' });
      return;
    }

    const summary =
      nextAllowAll !== prev.allowAllMode
        ? `${nextAllowAll ? 'Enabled' : 'Disabled'} Allow All Mode`
        : 'Updated Base Firewall Template';

    db.exec('BEGIN IMMEDIATE');
    try {
      applyMutationOp(db, {
        kind: 'settings.update',
        baseFirewallTemplate: nextTemplate,
        allowAllMode: nextAllowAll,
      });
      recordDraftAction(
        db,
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
      writeAuditLog(db, actor.id, 'settings.update', 'RouterSettings', '1', {
        allowAllMode: nextAllowAll,
        templateChanged: nextTemplate !== prev.baseFirewallTemplate,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      settings: getRouterSettings(db),
      draftState: getDraftStateSummary(db, actor),
    });
  });

  router.get('/admin/logs', requireAuth, requireAdmin, (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    const offset = Number(req.query.offset ?? 0);
    const targetType = typeof req.query.targetType === 'string' ? req.query.targetType : 'ALL';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    res.json(listAuditLogs(db, { limit, offset, targetType, search }));
  });

  router.get('/admin/router', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      heartbeat: getLatestHeartbeat(db),
      syncLogs: listSyncLogs(db, 30),
      latestPublished: getLatestPublishedConfig(db),
    });
  });

  // ADMIN-only sync test helper so admins can verify sync-log & heartbeat reporting in preview
  router.post('/admin/router/simulate-sync', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const latest = getLatestPublishedConfig(db);
    if (!latest) {
      res.status(400).json({ error: 'No Published Config available yet' });
      return;
    }
    const now = new Date().toISOString();
    const prevHb = getLatestHeartbeat(db);
    const allowedDevices = listAllDevices(db).filter((d) => d.enabled).length;

    db.prepare(`
      INSERT INTO router_sync_logs (id, version, status, error, created_at)
      VALUES (?, ?, 'applied', NULL, ?)
    `).run(newId('sync'), latest.version, now);

    db.prepare(`
      INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'online', ?, NULL, ?)
    `).run(
      newId('hb'),
      (prevHb?.uptime ?? 1578000) + 300,
      prevHb?.openwrtVersion ?? 'OpenWrt 23.05.5 r24106-10cc5fcd00',
      latest.version,
      0.16,
      35.1,
      19440,
      allowedDevices,
      now
    );

    writeAuditLog(db, req.account!.id, 'router.sync_applied', 'RouterSyncLog', null, {
      version: latest.version,
      status: 'applied',
    });

    res.json({
      heartbeat: getLatestHeartbeat(db),
      syncLogs: listSyncLogs(db, 30),
      latestPublished: latest,
      draftState: getDraftStateSummary(db, req.account!),
    });
  });

  // =========================================================================
  // OPENWRT ROUTER SYNC CONTRACT (ROUTER_SECRET Bearer auth)
  // =========================================================================

  router.get('/config/version', requireRouterAuth, (_req, res) => {
    const latest = getLatestPublishedConfig(db);
    if (!latest) {
      res.status(404).json({ error: 'No published config available' });
      return;
    }
    res.json({
      version: latest.version,
      hash: latest.hash,
    });
  });

  router.get('/config/firewall', requireRouterAuth, (req, res) => {
    const latest = getLatestPublishedConfig(db);
    if (!latest) {
      res.status(404).type('text/plain').send('No published config available');
      return;
    }
    if (req.query.download === 'true') {
      res.setHeader('Content-Disposition', 'attachment; filename="firewall"');
    }
    res.type('text/plain; charset=utf-8').send(latest.firewallText);
  });

  router.get('/config/ethers', requireRouterAuth, (req, res) => {
    const latest = getLatestPublishedConfig(db);
    if (!latest) {
      res.status(404).type('text/plain').send('No published config available');
      return;
    }
    if (req.query.download === 'true') {
      res.setHeader('Content-Disposition', 'attachment; filename="ethers"');
    }
    res.type('text/plain; charset=utf-8').send(latest.ethersText);
  });

  router.post('/config/status', requireRouterAuth, (req, res) => {
    const version = Number(req.body?.version ?? 0);
    const status = String(req.body?.status ?? '');
    const error = typeof req.body?.error === 'string' && req.body.error.trim() ? req.body.error.trim() : null;

    if (!['applied', 'failed', 'rolled_back'].includes(status)) {
      res.status(400).json({ error: 'status must be applied, failed, or rolled_back' });
      return;
    }

    const id = newId('sync');
    db.prepare(`
      INSERT INTO router_sync_logs (id, version, status, error, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, Number.isFinite(version) ? Math.trunc(version) : 0, status, error, new Date().toISOString());

    res.status(201).json({ ok: true, id });
  });

  router.post('/config/heartbeat', requireRouterAuth, (req, res) => {
    const body = req.body ?? {};
    const uptime = Math.max(0, Math.trunc(Number(body.uptime ?? 0)) || 0);
    const openwrtVersion = String(body.openwrt_version ?? body.openwrtVersion ?? 'OpenWrt').slice(0, 120);
    const configVersion = Math.max(0, Math.trunc(Number(body.config_version ?? body.configVersion ?? 0)) || 0);
    const cpuUsage = Number.isFinite(Number(body.cpu_usage ?? body.cpuUsage))
      ? Number(body.cpu_usage ?? body.cpuUsage)
      : 0;
    const memoryUsage = Number.isFinite(Number(body.memory_usage ?? body.memoryUsage))
      ? Number(body.memory_usage ?? body.memoryUsage)
      : 0;
    const diskFree = Math.max(0, Math.trunc(Number(body.disk_free ?? body.diskFree ?? 0)) || 0);
    const wanStatus = body.wan_status === 'online' || body.wanStatus === 'online' ? 'online' : 'offline';
    const clientCount = Math.max(
      0,
      Math.trunc(Number(body.client_count ?? body.connected_clients ?? body.clientCount ?? 0)) || 0
    );
    const rawError = body.last_error ?? body.last_sync_error ?? body.lastError;
    const lastError = typeof rawError === 'string' && rawError.trim() ? rawError.trim().slice(0, 500) : null;

    const id = newId('hb');
    db.prepare(`
      INSERT INTO router_heartbeats (id, uptime, openwrt_version, config_version, cpu_usage, memory_usage, disk_free, wan_status, client_count, last_error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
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
      new Date().toISOString()
    );

    res.status(201).json({ ok: true, id });
  });

  return router;
}
