/**
 * 鋼琴指法：每個音建議用哪根手指（1 姆指 … 5 小指）。純邏輯、結果固定（同樣的音符永遠同樣的指法）。
 *
 * - 左右手照樂譜的分法（score.ts 的 splitHands，跟高低音譜、練習同一批音符），兩手各算各的。
 * - 同時開始（50 ms 內，跟練習的一組相同）的音是一組（和弦）；一組裡的手指照音高排：
 *   右手由低到高 1→5、左手由低到高 5→1。一隻手超過 5 個音的組，多出來的音不標（0）。
 * - 整首一起找（Viterbi）：狀態是這一組的手指排法（最多 C(5,k) ≤ 10 種），代價是相鄰兩組之間的手指距離，
 *   參考 Parncutt 等人（1997）的跨度表：每對手指有「舒服」與「勉強」的距離範圍，超出越多越貴。
 *   - 姆指穿過（右手往上 3→1、往下 1→3）允許，但有代價；其他手指交叉幾乎不可能。
 *   - 姆指盡量不放黑鍵，小指放黑鍵也有一點代價。
 *   - 不同的音連續用同一根手指很貴；同一個音重複用同一根手指不算代價。
 *   - 大跳（兩組相距超過八度）或中間停很久：手可以重新擺位置，不算距離代價。
 * - 左手不另外寫一套：把音高對 D 鏡射（p → 124 − p，黑鍵還是黑鍵）就跟右手一樣。
 *
 * 只是程式推算的建議指法，不考慮樂句、踏板、手的大小。
 */
import type { Note } from './note';
import { CHORD_WINDOW_SEC } from './practice';
import { splitHands } from './score';

export type PianoHand = 'right' | 'left';

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
export const isBlackKey = (pitch: number) => BLACK[((pitch % 12) + 12) % 12];

/**
 * 右手兩根手指 i < j 之間的距離（半音，pitch(j) − pitch(i)，負的是交叉）：
 * [勉強最小, 舒服最小, 放鬆最小, 放鬆最大, 舒服最大, 勉強最大]（Parncutt 1997 的表）
 */
const SPAN: Record<string, readonly [number, number, number, number, number, number]> = {
  '12': [-5, -3, 1, 2, 8, 10],
  '13': [-4, -2, 3, 4, 10, 12],
  '14': [-3, -1, 5, 6, 12, 14],
  '15': [-1, 1, 7, 8, 13, 15],
  '23': [1, 1, 1, 2, 3, 5],
  '24': [1, 1, 3, 4, 5, 7],
  '25': [2, 2, 5, 6, 8, 10],
  '34': [1, 1, 1, 2, 2, 4],
  '35': [1, 1, 3, 4, 5, 7],
  '45': [1, 1, 1, 2, 3, 5],
};
/** SPAN 攤平成 [i][j]，查表不用組字串 */
const SPAN_TABLE: (readonly number[] | undefined)[][] = Array.from({ length: 6 }, (_, i) =>
  Array.from({ length: 6 }, (_, j) => (i < j ? SPAN[`${i}${j}`] : undefined)),
);

/** 不同的音連續用同一根手指 */
const SAME_FINGER = 6;
/** 同一個音換手指 */
const REPEAT_CHANGE = 1;
/** 姆指穿過（或手指跨過姆指）本身的代價 */
const CROSS = 1.5;
/** 姆指在黑鍵上 */
const THUMB_BLACK = 2;
/** 穿指時姆指在黑鍵上，再多一點 */
const CROSS_THUMB_BLACK = 2;
/** 小指在黑鍵上 */
const PINKY_BLACK = 1;
/** 兩組相距超過這麼多半音：手重新擺位置 */
const LEAP = 12;
/** 中間停超過這麼多秒：手可以先移過去，距離代價只算一點點 */
const REST_SEC = 1;
const REST_SCALE = 0.1;

/** 穿指時是哪根手指跟姆指交叉：2 比較少用、4 次之，3 最常見（C 大調的 123 1234） */
const CROSS_WITH = [0, 0, 0.5, 0, 0.3, 0];
/** 穿指時兩個音隔超過這麼多半音，每多一個半音再加一點 */
const CROSS_REACH = 2;

/** 右手手指 i < j、距離 d（半音）的代價；chord = 同時按，不會交叉 */
function rawSpanCost(i: number, j: number, d: number, chord: boolean): number {
  const t = SPAN_TABLE[i][j]!;
  let c = 0;
  if (d < 0 && !chord && i === 1) {
    // 姆指穿過去（或手指跨過姆指）：不算「放鬆範圍」，改算穿指本身；舒服範圍外只算一半（穿指本來就是要把手移過去）
    if (d < t[0]) c += 10 * (t[0] - d);
    if (d < t[1]) c += t[1] - d;
    return c + CROSS + CROSS_WITH[j] + Math.max(0, -d - CROSS_REACH);
  }
  if (d < t[1]) c += 2 * (t[1] - d);
  else if (d > t[4]) c += 2 * (d - t[4]);
  if (d < t[0]) c += 10 * (t[0] - d);
  else if (d > t[5]) c += 10 * (d - t[5]);
  if (d < t[2]) c += t[2] - d;
  else if (d > t[3]) c += d - t[3];
  // 其他手指交叉：表裡的最小距離都是正的，上面已經算得很貴
  return c;
}

/** rawSpanCost 先算好的表：[chord][i * 6 + j][d + D_MAX]，超出範圍才現算 */
const D_MAX = 48;
const SPAN_COST: Float64Array[][] = [false, true].map((chord) =>
  Array.from({ length: 36 }, (_, ij) => {
    const i = Math.floor(ij / 6);
    const j = ij % 6;
    const row = new Float64Array(D_MAX * 2 + 1);
    if (i >= 1 && i < j) for (let d = -D_MAX; d <= D_MAX; d++) row[d + D_MAX] = rawSpanCost(i, j, d, chord);
    return row;
  }),
);

/**
 * 兩根不同的手指 fa、fb（1–5）分別按 pa、pb（已經鏡射成右手的音高）的距離代價。
 * chord：同時按（和弦裡相鄰的兩個音），不算穿指。
 */
function spanCost(fa: number, pa: number, fb: number, pb: number, chord: boolean): number {
  let i = fa;
  let j = fb;
  let pi = pa;
  let pj = pb;
  if (fa > fb) {
    i = fb;
    j = fa;
    pi = pb;
    pj = pa;
  }
  const d = pj - pi;
  let c = d >= -D_MAX && d <= D_MAX ? SPAN_COST[chord ? 1 : 0][i * 6 + j][d + D_MAX] : rawSpanCost(i, j, d, chord);
  // 穿指時姆指在黑鍵上更難
  if (d < 0 && !chord && i === 1 && isBlackKey(pi)) c += CROSS_THUMB_BLACK;
  return c;
}

/** 一根手指按一個音本身的代價（黑鍵；對 D 鏡射後黑鍵還是黑鍵，左手鏡射過的音高也能直接看） */
function unaryCost(f: number, pitch: number): number {
  if (!isBlackKey(pitch)) return 0;
  return f === 1 ? THUMB_BLACK : f === 5 ? PINKY_BLACK : 0;
}

/** 從 1..5 依序挑 k 根手指的所有排法（由小到大） */
const COMBOS: number[][][] = [[[]]];
for (let k = 1; k <= 5; k++) {
  const out: number[][] = [];
  const rec = (from: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc.slice());
    for (let f = from; f <= 5; f++) {
      acc.push(f);
      rec(f + 1, acc);
      acc.pop();
    }
  };
  rec(1, []);
  COMBOS.push(out);
}

interface Group {
  start: number;
  end: number;
  /** 鏡射後的音高，由低到高、不重複；最多 5 個 */
  pitches: number[];
  /** 這一組的音在輸入陣列裡的位置，與它的音高（鏡射後） */
  members: { index: number; pitch: number }[];
}

/** 狀態裡和弦內部的代價（相鄰兩個音） */
function chordCost(fs: number[], ps: number[]): number {
  let c = 0;
  for (let k = 0; k < fs.length; k++) {
    c += unaryCost(fs[k], ps[k]);
    if (k > 0) c += spanCost(fs[k - 1], ps[k - 1], fs[k], ps[k], true);
  }
  return c;
}

/** 前一組第 x 個音用手指 fa、這一組第 y 個音用手指 fb 的代價（fa、fb 是 1–5） */
function pairCost(fa: number, pa: number, fb: number, pb: number, scale: number): number {
  if (fa === fb) return pa === pb ? 0 : SAME_FINGER;
  if (pa === pb) return REPEAT_CHANGE;
  return scale * spanCost(fa, pa, fb, pb, false);
}

/** 兩組之間每個（前一組的音、手指、這一組的音、手指）的代價先算好：pair[((x * 5 + fa - 1) * 5 + y) * 5 + fb - 1] */
const pair = new Float64Array(5 * 5 * 5 * 5);

/**
 * 一隻手的指法：notes 都當成這隻手的音。回傳跟 notes 同順序的手指（1–5；一組超過 5 個音時多的是 0）。
 */
export function fingerHand(notes: readonly Note[], hand: PianoHand): number[] {
  const out = new Array<number>(notes.length).fill(0);
  if (!notes.length) return out;
  const mp = hand === 'left' ? (p: number) => 124 - p : (p: number) => p;
  const order = notes.map((_, i) => i).sort((a, b) => notes[a].start - notes[b].start || notes[a].pitch - notes[b].pitch || a - b);

  // 分組：跟練習的一組一樣，從第一個音起 50 ms 內開始的都算同一組
  const groups: Group[] = [];
  for (let i = 0; i < order.length; ) {
    const t0 = notes[order[i]].start;
    let j = i;
    let end = t0;
    const members: { index: number; pitch: number }[] = [];
    while (j < order.length && notes[order[j]].start - t0 < CHORD_WINDOW_SEC) {
      const n = notes[order[j]];
      members.push({ index: order[j], pitch: mp(n.pitch) });
      end = Math.max(end, n.start + n.duration);
      j++;
    }
    let pitches = [...new Set(members.map((m) => m.pitch))].sort((a, b) => a - b);
    // 一隻手超過 5 個音：留最低、最高，中間均勻挑，其他不標
    if (pitches.length > 5) {
      const k = pitches.length;
      pitches = [0, 1, 2, 3, 4].map((r) => pitches[Math.round((r * (k - 1)) / 4)]);
    }
    groups.push({ start: t0, end, pitches, members });
    i = j;
  }

  // Viterbi：cost[s] 是走到這一組、用第 s 種排法的最小代價；back 記上一組用哪一種
  const back: Int8Array[] = [];
  let prevStates: number[][] = [];
  let prevCost: number[] = [];
  for (let g = 0; g < groups.length; g++) {
    const grp = groups[g];
    const states = COMBOS[grp.pitches.length];
    const local = states.map((fs) => chordCost(fs, grp.pitches));
    const cost = new Array<number>(states.length);
    const bp = new Int8Array(states.length);
    if (g === 0) {
      for (let s = 0; s < states.length; s++) cost[s] = local[s];
    } else {
      const prev = groups[g - 1];
      // 大跳或停很久：手重新擺位置
      const gap = Math.min(...grp.pitches.map((p) => Math.min(...prev.pitches.map((q) => Math.abs(p - q)))));
      const rest = grp.start - prev.end > REST_SEC;
      const scale = gap > LEAP ? 0 : rest ? REST_SCALE : 1;
      const pa = prev.pitches;
      const pb = grp.pitches;
      if (scale !== 0) {
        for (let x = 0; x < pa.length; x++)
          for (let fa = 1; fa <= 5; fa++)
            for (let y = 0; y < pb.length; y++)
              for (let fb = 1; fb <= 5; fb++) pair[((x * 5 + fa - 1) * 5 + y) * 5 + fb - 1] = pairCost(fa, pa[x], fb, pb[y], scale);
      }
      // 每對音的平均：和弦的音多不會讓移動變得比較貴
      const norm = 1 / (pa.length * pb.length);
      for (let s = 0; s < states.length; s++) {
        const fsB = states[s];
        let best = Infinity;
        let arg = 0;
        for (let r = 0; r < prevStates.length; r++) {
          let move = 0;
          if (scale !== 0) {
            const fsA = prevStates[r];
            for (let x = 0; x < fsA.length; x++) {
              const base = (x * 5 + fsA[x] - 1) * 5;
              for (let y = 0; y < fsB.length; y++) move += pair[(base + y) * 5 + fsB[y] - 1];
            }
          }
          const c = prevCost[r] + move * norm;
          if (c < best) {
            best = c;
            arg = r;
          }
        }
        cost[s] = best + local[s];
        bp[s] = arg;
      }
    }
    back.push(bp);
    prevStates = states;
    prevCost = cost;
  }

  // 從最後一組往回找
  let s = 0;
  for (let r = 1; r < prevCost.length; r++) if (prevCost[r] < prevCost[s]) s = r;
  for (let g = groups.length - 1; g >= 0; g--) {
    const grp = groups[g];
    const fs = COMBOS[grp.pitches.length][s];
    for (const m of grp.members) {
      const k = grp.pitches.indexOf(m.pitch);
      out[m.index] = k >= 0 ? fs[k] : 0;
    }
    s = back[g][s];
  }
  return out;
}

/**
 * 整首（兩手）的指法：用 splitHands 分左右手，各自找。回傳跟 notes 同順序的手指（1–5，0 = 不標）。
 * 移調後的音符丟進來，算的就是實際要按的鍵。
 */
export function pianoFingering(notes: readonly Note[]): Uint8Array {
  const out = new Uint8Array(notes.length);
  if (!notes.length) return out;
  const index = new Map<Note, number>();
  notes.forEach((n, i) => index.set(n, i));
  const { treble, bass } = splitHands(notes as Note[]);
  for (const [part, hand] of [
    [treble, 'right'],
    [bass, 'left'],
  ] as const) {
    const fs = fingerHand(part, hand);
    part.forEach((n, k) => {
      const i = index.get(n);
      if (i !== undefined) out[i] = fs[k];
    });
  }
  return out;
}
