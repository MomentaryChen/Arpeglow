import type { ChordSheetRecord } from '../chordSheetStore';
import type { SongData, SongMeta } from '../songLibrary';

/**
 * 雲端同步的共用型別（docs/account-sync-design.md §7）：伺服器（G2）、同步引擎（G3）、各平台 adapter 共用。
 * 這裡只有型別與很小的純函式，沒有同步邏輯（引擎在 sync/engine.ts，G3）。
 * 刻意不 import web 的型別（midi-core 不能依賴 web）：和弦練習紀錄、TAB 檔用結構描述。
 */

// ---------- collection（封閉清單，§7.1）----------

export const COLLECTIONS = ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const isCollection = (v: unknown): v is Collection => typeof v === 'string' && (COLLECTIONS as readonly string[]).includes(v);

export type Mutability = 'mutable' | 'createDelete' | 'blobImmutable';

export interface CollectionRule {
  /** mutable：可以改（會衝突）；createDelete：只能新增或刪除，不會衝突；blobImmutable：blob 不變，meta 後寫的贏 */
  mutability: Mutability;
  /** 有沒有 blob（曲子的 MIDI、TAB 檔） */
  hasBlob: boolean;
  /** data（JSON）序列化後的上限（bytes） */
  maxDataBytes: number;
  /** blob 上限（bytes）；沒有 blob 是 0 */
  maxBlobBytes: number;
  /** 項目數上限 */
  maxItems: number;
  /** 超過 maxItems 時：refuse = 拒絕新增；pruneOldest = 刪掉最舊的（只用在 createDelete） */
  overflow: 'refuse' | 'pruneOldest';
  /** item_id 長度上限 */
  maxIdLength: number;
}

const KB = 1024;
const MB = 1024 * 1024;

/** §7.1 的表。伺服器與用戶端都用這份，不要各自寫死數字 */
export const COLLECTION_RULES: Readonly<Record<Collection, CollectionRule>> = {
  chordSheet: { mutability: 'mutable', hasBlob: false, maxDataBytes: 128 * KB, maxBlobBytes: 0, maxItems: 1000, overflow: 'refuse', maxIdLength: 64 },
  chordPractice: { mutability: 'createDelete', hasBlob: false, maxDataBytes: 4 * KB, maxBlobBytes: 0, maxItems: 5000, overflow: 'pruneOldest', maxIdLength: 64 },
  song: { mutability: 'blobImmutable', hasBlob: true, maxDataBytes: 512 * KB, maxBlobBytes: 2 * MB, maxItems: 200, overflow: 'refuse', maxIdLength: 64 },
  tabFile: { mutability: 'blobImmutable', hasBlob: true, maxDataBytes: 4 * KB, maxBlobBytes: 10 * MB, maxItems: 200, overflow: 'refuse', maxIdLength: 64 },
  history: { mutability: 'createDelete', hasBlob: false, maxDataBytes: 2 * KB, maxBlobBytes: 0, maxItems: 500, overflow: 'pruneOldest', maxIdLength: 64 },
};

/** item_id：1–maxIdLength 個可見 ASCII（不含空白、斜線、反斜線、?、#、%，也不能全是點），可以直接放進網址路徑 */
export function isValidItemId(c: Collection, id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= COLLECTION_RULES[c].maxIdLength &&
    /^[A-Za-z0-9._~:@!$&'()*+,;=-]+$/.test(id) &&
    !/^\.+$/.test(id)
  );
}

// ---------- 各 collection 的 data（§7.1）----------

/** 我的和弦譜：ChordSheetRecord 去掉 id */
export type ChordSheetData = Omit<ChordSheetRecord, 'id'>;

/** 和弦練習紀錄：web 的 PracticeSession 去掉 id（型別在 web/src/chords/practiceRecords.ts，這裡只描述必要欄位） */
export interface ChordPracticeData {
  title: string;
  instrument: 'guitar' | 'ukulele';
  /** epoch ms；「保留最新 5,000 筆」依這個排序 */
  startedAt: number;
  [field: string]: unknown;
}

/** 我的曲子：SongMeta 去掉 key、size 與每次開啟都會變的 openedAt；自己的錄音另外帶 recording。MIDI bytes 是 blob */
export type SongSyncData = Omit<SongMeta, 'key' | 'size' | 'openedAt'> & { recording?: SongData['recording'] };

/** 最近開過的 TAB 檔：檔案內容是 blob；openedAt 不同步 */
export interface TabFileData {
  name: string;
  kind: 'tab' | 'midi';
  track?: number | null;
  addedAt: number;
}

export type HistoryKind = 'video' | 'chordSheet' | 'demo' | 'song' | 'tab';
/** 個人瀏覽紀錄（§8）：同一個 kind + ref 只留最新的 */
export interface HistoryData {
  kind: HistoryKind;
  ref: string;
  title: string;
  openedAt: number;
}

export interface CollectionData {
  chordSheet: ChordSheetData;
  chordPractice: ChordPracticeData;
  song: SongSyncData;
  tabFile: TabFileData;
  history: HistoryData;
}

// ---------- API（§7.2、§7.3）----------

/** 伺服器上的一筆（pull 回來的樣子）。deleted = true 的 tombstone 沒有 data */
export interface RemoteItem<C extends Collection = Collection> {
  collection: C;
  id: string;
  version: number;
  deleted: boolean;
  /** ISO 8601 */
  updatedAt: string;
  data: CollectionData[C] | null;
  hasBlob: boolean;
  blobSize: number;
}

/** GET /api/sync/changes?since=&limit= */
export interface ChangesPage {
  items: RemoteItem[];
  /** 這一頁最大的 version；沒有項目時等於 since */
  cursor: number;
  more: boolean;
  /** since 早於已清除的 tombstone：丟掉 cursor，從 0 全部重拉並與本機比對，不套用刪除 */
  resync: boolean;
}

/** PUT /api/sync/items/:collection/:id 的 body */
export interface PutItemRequest<C extends Collection = Collection> {
  /** 上次看到的 version；0 = 「我認為伺服器沒有這筆」 */
  baseVersion: number;
  data: CollectionData[C];
}

/** 寫入成功（PUT item、PUT blob、DELETE）：200 */
export interface PutOk {
  version: number;
}

/**
 * 409：baseVersion 不符。錯誤格式沿用伺服器既有的 AppError（{ error: code, message? }），另外帶目前的項目。
 */
export interface ConflictResponse {
  error: 'CONFLICT';
  message?: string;
  current: RemoteItem;
}

/** 引擎看到的寫入結果 */
export type PutResult = { ok: true; version: number } | { ok: false; conflict: RemoteItem };

/**
 * 同步 API 的錯誤代碼（{ error: code } 的 code），HTTP 狀態見 docs/account-sync-design.md §7.7：
 *   409 CONFLICT；400 HASH_MISMATCH、INVALID_ITEM_ID、INVALID_REQUEST；
 *   413 QUOTA_EXCEEDED、TOO_MANY_ITEMS、PAYLOAD_TOO_LARGE（都是「放不下」，重試沒用）；507 STORAGE_FULL；
 *   401 UNAUTHORIZED；429 RATE_LIMITED、503 SERVER_BUSY（都有 Retry-After）；404 NOT_FOUND
 */
export type SyncErrorCode =
  | 'CONFLICT'
  | 'HASH_MISMATCH'
  | 'QUOTA_EXCEEDED'
  | 'STORAGE_FULL'
  | 'TOO_MANY_ITEMS'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_ITEM_ID'
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'SERVER_BUSY'
  | 'NOT_FOUND';

// ---------- 引擎的注入介面（§7.5）----------

/** HTTP：web 用 fetch 帶 session cookie；之後其他平台自己實作 */
export interface SyncApi {
  changes(since: number): Promise<ChangesPage>;
  put(c: Collection, id: string, baseVersion: number, data: unknown): Promise<PutResult>;
  putBlob(c: Collection, id: string, bytes: Uint8Array): Promise<PutResult>;
  getBlob(c: Collection, id: string): Promise<Uint8Array>;
  remove(c: Collection, id: string, baseVersion: number): Promise<PutResult>;
}

/** 本機的一筆 */
export interface LocalItem<C extends Collection = Collection> {
  id: string;
  data: CollectionData[C];
  /** 本機有沒有 blob（被淘汰、標成「雲端」的項目沒有） */
  hasBlob: boolean;
  /** 上次同步時伺服器的 version；從沒同步過是 undefined */
  knownVersion?: number;
}

/** 每個平台、每個 collection 一個 adapter */
export interface LocalCollection<C extends Collection = Collection> {
  readonly collection: C;
  list(): Promise<LocalItem<C>[]>;
  apply(item: RemoteItem<C>): Promise<void>;
  removeLocal(id: string): Promise<void>;
}

/** 還沒送出的本機修改（重新整理後還在） */
export interface PendingOp {
  op: 'put' | 'putBlob' | 'remove';
  collection: Collection;
  id: string;
  /** epoch ms */
  queuedAt: number;
}

/** 每台裝置的同步狀態 */
export interface StateSnapshot {
  /** 這份狀態屬於哪個帳號；換帳號時整份作廢 */
  accountId: string | null;
  cursor: number;
  /** 是否完成過第一次同步（adoption，§7.5） */
  adopted: boolean;
  /** collection → item id → 已知的伺服器 version */
  known: Partial<Record<Collection, Record<string, number>>>;
  pending: PendingOp[];
}

export interface SyncState {
  load(): Promise<StateSnapshot>;
  save(s: StateSnapshot): Promise<void>;
}

export const emptyState = (accountId: string | null = null): StateSnapshot => ({ accountId, cursor: 0, adopted: false, known: {}, pending: [] });

/** 同步進度（「同步中 37 / 412」） */
export interface SyncProgress {
  done: number;
  total: number;
}
