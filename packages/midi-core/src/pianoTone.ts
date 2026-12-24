/**
 * 內建鋼琴的音色計算（純函式，不碰 Web Audio；接線在 web/src/transcribe/player.ts 與 pianoRoom.ts）：
 * 力度 → 音量、力度與音高 → 濾波器、殘響的脈衝響應。
 *
 * 取樣只有一層力度，輕重的音色差別用一個濾波器做：以 REFERENCE_VELOCITY 為準，
 * 這個力度不經過濾波器、音量也跟以前一樣；比它輕就用低通把泛音收掉，比它重就把高頻往上推。
 */

/** 0–1 的力度。螢幕鍵盤固定用 90，也是一般彈奏的中間值：這個力度的聲音跟沒開觸鍵音色時完全一樣 */
export const REFERENCE_VELOCITY = 90 / 127;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** 力度不是數字（壞掉的檔案）時當成 REFERENCE_VELOCITY，不讓 NaN 進到 AudioParam（會丟例外） */
const cleanVelocity = (v: number) => (Number.isFinite(v) ? clamp(v, 0, 1) : REFERENCE_VELOCITY);

/** 以前的音量曲線：直線，最輕也有 0.2 */
export function flatGain(velocity: number): number {
  return 0.2 + 0.8 * cleanVelocity(velocity);
}

/** 觸鍵音色的音量曲線：輕的更輕、重的略重，在 REFERENCE_VELOCITY 跟 flatGain 相同。留一點底，最輕的音還聽得到 */
export function touchGain(velocity: number): number {
  const x = cleanVelocity(velocity) / REFERENCE_VELOCITY;
  return flatGain(REFERENCE_VELOCITY) * (0.06 + 0.94 * x ** 1.25);
}

export type ToneFilter =
  | { type: 'lowpass'; frequency: number; /** dB（Web Audio 低通的 Q 單位） */ Q: number }
  | { type: 'highshelf'; frequency: number; /** dB */ gain: number };

/** 取樣在 11 kHz 以上幾乎沒有內容（見 web/scripts/piano-samples.ts）：從這裡開始往下收，跟不濾一樣 */
const OPEN_HZ = 18_000;
/** 最重的音高頻多幾 dB */
const HARD_SHELF_DB = 6;

/**
 * 這個音要用什麼濾波器；null = 不用（剛好是 REFERENCE_VELOCITY）。
 * 越輕截止頻率越低，但至少留到第 3 個泛音左右，高音區才不會整個音被濾掉。
 */
export function toneFilter(velocity: number, pitch: number, sampleRate: number): ToneFilter | null {
  const x = cleanVelocity(velocity) / REFERENCE_VELOCITY;
  if (Math.abs(x - 1) < 0.005) return null;
  const f0 = 440 * 2 ** ((pitch - 69) / 12);
  const top = Math.min(OPEN_HZ, sampleRate * 0.45);
  if (x < 1) {
    const closed = clamp(3 * f0, 500, top);
    return { type: 'lowpass', frequency: top * (closed / top) ** ((1 - x) ** 0.8), Q: -6 };
  }
  const hard = (x - 1) / (1 / REFERENCE_VELOCITY - 1);
  return { type: 'highshelf', frequency: clamp(4 * f0, 1200, 5000), gain: HARD_SHELF_DB * hard };
}

export interface RoomShape {
  /** 衰減 60 dB 要幾秒，也是脈衝響應的長度 */
  decaySec: number;
  /** 直接音之後多久才有第一個反射（秒） */
  preDelaySec: number;
  /** 混進去的比例（線性）。脈衝響應的能量是 1，所以這就是殘響相對原音的大小 */
  wet: number;
}

export const ROOMS = {
  small: { decaySec: 0.7, preDelaySec: 0.008, wet: 0.22 },
  large: { decaySec: 2.2, preDelaySec: 0.022, wet: 0.28 },
} as const satisfies Record<string, RoomShape>;

export type RoomSize = keyof typeof ROOMS;

/**
 * 殘響的脈衝響應，左右各一個聲道：指數衰減的雜訊，越後面高頻越少（牆壁和空氣先吃掉高頻）。
 * 亂數固定種子，每次算出來都一樣。每個聲道的能量是 1，尾端收到 0 才不會有切斷的聲音。
 */
export function roomImpulse(room: RoomShape, sampleRate: number): [Float32Array, Float32Array] {
  const pre = Math.round(room.preDelaySec * sampleRate);
  const n = Math.max(1, Math.round(room.decaySec * sampleRate));
  const attack = Math.max(1, Math.round(0.003 * sampleRate));
  const fade = Math.max(1, Math.round(0.1 * n));
  const channel = (seed: number) => {
    const out = new Float32Array(pre + n);
    let s = seed;
    let low = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      // xorshift32
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const t = i / n;
      // 一階低通，截止頻率從約 6 kHz 降到約 1.2 kHz
      const a = 1 - Math.exp((-2 * Math.PI * (6000 * 0.2 ** t)) / sampleRate);
      low += a * (s / 2 ** 31 - low);
      const v = low * 10 ** (-3 * t) * Math.min(1, i / attack, (n - 1 - i) / fade);
      out[pre + i] = v;
      energy += v * v;
    }
    const k = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = pre; i < out.length; i++) out[i] *= k;
    return out;
  };
  return [channel(0x1234567), channel(0x7654321)];
}
