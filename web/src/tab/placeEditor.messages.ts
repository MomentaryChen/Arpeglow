import { defineMessages } from '@arpeglow/midi-core/i18n';
import type { Finding } from './playCheck';
import zh from './placeEditor.messages.zh-TW';

export const placeEditorMessages = defineMessages('tab/placeEditor', zh);

/** 檢查結果（playCheck.ts 只給種類與參數）的一句說明，t 是目前語言的文字 */
export function findingText(f: Pick<Finding, 'issue'>, t: typeof placeEditorMessages.source): string {
  const { kind, params: p } = f.issue;
  switch (kind) {
    case 'unplaced':
      return p.crowded ? t.unplacedCrowded(p.note) : t.unplaced(p.note);
    case 'clash':
      return t.clash(p.string, p.frets);
    case 'stretch':
      return t.stretch(p.from, p.to);
    case 'jump':
      return t.jump(p.sec, p.from, p.to);
  }
}
