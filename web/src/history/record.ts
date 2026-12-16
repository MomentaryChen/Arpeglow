import type { HistoryKind } from '@arpeglow/midi-core/sync/types';

/**
 * 記下「最近看過」的一筆。只有這個小檔會被首頁入口 import；儲存的程式（historyStore）要記錄時才下載。
 */
export function recordOpen(kind: HistoryKind, ref: string, title: string) {
  void import('./historyStore')
    .then((m) => m.recordHistory(kind, ref, title))
    .catch((e) => console.warn('[history] record failed', e));
}
