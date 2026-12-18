/**
 * 和弦跟彈的練習紀錄：存在瀏覽器的 IndexedDB。沒登入時只在這台裝置上；登入並開啟同步後，
 * 也會私人保存在伺服器上，只有自己看得到（docs/account-sync-design.md §7）。
 *
 * 資料庫 `arpeglow-chord-practice`、版本 1、object store `sessions`、keyPath `id`，沒有索引
 * （紀錄不多，全部讀出來再篩）。打不開 IndexedDB 時改用記憶體版：重新整理就沒了。
 * 只有「練習」會留紀錄；「試聽」不留。
 */
import type { ToleranceId } from './listenTiming';
import { noteLocalWrite } from '../sync/hooks';

export interface PracticeSession {
  id: string;
  /** 我的和弦譜的 id（`arpeglow-chord-sheets` 裡的那份）；示範曲沒有 */
  sheetId?: string;
  /** 示範曲的 id，例如 twinkle；我的和弦譜沒有 */
  demoId?: string;
  title: string;
  instrument: 'guitar' | 'ukulele';
  /** 開始練的時間（epoch ms） */
  startedAt: number;
  /** 真的在播放的秒數（暫停的時間不算） */
  durationSec: number;
  /** 結束時的速度（BPM） */
  tempo: number;
  /** 這次有沒有開「聽我彈」 */
  mic: boolean;
  /** 開麥克風時用的容許範圍 */
  tolerance?: ToleranceId;
  /** 準 ÷（準 + 早 + 晚），整數百分比；沒開麥克風、或聽到的換和弦太少時沒有 */
  onTimePct?: number;
  /** 經過了幾次換和弦（有沒有開麥克風都算） */
  changes: number;
  onTime: number;
  early: number;
  late: number;
  /** 開了麥克風但那一下沒聽到刷弦 */
  missed: number;
}

export type SessionDraft = Omit<PracticeSession, 'id'>;

/** 少於這麼多秒的練習不留紀錄（按錯播放、馬上停） */
export const MIN_SESSION_SEC = 10;

export interface SessionBackend {
  getAll(): Promise<PracticeSession[]>;
  put(s: PracticeSession): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

export const PRACTICE_DB = 'arpeglow-chord-practice';
export const PRACTICE_DB_VERSION = 1;
export const SESSIONS = 'sessions';

/** 一首歌的 key：我的和弦譜用 sheet:<id>，示範曲用 demo:<id> */
export function sourceKey(s: { sheetId?: string; demoId?: string }): string {
  return s.sheetId ? `sheet:${s.sheetId}` : `demo:${s.demoId ?? ''}`;
}

export interface SourceSummary {
  /** 最後一次練的時間 */
  lastAt: number;
  sessions: number;
  /** 有算出準確率的練習裡最好的那次 */
  bestOnTimePct?: number;
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class PracticeStore {
  constructor(
    private readonly backend: SessionBackend,
    readonly persistent: boolean,
    private readonly makeId: () => string = newId,
  ) {}

  /** 存一次練習；太短的不存，回傳 null */
  async add(draft: SessionDraft): Promise<PracticeSession | null> {
    if (!(draft.durationSec >= MIN_SESSION_SEC)) return null;
    const s: PracticeSession = { ...draft, id: this.makeId() };
    if (s.onTimePct === undefined) delete s.onTimePct;
    if (s.tolerance === undefined) delete s.tolerance;
    await this.backend.put(s);
    noteLocalWrite('chordPractice', s.id, 'put');
    return s;
  }

  /** 全部，最新的在前 */
  async list(): Promise<PracticeSession[]> {
    const all = await this.backend.getAll();
    return all.sort((a, b) => b.startedAt - a.startedAt);
  }

  /** 某一首的紀錄，最新的在前 */
  async listFor(source: { sheetId?: string; demoId?: string }): Promise<PracticeSession[]> {
    const key = sourceKey(source);
    return (await this.list()).filter((s) => sourceKey(s) === key);
  }

  /** 每一首：最後練習時間、次數、最好的準確率 */
  async summaries(): Promise<Map<string, SourceSummary>> {
    return summarize(await this.backend.getAll());
  }

  async delete(id: string): Promise<void> {
    await this.backend.delete(id);
    noteLocalWrite('chordPractice', id, 'remove');
  }

  /** 清除全部（包括已經刪掉的和弦譜留下的紀錄）；有同步時雲端上的也一起刪 */
  async clear(): Promise<void> {
    const ids = (await this.backend.getAll()).map((s) => s.id);
    await this.backend.clear();
    for (const id of ids) noteLocalWrite('chordPractice', id, 'remove');
  }
}

/** 一把琴（吉他或烏克麗麗）全部和弦跟彈紀錄的摘要（/practice 用）；沒有紀錄是 null */
export function instrumentSummary(all: readonly PracticeSession[], instrument: PracticeSession['instrument']): (SourceSummary & { songs: number }) | null {
  const mine = all.filter((s) => s.instrument === instrument);
  if (!mine.length) return null;
  const songs = summarize(mine);
  let best: number | undefined;
  for (const v of songs.values()) if (v.bestOnTimePct !== undefined && (best === undefined || v.bestOnTimePct > best)) best = v.bestOnTimePct;
  return {
    lastAt: Math.max(...mine.map((s) => s.startedAt)),
    sessions: mine.length,
    songs: songs.size,
    ...(best !== undefined ? { bestOnTimePct: best } : {}),
  };
}

export function summarize(all: readonly PracticeSession[]): Map<string, SourceSummary> {
  const out = new Map<string, SourceSummary>();
  for (const s of all) {
    const key = sourceKey(s);
    const cur = out.get(key) ?? { lastAt: 0, sessions: 0 };
    cur.lastAt = Math.max(cur.lastAt, s.startedAt);
    cur.sessions++;
    if (typeof s.onTimePct === 'number' && (cur.bestOnTimePct === undefined || s.onTimePct > cur.bestOnTimePct)) cur.bestOnTimePct = s.onTimePct;
    out.set(key, cur);
  }
  return out;
}

export class MemorySessionBackend implements SessionBackend {
  readonly records = new Map<string, PracticeSession>();
  async getAll() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }
  async put(s: PracticeSession) {
    this.records.set(s.id, { ...s });
  }
  async delete(id: string) {
    this.records.delete(id);
  }
  async clear() {
    this.records.clear();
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

export class IdbSessionBackend implements SessionBackend {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbSessionBackend> {
    const r = indexedDB.open(PRACTICE_DB, PRACTICE_DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: 'id' });
    };
    const db = await req(r);
    db.onversionchange = () => db.close();
    return new IdbSessionBackend(db);
  }

  getAll() {
    return req(this.db.transaction(SESSIONS).objectStore(SESSIONS).getAll() as IDBRequest<PracticeSession[]>);
  }
  put(s: PracticeSession) {
    const tx = this.db.transaction(SESSIONS, 'readwrite');
    tx.objectStore(SESSIONS).put(s);
    return done(tx);
  }
  delete(id: string) {
    const tx = this.db.transaction(SESSIONS, 'readwrite');
    tx.objectStore(SESSIONS).delete(id);
    return done(tx);
  }
  clear() {
    const tx = this.db.transaction(SESSIONS, 'readwrite');
    tx.objectStore(SESSIONS).clear();
    return done(tx);
  }
}

let backend: Promise<{ backend: SessionBackend; persistent: boolean }> | null = null;
let shared: Promise<PracticeStore> | null = null;
const listeners = new Set<() => void>();

/** 底層儲存（同步引擎用，寫入不會排進同步佇列）；IndexedDB 打不開就退回記憶體版 */
export function practiceBackend(): Promise<{ backend: SessionBackend; persistent: boolean }> {
  backend ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
      return { backend: await IdbSessionBackend.open(), persistent: true };
    } catch (e) {
      console.warn('[chord-practice] IndexedDB unavailable, using memory', e);
      return { backend: new MemorySessionBackend(), persistent: false };
    }
  })();
  return backend;
}

/** 全站共用的練習紀錄；IndexedDB 打不開就退回記憶體版（persistent = false） */
export function practiceStore(): Promise<PracticeStore> {
  shared ??= practiceBackend().then(({ backend, persistent }) => new PracticeStore(backend, persistent));
  return shared;
}

/** 紀錄變了（新增、刪除）：讓同一頁上顯示紀錄的地方重讀 */
export function onPracticeChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notifyPracticeChange() {
  for (const fn of listeners) fn();
}
