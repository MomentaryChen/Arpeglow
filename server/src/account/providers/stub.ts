import { AuthError } from '../idToken.js';
import type { OidcProvider } from './types.js';

/**
 * 假的 provider：只在 AUTH_STUB=1 而且不是正式環境時啟用（config.ts 檢查，正式環境設了會拒絕啟動）。
 * authorizeUrl 指向 /api/auth/stub/authorize，那裡直接帶著 code=stub:<subject> 導回 callback。
 * 路由測試與無視窗的 Playwright e2e 用它登入。
 */
export const STUB_SUBJECT_RE = /^[A-Za-z0-9_.-]{1,64}$/;
export const DEFAULT_STUB_SUBJECT = 'dev';

export function stubProvider(publicOrigin: string): OidcProvider {
  return {
    id: 'stub',
    authorizeUrl({ state, stubSubject }) {
      const subject = stubSubject && STUB_SUBJECT_RE.test(stubSubject) ? stubSubject : DEFAULT_STUB_SUBJECT;
      return `${publicOrigin}/api/auth/stub/authorize?${new URLSearchParams({ state, subject })}`;
    },
    async exchange({ code }) {
      const m = /^stub:(.+)$/.exec(code);
      if (!m || !STUB_SUBJECT_RE.test(m[1])) throw new AuthError('PROVIDER_ERROR', 'stub code 不正確');
      return { subject: m[1] };
    },
  };
}
