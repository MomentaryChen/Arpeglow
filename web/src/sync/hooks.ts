import type { Collection } from '@arpeglow/midi-core/sync/types';

/**
 * 本機儲存與雲端同步之間的接點（docs/account-sync-design.md §7.5）。
 * 四個本機儲存（和弦譜、和弦練習紀錄、我的曲子、TAB 檔）只 import 這個小檔：使用者改了資料就呼叫 noteLocalWrite。
 * 同步引擎在登入後才載入（runtime.ts，lazy），載入後用 setSyncSink 接上；沒登入或功能關閉時這裡什麼都不做，
 * 也不發任何請求。
 */

export type LocalWriteOp = 'put' | 'putBlob' | 'remove';

export interface SyncSink {
  write(c: Collection, id: string, ops: LocalWriteOp[]): void;
  /** 這一筆的 meta 與 blob 都已經在雲端：TAB 檔淘汰時可以只留 meta（「雲端」） */
  inCloud(c: Collection, id: string): Promise<boolean>;
  /** 從雲端下載 blob（打開只在雲端的 TAB 檔）；拿不到回 null */
  download(c: Collection, id: string): Promise<Uint8Array | null>;
}

let sink: SyncSink | null = null;

export function setSyncSink(s: SyncSink | null) {
  sink = s;
}

/** 使用者自己改了本機資料（新增、修改、刪除）。只開啟、本機淘汰不要呼叫 */
export function noteLocalWrite(c: Collection, id: string, ...ops: LocalWriteOp[]) {
  try {
    sink?.write(c, id, ops);
  } catch (e) {
    console.warn('[sync] enqueue failed', e);
  }
}

export function isInCloud(c: Collection, id: string): Promise<boolean> {
  return sink ? sink.inCloud(c, id).catch(() => false) : Promise.resolve(false);
}

export function downloadFromCloud(c: Collection, id: string): Promise<Uint8Array | null> {
  return sink ? sink.download(c, id).catch(() => null) : Promise.resolve(null);
}
