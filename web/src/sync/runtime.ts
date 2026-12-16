import { SyncEngine } from '@arpeglow/midi-core/sync/engine';
import type { Collection, LocalCollection } from '@arpeglow/midi-core/sync/types';
import { refreshAccount } from '../account/session';
import { notifyPracticeChange, practiceBackend } from '../chords/practiceRecords';
import { sheetBackend } from '../chords/sheetStore';
import { tabFileBackend } from '../tab/tabFiles';
import { notifySongsChanged, songBackend } from '../transcribe/songStore';
import { dropCloudOnlyTabs, practiceAdapter, sheetAdapter, songAdapter, tabAdapter, tabBlobMatches } from './adapters';
import { createFetchSyncApi } from './api';
import { clearPendingWrites, setSyncSink } from './hooks';
import { resetSyncState, syncState } from './idbState';
import { emitSyncApplied, setSyncStatus } from './status';

/**
 * 登入後才載入的同步執行層（lazy chunk）：組好引擎、接上本機儲存的 hook，並在這些時候同步（§7.5）：
 * 登入／載入頁面、切回這個分頁、本機修改後 2 秒（debounce）、分頁看得到時每 5 分鐘、恢復連線。
 * 跨分頁用 navigator.locks 讓同一時間只有一個分頁在同步；佇列存在 IndexedDB，重新整理後還在。
 */

export const DEBOUNCE_MS = 2_000;
export const INTERVAL_MS = 5 * 60_000;

let engine: SyncEngine | null = null;
let cleanup: (() => void) | null = null;
let debounce: ReturnType<typeof setTimeout> | undefined;

async function collections(): Promise<LocalCollection[]> {
  const out: LocalCollection[] = [];
  const [sheets, practice, songs, tabs] = await Promise.all([sheetBackend(), practiceBackend(), songBackend(), tabFileBackend()]);
  // 記憶體版（打不開 IndexedDB）不同步：重新整理就沒了，推上去再拉下來反而會重複
  if (sheets.persistent) out.push(sheetAdapter(sheets.backend) as LocalCollection);
  if (practice.persistent) out.push(practiceAdapter(practice.backend) as LocalCollection);
  if (songs) out.push(songAdapter(songs) as LocalCollection);
  if (tabs.persistent) out.push(tabAdapter(tabs.backend) as LocalCollection);
  return out;
}

/** 跨分頁的鎖：'arpeglow-sync' 一次只有一個分頁在同步；'arpeglow-sync-state' 保護同步狀態的每一次讀改寫 */
const named =
  (name: string) =>
  <T>(fn: () => Promise<T>): Promise<T> => {
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    return locks ? (locks.request(name, fn) as Promise<T>) : fn();
  };
const lock = named('arpeglow-sync');
const stateLock = named('arpeglow-sync-state');

function applied(c: Collection) {
  if (c === 'chordPractice') notifyPracticeChange();
  if (c === 'song') notifySongsChanged();
  emitSyncApplied(c);
}

export type AdoptionGate = (counts: Partial<Record<Collection, number>>) => Promise<boolean>;

/**
 * 開始同步這個帳號（已經在同步同一個帳號就只再同步一次）。
 * gate：這台的資料要併進一個新的帳號（第一次同步）而且本機有資料時先問；回 false 就不同步。
 */
export async function startSync(accountId: string, gate?: AdoptionGate | null): Promise<void> {
  if (engine?.accountId === accountId) {
    void engine.sync({ full: true });
    return;
  }
  stopSync();
  const prev = await (await syncState()).load();
  // 直接換成另一個帳號（沒經過登出）：上一個帳號只在雲端的 TAB 檔這台打不開，先拿掉
  if (prev.accountId && prev.accountId !== accountId) {
    await dropCloudOnlyTabs((await tabFileBackend()).backend);
    emitSyncApplied('tabFile');
  }
  if (gate) {
    const s = prev;
    if (s.accountId !== accountId || !s.adopted) {
      const counts = await localCounts();
      if (Object.values(counts).some((n) => (n ?? 0) > 0) && !(await gate(counts))) return;
    }
  }
  const e = new SyncEngine({
    api: createFetchSyncApi(),
    state: await syncState(),
    collections: await collections(),
    accountId,
    lock,
    stateLock,
    onStatus: (s) => {
      if (engine === e) setSyncStatus({ active: true, ...s });
    },
    onUnauthorized: () => void refreshAccount(),
    onApplied: applied,
    onError: (err) => console.warn('[sync] failed', err),
  });
  engine = e;
  setSyncStatus({ active: true, ...e.getStatus() });

  const run = () => void e.sync();
  const schedule = () => {
    clearTimeout(debounce);
    debounce = setTimeout(run, DEBOUNCE_MS);
  };
  setSyncSink({
    write(c, id, ops) {
      void e.enqueue(c, id, ops).then(schedule, (err) => console.warn('[sync] enqueue failed', err));
    },
    inCloud: (c, id) => e.isInCloud(c, id),
    async download(c, id) {
      const bytes = await e.getBlob(c, id);
      if (c === 'tabFile' && !tabBlobMatches(id, bytes)) return null;
      return bytes;
    },
  });

  const onVisible = () => {
    if (document.visibilityState === 'visible') run();
  };
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('online', run);
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') run();
  }, INTERVAL_MS);
  cleanup = () => {
    document.removeEventListener('visibilitychange', onVisible);
    removeEventListener('online', run);
    clearInterval(timer);
    clearTimeout(debounce);
  };

  void e.sync({ full: true });
}

/** 停止同步（登出、換帳號、網路問題暫時看不到登入狀態）。不動同步狀態 */
export function stopSync() {
  cleanup?.();
  cleanup = null;
  engine?.stop();
  engine = null;
  setSyncSink(null);
  setSyncStatus(null);
}

/**
 * 真的登出了（不論保留或清除）：停止、同步狀態作廢（下次登入重新 adoption），
 * 並把只在雲端的 TAB 檔從清單拿掉（這台已經打不開了）。
 */
export async function signedOut(): Promise<void> {
  stopSync();
  clearPendingWrites();
  await resetSyncState();
  const tabs = await tabFileBackend();
  await dropCloudOnlyTabs(tabs.backend);
  emitSyncApplied('tabFile');
}

/** 本機資料筆數（G1 的「要把這台的資料併進帳號嗎」對話框用） */
export async function localCounts(): Promise<Partial<Record<Collection, number>>> {
  const out: Partial<Record<Collection, number>> = {};
  for (const a of await collections()) out[a.collection] = (await a.list()).length;
  return out;
}
