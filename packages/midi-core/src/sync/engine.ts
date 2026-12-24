import {
  COLLECTION_RULES,
  emptyState,
  isAddedCollection,
  type ChangesPage,
  type Collection,
  type LocalCollection,
  type LocalItem,
  type PendingOp,
  type PutResult,
  type RemoteItem,
  type StateSnapshot,
  type SyncApi,
  type SyncProgress,
  type SyncState,
} from './types';

/**
 * 雲端同步引擎（docs/account-sync-design.md §7.5）：純邏輯，HTTP（SyncApi）、本機資料（LocalCollection）、
 * 同步狀態（SyncState）都由平台注入，網頁與之後的 App 共用。
 *
 * - 一般同步：先送佇列裡的本機修改（一次一個請求），再依 cursor 拉伺服器的變更。
 * - 第一次同步（adoption）：先從 0 全部拉下來，再把本機沒有已知 version 的項目用 baseVersion 0 推上去。
 *   拉的時候不會蓋掉本機還沒同步過的項目；內容一樣就只記下 version，不一樣就交給推送時的衝突規則。
 * - 刪除只來自使用者自己的動作（佇列裡的 remove）。本機淘汰（TAB 檔上限、裝置滿了）不會送出 DELETE：
 *   引擎從不因為「本機少了一筆」而刪伺服器的資料。
 * - 429 RATE_LIMITED、503 SERVER_BUSY：等 Retry-After（沒有就 30 秒）再送同一個請求；網路錯誤、5xx、401：停下來，佇列留著下次再送；
 *   其他 4xx、507（太大、配額滿了…）：這筆先停放（parked），不擋住後面的，下次載入頁面再試。
 * - 第一版之後才加的 collection（isAddedCollection）：已經同步過的裝置第一次遇到時，原有的資料先標成只留在這台，
 *   問過使用者才上傳（introduce、answerIntroduced）；舊版網頁跳過的項目用各自的 cursor 補拉（§7.5）。
 * - 狀態每改一次就讀出來改完再寫回（不在記憶體留整份），同步途中排進來的修改才不會被覆蓋。
 */

/** 衝突副本的標題後綴（§7.4） */
export const CONFLICT_SUFFIX = '（衝突副本）';
/** 429 沒有 Retry-After 時等多久 */
export const DEFAULT_RETRY_AFTER_MS = 30_000;

/** SyncApi 的錯誤：HTTP 狀態碼、伺服器的錯誤代碼（{ error: code }）、429 的 Retry-After。網路錯誤用 status 0 */
export class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly retryAfterMs?: number,
    message?: string,
  ) {
    super(message ?? `sync request failed (${status}${code ? ` ${code}` : ''})`);
    this.name = 'SyncHttpError';
  }
}

export type SyncPhase = 'idle' | 'syncing' | 'waiting' | 'error' | 'stopped';

export interface SyncStatus {
  phase: SyncPhase;
  /** 這一輪的進度（「同步中 37 / 412」）；沒在同步時沒有 */
  progress?: SyncProgress;
  /** 上次成功同步完的時間（epoch ms） */
  lastSyncAt?: number;
  /** 最近一次失敗的錯誤代碼（例如 UNAUTHORIZED、NETWORK、QUOTA_EXCEEDED） */
  error?: string;
  /** 佇列裡還沒送出的修改數 */
  pending: number;
  /** 被伺服器拒絕、先停放的修改數 */
  parked: number;
}

export interface SyncEngineOptions {
  api: SyncApi;
  state: SyncState;
  collections: readonly LocalCollection[];
  /** 這個引擎屬於哪個帳號；狀態裡的帳號不同時整份作廢，重新 adoption */
  accountId: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** 衝突副本的新 id */
  makeId?: () => string;
  onStatus?: (s: SyncStatus) => void;
  /** 跨分頁只讓一個同步在跑（網頁用 navigator.locks）；不給就只在這個引擎內單一執行 */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
  /** 跨分頁保護狀態的讀改寫（名稱要和 lock 不同，不然同步途中會卡住）；不給就只在這個引擎內一個接一個 */
  stateLock?: <T>(fn: () => Promise<T>) => Promise<T>;
  /** 401：session 過期或被登出 */
  onUnauthorized?: () => void;
  /** 不是 HTTP 的意外錯誤（adapter 讀寫失敗等），給平台記 log */
  onError?: (e: unknown) => void;
  /** 本機資料被伺服器的變更改了（UI 可以重讀） */
  onApplied?: (c: Collection) => void;
}

export interface SyncOptions {
  /** 頁面載入後的第一次：被停放的修改放回佇列，並把本機沒同步過的項目推上去 */
  full?: boolean;
}

type OpKind = PendingOp['op'];

function defaultId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 物件鍵排序後的 JSON；undefined 的欄位當作沒有 */
export function stableJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (ArrayBuffer.isView(v)) return JSON.stringify(Array.from(v as Uint8Array));
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stableJson(x))).join(',')}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
}

/**
 * 本機與伺服器的內容算不算一樣：
 * - chordSheet：標題、內文、樂器一樣就算解決（§7.4），時間不比
 * - 只能新增或刪除的 collection：同一個 id 就是同一筆
 * - 其他：整份 data 一樣
 */
export function sameContent(c: Collection, a: unknown, b: unknown): boolean {
  if (COLLECTION_RULES[c].mutability === 'createDelete') return true;
  if (!a || !b) return a === b;
  if (c === 'chordSheet') {
    const x = a as { title?: unknown; text?: unknown; instrument?: unknown };
    const y = b as { title?: unknown; text?: unknown; instrument?: unknown };
    return x.title === y.title && x.text === y.text && (x.instrument ?? null) === (y.instrument ?? null);
  }
  return stableJson(a) === stableJson(b);
}

export function conflictTitle(title: string): string {
  return title.endsWith(CONFLICT_SUFFIX) ? title : `${title}${CONFLICT_SUFFIX}`;
}

const sameOp = (a: PendingOp, b: Pick<PendingOp, 'op' | 'collection' | 'id'>) => a.op === b.op && a.collection === b.collection && a.id === b.id;

/** 停止這一輪（401、網路錯誤、5xx、被 stop()） */
class Halt extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const jsonBytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

export class SyncEngine {
  private readonly api: SyncApi;
  private readonly store: SyncState;
  private readonly adapters = new Map<Collection, LocalCollection>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly makeId: () => string;
  private readonly lock: <T>(fn: () => Promise<T>) => Promise<T>;
  private readonly stateLock: <T>(fn: () => Promise<T>) => Promise<T>;
  /** 狀態的讀改寫一個接一個 */
  private chain: Promise<unknown> = Promise.resolve();
  private running: Promise<SyncStatus> | null = null;
  private again = false;
  private againFull = false;
  private stopped = false;
  private status: SyncStatus = { phase: 'idle', pending: 0, parked: 0 };
  /** 這一輪的進度 */
  private done = 0;
  private total = 0;

  constructor(private readonly opts: SyncEngineOptions) {
    this.api = opts.api;
    this.store = opts.state;
    for (const a of opts.collections) this.adapters.set(a.collection, a);
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => (globalThis as unknown as { setTimeout(f: () => void, ms: number): unknown }).setTimeout(r, ms)));
    this.makeId = opts.makeId ?? defaultId;
    this.lock = opts.lock ?? ((fn) => fn());
    this.stateLock = opts.stateLock ?? ((fn) => fn());
  }

  get accountId() {
    return this.opts.accountId;
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  // ---------- 狀態 ----------

  /** 讀出狀態（帳號不同就當作空的） */
  private async read(): Promise<StateSnapshot> {
    const s = await this.store.load();
    if (!s || s.accountId !== this.opts.accountId) return emptyState(this.opts.accountId);
    s.known ??= {};
    s.pending ??= [];
    return s;
  }

  /** 讀、改、寫，一次一個 */
  private mutate<T>(fn: (s: StateSnapshot) => T): Promise<T> {
    const run = this.chain.then(() =>
      this.stateLock(async () => {
        const s = await this.read();
        const r = fn(s);
        await this.store.save(s);
        this.setCounts(s);
        return r;
      }),
    );
    this.chain = run.catch(() => {});
    return run;
  }

  private snapshot(): Promise<StateSnapshot> {
    const run = this.chain.then(() => this.stateLock(() => this.read()));
    this.chain = run.catch(() => {});
    return run;
  }

  private setCounts(s: StateSnapshot) {
    const pending = s.pending.length;
    const parked = s.parked?.length ?? 0;
    if (pending !== this.status.pending || parked !== this.status.parked) this.emit({ pending, parked });
  }

  private emit(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    this.opts.onStatus?.(this.status);
  }

  private tick(n = 1) {
    this.done += n;
    this.emit({ progress: { done: Math.min(this.done, this.total), total: this.total } });
  }

  private grow(n: number) {
    this.total += n;
    this.emit({ progress: { done: this.done, total: this.total } });
  }

  private static known(s: StateSnapshot, c: Collection, id: string): number | undefined {
    return s.known[c]?.[id];
  }

  private static setKnown(s: StateSnapshot, c: Collection, id: string, v: number | undefined) {
    const m = (s.known[c] ??= {});
    if (v === undefined) {
      delete m[id];
      SyncEngine.setBlob(s, c, id, false);
    } else m[id] = Math.max(v, m[id] ?? 0);
  }

  private static isLocalOnly(s: StateSnapshot, c: Collection, id: string): boolean {
    return !!s.localOnly?.[c]?.[id];
  }

  private static setLocalOnly(s: StateSnapshot, c: Collection, id: string, on: boolean) {
    if (on) ((s.localOnly ??= {})[c] ??= {})[id] = true;
    else if (s.localOnly?.[c]) delete s.localOnly[c]![id];
  }

  private static hasBlob(s: StateSnapshot, c: Collection, id: string): boolean {
    return !!s.blobs?.[c]?.[id];
  }

  private static setBlob(s: StateSnapshot, c: Collection, id: string, on: boolean) {
    if (!COLLECTION_RULES[c].hasBlob) return;
    if (on) ((s.blobs ??= {})[c] ??= {})[id] = true;
    else if (s.blobs?.[c]) delete s.blobs[c]![id];
  }

  // ---------- 佇列 ----------

  /**
   * 本機修改了一筆（使用者的動作）：排進佇列。同一筆合併：
   * remove 取代 put／putBlob；put 取代 remove；已經在佇列裡的只更新時間。
   */
  enqueue(c: Collection, id: string, ops: readonly OpKind[]): Promise<void> {
    return this.mutate((s) => this.queue(s, c, id, ops));
  }

  private queue(s: StateSnapshot, c: Collection, id: string, ops: readonly OpKind[]) {
    if (SyncEngine.isLocalOnly(s, c, id)) {
      // 只留在這台的項目：改了也不送。刪掉了就不再是「只留在這台」（之後同一個 id 再出現是新的動作）
      if (ops.includes('remove')) SyncEngine.setLocalOnly(s, c, id, false);
      return;
    }
    const t = this.now();
    for (const op of ops) {
      if (op === 'remove') s.pending = s.pending.filter((p) => !(p.collection === c && p.id === id && p.op !== 'remove'));
      if (op === 'put') s.pending = s.pending.filter((p) => !(p.collection === c && p.id === id && p.op === 'remove'));
      const cur = s.pending.find((p) => sameOp(p, { op, collection: c, id }));
      if (cur) cur.queuedAt = Math.max(t, cur.queuedAt + 1);
      else s.pending.push({ op, collection: c, id, queuedAt: t });
      if (s.parked) s.parked = s.parked.filter((p) => !(p.collection === c && p.id === id));
    }
  }

  /**
   * 本機用一筆新的取代了幾筆舊的（只能新增或刪除的 collection：瀏覽紀錄重開同一個項目 = 刪掉舊的、新增一筆）。
   * 被取代的全是只留在這台的項目時，新的那筆也只留在這台：它是同一個項目的更新，「之後的修改也留在這台」（§7.5）。
   * 這樣不管重開（例如登入後回到同一頁又記一次）發生在回答之前或之後，結果都一樣。
   * 判斷和改標記在同一次寫入完成；被取代的有一筆不是只留在這台的（帳號裡的、或還沒送的），新的照常同步。
   */
  replace(c: Collection, removed: readonly string[], added: string): Promise<void> {
    return this.mutate((s) => {
      SyncEngine.inherit(s, c, removed, added);
      for (const id of removed) if (id !== added) this.queue(s, c, id, ['remove']);
      this.queue(s, c, added, ['put']);
    });
  }

  /**
   * replace 的前半段，在本機寫入新的那筆之前做：被取代的全是只留在這台的，先把新的 id 標好。
   * 標記先存好，寫完本機之後頁面馬上關掉（replace 還沒送到）也不會被下次的完整同步當成沒同步過的推上去。
   * 新的那筆最後沒寫成：多一個用不到的標記，沒有影響。
   */
  inheritLocalOnly(c: Collection, removed: readonly string[], added: string): Promise<void> {
    return this.mutate((s) => void SyncEngine.inherit(s, c, removed, added));
  }

  private static inherit(s: StateSnapshot, c: Collection, removed: readonly string[], added: string) {
    const old = removed.filter((id) => id !== added);
    if (old.length === 0 || !old.every((id) => SyncEngine.isLocalOnly(s, c, id)) || SyncEngine.isLocalOnly(s, c, added)) return;
    SyncEngine.setLocalOnly(s, c, added, true);
    s.pending = s.pending.filter((p) => !(p.collection === c && p.id === added));
    if (s.parked) s.parked = s.parked.filter((p) => !(p.collection === c && p.id === added));
  }

  /** 送完（或確定不用送）：只有排隊時間沒變才拿掉，送出途中又改的那次還會再送 */
  private finish(op: PendingOp): Promise<void> {
    return this.mutate((s) => {
      s.pending = s.pending.filter((p) => !(sameOp(p, op) && p.queuedAt === op.queuedAt));
    });
  }

  private park(op: PendingOp, error: string): Promise<void> {
    return this.mutate((s) => {
      s.pending = s.pending.filter((p) => !(sameOp(p, op) && p.queuedAt === op.queuedAt));
      const parked = (s.parked ??= []).filter((p) => !sameOp(p, op));
      parked.push({ ...op, error });
      s.parked = parked;
    });
  }

  /** 這一筆是不是已經完整在雲端（meta 與 blob 都送上去了）：TAB 檔淘汰成「雲端」前要確認 */
  async isInCloud(c: Collection, id: string): Promise<boolean> {
    const s = await this.snapshot();
    if (SyncEngine.known(s, c, id) === undefined) return false;
    if (COLLECTION_RULES[c].hasBlob && !SyncEngine.hasBlob(s, c, id)) return false;
    return ![...s.pending, ...(s.parked ?? [])].some((p) => p.collection === c && p.id === id);
  }

  /**
   * 第一次同步前使用者選「只留在這台裝置」（§7.5）：把本機現在所有沒同步過的項目標成只在這台。
   * 它們不會被推上去，雲端同一個 id 的變更也不會蓋掉或刪掉它們；帳號裡的其他資料照常同步。回傳標了幾筆。
   */
  async keepLocalOnly(): Promise<number> {
    return this.markLocalOnly(false);
  }

  /**
   * 使用者回答了合併資料的對話框（§7.5）：選「只留在這台」時標好本機原有的項目，並記下「回答過了」，
   * 兩件事在同一次寫入完成（不會只記了回答、卻沒標好，結果原有的被推上去）。
   * 第一次同步要做完才會設 adopted；回答當下就記下來，中途換頁或重新整理時才不會再問一次。
   */
  async answerAdoption(choice: 'merge' | 'localOnly'): Promise<number> {
    return choice === 'localOnly' ? this.markLocalOnly(true) : this.mutate((s) => (this.setAnswered(s), 0));
  }

  /** 第一次同步的問題回答過了：對話框列的是所有的 collection，之後才加的也算問過了 */
  private setAnswered(s: StateSnapshot) {
    s.adoptionAnswered = true;
    for (const c of this.adapters.keys()) if (isAddedCollection(c)) (s.introduced ??= {})[c] = 'done';
  }

  /**
   * 已經同步過（或回答過第一次同步的問題）的裝置換成新版網頁，多了幾種會同步的資料時（§7.5）：
   * 以前跟使用者說過這些只留在這台，所以把本機現在有的先標成 localOnly，等使用者回答（answerIntroduced）。
   * 之後新增的不在標記裡，照常同步。要在接上本機修改的 hook 之前叫。
   * 回傳還要問的筆數（每次載入頁面都叫；上次選「稍後再說」的會再列出來）。
   */
  async introduce(): Promise<Partial<Record<Collection, number>>> {
    const local = new Map<Collection, string[]>();
    for (const a of this.adapters.values()) if (isAddedCollection(a.collection)) local.set(a.collection, (await a.list()).map((it) => it.id));
    return this.mutate((s) => {
      const counts: Partial<Record<Collection, number>> = {};
      if (!s.adopted && !s.adoptionAnswered) return counts; // 還沒回答第一次同步的問題：那個對話框會一起問
      for (const [c, ids] of local) {
        const seen = (s.introduced ??= {});
        if (!seen[c]) {
          for (const id of ids) {
            if (SyncEngine.known(s, c, id) !== undefined || s.pending.some((p) => p.collection === c && p.id === id)) continue;
            SyncEngine.setLocalOnly(s, c, id, true);
          }
          seen[c] = 'ask';
        }
        if (seen[c] !== 'ask') continue;
        const n = ids.filter((id) => SyncEngine.isLocalOnly(s, c, id)).length;
        if (n > 0) counts[c] = n;
        else seen[c] = 'done';
      }
      return counts;
    });
  }

  /**
   * 使用者回答了 introduce 列出來的資料：merge = 拿掉標記，下次完整同步時推上去；localOnly = 維持標記。
   * 別的分頁已經回答過的不再改。
   */
  answerIntroduced(choice: 'merge' | 'localOnly'): Promise<void> {
    return this.mutate((s) => {
      for (const c of this.adapters.keys()) {
        if (s.introduced?.[c] !== 'ask') continue;
        s.introduced[c] = 'done';
        if (choice === 'merge' && s.localOnly) delete s.localOnly[c];
      }
    });
  }

  private async markLocalOnly(answered: boolean): Promise<number> {
    const items: Array<[Collection, string]> = [];
    for (const a of this.adapters.values()) for (const it of await a.list()) items.push([a.collection, it.id]);
    return this.mutate((s) => {
      if (answered) this.setAnswered(s);
      let n = 0;
      for (const [c, id] of items) {
        if (SyncEngine.known(s, c, id) !== undefined) continue;
        SyncEngine.setLocalOnly(s, c, id, true);
        s.pending = s.pending.filter((p) => !(p.collection === c && p.id === id));
        if (s.parked) s.parked = s.parked.filter((p) => !(p.collection === c && p.id === id));
        n++;
      }
      return n;
    });
  }

  /** 標成只留在這台的項目 id（adapter 去重時要避開它們，§7.5） */
  async localOnlyIds(c: Collection): Promise<Set<string>> {
    const s = await this.snapshot();
    return new Set(Object.keys(s.localOnly?.[c] ?? {}));
  }

  /** 雲端上有的項目 id。本機有上限的 collection 要騰位子時只能丟這些：其他的丟了就真的沒了（還沒上傳、還沒問過） */
  async syncedIds(c: Collection): Promise<Set<string>> {
    const s = await this.snapshot();
    return new Set(Object.keys(s.known[c] ?? {}));
  }

  /** 伺服器上的 blob（打開只在雲端的 TAB 檔時） */
  getBlob(c: Collection, id: string): Promise<Uint8Array> {
    return this.call(() => this.api.getBlob(c, id));
  }

  /** 換帳號、登出：整份狀態作廢 */
  reset(): Promise<void> {
    return this.mutate((s) => {
      Object.assign(s, emptyState(this.opts.accountId));
      delete s.localOnly;
      delete s.adoptionAnswered;
      delete s.introduced;
      delete s.cursors;
    });
  }

  /** 停下來（登出、換帳號）：進行中的請求做完這一個就停 */
  stop() {
    this.stopped = true;
    this.emit({ phase: 'stopped', progress: undefined });
  }

  // ---------- 執行 ----------

  /** 同步一次。同時只跑一個：跑的途中又被叫，結束後再跑一輪。不會 reject，結果看回傳的狀態 */
  sync(opts: SyncOptions = {}): Promise<SyncStatus> {
    if (this.stopped) return Promise.resolve(this.status);
    if (this.running) {
      this.again = true;
      this.againFull ||= !!opts.full;
      return this.running;
    }
    let full = !!opts.full;
    this.running = (async () => {
      try {
        do {
          this.again = false;
          const f = full || this.againFull;
          this.againFull = false;
          full = false;
          const ok = await this.lock(() => this.runOnce(f));
          if (!ok) break;
        } while (this.again && !this.stopped);
      } finally {
        this.running = null;
      }
      return this.status;
    })();
    return this.running;
  }

  private async runOnce(full: boolean): Promise<boolean> {
    this.done = 0;
    this.total = 0;
    this.emit({ phase: 'syncing', progress: { done: 0, total: 0 }, error: undefined });
    try {
      const s = await this.mutate((s) => {
        if (full && s.parked?.length) {
          for (const p of s.parked) if (!s.pending.some((q) => sameOp(q, p))) s.pending.push({ op: p.op, collection: p.collection, id: p.id, queuedAt: p.queuedAt });
          s.parked = [];
        }
        // 沒有經過對話框的第一次同步（沒給 gate）：全部都推，之後才加的 collection 也不用再問
        if (!s.adopted && !s.adoptionAnswered) for (const c of this.adapters.keys()) if (isAddedCollection(c)) (s.introduced ??= {})[c] = 'done';
        return { adopted: s.adopted };
      });
      if (!s.adopted) {
        await this.adopt();
      } else {
        await this.pushAll();
        const r = await this.pull(false);
        if (r === 'resync') {
          // 伺服器已經清掉這台還沒看過的 tombstone：從 0 重拉、和本機比對，不套用刪除（跟 adoption 一樣）
          await this.mutate((s) => {
            s.cursor = 0;
            s.cursors = {};
            s.known = {};
            s.adopted = false;
            s.adoptionAnswered = true; // 重拉到一半換頁：不是第一次同步，不用再問
          });
          await this.adopt();
        } else if (full) {
          await this.queueUnknown();
          await this.pushAll();
        }
      }
      this.emit({ phase: 'idle', progress: undefined, lastSyncAt: this.now() });
      return true;
    } catch (e) {
      const code = e instanceof Halt ? e.code : e instanceof SyncHttpError ? e.code ?? `HTTP_${e.status}` : 'ERROR';
      if (!(e instanceof Halt) && !(e instanceof SyncHttpError)) this.opts.onError?.(e);
      this.emit({ phase: this.stopped ? 'stopped' : 'error', progress: undefined, error: code });
      return false;
    }
  }

  /** 第一次同步：從 0 全部拉，再推本機沒同步過的 */
  private async adopt() {
    await this.pull(true);
    await this.queueUnknown();
    await this.mutate((s) => {
      s.adopted = true;
    });
    await this.pushAll();
  }

  /** 本機沒有已知 version、也不在佇列裡的項目：排進佇列（baseVersion 0） */
  private async queueUnknown() {
    const s = await this.snapshot();
    const add: Array<{ c: Collection; id: string; ops: OpKind[] }> = [];
    for (const a of this.adapters.values()) {
      this.checkStop();
      const rule = COLLECTION_RULES[a.collection];
      for (const item of await a.list()) {
        if (SyncEngine.known(s, a.collection, item.id) !== undefined) {
          // 伺服器上有 meta、還沒確定有 blob（之前 blob 沒送成功）：本機有內容就再送一次
          if (rule.hasBlob && item.hasBlob && !SyncEngine.hasBlob(s, a.collection, item.id) && !s.pending.some((p) => p.collection === a.collection && p.id === item.id)) {
            add.push({ c: a.collection, id: item.id, ops: ['putBlob'] });
          }
          continue;
        }
        if (SyncEngine.isLocalOnly(s, a.collection, item.id)) continue;
        if (s.pending.some((p) => p.collection === a.collection && p.id === item.id)) continue;
        if (s.parked?.some((p) => p.collection === a.collection && p.id === item.id)) continue;
        add.push({ c: a.collection, id: item.id, ops: rule.hasBlob && item.hasBlob ? ['put', 'putBlob'] : ['put'] });
      }
    }
    if (add.length === 0) return;
    await this.mutate((s) => {
      const t = this.now();
      for (const x of add) for (const op of x.ops) if (!s.pending.some((p) => sameOp(p, { op, collection: x.c, id: x.id }))) s.pending.push({ op, collection: x.c, id: x.id, queuedAt: t });
    });
  }

  private checkStop() {
    if (this.stopped) throw new Halt('STOPPED');
  }

  /** 送一個請求；429 等一下再送同一個 */
  private async call<T>(fn: () => Promise<T>): Promise<T> {
    for (;;) {
      this.checkStop();
      try {
        return await fn();
      } catch (e) {
        if (e instanceof SyncHttpError && (e.status === 429 || (e.status === 503 && (e.code === 'SERVER_BUSY' || e.retryAfterMs !== undefined)))) {
          this.emit({ phase: 'waiting' });
          await this.sleep(e.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS);
          this.checkStop();
          this.emit({ phase: 'syncing' });
          continue;
        }
        if (e instanceof SyncHttpError && e.status === 401) {
          this.opts.onUnauthorized?.();
          throw new Halt('UNAUTHORIZED');
        }
        if (e instanceof SyncHttpError && (e.status === 0 || e.status >= 500) && e.status !== 507) throw new Halt(e.code ?? (e.status ? `HTTP_${e.status}` : 'NETWORK'));
        if (!(e instanceof SyncHttpError)) throw new Halt('NETWORK');
        throw e;
      }
    }
  }

  private adapter(c: Collection) {
    return this.adapters.get(c);
  }

  private async getLocal(a: LocalCollection, id: string): Promise<LocalItem | undefined> {
    if (a.get) return a.get(id);
    return (await a.list()).find((x) => x.id === id);
  }

  // ---------- 拉 ----------

  /**
   * 依 cursor 拉；adoption 從 0 開始。回 'resync' 表示要從 0 重來。
   * 之後才加的 collection 有自己的 cursor（舊版網頁會跳過它們）：從最舊的開始拉，已經看過的 collection 略過不處理。
   */
  private async pull(adoption: boolean): Promise<'ok' | 'resync'> {
    const start = await this.mutate((s) => {
      // 比共用的 cursor 還前面：舊版網頁做過 resync（從 0 重來，它不認得 cursors），這個 collection 也從頭來
      for (const c of this.adapters.keys()) if ((s.cursors?.[c] ?? 0) > s.cursor) delete s.cursors![c];
      return { cursor: s.cursor, cursors: { ...s.cursors } };
    });
    const from = (c: Collection) => (adoption ? 0 : isAddedCollection(c) ? start.cursors[c] ?? 0 : start.cursor);
    let cursor = adoption ? 0 : Math.min(start.cursor, ...[...this.adapters.keys()].map(from));
    for (;;) {
      const page: ChangesPage = await this.call(() => this.api.changes(cursor));
      // 從 0 拉時不會漏看 tombstone，伺服器說要 resync 也不用理
      if (page.resync && !adoption && cursor > 0) return 'resync';
      this.grow(page.items.length);
      for (const item of page.items) {
        this.checkStop();
        // 這個 collection 第一次拉：跟 adoption 一樣，不蓋掉本機沒同步過的、不套用沒看過的刪除
        const first = adoption || (isAddedCollection(item.collection) && start.cursors[item.collection] === undefined);
        if (item.version > from(item.collection)) await this.handleRemote(item, first);
        this.tick();
      }
      const next = Math.max(cursor, page.cursor);
      await this.mutate((s) => {
        s.cursor = adoption ? next : Math.max(s.cursor, next);
        // 第一次拉完才記（中途停了，下次還是當作第一次）
        for (const c of this.adapters.keys()) {
          if (isAddedCollection(c) && (s.cursors?.[c] !== undefined || !page.more)) (s.cursors ??= {})[c] = Math.max(s.cursors[c] ?? 0, next);
        }
      });
      cursor = next;
      if (!page.more) return 'ok';
    }
  }

  private async handleRemote(item: RemoteItem, adoption: boolean) {
    const a = this.adapter(item.collection);
    if (!a) return; // 這個平台沒有的 collection：跳過，cursor 照樣往前
    const c = item.collection;
    const s = await this.snapshot();
    if (SyncEngine.isLocalOnly(s, c, item.id)) {
      // 只留在這台的項目：雲端同一個 id 的不蓋掉、不刪掉。本機已經刪掉了就照一般規則處理
      if (await this.getLocal(a, item.id)) return;
      await this.mutate((s) => SyncEngine.setLocalOnly(s, c, item.id, false));
    }
    const k = SyncEngine.known(s, c, item.id);
    if (k !== undefined && item.version <= k) return; // 自己寫的回聲
    const pending = s.pending.some((p) => p.collection === c && p.id === item.id);
    const untracked = adoption && k === undefined;

    if (item.deleted) {
      if (untracked) {
        // adoption：這台沒看過那次刪除，本機的留著（之後用 baseVersion 0 推回去）
        await this.mutate((s) => SyncEngine.setKnown(s, c, item.id, undefined));
        return;
      }
      const local = await this.getLocal(a, item.id);
      if (local) {
        await a.removeLocal(item.id);
        this.opts.onApplied?.(c);
      }
      await this.mutate((s) => {
        SyncEngine.setKnown(s, c, item.id, undefined);
        s.pending = s.pending.filter((p) => !(p.collection === c && p.id === item.id));
      });
      return;
    }

    const local = await this.getLocal(a, item.id);
    if (!local) {
      if (pending) return; // 本機剛刪掉、還沒送出：交給 remove 的衝突處理
      const blob = await this.maybeBlob(a, item, false);
      this.checkStop();
      await a.apply(item, blob);
      this.opts.onApplied?.(c);
      await this.mutate((s) => {
        SyncEngine.setKnown(s, c, item.id, item.version);
        SyncEngine.setBlob(s, c, item.id, item.hasBlob);
      });
      return;
    }

    if (COLLECTION_RULES[c].mutability === 'merge') return this.mergeRemote(a, item, local, s);

    if (untracked || pending) {
      // 本機有沒同步過的內容：不能蓋掉。一樣就記下 version；不一樣交給推送時的衝突規則
      if (!sameContent(c, local.data, item.data)) return;
      const needBlob = COLLECTION_RULES[c].hasBlob && local.hasBlob && !item.hasBlob;
      await this.mutate((s) => {
        SyncEngine.setKnown(s, c, item.id, item.version);
        SyncEngine.setBlob(s, c, item.id, item.hasBlob);
        s.pending = s.pending.filter((p) => !(p.collection === c && p.id === item.id && p.op === 'put'));
        if (needBlob && !s.pending.some((p) => sameOp(p, { op: 'putBlob', collection: c, id: item.id }))) {
          s.pending.push({ op: 'putBlob', collection: c, id: item.id, queuedAt: this.now() });
        }
      });
      return;
    }

    const blob = await this.maybeBlob(a, item, local.hasBlob);
    this.checkStop();
    await a.apply(item, blob);
    this.opts.onApplied?.(c);
    await this.mutate((s) => {
      SyncEngine.setKnown(s, c, item.id, item.version);
      SyncEngine.setBlob(s, c, item.id, item.hasBlob);
    });
  }

  /**
   * merge 的 collection：本機跟伺服器的合併（adapter 的 apply 在寫入當下合併，不會蓋掉同時間的修改），記下 version。
   * 合併後跟伺服器的不一樣（這台有伺服器沒有的）就排進佇列送回去；一樣就不用送了。
   * 本機沒寫成功（空間滿了）：不記 version，之後推的時候會衝突、再合併一次，不會拿舊的蓋掉伺服器的。
   */
  private async mergeRemote(a: LocalCollection, item: RemoteItem, before: LocalItem, seen: StateSnapshot) {
    const c = item.collection;
    if (!a.merge) throw new Error(`adapter ${c} needs merge`);
    await a.apply(item);
    const after = await this.getLocal(a, item.id);
    if (after && !sameContent(c, a.merge(after.data, item.data!), after.data)) return;
    if (!after || !sameContent(c, after.data, before.data)) this.opts.onApplied?.(c);
    const resolved = !after || sameContent(c, after.data, item.data);
    const mine = (p: PendingOp) => p.op === 'put' && p.collection === c && p.id === item.id;
    const was = seen.pending.find(mine)?.queuedAt;
    await this.mutate((s) => {
      SyncEngine.setKnown(s, c, item.id, item.version);
      // 只拿掉合併之前排的；合併途中又改的那次還會再送
      if (resolved) s.pending = s.pending.filter((p) => !(mine(p) && p.queuedAt === was));
      else this.queue(s, c, item.id, ['put']);
    });
  }

  private async maybeBlob(a: LocalCollection, item: RemoteItem, haveBlob: boolean): Promise<Uint8Array | undefined> {
    if (!a.eagerBlob || !item.hasBlob || haveBlob || !COLLECTION_RULES[item.collection].hasBlob) return undefined;
    try {
      return await this.call(() => this.api.getBlob(item.collection, item.id));
    } catch (e) {
      if (e instanceof Halt) throw e;
      return undefined; // 404 等：先只存 meta（或不建立），之後再拉
    }
  }

  // ---------- 推 ----------

  private async pushAll() {
    const tried = new Set<string>();
    let counted = new Set<string>();
    for (;;) {
      this.checkStop();
      const s = await this.snapshot();
      const fresh = s.pending.filter((p) => !counted.has(`${p.op}\u0000${p.collection}\u0000${p.id}\u0000${p.queuedAt}`));
      if (fresh.length) {
        this.grow(fresh.length);
        counted = new Set([...counted, ...fresh.map((p) => `${p.op}\u0000${p.collection}\u0000${p.id}\u0000${p.queuedAt}`)]);
      }
      const op = s.pending.find((p) => !tried.has(`${p.op}\u0000${p.collection}\u0000${p.id}\u0000${p.queuedAt}`));
      if (!op) return;
      tried.add(`${op.op}\u0000${op.collection}\u0000${op.id}\u0000${op.queuedAt}`);
      await this.process(op, s);
      this.tick();
    }
  }

  private async process(op: PendingOp, s: StateSnapshot) {
    const a = this.adapter(op.collection);
    if (!a) return this.finish(op);
    try {
      if (op.op === 'put') await this.pushPut(op, a, s);
      else if (op.op === 'putBlob') await this.pushBlob(op, a, s);
      else await this.pushRemove(op, a, s);
    } catch (e) {
      if (e instanceof SyncHttpError) {
        // 400 HASH_MISMATCH、413 QUOTA_EXCEEDED、507 STORAGE_FULL…：先停放，不擋住後面的
        const code = e.code ?? `HTTP_${e.status}`;
        this.emit({ error: code });
        await this.park(op, code);
        return;
      }
      throw e;
    }
  }

  private async pushPut(op: PendingOp, a: LocalCollection, s: StateSnapshot) {
    const c = op.collection;
    const local = await this.getLocal(a, op.id);
    if (!local) return this.finish(op); // 已經不在了（刪除會另外排 remove）
    if (jsonBytes(local.data) > COLLECTION_RULES[c].maxDataBytes) return this.park(op, 'TOO_LARGE');
    const base = SyncEngine.known(s, c, op.id) ?? 0;
    const r = await this.call(() => this.api.put(c, op.id, base, local.data));
    if (r.ok) return this.accept(op, r.version);
    await this.resolvePutConflict(op, a, local, r.conflict);
  }

  private async accept(op: PendingOp, version: number, blob?: boolean) {
    await this.mutate((s) => {
      SyncEngine.setKnown(s, op.collection, op.id, version);
      if (blob !== undefined) SyncEngine.setBlob(s, op.collection, op.id, blob);
      s.pending = s.pending.filter((p) => !(sameOp(p, op) && p.queuedAt === op.queuedAt));
    });
  }

  private async resolvePutConflict(op: PendingOp, a: LocalCollection, local: LocalItem, current: RemoteItem) {
    const c = op.collection;
    const rule = COLLECTION_RULES[c];
    if (current.deleted) {
      // 伺服器上被刪了，但這台有（沒看過那次刪除、或刪除後又改了）：本機的贏，用 baseVersion 0 帶回來
      const r = await this.call(() => this.api.put(c, op.id, 0, local.data));
      if (!r.ok) return; // 又衝突：留在佇列，下次再試
      await this.accept(op, r.version, false); // 從 tombstone 帶回來的沒有 blob
      if (rule.hasBlob && local.hasBlob) await this.enqueue(c, op.id, ['putBlob']);
      return;
    }
    if (rule.mutability === 'createDelete' || sameContent(c, local.data, current.data)) {
      // 內容一樣（或只能新增的同一筆）：已經解決，本機改成伺服器那份
      if (rule.mutability !== 'createDelete') {
        await a.apply(current);
        this.opts.onApplied?.(c);
      }
      await this.accept(op, current.version, current.hasBlob);
      if (rule.hasBlob && local.hasBlob && !current.hasBlob) await this.enqueue(c, op.id, ['putBlob']);
      return;
    }
    if (rule.mutability === 'merge') return this.mergeRemote(a, current, local, { ...emptyState(this.opts.accountId), pending: [op] });
    if (rule.mutability === 'mutable') {
      // 和弦譜：伺服器那份留在原本的 id；本機的存成新的一筆「（衝突副本）」再推上去，什麼都不會丟
      if (!a.putLocal) throw new Error(`adapter ${c} needs putLocal for conflict copies`);
      const copyId = this.makeId();
      const data = local.data as { title?: unknown };
      const copy = { ...local.data, title: conflictTitle(typeof data.title === 'string' ? data.title : '') };
      await a.putLocal(copyId, copy as never);
      await a.apply(current);
      this.opts.onApplied?.(c);
      await this.accept(op, current.version);
      await this.enqueue(c, copyId, ['put']);
      return;
    }
    // meta 後寫的贏：以伺服器現在的 version 再送一次本機的內容（只重試一次）
    const r = await this.call(() => this.api.put(c, op.id, current.version, local.data));
    if (!r.ok) return; // 又衝突：留在佇列
    await this.accept(op, r.version, current.hasBlob);
    if (rule.hasBlob && local.hasBlob && !current.hasBlob) await this.enqueue(c, op.id, ['putBlob']);
  }

  private async pushBlob(op: PendingOp, a: LocalCollection, s: StateSnapshot) {
    const c = op.collection;
    if (!COLLECTION_RULES[c].hasBlob) return this.finish(op);
    // meta 要先在伺服器上（§7.2）。meta 還在佇列：先留著；meta 被停放：blob 也一起停放（之後一起重試）
    if (SyncEngine.known(s, c, op.id) === undefined) {
      if (s.parked?.some((p) => p.op === 'put' && p.collection === c && p.id === op.id)) return this.park(op, 'META_PARKED');
      if (s.pending.some((p) => p.op === 'put' && p.collection === c && p.id === op.id)) return;
      return this.finish(op);
    }
    const bytes = await a.readBlob?.(op.id);
    if (!bytes) return this.finish(op); // 本機已經沒有內容（被淘汰或刪了）
    if (bytes.byteLength > COLLECTION_RULES[c].maxBlobBytes) return this.park(op, 'TOO_LARGE');
    const r: PutResult = await this.call(() => this.api.putBlob(c, op.id, bytes));
    if (r.ok) return this.accept(op, r.version, true);
    return this.finish(op);
  }

  private async pushRemove(op: PendingOp, a: LocalCollection, s: StateSnapshot) {
    const c = op.collection;
    const k = SyncEngine.known(s, c, op.id);
    if (k === undefined) return this.finish(op); // 從沒同步過：伺服器上沒有可刪的
    const gone = async () =>
      this.mutate((s) => {
        SyncEngine.setKnown(s, c, op.id, undefined);
        s.pending = s.pending.filter((p) => !(sameOp(p, op) && p.queuedAt === op.queuedAt));
      });
    let r: PutResult;
    try {
      r = await this.call(() => this.api.remove(c, op.id, k));
    } catch (e) {
      if (e instanceof SyncHttpError && e.status === 404) return gone(); // 伺服器上沒有這筆（tombstone 也清掉了）：已經算刪了
      throw e;
    }
    if (r.ok) return gone();
    const current = r.conflict;
    if (current.deleted) return gone();
    if (COLLECTION_RULES[c].mutability === 'mutable') {
      // 和弦譜在別台被改過：保留別台改的那份（什麼都不會丟），本機放回來
      await a.apply(current);
      this.opts.onApplied?.(c);
      return this.accept(op, current.version);
    }
    const r2 = await this.call(() => this.api.remove(c, op.id, current.version));
    if (r2.ok || r2.conflict.deleted) return gone();
  }
}
