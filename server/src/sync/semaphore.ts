/**
 * 全站的 blob 傳輸閘門（docs/account-sync-design.md §7.6）：container 只有 256 MB（heap 128 MB），
 * 同時最多 2 個 blob 上傳或下載（匯出讀 blob 時也算）。
 *
 * 滿了就排隊，最多等 waitMs；隊伍太長或等太久回 null（路由回 503 SERVER_BUSY + Retry-After）。
 * release() 可以重複呼叫（onResponse、onRequestAbort 都會呼叫），只會放掉一次。
 */
export class Semaphore {
  private active = 0;
  private queue: Array<{ grant: () => void }> = [];

  constructor(
    readonly size: number,
    private opts: { waitMs: number; maxQueue: number } = { waitMs: 10_000, maxQueue: 16 },
  ) {}

  get inUse() {
    return this.active;
  }

  get waiting() {
    return this.queue.length;
  }

  /** 拿到名額回傳 release；等不到回 null */
  acquire(): Promise<(() => void) | null> {
    if (this.active < this.size) {
      this.active++;
      return Promise.resolve(this.releaser());
    }
    if (this.queue.length >= this.opts.maxQueue) return Promise.resolve(null);
    return new Promise((resolve) => {
      const waiter = {
        grant: () => {
          clearTimeout(timer);
          resolve(this.releaser());
        },
      };
      const timer = setTimeout(() => {
        this.queue = this.queue.filter((w) => w !== waiter);
        resolve(null);
      }, this.opts.waitMs);
      this.queue.push(waiter);
    });
  }

  private releaser(): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.queue.shift();
      // 名額直接交給下一個排隊的（active 不變）
      if (next) next.grant();
      else this.active--;
    };
  }
}
