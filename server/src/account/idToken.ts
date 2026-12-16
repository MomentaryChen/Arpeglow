import { timingSafeEqual } from 'node:crypto';

/**
 * ID token 的 claim 檢查（docs/account-sync-design.md §5.4）。
 *
 * ID token 直接從 provider 的 token endpoint（TLS）拿到，所以不驗簽章（OIDC Core 3.1.3.7 (6)），
 * 但每個 claim 都要檢查。純函式，現在時間由呼叫端傳入，google（G1）與 microsoft（G7）只要加上 HTTP 的部分。
 */

export class AuthError extends Error {
  constructor(
    /** 錯誤代碼：只記在日誌，導回前端時再轉成較粗的代碼（見 routes.ts publicSigninCode） */
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'AuthError';
  }
}

export type IdTokenIssuerRule = 'google' | 'microsoft';

export interface IdTokenCheck {
  issuer: IdTokenIssuerRule;
  clientId: string;
  nonce: string;
  /** epoch ms */
  now: number;
}

export interface VerifiedIdentity {
  subject: string;
  /** Microsoft 的 tid；其他 provider 沒有 */
  tenant?: string;
}

/** 允許的時鐘誤差 */
export const CLOCK_SKEW_SEC = 60;
export const MAX_SUBJECT_LEN = 255;
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 解開 JWT 的 payload（不驗簽章）；格式不對丟 AuthError('ID_TOKEN_MALFORMED') */
export function decodeJwtPayload(jwt: unknown): Record<string, unknown> {
  if (typeof jwt !== 'string' || jwt.length > 16_384) throw new AuthError('ID_TOKEN_MALFORMED');
  const parts = jwt.split('.');
  if (parts.length !== 3 || !/^[A-Za-z0-9_-]+$/.test(parts[1])) throw new AuthError('ID_TOKEN_MALFORMED');
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new AuthError('ID_TOKEN_MALFORMED');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new AuthError('ID_TOKEN_MALFORMED');
  return payload as Record<string, unknown>;
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 依 §5.4 的表逐項檢查；任何一項不通過就丟 AuthError（代碼說明哪一項） */
export function validateIdTokenClaims(claims: Record<string, unknown>, check: IdTokenCheck): VerifiedIdentity {
  // iss
  let tenant: string | undefined;
  if (check.issuer === 'google') {
    if (typeof claims.iss !== 'string' || !GOOGLE_ISSUERS.has(claims.iss)) throw new AuthError('ID_TOKEN_ISSUER');
  } else {
    // common endpoint：issuer 裡的 {tid} 要等於 token 自己的 tid
    const tid = claims.tid;
    if (typeof tid !== 'string' || !GUID_RE.test(tid)) throw new AuthError('ID_TOKEN_ISSUER');
    if (claims.iss !== `https://login.microsoftonline.com/${tid}/v2.0`) throw new AuthError('ID_TOKEN_ISSUER');
    tenant = tid.toLowerCase();
  }
  // aud：字串，或包含 client id 的陣列
  const aud = claims.aud;
  const audOk = typeof aud === 'string' ? aud === check.clientId : Array.isArray(aud) && aud.includes(check.clientId);
  if (!check.clientId || !audOk) throw new AuthError('ID_TOKEN_AUDIENCE');
  // exp：晚於現在 − 60 秒
  const nowSec = check.now / 1000;
  if (!isNumber(claims.exp) || claims.exp <= nowSec - CLOCK_SKEW_SEC) throw new AuthError('ID_TOKEN_EXPIRED');
  // iat：早於現在 + 60 秒
  if (!isNumber(claims.iat) || claims.iat >= nowSec + CLOCK_SKEW_SEC) throw new AuthError('ID_TOKEN_IAT');
  // nonce
  if (typeof claims.nonce !== 'string' || !check.nonce || !safeEqual(claims.nonce, check.nonce)) {
    throw new AuthError('ID_TOKEN_NONCE');
  }
  // sub
  const sub = claims.sub;
  if (typeof sub !== 'string' || sub.length === 0 || sub.length > MAX_SUBJECT_LEN) throw new AuthError('ID_TOKEN_SUBJECT');
  return tenant ? { subject: sub, tenant } : { subject: sub };
}

/** 解開並檢查 ID token（G1 / G7 拿到 token endpoint 的回應後呼叫這個） */
export function verifyIdToken(idToken: unknown, check: IdTokenCheck): VerifiedIdentity {
  return validateIdTokenClaims(decodeJwtPayload(idToken), check);
}
