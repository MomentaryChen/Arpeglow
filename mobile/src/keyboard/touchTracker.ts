/**
 * Multi-touch on the on-screen keyboard: which finger is on which key.
 *
 * Each touch (by its identifier) holds at most one key; sliding a finger to the next key releases
 * the old key and presses the new one (glissando). The same key can be held by two fingers: it is
 * pressed by the first and released when the last one lifts, so the hub never sees a double note on
 * or an early note off.
 */
export interface KeyEvents {
  press(pitch: number): void;
  release(pitch: number): void;
}

export class TouchTracker {
  /** touch id → pitch (null = finger is off the keys) */
  private touches = new Map<string, number | null>();
  /** pitch → how many fingers hold it */
  private holders = new Map<number, number>();

  constructor(private out: KeyEvents) {}

  /** A finger went down at `pitch` (null = outside the keys) */
  down(id: string | number, pitch: number | null) {
    this.move(id, pitch);
  }

  /** A finger moved; `pitch` is the key under it now */
  move(id: string | number, pitch: number | null) {
    const key = String(id);
    const had = this.touches.has(key) ? this.touches.get(key)! : null;
    if (had === pitch && this.touches.has(key)) return;
    this.touches.set(key, pitch);
    if (had !== null) this.drop(had);
    if (pitch !== null) this.hold(pitch);
  }

  /** A finger lifted (or the touch was cancelled) */
  up(id: string | number) {
    const key = String(id);
    if (!this.touches.has(key)) return;
    const had = this.touches.get(key)!;
    this.touches.delete(key);
    if (had !== null) this.drop(had);
  }

  /** Lift every finger (component unmount, the system took the touches) */
  releaseAll() {
    for (const id of [...this.touches.keys()]) this.up(id);
  }

  /** Lift fingers that are no longer in the list of active touches (a missed touchend) */
  sync(activeIds: Iterable<string | number>) {
    const keep = new Set([...activeIds].map(String));
    for (const id of [...this.touches.keys()]) if (!keep.has(id)) this.up(id);
  }

  held(): number[] {
    return [...this.holders.keys()].sort((a, b) => a - b);
  }

  private hold(pitch: number) {
    const n = this.holders.get(pitch) ?? 0;
    this.holders.set(pitch, n + 1);
    if (n === 0) this.out.press(pitch);
  }

  private drop(pitch: number) {
    const n = this.holders.get(pitch) ?? 0;
    if (n <= 1) {
      this.holders.delete(pitch);
      if (n === 1) this.out.release(pitch);
    } else {
      this.holders.set(pitch, n - 1);
    }
  }
}
