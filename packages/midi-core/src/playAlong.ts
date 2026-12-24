/**
 * 和弦跟彈（/chords/play）的純邏輯：準備要顯示的譜、拍子時鐘換算、目前與下一個和弦、
 * 刷法、移調夾選項、重複段落、設定。不碰 DOM，Node 測試可以直接 import。
 *
 * 拍子的說法：
 * - 「歌曲拍」：chordTimeline 的拍數，從 0 開始，單位是拍號的分母。
 * - 「時鐘拍」（raw）：從錨點用音訊時鐘推算出的拍數。預備拍是負的方向：從 runStart − countIn 開始數，
 *   數到 runStart 才進入歌曲。開了重複段落時，raw 超過段落結尾會折回段落開頭（wrapBeat）。
 */
import { parseChord, simplifyChord, transposeChord } from './chords';
import {
  chordTimeline,
  eventIndexAtBeat,
  parseChordSheet,
  setBlockBeats,
  sheetChords,
  transposeSheet,
  type ChordEvent,
  type ChordSheet,
  type ChordTimeline,
} from './chordSheet';
import { suggestCapo } from './capo';
import { applyTextEdits, tokenizeSheet } from './chordTokens';
import type { ShapeInstrument, StringFret } from './chordShapes';

export const DEFAULT_TEMPO = 80;
export const MIN_TEMPO = 30;
export const MAX_TEMPO = 240;
export const MAX_CAPO = 9;
const EPS = 1e-6;

export function clampTempo(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_TEMPO;
  return Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(bpm)));
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

// ───────────────────────── 要顯示的譜 ─────────────────────────

export interface PlayOptions {
  /** 移調（半音）：相對於原曲實際聽到的音高 */
  transpose: number;
  /** 使用者夾的移調夾格數 */
  capo: number;
  /** 簡化和弦（只剩三和弦） */
  simplify: boolean;
}

export interface PlayView {
  /** 手要按的和弦譜（已移調、扣掉移調夾、簡化） */
  sheet: ChordSheet;
  timeline: ChordTimeline;
  /** 看不懂的和弦（不重複，照出現順序） */
  invalid: string[];
}

/** 原譜的移調夾：譜上寫的是按法，實際聽到的音高要再加上它 */
export function sheetCapo(base: ChordSheet): number {
  const c = base.meta.capo;
  return c !== undefined && Number.isInteger(c) && c >= 0 ? c : 0;
}

/**
 * 實際聽到的 = 譜上寫的 + 原譜移調夾 + 移調；手按的 = 實際聽到的 − 使用者的移調夾，再看要不要簡化。
 * 沒動任何設定（移調 0、移調夾跟原譜一樣、不簡化）時照原譜顯示，不重新拼升降記號。
 */
export function prepareSheet(base: ChordSheet, opts: PlayOptions): PlayView {
  const shift = sheetCapo(base) + opts.transpose - opts.capo;
  let sheet = shift === 0 ? base : transposeSheet(base, shift);
  if (opts.simplify) {
    sheet = {
      meta: sheet.meta,
      lines: sheet.lines.map((line) =>
        line.kind === 'lyrics' || line.kind === 'bars'
          ? {
              ...line,
              segments: line.segments.map((s) =>
                s.chord !== undefined && !s.invalid ? { ...s, chord: simplifyChord(s.chord, 'triad') } : s,
              ),
            }
          : line,
      ),
    };
  }
  const invalid: string[] = [];
  for (const line of base.lines) {
    if (line.kind !== 'lyrics' && line.kind !== 'bars') continue;
    for (const s of line.segments) if (s.invalid && s.chord !== undefined && !invalid.includes(s.chord)) invalid.push(s.chord);
  }
  return { sheet, timeline: chordTimeline(sheet), invalid };
}

/** 實際聽到的調：譜上的 key（看得懂的話），否則第一個和弦；都沒有回傳 null */
export function soundingKey(base: ChordSheet, transpose: number): string | null {
  const written = base.meta.key && parseChord(base.meta.key) ? base.meta.key : sheetChords(base)[0];
  if (!written) return null;
  return transposeChord(written, sheetCapo(base) + transpose);
}

export interface CapoChoice {
  capo: number;
  /** 夾了之後按的調，例如 'G'；沒有和弦時是 null */
  shapeKey: string | null;
  /** 在 suggestCapo 的前幾名裡（越小越好，從 1 開始）；不在就是 null */
  rank: number | null;
}

/** 移調夾 0–MAX_CAPO 格的選項，標出按法最簡單的前幾名 */
export function capoChoices(base: ChordSheet, transpose: number, simplify: boolean, instrument: ShapeInstrument): CapoChoice[] {
  const key = soundingKey(base, transpose);
  const shift = sheetCapo(base) + transpose;
  let chords = sheetChords(base).map((c) => transposeChord(c, shift));
  if (simplify) chords = chords.map((c) => simplifyChord(c, 'triad'));
  const suggestions = chords.length ? suggestCapo(chords, instrument, { key: key ?? undefined, limit: 3, maxCapo: MAX_CAPO }) : [];
  return Array.from({ length: MAX_CAPO + 1 }, (_, capo) => {
    const rank = suggestions.findIndex((s) => s.capo === capo);
    // 調名自己決定升降記號（夾 1 格的 Bb 調按 A 調）
    const shapeKey = key ? transposeChord(key, -capo) : null;
    return { capo, shapeKey, rank: rank < 0 ? null : rank + 1 };
  });
}

// ───────────────────────── 時鐘 ─────────────────────────

/** 錨點：音訊時鐘 time 秒時，時鐘拍是 beat；之後以 bpm 往前走 */
export interface Anchor {
  time: number;
  beat: number;
  bpm: number;
}

export function beatAt(a: Anchor, time: number): number {
  return a.beat + ((time - a.time) * a.bpm) / 60;
}

export function timeAtBeat(a: Anchor, beat: number): number {
  return a.time + ((beat - a.beat) * 60) / a.bpm;
}

/** 換速度：在 time 這一刻接續目前的拍子，之後用新的速度 */
export function reanchor(a: Anchor, time: number, bpm: number): Anchor {
  return { time, beat: beatAt(a, time), bpm };
}

export interface Loop {
  start: number;
  end: number;
  /** 重複的是哪一行（sheet.lines 的索引） */
  line: number;
}

/** 時鐘拍 → 歌曲拍：開了重複段落時，到段落結尾就折回開頭 */
export function wrapBeat(raw: number, loop: Loop | null): number {
  if (!loop || raw < loop.end - EPS) return raw;
  const len = loop.end - loop.start;
  if (!(len > 0)) return raw;
  return loop.start + mod(raw - loop.start, len);
}

/** 預備拍數：一小節（4/4 就是 4 拍）；一小節只有 1、2 拍時數兩小節 */
export function countInBeats(beatsPerBar: number): number {
  const n = Math.max(1, Math.round(beatsPerBar));
  return n >= 3 ? n : n * 2;
}

export type Phase =
  | { kind: 'countIn'; /** 還剩幾拍開始（4、3、2、1） */ left: number }
  | { kind: 'play'; beat: number }
  | { kind: 'end' };

/** runStart：這次從歌曲第幾拍開始；raw 在它之前就是預備拍 */
export function phaseAt(raw: number, runStart: number, totalBeats: number, loop: Loop | null): Phase {
  if (raw < runStart - EPS) return { kind: 'countIn', left: Math.ceil(runStart - raw - EPS) };
  const beat = wrapBeat(raw, loop);
  if (!loop && beat >= totalBeats - EPS) return { kind: 'end' };
  return { kind: 'play', beat };
}

/** 節拍器這一下要不要重音：預備拍的第一下、歌曲裡每小節第一拍 */
export function clickAccent(raw: number, runStart: number, countIn: number, beatsPerBar: number, loop: Loop | null): boolean {
  if (raw < runStart - EPS) return Math.abs(raw - (runStart - countIn)) < EPS;
  const pos = mod(wrapBeat(raw, loop), beatsPerBar);
  return pos < EPS || pos > beatsPerBar - EPS;
}

/** [from, to) 之間的整數時鐘拍（節拍器要響的地方） */
export function clickBeats(from: number, to: number): number[] {
  const out: number[] = [];
  for (let k = Math.ceil(from - EPS) || 0; k < to - EPS && out.length < 64; k++) out.push(k);
  return out;
}

// ───────────────────────── 目前與下一個和弦 ─────────────────────────

/**
 * 目前的和弦：beat 落在哪個事件；落在空隙（例如開頭的空小節）時用前一個，
 * 在第一個之前用第一個。沒有事件回傳 -1。
 */
export function currentEventIndex(events: readonly ChordEvent[], beat: number): number {
  if (!events.length) return -1;
  const i = eventIndexAtBeat(events, beat);
  if (i >= 0) return i;
  let last = 0;
  for (let k = 0; k < events.length; k++) {
    if (events[k].startBeat <= beat + EPS) last = k;
    else break;
  }
  return last;
}

export interface Upcoming {
  index: number;
  /** 再幾拍換到它（無條件進位，至少 1） */
  beats: number;
}

/** 下一個和弦與倒數拍數。開了重複段落、目前在段落最後時，下一個是段落開頭；沒有下一個回傳 null */
export function nextEvent(events: readonly ChordEvent[], index: number, beat: number, loop: Loop | null): Upcoming | null {
  if (index < 0) return null;
  const cur = events[index];
  const end = cur.startBeat + cur.beats;
  if (loop && end >= loop.end - EPS) {
    const first = currentEventIndex(events, loop.start);
    return first < 0 ? null : { index: first, beats: Math.max(1, Math.ceil(loop.end - beat - EPS)) };
  }
  if (index + 1 >= events.length) return null;
  return { index: index + 1, beats: Math.max(1, Math.ceil(events[index + 1].startBeat - beat - EPS)) };
}

/** 一行和弦當成重複段落；這行沒有和弦回傳 null */
export function lineLoop(events: readonly ChordEvent[], line: number): Loop | null {
  const inLine = events.filter((e) => e.line === line);
  if (!inLine.length) return null;
  const last = inLine[inLine.length - 1];
  return { start: inLine[0].startBeat, end: last.startBeat + last.beats, line };
}

// ───────────────────────── 這一段每個和弦幾拍 ─────────────────────────

/** 「這一段每個和弦」的選項：兩小節、一小節、半小節（一小節拍數是偶數時）、一拍，再加上目前的值；多的在前 */
export function blockBeatChoices(beatsPerBar: number, current: number | null): number[] {
  const out = [beatsPerBar * 2, beatsPerBar];
  if (beatsPerBar % 2 === 0) out.push(beatsPerBar / 2);
  out.push(1);
  if (current !== null) out.push(current);
  return [...new Set(out)].sort((a, b) => b - a);
}

/** 選項旁邊的說明：「（一小節）」「（兩小節）」「（半小節）」，其他沒有 */
export function blockBeatsHint(beats: number, beatsPerBar: number): string {
  return beats === beatsPerBar ? '（一小節）' : beats === beatsPerBar * 2 ? '（兩小節）' : beats * 2 === beatsPerBar ? '（半小節）' : '';
}

/** 有看得懂的和弦的歌詞行、小節線行的行號（照順序） */
function chordLineIndexes(sheet: ChordSheet): number[] {
  return sheet.lines.flatMap((l, i) =>
    (l.kind === 'lyrics' || l.kind === 'bars') && l.segments.some((g) => g.chord !== undefined && !g.invalid) ? [i] : [],
  );
}

export interface Rebeat {
  /** 改好的和弦譜原文 */
  text: string;
  /** 新的時間軸裡，同一行和弦的開頭拍（改完要跳回這裡） */
  seekBeat: number;
}

/**
 * 把第 line 行所在那一段改成每個和弦 beats 拍（setBlockBeats），並算出改完之後要跳到哪一拍。
 * 拍數變了，後面的和弦都會移位，所以回到這一行的開頭；插入或拿掉的 {beats} 行會讓行號變，
 * 用「第幾個有和弦的行」對回去。原文沒變（同樣的拍數、那一段只有小節線）回傳 null。
 */
export function rebeatBlock(text: string, line: number, beats: number): Rebeat | null {
  const next = setBlockBeats(text, line, beats);
  if (next === text) return null;
  const ordinal = chordLineIndexes(parseChordSheet(text)).indexOf(line);
  const nextSheet = parseChordSheet(next);
  const nextLine = ordinal >= 0 ? chordLineIndexes(nextSheet)[ordinal] : undefined;
  const seekBeat = chordTimeline(nextSheet).events.find((e) => e.line === nextLine)?.startBeat ?? 0;
  return { text: next, seekBeat };
}

/**
 * 只改一個和弦的拍數（歌詞行第 line 行、第 segment 段），寫成 `[C:2]`；其他字都不動。
 * 選的拍數跟這一段本來的一樣就把 `:N` 拿掉，之後改整段時會跟著走。
 * 跳回這一行的開頭，才聽得到前後怎麼接。小節行、沒變、找不到就回傳 null。
 */
export function rebeatChord(text: string, line: number, segment: number, beats: number): Rebeat | null {
  if (!Number.isFinite(beats) || beats <= 0) return null;
  const { sheet, tokens } = tokenizeSheet(text);
  const t = tokens.find((x) => x.line === line && x.segment === segment);
  if (!t || t.invalid || sheet.lines[line].kind !== 'lyrics') return null;
  const close = text.indexOf(']', t.end);
  const write = (suffix: string) => applyTextEdits(text, [{ start: t.end, end: close, text: suffix }]);
  const events = (s: string) => chordTimeline(parseChordSheet(s)).events;
  const plain = write('');
  const own = events(plain).find((e) => e.line === line && e.segment === segment)?.beats;
  const next = own === beats ? plain : write(`:${beats}`);
  if (next === text) return null;
  return { text: next, seekBeat: events(next).find((e) => e.line === line)?.startBeat ?? 0 };
}

// ───────────────────────── 刷法 ─────────────────────────

/** D = 下刷 ↓、U = 上刷 ↑、- = 這一格不刷 */
export type Stroke = 'D' | 'U' | '-';

export interface StrumPattern {
  id: string;
  label: string;
  /** 每拍幾格 */
  perBeat: number;
  /** 一小節的格子，長度 = 每小節拍數 × perBeat */
  steps: Stroke[];
}

const p = (id: string, label: string, perBeat: number, steps: string): StrumPattern => ({
  id,
  label,
  perBeat,
  steps: steps.split('') as Stroke[],
});

const PRESETS: Record<string, StrumPattern[]> = {
  '4/4': [
    p('down', '每拍一下', 1, 'DDDD'),
    p('folk', '民謠', 2, 'D-DU-UDU'),
    p('eighths', '八分上下', 2, 'DUDUDUDU'),
  ],
  '3/4': [p('down', '每拍一下', 1, 'DDD'), p('waltz', '華爾滋', 2, 'D-DUDU')],
  '2/4': [p('down', '每拍一下', 1, 'DD'), p('eighths', '八分上下', 2, 'DUDU')],
  '6/8': [p('two', '兩大拍', 1, 'D--D--'), p('six', '六八拍', 1, 'DDUDDU')],
};

/** 這個拍號可選的刷法；沒有預設的拍號給「每拍一下」（x/4 再加八分上下） */
export function strumPatterns(num: number, den: number): StrumPattern[] {
  const preset = PRESETS[`${num}/${den}`];
  if (preset) return preset;
  const n = Math.max(1, Math.round(num));
  const list = [p('down', '每拍一下', 1, 'D'.repeat(n))];
  if (den <= 4) list.push(p('eighths', '八分上下', 2, 'DU'.repeat(n)));
  return list;
}

export function strumPattern(id: string | undefined, num: number, den: number): StrumPattern {
  const list = strumPatterns(num, den);
  return list.find((x) => x.id === id) ?? list[0];
}

/** 歌曲拍 beat 落在刷法的第幾格 */
export function strumStepAt(pattern: StrumPattern, beat: number, beatsPerBar: number): number {
  const pos = mod(beat, beatsPerBar);
  return Math.min(pattern.steps.length - 1, Math.max(0, Math.floor(pos * pattern.perBeat + EPS)));
}

/** 刷法的箭頭字串，例如 '↓ ↓↑ ↑↓↑'（每拍一組） */
export function strumArrows(pattern: StrumPattern): string {
  const out: string[] = [];
  for (let i = 0; i < pattern.steps.length; i += pattern.perBeat) {
    out.push(
      pattern.steps
        .slice(i, i + pattern.perBeat)
        .map((s) => (s === 'D' ? '↓' : s === 'U' ? '↑' : '·'))
        .join(''),
    );
  }
  return out.join(' ');
}

// ───────────────────────── 和弦聲（照刷法刷） ─────────────────────────

export interface StrumHit {
  /** 時鐘拍（用來換算音訊時間） */
  raw: number;
  /** 歌曲拍（用來找和弦） */
  beat: number;
  dir: 'down' | 'up';
}

/**
 * 時鐘拍 [from, to) 之間要刷的地方：刷法的格子落在每 1/perBeat 拍上，'-' 不刷。
 * 預備拍不刷；沒開重複段落時，歌曲結束（totalBeats）之後不刷。
 * 區間是半開的，所以一段一段接著問（from 接上一次的 to）不會重複、也不會漏掉。
 */
export function strumHits(
  from: number,
  to: number,
  runStart: number,
  totalBeats: number,
  loop: Loop | null,
  pattern: StrumPattern,
  beatsPerBar: number,
): StrumHit[] {
  const out: StrumHit[] = [];
  const per = Math.max(1, Math.round(pattern.perBeat));
  // 預備拍整段跳過，不用一格一格數
  const first = Math.max(from, runStart);
  for (let k = Math.ceil(first * per - EPS) || 0; k / per < to - EPS && out.length < 64; k++) {
    const raw = k / per;
    if (raw < runStart - EPS) continue;
    const beat = wrapBeat(raw, loop);
    if (!loop && beat >= totalBeats - EPS) break;
    const s = pattern.steps[strumStepAt(pattern, beat, beatsPerBar)];
    if (s === 'D' || s === 'U') out.push({ raw, beat, dir: s === 'D' ? 'down' : 'up' });
  }
  return out;
}

/** 夾了移調夾：每根有按的弦實際高 capo 格（空弦也是），不彈的弦照舊 */
export function fretsWithCapo(frets: readonly StringFret[], capo: number): StringFret[] {
  return frets.map((f) => (f === 'x' ? 'x' : f + capo));
}

/** 一個按法會響的音高（MIDI）：空弦音高 + 格數，不彈的弦跳過 */
export function shapePitches(open: readonly number[], frets: readonly StringFret[]): number[] {
  const out: number[] = [];
  frets.forEach((f, i) => {
    if (f !== 'x' && i < open.length) out.push(open[i] + f);
  });
  return out;
}

// ───────────────────────── 設定 ─────────────────────────

/** 跟彈設定的 key：網頁存在 localStorage（隱私權政策會列出），App 存在裝置上的設定檔裡 */
export const SETTINGS_KEY = 'yt2midi.chordPlay';

/** 全站共用的偏好；速度、移調、移調夾跟著每首歌，不存 */
export interface PlaySettings {
  countIn: boolean;
  metronome: boolean;
  /** 照刷法刷出目前的和弦（吉他 / 烏克麗麗的合成音色） */
  chordSound: boolean;
  simplify: boolean;
  /** 每個拍號選的刷法 id，例如 { '4/4': 'folk' } */
  patterns: Record<string, string>;
  /** 「聽我彈」：使用者說他戴著耳機（和弦聲不會漏進麥克風，聽的時候不用關掉和弦聲） */
  headphones: boolean;
  /** 「聽我彈」的容許範圍 */
  tolerance: 'loose' | 'normal' | 'strict';
  /** 已經看過「聽我彈」的說明（只說明一次） */
  micIntroSeen: boolean;
}

export const DEFAULT_SETTINGS: PlaySettings = {
  countIn: true,
  metronome: true,
  chordSound: true,
  simplify: false,
  patterns: {},
  headphones: false,
  tolerance: 'normal',
  micIntroSeen: false,
};

/** 讀設定：格式不對的欄位用預設值，不丟例外 */
export function parseSettings(raw: string | null | undefined): PlaySettings {
  let o: unknown = null;
  try {
    o = raw ? JSON.parse(raw) : null;
  } catch {
    o = null;
  }
  const v = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const bool = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d);
  const patterns: Record<string, string> = {};
  if (v.patterns && typeof v.patterns === 'object') {
    for (const [k, id] of Object.entries(v.patterns as Record<string, unknown>)) {
      if (/^\d+\/\d+$/.test(k) && typeof id === 'string' && id.length <= 32) patterns[k] = id;
    }
  }
  return {
    countIn: bool(v.countIn, DEFAULT_SETTINGS.countIn),
    metronome: bool(v.metronome, DEFAULT_SETTINGS.metronome),
    chordSound: bool(v.chordSound, DEFAULT_SETTINGS.chordSound),
    simplify: bool(v.simplify, DEFAULT_SETTINGS.simplify),
    patterns,
    headphones: bool(v.headphones, DEFAULT_SETTINGS.headphones),
    tolerance: v.tolerance === 'loose' || v.tolerance === 'strict' || v.tolerance === 'normal' ? v.tolerance : DEFAULT_SETTINGS.tolerance,
    micIntroSeen: bool(v.micIntroSeen, DEFAULT_SETTINGS.micIntroSeen),
  };
}

// ───────────────────────── 顯示文字 ─────────────────────────

/** 「2 拍後」；1 拍時說「下一拍」 */
export function countdownText(beats: number): string {
  return beats <= 1 ? '下一拍' : `${beats} 拍後`;
}

/** 移調顯示：「原調」「+2」「−3」 */
export function transposeText(n: number): string {
  return n === 0 ? '原調' : n > 0 ? `+${n}` : `−${-n}`;
}
