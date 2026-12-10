/**
 * 瀑布特效的純邏輯（不碰 DOM，可以直接在 node 測）：特效等級、掉格偵測、sprite 快取、第一個要畫的音符。
 */

/** 使用者的設定：auto = 預設全特效，畫面太慢時自動改簡潔；full / simple = 使用者自己選的，不自動改 */
export type FxPref = 'auto' | 'full' | 'simple';

export interface FxLevel {
  quality: 'full' | 'simple';
  /** 火花粒子 */
  sparks: boolean;
  /** 音符碰到琴鍵那一下的閃光 */
  flashes: boolean;
  /** 亮著的音、要彈的音外面那圈柔光（sprite） */
  glow: boolean;
  /** 要彈的音的呼吸閃爍 */
  pulse: boolean;
  /** canvas 最多用幾倍像素：手機 DPR 3 畫 2 倍已經看不出差別，像素少一半多 */
  maxDpr: number;
}

/**
 * 實際用的特效等級。
 * 系統設了「減少動態效果」：不放火花、閃光，也不呼吸（光暈照樣有，那是靜的）。
 */
export function fxLevel(pref: FxPref, autoSimple: boolean, reducedMotion: boolean): FxLevel {
  const simple = pref === 'simple' || (pref === 'auto' && autoSimple);
  const motion = !reducedMotion;
  return simple
    ? { quality: 'simple', sparks: false, flashes: false, glow: false, pulse: motion, maxDpr: 1.5 }
    : { quality: 'full', sparks: motion, flashes: motion, glow: true, pulse: motion, maxDpr: 2 };
}

export interface FrameBudgetOptions {
  /** 一格（取窗內的中位數）超過這麼多 ms 算太慢（60Hz 是 16.7） */
  budgetMs: number;
  /** 每累積這麼多 ms 的連續畫格算一次 */
  windowMs: number;
  /** 連續幾個窗都太慢才降級 */
  badWindows: number;
  /**
   * 兩格間隔到這麼久當成中斷（切到背景、系統睡眠），不算進去。
   * 停著拖進度條、點琴鍵由呼叫端 pause() 處理，這裡不用靠間隔猜。
   * 不能設太短：真的很慢的裝置（或 CPU 降速）播放時一格就要 300–500 ms，設 250 會把這些格全丟掉，最需要降級的反而降不了
   */
  maxGapMs: number;
}

export const FRAME_BUDGET_DEFAULTS: FrameBudgetOptions = { budgetMs: 20, windowMs: 1000, badWindows: 2, maxGapMs: 1000 };

/**
 * 掉格偵測：每畫一格呼叫 frame(now)，連續兩秒、每秒的畫格間隔中位數都超過 20 ms 就回 true（只回一次）。
 * 用中位數不用平均：順的裝置偶爾卡一下（換頁、GC、重排音符）不會被一格長間隔拉高；真的慢的裝置大部分格都慢，中位數就高。
 * 只降不升：降了又升會一直來回切換，看起來更糟。
 */
export class FrameBudget {
  private last = 0;
  private sum = 0;
  private readonly gaps: number[] = [];
  private strikes = 0;
  private done = false;
  private readonly o: FrameBudgetOptions;

  constructor(options: Partial<FrameBudgetOptions> = {}) {
    this.o = { ...FRAME_BUDGET_DEFAULTS, ...options };
  }

  get degraded() {
    return this.done;
  }

  /** 動畫斷了（停下來、拖進度條）：下一格不跟上一格算間隔 */
  pause() {
    this.last = 0;
  }

  /** 傳入這一格的時間（performance.now / rAF 的時基）。剛決定要降級時回 true */
  frame(now: number): boolean {
    if (this.done) return false;
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    if (gap <= 0 || gap >= this.o.maxGapMs) return false;
    this.sum += gap;
    this.gaps.push(gap);
    if (this.sum < this.o.windowMs) return false;
    this.gaps.sort((a, b) => a - b);
    const median = this.gaps[this.gaps.length >> 1];
    this.sum = 0;
    this.gaps.length = 0;
    this.strikes = median > this.o.budgetMs ? this.strikes + 1 : 0;
    if (this.strikes < this.o.badWindows) return false;
    this.done = true;
    return true;
  }
}

/** 呼吸中的光暈大小量化成幾檔，sprite 才不會每格都要重做 */
export function quantizeBlur(blur: number): number {
  return Math.max(4, Math.round(blur / 4) * 4);
}

/** 柔光 sprite 的快取 key：顏色、音符寬（量化到 1 px）、光暈大小、像素倍率（圓角由寬度決定） */
export function glowKey(rgb: string, width: number, blur: number, dpr: number): string {
  return `${rgb}|${Math.round(width)}|${blur}|${dpr}`;
}

/** 柔光 sprite 的圓角：跟音符本體一樣最多 5 px，窄的音符是寬度的一半 */
export function glowRadius(width: number): number {
  return Math.min(5, Math.round(width) / 2);
}

/** 有上限的快取：滿了整批清掉（尺寸或主題變了，舊的本來就用不到） */
export class SpriteCache<T> {
  private map = new Map<string, T>();
  constructor(private readonly limit = 128) {}

  get size() {
    return this.map.size;
  }

  get(key: string, make: () => T): T {
    let v = this.map.get(key);
    if (v === undefined) {
      if (this.map.size >= this.limit) this.map.clear();
      v = make();
      this.map.set(key, v);
    }
    return v;
  }

  clear() {
    this.map.clear();
  }
}

interface Timed {
  start: number;
  duration: number;
}

const prefixEnds = new WeakMap<readonly Timed[], Float64Array>();

/**
 * notes 依開始時間排序。回傳第一個「結束時間在 position 之後」可能出現的位置：
 * 在它之前的音全都已經結束了，不用再一個一個看。
 * 用「到這個音為止最晚的結束時間」做二分搜尋，按很久的長音也不會被漏掉。
 */
export function firstSounding(notes: readonly Timed[], position: number): number {
  let ends = prefixEnds.get(notes);
  if (!ends || ends.length !== notes.length) {
    ends = new Float64Array(notes.length);
    let max = -Infinity;
    for (let i = 0; i < notes.length; i++) {
      max = Math.max(max, notes[i].start + notes[i].duration);
      ends[i] = max;
    }
    prefixEnds.set(notes, ends);
  }
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ends[mid] <= position) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 瀑布音符上的音名只用這兩種字級（CSS px），sprite 數量固定：12 個音名 × 2 種字級 */
export const LABEL_SIZES = [10, 8] as const;
/** 音名左右至少留的空間（px，兩邊合計） */
export const LABEL_PAD = 2;
/** 音名上下至少留的空間（px，兩邊合計） */
export const LABEL_VPAD = 5;

/**
 * 音名要用第幾種字級（LABEL_SIZES 的索引）：先試大的，放不下換小的；都放不下回 -1（不標）。
 * textW[i] 是這個音名用 LABEL_SIZES[i] 畫出來的寬（px）。
 * 放得下 = 寬 ≥ 字寬 + LABEL_PAD，而且高 ≥ 字級 + LABEL_VPAD（瀑布 ×1 時 8 px 字約 0.1 秒長的音）。
 */
export function pickLabelSize(noteW: number, noteH: number, textW: readonly number[]): number {
  for (let i = 0; i < LABEL_SIZES.length; i++) {
    if (textW[i] + LABEL_PAD <= noteW && LABEL_SIZES[i] + LABEL_VPAD <= noteH) return i;
  }
  return -1;
}
