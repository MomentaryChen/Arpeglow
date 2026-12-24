import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { barStarts } from '@arpeglow/midi-core/sections';
import type { Timing } from '@arpeglow/midi-core/timing';
import { barBounds, barIndexAt, dragEdge, edgeScrollSpeed, moveEdge, rangeToSpan, spanBetween, spanToRange } from './staffLoop.ts';
import { staffViewMessages } from './staffView.messages.ts';

const timing = (over: Partial<Timing> = {}): Timing => ({ tempos: [{ beat: 0, sec: 0, bpm: 120 }], meters: [{ beat: 0, num: 4, den: 4 }], fifths: 0, ...over }) as Timing;
// 120 BPM、4/4：一小節 2 秒；最後一小節只到 7.5 秒
const B = barBounds(timing(), 7.5);

describe('barBounds', () => {
  test('和 barStarts 一樣，最後加上曲子結尾', () => {
    assert.deepEqual(B, [0, 2, 4, 6, 7.5]);
    assert.deepEqual(B.slice(0, -1), barStarts(timing(), 7.5));
  });
  test('中途換拍號、換速度', () => {
    const t = timing({ meters: [{ beat: 0, num: 4, den: 4 }, { beat: 4, num: 3, den: 4 }], tempos: [{ beat: 0, sec: 0, bpm: 120 }, { beat: 4, sec: 2, bpm: 60 }] });
    assert.deepEqual(barBounds(t, 9), [0, 2, 5, 8, 9]);
    assert.deepEqual(spanToRange(barBounds(t, 9), spanBetween(2, 1)), { a: 2, b: 8 });
  });
  test('檔案比譜長：譜上沒有的小節不算，最後一條線還是在小節線上', () => {
    assert.deepEqual(barBounds(timing(), 16.4, 16), [0, 2, 4, 6, 8, 10, 12, 14, 16]);
    assert.deepEqual(barBounds(timing(), 7.5, 8), B);
    assert.deepEqual(barBounds(timing(), 8, 8), [0, 2, 4, 6, 8]);
  });
  test('弱起的第一小節從 0 開始；空的曲子沒有小節', () => {
    assert.deepEqual(barBounds(timing({ tempos: [{ beat: 0, sec: -0.5, bpm: 120 }] }), 3), [0, 1.5, 3]);
    assert.deepEqual(barBounds(timing(), 0), []);
  });
});

describe('貼齊小節', () => {
  test('小節線上算後面那一小節，歌曲外面算最近的', () => {
    assert.deepEqual([-3, 0, 1.99, 2, 5.9, 6, 7.5, 99].map((s) => barIndexAt(B, s)), [0, 0, 0, 1, 2, 3, 3, 3]);
  });
  test('往左往右拖結果一樣；最後一小節到曲子結尾', () => {
    assert.deepEqual(spanToRange(B, spanBetween(0, 1)), { a: 0, b: 4 });
    assert.deepEqual(spanToRange(B, spanBetween(3, 2)), spanToRange(B, spanBetween(2, 3)));
    assert.deepEqual(spanToRange(B, spanBetween(3, 3)), { a: 6, b: 7.5 });
  });
  test('每一種範圍換回小節都不變', () => {
    for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) assert.deepEqual(rangeToSpan(B, spanToRange(B, { first: i, last: j })), { first: i, last: j });
  });
  test('沒貼齊的循環：碰到的小節都算', () => {
    assert.deepEqual(rangeToSpan(B, { a: 2.5, b: 3 }), { first: 1, last: 1 });
    assert.deepEqual(rangeToSpan(B, { a: 1.5, b: 4.2 }), { first: 0, last: 2 });
  });
});

describe('兩頭的把手', () => {
  const s = { first: 1, last: 2 };
  test('一次一小節，不會超過另一頭或歌曲', () => {
    assert.deepEqual(moveEdge(B, s, 'a', 0), { first: 0, last: 2 });
    assert.deepEqual(moveEdge(B, s, 'a', -1), { first: 0, last: 2 });
    assert.deepEqual(moveEdge(B, s, 'a', 3), { first: 2, last: 2 });
    assert.deepEqual(moveEdge(B, s, 'b', 0), { first: 1, last: 1 });
    assert.deepEqual(moveEdge(B, s, 'b', 9), { first: 1, last: 3 });
  });
  test('拖的時候貼到最近的小節線', () => {
    assert.deepEqual(dragEdge(B, s, 'a', 0.9), { first: 0, last: 2 });
    assert.deepEqual(dragEdge(B, s, 'a', 1.1), s);
    assert.deepEqual(dragEdge(B, s, 'b', 4.4), { first: 1, last: 1 });
    assert.deepEqual(dragEdge(B, s, 'b', 7), { first: 1, last: 3 });
    assert.deepEqual(dragEdge(B, s, 'b', -5), { first: 1, last: 1 });
  });
});

test('邊緣捲動：往那一邊拖過才捲，越靠邊越快', () => {
  assert.equal(edgeScrollSpeed(500, 300, 100, 1000), 0);
  assert.equal(edgeScrollSpeed(980, 990, 100, 1000), 0);
  assert.ok(edgeScrollSpeed(960, 300, 100, 1000) > 0);
  assert.ok(edgeScrollSpeed(1010, 300, 100, 1000) > edgeScrollSpeed(960, 300, 100, 1000));
  assert.ok(edgeScrollSpeed(110, 300, 100, 1000) < 0);
  assert.equal(edgeScrollSpeed(110, 105, 100, 1000), 0);
});

test('選到的範圍的文字', () => {
  const { bars } = staffViewMessages.source;
  assert.equal(bars(3, 3), '第 3 小節');
  assert.equal(bars(1, 2), '第 1–2 小節');
});
