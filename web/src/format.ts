/**
 * 顯示用格式化。後端時間一律是 UTC（ISO 8601, ...Z），
 * 這裡不指定 timeZone，瀏覽器會自動轉成使用者所在時區。
 */

export const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function decodeHtml(s: string): string {
  // YouTube API 回傳的標題含 HTML entity（&amp; &#39;）
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

export function formatCount(n: number | null): string {
  if (n == null) return '';
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)} 億`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)} 萬`;
  return n.toLocaleString();
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const rtf = new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' });
export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return '剛剛';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(iso);
}
