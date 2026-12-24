/**
 * 打拍子的一題：預備拍、節拍器、收使用者拍的時間、交給 RhythmPractice 判定。
 * 時間一律用 AudioContext 的時鐘；按鍵用事件自己的 timeStamp 換算，畫面卡住也不影響判定。
 */
import { median, parseCalibration, PIANO_LATENCY_KEY, PIANO_LATENCY_RANGE, RhythmPractice, type RhythmStats, type RhythmStepResult } from '@arpeglow/midi-core/rhythm';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import { playChuck, playStrum, stopAllStringVoices } from '@arpeglow/midi-core/stringVoice';
import { BEATS_PER_BAR, TAP_PITCH, tapLengthSec, tapSteps, type DrillStroke, type TapInstrument, type TapPattern } from '@arpeglow/midi-core/tapDrill';
import { SteadyPulse } from '../transcribe/metronome';

/** 晚一點點送到的按鍵還來得及配對，之後才判漏掉（跟鋼琴節奏模式一樣） */
const POLL_MARGIN_SEC = 0.03;
/** MIDI 琴一次按好幾個鍵只算一下 */
const CHORD_SEC = 0.03;

/**
 * 拍的時間要扣掉多少（ms）：在鋼琴節奏模式校準過就用那一份（一樣是「聽到嘀嗒 → 手按鍵」），
 * 沒有就用瀏覽器回報的輸出延遲。麥克風的校準（yt2midi.chordLatency）多了收音那一段，這裡不能用。
 */
export function tapLatencyMs(ctx: AudioContext): number {
  try {
    const cal = parseCalibration(localStorage.getItem(PIANO_LATENCY_KEY), PIANO_LATENCY_RANGE);
    if (cal) return cal.ms;
  } catch {
    /* 讀不到就用裝置回報的 */
  }
  const out = Number.isFinite(ctx.outputLatency) ? ctx.outputLatency : 0;
  return Math.round((out + (ctx.baseLatency || 0)) * 1000);
}

/** 事件的 timeStamp（performance.now() 的毫秒）→ AudioContext 的時間（秒） */
function stampToCtx(ctx: AudioContext, stamp: number): number {
  const now = performance.now();
  const ts = stamp > 0 && Math.abs(now - stamp) < 2000 ? stamp : now;
  return ctx.currentTime - (now - ts) / 1000;
}

/** 拍一下的聲音：吉他、烏克麗麗是真的刷一個和弦（或切音），鋼琴是一聲短短的「叩」 */
export function tapSound(ctx: AudioContext, instrument: TapInstrument, stroke: DrillStroke | undefined, open?: readonly number[], when = ctx.currentTime) {
  if (instrument === 'piano') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, when);
    g.gain.setValueAtTime(0.35, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.09);
    osc.connect(g).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.1);
    return;
  }
  if (stroke === 'X') {
    playChuck(ctx, ctx.destination, { instrument, when, velocity: 0.7 });
    return;
  }
  const shape = chordShape(instrument === 'guitar' ? 'G' : 'C', instrument);
  if (shape) playStrum(ctx, ctx.destination, { shape, instrument, direction: stroke === 'U' ? 'up' : 'down', open, when, velocity: 0.5 });
}

export interface TapRunOptions {
  instrument: TapInstrument;
  pattern: TapPattern;
  bpm: number;
  repeats: number;
  open?: readonly number[];
  /** 第幾拍（從預備拍算起，負的是預備拍：-4 … -1，0 是第一小節第一拍） */
  onBeat: (beat: number) => void;
  onResult: (r: RhythmStepResult) => void;
  onDone: (stats: RhythmStats) => void;
}

export class TapRun {
  private readonly pulse = new SteadyPulse();
  private readonly practice: RhythmPractice;
  private readonly latencySec: number;
  private readonly startAt: number;
  private readonly length: number;
  private raf = 0;
  private beat = -Infinity;
  private lastTap = -Infinity;
  private stopped = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly o: TapRunOptions,
  ) {
    const beatSec = 60 / o.bpm;
    this.practice = new RhythmPractice(tapSteps(o.pattern, o.bpm, o.repeats), 'both');
    this.latencySec = tapLatencyMs(ctx) / 1000;
    this.length = tapLengthSec(o.pattern, o.bpm, o.repeats);
    const first = ctx.currentTime + 0.15;
    this.startAt = first + BEATS_PER_BAR * beatSec;
    this.pulse.start(ctx, ctx.destination, o.bpm, BEATS_PER_BAR, 1, { at: first, index: 0 });
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) {
      // 端對端測試用：要拍的每一下在 performance.now() 的哪一毫秒
      (window as unknown as { __tapDrill?: unknown }).__tapDrill = {
        hitsPerf: () => this.practice.steps.map((s) => performance.now() + (this.startAt + s.time + this.latencySec - ctx.currentTime) * 1000),
      };
    }
  }

  private frame = () => {
    if (this.stopped) return;
    const song = this.ctx.currentTime - this.startAt;
    const beat = Math.floor((song * this.o.bpm) / 60);
    // 最後一拍之後的那一下嘀嗒收回來
    if (song > this.length - 0.12) this.pulse.stop();
    if (beat !== this.beat && beat >= -BEATS_PER_BAR && song < this.length) this.o.onBeat((this.beat = beat));
    for (const r of this.practice.poll(song - this.latencySec - POLL_MARGIN_SEC)) this.o.onResult(r);
    // 最後一下晚拍的人還有時間；全部判完就不用等
    if (song > this.length && (this.practice.finished || song > this.length + 0.4 + this.latencySec)) {
      for (const r of this.practice.finish()) this.o.onResult(r);
      this.stop();
      this.o.onDone(this.practice.rhythmStats());
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  /** 使用者拍了一下。回傳 null = 不算（預備拍還早、和弦裡的其他鍵） */
  tap(stamp: number): 'judged' | 'extra' | null {
    if (this.stopped) return null;
    const song = stampToCtx(this.ctx, stamp) - this.latencySec - this.startAt;
    // 跟著預備拍一起拍的不算錯
    if (song < -this.practice.window(0).windowMs / 1000 || Math.abs(song - this.lastTap) < CHORD_SEC) return null;
    this.lastTap = song;
    const idx = this.nearest(song);
    if (this.o.pattern.hits.length) tapSound(this.ctx, this.o.instrument, this.o.pattern.hits[idx % this.o.pattern.hits.length].stroke, this.o.open);
    const r = this.practice.play(TAP_PITCH, song);
    if (r.result) this.o.onResult(r.result);
    return r.kind === 'wrong' ? 'extra' : r.kind === 'ignored' ? null : 'judged';
  }

  private nearest(song: number): number {
    let best = 0;
    this.practice.steps.forEach((s, i) => {
      if (Math.abs(s.time - song) < Math.abs(this.practice.steps[best].time - song)) best = i;
    });
    return best;
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.pulse.stop();
  }
}

/** 先聽一次：節拍器加上這個節奏型，兩小節。回傳停止的函式 */
export function playDemo(ctx: AudioContext, o: Pick<TapRunOptions, 'instrument' | 'pattern' | 'bpm' | 'open'>, onEnd: () => void): () => void {
  const pulse = new SteadyPulse();
  const repeats = 2 / o.pattern.bars;
  const at = ctx.currentTime + 0.15;
  const length = tapLengthSec(o.pattern, o.bpm, repeats);
  pulse.start(ctx, ctx.destination, o.bpm, BEATS_PER_BAR, 1, { at, index: 0 });
  // 一下一下排，不一次全部排下去，按停止時才收得回來
  const timers = tapSteps(o.pattern, o.bpm, repeats).map((s, i) =>
    window.setTimeout(
      () => tapSound(ctx, o.instrument, o.pattern.hits[i % o.pattern.hits.length].stroke, o.open, Math.max(ctx.currentTime, at + s.time)),
      Math.max(0, (at + s.time - ctx.currentTime - 0.1) * 1000),
    ),
  );
  let ended = false;
  const stop = () => {
    if (ended) return;
    ended = true;
    pulse.stop();
    timers.forEach(clearTimeout);
    clearTimeout(end);
    stopAllStringVoices(ctx);
  };
  const end = window.setTimeout(
    () => {
      stop();
      onEnd();
    },
    (at + length - ctx.currentTime - 0.1) * 1000,
  );
  return stop;
}

/** 每一下差多少都差不多、而且偏得多：比較像喇叭或藍牙耳機的延遲，不是手的問題 */
export function looksLikeLatency(deltas: readonly number[]): boolean {
  if (deltas.length < 12) return false;
  const m = median(deltas);
  return m > 60 && median(deltas.map((d) => Math.abs(d - m))) < 25;
}
