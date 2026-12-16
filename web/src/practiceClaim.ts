import { onAccountChange, type AccountState } from './account/session';
import { peekVisitorId } from './api';

/**
 * 登入後認領跟彈練習的匿名練習人（docs/account-sync-design.md §6）：
 * 帳號一變成「已登入」（第一次載入、登入導回來、換了帳號）就呼叫 POST /api/account/claim，
 * 把這個瀏覽器（匿名訪客 ID）沒登入時建立的練習人掛到帳號上。伺服器端可以重複呼叫，不會重複認領。
 *
 * - 只用 peekVisitorId：還沒同意隱私權政策就沒有訪客 ID，也就沒有東西可認領，不能在這裡產生 ID
 * - 練習 API（practiceApi.ts）每個請求前先等「登入狀態載入完」再等認領完成，避免先列出空清單、又建立一個重複的練習人。
 *   要先等登入狀態：從登入導回來時，頁面可能在 /api/account/me 回來（也就是開始認領）之前就要讀練習人
 * - 失敗不影響其他功能（下次登入或重新載入會再試）
 */

type ClaimFetch = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status'>>;

export interface PracticeClaimEnv {
  onAccountChange: (fn: (next: AccountState, prev: AccountState) => void) => () => void;
  peekVisitorId: () => string | null;
  fetch: ClaimFetch;
}

export function createPracticeClaim(env: PracticeClaimEnv) {
  let inflight: Promise<void> = Promise.resolve();
  let ready: Promise<void> = Promise.resolve();

  const stop = env.onAccountChange((next, prev) => {
    if (next.status !== 'signedIn' || !next.accountId || next.accountId === prev.accountId) return;
    const visitorId = env.peekVisitorId();
    if (!visitorId) return;
    inflight = env
      .fetch('/api/account/claim', { method: 'POST', credentials: 'same-origin', headers: { 'X-Visitor-Id': visitorId } })
      .then(
        (res) => {
          if (!res.ok) console.warn(`[practice] 認領練習紀錄失敗（${res.status}）`);
        },
        (err) => console.warn('[practice] 認領練習紀錄失敗', err),
      );
  });

  return {
    /** 登入狀態的載入（initAccount）；載入時觸發的認領會在它 resolve 之前開始 */
    waitFor(init: Promise<void>) {
      ready = init.catch(() => {});
    },
    /** 登入狀態載入完、而且目前的認領（如果有）結束後 resolve；不會 reject */
    async settled() {
      await ready;
      // 等完 ready 才讀：載入時的認領是在 ready 期間才開始的
      await inflight;
    },
    stop,
  };
}

// ---------- 網站用的單一實例 ----------

let instance: ReturnType<typeof createPracticeClaim> | null = null;

/**
 * main.tsx 呼叫一次：先訂閱、再開始載入登入狀態（init 就是 initAccount），第一次載入就已登入的狀態也收得到。
 * 練習 API 會等 init 完成。
 */
export function startPracticeClaim(init: () => Promise<void>): Promise<void> {
  instance ??= createPracticeClaim({ onAccountChange, peekVisitorId, fetch: (input, init) => fetch(input, init) });
  const p = init();
  instance.waitFor(p);
  return p;
}

/** 練習 API 每個請求前呼叫：等進行中的認領結束 */
export const practiceClaimSettled = (): Promise<void> => instance?.settled() ?? Promise.resolve();
