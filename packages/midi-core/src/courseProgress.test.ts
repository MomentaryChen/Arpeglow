import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { COURSE_PROGRESS_KEY, judgeChordRun, judgeNotesRun, loadCourseProgress, nextLesson, saveLessonDone } from './courseProgress.ts';

const run = { mode: 'wait', startStep: 0, steps: 20, totalSteps: 20, score: 0.8, trial: false, allHands: true } as const;
const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('judgeNotesRun', () => {
  test('整首、有判定、分數到門檻才算完成', () => {
    assert.deepEqual(judgeNotesRun(run), { mode: 'wait', passed: true, miss: null, score: 0.8 });
    assert.equal(judgeNotesRun({ ...run, score: 0.79 }).miss, 'score');
    assert.equal(judgeNotesRun({ ...run, startStep: 1, steps: 19 }).miss, 'partial');
    assert.equal(judgeNotesRun({ ...run, steps: 19 }).miss, 'partial');
    assert.equal(judgeNotesRun({ ...run, trial: true, score: 1 }).miss, 'trial');
    assert.equal(judgeNotesRun({ ...run, allHands: false, score: 1 }).miss, 'hand');
    assert.equal(judgeNotesRun({ ...run, score: null }).miss, 'unjudged');
    assert.equal(judgeNotesRun({ ...run, mode: 'rhythm', score: 0.7 }).passed, true);
    assert.equal(judgeNotesRun({ ...run, mode: 'rhythm', score: 0.69 }).passed, false);
  });
});

describe('judgeChordRun', () => {
  const results = (verdicts: string[], from = 0) => verdicts.map((verdict, i) => ({ index: i + from, verdict }));
  test('漏掉的算分母；沒開麥克風、什麼都沒聽到是沒有判定', () => {
    const six = [...Array(6).fill('onTime'), 'late', 'early', 'missed', 'missed'];
    assert.deepEqual(judgeChordRun({ mic: true, events: 10, results: results(six) }), { mode: 'chords', passed: true, miss: null, score: 0.6 });
    assert.equal(judgeChordRun({ mic: true, events: 10, results: results(['late', ...six.slice(1)]) }).miss, 'score');
    assert.equal(judgeChordRun({ mic: false, events: 10, results: results(six) }).miss, 'unjudged');
    assert.equal(judgeChordRun({ mic: true, events: 2, results: results(['missed', 'missed']) }).miss, 'unjudged');
    assert.equal(judgeChordRun({ mic: true, events: 2, results: [] }).miss, 'unjudged');
  });
  test('從中間開始、只重複一段不算整首；少判第一個和弦可以', () => {
    const ok = (n: number) => Array(n).fill('onTime');
    assert.equal(judgeChordRun({ mic: true, events: 8, results: results(ok(7), 1) }).passed, true);
    assert.equal(judgeChordRun({ mic: true, events: 8, results: results(ok(6), 2) }).miss, 'partial');
    assert.equal(judgeChordRun({ mic: true, events: 8, results: [...results(ok(4)), ...results(ok(4))] }).miss, 'partial');
  });
});

describe('進度', () => {
  test('存、讀、下一課；分數只往上更新，第一次完成的時間不變', () => {
    const s = memory();
    const lessons = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    assert.equal(nextLesson(lessons, loadCourseProgress(s))?.id, 'a');
    assert.equal(saveLessonDone('a', judgeNotesRun({ ...run, score: 0.5 }), s, 1), false);
    assert.deepEqual(loadCourseProgress(s), {});
    assert.equal(saveLessonDone('a', judgeNotesRun({ ...run, score: 0.9 }), s, 10), true);
    saveLessonDone('a', judgeNotesRun(run), s, 20);
    assert.deepEqual(loadCourseProgress(s), { a: { at: 10, score: 0.9, mode: 'wait' } });
    saveLessonDone('a', judgeNotesRun({ ...run, score: 1 }), s, 30);
    assert.deepEqual(loadCourseProgress(s).a, { at: 10, score: 1, mode: 'wait' });
    // 跳著練：接下來還是第一個沒完成的
    saveLessonDone('c', judgeNotesRun(run), s, 40);
    assert.equal(nextLesson(lessons, loadCourseProgress(s))?.id, 'b');
    saveLessonDone('b', judgeNotesRun(run), s, 50);
    assert.equal(nextLesson(lessons, loadCourseProgress(s)), undefined);
  });

  test('壞掉的資料、存不下都不會丟例外', () => {
    assert.deepEqual(loadCourseProgress(null), {});
    for (const raw of ['{bad', '[]', 'null', '3']) assert.deepEqual(loadCourseProgress(memory({ [COURSE_PROGRESS_KEY]: raw })), {});
    assert.deepEqual(loadCourseProgress(memory({ [COURSE_PROGRESS_KEY]: '{"a":{"at":1},"b":{"at":1,"score":1,"mode":"wait"}}' })), { b: { at: 1, score: 1, mode: 'wait' } });
    const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    assert.equal(saveLessonDone('a', judgeNotesRun(run), full, 1), false);
  });
});
