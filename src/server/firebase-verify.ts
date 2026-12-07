import crypto from 'node:crypto';

export const DEFAULT_FIREBASE_PROJECT_ID = 'REDACTED_FIREBASE_PROJECT_ID';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

export function getFirebaseProjectId(): string {
  const configured =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (configured) return configured;

  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (isProduction) {
    throw new Error(
      'FIREBASE_PROJECT_ID (or VITE_FIREBASE_PROJECT_ID) must be configured in production.'
    );
  }
  return DEFAULT_FIREBASE_PROJECT_ID;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;

  certCache = {
    certs,
    expiresAt: now + Math.max(ttlMs - 30_000, 60_000),
  };

  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface VerifyOptions {
  projectId?: string;
  certsOverride?: Record<string, string>;
  nowSeconds?: number;
}

export type VerifyFirebaseResult =
  | { ok: true; token: VerifiedFirebaseToken }
  | { ok: false; code: string; reason: string };

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256 JWT) against
 * Google's public X.509 certificates and returns structured failure diagnostics.
 */
export async function verifyFirebaseIdTokenDetailed(
  idToken: string,
  options: VerifyOptions = {}
): Promise<VerifyFirebaseResult> {
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, code: 'missing_token', reason: 'Missing Firebase ID token.' };
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'malformed_jwt', reason: 'Malformed Firebase ID token.' };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);

  if (!header || !payload) {
    return { ok: false, code: 'invalid_json', reason: 'Unable to decode Firebase ID token.' };
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return {
      ok: false,
      code: 'invalid_header',
      reason: 'Invalid Firebase ID token algorithm or missing key ID.',
    };
  }

  const projectId = options.projectId ?? getFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const clockSkew = 120;

  if (payload.aud !== projectId) {
    return {
      ok: false,
      code: 'project_mismatch',
      reason: `Firebase project mismatch: client token is for "${String(payload.aud ?? 'unknown')}", but server expects "${projectId}". Make sure FIREBASE_PROJECT_ID and VITE_FIREBASE_PROJECT_ID match in Vercel and redeploy.`,
    };
  }
  if (payload.iss !== expectedIssuer) {
    return {
      ok: false,
      code: 'issuer_mismatch',
      reason: `Invalid Firebase token issuer "${String(payload.iss ?? 'unknown')}".`,
    };
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim() === '' || payload.sub.length > 128) {
    return { ok: false, code: 'invalid_sub', reason: 'Invalid Firebase user subject.' };
  }
  if (typeof payload.exp !== 'number' || payload.exp <= now - clockSkew) {
    return {
      ok: false,
      code: 'token_expired',
      reason: 'Firebase ID token has expired. Please sign in again.',
    };
  }
  if (typeof payload.iat !== 'number' || payload.iat > now + clockSkew) {
    return {
      ok: false,
      code: 'invalid_iat',
      reason: 'Firebase ID token issued-at timestamp is invalid.',
    };
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > now + clockSkew) {
    return {
      ok: false,
      code: 'invalid_auth_time',
      reason: 'Firebase auth_time timestamp is invalid.',
    };
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (!email || !emailVerified) {
    return {
      ok: false,
      code: 'unverified_email',
      reason: 'Your Google account must have a verified email address.',
    };
  }

  const firebaseClaim = payload.firebase as { sign_in_provider?: unknown } | undefined;
  if (firebaseClaim?.sign_in_provider !== 'google.com') {
    return {
      ok: false,
      code: 'unsupported_provider',
      reason: 'Only Google sign-in tokens are accepted.',
    };
  }

  let certs = options.certsOverride ?? (await fetchGooglePublicCerts(false));
  let publicKeyPem = certs[header.kid];
  if (!publicKeyPem && !options.certsOverride) {
    certs = await fetchGooglePublicCerts(true);
    publicKeyPem = certs[header.kid];
  }
  if (!publicKeyPem) {
    return {
      ok: false,
      code: 'unknown_kid',
      reason: `Unable to find Google signing certificate for key "${header.kid}".`,
    };
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');

  try {
    const valid = crypto.verify('RSA-SHA256', signingInput, publicKeyPem, signature);
    if (!valid) {
      return {
        ok: false,
        code: 'invalid_signature',
        reason: 'Firebase ID token signature verification failed.',
      };
    }
  } catch {
    return {
      ok: false,
      code: 'verify_error',
      reason: 'Firebase ID token signature verification failed.',
    };
  }

  return {
    ok: true,
    token: {
      uid: payload.sub,
      email,
      emailVerified,
      name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : null,
      picture:
        typeof payload.picture === 'string' && payload.picture.startsWith('https://')
          ? payload.picture
          : null,
    },
  };
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256 JWT) against
 * Google's public X.509 certificates and enforces aud, iss, exp, iat, sub, and email_verified.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  options: VerifyOptions = {}
): Promise<VerifiedFirebaseToken | null> {
  const result = await verifyFirebaseIdTokenDetailed(idToken, options);
  return result.ok ? result.token : null;
}
