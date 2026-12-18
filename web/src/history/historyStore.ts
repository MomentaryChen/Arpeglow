import { cleanTitle, dedupeNewest, isExpired, overCap, planRecord, type HistoryEntry } from '@arpeglow/midi-core/history';
import type { HistoryKind } from '@arpeglow/midi-core/sync/types';
import type { PracticeMode } from '@arpeglow/midi-core/instrumentProfiles';
import { beforeLocalReplace, noteLocalReplace, noteLocalWrite } from '../sync/hooks';

/**
 * 個人瀏覽紀錄「最近看過」（docs/account-sync-design.md §8）：存在瀏覽器的 IndexedDB。
 * 預設開啟；沒登入時只在這台裝置上，登入後私人同步到帳號（`history` collection）。
 * 跟伺服器的使用紀錄（events）是兩回事：這份只給使用者自己看，本站不拿來統計。
 *
 * 資料庫 `arpeglow-history`、版本 1、object store `entries`、keyPath `id`。打不開 IndexedDB 時用記憶體版（不同步）。
 * 關閉開關存在 localStorage `yt2midi.history`（'off'）；關閉時清除全部，之後不再記錄。
 * 這個檔案只在要記錄或顯示時才 import（lazy），首頁入口不包含它。
 */

export type { HistoryEntry, HistoryKind };

export const HISTORY_DB = 'arpeglow-history';
export const HISTORY_DB_VERSION = 1;
export const HISTORY_STORE = 'entries';
export const HISTORY_PREF_KEY = 'yt2midi.history';

export interface HistoryBackend {
  getAll(): Promise<HistoryEntry[]>;
  get(id: string): Promise<HistoryEntry | undefined>;
  put(e: HistoryEntry): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

/** 有沒有開啟（預設開啟） */
export function isHistoryEnabled(): boolean {
  try {
    return localStorage.getItem(HISTORY_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const listeners = new Set<() => void>();

/** 紀錄變了（新增、刪除、雲端同步）：顯示清單的地方重讀 */
export function onHistoryChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function notifyHistoryChange() {
  for (const fn of listeners) {
    try {
      fn();
    } catch (e) {
      console.warn('[history] listener failed', e);
    }
  }
}

export class HistoryStore {
  constructor(
    private readonly backend: HistoryBackend,
    readonly persistent: boolean,
    private readonly now: () => number = Date.now,
    private readonly makeId: () => string = newId,
    private readonly enabled: () => boolean = isHistoryEnabled,
  ) {}

  /** 記下使用者開了什麼。關閉時什麼都不做 */
  async record(kind: HistoryKind, ref: string, title: string): Promise<HistoryEntry | null> {
    if (!this.enabled() || !ref) return null;
    const entry: HistoryEntry = { id: this.makeId(), kind, ref: ref.slice(0, 200), title: cleanTitle(title), openedAt: this.now() };
    const plan = planRecord(await this.backend.getAll(), entry);
    // 重開同一個：換成新的一筆，舊的那筆刪掉（同步刪除；只能新增或刪除的 collection，§7.1）。
    // 先存新的再刪舊的：中間任何時候看都至少有一筆（合併資料的對話框標「只留在這台」時才不會兩筆都沒看到）。
    // 同步那邊一起處理：舊的是只留在這台的，新的也只留在這台（§7.5）；標記在寫入本機之前就存好
    if (plan.remove.length) await beforeLocalReplace('history', plan.remove, entry.id);
    await this.backend.put(entry);
    for (const id of plan.remove) await this.backend.delete(id);
    if (plan.remove.length) noteLocalReplace('history', plan.remove, entry.id);
    else noteLocalWrite('history', entry.id, 'put');
    // 超過上限：本機丟掉最舊的，不送刪除（伺服器自己也會刪最舊的）
    for (const id of plan.evict) await this.backend.delete(id);
    notifyHistoryChange();
    return entry;
  }

  /** 全部，最新的在前。過了 30 天的影片紀錄在這裡刪掉（同步刪除） */
  async list(): Promise<HistoryEntry[]> {
    const all = await this.backend.getAll();
    const t = this.now();
    const expired = all.filter((e) => isExpired(e, t));
    for (const e of expired) {
      await this.backend.delete(e.id);
      noteLocalWrite('history', e.id, 'remove');
    }
    const live = all.filter((e) => !isExpired(e, t));
    const evict = new Set(overCap(live));
    for (const id of evict) await this.backend.delete(id);
    // 只留在這台的紀錄（合併時選了只留在這台）可能跟雲端來的同一個項目並存：顯示時只列最新的
    return dedupeNewest(live.filter((e) => !evict.has(e.id)));
  }

  /** 刪一筆（有同步時雲端上的也刪） */
  async remove(id: string): Promise<void> {
    await this.backend.delete(id);
    noteLocalWrite('history', id, 'remove');
    notifyHistoryChange();
  }

  /** 「清除瀏覽紀錄」：全部刪掉；有同步時雲端上的也一起刪 */
  async clear(): Promise<void> {
    const ids = (await this.backend.getAll()).map((e) => e.id);
    await this.backend.clear();
    for (const id of ids) noteLocalWrite('history', id, 'remove');
    notifyHistoryChange();
  }

  /** 開關。關閉 = 清除全部並停止記錄 */
  async setEnabled(on: boolean): Promise<void> {
    try {
      if (on) localStorage.removeItem(HISTORY_PREF_KEY);
      else localStorage.setItem(HISTORY_PREF_KEY, 'off');
    } catch {
      // 存不了設定（隱私模式）：這次照樣清除
    }
    if (!on) await this.clear();
    else notifyHistoryChange();
  }
}

export class MemoryHistoryBackend implements HistoryBackend {
  readonly records = new Map<string, HistoryEntry>();
  async getAll() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }
  async get(id: string) {
    const r = this.records.get(id);
    return r ? { ...r } : undefined;
  }
  async put(e: HistoryEntry) {
    this.records.set(e.id, { ...e });
  }
  async delete(id: string) {
    this.records.delete(id);
  }
  async clear() {
    this.records.clear();
  }
}

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

class IdbHistoryBackend implements HistoryBackend {
  private constructor(private readonly db: IDBDatabase) {}
  static async open(): Promise<IdbHistoryBackend> {
    const r = indexedDB.open(HISTORY_DB, HISTORY_DB_VERSION);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(HISTORY_STORE)) r.result.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
    };
    const db = await req(r);
    db.onversionchange = () => db.close();
    return new IdbHistoryBackend(db);
  }
  private store(mode: IDBTransactionMode) {
    return this.db.transaction(HISTORY_STORE, mode).objectStore(HISTORY_STORE);
  }
  getAll() {
    return req(this.store('readonly').getAll() as IDBRequest<HistoryEntry[]>);
  }
  get(id: string) {
    return req(this.store('readonly').get(id) as IDBRequest<HistoryEntry | undefined>);
  }
  async put(e: HistoryEntry) {
    await req(this.store('readwrite').put(e));
  }
  async delete(id: string) {
    await req(this.store('readwrite').delete(id));
  }
  async clear() {
    await req(this.store('readwrite').clear());
  }
}

let backend: Promise<{ backend: HistoryBackend; persistent: boolean }> | null = null;
let shared: Promise<HistoryStore> | null = null;

/** 底層儲存（同步引擎用，寫入不會排進同步佇列）；IndexedDB 打不開就退回記憶體版 */
export function historyBackend(): Promise<{ backend: HistoryBackend; persistent: boolean }> {
  backend ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      return { backend: await IdbHistoryBackend.open(), persistent: true };
    } catch (e) {
      console.warn('[history] IndexedDB unavailable, using memory', e);
      return { backend: new MemoryHistoryBackend(), persistent: false };
    }
  })();
  return backend;
}

export function historyStore(): Promise<HistoryStore> {
  shared ??= historyBackend().then(({ backend, persistent }) => new HistoryStore(backend, persistent));
  return shared;
}

/** 記下使用者開了什麼（失敗不影響頁面） */
export async function recordHistory(kind: HistoryKind, ref: string, title: string): Promise<void> {
  try {
    await (await historyStore()).record(kind, ref, title);
  } catch (e) {
    console.warn('[history] record failed', e);
  }
}

/**
 * 點「最近看過」的一筆要去哪裡；影片沒有自己的網址，由呼叫的地方處理（用標題搜尋）。
 * 我的曲子在目前樂器的練習頁開：鋼琴模式到 /midi，吉他、烏克麗麗模式到 TAB 指彈（/tab），不會被送到另一個模式的頁面。
 */
export function historyHref(e: Pick<HistoryEntry, 'kind' | 'ref'>, mode: PracticeMode = 'notes'): string | null {
  const q = (k: string) => new URLSearchParams({ [k]: e.ref }).toString();
  switch (e.kind) {
    case 'chordSheet':
      return `/chords/play?${q('id')}`;
    case 'demo':
      return `/chords/play?${q('demo')}`;
    case 'song':
      return mode === 'chords' ? `/tab?${q('song')}` : `/midi?${q('song')}`;
    case 'tab':
      return `/tab?${q('file')}`;
    default:
      return null;
  }
}
