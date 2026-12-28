/**
 * TAB 捲軸「節奏遊戲」的純邏輯（不碰 DOM，可以直接在 node 測）：
 * 跑道的排版、音符屬於哪一組、和弦名稱、判定的文字與時間差、從練習物件讀出判定、特效的淡出。
 *
 * 規則：品數、手指號碼一律是墨色（藍色只表示「下一個」）。判定（準、早、晚、漏掉、錯音）一定有字有形狀，寫在自己的紙片上，
 * 不把音符改成綠色或紅色。
 */
import { chordFromPitches } from '@arpeglow/midi-core/chords'; // pragma: allowlist secret
import { waitJudgements, type GameJudgement } from '@arpeglow/midi-core/gameScore'; // pragma: allowlist secret
import { getMessages } from '@arpeglow/midi-core/i18n';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import type { Note } from './engine';
import { tabLaneMessages } from './tabLane.messages';

/** 判定的種類（hit 是等待模式彈完一組，判定區不寫字） */
export type JudgeKind = 'onTime' | 'early' | 'late' | 'missed' | 'hit' | 'wrong';

export function judgeLabel(kind: string): string {
  switch (kind) {
    case 'onTime':
    case 'early':
    case 'late':
    case 'missed':
      return getMessages(musicMessages).judgement[kind];
    case 'wrong':
      return getMessages(tabLaneMessages).wrongNote;
    default:
      // hit（等待模式彈完一組）不寫字：彈對才會往下走，寫了也沒有多的資訊
      return '';
  }
}

/**
 * 目前語言的判定字裡最寬的一個詞是幾 em：判定紙片照它決定字級。詞跟詞之間可以換行。
 * 漢字一個 1 em；其他文字每個系統的字寬不一樣，由 measure 量實際的字型（回傳 em）。
 */
export function judgeEm(measure: (word: string) => number): number {
  const words = ['onTime', 'early', 'late', 'missed', 'wrong'].flatMap((k) => judgeLabel(k).split(' '));
  return Math.max(...words.map((w) => (/^\p{Script=Han}+$/u.test(w) ? w.length : measure(w))));
}

/** 時間差：+12 ms、−8 ms、±0 ms。沒有時間差（漏掉、等待模式）是空字串 */
export function formatDelta(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '';
  const r = Math.round(ms);
  if (r === 0) return '±0 ms';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)} ms`;
}

/**
 * 每一組有哪些音、每個音屬於哪一組（跟 buildSteps 同一種分法：開始時間在 [time, waitAt]、音高在這一組裡）。
 * notes 依開始時間排序。plays 是「這隻手要彈的」（Practice.plays）。
 */
export function mapSteps(
  notes: readonly Note[],
  steps: readonly { time: number; waitAt: number; pitches: number[] }[],
  plays: (n: Note) => boolean = () => true,
): { stepOf: Map<Note, number>; notesOf: Note[][] } {
  const stepOf = new Map<Note, number>();
  const notesOf: Note[][] = steps.map(() => []);
  let lo = 0;
  steps.forEach((s, i) => {
    while (lo < notes.length && notes[lo].start < s.time - 1e-6) lo++;
    for (let k = lo; k < notes.length && notes[k].start <= s.waitAt + 1e-6; k++) {
      const n = notes[k];
      if (stepOf.has(n) || !s.pitches.includes(n.pitch) || !plays(n)) continue;
      stepOf.set(n, i);
      notesOf[i].push(n);
    }
  });
  return { stepOf, notesOf };
}

export interface ChordMark {
  time: number;
  name: string;
}

/**
 * 跑道上方的和弦名稱：每一組同時按下的音（三個音以上）認得出和弦就標，跟前一個一樣不重複標。
 * 旋律（單音）認不出和弦：回傳空陣列，畫面上就不標。
 */
export function chordMarks(groups: readonly { start: number; pitches: readonly number[] }[]): ChordMark[] {
  const out: ChordMark[] = [];
  for (const g of groups) {
    if (new Set(g.pitches.map((p) => ((p % 12) + 12) % 12)).size < 3) continue;
    const name = chordFromPitches(g.pitches);
    if (!name || out[out.length - 1]?.name === name) continue;
    out.push({ time: g.start, name });
  }
  return out;
}

/** 練習物件裡判定要用到的部分（RhythmPractice 有 recent / result；Practice 沒有） */
export interface JudgeSource {
  idx: number;
  steps: readonly { time: number; waitAt: number; pitches: number[] }[];
  stats(nowMs: number): { startStep: number };
  missSpots(): readonly { at: number }[];
  recent?: (n: number) => readonly GameJudgement[];
}

/** 這次練習到現在的判定（照判定先後）。節奏模式讀 recent()，等待模式彈完一組算一個 hit */
export function judgementsOf(p: JudgeSource, rhythm: boolean): GameJudgement[] {
  if (rhythm && p.recent) return [...p.recent(Math.max(1, p.steps.length))];
  const first = p.stats(0).startStep;
  return waitJudgements(p.steps, first, p.idx, p.missSpots().map((m) => m.at));
}

/** 一個畫在判定區的回饋（判定字、爆開的圈） */
export interface JudgeFx {
  index: number;
  kind: JudgeKind;
  deltaMs: number | null;
  /** 開始的時間（performance.now） */
  at: number;
}

/**
 * 從練習物件找出「剛剛判完」的組：跟上一次看到的判定數量比，多出來的就是新的。
 * 數量變少（重新開始、拖進度、換了練習物件）只重新記，不放特效。
 */
export class JudgeTracker {
  private source: unknown = null;
  private seen = 0;

  /** 回傳新判定（照先後）；第一次看到這個練習物件不回傳，免得一打開就把舊的判定全放一次 */
  update(source: unknown, js: readonly GameJudgement[]): GameJudgement[] {
    if (source !== this.source) {
      this.source = source;
      this.seen = js.length;
      return [];
    }
    if (js.length < this.seen) {
      this.seen = js.length;
      return [];
    }
    const fresh = js.slice(this.seen);
    this.seen = js.length;
    return fresh;
  }
}

/** 判定字停多久（ms），最後一段淡出 */
export const JUDGE_HOLD_MS = 900;
export const JUDGE_FADE_MS = 300;
/** 彈中時爆開的圈多久 */
export const BURST_MS = 380;

/** 判定字的透明度：0 = 不畫 */
export function judgeAlpha(age: number): number {
  if (age < 0) return 1;
  if (age <= JUDGE_HOLD_MS) return 1;
  return Math.max(0, 1 - (age - JUDGE_HOLD_MS) / JUDGE_FADE_MS);
}

/** 爆開的圈：0→1 的進度，過了是 null */
export function burstProgress(age: number): number | null {
  if (age < 0 || age > BURST_MS) return null;
  return age / BURST_MS;
}

/** 特效還在動：要繼續自己排下一格 */
export function fxLive(fx: JudgeFx | null, now: number): boolean {
  return !!fx && now - fx.at < JUDGE_HOLD_MS + JUDGE_FADE_MS;
}

/** 判定線在跑道寬度的哪裡。左邊留給判定字，右邊是接下來的音。光軌（LightTrail）沒拿到實際位置時也用這個 */
export const HIT_AT = 0.235;
/** 這麼窄（手機）時弦號欄縮小、判定線往右讓一點，判定字才放得下 */
export const LANE_NARROW = 600;
/** 左邊弦號那一欄的寬度（px） */
export const LANE_GUTTER = 52;
export const LANE_GUTTER_NARROW = 36;
/** 弦的上面放和弦名稱、下面放小節數字的留白（px） */
export const LANE_PAD_TOP = 30;
export const LANE_PAD_BOTTOM = 20;
/** 品數最小、最大的字級（px） */
export const DIGIT_MIN = 12;
export const DIGIT_MAX = 118;
/** 字級小於這個就不畫手指小圓：縮下去看不清楚，也會蓋到旁邊的品數 */
export const BADGE_MIN_DIGIT = 24;

export const laneGutter = (width: number) => (width < LANE_NARROW ? LANE_GUTTER_NARROW : LANE_GUTTER);

export interface LaneRows {
  /** 1 弦（最上面那條）的 y */
  top: number;
  /** 相鄰兩根弦的距離：弦把高度分完，烏克麗麗 4 根的間距比吉他 6 根大 */
  gap: number;
  /** 品數最大的字級 */
  digit: number;
}

/** 弦的位置與品數大小：rows 根弦平均分掉整個跑道的高度 */
export function laneRows(stageH: number, rows: number): LaneRows {
  const n = Math.max(1, rows);
  const gap = Math.max(8, (stageH - LANE_PAD_TOP - LANE_PAD_BOTTOM) / n);
  return { top: LANE_PAD_TOP + gap / 2, gap, digit: Math.max(DIGIT_MIN, Math.min(DIGIT_MAX, gap * 0.92)) };
}

/**
 * 判定線的 x（px，從跑道 canvas 的左緣算）。太窄時不照比例，讓開弦號欄、判定字和半個品數。
 * TAB 捲軸畫判定線、光軌的球從這裡飛上去，兩邊用同一個算法。
 */
export function hitLineX(width: number, digit: number): number {
  return Math.round(Math.max(laneGutter(width) + 56 + digit * 0.35, width * HIT_AT));
}

/** 品數的半寬（字級的倍數）：一位數、兩位數（10 品以上） */
export const digitHalf = (fret: number) => (fret >= 10 ? 0.6 : 0.31);
/** 手指小圓的圓心離品數中心多遠、半徑（字級的倍數）；兩位數的往右讓 */
export const badgeX = (fret: number) => (fret >= 10 ? 0.8 : 0.52);
export const BADGE_Y = -0.4;
export const badgeR = (digit: number) => Math.max(8.5, digit * 0.26);
/** 品數右邊伸出去多遠（字級的倍數），含手指小圓 */
const rightOf = (fret: number, badge: boolean) => (badge ? badgeX(fret) + 0.27 : digitHalf(fret));

/** 跑道上的一個音，照開始時間排好 */
export interface LaneNote {
  start: number;
  /** 第幾根弦（0 = 最粗） */
  string: number;
  fret: number;
  finger: number;
}

export interface LaneFit {
  /** 每個音的字級 */
  size: Float32Array;
  /** 有沒有地方畫手指小圓（空弦沒有手指） */
  badge: Uint8Array;
  /** 同一根弦的下一個音（沒有是 -1） */
  next: Int32Array;
}

/**
 * 每個音畫多大：同一根弦上相鄰的兩個音不能疊在一起，太近就兩個都縮小，縮到放不下手指小圓就不畫小圓。
 * 不同弦的不會疊：字高小於弦距（laneRows 的 digit）。
 */
export function fitDigits(notes: readonly LaneNote[], pxPerSec: number, max: number, fingers = true): LaneFit {
  const n = notes.length;
  const size = new Float32Array(n);
  const badge = new Uint8Array(n);
  const next = new Int32Array(n).fill(-1);
  const prevOn = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const p = prevOn.get(notes[i].string);
    if (p !== undefined) next[p] = i;
    prevOn.set(notes[i].string, i);
    badge[i] = fingers && notes[i].finger > 0 && notes[i].fret > 0 ? 1 : 0;
  }
  const shrink = () => {
    size.fill(max);
    for (let i = 0; i < n; i++) {
      const j = next[i];
      if (j < 0) continue;
      const gap = (notes[j].start - notes[i].start) * pxPerSec - 4;
      const s = Math.max(DIGIT_MIN, gap / (rightOf(notes[i].fret, badge[i] === 1) + digitHalf(notes[j].fret)));
      if (s < size[i]) size[i] = s;
      if (s < size[j]) size[j] = s;
    }
  };
  shrink();
  for (let i = 0; i < n; i++) if (size[i] < BADGE_MIN_DIGIT) badge[i] = 0;
  // 少了幾個小圓，讓出來的地方給品數
  shrink();
  // 大小盡量一致：以偏小的那些為準，只有特別擠的才更小
  if (n) {
    const base = size.slice().sort()[Math.floor(n * 0.2)];
    for (let i = 0; i < n; i++) if (size[i] > base) size[i] = base;
  }
  return { size, badge, next };
}

/** 這首歌相鄰兩組音通常隔多久（秒）：四分位數，快的那一邊 */
export function typicalGap(starts: readonly number[]): number {
  const gaps: number[] = [];
  let last = -Infinity;
  for (const t of starts) {
    if (t - last <= 0.02) continue;
    if (last > -Infinity) gaps.push(t - last);
    last = t;
  }
  gaps.sort((a, b) => a - b);
  return gaps.length ? Math.max(0.05, gaps[Math.floor(gaps.length * 0.25)]) : 0.5;
}

/**
 * ×1 時跑道每秒走幾 px：相鄰兩組大約隔 86–190 px（畫面越寬越開），而且至少放得下一個大字加手指小圓。
 * 太快的歌至少看得到前面 1.4 秒；太慢的歌不低於 90 px／秒。
 */
export function laneSpeed(gapSec: number, width: number, hitX: number, digit: number): number {
  const want = Math.max(86, Math.min(190, width / 7.4), digit * 1.25);
  return Math.max(90, Math.min(want / gapSec, Math.max(90, (width - hitX) / 1.4)));
}

/** 依時間排好的 starts 裡，最後一個 ≤ t 的位置；都比 t 晚是 -1 */
export function lastAtOrBefore(starts: readonly number[], t: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** 左手手指的名稱（目前的語言）：1 食指…4 小指，0 是空弦 */
export function fingerName(finger: number): string {
  const names: Record<number, string> = getMessages(tabLaneMessages).fingers;
  return names[finger] ?? '';
}

/** 一組音用說的：單音「1 弦 3 格」＋手指，認得出的和弦「C 和弦」，其他列出每一根弦 */
export function sayGroup(spots: readonly { string: number; fret: number; finger?: number }[], rows: number, chord: string | null): { pos: string; finger: string } {
  if (!spots.length) return { pos: '', finger: '' };
  const t = getMessages(tabLaneMessages);
  if (spots.length > 1 && chord) return { pos: t.chord(chord), finger: '' };
  if (spots.length > 3) return { pos: t.manyStrings(spots.length), finger: '' };
  const pos = t.places([...spots].sort((a, b) => b.string - a.string).map((s) => ({ string: rows - s.string, fret: s.fret })));
  const { fret, finger = 0 } = spots[0];
  return { pos, finger: spots.length === 1 && fret && finger ? fingerName(finger) : '' };
}
