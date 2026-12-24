import type { Collection } from '@arpeglow/midi-core/sync/types';
import { ACCOUNT_KEY } from '../account/session';

/**
 * 本機儲存與雲端同步之間的接點（docs/account-sync-design.md §7.5）。
 * 本機儲存（和弦譜、和弦練習紀錄、我的曲子、TAB 檔、瀏覽紀錄、跟彈的成績）只 import 這個小檔：使用者改了資料就呼叫 noteLocalWrite。
 * 同步引擎在登入後才載入（runtime.ts，lazy），載入後用 setSyncSink 接上；沒登入或功能關閉時這裡什麼都不做，
 * 也不發任何請求。
 */

export type LocalWriteOp = 'put' | 'putBlob' | 'remove';

export interface SyncSink {
  write(c: Collection, id: string, ops: LocalWriteOp[]): void;
  /** 用 added 這一筆取代了 removed（刪掉舊的、新增一筆；只能新增或刪除的 collection） */
  replace(c: Collection, removed: string[], added: string): void;
  /** replace 之前、本機寫入新的那筆之前：被取代的全是只留在這台的，先把新的標好（存好才回來） */
  beforeReplace(c: Collection, removed: string[], added: string): Promise<void>;
  /** 這一筆的 meta 與 blob 都已經在雲端：TAB 檔淘汰時可以只留 meta（「雲端」） */
  inCloud(c: Collection, id: string): Promise<boolean>;
  /** 從雲端下載 blob（打開只在雲端的 TAB 檔）；拿不到回 null */
  download(c: Collection, id: string): Promise<Uint8Array | null>;
}

let sink: SyncSink | null = null;

/**
 * 有登入過（記下的帳號還在）但同步還沒接上時的修改：先放在記憶體，接上後補送。
 * 涵蓋頁面剛載入、同步程式還在下載、合併資料的對話框開著、/api/account/me 暫時連不上的時候。
 */
const MAX_BUFFER = 1000;
type Buffered = { c: Collection; id: string; ops: LocalWriteOp[] } | { c: Collection; removed: string[]; added: string };
let buffer: Buffered[] = [];

function signedInBefore(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return false;
  }
}

export function setSyncSink(s: SyncSink | null) {
  sink = s;
  if (!s || !buffer.length) return;
  const queued = buffer;
  buffer = [];
  for (const b of queued) {
    if ('added' in b) noteLocalReplace(b.c, b.removed, b.added);
    else noteLocalWrite(b.c, b.id, ...b.ops);
  }
}

/** 真的登出了：還沒送的修改不要併進下一個登入的帳號（下次登入的 adoption 會處理本機資料） */
export function clearPendingWrites() {
  buffer = [];
}

/** 使用者自己改了本機資料（新增、修改、刪除）。只開啟、本機淘汰不要呼叫 */
export function noteLocalWrite(c: Collection, id: string, ...ops: LocalWriteOp[]) {
  try {
    if (sink) sink.write(c, id, ops);
    else if (buffer.length < MAX_BUFFER && signedInBefore()) buffer.push({ c, id, ops });
  } catch (e) {
    console.warn('[sync] enqueue failed', e);
  }
}

/**
 * 重開同一個項目、本機寫入新的那筆之前呼叫（要 await）：同步已經接上時先把「只留在這台」的標記轉給新的 id，
 * 寫完本機之後頁面馬上關掉也不會被推上去。還沒接上時什麼都不做（noteLocalReplace 會放進 buffer，
 * 回答合併資料的對話框時新的那筆已經在本機，會被標到）。
 */
export async function beforeLocalReplace(c: Collection, removed: string[], added: string): Promise<void> {
  try {
    await sink?.beforeReplace(c, removed, added);
  } catch (e) {
    console.warn('[sync] enqueue failed', e);
  }
}

/**
 * 使用者重開了同一個項目，用新的一筆取代舊的（瀏覽紀錄：只能新增或刪除）。跟 noteLocalWrite(remove 舊的) + (put 新的)
 * 一樣，但同步那邊一起處理：舊的都是「只留在這台」的話，新的也只留在這台（§7.5）。
 */
export function noteLocalReplace(c: Collection, removed: string[], added: string) {
  try {
    if (sink) sink.replace(c, removed, added);
    else if (buffer.length < MAX_BUFFER && signedInBefore()) buffer.push({ c, removed, added });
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
