/**
 * 我的曲子：開過的 MIDI、自己的錄音、存下來的轉譜結果，存在瀏覽器的 IndexedDB，下次直接從清單點開。
 * 資料只在使用者自己的瀏覽器裡，不會上傳到伺服器。
 *
 * - 以檔案內容當 key：同一個檔案再開一次只更新名稱與開啟時間，不會重複。
 * - 清單只讀 meta（songs），點開才讀檔案內容（songData），曲子多時清單也很快。
 * - 純邏輯（SongLibrary）和儲存（SongStore）分開：測試用記憶體版，瀏覽器用 IndexedDB 版。
 */
import type { Recording } from './recording';

export type SongSource = 'file' | 'recording' | 'transcription';

export interface SongMeta {
  /** 內容雜湊（songKey） */
  key: string;
  /** 顯示名稱（含副檔名，例如 Für Elise.mid） */
  name: string;
  source: SongSource;
  /** 檔案大小（bytes） */
  size: number;
  noteCount: number;
  /** 秒 */
  duration: number;
  /** 第一次存入的時間（epoch ms） */
  addedAt: number;
  /** 最後一次開啟或存入的時間：清單依這個排序 */
  openedAt: number;
}

export interface SongData {
  key: string;
  /** 標準 MIDI 檔的內容 */
  bytes: Uint8Array;
  /** 自己的錄音：保留原始資料，重新開啟時預覽仍套用延音踏板、也能再下載 */
  recording?: { rec: Recording; bpm: number };
}

export interface SongStore {
  list(): Promise<SongMeta[]>;
  getMeta(key: string): Promise<SongMeta | undefined>;
  getData(key: string): Promise<SongData | undefined>;
  /** meta 和 data 一起寫入；data 不給就只更新 meta */
  put(meta: SongMeta, data?: SongData): Promise<void>;
  delete(key: string): Promise<void>;
}

/** 最多存幾首：MIDI 通常幾十 KB，200 首也只有幾 MB */
export const MAX_SONGS = 200;

/**
 * 內容雜湊：兩組不同種子的 32 位元 FNV-1a 加上長度。
 * 不用 crypto.subtle：它只在 HTTPS / localhost 才有，而這裡只需要分辨使用者自己的幾百個檔案。
 */
export function songKey(bytes: Uint8Array): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 0x01000193);
    b = Math.imul(b ^ bytes[i], 0x01000193) ^ (b >>> 15);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${hex(a)}${hex(b)}-${bytes.length.toString(36)}`;
}

/** 最近開過的在前 */
export const sortSongs = (list: SongMeta[]) => [...list].sort((x, y) => y.openedAt - x.openedAt || x.name.localeCompare(y.name));

export interface SaveInput {
  name: string;
  source: SongSource;
  bytes: Uint8Array;
  noteCount: number;
  duration: number;
  recording?: SongData['recording'];
}

export type SaveResult = { status: 'added' | 'updated'; meta: SongMeta } | { status: 'full' };

export class SongLibrary {
  constructor(
    private readonly store: SongStore,
    private readonly now: () => number = Date.now,
    private readonly max = MAX_SONGS,
  ) {}

  async list(): Promise<SongMeta[]> {
    return sortSongs(await this.store.list());
  }

  /** 存入一首；已經有同樣內容的就只更新名稱與開啟時間（不重寫檔案內容） */
  async save(input: SaveInput): Promise<SaveResult> {
    const key = songKey(input.bytes);
    const t = this.now();
    const old = await this.store.getMeta(key);
    if (old) {
      const meta: SongMeta = { ...old, name: input.name, openedAt: t };
      await this.store.put(meta);
      return { status: 'updated', meta };
    }
    if ((await this.store.list()).length >= this.max) return { status: 'full' };
    const meta: SongMeta = {
      key,
      name: input.name,
      source: input.source,
      size: input.bytes.length,
      noteCount: input.noteCount,
      duration: input.duration,
      addedAt: t,
      openedAt: t,
    };
    const data: SongData = { key, bytes: input.bytes };
    if (input.recording) data.recording = input.recording;
    await this.store.put(meta, data);
    return { status: 'added', meta };
  }

  /** 從清單開啟：讀出內容並更新開啟時間；找不到（例如在別的分頁刪了）回 null */
  async open(key: string): Promise<{ meta: SongMeta; data: SongData } | null> {
    const [meta, data] = await Promise.all([this.store.getMeta(key), this.store.getData(key)]);
    if (!meta || !data) return null;
    const touched = { ...meta, openedAt: this.now() };
    await this.store.put(touched);
    return { meta: touched, data };
  }

  remove(key: string): Promise<void> {
    return this.store.delete(key);
  }
}

/** 記憶體版（測試用） */
export class MemorySongStore implements SongStore {
  readonly metas = new Map<string, SongMeta>();
  readonly datas = new Map<string, SongData>();
  async list() {
    return [...this.metas.values()];
  }
  async getMeta(key: string) {
    return this.metas.get(key);
  }
  async getData(key: string) {
    return this.datas.get(key);
  }
  async put(meta: SongMeta, data?: SongData) {
    this.metas.set(meta.key, meta);
    if (data) this.datas.set(data.key, data);
  }
  async delete(key: string) {
    this.metas.delete(key);
    this.datas.delete(key);
  }
}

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
