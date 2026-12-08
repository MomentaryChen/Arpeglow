/**
 * 我的曲子：瀏覽器這一層（IndexedDB 儲存、跨頁面的變更通知、全站共用的曲庫）。
 * 純邏輯（SongLibrary、MemorySongStore）在 @arpeglow/midi-core/songLibrary。
 * 資料只在使用者自己的瀏覽器裡，不會上傳到伺服器。
 */
import { SongLibrary, type SongData, type SongMeta, type SongStore } from '@arpeglow/midi-core/songLibrary';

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

/** 同一頁、跨頁面（轉譜頁存、試聽頁列）共用；存檔後通知清單重新整理 */
const listeners = new Set<() => void>();
export const onSongsChanged = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
export const notifySongsChanged = () => listeners.forEach((fn) => fn());

let shared: Promise<SongLibrary | null> | null = null;

/** 瀏覽器的曲庫；不支援 IndexedDB 或打不開（例如部分隱私模式）時回 null，頁面照舊運作，只是不顯示清單 */
export function songLibrary(): Promise<SongLibrary | null> {
  shared ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') return null;
      return new SongLibrary(await IdbSongStore.open());
    } catch (e) {
      console.warn('[songs] IndexedDB unavailable', e);
      return null;
    }
  })();
  return shared;
}
