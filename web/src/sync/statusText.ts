import { getMessages } from '../i18n';
import { syncMessages } from './messages';
import type { SyncUiStatus } from './status';

/** 狀態文字（「同步中 37 / 412」）；沒在運作時回 null。跟 status.ts 分開：那個檔案在首頁入口，不帶文字目錄 */
export function syncStatusText(s: SyncUiStatus): string | null {
  if (!s.active) return null;
  const t = getMessages(syncMessages);
  if (s.phase === 'syncing' || s.phase === 'waiting') return s.progress && s.progress.total > 0 ? t.progress(s.progress.done, s.progress.total) : t.syncing;
  if (s.phase === 'error') return s.error === 'NETWORK' ? t.paused : t.failed;
  if (s.parked > 0 && s.error === 'TAKEN_DOWN') return t.takenDown(s.parked);
  // 伺服器還不認得這種資料（網頁比伺服器新，剛好在更新）：下次載入頁面會再送
  if (s.parked > 0 && s.error === 'NOT_FOUND') return t.notYet(s.parked);
  if (s.parked > 0) return t.refused(s.parked);
  return t.synced;
}
