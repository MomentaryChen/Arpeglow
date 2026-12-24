/**
 * 每日目標的碼表（純計算）。跟 practiceDays.ts 分開：練習頁一開始只需要這個，算日子的部分要存的時候才載入。
 */

/** 兩次彈奏之間最多算這麼多毫秒：等待模式會一直等，人走開的時間不算練習 */
export const IDLE_MS = 30_000;

/** 練習的碼表：開始、每彈一下（touch）、停下來各打一個點，兩點之間最多算 IDLE_MS */
export class ActiveTimer {
  private last: number | null = null;
  private ms = 0;

  constructor(private readonly idleMs = IDLE_MS) {}

  start(now: number) {
    if (this.last === null) this.last = now;
  }

  touch(now: number) {
    if (this.last === null) return;
    this.ms += Math.min(this.idleMs, Math.max(0, now - this.last));
    this.last = now;
  }

  /** 拿走到現在為止累積的秒數。stop = false：先記下來，碼表繼續走 */
  take(now: number, stop = true): number {
    this.touch(now);
    if (stop) this.last = null;
    const sec = this.ms / 1000;
    this.ms = 0;
    return sec;
  }
}
