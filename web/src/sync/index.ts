import { ACCOUNT_KEY, onAccountChange, registerDeviceCleaner, type AccountState } from '../account/session';
import { withMessages } from '../i18n';
import type { AdoptionChoice, AdoptionGate } from './runtime';

export type { AdoptionChoice, AdoptionGate };

/**
 * 雲端同步的啟動點（首頁載入，要很小）：只訂閱登入狀態，登入後才 import('./runtime') 載入同步引擎。
 * 沒登入或功能關閉（/api/config 沒有 provider）時什麼都不載入、不發任何同步請求。
 * main.tsx 在 initAccount() 之前呼叫 initSync()，才接得到第一次的登入狀態。
 */

// 目錄也要到了才算載入：衝突副本的標題會存進使用者的譜，對話框不能先閃一下中文
const loadRuntime = withMessages(() => import('./runtime'));
const loadPrompt = withMessages(() => import('../account/adoptionPrompt'));

let gate: AdoptionGate | null = null;

/**
 * 換掉合併資料的對話框（測試、或之後別的 UI）；null = 用預設的對話框（account/adoptionPrompt，要問時才下載）。
 * 沒選之前不會同步：本機的資料不會沒問過就上傳。
 */
export function setAdoptionGate(fn: AdoptionGate | null) {
  gate = fn;
}

/** 給同步用的 gate（export 給測試） */
export const askAdoption: AdoptionGate = (counts, save, added) =>
  gate ? gate(counts, save, added) : loadPrompt().then((m) => m.promptAdoption(counts, save, added));

/** 這台裝置上會被同步的資料筆數（對話框顯示用） */
export const localSyncCounts = () => loadRuntime().then((m) => m.localCounts());

/** 帳號狀態的處理一個接一個，避免登入、登出交錯 */
let chain: Promise<void> = Promise.resolve();
let running = false;

function lastAccountKnown(): boolean {
  try {
    return !!localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return false;
  }
}

function handle(next: AccountState, prev: AccountState) {
  chain = chain
    .then(async () => {
      if (next.status === 'signedIn' && next.accountId) {
        if (prev.status === 'signedIn' && prev.accountId === next.accountId && running) return;
        running = true;
        await (await loadRuntime()).startSync(next.accountId, askAdoption);
        return;
      }
      if (prev.status !== 'signedIn' && !running) return;
      running = false;
      const m = await loadRuntime();
      // signedOut 也可能只是 /api/account/me 暫時連不上：記下的帳號還在就只停下來，不作廢同步狀態
      if (next.status === 'signedOut' && !lastAccountKnown()) await m.signedOut();
      else m.stopSync();
    })
    .catch((e) => console.warn('[sync] account change failed', e));
}

let started = false;

export function initSync() {
  if (started) return;
  started = true;
  onAccountChange(handle);
  // 「登出並清除這台裝置上的資料」：每個儲存清自己的（不刪資料庫：開著的連線會擋住刪除）
  registerDeviceCleaner('sync', () => import('./cleaners').then((m) => m.clearSyncState()));
  registerDeviceCleaner('chordSheets', () => import('./cleaners').then((m) => m.clearSheets()));
  registerDeviceCleaner('chordPractice', () => import('./cleaners').then((m) => m.clearPractice()));
  registerDeviceCleaner('songs', () => import('./cleaners').then((m) => m.clearSongs()));
  registerDeviceCleaner('tabFiles', () => import('./cleaners').then((m) => m.clearTabFiles()));
  registerDeviceCleaner('scores', () => import('./cleaners').then((m) => m.clearScores()));
  registerDeviceCleaner('history', () => import('./cleaners').then((m) => m.clearHistory()));
}
