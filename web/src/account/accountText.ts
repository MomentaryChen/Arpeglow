import { formatDate } from '../format';
import { getMessages } from '../i18n';
import { accountMessages } from './messages';

/**
 * 帳號頁的文字：把伺服器給的代碼與數值換成句子（純函式，Node 測試可直接 import）；文字在 messages.*.ts。
 * 回傳的是目前語言的文字：元件要同時呼叫 useMessages(accountMessages)，換語言時才會重新 render。
 */

/** 取消連結（DELETE /api/account/identities/:provider）失敗的訊息；status 0 是連不上 */
export function unlinkErrorMessage(status: number, code?: string): string {
  const t = getMessages(accountMessages).unlinkErrors;
  if (code === 'LAST_IDENTITY') return t.last;
  if (status === 401) return t.signedOut;
  if (status === 404) return t.gone;
  if (status === 0) return t.network;
  return t.other(status);
}

/** 刪除帳號（POST /api/account/delete）失敗的訊息；status 0 是連不上 */
export function deleteErrorMessage(status: number): string {
  const t = getMessages(accountMessages).deleteErrors;
  if (status === 0) return t.network;
  if (status === 401) return t.signedOut;
  if (status === 404) return t.unavailable;
  return t.other(status);
}

/** 伺服器給的日期；不合法的回空字串 */
export function accountDate(iso: unknown): string {
  return typeof iso !== 'string' || Number.isNaN(Date.parse(iso)) ? '' : formatDate(iso);
}

/** 位元組 → 「1.2 MB」 */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0 KB';
  if (n < 1024 * 1024) return `${Math.ceil(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** 站內通知的種類 → 標題；不認得的給一般標題 */
export function noticeTitle(kind: string): string {
  const t = getMessages(accountMessages);
  const titles: Record<string, string | undefined> = t.noticeTitles;
  return titles[kind] ?? t.otherNotice;
}

/** 通知裡的項目：「和弦譜「月亮代表我的心」」；沒有標題時用 id */
export function noticeRefText(r: { collection?: unknown; id?: unknown; title?: unknown }): string {
  const t = getMessages(accountMessages);
  const items: Record<string, ((title: string) => string) | undefined> = t.noticeItems;
  const name = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : String(r.id ?? '');
  return (items[String(r.collection)] ?? t.otherNoticeItem)(name);
}
