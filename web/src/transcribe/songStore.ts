/**
 * 我的曲子：瀏覽器這一層（IndexedDB 儲存、跨頁面的變更通知、全站共用的曲庫）。
 * 純邏輯（SongLibrary、MemorySongStore）在 @arpeglow/midi-core/songLibrary。
 * 沒登入時資料只在使用者自己的瀏覽器裡；登入並開啟同步後，MIDI 與曲子資訊也會私人保存在伺服器上，
 * 只有自己看得到（docs/account-sync-design.md §7）。錄音的聲音本身從來不存。
 */
import { SongLibrary, type SongData, type SongMeta, type SongStore } from '@arpeglow/midi-core/songLibrary';
import { noteLocalWrite } from '../sync/hooks';

const DB_NAME = 'yt2midi';
const DB_VERSION = 1;
const META = 'songs';
const DATA = 'songData';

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

/** IndexedDB 版 */
export class IdbSongStore implements SongStore {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbSongStore> {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA, { keyPath: 'key' });
    };
    const db = await req(r);
    // 別的分頁要升級資料庫時讓出連線
    db.onversionchange = () => db.close();
    return new IdbSongStore(db);
  }

  list() {
    return req(this.db.transaction(META).objectStore(META).getAll() as IDBRequest<SongMeta[]>);
  }
  getMeta(key: string) {
    return req(this.db.transaction(META).objectStore(META).get(key) as IDBRequest<SongMeta | undefined>);
  }
  getData(key: string) {
    return req(this.db.transaction(DATA).objectStore(DATA).get(key) as IDBRequest<SongData | undefined>);
  }
  put(meta: SongMeta, data?: SongData) {
    const tx = this.db.transaction(data ? [META, DATA] : [META], 'readwrite');
    tx.objectStore(META).put(meta);
    if (data) tx.objectStore(DATA).put(data);
    return done(tx);
  }
  delete(key: string) {
    const tx = this.db.transaction([META, DATA], 'readwrite');
    tx.objectStore(META).delete(key);
    tx.objectStore(DATA).delete(key);
    return done(tx);
  }
}

/** 會同步的 meta 欄位（key、size 由內容決定；openedAt 每次開啟都變，不同步） */
const syncedMeta = (m: SongMeta) =>
  JSON.stringify([m.name, m.source, m.noteCount, m.duration, m.addedAt, !!m.pinned, m.pinned ? m.pinnedAt ?? null : null, m.sourceInstrument ?? null]);

/** 使用者存入、改名、釘選、刪除時排進同步佇列；只是打開（openedAt）不排（同步引擎直接寫底層，不經過這裡） */
export class SyncedSongStore implements SongStore {
  constructor(private readonly inner: SongStore) {}
  list() {
    return this.inner.list();
  }
  getMeta(key: string) {
    return this.inner.getMeta(key);
  }
  getData(key: string) {
    return this.inner.getData(key);
  }
  async put(meta: SongMeta, data?: SongData) {
    const old = await this.inner.getMeta(meta.key);
    await this.inner.put(meta, data);
    if (!old) noteLocalWrite('song', meta.key, ...(data ? (['put', 'putBlob'] as const) : (['put'] as const)));
    else if (syncedMeta(old) !== syncedMeta(meta)) noteLocalWrite('song', meta.key, 'put');
  }
  async delete(key: string) {
    await this.inner.delete(key);
    noteLocalWrite('song', key, 'remove');
  }
}

/** 同一頁、跨頁面（轉譜頁存、試聽頁列）共用；存檔後通知清單重新整理 */
const listeners = new Set<() => void>();
export const onSongsChanged = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
export const notifySongsChanged = () => listeners.forEach((fn) => fn());

let backend: Promise<SongStore | null> | null = null;
let shared: Promise<SongLibrary | null> | null = null;

/** 底層儲存（同步引擎用，寫入不會排進同步佇列）；打不開回 null */
export function songBackend(): Promise<SongStore | null> {
  backend ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') return null;
      return await IdbSongStore.open();
    } catch (e) {
      console.warn('[songs] IndexedDB unavailable', e);
      return null;
    }
  })();
  return backend;
}

/** 瀏覽器的曲庫；不支援 IndexedDB 或打不開（例如部分隱私模式）時回 null，頁面照舊運作，只是不顯示清單 */
export function songLibrary(): Promise<SongLibrary | null> {
  shared ??= songBackend().then((s) => (s ? new SongLibrary(new SyncedSongStore(s)) : null));
  return shared;
}
