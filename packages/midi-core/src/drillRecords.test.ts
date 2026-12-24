import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addResult, BEST_MAX, drillKey, emptyRecords, MISS_ITEMS_MAX, parseRecords, RECENT_MAX, setMisses, type DrillResult } from './drillRecords.ts';

const r = (key: string, score: number, avgMs?: number, at = 1): DrillResult => ({ key, score, at, ...(avgMs === undefined ? {} : { avgMs }) });

describe('小練習的紀錄', () => {
  it('分數高的是最佳；一樣高時比平均時間', () => {
    let rec = emptyRecords();
    const add = (x: DrillResult) => {
      const out = addResult(rec, x);
      rec = out.records;
      return out.newBest;
    };
    assert.equal(add(r('k', 80, 2000)), true);
    assert.equal(add(r('k', 70, 500)), false);
    assert.equal(add(r('k', 80, 1500)), true);
    assert.equal(add(r('k', 80, 1500)), false);
    assert.equal(add(r('k', 95, 4000)), true);
    assert.equal(rec.best.k.score, 95);
    assert.equal(rec.recent.length, 5);
    assert.equal(rec.recent[0].score, 95);
  });
  it('筆數有上限', () => {
    let rec = emptyRecords();
    for (let i = 0; i < 200; i++) rec = addResult(rec, r(`k${i}`, 50, undefined, i)).records;
    assert.equal(rec.recent.length, RECENT_MAX);
    assert.equal(Object.keys(rec.best).length, BEST_MAX);
    assert.ok(rec.best.k199);
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`i${i}`, 1 + (i % 6)]));
    assert.equal(Object.keys(setMisses(rec, 'k', many).misses.k).length, MISS_ITEMS_MAX);
  });
  it('存了再讀回來一樣；壞掉的部分丟掉', () => {
    let rec = addResult(emptyRecords(), r('piano/notes/treble/device', 90, 1200)).records;
    rec = setMisses(rec, 'piano/notes/treble', { 'treble:e/4': 3 });
    assert.deepEqual(parseRecords(JSON.stringify(rec)), rec);
    assert.deepEqual(parseRecords('{oops'), emptyRecords());
    assert.deepEqual(parseRecords(null), emptyRecords());
    assert.deepEqual(parseRecords(JSON.stringify({ best: { a: { score: 900 }, b: r('b', 10) }, recent: [1, r('b', 10)], misses: { x: { y: 'z' } } })), {
      best: { b: r('b', 10) },
      recent: [r('b', 10)],
      misses: { x: {} },
    });
  });
  it('都熟了就把那一級拿掉', () => {
    const rec = setMisses(emptyRecords(), 'k', { a: 1 });
    assert.deepEqual(setMisses(rec, 'k', {}).misses, {});
  });
  it('不同條件分開記', () => {
    assert.equal(drillKey('piano', 'notes', 'bass', 'screen'), 'piano/notes/bass/screen');
    assert.equal(drillKey('guitar', 'tap', 'eighths'), 'guitar/tap/eighths');
  });
});
