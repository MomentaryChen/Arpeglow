/**
 * 錄 YouTube 影片聲音時「邊錄邊轉」的取樣小程式（AudioWorklet）：把擷取到的聲音（已由瀏覽器混成單聲道）
 * 每 4096 個取樣送回主執行緒一次，重新取樣與切窗口在主執行緒做（liveTranscribe.ts）。
 * 不輸出任何聲音，也不存任何東西。
 * 主執行緒送 'flush' 時，把手上不滿一段的取樣送出去，回 { flushed: true } 後就停止。
 * 中間掉了一段（currentFrame 不連續）時補上同樣長度的靜音並回報 { gap: 掉了幾個取樣 }；
 * 掉太多時主執行緒會改為錄完再整段轉譜。
 * 這是純 JavaScript（不經過 TypeScript 編譯），build 時原樣複製。
 */
const BLOCK = 4096;
const QUANTUM = 128;

class ArpeglowYtTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BLOCK);
    this.n = 0;
    this.expect = -1;
    this.stopped = false;
    this.port.onmessage = (e) => {
      if (e.data !== 'flush' || this.stopped) return;
      this.send();
      this.stopped = true;
      this.port.postMessage({ flushed: true });
    };
  }

  send() {
    if (this.n === 0) return;
    const out = this.buf.slice(0, this.n);
    this.port.postMessage({ samples: out }, [out.buffer]);
    this.n = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    if (this.expect >= 0 && currentFrame !== this.expect) {
      // 中間掉了一段：補上同樣長度的靜音，時間軸才不會往前移；掉了多少回報給主執行緒
      const missing = currentFrame - this.expect;
      this.port.postMessage({ gap: missing });
      if (missing > 0) this.append(null, Math.min(missing, sampleRate * 10));
    }
    const ch = inputs[0] && inputs[0][0];
    const len = ch ? ch.length : QUANTUM;
    this.expect = currentFrame + len;
    // 沒有輸入（例如分享的聲音軌已經結束）就當作靜音，時間軸才會和錄音檔對得上
    this.append(ch, len);
    return true;
  }

  /** 收 len 個取樣（ch 為 null 時是靜音），湊滿一段就送出 */
  append(ch, len) {
    let i = 0;
    while (i < len) {
      const take = Math.min(len - i, BLOCK - this.n);
      if (ch) this.buf.set(ch.subarray(i, i + take), this.n);
      else this.buf.fill(0, this.n, this.n + take);
      this.n += take;
      i += take;
      if (this.n === BLOCK) this.send();
    }
  }
}

registerProcessor('arpeglow-yt-tap', ArpeglowYtTap);
