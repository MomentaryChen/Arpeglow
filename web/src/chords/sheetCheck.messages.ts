import { defineMessages, type Catalog } from '@arpeglow/midi-core/i18n';
import type { Finding } from '@arpeglow/midi-core/sheetCheck';
import zh from './sheetCheck.messages.zh-TW';

export const sheetCheckMessages = defineMessages('chords/sheetCheck', zh);

interface FindingMessages<P> {
  title: string | ((p: P) => string);
  detail: (p: P) => string;
  fix?: (p: P) => string;
  fixed?: (p: P) => string;
}
const fill = <P>(m: FindingMessages<P>, p: P) => ({
  title: typeof m.title === 'string' ? m.title : m.title(p),
  detail: m.detail(p),
  /** 一鍵修改的按鈕；有 finding.fix 才用 */
  fix: m.fix?.(p),
  /** 按過之後的說明 */
  fixed: m.fixed?.(p),
});

/** 檢查結果（代碼＋參數）→ 文字。t 是 useMessages(sheetCheckMessages) */
export function findingText(t: Catalog<typeof zh>, f: Finding) {
  switch (f.kind) {
    case 'quality':
      return fill(t.quality, f.params);
    case 'invalid':
      return fill(t.invalid, f.params);
    case 'repeat':
      return fill(t.repeat, f.params);
    case 'beats':
      return fill(t.beats, f.params);
    case 'key':
      return fill(t.key, f.params);
    case 'tempo':
      return fill(t.tempo, f.params);
    case 'sections':
      return fill(t.sections, f.params);
  }
}
