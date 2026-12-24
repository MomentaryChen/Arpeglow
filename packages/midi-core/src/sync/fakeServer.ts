import { SyncHttpError } from './engine';
import { mergeMastery } from './mastery';
import type { ChangesPage, Collection, CollectionData, LocalCollection, LocalItem, PutResult, RemoteItem, SectionMasteryData, StateSnapshot, SyncApi, SyncState } from './types';

/**
 * 測試用：照 docs/account-sync-design.md §7.2、§7.3 寫的記憶體版同步伺服器、SyncApi、本機 collection 與狀態。
 * 引擎的測試（engine.test.ts）用；也可以給其他平台的 adapter 測試用。不放進正式的程式。
 */

interface Row {
  collection: Collection;
  id: string;
  version: number;
  deleted: boolean;
  data: unknown;
  blob: Uint8Array | null;
  updatedAt: string;
}

/** 資料都是 JSON（blob 另外放），複製用 JSON 就夠 */
const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export class FakeSyncServer {
  seq = 0;
  purgedSeq = 0;
  readonly rows = new Map<string, Row>();
  /** 每個請求的紀錄，例如 'put chordSheet/a 0' */
  readonly log: string[] = [];
  /** 接下來的請求依序丟出這些錯誤 */
  readonly faults: Error[] = [];
  pageLimit = 200;
  /** 管理者依權利人通知下架的項目（§10.1）：寫入一律 451 TAKEN_DOWN */
  readonly takenDown = new Set<string>();

  private key(c: Collection, id: string) {
    return `${c}/${id}`;
  }

  private gate(entry: string) {
    this.log.push(entry);
    const f = this.faults.shift();
    if (f) throw f;
  }

  private toItem(r: Row): RemoteItem {
    return {
      collection: r.collection,
      id: r.id,
      version: r.version,
      deleted: r.deleted,
      updatedAt: r.updatedAt,
      data: r.deleted ? null : (clone(r.data) as never),
      hasBlob: !!r.blob,
      blobSize: r.blob?.byteLength ?? 0,
    };
  }

  item(c: Collection, id: string): RemoteItem | undefined {
    const r = this.rows.get(this.key(c, id));
    return r ? this.toItem(r) : undefined;
  }

  live(c: Collection): RemoteItem[] {
    return [...this.rows.values()].filter((r) => r.collection === c && !r.deleted).map((r) => this.toItem(r));
  }

  changes(since: number): ChangesPage {
    this.gate(`changes ${since}`);
    // G2 的規則：0 < since < 清掉的 tombstone，或 since 比目前的 version 還新（例如資料庫還原）→ 只回 resync
    if ((since > 0 && since < this.purgedSeq) || since > this.seq) return { items: [], cursor: 0, more: false, resync: true };
    const all = [...this.rows.values()].filter((r) => r.version > since).sort((a, b) => a.version - b.version);
    const page = all.slice(0, this.pageLimit);
    return {
      items: page.map((r) => this.toItem(r)),
      cursor: page.length ? page[page.length - 1].version : since,
      more: all.length > page.length,
      resync: false,
    };
  }

  put(c: Collection, id: string, baseVersion: number, data: unknown): PutResult {
    this.gate(`put ${c}/${id} ${baseVersion}`);
    if (this.takenDown.has(this.key(c, id))) throw new SyncHttpError(451, 'TAKEN_DOWN');
    const cur = this.rows.get(this.key(c, id));
    const ok = (cur && cur.version === baseVersion) || (!cur && baseVersion === 0) || (cur?.deleted && baseVersion === 0);
    // 沒有這筆但 baseVersion > 0：伺服器回一個代替的 tombstone（version 0）
    if (!ok) return { ok: false, conflict: cur ? this.toItem(cur) : { collection: c, id, version: 0, deleted: true, updatedAt: '', data: null, hasBlob: false, blobSize: 0 } };
    const version = ++this.seq;
    this.rows.set(this.key(c, id), {
      collection: c,
      id,
      version,
      deleted: false,
      data: clone(data),
      blob: cur && !cur.deleted ? cur.blob : null,
      updatedAt: new Date(version * 1000).toISOString(),
    });
    return { ok: true, version };
  }

  putBlob(c: Collection, id: string, bytes: Uint8Array): PutResult {
    this.gate(`putBlob ${c}/${id}`);
    if (this.takenDown.has(this.key(c, id))) throw new SyncHttpError(451, 'TAKEN_DOWN');
    const cur = this.rows.get(this.key(c, id));
    if (!cur || cur.deleted) throw new SyncHttpError(404, 'NOT_FOUND');
    if (cur.blob) return { ok: true, version: cur.version }; // 同樣內容：不動
    cur.blob = bytes.slice();
    cur.version = ++this.seq;
    return { ok: true, version: cur.version };
  }

  getBlob(c: Collection, id: string): Uint8Array {
    this.gate(`getBlob ${c}/${id}`);
    const cur = this.rows.get(this.key(c, id));
    if (!cur?.blob) throw new SyncHttpError(404, 'NOT_FOUND');
    return cur.blob.slice();
  }

  remove(c: Collection, id: string, baseVersion: number): PutResult {
    this.gate(`remove ${c}/${id} ${baseVersion}`);
    const cur = this.rows.get(this.key(c, id));
    if (!cur) throw new SyncHttpError(404, 'NOT_FOUND');
    if (cur.deleted) return { ok: true, version: cur.version };
    if (cur.version !== baseVersion) return { ok: false, conflict: this.toItem(cur) };
    cur.version = ++this.seq;
    cur.deleted = true;
    cur.data = null;
    cur.blob = null;
    return { ok: true, version: cur.version };
  }

  /** 管理者下架（§10.1）：不管 baseVersion 變成 tombstone（新的 version），之後寫入一律 451 */
  takedown(c: Collection, id: string) {
    const cur = this.rows.get(this.key(c, id));
    if (cur && !cur.deleted) {
      cur.version = ++this.seq;
      cur.deleted = true;
      cur.data = null;
      cur.blob = null;
    }
    this.takenDown.add(this.key(c, id));
  }

  /** 每日清 tombstone 的工作：清掉後比這個舊的 cursor 要 resync */
  purgeTombstones() {
    for (const [k, r] of this.rows) {
      if (!r.deleted) continue;
      this.purgedSeq = Math.max(this.purgedSeq, r.version);
      this.rows.delete(k);
    }
  }

  count(prefix: string) {
    return this.log.filter((l) => l.startsWith(prefix)).length;
  }
}

/** 包成非同步的 SyncApi（每次都複製，模擬走網路） */
export function fakeApi(server: FakeSyncServer): SyncApi {
  return {
    changes: async (since) => clone(server.changes(since)),
    put: async (c, id, base, data) => clone(server.put(c, id, base, clone(data))),
    putBlob: async (c, id, bytes) => server.putBlob(c, id, bytes),
    getBlob: async (c, id) => server.getBlob(c, id),
    remove: async (c, id, base) => clone(server.remove(c, id, base)),
  };
}

export class MemorySyncState implements SyncState {
  saved: StateSnapshot | null = null;
  async load() {
    return clone(this.saved) as StateSnapshot;
  }
  async save(s: StateSnapshot) {
    this.saved = clone(s);
  }
}

interface Entry<C extends Collection> {
  data: CollectionData[C];
  blob?: Uint8Array;
}

/** 本機的一個 collection（記憶體版）。有 blob 的 collection 沒有 blob 時就是「雲端」 */
export class MemoryCollection<C extends Collection = Collection> implements LocalCollection<C> {
  readonly items = new Map<string, Entry<C>>();
  constructor(
    readonly collection: C,
    readonly eagerBlob = false,
  ) {}

  async list(): Promise<LocalItem<C>[]> {
    return [...this.items].map(([id, e]) => ({ id, data: clone(e.data), hasBlob: !!e.blob }));
  }
  async get(id: string): Promise<LocalItem<C> | undefined> {
    const e = this.items.get(id);
    return e ? { id, data: clone(e.data), hasBlob: !!e.blob } : undefined;
  }
  async apply(item: RemoteItem<C>, blob?: Uint8Array) {
    const old = this.items.get(item.id);
    if (!old && this.eagerBlob && !blob) return; // 曲子：沒有內容不建立
    const data = old && this.collection === 'sectionMastery' ? this.merge(old.data, item.data!) : item.data!;
    this.items.set(item.id, { data: clone(data), blob: blob ?? old?.blob });
  }
  async removeLocal(id: string) {
    this.items.delete(id);
  }
  async readBlob(id: string) {
    return this.items.get(id)?.blob;
  }
  /** 段落熟練度（mutability: merge）：真的合併規則 */
  merge(a: CollectionData[C], b: CollectionData[C]): CollectionData[C] {
    return mergeMastery(a as SectionMasteryData, b as SectionMasteryData) as CollectionData[C];
  }
  async putLocal(id: string, data: CollectionData[C]) {
    this.items.set(id, { data: clone(data) });
  }
}
