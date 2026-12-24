import { getLocale, getMessages } from './i18n';
import { formatMessages } from './format.messages';

/**
 * 顯示用格式化：日期、數字都照目前的介面語言，不要在別的地方直接用 toLocaleString 或 Intl。
 * 後端時間一律是 UTC（ISO 8601, ...Z），這裡不指定 timeZone，瀏覽器會自動轉成使用者所在時區。
 */

export const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function decodeHtml(s: string): string {
  // YouTube API 回傳的標題含 HTML entity（&amp; &#39;）
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

/** 1,234 */
export const formatNumber = (n: number): string => n.toLocaleString(getLocale());

/** 大概的數字：12.3 萬、12.3K */
export const formatCount = (n: number | null): string => (n == null ? '' : getMessages(formatMessages).count(n));

/** 列舉：「A、B、C」、「A, B, C」 */
export const formatList = (items: readonly string[]): string => getMessages(formatMessages).list(items);

/** ISO 字串、毫秒數或 Date；空值顯示空字串 */
type When = string | number | Date | null | undefined;
const dateFormat = (options: Intl.DateTimeFormatOptions) => (at: When) =>
  at == null || at === '' ? '' : new Date(at).toLocaleString(getLocale(), options);

/** 2026/12/07 */
export const formatDate = dateFormat({ year: 'numeric', month: '2-digit', day: '2-digit' });
/** 2026/12/07 下午03:05 */
export const formatDateTime = dateFormat({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** 2026/12/7：表格裡不補零 */
export const formatDay = dateFormat({ year: 'numeric', month: 'numeric', day: 'numeric' });
/** 12/7 15:05：最近幾次練習，不寫年份 */
export const formatDayTime = dateFormat({ month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
/** 星期一個字：「一」、「M」 */
export const formatWeekday = dateFormat({ weekday: 'narrow' });

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return getMessages(formatMessages).justNow;
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(iso);
}
