/**
 * 等待模式的時鐘：練習的位置（at）和畫面的位置（shown）分開。純計算，可在 Node 測試。
 *
 * - at：照速度往前走，停在這一組的 waitAt 等人彈；提早彈完就直接到 waitAt。彈奏紀錄、A–B 回到 A、曲子結束都看這個。
 * - shown：譜、瀑布畫的位置。人彈的時間總有一點早晚，直接畫 at 的話晚一點就急停、早一點就往前跳。
 *   所以快到停點時先減速，再出發時慢慢加速，落後時照落後多少加快追上，不瞬移。
 *
 * shown 永遠不超過 at，at 不超過 waitAt，所以畫面不會流過還沒彈的那一組；停下來時 shown 一定剛好等於 waitAt。
 * 時間都用真實秒數，再乘上播放速度，慢速、快速的手感一樣。
 */
import type { Practice } from './practice';

/** 離停點這麼近（真實秒）開始減速。太長的話，看著譜彈的人會被越拖越慢 */
export const BRAKE_SEC = 0.06;
/** 減速與起步時最慢的速度（播放速度的倍數）。再慢的話，一格走不到 1 px，看起來反而一頓一頓 */
export const MIN_SPEED = 0.3;
/** 落後 1 個 CATCH_UP_SEC 就多加一倍速度：落後越多追越快，連續提早彈也不會越落越後面 */
export const CATCH_UP_SEC = 0.12;
/** 加速的時間常數（真實秒）；減速由 BRAKE_SEC 決定，不另外延遲 */
export const ACCEL_SEC = 0.03;
/** 一格超過這麼久（分頁切到背景再回來）就不追了，直接對齊 */
export const SKIP_SEC = 0.25;
/** 積分的步長：結果不隨螢幕更新率改變 */
const SUBSTEP_SEC = 0.002;

export class WaitClock {
  private logical = 0;
  private display = 0;
  /** shown 現在的速度（播放速度的倍數） */
  private speed = 1;

  /** 練習的位置（歌曲秒） */
  get at(): number {
    return this.logical;
  }

  /** 畫面的位置（歌曲秒），不超過 at */
  get shown(): number {
    return this.display;
  }

  /** 開始、拖動、重新開始、回到 A：兩個位置都馬上到 */
  jump(sec: number) {
    this.logical = sec;
    this.display = sec;
    this.speed = 1;
  }

  /** 彈完一組：比 at 早彈完就直接算到了這一組，畫面之後在 tick 裡追上 */
  finishStep(waitAt: number) {
    this.logical = Math.max(this.logical, waitAt);
  }

  /** 過了 dt 真實秒。end：曲子長度，at 不超過它 */
  tick(practice: Pick<Practice, 'advance' | 'current'>, dt: number, rate: number, end = Infinity) {
    const from = this.logical;
    this.logical = Math.min(end, practice.advance(from, dt * rate));
    if (dt > SKIP_SEC) {
      this.display = this.logical;
      return;
    }
    const stop = practice.current?.waitAt ?? Infinity;
    const n = Math.max(1, Math.ceil(dt / SUBSTEP_SEC));
    const h = dt / n;
    for (let i = 1; i <= n; i++) {
      const at = from + ((this.logical - from) * i) / n;
      const behind = Math.max(0, at - this.display) / rate;
      const brake = Math.min(1, Math.sqrt(Math.max(0, stop - this.display) / rate / BRAKE_SEC));
      const want = Math.max(MIN_SPEED, (1 + behind / CATCH_UP_SEC) * brake);
      this.speed = want < this.speed ? want : this.speed + (want - this.speed) * (1 - Math.exp(-h / ACCEL_SEC));
      this.display = Math.min(at, this.display + this.speed * h * rate);
    }
    // 內插的浮點誤差：停下來時要剛好等於 waitAt
    if (this.logical - this.display < 1e-9) this.display = this.logical;
  }
}
