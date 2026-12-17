import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PRACTICE_PLAYER_KEY } from '../api.ts';
import { ACCOUNT_KEY, createAccountSession, parseSigninHash, type AccountEnv, type AccountState } from './session.ts';
import { getUnreadNotices } from './noticeBadge.ts';

type Reply = { status: number; body?: unknown } | Error;

function setup(
  opts: { providers?: unknown; me?: Reply; logout?: Reply; hash?: string; storage?: Record<string, string>; config?: Error; configFailures?: number } = {},
) {
  let configFailures = opts.configFailures ?? 0;
  const scheduled: Array<{ fn: () => void; ms: number }> = [];
  const data = new Map(Object.entries(opts.storage ?? {}));
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const urls: string[] = [];
  const assigned: string[] = [];
  const loc = { pathname: '/practice', search: '?song=abc', hash: opts.hash ?? '' };
  const replies: Record<string, Reply | undefined> = { '/api/account/me': opts.me, '/api/account/logout': opts.logout ?? { status: 204 } };
  const env: AccountEnv = {
    fetch: async (url, init) => {
      calls.push({ url, init });
      const r = replies[url];
      if (!r) throw new Error('unexpected fetch ' + url);
      if (r instanceof Error) throw r;
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
    },
    storage: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    },
    location: { ...loc, assign: (u) => void assigned.push(u) },
    replaceUrl: (u) => void urls.push(u),
    schedule: (fn, ms) => void scheduled.push({ fn, ms }),
    loadConfig: async () => {
      if (opts.config) throw opts.config;
      if (configFailures > 0) {
        configFailures--;
        throw new Error('429');
      }
      return { account: { providers: opts.providers ?? ['stub'] } };
    },
  };
  const s = createAccountSession(env);
  /** 執行排好的下一次重讀，等它跑完 */
  const runRetry = async () => {
    const next = scheduled.shift();
    assert.ok(next, 'no retry scheduled');
    next.fn();
    await new Promise((r) => setTimeout(r, 0));
    return next.ms;
  };
  return { s, data, calls, urls, assigned, scheduled, runRetry, replies };
}

const ME = (id: string): Reply => ({ status: 200, body: { account: { id, createdAt: 'x', identities: [] } } });

describe('parseSigninHash', () => {
  test('ok、error + code、其他', () => {
    assert.deepEqual(parseSigninHash('#signin=ok'), { ok: true });
    assert.deepEqual(parseSigninHash('#signin=error&code=STATE_MISMATCH'), { ok: false, code: 'STATE_MISMATCH' });
    assert.deepEqual(parseSigninHash('#signin=error'), { ok: false, code: 'UNKNOWN' });
    assert.deepEqual(parseSigninHash('#signin=error&code=<b>x</b>'), { ok: false, code: 'UNKNOWN' });
    assert.deepEqual(parseSigninHash('#signin=ok&link=microsoft'), { ok: true, link: 'microsoft' });
    assert.deepEqual(parseSigninHash('#signin=error&code=IDENTITY_IN_USE&link=stub2'), { ok: false, code: 'IDENTITY_IN_USE', link: 'stub2' });
    assert.deepEqual(parseSigninHash('#signin=ok&link=<x>'), { ok: true, link: 'x' });
    assert.deepEqual(parseSigninHash('#signin=ok&link='), { ok: true });
    assert.equal(parseSigninHash('#section-2'), null);
    assert.equal(parseSigninHash(''), null);
  });
});

describe('account session', () => {
  test('功能關閉（providers 空的）：停在 off，不打 /api/account/me，不動練習人', async () => {
    const { s, calls, data } = setup({ providers: [], storage: { [PRACTICE_PLAYER_KEY]: 'p1', [ACCOUNT_KEY]: 'acc' } });
    await s.init();
    assert.equal(s.getAccount().status, 'off');
    assert.deepEqual(s.getAccount().providers, []);
    assert.equal(calls.length, 0);
    assert.equal(data.get(PRACTICE_PLAYER_KEY), 'p1');
  });

  test('/api/config 讀不到或舊版沒有 account：off', async () => {
    const a = setup({ config: new Error('503') });
    await a.s.init();
    assert.equal(a.s.getAccount().status, 'off');
    const b = setup({ providers: 'google' });
    await b.s.init();
    assert.equal(b.s.getAccount().status, 'off');
  });

  test('/api/config 第一次讀失敗（例如 429）：不當成功能關閉，稍後重讀，已登入的人恢復登入狀態', async () => {
    const t = setup({ me: ME('acc-1'), configFailures: 1, storage: { [ACCOUNT_KEY]: 'acc-1', [PRACTICE_PLAYER_KEY]: 'p1' } });
    await t.s.init();
    assert.equal(t.s.getAccount().status, 'off');
    assert.equal(t.calls.length, 0);
    assert.equal(t.scheduled.length, 1);
    assert.equal(await t.runRetry(), 2_000);
    assert.deepEqual(t.s.getAccount(), { status: 'signedIn', accountId: 'acc-1', providers: ['stub'], linked: [] });
    // 帳號沒換：練習人不清
    assert.equal(t.data.get(PRACTICE_PLAYER_KEY), 'p1');
    assert.equal(t.scheduled.length, 0);
  });

  test('一直讀不到：照 2s、5s、15s、60s 重試四次後停下', async () => {
    const t = setup({ config: new Error('offline') });
    await t.s.init();
    const delays: number[] = [];
    while (t.scheduled.length) delays.push(await t.runRetry());
    assert.deepEqual(delays, [2_000, 5_000, 15_000, 60_000]);
    assert.equal(t.s.getAccount().status, 'off');
  });

  test('/api/account/me 網路錯誤或 5xx：先當沒登入但不清練習人，稍後重讀；401 不重試', async () => {
    const t = setup({ me: { status: 503 }, storage: { [ACCOUNT_KEY]: 'acc-1', [PRACTICE_PLAYER_KEY]: 'p1' } });
    await t.s.init();
    assert.equal(t.s.getAccount().status, 'signedOut');
    assert.equal(t.data.get(PRACTICE_PLAYER_KEY), 'p1');
    assert.equal(t.scheduled.length, 1);
    t.replies['/api/account/me'] = ME('acc-1');
    await t.runRetry();
    assert.equal(t.s.getAccount().status, 'signedIn');

    const u = setup({ me: { status: 401 } });
    await u.s.init();
    assert.equal(u.s.getAccount().status, 'signedOut');
    assert.equal(u.scheduled.length, 0);
  });

  test('已登入：signedIn + accountId；第一次看到這個帳號就清掉練習人', async () => {
    const { s, data } = setup({ me: ME('acc-1'), storage: { [PRACTICE_PLAYER_KEY]: 'p1' } });
    await s.init();
    assert.deepEqual(s.getAccount(), { status: 'signedIn', accountId: 'acc-1', providers: ['stub'], linked: [] });
    assert.equal(data.has(PRACTICE_PLAYER_KEY), false);
    assert.equal(data.get(ACCOUNT_KEY), 'acc-1');
  });

  test('同一個帳號重新載入：練習人保留', async () => {
    const { s, data } = setup({ me: ME('acc-1'), storage: { [PRACTICE_PLAYER_KEY]: 'p1', [ACCOUNT_KEY]: 'acc-1' } });
    await s.init();
    assert.equal(data.get(PRACTICE_PLAYER_KEY), 'p1');
  });

  test('換了帳號：清掉練習人', async () => {
    const { s, data } = setup({ me: ME('acc-2'), storage: { [PRACTICE_PLAYER_KEY]: 'p1', [ACCOUNT_KEY]: 'acc-1' } });
    await s.init();
    assert.equal(data.has(PRACTICE_PLAYER_KEY), false);
    assert.equal(data.get(ACCOUNT_KEY), 'acc-2');
  });

  test('401（例如 session 過期）：signedOut，上次有登入就清掉練習人', async () => {
    const { s, data } = setup({ me: { status: 401 }, storage: { [PRACTICE_PLAYER_KEY]: 'p1', [ACCOUNT_KEY]: 'acc-1' } });
    await s.init();
    assert.deepEqual(s.getAccount(), { status: 'signedOut', providers: ['stub'] });
    assert.equal(data.has(PRACTICE_PLAYER_KEY), false);
    assert.equal(data.has(ACCOUNT_KEY), false);
  });

  test('一直沒登入：練習人保留', async () => {
    const { s, data } = setup({ me: { status: 401 }, storage: { [PRACTICE_PLAYER_KEY]: 'p1' } });
    await s.init();
    assert.equal(data.get(PRACTICE_PLAYER_KEY), 'p1');
  });

  test('網路錯誤或 5xx：signedOut，但不確定，不清練習人也不忘記帳號', async () => {
    for (const me of [new Error('offline'), { status: 503 }] as Reply[]) {
      const { s, data } = setup({ me, storage: { [PRACTICE_PLAYER_KEY]: 'p1', [ACCOUNT_KEY]: 'acc-1' } });
      await s.init();
      assert.equal(s.getAccount().status, 'signedOut');
      assert.equal(data.get(PRACTICE_PLAYER_KEY), 'p1');
      assert.equal(data.get(ACCOUNT_KEY), 'acc-1');
    }
  });

  test('#signin=ok：記在 state.signin，並把 # 從網址拿掉', async () => {
    const { s, urls } = setup({ me: ME('acc-1'), hash: '#signin=ok' });
    await s.init();
    assert.deepEqual(s.getAccount().signin, { ok: true });
    assert.deepEqual(urls, ['/practice?song=abc']);
  });

  test('#signin=error&code=…：signedOut + 錯誤代碼', async () => {
    const { s, urls } = setup({ me: { status: 401 }, hash: '#signin=error&code=FLOW_EXPIRED' });
    await s.init();
    assert.deepEqual(s.getAccount(), { status: 'signedOut', providers: ['stub'], signin: { ok: false, code: 'FLOW_EXPIRED' } });
    assert.equal(urls.length, 1);
  });

  test('其他 # 不動', async () => {
    const { s, urls } = setup({ me: { status: 401 }, hash: '#top' });
    await s.init();
    assert.equal(urls.length, 0);
    assert.equal(s.getAccount().signin, undefined);
  });

  test('init 只跑一次', async () => {
    const { s, calls } = setup({ me: ME('a') });
    await Promise.all([s.init(), s.init()]);
    await s.init();
    assert.equal(calls.length, 1);
  });

  test('onAccountChange：拿到 next 與 prev；取消訂閱後不再收到；subscribe 給 React', async () => {
    const { s } = setup({ me: ME('acc-1') });
    const seen: Array<[AccountState, AccountState]> = [];
    let renders = 0;
    const off = s.onAccountChange((n, p) => void seen.push([n, p]));
    s.subscribe(() => renders++);
    await s.init();
    assert.equal(seen.length, 1);
    assert.equal(seen[0][1].status, 'off');
    assert.equal(seen[0][0].accountId, 'acc-1');
    off();
    await s.signOut({ clearDevice: false });
    assert.equal(seen.length, 1);
    assert.equal(renders, 2);
  });

  test('一個 listener 丟錯不影響其他', async () => {
    const { s } = setup({ me: ME('acc-1') });
    let called = false;
    const orig = console.error;
    console.error = () => {};
    try {
      s.onAccountChange(() => {
        throw new Error('boom');
      });
      s.onAccountChange(() => void (called = true));
      await s.init();
    } finally {
      console.error = orig;
    }
    assert.equal(called, true);
  });

  test('signIn：導到 start，returnTo 是目前的路徑', () => {
    const { s, assigned } = setup();
    s.signIn('google');
    assert.deepEqual(assigned, ['/api/auth/google/start?returnTo=%2Fpractice%3Fsong%3Dabc']);
  });

  test('signOut（保留資料）：POST logout、signedOut、清練習人，不跑 cleaner', async () => {
    const { s, calls, data } = setup({ me: ME('acc-1'), storage: { [ACCOUNT_KEY]: 'acc-1', [PRACTICE_PLAYER_KEY]: 'p1' } });
    let cleaned = false;
    s.registerDeviceCleaner('x', async () => void (cleaned = true));
    await s.init();
    await s.signOut({ clearDevice: false });
    assert.deepEqual(calls.at(-1), { url: '/api/account/logout', init: { method: 'POST', credentials: 'same-origin' } });
    assert.deepEqual(s.getAccount(), { status: 'signedOut', providers: ['stub'] });
    assert.equal(cleaned, false);
    assert.equal(data.has(PRACTICE_PLAYER_KEY), false);
    assert.equal(data.has(ACCOUNT_KEY), false);
  });

  test('signOut（清除這台裝置）：每個 cleaner 都跑', async () => {
    const { s } = setup({ me: ME('acc-1') });
    const ran: string[] = [];
    s.registerDeviceCleaner('sheets', async () => void ran.push('sheets'));
    s.registerDeviceCleaner('songs', async () => void ran.push('songs'));
    s.registerDeviceCleaner('sheets', async () => void ran.push('sheets-v2'));
    await s.init();
    await s.signOut({ clearDevice: true });
    assert.deepEqual(ran.sort(), ['sheets-v2', 'songs']);
  });

  test('clearDevice：一個失敗其他照跑，最後丟出錯誤', async () => {
    const { s, data } = setup({ storage: { [PRACTICE_PLAYER_KEY]: 'p1' } });
    const ran: string[] = [];
    s.registerDeviceCleaner('a', async () => {
      throw new Error('a failed');
    });
    s.registerDeviceCleaner('b', async () => void ran.push('b'));
    await assert.rejects(s.clearDevice(), /a failed/);
    assert.deepEqual(ran, ['b']);
    assert.equal(data.has(PRACTICE_PLAYER_KEY), false);
  });

  test('signOut：伺服器錯誤時丟錯、狀態不變；401（已經登出）照常', async () => {
    const bad = setup({ me: ME('acc-1'), logout: { status: 500 } });
    await bad.s.init();
    await assert.rejects(bad.s.signOut({ clearDevice: false }));
    assert.equal(bad.s.getAccount().status, 'signedIn');
    const gone = setup({ me: ME('acc-1'), logout: { status: 401 } });
    await gone.s.init();
    await gone.s.signOut({ clearDevice: false });
    assert.equal(gone.s.getAccount().status, 'signedOut');
  });

  test('refresh 結果沒變：不通知', async () => {
    const { s } = setup({ me: ME('acc-1') });
    await s.init();
    let n = 0;
    s.onAccountChange(() => void n++);
    await s.refresh();
    assert.equal(n, 0);
  });
});

describe('未讀通知數（§10.1）', () => {
  test('/me 的 notices.unread 設定提示點；不算帳號改變；登出歸零', async () => {
    const { s } = setup({ me: { status: 200, body: { account: { id: 'acc-n', createdAt: 'x', identities: [] }, notices: { unread: 2 } } } });
    let changes = 0;
    s.onAccountChange(() => void changes++);
    await s.init();
    assert.equal(getUnreadNotices(), 2);
    assert.equal(changes, 1);
    await s.refresh();
    assert.equal(changes, 1, '通知數不是帳號改變，不能觸發同步');
    await s.signOut({ clearDevice: false });
    assert.equal(getUnreadNotices(), 0);
  });
  test('舊伺服器沒有 notices 欄位：0', async () => {
    const { s } = setup({ me: ME('acc-old') });
    await s.init();
    assert.equal(getUnreadNotices(), 0);
  });
});

describe('連結的登入方式（帳號選單顯示用）', () => {
  test('/me 的 identities 變成 linked；沒有或格式不對時是空的', async () => {
    const { s } = setup({
      me: { status: 200, body: { account: { id: 'acc-l', createdAt: 'x', identities: [{ provider: 'google' }, { provider: 7 }, { provider: 'microsoft' }] } } },
    });
    await s.init();
    assert.deepEqual(s.getAccount().linked, ['google', 'microsoft']);
    const b = setup({ me: { status: 200, body: { account: { id: 'acc-m', createdAt: 'x' } } } });
    await b.s.init();
    assert.deepEqual(b.s.getAccount().linked, []);
  });
});
