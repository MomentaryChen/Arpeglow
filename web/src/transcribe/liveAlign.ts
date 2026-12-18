/**
 * 邊錄邊轉的時間軸對齊（純函式，node 測試載得起來）。
 *
 * 邊錄邊轉的聲音從 AudioContext 的 MediaStreamSource 取得，「原音」試聽用的是 MediaRecorder 的錄音檔；
 * 兩者從同一條聲音軌來，但起點不完全一樣（MediaStreamSource 有自己的緩衝，實測 Chrome 約晚 40–50 ms，
 * 其他瀏覽器、裝置不一定）。不對齊的話，音符會比原音晚一點出現。
 * 錄完時拿兩邊開頭的聲音做互相關找出差幾個樣本，再把模型輸出整格（1 frame ≈ 11.6 ms）移過去。
 */
import { N_PITCHES } from './postprocess';
import type { Activations } from './postprocess';

/** 包絡的區塊大小（樣本）：先用包絡粗找，再用原始波形在附近細找 */
const ENV_BLOCK = 32;
/** 粗找時包絡的相關係數至少要這麼高，才相信找到的位移（例如開頭全是靜音就找不到） */
const MIN_SCORE = 0.5;

function envelope(x: Float32Array, n: number): Float32Array {
  const m = Math.floor(n / ENV_BLOCK);
  const e = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    let s = 0;
    for (let i = j * ENV_BLOCK; i < (j + 1) * ENV_BLOCK; i++) s += Math.abs(x[i]);
    e[j] = s / ENV_BLOCK;
  }
  return e;
}

/** a[i] 與 b[i + lag] 在重疊部分的相關係數（扣掉平均值） */
function pearson(a: Float32Array, b: Float32Array, lag: number): number {
  const from = Math.max(0, -lag);
  const to = Math.min(a.length, b.length - lag);
  const n = to - from;
  if (n < 16) return 0;
  let sa = 0;
  let sb = 0;
  for (let i = from; i < to; i++) {
    sa += a[i];
    sb += b[i + lag];
  }
  const ma = sa / n;
  const mb = sb / n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = from; i < to; i++) {
    const x = a[i] - ma;
    const y = b[i + lag] - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

/** 細找時最多用幾個樣本（22050 Hz 約 4 秒） */
const FINE_SAMPLES = 4 * 22050;
/** 粗找時保留幾個候選位置（節奏規律的音樂，包絡每隔一拍都很像，要靠波形分辨） */
const CANDIDATES = 4;
/**
 * 判斷「對得出來但不唯一」：離最佳位移至少這麼多樣本（約 1 ms）的地方，
 * 波形相關係數只比最佳低不到 AMBIGUOUS_MARGIN，就當作對不出來。
 * 例如一直響著同一個音（週期訊號）：差整數個週期都一樣像，找到的位移是亂猜的。
 */
const AMBIGUOUS_MIN_SEP = 24;
const AMBIGUOUS_MARGIN = 0.05;

/**
 * 找出 live 相對 ref 晚了幾個樣本：live[i + lag] ≈ ref[i]，lag 在 ±maxLag 之內。
 * 兩段都是 22050 Hz 單聲道（重新取樣的方式可以不同）。找不到可信的位移時回傳 null。
 * 先用包絡找出幾個候選位置，再在每個候選附近比對原始波形（音高不同的拍子波形對不上），取最像的。
 */
export function estimateLag(live: Float32Array, ref: Float32Array, maxLag: number): { lag: number; score: number } | null {
  const n = Math.min(live.length, ref.length);
  const el = envelope(live, n);
  const er = envelope(ref, n);
  const maxC = Math.ceil(maxLag / ENV_BLOCK);
  const scores: number[] = [];
  for (let c = -maxC; c <= maxC; c++) scores.push(pearson(er, el, c));
  // 局部最大值裡分數最高的幾個
  const peaks = scores
    .map((s, i) => ({ s, c: i - maxC }))
    .filter(({ s }, i) => s >= MIN_SCORE && s >= (scores[i - 1] ?? -Infinity) && s >= (scores[i + 1] ?? -Infinity))
    .sort((x, y) => y.s - x.s)
    .slice(0, CANDIDATES);
  if (peaks.length === 0) return null;
  // 細找：從有聲音的地方開始比對波形
  let from = 0;
  const loud = Math.max(...er) * 0.1;
  while (from < er.length && er[from] < loud) from++;
  const start = Math.min(from * ENV_BLOCK, Math.max(0, n - FINE_SAMPLES));
  let best = { lag: 0, fine: -Infinity, score: 0 };
  const tried: { lag: number; fine: number }[] = [];
  for (const { s, c } of peaks) {
    for (let d = c * ENV_BLOCK - 2 * ENV_BLOCK; d <= c * ENV_BLOCK + 2 * ENV_BLOCK; d++) {
      if (Math.abs(d) > maxLag) continue;
      // 比對 ref[i] 與 live[i + d]，i 從有聲音的地方開始（d 是負的時候 i 至少要 −d）
      const i0 = Math.max(start, -d);
      const len = Math.min(FINE_SAMPLES, n - i0, live.length - (i0 + d));
      if (len < 1024) continue;
      const f = pearson(ref.subarray(i0, i0 + len), live.subarray(i0 + d, i0 + d + len), 0);
      tried.push({ lag: d, fine: f });
      if (f > best.fine) best = { lag: d, fine: f, score: s };
    }
  }
  if (!(best.fine >= MIN_SCORE)) return null;
  // 別的位移幾乎一樣像：不唯一，不能拿來移動或判斷掉了聲音
  if (tried.some(({ lag, fine }) => Math.abs(lag - best.lag) >= AMBIGUOUS_MIN_SEP && fine >= best.fine - AMBIGUOUS_MARGIN)) return null;
  return { lag: best.lag, score: best.fine };
}

/**
 * 把模型輸出往前移 frames 格（負數 = 往後移，前面補 0），音符時間就跟著提早／延後。
 * 回傳的陣列各自獨立（worker / 後處理會用 .buffer 與 .length）。
 */
export function shiftActivations(raw: Activations, frames: number): Activations {
  if (frames === 0) return raw;
  const shift = (a: Float32Array) => {
    if (frames > 0) return a.slice(Math.min(a.length, frames * N_PITCHES));
    const out = new Float32Array(a.length + -frames * N_PITCHES);
    out.set(a, -frames * N_PITCHES);
    return out;
  };
  return { frames: shift(raw.frames), onsets: shift(raw.onsets), nFrames: Math.max(0, raw.nFrames - frames) };
}
