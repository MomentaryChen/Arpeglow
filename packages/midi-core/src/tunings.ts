/**
 * 調音器：定弦資料、最近的弦、音分，以及把一幀一幀的頻率收成穩定的讀數。
 *
 * 純計算，沒有 DOM、沒有 Web Audio：網頁負責錄音，把取樣交給 analyzeTunerFrame，
 * 再把結果送進 TunerSmoother。手機 App 之後可以共用，測試也不需要麥克風。
 *
 * 要加樂器（貝斯、小提琴…）只要在 TUNINGS 加一筆。
 */
import { GUITAR, UKULELE } from './instrument';
import { UKULELE_LOW_G_OPEN, UKULELE_OPEN } from './openStrings';
import { estimatePitch } from './pitchInput';

export type TuningId = 'guitar-standard' | 'ukulele-standard' | 'ukulele-low-g' | 'chromatic';

export interface Tuning {
  id: TuningId;
  /** 介面上的名稱 */
  name: string;
  /** 補充說明，例如各弦的音 */
  detail: string;
  /**
   * 空弦 MIDI 音高，順序跟 instrument.ts 一樣：index 0 是朝向自己的那根
   * （吉他 6 弦、烏克麗麗 4 弦）。半音階模式是空陣列：任何音都算。
   */
  strings: readonly number[];
}


export const TUNINGS: readonly Tuning[] = [
  { id: 'guitar-standard', name: '吉他・標準', detail: 'E A D G B E', strings: GUITAR.open },
  { id: 'ukulele-standard', name: '烏克麗麗・標準', detail: '高音 G：G C E A', strings: UKULELE.open },
  { id: 'ukulele-low-g', name: '烏克麗麗・低音 G', detail: 'G C E A（4 弦低八度）', strings: UKULELE_LOW_G_OPEN },
  { id: 'chromatic', name: '半音階', detail: '任何音', strings: [] },
];

export const DEFAULT_TUNING_ID: TuningId = 'guitar-standard';

export function tuningById(id: string | null | undefined): Tuning | null {
  return TUNINGS.find((t) => t.id === id) ?? null;
}

/** 烏克麗麗 4 弦：高音 G（re-entrant，預設）或低音 G */
export type UkuleleStrings = 'high-g' | 'low-g';

/**
 * 調音器選的定弦 → 烏克麗麗練習用哪一種 4 弦。
 * 只有選了「烏克麗麗・低音 G」才是低音 G；其他（烏克麗麗・標準、吉他、半音階、沒選過）都是高音 G。
 */
export function ukuleleStringsOf(tuningId: string | null | undefined): UkuleleStrings {
  return tuningId === 'ukulele-low-g' ? 'low-g' : 'high-g';
}

/** 烏克麗麗這一種 4 弦的空弦音高（順序跟 instrument.ts 一樣，index 0 是 4 弦） */
export function ukuleleOpen(strings: UkuleleStrings): readonly number[] {
  return strings === 'low-g' ? UKULELE_LOW_G_OPEN : UKULELE_OPEN;
}

/** 空弦音高是哪一種烏克麗麗定弦；不是標準高音 G 或低音 G 就是 null */
export function ukuleleStringsFromOpen(open: readonly number[]): UkuleleStrings | null {
  const same = (b: readonly number[]) => open.length === b.length && open.every((x, i) => x === b[i]);
  if (same(UKULELE_OPEN)) return 'high-g';
  if (same(UKULELE_LOW_G_OPEN)) return 'low-g';
  return null;
}

/** 弦號：最細（最高音那側）的是 1 弦。index 跟 Tuning.strings 一樣 */
export function stringNumber(tuning: Tuning, index: number): number {
  return tuning.strings.length - index;
}

export function midiToHz(pitch: number, a4 = 440): number {
  return a4 * 2 ** ((pitch - 69) / 12);
}

/** hz 相對某個 MIDI 音高差幾音分，偏高為正（不取整數） */
export function centsFrom(hz: number, pitch: number, a4 = 440): number {
  return 1200 * Math.log2(hz / midiToHz(pitch, a4));
}

/** 最接近的半音與相對它的音分（半音階模式用） */
export function nearestNote(hz: number, a4 = 440): { pitch: number; cents: number } {
  const exact = 69 + 12 * Math.log2(hz / a4);
  const pitch = Math.round(exact);
  return { pitch, cents: (exact - pitch) * 100 };
}

/** 音分差最小的那根弦。沒有弦（半音階）時是 -1 */
export function nearestString(hz: number, strings: readonly number[], a4 = 440): number {
  let best = -1;
  let bestAbs = Infinity;
  strings.forEach((pitch, i) => {
    const d = Math.abs(centsFrom(hz, pitch, a4));
    if (d < bestAbs) {
      bestAbs = d;
      best = i;
    }
  });
  return best;
}

export type TuneVerdict = 'in' | 'low' | 'high';

/** 在 ±tolerance 音分內（含）算準。預設 ±5 音分 */
export const IN_TUNE_CENTS = 5;

export function tuneVerdict(cents: number, tolerance = IN_TUNE_CENTS): TuneVerdict {
  if (Math.abs(cents) <= tolerance) return 'in';
  return cents < 0 ? 'low' : 'high';
}

export interface TunerFrame {
  /** 清楚的單一音高；聽不到或太亂時是 null */
  hz: number | null;
  rms: number;
  confidence: number;
}

export interface TunerFrameOptions {
  /** 預設 55 Hz（A1），降半音、降全音的吉他低音弦也收得到 */
  minHz?: number;
  /** 預設 1400 Hz */
  maxHz?: number;
  /** 小於這個音量算太小聲。預設 0.008 */
  minRms?: number;
  /** 低於這個信心不採信。預設 0.85 */
  minConfidence?: number;
}

const FRAME_DEFAULTS = { minHz: 55, maxHz: 1400, minRms: 0.008, minConfidence: 0.85 };

/**
 * 一段錄音取樣 → 頻率。用 pitchInput 的 YIN，只是門檻換成調音器用的。
 * 建議一次給約 4096 點（48 kHz 約 85 ms），吉他 6 弦 E2 才有足夠的週期。
 */
export function analyzeTunerFrame(samples: ArrayLike<number>, sampleRate: number, options: TunerFrameOptions = {}): TunerFrame {
  const opt = { ...FRAME_DEFAULTS, ...options };
  const est = estimatePitch(samples, sampleRate, { minHz: opt.minHz, maxHz: opt.maxHz });
  const voiced = est.hz != null && est.rms >= opt.minRms && est.confidence >= opt.minConfidence;
  return { hz: voiced ? est.hz : null, rms: est.rms, confidence: est.confidence };
}

export interface TunerSmootherOptions {
  /** 取最近幾個有聲幀的中位數。預設 5 */
  window?: number;
  /** 跟目前讀數差超過這麼多音分就當作換了一根弦，重新開始。預設 60 */
  jumpCents?: number;
  /** 聲音停了以後，讀數還留多久（毫秒）。撥弦會漸弱，不要一下就消失。預設 700 */
  holdMs?: number;
}

export interface TunerReading {
  /** 平滑後的頻率；沒有聲音（超過 holdMs）時是 null */
  hz: number | null;
  /** 最近一幀的音量 */
  rms: number;
  /** 正在聽到聲音（不是保留著的舊讀數） */
  live: boolean;
}

/**
 * 把一幀一幀的頻率收成穩定的讀數：最近幾幀取中位數，偶爾跳一下的錯幀不會讓指針亂跳；
 * 換弦（連續兩幀都差超過 jumpCents）時重新開始，不必等舊的幀淡出。
 */
export class TunerSmoother {
  private readonly size: number;
  private readonly jumpCents: number;
  private readonly holdMs: number;
  private recent: number[] = [];
  /** 跳很遠的那一幀，等下一幀確認 */
  private pending: number | null = null;
  private lastVoicedMs = -Infinity;
  private value: number | null = null;
  private rms = 0;
  private live = false;

  constructor(options: TunerSmootherOptions = {}) {
    this.size = Math.max(1, options.window ?? 5);
    this.jumpCents = options.jumpCents ?? 60;
    this.holdMs = options.holdMs ?? 700;
  }

  push(frame: { hz: number | null; rms: number }, nowMs: number): TunerReading {
    this.rms = frame.rms;
    if (frame.hz != null && frame.hz > 0) {
      this.lastVoicedMs = nowMs;
      this.live = true;
      if (this.value != null && cents(frame.hz, this.value) > this.jumpCents) {
        // 跳很遠：要連續兩幀都在新的位置才算換弦，單獨一幀錯的（八度誤判、撥弦瞬間）直接丟掉
        const pending = this.pending;
        this.pending = frame.hz;
        if (pending == null || cents(frame.hz, pending) > this.jumpCents) return this.reading();
        this.recent = [pending];
      }
      this.pending = null;
      this.recent.push(frame.hz);
      if (this.recent.length > this.size) this.recent.shift();
      this.value = median(this.recent);
    } else {
      this.live = false;
      this.pending = null;
      if (nowMs - this.lastVoicedMs > this.holdMs) {
        this.value = null;
        this.recent = [];
      }
    }
    return this.reading();
  }

  reading(): TunerReading {
    return { hz: this.value, rms: this.rms, live: this.live };
  }

  reset() {
    this.recent = [];
    this.pending = null;
    this.value = null;
    this.rms = 0;
    this.live = false;
    this.lastVoicedMs = -Infinity;
  }
}

function cents(a: number, b: number): number {
  return Math.abs(1200 * Math.log2(a / b));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
