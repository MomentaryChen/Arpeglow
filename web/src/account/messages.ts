import type { SigninResult } from './session';

/**
 * 登入 UI 的文字（純函式，Node 測試可直接 import）。
 * 錯誤代碼見 server/src/account/routes.ts SIGNIN_ERROR_CODES；session.ts 解析不到代碼時給 'UNKNOWN'。
 */

const PROVIDER_NAMES: Record<string, string> = {
  google: 'Google',
  microsoft: 'Microsoft',
  stub: '測試帳號',
  // 第二個假 provider（只在 AUTH_STUB=1），測試連結用；名稱不要是「測試帳號」的延伸，免得測試的按鈕名稱互相包含
  stub2: '另一個測試帳號',
};

/** 登入方式的顯示名稱；不認得的 id 原樣顯示 */
export const providerName = (id: string): string => PROVIDER_NAMES[id] ?? id;

/** 登入按鈕的文字，例如「使用 Google 登入」 */
export const signInLabel = (id: string): string => `使用 ${providerName(id)} 登入`;

const SIGNIN_ERRORS: Record<string, string> = {
  FLOW_EXPIRED: '登入逾時或已經用過，請再試一次。',
  STATE_MISMATCH: '登入驗證沒有通過，請重新登入。',
  ACCESS_DENIED: '已取消登入。',
  PROVIDER_ERROR: '登入服務暫時無法使用，請稍後再試。',
  TOKEN_INVALID: '無法確認登入身分，請再試一次。',
  SERVER_ERROR: '伺服器發生錯誤，請稍後再試。',
  IDENTITY_IN_USE: '這個登入方式已經連結到另一個帳號。',
  ALREADY_LINKED: '這個帳號已經連結了同一種登入方式的另一個帳號。',
  SESSION_EXPIRED: '登入已經過期，請重新登入後再試一次。',
  ACCOUNT_CLOSED: '這個帳號因多次侵權已被停用，雲端資料已刪除。有疑問請寫信到「關於」頁的聯絡信箱。',
};

/** 連結時（state.signin.link）的錯誤訊息；沒有列出的用上面登入的訊息 */
const LINK_ERRORS: Record<string, (name: string) => string> = {
  IDENTITY_IN_USE: (n) => `這個 ${n} 帳號已經連結到另一個帳號，無法連結。請先登入那個帳號刪除它，或改用其他 ${n} 帳號。`,
  ALREADY_LINKED: (n) => `這個帳號已經連結了另一個 ${n} 帳號。要換的話，請先取消連結原本的。`,
  SESSION_EXPIRED: () => '登入已經過期，請重新登入後再連結。',
  ACCESS_DENIED: () => '已取消連結。',
};

/** 登入（或連結）導回來的結果 → 提示文字 */
export function signinMessage(r: SigninResult): string {
  if (r.link) {
    const name = providerName(r.link);
    if (r.ok) return `已連結 ${name}，之後也可以用它登入這個帳號。`;
    const m = LINK_ERRORS[r.code ?? ''];
    return m ? m(name) : `無法連結 ${name}：${SIGNIN_ERRORS[r.code ?? ''] ?? '請再試一次。'}`;
  }
  if (r.ok) return '已登入。';
  return SIGNIN_ERRORS[r.code ?? ''] ?? '登入失敗，請再試一次。';
}

/** 取消連結（DELETE /api/account/identities/:provider）失敗的訊息 */
export function unlinkErrorMessage(status: number, code?: string): string {
  if (code === 'LAST_IDENTITY') return '這是唯一的登入方式，不能取消連結。';
  if (status === 401) return '登入已經過期，請重新登入後再試一次。';
  if (status === 404) return '這個登入方式已經不在帳號上了。';
  if (status === 0) return '取消連結失敗，請確認網路連線後再試一次。';
  return `取消連結失敗（${status}），請稍後再試。`;
}

/** 2026/12/16 這種格式；不合法的日期回空字串 */
export function formatDate(iso: unknown): string {
  if (typeof iso !== 'string') return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

/** 位元組 → 「1.2 MB」 */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0 KB';
  if (n < 1024 * 1024) return `${Math.ceil(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** 刪除帳號時要使用者輸入的字 */
export const DELETE_CONFIRM_WORD = '刪除';

/** 站內通知的種類（docs/account-sync-design.md §10.1）→ 標題 */
const NOTICE_TITLES: Record<string, string> = {
  takedown: '已依權利人通知從雲端移除',
  takedown_lifted: '已解除移除，可以再同步',
  account_closed: '帳號已停用',
};
export const noticeTitle = (kind: string): string => NOTICE_TITLES[kind] ?? '通知';

const COLLECTION_NAMES: Record<string, string> = {
  chordSheet: '和弦譜',
  song: '曲子',
  tabFile: 'TAB 檔',
};
/** 通知裡的項目：「和弦譜「月亮代表我的心」」；沒有標題時用 id */
export function noticeRefText(r: { collection?: unknown; id?: unknown; title?: unknown }): string {
  const kind = COLLECTION_NAMES[String(r.collection)] ?? '項目';
  const name = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : String(r.id ?? '');
  return `${kind}「${name}」`;
}
