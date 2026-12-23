/**
 * 練習舞台的純計算：字要多大才放得下、舞台分幾塊、藍色邊界什麼時候走到底。不碰 DOM，Node 測試直接用。
 * 量字寬的函式由畫面給（canvas measureText），單位是 em（字級 1px 時的寬度）。
 */
import type { ChordEvent } from '@arpeglow/midi-core/chordSheet';
import type { Loop } from '@arpeglow/midi-core/playAlong';

const EPS = 1e-6;
export type Measure = (text: string) => number;

export interface Fit {
  size: number;
  lines: string[];
}

/** 一句歌詞可以換行的小塊：英文一個字一塊，中文一個字一塊（標點跟著前一個字，不放在行首） */
export function lyricParts(text: string): string[] {
  const out: string[] = [];
  const re = /\s+|[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff66-\uff9f]|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff66-\uff9f]+/gu;
  for (const [t] of text.trim().matchAll(re)) {
    if (/^\s+$/.test(t)) {
      if (out.length) out[out.length - 1] += ' ';
    } else if (out.length && !out[out.length - 1].endsWith(' ') && /^[\p{P}\u3000-\u303f\uff01-\uff0f\uff1a-\uff1f]+$/u.test(t)) out[out.length - 1] += t;
    else out.push(t);
  }
  return out;
}

/** 和弦名只在斜線前換行：C#m7b5 / /G# */
export function chordParts(name: string): string[] {
  const i = name.indexOf('/');
  return i > 0 ? [name.slice(0, i), name.slice(i)] : [name];
}

function wrap(parts: readonly string[], widths: readonly number[], maxEm: number): string[] | null {
  const lines: string[] = [];
  let line = '';
  let w = 0;
  for (let i = 0; i < parts.length; i++) {
    if (widths[i] > maxEm + EPS) return null;
    if (line && w + widths[i] > maxEm + EPS) {
      lines.push(line.trimEnd());
      line = '';
      w = 0;
    }
    line += parts[i];
    w += widths[i];
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

/**
 * 在 width × height 裡最大能放多大的字。inkEm 是一行字的高度（em），leadEm 是行距。
 * 連一塊都放不下（一個很長的英文字）時照寬度縮小，一定放得進去。
 */
export function fitBlock(
  parts: readonly string[],
  width: number,
  height: number,
  measure: Measure,
  opts: { inkEm: number; leadEm: number; max?: number; /** 一行有折行的幾成大就不折（歌詞用；和弦名寧可在 / 前面折） */ oneLine?: number },
): Fit {
  if (!parts.length || width <= 0 || height <= 0) return { size: 0, lines: [] };
  const widths = parts.map(measure);
  let lo = 0;
  let hi = Math.min(opts.max ?? Infinity, height / opts.inkEm);
  let best: string[] | null = null;
  const at = (size: number) => {
    const lines = wrap(parts, widths, width / size);
    return lines && ((lines.length - 1) * opts.leadEm + opts.inkEm) * size <= height + EPS ? lines : null;
  };
  best = at(hi);
  if (best) return { size: hi, lines: best };
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    const l = at(mid);
    if (l) {
      lo = mid;
      best = l;
    } else hi = mid;
  }
  if (!best) return { size: 0, lines: [] };
  // 折行只大一點點就不折：「六八」疊成直的兩個字比小一點的一行難讀
  const one = Math.min(hi, width / parts.reduce((a, _, i) => a + widths[i], 0));
  const line = best.length > 1 && opts.oneLine && one >= lo * opts.oneLine ? at(one * 0.999) : null;
  if (line) return { size: one * 0.999, lines: line };
  return { size: lo, lines: best };
}

// ───────────────────────── 時間 ─────────────────────────

/** 畫面用的拍子：整數拍，和弦從半拍開始時用它自己的開頭（畫面一拍最多更新一兩次，中間的動作不經過 React） */
export function displayBeat(events: readonly ChordEvent[], index: number, beat: number): number {
  const whole = Math.floor(beat + EPS);
  const start = events[index]?.startBeat ?? 0;
  return start <= beat + EPS ? Math.max(whole, start) : whole;
}

export interface Run {
  /** 藍色邊界從哪一拍開始走、哪一拍走到底 */
  from: number;
  to: number;
  /** 換成第幾個和弦；null：後面不換了 */
  next: number | null;
}

/**
 * 同一個和弦連著好幾個（[C]一閃[C]一閃）時當成一段：邊界走到真的要換和弦的那一拍。
 * 開了重複段落時，段落的接縫一定算一次換（下一個是段落開頭）。
 */
export function chordRun(events: readonly ChordEvent[], index: number, loop: Loop | null): Run {
  const cur = events[index];
  if (!cur) return { from: 0, to: 0, next: null };
  let first = index;
  while (first > 0 && events[first - 1].chord === cur.chord && (!loop || events[first - 1].startBeat >= loop.start - EPS)) first--;
  let last = index;
  const ends = (i: number) => events[i].startBeat + events[i].beats;
  while (last + 1 < events.length && events[last + 1].chord === cur.chord && (!loop || ends(last) < loop.end - EPS)) last++;
  const from = loop ? Math.max(loop.start, events[first].startBeat) : events[first].startBeat;
  if (loop && ends(last) >= loop.end - EPS) {
    let head = events.findIndex((e) => e.startBeat + e.beats > loop.start + EPS);
    if (head < 0) head = first;
    return { from, to: loop.end, next: head };
  }
  return { from, to: ends(last), next: last + 1 < events.length ? last + 1 : null };
}

/** 一個和弦（烏克麗麗：一句歌詞）自己的一段 */
export function eventRun(events: readonly ChordEvent[], index: number, loop: Loop | null): Run {
  const cur = events[index];
  if (!cur) return { from: 0, to: 0, next: null };
  const end = cur.startBeat + cur.beats;
  if (loop && end >= loop.end - EPS) {
    const head = events.findIndex((e) => e.startBeat + e.beats > loop.start + EPS);
    return { from: Math.max(loop.start, cur.startBeat), to: loop.end, next: head < 0 ? null : head };
  }
  return { from: cur.startBeat, to: end, next: index + 1 < events.length ? index + 1 : null };
}

export const runProgress = (r: Run, beat: number): number => (r.to > r.from ? Math.min(1, Math.max(0, (beat - r.from) / (r.to - r.from))) : 0);

/** 第幾小節（從 0 開始） */
export const barAt = (beat: number, beatsPerBar: number): number => Math.max(0, Math.floor(beat / beatsPerBar + EPS));

/** 把 [from, to) 往外補滿整小節，當成重複段落 */
export function wholeBars(from: number, to: number, beatsPerBar: number, totalBeats: number, line: number): Loop {
  return {
    start: Math.floor(from / beatsPerBar + EPS) * beatsPerBar,
    end: Math.min(totalBeats, Math.ceil(to / beatsPerBar - EPS) * beatsPerBar),
    line,
  };
}

// ───────────────────────── 舞台的分塊 ─────────────────────────

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(b, v));
export const stagePad = (W: number) => clamp(14, W * 0.039, 56);

export interface GuitarLayout {
  tall: boolean;
  /** 藍色邊界的起點 */
  edge: number;
  name: Box;
  neck: Box;
  beats: Box;
  verdict: Box;
  /** 下一個和弦的整塊（tall 時是下面那一條） */
  next: Box;
  nextLabel: Box;
  nextName: Box;
  nextNeck: Box;
}

/** 吉他：現在 | 下一個 左右並排，邊界往左走。直的螢幕把「下一個」放到下面一條 */
export function guitarLayout(W: number, H: number, shape = true, nextShape = true): GuitarLayout {
  const P = stagePad(W);
  const tall = W < H * 1.02;
  if (tall) {
    const strip = H * 0.215;
    const h = H - strip;
    const top = Math.max(14, h * 0.05);
    const nameH = h * (W < 600 ? 0.53 : 0.6);
    const inner = W - 2 * P;
    const neckW = shape ? inner * 0.4 : 0;
    const gap = shape ? P * 1.1 : 0;
    const by = top + nameH + h * 0.05;
    const bh = h - by - h * 0.03;
    const vw = inner * 0.3;
    const nn = nextShape ? strip * 0.72 : 0;
    const label = inner * 0.34;
    return {
      tall,
      edge: W,
      name: { x: P, y: top, w: inner - neckW - gap, h: nameH },
      neck: { x: W - P - neckW, y: top, w: neckW - 8, h: nameH },
      beats: { x: P, y: by, w: inner - vw - 8, h: bh },
      verdict: { x: W - P - vw, y: by, w: vw, h: bh },
      next: { x: 0, y: h, w: W, h: strip },
      nextLabel: { x: P, y: h + strip * 0.16, w: label, h: strip * 0.68 },
      nextName: { x: P + label + 8, y: h + strip * 0.2, w: inner - label - nn - 8 - (nn ? 20 : 0), h: strip * 0.6 },
      nextNeck: { x: W - P - nn, y: h + strip * 0.1, w: nn, h: strip * 0.8 },
    };
  }
  const zx = W * 0.645;
  const nowR = zx - W * 0.03;
  const top = H * 0.075;
  const nameH = H * 0.56;
  const neckW = shape ? Math.min(nameH * 0.86, W * 0.215) : 0;
  const gap = shape ? W * 0.03 : 0;
  const by = top + nameH + H * 0.055;
  const bh = H - by - H * 0.035;
  const vw = clamp(110, (nowR - P) * 0.3, 260);
  const nw = W - P - zx;
  const nn = nextShape ? Math.min(nw * 0.44, nameH * 0.5) : 0;
  const ny = top + nameH * 0.42;
  return {
    tall,
    edge: zx - W * 0.018,
    name: { x: P, y: top, w: nowR - P - neckW - gap, h: nameH },
    neck: { x: nowR - neckW, y: top, w: neckW, h: nameH },
    beats: { x: P, y: by, w: nowR - P - vw - 12, h: bh },
    verdict: { x: nowR - vw, y: by, w: vw, h: bh },
    next: { x: zx, y: 0, w: W - zx, h: H },
    nextLabel: { x: zx, y: top, w: nw, h: nameH * 0.24 },
    nextName: { x: zx, y: ny, w: nw - nn - (nn ? W * 0.02 : 0), h: nameH * 0.58 },
    nextNeck: { x: W - P - nn, y: ny, w: nn, h: nameH * 0.58 },
  };
}

export interface UkuleleLayout {
  tall: boolean;
  /** 邊界的起點（從下往上走） */
  edge: number;
  glyph: Box;
  dockName: Box;
  dockNeck: Box;
  beats: Box;
  verdict: Box;
  next: Box;
  nextLyric: Box;
  nextName: Box;
  nextNeck: Box;
  nextLabel: Box;
}

/** 烏克麗麗：唱的那幾個字最大，和弦停在右邊，下一句從下面升上來 */
export function ukuleleLayout(W: number, H: number): UkuleleLayout {
  const P = stagePad(W);
  const tall = W < H * 1.02;
  const nar = W < 600;
  const strip = Math.max(84, H * (nar ? 0.26 : 0.22));
  const y0 = H - strip;
  const top = Math.max(10, H * 0.045);
  const inner = W - 2 * P;
  const dock = nar ? 88 : tall ? inner * 0.3 : clamp(130, W * 0.23, 320);
  const gap = nar ? 14 : W * 0.035;
  const beatsH = clamp(40, H * 0.13, 96);
  const by = y0 - beatsH - H * 0.015;
  const gh = by - top - H * 0.02;
  const dx = W - P - dock;
  const nameH = Math.min(gh * 0.27, dock * 0.62);
  const vw = clamp(92, inner * 0.24, 230);
  const nn = nar ? 40 : Math.min(strip * 0.6, 110);
  const labelH = nar ? 20 : 0;
  const nameW = nar ? 78 : dock - nn - 14;
  return {
    tall,
    edge: y0,
    glyph: { x: P, y: top, w: dx - gap - P, h: gh },
    dockName: { x: dx, y: top, w: dock, h: nameH },
    dockNeck: { x: dx, y: top + nameH + H * 0.02, w: dock, h: Math.min(gh - nameH - H * 0.02, dock * 1.25) },
    beats: { x: P, y: by, w: inner - vw - 12, h: beatsH },
    verdict: { x: W - P - vw, y: by, w: vw, h: beatsH },
    next: { x: 0, y: y0, w: W, h: strip },
    nextLyric: {
      x: P,
      y: y0 + (nar ? labelH + 22 : strip * 0.16),
      w: nar ? inner - nn - nameW - 26 : (dx - P) * 0.66,
      h: nar ? strip - labelH - 32 : strip * 0.68,
    },
    nextName: { x: nar ? W - P - nn - 12 - nameW : dx, y: y0 + strip * 0.27, w: nameW, h: strip * 0.46 },
    nextNeck: { x: W - P - nn, y: y0 + strip * 0.12, w: nn, h: strip * 0.76 },
    nextLabel: nar ? { x: P, y: y0 + 13, w: inner - nn - nameW - 26, h: labelH } : { x: P + (dx - P) * 0.68, y: y0 + strip * 0.3, w: (dx - P) * 0.32 - gap, h: strip * 0.4 },
  };
}

/** 下面那一行譜（含標題）多高；螢幕太矮（手機橫放）就不放，舞台才夠大 */
export function scoreLineHeight(H: number, W: number): number {
  if (H < 420) return 0;
  return W < 600 ? 128 : clamp(136, H * 0.2, 176);
}
