import { N_PITCHES } from './postprocess';

/** Basic Pitch 每秒輸出幾個 frame：22050 / 256（FFT hop）取整數 */
const FRAMES_PER_SECOND = Math.floor(22050 / 256);

/** 依音訊長度（22050 Hz 的樣本數）算出模型會輸出幾個 frame（與 @spotify/basic-pitch 的 nOutputFramesOriginal 相同） */
export function expectedFrames(nSamples: number): number {
  return Math.floor(nSamples * (FRAMES_PER_SECOND / 22050));
}

/**
 * 一邊接收模型逐段輸出的 number[][]，一邊寫進平面的 Float32Array（第 t 列、第 f 個音高在 [t * 88 + f]）。
 *
 * 舊做法先把所有列存成 number[][] 再攤平：每個值在 JS 陣列裡是 8 bytes 的 double 加上每列的陣列開銷，
 * 攤平時兩份同時存在，峰值是最終大小的數倍。這裡依音檔長度預先配置（通常剛好），
 * 低估時才以 1.5 倍成長；寫入的值都先轉成 float32，結果與舊做法逐位元相同。
 */
export class ActivationBuffer {
  private data: Float32Array;
  private rows = 0;

  constructor(estimatedRows: number) {
    this.data = new Float32Array(Math.max(0, Math.floor(estimatedRows)) * N_PITCHES);
  }

  get nRows(): number {
    return this.rows;
  }

  push(batch: number[][]): void {
    const need = (this.rows + batch.length) * N_PITCHES;
    if (need > this.data.length) {
      const grown = new Float32Array(Math.max(need, Math.ceil(this.data.length * 1.5)));
      grown.set(this.data.subarray(0, this.rows * N_PITCHES));
      this.data = grown;
    }
    for (const r of batch) {
      this.data.set(r, this.rows * N_PITCHES);
      this.rows++;
    }
  }

  /**
   * 取出結果：長度剛好是 nRows × 88，而且獨占自己的 ArrayBuffer
   * （worker 會 transfer .buffer，後處理用 .length，所以不能回傳 subarray）。
   * 預估剛好時直接交出內部陣列，不複製。
   * maxRows：只留前 maxRows 列（邊錄邊轉時錄完才知道總長，要跟整段一次跑一樣截在 expectedFrames）。
   */
  finish(maxRows = this.rows): Float32Array {
    const len = Math.max(0, Math.min(this.rows, Math.floor(maxRows))) * N_PITCHES;
    const out = this.data.length === len ? this.data : this.data.slice(0, len);
    this.data = new Float32Array(0);
    this.rows = 0;
    return out;
  }
}
