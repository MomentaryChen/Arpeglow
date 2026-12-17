/**
 * 我的和弦譜（網頁與 App 共用）：紀錄格式、清單邏輯（SheetStore）與可替換的底層儲存（SheetBackend）。
 * 資料存在這台裝置上；只有登入並開啟同步時，才會私人保存在伺服器上、只有自己看得到
 * （網頁的同步在 web/src/sync，docs/account-sync-design.md §7）。
 *
 * 底層由各平台注入，格式不要任意改（改了就要搬使用者的資料）：
 * - 網頁：IndexedDB（web/src/chords/sheetStore.ts 的 IdbSheetBackend），每筆紀錄原樣存一筆。
 * - App：一個 JSON 檔（下面的 JsonSheetBackend，檔案由 mobile/src/storage 用 expo-file-system 提供）。
 * - 測試、或存不了的時候：MemorySheetBackend。
 * 兩邊紀錄欄位一樣，之後要在網頁與 App 之間搬譜可以直接用。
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

/** App 存檔的檔名（文件資料夾裡） */
export const SHEETS_FILE = 'chord-sheets.json';
/** 檔案格式版本：之後改格式時用來判斷 */
export const SHEETS_FILE_VERSION = 1;

function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 和弦譜清單：列出（最新的在前）、讀、存、刪 */
export class SheetStore {
  constructor(
    private readonly backend: SheetBackend,
    /** 記憶體版：重新整理（網頁）或關掉 App 就不見，頁面要提醒使用者 */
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

/** 記憶體版：測試、或打不開 IndexedDB／檔案讀寫失敗時 */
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

/** 一個文字檔：沒有檔案時 read 回 null */
export interface TextFileLike {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

function isRecord(v: unknown): v is ChordSheetRecord {
  const o = v as ChordSheetRecord | null;
  return (
    !!o &&
    typeof o === 'object' &&
    typeof o.id === 'string' &&
    typeof o.title === 'string' &&
    typeof o.text === 'string' &&
    typeof o.createdAt === 'number' &&
    typeof o.updatedAt === 'number'
  );
}

/** 讀存檔：格式不對的整個檔或單筆都略過，不丟例外 */
export function parseSheetsFile(raw: string | null): ChordSheetRecord[] {
  if (!raw) return [];
  try {
    const o = JSON.parse(raw) as { sheets?: unknown };
    const list = Array.isArray(o?.sheets) ? o.sheets : [];
    return list.filter(isRecord).map((r) => {
      const rec: ChordSheetRecord = { id: r.id, title: r.title, text: r.text, createdAt: r.createdAt, updatedAt: r.updatedAt };
      if (r.instrument === 'guitar' || r.instrument === 'ukulele') rec.instrument = r.instrument;
      return rec;
    });
  } catch {
    return [];
  }
}

export function serializeSheetsFile(records: readonly ChordSheetRecord[]): string {
  return JSON.stringify({ version: SHEETS_FILE_VERSION, sheets: records });
}

/**
 * 整份清單放在一個 JSON 檔：第一次用到時讀進記憶體，每次改動整份寫回。
 * 和弦譜是純文字，幾百首也只有幾百 KB，整份寫回比較簡單也不怕寫一半。
 * 寫入一次一個（排隊），後寫的不會被先寫的蓋掉。
 */
export class JsonSheetBackend implements SheetBackend {
  private cache: Map<string, ChordSheetRecord> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly file: TextFileLike) {}

  private async load(): Promise<Map<string, ChordSheetRecord>> {
    if (!this.cache) {
      const list = parseSheetsFile(await this.file.read());
      this.cache = new Map(list.map((r) => [r.id, r]));
    }
    return this.cache;
  }

  private flush(): Promise<void> {
    const snapshot = serializeSheetsFile([...(this.cache?.values() ?? [])]);
    this.queue = this.queue.catch(() => {}).then(() => this.file.write(snapshot));
    return this.queue;
  }

  async getAll() {
    return [...(await this.load()).values()].map((r) => ({ ...r }));
  }
  async get(id: string) {
    const r = (await this.load()).get(id);
    return r ? { ...r } : undefined;
  }
  async put(record: ChordSheetRecord) {
    (await this.load()).set(record.id, { ...record });
    await this.flush();
  }
  async delete(id: string) {
    (await this.load()).delete(id);
    await this.flush();
  }
}
