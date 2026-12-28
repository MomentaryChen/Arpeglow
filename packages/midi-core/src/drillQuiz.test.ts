import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_ANSWER_MS, MISS_MAX, pickWeighted, QuizDeck, QuizSession, RETURN_AFTER, seededRng, summarizeQuiz } from './drillQuiz.ts';

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}` }));

describe('seededRng / pickWeighted', () => {
  it('同一個種子每次都一樣，值在 0–1', () => {
    const a = seededRng(7);
    const b = seededRng(7);
    for (let i = 0; i < 50; i++) {
      const x = a();
      assert.equal(x, b());
      assert.ok(x >= 0 && x < 1);
    }
  });
  it('權重 0 的不會被挑到；全是 0 時照樣挑得出來', () => {
    const rng = seededRng(1);
    for (let i = 0; i < 100; i++) assert.equal(pickWeighted(['a', 'b'], (x) => (x === 'a' ? 0 : 1), rng), 'b');
    assert.ok(['a', 'b'].includes(pickWeighted(['a', 'b'], () => 0, rng)));
  });
});

describe('QuizDeck', () => {
  it('不會連續兩題一樣', () => {
    const d = new QuizDeck(items(3), seededRng(3));
    let last = '';
    for (let i = 0; i < 200; i++) {
      const x = d.next().id;
      assert.notEqual(x, last);
      last = x;
    }
  });
  it('只有一題時就一直問它', () => {
    const d = new QuizDeck(items(1), seededRng(3));
    assert.equal(d.next().id, 'i0');
    assert.equal(d.next().id, 'i0');
  });
  it('答錯的題最多隔 RETURN_AFTER 題就再出現', () => {
    for (let seed = 0; seed < 40; seed++) {
      const d = new QuizDeck(items(30), seededRng(seed));
      const missed = d.next().id;
      d.record(missed, false);
      const later = Array.from({ length: RETURN_AFTER }, () => {
        const x = d.next().id;
        d.record(x, true);
        return x;
      });
      assert.ok(later.includes(missed), `seed ${seed}`);
      assert.notEqual(later[0], missed);
    }
  });
  it('上次不熟的題這次比較常出現', () => {
    const count = (misses: Record<string, number>) => {
      let n = 0;
      for (let seed = 0; seed < 300; seed++) if (new QuizDeck(items(10), seededRng(seed), misses).next().id === 'i4') n++;
      return n;
    };
    assert.ok(count({ i4: 4 }) > 2 * count({}));
  });
  it('不熟的程度：錯加、對減、有上限，熟了就拿掉', () => {
    const d = new QuizDeck(items(4), seededRng(1));
    for (let i = 0; i < 9; i++) d.record('i1', false);
    assert.deepEqual(d.missMap(), { i1: MISS_MAX });
    for (let i = 0; i < MISS_MAX; i++) d.record('i1', true);
    assert.deepEqual(d.missMap(), {});
  });
});

describe('QuizSession', () => {
  it('答錯只算一次，要按到對的才到下一題', () => {
    const s = new QuizSession(items(5), seededRng(2), 2);
    assert.equal(s.number, 1);
    assert.equal(s.attempt(false, 900), 'wrong');
    assert.equal(s.number, 1);
    assert.equal(s.advance(), false);
    assert.equal(s.attempt(false, 1200), 'again');
    assert.equal(s.attempt(true, 1500), 'fixed');
    assert.equal(s.attempt(true, 1500), null);
    assert.equal(s.advance(), true);
    assert.equal(s.number, 2);
    assert.equal(s.attempt(true, 100), 'right');
    assert.equal(s.advance(), false);
    assert.equal(s.finished, true);
    const sum = s.summary();
    assert.equal(sum.total, 2);
    assert.equal(sum.score, 50);
    assert.equal(sum.avgMs, 500);
    assert.equal(sum.missed.length, 1);
  });
  it('想太久的題只算 MAX_ANSWER_MS', () => {
    const s = new QuizSession(items(5), seededRng(2), 1);
    s.attempt(true, 600_000);
    assert.equal(s.summary().avgMs, MAX_ANSWER_MS);
  });
  it('錯最多次的排前面；沒作答時沒有平均', () => {
    const w = (id: string) => ({ id, correct: false, ms: 1 });
    assert.deepEqual(summarizeQuiz([w('a'), w('b'), w('b')]).missed, [{ id: 'b', times: 2 }, { id: 'a', times: 1 }]);
    assert.equal(summarizeQuiz([]).avgMs, null);
  });
});
