/** 記憶體 TTL 快取（LRU），超過上限時淘汰最久沒被用到的項目 */
export class TtlCache<T> {
  private store = new Map<string, { value: T; expiresAt: number }>();

  constructor(private ttlMs: number, private maxEntries = 500) {}

  get(key: string): T | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Map 依插入順序排列：命中時移到最後（最新），熱門 key 才不會先被淘汰
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  /** ttlMs 未指定時用預設值；指定時取兩者較小的 */
  set(key: string, value: T, ttlMs?: number): void {
    this.store.delete(key);
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    const ttl = ttlMs === undefined ? this.ttlMs : Math.min(this.ttlMs, ttlMs);
    if (ttl > 0) this.store.set(key, { value, expiresAt: Date.now() + ttl });
  }

  /** 刪除符合條件的項目，回傳刪除數量 */
  deleteWhere(pred: (key: string) => boolean): number {
    let n = 0;
    for (const key of this.store.keys()) {
      if (pred(key)) {
        this.store.delete(key);
        n++;
      }
    }
    return n;
  }
}
