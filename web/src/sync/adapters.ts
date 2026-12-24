import type { ChordSheetRecord, SheetBackend } from '@arpeglow/midi-core/chordSheetStore';
import { isExpired, planApply, toHistoryData, type HistoryEntry } from '@arpeglow/midi-core/history';
import { songKey, type SongData, type SongMeta, type SongStore } from '@arpeglow/midi-core/songLibrary';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import { mergeMastery } from '@arpeglow/midi-core/sync/mastery';
import { isValidItemId } from '@arpeglow/midi-core/sync/types';
import type {
  ChordPracticeData,
  ChordSheetData,
  Collection,
  HistoryData,
  LocalCollection,
  LocalItem,
  RemoteItem,
  SongSyncData,
  TabFileData,
} from '@arpeglow/midi-core/sync/types';
import type { PracticeSession, SessionBackend } from '../chords/practiceRecords';
import { isHistoryEnabled, type HistoryBackend } from '../history/historyStore';
import type { TabFileBackend, TabFileRecord } from '../tab/tabFiles';
import { loadRhythmScores, putSyncedRhythmScore, removeSyncedRhythmScore } from '../transcribe/rhythmScores';
import { listMastery, masteryItemId, putSyncedMastery, removeSyncedMastery } from '../transcribe/sectionMastery';
import { loadWaitScores, putSyncedWaitScore, removeSyncedWaitScore } from '../transcribe/waitScores';
import { noteLocalWrite } from './hooks';

/**
 * 本機儲存的同步 adapter（§7.5）。直接寫底層儲存（不經過會排進同步佇列的那一層），
 * 引擎套用雲端的變更才不會又被送回去。雲端來的資料先檢查形狀，不對的略過。
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// ---------- 和弦譜 ----------

export function sheetData(r: ChordSheetRecord): ChordSheetData {
  const { id: _id, ...data } = r;
  return data;
}

function sheetRecord(id: string, d: unknown): ChordSheetRecord | null {
  if (!isObj(d) || typeof d.title !== 'string' || typeof d.text !== 'string') return null;
  const rec: ChordSheetRecord = { id, title: d.title, text: d.text, createdAt: num(d.createdAt), updatedAt: num(d.updatedAt) };
  if (d.instrument === 'guitar' || d.instrument === 'ukulele') rec.instrument = d.instrument;
  return rec;
}

export function sheetAdapter(b: SheetBackend): LocalCollection<'chordSheet'> {
  return {
    collection: 'chordSheet',
    async list() {
      return (await b.getAll()).map((r) => ({ id: r.id, data: sheetData(r), hasBlob: false }));
    },
    async get(id) {
      const r = await b.get(id);
      return r ? { id, data: sheetData(r), hasBlob: false } : undefined;
    },
    async apply(item) {
      const rec = sheetRecord(item.id, item.data);
      if (rec) await b.put(rec);
    },
    async putLocal(id, data) {
      const rec = sheetRecord(id, data);
      if (rec) await b.put(rec);
    },
    removeLocal: (id) => b.delete(id),
  };
}

// ---------- 和弦練習紀錄 ----------

export function practiceData(s: PracticeSession): ChordPracticeData {
  const { id: _id, ...data } = s;
  return data;
}

export function practiceAdapter(b: SessionBackend): LocalCollection<'chordPractice'> {
  const item = (s: PracticeSession): LocalItem<'chordPractice'> => ({ id: s.id, data: practiceData(s), hasBlob: false });
  return {
    collection: 'chordPractice',
    async list() {
      return (await b.getAll()).map(item);
    },
    async get(id) {
      const s = (await b.getAll()).find((x) => x.id === id);
      return s ? item(s) : undefined;
    },
    async apply(r) {
      const d = r.data;
      if (!isObj(d) || typeof d.title !== 'string' || (d.instrument !== 'guitar' && d.instrument !== 'ukulele') || typeof d.startedAt !== 'number') return;
      await b.put({ ...(d as unknown as Omit<PracticeSession, 'id'>), id: r.id });
    },
    removeLocal: (id) => b.delete(id),
  };
}

// ---------- 我的曲子 ----------

export function songData(meta: SongMeta, data?: SongData): SongSyncData {
  const { key: _k, size: _s, openedAt: _o, ...rest } = meta;
  const out: SongSyncData = { ...rest };
  if (data?.recording) out.recording = data.recording;
  return out;
}

export function songAdapter(store: SongStore): LocalCollection<'song'> {
  async function get(id: string): Promise<LocalItem<'song'> | undefined> {
    const meta = await store.getMeta(id);
    if (!meta) return undefined;
    const data = await store.getData(id);
    return { id, data: songData(meta, data), hasBlob: !!data };
  }
  return {
    collection: 'song',
    eagerBlob: true,
    async list() {
      const out: LocalItem<'song'>[] = [];
      // 一首一首讀，內容讀完就丟，不會同時把所有 MIDI 放在記憶體裡
      for (const m of await store.list()) {
        const it = await get(m.key);
        if (it) out.push(it);
      }
      return out;
    },
    get,
    async readBlob(id) {
      return (await store.getData(id))?.bytes;
    },
    async apply(item: RemoteItem<'song'>, blob?: Uint8Array) {
      const d = item.data;
      if (!isObj(d) || typeof d.name !== 'string') return;
      const old = await store.getMeta(item.id);
      const goodBlob = blob && songKey(blob) === item.id ? blob : undefined;
      if (!old && !goodBlob) return; // 沒有 MIDI 的曲子打不開：等內容到了再建立
      const { recording, ...fields } = d as SongSyncData;
      const meta: SongMeta = {
        ...(fields as Omit<SongMeta, 'key' | 'size' | 'openedAt'>),
        key: item.id,
        size: old?.size ?? goodBlob!.byteLength,
        openedAt: old?.openedAt ?? num(fields.addedAt, Date.now()),
      };
      let data: SongData | undefined;
      if (goodBlob) {
        data = { key: item.id, bytes: goodBlob };
        if (recording) data.recording = recording;
      }
      await store.put(meta, data);
    },
    removeLocal: (id) => store.delete(id),
  };
}

// ---------- TAB 檔 ----------

export function tabData(r: TabFileRecord): TabFileData {
  return { name: r.name, kind: r.kind, track: r.track, addedAt: r.addedAt };
}

const hasBytes = (r: TabFileRecord) => !r.cloud && !!r.bytes && r.bytes.byteLength > 0;

export function tabAdapter(b: TabFileBackend): LocalCollection<'tabFile'> {
  return {
    collection: 'tabFile',
    eagerBlob: false,
    async list() {
      return (await b.getAll()).map((r) => ({ id: r.id, data: tabData(r), hasBlob: hasBytes(r) }));
    },
    async get(id) {
      const r = await b.get(id);
      return r ? { id, data: tabData(r), hasBlob: hasBytes(r) } : undefined;
    },
    async readBlob(id) {
      const r = await b.get(id);
      return r && hasBytes(r) ? new Uint8Array(r.bytes) : undefined;
    },
    async apply(item) {
      const d = item.data;
      if (!isObj(d) || typeof d.name !== 'string' || (d.kind !== 'tab' && d.kind !== 'midi')) return;
      const track = typeof d.track === 'number' ? d.track : null;
      const old = await b.get(item.id);
      if (old) {
        await b.put({ ...old, name: d.name, kind: d.kind, track, addedAt: num(d.addedAt, old.addedAt), ...(old.cloud ? { size: item.blobSize } : {}) });
        return;
      }
      // 內容還沒傳上去的：打不開，先不列（之後內容到了 version 會變，會再拉一次）
      if (!item.hasBlob) return;
      // 別台開過的檔案：先只存 meta（雲端），打開時才下載內容（§7.4）
      const addedAt = num(d.addedAt, Date.now());
      await b.put({ id: item.id, name: d.name, kind: d.kind, size: item.blobSize, bytes: new ArrayBuffer(0), track, addedAt, openedAt: addedAt, cloud: true });
    },
    removeLocal: (id) => b.delete(id),
  };
}

/** 下載回來的 TAB 檔內容要跟 id（內容雜湊）對得上 */
export const tabBlobMatches = (id: string, bytes: Uint8Array) => hashBytes(bytes) === id;

/** 登出後：只在雲端的 TAB 檔在這台打不開了，從清單拿掉（不是刪除，雲端上的還在） */
export async function dropCloudOnlyTabs(b: TabFileBackend): Promise<void> {
  for (const r of await b.getAll()) if (r.cloud) await b.delete(r.id);
}

// ---------- 練習成績（localStorage）：節奏、等待、段落熟練度 ----------

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
/** 雲端上有的 id（引擎的 syncedIds）：拉下來的超過本機上限時，還沒上傳的不能被擠掉（§7.4） */
type InCloud = (c: Collection) => Promise<Set<string>>;

/**
 * 每次都重讀 localStorage、改完馬上寫回（中間沒有 await）：同時開著的分頁寫的才不會被蓋掉。
 * 寫不下（空間滿了）只記 log：這幾筆這台看不到，但雲端還在，也不會讓其他資料的同步停下來。
 */
function write(fn: () => void) {
  try {
    fn();
  } catch (e) {
    console.warn('[sync] saving a practice score failed', e);
  }
}

/** 超過本機上限的（每把琴 100 筆）雲端還留著：apply 時不存，引擎照樣記下 version，不會一直重拉；本機淘汰也不送刪除 */
function scoreAdapter<C extends 'rhythmScore' | 'waitScore'>(
  collection: C,
  load: () => Array<{ id: string }>,
  put: (raw: unknown, inCloud: Set<string>) => void,
  remove: (id: string) => void,
  inCloud: InCloud,
): LocalCollection<C> {
  const items = () =>
    load()
      .filter((r) => isValidItemId(collection, r.id))
      .map(({ id, ...data }) => ({ id, data, hasBlob: false }) as unknown as LocalItem<C>);
  return {
    collection,
    list: async () => items(),
    get: async (id) => items().find((r) => r.id === id),
    async apply(r) {
      const cloud = await inCloud(collection);
      if (isObj(r.data)) write(() => put({ ...(r.data as object), id: r.id }, cloud));
    },
    removeLocal: async (id) => write(() => remove(id)),
  };
}

export const rhythmScoreAdapter = (s: StorageLike, inCloud: InCloud): LocalCollection<'rhythmScore'> =>
  scoreAdapter('rhythmScore', () => loadRhythmScores(s), (raw, cloud) => putSyncedRhythmScore(raw, cloud, s), (id) => removeSyncedRhythmScore(id, s), inCloud);

export const waitScoreAdapter = (s: StorageLike, inCloud: InCloud): LocalCollection<'waitScore'> =>
  scoreAdapter('waitScore', () => loadWaitScores(s), (raw, cloud) => putSyncedWaitScore(raw, cloud, s), (id) => removeSyncedWaitScore(id, s), inCloud);

export function masteryAdapter(s: StorageLike, inCloud: InCloud): LocalCollection<'sectionMastery'> {
  const items = () => listMastery(s).map((data): LocalItem<'sectionMastery'> => ({ id: masteryItemId(data.key), data, hasBlob: false }));
  return {
    collection: 'sectionMastery',
    list: async () => items(),
    get: async (id) => items().find((r) => r.id === id),
    async apply(r) {
      const cloud = await inCloud('sectionMastery');
      write(() => putSyncedMastery(r.id, r.data, cloud, s));
    },
    removeLocal: async (id) => write(() => removeSyncedMastery(id, s)),
    merge: mergeMastery,
  };
}

// ---------- 瀏覽紀錄（§8） ----------

export function historyData(e: HistoryEntry): HistoryData {
  return { kind: e.kind, ref: e.ref, title: e.title, openedAt: e.openedAt };
}

/**
 * 瀏覽紀錄：只能新增或刪除。同一個 kind + ref 只留最新的一筆：雲端來的比本機舊就不存，比本機新就換掉本機的；
 * 比下去的那筆排進同步刪除（兩台裝置的結論一樣，雲端才不會留重複的佔掉 500 筆的上限）。
 * 這台關閉了瀏覽紀錄時：不列出、不存雲端來的。
 * localOnly：標成只留在這台的紀錄（§7.5）不參與去重，免得為了它刪掉帳號裡的那筆；兩筆並存，顯示時才合併。
 * 過了 30 天的影片紀錄不存，並從雲端刪掉。
 */
export function historyAdapter(
  b: HistoryBackend,
  enabled: () => boolean = isHistoryEnabled,
  localOnly: () => Promise<Set<string>> = async () => new Set(),
  now: () => number = Date.now,
): LocalCollection<'history'> {
  const item = (e: HistoryEntry): LocalItem<'history'> => ({ id: e.id, data: historyData(e), hasBlob: false });
  return {
    collection: 'history',
    async list() {
      return enabled() ? (await b.getAll()).map(item) : [];
    },
    async get(id) {
      const e = enabled() ? await b.get(id) : undefined;
      return e ? item(e) : undefined;
    },
    async apply(r) {
      if (!enabled()) return;
      const d = toHistoryData(r.data);
      if (!d) return;
      const incoming: HistoryEntry = { ...d, id: r.id };
      if (isExpired(incoming, now())) {
        noteLocalWrite('history', incoming.id, 'remove');
        return;
      }
      const skip = await localOnly();
      const plan = planApply((await b.getAll()).filter((e) => !skip.has(e.id)), incoming);
      for (const id of plan.remove) {
        if (id !== incoming.id) await b.delete(id);
        noteLocalWrite('history', id, 'remove');
      }
      if (plan.keep) await b.put(incoming);
      // 超過上限：本機丟掉最舊的，不送刪除
      for (const id of plan.evict) await b.delete(id);
    },
    removeLocal: (id) => b.delete(id),
  };
}
