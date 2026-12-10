/**
 * TAB 指彈「最近開過的檔案」：存在瀏覽器的 IndexedDB，資料只在這台裝置上，不會上傳。
 *
 * 資料庫 `arpeglow-tab-files`、版本 1、object store `files`、keyPath `id`，沒有索引。
 * 每筆：id（檔案內容的雜湊）、name（檔名）、kind（'tab' | 'midi'）、size（位元組）、
 * bytes（檔案內容 ArrayBuffer）、track（上次選的音軌，沒有是 null）、addedAt、openedAt（毫秒時間戳）。
 * 最多留 MAX_TAB_FILES 筆，超過就刪掉最久沒開的。
 * 打不開 IndexedDB（例如部分隱私模式）時改用記憶體版：這次開著的頁面還能用，重新整理就沒了。
 */

export type TabFileKind = 'tab' | 'midi';

export interface TabFileRecord {
  id: string;
  name: string;
  kind: TabFileKind;
  size: number;
  bytes: ArrayBuffer;
  /** 上次選的音軌（TAB 檔有好幾軌時） */
  track: number | null;
  addedAt: number;
  openedAt: number;
}

/** 清單不需要檔案內容 */
export type TabFileMeta = Omit<TabFileRecord, 'bytes'>;

export const DB_NAME = 'arpeglow-tab-files';
export const DB_VERSION = 1;
export const STORE = 'files';
export const MAX_TAB_FILES = 20;

export interface TabFileBackend {
  getAll(): Promise<TabFileRecord[]>;
  get(id: string): Promise<TabFileRecord | undefined>;
  put(record: TabFileRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

export class TabFileStore {
  constructor(
    private readonly backend: TabFileBackend,
    /** 記憶體版：重新整理就不見，頁面要提醒使用者 */
    readonly persistent: boolean,
    private readonly now: () => number = Date.now,
  ) {}

  /** 最近開過的在前 */
  async list(): Promise<TabFileMeta[]> {
    const all = await this.backend.getAll();
    return all.sort((a, b) => b.openedAt - a.openedAt).map(({ bytes: _bytes, ...meta }) => meta);
  }

  get(id: string): Promise<TabFileRecord | undefined> {
    return this.backend.get(id);
  }

  /** 開了一個檔：新的就存起來，舊的更新開啟時間。超過上限刪掉最久沒開的 */
  async remember(input: { id: string; name: string; kind: TabFileKind; bytes: Uint8Array; track?: number | null }): Promise<TabFileRecord> {
    const t = this.now();
    const old = await this.backend.get(input.id);
    const copy = input.bytes.slice().buffer;
    const record: TabFileRecord = {
      id: input.id,
      name: input.name,
      kind: input.kind,
      size: input.bytes.byteLength,
      bytes: copy,
      track: input.track ?? old?.track ?? null,
      addedAt: old?.addedAt ?? t,
      openedAt: t,
    };
    await this.backend.put(record);
    const all = await this.list();
    for (const extra of all.slice(MAX_TAB_FILES)) await this.backend.delete(extra.id);
    return record;
  }

  /** 記住選的音軌 */
  async setTrack(id: string, track: number): Promise<void> {
    const old = await this.backend.get(id);
    if (old) await this.backend.put({ ...old, track });
  }

  delete(id: string): Promise<void> {
    return this.backend.delete(id);
  }
}

export class MemoryTabFileBackend implements TabFileBackend {
  readonly records = new Map<string, TabFileRecord>();
  async getAll() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }
  async get(id: string) {
    const r = this.records.get(id);
    return r ? { ...r } : undefined;
  }
  async put(record: TabFileRecord) {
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

export class IdbTabFileBackend implements TabFileBackend {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbTabFileBackend> {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    const db = await req(r);
    db.onversionchange = () => db.close();
    return new IdbTabFileBackend(db);
  }

  getAll() {
    return req(this.db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<TabFileRecord[]>);
  }
  get(id: string) {
    return req(this.db.transaction(STORE).objectStore(STORE).get(id) as IDBRequest<TabFileRecord | undefined>);
  }
  put(record: TabFileRecord) {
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

let shared: Promise<TabFileStore> | null = null;

export function tabFileStore(): Promise<TabFileStore> {
  shared ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      return new TabFileStore(await IdbTabFileBackend.open(), true);
    } catch (e) {
      console.warn('[tab-files] IndexedDB unavailable, using memory', e);
      return new TabFileStore(new MemoryTabFileBackend(), false);
    }
  })();
  return shared;
}
