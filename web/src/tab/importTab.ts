/**
 * 讀 TAB 檔：Guitar Pro（.gp3 / .gp4 / .gp5 / .gpx / .gp）與 MusicXML（.musicxml / .xml / .mxl）。
 * 解析交給 alphaTab（MPL-2.0，原封不動當套件用，只用它的匯入器，不用它畫譜或播放），
 * 這裡把它的 Score 換成練習頁用的音符：每個音的開始、長度（秒）、音高，以及弦、品、手指。
 *
 * alphaTab 很大（約 1.2 MB），只在真的開 TAB 檔時才用 import() 載入；開 MIDI 檔不會下載它。
 */
import type * as AlphaTab from '@coderline/alphatab/core';
import type { Timing } from '@arpeglow/midi-core/timing';
import { GUITAR, UKULELE } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { classifyTuning, type StringKind, type TabNote, type TuningInfo } from './tabFingering';

type AT = typeof AlphaTab;
type Score = AlphaTab.model.Score;
type Staff = AlphaTab.model.Staff;
type AtNote = AlphaTab.model.Note;

export interface TabTrack {
  index: number;
  /** 檔案寫的名稱；沒寫是空字串（畫面顯示第幾軌） */
  name: string;
  /** 弦樂器的定弦（open 依 index 0 = 最粗的那根）；沒有定弦（一般五線譜、鋼琴）是 null */
  tuning: (TuningInfo & { open: number[] }) | null;
  /** 移調夾在第幾格；0 = 沒夾 */
  capo: number;
  /** 依開始時間排序 */
  notes: TabNote[];
  /** 有沒有弦與品 */
  hasFrets: boolean;
  /** 檔案有沒有寫左手手指 */
  hasFingers: boolean;
  /** 鼓：不能用弦樂器練 */
  percussion: boolean;
}

export interface TabFile {
  title: string;
  artist: string;
  /** 一開始的速度（BPM） */
  tempo: number;
  /** 整首長度（秒），含反覆 */
  duration: number;
  /** 速度、拍號、調號（五線譜、全譜的小節線用） */
  timing: Timing;
  tracks: TabTrack[];
}

/** 檔案選擇器接受的副檔名 */
export const TAB_ACCEPT = '.gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl';
/** 檔案太大就不讀（TAB 檔通常只有幾十 KB） */
export const MAX_TAB_BYTES = 10 * 1024 * 1024;

/** 開檔案、開曲子失敗的原因；文字在 messages.ts 的 errorText */
export type TabErrorCode =
  | 'tooLarge'
  | 'unreadable'
  | 'noTrack'
  | 'fileMissing'
  | 'fileGone'
  | 'fileInCloud'
  | 'demoFailed'
  | 'lessonFailed'
  | 'songsUnavailable'
  | 'songMissing'
  | 'songGone'
  | 'songOpenFailed'
  | 'pinFailed'
  | 'deleteFailed';

export class TabError extends Error {
  /** tooLarge 的上限（MB） */
  readonly maxMb?: number;
  /** songOpenFailed 的原因 */
  readonly reason?: Error;
  constructor(
    readonly code: TabErrorCode,
    more: { maxMb?: number; reason?: Error } = {},
  ) {
    super(code);
    this.maxMb = more.maxMb;
    this.reason = more.reason;
  }
}

let loading: Promise<AT> | null = null;
/** 第一次開 TAB 檔才下載 alphaTab */
export function loadAlphaTab(): Promise<AT> {
  loading ??= import('@coderline/alphatab/core').catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** 讀檔：看不懂的格式丟 TabError */
export async function importTab(bytes: Uint8Array): Promise<TabFile> {
  if (bytes.byteLength > MAX_TAB_BYTES) throw new TabError('tooLarge', { maxMb: MAX_TAB_BYTES / 1024 / 1024 });
  const at = await loadAlphaTab();
  return parseTab(at, bytes);
}

/** 同步版本：給已經載入 alphaTab 的地方（測試）用 */
export function parseTab(at: AT, bytes: Uint8Array): TabFile {
  // alphaTab 解析時會在 console 印很多警告（例如 MusicXML 裡它不認得的標記），對使用者沒有意義
  at.Logger.logLevel = at.LogLevel.Error;
  const settings = new at.Settings();
  let score: Score;
  try {
    score = at.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  } catch (e) {
    console.warn('[tab] import failed', e);
    throw new TabError('unreadable');
  }
  return scoreToTab(at, score, settings, isMusicXml(bytes));
}

/** alphaTab 的 tick：一個四分音符 960 */
const QUARTER_TICKS = 960;

interface TempoPoint {
  tick: number;
  bpm: number;
  /** 這一點的時間（秒） */
  sec: number;
}

/** tick → 秒的換算，用 alphaTab 依播放順序（含反覆）排好的速度變化 */
function tempoMap(changes: { tick: number; tempo: number }[], initial: number) {
  const points: TempoPoint[] = [{ tick: 0, bpm: initial > 0 ? initial : 120, sec: 0 }];
  for (const c of [...changes].sort((a, b) => a.tick - b.tick)) {
    const last = points[points.length - 1];
    if (c.tempo <= 0 || c.tempo === last.bpm) continue;
    const sec = last.sec + ((c.tick - last.tick) / QUARTER_TICKS) * (60 / last.bpm);
    if (c.tick === last.tick) points[points.length - 1] = { tick: c.tick, bpm: c.tempo, sec: last.sec };
    else points.push({ tick: c.tick, bpm: c.tempo, sec });
  }
  const toSec = (tick: number) => {
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    const p = points[lo];
    return p.sec + ((tick - p.tick) / QUARTER_TICKS) * (60 / p.bpm);
  };
  return { toSec, points };
}

/** 拍號變化點（依播放順序，同一個拍號連續出現只記一次） */
function meters(bars: AlphaTab.midi.MasterBarTickLookup[]): Timing['meters'] {
  const out: Timing['meters'] = [];
  for (const b of bars) {
    const num = b.masterBar.timeSignatureNumerator;
    const den = b.masterBar.timeSignatureDenominator;
    const last = out[out.length - 1];
    if (last && last.num === num && last.den === den) continue;
    out.push({ beat: b.start / QUARTER_TICKS, num, den });
  }
  if (!out.length || out[0].beat !== 0) out.unshift({ beat: 0, num: 4, den: 4 });
  return out;
}

/** 一個音軌只讀一個譜表：MusicXML 常把五線譜和 TAB 放在同一軌兩個譜表，兩個都讀會變兩倍 */
function pickStaff(staves: Staff[]): Staff | null {
  return staves.find((s) => s.isStringed && !s.isPercussion && s.tuning.length > 0) ?? staves[0] ?? null;
}

/**
 * alphaTab 的手指（Fingers 列舉：拇指 0、食指 1 … 小指 4）換成吉他的寫法（1 食指 … 4 小指、0 拇指）。
 * alphaTab 讀 MusicXML 時，音軌音色不是吉他（MusicXML 常常沒寫，預設是鋼琴）就用鋼琴的編號（1 = 拇指），
 * 數字會少 1，這裡補回來。
 */
function fingerOf(n: AtNote, pianoNumbering: boolean): number | undefined {
  const f = n.leftHandFinger as number;
  if (f < 0) return undefined;
  if (pianoNumbering) return f === 4 ? undefined : f + 1; // 鋼琴的 5 對吉他沒有意義
  // 拇指不標：跟指板「空弦 0」的寫法撞在一起，而且左手拇指按弦很少見
  return f === 0 ? undefined : f;
}

export function scoreToTab(at: AT, score: Score, settings: AlphaTab.Settings, musicXml = false): TabFile {
  // 用 alphaTab 自己的 MIDI 產生器排出播放順序（反覆、跳房子、速度變化），音則從譜上直接讀
  const midi = new at.midi.MidiFile();
  const gen = new at.midi.MidiFileGenerator(score, settings, new at.midi.AlphaSynthMidiFileHandler(midi));
  gen.generate();
  const bars = gen.tickLookup.masterBars;
  const { toSec, points } = tempoMap(
    bars.flatMap((b) => b.tempoChanges.map((c) => ({ tick: c.tick, tempo: c.tempo }))),
    score.tempo,
  );
  const endTick = bars.length ? bars[bars.length - 1].end : 0;
  const tracks: TabTrack[] = [];

  for (const track of score.tracks) {
    const staff = pickStaff(track.staves);
    if (!staff) continue;
    const stringed = staff.isStringed && staff.tuning.length > 0;
    // alphaTab 的 tuning 由最細的弦排到最粗的；我們的 index 0 是最粗的那根
    const open = stringed ? [...staff.tuning].reverse() : [];
    const capo = stringed ? Math.max(0, staff.capo) : 0;
    const program = track.playbackInfo.program;
    // 只有 MusicXML 會這樣（判斷跟 alphaTab 內部的 GeneralMidi.isPiano 一樣，它沒有匯出）：Guitar Pro 檔的手指是直接存的
    const pianoNumbering = musicXml && (program <= 7 || (program >= 16 && program <= 23));
    const notes: TabNote[] = [];
    /** 連結線的起點：後面的音接在它上面，延長長度 */
    const tied = new Map<AtNote, TabNote>();

    for (const lookup of bars) {
      const bar = staff.bars[lookup.masterBar.index];
      if (!bar) continue;
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest || beat.graceType !== 0) continue;
          const startTick = lookup.start + beat.playbackStart;
          const endTickOfBeat = startTick + beat.playbackDuration;
          const start = toSec(startTick);
          const end = toSec(endTickOfBeat);
          for (const n of beat.notes) {
            if (n.isDead || staff.isPercussion) continue;
            if (n.isTieDestination && n.tieOrigin) {
              const origin = tied.get(n.tieOrigin);
              if (origin) {
                origin.duration = Math.max(origin.duration, end - origin.start);
                tied.set(n, origin);
                continue;
              }
            }
            const out: TabNote = {
              // alphaTab 的音高已經含移調夾（stringTuning = 移調夾 + 空弦）；泛音用按的那個音，品數才對得上
              pitch: stringed ? n.realValueWithoutHarmonic : n.realValue,
              start,
              duration: Math.max(0.05, end - start),
              velocity: 0.8,
            };
            if (stringed && n.string >= 1 && n.string <= open.length && n.fret >= 0) {
              out.string = n.string - 1;
              out.fret = n.fret + capo;
              const finger = fingerOf(n, pianoNumbering);
              if (finger !== undefined) out.finger = finger;
            }
            if (out.pitch < 0 || out.pitch > 127) continue;
            notes.push(out);
            tied.set(n, out);
          }
        }
      }
    }
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    const info = stringed ? classifyTuning(open) : null;
    tracks.push({
      index: track.index,
      name: track.name,
      tuning: info ? { ...info, open } : null,
      capo,
      notes,
      hasFrets: notes.some((n) => n.fret !== undefined),
      hasFingers: notes.some((n) => n.finger !== undefined),
      percussion: staff.isPercussion,
    });
  }

  return {
    title: score.title?.trim() ?? '',
    artist: score.artist?.trim() ?? '',
    tempo: score.tempo,
    duration: toSec(endTick),
    timing: {
      tempos: points.map((p) => ({ beat: p.tick / QUARTER_TICKS, sec: p.sec, bpm: p.bpm })),
      meters: meters(bars),
      fifths: Math.max(-7, Math.min(7, (bars[0]?.masterBar.keySignature as number | undefined) ?? 0)),
      assumed: false,
    },
    tracks,
  };
}

/**
 * 預設選哪一軌：跟目前樂器一樣、標準定弦、有品數的最好；再來是同一種樂器；
 * 再來是任何吉他、烏克麗麗；都沒有就是第一個有音的非鼓音軌。沒有能練的軌是 -1。
 */
export function defaultTrack(tracks: TabTrack[], instrument: StringKind): number {
  const playable = tracks.filter((t) => !t.percussion && t.notes.length > 0);
  const score = (t: TabTrack) => {
    const kind = t.tuning?.kind ?? null;
    if (kind === instrument && t.tuning?.standard && t.hasFrets) return 4;
    if (kind === instrument) return 3;
    if (kind) return 2;
    return 1;
  };
  let best: TabTrack | null = null;
  for (const t of playable) if (!best || score(t) > score(best)) best = t;
  return best ? tracks.indexOf(best) : -1;
}

export type FingeringProblem =
  | { kind: 'noFrets'; params?: undefined }
  /** strings 根弦、不是吉他或烏克麗麗 */
  | { kind: 'otherStrings'; params: { strings: number; tuning: string } }
  | { kind: 'otherInstrument'; params: { track: StringKind; instrument: StringKind } }
  | { kind: 'tuning'; params: { tuning: string; instrument: StringKind } }
  /** 按到第 fret 品，指板只有 frets 品；capo：有移調夾 */
  | { kind: 'tooHigh'; params: { fret: number; frets: number; instrument: StringKind; capo: boolean } };

/**
 * 這一軌能不能用檔案的指法練，不能的話為什麼（文字在 messages.ts 的 fingeringProblemText）。
 * 指板與 TAB 捲軸只有標準定弦（烏克麗麗高音 G、低音 G 都算），定弦不同或樂器不同時改用程式推算的指法。
 */
export function fileFingeringProblem(track: TabTrack, instrument: StringKind): FingeringProblem | null {
  if (!track.hasFrets || !track.tuning) return { kind: 'noFrets' };
  const { kind, standard } = track.tuning;
  if (kind === null) return { kind: 'otherStrings', params: { strings: track.tuning.open.length, tuning: track.tuning.label } };
  if (kind !== instrument) return { kind: 'otherInstrument', params: { track: kind, instrument } };
  if (!standard) return { kind: 'tuning', params: { tuning: track.tuning.label, instrument } };
  const frets = instrument === 'guitar' ? GUITAR.frets : UKULELE.frets;
  const high = Math.max(...track.notes.map((n) => n.fret ?? 0));
  if (high > frets) return { kind: 'tooHigh', params: { fret: high, frets, instrument, capo: track.capo > 0 } };
  return null;
}

/** 檔案開頭是不是 MIDI（MThd） */
export function isMidiBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64;
}


/**
 * 是不是 MusicXML：文字檔開頭是 <（可能有 BOM、空白），或是壓縮檔但不是 Guitar Pro 7 以後的 .gp
 * （.gp 也是 zip，裡面一定有 Content/score.gpif）。
 */
export function isMusicXml(bytes: Uint8Array): boolean {
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++;
  if (bytes[i] === 0x3c) return true;
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const marker = 'score.gpif';
  outer: for (let j = 0; j + marker.length <= bytes.length; j++) {
    for (let k = 0; k < marker.length; k++) if (bytes[j + k] !== marker.charCodeAt(k)) continue outer;
    return false;
  }
  return true;
}
