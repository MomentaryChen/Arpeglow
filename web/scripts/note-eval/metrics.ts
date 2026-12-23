// 與 mir_eval.transcription 相同的音符比對：音高要完全相同、起始誤差 ≤ 50 ms，
// 用二分圖最大匹配（每個正解音最多對到一個偵測音）。
// 「起始＋結束」版本另外要求結束時間誤差 ≤ max(50 ms, 正解音長的 20%)。

export interface TimedNote {
  pitch: number;
  onset: number;
  offset: number;
}

export interface Counts {
  ref: number;
  est: number;
  /** 只看起始的正確數 */
  onset: number;
  /** 起始＋結束都對的正確數 */
  offset: number;
  /** 起始正確的音，偵測減正解的起始誤差（秒） */
  onsetErrors: number[];
  /** 同一批音的結束誤差（秒） */
  offsetErrors: number[];
}

const ONSET_TOL = 0.05;
const OFFSET_RATIO = 0.2;
const OFFSET_MIN = 0.05;

/** Kuhn 演算法的最大匹配；edges[i] 是正解音 i 可以配的偵測音 */
function maxMatching(edges: number[][], nEst: number): number[] {
  const matchEst = new Array<number>(nEst).fill(-1);
  const tryRef = (i: number, seen: Uint8Array): boolean => {
    for (const j of edges[i]) {
      if (seen[j]) continue;
      seen[j] = 1;
      if (matchEst[j] < 0 || tryRef(matchEst[j], seen)) {
        matchEst[j] = i;
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < edges.length; i++) if (edges[i].length) tryRef(i, new Uint8Array(nEst));
  return matchEst;
}

function match(ref: TimedNote[], est: TimedNote[], withOffset: boolean): [number, number][] {
  const pairs: [number, number][] = [];
  // 依音高分組，組內才可能配對
  const byPitch = new Map<number, { r: number[]; e: number[] }>();
  ref.forEach((n, i) => {
    const g = byPitch.get(n.pitch) ?? { r: [], e: [] };
    g.r.push(i);
    byPitch.set(n.pitch, g);
  });
  est.forEach((n, j) => byPitch.get(n.pitch)?.e.push(j));
  for (const { r, e } of byPitch.values()) {
    if (!e.length) continue;
    const edges = r.map((i) =>
      e
        .map((j, k) => ({ j, k }))
        .filter(({ j }) => {
          if (Math.abs(est[j].onset - ref[i].onset) > ONSET_TOL + 1e-9) return false;
          if (!withOffset) return true;
          const tol = Math.max(OFFSET_MIN, OFFSET_RATIO * (ref[i].offset - ref[i].onset));
          return Math.abs(est[j].offset - ref[i].offset) <= tol + 1e-9;
        })
        .map(({ k }) => k),
    );
    const m = maxMatching(edges, e.length);
    m.forEach((ri, k) => ri >= 0 && pairs.push([r[ri], e[k]]));
  }
  return pairs;
}

export function scoreNotes(ref: TimedNote[], est: TimedNote[]): Counts {
  const on = match(ref, est, false);
  const off = match(ref, est, true);
  return {
    ref: ref.length,
    est: est.length,
    onset: on.length,
    offset: off.length,
    onsetErrors: on.map(([i, j]) => est[j].onset - ref[i].onset),
    offsetErrors: on.map(([i, j]) => est[j].offset - ref[i].offset),
  };
}

/** 對得到正解的偵測音（只看起始）的索引 */
export function matchedEst(ref: TimedNote[], est: TimedNote[]): Set<number> {
  return new Set(match(ref, est, false).map(([, j]) => j));
}
