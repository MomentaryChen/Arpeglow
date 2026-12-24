import { defineMessages } from '@arpeglow/midi-core/i18n';
import type { Finding } from '@arpeglow/midi-core/sheetCheck';
import { getMessages } from '../i18n';
import zh from './sheetCheck.messages.zh-TW';

export const sheetCheckMessages = defineMessages('chords/sheetCheck', zh);

/** 檢查結果（代碼＋參數）→ 目前語言的文字 */
export function findingText(f: Finding): { title: string; detail: string } {
  if (f.kind !== 'tempo') return f;
  const t = getMessages(sheetCheckMessages).tempo;
  return { title: t.title, detail: t.detail(f.params.bpm) };
}
