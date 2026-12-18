/**
 * 節拍器的嘀嗒。接到播放器的音量上，變速時由呼叫端把拍距拉長，音高不變。
 */
import { scheduleSafeClick } from '../chords/listenClick';

let safeClicks = false;
/**
 * 吉他、烏克麗麗用麥克風練節奏時打開：嘀嗒改用高頻、起音平滑的那一種（chords/listenClick.ts），
 * 從喇叭漏進麥克風時起音偵測聽不到，不會被當成準時刷弦。關掉就回到平常的嘀嗒
 */
export function setSafeClicks(on: boolean) {
  safeClicks = on;
}

/** 小節第一拍高一點、響一點 */
export function scheduleClick(ctx: AudioContext, dest: AudioNode, when: number, accent: boolean): OscillatorNode {
  if (safeClicks) return scheduleSafeClick(ctx, dest, when, accent);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(accent ? 1760 : 880, when);
  const peak = accent ? 0.2 : 0.09;
  g.gain.setValueAtTime(peak, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
  osc.connect(g);
  g.connect(dest);
  osc.start(when);
  osc.stop(when + 0.05);
  osc.onended = () => {
    g.disconnect();
  };
  return osc;
}

export interface BeatMark {
  /** 歌曲時間（秒） */
  songT: number;
  accent: boolean;
}

/**
 * origin 秒是第一拍。回傳歌曲時間 [from, to) 裡要響的拍。
 * from 可以落在兩拍中間，下一拍才響。
 */
export function beatsInRange(from: number, to: number, bpm: number, beatsPerBar: number, origin: number): BeatMark[] {
  if (!(bpm > 0) || !(beatsPerBar >= 1) || to <= from) return [];
  const beat = 60 / bpm;
  const bars = Math.max(1, Math.round(beatsPerBar));
  const startK = Math.ceil((from - origin) / beat - 1e-6);
  const out: BeatMark[] = [];
  for (let k = startK; out.length < 64; k++) {
    const songT = origin + k * beat;
    if (songT >= to - 1e-6) break;
    if (songT < from - 1e-6) continue;
    const slot = ((k % bars) + bars) % bars;
    out.push({ songT, accent: slot === 0 });
  }
  return out;
}

/**
 * 練習進行中的穩定拍點（不跟著等待的播放線跳）。用音訊時鐘預排（約 0.3 秒），不用畫面的計時器當拍距。
 * 停下（或重新對時）時，已經排好、還沒響的嘀嗒收回來，不會跟新的一串疊在一起。
 */
export class SteadyPulse {
  private timer: number | null = null;
  private next = 0;
  private index = 0;
  private ctx: AudioContext | null = null;
  /** 已經排好的嘀嗒（響完自己移掉） */
  private pending = new Map<AudioScheduledSourceNode, number>();

  /** first：第一下的 ctx 時間與它在小節裡是第幾拍（節奏模式對齊樂譜的拍子）；沒給就從現在開始、第一下重音 */
  start(ctx: AudioContext, dest: AudioNode, bpm: number, beatsPerBar: number, rate: number, first: { at: number; index: number } | null = null) {
    this.stop();
    if (!(bpm > 0) || !(rate > 0)) return;
    this.ctx = ctx;
    const interval = 60 / bpm / rate;
    const bars = Math.max(1, Math.round(beatsPerBar));
    this.next = first ? first.at : ctx.currentTime + 0.05;
    this.index = first ? first.index : 0;
    const pump = () => {
      const horizon = ctx.currentTime + 0.3;
      while (this.next < horizon) {
        const osc = scheduleClick(ctx, dest, this.next, this.index % bars === 0);
        this.pending.set(osc, this.next);
        const done = osc.onended;
        osc.onended = (ev) => {
          this.pending.delete(osc);
          if (typeof done === 'function') done.call(osc, ev);
        };
        this.next += interval;
        this.index++;
      }
    };
    pump();
    this.timer = window.setInterval(pump, 80);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    // 還沒響的收回來；正在響的那一下（約 40 ms）讓它響完，不切出爆音
    const now = this.ctx?.currentTime ?? 0;
    for (const [osc, at] of this.pending) {
      if (at <= now) continue;
      try {
        osc.stop();
      } catch {
        /* 已經停了 */
      }
      this.pending.delete(osc);
    }
  }
}

/** 節奏模式的拍點對照：ctx 時間 ctxAt 是歌曲時間 songAt；origin 是第一拍的歌曲時間 */
export interface PulseAlign {
  ctxAt: number;
  songAt: number;
  origin: number;
}

/** from（ctx 時間）之後的第一拍：ctx 時間與它在小節裡是第幾拍 */
export function alignedFirstBeat(from: number, bpm: number, beatsPerBar: number, rate: number, a: PulseAlign): { at: number; index: number } {
  const beat = 60 / bpm;
  const songFrom = a.songAt + (from - a.ctxAt) * rate;
  const k = Math.ceil((songFrom - a.origin) / beat - 1e-6);
  const bars = Math.max(1, Math.round(beatsPerBar));
  return { at: a.ctxAt + (a.origin + k * beat - a.songAt) / rate, index: ((k % bars) + bars) % bars };
}
