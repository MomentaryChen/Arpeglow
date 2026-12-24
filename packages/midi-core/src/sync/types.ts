import type { ChordSheetRecord } from '../chordSheetStore';
import type { SongData, SongMeta } from '../songLibrary';

/**
 * 雲端同步的共用型別（docs/account-sync-design.md §7）：伺服器（G2）、同步引擎（G3）、各平台 adapter 共用。
 * 這裡只有型別與很小的純函式，沒有同步邏輯（引擎在 sync/engine.ts，G3）。
 * 刻意不 import web 的型別（midi-core 不能依賴 web）：和弦練習紀錄、TAB 檔用結構描述。
 */

// ---------- collection（封閉清單，§7.1）----------

export const COLLECTIONS = ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history', 'rhythmScore', 'waitScore', 'sectionMastery'] as const;
export type Collection = (typeof COLLECTIONS)[number];

/**
 * 同步功能第一版就有的 collection。凍結，不要再加：狀態裡沒有 introduced 的裝置，表示它只回答過、也只拉過這五種。
 * 之後加的 collection（不在這裡的）引擎會自己處理舊裝置：原有的資料先留在這台、問過才上傳，並從頭補拉（§7.5）。
 */
const FIRST_COLLECTIONS: readonly Collection[] = ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history'];
export const isAddedCollection = (c: Collection): boolean => !FIRST_COLLECTIONS.includes(c);

export const isCollection = (v: unknown): v is Collection => typeof v === 'string' && (COLLECTIONS as readonly string[]).includes(v);

export type Mutability = 'mutable' | 'createDelete' | 'blobImmutable' | 'merge';

export interface CollectionRule {
  /**
   * mutable：可以改（會衝突，留衝突副本）；createDelete：只能新增或刪除，不會衝突；blobImmutable：blob 不變，meta 後寫的贏；
   * merge：可以改，兩邊都改過就合併成一份（adapter 的 merge），沒有衝突副本
   */
  mutability: Mutability;
  /** 有沒有 blob（曲子的 MIDI、TAB 檔） */
  hasBlob: boolean;
  /** data（JSON）序列化後的上限（bytes） */
  maxDataBytes: number;
  /** blob 上限（bytes）；沒有 blob 是 0 */
  maxBlobBytes: number;
  /** 項目數上限 */
  maxItems: number;
  /** 超過 maxItems 時：refuse = 拒絕新增；pruneOldest = 刪掉最舊的（只用在 createDelete、merge） */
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
  // 本機每一把琴只留 100 筆；雲端的上限遠大於 3 × 100：雲端清掉最舊的時會連裝置上的一起刪，不能讓練得多的琴擠掉別把琴的
  rhythmScore: { mutability: 'createDelete', hasBlob: false, maxDataBytes: 4 * KB, maxBlobBytes: 0, maxItems: 5000, overflow: 'pruneOldest', maxIdLength: 64 },
  waitScore: { mutability: 'createDelete', hasBlob: false, maxDataBytes: 4 * KB, maxBlobBytes: 0, maxItems: 5000, overflow: 'pruneOldest', maxIdLength: 64 },
  sectionMastery: { mutability: 'merge', hasBlob: false, maxDataBytes: 4 * KB, maxBlobBytes: 0, maxItems: 1000, overflow: 'pruneOldest', maxIdLength: 64 },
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

/** 節奏模式的成績（鋼琴、吉他、烏克麗麗）：web 的 RhythmScore 去掉 id（型別在 web/src/transcribe/rhythmScores.ts） */
export interface RhythmScoreData {
  songKey: string;
  /** epoch ms；「保留最新 5,000 筆」依這個排序 */
  at: number;
  [field: string]: unknown;
}

/** 吉他、烏克麗麗等待模式的成績：web 的 WaitScore 去掉 id（型別在 web/src/transcribe/waitScores.ts） */
export interface WaitScoreData {
  songKey: string;
  instrument: 'guitar' | 'ukulele';
  at: number;
  [field: string]: unknown;
}

/** 段落熟練度：一首曲子 × 手 × 模式一筆。item id 是 key 的雜湊（key 有 id 不能用的字元），原本的 key 放在 data */
export interface SectionMasteryData {
  /** 曲子的識別碼|手|模式 */
  key: string;
  /** 段落簽名（切法變了就是另一份） */
  sig: string;
  /** 最後練的時間（epoch ms） */
  at: number;
  /** 每一段最近幾次的成績；沒練過是 null */
  s: (number[] | null)[];
}

export interface CollectionData {
  chordSheet: ChordSheetData;
  chordPractice: ChordPracticeData;
  song: SongSyncData;
  tabFile: TabFileData;
  history: HistoryData;
  rhythmScore: RhythmScoreData;
  waitScore: WaitScoreData;
  sectionMastery: SectionMasteryData;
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
  | 'NOT_FOUND'
  /** 451：這一筆已依權利人通知下架（§10.1），不論 baseVersion 都不能再寫；引擎把它停放 */
  | 'TAKEN_DOWN';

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

/**
 * 每個平台、每個 collection 一個 adapter。
 * adapter 直接寫底層儲存，不經過「本機修改要排進佇列」的 hook，引擎套用的變更才不會又被送回伺服器。
 */
export interface LocalCollection<C extends Collection = Collection> {
  readonly collection: C;
  list(): Promise<LocalItem<C>[]>;
  /**
   * 套用伺服器的一筆（不會是 tombstone）。blob：引擎已經下載好的內容（eagerBlob 的 collection 才會給）。
   * 有 blob 的 collection 在本機沒有這筆、也沒給 blob 時，可以不建立（之後 blob 到了 version 會再變，會再拉一次）
   */
  apply(item: RemoteItem<C>, blob?: Uint8Array): Promise<void>;
  /** 刪掉本機的一筆（伺服器上已經刪了）。不能用來做本機淘汰：淘汰不是刪除（§7.4） */
  removeLocal(id: string): Promise<void>;
  /** 讀一筆；沒實作時引擎用 list() 找 */
  get?(id: string): Promise<LocalItem<C> | undefined>;
  /** 讀本機的 blob（上傳用）；沒有（被淘汰、只在雲端）回 undefined */
  readBlob?(id: string): Promise<Uint8Array | undefined>;
  /** 用新的 id 存一筆本機資料（衝突副本用；mutable 的 collection 要實作） */
  putLocal?(id: string, data: CollectionData[C]): Promise<void>;
  /**
   * 兩邊都改過時合併成一份（mutability 是 merge 的 collection 要實作）。純函式，要滿足：順序對調結果一樣、
   * 跟自己合併不變、合併過的再合併其中一份不變；不然兩台裝置會一直互相蓋來蓋去。
   * 這種 collection 的 apply 也要跟寫入當下本機的內容合併（不是直接蓋掉）。
   */
  merge?(a: CollectionData[C], b: CollectionData[C]): CollectionData[C];
  /** true：拉到有 blob 的項目時順便下載 blob（曲子）；false：只存 meta，打開時才下載（TAB 檔，§7.4） */
  readonly eagerBlob?: boolean;
}

/** 還沒送出的本機修改（重新整理後還在） */
export interface PendingOp {
  op: 'put' | 'putBlob' | 'remove';
  collection: Collection;
  id: string;
  /** epoch ms；同一筆又改了會更新，送出途中又改的那次才不會被當成已送出 */
  queuedAt: number;
  /** 被伺服器拒絕（400、413、507…）而暫停的原因（錯誤代碼）；只出現在 StateSnapshot.parked */
  error?: string;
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
  /** 被伺服器拒絕的修改（配額滿了、太大…）：不擋住佇列，下次載入頁面時再試一次 */
  parked?: PendingOp[];
  /** collection → item id → 確定伺服器上有 blob（上傳成功或拉到 hasBlob）；TAB 檔淘汰前要確認 */
  blobs?: Partial<Record<Collection, Record<string, true>>>;
  /**
   * 第一次同步時使用者選「只留在這台裝置」（§7.5）：當時本機已有、沒同步過的項目。
   * 不上傳（之後改了也不送），雲端同一個 id 的變更也不會蓋掉或刪掉它們。換帳號、登出時跟整份狀態一起作廢。
   */
  localOnly?: Partial<Record<Collection, Record<string, true>>>;
  /**
   * 使用者已經回答過「要把這台裝置上的資料併進帳號嗎？」（併進或只留在這台）。
   * 回答當下就記下來：第一次同步要做完才會設 adopted，中途換頁或重新整理時不能再問一次
   * （再問的話同步會停在對話框，回答之後新增的資料也送不出去）。換帳號、登出時跟整份狀態一起作廢。
   */
  adoptionAnswered?: boolean;
  /**
   * 第一版之後才加的 collection（isAddedCollection）在這台裝置上問過了沒。沒有這個 key：這份狀態是舊版網頁留下的，
   * 還沒看過這個 collection。ask：原有的資料已經標成 localOnly，還在等使用者回答；done：回答過了（或沒有東西要問）。
   */
  introduced?: Partial<Record<Collection, 'ask' | 'done'>>;
  /**
   * 第一版之後才加的 collection 各自拉到哪個 version。舊版網頁拉到不認得的 collection 會跳過、但 cursor 照樣往前，
   * 所以不能用共用的 cursor 判斷；沒有這個 key 就是從來沒拉過，要從 0 補拉。
   */
  cursors?: Partial<Record<Collection, number>>;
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
