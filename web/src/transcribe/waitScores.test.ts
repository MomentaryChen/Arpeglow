import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PracticeStats } from '@arpeglow/midi-core/practice';
import {
  groupWaitScores,
  isFullRun,
  loadWaitScores,
  MAX_WAIT_SCORES,
  saveWaitScore,
  WAIT_SCORES_KEY,
  waitScoreFrom,
  type WaitScore,
} from './waitScores.ts';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const stats = (correct: number, wrong: number, extra: Partial<PracticeStats> = {}): PracticeStats => ({
  startStep: 0,
  totalSteps: 4,
  steps: 4,
  cleanSteps: 4 - Math.min(4, wrong),
  correct,
  wrong,
  accuracy: correct + wrong ? correct / (correct + wrong) : null,
  elapsedMs: 5000,
  misses: [],
  ...extra,
});

const run = (id: string, accuracyCorrect: number, extra: Partial<WaitScore> = {}): WaitScore => ({
  ...waitScoreFrom(id, 'song', 'guitar', 'melody', stats(accuracyCorrect, 4 - accuracyCorrect), 1),
  ...extra,
});

test('記下的等待模式成績讀得回來；同一輪只記一次；一個音都沒彈不記', () => {
  const s = mem();
  assert.equal(saveWaitScore(run('a', 3), s), true);
  assert.equal(saveWaitScore(run('a', 3), s), false);
  assert.equal(saveWaitScore(waitScoreFrom('z', 'song', 'guitar', 'melody', stats(0, 0, { accuracy: null }), 1), s), false);
  const all = loadWaitScores(s);
  assert.equal(all.length, 1);
  assert.equal(all[0].accuracy, 0.75);
  assert.equal(all[0].instrument, 'guitar');
  assert.equal(all[0].method, 'melody');
  assert.equal(all[0].title, undefined);
});

test('曲名去頭尾空白、最多 120 字；空的不記', () => {
  assert.equal(waitScoreFrom('a', 'k', 'ukulele', 'chords', stats(1, 0), 1, '  歌  ').title, '歌');
  assert.equal(waitScoreFrom('a', 'k', 'ukulele', 'chords', stats(1, 0), 1, 'x'.repeat(200)).title?.length, 120);
  assert.equal('title' in waitScoreFrom('a', 'k', 'ukulele', 'chords', stats(1, 0), 1, '   '), false);
});

test('壞掉的資料當沒有；認不得的一筆跳過', () => {
  const s = mem();
  s.setItem(WAIT_SCORES_KEY, '{bad');
  assert.deepEqual(loadWaitScores(s), []);
  s.setItem(WAIT_SCORES_KEY, JSON.stringify({ not: 'array' }));
  assert.deepEqual(loadWaitScores(s), []);
  s.setItem(
    WAIT_SCORES_KEY,
    JSON.stringify([
      { id: 1 },
      null,
      run('piano', 3, { instrument: 'piano' as never }),
      run('no-method', 3, { method: 'both' as never }),
      run('bad-acc', 3, { accuracy: 2 }),
      run('nan', 3, { correct: 'x' as never }),
      run('ok', 3),
      run('null-acc', 3, { accuracy: null }),
    ]),
  );
  assert.deepEqual(loadWaitScores(s).map((r) => r.id), ['ok', 'null-acc']);
  // 沒有 storage（例如隱私模式擋掉）也不會丟錯
  assert.deepEqual(loadWaitScores(null), []);
  assert.equal(saveWaitScore(run('x', 3), null), false);
});

test('上限每一把琴分開算：吉他練再多也不會擠掉烏克麗麗', () => {
  const s = mem();
  saveWaitScore(run('u-old', 2, { instrument: 'ukulele' }), s);
  for (let i = 0; i < MAX_WAIT_SCORES + 3; i++) saveWaitScore(run(`g${i}`, 2), s);
  const all = loadWaitScores(s);
  assert.equal(all.filter((r) => r.instrument === 'guitar').length, MAX_WAIT_SCORES);
  assert.deepEqual(all.filter((r) => r.instrument === 'ukulele').map((r) => r.id), ['u-old']);
  assert.ok(!all.some((r) => ['g0', 'g1', 'g2'].includes(r.id)));
  assert.equal(all.at(-1)?.id, `g${MAX_WAIT_SCORES + 2}`);
});

test('分組：同一首同一練法一組，只看這把琴，最佳正確率、最近一次，最近練過的在前', () => {
  const list = [
    run('m1', 2, { at: 1 }),
    run('m2', 4, { at: 2, title: '小品' }),
    run('m3', 3, { at: 3 }),
    run('c1', 1, { at: 4, method: 'chords' }),
    run('u1', 4, { at: 5, instrument: 'ukulele' }),
  ];
  const groups = groupWaitScores(list, 'guitar');
  assert.deepEqual(groups.map((g) => [g.method, g.count]), [
    ['chords', 1],
    ['melody', 3],
  ]);
  const melody = groups[1];
  assert.equal(melody.best.id, 'm2');
  assert.equal(melody.latest.id, 'm3');
  assert.equal(melody.title, '小品');
  assert.deepEqual(melody.runs.map((r) => r.id), ['m3', 'm2', 'm1']);
  assert.deepEqual(groupWaitScores(list, 'ukulele').map((g) => g.latest.id), ['u1']);
});

test('整首或片段：從第一組練到最後一組才算整首', () => {
  assert.equal(isFullRun({ startStep: 0, steps: 4, totalSteps: 4 }), true);
  assert.equal(isFullRun({ startStep: 2, steps: 2, totalSteps: 4 }), false);
  assert.equal(isFullRun({ startStep: 0, steps: 3, totalSteps: 4 }), false);
});
