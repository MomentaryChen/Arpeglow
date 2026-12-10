/**
 * 鋼琴取樣：Salamander Grand Piano（CC BY 3.0），每隔小三度一個取樣，A0–C8 共 30 個。
 * 其他音高用最近的取樣變速補上，最多差 ±1 個半音，聽不太出音色變化。
 * 檔案已預先轉成單聲道，依音區裁成不同長度（見 sampleTrim 與 public/samples/piano/LICENSE.txt），
 * 由 web/scripts/piano-samples.ts 產生。
 */
const BASE_URL = '/samples/piano/';
/**
 * 取樣檔的版本，加在網址後面。檔名固定、伺服器快取 7 天（server/src/index.ts），
 * 重新產生檔案（web/scripts/piano-samples.ts）時要加一，回訪的使用者才會馬上拿到新檔。
 * 2：依音區裁長度（以前一律 5 秒）
 */
const SAMPLE_VERSION = 2;
const NAMES: [string, number][] = [
  ['C', 0],
  ['Ds', 3],
  ['Fs', 6],
  ['A', 9],
];

export interface PianoSample {
  pitch: number;
  buffer: AudioBuffer;
  /** 跳過檔案開頭的靜音（mp3 編碼延遲各瀏覽器不同），讓音頭對準音符時間，和原音疊播時才不會慢半拍 */
  offset: number;
}

export interface PianoSamples {
  /** 依音高排序 */
  samples: PianoSample[];
}

/**
 * 每個取樣檔留多長、尾端淡出多久（秒），依音區分級：
 * 真的鋼琴低音弦可以響 20 秒以上，高音區幾秒內就自然衰減完。
 * 淡出放在自然衰減已經降到峰值約 -30～-40 dB 之後，聽起來像音自己消失，而不是被切掉。
 * 量過 6～11 秒的尾巴：中音區在諧波上的能量仍比諧波之間高 35 dB 以上，是琴弦的聲音不是底噪，值得留。
 * 原始檔比 maxSec 短時整個保留（原始檔本身尾端已經衰減完），淡出照樣放在最後。
 */
export function sampleTrim(pitch: number): { maxSec: number; fadeSec: number } {
  if (pitch <= 45) return { maxSec: 14, fadeSec: 5 }; // A0–A2
  if (pitch <= 81) return { maxSec: 12, fadeSec: 4 }; // C3–A5（Fs5、A5 原始檔不到 12 秒，整個保留）
  return { maxSec: 12, fadeSec: 0.5 }; // C6–C8：原始檔只有 4～7 秒
}

export function sampleList(): { pitch: number; file: string }[] {
  const out: { pitch: number; file: string }[] = [];
  for (let octave = 0; octave <= 8; octave++) {
    for (const [name, semi] of NAMES) {
      const pitch = 12 * (octave + 1) + semi;
      if (pitch >= 21 && pitch <= 108) out.push({ pitch, file: `${name}${octave}.mp3` });
    }
  }
  return out;
}

/** 找出第一個聽得到的取樣點（峰值的 2%），往前留 2 ms */
function findOnset(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const threshold = peak * 0.02;
  let i = 0;
  while (i < data.length && Math.abs(data[i]) < threshold) i++;
  return Math.max(0, i / buffer.sampleRate - 0.002);
}

const cache = new WeakMap<AudioContext, Promise<PianoSamples>>();

/** 載入並解碼全部取樣。同一個 context 只載一次；失敗時清掉快取，下次可以重試 */
export function loadPiano(ctx: AudioContext): Promise<PianoSamples> {
  let p = cache.get(ctx);
  if (!p) {
    p = Promise.all(
      sampleList().map(async ({ pitch, file }) => {
        const res = await fetch(`${BASE_URL}${file}?v=${SAMPLE_VERSION}`);
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        return { pitch, buffer, offset: findOnset(buffer) };
      }),
    ).then((samples) => ({ samples }));
    p.catch(() => cache.delete(ctx));
    cache.set(ctx, p);
  }
  return p;
}

export function nearestSample(piano: PianoSamples, pitch: number): PianoSample {
  let best = piano.samples[0];
  for (const s of piano.samples) {
    if (Math.abs(s.pitch - pitch) < Math.abs(best.pitch - pitch)) best = s;
  }
  return best;
}

/**
 * 一個音要用哪個取樣、播放速率、從取樣的哪裡開始播。
 * @param offset 這個音已經按下多久（秒）：從取樣的對應位置接著播，不重新起音
 * @returns null：取樣在這個位置已經播完（音已經自然衰減完了），不用發聲
 */
export function samplePlayback(
  piano: PianoSamples,
  pitch: number,
  offset: number,
): { sample: PianoSample; rate: number; at: number } | null {
  const sample = nearestSample(piano, pitch);
  const rate = 2 ** ((pitch - sample.pitch) / 12);
  const at = sample.offset + offset * rate;
  if (at >= sample.buffer.duration) return null;
  return { sample, rate, at };
}

