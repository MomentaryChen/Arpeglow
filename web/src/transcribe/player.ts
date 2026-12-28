import type { Note } from './engine';
import { MidiOutScheduler, type MidiSink } from '@arpeglow/midi-core/midiOut';
import { alignedFirstBeat, beatsInRange, scheduleClick, SteadyPulse, type PulseAlign } from './metronome';
import { flatGain, toneFilter, touchGain } from '@arpeglow/midi-core/pianoTone';
import { samplePlayback, type PianoSamples } from './piano';
import { pianoRoomInput } from './pianoRoom';
import { pianoSound } from './pianoSound';

const LOOKAHEAD_SEC = 0.4;

const TICK_MS = 100;
/** 送到 MIDI 輸出裝置：更短的預排（送出去就收不回來），見 midiOut.ts */
const MIDI_TICK_MS = 25;
const MIDI_LOOKAHEAD_SEC = 0.1;
/** 放開琴鍵後的衰減時間常數（秒） */
const RELEASE_TAU = 0.12;
/** 實體琴按住不放時，內建音色最多響幾秒（取樣本身依音區 4～14 秒，見 piano.ts 的 sampleTrim） */
const LIVE_MAX_SEC = 30;

/**
 * 試聽用播放器：用鋼琴取樣播 MIDI 音符，也可以同時播原音做比對（只有轉譜結果才有原音）。
 * 取樣還沒載好或載入失敗時，改用簡易合成音。
 * 音符分批排程（每 100 ms 排接下來約 0.4 秒的牆鐘），避免一次建立上千個節點。
 * 變速只拉長歌曲時間，取樣仍用原本的音高播放。原音沒有時間伸縮，只有原速才播。
 * notes 必須依開始時間排序。
 */
export class Player {
  private ctx: AudioContext;
  private master: GainNode;
  /** 所有鋼琴聲（播放、試音、實體琴）：到主輸出，另外送一份去殘響。原音和節拍器不進殘響 */
  private pianoBus: GainNode;
  /** 送去殘響的量，跟著主音量 */
  private roomSend: GainNode;
  private synthBus: GainNode;
  private origBus: GainNode;
  private clickBus: GainNode;
  private timer: number | null = null;
  /** 播放速度。1 是原速；音高不變 */
  private rate = 1;
  /** 主音量，1 是以前的音量 */
  private volume = 1;
  private original: AudioBuffer | null = null;
  /** 試聽時跟著樂譜拍點響；練習進行中改走 pulse */
  private metro: { bpm: number; beatsPerBar: number; origin: number } | null = null;
  private nextClick = 0;
  private pulse = new SteadyPulse();
  private pulsing = false;
  private pulseBpm = 0;
  private pulseBeats = 0;
  private pulseRate = 1;
  private pulseAlign = '';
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
  playing = false;
  /**
   * 跟著外面的時鐘播（節奏模式的伴奏）：時間對照由練習的時鐘決定。播完不呼叫 onEnded（不會自己循環），
   * 改速度時先停下，等練習的時鐘重新對好再由呼叫端 play(…, clock) 接上
   */
  following = false;
  onEnded: (() => void) | null = null;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.synthBus = ctx.createGain();
    this.origBus = ctx.createGain();
    this.clickBus = ctx.createGain();
    this.pianoBus = ctx.createGain();
    this.pianoBus.connect(this.master);
    this.roomSend = ctx.createGain();
    this.pianoBus.connect(this.roomSend).connect(pianoRoomInput(ctx));
    this.synthBus.connect(this.pianoBus);
    this.origBus.connect(this.master);
    this.clickBus.connect(this.master);
  }

  /** 在使用者點擊當下解鎖音訊，節拍器與預備拍才聽得到 */
  unlock() {
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** 主音量 0–1。合成音、原音、節拍器一起變 */
  setVolume(volume: number) {
    const next = Math.min(1, Math.max(0, volume));
    if (next === this.volume) return;
    this.volume = next;
    this.master.gain.setTargetAtTime(next, this.ctx.currentTime, 0.02);
    this.roomSend.gain.setTargetAtTime(next, this.ctx.currentTime, 0.02);
  }

  /**
   * 改變播放速度。正在播的話從目前位置重排，音高不變。
   * 先記住位置再改速度，否則停下時會用新速度去算舊的時間對照。
   */
  setRate(rate: number) {
    if (!(rate > 0) || rate === this.rate) return;
    const pos = this.position;
    const was = this.playing;
    this.rate = rate;
    this.restartPulse();
    if (!was) {
      this.startSong = pos;
      return;
    }
    this.playing = false;
    this.stop(pos);
    // 伴奏：舊的時鐘對照已經不準，等練習的時鐘用新速度重新對好再接上
    if (this.following) return;
    void this.play(this.notes, this.duration, this.original, pos);
  }

  /** 試聽時的節拍器。null 關掉。origin 是第一拍的歌曲時間（秒） */
  setMetronome(opts: { bpm: number; beatsPerBar: number; origin: number } | null) {
    const next = opts && opts.bpm > 0 ? opts : null;
    const same =
      (this.metro === null) === (next === null) &&
      this.metro?.bpm === next?.bpm &&
      this.metro?.beatsPerBar === next?.beatsPerBar &&
      this.metro?.origin === next?.origin;
    if (same) return;
    this.metro = next;
    this.nextClick = this.position;
  }

  /**
   * 跟彈進行中的穩定拍點，不跟著等待的播放線跳。
   * align（節奏模式）：練習時鐘的對照「ctx 時間 ctxAt 是歌曲時間 songAt」，加上第一拍的歌曲時間 origin：
   * 嘀嗒對齊樂譜的拍子（小節第一拍重音）。沒給就從現在開始數（等待模式）。
   */
  startPulse(bpm: number, beatsPerBar: number, align: PulseAlign | null = null) {
    if (!(bpm > 0)) return;
    const key = align ? `${align.ctxAt}:${align.songAt}:${align.origin}` : '';
    // 同一個設定就不重排；換了對照時 SteadyPulse.start 會收回已經排好、還沒響的嘀嗒，不會兩串疊在一起
    if (this.pulsing && this.pulseBpm === bpm && this.pulseBeats === beatsPerBar && this.pulseRate === this.rate && this.pulseAlign === key) return;
    this.pulse.start(this.ctx, this.clickBus, bpm, beatsPerBar, this.rate, align ? alignedFirstBeat(this.ctx.currentTime + 0.05, bpm, beatsPerBar, this.rate, align) : null);
    this.pulsing = true;
    this.pulseBpm = bpm;
    this.pulseBeats = beatsPerBar;
    this.pulseRate = this.rate;
    this.pulseAlign = key;
  }

  stopPulse() {
    if (!this.pulsing) return;
    this.pulse.stop();
    this.pulsing = false;
  }

  private restartPulse() {
    if (!this.pulsing) return;
    this.pulsing = false;
    // 節奏模式（有對照）：舊的對照在新速度下不準，先停（收回還沒響的嘀嗒），等練習的時鐘重新對齊後再呼叫 startPulse。
    // 等待模式：照現在重新數
    if (this.pulseAlign) {
      this.pulse.stop();
      return;
    }
    this.startPulse(this.pulseBpm, this.pulseBeats, null);
  }

  /**
   * 預備拍：先響一個小節，再開始練習。速度沿用目前的播放速度。
   * 回傳預備拍之後的下一拍（小節第一拍）的 ctx 時間：節奏模式把練習的起點對在這一拍上。
   * @param leadSec 提早這麼多秒回傳（節奏模式）：那一拍的嘀嗒要在它響之前排好，
   *   等到那一拍才回傳的話，接手的節拍器排程時那一拍已經過了，第一下嘀嗒就聽不到。
   *   等待模式從回傳的那一刻開始數拍，維持 0。
   */
  async countIn(beats: number, bpm: number, leadSec = 0): Promise<number> {
    const n = Math.max(1, Math.round(beats));
    if (!(bpm > 0)) return this.ctx.currentTime;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const interval = 60 / bpm / this.rate;
    const t0 = this.ctx.currentTime + 0.05;
    for (let i = 0; i < n; i++) this.trackClick(t0 + i * interval, i === 0);
    const lead = Math.min(Math.max(0, leadSec), interval * n);
    await new Promise((resolve) => window.setTimeout(resolve, (interval * n + 0.05 - lead) * 1000));
    return t0 + n * interval;
  }

  private songToCtx(songT: number) {
    return this.startCtx + (songT - this.startSong) / this.rate;
  }

  private trackClick(when: number, accent: boolean) {
    const osc = scheduleClick(this.ctx, this.clickBus, when, accent);
    this.voices.add(osc);
    const release = osc.onended;
    osc.onended = (ev) => {
      this.voices.delete(osc);
      if (typeof release === 'function') release.call(osc, ev);
    };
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
    m.pump(
      this.position + MIDI_LOOKAHEAD_SEC * this.rate,
      (t) => nowPerf + (this.songToCtx(t) - nowCtx) * 1000,
    );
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

  setMix(synth: boolean, original: boolean) {
    this.synthOn = synth;
    const t = this.ctx.currentTime;
    this.synthBus.gain.setTargetAtTime(synth ? 0.8 : 0, t, 0.02);
    this.origBus.gain.setTargetAtTime(original ? 0.8 : 0, t, 0.02);
  }

  /** 目前播放到歌曲的第幾秒 */
  get position(): number {
    if (!this.playing) return this.startSong;
    return Math.min(this.duration, this.startSong + (this.ctx.currentTime - this.startCtx) * this.rate);
  }

  /**
   * 從 from 秒開始播。
   * @param duration 歌曲長度，播到這裡就停
   * @param original 原音；沒有就只播 MIDI
   * @param clock 跟著外面的時鐘播（節奏模式的伴奏）：ctx 時間 ctxAt 是歌曲時間 songAt（from 不用）。
   *   ctxAt 已經過了就沿著同一條對照，從現在之後一點開始，不會把這段時間的音一次補出來
   */
  async play(notes: Note[], duration: number, original: AudioBuffer | null, from: number, clock?: { ctxAt: number; songAt: number }) {
    this.stop();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.notes = notes;
    this.original = original;
    this.duration = duration;
    this.following = !!clock;
    if (clock) {
      const soon = this.ctx.currentTime + 0.05;
      const late = Math.max(0, soon - clock.ctxAt);
      this.startCtx = clock.ctxAt + late;
      this.startSong = Math.max(0, Math.min(clock.songAt + late * this.rate, duration));
    } else {
      this.startSong = Math.max(0, Math.min(from, duration));
      this.startCtx = this.ctx.currentTime + 0.05;
    }
    this.nextClick = this.startSong;
    // 從中間開始播：跳過已經結束的音符（後面零星已結束的音符在 schedule 裡略過）
    this.nextIdx = notes.findIndex((n) => n.start + n.duration > this.startSong);
    if (this.nextIdx < 0) this.nextIdx = notes.length;

    // 原音用播放速率會連音高一起變；變速時只播鋼琴，音高才跟原速一樣
    if (original && !clock && this.rate === 1 && this.startSong < original.duration) {
      const src = this.ctx.createBufferSource();
      src.buffer = original;
      src.connect(this.origBus);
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
    this.voice(this.ctx.currentTime + 0.01, pitch, velocity, held, 0, this.pianoBus, false);
  }

  /** 實體琴按下一個鍵：用內建音色發聲，直到 liveOff */
  liveOn(pitch: number, velocity: number) {
    // 瀏覽器還沒允許發聲（頁面載入後使用者還沒點過）：不要等，等的時候的音會在 resume 後一次冒出來、而且放不掉
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
      return;
    }
    this.liveOff(pitch);
    const v = this.voice(this.ctx.currentTime, pitch, velocity, LIVE_MAX_SEC, 0, this.pianoBus, false);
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
    if (pos >= this.duration) {
      this.stop(this.duration);
      // 伴奏播完由練習的時鐘收尾，不自己循環
      if (!this.following) this.onEnded?.();
      return;
    }
    const horizon = pos + LOOKAHEAD_SEC * this.rate;
    while (this.nextIdx < this.notes.length && this.notes[this.nextIdx].start < horizon) {
      const n = this.notes[this.nextIdx++];
      const offset = Math.max(0, this.startSong - n.start); // >0：從中間開始播時，這個音已經按下一段時間
      if (offset >= n.duration) continue; // 已經結束的音不補發，否則每次跳轉都會冒出一堆音頭
      const when = this.songToCtx(Math.max(n.start, this.startSong));
      // 牆鐘上按住更久，取樣仍用原速，音高不變。取樣的位置要用真實時間：
      // 歌曲時間已經按下 offset 秒，牆鐘上是 offset ÷ rate 秒（×0.5 時是兩倍長），取樣才接得上
      this.voice(when, n.pitch, n.velocity, (n.duration - offset) / this.rate, offset / this.rate, this.synthBus, true);
    }
    const metro = this.metro;
    if (metro) {
      for (const beat of beatsInRange(this.nextClick, horizon, metro.bpm, metro.beatsPerBar, metro.origin)) {
        this.trackClick(this.songToCtx(beat.songT), beat.accent);
        this.nextClick = beat.songT + 1e-4;
      }
    }
  }

  /**
   * 發一個音。
   * @param held 還要按住幾秒
   * @param offset 這個音已經按下多久（真實時間的秒，不是歌曲時間）：從取樣的對應位置接著播，不重新起音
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
    let filter: BiquadFilterNode | null = null;
    if (this.piano) {
      const p = samplePlayback(this.piano, pitch, offset);
      if (!p) return null; // 取樣已經衰減完了
      const { sample: s, rate, at } = p;
      const src = this.ctx.createBufferSource();
      src.buffer = s.buffer;
      src.playbackRate.value = rate;
      const { touch } = pianoSound();
      g.gain.setValueAtTime(touch ? touchGain(velocity) : flatGain(velocity), when);
      g.gain.setTargetAtTime(0, when + held, RELEASE_TAU);
      const tone = touch ? toneFilter(velocity, pitch, this.ctx.sampleRate) : null;
      if (tone) {
        filter = this.ctx.createBiquadFilter();
        filter.type = tone.type;
        filter.frequency.value = tone.frequency;
        if (tone.type === 'lowpass') filter.Q.value = tone.Q;
        else filter.gain.value = tone.gain;
        src.connect(filter).connect(g);
      } else src.connect(g);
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
      node.disconnect();
      filter?.disconnect();
      g.disconnect();
    };
    return { g, node };
  }

  dispose() {
    this.stopPulse();
    this.stop();
    this.liveAllOff();
    this.roomSend.disconnect();
    this.master.disconnect();
  }
}
