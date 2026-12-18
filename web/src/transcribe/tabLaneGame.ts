/**
 * TAB 捲軸「節奏遊戲」的純邏輯（不碰 DOM，可以直接在 node 測）：
 * 手指顏色、音符屬於哪一組、和弦名稱、判定的文字與時間差、從練習物件讀出判定、特效的淡出。
 *
 * 規則：顏色只代表手指。判定（準、早、晚、漏掉、錯音）用亮度、形狀、文字表示，不把音符改成綠色或紅色。
 */
import { chordFromPitches } from '@arpeglow/midi-core/chords'; // pragma: allowlist secret
import { waitJudgements, type GameJudgement } from '@arpeglow/midi-core/gameScore'; // pragma: allowlist secret
import type { Note } from './engine';

/** 手指顏色（品牌的四個音符色）：0 空弦、1 食指、2 中指、3 無名指、4 小指 */
export interface FingerTone {
  /** 填色 */
  fill: string;
  /** 光暈用的 r,g,b */
  rgb: string;
  /** 寫在上面的字 */
  text: string;
}

/**
 * 深色：品牌原色，上面寫深色字（對比都在 5.9:1 以上）。
 * 淺色：同色相的深一階，上面寫白字（對比 ≥ 4.8:1，對淺色背景也 ≥ 4.5:1）。
 * 空弦是空心圈，字是一般文字色。
 */
export const FINGER_TONES: Record<'dark' | 'light', FingerTone[]> = {
  dark: [
    { fill: '#d4d9e4', rgb: '212,217,228', text: '#e7e9ef' },
    { fill: '#2ee4ff', rgb: '46,228,255', text: '#0b0d12' },
    { fill: '#6d92ff', rgb: '109,146,255', text: '#0b0d12' },
    { fill: '#b06cff', rgb: '176,108,255', text: '#0b0d12' },
    { fill: '#ff5d86', rgb: '255,93,134', text: '#0b0d12' },
  ],
  light: [
    { fill: '#4b5366', rgb: '75,83,102', text: '#171a23' },
    { fill: '#007c99', rgb: '0,124,153', text: '#ffffff' },
    { fill: '#3b5fe0', rgb: '59,95,224', text: '#ffffff' },
    { fill: '#8a3fe0', rgb: '138,63,224', text: '#ffffff' },
    { fill: '#d02a5c', rgb: '208,42,92', text: '#ffffff' },
  ],
};

/**
 * 這個音用哪個手指色。空弦（第 0 品）一律是空心；推算不出手指（0 但不是空弦）用食指色，
 * 「顯示手指」關掉時旁邊不寫手指號碼，所以顏色仍只代表手指。
 */
export function fingerTone(theme: 'dark' | 'light', fret: number, finger: number | undefined): { tone: FingerTone; open: boolean } {
  const tones = FINGER_TONES[theme];
  if (fret === 0) return { tone: tones[0], open: true };
  const f = finger && finger >= 1 && finger <= 4 ? finger : 1;
  return { tone: tones[f], open: false };
}

/** 判定的種類（hit 是等待模式彈完一組，判定區不寫字） */
export type JudgeKind = 'onTime' | 'early' | 'late' | 'missed' | 'hit' | 'wrong';

export function judgeLabel(kind: string): string {
  switch (kind) {
    case 'onTime':
      return '準';
    case 'early':
      return '早';
    case 'late':
      return '晚';
    case 'missed':
      return '漏掉';
    case 'wrong':
      return '錯音';
    default:
      // hit（等待模式彈完一組）不寫字：彈對才會往下走，寫了也沒有多的資訊
      return '';
  }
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

/** 判定線在 TAB 捲軸寬度的哪裡（設計稿 18%）。光軌（LightTrail）的音也從這裡飛上去 */
export const HIT_AT = 0.18;
/** TAB 捲軸左邊弦號那一欄的寬度（px） */
export const LANE_GUTTER = 44;
/** TAB 捲軸上面放和弦名稱那一條、下面留白（px） */
export const LANE_PAD_TOP = 30;
export const LANE_PAD_BOTTOM = 12;

/** 判定區目標圈的半徑：跟著一根弦那一列的高度，11–28 px */
export function laneRingR(stageH: number, rows: number): number {
  const rowH = (stageH - LANE_PAD_TOP - LANE_PAD_BOTTOM) / Math.max(1, rows);
  return Math.max(11, Math.min(28, rowH * 0.46));
}

/**
 * 判定線的 x（px，從跑道 canvas 的左緣算）：寬度的 18%，但太窄（手機）時至少要讓開弦號欄和目標圈。
 * TAB 捲軸畫判定線、光軌的球從這裡飛上去，兩邊用同一個算法。
 */
export function hitLineX(width: number, ringR: number): number {
  return Math.round(Math.max(LANE_GUTTER + ringR + 16, width * HIT_AT));
}
