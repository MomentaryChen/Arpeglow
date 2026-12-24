import type { Db } from './db.js';

/**
 * 防刷：
 *   - RateLimiter：固定視窗計數（記憶體），以 IP 為 key。IP 只存在記憶體，不寫入資料庫或日誌
 *   - QuotaGuard：全站每日 YouTube 搜尋預算（依 YouTube 配額重置的太平洋時間切日）
 *
 * 限制：目前只能跑「單一個 app instance」。RateLimiter、QuotaGuard（以及搜尋的 L1 快取、
 * in-flight 合併）都存在程式記憶體裡，開兩個以上的 instance 時每個都有自己的計數，
 * 頻率限制與每日預算會跟著變成 N 倍。要水平擴充得先把計數搬到 PostgreSQL / Redis 等共用儲存。
 */

export class LimitError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryAfterSec: number,
    public status = 429,
    /** 比 code 更明確的代碼，介面用它選說明（errors.ts 的 ErrorExtra） */
    public detail?: string,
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
  hit(key: string, code: string, message: string, detail?: string): void {
    const wait = this.check(key);
    if (wait > 0) throw new LimitError(code, message, wait, undefined, detail);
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

/**
 * 一次「這個請求真的去打 YouTube」的結果要不要算進每日用量。
 *
 * 規則：有送到 YouTube 的才算 —— 成功，或 YouTube 回了 API 錯誤（QUOTA_EXCEEDED、API_KEY_INVALID、
 * YOUTUBE_<reason>）。YouTube 對送達的請求即使回錯誤也可能照樣扣配額，寧可多算不要少算。
 * 連不到 YouTube（YOUTUBE_UNREACHABLE）、伺服器內部錯誤（INTERNAL）不算：服務中斷不應該把當天預算吃掉。
 * 已知會少算的情況：逾時（10 秒）時請求可能其實已送達；search.list 成功但 videos.list 連不到時，
 * search.list 已扣約 100 units。兩者都記成 YOUTUBE_UNREACHABLE，所以不算。
 * 頻率限制、預算用完等 LimitError 根本沒打 YouTube，也不算。
 *
 * 記憶體（spend / refund）與重啟時的 seed()（SQL：QUOTA_COUNTED_SQL）都依這條規則，兩邊才會一致。
 */
const QUOTA_REACHED_CODES = ['QUOTA_EXCEEDED', 'API_KEY_INVALID'];
const YOUTUBE_CODE_PREFIX = 'YOUTUBE_';
/** 以 YOUTUBE_ 開頭但其實沒送到 YouTube 的錯誤碼 */
const QUOTA_NOT_REACHED_CODES = ['YOUTUBE_UNREACHABLE', 'YOUTUBE_API_KEY_MISSING'];

export function countsAgainstQuota(errorCode: string | null | undefined): boolean {
  if (!errorCode) return true;
  if (QUOTA_NOT_REACHED_CODES.includes(errorCode)) return false;
  return QUOTA_REACHED_CODES.includes(errorCode) || errorCode.startsWith(YOUTUBE_CODE_PREFIX);
}

const sqlList = (codes: string[]) => codes.map((c) => `'${c}'`).join(', ');
/**
 * events 表裡要算進每日用量的搜尋（與 countsAgainstQuota 同一條規則）。
 * cached = false 只會出現在「這個請求自己打了 YouTube」的紀錄；快取命中、搭便車、LimitError 都不是 false。
 */
export const QUOTA_COUNTED_SQL = `type = 'search' AND cached = false
            AND (error_code IS NULL OR error_code IN (${sqlList(QUOTA_REACHED_CODES)})
                 OR (left(error_code, ${YOUTUBE_CODE_PREFIX.length}) = '${YOUTUBE_CODE_PREFIX}'
                     AND error_code NOT IN (${sqlList(QUOTA_NOT_REACHED_CODES)})))`;

/**
 * 單支影片查詢（videos.list，1 unit）折合成「一次搜尋」的次數。
 * 每日預算以搜尋次數計（一次搜尋 ≈ search.list 100 units + videos.list 1 unit），
 * 所以每 100 次單支查詢算一次搜尋。
 */
export const LOOKUPS_PER_SEARCH = 100;

export class QuotaGuard {
  private day = ptDay();
  private used = 0;
  /** 今天的單支影片查詢次數（「從說明匯入和弦」，見 routes/search.ts）；只在記憶體，重啟歸零 */
  private lookups = 0;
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
          WHERE ${QUOTA_COUNTED_SQL}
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
      this.lookups = 0;
      this.exhaustedDay = null;
    }
  }

  /** 還能不能打 YouTube；不行就丟 LimitError */
  assertAvailable(): void {
    this.roll();
    if (this.exhaustedDay === this.day || (this.budget > 0 && this.used >= this.budget)) {
      throw new LimitError(
        'DAILY_BUDGET_EXHAUSTED',
        '今天的搜尋額度已用完，已經有人搜過的歌曲仍可搜尋，或先看看「找曲子」頁的熱門影片，明天再來試試新歌',
        secondsUntilPtMidnight(),
        503,
      );
    }
  }

  /** 扣一次額度；回傳扣在哪一天（太平洋時間），給 refund() 用 */
  spend(): string {
    this.roll();
    this.used++;
    return this.day;
  }

  /**
   * 記一次 1 unit 的單支影片查詢（已經送到 YouTube 才呼叫）；每 LOOKUPS_PER_SEARCH 次算進一次搜尋。
   * 不寫 events 表，所以重啟後 seed() 讀不回來（最多少算 LOOKUPS_PER_SEARCH 次以內的零頭與當天的查詢）。
   */
  spendLookup(): void {
    this.roll();
    this.lookups++;
    if (this.lookups % LOOKUPS_PER_SEARCH === 0) this.used++;
  }

  /** 打 YouTube 的結果依 countsAgainstQuota 不算時退回；已經跨日就不退（新的一天沒扣過） */
  refund(day: string): void {
    this.roll();
    if (day === this.day && this.used > 0) this.used--;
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
      lookups: this.lookups,
      budget: this.budget,
      exhausted: this.exhaustedDay === this.day,
      resetsInSec: secondsUntilPtMidnight(),
    };
  }
}
