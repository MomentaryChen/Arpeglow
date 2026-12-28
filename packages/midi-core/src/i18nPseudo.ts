/**
 * 測試用的假語言：把 zh-TW 目錄的每一句包在 ⟦…⟧ 裡，畫面上沒有記號的字就是沒進目錄的字。
 * 由 zh-TW 自動產生，不用維護。只有開發伺服器與測試會載入，不會進正式 build。
 */
export const PSEUDO_LOCALE = 'pseudo';

export const mark = (s: string) => `⟦${s}⟧`;

/** 字串、函式的回傳值、夾著元素的句子（陣列）與分組都照樣包起來 */
export function pseudo(v: unknown): unknown {
  if (typeof v === 'string') return v && mark(v);
  if (typeof v === 'function') {
    // 句子裡的連結等由呼叫端給的函式產生：它拿到的文字也要有記號
    return (...args: unknown[]) => pseudo(v(...args.map((a) => (typeof a === 'function' ? (...x: unknown[]) => a(...x.map(pseudoText)) : a))));
  }
  if (Array.isArray(v)) return v.map(pseudoText);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pseudo(x)]));
  return v;
}

const pseudoText = (v: unknown) => (typeof v === 'string' && v ? mark(v) : v);
