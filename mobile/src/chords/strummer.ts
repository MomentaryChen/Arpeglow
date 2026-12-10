/**
 * 跟彈的和弦聲：照刷法把目前的和弦刷出來。跟節拍器一樣用 AudioContext 的時鐘往前預排一小段，
 * 暫停、跳拍、換速度時把還沒響的取消。哪幾下要刷、刷哪個和弦由 playAlong.ts 的 strumHits 與
 * currentEventIndex 決定（跟畫面亮的是同一套），這裡只負責排程與聲部。
 *
 * 手機成本：每一下最多六根弦，每根弦只有兩個節點，同一根弦再撥會先悶掉前一個音，
 * 所以同時響的聲部大約就是一個和弦的弦數。開始前先把整首會用到的音算好（warm）。
 *
 * App 版：從 web/src/chords/strummer.ts 搬過來（純邏輯照抄，音訊型別改成 audio/types.ts 的結構型別）。改動時兩邊一起改。
 */
import type { ChordEvent } from '@arpeglow/midi-core/chordSheet';
import type { StringFret } from '@arpeglow/midi-core/chordShapes';
import type { AudioNodeLike, BufferContextLike, GainNodeLike } from '../audio/types';
import { openStrings, playStrum, stopAllStringVoices, warmStringVoice, type StringInstrumentId, type StringVoiceHandle } from './stringVoice';
import { currentEventIndex, shapePitches, strumHits, timeAtBeat, type Anchor, type Loop, type StrumPattern } from './playAlong';

/**
 * 和弦聲的音量（接在節拍器同一個輸出上）。用 OfflineAudioContext 算過（民謠刷法、100 BPM）：
 * 和弦聲峰值約 0.32、節拍器重音約 0.19，疊在一起約 0.34，不會破音，節拍器的嘀嗒還聽得出來。
 */
export const STRUM_GAIN = 0.6;
/** 每一下的力度：上刷與最後幾根弦會再輕一點，但都還在同一個力度層，預熱一層就夠 */
export const STRUM_VELOCITY = 0.8;
/** 已經晚了這麼多（秒）就不刷了：分頁在背景被節流回來時，不要一口氣補刷一堆 */
const LATE = 0.05;

export interface StrumSong {
  instrument: StringInstrumentId;
  pattern: StrumPattern;
  beatsPerBar: number;
  events: readonly ChordEvent[];
  /** 每個事件要刷的格數（已經加上移調夾）；沒有按法的是 null，那一段不刷 */
  frets: readonly (readonly StringFret[] | null)[];
}

export class ChordStrummer {
  private readonly bus: GainNodeLike;
  private song: StrumSong | null = null;
  /** 下一次從哪個時鐘拍開始問（半開區間的左端） */
  private cursor = 0;
  /** 已經排下去、可能還沒開始響的聲部 */
  private pending: StringVoiceHandle[] = [];
  /** 還沒算好的音高（App 分次算） */
  private toWarm: number[] = [];

  constructor(
    private readonly ctx: BufferContextLike,
    destination: AudioNodeLike,
    gain = STRUM_GAIN,
  ) {
    this.bus = ctx.createGain();
    this.bus.gain.value = gain;
    this.bus.connect(destination);
  }

  /**
   * 換歌、換樂器、換按法或刷法；順便把會用到的音先算好。
   * App：手機的 JS 算一個音比瀏覽器慢很多，所以可以 warm: false，之後用 warmStep() 一次算一個，不卡畫面。
   */
  setSong(song: StrumSong | null, opts: { warm?: boolean } = {}) {
    this.song = song;
    this.toWarm = this.songPitches();
    if (opts.warm ?? true) this.warm();
  }

  private songPitches(): number[] {
    const s = this.song;
    if (!s) return [];
    const open = openStrings(s.instrument);
    const pitches = new Set<number>();
    for (const f of s.frets) if (f) for (const p of shapePitches(open, f)) pitches.add(p);
    return [...pitches];
  }

  /** 把這首會用到的音全部算好放進快取（已經算過的不會再算） */
  warm() {
    const s = this.song;
    if (!s) return;
    warmStringVoice(this.ctx, s.instrument, this.toWarm, { velocities: [STRUM_VELOCITY] });
    this.toWarm = [];
  }

  /** 算一個還沒算的音（已經在快取的很快就過）；全部好了回傳 true */
  warmStep(): boolean {
    const s = this.song;
    const p = this.toWarm.shift();
    if (s && p !== undefined) warmStringVoice(this.ctx, s.instrument, [p], { velocities: [STRUM_VELOCITY] });
    return this.toWarm.length === 0;
  }

  /** 還有幾個音沒算 */
  get warming(): number {
    return this.toWarm.length;
  }

  /** 下一次從時鐘拍 raw 開始排（播放、跳拍、換速度之後） */
  reset(raw: number) {
    this.cursor = raw;
  }

  /** 把時鐘拍 [cursor, horizon 那一拍) 之間要刷的排下去 */
  pump(anchor: Anchor, horizonTime: number, runStart: number, totalBeats: number, loop: Loop | null) {
    const s = this.song;
    const to = anchor.beat + ((horizonTime - anchor.time) * anchor.bpm) / 60;
    if (!(to > this.cursor)) return;
    const from = this.cursor;
    this.cursor = to;
    if (!s) return;
    const now = this.ctx.currentTime;
    for (const hit of strumHits(from, to, runStart, totalBeats, loop, s.pattern, s.beatsPerBar)) {
      const when = timeAtBeat(anchor, hit.raw);
      if (when < now - LATE) continue;
      const i = currentEventIndex(s.events, hit.beat);
      const frets = i >= 0 ? s.frets[i] : null;
      if (!frets) continue;
      const handles = playStrum(this.ctx, this.bus, {
        instrument: s.instrument,
        shape: { frets: frets as StringFret[] },
        direction: hit.dir,
        when: Math.max(when, now),
        velocity: STRUM_VELOCITY,
      });
      this.pending.push(...handles);
    }
    // 已經開始響的交給 stringVoice 自己收（同弦悶音、自然衰減），這裡只留還沒開始的
    this.pending = this.pending.filter((h) => h.when > now);
  }

  /** 取消還沒開始響的（換速度、換按法）；正在響的讓它響完 */
  cancelPending() {
    const now = this.ctx.currentTime;
    for (const h of this.pending) if (h.when > now) h.stop(now);
    this.pending = [];
  }

  /** 全部悶掉（暫停、跳拍、關掉和弦聲、離開頁面） */
  stopAll() {
    this.pending = [];
    stopAllStringVoices(this.ctx);
  }

  dispose() {
    this.stopAll();
    this.song = null;
    try {
      this.bus.disconnect();
    } catch {}
  }
}
