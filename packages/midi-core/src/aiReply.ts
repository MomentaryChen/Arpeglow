/** 讀 AI 回覆的共用部分（音符校正 noteCorrection.ts、和弦校正 chordCorrection.ts）。純邏輯。 */

/** 貼回來的文字上限，避免貼錯東西時卡住 */
export const MAX_REPLY_CHARS = 1_000_000;
const MAX_REASON_CHARS = 120;

export type JsonError = 'no-json' | 'bad-json' | 'bad-shape';

/** reason 只給人看：去掉控制字元、限制長度，畫面上要當純文字顯示 */
export function cleanReason(reason: unknown): string {
  return typeof reason === 'string' ? reason.replace(/\p{Cc}+/gu, ' ').trim().slice(0, MAX_REASON_CHARS) : '';
}

/** 從第 from 個字元的 { 開始，找到對應的 }（字串裡的括號不算）；沒有收尾回傳 -1 */
function objectEnd(text: string, from: number): number {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** AI 常在 JSON 前後加說明或 ```：取出文字裡最後一個有 edits 的 JSON 物件（先寫草稿再寫定稿時要用定稿） */
export function extractJson(text: string): { value?: Record<string, unknown>; error?: JsonError } {
  let found: Record<string, unknown> | undefined;
  let sawObject = false;
  let broken = false;
  for (let i = text.indexOf('{'); i >= 0; ) {
    const end = objectEnd(text, i);
    if (end < 0) {
      // 沒收尾：被截斷的回覆，或說明文字裡單獨的 {
      if (/^\{\s*"/.test(text.slice(i, i + 200))) {
        broken = true;
        break;
      }
      i = text.indexOf('{', i + 1);
      continue;
    }
    let next = end;
    try {
      const v: unknown = JSON.parse(text.slice(i, end));
      if (v && typeof v === 'object') {
        sawObject = true;
        if ('edits' in v) found = v as Record<string, unknown>;
      }
    } catch {
      if (text.slice(i, end).includes('"edits"')) broken = true;
      else next = i + 1;
    }
    i = text.indexOf('{', next);
  }
  // 後面還有一份壞掉的，不能確定前面那份就是定稿：整份不用
  if (broken) return { error: 'bad-json' };
  if (found) return { value: found };
  return { error: sawObject ? 'bad-shape' : 'no-json' };
}
