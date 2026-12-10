/**
 * 吉他 / 烏克麗麗的撥弦合成（Karplus–Strong 延伸版）。純計算：沒有 DOM、沒有 Web Audio，
 * Node 測試與離線算 WAV 都直接用這裡。stringVoice.ts 把算好的波形放進 AudioBuffer 播放。
 *
 * 為什麼用合成不用取樣：沒有授權問題、不用下載檔案（取樣動輒數 MB），一個音算一次約幾毫秒，
 * 之後快取起來重播，手機上每個聲部只是一個 AudioBufferSourceNode。
 *
 * 一根弦的模型：
 *   激發（一個週期長的雜訊，低通調亮度，再用撥弦位置的梳狀濾波挖掉一些泛音）
 *   → 延遲線（整數延遲 + 一階全通的分數延遲，讓音高準到 1 音分以內）
 *   → 迴路低通 ρ·[(1−S) + S·z⁻¹]（S 決定高頻衰減多快，ρ 決定基音的 T60）
 *   → 琴身（兩個共振峰 + 一階低通，鋼弦亮、尼龍弦暗）→ 去直流 → 尾端淡出 → 正規化。
 *
 * App 版：從 web/src/audio/pluckDsp.ts 搬過來（純邏輯照抄，音訊型別改成 audio/types.ts 的結構型別）。改動時兩邊一起改。
 */

export type StringInstrumentId = 'guitar' | 'ukulele';
/** 弦的材質：鋼弦（民謠吉他）比較亮、延音長；尼龍弦（古典吉他、烏克麗麗）比較暗、短 */
export type StringTimbre = 'steel' | 'nylon';
/** 力度分兩層算（輕 / 重），層內再用增益調大小；兩層亮度不同 */
export type VelocityLayer = 'soft' | 'hard';

export interface PluckOptions {
  hz: number;
  sampleRate: number;
  instrument: StringInstrumentId;
  /** 沒給時吉他是鋼弦、烏克麗麗是尼龍弦 */
  timbre?: StringTimbre;
  layer?: VelocityLayer;
  /** 雜訊種子：同樣的參數算出同樣的波形（快取、測試都靠它） */
  seed?: number;
}

interface TimbreParams {
  /** 基音的 T60（秒），在 E2 與 E5 之間對數內插 */
  t60Low: number;
  t60High: number;
  /** 迴路低通的 S：0.5 最暗（高頻掉最快），越小高頻留越久 */
  stretch: number;
  /** 撥弦位置（弦長比例）：越靠近琴橋越亮、越「薄」 */
  pickPos: number;
  /** 激發雜訊的一階低通係數（0 = 不濾）：soft / hard */
  exciteSoft: number;
  exciteHard: number;
  /** 琴身共振 [頻率, Q, 混入量] */
  body: readonly (readonly [number, number, number])[];
  /** 輸出低通截止頻率 */
  lowpassHz: number;
  /** 最長算幾秒（含淡出） */
  maxSeconds: number;
}

const TIMBRES: Record<StringTimbre, TimbreParams> = {
  steel: {
    t60Low: 4.2,
    t60High: 1.6,
    stretch: 0.42,
    pickPos: 0.13,
    exciteSoft: 0.55,
    exciteHard: 0.25,
    body: [
      [98, 6, 0.35],
      [204, 5, 0.25],
      [3000, 1.2, 0.08],
    ],
    lowpassHz: 7500,
    maxSeconds: 2.8,
  },
  nylon: {
    t60Low: 2.6,
    t60High: 1.0,
    stretch: 0.48,
    pickPos: 0.2,
    exciteSoft: 0.7,
    exciteHard: 0.45,
    body: [
      [220, 5, 0.3],
      [480, 4, 0.2],
    ],
    lowpassHz: 4200,
    maxSeconds: 2.0,
  },
};

export function defaultTimbre(instrument: StringInstrumentId): StringTimbre {
  return instrument === 'guitar' ? 'steel' : 'nylon';
}

/** 算出來的波形最長幾秒；buffer 長度與排程用 */
export function pluckSeconds(timbre: StringTimbre): number {
  return TIMBRES[timbre].maxSeconds;
}

const E2_HZ = 82.4069;
const E5_HZ = 659.255;

/** 這個頻率的基音要多久衰減 60 dB */
export function targetT60(hz: number, timbre: StringTimbre): number {
  const p = TIMBRES[timbre];
  const x = Math.min(1, Math.max(0, Math.log(hz / E2_HZ) / Math.log(E5_HZ / E2_HZ)));
  return p.t60Low * (p.t60High / p.t60Low) ** x;
}

/** 可重現的亂數（mulberry32），回傳 −1…1 */
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/** 二階帶通（RBJ cookbook，0 dB 峰值）就地處理，回傳新陣列 */
function bandpass(x: Float32Array, sampleRate: number, f0: number, q: number): Float32Array {
  const w = (2 * Math.PI * f0) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/**
 * 算一根弦撥一下的波形，峰值正規化到 hard 0.9 / soft 0.6。
 * 長度固定是 pluckSeconds(timbre)，最後 120 ms 淡出到 0。
 */
export function renderPluck(opts: PluckOptions): Float32Array {
  const { hz, sampleRate } = opts;
  if (!(hz > 20 && hz < sampleRate / 4)) throw new RangeError(`renderPluck: hz ${hz} 超出範圍`);
  const timbre = opts.timbre ?? defaultTimbre(opts.instrument);
  const layer = opts.layer ?? 'hard';
  const p = TIMBRES[timbre];
  const len = Math.round(p.maxSeconds * sampleRate);
  const out = new Float32Array(len);

  // ── 迴路：總延遲 D = sampleRate / hz = 整數 N + 低通的 S + 全通的 Δ ──
  const S = p.stretch;
  const D = sampleRate / hz;
  let N = Math.floor(D - S - 0.1);
  let delta = D - S - N;
  if (N < 2) {
    N = 2;
    delta = Math.max(0.1, D - S - N);
  }
  const C = (1 - delta) / (1 + delta);
  // ρ：讓基音每個週期剛好掉到 T60 的速度；扣掉低通在基音上本來就有的衰減
  const w0 = (2 * Math.PI * hz) / sampleRate;
  const lpMag = Math.sqrt((1 - S) ** 2 + S ** 2 + 2 * S * (1 - S) * Math.cos(w0));
  const perPeriod = 10 ** (-3 / (targetT60(hz, timbre) * hz));
  const rho = Math.min(0.99999, perPeriod / lpMag);

  // ── 激發：一個週期的雜訊 → 一階低通 → 撥弦位置梳狀濾波 → 去平均 ──
  const rand = rng(opts.seed ?? Math.round(hz * 1000));
  const exc = new Float32Array(N);
  const k = layer === 'hard' ? p.exciteHard : p.exciteSoft;
  let lp = 0;
  for (let i = 0; i < N; i++) {
    lp = (1 - k) * rand() + k * lp;
    exc[i] = lp;
  }
  const pick = Math.max(1, Math.round(p.pickPos * N));
  const shaped = new Float32Array(N);
  let mean = 0;
  for (let i = 0; i < N; i++) {
    shaped[i] = exc[i] - (i >= pick ? exc[i - pick] : 0);
    mean += shaped[i];
  }
  mean /= N;
  for (let i = 0; i < N; i++) shaped[i] -= mean;

  // ── 迴路本體：環形緩衝 ──
  const line = new Float32Array(N);
  line.set(shaped);
  let idx = 0;
  let lpPrev = 0; // 迴路低通的前一個輸入
  let apX = 0; // 全通的前一個輸入
  let apY = 0; // 全通的前一個輸出
  const str = new Float32Array(len);
  for (let n = 0; n < len; n++) {
    const v = line[idx];
    str[n] = v;
    const lpOut = rho * ((1 - S) * v + S * lpPrev);
    lpPrev = v;
    const apOut = C * lpOut + apX - C * apY;
    apX = lpOut;
    apY = apOut;
    line[idx] = apOut;
    idx = idx + 1 === N ? 0 : idx + 1;
  }

  // ── 琴身：原聲 + 幾個共振峰 ──
  const mix = Float32Array.from(str);
  for (const [f, q, amt] of p.body) {
    if (f >= sampleRate / 2) continue;
    const r = bandpass(str, sampleRate, f, q);
    for (let i = 0; i < len; i++) mix[i] += amt * r[i];
  }
  // 一階低通 + 去直流（20 Hz）
  const a = Math.exp((-2 * Math.PI * p.lowpassHz) / sampleRate);
  const dcR = Math.exp((-2 * Math.PI * 20) / sampleRate);
  let y = 0;
  let dx = 0;
  let dy = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    y = (1 - a) * mix[i] + a * y;
    dy = y - dx + dcR * dy;
    dx = y;
    out[i] = dy;
    const m = Math.abs(dy);
    if (m > peak) peak = m;
  }
  // 尾端淡出，避免切斷時「喀」一聲
  const fade = Math.min(len, Math.round(0.12 * sampleRate));
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  const target = layer === 'hard' ? 0.9 : 0.6;
  const g = peak > 0 ? target / peak : 0;
  for (let i = 0; i < len; i++) out[i] *= g;
  return out;
}

/**
 * 悶音刷（chuck）：手掌壓住弦刷下去，只剩很短的「嚓」。
 * 每根弦用很快就衰減的弦（T60 約 50 ms）加一點帶通雜訊。長度 0.15 秒，峰值 0.8。
 */
export function renderChuck(opts: { sampleRate: number; instrument: StringInstrumentId; openHz: readonly number[]; seed?: number }): Float32Array {
  const { sampleRate } = opts;
  const len = Math.round(0.15 * sampleRate);
  const out = new Float32Array(len);
  const rand = rng(opts.seed ?? 7);
  const stagger = Math.round(0.004 * sampleRate);
  opts.openHz.forEach((hz, s) => {
    const N = Math.max(2, Math.round(sampleRate / hz));
    const line = new Float32Array(N);
    for (let i = 0; i < N; i++) line[i] = rand();
    const rho = 10 ** (-3 / (0.05 * hz));
    let prev = 0;
    let idx = 0;
    for (let n = s * stagger; n < len; n++) {
      const v = line[idx];
      out[n] += v;
      line[idx] = rho * 0.5 * (v + prev);
      prev = v;
      idx = idx + 1 === N ? 0 : idx + 1;
    }
  });
  // 擦弦的雜訊：中頻帶通、20 ms 指數衰減
  const noise = new Float32Array(len);
  const tau = 0.02 * sampleRate;
  for (let i = 0; i < len; i++) noise[i] = rand() * Math.exp(-i / tau);
  const band = bandpass(noise, sampleRate, opts.instrument === 'guitar' ? 1800 : 2400, 0.9);
  let peak = 0;
  for (let i = 0; i < len; i++) {
    out[i] += 2 * band[i];
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const fade = Math.round(0.03 * sampleRate);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  const g = peak > 0 ? 0.8 / peak : 0;
  for (let i = 0; i < len; i++) out[i] *= g;
  return out;
}

// ───────────────────────── 刷弦的排序與時間 ─────────────────────────

export type StrumDirection = 'down' | 'up';

export interface StrumStroke {
  /** 弦的 index（跟 instrument.ts / ChordShape.frets 一樣：0 是朝向自己那根） */
  string: number;
  pitch: number;
  /** 相對刷弦開始的秒數 */
  offset: number;
  /** 這根弦的力度 0–1 */
  velocity: number;
}

/**
 * 刷弦：下刷從 index 0（吉他 6 弦、烏克麗麗 4 弦）往 1 弦，上刷反過來；不彈的弦跳過。
 * 照弦的位置排，不照音高：烏克麗麗是 re-entrant，4 弦 G4 比 3 弦 C4 高，但下刷還是先碰到它。
 * strumMs 是第一根到最後一根的總時間。上刷稍輕、最先碰到的弦稍重，像真的刷弦。
 */
export function strumStrokes(
  open: readonly number[],
  frets: readonly (number | 'x')[],
  direction: StrumDirection,
  strumMs: number,
  velocity: number,
): StrumStroke[] {
  const order: number[] = [];
  frets.forEach((f, i) => {
    if (f !== 'x' && i < open.length) order.push(i);
  });
  if (direction === 'up') order.reverse();
  const gap = order.length > 1 ? Math.max(0, strumMs) / 1000 / (order.length - 1) : 0;
  const base = Math.min(1, Math.max(0, velocity)) * (direction === 'up' ? 0.85 : 1);
  return order.map((s, k) => ({
    string: s,
    pitch: open[s] + (frets[s] as number),
    offset: k * gap,
    velocity: base * (1 - 0.15 * (k / Math.max(1, order.length - 1))),
  }));
}

/** 力度分層：0.55 以上用 hard */
export function velocityLayer(velocity: number): VelocityLayer {
  return velocity >= 0.55 ? 'hard' : 'soft';
}

/** 每個聲部的增益：六根弦就算同時響、力度 1，混起來峰值也在 0.9 左右；平常的刷弦約 0.55 */
export function voiceGain(velocity: number): number {
  const v = Math.min(1, Math.max(0, velocity));
  const layer = velocityLayer(v);
  // 層內線性；soft 層的波形本來就只有 0.6，所以補回一點
  return 0.38 * (layer === 'hard' ? v : v * 1.5);
}

/** 離線把一個刷弦混成單一波形（測試、算 WAV 用；瀏覽器裡是分開的聲部） */
export function renderStrum(opts: {
  sampleRate: number;
  instrument: StringInstrumentId;
  timbre?: StringTimbre;
  open: readonly number[];
  frets: readonly (number | 'x')[];
  direction: StrumDirection;
  strumMs: number;
  velocity: number;
}): Float32Array {
  const timbre = opts.timbre ?? defaultTimbre(opts.instrument);
  const strokes = strumStrokes(opts.open, opts.frets, opts.direction, opts.strumMs, opts.velocity);
  const len = Math.round((pluckSeconds(timbre) + opts.strumMs / 1000) * opts.sampleRate) + 1;
  const out = new Float32Array(len);
  for (const st of strokes) {
    const hz = 440 * 2 ** ((st.pitch - 69) / 12);
    const wave = renderPluck({ hz, sampleRate: opts.sampleRate, instrument: opts.instrument, timbre, layer: velocityLayer(st.velocity) });
    const g = voiceGain(st.velocity);
    const at = Math.round(st.offset * opts.sampleRate);
    for (let i = 0; i < wave.length && at + i < len; i++) out[at + i] += g * wave[i];
  }
  return out;
}
