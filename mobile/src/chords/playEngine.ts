/**
 * 跟彈的拍子時鐘、節拍器與和弦聲（App 版，從 web/src/chords/playEngine.ts 搬過來）。
 * 拍子由 AudioContext 的時鐘推算（不靠 setInterval 計時，不會越走越偏）；計時器只負責「往前預排一小段
 * 節拍器與刷弦聲音」與畫面更新。沒有 AudioContext 時退回 now()，一樣能跟彈，只是沒有聲音。
 *
 * 跟網頁版不同的地方：
 * - 整個 App 共用一個 AudioContext（鋼琴播放器也用），這裡只接自己的輸出，永遠不關掉它。
 * - 刷弦的音色在手機上算得慢，所以換了和弦之後用計時器一次算一個音（warmStep），不卡畫面。
 * - 時鐘、計時器、畫面更新都可以注入，單元測試不用真的等。
 */
import type { AudioContextLike, BufferContextLike, GainNodeLike, OscillatorLike } from '../audio/types';
import { ChordStrummer, type StrumSong } from '@arpeglow/midi-core/strummer';
import { beatAt, clickAccent, clickBeats, phaseAt, reanchor, timeAtBeat, wrapBeat, type Anchor, type Loop, type Phase } from '@arpeglow/midi-core/playAlong';

/** 往前預排多久的節拍器（秒）；手機的計時器比較不準，比網頁多留一點 */
const LOOKAHEAD = 0.2;
/** 按下播放到第一拍的緩衝（秒），讓第一下不會被切掉 */
const START_DELAY = 0.12;
/** 計時器間隔（毫秒） */
const PUMP_MS = 25;
/** 背景算音的計時器間隔（毫秒） */
const WARM_MS = 30;

export type ChordAudioContext = AudioContextLike & BufferContextLike;

export interface EngineConfig {
  bpm: number;
  totalBeats: number;
  beatsPerBar: number;
  metronome: boolean;
  /** 照刷法刷出目前的和弦 */
  chordSound: boolean;
  loop: Loop | null;
}

export interface EngineDeps {
  /** 音訊；拿不到（或測試不要聲音）時回 null */
  ctx: () => ChordAudioContext | null;
  /** 沒有音訊時的時鐘（秒） */
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
  requestFrame?: (fn: () => void) => unknown;
  cancelFrame?: (id: unknown) => void;
}

/** 節拍器的嘀嗒：小節第一拍高一點、響一點（AudioParamLike 沒有指數斜坡，用 setTarget 收掉） */
export function scheduleClick(ctx: AudioContextLike, dest: GainNodeLike, when: number, accent: boolean): OscillatorLike {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(accent ? 1760 : 880, when);
  const peak = accent ? 0.2 : 0.09;
  g.gain.value = 0;
  g.gain.setValueAtTime(peak, when);
  g.gain.setTargetAtTime(0, when + 0.005, 0.01);
  osc.connect(g);
  g.connect(dest);
  osc.start(when);
  osc.stop(when + 0.06);
  osc.onended = () => {
    try {
      g.disconnect();
    } catch {}
  };
  return osc;
}

export class PlayEngine {
  private ctx: ChordAudioContext | null = null;
  private out: GainNodeLike | null = null;
  private strummer: ChordStrummer | null = null;
  private song: StrumSong | null = null;
  private anchor: Anchor | null = null;
  private runStart = 0;
  private countIn = 0;
  private nextClick = 0;
  private scheduled: OscillatorLike[] = [];
  private timer: unknown = null;
  private warmTimer: unknown = null;
  /** 背景算音：下一個音最早什麼時候算（now0 的秒數） */
  private warmAt = 0;
  /** 背景算音：目前看過最慢的一個音花了幾秒 */
  private warmCost = 0;
  private frame: unknown = null;
  private cfg: EngineConfig;
  /** 每次播放、暫停、關掉都加一；play() 等音訊啟動回來時，發現變了就放棄 */
  private run = 0;
  private disposed = false;
  private readonly now0: () => number;
  private readonly setI: (fn: () => void, ms: number) => unknown;
  private readonly clearI: (id: unknown) => void;
  private readonly reqF: (fn: () => void) => unknown;
  private readonly cancelF: (id: unknown) => void;

  constructor(
    cfg: EngineConfig,
    /** 每一畫面呼叫一次（播放中） */
    private onFrame: (phase: Phase) => void,
    /** 彈到最後（沒開重複段落時） */
    private onEnd: () => void,
    private readonly deps: EngineDeps,
  ) {
    this.cfg = { ...cfg };
    this.now0 = deps.now ?? (() => Date.now() / 1000);
    this.setI = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
    this.clearI = deps.clearInterval ?? ((id) => clearInterval(id as ReturnType<typeof setInterval>));
    this.reqF = deps.requestFrame ?? ((fn) => requestAnimationFrame(fn));
    this.cancelF = deps.cancelFrame ?? ((id) => cancelAnimationFrame(id as number));
  }

  get playing(): boolean {
    return this.anchor !== null;
  }

  /** 和弦聲還有幾個音沒算好（0 = 都好了） */
  get warming(): number {
    return this.strummer?.warming ?? 0;
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : this.now0();
  }

  private ensureCtx() {
    if (this.ctx || this.disposed) return;
    try {
      const ctx = this.deps.ctx();
      if (!ctx) return;
      this.ctx = ctx;
      this.out = ctx.createGain();
      this.out.gain.value = 1;
      this.out.connect(ctx.destination);
      this.strummer = new ChordStrummer(ctx, this.out);
      this.strummer.setSong(this.cfg.chordSound ? this.song : null, { warm: false });
    } catch (e) {
      console.warn('[chord-play] audio unavailable', e);
      this.ctx = null;
      this.out = null;
      this.strummer = null;
    }
  }

  private async resume() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running') return;
    try {
      await ctx.resume();
    } catch {}
  }

  /** 打開頁面時呼叫：接上音訊，開始在背景把和弦的聲音算好 */
  prime() {
    if (this.disposed) return;
    this.ensureCtx();
    this.startWarm();
  }

  /** 從歌曲第 start 拍開始，先數 countIn 拍預備 */
  async play(start: number, countIn: number) {
    this.stopTimers();
    const run = ++this.run;
    this.ensureCtx();
    this.startWarm();
    await this.resume();
    // 等音訊啟動的時候使用者按了暫停或離開頁面
    if (run !== this.run || this.disposed) return;
    this.runStart = start;
    this.countIn = countIn;
    this.anchor = { time: this.now() + START_DELAY, beat: start - countIn, bpm: this.cfg.bpm };
    this.nextClick = Math.ceil(start - countIn);
    this.strummer?.reset(start - countIn);
    this.pump();
    this.timer = this.setI(() => this.pump(), PUMP_MS);
    const frame = () => {
      if (!this.anchor) return;
      this.tick();
      this.frame = this.reqF(frame);
    };
    this.frame = this.reqF(frame);
    this.tick();
  }

  /** 暫停，回傳停在歌曲第幾拍（預備拍中暫停就是 runStart） */
  pause(): number {
    return this.halt(true);
  }

  /** choke：正在響的弦也悶掉（使用者按暫停）；彈到最後自然結束時讓最後一個和弦響完 */
  private halt(choke: boolean): number {
    this.run++;
    const pos = this.position();
    this.stopTimers();
    this.cancelClicks();
    if (choke) this.strummer?.stopAll();
    else this.strummer?.cancelPending();
    this.anchor = null;
    // 停在哪裡就記在哪裡，下次播放從這裡接著（網頁版停下後 position() 回到這次開始的那一拍）
    this.runStart = pos;
    this.countIn = 0;
    return pos;
  }

  /** 目前的歌曲拍（預備拍中是 runStart） */
  position(): number {
    if (!this.anchor) return this.runStart;
    const raw = beatAt(this.anchor, this.now());
    if (raw < this.runStart) return this.runStart;
    return wrapBeat(raw, this.cfg.loop);
  }

  /** 播放中跳到第 beat 拍，不再數預備拍 */
  seek(beat: number) {
    if (!this.anchor) {
      this.runStart = beat;
      return;
    }
    this.cancelClicks();
    this.strummer?.stopAll();
    const t = this.now();
    this.anchor = { time: t, beat, bpm: this.cfg.bpm };
    this.runStart = beat;
    this.countIn = 0;
    this.nextClick = Math.ceil(beat);
    this.strummer?.reset(beat);
    this.tick();
    this.pump();
  }

  setBpm(bpm: number) {
    if (bpm === this.cfg.bpm) return;
    this.cfg.bpm = bpm;
    if (!this.anchor) return;
    const t = this.now();
    this.anchor = reanchor(this.anchor, t, bpm);
    this.cancelClicks();
    this.nextClick = Math.ceil(beatAt(this.anchor, t));
    this.restrum();
  }

  /** 換重複段落：先把目前位置折回舊段落裡，接著從同一個位置繼續 */
  setLoop(loop: Loop | null) {
    if (this.anchor) {
      const t = this.now();
      const raw = beatAt(this.anchor, t);
      if (raw >= this.runStart) {
        const pos = wrapBeat(raw, this.cfg.loop);
        this.anchor = { time: t, beat: pos, bpm: this.cfg.bpm };
        this.runStart = Math.min(this.runStart, pos);
        this.cancelClicks();
        this.nextClick = Math.ceil(pos);
        this.restrum();
      }
    }
    this.cfg.loop = loop;
  }

  setMetronome(on: boolean) {
    this.cfg.metronome = on;
    if (!on) this.cancelClicks();
  }

  setChordSound(on: boolean) {
    if (on === this.cfg.chordSound) return;
    this.cfg.chordSound = on;
    if (!on) {
      this.strummer?.stopAll();
      this.strummer?.setSong(null, { warm: false });
      return;
    }
    this.strummer?.setSong(this.song, { warm: false });
    this.startWarm();
    this.restrum();
  }

  /** 換了要刷的和弦（移調、移調夾、簡化、樂器）或刷法；播放中從現在接著刷新的 */
  setStrumSong(song: StrumSong | null) {
    this.song = song;
    if (this.cfg.chordSound) {
      this.strummer?.setSong(song, { warm: false });
      this.startWarm();
    }
    this.restrum();
  }

  /** 取消還沒響的刷弦，從現在的時鐘拍重新排（正在響的弦不悶掉） */
  private restrum() {
    if (!this.strummer) return;
    this.strummer.cancelPending();
    if (this.anchor) this.strummer.reset(beatAt(this.anchor, this.now()));
  }

  setSheet(totalBeats: number, beatsPerBar: number) {
    this.cfg.totalBeats = totalBeats;
    this.cfg.beatsPerBar = beatsPerBar;
  }

  /** 元件掛上時呼叫（React 開發模式會先卸下再掛上一次，dispose 之後要能再用） */
  attach() {
    this.disposed = false;
  }

  /** 離開頁面：停下來、拔掉自己的輸出（共用的 AudioContext 不關） */
  dispose() {
    this.pause();
    this.disposed = true;
    this.stopWarm();
    this.strummer?.dispose();
    this.strummer = null;
    try {
      this.out?.disconnect();
    } catch {}
    this.out = null;
    this.ctx = null;
  }

  /** 背景一次算一個音；播放中 pump 也會順手算 */
  private startWarm() {
    if (this.warmTimer !== null || !this.strummer || !this.strummer.warming) return;
    this.warmAt = 0;
    this.warmTimer = this.setI(() => {
      const t0 = this.now0();
      if (t0 < this.warmAt) return;
      // 算一個音會卡住 JS（手機上 0.1–0.5 秒，比 LOOKAHEAD 長）：播放中先把這段時間的節拍器排好，嘀嗒才不會晚到
      this.pump(LOOKAHEAD + this.warmCost * 1.5);
      const done = !this.strummer || this.strummer.warmStep();
      const t1 = this.now0();
      const cost = Math.max(0, t1 - t0);
      this.warmCost = Math.max(this.warmCost, cost);
      // 算完休息跟這個音一樣久：中間讓觸控（例如按播放）與畫面有機會跑，不要一個接一個算到全部算完
      this.warmAt = t1 + cost;
      if (done) this.stopWarm();
    }, WARM_MS);
  }

  private stopWarm() {
    if (this.warmTimer !== null) this.clearI(this.warmTimer);
    this.warmTimer = null;
  }

  private tick() {
    if (!this.anchor) return;
    const raw = Math.max(beatAt(this.anchor, this.now()), this.runStart - this.countIn);
    const phase = phaseAt(raw, this.runStart, this.cfg.totalBeats, this.cfg.loop);
    if (phase.kind === 'end') {
      this.halt(false);
      this.runStart = 0;
      this.onEnd();
      return;
    }
    this.onFrame(phase);
  }

  /** lookahead：節拍器往前排多久（秒）；背景算音之前會排得比平常遠 */
  private pump(lookahead = LOOKAHEAD) {
    if (!this.anchor) return;
    // 沒有音訊時沒有東西要排，但畫面的時鐘還是要走（由 frame 負責）
    if (!this.ctx || !this.out) return;
    const horizon = this.ctx.currentTime + lookahead;
    const to = beatAt(this.anchor, horizon);
    for (const k of clickBeats(this.nextClick, to)) {
      this.nextClick = k + 1;
      if (!this.cfg.metronome) continue;
      // 歌曲結束之後不響（重複段落時不會結束）
      if (!this.cfg.loop && k >= this.runStart && k >= this.cfg.totalBeats) continue;
      const when = Math.max(timeAtBeat(this.anchor, k), this.ctx.currentTime);
      const accent = clickAccent(k, this.runStart, this.countIn, this.cfg.beatsPerBar, this.cfg.loop);
      this.scheduled.push(scheduleClick(this.ctx, this.out, when, accent));
    }
    if (this.scheduled.length > 32) this.scheduled.splice(0, this.scheduled.length - 32);
    if (this.strummer) {
      // 刷弦照平常的距離排（節拍器多排的那一段不算），算好之後馬上接著刷
      const strumHorizon = this.ctx.currentTime + LOOKAHEAD;
      // 和弦聲還在背景準備時先不刷（不在這裡同步算音，免得卡住節拍器）；關著的時候游標也往前走，打開時才不會補刷一堆
      if (this.cfg.chordSound && this.strummer.warming === 0) this.strummer.pump(this.anchor, strumHorizon, this.runStart, this.cfg.totalBeats, this.cfg.loop);
      else this.strummer.reset(beatAt(this.anchor, strumHorizon));
    }
  }

  private cancelClicks() {
    const now = this.ctx?.currentTime ?? 0;
    for (const osc of this.scheduled) {
      // 還沒響的嘀嗒直接取消
      try {
        osc.stop(now);
      } catch {}
      try {
        osc.disconnect();
      } catch {}
    }
    this.scheduled = [];
  }

  private stopTimers() {
    if (this.timer !== null) this.clearI(this.timer);
    this.timer = null;
    if (this.frame !== null) this.cancelF(this.frame);
    this.frame = null;
  }
}
