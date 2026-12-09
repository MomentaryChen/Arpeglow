/**
 * 預覽播放時把音符送到 MIDI 輸出裝置（實體琴 / 音源）。純邏輯，時鐘與輸出都由呼叫端注入，可在 Node 測試。
 *
 * 不卡音的做法：
 * - 只預先送很短的一段（呼叫端每 ~25 ms 呼叫 pump，horizon ~100 ms），送出去就收不回來的訊息越少越好。
 *   note off 不會提早好幾秒排進裝置，否則拖動進度後，舊的 note off 會把新彈的同一個音切掉。
 * - panic()：停止、暫停、拖動、換裝置時呼叫。有 MIDIOutput.clear() 的瀏覽器先清掉還沒送出的訊息；
 *   接著對每個「送了 note on、還沒送 note off」的音送 note off（note on 排在未來的，note off 排在它之後 1 ms），
 *   最後放開踏板（CC64 = 0）和 all notes off（CC123）。不少數位鋼琴不理會 CC123，所以不能只靠它。
 * - 從音符中間開始播（拖到一半）時，那些音不重新起音，和內建音色的行為一致。
 */
import type { Note } from './note';
import { panicMessages } from './midiDevice';
import { songToWall } from './playback';

export interface MidiSink {
  send(data: number[], timestamp?: number): void;
  clear?: () => void;
}

interface OutEvent {
  /** 歌曲時間（秒） */
  t: number;
  pitch: number;
  /** 0 = note off */
  velocity: number;
}

export class MidiOutScheduler {
  private events: OutEvent[] = [];
  private idx = 0;
  /** start() 的 from：變速時 timestamp 以這個歌曲時間為準，跟內建音色的 startCtx 對齊 */
  private origin = 0;
  /** 送了 note on、還沒送 note off 的音 → note on 的 timestamp（ms） */
  private sounding = new Map<number, number>();

  constructor(
    private sink: MidiSink,
    private channel = 0,
  ) {}

  /** 準備從 from 秒開始播；notes 依開始時間排序 */
  start(notes: Note[], from: number) {
    this.origin = from;
    const ev: OutEvent[] = [];
    for (const n of notes) {
      if (n.start < from) continue; // 已經開始的音不重新起音（也就不需要 note off）
      ev.push({ t: n.start, pitch: n.pitch, velocity: Math.max(1, Math.min(127, Math.round(n.velocity * 127))) });
      ev.push({ t: n.start + n.duration, pitch: n.pitch, velocity: 0 });
    }
    // 同一時間先放開再按下：同音連彈才會重新起音
    ev.sort((a, b) => a.t - b.t || (a.velocity === 0 ? 0 : 1) - (b.velocity === 0 ? 0 : 1));
    this.events = ev;
    this.idx = 0;
  }

  /**
   * 送出歌曲時間 < until 的事件。
   * @param stamp 原速（速度 = 1）時，歌曲時間 → MIDIOutput.send 的 timestamp（performance.now() 的毫秒）。
   *   必須是線性的：歌曲多 1 秒，timestamp 就多 1000。速度不是 1 時，以 start() 的 from 為準，
   *   把離 from 的時間差除以速度（songToWall），跟內建音色同一套，實體琴才不會走音。
   * @param rate 播放速度，見 playback.ts。省略或不是檔位裡的值都當 1。
   */
  pump(until: number, stamp: (songSec: number) => number, rate = 1) {
    const originTs = stamp(this.origin);
    while (this.idx < this.events.length && this.events[this.idx].t < until) {
      const e = this.events[this.idx++];
      const ts = originTs + songToWall(stamp(e.t) - originTs, rate);
      if (e.velocity > 0) {
        this.send([0x90 | this.channel, e.pitch, e.velocity], ts);
        this.sounding.set(e.pitch, ts);
      } else {
        this.send([0x80 | this.channel, e.pitch, 0], ts);
        this.sounding.delete(e.pitch);
      }
    }
  }

  /** 還有沒送出的事件 */
  get pending(): boolean {
    return this.idx < this.events.length;
  }

  /** 全部停下。nowMs = performance.now() */
  panic(nowMs: number) {
    this.idx = this.events.length;
    try {
      this.sink.clear?.();
    } catch {
      /* 不支援 */
    }
    for (const [pitch, ts] of this.sounding) {
      if (ts > nowMs) this.send([0x80 | this.channel, pitch, 0], ts + 1);
    }
    for (const m of panicMessages(this.sounding.keys(), this.channel)) this.send(m);
    this.sounding.clear();
  }

  private send(data: number[], ts?: number) {
    try {
      if (ts === undefined) this.sink.send(data);
      else this.sink.send(data, ts);
    } catch {
      // 裝置剛被拔掉時 send 會丟錯；之後 hub 會通知輸出不見了
    }
  }
}
