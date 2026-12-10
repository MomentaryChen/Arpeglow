/**
 * 我的和弦譜：存在瀏覽器的 IndexedDB，資料只在這台裝置上，不會上傳。
 *
 * 資料庫結構和跟彈頁（/chords/play）的唯讀載入共用，不要任意改：
 * 資料庫 `arpeglow-chord-sheets`、版本 1、object store `sheets`、keyPath `id`，沒有索引。
 * 打不開 IndexedDB（例如部分隱私模式）時改用記憶體版：這次開著的頁面還能用，重新整理就沒了。
 */

export type SheetInstrument = 'guitar' | 'ukulele';

export interface ChordSheetRecord {
  id: string;
  title: string;
  /** 和弦譜原文 */
  text: string;
  instrument?: SheetInstrument;
  createdAt: number;
  updatedAt: number;
}

/** 新增或更新時給的內容；沒有 id 就是新增 */
export interface SheetDraft {
  id?: string;
  title: string;
  text: string;
  instrument?: SheetInstrument;
}

/** 底層儲存：只做讀寫，不管時間與排序 */
export interface SheetBackend {
  getAll(): Promise<ChordSheetRecord[]>;
  get(id: string): Promise<ChordSheetRecord | undefined>;
  put(record: ChordSheetRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

export const DB_NAME = 'arpeglow-chord-sheets';
export const DB_VERSION = 1;
export const STORE = 'sheets';

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 和弦譜清單：列出（最新的在前）、讀、存、刪 */
export class SheetStore {
  constructor(
    private readonly backend: SheetBackend,
    /** 記憶體版：重新整理就不見，頁面要提醒使用者 */
    readonly persistent: boolean,
    private readonly now: () => number = Date.now,
    private readonly makeId: () => string = newId,
  ) {}

  /** 最近編輯的在前 */
  async list(): Promise<ChordSheetRecord[]> {
    const all = await this.backend.getAll();
    return all.sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
  }

  get(id: string): Promise<ChordSheetRecord | undefined> {
    return this.backend.get(id);
  }

  /** 新增或更新；更新時保留 id 與 createdAt。回傳存進去的那筆 */
  async save(draft: SheetDraft): Promise<ChordSheetRecord> {
    const t = this.now();
    const old = draft.id ? await this.backend.get(draft.id) : undefined;
    const record: ChordSheetRecord = {
      id: old?.id ?? draft.id ?? this.makeId(),
      title: draft.title,
      text: draft.text,
      createdAt: old?.createdAt ?? t,
      updatedAt: t,
    };
    // 在鋼琴模式下編輯：沿用原本記的樂器
    const instrument = draft.instrument ?? old?.instrument;
    if (instrument) record.instrument = instrument;
    await this.backend.put(record);
    return record;
  }

  /** 原樣寫回（刪除後「復原」用，時間不變） */
  restore(record: ChordSheetRecord): Promise<void> {
    return this.backend.put({ ...record });
  }

  delete(id: string): Promise<void> {
    return this.backend.delete(id);
  }
}

/** 記憶體版：測試、或瀏覽器不給用 IndexedDB 時 */
export class MemorySheetBackend implements SheetBackend {
  readonly records = new Map<string, ChordSheetRecord>();
  async getAll() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }
  async get(id: string) {
    const r = this.records.get(id);
    return r ? { ...r } : undefined;
  }
  async put(record: ChordSheetRecord) {
    this.records.set(record.id, { ...record });
  }
  async delete(id: string) {
    this.records.delete(id);
  }
}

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

let shared: Promise<SheetStore> | null = null;

/** 全站共用的和弦譜清單；IndexedDB 打不開就退回記憶體版（persistent = false） */
export function sheetStore(): Promise<SheetStore> {
  shared ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      return new SheetStore(await IdbSheetBackend.open(), true);
    } catch (e) {
      console.warn('[chord-sheets] IndexedDB unavailable, using memory', e);
      return new SheetStore(new MemorySheetBackend(), false);
    }
  })();
  return shared;
}
