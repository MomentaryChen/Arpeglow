import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthError, CLOCK_SKEW_SEC, decodeJwtPayload, validateIdTokenClaims, verifyIdToken, type IdTokenCheck } from './idToken.js';

const NOW = Date.UTC(2026, 11, 16, 8, 0, 0);
const nowSec = NOW / 1000;
const TID = '9188040d-6c67-4c5b-b112-36a304b66dad';

const google: IdTokenCheck = { issuer: 'google', clientId: 'client-123', nonce: 'n-abc', now: NOW };
const microsoft: IdTokenCheck = { issuer: 'microsoft', clientId: 'client-123', nonce: 'n-abc', now: NOW };

const gClaims = (o: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: 'client-123',
  exp: nowSec + 3600,
  iat: nowSec - 5,
  nonce: 'n-abc',
  sub: '1234567890',
  ...o,
});
const mClaims = (o: Record<string, unknown> = {}) => ({
  ...gClaims(),
  iss: `https://login.microsoftonline.com/${TID}/v2.0`,
  tid: TID,
  ...o,
});

const jwt = (payload: unknown) =>
  `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;

function rejects(claims: Record<string, unknown>, check: IdTokenCheck, code: string) {
  assert.throws(
    () => validateIdTokenClaims(claims, check),
    (e: unknown) => e instanceof AuthError && e.code === code,
    `expected ${code} for ${JSON.stringify(claims)}`,
  );
}

describe('ID token：Google', () => {
  test('全部通過：回傳 subject，沒有 tenant', () => {
    assert.deepEqual(validateIdTokenClaims(gClaims(), google), { subject: '1234567890' });
  });
  test('兩種 issuer 寫法都接受', () => {
    assert.equal(validateIdTokenClaims(gClaims({ iss: 'accounts.google.com' }), google).subject, '1234567890');
  });
  test('aud 是包含 client id 的陣列也接受', () => {
    assert.equal(validateIdTokenClaims(gClaims({ aud: ['other', 'client-123'] }), google).subject, '1234567890');
  });
  test('時鐘誤差 60 秒內接受', () => {
    validateIdTokenClaims(gClaims({ exp: nowSec - CLOCK_SKEW_SEC + 1, iat: nowSec + CLOCK_SKEW_SEC - 1 }), google);
  });

  test('拒絕：iss 不對', () => {
    rejects(gClaims({ iss: 'https://evil.example' }), google, 'ID_TOKEN_ISSUER');
    rejects(gClaims({ iss: `https://login.microsoftonline.com/${TID}/v2.0` }), google, 'ID_TOKEN_ISSUER');
    rejects(gClaims({ iss: undefined }), google, 'ID_TOKEN_ISSUER');
  });
  test('拒絕：aud 不對', () => {
    rejects(gClaims({ aud: 'other' }), google, 'ID_TOKEN_AUDIENCE');
    rejects(gClaims({ aud: ['other'] }), google, 'ID_TOKEN_AUDIENCE');
    rejects(gClaims({ aud: undefined }), google, 'ID_TOKEN_AUDIENCE');
    rejects(gClaims({ aud: '' }), { ...google, clientId: '' }, 'ID_TOKEN_AUDIENCE');
  });
  test('拒絕：exp 已過期（超過 60 秒）或不是數字', () => {
    rejects(gClaims({ exp: nowSec - CLOCK_SKEW_SEC }), google, 'ID_TOKEN_EXPIRED');
    rejects(gClaims({ exp: String(nowSec + 3600) }), google, 'ID_TOKEN_EXPIRED');
    rejects(gClaims({ exp: undefined }), google, 'ID_TOKEN_EXPIRED');
  });
  test('拒絕：iat 在未來（超過 60 秒）或不是數字', () => {
    rejects(gClaims({ iat: nowSec + CLOCK_SKEW_SEC }), google, 'ID_TOKEN_IAT');
    rejects(gClaims({ iat: null }), google, 'ID_TOKEN_IAT');
  });
  test('拒絕：nonce 不符或沒有', () => {
    rejects(gClaims({ nonce: 'n-abd' }), google, 'ID_TOKEN_NONCE');
    rejects(gClaims({ nonce: undefined }), google, 'ID_TOKEN_NONCE');
    rejects(gClaims({ nonce: '' }), { ...google, nonce: '' }, 'ID_TOKEN_NONCE');
  });
  test('拒絕：sub 空的、太長或不是字串', () => {
    rejects(gClaims({ sub: '' }), google, 'ID_TOKEN_SUBJECT');
    rejects(gClaims({ sub: 'x'.repeat(256) }), google, 'ID_TOKEN_SUBJECT');
    rejects(gClaims({ sub: 12345 }), google, 'ID_TOKEN_SUBJECT');
    assert.equal(validateIdTokenClaims(gClaims({ sub: 'x'.repeat(255) }), google).subject.length, 255);
  });
});

describe('ID token：Microsoft', () => {
  test('issuer 的 {tid} 等於 tid：通過，tenant 存 tid', () => {
    assert.deepEqual(validateIdTokenClaims(mClaims(), microsoft), { subject: '1234567890', tenant: TID });
  });
  test('拒絕：issuer 的 tenant 跟 tid 不同', () => {
    rejects(mClaims({ iss: 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0' }), microsoft, 'ID_TOKEN_ISSUER');
  });
  test('拒絕：沒有 tid、tid 不是 GUID、Google 的 issuer、v1 issuer', () => {
    rejects(mClaims({ tid: undefined }), microsoft, 'ID_TOKEN_ISSUER');
    rejects(mClaims({ tid: 'common', iss: 'https://login.microsoftonline.com/common/v2.0' }), microsoft, 'ID_TOKEN_ISSUER');
    rejects(mClaims({ iss: 'https://accounts.google.com' }), microsoft, 'ID_TOKEN_ISSUER');
    rejects(mClaims({ iss: `https://sts.windows.net/${TID}/` }), microsoft, 'ID_TOKEN_ISSUER');
  });
  test('其他 claim 與 Google 相同規則', () => {
    rejects(mClaims({ aud: 'x' }), microsoft, 'ID_TOKEN_AUDIENCE');
    rejects(mClaims({ exp: nowSec - 120 }), microsoft, 'ID_TOKEN_EXPIRED');
    rejects(mClaims({ iat: nowSec + 120 }), microsoft, 'ID_TOKEN_IAT');
    rejects(mClaims({ nonce: 'x' }), microsoft, 'ID_TOKEN_NONCE');
    rejects(mClaims({ sub: '' }), microsoft, 'ID_TOKEN_SUBJECT');
  });
});

describe('JWT 解碼', () => {
  test('verifyIdToken：解開 payload 再檢查', () => {
    assert.equal(verifyIdToken(jwt(gClaims()), google).subject, '1234567890');
  });
  test('拒絕格式不對的 token', () => {
    const bad = [undefined, 123, '', 'a.b', 'a.b.c.d', 'a.!!!.c', `a.${Buffer.from('not json').toString('base64url')}.c`, jwt([1, 2]), jwt('str'), jwt(null)];
    for (const t of bad) {
      assert.throws(() => decodeJwtPayload(t), (e: unknown) => e instanceof AuthError && e.code === 'ID_TOKEN_MALFORMED', String(t));
    }
  });
});
