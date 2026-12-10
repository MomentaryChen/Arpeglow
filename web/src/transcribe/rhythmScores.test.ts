import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestRate, loadRhythmScores, MAX_RHYTHM_SCORES, RHYTHM_SCORES_KEY, saveRhythmScore, type RhythmScore } from './rhythmScores.ts';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const score = (id: string, onTime: number, extra: Partial<RhythmScore> = {}): RhythmScore => ({
  id,
  songKey: 'song',
  hand: 'right',
  rate: 1,
  at: 1,
  judged: 4,
  onTime,
  early: 0,
  late: 4 - onTime,
  missed: 0,
  wrong: 0,
  meanOffsetMs: 10,
  ...extra,
});

test('記下的節奏成績讀得回來；同一輪只記一次；回傳之前同一首同一隻手的紀錄', () => {
  const s = mem();
  assert.deepEqual(saveRhythmScore(score('a', 2), s), []);
  assert.deepEqual(saveRhythmScore(score('a', 2), s).length, 0);
  saveRhythmScore(score('other', 4, { songKey: 'x' }), s);
  const before = saveRhythmScore(score('b', 3), s);
  assert.deepEqual(before.map((r) => r.id), ['a']);
  assert.equal(loadRhythmScores(s).length, 3);
  assert.equal(bestRate(loadRhythmScores(s).filter((r) => r.songKey === 'song')), 0.75);
});

test('一組都沒判不記；壞掉的資料當沒有；最多留 100 筆', () => {
  const s = mem();
  saveRhythmScore(score('z', 0, { judged: 0 }), s);
  assert.equal(loadRhythmScores(s).length, 0);
  s.setItem(RHYTHM_SCORES_KEY, '{bad');
  assert.deepEqual(loadRhythmScores(s), []);
  s.setItem(RHYTHM_SCORES_KEY, JSON.stringify([{ id: 1 }, score('ok', 1)]));
  assert.deepEqual(loadRhythmScores(s).map((r) => r.id), ['ok']);
  for (let i = 0; i < MAX_RHYTHM_SCORES + 5; i++) saveRhythmScore(score(`n${i}`, 1), s);
  assert.equal(loadRhythmScores(s).length, MAX_RHYTHM_SCORES);
});
