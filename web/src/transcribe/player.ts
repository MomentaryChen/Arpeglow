import type { Note } from './engine';
import { MidiOutScheduler, type MidiSink } from '@arpeglow/midi-core/midiOut';
import { activeLoop, clampPlaybackRate, scaleDt, songToWall } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { nearestSample, type PianoSamples } from './piano';

const LOOKAHEAD_SEC = 0.4;
const TICK_MS = 100;
/** 送到 MIDI 輸出裝置：更短的預排（送出去就收不回來），見 midiOut.ts */
const MIDI_TICK_MS = 25;
const MIDI_LOOKAHEAD_SEC = 0.1;
/** 放開琴鍵後的衰減時間常數（秒） */
const RELEASE_TAU = 0.12;
/** 實體琴按住不放時，內建音色最多響幾秒（取樣本身只有 5 秒） */
const LIVE_MAX_SEC = 30;

/**
 * 試聽用播放器：用鋼琴取樣播 MIDI 音符，也可以同時播原音做比對（只有轉譜結果才有原音）。
 * 取樣還沒載好或載入失敗時，改用簡易合成音。
 * 音符分批排程（每 100 ms 排接下來 0.4 秒的牆鐘），避免一次建立上千個節點。
 * 播放速度只拉長或縮短歌曲時間，不改音高：取樣的 playbackRate 只做音高校正。
 * notes 必須依開始時間排序。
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
  private piano: PianoSamples | null = null;
  /** 實體琴彈的音（用內建音色發聲時）：放開琴鍵才停 */
  private live = new Map<number, { g: GainNode; node: AudioScheduledSourceNode }>();
  /** 播放時也把音符送到這個 MIDI 輸出（實體琴）；null = 不送 */
  private midiSink: MidiSink | null = null;
  private midiOut: MidiOutScheduler | null = null;
  private midiTimer: number | null = null;
  /** 內建音色有沒有開（只送到實體琴時，點琴鍵試音也只讓實體琴發聲） */
  private synthOn = true;
  /** 上次 play() 的原音，變速或循環重排時還要它 */
  private original: AudioBuffer | null = null;
  /** 播放速度。1 = 原速。只影響歌曲時間，不影響音高 */
  private rate = 1;
  /** 有效的 A–B 循環；沒有就是 null */
  private loopA: number | null = null;
  private loopB: number | null = null;
  /** play() 進行中又進來（循環跳回 A）時，不要再跳一次 */
  private reentry = false;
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

  setPiano(piano: PianoSamples | null) {
    this.piano = piano;
  }

  /**
   * 播放時也送到 MIDI 輸出裝置。換裝置或關掉時，舊裝置先全部停下；播放中換上新裝置，從目前位置接著送。
   */
  setMidiOut(sink: MidiSink | null) {
    if (sink === this.midiSink) return;
    this.stopMidi();
    this.midiSink = sink;
    if (sink && this.playing) this.startMidi(this.position);
  }

  private startMidi(from: number) {
    if (!this.midiSink) return;
    this.midiOut = new MidiOutScheduler(this.midiSink);
    this.midiOut.start(this.notes, from);
    this.pumpMidi();
    this.midiTimer = window.setInterval(() => this.pumpMidi(), MIDI_TICK_MS);
  }

  private pumpMidi() {
    const m = this.midiOut;
    if (!m || !this.playing) return;
    // 歌曲時間 → ctx 時間 → performance.now() 的毫秒（MIDIOutput.send 的 timestamp）
    const nowCtx = this.ctx.currentTime;
    const nowPerf = performance.now();
    // stamp 是原速的對應（1 秒歌曲 = 1 秒牆鐘）；速度由 MidiOutScheduler 再除，跟下面 schedule 同一套
    let until = this.position + scaleDt(MIDI_LOOKAHEAD_SEC, this.rate);
    if (this.loopB !== null) until = Math.min(until, this.loopB);
    m.pump(until, (t) => nowPerf + (this.startCtx + (t - this.startSong) - nowCtx) * 1000, this.rate);
  }

  private stopMidi() {
    if (this.midiTimer !== null) clearInterval(this.midiTimer);
    this.midiTimer = null;
    this.midiOut?.panic(performance.now());
    this.midiOut = null;
  }

  /** 點琴鍵試音時也讓實體琴發聲 */
  private midiTap(pitch: number, velocity: number, held: number) {
    const s = this.midiSink;
    if (!s) return;
    try {
      const now = performance.now();
      s.send([0x90, pitch, Math.max(1, Math.round(velocity * 127))], now);
      s.send([0x80, pitch, 0], now + held * 1000);
    } catch {
      /* 裝置剛被拔掉 */
    }
  }

  /** 播放速度。播到一半改的話，從目前位置用新速度接著排 */
  setRate(rate: number) {
    const next = clampPlaybackRate(rate);
    if (next === this.rate) return;
    const was = this.playing;
    const pos = this.position;
    if (was) this.stop(pos);
    this.rate = next;
    if (was) void this.play(this.notes, this.duration, this.original, pos);
  }

  /**
   * A、B 都有而且 B 比 A 晚超過 0.2 秒才循環（activeLoop）。
   * 播到 B 就跳回 A。正在播的時候改了終點，已排出去的音要重排，才不會繼續響過 B。
   */
  setLoop(a: number | null, b: number | null) {
    const span = activeLoop(a, b);
    const nextA = span?.a ?? null;
    const nextB = span?.b ?? null;
    const prevB = this.loopB;
    if (nextA === this.loopA && nextB === this.loopB) return;
    this.loopA = nextA;
    this.loopB = nextB;
    if (!this.playing) return;
    const pos = this.position;
    if (nextB !== null && pos >= nextB) {
      void this.play(this.notes, this.duration, this.original, nextA ?? 0);
      return;
    }
    if (prevB !== nextB) void this.play(this.notes, this.duration, this.original, pos);
  }

  setMix(synth: boolean, original: boolean) {
    this.synthOn = synth;
    const t = this.ctx.currentTime;
    this.synthBus.gain.setTargetAtTime(synth ? 0.8 : 0, t, 0.02);
    this.origBus.gain.setTargetAtTime(original ? 0.8 : 0, t, 0.02);
  }

  /** 目前播放到歌曲的第幾秒。速度 0.5 時，牆鐘走 2 秒歌曲才走 1 秒 */
  get position(): number {
    if (!this.playing) return this.startSong;
    const song = this.startSong + scaleDt(Math.max(0, this.ctx.currentTime - this.startCtx), this.rate);
    return Math.min(this.duration, song);
  }

  /**
   * 播放中每格呼叫：走到 B 就跳回 A，並回傳現在的歌曲時間。
   * 練習模式不走這裡（練習自己的時鐘在管位置）。
   */
  poll(): number {
    if (this.playing && this.loopB !== null && this.position >= this.loopB) {
      const dest = this.loopA ?? 0;
      this.jumpToLoop();
      return dest;
    }
    return this.position;
  }

  private jumpToLoop() {
    if (this.reentry || this.loopA === null) return;
    this.reentry = true;
    try {
      void this.play(this.notes, this.duration, this.original, this.loopA);
    } finally {
      this.reentry = false;
    }
  }

  /**
   * 從 from 秒開始播。
   * @param duration 歌曲長度，播到這裡就停
   * @param original 原音；沒有就只播 MIDI
   */
  async play(notes: Note[], duration: number, original: AudioBuffer | null, from: number) {
    this.notes = notes;
    this.duration = duration;
    this.original = original;
    this.stop();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.notes = notes;
    this.duration = duration;
    let start = Math.max(0, Math.min(from, duration));
    // 拖到 B 之後（或變速時人已經在 B 後面）直接從 A 排，避免 schedule 裡再跳一次、計時器排兩份
    if (this.loopA !== null && this.loopB !== null && start >= this.loopB) start = Math.min(this.loopA, duration);
    this.startSong = start;
    this.startCtx = this.ctx.currentTime + 0.05;
    // 從中間開始播：跳過已經結束的音符（後面零星已結束的音符在 schedule 裡略過）
    this.nextIdx = notes.findIndex((n) => n.start + n.duration > this.startSong);
    if (this.nextIdx < 0) this.nextIdx = notes.length;

    if (original && this.startSong < original.duration) {
      const src = this.ctx.createBufferSource();
      src.buffer = original;
      src.connect(this.origBus);
      // 原音維持原速。playbackRate 會連音高一起變，所以變速只作用在 MIDI 音符的排程上。
      src.start(this.startCtx, this.startSong);
      this.origSrc = src;
    }
    this.playing = true;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.startMidi(this.startSong);
  }

  /** 停止播放；at 指定停下後的位置，不給就停在目前位置 */
  stop(at?: number) {
    const pos = at ?? this.position;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.stopMidi();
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

  /** 點琴鍵試音：馬上發一個音，不受「轉譜結果」開關影響，也不會被 stop() 切掉 */
  async noteOn(pitch: number, velocity = 0.7, held = 0.6) {
    this.midiTap(pitch, velocity, held);
    if (this.midiSink && !this.synthOn) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.voice(this.ctx.currentTime + 0.01, pitch, velocity, held, 0, this.master, false);
  }

  /** 實體琴按下一個鍵：用內建音色發聲，直到 liveOff */
  liveOn(pitch: number, velocity: number) {
    // 瀏覽器還沒允許發聲（頁面載入後使用者還沒點過）：不要等，等的時候的音會在 resume 後一次冒出來、而且放不掉
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
      return;
    }
    this.liveOff(pitch);
    const v = this.voice(this.ctx.currentTime, pitch, velocity, LIVE_MAX_SEC, 0, this.master, false);
    if (v) this.live.set(pitch, v);
  }

  /** 實體琴放開一個鍵（或放開延音踏板） */
  liveOff(pitch: number) {
    const v = this.live.get(pitch);
    if (!v) return;
    this.live.delete(pitch);
    const t = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0, t, RELEASE_TAU);
    try {
      v.node.stop(t + RELEASE_TAU * 6);
    } catch {
      /* 已經停了 */
    }
  }

  liveAllOff() {
    for (const p of [...this.live.keys()]) this.liveOff(p);
  }

  private schedule() {
    const pos = this.position;
    if (this.loopB !== null && pos >= this.loopB) {
      this.jumpToLoop();
      return;
    }
    if (pos >= this.duration) {
      this.stop(this.duration);
      this.onEnded?.();
      return;
    }
    // 預排的是牆鐘上的 0.4 秒，換算成歌曲時間要乘上速度；循環的終點不再往後排
    let horizon = pos + scaleDt(LOOKAHEAD_SEC, this.rate);
    if (this.loopB !== null) horizon = Math.min(horizon, this.loopB);
    while (this.nextIdx < this.notes.length && this.notes[this.nextIdx].start < horizon) {
      const n = this.notes[this.nextIdx++];
      const offset = Math.max(0, this.startSong - n.start); // >0：從中間開始播時，這個音已經按下一段時間
      if (offset >= n.duration) continue; // 已經結束的音不補發，否則每次跳轉都會冒出一堆音頭
      const when = this.startCtx + songToWall(Math.max(0, n.start - this.startSong), this.rate);
      // 按住的長度跟著速度拉長；取樣本身仍以音高的速率播，不變調
      this.voice(when, n.pitch, n.velocity, songToWall(n.duration - offset, this.rate), offset, this.synthBus, true);
    }
  }

  /**
   * 發一個音。
   * @param held 還要按住幾秒
   * @param offset 這個音已經按下多久：從取樣的對應位置接著播，不重新起音
   * @param track 是否列入播放中的音（stop() 時一起停掉）
   */
  private voice(
    when: number,
    pitch: number,
    velocity: number,
    held: number,
    offset: number,
    dest: AudioNode,
    track: boolean,
  ): { g: GainNode; node: AudioScheduledSourceNode } | null {
    const g = this.ctx.createGain();
    let node: AudioScheduledSourceNode;
    if (this.piano) {
      const s = nearestSample(this.piano, pitch);
      // 取樣音高校正，不是播放速度。變速在 schedule() 裡把歌曲時間換成牆鐘。
      const rate = 2 ** ((pitch - s.pitch) / 12);
      const at = s.offset + offset * rate;
      if (at >= s.buffer.duration) return null; // 取樣已經衰減完了
      const src = this.ctx.createBufferSource();
      src.buffer = s.buffer;
      src.playbackRate.value = rate;
      // 力度曲線：保留一點底，輕的音才不會整個聽不到
      g.gain.setValueAtTime(0.2 + 0.8 * velocity, when);
      g.gain.setTargetAtTime(0, when + held, RELEASE_TAU);
      src.connect(g);
      src.start(when, at);
      node = src;
    } else {
      // 簡易合成音：三角波 + 快速衰減，只求聽得出音高與節奏
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
      const peak = (0.15 + 0.6 * velocity) * 0.45;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.005);
      g.gain.setTargetAtTime(peak * 0.3, when + 0.01, 0.4);
      g.gain.setTargetAtTime(0, when + Math.max(0.05, held), 0.08);
      osc.connect(g);
      osc.start(when);
      node = osc;
    }
    g.connect(dest);
    node.stop(when + held + RELEASE_TAU * 6);
    if (track) this.voices.add(node);
    node.onended = () => {
      this.voices.delete(node);
      g.disconnect();
    };
    return { g, node };
  }

  dispose() {
    this.stop();
    this.liveAllOff();
    this.master.disconnect();
  }
}
