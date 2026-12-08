/**
 * Maps the native MIDI clock to the JS clock (performance.now(), ms) and back.
 *
 * Native timestamps are host clock times in ms:
 * - iOS: mach_absolute_time() (the clock of MIDIEventPacket.timeStamp), scaled with mach_timebase_info;
 * - Android: System.nanoTime() / 1e6 (the clock of MidiReceiver.onSend's timestamp).
 *
 * React Native does not guarantee that performance.now() counts from the same origin (newer RN versions
 * count from a time origin near app start) or even from the same clock (one may stop during sleep,
 * the other not). So instead of assuming, we measure the offset: read performance.now(), the native
 * clock (a synchronous JSI call, a few µs), performance.now() again, keep the sample with the shortest
 * round trip, and take offset = midpoint − native. The error is at most half that round trip, normally
 * well under 0.1 ms. The offset is re-measured when it is older than maxAgeMs and when the app returns
 * to the foreground (sleep can shift one clock against the other).
 */
export interface ClockSyncOptions {
  /** Samples per measurement; the one with the shortest round trip wins. Default 5. */
  samples?: number;
  /** Re-measure when the last measurement is older than this (JS ms). Default 1000. */
  maxAgeMs?: number;
}

export class ClockSync {
  /** jsMs − nativeMs */
  offset = 0;
  /** Round trip of the winning sample, ms (an upper bound on 2 × the error) */
  roundTrip = Infinity;
  private last = -Infinity;
  private samples: number;
  private maxAgeMs: number;

  constructor(
    private jsNow: () => number,
    private nativeNow: () => number,
    opts: ClockSyncOptions = {},
  ) {
    this.samples = Math.max(1, opts.samples ?? 5);
    this.maxAgeMs = opts.maxAgeMs ?? 1000;
  }

  /** Measure the offset now. */
  sync(): void {
    let best = Infinity;
    let offset = this.offset;
    let end = 0;
    for (let i = 0; i < this.samples; i++) {
      const a = this.jsNow();
      const n = this.nativeNow();
      const b = this.jsNow();
      end = b;
      if (b - a < best) {
        best = b - a;
        offset = (a + b) / 2 - n;
      }
    }
    this.offset = offset;
    this.roundTrip = best;
    this.last = end;
  }

  /** Measure again if the last measurement is stale (or there was none). */
  maybeSync(): void {
    const now = this.jsNow();
    if (!(now - this.last <= this.maxAgeMs) || now < this.last) this.sync();
  }

  /** Native ms → JS ms (performance.now() clock) */
  toJs(nativeMs: number): number {
    this.maybeSync();
    return nativeMs + this.offset;
  }

  /** JS ms (performance.now() clock) → native ms */
  toNative(jsMs: number): number {
    this.maybeSync();
    return jsMs - this.offset;
  }
}
