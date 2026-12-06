import test from 'node:test';
import assert from 'node:assert/strict';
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
    email: 'internetopenwrt@gmail.com',
    email_verified: true,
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
  assert.ok(verified);
  assert.equal(verified.uid, 'firebase-uid-123');
  assert.equal(verified.email, 'internetopenwrt@gmail.com');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.name, 'OpenWrt Admin');
});

test('verifyFirebaseIdToken rejects tampered signature, wrong audience, wrong issuer, expired token, and unverified email', async () => {
  const opts = { projectId: PROJECT_ID, certsOverride: { [KID]: publicKeyPem } };

  assert.equal(await verifyFirebaseIdToken(mintJwt({}, {}, true), opts), null);
  assert.equal(await verifyFirebaseIdToken(mintJwt({ aud: 'other-project' }), opts), null);
  assert.equal(
    await verifyFirebaseIdToken(mintJwt({ iss: 'https://securetoken.google.com/other' }), opts),
    null
  );
  assert.equal(
    await verifyFirebaseIdToken(mintJwt({ exp: Math.floor(Date.now() / 1000) - 300 }), opts),
    null
  );
  assert.equal(await verifyFirebaseIdToken(mintJwt({ email_verified: false }), opts), null);
  assert.equal(await verifyFirebaseIdToken(mintJwt({}, { alg: 'none' }), opts), null);

  const mismatch = await verifyFirebaseIdTokenDetailed(mintJwt({ aud: 'client-proj' }), opts);
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) {
    assert.equal(mismatch.code, 'project_mismatch');
    assert.match(mismatch.reason, /client-proj/);
    assert.match(mismatch.reason, /REDACTED_FIREBASE_PROJECT_ID/);
  }
});
