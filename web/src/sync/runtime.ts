import { SyncEngine } from '@arpeglow/midi-core/sync/engine';
import type { Collection, LocalCollection, StateSnapshot } from '@arpeglow/midi-core/sync/types';
import { refreshAccount } from '../account/session';
import { notifyPracticeChange, practiceBackend } from '../chords/practiceRecords';
import { sheetBackend } from '../chords/sheetStore';
import { historyBackend, historyStore, isHistoryEnabled, notifyHistoryChange } from '../history/historyStore';
import { tabFileBackend } from '../tab/tabFiles';
import { notifySongsChanged, songBackend } from '../transcribe/songStore';
import {
  dropCloudOnlyTabs,
  historyAdapter,
  masteryAdapter,
  practiceAdapter,
  rhythmScoreAdapter,
  sheetAdapter,
  songAdapter,
  tabAdapter,
  tabBlobMatches,
  waitScoreAdapter,
} from './adapters';
import { createFetchSyncApi } from './api';
import { conflictTitle } from './conflictTitle';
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

/** localStorage 被關掉（瀏覽器設定）時讀取會丟例外：那些成績本來就沒存下來，不同步 */
function scoreStorage(): Storage | null {
  try {
    localStorage.getItem('');
    return localStorage;
  } catch {
    return null;
  }
}

async function collections(): Promise<LocalCollection[]> {
  const out: LocalCollection[] = [];
  const [sheets, practice, songs, tabs, history] = await Promise.all([sheetBackend(), practiceBackend(), songBackend(), tabFileBackend(), historyBackend()]);
  // 記憶體版（打不開 IndexedDB）不同步：重新整理就沒了，推上去再拉下來反而會重複
  if (sheets.persistent) out.push(sheetAdapter(sheets.backend) as LocalCollection);
  if (practice.persistent) out.push(practiceAdapter(practice.backend) as LocalCollection);
  if (songs) out.push(songAdapter(songs) as LocalCollection);
  if (tabs.persistent) out.push(tabAdapter(tabs.backend) as LocalCollection);
  if (history.persistent) out.push(historyAdapter(history.backend, isHistoryEnabled, async () => (engine ? engine.localOnlyIds('history') : new Set())) as LocalCollection);
  const scores = scoreStorage();
  if (scores) {
    const inCloud = async (c: Collection) => (engine ? engine.syncedIds(c) : new Set<string>());
    out.push(rhythmScoreAdapter(scores, inCloud) as LocalCollection, waitScoreAdapter(scores, inCloud) as LocalCollection, masteryAdapter(scores, inCloud) as LocalCollection);
  }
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
  if (c === 'history') notifyHistoryChange();
  emitSyncApplied(c);
}

/**
 * 第一次同步、本機有資料時問使用者（§7.5）：
 *   merge：併進這個帳號；localOnly：這台原有的資料只留在這台（不上傳），帳號的資料照常同步；
 *   later：這次先不同步（下次載入頁面再問）。
 */
export type AdoptionChoice = 'merge' | 'localOnly' | 'later';
/**
 * save：把回答存起來（只留在這台的標記＋「回答過了」）。對話框要等它做完才關，
 * 使用者關掉對話框馬上換頁時回答才不會遺失（遺失的話下一頁又會問，同步停在那裡）。沒呼叫的話 startSync 自己存。
 * added：帳號早就同步過了，只問網頁更新後才開始同步的那幾種資料；這時其他資料照常同步，不等回答。
 */
export type AdoptionGate = (counts: Partial<Record<Collection, number>>, save?: (c: AdoptionChoice) => Promise<void>, added?: boolean) => Promise<AdoptionChoice>;

/**
 * 開始同步這個帳號（已經在同步同一個帳號就只再同步一次）。
 * gate：這台的資料要併進一個帳號（還沒完成第一次同步）而且本機有還沒同步過的資料時先問。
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
  const e = new SyncEngine({
    api: createFetchSyncApi(),
    state: await syncState(),
    collections: await collections(),
    accountId,
    conflictTitle,
    lock,
    stateLock,
    onStatus: (s) => {
      if (engine === e) setSyncStatus({ active: true, ...s });
    },
    onUnauthorized: () => void refreshAccount(),
    onApplied: applied,
    onError: (err) => console.warn('[sync] failed', err),
  });
  // 早就同步過的裝置，網頁更新後多了幾種會同步的資料：原有的先標成只留在這台，要在接上本機修改（setSyncSink）之前
  const answered = prev.accountId === accountId && (prev.adopted || !!prev.adoptionAnswered);
  const added = answered ? await e.introduce() : {};
  let choice: AdoptionChoice = 'merge';
  // 同一個帳號、第一次同步還沒做完但已經回答過：照上次的回答繼續（只留在這台的已經標好了），不再問
  if (gate && !answered) {
    const counts = await localCounts(prev.accountId === accountId ? prev : null);
    let saved = false;
    const save = async (c: AdoptionChoice) => {
      if (c === 'later' || saved) return;
      saved = true;
      await e.answerAdoption(c);
    };
    // 這台沒有資料：不必問，也記成回答過（之後新增的在第一次同步做完前換頁也不會跳出對話框）
    if (Object.values(counts).some((n) => (n ?? 0) > 0)) choice = await gate(counts, save);
    await save(choice);
  }
  if (choice === 'later') return;
  if (engine) return; // 等回答的時候已經有別的 startSync 接手了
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
    replace(c, removed, added) {
      void e.replace(c, removed, added).then(schedule, (err) => console.warn('[sync] enqueue failed', err));
    },
    beforeReplace: (c, removed, added) => e.inheritLocalOnly(c, removed, added),
    inCloud: (c, id) => e.isInCloud(c, id),
    async download(c, id) {
      const bytes = await e.getBlob(c, id);
      if (c === 'tabFile' && !tabBlobMatches(id, bytes)) return null;
      return bytes;
    },
  });

  // 過了 30 天的影片紀錄：同步一開始就刪掉（也刪雲端的），不必等有人打開首頁
  void historyStore()
    .then((s) => s.list())
    .catch((err) => console.warn('[history] expiry failed', err));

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
  if (gate && Object.keys(added).length) void askAdded(e, gate, added).catch((err) => console.warn('[sync] asking about added data failed', err));
}

/** 問網頁更新前就在這台的成績要不要併進帳號。不擋同步；登出或換帳號時對話框會關掉，當作稍後再說 */
async function askAdded(e: SyncEngine, gate: AdoptionGate, counts: Partial<Record<Collection, number>>) {
  let saved = false;
  const save = async (c: AdoptionChoice) => {
    if (c === 'later' || saved || engine !== e) return;
    saved = true;
    await e.answerIntroduced(c);
  };
  const choice = await gate(counts, save, true);
  await save(choice);
  if (choice === 'merge' && engine === e) await e.sync({ full: true });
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

/**
 * 本機還沒同步過的資料筆數（合併資料的對話框用）。prev：同一個帳號之前的同步狀態（第一次同步做到一半），
 * 已經同步過或標成只留在這台的不算。
 */
export async function localCounts(prev?: StateSnapshot | null): Promise<Partial<Record<Collection, number>>> {
  const out: Partial<Record<Collection, number>> = {};
  for (const a of await collections()) {
    const c = a.collection;
    const items = await a.list();
    out[c] = prev ? items.filter((it) => prev.known[c]?.[it.id] === undefined && !prev.localOnly?.[c]?.[it.id]).length : items.length;
  }
  return out;
}
