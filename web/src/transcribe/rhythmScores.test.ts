import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bestRate,
  capPerInstrument,
  groupRhythmScores,
  loadRhythmScores,
  MAX_RHYTHM_SCORES,
  MAX_TITLE,
  RHYTHM_SCORES_KEY,
  saveRhythmScore,
  scoreFrom,
  scoresFor,
  type RhythmScore,
} from './rhythmScores.ts';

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

test('曲名：有給就記（去空白、太長截掉），讀得回來；不是字串的當壞資料', () => {
  const st = { judged: 4, onTime: 3, early: 1, late: 0, missed: 0, wrong: 0, meanOffsetMs: 5 } as Parameters<typeof scoreFrom>[5];
  const s = mem();
  saveRhythmScore(scoreFrom('t1', 'k', 'both', 1, 'standard', st, 1, { instrument: 'guitar', method: 'melody' }, '  小星星  '), s);
  saveRhythmScore(scoreFrom('t2', 'k', 'both', 1, 'standard', st, 2, null, 'x'.repeat(500)), s);
  saveRhythmScore(scoreFrom('t3', 'k', 'both', 1, 'standard', st, 3, null, '   '), s);
  const got = loadRhythmScores(s);
  assert.equal(got[0].title, '小星星');
  assert.equal(got[1].title?.length, MAX_TITLE);
  assert.equal('title' in got[2], false);
  s.setItem(RHYTHM_SCORES_KEY, JSON.stringify([{ ...score('bad', 1), title: 42 }, score('ok', 1)]));
  assert.deepEqual(loadRhythmScores(s).map((r) => r.id), ['ok']);
});

test('練習紀錄頁：只留這一把琴的成績（沒標記的是鋼琴），吉他和烏克麗麗不混', () => {
  const list = [
    score('p-old', 1),
    score('p-new', 2, { instrument: 'piano' }),
    score('g', 3, { instrument: 'guitar', method: 'melody', hand: 'both' }),
    score('u', 4, { instrument: 'ukulele', method: 'melody', hand: 'both' }),
  ];
  assert.deepEqual(scoresFor(list, 'piano').map((r) => r.id), ['p-old', 'p-new']);
  assert.deepEqual(scoresFor(list, 'guitar').map((r) => r.id), ['g']);
  assert.deepEqual(scoresFor(list, 'ukulele').map((r) => r.id), ['u']);
});

test('照曲子與練法分組：最近練的在前，最佳取準時率最高（同分取新的），曲名取最近有記的', () => {
  const g = (id: string, onTime: number, at: number, extra: Partial<RhythmScore> = {}) =>
    score(id, onTime, { instrument: 'guitar', method: 'melody', hand: 'both', at, ...extra });
  const groups = groupRhythmScores([
    g('a', 2, 10, { title: '舊名' }),
    g('b', 4, 20, { level: 'loose' }),
    g('c', 3, 30, { title: '小星星' }),
    g('d', 4, 40, { method: 'chords' }),
    g('e', 1, 5, { songKey: 'other' }),
    g('f', 4, 25),
  ]);
  assert.deepEqual(groups.map((x) => [x.songKey, x.method, x.count]), [
    ['song', 'chords', 1],
    ['song', 'melody', 4],
    ['other', 'melody', 1],
  ]);
  const melody = groups[1];
  assert.equal(melody.title, '小星星');
  assert.equal(melody.latest.id, 'c');
  assert.equal(melody.best.id, 'f');
  assert.equal(melody.best.level, 'standard');
  assert.deepEqual(melody.runs.map((r) => r.id), ['c', 'f', 'b', 'a']);
  assert.equal(groups[0].title, null);
});

test('鋼琴的分組看手', () => {
  const groups = groupRhythmScores([score('r', 1, { at: 1 }), score('l', 2, { at: 2, hand: 'left' })]);
  assert.deepEqual(groups.map((x) => [x.hand, x.method]), [
    ['left', null],
    ['right', null],
  ]);
});

test('上限每一把琴分開算：鋼琴練再多也不會擠掉吉他、烏克麗麗；沒有樂器標記的舊成績算鋼琴', () => {
  const s = mem();
  saveRhythmScore(score('g-old', 2, { hand: 'both', instrument: 'guitar', method: 'melody' }), s);
  saveRhythmScore(score('u-old', 2, { hand: 'both', instrument: 'ukulele', method: 'chords' }), s);
  // 舊格式（沒有 instrument）的鋼琴成績先塞滿 100 筆
  s.setItem(
    RHYTHM_SCORES_KEY,
    JSON.stringify([...JSON.parse(s.getItem(RHYTHM_SCORES_KEY)!), ...Array.from({ length: MAX_RHYTHM_SCORES }, (_, i) => score(`p${i}`, 1))]),
  );
  // 再練 5 次鋼琴：被刪的是最舊的鋼琴成績，吉他、烏克麗麗留著
  for (let i = 0; i < 5; i++) saveRhythmScore(score(`more${i}`, 1, { instrument: 'piano' }), s);
  const all = loadRhythmScores(s);
  assert.equal(scoresFor(all, 'piano').length, MAX_RHYTHM_SCORES);
  assert.deepEqual(scoresFor(all, 'guitar').map((r) => r.id), ['g-old']);
  assert.deepEqual(scoresFor(all, 'ukulele').map((r) => r.id), ['u-old']);
  assert.ok(!all.some((r) => ['p0', 'p1', 'p2', 'p3', 'p4'].includes(r.id)));
  assert.ok(all.some((r) => r.id === 'p5'));
  // 吉他自己超過上限時只刪吉他最舊的
  for (let i = 0; i < MAX_RHYTHM_SCORES; i++) saveRhythmScore(score(`g${i}`, 1, { hand: 'both', instrument: 'guitar', method: 'melody' }), s);
  const after = loadRhythmScores(s);
  assert.equal(scoresFor(after, 'guitar').length, MAX_RHYTHM_SCORES);
  assert.ok(!after.some((r) => r.id === 'g-old'));
  assert.equal(scoresFor(after, 'piano').length, MAX_RHYTHM_SCORES);
  assert.deepEqual(scoresFor(after, 'ukulele').map((r) => r.id), ['u-old']);
});

test('capPerInstrument：順序不變，每一組留最後 max 筆', () => {
  const list = ['a1', 'b1', 'a2', 'a3', 'b2', 'a4'];
  assert.deepEqual(capPerInstrument(list, 2, (x) => x[0]), ['b1', 'a3', 'b2', 'a4']);
  assert.deepEqual(capPerInstrument([], 2, (x: string) => x), []);
});
