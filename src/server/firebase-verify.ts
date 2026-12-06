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
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    DEFAULT_FIREBASE_PROJECT_ID
  );
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { method: 'GET' });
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

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256 JWT) against
 * Google's public X.509 certificates and enforces aud, iss, exp, iat, sub, and email_verified.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  options: VerifyOptions = {}
): Promise<VerifiedFirebaseToken | null> {
  if (!idToken || typeof idToken !== 'string') return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const projectId = options.projectId ?? getFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const clockSkew = 60;

  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== 'string' || payload.sub.trim() === '' || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= now - clockSkew) return null;
  if (typeof payload.iat !== 'number' || payload.iat > now + clockSkew) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > now + clockSkew) return null;

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (!email || !emailVerified) return null;

  const certs = options.certsOverride ?? (await fetchGooglePublicCerts());
  const publicKeyPem = certs[header.kid];
  if (!publicKeyPem) return null;

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');

  try {
    const valid = crypto.verify('RSA-SHA256', signingInput, publicKeyPem, signature);
    if (!valid) return null;
  } catch {
    return null;
  }

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : null,
    picture:
      typeof payload.picture === 'string' && payload.picture.startsWith('https://')
        ? payload.picture
        : null,
  };
}
