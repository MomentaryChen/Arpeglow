import type { Note } from './engine';

const LOOKAHEAD_SEC = 0.4;
const TICK_MS = 100;

/**
 * 試聽用播放器：用簡單合成器播轉譜結果，也可以同時播原音做比對。
 * 音符分批排程（每 100 ms 排接下來 0.4 秒），避免一次建立上千個節點。
 */
export class Player {
  private ctx: AudioContext;
  private master: GainNode;
  private synthBus: GainNode;
  private origBus: GainNode;
  private timer: number | null = null;
  private origSrc: AudioBufferSourceNode | null = null;
  private voices = new Set<AudioScheduledSourceNode>();
  private notes: Note[] = [];
  private nextIdx = 0;
  /** ctx 時間 startCtx 對應到歌曲時間 startSong */
  private startCtx = 0;
  private startSong = 0;
  private duration = 0;
  playing = false;
  onEnded: (() => void) | null = null;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.synthBus = ctx.createGain();
    this.origBus = ctx.createGain();
    this.synthBus.connect(this.master);
    this.origBus.connect(this.master);
  }

  setMix(synth: boolean, original: boolean) {
    const t = this.ctx.currentTime;
    this.synthBus.gain.setTargetAtTime(synth ? 0.35 : 0, t, 0.02);
    this.origBus.gain.setTargetAtTime(original ? 0.8 : 0, t, 0.02);
  }

  /** 目前播放到歌曲的第幾秒 */
  get position(): number {
    if (!this.playing) return this.startSong;
    return Math.min(this.duration, this.startSong + (this.ctx.currentTime - this.startCtx));
  }

  async play(notes: Note[], original: AudioBuffer, from: number) {
    this.stop();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.notes = notes;
    this.duration = original.duration;
    this.startSong = Math.max(0, Math.min(from, original.duration));
    this.startCtx = this.ctx.currentTime + 0.05;
    // 從中間開始播：跳過已經結束的音符
    this.nextIdx = notes.findIndex((n) => n.start + n.duration > this.startSong);
    if (this.nextIdx < 0) this.nextIdx = notes.length;

    const src = this.ctx.createBufferSource();
    src.buffer = original;
    src.connect(this.origBus);
    src.start(this.startCtx, this.startSong);
    src.onended = () => {
      if (this.origSrc === src) {
        this.stop(this.duration);
        this.onEnded?.();
      }
    };
    this.origSrc = src;
    this.playing = true;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
  }

  /** 停止播放；at 指定停下後的位置，不給就停在目前位置 */
  stop(at?: number) {
    const pos = at ?? this.position;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const src = this.origSrc;
    this.origSrc = null;
    try {
      src?.stop();
    } catch {
      /* 尚未開始 */
    }
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {
        /* 尚未開始 */
      }
    }
    this.voices.clear();
    this.playing = false;
    this.startSong = pos;
  }

  private schedule() {
    const horizon = this.position + LOOKAHEAD_SEC;
    while (this.nextIdx < this.notes.length && this.notes[this.nextIdx].start < horizon) {
      this.voice(this.notes[this.nextIdx]);
      this.nextIdx++;
    }
  }

  /** 一個很陽春的「鋼琴」：三角波 + 快速衰減，只求聽得出音高與節奏 */
  private voice(n: Note) {
    const offset = Math.max(0, this.startSong - n.start); // 從中間開始播時，已開始的音符從當下補發
    const when = this.startCtx + Math.max(0, n.start - this.startSong);
    const dur = Math.max(0.05, n.duration - offset);
    const freq = 440 * 2 ** ((n.pitch - 69) / 12);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    const peak = 0.15 + 0.6 * n.velocity;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.005);
    g.gain.setTargetAtTime(peak * 0.3, when + 0.01, 0.4); // 鋼琴式的自然衰減
    g.gain.setTargetAtTime(0, when + dur, 0.08); // 放開琴鍵
    osc.connect(g).connect(this.synthBus);
    osc.start(when);
    osc.stop(when + dur + 0.5);
    this.voices.add(osc);
    osc.onended = () => {
      this.voices.delete(osc);
      g.disconnect();
    };
  }

  dispose() {
    this.stop();
    this.master.disconnect();
  }
}
