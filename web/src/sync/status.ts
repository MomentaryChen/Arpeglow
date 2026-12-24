import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import { useAccount } from '../account/session';

/**
 * 同步狀態給 UI 用（帳號選單等由 G1 做；這裡只提供 hook）。不 import 引擎，首頁載入時很小。
 * 「同步中 37 / 412」用 progress；active = 目前有登入且同步在運作。
 */

export interface SyncUiStatus {
  active: boolean;
  phase: 'idle' | 'syncing' | 'waiting' | 'error' | 'stopped';
  progress?: { done: number; total: number };
  lastSyncAt?: number;
  error?: string;
  pending: number;
  parked: number;
}

const INACTIVE: SyncUiStatus = Object.freeze({ active: false, phase: 'idle', pending: 0, parked: 0 });

let status: SyncUiStatus = INACTIVE;
const listeners = new Set<() => void>();
const applied = new Set<(c: Collection) => void>();

export function setSyncStatus(next: SyncUiStatus | null) {
  status = next ?? INACTIVE;
  for (const fn of listeners) fn();
}

export const getSyncStatus = () => status;

const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

/** React hook：同步狀態改變時重新 render */
export function useSyncStatus(): SyncUiStatus {
  return useSyncExternalStore(subscribe, getSyncStatus, getSyncStatus);
}

/** 本機資料被雲端的變更改了：顯示清單的頁面可以重讀 */
export function onSyncApplied(fn: (c: Collection) => void): () => void {
  applied.add(fn);
  return () => void applied.delete(fn);
}

/** React hook：這幾種資料被雲端的變更改了就換一個數字（放進 useMemo 的 deps 重讀）。cs 要是固定的陣列 */
export function useSyncRevision(cs: readonly Collection[]): number {
  const [rev, setRev] = useState(0);
  useEffect(() => onSyncApplied((c) => cs.includes(c) && setRev((n) => n + 1)), [cs]);
  return rev;
}

export function emitSyncApplied(c: Collection) {
  for (const fn of applied) {
    try {
      fn(c);
    } catch (e) {
      console.warn('[sync] listener failed', e);
    }
  }
}

/** 中文的狀態文字（「同步中 37 / 412」）；沒在運作時回 null */
export function syncStatusText(s: SyncUiStatus): string | null {
  if (!s.active) return null;
  if (s.phase === 'syncing' || s.phase === 'waiting') return s.progress && s.progress.total > 0 ? `同步中 ${s.progress.done} / ${s.progress.total}` : '同步中';
  if (s.phase === 'error') return s.error === 'NETWORK' ? '同步暫停（連不上伺服器）' : '同步失敗，稍後會再試';
  if (s.parked > 0 && s.error === 'TAKEN_DOWN') return `有 ${s.parked} 筆沒辦法同步（已依權利人通知從雲端移除，請看帳號頁的通知）`;
  // 伺服器還不認得這種資料（網頁比伺服器新，剛好在更新）：下次載入頁面會再送
  if (s.parked > 0 && s.error === 'NOT_FOUND') return `有 ${s.parked} 筆還沒同步，稍後重新整理會再試`;
  if (s.parked > 0) return `有 ${s.parked} 筆沒辦法同步（空間不足或檔案太大）`;
  return '已同步';
}

/**
 * 有登入（資料會私人同步到帳號）：說明文字依這個切換。沒登入時照舊是「只在這台裝置上，不會上傳」。
 * 看的是登入狀態（同步只在登入時運作），功能關閉時一律 false。
 */
export function useCloudSynced(): boolean {
  return useAccount().status === 'signedIn';
}
