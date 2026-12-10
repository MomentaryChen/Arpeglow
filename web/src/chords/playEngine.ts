/**
 * 跟彈的拍子時鐘、節拍器與和弦聲。拍子由 AudioContext 的時鐘推算（不靠 setInterval 計時，不會越走越偏）；
 * 計時器只負責「往前預排一小段節拍器與刷弦聲音」與畫面更新。沒有 AudioContext 時退回 performance.now()，
 * 一樣能跟彈，只是沒有聲音。換算都在 playAlong.ts，刷弦的排程在 strummer.ts（都有單元測試）。
 */
import { scheduleClick } from '../transcribe/metronome';
import { scheduleSafeClick } from './listenClick';
import { ChordStrummer, type StrumSong } from '@arpeglow/midi-core/strummer';
import { beatAt, clickAccent, clickBeats, phaseAt, reanchor, timeAtBeat, wrapBeat, type Anchor, type Loop, type Phase } from '@arpeglow/midi-core/playAlong';

/** 往前預排多久的節拍器（秒） */
const LOOKAHEAD = 0.12;
/** 按下播放到第一拍的緩衝（秒），讓第一下不會被切掉 */
const START_DELAY = 0.1;

export interface EngineConfig {
  bpm: number;
  totalBeats: number;
  beatsPerBar: number;
  metronome: boolean;
  /** 照刷法刷出目前的和弦 */
  chordSound: boolean;
  loop: Loop | null;
  /** 「聽我彈」開著：節拍器改用麥克風聽不到的高頻嘀嗒（listenClick.ts） */
  safeClick?: boolean;
}

type AudioCtor = typeof AudioContext;

export class PlayEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private strummer: ChordStrummer | null = null;
  private song: StrumSong | null = null;
  private anchor: Anchor | null = null;
  private runStart = 0;
  private countIn = 0;
  private nextClick = 0;
  private scheduled: OscillatorNode[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private raf = 0;
  private cfg: EngineConfig;
  /** 每次播放、暫停、關掉都加一；play() 等音訊啟動回來時，發現變了就放棄 */
  private run = 0;
  private disposed = false;

  constructor(
    cfg: EngineConfig,
    /** 每一畫面呼叫一次（播放中） */
    private onFrame: (phase: Phase) => void,
    /** 彈到最後（沒開重複段落時） */
    private onEnd: () => void,
  ) {
    this.cfg = { ...cfg };
  }

  get playing(): boolean {
    return this.anchor !== null;
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  private async ensureAudio() {
    if (!this.ctx) {
      const Ctor: AudioCtor | undefined =
        typeof window !== 'undefined'
          ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
          : undefined;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
        this.out = this.ctx.createGain();
        this.out.gain.value = 1;
        this.out.connect(this.ctx.destination);
        this.strummer = new ChordStrummer(this.ctx, this.out);
      } catch {
        this.ctx = null;
        this.out = null;
        this.strummer = null;
        return;
      }
    }
    // 沒有 resume 的話 currentTime 可能停著不動
    const ctx = this.ctx;
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {}
    }
    // 等的時候可能被別的呼叫（prime、play、dispose）關掉或換掉了：交給它們
    if (this.ctx !== ctx) return;
    // 還是跑不起來（例如瀏覽器擋自動播放）就退回 performance.now()，至少畫面能跟彈
    if (ctx.state !== 'running') this.closeAudio();
  }

  /** 第一次點頁面時呼叫：先把音訊叫起來（瀏覽器要使用者點過才放聲音），並把和弦的聲音算好 */
  async prime() {
    if (this.disposed || this.ctx) return;
    await this.ensureAudio();
    if (this.disposed) {
      this.closeAudio();
      return;
    }
    if (this.cfg.chordSound) this.strummer?.setSong(this.song);
  }

  /** 從歌曲第 start 拍開始，先數 countIn 拍預備 */
  async play(start: number, countIn: number) {
    this.stopTimers();
    const run = ++this.run;
    await this.ensureAudio();
    // 等音訊啟動的時候使用者按了暫停或離開頁面
    if (run !== this.run || this.disposed) {
      if (this.disposed) this.closeAudio();
      return;
    }
    // 先把整首會用到的音算好（同步運算），再定第一拍的時間，第一下才不會晚
    if (this.cfg.chordSound) this.strummer?.setSong(this.song);
    this.runStart = start;
    this.countIn = countIn;
    this.anchor = { time: this.now() + START_DELAY, beat: start - countIn, bpm: this.cfg.bpm };
    this.nextClick = Math.ceil(start - countIn);
    this.strummer?.reset(start - countIn);
    this.pump();
    this.timer = setInterval(() => this.pump(), 25);
    const frame = () => {
      if (!this.anchor) return;
      this.tick();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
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
    // 跳到的那一拍馬上排，不等下一次計時器（畫面重畫慢的手機上才不會被當成太晚而跳過）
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

  /** 「聽我彈」開關時換嘀嗒的聲音（已經預排、還沒響的也換掉） */
  setSafeClick(on: boolean) {
    if (!!this.cfg.safeClick === on) return;
    this.cfg.safeClick = on;
    // 已經預排的嘀嗒換成新的聲音：舊的方波會被麥克風當成刷弦
    if (this.anchor && this.ctx) {
      this.cancelClicks();
      this.nextClick = Math.ceil(beatAt(this.anchor, this.ctx.currentTime));
      this.pump();
    }
  }

  /** 叫醒音訊並回傳跟彈用的 AudioContext（麥克風要接在同一個時鐘上）；跑不起來時是 null */
  async audioContext(): Promise<AudioContext | null> {
    if (this.disposed) return null;
    await this.ensureAudio();
    return this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  /** 目前的音訊時間（秒）；沒有音訊時是 null */
  audioTime(): number | null {
    return this.ctx ? this.ctx.currentTime : null;
  }

  /**
   * 歌曲第 songBeat 拍（已經過去、或正在這一拍裡）在音訊時鐘上是什麼時候。
   * 重複段落繞回來時算的是這一輪的那一拍。沒在播放或沒有音訊時是 null。
   */
  timeOfSongBeat(songBeat: number): number | null {
    if (!this.anchor || !this.ctx) return null;
    const raw = beatAt(this.anchor, this.ctx.currentTime);
    // 預備拍裡：時鐘拍就是歌曲拍
    if (raw < this.runStart) return timeAtBeat(this.anchor, songBeat);
    const song = wrapBeat(raw, this.cfg.loop);
    return timeAtBeat(this.anchor, raw - (song - songBeat));
  }

  /** 校準用：在這些時間響高頻嘀嗒（沒在播放時才用） */
  scheduleCalibrationClicks(times: readonly { when: number; accent: boolean }[]) {
    if (!this.ctx || !this.out) return;
    for (const c of times) this.scheduled.push(scheduleSafeClick(this.ctx, this.out, c.when, c.accent));
  }

  /** 取消還沒響的嘀嗒（校準中途取消） */
  cancelCalibrationClicks() {
    this.cancelClicks();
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
      return;
    }
    this.strummer?.setSong(this.song);
    this.restrum();
  }

  /** 換了要刷的和弦（移調、移調夾、簡化、樂器）或刷法；播放中從現在接著刷新的 */
  setStrumSong(song: StrumSong | null) {
    this.song = song;
    if (this.cfg.chordSound) this.strummer?.setSong(song);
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

  dispose() {
    this.disposed = true;
    this.pause();
    this.closeAudio();
  }

  private closeAudio() {
    this.strummer?.dispose();
    this.strummer = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.out = null;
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

  private pump() {
    if (!this.anchor || !this.ctx || !this.out) return;
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    const to = beatAt(this.anchor, horizon);
    for (const k of clickBeats(this.nextClick, to)) {
      this.nextClick = k + 1;
      if (!this.cfg.metronome) continue;
      // 歌曲結束之後不響（重複段落時不會結束）
      if (!this.cfg.loop && k >= this.runStart && k >= this.cfg.totalBeats) continue;
      const when = Math.max(timeAtBeat(this.anchor, k), this.ctx.currentTime);
      const accent = clickAccent(k, this.runStart, this.countIn, this.cfg.beatsPerBar, this.cfg.loop);
      this.scheduled.push((this.cfg.safeClick ? scheduleSafeClick : scheduleClick)(this.ctx, this.out, when, accent));
    }
    if (this.scheduled.length > 32) this.scheduled.splice(0, this.scheduled.length - 32);
    if (this.strummer) {
      if (this.cfg.chordSound) this.strummer.pump(this.anchor, horizon, this.runStart, this.cfg.totalBeats, this.cfg.loop);
      // 關著的時候游標也往前走，打開時才不會補刷一堆
      else this.strummer.reset(to);
    }
  }

  private cancelClicks() {
    for (const osc of this.scheduled) {
      try {
        osc.disconnect();
      } catch {}
    }
    this.scheduled = [];
  }

  private stopTimers() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
