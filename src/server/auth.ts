import crypto from 'node:crypto';
import type { Account } from '../lib/types.js';
import { getAccountByEmail, getAccountWithPermissions } from './account-store.js';
import type { DbQueryClient } from './db.js';
import { verifyFirebaseIdToken } from './firebase-verify.js';

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (isProduction) {
    throw new Error(
      'SESSION_SECRET must be configured with at least 16 characters in production.'
    );
  }
  return EPHEMERAL_SESSION_KEY;
}

export const SESSION_COOKIE_NAME = 'owrt_session';
export const WEB_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const MOBILE_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
export const MOBILE_PKCE_CODE_TTL_SECONDS = 60;

export interface SessionPayload {
  accountId: string;
  tv: number;
  exp: number;
}

export interface MobilePkceCodePayload {
  purpose: 'mobile_pkce';
  accountId: string;
  tv: number;
  challenge: string;
  exp: number;
}

const PKCE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;
const PKCE_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
const MOBILE_PKCE_PREFIX = 'mpkce.';

export function isValidPkceChallenge(challenge: string): boolean {
  return PKCE_CHALLENGE_RE.test(challenge);
}

export function isValidPkceVerifier(verifier: string): boolean {
  return PKCE_VERIFIER_RE.test(verifier);
}

export function computePkceS256Challenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function signSessionTokenWithExpiry(
  accountId: string,
  tokenVersion = 1,
  ttlSeconds = WEB_SESSION_TTL_SECONDS
): { token: string; expiresAt: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: SessionPayload = {
    accountId,
    tv: tokenVersion,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    exp,
  };
}

export function signSessionToken(
  accountId: string,
  tokenVersion = 1,
  ttlSeconds = WEB_SESSION_TTL_SECONDS
): string {
  return signSessionTokenWithExpiry(accountId, tokenVersion, ttlSeconds).token;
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
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload & {
      purpose?: unknown;
    };
    if (parsed.purpose !== undefined) return null;
    if (!parsed.accountId || typeof parsed.exp !== 'number' || typeof parsed.tv !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signMobilePkceCode(
  accountId: string,
  tokenVersion: number,
  challenge: string,
  ttlSeconds = MOBILE_PKCE_CODE_TTL_SECONDS
): string {
  const payload: MobilePkceCodePayload = {
    purpose: 'mobile_pkce',
    accountId,
    tv: tokenVersion,
    challenge,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`mobile_pkce:${encoded}`)
    .digest('base64url');
  return `${MOBILE_PKCE_PREFIX}${encoded}.${sig}`;
}

export function verifyMobilePkceCode(code: string, verifier: string): MobilePkceCodePayload | null {
  if (!code.startsWith(MOBILE_PKCE_PREFIX)) return null;
  if (!isValidPkceVerifier(verifier)) return null;

  const body = code.slice(MOBILE_PKCE_PREFIX.length);
  const parts = body.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`mobile_pkce:${encoded}`)
    .digest('base64url');

  const sigA = Buffer.from(providedSig, 'utf8');
  const sigB = Buffer.from(expectedSig, 'utf8');
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as MobilePkceCodePayload;
    if (
      parsed.purpose !== 'mobile_pkce' ||
      !parsed.accountId ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.challenge !== 'string' ||
      !isValidPkceChallenge(parsed.challenge)
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;

    const computedChallenge = computePkceS256Challenge(verifier);
    const chA = Buffer.from(computedChallenge, 'utf8');
    const chB = Buffer.from(parsed.challenge, 'utf8');
    if (chA.length !== chB.length || !crypto.timingSafeEqual(chA, chB)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function buildSessionCookieHeader(token: string): string {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=604800',
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(): string {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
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
      if ((account.tokenVersion ?? 1) !== payload.tv) return null;
      return { account, viaCookie: false };
    }

    // 2. Check Firebase ID token (3 segments RS256 JWT) for mobile & API clients
    if (bearer.split('.').length === 3) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (!verified) return null;
      const account = await getAccountByEmail(db, verified.email);
      if (!account || account.status !== 'ACTIVE') return null;
      if (account.firebaseUid && account.firebaseUid !== verified.uid) return null;
      return { account, viaCookie: false };
    }

    return null;
  }

  const cookies = parseCookies(req.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const payload = verifySessionToken(cookieToken);
    if (!payload) return null;
    const account = await getAccountWithPermissions(db, payload.accountId);
    if (!account || account.status !== 'ACTIVE') return null;
    if ((account.tokenVersion ?? 1) !== payload.tv) return null;
    return { account, viaCookie: true };
  }

  return null;
}

/**
 * Verifies CSRF protection when authenticating via cookie on mutating requests.
 */
export function verifyCsrfForCookieAuth(req: Request): boolean {
  const host =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    (() => {
      try {
        return new URL(req.url).host;
      } catch {
        return null;
      }
    })();

  const origin = req.headers.get('origin');
  if (origin) {
    if (!host) return false;
    try {
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  } else {
    const referer = req.headers.get('referer');
    if (referer && host) {
      try {
        if (new URL(referer).host !== host) return false;
      } catch {
        return false;
      }
    }
  }

  if (req.headers.get('x-requested-with') === 'OpenWrtAccessManager') {
    return true;
  }

  return Boolean(origin && host);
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
      error: 'Router authentication is not configured',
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
