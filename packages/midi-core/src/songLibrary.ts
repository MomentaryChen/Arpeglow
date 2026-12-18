/**
 * 我的曲子：開過的 MIDI、自己的錄音、存下來的轉譜結果，存在瀏覽器的 IndexedDB，下次直接從清單點開。
 * 沒登入時資料只在使用者自己的瀏覽器裡；登入並開啟同步後，也會私人保存在伺服器上、只有自己看得到
 * （docs/account-sync-design.md §7）。
 *
 * - 以檔案內容當 key：同一個檔案再開一次只更新名稱與開啟時間，不會重複。
 * - 清單只讀 meta（songs），點開才讀檔案內容（songData），曲子多時清單也很快。
 * - 純邏輯（SongLibrary）和儲存（SongStore）分開：測試用記憶體版，瀏覽器用 IndexedDB 版
 *   （IdbSongStore，在 web/src/transcribe/songStore.ts，不在這個套件裡）。
 */
import type { InstrumentId } from './instrument';
import type { Recording } from './recording';

export type SongSource = 'file' | 'recording' | 'transcription';

/** 轉譜時使用者說的「影片裡的樂器」：決定後處理參數，也決定打開練習時預設的樂器 */
export type SourceInstrument = 'piano' | 'guitar' | 'other';

export const SOURCE_INSTRUMENTS: readonly SourceInstrument[] = ['piano', 'guitar', 'other'];

export const isSourceInstrument = (v: unknown): v is SourceInstrument =>
  v === 'piano' || v === 'guitar' || v === 'other';

/** 舊資料（或不是轉譜來的曲子）沒有這個欄位，一律當成鋼琴 */
export const sourceInstrumentOf = (meta: Pick<SongMeta, 'sourceInstrument'>): SourceInstrument =>
  isSourceInstrument(meta.sourceInstrument) ? meta.sourceInstrument : 'piano';

/**
 * 來源樂器對應的弦樂器；null = 沒有（鋼琴、「其他（人聲、混合）」）。
 * TAB 指彈頁用它決定預設練法：吉他轉譜的曲子在吉他上照原譜彈。
 */
export function practiceInstrumentForSource(source: SourceInstrument): Extract<InstrumentId, 'guitar'> | null {
  return source === 'guitar' ? 'guitar' : null;
}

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
  /** 最後一次開啟或存入的時間：沒釘選的曲子依這個排序 */
  openedAt: number;
  /** 釘在清單最前面 */
  pinned?: boolean;
  /** 釘選的時間（epoch ms），最近釘的排更前面 */
  pinnedAt?: number;
  /** 轉譜來源的樂器（只有轉譜結果才寫）；舊資料沒有，讀取時用 sourceInstrumentOf 當成鋼琴 */
  sourceInstrument?: SourceInstrument;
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

/** 釘選的在最前面（最近釘的優先），其餘最近開過的在前 */
export const sortSongs = (list: SongMeta[]) =>
  [...list].sort((x, y) => {
    const pin = Number(!!y.pinned) - Number(!!x.pinned);
    if (pin) return pin;
    if (x.pinned && y.pinned && (x.pinnedAt ?? 0) !== (y.pinnedAt ?? 0)) return (y.pinnedAt ?? 0) - (x.pinnedAt ?? 0);
    return y.openedAt - x.openedAt || x.name.localeCompare(y.name);
  });

export interface SaveInput {
  name: string;
  source: SongSource;
  bytes: Uint8Array;
  noteCount: number;
  duration: number;
  recording?: SongData['recording'];
  /** 轉譜來源的樂器；同一個檔案再存一次時也會更新 */
  sourceInstrument?: SourceInstrument;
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
      if (input.sourceInstrument) meta.sourceInstrument = input.sourceInstrument;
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
    if (input.sourceInstrument) meta.sourceInstrument = input.sourceInstrument;
    const data: SongData = { key, bytes: input.bytes };
    if (input.recording) data.recording = input.recording;
    await this.store.put(meta, data);
    return { status: 'added', meta };
  }

  /** 從清單開啟：讀出內容並更新開啟時間；找不到（例如在別的分頁刪了）回 null */
  async open(key: string): Promise<{ meta: SongMeta; data: SongData } | null> {
    const row = await this.read(key);
    if (!row) return null;
    const touched = { ...row.meta, openedAt: this.now() };
    await this.store.put(touched);
    return { meta: touched, data: row.data };
  }

  /** 讀出內容，不改開啟時間（匯出備份用；點開清單請用 open） */
  async read(key: string): Promise<{ meta: SongMeta; data: SongData } | null> {
    const [meta, data] = await Promise.all([this.store.getMeta(key), this.store.getData(key)]);
    if (!meta || !data) return null;
    return { meta, data };
  }

  remove(key: string): Promise<void> {
    return this.store.delete(key);
  }

  /** 釘選或取消。pinnedAt 不給就用現在；取消時清掉釘選時間 */
  async setPinned(key: string, pinned: boolean, pinnedAt?: number): Promise<SongMeta | null> {
    const meta = await this.store.getMeta(key);
    if (!meta) return null;
    const next: SongMeta = pinned
      ? { ...meta, pinned: true, pinnedAt: pinnedAt ?? this.now() }
      : { ...meta, pinned: false, pinnedAt: undefined };
    await this.store.put(next);
    return next;
  }

  async togglePin(key: string): Promise<SongMeta | null> {
    const meta = await this.store.getMeta(key);
    if (!meta) return null;
    return this.setPinned(key, !meta.pinned);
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
