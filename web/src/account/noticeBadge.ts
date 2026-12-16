import { useSyncExternalStore } from 'react';

/**
 * 未讀的站內通知數（下架等，docs/account-sync-design.md §10.1）：帳號選單的提示點用。
 * session.ts 讀 /api/account/me 時設定（notices.unread），帳號頁標成已讀時更新。
 * 不放進 AccountState：通知數變了不算「帳號換了」，不能觸發同步等 onAccountChange 訂閱者。
 */

let unread = 0;
const listeners = new Set<() => void>();

export function setUnreadNotices(n: unknown) {
  const next = typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  if (next === unread) return;
  unread = next;
  for (const fn of listeners) fn();
}

export const getUnreadNotices = () => unread;

const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export function useUnreadNotices(): number {
  return useSyncExternalStore(subscribe, getUnreadNotices, getUnreadNotices);
}
