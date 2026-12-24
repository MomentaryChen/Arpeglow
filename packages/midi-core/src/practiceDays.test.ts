import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ActiveTimer } from './activeTimer.ts';
import {
  addPractice,
  dayKey,
  DEFAULT_GOAL_MIN,
  MAX_PRACTICE_DAYS,
  MAX_STRETCH_SEC,
  parseGoals,
  parsePracticeDays,
  regoalToday,
  shiftDay,
  splitByDay,
  summarizePractice,
  type PracticeDays,
} from './practiceDays.ts';

// 都用本地時間組出來，測試在哪個時區跑都一樣
const at = (d: number, h = 12, m = 0, mon = 12) => new Date(2026, mon - 1, d, h, m).getTime();
const day = (sec: number, goal = 10, runs = 0) => ({ guitar: { sec, runs, goal } });

describe('日期', () => {
  test('照本地時區切一天；午夜前後是不同天', () => {
    assert.equal(dayKey(at(24, 0, 0)), '2026-12-24');
    assert.equal(dayKey(at(24, 0, 0) - 1), '2026-12-23');
  });
  test('用日曆往前往後，跨月、跨年', () => {
    assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
    assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  });
  test('跨過午夜的一段分到兩天，剛好午夜結束的算前一天', () => {
    const parts = splitByDay(at(24, 0, 5), 900);
    assert.deepEqual(parts.map((p) => [p.day, Math.round(p.sec)]), [['2026-12-23', 600], ['2026-12-24', 300]]);
    assert.deepEqual(splitByDay(at(24, 0, 0), 60).map((p) => p.day), ['2026-12-23']);
  });
  test('一段最多算 MAX_STRETCH_SEC', () => {
    assert.equal(Math.round(splitByDay(at(24, 20), 9 * 3600).reduce((a, p) => a + p.sec, 0)), MAX_STRETCH_SEC);
  });
});

describe('紀錄', () => {
  test('同一天累加、每把琴分開', () => {
    let d = addPractice({}, 'guitar', { sec: 60 }, 10, at(24));
    d = addPractice(d, 'guitar', { sec: 30.04, runs: 1 }, 10, at(24, 13));
    d = addPractice(d, 'piano', { sec: 5 }, 0, at(24, 13));
    assert.deepEqual(d, { '2026-12-24': { guitar: { sec: 90, runs: 1, goal: 10 }, piano: { sec: 5, runs: 0, goal: 0 } } });
  });
  test('什麼都沒練、數字不對：不變', () => {
    const d: PracticeDays = {};
    assert.equal(addPractice(d, 'piano', { sec: 0 }, 10, at(24)), d);
    assert.equal(addPractice(d, 'piano', { sec: Number.NaN }, 10, at(24)), d);
  });
  test('超過上限刪最舊的', () => {
    const d: PracticeDays = {};
    for (let i = 1; i <= MAX_PRACTICE_DAYS; i++) d[shiftDay('2026-12-24', -i)] = day(1);
    const next = addPractice(d, 'guitar', { sec: 1 }, 10, at(24));
    assert.equal(Object.keys(next).length, MAX_PRACTICE_DAYS);
    assert.ok(next['2026-12-24']);
    assert.equal(next[shiftDay('2026-12-24', -MAX_PRACTICE_DAYS)], undefined);
  });
  test('存檔讀得回來，壞掉的略過', () => {
    const d = { '2026-12-24': day(60) };
    assert.deepEqual(parsePracticeDays(JSON.stringify(d)), d);
    assert.deepEqual(parsePracticeDays('{bad'), {});
    assert.deepEqual(parsePracticeDays('[]'), {});
    assert.deepEqual(parsePracticeDays(JSON.stringify({ x: day(1), '2026-12-24': { guitar: { sec: -1, runs: 0 }, drums: { sec: 1, runs: 1 } } })), {});
  });
  test('目標：沒選過用預設，可以關閉，不在選項裡的用預設', () => {
    assert.deepEqual(parseGoals(null), { piano: DEFAULT_GOAL_MIN, guitar: DEFAULT_GOAL_MIN, ukulele: DEFAULT_GOAL_MIN });
    assert.deepEqual(parseGoals('{"piano":0,"guitar":7}'), { piano: 0, guitar: DEFAULT_GOAL_MIN, ukulele: DEFAULT_GOAL_MIN });
  });
});

describe('連續天數與 7 天摘要', () => {
  const days: PracticeDays = {
    '2026-12-20': day(600),
    '2026-12-21': day(100),
    '2026-12-22': day(600, 10, 2),
    '2026-12-23': day(700),
  };
  test('今天還沒練：連續天數算到昨天', () => {
    const s = summarizePractice(days, 'guitar', 10, at(24));
    assert.equal(s.streak, 2);
    assert.equal(s.today.met, false);
    assert.deepEqual([s.weekDays, s.weekMet, s.weekSec, s.weekRuns], [4, 3, 2000, 2]);
    assert.equal(s.week[0].day, '2026-12-18');
    assert.equal(s.week[6].day, '2026-12-24');
  });
  test('今天達標就加一天；中斷一天就歸零', () => {
    assert.equal(summarizePractice({ ...days, '2026-12-24': day(600) }, 'guitar', 10, at(24)).streak, 3);
    assert.equal(summarizePractice(days, 'guitar', 10, at(25)).streak, 0);
  });
  test('提高目標：過去照當時的目標，今天照新的', () => {
    const d = { ...days, '2026-12-24': day(600) };
    const s = summarizePractice(d, 'guitar', 30, at(24));
    assert.equal(s.today.met, false);
    assert.equal(s.streak, 2);
    assert.equal(regoalToday(d, 'guitar', 30, at(24))['2026-12-24'].guitar!.goal, 30);
    assert.equal(regoalToday(d, 'guitar', 30, at(24))['2026-12-23'], d['2026-12-23']);
  });
  test('目標關閉：沒有連續天數；別把琴的不算', () => {
    assert.equal(summarizePractice(days, 'guitar', 0, at(24)).streak, 0);
    assert.equal(summarizePractice(days, 'ukulele', 10, at(24)).weekDays, 0);
  });
});

describe('碼表', () => {
  test('有在彈的時間都算，走開的那一段最多算 idle', () => {
    const t = new ActiveTimer(30_000);
    t.start(0);
    t.touch(10_000);
    t.touch(20_000);
    assert.equal(t.take(200_000), 50);
    // 停了之後的彈奏不算
    t.touch(210_000);
    assert.equal(t.take(220_000), 0);
  });
  test('先記一次、繼續走，不重複算', () => {
    const t = new ActiveTimer(30_000);
    t.start(0);
    assert.equal(t.take(5_000, false), 5);
    assert.equal(t.take(9_000), 4);
  });
});
