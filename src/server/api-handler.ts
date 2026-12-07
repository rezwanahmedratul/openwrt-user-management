import {
  canEditGroup,
  canManageGroup,
  canPublish,
  canViewConfigPreview,
  formatDuplicateResult,
  getAccessibleGroupIds,
  isAdmin,
} from '../lib/rbac.js';
import type { Account, AccountRole, AccountStatus, PermissionLevel } from '../lib/types.js';
import {
  clampInt32,
  isValidAccountRole,
  MAX_GROUP_DESCRIPTION_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MAX_INT32,
  MAX_SYNC_ERROR_LENGTH,
  MAX_TEMPLATE_LENGTH,
  normalizeMac,
  parseBulkImportLines,
  sanitizeEthersName,
  validateGroupSchedule,
} from '../lib/validators.js';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  extractBearerToken,
  isValidPkceChallenge,
  isValidPkceVerifier,
  MOBILE_PKCE_CODE_TTL_SECONDS,
  MOBILE_SESSION_TTL_SECONDS,
  parseCookies,
  resolveAuthenticatedAccount,
  SESSION_COOKIE_NAME,
  signMobilePkceCode,
  signSessionTokenWithExpiry,
  verifyCsrfForCookieAuth,
  verifyMobilePkceCode,
  verifyRouterSecret,
  verifySessionToken,
} from './auth.js';
import {
  type DbClient,
  checkRateLimit,
  deleteAccountPreservingHistory,
  ensureBootstrapAdminForLogin,
  getAccountByEmail,
  getAccountWithPermissions,
  getDeviceById,
  getGroupById,
  getLatestHeartbeat,
  getLatestPublishedConfig,
  getLatestPublishedMeta,
  getPublishedConfigByVersion,
  getRouterSettings,
  getSharedDatabase,
  incrementAccountTokenVersion,
  listAllAccounts,
  listAllDevices,
  listAllGroups,
  listAuditLogs,
  listPublishedConfigVersions,
  listSyncLogs,
  listSyncLogsPage,
  newId,
  syncMemberGroupPermissions,
  writeAuditLog,
} from './db.js';
import {
  applyMutationOp,
  applyPublishedConfigVersion,
  DraftConflictError,
  DraftPermissionError,
  DraftValidationError,
  getConfigPreview,
  getDraftStateSummary,
  listVisibleDraftActions,
  publishDraftConfig,
  recordDraftAction,
  redoDraftAction,
  type RestorableGroupPermission,
  undoDraftAction,
} from './draft-engine.js';
import {
  getFirebaseProjectId,
  verifyFirebaseIdTokenDetailed,
} from './firebase-verify.js';
import {
  InvalidJsonError,
  jsonResponse,
  jsonWithEtag,
  PayloadTooLargeError,
  readJsonBody,
  textWithEtag,
} from './http-utils.js';

const AUTH_DISCOVERY_METADATA = {
  app: 'openwrt-access-manager',
  apiVersion: 1,
  capabilities: {
    mobilePkceAuth: true,
    slidingRefresh: true,
    splitLogout: true,
  },
} as const;

function safeGetFirebaseProjectId(): string | null {
  try {
    return getFirebaseProjectId();
  } catch {
    return null;
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function validatePermissionsArray(
  raw: unknown
): Array<{ groupId: string; permission: PermissionLevel }> | null {
  if (!Array.isArray(raw)) return null;
  const result: Array<{ groupId: string; permission: PermissionLevel }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const rec = item as Record<string, unknown>;
    if (typeof rec.groupId !== 'string' || !rec.groupId.trim()) return null;
    const perm = rec.permission === 'MANAGE' ? 'MANAGE' : rec.permission === 'VIEW' ? 'VIEW' : null;
    if (!perm) return null;
    result.push({ groupId: rec.groupId.trim(), permission: perm });
  }
  return result;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function ensureAnotherActiveAdminExists(
  db: DbClient,
  errorMessage: string
): Promise<Response | null> {
  const countRow = await db.queryOne<{ cnt: number | string }>(
    "SELECT COUNT(*) as cnt FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'"
  );
  if (Number(countRow?.cnt ?? 0) <= 1) {
    return jsonResponse({ error: errorMessage }, { status: 400 });
  }
  return null;
}

async function requireAuth(
  db: DbClient,
  req: Request
): Promise<{ account: Account } | { response: Response }> {
  try {
    const resolved = await resolveAuthenticatedAccount(db, req);
    if (!resolved) {
      return { response: jsonResponse({ error: 'Authentication required' }, { status: 401 }) };
    }
    if (
      resolved.viaCookie &&
      MUTATING_METHODS.has(req.method.toUpperCase()) &&
      !verifyCsrfForCookieAuth(req)
    ) {
      return { response: jsonResponse({ error: 'CSRF check failed' }, { status: 403 }) };
    }
    return { account: resolved.account };
  } catch (err) {
    console.error('Auth verification error:', err instanceof Error ? err.message : String(err));
    return {
      response: jsonResponse({ error: 'Authentication verification failed' }, { status: 401 }),
    };
  }
}

function requireAdmin(account: Account): Response | null {
  if (!isAdmin(account)) {
    return jsonResponse({ error: 'ADMIN role required' }, { status: 403 });
  }
  return null;
}

function createErrorReference(): string {
  return globalThis.crypto.randomUUID().slice(0, 8);
}

function sanitizedServerError(
  status: 500 | 503,
  publicMessage: string,
  logLabel: string,
  err: unknown
): Response {
  const ref = createErrorReference();
  console.error(`${logLabel} [ref:${ref}]:`, err instanceof Error ? err.message : String(err));
  return jsonResponse({ error: `${publicMessage} (Reference: ${ref})` }, { status });
}

function requireRouterAuth(req: Request): Response | null {
  const check = verifyRouterSecret(req);
  if (!check.ok) {
    if (check.status === 503) {
      return sanitizedServerError(
        503,
        'Service temporarily unavailable. Please try again later.',
        'Router auth configuration error',
        check.error ?? 'ROUTER_SECRET is not configured'
      );
    }
    return jsonResponse({ error: check.error }, { status: check.status });
  }
  return null;
}

function normalizeApiPath(pathname: string): string {
  const stripped = pathname.startsWith('/api') ? pathname.slice(4) : pathname;
  if (!stripped || stripped === '/') return '/';
  return stripped.endsWith('/') ? stripped.slice(0, -1) : stripped;
}

function matchSingleParam(path: string, prefix: string): string | null {
  if (!path.startsWith(prefix)) return null;
  const rest = path.slice(prefix.length);
  if (!rest || rest.includes('/')) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

function asScheduleString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return typeof value === 'string' ? value : String(value);
}

function asScheduleWeekdays(value: unknown): string[] | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (Array.isArray(value)) return value.map((item) => String(item));
  return undefined;
}

export async function handleApiRequest(
  req: Request,
  dbOverride?: DbClient
): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const path = normalizeApiPath(url.pathname);

  let db: DbClient;
  if (dbOverride) {
    db = dbOverride;
  } else {
    try {
      db = await getSharedDatabase();
    } catch (err) {
      const ref = createErrorReference();
      console.error(
        `Database connection error [ref:${ref}]:`,
        err instanceof Error ? err.message : String(err)
      );

      if (method === 'GET' && path === '/auth/config') {
        const projectId = safeGetFirebaseProjectId();
        return jsonResponse({
          ...AUTH_DISCOVERY_METADATA,
          firebaseConfigured: Boolean(projectId),
          projectId: projectId ?? '',
          databaseConfigured: false,
        });
      }

      if (method === 'GET' && path === '/auth/session-status') {
        const projectId = safeGetFirebaseProjectId();
        return jsonResponse({
          authenticated: false,
          account: null,
          draftState: null,
          firebaseConfigured: Boolean(projectId),
          projectId,
          databaseConfigured: false,
        });
      }

      if (method === 'POST' && path === '/auth/logout') {
        return jsonResponse(
          { ok: true },
          { headers: { 'Set-Cookie': buildClearSessionCookieHeader() } }
        );
      }

      return jsonResponse(
        { error: `Service temporarily unavailable. Please try again later. (Reference: ${ref})` },
        { status: 503 }
      );
    }
  }

  try {
    return await dispatchApiRoute(db, req, url, method, path);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return jsonResponse({ error: err.message }, { status: 413 });
    }
    if (err instanceof InvalidJsonError) {
      return jsonResponse({ error: err.message }, { status: 400 });
    }
    if (err instanceof DraftConflictError) {
      return jsonResponse({ error: err.message }, { status: 409 });
    }
    if (err instanceof DraftPermissionError) {
      return jsonResponse({ error: err.message }, { status: 403 });
    }
    if (err instanceof DraftValidationError) {
      return jsonResponse({ error: err.message }, { status: err.status });
    }
    const pgCode = (err as { code?: unknown })?.code;
    if (pgCode === '23505') {
      return jsonResponse(
        { error: 'A conflicting record already exists. Please refresh and try again.' },
        { status: 409 }
      );
    }
    return sanitizedServerError(500, 'Internal server error.', 'API route error', err);
  }
}

async function dispatchApiRoute(
  db: DbClient,
  req: Request,
  url: URL,
  method: string,
  path: string
): Promise<Response> {
  // =========================================================================
  // AUTH ROUTES
  // =========================================================================

  if (method === 'GET' && path === '/auth/config') {
    const projectId = safeGetFirebaseProjectId();
    return jsonResponse({
      ...AUTH_DISCOVERY_METADATA,
      firebaseConfigured: Boolean(projectId),
      projectId: projectId ?? '',
      databaseConfigured: true,
    });
  }

  if (method === 'GET' && path === '/auth/session-status') {
    const projectId = safeGetFirebaseProjectId();
    try {
      const resolved = await resolveAuthenticatedAccount(db, req);
      if (resolved) {
        return jsonResponse({
          authenticated: true,
          account: resolved.account,
          draftState: await getDraftStateSummary(db, resolved.account),
          firebaseConfigured: Boolean(projectId),
          projectId: projectId ?? '',
          databaseConfigured: true,
        });
      }
    } catch {
      // Fall through to unauthenticated response
    }

    return jsonResponse({
      authenticated: false,
      account: null,
      draftState: null,
      firebaseConfigured: Boolean(projectId),
      projectId: projectId ?? '',
      databaseConfigured: true,
    });
  }

  const authenticateFromIdToken = async (
    idToken: string,
    devAuth: unknown
  ): Promise<{ account: Account } | { response: Response }> => {
    if (!idToken) {
      return {
        response: jsonResponse({ error: 'A valid Firebase ID token is required' }, { status: 401 }),
      };
    }

    // Only allow dev-token sign-in when explicitly opted in under local development
    if (idToken === 'dev-token' || devAuth) {
      const isDevEnabled =
        process.env.NODE_ENV === 'development' &&
        process.env.ENABLE_DEV_AUTH === 'true';
      if (isDevEnabled) {
        const accounts = await listAllAccounts(db);
        const fullAccount = accounts.find(
          (a) => a.role === 'ADMIN' && a.status === 'ACTIVE'
        );
        if (fullAccount) {
          return { account: fullAccount };
        }
      }
    }

    let verification;
    try {
      verification = await verifyFirebaseIdTokenDetailed(idToken);
    } catch (err) {
      return {
        response: sanitizedServerError(
          503,
          'Service temporarily unavailable. Please try again later.',
          'Firebase verification error',
          err
        ),
      };
    }

    if (!verification.ok) {
      console.warn('Firebase token rejected:', verification.code, verification.reason);
      return {
        response: jsonResponse({ error: 'Authentication failed. Please try again.' }, { status: 401 }),
      };
    }

    const verified = verification.token;
    const account = await ensureBootstrapAdminForLogin(db, verified.email, {
      uid: verified.uid,
      name: verified.name,
      picture: verified.picture,
    });
    if (!account) {
      return {
        response: jsonResponse(
          {
            error: `Access denied for ${verified.email}. This Google account is not on the invite-only allowlist. Ask an ADMIN to invite you.`,
          },
          { status: 403 }
        ),
      };
    }

    if (account.status !== 'ACTIVE') {
      return {
        response: jsonResponse(
          { error: 'Account disabled. Contact an ADMIN to restore access.' },
          { status: 403 }
        ),
      };
    }

    const now = new Date().toISOString();
    const nextName =
      verified.name && (!account.firebaseUid || account.name === account.email.split('@')[0])
        ? verified.name
        : account.name;
    const nextAvatar = verified.picture ?? account.avatarUrl;

    if (account.firebaseUid && account.firebaseUid !== verified.uid) {
      return {
        response: jsonResponse(
          { error: 'This account is bound to a different Google identity. Contact an ADMIN.' },
          { status: 403 }
        ),
      };
    }

    await db.execute(
      `UPDATE accounts
       SET firebase_uid = ?, name = ?, avatar_url = ?, updated_at = ?
       WHERE id = ?`,
      [verified.uid, nextName, nextAvatar, now, account.id]
    );

    const updatedAccount = (await getAccountWithPermissions(db, account.id))!;
    return { account: updatedAccount };
  };

  if (method === 'POST' && path === '/auth/session') {
    const rl = await checkRateLimit(db, `rl:auth:${getClientIp(req)}`, 20, 60);
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many sign-in attempts. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await readJsonBody(req);
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const resolved = await authenticateFromIdToken(idToken, body.devAuth);
    if ('response' in resolved) return resolved.response;

    const { token } = signSessionTokenWithExpiry(
      resolved.account.id,
      resolved.account.tokenVersion ?? 1
    );

    return jsonResponse(
      {
        account: resolved.account,
        draftState: await getDraftStateSummary(db, resolved.account),
      },
      {
        headers: {
          'Set-Cookie': buildSessionCookieHeader(token),
        },
      }
    );
  }

  if (method === 'POST' && path === '/auth/mobile-code') {
    const rl = await checkRateLimit(db, `rl:auth:${getClientIp(req)}`, 20, 60);
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many sign-in attempts. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await readJsonBody(req);
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const codeChallenge =
      typeof body.codeChallenge === 'string' ? body.codeChallenge.trim() : '';
    if (!isValidPkceChallenge(codeChallenge)) {
      return jsonResponse({ error: 'Invalid PKCE code challenge.' }, { status: 400 });
    }

    const resolved = await authenticateFromIdToken(idToken, body.devAuth);
    if ('response' in resolved) return resolved.response;

    const code = signMobilePkceCode(
      resolved.account.id,
      resolved.account.tokenVersion ?? 1,
      codeChallenge
    );
    return jsonResponse({
      code,
      expiresIn: MOBILE_PKCE_CODE_TTL_SECONDS,
    });
  }

  if (method === 'POST' && path === '/auth/mobile-exchange') {
    const rl = await checkRateLimit(db, `rl:auth:${getClientIp(req)}`, 20, 60);
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many sign-in attempts. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await readJsonBody(req);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const codeVerifier = typeof body.codeVerifier === 'string' ? body.codeVerifier.trim() : '';
    if (!code || !isValidPkceVerifier(codeVerifier)) {
      return jsonResponse(
        { error: 'Invalid or expired mobile authorization code.' },
        { status: 401 }
      );
    }

    const verifiedCode = verifyMobilePkceCode(code, codeVerifier);
    if (!verifiedCode) {
      return jsonResponse(
        { error: 'Invalid or expired mobile authorization code.' },
        { status: 401 }
      );
    }

    const account = await getAccountWithPermissions(db, verifiedCode.accountId);
    if (!account || account.status !== 'ACTIVE') {
      return jsonResponse(
        { error: 'Account disabled. Contact an ADMIN to restore access.' },
        { status: 403 }
      );
    }
    if ((account.tokenVersion ?? 1) !== verifiedCode.tv) {
      return jsonResponse(
        { error: 'Authorization code was revoked. Please sign in again.' },
        { status: 401 }
      );
    }

    const { token, expiresAt } = signSessionTokenWithExpiry(
      account.id,
      account.tokenVersion ?? 1,
      MOBILE_SESSION_TTL_SECONDS
    );
    return jsonResponse({
      token,
      expiresAt,
      account,
      draftState: await getDraftStateSummary(db, account),
    });
  }

  if (method === 'POST' && path === '/auth/refresh') {
    const rl = await checkRateLimit(db, `rl:refresh:${getClientIp(req)}`, 30, 60);
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many refresh attempts. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const bearer = extractBearerToken(req);
    if (!bearer) {
      return jsonResponse({ error: 'Bearer session token is required.' }, { status: 401 });
    }
    const payload = verifySessionToken(bearer);
    if (!payload) {
      return jsonResponse({ error: 'Session expired or invalid.' }, { status: 401 });
    }
    const account = await getAccountWithPermissions(db, payload.accountId);
    if (!account || account.status !== 'ACTIVE') {
      return jsonResponse({ error: 'Account is disabled or unavailable.' }, { status: 401 });
    }
    if ((account.tokenVersion ?? 1) !== payload.tv) {
      return jsonResponse({ error: 'Session has been revoked.' }, { status: 401 });
    }

    const { token, expiresAt } = signSessionTokenWithExpiry(
      account.id,
      account.tokenVersion ?? 1,
      MOBILE_SESSION_TTL_SECONDS
    );
    return jsonResponse({
      token,
      expiresAt,
      account,
      draftState: await getDraftStateSummary(db, account),
    });
  }

  if (method === 'POST' && path === '/auth/logout') {
    const cookies = parseCookies(req.headers.get('cookie'));
    if (cookies[SESSION_COOKIE_NAME] && !verifyCsrfForCookieAuth(req)) {
      return jsonResponse({ error: 'CSRF check failed' }, { status: 403 });
    }
    return jsonResponse(
      { ok: true },
      { headers: { 'Set-Cookie': buildClearSessionCookieHeader() } }
    );
  }

  if (method === 'POST' && path === '/auth/logout-all') {
    const auth = await requireAuth(db, req);
    if ('response' in auth) return auth.response;
    await incrementAccountTokenVersion(db, auth.account.id);
    return jsonResponse(
      { ok: true },
      { headers: { 'Set-Cookie': buildClearSessionCookieHeader() } }
    );
  }

  if (method === 'GET' && path === '/me') {
    const auth = await requireAuth(db, req);
    if ('response' in auth) return auth.response;
    return jsonResponse({
      account: auth.account,
      draftState: await getDraftStateSummary(db, auth.account),
    });
  }

  // =========================================================================
  // OPENWRT ROUTER SYNC CONTRACT (ROUTER_SECRET Bearer auth)
  // =========================================================================

  if (method === 'GET' && path === '/config/version') {
    const denied = requireRouterAuth(req);
    if (denied) return denied;
    const latest = await getLatestPublishedMeta(db, { bypassCache: true });
    if (!latest) {
      return jsonResponse({ error: 'No published config available' }, { status: 404 });
    }
    return jsonWithEtag(
      req,
      { version: latest.version, hash: latest.hash },
      { vary: 'Authorization' }
    );
  }

  if (method === 'GET' && path === '/config/firewall') {
    const denied = requireRouterAuth(req);
    if (denied) return denied;
    const versionParam = url.searchParams.get('version');
    let targetConfig = null;
    if (versionParam !== null) {
      const verNum = Number(versionParam);
      if (!Number.isInteger(verNum) || verNum <= 0 || verNum > MAX_INT32) {
        return jsonResponse({ error: 'Invalid config version' }, { status: 400 });
      }
      targetConfig = await getPublishedConfigByVersion(db, verNum);
    } else {
      targetConfig = await getLatestPublishedConfig(db, { bypassMetaCache: true });
    }
    if (!targetConfig) {
      return new Response('No published config available', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    const headers: Record<string, string> = {};
    if (url.searchParams.get('download') === 'true') {
      headers['Content-Disposition'] = 'attachment; filename="firewall"';
    }
    return textWithEtag(req, targetConfig.firewallText, { headers });
  }

  if (method === 'GET' && path === '/config/ethers') {
    const denied = requireRouterAuth(req);
    if (denied) return denied;
    const versionParam = url.searchParams.get('version');
    let targetConfig = null;
    if (versionParam !== null) {
      const verNum = Number(versionParam);
      if (!Number.isInteger(verNum) || verNum <= 0 || verNum > MAX_INT32) {
        return jsonResponse({ error: 'Invalid config version' }, { status: 400 });
      }
      targetConfig = await getPublishedConfigByVersion(db, verNum);
    } else {
      targetConfig = await getLatestPublishedConfig(db, { bypassMetaCache: true });
    }
    if (!targetConfig) {
      return new Response('No published config available', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    const headers: Record<string, string> = {};
    if (url.searchParams.get('download') === 'true') {
      headers['Content-Disposition'] = 'attachment; filename="ethers"';
    }
    return textWithEtag(req, targetConfig.ethersText, { headers });
  }

  if (method === 'POST' && path === '/config/status') {
    const denied = requireRouterAuth(req);
    if (denied) return denied;
    const body = await readJsonBody(req);
    const version = clampInt32(body.version, 0);
    const status = String(body.status ?? '');
    const error =
      typeof body.error === 'string' && body.error.trim()
        ? body.error.trim().slice(0, MAX_SYNC_ERROR_LENGTH)
        : null;

    if (!['applied', 'failed', 'rolled_back'].includes(status)) {
      return jsonResponse(
        { error: 'status must be applied, failed, or rolled_back' },
        { status: 400 }
      );
    }

    const id = newId('sync');
    await db.execute(
      `INSERT INTO router_sync_logs (id, version, status, error, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        id,
        version,
        status,
        error,
        new Date().toISOString(),
      ]
    );

    return jsonResponse({ ok: true, id }, { status: 201 });
  }

  if (method === 'POST' && path === '/config/heartbeat') {
    const denied = requireRouterAuth(req);
    if (denied) return denied;
    const body = await readJsonBody(req);
    const uptime = clampInt32(body.uptime, 0);
    const openwrtVersion = String(
      body.openwrt_version ?? body.openwrtVersion ?? 'OpenWrt'
    ).slice(0, 120);
    const configVersion = clampInt32(body.config_version ?? body.configVersion, 0);
    const cpuUsage = Number.isFinite(Number(body.cpu_usage ?? body.cpuUsage))
      ? Number(body.cpu_usage ?? body.cpuUsage)
      : 0;
    const memoryUsage = Number.isFinite(Number(body.memory_usage ?? body.memoryUsage))
      ? Number(body.memory_usage ?? body.memoryUsage)
      : 0;
    const diskFree = clampInt32(body.disk_free ?? body.diskFree, 0);
    const wanStatus =
      body.wan_status === 'online' || body.wanStatus === 'online' ? 'online' : 'offline';
    const clientCount = clampInt32(
      body.client_count ?? body.connected_clients ?? body.clientCount,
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

    return jsonResponse({ ok: true, id }, { status: 201 });
  }

  // =========================================================================
  // AUTHENTICATED OPERATOR ROUTES
  // =========================================================================

  const auth = await requireAuth(db, req);
  if ('response' in auth) return auth.response;
  const account = auth.account;

  // --- DASHBOARD ---
  if (method === 'GET' && path === '/dashboard') {
    const access = getAccessibleGroupIds(account);
    const [allGroups, allDevices, draftState, heartbeat, syncLogs, auditResult] =
      await Promise.all([
        listAllGroups(db),
        listAllDevices(db),
        getDraftStateSummary(db, account),
        getLatestHeartbeat(db),
        isAdmin(account) ? listSyncLogs(db, 5) : Promise.resolve([]),
        listAuditLogs(db, {
          limit: 8,
          actorId: isAdmin(account) ? undefined : account.id,
        }),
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

    return jsonWithEtag(req, {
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
  }

  // --- GROUPS ---
  if (method === 'GET' && path === '/groups') {
    const access = getAccessibleGroupIds(account);
    const [allGroups, draftState] = await Promise.all([
      listAllGroups(db),
      getDraftStateSummary(db, account),
    ]);
    const groups = access === 'ALL' ? allGroups : allGroups.filter((g) => access.includes(g.id));
    return jsonWithEtag(req, { groups, draftState });
  }

  if (method === 'POST' && path === '/groups') {
    const adminDenied = requireAdmin(account);
    if (adminDenied) return adminDenied;
    const body = await readJsonBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const enabled = body.enabled !== false;

    if (!name || name.length > 60) {
      return jsonResponse({ error: 'Group name is required (max 60 characters)' }, { status: 400 });
    }

    const scheduleCheck = validateGroupSchedule({
      startDate: asScheduleString(body.startDate),
      stopDate: asScheduleString(body.stopDate),
      startTime: asScheduleString(body.startTime),
      stopTime: asScheduleString(body.stopTime),
      weekdays: asScheduleWeekdays(body.weekdays),
    });
    if (!scheduleCheck.valid) {
      return jsonResponse({ error: scheduleCheck.error }, { status: 400 });
    }

    const duplicate = await db.queryOne<{ id: string }>(
      'SELECT id FROM groups WHERE LOWER(name) = ?',
      [name.toLowerCase()]
    );
    if (duplicate) {
      return jsonResponse({ error: `Group "${name}" already exists` }, { status: 409 });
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
      await writeAuditLog(tx, account, 'group.create', 'Group', id, { name });
    });

    return jsonResponse(
      {
        group: await getGroupById(db, id),
        draftState: await getDraftStateSummary(db, account),
      },
      { status: 201 }
    );
  }

  const groupIdParam = matchSingleParam(path, '/groups/');
  if (groupIdParam && method === 'PATCH') {
    if (!canEditGroup(account, groupIdParam)) {
      return jsonResponse(
        { error: 'ADMIN or MANAGER role with MANAGE permission required to edit this group' },
        { status: 403 }
      );
    }
    const existing = await getGroupById(db, groupIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Group not found' }, { status: 404 });
    }

    const body = await readJsonBody(req);
    const nextName = typeof body.name === 'string' ? body.name.trim() : existing.name;
    if (!nextName || nextName.length > MAX_GROUP_NAME_LENGTH) {
      return jsonResponse({ error: 'Group name is required (max 60 characters)' }, { status: 400 });
    }

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await db.queryOne<{ id: string }>(
        'SELECT id FROM groups WHERE LOWER(name) = ? AND id != ?',
        [nextName.toLowerCase(), groupIdParam]
      );
      if (dup) {
        return jsonResponse({ error: `Group "${nextName}" already exists` }, { status: 409 });
      }
    }

    const scheduleCheck = validateGroupSchedule({
      startDate:
        body.startDate !== undefined ? asScheduleString(body.startDate) : existing.startDate,
      stopDate:
        body.stopDate !== undefined ? asScheduleString(body.stopDate) : existing.stopDate,
      startTime:
        body.startTime !== undefined ? asScheduleString(body.startTime) : existing.startTime,
      stopTime:
        body.stopTime !== undefined ? asScheduleString(body.stopTime) : existing.stopTime,
      weekdays:
        body.weekdays !== undefined ? asScheduleWeekdays(body.weekdays) : existing.weekdays,
    });
    if (!scheduleCheck.valid) {
      return jsonResponse({ error: scheduleCheck.error }, { status: 400 });
    }

    const nextDescription =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, MAX_GROUP_DESCRIPTION_LENGTH)
        : existing.description;
    const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : existing.enabled;

    const inversePatch: Record<string, unknown> = {};
    const forwardPatch: Record<string, unknown> = {};

    if (nextName !== existing.name) {
      inversePatch.name = existing.name;
      forwardPatch.name = nextName;
    }
    if (nextDescription !== existing.description) {
      inversePatch.description = existing.description;
      forwardPatch.description = nextDescription;
    }
    if (nextEnabled !== existing.enabled) {
      inversePatch.enabled = existing.enabled;
      forwardPatch.enabled = nextEnabled;
    }
    if (scheduleCheck.value.startDate !== existing.startDate) {
      inversePatch.startDate = existing.startDate;
      forwardPatch.startDate = scheduleCheck.value.startDate;
    }
    if (scheduleCheck.value.stopDate !== existing.stopDate) {
      inversePatch.stopDate = existing.stopDate;
      forwardPatch.stopDate = scheduleCheck.value.stopDate;
    }
    if (scheduleCheck.value.startTime !== existing.startTime) {
      inversePatch.startTime = existing.startTime;
      forwardPatch.startTime = scheduleCheck.value.startTime;
    }
    if (scheduleCheck.value.stopTime !== existing.stopTime) {
      inversePatch.stopTime = existing.stopTime;
      forwardPatch.stopTime = scheduleCheck.value.stopTime;
    }
    if (scheduleCheck.value.weekdays.join(',') !== existing.weekdays.join(',')) {
      inversePatch.weekdays = existing.weekdays;
      forwardPatch.weekdays = scheduleCheck.value.weekdays;
    }

    if (Object.keys(forwardPatch).length === 0) {
      return jsonResponse({
        group: existing,
        draftState: await getDraftStateSummary(db, account),
      });
    }

    const summary =
      nextEnabled !== existing.enabled && Object.keys(forwardPatch).length === 1
        ? `${nextEnabled ? 'Enabled' : 'Disabled'} group ${nextName}`
        : `Updated group ${nextName}`;

    await db.transaction(async (tx) => {
      await applyMutationOp(tx, { kind: 'group.patch', id: existing.id, patch: forwardPatch });
      await recordDraftAction(
        tx,
        account,
        'group.update',
        summary,
        { kind: 'group.patch', id: existing.id, patch: inversePatch },
        { kind: 'group.patch', id: existing.id, patch: forwardPatch }
      );
      await writeAuditLog(tx, account, 'group.update', 'Group', existing.id, {
        name: nextName,
        enabled: nextEnabled,
      });
    });

    return jsonResponse({
      group: await getGroupById(db, groupIdParam),
      draftState: await getDraftStateSummary(db, account),
    });
  }

  if (groupIdParam && method === 'DELETE') {
    const adminDenied = requireAdmin(account);
    if (adminDenied) return adminDenied;
    const existing = await getGroupById(db, groupIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Group not found' }, { status: 404 });
    }

    const [memberDevices, permRows] = await Promise.all([
      db.queryAll<{ id: string }>('SELECT id FROM devices WHERE group_id = ?', [groupIdParam]),
      db.queryAll<{ id: string; account_id: string; permission: PermissionLevel }>(
        'SELECT id, account_id, permission FROM group_permissions WHERE group_id = ?',
        [groupIdParam]
      ),
    ]);
    const restoreDeviceIds = memberDevices.map((d) => d.id);
    const restorePermissions: RestorableGroupPermission[] = permRows.map((p) => ({
      id: String(p.id),
      accountId: String(p.account_id),
      permission: String(p.permission) as PermissionLevel,
    }));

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
      await applyMutationOp(tx, { kind: 'group.delete', id: groupIdParam });
      await recordDraftAction(
        tx,
        account,
        'group.delete',
        `Deleted group ${existing.name}`,
        {
          kind: 'group.upsert',
          group: prevSnapshot,
          restoreDeviceIds,
          restorePermissions,
        },
        { kind: 'group.delete', id: groupIdParam },
        {
          entityKeys: [
            `group:${groupIdParam}`,
            ...restoreDeviceIds.map((dId) => `device:${dId}`),
          ],
          targetGroupIds: [groupIdParam],
        }
      );
      await writeAuditLog(tx, account, 'group.delete', 'Group', groupIdParam, {
        name: existing.name,
        unassignedDevices: restoreDeviceIds.length,
        restorablePermissions: restorePermissions.length,
      });
    });

    return jsonResponse({
      ok: true,
      draftState: await getDraftStateSummary(db, account),
    });
  }

  // --- DEVICES ---
  if (method === 'GET' && path === '/devices') {
    const access = getAccessibleGroupIds(account);
    const includeGroups = url.searchParams.get('includeGroups') === '1';
    const [allDevices, draftState, allGroups] = await Promise.all([
      listAllDevices(db),
      getDraftStateSummary(db, account),
      includeGroups ? listAllGroups(db) : Promise.resolve(null),
    ]);
    let devices =
      access === 'ALL'
        ? allDevices
        : allDevices.filter((d) => d.groupId !== null && access.includes(d.groupId));

    const groupFilter = url.searchParams.get('groupId');
    if (groupFilter === 'UNGROUPED') {
      devices = devices.filter((d) => d.groupId === null);
    } else if (groupFilter && groupFilter !== 'ALL') {
      devices = devices.filter((d) => d.groupId === groupFilter);
    }

    const statusFilter = url.searchParams.get('status');
    if (statusFilter === 'allowed') {
      devices = devices.filter((d) => d.enabled);
    } else if (statusFilter === 'blocked') {
      devices = devices.filter((d) => !d.enabled);
    }

    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    if (search) {
      devices = devices.filter(
        (d) =>
          d.name.toLowerCase().includes(search) ||
          d.mac.toLowerCase().includes(search) ||
          (d.groupName ?? 'ungrouped').toLowerCase().includes(search)
      );
    }

    if (includeGroups && allGroups) {
      const groups =
        access === 'ALL' ? allGroups : allGroups.filter((g) => access.includes(g.id));
      return jsonWithEtag(req, { devices, groups, draftState });
    }

    return jsonWithEtag(req, { devices, draftState });
  }

  if (method === 'POST' && path === '/devices/check-duplicate') {
    if (!canPublish(account)) {
      return jsonResponse(
        { error: 'MANAGE permission required to check device duplicates' },
        { status: 403 }
      );
    }
    const rl = await checkRateLimit(db, `rl:dup:${account.id}`, 60, 60);
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many duplicate check requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }
    const body = await readJsonBody(req);
    const excludeId =
      typeof body.excludeId === 'string' && body.excludeId.trim() ? body.excludeId.trim() : null;
    const rawMac = typeof body.mac === 'string' ? body.mac : '';
    const rawName = typeof body.name === 'string' ? body.name : '';

    const normalizedMac = normalizeMac(rawMac);
    const sanitizedName = sanitizeEthersName(rawName);

    const allDevices = normalizedMac || sanitizedName ? await listAllDevices(db) : [];

    let macMatch: {
      id: string;
      name: string;
      groupId: string | null;
      groupName: string | null;
    } | null = null;
    if (normalizedMac) {
      const found = allDevices.find(
        (d) => d.mac === normalizedMac && (!excludeId || d.id !== excludeId)
      );
      if (found) {
        macMatch = {
          id: found.id,
          name: found.name,
          groupId: found.groupId,
          groupName: found.groupName ?? null,
        };
      }
    }

    let nameMatch: {
      id: string;
      name: string;
      groupId: string | null;
      groupName: string | null;
    } | null = null;
    if (sanitizedName) {
      const lowerName = sanitizedName.toLowerCase();
      const found = allDevices.find(
        (d) => d.name.toLowerCase() === lowerName && (!excludeId || d.id !== excludeId)
      );
      if (found) {
        nameMatch = {
          id: found.id,
          name: found.name,
          groupId: found.groupId,
          groupName: found.groupName ?? null,
        };
      }
    }

    return jsonResponse({
      mac: formatDuplicateResult(account, macMatch, 'MAC available'),
      name: formatDuplicateResult(account, nameMatch, 'Name available'),
    });
  }

  if (method === 'POST' && path === '/devices/bulk-import') {
    const body = await readJsonBody(req);
    const text = typeof body.text === 'string' ? body.text : '';
    const groupId =
      typeof body.groupId === 'string' && body.groupId.trim() !== '' ? body.groupId.trim() : null;
    const enabled = body.enabled !== false;
    const dryRun = Boolean(body.dryRun);

    if (!text.trim()) {
      return jsonResponse(
        { error: 'Paste at least one "<MAC> <Name>" line to import' },
        { status: 400 }
      );
    }
    if (!canManageGroup(account, groupId)) {
      return jsonResponse(
        { error: 'MANAGE permission required for the target group' },
        { status: 403 }
      );
    }
    if (groupId && !(await getGroupById(db, groupId))) {
      return jsonResponse({ error: 'Target group does not exist' }, { status: 400 });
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
      return jsonResponse({
        importedCount: 0,
        skippedCount: report.length - validRows.length,
        report,
        draftState: await getDraftStateSummary(db, account),
      });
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
      await writeAuditLog(tx, account, 'device.bulk_import', 'Device', null, {
        importedCount: toInsert.length,
        skippedCount: report.length - toInsert.length,
        groupId,
      });
    });

    return jsonResponse(
      {
        importedCount: toInsert.length,
        skippedCount: report.length - toInsert.length,
        report,
        draftState: await getDraftStateSummary(db, account),
      },
      { status: 201 }
    );
  }

  if (method === 'POST' && path === '/devices') {
    const body = await readJsonBody(req);
    const mac = normalizeMac(typeof body.mac === 'string' ? body.mac : '');
    const name = sanitizeEthersName(typeof body.name === 'string' ? body.name : '');
    const enabled = body.enabled !== false;
    const groupId =
      typeof body.groupId === 'string' && body.groupId.trim() !== '' ? body.groupId.trim() : null;

    if (!mac) {
      return jsonResponse(
        { error: 'Valid MAC address is required (AA:BB:CC:DD:EE:FF)' },
        { status: 400 }
      );
    }
    if (!name) {
      return jsonResponse({ error: 'Valid ethers device name is required' }, { status: 400 });
    }
    if (!canManageGroup(account, groupId)) {
      return jsonResponse(
        {
          error: groupId
            ? 'MANAGE permission required for the target group'
            : 'Only ADMIN accounts can create Ungrouped devices',
        },
        { status: 403 }
      );
    }
    if (groupId && !(await getGroupById(db, groupId))) {
      return jsonResponse({ error: 'Selected group does not exist' }, { status: 400 });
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
      return jsonResponse({ error: `MAC ${formatted.message}` }, { status: 409 });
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
      return jsonResponse({ error: `Name ${formatted.message}` }, { status: 409 });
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
      await writeAuditLog(tx, account, 'device.create', 'Device', id, {
        name,
        mac,
        groupId,
        enabled,
      });
    });

    return jsonResponse(
      {
        device: await getDeviceById(db, id),
        draftState: await getDraftStateSummary(db, account),
      },
      { status: 201 }
    );
  }

  const deviceIdParam = matchSingleParam(path, '/devices/');
  if (deviceIdParam && method === 'PATCH') {
    const existing = await getDeviceById(db, deviceIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Device not found' }, { status: 404 });
    }
    if (!canManageGroup(account, existing.groupId)) {
      return jsonResponse(
        { error: 'MANAGE permission required for this device' },
        { status: 403 }
      );
    }

    const body = await readJsonBody(req);
    const nextMac = body.mac !== undefined ? normalizeMac(String(body.mac)) : existing.mac;
    if (!nextMac) {
      return jsonResponse({ error: 'Invalid MAC address' }, { status: 400 });
    }

    const nextName =
      body.name !== undefined ? sanitizeEthersName(String(body.name)) : existing.name;
    if (!nextName) {
      return jsonResponse({ error: 'Invalid ethers device name' }, { status: 400 });
    }

    const nextGroupId =
      body.groupId !== undefined
        ? body.groupId === null || body.groupId === ''
          ? null
          : String(body.groupId)
        : existing.groupId;

    if (!canManageGroup(account, nextGroupId)) {
      return jsonResponse(
        { error: 'MANAGE permission required for the target group' },
        { status: 403 }
      );
    }
    if (nextGroupId && !(await getGroupById(db, nextGroupId))) {
      return jsonResponse({ error: 'Target group does not exist' }, { status: 400 });
    }

    if (nextMac !== existing.mac) {
      const dupMac = await db.queryOne<{ id: string }>(
        'SELECT id FROM devices WHERE mac = ? AND id != ?',
        [nextMac, deviceIdParam]
      );
      if (dupMac) {
        return jsonResponse({ error: 'MAC address already exists' }, { status: 409 });
      }
    }
    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dupName = await db.queryOne<{ id: string }>(
        'SELECT id FROM devices WHERE LOWER(name) = LOWER(?) AND id != ?',
        [nextName, deviceIdParam]
      );
      if (dupName) {
        return jsonResponse({ error: 'Device name already exists' }, { status: 409 });
      }
    }

    const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : existing.enabled;

    const inversePatch: Record<string, unknown> = {};
    const forwardPatch: Record<string, unknown> = {};

    if (nextMac !== existing.mac) {
      inversePatch.mac = existing.mac;
      forwardPatch.mac = nextMac;
    }
    if (nextName !== existing.name) {
      inversePatch.name = existing.name;
      forwardPatch.name = nextName;
    }
    if (nextEnabled !== existing.enabled) {
      inversePatch.enabled = existing.enabled;
      forwardPatch.enabled = nextEnabled;
    }
    if (nextGroupId !== existing.groupId) {
      inversePatch.groupId = existing.groupId;
      forwardPatch.groupId = nextGroupId;
    }

    if (Object.keys(forwardPatch).length === 0) {
      return jsonResponse({
        device: existing,
        draftState: await getDraftStateSummary(db, account),
      });
    }

    const summary =
      nextEnabled !== existing.enabled && Object.keys(forwardPatch).length === 1
        ? `${nextEnabled ? 'Allowed' : 'Blocked'} ${nextName}`
        : `Updated device ${nextName}`;

    const targetGroupIds = [...new Set([existing.groupId ?? 'UNGROUPED', nextGroupId ?? 'UNGROUPED'])];

    await db.transaction(async (tx) => {
      await applyMutationOp(tx, { kind: 'device.patch', id: existing.id, patch: forwardPatch });
      await recordDraftAction(
        tx,
        account,
        nextEnabled !== existing.enabled && Object.keys(forwardPatch).length === 1
          ? 'device.toggle'
          : 'device.update',
        summary,
        { kind: 'device.patch', id: existing.id, patch: inversePatch },
        { kind: 'device.patch', id: existing.id, patch: forwardPatch },
        { entityKeys: [`device:${existing.id}`], targetGroupIds }
      );
      await writeAuditLog(tx, account, 'device.update', 'Device', existing.id, {
        name: nextName,
        mac: nextMac,
        enabled: nextEnabled,
        groupId: nextGroupId,
      });
    });

    return jsonResponse({
      device: await getDeviceById(db, deviceIdParam),
      draftState: await getDraftStateSummary(db, account),
    });
  }

  if (deviceIdParam && method === 'DELETE') {
    const existing = await getDeviceById(db, deviceIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Device not found' }, { status: 404 });
    }
    if (!canManageGroup(account, existing.groupId)) {
      return jsonResponse(
        { error: 'MANAGE permission required to remove this device' },
        { status: 403 }
      );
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
      await applyMutationOp(tx, { kind: 'device.delete', id: deviceIdParam });
      await recordDraftAction(
        tx,
        account,
        'device.delete',
        `Removed device ${existing.name}`,
        { kind: 'device.upsert', device: prevDevice },
        { kind: 'device.delete', id: deviceIdParam }
      );
      await writeAuditLog(tx, account, 'device.delete', 'Device', deviceIdParam, {
        name: existing.name,
        mac: existing.mac,
      });
    });

    return jsonResponse({
      ok: true,
      draftState: await getDraftStateSummary(db, account),
    });
  }

  // --- DRAFT, UNDO/REDO, PREVIEW, VERSIONS & PUBLISH ---
  if (method === 'GET' && path === '/config/preview') {
    if (!canViewConfigPreview(account)) {
      return jsonResponse({ error: 'ADMIN role required' }, { status: 403 });
    }
    const [preview, draftState] = await Promise.all([
      getConfigPreview(db),
      getDraftStateSummary(db, account),
    ]);
    return jsonWithEtag(req, { ...preview, draftState });
  }

  if (method === 'GET' && path === '/config/draft-actions') {
    const [actions, draftState] = await Promise.all([
      listVisibleDraftActions(db, account),
      getDraftStateSummary(db, account),
    ]);
    return jsonWithEtag(req, { actions, draftState });
  }

  if (method === 'GET' && path === '/config/versions') {
    if (!canViewConfigPreview(account)) {
      return jsonResponse({ error: 'ADMIN role required' }, { status: 403 });
    }
    const versions = await listPublishedConfigVersions(db);
    return jsonWithEtag(req, { versions });
  }

  if (method === 'GET' && path.startsWith('/config/versions/')) {
    if (!canViewConfigPreview(account)) {
      return jsonResponse({ error: 'ADMIN role required' }, { status: 403 });
    }
    const versionParam = matchSingleParam(path, '/config/versions/');
    if (versionParam) {
      const verNum = Number(versionParam);
      if (!Number.isInteger(verNum) || verNum <= 0 || verNum > MAX_INT32) {
        return jsonResponse({ error: 'Invalid config version' }, { status: 400 });
      }
      const found = await getPublishedConfigByVersion(db, verNum);
      if (!found) {
        return jsonResponse({ error: `Config v${verNum} not found` }, { status: 404 });
      }
      return jsonWithEtag(
        req,
        {
          version: {
            id: found.id,
            version: found.version,
            hash: found.hash,
            firewallText: found.firewallText,
            ethersText: found.ethersText,
            publishedById: found.publishedById,
            publishedByName: found.publishedByName,
            publishedByLabel: found.publishedByLabel,
            restorable: found.restorable,
            restoredFromVersion: found.restoredFromVersion,
            createdAt: found.createdAt,
          },
        },
        { cacheControl: 'private, max-age=3600, immutable' }
      );
    }
  }

  if (method === 'POST' && path.startsWith('/config/versions/') && path.endsWith('/apply')) {
    const adminDenied = requireAdmin(account);
    if (adminDenied) return adminDenied;
    const rawVersion = path.slice('/config/versions/'.length, -'/apply'.length);
    const verNum = Number(rawVersion);
    if (!Number.isInteger(verNum) || verNum <= 0 || verNum > MAX_INT32) {
      return jsonResponse({ error: 'Invalid config version' }, { status: 400 });
    }
    const result = await applyPublishedConfigVersion(db, account, verNum);
    return jsonResponse(result);
  }

  if (method === 'POST' && path === '/config/undo') {
    const result = await undoDraftAction(db, account);
    if (!result) {
      return jsonResponse({ error: 'Nothing to undo' }, { status: 400 });
    }
    return jsonResponse(result);
  }

  if (method === 'POST' && path === '/config/redo') {
    const result = await redoDraftAction(db, account);
    if (!result) {
      return jsonResponse({ error: 'Nothing to redo' }, { status: 400 });
    }
    return jsonResponse(result);
  }

  if (method === 'POST' && path === '/config/publish') {
    if (!canPublish(account)) {
      return jsonResponse(
        { error: 'MANAGE permission or ADMIN role required to publish' },
        { status: 403 }
      );
    }
    const result = await publishDraftConfig(db, account);
    return jsonResponse(result);
  }

  // =========================================================================
  // ADMIN ROUTES
  // =========================================================================

  if (path.startsWith('/admin/')) {
    const adminDenied = requireAdmin(account);
    if (adminDenied) return adminDenied;
  }

  if (method === 'GET' && path === '/admin/accounts') {
    const [accounts, groups] = await Promise.all([listAllAccounts(db), listAllGroups(db)]);
    return jsonWithEtag(req, { accounts, groups });
  }

  if (method === 'POST' && path === '/admin/accounts') {
    const body = await readJsonBody(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const role: AccountRole = isValidAccountRole(body.role) ? body.role : 'MEMBER';
    const permissions =
      body.permissions === undefined ? [] : validatePermissionsArray(body.permissions);
    if (permissions === null) {
      return jsonResponse({ error: 'Invalid permissions payload' }, { status: 400 });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'A valid Gmail / email address is required' }, { status: 400 });
    }

    const existing = await getAccountByEmail(db, email);
    if (existing) {
      return jsonResponse({ error: `Account "${email}" is already invited` }, { status: 409 });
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

      if (role !== 'ADMIN') {
        await syncMemberGroupPermissions(tx, id, permissions);
      }

      await writeAuditLog(tx, account, 'account.invite', 'Account', id, {
        email,
        role,
        permissionCount: role !== 'ADMIN' ? permissions.length : 0,
      });
    });

    return jsonResponse({ account: await getAccountWithPermissions(db, id) }, { status: 201 });
  }

  const accountIdParam = matchSingleParam(path, '/admin/accounts/');
  if (accountIdParam && method === 'PATCH') {
    const existing = await getAccountWithPermissions(db, accountIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Account not found' }, { status: 404 });
    }

    const body = await readJsonBody(req);
    const nextRole: AccountRole = isValidAccountRole(body.role) ? body.role : existing.role;
    const nextStatus: AccountStatus =
      body.status === 'ACTIVE' || body.status === 'DISABLED' ? body.status : existing.status;
    const nextName =
      typeof body.name === 'string' && body.name.trim() ? body.name.trim() : existing.name;
    const validatedPerms =
      body.permissions === undefined ? undefined : validatePermissionsArray(body.permissions);
    if (validatedPerms === null) {
      return jsonResponse({ error: 'Invalid permissions payload' }, { status: 400 });
    }

    if (
      existing.role === 'ADMIN' &&
      existing.status === 'ACTIVE' &&
      (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE')
    ) {
      const guardErr = await ensureAnotherActiveAdminExists(
        db,
        'Cannot remove or disable the last active ADMIN account'
      );
      if (guardErr) return guardErr;
    }

    const shouldBumpTokenVersion =
      nextStatus === 'DISABLED' || nextRole !== existing.role;

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE accounts
         SET name = ?, role = ?, status = ?, token_version = CASE WHEN ? THEN COALESCE(token_version, 1) + 1 ELSE COALESCE(token_version, 1) END, updated_at = ?
         WHERE id = ?`,
        [nextName, nextRole, nextStatus, tx.bool(shouldBumpTokenVersion), new Date().toISOString(), accountIdParam]
      );

      if (validatedPerms !== undefined) {
        await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [accountIdParam]);
        if (nextRole !== 'ADMIN') {
          await syncMemberGroupPermissions(tx, accountIdParam, validatedPerms);
        }
      } else if (nextRole === 'ADMIN' && existing.role !== 'ADMIN') {
        await tx.execute('DELETE FROM group_permissions WHERE account_id = ?', [accountIdParam]);
      }

      await writeAuditLog(tx, account, 'account.update', 'Account', accountIdParam, {
        email: existing.email,
        role: nextRole,
        status: nextStatus,
      });
    });

    return jsonResponse({ account: await getAccountWithPermissions(db, accountIdParam) });
  }

  if (accountIdParam && method === 'DELETE') {
    if (accountIdParam === account.id) {
      return jsonResponse(
        { error: 'You cannot delete your own active account' },
        { status: 400 }
      );
    }

    const existing = await getAccountWithPermissions(db, accountIdParam);
    if (!existing) {
      return jsonResponse({ error: 'Account not found' }, { status: 404 });
    }

    // Enforce the last-active-ADMIN guard on DELETE as well as PATCH
    if (existing.role === 'ADMIN' && existing.status === 'ACTIVE') {
      const guardErr = await ensureAnotherActiveAdminExists(
        db,
        'Cannot delete the last active ADMIN account'
      );
      if (guardErr) return guardErr;
    }

    await deleteAccountPreservingHistory(db, account, existing);
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && path === '/admin/settings') {
    const [settings, draftState] = await Promise.all([
      getRouterSettings(db),
      getDraftStateSummary(db, account),
    ]);
    return jsonWithEtag(req, { settings, draftState });
  }

  if (method === 'PATCH' && path === '/admin/settings') {
    const prev = await getRouterSettings(db);
    const body = await readJsonBody(req);

    const nextTemplate =
      typeof body.baseFirewallTemplate === 'string'
        ? body.baseFirewallTemplate
        : prev.baseFirewallTemplate;
    const nextAllowAll =
      typeof body.allowAllMode === 'boolean' ? body.allowAllMode : prev.allowAllMode;

    if (!nextTemplate.trim() || !nextTemplate.includes('config ') || nextTemplate.length > MAX_TEMPLATE_LENGTH) {
      return jsonResponse(
        { error: 'Base Firewall Template must contain valid OpenWrt UCI directives (max 64KB)' },
        { status: 400 }
      );
    }

    const inversePatch: { baseFirewallTemplate?: string; allowAllMode?: boolean } = {};
    const forwardPatch: { baseFirewallTemplate?: string; allowAllMode?: boolean } = {};

    if (nextTemplate !== prev.baseFirewallTemplate) {
      inversePatch.baseFirewallTemplate = prev.baseFirewallTemplate;
      forwardPatch.baseFirewallTemplate = nextTemplate;
    }
    if (nextAllowAll !== prev.allowAllMode) {
      inversePatch.allowAllMode = prev.allowAllMode;
      forwardPatch.allowAllMode = nextAllowAll;
    }

    if (Object.keys(forwardPatch).length === 0) {
      return jsonResponse({
        settings: prev,
        draftState: await getDraftStateSummary(db, account),
      });
    }

    const summary =
      forwardPatch.allowAllMode !== undefined && forwardPatch.baseFirewallTemplate === undefined
        ? `${nextAllowAll ? 'Enabled' : 'Disabled'} Allow All Mode`
        : forwardPatch.baseFirewallTemplate !== undefined && forwardPatch.allowAllMode === undefined
          ? 'Updated Base Firewall Template'
          : 'Updated Router Settings';

    await db.transaction(async (tx) => {
      await applyMutationOp(tx, {
        kind: 'settings.patch',
        patch: forwardPatch,
      });
      await recordDraftAction(
        tx,
        account,
        'settings.update',
        summary,
        {
          kind: 'settings.patch',
          patch: inversePatch,
        },
        {
          kind: 'settings.patch',
          patch: forwardPatch,
        }
      );
      await writeAuditLog(tx, account, 'settings.update', 'RouterSettings', '1', {
        allowAllMode: nextAllowAll,
        templateChanged: nextTemplate !== prev.baseFirewallTemplate,
      });
    });

    return jsonResponse({
      settings: await getRouterSettings(db),
      draftState: await getDraftStateSummary(db, account),
    });
  }

  if (method === 'GET' && path === '/admin/logs') {
    const rawLimit = Number(url.searchParams.get('limit') ?? 10);
    const rawOffset = Number(url.searchParams.get('offset') ?? 0);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 10;
    const offset = Number.isFinite(rawOffset) ? rawOffset : 0;
    const targetType = url.searchParams.get('targetType') ?? 'ALL';
    const search = url.searchParams.get('search') ?? '';
    return jsonWithEtag(req, await listAuditLogs(db, { limit, offset, targetType, search }));
  }

  if (method === 'GET' && path === '/admin/router') {
    const rawLimit = Number(url.searchParams.get('limit') ?? 10);
    const rawOffset = Number(url.searchParams.get('offset') ?? 0);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 10;
    const offset = Number.isFinite(rawOffset) ? rawOffset : 0;
    const [heartbeat, syncPage, latestPublished] = await Promise.all([
      getLatestHeartbeat(db),
      listSyncLogsPage(db, { limit, offset }),
      getLatestPublishedMeta(db),
    ]);
    return jsonWithEtag(req, {
      heartbeat,
      syncLogs: syncPage.items,
      syncTotal: syncPage.total,
      latestPublished,
    });
  }

  if (method === 'POST' && path === '/admin/router/simulate-sync') {
    const rawLimit = Number(url.searchParams.get('limit') ?? 10);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 10;
    const latest = await getLatestPublishedMeta(db);
    if (!latest) {
      return jsonResponse({ error: 'No Published Config available yet' }, { status: 400 });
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

    await writeAuditLog(db, account, 'router.sync_applied', 'RouterSyncLog', null, {
      version: latest.version,
      status: 'applied',
    });

    const [heartbeat, syncPage, draftState] = await Promise.all([
      getLatestHeartbeat(db),
      listSyncLogsPage(db, { limit, offset: 0 }),
      getDraftStateSummary(db, account),
    ]);

    return jsonResponse({
      heartbeat,
      syncLogs: syncPage.items,
      syncTotal: syncPage.total,
      latestPublished: latest,
      draftState,
    });
  }

  return jsonResponse({ error: 'API route not found' }, { status: 404 });
}
