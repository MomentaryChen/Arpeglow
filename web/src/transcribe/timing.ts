import type { Midi } from '@tonejs/midi';

/**
 * 曲子的拍子資訊：秒 ↔ 拍（以四分音符為一拍）的對照、拍號、調號。
 * 匯入的 MIDI 檔有這些資訊；轉譜結果沒有，就用 assumedTiming 假設一個速度與 4/4。
 */
export interface Timing {
  /** 速度變化點，依 beat 排序，第一個一定在 beat 0 */
  tempos: { beat: number; sec: number; bpm: number }[];
  /** 拍號變化點，依 beat 排序，第一個一定在 beat 0 */
  meters: { beat: number; num: number; den: number }[];
  /** 調號：升記號數（負數是降記號），-7…7 */
  fifths: number;
  /** true = 檔案裡沒有拍子資訊，是假設的 */
  assumed: boolean;
  /** assumed 時：速度是從音符自動偵測的（tempo.ts），不是固定的 120；拍號與第一拍也是猜的（analysis.ts 的 placeBars） */
  estimated?: boolean;
  /** true = 檔案裡沒有調號（fifths 0 分不出「C 大調」還是「不知道」），可以用 estimateKey 從音符猜 */
  keyAssumed?: boolean;
}

/**
 * 沒有拍子資訊時用的假設：固定速度，第一小節從 origin 秒開始（可以是負的：第一個音前面有弱起的休止），每小節 num 拍。
 */
export function assumedTiming(bpm = 120, estimated = false, origin = 0, num = 4, den = 4): Timing {
  return { tempos: [{ beat: 0, sec: origin, bpm }], meters: [{ beat: 0, num, den }], fifths: 0, assumed: true, estimated, keyAssumed: true };
}

/**
 * 量化匯出用的格線：固定速度、拍點落在 phase + k × 一拍。
 * 第 0 拍放在第 0 秒或之前最近的拍點（phase > 0 時是 phase − 一拍，為負值），曲子裡每個音的拍數都 ≥ 0。
 * 只給 MIDI 匯出用；樂譜顯示用 assumedTiming 加上 placeBars 猜出的第一小節位置與拍號。
 */
export function gridTiming(bpm: number, phase = 0): Timing {
  const beat = 60 / bpm;
  const p = ((phase % beat) + beat) % beat;
  const sec = p > 1e-6 && beat - p > 1e-6 ? p - beat : 0;
  return { ...assumedTiming(bpm), tempos: [{ beat: 0, sec, bpm }] };
}

const MAJOR_KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];

/** 調號名稱（以大調表示，VexFlow 的 KeySignature / applyAccidentals 用） */
export function keySpec(fifths: number): string {
  return MAJOR_KEYS[Math.max(-7, Math.min(7, fifths)) + 7];
}

/** 從 @tonejs/midi 的 header 取出拍子資訊 */
export function timingFromMidi(midi: Midi): Timing {
  const ppq = midi.header.ppq || 480;
  const tempos = midi.header.tempos
    .map((t) => ({ beat: t.ticks / ppq, sec: t.time ?? midi.header.ticksToSeconds(t.ticks), bpm: t.bpm }))
    .filter((t) => t.bpm > 0)
    .sort((a, b) => a.beat - b.beat);
  if (tempos.length === 0 || tempos[0].beat > 0) tempos.unshift({ beat: 0, sec: 0, bpm: tempos[0]?.bpm ?? 120 });

  const meters = midi.header.timeSignatures
    .map((m) => ({ beat: m.ticks / ppq, num: m.timeSignature[0], den: m.timeSignature[1] }))
    .filter((m) => m.num > 0 && [1, 2, 4, 8, 16].includes(m.den))
    .sort((a, b) => a.beat - b.beat);
  if (meters.length === 0 || meters[0].beat > 0) meters.unshift({ beat: 0, num: meters[0]?.num ?? 4, den: meters[0]?.den ?? 4 });

  const ks = midi.header.keySignatures[0];
  const fifths = ks ? MAJOR_KEYS.indexOf(ks.key) - 7 : 0;
  const assumed = midi.header.tempos.length === 0 && midi.header.timeSignatures.length === 0;
  return { tempos, meters, fifths: fifths >= -7 ? fifths : 0, assumed, keyAssumed: !ks || fifths < -7 };
}

export function secToBeat(t: Timing, sec: number): number {
  let k = t.tempos[0];
  for (const x of t.tempos) {
    if (x.sec > sec) break;
    k = x;
  }
  return k.beat + ((sec - k.sec) * k.bpm) / 60;
}

export function beatToSec(t: Timing, beat: number): number {
  let k = t.tempos[0];
  for (const x of t.tempos) {
    if (x.beat > beat) break;
    k = x;
  }
  return k.sec + ((beat - k.beat) * 60) / k.bpm;
}
