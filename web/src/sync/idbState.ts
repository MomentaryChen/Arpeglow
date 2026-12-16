import { emptyState, type StateSnapshot, type SyncState } from '@arpeglow/midi-core/sync/types';

/**
 * 每台裝置的同步狀態（cursor、帳號、已知 version、還沒送出的修改）：IndexedDB `arpeglow-sync`、版本 1、
 * object store `state`，一筆，key 是 'device'。不動其他資料庫（和弦譜、曲子、TAB 檔、練習紀錄的版本都維持 1）。
 * 打不開 IndexedDB 時用記憶體版：佇列重新整理就沒了，但下次載入頁面的完整同步會把沒同步過的項目再推一次。
 */

export const SYNC_DB = 'arpeglow-sync';
export const SYNC_DB_VERSION = 1;
const STORE = 'state';
const KEY = 'device';

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });

class IdbSyncState implements SyncState {
  constructor(private readonly db: IDBDatabase) {}
  async load(): Promise<StateSnapshot> {
    const s = await req(this.db.transaction(STORE).objectStore(STORE).get(KEY) as IDBRequest<StateSnapshot | undefined>);
    return s ?? emptyState(null);
  }
  save(s: StateSnapshot) {
    const tx = this.db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(s, KEY);
    return done(tx);
  }
}

class MemorySyncState implements SyncState {
  private s: StateSnapshot = emptyState(null);
  async load() {
    return JSON.parse(JSON.stringify(this.s)) as StateSnapshot;
  }
  async save(s: StateSnapshot) {
    this.s = JSON.parse(JSON.stringify(s)) as StateSnapshot;
  }
}

let shared: Promise<SyncState> | null = null;

export function syncState(): Promise<SyncState> {
  shared ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      const r = indexedDB.open(SYNC_DB, SYNC_DB_VERSION);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      const db = await req(r);
      db.onversionchange = () => db.close();
      return new IdbSyncState(db);
    } catch (e) {
      console.warn('[sync] IndexedDB unavailable, using memory', e);
      return new MemorySyncState();
    }
  })();
  return shared;
}

/** 登出（不論保留或清除）：同步狀態作廢，下次登入重新 adoption */
export async function resetSyncState(): Promise<void> {
  await (await syncState()).save(emptyState(null));
}
