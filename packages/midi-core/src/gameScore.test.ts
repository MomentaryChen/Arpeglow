import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { comboMultiplier, gameScore, gradeOf, sectionAccuracy, waitJudgements, type GameJudgement } from './gameScore.ts';

const j = (verdict: string, time = 0, wrong?: boolean): GameJudgement => ({ index: 0, time, verdict, wrong });

describe('gradeOf', () => {
  test('準與乾淨彈完是 perfect，早晚與按錯過是 good，漏掉是 missed', () => {
    assert.equal(gradeOf(j('onTime')), 'perfect');
    assert.equal(gradeOf(j('hit')), 'perfect');
    assert.equal(gradeOf(j('early')), 'good');
    assert.equal(gradeOf(j('late')), 'good');
    assert.equal(gradeOf(j('hit', 0, true)), 'good');
    assert.equal(gradeOf(j('missed')), 'missed');
  });
  test('不認得的判定當成有彈到、不準', () => {
    assert.equal(gradeOf(j('wrongPitch')), 'good');
  });
});

describe('comboMultiplier', () => {
  test('每 10 連擊加 0.25 倍，最多 2 倍', () => {
    assert.equal(comboMultiplier(0), 1);
    assert.equal(comboMultiplier(9), 1);
    assert.equal(comboMultiplier(10), 1.25);
    assert.equal(comboMultiplier(39), 1.75);
    assert.equal(comboMultiplier(40), 2);
    assert.equal(comboMultiplier(400), 2);
  });
});

describe('gameScore', () => {
  test('沒有判定：全部是 0', () => {
    assert.deepEqual(gameScore([]), { score: 0, combo: 0, maxCombo: 0, judged: 0, perfect: 0, good: 0, missed: 0 });
  });

  test('漏掉一組連擊歸零，最高連擊留著', () => {
    const s = gameScore([j('onTime'), j('early'), j('late'), j('missed'), j('onTime')]);
    assert.equal(s.combo, 1);
    assert.equal(s.maxCombo, 3);
    assert.equal(s.judged, 5);
    assert.deepEqual([s.perfect, s.good, s.missed], [2, 2, 1]);
    assert.equal(s.score, 100 + 60 + 60 + 0 + 100);
  });

  test('連擊到第 10 組起倍率變 1.25', () => {
    const s = gameScore(Array.from({ length: 12 }, () => j('onTime')));
    assert.equal(s.combo, 12);
    assert.equal(s.score, 9 * 100 + 3 * 125);
  });
});

describe('sectionAccuracy', () => {
  test('只算這一段的組，漏掉也算分母', () => {
    const js = [j('onTime', 0.5), j('missed', 1), j('onTime', 2), j('early', 3), j('onTime', 9)];
    assert.equal(sectionAccuracy(js, { start: 0, end: 4 }), 2 / 4);
    assert.equal(sectionAccuracy(js, { start: 8, end: 10 }), 1);
  });
  test('這一段還沒判：null', () => {
    assert.equal(sectionAccuracy([j('onTime', 1)], { start: 4, end: 8 }), null);
  });
});

describe('waitJudgements', () => {
  const steps = [
    { time: 0, waitAt: 0 },
    { time: 1, waitAt: 1.02 },
    { time: 2, waitAt: 2 },
    { time: 3, waitAt: 3 },
  ];
  test('first 到 idx − 1 每一組是 hit，按錯過的那組記 wrong', () => {
    const out = waitJudgements(steps, 1, 3, [1.02]);
    assert.deepEqual(
      out.map((x) => [x.index, x.verdict, x.wrong]),
      [
        [1, 'hit', true],
        [2, 'hit', false],
      ],
    );
    assert.equal(gameScore(out).score, 60 + 100);
  });
  test('idx 超過組數不出界', () => {
    assert.equal(waitJudgements(steps, 0, 99).length, 4);
  });
});
