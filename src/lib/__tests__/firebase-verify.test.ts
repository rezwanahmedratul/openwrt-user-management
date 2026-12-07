import { expect, test } from 'bun:test';
import crypto from 'node:crypto';
import {
  verifyFirebaseIdToken,
  verifyFirebaseIdTokenDetailed,
} from '../../server/firebase-verify';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const PROJECT_ID = 'REDACTED_FIREBASE_PROJECT_ID';
const KID = 'test-key-1';

function mintJwt(
  payloadOverrides: Record<string, unknown> = {},
  headerOverrides: Record<string, unknown> = {},
  tamperSignature = false
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: KID, ...headerOverrides };
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    auth_time: now - 10,
    iat: now - 10,
    exp: now + 3600,
    sub: 'firebase-uid-123',
    email: 'admin@example.com',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
    name: 'OpenWrt Admin',
    picture: 'https://lh3.googleusercontent.com/avatar',
    ...payloadOverrides,
  };

  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey);
  if (tamperSignature) {
    sig[0] ^= 0xff;
  }
  return `${h}.${p}.${sig.toString('base64url')}`;
}

test('verifyFirebaseIdToken accepts valid RS256 Firebase token and extracts claims', async () => {
  const token = mintJwt();
  const verified = await verifyFirebaseIdToken(token, {
    projectId: PROJECT_ID,
    certsOverride: { [KID]: publicKeyPem },
  });
  expect(verified).toBeTruthy();
  if (!verified) throw new Error('Expected verified token');
  expect(verified.uid).toBe('firebase-uid-123');
  expect(verified.email).toBe('admin@example.com');
  expect(verified.emailVerified).toBe(true);
  expect(verified.name).toBe('OpenWrt Admin');
});

test('verifyFirebaseIdToken rejects tampered signature, wrong audience, wrong issuer, expired token, and unverified email', async () => {
  const opts = { projectId: PROJECT_ID, certsOverride: { [KID]: publicKeyPem } };

  expect(await verifyFirebaseIdToken(mintJwt({}, {}, true), opts)).toBe(null);
  expect(await verifyFirebaseIdToken(mintJwt({ aud: 'other-project' }), opts)).toBe(null);
  expect(await verifyFirebaseIdToken(mintJwt({ iss: 'https://securetoken.google.com/other' }), opts)).toBe(null);
  expect(await verifyFirebaseIdToken(mintJwt({ exp: Math.floor(Date.now() / 1000) - 300 }), opts)).toBe(null);
  expect(await verifyFirebaseIdToken(mintJwt({ email_verified: false }), opts)).toBe(null);
  expect(await verifyFirebaseIdToken(mintJwt({}, { alg: 'none' }), opts)).toBe(null);

  const mismatch = await verifyFirebaseIdTokenDetailed(mintJwt({ aud: 'client-proj' }), opts);
  expect(mismatch.ok).toBe(false);
  if (!mismatch.ok) {
    expect(mismatch.code).toBe('project_mismatch');
    expect(mismatch.reason).toMatch(/client-proj/);
    expect(mismatch.reason).toMatch(/REDACTED_FIREBASE_PROJECT_ID/);
  }
});
