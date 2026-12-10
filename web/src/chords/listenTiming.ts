/**
 * 「聽我彈」的時間判斷（純計算，Node 測試直接用）：
 * - 校準：跟著嘀嗒刷幾下，估出這台裝置「喇叭出聲 → 你聽到刷下去 → 麥克風收到」的整段延遲；
 * - 換和弦的時候，你刷下去的時間跟拍子差多少：準、早了、晚了。
 *
 * 所有時間都是 AudioContext 的時鐘（秒）。麥克風聽到的起音減掉校準量到的延遲，才跟拍子比。
 */

// ───────────────────────── 校準 ─────────────────────────

/** 校準結果存在 localStorage 的 key（隱私權政策會列出） */
export const LATENCY_KEY = 'yt2midi.chordLatency';

export interface LatencyCalibration {
  /** 起音比嘀嗒晚多少（ms）：之後聽到的起音都減掉這段 */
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
  /** 一下嘀嗒之後多久之內的起音算是在跟這一下（秒）。比拍距短，才不會算到下一下 */
  maxLate: number;
  /** 嘀嗒之前多久的起音也算（有人會稍微搶拍） */
  maxEarly: number;
  /** 至少要幾下才算數 */
  minUsed: number;
  /** 去掉離群值之後，離散程度（MAD）超過這個（ms）就請使用者再試一次 */
  maxSpreadMs: number;
}

export const DEFAULT_LATENCY: LatencyOptions = { maxLate: 0.55, maxEarly: 0.12, minUsed: 5, maxSpreadMs: 35 };

const median = (xs: readonly number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * 從嘀嗒時間與聽到的起音估延遲：每一下嘀嗒配它之後（或稍早）最近的那個起音，
 * 取中位數，再去掉離中位數超過 3×MAD（至少 25 ms）的離群值，重算中位數。
 */
export function estimateLatency(clicks: readonly number[], onsets: readonly number[], opts: Partial<LatencyOptions> = {}): LatencyEstimate {
  const o = { ...DEFAULT_LATENCY, ...opts };
  const sorted = [...onsets].sort((a, b) => a - b);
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

const round1 = (x: number) => Math.round(x * 10) / 10;

/** 讀存下的校準；格式不對就當沒校準 */
export function parseCalibration(raw: string | null | undefined): LatencyCalibration | null {
  try {
    const v = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!v || typeof v !== 'object') return null;
    const { ms, spreadMs, used, at } = v;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < -200 || ms > 1500) return null;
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

/** 校準用的嘀嗒：先響 lead 下讓你抓到速度（不算），再響 count 下（要跟著刷） */
export interface CalibrationPlan {
  bpm: number;
  lead: number;
  count: number;
}
/** 慢一點（70 BPM，一拍 857 ms）：手機的延遲就算有三、四百毫秒，也不會被算到下一下 */
export const CALIBRATION: CalibrationPlan = { bpm: 70, lead: 3, count: 8 };

/** 從 start 開始的嘀嗒時間：前 lead 下（不算）與要算的 count 下 */
export function calibrationClicks(start: number, plan: CalibrationPlan = CALIBRATION): { lead: number[]; counted: number[] } {
  const beat = 60 / plan.bpm;
  const lead = Array.from({ length: plan.lead }, (_, i) => start + i * beat);
  const counted = Array.from({ length: plan.count }, (_, i) => start + (plan.lead + i) * beat);
  return { lead, counted };
}

// ───────────────────────── 準 / 早 / 晚 ─────────────────────────

export type ToleranceId = 'loose' | 'normal' | 'strict';
/** 寬鬆 ±120 ms、標準 ±80 ms、嚴格 ±50 ms */
export const TOLERANCE_MS: Record<ToleranceId, number> = { loose: 120, normal: 80, strict: 50 };
export const TOLERANCE_LABEL: Record<ToleranceId, string> = { loose: '寬鬆', normal: '標準', strict: '嚴格' };

export type TimingVerdict = 'onTime' | 'early' | 'late' | 'missed';
export const VERDICT_LABEL: Record<TimingVerdict, string> = { onTime: '準', early: '早了', late: '晚了', missed: '沒聽到' };

/** 差多少（ms，正的是晚）→ 準 / 早了 / 晚了 */
export function classify(deltaMs: number, toleranceMs: number): Exclude<TimingVerdict, 'missed'> {
  if (deltaMs < -toleranceMs) return 'early';
  if (deltaMs > toleranceMs) return 'late';
  return 'onTime';
}

/**
 * 在這個速度與刷法下實際用的容許範圍與配對範圍（秒）。
 * 刷法一格（例如八分音符）的一半以內才配得到這一下，不然會配到前後一下；
 * 容許範圍也不能超過配對範圍，不然「晚了」永遠判不出來。
 */
export function judgeWindow(bpm: number, perBeat: number, toleranceMs: number): { tolerance: number; window: number } {
  const step = 60 / Math.max(1, bpm) / Math.max(1, perBeat);
  const window = Math.min(0.35, Math.max(0.06, step * 0.5));
  const tolerance = Math.min(toleranceMs / 1000, window * 0.8);
  return { tolerance, window };
}

export interface ChangeResult {
  /** 第幾個和弦事件 */
  index: number;
  verdict: TimingVerdict;
  /** 聽到的刷弦比拍子晚多少（ms，負的是早）；沒聽到是 null */
  deltaMs: number | null;
  /** 這個換和弦的時間（AudioContext 秒） */
  time: number;
}

interface PendingChange {
  index: number;
  time: number;
  window: number;
  tolerance: number;
}

/**
 * 換和弦的判斷：頁面每換一個和弦就 addChange（給拍子的時間），麥克風每聽到一下就 addOnset
 * （已經減掉延遲）。配對範圍過了之後 poll 才回傳結果：範圍內離拍子最近的那一下就是你換和弦的那一下。
 */
export class ChangeJudge {
  private onsets: number[] = [];
  private pending: PendingChange[] = [];

  addOnset(time: number) {
    this.onsets.push(time);
    // 只留最近幾秒
    if (this.onsets.length > 64) this.onsets.splice(0, this.onsets.length - 64);
  }

  addChange(index: number, time: number, window: number, tolerance: number) {
    this.pending.push({ index, time, window, tolerance });
  }

  /** now 之前配對範圍已經過了的換和弦，回傳結果。margin 是等麥克風的起音送到的時間 */
  poll(now: number, margin = 0.06): ChangeResult[] {
    const out: ChangeResult[] = [];
    const keep: PendingChange[] = [];
    for (const c of this.pending) {
      if (now < c.time + c.window + margin) {
        keep.push(c);
        continue;
      }
      let best: number | null = null;
      for (const t of this.onsets) {
        const d = t - c.time;
        if (Math.abs(d) > c.window) continue;
        if (best === null || Math.abs(d) < Math.abs(best)) best = d;
      }
      if (best === null) out.push({ index: c.index, verdict: 'missed', deltaMs: null, time: c.time });
      else out.push({ index: c.index, verdict: classify(best * 1000, c.tolerance * 1000), deltaMs: Math.round(best * 1000), time: c.time });
    }
    this.pending = keep;
    const oldest = now - 3;
    this.onsets = this.onsets.filter((t) => t >= oldest);
    return out;
  }

  /** 跳拍、換速度、暫停：還沒判斷的都不算 */
  reset() {
    this.pending = [];
    this.onsets = [];
  }
}

export interface TimingTally {
  changes: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
}

export const EMPTY_TALLY: TimingTally = { changes: 0, onTime: 0, early: 0, late: 0, missed: 0 };

export function tally(t: TimingTally, v: TimingVerdict): TimingTally {
  return { ...t, [v]: t[v] + 1 } as TimingTally;
}

/** 至少聽到幾次換和弦才算一個準確率 */
export const MIN_JUDGED = 4;

/** 準確率 = 準 ÷（準 + 早 + 晚）。沒聽到的不算進去（偵測器本身會漏，不該算成你的錯） */
export function onTimePct(t: Pick<TimingTally, 'onTime' | 'early' | 'late'>): number | undefined {
  const judged = t.onTime + t.early + t.late;
  if (judged < MIN_JUDGED) return undefined;
  return Math.round((100 * t.onTime) / judged);
}
