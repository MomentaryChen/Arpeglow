/**
 * 麥克風單音輸入：把一段取樣估成頻率，再收成 MIDI note on / off。
 *
 * 給人聲、口哨、直笛、長笛、單音弦樂用。一次只認一個音，不做和弦。
 * 沒有 DOM、沒有 Web Audio：瀏覽器負責錄音並把取樣交進來，這裡只做純計算，
 * 所以網頁和之後的手機 App 可以共用，測試也不需要麥克風。
 *
 * 音高要連續穩定一小段時間才送 note on。已經按住一個音時，要偏離約 70 音分
 * 才會跳到隔壁鍵，顫音不會在兩個鍵之間來回觸發（跟彈會把那種抖動算成錯音）。
 */

export interface PitchEstimate {
  /** 基頻；沒有清楚的單一音高時是 null */
  hz: number | null;
  /** 0–1，愈接近 1 愈像一個清楚的音 */
  confidence: number;
  /** 音量（RMS）。麥克風波形大約在 0–1 */
  rms: number;
}

export interface EstimateOptions {
  /** YIN 的門檻，愈小愈嚴格。預設 0.15 */
  threshold?: number;
  /** 最低基頻（Hz）。預設 50，大約涵蓋 C2 */
  minHz?: number;
  /** 最高基頻（Hz）。預設 2100，大約到 C7 */
  maxHz?: number;
}

export interface NoteEdge {
  type: 'on' | 'off';
  /** MIDI 音高 */
  pitch: number;
  /** note on 是 1–127，note off 是 0 */
  velocity: number;
}

export interface PitchFrame {
  hz: number | null;
  /** 0–1 */
  confidence: number;
  rms: number;
  nowMs: number;
}

export interface PitchReading {
  /** 最近一個有聲音的幀收成的音；安靜時是 null */
  pitch: number | null;
  /** 相對 pitch 的音分，偏高為正 */
  cents: number;
  hz: number | null;
  rms: number;
  /** 已經送出 note on、還沒放開的音 */
  held: number | null;
}

export interface PitchTrackerOptions {
  /** 同一個音連續這麼久才送 note on（毫秒） */
  stableMs?: number;
  /** 音量掉到門檻下這麼久就 note off，同一個音才能再彈一次 */
  silenceMs?: number;
  /** 音量還在、但偵測不到音高時，多留這麼久再放開（毫秒） */
  hangMs?: number;
  /** 按住一個音時，偏離這麼多音分才允許跳到隔壁鍵。最大 99 */
  exitCents?: number;
  /** 小於此音量視為安靜 */
  minRms?: number;
  /** 低於這個信心不採信 */
  minConfidence?: number;
  /** 含。預設 C2 */
  minPitch?: number;
  /** 含。預設 C7 */
  maxPitch?: number;
}

const TARGET_RATE = 16000;

/** 頻率換成最接近的 MIDI 音高，以及相對該音的音分 */
export function hzToMidi(hz: number): { pitch: number; cents: number } | null {
  if (!(hz > 0) || !Number.isFinite(hz)) return null;
  return quantizeHz(hz, null, 0);
}

/**
 * 收成 MIDI 音高。held 有值時，要偏離該音 exitCents 音分才改判隔壁鍵。
 * 音分是相對「最後採用的那個音」。
 */
export function quantizeHz(hz: number, held: number | null, exitCents: number): { pitch: number; cents: number } {
  const exact = 69 + 12 * Math.log2(hz / 440);
  if (held != null && Math.abs((exact - held) * 100) < exitCents) {
    return { pitch: held, cents: Math.round((exact - held) * 100) };
  }
  const pitch = Math.round(exact);
  return { pitch, cents: Math.round((exact - pitch) * 100) };
}

/**
 * 用 YIN 估一段單音的基頻（de Cheveigné & Kawahara）。
 * 取第一個低於門檻的週期，所以二次諧波不會把音判高八度。
 * 取樣率高於 16 kHz 時先平均降取樣，活頁每 30 ms 跑一次才不會卡住主執行緒。
 */
export function estimatePitch(samples: ArrayLike<number>, sampleRate: number, options: EstimateOptions = {}): PitchEstimate {
  const prepared = downsample(samples, sampleRate);
  return estimatePrepared(prepared.data, prepared.rate, options.threshold ?? 0.15, options.minHz ?? 50, options.maxHz ?? 2100);
}

function downsample(samples: ArrayLike<number>, sampleRate: number): { data: Float32Array; rate: number } {
  if (!(sampleRate > TARGET_RATE)) {
    return { data: samples instanceof Float32Array ? samples : Float32Array.from(samples), rate: sampleRate };
  }
  const factor = Math.max(1, Math.round(sampleRate / TARGET_RATE));
  const n = Math.floor(samples.length / factor);
  const data = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const base = i * factor;
    for (let k = 0; k < factor; k++) sum += samples[base + k];
    data[i] = sum / factor;
  }
  return { data, rate: sampleRate / factor };
}

function estimatePrepared(data: Float32Array, sampleRate: number, threshold: number, minHz: number, maxHz: number): PitchEstimate {
  const n = data.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += data[i] * data[i];
  const rms = n ? Math.sqrt(energy / n) : 0;
  if (n < 64 || !(sampleRate > 0) || !(maxHz > minHz)) return { hz: null, confidence: 0, rms };

  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauLimit = Math.min(Math.floor(n / 2), Math.floor(sampleRate / minHz));
  if (tauLimit <= minTau) return { hz: null, confidence: 0, rms };

  const sq = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sq[i + 1] = sq[i] + data[i] * data[i];

  const cmnd = new Float64Array(tauLimit + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauLimit; tau++) {
    let ac = 0;
    const limit = n - tau;
    for (let i = 0; i < limit; i++) ac += data[i] * data[i + tau];
    // d(τ) = Σ(x[j] − x[j+τ])² = Σx[j]² + Σx[j+τ]² − 2Σx[j]x[j+τ]
    const diff = sq[limit] + (sq[limit + tau] - sq[tau]) - 2 * ac;
    running += diff > 0 ? diff : 0;
    cmnd[tau] = running === 0 ? 1 : ((diff > 0 ? diff : 0) * tau) / running;
  }

  let best = minTau;
  for (let tau = minTau + 1; tau <= tauLimit; tau++) if (cmnd[tau] < cmnd[best]) best = tau;

  let tau = -1;
  for (let t = minTau; t <= tauLimit; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= tauLimit && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return { hz: null, confidence: clamp01(1 - cmnd[best]), rms };

  const x0 = cmnd[tau - 1];
  const x1 = cmnd[tau];
  const x2 = tau < tauLimit ? cmnd[tau + 1] : x1;
  const denom = 2 * x1 - x2 - x0;
  let refined = tau;
  if (denom !== 0) {
    const delta = (x2 - x0) / (2 * denom);
    if (delta > -1 && delta < 1) refined = tau + delta;
  }
  const hz = sampleRate / refined;
  const confidence = clamp01(1 - x1);
  if (!(hz >= minHz && hz <= maxHz)) return { hz: null, confidence, rms };
  return { hz, confidence, rms };
}

function clamp01(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

const DEFAULTS = {
  stableMs: 70,
  silenceMs: 70,
  hangMs: 130,
  exitCents: 70,
  minRms: 0.012,
  minConfidence: 0.8,
  minPitch: 36,
  maxPitch: 96,
};

function velocityFromRms(rms: number, minRms: number): number {
  const t = Math.min(1, Math.max(0, (rms - minRms) / 0.15));
  return Math.round(40 + t * 74);
}

/**
 * 把一幀一幀的頻率收成 note on / off。
 * 呼叫端依時間把幀送進來（測試用假的時間），這裡不碰時鐘。
 */
export class PitchTracker {
  private readonly opt: typeof DEFAULTS;
  private held: number | null = null;
  private candidate: number | null = null;
  private candidateSince = 0;
  private unvoicedSince: number | null = null;
  private lastPitch: number | null = null;
  private lastCents = 0;
  private lastHz: number | null = null;
  private lastRms = 0;

  constructor(options: PitchTrackerOptions = {}) {
    this.opt = { ...DEFAULTS, ...options, exitCents: Math.min(99, options.exitCents ?? DEFAULTS.exitCents) };
  }

  reading(): PitchReading {
    return { pitch: this.lastPitch, cents: this.lastCents, hz: this.lastHz, rms: this.lastRms, held: this.held };
  }

  /** 全部放開。關掉麥克風時呼叫 */
  reset(): NoteEdge[] {
    const edges: NoteEdge[] = [];
    if (this.held != null) edges.push({ type: 'off', pitch: this.held, velocity: 0 });
    this.held = null;
    this.candidate = null;
    this.unvoicedSince = null;
    this.lastPitch = null;
    this.lastCents = 0;
    this.lastHz = null;
    this.lastRms = 0;
    return edges;
  }

  push(frame: PitchFrame): NoteEdge[] {
    this.lastRms = frame.rms;
    const edges: NoteEdge[] = [];
    const pitch = this.pitchOf(frame);

    if (pitch == null) {
      this.unvoicedSince ??= frame.nowMs;
      const elapsed = frame.nowMs - this.unvoicedSince;
      const silent = frame.rms < this.opt.minRms;
      const limit = silent ? this.opt.silenceMs : this.opt.hangMs;
      if (this.held != null && elapsed >= limit) {
        edges.push({ type: 'off', pitch: this.held, velocity: 0 });
        this.held = null;
        this.candidate = null;
        this.clearReading();
      } else if (this.held == null) {
        // 還沒按下去的音，一個空幀就重算穩定時間，雜音不會累積成一個音
        this.candidate = null;
        this.clearReading();
      }
      return edges;
    }

    this.unvoicedSince = null;
    if (pitch !== this.candidate) {
      this.candidate = pitch;
      this.candidateSince = frame.nowMs;
    }
    if (frame.nowMs - this.candidateSince < this.opt.stableMs || this.held === pitch) return edges;

    if (this.held != null) edges.push({ type: 'off', pitch: this.held, velocity: 0 });
    const velocity = velocityFromRms(frame.rms, this.opt.minRms);
    edges.push({ type: 'on', pitch, velocity });
    this.held = pitch;
    return edges;
  }

  private pitchOf(frame: PitchFrame): number | null {
    if (!(frame.rms >= this.opt.minRms) || !(frame.confidence >= this.opt.minConfidence) || frame.hz == null || !(frame.hz > 0)) {
      return null;
    }
    const q = quantizeHz(frame.hz, this.held ?? this.candidate, this.opt.exitCents);
    if (q.pitch < this.opt.minPitch || q.pitch > this.opt.maxPitch) return null;
    this.lastPitch = q.pitch;
    this.lastCents = q.cents;
    this.lastHz = frame.hz;
    return q.pitch;
  }

  private clearReading() {
    this.lastPitch = null;
    this.lastCents = 0;
    this.lastHz = null;
  }
}
