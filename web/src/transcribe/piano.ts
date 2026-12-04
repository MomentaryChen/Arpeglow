/**
 * 鋼琴取樣：Salamander Grand Piano（CC BY 3.0），每隔小三度一個取樣，A0–C8 共 30 個。
 * 其他音高用最近的取樣變速補上，最多差 ±1 個半音，聽不太出音色變化。
 * 檔案已預先轉成單聲道、裁成 5 秒（見 public/samples/piano/LICENSE.txt），全部約 1.5 MB。
 */
const BASE_URL = '/samples/piano/';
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

function sampleList(): { pitch: number; file: string }[] {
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
        const res = await fetch(BASE_URL + file);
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
