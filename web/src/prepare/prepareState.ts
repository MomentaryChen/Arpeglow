/**
 * 吉他、烏克麗麗練習前的「準備卡」：純計算與 localStorage，沒有 DOM、沒有 Web Audio（Node 測試可以直接 import）。
 *
 * - 吉他：木吉他或電吉他（yt2midi.guitarKind）。電吉他不接音箱，手機、筆電的麥克風聽不到。
 * - 烏克麗麗：4 弦高音 G / 低音 G 沿用 ukuleleStrings.ts（yt2midi.ukuleleStrings），這裡不另外存。
 * - 測試一根空弦：吉他 6 弦 E2、烏克麗麗 1 弦 A4（高音 G、低音 G 都一樣）。
 * - 通過過一次（聽得到）就記在 yt2midi.stringPrepare（每把琴一筆：時間與那次音準不準），之後只顯示一行狀態。
 * - 提醒調音：烏克麗麗每次打開練習頁都提醒（這次檢查過、音準了才不提醒）；吉他只在測試聽到音不準時提醒。
 */
import { getMessages } from '@arpeglow/midi-core/i18n';
import { GUITAR_OPEN, UKULELE_OPEN } from '@arpeglow/midi-core/openStrings';
import { prepareMessages } from './messages';

export type PrepareInstrument = 'guitar' | 'ukulele';
export type GuitarKind = 'acoustic' | 'electric';
/** 那次測試的音準：in 準、out 不準、unknown 聽到了但聽不出音高（例如刷了和弦） */
export type TuneResult = 'in' | 'out' | 'unknown';

export const GUITAR_KIND_KEY = 'yt2midi.guitarKind';
export const PREPARE_KEY = 'yt2midi.stringPrepare';

export interface PrepareRecord {
  /** 最後一次通過（聽得到）的時間 */
  passedAt: number;
  tune: TuneResult;
}
export type PrepareRecords = Partial<Record<PrepareInstrument, PrepareRecord>>;

type KV = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function read(storage: KV | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: KV | null, key: string, value: string) {
  try {
    storage?.setItem(key, value);
  } catch {}
}

function parseRecord(v: unknown): PrepareRecord | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r.passedAt !== 'number' || !Number.isFinite(r.passedAt)) return undefined;
  const tune: TuneResult = r.tune === 'in' || r.tune === 'out' ? r.tune : 'unknown';
  return { passedAt: r.passedAt, tune };
}

export function parsePrepare(raw: string | null): PrepareRecords {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!v || typeof v !== 'object') return {};
    const out: PrepareRecords = {};
    const g = parseRecord(v.guitar);
    const u = parseRecord(v.ukulele);
    if (g) out.guitar = g;
    if (u) out.ukulele = u;
    return out;
  } catch {
    return {};
  }
}

export function loadPrepare(instrument: PrepareInstrument, storage: KV | null = defaultStorage()): PrepareRecord | null {
  return parsePrepare(read(storage, PREPARE_KEY))[instrument] ?? null;
}

export function savePrepare(instrument: PrepareInstrument, record: PrepareRecord, storage: KV | null = defaultStorage()) {
  const all = parsePrepare(read(storage, PREPARE_KEY));
  all[instrument] = record;
  write(storage, PREPARE_KEY, JSON.stringify(all));
}

export function loadGuitarKind(storage: KV | null = defaultStorage()): GuitarKind | null {
  const v = read(storage, GUITAR_KIND_KEY);
  return v === 'acoustic' || v === 'electric' ? v : null;
}

export function saveGuitarKind(kind: GuitarKind, storage: KV | null = defaultStorage()) {
  write(storage, GUITAR_KIND_KEY, kind);
}

export interface TestTarget {
  /** 第幾弦（吉他 6 弦、烏克麗麗 1 弦） */
  string: number;
  midi: number;
  /** 音名（E、A） */
  note: string;
}

/** 測試要撥的那根空弦（畫面上的說法在目錄的 testString）。吉他：6 弦（最粗的那根）E2；烏克麗麗：1 弦（最細、離地面最近）A4 */
export function testTarget(instrument: PrepareInstrument): TestTarget {
  if (instrument === 'ukulele') {
    // UKULELE_OPEN 的 index 3 是 1 弦（高音 G、低音 G 的 1 弦都是 A4）
    return { string: 1, midi: UKULELE_OPEN[3], note: 'A' };
  }
  // GUITAR_OPEN 的 index 0 是 6 弦
  return { string: 6, midi: GUITAR_OPEN[0], note: 'E' };
}

/** 準備卡的音準檢查用比較寬的範圍：調音器是 ±5 音分，這裡只要提醒「差很多，去調音」 */
export const PREPARE_IN_TUNE_CENTS = 15;
/** 差超過這麼多音分就不是同一根弦（或聽錯了），不判斷準不準 */
export const PREPARE_OTHER_CENTS = 250;

export type TuneCheck = { verdict: 'in' | 'low' | 'high'; cents: number } | { verdict: 'other'; cents: number };

/**
 * 聽到的頻率跟目標空弦比：差一個八度（音高偵測常見的誤判、或撥到泛音）先折回來再比。
 */
export function checkTune(hz: number, targetMidi: number, a4 = 440): TuneCheck {
  const target = a4 * Math.pow(2, (targetMidi - 69) / 12);
  let cents = 1200 * Math.log2(hz / target);
  for (const k of [-2400, -1200, 1200, 2400]) {
    if (Math.abs(cents - k) < 100) {
      cents -= k;
      break;
    }
  }
  const rounded = Math.round(cents);
  if (Math.abs(cents) > PREPARE_OTHER_CENTS) return { verdict: 'other', cents: rounded };
  if (Math.abs(cents) <= PREPARE_IN_TUNE_CENTS) return { verdict: 'in', cents: rounded };
  return { verdict: cents < 0 ? 'low' : 'high', cents: rounded };
}

/** 這次打開練習頁的檢查結果（只在記憶體，不存） */
export type VisitCheck = 'unchecked' | TuneResult;

/** 要不要提醒調音 */
export function needsTuneReminder(instrument: PrepareInstrument, record: PrepareRecord | null, visit: VisitCheck): boolean {
  if (instrument === 'ukulele') return visit !== 'in';
  if (visit !== 'unchecked') return visit === 'out';
  return record?.tune === 'out';
}

export type PrepareView = 'full' | 'compact';

/**
 * 準備卡要整張打開，還是只留一行狀態：播放中一定只留一行，其他照 expanded
 * （第一次、還沒通過過時預設打開，通過以後預設收起；麥克風開不了時頁面會把它打開）。
 */
export function prepareView(opts: { playing: boolean; expanded: boolean }): PrepareView {
  return !opts.playing && opts.expanded ? 'full' : 'compact';
}

/** 一開始要不要整張打開：還沒通過過就打開 */
export function initiallyExpanded(record: PrepareRecord | null): boolean {
  return record === null;
}

export type MicState = 'off' | 'starting' | 'on' | 'error' | 'watchOnly';

/** 一行狀態的文字（「聽得到 · 已調音」） */
export function statusText(mic: MicState, tune: VisitCheck, heardThisVisit: boolean): string {
  const t = getMessages(prepareMessages);
  switch (mic) {
    case 'watchOnly':
      return t.watchOnly;
    case 'error':
      return t.statusError;
    case 'starting':
      return t.micStarting;
    case 'off':
      return t.statusOff;
    case 'on': {
      const parts = [heardThisVisit ? t.heard : t.statusListening];
      if (tune === 'in') parts.push(t.statusTuned);
      else if (tune === 'out') parts.push(t.statusOut);
      return parts.join(' · ');
    }
  }
}
