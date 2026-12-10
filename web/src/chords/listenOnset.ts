/**
 * 刷弦起音偵測（純計算，沒有 DOM、沒有 Web Audio；Node 測試直接用）。
 *
 * 方法照 docs/research/chord-listening 的結論：對數頻譜通量（log spectral flux，SuperFlux 式的
 * 鄰格最大值比較），門檻 = delta + lambda × 最近幾幀通量的中位數，往後看一幀確認峰值，
 * 130 ms 內只算一次（一下刷弦的六根弦算一下）。跟研究版不同的三點：
 *
 * 1. 只看 60–1600 Hz：吉他、烏克麗麗的基音與低泛音都在這裡。「聽我彈」時節拍器改用 3 / 3.6 kHz、
 *    起音平滑的嘀嗒（listenClick.ts），落在這一段外面。喇叭放出來的嘀嗒被麥克風收回去時，延遲剛好
 *    就是校準量到的那段時間，看起來會像「準時刷弦」，所以一定要聽不到它（單元測試有驗）。
 *    平常的嘀嗒（880 Hz 方波、瞬間起音）頻譜會散到低頻，聽得到，所以聽的時候不能用它。
 * 2. 研究報告指出固定的 delta 跟輸入音量有關。這裡先把頻譜除以「安靜時的底噪」（往下立刻跟、
 *    往上慢慢爬）再取對數，門檻就是相對於底噪，不是絕對值；完全無聲時有下限，不會把數位雜訊放大。
 * 3. 跟往前兩幀比（不是一幀）：一下刷弦的弦是 10–40 ms 內陸續響起，差兩幀才夠明顯。
 *
 * 成本：48 kHz 時每 256 個取樣做一次 1024 點 FFT（每秒約 188 次），桌機一個核心約 1%。
 */

export class FFT {
  readonly n: number;
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  readonly window: Float64Array;
  private re: Float64Array;
  private im: Float64Array;

  constructor(n: number) {
    if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two: ${n}`);
    this.n = n;
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    this.window = new Float64Array(n);
    for (let i = 0; i < n; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  /** 環形緩衝 ring 從 start 開始的 n 個取樣，加 Hann 窗後的振幅頻譜（只算到 bins 格） */
  magnitude(ring: Float32Array, start: number, out: Float64Array, bins: number) {
    const { n, re, im, rev, window } = this;
    const len = ring.length;
    for (let i = 0; i < n; i++) {
      re[rev[i]] = ring[(start + i) % len] * window[i];
      im[rev[i]] = 0;
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step];
          const wi = this.sin[k * step];
          const a = s + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    for (let k = 0; k < bins; k++) out[k] = Math.hypot(re[k], im[k]);
  }
}

export interface OnsetOptions {
  /** 只看這段頻率（Hz） */
  lowHz: number;
  highHz: number;
  /** 同一下刷弦的弦不重複算（ms） */
  refractoryMs: number;
  /** 門檻 = delta + lambda × 最近 medianFrames 幀通量的中位數 */
  delta: number;
  lambda: number;
  medianFrames: number;
  /** 對數壓縮前，頻譜相對底噪的放大倍數 */
  gamma: number;
  /** 底噪往上爬的速度（每秒幾倍）：持續的聲音慢慢變成新的底噪 */
  floorRisePerSec: number;
  /** 底噪的下限（正規化成正弦波振幅的單位，3e-4 約 −70 dBFS）：數位無聲時不要把極小的數值放大成雜訊 */
  minFloor: number;
  /** 跟往前第幾幀比（一下刷弦的弦是 10–40 ms 內陸續響起，跟隔一兩幀前比，差異才夠大） */
  lag: number;
}

export const DEFAULT_ONSET: OnsetOptions = {
  lowHz: 60,
  highHz: 1600,
  refractoryMs: 130,
  delta: 6,
  lambda: 1.6,
  medianFrames: 24,
  gamma: 2,
  floorRisePerSec: 1.5,
  minFloor: 3e-4,
  lag: 2,
};

export interface Onset {
  /** 起音的位置（取樣，跟餵進來的 startFrame 同一條時間軸；是峰值那一幀的中心） */
  frame: number;
  /** 起音的時間（秒）= frame / sampleRate */
  time: number;
  /** 通量比門檻高多少倍 */
  strength: number;
}

/** 取樣率 32 kHz 以上用 1024 點（約 21 ms），以下用 512 點 */
export function onsetFftSize(sampleRate: number): number {
  return sampleRate >= 32000 ? 1024 : 512;
}

/**
 * 串流版的偵測器：一段一段把麥克風取樣餵進來（任意長度），回傳這段裡確認的起音。
 * 起音要等下一幀進來才確認，所以回報會比實際晚約 hop + fftSize/2（48 kHz 約 16 ms）。
 */
export class OnsetDetector {
  readonly sampleRate: number;
  readonly fftSize: number;
  readonly hop: number;
  private readonly o: OnsetOptions;
  private readonly fft: FFT;
  private readonly ring: Float32Array;
  /** 下一個寫進來的取樣在時間軸上的位置 */
  private written = -1;
  /** 下一幀從哪個取樣開始 */
  private nextFrameStart = -1;
  private readonly kLow: number;
  private readonly kHigh: number;
  private readonly mag: Float64Array;
  /** 最近 lag + 1 幀的對數頻譜（環形） */
  private readonly hist: Float64Array[];
  private readonly norm: number;
  private readonly flux: number[] = [];
  private frames = 0;
  private lastOnset = -Infinity;
  private floor: number;
  private readonly rise: number;
  private readonly refractory: number;

  constructor(sampleRate: number, opts: Partial<OnsetOptions> = {}) {
    this.sampleRate = sampleRate;
    this.o = { ...DEFAULT_ONSET, ...opts };
    this.fftSize = onsetFftSize(sampleRate);
    this.hop = this.fftSize / 4;
    this.fft = new FFT(this.fftSize);
    this.ring = new Float32Array(this.fftSize * 2);
    this.kLow = Math.max(1, Math.floor((this.o.lowHz / sampleRate) * this.fftSize));
    this.kHigh = Math.min(this.fftSize / 2, Math.ceil((this.o.highHz / sampleRate) * this.fftSize));
    this.mag = new Float64Array(this.kHigh + 2);
    this.hist = Array.from({ length: this.o.lag + 1 }, () => new Float64Array(this.kHigh + 2));
    // Hann 窗：振幅 A 的正弦波，峰值那一格是 A·n/4；除掉之後頻譜的單位就跟波形振幅一樣
    this.norm = 4 / this.fftSize;
    this.floor = this.o.minFloor;
    this.rise = Math.pow(this.o.floorRisePerSec, this.hop / sampleRate);
    this.refractory = (this.o.refractoryMs / 1000) * sampleRate;
  }

  /** 換了錄音來源、暫停之後：重新開始（不沿用之前的歷史） */
  reset() {
    this.written = -1;
    this.nextFrameStart = -1;
    this.flux.length = 0;
    this.frames = 0;
    this.lastOnset = -Infinity;
    this.floor = this.o.minFloor;
    for (const h of this.hist) h.fill(0);
  }

  /**
   * 餵一段取樣。startFrame 是第一個取樣在時間軸上的位置（AudioWorklet 的 currentFrame）。
   * 跟上一段接不起來（中間掉了一段）時從頭來過。
   */
  push(block: Float32Array, startFrame: number): Onset[] {
    const out: Onset[] = [];
    if (this.written < 0 || startFrame !== this.written) {
      if (this.written >= 0 && startFrame < this.written) {
        // 重疊：只取新的部分
        const skip = this.written - startFrame;
        if (skip >= block.length) return out;
        block = block.subarray(skip);
        startFrame = this.written;
      } else {
        this.reset();
        this.written = startFrame;
        this.nextFrameStart = startFrame;
      }
    }
    const len = this.ring.length;
    for (let i = 0; i < block.length; i++) {
      this.ring[(this.written + i) % len] = block[i];
      const end = this.written + i + 1;
      if (end - this.nextFrameStart === this.fftSize) {
        const onset = this.frame(this.nextFrameStart);
        if (onset) out.push(onset);
        this.nextFrameStart += this.hop;
      }
    }
    this.written += block.length;
    return out;
  }

  private frame(start: number): Onset | null {
    const { mag, kLow, kHigh, o } = this;
    this.fft.magnitude(this.ring, start % this.ring.length, mag, kHigh + 2);
    // 這一幀的平均振幅：拿來追底噪（往下立刻跟，往上慢慢爬）
    for (let k = 0; k < kHigh + 2; k++) mag[k] *= this.norm;
    let sum = 0;
    for (let k = kLow; k <= kHigh; k++) sum += mag[k];
    const level = sum / (kHigh - kLow + 1);
    // 剛開始的幾幀還沒有底噪可比：直接用這一幀的大小（不然一開麥克風，環境音就被當成起音）
    if (this.frames < 8) this.floor = Math.max(o.minFloor, this.frames === 0 ? level : Math.min(level, this.floor * 2));
    else this.floor = Math.max(o.minFloor, Math.min(level, this.floor * this.rise));
    const g = o.gamma / this.floor;
    let sf = 0;
    const t = this.frames++;
    const L = this.hist.length;
    const cur = this.hist[t % L];
    // 環形裡最舊的那一幀就是往前 lag 幀
    const prev = this.hist[(t + 1) % L];
    for (let k = kLow - 1; k <= kHigh + 1; k++) cur[k] = Math.log1p(g * mag[k]);
    if (t >= o.lag) {
      for (let k = kLow; k <= kHigh; k++) {
        const ref = Math.max(prev[k - 1], prev[k], prev[k + 1]);
        const d = cur[k] - ref;
        if (d > 0) sf += d;
      }
    }
    this.flux.push(sf);
    if (this.flux.length > o.medianFrames + 3) this.flux.shift();
    // 往後看一幀：確認上一幀是峰值。前幾幀沒有歷史，不判斷
    if (t < 8) return null;
    const n = this.flux.length;
    const p = this.flux[n - 2];
    const before = this.flux[n - 3];
    const after = this.flux[n - 1];
    const hist = this.flux.slice(Math.max(0, n - 2 - o.medianFrames), n - 2).sort((a, b) => a - b);
    const med = hist.length ? hist[hist.length >> 1] : 0;
    const thr = o.delta + o.lambda * med;
    const at = start - this.hop + this.fftSize / 2;
    if (p > thr && p >= before && p > after && at - this.lastOnset > this.refractory) {
      this.lastOnset = at;
      return { frame: at, time: at / this.sampleRate, strength: p / thr };
    }
    return null;
  }
}

/** 整段一次算完（測試用）：每 128 個取樣餵一次，跟 AudioWorklet 一樣 */
export function detectOnsets(x: Float32Array, sampleRate: number, opts: Partial<OnsetOptions> = {}, block = 128): Onset[] {
  const d = new OnsetDetector(sampleRate, opts);
  const out: Onset[] = [];
  for (let i = 0; i < x.length; i += block) out.push(...d.push(x.subarray(i, Math.min(x.length, i + block)), i));
  return out;
}
