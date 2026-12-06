import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { Account } from '../lib/types.js';
import { type DbQueryClient, getAccountByEmail, getAccountWithPermissions } from './db.js';
import { verifyFirebaseIdToken } from './firebase-verify.js';

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_SESSION_KEY;
}

export const SESSION_COOKIE_NAME = 'owrt_session';

export interface SessionPayload {
  accountId: string;
  exp: number;
}

export function signSessionToken(accountId: string, ttlSeconds = 60 * 60 * 24 * 7): string {
  const payload: SessionPayload = {
    accountId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.accountId || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, token: string): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    'Max-Age=604800',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function resolveAuthenticatedAccount(
  db: DbQueryClient,
  req: Request
): Promise<{ account: Account; viaCookie: boolean } | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    // 1. Check server-signed HMAC session token (2 segments)
    const payload = verifySessionToken(bearer);
    if (payload) {
      const account = await getAccountWithPermissions(db, payload.accountId);
      if (!account || account.status !== 'ACTIVE') return null;
      return { account, viaCookie: false };
    }

    // 2. Check Firebase ID token (3 segments RS256 JWT) for mobile & API clients
    if (bearer.split('.').length === 3) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (!verified) return null;
      const account = await getAccountByEmail(db, verified.email);
      if (!account || account.status !== 'ACTIVE') return null;
      return { account, viaCookie: false };
    }

    return null;
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (cookieToken) {
    const payload = verifySessionToken(cookieToken);
    if (!payload) return null;
    const account = await getAccountWithPermissions(db, payload.accountId);
    if (!account || account.status !== 'ACTIVE') return null;
    return { account, viaCookie: true };
  }

  return null;
}

/**
 * Verifies CSRF protection when authenticating via cookie on mutating requests.
 */
export function verifyCsrfForCookieAuth(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'OpenWrtAccessManager') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

/**
 * Constant-time verification of Authorization: Bearer <ROUTER_SECRET>
 */
export function verifyRouterSecret(req: Request): { ok: boolean; status: number; error?: string } {
  const configured = process.env.ROUTER_SECRET?.trim();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      error: 'ROUTER_SECRET is not configured on the server',
    };
  }
  const provided = extractBearerToken(req);
  if (!provided) {
    return { ok: false, status: 401, error: 'Missing router bearer token' };
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 403, error: 'Invalid router bearer token' };
  }
  return { ok: true, status: 200 };
}
