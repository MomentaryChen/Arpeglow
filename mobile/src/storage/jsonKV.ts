/**
 * 小設定的鍵值儲存（getItem / setItem，跟 localStorage 一樣的介面），整份放在一個 JSON 檔裡。
 * 打開 App 時 load() 一次，之後 getItem 是同步的；setItem 立刻改記憶體，再排隊寫回檔案。
 * 檔案讀寫失敗時照樣能用，只是這次關掉 App 就沒了（persistent = false）。
 */
import type { TextFileLike } from '@arpeglow/midi-core/chordSheetStore';

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class JsonKV implements KV {
  private data = new Map<string, string>();
  private queue: Promise<void> = Promise.resolve();
  persistent = true;

  constructor(private readonly file: TextFileLike | null) {
    if (!file) this.persistent = false;
  }

  async load(): Promise<void> {
    if (!this.file) return;
    try {
      const raw = await this.file.read();
      const o = raw ? (JSON.parse(raw) as unknown) : null;
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (typeof v === 'string') this.data.set(k, v);
      }
    } catch (e) {
      console.warn('[settings] could not read settings', e);
    }
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.data.set(key, value);
    const file = this.file;
    if (!file) return;
    const snapshot = JSON.stringify(Object.fromEntries(this.data));
    this.queue = this.queue
      .then(() => file.write(snapshot))
      .catch((e) => {
        this.persistent = false;
        console.warn('[settings] could not save settings', e);
      });
  }

  /** 等寫入完成（測試用） */
  flushed(): Promise<void> {
    return this.queue;
  }
}
