import { useSyncExternalStore } from 'react';
import { getConfig, PRACTICE_PLAYER_KEY } from '../api';
import { setUnreadNotices } from './noticeBadge';

/**
 * 選用登入在前端的唯一入口（docs/account-sync-design.md §5.7.1）。
 * 登入 UI（G1）、同步（G3）、認領練習紀錄（G4）、瀏覽紀錄（G6）都只透過這裡知道登入狀態，彼此不互相 import。
 *
 * - 載入時讀 /api/config：providers 是空的（功能關閉）就停在 'off'，不打 /api/account/me，什麼都不顯示
 * - 處理登入導回來的 #signin=ok / #signin=error&code=…：記在 state.signin，並把 # 從網址拿掉
 * - 帳號一變（登入、登出、換人）就移除 localStorage 的 PRACTICE_PLAYER_KEY（練習人要重新從看得到的清單選）。
 *   上次的帳號 id 記在 localStorage，所以跨頁面重新載入（例如 provider 導回來）也判斷得到
 * - 模組載入時不碰 window / localStorage，Node 測試可以直接 import；測試用 createAccountSession 注入環境
 */

export type AccountStatus = 'off' | 'signedOut' | 'signedIn';

/** 登入導回來的結果（#signin=…）；G1 用來顯示成功或錯誤訊息。code 見 server/src/account/routes.ts SIGNIN_ERROR_CODES */
export interface SigninResult {
  ok: boolean;
  code?: string;
  /** 連結第二個登入方式（start?link=1）導回來時是那個 provider 的 id */
  link?: string;
}

export interface AccountState {
  status: AccountStatus;
  accountId?: string;
  /** 啟用中的登入方式，例如 ['google']；off 時是空的 */
  providers: readonly string[];
  /** 這個帳號連結的登入方式（例如 ['google']），帳號選單顯示用；只有 signedIn 才有 */
  linked?: readonly string[];
  /** 這次頁面載入是從登入流程導回來的才有 */
  signin?: SigninResult;
}

/** signOut 在伺服器登出失敗時丟的錯誤，訊息以這個開頭（之後才失敗的是清除裝置） */
export const SIGN_OUT_FAILED = 'SIGN_OUT_FAILED';

/** 上次看到的帳號 id（null = 沒登入）；用來判斷「帳號換了」 */
export const ACCOUNT_KEY = 'arpeglow.accountId';

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface AccountEnv {
  fetch: (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
  storage: KV | null;
  location: { pathname: string; search: string; hash: string; assign(url: string): void };
  /** 拿掉 #signin=…（不重新載入、不新增瀏覽紀錄） */
  replaceUrl: (url: string) => void;
  loadConfig: () => Promise<{ account?: { providers?: unknown } }>;
  /** 稍後再試（預設 setTimeout）；測試注入假的 */
  schedule?: (fn: () => void, ms: number) => void;
}

/**
 * /api/config 或 /api/account/me 暫時讀不到（網路斷、429、5xx）時，隔一段時間再讀一次。
 * 不重試的話，第一次讀失敗（例如共用 IP 被限流）整個頁面都會以為登入功能關閉，已登入的人也一樣
 */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 60_000] as const;

const OFF: AccountState = Object.freeze({ status: 'off', providers: Object.freeze([]) as readonly string[] });

/** #signin=ok、#signin=error&code=XXX（連結時再加 &link=<provider>）→ 結果；不是登入導回來的回 null */
export function parseSigninHash(hash: string): SigninResult | null {
  if (!hash.startsWith('#signin=')) return null;
  const p = new URLSearchParams(hash.slice(1));
  const link = (p.get('link') ?? '').replace(/[^a-z0-9]/g, '').slice(0, 20);
  const extra = link ? { link } : {};
  if (p.get('signin') === 'ok') return { ok: true, ...extra };
  const code = (p.get('code') ?? '').replace(/[^A-Z_]/g, '').slice(0, 40);
  return { ok: false, code: code || 'UNKNOWN', ...extra };
}

export function sameState(a: AccountState, b: AccountState): boolean {
  return (
    a.status === b.status &&
    a.accountId === b.accountId &&
    a.providers.length === b.providers.length &&
    a.providers.every((p, i) => p === b.providers[i]) &&
    String(a.linked) === String(b.linked) &&
    a.signin?.ok === b.signin?.ok &&
    a.signin?.code === b.signin?.code &&
    a.signin?.link === b.signin?.link
  );
}

export function createAccountSession(env: AccountEnv) {
  let state: AccountState = OFF;
  const changeListeners = new Set<(next: AccountState, prev: AccountState) => void>();
  const storeListeners = new Set<() => void>();
  const cleaners = new Map<string, () => Promise<void>>();
  let initPromise: Promise<void> | null = null;
  let retries = 0;
  let retryPending = false;
  const schedule = env.schedule ?? ((fn: () => void, ms: number) => void setTimeout(fn, ms));

  /** 暫時性失敗：排下一次重讀（同時只排一個；次數用完就停，等下次載入或別的分頁觸發） */
  function retryLater() {
    if (retryPending || retries >= RETRY_DELAYS_MS.length) return;
    retryPending = true;
    schedule(() => {
      retryPending = false;
      void refresh();
    }, RETRY_DELAYS_MS[retries++]);
  }

  function set(next: AccountState) {
    const prev = state;
    // 內容沒變就不通知（例如別的分頁觸發 refresh 但帳號沒換），訂閱者（同步）才不會白跑
    if (sameState(prev, next)) return;
    state = next;
    for (const fn of storeListeners) fn();
    for (const fn of changeListeners) {
      try {
        fn(next, prev);
      } catch (err) {
        console.error('[account] onAccountChange listener failed', err);
      }
    }
  }

  /** 確定知道目前是誰（或沒登入）時呼叫：跟上次記下的不同就清掉練習人 */
  function remember(accountId: string | null) {
    const s = env.storage;
    if (!s) return;
    try {
      const last = s.getItem(ACCOUNT_KEY);
      const now = accountId ?? '';
      if ((last ?? '') !== now) s.removeItem(PRACTICE_PLAYER_KEY);
      if (accountId) s.setItem(ACCOUNT_KEY, accountId);
      else s.removeItem(ACCOUNT_KEY);
    } catch {
      // storage 不能用（隱私模式等）：沒有練習人可清
    }
  }

  function takeSigninHash(): SigninResult | undefined {
    const r = parseSigninHash(env.location.hash);
    if (!r) return undefined;
    try {
      env.replaceUrl(env.location.pathname + env.location.search);
    } catch {}
    return r;
  }

  /** 重新讀登入狀態（init 之後；例如別的分頁登入或登出） */
  async function refresh(signin?: SigninResult) {
    let providers: string[] = [];
    try {
      const cfg = await env.loadConfig();
      const list = cfg.account?.providers;
      providers = Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : [];
    } catch {
      // 讀不到 ≠ 功能關閉：維持目前的狀態（第一次就是 off），稍後再讀
      retryLater();
      return;
    }
    if (providers.length === 0) {
      retries = 0;
      if (state.status !== 'off') set(OFF);
      return;
    }
    let res: Awaited<ReturnType<AccountEnv['fetch']>> | null = null;
    try {
      res = await env.fetch('/api/account/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    } catch {
      res = null;
    }
    if (res?.ok) {
      const body = (await res.json().catch(() => null)) as {
        account?: { id?: unknown; identities?: Array<{ provider?: unknown }> };
        notices?: { unread?: unknown };
      } | null;
      const id = typeof body?.account?.id === 'string' ? body.account.id : null;
      if (id) {
        retries = 0;
        remember(id);
        setUnreadNotices(body?.notices?.unread);
        const linked = (Array.isArray(body?.account?.identities) ? body.account.identities : [])
          .map((i) => i?.provider)
          .filter((x): x is string => typeof x === 'string');
        set({ status: 'signedIn', accountId: id, providers, linked, ...(signin ? { signin } : {}) });
        return;
      }
    }
    // 401 = 確定沒登入；網路錯誤、429 或 5xx 不確定，先當沒登入，但不動記下的帳號（不清練習人），稍後再讀
    if (res?.status === 401) {
      retries = 0;
      remember(null);
    } else if (!res?.ok) {
      retryLater();
    }
    setUnreadNotices(0);
    set({ status: 'signedOut', providers, ...(signin ? { signin } : {}) });
  }

  /** 清掉這台裝置上的資料：每個 cleaner 都會執行（一個失敗不影響其他），最後把第一個錯誤丟出去 */
  async function clearDevice() {
    const results = await Promise.allSettled([...cleaners.values()].map((fn) => fn()));
    try {
      env.storage?.removeItem(PRACTICE_PLAYER_KEY);
    } catch {}
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) throw failed.reason;
  }

  function init(): Promise<void> {
    initPromise ??= refresh(takeSigninHash());
    return initPromise;
  }

  return {
    init,
    refresh: () => refresh(),
    getAccount: () => state,
    subscribe(fn: () => void) {
      storeListeners.add(fn);
      return () => void storeListeners.delete(fn);
    },
    onAccountChange(fn: (next: AccountState, prev: AccountState) => void) {
      changeListeners.add(fn);
      return () => void changeListeners.delete(fn);
    },
    /** 同一個名稱再註冊會取代舊的 */
    registerDeviceCleaner(name: string, fn: () => Promise<void>) {
      cleaners.set(name, fn);
    },
    clearDevice,
    /** 導到 /api/auth/:provider/start，登入後回到目前的頁面 */
    signIn(provider: string) {
      const returnTo = env.location.pathname + env.location.search;
      env.location.assign(`/api/auth/${encodeURIComponent(provider)}/start?${new URLSearchParams({ returnTo })}`);
    },
    /** 登出（伺服器刪 session）。clearDevice = 「登出並清除這台裝置上的資料」 */
    async signOut(opts: { clearDevice: boolean }) {
      const res = await env.fetch('/api/account/logout', { method: 'POST', credentials: 'same-origin' });
      if (!res.ok && res.status !== 401) throw new Error(`${SIGN_OUT_FAILED} ${res.status}`);
      remember(null);
      setUnreadNotices(0);
      set({ status: state.status === 'off' ? 'off' : 'signedOut', providers: state.providers });
      if (opts.clearDevice) await clearDevice();
    },
  };
}

export type AccountSession = ReturnType<typeof createAccountSession>;

// ---------- 網站用的單一實例 ----------

let instance: AccountSession | null = null;

function defaultSession(): AccountSession {
  instance ??= createAccountSession({
    fetch: (input, init) => fetch(input, init),
    storage: (() => {
      try {
        return typeof localStorage === 'undefined' ? null : localStorage;
      } catch {
        return null;
      }
    })(),
    location: {
      get pathname() {
        return window.location.pathname;
      },
      get search() {
        return window.location.search;
      },
      get hash() {
        return window.location.hash;
      },
      assign: (url) => window.location.assign(url),
    },
    replaceUrl: (url) => history.replaceState(history.state, '', url),
    loadConfig: getConfig,
  });
  return instance;
}

/** 網站啟動時呼叫一次（main.tsx）。功能關閉時只讀 /api/config（本來就會讀，有快取） */
export function initAccount(): Promise<void> {
  const s = defaultSession();
  // 別的分頁登入或登出：重新讀狀態
  if (typeof addEventListener === 'function') {
    addEventListener('storage', (e: StorageEvent) => {
      if (e.key === ACCOUNT_KEY) void s.refresh();
    });
  }
  return s.init();
}

export const getAccount = (): AccountState => (instance ? instance.getAccount() : OFF);
export const onAccountChange = (fn: (next: AccountState, prev: AccountState) => void) => defaultSession().onAccountChange(fn);
export const registerDeviceCleaner = (name: string, fn: () => Promise<void>) => defaultSession().registerDeviceCleaner(name, fn);
export const clearDevice = () => defaultSession().clearDevice();
export const signIn = (provider: string) => defaultSession().signIn(provider);
export const signOut = (opts: { clearDevice: boolean }) => defaultSession().signOut(opts);
export const refreshAccount = () => defaultSession().refresh();
const subscribeAccount = (cb: () => void) => defaultSession().subscribe(cb);

/** React hook：登入狀態改變時重新 render */
export function useAccount(): AccountState {
  return useSyncExternalStore(subscribeAccount, getAccount, getAccount);
}
