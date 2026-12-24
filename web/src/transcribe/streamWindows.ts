/**
 * 邊錄邊轉譜用的純函式（不碰 tfjs、DOM，node 測試直接載得起來）：
 * - Resampler：把擷取到的聲音（原取樣率、單聲道）一段一段轉成模型要的 22050 Hz。
 * - WindowStream：切出與 @spotify/basic-pitch 的 evaluateModel 完全相同的模型窗口，
 *   每個窗口的聲音一到齊就交出去；停止錄音時再補上結尾不滿一個窗口的部分（補零）。
 *
 * 套件的切法（esm/inference.js 的 prepareData / evaluateModel）：
 * 開頭先補 OVERLAP_LENGTH_FRAMES / 2 = 3840 個 0，再用 tf.signal.frame(長度 43844, 間隔 36164, padEnd)。
 * 也就是第 k 個窗口是「補零後的訊號」的 [k·36164, k·36164 + 43844)，最後一個不滿的窗口後面補 0；
 * 每個窗口的輸出前後各去掉 15 個 frame，接起來後只留前 floor(總樣本數 × 86 / 22050) 個 frame。
 * 只要每個窗口的內容相同，逐個窗口跑出來的結果就和整段一次跑的結果相同。
 */

/** Basic Pitch 模型要求的取樣率（單聲道） */
export const MODEL_SAMPLE_RATE = 22050;
const FFT_HOP = 256;
/** 一個模型窗口的樣本數（2 秒 − 一個 FFT hop） */
export const WINDOW_SAMPLES = MODEL_SAMPLE_RATE * 2 - FFT_HOP; // 43844
/** 相鄰窗口重疊的 frame 數；輸出前後各去掉一半 */
const N_OVERLAPPING_FRAMES = 30;
export const OVERLAP_TRIM_FRAMES = Math.floor(N_OVERLAPPING_FRAMES / 2); // 15
const OVERLAP_SAMPLES = N_OVERLAPPING_FRAMES * FFT_HOP; // 7680
/** 開頭補的 0 */
export const LEAD_PAD_SAMPLES = OVERLAP_SAMPLES / 2; // 3840
/** 相鄰窗口的起點間隔 */
export const WINDOW_HOP_SAMPLES = WINDOW_SAMPLES - OVERLAP_SAMPLES; // 36164

/** 第 k 個窗口跑完後，前面多少秒的聲音已經轉好（窗口尾端重疊的部分要等下一個窗口） */
export function windowsToSeconds(windows: number): number {
  return (windows * WINDOW_HOP_SAMPLES) / MODEL_SAMPLE_RATE;
}

/** 整段 nSamples 個樣本（22050 Hz）一共會切出幾個窗口 */
export function windowCount(nSamples: number): number {
  return Math.ceil((nSamples + LEAD_PAD_SAMPLES) / WINDOW_HOP_SAMPLES);
}

/**
 * 依序收聲音、切出模型窗口。只保留還沒交出去的窗口需要的那一段（不到一個窗口長），
 * 錄 10 分鐘也不會在這裡累積整段聲音。
 */
export class WindowStream {
  /** 補零後的訊號，buf[0] 是第 bufStart 個樣本 */
  private buf = new Float32Array(WINDOW_SAMPLES * 2);
  private bufStart = 0;
  private bufLen = LEAD_PAD_SAMPLES; // 開頭的 0（Float32Array 本來就是 0）
  private next = 0;
  private samples = 0;
  private finished = false;

  /** 已經收到的樣本數（不含開頭補的 0） */
  get nSamples(): number {
    return this.samples;
  }

  /** 已經交出去的窗口數 */
  get nWindows(): number {
    return this.next;
  }

  /** 收一段聲音，回傳因此湊滿的窗口（每個都是獨立的 Float32Array，可以直接 transfer） */
  push(chunk: Float32Array): Float32Array[] {
    if (this.finished) throw new Error('WindowStream has already finished');
    this.append(chunk);
    this.samples += chunk.length;
    const out: Float32Array[] = [];
    while (this.next * WINDOW_HOP_SAMPLES + WINDOW_SAMPLES <= this.bufStart + this.bufLen) out.push(this.take());
    this.compact();
    return out;
  }

  /** 錄音結束：交出剩下的窗口（不滿的部分補 0），之後不能再 push */
  finish(): Float32Array[] {
    if (this.finished) return [];
    this.finished = true;
    const end = this.bufStart + this.bufLen;
    const out: Float32Array[] = [];
    while (this.next * WINDOW_HOP_SAMPLES < end) out.push(this.take());
    this.buf = new Float32Array(0);
    this.bufLen = 0;
    return out;
  }

  private take(): Float32Array {
    const from = this.next * WINDOW_HOP_SAMPLES - this.bufStart;
    const w = new Float32Array(WINDOW_SAMPLES);
    w.set(this.buf.subarray(from, Math.min(from + WINDOW_SAMPLES, this.bufLen)));
    this.next++;
    return w;
  }

  private append(chunk: Float32Array) {
    const need = this.bufLen + chunk.length;
    if (need > this.buf.length) {
      const grown = new Float32Array(Math.max(need, this.buf.length * 2));
      grown.set(this.buf.subarray(0, this.bufLen));
      this.buf = grown;
    }
    this.buf.set(chunk, this.bufLen);
    this.bufLen += chunk.length;
  }

  /** 丟掉下一個窗口用不到的樣本 */
  private compact() {
    const drop = this.next * WINDOW_HOP_SAMPLES - this.bufStart;
    if (drop <= 0) return;
    this.buf.copyWithin(0, drop, this.bufLen);
    this.bufStart += drop;
    this.bufLen -= drop;
  }
}

/**
 * 串流重新取樣（windowed-sinc 低通 + 內插）。
 * 從 44.1 / 48 kHz 降到 22050 Hz 一定要先濾掉 11 kHz 以上的聲音，否則鈸、齒音會折回低頻，
 * 被模型當成多出來或蓋掉的音。輸出與一次處理整段完全相同，跟聲音怎麼切段無關（測試有驗）。
 * 整段的長度與 OfflineAudioContext 相同：ceil(輸入長度 × 輸出取樣率 / 輸入取樣率)。
 */
export class Resampler {
  private readonly step: number;
  /** 核心的半寬（輸入樣本數） */
  private readonly half: number;
  private readonly table: Float32Array;
  private readonly tableRes = 256;
  /** 輸入樣本，buf[0] 是第 bufStart 個（之前的都當作 0） */
  private buf = new Float32Array(8192);
  private bufStart = 0;
  private bufLen = 0;
  private inCount = 0;
  private outCount = 0;
  private flushed = false;

  constructor(
    readonly inRate: number,
    readonly outRate = MODEL_SAMPLE_RATE,
    halfTaps = 16,
  ) {
    if (!(inRate > 0) || !(outRate > 0)) throw new Error('invalid sample rate');
    this.step = inRate / outRate;
    // 截止頻率：輸出 Nyquist 的 95%（升頻時用輸入的），換算成「每個輸入樣本」的比例
    const fc = 0.95 * Math.min(1, outRate / inRate);
    this.half = Math.ceil(halfTaps / fc);
    const n = this.half * this.tableRes + 2;
    this.table = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / this.tableRes; // 與中心的距離（輸入樣本）
      if (x >= this.half) break;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * fc * x) / (Math.PI * fc * x);
      const r = x / this.half;
      const blackman = 0.42 + 0.5 * Math.cos(Math.PI * r) + 0.08 * Math.cos(2 * Math.PI * r);
      this.table[i] = fc * sinc * blackman;
    }
  }

  /** 收一段輸入，回傳因此算得出來的輸出 */
  push(input: Float32Array): Float32Array {
    if (this.flushed) throw new Error('Resampler has already been flushed');
    if (this.step === 1) {
      this.inCount += input.length;
      this.outCount += input.length;
      return input.slice();
    }
    this.append(input);
    this.inCount += input.length;
    // 第 n 個輸出在輸入的 n·step 處，需要用到 floor(n·step) + half 以前的輸入
    const avail = this.bufStart + this.bufLen;
    const out: number[] = [];
    while (Math.floor(this.outCount * this.step) + this.half < avail) out.push(this.sample(this.outCount++));
    this.compact();
    return Float32Array.from(out);
  }

  /** 輸入結束：把後面當成 0，補完剩下的輸出 */
  flush(): Float32Array {
    if (this.flushed) return new Float32Array(0);
    this.flushed = true;
    const total = Math.ceil((this.inCount * this.outRate) / this.inRate);
    if (this.step === 1) return new Float32Array(0);
    const out = new Float32Array(Math.max(0, total - this.outCount));
    for (let i = 0; i < out.length; i++) out[i] = this.sample(this.outCount++);
    this.buf = new Float32Array(0);
    this.bufLen = 0;
    return out;
  }

  private sample(n: number): number {
    const t = n * this.step;
    const lo = Math.max(Math.ceil(t - this.half), this.bufStart);
    const hi = Math.min(Math.floor(t + this.half), this.bufStart + this.bufLen - 1);
    let acc = 0;
    for (let k = lo; k <= hi; k++) {
      const pos = Math.abs(t - k) * this.tableRes;
      const i = Math.floor(pos);
      const f = pos - i;
      const h = this.table[i] + (this.table[i + 1] - this.table[i]) * f;
      acc += this.buf[k - this.bufStart] * h;
    }
    return acc;
  }

  private append(input: Float32Array) {
    const need = this.bufLen + input.length;
    if (need > this.buf.length) {
      const grown = new Float32Array(Math.max(need, this.buf.length * 2));
      grown.set(this.buf.subarray(0, this.bufLen));
      this.buf = grown;
    }
    this.buf.set(input, this.bufLen);
    this.bufLen += input.length;
  }

  /** 丟掉下一個輸出用不到的輸入 */
  private compact() {
    const keepFrom = Math.ceil(this.outCount * this.step - this.half);
    const drop = keepFrom - this.bufStart;
    if (drop <= 0) return;
    const d = Math.min(drop, this.bufLen);
    this.buf.copyWithin(0, d, this.bufLen);
    this.bufStart += d;
    this.bufLen -= d;
  }
}
