/**
 * 我的和弦譜（網頁）：存在瀏覽器的 IndexedDB。沒登入時資料只在這台裝置上；登入並開啟同步後，
 * 也會私人保存在伺服器上，只有自己看得到（docs/account-sync-design.md §7）。
 * 紀錄格式與清單邏輯（SheetStore）在 @arpeglow/midi-core/chordSheetStore，跟 App 共用；這裡只放 IndexedDB 底層。
 *
 * 資料庫結構和跟彈頁（/chords/play）的唯讀載入共用，不要任意改：
 * 資料庫 `arpeglow-chord-sheets`、版本 1、object store `sheets`、keyPath `id`，沒有索引。
 * 打不開 IndexedDB（例如部分隱私模式）時改用記憶體版：這次開著的頁面還能用，重新整理就沒了。
 */
import { MemorySheetBackend, SheetStore, type ChordSheetRecord, type SheetBackend } from '@arpeglow/midi-core/chordSheetStore';
import { noteLocalWrite } from '../sync/hooks';

export const DB_NAME = 'arpeglow-chord-sheets';
export const DB_VERSION = 1;
export const STORE = 'sheets';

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
export class IdbSheetBackend implements SheetBackend {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbSheetBackend> {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    const db = await req(r);
    // 別的分頁要升級資料庫時讓出連線
    db.onversionchange = () => db.close();
    return new IdbSheetBackend(db);
  }

  getAll() {
    return req(this.db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<ChordSheetRecord[]>);
  }
  get(id: string) {
    return req(this.db.transaction(STORE).objectStore(STORE).get(id) as IDBRequest<ChordSheetRecord | undefined>);
  }
  put(record: ChordSheetRecord) {
    const tx = this.db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    return done(tx);
  }
  delete(id: string) {
    const tx = this.db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    return done(tx);
  }
}

/** 使用者存檔、刪除時排進同步佇列（同步引擎套用雲端的變更時直接寫底層，不經過這裡） */
export class SyncedSheetBackend implements SheetBackend {
  constructor(private readonly inner: SheetBackend) {}
  getAll() {
    return this.inner.getAll();
  }
  get(id: string) {
    return this.inner.get(id);
  }
  async put(record: ChordSheetRecord) {
    await this.inner.put(record);
    noteLocalWrite('chordSheet', record.id, 'put');
  }
  async delete(id: string) {
    await this.inner.delete(id);
    noteLocalWrite('chordSheet', id, 'remove');
  }
}

let backend: Promise<{ backend: SheetBackend; persistent: boolean }> | null = null;
let shared: Promise<SheetStore> | null = null;

/** 底層儲存（同步引擎用，寫入不會排進同步佇列）；IndexedDB 打不開就退回記憶體版 */
export function sheetBackend(): Promise<{ backend: SheetBackend; persistent: boolean }> {
  backend ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      return { backend: await IdbSheetBackend.open(), persistent: true };
    } catch (e) {
      console.warn('[chord-sheets] IndexedDB unavailable, using memory', e);
      return { backend: new MemorySheetBackend(), persistent: false };
    }
  })();
  return backend;
}

/** 全站共用的和弦譜清單；IndexedDB 打不開就退回記憶體版（persistent = false） */
export function sheetStore(): Promise<SheetStore> {
  shared ??= sheetBackend().then(({ backend, persistent }) => new SheetStore(new SyncedSheetBackend(backend), persistent));
  return shared;
}
