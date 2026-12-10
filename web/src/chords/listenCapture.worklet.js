/**
 * 「聽我彈」的錄音小程式（AudioWorklet）：只把麥克風的取樣一段一段（每段 512 個）連同
 * 它在 AudioContext 時間軸上的位置（currentFrame）送回主執行緒，起音偵測在主執行緒做
 * （listenOnset.ts）。不輸出任何聲音，也不存任何東西。
 * 這是純 JavaScript（不經過 TypeScript 編譯），build 時原樣複製。
 */
const BLOCK = 512;

class ArpeglowCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BLOCK);
    this.n = 0;
    this.start = 0;
    this.expect = -1;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // 中間掉了一段（例如分頁被暫停）：丟掉沒送完的，從這裡重新開始
    if (this.expect !== currentFrame) this.n = 0;
    if (this.n === 0) this.start = currentFrame;
    let i = 0;
    while (i < ch.length) {
      const take = Math.min(ch.length - i, BLOCK - this.n);
      this.buf.set(ch.subarray(i, i + take), this.n);
      this.n += take;
      i += take;
      if (this.n === BLOCK) {
        const out = this.buf;
        this.port.postMessage({ frame: this.start, samples: out }, [out.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.n = 0;
        this.start = currentFrame + i;
      }
    }
    this.expect = currentFrame + ch.length;
    return true;
  }
}

registerProcessor('arpeglow-capture', ArpeglowCapture);
