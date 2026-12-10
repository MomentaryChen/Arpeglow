/**
 * 測試用的合成訊號：用跟和弦聲同一套撥弦合成（@arpeglow/midi-core/pluckDsp）刷出已知時間點的和弦，
 * 再疊上底噪、喇叭漏進來的節拍器嘀嗒或和弦聲。單元測試與端對端測試的假麥克風都用它。
 * 純計算，沒有 DOM；正式頁面不會 import 這個檔。
 */
import { GUITAR, UKULELE } from '@arpeglow/midi-core/instrument';
import { renderStrum, type StringInstrumentId, type StrumDirection } from '@arpeglow/midi-core/pluckDsp';
import { renderSafeClick } from './listenClick';

/** 幾個常用和弦的按法（index 0 是朝向自己那根弦） */
export const TEST_SHAPES: Record<StringInstrumentId, Record<string, (number | 'x')[]>> = {
  guitar: {
    C: ['x', 3, 2, 0, 1, 0],
    G: [3, 2, 0, 0, 0, 3],
    Am: ['x', 0, 2, 2, 1, 0],
    F: [1, 3, 3, 2, 1, 1],
  },
  ukulele: {
    C: [0, 0, 0, 3],
    G: [0, 2, 3, 2],
    Am: [2, 0, 0, 0],
    F: [2, 0, 1, 0],
  },
};

export interface TestStrum {
  /** 第一根弦被撥到的時間（秒） */
  time: number;
  chord?: string;
  direction?: StrumDirection;
  /** 0–1 */
  velocity?: number;
  /** 第一根到最後一根弦的時間（ms） */
  strumMs?: number;
  /** 整體音量倍數 */
  gain?: number;
}

export interface TestClick {
  time: number;
  accent: boolean;
  /** 相對原本音量的倍數（喇叭漏進麥克風時通常比 1 小） */
  gain?: number;
  /** metronome：平常的嘀嗒（scheduleClick）；safe：「聽我彈」時的高頻嘀嗒（listenClick.ts）。預設 safe */
  kind?: 'metronome' | 'safe';
}

export interface TrackOptions {
  sampleRate: number;
  seconds: number;
  instrument?: StringInstrumentId;
  strums?: TestStrum[];
  clicks?: TestClick[];
  /** 白雜訊的 RMS（0 = 沒有） */
  noiseRms?: number;
  seed?: number;
}

/** 可重現的亂數 */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** 跟 transcribe/metronome.ts 的 scheduleClick 一樣的嘀嗒（方波、瞬間起音、40 ms 指數衰減、50 ms 停） */
export function renderClick(sampleRate: number, accent: boolean, gain = 1): Float32Array {
  const hz = accent ? 1760 : 880;
  const peak = (accent ? 0.2 : 0.09) * gain;
  const n = Math.round(0.05 * sampleRate);
  const out = new Float32Array(n);
  const k = Math.log(0.001 / peak) / 0.04;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const env = t < 0.04 ? peak * Math.exp(k * t) : 0.001;
    const phase = (hz * t) % 1;
    out[i] = env * (phase < 0.5 ? 1 : -1);
  }
  return out;
}

/** 把刷弦、嘀嗒、底噪混成一條單聲道訊號 */
export function renderTrack(o: TrackOptions): Float32Array {
  const sr = o.sampleRate;
  const out = new Float32Array(Math.round(o.seconds * sr));
  const instrument = o.instrument ?? 'guitar';
  const open = instrument === 'guitar' ? GUITAR.open : UKULELE.open;
  const add = (wave: Float32Array, at: number, gain: number) => {
    const start = Math.round(at * sr);
    for (let i = 0; i < wave.length; i++) {
      const j = start + i;
      if (j >= 0 && j < out.length) out[j] += gain * wave[i];
    }
  };
  const cache = new Map<string, Float32Array>();
  for (const s of o.strums ?? []) {
    const chord = s.chord ?? 'C';
    const dir = s.direction ?? 'down';
    const vel = s.velocity ?? 0.8;
    const ms = s.strumMs ?? 25;
    const key = `${chord}|${dir}|${vel}|${ms}`;
    let wave = cache.get(key);
    if (!wave) {
      wave = renderStrum({ sampleRate: sr, instrument, open, frets: TEST_SHAPES[instrument][chord], direction: dir, strumMs: ms, velocity: vel });
      cache.set(key, wave);
    }
    add(wave, s.time, s.gain ?? 1);
  }
  for (const c of o.clicks ?? []) add(c.kind === 'metronome' ? renderClick(sr, c.accent, c.gain ?? 1) : renderSafeClick(sr, c.accent, c.gain ?? 1), c.time, 1);
  if (o.noiseRms) {
    const r = rng(o.seed ?? 7);
    // 均勻分佈的 RMS 是 幅度/√3
    const amp = o.noiseRms * Math.sqrt(3);
    for (let i = 0; i < out.length; i++) out[i] += amp * (2 * r() - 1);
  }
  return out;
}
