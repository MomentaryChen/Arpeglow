import { getMessages } from '../i18n';
import type { SigninResult } from './session';
import { signinMessages } from './signin.messages';

/**
 * 登入方式的名稱與登入結果的提示（純函式，Node 測試可直接 import）；文字在 signin.messages.*.ts。
 * 錯誤代碼見 server/src/account/routes.ts SIGNIN_ERROR_CODES；session.ts 解析不到代碼時給 'UNKNOWN'。
 * 這裡回傳的是目前語言的文字：元件要同時呼叫 useMessages(signinMessages)，換語言時才會重新 render。
 */

const BRANDS: Record<string, string> = { google: 'Google', microsoft: 'Microsoft' };

/** 登入方式的顯示名稱；不認得的 id 原樣顯示 */
export function providerName(id: string): string {
  const test: Record<string, string> = getMessages(signinMessages).testProviders;
  return BRANDS[id] ?? test[id] ?? id;
}

/** 登入按鈕的文字，例如「使用 Google 登入」 */
export const signInLabel = (id: string): string => getMessages(signinMessages).signInWith(providerName(id));

/** 登入（或連結）導回來的結果 → 提示文字 */
export function signinMessage(r: SigninResult): string {
  const t = getMessages(signinMessages);
  const code = r.code ?? '';
  const errors: Record<string, string | undefined> = t.errors;
  if (r.link) {
    const name = providerName(r.link);
    if (r.ok) return t.linked(name);
    const linkErrors: Record<string, ((name: string) => string) | undefined> = t.linkErrors;
    return linkErrors[code]?.(name) ?? t.linkFailed(name, errors[code] ?? t.linkRetry);
  }
  return r.ok ? t.done : (errors[code] ?? t.failed);
}
