import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice, type Hand } from './practice.ts';
import { RhythmPractice } from './rhythm.ts';
import { dynamicsOfTake, scoreHasDynamics, type DynamicsDetail, type DynamicsReport } from './dynamics.ts';
import { TakeRecorder } from './takeCompare.ts';

const S = 's1';
const BARS = 8;
/** 一小節 2 秒 */
const bars = Array.from({ length: BARS + 1 }, (_, i) => i * 2);

type Vel = (bar: number, beat: number, hand: 'left' | 'right') => number;
/** 8 小節：右手每拍一個音，左手每兩拍一個音（分軌寫明左右手）。力度 1–127 */
function song(vel: Vel, barCount = BARS): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < barCount; bar++)
    for (let beat = 0; beat < 4; beat++) {
      const start = bar * 2 + beat * 0.5;
      if (beat % 2 === 0) out.push({ pitch: 43 + beat, start, duration: 0.9, velocity: vel(bar, beat, 'left') / 127, hand: 'left' });
      out.push({ pitch: 67 + ((bar + beat) % 5), start, duration: 0.4, velocity: vel(bar, beat, 'right') / 127, hand: 'right' });
    }
  return out;
}

/** 照曲子全部彈對，力度照 vel */
function play(notes: Note[], vel: Vel, o: { mode?: 'wait' | 'rhythm'; hand?: Hand; touch?: boolean; guessed?: boolean; wrong?: number } = {}): DynamicsReport | null {
  const hand = o.hand ?? 'both';
  const steps = buildSteps(notes, hand);
  const p = o.mode === 'rhythm' ? new RhythmPractice(steps, hand, notes, 'standard', 1) : new Practice(steps, hand, notes);
  p.seek(0);
  const r = new TakeRecorder();
  const press = (pitch: number, at: number, v: number) => {
    const kind = p instanceof RhythmPractice ? p.play(pitch, at).kind : p.press(pitch, at * 1000);
    r.press(S, pitch, at, v / 127, kind, at * 1000, 1, o.touch ?? true);
  };
  for (const n of notes) {
    if (!p.plays(n)) continue;
    if (o.wrong) press(100, n.start, o.wrong);
    press(n.pitch, n.start, vel(Math.floor(n.start / 2), Math.round((n.start % 2) * 2), n.hand!));
  }
  assert.ok(p.finished);
  return dynamicsOfTake(p, notes, r.take(S), { bars, guessed: o.guessed });
}
function ok(r: DynamicsReport | null): DynamicsDetail {
  assert.equal(r?.kind, 'ok');
  return r as DynamicsDetail;
}
const flat: Vel = () => 80;
/** 看起來亂、但每次都一樣的 ±amp */
const wobble = (amp: number, bar: number, beat: number) => Math.round(Math.sin((bar * 4 + beat) * 2.3) * amp);

describe('檔案有沒有寫強弱', () => {
  const as = (v: Vel) => song(v).map((n) => ({ hand: n.hand!, velocity: Math.round(n.velocity * 127) }));
  test('全部一樣、一隻手一個值、只有一點點隨機、只有零星幾個重音：都算平的', () => {
    for (const v of [64, 80, 100, 127]) assert.equal(scoreHasDynamics(as(() => v)), false);
    assert.equal(scoreHasDynamics(as((_b, _t, h) => (h === 'left' ? 60 : 100))), false);
    assert.equal(scoreHasDynamics(as((b, t) => 80 + wobble(5, b, t))), false);
    assert.equal(scoreHasDynamics(as((b, t) => (b === 3 && t === 0 ? 120 : 80))), false);
  });
  test('漸強、一段弱一段強：有', () => {
    assert.equal(scoreHasDynamics(as((b, t) => 40 + (b * 4 + t) * 2)), true);
    assert.equal(scoreHasDynamics(as((b) => (b < 4 ? 50 : 90))), true);
  });
  test('音太少就當沒有', () => {
    assert.equal(scoreHasDynamics(as((b) => 40 + b * 10).slice(0, 8)), false);
  });
});

for (const mode of ['wait', 'rhythm'] as const)
  describe(`力度回饋（${mode}）`, () => {
    test('平的檔案：不跟檔案比，只說平均度和兩手', () => {
      const r = ok(play(song(flat), (b, t, h) => (h === 'left' ? 58 : 76) + wobble(3, b, t), { mode }));
      assert.equal(r.compared, false);
      assert.equal(r.overall, null);
      assert.deepEqual(r.evenness.map((e) => [e.hand, e.verdict]), [['right', 'even'], ['left', 'even']]);
      assert.equal(r.balance?.verdict, 'right');
      assert.equal(r.balance?.score, null);
      assert.deepEqual(r.spots, []);
      assert.equal(r.notes.length, 48);
    });

    test('琴每個音都送同一個力度：說琴沒有回報，不說彈得平均', () => {
      assert.deepEqual(play(song(flat), () => 64, { mode }), { kind: 'fixed', velocity: 64 });
    });

    test('左手太大聲', () => {
      const r = ok(play(song(flat), (b, t, h) => (h === 'left' ? 100 : 70) + wobble(2, b, t), { mode }));
      assert.equal(r.balance?.verdict, 'left');
      assert.ok(Math.abs(r.balance!.diff + 30) <= 3);
    });

    test('曲子漸強：照著彈是差不多、平均、沒有特別的地方', () => {
      const cresc: Vel = (b, t) => 40 + (b * 4 + t) * 2;
      const r = ok(play(song(cresc), (b, t, h) => cresc(b, t, h) + 6 + wobble(2, b, t), { mode }));
      assert.equal(r.compared, true);
      assert.equal(r.overall?.verdict, 'same');
      assert.ok(r.evenness.every((e) => e.verdict === 'even'));
      assert.ok(Math.abs(r.balance!.score!) <= 2);
      assert.deepEqual(r.spots, []);
    });

    test('曲子漸強但彈得一樣大聲：開頭比原曲大聲、結尾比原曲小聲', () => {
      const r = ok(play(song((b, t) => 40 + (b * 4 + t) * 2), (b, t) => 72 + wobble(2, b, t), { mode }));
      assert.equal(r.overall?.verdict, 'same');
      assert.ok(r.evenness.every((e) => e.verdict === 'even'));
      assert.equal(r.spots.length, 2);
      assert.equal(r.spots[0].bars[0], 1);
      assert.ok(r.spots[0].diff > 0);
      assert.equal(r.spots[1].bars[1], BARS);
      assert.ok(r.spots[1].diff < 0);
    });
  });

describe('力度回饋：細節', () => {
  const swell: Vel = (b) => (b < 4 ? 50 : 80);

  test('整體比原曲大聲、小聲', () => {
    assert.equal(ok(play(song(swell), (b, t, h) => swell(b, t, h) + 25 + wobble(2, b, t))).overall?.verdict, 'louder');
    assert.equal(ok(play(song(swell), (b, t, h) => swell(b, t, h) - 25 + wobble(2, b, t))).overall?.verdict, 'softer');
  });

  test('轉譜的力度是估的：不比', () => {
    const r = ok(play(song(swell), (b, t, h) => swell(b, t, h) + wobble(2, b, t), { guessed: true }));
    assert.equal(r.compared, false);
    assert.equal(r.overall, null);
  });

  test('平的檔案自己彈漸強：不算不平均', () => {
    const r = ok(play(song(flat), (b, t) => 40 + (b * 4 + t) * 2));
    assert.ok(r.evenness.every((e) => e.verdict === 'even'));
  });

  test('一下大一下小是忽大忽小；中間的算還算平均', () => {
    assert.equal(ok(play(song(flat), (_b, t) => (t % 2 ? 60 : 95))).evenness[0].verdict, 'uneven');
    assert.equal(ok(play(song(flat), (b, t) => 80 + wobble(12, b, t))).evenness[0].verdict, 'fair');
  });

  test('照原曲的重音彈不算不平均', () => {
    const accents: Vel = (_b, t) => (t % 2 ? 60 : 95);
    assert.equal(ok(play(song(accents), (b, t, h) => accents(b, t, h) + wobble(2, b, t))).evenness[0].verdict, 'even');
  });

  test('平的檔案有兩小節特別大聲：相鄰的併成一處，時間對得上', () => {
    const r = ok(play(song(flat), (b, t) => (b === 2 || b === 3 ? 105 : 70) + wobble(2, b, t)));
    assert.deepEqual(r.spots.map((s) => [s.bars, s.start, s.end]), [[[3, 4], 4, 8]]);
    assert.ok(r.spots[0].diff >= 30);
  });

  test('一個音特別大聲不會讓整個小節被挑出來', () => {
    assert.deepEqual(ok(play(song(flat), (b, t, h) => (b === 2 && t === 1 && h === 'right' ? 127 : 70 + wobble(2, b, t)))).spots, []);
  });

  test('只練一隻手：只說那隻手，不比兩手', () => {
    const r = ok(play(song(flat), (b, t) => 70 + wobble(3, b, t), { hand: 'right' }));
    assert.deepEqual(r.evenness.map((e) => e.hand), ['right']);
    assert.equal(r.balance, null);
    assert.equal(r.notes.length, 32);
  });

  test('錯音不算進力度', () => {
    const r = ok(play(song(flat), (b, t) => 60 + wobble(3, b, t), { wrong: 127 }));
    assert.equal(r.notes.length, 48);
    assert.ok(r.level < 65);
    assert.deepEqual(r.spots, []);
  });

  test('音很少：什麼都不說，力度都一樣也不說琴有問題', () => {
    const short = song(flat, 1);
    assert.equal(play(short, (b, t) => 60 + t * 10), null);
    assert.equal(play(short, () => 64), null);
  });

  test('剛好夠長但小節不夠：說整體，不說哪一小節', () => {
    const r = ok(play(song(flat, 3), (b, t) => (b === 1 ? 110 : 60) + wobble(2, b, t)));
    assert.deepEqual(r.spots, []);
    assert.deepEqual(r.evenness.map((e) => e.hand), ['right']);
    assert.equal(r.balance, null);
  });

  test('螢幕鍵盤、麥克風的音沒有力度：不顯示', () => {
    assert.equal(play(song(flat), (b, t) => 70 + wobble(9, b, t), { touch: false }), null);
  });
});

describe('TakeRecorder 的 touch', () => {
  test('有一個音不是琴送來的就是 false；換一輪重來', () => {
    const r = new TakeRecorder();
    r.press(S, 60, 0, 0.5, 'step', 0);
    assert.equal(r.take(S).touch, true);
    r.press(S, 62, 1, 0.7, 'ignored', 1, 1, false);
    r.press(S, 64, 2, 0.5, 'step', 2);
    assert.equal(r.take(S).touch, false);
    r.press('s2', 60, 0, 0.5, 'step', 3);
    assert.equal(r.take('s2').touch, true);
  });
});
