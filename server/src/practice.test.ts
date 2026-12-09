import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanNickname, cleanTitle, MAX_NICKNAME_LEN, sessionProblem, type SessionInput } from './practice.js';

const base: SessionInput = {
  id: 'a',
  playerId: 'b',
  songKey: 'c',
  hand: 'both',
  startStep: 0,
  steps: 10,
  totalSteps: 20,
  cleanSteps: 10,
  correct: 12,
  wrong: 0,
  elapsedMs: 1000,
};

describe('cleanNickname', () => {
  test('去空白、控制字元，空字串 → null', () => {
    assert.equal(cleanNickname('  媽媽 '), '媽媽');
    assert.equal(cleanNickname('a\u0000b\nc'), 'abc');
    assert.equal(cleanNickname('   '), null);
    assert.equal(cleanNickname(undefined), null);
    assert.equal(cleanNickname(3), null);
  });
  test('限制長度', () => {
    assert.equal(cleanNickname('x'.repeat(100))?.length, MAX_NICKNAME_LEN);
  });
});

test('cleanTitle：控制字元換成空白', () => {
  assert.equal(cleanTitle('a\tb'), 'a b');
  assert.equal(cleanTitle(''), null);
});

describe('sessionProblem', () => {
  test('正常', () => assert.equal(sessionProblem(base), null));
  test('組數超過總組數', () => assert.ok(sessionProblem({ ...base, startStep: 11 })));
  test('一次彈對超過彈完的組數', () => assert.ok(sessionProblem({ ...base, cleanSteps: 11 })));
  test('彈對的音少於組數', () => assert.ok(sessionProblem({ ...base, correct: 9 })));
});
