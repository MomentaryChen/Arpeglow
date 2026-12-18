/**
 * 節奏判斷（純計算，Node 測試直接用）：彈得準、早了、晚了，以及跟著嘀嗒按鍵估出延遲。
 * 和弦的「聽我彈」（web/src/chords/listenTiming.ts）和鋼琴跟彈的「節奏」模式（RhythmPractice）共用。
 *
 * 時間的單位一律是秒；差多少用毫秒，正的是晚、負的是早。
 */
import type { Note } from './note';
import { Practice, type Hand, type PressResult, type Step } from './practice';

// ───────────────────────── 準 / 早 / 晚 ─────────────────────────

export type TimingVerdict = 'onTime' | 'early' | 'late' | 'missed';

/** 差多少（ms，正的是晚）→ 準 / 早了 / 晚了 */
export function classify(deltaMs: number, toleranceMs: number): Exclude<TimingVerdict, 'missed'> {
  if (deltaMs < -toleranceMs) return 'early';
  if (deltaMs > toleranceMs) return 'late';
  return 'onTime';
}

// ───────────────────────── 延遲校準 ─────────────────────────

export interface LatencyCalibration {
  /** 按鍵（或起音）比嘀嗒晚多少（ms）：之後的時間都減掉這段 */
  ms: number;
  /** 各下之間的離散程度（MAD，ms） */
  spreadMs: number;
  /** 用了幾下 */
  used: number;
  /** 什麼時候校準的（epoch ms） */
  at: number;
}

export type LatencyEstimate =
  | ({ ok: true } & Omit<LatencyCalibration, 'at'>)
  | { ok: false; reason: 'tooFew' | 'unsteady'; used: number; spreadMs?: number };

export interface LatencyOptions {
  /** 一下嘀嗒之後多久之內的按鍵算是在跟這一下（秒）。比拍距短，才不會算到下一下 */
  maxLate: number;
  /** 嘀嗒之前多久的按鍵也算（有人會稍微搶拍） */
  maxEarly: number;
  /** 至少要幾下才算數 */
  minUsed: number;
  /** 去掉離群值之後，離散程度（MAD）超過這個（ms）就請使用者再試一次 */
  maxSpreadMs: number;
}

export const median = (xs: readonly number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const round1 = (x: number) => Math.round(x * 10) / 10;

/**
 * 從嘀嗒時間與使用者的按鍵（或聽到的起音）估延遲：每一下嘀嗒配它之後（或稍早）最近的那一下，
 * 取中位數，再去掉離中位數超過 3×MAD（至少 25 ms）的離群值，重算中位數。
 */
export function estimateLatency(clicks: readonly number[], taps: readonly number[], o: LatencyOptions): LatencyEstimate {
  const sorted = [...taps].sort((a, b) => a - b);
  const used = new Set<number>();
  const offsets: number[] = [];
  for (const c of clicks) {
    let best = -1;
    for (let i = 0; i < sorted.length; i++) {
      if (used.has(i)) continue;
      const d = sorted[i] - c;
      if (d < -o.maxEarly) continue;
      if (d > o.maxLate) break;
      best = i;
      break;
    }
    if (best >= 0) {
      used.add(best);
      offsets.push((sorted[best] - c) * 1000);
    }
  }
  if (offsets.length < o.minUsed) return { ok: false, reason: 'tooFew', used: offsets.length };
  const m0 = median(offsets);
  const mad0 = median(offsets.map((x) => Math.abs(x - m0)));
  const limit = Math.max(25, 3 * mad0);
  const kept = offsets.filter((x) => Math.abs(x - m0) <= limit);
  if (kept.length < o.minUsed) return { ok: false, reason: 'tooFew', used: kept.length };
  const ms = median(kept);
  const spreadMs = median(kept.map((x) => Math.abs(x - ms)));
  if (spreadMs > o.maxSpreadMs) return { ok: false, reason: 'unsteady', used: kept.length, spreadMs: round1(spreadMs) };
  return { ok: true, ms: round1(ms), spreadMs: round1(spreadMs), used: kept.length };
}

/** 讀存下的校準；格式不對或超出 [min, max] ms 就當沒校準 */
export function parseCalibration(raw: string | null | undefined, range: { min: number; max: number } = { min: -200, max: 1500 }): LatencyCalibration | null {
  try {
    const v = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!v || typeof v !== 'object') return null;
    const { ms, spreadMs, used, at } = v;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < range.min || ms > range.max) return null;
    return {
      ms,
      spreadMs: typeof spreadMs === 'number' && Number.isFinite(spreadMs) ? spreadMs : 0,
      used: typeof used === 'number' && Number.isFinite(used) ? used : 0,
      at: typeof at === 'number' && Number.isFinite(at) ? at : 0,
    };
  } catch {
    return null;
  }
}

/** 校準用的嘀嗒：先響 lead 下讓你抓到速度（不算），再響 count 下（要跟著彈） */
export interface CalibrationPlan {
  bpm: number;
  lead: number;
  count: number;
}

/** 從 start 開始的嘀嗒時間：前 lead 下（不算）與要算的 count 下 */
export function calibrationClicks(start: number, plan: CalibrationPlan): { lead: number[]; counted: number[] } {
  const beat = 60 / plan.bpm;
  const lead = Array.from({ length: plan.lead }, (_, i) => start + i * beat);
  const counted = Array.from({ length: plan.count }, (_, i) => start + (plan.lead + i) * beat);
  return { lead, counted };
}

// ───────────────────────── 鋼琴：校準 ─────────────────────────

/** 鋼琴跟彈的延遲校準存在 localStorage 的 key（跟和弦的 yt2midi.chordLatency 分開；隱私權政策會列出） */
export const PIANO_LATENCY_KEY = 'yt2midi.pianoLatency';
/**
 * 鋼琴的校準：跟著嘀嗒在琴上（或螢幕鍵、電腦鍵）按任一個鍵。
 * 90 BPM（一拍 667 ms）。按鍵的延遲只有輸出（喇叭 / 藍牙耳機）加上手，比麥克風那條路短，配對範圍也收窄一點；
 * 但按鍵常常搶拍，往前多給一點。
 */
export const PIANO_CALIBRATION: CalibrationPlan = { bpm: 90, lead: 4, count: 8 };
export const PIANO_LATENCY_OPTIONS: LatencyOptions = { maxLate: 0.4, maxEarly: 0.2, minUsed: 5, maxSpreadMs: 40 };
/** 存下的鋼琴校準超出這個範圍（ms）就當沒校準 */
export const PIANO_LATENCY_RANGE = { min: -200, max: 800 };

// ───────────────────────── 鋼琴：節奏模式 ─────────────────────────

/**
 * 判定窗口。全部以「真實時間」（你手上的毫秒）定義，不是歌曲時間：
 * - 容許範圍 toleranceMs（預設 ±80 ms）：差在這以內算「準」。放慢到 ×0.5 時仍是你手上的 ±80 ms（等於歌曲時間的 ±40 ms）。
 * - 配對範圍：一個按鍵要離某一組多近才算在彈那一組。取「跟前後一組的距離（真實時間）」較短那段的一半，
 *   夾在 [minWindowMs, maxWindowMs]。歌曲時間的距離除以速度 rate 就是真實時間，所以放慢時組與組拉開、配對範圍跟著變寬（到上限為止）。
 * - 容許範圍不超過配對範圍的 0.8 倍，不然「早了 / 晚了」永遠判不出來（很密的段落會自動變嚴）。
 */
export interface RhythmOptions {
  toleranceMs: number;
  minWindowMs: number;
  maxWindowMs: number;
}
export const DEFAULT_RHYTHM: RhythmOptions = { toleranceMs: 80, minWindowMs: 60, maxWindowMs: 350 };

/** 判定的寬嚴：寬鬆／標準（預設，跟以前一樣）／嚴格 */
export type RhythmLevel = 'loose' | 'standard' | 'strict';
export const RHYTHM_LEVEL_IDS: readonly RhythmLevel[] = ['loose', 'standard', 'strict'];
/** 存在 localStorage 的 key（隱私權政策會列出） */
export const PIANO_RHYTHM_LEVEL_KEY = 'yt2midi.pianoRhythmLevel';

/**
 * 各等級的判定窗口（真實時間 ms）。
 * - 「準」：寬鬆 ±120、標準 ±80、嚴格 ±50。
 * - 配對範圍的下限：容許範圍最多是配對範圍的 0.8 倍，很密的段落（兩組相距不到兩倍下限）會被這條壓住。
 *   標準、嚴格維持 60（48 ms 的上限，嚴格的 50 本來就差不多）；寬鬆拉到 80，密的段落還有 ±64 ms，
 *   不會跟標準一樣緊。80 比兩組相距 100 ms 時的一半（50）大，配對範圍會跟鄰組重疊一點，
 *   play() 挑最近的那一組，所以不會配錯組。
 * - 配對範圍的上限：寬鬆 400（晚到 0.4 秒還算「晚了」，不變成錯音＋漏彈）、標準 350、
 *   嚴格 300（差太遠就當彈錯）。上限也決定漏彈多久才判出來，嚴格的回饋快一點。
 *   三個上限都遠大於各自的「準」，稀疏的段落早／晚永遠判得出來。
 */
export const RHYTHM_LEVELS: Record<RhythmLevel, RhythmOptions> = {
  loose: { toleranceMs: 120, minWindowMs: 80, maxWindowMs: 400 },
  standard: DEFAULT_RHYTHM,
  strict: { toleranceMs: 50, minWindowMs: 60, maxWindowMs: 300 },
};

/** 讀存下的等級；沒存過或看不懂就是標準 */
export function parseRhythmLevel(raw: string | null | undefined): RhythmLevel {
  return raw === 'loose' || raw === 'strict' ? raw : 'standard';
}

/** 某一組在速度 rate 下的配對範圍與容許範圍（都是真實時間，毫秒） */
export function rhythmWindow(steps: readonly Step[], i: number, rate: number, o: RhythmOptions = DEFAULT_RHYTHM): { windowMs: number; toleranceMs: number } {
  const r = rate > 0 ? rate : 1;
  const t = steps[i].time;
  const prev = i > 0 ? ((t - steps[i - 1].time) / r) * 1000 : Infinity;
  const next = i + 1 < steps.length ? ((steps[i + 1].time - t) / r) * 1000 : Infinity;
  const windowMs = Math.min(o.maxWindowMs, Math.max(o.minWindowMs, Math.min(prev, next) / 2));
  return { windowMs, toleranceMs: Math.min(o.toleranceMs, windowMs * 0.8) };
}

// ───────────────────────── 吉他、烏克麗麗：節奏模式（麥克風） ─────────────────────────

/** 兩個音以上的一組（和弦）：麥克風只判起音的時間 */
export const isChordStep = (s: Step) => s.pitches.length > 1;

/** 吉他、烏克麗麗節奏模式的判定寬嚴存在 localStorage 的 key（跟鋼琴的分開；隱私權政策會列出） */
export const STRING_RHYTHM_LEVEL_KEY = 'yt2midi.stringRhythmLevel';

/**
 * 吉他、烏克麗麗（麥克風）的判定窗口，比鋼琴寬。原因：
 * - 時間來自麥克風的起音偵測（web/src/chords/listenOnset.ts），本身就有一格 hop（約 5 ms）加上峰值確認的抖動；
 *   鋼琴的 MIDI 事件帶著準確的 timeStamp，沒有這段。
 * - 一下刷弦的六根弦是 10–40 ms 內陸續響起，偵測到的是第一個夠明顯的起音，刷得快慢不同就差一點。
 * - 麥克風這條路（喇叭 → 耳朵 → 手 → 麥克風）的校準本身比較散（chordLatency 容許 MAD 到 35 ms）。
 * 所以「準」各放寬約 25–30 ms：寬鬆 ±150、標準 ±110、嚴格 ±75。
 * 配對範圍的下限也拉高（音高偵測要穩定一小段才確定，單音要留得住），上限多 50 ms，晚一點才判漏彈。
 */
export const STRING_RHYTHM_LEVELS: Record<RhythmLevel, RhythmOptions> = {
  loose: { toleranceMs: 150, minWindowMs: 100, maxWindowMs: 450 },
  standard: { toleranceMs: 110, minWindowMs: 90, maxWindowMs: 400 },
  strict: { toleranceMs: 75, minWindowMs: 80, maxWindowMs: 350 },
};

/**
 * 麥克風的音高偵測（pitchInput 的 PitchTracker）要音高穩定約 70 ms 才送 note on，再加上分析窗（2048 點約 43 ms）
 * 與每 32 ms 一次的分析，note on 大約比實際撥弦晚 100–200 ms，而且不固定。所以單音的時間不用 note on，
 * 而是用 note on 之前 MIC_ONSET_LOOKBACK_SEC 內最後一個起音；找不到起音才用 note on 減掉 MIC_PITCH_LAG_SEC。
 */
export const MIC_PITCH_LAG_SEC = 0.12;
export const MIC_ONSET_LOOKBACK_SEC = 0.35;
/** 起音偵測要等下一幀確認、從 worklet 送回來，可能比 note on 晚一點點到：note on 之後這麼久內的起音也算 */
export const MIC_ONSET_LOOKAHEAD_SEC = 0.03;
/**
 * 麥克風判漏彈前多等這麼久（秒，再加上延遲）：note on 比起音晚 100–200 ms 才送到（見上），
 * 太早判漏彈的話，晚到的音就配不到了。鋼琴是 30 ms
 */
export const MIC_POLL_MARGIN_SEC = 0.25;
/** 麥克風還沒校準時，在裝置回報的輸出延遲之外再多扣這麼多（ms）：麥克風輸入與起音偵測的延遲 */
export const MIC_UNCALIBRATED_EXTRA_MS = 40;

export interface OnsetMatch {
  lookbackSec: number;
  lookaheadSec: number;
  lagSec: number;
}
export const MIC_ONSET_MATCH: OnsetMatch = { lookbackSec: MIC_ONSET_LOOKBACK_SEC, lookaheadSec: MIC_ONSET_LOOKAHEAD_SEC, lagSec: MIC_PITCH_LAG_SEC };

/**
 * 麥克風的一個 note on（noteOnSec）是哪一下起音彈出來的：noteOnSec 之前 lookback 秒內（含之後 lookahead 秒）最後一個起音的時間；
 * 沒有是 null。onsets 跟 noteOnSec 是同一個時鐘（秒），不用排序。
 */
export function findOnset(noteOnSec: number, onsets: readonly number[], o: OnsetMatch = MIC_ONSET_MATCH): number | null {
  let best: number | null = null;
  for (const t of onsets) {
    if (t < noteOnSec - o.lookbackSec || t > noteOnSec + o.lookaheadSec) continue;
    if (best === null || t > best) best = t;
  }
  return best;
}

/** note on 的起音時間：找得到起音就用它（findOnset），沒有就是 noteOnSec − lagSec */
export function attributeOnset(noteOnSec: number, onsets: readonly number[], o: OnsetMatch = MIC_ONSET_MATCH): number {
  return findOnset(noteOnSec, onsets, o) ?? noteOnSec - o.lagSec;
}

export interface RhythmStepResult {
  /** 第幾組（steps 的索引） */
  index: number;
  /** 那一組的歌曲時間（秒） */
  time: number;
  verdict: TimingVerdict;
  /** 彈到的音平均比拍子晚多少（真實時間 ms，負的是早）；漏彈是 null */
  deltaMs: number | null;
  /** 這一組彈到幾個音、漏了幾個音 */
  played: number;
  missing: number;
}

export interface RhythmStats {
  startStep: number;
  totalSteps: number;
  /** 判完的組數（含漏彈） */
  judged: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  /** 有彈但和弦沒彈齊的組數 */
  partial: number;
  /** 錯音（不在附近任何一組裡的音） */
  wrong: number;
  /** 準時率 = 準 ÷ 判完的組數（漏彈也算分母）；還沒判任何一組是 null */
  onTimeRate: number | null;
  /** 有彈的組，平均差多少（ms，正的是偏晚）；沒有是 null */
  meanOffsetMs: number | null;
  /** 有彈的組，平均差多少的絕對值（ms） */
  meanAbsOffsetMs: number | null;
}

export type RhythmPressKind = 'hit' | 'step' | 'wrong' | 'ignored';
export interface RhythmPress {
  kind: RhythmPressKind;
  /** step：剛彈齊的這一組的結果 */
  result?: RhythmStepResult;
}

/**
 * 節奏模式：播放不停，照速度往下走；每一組判早、準、晚、漏彈，按到附近沒有的音算錯音。
 * 繼承 Practice，所以瀑布、五線譜、鍵盤照樣讀 idx / current / hit / wrong / plays()（左右手的分法也一樣）。
 *
 * 時間：
 * - 呼叫端給的按鍵時間是「歌曲時間」，而且已經減掉延遲校準（見 web 的 PracticePanel：MIDI 事件的 timeStamp 換成 AudioContext 時鐘，
 *   減掉延遲，再用播放的對照換成歌曲時間）。
 * - 差多少一律換成真實時間：(按鍵的歌曲時間 − 這一組的時間) ÷ rate。目標是這一組第一個音的開始時間（step.time）。
 *
 * 一組的結果：
 * - 這一組的音都彈到了：馬上判（平均差多少 → 準 / 早了 / 晚了）。
 * - 配對範圍過了還沒彈齊：poll 時判。一個都沒彈到是「漏彈」；有彈到的照平均差多少判，另外記沒彈齊（partial）。
 *
 * idx 是第一個還沒判完的組（等你彈的下一組），hit 是那一組已經彈到的音。
 */
/** 節奏模式的一個錯音：音高和按下時的歌曲時間（秒，已減掉延遲） */
export interface WrongPress {
  pitch: number;
  sec: number;
}
const WRONG_LOG = 16;

export class RhythmPractice extends Practice {
  private rate = 1;
  private readonly opts: RhythmOptions;
  private windows: { windowMs: number; toleranceMs: number }[] = [];
  /** 每一組：已經彈到的音 → 差多少（ms） */
  private played = new Map<number, Map<number, number>>();
  private resultList: (RhythmStepResult | undefined)[] = [];
  private judgedOrder: RhythmStepResult[] = [];
  private firstStep = 0;
  private wrongPresses = 0;
  private spots: { pitch: number; at: number }[] = [];
  private wrongPitches: number[] = [];
  /** 最近的錯音和按下的歌曲時間（五線譜在按下的位置畫幽靈符頭），只留最後 WRONG_LOG 個 */
  private wrongLog: WrongPress[] = [];
  /** 最近一次 idx 前進是不是因為漏彈（瀑布、五線譜看這個決定要不要放「彈對了」的火花） */
  private lastAdvanceMissed = false;
  /** 用的等級（只給呼叫端記成績；判定看 opts） */
  readonly level: RhythmLevel;

  /**
   * opts 給等級就用那一級的窗口；給物件就在標準之上改。
   * levels：等級對到的窗口表，預設是鋼琴的 RHYTHM_LEVELS；吉他、烏克麗麗用 STRING_RHYTHM_LEVELS（level 照樣記等級）
   */
  constructor(
    steps: Step[],
    hand: Hand,
    notes?: Note[],
    opts: Partial<RhythmOptions> | RhythmLevel = {},
    rate = 1,
    levels: Record<RhythmLevel, RhythmOptions> = RHYTHM_LEVELS,
  ) {
    super(steps, hand, notes);
    this.level = typeof opts === 'string' ? opts : 'standard';
    this.opts = typeof opts === 'string' ? levels[opts] : { ...DEFAULT_RHYTHM, ...opts };
    this.setRate(rate);
  }

  override playedIn(i: number): readonly number[] {
    return [...(this.played.get(i)?.keys() ?? [])];
  }

  /** 速度改了：配對範圍與容許範圍跟著重算（已經判完的不動） */
  setRate(rate: number) {
    this.rate = rate > 0 ? rate : 1;
    this.windows = this.steps.map((_, i) => rhythmWindow(this.steps, i, this.rate, this.opts));
  }

  get playbackRate() {
    return this.rate;
  }

  window(i: number) {
    return this.windows[i];
  }

  override get advancedByPlaying(): boolean {
    return !this.lastAdvanceMissed;
  }

  override get finished(): boolean {
    return this.idx >= this.steps.length;
  }

  /** 從 sec 秒開始練：統計歸零。第一組是 time ≥ sec 的那一組 */
  override seek(sec: number) {
    super.seek(sec);
    this.idx = this.steps.findIndex((s) => s.time >= sec - 1e-6);
    if (this.idx < 0) this.idx = this.steps.length;
    this.firstStep = this.idx;
    this.played.clear();
    this.resultList = [];
    this.judgedOrder = [];
    this.wrongPresses = 0;
    this.spots = [];
    this.wrongPitches = [];
    this.wrongLog = [];
    this.lastAdvanceMissed = false;
  }

  /** 差多少（真實時間 ms）：歌曲時間差 ÷ rate */
  private deltaMs(songSec: number, i: number) {
    return ((songSec - this.steps[i].time) / this.rate) * 1000;
  }

  /** 為了相容 Practice：time 解讀成歌曲時間（已減掉延遲）。回傳值見 play */
  override press(pitch: number, songSec: number): PressResult {
    return this.play(pitch, songSec).kind;
  }

  /**
   * 使用者按下一個鍵。songSec：按鍵的歌曲時間（已減掉延遲）。
   * 在配對範圍內、這個音還沒彈到的組裡，挑離得最近的那一組；都沒有就是錯音（只屬於另一隻手的音不算）。
   * countWrong = false：配不到就當沒按（循環回到 A 時，把剛好在回去前按的鍵帶進新的一輪用）
   */
  play(pitch: number, songSec: number, countWrong = true): RhythmPress {
    if (this.finished || this.foreign(pitch)) return { kind: 'ignored' };
    let best = -1;
    let bestD = Infinity;
    let nearest = -1;
    let nearestD = Infinity;
    let repeat = false;
    const maxSong = (this.opts.maxWindowMs / 1000) * this.rate;
    for (let i = this.idx; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (s.time > songSec + maxSong) break;
      if (this.resultList[i]) continue;
      const d = this.deltaMs(songSec, i);
      if (Math.abs(d) < nearestD) {
        nearestD = Math.abs(d);
        nearest = i;
      }
      if (Math.abs(d) > this.windows[i].windowMs || !s.pitches.includes(pitch)) continue;
      if (this.played.get(i)?.has(pitch)) {
        repeat = true;
        continue;
      }
      if (Math.abs(d) < bestD) {
        bestD = Math.abs(d);
        best = i;
      }
    }
    if (best < 0) {
      if (repeat || !countWrong) return { kind: 'ignored' };
      const at = nearest >= 0 ? this.steps[nearest].waitAt : this.steps[Math.min(this.idx, this.steps.length - 1)].waitAt;
      this.wrong.add(pitch);
      this.wrongPresses++;
      this.wrongPitches.push(pitch);
      this.spots.push({ pitch, at });
      this.wrongLog.push({ pitch, sec: songSec });
      if (this.wrongLog.length > WRONG_LOG) this.wrongLog.shift();
      return { kind: 'wrong' };
    }
    let got = this.played.get(best);
    if (!got) this.played.set(best, (got = new Map()));
    got.set(pitch, this.deltaMs(songSec, best));
    this.down.add(pitch);
    let result: RhythmStepResult | undefined;
    if (got.size >= this.steps[best].pitches.length) result = this.judge(best);
    this.syncHit();
    return result ? { kind: 'step', result } : { kind: 'hit' };
  }

  /**
   * songSec 附近（在各組自己的配對範圍內）離得最近、還沒判完的組；沒有是 -1。
   * judged = true 時已經判完的組也算（看麥克風的音是不是屬於剛判完的那一組）
   */
  private nearestInWindow(songSec: number, judged = false): number {
    let best = -1;
    let bestD = Infinity;
    const maxSong = (this.opts.maxWindowMs / 1000) * this.rate;
    for (let i = judged ? 0 : this.idx; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (s.time > songSec + maxSong) break;
      if (s.time < songSec - maxSong) continue;
      if (!judged && this.resultList[i]) continue;
      const d = Math.abs(this.deltaMs(songSec, i));
      if (d > this.windows[i].windowMs) continue;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** 只看起音判這一組：整組當成在 songSec 彈到（麥克風聽不出每一根弦，不判少彈、不判錯音） */
  private judgeOnset(i: number, songSec: number): RhythmPress {
    const d = this.deltaMs(songSec, i);
    let got = this.played.get(i);
    if (!got) this.played.set(i, (got = new Map()));
    got.clear();
    for (const p of this.steps[i].pitches) got.set(p, d);
    const result = this.judge(i);
    this.syncHit();
    return { kind: 'step', result };
  }

  /**
   * 吉他、烏克麗麗用麥克風：聽到一下起音（刷弦或撥弦）。songSec 是起音的歌曲時間（已減掉延遲）。
   * - 離得最近、還沒判完的那一組是和弦（兩個音以上）：只看起音的時間判，整組算彈到。
   *   麥克風分不出六根弦各自有沒有響，所以和弦不判「少彈」，也不判錯音。
   * - 是單音：heldPitch（麥克風現在聽到、還按著的音）剛好是這一組的音才算（同一個音連彈時音高偵測不會再送一次 note on）；
   *   不然交給之後的 micPlay（音高確定了才判）。
   * 起音不會算成錯音。
   */
  strum(songSec: number, heldPitch: number | null = null): RhythmPress {
    if (this.finished) return { kind: 'ignored' };
    const i = this.nearestInWindow(songSec);
    if (i < 0) return { kind: 'ignored' };
    const s = this.steps[i];
    if (!isChordStep(s) && !(heldPitch !== null && s.pitches.includes(heldPitch))) return { kind: 'ignored' };
    return this.judgeOnset(i, songSec);
  }

  /** 時間上離 songSec 最近的那一組（不管配對範圍、判完沒）；沒有組是 -1 */
  private nearestAny(songSec: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.steps.length; i++) {
      const d = Math.abs(this.steps[i].time - songSec);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * 吉他、烏克麗麗用麥克風：音高偵測確定了一個音。songSec 是這個音起音的歌曲時間（見 attributeOnset，已減掉延遲）。
   * ownOnset：這個音前面有聽到自己的起音（不是用固定延遲推回去的時間）。
   * - 附近最近的一組是和弦：還沒判就當成起音判（起音偵測漏掉時的備援），判過了就不算。和弦裡聽到哪個音都不算錯。
   * - 附近已經判完、有彈到的單音剛好是這個音（起音已經判過了）：不重複算。
   * - 其他照 play()：單音要音高對、時間準。配不到時，只有「有自己的起音、而且時間上最近的一組是單音」才算錯音；
   *   和弦還在響時音高偵測換來換去、兩個和弦之間多刷的幾下，都不算錯音（麥克風分不出是不是彈錯）。
   */
  micPlay(pitch: number, songSec: number, ownOnset = true): RhythmPress {
    if (this.finished || this.foreign(pitch)) return { kind: 'ignored' };
    const near = this.nearestInWindow(songSec, true);
    if (near >= 0) {
      const s = this.steps[near];
      const r = this.resultList[near];
      if (isChordStep(s)) return r ? { kind: 'ignored' } : this.judgeOnset(near, songSec);
      if (r && r.played > 0 && s.pitches.includes(pitch)) return { kind: 'ignored' };
    }
    const closest = this.nearestAny(songSec);
    const countWrong = ownOnset && closest >= 0 && !isChordStep(this.steps[closest]);
    return this.play(pitch, songSec, countWrong);
  }

  /** 這一組的結果定下來 */
  private judge(i: number): RhythmStepResult {
    const step = this.steps[i];
    const got = this.played.get(i);
    const deltas = got ? [...got.values()] : [];
    let r: RhythmStepResult;
    if (!deltas.length) {
      r = { index: i, time: step.time, verdict: 'missed', deltaMs: null, played: 0, missing: step.pitches.length };
    } else {
      const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      r = {
        index: i,
        time: step.time,
        verdict: classify(mean, this.windows[i].toleranceMs),
        deltaMs: Math.round(mean),
        played: deltas.length,
        missing: step.pitches.length - deltas.length,
      };
    }
    this.resultList[i] = r;
    this.judgedOrder.push(r);
    // idx 移到第一個還沒判完的組
    const before = this.idx;
    while (this.idx < this.steps.length && this.resultList[this.idx]) this.idx++;
    if (this.idx !== before) this.lastAdvanceMissed = this.resultList[this.idx - 1]?.verdict === 'missed';
    return r;
  }

  /** hit 跟著 idx：等你彈的那一組已經彈到的音 */
  private syncHit() {
    this.hit.clear();
    const got = this.played.get(this.idx);
    if (got) for (const p of got.keys()) this.hit.add(p);
  }

  /**
   * 播放走到 songSec：配對範圍已經過了的組定下結果（沒彈齊 / 漏彈）。
   * 呼叫端要留一點餘裕（例如延遲 + 30 ms），晚一點送到的按鍵才不會被當成漏彈。
   */
  poll(songSec: number): RhythmStepResult[] {
    const out: RhythmStepResult[] = [];
    for (let i = this.idx; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (s.time > songSec) break;
      if (this.resultList[i]) continue;
      if (this.deltaMs(songSec, i) <= this.windows[i].windowMs) continue;
      out.push(this.judge(i));
    }
    if (out.length) this.syncHit();
    return out;
  }

  /** 曲子播完：剩下的全部定下來 */
  finish(): RhythmStepResult[] {
    const out: RhythmStepResult[] = [];
    for (let i = this.idx; i < this.steps.length; i++) if (!this.resultList[i]) out.push(this.judge(i));
    this.syncHit();
    return out;
  }

  /** 最近的錯音（按下的先後），每個都有按下時的歌曲時間（已減掉延遲）。放開了也留著，最多 WRONG_LOG 個 */
  recentWrong(): readonly WrongPress[] {
    return this.wrongLog;
  }

  /** 第 i 組的結果；還沒判是 undefined */
  result(i: number): RhythmStepResult | undefined {
    return this.resultList[i];
  }

  /** 依判定的先後，最近 n 組的結果 */
  recent(n: number): RhythmStepResult[] {
    return this.judgedOrder.slice(-n);
  }

  rhythmStats(): RhythmStats {
    const c = { onTime: 0, early: 0, late: 0, missed: 0, partial: 0 };
    let sum = 0;
    let abs = 0;
    let n = 0;
    for (const r of this.judgedOrder) {
      c[r.verdict]++;
      if (r.deltaMs !== null) {
        sum += r.deltaMs;
        abs += Math.abs(r.deltaMs);
        n++;
        if (r.missing > 0) c.partial++;
      }
    }
    const judged = this.judgedOrder.length;
    return {
      startStep: this.firstStep,
      totalSteps: this.steps.length,
      judged,
      ...c,
      wrong: this.wrongPresses,
      onTimeRate: judged ? c.onTime / judged : null,
      meanOffsetMs: n ? Math.round(sum / n) : null,
      meanAbsOffsetMs: n ? Math.round(abs / n) : null,
    };
  }

  override missSpots() {
    return this.spots.slice(0, 400);
  }

  /** 節奏模式的成績不跟等待模式的正確率混在一起：這裡的 accuracy 永遠是 null，也不會存到伺服器 */
  override stats(nowMs: number) {
    const base = super.stats(nowMs);
    const s = this.rhythmStats();
    return {
      ...base,
      startStep: this.firstStep,
      steps: s.judged,
      correct: s.onTime + s.early + s.late,
      wrong: this.wrongPresses,
      accuracy: null,
      misses: this.wrongPitches.slice(0, 400),
    };
  }
}
