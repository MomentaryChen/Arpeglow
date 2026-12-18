import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestRate, loadRhythmScores, MAX_RHYTHM_SCORES, RHYTHM_SCORES_KEY, saveRhythmScore, scoreFrom, type RhythmScore } from './rhythmScores.ts';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const score = (id: string, onTime: number, extra: Partial<RhythmScore> = {}): RhythmScore => ({
  id,
  songKey: 'song',
  hand: 'right',
  rate: 1,
  level: 'standard',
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

test('寬嚴等級：之前的紀錄只回傳同等級的（最佳成績不跨等級比）；沒記等級的舊紀錄當標準', () => {
  const s = mem();
  saveRhythmScore(score('loose', 4, { level: 'loose' }), s);
  saveRhythmScore(score('std', 2), s);
  const { level: _drop, ...old } = score('old', 3);
  s.setItem(RHYTHM_SCORES_KEY, JSON.stringify([...JSON.parse(s.getItem(RHYTHM_SCORES_KEY)!), old]));
  assert.equal(loadRhythmScores(s).find((r) => r.id === 'old')?.level, 'standard');
  const before = saveRhythmScore(score('strict', 1, { level: 'strict' }), s);
  assert.deepEqual(before, []);
  const std = saveRhythmScore(score('std2', 1), s);
  assert.deepEqual(std.map((r) => r.id).sort(), ['old', 'std']);
  assert.equal(bestRate(std), 0.75);
  assert.equal(saveRhythmScore(score('loose2', 0, { level: 'loose' }), s).length, 1);
});

test('吉他、烏克麗麗的成績跟鋼琴分開：不同樂器、不同練法各比各的', () => {
  const s = mem();
  saveRhythmScore(score('piano', 4, { hand: 'both' }), s);
  saveRhythmScore(score('g1', 1, { hand: 'both', instrument: 'guitar', method: 'chords' }), s);
  saveRhythmScore(score('u1', 3, { hand: 'both', instrument: 'ukulele', method: 'chords' }), s);
  saveRhythmScore(score('g2', 2, { hand: 'both', instrument: 'guitar', method: 'melody' }), s);
  const before = saveRhythmScore(score('g3', 2, { hand: 'both', instrument: 'guitar', method: 'chords' }), s);
  assert.deepEqual(before.map((r) => r.id), ['g1']);
  // 鋼琴只跟鋼琴比
  assert.deepEqual(saveRhythmScore(score('piano2', 1, { hand: 'both' }), s).map((r) => r.id), ['piano']);
  const loaded = loadRhythmScores(s);
  assert.equal(loaded.find((r) => r.id === 'g1')?.instrument, 'guitar');
  assert.equal(loaded.find((r) => r.id === 'piano')?.instrument, undefined);
});

test('scoreFrom：吉他、烏克麗麗記下琴與練法，鋼琴維持舊的格式', () => {
  const stats = { startStep: 0, totalSteps: 4, judged: 4, onTime: 3, early: 1, late: 0, missed: 0, partial: 0, wrong: 0, onTimeRate: 0.75, meanOffsetMs: -5, meanAbsOffsetMs: 10 };
  assert.equal('instrument' in scoreFrom('a', 'k', 'both', 1, 'standard', stats, 1), false);
  const g = scoreFrom('b', 'k', 'both', 1, 'loose', stats, 1, { instrument: 'ukulele', method: 'melody' });
  assert.equal(g.instrument, 'ukulele');
  assert.equal(g.method, 'melody');
});
