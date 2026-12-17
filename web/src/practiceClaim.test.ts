import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccountState } from './account/session.ts';
import { createPracticeClaim } from './practiceClaim.ts';

const V = '123e4567-e89b-12d3-a456-426614174000';
const OUT: AccountState = { status: 'signedOut', providers: ['stub'] };
const IN = (id: string): AccountState => ({ status: 'signedIn', accountId: id, providers: ['stub'] });

function setup(opts: { visitor?: string | null; reply?: number | Error } = {}) {
  let listener: ((next: AccountState, prev: AccountState) => void) | null = null;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const claim = createPracticeClaim({
    onAccountChange: (fn) => {
      listener = fn;
      return () => (listener = null);
    },
    peekVisitorId: () => (opts.visitor === undefined ? V : opts.visitor),
    fetch: async (url, init) => {
      calls.push({ url, init });
      await gate;
      const r = opts.reply ?? 200;
      if (r instanceof Error) throw r;
      return { ok: r < 300, status: r };
    },
  });
  const emit = (next: AccountState, prev: AccountState) => listener?.(next, prev);
  return { claim, calls, emit, release };
}

test('登入（或第一次載入就已登入）時認領一次，帶訪客 ID；練習 API 等它結束', async () => {
  const { claim, calls, emit, release } = setup();
  emit(IN('a'), { status: 'off', providers: [] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/account/claim');
  assert.equal(calls[0].init?.method, 'POST');
  assert.deepEqual(calls[0].init?.headers, { 'X-Visitor-Id': V });

  let done = false;
  const wait = claim.settled().then(() => (done = true));
  await Promise.resolve();
  assert.equal(done, false, '認領還沒回來前，練習 API 要等');
  release();
  await wait;
  assert.equal(done, true);
});

test('同一個帳號不重複認領；換帳號再認領；登出不認領', () => {
  const { calls, emit, release } = setup();
  release();
  emit(IN('a'), OUT);
  emit({ ...IN('a'), signin: { ok: true } }, IN('a'));
  assert.equal(calls.length, 1);
  emit(IN('b'), IN('a'));
  assert.equal(calls.length, 2);
  emit(OUT, IN('b'));
  assert.equal(calls.length, 2);
});

test('還沒同意隱私權政策（沒有訪客 ID）不認領', () => {
  const { calls, emit } = setup({ visitor: null });
  emit(IN('a'), OUT);
  assert.equal(calls.length, 0);
});

test('失敗不往外丟', async () => {
  for (const reply of [500, new Error('offline')]) {
    const { claim, emit, release } = setup({ reply });
    const warn = console.warn;
    console.warn = () => {};
    try {
      emit(IN('a'), OUT);
      release();
      await claim.settled();
    } finally {
      console.warn = warn;
    }
  }
});

test('登入狀態還沒載入完就呼叫練習 API：等載入完、再等載入時開始的認領', async () => {
  const { claim, calls, emit, release } = setup();
  let finishInit: () => void = () => {};
  claim.waitFor(new Promise<void>((r) => (finishInit = r)));
  let done = false;
  const wait = claim.settled().then(() => (done = true));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(done, false, '登入狀態還沒載入完');
  // 載入時發現已登入 → 開始認領，然後載入完成
  emit(IN('a'), { status: 'off', providers: [] });
  finishInit();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 1);
  assert.equal(done, false, '認領還沒回來');
  release();
  await wait;
  assert.equal(done, true);
});
