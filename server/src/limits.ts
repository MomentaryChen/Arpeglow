import type { Db } from './db.js';

/**
 * 防刷：
 *   - RateLimiter：固定視窗計數（記憶體），以 IP 為 key。IP 只存在記憶體，不寫入資料庫或日誌
 *   - QuotaGuard：全站每日 YouTube 搜尋預算（依 YouTube 配額重置的太平洋時間切日）
 */

export class LimitError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryAfterSec: number,
    public status = 429,
  ) {
    super(message);
  }
}

export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private limit: number,
    private windowMs: number,
  ) {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }, Math.max(windowMs, 60_000)).unref();
  }

  get enabled() {
    return this.limit > 0;
  }

  /** 檢查但不計數；回傳還要等幾秒（0 = 可以） */
  check(key: string): number {
    if (!this.enabled) return 0;
    const h = this.hits.get(key);
    if (!h || h.resetAt <= Date.now()) return 0;
    return h.count >= this.limit ? Math.ceil((h.resetAt - Date.now()) / 1000) : 0;
  }

  consume(key: string): void {
    if (!this.enabled) return;
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else h.count++;
  }

  /** 檢查並計數，超過就丟 LimitError */
  hit(key: string, code: string, message: string): void {
    const wait = this.check(key);
    if (wait > 0) throw new LimitError(code, message, wait);
    this.consume(key);
  }
}

const PT = 'America/Los_Angeles';
const ptDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: PT }).format(new Date());

/** 距離下一個太平洋時間午夜還有幾秒 */
function secondsUntilPtMidnight(): number {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PT,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return 86400 - (get('hour') * 3600 + get('minute') * 60 + get('second'));
}

export class QuotaGuard {
  private day = ptDay();
  private used = 0;
  private exhaustedDay: string | null = null;

  constructor(private budget: number) {}

  /** 管理介面修改每日上限時即時生效（0 = 不限制） */
  setBudget(budget: number): void {
    if (Number.isInteger(budget) && budget >= 0) this.budget = budget;
  }

  /** 啟動時從 events 表讀回今天（太平洋時間）已經打過幾次 YouTube，重啟不會歸零 */
  async seed(db: Db): Promise<boolean> {
    const n = await db.read(async (p) => {
      const r = await p.query(
        `SELECT count(*)::int AS n FROM events
          WHERE type = 'search' AND cached = false AND error_code IS NULL
            AND created_at >= date_trunc('day', now(), '${PT}')`,
      );
      return r.rows[0].n as number;
    });
    if (n === null) return false;
    this.roll();
    this.used = Math.max(this.used, n);
    return true;
  }

  private roll() {
    const d = ptDay();
    if (d !== this.day) {
      this.day = d;
      this.used = 0;
      this.exhaustedDay = null;
    }
  }

  /** 還能不能打 YouTube；不行就丟 LimitError */
  assertAvailable(): void {
    this.roll();
    if (this.exhaustedDay === this.day || (this.budget > 0 && this.used >= this.budget)) {
      throw new LimitError(
        'DAILY_BUDGET_EXHAUSTED',
        '今天的搜尋額度已用完，已經有人搜過的歌曲仍可搜尋，或先看看首頁的熱門影片，明天再來試試新歌',
        secondsUntilPtMidnight(),
        503,
      );
    }
  }

  spend(): void {
    this.roll();
    this.used++;
  }

  /** YouTube 回報配額用完時呼叫，到太平洋時間午夜前都不再嘗試 */
  markExhausted(): void {
    this.roll();
    this.exhaustedDay = this.day;
  }

  status() {
    this.roll();
    return {
      day: this.day,
      used: this.used,
      budget: this.budget,
      exhausted: this.exhaustedDay === this.day,
      resetsInSec: secondsUntilPtMidnight(),
    };
  }
}
