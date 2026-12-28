/**
 * 跟彈頁要彈的譜從哪裡來：內建示範曲（?demo=<id>）、入門課程（?lesson=<id>）或使用者存在這台裝置上的和弦譜（?id=<sheetId>）。
 *
 * 使用者的譜存在 IndexedDB，由「我的和弦譜」寫入；這裡只讀。兩邊約定的格式：
 *   資料庫 arpeglow-chord-sheets、版本 1、object store `sheets`（keyPath `id`），
 *   每筆 { id, title, text, instrument?, createdAt, updatedAt }，text 是和弦譜原文。
 * 跟彈頁可能比編輯頁先打開資料庫，所以 onupgradeneeded 也建立一模一樣的 store。
 */
import type { ChordLesson } from '@arpeglow/midi-core/course';
import { withMessages } from '../i18n';
import { demoChordSong } from '@arpeglow/midi-core/demoChordSongs';

export const SHEET_DB = 'arpeglow-chord-sheets';
export const SHEET_DB_VERSION = 1;
export const SHEET_STORE = 'sheets';

export interface StoredSheet {
  id: string;
  title: string;
  text: string;
  instrument?: 'guitar' | 'ukulele';
  createdAt: number;
  updatedAt: number;
}

export type LoadResult =
  | { status: 'ok'; sheet: StoredSheet }
  /** 資料庫裡沒有這個 id */
  | { status: 'missing' }
  /** 這個瀏覽器不能用 IndexedDB（不支援、隱私模式擋掉、開啟失敗） */
  | { status: 'unavailable' };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('no indexedDB');
      req = indexedDB.open(SHEET_DB, SHEET_DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHEET_STORE)) db.createObjectStore(SHEET_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('open failed'));
    req.onblocked = () => reject(new Error('blocked'));
  });
}

function isStoredSheet(v: unknown): v is StoredSheet {
  const o = v as StoredSheet | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.text === 'string';
}

/** 讀一份使用者的和弦譜（唯讀） */
export async function loadSheet(id: string): Promise<LoadResult> {
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch {
    return { status: 'unavailable' };
  }
  try {
    if (!db.objectStoreNames.contains(SHEET_STORE)) return { status: 'missing' };
    const value = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction(SHEET_STORE, 'readonly').objectStore(SHEET_STORE).get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!isStoredSheet(value)) return { status: 'missing' };
    return { status: 'ok', sheet: { ...value, title: typeof value.title === 'string' ? value.title : '' } };
  } catch {
    return { status: 'unavailable' };
  } finally {
    db.close();
  }
}

/** 網址參數指到的來源 */
export type PlaySourceRef = { kind: 'demo'; id: string } | { kind: 'sheet'; id: string } | { kind: 'none' };

export function sourceFromSearch(search: string): PlaySourceRef {
  const q = new URLSearchParams(search);
  // 入門課程的和弦課當成示範曲（紀錄用 demo:<課的 id>），所以「最近練習」的 ?demo=<課的 id> 也開得起來
  const demo = q.get('lesson') ?? q.get('demo');
  if (demo) return { kind: 'demo', id: demo };
  const id = q.get('id');
  if (id) return { kind: 'sheet', id };
  return { kind: 'none' };
}

/** 準備好要彈的譜 */
export interface PlayableSource {
  kind: 'demo' | 'sheet';
  id: string;
  title: string;
  text: string;
  instrument?: 'guitar' | 'ukulele';
  /** 入門課程的一課 */
  lesson?: ChordLesson;
}

export type ResolveResult =
  | { status: 'ok'; source: PlayableSource }
  | { status: 'unknownDemo'; id: string }
  | { status: 'missing'; id: string }
  | { status: 'unavailable' }
  /** 入門課程的內容下載失敗（離線、網站剛更新） */
  | { status: 'offline' }
  | { status: 'none' };

export async function resolveSource(ref: PlaySourceRef): Promise<ResolveResult> {
  if (ref.kind === 'none') return { status: 'none' };
  if (ref.kind === 'demo') {
    const song = demoChordSong(ref.id);
    if (song) return { status: 'ok', source: { kind: 'demo', id: song.id, title: song.title, text: song.sheet } };
    // 不是示範曲：入門課程的一課。要用才下載課程內容
    const course = await withMessages(() => import('@arpeglow/midi-core/course'))().catch(() => null);
    if (!course) return { status: 'offline' };
    const lesson = course.lessonById(ref.id);
    if (lesson?.kind === 'chords')
      return {
        status: 'ok',
        source: {
          kind: 'demo',
          id: lesson.id,
          // 曲名與段落名稱照目前的語言：讀的時候才查，換語言才會跟著變
          get title() {
            return lesson.title;
          },
          get text() {
            return lesson.sheet;
          },
          instrument: lesson.instrument as 'guitar' | 'ukulele',
          lesson,
        },
      };
    return { status: 'unknownDemo', id: ref.id };
  }
  const r = await loadSheet(ref.id);
  if (r.status === 'ok')
    return {
      status: 'ok',
      source: { kind: 'sheet', id: r.sheet.id, title: r.sheet.title, text: r.sheet.text, instrument: r.sheet.instrument },
    };
  return r.status === 'missing' ? { status: 'missing', id: ref.id } : { status: 'unavailable' };
}
