import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AudioNodeLike, BufferContextLike } from '../audio/types';
import type { ChordEvent } from '@arpeglow/midi-core/chordSheet';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import { activeStringVoices, soundingStringVoices } from './stringVoice.ts';
import { strumPattern, type Anchor } from './playAlong.ts';
import { ChordStrummer, STRUM_GAIN, type StrumSong } from './strummer.ts';

/** 最小的假 AudioContext（跟 stringVoice.test.ts 同一套）：只記錄排程，不出聲 */
class FakeParam {
  value = 1;
  events: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(['ramp', v, t]);
  }
  setTargetAtTime(v: number, t: number) {
    this.events.push(['target', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', 0, t]);
  }
}
class FakeNode {
  connected: unknown[] = [];
  connect(n: unknown) {
    this.connected.push(n);
    return n;
  }
  disconnect() {
    this.connected = [];
  }
}
class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null;
  startAt: number | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  start(t: number) {
    this.startAt = t;
  }
  stop(t: number) {
    this.stopAt = t;
  }
}
class FakeCtx {
  currentTime = 10;
  sampleRate = 8000;
  sources: FakeSource[] = [];
  gains: (FakeNode & { gain: FakeParam })[] = [];
  buffersMade = 0;
  createBuffer(_ch: number, length: number, rate: number) {
    this.buffersMade++;
    return { duration: length / rate, copyToChannel() {} };
  }
  createBufferSource() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createGain() {
    const g = Object.assign(new FakeNode(), { gain: new FakeParam() });
    this.gains.push(g);
    return g;
  }
}

const ev = (chord: string, startBeat: number, beats: number): ChordEvent => ({ chord, startBeat, beats, line: 0, segment: 0, bar: null, section: null });

/** C 四拍、G 四拍（4/4），吉他 */
function song(patternId = 'down', frets?: StrumSong['frets']): StrumSong {
  const events = [ev('C', 0, 4), ev('G', 4, 4)];
  return {
    instrument: 'guitar',
    pattern: strumPattern(patternId, 4, 4),
    beatsPerBar: 4,
    events,
    frets: frets ?? events.map((e) => chordShape(e.chord, 'guitar')!.frets),
  };
}

function setup(s: StrumSong) {
  const ctx = new FakeCtx();
  const out = new FakeNode();
  const st = new ChordStrummer(ctx as unknown as BufferContextLike, out as unknown as AudioNodeLike);
  st.setSong(s);
  return { ctx, out, st };
}

/** 像引擎的計時器一樣：每 25 ms 往前排 0.12 秒 */
function run(ctx: FakeCtx, st: ChordStrummer, anchor: Anchor, until: number, totalBeats = 8) {
  for (; ctx.currentTime < until; ctx.currentTime += 0.025) st.pump(anchor, ctx.currentTime + 0.12, 0, totalBeats, null);
}

/** 每一下刷弦的開始時間（同一下的弦間隔不到 40 ms） */
function strumStarts(ctx: FakeCtx): { at: number; strings: number }[] {
  const starts = ctx.sources.map((s) => s.startAt!).sort((a, b) => a - b);
  const out: { at: number; strings: number }[] = [];
  for (const t of starts) {
    const last = out[out.length - 1];
    if (last && t - last.at < 0.04) last.strings++;
    else out.push({ at: +t.toFixed(4), strings: 1 });
  }
  return out;
}

describe('ChordStrummer', () => {
  test('音量：自己一個 GainNode 接到輸出', () => {
    const { ctx, out } = setup(song());
    assert.equal(ctx.gains[0].gain.value, STRUM_GAIN);
    assert.deepEqual(ctx.gains[0].connected, [out]);
  });

  test('預熱：開始前就把整首的音算好，刷的時候不再算', () => {
    const { ctx, st } = setup(song());
    // C (x32010) 5 個音 + G (320003) 6 個音，兩個都有的 G3 只算一次 → 10 個
    assert.equal(ctx.buffersMade, 10);
    const anchor: Anchor = { time: 10.1, beat: -4, bpm: 120 };
    st.reset(-4);
    run(ctx, st, anchor, 16);
    assert.equal(ctx.buffersMade, 10);
  });

  test('每拍一下：預備拍不刷，第一拍起每拍刷一次，C 五根弦、G 六根弦，歌曲結束就停', () => {
    const { ctx, st } = setup(song());
    const anchor: Anchor = { time: 10.1, beat: -4, bpm: 120 };
    st.reset(-4);
    run(ctx, st, anchor, 16);
    const strums = strumStarts(ctx);
    // 120 BPM 每拍 0.5 秒；預備 4 拍 = 2 秒，第一拍在 12.1
    assert.deepEqual(
      strums.map((s) => s.at),
      [12.1, 12.6, 13.1, 13.6, 14.1, 14.6, 15.1, 15.6],
    );
    assert.deepEqual(
      strums.map((s) => s.strings),
      [5, 5, 5, 5, 6, 6, 6, 6],
    );
  });

  test('民謠刷法：空格不刷，上刷在半拍', () => {
    const { ctx, st } = setup(song('folk'));
    const anchor: Anchor = { time: 10, beat: 0, bpm: 60 };
    st.reset(0);
    run(ctx, st, anchor, 13.8);
    assert.deepEqual(
      strumStarts(ctx).map((s) => s.at),
      [10, 11, 11.5, 12.5, 13, 13.5],
    );
  });

  test('沒有按法的和弦（null）那一段不刷', () => {
    const { ctx, st } = setup(song('down', [null, chordShape('G', 'guitar')!.frets]));
    st.reset(0);
    run(ctx, st, { time: 10, beat: 0, bpm: 120 }, 14);
    assert.deepEqual(
      strumStarts(ctx).map((s) => s.at),
      [12, 12.5, 13, 13.5],
    );
  });

  test('cancelPending：還沒響的都不會響（stop 在開始之前），已經開始的不動', () => {
    const { ctx, st } = setup(song());
    st.reset(0);
    // 一次排很遠（2 秒，四下）
    st.pump({ time: 10, beat: 0, bpm: 120 }, 12, 0, 8, null);
    ctx.currentTime = 10.02;
    const started = ctx.sources.filter((s) => s.startAt! <= 10.02);
    const future = ctx.sources.filter((s) => s.startAt! > 10.02);
    assert.ok(started.length >= 2);
    assert.ok(future.length > 10);
    const before = started.map((s) => s.stopAt);
    st.cancelPending();
    for (const s of future) {
      assert.ok(s.stopAt !== null, `start ${s.startAt} 沒有停`);
      // 40 ms 之後才要響的：停在開始之前，完全不出聲；馬上要響的：一開始就已經往 0 收（約 15 ms），最多 40 ms 內停
      if (s.startAt! >= 10.06) assert.ok(s.stopAt! < s.startAt!, `stop ${s.stopAt} start ${s.startAt}`);
      else assert.ok(s.stopAt! <= 10.0601, `stop ${s.stopAt} start ${s.startAt}`);
    }
    // 已經在響的弦不受影響
    assert.deepEqual(
      started.map((s) => s.stopAt),
      before,
    );
  });

  test('stopAll：全部悶掉；之後重新從某一拍開始排', () => {
    const { ctx, st } = setup(song());
    st.reset(0);
    run(ctx, st, { time: 10, beat: 0, bpm: 120 }, 11);
    assert.ok(soundingStringVoices(ctx as unknown as BufferContextLike) > 0);
    st.stopAll();
    assert.equal(soundingStringVoices(ctx as unknown as BufferContextLike), 0);
    // 跳到第 4 拍（G）從現在開始
    const before = ctx.sources.length;
    const anchor: Anchor = { time: ctx.currentTime, beat: 4, bpm: 120 };
    st.reset(4);
    st.pump(anchor, ctx.currentTime + 0.12, 4, 8, null);
    assert.equal(ctx.sources.length - before, 6);
  });

  test('分頁被節流很久才回來：已經過去的拍不補刷', () => {
    const { ctx, st } = setup(song());
    st.reset(0);
    ctx.currentTime = 13;
    // 從 10 秒（第 0 拍）一直到現在都沒排過
    st.pump({ time: 10, beat: 0, bpm: 120 }, 13.12, 0, 8, null);
    assert.deepEqual(
      strumStarts(ctx).map((s) => s.at),
      [13],
    );
  });

  test('同一根弦再刷會悶掉前一下，同時響的聲部不會越積越多', () => {
    const { ctx, st } = setup(song('eighths'));
    st.reset(0);
    run(ctx, st, { time: 10, beat: 0, bpm: 160 }, 13);
    assert.ok(soundingStringVoices(ctx as unknown as BufferContextLike) <= 6 * 2);
    assert.ok(activeStringVoices(ctx as unknown as BufferContextLike) > 0);
  });

  test('dispose：悶掉並把輸出斷開', () => {
    const { ctx, st } = setup(song());
    st.dispose();
    assert.deepEqual(ctx.gains[0].connected, []);
  });
});
